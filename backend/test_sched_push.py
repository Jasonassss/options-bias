#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""定時推播測試（不連網、不發真訊息）。"""
import datetime as dt
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sched_push as s  # noqa: E402

CFG = {"telegram_bot_token": "SECRET", "telegram_chat_id": 1}


def T(d, h, m):   # 2026-12-21 是週一
    return dt.datetime(2026, 12, d, h, m, tzinfo=s.TW)


class SchedPush(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        s.STATE = os.path.join(self.tmp.name, "data", "st.json")
        self.sent, self.logs = [], []

    def tearDown(self):
        self.tmp.cleanup()

    def go(self, now, gen=lambda m: "文 " + m, cfg=CFG, fail=False):
        def send(tk, chat, text):
            if fail:
                raise OSError("https://api.telegram.org/botSECRET")
            self.sent.append(text)
        s.run(self.logs.append, now, gen, send, lambda: cfg)

    def test_same_hours_as_cloud(self):
        """和原本雲端排程（UTC 1-5,7-20 點，週一到週五）同一批時段。"""
        want = set()
        for i in range(7):
            for h in range(24):
                u = dt.datetime(2026, 12, 21, tzinfo=dt.timezone.utc) + dt.timedelta(days=i, hours=h)
                if u.weekday() < 5 and (1 <= u.hour <= 5 or 7 <= u.hour <= 20):
                    want.add(u.astimezone(s.TW).strftime("%a%H"))
        t, got = T(21, 0, 1), set()
        for i in range(7 * 144):
            x = t + dt.timedelta(minutes=10 * i)
            got |= {x.strftime("%a%H") for _, m in s.due(x) if m == "intra"}
        self.assertEqual(got, want)

    def test_once_per_slot_all_day(self):
        for i in range(144):
            self.go(T(22, 0, 1) + dt.timedelta(minutes=10 * i))
        self.assertEqual((self.sent.count("文 intra"), self.sent.count("文 morning"), self.sent.count("文 evening")), (19, 1, 1))

    def test_send_fail_retries_without_leak(self):
        self.go(T(22, 10, 11), fail=True)
        self.go(T(22, 10, 21))
        self.assertEqual(self.sent, ["文 intra"])
        self.assertNotIn("SECRET", "".join(self.logs))

    def test_no_push_and_disabled(self):
        self.go(T(22, 10, 11), gen=lambda m: "NO_PUSH 休市")
        self.go(T(22, 10, 21), cfg={**CFG, "sched_push": False})
        self.go(T(22, 10, 31), cfg={})
        self.assertEqual(self.sent, [])

    def test_wait_for_new_walls_at_15(self):
        g = lambda m: "📍\n" + s.WAITING  # noqa: E731
        self.go(T(22, 15, 11), gen=g)
        self.assertEqual(self.sent, [])
        self.go(T(22, 15, 51), gen=g)
        self.assertEqual(len(self.sent), 1)

    def test_error_notice_after_two(self):
        def bad(_):
            raise RuntimeError("KeyError: x")
        for m in (11, 21, 31):
            self.go(T(22, 10, m), gen=bad)
        self.assertEqual(self.sent, ["台指推播程式出錯：KeyError: x"])

    def test_waiting_text_matches_push(self):
        self.assertIn(s.WAITING, open(s.SCRIPT, encoding="utf-8").read())


if __name__ == "__main__":
    unittest.main()
