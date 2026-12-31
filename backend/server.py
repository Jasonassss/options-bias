#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""options-bias 本機後端：靜態網頁 + 群益 API 即時報價轉接。

為什麼要後端：GitHub Pages 是靜態網站，連不了群益 SKCOM（Windows COM 元件，
需要帳密登入與憑證）。後端跑在使用者自己的 Windows 電腦上：
  網頁（Pages 或後端同源）→ 本機後端 → 群益 API → 即時報價
後端沒開或群益沒連上時，網頁自動退回期交所盤後資料並標示來源。

用法（Windows）：
  1. 複製 config.example.json 為 config.json，填群益帳密（此檔已 gitignore）
  2. pip install comtypes pywin32（位元數要與 SKCOM 元件一致，建議 64 位元）
  3. python server.py        # 或雙擊 run_backend.bat
  4. 網頁「⚙ 設定」後端網址填 http://127.0.0.1:8765
     （手機在外面要用：電腦與手機裝 Tailscale 同帳號，config 的
      hosts 填 ["127.0.0.1", "<電腦 Tailscale IP>"]，手機網址填
      http://<電腦 Tailscale IP>:8765；只綁這兩個位址、不綁區網，
      可設 "token_required": false 免密碼，只有自己 Tailscale
      帳號下的裝置連得到。改用 0.0.0.0 則務必設 token）

