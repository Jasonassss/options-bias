#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
台指期 K 棒資料（給網站 ② K 線頁用）

1. 長天期日 K：docs/data/kline_d.json
   期交所「期貨每日交易行情」，每天取成交量最大的月合約（日盤），從 2019 年起，夠算 240 日線、週 K、月 K。
2. 5 分 K（日盤＋夜盤）：docs/data/kline_5m.json
   期交所「期貨每筆成交資料」（每天一個 zip，網站只留最近 30 個交易日），
   把台指期近月合約的每筆成交合成 5 分 K，存在 cache/m5/ 慢慢累積；網頁再合成 15／30／60 分。

用法：python build_kbars.py --out docs/data
"""
import argparse
import csv
import datetime as dt
import io
import json
import os
import re
import sys
import time
import zipfile

import build_market as bm

TW = dt.timezone(dt.timedelta(hours=8))
TICK_URL = "https://www.taifex.com.tw/file/taifex/Dailydownload/DailydownloadCSV/Daily_{:%Y_%m_%d}.zip"


def write_if_changed(fn, obj):
    os.makedirs(os.path.dirname(fn), exist_ok=True)
    s = json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
    if os.path.exists(fn) and open(fn, encoding="utf-8").read() == s:
        print(f"  {fn} 沒變")
        return
    with open(fn, "w", encoding="utf-8") as f:
        f.write(s)
    print(f"  寫入 {fn}（{len(s) // 1024} KB）")


# ---------------- 長天期日 K ----------------
def daily(cache, today, since):
    q = lambda s, e: {"queryStartDate": f"{s:%Y/%m/%d}", "queryEndDate": f"{e:%Y/%m/%d}"}
    texts = bm.monthly("fut_TX", "/cht/3/futDataDown",
                       lambda s, e: {"down_type": "1", "commodity_id": "TX", "commodity_id2": "", **q(s, e)},
                       since, today, cache, today, must="契約")
    K = bm.kline(texts)
    return {"d": [b["d"] for b in K], "o": [b["o"] for b in K], "h": [b["h"] for b in K],
            "l": [b["l"] for b in K], "c": [b["c"] for b in K], "v": [b["v"] for b in K]}


# ---------------- 5 分 K ----------------
def get_zip(day):
    import requests
    for attempt in range(3):
        try:
            r = requests.get(TICK_URL.format(day), headers=bm.UA, timeout=180)
            if r.status_code == 404:
                return None
            r.raise_for_status()
            if not r.content.startswith(b"PK"):
                return None  # 沒有這天（假日）時期交所回 HTML
            return r.content
        except Exception as ex:  # noqa: BLE001
            print(f"  {day} 第 {attempt + 1} 次失敗：{ex}")
            time.sleep(10 * (attempt + 1))
    return False


def hhmmss(x):
    s = re.sub(r"\D", "", x)
    if len(s) > 6:          # 有些年份帶毫秒，例如 084500123
        s = s.zfill(9)[:6]
    return s.zfill(6)


def ticks_to_5m(raw, debug=False):
    """回傳 [[epoch分鐘, o, h, l, c, v, 夜盤?], ...]（台灣時間），只取台指期 TX 當天成交量最大的月合約。"""
    zf = zipfile.ZipFile(io.BytesIO(raw))
    name = next(n for n in zf.namelist() if n.lower().endswith((".csv", ".txt")))
    text = zf.read(name).decode("big5", errors="ignore")
    rd = csv.reader(io.StringIO(text))
    H = [h.strip() for h in next(rd)]
    col = lambda *ks: next(i for i, h in enumerate(H) if all(k in h for k in ks))
    iD, iP, iM, iT, iPx, iQ = col("成交日期"), col("商品代號"), col("到期月份"), col("成交時間"), col("成交價格"), col("成交數量")
    vol, rows = {}, []
    shown = 0
    for r in rd:
        if len(r) <= iQ or r[iP].strip() != "TX":
            continue
        m = r[iM].strip()
        if not re.fullmatch(r"\d{6}", m):
            continue  # 跳過價差單、週契約
        if debug and shown < 3:
            print("   範例：", [x.strip() for x in r])
            shown += 1
        try:
            px, q = float(r[iPx]), float(r[iQ])
        except ValueError:
            continue
        rows.append((r[iD].strip(), hhmmss(r[iT]), m, px, q))
        vol[m] = vol.get(m, 0) + q
    if not rows:
        return []
    mo = max(vol, key=vol.get)
    bars = {}
    for d, t, m, px, q in rows:
        if m != mo:
            continue
        ts = dt.datetime(int(d[:4]), int(d[4:6]), int(d[6:8]), int(t[:2]), int(t[2:4]), tzinfo=TW)
        hm = ts.hour * 100 + ts.minute
        night = not (845 <= hm <= 1345)
        # 收盤那一分鐘（13:45、05:00）的成交併進最後一根
        if hm in (1345, 500):
            ts -= dt.timedelta(minutes=1)
        k = int(ts.timestamp() // 60) // 5 * 5
        b = bars.get(k)
        if b is None:
            bars[k] = [k, px, px, px, px, q / 2, 1 if night else 0]   # 成交數量是買賣雙邊合計，除以 2
        else:
            b[2] = max(b[2], px); b[3] = min(b[3], px); b[4] = px; b[5] += q / 2
    out = [bars[k] for k in sorted(bars)]
    for b in out:
        b[1:5] = [int(x) if float(x).is_integer() else x for x in b[1:5]]
        b[5] = int(round(b[5]))
    return out


def intraday(cache, today, keep_days):
    d5 = os.path.join(cache, "m5")
    os.makedirs(d5, exist_ok=True)
    # 快取只有夜盤段（週末預抓下一交易日檔，裡面只有週五夜盤）視為未完成，
    # 之後要重抓並合併，否則下一交易日的日盤段會被擋掉。
    have = {}
    for f in os.listdir(d5):
        if f.endswith(".json"):
            try:
                cached = json.load(open(os.path.join(d5, f), encoding="utf-8"))
            except Exception:  # noqa: BLE001
                cached = []
            have[f[:8]] = cached
    complete = {k for k, bars in have.items() if any(b[6] == 0 for b in bars)}
    debug = True
    days = [today - dt.timedelta(days=i) for i in range(45, -1, -1)]
    if today.weekday() >= 4:
        # 週五夜盤的每筆成交在「下一交易日」的檔案裡，週末先預抓，
        # 這樣週六就能看到週五夜盤，不用等週一。
        nxt = today + dt.timedelta(days=1)
        while nxt.weekday() >= 5:
            nxt += dt.timedelta(days=1)
        days.append(nxt)
    for day in days:   # 期交所只留最近 30 個交易日
        if day.weekday() >= 5 or f"{day:%Y%m%d}" in complete:
            continue
        if day == today and dt.datetime.now(TW).hour < 5:
            continue  # 今日檔含昨夜夜盤，05:00夜盤收盤後即可抓；只有夜盤段非complete，日盤段之後重抓合併
        raw = get_zip(day)
        if not raw:
            continue
        bars = ticks_to_5m(raw, debug)
        debug = False
        if bars:
            merged = {b[0]: b for b in have.get(f"{day:%Y%m%d}", [])}
            merged.update({b[0]: b for b in bars})
            bars = [merged[k] for k in sorted(merged)]
            with open(os.path.join(d5, f"{day:%Y%m%d}.json"), "w", encoding="utf-8") as f:
                json.dump(bars, f, separators=(",", ":"))
            print(f"  {day} 5 分 K {len(bars)} 根")
        time.sleep(2)
    files = sorted(f for f in os.listdir(d5) if f.endswith(".json"))[-keep_days:]
    allb = {}
    for fn in files:
        for b in json.load(open(os.path.join(d5, fn), encoding="utf-8")):
            allb[b[0]] = b
    return [allb[k] for k in sorted(allb)]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache", default="cache")
    ap.add_argument("--out", default="docs/data")
    ap.add_argument("--since", default="2019-01-01")
    ap.add_argument("--keep", type=int, default=60, help="5 分 K 保留幾個交易日")
    a = ap.parse_args()
    today = dt.datetime.now(TW).date()
    print("長天期日 K")
    D = daily(a.cache, today, dt.date.fromisoformat(a.since))
    if D["d"]:
        write_if_changed(os.path.join(a.out, "kline_d.json"), D)
    print("5 分 K（期貨每筆成交）")
    try:
        M = intraday(a.cache, today, a.keep)
        if M:
            write_if_changed(os.path.join(a.out, "kline_5m.json"), {"tz": "+08:00", "bars": M})
    except Exception as ex:  # noqa: BLE001
        print(f"  5 分 K 失敗，沿用上次：{ex}", file=sys.stderr)
    # 個股族群與外圍指標跟著同一個排程更新（GitHub App 無 workflow 權限，先掛在這裡）
    import subprocess
    for script in ("build_stocks.py", "build_global.py", "build_multik.py"):
        print(script)
        try:
            subprocess.run([sys.executable, script, "--out", a.out], check=False, timeout=600)
        except Exception as ex:  # noqa: BLE001
            print(f"  {script} 失敗，沿用上次：{ex}", file=sys.stderr)


if __name__ == "__main__":
    main()
