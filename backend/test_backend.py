#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""後端測試（Linux 可跑）：代碼組裝、即時價合併、退回盤後、HTTP 端點、token。"""
import json
import os
import sys
import threading
import unittest
import urllib.request
from http.server import ThreadingHTTPServer

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from capital_adapter import QuoteStore, chain_root, merge_live_chain, option_code  # noqa: E402
import server as srv  # noqa: E402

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


class TestMerge(unittest.TestCase):
    def test_fallback_eod_when_no_quotes(self):
        out = merge_live_chain(CHAIN, QuoteStore())
        self.assertFalse(out["live"])
        self.assertIn("盤後", out["source"])
        self.assertEqual(out["rows"][0]["c"]["px"], 100.0)

    def test_live_merge(self):
        store = QuoteStore()
        store.put("TX00", {"price": 39010, "ref": 38757})
        store.put("TX439000L6", {"price": 150.0, "bid": 149.0, "ask": 151.0,
                                 "vol": 33, "ref": 90.0})
        out = merge_live_chain(CHAIN, store)
        self.assertTrue(out["live"])
        self.assertFalse(out["eod"])
        self.assertEqual(out["underlying"]["price"], 39010)
        self.assertEqual(out["underlying"]["change"], 253)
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

    def test_config_example_has_no_secrets(self):
        ex = json.load(open(os.path.join(srv.HERE, "config.example.json"),
                            encoding="utf-8"))
        self.assertEqual(ex["capital_id"], "")
        self.assertEqual(ex["capital_password"], "")
        self.assertEqual(ex["token"], "")


if __name__ == "__main__":
    unittest.main()
