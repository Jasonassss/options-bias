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
        # 多筆 trades 全保留給 opflow 逐筆拆，狀態價用最後一筆；books 不重送舊筆
        F.apply_data(st, "trades", {"trades": [{"price": 38000, "size": 2, "bid": 37999, "ask": 38000},
                                               {"price": 37999, "size": 3, "bid": 37999, "ask": 38001}],
                                    "total": {"tradeVolume": 1239}})
        self.assertEqual(len(st["trades"]), 2)
        self.assertEqual(st["price"], 37999)
        F.apply_data(st, "books", {"bids": [{"price": 38001, "size": 3}], "asks": [{"price": 38002, "size": 1}]})
        self.assertEqual((st["bid"], st["ask"]), (38001, 38002))
        self.assertNotIn("trades", st)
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
        a = self.make(cfg={"fubon_login_retry_sec": 0})          # 0＝不重試（舊行為）
        a.mod = types.SimpleNamespace(FubonSDK=Boom, Mode=FAKE_MOD.Mode)
        a._run()
        self.assertEqual(self.fell_back, [1])
        self.no_secret()

    def test_login_network_error_retries_then_recovers(self):
        # 2026-12-30 13:01 斷網重啟：無法識別主機 → 改群益備援 → 每隔幾分鐘重試 → 成功就交回富邦
        fails = {"n": 2}

        class Flaky(FakeSDK):
            def login(self, *a):
                if fails["n"] > 0:
                    fails["n"] -= 1
                    raise ValueError("IO error: 無法識別這台主機。 (os error 11001)")
                return FakeSDK.login(self, *a)
        waits, back = [], []
        a = self.make()
        a._sleep = waits.append
        a.mod = types.SimpleNamespace(FubonSDK=Flaky, Mode=FAKE_MOD.Mode)
        a.recover = lambda: (back.append(1), a._stop.set())       # 交回後停掉主迴圈，測試才會結束
        a._run()
        self.assertEqual(self.fell_back, [1])                         # 只退回群益一次
        self.assertEqual(waits, [180, 180])                           # 預設每 3 分鐘重試
        self.assertEqual(back, [1])
        self.assertEqual(a.diag["login_retries"], 2)
        self.assertIsNone(a.diag["fallback"])
        self.assertIs(a.sdk, FakeSDK.last)
        self.no_secret()

    def test_login_retry_stops_on_shutdown(self):
        class Down(FakeSDK):
            def login(self, *a):
                raise OSError("network down")
        a = self.make(cfg={"fubon_login_retry_sec": 60})
        a.mod = types.SimpleNamespace(FubonSDK=Down, Mode=FAKE_MOD.Mode)
        waits = []
        a._sleep = lambda s: (waits.append(s), a._stop.set())
        a._run()
        self.assertEqual((waits, self.fell_back), ([60], [1]))
        self.assertIn("1 分鐘後自動重試", self.store.status["detail"])

    def test_login_rejected_not_retried(self):
        # 富邦明確回登入未成功（帳密／簽署）：不重試，避免反覆送錯誤帳密
        FakeSDK.login_ok, FakeSDK.login_msg = False, "密碼錯誤"
        a = self.make()
        waits = []
        a._sleep = waits.append
        a.mod = FAKE_MOD
        a._run()
        self.assertEqual((waits, self.fell_back), ([], [1]))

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


