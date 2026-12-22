#!/usr/bin/env python3
"""CB 預警（⑨CB頁）：櫃買中心「轉(交)換公司債買賣斷交易行情表」每日檔重建 2007 年起的 CB 溫度，
產生高檔轉弱／冷卻區預警與回測，輸出 docs/data/cb_signal.json。

資料：https://www.tpex.org.tw/storage/bond_zone/tradeinfo/cb/YYYY/YYYYMM/RSta0113.YYYYMMDD-C.csv（2007-01-02 起）
口徑：等價交易列，當天有成交用收市價、沒成交用「明日參價」；全市場每檔一票。
  2026-12-21 對帳：均價109.38、中位100.75、P75 108.95、P90 128.00、成交12,839張，與社團成員公布的數字完全相同。
快取：cache/cb_daily.json（欄位 COLS；每天只補新的一天）。加權收盤取 docs/data/market.json。
規則門檻凍結於 FROZEN，之後的事件才是真正的樣本外，列在輸出的 live_events。不改法人燈號。

用法：python build_cb.py            每日更新
      python build_cb.py --rebuild  從 2007 年全部重抓（約 5 分鐘）
"""
import argparse, csv, datetime as dt, io, json, os, time

UA = {"User-Agent": "Mozilla/5.0"}
URL = "https://www.tpex.org.tw/storage/bond_zone/tradeinfo/cb/{0:%Y}/{0:%Y%m}/RSta0113.{0:%Y%m%d}-C.csv"
COLS = ["d", "n", "tr", "vol", "avg", "med", "p75", "p90", "b100", "b110", "cap", "tw"]
FROZEN = "2026-12-22"   # 規則定案日
# 規則（2007–2016 與 2017–2026 兩段都成立才採用）
NEAR, WEAK, COLD, MA = -5.0, -1.5, 25.0, 87
CAP = 130               # 截尾均價：單檔最高只算130，避免少數飆股拉高均價


def _f(x):
    try:
        v = float(x.replace(",", "").strip())
        return v if v > 0 else None
    except ValueError:
        return None


def parse_day(raw):
    """回 {代號: (價格, 今天有沒有成交, 成交張數)}"""
    out = {}
    for r in csv.reader(io.StringIO(raw.decode("cp950", "replace"))):
        if len(r) < 14 or r[0] != "BODY" or not r[1].strip() or r[3].strip() != "等價":
            continue
        close = _f(r[4])
        p = close or _f(r[13])
        if p:
            out[r[1].strip()] = (p, bool(close), _f(r[10]) or 0)
    return out


def fetch_day(d):
    """抓一天；休市或還沒公布回 None，連線失敗丟例外（不把失敗當休市）。"""
    import requests
    err = None
    for i in range(3):
        try:
            r = requests.get(URL.format(d), headers=UA, timeout=30, allow_redirects=False)
            if r.status_code == 200 and r.content[:5] == b"TITLE":
                x = parse_day(r.content)
                return x if len(x) >= 20 else None
            if r.status_code in (302, 404):
                return None
            err = f"HTTP {r.status_code}"
        except requests.RequestException as ex:
            err = str(ex)
        time.sleep(2 * (i + 1))
    raise RuntimeError(f"{d} {err}")


def latest_day(back=10):
    """最近一個有資料的交易日 (日期, 資料)；給 build_market.cb_snapshot 用。"""
    d = dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).date()
    for _ in range(back):
        x = fetch_day(d)
        if x:
            return d, x
        d -= dt.timedelta(1)
    return None


def pct(v, p):
    k = (len(v) - 1) * p / 100
    lo = int(k); hi = min(lo + 1, len(v) - 1)
    return v[lo] + (v[hi] - v[lo]) * (k - lo)


def row(d, day):
    v = sorted(x[0] for x in day.values()); n = len(v)
    share = lambda t: round(sum(x < t for x in v) / n * 100, 2)
    return [d.isoformat(), n, sum(x[1] for x in day.values()), int(sum(x[2] for x in day.values())),
            round(sum(v) / n, 2), round(pct(v, 50), 2), round(pct(v, 75), 2), round(pct(v, 90), 2),
            share(100), share(110), round(sum(min(x, CAP) for x in v) / n, 3), None]


