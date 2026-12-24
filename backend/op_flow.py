#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""盤中 OP 籌碼流（估算）：富邦逐筆／群益快照自建的近似版，兩口徑並行。

靈感來自市面上「選擇權內外盤淨流」類指標的概念（BC/SC/BP/SP 分類），
但公式是本站自己寫的、與任何付費指標無關，也不宣稱相同。

估算方法（兩口徑並行對照，2026-12-24 起）：
  舊口徑（tick rule）：每檔收到新報價時用累計成交量增量 Δvol 當成交口數，
    成交價 >= 賣價(ask) → 主動買（外盤）；<= 買價(bid) → 主動賣（內盤）；
    落在買賣之間 → 用 tick rule（比前一成交價高=買、低=賣、相同=無法分類）。
  嚴格口徑（How 式 quote rule）：富邦訊息含 trades 陣列時逐筆用 size 分類，
    成交在賣價=外盤、買價=內盤、中間價=unknown 排除（計入分類率分母）；
    群益 fallback 無逐筆陣列時，用 Δvol 同嚴格規則分類。兩口徑同時累積、
    分開輸出（snapshot.strict），歷史不因換口徑斷裂；差距卡同時顯示兩者。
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
import re
import threading

TW = dt.timezone(dt.timedelta(hours=8))
MULT = 50  # 台指選擇權每點 50 元
TAIL_START, TAIL_END = 13 * 60, 13 * 60 + 45  # 尾盤段 13:00–13:45（含）


def _in_tail(now):
    m = now.hour * 60 + now.minute
    return TAIL_START <= m <= TAIL_END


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


def classify_strict(price, bid, ask):
    """嚴格 quote rule：成交在賣價=外盤、買價=內盤、中間價/缺報價=None（不硬分）。"""
    if price is None:
        return None
    if ask is not None and price >= ask:
        return "buy"
    if bid is not None and price <= bid:
        return "sell"
    return None


