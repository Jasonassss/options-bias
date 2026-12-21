#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Telegram 控制測試：mock Telegram API 與後端 health，不連真網路。"""
import json
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import telegram_control as tc  # noqa: E402

HEALTH = {"ok": True, "build": "test", "pid": 4242, "mode": "capital",
          "quote_age_sec": 3,
          "capital": {"state": "subscribed", "subscribed": 123,
                      "last_quote_at": "2026-12-21T09:00:00+08:00"}}


class FakeAPI:
    def __init__(self):
        self.sent = []
        self.calls = []
        self.edited = []
        self._next_id = 100

    def send(self, chat_id, text, menu=False):
        self.sent.append((str(chat_id), text, menu))
        self._next_id += 1
        return {"message_id": self._next_id}

    def edit(self, chat_id, message_id, text):
        self.edited.append((str(chat_id), message_id, text))
        return True

    def call(self, method, payload=None, timeout=35):
        self.calls.append((method, payload))
        return True


class FakeProc:
    pid = 7777


class TestControl(unittest.TestCase):
    def make(self, health_seq):
        seq = list(health_seq)
        self.killed = []
        self.spawned = []
        state = tempfile.mktemp(suffix=".json")
        self.pause = tempfile.mktemp(suffix=".pause")
        ctl = tc.BackendControl(
            health_fn=lambda: seq.pop(0) if len(seq) > 1 else seq[0],
            spawn_fn=lambda: self.spawned.append(1) or FakeProc(),
            kill_fn=lambda pid: self.killed.append(pid),
            verify_fn=lambda pid: True,
            sleep_fn=lambda s: None, state_path=state, pause_path=self.pause)
        return ctl

    def test_status_running(self):
        text = self.make([HEALTH]).status_text()
        self.assertIn("已訂閱：123 檔", text)
        self.assertIn("最後報價：2026-12-21", text)

    def test_status_down(self):
        self.assertIn("未啟動", self.make([None]).status_text())

    def test_start_no_duplicate(self):
        ctl = self.make([HEALTH])
        self.assertIn("不重複啟動", ctl.start())
        self.assertEqual(self.spawned, [])

    def test_start_spawns_and_waits_health(self):
        ctl = self.make([None, None, HEALTH])
        self.assertIn("已啟動", ctl.start())
        self.assertEqual(len(self.spawned), 1)

    def test_stop_kills_health_pid_only(self):
        ctl = self.make([HEALTH, None])
        self.assertIn("已停止", ctl.stop())
        self.assertEqual(self.killed, [4242])

    def test_stop_refuses_unverified_pid(self):
        ctl = self.make([None])
        ctl._record_pid(9999)
        ctl.verify_fn = lambda pid: False
        self.assertIn("不結束任何程序", ctl.stop())
        self.assertEqual(self.killed, [])

    def test_stop_sets_pause_flag(self):
        ctl = self.make([HEALTH, None])
        self.assertIn("看門狗暫停", ctl.stop())
        self.assertTrue(os.path.exists(self.pause))
        self.assertIn("看門狗暫停中", ctl.status_text())

    def test_stop_when_down_still_pauses(self):
        ctl = self.make([None])
        ctl.stop()
        self.assertTrue(os.path.exists(self.pause))

    def test_start_clears_pause_flag(self):
        ctl = self.make([None, HEALTH])
        ctl._set_pause()
        self.assertIn("已啟動", ctl.start())
        self.assertFalse(os.path.exists(self.pause))

    def test_restart_clears_pause_flag(self):
        ctl = self.make([HEALTH, None, None, HEALTH])
        ctl.restart()
        self.assertFalse(os.path.exists(self.pause))

    def test_restart(self):
        ctl = self.make([HEALTH, None, None, HEALTH])
        text = ctl.restart()
        self.assertIn("已停止", text)
        self.assertIn("已啟動", text)


