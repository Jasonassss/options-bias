#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""中繼檔同步到網站（使用者 2026-12-23「設同步排程」；Windows 工作排程器每 10 分鐘跑一次）。

把後端寫的 backend/data/relay.json（盤中即時價：chain＋indices＋自選，不含帳戶）與
backend/data/watch_minute.json（2330/2412 分K）用 gh api 一次 commit 到 main 的 docs/data/。
只在開盤時段（日盤 08:40–13:50、夜盤 14:55–隔天 05:05，週一到週六清晨）、後端檔 5 分鐘內有更新、
而且報價內容真的有變時才推；watch_minute 至少隔 15 分鐘才推一次。GitHub Pages 每小時約 10 次部署上限，故每 10 分鐘一次。
同步本身不讀 config.json；另呼叫 alert_channel.run()（預警頻道，只讀 alert_bot_token／telegram_chat_id，不印不記）。gh 用使用者本機登入。紀錄寫 backend/data/relay_sync.log（只留最後 300 行）。
用法：pythonw relay_sync.py（排程）／python relay_sync.py --force（忽略時段與內容未變，手動測試）
"""
import base64, datetime as dt, hashlib, json, os, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "data")
REPO = "Jasonassss/options-bias"
TW = dt.timezone(dt.timedelta(hours=8))
STATE, LOG = os.path.join(DATA, "relay_sync_state.json"), os.path.join(DATA, "relay_sync.log")
NOWIN = 0x08000000  # CREATE_NO_WINDOW：排程跑時不閃黑窗


def log(msg):
    line = f"{dt.datetime.now(TW):%Y-%m-%d %H:%M:%S} {msg}"
    old = open(LOG, encoding="utf-8").read().splitlines()[-299:] if os.path.exists(LOG) else []
    open(LOG, "w", encoding="utf-8").write("\n".join(old + [line]) + "\n")


def in_session(now):
    m, wd = now.hour * 60 + now.minute, now.weekday()
    day = wd < 5 and 8 * 60 + 40 <= m <= 13 * 60 + 50
    night = (wd < 5 and m >= 14 * 60 + 55) or (1 <= wd <= 5 and m <= 5 * 60 + 5)
    return day or night


def api(path, body=None, method=None):
    cmd = ["gh", "api", f"repos/{REPO}/{path}"] + (["-X", method] if method else [])
    if body is not None:
        cmd += ["--input", "-"]
    r = subprocess.run(cmd, input=json.dumps(body).encode() if body is not None else None,
                       capture_output=True, creationflags=NOWIN if os.name == "nt" else 0, timeout=120)
    if r.returncode:
        raise RuntimeError(f"gh api {path} 失敗：{r.stderr.decode(errors='ignore')[:200]}")
    return json.loads(r.stdout)


def commit(files, msg):
    for attempt in range(3):   # main 被別的 commit 推進就重來（不 force）
        head = api("git/ref/heads/main")["object"]["sha"]
        base = api(f"git/commits/{head}")["tree"]["sha"]
        tree = [{"path": p, "mode": "100644", "type": "blob",
                 "sha": api("git/blobs", {"content": base64.b64encode(b).decode(), "encoding": "base64"})["sha"]}
                for p, b in files]
        t = api("git/trees", {"base_tree": base, "tree": tree})
        c = api("git/commits", {"message": msg, "tree": t["sha"], "parents": [head]})
        try:
            api("git/refs/heads/main", {"sha": c["sha"], "force": False}, method="PATCH")
            return c["sha"]
        except RuntimeError:
            if attempt == 2:
                raise
    return None


def main(force=False):
    now = dt.datetime.now(TW)
    try:   # 預警專用 TG 頻道（2026-12-24）：每次排程都看一次，和同步互不影響；沒設定 alert_bot_token 就什麼都不做
        import alert_channel
        alert_channel.run(log)
    except Exception as ex:  # noqa: BLE001  只記錯誤類型，不記內容
        log(f"預警頻道失敗：{type(ex).__name__}")
    if not force and not in_session(now):
        return
    st = json.load(open(STATE, encoding="utf-8")) if os.path.exists(STATE) else {}
    files, notes = [], []
    rp = os.path.join(DATA, "relay.json")
    try:
        raw = open(rp, "rb").read(); rj = json.loads(raw)
        age = (now - dt.datetime.fromisoformat(rj["relay_at"])).total_seconds()
    except Exception as ex:  # noqa: BLE001
        return log(f"relay.json 讀不到：{ex}")
    if age > 300:
        return log(f"relay.json 已 {age / 60:.0f} 分鐘沒更新（後端可能沒在跑），不推")
    sig = hashlib.sha1(json.dumps([rj.get("chain"), rj.get("indices"), rj.get("watch")], sort_keys=True,
                                  ensure_ascii=False, default=str).encode()).hexdigest()
    if force or sig != st.get("relay_sig"):
        files.append(("docs/data/relay.json", raw)); notes.append(f"relay {rj['relay_at'][11:19]}")
    wp = os.path.join(DATA, "watch_minute.json")
    if os.path.exists(wp):
        wraw = open(wp, "rb").read()
        try:
            wu = json.loads(wraw).get("updated")
        except ValueError:
            wu = None
        last = st.get("wm_pushed_at", 0)
        if wu and wu != st.get("wm_updated") and (force or now.timestamp() - last >= 900):
            files.append(("docs/data/watch_minute.json", wraw)); notes.append(f"分K {str(wu)[11:16]}")
    if not files:
        return
    sha = commit(files, f"中繼同步 {now:%m-%d %H:%M}（{'、'.join(notes)}）")
    st["relay_sig"] = sig
    if any(p.endswith("watch_minute.json") for p, _ in files):
        st["wm_updated"], st["wm_pushed_at"] = wu, now.timestamp()
    json.dump(st, open(STATE, "w", encoding="utf-8"))
    log(f"已推 {sha[:7]}：{'、'.join(notes)}")


if __name__ == "__main__":
    code = 0
    try:
        main("--force" in sys.argv)
    except Exception as ex:  # noqa: BLE001
        log(f"失敗：{ex}")
        code = 1
    try:   # 每小時／開盤前／盤後推播送 Telegram（2026-12-25）；放在同步之後，慢了或失敗都不影響同步
        import sched_push
        sched_push.run(log)
    except Exception as ex:  # noqa: BLE001  只記錯誤類型，不記內容
        log(f"定時推播失敗：{type(ex).__name__}")
    try:   # TG 推播成績單（2026-12-29）：每天 14 點後算一次，只寫本機 data/tg_scorecard.txt，不推播
        import push_log
        push_log.daily()
    except Exception as ex:  # noqa: BLE001
        log(f"推播成績單失敗：{type(ex).__name__}")
    sys.exit(code)
