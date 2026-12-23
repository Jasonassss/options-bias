#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""12/21～12/23 大跌漏抓檢討（2026-12-24 使用者指示）：
1) 看多訊號（外資賣權淨未平倉轉負且再減 opt_put、小台散戶極度偏空 retail_short、跌深週K止跌 weekly_turn）
   在年線上／年線下分開重測：年線下沒有優勢就在網站打折標示。
2) 台指高點預警（未平倉 P/C 近一年 ≤10 百分位＋收盤在最大壓力牆下方 X% 內）放寬 X＝1/2/3/5%/不限，
   並和「反彈中（20 日線上）」「年線下」「外資多空比最低 10%」「法人籌碼 4 項偏空」做組合。
方法同 combo_chip.py：同位置對照（離 20 日高點每 0.5% 一格）＋循環位移置換 p；可用日子前 60% 建模、後 40% 驗證；
  建模 ≥10 段、p<0.05、效果為正才進候選，候選在驗證段一起做 BH（q=0.10）；
  有效＝驗證 BH 通過＋全期 ≥20 段＋≥2 個年度方向一致（現有推播門檻）。只有有效的才接推播。
用法：python backtests/regime_fix.py [--out docs/data/regime_fix.json]（研究）
      python backtests/regime_fix.py live（update.yml 每日：高點預警 1%／3% 兩版觀察中，切點凍結在 2025-12-15，
        之後新資料都算驗證段；兩版一起 Bonferroni（驗證 p<0.025），達有效門檻才由 push.py 推播，否則只在網站觀察中）
