#!/usr/bin/env python3
"""週線收斂突破觀察（2026-12-25 加入，觀察層、不進燈號）。

來源：吳志成 @acer.wu 2026-12-24 主張台股週線三角收斂接近尾部、
10 月高檔背離、偏空（Threads DhVPHWxmOB2）。原圖三角為手繪：
下邊錨點明顯低於實際 K 線低點、背離指標未標、未給價位/失效/目標，
本站不照抄畫線，改用可量化代理並明標。

量化定義（本站自定義）：
- 週線布林帶寬 BBW20 = 4*近20週收盤標準差/近20週均價（%）。
- 收斂 = BBW20 位於此前 156 週（約3年）分佈的 20 分位（含）以下。
  輔助顯示週 ATR14% 與近10週區間寬度% 的分位，三者互相對照。
- 突破事件 = 前一週收斂，且本週收盤突破此前 10 週高點（向上）
  或跌破此前 10 週低點（向下）；同方向 8 週去重。
- 結算事件後 4/8/13 週報酬與方向延續（報酬方向與突破方向相同）。
  指數本身不可交易，回測為毛報酬、未扣成本；用台指期實作約再扣
  0.05% 上下來回成本與滑價，結論方向不受影響（事件均值遠大於此）。

回測（加權週線 2007-2026，Yahoo ^TWII 20年週線，backtest 模式抓取；
live 模式用 repo docs/data/multik.json 加權日K 聚合週線，2022 起）：
選定 BBW分位<=20 + 突破前10週高低：向上 17 次，後4/8/13週延續
71%/65%/65%、均向 +0.70%/+1.03%/+1.61%（非收斂向上突破 40 次
70%/60%/60%、+1.07%/+2.01%/+2.63%，收斂沒有比較強）；
向下 9 次延續 44%/56%/44%、均向 +0.68%/+1.87%/+3.02%
（非收斂向下突破 15 次延續僅 20%/27%/27%、均向為負＝多反彈）。
誠實結論：收斂後向上突破不比一般突破強；收斂後向下突破延續
均值較高但只有 9 次、延續率不到六成，靠少數大跌拉均值，
不可單靠做空。參數敏感度（BBW/ATR/區間 x 分位10/20/30 x
突破窗8/10/13）由 backtest 模式全表輸出，方向結論大致一致。

目前讀數（2026-12-24）：加權收 38,040，BBW 約 38-40%、分位約
9 成，ATR 與區間分位亦約 9 成以上——量化口徑下目前是波動
擴張、不是收斂，與作者手繪三角結論不同；上方突破價約
49,413（前10週高）、下方約 34,848（前10週低），距離都很遠，
短期內此觀察不會觸發，先累積讀數。

用法：python3 backtests/weekly_squeeze.py [backtest|live|selftest]
live 由 daily_settle.py 每日呼叫，寫 docs/data/weekly_squeeze.json，
事件只登錄已完成週（次週首個交易日出現後確認），前向累積不覆寫。
"""
import datetime as dt
import json, os, statistics, sys, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "docs/data/weekly_squeeze.json"
MULTIK = Path(os.environ.get("WEEKLY_SQUEEZE_MULTIK",
                             ROOT / "docs/data/multik.json"))
PTHR, LB, PW, DEDUP = 20, 10, 156, 8


def weekly_from_daily(daily):
    weeks = {}
    for b in daily:
        d = dt.date.fromisoformat(b["d"])
        mon = d - dt.timedelta(days=d.weekday())
        w = weeks.get(mon)
        if w is None:
            weeks[mon] = {"d": b["d"], "o": b["o"], "h": b["h"],
                          "l": b["l"], "c": b["c"]}
        else:
            w["h"] = max(w["h"], b["h"]); w["l"] = min(w["l"], b["l"])
            w["c"] = b["c"]; w["d"] = b["d"]
    return [weeks[k] for k in sorted(weeks)]


def metrics(bars):
    out = []
    for i, b in enumerate(bars):
        m = {}
        if i >= 19:
            cs = [x["c"] for x in bars[i - 19:i + 1]]
            m["bbw"] = 4 * statistics.pstdev(cs) / statistics.mean(cs) * 100
        if i >= 14:
            trs = [max(bars[j]["h"] - bars[j]["l"],
                       abs(bars[j]["h"] - bars[j - 1]["c"]),
                       abs(bars[j]["l"] - bars[j - 1]["c"]))
                   for j in range(i - 13, i + 1)]
            m["atr"] = statistics.mean(trs) / b["c"] * 100
        if i >= 9:
            m["range10"] = (max(x["h"] for x in bars[i - 9:i + 1])
                            - min(x["l"] for x in bars[i - 9:i + 1])) / b["c"] * 100
        out.append(m)
    return out


