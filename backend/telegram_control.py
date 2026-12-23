#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Telegram 遠端控制 options-bias 群益後端（本程式只控制；盤中牆／GEX 推播由 server.py 的 wall_push.py 發送）。

手機 Telegram 傳 /start，跳按鈕選單：啟動後端／停止後端／重開後端／狀態／診斷。
按狀態／診斷先立刻回「查詢中…」再更新同一則；10 秒沒出現查詢中＝電腦關機／休眠／斷網／控制程式沒跑。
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
import socket
import subprocess
import sys
import threading
import time
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
CONFIG_PATH = os.path.join(HERE, "config.json")
STATE_PATH = os.path.join(HERE, "data", "telegram_state.json")
SERVER_PY = os.path.join(HERE, "server.py")
LOG_PATH = os.path.join(HERE, "telegram_backend.log")
PAUSE_PATH = os.path.join(HERE, ".watchdog_pause")
REQUEST_PATH = os.path.join(HERE, "data", "muse_control_request.json")
RESULT_PATH = os.path.join(HERE, "data", "muse_control_result.json")
VERSION = "2026-12-21-muse-chat-control"


def log(msg):
    """視窗狀態文字：每行帶時間，立刻 flush，不要一片黑。"""
    print(f"[{time.strftime('%Y-%m-%d %H:%M:%S')}] {msg}", flush=True)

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
    [{"text": "🩺 診斷", "callback_data": "diagnose"}],
]}

MENU_TEXT = (
    "options-bias 後端控制，選一個：（按鈕只在這則，之後回覆不再重複附；"
    "找不到按鈕傳 /start）\n"
    "按「狀態／診斷」會先立刻回「查詢中…」，結果好了自動更新同一則。\n"
    "⚠️ 若傳訊息後 10 秒內連「查詢中…」都沒出現，代表控制程式沒收到指令："
    "多半是電腦關機／休眠、電腦斷網，或控制程式沒在跑；這時機器人本身無法回覆，"
    "不是按鈕壞掉。分辨方法：先看家裡其他裝置 Wi-Fi 是否正常；"
    "再問 Muse 這台電腦是否在線——電腦在線但機器人沒反應＝控制程式沒跑或連不到 Telegram；"
    "電腦不在線＝關機／休眠／斷網，需開機或恢復網路。"
)

TEXT_COMMANDS = {
    "/start": "menu", "/menu": "menu", "選單": "menu",
    "/status": "status", "狀態": "status",
    "/start_backend": "start", "啟動後端": "start", "啟動": "start",
    "/stop_backend": "stop", "停止後端": "stop", "停止": "stop",
    "/restart_backend": "restart", "重開後端": "restart", "重開": "restart",
    "/diagnose": "diagnose", "診斷": "diagnose",
}


def read_config_json(path):
    """讀 config.json；出錯只報檔名＋錯誤類型＋行/欄，絕不帶出檔案內容、帳密或 token。"""
    name = os.path.basename(path)
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except json.JSONDecodeError as e:
        raise ValueError(f"{name} 讀取失敗：JSONDecodeError 第 {e.lineno} 行第 {e.colno} 欄") from None
    except UnicodeDecodeError as e:
        raise ValueError(f"{name} 讀取失敗：UnicodeDecodeError 位元組位置 {e.start}（請存成 UTF-8）") from None
    except OSError as e:
        raise ValueError(f"{name} 讀取失敗：{type(e).__name__}") from None


def load_config(path=CONFIG_PATH):
    cfg = {"host": "127.0.0.1", "port": 8765,
           "telegram_bot_token": "", "telegram_chat_id": ""}
    if os.path.exists(path):
        cfg.update(read_config_json(path))
    return cfg


def save_config_key(path, key, value):
    """只改一個 key，保留 config.json 其他內容（含群益帳密）。"""
    cfg = {}
    if os.path.exists(path):
        cfg = read_config_json(path)  # 讀失敗就丟錯、不覆寫，避免帳密被清掉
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
        return self.call("sendMessage", payload, timeout=10)

    def edit(self, chat_id, message_id, text):
        return self.call("editMessageText",
                         {"chat_id": chat_id, "message_id": message_id,
                          "text": text}, timeout=10)


def fetch_health(port, opener=None, timeout=1.2):
    """回傳 health dict；後端沒跑或回應不是本後端時回 None。

    timeout 預設 1.2 秒：本機 health 正常應毫秒回應，後端沒跑時
    不讓使用者在手機上等太久。
    """
    url = f"http://127.0.0.1:{port}/api/health"
    try:
        if opener:
            out = opener(url)
        else:
            with urllib.request.urlopen(url, timeout=timeout) as r:
                out = json.load(r)
    except Exception:  # noqa: BLE001
        return None
    if not isinstance(out, dict) or not out.get("ok") or "capital" not in out:
        return None
    return out


