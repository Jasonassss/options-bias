#!/usr/bin/env python3
"""PCR 方向定版回測（2026-12-28 使用者要求：回測歷史看哪個解讀比較準）。

問題：全站 PCR 解讀相反。
  A 台灣慣例（規則 calc.js / 總覽 pages.js / 溫度 decision.js）：
    全市場未平倉 PCR >=110% 偏多、<=90% 偏空。
  B OI 圖卡（oicard.js / build_market.py 圖卡計分）：
    PCR <70% 偏樂觀計 +1、>110% 偏保守計 -1。
兩邊同一條序列：期交所 pcRatioDown 全市場未平倉 PCR（cache/pcr_*.csv）。
成交量 PCR 為次要對照，分開口徑不混比。本合約 PCR 無歷史序列，不測。

方法（固定站上既有門檻 70/90/110，不調參防過擬合）：
  - 訊號日 t 盤後已知 PCR，前瞻報酬 = 台指期日K close[t+h]/close[t]-1，h=1/5/20。
  - A、B 各用自己門檻比一次；再用同門檻（>=110 與 <=90）只比方向一次。
  - 全天數（重疊）與事件去重（進入區間第一天）都報。
  - 分段 2023-24 / 2025-26、200MA 上下 regime、週三結算日分開。
  - 組合：PCR 區間 x 200MA regime（HANDOFF 規則8 指標測試含組合）。
  - 勝率/均值/中位數/相對全樣本基準超額。方向化報酬：做多訊號=+報酬、做空訊號=-報酬。
只回測定版建議，不改計分、不動燈號。
重跑：python3 backtests/pcr_direction.py
"""
import csv, glob, json, os, statistics
from datetime import datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

def load_pcr():
    rows = {}
    for f in sorted(glob.glob(os.path.join(ROOT, "cache", "pcr_*.csv"))):
        with open(f, encoding="utf-8-sig") as fh:
            for r in csv.DictReader(fh):
                try:
                    d = datetime.strptime(r["日期"].strip(), "%Y/%m/%d").strftime("%Y-%m-%d")
                    rows[d] = {"vol": float(r["買賣權成交量比率%"]),
                               "oi": float(r["買賣權未平倉量比率%"])}
                except (KeyError, ValueError):
                    continue
    return rows

def load_kline():
    with open(os.path.join(ROOT, "docs", "data", "kline_d.json")) as fh:
        k = json.load(fh)
    return k["d"], k["c"]

PCR = load_pcr()
DATES, CLOSE = load_kline()
IDX = {d: i for i, d in enumerate(DATES)}
MA200 = [None] * len(CLOSE)
for i in range(len(CLOSE)):
    if i >= 199:
        MA200[i] = sum(CLOSE[i-199:i+1]) / 200

# 有 PCR 且有 K 線的交易日（依 K 線順序）
DAYS = [d for d in DATES if d in PCR]
HORIZONS = (1, 5, 20)

def fwd(d, h):
    i = IDX[d]
    if i + h >= len(CLOSE):
        return None
    return CLOSE[i+h] / CLOSE[i] - 1

def stats(rets, base_mean):
    rets = [r for r in rets if r is not None]
    if not rets:
        return {"n": 0}
    return {"n": len(rets),
            "win": round(100 * sum(1 for r in rets if r > 0) / len(rets), 1),
            "mean": round(100 * statistics.mean(rets), 2),
            "med": round(100 * statistics.median(rets), 2),
            "excess": round(100 * (statistics.mean(rets) - base_mean), 2)}

BASE = {h: statistics.mean([r for r in (fwd(d, h) for d in DAYS) if r is not None])
        for h in HORIZONS}

def zone_days(kind, lo, hi, days=DAYS):
    """kind: 'oi'|'vol'；回傳 (高區日, 低區日, 中間日)。高: >=hi（B 用 >110 另處理）, 低: <=lo。"""
    hi_d = [d for d in days if PCR[d][kind] >= hi]
    lo_d = [d for d in days if PCR[d][kind] <= lo]
    mid_d = [d for d in days if lo < PCR[d][kind] < hi]
    return hi_d, lo_d, mid_d

def events(days_in_zone, kind, lo, hi, side):
    """進入區間第一天（前一有PCR交易日不在同區間）。"""
    pos = {d: i for i, d in enumerate(DAYS)}
    out = []
    for d in days_in_zone:
        i = pos[d]
        if i == 0:
            out.append(d); continue
        prev = PCR[DAYS[i-1]][kind]
        in_prev = prev >= hi if side == "hi" else prev <= lo
        if not in_prev:
            out.append(d)
    return out

def report_group(label, days, sign):
    """sign=+1 做多解讀 / -1 做空解讀；印方向化統計。"""
    line = {"label": label, "days": len(days)}
    for h in HORIZONS:
        rets = [sign * r for r in (fwd(d, h) for d in days) if r is not None]
        line[f"h{h}"] = stats(rets, sign * BASE[h])
    return line

def fmt(line):
    parts = [f"{line['label']:<38} 天數{line['days']:>4}"]
    for h in HORIZONS:
        s = line[f"h{h}"]
        if s["n"]:
            parts.append(f"{h}日 n={s['n']} 勝{s['win']}% 均{s['mean']:+.2f}% 中位{s['med']:+.2f}% 超額{s['excess']:+.2f}%")
        else:
            parts.append(f"{h}日 n=0")
    return " | ".join(parts)

out = {"generated": "2026-12-28", "pcr_days": len(DAYS),
       "range": [DAYS[0], DAYS[-1]],
       "baseline": {str(h): {"win": round(100*sum(1 for d in DAYS if (fwd(d,h) or 0) > 0)
                                            / sum(1 for d in DAYS if fwd(d,h) is not None), 1),
                             "mean": round(100*BASE[h], 2)} for h in HORIZONS},
       "sections": {}}

