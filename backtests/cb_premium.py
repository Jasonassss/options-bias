#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""⑨CB逐檔溢價率與事件觀察（本站自行概念版，觀察層、不進燈號）。

官方公開來源（不導流、不隱藏來源，頁面明標）：
  櫃買中心 OpenAPI bond_ISSBD5_data：上櫃中清單、名稱、賣回日/價、到期、流通餘額。
    注意：清單的 Conversion/ExchangePriceAtIssuance 是發行時轉換價，未含反稀釋調整，不可用。
    TCRI/評等欄位（BondRating 等）實測 418 列全空，缺值顯示缺值、不推測、不做評等欄。
  公開資訊觀測站「轉換公司債轉換變動情形一覽表」月檔 CBTRNYYYYMM.htm：
    最新轉(交)換價格與重設日期（月頻，最新一期通常落後約一個月，頁面明標期別）。
  櫃買中心轉(交)換公司債買賣斷交易行情表每日 CSV：CB 收市價（沒成交用明日參價並標示）、成交張數。
  證交所 STOCK_DAY_ALL＋櫃買 tpex_mainboard_daily_close_quotes：標的股收盤（同日才算溢價率）。

公式：轉換價值（百元價）= 標的股價 / 現行轉換價 * 100
      溢價率 = CB市價 / 轉換價值 * 100 - 100（%）
      價內外 = 標的股價 / 轉換價 - 1（>0 價內、<0 價外）
事件（前向登錄、每日結算，不回填歷史假裝樣本）：
  低溢價：溢價率 <= 5% 且當日有成交；量增：成交張數 >= 前 20 個快照日中位數 3 倍且 >=100 張。
  同檔同類 20 個快照日去重；結算事件後 5/20 個交易日 CB 與標的股報酬。
