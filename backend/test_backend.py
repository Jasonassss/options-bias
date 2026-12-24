#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""後端測試（Linux 可跑）：代碼組裝、即時價合併、退回盤後、HTTP 端點、token。"""
import json
import pathlib
import os
import sys
import threading
import unittest
import urllib.request
from http.server import ThreadingHTTPServer

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from capital_adapter import (QuoteStore, chain_root, create_skcom_objects,  # noqa: E402
                             find_skcom_dll, merge_live_chain, option_code)
import server as srv  # noqa: E402
from op_flow import OpFlowTracker, classify, classify_strict  # noqa: E402
import datetime as dt

CHAIN = {
    "code": "202612W4", "expiry_date": "2026-12-23", "eod": True, "demo": False,
    "source": "期交所盤後資料", "underlying": {"name": "台指期近月", "price": 38757},
    "rows": [{"k": 39000,
              "c": {"px": 100.0, "bid": 99.0, "ask": 101.0, "vol": 10, "ref": 90.0},
              "p": {"px": 200.0, "bid": 199.0, "ask": 201.0, "vol": 5, "ref": 210.0}}],
}


class TestCodes(unittest.TestCase):
    def test_root(self):
        self.assertEqual(chain_root("202612W4"), "TX4")
        self.assertEqual(chain_root("202701"), "TXO")
        self.assertEqual(chain_root("202612F4"), "TXY")

    def test_option_code(self):
        # 12 月買權 L、賣權 X，年碼 6
        self.assertEqual(option_code("TX4", 39000, "2026-12-23", "c"), "TX439000L6")
        self.assertEqual(option_code("TX4", 39000, "2026-12-23", "p"), "TX439000X6")
        self.assertEqual(option_code("TXO", 39000, "2027-01-20", "c"), "TXO39000A7")


class TestSkcomCreate(unittest.TestCase):
    """SKCOM 2.13.59 無 ProgID（實測 WinError -2147221005），
    必須 GetModule 載入 type library 後以 coclass 建立。"""

    def test_progid_first_when_available(self):
        class FakeClient:
            @staticmethod
            def CreateObject(name, interface=None):
                return ("obj", name)
        center, quote, reply, sk, order = create_skcom_objects(FakeClient)
        self.assertEqual(center, ("obj", "SKCOM.SKCenterLib"))
        self.assertIsNone(sk)

    def test_getmodule_fallback_when_no_progid(self):
        calls = []

        class FakeSk:
            SKCenterLib, ISKCenterLib = "coclass-center", "iface-center"
            SKQuoteLib, ISKQuoteLib = "coclass-quote", "iface-quote"
            SKReplyLib, ISKReplyLib = "coclass-reply", "iface-reply"
            SKOrderLib, ISKOrderLib = "coclass-order", "iface-order"

        class FakeClient:
            @staticmethod
            def CreateObject(name, interface=None):
                calls.append((name, interface))
                if isinstance(name, str) and name.startswith("SKCOM."):
                    raise OSError(-2147221005, "invalid class string")
                return ("obj", name, interface)

            @staticmethod
            def GetModule(dll):
                calls.append(("GetModule", dll))

        center, quote, reply, sk, order = create_skcom_objects(
            FakeClient, cfg={},
            dll_finder=lambda cfg: r"C:\capital-api\x64\SKCOM.dll",
            importer=lambda name: FakeSk)
        self.assertIn(("GetModule", r"C:\capital-api\x64\SKCOM.dll"), calls)
        self.assertEqual(center, ("obj", "coclass-center", "iface-center"))
        self.assertEqual(quote, ("obj", "coclass-quote", "iface-quote"))
        self.assertEqual(reply, ("obj", "coclass-reply", "iface-reply"))
        self.assertEqual(order, ("obj", "coclass-order", "iface-order"))
        self.assertIs(sk, FakeSk)

    def test_no_progid_no_dll_clear_error(self):
        class FakeClient:
            @staticmethod
            def CreateObject(name, interface=None):
                raise OSError(-2147221005, "invalid class string")
        with self.assertRaises(RuntimeError) as cm:
            create_skcom_objects(FakeClient, cfg={}, dll_finder=lambda cfg: None)
        self.assertIn("skcom_dll", str(cm.exception))

    def test_find_dll_config_first(self):
        found = find_skcom_dll({"skcom_dll": r"D:\api\SKCOM.dll"}, environ={},
                               exists=lambda p: p == r"D:\api\SKCOM.dll")
        self.assertEqual(found, r"D:\api\SKCOM.dll")
        self.assertIsNone(find_skcom_dll({}, environ={}, exists=lambda p: False,
                                         globber=lambda pat, recursive: []))


class TestMerge(unittest.TestCase):
    def test_fallback_eod_when_no_quotes(self):
        out = merge_live_chain(CHAIN, QuoteStore())
        self.assertFalse(out["live"])
        self.assertIn("盤後", out["source"])
        self.assertEqual(out["rows"][0]["c"]["px"], 100.0)

    def test_live_merge(self):
        store = QuoteStore()
        store.put("TX00", {"price": 39010, "ref": 38757, "vol": 12345})
        store.put("TX439000L6", {"price": 150.0, "bid": 149.0, "ask": 151.0,
                                 "vol": 33, "ref": 90.0})
        out = merge_live_chain(CHAIN, store)
        self.assertTrue(out["live"])
        self.assertFalse(out["eod"])
        self.assertEqual(out["underlying"]["price"], 39010)
        self.assertEqual(out["underlying"]["change"], 253)
        self.assertEqual(out["underlying"]["vol"], 12345)
        self.assertAlmostEqual(out["underlying"]["pct"], 0.65, places=2)
        c = out["rows"][0]["c"]
        self.assertEqual((c["px"], c["bid"], c["ask"], c["vol"], c["chg"]),
                         (150.0, 149.0, 151.0, 33, 60.0))
        self.assertEqual(CHAIN["rows"][0]["c"]["px"], 100.0)  # 不改原資料

    def test_stale_quote_is_labelled(self):
        store = QuoteStore()
        store.put("TX00", {"price": 39010, "ref": 38757})
        store.status["last_quote_at"] = "2026-12-18T13:30:00+08:00"
        out = merge_live_chain(CHAIN, store)
        self.assertTrue(out["live"])
        self.assertGreater(out["quote_age_sec"], 300)
        self.assertIn("未更新", out["source"])


