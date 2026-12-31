#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""富邦新一代 API（Fubon Neo SDK，Python）報價轉接層：只讀行情，不下單、不查帳務。

用法：backend/config.json 設 "mode": "fubon"（見 config.example.json 與 FUBON.md）。
  登入失敗（例如權限還沒開通，SDK 回【無簽署完成API】）或電腦沒裝 SDK 時，
  config "fubon_fallback": "capital"（預設）會自動改用群益 CapitalAdapter，網站照常有即時報價。

帳號、密碼、憑證路徑、憑證密碼只從本機 config.json（已 gitignore）或環境變數讀：
  FUBON_ID / FUBON_PASSWORD / FUBON_CERT_PATH / FUBON_CERT_PASSWORD
任何狀態訊息、錯誤訊息都先經過 redact()，把這四個值換成 ***，不寫進 log、不回傳網頁。

行情流程（富邦 Neo SDK 行情服務，與 Fugle MarketData 相同格式）：
  sdk.login(id, pwd, cert_path, cert_pwd) → sdk.init_realtime(Mode)
  → sdk.marketdata.websocket_client.futopt / .stock：on('message')、connect()、subscribe({...})
  期權訂閱：{"channel": "trades"|"books", "symbol": "TXFA7", "afterHours": 夜盤 True}
  指數：stock 連線 {"channel": "indices", "symbol": "IX0001"}（加權）／IX0043（櫃買）
  REST：sdk.marketdata.rest_client.futopt.intraday.tickers/quote/candles（參考價、近月合約、分K）
