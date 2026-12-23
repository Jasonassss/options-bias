#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""富邦 Neo 轉接層離線測試：用假 SDK，不連網、不需要帳密。  python -m unittest test_fubon_adapter"""
import datetime as dt
import json
import os
import sys
import types
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import fubon_adapter as F  # noqa: E402
from capital_adapter import QuoteStore, merge_live_chain  # noqa: E402

TW = F.TW
SECRET = {"fubon_id": "A123456789", "fubon_password": "pw-Secret!9", "fubon_cert_path": r"C:\certs\A123456789.pfx",
          "fubon_cert_password": "certPW#77"}


def at(s):
    return dt.datetime.fromisoformat(s).replace(tzinfo=TW)


class FakeWS:
    def __init__(self):
        self.handlers, self.subs, self.connected, self.unsubs = {}, [], 0, []

    def on(self, ev, fn):
        self.handlers.setdefault(ev, []).append(fn)

    def connect(self):
        self.connected += 1

    def disconnect(self):
        self.connected = 0

    def subscribe(self, body):
        self.subs.append(dict(body))

    def unsubscribe(self, body):
        self.unsubs.append(body)

    def emit(self, msg):
        for fn in self.handlers.get("message", []):
            fn(json.dumps(msg))


class FakeIntraday:
    def __init__(self, kind):
        self.kind, self.calls = kind, []

    def tickers(self, **kw):
        self.calls.append(("tickers", kw))
        return {"data": [{"symbol": "TXFA7", "settlementDate": "2027-01-20"},
                         {"symbol": "TXFL6", "settlementDate": "2026-12-16"},
                         {"symbol": "TXFA7/B7", "settlementDate": "2027-01-20"},
                         {"symbol": "TXFB7", "settlementDate": "2027-02-17"}]}

    def quote(self, **kw):
        self.calls.append(("quote", kw))
        return {"symbol": kw["symbol"], "referencePrice": 100.0, "openPrice": 101, "highPrice": 105,
                "lowPrice": 99, "lastPrice": 104, "total": {"tradeVolume": 50}}

    def candles(self, **kw):
        self.calls.append(("candles", kw))
        return {"data": [{"date": "2026-12-23T09:00:00.000+08:00", "open": 1, "high": 2, "low": 0.5, "close": 1.5, "volume": 3}]}


class FakeSDK:
    login_ok = True
    login_msg = ""
    last = None

    def __init__(self):
        FakeSDK.last = self
        self.login_args = None
        ws = types.SimpleNamespace(futopt=FakeWS(), stock=FakeWS())
        rest = types.SimpleNamespace(futopt=types.SimpleNamespace(intraday=FakeIntraday("futopt")),
                                     stock=types.SimpleNamespace(intraday=FakeIntraday("stock")))
        self.marketdata = types.SimpleNamespace(websocket_client=ws, rest_client=rest)
        self.realtime = None

    def login(self, *a):
        self.login_args = a
        return types.SimpleNamespace(is_success=FakeSDK.login_ok, message=FakeSDK.login_msg,
                                     data=[object()] if FakeSDK.login_ok else None)

    def init_realtime(self, mode=None):
        self.realtime = mode

    def logout(self):
        return True


FAKE_MOD = types.SimpleNamespace(FubonSDK=FakeSDK, Mode=types.SimpleNamespace(Normal="N", Speed="S"))


def codes():
    return ["TX00", "MTX00", "TM0000", "2330", "2412", "TSEA", "OTCA", "VIX", "TXVIX",
            "TX438000L6", "TX438000X6", "TX438100L6", "TX438100X6"]