每日快照存 cache/cb_premium_history.json（逐檔精簡列），docs/data/cb_premium.json 給前端。
抓取失敗保留舊檔、不編造。live 由 daily_settle 每日呼叫。
"""
import csv
import datetime as dt
import io
import json
import os
import re
import statistics
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UA = {"User-Agent": "Mozilla/5.0"}
LOW_PREM = 5.0
SURGE_MULT, SURGE_MIN = 3.0, 100


def _get(url, **kw):
    import requests
    r = requests.get(url, headers=UA, timeout=60, **kw)
    r.raise_for_status()
    return r


def _f(x):
    try:
        v = float(str(x).replace(",", "").strip())
        return v if v > 0 else None
    except (ValueError, AttributeError):
        return None


def fetch_listed():
    rows = _get("https://www.tpex.org.tw/openapi/v1/bond_ISSBD5_data").json()
    return [x for x in rows if x.get("BondCode") and x.get("ListingStatus") == "2"]


def parse_cb_day(raw):
    """櫃買每日行情 CSV → {代號: {close, vol, ref}}（等價列）。"""
    out = {}
    for r in csv.reader(io.StringIO(raw.decode("cp950", "replace"))):
        if len(r) < 14 or r[0] != "BODY" or not r[1].strip() or r[3].strip() != "等價":
            continue
        out[r[1].strip()] = {"close": _f(r[4]), "vol": _f(r[10]) or 0, "ref": _f(r[13])}
    return out


def fetch_cb_day(today=None):
    today = today or dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).date()
    for back in range(10):
        d = today - dt.timedelta(back)
        r = _get(f"https://www.tpex.org.tw/storage/bond_zone/tradeinfo/cb/{d:%Y}/{d:%Y%m}/RSta0113.{d:%Y%m%d}-C.csv",
                 allow_redirects=False)
        if r.status_code == 200 and r.content[:5] == b"TITLE":
            x = parse_cb_day(r.content)
            if len(x) >= 20:
                return d, x
    raise RuntimeError("櫃買 CB 每日行情近 10 天都抓不到")


def parse_mops_conv(raw):
    """公開資訊觀測站月檔 → {債券代號: {conv, reset, redeemed, converted}}。"""
    txt = raw.decode("big5", "replace")
    out = {}
    pat = re.compile(r"<tr><td>(\d+)<br>.*?</td><td>(\d+)<br>.*?</td>"
                     r"<td[^>]*>(.*?)</td><td[^>]*>(.*?)</td><td[^>]*>(.*?)</td><td[^>]*>(.*?)</td>", re.S)
    clean = lambda s: re.sub("<[^>]+>", "", s).strip()
    for m in pat.finditer(txt):
        conv = _f(clean(m.group(5)))
        if conv:
            out[m.group(2)] = {"conv": conv, "reset": clean(m.group(6)),
                               "redeemed": _f(clean(m.group(3))) or 0,
                               "converted": _f(clean(m.group(4))) or 0}
    return out


def fetch_conv(today=None):
    """最新一期月檔（當月通常未公布，往前找最多 3 個月）。回 (期別, dict)。"""
    today = today or dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).date()
    y, m = today.year, today.month
    for _ in range(4):
        import requests
        r = requests.get(f"https://mopsov.twse.com.tw/nas/t120/CBTRN{y}{m:02d}.htm", headers=UA, timeout=60)
        if r.status_code == 200 and len(r.content) > 5000:
            conv = parse_mops_conv(r.content)
            if len(conv) >= 50:
                return f"{y}-{m:02d}", conv
        m -= 1
        if m == 0:
            y, m = y - 1, 12
    raise RuntimeError("公開資訊觀測站轉換價月檔抓不到")


def _roc_date(s):
    s = str(s or "").strip()
    if len(s) == 7 and s.isdigit():
        return dt.date(int(s[:3]) + 1911, int(s[3:5]), int(s[5:7])).isoformat()
    return None


def fetch_stocks():
    """{股號: (日期iso, 收盤, 來源)}；上市證交所、上櫃櫃買。"""
    out = {}
    try:
        for x in _get("https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL").json():
            c = _f(x.get("ClosingPrice"))
            if c:
                out[x["Code"]] = (_roc_date(x.get("Date")), c, "證交所")
    except Exception as ex:  # noqa: BLE001
        print(f"  證交所個股收盤失敗：{ex}")
    try:
        for x in _get("https://www.tpex.org.tw/openapi/v1/tpex_mainboard_daily_close_quotes").json():
            c = _f(x.get("Close"))
            code = x.get("SecuritiesCompanyCode")
            if c and code and code not in out:
                out[code] = (_roc_date(x.get("Date")), c, "櫃買中心")
    except Exception as ex:  # noqa: BLE001
        print(f"  櫃買個股收盤失敗：{ex}")
    return out


def _ymd(s):
    try:
        return dt.datetime.strptime(str(s), "%Y%m%d").date().isoformat()
    except (ValueError, TypeError):
        return None


def build_rows(listed, cb_day, cb, conv, stocks):
    rows, cov = [], {"listed": len(listed), "cb_price": 0, "conv": 0, "stock_same_day": 0, "premium": 0}
    for x in listed:
        code, issuer = x["BondCode"], str(x.get("IssuerCode") or "")
        q, cv, st = cb.get(code), conv.get(code), stocks.get(issuer)
        price = (q["close"] or q["ref"]) if q else None
        traded = bool(q and q["close"])
        if price:
            cov["cb_price"] += 1
        if cv:
            cov["conv"] += 1
        stock = st[1] if st and st[0] == cb_day.isoformat() else None
        if stock:
            cov["stock_same_day"] += 1
        value = prem = moneyness = None
        if price and cv and stock:
            value = stock / cv["conv"] * 100
            prem = price / value * 100 - 100
            moneyness = (stock / cv["conv"] - 1) * 100
            cov["premium"] += 1
        rows.append({
            "code": code, "name": x.get("ShortName") or "", "issuer": issuer,
            "issuer_name": x.get("IssuerName") or "",
            "stock": round(stock, 2) if stock else None,
            "stock_src": st[2] if stock else None,
            "cb_price": round(price, 2) if price else None, "traded": traded,
            "vol": int(q["vol"]) if q else None,
            "conv": cv["conv"] if cv else None, "conv_reset": cv["reset"] if cv else None,
            "value": round(value, 2) if value else None,
            "prem": round(prem, 2) if prem is not None else None,
            "moneyness": round(moneyness, 1) if moneyness is not None else None,
            "put_d": _ymd(x.get("PutOptionDate")), "put_price": _f(x.get("PutOptionPrice")),
            "maturity": _ymd(x.get("MaturityDate")),
            "outstanding_yi": round((_f(x.get("OutstandingAmount")) or 0) / 1e8, 2) or None,
            "guaranteed": x.get("Guaranteed") == "1",
            "conv_start": _ymd(x.get("Conversion/ExchangePeriodStartDate")),
            "conv_end": _ymd(x.get("Conversion/ExchangePeriodEndDate")),
            "convertible": bool(_ymd(x.get("Conversion/ExchangePeriodStartDate"))
                                and _ymd(x.get("Conversion/ExchangePeriodStartDate")) <= cb_day.isoformat()
                                <= (_ymd(x.get("Conversion/ExchangePeriodEndDate")) or "9999-12-31")),
        })
    return rows, cov


def snapshot_of(rows):
    return {r["code"]: [r["prem"], r["vol"], r["cb_price"], r["stock"]] for r in rows if r["prem"] is not None}


def settle_events(hist):
    """hist: [{d, snap:{code:[prem,vol,cb,stock]}}] 依日期排序。回事件清單（含結算）。"""
    events, last = [], {}
    for i, day in enumerate(hist):
        for code, (prem, vol, cbp, stk) in day["snap"].items():
            kinds = []
            if prem is not None and prem <= LOW_PREM and vol:
                kinds.append("low_prem")
            prior = [hist[j]["snap"][code][1] for j in range(max(0, i - 20), i)
                     if code in hist[j]["snap"] and hist[j]["snap"][code][1] is not None]
            if vol and vol >= SURGE_MIN and len(prior) >= 5 and vol >= SURGE_MULT * max(statistics.median(prior), 1):
                kinds.append("vol_surge")
            for kind in kinds:
                if i - last.get((code, kind), -99) <= 20:
                    continue
                last[(code, kind)] = i
                ev = {"d": day["d"], "code": code, "kind": kind, "prem": prem, "vol": vol,
                      "cb0": cbp, "stock0": stk}
                for h in (5, 20):
                    j = i + h
                    fut = hist[j]["snap"].get(code) if j < len(hist) else None
                    ev[f"cb{h}"] = round((fut[2] / cbp - 1) * 100, 2) if fut and fut[2] and cbp else None
                    ev[f"stock{h}"] = round((fut[3] / stk - 1) * 100, 2) if fut and fut[3] and stk else None
                events.append(ev)
    return events


def live():
    listed = fetch_listed()
    cb_day, cb = fetch_cb_day()
    conv_period, conv = fetch_conv()
    stocks = fetch_stocks()
    rows, cov = build_rows(listed, cb_day, cb, conv, stocks)
    if cov["premium"] < cov["listed"] * 0.5:
        raise RuntimeError(f"溢價率覆蓋率太低 {cov}，保留舊檔不覆寫")
    cache = os.path.join(ROOT, "cache")
    os.makedirs(cache, exist_ok=True)
    fn = os.path.join(cache, "cb_premium_history.json")
    hist = json.load(open(fn, encoding="utf-8")) if os.path.exists(fn) else []
    # 同一資料日只保留第一次完整快照，不被同日重跑覆寫
    if not any(h["d"] == cb_day.isoformat() for h in hist):
        hist.append({"d": cb_day.isoformat(), "snap": snapshot_of(rows)})
        hist.sort(key=lambda h: h["d"])
        with open(fn, "w", encoding="utf-8") as f:
            json.dump(hist, f, ensure_ascii=False, separators=(",", ":"))
    events = settle_events(hist)
    names = {r["code"]: r["name"] for r in rows}
    for ev in events:
        ev["name"] = names.get(ev["code"], "")
    ranked = sorted([r for r in rows if r["prem"] is not None], key=lambda r: r["prem"])
    traded_ranked = [r for r in ranked if r["traded"] and r["convertible"]]
    out = {
        "d": cb_day.isoformat(), "conv_period": conv_period, "coverage": cov,
        "source": "櫃買中心發行清單與每日行情表＋公開資訊觀測站轉換價月檔＋證交所/櫃買個股收盤",
        "median_prem": round(statistics.median(r["prem"] for r in ranked), 2),
        "low_n": sum(1 for r in ranked if r["prem"] <= LOW_PREM),
        "neg_n": sum(1 for r in ranked if r["prem"] < 0),
        "in_money_n": sum(1 for r in ranked if (r["moneyness"] or -1) > 0),
        "lowest": traded_ranked[:15], "highest": traded_ranked[-15:][::-1],
        "rows": rows, "events": events[-60:], "hist_days": len(hist),
        "hist_from": hist[0]["d"] if hist else None,
    }
    with open(os.path.join(ROOT, "docs", "data", "cb_premium.json"), "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print(f"  CB逐檔溢價率 {out['d']} 覆蓋 {cov} 中位溢價 {out['median_prem']}% "
          f"低溢價 {out['low_n']} 檔 事件 {len(events)} 快照 {len(hist)} 天")
    return out


def selftest():
    listed = [{"BondCode": "11011", "IssuerCode": "1101", "ShortName": "台泥一永", "IssuerName": "台泥",
               "PutOptionDate": "20271210", "PutOptionPrice": "100", "MaturityDate": "20291210",
               "OutstandingAmount": "8000000000", "Guaranteed": "2"}]
    rows, cov = build_rows(listed, dt.date(2026, 12, 24),
                           {"11011": {"close": 103.95, "vol": 1, "ref": 103.95}},
                           {"11011": {"conv": 34.0, "reset": "115/07/07"}},
                           {"1101": ("2026-12-24", 24.4, "證交所")})
    r = rows[0]
    assert abs(r["value"] - 71.76) < 0.01 and abs(r["prem"] - 44.85) < 0.05, r
    assert r["moneyness"] < 0 and cov["premium"] == 1
    conv = parse_mops_conv("<tr><td>1101<br>台泥</td><td>11011<br>台泥一永</td>"
                           "<td align='right'>0</td><td align='right'>0</td>"
                           "<td align='right'>34.00</td><td align='center'>115/07/07</td>"
                           "<td align='right'>0</td></tr>".encode("big5"))
    assert conv["11011"]["conv"] == 34.0, conv
    hist = [{"d": f"2026-01-{i + 1:02d}", "snap": {"11011": [3.0, 10, 100 + i, 50 + i]}} for i in range(26)]
    ev = settle_events(hist)
    assert ev and ev[0]["kind"] == "low_prem" and ev[0]["cb5"] == 5.0, ev
    print("cb_premium selftest OK")


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "selftest":
        selftest()
    else:
        live()
