#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""隔夜領先訊號 × 籌碼／價格 組合測試（2026-12-24 使用者：「反正要能預判，不然都沒用」）。

想回答：台股日盤開盤前就看得到的資料（台指夜盤、費半、台積電 ADR、美股 VIX、那斯達克期貨），
能不能比現有盤後指標更早預警大跌／大漲。一定含組合（使用者固定規則）。
時間點（不偷看）：訊號放在台股交易日 t 的盤後到 t+1 開盤前——
  夜盤＝期交所「盤後」列日期 t+1（t 日 15:00 到 t+1 日 05:00）收盤 ÷ t 日日盤收盤；
  美股＝美國日期 < t+1 日曆日的最後一個收盤（台灣 t+1 清晨 05:00 前收完）。
狀態：當日變動落在前 250 天（不含當天）最低 10%＝−1（偏空）、最高 10%＝+1；VIX 方向相反（VIX 急升＝−1）。
結果（兩種，各測兩個方向），都從「台股開盤前能成交的價」＝t+1 清晨夜盤收盤起算（不把已發生的跳空算成預測）：
  next＝t+1 日盤收盤比夜盤收盤再跌≥2%（漲≥2%）；
  d10 ＝t+1～t+10 最低價曾比夜盤收盤再跌≥4%（最高曾漲≥4%）。
對照：同位置（離 20 日高點／低點每 0.5% 一格）沒亮的日子＋循環位移置換 p。
防過度擬合：前 60% 建模（≥10 段、p<0.05、效果為正進候選）→ 後 40% 驗證，候選一起 BH（q=0.10）；
  有效＝驗證 BH 通過＋全期 ≥20 段＋≥2 個年度方向一致；觀察中＝候選且驗證 p<0.10、效果為正。