class Pure(unittest.TestCase):
    def test_credentials_and_missing(self):
        self.assertEqual(F.missing_fields({}, environ={}), ["fubon_id", "fubon_password", "fubon_cert_path"])
        env = {"FUBON_ID": "x", "FUBON_PASSWORD": "y", "FUBON_CERT_PATH": "z"}
        self.assertEqual(F.missing_fields({}, environ=env), [])
        self.assertEqual(F.credentials({"fubon_id": "cfg"}, environ=env)[0], "cfg")   # config 優先

    def test_redact(self):
        s = F.redact("login A123456789 pw-Secret!9 C:\\certs\\A123456789.pfx certPW#77 A123456789.pfx", SECRET.values())
        for v in SECRET.values():
            self.assertNotIn(v, s)
        self.assertNotIn("A123456789", s)

    def test_near_month(self):
        self.assertEqual(F.third_wednesday(2026, 12), dt.date(2026, 12, 16))
        self.assertEqual(F.fut_symbol("TXF", *F.near_month(at("2026-12-16T10:00"))), "TXFL6")
        self.assertEqual(F.fut_symbol("TXF", *F.near_month(at("2026-12-16T14:00"))), "TXFA7")
        self.assertEqual(F.fut_symbol("MXF", *F.near_month(at("2026-12-23T09:00"))), "MXFA7")
        rows = FakeIntraday("f").tickers()["data"]
        self.assertEqual(F.pick_near_from_tickers(rows, "TXF", at("2026-12-23T09:00")), "TXFA7")
        self.assertEqual(F.pick_near_from_tickers(rows, "TXF", at("2026-12-16T09:00")), "TXFL6")
        self.assertIsNone(F.pick_near_from_tickers([], "TXF", at("2026-12-16T09:00")))

    def test_session(self):
        self.assertEqual(F.session_of(at("2026-12-23T09:00")), "day")
        self.assertEqual(F.session_of(at("2026-12-23T20:00")), "night")
        self.assertEqual(F.session_of(at("2026-12-24T03:00")), "night")
        self.assertIsNone(F.session_of(at("2026-12-23T14:30")))
        self.assertIsNone(F.session_of(at("2026-12-27T10:00")))   # 週日

    def test_apply_data(self):
        st = {}
        self.assertTrue(F.apply_data(st, "trades", {"trades": [{"price": 38000, "size": 2, "bid": 37999, "ask": 38000}],
                                                     "total": {"tradeVolume": 1234}}))
        self.assertEqual((st["price"], st["bid"], st["ask"], st["vol"]), (38000, 37999, 38000, 1234))
        F.apply_data(st, "books", {"bids": [{"price": 38001, "size": 3}], "asks": [{"price": 38002, "size": 1}]})
        self.assertEqual((st["bid"], st["ask"]), (38001, 38002))
        self.assertFalse(F.apply_data(st, "books", {"bids": [], "asks": []}))
        F.apply_data(st, "quote", {"referencePrice": 37900, "highPrice": 38100, "lowPrice": 37800, "openPrice": 37950})
        self.assertEqual((st["ref"], st["high"]), (37900, 38100))
        ix = {}
        F.apply_data(ix, "indices", {"symbol": "IX0001", "index": 28123.45})
        self.assertEqual(ix["price"], 28123.45)
        stk = {}
        F.apply_data(stk, "trades", {"symbol": "2330", "price": 1500, "size": 3, "volume": 9000, "bid": 1495, "ask": 1500})
        self.assertEqual((stk["price"], stk["vol"]), (1500, 9000))
        self.assertEqual(F.parse_message("not json"), (None, None, None))

    def test_plan(self):
        items = [(f"c{i}", "futopt", f"s{i}") for i in range(250)]
        tr, bk, sk = F.plan_subscriptions(items, 200, 60)
        self.assertEqual((len(tr), len(bk), len(sk)), (200, 0, 50))     # 額度全給成交，沒有剩給五檔
        tr, bk, sk = F.plan_subscriptions(items[:100], 200, 60)
        self.assertEqual((len(tr), len(bk), len(sk)), (100, 60, 0))
        self.assertEqual(bk[0][0], "c0")                                   # 五檔給最優先（價平附近）的

    def test_candles(self):
        b = F.bars_from_candles(FakeIntraday("x").candles())
        self.assertEqual(b[0]["d"], "2026-12-23 09:00")
        self.assertEqual(F.bars_from_candles({"data": [{"date": "2026-12-01", "open": 1, "high": 1, "low": 1, "close": 1}]})[0]["d"],
                         "2026-12-01")


