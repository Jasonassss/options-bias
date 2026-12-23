#!/usr/bin/env python3
"""二哥不接刀警戒代理回測（觀察層、不進燈號）。
黃燈 = 小台散戶比近250日百分位>=80 且 賣方壓(SC+BP)占比百分位>=80。
原版是盤中 BPSC 主動分類＋微台散戶即時值；本站盤後代理，口徑見 build_market.erge。
價格 = docs/data/kline_d.json 台指期近月收盤。用法: python3 backtests/erge_noknife.py
"""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import build_market as bm

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
eg = bm.erge(os.path.join(ROOT, "cache"), n=100000)
days = eg["days"]
kd = json.load(open(os.path.join(ROOT, "docs/data/kline_d.json"), encoding="utf-8"))
px = dict(zip(kd["d"], kd["c"])) if isinstance(kd, dict) and "d" in kd else {r["d"]: r["c"] for r in kd}
seq = [(d["d"], px[d["d"]], d) for d in days if d["d"] in px]
print(f"樣本 {seq[0][0]}..{seq[-1][0]} 共 {len(seq)} 日")


def stats(idxs, label):
    out = []
    for h in (1, 5, 20):
        rets = [seq[i + h][1] / seq[i][1] - 1 for i in idxs if i + h < len(seq)]
        if rets:
            out.append(f"{h}日 n={len(rets)} 跌{sum(r < 0 for r in rets) / len(rets):.0%} "
                       f"均{sum(rets) / len(rets):+.2%}")
    print(label, "；".join(out))


stats(range(len(seq)), "基準        ")
for rt, st in ((70, 70), (80, 80), (90, 80)):
    idx = [i for i, (_, _, d) in enumerate(seq)
           if d["retail_pct"] >= rt and d["seller_pct"] >= st]
    stats(idx, f"散戶>={rt}&賣壓>={st}")
    ev, last = [], -99
    for i in idx:
        if i - last >= 20:
            ev.append(i)
            last = i
    stats(ev, f"  事件({len(ev)}次,20日去重)")
print("最新:", seq[-1][0], seq[-1][2])
