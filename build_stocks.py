#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
台股個股盤後資料（給網站 ⑥ 個股頁用）：族群熱力圖、族群排行、個股排行、強勢股。

來源（公開資料，不用帳號）：
  上市每日收盤   證交所 OpenAPI STOCK_DAY_ALL
  上市公司產業別 證交所 OpenAPI t187ap03_L
  上櫃每日收盤   櫃買中心 OpenAPI tpex_mainboard_daily_close_quotes
  上櫃公司產業別 櫃買中心 OpenAPI mopsfin_t187ap03_O
只收公司基本資料裡的普通股（排除 ETF、權證、債券等），週末/假日自動是最近交易日。

用法：python build_stocks.py --out docs/data
輸出：docs/data/stocks.json
"""
import argparse
import datetime as dt
import json
import os
import re
import time

UA = {"User-Agent": "Mozilla/5.0"}
TW = dt.timezone(dt.timedelta(hours=8))

# 證交所/櫃買產業別代碼 → 名稱
INDUSTRY = {
    "01": "水泥", "02": "食品", "03": "塑膠", "04": "紡織纖維", "05": "電機機械",
    "06": "電器電纜", "07": "化學", "08": "玻璃陶瓷", "09": "造紙", "10": "鋼鐵",
    "11": "橡膠", "12": "汽車", "13": "電子", "14": "建材營造", "15": "航運",
    "16": "觀光餐旅", "17": "金融保險", "18": "貿易百貨", "19": "綜合", "20": "其他",
    "21": "化學生技醫療", "22": "生技醫療", "23": "油電燃氣", "24": "半導體",
    "25": "電腦及週邊", "26": "光電", "27": "通信網路", "28": "電子零組件",
    "29": "電子通路", "30": "資訊服務", "31": "其他電子", "32": "文化創意",
    "33": "農業科技", "34": "電子商務", "35": "綠能環保", "36": "數位雲端",
    "37": "運動休閒", "38": "居家生活",
}


def get_json(url, tries=3):
    import requests
    for i in range(tries):
        try:
            r = requests.get(url, headers=UA, timeout=60)
            r.raise_for_status()
            return r.json()
        except Exception as ex:  # noqa: BLE001
            print(f"  {url.split('/')[-1]} 第 {i + 1} 次失敗：{ex}")
            time.sleep(5 * (i + 1))
    return None


def num(x):
    try:
        return float(str(x).replace(",", "").replace("+", "").strip())
    except (ValueError, AttributeError):
        return None


def roc_date(s):
    """1151218 → 2026-12-18"""
    s = str(s).strip()
    if len(s) == 7 and s.isdigit():
        return f"{int(s[:3]) + 1911}-{s[3:5]}-{s[5:]}"
    return s


def fetch_listed():
    day = get_json("https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL")
    co = get_json("https://openapi.twse.com.tw/v1/opendata/t187ap03_L")
    if not day or not co:
        return [], None
    ind = {r["公司代號"].strip(): INDUSTRY.get(str(r.get("產業別", "")).strip().zfill(2), "其他")
           for r in co}
    out, date = [], None
    for r in day:
        code = str(r.get("Code", "")).strip()
        if code not in ind:
            continue
        close, chg = num(r.get("ClosingPrice")), num(r.get("Change"))
        vol, val = num(r.get("TradeVolume")), num(r.get("TradeValue"))
        if not close or chg is None or not vol:
            continue
        date = roc_date(r.get("Date", ""))
        prev = close - chg
        out.append({"code": code, "name": str(r.get("Name", "")).strip(), "mkt": "上市",
                    "ind": ind[code], "close": close, "chg": chg,
                    "pct": round(chg / prev * 100, 2) if prev else 0,
                    "vol": int(vol), "val": int(val or 0)})
    # openapi STOCK_DAY_ALL 常到隔天早上才換日（上櫃當晚就有），造成上市/上櫃日不一致、熱力圖卡前一日。
    # 落後台北今日時改抓證交所官網同一份「每日收盤行情」MI_INDEX（約14:30公布），同欄位口徑。
    today = dt.datetime.now(TW).date().isoformat()
    if date and date < today:
        alt, alt_date = fetch_listed_mi_index(today, ind)
        if alt:
            return alt, alt_date
    return out, date


def parse_mi_index(js, ind):
    """證交所 rwd MI_INDEX（type=ALLBUT0999）→ 與 STOCK_DAY_ALL 相同的列格式。"""
    if not isinstance(js, dict) or js.get("stat") != "OK":
        return [], None
    d = str(js.get("date", ""))
    date = f"{d[:4]}-{d[4:6]}-{d[6:]}" if len(d) == 8 and d.isdigit() else None
    out = []
    for t in js.get("tables") or []:
        f = t.get("fields") or []
        if "證券代號" not in f or "收盤價" not in f:
            continue
        ix = {k: f.index(k) for k in f}
        for row in t.get("data") or []:
            code = str(row[ix["證券代號"]]).strip()
            if code not in ind:
                continue
            close = num(row[ix["收盤價"]])
            diff = num(row[ix["漲跌價差"]])
            sign = re.sub(r"<[^>]*>", "", str(row[ix["漲跌(+/-)"]])).strip()
            vol, val = num(row[ix["成交股數"]]), num(row[ix["成交金額"]])
            if not close or diff is None or not vol or sign not in ("+", "-", ""):
                continue
            chg = -diff if sign == "-" else diff
            prev = close - chg
            out.append({"code": code, "name": str(row[ix["證券名稱"]]).strip(), "mkt": "上市",
                        "ind": ind[code], "close": close, "chg": chg,
                        "pct": round(chg / prev * 100, 2) if prev else 0,
                        "vol": int(vol), "val": int(val or 0)})
    return out, (date if out else None)


def fetch_listed_mi_index(day_iso, ind):
    js = get_json("https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date="
                  f"{day_iso.replace('-', '')}&type=ALLBUT0999&response=json")
    out, date = parse_mi_index(js, ind)
    if out:
        print(f"  上市改用證交所 MI_INDEX {date}：{len(out)} 檔")
    return out, date


def fetch_otc():
    day = get_json("https://www.tpex.org.tw/openapi/v1/tpex_mainboard_daily_close_quotes")
    co = get_json("https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap03_O")
    if not day or not co:
        return [], None
    ind = {str(r["SecuritiesCompanyCode"]).strip():
           INDUSTRY.get(str(r.get("SecuritiesIndustryCode", "")).strip().zfill(2), "其他")
           for r in co}
    out, date = [], None
    for r in day:
        code = str(r.get("SecuritiesCompanyCode", "")).strip()
        if code not in ind:
            continue
        close, chg = num(r.get("Close")), num(r.get("Change"))
        vol, val = num(r.get("TradingShares")), num(r.get("TransactionAmount"))
        if not close or chg is None or not vol:
            continue
        date = roc_date(r.get("Date", ""))
        prev = close - chg
        out.append({"code": code, "name": str(r.get("CompanyName", "")).strip(), "mkt": "上櫃",
                    "ind": ind[code], "close": close, "chg": chg,
                    "pct": round(chg / prev * 100, 2) if prev else 0,
                    "vol": int(vol), "val": int(val or 0)})
    return out, date


# V杯杯三重底四大天王持續觀察（2026-12-21加入）：每日盤後固定抓四檔，
# 不依賴族群前20名是否剛好入選；歷史累積供頸線突破/回測/失效結算。
# 2026-12-22 加 2412 中華電信：⑥個股頁「自選清單」固定台積電2330+中華電信2412，
# 盤後 watch 固定含這兩檔（即時版由 backend heatmap 強制併入，掉出族群top20也不消失）。
WATCH_CODES = ("2330", "2317", "2454", "2308", "2412")


def slim(r):
    return [r["code"], r["name"], r["mkt"], r["ind"], r["close"], r["pct"], r["val"], r["vol"]]


def build(stocks, date):
    # 族群彙總：漲跌幅以成交金額加權（大族群看權值股臉色，跟熱力圖一致）
    sectors = {}
    for r in stocks:
        s = sectors.setdefault(r["ind"], {"name": r["ind"], "val": 0, "vol": 0, "wsum": 0.0,
                                          "up": 0, "dn": 0, "flat": 0, "lu": 0, "ld": 0, "members": []})
        s["val"] += r["val"]; s["vol"] += r["vol"]; s["wsum"] += r["pct"] * r["val"]
        s["up" if r["pct"] > 0 else "dn" if r["pct"] < 0 else "flat"] += 1
        if r["pct"] >= 9.4:
            s["lu"] += 1
        if r["pct"] <= -9.4:
            s["ld"] += 1
        s["members"].append(r)
    sec_list = []
    for s in sectors.values():
        s["pct"] = round(s["wsum"] / s["val"], 2) if s["val"] else 0
        s["n"] = len(s["members"])
        s["top"] = [slim(r) for r in sorted(s["members"], key=lambda x: -x["val"])[:20]]
        del s["members"], s["wsum"]
        sec_list.append(s)
    sec_list.sort(key=lambda s: -s["val"])

    by = lambda key, rev=True: [slim(r) for r in sorted(stocks, key=lambda x: x[key], reverse=rev)[:30]]
    breadth = {
        "up": sum(1 for r in stocks if r["pct"] > 0),
        "dn": sum(1 for r in stocks if r["pct"] < 0),
        "flat": sum(1 for r in stocks if r["pct"] == 0),
        "lu": sum(1 for r in stocks if r["pct"] >= 9.4),
        "ld": sum(1 for r in stocks if r["pct"] <= -9.4),
        "val": sum(r["val"] for r in stocks),
        "n": len(stocks),
    }
    return {
        "date": date,
        "updated": dt.datetime.now(TW).isoformat(timespec="seconds"),
        "source": "證交所、櫃買中心公開資料（盤後）",
        "breadth": breadth,
        "sectors": sec_list,
        "rank": {
            "gainers": by("pct"), "losers": by("pct", rev=False),
            "value": by("val"), "volume": by("vol"),
        },
        "watch": [slim(r) for r in stocks if r["code"] in WATCH_CODES],
        "strong": {
            "limit_up": [slim(r) for r in sorted((r for r in stocks if r["pct"] >= 9.4),
                                                 key=lambda x: -x["val"])[:40]],
            "near_limit": [slim(r) for r in sorted((r for r in stocks if 7 <= r["pct"] < 9.4),
                                                   key=lambda x: -x["pct"])[:30]],
            "limit_down": [slim(r) for r in sorted((r for r in stocks if r["pct"] <= -9.4),
                                                   key=lambda x: -x["val"])[:40]],
        },
    }


def snapshot_sector_hist(obj, cache="cache"):
    """族群每日快照累積（2026-12-20 回測發現：stocks.json 每天覆蓋、沒有歷史，
    族群強弱延續性根本無法驗證）。只存彙總，不存個股明細，檔案長得很慢。"""
    fn = os.path.join(cache, "sector_hist.json")
    hist = {}
    if os.path.exists(fn):
        try:
            hist = json.load(open(fn, encoding="utf-8"))
        except Exception:  # noqa: BLE001
            hist = {}
    hist[obj["date"]] = {
        "breadth": obj["breadth"],
        "sectors": {s["name"]: {"pct": s["pct"], "val": s["val"],
                                "up": s["up"], "dn": s["dn"]} for s in obj["sectors"]},
    }
    os.makedirs(cache, exist_ok=True)
    with open(fn, "w", encoding="utf-8") as f:
        json.dump(dict(sorted(hist.items())), f, ensure_ascii=False, separators=(",", ":"))
    print(f"  族群歷史累積 {len(hist)} 天（{fn}）")


def snapshot_watch_hist(obj, cache="cache"):
    """觀察五檔（三重底四檔＋自選2412）每日收盤/量累積（cache/triple_bottom_hist.json），
    並把最近120日併入 stocks.json 供前端判突破/回測/失效。"""
    fn = os.path.join(cache, "triple_bottom_hist.json")
    hist = {}
    if os.path.exists(fn):
        try:
            hist = json.load(open(fn, encoding="utf-8"))
        except Exception:  # noqa: BLE001
            hist = {}
    # 假歷史防污染：相鄰兩天重疊代碼收盤/漲跌/量/金額全同＝同一份資料標了兩個日期
    # （2026-12-18 與 12-21 四檔相同），先清掉既有重複日、且不寫入新的重複日。
    cleaned = {}
    for d in sorted(hist):
        cur = hist[d]
        prev = cleaned[max(cleaned)] if cleaned else None
        overlap = [c for c in cur if prev and c in prev]
        if overlap and all(prev[c] == cur[c] for c in overlap):
            print(f"  watch_hist {d} 與前一筆重疊代碼全同，判定假歷史不保留")
            continue
        cleaned[d] = cur
    hist = cleaned
    today = {r[0]: [r[4], r[5], r[7], r[6]] for r in obj.get("watch", [])}
    prev = hist[max(hist)] if hist and max(hist) != obj["date"] else None
    overlap = [c for c in today if prev and c in prev]
    if overlap and all(prev[c] == today[c] for c in overlap):
        print(f"  watch_hist {obj['date']} 與前一筆 {max(hist)} 全同，疑似來源未更新，不寫入假歷史")
    else:
        hist[obj["date"]] = today
    hist = dict(sorted(hist.items())[-250:])
    os.makedirs(cache, exist_ok=True)
    with open(fn, "w", encoding="utf-8") as f:
        json.dump(hist, f, ensure_ascii=False, separators=(",", ":"))
    obj["watch_hist"] = dict(list(hist.items())[-120:])
    print(f"  觀察五檔歷史累積 {len(hist)} 天（{fn}）")


def twse_stock_day(code, months=1):
    """證交所個股各日成交（官方，收盤後約14:00就有今日；STOCK_DAY_ALL 常晚到晚上）。
    回傳 [{d,o,h,l,c,v,val,chg}] 由舊到新。"""
    import requests
    out, today = [], dt.datetime.now(TW).date()
    for i in range(months - 1, -1, -1):
        y, mo = today.year, today.month - i
        while mo <= 0:
            y, mo = y - 1, mo + 12
        url = (f"https://www.twse.com.tw/rwd/zh/afterTrading/STOCK_DAY"
               f"?date={y}{mo:02d}01&stockNo={code}&response=json")
        try:
            r = requests.get(url, headers=UA, timeout=30)
            r.raise_for_status()
            for row in r.json().get("data", []):
                # [日期,成交股數,成交金額,開,高,低,收,漲跌,筆數,註記]
                roc = str(row[0]).split("/")
                if len(roc) != 3:
                    continue
                d = f"{int(roc[0]) + 1911}-{int(roc[1]):02d}-{int(roc[2]):02d}"
                c, chg = num(row[6]), num(row[7])
                if c:
                    out.append({"d": d, "o": num(row[3]), "h": num(row[4]), "l": num(row[5]),
                                "c": c, "chg": chg, "v": int(num(row[1]) or 0),
                                "val": int(num(row[2]) or 0)})
        except Exception as ex:  # noqa: BLE001
            print(f"  STOCK_DAY {code} {y}-{mo:02d} 失敗：{ex}")
        time.sleep(0.4)
    return out


WATCH_META = {"2330": ("台積電", "半導體"), "2317": ("鴻海", "其他電子"),
              "2454": ("聯發科", "半導體"), "2308": ("台達電", "電子零組件"),
              "2412": ("中華電", "通信網路")}


def overlay_watch_official(obj):
    """自選五檔用證交所個股官方日成交覆蓋（比 STOCK_DAY_ALL 早更新）：
    row[8]=資料日、obj watch_date=五檔最新日。族群/排行日期不動、不混標。"""
    rows, latest = [], None
    for code in WATCH_CODES:
        bars = twse_stock_day(code)
        if not bars:
            continue
        b = bars[-1]
        prev = b["c"] - (b["chg"] or 0)
        name, ind = WATCH_META[code]
        rows.append([code, name, "上市", ind, b["c"],
                     round((b["chg"] or 0) / prev * 100, 2) if prev else 0,
                     b["val"], b["v"], b["d"]])
        latest = max(latest or b["d"], b["d"])
    if rows:
        old = {r[0]: r for r in obj.get("watch", [])}
        for r in rows:
            old[r[0]] = r
        obj["watch"] = [old[c] for c in WATCH_CODES if c in old]
        obj["watch_date"] = latest
        print(f"  自選官方覆蓋 {len(rows)} 檔，watch_date={latest}")
    return obj


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="docs/data")
    ap.add_argument("--cache", default="cache")
    a = ap.parse_args()
    listed, d1 = fetch_listed()
    print(f"上市普通股 {len(listed)} 檔，日期 {d1}")
    otc, d2 = fetch_otc()
    print(f"上櫃普通股 {len(otc)} 檔，日期 {d2}")
    if d1 and d2 and d1 != d2:
        # 上市/櫃買資料日不一致＝其中一邊還沒更新；硬用 max 日期會把舊資料標成新日期（假歷史來源），
        # 族群檔不覆蓋、等兩邊都更新後下一輪再寫。但自選五檔先用證交所個股官方日成交
        # 更新進舊檔（watch_date 明標），收盤後自選不再停昨日（2026-12-22 使用者截圖）。
        print(f"上市日期 {d1} 與上櫃日期 {d2} 不一致，族群不覆蓋；自選先官方覆蓋")
        fn = os.path.join(a.out, "stocks.json")
        if os.path.exists(fn):
            obj = json.load(open(fn, encoding="utf-8"))
            obj["pending"] = {"listed": d1, "otc": d2,
                              "note": "上市/上櫃資料日不一致，熱力圖等兩邊到齊才更新（不拿舊資料標新日期）"}
            overlay_watch_official(obj)
            if obj.get("watch_date") and obj["watch_date"] > obj.get("date", ""):
                hist_obj = dict(obj, date=obj["watch_date"])
                snapshot_watch_hist(hist_obj, a.cache)
                obj["watch_hist"] = hist_obj.get("watch_hist", obj.get("watch_hist"))
            obj["updated"] = dt.datetime.now(TW).isoformat(timespec="seconds")
            with open(fn, "w", encoding="utf-8") as f:
                f.write(json.dumps(obj, ensure_ascii=False, separators=(",", ":")))
            print(f"  {fn} 自選已更新 watch_date={obj.get('watch_date')}（族群日 {obj.get('date')}）")
        return
    stocks = listed + otc
    if len(stocks) < 500:
        print("資料太少，不覆蓋舊檔")
        return
    date = max(d for d in (d1, d2) if d)
    obj = build(stocks, date)
    obj.pop("pending", None)
    overlay_watch_official(obj)
    snapshot_sector_hist(obj, a.cache)
    _hist_obj = dict(obj, date=obj.get("watch_date") or date)
    snapshot_watch_hist(_hist_obj, a.cache)
    obj["watch_hist"] = _hist_obj.get("watch_hist")
    os.makedirs(a.out, exist_ok=True)
    fn = os.path.join(a.out, "stocks.json")
    s = json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
    old = open(fn, encoding="utf-8").read() if os.path.exists(fn) else ""
    # updated 時間每次都變，比較時拿掉它，避免無意義 commit
    strip = lambda t: json.dumps({k: v for k, v in json.loads(t).items() if k != "updated"},
                                 ensure_ascii=False, sort_keys=True) if t else ""
    if strip(old) == strip(s):
        print(f"  {fn} 沒變（資料日 {date}）")
        return
    with open(fn, "w", encoding="utf-8") as f:
        f.write(s)
    top = sorted(obj["sectors"], key=lambda x: -x["pct"])[:3]
    print(f"  寫入 {fn}（{len(s) // 1024} KB，資料日 {date}）")
    print("  漲幅前三族群：" + "、".join(f"{t['name']} {t['pct']:+.2f}%" for t in top))


if __name__ == "__main__":
    main()