class Adapter(unittest.TestCase):
    def make(self, now="2026-12-23T09:30", cfg=None, loader=None):
        self.store = QuoteStore()
        self.fell_back = []
        c = dict(SECRET, **(cfg or {}))
        a = F.FubonAdapter(self.store, c, codes, fallback=lambda: self.fell_back.append(1),
                           sdk_loader=loader or (lambda: FAKE_MOD), clock=lambda: at(now))
        return a

    def no_secret(self):
        blob = json.dumps(self.store.status, ensure_ascii=False, default=str)
        for v in SECRET.values():
            self.assertNotIn(v, blob)
        self.assertNotIn("A123456789", blob)

    def setUp(self):
        FakeSDK.login_ok, FakeSDK.login_msg = True, ""

    def test_day_subscribe_and_quote(self):
        a = self.make()
        a.mod = FAKE_MOD
        sdk, _ = a.login()
        self.assertEqual(sdk.login_args, tuple(SECRET.values()))
        self.assertEqual(sdk.realtime, "N")
        a.sdk = sdk
        a._connect()
        fws, sws = sdk.marketdata.websocket_client.futopt, sdk.marketdata.websocket_client.stock
        syms = {(s["channel"], s["symbol"]) for s in fws.subs}
        self.assertIn(("trades", "TXFA7"), syms)
        self.assertIn(("trades", "MXFA7"), syms)
        self.assertIn(("trades", "TMFA7"), syms)
        self.assertIn(("trades", "TX438000L6"), syms)
        self.assertIn(("books", "TX438000X6"), syms)
        self.assertFalse(any(s.get("afterHours") for s in fws.subs))
        ssyms = {(s["channel"], s["symbol"]) for s in sws.subs}
        self.assertEqual(ssyms, {("indices", "IX0001"), ("indices", "IX0043"), ("trades", "2330"), ("trades", "2412")})
        self.assertEqual(self.store.status["state"], "subscribed")
        self.assertIn("VIX", a.diag["unsupported"])
        fws.emit({"event": "data", "channel": "trades", "data": {"symbol": "TXFA7", "trades": [
            {"price": 37400, "size": 1, "bid": 37399, "ask": 37400}], "total": {"tradeVolume": 88}}})
        sws.emit({"event": "data", "channel": "indices", "data": {"symbol": "IX0001", "index": 27000.5}})
        fws.emit({"event": "data", "channel": "trades", "data": {"symbol": "TX438000L6", "trades": [
            {"price": 120, "size": 3, "bid": 119, "ask": 120}], "total": {"tradeVolume": 10}}})
        self.assertEqual(self.store.get("TX00")["price"], 37400)
        self.assertEqual(self.store.get("TSEA")["price"], 27000.5)
        self.assertEqual(self.store.get("TX438000L6")["bid"], 119)
        a._fill_refs(limit=50)
        self.assertEqual(self.store.get("TX00")["ref"], 100.0)
        self.assertEqual(self.store.get("TX00")["price"], 37400)       # REST 舊價不蓋即時價
        chain = {"code": "202612W4", "expiry_date": "2026-12-23", "rows": [{"k": 38000, "c": {}, "p": {}}]}
        m = merge_live_chain(chain, self.store)
        self.assertTrue(m["live"])
        self.assertIn("富邦", m["source"])
        self.no_secret()

    def test_night_after_hours(self):
        a = self.make(now="2026-12-23T21:00")
        a.mod = FAKE_MOD
        a.sdk, _ = a.login()
        a._connect()
        fws, sws = a.sdk.marketdata.websocket_client.futopt, a.sdk.marketdata.websocket_client.stock
        self.assertTrue(fws.subs and all(s.get("afterHours") for s in fws.subs))
        self.assertEqual(sws.subs, [])                                   # 夜盤不訂現貨

    def test_budget_overflow(self):
        a = self.make(cfg={"fubon_max_subs": 4, "fubon_books": 2})
        a.mod = FAKE_MOD
        a.sdk, _ = a.login()
        a._connect()
        fws = a.sdk.marketdata.websocket_client.futopt
        self.assertEqual(len([s for s in fws.subs if s["channel"] == "trades"]), 4)
        self.assertEqual(a.diag["skipped"], 3)
        self.assertIn("期交所公開報價補", self.store.status["detail"])

    def test_login_not_signed_falls_back(self):
        FakeSDK.login_ok, FakeSDK.login_msg = False, "無簽署完成API A123456789"
        a = self.make()
        a.mod = FAKE_MOD
        a._run()
        self.assertEqual(self.store.status["state"], "error")
        self.assertIn("無簽署完成API", self.store.status["detail"])
        self.assertIn("隔天才開通", self.store.status["detail"])
        self.assertEqual(self.fell_back, [1])
        self.no_secret()

    def test_sdk_missing_falls_back(self):
        def boom():
            raise ImportError("No module named fubon_neo")
        a = self.make(loader=boom)
        self.assertFalse(a.start())
        self.assertEqual(self.store.status["state"], "unavailable")
        self.assertEqual(self.fell_back, [1])

    def test_unconfigured_no_fallback_when_none(self):
        store = QuoteStore()
        hit = []
        a = F.FubonAdapter(store, {"fubon_fallback": "none"}, codes, fallback=lambda: hit.append(1),
                           sdk_loader=lambda: FAKE_MOD)
        old = {k: os.environ.pop(k, None) for _, k in F.SECRET_KEYS}
        try:
            self.assertFalse(a.start())
        finally:
            for k, v in old.items():
                if v is not None:
                    os.environ[k] = v
        self.assertEqual(store.status["state"], "unconfigured")
        self.assertEqual(hit, [])

    def test_login_exception_redacted(self):
        class Boom(FakeSDK):
            def login(self, *a):
                raise RuntimeError("bad cert C:\\certs\\A123456789.pfx pw-Secret!9")
        a = self.make()
        a.mod = types.SimpleNamespace(FubonSDK=Boom, Mode=FAKE_MOD.Mode)
        a._run()
        self.assertEqual(self.fell_back, [1])
        self.no_secret()

    def test_klines(self):
        a = self.make()
        a.mod = FAKE_MOD
        a.sdk, _ = a.login()
        a._klines()
        ks = self.store.kline_snapshot()
        self.assertEqual(ks["tx"]["minute"]["bars"][0]["d"], "2026-12-23 09:00")
        self.assertIn("taiex", ks)


