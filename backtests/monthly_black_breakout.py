# 月黑K高點突破觀察（觀察層・不進燈號，2026-12-26 加入）
# 來源：南哥量化交易 @steven821212 2026-12-26 主張 1998-2026 台指
# 前月收黑K、次月站上上月高點 39 次，後2個月 27漲12跌 69.2%
# 均+2.82% 累計+23,285點。圖案例成立日為月中日期，顯示作者實際
# 口徑=觸發月內首個收盤站上前月高的交易日（口徑B），與文字
# 「隔月收盤」表述（口徑A）分開複核。
# 本站代理：加權指數 ^TWII 日線（Yahoo），非台指期連續合約，
# 數字與作者略有出入明標。毛報酬未扣成本。
# 用法：python3 monthly_black_breakout.py [backtest|live|selftest]
import json, os, statistics as st, sys, urllib.request
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

def fetch():
    url = ("https://query1.finance.yahoo.com/v8/finance/chart/%5ETWII"
           "?period1=852076800&period2=4102444800&interval=1d")
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    d = json.load(urllib.request.urlopen(req, timeout=30))["chart"]["result"][0]
    q = d["indicators"]["quote"][0]
    rows = []
    for i, t in enumerate(d["timestamp"]):
        if q["close"][i] is None:
            continue
        dt = datetime.fromtimestamp(t, timezone.utc)
        rows.append((dt.strftime("%Y-%m-%d"), q["open"][i], q["high"][i],
                     q["low"][i], q["close"][i]))
    return rows

def months_of(rows):
    m = {}
    for date, o, h, l, c in rows:
        ym = date[:7]
        if ym not in m:
            m[ym] = {"ym": ym, "o": o, "h": h, "l": l, "c": c,
                     "first": date, "last": date}
        else:
            x = m[ym]
            x["h"] = max(x["h"], h); x["l"] = min(x["l"], l)
            x["c"] = c; x["last"] = date
    return [m[k] for k in sorted(m)]

def events(rows, ms, mode):
    """mode A=次月月收站上前月高; B=次月內首個日收站上前月高。"""
    ev = []
    for i in range(1, len(ms)):
        prev, cur = ms[i - 1], ms[i]
        if not prev["c"] < prev["o"]:  # 前月黑K
            continue
        if mode == "A":
            if cur["c"] > prev["h"]:
                ev.append({"ym": cur["ym"], "date": cur["last"],
                           "entry": cur["c"], "prev_high": prev["h"],
                           "prev_close": prev["c"]})
        else:
            hit = [r for r in rows if r[0][:7] == cur["ym"] and r[4] > prev["h"]]
            if hit:
                ev.append({"ym": cur["ym"], "date": hit[0][0],
                           "entry": hit[0][4], "prev_high": prev["h"],
                           "prev_close": prev["c"]})
    return ev

def settle(ev, ms, k=2):
    idx = {m["ym"]: i for i, m in enumerate(ms)}
    out = []
    for e in ev:
        j = idx[e["ym"]] + k
        r = dict(e)
        r["ret"] = (ms[j]["c"] / e["entry"] - 1) * 100 if j < len(ms) else None
        r["pts"] = ms[j]["c"] - e["entry"] if j < len(ms) else None
        out.append(r)
    return out

def stats(rets):
    rets = [r for r in rets if r is not None]
    if not rets:
        return {"n": 0}
    w = sum(1 for r in rets if r > 0)
    return {"n": len(rets), "win": w, "win_pct": round(w / len(rets) * 100, 1),
            "mean": round(st.mean(rets), 2), "median": round(st.median(rets), 2),
            "min": round(min(rets), 1), "max": round(max(rets), 1)}

def backtest(rows=None):
    rows = rows or fetch()
    ms = months_of(rows)
    res = {}
    for mode in ("A", "B"):
        ev = settle(events(rows, ms, mode), ms)
        rets = [e["ret"] for e in ev]
        res[mode] = {
            "all": stats(rets),
            "pts_sum": round(sum(e["pts"] for e in ev if e["pts"] is not None)),
            "ex_recent2": stats(rets[:-2]),
            "since2020": stats([e["ret"] for e in ev if e["ym"] >= "2020"]),
            "pre_gain_mean": round(st.mean(
                [(e["entry"] / e["prev_close"] - 1) * 100 for e in ev]), 2),
            "events": ev,
        }
    base = [(ms[i + 2]["c"] / ms[i]["c"] - 1) * 100 for i in range(len(ms) - 2)]
    res["baseline_any_month"] = stats(base)
    return res

def live():
    rows = fetch()
    ms = months_of(rows)
    cur, prev = ms[-1], ms[-2]
    # 目前狀態：本月是否已觸發（前月黑K且本月日收站上前月高）
    trig = None
    if prev["c"] < prev["o"]:
        hit = [r for r in rows if r[0][:7] == cur["ym"] and r[4] > prev["h"]]
        if hit:
            trig = {"date": hit[0][0], "entry": round(hit[0][4], 2)}
    ev_b = settle(events(rows, ms, "B"), ms)
    recent = [{"ym": e["ym"], "date": e["date"], "entry": round(e["entry"]),
               "ret2": None if e["ret"] is None else round(e["ret"], 1)}
              for e in ev_b[-4:]]
    data = {
        "updated": rows[-1][0],
        "method": ("加權指數代理（非台指期）：前月黑K、次月內首個日收站上"
                   "前月高=觸發（作者圖案例口徑B），結算觸發月後2個月月收；"
                   "口徑A=次月月收站上另列回測。毛報酬未扣成本"),
        "reading": {
            "ym": cur["ym"], "close": round(cur["c"], 2),
            "cur_open": round(cur["o"], 2), "cur_high": round(cur["h"], 2),
            "cur_black_so_far": cur["c"] < cur["o"],
            "prev_ym": prev["ym"], "prev_high": round(prev["h"], 2),
            "prev_black": prev["c"] < prev["o"],
            "triggered": trig,
            "dist_to_cur_high_pct": round((cur["h"] / cur["c"] - 1) * 100, 1),
            "dist_to_prev_high_pct": round((prev["h"] / cur["c"] - 1) * 100, 1),
        },
        "recent_events": recent,
    }
    path = os.path.join(ROOT, "docs", "data", "monthly_black.json")
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    print(json.dumps(data, ensure_ascii=False))
    return data

def selftest():
    rows = [("2026-01-05", 100, 110, 95, 105), ("2026-01-30", 105, 108, 90, 92),
            ("2026-02-10", 95, 112, 94, 111), ("2026-02-27", 111, 115, 108, 109),
            ("2026-03-31", 109, 120, 108, 118), ("2026-04-30", 118, 125, 115, 122)]
    ms = months_of(rows)
    assert ms[0]["c"] < ms[0]["o"]
    evb = events(rows, ms, "B"); eva = events(rows, ms, "A")
    assert len(evb) == 1 and evb[0]["date"] == "2026-02-10", evb
    assert len(eva) == 0, eva  # 月收109未站上110，兩口徑不同
    print("selftest ok")

if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "backtest"
    if cmd == "live":
        live()
    elif cmd == "selftest":
        selftest()
    else:
        r = backtest()
        for mode in ("A", "B"):
            x = r[mode]
            print(mode, x["all"], "pts", x["pts_sum"], "ex_recent2",
                  x["ex_recent2"], "since2020", x["since2020"],
                  "pre_gain_mean%", x["pre_gain_mean"])
        print("baseline", r["baseline_any_month"])
