#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""盤中 OP 籌碼流（估算）：用群益即時報價快照自建的近似版。

靈感來自市面上「選擇權內外盤淨流」類指標的概念（BC/SC/BP/SP 分類），
但公式是本站自己寫的、與任何付費指標無關，也不宣稱相同。

估算方法（快照推估，不是逐筆成交）：
  每檔選擇權收到新快照時，用累計成交量增量 Δvol 當這段時間的成交口數，
  再用成交價相對當下買/賣價分類主動方向：
    成交價 >= 賣價(ask) → 主動買（外盤）；<= 買價(bid) → 主動賣（內盤）；
    落在買賣之間 → 用 tick rule（比前一成交價高=買、低=賣、相同=無法分類）。
  Call 主動買=BC、主動賣=SC；Put 主動買=BP、主動賣=SP。
  淨流同時累積兩種單位：口數、權利金金額（口數 × 成交價 × 50 元）。

誤差來源（頁面也會標明）：
  - 快照間隔內多筆成交被壓成一筆，方向只能用最後成交價代表；
  - 買賣價是快照當下值，可能已不是成交當下的掛單；
  - 後端中途啟動會漏掉啟動前的量（第一筆快照只當基準、不計入）；
  - 無法分類的量不硬分，另計 unknown 並顯示分類率。
