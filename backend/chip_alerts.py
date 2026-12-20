#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""籌碼提醒後端監控：頁面沒開也跳 Windows 系統通知＋聲音。

邏輯與前端 tquote.js chipAlerts 相同（翻向/異常放大/主力轉移/內外盤極端），
同條件 30 分鐘不重複。紀錄存 data/chip_alert_log.jsonl 供 ⑦準確度/08:35 驗證。
限制：電腦關機或後端沒開就不會響；手機推播做不到（後端在本機、無對外通道）。
"""
import datetime as dt
import json
import os
import subprocess
import sys
import threading
import time

TW = dt.timezone(dt.timedelta(hours=8))
DEDUP_SEC = 30 * 60


def _fmt(v):
    return f"{v:+,.0f}"


class ChipAlertMonitor:
    def __init__(self, log_path=None, enabled=True, notify=None, dedup_sec=DEDUP_SEC):
        self.log_path = log_path
        self.enabled = enabled
        self.notify = notify or windows_notify
        self.dedup_sec = dedup_sec
        self.prev = None
        self.fired = {}  # key -> ts
        self.last = []

    def _fire(self, key, typ, text, px, cp, now):
        if now - self.fired.get(key, -1e18) < self.dedup_sec:
            return False
        self.fired[key] = now
        rec = {"t": dt.datetime.fromtimestamp(now, TW).isoformat(timespec="seconds"),
               "type": typ, "text": text, "px": px, "cp": round(cp), "source": "backend"}
        self.last = (self.last + [rec])[-50:]
        if self.log_path:
            try:
                os.makedirs(os.path.dirname(self.log_path), exist_ok=True)
                with open(self.log_path, "a", encoding="utf-8") as f:
                    f.write(json.dumps(rec, ensure_ascii=False) + "\n")
            except OSError:
                pass
        try:
            self.notify("options-bias 籌碼提醒", text)
        except Exception:  # noqa: BLE001 通知失敗不影響監控
            pass
        print(f"[籌碼提醒] {text}", flush=True)
        return True

    def evaluate(self, chain, now=None):
        """chain: backend.chain() 輸出。回傳本次觸發清單。"""
        now = time.time() if now is None else now
        rows_all = chain.get("rows") or []
        atm = chain.get("atm")
        rows = [r for r in rows_all if atm is None or abs(r["k"] - atm) <= 1500]
        nets = [r[s].get("net") for r in rows for s in ("c", "p")]
        if not any(v is not None for v in nets):
            return []
        tot_c = sum(r["c"].get("net") or 0 for r in rows)
        tot_p = sum(r["p"].get("net") or 0 for r in rows)
        cp = tot_c - tot_p
        main = None
        for r in rows:
            for sd in ("c", "p"):
                v = r[sd].get("net")
                if v is not None and (main is None or abs(v) > abs(main["net"])):
                    main = {"k": r["k"], "sd": sd, "net": v}
        prev, self.prev = self.prev, {"cp": cp, "main_k": main and main["k"],
                                      "main_sd": main and main["sd"]}
        if not self.enabled or prev is None:
            return []
        px = (chain.get("underlying") or {}).get("price")
        out = []

        def fire(key, typ, text):
            if self._fire(key, typ, text, px, cp, now):
                out.append({"type": typ, "text": text})

        if abs(prev["cp"]) > 200 and abs(cp) > 200 and (prev["cp"] > 0) != (cp > 0):
            fire(f"flip{1 if cp > 0 else -1}", "flip",
                 f"籌碼翻向：C−P淨流由{'偏多' if prev['cp'] > 0 else '偏空'}翻成"
                 f"{'偏多' if cp > 0 else '偏空'}（{_fmt(cp)}），資金方向剛反轉，先別追原方向")
        if abs(cp) > 500 and abs(cp) > abs(prev["cp"]) * 2:
            fire(f"surge{1 if cp > 0 else -1}", "surge",
                 f"籌碼淨流異常放大：C−P淨流衝到 {_fmt(cp)}，"
                 f"{'買權買盤突然湧入，短線偏多力道增強' if cp > 0 else '賣權買盤突然湧入，避險/看跌力道增強'}")
        if (main and prev["main_k"] and (main["k"] != prev["main_k"] or main["sd"] != prev["main_sd"])
                and abs(main["net"]) > 300):
            fire(f"main{main['k']}{main['sd']}", "main",
                 f"主力履約價轉移：資金最集中在 {main['k']:,} "
                 f"{'買權（賭漲）' if main['sd'] == 'c' else '賣權（賭跌）'}，淨流 {_fmt(main['net'])}")
        for r in rows:
            for sd in ("c", "p"):
                o = r[sd]
                inout, vol = o.get("inout"), o.get("vol") or 0
                if inout is not None and vol >= 1000 and (inout > 80 or inout < 20):
                    fire(f"inout{r['k']}{sd}{'hi' if inout > 80 else 'lo'}", "inout",
                         f"{r['k']:,} {'買權' if sd == 'c' else '賣權'}內外盤比 {inout:.0f}（量 {vol:,}）："
                         f"{'幾乎都在主動買，有人急著進場' if inout > 80 else '幾乎都在主動賣，有人急著出場'}")
        return out

    def test_notify(self):
        self.notify("options-bias 籌碼提醒",
                    "測試通知：後端提醒正常，頁面沒開也會跳這個通知＋聲音。")
        return True


def windows_notify(title, text):
    """Windows toast（WinRT，免安裝套件）＋提示音；非 Windows 只印出。"""
    if sys.platform != "win32":
        print(f"[通知] {title}: {text}", flush=True)
        return
    try:
        import winsound
        threading.Thread(target=lambda: [winsound.Beep(f, 180) for f in (880, 1320)],
                         daemon=True).start()
    except Exception:  # noqa: BLE001
        pass
    ps = (
        "[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, "
        "ContentType = WindowsRuntime] | Out-Null; "
        "$xml = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent("
        "[Windows.UI.Notifications.ToastTemplateType]::ToastText02); "
        "$texts = $xml.GetElementsByTagName('text'); "
        f"$texts.Item(0).AppendChild($xml.CreateTextNode({json.dumps(title, ensure_ascii=False)})) | Out-Null; "
        f"$texts.Item(1).AppendChild($xml.CreateTextNode({json.dumps(text, ensure_ascii=False)})) | Out-Null; "
        "$toast = [Windows.UI.Notifications.ToastNotification]::new($xml); "
        "[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier("
        "'options-bias').Show($toast)"
    )
    subprocess.Popen(["powershell", "-NoProfile", "-WindowStyle", "Hidden", "-Command", ps],
                     creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
