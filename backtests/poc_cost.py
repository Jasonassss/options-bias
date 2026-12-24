#!/usr/bin/env python3
"""量價累計成本區 POC 觀察（2026-12-24 加入，觀察層、不進燈號）。

來源：Rex 量化研究室 @rexquantlab 回覆鴻勁 7769 持股者，主張一再破底
會往下方量價累計成本區靠近再爆大量（圖指 1500）。原圖回溯參數只寫
「20」單位不明、各條無數值，算法不透明；本檔為本站自定義代理、非原版。

定義（明標）：近 120 日日K，價格以 0.5% 對數分箱，每日成交量按當日
高低區間重疊比例分配到各箱（假設量在區間內均勻，實際成交分佈未知）。
POC＝全窗最大堆積箱；上方/下方成本區＝現價上/下方最近的量峰箱
（3 箱平滑局部最大且佔全窗量 >=0.5%）。舊成交持股人可能已換手，
成本區不是保證支撐/壓力，只結算靠近後報酬。

事件（10 日去重、量比＝當日量/前 20 日均量）：
- below_touch：昨收在下方成本區上方 2% 內、當日低點觸及成本區
  （<= 成本區*1.01）、收盤仍在成本區上方、量比 >=1.5。
- above_reject：昨收在上方成本區下方 2% 內、當日高點觸及
  （>= 成本區*0.99）、收盤仍在成本區下方、量比 >=1.5。
- above_break：同上但收盤站上成本區。
結算後 5/20 日報酬。標的：台指期（kline_d.json，2019 起）+
台積電 2330/中華電信 2412（multik.json 日K含量）。
用法：python3 backtests/poc_cost.py [backtest|live|selftest]
live 由 daily_settle.py 呼叫（update.yml 盤後排程與 push 觸發都會跑），
寫 docs/data/poc.json，事件前向累積不覆寫。
新鮮度守衛（2026-12-24 修）：台北時間 15:00 前不納入當日未收盤日K
（multik 盤中會先出現當日部分量 bar、kline_d 期交所日盤約 15:00 後
才公布，兩者日期不一致時舊版 updated=max 會掩蓋落後標的）；updated
改記三標的最舊日期，卡片逐標的標日期並在不一致時警示。休市日
last bar 為前一交易日，照常納入、日期明標，不會被誤認即時。
"""
import datetime as dt
import json, math, statistics, sys
from pathlib import Path

TW = dt.timezone(dt.timedelta(hours=8))

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "docs/data/poc.json"
BIN = math.log(1.005)          # 0.5% 價格箱
WINDOW, DIST, VR = 120, 2.0, 1.5
SYMBOLS = [("TXF", "台指期"), ("2330", "台積電 2330"), ("2412", "中華電信 2412")]


def completed_bars(bars, now=None):
    """剔除台北時間 15:00 前的當日未收盤 bar（部分量不可進量價分佈、
    盤中價不可標「收」、事件不可用未完成 bar 登錄）。"""
    now = now or dt.datetime.now(TW)
    today = now.date().isoformat()
    if now.hour >= 15:
        return bars
    return [b for b in bars if b["d"] < today]


def load_bars():
    k = json.loads((ROOT / "docs/data/kline_d.json").read_text())
    tx = [{"d": k["d"][i], "o": k["o"][i], "h": k["h"][i], "l": k["l"][i],
           "c": k["c"][i], "v": k["v"][i] or 0} for i in range(len(k["d"]))]
    m = json.loads((ROOT / "docs/data/multik.json").read_text())["items"]
    return {"TXF": tx, "2330": m["s2330"]["bars"], "2412": m["s2412"]["bars"]}


def profile(bars):
    vol = {}
    for b in bars:
        lo, hi, v = b["l"], b["h"], b["v"] or 0
        if v <= 0 or hi <= 0 or lo <= 0:
            continue
        a = int(math.floor(math.log(lo) / BIN))
        z = int(math.floor(math.log(hi) / BIN))
        if z == a:
            vol[a] = vol.get(a, 0) + v
            continue
        tot = math.log(hi) - math.log(lo)
        for x in range(a, z + 1):
            seg = min(math.log(hi), (x + 1) * BIN) - max(math.log(lo), x * BIN)
            if seg > 0:
                vol[x] = vol.get(x, 0) + v * seg / tot
    return vol


