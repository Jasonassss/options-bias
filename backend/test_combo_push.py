# -*- coding: utf-8 -*-
"""組合預警兩條推播路徑（push/push.py 盤後總整理、alert_channel.py 預警頻道）的等級測試。不連網、不送出。
執行：python -m unittest test_combo_push（在 backend 資料夾）"""
import copy, datetime as dt, os, sys, unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(os.path.dirname(HERE), "push")]
import alert_channel as ac  # noqa: E402
import push  # noqa: E402

ROW = {"grade": "watch", "keep_push": True, "use": "cont", "side": -1, "kind": "下跌中繼", "name": "三項組合", "combo": ["a"], "on": True,
       "full": {"hit": 63.5, "hit_o": 35.8, "ep": 23}}
NOW = dt.datetime(2026, 12, 30, 20, 45, tzinfo=ac.TW)


class T(unittest.TestCase):
    def setUp(self):
        self.old = ac._get, push.TODAY
        push.TODAY = "2026-12-30"

    def tearDown(self):
        ac._get, push.TODAY = self.old

    def both(self, date="2026-12-30", **kw):
        r = copy.deepcopy(ROW); r.update(kw); r = {k: v for k, v in r.items() if v is not None}
        j = {"updated": date, "rows": [r]}
        ac._get = lambda url, timeout=20: j if "combo_chip" in url else {}
        items = ac.evening(NOW)
        return push.combo_alert(j), ac.compose(items, NOW, "盤後") if items else ""

    def test_demoted_still_pushes_as_risk(self):
        for t in self.both():
            self.assertIn("⚠️ 風險升高", t); self.assertIn("僅供參考", t); self.assertIn("三項組合", t); self.assertNotIn("🚨", t); self.assertNotIn("組合預警", t)

    def test_demoted_not_muted_when_gap_shrinks(self):
        for t in self.both(full={"hit": 45.0, "hit_o": 40.0, "ep": 30}):
            self.assertIn("風險升高", t)

    def test_promoted_back(self):
        a, b = self.both(grade="good")
        self.assertIn("組合預警", a); self.assertNotIn("風險升高", a); self.assertIn("🚨 預警", b); self.assertNotIn("風險升高", b)

    def test_silent_when_not_lit_or_old_data(self):
        self.assertEqual(self.both(on=False), ("", "")); self.assertEqual(self.both(date="2026-12-29"), ("", ""))

    def test_other_watch_rows_unchanged(self):
        a, b = self.both(keep_push=None)
        self.assertEqual(a, ""); self.assertIn("風險升高", b)
        self.assertEqual(self.both(keep_push=None, full={"hit": 45.0, "hit_o": 40.0, "ep": 30}), ("", ""))


if __name__ == "__main__":
    unittest.main()
