#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""預警專用 Telegram 頻道（使用者 2026-12-24：「反正要能預判」「獨立一個頻道專門即時通知我這些」「tg好了」）。

兩級（都送到另一個獨立群組，和原本推播群組分開）：
  🚨 預警＝回測有效（前段建模、後段驗證＋多重檢定校正、全期 ≥20 段、≥2 年度一致）且現在亮；
  ⚠️ 風險升高（觀察中，僅供參考）＝建模段過關、驗證段方向對但沒過校正，而且全期命中率比同位置沒亮高 ≥15 個百分點。
來源（全部是 repo 裡每天算好的結果，這裡不另加判斷）：
  盤前／夜間即時：docs/data/lead.json（台指夜盤、費半、台積電 ADR、美股 VIX、那指期 × 籌碼/價格組合）——
    夜盤用本機後端 relay.json 的台指期即時價、美股用 Yahoo 即時報價，和前 250 天比（同研究算法），美股未收盤標「即時」；
  盤後：docs/data/combo_chip.json、trendcont.json、regime_fix.json（台指高點預警 1%／3% 觀察中）。
同一個訊號同一個交易日只送一次。盤中日盤目前沒有通過驗證的即時訊號（主動買賣淨量 2026-12-23 才開始存歷史），不送。
設定（使用者自己填，不進 repo、不進對話）：backend/config.json 加 "alert_bot_token"（另申請一個 bot）；
  群組綁定＝把這個 bot 加進新群組、在群組打 /start，由本程式記到 backend/data/alert_channel_state.json（不寫 config）。