class ServerWiring(unittest.TestCase):
    def test_config_example_has_fubon_fields_blank(self):
        with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "config.example.json"), encoding="utf-8") as fh:
            ex = json.load(fh)
        for k in ("fubon_id", "fubon_password", "fubon_cert_path", "fubon_cert_password"):
            self.assertEqual(ex[k], "")
        self.assertEqual(ex["fubon_fallback"], "capital")

    def test_config_problems(self):
        import server
        p = os.path.join(os.path.dirname(os.path.abspath(__file__)), "config.example.json")
        self.assertEqual(server.config_problems({"mode": "fubon"}, p), [])          # 有群益備援：不跳記事本
        self.assertTrue(server.config_problems({"mode": "fubon", "fubon_fallback": "none"}, p))
        self.assertIn("fubon", server.LIVE_MODES)


class Hybrid(unittest.TestCase):
    """混合模式：富邦主、群益附屬（海外／帳戶／歷史日K）。"""

    def setUp(self):
        from capital_adapter import CapitalExtrasStore, QuoteStore
        self.store = QuoteStore()
        self.store.set_status(state="subscribed", provider="富邦 Neo API", detail="富邦正常")
        self.proxy = CapitalExtrasStore(self.store)

    def test_put_only_overseas(self):
        self.store.put("TX00", {"price": 100})
        fubon_at = self.store.status["last_quote_at"]
        self.proxy.put("TX00", {"price": 1})          # 群益國內報價：丟掉
        self.proxy.put("TXO23000A6", {"price": 2})
        self.assertEqual(self.store.get("TX00")["price"], 100)
        self.assertIsNone(self.store.get("TXO23000A6"))
        self.store.status["last_quote_at"] = "2000-01-01T00:00:00+08:00"
        self.proxy.put("OS:ftse", {"price": 2500})
        self.assertEqual(self.store.get("OS:ftse")["price"], 2500)
        # 海外報價不算主報價時間：富邦停住時不會被掩蓋
        self.assertEqual(self.store.status["last_quote_at"], "2000-01-01T00:00:00+08:00")
        self.assertTrue(fubon_at)

    def test_status_isolated(self):
        self.proxy.set_status(state="reconnecting", detail="行情斷線，自動重連中", diag={"x": 1})
        self.proxy.set_status(state="error", detail="群益 API 例外：boom")
        st = self.store.status
        self.assertEqual(st["state"], "subscribed")
        self.assertEqual(st["detail"], "富邦正常")
        self.assertNotIn("diag", st)
        self.assertEqual(st["capital_extras"]["state"], "error")
        self.assertEqual(st["capital_extras"]["diag"], {"x": 1})

    def test_account_passes(self):
        self.proxy.set_account(state="ok", available=True)
        self.assertEqual(self.store.account["state"], "ok")

    def test_klines(self):
        self.proxy.set_kline("taiex", "daily", [{"d": "2026-12-22", "c": 1}], source="群益歷史K")
        self.assertEqual(len(self.store.klines["taiex"]["daily"]["bars"]), 1)
        # 富邦還沒抓到分K：群益的分K先補上
        self.proxy.set_kline("tx", "minute", [{"d": "a", "c": 1}], source="群益歷史K")
        self.assertIn("群益", self.store.klines["tx"]["minute"]["source"])
        # 富邦分K在了：群益的不覆蓋
        self.store.set_kline("tx", "minute", [{"d": "b", "c": 2}], source="富邦 Neo API")
        self.proxy.set_kline("tx", "minute", [{"d": "c", "c": 3}], source="群益歷史K")
        self.assertEqual(self.store.klines["tx"]["minute"]["bars"][0]["d"], "b")
        self.proxy.set_kline("ftse", "minute", [{"d": "x", "c": 1}], source="群益海外K")
        self.assertEqual(len(self.store.klines["ftse"]["minute"]["bars"]), 1)

    def test_kline_refresh_both(self):
        self.assertTrue(self.store.request_kline_refresh(min_interval=0))
        self.assertTrue(self.proxy.consume_kline_refresh())     # 群益（海外K）
        self.assertTrue(self.store.consume_kline_refresh())     # 富邦（國內分K）
        self.assertFalse(self.proxy.consume_kline_refresh())
        self.assertFalse(self.store.consume_kline_refresh())

    def test_promote(self):
        from capital_adapter import CapitalAdapter
        cap = CapitalAdapter(self.proxy, {}, ["TX00"])
        self.assertTrue(cap.extras_only)
        cap.promote()
        self.assertFalse(cap.extras_only)
        self.assertTrue(cap._promote_pending)
        self.assertEqual(self.store.status["capital_extras"]["state"], "promoted")
        self.proxy.put("TX00", {"price": 7})
        self.proxy.set_status(state="subscribed", detail="群益接手")
        self.assertEqual(self.store.get("TX00")["price"], 7)
        self.assertEqual(self.store.status["detail"], "群益接手")
        plain = CapitalAdapter(self.store, {}, ["TX00"])
        self.assertFalse(plain.extras_only)

    def test_capital_unconfigured_does_not_touch_fubon(self):
        from capital_adapter import CapitalAdapter
        cap = CapitalAdapter(self.proxy, {}, ["TX00"])
        env = {k: os.environ.pop(k) for k in ("CAPITAL_ID", "CAPITAL_PASSWORD") if k in os.environ}
        try:
            self.assertFalse(cap.start())
        finally:
            os.environ.update(env)
        self.assertFalse(cap.running)
        self.assertEqual(self.store.status["state"], "subscribed")
        self.assertIn(self.store.status["capital_extras"]["state"], ("unconfigured", "unavailable"))


