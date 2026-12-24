#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""寬鬆／嚴格兩套門檻比較報表（HANDOFF 待接手 D；使用者 2026-12-22 決定兩套都當測試組、比較誤殺誤放再定稿）。

兩套門檻（同 combo_chip.py 口徑，先寫死再跑）：
  寬鬆＝進觀察：建模段候選（≥10 段、同位置 p<0.05、效果>0）且驗證段 p<0.10、效果>0（combo_chip 的 watch 或 good）。
  嚴格＝才進燈號：驗證段 BH q=0.10 通過＋全期 ≥20 段＋≥2 個年度方向一致（combo_chip 的 good）。
怎麼比（滾動前向，模擬「凍結後新資料」）：每半年切一刀，只用切點以前的資料跑整套組合搜尋與兩套門檻，
  再拿切點後半年的新資料（研究時看不到）逐一重測每個組合：
  後段有效＝新資料效果>0 且同位置 p<0.10；後段失效＝效果≤0；其餘（樣本太少或不顯著）＝不明。
  誤放＝門檻放行、後段失效；誤殺＝門檻擋下、後段有效。只比組合搜尋（籌碼×價格，combo_chip）這組，
  寬度／最大痛點／GEX 需本機 --data，Actions 上沒有就不測、不編造。
另附真正凍結後前向（combo_chip.json 的 fwd，2026-12-23 凍結起算）讓 Muse 對帳。
用法：python backtests/threshold_compare.py [--data DIR]（每週六 weekly.yml 跑）／selftest
輸出：docs/data/threshold_compare.json。只是報表：不改燈號、不改推播、不改 combo_chip 結果。
"""
import argparse, json, os, sys
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "backtests"))
import combo_chip as cc  # noqa: E402

FIRST_CUT, STEP_MONTHS, SHIFTS, SEED = "2023-01-01", 6, 500, 24


def cuts(D):
    y, m = map(int, FIRST_CUT[:7].split("-")); out = []
    while True:
        c = f"{y:04d}-{m:02d}-01"
        if c >= D[-1]:
            break
        out.append(c)
        m += STEP_MONTHS; y += (m - 1) // 12; m = (m - 1) % 12 + 1
    return out


def sl(K, S, n):
    return {k: (v[:n] if isinstance(v, list) else v) for k, v in K.items()}, {k: v[:n] for k, v in S.items()}


def outcome(r):
    if not r or r.get("eff") is None:
        return "unclear"
    if r["eff"] <= 0:
        return "fail"
    return "work" if r["p_match"] < .10 else "unclear"


def compare(K, S, shifts=SHIFTS):
    D = K["d"]; n = len(D)
    arr = {k: np.array([np.nan if v is None else v for v in S[k]], float) for k in S}
    frames = {(u, s): cc.Frame(D, K["h"], K["l"], K["c"], u, s) for u in ("cont", "rev") for s in (1, -1)}
    rng = np.random.default_rng(SEED)
    cs = cuts(D); periods = []; detail = []
    for j, c in enumerate(cs):
        i_cut = int(np.searchsorted(D, c)); end = cs[j + 1] if j + 1 < len(cs) else None
        i_end = int(np.searchsorted(D, end)) if end else n
        if i_cut < 500 or i_end - i_cut < 40:
            continue
        Kt, St = sl(K, S, i_cut)
        St = {k: v for k, v in St.items() if sum(x is not None for x in v) >= 120}
        rows = cc.run(Kt, St, 200, 500)
        tally = {g: {"pass": 0, "work": 0, "fail": 0, "unclear": 0, "blocked_work": 0, "blocked": 0, "blocked_tested": 0} for g in ("loose", "strict")}
        for r in rows:
            fr = frames[(r["use"], r["side"])]
            have = np.ones(n, bool); sig = np.ones(n, bool)
            for k in r["combo"]:
                have &= ~np.isnan(arr[k]); sig &= arr[k] == r["side"]
            idx = np.where(have & fr.trend)[0]
            idx = idx[(idx >= i_cut) & (idx < i_end)]
            res = cc.test(fr, sig, idx, shifts, rng) if len(idx) >= 40 else None
            oc = outcome(res)
            gate = {"loose": r["grade"] in ("good", "watch"), "strict": r["grade"] == "good"}
            for g, ok in gate.items():
                t = tally[g]
                if ok:
                    t["pass"] += 1; t[oc] += 1
                else:
                    t["blocked"] += 1; t["blocked_work"] += oc == "work"; t["blocked_tested"] += res is not None and res.get("eff") is not None
            if r["cand"] or oc == "work":
                w, nm = cc.label(r)
                detail.append({"cut": c, "kind": w, "name": nm, "grade": r["grade"], "cand": r["cand"],
                               "hold": {k: res.get(k) for k in ("ep", "hit", "hit_o", "eff", "p_match")} if res else None,
                               "outcome": oc})
        periods.append({"cut": c, "until": end or D[-1], "tested": len(rows), "candidates": sum(r["cand"] for r in rows), "tally": tally})
    tot = {g: {k: sum(p["tally"][g][k] for p in periods) for k in ("pass", "work", "fail", "unclear", "blocked", "blocked_work", "blocked_tested")} for g in ("loose", "strict")}
    for g, t in tot.items():
        dec = t["work"] + t["fail"]
        t["false_release_rate"] = round(t["fail"] / dec * 100, 1) if dec else None   # 誤放率：放行且結果已明朗者中失效比例
        t["precision"] = round(t["work"] / t["pass"] * 100, 1) if t["pass"] else None  # 放行後新資料仍有效的比例
        # 誤殺率：擋下且新資料測得出效果者中「有效」比例；純亂數下單邊 p<0.10 約 10%，低於此代表擋下的多半是雜訊、不是真的漏掉
        t["false_kill_rate"] = round(t["blocked_work"] / t["blocked_tested"] * 100, 1) if t["blocked_tested"] else None
    return periods, tot, detail


def kill_word(t):
    """擋下組合新資料有效比例 vs 純亂數 10%：差不到 3 個標準差（組合彼此高度重疊，實際更不顯著）就說接近亂數。"""
    m, k = t["blocked_tested"], t["blocked_work"]
    z = (k - .1 * m) / (m * .09) ** .5 if m else 0
    return "低於亂數水準，誤殺多半是雜訊" if z < -3 else "明顯高於亂數水準，嚴格門檻可能擋掉真訊號" if z > 3 else "接近亂數水準（組合彼此高度重疊），看不出擋掉真訊號"


def verdict(tot):
    L, S = tot["loose"], tot["strict"]
    if not L["pass"]:
        return "寬鬆門檻這幾段都沒有放行任何組合，無從比較。"
    s = (f"寬鬆放行 {L['pass']} 次：後段仍有效 {L['work']}、失效（誤放）{L['fail']}、不明 {L['unclear']}；"
         f"嚴格放行 {S['pass']} 次：有效 {S['work']}、誤放 {S['fail']}、不明 {S['unclear']}。"
         f"被擋下但後段有效（誤殺）：寬鬆 {L['blocked_work']}／{L['blocked']}、嚴格 {S['blocked_work']}／{S['blocked']}。")
    extra = S["blocked_work"] - L["blocked_work"]
    s += f"嚴格比寬鬆多擋掉的組合裡，後段有效的有 {extra} 次（嚴格多出來的誤殺），少放的誤放 {L['fail'] - S['fail']} 次。"
    if S["false_kill_rate"] is not None:
        s += f"擋下組合在新資料「有效」的比例 {S['false_kill_rate']}%（純亂數約 10%），{kill_word(S)}。"
    s += f"誤放率（放行且結果明朗者中失效）寬鬆 {L['false_release_rate']}%、嚴格 {S['false_release_rate']}%。"
    return s


def forward_live():
    p = os.path.join(ROOT, "docs/data/combo_chip.json")
    if not os.path.exists(p):
        return None
    j = json.load(open(p, encoding="utf-8"))
    return {"frozen_on": j.get("frozen_on"), "updated": j.get("updated"),
            "rows": [{"grade": r["grade"], "kind": r["kind"], "name": r["name"], "fwd": r.get("fwd")} for r in j.get("rows", [])]}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache", default=os.path.join(ROOT, "cache"))
    ap.add_argument("--data", default="")
    ap.add_argument("--out", default=os.path.join(ROOT, "docs/data/threshold_compare.json"))
    a = ap.parse_args()
    K = json.load(open(os.path.join(ROOT, "docs/data/kline_d.json"), encoding="utf-8"))
    S = cc.all_states(K, a.cache, a.data)
    periods, tot, detail = compare(K, S)
    res = {"updated": K["d"][-1], "what": "寬鬆（進觀察）vs 嚴格（進燈號）門檻：滾動前向比較誤放／誤殺（報表，不改燈號）",
           "method": f"自 {FIRST_CUT} 起每 {STEP_MONTHS} 個月切一刀，只用切點前資料跑 combo_chip 組合搜尋與兩套門檻，"
                     "切點後新資料重測：效果>0 且同位置 p<0.10＝有效，效果≤0＝失效，其餘不明；誤放＝放行但失效，誤殺＝擋下但有效",
           "indicators": sorted(S), "periods": periods, "total": tot, "verdict": verdict(tot),
           "detail": detail, "forward_live": forward_live()}
    json.dump(res, open(a.out, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print(json.dumps({"periods": [{k: p[k] for k in ("cut", "until", "candidates", "tally")} for p in periods], "total": tot}, ensure_ascii=False, indent=1))
    print(res["verdict"])


def selftest():
    rng = np.random.default_rng(3); n = 1800
    C = list(100 * np.cumprod(1 + rng.normal(0, .004, n))); Hh = [c * 1.005 for c in C]; L = [c * .995 for c in C]
    import datetime as dt
    d0 = dt.date(2019, 1, 1); D = []; d = d0
    while len(D) < n:
        if d.weekday() < 5:
            D.append(d.isoformat())
        d += dt.timedelta(days=1)
    K = {"d": D, "o": C, "h": Hh, "l": L, "c": C, "v": [1] * n}
    S = {"kd": [int(x) for x in rng.choice([-1, 1], n)], "f_opt": [int(x) for x in rng.choice([-1, 0, 1], n)]}
    periods, tot, _ = compare(K, S, shifts=100)
    assert periods and tot["loose"]["pass"] >= tot["strict"]["pass"], tot
    for g in tot.values():
        assert g["pass"] == g["work"] + g["fail"] + g["unclear"]
    assert cuts(["2022-01-03", "2024-03-01"]) == ["2023-01-01", "2023-07-01", "2024-01-01"]
    print("selftest ok", len(periods), tot["loose"]["pass"], tot["strict"]["pass"])


if __name__ == "__main__":
    selftest() if sys.argv[1:2] == ["selftest"] else main()