class OptionsOnly(unittest.TestCase):
    """mode=fubon：富邦只負責選擇權，其他全部群益。"""

    def setUp(self):
        FakeSDK.login_ok, FakeSDK.login_msg = True, ""
        self.store = QuoteStore()
        self.store.set_status(state="subscribed", detail="群益已訂閱 12 檔", invalid_codes=["X"], diag={"cap": 1})
        self.proxy = F.FubonOptionsStore(self.store)

    def test_store_filters(self):
        self.proxy.put("TX00", {"price": 1})
        self.proxy.put("TSEA", {"price": 2})
        self.proxy.put("2330", {"price": 3})
        self.proxy.put("OS:ftse", {"price": 4})
        for c in ("TX00", "TSEA", "2330", "OS:ftse"):
            self.assertIsNone(self.store.get(c))
        self.store.status["last_quote_at"] = None
        self.proxy.put("TX438000L6", {"price": 120})
        self.assertEqual(self.store.get("TX438000L6")["price"], 120)
        self.assertTrue(self.store.status["last_quote_at"])            # 選擇權照常算報價時間
        self.proxy.set_kline("tx", "minute", [{"d": "a", "c": 1}], source="富邦")
        self.assertNotIn("tx", self.store.klines)
        self.store.request_kline_refresh(min_interval=0)
        self.assertFalse(self.proxy.consume_kline_refresh())
        self.assertTrue(self.store.consume_kline_refresh())            # 群益的 K 線重抓旗標沒被吃掉

    def test_status_isolated(self):
        self.proxy.set_status(provider=F.PROVIDER, state="subscribed", detail="富邦訂閱 200 檔", invalid_codes=[])
        st = self.store.status
        self.assertEqual((st["state"], st["detail"], st["invalid_codes"], st["diag"]),
                         ("subscribed", "群益已訂閱 12 檔", ["X"], {"cap": 1}))
        self.assertNotIn("provider", st)
        self.assertEqual(st["fubon_options"]["detail"], "富邦訂閱 200 檔")
        self.assertEqual(st["option_provider"], F.PROVIDER)
        self.proxy.set_status(state="reconnecting", detail="富邦行情中斷")
        self.assertIsNone(self.store.status["option_provider"])
        self.assertEqual(self.store.status["detail"], "群益已訂閱 12 檔")

    def test_adapter_subscribes_only_options(self):
        a = F.FubonAdapter(self.proxy, dict(SECRET), codes, sdk_loader=lambda: FAKE_MOD,
                           clock=lambda: at("2026-12-23T09:30"), options_only=True)
        a.mod = FAKE_MOD
        a.sdk, _ = a.login()
        a._connect()
        fws, sws = a.sdk.marketdata.websocket_client.futopt, a.sdk.marketdata.websocket_client.stock
        syms = {s["symbol"] for s in fws.subs}
        self.assertTrue(syms and all(F.OPT_RE.match(s) for s in syms))
        self.assertNotIn("TXFA7", syms)
        self.assertEqual(sws.subs, [])
        self.assertFalse(getattr(sws, "connected", False))              # 不連現貨 websocket
        fws.emit({"event": "data", "channel": "trades", "data": {"symbol": "TX438000L6", "trades": [
            {"price": 120, "size": 3, "bid": 119, "ask": 120}], "total": {"tradeVolume": 10}}})
        self.assertEqual(self.store.get("TX438000L6")["price"], 120)
        self.assertEqual(self.store.status["detail"], "群益已訂閱 12 檔")
        self.assertEqual(self.store.status["option_provider"], F.PROVIDER)
        chain = {"code": "202612W4", "expiry_date": "2026-12-23", "rows": [{"k": 38000, "c": {}, "p": {}}]}
        src = merge_live_chain(chain, self.store)["source"]
        self.assertIn("群益", src)
        self.assertIn("富邦", src)