class TestHttp(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cfg = srv.load_config(None)
        cfg.update({"mode": "off", "token": "test-token"})
        cls.backend = srv.Backend(cfg)
        cls.httpd = ThreadingHTTPServer(("127.0.0.1", 0), srv.make_handler(cls.backend))
        cls.port = cls.httpd.server_address[1]
        threading.Thread(target=cls.httpd.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()

    def get(self, path, token="test-token"):
        req = urllib.request.Request(f"http://127.0.0.1:{self.port}{path}",
                                     headers={"Authorization": "Bearer " + token})
        with urllib.request.urlopen(req, timeout=5) as r:
            return r.status, json.load(r)

    def test_health_no_auth_needed(self):
        req = urllib.request.Request(f"http://127.0.0.1:{self.port}/api/health")
        with urllib.request.urlopen(req, timeout=5) as r:
            body = json.load(r)
        self.assertTrue(body["ok"])

    def test_chain_requires_token_and_falls_back(self):
        with self.assertRaises(urllib.error.HTTPError) as cm:
            self.get("/api/chain", token="wrong")
        self.assertEqual(cm.exception.code, 401)
        status, body = self.get("/api/chain")
        self.assertEqual(status, 200)
        self.assertFalse(body["live"])  # mode=off、無即時報價 → 盤後
        self.assertIn("backend_status", body)

    def test_opflow_endpoint_no_data(self):
        status, body = self.get("/api/opflow")
        self.assertEqual(status, 200)
        self.assertFalse(body["available"])  # mode=off 無即時量，不編造
        self.assertIn("群益", body["reason"])

    def test_store_roundtrip(self):
        req = urllib.request.Request(
            f"http://127.0.0.1:{self.port}/api/store/testplans",
            data=json.dumps([{"id": 1}]).encode(), method="PUT",
            headers={"Authorization": "Bearer test-token",
                     "Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=5) as r:
            self.assertEqual(json.load(r)["count"], 1)
        _s, body = self.get("/api/store/testplans")
        self.assertEqual(body, [{"id": 1}])
        os.remove(os.path.join(srv.HERE, "data", "testplans.json"))

    def test_config_problems_plain_language(self):
        cfg = srv.load_config(None)
        probs = srv.config_problems(cfg, os.path.join(srv.HERE, "config.example.json"))
        self.assertTrue(any("capital_id" in x for x in probs))
        cfg.update({"capital_id": "x", "capital_password": "y"})
        self.assertEqual(srv.config_problems(cfg, os.path.join(srv.HERE, "config.example.json")), [])
        cfg["mode"] = "mock"
        cfg.update({"capital_id": "", "capital_password": ""})
        self.assertEqual(srv.config_problems(cfg, "/nonexistent/config.json"), [])

    def test_bind_hosts_and_token_not_required(self):
        self.assertEqual(srv.bind_hosts({"host": "127.0.0.1"}), ["127.0.0.1"])
        self.assertEqual(
            srv.bind_hosts({"hosts": ["127.0.0.1", "100.68.142.113", "127.0.0.1"]}),
            ["127.0.0.1", "100.68.142.113"])
        self.assertEqual(srv.bind_hosts({"hosts": [], "host": "127.0.0.1"}),
                         ["127.0.0.1"])
        import tempfile
        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False,
                                         encoding="utf-8") as f:
            json.dump({"token": "secret", "token_required": False,
                       "hosts": ["127.0.0.1", "100.68.142.113"]}, f)
            path = f.name
        try:
            cfg = srv.load_config(path)
            self.assertEqual(cfg["token"], "")  # 明確免密碼時 token 不生效
        finally:
            os.remove(path)

    def test_config_example_has_no_secrets(self):
        ex = json.load(open(os.path.join(srv.HERE, "config.example.json"),
                            encoding="utf-8"))
        self.assertEqual(ex["capital_id"], "")
        self.assertEqual(ex["capital_password"], "")
        self.assertEqual(ex["token"], "")


class TestOpFlow(unittest.TestCase):
    def test_forward_archive(self):
        """前測存檔：逐履約價外盤/內盤、每分鐘 CALL/PUT 淨口數、台指期分鐘價。"""
        import tempfile
        tz = dt.timezone(dt.timedelta(hours=8))
        with tempfile.TemporaryDirectory() as d:
            tr = OpFlowTracker({"C1": {"side": "c", "strike": 100}, "P1": "p"},
                               archive_dir=os.path.join(d, "days"), under_code="TX00")
            t0 = dt.datetime(2026, 12, 23, 10, 0, tzinfo=tz)
            tr.day = "2026-12-23"
            tr.observe("TX00", {"price": 28000}, t0)
            tr.observe("C1", {"vol": 10, "price": 5, "bid": 4, "ask": 5}, t0)
            tr.observe("C1", {"vol": 15, "price": 5, "bid": 4, "ask": 5}, t0)
            tr.observe("P1", {"vol": 1, "price": 5, "bid": 5, "ask": 6}, t0)
            tr.observe("P1", {"vol": 4, "price": 5, "bid": 5, "ask": 6}, t0)
            tr._archive(1e12)
            with open(os.path.join(d, "days", "2026-12-23.json"), encoding="utf-8") as f:
                a = json.load(f)
            self.assertEqual(a["minutes"]["10:00"]["cn"], 5)
            self.assertEqual(a["minutes"]["10:00"]["pn"], -3)
            self.assertEqual(a["under"]["10:00"], 28000)
            self.assertEqual(a["codes"]["C1"]["k"], 100)
            self.assertEqual(a["codes"]["P1"]["sell"], 3)

    def test_gap_series_and_prior_cum(self):
        """差距翻轉卡：series 帶每分鐘 cn/pn 與本盤累積 cc/pc；prior_cum 合計存檔舊日。"""
        import tempfile
        tz = dt.timezone(dt.timedelta(hours=8))
        with tempfile.TemporaryDirectory() as d:
            days = os.path.join(d, "days"); os.makedirs(days)
            with open(os.path.join(days, "2026-12-22.json"), "w", encoding="utf-8") as f:
                json.dump({"day": "2026-12-22",
                           "minutes": {"09:00": {"cn": -100, "pn": -5000}}}, f)
            tr = OpFlowTracker({"C1": "c", "P1": "p"}, archive_dir=days)
            tr.day = "2026-12-23"
            t0 = dt.datetime(2026, 12, 23, 9, 0, tzinfo=tz)
            tr.observe("C1", {"vol": 10, "price": 5, "bid": 4, "ask": 5}, t0)
            tr.observe("C1", {"vol": 25, "price": 5, "bid": 5, "ask": 6}, t0)  # 內盤賣15
            tr.observe("P1", {"vol": 1, "price": 5, "bid": 5, "ask": 6}, t0)
            tr.observe("P1", {"vol": 4, "price": 5, "bid": 5, "ask": 6}, t0)   # 內盤賣3
            snap = tr.snapshot(t0)
            self.assertEqual(snap["series"][0]["cn"], -15)
            self.assertEqual(snap["series"][0]["pn"], -3)
            self.assertEqual(snap["series"][0]["cc"], -15)
            self.assertEqual(snap["series"][0]["pc"], -3)
            self.assertEqual(snap["prior_cum"], {"call": -100, "put": -5000, "days": 1})

    def test_classify(self):
        self.assertEqual(classify(101, 99, 101, 100), "buy")    # 成交在賣價=外盤
        self.assertEqual(classify(99, 99, 101, 100), "sell")    # 成交在買價=內盤
        self.assertEqual(classify(100, 99, 101, 99.5), "buy")   # 中間價用 tick rule
        self.assertEqual(classify(100, 99, 101, 100.5), "sell")
        self.assertIsNone(classify(100, 99, 101, 100))          # 同價無法分類
        self.assertIsNone(classify(None, 99, 101, 100))

    def test_strict_parallel_quote_rule(self):
        """嚴格口徑：富邦 trades 逐筆拆、中間價 unknown 排除計分類率；舊口徑不變。"""
        self.assertEqual(classify_strict(101, 99, 101), "buy")
        self.assertEqual(classify_strict(99, 99, 101), "sell")
        self.assertIsNone(classify_strict(100, 99, 101))  # 中間價不硬分
        tr = OpFlowTracker({"C1": "c", "P1": "p"})
        t0 = dt.datetime(2026, 12, 24, 9, 0, tzinfo=dt.timezone(dt.timedelta(hours=8)))
        tr.observe("C1", {"price": 100, "bid": 99, "ask": 101, "vol": 10}, t0)  # 基準
        # 一則訊息三筆：外盤2、內盤3、中間價5；總量增量10
        tr.observe("C1", {"price": 100, "bid": 99, "ask": 101, "vol": 20,
                          "trades": [{"price": 101, "size": 2, "bid": 100, "ask": 101},
                                     {"price": 99, "size": 3, "bid": 99, "ask": 100},
                                     {"price": 100, "size": 5, "bid": 99, "ask": 101}]}, t0)
        # 群益 fallback 無 trades：中間價 delta 嚴格口徑 unknown，舊口徑 tick rule 硬分
        tr.observe("P1", {"price": 200, "bid": 199, "ask": 201, "vol": 5}, t0)
        tr.observe("P1", {"price": 201, "bid": 200, "ask": 202, "vol": 9}, t0)
        snap = tr.snapshot(t0)
        st = snap["strict"]
        self.assertEqual(st["totals"]["BC"]["contracts"], 2)
        self.assertEqual(st["totals"]["SC"]["contracts"], 3)
        self.assertEqual(st["unknown_contracts"], 9)  # 中間價 5 + fallback 中間價 4
        self.assertEqual(st["call_net_contracts"], -1)
        self.assertEqual(st["classified_pct"], 35.7)
        self.assertEqual(st["series"][0]["cc"], -1)
        # 舊口徑照舊：C1 中間價同價 unknown 10、P1 tick rule 外盤 BP 4
        self.assertEqual(snap["totals"]["unknown"]["contracts"], 10)
        self.assertEqual(snap["totals"]["BP"]["contracts"], 4)

    def test_accumulate_bc_sp_and_unknown(self):
        tr = OpFlowTracker({"C1": "c", "P1": "p"})
        t0 = dt.datetime(2026, 12, 21, 9, 0, tzinfo=dt.timezone(dt.timedelta(hours=8)))
        # 第一筆只當基準，不計入
        tr.observe("C1", {"price": 100, "bid": 99, "ask": 101, "vol": 10}, t0)
        tr.observe("P1", {"price": 200, "bid": 199, "ask": 201, "vol": 5}, t0)
        self.assertFalse(tr.snapshot(t0)["available"])
        # Call 外盤買 10 口 @101 → BC 權利金 10*101*50
        tr.observe("C1", {"price": 101, "bid": 100, "ask": 101, "vol": 20}, t0)
        # Put 內盤賣 4 口 @199 → SP；C-P 偏多 = call_net - put_net
        tr.observe("P1", {"price": 199, "bid": 199, "ask": 201, "vol": 9}, t0)
        # 中間同價無法分類 3 口 → unknown，不進淨流
        tr.observe("C1", {"price": 101, "bid": 100, "ask": 102, "vol": 23}, t0)
        snap = tr.snapshot(t0)
        self.assertTrue(snap["available"])
        self.assertEqual(snap["totals"]["BC"], {"premium": 50500, "contracts": 10})
        self.assertEqual(snap["totals"]["SP"], {"premium": 39800, "contracts": 4})
        self.assertEqual(snap["call_net"], 50500)
        self.assertEqual(snap["put_net"], -39800)
        self.assertEqual(snap["cp_net"], 90300)
        self.assertEqual(snap["unknown_contracts"], 3)
        self.assertEqual(snap["series"][0]["cum"], 90300)

    def test_tail_segment_share_spike_and_history(self):
        import json as _json
        import os as _os
        import tempfile
        tz = dt.timezone(dt.timedelta(hours=8))
        with tempfile.TemporaryDirectory() as td:
            hist = _os.path.join(td, "tail_history.json")
            tr = OpFlowTracker({"C1": "c", "P1": "p"}, history_path=hist)
            # 上午基準＋小量成交（建立全日中位數）
            for i in range(10):
                t = dt.datetime(2026, 12, 21, 9, i, tzinfo=tz)
                tr.observe("C1", {"price": 100, "bid": 99, "ask": 100,
                                  "vol": 10 + i * 2}, t)
            tr.observe("P1", {"price": 200, "bid": 199, "ask": 201, "vol": 5},
                       dt.datetime(2026, 12, 21, 9, 0, tzinfo=tz))
            snap_am = tr.snapshot(dt.datetime(2026, 12, 21, 10, 0, tzinfo=tz))
            self.assertEqual(snap_am["tail"]["classified_contracts"], 0)  # 上午不進尾盤段
            self.assertEqual(snap_am["tail"]["direction"], "尚無尾盤資料")
            # 尾盤 13:10 大量 BC＋SP
            tt = dt.datetime(2026, 12, 21, 13, 10, tzinfo=tz)
            tr.observe("C1", {"price": 110, "bid": 109, "ask": 110, "vol": 128}, tt)
            tr.observe("P1", {"price": 190, "bid": 190, "ask": 192, "vol": 55}, tt)
            snap = tr.snapshot(tt)
            tail = snap["tail"]
            self.assertTrue(tail["active"])
            self.assertEqual(tail["totals"]["BC"]["contracts"], 100)
            self.assertEqual(tail["totals"]["SP"]["contracts"], 50)
            self.assertGreater(tail["cp_net"], 0)
            self.assertGreater(tail["share_pct"], 50)  # 尾盤占全日大半
            self.assertGreaterEqual(tail["spike_x"], 2)
            self.assertEqual(tail["direction"], "尾盤偏多")
            # 13:46 後 snapshot 自動存紀錄；重複呼叫同日只留一筆
            tr.snapshot(dt.datetime(2026, 12, 21, 13, 46, tzinfo=tz))
            snap2 = tr.snapshot(dt.datetime(2026, 12, 21, 14, 0, tzinfo=tz))
            self.assertEqual(len(snap2["tail_history"]), 1)
            rec = snap2["tail_history"][0]
            self.assertEqual((rec["date"], rec["direction"]), ("2026-12-21", "尾盤偏多"))
            with open(hist, encoding="utf-8") as f:
                self.assertEqual(len(_json.load(f)), 1)


    def test_bcsp_quadrant_and_walls(self):
        tz = dt.timezone(dt.timedelta(hours=8))
        t0 = dt.datetime(2026, 12, 21, 10, 0, tzinfo=tz)
        cm = {"TXO39000A7": {"side": "c", "strike": 39000},
              "TXO40000A7": {"side": "c", "strike": 40000},
              "TXO38000M7": {"side": "p", "strike": 38000}}
        tr = OpFlowTracker(cm)
        for code, price in (("TXO39000A7", 500), ("TXO40000A7", 200), ("TXO38000M7", 300)):
            tr.observe(code, {"price": price, "bid": price - 1, "ask": price + 1, "vol": 0}, t0)
        # 39000SC 大量、40000SC 次之、38000SP → SC+SP 賣方主導
        tr.observe("TXO39000A7", {"price": 499, "bid": 499, "ask": 501, "vol": 100}, t0)
        tr.observe("TXO40000A7", {"price": 199, "bid": 199, "ask": 201, "vol": 50}, t0)
        tr.observe("TXO38000M7", {"price": 299, "bid": 299, "ask": 301, "vol": 80}, t0)
        snap = tr.snapshot(t0)
        self.assertEqual(snap["quadrant"]["key"], "seller")
        self.assertGreater(snap["quadrant"]["strength"], 0)
        self.assertEqual([w["strike"] for w in snap["walls"]["SC"]], [39000, 40000])
        self.assertEqual(snap["walls"]["SP"][0]["strike"], 38000)
        self.assertEqual(snap["walls"]["SC"][0]["contracts"], 100)
        # 之後 BC+SP 壓過 → 翻偏多象限
        tr.observe("TXO39000A7", {"price": 501, "bid": 499, "ask": 501, "vol": 400}, t0)
        self.assertEqual(tr.snapshot(t0)["quadrant"]["key"], "bull")

    def test_tail_demo_simulated_no_history_write(self):
        import os as _os
        import tempfile
        tz = dt.timezone(dt.timedelta(hours=8))
        with tempfile.TemporaryDirectory() as td:
            hist = _os.path.join(td, "tail_history.json")
            tr = OpFlowTracker({"C1": "c"}, history_path=hist, demo=True)
            t0 = dt.datetime(2026, 12, 21, 10, 0, tzinfo=tz)  # 非尾盤時段
            tr.observe("C1", {"price": 100, "bid": 99, "ask": 100, "vol": 10}, t0)
            tr.observe("C1", {"price": 100, "bid": 99, "ask": 100, "vol": 30}, t0)
            snap = tr.snapshot(dt.datetime(2026, 12, 21, 14, 0, tzinfo=tz))
            self.assertTrue(snap["tail"]["demo_simulated"])
            self.assertEqual(snap["tail"]["classified_contracts"], 20)
            self.assertFalse(_os.path.exists(hist))  # demo 不寫正式紀錄

    def test_vol_reset_and_non_option_ignored(self):
        tr = OpFlowTracker({"C1": "c"})
        t0 = dt.datetime(2026, 12, 21, 9, 0, tzinfo=dt.timezone(dt.timedelta(hours=8)))
        tr.observe("TX00", {"price": 39000, "vol": 100}, t0)
        tr.observe("C1", {"price": 100, "bid": 99, "ask": 101, "vol": 50}, t0)
        tr.observe("C1", {"price": 101, "bid": 100, "ask": 101, "vol": 5}, t0)  # 量重置
        self.assertFalse(tr.snapshot(t0)["available"])

    def test_login_2017_event_order_and_keepalive(self):
        # 2017 回歸：登入前掛 OnReplyMessage return -1、sink/連線保活、
        # 等 3003 期間 PumpWaitingMessages 抽送（COM 無法在 Linux 跑，驗原始碼順序）
        import os as _os
        src = open(_os.path.join(_os.path.dirname(__file__), "capital_adapter.py"),
                   encoding="utf-8").read()
        self.assertIn("def OnReplyMessage", src)
        self.assertIn("return -1", src)
        self.assertLess(src.index("reply_conn = _get_events"),
                        src.index("SKCenterLib_Login(uid, pwd)"))
        self.assertLess(src.index("quote_conn = _get_events"),
                        src.index("SKCenterLib_Login(uid, pwd)"))
        self.assertIn("PumpWaitingMessages", src)
        self.assertNotIn("ready.wait(30)", src)

    def test_diag2_co_initialize_and_interface_events(self):
        src = open(os.path.join(os.path.dirname(__file__), "capital_adapter.py"), encoding="utf-8").read()
        self.assertIn("pythoncom.CoInitialize()", src)
        self.assertLess(src.index("CoInitialize"), src.rindex("create_skcom_objects(comtypes"))
        self.assertIn("interface=iface", src)
        self.assertIn("on_reply_message_calls", src)
        self.assertIn("3003 in (kind, code)", src)
        srv = open(os.path.join(os.path.dirname(__file__), "server.py"), encoding="utf-8").read()
        self.assertLess(srv.index("ThreadingHTTPServer"), srv.rindex("backend.start_adapter()"))
        self.assertIn("BACKEND_BUILD", srv)


class TestAccountReadOnly(unittest.TestCase):
    def test_parse_rights_41_fields(self):
        from account import parse_future_rights
        v = ["0"] * 41
        v[0], v[1], v[6], v[7], v[13], v[14], v[24], v[25], v[28] = \
            "1000000", "5000", "1005000", "800000", "200000", "150000", "670", "TWD", "800000"
        r = parse_future_rights(",".join(v))
        self.assertEqual(r["equity"], 1005000)
        self.assertEqual(r["initial_margin"], 200000)
        self.assertEqual(r["currency"], "TWD")
        self.assertIsNone(parse_future_rights("##,結束"))
        self.assertIsNone(parse_future_rights("001,查無資料"))

    def test_parse_open_interest_and_masking(self):
        from account import parse_account_data, parse_open_interest
        a = parse_account_data("TF,F020000,群益期貨,1234567,A123456789,王小明")
        self.assertEqual(a["full_account"], "F0200001234567")
        self.assertNotIn("1234567", a["account_masked"])
        self.assertIsNone(parse_account_data("TS,9200,群益證券,1234567,A123456789,王小明"))
        p = parse_open_interest("TO,F0200001234567,TXO39000L6,S,2,0,85.5,A123456789")
        self.assertEqual((p["name"], p["side"], p["qty"], p["avg"]),
                         ("TXO39000L6", "賣出", 2, 85.5))
        self.assertNotIn("A123456789", str(p["raw"]))
        self.assertIsNone(parse_open_interest("001,查無資料,F0200001234567"))

    def test_no_order_methods_anywhere(self):
        # 只讀保證：後端原始碼不得出現任何下單/刪改單函式呼叫
        for fn in ("capital_adapter.py", "account.py", "server.py"):
            src = open(os.path.join(os.path.dirname(__file__), fn), encoding="utf-8").read()
            for bad in ("SendFutureOrder", "SendOptionOrder", "SendDuplexOrder",
                        "CancelOrder", "DecreaseOrder", "CorrectPrice", "UnlockOrder"):
                self.assertNotIn(bad, src, f"{fn} 不得呼叫 {bad}")

    def test_account_init_order_and_cert_hint(self):
        src = open(os.path.join(os.path.dirname(__file__), "capital_adapter.py"),
                   encoding="utf-8").read()
        self.assertLess(src.index("order.SKOrderLib_Initialize()"), src.index("order.ReadCertByID(uid)"))
        self.assertLess(src.index("order.ReadCertByID(uid)"), src.index("order.GetUserAccount()"))
        self.assertLess(src.index("order.GetUserAccount()"), src.index("reply.SKReplyLib_ConnectByID(uid)"))
        self.assertIn("GetFutureRights(uid, full, 1)", src)
        self.assertIn("GetOpenInterestGW(uid, full)", src)
        self.assertIn("cert_required", src)

    def test_alerts_frontend(self):
        core = open(os.path.join(os.path.dirname(__file__), "..", "docs", "js", "core.js"),
                    encoding="utf-8").read()
        self.assertIn("動態關鍵價", core)
        self.assertNotIn("{ p: 39300", core)
        self.assertIn("Alerts.check()", core)
        self.assertIn("30 * 60 * 1000", core)  # 同觸發不重複轟炸
        self.assertIn("AudioContext", core)


if __name__ == "__main__":
    unittest.main()


class TestSpreadPutcheck(unittest.TestCase):
    def test_spread_levels(self):
        from capital_adapter import QuoteStore
        from spread import spread_snapshot
        st = QuoteStore()
        st.put("TX00", {"price": 39571}); st.put("MTX00", {"price": 39576})
        st.put("TM0000", {"price": 39626})
        d = spread_snapshot(st, {})
        lv = {p["pair"]: p["level"] for p in d["pairs"]}
        self.assertEqual(lv["mtx-tx"], "normal")
        self.assertEqual(lv["tmf-tx"], "strong")

    def test_limit_down_puts(self):
        from spread import limit_down_puts
        chain = {"expiry_date": "2026-12-23",
                 "underlying": {"price": 39571, "change": 814},
                 "rows": [{"k": 34000, "p": {"px": 1.0, "bid": 0.5, "ask": 1.5, "vol": 3}},
                          {"k": 39000, "p": {"px": 100}}]}
        d = limit_down_puts(chain)
        self.assertAlmostEqual(d["limit_down"], (39571 - 814) * 0.9, places=1)
        self.assertEqual([x["k"] for x in d["puts"]], [34000])


class ChipTableTest(unittest.TestCase):
    def test_by_code_net_and_inout(self):
        from op_flow import OpFlowTracker
        t = OpFlowTracker({"TX4C": "c"})
        t.observe("TX4C", {"vol": 100, "price": 10, "bid": 9, "ask": 10})
        t.observe("TX4C", {"vol": 160, "price": 10, "bid": 9, "ask": 10})  # 外盤買60
        t.observe("TX4C", {"vol": 200, "price": 9, "bid": 9, "ask": 10})   # 內盤賣40
        v = t.snapshot()["by_code"]["TX4C"]
        self.assertEqual(v["net"], 20)
        self.assertEqual(v["inout"], 60.0)  # ((60-50)/50)*100=20 同影片公式


class ChipAlertsBackendTest(unittest.TestCase):
    def _chain(self, cnet, pnet, inout=50, vol=100):
        return {"atm": 39500, "underlying": {"price": 39571},
                "rows": [{"k": 39500, "c": {"net": cnet, "inout": inout, "vol": vol},
                          "p": {"net": pnet, "inout": 50, "vol": 100}}]}

    def test_flip_fires_and_dedups_30min(self):
        from chip_alerts import ChipAlertMonitor
        sent = []
        m = ChipAlertMonitor(enabled=True, notify=lambda t, x: sent.append(x))
        self.assertEqual(m.evaluate(self._chain(600, 0), now=1000), [])
        out = m.evaluate(self._chain(-600, 0), now=1010)
        self.assertTrue(any(o["type"] == "flip" for o in out) and sent)
        m.evaluate(self._chain(600, 0), now=1020)
        out = m.evaluate(self._chain(-600, 0), now=1030)  # 30分鐘內同條件不重複
        self.assertFalse(any(o["type"] == "flip" for o in out))

    def test_mute_and_type_switches(self):
        from chip_alerts import ChipAlertMonitor
        sent = []
        m = ChipAlertMonitor(settings={"enabled": True, "sound": False,
                                       "types": {"flip": False}},
                             notify=lambda t, x, sound=True: sent.append((x, sound)))
        self.assertFalse(m.sound)
        m.evaluate(self._chain(600, 0), now=1000)
        out = m.evaluate(self._chain(-600, 0), now=1010)
        self.assertFalse(any(o["type"] == "flip" for o in out))  # 翻向類型關閉
        # 靜音測試通知：跳訊息但 sound=False；總開關關閉不跳
        self.assertTrue(m.test_notify())
        self.assertEqual(sent[-1][1], False)
        m.set_settings({"enabled": False})
        n = len(sent)
        self.assertFalse(m.test_notify())
        self.assertEqual(len(sent), n)

    def test_settings_persist(self):
        import tempfile, os
        from chip_alerts import ChipAlertMonitor
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "s.json")
            m = ChipAlertMonitor(settings=True, settings_path=path,
                                 notify=lambda *a, **k: None)
            m.set_settings({"sound": False, "types": {"inout": False}})
            m2 = ChipAlertMonitor(settings=True, settings_path=path,
                                  notify=lambda *a, **k: None)
            self.assertFalse(m2.settings()["sound"])
            self.assertFalse(m2.settings()["types"]["inout"])
            self.assertTrue(m2.settings()["types"]["flip"])

    def test_disabled_no_fire(self):
        from chip_alerts import ChipAlertMonitor
        m = ChipAlertMonitor(enabled=False, notify=lambda t, x: None)
        m.evaluate(self._chain(600, 0), now=1000)
        self.assertEqual(m.evaluate(self._chain(-600, 0), now=1010), [])


class TestReviewFixes(unittest.TestCase):
    """2026-12-21 稽核修正：沒成交=沒報價、CORS 白名單、換約重讀代碼、斷線重連。"""

    def test_zero_price_means_no_quote(self):
        from capital_adapter import _stock_to_quote

        class S:  # 群益沒成交的商品：nClose/nBid/nAsk 都回 0
            bstrStockNo, sDecimal = "TXO39000A7", 2
            nClose = nBid = nAsk = nOpen = nHigh = nLow = 0
            nRef, nTQty = 11800, 0
        q = _stock_to_quote(S())
        self.assertIsNone(q["price"])
        self.assertIsNone(q["bid"])
        self.assertEqual(q["ref"], 118.0)
        store = QuoteStore()
        code = q.pop("code")
        store.put(code, q)
        out = merge_live_chain({"code": "202701", "expiry_date": "2027-01-20",
                                "rows": [{"k": 39000, "c": {"px": 120, "ref": 118}, "p": {}}]},
                               store)
        self.assertEqual(out["rows"][0]["c"]["px"], 120)  # 保留盤後價，不顯示 0

    def test_adapter_accepts_codes_function(self):
        from capital_adapter import CapitalAdapter
        a = CapitalAdapter(QuoteStore(), {}, lambda: ["TX00", "TXO39000A7"])
        self.assertEqual(a.codes, ["TX00", "TXO39000A7"])
        b = CapitalAdapter(QuoteStore(), {}, ["TX00"])
        self.assertEqual(b.codes_fn(), ["TX00"])

    def test_live_codes_follow_chain_and_feed_opflow(self):
        cfg = srv.load_config(None)
        cfg.update({"mode": "off"})
        be = srv.Backend(cfg)
        be.eod_chain = lambda: {"code": "202612W4", "expiry_date": "2026-12-23",
                                "rows": [{"k": 23000}]}
        codes = be.live_codes()
        self.assertEqual(codes[:3], ["TX00", "MTX00", "TM0000"])
        self.assertIn("TX423000L6", codes)
        self.assertIn("TX423000X6", codes)
        be.eod_chain = lambda: {"code": "202701", "expiry_date": "2027-01-20",
                                "rows": [{"k": 23000}]}
        codes2 = be.live_codes()
        self.assertIn("TXO23000A7", codes2)
        self.assertNotIn("TX423000L6", codes2)
        self.assertIn("TX423000L6", be.opflow.code_map)  # 舊合約流量仍認得
        self.assertIn("TXO23000A7", be.opflow.code_map)

    def test_reconnect_wired(self):
        src = open(os.path.join(os.path.dirname(__file__), "capital_adapter.py"),
                   encoding="utf-8").read()
        self.assertIn("LOST_KINDS = (3002, 3021)", src)
        self.assertIn("SKQuoteLib_LeaveMonitor()", src)
        self.assertIn("try_reconnect()", src)
        self.assertIn("refresh_codes()", src)


class TestCorsOrigins(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cfg = srv.load_config(None)
        cfg.update({"mode": "off", "token": ""})  # 免密碼設定（例如 Tailscale）
        cls.backend = srv.Backend(cfg)
        cls.httpd = ThreadingHTTPServer(("127.0.0.1", 0), srv.make_handler(cls.backend))
        cls.port = cls.httpd.server_address[1]
        threading.Thread(target=cls.httpd.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()

    def req(self, path, origin=None, method="GET", data=None):
        h = {"Origin": origin} if origin else {}
        if data is not None:
            h["Content-Type"] = "text/plain"
        r = urllib.request.Request(f"http://127.0.0.1:{self.port}{path}", data=data,
                                   headers=h, method=method)
        try:
            with urllib.request.urlopen(r, timeout=5) as resp:
                return resp.status, resp.headers
        except urllib.error.HTTPError as e:
            return e.code, e.headers

    def test_other_site_cannot_read_account(self):
        st, h = self.req("/api/account", origin="https://evil.example")
        self.assertIsNone(h.get("Access-Control-Allow-Origin"))

    def test_own_pages_can_read(self):
        st, h = self.req("/api/account", origin="https://jasonassss.github.io")
        self.assertEqual(st, 200)
        self.assertEqual(h.get("Access-Control-Allow-Origin"), "https://jasonassss.github.io")

    def test_same_origin_and_no_origin_ok(self):
        self.assertEqual(self.req("/api/account")[0], 200)
        st, _ = self.req("/api/store/zz_cors_test", origin=f"http://127.0.0.1:{self.port}",
                         method="PUT", data=b"[]")
        self.assertEqual(st, 200)
        p = os.path.join(os.path.dirname(__file__), "data", "zz_cors_test.json")
        if os.path.exists(p):
            os.remove(p)

    def test_other_site_cannot_write(self):
        st, _ = self.req("/api/store/zz_cors_evil", origin="https://evil.example",
                         method="PUT", data=b"[]")
        self.assertEqual(st, 403)
        self.assertFalse(os.path.exists(os.path.join(os.path.dirname(__file__), "data",
                                                     "zz_cors_evil.json")))
        st, _ = self.req("/api/chip-alerts", origin="https://evil.example",
                         method="POST", data=b'{"enabled": false}')
        self.assertEqual(st, 403)

    def test_preflight_private_network(self):
        r = urllib.request.Request(f"http://127.0.0.1:{self.port}/api/chain", method="OPTIONS",
                                   headers={"Origin": "https://jasonassss.github.io",
                                            "Access-Control-Request-Private-Network": "true"})
        with urllib.request.urlopen(r, timeout=5) as resp:
            self.assertEqual(resp.headers.get("Access-Control-Allow-Private-Network"), "true")


class TestRealtime7(unittest.TestCase):
    def test_match_overseas_symbols(self):
        from capital_adapter import match_overseas_symbols, overseas_key_for_symbol
        rows = ["SGX,新加坡,TWN0000,富時台灣", "HKEX,港交所,MTW0000,摩台",
                "ICE,洲際,DX0000,美元指數", "FX,匯率,SUSDTWD,美元台幣", "##,##,##,##"]
        m = match_overseas_symbols(rows)
        self.assertEqual(m["ftse"]["symbol"], "SGX,TWN0000")
        self.assertEqual(m["msci"]["symbol"], "HKEX,MTW0000")
        self.assertFalse(m["msci"]["different"])
        self.assertEqual(m["usdtwd"]["symbol"], "FX,SUSDTWD")
        self.assertEqual(overseas_key_for_symbol("ICE,DX0000", m), "dxy")
        m2 = match_overseas_symbols(["EUREX,歐洲,FMTW0000,摩根台灣NTR"])
        self.assertTrue(m2["msci"]["different"])

    def test_indices_live_and_delayed(self):
        be = srv.Backend(srv.load_config(None))
        be.store.put("TSEA", {"price": 39000, "ref": 38437})
        import datetime as dt
        from capital_adapter import TW
        out = be.indices(now=dt.datetime(2026, 12, 21, 11, 30, tzinfo=TW))
        self.assertTrue(out["items"]["taiex"]["live"])
        self.assertEqual(out["items"]["taiex"]["source"], "群益即時")
        self.assertFalse(out["items"]["ftse"]["live"])
        self.assertEqual(out["items"]["ftse"]["source"], "延遲")
        self.assertIn("TSEA", be.live_codes())
        self.assertIn("OTCA", be.live_codes())

    def test_domestic_stale_detection(self):
        # 2026-12-21 真機：國內事件 11:01 凍結、無斷線事件，畫面停舊價。
        import datetime as dt
        from capital_adapter import TW, in_domestic_session, quote_age_sec
        mon = dt.datetime(2026, 12, 21, 11, 30, tzinfo=TW)   # 週一盤中
        self.assertTrue(in_domestic_session(mon))
        self.assertFalse(in_domestic_session(mon.replace(hour=14, minute=30)))
        self.assertTrue(in_domestic_session(mon.replace(hour=23, minute=0)))
        self.assertTrue(in_domestic_session(mon.replace(day=22, hour=2, minute=0)))
        self.assertFalse(in_domestic_session(mon.replace(day=26, hour=11, minute=0)))  # 週六
        self.assertAlmostEqual(quote_age_sec("2026-12-21T11:01:12+08:00", mon),
                               29 * 60 - 12, delta=1)
        self.assertIsNone(quote_age_sec(None, mon))
        src = pathlib.Path(__file__).with_name("capital_adapter.py").read_text(encoding="utf-8")
        self.assertIn("domestic_stale_check", src)
        self.assertIn("grace=False", src)  # 重訂閱不重置計時，才能走到重連
        # indices 標 stale，不假裝即時
        be = srv.Backend(srv.load_config(None))
        be.store.put("TSEA", {"price": 39000, "ref": 38437})
        be.store._q["TSEA"]["updated"] = "2026-12-21T11:01:12+08:00"
        item = be.indices(now=mon)["items"]["taiex"]
        self.assertTrue(item["stale"])
        self.assertEqual(item["source"], "群益停滯")

    def test_overseas_official_method_names(self):
        # 官方說明 4-5：訂閱 SKOSQuoteLib_RequestStocks（頁號固定 1）、
        # 商品清單 SKOSQuoteLib_RequestOverseaProducts / OnOverseaProducts、
        # 報價事件 OnNotifyQuoteLONG(nIndex) 單參數、結構 SKFOREIGNLONG。
        # 舊版寫 osq.RequestStocks(-1) 方法不存在，海外四項從未訂閱成功。
        import pathlib
        src = pathlib.Path(__file__).with_name("capital_adapter.py").read_text(
            encoding="utf-8")
        self.assertIn("SKOSQuoteLib_RequestStocks", src)
        self.assertIn("SKOSQuoteLib_RequestOverseaProducts", src)
        self.assertIn("OnOverseaProducts", src)
        self.assertIn("SKFOREIGNLONG", src)
        self.assertNotIn("RequestStocks(-1", src)
        self.assertNotIn("osq.RequestStocks", src)


class TestKlines(unittest.TestCase):
    def test_parse_kline_row(self):
        from capital_adapter import dedupe_bars, parse_kline_row
        self.assertEqual(parse_kline_row("2026/12/18 09:01, 100, 105, 99, 104, 12"),
                         {"d": "2026-12-18 09:01", "o": 100.0, "h": 105.0,
                          "l": 99.0, "c": 104.0, "v": 12.0})
        self.assertEqual(parse_kline_row("2026/12/18, 100, 105, 99, 104, 0")["d"],
                         "2026-12-18")
        self.assertIsNone(parse_kline_row("##"))
        self.assertIsNone(parse_kline_row("2026/12/18, 0, 0, 0, 0, 0"))
        self.assertEqual(len(dedupe_bars([{"d": "2026-01-01"}, {"d": "2026-01-01"}])), 1)

    def test_store_klines_and_mock(self):
        from capital_adapter import MockAdapter, QuoteStore
        store = QuoteStore()
        MockAdapter(store, {"rows": [], "underlying": {"price": 39000}}, "{root}").start()
        snap = store.kline_snapshot()
        for key in ("taiex", "tx", "ftse", "msci", "tpex", "dxy", "usdtwd"):
            self.assertGreater(len(snap[key]["minute"]["bars"]), 1000)
            self.assertGreater(len(snap[key]["daily"]["bars"]), 300)


class TestVixLive(unittest.TestCase):
    def test_tw_vix_candidate_live(self):
        be = srv.Backend(srv.load_config(None))
        be.store.put("TXVIX", {"price": 36.5, "ref": 37.52})
        item = be.indices()["items"]["tw_vix"]
        self.assertTrue(item["live"]); self.assertFalse(item["approx"])
        self.assertEqual(item["price"], 36.5)
        # 候選代碼擴大再試訂，驗不過只記 diag 不顯示頂欄
        self.assertIn("TXVIX", be.live_codes())
        self.assertIn("VIXTWN", be.live_codes())

    def test_tw_vix_atm_iv_approx(self):
        # 無群益 VIX 代碼時，用即時 TXO 價平 IV 自算近似並明標
        be = srv.Backend(srv.load_config(None))
        # 灌即時報價讓 chain live：台指期＋價平附近履約價
        be.store.put("TX00", {"price": 39500, "ref": 38757})
        from capital_adapter import chain_root, option_code
        ch = be.eod_chain(); root = chain_root(ch["code"])
        for r in ch["rows"]:
            if abs(r["k"] - 39500) <= 200:
                for side in ("c", "p"):
                    px = (r[side].get("px") or 300)
                    be.store.put(option_code(root, r["k"], ch["expiry_date"], side,
                                             be.template), {"price": px, "ref": px})
        item = be.indices()["items"]["tw_vix"]
        self.assertTrue(item["live"]); self.assertTrue(item["approx"])
        self.assertIn("自算近似", item["source"])
        self.assertTrue(5 < item["price"] < 150)

    def test_tw_vix_no_live_no_fake(self):
        be = srv.Backend(srv.load_config(None))
        item = be.indices()["items"]["tw_vix"]
        self.assertFalse(item["live"]); self.assertIsNone(item["price"])


class TestWatchTodayClose(unittest.TestCase):
    """2026-12-22 自選停昨收：heatmap 批次失敗也要回自選今日價＋報價日。"""

    def test_heatmap_error_still_returns_watch_with_date(self):
        be = srv.Backend(srv.load_config(None))
        be._watch_fallback = lambda: [
            ["2330", "台積電", "上市", "半導體", 2145.0, -2.28, 0, 21921000, "2026-12-22"],
            ["2412", "中華電信", "上市", "通信網路", 172.5, 0.0, 0, 7354000, "2026-12-22"]]
        import urllib.request as u
        orig = u.urlopen
        u.urlopen = lambda *a, **k: (_ for _ in ()).throw(OSError("MIS blocked"))
        try:
            out = be.heatmap()
        finally:
            u.urlopen = orig
        self.assertIn("error", out)
        watch = {r[0]: r for r in out["watch"]}
        self.assertEqual(watch["2330"][4], 2145.0)
        self.assertEqual(watch["2330"][8], "2026-12-22")
        self.assertEqual(watch["2412"][4], 172.5)

    def test_live_codes_include_watch_stocks(self):
        be = srv.Backend(srv.load_config(None))
        codes = be.live_codes()
        self.assertIn("2330", codes)
        self.assertIn("2412", codes)


class TestMinuteLive(unittest.TestCase):
    """2026-12-22 台指期分K停前一日13:45：即時延伸＋夜盤重抓＋按需觸發。"""

    def test_overlay_appends_today_night_bar(self):
        from capital_adapter import TW, QuoteStore
        store = QuoteStore()
        store.put("TX00", {"price": 39880, "ref": 39873, "vol": 1234})
        items = {"tx": {"minute": {"bars": [
            {"d": "2026-12-21 13:45", "o": 39870, "h": 39875,
             "l": 39860, "c": 39873, "v": 10}], "error": ""}}}
        now = dt.datetime(2026, 12, 22, 17, 23, tzinfo=TW)
        store._q["TX00"]["updated"] = "2026-12-22T17:23:05+08:00"
        out = srv.overlay_live_minute(items, store, "TX00", now=now)
        bars = out["tx"]["minute"]["bars"]
        self.assertEqual(bars[-1]["d"], "2026-12-22 17:23")  # 今天夜盤這根
        self.assertEqual(bars[-1]["c"], 39880)
        self.assertTrue(bars[-1]["live"])
        self.assertEqual(out["tx"]["minute"]["last_bar"], "2026-12-22 17:23")
        # 歷史停昨日＝過舊，需觸發重抓補完整今日日盤+夜盤
        self.assertTrue(srv.klines_stale(out, now=now))

    def test_overlay_extends_same_minute_and_fresh_not_stale(self):
        from capital_adapter import TW, QuoteStore
        store = QuoteStore()
        store.put("TX00", {"price": 39900, "ref": 39873})
        store._q["TX00"]["updated"] = "2026-12-22T17:23:40+08:00"
        items = {"tx": {"minute": {"bars": [
            {"d": "2026-12-22 17:22", "o": 39880, "h": 39890,
             "l": 39875, "c": 39885, "v": 5},
            {"d": "2026-12-22 17:23", "o": 39885, "h": 39895,
             "l": 39880, "c": 39890, "v": 3}], "error": ""}},
            "taiex": {"minute": {"bars": [
                {"d": "2026-12-22 13:30", "o": 1, "h": 1, "l": 1, "c": 1,
                 "v": 1}], "error": ""}},
            "tpex": {"minute": {"bars": [
                {"d": "2026-12-22 13:30", "o": 1, "h": 1, "l": 1, "c": 1,
                 "v": 1}], "error": ""}},
            "s2330": {"minute": {"bars": [
                {"d": "2026-12-22 13:30", "o": 1, "h": 1, "l": 1, "c": 1,
                 "v": 1}], "error": ""}},
            "s2412": {"minute": {"bars": [
                {"d": "2026-12-22 13:30", "o": 1, "h": 1, "l": 1, "c": 1,
                 "v": 1}], "error": ""}}}
        now = dt.datetime(2026, 12, 22, 17, 23, tzinfo=TW)
        out = srv.overlay_live_minute(items, store, "TX00", now=now)
        last = out["tx"]["minute"]["bars"][-1]
        self.assertEqual((last["h"], last["c"]), (39900, 39900))
        self.assertFalse(srv.klines_stale(out, now=now))

    def test_overlay_skips_stale_quote_and_closed_session(self):
        from capital_adapter import TW, QuoteStore
        store = QuoteStore()
        store.put("TX00", {"price": 39880, "ref": 39873})
        store._q["TX00"]["updated"] = "2026-12-22T16:00:00+08:00"  # 停滯83分
        items = {"tx": {"minute": {"bars": [], "error": ""}}}
        now = dt.datetime(2026, 12, 22, 17, 23, tzinfo=TW)
        out = srv.overlay_live_minute(items, store, "TX00", now=now)
        self.assertEqual(out["tx"]["minute"]["bars"], [])  # 不拿停滯價假造K棒

    def test_set_kline_empty_preserves_old_bars(self):
        from capital_adapter import QuoteStore
        store = QuoteStore()
        bars = [{"d": "2026-12-22 09:01", "o": 1, "h": 2, "l": 1, "c": 2, "v": 3}]
        store.set_kline("tx", "minute", bars, source="群益歷史K")
        store.set_kline("tx", "minute", [], error="群益歷史K逾時未回（90秒）")
        snap = store.kline_snapshot()["tx"]["minute"]
        self.assertEqual(snap["bars"], bars)  # 重抓失敗不洗掉分K
        self.assertIn("逾時", snap["error"])

    def test_kline_refresh_request_throttled_and_consumed(self):
        from capital_adapter import QuoteStore
        store = QuoteStore()
        self.assertTrue(store.request_kline_refresh())
        self.assertFalse(store.request_kline_refresh())  # 2分鐘節流
        self.assertTrue(store.consume_kline_refresh())
        self.assertFalse(store.consume_kline_refresh())

    def test_night_and_overseas_refresh_wired(self):
        src = pathlib.Path(__file__).with_name(
            "capital_adapter.py").read_text(encoding="utf-8")
        # 夜盤在 in_domestic_session 內重抓、海外平日重抓、按需觸發消費
        self.assertIn("in_domestic_session(_now_tw) and now >= "
                      "kline_refresh[\"next_at\"]", src)
        self.assertIn("overseas_kline_refresh_due(_now_tw)", src)
        self.assertIn("store.consume_kline_refresh()", src)
        from capital_adapter import TW, overseas_kline_refresh_due
        self.assertTrue(overseas_kline_refresh_due(
            dt.datetime(2026, 12, 22, 17, 23, tzinfo=TW)))   # 週二傍晚
        self.assertFalse(overseas_kline_refresh_due(
            dt.datetime(2026, 12, 27, 12, 0, tzinfo=TW)))    # 週日