def section(name, lines):
    out["sections"][name] = lines
    print(f"\n== {name} ==")
    for ln in lines:
        print(fmt(ln))

print(f"PCR 全市場未平倉 {len(DAYS)} 天 {DAYS[0]}~{DAYS[-1]}；台指期日K至 {DATES[-1]}")
print("基準（全部PCR日做多）: " + " | ".join(
    f"{h}日 勝{out['baseline'][str(h)]['win']}% 均{out['baseline'][str(h)]['mean']:+.2f}%"
    for h in HORIZONS))

# --- 1. 各用自己門檻（全天數）---
hi110, lo90, mid = zone_days("oi", 90, 110)
lo70 = [d for d in DAYS if PCR[d]["oi"] < 70]
hi110s = [d for d in DAYS if PCR[d]["oi"] > 110]
section("1 各用自己門檻・全天數（未平倉PCR）", [
    report_group("A 高>=110 偏多(做多)", hi110, +1),
    report_group("A 低<=90 偏空(做空)", lo90, -1),
    report_group("B 低<70 偏樂觀(做多)", lo70, +1),
    report_group("B 高>110 偏保守(做空)", hi110s, -1),
    report_group("中間 90~110 (做多對照)", mid, +1),
])

# --- 2. 同門檻只比方向（原始前瞻報酬，做多口徑）---
section("2 同門檻只比方向・原始報酬(做多口徑)", [
    report_group("高>=110 原始報酬", hi110, +1),
    report_group("低<=90 原始報酬", lo90, +1),
    report_group("低<70 原始報酬", lo70, +1),
])

# --- 3. 事件去重（進入區間第一天）---
section("3 事件去重（進入區間第一天）", [
    report_group("A 高>=110 事件做多", events(hi110, "oi", 90, 110, "hi"), +1),
    report_group("A 低<=90 事件做空", events(lo90, "oi", 90, 110, "lo"), -1),
    report_group("B 低<70 事件做多", events(lo70, "oi", 70, 110, "lo"), +1),
    report_group("B 高>110 事件做空", events(hi110s, "oi", 70, 110, "hi"), -1),
])

# --- 4. 分段 ---
for name, days in [("2023-24", [d for d in DAYS if d < "2025-01-01"]),
                   ("2025-26", [d for d in DAYS if d >= "2025-01-01"])]:
    h_, l_, _ = zone_days("oi", 90, 110, days)
    l70 = [d for d in days if PCR[d]["oi"] < 70]
    section(f"4 分段 {name}（{len(days)}天）", [
        report_group("A 高>=110 做多", h_, +1),
        report_group("A 低<=90 做空", l_, -1),
        report_group("B 低<70 做多", l70, +1),
        report_group("B 高>110 做空", [d for d in days if PCR[d]["oi"] > 110], -1),
    ])

# --- 5. 200MA regime + 組合 ---
above = [d for d in DAYS if MA200[IDX[d]] and CLOSE[IDX[d]] > MA200[IDX[d]]]
below = [d for d in DAYS if MA200[IDX[d]] and CLOSE[IDX[d]] <= MA200[IDX[d]]]
for name, days in [("200MA上", above), ("200MA下", below)]:
    h_, l_, _ = zone_days("oi", 90, 110, days)
    section(f"5 regime {name}（{len(days)}天）x PCR組合", [
        report_group("A 高>=110 做多", h_, +1),
        report_group("A 低<=90 做空", l_, -1),
        report_group("B 低<70 做多", [d for d in days if PCR[d]["oi"] < 70], +1),
        report_group("B 高>110 做空", [d for d in days if PCR[d]["oi"] > 110], -1),
    ])

# --- 6. 週三結算日分開 ---
wed = [d for d in DAYS if datetime.strptime(d, "%Y-%m-%d").weekday() == 2]
nonwed = [d for d in DAYS if d not in set(wed)]
for name, days in [("週三(結算日)", wed), ("非週三", nonwed)]:
    h_, l_, _ = zone_days("oi", 90, 110, days)
    section(f"6 {name}（{len(days)}天）", [
        report_group("A 高>=110 做多", h_, +1),
        report_group("A 低<=90 做空", l_, -1),
    ])

# --- 7. 成交量 PCR 次要對照（分開口徑）---
vh, vl, _ = zone_days("vol", 90, 110)
section("7 成交量PCR次要對照（同門檻90/110）", [
    report_group("成交 高>=110 原始報酬", vh, +1),
    report_group("成交 低<=90 原始報酬", vl, +1),
    report_group("成交 低<70 原始報酬", [d for d in DAYS if PCR[d]["vol"] < 70], +1),
])

# --- 8. PCR 水準與前瞻報酬相關 ---
for h in HORIZONS:
    pairs = [(PCR[d]["oi"], fwd(d, h)) for d in DAYS if fwd(d, h) is not None]
    xs = [p[0] for p in pairs]; ys = [p[1] for p in pairs]
    mx, my = statistics.mean(xs), statistics.mean(ys)
    cov = sum((x-mx)*(y-my) for x, y in pairs)
    corr = cov / (sum((x-mx)**2 for x in xs) * sum((y-my)**2 for y in ys)) ** 0.5
    print(f"\n相關 PCR水準 vs {h}日報酬: r={corr:+.3f} (n={len(pairs)})")
    out.setdefault("corr", {})[str(h)] = round(corr, 3)

with open(os.path.join(ROOT, "backtests", "pcr_direction_result.json"), "w") as fh:
    json.dump(out, fh, ensure_ascii=False, indent=1)
print("\n結果寫入 backtests/pcr_direction_result.json")