store 代碼沿用群益版（TX00／MTX00／TM0000／TSEA／OTCA／選擇權期交所代碼），網站其他部分不用改。
"""
import datetime as dt
import json
import os
import re
import threading
import time

TW = dt.timezone(dt.timedelta(hours=8))
FUT_MONTH = "ABCDEFGHIJKL"
OPT_RE = re.compile(r"^(TXO|TX[1-5]|TX[UVXYZ])\d{4,5}[A-X]\d$")
STOCK_RE = re.compile(r"^\d{4,6}$")
INDEX_SYMBOL = {"TSEA": "IX0001", "OTCA": "IX0043"}
PROVIDER = "富邦 Neo API"
SECRET_KEYS = (("fubon_id", "FUBON_ID"), ("fubon_password", "FUBON_PASSWORD"),
               ("fubon_cert_path", "FUBON_CERT_PATH"), ("fubon_cert_password", "FUBON_CERT_PASSWORD"))


# ---------------- 設定與遮罩 ----------------
def credentials(cfg, environ=None):
    """回傳 (id, pwd, cert_path, cert_pwd)，config 優先、環境變數其次。憑證密碼可留空（SDK 預設＝身分證字號）。"""
    env = os.environ if environ is None else environ
    return tuple((cfg.get(k) or env.get(e, "") or "").strip() for k, e in SECRET_KEYS)


def missing_fields(cfg, environ=None):
    uid, pwd, cert, _ = credentials(cfg, environ)
    miss = [name for name, v in (("fubon_id", uid), ("fubon_password", pwd), ("fubon_cert_path", cert)) if not v]
    return miss


def redact(text, secrets):
    """把帳密、憑證路徑（含檔名）從訊息中遮掉。"""
    s = str(text if text is not None else "")
    for v in secrets:
        if v and len(v) >= 2:
            s = s.replace(v, "***")
            base = os.path.basename(v)
            if base and base != v and len(base) >= 4:
                s = s.replace(base, "***")
    return s


# ---------------- 代碼對照 ----------------
def third_wednesday(y, m):
    d = dt.date(y, m, 1)
    first_wed = d + dt.timedelta(days=(2 - d.weekday()) % 7)
    return first_wed + dt.timedelta(days=14)


def near_month(now):
    """台指期近月（月份, 年）：過了當月第三個週三 13:30（結算）就換下個月。遇休市順延的少數月份由 tickers 修正。"""
    y, m = now.year, now.month
    st = third_wednesday(y, m)
    if now.date() > st or (now.date() == st and (now.hour, now.minute) >= (13, 30)):
        m += 1
        if m > 12:
            y, m = y + 1, 1
    return y, m


def fut_symbol(product, y, m):
    return f"{product}{FUT_MONTH[m - 1]}{y % 10}"


def pick_near_from_tickers(rows, product, now):
    """REST tickers 回傳的期貨清單 → 近月單月合約代碼（排除價差單 A7/B7）。沒有可用就回 None。"""
    today = now.date().isoformat()
    cands = []
    for r in rows or []:
        sym = str((r or {}).get("symbol") or "")
        if not re.fullmatch(rf"{product}[A-L]\d", sym):
            continue
        sd = str(r.get("settlementDate") or r.get("endDate") or "")[:10]
        if sd and sd < today:
            continue
        if sd == today and (now.hour, now.minute) >= (13, 30):
            continue
        cands.append((sd or "9999", sym))
    return min(cands)[1] if cands else None


def session_of(now):
    """'day' 日盤 08:45–13:45（含前後 5 分鐘緩衝）、'night' 夜盤 15:00–05:00、None 休息。"""
    mins = now.hour * 60 + now.minute
    wd = now.weekday()
    if wd < 5 and 8 * 60 + 40 <= mins <= 13 * 60 + 50:
        return "day"
    if (wd < 5 and mins >= 15 * 60) or (wd in (1, 2, 3, 4, 5) and mins <= 5 * 60 + 5):
        return "night"
    return None


# ---------------- 訊息解析 ----------------
def parse_message(raw):
    """websocket 原始訊息 → (event, channel, data)。解析不了回 (None, None, None)。"""
    try:
        m = json.loads(raw) if isinstance(raw, (str, bytes, bytearray)) else dict(raw)
    except (ValueError, TypeError):
        return None, None, None
    return m.get("event"), m.get("channel") or (m.get("data") or {}).get("channel"), m.get("data")


def _num(v):
    try:
        return None if v is None or v == "" else float(v)
    except (TypeError, ValueError):
        return None


def apply_data(state, channel, d):
    """把一筆 data 併進某檔的狀態 dict（就地更新），回傳是否有變。"""
    if not isinstance(d, dict):
        return False
    before = dict(state)
    state.pop("trades", None)  # 逐筆陣列只屬於這則訊息，避免 books/quote 重送舊筆
    if channel == "trades":
        tr = d.get("trades")
        rows = [t for t in tr if isinstance(t, dict)] if isinstance(tr, list) else []
        if rows:  # 逐筆拆分給 opflow 嚴格口徑（price/size/bid/ask 原樣保留）
            state["trades"] = [{"price": _num(t.get("price")), "size": _num(t.get("size")),
                                "bid": _num(t.get("bid")), "ask": _num(t.get("ask"))} for t in rows]
        t0 = rows[-1] if rows else (d if "price" in d else {})  # 狀態價用最後一筆
        if _num(t0.get("price")) is not None:
            state["price"] = _num(t0["price"])
        for k in ("bid", "ask"):
            if _num(t0.get(k)) is not None:
                state[k] = _num(t0[k])
        tot = d.get("total") or {}
        vol = _num(tot.get("tradeVolume")) if isinstance(tot, dict) else None
        if vol is None:
            vol = _num(d.get("volume"))
        if vol is not None:
            state["vol"] = vol
    elif channel == "books":
        for side, k in (("bids", "bid"), ("asks", "ask")):
            lv = d.get(side)
            if isinstance(lv, list) and lv and _num((lv[0] or {}).get("price")) is not None:
                state[k] = _num(lv[0]["price"])
    elif channel == "indices":
        v = _num(d.get("index"))
        if v is not None:
            state["price"] = v
    elif channel in ("aggregates", "quote"):
        pick = lambda *ks: next((_num(d.get(k)) for k in ks if _num(d.get(k)) is not None), None)  # noqa: E731
        for k, v in (("price", pick("lastPrice", "closePrice")), ("ref", pick("referencePrice", "previousClose")),
                     ("open", pick("openPrice")), ("high", pick("highPrice")), ("low", pick("lowPrice"))):
            if v is not None:
                state[k] = v
        tot = d.get("total") or {}
        if isinstance(tot, dict) and _num(tot.get("tradeVolume")) is not None:
            state["vol"] = _num(tot["tradeVolume"])
        lt = d.get("lastTrade") or {}
        for k in ("bid", "ask"):
            if isinstance(lt, dict) and _num(lt.get(k)) is not None:
                state[k] = _num(lt[k])
    return state != before


def plan_subscriptions(items, max_subs=300, books=60, reserve_books=0):
    """items：[(code, kind, symbol)]（已依優先序：期貨→價平附近選擇權）。
    每檔先給 trades（成交價、量、成交當下買賣價），額度有剩再給前 books 檔 books（即時最佳買賣價）。
    reserve_books：檔數超過額度時，先保留這幾格給價平附近的 books（其餘全給 trades）。
    富邦實測（2026-12-23 夜盤）：每條連線最多 300 個訂閱，第 301 個回 Subscription limit exceeded。
    回傳 (trades 清單, books 清單, 沒排到的代碼)。"""
    keep = max(0, min(reserve_books, books, max_subs))
    cap = max_subs - keep if len(items) > max_subs - keep else max_subs
    trades = items[:cap]
    left = max_subs - len(trades)
    bk = [it for it in trades if it[1] == "futopt"][:max(0, min(books, left))]
    skipped = [it[0] for it in items[cap:]]
    return trades, bk, skipped


OPT_PARTS_RE = re.compile(r"^(TXO|TX[1-5]|TX[UVXYZ])(\d{4,5})([A-X])(\d)$")


def option_side_strike(code):
    """TXY38750L6 → ('c', 38750)；買權月份碼 A–L、賣權 M–X。不是選擇權回 (None, None)。"""
    m = OPT_PARTS_RE.match(str(code))
    if not m:
        return None, None
    return ("c" if m.group(3) <= "L" else "p"), int(m.group(2))


def same_expiry_symbols(codes, tickers):
    """從富邦 tickers 找出與 codes 同一期（同根碼、同月份碼對、同年碼）的全部履約價，
    回傳 codes 裡沒有的，依離價平（codes 第一檔履約價）由近到遠排。"""
    parts = [OPT_PARTS_RE.match(c) for c in codes]
    parts = [m for m in parts if m]
    if not parts:
        return []
    root, year = parts[0].group(1), parts[0].group(4)
    letters = {m.group(3) for m in parts if m.group(1) == root and m.group(4) == year}
    atm = int(parts[0].group(2))
    have = set(codes)
    extra = []
    for x in tickers or []:
        s = str((x or {}).get("symbol") or "")
        m = OPT_PARTS_RE.match(s)
        if m and s not in have and m.group(1) == root and m.group(4) == year and m.group(3) in letters:
            extra.append((abs(int(m.group(2)) - atm), m.group(3) > "L", s))
    return [s for _, _, s in sorted(set(extra))]


def bars_from_candles(resp):
    """REST candles 回應 → [{d,o,h,l,c,v}]（d：分K 'YYYY-MM-DD HH:MM'、日K 'YYYY-MM-DD'）。"""
    rows = (resp or {}).get("data") if isinstance(resp, dict) else resp
    out = []
    for r in rows or []:
        try:
            ds = str(r["date"])
            d = ds[:16].replace("T", " ") if len(ds) > 10 else ds[:10]
            out.append({"d": d, "o": float(r["open"]), "h": float(r["high"]), "l": float(r["low"]),
                        "c": float(r["close"]), "v": float(r.get("volume") or 0)})
        except (KeyError, TypeError, ValueError):
            continue
    return out


# ---------------- 選擇權專用 store 外層 ----------------
class FubonOptionsStore:
    """mode=fubon：富邦只負責選擇權，其他（期貨、指數、個股、海外、帳戶、歷史K）全部群益。

    - put：只放行選擇權代碼（照常算報價時間、餵 OP 籌碼流）
    - set_status：寫到 status["fubon_options"]，不蓋群益的 state/detail/diag；
      訂閱成功時把 status["option_provider"] 標成富邦，T 字報價來源列會寫「群益＋富邦（選擇權）」
    - set_kline／consume_kline_refresh：不用（分K、日K都是群益的）
    """

    def __init__(self, store):
        self._s = store

    def __getattr__(self, name):
        return getattr(self._s, name)

    @property
    def status(self):
        return self._s.status

    def put(self, code, q, primary=True):
        if OPT_RE.match(str(code)):
            return self._s.put(code, q, primary, owner="fubon")
        return None

    def set_status(self, **kw):
        cur = dict(self._s.status.get("fubon_options") or {})
        cur.update(kw)
        cur["role"] = "選擇權報價"
        cur["at"] = dt.datetime.now(TW).isoformat(timespec="seconds")
        live = cur.get("state") in ("subscribed", "connected")
        self._s.set_status(fubon_options=cur, option_provider=PROVIDER if live else None)

    def set_kline(self, *a, **k):
        return None

    def consume_kline_refresh(self, *a, **k):
        return False


# ---------------- 轉接層 ----------------
class FubonAdapter:
    """富邦 Neo SDK 真連線。sdk_loader 可注入假 SDK 做離線測試。"""

    STALL_SEC = 120          # 盤中 120 秒沒有任何行情訊息就重連
    CODES_EVERY = 60         # 每 60 秒依最新價平重排訂閱
    KLINE_EVERY = 600        # 分K每 10 分鐘重抓（或前端按需）

    LOGIN_RETRY_SEC = 180    # 登入連線失敗（斷網、DNS）後每隔幾秒重試；config fubon_login_retry_sec 可改，0＝不重試

    def __init__(self, store, cfg, codes, fallback=None, sdk_loader=None, clock=None, options_only=False,
                 on_extra=None, recover=None, sleep=None):
        self.store, self.cfg = store, cfg
        self.recover = recover     # 備援期間重試登入成功 → 通知 server 把選擇權交回富邦
        self._sleep = sleep        # 測試用：取代重試等待
        self.options_only = options_only   # 只訂選擇權：不連現貨 websocket、不抓分K
        # options_only 時另外補訂同一期 T 字報價以外的履約價（主動買賣淨量用），新代碼交給 on_extra
        self.on_extra = on_extra
        self.extra_codes = []
        self._tickers_cache = {}
        self.codes_fn = codes if callable(codes) else (lambda c=list(codes): c)
        self.fallback = fallback
        self.sdk_loader = sdk_loader or self._load_sdk
        self.clock = clock or (lambda: dt.datetime.now(TW))
        self.secrets = [v for v in credentials(cfg) if v]
        self.state = {}            # code -> 合併後報價
        self.sym2code = {}         # fubon symbol -> store code
        self.subs = {}             # (conn, channel, symbol) -> 訂閱 id
        self.wanted = set()
        self.last_msg = 0.0
        self.session = None
        self.ref_done = set()
        self.lock = threading.Lock()
        self._stop = threading.Event()
        self.sdk = None
        self._handlers = set()
        self._lost = False
        self.diag = {"provider": "fubon", "login": None, "messages": 0, "errors": [], "skipped": 0}

    # ---- 狀態 ----
    def _status(self, **kw):
        if "detail" in kw:
            kw["detail"] = redact(kw["detail"], self.secrets)
            self.diag["fubon_detail"] = kw["detail"]   # 改用群益備援後 detail 會被群益蓋掉，這裡留富邦原因
        self.store.set_status(provider=PROVIDER, diag=self.diag, **kw)

    def _err(self, where, e):
        msg = redact(f"{where}：{type(e).__name__} {e}", self.secrets)[:200]
        self.diag["errors"] = (self.diag["errors"] + [msg])[-10:]
        return msg

    @staticmethod
    def _load_sdk():
        import importlib
        mod = importlib.import_module("fubon_neo.sdk")
        return mod

    def start(self):
        if missing_fields(self.cfg):
            self._status(state="unconfigured",
                         detail="富邦帳號／密碼／憑證路徑尚未填（backend/config.json 或環境變數），"
                                + self._fallback_note())
            self._do_fallback("unconfigured")
            return False
        try:
            self.mod = self.sdk_loader()
        except Exception as e:  # noqa: BLE001
            self._status(state="unavailable", detail="這台電腦還沒安裝富邦 Neo SDK（fubon_neo），見 FUBON.md。"
                         + self._fallback_note() + f"（{type(e).__name__}）")
            self._do_fallback("sdk_missing")
            return False
        threading.Thread(target=self._run, daemon=True, name="fubon-adapter").start()
        return True

    def _fallback_note(self):
        return "改用群益備援。" if self._fallback_name() == "capital" else "顯示盤後資料。"

    def _fallback_name(self):
        return str(self.cfg.get("fubon_fallback", "capital") or "none").lower()

    def _do_fallback(self, why):
        self.diag["fallback"] = why
        if self.fallback and self._fallback_name() == "capital":
            self.diag["fallback_started"] = True
            try:
                self.fallback()
            except Exception as e:  # noqa: BLE001
                self._err("啟動群益備援", e)

    # ---- 登入 ----
    def login(self):
        uid, pwd, cert, cpw = credentials(self.cfg)
        self._status(state="logging_in", detail="富邦登入中")
        sdk = self.mod.FubonSDK()
        res = sdk.login(uid, pwd, cert, cpw) if cpw else sdk.login(uid, pwd, cert)
        ok = bool(getattr(res, "is_success", False))
        msg = redact(getattr(res, "message", "") or "", self.secrets)
        accts = getattr(res, "data", None) or []
        self.diag["login"] = {"ok": ok, "message": msg[:200], "accounts": len(accts) if isinstance(accts, list) else None}
        if not ok:
            return None, msg
        mode_name = str(self.cfg.get("fubon_realtime_mode", "normal")).lower()
        Mode = getattr(self.mod, "Mode", None)
        if Mode is not None:
            sdk.init_realtime(getattr(Mode, "Speed" if mode_name == "speed" else "Normal"))
        else:
            sdk.init_realtime()
        return sdk, msg

    # ---- 主迴圈 ----
    def _retry_sec(self):
        try:
            return max(0, int(self.cfg.get("fubon_login_retry_sec", self.LOGIN_RETRY_SEC)))
        except (TypeError, ValueError):
            return self.LOGIN_RETRY_SEC

    def _wait(self, sec):
        if self._sleep:
            self._sleep(sec)
            return self._stop.is_set()
        return self._stop.wait(sec)

    def _run(self):
        # 登入丟例外（2026-12-30 13:01 斷網時重啟：無法識別主機 os error 11001）多半是網路問題：
        # 先照舊改用群益備援，之後每隔 fubon_login_retry_sec 秒重試登入，成功就把選擇權交回富邦。
        # 富邦明確回「登入未成功」（帳密／簽署問題）不重試，避免反覆送錯誤帳密被鎖。
        tries, fell_back = 0, False
        while True:
            try:
                sdk, msg = self.login()
                break
            except Exception as e:  # noqa: BLE001
                tries += 1
                m = self._err("富邦登入", e)
                retry = self._retry_sec()
                more = f"{retry // 60 or 1} 分鐘後自動重試登入（第 {tries} 次失敗）。" if retry else ""
                self._status(state="error", detail=f"富邦登入失敗（{m}）。" + self._fallback_note() + more)
                if not fell_back:
                    self._do_fallback("login_error")
                    fell_back = True
                if not retry or self._wait(retry):
                    return
        if sdk is None:
            hint = "（富邦說明：簽署後要先完成一次 API 連線測試，測試隔天才開通）" if "簽署" in msg else ""
            self._status(state="error", detail=f"富邦登入未成功：{msg}{hint}。" + self._fallback_note())
            if not fell_back:
                self._do_fallback("login_failed")
            return
        if fell_back:
            self.diag["fallback"] = None
            self.diag["recovered_at"] = self.clock().isoformat(timespec="seconds")
            self.diag["login_retries"] = tries
            if self.recover:
                try:
                    self.recover()
                except Exception as e:  # noqa: BLE001
                    self._err("交回富邦", e)
        self.sdk = sdk
        n = 0
        while not self._stop.is_set():
            try:
                self._connect()
                n = 0
                self._loop()
            except Exception as e:  # noqa: BLE001
                m = self._err("行情連線", e)
                n += 1
                self._status(state="reconnecting", detail=f"富邦行情中斷，自動重連中（第 {n} 次）：{m}")
                self._close()
                self._stop.wait(min(60, 5 * n))

    def _kinds(self):
        return ("futopt",) if self.options_only else ("futopt", "stock")

    def _ws(self, kind):
        return getattr(self.sdk.marketdata.websocket_client, kind)

    def _connect(self):
        self.subs.clear()
        for kind in self._kinds():
            ws = self._ws(kind)
            if kind not in self._handlers:       # 事件只註冊一次，重連不重複
                ws.on("message", lambda raw, k=kind: self._on_message(k, raw))
                ws.on("disconnect", lambda *a, k=kind: self._on_disconnect(k, a))
                ws.on("error", lambda *a, k=kind: self._err(f"{k} websocket", Exception(str(a)[:120])))
                self._handlers.add(kind)
            ws.connect()
        self.last_msg = time.time()
        self.session = None
        self._resubscribe()

    def _close(self):
        for kind in self._kinds():
            try:
                self._ws(kind).disconnect()
            except Exception:  # noqa: BLE001
                pass

    def _on_disconnect(self, kind, args):
        self.diag["last_disconnect"] = {"kind": kind, "at": self.clock().isoformat(timespec="seconds")}
        self._lost = True

    def _loop(self):
        self._lost = False
        last_codes, last_kline = time.time(), 0.0
        while not self._stop.is_set():
            self._stop.wait(2)
            now = self.clock()
            if self._lost:
                raise ConnectionError("websocket 斷線")
            sess = session_of(now)
            if sess and time.time() - self.last_msg > self.STALL_SEC:
                raise TimeoutError(f"盤中 {self.STALL_SEC} 秒沒有行情")
            if sess != self.session and self.session is not None:
                # 日盤↔夜盤：期權要改訂 afterHours，乾淨重連最穩（取消訂閱要等伺服器回 id）
                self.diag["session_switch"] = now.isoformat(timespec="seconds")
                self._close()
                self._connect()
                last_codes = time.time()
            elif sess != self.session or time.time() - last_codes > self.CODES_EVERY:
                last_codes = time.time()
                self._resubscribe()
            self._fill_refs(limit=8)
            if self.options_only:
                continue
            if self.store.consume_kline_refresh() or time.time() - last_kline > self.KLINE_EVERY:
                last_kline = time.time()
                self._klines()

    # ---- 訂閱 ----
    def _resolve(self, code, now):
        """store 代碼 → (連線, fubon 代碼, 頻道種類)；不支援回 None。"""
        fut = {self.cfg.get("tx_code", "TX00"): "TXF", self.cfg.get("mtx_code", "MTX00"): "MXF",
               self.cfg.get("tmf_code", "TM0000"): "TMF"}
        if code in fut:
            return "futopt", self._near(fut[code], now), "fut"
        if code in INDEX_SYMBOL:
            return "stock", INDEX_SYMBOL[code], "index"
        if OPT_RE.match(code):
            return "futopt", code, "opt"
        if STOCK_RE.match(code):
            return "stock", code, "stock"
        return None

    def _near(self, product, now):
        cache = getattr(self, "_near_cache", {})
        key = (product, now.date().isoformat(), (now.hour, now.minute) >= (13, 30))
        if key in cache:
            return cache[key]
        sym = None
        try:
            r = self.sdk.marketdata.rest_client.futopt.intraday.tickers(
                type="FUTURE", exchange="TAIFEX", session="REGULAR", product=product)
            sym = pick_near_from_tickers((r or {}).get("data") if isinstance(r, dict) else r, product, now)
        except Exception as e:  # noqa: BLE001
            self._err(f"tickers {product}", e)
        sym = sym or fut_symbol(product, *near_month(now))
        cache[key] = sym
        self._near_cache = cache
        return sym

    def _resubscribe(self):
        now = self.clock()
        sess = session_of(now)
        codes = list(self.codes_fn())
        if self.options_only and self.cfg.get("fubon_full_expiry", True):
            extra = self._expiry_extras(codes, sess)
            if extra != self.extra_codes:
                self.extra_codes = extra
                if self.on_extra:
                    try:
                        self.on_extra(list(extra))
                    except Exception as e:  # noqa: BLE001
                        self._err("on_extra", e)
            codes = codes + [c for c in extra if c not in set(codes)]
        items, mapping, unsupported = [], {}, []
        for c in codes:
            if self.options_only and not OPT_RE.match(c):
                continue                      # 期貨／指數／個股由群益負責
            r = self._resolve(c, now)
            if not r:
                unsupported.append(c)
                continue
            conn, sym, kind = r
            if conn == "stock" and sess == "night":
                continue                      # 夜盤沒有現貨
            items.append((c, conn, sym, kind))
            mapping[sym] = c
        fut_items = [(c, conn, sym) for c, conn, sym, _ in items if conn == "futopt"]
        stk_items = [(c, conn, sym) for c, conn, sym, _ in items if conn == "stock"]
        trades, books, skipped = plan_subscriptions(fut_items, int(self.cfg.get("fubon_max_subs", 300)),
                                                    int(self.cfg.get("fubon_books", 60)),
                                                    int(self.cfg.get("fubon_books_reserved", 10))
                                                    if self.options_only else 0)
        want = {("futopt", "trades", s) for _, _, s in trades} | {("futopt", "books", s) for _, _, s in books}
        kinds = {sym: kind for _, _, sym, kind in items}
        want |= {("stock", "indices" if kinds.get(s) == "index" else "trades", s) for _, _, s in stk_items}
        with self.lock:
            self.sym2code = mapping
        after = sess == "night"
        for key in [k for k in self.subs if k not in want]:
            self._unsub(key)
        for key in sorted(want - set(self.subs)):
            conn, ch, sym = key
            body = {"channel": ch, "symbol": sym}
            if conn == "futopt" and after:
                body["afterHours"] = True
            try:
                self._ws(conn).subscribe(body)
                self.subs[key] = None            # id 由 subscribed 事件補上
            except Exception as e:  # noqa: BLE001
                self._err(f"訂閱 {sym}", e)
        self.session = sess
        self.wanted = want
        self.diag["skipped"] = len(skipped)
        self.diag["unsupported"] = unsupported[:20]
        self._status(state="subscribed" if want else "connected", subscribed=len({k[2] for k in want}),
                     invalid_codes=[], detail=f"富邦即時行情（{'夜盤' if after else '日盤' if sess else '休市'}）訂閱 "
                     f"{len(trades)} 檔成交＋{len(books)} 檔五檔"
                     + self._skipped_note(skipped))

    def _skipped_note(self, skipped):
        if not skipped:
            return ""
        extra = set(self.extra_codes)
        far = [c for c in skipped if c in extra]
        shown = len(skipped) - len(far)
        return ((f"；額度外 {shown} 檔（T 字報價）由期交所公開報價補" if shown else "")
                + (f"；最遠的 {len(far)} 檔履約價超過富邦 300 檔上限未訂" if far else ""))

    def _expiry_extras(self, codes, sess):
        """同一期 T 字報價以外的履約價（富邦 tickers，每天每盤別查一次）。查不到就回空，不影響主訂閱。"""
        key = (self.clock().date().isoformat(), sess)
        if key not in self._tickers_cache:
            rows = []
            try:
                r = self.sdk.marketdata.rest_client.futopt.intraday.tickers(
                    type="OPTION", exchange="TAIFEX", session="AFTERHOURS" if sess == "night" else "REGULAR")
                rows = (r or {}).get("data") if isinstance(r, dict) else r
            except Exception as e:  # noqa: BLE001
                self._err("tickers OPTION", e)
            self._tickers_cache = {key: rows or []}
        extra = same_expiry_symbols([c for c in codes if OPT_RE.match(c)], self._tickers_cache[key])
        self.diag["expiry_extra"] = len(extra)
        return extra

    def _unsub(self, key):
        sid = self.subs.pop(key, None)
        if not sid:
            return
        try:
            self._ws(key[0]).unsubscribe({"id": sid})
        except Exception as e:  # noqa: BLE001
            self._err(f"取消訂閱 {key[2]}", e)

    # ---- 收訊息 ----
    def _on_message(self, conn, raw):
        ev, ch, d = parse_message(raw)
        if ev is None:
            return
        self.last_msg = time.time()
        self.diag["messages"] += 1
        if ev == "subscribed":
            for x in (d if isinstance(d, list) else [d]):
                if isinstance(x, dict) and x.get("symbol"):
                    key = (conn, x.get("channel") or ch, x["symbol"])
                    if key in self.subs:
                        self.subs[key] = x.get("id")
            return
        if ev == "error":
            self._err(f"{conn} 伺服器", Exception(str((d or {}).get("message", d))[:150]))
            return
        if ev not in ("data", "snapshot") or not isinstance(d, dict):
            return
        sym = d.get("symbol")
        with self.lock:
            code = self.sym2code.get(sym)
        if not code:
            return
        st = self.state.setdefault(code, {})
        if apply_data(st, ch, d) and (st.get("price") is not None or st.get("bid") is not None):
            self.store.put(code, dict(st))

    # ---- 參考價、高低（REST quote，慢慢補）----
    def _fill_refs(self, limit=8):
        day = self.clock().date().isoformat() + (self.session or "")
        with self.lock:
            todo = [(s, c) for s, c in self.sym2code.items() if (day, s) not in self.ref_done]
        for sym, code in todo[:limit]:
            self.ref_done.add((day, sym))
            try:
                if code in INDEX_SYMBOL or STOCK_RE.match(code):
                    q = self.sdk.marketdata.rest_client.stock.intraday.quote(symbol=sym)
                else:
                    kw = {"symbol": sym}
                    if self.session == "night":
                        kw["session"] = "afterhours"
                    q = self.sdk.marketdata.rest_client.futopt.intraday.quote(**kw)
            except Exception as e:  # noqa: BLE001
                self._err(f"quote {sym}", e)
                continue
            st = self.state.setdefault(code, {})
            before = dict(st)
            fresh = {}
            apply_data(fresh, "quote", q if isinstance(q, dict) else {})
            for k, v in fresh.items():          # 即時已有的價格不被 REST 舊值蓋掉
                if k not in st or k in ("ref", "open", "high", "low"):
                    st[k] = v
            if st != before and (st.get("price") is not None or st.get("bid") is not None):
                st.pop("trades", None)  # REST 補價不重送舊逐筆
                self.store.put(code, dict(st))
            time.sleep(float(self.cfg.get("fubon_rest_gap", 0.25)))

    # ---- 分K ----
    def _klines(self):
        now = self.clock()
        jobs = [("tx", "futopt", self._near("TXF", now)), ("taiex", "stock", "IX0001"), ("tpex", "stock", "IX0043"),
                ("s2330", "stock", "2330"), ("s2412", "stock", "2412")]
        for key, conn, sym in jobs:
            try:
                rc = getattr(self.sdk.marketdata.rest_client, conn).intraday
                bars = bars_from_candles(rc.candles(symbol=sym, timeframe="1"))
                if conn == "futopt" and session_of(now) == "night":
                    bars += bars_from_candles(rc.candles(symbol=sym, timeframe="1", session="afterhours"))
                if bars:
                    self.store.set_kline(key, "minute", sorted({b["d"]: b for b in bars}.values(), key=lambda b: b["d"]),
                                         source=PROVIDER)
            except Exception as e:  # noqa: BLE001
                self.store.set_kline(key, "minute", [], source=PROVIDER, error=self._err(f"分K {key}", e))

    def stop(self):
        self._stop.set()
        self._close()