def zones(vol, close):
    """回 (poc, above, below)，各為 (價位, 佔全窗量%) 或 None。"""
    if not vol:
        return None, None, None
    tot = sum(vol.values())
    cen = lambda x: math.exp((x + 0.5) * BIN)
    sm = {x: vol.get(x - 1, 0) + 2 * vol.get(x, 0) + vol.get(x + 1, 0) for x in vol}
    peaks = [x for x in vol if sm[x] >= sm.get(x - 1, 0) and sm[x] >= sm.get(x + 1, 0)
             and vol[x] / tot >= 0.005]
    poc = max(vol, key=vol.get)
    above = [x for x in peaks if cen(x) > close * 1.003]
    below = [x for x in peaks if cen(x) < close * 0.997]
    za = min(above, key=cen) if above else None
    zb = max(below, key=cen) if below else None
    f = lambda x: (round(cen(x), 2), round(100 * vol[x] / tot, 1)) if x is not None else None
    return f(poc), f(za), f(zb)


def detect(bars, i, window=WINDOW, dist=DIST, vr=VR):
    """第 i 日事件（只用 i 日以前資料算成本區）。回 (kind, zone) 或 None。"""
    if i < max(window, 20):
        return None
    b, pc = bars[i], bars[i - 1]["c"]
    vavg = sum(x["v"] or 0 for x in bars[i - 20:i]) / 20
    if vavg <= 0 or (b["v"] or 0) / vavg < vr:
        return None
    _, za, zb = zones(profile(bars[i - window:i]), pc)
    if zb and 0 <= (pc - zb[0]) / pc * 100 <= dist and b["l"] <= zb[0] * 1.01 and b["c"] > zb[0]:
        return "below_touch", zb
    if za and 0 <= (za[0] - pc) / pc * 100 <= dist and b["h"] >= za[0] * 0.99:
        return ("above_break" if b["c"] > za[0] else "above_reject"), za
    return None


def backtest():
    data = load_bars()
    for sym, label in SYMBOLS:
        bars = data[sym]
        base = [(bars[i + 5]["c"] / bars[i]["c"] - 1) * 100
                for i in range(250, len(bars) - 20)]
        print(f"{label} 基準後5日 勝{round(100*sum(x>0 for x in base)/len(base))}% "
              f"均{round(statistics.mean(base),2)}%（{bars[0]['d']}~{bars[-1]['d']}）")
        for w in (60, 120, 250):
            for dist in (1, 2, 3):
                for vr in (1.0, 1.5):
                    ev, last = {}, {}
                    for i in range(w, len(bars) - 20):
                        r = detect(bars, i, w, dist, vr)
                        if not r or i - last.get(r[0], -99) < 10:
                            continue
                        last[r[0]] = i
                        ev.setdefault(r[0], []).append(
                            ((bars[i + 5]["c"] / bars[i]["c"] - 1) * 100,
                             (bars[i + 20]["c"] / bars[i]["c"] - 1) * 100))
                    s = []
                    for kind in ("below_touch", "above_reject", "above_break"):
                        v = ev.get(kind, [])
                        if v:
                            s.append(f"{kind} n={len(v)} 勝5={round(100*sum(x[0]>0 for x in v)/len(v))}%"
                                     f" 均5={round(statistics.mean(x[0] for x in v),2)}"
                                     f" 均20={round(statistics.mean(x[1] for x in v),2)}")
                    mark = " <=選定" if (w, dist, vr) == (WINDOW, DIST, VR) else ""
                    print(f"  W{w} 距{dist}% 量比{vr}: " + " | ".join(s) + mark)