def pctile(hist, x):
    return round(100 * sum(v <= x for v in hist) / len(hist)) if hist else None


def squeeze_pct(M, i, metric="bbw"):
    """第 i 週 metric 在此前 PW 週中的分位（不含本週）。"""
    if metric not in M[i]:
        return None
    hist = [M[j][metric] for j in range(max(0, i - PW), i) if metric in M[j]]
    if len(hist) < PW * 0.7:
        return None
    return pctile(hist, M[i][metric])


def detect(bars, M, i, metric="bbw", pthr=PTHR, lb=LB):
    if i < lb + 1:
        return None
    p = squeeze_pct(M, i - 1, metric)
    if p is None or p > pthr:
        return None
    seg = bars[i - lb:i]
    hi = max(x["h"] for x in seg); lo = min(x["l"] for x in seg)
    if bars[i]["c"] > hi:
        return "up", hi, p
    if bars[i]["c"] < lo:
        return "down", lo, p
    return None


def summarize(ev):
    if not ev:
        return "n=0"
    parts = []
    for k in (4, 8, 13):
        vals = [e[k] for e in ev if e.get(k) is not None]
        if vals:
            parts.append(f"{k}週延續{round(100*sum(v>0 for v in vals)/len(vals))}%"
                         f"均向{statistics.mean(vals):+.2f}%")
    return f"n={len(ev)} " + " ".join(parts)


def run_events(bars, metric="bbw", pthr=PTHR, lb=LB, squeeze=True):
    M = metrics(bars)
    ev = {"up": [], "down": []}; last = {"up": -99, "down": -99}
    for i in range(PW + 20, len(bars) - 13):
        seg = bars[i - lb:i]
        hi = max(x["h"] for x in seg); lo = min(x["l"] for x in seg)
        direction = "up" if bars[i]["c"] > hi else "down" if bars[i]["c"] < lo else None
        if not direction:
            continue
        p = squeeze_pct(M, i - 1, metric)
        if p is None or (p <= pthr) != squeeze:
            continue
        if i - last[direction] < DEDUP:
            continue
        last[direction] = i
        sign = 1 if direction == "up" else -1
        ev[direction].append({k: sign * (bars[i + k]["c"] / bars[i]["c"] - 1) * 100
                              for k in (4, 8, 13)} | {"d": bars[i]["d"], "pct": p})
    return ev


def fetch_twii_weekly():
    url = ("https://query1.finance.yahoo.com/v8/finance/chart/"
           "%5ETWII?range=20y&interval=1wk")
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    d = json.load(urllib.request.urlopen(req, timeout=30))
    r = d["chart"]["result"][0]; q = r["indicators"]["quote"][0]
    tz = dt.timezone(dt.timedelta(hours=8)); bars = []
    for i, ts in enumerate(r["timestamp"]):
        if q["close"][i] is None:
            continue
        bars.append({"d": dt.datetime.fromtimestamp(ts, tz).date().isoformat(),
                     "o": q["open"][i], "h": q["high"][i],
                     "l": q["low"][i], "c": q["close"][i]})
    return bars


def backtest():
    try:
        bars = fetch_twii_weekly(); src = "Yahoo ^TWII 20年週線"
    except Exception as ex:
        daily = json.loads(MULTIK.read_text())["items"]["taiex"]["bars"]
        bars = weekly_from_daily(daily); src = f"repo multik 加權日K聚合（Yahoo 抓取失敗 {ex}）"
    print(f"資料 {src}：{bars[0]['d']}~{bars[-1]['d']} 共{len(bars)}週；"
          "毛報酬未扣成本（指數不可交易，台指期實作約扣0.05%）")
    for metric in ("bbw", "atr", "range10"):
        for pthr in (10, 20, 30):
            for lb in (8, 10, 13):
                ev = run_events(bars, metric, pthr, lb, True)
                base = run_events(bars, metric, pthr, lb, False)
                mark = " <=選定" if (metric, pthr, lb) == ("bbw", PTHR, LB) else ""
                print(f"{metric} 分位<={pthr} 突破前{lb}週高低: "
                      f"上 {summarize(ev['up'])} | 下 {summarize(ev['down'])}"
                      f" || 非收斂上 {summarize(base['up'])} | 下 {summarize(base['down'])}{mark}")


