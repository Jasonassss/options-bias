#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
送分題監控：規則保證、不用猜方向的價差，每天盤後算一次，輸出 docs/data/edges.json。

1. 跌停價以下的賣權（Put）
   台股單日最多跌 10%，選擇權的最後結算價是到期日 13:00～13:30 加權指數的平均，
   所以到期前最後一個收盤一出來，「履約價低於 收盤 × 0.9」的 Put 到期一定歸零。
   這些 Put 在到期前的夜盤、到期日日盤偶爾會被人用 10 點以上買走（恐慌、亂掛單）。
   盤後先把「下一個到期合約」註定歸零的履約價列出來（觀察清單），並記錄每次到期這些 Put 被成交過的最高價。

2. 大台／小台／微台價差
   三種台指期追蹤同一個指數，正常收盤價差只有幾點；差太多時可以一買一賣鎖住價差。
   盤後只看得到收盤（最後成交、最後買賣價）時的價差，盤中的瞬間價差要接券商即時報價才抓得到。

來源：期交所「選擇權每日交易行情」「期貨每日交易行情」（不用帳號）；加權指數收盤用 docs/data/market.json。
策略來源與回測見 STRATEGIES.md（送分題監控）。

用法：
    python build_edges.py                       # 每天盤後
    python build_edges.py --seed-dir /tmp/optbt # 用整段期間的選擇權行情（只留賣權的 CSV）重建歷史紀錄