class TestBotAuth(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.cfg = os.path.join(self.tmp, "config.json")
        with open(self.cfg, "w", encoding="utf-8") as f:
            json.dump({"capital_id": "keep-me", "telegram_chat_id": ""}, f)
        self.api = FakeAPI()
        ctl = tc.BackendControl(health_fn=lambda: HEALTH,
                                 sleep_fn=lambda s: None,
                                 state_path=os.path.join(self.tmp, "s.json"))
        self.bot = tc.Bot(self.api, ctl, config_path=self.cfg)

    def msg(self, chat_id, text, chat_type="private"):
        return {"update_id": 1, "message": {
            "text": text, "chat": {"id": chat_id, "type": chat_type}}}

    def test_first_sender_binds_and_keeps_config(self):
        self.bot.handle_update(self.msg(111, "/start"))
        cfg = json.load(open(self.cfg, encoding="utf-8"))
        self.assertEqual(cfg["telegram_chat_id"], "111")
        self.assertEqual(cfg["capital_id"], "keep-me")
        self.assertTrue(any("已綁定" in t for _, t, _ in self.api.sent))
        self.assertTrue(any("選一個" in t for _, t, _ in self.api.sent))
        # 綁定訊息不附按鈕，只有 /start 選單附一組
        self.assertEqual([m for _, _, m in self.api.sent], [False, True])

    def test_other_sender_rejected(self):
        self.bot.handle_update(self.msg(111, "/start"))
        self.api.sent.clear()
        self.bot.handle_update(self.msg(222, "狀態"))
        self.assertEqual(self.api.sent, [])

    def test_group_rejected(self):
        self.bot.handle_update(self.msg(-100, "/start", "supergroup"))
        self.assertEqual(self.bot.chat_id, "")

    def test_button_callback_status(self):
        self.bot.handle_update(self.msg(111, "/start"))
        self.api.sent.clear()
        self.bot.handle_update({"update_id": 2, "callback_query": {
            "id": "cb1", "data": "status",
            "message": {"chat": {"id": 111, "type": "private"}}}})
        # 先立刻回「查詢中…」，結果更新同一則，不再多發一則
        self.assertEqual([t for _, t, _ in self.api.sent], ["⏳ 查詢中…"])
        self.assertTrue(any("已訂閱：123" in t for _, _, t in self.api.edited))
        self.assertEqual([m for _, _, m in self.api.sent], [False])
        self.assertIn("answerCallbackQuery", [m for m, _ in self.api.calls])


class TestHealthShape(unittest.TestCase):
    def test_rejects_non_backend(self):
        self.assertIsNone(tc.fetch_health(8765, opener=lambda u: {"ok": True}))
        self.assertEqual(tc.fetch_health(8765, opener=lambda u: HEALTH), HEALTH)




class TestMenuNotRepeated(unittest.TestCase):
    def test_only_menu_attaches_buttons(self):
        tmp = tempfile.mkdtemp()
        api = FakeAPI()
        ctl = tc.BackendControl(health_fn=lambda: HEALTH,
                                 spawn_fn=lambda: FakeProc(),
                                 kill_fn=lambda pid: None,
                                 sleep_fn=lambda s: None,
                                 state_path=os.path.join(tmp, "s.json"),
                                 pause_path=os.path.join(tmp, ".pause"))
        bot = tc.Bot(api, ctl, config_path=os.path.join(tmp, "c.json"),
                     chat_id="111")
        for text in ("/start", "狀態", "啟動", "停止", "重開", "診斷", "亂打", "/menu"):
            bot.handle_update({"update_id": 1, "message": {
                "text": text, "chat": {"id": 111, "type": "private"}}})
        # 只有選單附按鈕；狀態等先發「查詢中」再編輯同一則
        self.assertEqual([m for _, _, m in api.sent if m], [True, True])
        self.assertTrue(api.sent[0][2] and api.sent[-1][2])


if __name__ == "__main__":
    unittest.main()


class TestFastAckAndDiagnose(unittest.TestCase):
    def make_bot(self, health=HEALTH, network=None):
        tmp = tempfile.mkdtemp()
        api = FakeAPI()
        self.health_calls = []
        def health_fn():
            self.health_calls.append(1)
            return health
        ctl = tc.BackendControl(
            health_fn=health_fn, spawn_fn=lambda: FakeProc(),
            kill_fn=lambda pid: None, sleep_fn=lambda s: None,
            state_path=os.path.join(tmp, "s.json"),
            pause_path=os.path.join(tmp, ".pause"),
            network_fn=network or (lambda: {"telegram": (True, 12),
                                            "internet": (True, 8)}),
            clock_fn=lambda: 1000.0, started_at=1000.0 - 3661)
        return api, ctl, tc.Bot(api, ctl, config_path=os.path.join(tmp, "c.json"),
                                chat_id="111")

    def msg(self, text):
        return {"update_id": 1, "message": {
            "text": text, "chat": {"id": 111, "type": "private"}}}

    def test_ack_sent_before_health_query(self):
        order = []
        tmp = tempfile.mkdtemp()
        class OrderAPI(FakeAPI):
            def send(self, chat_id, text, menu=False):
                order.append(("send", text))
                return super().send(chat_id, text, menu)
            def edit(self, chat_id, message_id, text):
                order.append(("edit", text))
                return super().edit(chat_id, message_id, text)
        api = OrderAPI()
        ctl = tc.BackendControl(
            health_fn=lambda: order.append(("health", "")) or HEALTH,
            sleep_fn=lambda s: None,
            state_path=os.path.join(tmp, "s.json"),
            pause_path=os.path.join(tmp, ".pause"))
        bot = tc.Bot(api, ctl, config_path=os.path.join(tmp, "c.json"),
                     chat_id="111")
        bot.handle_update(self.msg("狀態"))
        self.assertEqual(order[0], ("send", "⏳ 查詢中…"))
        self.assertEqual(order[1][0], "health")
        self.assertEqual(order[2][0], "edit")
        self.assertIn("已訂閱：123", order[2][1])

    def test_status_cache_avoids_repeat_health(self):
        api, ctl, bot = self.make_bot()
        bot.handle_update(self.msg("狀態"))
        bot.handle_update(self.msg("狀態"))
        self.assertEqual(len(self.health_calls), 1)  # 2.5 秒快取內不重查
        self.assertEqual(len(api.edited), 2)

    def test_diagnose_all_ok(self):
        api, ctl, bot = self.make_bot()
        bot.handle_update(self.msg("診斷"))
        self.assertEqual(api.sent[0][1], "⏳ 診斷中…")
        text = api.edited[-1][2]
        for needle in ("✅ 控制程式", "已跑 1 小時 1 分", "✅ 後端 health",
                       "✅ 群益連線", "✅ Telegram 連線", "✅ 電腦外網",
                       "✅ 看門狗", "10 秒"):
            self.assertIn(needle, text)

    def test_diagnose_backend_down_and_offline(self):
        api, ctl, bot = self.make_bot(
            health=None,
            network=lambda: {"telegram": (False, "timed out"),
                             "internet": (False, "unreachable")})
        ctl._set_pause()
        text = ctl.diagnose_text()
        for needle in ("❌ 後端 health", "❌ 群益連線", "❌ Telegram 連線",
                       "❌ 電腦外網", "⏸ 看門狗：暫停中"):
            self.assertIn(needle, text)

    def test_menu_has_diagnose_button_and_offline_hint(self):
        buttons = [b["callback_data"] for row in tc.MENU["inline_keyboard"]
                   for b in row]
        self.assertIn("diagnose", buttons)
        self.assertIn("10 秒", tc.MENU_TEXT)
        self.assertIn("關機", tc.MENU_TEXT)

    def test_health_timeout_short(self):
        import inspect
        self.assertLessEqual(
            inspect.signature(tc.fetch_health).parameters["timeout"].default, 1.5)

    def test_window_status_text_printed(self):
        import contextlib
        import io
        api, ctl, bot = self.make_bot()
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            bot.handle_update({"message": {
                "chat": {"id": 111, "type": "private"}, "text": "狀態"}})
        out = buf.getvalue()
        self.assertIn("收到指令：status", out)
        self.assertIn("指令 status 結果：", out)
        self.assertIn("後端執行中", out)
        self.assertRegex(out, r"\[\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\]")


class TestFlagChannel(unittest.TestCase):
    def _channel(self, td):
        import telegram_control as tc
        calls = []
        class FakeControl:
            def handle(self, action):
                calls.append(action)
                return f"done {action}"
        req = os.path.join(td, "req.json"); res = os.path.join(td, "res.json")
        return tc.FlagChannel(FakeControl(), req, res), req, res, calls

    def test_status_roundtrip_and_dedup(self):
        import tempfile, json as _j
        with tempfile.TemporaryDirectory() as td:
            ch, req, res, calls = self._channel(td)
            self.assertFalse(ch.poll_once())
            with open(req, "w") as f: _j.dump({"id": "a1", "action": "status"}, f)
            self.assertTrue(ch.poll_once())
            self.assertFalse(os.path.exists(req))
            out = _j.load(open(res)); self.assertTrue(out["ok"]); self.assertEqual(out["text"], "done status")
            with open(req, "w") as f: _j.dump({"id": "a1", "action": "status"}, f)
            ch.poll_once(); self.assertEqual(calls, ["status"])

    def test_bad_action_rejected(self):
        import tempfile, json as _j
        with tempfile.TemporaryDirectory() as td:
            ch, req, res, calls = self._channel(td)
            with open(req, "w") as f: _j.dump({"id": "b1", "action": "order"}, f)
            ch.poll_once()
            self.assertFalse(_j.load(open(res))["ok"]); self.assertEqual(calls, [])
