#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""push.py 休市判斷：開始／最後交易日有開盤，不能當休市（不連網、不送出）。"""
import datetime as dt
import os
import sys
import unittest
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(os.path.dirname(HERE), "push")]
import push  # noqa: E402
from test_memory_leak import ROWS  # noqa: E402  證交所 2027 年假日表原文


class TestHoliday(unittest.TestCase):
    def closed(self, day, rows=ROWS):
        now = dt.datetime.fromisoformat(day + "T10:00").replace(tzinfo=push.TW)
        with mock.patch.multiple(push, NOW=now, TODAY=day, js=lambda *a: rows):
            return push.holiday()

    def test_trading_days_in_table_are_open(self):
        self.assertFalse(self.closed("2027-02-01"))      # 春節前最後交易日
        self.assertFalse(self.closed("2027-01-04"))      # 新年開始交易日
        self.assertFalse(self.closed("2027-01-05"))      # 一般平日

    def test_holidays_stay_closed(self):
        for d in ("2027-01-01", "2027-02-02", "2027-02-09", "2027-01-02", "2026-12-25"):
            self.assertTrue(self.closed(d), d)

    def test_no_table(self):
        self.assertFalse(self.closed("2027-02-01", None))


if __name__ == "__main__":
    unittest.main()