class OpFlowTracker:
    """累積當日 BC/SC/BP/SP 與每分鐘序列。code_map: 商品代碼 -> 'c'/'p'。"""

    def __init__(self, code_map, persist_path=None, history_path=None, demo=False,
                 archive_dir=None, under_code=None):
        self.code_map = dict(code_map)
        # 前測存檔（2026-12-23）：每日逐履約價外盤/內盤口數＋每分鐘 CALL/PUT 淨量與台指期價，
        # 供 backtests/opflow_cross.py 驗證「CALL、PUT 淨量兩線交叉」與整期累積淨量。
        self.archive_dir = archive_dir
        self.under_code = under_code
        self._last_archive = 0.0
        self.persist_path = persist_path
        self.history_path = history_path  # 每日尾盤訊號紀錄（JSON 陣列）
        self.demo = demo  # 示範模式：尾盤段以示範流量模擬，且不寫入正式紀錄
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
        self.tail = {k: {"premium": 0.0, "contracts": 0}
                     for k in ("BC", "SC", "BP", "SP", "unknown")}  # 13:00–13:45 尾盤段
        self.minutes = {}  # "HH:MM" -> {call, put, cp}（權利金淨流）＋cn/pn（CALL/PUT 外盤-內盤口數），分鐘增量
        self.under = {}  # "HH:MM" -> 台指期最後價（前測用）
        self.by_code = {}  # code -> {buy, sell, unknown, buy_premium, sell_premium}（籌碼表/牆偵測）
        self.first_at = None
        self.last_at = None
        self.ticks = 0  # 有成交量增量的快照數
        # 資料源切換紀錄（前測分段用）：[{"at": ISO 時間, "source": "群益 API 快照"/"富邦 Neo API 逐筆"}]
        self.sources = []
        # 嚴格口徑並行累積（2026-12-24）：結構同 tot/by_code/minutes，分鐘只記 cn/pn 口數
        self.strict_tot = {k: {"premium": 0.0, "contracts": 0}
                           for k in ("BC", "SC", "BP", "SP", "unknown")}
        self.strict_by_code = {}
        self.strict_minutes = {}  # "HH:MM" -> {cn, pn}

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
            self.by_code = d.get("by_code", {})
            if d.get("tail"):
                self.tail = d["tail"]
            self.minutes = d.get("minutes", {})
            self.under = d.get("under", {})
            self.first_at = d.get("first_at")
            self.last_at = d.get("last_at")
            self.ticks = d.get("ticks", 0)
            self.sources = d.get("sources", [])
            if d.get("strict_tot"):
                self.strict_tot = d["strict_tot"]
            self.strict_by_code = d.get("strict_by_code", {})
            self.strict_minutes = d.get("strict_minutes", {})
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
                json.dump({"day": self.day, "tot": self.tot, "tail": self.tail, "by_code": self.by_code,
                           "minutes": self.minutes, "under": self.under,
                           "first_at": self.first_at, "last_at": self.last_at,
                           "ticks": self.ticks, "sources": self.sources,
                           "strict_tot": self.strict_tot, "strict_by_code": self.strict_by_code,
                           "strict_minutes": self.strict_minutes}, f, ensure_ascii=False)
            os.replace(tmp, self.persist_path)
        except OSError:
            pass
        self._archive(now_ts)

    def _archive(self, now_ts, force=False):
        """前測存檔：data/opflow_days/YYYY-MM-DD.json（每 60 秒覆寫；demo 不寫）。"""
        if not self.archive_dir or self.demo or (not force and now_ts - self._last_archive < 60):
            return
        if not self.by_code:
            return
        self._last_archive = now_ts
        codes = {}
        for c, v in self.by_code.items():
            side, strike = self._meta(c)
            sv = self.strict_by_code.get(c, {})
            codes[c] = {"side": side, "k": strike, "buy": v.get("buy", 0), "sell": v.get("sell", 0),
                        "unknown": v.get("unknown", 0),
                        "strict_buy": sv.get("buy", 0), "strict_sell": sv.get("sell", 0),
                        "strict_unknown": sv.get("unknown", 0)}
        try:
            os.makedirs(self.archive_dir, exist_ok=True)
            fn = os.path.join(self.archive_dir, self.day + ".json")
            with open(fn + ".tmp", "w", encoding="utf-8") as f:
                json.dump({"day": self.day, "codes": codes, "minutes": self.minutes,
                           "strict_minutes": self.strict_minutes,
                           "under": self.under, "first_at": self.first_at,
                           "last_at": self.last_at, "sources": self.sources}, f, ensure_ascii=False)
            os.replace(fn + ".tmp", fn)
        except OSError:
            pass

    def set_source(self, source, now=None):
        """記錄資料源（換源才新增一筆）；前測 backtests/opflow_cross.py 依此分段統計。"""
        now = now or dt.datetime.now(TW)
        with self._lock:
            if now.date().isoformat() != self.day:
                return
            if self.sources and self.sources[-1].get("source") == source:
                return
            self.sources.append({"at": now.isoformat(timespec="seconds"), "source": source})

    # ---------- 主入口：QuoteStore 每收到一筆報價就呼叫 ----------
    def _meta(self, code):
        m = self.code_map.get(code)
        if isinstance(m, dict):
            return m.get("side"), m.get("strike")
        return m, None

    def observe(self, code, q, now=None):
        if self.under_code and code == self.under_code:
            if q.get("price"):
                now = now or dt.datetime.now(TW)
                with self._lock:
                    if now.date().isoformat() == self.day:
                        self.under[now.strftime("%H:%M")] = q["price"]
            return
        side, _strike = self._meta(code)
        if side not in ("c", "p"):
            return
        now = now or dt.datetime.now(TW)
        with self._lock:
            if now.date().isoformat() != self.day:
                self._finalize_history()  # 跨日前先把昨日尾盤訊號存檔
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
            bc = self.by_code.setdefault(code, {"buy": 0, "sell": 0, "unknown": 0,
                                                "buy_premium": 0.0, "sell_premium": 0.0})
            bc.setdefault("buy_premium", 0.0); bc.setdefault("sell_premium", 0.0)
            premium = delta * (price or 0) * MULT
            bc["buy" if direction == "buy" else "sell" if direction == "sell" else "unknown"] += delta
            if direction in ("buy", "sell"):
                bc[direction + "_premium"] += premium
            self.tot[key]["contracts"] += delta
            self.tot[key]["premium"] += premium
            if _in_tail(now) or self.demo:  # demo 以示範流量模擬尾盤段（頁面會標示）
                self.tail[key]["contracts"] += delta
                self.tail[key]["premium"] += premium
            if key != "unknown":
                signed = premium if direction == "buy" else -premium
                m = self.minutes.setdefault(now.strftime("%H:%M"),
                                            {"call": 0.0, "put": 0.0, "cp": 0.0})
                m["call" if side == "c" else "put"] += signed
                # C-P 淨多空：買 Call/賣 Put 偏多、賣 Call/買 Put 偏空
                m["cp"] += signed if side == "c" else -signed
                n = delta if direction == "buy" else -delta
                m["cn" if side == "c" else "pn"] = m.get("cn" if side == "c" else "pn", 0) + n
            self._observe_strict(code, side, q, delta, price, now)
            self.ticks += 1
            self.first_at = self.first_at or now.isoformat(timespec="seconds")
            self.last_at = now.isoformat(timespec="seconds")
            self._save(now.timestamp())

    def _observe_strict(self, code, side, q, delta, price, now):
        """嚴格口徑：有 trades 陣列逐筆用 size 分；沒有就用 Δvol 同規則分。
        中間價 unknown 排除在淨量外、但計入分類率。呼叫時已持有 lock。"""
        trades = q.get("trades")
        rows = []
        if isinstance(trades, list) and trades:
            for t in trades:
                if not isinstance(t, dict):
                    continue
                try:
                    size = int(float(t.get("size") or 0))
                except (TypeError, ValueError):
                    continue
                if size <= 0:
                    continue
                rows.append((t.get("price"), t.get("bid"), t.get("ask"), size))
        if not rows:
            rows = [(price, q.get("bid"), q.get("ask"), delta)]
        bc = self.strict_by_code.setdefault(code, {"buy": 0, "sell": 0, "unknown": 0,
                                                   "buy_premium": 0.0, "sell_premium": 0.0})
        for tp, tb, ta, size in rows:
            direction = classify_strict(tp, tb, ta)
            if direction is None:
                key = "unknown"
            elif side == "c":
                key = "BC" if direction == "buy" else "SC"
            else:
                key = "BP" if direction == "buy" else "SP"
            premium = size * (tp or 0) * MULT
            bc[direction if direction in ("buy", "sell") else "unknown"] += size
            if direction in ("buy", "sell"):
                bc[direction + "_premium"] += premium
                m = self.strict_minutes.setdefault(now.strftime("%H:%M"), {"cn": 0, "pn": 0})
                m["cn" if side == "c" else "pn"] += size if direction == "buy" else -size
            self.strict_tot[key]["contracts"] += size
            self.strict_tot[key]["premium"] += premium

    def _strict_snapshot(self):
        t = self.strict_tot
        classified = sum(t[k]["contracts"] for k in ("BC", "SC", "BP", "SP"))
        unknown = t["unknown"]["contracts"]
        ccum = pcum = 0
        series = []
        for hm in sorted(self.strict_minutes):
            ccum += self.strict_minutes[hm].get("cn", 0)
            pcum += self.strict_minutes[hm].get("pn", 0)
            series.append({"t": hm, "cn": self.strict_minutes[hm].get("cn", 0),
                           "pn": self.strict_minutes[hm].get("pn", 0), "cc": ccum, "pc": pcum})
        call_net = t["BC"]["contracts"] - t["SC"]["contracts"]
        put_net = t["BP"]["contracts"] - t["SP"]["contracts"]
        return {
            "available": classified + unknown > 0,
            "totals": {k: {"premium": round(v["premium"]), "contracts": v["contracts"]}
                       for k, v in t.items()},
            "call_net_contracts": call_net, "put_net_contracts": put_net,
            "gap_contracts": call_net - put_net,
            "classified_contracts": classified, "unknown_contracts": unknown,
            "classified_pct": round(classified / (classified + unknown) * 100, 1)
            if classified + unknown else None,
            "series": series,
            "note": "嚴格口徑：富邦逐筆成交在賣價=外盤、買價=內盤、中間價不列入（計分類率）；"
                    "群益 fallback 用量增量同規則。與舊 tick-rule 口徑並行對照中。",
        }

    # ---------- 輸出 ----------
    def _rate(self, now, mins):
        """近 mins 分鐘的 C-P 權利金淨流速（元/分鐘）。"""
        total = 0.0
        for i in range(mins):
            t = (now - dt.timedelta(minutes=i)).strftime("%H:%M")
            total += self.minutes.get(t, {}).get("cp", 0.0)
        return total / mins


    def _quadrant(self):
        """四象限：BC+SP偏多 / SC+BP偏空 / BC+BP買方主導波動放大 / SC+SP賣方主導區間。"""
        t = self.tot
        call_net = t["BC"]["premium"] - t["SC"]["premium"]
        put_net = t["BP"]["premium"] - t["SP"]["premium"]
        gross = sum(t[k]["premium"] for k in ("BC", "SC", "BP", "SP"))
        if not gross:
            return {"key": "none", "label": "尚無資料", "strength": 0,
                    "call_net": 0, "put_net": 0}
        if call_net > 0 and put_net < 0:
            key, label = "bull", "BC＋SP 同向偏多"
        elif call_net < 0 and put_net > 0:
            key, label = "bear", "SC＋BP 同向偏空"
        elif call_net > 0 and put_net > 0:
            key, label = "buyer", "BC＋BP 買方主導・波動放大"
        else:
            key, label = "seller", "SC＋SP 賣方主導・區間盤整"
        # 強度：兩邊淨流較弱一邊占總流量比例（兩邊都強才高），0-100
        strength = round(min(abs(call_net), abs(put_net)) / gross * 200)
        return {"key": key, "label": label, "strength": min(100, strength),
                "call_net": round(call_net), "put_net": round(put_net)}

    def _walls(self):
        """SC壓力牆/SP支撐牆：逐履約價賣方累積（權利金）前3名。"""
        agg = {"SC": {}, "SP": {}, "BC": {}, "BP": {}}
        for code, v in self.by_code.items():
            side, strike = self._meta(code)
            if strike is None:
                m = re.search(r"(\d{4,6})", code or "")
                strike = int(m.group(1)) if m else None
            if side not in ("c", "p") or strike is None:
                continue
            for kind, field in (("buy", "buy"), ("sell", "sell")):
                key = ("BC" if kind == "buy" else "SC") if side == "c" else \
                      ("BP" if kind == "buy" else "SP")
                a = agg[key].setdefault(strike, {"strike": strike, "contracts": 0, "premium": 0.0})
                a["contracts"] += v.get(field, 0)
                a["premium"] += v.get(field + "_premium", 0.0)
        out = {}
        for key, rows in agg.items():
            top = sorted((r for r in rows.values() if r["contracts"] > 0),
                         key=lambda r: -r["premium"])[:3]
            out[key] = [{"strike": r["strike"], "contracts": r["contracts"],
                         "premium": round(r["premium"])} for r in top]
        return out

    def _tail_summary(self, now):
        """尾盤段（13:00–13:45）彙總：淨流、全日占比、尖峰倍數、方向判讀。"""
        t, day = self.tail, self.tot
        call_net = t["BC"]["premium"] - t["SC"]["premium"]
        put_net = t["BP"]["premium"] - t["SP"]["premium"]
        cp_net = call_net - put_net
        classified = sum(t[k]["contracts"] for k in ("BC", "SC", "BP", "SP"))
        tail_gross = sum(t[k]["premium"] for k in ("BC", "SC", "BP", "SP"))
        day_gross = sum(day[k]["premium"] for k in ("BC", "SC", "BP", "SP"))
        share = round(tail_gross / day_gross * 100, 1) if day_gross else None
        # 尖峰倍數：尾盤每分鐘 |C-P| 流速 ÷ 全日每分鐘 |C-P| 中位數
        tail_mins = [v for hm, v in self.minutes.items() if "13:00" <= hm <= "13:45"]
        if self.demo and not tail_mins:
            tail_mins = list(self.minutes.values())
        vals = sorted(abs(v["cp"]) for v in self.minutes.values())
        median = vals[len(vals) // 2] if vals else 0
        per_min = abs(cp_net) / max(1, len(tail_mins)) if classified else 0
        spike = round(per_min / median, 2) if median else None
        abnormal = classified > 0 and spike is not None and spike >= 2
        direction = ("尚無尾盤資料" if not classified else
                     "尾盤偏多" if abnormal and cp_net > 0 else
                     "尾盤偏空" if abnormal and cp_net < 0 else "無異常")
        strength = ("—" if not classified else
                    "強" if spike is not None and spike >= 3 else
                    "中" if abnormal else "弱")
        return {
            "window": "13:00–13:45", "active": _in_tail(now),
            "demo_simulated": bool(self.demo),
            "totals": {k: {"premium": round(v["premium"]), "contracts": v["contracts"]}
                       for k, v in t.items()},
            "call_net": round(call_net), "put_net": round(put_net),
            "cp_net": round(cp_net),
            "call_net_contracts": t["BC"]["contracts"] - t["SC"]["contracts"],
            "put_net_contracts": t["BP"]["contracts"] - t["SP"]["contracts"],
            "classified_contracts": classified,
            "share_pct": share, "spike_x": spike,
            "direction": direction, "strength": strength, "abnormal": abnormal,
        }

    def _load_history(self):
        if not self.history_path or not os.path.exists(self.history_path):
            return []
        try:
            with open(self.history_path, encoding="utf-8") as f:
                d = json.load(f)
            return d if isinstance(d, list) else []
        except Exception:  # noqa: BLE001
            return []

    def _finalize_history(self, now=None):
        """把當日尾盤方向與強度存入紀錄（同日覆寫、保留最近 60 天）；demo 不寫。"""
        self._archive(dt.datetime.now().timestamp())  # 前測存檔：收盤後/跨日補寫（60 秒節流）
        if self.demo or not self.history_path:
            return
        s = self._tail_summary(now or dt.datetime.now(TW))
        if not s["classified_contracts"]:
            return
        q = self._quadrant(); w = self._walls()
        rec = {"date": self.day, "direction": s["direction"],
               "quadrant": q["key"], "quadrant_label": q["label"],
               "quadrant_strength": q["strength"],
               "sc_walls": w["SC"], "sp_walls": w["SP"],
               "strength": s["strength"], "cp_net": s["cp_net"],
               "call_net": s["call_net"], "put_net": s["put_net"],
               "share_pct": s["share_pct"], "spike_x": s["spike_x"],
               "contracts": s["classified_contracts"]}
        hist = [r for r in self._load_history() if r.get("date") != self.day]
        hist.append(rec)
        hist = sorted(hist, key=lambda r: r.get("date", ""))[-60:]
        try:
            os.makedirs(os.path.dirname(self.history_path), exist_ok=True)
            tmp = self.history_path + ".tmp"
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump(hist, f, ensure_ascii=False)
            os.replace(tmp, self.history_path)
        except OSError:
            pass

    def _prior_cum(self):
        """整期累積（近似）：存檔目錄裡今天以前各日 cn/pn 合計。
        存檔 2026-12-23 才開始、換約不自動切分，缺存檔回 None 不編造。"""
        if not self.archive_dir or not os.path.isdir(self.archive_dir):
            return None
        cc = pc = days = 0
        try:
            for fn in sorted(os.listdir(self.archive_dir)):
                if not fn.endswith(".json") or fn[:-5] >= self.day:
                    continue
                with open(os.path.join(self.archive_dir, fn), encoding="utf-8") as f:
                    mins = json.load(f).get("minutes", {})
                cc += sum(m.get("cn", 0) for m in mins.values())
                pc += sum(m.get("pn", 0) for m in mins.values())
                days += 1
        except (OSError, ValueError):
            return None
        return {"call": cc, "put": pc, "days": days} if days else None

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
            ccum = pcum = 0  # 本盤 CALL/PUT 淨量口數累積（差距翻轉/斜率卡用）
            for hm in sorted(self.minutes):
                cum += self.minutes[hm]["cp"]
                ccum += self.minutes[hm].get("cn", 0)
                pcum += self.minutes[hm].get("pn", 0)
                series.append({"t": hm, "call": round(self.minutes[hm]["call"]),
                               "put": round(self.minutes[hm]["put"]),
                               "cp": round(self.minutes[hm]["cp"]), "cum": round(cum),
                               "cn": self.minutes[hm].get("cn", 0),
                               "pn": self.minutes[hm].get("pn", 0),
                               "cc": ccum, "pc": pcum})
            # 尾盤異常流：13:15 後，近 5 分鐘流速絕對值 > 當日每分鐘 |C-P| 中位數 3 倍
            tail = False
            if now.strftime("%H:%M") >= "13:15" and len(series) >= 20:
                vals = sorted(abs(x["cp"]) for x in series)
                median = vals[len(vals) // 2] or 1
                tail = abs(self._rate(now, 5)) > 3 * median
            tail_sum = self._tail_summary(now)
            if now.hour * 60 + now.minute > TAIL_END:
                self._finalize_history(now)  # 尾盤結束後存當日訊號，供隔日驗證
            return {
                "available": classified > 0,
                "day": self.day,
                "first_at": self.first_at, "last_at": self.last_at,
                "ticks": self.ticks,
                "sources": list(self.sources),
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
                "tail": tail_sum,
                "tail_history": self._load_history()[-10:],
                "quadrant": self._quadrant(),
                "walls": self._walls(),
                "bcsp_history": [r for r in self._load_history() if r.get("quadrant")][-10:],
                "series": series,
                "prior_cum": self._prior_cum(),
                "by_code": {c: {**v, "net": v["buy"] - v["sell"],
                                "inout": round(v["buy"] / (v["buy"] + v["sell"]) * 100, 2)
                                if v["buy"] + v["sell"] else None}
                            for c, v in self.by_code.items()},
                "strict": self._strict_snapshot(),
                "note": "舊口徑 tick rule（中間價用前一成交價硬分）與嚴格口徑（strict，富邦逐筆、"
                        "中間價不列入）並行對照；後端啟動前的量不計。",
            }