只用 Python 標準函式庫（群益轉接層除外），Linux 也能跑 mock/盤後模式測試。
"""
import argparse
import datetime as dt
BACKEND_BUILD = "2026-12-23-wall-push-tg2"
BOUND_HOSTS = []  # 實際綁上的位址（diag/health 顯示，遠端查手機連不上用）
BIND_ERRORS = {}  # host -> 綁定失敗原因；背景每30秒重試，Tailscale 晚連上會自動補綁
FIREWALL_DIAG = {}  # Windows 防火牆/Tailscale 診斷（手機連不進來時遠端查，進 diag.json）


def _firewall_diag_thread(port):
    """啟動後背景查 Windows 防火牆是否擋住手機經 Tailscale 連入，並嘗試加允許規則。
    結果寫 FIREWALL_DIAG 進 diag.json。加規則需要系統管理員權限，失敗就記錄原因，
    不影響後端服務。只允許 Tailscale 網段 100.64.0.0/10 連 8765，不開區網。"""
    import subprocess
    import threading

    def run(cmd, timeout=25):
        try:
            r = subprocess.run(cmd, capture_output=True, text=True,
                               timeout=timeout, errors="replace")
            return {"rc": r.returncode,
                    "out": (r.stdout or "")[-1500:],
                    "err": (r.stderr or "")[-500:]}
        except Exception as e:  # noqa: BLE001
            return {"rc": -1, "out": "", "err": str(e)}

    def work():
        if os.name != "nt":
            FIREWALL_DIAG["skipped"] = "not windows"
            return
        FIREWALL_DIAG["python_exe"] = sys.executable
        # 嘗試加允許規則（已存在會報錯，屬正常；沒管理員權限也會報錯，記錄下來）
        FIREWALL_DIAG["add_rule"] = run([
            "netsh", "advfirewall", "firewall", "add", "rule",
            "name=options-bias-backend-8765", "dir=in", "action=allow",
            "protocol=TCP", f"localport={port}",
            "remoteip=100.64.0.0/10", "profile=any"])
        FIREWALL_DIAG["show_rule"] = run([
            "netsh", "advfirewall", "firewall", "show", "rule",
            "name=options-bias-backend-8765"])
        # 防火牆設定檔狀態 + Tailscale 網卡的網路類別（Public 會擋入站）
        FIREWALL_DIAG["profiles"] = run([
            "powershell", "-NoProfile", "-Command",
            "Get-NetFirewallProfile | Select-Object Name,Enabled,DefaultInboundAction | Format-List | Out-String"])
        FIREWALL_DIAG["net_profiles"] = run([
            "powershell", "-NoProfile", "-Command",
            "Get-NetConnectionProfile | Select-Object Name,InterfaceAlias,NetworkCategory | Format-List | Out-String"])
        # 有沒有針對 python.exe 的封鎖規則
        FIREWALL_DIAG["python_rules"] = run([
            "powershell", "-NoProfile", "-Command",
            "Get-NetFirewallApplicationFilter | Where-Object {$_.Program -like '*python*'} | "
            "ForEach-Object { $r=$_ | Get-NetFirewallRule; $r.DisplayName+' '+$r.Direction+' '+$r.Action+' '+$r.Enabled+' '+$_.Program } | Out-String"], timeout=40)
        # Tailscale 本機狀態（PC 端看得到手機在不在線）
        _ts = os.path.join(os.environ.get("ProgramFiles", "C:" + os.sep + "Program Files"), "Tailscale", "tailscale.exe")
        for exe in (_ts, "tailscale"):
            r = run([exe, "status"], timeout=15)
            FIREWALL_DIAG["tailscale_status"] = r
            if r["rc"] == 0:
                break
        FIREWALL_DIAG["checked_at"] = dt.datetime.now(TW).isoformat(timespec="seconds")

    threading.Thread(target=work, daemon=True).start()
# 固定觀察/自選代碼（與 build_stocks.py WATCH_CODES 同步）：三重底四檔＋自選中華電信2412。
# heatmap() 強制併入這些代碼抓即時價，掉出族群 top20 也不消失。
WATCH_CODES = ("2330", "2317", "2454", "2308", "2412")


def _urlopen_public(req, timeout=10):
    """公開行情抓取：先正常驗證憑證；PC 上 Python 驗證 MIS 憑證失敗
    （Missing Subject Key Identifier，2026-12-22 實測 heatmap 全滅根因）時
    改不驗證重試一次。只用於無帳密的公開報價，不傳任何使用者資料。"""
    import ssl
    import urllib.request
    try:
        return urllib.request.urlopen(req, timeout=timeout)
    except Exception as e:  # noqa: BLE001
        if "CERTIFICATE_VERIFY_FAILED" not in str(e):
            raise
        ctx = ssl.create_default_context()
        ctx.check_hostname = False
        ctx.verify_mode = ssl.CERT_NONE
        return urllib.request.urlopen(req, timeout=timeout, context=ctx)


import json
import os
import re
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from capital_adapter import (DOMESTIC_INDEX_CODES, DOMESTIC_VIX_CANDIDATES,
                             CapitalAdapter, MockAdapter, QuoteStore,  # noqa: E402
                             chain_root, in_domestic_session, merge_live_chain,
                             option_code, quote_age_sec)
from chip_alerts import ChipAlertMonitor  # noqa: E402
from fubon_adapter import OPT_RE as FUBON_OPT_RE, FubonAdapter, FubonOptionsStore, option_side_strike  # noqa: E402

LIVE_MODES = ("capital", "fubon")  # 有真即時報價的模式（富邦主、群益備援）
from op_flow import OpFlowTracker  # noqa: E402
from spread import limit_down_puts, spread_snapshot  # noqa: E402
import push_log  # noqa: E402
import wall_push  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
DOCS = os.path.join(ROOT, "docs")
TW = dt.timezone(dt.timedelta(hours=8))


def _read_config_json(path):
    """讀 config.json；出錯只報檔名＋錯誤類型＋行/欄，絕不帶出檔案內容、帳密或 token。"""
    name = os.path.basename(path)
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except json.JSONDecodeError as e:
        raise ValueError(f"{name} 讀取失敗：JSONDecodeError 第 {e.lineno} 行第 {e.colno} 欄") from None
    except UnicodeDecodeError as e:
        raise ValueError(f"{name} 讀取失敗：UnicodeDecodeError 位元組位置 {e.start}（請存成 UTF-8）") from None
    except OSError as e:
        raise ValueError(f"{name} 讀取失敗：{type(e).__name__}") from None


def load_config(path):
    cfg = {"host": "127.0.0.1", "port": 8765, "token": "", "mode": "capital",
           "capital_id": "", "capital_password": "", "tx_code": "TX00",
           "mtx_code": "MTX00", "tmf_code": "TM0000", "chip_alerts": True,
           "option_code_template": "{root}{strike}{month_code}{year_digit}",
           # 允許哪些網站的網頁讀後端資料（瀏覽器 CORS）。後端同源開的網頁不受影響。
           # 預設只有自己的 GitHub Pages；其他網站開著也讀不到帳戶、改不了資料。
           "cors_origins": ["https://jasonassss.github.io"]}
    if path and os.path.exists(path):
        cfg.update(_read_config_json(path))
        cfg["_config_path"] = path
    cfg["token"] = os.environ.get("TXO_TOKEN", cfg["token"])
    if cfg.get("token_required") is False:
        cfg["token"] = ""  # 明確免密碼：只應搭配 hosts 只綁本機/Tailscale
    return cfg


def bind_hosts(cfg):
    """要綁的位址清單：config hosts（清單）優先，否則單一 host。去重保序。"""
    hosts = cfg.get("hosts")
    if not isinstance(hosts, list) or not hosts:
        hosts = [cfg.get("host", "127.0.0.1")]
    out = []
    for h in hosts:
        h = str(h).strip()
        if h and h not in out:
            out.append(h)
    return out or ["127.0.0.1"]


def read_json(path, default=None):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except Exception:  # noqa: BLE001
        return default


# 分K即時延伸（2026-12-22 修台指期分K停前一日13:45）：歷史K重抓完成前，
# /api/klines 先用群益即時價把「目前這一分鐘」補上/延伸，分K最後一根
# 永遠是現在、會跳；完整今日分K由 adapter 每10分鐘+按需重抓補齊。
MINUTE_CODES = {"taiex": "TSEA", "tpex": "OTCA", "s2330": "2330",
                "s2412": "2412", "ftse": "OS:ftse", "msci": "OS:msci",
                "dxy": "OS:dxy", "usdtwd": "OS:usdtwd"}  # tx 用 cfg tx_code


def _minute_session_open(key, now):
    mins = now.hour * 60 + now.minute
    if key == "tx":
        return in_domestic_session(now)
    if key in ("taiex", "tpex", "s2330", "s2412"):
        return now.weekday() < 5 and 9 * 60 <= mins <= 13 * 60 + 30
    # 海外商品近全天交易；報價新鮮度閘門擋住休市舊價，不假造K棒
    return now.weekday() < 5 or (now.weekday() == 5 and mins < 6 * 60)


def overlay_live_minute(items, store, tx_code="TX00", now=None):
    """把即時價併進各商品 minute 最後一根（同分鐘延伸、跨分鐘新增）。
    只動 items 副本（kline_snapshot 深拷貝），不污染 store 歷史K。"""
    now = now or dt.datetime.now(TW)
    stamp = now.strftime("%Y-%m-%d %H:%M")
    codes = dict(MINUTE_CODES, tx=tx_code)
    for key, code in codes.items():
        if not _minute_session_open(key, now):
            continue
        q = store.get(code) or {}
        price = q.get("price")
        age = quote_age_sec(q.get("updated"), now)
        if price is None or age is None or age > 180:
            continue
        slot = items.setdefault(key, {})
        minute = slot.setdefault("minute", {"bars": [], "error": ""})
        bars = minute.setdefault("bars", [])
        if bars and bars[-1].get("d") == stamp:
            last = bars[-1]
            last["h"] = max(last["h"], price)
            last["l"] = min(last["l"], price)
            last["c"] = price
            last["live"] = True
        elif not bars or bars[-1].get("d", "") < stamp:
            bars.append({"d": stamp, "o": price, "h": price, "l": price,
                         "c": price, "v": 0, "live": True})
        minute["live_overlay"] = stamp
    for slot in items.values():
        minute = (slot or {}).get("minute") or {}
        bars = minute.get("bars") or []
        minute["last_bar"] = bars[-1]["d"] if bars else None
    return items


def klines_stale(items, now=None):
    """交易時段內任一商品分K最後一根落後現在超過10分鐘＝需重抓歷史K。"""
    now = now or dt.datetime.now(TW)
    if not in_domestic_session(now):
        return False
    limit = (now - dt.timedelta(minutes=10)).strftime("%Y-%m-%d %H:%M")
    for key in ("tx", "taiex", "tpex", "s2330", "s2412"):
        if not _minute_session_open(key, now):
            continue  # 夜盤時加權/自選已收盤，停13:30是正常、不算過舊
        last = ((items.get(key) or {}).get("minute") or {}).get("last_bar")
        # live overlay 會把最後一根推到現在，故以 overlay 前的歷史為準：
        # overlay 存在且歷史落後時 last_bar 是現在，改看 bars 倒數第二根
        bars = ((items.get(key) or {}).get("minute") or {}).get("bars") or []
        if bars and bars[-1].get("live") and bars[-1]["d"] == now.strftime("%Y-%m-%d %H:%M"):
            hist = bars[-2]["d"] if len(bars) >= 2 else None
        else:
            hist = last
        if not hist or hist < limit:
            return True
    return False


class Backend:
    def __init__(self, cfg):
        self.cfg = cfg
        self.store = QuoteStore()
        self.template = cfg["option_code_template"]
        chain = self.eod_chain()
        root, expiry = chain_root(chain.get("code")), chain.get("expiry_date") or ""
        code_map = {option_code(root, r["k"], expiry, side, self.template):
                    {"side": side, "strike": r["k"]}
                    for r in chain.get("rows", []) for side in ("c", "p")}
        self.opflow = OpFlowTracker(
            code_map, persist_path=os.path.join(HERE, "data", "opflow.json"),
            history_path=os.path.join(HERE, "data", "tail_history.json"),
            demo=cfg.get("mode") == "mock",
            archive_dir=os.path.join(HERE, "data", "opflow_days"),
            under_code=cfg.get("tx_code", "TX00"))
        self.store.listener = self.opflow.observe
        self.access_log = []  # 最近連入紀錄（時間/來源IP/路徑/耗時），進 diag 遠端診斷手機有沒有連進來
        self.twvix_official = None  # {price, updated} 期交所MIS官方盤中值
        self.twvix_mis_status = "尚未抓取"
        self.twvix_minute = read_json(os.path.join(HERE, "data", "twvix_minute.json"),
                                      {"bars": [], "official": False})
        self.chip_alerts = ChipAlertMonitor(
            log_path=os.path.join(HERE, "data", "chip_alert_log.jsonl"),
            settings=cfg.get("chip_alerts", True),
            settings_path=os.path.join(HERE, "data", "chip_alert_settings.json"))

    def eod_chain(self):
        # chain.json 每日才換：依 mtime 快取，避免每次 /api/chain 都讀檔解析
        # （手機經 Tailscale 每1.5秒抓一次，讀檔慢會逾時）
        path = os.path.join(DOCS, "data", "chain.json")
        try:
            mt = os.path.getmtime(path)
        except OSError:
            mt = None
        cache = getattr(self, "_eod_cache", None)
        if cache and cache[0] == mt:
            data = cache[1]
        else:
            data = read_json(path, {"rows": []})
            self._eod_cache = (mt, data)
        # 電腦上的檔案沒同步時（2026-12-22 盤中仍是 12/18 未平倉），改用 GitHub 上較新的盤後檔
        remote = getattr(self, "_remote_chain", None)
        if remote and (remote.get("data_date") or "") > (data.get("data_date") or ""):
            return remote
        return data

    def start_adapter(self):
        mode = self.cfg.get("mode", "capital")
        chain = self.eod_chain()
        if mode == "mock":
            MockAdapter(self.store, chain, self.template).start()
        elif mode == "off":
            self.store.set_status(state="off", detail="後端設定 mode=off，只提供盤後資料")
        elif mode == "fubon":
            self._start_fubon()
        else:
            CapitalAdapter(self.store, self.cfg, self.live_codes).start()
        if mode in LIVE_MODES:
            if self.cfg.get("mis_options", True):  # 群益第 1 頁以外的履約價用期交所公開報價補（約 5 秒延遲）
                from mis_options import MisOptionFiller
                MisOptionFiller(self.store, self.eod_chain, self.live_codes).start()
        self._start_chip_alert_thread()
        self._start_wall_push_thread()
        self._start_diag_dump_thread()
        self._start_relay_thread()
        self._start_twvix_thread()

    def _start_fubon(self, fubon_cls=None, capital_cls=None):
        """mode=fubon：富邦只負責選擇權報價；台指期／小台／微台、加權櫃買、個股、
        富台摩台美元等海外報價、帳戶權益、歷史K全部照舊由群益提供。
        富邦登入失敗／沒裝 SDK／沒填帳密時，fubon_fallback="capital"（預設）由群益把選擇權也接回來
        （群益每分鐘重讀代碼清單，看到選擇權就加訂，不用重開）。"""
        fubon_cls = fubon_cls or FubonAdapter
        capital_cls = capital_cls or CapitalAdapter
        split = {"fubon_options": True}
        self.option_split = split

        def capital_codes():
            codes = self.live_codes()
            if split["fubon_options"]:
                return [c for c in codes if not FUBON_OPT_RE.match(c)]
            return codes

        def fubon_codes():
            return [c for c in self.live_codes() if FUBON_OPT_RE.match(c)]

        def to_capital():
            split["fubon_options"] = False
            self.store.set_status(option_provider=None)

        def back_to_fubon():
            # 富邦斷網後重試登入成功（2026-12-31）：群益下一輪重讀代碼就退訂選擇權；
            # 已經掛著的群益選擇權逐筆由 store.skip 擋掉，避免和富邦重複算進主動買賣淨量
            split["fubon_options"] = True

        # 群益（store.put 不帶 owner）在富邦負責選擇權時不收選擇權主報價；期交所補價（primary=False）照收
        self.store.skip = lambda c: split["fubon_options"] and bool(FUBON_OPT_RE.match(str(c)))

        def on_extra(codes):
            # 富邦補訂的同一期遠端履約價：讓主動買賣淨量（OP 籌碼流）也認得
            for c in codes:
                side, strike = option_side_strike(c)
                if side:
                    self.opflow.code_map.setdefault(c, {"side": side, "strike": strike})

        capital_cls(self.store, self.cfg, capital_codes).start()
        fubon_cls(FubonOptionsStore(self.store), self.cfg, fubon_codes,
                  fallback=to_capital, options_only=True, on_extra=on_extra, recover=back_to_fubon).start()

    @staticmethod
    def _public_status(status):
        """公開中繼檔只留狀態摘要：diag 含主機名/IP/商品清單等本機資訊，
        relay.json 會同步到公開網站，必須剝除（2026-12-22 修）。"""
        s = status or {}
        return {k: s.get(k) for k in ("state", "detail", "invalid_codes",
                                      "subscribed", "last_quote_at") if k in s}

    def _relay_watch_fallback(self):
        """heatmap（證交所MIS）抓不到時，自選價改用群益分K最後一根合成，
        不讓 relay watch 空著、自選停在昨日盤後價。只用今日分K，
        昨收取日K前一根；今日無分K就不放（前端誠實標盤後日期）。"""
        today = dt.datetime.now(TW).date().isoformat()
        ks = self.store.kline_snapshot()
        meta = {"s2330": ("2330", "台積電", "半導體"),
                "s2412": ("2412", "中華電信", "通信網路")}
        out = []
        for key, (code, name, ind) in meta.items():
            slot = ks.get(key) or {}
            mins = [b for b in ((slot.get("minute") or {}).get("bars") or [])
                    if str(b.get("d", "")).startswith(today)]
            daily = (slot.get("daily") or {}).get("bars") or []
            prev = [b for b in daily if str(b.get("d", ""))[:10] < today]
            if not mins or not prev or not prev[-1].get("c"):
                continue
            price = mins[-1]["c"]
            vol_lots = sum(b.get("v") or 0 for b in mins)
            pct = round((price / prev[-1]["c"] - 1) * 100, 2)
            out.append([code, name, "上市", ind, price, pct,
                        int(price * vol_lots * 1000), int(vol_lots * 1000), today])
        return out

    def _start_relay_thread(self):
        """每 10 秒把 chain+indices+自選 watch 寫到 backend/data/relay.json（不含帳戶/持倉）。
        手機被防火牆擋連不上後端時，Muse 定期經 device 通道把這檔同步到網站 data/relay.json，
        前端自動改讀中繼資料並標延遲；防火牆規則完成後前端自動切回真即時。"""
        import threading
        import time as _time

        def loop():
            path = os.path.join(HERE, "data", "relay.json")
            wm_path = os.path.join(HERE, "data", "watch_minute.json")
            watch, watch_at, wm_at, wm_sig = [], 0, 0, None
            while True:
                try:
                    if _time.time() - watch_at > 60:
                        watch_at = _time.time()
                        try:
                            hm = self.heatmap()
                            if isinstance(hm, dict) and hm.get("watch"):
                                watch = hm["watch"]
                        except Exception:  # noqa: BLE001
                            pass
                    if not watch:
                        try:
                            watch = self._relay_watch_fallback()
                        except Exception:  # noqa: BLE001
                            watch = []
                    chain, indices = self.chain(), self.indices()
                    for obj in (chain, indices):
                        if isinstance(obj, dict) and "backend_status" in obj:
                            obj["backend_status"] = self._public_status(
                                obj.get("backend_status"))
                    payload = {"relay_at": dt.datetime.now(TW).isoformat(timespec="seconds"),
                               "build": BACKEND_BUILD,
                               "chain": chain, "indices": indices,
                               "watch": watch}
                    os.makedirs(os.path.dirname(path), exist_ok=True)
                    tmp = path + ".tmp"
                    with open(tmp, "w", encoding="utf-8") as f:
                        json.dump(payload, f, ensure_ascii=False, default=str)
                    os.replace(tmp, path)
                    # 自選2330/2412分K另寫一檔（緊湊陣列）：中繼同步排程定期帶到網站，
                    # 手機中繼模式也能看5/15/30/60/120/180分K，不塞進每10秒的relay.json
                    if _time.time() - wm_at > 60:
                        wm_at = _time.time()
                        ks = self.store.kline_snapshot()
                        items = {}
                        for key in ("s2330", "s2412"):
                            bars = ((ks.get(key) or {}).get("minute") or {}).get("bars") or []
                            if bars:
                                items[key] = [[b["d"], b["o"], b["h"], b["l"], b["c"], b.get("v") or 0]
                                              for b in bars]
                        sig = tuple((k, len(v), v[-1][0] if v else "") for k, v in sorted(items.items()))
                        if items and sig != wm_sig:
                            wm_sig = sig
                            wm = {"updated": dt.datetime.now(TW).isoformat(timespec="seconds"),
                                  "source": "群益1分K（後端中繼同步）", "items": items}
                            tmp2 = wm_path + ".tmp"
                            with open(tmp2, "w", encoding="utf-8") as f:
                                json.dump(wm, f, ensure_ascii=False, separators=(",", ":"))
                            os.replace(tmp2, wm_path)
                except Exception:  # noqa: BLE001
                    pass
                _time.sleep(10)

        threading.Thread(target=loop, daemon=True, name="relay-snapshot").start()

    def _start_diag_dump_thread(self):
        """每 10 秒把七項指數狀態＋diag 寫到 backend/data/diag.json，
        方便遠端除錯（不含帳密/持倉；diag 只有連線與訂閱狀態）。"""
        import threading
        import time as _time

        def loop():
            path = os.path.join(HERE, "data", "diag.json")
            while True:
                try:
                    os.makedirs(os.path.dirname(path), exist_ok=True)
                    ks = self.store.kline_snapshot()
                    payload = {"build": BACKEND_BUILD, "pid": os.getpid(),
                               "bound_hosts": list(BOUND_HOSTS),
                               "bind_errors": dict(BIND_ERRORS),
                               "cors_origins": self.cfg.get("cors_origins"),
                               "token_required": bool(self.cfg.get("token")),
                               "access_log": list(self.access_log[-30:]),
                               "firewall": dict(FIREWALL_DIAG),
                               "indices": self.indices(),
                               "twvix_mis_status": self.twvix_mis_status,
                               "heatmap_diag": getattr(self, "_heatmap_diag", {}),
                               "twvix_minute_bars": len(self.twvix_minute.get("bars", [])),
                               "os_kline_raw": (self.store.status.get("diag") or {}).get("os_kline_raw_sample"),
                               "klines": {k: {kind: {"bars": len(v[kind]["bars"]),
                                                      "error": v[kind].get("error", "")}
                                              for kind in ("daily", "minute")}
                                          for k, v in ks.items()}}
                    tmp = path + ".tmp"
                    with open(tmp, "w", encoding="utf-8") as f:
                        json.dump(payload, f, ensure_ascii=False, indent=1,
                                  default=str)
                    os.replace(tmp, path)
                except Exception:  # noqa: BLE001
                    pass
                _time.sleep(10)

        threading.Thread(target=loop, daemon=True).start()


    def _watch_fallback(self):
        """自選五檔備援價：MIS 只抓五檔（600檔批次失敗時成功率較高），
        再不行用群益訂閱報價（2330/2412 已加入 live_codes）。row[8]=報價日。"""
        import urllib.parse
        import urllib.request
        meta = {"2330": ("台積電", "半導體"), "2317": ("鴻海", "其他電子"),
                "2454": ("聯發科", "半導體"), "2308": ("台達電", "電子零組件"),
                "2412": ("中華電信", "通信網路")}
        out = []
        try:
            ex = "|".join(f"tse_{c}.tw" for c in WATCH_CODES)
            url = ("https://mis.twse.com.tw/stock/api/getStockInfo.jsp?ex_ch="
                   + urllib.parse.quote(ex) + "&json=1&delay=0")
            req = urllib.request.Request(url, headers={
                "User-Agent": "Mozilla/5.0",
                "Referer": "https://mis.twse.com.tw/stock/index.jsp"})
            with _urlopen_public(req, timeout=10) as r:
                arr = json.loads(r.read().decode("utf-8", "ignore")).get("msgArray", [])
            for q in arr:
                try:
                    z, y, v = float(q.get("z") or 0), float(q.get("y") or 0), float(q.get("v") or 0)
                except ValueError:
                    continue
                code = q.get("c")
                if z > 0 and y > 0 and code in meta:
                    d = str(q.get("d") or "")
                    qdate = f"{d[:4]}-{d[4:6]}-{d[6:]}" if len(d) == 8 and d.isdigit() else ""
                    name, ind = meta[code]
                    out.append([code, name, "上市", ind, z, round((z / y - 1) * 100, 2),
                                int(z * v * 1000), int(v * 1000), qdate])
        except Exception as e:  # noqa: BLE001
            self._heatmap_diag = {**getattr(self, "_heatmap_diag", {}),
                                  "watch_fallback_error": str(e)}
        if len(out) < len(WATCH_CODES):
            have = {r[0] for r in out}
            today = dt.datetime.now(TW).date().isoformat()
            for code in WATCH_CODES:
                if code in have:
                    continue
                q = self.store.get(code) or {}
                price, ref = q.get("price"), q.get("ref")
                if price and ref and str(q.get("updated") or "")[:10] == today:
                    name, ind = meta[code]
                    out.append([code, name, "上市", ind, price,
                                round((price / ref - 1) * 100, 2), 0, 0, today])
        if not out:
            try:
                out = self._relay_watch_fallback()
            except Exception:  # noqa: BLE001
                pass
        return out

    def heatmap(self):
        """個股族群熱力圖即時版：證交所 MIS 批次抓各族群成交金額前段個股
        （盤後 stocks.json 的 top 清單，約600檔樣本），每20秒快取重算族群。
        MIS 無 CORS，前端經後端抓；抓不到回 error，前端退回盤後並標日期。"""
        import time as _time
        import urllib.parse
        import urllib.request
        cache = getattr(self, "_heatmap_cache", None)
        if cache and _time.time() - cache[0] < 20:
            return cache[1]
        base = read_json(os.path.join(DOCS, "data", "stocks.json"), None)
        if not base or not base.get("sectors"):
            try:
                req = urllib.request.Request(
                    "https://jasonassss.github.io/options-bias/data/stocks.json",
                    headers={"User-Agent": "Mozilla/5.0"})
                with _urlopen_public(req, timeout=10) as r:
                    base = json.loads(r.read().decode("utf-8"))
            except Exception as e:  # noqa: BLE001
                out = {"error": f"族群清單抓不到：{e}", "watch": self._watch_fallback(),
                       "updated": dt.datetime.now(TW).isoformat(timespec="seconds")}
                self._heatmap_diag = {"error": out["error"], "watch_n": len(out["watch"]),
                                      "at": out["updated"]}
                self._heatmap_cache = (_time.time(), out)
                return out
        meta = {}
        for sec in base["sectors"]:
            for r in sec.get("top", []):
                meta[r[0]] = r
        # 自選/觀察代碼強制併入：先用盤後 watch 補 meta（2412 不在族群top20時靠這裡），
        # 連盤後 watch 都還沒有（舊 stocks.json）時用寫死名稱/產業別，照樣抓即時價。
        for r in base.get("watch", []):
            meta.setdefault(r[0], r)
        for code, name, ind in (("2330", "台積電", "半導體"), ("2412", "中華電信", "通信網路")):
            meta.setdefault(code, [code, name, "上市", ind, 0, 0, 0, 0])
        quotes, mis_errors = {}, []
        codes = list(meta)
        for i in range(0, len(codes), 100):
            chunk = codes[i:i + 100]
            ex = "|".join(("otc_" if meta[c][2] == "上櫃" else "tse_") + c + ".tw"
                          for c in chunk)
            url = ("https://mis.twse.com.tw/stock/api/getStockInfo.jsp?ex_ch="
                   + urllib.parse.quote(ex) + "&json=1&delay=0")
            try:
                req = urllib.request.Request(url, headers={
                    "User-Agent": "Mozilla/5.0",
                    "Referer": "https://mis.twse.com.tw/stock/index.jsp"})
                with _urlopen_public(req, timeout=12) as r:
                    arr = json.loads(r.read().decode("utf-8", "ignore")).get("msgArray", [])
            except Exception as e:  # noqa: BLE001
                mis_errors.append(f"{i // 100}: {e}")
                continue
            for q in arr:
                try:
                    z, y, v = float(q.get("z") or 0), float(q.get("y") or 0), float(q.get("v") or 0)
                except ValueError:
                    continue
                if z > 0 and y > 0:
                    d = str(q.get("d") or "")
                    qdate = f"{d[:4]}-{d[4:6]}-{d[6:]}" if len(d) == 8 and d.isdigit() else ""
                    quotes[q.get("c")] = (z, (z / y - 1) * 100, v, q.get("t") or "", qdate)
        self._heatmap_diag = {"quotes": len(quotes), "mis_errors": mis_errors[:3],
                              "at": dt.datetime.now(TW).isoformat(timespec="seconds")}
        def row(r):
            z, pct, v, _t, qdate = quotes[r[0]]
            # row[8]=報價日：前端靠它分辨今日收盤 vs 昨收，不拿昨收冒充今日
            return [r[0], r[1], r[2], r[3], z, round(pct, 2), int(z * v * 1000), int(v * 1000), qdate]
        if len(quotes) < 50:
            # 樣本不足退回盤後熱力圖，但自選五檔仍回傳（批次有就用、缺的走備援），
            # 錯誤也快取20秒，避免前端每20秒重打 MIS 被限流（2026-12-22 PC 實測 watch=[])。
            watch = [row(meta[c]) for c in WATCH_CODES if c in quotes and c in meta]
            if len(watch) < len(WATCH_CODES):
                have = {r[0] for r in watch}
                watch += [r for r in self._watch_fallback() if r[0] not in have]
            out = {"error": f"證交所即時行情只抓到{len(quotes)}檔，退回盤後",
                   "watch": watch,
                   "updated": dt.datetime.now(TW).isoformat(timespec="seconds")}
            self._heatmap_diag["watch_n"] = len(watch)
            self._heatmap_cache = (_time.time(), out)
            return out
        sectors, allrows = [], []
        for sec in base["sectors"]:
            rows = [row(r) for r in sec.get("top", []) if r[0] in quotes]
            if not rows:
                continue
            rows.sort(key=lambda r: -r[6])
            allrows += rows
            val = sum(r[6] for r in rows) or 1
            sectors.append({
                "name": sec["name"], "val": val, "vol": sum(r[7] for r in rows),
                "pct": round(sum(r[5] * r[6] for r in rows) / val, 2),
                "up": sum(1 for r in rows if r[5] > 0), "dn": sum(1 for r in rows if r[5] < 0),
                "flat": sum(1 for r in rows if r[5] == 0),
                "lu": sum(1 for r in rows if r[5] >= 9.4), "ld": sum(1 for r in rows if r[5] <= -9.4),
                "n": len(rows), "top": rows[:20]})
        uniq = {r[0]: r for r in allrows}
        rows = list(uniq.values())
        out = {
            "live": True, "source": "證交所MIS即時（族群前段個股樣本）",
            "updated": dt.datetime.now(TW).isoformat(timespec="seconds"),
            "sample_n": len(rows), "sectors": sectors,
            "breadth": {"n": len(rows), "up": sum(1 for r in rows if r[5] > 0),
                        "dn": sum(1 for r in rows if r[5] < 0),
                        "flat": sum(1 for r in rows if r[5] == 0),
                        "lu": sum(1 for r in rows if r[5] >= 9.4),
                        "ld": sum(1 for r in rows if r[5] <= -9.4),
                        "val": sum(r[6] for r in rows)},
            "rank": {"gainers": sorted(rows, key=lambda r: -r[5])[:30],
                     "losers": sorted(rows, key=lambda r: r[5])[:30],
                     "value": sorted(rows, key=lambda r: -r[6])[:30],
                     "volume": sorted(rows, key=lambda r: -r[7])[:30]},
            "strong": {"limit_up": sorted([r for r in rows if r[5] >= 9.4], key=lambda r: -r[6]),
                       "near_limit": sorted([r for r in rows if 7 <= r[5] < 9.4], key=lambda r: -r[6]),
                       "limit_down": sorted([r for r in rows if r[5] <= -9.4], key=lambda r: -r[6])},
            # watch 直接用 meta+即時價組（不靠族群top20的 uniq），自選掉出top20也不消失；
            # 抓不到即時價的代碼不放，前端會保留盤後價並標日期。
            "watch": [row(meta[c]) for c in WATCH_CODES if c in quotes and c in meta],
        }
        self._heatmap_cache = (_time.time(), out)
        return out

    def live_codes(self):
        """目前要訂閱的代碼：期貨三檔＋chain.json 這一期全部履約價。

        群益轉接層每分鐘呼叫一次；chain.json 換到下一期（結算換約）時
        回傳新清單，轉接層自動改訂，OP 籌碼流也認得新合約。"""
        chain = self.eod_chain()
        root, expiry = chain_root(chain.get("code")), chain.get("expiry_date") or ""
        opt = {option_code(root, r["k"], expiry, side, self.template):
               {"side": side, "strike": r["k"]}
               for r in chain.get("rows", []) for side in ("c", "p")}
        self.opflow.code_map.update(opt)  # 只加不刪：舊合約當天累積的流量照樣認得
        # 前測分段：選擇權逐筆來自富邦（mode=fubon 且富邦已訂閱）或群益快照
        mode = self.cfg.get("mode")
        if mode == "capital":
            self.opflow.set_source("群益 API 快照")
        elif mode == "fubon" and hasattr(self, "store"):
            if self.store.status.get("option_provider"):
                self.opflow.set_source("富邦 Neo API 逐筆")
            elif not (getattr(self, "option_split", None) or {}).get("fubon_options", True):
                self.opflow.set_source("群益 API 快照")   # 富邦失敗、群益接回選擇權
            # 富邦登入中／重連中：不記（這段沒有逐筆資料）
        # 價平優先（2026-12-23）：群益第 2 頁只拿到開機快照、收不到即時跳動，
        # 舊版從高履約價往低排，行情一跌，價平附近剛好落在第 2 頁停住。
        # 改成離現價近的先訂，轉接層每分鐘依最新台指期重排，價平附近一定在第 1 頁。
        ref = None
        for code in (self.cfg["tx_code"], "TSEA"):
            q = self.store.get(code) if hasattr(self, "store") else None
            if q and q.get("price"):
                ref = q["price"]
                break
        if ref is None:
            ref = (chain.get("underlying") or {}).get("price") or 0
        opt_codes = sorted(opt, key=lambda c: (abs(opt[c]["strike"] - ref), opt[c]["side"]))
        return [self.cfg["tx_code"], self.cfg.get("mtx_code", "MTX00"),
                self.cfg.get("tmf_code", "TM0000"), "2330", "2412"] + DOMESTIC_INDEX_CODES \
            + DOMESTIC_VIX_CANDIDATES + opt_codes  # VIX候選驗不過的會被濾掉、不佔頁；驗過的（TAIWANVIX）留第 1 頁


    def atm_iv_approx(self):
        """台股 VIX 自算近似：TXO 價平附近 IV 中位數（Black-76）。
        官方 VIX 是 30 天方差互換公式、期交所盤中每 15 秒揭示但無公開
        盤中來源；價平 IV 與官方值同方向但水準可差數點，只當盤中近似
        明標，不取代官方收盤。chain 非即時（盤後結算價）時回 None。"""
        import math
        ch = self.chain()
        if not ch.get("live"):
            return None
        F = (ch.get("underlying") or {}).get("price")
        exp = ch.get("expiry_date") or ""
        if not F or not exp:
            return None
        try:
            y, m, d = (int(x) for x in exp.split("-"))
            end = dt.datetime(y, m, d, 13, 30, tzinfo=TW)
        except ValueError:
            return None
        T = max(0.5 / 365, (end - dt.datetime.now(TW)).total_seconds() / 86400 / 365)
        def ncdf(x):
            return 0.5 * (1 + math.erf(x / math.sqrt(2)))
        def b76(K, v, cp):
            sq = v * math.sqrt(T)
            d1 = (math.log(F / K) + v * v * T / 2) / sq
            d2 = d1 - sq
            return F * ncdf(d1) - K * ncdf(d2) if cp == "C" else K * ncdf(-d2) - F * ncdf(-d1)
        def iv(K, px, cp):
            if not px or px <= max(0, F - K if cp == "C" else K - F) + 0.05:
                return None
            lo, hi = 0.01, 3.0
            for _ in range(60):
                mid = (lo + hi) / 2
                if b76(K, mid, cp) > px:
                    hi = mid
                else:
                    lo = mid
            return (lo + hi) / 2
        rows = sorted(ch.get("rows", []), key=lambda r: abs(r["k"] - F))[:5]
        vals = []
        for r in rows:
            for side, cp in (("c", "C"), ("p", "P")):
                o = r.get(side) or {}
                px = o.get("px")
                if px is None and o.get("bid") is not None and o.get("ask") is not None:
                    px = (o["bid"] + o["ask"]) / 2
                v = iv(r["k"], px, cp)
                if v and 0.03 < v < 2:
                    vals.append(v * 100)
        if len(vals) < 3:
            return None
        vals.sort()
        return round(vals[len(vals) // 2], 2)

    def _fetch_twvix_mis(self):
        """期交所 MIS 盤中官方 VIX（09:00-13:45 每15秒揭示）。
        VM 實測被 Cloudflare 擋（429），使用者電腦住宅IP可能可達；抓不到記狀態不假裝。"""
        import urllib.request
        bodies = [
            {"MarketType": "0", "SymbolType": "F", "KindID": "1", "CID": "VIX",
             "ExpireMonth": "", "RowSize": "全部", "PageNo": "", "SortColumn": "", "AscDesc": "A"},
            {"SymbolID": "VIX"}, {"SymbolID": "VIXTWN"},
        ]
        for path in ("getQuoteList", "getQuoteDetail"):
            for body in bodies:
                try:
                    req = urllib.request.Request(
                        f"https://mis.taifex.com.tw/futures/api/{path}",
                        data=json.dumps(body).encode(),
                        headers={"Content-Type": "application/json", "User-Agent": "Mozilla/5.0",
                                 "Referer": "https://mis.taifex.com.tw/futures/"})
                    with _urlopen_public(req, timeout=8) as r:
                        txt = r.read().decode("utf-8", "ignore")
                    m = re.search(r'"(?:LastPrice|CLastPrice|Price|last)"\s*:\s*"?([0-9]+\.[0-9]+)', txt)
                    if m and 5 <= float(m.group(1)) <= 150 and ("VIX" in txt or "波動率" in txt):
                        return float(m.group(1))
                    self.twvix_mis_status = f"MIS {path} 回應無VIX值（{len(txt)}字元）"
                except Exception as ex:  # noqa: BLE001
                    self.twvix_mis_status = f"MIS抓不到：{type(ex).__name__} {ex}"[:160]
        return None

    def _start_twvix_thread(self):
        """盤中每15秒：官方MIS優先、否則自算近似，累積1分K存檔（官方無分K歷史）。"""
        import threading
        import time as _time
        def loop():
            while True:
                _time.sleep(15)
                try:
                    now = dt.datetime.now(TW)
                    mins = now.hour * 60 + now.minute
                    if now.weekday() >= 5 or not (9 * 60 <= mins <= 13 * 60 + 45):
                        continue
                    cand = self.tw_vix_item()
                    if cand.get("live") and not cand.get("approx"):
                        price, official = cand["price"], True
                    else:
                        price, official = self._fetch_twvix_mis(), True
                    if price is not None:
                        self.twvix_official = {"price": price,
                            "updated": now.isoformat(timespec="seconds")}
                        self.twvix_mis_status = "MIS官方抓取成功"
                    else:
                        price, official = self.atm_iv_approx(), False
                    if not price:
                        continue
                    key = now.strftime("%Y-%m-%d %H:%M")
                    bars = self.twvix_minute.setdefault("bars", [])
                    if bars and bars[-1]["d"] == key:
                        b = bars[-1]
                        b["h"] = max(b["h"], price); b["l"] = min(b["l"], price); b["c"] = price
                    else:
                        bars.append({"d": key, "o": price, "h": price, "l": price,
                                     "c": price, "v": 0})
                    self.twvix_minute["bars"] = bars[-20000:]
                    self.twvix_minute["official"] = official
                    path = os.path.join(HERE, "data", "twvix_minute.json")
                    os.makedirs(os.path.dirname(path), exist_ok=True)
                    with open(path + ".tmp", "w", encoding="utf-8") as f:
                        json.dump(self.twvix_minute, f, ensure_ascii=False)
                    os.replace(path + ".tmp", path)
                except Exception:  # noqa: BLE001
                    pass
        threading.Thread(target=loop, daemon=True, name="twvix").start()

    def tw_vix_item(self):
        """台股 VIX 盤中：期交所MIS官方優先，其次群益候選代碼，否則價平 IV 自算近似。"""
        off = self.twvix_official
        if off and off.get("price"):
            age = (dt.datetime.now(TW) - dt.datetime.fromisoformat(off["updated"])).total_seconds()
            if age < 120:
                return {"label": "台股 VIX", "code": "TAIFEX-MIS", "live": True,
                        "price": off["price"], "ref": None, "approx": False,
                        "updated": off["updated"], "stale": age > 60,
                        "age_sec": int(age), "source": "期交所官方即時（MIS，每15秒揭示）"}
        for code in DOMESTIC_VIX_CANDIDATES:
            q = self.store.get(code) or {}
            price = q.get("price")
            if price is not None and 5 <= price <= 150:
                age = quote_age_sec(q.get("updated"))
                return {"label": "台股 VIX", "code": code, "live": True,
                        "price": price, "ref": q.get("ref"),
                        "updated": q.get("updated"), "approx": False,
                        "stale": age is not None and age > 90,
                        "age_sec": int(age) if age is not None else None,
                        "source": "群益即時"}
        approx = self.atm_iv_approx()
        if approx is not None:
            return {"label": "台股 VIX", "code": "ATM-IV", "live": True,
                    "price": approx, "ref": None, "approx": True,
                    "updated": dt.datetime.now(TW).isoformat(timespec="seconds"),
                    "stale": False, "age_sec": 0,
                    "source": "自算近似（TXO 價平 IV，非官方 VIX）",
                    "note": "群益無台股 VIX 代碼訂到，用即時 TXO 價平 IV 近似；"
                            "官方 VIX 收盤看總覽橫幅日期"}
        return {"label": "台股 VIX", "code": None, "live": False, "price": None,
                "approx": False, "updated": None, "stale": False,
                "age_sec": None, "source": "延遲",
                "note": "群益未訂到台股 VIX 且 TXO 即時報價未連上，顯示官方收盤"}

    def indices(self, now=None):
        """七項指數即時價：有群益報價標 live，拿不到 live=False 前端標延遲。"""
        spec = [("taiex", "加權指數", "TSEA"), ("tx", "台指期", self.cfg["tx_code"]),
                ("ftse", "富台指", "OS:ftse"), ("msci", "摩台指", "OS:msci"),
                ("tpex", "櫃買指數", "OTCA"), ("dxy", "美元指數", "OS:dxy"),
                ("usdtwd", "美元/台幣", "OS:usdtwd")]
        invalid = set(self.store.status.get("invalid_codes") or [])
        diag = self.store.status.get("diag") or {}
        items = {}
        for key, label, code in spec:
            q = self.store.get(code) or {}
            price, ref = q.get("price"), q.get("ref")
            from capital_adapter import quote_age_sec
            age = quote_age_sec(q.get("updated"))
            stale = price is not None and age is not None and age > 90
            # 加權/櫃買13:30收盤後不跳是正常，標收盤不標停滯
            _now = now or dt.datetime.now(TW); _mins = _now.hour * 60 + _now.minute
            closed = code in ("TSEA", "OTCA") and (_now.weekday() >= 5 or _mins > 13 * 60 + 35 or _mins < 8 * 60 + 40)
            if closed:
                stale = False
            item = {"label": label, "code": code, "live": price is not None,
                    "price": price, "ref": ref, "updated": q.get("updated"),
                    "stale": stale, "age_sec": int(age) if age is not None else None,
                    "source": "群益停滯" if stale else "群益收盤" if closed and price is not None else "群益即時" if price is not None else "延遲"}
            if price is not None and ref:
                item["chg"] = round(price - ref, 3)
                item["pct"] = round((price - ref) / ref * 100, 2)
            if q.get("vol") is not None:
                item["vol"] = q["vol"]
            for f in ("open", "high", "low"):
                if q.get(f) is not None:
                    item[f] = q[f]
            if code in invalid:
                item["note"] = "群益代碼驗證不過（證券行情可能未簽 API 同意書），顯示延遲"
            sym = (diag.get("overseas_symbols") or {}).get(key) or {}
            if price is None and key in (diag.get("overseas_agreement_keys") or []):
                item["note"] = ("群益回 1074：此商品需簽同意書但尚未簽署，"
                                "簽完重開後端即轉即時；目前顯示延遲")
            elif sym.get("different"):
                item["note"] = "Eurex 摩根台灣 NTR，與港交所摩台水準不同"
            elif price is None and diag.get("overseas_error") and code.startswith("OS:"):
                item["note"] = "海外連線未就緒，顯示延遲"
            elif price is None and key == "dxy":
                item["note"] = ("群益海外美元指數未回即時價（訂閱已送、無報價事件），"
                                "顯示 Yahoo 延遲日K並標日期，不假裝即時")
            items[key] = item
        items["tw_vix"] = self.tw_vix_item()
        return {"items": items, "demo": self.cfg.get("mode") == "mock",
                "backend_status": dict(self.store.status),
                "updated": dt.datetime.now(TW).isoformat(timespec="seconds")}

    def _start_chip_alert_thread(self):
        """後端盤中監控籌碼條件：頁面沒開也跳 Windows 通知＋聲音。"""
        import threading
        import time as _time

        def loop():
            while True:
                _time.sleep(5)
                try:
                    if self.cfg.get("mode") in LIVE_MODES and self.store.status.get("state") != "subscribed":
                        continue
                    self.chip_alerts.evaluate(self.chain())
                except Exception:  # noqa: BLE001
                    pass
        threading.Thread(target=loop, daemon=True, name="chip-alerts").start()

    def _start_wall_push_thread(self):
        """盤中即時提醒（Telegram＋網頁，Windows 通知預設關）：壓力牆／支撐牆／GEX／SC-SP 牆（wall_push.py）。只在群益真報價時推。"""
        import threading
        import time as _time
        import urllib.request
        from chip_alerts import windows_notify
        self.wall_push_status = "關閉（config wall_push=false）"
        # 使用者 2026-12-23：Windows 也先不用跳；config "wall_push_windows": true 才開
        self.wall_outlet = wall_push.LocalOutlet(windows_notify if self.cfg.get("wall_push_windows") is True else None)
        if self.cfg.get("mode") not in LIVE_MODES:
            return

        def fetch():
            req = urllib.request.Request(wall_push.CHAIN_URL, headers={"User-Agent": "options-bias"})
            with _urlopen_public(req, timeout=15) as r:
                c = json.load(r)
            if c.get("rows") and c.get("data_date") and c.get("expiry_date"):
                self._remote_chain = c

        def loop():
            pusher, fetched, last_err, outlook, outlook_at = None, 0.0, None, "", 0.0
            while True:
                _time.sleep(5)
                try:
                    if _time.time() - fetched > 600:
                        fetched = _time.time()
                        try:
                            fetch()
                        except Exception as e:  # noqa: BLE001 抓不到就用本機檔
                            print(f"[牆推播] GitHub 盤後檔抓取失敗：{type(e).__name__}", flush=True)
                    if self.cfg.get("wall_push") is False:
                        continue
                    now = dt.datetime.now(TW)
                    if self.store.status.get("state") != "subscribed" or not in_domestic_session(now):
                        self.wall_push_status = "等待開盤或群益連線"
                        continue
                    tx = self.store.get(self.cfg["tx_code"]) or {}
                    age = quote_age_sec(tx.get("updated"), now)
                    if not tx.get("price") or age is None or age > 90:
                        self.wall_push_status = "台指報價超過 90 秒沒更新，暫停推播"
                        continue
                    if pusher is None:
                        tg = None
                        if self.cfg.get("wall_push_telegram") is not False:
                            tg = wall_push.telegram_io(self.cfg.get("_config_path") or os.path.join(HERE, "config.json"))
                        out = wall_push.Outlet(self.wall_outlet, tg, push_log.record)
                        pusher = wall_push.WallPush(out.send, out.edit, state_path=os.path.join(HERE, "data", "wall_push_state.json"))
                    if _time.time() - outlook_at > 3600:
                        outlook_at = _time.time()
                        try:                      # 方向背景：與 Claude 每小時推播同一支程式
                            sys.path.insert(0, os.path.join(ROOT, "push"))
                            import push as push_msg
                            outlook = push_msg.direction(push_msg.state(tx["price"]), True)
                        except Exception as e:  # noqa: BLE001 沒有這支或抓不到就不附
                            print(f"[牆推播] 方向背景略過：{type(e).__name__}", flush=True)
                    base = self.eod_chain()
                    root, exp = chain_root(base.get("code")), base.get("expiry_date") or ""
                    live = {}
                    for r in base.get("rows", []):
                        for side in ("c", "p"):
                            q = self.store.get(option_code(root, r["k"], exp, side, self.template)) or {}
                            if q.get("price"):
                                live[(r["k"], side)] = q["price"]
                    f = self.opflow.snapshot()
                    w = f.get("walls") or {}
                    flow = tuple((w.get(k) or [{}])[0].get("strike") for k in ("SC", "SP")) \
                        if (f.get("classified_contracts") or 0) >= 200 else None
                    pusher.step(base, tx["price"], now, live, flow, outlook)
                    self.wall_push_status = f"運作中，{now:%H:%M:%S} 檢查，未平倉 {base.get('data_date')}"
                    last_err = None
                except Exception as e:  # noqa: BLE001 推播失敗不影響後端
                    msg = f"{type(e).__name__}: {str(e)[:160]}"
                    self.wall_push_status = "推播錯誤 " + msg
                    if msg != last_err:
                        print(f"[牆推播] {msg}", flush=True)
                        last_err = msg
                    _time.sleep(25)
        threading.Thread(target=loop, daemon=True, name="wall-push").start()

    def chain(self):
        out = merge_live_chain(self.eod_chain(), self.store, self.template,
                               self.cfg["tx_code"])
        if self.cfg.get("mode") == "mock" and out["live"]:
            out["demo"] = True
            out["source"] = "示範報價（後端 mock，不是真實行情）"
        # 籌碼表：逐履約價內外盤淨流（口數）併進 chain，前端公式同影片
        # 淨流 = ((內外盤比-50)/50) × 總量；後端以快照分類 buy-sell 等價呈現
        by = self.opflow.snapshot().get("by_code", {})
        root, expiry = chain_root(out.get("code")), out.get("expiry_date") or ""
        for row in out.get("rows", []):
            for side in ("c", "p"):
                v = by.get(option_code(root, row["k"], expiry, side, self.template))
                if v:
                    row[side]["cum"] = row[side]["net"] = v["net"]
                    row[side]["inout"] = v["inout"]
                    row[side]["buy_vol"], row[side]["sell_vol"] = v["buy"], v["sell"]
        out["backend_status"] = dict(self.store.status)
        return out

    def market(self):
        # market.json 每日才換：依 mtime 快取，避免每分鐘重讀解析120KB
        # （手機經 Tailscale 抓取，後端忙時讀檔+解析會拖到前端逾時）。
        # 回傳前 deepcopy，因為下面會把今日即時K寫進 kline，不能污染快取。
        import copy
        path = os.path.join(DOCS, "data", "market.json")
        try:
            mt = os.path.getmtime(path)
        except OSError:
            mt = None
        cache = getattr(self, "_market_cache", None)
        if not cache or cache[0] != mt:
            data = read_json(path, {})
            cache = (mt, data if isinstance(data, dict) else {})
            self._market_cache = cache
        m = copy.deepcopy(cache[1])
        tx = self.store.get(self.cfg["tx_code"])
        if tx and tx.get("price") and m.get("kline"):
            today = dt.datetime.now(TW).date().isoformat()
            k = m["kline"]
            if k[-1]["d"] < today:
                o = tx.get("open") or tx["price"]  # 有群益開盤價就用，沒有才用現價
                k.append({"d": today, "o": o,
                          "h": max(o, tx.get("high") or tx["price"], tx["price"]),
                          "l": min(o, tx.get("low") or tx["price"], tx["price"]),
                          "c": tx["price"], "v": tx.get("vol") or 0,
                          "live": True})
            else:
                b = k[-1]
                b["c"] = tx["price"]
                b["h"] = max(b["h"], tx["price"])
                b["l"] = min(b["l"], tx["price"])
                b["live"] = True
            m["source"] = ("示範報價（後端 mock）＋期交所盤後籌碼" if self.cfg.get("mode") == "mock"
                           else f"{self.store.status.get('provider') or '群益 API'} 即時報價（本機後端）＋期交所盤後籌碼")
            m["updated"] = dt.datetime.now(TW).isoformat(timespec="seconds")
        return m


def make_handler(backend):
    class Handler(SimpleHTTPRequestHandler):
        def __init__(self, *a, **kw):
            super().__init__(*a, directory=DOCS, **kw)

        def log_message(self, fmt, *args):
            msg = fmt % args
            sys.stderr.write("[backend] " + msg + "\n")
            try:
                backend.access_log.append({
                    "at": dt.datetime.now(TW).isoformat(timespec="seconds"),
                    "client": self.client_address[0],
                    "req": msg[:160]})
                del backend.access_log[:-60]
            except Exception:  # noqa: BLE001
                pass

        def _origin_ok(self):
            """沒帶 Origin（同源 GET、watchdog、Telegram 控制）或來源在白名單才放行。"""
            origin = self.headers.get("Origin")
            if not origin:
                return True
            allowed = backend.cfg.get("cors_origins") or []
            if "*" in allowed or origin in allowed:
                return True
            host = self.headers.get("Host")
            return bool(host) and origin in (f"http://{host}", f"https://{host}")

        def _cors(self):
            origin = self.headers.get("Origin")
            if not origin or not self._origin_ok():
                return  # 不給 CORS 標頭：其他網站的網頁讀不到回應
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type")
            self.send_header("Access-Control-Allow-Methods", "GET, PUT, POST, OPTIONS")
            if self.headers.get("Access-Control-Request-Private-Network"):
                self.send_header("Access-Control-Allow-Private-Network", "true")

        def _json(self, obj, code=200):
            body = json.dumps(obj, ensure_ascii=False).encode()
            self.send_response(code)
            self._cors()
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)

        def _authed(self):
            tok = backend.cfg.get("token") or ""
            return not tok or self.headers.get("Authorization") == "Bearer " + tok

        def do_OPTIONS(self):
            self.send_response(204)
            self._cors()
            self.end_headers()

        def do_GET(self):
            path = urlparse(self.path).path
            if path == "/api/health":
                st = dict(backend.store.status)
                if st.get("last_quote_at"):
                    try:
                        st["quote_age_sec"] = int((dt.datetime.now(TW)
                            - dt.datetime.fromisoformat(st["last_quote_at"])).total_seconds())
                    except ValueError:
                        pass
                return self._json({"ok": True, "build": BACKEND_BUILD, "pid": os.getpid(),
                                   "bound_hosts": list(BOUND_HOSTS),
                                   "bind_errors": dict(BIND_ERRORS),
                                   "mode": backend.cfg.get("mode"),
                                   "wall_push": getattr(backend, "wall_push_status", None),
                                   "server_time": dt.datetime.now(TW).isoformat(timespec="seconds"),
                                   "capital": st})
            if path.startswith("/api/") and not self._authed():
                return self._json({"error": "unauthorized"}, 401)
            if path == "/api/chain":
                return self._json(backend.chain())
            if path == "/api/market":
                return self._json(backend.market())
            if path == "/api/opflow":
                out = backend.opflow.snapshot()
                out["demo"] = backend.cfg.get("mode") == "mock"
                out["backend_status"] = dict(backend.store.status)
                if not out["available"]:
                    out["reason"] = ("示範模式累積中，稍等幾秒" if out["demo"] else
                                     "群益即時報價尚未連上或尚無成交增量，接上群益 API 後啟用")
                return self._json(out)
            if path == "/api/wall-push":
                o = getattr(backend, "wall_outlet", None)
                return self._json({"status": getattr(backend, "wall_push_status", None), **(o.snapshot() if o else {"card": None, "events": []})})
            if path == "/api/spread-putcheck":
                codes = {"tx": backend.cfg["tx_code"],
                         "mtx": backend.cfg.get("mtx_code", "MTX00"),
                         "tmf": backend.cfg.get("tmf_code", "TM0000")}
                txq = backend.store.get(codes["tx"]) or {}
                return self._json({
                    "spread": spread_snapshot(backend.store, codes),
                    "putcheck": limit_down_puts(backend.chain(), txq.get("ref")),
                    "backend_status": dict(backend.store.status),
                    "demo": backend.cfg.get("mode") == "mock"})
            if path == "/api/chip-alerts":
                return self._json({"enabled": backend.chip_alerts.enabled,
                                   "settings": backend.chip_alerts.settings(),
                                   "last": backend.chip_alerts.last,
                                   "note": "後端監控，頁面沒開也跳 Windows 通知＋聲音；"
                                           "電腦關機/後端沒開就不會響，手機推播目前做不到"})
            if path == "/api/heatmap":
                return self._json(backend.heatmap())
            if path == "/api/indices":
                return self._json(backend.indices())
            if path == "/api/klines":
                # 群益歷史K（分K1分鐘+日K）＋即時價延伸目前這一分鐘；
                # 歷史落後>10分鐘就按需觸發 adapter 重抓（節流2分鐘）。
                items = overlay_live_minute(backend.store.kline_snapshot(),
                                            backend.store,
                                            backend.cfg.get("tx_code", "TX00"))
                items["twvix"] = {"daily": {"bars": [], "error": ""},
                    "minute": {"bars": backend.twvix_minute.get("bars", []),
                               "error": "" if backend.twvix_minute.get("bars") else
                               "台股VIX分K盤中累積中（官方無分K歷史）",
                               "last_bar": (backend.twvix_minute.get("bars") or
                                            [{}])[-1].get("d")}}
                refresh = (backend.store.request_kline_refresh()
                           if klines_stale(items) else False)
                return self._json({"items": items,
                                   "demo": backend.cfg.get("mode") == "mock",
                                   "refresh_requested": refresh,
                                   "backend_status": dict(backend.store.status),
                                   "updated": dt.datetime.now(TW).isoformat(
                                       timespec="seconds")})
            if path == "/api/quote":
                return self._json({"quotes": backend.store.snapshot(),
                                   "status": backend.store.status})
            if path == "/api/vix":
                m = read_json(os.path.join(DOCS, "data", "market.json"), {})
                return self._json({"vix": m.get("vix", [])})
            if path == "/api/account":
                # 只讀帳戶快照（權益/保證金/部位）：只在本機後端記憶體，
                # 給使用者自己的瀏覽器；不寫檔、不上傳。需 token（若有設）。
                out = dict(backend.store.account)
                out["backend_status"] = dict(backend.store.status)
                if backend.cfg.get("mode") == "mock":
                    out.update(available=False, state="mock",
                               detail="示範模式不查真實帳戶；切回 capital 模式並連上群益後顯示")
                return self._json(out)
            m = re.fullmatch(r"/api/store/([a-z0-9_-]+)", path)
            if m:
                data = read_json(os.path.join(HERE, "data", m.group(1) + ".json"), [])
                return self._json(data)
            if path.startswith("/api/"):
                return self._json({"error": "not found"}, 404)
            return super().do_GET()

        def do_POST(self):
            path = urlparse(self.path).path
            if not self._origin_ok():
                return self._json({"error": "forbidden origin"}, 403)
            if path != "/api/chip-alerts":
                return self._json({"error": "not found"}, 404)
            if not self._authed():
                return self._json({"error": "unauthorized"}, 401)
            try:
                body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")
            except Exception:  # noqa: BLE001
                return self._json({"error": "body 必須是 JSON"}, 400)
            patch = {}
            if "enabled" in body:
                patch["enabled"] = bool(body["enabled"])
            if "sound" in body:
                patch["sound"] = bool(body["sound"])
            if isinstance(body.get("types"), dict):
                patch["types"] = body["types"]
            if patch:
                backend.chip_alerts.set_settings(patch)
            sent = backend.chip_alerts.test_notify() if body.get("test") else None
            return self._json({"ok": True, "enabled": backend.chip_alerts.enabled,
                               "settings": backend.chip_alerts.settings(),
                               "test_sent": sent})

        def do_PUT(self):
            path = urlparse(self.path).path
            if not self._origin_ok():
                return self._json({"error": "forbidden origin"}, 403)
            m = re.fullmatch(r"/api/store/([a-z0-9_-]+)", path)
            if not m:
                return self._json({"error": "not found"}, 404)
            if not self._authed():
                return self._json({"error": "unauthorized"}, 401)
            try:
                items = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))))
                assert isinstance(items, list)
            except Exception:  # noqa: BLE001
                return self._json({"error": "body 必須是 JSON 陣列"}, 400)
            os.makedirs(os.path.join(HERE, "data"), exist_ok=True)
            with open(os.path.join(HERE, "data", m.group(1) + ".json"), "w",
                      encoding="utf-8") as f:
                json.dump(items, f, ensure_ascii=False)
            return self._json({"ok": True, "count": len(items)})

    return Handler


def config_problems(cfg, config_path):
    """首次啟動檢查：回傳白話問題清單（空清單=沒問題）。"""
    problems = []
    if cfg.get("mode") == "capital":
        uid = cfg.get("capital_id") or os.environ.get("CAPITAL_ID", "")
        pwd = cfg.get("capital_password") or os.environ.get("CAPITAL_PASSWORD", "")
        if not os.path.exists(config_path):
            problems.append("找不到 config.json，已用範本幫你建立，請填群益帳密後存檔再重新啟動。")
        elif not uid or not pwd:
            problems.append("config.json 的 capital_id / capital_password 還沒填，"
                            "填好存檔後重新啟動才會連群益（目前先顯示盤後資料）。")
    elif cfg.get("mode") == "fubon":
        from fubon_adapter import missing_fields
        if not os.path.exists(config_path):
            problems.append("找不到 config.json，已用範本幫你建立，請填富邦欄位後存檔再重新啟動。")
        else:
            miss = missing_fields(cfg)
            # 有群益備援時不算問題（不跳記事本，watchdog 重開才不會一直開視窗），狀態頁會標「富邦未填、改用群益」
            if miss and str(cfg.get("fubon_fallback", "capital")).lower() != "capital":
                problems.append("config.json 的 " + " / ".join(miss) + " 還沒填（富邦），目前先顯示盤後資料。")
    return problems


def ensure_config_file(config_path):
    """config.json 不存在時由範本建立（帳密空白），回傳是否新建。"""
    if os.path.exists(config_path):
        return False
    example = os.path.join(HERE, "config.example.json")
    try:
        with open(example, encoding="utf-8") as f:
            content = f.read()
        with open(config_path, "w", encoding="utf-8") as f:
            f.write(content)
        return True
    except OSError:
        return False


def main():
    ap = argparse.ArgumentParser(description="options-bias 本機後端（群益 API 轉接）")
    ap.add_argument("--config", default=os.path.join(HERE, "config.json"))
    ap.add_argument("--mode", choices=["fubon", "capital", "mock", "off"],
                    help="覆寫 config 的 mode（mock=示範報價，只供測試）")
    ap.add_argument("--port", type=int)
    ap.add_argument("--open", action="store_true",
                    help="啟動後自動用瀏覽器開狀態頁（run_backend.bat 會帶這個）")
    a = ap.parse_args()
    ensure_config_file(a.config)
    cfg = load_config(a.config)
    if a.mode:
        cfg["mode"] = a.mode
    if a.port:
        cfg["port"] = a.port
    problems = config_problems(cfg, a.config)
    for p in problems:
        print(f"[提醒] {p}")
    if problems and sys.platform == "win32":
        try:
            os.startfile(a.config)  # 用記事本開 config 讓使用者直接填
            print("已幫你開啟 config.json，填好帳密存檔後，關掉這個視窗再雙擊一次。")
        except OSError:
            pass
    backend = Backend(cfg)
    # 先綁 port 再啟動 adapter：舊程序佔 port 時新程序直接退出，不會假裝重開成功。
    # hosts 可同時綁本機＋Tailscale IP（不綁區網）；某個位址綁不了
    # （例如 Tailscale 還沒連上）只警告，其餘照常服務，全部失敗才退出。
    servers, errors = [], []
    for host in bind_hosts(cfg):
        try:
            servers.append(ThreadingHTTPServer((host, cfg["port"]),
                                               make_handler(backend)))
        except OSError as e:
            errors.append((host, e))
    if not servers:
        print(f"[錯誤] 連接埠 {cfg['port']} 開不了（{errors[0][1]}）。"
              "舊後端還在跑（health 會是舊版）；請關掉所有後端黑色視窗再雙擊一次。")
        return 1
    BOUND_HOSTS[:] = [srv.server_address[0] for srv in servers]
    for host, e in errors:
        BIND_ERRORS[host] = str(e)
        print(f"[警告] {host}:{cfg['port']} 綁不了（{e}），先跳過；"
              "背景每30秒自動重試，Tailscale 連上後會自己補綁，不用重開。")
    if errors:
        import threading as _th
        import time as _tm
        def _rebind():
            pending = [h for h, _ in errors]
            while pending:
                _tm.sleep(30)
                for host in list(pending):
                    try:
                        srv = ThreadingHTTPServer((host, cfg["port"]),
                                                  make_handler(backend))
                    except OSError as e:
                        BIND_ERRORS[host] = str(e)
                        continue
                    servers.append(srv)
                    BOUND_HOSTS.append(host)
                    BIND_ERRORS.pop(host, None)
                    pending.remove(host)
                    _th.Thread(target=srv.serve_forever, daemon=True).start()
                    print(f"[補綁成功] http://{host}:{cfg['port']} 已開始服務")
        _th.Thread(target=_rebind, daemon=True).start()
    backend.start_adapter()
    _firewall_diag_thread(cfg["port"])
    urls = [f"http://{srv.server_address[0]}:{cfg['port']}" for srv in servers]
    print(f"後端啟動：{'、'.join(urls)}  mode={cfg['mode']} "
          f"build={BACKEND_BUILD} pid={os.getpid()}")
    print(f"群益狀態：{backend.store.status['detail']}")
    print(f"狀態頁：{urls[0]}/api/health")
    print("網頁「⚙ 設定」後端網址填上面其中一個網址；Ctrl+C 結束。")
    if a.open:
        import threading
        import webbrowser
        threading.Timer(1.0, webbrowser.open, args=(urls[0] + "/api/health",)).start()
    import threading
    for srv in servers[1:]:
        threading.Thread(target=srv.serve_forever, daemon=True).start()
    try:
        servers[0].serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        for srv in servers:
            srv.shutdown()
            srv.server_close()
    return 0


if __name__ == "__main__":
    main()