def update(cache, market, rebuild=False):
    fn = os.path.join(cache, "cb_daily.json")
    rows = json.load(open(fn, encoding="utf-8"))["rows"] if os.path.exists(fn) else []
    tw = {r[0]: r[-1] for r in rows if r[-1]}
    if rebuild:
        rows = []
    today = dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).date()
    d = dt.date.fromisoformat(rows[-1][0]) + dt.timedelta(1) if rows else dt.date(2007, 1, 2)
    added = 0
    while d <= today:
        x = fetch_day(d)
        if x:
            rows.append(row(d, x)); added += 1
        d += dt.timedelta(1)
    tw.update({x["d"]: x["v"] for x in (market.get("taiex") or []) if x.get("v")})
    for r in rows:
        r[-1] = tw.get(r[0])
    if not rows:
        raise SystemExit("沒有 CB 資料")
    os.makedirs(cache, exist_ok=True)
    with open(fn, "w", encoding="utf-8") as f:
        f.write('{"cols":' + json.dumps(COLS) + ',"rows":[\n' + ",\n".join(json.dumps(r, separators=(",", ":")) for r in rows) + "\n]}\n")
    print(f"  CB每日序列 {len(rows)} 天（新增 {added}），最後 {rows[-1][0]}")
    return rows


def features(rows):
    """只用當天收盤以前的資料。"""
    R = [dict(zip(COLS, r)) for r in rows if r[-1]]
    for i, x in enumerate(R):
        w = [y["tw"] for y in R[max(0, i - 249):i + 1]]
        x["hi"] = (x["tw"] / max(w) - 1) * 100 if len(w) >= 100 else None
        x["ma"] = sum(y["tw"] for y in R[i - MA + 1:i + 1]) / MA if i >= MA - 1 else None
        x["d60"] = x["cap"] - R[i - 60]["cap"] if i >= 60 else None
        near = x["hi"] is not None and x["hi"] > NEAR
        x["near"] = near
        x["warn"] = near and x["d60"] is not None and x["d60"] <= WEAK
        x["cold"] = x["b100"] >= COLD
        x["up"] = x["ma"] is not None and x["tw"] > x["ma"]
        x["warn20"] = sum(y["warn"] for y in R[max(0, i - 19):i + 1])
        x["warn60"] = sum(y["warn"] for y in R[max(0, i - 59):i + 1])
    # 結果：訊號隔天收盤才進場，避免用到還沒公布的資料
    for i, x in enumerate(R):
        e = i + 1
        for h in (60, 120):
            x[f"r{h}"] = (R[e + h]["tw"] / R[e]["tw"] - 1) * 100 if e + h < len(R) else None
        fut = [y["tw"] for y in R[e + 1:e + 61]]
        x["dd_now"] = (min(fut) / R[e]["tw"] - 1) * 100 if fut else None   # 未滿60天時=至今最深
        x["pend"] = e + 60 >= len(R)
        x["dd"] = x["dd_now"] if not x["pend"] else None
    return R


def events(R, key):
    """同一段（中間隔不超過20個交易日）只算第一天。"""
    ev, last = [], -99
    for i, x in enumerate(R):
        if key(x):
            if i - last > 20:
                ev.append(x)
            last = i
    return ev


def stat(xs):
    g = lambda k: [x[k] for x in xs if x[k] is not None]
    a, b, c = g("r60"), g("r120"), g("dd")
    if not a:
        return {"n": 0}
    m = lambda v: round(sum(v) / len(v), 1) if v else None
    w = lambda v: round(sum(x > 0 for x in v) / len(v) * 100) if v else None
    return {"n": len(a), "win60": w(a), "avg60": m(a), "win120": w(b), "avg120": m(b),
            "drop10": round(sum(x <= -10 for x in c) / len(c) * 100), "drop10_n": sum(x <= -10 for x in c), "worst": round(min(c), 1)}


CRISES = [("金融海嘯", "2008-09-01", "2009-04-30"), ("歐債", "2011-08-01", "2012-02-29"), ("陸股災", "2015-08-01", "2016-03-31"),
          ("中美貿易戰", "2018-10-01", "2019-02-28"), ("疫情", "2020-03-01", "2020-05-31"), ("升息", "2022-06-01", "2023-01-31"),
          ("關稅", "2025-04-01", "2025-06-30"), ("這次", "2026-10-01", "2099-12-31")]


