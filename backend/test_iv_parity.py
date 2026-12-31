#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""同到期日買賣權反推標的價與 IV 的測試（不連網、不發訊息）。"""
import datetime as dt
import os
import random
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import capital_adapter as ca  # noqa: E402
import iv_parity as ip  # noqa: E402
import wall_push as w  # noqa: E402

NOW = dt.datetime(2026, 12, 31, 10, 0, tzinfo=ip.TW)
EXP, EOD = "2027-01-04", "2026-12-30"
KS = range(37500, 40501, 100)


def vol(k, F):
    return .30 - .9 * (k - F) / F


def legs(F, now=NOW, wide=2, age=0):
    """真實標的價 F 的一整串掛單。"""
    T, t = ip.years(EXP, now), (now - dt.timedelta(seconds=age)).isoformat()
    out = {}
    for k in KS:
        for s in "cp":
            px = ip.black76(F, k, T, vol(k, F), s)
            out[k, s] = {"bid": max(.1, px - wide / 2), "ask": max(.1, px - wide / 2) + wide, "t": t}
    return out


def rows(F, oi=lambda k, s: 300):
    T = ip.years(EXP, dt.datetime(2026, 12, 30, 13, 45, tzinfo=ip.TW))
    return [{"k": k, **{s: {"oi": oi(k, s), "settle": ip.black76(F, k, T, vol(k, F), s)} for s in "cp"}} for k in KS]


class TestParity(unittest.TestCase):
    def test_live_recovers_true_price_and_iv(self):
        """台指期比同到期標的價高 190 點（12/30 實例）：反推價與 IV 都要還原，不受台指期影響。"""
        sm = ip.smile(rows(39300), 39205, EXP, NOW, legs(39015), EOD)
        self.assertEqual(sm["from"], "parity")
        self.assertAlmostEqual(sm["F"], 39015, delta=1)
        for k in range(38000, 40001, 100):
            self.assertAlmostEqual(sm["iv"][k], vol(k, 39015), delta=.004)

    def test_follows_live_quotes_not_eod(self):
        """盤後資料和台指期都沒變，只有盤中掛單變：反推價要跟著掛單走。"""
        r = rows(39300)
        self.assertAlmostEqual(ip.smile(r, 39205, EXP, NOW, legs(38500), EOD)["F"], 38500, delta=1)
        self.assertAlmostEqual(ip.smile(r, 39205, EXP, NOW, legs(38700), EOD)["F"], 38700, delta=1)

    def test_bad_quotes_are_dropped(self):
        L = legs(39015)
        old = (NOW - dt.timedelta(minutes=6)).isoformat()
        L[39000, "c"] = {"bid": 2000, "ask": 2001, "t": old}           # 太舊
        L[39100, "p"] = {"bid": None, "ask": 900, "t": NOW.isoformat()}  # 單邊
        L[39200, "c"] = {"bid": 900, "ask": 100, "t": NOW.isoformat()}   # 買高於賣
        L[38000, "p"] = {"bid": 700, "ask": 702, "t": NOW.isoformat()}   # 比高履約價的賣權還貴
        Q = ip.live_quotes(L, NOW)
        for k in ((39000, "c"), (39100, "p"), (39200, "c"), (38000, "p")):
            self.assertNotIn(k, Q)
        self.assertAlmostEqual(ip.forward(Q), 39015, delta=1)

    def test_fallback_to_future_when_not_enough(self):
        """全部掛單都太舊或價差太寬：標的價退回台指期，IV 用盤後那個時間點反推。"""
        for L in (legs(39015, age=400), legs(39015, wide=900), {}, None, dict(list(legs(39015).items())[:4])):
            sm = ip.smile(rows(39015), 39205, EXP, NOW, L, EOD)
            self.assertEqual((sm["from"], sm["F"]), ("future", 39205))
            self.assertAlmostEqual(sm["iv"][39000], vol(39000, 39015), delta=.002)

    def test_eod_snapshot_uses_parity(self):
        sm = ip.smile(rows(39015), 39205, EXP, dt.datetime(2026, 12, 30, 13, 45, tzinfo=ip.TW))
        self.assertEqual(sm["from"], "parity")
        self.assertAlmostEqual(sm["F"], 39015, delta=1)

    def test_gex_random_noise_stable(self):
        """掛單隨機跳動 ±半個價差，反推價誤差要很小。"""
        rnd = random.Random(1)
        for _ in range(50):
            L = legs(39015, wide=6)
            for o in L.values():
                d = rnd.uniform(-2, 2)
                o["bid"], o["ask"] = max(.1, o["bid"] + d), max(.2, o["ask"] + d)
            self.assertAlmostEqual(ip.forward(ip.live_quotes(L, NOW)), 39015, delta=4)


class TestWallPushParity(unittest.TestCase):
    def setUp(self):
        self.sent = []
        self.p = w.WallPush(lambda t, silent: self.sent.append((t, silent)) or 1, lambda i, t: None)
        self.base = {"code": "202701F1", "data_date": EOD, "expiry_date": EXP, "expiry": "測試", "underlying": {"price": 39205},
                     "rows": rows(39015, lambda k, s: 5000 if (k, s) in ((39500, "c"), (38500, "p")) else 1500)}

    def step(self, sec, live, spot=39205):
        return self.p.step(self.base, spot, NOW + dt.timedelta(seconds=sec), live)

    def test_method_change_is_not_pushed(self):
        """換算法後第一次啟動：舊狀態留下的 GEX 基準不能推成「盤中變動」。"""
        self.step(0, legs(39015))
        self.p.s.pop("gex_ver")
        self.p.s["gref"] = {"up": 40400, "dn": 37600, "pos": not self.p.s["gref"]["pos"]}
        for i in range(1, 5):
            self.step(i * 60, legs(39015, NOW + dt.timedelta(seconds=i * 60)))
        self.assertEqual([t for t, s in self.sent if not s and "GEX" in t], [])

    def test_live_gex_uses_parity_and_marks_fallback(self):
        self.step(0, legs(39015))
        self.assertEqual(self.p.s["gex"]["from"], "parity")
        self.assertAlmostEqual(self.p.s["gex"]["F"], 39015, delta=1)
        self.step(60, legs(38900, NOW + dt.timedelta(seconds=60)))
        self.assertAlmostEqual(self.p.s["gex"]["F"], 38900, delta=1)     # 台指期沒動，掛單動了就要跟上
        self.step(420, legs(38900, NOW + dt.timedelta(seconds=60)))      # 掛單停住 6 分鐘
        self.assertEqual((self.p.s["gex"]["from"], self.p.s["gex"]["F"]), ("future", 39205))


class TestMergeQuotes(unittest.TestCase):
    def test_one_sided_live_quote_does_not_keep_yesterday(self):
        """盤中只剩單邊掛單：另一邊要留空，不可留昨天盤後的掛單。"""
        chain = {"code": "202701F1", "data_date": EOD, "expiry_date": EXP, "underlying": {"price": 39205},
                 "rows": [{"k": 39000, "c": {"px": 575, "bid": 570, "ask": 580}, "p": {"px": 555, "bid": 550, "ask": 560}}]}
        st = ca.QuoteStore()
        root = ca.chain_root("202701F1")
        st.put(ca.option_code(root, 39000, EXP, "p"), {"price": 900, "bid": 825, "ask": None})
        o = ca.merge_live_chain(chain, st)["rows"][0]["p"]
        self.assertEqual((o["bid"], o["ask"]), (825, None))


if __name__ == "__main__":
    unittest.main()
