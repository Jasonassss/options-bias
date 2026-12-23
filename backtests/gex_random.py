#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""GEX 牆擋住率 vs 隨機（2026-12-23）：口徑同 backtests/gex.py（前一日盤後 → 隔天日盤，靠近 0.3% 才算），
對照組兩種：①同距離套到前 250 日（原口徑）②隨機價位：同一天、距離從所有 GEX 牆距離分布隨機抽（2000 次）。
用法：先 python backtests/max_pain.py fetch（共用 /tmp/mp/txo 逐履約價 OI＋結算價），再 python backtests/gex_random.py [--dir /tmp/mp]
"""
import datetime as dt, glob, json, os, sys
import numpy as np
REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = (sys.argv[sys.argv.index("--dir") + 1] if "--dir" in sys.argv else "/tmp/mp") + "/txo"
sys.path[:0] = [REPO + "/backend"]
import wall_push as w

K = json.load(open(REPO + "/docs/data/kline_d.json", encoding="utf-8"))
D, H, L, C = K["d"], K["h"], K["l"], K["c"]
n = len(D)
days = {}
for f in sorted(glob.glob(RAW + "/*.json")):
    days.update(json.load(open(f)))
exp = {}
for d in sorted(days):
    for c in days[d]:
        exp[c] = d
rng = np.zeros(n)
for i in range(21, n):
    rng[i] = np.mean([(H[j] - L[j]) / C[j - 1] for j in range(i - 20, i)])
G = {}
for i, d in enumerate(D):
    if d not in days:
        continue
    live = [c for c in days[d] if exp[c] > d]
    if not live:
        continue
    c = min(live, key=lambda c: exp[c])
    b = days[d][c]
    rows = {}
    for s, key in (("C", "c"), ("P", "p")):
        for k, (oi, st) in b[s].items():
            k = int(k)
            if abs(k - C[i]) <= 1550:
                rows.setdefault(k, {"k": k, "c": {}, "p": {}})[key] = {"oi": oi, "px": st}
    rows = list(rows.values())
    lv = w.levels(rows, C[i])
    if lv is None:
        continue
    g = w.gex(rows, C[i], exp[c], dt.datetime.fromisoformat(d + "T13:45:00+08:00"))
    if g:
        G[i] = dict(g, lv=lv)
print("天數", len(G), D[min(G)], D[max(G)])


def held(i, s, z):
    lv = C[i - 1] * (1 + s * z * rng[i])
    if ((H[i] if s > 0 else L[i]) - lv * (1 - s * .003)) * s < 0:
        return None
    return (lv - C[i]) * s > 0


R = np.random.default_rng(3)
for nm, s, key in (("GEX上方壓力", 1, "up"), ("GEX下方支撐", -1, "dn"),
                   ("OI最大壓力牆", 1, "cmax"), ("OI最大支撐牆", -1, "pmax")):
    Z, ev = {}, []
    for j in G:
        i = j + 1
        if i >= n or i < 272:
            continue
        k = G[j][key] if key in ("up", "dn") else G[j]["lv"][0 if key == "cmax" else -1]["k"]
        z = (k / C[j] - 1) * s / rng[i]
        if z <= 0:
            continue
        Z[i] = z
    zs = np.array(list(Z.values()))
    for i, z in Z.items():
        h = held(i, s, z)
        if h is None:
            continue
        p = [v for q in range(max(21, i - 250), i) for v in [held(q, s, z)] if v is not None]
        if len(p) >= 10:
            ev.append((h, np.mean(p), D[i]))
    a = np.array([e[:2] for e in ev], float)
    dd = a[:, 0] - a[:, 1]
    # 隨機價位：同一批日子，距離改從 zs 隨機抽，只算有靠近的，重複 2000 次
    days_i = list(Z)
    sims = []
    for _ in range(2000):
        hs = [held(i, s, z) for i, z in zip(days_i, R.choice(zs, len(days_i)))]
        hs = [x for x in hs if x is not None]
        sims.append(np.mean(hs))
    sims = np.array(sims)
    obs = a[:, 0].mean()
    p = (1 + (sims >= obs).sum()) / 2001
    recent = np.array([e[0] for e in ev if e[2] >= "2024"], float)
    print(f"{nm}: 碰到 {len(a)} 次，擋住 {obs*100:.1f}% | 同距離前250日 {a[:,1].mean()*100:.1f}%（差 {dd.mean()*100:+.1f}±{1.96*dd.std()/len(a)**.5*100:.1f}）"
          f" | 隨機價位 {sims.mean()*100:.1f}%（單尾 p={p:.3f}）| 2024起 n={len(recent)} 擋住 {recent.mean()*100 if len(recent) else 0:.1f}%")