class FullExpiry(unittest.TestCase):
    """富邦補訂同一期全部履約價（主動買賣淨量涵蓋約 290 檔）、上限 300、前測資料源分段。"""

    def test_side_strike(self):
        self.assertEqual(F.option_side_strike("TXY38750L6"), ("c", 38750))
        self.assertEqual(F.option_side_strike("TXY38750X6"), ("p", 38750))
        self.assertEqual(F.option_side_strike("TXO9800A7"), ("c", 9800))
        self.assertEqual(F.option_side_strike("TX00"), (None, None))

    def test_same_expiry_symbols(self):
        have = ["TXY38000L6", "TXY38000X6", "TXY38100L6"]
        tick = [{"symbol": s} for s in ("TXY38000L6", "TXY39000L6", "TXY37000X6", "TXY38200X6",
                                        "TX538200L6", "TXY38200A7", "TXFA7", "TXY38200L5")]
        # 依離價平（38000）由近到遠；同距離買權在前。不同根碼／月份碼／年碼／期貨都不算
        self.assertEqual(F.same_expiry_symbols(have, tick), ["TXY38200X6", "TXY39000L6", "TXY37000X6"])
        self.assertEqual(F.same_expiry_symbols([], tick), [])

    def test_plan_reserve(self):
        items = [(f"c{i}", "futopt", f"s{i}") for i in range(338)]
        tr, bk, sk = F.plan_subscriptions(items, 300, 60, reserve_books=10)
        self.assertEqual((len(tr), len(bk), len(sk)), (290, 10, 48))
        self.assertEqual(len(tr) + len(bk), 300)
        tr, bk, sk = F.plan_subscriptions(items[:122], 300, 60, reserve_books=10)
        self.assertEqual((len(tr), len(bk), len(sk)), (122, 60, 0))      # 沒超過額度：五檔照舊 60

    def test_adapter_subscribes_full_expiry(self):
        chain = [f"TXY{k}{s}6" for k in range(37500, 38110, 50) for s in "LX"]     # 26 檔（T 字報價）
        allk = [{"symbol": f"TXY{k}{s}6"} for k in range(33000, 43050, 50) for s in "LX"]   # 402 檔

        class Intra(FakeIntraday):
            def tickers(self, **kw):
                self.calls.append(("tickers", kw))
                return {"data": allk} if kw.get("type") == "OPTION" else super().tickers(**kw)
        store, got = QuoteStore(), []
        a = F.FubonAdapter(F.FubonOptionsStore(store), dict(SECRET), lambda: chain, sdk_loader=lambda: FAKE_MOD,
                           clock=lambda: at("2026-12-23T21:00"), options_only=True, on_extra=got.append)
        a.mod = FAKE_MOD
        a.sdk, _ = a.login()
        a.sdk.marketdata.rest_client.futopt.intraday = Intra("futopt")
        a._connect()
        subs = a.sdk.marketdata.websocket_client.futopt.subs
        trades = [s["symbol"] for s in subs if s["channel"] == "trades"]
        books = [s["symbol"] for s in subs if s["channel"] == "books"]
        self.assertEqual(len(subs), 300)                                     # 富邦上限 300
        self.assertEqual((len(trades), len(books)), (290, 10))
        self.assertTrue(set(chain) <= set(trades))                          # T 字報價那 26 檔一定在
        self.assertEqual(len(got[0]), 402 - 26)
        self.assertTrue(all(s.get("afterHours") for s in subs))
        dist = lambda s: abs(int(s[3:8]) - 37500)  # noqa: E731
        far = [s for s in trades if s not in chain]
        left = [s for s in got[0] if s not in trades]
        self.assertLessEqual(max(map(dist, far)), min(map(dist, left)))     # 補的是離價平近的，沒排到的是最遠的
        a._resubscribe()                                                    # 再排一次不重訂、不重查 tickers
        self.assertEqual(len(a.sdk.marketdata.websocket_client.futopt.subs), 300)
        self.assertEqual(len([c for c in a.sdk.marketdata.rest_client.futopt.intraday.calls if c[0] == "tickers"]), 1)

    def test_opflow_sources_persist_and_archive(self):
        import tempfile
        from op_flow import OpFlowTracker
        with tempfile.TemporaryDirectory() as tmp:
            now = dt.datetime.now(TW)
            t = OpFlowTracker({"TXY38000L6": {"side": "c", "strike": 38000}},
                              persist_path=os.path.join(tmp, "of.json"), archive_dir=os.path.join(tmp, "days"))
            t.set_source("群益 API 快照", now)
            t.set_source("群益 API 快照", now)
            t.set_source("富邦 Neo API 逐筆", now)
            self.assertEqual([s["source"] for s in t.sources], ["群益 API 快照", "富邦 Neo API 逐筆"])
            t.observe("TXY38000L6", {"price": 100, "bid": 99, "ask": 100, "vol": 1}, now)
            t.observe("TXY38000L6", {"price": 100, "bid": 99, "ask": 100, "vol": 3}, now)
            t._save(1e12)
            day = json.load(open(os.path.join(tmp, "days", t.day + ".json"), encoding="utf-8"))
            self.assertEqual(len(day["sources"]), 2)
            t2 = OpFlowTracker({}, persist_path=os.path.join(tmp, "of.json"))
            self.assertEqual(len(t2.sources), 2)                              # 重開後端接續
            self.assertEqual(len(t.snapshot()["sources"]), 2)


