#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""推播留底與對答案測試（不連網、只寫暫存資料夾）。"""
import datetime as dt
import json
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import push_log as g  # noqa: E402
import wall_push as w  # noqa: E402

T0 = dt.datetime(2026, 12, 23, 9, 0, tzinfo=g.TW)


class PushLog(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.d = self.tmp.name

    def tearDown(self):
        self.tmp.cleanup()

    def test_classify(self):
        for t, want in (("🚨 台指 38,052 站上第一壓力 38,000", ("broke", 1)), ("🚨 台指 37,950 跌破最大支撐牆 38,000", ("broke", -1)),
                        ("📉 跌破第一支撐 38,000 後再延伸 130 點（台指 37,870）", ("ext", -1)), ("✅ 跌回第一壓力 38,000 下方", ("hold", -1)),
                        ("✅ 站回最大支撐牆 38,000 上方", ("hold", 1)), ("⚠️ 守住後又跌破最大支撐牆 38,000", ("rebreak", -1)),
                        ("⚠️ 跌回後又站上第一壓力 38,000", ("rebreak", 1)), ("🧱 台指 37,896 靠近第一壓力", ("near", 0)),
                        ("🧱 未平倉更新（12/28 盤後）", ("oi", 0)), ("⚡ GEX 上方集中價位", ("gex", 0))):
            self.assertEqual(g.classify(t), want, t)

    def test_real_messages_are_classified(self):
        """wall_push 真的產生的字樣要認得，改字樣時這裡會先壞。"""
        import test_wall_push as tw
        f = tw.Fake()
        p = w.WallPush(f.send, f.edit)
        for s, px in ((0, 38300), (60, 38080), (120, 37950), (400, 37850), (410, 38100), (600, 38100), (700, 37950)):
            p.step(tw.base(), px, T0 + dt.timedelta(seconds=s))
        self.assertEqual([g.classify(t) for t in f.loud() if not t.startswith("⚡")],
                         [("near", 0), ("broke", -1), ("ext", -1), ("hold", 1), ("rebreak", -1)])

    def test_score_and_stale_minutes(self):
        os.makedirs(os.path.join(self.d, "opflow_days"))
        under = {f"{9 + i // 60:02d}:{i % 60:02d}": 38000 + i for i in range(121)}     # 每分鐘漲 1 點
        under["16:00"] = 99999                                                          # 收盤後殘留，不可採用
        with open(os.path.join(self.d, "opflow_days", "2026-12-23.json"), "w", encoding="utf-8") as f:
            json.dump({"day": "2026-12-23", "first_at": "2026-12-23T09:00:00+08:00", "last_at": "2026-12-23T11:00:00+08:00", "under": under}, f)
        self.assertEqual(len(g.prices(self.d)), 121)
        g.record("wall", "🚨 台指 38,010 站上第一壓力 38,000", T0 + dt.timedelta(minutes=10), self.d)
        g.record("wall", "✅ 跌回第一壓力 38,000 下方（台指 38,020）", T0 + dt.timedelta(minutes=20), self.d)
        g.record("sched", "台指 38,000 早報", T0, self.d)
        S = g.score(g.load(self.d), g.prices(self.d))
        self.assertEqual((S["broke"][30]["hit"], S["broke"][30]["avg"], S["broke"][60]["base"]), (100, 30, 100))
        self.assertEqual((S["hold"][60]["hit"], S["hold"][60]["avg"]), (0, -60))
        self.assertIn("樣本不足", g.report(self.d))
        self.assertFalse(g.daily(T0, self.d))
        self.assertTrue(g.daily(T0.replace(hour=14), self.d))

    def test_import_export_no_duplicates(self):
        ts = str(int(T0.timestamp()))
        j = {"messages": [
            {"type": "message", "date_unixtime": ts, "text": ["🚨 台指 38,052 站上第一壓力 ", {"type": "bold", "text": "38,000"}]},
            {"type": "message", "date_unixtime": ts, "text": "/start"},
            {"type": "message", "date_unixtime": ts, "text": "📍 即時看板（日盤，每分鐘更新）\n台指 38,000"},
            {"type": "service", "date_unixtime": ts, "text": ""}]}
        rows = g.parse_export(j)
        self.assertEqual([r[2] for r in rows], ["🚨 台指 38,052 站上第一壓力 38,000"])
        self.assertEqual((g.add_old(rows, self.d), g.add_old(rows, self.d)), (1, 0))
        self.assertEqual(g.load(self.d)[0]["px"], 38052)

    def test_outlet_logs_only_sent_alerts(self):
        got = []

        def bad(t, q):
            raise RuntimeError("net")
        o = w.LocalOutlet(None)
        w.Outlet(o, (lambda t, q: 1, None), lambda s, t: got.append((s, t))).send("響", False)
        w.Outlet(o, (lambda t, q: 1, None), lambda s, t: got.append((s, t))).send("看板", True)
        w.Outlet(o, None, lambda s, t: got.append((s, t))).send("沒設 TG", False)
        with self.assertRaises(RuntimeError):
            w.Outlet(o, (bad, None), lambda s, t: got.append((s, t))).send("失敗", False)
        self.assertEqual(got, [("wall", "響")])


if __name__ == "__main__":
    unittest.main()
