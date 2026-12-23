#!/usr/bin/env python3
"""haruto11d 代理回測（觀察層、不進燈號）。
A 代理（疑似）= 三大法人 Call 未平倉 (BC+SC) / Put 未平倉 (BP+SP)，近250日百分位；
B 精神代理（非本體）= 外資大台 空方未平倉 / 多方未平倉，近250日百分位；
浮動轉折價 = (VWAP20 + MA20) / 2，站上做多、跌破空手（另比翻轉做空與持有）。
原版公式未公開，口徑見 build_market.haruto。價格 = docs/data/kline_d.json。
用法: python3 backtests/haruto11d.py
"""
import json, os, statistics, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import build_market as bm

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
hr = bm.haruto(os.path.join(ROOT, "cache"), n=100000)
days = hr["days"]
kd = json.load(open(os.path.join(ROOT, "docs/data/kline_d.json"), encoding="utf-8"))
px = dict(zip(kd["d"], kd["c"]))
seq = [(d["d"], px[d["d"]], d) for d in days if d["d"] in px]
print(f"A/B 樣本 {seq[0][0]}..{seq[-1][0]} 共 {len(seq)} 日")


def stats(idxs, label):
    out = []
    for h in (1, 5, 20):
        rets = [seq[i + h][1] / seq[i][1] - 1 for i in idxs if i + h < len(seq)]
        if rets:
            out.append(f"{h}日 n={len(rets)} 跌{sum(r < 0 for r in rets) / len(rets):.0%} "
                       f"均{sum(rets) / len(rets):+.2%}")
    print(label, "；".join(out))


def events(idxs, gap=20):
    ev, last = [], -999
    for i in idxs:
        if i - last >= gap:
            ev.append(i)
            last = i
    return ev


stats(range(len(seq)), "基準        ")
for label, cond in [("A_pct>=80 擁擠", lambda d: d["a_pct"] >= 80),
                    ("A_pct<=20 恐慌", lambda d: d["a_pct"] <= 20),
                    ("B_pct>=80 空擁擠", lambda d: d["b_pct"] >= 80),
                    ("B_pct<=20 空退潮", lambda d: d["b_pct"] <= 20)]:
    idx = [i for i, (_, _, d) in enumerate(seq) if cond(d)]
    stats(idx, label)
    stats(events(idx), f"  {label} 事件{len(events(idx))}次(20日去重)")
print("最新:", seq[-1][0], seq[-1][2])

# 浮動轉折價：VWAP20（典型價量加權）+ MA20 平均，次日報酬、換倉成本 0.10%
dates, closes = kd["d"], kd["c"]
hi = dict(zip(dates, kd["h"])); lo = dict(zip(dates, kd["l"])); vol = dict(zip(dates, kd["v"]))


def pivot_backtest(start):
    rows = []
    for i in range(19, len(dates) - 1):
        if dates[i] < start:
            continue
        w = dates[i - 19:i + 1]
        tv = sum(vol[d] or 0 for d in w)
        vwap = (sum(((hi[d] + lo[d] + px[d]) / 3) * (vol[d] or 0) for d in w) / tv
                if tv else statistics.mean(closes[i - 19:i + 1]))
        pivot = (vwap + statistics.mean(closes[i - 19:i + 1])) / 2
        rows.append((dates[i], closes[i], pivot, closes[i + 1] / closes[i] - 1))
    for name, pos in [("持有不動", lambda c, p: 1),
                      ("上多下空翻轉", lambda c, p: 1 if c >= p else -1),
                      ("上多下空手", lambda c, p: 1 if c >= p else 0)]:
        eq = peak = 1.0; mdd = 0.0; prev = None
        for _, c, p, r in rows:
            q = pos(c, p)
            cost = 0.001 * abs(q - prev) if prev is not None else 0
            eq *= 1 + q * r - cost; prev = q
            peak = max(peak, eq); mdd = min(mdd, eq / peak - 1)
        print(f"轉折 {rows[0][0]}..{rows[-1][0]} {name}: 累計{eq - 1:+.1%} 最大回撤{mdd:.1%}")


pivot_backtest("2024-01-01")
pivot_backtest("2019-01-01")
