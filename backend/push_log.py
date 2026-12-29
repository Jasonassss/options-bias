#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Telegram 推播留底＋自動對答案（使用者 2026-12-29：「tg的也要檢查」「全部想辦法解決」）。

record()：每則送出成功的推播，把時間、來源、全文、當時台指存一行到 backend/data/tg_push_log.jsonl（已 gitignore）。
score()：有方向的牆推播（站上/跌破、再延伸、守住/跌回、又站上/又跌破）比 30／60 分鐘後的台指，
         對照＝同一天所有分鐘、同方向的命中率；價格用 data/opflow_days/*.json 的分鐘價。
daily()：relay_sync.py 每次呼叫，每天 14 點後算一次，寫 data/tg_scorecard.txt。只寫檔，不推播。
不讀 config、不碰 token、不連網（--import-api 只連本機後端）。
用法：python push_log.py --score
      python push_log.py --import result.json   （Telegram 電腦版匯出的 JSON，補進舊訊息）
      python push_log.py --import-api           （把本機後端記憶體裡最近 30 則補進來）
"""
import datetime as dt
import glob
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "data")
TW = dt.timezone(dt.timedelta(hours=8))
MIN_N = 30          # 少於 30 次不下結論
LABEL = {"near": "靠近牆", "broke": "站上／跌破", "ext": "再延伸", "hold": "守住／跌回", "rebreak": "又站上／又跌破",
         "gex": "GEX 變動", "flow": "SC/SP 牆移動", "oi": "未平倉更新", "other": "其他"}


def _path(d=None):
    return os.path.join(d or DATA, "tg_push_log.jsonl")


def classify(text):
    """回傳 (類型, 方向)；方向 1=看漲、-1=看跌、0=沒有方向。"""
    h = text.split("\n")[0]
    if h.startswith("🚨 台指"):
        return "broke", 1 if "站上" in h else -1
    if "後再延伸" in h:
        return "ext", 1 if h.startswith("📈") else -1
    if h.startswith("✅ 站回"):
        return "hold", 1
    if h.startswith("✅ 跌回"):
        return "hold", -1
    if h.startswith("⚠️ 跌回後又站上"):
        return "rebreak", 1
    if h.startswith("⚠️ 守住後又跌破"):
        return "rebreak", -1
    for mark, kind in (("🧱 台指", "near"), ("⚡", "gex"), ("🧭", "flow"), ("🧱 未平倉更新", "oi")):
        if h.startswith(mark):
            return kind, 0
    return "other", 0


def _row(t, src, text):
    m = re.search(r"台指[^\d\n]{0,6}(\d{2},?\d{3})", text)
    return {"t": t, "src": src, "px": float(m[1].replace(",", "")) if m else None, "text": text}


def record(src, text, now=None, data=None):
    """推播已送出才呼叫；留底失敗不可影響推播，所以不丟例外。"""
    try:
        now = now or dt.datetime.now(TW)
        os.makedirs(data or DATA, exist_ok=True)
        with open(_path(data), "a", encoding="utf-8") as f:
            f.write(json.dumps(_row(now.isoformat(timespec="seconds"), src, text), ensure_ascii=False) + "\n")
    except Exception:  # noqa: BLE001
        pass


def load(data=None):
    out = []
    try:
        with open(_path(data), encoding="utf-8") as f:
            for x in f:
                try:
                    out.append(json.loads(x))
                except ValueError:
                    pass         # 寫到一半斷電的壞行
    except OSError:
        pass
    return sorted(out, key=lambda r: r["t"])


def add_old(rows, data=None):
    """補進舊訊息 [(時間, 來源, 全文)]；同一段文字前後 2 分鐘內算同一則。回傳新增幾則。"""
    seen = {}
    for r in load(data):
        seen.setdefault(r["text"].strip(), []).append(dt.datetime.fromisoformat(r["t"]))
    n = 0
    for t, src, text in rows:
        text = text.strip()
        if any(abs((t - x).total_seconds()) <= 120 for x in seen.get(text, [])):
            continue
        seen.setdefault(text, []).append(t)
        record(src, text, t, data)
        n += 1
    return n


def parse_export(j):
    """Telegram 電腦版匯出（單一對話 JSON）→ [(時間, 來源, 全文)]；只收推播，不收使用者自己打的字和控制選單。"""
    out = []
    for m in j.get("messages", []):
        x = m.get("text")
        text = x if isinstance(x, str) else "".join(p if isinstance(p, str) else p.get("text", "") for p in x or [])
        if m.get("type") != "message" or not text or not m.get("date_unixtime"):
            continue
        kind = classify(text)[0]
        src = "alert" if text.startswith("【預警頻道】") else "wall" if kind != "other" else \
              "sched" if "台指" in text and len(text) > 60 and "後端" not in text else None
        if src:
            out.append((dt.datetime.fromtimestamp(int(m["date_unixtime"]), TW), src, text))
    return out


def prices(data=None):
    """{分鐘: 台指}；只收當天有紀錄的時段和交易時間（檔案可能帶前一天殘留的分鐘）。"""
    P = {}
    for p in glob.glob(os.path.join(data or DATA, "opflow_days", "*.json")):
        try:
            with open(p, encoding="utf-8") as f:
                d = json.load(f)
            a, b = (dt.datetime.fromisoformat(d[k]) for k in ("first_at", "last_at"))
            for k, v in d["under"].items():
                t = dt.datetime.fromisoformat(f"{d['day']}T{k}:00+08:00")
                if a - dt.timedelta(minutes=2) <= t <= b and not ("05:00" < k < "08:45" or "13:45" < k < "15:00"):
                    P[t] = v
        except (OSError, ValueError, KeyError, TypeError):
            continue
    return P


def _at(P, t, tol=3):
    t = t.replace(second=0, microsecond=0)
    for j in range(tol + 1):
        if t + dt.timedelta(minutes=j) in P:
            return P[t + dt.timedelta(minutes=j)]
    return None


def score(rows, P):
    """回傳 {類型: {"sent": 則數, 30: {n, days, hit, base, avg}, 60: {...}}}；n=0 的不列命中率。"""
    out, cache = {}, {}

    def base(day, h, w):
        if (day, h) not in cache:
            z = [(_at(P, t + dt.timedelta(minutes=h)), v) for t, v in P.items() if t.date() == day]
            cache[day, h] = [b - a for b, a in z if b is not None and b != a]
        z = cache[day, h]
        return sum(x * w > 0 for x in z) / len(z) if z else None
    for r in rows:
        kind, w = classify(r["text"]) if r["src"] == "wall" else ("other", 0)
        o = out.setdefault(kind, {"sent": 0})
        o["sent"] += 1
        if not w:
            continue
        t = dt.datetime.fromisoformat(r["t"])
        a = r.get("px") or _at(P, t)
        for h in (30, 60):
            b, c = _at(P, t + dt.timedelta(minutes=h)), base(t.date(), h, w)
            if a is None or b is None or a == b or c is None:
                continue
            e = o.setdefault(h, {"n": 0, "hit": 0, "base": 0.0, "avg": 0.0, "days": set()})
            e["n"] += 1
            e["hit"] += (b - a) * w > 0
            e["base"] += c
            e["avg"] += (b - a) * w
            e["days"].add(t.date())
    for o in out.values():
        for h in (30, 60):
            if h in o:
                e = o[h]
                o[h] = {"n": e["n"], "days": len(e["days"]), "hit": 100 * e["hit"] / e["n"],
                        "base": 100 * e["base"] / e["n"], "avg": e["avg"] / e["n"]}
    return out


def report(data=None):
    rows = load(data)
    if not rows:
        return "還沒有推播紀錄。"
    S = score(rows, prices(data))
    L = [f"TG 推播成績單（{rows[0]['t'][:10]}～{rows[-1]['t'][:10]}，共 {len(rows)} 則）",
         "對照＝同一天任意分鐘、同方向的命中率。"]
    for k, name in LABEL.items():
        if k not in S:
            continue
        L.append(f"{name}：{S[k]['sent']} 則")
        for h in (30, 60):
            e = S[k].get(h)
            if e:
                L.append(f"  {h} 分鐘後 {e['hit']:.0f}%，對照 {e['base']:.0f}%，平均 {e['avg']:+.0f} 點（{e['n']} 次、{e['days']} 天）"
                         + ("，樣本不足" if e["n"] < MIN_N else ""))
    return "\n".join(L)


def daily(now=None, data=None):
    now, p = now or dt.datetime.now(TW), os.path.join(data or DATA, "tg_scorecard.txt")
    if now.hour < 14 or not os.path.exists(_path(data)):
        return False
    if os.path.exists(p) and dt.datetime.fromtimestamp(os.path.getmtime(p), TW).date() == now.date():
        return False
    with open(p + ".tmp", "w", encoding="utf-8") as f:
        f.write(report(data) + "\n")
    os.replace(p + ".tmp", p)
    return True


if __name__ == "__main__":
    a = sys.argv[1:]
    if a[:1] == ["--import"] and len(a) == 2:
        with open(a[1], encoding="utf-8") as f:
            print("補進", add_old(parse_export(json.load(f))), "則")
    elif a[:1] == ["--import-api"]:
        import urllib.request
        with urllib.request.urlopen("http://127.0.0.1:8765/api/wall-push", timeout=5) as r:
            ev = json.load(r)["events"]
        print("補進", add_old([(dt.datetime.fromisoformat(e["t"]), "wall", e["text"]) for e in ev]), "則")
    print(report())
