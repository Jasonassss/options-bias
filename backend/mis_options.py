#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""期交所 MIS 公開報價補選擇權（2026-12-23 使用者要求 T字全部履約價即時）。

群益只有第 1 頁（100 檔）有即時報價，離價平遠的履約價收不到。這裡每 5 秒向期交所
MIS（mis.taifex.com.tw getQuoteList）抓一次整串台指選擇權（一次請求拿全部履約價，
含成交價、最佳買賣、總量、成交時間），只補「群益沒有、或 90 秒沒更新」的代碼，
標 src=mis（約 5 秒延遲），不算群益報價時間、不餵 OP 籌碼流。
被擋（HTTP 429/403）或失敗就退避（30 秒起、最多 5 分鐘），不狂打。只讀公開報價。
"""
import datetime as dt
import json
import threading
import time
import urllib.error
import urllib.request

from capital_adapter import OPT_CODE_RE, TW, in_domestic_session, quote_age_sec

URL = "https://mis.taifex.com.tw/futures/api/getQuoteList"
EVERY = 5          # 秒；一次請求就是全部履約價
STALE = 90         # 群益報價超過這秒數沒更新才用期交所補
MAX_BACKOFF = 300


def _num(v):
    try:
        x = float(v)
    except (TypeError, ValueError):
        return None
    return x if x > 0 else None


def parse(rows, prefix_ok):
    """MIS QuoteList → {代碼: quote}。代碼去掉 -O/-F 尾碼後與群益相同（如 TX440000X6）。"""
    out = {}
    for x in rows or []:
        sym = str(x.get("SymbolID") or "").split("-")[0]
        if not sym or not prefix_ok(sym):
            continue
        t = str(x.get("CTime") or "")
        out[sym] = {"price": _num(x.get("CLastPrice")),
                    "bid": _num(x.get("CBestBidPrice") or x.get("CBidPrice1")),
                    "ask": _num(x.get("CBestAskPrice") or x.get("CAskPrice1")),
                    "ref": _num(x.get("CRefPrice")),
                    "vol": int(float(x.get("CTotalVolume") or 0)) or None,
                    "trade_time": f"{t[:2]}:{t[2:4]}:{t[4:6]}" if len(t) >= 6 and t.strip("0") else None,
                    "src": "mis"}
    return out


class MisOptionFiller:
    def __init__(self, store, chain_fn, codes_fn):
        self.store, self.chain_fn, self.codes_fn = store, chain_fn, codes_fn
        self.status = {"state": "尚未抓取", "filled": 0, "at": None, "error": ""}

    def fetch(self, expire, night):
        body = {"MarketType": "1" if night else "0", "SymbolType": "O", "KindID": "1", "CID": "TXO",
                "ExpireMonth": expire, "RowSize": "全部", "PageNo": "", "SortColumn": "", "AscDesc": "A"}
        req = urllib.request.Request(URL, data=json.dumps(body).encode(),
                                     headers={"Content-Type": "application/json", "User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=10) as r:
            d = json.loads(r.read())
        return (d.get("RtData") or {}).get("QuoteList") or []

    def once(self):
        chain = self.chain_fn() or {}
        expire = str(chain.get("code") or "")
        if not expire:
            return 0
        wanted = {c for c in self.codes_fn() if OPT_CODE_RE.match(c)}
        now = dt.datetime.now(TW)
        night = now.hour >= 15 or now.hour < 6
        quotes = parse(self.fetch(expire, night), lambda s: s in wanted)
        n = 0
        for code, q in quotes.items():
            if q["price"] is None and q["bid"] is None and q["ask"] is None:
                continue
            old = self.store.get(code) or {}
            age = quote_age_sec(old.get("updated"))
            if old and old.get("src") != "mis" and age is not None and age <= STALE:
                continue  # 群益有在跳就用群益
            # 期交所每次回的都是當下報價：沒變也重寫，updated＝最後一次確認的時間
            self.store.put(code, q, primary=False)
            n += 1
        return n

    def run(self):
        wait = EVERY
        while True:
            time.sleep(wait)
            if not in_domestic_session():
                self.status["state"] = "非交易時段，暫停"
                wait = 30
                continue
            try:
                n = self.once()
                self.status.update(state="運作中", filled=n, error="",
                                   at=dt.datetime.now(TW).isoformat(timespec="seconds"))
                wait = EVERY
            except urllib.error.HTTPError as e:
                wait = min(MAX_BACKOFF, max(30, wait * 2))
                self.status.update(state=f"期交所回 {e.code}，{wait} 秒後再試", error=str(e.code))
            except Exception as e:  # noqa: BLE001
                wait = min(MAX_BACKOFF, max(15, wait * 2))
                self.status.update(state=f"抓取失敗，{wait} 秒後再試", error=str(e)[:160])
            self.store.set_status(mis_options=dict(self.status))

    def start(self):
        threading.Thread(target=self.run, name="mis-options", daemon=True).start()
        return self