class HybridCapitalRun(unittest.TestCase):
    """用假 SKCOM 跑群益 _run：附屬模式不訂國內、斷線重連不動富邦狀態、promote 後才訂國內。"""

    def test_extras_run_reconnect_and_promote(self):
        import sys
        import threading
        import time
        import types
        import capital_adapter as ca

        stop = threading.Event()
        calls = []

        class Obj:
            sink = None

        class Quote(Obj):
            def SKQuoteLib_EnterMonitorLONG(self):
                calls.append(("enter",))
                threading.Timer(0.05, lambda: self.sink.OnConnection(3003, 0)).start()

            def SKQuoteLib_LeaveMonitor(self):
                calls.append(("leave",))

            def SKQuoteLib_RequestStocks(self, page, codes):
                calls.append(("stocks", page, codes))
                return 0

            def SKQuoteLib_RequestTicks(self, page, code):
                calls.append(("ticks", page, code))
                return 0

            def SKQuoteLib_GetStockByNoLONG(self, code):
                return object(), 0

            def SKQuoteLib_RequestKLineAMByDate(self, *a):
                return 1

        class Center(Obj):
            def SKCenterLib_Login(self, uid, pwd):
                return 0

            def SKCenterLib_GetReturnCodeMessage(self, rc):
                return "ok"

            def SKCenterLib_GetLastLogInfo(self):
                return ""

        class Order(Obj):
            def SKOrderLib_Initialize(self):
                return 1

        def get_events(obj, sink, interface=None):
            obj.sink = sink
            return object()

        def pump():
            if stop.is_set():
                raise RuntimeError("test stop")

        fake_ct = types.ModuleType("comtypes")
        fake_ct.client = types.SimpleNamespace(GetEvents=get_events, PumpWaitingMessages=pump)
        fake_pc = types.SimpleNamespace(CoInitialize=lambda: None, PumpWaitingMessages=pump)
        saved = {k: sys.modules.get(k) for k in ("comtypes", "comtypes.client", "pythoncom")}
        quote = Quote()
        objs = (Center(), quote, Obj(), None, Order())
        orig_create, orig_os = ca.create_skcom_objects, ca.create_overseas_object
        sys.modules.update({"comtypes": fake_ct, "comtypes.client": fake_ct.client, "pythoncom": fake_pc})
        ca.create_skcom_objects = lambda client, cfg=None: objs

        def no_os(*a, **k):
            raise RuntimeError("no overseas in test")
        ca.create_overseas_object = no_os

        store = ca.QuoteStore()
        store.set_status(state="subscribed", provider="富邦 Neo API", detail="富邦正常")
        proxy = ca.CapitalExtrasStore(store)
        cap = ca.CapitalAdapter(proxy, {}, lambda: ["TX00", "TSEA", "TXO23000A6"])
        th = threading.Thread(target=cap._run, args=("u", "p"), daemon=True)

        def wait(cond, sec=8):
            end = time.time() + sec
            while time.time() < end:
                if cond():
                    return True
                time.sleep(0.05)
            return False
        try:
            th.start()
            self.assertTrue(wait(lambda: (store.status.get("capital_extras") or {}).get("state") == "connected"
                                 and "附屬" in store.status["capital_extras"].get("detail", "")))
            time.sleep(0.5)
            self.assertFalse([c for c in calls if c[0] in ("stocks", "ticks")])   # 附屬模式不訂國內
            self.assertEqual(store.status["state"], "subscribed")
            self.assertEqual(store.status["detail"], "富邦正常")
            # 群益斷線 → 自動重連，富邦狀態不動、仍不訂國內
            quote.sink.OnConnection(3002, 0)
            self.assertTrue(wait(lambda: "重連" in (store.status["capital_extras"].get("detail") or "")
                                 and store.status["capital_extras"].get("state") == "connected"))
            self.assertEqual(store.status["detail"], "富邦正常")
            self.assertFalse([c for c in calls if c[0] in ("stocks", "ticks")])
            # 富邦失敗 → promote：同一連線開始訂國內，狀態寫回主 status
            cap.promote()
            self.assertTrue(wait(lambda: any(c[0] == "stocks" and c[1] == 1 for c in calls)))
            sub = [c for c in calls if c[0] == "stocks" and c[1] == 1][0]
            self.assertIn("TX00", sub[2])
            self.assertTrue(wait(lambda: "群益接手" in (store.status.get("detail") or "")))
        finally:
            stop.set()
            th.join(5)
            ca.create_skcom_objects, ca.create_overseas_object = orig_create, orig_os
            for k, v in saved.items():
                if v is None:
                    sys.modules.pop(k, None)
                else:
                    sys.modules[k] = v
        self.assertFalse(th.is_alive())


