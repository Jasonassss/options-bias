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
        self.assertEqual(self.go(39950, 180), [])                           # 退回先不響，要守住 3 分鐘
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

    def test_flow_needs_one_minute(self):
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

    # ---- 穿過後追蹤（2026-12-23）----
    def play(self, path, b=None):
        """path: [(秒, 價)]，回傳所有響的訊息。"""
        out = []
        for s, px in path:
            out += self.go(px, s, b)
        return out

    @staticmethod
    def wall(msgs):
        """只留價格對牆／追蹤的訊息（去掉 GEX 提醒）。"""
        return [x for x in msgs if not x.startswith("⚡")]

    def calm(self, mid, t0, t1, amp=15):
        """t0~t1 每 5 秒在 mid±amp 小幅晃。"""
        return [(s, mid + (amp if (s // 5) % 2 else -amp)) for s in range(t0, t1, 5)]

    def test_break_then_hold_support(self):
        self.play(self.calm(38300, 0, 60))
        self.assertIn("靠近最大支撐牆", self.go(38080, 60)[0])
        brk = self.go(37950, 120)[0]
        self.assertIn("跌破最大支撐牆 38,000", brk)
        self.assertIn("下個壓力 38,000", brk)                              # 跌破的牆變上方壓力
        self.assertIn("下個支撐", brk)
        self.assertEqual(self.play([(180, 38100), (300, 38100)]), [])        # 站回未滿 3 分鐘不響
        got = self.go(38100, 365)
        self.assertEqual(len(got), 1)
        self.assertIn("站回最大支撐牆 38,000 上方，守住 3 分鐘", got[0])
        self.assertIn("跌破後最深 50 點", got[0])
        self.assertNotIn("假跌破", got[0])
        self.assertIn("只當價位提醒", got[0])
        self.assertIn("下個支撐", got[0])
        self.assertIn("下個壓力", got[0])
        # 守住後又跌破：推一次，30 分鐘內不重推
        self.assertIn("守住後又跌破最大支撐牆", self.go(37950, 420)[0])

    def test_touch_line_resets_hold_timer(self):
        self.play(self.calm(38300, 0, 60) + [(60, 38080), (120, 37950), (180, 38100)])
        self.assertEqual(self.play([(250, 37990), (260, 38100), (365, 38100), (425, 38100)]), [])
        self.assertIn("守住 3 分鐘", self.go(38100, 430)[0])               # 碰線那刻(250)起算，430 才滿 3 分鐘

    def test_extension_with_vol_expansion_is_one_way(self):
        self.play(self.calm(38300, 0, 3600))                                 # 1 小時小幅晃（5分鐘振幅 30 點）
        self.assertIn("靠近", self.go(38100, 3600)[0])
        self.assertIn("跌破最大支撐牆", self.go(37950, 3620)[0])
        self.assertEqual(self.go(37870, 3640), [])                          # 已延伸 130 點，但離上一則不到 3 分鐘
        got = self.wall(self.play([(s, 37870) for s in range(3645, 3805, 5)]))
        self.assertEqual(len(got), 1)
        self.assertIn("跌破最大支撐牆 38,000 後再延伸 130 點", got[0])
        self.assertIn("波動放大。", got[0])
        self.assertNotIn("單邊", got[0])
        self.assertIn("不宜追", got[0])
        self.assertIn("下個壓力 37,900（差 30 點，GEX上方集中）", got[0])     # IV 改同到期反推後（2026-12-31）的新位置
        # 第二段 0.6%（228 點）才再推；第一段不重複
        self.assertEqual(self.wall(self.play([(s, 37870) for s in range(3805, 4000, 5)])), [])
        self.assertIn("再延伸 250 點", self.go(37750, 4000)[0])

    def test_slow_extension_not_one_way(self):
        # 前 1 小時每 5 分鐘就有 ~300 點來回，跌破後慢慢走，5 分鐘振幅沒放大
        path = [(s, 38300 + (150 if (s // 150) % 2 else -150)) for s in range(0, 3600, 5)]
        self.play(path)
        out = self.play([(3600 + i * 5, 38140 - i * 4) for i in range(100)])  # 8 分鐘從 38,140 慢跌到 37,744
        ext = [x for x in out if "再延伸" in x]
        self.assertEqual(len(ext), 1)
        self.assertIn("波動沒有明顯放大", ext[0])

    def test_whipsaw_no_spam(self):
        self.play(self.calm(38300, 0, 60) + [(60, 38080)])
        # 30 分鐘內每 30 秒在 37,950/38,050 來回貼線
        out = self.wall(self.play([(120 + i * 30, 37950 if i % 2 == 0 else 38050) for i in range(60)]))
        self.assertEqual(len(out), 1)                                       # 只有第一次跌破
        # 每 4 分鐘換邊（會守住）：30 分鐘內只有 跌破1＋守住1＋又跌破1
        self.setUp()
        self.play(self.calm(38300, 0, 60) + [(60, 38080)])
        out = self.wall(self.play([(s, 37950 if (s - 120) // 240 % 2 == 0 else 38050) for s in range(120, 1920, 5)]))
        self.assertEqual(len(out), 3, out)
        self.assertEqual(sum("守住 3 分鐘" in x for x in out), 1)

    def test_resistance_fake_breakout(self):
        self.go(39000, 0)
        self.go(39900, 60)
        self.assertIn("站上最大壓力牆", self.go(40050, 120)[0])
        self.go(39950, 180)
        got = self.go(39950, 365)
        self.assertIn("跌回最大壓力牆 40,000 下方，維持 3 分鐘", got[0])
        self.assertNotIn("假突破", got[0])

    def test_next_levels_from_ladder(self):
        b = base()
        for r in b["rows"]:
            if r["k"] == 37500:
                r["p"]["oi"] = 2000                                         # 下方另一個 Put 牆
        self.go(39000, 0, b)
        self.go(38080, 60, b)
        brk = self.go(37950, 120, b)[0]
        self.assertIn("下個支撐 37,500（差 450 點，Put 2,000口、GEX下方集中）", brk)   # IV 改同到期反推後，GEX 下方集中在有量的 37,500
        self.assertIn("下個壓力 38,000（差 50 點，最大支撐牆", brk)
        self.assertIn("下個支撐 37,500", self.f.edits[-1][1] if self.f.edits else self.f.sent[0][0])

    def test_restart_while_broken_tracks_silently(self):
        self.go(37700, 0)                                                   # 啟動時已在牆下 300 點
        out = self.play([(s, 37700) for s in range(5, 400, 5)])
        self.assertEqual(out, [])                                           # 不補響、不補報已走過的延伸
        self.assertIn("再延伸", self.go(37600, 400)[0])                     # 再往下到 0.6% 才推

    def test_next_levels_use_fresh_gex(self):
        # GEX 重算要在組下個支撐/壓力之前：第一次 step 的看板就要含本分鐘 GEX 集中價位，不能慢一分鐘
        orig = w.gex
        w.gex = lambda *a, **k: {"up": 39200, "dn": 38800, "net": 1}
        try:
            self.go(39000, 0)
        finally:
            w.gex = orig
        card = self.f.sent[0][0]
        self.assertIn("下個壓力 39,200", card)
        self.assertIn("GEX上方集中", card)
        self.assertIn("下個支撐 38,800", card)
        self.assertIn("GEX下方集中", card)

    def gex_play(self, plan):
        """plan: [(秒, 下方集中價位)]，每分鐘一步。"""
        orig, out = w.gex, []
        try:
            for s, dn in plan:
                w.gex = lambda *a, **k: {"up": 39500, "dn": dn, "net": 1}
                out += [x for x in self.go(39000, s) if x.startswith("⚡")]
        finally:
            w.gex = orig
        return out

    def test_gex_every_change_is_pushed_promptly(self):
        # 換價位後下一分鐘再算仍相同就推；只移動 100 點也推
        self.assertEqual(self.gex_play([(0, 38000), (60, 38000), (120, 38100)]), [])
        self.assertEqual(len(self.gex_play([(180, 38100)])), 1)
        self.setUp()
        # 每 10 分鐘來回跳：每一次都推（開頭那個是起點，不算變化）
        got = self.gex_play([(m * 60, 38000 if m // 10 % 2 == 0 else 38500) for m in range(60)])
        self.assertEqual(len(got), 5, got)
        self.setUp()
        # 只出現一分鐘就跳回：不推
        self.assertEqual(self.gex_play([(0, 38000), (60, 38000), (120, 38500), (180, 38000), (240, 38000)]), [])

    def test_gex_timer_restarts_after_market_gap(self):
        self.gex_play([(0, 38000), (60, 38000), (120, 38500)])
        self.assertEqual(self.gex_play([(7200, 38500)]), [])                     # 休市的時間不算維持
        self.assertEqual(len(self.gex_play([(7260, 38500)])), 1)

    def test_flow_back_and_forth_all_pushed(self):
        out = []
        for s in range(0, 1200, 5):
            out += self.go(39000, s, flow=(39500 if s // 300 % 2 == 0 else 39600, 38500))
        self.assertEqual(sum("SC 壓力牆" in x for x in out), 3, out)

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