class OptionsOnlyServer(unittest.TestCase):
    OPTS = ["TX438000L6", "TX438000X6"]
    REST = ["TX00", "MTX00", "TM0000", "TSEA", "OTCA", "2330", "2412"]

    def _backend(self):
        import server
        be = server.Backend(server.load_config(None))
        be.cfg.update(mode="fubon")
        be.live_codes = lambda: self.REST[:3] + self.OPTS + self.REST[3:]
        return be

    def _fakes(self, fubon_fail):
        made = {}

        class Cap:
            def __init__(s, store, cfg, codes):
                made["cap"] = (store, codes)

            def start(s):
                return True

        class Fub:
            def __init__(s, store, cfg, codes, fallback=None, options_only=False, on_extra=None, recover=None):
                made["fub"] = (store, codes, options_only)
                made["on_extra"] = on_extra
                made["recover"] = recover
                s.fallback = fallback

            def start(s):
                if fubon_fail:
                    s.fallback()
                return not fubon_fail
        return made, Fub, Cap

    def test_split(self):
        be = self._backend()
        made, Fub, Cap = self._fakes(False)
        be._start_fubon(fubon_cls=Fub, capital_cls=Cap)
        store, cap_codes = made["cap"]
        self.assertIs(store, be.store)                                   # 群益用真 store：主狀態歸群益
        self.assertEqual(cap_codes(), self.REST)                          # 群益：期貨／指數／個股，沒有選擇權
        fstore, fub_codes, only = made["fub"]
        self.assertIsInstance(fstore, F.FubonOptionsStore)
        self.assertTrue(only)
        self.assertEqual(fub_codes(), self.OPTS)
        made["on_extra"](["TXY42000X6", "TX00"])                            # 富邦補訂的遠端履約價進 OP 籌碼流
        self.assertEqual(be.opflow.code_map["TXY42000X6"], {"side": "p", "strike": 42000})
        self.assertNotIn("TX00", be.opflow.code_map)

    def test_fubon_fail_capital_takes_options(self):
        be = self._backend()
        made, Fub, Cap = self._fakes(True)
        be._start_fubon(fubon_cls=Fub, capital_cls=Cap)
        self.assertEqual(sorted(made["cap"][1]()), sorted(self.REST + self.OPTS))   # 群益下一輪重讀就加訂選擇權
        self.assertIsNone(be.store.status.get("option_provider"))
        opt = self.OPTS[0]
        be.store.put(opt, {"price": 10})                                   # 備援期間群益選擇權照收
        self.assertEqual(be.store.get(opt)["price"], 10)

    def test_fubon_recovers_takes_options_back(self):
        be = self._backend()
        made, Fub, Cap = self._fakes(True)
        be._start_fubon(fubon_cls=Fub, capital_cls=Cap)
        seen = []
        be.store.listener = lambda c, q: seen.append(c)
        made["recover"]()                                                  # 富邦重試登入成功
        self.assertEqual(made["cap"][1](), self.REST)                       # 群益下一輪重讀就退訂選擇權
        opt = self.OPTS[0]
        be.store.put(opt, {"price": 11})                                   # 群益還掛著的選擇權：不收、不進淨量
        self.assertIsNone(be.store.get(opt))
        be.store.put(opt, {"price": 12}, False)                            # 期交所補價照收（不進淨量）
        self.assertEqual(be.store.get(opt)["price"], 12)
        F.FubonOptionsStore(be.store).put(opt, {"price": 13})              # 富邦選擇權照收、進淨量
        self.assertEqual(be.store.get(opt)["price"], 13)
        be.store.put(self.REST[0], {"price": 38000})                       # 群益期貨照收
        self.assertEqual(seen, [opt, self.REST[0]])


if __name__ == "__main__":
    unittest.main()