def live():
    daily = json.loads(MULTIK.read_text())["items"]["taiex"]["bars"]
    bars = weekly_from_daily([b for b in daily if b["c"]])
    M = metrics(bars); last = bars[-1]; i = len(bars) - 1
    seg = bars[i - LB:i]
    upper = max(x["h"] for x in seg); lower = min(x["l"] for x in seg)
    reading = {
        "date": last["d"], "close": round(last["c"], 2),
        "bbw": round(M[i]["bbw"], 2), "bbw_pct": squeeze_pct(M, i, "bbw"),
        "atr_pct": squeeze_pct(M, i, "atr"),
        "range_pct": squeeze_pct(M, i, "range10"),
        "squeeze": (squeeze_pct(M, i, "bbw") or 999) <= PTHR,
        "upper": round(upper, 2), "lower": round(lower, 2),
        "upper_dist_pct": round((upper / last["c"] - 1) * 100, 2),
        "lower_dist_pct": round((lower / last["c"] - 1) * 100, 2),
        "weeks": len(bars),
    }
    old = {}
    if OUT.exists():
        try:
            old = json.loads(OUT.read_text())
        except Exception:
            old = {}
    events = {(e["date"], e["kind"]): e for e in old.get("events", [])}
    completed = bars[:-1]  # 最後一週未確認收週，次週首日出現後才登錄
    Mc = metrics(completed)
    last_i = {}
    for j in range(max(PW + 20, len(completed) - 80), len(completed)):
        r = detect(completed, Mc, j)
        if not r or j - last_i.get(r[0], -99) < DEDUP:
            continue
        last_i[r[0]] = j
        kind, level, p = r
        key = (completed[j]["d"], kind)
        ev = events.get(key) or {"date": completed[j]["d"], "kind": kind,
                                 "level": round(level, 2), "bbw_pct": p,
                                 "close": round(completed[j]["c"], 2)}
        for k in (4, 8, 13):
            sign = 1 if kind == "up" else -1
            ev[f"ret{k}"] = (round(sign * (completed[j + k]["c"] / completed[j]["c"] - 1) * 100, 2)
                             if j + k < len(completed) else None)
        events[key] = ev
    idx = {b["d"]: j for j, b in enumerate(completed)}
    for (d, kind), ev in events.items():
        if d not in idx:
            continue
        j = idx[d]; sign = 1 if kind == "up" else -1
        for k in (4, 8, 13):
            if ev.get(f"ret{k}") is None and j + k < len(completed):
                ev[f"ret{k}"] = round(sign * (completed[j + k]["c"] / completed[j]["c"] - 1) * 100, 2)
    ev_list = sorted(events.values(), key=lambda e: e["date"], reverse=True)
    stats = {}
    for kind in ("up", "down"):
        v = [e for e in ev_list if e["kind"] == kind]
        row = {"n": len(v)}
        for k in (4, 8, 13):
            vals = [e[f"ret{k}"] for e in v if e.get(f"ret{k}") is not None]
            row[f"w{k}"] = {"n": len(vals),
                            "win": round(100 * sum(x > 0 for x in vals) / len(vals)) if vals else None,
                            "avg": round(statistics.mean(vals), 2) if vals else None}
        stats[kind] = row
    out = {"updated": last["d"],
           "method": f"加權週線BBW20分位<={PTHR}（此前{PW}週）為收斂，"
                     f"週收盤突破此前{LB}週高/低為事件，同向{DEDUP}週去重，"
                     "結算後4/8/13週；事件於次週首日確認後登錄",
           "reading": reading, "events": ev_list[:60], "stats": stats}
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1))
    print("weekly_squeeze.json:", reading, "事件", len(ev_list))
    return out


def selftest():
    bars = [{"d": f"2020-{(i % 12) + 1:02d}-01", "o": 100, "h": 112,
             "l": 88, "c": 110 if i % 2 else 90} for i in range(200)]
    bars += [{"d": "2024-01-01", "o": 100, "h": 101, "l": 99,
              "c": 100 + (i % 3) * 0.1} for i in range(20)]
    M = metrics(bars)
    assert squeeze_pct(M, 219, "bbw") is not None
    bars.append({"d": "2024-06-01", "o": 100, "h": 110, "l": 99, "c": 109})
    r = detect(bars, metrics(bars), len(bars) - 1)
    assert r and r[0] == "up", r
    daily = [{"d": "2026-12-21", "o": 1, "h": 2, "l": 1, "c": 2},
             {"d": "2026-12-24", "o": 2, "h": 3, "l": 2, "c": 3},
             {"d": "2026-12-28", "o": 3, "h": 4, "l": 3, "c": 4}]
    w = weekly_from_daily(daily)
    assert len(w) == 2 and w[0]["c"] == 3 and w[0]["h"] == 3, w
    print("selftest ok", r)


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "live"
    {"backtest": backtest, "live": live, "selftest": selftest}[cmd]()