class HybridServer(unittest.TestCase):
    def _backend(self, **cfg):
        import server
        be = server.Backend(server.load_config(None))
        be.cfg.update(mode="fubon", **cfg)
        return be

    class FakeCap:
        made = []

        def __init__(self, store, cfg, codes, run_ok=True):
            self.store, self.run_ok = store, run_ok
            self.running = False
            self.promoted = False
            HybridServer.FakeCap.made.append(self)

        def start(self):
            self.running = self.run_ok
            return self.running

        def promote(self):
            self.promoted = True

    def _fubon(self, fail):
        class FakeFubon:
            def __init__(s, store, cfg, codes, fallback=None):
                s.fallback = fallback

            def start(s):
                if fail:
                    s.fallback()
                return not fail
        return FakeFubon

    def test_extras_started_and_fubon_ok(self):
        from capital_adapter import CapitalExtrasStore
        self.FakeCap.made = []
        be = self._backend()
        be._start_fubon(fubon_cls=self._fubon(False), capital_cls=self.FakeCap)
        self.assertEqual(len(self.FakeCap.made), 1)
        self.assertIsInstance(self.FakeCap.made[0].store, CapitalExtrasStore)
        self.assertFalse(self.FakeCap.made[0].promoted)

    def test_fubon_fail_promotes_extras(self):
        self.FakeCap.made = []
        be = self._backend()
        be._start_fubon(fubon_cls=self._fubon(True), capital_cls=self.FakeCap)
        self.assertEqual(len(self.FakeCap.made), 1)            # 不開第二個群益
        self.assertTrue(self.FakeCap.made[0].promoted)
        self.assertEqual(be.store.status["provider"], "群益 API（富邦備援）")

    def test_fubon_fail_extras_dead_starts_full_capital(self):
        self.FakeCap.made = []
        be = self._backend()

        class DeadCap(self.FakeCap):
            def __init__(s, store, cfg, codes):
                super().__init__(store, cfg, codes, run_ok=bool(HybridServer.FakeCap.made))  # 第一個（附屬）沒起來
        be._start_fubon(fubon_cls=self._fubon(True), capital_cls=DeadCap)
        self.assertEqual(len(self.FakeCap.made), 2)
        self.assertIs(self.FakeCap.made[1].store, be.store)

    def test_extras_off(self):
        self.FakeCap.made = []
        be = self._backend(capital_extras=False)
        be._start_fubon(fubon_cls=self._fubon(False), capital_cls=self.FakeCap)
        self.assertEqual(self.FakeCap.made, [])
        self.assertIsNone(be.capital_extras)

    def test_indices_labels_and_extras_diag(self):
        be = self._backend()
        be.store.set_status(provider="富邦 Neo API", diag={"provider": "fubon"},
                            capital_extras={"state": "connected",
                                            "diag": {"overseas_agreement_keys": ["msci"]}})
        be.store.put("TX00", {"price": 23000, "ref": 22900})
        be.store.put("OS:ftse", {"price": 2500, "ref": 2490}, primary=False)
        items = be.indices()["items"]
        self.assertTrue(items["tx"]["source"].startswith("富邦"))
        self.assertTrue(items["ftse"]["source"].startswith("群益"))
        self.assertIn("1074", items["msci"].get("note", ""))


if __name__ == "__main__":
    unittest.main()
