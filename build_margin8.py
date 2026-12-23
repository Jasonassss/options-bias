#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
融資增減＋八大行庫每日資料（給總覽 margin8 卡用）：docs/data/margin8.json

2026-12-23 新增：舊版 margin8.json 靠外部排程手寫，updated 寫了新日期、
history 卻沒有新列，總覽停在舊日、與其他頁不一致。本腳本進 repo 管線，
融資與八大同源同日更新；任一邊抓不到就保留該邊舊值並在前端分開標日期，
updated 只寫 history 裡真的有的最新日期，不假裝更新。

來源（公開資料，抓不到保留舊值、不編造）：
  上市融資  證交所 MI_MARGN selectType=ALL（信用交易統計＋逐股融資餘額）
  上櫃融資  櫃買中心 OpenAPI 融資餘額（張）× 當日收盤價換算金額
  八大行庫  CubeLV 八大行庫日報（八家公股券商上市+上櫃含ETF，19:40出刊；
            與玩股網口徑不同、不混用）

用法：python build_margin8.py --out docs/data
"""
import argparse
import datetime as dt
import html as html_mod
import json
import os
import re
import time

UA = {"User-Agent": "Mozilla/5.0"}
TW = dt.timezone(dt.timedelta(hours=8))
CUBELV_URL = ("https://cubelv.com/share/d7812e6a4dccb15e288a8995/"
              "%E5%85%AB%E5%A4%A7%E8%A1%8C%E5%BA%AB%E6%97%A5%E5%A0%B1")
BANKS = [("臺銀", "1040"), ("土銀", "1030"), ("合庫", "1020"), ("第一", "5380"),
         ("華南", "9300"), ("彰銀", "1230"), ("兆豐", "7000"), ("台企銀", "1110")]


def num(x):
    try:
        return float(str(x).replace(",", "").replace("+", "").replace("−", "-").strip())
    except (ValueError, AttributeError):
        return None


def get(url, tries=3, **kw):
    import requests
    last = None
    for i in range(tries):
        try:
            r = requests.get(url, headers=UA, timeout=60, **kw)
            r.raise_for_status()
            return r
        except Exception as ex:  # noqa: BLE001
            last = ex
            print(f"  {url.split('/')[-1][:40]} 第{i + 1}次失敗：{ex}")
            time.sleep(4 * (i + 1))
    raise last


def roc_to_iso(s):
    s = str(s).strip()
    if len(s) == 7 and s.isdigit():
        return f"{int(s[:3]) + 1911}-{s[3:5]}-{s[5:]}"
    return s


def fetch_twse_margin(date):
    """上市融資：餘額/增減（億、張）＋逐股增減排行。date=YYYY-MM-DD。"""
    r = get("https://www.twse.com.tw/rwd/zh/marginTrading/MI_MARGN",
            params={"date": date.replace("-", ""), "selectType": "ALL", "response": "json"})
    j = r.json()
    if j.get("stat") != "OK":
        return None
    summary, stocks = None, []
    for tbl in j.get("tables", []):
        fields = tbl.get("fields", [])
        if fields[:1] == ["項目"]:
            d = {row[0]: row for row in tbl.get("data", []) if row}
            amt = next((v for k, v in d.items() if k.startswith("融資金額")), None)
            lots = next((v for k, v in d.items() if k.startswith("融資(")), None)
            if amt and lots:
                bal, prev = num(amt[5]) / 1e5, num(amt[4]) / 1e5
                summary = {"balance_yi": round(bal, 2), "change_yi": round(bal - prev, 2),
                           "lots": int(num(lots[5])), "lots_change": int(num(lots[5]) - num(lots[4]))}
        elif fields[:2] == ["代號", "名稱"]:  # 融資融券彙總逐股表（前半融資張數）
            # 逐股表：找 前日餘額/今日餘額 欄（融資張數）
            try:
                ci = fields.index("代號"); ni = fields.index("名稱")
                pi = next(i for i, f in enumerate(fields) if "前日" in f)
                ti = next(i for i, f in enumerate(fields) if "今日" in f)
            except (ValueError, StopIteration):
                continue
            for row in tbl.get("data", []):
                if len(row) <= max(ci, ni, pi, ti):
                    continue
                chg = (num(row[ti]) or 0) - (num(row[pi]) or 0)
                if chg:
                    stocks.append([str(row[ci]).strip(), str(row[ni]).strip(), int(chg)])
    if not summary:
        return None
    stocks.sort(key=lambda x: -x[2])
    inc = [s + (["ETF"] if s[0].startswith("00") else []) for s in stocks[:5]]
    dec = [s + (["ETF"] if s[0].startswith("00") else []) for s in stocks[-5:]][::-1]
    return summary, inc, dec


def fetch_tpex_amount():
    """上櫃融資金額（借款金額，非張數×收盤的市值）：CubeLV 融資維持率日報最新一期，
    其來源為櫃買中心信用交易統計，與既有 history 同口徑。回 (date, balance_yi, change_yi)。"""
    try:
        text = get("https://cubelv.com/share/61ca4256b7882220fb585bde/"
                   "%E8%9E%8D%E8%B3%87%E7%B6%AD%E6%8C%81%E7%8E%87%E6%97%A5%E5%A0%B1", tries=2).text
    except Exception as ex:  # noqa: BLE001
        print(f"  CubeLV 融資日報抓取失敗：{ex}")
        return None
    plain = re.sub(r"\s+", " ", html_mod.unescape(re.sub(r"<[^>]+>", " ", text)))
    dm = re.search(r"資料日期\s*(\d{4})/(\d{2})/(\d{2})", plain)
    am = re.search(r"上櫃.{0,200}?融資金額(?:餘額)?\s*([\d,]+\.?\d*)\s*億元?\s*([+\-−]?[\d.]+)", plain)
    if not (dm and am):
        print("  CubeLV 融資日報解析不到上櫃融資金額")
        return None
    return (f"{dm.group(1)}-{dm.group(2)}-{dm.group(3)}",
            num(am.group(1)), num(am.group(2)))


def fetch_tpex_margin():
    """上櫃融資：張數/增減排行用櫃買 OpenAPI（只給最新日），金額用 fetch_tpex_amount。
    兩邊日期不一致就不更新上櫃（保留舊列、前端標日期），不拿市值冒充借款金額。"""
    mb = get("https://www.tpex.org.tw/openapi/v1/tpex_mainboard_margin_balance").json()
    date, lots, prev_lots, rows = None, 0, 0, []
    for r in mb:
        code = str(r.get("SecuritiesCompanyCode", "")).strip()
        bal, pbal = num(r.get("MarginPurchaseBalance")), num(r.get("MarginPurchaseBalancePreviousDay"))
        if bal is None:
            continue
        date = roc_to_iso(r.get("Date", ""))
        lots += int(bal); prev_lots += int(pbal or 0)
        chg = int(bal - (pbal or 0))
        if chg:
            rows.append([code, str(r.get("CompanyName", "")).strip(), chg])
    if not date or not lots:
        return None
    amt = fetch_tpex_amount()
    if not amt or amt[0] != date:
        print(f"  上櫃金額日期 {amt[0] if amt else None} 與張數日期 {date} 不一致，保留舊上櫃列")
        return None
    rows.sort(key=lambda x: -x[2])
    inc = [s + (["ETF"] if s[0].startswith("00") else []) for s in rows[:3]]
    dec = [s + (["ETF"] if s[0].startswith("00") else []) for s in rows[-3:]][::-1]
    summary = {"balance_yi": round(amt[1], 2), "change_yi": round(amt[2], 2),
               "lots": lots, "lots_change": lots - prev_lots}
    return date, summary, inc, dec


def fetch_eight_banks():
    """CubeLV 八大行庫日報最新一期。解析失敗回 None（保留舊值）。"""
    try:
        text = get(CUBELV_URL, tries=2).text
    except Exception as ex:  # noqa: BLE001
        print(f"  CubeLV 抓取失敗：{ex}")
        return None
    plain = html_mod.unescape(re.sub(r"<[^>]+>", " ", text))
    plain = re.sub(r"\s+", " ", plain)
    m = re.search(r"八大行庫日報\s*(\d{4})/(\d{2})/(\d{2})", plain)
    tot = re.search(r"合計買賣超\s*([+\-−]?[\d.]+)\s*億元\s*買進\s*([\d.]+).*?賣出\s*([\d.]+)", plain)
    twse = re.search(r"上市\s*([+\-−]?[\d.]+)\s*億元", plain)
    tpex = re.search(r"上櫃\s*([+\-−]?[\d.]+)\s*億元", plain)
    if not (m and tot):
        print("  CubeLV 解析不到日期/合計，保留舊值")
        return None
    date = f"{m.group(1)}-{m.group(2)}-{m.group(3)}"
    by_bank = {}
    for name, code in BANKS:
        bm = re.search(rf"{name}(?:\s*{code})?\s+[\d.]+\s+[\d.]+\s+([+\-−]?[\d.]+)", plain)
        if bm:
            by_bank[f"{name}{code}"] = num(bm.group(1))
    def _top(kind):
        m = re.search(rf"{kind}金額最多的是([^，]+)，{kind}\s*(?:([\d.]+)\s*億)?\s*([\d,]*)\s*萬元", plain)
        if not m:
            return []
        yi = (num(m.group(2)) or 0) + (num(m.group(3)) or 0) / 10000
        return [f"{m.group(1)} {'+' if kind == '買超' else '-'}{yi:.2f}億"]
    top_buy, top_sell = _top("買超"), _top("賣超")
    total = num(tot.group(1))
    if len(by_bank) == 8 and abs(sum(by_bank.values()) - total) > 1.0:
        print(f"  CubeLV 各行庫合計 {sum(by_bank.values()):.1f} 與總計 {total} 差太多，保留舊值")
        return None
    return date, {
        "total_yi": total,
        "twse_yi": num(twse.group(1)) if twse else None,
        "tpex_yi": num(tpex.group(1)) if tpex else None,
        "buy_yi": num(tot.group(2)), "sell_yi": num(tot.group(3)),
        "by_bank_yi": by_bank,
        "top_buy": top_buy, "top_sell": top_sell,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="docs/data")
    a = ap.parse_args()
    fn = os.path.join(a.out, "margin8.json")
    obj = json.load(open(fn, encoding="utf-8")) if os.path.exists(fn) else {"history": {}}
    hist = obj.setdefault("history", {})
    today = dt.datetime.now(TW).date()
    touched = set()

    # 上市融資：往回找最近有資料的交易日（最多 7 天）
    twse_date = None
    for i in range(7):
        d = (today - dt.timedelta(days=i)).isoformat()
        try:
            got = fetch_twse_margin(d)
        except Exception as ex:  # noqa: BLE001
            print(f"  上市融資 {d} 失敗：{ex}")
            got = None
        if got:
            summary, inc, dec = got
            row = hist.setdefault(d, {})
            row["margin_twse"] = summary
            row["margin_twse_top_inc"], row["margin_twse_top_dec"] = inc, dec
            twse_date = d; touched.add(d)
            print(f"  上市融資 {d} 餘額 {summary['balance_yi']}億 增減 {summary['change_yi']:+.2f}億")
            break
        time.sleep(1)

    try:
        got = fetch_tpex_margin()
    except Exception as ex:  # noqa: BLE001
        print(f"  上櫃融資失敗：{ex}")
        got = None
    if got:
        d, summary, inc, dec = got
        row = hist.setdefault(d, {})
        row["margin_tpex"] = summary
        row["margin_tpex_top_inc"], row["margin_tpex_top_dec"] = inc, dec; touched.add(d)
        print(f"  上櫃融資 {d} 餘額 {summary['balance_yi']}億 增減 {summary['change_yi']:+.2f}億")

    banks = fetch_eight_banks()
    if banks:
        d, data = banks
        row = hist.setdefault(d, {})
        row["eight_banks"] = data
        row["eight_banks_total_yi"] = data["total_yi"]
        print(f"  八大行庫 {d} 合計 {data['total_yi']:+.1f}億（{len(data['by_bank_yi'])}家）")

    for d in touched:  # 只重算本次更新日，舊日合計不動（避免四捨五入漂移）
        row = hist[d]
        tw, tp = row.get("margin_twse"), row.get("margin_tpex")
        if tw and tp:
            row["margin_total_change_yi"] = round(tw["change_yi"] + tp["change_yi"], 2)
    obj["history"] = dict(sorted(hist.items())[-120:])
    # updated 只寫真的有的最新日期（融資或八大任一），不假裝今天已更新
    obj["updated"] = max(obj["history"]) if obj["history"] else None
    obj["說明"] = (
                   "融資增減＋八大行庫每日歷史累積（build_margin8.py 管線更新）。"
                   "融資:證交所MI_MARGN(上市,ALL含ETF)+櫃買OpenAPI張數+CubeLV融資維持率日報上櫃融資金額(櫃買信用交易統計口徑)。"
                   "八大行庫:CubeLV八大行庫日報口徑(八家券商上市+上櫃含ETF,興櫃不列);"
                   "與玩股網口徑不同不混用。單位:億元/張。")
    s = json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
    old = open(fn, encoding="utf-8").read() if os.path.exists(fn) else ""
    if old == s:
        print(f"  {fn} 沒變（updated {obj['updated']}）")
        return
    os.makedirs(a.out, exist_ok=True)
    with open(fn, "w", encoding="utf-8") as f:
        f.write(s)
    print(f"  寫入 {fn}（updated {obj['updated']}，上市融資日 {twse_date}）")


if __name__ == "__main__":
    main()
