#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Claude 複核：梁邦儀兩年線(480)/三年線(720)（Muse 2026-12-28，liang_long_ma.py）。

只 import 原模組，不寫 docs/data/liang_long_ma.json、不動燈號。
1. 用原模組 analyze() 重算，與 docs/data/liang_long_ma.json 的 summary/episodes 對帳。
2. 檢查：近年事件後續不滿 480 日時「沒觸線」會被當成未觸（把未結算當失敗或成功？）。
3. 同位置對照：所有「收盤距 480 線 >5%」的交易日（不要求剛跌破年線），後 480 日
   觸 480／720 線的比例 → 11/11 是事件特有，還是長期均線本來就常被碰到。
   另列「距 480 線 15–25%（本波 +18.2% 附近）」的對照。
4. 組合測試（規則 8）：跌破年線事件 × 日線動能（季線/均線排列/KD/MACD/RSI，收盤近似
   高低）單項/兩兩/三項，報酬＝後 240 日；反轉預警(down)與中繼(up)兩用途。
用法：python backtests/review_liang_long_ma.py [run|selftest]
Yahoo 日收盤快取 cache/review_twii_daily.json（有就用，確保可重跑同一份資料）。
"""
import json
import statistics as stt
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import liang_long_ma as ll  # noqa: E402
import review_combo as rc  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "cache" / "review_twii_daily.json"
OUT = ROOT / "reviews" / "data" / "review_liang_long_ma.json"


def load_rows(cut=None):
    if CACHE.exists():
        rows = [tuple(x) for x in json.loads(CACHE.read_text(encoding="utf-8"))]
    else:
        rows = ll.fetch()
        CACHE.write_text(json.dumps(rows), encoding="utf-8")
    return [r for r in rows if not cut or r[0] <= cut]


def touch_rates(rows, lo, hi, horizon=480, step=1):
    c = [x for _, x in rows]
    ps = [0.0]
    for x in c:
        ps.append(ps[-1] + x)
    ma = lambda i, n: (ps[i + 1] - ps[i + 1 - n]) / n if i >= n - 1 else None  # noqa: E731
    n = h4 = h7 = 0
    for i in range(720, len(c) - horizon, step):
        d = c[i] / ma(i, 480) - 1
        if not (lo < d * 100 <= hi):
            continue
        n += 1
        if any(c[i + j] <= ma(i + j, 480) for j in range(horizon + 1)):
            h4 += 1
        if any(c[i + j] <= ma(i + j, 720) for j in range(horizon + 1)):
            h7 += 1
    return {"days": n, "hit480_pct": round(100 * h4 / n, 1) if n else None,
            "hit720_pct": round(100 * h7 / n, 1) if n else None}


def run():
    rows = load_rows()
    repo = json.loads((ROOT / "docs/data/liang_long_ma.json").read_text(encoding="utf-8"))
    cut = repo.get("updated") or repo["reading"]["date"]
    rows_c = [r for r in rows if r[0] <= cut]
    ours = ll.analyze(rows_c)
    out = {"data": f"^TWII {rows_c[0][0]}~{rows_c[-1][0]} {len(rows_c)}日（截到 repo 檔 updated={cut}）",
           "recon": {"ours": ours["summary"], "repo": repo["summary"],
                     "match": ours["summary"] == repo["summary"],
                     "episodes_match": [e["date"] for e in ours["episodes"]] == [e["date"] for e in repo["episodes"]],
                     "reading_ours": ours["reading"], "reading_repo": repo["reading"]}}
    n = len(rows_c)
    idx = {d: i for i, (d, _) in enumerate(rows_c)}
    eps = ours["episodes"]
    out["episodes"] = [dict(e, future_days=min(480, n - 1 - idx[e["date"]]),
                            settled=n - 1 - idx[e["date"]] >= 480) for e in eps]
    out["unsettled_counted_in_prior"] = [e["date"] for e in out["episodes"]
                                         if not e["settled"] and e["date"] < "2026-01-01"]
    # 同位置對照
    out["control_touch"] = {
        "dist480_gt5": touch_rates(rows_c, 5, 1e9),
        "dist480_5_15": touch_rates(rows_c, 5, 15),
        "dist480_15_25": touch_rates(rows_c, 15, 25),
        "events_hit480": f"{sum(e['hit480_d'] is not None for e in eps if e['date'] < '2026')}/"
                         f"{sum(1 for e in eps if e['date'] < '2026')}",
        "events_hit720": f"{sum(e['hit720_d'] is not None for e in eps if e['date'] < '2026')}/"
                         f"{sum(1 for e in eps if e['date'] < '2026')}",
    }
    # 組合測試：事件＝跌破年線且距480>5%（不去重，讓樣本多一點；另列去重版 n），報酬＝後240日
    c = [x for _, x in rows_c]
    d = [x for x, _ in rows_c]
    stmap = rc.momentum_states(d, c, c, c, c)
    ma = lambda i, k: sum(c[i - k + 1:i + 1]) / k  # noqa: E731
    H = 240
    evs, pool = [], []
    for i in range(720, n - H):
        r = (c[i + H] / c[i] - 1) * 100
        pool.append({"date": d[i], "ret": r})
        if c[i - 1] >= ma(i - 1, 240) and c[i] < ma(i, 240) and c[i] > ma(i, 480) * 1.05:
            evs.append({"date": d[i], "ret": r})
    out["combo"] = {}
    for use in ("down", "up"):
        res = rc.combo_test(evs, pool, stmap.get, split="2013-01-01", use=use)
        out["combo"][use] = {k: res[k] for k in ("n_events", "n_pool", "combos_tested", "combos_n_ge_min",
                                                 "bh_pass", "passed", "top_n_ge_min")}
    pm = stt.mean(p["ret"] for p in pool)
    out["standalone_240d"] = {"n_crossings": len(evs), "event_mean": round(stt.mean(e["ret"] for e in evs), 2),
                              "pool_mean": round(pm, 2)}
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps({k: v for k, v in out.items() if k not in ("combo",)}, ensure_ascii=False, indent=1)[:6000])
    for u, v in out["combo"].items():
        print(u, {k: v[k] for k in ("n_events", "combos_tested", "combos_n_ge_min", "bh_pass")},
              "passed", [p["combo"] for p in v["passed"]], v["top_n_ge_min"][:2])
    return out


def selftest():
    rows = [(f"d{i:05d}", 100.0 + i) for i in range(1500)]
    r = touch_rates(rows, 5, 1e9)
    assert r["days"] > 0 and r["hit480_pct"] == 0.0  # 一路上漲永遠不碰 480 線
    rows2 = [(f"d{i:05d}", 100.0 + (i if i < 1200 else 2400 - 2 * i + 0.0)) for i in range(1500)]
    assert touch_rates(rows2, 5, 1e9)["hit480_pct"] > 0
    rc.selftest()
    print("review_liang_long_ma selftest ok")


if __name__ == "__main__":
    (selftest if sys.argv[1:] == ["selftest"] else run)()
