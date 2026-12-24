#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""作者代理指標 × 現有指標 組合測試（2026-12-24 Claude；使用者規則 8「指標測試要包含組合測試」補涵蓋作者代理）。

combo_chip.py 的 all_states 只有價格與籌碼，沒有作者代理。這支把作者代理狀態加進去，
只測「至少含一項作者代理」的單項／兩兩／三項組合，口徑、檢定、門檻全部沿用 combo_chip.run（同位置對照＋循環位移、
前 60% 建模／後 40% 驗證＋BH q=0.10、good 另需全期≥20段與≥2年度一致），結果寫到 docs/data/combo_authors.json，
不覆蓋 combo_chip.json（那份含 repo 外的寬度／逐履約價資料）。不進燈號、不推播。

作者代理狀態（+1 偏多／−1 偏空／0 無／None 無資料）：
  haruto_a   haruto11d A 代理（三大法人 Call÷Put 未平倉百分位）≥80＝−1 擁擠、≤20＝+1 恐慌（build_market.haruto）
  erge       二哥不接刀代理：小台散戶百分位≥80 且 賣方壓百分位≥80＝−1（build_market.erge）；沒有多方版
  sweet      sweet 區間撐壓互換規則版：回測守住＝+1、收破區間下緣＝−1（daily_settle.zones_of）
  fib        Abby 斐波：反彈確認＝+1、下跌波段反彈觸及黃金區壓力＝−1（daily_settle.fib_of）
  cta        CTA 代理分數（daily_settle.cta_upcont 同定義，台指期日K）≥7＝+1、≤3＝−1
  cb         鄭詩翰 CB 預警：高檔轉弱 warn＝−1、冷＋站上均線 cold_up＝+1（build_cb.features，資料日對齊台指期）