"""
import argparse, collections, datetime as dt, glob, json, os, sys
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "backtests"))
import trend_cont as tc  # noqa: E402
import combo_chip as cc  # noqa: E402

SPLIT, SEED = 0.6, 24


class F:
    def __init__(self, D, ok, y, cell):
        self.D, self.trend, self.y, self.cell = D, ok, y, cell


def third_wed(y, m):
    d = dt.date(y, m, 1)
    return d + dt.timedelta(days=(2 - d.weekday()) % 7 + 14)


def foreign_opt_oi(cache):
    """外資臺指選擇權 CALL／PUT 未平倉口數淨額（同 market.json opt_oi）。"""
    call, put = {}, {}
    for f in glob.glob(f"{cache}/TXO_*.csv"):
        Hd, R = tc._csv(f)
        k = "未平倉口數買賣淨額"
        if k not in Hd:
            continue
        for r in R:
            if len(r) < len(Hd) - 2 or r[Hd["身份別"]].strip() not in ("外資及陸資", "外資"):
                continue
            d = r[0].strip().replace("/", "-")
            (call if r[Hd["買賣權別"]].strip().upper() == "CALL" else put)[d] = tc._num(r[Hd[k]])
    return call, put


def states(K, cache):
    D, O, Hh, L, C = K["d"], K["o"], K["h"], K["l"], K["c"]
    n = len(D)
    m200, m20 = tc._ma(C, 200), tc._ma(C, 20)
    S = {"ma200": [None if m200[i] is None else (1 if C[i] > m200[i] else -1) for i in range(n)],
         "up20": [None if m20[i] is None else C[i] > m20[i] for i in range(n)]}
    # opt_put：同 build_signals.compute
    call, put = foreign_opt_oi(cache)
    op = [None] * n
    for t in range(1, n):
        a, b = put.get(D[t]), put.get(D[t - 1])
        if a is None or b is None:
            continue
        y, m, dd = map(int, D[t].split("-")); sw = third_wed(y, m)
        near = dt.date(y, m, dd) in (sw, sw + dt.timedelta(days=1)) or D[t - 1] == sw.isoformat()
        op[t] = bool(a < 0 and a < b and not near)
    S["opt_put"] = op
    rt = tc.retail(cache)
    rv = [rt.get(d) for d in D]; rs = [None] * n
    for t in range(n):
        if rv[t] is None:
            continue
        w = [x for x in rv[max(0, t - 249):t + 1] if x is not None]
        if len(w) >= 120:
            rs[t] = sum(x < rv[t] for x in w) / len(w) <= 0.2
    S["retail_short"] = rs
    # 週 K 止跌（跌深 20% 以上）：用台指期日K合成週K，只在週最後一天標記
    wk = collections.OrderedDict()
    for i, d in enumerate(D):
        wk.setdefault(dt.date.fromisoformat(d).isocalendar()[:2], []).append(i)
    keys = list(wk); wt = [False if i >= 250 else None for i in range(n)]
    for j in range(1, len(keys)):
        idx = wk[keys[j]]; last = idx[-1]
        if last < 250:
            continue
        o, h, l, c = O[idx[0]], max(Hh[i] for i in idx), min(L[i] for i in idx), C[last]
        ph = max(Hh[i] for i in wk[keys[j - 1]]); rg = h - l
        deep = c <= max(C[max(0, last - 249):last + 1]) * 0.8
        wt[last] = bool(deep and (c > ph or (rg > 0 and min(o, c) - l >= .5 * rg and c >= o * .99)))
    S["weekly_turn"] = wt
    # 高點預警零件
    pc = tc.pcr_oi(cache)
    Dp = [d for d in D if d in pc]; R = [pc[d] for d in Dp]
    q = {}
    for i in range(len(Dp)):
        z = R[max(0, i - 250):i]
        if len(z) >= 250 * .95:
            q[Dp[i]] = 100 * sum(a < R[i] - 1e-9 for a in z) / len(z)
    W = json.load(open(f"{cache}/oi_walls.json", encoding="utf-8"))
    S["pcr_q"] = [q.get(d) for d in D]
    S["wall_dist"] = [(W[d][1] / C[i] - 1) if d in W and len(W[d]) >= 5 and W[d][1] else None for i, d in enumerate(D)]
    cs = tc.chip_states(D, cache)
    S["f_ratio_lo"] = [None if v is None else v == -1 for v in cs["f_ratio"]]
    ch = [cs[k] for k in ("f_fut5", "i_fut5", "f_opt", "i_opt", "f_spot5", "retail")]
    c4 = []
    for i in range(n):
        v = [c[i] for c in ch if c[i] is not None]
        c4.append(None if len(v) < 4 else sum(x == -1 for x in v) >= 4)
    S["chip4_dn"] = c4
    return S


def cells(Hh, C):
    n = len(C)
    hi20 = [max(Hh[max(0, i - 19):i + 1]) for i in range(n)]
    return np.array([int(np.floor((C[i] / hi20[i] - 1) / 0.005)) for i in range(n)])


def evaluate(D, sig, ok, y, cell, rng, grade=True, cut_date=None):
    """sig/ok/y：bool 陣列。回傳建模／驗證／全期、年度一致、候選與否。"""
    n = len(D); fr = F(D, ok, y, cell)
    idx = np.where(ok)[0]
    if len(idx) < 60:
        return None
    cut = idx[int(len(idx) * SPLIT)] if cut_date is None else int(np.searchsorted(D, cut_date))
    tr = cc.test(fr, sig, idx[idx < cut], 1000, rng)
    va = cc.test(fr, sig, idx[idx >= cut], 2000, rng)
    fu = cc.test(fr, sig, idx, 1000, rng)
    ag, yrs = cc.years_agree(fr, sig, idx)
    cand = bool(tr and tr.get("p_match") is not None and tr["ep"] >= 10 and tr["p_match"] < .05 and tr["eff"] > 0)
    return {"from": D[idx[0]], "split": D[cut], "train": tr, "valid": va, "full": fu, "agree": ag, "years": yrs, "cand": cand}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache", default=os.path.join(ROOT, "cache"))
    ap.add_argument("--out", default=os.path.join(ROOT, "docs/data/regime_fix.json"))
    a = ap.parse_args()
    K = json.load(open(os.path.join(ROOT, "docs/data/kline_d.json"), encoding="utf-8"))
    D, Hh, L, C = K["d"], K["h"], K["l"], K["c"]; n = len(D)
    S = states(K, a.cache); cell = cells(Hh, C); rng = np.random.default_rng(SEED)
    arr = lambda v: np.array([bool(x) if x is not None else False for x in v])  # noqa: E731
    have = lambda v: np.array([x is not None for x in v])  # noqa: E731
    m200 = np.array([x if x is not None else 0 for x in S["ma200"]])

    # ---- 1) 看多訊號 × 年線環境 ----
    bull = {}
    for sid, h, nm in (("opt_put", 5, "外資賣權淨未平倉轉負且再減（T+5 收漲）"), ("retail_short", 20, "小台散戶多空比極度偏空（T+20 收漲）"),
                       ("weekly_turn", 20, "跌深後週K止跌（T+20 收漲）")):
        y = np.array([i + h < n and C[i + h] > C[i] for i in range(n)])
        base = have(S[sid]) & np.array([i + h < n for i in range(n)])
        res = {"name": nm, "h": h}
        for reg, lab in ((0, "all"), (1, "bull"), (-1, "bear")):
            ok = base & ((m200 != 0) if reg == 0 else (m200 == reg))
            res[lab] = evaluate(D, arr(S[sid]), ok, y, cell, rng)
        b = res["bear"] or {}
        fu, va = b.get("full") or {}, b.get("valid") or {}
        # 打折判斷（減少宣稱，不新增推播）：年線下全期效果 ≤0 或全期 p≥0.10 → 年線下打折
        res["bear_discount"] = bool(fu.get("p_match") is None or fu.get("eff", 0) <= 0 or fu["p_match"] >= .10)
        res["bear_now"] = S["ma200"][-1] == -1
        bull[sid] = res

    # ---- 2) 台指高點預警放寬＋組合 ----
    y4 = np.array([i + 10 < n and min(L[i + 1:i + 11]) <= C[i] * .96 for i in range(n)])
    q, wd = S["pcr_q"], S["wall_dist"]
    base = np.array([q[i] is not None and wd[i] is not None and i + 10 < n for i in range(n)])
    lowq = np.array([q[i] is not None and q[i] <= 10 for i in range(n)])
    near = {x: np.array([wd[i] is not None and 0 <= wd[i] <= x for i in range(n)]) for x in (.01, .02, .03, .05)}
    near[None] = np.ones(n, bool)
    extra = {"": np.ones(n, bool), "＋反彈中（20日線上）": arr(S["up20"]), "＋年線下": m200 == -1,
             "＋外資多空比最低10%": arr(S["f_ratio_lo"]), "＋法人籌碼4項偏空": arr(S["chip4_dn"])}
    exh = {"": base, "＋反彈中（20日線上）": base & have(S["up20"]), "＋年線下": base & (m200 != 0),
           "＋外資多空比最低10%": base & have(S["f_ratio_lo"]), "＋法人籌碼4項偏空": base & have(S["chip4_dn"])}
    top = []
    for x in (.01, .02, .03, .05, None):
        for e1 in extra:
            for e2 in extra:
                if e2 and (not e1 or list(extra).index(e2) <= list(extra).index(e1)):
                    continue
                sig = lowq & near[x] & extra[e1] & extra[e2]
                ok = exh[e1] & exh[e2]
                r = evaluate(D, sig, ok, y4, cell, rng)
                if r:
                    r["name"] = "P/C≤10百分位" + (f"＋離最大壓力牆{int(x * 100)}%內" if x else "（不看壓力牆）") + e1 + e2
                    r["x"], r["extra"] = x, [e for e in (e1, e2) if e]
                    r["on"] = {d: bool(sig[D.index(d)]) for d in D[-6:]}
                    top.append(r)
    cands = [r for r in top if r["cand"]]
    tested = [r for r in cands if (r["valid"] or {}).get("p_match") is not None]
    for r, ok in zip(tested, tc.bh([r["valid"]["p_match"] for r in tested]) if tested else []):
        r["bh"] = ok
    for r in top:
        v, f = r["valid"] or {}, r["full"] or {}
        r["grade"] = ("good" if r["cand"] and r.get("bh") and v.get("eff", 0) > 0 and f.get("ep", 0) >= 20 and r["agree"] >= 2
                      else "watch" if r["cand"] and v.get("p_match") is not None and v["p_match"] < .10 and v.get("eff", 0) > 0 else "bad")
    out = {"updated": D[-1], "rule": "前60%建模、後40%驗證＋BH；有效＝驗證通過＋全期≥20段＋≥2年度一致", "bull_regime": bull,
           "top_alert": sorted(top, key=lambda r: ({"good": 0, "watch": 1, "bad": 2}[r["grade"]], (r["train"] or {}).get("p_match") or 9)),
           "tested": len(top) + 9}
    json.dump(out, open(a.out, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    for sid, r in bull.items():
        print(sid, r["name"], "年線下打折" if r["bear_discount"] else "年線下仍有效")
        for lab in ("all", "bull", "bear"):
            z = r[lab] or {}; f = z.get("full") or {}; v = z.get("valid") or {}
            print(f"   {lab:4} 全期 {f.get('n')}天/{f.get('ep')}段 命中{f.get('hit')}%/對照{f.get('hit_o')}% 效果{f.get('eff')} p={f.get('p_match')}"
                  f" | 驗證 p={v.get('p_match')} 效果{v.get('eff')} | 年{z.get('agree')} {z.get('years')}")
    for r in out["top_alert"][:25]:
        t, v, f = r["train"] or {}, r["valid"] or {}, r["full"] or {}
        print(f"{r['grade']:5} {r['name']} | 建模 p={t.get('p_match')} 效果{t.get('eff')} {t.get('ep')}段 | 驗證 p={v.get('p_match')} 效果{v.get('eff')} {v.get('ep')}段"
              f" | 全期 {f.get('ep')}段 命中{f.get('hit')}%/{f.get('hit_o')}% 年{r['agree']} | 近6日 {''.join('●' if b else '·' for b in r['on'].values())}")


WATCH_CUT = "2025-12-15"   # 2026-12-24 研究時的建模/驗證切點，凍結


def live(out=os.path.join(ROOT, "docs/data/regime_fix.json"), cache=os.path.join(ROOT, "cache")):
    """高點預警（P/C≤10百分位＋收盤在最大壓力牆下方 1%／3% 內）每日重評：使用者 2026-12-24 交給 Claude 決定——
    原 1% 規則全期只 6 段、沒達推播門檻，先從 TG 撤下改網站觀察中；1%、3% 兩版每日用凍結切點重算，
    驗證段 BH 通過＋全期 ≥20 段＋≥2 年度一致 → grade=good，push.py 才推「今天亮」那天。"""
    j = json.load(open(out, encoding="utf-8")) if os.path.exists(out) else {}
    K = json.load(open(os.path.join(ROOT, "docs/data/kline_d.json"), encoding="utf-8"))
    D, Hh, L, C = K["d"], K["h"], K["l"], K["c"]; n = len(D)
    S = states(K, cache); cell = cells(Hh, C); rng = np.random.default_rng(SEED)
    q, wd = S["pcr_q"], S["wall_dist"]
    y4 = np.array([i + 10 < n and min(L[i + 1:i + 11]) <= C[i] * .96 for i in range(n)])
    ok = np.array([q[i] is not None and wd[i] is not None and i + 10 < n for i in range(n)])
    rows = []
    for x in (.01, .03):
        sig = np.array([q[i] is not None and q[i] <= 10 and wd[i] is not None and 0 <= wd[i] <= x for i in range(n)])
        r = evaluate(D, sig, ok, y4, cell, rng, cut_date=WATCH_CUT) or {}
        r.update({"name": f"台指高點預警：P/C≤10百分位＋收盤在最大壓力牆下方{int(x * 100)}%內", "x": x, "date": D[-1],
                  "on": bool(sig[-1]), "pcr_q": q[-1], "wall_dist": None if wd[-1] is None else round(wd[-1] * 100, 2)})
        rows.append(r)
    # 升級門檻：建模段已凍結（兩版建模 p 都沒過），所以只看切點之後持續變長的驗證段，兩版一起 Bonferroni（p<0.025，比 BH 嚴）
    for r in rows:
        v, f = r.get("valid") or {}, r.get("full") or {}
        r["grade"] = "good" if (v.get("p_match") is not None and v["p_match"] < .025 and v.get("eff", 0) > 0
                                and f.get("ep", 0) >= 20 and r.get("agree", 0) >= 2) else "watch"
    j["watch_alert"], j["watch_cut"] = rows, WATCH_CUT
    json.dump(j, open(out, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    for r in rows:
        f, v = r.get("full") or {}, r.get("valid") or {}
        print("regime_fix live", D[-1], r["name"], r["grade"], "今天亮" if r["on"] else "未亮",
              f"全期{f.get('ep')}段 {f.get('hit')}%/{f.get('hit_o')}% 驗證p={v.get('p_match')} 年{r.get('agree')}")


if __name__ == "__main__":
    live() if sys.argv[1:2] == ["live"] else main()
