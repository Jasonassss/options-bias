#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""台股休市日（證交所公開假日表），給後端判斷「現在該不該有國內報價」。

2027-01-01 真機：元旦休市，後端只看星期幾以為有開盤，每 98 秒重連群益一次，
群益元件每次重連留下約 0.1GB 不釋放，23 小時累積約 78GB。

- 背景每 12 小時抓一次，存 data/holidays.json；抓不到就用上次存的，都沒有就當平日（照舊只看星期幾）。
- 表一次只有一年，新舊合併保留，跨年不會漏。
"""
import datetime as dt
import json
import os
import ssl
import threading
import time
import urllib.request

URL = "https://openapi.twse.com.tw/v1/holidaySchedule/holidaySchedule"
PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "holidays.json")
_closed = set()
_started = False


def parse(rows):
    """證交所假日表 → 休市日集合。表裡也有「開始交易日」「最後交易日」，那幾天有開盤，要排除。"""
    out = set()
    for r in rows or []:
        name, desc, d = str(r.get("Name") or ""), str(r.get("Description") or ""), str(r.get("Date") or "")
        if name.endswith("交易日") or not any(k in name + desc for k in ("放假", "補假", "無交易")):
            continue
        try:
            out.add(dt.date(int(d[:-4]) + 1911, int(d[-4:-2]), int(d[-2:])).isoformat())
        except ValueError:
            continue
    return out


def session_date(now):
    """這個時刻屬於哪一天開的盤：凌晨 05:10 前是前一天的夜盤。"""
    return (now - dt.timedelta(days=1) if now.hour * 60 + now.minute <= 5 * 60 + 10 else now).date()


def is_closed(now):
    """now（台北時間）所屬的盤是不是休市。12/31 夜盤跨到 1/1 凌晨照常交易，1/1 白天到 1/2 凌晨休市。"""
    return session_date(now).isoformat() in _closed


def _fetch():
    req = urllib.request.Request(URL, headers={"User-Agent": "Mozilla/5.0"})
    ctx = ssl.create_default_context()  # 只關掉 Python 3.13+ 的嚴格格式檢查，憑證鏈與網域照樣驗證
    ctx.verify_flags &= ~getattr(ssl, "VERIFY_X509_STRICT", 0)
    with urllib.request.urlopen(req, timeout=20, context=ctx) as r:
        return json.loads(r.read().decode("utf-8"))


def load(path=PATH):
    try:
        with open(path, encoding="utf-8") as f:
            _closed.update(json.load(f))
    except (OSError, ValueError, TypeError):
        pass


def refresh(path=PATH, fetch=_fetch):
    """抓最新假日表併入並存檔；失敗回 False，保留原有資料。"""
    try:
        days = parse(fetch())
        if not days:
            return False
        _closed.update(days)
        tmp = path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(sorted(_closed), f)
        os.replace(tmp, path)
        return True
    except Exception as e:  # noqa: BLE001
        print(f"[休市日] 假日表更新失敗：{type(e).__name__}", flush=True)
        return False


def start():
    global _started
    if _started:
        return
    _started = True
    load()

    def loop():
        while True:
            time.sleep(12 * 3600 if refresh() else 600)
    threading.Thread(target=loop, daemon=True, name="market-calendar").start()