"""
import datetime as dt
import json
import os
import threading

TW = dt.timezone(dt.timedelta(hours=8))
MULT = 50  # 台指選擇權每點 50 元


def classify(price, bid, ask, prev_price):
    """回傳 'buy'（主動買/外盤）、'sell'（主動賣/內盤）或 None（無法分類）。"""
    if price is None:
        return None
    if ask is not None and price >= ask:
        return "buy"
    if bid is not None and price <= bid:
        return "sell"
    if prev_price is not None:
        if price > prev_price:
            return "buy"
        if price < prev_price:
            return "sell"
    return None


class OpFlowTracker:
    """累積當日 BC/SC/BP/SP 與每分鐘序列。code_map: 商品代碼 -> 'c'/'p'。"""

    def __init__(self, code_map, persist_path=None):
        self.code_map = dict(code_map)
        self.persist_path = persist_path
        self._lock = threading.Lock()
        self._last_save = 0.0
        self._reset(dt.datetime.now(TW).date().isoformat())
        self._load()

    def _reset(self, day):
        self.day = day
        self.prev = {}  # code -> {vol, price}
        # premium = 權利金金額(元)，contracts = 口數
        self.tot = {k: {"premium": 0.0, "contracts": 0}
                    for k in ("BC", "SC", "BP", "SP", "unknown")}
        self.minutes = {}  # "HH:MM" -> {call, put, cp}（權利金淨流，分鐘增量）
        self.first_at = None
        self.last_at = None
        self.ticks = 0  # 有成交量增量的快照數

    # ---------- 持久化（當日，後端重啟可接續；跨日自動歸零） ----------
    def _load(self):
        if not self.persist_path or not os.path.exists(self.persist_path):
            return
        try:
            with open(self.persist_path, encoding="utf-8") as f:
                d = json.load(f)
            if d.get("day") != self.day:
                return
            self.tot = d["tot"]
            self.minutes = d.get("minutes", {})
            self.first_at = d.get("first_at")
            self.last_at = d.get("last_at")
            self.ticks = d.get("ticks", 0)
            # prev 不還原：重啟後第一筆快照只當基準，避免把停機期間的量誤判方向
        except Exception:  # noqa: BLE001
            pass

    def _save(self, now_ts):
        if not self.persist_path or now_ts - self._last_save < 5:
            return
        self._last_save = now_ts
        try:
            os.makedirs(os.path.dirname(self.persist_path), exist_ok=True)
            tmp = self.persist_path + ".tmp"
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump({"day": self.day, "tot": self.tot, "minutes": self.minutes,
                           "first_at": self.first_at, "last_at": self.last_at,
                           "ticks": self.ticks}, f, ensure_ascii=False)
            os.replace(tmp, self.persist_path)
        except OSError:
            pass

    # ---------- 主入口：QuoteStore 每收到一筆報價就呼叫 ----------
    def observe(self, code, q, now=None):
        side = self.code_map.get(code)
        if side not in ("c", "p"):
            return
        now = now or dt.datetime.now(TW)
        with self._lock:
            if now.date().isoformat() != self.day:
                self._reset(now.date().isoformat())
            vol, price = q.get("vol"), q.get("price")
            prev = self.prev.get(code)
            self.prev[code] = {"vol": vol, "price": price}
            if prev is None or vol is None or prev.get("vol") is None:
                return  # 第一筆只當基準
            delta = vol - prev["vol"]
            if delta <= 0:
                return  # 無成交，或成交量重置（換日/重連）不計
            direction = classify(price, q.get("bid"), q.get("ask"), prev.get("price"))
            if direction is None:
                key = "unknown"
            elif side == "c":
                key = "BC" if direction == "buy" else "SC"
            else:
                key = "BP" if direction == "buy" else "SP"
            premium = delta * (price or 0) * MULT
            self.tot[key]["contracts"] += delta
            self.tot[key]["premium"] += premium
            if key != "unknown":
                signed = premium if direction == "buy" else -premium
                m = self.minutes.setdefault(now.strftime("%H:%M"),
                                            {"call": 0.0, "put": 0.0, "cp": 0.0})
                m["call" if side == "c" else "put"] += signed
                # C-P 淨多空：買 Call/賣 Put 偏多、賣 Call/買 Put 偏空
                m["cp"] += signed if side == "c" else -signed
            self.ticks += 1
            self.first_at = self.first_at or now.isoformat(timespec="seconds")
            self.last_at = now.isoformat(timespec="seconds")
            self._save(now.timestamp())

    # ---------- 輸出 ----------
    def _rate(self, now, mins):
        """近 mins 分鐘的 C-P 權利金淨流速（元/分鐘）。"""
        total = 0.0
        for i in range(mins):
            t = (now - dt.timedelta(minutes=i)).strftime("%H:%M")
            total += self.minutes.get(t, {}).get("cp", 0.0)
        return total / mins

    def snapshot(self, now=None):
        now = now or dt.datetime.now(TW)
        with self._lock:
            t = self.tot
            call_net = t["BC"]["premium"] - t["SC"]["premium"]
            put_net = t["BP"]["premium"] - t["SP"]["premium"]
            cp_net = call_net - put_net
            classified = sum(t[k]["contracts"] for k in ("BC", "SC", "BP", "SP"))
            unknown = t["unknown"]["contracts"]
            series, cum = [], 0.0
            for hm in sorted(self.minutes):
                cum += self.minutes[hm]["cp"]
                series.append({"t": hm, "call": round(self.minutes[hm]["call"]),
                               "put": round(self.minutes[hm]["put"]),
                               "cp": round(self.minutes[hm]["cp"]), "cum": round(cum)})
            # 尾盤異常流：13:15 後，近 5 分鐘流速絕對值 > 當日每分鐘 |C-P| 中位數 3 倍
            tail = False
            if now.strftime("%H:%M") >= "13:15" and len(series) >= 20:
                vals = sorted(abs(x["cp"]) for x in series)
                median = vals[len(vals) // 2] or 1
                tail = abs(self._rate(now, 5)) > 3 * median
            return {
                "available": classified > 0,
                "day": self.day,
                "first_at": self.first_at, "last_at": self.last_at,
                "ticks": self.ticks,
                "totals": {k: {"premium": round(v["premium"]), "contracts": v["contracts"]}
                           for k, v in t.items()},
                "call_net": round(call_net), "put_net": round(put_net),
                "cp_net": round(cp_net),
                "call_net_contracts": t["BC"]["contracts"] - t["SC"]["contracts"],
                "put_net_contracts": t["BP"]["contracts"] - t["SP"]["contracts"],
                "classified_contracts": classified, "unknown_contracts": unknown,
                "classified_pct": round(classified / (classified + unknown) * 100, 1)
                if classified + unknown else None,
                "rate5": round(self._rate(now, 5)), "rate15": round(self._rate(now, 15)),
                "tail_alert": tail,
                "series": series,
                "note": "快照估算：成交量增量 × 內外盤分類，非逐筆成交；後端啟動前的量不計。",
            }
