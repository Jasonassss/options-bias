#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""群益 API（SKCOM）轉接層：只讀行情，不下單。

架構限制（群益官方 FAQ）：SKCOM 是 Windows COM 元件，API 僅適用 Windows，
每台電腦需申請 WebCA 憑證，並完成 API 連線測試、線上簽署 API 同意書（期貨）。
所以這支只能在使用者自己的 Windows 電腦上真正連上；Linux 上會回報
unavailable，後端改用盤後資料（mock 模式除外，mock 只供測試介面）。

登入帳密只從本機 backend/config.json（已 gitignore）或環境變數讀，
絕不寫進 repo。config 欄位見 config.example.json。

行情流程（依群益官方元件說明）：
  SKCenterLib_Login → SKQuoteLib_EnterMonitorLONG
  → 等 OnConnection 收到 3003（STOCKS_READY）→ SKQuoteLib_RequestStocks 訂閱
  → OnNotifyQuoteLONG(market, index) → SKQuoteLib_GetStockByIndexLONG 取快照
  價格為整數，除以 10**sDecimal。
訂閱不存在的代碼不會報錯、只會沒資料，所以訂閱前先用
SKQuoteLib_GetStockByNoLONG 驗代碼，驗不過的記在 status.invalid_codes。
"""
import datetime as dt
import glob
import importlib
import os
import platform
import struct
import threading
import time

TW = dt.timezone(dt.timedelta(hours=8))
import re as _re
# 選擇權代碼（週選 TX4xxxxxL6、月選 TXOxxxxxL6）取履約價；只用來挑價平附近代碼
OPT_CODE_RE = _re.compile(r"^[A-Z]{2,3}\d?(\d{5})[A-X]\d$")
SUB_PAGE = 100   # 群益一頁最多 100 檔；2026-12-23 實測第 2 頁只拿到開機快照、沒有即時跳動
OPT_CORE = 60    # 價平最近 30 個履約價（60 檔）一定要在第 1 頁
# 台指選擇權到期月份碼：買權 A–L（1–12 月）、賣權 M–X
# 七項指數即時：國內 SKQuoteLib（加權 TSEA／櫃買 OTCA，群益官方 FAQ 代碼；
# 屬證券行情，未簽證券 API 同意書可能驗不過→invalid_codes，前端標延遲不假裝）
DOMESTIC_INDEX_CODES = ["TSEA", "OTCA"]
# 台股 VIX（臺指選擇權波動率指數）群益代碼未公開確認：逐一試訂，
# 驗不過自動排除（invalid_codes），訂到且數值合理才用；訂不到後端
# 用 TXO 價平 IV 自算近似並明標，不假裝官方 VIX。
DOMESTIC_VIX_CANDIDATES = ["VIX", "TXVIX", "VIXA", "TWVIX", "TXOVIX", "VIXTWN", "VIXTW", "TVIX", "TAIWANVIX", "TXOVI", "VIX00"]

def in_domestic_session(now=None):
    """國內行情時段（台北）：日盤 08:40–13:50、夜盤 15:00–05:10。
    停滯偵測只在時段內啟動，收盤後報價不跳是正常、不重連。"""
    now = now or dt.datetime.now(TW)
    mins = now.hour * 60 + now.minute
    if now.weekday() < 5 and (8 * 60 + 40 <= mins <= 13 * 60 + 50 or mins >= 15 * 60):
        return True
    # 夜盤跨日：週二至週六凌晨
    return now.weekday() in (1, 2, 3, 4, 5) and mins <= 5 * 60 + 10


def overseas_kline_refresh_due(now=None):
    """海外歷史K重抓時段：富台/摩台/美元幾乎全天交易，平日全天＋週六凌晨。
    只在開機抓一次會讓海外分K整天停在開機那刻（2026-12-22 修）。"""
    now = now or dt.datetime.now(TW)
    return now.weekday() < 5 or (now.weekday() == 5 and now.hour < 6)


def quote_age_sec(updated, now=None):
    """報價 updated(ISO) 距今秒數；解析不了回 None。"""
    if not updated:
        return None
    try:
        t = dt.datetime.fromisoformat(updated)
    except ValueError:
        return None
    if t.tzinfo is None:
        t = t.replace(tzinfo=TW)
    return ((now or dt.datetime.now(TW)) - t).total_seconds()
# 海外 SKOSQuoteLib（海期；SKOO 是海選不要用）：訂閱格式 "交易所,代碼" 以 # 串接，
# 近月=根碼+0000（2.13.59 實測 FX,SUSDTWD）。交易所字串未公開確認者列候選，
# 啟動時先抓商品清單比對根碼自動組字串，比對不到才用候選第一個並在 diag 留紀錄。
OVERSEAS_INDEX = {
    "ftse":   {"label": "富台指", "roots": ["TWN"], "candidates": ["SGX,TWN0000"]},
    "msci":   {"label": "摩台指", "roots": ["MTW", "FMTW"],
               "candidates": ["HKEX,MTW0000", "EUREX,FMTW0000"]},
    "dxy":    {"label": "美元指數", "roots": ["DX"],
               # 2026-12-21 真機：ICE,DX0000 輪詢 rc=9999 不存在，商品清單
               # 418 列未見 DX；交易所字串可能 ICEUS/NYBOT/CBOT，輪詢逐一試。
               "candidates": ["ICEUS,DX0000", "NYBOT,DX0000", "CBOT,DX0000",
                              "ICE,DX0000", "IFUS,DX0000"]},
    "usdtwd": {"label": "美元/台幣", "roots": ["SUSDTWD"], "candidates": ["FX,SUSDTWD"]},
}
CALL_MONTH = "ABCDEFGHIJKL"
PUT_MONTH = "MNOPQRSTUVWX"


def option_code(root, strike, expiry_date, side, template="{root}{strike}{month_code}{year_digit}"):
    """組台指選擇權商品代碼。root 例：TXO（月選）/ TX4（第 4 週週選）。

    注意：這是期交所代碼格式；群益訂閱代碼若不同，用 config 的
    option_code_template 覆寫，後端訂閱前會逐一驗證、驗不過會列出來。
    """
    y, m, _ = (int(x) for x in expiry_date.split("-"))
    mc = (CALL_MONTH if side == "c" else PUT_MONTH)[m - 1]
    return template.format(root=root, strike=int(strike), month_code=mc,
                           year_digit=str(y)[-1], year=y, month=m, side=side)


def chain_root(chain_code):
    """chain.json 的 code（例 202612W4）→ 商品根碼（TX4）；月選（202701）→ TXO。"""
    code = str(chain_code or "")
    if "W" in code:
        return "TX" + code.split("W")[-1][:1]
    if "F" in code:  # 週五週選 TXU/TXV/TXX/TXY/TXZ
        return "TX" + "UVXYZ"[int(code.split("F")[-1][:1]) - 1]
    return "TXO"


class QuoteStore:
    """thread-safe 報價快照：code -> {price,bid,ask,vol,ref,open,high,low,updated}"""

    def __init__(self):
        self._lock = threading.Lock()
        self._q = {}
        self.status = {"state": "off", "detail": "尚未啟動", "invalid_codes": [],
                       "subscribed": 0, "last_quote_at": None}
        self.listener = None  # 可選 callback(code, q)：盤中 OP 籌碼流估算用
        # 帳戶只讀快照（權益/保證金/部位）：只存記憶體，不寫檔不上傳
        self.account = {"available": False, "state": "off",
                        "detail": "尚未查詢帳戶（只讀，不下單）", "positions": [],
                        "rights": None, "updated_at": None}
        self.klines = {}  # key -> {minute:{bars,...}, daily:{...}} 群益歷史K
        self._kline_refresh_at = 0.0      # 上次按需重抓請求時間（節流）
        self._kline_refresh_pending = False

    def set_account(self, **kw):
        with self._lock:
            self.account.update(kw)

    def put(self, code, q, primary=True):
        """primary=False：備援來源（期交所公開報價）補的值，不算群益最後報價時間、不餵 OP 籌碼流，
        避免群益斷線時被備援資料蓋住而看不出來。"""
        q = dict(q)
        q["updated"] = dt.datetime.now(TW).isoformat(timespec="seconds")
        with self._lock:
            self._q[code] = q
            if primary:
                self.status["last_quote_at"] = q["updated"]
        if primary and self.listener:
            try:
                self.listener(code, q)
            except Exception:  # noqa: BLE001
                pass

    def get(self, code):
        with self._lock:
            q = self._q.get(code)
            return dict(q) if q else None

    def snapshot(self):
        with self._lock:
            return {k: dict(v) for k, v in self._q.items()}

    def set_status(self, **kw):
        with self._lock:
            self.status.update(kw)

    def request_kline_refresh(self, min_interval=120):
        """前端發現分K過舊時按需觸發歷史K重抓（adapter 執行緒消費）。
        節流 min_interval 秒，避免每支手機每30秒輪詢都打群益。"""
        with self._lock:
            now = time.time()
            if now - self._kline_refresh_at < min_interval:
                return False
            self._kline_refresh_at = now
            self._kline_refresh_pending = True
            self._kline_refresh_extras = True   # 混合模式：群益附屬連線（海外K）另外消費一份
            return True

    def consume_kline_refresh(self, slot="main"):
        attr = "_kline_refresh_extras" if slot == "extras" else "_kline_refresh_pending"
        with self._lock:
            pending = getattr(self, attr, False)
            setattr(self, attr, False)
            return pending

    def set_kline(self, key, kind, bars=None, source="", note="", error=""):
        with self._lock:
            slot = self.klines.setdefault(key, {})
            old = slot.get(kind) or {}
            # 重抓失敗/逾時回空陣列時保留舊K棒，不可把整段分K洗掉變空白；
            # error 仍記錄，前端會標分K狀態（2026-12-22 修）。
            slot[kind] = {"bars": bars if bars else old.get("bars", []),
                          "source": source or old.get("source", ""),
                          "note": note, "error": error,
                          "updated": dt.datetime.now(TW).isoformat(timespec="seconds")}

    def kline_snapshot(self):
        import copy
        with self._lock:
            return copy.deepcopy(self.klines)


DOMESTIC_MINUTE_KEYS = ("tx", "taiex", "tpex", "s2330", "s2412")


class CapitalExtrasStore:
    """混合模式（mode=fubon）給群益用的 store 外層。

    富邦負責台指期／選擇權／指數／個股；群益同時連線，只補富邦沒有的：
    海外報價（OS:*）、帳戶權益、群益歷史日K（分K富邦沒抓到才補）。
    - put：只放行 OS:* 代碼，且不算主報價時間（不掩蓋富邦停滯）
    - set_status：寫到 status["capital_extras"]，群益斷線/重連不會蓋掉富邦狀態
    - set_account：照常
    富邦失敗改由群益全接手時 promote()：extras_only=False，之後全部直通。
    """

    def __init__(self, store):
        self._s = store
        self.extras_only = True

    def __getattr__(self, name):          # get/snapshot/kline_snapshot/listener…直接轉給真 store
        return getattr(self._s, name)

    @property
    def status(self):
        return self._s.status

    def put(self, code, q, primary=True):
        if not self.extras_only:
            return self._s.put(code, q, primary)
        if str(code).startswith("OS:"):
            return self._s.put(code, q, primary=False)
        return None                       # 國內報價由富邦負責，群益的丟掉

    def set_status(self, **kw):
        if not self.extras_only:
            return self._s.set_status(**kw)
        cur = dict(self._s.status.get("capital_extras") or {})
        cur.update(kw)
        cur["role"] = "海外報價／帳戶權益／歷史日K"
        cur["at"] = dt.datetime.now(TW).isoformat(timespec="seconds")
        self._s.set_status(capital_extras=cur)

    def set_kline(self, key, kind, bars=None, source="", note="", error=""):
        if self.extras_only and kind == "minute" and key in DOMESTIC_MINUTE_KEYS:
            old = (self._s.klines.get(key) or {}).get("minute") or {}
            if old.get("bars") and "富邦" in (old.get("source") or ""):
                return None               # 富邦分K已在，不用群益的覆蓋
        return self._s.set_kline(key, kind, bars, source=source, note=note, error=error)

    def consume_kline_refresh(self, slot="extras"):
        return self._s.consume_kline_refresh("extras")


def merge_live_chain(chain, store, template="{root}{strike}{month_code}{year_digit}",
                     tx_code="TX00"):
    """把即時報價併進盤後 chain（深拷貝後回傳，不改原資料）。

    有任一即時報價才標 live=True；完全沒有就原樣回傳並標
    live=False、source 加註，給前端退回盤後顯示。
    """
    import copy
    out = copy.deepcopy(chain)
    root = chain_root(out.get("code"))
    expiry = out.get("expiry_date") or ""
    hit = 0
    tx = store.get(tx_code)
    if tx and tx.get("price"):
        out["underlying"] = dict(out.get("underlying") or {})
        out["underlying"]["price"] = tx["price"]
        if tx.get("ref"):
            out["underlying"]["change"] = round(tx["price"] - tx["ref"], 1)
            out["underlying"]["ref"] = tx["ref"]
            out["underlying"]["pct"] = round((tx["price"] - tx["ref"]) / tx["ref"] * 100, 2)
        if tx.get("vol") is not None:
            out["underlying"]["vol"] = tx["vol"]
        hit += 1
    spot = store.get("TSEA")  # 選擇權到期用加權現貨結算：內含價值要用加權算，不是台指期
    if spot and spot.get("price"):
        out["spot"] = {"price": spot["price"], "updated": spot.get("updated")}
    for row in out.get("rows", []):
        for side in ("c", "p"):
            code = option_code(root, row["k"], expiry, side, template)
            q = store.get(code)
            o = row.setdefault(side, {})
            if q and q.get("price") is None and (q.get("bid") is not None or q.get("ask") is not None):
                # 今天還沒成交、只有即時掛單：成交欄留空（不拿昨天結算價冒充今天成交），掛單照即時
                o.update(px=None, last=None, chg=None, pct=None, bid=q.get("bid"), ask=q.get("ask"),
                         live=True, t=q.get("updated"))
                if q.get("src"):
                    o["src"] = q["src"]
                hit += 1
                continue
            if not q or q.get("price") is None:
                o["live"] = False  # 沒收到即時成交價：這格是盤後值，前端要反灰標示
                continue
            o["live"] = True
            o["t"] = q.get("updated")  # 這檔最後一次收到報價的時間，前端判斷停住沒
            if q.get("src"):
                o["src"] = q["src"]          # mis＝期交所公開報價補的（約 5 秒延遲）
            if q.get("trade_time"):
                o["tt"] = q["trade_time"]    # 最後成交時間（期交所才有）
            o["px"] = o["last"] = q["price"]
            if q.get("bid") is not None:
                o["bid"] = q["bid"]
            if q.get("ask") is not None:
                o["ask"] = q["ask"]
            if q.get("vol") is not None:
                o["vol"] = q["vol"]
            if q.get("ref"):
                o["ref"] = q["ref"]
                o["chg"] = round(q["price"] - q["ref"], 1)
                o["pct"] = round(o["chg"] / q["ref"] * 100, 1) if q["ref"] else None
            hit += 1
    out["live"] = hit > 0
    out["live_hits"] = hit
    # 日期標籤一致（2026-12-22 修）：盤後模板的 data_date 是 OI/結算基準日，
    # 即時報價併入後 data_date 必須改成報價日，舊日期移到 oi_date 明標，
    # 不可出現「更新 12/22、資料日期 12/18」互相矛盾、或未平倉被標示範。
    out["oi_date"] = out.get("data_date")
    provider = store.status.get("provider") or "群益 API"   # 富邦模式為「富邦 Neo API」
    if hit:
        out["source"] = f"{provider} 即時報價（本機後端）"
        last = store.status.get("last_quote_at")
        if last:
            try:
                age = (dt.datetime.now(TW) - dt.datetime.fromisoformat(last)).total_seconds()
            except ValueError:
                age = 0
            out["quote_age_sec"] = int(age)
            if age > 300:  # 斷線/收盤後報價停住，不要假裝還在跳
                out["source"] += f"（報價 {last[11:16]} 後未更新，可能是收盤或連線中斷）"
        out["updated"] = dt.datetime.now(TW).isoformat(timespec="seconds")
        out["data_date"] = out["updated"][:10]
        out["eod"] = False
        out["demo"] = False
    else:
        out["source"] = (out.get("source") or "期交所盤後資料") + f"（{provider}即時報價尚未連上，顯示盤後）"
    return out


def parse_kline_row(data):
    """群益 K 線列 'yyyy/MM/dd HH:mm, O, H, L, C, V'（日K無時間）→ bar dict。
    解析不了回 None；空棒（量0且價0）丟棄，量0但有價保留。"""
    if not isinstance(data, str):
        return None
    parts = [x.strip() for x in data.strip().split(",")]
    if len(parts) < 5 or not parts[0] or parts[0].startswith("#"):
        return None
    try:
        o, h, l, c = (float(parts[i]) for i in range(1, 5))
        v = float(parts[5]) if len(parts) > 5 and parts[5] else 0
    except ValueError:
        return None
    if o <= 0 and h <= 0 and l <= 0 and c <= 0:
        return None
    when = parts[0].replace("/", "-")
    return {"d": when, "o": o, "h": h, "l": l, "c": c, "v": v}


def dedupe_bars(bars):
    slot = {}
    for b in bars or []:
        if b and b.get("d"):
            slot[b["d"]] = b
    return [slot[d] for d in sorted(slot)]


class MockAdapter:
    """測試用：把盤後價加小幅跳動當即時報價，source 會標明示範。"""

    def __init__(self, store, chain, template):
        self.store, self.chain, self.template = store, chain, template
        self._stop = threading.Event()

    def start(self):
        self.store.set_status(state="mock", detail="示範模式（mock），不是真實行情")
        # 示範分K/日K：讓前端分K合成與詳情頁在 mock 也能測（標明示範）
        base_day = dt.datetime.now(TW).date()
        for key, base in (("taiex", 39000), ("tx", 39300), ("ftse", 3356),
                          ("msci", 1745), ("tpex", 300.0), ("dxy", 106.0),
                          ("usdtwd", 33.0)):
            daily = [{"d": (base_day - dt.timedelta(days=400 - i)).isoformat(),
                      "o": base + i, "h": base + i + 5, "l": base + i - 5,
                      "c": base + i + 2, "v": 1000 + i} for i in range(400)]
            minute = []
            for day_off in range(5, 0, -1):
                d0 = base_day - dt.timedelta(days=day_off)
                for m in range(0, 300):
                    t = dt.datetime.combine(d0, dt.time(9, 0)) + dt.timedelta(minutes=m)
                    px = base + m * 0.1
                    minute.append({"d": t.strftime("%Y-%m-%d %H:%M"), "o": px,
                                   "h": px + 1, "l": px - 1, "c": px + 0.5, "v": 10})
            self.store.set_kline(key, "daily", daily, source="示範資料（mock）")
            self.store.set_kline(key, "minute", minute, source="示範資料（mock）")
        threading.Thread(target=self._run, daemon=True).start()

    def _run(self):
        import random
        rnd = random.Random(7)
        root, expiry = chain_root(self.chain.get("code")), self.chain.get("expiry_date") or ""
        base = (self.chain.get("underlying") or {}).get("price") or 0
        vols = {}  # mock 累計成交量要會增加，盤中 OP 籌碼流估算才有東西可算（示範用）
        while not self._stop.is_set():
            base += rnd.randint(-8, 8)
            self.store.put("TX00", {"price": base, "bid": base - 1, "ask": base + 1,
                                    "vol": 0, "ref": base})
            self.store.put("MTX00", {"price": base + 5, "bid": base + 4, "ask": base + 6,
                                     "vol": 0, "ref": base})
            self.store.put("TM0000", {"price": base + 55, "bid": base + 54, "ask": base + 56,
                                      "vol": 0, "ref": base})
            for code, px, ref in (("TSEA", base - 320, base - 400), ("OTCA", 300.16, 298.0),
                                  ("OS:ftse", 3356, 3330), ("OS:msci", 1745, 1730),
                                  ("OS:dxy", 106.37, 106.1), ("OS:usdtwd", 33.085, 33.02)):
                self.store.put(code, {"price": px, "ref": ref, "vol": 0})
            for row in self.chain.get("rows", []):
                for side in ("c", "p"):
                    o = row.get(side) or {}
                    if o.get("px") is None:
                        continue
                    px = max(0.1, round(o["px"] * (1 + rnd.uniform(-0.01, 0.01)), 1))
                    code = option_code(root, row["k"], expiry, side, self.template)
                    vols[code] = vols.get(code, o.get("vol") or 0) + rnd.randint(0, 6)
                    # 成交價貼近買或賣價，讓內外盤分類在示範模式也跑得起來
                    bid, ask = max(0.1, px - 0.5), px + 0.5
                    last = ask if rnd.random() < 0.55 else bid
                    self.store.put(code, {"price": last, "bid": bid, "ask": ask,
                                          "vol": vols[code], "ref": o.get("ref")})
            self._stop.wait(2)


def find_skcom_dll(cfg=None, environ=None, exists=os.path.isfile, globber=glob.glob):
    """找 SKCOM.dll：config skcom_dll → 環境變數 SKCOM_DLL → 常見安裝位置。

    位元數要跟 Python 一致（64 位元 Python 用 x64 元件）。
    找不到回 None，不要猜一個不存在的路徑。
    """
    cfg = cfg or {}
    environ = os.environ if environ is None else environ
    for cand in (cfg.get("skcom_dll"), environ.get("SKCOM_DLL")):
        if cand and exists(cand):
            return cand
    arch = "x64" if struct.calcsize("P") * 8 == 64 else "x86"
    patterns = [
        rf"C:\capital-api\**\元件\{arch}\SKCOM.dll",
        rf"C:\SKCOM\{arch}\SKCOM.dll",
        rf"C:\CapitalAPI\**\元件\{arch}\SKCOM.dll",
        os.path.join(os.path.dirname(os.path.abspath(__file__)), "SKCOM.dll"),
    ]
    for pat in patterns:
        hits = sorted(globber(pat, recursive=True)) if "**" in pat else (
            [pat] if exists(pat) else [])
        if hits:
            return hits[-1]  # 路徑排序最後＝版號通常最新
    return None


def create_skcom_objects(comtypes_client, cfg=None, dll_finder=find_skcom_dll,
                         importer=importlib.import_module):
    """建立 SKCenterLib/SKQuoteLib/SKReplyLib，回傳 (center, quote, reply, sk)。

    SKCOM 2.13.59 註冊後登錄裡只有 CLSID、沒有 SKCOM.* ProgID，
    用 ProgID 建立會得到 WinError -2147221005「無效的類別字串」
    （2026-12-20 使用者電腦實測）。官方範例的正確方式是
    comtypes.client.GetModule(SKCOM.dll) 載入 type library，
    再以 coclass + interface 建立。ProgID 仍先試（舊版元件可能有），
    失敗才走 GetModule；sk 為 type library 模組（ProgID 路徑為 None），
    後續取 SKSTOCKLONG 結構要用。
    """
    try:
        center = comtypes_client.CreateObject("SKCOM.SKCenterLib")
        quote = comtypes_client.CreateObject("SKCOM.SKQuoteLib")
        reply = comtypes_client.CreateObject("SKCOM.SKReplyLib")
        order = comtypes_client.CreateObject("SKCOM.SKOrderLib")
        return center, quote, reply, None, order
    except Exception as progid_err:  # noqa: BLE001
        dll = dll_finder(cfg)
        if not dll:
            raise RuntimeError(
                "SKCOM 元件已註冊但無 ProgID，且找不到 SKCOM.dll；"
                "請在 config.json 的 skcom_dll 填 SKCOM.dll 完整路徑"
                f"（ProgID 錯誤：{progid_err}）") from progid_err
        comtypes_client.GetModule(dll)
        sk = importer("comtypes.gen.SKCOMLib")
        center = comtypes_client.CreateObject(sk.SKCenterLib, interface=sk.ISKCenterLib)
        quote = comtypes_client.CreateObject(sk.SKQuoteLib, interface=sk.ISKQuoteLib)
        reply = comtypes_client.CreateObject(sk.SKReplyLib, interface=sk.ISKReplyLib)
        order = comtypes_client.CreateObject(sk.SKOrderLib, interface=sk.ISKOrderLib)
        return center, quote, reply, sk, order


def _call_stock(quote, sk, method, *args):
    """GetStockByIndexLONG/GetStockByNoLONG：官方簽名要帶 SKSTOCKLONG 結構
    當最後參數、回傳 (stock, rc)。有 type library 就照官方簽名，
    沒有才退回舊的無結構呼叫。"""
    fn = getattr(quote, method)
    # 海外 GetStockBy*LONG 要 SKFOREIGNLONG 結構（官方說明 4-5-15/17），
    # 國內要 SKSTOCKLONG；帶錯結構取不到報價。
    struct_name = "SKFOREIGNLONG" if "SKOSQuoteLib" in method else "SKSTOCKLONG"
    if sk is not None and hasattr(sk, struct_name):
        return fn(*args, getattr(sk, struct_name)())
    return fn(*args)


def _get_events(client, obj, sink, sk, label, diag):
    """掛事件：優先帶 gen module 事件介面，失敗退回一般 GetEvents。"""
    iface = None
    if sk is not None:
        names = [n for n in dir(sk) if label in n and "Event" in n]
        diag[f"{label.lower()}_event_interfaces"] = names
        for n in names:
            iface = getattr(sk, n); break
    try:
        if iface is not None:
            conn = client.GetEvents(obj, sink, interface=iface)
            diag[f"{label.lower()}_event"] = f"已註冊(interface={iface.__name__})"
            return conn
        raise TypeError("無事件介面類別")
    except Exception as e:  # noqa: BLE001
        conn = client.GetEvents(obj, sink)
        diag[f"{label.lower()}_event"] = f"已註冊(一般GetEvents；介面式失敗：{e})"
        return conn


def create_overseas_object(comtypes_client, sk=None):
    """建立 SKOSQuoteLib（海外期貨/FX）。ProgID 優先，否則 type library coclass。"""
    try:
        return comtypes_client.CreateObject("SKCOM.SKOSQuoteLib")
    except Exception:
        if sk is None or not hasattr(sk, "SKOSQuoteLib"):
            raise
        iface = getattr(sk, "ISKOSQuoteLib", None)
        return (comtypes_client.CreateObject(sk.SKOSQuoteLib, interface=iface)
                if iface else comtypes_client.CreateObject(sk.SKOSQuoteLib))


def match_overseas_symbols(product_rows):
    """商品清單列（exchange,exchangeName,code,name,...）→ {key: "交易所,代碼"}。

    以根碼比對：code == 根碼+0000（近月）優先，其次 code == 根碼（FX）。
    摩台先找 MTW（港交所，同現卡片水準），只有 FMTW 才用並標記 different=True。
    """
    rows = []
    for r in product_rows or []:
        parts = [p.strip() for p in str(r).split(",")]
        if len(parts) >= 3 and parts[0] and not parts[0].startswith("#"):
            rows.append((parts[0], parts[2], parts[3] if len(parts) > 3 else ""))
    out = {}
    for key, spec in OVERSEAS_INDEX.items():
        for root in spec["roots"]:
            hit = next((x for x in rows if x[1] == root + "0000"), None) or \
                next((x for x in rows if x[1] == root), None)
            if hit:
                out[key] = {"symbol": f"{hit[0]},{hit[1]}", "name": hit[2],
                            "different": key == "msci" and root == "FMTW"}
                break
    return out


def overseas_key_for_symbol(symbol, mapping):
    for key, v in (mapping or {}).items():
        if v.get("symbol") == symbol:
            return key
    code = str(symbol or "").split(",")[-1]
    for key, spec in OVERSEAS_INDEX.items():
        if any(code in (r, r + "0000") for r in spec["roots"]):
            return key
    return None


class CapitalAdapter:
    """Windows + SKCOM 真連線。Linux/macOS 直接回報 unavailable，不假裝連上。"""

    # OnConnection nKind：3002=行情斷線、3021=網路斷線（群益元件說明），收到就自動重連
    LOST_KINDS = (3002, 3021)

    def __init__(self, store, cfg, codes):
        # codes 可以是清單，或回傳清單的函式：函式版每分鐘重讀一次，
        # 週選/月選結算換約（chain.json 換到下一期）時自動改訂新合約，不用重開後端。
        self.store, self.cfg = store, cfg
        self.codes_fn = codes if callable(codes) else (lambda c=list(codes): c)
        self.codes = list(self.codes_fn())
        self.running = False
        self._promote_pending = False

    @property
    def extras_only(self):
        """混合模式附屬連線：不訂國內報價、不跑國內停滯自救，只做海外/帳戶/歷史K。"""
        return bool(getattr(self.store, "extras_only", False))

    def promote(self):
        """富邦失敗：附屬連線改為全功能（訂國內報價），不另開第二個 SKCOM。"""
        if hasattr(self.store, "extras_only"):
            self.store._s.set_status(capital_extras={
                **(self.store._s.status.get("capital_extras") or {}),
                "state": "promoted", "detail": "富邦未連上，群益已接手全部報價"})
            self.store.extras_only = False
        self._promote_pending = True

    def start(self):
        if platform.system() != "Windows":
            self.store.set_status(state="unavailable",
                                  detail="群益 SKCOM 僅支援 Windows；這台不是 Windows，顯示盤後資料")
            return False
        uid = self.cfg.get("capital_id") or os.environ.get("CAPITAL_ID", "")
        pwd = self.cfg.get("capital_password") or os.environ.get("CAPITAL_PASSWORD", "")
        if not uid or not pwd:
            self.store.set_status(state="unconfigured",
                                  detail="尚未填群益帳密（backend/config.json），顯示盤後資料")
            return False
        self.running = True
        threading.Thread(target=self._run_guarded, args=(uid, pwd), daemon=True).start()
        return True

    def _run_guarded(self, uid, pwd):
        try:
            self._run(uid, pwd)
        finally:
            self.running = False   # 執行緒結束（登入失敗等）：富邦備援改開新的全功能群益

    # 以下 COM 流程無法在 Linux 驗證，欄位讀取採防禦式 getattr；
    # 第一次在 Windows 跑若欄位名不同，看 backend.log 的 status detail 調整。
    def _run(self, uid, pwd):
        diag = {"build": "2026-12-20-diag2", "reply_event": "未註冊",
                "quote_event": "未註冊", "on_reply_message_calls": 0,
                "login_rc": None, "return_code_message": "", "last_log": ""}
        self.store.set_status(diag=diag)
        try:
            import pythoncom
            pythoncom.CoInitialize()  # STA：工作執行緒必須先初始化 COM，否則事件註冊可能無效→2017
            diag["com_apartment"] = "STA(CoInitialize)"
        except Exception as e:  # noqa: BLE001
            diag["com_apartment"] = f"CoInitialize 失敗：{e}"
        try:
            import comtypes.client
        except Exception as e:  # noqa: BLE001
            self.store.set_status(state="error",
                                  detail=f"缺 comtypes/pywin32，請先 pip install comtypes pywin32（{e}）")
            return
        store, codes = self.store, self.codes
        try:
            center, quote, reply, sk, order = create_skcom_objects(comtypes.client, self.cfg)
        except Exception as e:  # noqa: BLE001
            self.store.set_status(state="error",
                                  detail=f"SKCOM 元件建立失敗，請確認已註冊 SKCOM.dll（{e}）")
            return

        ready = threading.Event()
        lost = threading.Event()

        # 事件 sink 用一般 class（capfutures 2.13.59 實測範例寫法）；
        # 重點是 sink 與 GetEvents 連線物件都要存變數保活，否則被 GC
        # 回收後事件就斷了，Login 會回 2017
        # （SK_WARNING_REGISTER_REPLYLIB_ONREPLYMESSAGE_FIRST）。
        class ReplySink:
            def OnReplyMessage(self, user_id, msg):
                diag["on_reply_message_calls"] += 1
                return -1  # comtypes 以回傳值對應輸出參數 sConfirmCode

        # 國內歷史K佇列：逐一請求（事件不帶週期，靠 current 對應），
        # 每個請求以 OnKLineComplete("##") 結束（2.13.59 實測）。
        kline_state = {"queue": [], "current": None, "rows": [], "started": 0}

        class QuoteSink:
            def OnConnection(self, kind, code):
                diag["last_on_connection"] = [kind, code]
                if 3003 in (kind, code):  # 實測範例 3003 在第一參數 nKind
                    diag["ready_3003"] = True
                    ready.set()
                    store.set_status(state="connected", detail="行情連線就緒（3003）")
                elif kind in CapitalAdapter.LOST_KINDS:
                    diag["last_disconnect"] = [kind, code,
                                               dt.datetime.now(TW).isoformat(timespec="seconds")]
                    ready.clear()
                    lost.set()

            def OnNotifyQuoteLONG(self, market_no, index):
                try:
                    stock, rc = _call_stock(quote, sk, "SKQuoteLib_GetStockByIndexLONG",
                                            market_no, index)
                except Exception:  # noqa: BLE001
                    return
                q = _stock_to_quote(stock)
                if q and q.get("code"):
                    code = q.pop("code")
                    if q.get("price") is None and q.get("bid") is None and q.get("ask") is None \
                            and (store.get(code) or {}).get("price") is not None:
                        return  # 空快照（逐筆訂閱的代碼快照沒有價格）不可蓋掉已有報價
                    diag["domestic_quote_events"] = diag.get("domestic_quote_events", 0) + 1
                    diag["domestic_last_event_at"] = dt.datetime.now(TW).isoformat(timespec="seconds")
                    store.put(code, q)

            def _tick_target(self, market_no, index):
                """逐筆/五檔事件 → (代碼, 價格除數)。代碼與小數位數用快照取，價格用事件本身的數字。"""
                try:
                    stock, rc = _call_stock(quote, sk, "SKQuoteLib_GetStockByIndexLONG", market_no, index)
                except Exception:  # noqa: BLE001
                    return None, 1
                code = getattr(stock, "bstrStockNo", None) or getattr(stock, "StockNo", None)
                dec = getattr(stock, "sDecimal", 0) or 0
                return (str(code).strip() if code else None), 10 ** int(dec)

            def OnNotifyTicksLONG(self, *a):
                # 逐筆成交（第 1 頁以外的履約價用 RequestTicks 訂）：
                # (市場, 索引, nPtr, 日期, 時間, 毫秒微秒, 買價, 賣價, 成交價, 單量, 是否試撮)
                diag["tick_events"] = diag.get("tick_events", 0) + 1
                if len(a) < 10:
                    return
                code, div = self._tick_target(a[0], a[1])
                if not code:
                    return
                if len(a) > 10 and a[10]:
                    return  # 試撮不算
                px = lambda v: v / div if v and v > 0 else None  # noqa: E731
                old = store.get(code) or {}
                q = {k: old.get(k) for k in ("price", "bid", "ask", "ref", "open", "high", "low", "vol")}
                q.pop("src", None)
                if px(a[8]) is not None:
                    q["price"] = px(a[8])
                if px(a[6]) is not None:
                    q["bid"] = px(a[6])
                if px(a[7]) is not None:
                    q["ask"] = px(a[7])
                if a[9] and old.get("src") != "mis":
                    q["vol"] = (old.get("vol") or 0) + int(a[9])
                t = int(a[4] or 0)
                q["trade_time"] = f"{t // 10000:02d}:{t // 100 % 100:02d}:{t % 100:02d}" if t else None
                diag["domestic_last_event_at"] = dt.datetime.now(TW).isoformat(timespec="seconds")
                store.put(code, q)

            def OnNotifyBest5LONG(self, *a):
                # 逐筆訂閱附帶的最佳五檔：(市場, 索引, 買1價, 買1量, …買5, 延伸買, 賣1價(a[14]), …)
                diag["best5_events"] = diag.get("best5_events", 0) + 1
                if len(a) < 15:
                    return
                code, div = self._tick_target(a[0], a[1])
                try:
                    ticked = far.get("ticked", ())
                except NameError:
                    return
                if not code or code not in ticked:
                    return  # 第 1 頁的代碼由 OnNotifyQuoteLONG 處理
                px = lambda v: v / div if v and v > 0 else None  # noqa: E731
                old = store.get(code) or {}
                bid, ask = px(a[2]), px(a[14])
                if (bid, ask) == (old.get("bid"), old.get("ask")) and old.get("src") != "mis":
                    return
                q = {k: old.get(k) for k in ("price", "bid", "ask", "ref", "open", "high", "low", "vol", "trade_time")}
                q["bid"], q["ask"] = bid, ask
                if old.get("src") == "mis":
                    q["vol"] = old.get("vol")
                store.put(code, q)

            def OnNotifyKLineData(self, *a):
                cur = kline_state.get("current")
                if not cur:
                    return
                for v in a:
                    bar = parse_kline_row(v)
                    if bar:
                        kline_state["rows"].append(bar)

            def OnKLineComplete(self, *a):
                cur = kline_state.get("current")
                if not cur:
                    return
                bars = dedupe_bars(kline_state["rows"])
                store.set_kline(cur["key"], cur["kind"], bars,
                                source=f"群益歷史K（{cur['code']}）",
                                error="" if bars else "群益回傳 0 根（可能無權限或該商品無此週期）")
                diag[f"kline_{cur['key']}_{cur['kind']}_bars"] = len(bars)
                kline_state.update(current=None, rows=[])
                store.set_status(diag=diag)

        def pump():
            # STA 下只用 comtypes PumpEvents 收不到連線事件（2.13.59 實測），
            # 用 pythoncom.PumpWaitingMessages 抽送訊息。
            try:
                import pythoncom
                pythoncom.PumpWaitingMessages()
            except Exception:  # noqa: BLE001
                comtypes.client.PumpWaitingMessages()

        try:
            # 順序不可換：登入前先掛 OnReplyMessage（return -1），
            # 再掛 quote 事件，最後才 Login；sink 與連線物件保活到函式結束。
            reply_sink, quote_sink = ReplySink(), QuoteSink()
            reply_conn = _get_events(comtypes.client, reply, reply_sink, sk, "Reply", diag)
            quote_conn = _get_events(comtypes.client, quote, quote_sink, sk, "Quote", diag)
            self.store.set_status(diag=diag)
            print(f"[diag] 事件註冊 reply={diag['reply_event']} quote={diag['quote_event']}", flush=True)
            rc = center.SKCenterLib_Login(uid, pwd)
            if isinstance(rc, (list, tuple)):
                rc = rc[-1]
            diag["login_rc"] = rc
            for name, key in (("SKCenterLib_GetReturnCodeMessage", "return_code_message"),
                              ("SKCenterLib_GetLastLogInfo", "last_log")):
                try:
                    fn = getattr(center, name)
                    diag[key] = str(fn(rc) if "ReturnCode" in name else fn())[:300]
                except Exception as e:  # noqa: BLE001
                    diag[key] = f"（{name} 不可用：{e}）"
            self.store.set_status(diag=diag)
            print(f"[diag] Login rc={rc} msg={diag['return_code_message']} "
                  f"OnReplyMessage呼叫={diag['on_reply_message_calls']}", flush=True)
            if rc != 0:
                hint = ("（2017=OnReplyMessage 事件未註冊，與帳密無關）" if rc == 2017
                        else "（檢查帳密、憑證、API 同意書）")
                store.set_status(state="error", diag=diag,
                                 detail=f"群益登入失敗，代碼 {rc}{hint}；診斷 {diag}")
                return
            store.set_status(state="logging_in", detail="已登入，建立行情連線中")
            quote.SKQuoteLib_EnterMonitorLONG()
            deadline = time.time() + 30
            while not ready.is_set() and time.time() < deadline:
                pump()  # 等 3003 期間也要抽送訊息，否則事件永遠進不來
                time.sleep(0.05)
            if not ready.is_set():
                store.set_status(state="error", detail="等不到行情就緒事件（3003），檢查憑證與 API 權限")
                return
            # 第 1 頁以外的代碼怎麼訂（2026-12-23 實測舊做法 RequestStocks 第 2 頁完全收不到）：
            # pages＝舊做法；auto＝頁碼 -1 讓群益自動配置；ticks＝逐筆成交 RequestTicks 一檔一頁。
            # 2026-12-23 盤中實測：pages 第2頁 rc=3006、auto(-1) rc=3006，ticks 每檔 rc=0 → 預設 ticks。
            far = {"mode": "ticks", "tick_pages": {}}  # 實測 RequestStocks 第 2 頁回 3006（超過 100 檔），逐筆訂閱 rc=0

            def request_rest(rest):
                out = []
                if not rest:
                    return out
                mode = far["mode"]
                if mode == "pages":
                    for i in range(0, len(rest), SUB_PAGE):
                        r = quote.SKQuoteLib_RequestStocks(2 + i // SUB_PAGE, ",".join(rest[i:i + SUB_PAGE]))
                        out.append(["stocks", 2 + i // SUB_PAGE, repr(r)])
                elif mode == "auto":
                    for i in range(0, len(rest), SUB_PAGE):
                        auto_page = -1  # 群益自動配頁（實測 3006，帳號上限 100 檔；保留作對照）
                        r = quote.SKQuoteLib_RequestStocks(auto_page, ",".join(rest[i:i + SUB_PAGE]))
                        out.append(["stocks", -1, repr(r)])
                elif mode == "ticks":
                    ticked = far.setdefault("ticked", set())
                    want = set(rest[:45])
                    cancel = getattr(quote, "SKQuoteLib_CancelRequestTicks", None)
                    for code in sorted(ticked - want):  # 移回第 1 頁的就退掉逐筆，避免重排時越訂越多
                        try:
                            if cancel:
                                cancel(code)
                        except Exception:  # noqa: BLE001
                            pass
                        ticked.discard(code)
                        far.setdefault("pages", {}).pop(code, None)
                    for code in rest[:45]:
                        if far.get("tick_full") and code not in ticked:
                            continue
                        if code in ticked and not far.get("force"):
                            continue
                        try:
                            used = set(far.setdefault("pages", {}).values())
                            free = [p for p in range(10, 40) if p not in used]  # 實測頁碼 40 起回 3027
                            if not free:
                                out.append(["ticks", code, "沒有空頁"]); continue
                            r = quote.SKQuoteLib_RequestTicks(free[0], code)
                            ok = (r[-1] if isinstance(r, (list, tuple)) else r) == 0
                        except Exception as e:  # noqa: BLE001
                            r, ok = f"例外 {e}", False
                        if not ok and "3027" in str(r):
                            far["tick_full"] = True  # 實測：逐筆訂閱額度很小（約 4 檔），滿了就不再每次重試
                            out.append(["ticks", code, repr(r)]); break
                        if ok:
                            ticked.add(code)
                            far["pages"][code] = free[0]
                        out.append(["ticks", code, repr(r)])
                    diag["ticked"] = len(ticked)
                return out

            def subscribe(code_list, note="", grace=True):
                """驗代碼後訂閱；頁碼每次都從 1 開始，重訂時覆蓋舊頁。"""
                valid, invalid = [], []
                for code in code_list:
                    try:
                        _s, rc = _call_stock(quote, sk, "SKQuoteLib_GetStockByNoLONG", code)
                        (valid if rc == 0 else invalid).append(code)
                    except Exception:  # noqa: BLE001
                        invalid.append(code)
                rcs = []
                rest = valid[SUB_PAGE:]
                r = quote.SKQuoteLib_RequestStocks(1, ",".join(valid[:SUB_PAGE]))  # 清單已價平優先排序
                rcs.append(["stocks", 1, repr(r)])
                rcs += request_rest(rest)
                page = 1 + (1 if rest else 0)
                diag["subscribe_rcs"] = rcs[:12]
                self.page1 = set(valid[:SUB_PAGE])
                diag["subscribe_pages"] = page - 1
                ks = sorted({int(m.group(1)) for c in valid[:SUB_PAGE] for m in [OPT_CODE_RE.match(c)] if m})
                diag["subscribe_page1_strikes"] = f"{ks[0]}-{ks[-1]}" if ks else ""
                if grace:  # 停滯重訂閱不重置計時，否則永遠走不到重連那一步
                    diag["domestic_last_event_at"] = dt.datetime.now(TW).isoformat(timespec="seconds")
                diag["vix_candidates"] = {"valid": [c for c in valid if c in DOMESTIC_VIX_CANDIDATES],
                                          "invalid": [c for c in invalid if c in DOMESTIC_VIX_CANDIDATES]}
                invalid = [c for c in invalid if c not in DOMESTIC_VIX_CANDIDATES]
                store.set_status(state="subscribed", subscribed=len(valid), invalid_codes=invalid,
                                 detail=f"已訂閱 {len(valid)} 檔" + (f"，{len(invalid)} 檔代碼驗證不過" if invalid else "")
                                 + note)
                return valid

            # ---- 海外 SKOSQuoteLib：富台/摩台/美元指數/美元台幣 ----
            # 與國內同程序並行（2.13.59 實測可行）；失敗不影響國內，
            # diag 留紀錄、前端該項標延遲。只訂閱報價，不下單。
            def start_overseas():
                state = {"symbols": {}, "products": [], "ready": False, "subscribed": False,
                         "kqueue": [], "kcurrent": None, "krows": [], "kstarted": 0,
                         "klast_row": 0}
                try:
                    osq = create_overseas_object(comtypes.client, sk)
                except Exception as e:  # noqa: BLE001
                    diag["overseas_error"] = f"SKOSQuoteLib 建立失敗：{e}"
                    store.set_status(diag=diag)
                    return state
                state["obj"] = osq
                diag["overseas_methods"] = [n for n in dir(osq) if not n.startswith("_")][:80]

                def os_subscribe():
                    if state["subscribed"]:
                        return
                    mapping = match_overseas_symbols(state["products"])
                    for key, spec in OVERSEAS_INDEX.items():
                        if key not in mapping:
                            mapping[key] = {"symbol": spec["candidates"][0], "name": "",
                                            "different": key == "msci" and "FMTW" in spec["candidates"][0],
                                            "guessed": True}
                    state["symbols"] = mapping
                    diag["overseas_symbols"] = mapping
                    # 官方說明 4-5-6：方法名 SKOSQuoteLib_RequestStocks、
                    # psPageNo 固定帶 1。舊版少了 SKOSQuoteLib_ 前綴且頁號 -1，
                    # 方法不存在直接 AttributeError，海外四項從未訂閱成功。
                    # 逐檔訂閱：一檔壞代碼/未簽同意書（rc=1074）不能毒死整批
                    # （2026-12-21 真機：ICEUS,DX0000 需同意書，整批回 1074
                    # 連富台/摩台/美元台幣都沒訂到）。
                    fn = getattr(osq, "SKOSQuoteLib_RequestStocks", None) \
                        or getattr(osq, "RequestStocks")
                    ok_keys = []
                    for key, v in mapping.items():
                        cands = [v["symbol"]]
                        if v.get("guessed"):
                            cands += [c for c in OVERSEAS_INDEX[key]["candidates"]
                                      if c != v["symbol"]]
                        for cand in cands:
                            try:
                                rc = fn(1, cand)
                                rc = rc[-1] if isinstance(rc, (list, tuple)) else rc
                            except Exception as e:  # noqa: BLE001
                                diag[f"overseas_request_{key}_error"] = str(e)[:200]
                                continue
                            diag[f"overseas_request_{key}_rc"] = rc
                            diag[f"overseas_request_{key}_sym"] = cand
                            if rc == 0:
                                v.update(symbol=cand, guessed=False)
                                ok_keys.append(key)
                                break
                            if rc == 1074:
                                # 商品存在但需簽同意書：記下來給前端白話說明
                                diag.setdefault("overseas_agreement_keys", [])
                                if key not in diag["overseas_agreement_keys"]:
                                    diag["overseas_agreement_keys"].append(key)
                                v.update(symbol=cand, guessed=False,
                                         agreement=True)
                                break
                    diag["overseas_request_syms"] = "#".join(
                        v["symbol"] for v in mapping.values())
                    diag["overseas_subscribed_keys"] = ok_keys
                    state["subscribed"] = bool(ok_keys)
                    if ok_keys and state.get("kline_queue_fn"):
                        state["kline_queue_fn"]()
                    if ok_keys:
                        diag.pop("overseas_error", None)
                    store.set_status(diag=diag)

                state["subscribe_fn"] = os_subscribe

                def os_put(symbol, stock):
                    q = _stock_to_quote(stock) if not isinstance(stock, dict) else stock
                    if not q or q.get("price") is None:
                        return False
                    key = overseas_key_for_symbol(symbol or q.get("code"), state["symbols"])
                    if key:
                        q.pop("code", None)
                        q["symbol"] = symbol or q.get("symbol")
                        store.put("OS:" + key, q)
                        diag.setdefault("overseas_live_keys", [])
                        if key not in diag["overseas_live_keys"]:
                            diag["overseas_live_keys"] = sorted(
                                diag["overseas_live_keys"] + [key])
                            store.set_status(diag=diag)
                        return True
                    return False

                def os_queue_klines():
                    if state["kqueue"] or state.get("kcurrent"):
                        return
                    today = dt.datetime.now(TW).date()
                    for key, v in (state.get("symbols") or {}).items():
                        sym = v.get("symbol")
                        if not sym:
                            continue
                        state["kqueue"].append(
                            {"key": key, "code": sym, "kind": "daily", "type": 1,
                             "from": today - dt.timedelta(days=1600), "to": today})
                        state["kqueue"].append(
                            {"key": key, "code": sym, "kind": "minute", "type": 0,
                             "from": today - dt.timedelta(days=45), "to": today})

                def os_next_kline():
                    # 海外K線無結束事件：有資料且4秒沒新列、或60秒逾時就結算
                    cur = state.get("kcurrent")
                    if cur:
                        idle = time.time() - max(state["klast_row"], state["kstarted"])
                        if (state["krows"] and idle > 4) or time.time() - state["kstarted"] > 30:
                            bars = dedupe_bars(state["krows"])
                            store.set_kline(cur["key"], cur["kind"], bars,
                                            source=f"群益海外歷史K（{cur['code']}）",
                                            error="" if bars else
                                            "群益海外歷史K無回傳（可能需同意書或商品無此週期）")
                            diag[f"kline_{cur['key']}_{cur['kind']}_bars"] = len(bars)
                            state.update(kcurrent=None, krows=[])
                            store.set_status(diag=diag)
                        return
                    if not state["kqueue"]:
                        return
                    job = state["kqueue"].pop(0)
                    fn = getattr(osq, "SKOSQuoteLib_RequestKLineByDate", None)
                    if not fn:
                        store.set_kline(job["key"], job["kind"], [],
                                        error="群益元件無 SKOSQuoteLib_RequestKLineByDate 方法")
                        return
                    state.update(kcurrent=job, krows=[], kstarted=time.time(),
                                 klast_row=0)
                    fi, ti = (int(job["from"].strftime("%Y%m%d")),
                              int(job["to"].strftime("%Y%m%d")))
                    fs, ts = job["from"].strftime("%Y%m%d"), job["to"].strftime("%Y%m%d")
                    rc = None
                    fsl, tsl = (job["from"].strftime("%Y/%m/%d"),
                                job["to"].strftime("%Y/%m/%d"))
                    tries = []
                    # 真機簽名：(code, type, from字串, to字串, sMinuteNumber整數)
                    for args in ((job["code"], job["type"], fsl, tsl, 1),
                                 (job["code"], job["type"], fs, ts, 1),
                                 (job["code"], job["type"], fsl, tsl, 0)):
                        try:
                            rc = fn(*args)
                            rc = rc[-1] if isinstance(rc, (list, tuple)) else rc
                        except Exception as e:  # noqa: BLE001
                            rc = f"例外 {e}"
                        tries.append(f"{len(args)}args:{rc}")
                        if rc == 0:
                            diag[f"kline_{job['key']}_{job['kind']}_args"] = len(args)
                            break
                    diag[f"kline_{job['key']}_{job['kind']}_tries"] = tries
                    diag[f"kline_{job['key']}_{job['kind']}_rc"] = rc
                    store.set_status(diag=diag)
                    if rc != 0:
                        store.set_kline(job["key"], job["kind"], [],
                                        error=f"群益海外歷史K請求被拒 rc={rc} tries={tries}（1074=需簽同意書）")
                        state.update(kcurrent=None, krows=[])

                state["kline_next_fn"] = os_next_kline
                state["kline_queue_fn"] = os_queue_klines

                def os_poll():
                    """輪詢備援：訂閱後每幾秒用 GetStockByNoLONG 主動取快照，
                    事件沒進來也拿得到價；同時是訂閱當下的初始快照。"""
                    if not state.get("subscribed"):
                        return
                    got = []
                    for key, v in (state.get("symbols") or {}).items():
                        sym = v.get("symbol") or ""
                        # 猜測代碼（商品清單沒對到）逐一試候選交易所字串，
                        # 成功就記住並補訂閱，之後事件也會進來。
                        cands = [sym]
                        if v.get("guessed"):
                            cands += [c for c in OVERSEAS_INDEX[key]["candidates"]
                                      if c != sym]
                        for cand in cands:
                            if not cand:
                                continue
                            try:
                                stock, rc = _call_stock(
                                    osq, sk, "SKOSQuoteLib_GetStockByNoLONG", cand)
                                if rc == 0 and os_put(cand, stock):
                                    got.append(key)
                                    if cand != sym:
                                        v.update(symbol=cand, guessed=False)
                                        diag["overseas_symbols"] = state["symbols"]
                                        try:
                                            fn = getattr(
                                                osq, "SKOSQuoteLib_RequestStocks")
                                            fn(1, cand)
                                        except Exception:  # noqa: BLE001
                                            pass
                                    break
                                diag[f"overseas_poll_{key}_rc"] = rc
                                diag[f"overseas_poll_{key}_tried"] = cand
                            except Exception as e:  # noqa: BLE001
                                diag[f"overseas_poll_{key}_error"] = str(e)[:200]
                    if got:
                        diag["overseas_poll_ok"] = sorted(set(got))
                        diag["overseas_last_poll_at"] = dt.datetime.now(TW).isoformat(
                            timespec="seconds")
                    store.set_status(diag=diag)

                state["poll_fn"] = os_poll

                class OverseasSink:
                    def OnConnect(self, *a):
                        diag["overseas_on_connect"] = list(a)
                        state["ready"] = True
                        # 先抓商品清單比對交易所字串；抓不到就直接用候選訂閱
                        # 官方說明 4-5-4：SKOSQuoteLib_RequestOverseaProducts，
                        # 商品列由 OnOverseaProducts 事件回傳。
                        for name in ("SKOSQuoteLib_RequestOverseaProducts",
                                     "RequestOverseaProducts", "GetProductList"):
                            fn = getattr(osq, name, None)
                            if fn:
                                try:
                                    fn(); diag["overseas_product_fn"] = name; break
                                except Exception as e:  # noqa: BLE001
                                    diag["overseas_product_error"] = str(e)[:200]
                        # 完整商品檔（含下單代碼，說明 4-5-9）也抓，列由
                        # OnOverseaProductsDetail 回傳，格式可能不同只供 diag 比對
                        try:
                            fn = getattr(osq, "SKOSQuoteLib_GetOverseaProductDetail",
                                         None)
                            if fn:
                                diag["overseas_detail_rc"] = fn(1)
                        except Exception as e:  # noqa: BLE001
                            diag["overseas_detail_error"] = str(e)[:200]
                        # 商品列以事件陸續進來；主迴圈 5 秒後若還沒訂閱就用已收到的比對
                        state["subscribe_at"] = time.time() + 5
                        store.set_status(diag=diag)

                    OnConnection = OnConnect

                    def _product_row(self, *a):
                        for v in a:
                            if isinstance(v, str) and "," in v:
                                for line in v.replace("\r", "\n").split("\n"):
                                    line = line.strip()
                                    if not line or "," not in line:
                                        continue
                                    if line.startswith("##"):
                                        os_subscribe()
                                    else:
                                        state["products"].append(line)
                        diag["overseas_product_rows"] = len(state["products"])
                        # 留樣本列供除錯商品列格式（不含帳戶資料）
                        diag["overseas_product_sample"] = state["products"][:3]
                        diag["overseas_product_hits"] = [
                            r for r in state["products"]
                            if (r.split(",")[2:3] and r.split(",")[2] in
                                ("TWN0000", "MTW0000", "FMTW0000", "DX0000",
                                 "SUSDTWD"))
                            or "美元" in r][:20]

                    # 官方事件名（說明 4-5-b/d）
                    OnOverseaProducts = _product_row
                    OnOverseaProductsDetail = _product_row
                    OnProduct = _product_row
                    OnNotifyProduct = _product_row
                    OnProductList = _product_row
                    OnNotifyProductList = _product_row

                    def _quote(self, *a):
                        # 官方說明 4-5-e：OnNotifyQuoteLONG(nIndex) 只有一個參數，
                        # 用 SKOSQuoteLib_GetStockByIndexLONG(nIndex, SKFOREIGNLONG) 取價。
                        # 舊版要求兩個 int 參數，事件進來也直接丟掉。
                        try:
                            diag["overseas_quote_events"] = \
                                diag.get("overseas_quote_events", 0) + 1
                            for v in a:
                                if hasattr(v, "sDecimal") or hasattr(v, "nClose"):
                                    os_put(None, v); return
                            ints = [x for x in a if isinstance(x, int)]
                            if ints:
                                index = ints[-1]  # 單參數=index；雙參數(market,index)取後者
                                stock, _rc = _call_stock(
                                    osq, sk, "SKOSQuoteLib_GetStockByIndexLONG", index)
                                if isinstance(stock, (list, tuple)):
                                    stock = stock[0]
                                os_put(None, stock); return
                            sym = next((x for x in a if isinstance(x, str) and "," in x), None)
                            if sym:
                                stock, _rc = _call_stock(
                                    osq, sk, "SKOSQuoteLib_GetStockByNoLONG", sym)
                                if isinstance(stock, (list, tuple)):
                                    stock = stock[0]
                                os_put(sym, stock); return
                        except Exception as e:  # noqa: BLE001
                            diag["overseas_quote_error"] = str(e)[:200]

                    OnNotifyQuote = _quote
                    OnNotifyQuoteLONG = _quote
                    OnQuote = _quote
                    OnNotifyStock = _quote

                    def _kline(self, *a):
                        diag["os_kline_raw_sample"] = [str(x)[:120] for x in a]
                        if not state.get("kcurrent"):
                            return
                        for v in a:
                            bar = parse_kline_row(v)
                            if bar:
                                state["krows"].append(bar)
                                state["klast_row"] = time.time()

                    OnNotifyKLineData = _kline
                    OnNotifyOSKLineData = _kline
                    OnOSKLineData = _kline
                    OnKLineData = _kline
                    OnNotifyKLine = _kline

                try:
                    sink = OverseasSink()
                    conn = _get_events(comtypes.client, osq, sink, sk, "OSQuote", diag)
                    state["keepalive"] = (sink, conn)
                    for name in ("SKOSQuoteLib_EnterMonitorLONG", "EnterMonitorLONG",
                                 "SKOSQuoteLib_EnterMonitor", "EnterMonitor"):
                        fn = getattr(osq, name, None)
                        if fn:
                            diag["overseas_enter_rc"] = fn()
                            diag["overseas_enter_fn"] = name
                            break
                    else:
                        diag["overseas_error"] = "找不到 EnterMonitor 方法"
                except Exception as e:  # noqa: BLE001
                    diag["overseas_error"] = f"海外連線失敗：{e}"
                store.set_status(diag=diag)
                return state

            if self.extras_only:
                # 混合模式：國內報價富邦負責，群益只保留連線做海外/帳戶/歷史K
                store.set_status(state="connected",
                                 detail="群益附屬連線就緒（只負責海外報價／帳戶權益／歷史日K）")
            else:
                self._promote_pending = False
                subscribe(self.codes)
            overseas = start_overseas()

            # 國內歷史K：加權/櫃買/台積電/中華電信/台指期 日K（補長歷史）＋分K（前端合成5-180分）
            def queue_domestic_klines():
                today = dt.datetime.now(TW).date()
                jobs = []
                for key, code, session in (("taiex", "TSEA", 1), ("tpex", "OTCA", 1),
                                           ("s2330", "2330", 1), ("s2412", "2412", 1),
                                           ("tx", self.cfg.get("tx_code", "TX00"), 0)):
                    jobs.append({"key": key, "code": code, "kind": "daily", "type": 4,
                                 "session": session,
                                 "from": today - dt.timedelta(days=1600), "to": today})
                    jobs.append({"key": key, "code": code, "kind": "minute", "type": 0,
                                 "session": session,
                                 "from": today - dt.timedelta(days=45), "to": today})
                kline_state["queue"] = jobs

            def next_domestic_kline():
                if kline_state.get("current") or not kline_state["queue"]:
                    return
                job = kline_state["queue"].pop(0)
                fn = getattr(quote, "SKQuoteLib_RequestKLineAMByDate", None) \
                    or getattr(quote, "RequestKLineAMByDate", None)
                if not fn:
                    store.set_kline(job["key"], job["kind"], [],
                                    error="群益元件無 RequestKLineAMByDate 方法")
                    return
                kline_state.update(current=job, rows=[], started=time.time())
                rc = None
                for frm, to in ((int(job["from"].strftime("%Y%m%d")),
                                 int(job["to"].strftime("%Y%m%d"))),
                                (job["from"].strftime("%Y%m%d"),
                                 job["to"].strftime("%Y%m%d"))):
                    try:
                        rc = fn(job["code"], job["type"], 1, job["session"], frm, to, 1)
                        rc = rc[-1] if isinstance(rc, (list, tuple)) else rc
                    except Exception as e:  # noqa: BLE001
                        rc = f"例外 {e}"
                    if rc == 0:
                        break
                diag[f"kline_{job['key']}_{job['kind']}_rc"] = rc
                store.set_status(diag=diag)
                if rc != 0:
                    store.set_kline(job["key"], job["kind"], [],
                                    error=f"群益歷史K請求被拒 rc={rc}（9999=代碼不存在或無權限）")
                    kline_state.update(current=None, rows=[])

            queue_domestic_klines()
            # 歷史K不能只在開機抓一次（2026-12-22 實測：後端開機後沒重抓，
            # 台指期分K停在前一日13:45，夜盤與今日日盤整段缺席）：日盤+夜盤
            # 交易時段每10分鐘重抓、收盤空檔補抓定版、海外K平日每10分鐘重抓，
            # 前端發現過舊還可按需觸發。queue 空了才排，不打斷進行中請求。
            kline_refresh = {"next_at": time.time() + 600,
                             "os_next_at": time.time() + 600,
                             "after_close_done": ""}
            reconnect = {"attempts": 0, "next_at": 0.0}

            def try_reconnect():
                """斷線後重新進入行情監控並重訂閱；失敗就退避重試（15 秒起、最多 5 分鐘）。"""
                n = reconnect["attempts"] + 1
                store.set_status(state="reconnecting", detail=f"行情斷線，自動重連中（第 {n} 次）")
                try:
                    quote.SKQuoteLib_LeaveMonitor()
                except Exception:  # noqa: BLE001
                    pass
                t_end = time.time() + 1
                while time.time() < t_end:
                    pump(); time.sleep(0.05)
                lost.clear(); ready.clear()
                far["ticked"] = set(); far["pages"] = {}; far["tick_full"] = False  # 重連後逐筆訂閱全部重來
                try:
                    quote.SKQuoteLib_EnterMonitorLONG()
                except Exception as e:  # noqa: BLE001
                    diag["reconnect_error"] = str(e)[:200]
                t_end = time.time() + 30
                while not ready.is_set() and time.time() < t_end:
                    pump(); time.sleep(0.05)
                if ready.is_set() and not lost.is_set():
                    reconnect["attempts"] = 0
                    diag["last_reconnect_ok"] = dt.datetime.now(TW).isoformat(timespec="seconds")
                    if self.extras_only:
                        store.set_status(state="connected", detail="群益附屬連線已自動重連")
                    else:
                        subscribe(self.codes, note="（斷線後已自動重連）")
                    queue_domestic_klines()  # 重連後分K可能缺一段，立刻補抓
                    if overseas.get("kline_queue_fn"):
                        overseas["kline_queue_fn"]()
                    return
                lost.set()
                reconnect["attempts"] = n
                wait = min(300, 15 * 2 ** (n - 1))
                reconnect["next_at"] = time.time() + wait
                store.set_status(state="reconnecting",
                                 detail=f"行情斷線，第 {n} 次重連沒成功，{wait} 秒後再試")

            stale_state = {"stage": 0, "last_action": 0.0}

            index_poll_state = {"last": 0.0}

            def index_stale_poll():
                """加權/櫃買單獨停滯自救：台指期事件正常時全域偵測不會觸發，
                但 TSEA/OTCA 可能單獨凍結（2026-12-21 13:33停滯、台指期正常）。
                日盤時段內任一指數 >60秒沒更新：輪詢快照（價/量有變才寫入，
                不假裝更新）＋重訂閱該代碼。"""
                now = dt.datetime.now(TW)
                mins = now.hour * 60 + now.minute
                if now.weekday() >= 5 or not (8 * 60 + 40 <= mins <= 13 * 60 + 35):
                    return
                if time.time() - index_poll_state["last"] < 60:
                    return
                stale_codes = []
                for code in DOMESTIC_INDEX_CODES:
                    q = store.get(code) or {}
                    age = quote_age_sec(q.get("updated"))
                    if q.get("price") is not None and age is not None and age > 60:
                        stale_codes.append(code)
                if not stale_codes:
                    return
                index_poll_state["last"] = time.time()
                diag["index_stale_codes"] = stale_codes
                diag["index_stale_at"] = now.isoformat(timespec="seconds")
                for code in stale_codes:
                    try:
                        stock, rc = _call_stock(quote, sk,
                                                "SKQuoteLib_GetStockByNoLONG", code)
                        q = _stock_to_quote(stock) if rc == 0 else None
                    except Exception:  # noqa: BLE001
                        q = None
                    if q and q.get("price") is not None:
                        old_q = store.get(code) or {}
                        if (q["price"], q.get("vol")) != (old_q.get("price"), old_q.get("vol")):
                            q.pop("code", None)
                            store.put(code, q)
                            diag[f"index_poll_{code}"] = "updated"
                        else:
                            diag[f"index_poll_{code}"] = "same"
                try:
                    quote.SKQuoteLib_RequestStocks(9, ",".join(stale_codes))
                except Exception as e:  # noqa: BLE001
                    diag["index_resub_error"] = str(e)[:200]
                store.set_status(diag=diag)

            opt_poll_state = {"last": 0.0, "resub": 0.0}

            def option_stale_poll():
                """個別選擇權代碼停住自救（2026-12-23 真機：37,950～38,150 停在 06:32 開機快照、
                37,450～37,900 從沒收到報價，台指期卻正常跳）。日盤/夜盤時段內台指期 15 秒內有更新、
                價平最近 30 個履約價有代碼 90 秒沒更新：抓快照（價/量/買賣有變才寫入，不用舊值假裝更新），
                同一批代碼每 2 分鐘最多重訂一次（第 8 頁，不覆蓋主訂閱頁）。"""
                if not in_domestic_session() or lost.is_set() or not ready.is_set():
                    return
                if time.time() - opt_poll_state["last"] < 30:
                    return
                tx_age = quote_age_sec((store.get(self.codes[0]) or {}).get("updated")) if self.codes else None
                if tx_age is None or tx_age > 15:
                    return
                opt_poll_state["last"] = time.time()
                core = [c for c in self.codes if OPT_CODE_RE.match(c)][:OPT_CORE]
                stale = []
                for code in core:
                    cq = store.get(code) or {}
                    age = quote_age_sec(cq.get("updated"))
                    if age is None or age > 90 or cq.get("src") == "mis":  # 期交所備援補的不算群益有在跳
                        stale.append(code)
                diag["option_stale"] = len(stale)
                diag["option_stale_at"] = dt.datetime.now(TW).isoformat(timespec="seconds")
                # 第 2 頁之後（離價平遠的履約價）收不到即時跳動：每輪輪流抓 20 檔快照，約 1～2 分鐘輪完一圈
                page1 = getattr(self, "page1", set())
                far = [c for c in self.codes if OPT_CODE_RE.match(c) and c not in page1]
                if far:
                    i = opt_poll_state.get("far_i", 0) % len(far)
                    batch = (far[i:] + far[:i])[:20]
                    opt_poll_state["far_i"] = i + 20
                else:
                    batch = []
                diag["option_far"] = len(far)
                changed = 0
                for code in stale[:40] + batch:
                    try:
                        stock, rc = _call_stock(quote, sk, "SKQuoteLib_GetStockByNoLONG", code)
                        q = _stock_to_quote(stock) if rc == 0 else None
                    except Exception:  # noqa: BLE001
                        q = None
                    if not q or (q.get("price") is None and q.get("bid") is None):
                        continue
                    old_q = store.get(code) or {}
                    key = lambda d: (d.get("price"), d.get("bid"), d.get("ask"), d.get("vol"))
                    if key(q) != key(old_q):
                        q.pop("code", None)
                        store.put(code, q)
                        changed += 1
                diag["option_poll_changed"] = changed
                # 價平附近（第 1 頁）停住才重訂第 1 頁，每 2 分鐘最多一次；不另開頁（實測第 2 頁起收不到）
                if stale and time.time() - opt_poll_state["resub"] > 120:
                    opt_poll_state["resub"] = time.time()
                    diag["option_resub_at"] = dt.datetime.now(TW).isoformat(timespec="seconds")
                    try:
                        subscribe(self.codes, note="（價平附近報價停住，已重訂）", grace=False)
                    except Exception as e:  # noqa: BLE001
                        diag["option_resub_error"] = str(e)[:200]
                store.set_status(diag=diag)

            def domestic_stale_check():
                """國內事件停滯自救（2026-12-21 真機：11:01 起國內報價凍結、
                海外輪詢正常、無斷線事件，畫面停在舊價 37 分鐘）。
                時段內 45 秒無國內事件：先重訂閱＋輪詢關鍵代碼（只在價/量
                有變時寫入，不用舊快照假裝更新）；再 45 秒仍無事件就走
                既有重連（LeaveMonitor→EnterMonitorLONG→重訂閱）。"""
                if not in_domestic_session() or lost.is_set() or not ready.is_set():
                    return
                age = quote_age_sec(diag.get("domestic_last_event_at"))
                if age is None or age < 45:
                    stale_state["stage"] = 0
                    return
                now_t = time.time()
                if now_t - stale_state["last_action"] < 45:
                    return
                stale_state["last_action"] = now_t
                diag["domestic_stale_age_sec"] = int(age)
                diag["domestic_stale_at"] = dt.datetime.now(TW).isoformat(timespec="seconds")
                if stale_state["stage"] == 0:
                    stale_state["stage"] = 1
                    diag["domestic_stale_action"] = "resubscribe+poll"
                    store.set_status(diag=diag, detail="國內報價停滯，自動重訂閱中")
                    for code in [self.cfg.get("tx_code", "TX00")] + DOMESTIC_INDEX_CODES:
                        try:
                            stock, rc = _call_stock(quote, sk,
                                                    "SKQuoteLib_GetStockByNoLONG", code)
                            q = _stock_to_quote(stock) if rc == 0 else None
                        except Exception:  # noqa: BLE001
                            q = None
                        if q and q.get("price") is not None:
                            old_q = store.get(code) or {}
                            if (q["price"], q.get("vol")) != (old_q.get("price"), old_q.get("vol")):
                                q.pop("code", None)
                                store.put(code, q)
                    subscribe(self.codes, note="（國內報價停滯自動重訂閱）", grace=False)
                else:
                    stale_state["stage"] = 0
                    diag["domestic_stale_action"] = "reconnect"
                    store.set_status(diag=diag, detail="國內報價停滯，自動重連中")
                    reconnect["next_at"] = 0.0
                    lost.set()

            def refresh_codes():
                """換約檢查：chain.json 換到下一期就改訂新合約。"""
                try:
                    new = list(self.codes_fn())
                except Exception as e:  # noqa: BLE001
                    diag["codes_refresh_error"] = str(e)[:200]
                    return
                # 價平移動：最近 30 個履約價有不在第 1 頁的就重訂（第 2 頁收不到即時跳動）
                core = [c for c in new if OPT_CODE_RE.match(c)][:OPT_CORE]
                page1 = getattr(self, "page1", None)
                drift = bool(page1) and not set(core) <= page1
                if new and drift and set(new) == set(self.codes):
                    self.codes = new
                    diag["codes_reordered_at"] = dt.datetime.now(TW).isoformat(timespec="seconds")
                    if ready.is_set() and not lost.is_set():
                        subscribe(new, note="（價平移動，已重排訂閱）", grace=False)
                    return
                if new and set(new) != set(self.codes):
                    self.codes = new
                    diag["codes_refreshed_at"] = dt.datetime.now(TW).isoformat(timespec="seconds")
                    if ready.is_set() and not lost.is_set():
                        subscribe(new, note="（已換到新一期合約）")

            # ---- 帳戶只讀查詢（權益/保證金/部位）：絕不呼叫任何下單函式 ----
            # 官方順序：Initialize → ReadCertByID → GetUserAccount（OnAccount）
            # → SKReplyLib_ConnectByID 等 OnComplete → GetFutureRights/GetOpenInterestGW
            from account import (CERT_CODES, CERT_HINT, parse_account_data,
                                 parse_future_rights, parse_open_interest)
            acct = {"full": None, "rights_rows": [], "pos_rows": [],
                    "complete": threading.Event(), "querying": False}

            class OrderSink:
                def OnAccount(self, login_id, data):
                    a = parse_account_data(data)
                    if a and not acct["full"]:
                        acct["full"] = a

                def OnFutureRights(self, data):
                    r = parse_future_rights(data)
                    if r:
                        acct["rights_rows"].append(r)

                def OnFutureRightsStatus(self, status, msg):
                    diag["rights_status"] = [status, str(msg)[:120]]

                def OnOpenInterest(self, data):
                    r = parse_open_interest(data)
                    if r:
                        acct["pos_rows"].append(r)

                def OnOpenInterestJson(self, data):
                    pass  # 逐筆 OnOpenInterest 已足夠，避免重複

                def OnOpenInterestGWStatus(self, status, msg):
                    diag["oi_status"] = [status, str(msg)[:120]]

            class ReplyAcctSink:
                def OnReplyMessage(self, user_id, msg):
                    return -1

                def OnComplete(self, login_id):
                    acct["complete"].set()

                def OnSolaceReplyConnection(self, login_id, err):
                    diag["reply_conn_err"] = err

            def _rc(v):
                return v[-1] if isinstance(v, (list, tuple)) else v

            def account_init():
                try:
                    order_sink = OrderSink()
                    order_conn = _get_events(comtypes.client, order, order_sink, sk, "Order", diag)
                    acct["keepalive"] = (order_sink, order_conn)
                    rc = _rc(order.SKOrderLib_Initialize())
                    diag["order_init_rc"] = rc
                    if rc != 0:
                        store.set_account(state="error", detail=f"帳戶初始化失敗代碼 {rc}。{CERT_HINT}")
                        return False
                    rc = _rc(order.ReadCertByID(uid))
                    diag["read_cert_rc"] = rc
                    if rc != 0:
                        store.set_account(state="cert_required",
                                          detail=f"憑證讀取失敗代碼 {rc}（{CERT_CODES.get(rc, '見群益錯誤碼表')}）。{CERT_HINT}")
                        return False
                    order.GetUserAccount()
                    deadline = time.time() + 10
                    while not acct["full"] and time.time() < deadline:
                        pump(); time.sleep(0.05)
                    if not acct["full"]:
                        store.set_account(state="cert_required",
                                          detail=f"取不到期貨帳號（可能未簽 API 同意書）。{CERT_HINT}")
                        return False
                    # 回報連線：等 OnComplete（逾時不擋查詢，查詢走 SKOrderLib）
                    try:
                        ra_sink = ReplyAcctSink()
                        ra_conn = _get_events(comtypes.client, reply, ra_sink, sk, "Reply", diag)
                        acct["keepalive2"] = (ra_sink, ra_conn)
                        reply.SKReplyLib_ConnectByID(uid)
                        deadline = time.time() + 10
                        while not acct["complete"].is_set() and time.time() < deadline:
                            pump(); time.sleep(0.05)
                        diag["reply_complete"] = acct["complete"].is_set()
                    except Exception as e:  # noqa: BLE001
                        diag["reply_connect_error"] = str(e)[:200]
                    store.set_account(state="ready", account_masked=acct["full"]["account_masked"],
                                      detail="帳戶查詢就緒（只讀）")
                    return True
                except Exception as e:  # noqa: BLE001
                    store.set_account(state="error", detail=f"帳戶查詢例外：{e}。{CERT_HINT}")
                    return False

            def account_query():
                if not acct["full"] or acct["querying"]:
                    return
                acct["querying"] = True
                acct["rights_rows"], acct["pos_rows"] = [], []
                try:
                    full = acct["full"]["full_account"]
                    rc1 = _rc(order.GetFutureRights(uid, full, 1))  # 1=台幣
                    rc2 = _rc(order.GetOpenInterestGW(uid, full))
                    diag["rights_rc"], diag["oi_rc"] = rc1, rc2
                    deadline = time.time() + 8
                    while time.time() < deadline:
                        pump(); time.sleep(0.05)
                        if acct["rights_rows"] and time.time() > deadline - 6:
                            break
                    rights = acct["rights_rows"][0] if acct["rights_rows"] else None
                    if rights is None and rc1 not in (0, 1019):
                        store.set_account(state="cert_required" if rc1 in CERT_CODES else "error",
                                          detail=f"權益數查詢失敗代碼 {rc1}（{CERT_CODES.get(rc1, '')}）。{CERT_HINT}")
                        return
                    store.set_account(
                        available=rights is not None, state="ok" if rights else "querying",
                        rights=rights, positions=list(acct["pos_rows"]),
                        account_masked=acct["full"]["account_masked"],
                        updated_at=dt.datetime.now(TW).isoformat(timespec="seconds"),
                        detail="群益帳戶只讀查詢（本機顯示，不上傳）" if rights
                               else "帳戶查詢中（1019=查詢未結束，稍後自動再查）")
                except Exception as e:  # noqa: BLE001
                    store.set_account(state="error", detail=f"帳戶查詢例外：{e}")
                finally:
                    acct["querying"] = False
                    store.set_status(diag=diag)

            acct_ok = account_init()
            if acct_ok:
                account_query()
            refresh_sec = max(15, int(self.cfg.get("account_refresh_sec") or 30))
            next_acct = time.time() + refresh_sec
            next_codes = time.time() + 60
            next_os_poll = 0.0
            next_stale_check = time.time() + 5
            while True:  # COM 事件泵（reply_conn/quote_conn 保活中）
                pump()
                now = time.time()
                if lost.is_set() and now >= reconnect["next_at"]:
                    try_reconnect()
                    continue
                if kline_state.get("current") and now - kline_state["started"] > 90:
                    cur = kline_state["current"]
                    bars = dedupe_bars(kline_state["rows"])
                    store.set_kline(cur["key"], cur["kind"], bars,
                                    source=f"群益歷史K（{cur['code']}）",
                                    error="" if bars else "群益歷史K逾時未回（90秒）")
                    kline_state.update(current=None, rows=[])
                _now_tw = dt.datetime.now(TW)
                _mins = _now_tw.hour * 60 + _now_tw.minute
                _today = _now_tw.date().isoformat()
                if store.consume_kline_refresh():
                    # 前端 /api/klines 發現分K過舊按需觸發：國內+海外一起補抓
                    if not kline_state.get("current") and not kline_state.get("queue"):
                        queue_domestic_klines()
                        kline_refresh["next_at"] = now + 600
                    if overseas.get("kline_queue_fn"):
                        overseas["kline_queue_fn"]()
                        kline_refresh["os_next_at"] = now + 600
                if not kline_state.get("current") and not kline_state.get("queue"):
                    # 日盤+夜盤都在 in_domestic_session 內：夜盤也要每10分鐘重抓，
                    # 只抓日盤會讓夜盤分K停在13:45（2026-12-22 17:23實測）。
                    if in_domestic_session(_now_tw) and now >= kline_refresh["next_at"]:
                        queue_domestic_klines()
                        kline_refresh["next_at"] = now + 600
                    elif _now_tw.weekday() < 5 and 13 * 60 + 50 < _mins < 15 * 60 \
                            and kline_refresh["after_close_done"] != _today:
                        queue_domestic_klines()  # 日盤收盤空檔補抓今日完整分K/日K定版
                        kline_refresh["after_close_done"] = _today
                if overseas.get("kline_queue_fn") and not overseas.get("kqueue") \
                        and not overseas.get("kcurrent") \
                        and overseas_kline_refresh_due(_now_tw) \
                        and now >= kline_refresh["os_next_at"]:
                    overseas["kline_queue_fn"]()  # 海外分K平日每10分鐘重抓，不停在開機
                    kline_refresh["os_next_at"] = now + 600
                next_domestic_kline()
                if overseas.get("subscribe_at") and not overseas.get("subscribed") \
                        and now >= overseas["subscribe_at"]:
                    overseas["subscribe_at"] = None
                    # 商品清單沒回 ## 就用已收到的列比對、不足用候選字串訂閱
                    # （與 OnOverseaProducts 的 ## 路徑共用同一支 os_subscribe）
                    if overseas.get("subscribe_fn"):
                        overseas["subscribe_fn"]()
                    next_os_poll = 0.0  # 訂閱完立刻輪詢拿初始快照
                if overseas.get("kline_next_fn"):
                    overseas["kline_next_fn"]()
                if overseas.get("subscribed") and now >= next_os_poll:
                    if overseas.get("poll_fn"):
                        overseas["poll_fn"]()
                    next_os_poll = now + 5
                if self._promote_pending and not self.extras_only \
                        and ready.is_set() and not lost.is_set():
                    # 富邦失敗：附屬連線就地升級成全功能，訂國內報價
                    self._promote_pending = False
                    self.codes = list(self.codes_fn())
                    subscribe(self.codes, note="（富邦未連上，群益接手國內報價）")
                    if not kline_state.get("current"):
                        queue_domestic_klines()
                if now >= next_stale_check:
                    if not self.extras_only:   # 附屬模式沒訂國內，不做國內停滯自救（否則會一直重連）
                        domestic_stale_check()
                        index_stale_poll()
                        option_stale_poll()
                    next_stale_check = now + 5
                if now >= next_codes:
                    if not self.extras_only:
                        refresh_codes()
                    next_codes = time.time() + 60
                if acct_ok and time.time() >= next_acct:
                    account_query()
                    next_acct = time.time() + refresh_sec
                time.sleep(0.05)
        except Exception as e:  # noqa: BLE001
            store.set_status(state="error", detail=f"群益 API 例外：{e}")


def _stock_to_quote(stock):
    """SKSTOCKLONG → dict。價格整數除以 10**sDecimal；欄位名防禦式讀取。"""
    g = lambda *names: next((getattr(stock, n) for n in names if hasattr(stock, n)), None)
    dec = g("sDecimal") or 0
    div = 10 ** int(dec)
    # 群益對當天還沒成交（或沒有委買/委賣）的欄位回 0；0 不是價格，
    # 當成「沒有報價」，否則 T 字會顯示 0 元、漲跌 -100%，價差警示也會誤響。
    px = lambda *names: (lambda v: None if v is None or v <= 0 else v / div)(g(*names))
    code = g("bstrStockNo", "StockNo", "caStockNo")
    if not code:
        return None
    return {"code": str(code).strip(), "price": px("nClose", "nPrice"),
            "bid": px("nBid"), "ask": px("nAsk"), "ref": px("nRef"),
            "open": px("nOpen"), "high": px("nHigh"), "low": px("nLow"),
            "vol": g("nTotalQty", "nTQty")}