組合：領先訊號單項、兩兩，和籌碼／價格狀態（年線、20 日線、外資多空比、P/C、法人 4 項、KD、5/20 線、外資選擇權）兩兩、三項 AND。
資料：cache/lead_us.json（Yahoo 日收盤，research 時抓、live 補新的一天）、cache/fut_TX_*.csv（盤後列）、其餘同 combo_chip.py。
用法：python backtests/lead_test.py [--fetch]（研究，寫 docs/data/lead.json）／ python backtests/lead_test.py live（每日：今天亮不亮）
"""
import argparse, bisect, datetime as dt, glob, itertools, json, os, sys, urllib.request as ur
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "backtests"))
import trend_cont as tc  # noqa: E402
import combo_chip as cc  # noqa: E402
import regime_fix as rf  # noqa: E402

US = {"sox": "^SOX", "tsm": "TSM", "vix": "^VIX", "nq": "NQ=F"}
LEAD = ["night", "sox", "tsm", "vix", "nq"]
CTX = ["ma200", "up20", "f_ratio", "pcr", "chip4", "kd", "ma5_20", "f_opt"]
NAMES = {"night": ("台指夜盤大漲", "台指夜盤大跌"), "sox": ("費半大漲", "費半大跌"), "tsm": ("台積電ADR大漲", "台積電ADR大跌"),
         "vix": ("美股VIX急降", "美股VIX急升"), "nq": ("那斯達克期貨大漲", "那斯達克期貨大跌"),
         "ma200": ("年線之上", "年線之下"), "up20": ("20日線之上", "20日線之下"), "f_ratio": ("外資多空比近一年最高10%", "外資多空比近一年最低10%"),
         "pcr": ("P/C近一年最高20%", "P/C近一年最低20%"), "chip4": ("法人籌碼4項偏多", "法人籌碼4項偏空"), "kd": ("K>D", "K<D"),
         "ma5_20": ("5日線在20日線上", "5日線在20日線下"), "f_opt": ("外資選擇權偏多", "外資選擇權偏空")}
OUT = os.path.join(ROOT, "docs/data/lead.json")


def fetch(cache, since="2018-01-01"):
    fn = os.path.join(cache, "lead_us.json")
    old = json.load(open(fn, encoding="utf-8")) if os.path.exists(fn) else {}
    p1 = int(dt.datetime.fromisoformat(since).timestamp())
    for k, s in US.items():
        try:
            u = f"https://query1.finance.yahoo.com/v8/finance/chart/{s.replace('^', '%5E')}?period1={p1}&period2={int(dt.datetime.now().timestamp())}&interval=1d"
            j = json.loads(ur.urlopen(ur.Request(u, headers={"User-Agent": "Mozilla/5.0"}), timeout=60).read())["chart"]["result"][0]
            tz = dt.timezone(dt.timedelta(seconds=j["meta"].get("gmtoffset", -18000)))
            d = {dt.datetime.fromtimestamp(t, tz).date().isoformat(): round(c, 4)
                 for t, c in zip(j["timestamp"], j["indicators"]["quote"][0]["close"]) if c}
            old.setdefault(k, {}).update(d)
        except Exception as e:  # noqa: BLE001
            print("lead fetch", k, "失敗", e)
    json.dump(old, open(fn, "w", encoding="utf-8"), separators=(",", ":"))
    return old


def night_close(cache):
    """{日期: 盤後收盤}：取當天盤後成交量最大的月合約（排除週選/價差）。"""
    best = {}
    for f in glob.glob(f"{cache}/fut_TX_*.csv"):
        Hd, R = tc._csv(f)
        if "交易時段" not in Hd:
            continue
        for r in R:
            if len(r) < len(Hd) - 2 or r[Hd["交易時段"]].strip() != "盤後" or "/" in r[Hd["到期月份(週別)"]] or "W" in r[Hd["到期月份(週別)"]]:
                continue
            c, v = tc._num(r[Hd["收盤價"]]), tc._num(r[Hd["成交量"]]) or 0
            d = r[0].strip().replace("/", "-")
            if c and (d not in best or v > best[d][1]):
                best[d] = (c, v)
    return {d: c for d, (c, _) in best.items()}


def pct_state(x, inv=False, lo=.1, hi=.9):
    """前 250 天（不含當天）百分位：最低 10%＝−1、最高 10%＝+1（inv 反過來）。"""
    out = [None] * len(x)
    for i, v in enumerate(x):
        if v is None:
            continue
        w = [a for a in x[max(0, i - 250):i] if a is not None]
        if len(w) < 200:
            continue
        p = sum(a < v for a in w) / len(w)
        s = -1 if p <= lo else 1 if p >= hi else 0
        out[i] = -s if inv else s
    return out


def lead_states(K, cache, us, last_next=None, raw=None):
    """回傳 {key: [每個交易日 t 的狀態]}，t 的狀態＝t 收盤後到 t+1 開盤前看得到的資料。
    last_next：最後一天的下一個交易日（live 用；None＝用今天日曆日+1）。"""
    D, C = K["d"], K["c"]; n = len(D)
    nxt = D[1:] + [last_next or (dt.date.fromisoformat(D[-1]) + dt.timedelta(days=1)).isoformat()]
    N = night_close(cache)
    rn = [N[nxt[t]] / C[t] - 1 if nxt[t] in N else None for t in range(n)]
    S = {"night": pct_state(rn)}
    if raw is not None:
        raw["night"] = rn
    for k in US:
        u = us.get(k) or {}
        ds = sorted(u)
        r = []
        for t in range(n):
            j = bisect.bisect_left(ds, nxt[t]) - 1            # 美國日期 < t+1 日曆日的最後一個收盤
            if j < 1 or (dt.date.fromisoformat(nxt[t]) - dt.date.fromisoformat(ds[j])).days > 5:
                r.append(None); continue
            # 只算「t 日台股收盤之後」新出現的美股收盤：美國日期 ≥ t 日曆日；否則（台股連假前後）沒有新資訊＝0
            if ds[j] < D[t]:
                r.append(0.0); continue
            r.append(u[ds[j]] / u[ds[j - 1]] - 1)
        S[k] = pct_state(r, inv=(k == "vix"))
        if raw is not None:
            raw[k] = r
    return S


def ctx_states(K, cache):
    C = K["c"]; n = len(C)
    S = cc.all_states(K, cache, "")
    m20 = tc._ma(C, 20)
    S["up20"] = [None if m20[i] is None else (1 if C[i] > m20[i] else -1) for i in range(n)]
    return {k: S[k] for k in CTX if k in S}


def targets(K, cache):
    """結果從「看得到訊號時能成交的價格」起算，避免把夜盤/開盤跳空當成預測：
    參考價 P＝t+1 清晨夜盤收盤（台股開盤前最後成交，≈日盤開盤）；沒有夜盤資料的日子不列入。"""
    D, Hh, L, C = K["d"], K["h"], K["l"], K["c"]; n = len(D)
    N = night_close(cache)
    P = [N.get(D[i + 1]) if i + 1 < n else None for i in range(n)]
    T = {}
    for side in (1, -1):
        T[("next", side)] = np.array([P[i] is not None and (C[i + 1] / P[i] - 1) * side >= .02 for i in range(n)])
        T[("d10", side)] = np.array([P[i] is not None and i + 10 < n and ((max(Hh[i + 1:i + 11]) / P[i] - 1 >= .04) if side > 0 else (min(L[i + 1:i + 11]) / P[i] - 1 <= -.04))
                                     for i in range(n)])
    hi20 = [max(Hh[max(0, i - 19):i + 1]) for i in range(n)]; lo20 = [min(L[max(0, i - 19):i + 1]) for i in range(n)]
    ref = [P[i] or C[i] for i in range(n)]
    cell = {-1: np.array([int(np.floor((ref[i] / hi20[i] - 1) / .005)) for i in range(n)]),
            1: np.array([int(np.floor((ref[i] / lo20[i] - 1) / .005)) for i in range(n)])}
    ok = {"next": np.array([P[i] is not None and i + 1 < n for i in range(n)]), "d10": np.array([P[i] is not None and i + 10 < n for i in range(n)])}
    return T, cell, ok

def label(combo, side):
    return "＋".join(NAMES[k][0 if side > 0 else 1] for k in combo)


def research(cache, out):
    K = json.load(open(os.path.join(ROOT, "docs/data/kline_d.json"), encoding="utf-8"))
    D = K["d"]; n = len(D)
    us = json.load(open(os.path.join(cache, "lead_us.json"), encoding="utf-8"))
    S = {**lead_states(K, cache, us), **ctx_states(K, cache)}
    arr = {k: np.array([np.nan if v is None else v for v in S[k]], float) for k in S}
    T, cell, okm = targets(K, cache)
    leads = [k for k in LEAD if k in S]; ctx = [k for k in CTX if k in S]
    combos = [(k,) for k in leads] + list(itertools.combinations(leads, 2))
    combos += [(a, b) for a in leads for b in ctx] + [(a,) + bc for a in leads for bc in itertools.combinations(ctx, 2)]
    combos += [(a, b, c) for a, b in itertools.combinations(leads, 2) for c in ctx]
    rng = np.random.default_rng(1224)
    rows = []
    for (tgt, side), y in T.items():
        for cb in combos:
            have = okm[tgt].copy(); sig = np.ones(n, bool)
            for k in cb:
                have &= ~np.isnan(arr[k]); sig &= arr[k] == side
            r = rf.evaluate(D, sig, have, y, cell[side], rng)
            if not r:
                continue
            r.update({"target": tgt, "side": side, "combo": list(cb), "name": label(cb, side), "k": len(cb)})
            rows.append(r)
    cands = [r for r in rows if r["cand"] and (r["valid"] or {}).get("p_match") is not None]
    for r, ok in zip(cands, tc.bh([r["valid"]["p_match"] for r in cands]) if cands else []):
        r["bh"] = ok
    for r in rows:
        v, f = r["valid"] or {}, r["full"] or {}
        r["grade"] = ("good" if r["cand"] and r.get("bh") and v.get("eff", 0) > 0 and f.get("ep", 0) >= 20 and r["agree"] >= 2
                      else "watch" if r["cand"] and v.get("p_match") is not None and v["p_match"] < .10 and v.get("eff", 0) > 0 else "bad")
    keep = sorted([r for r in rows if r["grade"] != "bad"], key=lambda r: (r["grade"] != "good", -((r["full"] or {}).get("eff") or 0)))
    cover = {k: next((D[i] for i, v in enumerate(S[k]) if v is not None), None) for k in S}
    res = {"updated": D[-1], "frozen_on": D[-1], "tested": len(rows), "candidates": len(cands),
           "good": sum(r["grade"] == "good" for r in rows), "watch": sum(r["grade"] == "watch" for r in rows), "cover": cover,
           "method": "隔夜領先（夜盤/費半/台積電ADR/VIX/那指期）單項、兩兩，與年線/20日線/外資多空比/P/C/法人4項/KD/5-20線/外資選擇權兩兩、三項 AND；"
                     "結果＝隔日跌(漲)≥2%、10日內曾跌(漲)≥4%；同位置對照＋位移置換；前60%建模/後40%驗證＋BH；有效需全期≥20段、≥2年一致",
           "rows": [{k: r[k] for k in ("target", "side", "combo", "name", "grade", "from", "split", "train", "valid", "full", "agree", "years")} for r in keep]}
    json.dump(res, open(out, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print({k: res[k] for k in ("tested", "candidates", "good", "watch", "cover")})
    for r in keep[:40]:
        t, v, f = r["train"] or {}, r["valid"] or {}, r["full"] or {}
        print(f"{r['grade']:5} {r['target']:4} {r['name']} | 建模 p={t.get('p_match')} {t.get('ep')}段 | 驗證 p={v.get('p_match')} 效果{v.get('eff')} {v.get('ep')}段"
              f" | 全期 {f.get('ep')}段 {f.get('hit')}%/{f.get('hit_o')}% 年{r['agree']}")
    return res


def live(cache=os.path.join(ROOT, "cache"), out=OUT, next_day=None):
    """每日（盤後 update.yml、或清晨推播前）：補美股收盤，算凍結的有效/觀察中組合「今晚到明天開盤前」亮不亮。"""
    if not os.path.exists(out):
        return print("還沒有研究結果")
    j = json.load(open(out, encoding="utf-8"))
    us = fetch(cache, (dt.date.today() - dt.timedelta(days=20)).isoformat())
    K = json.load(open(os.path.join(ROOT, "docs/data/kline_d.json"), encoding="utf-8"))
    raw = {}
    S = {**lead_states(K, cache, us, next_day, raw), **ctx_states(K, cache)}
    i0 = len(K["d"]) - 1
    # 給使用者電腦的即時預警頻道（backend/alert_channel.py）：今晚夜盤／美股即時值要和「前 250 天」比，
    # 這裡給比較窗（不含今晚這一筆），和研究時 pct_state 同一個算法；外加今天收盤與籌碼/價格狀態
    j["win"] = {k: [round(a, 6) for a in raw[k][max(0, i0 - 250):i0] if a is not None] for k in raw}
    j["close"] = K["c"][i0]
    j["us_last"] = {k: max((us.get(k) or {"": 0})) for k in US}
    for r in j["rows"]:
        st = [S[k][i0] if k in S else None for k in r["combo"]]
        r["today"] = "資料未到" if None in st else ("亮" if all(v == r["side"] for v in st) else "未亮")
        r["on"] = r["today"] == "亮"
    j["updated"], j["asof"] = K["d"][i0], dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).isoformat(timespec="minutes")
    j["now"] = {k: S[k][i0] for k in LEAD + CTX if k in S}
    j["ctx"] = {k: S[k][i0] for k in CTX if k in S}
    json.dump(j, open(out, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print("lead live", K["d"][i0], j["now"], [(r["name"], r["today"]) for r in j["rows"] if r["grade"] == "good"])


if __name__ == "__main__":
    if sys.argv[1:2] == ["live"]:
        live()
    else:
        ap = argparse.ArgumentParser()
        ap.add_argument("--cache", default=os.path.join(ROOT, "cache"))
        ap.add_argument("--out", default=OUT)
        ap.add_argument("--fetch", action="store_true")
        a = ap.parse_args()
        if a.fetch:
            fetch(a.cache)
        research(a.cache, a.out)
