#!/usr/bin/env python3
"""月線量價背離中空觀察（2026-12-25 加入，觀察層、不進燈號）。

來源：「探吃人的簡單股市」2026-12-25 17:22 台北時間貼文
（facebook.com/61595756235330/posts/pfbid02VEqrdZXHjf3pD2rHgG3vKaEXxSxXimTAaWD4VyaHkoGgSpU7d4QFVzWz5U3wWwrbl）。
主張：2026 年 6 月月量天量、高 48,218；之後量縮、9 月再創高
量價背離、月 KD 高檔；10 月量增價跌破季線；中空先看 32k
（圖黃線約 32,000，無精確標、無失效條件、無期限）。

本站量化（自定義，明標非作者原版）：
- 資料：加權月線 OHLC 用 Yahoo ^TWII 月線；月成交金額用證交所
  FMTQIK 逐日成交金額聚合（官方口徑，與作者圖上數字略有出入：
  如 2026-06 官方月額 290,613 億 vs 作者圖 275,011 億，方向一致）。
  量一律用「日均成交金額」消除每月交易日數差異；月總額口徑並列對照。
- 事件 A 背離：月高創此前 12 個月新高，且日均金額 <= 此前 6 個月
  最大日均金額（天量月）的 X%（選定 70%，敏感度 60/80），
  且日均金額連縮（本月<上月<上上月）為加強版分開統計；6 個月去重。
- 事件 B 確認：A 後 3 個月內出現「量增價跌月（收盤跌、日均金額升）
  且月收盤跌破季線（60 日均線，證交所逐日收盤計算）」，
  B 以確認月為事件月；無 A 的同型確認月作對照組。
- 結算後 3/6/12 個月報酬、12 個月內最大回撤（月低點對事件月收盤）、
  12 個月內觸及 -20% 與 -36%（約 49,968->32,000 幅度）比例，
  對照任意月基準。指數不可交易，毛報酬未扣成本。
- 組合測試（HANDOFF 規則 8）：A+月 KD K>=80、A+月 RSI14>=70、
  A 後 B 確認，三組並列，不挑最好看的。

用法：python3 backtests/monthly_vol_divergence.py [backtest|live|selftest]
live 由 daily_settle.py 每日呼叫，抓 Yahoo 月線＋證交所近 18 個月
FMTQIK，寫 docs/data/monthly_vol.json；抓取失敗保留舊檔不覆寫。
事件前向累積不覆寫，結算後 3/6/12 個月。
"""
import datetime as dt
import json, statistics, sys, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "docs/data/monthly_vol.json"
X_MAIN, DEDUP = 70, 6
TARGET = 32000


def _get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    return json.load(urllib.request.urlopen(req, timeout=30))


def fetch_yahoo_monthly():
    d = _get("https://query1.finance.yahoo.com/v8/finance/chart/"
             "%5ETWII?range=max&interval=1mo")
    r = d["chart"]["result"][0]; q = r["indicators"]["quote"][0]
    tz = dt.timezone(dt.timedelta(hours=8)); bars = {}
    for i, ts in enumerate(r["timestamp"]):
        if q["close"][i] is None:
            continue
        ym = dt.datetime.fromtimestamp(ts, tz).strftime("%Y-%m")
        b = {"ym": ym, "o": q["open"][i], "h": q["high"][i],
             "l": q["low"][i], "c": q["close"][i]}
        if ym in bars:  # 當月可能重複列（進行中月），合併高低、取最後收盤
            old = bars[ym]
            b["h"] = max(old["h"], b["h"]); b["l"] = min(old["l"], b["l"])
            b["o"] = old["o"]
        bars[ym] = b
    return [bars[k] for k in sorted(bars)]


def fetch_twse_month(ym):
    """回傳該月逐日 [(date, 成交金額億, 收盤)]。"""
    d = _get("https://www.twse.com.tw/rwd/zh/afterTrading/FMTQIK"
             f"?date={ym.replace('-', '')}01&response=json")
    rows = []
    for r in d.get("data") or []:
        try:
            rows.append((r[0].strip(), int(r[2].replace(",", "")) / 1e8,
                         float(r[4].replace(",", ""))))
        except Exception:
            continue
    return rows


def month_range(end_ym, n):
    y, m = int(end_ym[:4]), int(end_ym[5:7]); out = []
    for _ in range(n):
        out.append(f"{y:04d}-{m:02d}")
        m -= 1
        if m == 0:
            m = 12; y -= 1
    return list(reversed(out))


def build_bars(months_back=None):
    bars = fetch_yahoo_monthly()
    if months_back:
        bars = bars[-months_back:]
    daily_close = []  # (ym, close) 逐日，供季線
    for b in bars:
        rows = fetch_twse_month(b["ym"])
        b["days"] = len(rows)
        b["val"] = round(sum(v for _, v, _ in rows))          # 月總額（億）
        b["avgval"] = round(b["val"] / len(rows)) if rows else None  # 日均（億）
        daily_close += [(b["ym"], c) for _, _, c in rows]
    # 季線：每月最後交易日的 60 日均線
    closes = [c for _, c in daily_close]
    idx = {}
    for j, (ym, _) in enumerate(daily_close):
        idx[ym] = j
    for b in bars:
        j = idx.get(b["ym"])
        b["ma60"] = round(statistics.mean(closes[j - 59:j + 1]), 1) \
            if j is not None and j >= 59 else None
    return [b for b in bars if b["avgval"]]


