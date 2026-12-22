#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""盤中即時推播測試（不連網、不發真訊息）。"""
import datetime as dt
import json
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import wall_push as w  # noqa: E402

T0 = dt.datetime(2026, 12, 23, 9, 0, tzinfo=w.TW)


def base(code="202612F4", date="2026-12-22", exp="2026-12-28", call=40000, put=38000):
    rows = [{"k": k, "c": {"oi": 5000 if k == call else 200, "px": max(5, 39000 - k + 300) if k < 39000 else max(3, 300 - (k - 39000) * .25)},
             "p": {"oi": 4000 if k == put else 200, "px": max(3, 300 - (39000 - k) * .25) if k <= 39000 else k - 39000 + 300}}
            for k in range(37500, 40501, 100)]
    return {"code": code, "data_date": date, "expiry_date": exp, "expiry": "測試", "underlying": {"price": 39000}, "rows": rows}


class Fake:
    def __init__(self):
        self.sent, self.edits, self.fail = [], [], False

    def send(self, t, silent):
        if self.fail:
            raise RuntimeError("net")
        self.sent.append((t, silent))
        return len(self.sent)

    def edit(self, i, t):
        self.edits.append((i, t))

    def loud(self):
        return [t for t, s in self.sent if not s]


class TestWallPush(unittest.TestCase):
    def setUp(self):
        self.f = Fake()
        self.p = w.WallPush(self.f.send, self.f.edit)

    def go(self, spot, sec, b=None, flow=None):
        return self.p.step(b or base(), spot, T0 + dt.timedelta(seconds=sec), None, flow)

    def test_price_events_once(self):
        self.go(39000, 0)
        self.assertEqual(self.f.loud(), [])
        self.assertIn("靠近最大壓力牆 40,000", self.go(39900, 60)[0])
        self.assertEqual(self.go(39850, 65) + self.go(39890, 70), [])      # 區內晃動不重複
        self.assertIn("站上最大壓力牆", self.go(40050, 120)[0])
        self.assertIn("又跌回", self.go(39950, 180)[0])
        self.assertEqual(self.go(40050, 240), [])                           # 30分內不重複
        self.assertIn("站上", self.go(39940, 2000) and "" or self.go(40060, 2010)[0])

    def test_support_side(self):
        self.go(39000, 0)
        self.assertIn("靠近最大支撐牆 38,000", self.go(38080, 60)[0])
        self.assertIn("跌破最大支撐牆", self.go(37950, 120)[0])

    def test_start_already_broken_silent(self):
        self.assertEqual([x for x in self.go(40100, 0) if "站上" in x], [])

    def test_send_failure_retries(self):
        self.go(39000, 0)
        self.f.fail = True
        with self.assertRaises(RuntimeError):
            self.go(39900, 60)
        self.f.fail = False
        self.assertEqual(len(self.go(39900, 65)), 1)

    def test_card_edits_not_spam(self):
        for s in range(0, 600, 5):
            self.go(39000 + s % 7, s)
        self.assertEqual(len(self.f.sent), 1)
        self.assertTrue(self.f.sent[0][1])
        self.assertTrue(8 <= len(self.f.edits) <= 10)

    def test_new_oi_and_settlement(self):
        self.go(39000, 0)
        out = self.go(39000, 60, base(date="2026-12-23", call=39800))
        self.assertIn("未平倉更新", out[0])
        self.assertIn("39,800", out[0])
        self.assertEqual(self.p.step(base(exp="2026-12-23"), 39900, T0.replace(hour=13, minute=31)), [])

    def test_flow_needs_five_minutes(self):
        for s in range(0, 360, 5):
            self.go(39000, s, flow=(39500, 38500))
        self.assertEqual(self.f.loud(), [])
        self.assertEqual(self.go(39000, 400, flow=(39600, 38500)), [])
        self.go(39000, 405, flow=(39500, 38500))                            # 跳一下就回來：不響
        got = [x for s in range(410, 760, 5) for x in self.go(39000, s, flow=(39700, 38500))]
        self.assertEqual(len(got), 1)
        self.assertIn("SC 壓力牆 39,500 → 39,700", got[0])

    def test_restart_keeps_state(self):
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "x", "s.json")
            a = w.WallPush(self.f.send, self.f.edit, path)
            a.step(base(), 39000, T0)
            a.step(base(), 39900, T0 + dt.timedelta(seconds=60))
            n = len(self.f.sent)
            b = w.WallPush(self.f.send, self.f.edit, path)
            b.step(base(), 39900, T0 + dt.timedelta(seconds=70))
            self.assertEqual(len(self.f.sent), n)

    def test_local_outlet(self):
        got = []
        o = w.LocalOutlet(lambda a, b: got.append(b))
        p = w.WallPush(o.send, o.edit)
        p.step(base(), 39000, T0)
        p.step(base(), 39900, T0 + dt.timedelta(seconds=60))
        self.assertEqual(len(got), 1)
        self.assertIn("台指 39,900", o.snapshot()["card"])
        self.assertEqual(o.snapshot()["events"][0]["text"], got[0])

    def test_outlet_telegram_and_hint(self):
        tg, ed = [], []
        o = w.LocalOutlet(None)
        out = w.Outlet(o, (lambda t, q: (tg.append(t), 77)[1], lambda i, t: ed.append(i)))
        p = w.WallPush(out.send, out.edit)
        p.step(base(), 39000, T0, outlook="方向：測試")
        p.step(base(), 37950, T0 + dt.timedelta(seconds=60), outlook="方向：測試")
        self.assertIn("跌破最大支撐牆", tg[-1])
        self.assertIn("接下來怎麼看：過去收盤跌破後", tg[-1])
        self.assertIn("方向：測試", tg[-1])
        self.assertEqual(ed, [77])                      # 看板用 Telegram 的訊息編號更新
        self.assertEqual(o.snapshot()["events"][-1]["text"], tg[-1])

    def test_same_as_website(self):
        """真實盤後檔：牆與 GEX 要和網站、每日推播一致（資料換日時只檢查有值）。"""
        p = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "docs", "data", "chain.json")
        with open(p, encoding="utf-8") as f:
            c = json.load(f)
        if c["data_date"] != "2026-12-22":
            self.skipTest("資料已換日")
        lv = w.levels(c["rows"], c["underlying"]["price"])
        self.assertEqual([x["k"] for x in lv], [40000, 38500, 38000])
        g = w.gex(c["rows"], 38952, c["expiry_date"], dt.datetime(2026, 12, 22, 13, 45, tzinfo=w.TW))
        self.assertEqual((g["up"], g["dn"], round(g["net"] / 1e8, 2)), (39000, 38000, 18.82))


if __name__ == "__main__":
    unittest.main()
