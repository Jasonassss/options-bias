#!/usr/bin/env python3
"""每日 walk-forward 快速結算（08:35 排程用，可重跑對帳）。

資料：docs/data/kline_d.json（台指期日K）＋ market.json 籌碼。
切分：2019-2023 選參段 / 2024-至今 驗證段；事件取狀態首日去重；
報酬扣 0.10% 成本；同時印基準（同段隨機日平均）。
只讀 repo 內資料，不連網、不改檔。
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
d = json.load(open(ROOT / "docs/data/kline_d.json"))
dates, o, h, l, c, v = d["d"], d["o"], d["h"], d["l"], d["c"], d["v"]
n = len(c)
COST = 0.0010

def ma(i, k):
    return sum(c[i-k+1:i+1]) / k if i >= k-1 else None

def ema_series(k):
    a = 2/(k+1); out = [c[0]]
    for x in c[1:]:
        out.append(a*x + (1-a)*out[-1])
    return out

def rsi_series(k=14):
    out = [50.0]*n; g = lo = 0.0
    for i in range(1, n):
        ch = c[i]-c[i-1]
        if i <= k:
            g += max(ch, 0)/k; lo += max(-ch, 0)/k
        else:
            g = (g*(k-1)+max(ch, 0))/k; lo = (lo*(k-1)+max(-ch, 0))/k
        out[i] = 100 - 100/(1+g/lo) if lo else 100.0
    return out

def kd_series(k=9):
    K = D = 50.0; ks, ds = [], []
    for i in range(n):
        lo = min(l[max(0, i-k+1):i+1]); hi = max(h[max(0, i-k+1):i+1])
        rsv = (c[i]-lo)/(hi-lo)*100 if hi > lo else 50
        K = K*2/3 + rsv/3; D = D*2/3 + K/3
        ks.append(K); ds.append(D)
    return ks, ds

e12, e26 = ema_series(12), ema_series(26)
dif = [a-b for a, b in zip(e12, e26)]
dea = [dif[0]]
for x in dif[1:]:
    dea.append(dea[-1]*0.8 + x*0.2)
hist = [a-b for a, b in zip(dif, dea)]
rsi = rsi_series(); K, D = kd_series()

def boll(i, k=20):
    m = ma(i, k)
    if m is None: return None
    sd = (sum((x-m)**2 for x in c[i-k+1:i+1])/k) ** 0.5
    return m, m+2*sd, m-2*sd

# 狀態函數：回傳 True/False/None
def above(k):
    return lambda i: c[i] > ma(i, k) if ma(i, k) else None
def cross_up(k1, k2):
    def f(i):
        if i < k2: return None
        return ma(i-1, k1) <= ma(i-1, k2) and ma(i, k1) > ma(i, k2)
    return f

SIGNALS = {
    "站上20日線首日": (above(20), 1, True),
    "站上50日線首日": (above(50), 1, True),
    "站上200日線首日": (above(200), 1, True),
    "跌破20日線首日(做空)": (lambda i: c[i] < ma(i, 20) if ma(i, 20) else None, -1, True),
    "跌破50日線首日(做空)": (lambda i: c[i] < ma(i, 50) if ma(i, 50) else None, -1, True),
    "5/20金叉": (cross_up(5, 20), 1, False),
    "20/60金叉": (cross_up(20, 60), 1, False),
    "55/89金叉": (cross_up(55, 89), 1, False),
    "KD金叉": (lambda i: K[i-1] <= D[i-1] and K[i] > D[i] if i else None, 1, False),
    "KD金叉且K<30": (lambda i: K[i-1] <= D[i-1] and K[i] > D[i] and K[i] < 30 if i else None, 1, False),
    "KD死叉(做空)": (lambda i: K[i-1] >= D[i-1] and K[i] < D[i] if i else None, -1, False),
    "MACD金叉": (lambda i: hist[i-1] <= 0 < hist[i] if i else None, 1, False),
    "MACD金叉且DIF>0": (lambda i: hist[i-1] <= 0 < hist[i] and dif[i] > 0 if i else None, 1, False),
    "MACD金叉且DIF<0": (lambda i: hist[i-1] <= 0 < hist[i] and dif[i] < 0 if i else None, 1, False),
    "RSI14<30首日": (lambda i: rsi[i] < 30, 1, True),
    "RSI14>70首日(做空)": (lambda i: rsi[i] > 70, -1, True),
    "站上布林中線首日": (lambda i: c[i] > boll(i)[0] if boll(i) else None, 1, True),
    "觸布林上軌首日(做空)": (lambda i: c[i] >= boll(i)[1] if boll(i) else None, -1, True),
    "觸布林下軌首日": (lambda i: c[i] <= boll(i)[2] if boll(i) else None, 1, True),
    "創20日新高首日": (lambda i: c[i] > max(h[i-20:i]) if i >= 20 else None, 1, True),
    "創20日新低首日(做空)": (lambda i: c[i] < min(l[i-20:i]) if i >= 20 else None, -1, True),
    "爆量>2倍20日均量首日": (lambda i: v[i] > 2*sum(v[i-20:i])/20 if i >= 20 else None, 1, True),
}

def events(fn, first_day):
    ev, prev = [], False
    for i in range(n):
        cur = fn(i)
        if cur and (not first_day or not prev):
            ev.append(i)
        prev = bool(cur)
    return ev

def stats(idxs, horizon, direction):
    rs = [(c[i+horizon]/c[i]-1)*direction - COST for i in idxs if i+horizon < n]
    if not rs: return "n=0"
    win = sum(r > 0 for r in rs)/len(rs)*100
    return f"n={len(rs)} 勝{win:.0f}% 均{sum(rs)/len(rs)*100:+.2f}%"

print(f"資料 {dates[0]}~{dates[-1]} 共{n}根 收{c[-1]:,.0f}（台指期日K）")
for hz in (5, 20):
    tr = [i for i in range(250, n-hz) if dates[i] < "2024-01-01"]
    va = [i for i in range(250, n-hz) if dates[i] >= "2024-01-01"]
    print(f"基準{hz}日 選參 {stats(tr, hz, 1)}｜驗證 {stats(va, hz, 1)}")
for name, (fn, direction, first) in SIGNALS.items():
    ev = events(fn, first)
    tr = [i for i in ev if dates[i] < "2024-01-01"]
    va = [i for i in ev if dates[i] >= "2024-01-01"]
    print(f"{name}: 5日 選參 {stats(tr,5,direction)} 驗證 {stats(va,5,direction)}"
          f"｜20日 選參 {stats(tr,20,direction)} 驗證 {stats(va,20,direction)}")

# 目前讀數（多週期）
i = n-1
print(f"\n目前 {dates[i]} 收{c[i]:,.0f} 漲跌{c[i]-c[i-1]:+,.0f} ({(c[i]/c[i-1]-1)*100:+.2f}%)")
for k in (5, 10, 20, 34, 43, 50, 55, 60, 87, 89, 200, 284):
    m = ma(i, k); print(f"MA{k} {m:,.0f} 距{(c[i]/m-1)*100:+.2f}%")
b = boll(i); print(f"布林 中{b[0]:,.0f} 上{b[1]:,.0f} 下{b[2]:,.0f} %B{(c[i]-b[2])/(b[1]-b[2])*100:.0f}%")
print(f"KD K{K[i]:.1f} D{D[i]:.1f}｜MACD DIF{dif[i]:,.0f} DEA{dea[i]:,.0f} 柱{hist[i]:+,.0f}(前{hist[i-1]:+,.0f})｜RSI14 {rsi[i]:.1f}")
mas = [ma(i, k) for k in (20, 50, 100, 200)]
disp = (max(mas)-min(mas))/c[i]*100
mas20 = [ma(i-20, k) for k in (20, 50, 100, 200)]
disp20 = (max(mas20)-min(mas20))/c[i-20]*100
print(f"均線離散度 {disp:.2f}%（20日前{disp20:.2f}% 變化{disp-disp20:+.2f}pp）站上{sum(c[i]>m for m in mas)}/4")
for k in (5, 20, 60):
    print(f"近{k}日 高{max(h[i-k+1:i+1]):,.0f} 低{min(l[i-k+1:i+1]):,.0f} 報酬{(c[i]/c[i-k]-1)*100:+.2f}%")
# 週/月合成（以日K分組）
def agg(keyfn):
    groups = {}
    for j, dt in enumerate(dates):
        groups.setdefault(keyfn(dt), []).append(j)
    return [(k, c[idx[-1]]) for k, idx in sorted(groups.items())]
import datetime
wk = agg(lambda dt: datetime.date.fromisoformat(dt).isocalendar()[:2])
mo = agg(lambda dt: dt[:7])
print("週收最後5", [round(x[1]) for x in wk[-5:]],
      "週MA5", round(sum(x[1] for x in wk[-5:])/5),
      "週MA10", round(sum(x[1] for x in wk[-10:])/10))
print("月收最後5", [round(x[1]) for x in mo[-5:]],
      "月MA3", round(sum(x[1] for x in mo[-3:])/3),
      "月MA6", round(sum(x[1] for x in mo[-6:])/6),
      "月MA12", round(sum(x[1] for x in mo[-12:])/12))
# 60分：kline_5m 合成（每12根）
try:
    m5 = json.load(open(ROOT / "docs/data/kline_5m.json"))["bars"]
    bars60 = [m5[j:j+12] for j in range(0, len(m5)-11, 12)]
    closes60 = [b[-1][4] for b in bars60]
    def ma60(k): return sum(closes60[-k:])/k
    print(f"60分K {len(closes60)}根 最後收{closes60[-1]:,.0f} MA5 {ma60(5):,.0f} MA10 {ma60(10):,.0f} MA20 {ma60(20):,.0f}")
except Exception as e:
    print("60分讀取失敗", e)
# 籌碼
m = json.load(open(ROOT / "docs/data/market.json"))
print("外資期貨", m["inst_fut"][-1], "前", m["inst_fut"][-2])
print("PCR", m["pcr"][-1], "VIX", m["vix"][-1], "外資選擇權OI", m["opt_oi"][-1])
print("加權", m["taiex"][-1], "成交額", m["turnover"][-1])
sig = json.load(open(ROOT / "docs/data/signals.json"))
print("signals", sig["data_date"], [a["id"]+":"+a.get("title", "") for a in sig.get("alerts", [])])
