#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""盤中即時推播（Telegram）：壓力牆／支撐牆／GEX／SC-SP 賣方牆（2026-12-23 使用者要求）。

兩種訊息：
1. 即時看板：每個盤別一則，每分鐘原地更新，不響。
2. 變動提醒（會響）：台指靠近或穿過未平倉牆、Gamma 最大價位移動、淨 GEX 正負翻轉、
   SC/SP 最大賣方牆換價位、期交所公布新的未平倉。
未平倉一天只公布一次，盤中牆位不會變；盤中會變的是價格、GEX、SC/SP 牆。
回測：未平倉牆不比同距離普通價位更擋得住（backtests/oi_wall.py），GEX 集中價位也沒有更擋得住、下方還更容易跌破；
淨 GEX 為負時隔天振幅平均多約一成（backtests/gex.py）。都不進燈號。
設定：config.json 的 "wall_push": false 可關；沿用 telegram_bot_token / telegram_chat_id。
"""
import datetime as dt
import json
import math
import os

TW = dt.timezone(dt.timedelta(hours=8))
NEAR, BREAK, AWAY = 0.003, 0.001, 0.006
CONFIRM = 300        # GEX／SC-SP 牆要維持 5 分鐘才提醒，避免來回跳
COOLDOWN = 1800      # 同一件事 30 分鐘內不重複
MOVE = 0.004         # Gamma 價位移動小於 0.4% 不提醒（只更新看板）
CHAIN_URL = "https://raw.githubusercontent.com/Jasonassss/options-bias/main/docs/data/chain.json"


def levels(rows, base):
    """規則同 docs/js/oiwall.js：昨收±1500點、最大牆＋第一個達50%的價位、偏薄回 None。"""
    R = sorted((r for r in rows if abs(r["k"] - base) <= 1500), key=lambda r: -r["k"])
    oi = lambda r, s: (r.get(s) or {}).get("oi") or 0  # noqa: E731
    up, dn = [r for r in R if r["k"] >= base], [r for r in R if r["k"] <= base]
    if not up or not dn:
        return None
    wc, wp = max(up, key=lambda r: oi(r, "c")), max(dn, key=lambda r: oi(r, "p"))
    if sum(oi(r, "c") + oi(r, "p") for r in R) < 5000 or max(oi(wc, "c"), oi(wp, "p")) < 500:
        return None
    fc = [r for r in up if oi(r, "c") >= oi(wc, "c") * .5][-1]
    fp = [r for r in dn if oi(r, "p") >= oi(wp, "p") * .5][0]
    out = [{"k": wc["k"], "oi": oi(wc, "c"), "up": True, "name": "最大壓力牆"}]
    if fc["k"] != wc["k"]:
        out.append({"k": fc["k"], "oi": oi(fc, "c"), "up": True, "name": "第一壓力"})
    if fp["k"] != wp["k"]:
        out.append({"k": fp["k"], "oi": oi(fp, "p"), "up": False, "name": "第一支撐"})
    out.append({"k": wp["k"], "oi": oi(wp, "p"), "up": False, "name": "最大支撐牆"})
    return out


def gex(rows, F, expiry, now, live=None):
    """同 docs/js/calc.js gammaTable：價外那側反推 IV，買權正、賣權負（推估，實際持倉方向未公開）。
    live: {(k,'c'|'p'): 即時價}；沒有即時價的履約價用盤後結算價。"""
    end = dt.datetime.fromisoformat(expiry + "T13:30:00+08:00")
    T = max(.5 / 365, (end - now).total_seconds() / 86400 / 365)
    st = math.sqrt(T)
    N = lambda x: .5 * (1 + math.erf(x / math.sqrt(2)))  # noqa: E731

    def bs(K, v, cp):
        q = v * st
        a = (math.log(F / K) + v * v * T / 2) / q
        return F * N(a) - K * N(a - q) if cp == "c" else K * N(q - a) - F * N(-a)

    def iv(K, p, cp):
        if not p or p <= max(0, F - K if cp == "c" else K - F) + .05:
            return None
        lo, hi = .01, 3
        for _ in range(45):
            m = (lo + hi) / 2
            lo, hi = (lo, m) if bs(K, m, cp) > p else (m, hi)
        return (lo + hi) / 2
    R, I = sorted(rows, key=lambda r: r["k"]), {}
    for r in R:
        cp = "c" if r["k"] >= F else "p"
        px = (live or {}).get((r["k"], cp))
        I[r["k"]] = iv(r["k"], px if px else (r.get(cp) or {}).get("px"), cp)
    ok = [k for k, v in I.items() if v]
    if not ok:
        return None
    G = []
    for r in R:
        k = r["k"]
        v = I[k] or I[min(ok, key=lambda z: abs(z - k))]
        a = (math.log(F / k) + v * v * T / 2) / (v * st)
        g = math.exp(-a * a / 2) / math.sqrt(2 * math.pi) / (F * v * st) * 50 * F * F * .01
        G.append((k, ((r.get("c") or {}).get("oi") or 0) * g, ((r.get("p") or {}).get("oi") or 0) * g))
    up, dn = [x for x in G if x[0] >= F], [x for x in G if x[0] <= F]
    if not up or not dn or not any(x[1] or x[2] for x in G):
        return None
    return {"up": max(up, key=lambda x: x[1])[0], "dn": max(dn, key=lambda x: x[2])[0],
            "net": sum(x[1] - x[2] for x in G)}


def session_key(now):
    """日盤 D、夜盤 N（凌晨算前一天的夜盤）。"""
    if now.hour < 6:
        return (now - dt.timedelta(days=1)).strftime("%Y-%m-%d") + "N"
    return now.strftime("%Y-%m-%d") + ("N" if now.hour >= 15 else "D")


def fmt(v):
    return f"{v:,.0f}"


class WallPush:
    """step() 由後端每 5 秒呼叫；send(text, silent)->message_id、edit(id, text) 可注入測試。"""

    def __init__(self, send, edit, state_path=None):
        self.send, self.edit, self.path = send, edit, state_path
        self.s = {}
        if state_path and os.path.exists(state_path):
            try:
                with open(state_path, encoding="utf-8") as f:
                    self.s = json.load(f)
            except Exception:  # noqa: BLE001 壞檔重來
                self.s = {}

    def _save(self):
        if not self.path:
            return
        os.makedirs(os.path.dirname(self.path), exist_ok=True)
        tmp = self.path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(self.s, f, ensure_ascii=False)
        os.replace(tmp, self.path)

    def _alert(self, key, text, ts):
        fired = self.s.setdefault("fired", {})
        if ts - fired.get(key, -1e18) < COOLDOWN:
            return None
        self.send(text, False)       # 傳送失敗會丟例外：不記已送，下次再試
        fired[key] = ts
        return text

    def _held(self, name, value, ts):
        """value 連續維持 CONFIRM 秒才算數。"""
        h = self.s.setdefault("held", {})
        if name not in h or h[name][0] != value:
            h[name] = [value, ts]
        return ts - h[name][1] >= CONFIRM

    def step(self, base, spot, now, live=None, flow=None):
        """base=盤後 chain（未平倉）；spot=即時台指；live=即時權利金；flow=(SC第一,SP第一) 或 None。"""
        ts, sent = now.timestamp(), []
        if not base or not base.get("rows") or not spot:
            return sent
        exp = base["expiry_date"]
        if now >= dt.datetime.fromisoformat(exp + "T13:30:00+08:00"):
            return sent              # 已結算，等期交所公布新合約
        oid = f"{base['code']}@{base['data_date']}"
        first = self.s.get("oid") != oid
        if first:
            old = self.s.get("oid")
            card = self.s.get("card")
            self.s = {"oid": oid, "zone": {}, "fired": {}, "card": card,
                      "lv": levels(base["rows"], base["underlying"]["price"])}
        lv = self.s.get("lv")
        sess = session_key(now)
        if not lv:
            self._card(sess, f"台指 {fmt(spot)}\n新合約未平倉太少，牆還沒成形。", ts)
            self._save()
            return sent
        if first and old:
            t = f"🧱 未平倉更新（{base['data_date'][5:].replace('-', '/')} 盤後，{base.get('expiry', base['code'])}）\n" + self._walls(lv, spot)
            sent.append(self._alert("oi:" + oid, t, ts))
        # 1) 價格對牆
        for l in lv:
            past = (spot - l["k"]) * (1 if l["up"] else -1) / l["k"]
            k, old_z = str(l["k"]) + ("u" if l["up"] else "d"), None
            old_z = self.s["zone"].get(k)
            # 遲滯：進入靠近區後要離開 0.6% 才算離開；穿過後要退回 0.1% 才算跌回
            if past >= BREAK:
                z = "broke"
            elif old_z == "broke" and past > -BREAK:
                z = "broke"
            elif past >= -NEAR or (old_z in ("near", "back") and past >= -AWAY):
                z = "back" if old_z in ("broke", "back") else "near"
            else:
                z = "far"
            if z == old_z:
                continue
            side = "Call" if l["up"] else "Put"
            gap = fmt(abs(l["k"] - spot))
            text = {
                "near": f"🧱 台指 {fmt(spot)} 靠近{l['name']} {fmt(l['k'])}（差 {gap} 點，{side} 未平倉 {fmt(l['oi'])} 口）",
                "broke": f"🚨 台指 {fmt(spot)} {'站上' if l['up'] else '跌破'}{l['name']} {fmt(l['k'])}",
                "back": f"↩️ 台指 {fmt(spot)} {'又跌回' if l['up'] else '又站回'}{l['name']} {fmt(l['k'])} {'下方' if l['up'] else '上方'}",
            }.get(z)
            # 後端剛啟動時已經穿過的不補響
            if text and not (old_z is None and z == "broke"):
                sent.append(self._alert(f"z:{k}:{z}", text, ts))
            self.s["zone"][k] = z
        # 2) GEX（每分鐘重算）
        if ts - self.s.get("gex_at", 0) >= 60 or first:
            g = gex(base["rows"], spot, exp, now, live)
            self.s["gex_at"], self.s["gex"] = ts, g
            if g:
                ref = self.s.setdefault("gref", {"up": g["up"], "dn": g["dn"], "pos": g["net"] >= 0})
                for name, lab in (("up", "上方"), ("dn", "下方")):
                    if self._held("g" + name, g[name], ts) and abs(g[name] - ref[name]) / spot >= MOVE:
                        sent.append(self._alert(f"g:{name}:{g[name]}",
                                    f"⚡ GEX {lab}集中價位 {fmt(ref[name])} → {fmt(g[name])}（台指 {fmt(spot)}）", ts))
                        ref[name] = g[name]
                pos = g["net"] >= 0
                if self._held("gpos", pos, ts) and pos != ref["pos"]:
                    sent.append(self._alert(f"g:pos:{pos}", "⚡ 淨 GEX 翻" + ("正，波動傾向收斂" if pos else "負，波動傾向放大、漲跌容易加速")
                                            + f"（台指 {fmt(spot)}）", ts))
                    ref["pos"] = pos
        # 3) 當日 SC／SP 最大賣方牆
        if flow:
            ref = self.s.setdefault("fref", {})
            if ref.get("day") != sess:
                ref.clear()
                ref["day"] = sess
            for side, lab, k in (("SC", "壓力", flow[0]), ("SP", "支撐", flow[1])):
                if k and self._held("f" + side + sess, k, ts):
                    if side in ref and ref[side] != k:
                        sent.append(self._alert(f"f:{side}:{k}", f"🧭 盤中 {side} {lab}牆 {fmt(ref[side])} → {fmt(k)}（賣方成交最集中，快照估算）", ts))
                    ref[side] = k
        # 4) 看板
        g, body = self.s.get("gex"), f"台指 {fmt(spot)}　{now:%H:%M} 更新\n" + self._walls(lv, spot)
        if g:
            body += f"\nGEX：上方 {fmt(g['up'])}｜下方 {fmt(g['dn'])}，淨值{'正，波動傾向收斂' if g['net'] >= 0 else '負，波動傾向放大'}"
        if flow and any(flow):
            body += "\n盤中賣方牆：SC " + (fmt(flow[0]) if flow[0] else "–") + "｜SP " + (fmt(flow[1]) if flow[1] else "–")
        body += f"\n未平倉 {base['data_date'][5:].replace('-', '/')} 盤後，{base.get('expiry', base['code'])}。位置參考，不是買賣訊號。"
        self._card(sess, body, ts)
        self._save()
        return [x for x in sent if x]

    @staticmethod
    def _walls(lv, spot):
        a, b = lv[0], lv[-1]
        p = lambda k: f"{(k / spot - 1) * 100:+.1f}%"  # noqa: E731
        t = f"壓力 {fmt(a['k'])}（{p(a['k'])}）｜支撐 {fmt(b['k'])}（{p(b['k'])}）"
        mid = "｜".join(f"{l['name']} {fmt(l['k'])}（{p(l['k'])}）" for l in lv[1:-1])
        return t + ("\n" + mid if mid else "")

    def _card(self, sess, text, ts):
        c = self.s.get("card") or {}
        if c.get("sess") == sess and ts - c.get("at", 0) < 60:
            return
        text = f"📍 即時看板（{'夜盤' if sess[-1] == 'N' else '日盤'}，每分鐘更新）\n" + text
        if c.get("sess") != sess or not c.get("id"):
            self.s["card"] = {"sess": sess, "id": self.send(text, True), "at": ts}
            return
        c["at"] = ts
        try:
            self.edit(c["id"], text)
        except Exception as e:  # noqa: BLE001
            if "not modified" not in str(e) and "not found" in str(e):
                c["id"] = None       # 使用者刪掉看板：下一分鐘重發


def telegram_io(config_path):
    """每次讀 config，手機之後才綁定也能用；沒設定回 None。"""
    import urllib.error
    from telegram_control import TelegramAPI

    def conf():
        with open(config_path, encoding="utf-8") as f:
            c = json.load(f)
        return (c.get("telegram_bot_token") or "").strip(), str(c.get("telegram_chat_id") or "")

    def call(method, payload):
        token, chat = conf()
        if not token or not chat:
            raise RuntimeError("telegram 尚未設定或綁定")
        try:
            return TelegramAPI(token).call(method, {"chat_id": chat, **payload}, timeout=10)
        except urllib.error.HTTPError as e:      # 取出 Telegram 的說明，不把含 token 的網址寫進紀錄
            raise RuntimeError(f"Telegram {method} {e.code} {e.read()[:150].decode(errors='ignore')}") from None
    try:
        token, chat = conf()
    except Exception:  # noqa: BLE001
        return None
    if not token or not chat:
        return None
    return (lambda t, silent: (call("sendMessage", {"text": t, "disable_notification": bool(silent)}) or {}).get("message_id"),
            lambda i, t: call("editMessageText", {"message_id": i, "text": t}))
