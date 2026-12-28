#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
外圍指標與台指期日/夜盤（給網站總覽「富台・摩台・VIX・夜盤」頁與 VIX 頂/底訊號警示用）。

來源（公開資料）：
  台指期日盤/夜盤  期交所每日行情 cache（build_market.py 下載的 fut_TX_*.csv，盤後=夜盤）
  台股 VIX         期交所每日收盤 txt（往回抓 36 個月算百分位，cache/vix.json 累積）
  美國 VIX 指數    Cboe 延遲行情 JSON（全歷史，算百分位）
  VIX 期貨/富台指  TradingView 延遲行情 scanner（CBOE:VX1!、SGX:TWN1!）
  摩台指           港交所 MSCI 台灣(美元)指數期貨每日市場報告
抓不到的項目標示「資料暫缺」，不編造；VX/富台/摩台每天快照累積在 cache/global_hist.json，
樣本夠了（>=60）才算自己的百分位。

用法：python build_global.py --out docs/data
輸出：docs/data/global.json
"""
import argparse
import csv
import datetime as dt
import glob
import io
import json
import os
import re
import time

UA = {"User-Agent": "Mozilla/5.0"}
TW = dt.timezone(dt.timedelta(hours=8))


def num(x):
    try:
        return float(str(x).replace(",", "").replace("+", "").replace("%", "").strip())
    except (ValueError, AttributeError):
        return None


def pctile(series, v):
    """v 在 series 裡的百分位（<=v 的比例*100）。"""
    if not series or v is None:
        return None
    return round(sum(1 for x in series if x <= v) / len(series) * 100, 1)


def quantile(series, q):
    if not series:
        return None
    s = sorted(series)
    return round(s[min(len(s) - 1, max(0, int(q * len(s))))], 2)


# ---------------- 台指期日盤/夜盤 ----------------
def tx_sessions(cache="cache"):
    files = sorted(glob.glob(os.path.join(cache, "fut_TX_*.csv")))
    if not files:
        return None
    rows = {}
    for fn in files[-2:]:
        r = list(csv.reader(io.StringIO(open(fn, encoding="utf-8").read())))
        if not r:
            continue
        H = {h.strip(): i for i, h in enumerate(r[0])}
        for row in r[1:]:
            if len(row) < len(H) - 2 or row[H["契約"]].strip() != "TX":
                continue
            mo = row[H["到期月份(週別)"]].strip()
            if not re.fullmatch(r"\d{6}", mo):
                continue
            d = row[H["交易日期"]].strip().replace("/", "-")
            sess = row[H["交易時段"]].strip()
            c, v = num(row[H["收盤價"]]), num(row[H["成交量"]])
            if c is None or v is None:
                continue
            rows.setdefault(d, {})[(sess, mo)] = {
                "o": num(row[H["開盤價"]]), "h": num(row[H["最高價"]]),
                "l": num(row[H["最低價"]]), "c": c, "v": int(v),
                "chg": num(row[H["漲跌價"]]), "mo": mo}
    if not rows:
        return None
    # 日盤日期＝有「一般」列的最新日（最新日可能只有夜盤列，
    # 例如清晨已下載到隔日盤後列、當日日盤還沒開，不可因此整包回 None）。
    day_dates = [d for d in sorted(rows)
                 if any(s == "一般" for (s, _) in rows[d])]
    if not day_dates:
        return None
    date = day_dates[-1]
    day = [v for (s, _), v in rows[date].items() if s == "一般"]
    near = max(day, key=lambda x: x["v"])
    prev_dates = [d for d in day_dates if d < date]
    prev_close = None
    if prev_dates:
        pd_ = [v for (s, _), v in rows[prev_dates[-1]].items() if s == "一般"]
        if pd_:
            prev_close = max(pd_, key=lambda x: x["v"])["c"]
    out = {"date": date, "contract": near["mo"], "day": near, "prev_close": prev_close,
           "source": "期交所每日行情（盤後）"}
    # 夜盤對應（2026-12-22 修）：每日行情「盤後」列掛在下一交易日日期下，
    # 內容是前一交易日 15:00 起的夜盤。舊版拿 rows[date] 盤後當 date 夜盤，
    # 等於把舊夜盤掛新日期、gap 跟錯的日盤比。正確：找 date 之後第一個
    # 交易日的盤後列，night_date 標 date（夜盤起始日）。
    for nd in sorted(rows):
        if nd <= date:
            continue
        night = rows[nd].get(("盤後", near["mo"]))
        if night:
            out["night"] = night
            out["night_date"] = date
            out["night_source"] = "期交所每日行情（盤後列，夜盤起始日標示）"
            out["gap"] = round(night["c"] - near["c"], 0)
            out["gap_pct"] = round((night["c"] / near["c"] - 1) * 100, 2)
        break
    # 每日行情的「盤後」列是前一晚夜盤（週五那列是週四夜盤）；
    # 週五夜盤要等下一交易日的列才出現，但每筆成交（5 分 K）週六就有了。
    # 若 5 分 K 最新夜盤段的開盤日 >= 日盤日期，代表是日盤之後的夜盤，用它覆蓋。
    try:
        sessions = {}
        for fn in sorted(glob.glob(os.path.join(cache, "m5", "*.json")))[-3:]:
            for b in json.load(open(fn, encoding="utf-8")):
                if b[6] != 1:
                    continue
                t = dt.datetime.fromtimestamp(b[0] * 60, TW)
                start = t.date() if t.hour >= 15 else t.date() - dt.timedelta(days=1)
                sessions.setdefault(start.isoformat(), []).append(b)
        if sessions:
            start = max(sessions)
            if start == date:
                bars = sorted(sessions[start])
                nc = bars[-1][4]
                out["night"] = {"o": bars[0][1], "h": max(b[2] for b in bars),
                                "l": min(b[3] for b in bars), "c": nc,
                                "v": sum(b[5] for b in bars),
                                "chg": round(nc - near["c"], 0), "mo": near["mo"]}
                out["night_date"] = start
                out["night_source"] = "期交所每筆成交（5 分 K 合成）"
                out["gap"] = round(nc - near["c"], 0)
                out["gap_pct"] = round((nc / near["c"] - 1) * 100, 2)
    except Exception as ex:  # noqa: BLE001
        print(f"  夜盤 5 分 K 覆蓋失敗，沿用每日行情盤後列：{ex}")
    return out


# ---------------- 台股 VIX（往回抓 36 個月） ----------------
def tw_vix(cache="cache", months=5):  # 期交所只保留最近幾個月，靠 cache 累積拉長
    import requests
    fn = os.path.join(cache, "vix.json")
    data = json.load(open(fn, encoding="utf-8")) if os.path.exists(fn) else {}
    today = dt.datetime.now(TW).date()
    for i in range(months):
        y, mo = today.year, today.month - i
        while mo <= 0:
            y, mo = y - 1, mo + 12
        key = f"{y}-{mo:02d}"
        # 過去月份已有資料就不重抓（每月約 20 筆）
        if i > 1 and sum(1 for d in data if d.startswith(key)) >= 15:
            continue
        try:
            r = requests.get(f"https://www.taifex.com.tw/file/taifex/Dailydownload/vix/log2data/{y}{mo:02d}new.txt",
                             headers=UA, timeout=30)
            for line in r.text.splitlines():
                p = line.split()
                if len(p) >= 3 and re.fullmatch(r"\d{8}", p[0]) and num(p[2]):
                    data[f"{p[0][:4]}-{p[0][4:6]}-{p[0][6:]}"] = num(p[2])
            time.sleep(0.6)
        except Exception as ex:  # noqa: BLE001
            print(f"  台股 VIX {key} 失敗：{ex}")
    data = dict(sorted(data.items()))
    os.makedirs(cache, exist_ok=True)
    with open(fn, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False)
    return [{"d": d, "v": v} for d, v in data.items()]


# ---------------- 美國 VIX（Cboe 全歷史） ----------------
def cboe_hist(sym):
    import requests
    h = {**UA, "Referer": "https://www.cboe.com/"}
    try:
        r = requests.get(f"https://cdn.cboe.com/api/global/delayed_quotes/charts/historical/{sym}.json",
                         headers=h, timeout=60)
        r.raise_for_status()
        rows = [{"d": x["date"], "v": num(x["close"])} for x in r.json().get("data", [])]
        return [x for x in rows if x["v"]]
    except Exception as ex:  # noqa: BLE001
        print(f"  Cboe {sym} 失敗：{ex}")
        return []


# ---------------- TradingView 延遲行情（VX 期貨、富台指） ----------------
def tv_quotes():
    import requests
    payload = {"symbols": {"tickers": ["CBOE:VX1!", "SGX:TWN1!", "NASDAQ:SOX", "CME_MINI:NQ1!", "CME_MINI:ES1!", "CBOT_MINI:YM1!", "CME_MINI:RTY1!", "OSE:NK2251!", "HKEX:HSI1!"], "query": {"types": []}},
               "columns": ["name", "close", "change", "change_abs", "volume", "description"]}
    try:
        r = requests.post("https://scanner.tradingview.com/global/scan", json=payload,
                          headers={**UA, "Content-Type": "application/json"}, timeout=30)
        r.raise_for_status()
        out = {}
        for row in r.json().get("data", []):
            name, close, pct, chg, vol, _ = (row["d"] + [None] * 6)[:6]
            out[row["s"]] = {"price": close, "pct": round(pct, 2) if pct is not None else None,
                             "chg": round(chg, 2) if chg is not None else None, "vol": vol}
        return out
    except Exception as ex:  # noqa: BLE001
        print(f"  TradingView 行情失敗：{ex}")
        return {}


# ---------------- 摩台指（港交所每日報告） ----------------
def mtw():
    import requests
    today = dt.datetime.now(TW).date()
    for back in range(8):
        d = today - dt.timedelta(days=back)
        if d.weekday() >= 5:
            continue
        url = f"https://www.hkex.com.hk/eng/stat/dmstat/dayrpt/mtwf{d:%y%m%d}.htm"
        try:
            r = requests.get(url, headers=UA, timeout=30)
            if r.status_code != 200:
                continue
            t = re.sub(r"<[^>]+>", "", r.text)
            # DEC-26 行：盤後段 5 欄 | 日盤段 ... 結算價 變動 | ... 成交量 未平倉
            m = re.search(r"^([A-Z]{3}-\d{2})\s+([\d,]+\.\d+)\s+([\d,]+\.\d+)\s+([\d,]+\.\d+)\s+([\d,]+\.\d+)\s+([\d,]+)\s*\|\s*"
                          r"([\d,]+\.\d+)\s+([\d,]+\.\d+)\s+([\d,]+\.\d+)\s+([\d,]+)\s+([\d,]+\.\d+)\s+([+-][\d,]+\.\d+)\s*\|\s*"
                          r"[\d,]+\.\d+\s+[\d,]+\.\d+\s+([\d,]+)\s+([\d,]+)", t, re.M)
            if not m:
                continue
            settle, chg = num(m.group(11)), num(m.group(12))
            return {"contract": m.group(1), "date": d.isoformat(), "price": settle,
                    "chg": chg, "pct": round(chg / (settle - chg) * 100, 2) if settle and chg is not None else None,
                    "night_close": num(m.group(5)), "vol": int(num(m.group(13)) or 0),
                    "oi": int(num(m.group(14)) or 0),
                    "source": "港交所 MSCI 台灣(美元)指數期貨每日報告（結算價）"}
        except Exception as ex:  # noqa: BLE001
            print(f"  摩台指 {d} 失敗：{ex}")
    return None


# ---------------- VIX 頂/底訊號 ----------------
def vix_signal(series, hi_abs, lo_abs, label):
    """series: [{d,v}] 升冪。回傳目前狀態、百分位、訊號、門檻距離。"""
    if len(series) < 60:
        return {"ok": False, "note": "歷史資料不足 60 筆，百分位與訊號暫不計算"}
    vals = [x["v"] for x in series]
    last, prev = series[-1], series[-2]
    pct = pctile(vals, last["v"])
    chg_pct = round((last["v"] / prev["v"] - 1) * 100, 1) if prev["v"] else None
    hi_thr = max(quantile(vals, 0.90), 0)   # 百分位 90 的值
    lo_thr = quantile(vals, 0.10)
    sig = None
    if pct >= 90:
        sig = {"kind": "bottom", "name": "底部機會訊號（恐慌極端）",
               "why": f"{label} 衝到歷史高百分位（第 {pct:.0f} 百分位），市場恐慌通常接近極端，過去常出現在股市底部區附近。"}
    elif pct <= 10:
        sig = {"kind": "top", "name": "頂部風險訊號（過度樂觀）",
               "why": f"{label} 壓到歷史低百分位（第 {pct:.0f} 百分位），市場過度樂觀、避險便宜，過去常是股市高檔風險區。"}
    elif last["v"] >= hi_abs:
        sig = {"kind": "bottom_watch", "name": "恐慌偏高（底部觀察）",
               "why": f"{label} 已達 {hi_abs} 以上的恐慌水準，但百分位第 {pct:.0f} 還沒到極端區（90 以上），先當底部觀察，不要急著認定見底。"}
    elif last["v"] <= lo_abs:
        sig = {"kind": "top_watch", "name": "過度樂觀（頂部觀察）",
               "why": f"{label} 已壓到 {lo_abs} 以下的低波動水準，但百分位第 {pct:.0f} 還沒到極端區（10 以下），先當頂部風險觀察。"}
    if sig and len(vals) < 250:
        # 2026-12-20 回測：台股 VIX 只有 74 筆、單一行情段，百分位與「底部觀察」很不穩
        sig["why"] += f"注意：歷史只有 {len(vals)} 筆（單一行情段），百分位不穩，訊號先打折看。"
    aux = []
    if chg_pct is not None and chg_pct >= 20:
        aux.append(f"單日急升 {chg_pct:+.1f}%（恐慌升溫）")
    if chg_pct is not None and chg_pct <= -15:
        aux.append(f"單日急降 {chg_pct:+.1f}%（恐慌快速退潮）")
    return {"ok": True, "date": last["d"], "value": last["v"],
            "chg": round(last["v"] - prev["v"], 2), "chg_pct": chg_pct,
            "pctile": pct, "n": len(vals), "from": series[0]["d"],
            "hi_thr": hi_thr, "lo_thr": lo_thr, "hi_abs": hi_abs, "lo_abs": lo_abs,
            "dist_hi": round(hi_thr - last["v"], 2), "dist_lo": round(last["v"] - lo_thr, 2),
            # 前端盤中百分位估算錨點：每 5 百分位一個官方日線值，對數插值
            "pctile_anchors": [{"p": q, "v": quantile(vals, q / 100)} for q in range(0, 101, 5)],
            "signal": sig, "aux": aux}


def forward_stats(vix_series, index_series, kind, days=20):
    """VIX 進到極端區後，指數 days 個交易日後的報酬統計（同區連續日子只取第一天）。

    2026-12-20 回測修正：門檻只能用訊號日「以前」的資料算（擴張窗、至少 60 筆、
    最多往回 1260 筆約 5 年）。舊版用全樣本 90/10 百分位當門檻，含未來函數，
    歷史統計會被高估——當天根本算不出那個門檻。
    """
    if not vix_series or not index_series:
        return None
    idx = {x["d"]: x["v"] for x in index_series}
    dates = [x["d"] for x in index_series]
    rets, in_zone = [], False
    for i, x in enumerate(vix_series):
        prior = [y["v"] for y in vix_series[max(0, i - 1260):i]]
        if len(prior) < 60:
            in_zone = False
            continue
        thr = quantile(prior, 0.90 if kind == "bottom" else 0.10)
        zone = x["v"] >= thr if kind == "bottom" else x["v"] <= thr
        if zone and not in_zone:
            # 找訊號日當天或之後第一個台股交易日
            j = next((i for i, d in enumerate(dates) if d >= x["d"]), None)
            if j is not None and j + days < len(dates):
                rets.append((idx[dates[j + days]] / idx[dates[j]] - 1) * 100)
        in_zone = zone
    if len(rets) < 3:
        return {"n": len(rets), "note": "樣本太少，不做統計", "method": "門檻只用訊號日以前資料（擴張窗）"}
    rets.sort()
    return {"n": len(rets), "days": days, "method": "門檻只用訊號日以前資料（擴張窗）",
            "median": round(rets[len(rets) // 2], 2),
            "avg": round(sum(rets) / len(rets), 2),
            "win": round(sum(1 for r in rets if r > 0) / len(rets) * 100, 0),
            "worst": round(rets[0], 2), "best": round(rets[-1], 2)}


def load_taiex():
    try:
        m = json.load(open("docs/data/market.json", encoding="utf-8"))
        return m.get("taiex") or []
    except Exception:  # noqa: BLE001
        return []


def snapshot_hist(cache, items):
    """VX/富台/摩台每日快照累積，樣本 >=60 才算百分位。"""
    fn = os.path.join(cache, "global_hist.json")
    hist = json.load(open(fn, encoding="utf-8")) if os.path.exists(fn) else {}
    today_d = dt.datetime.now(TW).date()
    today = today_d.isoformat()
    for k in list(hist):  # 清既有週末污染列
        for d in list(hist[k]):
            try:
                if dt.date.fromisoformat(d).weekday() >= 5:
                    del hist[k][d]
            except ValueError:
                pass
    for k, v in items.items():
        if v and v.get("price"):
            d = v.get("date") or today
            # 週末快照是舊報價重抓且與前值相同：不寫入，避免污染百分位/漲跌
            try:
                wd = dt.date.fromisoformat(d).weekday()
            except ValueError:
                wd = 0
            prev = [hist.get(k, {})[x] for x in sorted(hist.get(k, {})) if x < d]
            if wd >= 5:
                continue
            hist.setdefault(k, {})[d] = v["price"]
    os.makedirs(cache, exist_ok=True)
    with open(fn, "w", encoding="utf-8") as f:
        json.dump(hist, f, ensure_ascii=False)
    out = {}
    for k in items:
        s = sorted(hist.get(k, {}).items())
        out[k] = {"n": len(s),
                  "pctile": pctile([v for _, v in s], s[-1][1]) if len(s) >= 60 else None}
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="docs/data")
    ap.add_argument("--cache", default="cache")
    a = ap.parse_args()
    now = dt.datetime.now(TW)
    old = {}
    fn = os.path.join(a.out, "global.json")
    if os.path.exists(fn):
        try:
            old = json.load(open(fn, encoding="utf-8"))
        except Exception:  # noqa: BLE001
            old = {}

    taiex = load_taiex()
    tw = tw_vix(a.cache)
    us = cboe_hist("_VIX")
    spx = cboe_hist("_SPX")
    print(f"台股 VIX {len(tw)} 筆（{tw[0]['d'] if tw else '-'} 起），美國 VIX {len(us)} 筆")
    tw_sig = vix_signal(tw, hi_abs=35, lo_abs=15, label="台股 VIX")
    # 美國 VIX 百分位看近 5 年（全歷史含 2008/2020 極端值，門檻會失真）
    us5 = us[-1260:] if len(us) > 1260 else us
    us_sig = vix_signal(us5, hi_abs=30, lo_abs=13, label="美國 VIX")
    if us_sig.get("ok"):
        us_sig["pctile_all"] = pctile([x["v"] for x in us], us[-1]["v"])
    if tw_sig.get("ok"):
        tw_sig["fwd_index"] = "台股加權指數"
        tw_sig["fwd_bottom"] = forward_stats(tw, taiex, "bottom")
        tw_sig["fwd_top"] = forward_stats(tw, taiex, "top")
    if us_sig.get("ok"):
        us_sig["fwd_index"] = "S&P 500"
        us_sig["fwd_bottom"] = forward_stats(us5, spx, "bottom")
        us_sig["fwd_top"] = forward_stats(us5, spx, "top")

    tv = tv_quotes()
    vx = tv.get("CBOE:VX1!")
    ftse = tv.get("SGX:TWN1!")
    mt = mtw()
    sox = tv.get("NASDAQ:SOX")
    items = {"vx_fut": vx, "ftse_tw": ftse, "msci_tw": mt, "sox": sox}
    hist = snapshot_hist(a.cache, items)
    for k in list(hist):  # 清既有週末污染列
        for d in list(hist[k]):
            try:
                if dt.date.fromisoformat(d).weekday() >= 5:
                    del hist[k][d]
            except ValueError:
                pass
    for k, v in items.items():
        if v:
            v["hist_n"] = hist[k]["n"]
            v["pctile"] = hist[k]["pctile"]
            v.setdefault("date", now.date().isoformat())
    # VIX 期貨訊號：自己歷史不足時，用現貨 VIX 百分位 + 期貨溢價（contango）判讀
    vx_sig = None
    if vx and us_sig.get("ok"):
        prem = round(vx["price"] - us_sig["value"], 2)
        vx_sig = {"premium": prem,
                  "premium_pct": round(prem / us_sig["value"] * 100, 1),
                  "note": "期貨比現貨貴（正價差）是常態，代表市場預期未來波動回升；"
                          "期貨跌破現貨（逆價差）通常是恐慌當下。期貨自身百分位樣本累積中"
                          f"（目前 {hist['vx_fut']['n']} 筆，滿 60 筆才計算）。"}

    FUTURES = [
        ("nq_fut", "CME_MINI:NQ1!", "那斯達克100期貨", "美國 CME"),
        ("es_fut", "CME_MINI:ES1!", "S&P 500 期貨", "美國 CME"),
        ("ym_fut", "CBOT_MINI:YM1!", "道瓊期貨", "美國 CBOT"),
        ("rty_fut", "CME_MINI:RTY1!", "羅素2000期貨", "美國 CME"),
        ("nk_fut", "OSE:NK2251!", "日經225期貨", "日本 OSE"),
        ("hsi_fut", "HKEX:HSI1!", "恆生期貨", "香港 HKEX"),
    ]
    futures = []
    for key, ticker, label, market in FUTURES:
        q = tv.get(ticker)
        if q:
            q = {**q, "key": key, "label": label, "market": market,
                 "date": now.date().isoformat(),
                 "source": f"TradingView 延遲行情 {ticker}"}
            snapshot_hist(a.cache, {key: q})
        else:
            q = {"key": key, "label": label, "market": market, "price": None,
                 "note": "資料暫缺（來源未提供或抓取失敗）"}
        futures.append(q)
    futures.append({"key": "sox_fut", "label": "費半期貨", "market": "美國", "price": None,
                    "note": "資料暫缺（公開延遲行情未提供費半期貨，先看費半指數）"})

    tx_new = tx_sessions(a.cache)
    # 舊資料不可掛新 updated 時間假裝新鮮：沿用舊值時標 stale 與原日期，
    # 前端顯示「資料停在 X」警告（2026-12-22 修 global 舊夜盤/VIX 新日期）。
    def _stale(v):
        return {**v, "stale": True} if isinstance(v, dict) else v
    obj = {
        "updated": now.isoformat(timespec="seconds"),
        "tx": tx_new or _stale(old.get("tx")),
        "tw_vix": tw_sig if tw_sig.get("ok") else _stale(old.get("tw_vix", tw_sig)),
        "us_vix": us_sig if us_sig.get("ok") else _stale(old.get("us_vix", us_sig)),
        "vx_fut": {**(vx or {}), "signal": vx_sig,
                   "source": "TradingView 延遲行情 CBOE:VX1!（美國 VIX 期貨近月）"} if vx else old.get("vx_fut"),
        "ftse_tw": {**(ftse or {}), "source": "TradingView 延遲行情 SGX:TWN1!（新加坡富時台灣指數期貨）"} if ftse else old.get("ftse_tw"),
        "msci_tw": mt or old.get("msci_tw"),
        "futures": futures,
        "sox": {**(sox or {}), "source": "TradingView 延遲行情 NASDAQ:SOX（費城半導體指數）"} if sox else old.get("sox"),
    }
    os.makedirs(a.out, exist_ok=True)
    s = json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
    strip = lambda t: json.dumps({k: v for k, v in json.loads(t).items() if k != "updated"},
                                 ensure_ascii=False, sort_keys=True) if t else ""
    old_s = open(fn, encoding="utf-8").read() if os.path.exists(fn) else ""
    if strip(old_s) == strip(s):
        print(f"  {fn} 沒變")
        return
    with open(fn, "w", encoding="utf-8") as f:
        f.write(s)
    print(f"  寫入 {fn}（{len(s) // 1024} KB）")
    print(f"  台股 VIX {tw_sig.get('value')} 百分位 {tw_sig.get('pctile')} 訊號 {tw_sig.get('signal')}")
    print(f"  美國 VIX {us_sig.get('value')} 百分位(5年) {us_sig.get('pctile')} 訊號 {us_sig.get('signal')}")
    print(f"  VX期貨 {vx} 富台 {ftse} 摩台 {mt} 費半 {sox}")
    print(f"  台指期日/夜 {obj['tx']}")


if __name__ == "__main__":
    main()
