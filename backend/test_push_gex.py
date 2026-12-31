#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""每小時推播的 GEX 要和即時推播 wall_push.py 同一組數字（不連網、不送出）。"""
import datetime as dt
import os
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(os.path.dirname(HERE), "push")]
import push  # noqa: E402
import test_iv_parity as t  # noqa: E402
import wall_push as w  # noqa: E402

C = {"rows": t.rows(39015, lambda k, s: 5000 if (k, s) in ((39500, "c"), (38500, "p")) else 1000 + k % 700), "expiry_date": t.EXP, "data_date": t.EOD, "underlying": {"price": 39205}}


class TestPushGex(unittest.TestCase):
    def test_same_as_wall_push(self):
        for spot, live in ((39205, t.legs(39015)), (38650, t.legs(38460)), (38650, {}), (38650, None)):
            a, b = push.gex(C, spot, t.NOW, live), w.gex(C["rows"], spot, t.EXP, t.NOW, live, t.EOD)
            self.assertEqual((a[0], a[1], a[3]), (b["up"], b["dn"], b["from"]))
            self.assertAlmostEqual(a[2], b["net"] / 1e8, places=6)

    def test_earlier_point_shifts_underlying(self):
        """一小時前的 GEX：沿用現在的 IV、標的價平移同樣點數。"""
        L, early = t.legs(39015), t.NOW - dt.timedelta(hours=1)
        a = push.gex(C, 39205, t.NOW, L, (39205, t.NOW))
        self.assertEqual(a, push.gex(C, 39205, t.NOW, L))
        self.assertNotEqual(a[2], push.gex(C, 39505, early, L, (39205, t.NOW))[2])

    def test_mis_quote_parse(self):
        orig = push.js
        push.js = lambda *a: {"RtData": {"QuoteList": [{"SymbolID": "TXU38500A7-O", "CBestBidPrice": "10.5", "CBestAskPrice": "11"},
                                                        {"SymbolID": "TXU38500M7-O", "CBestBidPrice": "", "CBestAskPrice": "7"}, {"SymbolID": "X"}]}}
        try:
            self.assertEqual(push.opt_quotes({"code": "202701F1"}, False), {(38500, "c"): {"bid": 10.5, "ask": 11.0}, (38500, "p"): {"bid": 0.0, "ask": 7.0}})
        finally:
            push.js = orig


if __name__ == "__main__":
    unittest.main()