def _tcp_check(host, port=443, timeout=2.0):
    """測 TCP 連通，回 (ok, 毫秒或錯誤說明)。"""
    started = time.monotonic()
    try:
        with socket.create_connection((host, port), timeout=timeout):
            return True, int((time.monotonic() - started) * 1000)
    except OSError as e:
        return False, str(e)


def check_network():
    """診斷用：Telegram API 與一般外網是否連通（各 2 秒逾時）。"""
    tg_ok, tg_detail = _tcp_check("api.telegram.org")
    web_ok, web_detail = _tcp_check("1.1.1.1")
    return {"telegram": (tg_ok, tg_detail), "internet": (web_ok, web_detail)}


def format_uptime(seconds):
    seconds = max(0, int(seconds))
    d, rem = divmod(seconds, 86400)
    h, rem = divmod(rem, 3600)
    m, sec = divmod(rem, 60)
    if d:
        return f"{d} 天 {h} 小時 {m} 分"
    if h:
        return f"{h} 小時 {m} 分"
    if m:
        return f"{m} 分 {sec} 秒"
    return f"{sec} 秒"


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
                 state_path=STATE_PATH, pause_path=PAUSE_PATH,
                 network_fn=None, clock_fn=time.monotonic,
                 started_at=None, cache_ttl=2.5):
        self.port = port
        self.health_fn = health_fn or (lambda: fetch_health(port))
        self.spawn_fn = spawn_fn or spawn_backend
        self.kill_fn = kill_fn or kill_pid
        self.verify_fn = verify_fn or pid_is_backend
        self.sleep_fn = sleep_fn
        self.state_path = state_path
        self.pause_path = pause_path
        self.network_fn = network_fn or check_network
        self.clock_fn = clock_fn
        self.started_at = clock_fn() if started_at is None else started_at
        self.cache_ttl = cache_ttl
        self._health_cache = None
        self._health_cached_at = None
        self._handle_lock = threading.Lock()

    def _health(self, force=False):
        """health 快取：2.5 秒內重複查詢直接用上次結果，避免連按狀態一直打後端。

        啟動／停止的輪詢用 force=True 拿即時結果；狀態顯示用快取，
        所以啟動成功後接著顯示狀態不會再查一次。
        """
        now = self.clock_fn()
        if (not force and self._health_cached_at is not None
                and now - self._health_cached_at < self.cache_ttl):
            return self._health_cache
        h = self.health_fn()
        self._health_cache = h
        self._health_cached_at = now
        return h

    def _invalidate_health(self):
        self._health_cache = None
        self._health_cached_at = None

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
        h = self._health()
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
        if self._health(force=True):
            self._clear_pause()
            return "後端已在執行，不重複啟動。\n" + self.status_text()
        proc = self.spawn_fn()
        self._record_pid(proc.pid)
        for _ in range(20):
            self.sleep_fn(1)
            if self._health(force=True):
                self._clear_pause()
                return "▶️ 後端已啟動（看門狗恢復自動監控）。\n" + self.status_text()
        self._clear_pause()
        return ("已送出啟動，但 20 秒內 health 還沒回應，"
                "可能群益登入較慢或啟動失敗；稍後按「狀態」再看，"
                f"紀錄在 backend\\telegram_backend.log。")

    def stop(self):
        self._set_pause()  # 先立旗標，看門狗才不會在停止途中又拉起
        h = self._health(force=True)
        pid = h.get("pid") if h else self._recorded_pid()
        if not pid:
            return "後端本來就沒在跑；看門狗已暫停，不會自動重開。按「啟動後端」恢復。"
        if not h and not self.verify_fn(pid):
            return (f"health 無回應，紀錄的 pid {pid} 驗證不是本後端程序，"
                    "為安全不結束任何程序。看門狗已暫停。")
        self.kill_fn(pid)
        for _ in range(10):
            self.sleep_fn(1)
            if not self._health(force=True):
                self._record_pid(None)
                return f"⏹ 後端已停止（pid {pid}），看門狗暫停中，不會自動重開。按「啟動後端」恢復。"
        return f"已送出停止（pid {pid}），但 health 仍有回應，請按「狀態」確認。"

    def restart(self):
        stopped = self.stop()
        started = self.start()
        return stopped + "\n" + started

    def diagnose_text(self):
        """逐項檢查並白話說明；控制程式能回這則，本身就證明電腦開著且連得上 Telegram。"""
        uptime = format_uptime(self.clock_fn() - self.started_at)
        lines = ["🩺 診斷結果",
                 f"✅ 控制程式：執行中（已跑 {uptime}），電腦開著、沒休眠"]
        h = self._health(force=True)
        if h:
            cap = h.get("capital") or {}
            state = cap.get("state", "?")
            lines.append(f"✅ 後端 health：有回應（pid {h.get('pid')}，"
                         f"版本 {h.get('build')}）")
            if state == "subscribed":
                lines.append(f"✅ 群益連線：已連線並訂閱 {cap.get('subscribed', 0)} 檔，"
                             f"最後報價 {cap.get('last_quote_at') or '尚無'}")
            elif state in ("connected", "logging_in"):
                lines.append(f"⚠️ 群益連線：{STATE_LABELS.get(state, state)}"
                             f"（{cap.get('detail') or '尚未訂閱行情'}）")
            else:
                lines.append(f"❌ 群益連線：{STATE_LABELS.get(state, state)}"
                             f"（{cap.get('detail') or '無詳細說明'}）")
        else:
            lines.append("❌ 後端 health：無回應，後端沒在跑或卡住；"
                         "按「啟動後端」拉起，仍不行按「重開後端」")
            lines.append("❌ 群益連線：後端沒跑，無法確認群益狀態")
        try:
            net = self.network_fn() or {}
        except Exception as e:  # noqa: BLE001
            net = {"telegram": (False, str(e)), "internet": (False, str(e))}
        tg_ok, tg_detail = net.get("telegram", (False, "未檢查"))
        web_ok, web_detail = net.get("internet", (False, "未檢查"))
        lines.append(f"{'✅' if tg_ok else '❌'} Telegram 連線："
                     + (f"連通（{tg_detail} 毫秒）" if tg_ok
                        else f"連不上（{tg_detail}），指令可能延遲或收不到"))
        lines.append(f"{'✅' if web_ok else '❌'} 電腦外網："
                     + (f"連通（{web_detail} 毫秒）" if web_ok
                        else f"連不上（{web_detail}），檢查網路線／Wi-Fi／路由器"))
        if self.is_paused():
            lines.append("⏸ 看門狗：暫停中（你用手機按了停止），不會自動重開後端；"
                         "按「啟動後端」恢復自動監控")
        else:
            lines.append("✅ 看門狗：未暫停，後端意外死掉會自動拉起"
                         "（旗標檢查；看門狗視窗本身有沒有開無法從這裡確認）")
        lines.append("判讀：傳訊息 10 秒內沒出現「查詢中…」＝電腦關機／休眠／"
                     "斷網／控制程式沒跑；有「查詢中」但結果異常，就看上面哪項 ❌。")
        return "\n".join(lines)

    def handle(self, action):
        with self._handle_lock:
            if action == "menu":
                return MENU_TEXT
            return {"start": self.start, "stop": self.stop,
                    "restart": self.restart, "status": self.status_text,
                    "diagnose": self.diagnose_text}[action]()


