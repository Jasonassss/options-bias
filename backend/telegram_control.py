#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Telegram 遠端控制 options-bias 群益後端（只控制，不推播提醒）。

手機 Telegram 傳 /start，跳按鈕選單：啟動後端／停止後端／重開後端／狀態。
只接受使用者本人：config.json 的 telegram_chat_id 為空時，第一個傳訊的
私人聊天自動綁定並寫回 config；之後其他人的訊息一律拒絕。

設定（backend/config.json，已 gitignore，token 不要貼到聊天或 commit）：
  "telegram_bot_token": "跟 @BotFather 申請的 token",
  "telegram_chat_id": ""          # 留空，第一次傳 /start 自動綁定

用法（Windows）：雙擊 run_telegram_control.bat，或 python telegram_control.py
開機自動啟動見 TELEGRAM_CONTROL.md。只用 Python 標準函式庫。

與看門狗（watchdog.bat）協調：按「停止」先寫入 backend/.watchdog_pause
旗標檔，看門狗看到旗標就不重開後端（手機可真的停掉）；按「啟動／重開」
清除旗標，看門狗恢復自動拉起。全部手機遠程控制，不用去關看門狗視窗。

停止後端的辨識方式（只殺後端，不殺其他 python）：
  1. 先打 http://127.0.0.1:<port>/api/health，確認回應是本後端
     （有 capital 欄位與 pid），只結束該 pid；
  2. health 沒回應時，用本程式啟動後端時記錄的 pid，且結束前先驗證
     該程序的命令列確實包含本資料夾的 server.py（Windows 用
     PowerShell Get-CimInstance 查 CommandLine），驗證不過不殺。
