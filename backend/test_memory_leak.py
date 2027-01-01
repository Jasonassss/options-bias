#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""休市不重連、重連間隔拉長、記憶體保險的測試（不連網、不碰群益）。"""
import datetime as dt
import os
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import capital_adapter as ca  # noqa: E402
import market_calendar as mc  # noqa: E402
import memory_guard as mg  # noqa: E402

ROWS = [  # 證交所 2027 年假日表原文
    {"Date": "1160101", "Name": "中華民國開國紀念日", "Description": "依規定放假1日。"},
    {"Date": "1160104", "Name": "國曆新年開始交易日", "Description": "國曆新年開始交易。"},
    {"Date": "1160201", "Name": "農曆春節前最後交易日",
     "Description": "農曆春節前最後交易。<br>2月2日及2月3日市場無交易，僅辦理結算交割作業。<br>"},
    {"Date": "1160202", "Name": "市場無交易，僅辦理結算交割作業。", "Description": ""},
    {"Date": "1160209", "Name": "農曆除夕及春節", "Description": "於2月9日補假。"},
]
at = lambda s: dt.datetime.fromisoformat(s).replace(tzinfo=ca.TW)  # noqa: E731


def run(guard, seconds, age_fn, expected=True, t0=1e6, step=5):
    """每 5 秒檢查一次，回傳重連發生的秒數。重連後 5 秒有一筆快照事件（真機行為）。"""
    out, last = [], t0
    for s in range(0, seconds, step):
        t = t0 + s
        fresh = age_fn(s)
        if fresh is not None:
            last = t - fresh
        if guard.step(t, t - last, expected) == "reconnect":
            out.append(s)
            last = t + 5
    return out


class Calendar(unittest.TestCase):
    def setUp(self):
        p = mock.patch.object(mc, "_closed", mc.parse(ROWS))
        p.start()
        self.addCleanup(p.stop)

    def test_parse_excludes_trading_days(self):
        self.assertEqual(mc.parse(ROWS), {"2027-01-01", "2027-02-02", "2027-02-09"})
        self.assertEqual(mc.parse([{"Date": "壞", "Name": "放假"}, {}]), set())

    def test_expected_follows_session_day(self):
        for when, want in (("2027-01-01T03:00", True),    # 12/31 夜盤跨到元旦凌晨：照常
                           ("2027-01-01T10:00", False), ("2027-01-01T20:00", False),
                           ("2027-01-02T04:24", False),   # 出事的時刻
                           ("2027-01-04T09:00", True), ("2027-02-01T10:00", True),
                           ("2027-02-02T02:00", True), ("2027-02-02T10:00", False),
                           ("2027-01-03T10:00", False)):  # 週日
            self.assertEqual(ca.domestic_quotes_expected(at(when)), want, when)

    def test_no_table_keeps_weekday_rule(self):
        with mock.patch.object(mc, "_closed", set()):
            self.assertTrue(ca.domestic_quotes_expected(at("2027-01-01T10:00")))

    def test_refresh_merges_and_survives_failure(self):
        path = os.path.join(tempfile.mkdtemp(), "h.json")
        mc._closed.add("2026-12-25")
        self.assertTrue(mc.refresh(path, lambda: ROWS))
        mc._closed.clear()
        mc.load(path)
        self.assertEqual(mc._closed, {"2026-12-25", "2027-01-01", "2027-02-02", "2027-02-09"})

        def boom():
            raise OSError("no net")
        self.assertFalse(mc.refresh(path, boom))
        self.assertFalse(mc.refresh(path, lambda: []))
        self.assertIn("2027-01-01", mc._closed)


class Stale(unittest.TestCase):
    def test_holiday_never_reconnects(self):
        self.assertEqual(run(ca.StaleGuard(), 20 * 3600, lambda s: None, expected=False), [])

    def test_backoff_when_reconnect_does_not_help(self):
        hits = run(ca.StaleGuard(), 20 * 3600, lambda s: None)
        gaps = [b - a for a, b in zip(hits, hits[1:])]
        self.assertLessEqual(hits[0], 100)                # 第一次照舊約 90 秒就重連
        self.assertEqual(gaps[:4], [120, 300, 600, 1200])
        self.assertTrue(all(g == 1800 for g in gaps[4:]), gaps)
        self.assertLess(len(hits), 50)                    # 舊版同樣情況約 730 次

    def test_recovery_resets(self):
        g = ca.StaleGuard()
        run(g, 3600, lambda s: None)
        self.assertGreater(g.reconnects, 3)
        run(g, 300, lambda s: 1, t0=2e6)                  # 報價恢復 5 分鐘
        self.assertEqual(g.reconnects, 0)
        self.assertLessEqual(run(g, 600, lambda s: None, t0=3e6)[0], 100)

    def test_normal_quotes_do_nothing(self):
        self.assertEqual(run(ca.StaleGuard(), 3600, lambda s: 2), [])


class Memory(unittest.TestCase):
    def test_soft_limit_waits_for_close(self):
        g = mg.MemoryGuard(3072)
        self.assertEqual([g.step(4000, 9999, True) for _ in range(5)], [False] * 5)
        self.assertTrue(g.step(4000, 9999, False))

    def test_hard_limit_and_three_hits(self):
        g = mg.MemoryGuard(3072)
        self.assertEqual([g.step(7000, 9999, True) for _ in range(3)], [False, False, True])
        g = mg.MemoryGuard(3072)
        seq = [g.step(m, 9999, False) for m in (4000, 4000, 500, 4000, 4000)]
        self.assertFalse(any(seq))

    def test_uptime_off_and_unreadable(self):
        for g, mb, up in ((mg.MemoryGuard(3072), 9000, 60), (mg.MemoryGuard(0), 9000, 9999),
                          (mg.MemoryGuard(3072), None, 9999)):
            self.assertFalse(any(g.step(mb, up, False) for _ in range(5)))

    @unittest.skipUnless(sys.platform == "win32", "Windows 才讀得到")
    def test_private_mb_sees_allocation(self):
        a = mg.private_mb()
        buf = bytearray(os.urandom(1) * (200 << 20))
        self.assertGreater(mg.private_mb() - a, 150)
        del buf


if __name__ == "__main__":
    unittest.main()