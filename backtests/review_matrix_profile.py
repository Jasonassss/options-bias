#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Claude 複核：矩陣輪廓相似走勢（Muse 2026-12-28，matrix_profile.py）。

只 import 原模組，不寫 docs/data/matrix_profile.json、不動燈號。
1. 距離公式：原模組用 d=sqrt(2m(1-ρ))（前綴和算均值/標準差、母體標準差）。
   另寫一支逐點 z-normalize 後直接算歐氏距離的慢版，隨機 300 組查詢×候選比對誤差。
2. 重跑 walk-forward 回測，與 repo 凍結摘要對帳（Yahoo 資料快取到 cache/review_mp_*.json，
   截到 repo 檔 updated 日）。
3. 偷看未來檢查：回測候選段結尾 ≤ t−m，但預測用「候選段結尾後 20 日」報酬；
   m<20 時（m=10）這 20 日會跑到查詢日 t 之後。修正版改為候選結尾 ≤ t−max(m,20) 重跑對照。
4. 組合測試（規則 8）：預測偏多(>0.5%)/偏空(<−0.5%) × 日線動能（收盤近似）
   單項/兩兩/三項，報酬＝查詢後 20 日；同位置對照＝所有查詢點。
用法：python backtests/review_matrix_profile.py [run|selftest]
"""
import json
import math
import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import matrix_profile as mp  # noqa: E402
import review_combo as rc  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "reviews" / "data" / "review_matrix_profile.json"


def slow_dist(c, qs, s, m):
    def z(seg):
        mu = sum(seg) / m
        sd = math.sqrt(sum((x - mu) ** 2 for x in seg) / m)
        return [(x - mu) / sd for x in seg]
    a, b = z(c[qs:qs + m]), z(c[s:s + m])
    return math.sqrt(sum((x - y) ** 2 for x, y in zip(a, b)))


def check_distance(rows, n=300):
    S = mp.Series(rows)
    rng = random.Random(rc.SEED)
    worst = 0.0
    for _ in range(n):
        m = rng.choice((10, 20, 40, 60))
        q_end = rng.randrange(2 * m + 100, S.n)
        cand = dict((s, d) for d, s in S.distances(q_end, m, q_end - m))
        s = rng.choice(list(cand))
        worst = max(worst, abs(cand[s] - slow_dist(S.c, q_end - m + 1, s, m)))
    return worst


def backtest_fixed(rows, m):
    """同原 backtest_one，但候選段結尾 ≤ t−max(m,20)，候選的後20日不跨過查詢日。"""
    orig = mp.Series.topk

    def topk(self, q_end, mm, k, max_cand_end):
        return orig(self, q_end, mm, k, min(max_cand_end, q_end - max(mm, 20)))
    mp.Series.topk = topk
    try:
        return mp.backtest_one(rows, m)
    finally:
        mp.Series.topk = orig


def records(rows, m, fixed=True):
    S = mp.Series(rows)
    out = []
    for t in range(max(1000, m + 60), S.n - 60, 20):
        picks = S.topk(t, m, 5, t - max(m, 20) if fixed else t - m)
        if len(picks) < 5:
            continue
        pred = sorted(S.fwd(st + m - 1, 20) for _, st in picks)[2]
        out.append({"date": S.dates[t], "pred": pred, "ret": S.fwd(t, 20)})
    return out


def load(key, sym, cut):
    fn = ROOT / "cache" / f"review_mp_{key}.json"
    if fn.exists():
        rows = [tuple(x) for x in json.loads(fn.read_text(encoding="utf-8"))]
    else:
        rows = mp.fetch(sym)
        fn.write_text(json.dumps(rows), encoding="utf-8")
    return [r for r in rows if r[0] <= cut]


def run():
    repo = json.loads((ROOT / "docs/data/matrix_profile.json").read_text(encoding="utf-8"))
    out = {"repo_updated": repo.get("updated"), "symbols": {}}
    for key, sym, name in mp.SYMBOLS:
        cut = repo["symbols"][key]["date"]
        rows = load(key, sym, cut)
        e = {"data": f"{rows[0][0]}~{rows[-1][0]} {len(rows)}日", "distance_max_abs_err": check_distance(rows)}
        bt, fx, rb = {}, {}, repo["symbols"][key].get("backtest", {})
        for m in (10, 20, 40, 60):
            o = mp.backtest_one(rows, m)
            bt[str(m)] = {"ours": o["all"], "repo": (rb.get(str(m)) or {}).get("all"),
                          "match": o["all"] == (rb.get(str(m)) or {}).get("all")}
            fx[str(m)] = backtest_fixed(rows, m)["all"]
        e["backtest_recon"] = bt
        e["backtest_no_lookahead"] = fx
        cur = mp.current(rows, 20)
        e["current20_ours"] = [(x["start"], x["dist"]) for x in cur["matches"]]
        e["current20_repo"] = [(x["start"], x["dist"]) for x in repo["symbols"][key]["current"]["20"]["matches"]]
        # 組合測試 m=20
        d = [r[0] for r in rows]
        c = [r[1] for r in rows]
        st = rc.momentum_states(d, c, c, c, c)
        recs = records(rows, 20)
        pool = [{"date": r["date"], "ret": r["ret"]} for r in recs]
        e["combo"] = {}
        for use, f in (("up", lambda r: r["pred"] > 0.5), ("down", lambda r: r["pred"] < -0.5)):
            evs = [{"date": r["date"], "ret": r["ret"]} for r in recs if f(r)]
            res = rc.combo_test(evs, pool, st.get, split="2013-01-01", use=use)
            e["combo"][use] = {k: res[k] for k in ("n_events", "n_pool", "combos_tested", "combos_n_ge_min",
                                                   "bh_pass", "passed", "top_n_ge_min")}
        out["symbols"][key] = e
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    for k, e in out["symbols"].items():
        print(k, e["data"], "dist_err", e["distance_max_abs_err"])
        for m, v in e["backtest_recon"].items():
            print("  m", m, "match", v["match"], "ours", v["ours"], "| no-lookahead", e["backtest_no_lookahead"][m])
        print("  cur ours", e["current20_ours"], "\n  cur repo", e["current20_repo"])
        for u, v in e["combo"].items():
            print("  combo", u, {kk: v[kk] for kk in ("n_events", "combos_n_ge_min", "bh_pass")},
                  [p["combo"] for p in v["passed"]], v["top_n_ge_min"][:1])
    return out


def selftest():
    mp.selftest()
    rows = [(f"d{i:05d}", 100 + 10 * math.sin(i / 7) + i * 0.01) for i in range(600)]
    assert check_distance(rows, 50) < 1e-6
    print("review_matrix_profile selftest ok")


if __name__ == "__main__":
    (selftest if sys.argv[1:] == ["selftest"] else run)()
