#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
K 線頁小圖資料：加權指數、富台指、摩台指、櫃買指數、美元指數、美元/台幣、自選台積電/中華電信（日 K）。

來源（公開資料，抓不到就保留上次並標示，不編造）：
  加權指數    Yahoo ^TWII 歷史＋證交所 OpenAPI MI_5MINS_HIST 當月官方覆寫（每日自動更新）
  美元指數    Yahoo Finance DX-Y.NYB 日 K（延遲）
  美元/台幣   Yahoo Finance TWD=X 日 K（延遲）
  櫃買指數    櫃買中心 OpenAPI tpex_index（只回當月，cache/multik_hist.json 累積歷史）
  富台指      TradingView 延遲行情 SGX:TWN1! 每日 OHLC 快照累積（無公開歷史，先累積）
  摩台指      港交所 MSCI 台灣(美元)指數期貨每日報告，往回補約 90 個交易日並累積

用法：python build_multik.py --out docs/data
輸出：docs/data/multik.json
"""
import argparse
import datetime as dt
import json
import os
import re
import time

UA = {"User-Agent": "Mozilla/5.0"}
TW = dt.timezone(dt.timedelta(hours=8))
KEEP = 1200  # 每檔保留約五年日 K（284均線/43月線才算得出）


def num(x):
    try:
        return float(str(x).replace(",", "").replace("+", "").replace("%", "").strip())
    except (ValueError, AttributeError):
        return None


def yahoo(sym):
    """Yahoo chart API 日 K，回傳 [{d,o,h,l,c,v}]。"""
    import requests
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{sym}?range=10y&interval=1d"
    r = requests.get(url, headers=UA, timeout=30)
    r.raise_for_status()
    res = r.json()["chart"]["result"][0]
    ts = res["timestamp"]
    q = res["indicators"]["quote"][0]
    off = res["meta"].get("gmtoffset", 0)
    out = []
    for i, t in enumerate(ts):
        o, h, l, c = q["open"][i], q["high"][i], q["low"][i], q["close"][i]
        if None in (o, h, l, c):
            continue
        d = dt.datetime.fromtimestamp(t + off, dt.timezone.utc).date().isoformat()
        out.append({"d": d, "o": round(o, 4), "h": round(h, 4), "l": round(l, 4),
                    "c": round(c, 4), "v": q["volume"][i] or 0})
    return out[-KEEP:]


def twse_stock_day(code, months=2):
    """證交所個股各日成交（官方）：自選日K近2月用官方OHLCV覆蓋Yahoo
    （Yahoo量口徑不同、更新較慢；官方收盤後約14:00就有今日）。"""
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
                roc = str(row[0]).split("/")
                if len(roc) != 3:
                    continue
                d = f"{int(roc[0]) + 1911}-{int(roc[1]):02d}-{int(roc[2]):02d}"
                o, h, l, c = num(row[3]), num(row[4]), num(row[5]), num(row[6])
                if None not in (o, h, l, c):
                    out.append({"d": d, "o": o, "h": h, "l": l, "c": c,
                                "v": int(num(row[1]) or 0)})
        except Exception as ex:  # noqa: BLE001
            print(f"  STOCK_DAY {code} {y}-{mo:02d} 失敗：{ex}")
        time.sleep(0.4)
    return out


def twse_month():
    """證交所 OpenAPI 加權指數當月日K（官方，民國年日期）。"""
    import requests
    r = requests.get("https://openapi.twse.com.tw/v1/indicesReport/MI_5MINS_HIST", headers=UA, timeout=30)
    r.raise_for_status()
    out = []
    for row in r.json():
        d = str(row.get("Date", ""))
        if not re.fullmatch(r"\d{7}", d):
            continue
        o,h,l,c = num(row.get("OpeningIndex")),num(row.get("HighestIndex")),num(row.get("LowestIndex")),num(row.get("ClosingIndex"))
        if None in (o,h,l,c):
            continue
        out.append({"d": f"{int(d[:3])+1911}-{d[3:5]}-{d[5:]}", "o":o,"h":h,"l":l,"c":c,"v":0})
    return out


def tpex_month():
    """櫃買指數當月日 K（官方 OpenAPI）。"""
    import requests
    r = requests.get("https://www.tpex.org.tw/openapi/v1/tpex_index", headers=UA, timeout=30)
    r.raise_for_status()
    out = []
    for row in r.json():
        d = str(row.get("Date", ""))
        if not re.fullmatch(r"\d{8}", d):
            continue
        o, h, l, c = num(row.get("Open")), num(row.get("High")), num(row.get("Low")), num(row.get("Close"))
        if None in (o, h, l, c):
            continue
        out.append({"d": f"{d[:4]}-{d[4:6]}-{d[6:]}", "o": o, "h": h, "l": l, "c": c, "v": 0})
    return out


def ftse_snapshot():
    """富台指（SGX FTSE 台灣指數期貨近月）當日 OHLC 快照，TradingView 延遲行情。"""
    import requests
    payload = {"symbols": {"tickers": ["SGX:TWN1!"], "query": {"types": []}},
               "columns": ["open", "high", "low", "close", "volume"]}
    r = requests.post("https://scanner.tradingview.com/global/scan", json=payload,
                      headers={**UA, "Content-Type": "application/json"}, timeout=30)
    r.raise_for_status()
    data = r.json().get("data", [])
    if not data:
        return None
    o, h, l, c, v = (data[0]["d"] + [None] * 5)[:5]
    if None in (o, h, l, c):
        return None
    today = dt.datetime.now(TW).date()
    if today.weekday() >= 5:
        return None  # 週末SGX休市，快照是舊報價重抓，不造週末假K（2026-12-28殘留修）
    return {"d": today.isoformat(), "o": o, "h": h, "l": l, "c": c, "v": v or 0}


MTW_RE = re.compile(
    r"^([A-Z]{3}-\d{2})\s+([\d,]+\.\d+)\s+([\d,]+\.\d+)\s+([\d,]+\.\d+)\s+([\d,]+\.\d+)\s+([\d,]+)\s*\|\s*"
    r"([\d,]+\.\d+)\s+([\d,]+\.\d+)\s+([\d,]+\.\d+)\s+([\d,]+)\s+([\d,]+\.\d+)\s+([+-][\d,]+\.\d+)\s*\|\s*"
    r"[\d,]+\.\d+\s+[\d,]+\.\d+\s+([\d,]+)\s+([\d,]+)", re.M)


def mtw_day(d):
    """港交所每日報告某日摩台指：取成交量最大合約，日盤開高低＋結算價當收盤。"""
    import requests
    url = f"https://www.hkex.com.hk/eng/stat/dmstat/dayrpt/mtwf{d:%y%m%d}.htm"
    r = requests.get(url, headers=UA, timeout=12)
    if r.status_code != 200:
        return None
    t = re.sub(r"<[^>]+>", "", r.text)
    best = None
    for m in MTW_RE.finditer(t):
        vol = int(num(m.group(13)) or 0)
        if best is None or vol > best[0]:
            best = (vol, m)
    if not best:
        return None
    m = best[1]
    return {"d": d.isoformat(), "o": num(m.group(7)), "h": num(m.group(8)),
            "l": num(m.group(9)), "c": num(m.group(11)), "v": best[0]}


def _safe_mtw(d):
    try:
        return mtw_day(d)
    except Exception as ex:  # noqa: BLE001
        print(f"  摩台指 {d} 失敗：{ex}")
        return None


def twvix_bars(cache):
    """台股 VIX 日K：期交所官方只公布收盤 txt（近5個月）+cache/vix.json 累積；
    開盤以昨收合成、高低取開收極值（非真 OHLC，畫面明標），無量、無分K歷史。"""
    import requests
    fn = os.path.join(cache, "vix.json")
    data = json.load(open(fn, encoding="utf-8")) if os.path.exists(fn) else {}
    today = dt.datetime.now(TW).date()
    for i in range(5):
        y, mo = today.year, today.month - i
        while mo <= 0:
            y, mo = y - 1, mo + 12
        if i > 1 and sum(1 for d in data if d.startswith(f"{y}-{mo:02d}")) >= 15:
            continue
        try:
            r = requests.get(f"https://www.taifex.com.tw/file/taifex/Dailydownload/vix/log2data/{y}{mo:02d}new.txt",
                             headers=UA, timeout=30)
            for line in r.text.splitlines():
                q = line.split()
                if len(q) >= 3 and re.fullmatch(r"\d{8}", q[0]) and num(q[2]):
                    data[f"{q[0][:4]}-{q[0][4:6]}-{q[0][6:]}"] = num(q[2])
            time.sleep(0.6)
        except Exception as ex:  # noqa: BLE001
            print(f"  台股 VIX {y}-{mo:02d} 失敗：{ex}")
    data = dict(sorted(data.items()))
    os.makedirs(cache, exist_ok=True)
    with open(fn, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False)
    bars, prev = [], None
    for d, c in data.items():
        o = prev if prev is not None else c
        bars.append({"d": d, "o": o, "h": max(o, c), "l": min(o, c), "c": c, "v": 0})
        prev = c
    return bars[-KEEP:]


def merge(hist, key, bars):
    """bars 合併進 hist[key]（dict 日期->bar），回傳排序後清單。"""
    slot = hist.setdefault(key, {})
    # 清掉既有污染：週末且與前一根OHLCV全同的假K（富台12/26-27之類）
    for d in sorted(slot):
        try:
            wd = dt.date.fromisoformat(d).weekday()
        except ValueError:
            continue
        prev_d = max((x for x in slot if x < d), default=None)
        if wd >= 5 and prev_d and all(slot[prev_d].get(k) == slot[d].get(k) for k in ("o", "h", "l", "c", "v")):
            del slot[d]
    for b in bars or []:
        if b and b.get("d"):
            # 休市日快照與前一根 OHLCV 全同（如富台週末）是同一筆報價重抓，
            # 不可造一根假日K讓漲跌變假0%（2026-12-27週日檢測）
            prev_d = max((d for d in slot if d < b["d"]), default=None)
            if prev_d and all(slot[prev_d].get(k) == b.get(k) for k in ("o", "h", "l", "c", "v")):
                continue
            slot[b["d"]] = b
    return [slot[d] for d in sorted(slot)][-KEEP:]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="docs/data")
    ap.add_argument("--cache", default="cache")
    a = ap.parse_args()
    now = dt.datetime.now(TW)
    hist_fn = os.path.join(a.cache, "multik_hist.json")
    hist = json.load(open(hist_fn, encoding="utf-8")) if os.path.exists(hist_fn) else {}
    old = {}
    out_fn = os.path.join(a.out, "multik.json")
    if os.path.exists(out_fn):
        try:
            old = json.load(open(out_fn, encoding="utf-8"))
        except Exception:  # noqa: BLE001
            old = {}

    def item(key, label, source, bars, note=""):
        if not bars:
            prev = (old.get("items") or {}).get(key)
            if prev:
                return prev
            return {"label": label, "source": source, "bars": [], "note": "資料暫缺（來源未提供或抓取失敗）"}
        last, prev = bars[-1], bars[-2] if len(bars) > 1 else None
        chg = round(last["c"] - prev["c"], 4) if prev else None
        return {"label": label, "source": source, "bars": bars, "note": note,
                "last": last["c"], "date": last["d"], "chg": chg,
                "pct": round(chg / prev["c"] * 100, 2) if prev and chg is not None else None}

    items = {}
    for key, label, sym, source in [
        ("taiex", "加權指數", "%5ETWII", "Yahoo Finance ^TWII 日K（延遲）"),
        ("dxy", "美元指數", "DX-Y.NYB", "Yahoo Finance DX-Y.NYB 日K（延遲）"),
        ("usdtwd", "美元/台幣", "TWD%3DX", "Yahoo Finance TWD=X 日K（延遲）"),
        ("s2330", "台積電 2330", "2330.TW", "證交所官方日K（近2月）＋Yahoo長歷史＋證交所MIS即時價＋群益分K"),
        ("s2412", "中華電信 2412", "2412.TW", "證交所官方日K（近2月）＋Yahoo長歷史＋證交所MIS即時價＋群益分K"),
    ]:
        try:
            bars = yahoo(sym)
            if key in ("s2330", "s2412"):  # 自選近2月官方覆蓋（今日K/量以證交所為準）
                official = twse_stock_day(key[1:])
                if official:
                    m = {b["d"]: b for b in bars}
                    for b in official:
                        m[b["d"]] = b
                    bars = [m[d] for d in sorted(m)][-KEEP:]
            items[key] = item(key, label, source, bars)
        except Exception as ex:  # noqa: BLE001
            print(f"  {label} 失敗，沿用上次：{ex}")
            items[key] = item(key, label, source, [])

    # 櫃買：官方 OpenAPI 只回當月，先用 Yahoo ^TWOII 補長歷史，官方當月覆蓋最新
    try:
        merge(hist, "tpex", yahoo("%5ETWOII"))
    except Exception as ex:  # noqa: BLE001
        print(f"  櫃買 Yahoo 歷史失敗：{ex}")
    # 加權：證交所官方當月覆寫 Yahoo（Yahoo 常慢一天），確保每日最新收盤
    # 2026-12-23 根因：凌晨跑管線時 MI_5MINS_HIST 還沒更新到前一交易日、Yahoo 收盤 null，
    # 清單停在 12/21。補兩層備援：FMTQIK 市場成交資訊（收盤）＋同目錄 market.json 的 taiex 收盤，
    # 補的根標 closeOnly（開高低以收盤暫代、note 明講），官方 OHLC 到齊後自動覆蓋。
    try:
        tw = twse_month()
        if tw and items.get("taiex", {}).get("bars") is not None:
            merged = {b["d"]: b for b in items["taiex"]["bars"]}
            for b in tw: merged[b["d"]] = b
            bars = [merged[d] for d in sorted(merged)][-KEEP:]
            items["taiex"] = item("taiex", "加權指數", "Yahoo ^TWII＋證交所 OpenAPI 當月官方", bars)
    except Exception as ex:  # noqa: BLE001
        print(f"  加權證交所覆寫失敗，沿用 Yahoo：{ex}")
    try:
        bars = items.get("taiex", {}).get("bars") or []
        last_d = bars[-1]["d"] if bars else ""
        close_bars = []
        try:
            import requests
            yyyymm = now.strftime("%Y%m")
            r = requests.get("https://www.twse.com.tw/rwd/zh/afterTrading/FMTQIK",
                             params={"date": yyyymm + "01", "response": "json"},
                             headers=UA, timeout=30)
            for row in r.json().get("data", []):
                roc = str(row[0]).split("/")
                if len(roc) != 3:
                    continue
                d = f"{int(roc[0]) + 1911}-{int(roc[1]):02d}-{int(roc[2]):02d}"
                c = num(row[4])
                if c and d > last_d:
                    close_bars.append({"d": d, "o": c, "h": c, "l": c, "c": c, "v": 0, "closeOnly": True})
        except Exception as ex:  # noqa: BLE001
            print(f"  加權 FMTQIK 備援失敗：{ex}")
        if not close_bars:
            mk_fn = os.path.join(a.out, "market.json")
            if os.path.exists(mk_fn):
                mk = json.load(open(mk_fn, encoding="utf-8"))
                for x in mk.get("taiex", []):
                    if x.get("d", "") > last_d and x.get("v"):
                        close_bars.append({"d": x["d"], "o": x["v"], "h": x["v"], "l": x["v"],
                                           "c": x["v"], "v": 0, "closeOnly": True})
        if close_bars and bars:
            merged = {b["d"]: b for b in bars}
            for b in close_bars:
                merged[b["d"]] = b
            bars = [merged[d] for d in sorted(merged)][-KEEP:]
            items["taiex"] = item("taiex", "加權指數", "Yahoo ^TWII＋證交所 OpenAPI 當月官方",
                                  bars, note=f"最新收盤 {close_bars[-1]['d']} 先補齊（官方 OHLC 待更新，該根開高低以收盤暫代）")
            print(f"  加權收盤備援補齊至 {close_bars[-1]['d']}")
    except Exception as ex:  # noqa: BLE001
        print(f"  加權收盤備援失敗：{ex}")

    try:
        bars = merge(hist, "tpex", tpex_month())
    except Exception as ex:  # noqa: BLE001
        print(f"  櫃買指數失敗，沿用累積：{ex}")
        bars = merge(hist, "tpex", [])
    items["tpex"] = item("tpex", "櫃買指數", "櫃買中心 OpenAPI（官方當月）＋Yahoo ^TWOII 長歷史",
                         bars, note="歷史補齊中" if len(bars) < 300 else "")

    try:
        snap = ftse_snapshot()
    except Exception as ex:  # noqa: BLE001
        print(f"  富台指失敗，沿用累積：{ex}")
        snap = None
    bars = merge(hist, "ftse", [snap] if snap else [])
    items["ftse"] = item("ftse", "富台指", "TradingView 延遲行情 SGX:TWN1!（新加坡富時台灣指數期貨，每日快照累積）",
                         bars, note="公開歷史不足，群益後端日K補齊；每日快照累積中" if len(bars) < 300 else "")

    # 摩台指：往回補約 420 個交易日，cache 有的跳過
    slot = hist.setdefault("msci", {})
    want, d = [], now.date()
    while len(slot) + len(want) < 420 and len(want) < 760:
        d -= dt.timedelta(days=1)
        if d.weekday() < 5 and d.isoformat() not in slot:
            want.append(d)
    if want:
        from concurrent.futures import ThreadPoolExecutor
        with ThreadPoolExecutor(max_workers=8) as ex:
            for bar in ex.map(lambda x: _safe_mtw(x), want):
                if bar:
                    slot[bar["d"]] = bar
    try:
        bar = mtw_day(now.date())
        if bar:
            slot[bar["d"]] = bar
    except Exception:  # noqa: BLE001
        pass
    bars = merge(hist, "msci", [])
    items["msci"] = item("msci", "摩台指", "港交所 MSCI 台灣(美元)指數期貨每日報告（日盤開高低＋結算價）", bars)

    os.makedirs(a.cache, exist_ok=True)
    with open(hist_fn, "w", encoding="utf-8") as f:
        json.dump(hist, f, ensure_ascii=False)
    try:
        vb = twvix_bars(a.cache)
    except Exception as ex:  # noqa: BLE001
        print(f"  台股 VIX 失敗，沿用上次：{ex}")
        vb = []
    items["twvix"] = item("twvix", "台股 VIX", "期交所官方每日收盤（只公布收盤，開高低以昨收合成非真OHLC）；盤中價後端自算近似/期交所MIS官方",
                          vb, note="官方只公布收盤、非真OHLC；分K為盤中累積")
    order = ["taiex", "ftse", "msci", "tpex", "twvix", "dxy", "usdtwd", "s2330", "s2412"]
    obj = {"updated": now.isoformat(timespec="seconds"),
           "items": {k: items[k] for k in order}}
    os.makedirs(a.out, exist_ok=True)
    s = json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
    old_s = open(out_fn, encoding="utf-8").read() if os.path.exists(out_fn) else ""
    strip = lambda t: json.dumps({k: v for k, v in json.loads(t).items() if k != "updated"},
                                 ensure_ascii=False, sort_keys=True) if t else ""
    if strip(old_s) == strip(s):
        print(f"  {out_fn} 沒變")
        return
    with open(out_fn, "w", encoding="utf-8") as f:
        f.write(s)
    print(f"  寫入 {out_fn}（{len(s) // 1024} KB）")
    for k in order:
        it = items[k]
        print(f"  {it['label']} {len(it['bars'])} 根 最新 {it.get('date')} {it.get('last')}")


if __name__ == "__main__":
    main()
