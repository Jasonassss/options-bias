#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""隱含波動率（IV）指標回測：價平 IV 高低、25Δ 偏斜高低、兩者 N 日變化（2026-12-31，T字報價加 Greeks 時一併測）。

資料：期交所每日各履約價結算價（2019 起）。標的用買賣權平價反推的遠期價 F＝K＋C－P（不用期貨價，避免到期日不同造成假偏斜）；
只用月選（剩 5 天以上），把前後兩個月換算成固定 30 天，避免越接近到期 IV 越飄。t 日結算價 → t 日收盤後才有訊號。
規則（先寫死再跑）：
  iv_lvl  價平 IV 近一年百分位，最高一段＝恐慌 → 偏多（反向）；最低一段＝太安逸 → 偏空
  skew    25Δ 賣權 IV－買權 IV 近一年百分位，最高一段 → 偏多（反向）；最低一段 → 偏空
  iv_d    價平 IV 比 N 天前升 → 偏空，降 → 偏多（順向）
  skew_d  偏斜比 N 天前升 → 偏空，降 → 偏多（順向）
測法：全部沿用 combo_grid.search（單獨、兩兩、三項；中繼／反轉預警 × 多／空；前 60% 建模、後 40% 驗證；位移檢定＋BH；穩健性），
  只留「至少含一項 IV 指標」的組合。結果只寫 docs/data/iv_skew.json，不進燈號、不推播。

用法：python backtests/iv_skew.py fetch 資料夾   # 抓期交所逐月（約 15 分鐘，不進 repo）
      python backtests/iv_skew.py seed 資料夾    # 算成 cache/iv_hist.json
      python backtests/iv_skew.py selftest
      python backtests/iv_skew.py                # 回測