用法：python3 backtests/combo_authors.py（研究，約 10 秒）／live（每日只算凍結組合今天亮不亮＋凍結後新樣本）／selftest
"""
import json, os, sys
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT); sys.path.insert(0, os.path.join(ROOT, "backtests"))
import combo_chip as cc  # noqa: E402

AUTH = {"haruto_a": ("haruto11d A 百分位≤20（恐慌）", "haruto11d A 百分位≥80（Call 擁擠）"),
        "erge": ("—", "二哥不接刀黃燈（散戶≥80＋賣方壓≥80）"),
        "sweet": ("sweet 回測守住・撐壓互換", "sweet 收破區間下緣"),
        "fib": ("Abby 斐波反彈確認", "Abby 斐波下跌波段反彈觸及黃金區壓力"),
        "cta": ("CTA 代理分數≥7", "CTA 代理分數≤3"),
        "cb": ("CB 冷＋站上均線", "CB 高檔轉弱預警")}


def author_states(K):
    import build_market as bm, build_cb as bc, daily_settle as ds
    D, C = K["d"], K["c"]; n = len(D); pos = {d: i for i, d in enumerate(D)}
    S = {}
    hr = bm.haruto(os.path.join(ROOT, "cache"), n=100000)["days"]
    a = [None] * n
    for r in hr:
        i = pos.get(r["d"])
        if i is not None and r.get("a_pct") is not None:
            a[i] = -1 if r["a_pct"] >= 80 else 1 if r["a_pct"] <= 20 else 0
    S["haruto_a"] = a
    eg = bm.erge(os.path.join(ROOT, "cache"), n=100000)["days"]
    e = [None] * n
    for r in eg:
        i = pos.get(r["d"])
        if i is not None and r.get("retail_pct") is not None and r.get("seller_pct") is not None:
            e[i] = -1 if (r["retail_pct"] >= 80 and r["seller_pct"] >= 80) else 0
    S["erge"] = e
    sw, fb = [None] * n, [None] * n
    for i in range(260, n):
        bars = [{"h": K["h"][j], "l": K["l"][j], "c": K["c"][j], "v": K["v"][j]} for j in range(max(0, i - 400), i + 1)]
        st = (ds.zones_of(bars) or {}).get("state")
        sw[i] = None if st is None else 1 if st.startswith("回測守住") else -1 if st.startswith("收破區間下緣") else 0
        fs = (ds.fib_of(K, i) or {}).get("state")
        fb[i] = None if fs is None else 1 if fs == "反彈確認" else -1 if "反彈觸及黃金區壓力" in fs else 0
    S["sweet"], S["fib"] = sw, fb
    def ma(m, i): return sum(C[i - m + 1:i + 1]) / m
    ct = [None] * n
    for i in range(252, n):
        sc = sum([C[i] > ma(20, i), C[i] > ma(50, i), C[i] > ma(100, i), C[i] > ma(200, i), ma(20, i) > ma(50, i),
                  ma(50, i) > ma(200, i), C[i] > C[i - 21], C[i] > C[i - 63], C[i] > C[i - 126], C[i] > C[i - 252]])
        ct[i] = 1 if sc >= 7 else -1 if sc <= 3 else 0
    S["cta"] = ct
    rows = json.load(open(os.path.join(ROOT, "cache", "cb_daily.json"), encoding="utf-8"))["rows"]
    cbs = [None] * n
    for x in bc.features(rows):
        i = pos.get(x["d"])
        if i is not None and x.get("ma") is not None and x.get("hi") is not None:
            cbs[i] = -1 if x["warn"] else 1 if (x["cold"] and x["up"] and not x["warn"]) else 0
    S["cb"] = cbs
    return S


def main():
    K = json.load(open(os.path.join(ROOT, "docs/data/kline_d.json"), encoding="utf-8"))
    base = cc.all_states(K, os.path.join(ROOT, "cache"), "")
    au = {k: v for k, v in author_states(K).items() if sum(x is not None for x in v) >= 120}
    S = dict(base); S.update(au)
    cc.NAMES.update({k: f"{v[1]}／{v[0]}" for k, v in AUTH.items()})
    cc.SIDE.update(AUTH)
    keys = list(S); akeys = set(au)
    import itertools
    orig_comb = itertools.combinations
    # 只測至少含一項作者代理的組合：暫時把 combo_chip.run 的組合清單限縮
    def comb(seq, r):
        return [c for c in orig_comb(seq, r) if any(k in akeys for k in c)]
    cc.itertools = type("IT", (), {"combinations": staticmethod(comb)})
    rows = cc.run(K, S)
    rows = [r for r in rows if any(k in akeys for k in r["combo"])]
    import collections
    cnt = collections.Counter((r["use"], r["k"]) for r in rows)
    out = []
    for r in sorted([r for r in rows if r["grade"] in ("good", "watch")],
                    key=lambda r: (r["grade"] != "good", -(r["valid"] or {}).get("eff", 0))):
        w, nm = cc.label(r)
        out.append({"grade": r["grade"], "use": r["use"], "side": r["side"], "kind": w, "name": nm, "combo": r["combo"],
                    "from": r["from"], "split": r["split"], "train": r["train"], "valid": r["valid"], "full": r["full"],
                    "agree": r["agree"], "years": r["years"], "bh": r.get("bh", False)})
    single = {}
    for r in rows:
        if r["k"] == 1:
            single[f'{r["combo"][0]}|{r["use"]}|{r["side"]}'] = {"train": r["train"], "cand": r["cand"], "grade": r["grade"]}
    res = {"updated": K["d"][-1], "frozen_on": K["d"][-1], "rule": "規則 8 補涵蓋作者代理：只測至少含一項作者代理的組合，口徑同 combo_chip.py",
           "authors": {k: {"name": cc.NAMES[k], "from": next(K["d"][i] for i, v in enumerate(au[k]) if v is not None),
                           "on_days": {"+1": sum(v == 1 for v in au[k]), "-1": sum(v == -1 for v in au[k])}} for k in au},
           "not_tested": {"YUNO": "主觀數浪、作者常重數，無法寫死規則", "陳飛鳥 DiXi": "公式黑箱，repo 無代理",
                          "618 神秘均線": "黑箱", "End Young 自創指標": "公式未公開（成本線代理已在 trend_cont cost20）",
                          "keenspie／Logan／Frank Yu／癡心": "主觀判讀或付費段、無可回測規則",
                          "加密胡適 40,350/VIX 抄底": "單一價位主張，只做逐條結算",
                          "脆弱反彈": "成交金額歷史需連網抓（cache 無），Actions 上另由 fragile_rebound 前向累積"},
           "with": [k for k in base], "tested": {f"{u}_{k}": c for (u, k), c in sorted(cnt.items())},
           "candidates": sum(r["cand"] for r in rows), "good": sum(r["grade"] == "good" for r in rows),
           "watch": sum(r["grade"] == "watch" for r in rows), "rows": out, "single": single}
    json.dump(res, open(os.path.join(ROOT, "docs/data/combo_authors.json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print(json.dumps({k: res[k] for k in ("authors", "tested", "candidates", "good", "watch")}, ensure_ascii=False, indent=1))
    for r in out:
        v, f = r["valid"] or {}, r["full"] or {}
        print(f"{r['grade']:5} {r['kind']} {r['name'][:80]} | 建模 p={r['train']['p_match']} 效果{r['train']['eff']} {r['train']['ep']}段"
              f" | 驗證 p={v.get('p_match')} 效果{v.get('eff')} {v.get('ep')}段 BH={r['bh']} | 全期 {f.get('ep')}段 命中{f.get('hit')}%/對照{f.get('hit_o')}% 年{r['agree']}")


def selftest():
    K = json.load(open(os.path.join(ROOT, "docs/data/kline_d.json"), encoding="utf-8"))
    S = author_states(K)
    n = len(K["d"])
    for k, v in S.items():
        assert len(v) == n, k
        assert set(x for x in v if x is not None) <= {-1, 0, 1}, k
    # 不偷看未來：截掉最後 30 天重算，前面狀態不變
    K2 = {k: (v[:-30] if isinstance(v, list) else v) for k, v in K.items()}
    S2 = author_states(K2)
    for k in ("haruto_a", "erge", "cta", "cb", "sweet", "fib"):
        assert S[k][:n - 30] == S2[k], f"{k} 用到未來資料"
    print("selftest ok", {k: sum(x is not None for x in v) for k, v in S.items()})


def live():
    """每日（update.yml）：不重挑，只算研究凍結的 good/watch 組合今天亮不亮，並結算凍結日之後的新樣本（口徑同 combo_chip.live）。"""
    out = os.path.join(ROOT, "docs/data/combo_authors.json")
    if not os.path.exists(out):
        return print("還沒有研究結果，先跑 python3 backtests/combo_authors.py")
    j = json.load(open(out, encoding="utf-8"))
    K = json.load(open(os.path.join(ROOT, "docs/data/kline_d.json"), encoding="utf-8"))
    D, Hh, L, C = K["d"], K["h"], K["l"], K["c"]; n = len(D); i0 = n - 1
    S = cc.all_states(K, os.path.join(ROOT, "cache"), ""); S.update(author_states(K))
    ma = sum(C[i0 - 19:i0 + 1]) / 20
    frozen = j.get("frozen_on") or j["updated"]
    for r in j["rows"]:
        if not all(k in S for k in r["combo"]):
            r["on"], r["today"] = False, "今日無資料"
            continue
        on = all(S[k][i0] == r["side"] for k in r["combo"])
        tr_ok = (C[i0] > ma) == ((r["side"] > 0) if r["use"] == "cont" else (r["side"] < 0))
        r["on"], r["today"] = bool(on and tr_ok), ("亮" if on and tr_ok else "未亮")
        fr = cc.Frame(D, Hh, L, C, r["use"], r["side"])
        new = [i for i in range(n - cc.H) if D[i] > frozen and fr.trend[i] and all(S[k][i] is not None for k in r["combo"])]
        hits = [bool(fr.y[i]) for i in new if all(S[k][i] == r["side"] for k in r["combo"])]
        r["fwd"] = {"days": len(new), "n": len(hits), "hit": round(sum(hits) / len(hits) * 100, 1) if hits else None}
    j["frozen_on"], j["updated"] = frozen, D[i0]
    json.dump(j, open(out, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print("combo_authors live", D[i0], [(r["kind"], r["name"][:30], r["today"]) for r in j["rows"]])


if __name__ == "__main__":
    {"selftest": selftest, "live": live}.get((sys.argv[1:2] or [""])[0], main)()