def build(rows):
    R = features(rows); t = R[-1]
    rules = {
        "base": lambda x: True, "near_ok": lambda x: x["near"] and not x["warn"], "warn": lambda x: x["warn"],
        "warn5": lambda x: x["warn"] and x["warn20"] >= 5,
        "cold_up": lambda x: x["cold"] and x["up"] and not x["warn"], "cold_dn": lambda x: x["cold"] and not x["up"],
        "abc_a": lambda x: x["avg"] > 105 and x["b100"] < 40, "abc_c": lambda x: x["avg"] < 100 or x["b100"] > 45,
    }
    bt = {}
    past = [x for x in R if x["d"] <= FROZEN]
    for k, f in rules.items():
        bt[k] = {"all": stat([x for x in past if f(x)]), "h1": stat([x for x in past if x["d"] < "2017" and f(x)]),
                 "h2": stat([x for x in past if x["d"] >= "2017" and f(x)])}
        if k in ("warn", "cold_up", "cold_dn"):
            ev = events(past, f)
            # 事件數：未滿60天但已經跌逾10%的先算「有大跌」，不等到期才認錯；未滿且還沒跌的不計
            done = [x for x in ev if not x["pend"] or (x["dd_now"] is not None and x["dd_now"] <= -10)]
            bt[k]["first"] = dict(stat(ev), ev_n=len(done), ev_drop=sum(x["dd_now"] <= -10 for x in done), ev_pend=len(ev) - len(done))
    # 冷＋站上87MA 但近60日剛亮過高檔轉弱 → 不當低點訊號（2026-10-12 的失敗案例；統計不套用這條，失敗照算）
    st = lambda x: ("warn" if x["warn"] else "near_ok" if x["near"] else "neutral" if not x["cold"] else
                    "cold_dn" if not x["up"] else "cold_up_x" if x["warn60"] else "cold_up")
    pick = lambda x: {"d": x["d"], "tw": round(x["tw"]), "b100": round(x["b100"], 1), "d60": round(x["d60"], 1) if x["d60"] is not None else None,
                      "r60": round(x["r60"], 1) if x["r60"] is not None else None, "dd": round(x["dd_now"], 1) if x["dd_now"] is not None else None, "pend": x["pend"]}
    state = st(t)
    streak = 0
    for x in reversed(R):
        if st(x) != state:
            break
        streak += 1
    crises = []
    for name, a, b in CRISES:
        xs = [x for x in R if a <= x["d"] <= b]
        if xs:
            lo, hi = min(xs, key=lambda x: x["med"]), max(xs, key=lambda x: x["b100"])
            crises.append({"name": name, "med": round(lo["med"], 1), "med_d": lo["d"], "b100": round(hi["b100"], 1), "b100_d": hi["d"]})
    ser = lambda xs: {"d": [x["d"] for x in xs], "tw": [round(x["tw"]) for x in xs], "b100": [round(x["b100"], 1) for x in xs],
                      "avg": [x["avg"] for x in xs], "med": [x["med"] for x in xs], "p75": [x["p75"] for x in xs],
                      "w": [int(x["warn"]) for x in xs]}
    weekly = []
    for x in R:   # 每週最後一天；該週只要有一天預警就標
        k = dt.date.fromisoformat(x["d"]).isocalendar()[:2]
        if weekly and weekly[-1][0] == k:
            weekly[-1] = (k, dict(x, warn=x["warn"] or weekly[-1][1]["warn"]))
        else:
            weekly.append((k, dict(x)))
    return {"d": t["d"], "state": state, "streak": streak, "warn20": t["warn20"], "warn60": t["warn60"], "frozen": FROZEN,
            "rule": {"near": NEAR, "weak": WEAK, "cold": COLD, "ma": MA, "cap": CAP},
            "now": {"tw": round(t["tw"]), "hi": round(t["hi"], 1), "ma": round(t["ma"]), "ma_dist": round((t["tw"] / t["ma"] - 1) * 100, 1),
                    "d60": round(t["d60"], 1), "b100": round(t["b100"], 1), "avg": t["avg"], "med": t["med"], "p75": t["p75"], "p90": t["p90"],
                    "n": t["n"], "tr": t["tr"], "vol": t["vol"], "min_avg": min(x["avg"] for x in R)},
            "bt": bt, "from": R[0]["d"], "days": len(R),
            "warn_events": [pick(x) for x in events(past, rules["warn"])],
            "cold_events": [pick(x) for x in events(past, rules["cold_up"])],
            "live_events": [dict(pick(x), kind=k) for k in ("warn", "cold_up") for x in events(R, rules[k]) if x["d"] > FROZEN],
            "crises": crises, "y1": ser(R[-250:]), "all": ser([x for _, x in weekly]),
            "source": "櫃買中心轉(交)換公司債每日行情表；加權收盤為證交所"}


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache", default="cache"); ap.add_argument("--out", default="docs/data"); ap.add_argument("--rebuild", action="store_true")
    a = ap.parse_args()
    mk = json.load(open(os.path.join(a.out, "market.json"), encoding="utf-8"))
    o = build(update(a.cache, mk, a.rebuild))
    with open(os.path.join(a.out, "cb_signal.json"), "w", encoding="utf-8") as f:
        json.dump(o, f, ensure_ascii=False, separators=(",", ":"))
    print("  CB預警", o["d"], o["state"], o["now"])