"""
import calendar, collections, csv, datetime as dt, glob, io, json, math, os, re, sys, time
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path[:0] = [ROOT, os.path.join(ROOT, "backtests")]
import combo_chip as cc  # noqa: E402
import combo_grid as cg  # noqa: E402

HIST, OUT = os.path.join(ROOT, "cache/iv_hist.json"), os.path.join(ROOT, "docs/data/iv_skew.json")
IVK = ("iv_lvl", "skew", "iv_d", "skew_d")


def fetch(out, start=2019):
    """每月一檔：{日期: {合約: [[履約價, 買權結算, 賣權結算], …]}}，只留遠期價上下 20%。"""
    import build_market as bm
    os.makedirs(out, exist_ok=True); today = dt.date.today()
    num = lambda v: float(v.replace(",", "")) if v.strip() not in ("", "-") else 0.  # noqa: E731
    for y in range(start, today.year + 1):
        for m in range(1, 13):
            fn, cur = f"{out}/{y}{m:02d}.json", (y, m) == (today.year, today.month)
            if (y, m) > (today.year, today.month) or os.path.exists(fn) and not cur: continue
            last, t = today if cur else dt.date(y, m, calendar.monthrange(y, m)[1]), None
            for back in range(5):       # 結束日沒資料時期交所回錯誤頁，往前退
                e = max(last - dt.timedelta(back), dt.date(y, m, 1))
                t = bm.post("/cht/3/optDataDown", {"down_type": "1", "commodity_id": "TXO", "commodity_id2": "",
                                                   "queryStartDate": f"{y}/{m:02d}/01", "queryEndDate": e.strftime("%Y/%m/%d")})
                if t and "契約" in t.split("\n", 1)[0]: break
                t = None; time.sleep(3)
            if not t: print("缺", y, m); continue
            R = list(csv.reader(io.StringIO(t))); X = {h.strip(): i for i, h in enumerate(R[0])}
            d = collections.defaultdict(lambda: collections.defaultdict(lambda: collections.defaultdict(dict)))
            for r in R[1:]:
                if len(r) < len(X) - 2 or r[1].strip() != "TXO" or r[X["交易時段"]].strip() != "一般": continue
                d[r[0].replace("/", "-")][r[2].strip()][int(float(r[3]))]["c" if "買" in r[4] else "p"] = num(r[X["結算價"]])
            o = {}
            for day, C in d.items():
                o[day] = {}
                for c, K in C.items():
                    q = {k: v for k, v in K.items() if v.get("c") and v.get("p")}
                    if len(q) < 5: o[day][c] = []; continue
                    k0 = min(q, key=lambda k: abs(q[k]["c"] - q[k]["p"])); F = k0 + q[k0]["c"] - q[k0]["p"]
                    o[day][c] = [[k, v["c"], v["p"]] for k, v in sorted(q.items()) if abs(math.log(k / F)) < .2]
            json.dump(o, open(fn, "w")); time.sleep(.7)


def third_wed(code):
    d = dt.date(int(code[:4]), int(code[4:6]), 1)
    return d + dt.timedelta((2 - d.weekday()) % 7 + 14)


def smile(rows, T):
    """[[K, C, P]] → (遠期價, 價平IV, 25Δ賣權IV, 25Δ買權IV)；算不出來回 None。"""
    near = sorted(rows, key=lambda r: abs(r[1] - r[2]))[:9]
    if len(near) < 5: return None
    F = float(np.median([k + c - p for k, c, p in near])); L = []
    for k, c, p in rows:
        call = k >= F; px = c if call else p
        if px < 1: continue                         # 價格太小，跳動一檔 IV 就差很多
        v = cc._iv(px, F, k, T, call)
        if v and .02 < v < 2.9: L.append((k, v, cc._ncdf((math.log(F / k) + v * v * T / 2) / (v * math.sqrt(T)))))   # 買權 Delta

    def at(i, t):
        for a, b in zip(L, L[1:]):
            if (a[i] - t) * (b[i] - t) <= 0 and a[i] != b[i]: return a[1] + (b[1] - a[1]) * (t - a[i]) / (b[i] - a[i])
    o = at(0, F), at(2, .75), at(2, .25)            # 賣權 Delta −0.25 ＝ 買權 Delta 0.75
    return None if None in o else (F, *o)


def seed(folder):
    raw = {}
    for f in sorted(glob.glob(f"{folder}/*.json")): raw.update(json.load(open(f)))
    seen, end, H = {}, max(raw), {}
    for d in sorted(raw):
        for c in raw[d]: seen[c] = d
    # 到期日事先公告：已到期的用最後出現日（含順延），還沒到期的用第三個星期三
    exp = {c: (dt.date.fromisoformat(seen[c]) if seen[c] < end else max(third_wed(c), dt.date.fromisoformat(end))) for c in seen if re.fullmatch(r"\d{6}", c)}
    for d in sorted(raw):
        t0, pts = dt.date.fromisoformat(d), []
        for c in raw[d]:
            n = (exp[c] - t0).days if c in exp else 0
            if 5 <= n <= 100 and raw[d][c]:
                s = smile(raw[d][c], n / 365)
                if s: pts.append((n, *s))
        pts.sort(); a = [p for p in pts if p[0] <= 30][-1:]; b = [p for p in pts if p[0] > 30][:1]
        if not a and not b: continue
        if a and b:                                 # 總變異數線性內插到 30 天
            w = (30 - a[0][0]) / (b[0][0] - a[0][0]); f = lambda i: math.sqrt((a[0][i] ** 2 * a[0][0] * (1 - w) + b[0][i] ** 2 * b[0][0] * w) / 30)  # noqa: E731
            v = [f(i) for i in (2, 3, 4)]
        else: v = list((a or b)[0][2:])
        H[d] = [round(v[0] * 100, 2), round((v[1] - v[2]) * 100, 2)]
    json.dump(H, open(HIST, "w"), separators=(",", ":")); print("天數", len(H), min(H), max(H))


def iv_families(D, H):
    get = lambda i: np.array([H[d][i] if d in H else np.nan for d in D], float)  # noqa: E731
    v, s = get(0), get(1); Pv, Ps = cg.pctl(v), cg.pctl(s); Q, N = [("極端比例", (.1, .2, .3))], [("天數", (3, 5, 10))]
    return {"iv_lvl": cg.fam("價平 IV 近一年高／低（反向）", 0, Q, (.2,), lambda q: cg.tail(Pv, q, 1, -1)),
            "skew": cg.fam("25Δ 偏斜近一年高／低（反向）", 0, Q, (.2,), lambda q: cg.tail(Ps, q, 1, -1)),
            "iv_d": cg.fam("價平 IV 變化（升偏空）", 0, N, (5,), lambda k: -cg.sgn(cg.lagdiff(v, k))),
            "skew_d": cg.fam("25Δ 偏斜變化（升偏空）", 0, N, (5,), lambda k: -cg.sgn(cg.lagdiff(s, k)))}


def load():
    K, F = cg.load(); return K, {**F, **iv_families(K["d"], json.load(open(HIST)))}


def run():
    K, F = load(); sets = [k for k in cg.keysets(F) if set(k) & set(IVK)]; D = K["d"]; one = []
    for key in IVK:                                 # 單獨、預設參數、全部歷史：不論好壞都列出來
        for use, side in cg.CASES:
            c = cg.Case(K, use, side); g = cg.Grid(F, (key,)); ok = np.where(g.have & c.fr.trend)[0]; x = g.masks(side)[g.default]
            t = cg.exact(c.fr, x, ok); ag, _ = cc.years_agree(c.fr, x, ok)
            one.append({"key": key, "name": F[key]["name"], "use": use, "side": side, "from": D[ok[0]], **(t or {}), "agree": ag})
    rows, tested, pts = cg.search(K, F, sets)
    size = collections.Counter(len(r["keys"]) for r in rows); tot = collections.Counter(len(k) for k in sets)
    grade = collections.Counter(r["grade"] for r in rows)
    keep = sorted([r for r in rows if r["grade"] != "bad"], key=lambda r: (r["grade"] != "good", r["valid"]["p_match"]))
    val = [r["valid"]["eff"] for r in rows if (r["valid"] or {}).get("eff") is not None]
    H = json.load(open(HIST)); last = H[max(H)]
    res = {"updated": dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).isoformat(timespec="seconds"), "data_date": D[-1], "days": len(H),
           "note": "觀察層：不進燈號、不推播。eff＝比同位置沒亮的日子多命中幾個百分點", "latest": {"d": max(H), "iv": last[0], "skew": last[1]},
           "sets": {"single": tot[1], "pair": tot[2], "triple": tot[3]}, "tested": tested, "param_points": pts,
           "candidates": {"single": size[1], "pair": size[2], "triple": size[3]}, "good": grade["good"], "watch": grade["watch"], "bh_pass": sum(bool(r.get("bh")) for r in rows),
           "valid_eff_mean": round(float(np.mean(val)), 1) if val else None, "valid_eff_pos": round(float(np.mean(np.array(val) > 0)) * 100) if val else None,
           "single_default": one, "rows": keep[:40]}
    json.dump(res, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(json.dumps({k: v for k, v in res.items() if k not in ("rows", "single_default")}, ensure_ascii=False, indent=1))
    for r in one: print("單獨", r["name"], r["use"], r["side"], {k: r.get(k) for k in ("n", "ep", "hit", "hit_o", "eff", "p_match", "agree")})
    for r in keep[:20]: print(r["grade"], r["kind"], r["name"], "| 驗證", r["valid"], "BH", r.get("bh"), "| 全期", r["full"], "年", r["agree"], "| 穩健", r["robust"]["pass"], "/", r["robust"]["of"], {k: v for k, v in r["robust"]["tests"].items() if v[1] is False})


def selftest():
    # 已知微笑曲線造價格 → 還原遠期價、價平 IV、偏斜
    F0, T = 39020., 30 / 365; sm = lambda k: .25 - .4 * math.log(k / F0) + 1.2 * math.log(k / F0) ** 2  # noqa: E731
    R = [[k, cc._bs(F0, k, T, sm(k), True), cc._bs(F0, k, T, sm(k), False)] for k in range(33000, 45001, 100)]; F, a, p, c = smile(R, T)
    assert abs(F - F0) < 1e-6 and abs(a - .25) < 1e-4 and p > a > c, (F, a, p, c)
    for x, call in ((p, False), (c, True)):         # 用還原的 IV 找履約價，IV 要落在原曲線上
        k = min(range(33000, 45001, 10), key=lambda k: abs(sm(k) - x)); d = cc._ncdf((math.log(F0 / k) + x * x * T / 2) / (x * math.sqrt(T)))
        assert abs(d - (.25 if call else .75)) < .01, (k, d)
    # 和官方台指 VIX 對照（算法獨立，水準與變化都要很像）
    H, V = json.load(open(HIST)), json.load(open(os.path.join(ROOT, "cache/vix.json"))); ds = [d for d in sorted(V) if d in H]
    a, b = np.array([H[d][0] for d in ds]), np.array([V[d] for d in ds]); r, rd = np.corrcoef(a, b)[0, 1], np.corrcoef(np.diff(a), np.diff(b))[0, 1]
    print(f"對照官方台指VIX {len(ds)} 天：相關 {r:.2f}、每日變化相關 {rd:.2f}、平均差 {np.mean(a - b):+.1f}"); assert r > .8 and rd > .5
    # 截斷到 t 日重算，t 日狀態要一樣（沒偷看未來）
    K, _ = cg.load(); D = K["d"]; G = iv_families(D, H)
    for t in np.random.default_rng(1).integers(300, len(D) - 1, 8):
        P = iv_families(D[:t + 1], {d: v for d, v in H.items() if d <= D[t]})
        for k in G:
            for ix, (_, x) in G[k]["V"].items():
                y = P[k]["V"][ix][1][-1]; assert x[t] == y or np.isnan(x[t]) and np.isnan(y), (k, ix, D[t])
    print("自我檢查通過")


if __name__ == "__main__":
    a = sys.argv[1:]
    fetch(a[1]) if a[:1] == ["fetch"] else seed(a[1]) if a[:1] == ["seed"] else selftest() if a == ["selftest"] else run() if not a else print(__doc__)