class FlagChannel:
    """Muse 聊天控制通道：Muse 遠端寫請求旗標檔，本程式執行後寫回結果檔。

    請求 backend/data/muse_control_request.json：
      {"id": "唯一字串", "action": "start|stop|restart|status|diagnose",
       "requested_at": "..."}
    結果 backend/data/muse_control_result.json：
      {"id": 同上, "action": ..., "ok": true/false, "text": "白話結果",
       "finished_at": "..."}
    同 id 只執行一次（結果已存在就直接刪請求，不重複啟停）。
    Telegram 按鈕保留備援，兩通道共用 BackendControl 與同一把鎖。
    """

    ALLOWED = ("start", "stop", "restart", "status", "diagnose")

    def __init__(self, control, request_path=REQUEST_PATH,
                 result_path=RESULT_PATH):
        self.control = control
        self.request_path = request_path
        self.result_path = result_path

    def _write_result(self, payload):
        os.makedirs(os.path.dirname(self.result_path), exist_ok=True)
        tmp = self.result_path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(payload, f, ensure_ascii=False, indent=2)
        os.replace(tmp, self.result_path)

    def _existing_result_id(self):
        try:
            with open(self.result_path, encoding="utf-8") as f:
                return json.load(f).get("id")
        except Exception:  # noqa: BLE001
            return None

    def poll_once(self):
        """檢查一次請求檔；有處理回 True，沒有回 False。"""
        if not os.path.exists(self.request_path):
            return False
        try:
            with open(self.request_path, encoding="utf-8") as f:
                req = json.load(f)
        except Exception as e:  # noqa: BLE001
            self._write_result({"id": None, "action": None, "ok": False,
                                "text": f"請求檔讀不懂：{e}",
                                "finished_at": time.strftime("%Y-%m-%d %H:%M:%S")})
            self._remove_request()
            return True
        req_id = req.get("id")
        action = req.get("action")
        if req_id and req_id == self._existing_result_id():
            self._remove_request()
            return True
        if action not in self.ALLOWED:
            self._write_result({"id": req_id, "action": action, "ok": False,
                                "text": "不支援的指令，只接受 start/stop/restart/status/diagnose",
                                "finished_at": time.strftime("%Y-%m-%d %H:%M:%S")})
            self._remove_request()
            return True
        log(f"收到 Muse 聊天指令：{action}")
        try:
            text = self.control.handle(action)
            ok = True
        except Exception as e:  # noqa: BLE001
            text, ok = f"執行失敗：{e}", False
        self._write_result({"id": req_id, "action": action, "ok": ok,
                            "text": text,
                            "finished_at": time.strftime("%Y-%m-%d %H:%M:%S")})
        self._remove_request()
        log(f"Muse 聊天指令 {action} 結果：{text.splitlines()[0] if text else ''}")
        return True

    def _remove_request(self):
        try:
            os.remove(self.request_path)
        except OSError:
            pass

    def run_forever(self, interval=2.0):
        log("Muse 聊天控制通道已啟用（檔案旗標，Telegram 按鈕保留備援）")
        while True:
            try:
                self.poll_once()
            except Exception as e:  # noqa: BLE001
                log(f"Muse 聊天通道錯誤，稍後重試：{e}")
            time.sleep(interval)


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
            log("已綁定這支手機為控制者，之後只接受你的指令")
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
                # 先讓手機按鈕立刻停止轉圈並顯示「查詢中」，不用等 health 查完
                self.api.call("answerCallbackQuery",
                              {"callback_query_id": callback.get("id"),
                               "text": "查詢中…"}, timeout=5)
            except Exception:  # noqa: BLE001
                pass
        else:
            chat = msg.get("chat") or {}
            text = (msg.get("text") or "").strip().split("@")[0]
            action = TEXT_COMMANDS.get(text)
        if not chat.get("id"):
            return
        # 預警專用群組綁定（2026-12-24 使用者：預警用原本這個 bot 送到另一個獨立群組）：
        # 本人在群組打 /start → 記到 data/alert_channel_state.json（alert_channel.py 讀），不寫 config、不進控制選單
        if not callback and chat.get("type") in ("group", "supergroup"):
            who = str((msg.get("from") or {}).get("id", ""))
            if text in ("/start", "/alerts") and self.chat_id and who == self.chat_id:
                try:
                    import alert_channel
                    alert_channel.set_chat(chat["id"])
                    self.api.send(chat["id"], alert_channel.BOUND_TEXT)
                    log("預警頻道已綁定到群組")
                except Exception as e:  # noqa: BLE001
                    log(f"預警頻道綁定失敗：{type(e).__name__}")
            return     # 群組裡其他訊息一律不理（控制指令只收私訊）
        if not self._authorized(chat):
            log(f"拒絕未授權 chat {chat.get('id')}")
            return
        if action not in ("menu", "start", "stop", "restart", "status",
                          "diagnose"):
            self.api.send(self.chat_id, "看不懂這個指令，傳 /start 開選單。")
            return
        log(f"收到指令：{action}")
        if action == "menu":
            self.api.send(self.chat_id, self.control.handle(action), menu=True)
            log("已回覆選單，等待手機按按鈕")
            return
        # 立即回「查詢中…」讓使用者知道指令已收到（電腦開著、網路通），
        # 查完再把同一則訊息更新成結果，不另外洗版；編輯失敗才補發新訊息。
        ack_text = {"status": "⏳ 查詢中…", "diagnose": "⏳ 診斷中…",
                    "start": "⏳ 啟動中…", "stop": "⏳ 停止中…",
                    "restart": "⏳ 重開中…"}[action]
        ack = None
        try:
            ack = self.api.send(self.chat_id, ack_text)
        except Exception:  # noqa: BLE001
            ack = None
        result = self.control.handle(action)
        log(f"指令 {action} 結果：{result.splitlines()[0] if result else ''}")
        message_id = ack.get("message_id") if isinstance(ack, dict) else None
        if message_id:
            try:
                self.api.edit(self.chat_id, message_id, result)
                return
            except Exception:  # noqa: BLE001
                pass
        self.api.send(self.chat_id, result)

    def run_forever(self):
        offset = None
        log("=" * 56)
        log(f"options-bias Telegram 後端控制  版本 {VERSION}")
        log("綁定狀態：" + ("已綁定你的手機，只接受你的指令"
                           if self.chat_id else
                           "尚未綁定，手機對機器人傳 /start 自動綁定"))
        log("等待手機指令中（啟動／停止／重開／狀態／診斷），不要關這個視窗")
        log("=" * 56)
        threading.Thread(target=FlagChannel(self.control).run_forever,
                         daemon=True).start()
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
                log(f"連線錯誤，5 秒後重試：{e}")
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
        log("Telegram 控制結束")
    return 0


if __name__ == "__main__":
    sys.exit(main())