def live():
    data = load_bars()
    old = {}
    if OUT.exists():
        try:
            old = json.loads(OUT.read_text())
        except Exception:
            old = {}
    events = {(e["symbol"], e["date"], e["kind"]): e for e in old.get("events", [])}
    readings = {}
    for sym, label in SYMBOLS:
        bars = completed_bars([b for b in data[sym] if b["c"]])
        last = bars[-1]
        poc, za, zb = zones(profile(bars[-WINDOW:]), last["c"])
        def pack(z):
            return None if not z else {"price": z[0], "share": z[1],
                                        "dist_pct": round((z[0] / last["c"] - 1) * 100, 2)}
        readings[sym] = {"label": label, "date": last["d"], "close": last["c"],
                         "poc": pack(poc), "above": pack(za), "below": pack(zb)}
        # 近 30 日逐日偵測登錄（前向累積、去重、結算報酬）
        last_i = {}
        for i in range(max(WINDOW, len(bars) - 30), len(bars)):
            r = detect(bars, i)
            if not r or i - last_i.get(r[0], -99) < 10:
                continue
            last_i[r[0]] = i
            key = (sym, bars[i]["d"], r[0])
            ev = events.get(key) or {"symbol": sym, "date": bars[i]["d"], "kind": r[0],
                                     "zone": r[1][0], "close": bars[i]["c"]}
            for k in (5, 20):
                ev[f"ret{k}"] = (round((bars[i + k]["c"] / bars[i]["c"] - 1) * 100, 2)
                                 if i + k < len(bars) else None)
            events[key] = ev
        # 既有事件補結算
        idx = {b["d"]: i for i, b in enumerate(bars)}
        for (s, d, _), ev in events.items():
            if s != sym or d not in idx:
                continue
            i = idx[d]
            for k in (5, 20):
                if ev.get(f"ret{k}") is None and i + k < len(bars):
                    ev[f"ret{k}"] = round((bars[i + k]["c"] / bars[i]["c"] - 1) * 100, 2)
    ev_list = sorted(events.values(), key=lambda e: e["date"], reverse=True)
    stats = {}
    for kind in ("below_touch", "above_reject", "above_break"):
        v = [e for e in ev_list if e["kind"] == kind]
        row = {"n": len(v)}
        for k in (5, 20):
            vals = [e[f"ret{k}"] for e in v if e.get(f"ret{k}") is not None]
            row[f"d{k}"] = {"n": len(vals),
                            "win": round(100 * sum(x > 0 for x in vals) / len(vals)) if vals else None,
                            "avg": round(statistics.mean(vals), 2) if vals else None}
        stats[kind] = row
    out = {"updated": min(r["date"] for r in readings.values()),  # 最舊日期，不掩蓋落後標的
           "method": f"近{WINDOW}日日K、0.5%價格箱、量按高低區間分配；事件距離<={DIST}%量比>={VR}；15:00前不納入當日未收盤K",
           "readings": readings, "events": ev_list[:60], "stats": stats}
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1))
    print("poc.json:", {s: (r["date"], r["close"], r["poc"], r["above"], r["below"])
                         for s, r in readings.items()}, "事件", len(ev_list))
    return out


def selftest():
    bars = [{"d": f"2026-01-{i+1:02d}", "o": 100, "h": 101, "l": 99, "c": 100, "v": 1000}
            for i in range(130)]
    poc, za, zb = zones(profile(bars), 100)
    assert poc and abs(poc[0] - 100) < 2, poc
    bars.append({"d": "2026-02-01", "o": 100, "h": 100.5, "l": 99.5, "c": 100.2, "v": 3000})
    r = detect(bars, len(bars) - 1)
    # 新鮮度守衛：當日 12:00 剔除當日 bar、15:30 納入、休市（bar 為昨日）納入
    noon = dt.datetime(2026, 2, 1, 12, 0, tzinfo=TW)
    assert len(completed_bars(bars, noon)) == len(bars) - 1  # 當日 bar 被剔除
    assert completed_bars(bars, noon.replace(hour=15, minute=30))[-1]["d"] == "2026-02-01"
    assert len(completed_bars(bars[:-1], noon)) == len(bars) - 1  # 休市：昨日 bar 全納入
    print("selftest ok", poc, za, zb, r)


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "live"
    {"backtest": backtest, "live": live, "selftest": selftest}[cmd]()