def kd_rsi(bars):
    k = d_ = 50.0; gains = losses = None; prev_c = None
    for i, b in enumerate(bars):
        if i >= 8:
            seg = bars[i - 8:i + 1]
            hh = max(x["h"] for x in seg); ll = min(x["l"] for x in seg)
            rsv = 100 * (b["c"] - ll) / (hh - ll) if hh > ll else 50
            k = 2 / 3 * k + 1 / 3 * rsv; d_ = 2 / 3 * d_ + 1 / 3 * k
            b["k"], b["d"] = round(k, 1), round(d_, 1)
        if prev_c is not None:
            ch = b["c"] - prev_c
            g, l = max(ch, 0), max(-ch, 0)
            if gains is None:
                gains, losses = g, l
            else:
                gains = (gains * 13 + g) / 14; losses = (losses * 13 + l) / 14
            b["rsi"] = round(100 - 100 / (1 + gains / losses), 1) if losses else 100.0
        prev_c = b["c"]
    return bars


def is_a(bars, i, x=X_MAIN, shrink=False, total=False):
    if i < 12:
        return False
    if bars[i]["h"] <= max(b["h"] for b in bars[i - 12:i]):
        return False
    key = "val" if total else "avgval"
    peak = max(b[key] for b in bars[i - 6:i])
    if bars[i][key] > peak * x / 100:
        return False
    if shrink and not (bars[i]["avgval"] < bars[i - 1]["avgval"]
                       < bars[i - 2]["avgval"]):
        return False
    return True


def is_confirm(bars, i):
    if i < 1 or bars[i]["ma60"] is None:
        return False
    return (bars[i]["c"] < bars[i - 1]["c"]
            and bars[i]["avgval"] > bars[i - 1]["avgval"]
            and bars[i]["c"] < bars[i]["ma60"])


def outcome(bars, i):
    o = {}
    for k in (3, 6, 12):
        o[k] = (bars[i + k]["c"] / bars[i]["c"] - 1) * 100 \
            if i + k < len(bars) else None
    seg = bars[i + 1:i + 13]
    o["dd"] = (min(b["l"] for b in seg) / bars[i]["c"] - 1) * 100 if seg else None
    o["hit20"] = bool(seg) and min(b["l"] for b in seg) <= bars[i]["c"] * 0.8
    o["hit36"] = bool(seg) and min(b["l"] for b in seg) <= bars[i]["c"] * 0.64
    o["full12"] = i + 12 < len(bars)
    return o


def summarize(name, ev):
    if not ev:
        print(f"{name}: n=0"); return
    parts = []
    for k in (3, 6, 12):
        vals = [e[k] for e in ev if e.get(k) is not None]
        if vals:
            parts.append(f"{k}月跌{round(100*sum(v<0 for v in vals)/len(vals))}%"
                         f"均{statistics.mean(vals):+.1f}%(n{len(vals)})")
    full = [e for e in ev if e["full12"]]
    if full:
        parts.append(f"12月內最大回撤均{statistics.mean(e['dd'] for e in full):.1f}%"
                     f" 觸-20% {round(100*sum(e['hit20'] for e in full)/len(full))}%"
                     f" 觸-36% {round(100*sum(e['hit36'] for e in full)/len(full))}%"
                     f"(n{len(full)})")
    print(f"{name}: n={len(ev)} " + " ".join(parts)
          + " | " + ",".join(e["ym"] for e in ev))


def collect(bars, pred, dedup=DEDUP):
    ev, last = [], -99
    for i in range(12, len(bars)):
        if pred(i) and i - last >= dedup:
            last = i
            ev.append(outcome(bars, i) | {"ym": bars[i]["ym"]})
    return ev


def backtest():
    bars = kd_rsi(build_bars())
    print(f"資料 加權月線 {bars[0]['ym']}~{bars[-1]['ym']} 共{len(bars)}月；"
          "量=證交所成交金額日均（億）；毛報酬未扣成本")
    summarize("基準 任意月", collect(bars, lambda i: True, dedup=1))
    for x in (60, 70, 80):
        summarize(f"A 背離 X={x}%", collect(bars, lambda i, x=x: is_a(bars, i, x)))
    summarize("A 背離 X=70%+連縮", collect(bars, lambda i: is_a(bars, i, 70, shrink=True)))
    summarize("A 背離 X=70% 月總額口徑",
              collect(bars, lambda i: is_a(bars, i, 70, total=True)))
    a_idx = [i for i in range(12, len(bars)) if is_a(bars, i)]
    summarize("A+月KD K>=80",
              collect(bars, lambda i: is_a(bars, i) and bars[i].get("k", 0) >= 80))
    summarize("A+月RSI>=70",
              collect(bars, lambda i: is_a(bars, i) and bars[i].get("rsi", 0) >= 70))
    summarize("B 確認(A後3月內)",
              collect(bars, lambda i: is_confirm(bars, i)
                      and any(i - 3 <= a <= i for a in a_idx)))
    summarize("對照 確認型態無A",
              collect(bars, lambda i: is_confirm(bars, i)
                      and not any(i - 6 <= a <= i for a in a_idx)))
    cur = bars[-1]
    print("目前", {k: cur.get(k) for k in
                   ("ym", "h", "l", "c", "val", "avgval", "ma60", "k", "d", "rsi")})
    for b in bars[-8:]:
        print(b["ym"], "高", round(b["h"]), "收", round(b["c"]),
              "月額億", b["val"], "日均億", b["avgval"], "季線", b["ma60"],
              "A" if is_a(bars, bars.index(b)) else "",
              "確認" if is_confirm(bars, bars.index(b)) else "")


