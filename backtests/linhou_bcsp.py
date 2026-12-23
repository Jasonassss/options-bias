#!/usr/bin/env python3
"""林浩文外資合成多單 BC+SP 代理回測（觀察層、不進燈號）。
狀態 = 外資 Call 未平倉淨>0 且 Put 未平倉淨<0（期交所法人表全到期月合計）。
價格 = docs/data/kline_d.json 台指期近月收盤。用法: python3 backtests/linhou_bcsp.py
"""
import glob, json, os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import build_market as bm

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
lh = bm.linhou(os.path.join(ROOT, "cache"), n=100000)
days = lh["days"]
kd = json.load(open(os.path.join(ROOT, "docs/data/kline_d.json"), encoding="utf-8"))
px = dict(zip(kd["d"], kd["c"])) if isinstance(kd, dict) and "d" in kd else {r["d"]: r["c"] for r in kd}
seq = [(d["d"], px[d["d"]], d) for d in days if d["d"] in px]
print(f"樣本 {seq[0][0]}..{seq[-1][0]} 共 {len(seq)} 日")

def stats(idxs, label):
    out = []
    for h in (1, 5, 20):
        rets = [seq[i + h][1] / seq[i][1] - 1 for i in idxs if i + h < len(seq)]
        if rets:
            out.append(f"{h}日 n={len(rets)} 勝{sum(r > 0 for r in rets) / len(rets):.0%} 均{sum(rets) / len(rets):+.2%}")
    print(label, "；".join(out))

state = lambda d: d["call_oi"] > 0 and d["put_oi"] < 0
stats(range(len(seq)), "基準    ")
stats([i for i, (_, _, d) in enumerate(seq) if state(d)], "BC+SP狀態")
ev, last = [], -99
for i, (_, _, d) in enumerate(seq):
    if state(d) and (i == 0 or not state(seq[i - 1][2])) and i - last >= 20:
        ev.append(i); last = i
stats(ev, f"進入事件({len(ev)}次,20日去重)")
low3 = [i for i in range(2, len(seq)) if state(seq[i][2]) and
        sum(seq[j][2]["call_trade"] > 0 and seq[j][2]["call_oi"] >= seq[j - 1][2]["call_oi"]
            for j in range(i - 2, i + 1)) >= 2]
stats(low3, "狀態+近3日低吸>=2")
print("最新:", seq[-1][0], seq[-1][2])
