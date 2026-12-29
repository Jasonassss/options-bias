#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""每小時／開盤前／盤後推播送到原本的 Telegram bot 私訊（使用者 2026-12-25 同意，取代 Claude 雲端排程的三個推播）。

內容完全由 push/push.py 產生（和原本 Claude 推播同一支程式），這裡只決定時間、送出、避免重複。
由 relay_sync.py 每 10 分鐘呼叫一次 run()，所以實際送出約在整點後 5～15 分：
  盤中 intra：週一到週五 9–13、15–23 點，週二到週六 0–4 點，每小時一則
  開盤前 morning：週一到週五 08:30–08:59　盤後 evening：週一到週五 20:40–23:59
同一時段只送一則；沒報價、休市、送失敗就下一輪再試，過了時段就算了。連續 2 次程式出錯才送一行錯誤通知。
設定：沿用 config.json 的 telegram_bot_token／telegram_chat_id；"sched_push": false 可關掉。不印、不記 token。
測試：python sched_push.py --dry intra（只印不送）／python sched_push.py --test（送一則測試訊息）
"""
import datetime as dt, json, os, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
STATE = os.path.join(HERE, "data", "sched_push_state.json")
SCRIPT = os.path.join(os.path.dirname(HERE), "push", "push.py")
TW = dt.timezone(dt.timedelta(hours=8))
NOWIN = 0x08000000  # CREATE_NO_WINDOW
WAITING = "今天的新牆還沒出來"   # push.py intra 在 15 點後、期交所還沒公布未平倉時的字樣


def due(now):
    """現在該送哪些：[(時段代號, 模式)]。"""
    m, wd, h, out = now.hour * 60 + now.minute, now.weekday(), now.hour, []
    if wd < 5 and 510 <= m < 540:
        out.append((f"{now:%Y-%m-%d} morning", "morning"))
    if now.minute >= 5 and ((wd < 5 and (9 <= h <= 13 or h >= 15)) or (1 <= wd <= 5 and h <= 4)):
        out.append((f"{now:%Y-%m-%d %H} intra", "intra"))
    if wd < 5 and m >= 1240:
        out.append((f"{now:%Y-%m-%d} evening", "evening"))
    return out


def generate(mode):
    env = {**os.environ, "PYTHONUTF8": "1", "PYTHONIOENCODING": "utf-8", "PUSH_WAIT": "0"}
    r = subprocess.run([sys.executable, SCRIPT, mode], capture_output=True, env=env, timeout=240,
                       stdin=subprocess.DEVNULL, creationflags=NOWIN if os.name == "nt" else 0)
    out = r.stdout.decode("utf-8", "ignore").strip()
    if r.returncode or not out:
        err = r.stderr.decode("utf-8", "ignore").strip().splitlines()
        raise RuntimeError(err[-1][:200] if err else "沒有輸出")
    return out


def _conf():
    from telegram_control import load_config   # 出錯只報檔名/行號，不帶內容
    return load_config(os.path.join(HERE, "config.json"))


def _send(token, chat, text):
    from telegram_control import TelegramAPI
    TelegramAPI(token).call("sendMessage", {"chat_id": chat, "text": text}, timeout=20)
    import push_log
    push_log.record("sched", text)


def _load():
    try:
        return json.load(open(STATE, encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def _save(st):
    os.makedirs(os.path.dirname(STATE), exist_ok=True)
    with open(STATE + ".tmp", "w", encoding="utf-8") as f:
        json.dump(st, f, ensure_ascii=False)
    os.replace(STATE + ".tmp", STATE)


def run(log=print, now=None, gen=generate, send=_send, conf=_conf):
    now = now or dt.datetime.now(TW)
    st = _load()
    todo = [x for x in due(now) if x[0] not in st.get("done", [])]
    if not todo:
        return
    c = conf()
    token, chat = (c.get("telegram_bot_token") or "").strip(), str(c.get("telegram_chat_id") or "")
    if c.get("sched_push") is False or not token or not chat:
        return
    for slot, mode in todo:
        try:
            text = gen(mode)
        except Exception as ex:  # noqa: BLE001
            why = str(ex) if isinstance(ex, RuntimeError) else type(ex).__name__
            n = st["fail"][1] + 1 if (st.get("fail") or [""])[0] == slot else 1
            st["fail"] = [slot, n]
            _save(st)
            log(f"定時推播 {mode} 產生失敗（第 {n} 次）：{why}")
            if n < 2:
                continue
            text = f"台指推播程式出錯：{why}"
        if text.startswith("NO_PUSH"):
            continue                                   # 休市或暫時沒報價：這個時段內下一輪再看
        if mode == "intra" and now.hour == 15 and now.minute < 45 and WAITING in text:
            continue                                   # 等期交所公布，最晚 15:45 後照送
        try:
            send(token, chat, text)
        except Exception as ex:  # noqa: BLE001  不記內容，避免帶出含 token 的網址
            log(f"定時推播 {mode} 送出失敗，下一輪再試：{type(ex).__name__}")
            continue
        st["done"] = (st.get("done", []) + [slot])[-60:]
        _save(st)
        log(f"定時推播已送 {slot}")


if __name__ == "__main__":
    if sys.argv[1:2] == ["--dry"]:
        print(generate(sys.argv[2]))
    elif sys.argv[1:2] == ["--test"]:
        c = _conf()
        _send(c["telegram_bot_token"].strip(), str(c["telegram_chat_id"]), "✅ 每小時／開盤前／盤後推播已改由這個 bot 送。")
        print("已送出測試訊息")
    else:
        run()