"""
import argparse
import datetime as dt
import glob
import json
import os

import build_market as bm

LIMIT = 0.10          # 單日漲跌幅
BUFFER = 0.005        # 再多留 0.5%：新上市前 5 天的股票沒有漲跌幅限制，指數理論上可能略低於 0.9 倍
SPREAD_MID = 20       # 微台／小台 − 大台：收盤時買賣價中間價差幾點算異常（過去 2 年約前 1%）
SPREAD_CLOSE = 30     # 最後成交價差幾點算異常（約前 1%）
MIN_VOL = 1000        # 成交量太小的那一盤不比


def now_tw():
    return dt.datetime.now(dt.timezone(dt.timedelta(hours=8)))


TW_HOLIDAYS = {dt.date.fromisoformat(x) for x in
               ("2026-01-01", "2026-12-25", "2027-01-01", "2027-02-26", "2027-04-02",
                "2027-09-17", "2027-10-08", "2028-01-01")}  # 與 docs/js/core.js TW_HOLIDAYS 同步


def weekdays_until(d, e):
    """d（不含）到 e（含）之間的交易日數：扣週末與國定假日（2026-12-28修：
    12/24→12/28 原數到2天、實際只剩到期日1天，floor過低漏報）。"""
    n, x = 0, d
    while x < e:
        x += dt.timedelta(days=1)
        if x.weekday() < 5 and x not in TW_HOLIDAYS:
            n += 1
    return max(n, 1)


def floor_of(close, n):
    return close * (1 - LIMIT) ** n * (1 - BUFFER)


# ---------------- 1. 跌停價以下的 Put ----------------
def exp_from_code(code, days):
    """2025/12 以前的行情沒有「契約到期日」欄：用合約代號推算。
    202601＝月選（第 3 個週三）、202601W2＝第 2 個週三、202601F2＝第 2 個週五；遇假日順延到下一個交易日。"""
    import re
    m = re.fullmatch(r"(\d{4})(\d\d)(?:([WF])(\d))?", code)
    if not m:
        return None
    y, mo, kind, n = int(m[1]), int(m[2]), m[3] or "W", int(m[4] or 3)
    wd = 2 if kind == "W" else 4
    x = dt.date(y, mo, 1)
    x += dt.timedelta(days=(wd - x.weekday()) % 7 + 7 * (n - 1))
    iso = x.isoformat()
    later = [d for d in days if d >= iso]
    return later[0] if later and (dt.date.fromisoformat(later[0]) - x).days < 10 else iso


def put_rows(text, days=()):
    rows, H = bm.rows_of(text)
    need = ("交易日期", "履約價", "買賣權", "交易時段", "最高價", "收盤價", "最後最佳買價", "最後最佳賣價", "成交量")
    if not all(k in H for k in need) or ("契約到期日" not in H and not days):
        return []
    out = []
    for r in rows:
        if len(r) < len(H) - 1 or "賣" not in r[H["買賣權"]]:
            continue
        if "契約到期日" in H:
            e = r[H["契約到期日"]].strip()
            if len(e) != 8 or not e.isdigit():
                continue
        else:
            x = exp_from_code(r[H["到期月份(週別)"]].strip(), days)
            if not x:
                continue
            e = x.replace("-", "")
        g = lambda k: bm.num(r[H[k]]) if k in H else None
        out.append({
            "d": bm.iso(r[H["交易日期"]]), "sess": "夜盤" if "盤後" in r[H["交易時段"]] else "日盤",
            "exp": f"{e[:4]}-{e[4:6]}-{e[6:]}", "code": r[H["到期月份(週別)"]].strip() if "到期月份(週別)" in H else "",
            "k": g("履約價"), "hi": g("最高價"), "last": g("收盤價"), "bid": g("最後最佳買價"), "ask": g("最後最佳賣價"),
            "settle": g("結算價"), "vol": g("成交量") or 0, "oi": g("未沖銷契約數"),
        })
    return out


def put_events(rows, taiex):
    """到期日當天的兩盤（前一晚夜盤、到期日日盤）：這時前一天收盤已知，跌停價以下的 Put 一定歸零。"""
    days = sorted(taiex)
    prev = {b: a for a, b in zip(days, days[1:])}
    ev = {}
    for x in rows:
        if x["d"] != x["exp"] or x["d"] not in prev:
            continue
        ref = prev[x["d"]]
        fl = floor_of(taiex[ref], 1)
        if x["k"] is None or x["k"] >= fl:
            continue
        e = ev.setdefault((x["exp"], x["sess"]), {"exp": x["exp"], "sess": x["sess"], "ref": ref, "ref_close": taiex[ref],
                                                  "floor": round(fl), "n": 0, "vol": 0, "hi": 0, "hi_k": None, "hi_vol": 0, "bid": 0})
        e["n"] += 1
        e["vol"] += int(x["vol"])
        if (x["hi"] or 0) > e["hi"]:
            e["hi"], e["hi_k"], e["hi_vol"] = x["hi"], bm.intish(x["k"]), int(x["vol"])
        e["bid"] = max(e["bid"], x["bid"] or 0)
    return ev


def watchlist(rows, d, taiex_close):
    """d 盤後：下一個到期合約裡，到期前一定歸零的 Put。"""
    later = sorted({x["exp"] for x in rows if x["d"] == d and x["exp"] > d})
    if not later:
        return None
    e = later[0]
    n = weekdays_until(dt.date.fromisoformat(d), dt.date.fromisoformat(e))
    fl = floor_of(taiex_close, n)
    xs = [x for x in rows if x["d"] == d and x["exp"] == e and x["sess"] == "日盤" and x["k"] is not None and x["k"] < fl]
    xs.sort(key=lambda x: -x["k"])
    code = next((x["code"] for x in rows if x["exp"] == e and x["code"]), "")
    return {
        "date": d, "taiex": taiex_close, "expiry": e, "code": code, "days": n, "floor": round(fl),
        "floor1": round(floor_of(taiex_close, 1)),   # 若到期前一天收在同樣位置，跌停價以下會是多少（預估）
        "count": len(xs),
        "rows": [{"k": bm.intish(x["k"]), "last": x["last"], "bid": x["bid"], "ask": x["ask"], "hi": x["hi"],
                  "vol": int(x["vol"]), "oi": bm.intish(x["oi"])} for x in xs[:12]],
    }


# ---------------- 2. 大小微台價差 ----------------
def fut_quotes(texts):
    q = {}
    for t in texts:
        rows, H = bm.rows_of(t)
        if not all(k in H for k in ("交易日期", "契約", "到期月份(週別)", "收盤價", "成交量", "交易時段")):
            continue
        for r in rows:
            if len(r) < len(H) - 2:
                continue
            m = r[H["到期月份(週別)"]].strip()
            if len(m) != 6 or not m.isdigit():
                continue
            g = lambda k: bm.num(r[H[k]])
            q[(bm.iso(r[H["交易日期"]]), "夜盤" if "盤後" in r[H["交易時段"]] else "日盤", m)] = {
                "c": g("收盤價"), "b": g("最後最佳買價"), "a": g("最後最佳賣價"), "v": g("成交量") or 0}
    return q


def spreads(tx, mtx, tmf):
    near = {}
    for (d, s, m), x in tx.items():
        if x["c"] and ((d, s) not in near or x["v"] > tx[(d, s, near[(d, s)])]["v"]):
            near[(d, s)] = m
    out = []
    for (d, s), m in sorted(near.items()):
        base = tx[(d, s, m)]
        if not base["c"] or base["v"] < MIN_VOL:
            continue
        row = {"d": d, "sess": s, "m": m, "tx": base["c"]}
        for name, src in (("mtx", mtx), ("tmf", tmf)):
            x = src.get((d, s, m))
            if not x or not x["c"] or x["v"] < MIN_VOL:
                continue
            row[name] = x["c"]
            row[name + "_c"] = bm.intish(x["c"] - base["c"])
            if x["b"] and x["a"] and base["b"] and base["a"]:
                row[name + "_m"] = round((x["b"] + x["a"]) / 2 - (base["b"] + base["a"]) / 2, 1)
        if "tmf_c" in row or "mtx_c" in row:
            row["flag"] = any(abs(row.get(k + "_m") or 0) >= SPREAD_MID or abs(row.get(k + "_c") or 0) >= SPREAD_CLOSE for k in ("mtx", "tmf"))
            out.append(row)
    return out


def pct(xs, p):
    xs = sorted(xs)
    return xs[int(p * (len(xs) - 1))] if xs else None


# ---------------- 主程式 ----------------
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--market", default="docs/data/market.json")
    ap.add_argument("--cache", default="cache")
    ap.add_argument("--out", default="docs/data/edges.json")
    ap.add_argument("--seed-dir", help="整段期間的選擇權行情 CSV（只需要賣權），用來重建 Put 的歷史紀錄")
    a = ap.parse_args()

    m = json.load(open(a.market, encoding="utf-8"))
    taiex = {r["d"]: r["v"] for r in m.get("taiex", [])}
    if a.seed_dir:   # 歷史加權指數：market.json 只有最近一段，另外補證交所
        try:
            for r in bm.taiex(a.cache, dt.date(2025, 1, 1), now_tw().date()):
                taiex.setdefault(r["d"], r["v"])
        except Exception as ex:  # noqa: BLE001
            print(f"  證交所加權指數失敗：{ex}")
    if not taiex:
        raise SystemExit("market.json 沒有加權指數，先跑 build_market.py")
    d = max(taiex)

    # ---- Put 歷史紀錄（存在 cache，每天累加） ----
    hist_fn = os.path.join(a.cache, "edges_put.json")
    hist = json.load(open(hist_fn, encoding="utf-8")) if os.path.exists(hist_fn) else {}
    if a.seed_dir:
        rows = []
        for fn in sorted(glob.glob(os.path.join(a.seed_dir, "*.csv"))):
            rows += put_rows(open(fn, encoding="utf-8").read(), sorted(taiex))
        for (e, s), v in put_events(rows, taiex).items():
            hist[f"{e} {s}"] = v
        print(f"  由 {a.seed_dir} 重建 {len(hist)} 筆到期紀錄")
    print(f"選擇權行情 {d}")
    t = bm.post("/cht/3/optDataDown", {"down_type": "1", "commodity_id": "TXO", "commodity_id2": "",
                                       "queryStartDate": d.replace("-", "/"), "queryEndDate": d.replace("-", "/")})
    rows = put_rows(t or "")
    if not rows:
        print("  沒有抓到選擇權行情")
    for (e, s), v in put_events(rows, taiex).items():
        hist[f"{e} {s}"] = v
    os.makedirs(a.cache, exist_ok=True)
    with open(hist_fn, "w", encoding="utf-8") as f:
        json.dump(dict(sorted(hist.items())), f, ensure_ascii=False, indent=0)
    wl = watchlist(rows, d, taiex[d]) if rows else None
    if wl is None and os.path.exists(a.out):   # 期交所還沒公布或抓失敗：沿用上次的清單
        try:
            wl = json.load(open(a.out, encoding="utf-8"))["put_floor"]["watch"]
        except (ValueError, KeyError):
            pass
    events = sorted(hist.values(), key=lambda v: (v["exp"], v["sess"] == "日盤"))
    ok = lambda th: sum(1 for v in events if v["hi"] >= th)
    put = {
        "watch": wl,
        "history": [v for v in events if v["hi"] >= 1][-40:],
        "stats": {"since": events[0]["exp"] if events else None, "sessions": len(events),
                  "hi_ge_1": ok(1), "hi_ge_5": ok(5), "hi_ge_10": ok(10),
                  "bid_ge_1": sum(1 for v in events if v["bid"] >= 1)},
    }

    # ---- 大小微台價差 ----
    print("大台／小台／微台價差")
    today = now_tw().date()
    start = dt.date(2024, 8, 1)   # 微台 2024/7/29 上市
    qd = lambda s, e: {"queryStartDate": f"{s:%Y/%m/%d}", "queryEndDate": f"{e:%Y/%m/%d}"}
    get = lambda cid: fut_quotes(bm.monthly(f"fut_{cid}", "/cht/3/futDataDown",
                                            lambda s, e: {"down_type": "1", "commodity_id": cid, "commodity_id2": "", **qd(s, e)},
                                            start, today, a.cache, today, must="契約"))
    sp = spreads(get("TX"), get("MTX"), get("TMF"))
    last_d = sp[-1]["d"] if sp else None
    absm = [abs(r["tmf_m"]) for r in sp if r.get("tmf_m") is not None]
    fut = {
        "latest": [r for r in sp if r["d"] == last_d],
        "flagged": [r for r in sp if r["flag"]][-30:],
        "recent": [{k: v for k, v in r.items() if k != "flag"} for r in sp[-250:]],   # 網頁用自訂門檻重新篩選
        "stats": {"since": sp[0]["d"] if sp else None, "n": len(sp), "flagged": sum(r["flag"] for r in sp),
                  "tmf_mid_p50": pct(absm, .5), "tmf_mid_p90": pct(absm, .9), "tmf_mid_p99": pct(absm, .99)},
        "thresholds": {"mid": SPREAD_MID, "close": SPREAD_CLOSE},
    }

    out = {"updated": now_tw().isoformat(timespec="seconds"), "data_date": d, "put_floor": put, "fut_spread": fut,
           "limit": LIMIT, "buffer": BUFFER}
    bm.write_if_changed(a.out, out)


if __name__ == "__main__":
    main()