"""
import json
import os
import signal
import subprocess
import sys
import time
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
CONFIG_PATH = os.path.join(HERE, "config.json")
STATE_PATH = os.path.join(HERE, "data", "telegram_state.json")
SERVER_PY = os.path.join(HERE, "server.py")
LOG_PATH = os.path.join(HERE, "telegram_backend.log")
PAUSE_PATH = os.path.join(HERE, ".watchdog_pause")

STATE_LABELS = {
    "subscribed": "群益已連線並訂閱行情",
    "connected": "群益行情連線就緒",
    "logging_in": "群益登入中",
    "error": "群益連線錯誤",
    "unavailable": "群益元件不可用",
    "unconfigured": "群益帳密未設定",
    "off": "後端 mode=off（只給盤後資料）",
    "mock": "示範模式（mock）",
}

MENU = {"inline_keyboard": [
    [{"text": "▶️ 啟動後端", "callback_data": "start"},
     {"text": "⏹ 停止後端", "callback_data": "stop"}],
    [{"text": "🔄 重開後端", "callback_data": "restart"},
     {"text": "📊 狀態", "callback_data": "status"}],
]}

TEXT_COMMANDS = {
    "/start": "menu", "/menu": "menu", "選單": "menu",
    "/status": "status", "狀態": "status",
    "/start_backend": "start", "啟動後端": "start", "啟動": "start",
    "/stop_backend": "stop", "停止後端": "stop", "停止": "stop",
    "/restart_backend": "restart", "重開後端": "restart", "重開": "restart",
}


def load_config(path=CONFIG_PATH):
    cfg = {"host": "127.0.0.1", "port": 8765,
           "telegram_bot_token": "", "telegram_chat_id": ""}
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            cfg.update(json.load(f))
    return cfg


def save_config_key(path, key, value):
    """只改一個 key，保留 config.json 其他內容（含群益帳密）。"""
    cfg = {}
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            cfg = json.load(f)
    cfg[key] = value
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(cfg, f, ensure_ascii=False, indent=2)
    os.replace(tmp, path)


class TelegramAPI:
    def __init__(self, token, opener=None):
        self.base = f"https://api.telegram.org/bot{token}"
        self._opener = opener or self._urlopen

    def _urlopen(self, url, payload, timeout):
        req = urllib.request.Request(
            url, data=json.dumps(payload).encode(),
            headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.load(r)

    def call(self, method, payload=None, timeout=35):
        out = self._opener(f"{self.base}/{method}", payload or {}, timeout)
        if not out.get("ok"):
            raise RuntimeError(f"Telegram {method} 失敗：{out.get('description')}")
        return out.get("result")

    def send(self, chat_id, text, menu=False):
        payload = {"chat_id": chat_id, "text": text}
        if menu:
            payload["reply_markup"] = MENU
        return self.call("sendMessage", payload, timeout=15)


def fetch_health(port, opener=None):
    """回傳 health dict；後端沒跑或回應不是本後端時回 None。"""
    url = f"http://127.0.0.1:{port}/api/health"
    try:
        if opener:
            out = opener(url)
        else:
            with urllib.request.urlopen(url, timeout=3) as r:
                out = json.load(r)
    except Exception:  # noqa: BLE001
        return None
    if not isinstance(out, dict) or not out.get("ok") or "capital" not in out:
        return None
    return out


def pid_is_backend(pid, runner=None):
    """驗證 pid 的命令列確實是本資料夾的 server.py。"""
    try:
        pid = int(pid)
    except (TypeError, ValueError):
        return False
    if pid <= 0 or pid == os.getpid():
        return False
    if sys.platform.startswith("win"):
        cmd = ["powershell", "-NoProfile", "-Command",
               f"(Get-CimInstance Win32_Process -Filter 'ProcessId={pid}').CommandLine"]
        run = runner or (lambda c: subprocess.run(
            c, capture_output=True, text=True, timeout=10).stdout)
        try:
            cmdline = run(cmd) or ""
        except Exception:  # noqa: BLE001
            return False
    else:
        try:
            with open(f"/proc/{pid}/cmdline", "rb") as f:
                cmdline = f.read().replace(b"\0", b" ").decode(errors="ignore")
        except OSError:
            return False
    if "server.py" not in cmdline:
        return False
    if sys.platform.startswith("win"):
        return HERE.lower() in cmdline.lower().replace("/", "\\")
    return HERE in cmdline


def kill_pid(pid):
    if sys.platform.startswith("win"):
        subprocess.run(["taskkill", "/PID", str(pid), "/T", "/F"],
                       capture_output=True, timeout=15)
    else:
        os.kill(int(pid), signal.SIGTERM)


def spawn_backend():
    kwargs = {"cwd": HERE}
    log = open(LOG_PATH, "ab")
    kwargs["stdout"] = log
    kwargs["stderr"] = subprocess.STDOUT
    if sys.platform.startswith("win"):
        kwargs["creationflags"] = subprocess.CREATE_NEW_PROCESS_GROUP
    else:
        kwargs["start_new_session"] = True
    return subprocess.Popen([sys.executable, SERVER_PY], **kwargs)


class BackendControl:
    """啟動／停止／重開／狀態。依賴可注入，方便 mock 測試。"""

    def __init__(self, port=8765, health_fn=None, spawn_fn=None,
                 kill_fn=None, verify_fn=None, sleep_fn=time.sleep,
                 state_path=STATE_PATH, pause_path=PAUSE_PATH):
        self.port = port
        self.health_fn = health_fn or (lambda: fetch_health(port))
        self.spawn_fn = spawn_fn or spawn_backend
        self.kill_fn = kill_fn or kill_pid
        self.verify_fn = verify_fn or pid_is_backend
        self.sleep_fn = sleep_fn
        self.state_path = state_path
        self.pause_path = pause_path

    def _record_pid(self, pid):
        try:
            os.makedirs(os.path.dirname(self.state_path), exist_ok=True)
            with open(self.state_path, "w", encoding="utf-8") as f:
                json.dump({"backend_pid": pid}, f)
        except OSError:
            pass

    def _recorded_pid(self):
        try:
            with open(self.state_path, encoding="utf-8") as f:
                return json.load(f).get("backend_pid")
        except Exception:  # noqa: BLE001
            return None

    def is_paused(self):
        return os.path.exists(self.pause_path)

    def _set_pause(self):
        try:
            with open(self.pause_path, "w", encoding="utf-8") as f:
                f.write("paused by telegram stop\n")
        except OSError:
            pass

    def _clear_pause(self):
        try:
            os.remove(self.pause_path)
        except OSError:
            pass

    def status_text(self):
        h = self.health_fn()
        if not h:
            if self.is_paused():
                return ("⏸ 後端已停止（手機指令停止，看門狗暫停中，"
                        "不會自動重開）。按「啟動後端」恢復。")
            return "🔴 後端未啟動（health 無回應）。按「啟動後端」拉起。"
        cap = h.get("capital") or {}
        state = cap.get("state", "?")
        lines = ["🟢 後端執行中",
                 f"群益狀態：{STATE_LABELS.get(state, state)}"]
        if cap.get("detail"):
            lines.append(f"說明：{cap['detail']}")
        lines.append(f"已訂閱：{cap.get('subscribed', 0)} 檔")
        last = cap.get("last_quote_at")
        lines.append(f"最後報價：{last or '尚無'}"
                     + (f"（{h['quote_age_sec']} 秒前）"
                        if h.get("quote_age_sec") is not None else ""))
        lines.append(f"後端 pid：{h.get('pid')}｜版本：{h.get('build')}")
        return "\n".join(lines)

    def start(self):
        if self.health_fn():
            self._clear_pause()
            return "後端已在執行，不重複啟動。\n" + self.status_text()
        proc = self.spawn_fn()
        self._record_pid(proc.pid)
        for _ in range(20):
            self.sleep_fn(1)
            if self.health_fn():
                self._clear_pause()
                return "▶️ 後端已啟動（看門狗恢復自動監控）。\n" + self.status_text()
        self._clear_pause()
        return ("已送出啟動，但 20 秒內 health 還沒回應，"
                "可能群益登入較慢或啟動失敗；稍後按「狀態」再看，"
                f"紀錄在 backend\\telegram_backend.log。")

    def stop(self):
        self._set_pause()  # 先立旗標，看門狗才不會在停止途中又拉起
        h = self.health_fn()
        pid = h.get("pid") if h else self._recorded_pid()
        if not pid:
            return "後端本來就沒在跑；看門狗已暫停，不會自動重開。按「啟動後端」恢復。"
        if not h and not self.verify_fn(pid):
            return (f"health 無回應，紀錄的 pid {pid} 驗證不是本後端程序，"
                    "為安全不結束任何程序。看門狗已暫停。")
        self.kill_fn(pid)
        for _ in range(10):
            self.sleep_fn(1)
            if not self.health_fn():
                self._record_pid(None)
                return f"⏹ 後端已停止（pid {pid}），看門狗暫停中，不會自動重開。按「啟動後端」恢復。"
        return f"已送出停止（pid {pid}），但 health 仍有回應，請按「狀態」確認。"

    def restart(self):
        stopped = self.stop()
        started = self.start()
        return stopped + "\n" + started

    def handle(self, action):
        if action == "menu":
            return "options-bias 後端控制，選一個：（按鈕只在這則，之後回覆不再重複附；找不到按鈕傳 /start）"
        return {"start": self.start, "stop": self.stop,
                "restart": self.restart, "status": self.status_text}[action]()


class Bot:
    def __init__(self, api, control, config_path=CONFIG_PATH, chat_id=""):
        self.api = api
        self.control = control
        self.config_path = config_path
        self.chat_id = str(chat_id) if chat_id else ""

    def _authorized(self, chat):
        chat_id = str(chat.get("id", ""))
        if chat.get("type") != "private":
            return False
        if not self.chat_id:
            self.chat_id = chat_id
            save_config_key(self.config_path, "telegram_chat_id", chat_id)
            self.api.send(chat_id, "✅ 已綁定這支手機為控制者，之後只接受你的指令。")
            return True
        return chat_id == self.chat_id

    def handle_update(self, update):
        msg = update.get("message") or {}
        callback = update.get("callback_query") or {}
        if callback:
            chat = (callback.get("message") or {}).get("chat") or {}
            action = callback.get("data")
            try:
                self.api.call("answerCallbackQuery",
                              {"callback_query_id": callback.get("id")}, timeout=10)
            except Exception:  # noqa: BLE001
                pass
        else:
            chat = msg.get("chat") or {}
            text = (msg.get("text") or "").strip().split("@")[0]
            action = TEXT_COMMANDS.get(text)
        if not chat.get("id"):
            return
        if not self._authorized(chat):
            print(f"[telegram] 拒絕未授權 chat {chat.get('id')}")
            return
        if action not in ("menu", "start", "stop", "restart", "status"):
            self.api.send(self.chat_id, "看不懂這個指令，傳 /start 開選單。")
            return
        self.api.send(self.chat_id, self.control.handle(action), menu=(action == "menu"))

    def run_forever(self):
        offset = None
        print("[telegram] 控制程式啟動，等待手機指令（Ctrl+C 結束）")
        while True:
            try:
                payload = {"timeout": 30,
                           "allowed_updates": ["message", "callback_query"]}
                if offset is not None:
                    payload["offset"] = offset
                for update in self.api.call("getUpdates", payload, timeout=40) or []:
                    offset = update["update_id"] + 1
                    self.handle_update(update)
            except KeyboardInterrupt:
                raise
            except Exception as e:  # noqa: BLE001
                print(f"[telegram] 連線錯誤，5 秒後重試：{e}")
                time.sleep(5)


def main():
    cfg = load_config()
    token = (cfg.get("telegram_bot_token") or "").strip()
    if not token:
        print("尚未設定 telegram_bot_token。請先跟 @BotFather 申請機器人，"
              "把 token 填進 backend/config.json 的 telegram_bot_token"
              "（不要貼到聊天）。步驟見 TELEGRAM_CONTROL.md。")
        return 1
    bot = Bot(TelegramAPI(token),
              BackendControl(port=int(cfg.get("port", 8765))),
              chat_id=cfg.get("telegram_chat_id", ""))
    try:
        bot.run_forever()
    except KeyboardInterrupt:
        print("[telegram] 結束")
    return 0


if __name__ == "__main__":
    sys.exit(main())