def live():
    try:
        bars = kd_rsi(build_bars(months_back=30))
    except Exception as ex:
        print("monthly_vol 抓取失敗保留舊檔:", ex); return None
    cur, prev = bars[-1], bars[-2]
    # 最近一次 A 與其後 B（近 18 個月內掃描）
    a_ym = b_ym = None
    for i in range(max(12, len(bars) - 18), len(bars)):
        if is_a(bars, i):
            a_ym = bars[i]["ym"]
        if a_ym and is_confirm(bars, i) and bars[i]["ym"] >= a_ym:
            b_ym = bars[i]["ym"]
    peak6 = max(b["avgval"] for b in bars[-7:-1])
    reading = {
        "ym": cur["ym"], "close": round(cur["c"], 2),
        "high": round(cur["h"], 2), "low": round(cur["l"], 2),
        "val": cur["val"], "avgval": cur["avgval"], "days": cur["days"],
        "peak_avgval_6m": peak6,
        "avgval_vs_peak_pct": round(100 * cur["avgval"] / peak6),
        "ma60": cur["ma60"],
        "below_ma60": bool(cur["ma60"] and cur["c"] < cur["ma60"]),
        "k": cur.get("k"), "d": cur.get("d"), "rsi": cur.get("rsi"),
        "a_ym": a_ym, "b_ym": b_ym,
        "target": TARGET,
        "target_dist_pct": round((TARGET / cur["c"] - 1) * 100, 1),
        "months": [{"ym": b["ym"], "h": round(b["h"]), "c": round(b["c"]),
                    "val": b["val"], "avgval": b["avgval"]}
                   for b in bars[-8:]],
    }
    old = {}
    if OUT.exists():
        try:
            old = json.loads(OUT.read_text())
        except Exception:
            old = {}
    events = {(e["ym"], e["kind"]): e for e in old.get("events", [])}
    by_ym = {b["ym"]: i for i, b in enumerate(bars)}
    for ym, kind in ((a_ym, "A"), (b_ym, "B")):
        if not ym or (ym, kind) in events:
            continue
        i = by_ym[ym]
        events[(ym, kind)] = {"ym": ym, "kind": kind,
                              "close": round(bars[i]["c"], 2),
                              "ret3": None, "ret6": None, "ret12": None,
                              "min_low": None, "hit_target": False}
    for e in events.values():
        i = by_ym.get(e["ym"])
        if i is None:
            continue
        for k in (3, 6, 12):
            if e[f"ret{k}"] is None and i + k < len(bars):
                e[f"ret{k}"] = round((bars[i + k]["c"] / bars[i]["c"] - 1) * 100, 2)
        seg = bars[i + 1:]
        if seg:
            e["min_low"] = round(min(b["l"] for b in seg), 2)
            e["hit_target"] = e["min_low"] <= TARGET
    out = {"updated": cur["ym"],
           "method": "加權月線：A=月高創12月新高+日均成交金額<=此前6月天量月70%"
                     "（證交所FMTQIK官方金額）；B=A後3月內量增價跌+月收破季線(60日均)；"
                     "結算後3/6/12月與32,000目標；失效本站自定：月收站回季線且"
                     "日均金額回升創6月新高（作者未給失效）",
           "reading": reading,
           "events": sorted(events.values(), key=lambda e: e["ym"], reverse=True)}
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1))
    print("monthly_vol.json:", reading["ym"], "A", a_ym, "B", b_ym,
          "收", reading["close"], "距32k", reading["target_dist_pct"], "%")
    return out


def selftest():
    bars = [{"ym": f"2020-{i % 12 + 1:02d}", "o": 100, "h": 100 + i,
             "l": 90, "c": 100 + i, "val": 1000, "avgval": 100,
             "ma60": 90} for i in range(24)]
    bars[20].update(h=200, c=190, avgval=60)
    bars[19].update(avgval=90); bars[18].update(avgval=95)
    assert is_a(bars, 20, 70) and is_a(bars, 20, 70, shrink=True)
    bars[21].update(c=150, avgval=80, ma60=170)
    assert is_confirm(bars, 21)
    print("selftest ok")


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "live"
    {"backtest": backtest, "live": live, "selftest": selftest}[cmd]()