由 relay_sync.py 每 10 分鐘呼叫一次 run()；只用標準函式庫；不印、不記 token。
"""
import datetime as dt, json, os, urllib.request as ur

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "data")
STATE = os.path.join(DATA, "alert_channel_state.json")
RAW = "https://raw.githubusercontent.com/Jasonassss/options-bias/main/docs/data/"
TW = dt.timezone(dt.timedelta(hours=8))
YSYM = {"sox": "%5ESOX", "tsm": "TSM", "vix": "%5EVIX", "nq": "NQ=F"}
MIN_GAP = 15      # 風險升高級：全期命中率 − 同位置沒亮 ≥ 15 個百分點


def _get(url, timeout=20):
    req = ur.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with ur.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8", "ignore"))


def _cfg():
    from telegram_control import load_config  # 出錯只報檔名/行號，不帶內容
    c = load_config(os.path.join(HERE, "config.json"))
    return (c.get("alert_bot_token") or "").strip(), str(c.get("telegram_chat_id") or "")


def _tg(token, method, payload):
    from telegram_control import TelegramAPI
    return TelegramAPI(token).call(method, payload, timeout=20)


def _state():
    try:
        return json.load(open(STATE, encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def _save(st):
    tmp = STATE + ".tmp"
    json.dump(st, open(tmp, "w", encoding="utf-8"), ensure_ascii=False)
    os.replace(tmp, STATE)


def bind(token, owner, st, log):
    """群組裡由本人打 /start（或私訊 bot）→ 記住這個聊天室。只接受 config 的 telegram_chat_id 本人；沒設就接受第一個。"""
    ups = _tg(token, "getUpdates", {"offset": st.get("offset", 0), "timeout": 0}).get("result", [])
    for u in ups:
        st["offset"] = u["update_id"] + 1
        m = u.get("message") or u.get("channel_post") or {}
        txt, chat, who = (m.get("text") or "").strip(), m.get("chat") or {}, str((m.get("from") or {}).get("id", ""))
        if not txt.startswith("/start"):
            continue
        if owner and who != owner and chat.get("type") != "channel":
            _tg(token, "sendMessage", {"chat_id": chat.get("id"), "text": "這個預警頻道只接受擁有者綁定。"})
            continue
        st["chat_id"] = chat.get("id")
        _tg(token, "sendMessage", {"chat_id": st["chat_id"], "text":
            "✅ 預警頻道已綁定。之後這裡只送兩種：\n🚨 預警（回測有效）\n⚠️ 風險升高（觀察中、方向對但還沒過門檻，僅供參考）\n"
            "夜盤與美股盤中即時、盤前、盤後都會送；同一訊號一天只送一次。"})
        log("預警頻道已綁定")
    return st


# ---------------- 訊號 ----------------
def _pct(win, v, inv=False):
    if v is None or len(win) < 200:
        return None
    p = sum(a < v for a in win) / len(win)
    s = -1 if p <= .1 else 1 if p >= .9 else 0
    return -s if inv else s


def _relay_tx():
    try:
        j = json.load(open(os.path.join(DATA, "relay.json"), encoding="utf-8"))
        return ((j.get("indices") or {}).get("items") or {}).get("tx") or {}
    except (OSError, ValueError):
        return {}


def overnight(now, lead):
    """今晚（t 日收盤後）到明天開盤前：夜盤＋美股即時值 → 研究凍結的組合亮不亮。回傳 [(級別, key, 文字)]。"""
    if not lead or not lead.get("win") or lead.get("updated") != _last_trading_day(now):
        return []
    win, ctx, close = lead["win"], lead.get("ctx") or {}, lead.get("close")
    st, live = {}, []
    tx = _relay_tx()
    if tx.get("price") and close and tx.get("updated", "") > f"{lead['updated']}T15:00":
        st["night"] = _pct(win.get("night", []), tx["price"] / close - 1)
    for k, sym in YSYM.items():
        try:
            q = _get(f"https://query1.finance.yahoo.com/v8/finance/chart/{sym}?range=5d&interval=1d")["chart"]["result"][0]
            m = q["meta"]
            px, t = m.get("regularMarketPrice"), m.get("regularMarketTime", 0)
            d = dt.datetime.fromtimestamp(t, dt.timezone(dt.timedelta(seconds=m.get("gmtoffset", -18000)))).date().isoformat()
            cl = [c for c in q["indicators"]["quote"][0]["close"] if c]
            if px and len(cl) >= 2 and d >= lead["updated"]:   # 只算台股 t 日收盤之後的美股交易日；前一日收盤＝倒數第二根日K
                st[k] = _pct(win.get(k, []), px / cl[-2] - 1, inv=(k == "vix"))
                if m.get("currentTradingPeriod", {}).get("regular", {}).get("end", 0) > now.timestamp():
                    live.append(k)
        except Exception:  # noqa: BLE001  抓不到就當資料未到
            pass
    st.update(ctx)
    out = []
    nxt = lead["updated"]
    for r in lead.get("rows", []):
        vals = [st.get(k) for k in r["combo"]]
        if None in vals or not all(v == r["side"] for v in vals):
            continue
        f = r.get("full") or {}
        gap = (f.get("hit") or 0) - (f.get("hit_o") or 0)
        tier = "good" if r["grade"] == "good" else "watch" if gap >= MIN_GAP else None
        if not tier:
            continue
        what = ("隔天日盤從夜盤收盤再" + ("漲" if r["side"] > 0 else "跌") + "≥2%") if r["target"] == "next" else \
               ("10 天內從夜盤收盤曾再" + ("漲" if r["side"] > 0 else "跌") + "≥4%")
        lv = [k for k in r["combo"] if k in live]
        out.append((tier, f"lead:{nxt}:{r['target']}:{r['side']}:{'+'.join(r['combo'])}",
                    f"{'📈' if r['side'] > 0 else '📉'}「{r['name']}」：過去{what} {f.get('hit', 0):.0f}%（同位置沒亮 {f.get('hit_o', 0):.0f}%），{f.get('ep')} 段"
                    + ("（美股盤中即時值、尚未收盤）" if lv else "")))
    return out


def _last_trading_day(now):
    """今晚/明晨要對應的台股收盤日：15:00 之後＝今天；15:00 前＝前一個平日。"""
    d = now.date() if now.hour >= 15 else now.date() - dt.timedelta(days=1)
    while d.weekday() > 4:
        d -= dt.timedelta(days=1)
    return d.isoformat()


def evening(now):
    """盤後：combo_chip／trendcont／regime_fix 今天亮的（只在檔案 updated＝今天時）。"""
    today, out = now.date().isoformat(), []
    try:
        cj = _get(RAW + "combo_chip.json")
    except Exception:  # noqa: BLE001
        cj = {}
    if cj.get("updated") == today:
        for r in cj.get("rows", []):
            if not r.get("on"):
                continue
            f = r.get("full") or {}
            gap = (f.get("hit") or 0) - (f.get("hit_o") or 0)
            tier = "good" if r["grade"] == "good" else "watch" if gap >= MIN_GAP else None
            if tier:
                what = ("10 天內再創20日新" + ("高" if r["side"] > 0 else "低")) if r["use"] == "cont" else \
                       ("10 天內反彈≥3%" if r["side"] > 0 else "10 天內回檔≥3%")
                out.append((tier, f"cc:{today}:{r['kind']}:{r['name']}",
                            f"{'📈' if r['side'] > 0 else '📉'}{r['kind']}「{r['name']}」：過去{what} {f.get('hit', 0):.0f}%（同位置沒亮 {f.get('hit_o', 0):.0f}%），{f.get('ep')} 段"))
    try:
        tj = _get(RAW + "trendcont.json")
    except Exception:  # noqa: BLE001
        tj = {}
    if tj.get("updated") == today:
        for s in tj.get("sigs", []):
            if not s.get("on") or s.get("grade") not in ("good", "watch") or s.get("new_m") is None:
                continue
            gap = s["new"] - s["new_m"]
            tier = "good" if s["grade"] == "good" else "watch" if gap >= MIN_GAP else None
            if tier:
                up = s["side"] > 0
                out.append((tier, f"tc:{today}:{s['id']}",
                            f"{'📈' if up else '📉'}{'上漲' if up else '下跌'}中繼「{s['name']}」：過去10天內再創20日新{'高' if up else '低'} {s['new']:.0f}%（同位置 {s['new_m']:.0f}%），{s['ep']} 段"))
    try:
        rj = _get(RAW + "regime_fix.json")
    except Exception:  # noqa: BLE001
        rj = {}
    for w in rj.get("watch_alert", []):
        if w.get("date") != today or not w.get("on"):
            continue
        f = w.get("full") or {}
        gap = (f.get("hit") or 0) - (f.get("hit_o") or 0)
        tier = "good" if w.get("grade") == "good" else "watch" if gap >= MIN_GAP else None
        if tier:
            out.append((tier, f"rf:{today}:{w['x']}",
                        f"📉{w['name']}：過去10天內曾跌4% {f.get('hit', 0):.0f}%（同位置沒亮 {f.get('hit_o', 0):.0f}%），{f.get('ep')} 段"))
    return out


def compose(items, now, when):
    good = [t for g, _, t in items if g == "good"]
    watch = [t for g, _, t in items if g == "watch"]
    L = []
    if good:
        L += ["🚨 預警（回測有效）"] + [f"・{t}" for t in good]
    if watch:
        L += (["", ] if good else []) + ["⚠️ 風險升高（觀察中，僅供參考）"] + [f"・{t}" for t in watch]
    L += ["", f"{when}｜{now:%m/%d %H:%M}｜機率是歷史回測，不是保證"]
    return "\n".join(L)


def run(log=print, now=None, dry=False):
    now = now or dt.datetime.now(TW)
    token, owner = _cfg()
    if not token:
        return
    st = _state()
    if not st.get("chat_id"):
        st = bind(token, owner, st, log)
        _save(st)
        if not st.get("chat_id"):
            return
    sent = set(st.get("sent", []))
    m = now.hour * 60 + now.minute
    items, when = [], ""
    if m >= 15 * 60 or m < 8 * 60 + 45:                    # 夜盤＋美股時段到隔天開盤前
        try:
            ov = overnight(now, _get(RAW + "lead.json"))
            items += ov
            when = "夜盤／美股即時・盤前" if ov else ""
        except Exception as ex:  # noqa: BLE001
            log(f"預警頻道 overnight 失敗：{type(ex).__name__}")
    if m >= 14 * 60 + 30 and now.weekday() < 5:             # 盤後資料（Actions 跑完就有）
        try:
            ev = evening(now)
            items += ev
            when = (when + "・" if when else "") + "盤後" if ev else when
        except Exception as ex:  # noqa: BLE001
            log(f"預警頻道 evening 失敗：{type(ex).__name__}")
    new = [i for i in items if i[1] not in sent]
    if not new:
        return
    text = compose(new, now, when or "預警")
    if dry:
        return text
    _tg(token, "sendMessage", {"chat_id": st["chat_id"], "text": text})
    st["sent"] = (list(sent) + [k for _, k, _ in new])[-400:]
    _save(st)
    log(f"預警頻道已送 {len(new)} 則（{sum(g == 'good' for g, _, _ in new)} 預警）")
