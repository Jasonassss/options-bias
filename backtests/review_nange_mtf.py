#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Claude 複核：南哥多週期裸K結構代理（Muse 2026-12-27，nange_mtf_structure.py）。

只 import 原模組，不寫 docs/data/nange_mtf.json、不動燈號。
1. selftest；把 kline_5m 截到凍結時點（2026-12-24 13:40），重跑 12 個變體，
   與 nange_mtf.json backtest_frozen 逐變體、主口徑 8 筆逐筆對帳。
2. 4H 日盤尾段短K：原口徑 08:45 起每 48 根一根 4H，日盤第二根 4H 只有 12:45–13:45
   一小時（partial）。另跑「4H＝整個日盤一根」「丟掉 partial 4H」兩版看 8 筆變不變。
3. 換月跳空：kline_5m 每日取量最大月合約，找出日盤開盤相對前一根跳空最大的日子
   （換約日），列出持倉跨過換約日的交易。
4. 作者兩案例（11/10 多 42,353 停 41,788、11/23 空 36,093 停 36,858）：列同日
   無濾網型態與 4H/1H 趨勢狀態，量化時點與價位差距。
5. 組合測試（規則 8）：無趨勢濾網 21 筆型態交易 × 前一日日線動能（季線/均線排列/
   KD/MACD/RSI，轉成「與交易方向同向」）＋外資台指期未平倉方向，單項/兩兩/三項，
   比較組合內 vs 組合外平均 R；n≥20 才可能過關。
用法：python backtests/review_nange_mtf.py [run|selftest]
結果寫 reviews/data/review_nange_mtf.json。
"""
import itertools
import json
import statistics as stt
import sys
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import nange_mtf_structure as nm  # noqa: E402
import review_combo as rc  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "reviews" / "data" / "review_nange_mtf.json"
FROZEN_END = "2026-12-24 13:40"


def resample_day_whole(bars, minutes, source, session_start_min):
    """4H 改成整個日盤一根（08:45–13:45）；1H 不變。"""
    if minutes != 240 or source != "day":
        return _orig_resample(bars, minutes, source, session_start_min)
    return _orig_resample(bars, 300, source, session_start_min)


def resample_drop_partial(bars, minutes, source, session_start_min):
    out = _orig_resample(bars, minutes, source, session_start_min)
    return [g for g in out if not g["partial"]] if minutes == 240 else out


_orig_resample = nm.resample


def with_resample(fn, bars):
    nm.resample = fn
    try:
        return nm.variants(bars)
    finally:
        nm.resample = _orig_resample


def key_trades(ts):
    return [(t["entry_time"], t["direction"], t["entry"], t["exit_reason"], t["r"]) for t in ts]


def roll_days(bars, top=4):
    """日盤第一根開盤 vs 前一根（夜盤最後一根）收盤的跳空，取最大幾天。"""
    gaps = []
    for i in range(1, len(bars)):
        b, p = bars[i], bars[i - 1]
        if not b["night"] and b["dt"].hour == 8 and b["dt"].minute == 45:
            gaps.append((abs(b["o"] - p["c"]), b["date"], round(b["o"] - p["c"])))
    return sorted(gaps, reverse=True)[:top]


def daily_states():
    kl = json.loads((ROOT / "docs/data/kline_d.json").read_text(encoding="utf-8"))
    st = rc.momentum_states(kl["d"], kl["o"], kl["h"], kl["l"], kl["c"])
    return kl["d"], st


def foreign_oi_dir():
    """外資台指期未平倉淨口數較前一日增減（cache/inst_TXF_*.csv），{date: +1/-1}。"""
    import glob
    net = {}
    for fn in sorted(glob.glob(str(ROOT / "cache" / "inst_TXF_*.csv"))):
        for line in open(fn, encoding="utf-8").read().splitlines()[1:]:
            r = line.split(",")
            if len(r) > 13 and "外資" in r[2]:
                try:
                    net[r[0].replace("/", "-")] = float(r[13])
                except ValueError:
                    pass
    ds = sorted(net)
    return {d: (1 if net[d] > net[p] else -1) for p, d in zip(ds, ds[1:])}


def combo_on_trades(trades):
    days, st = daily_states()
    foi = foreign_oi_dir()
    rows = []
    for t in trades:
        if t["r"] is None:
            continue
        d = t["entry_time"][:10]
        prev = [x for x in days if x < d]
        if not prev or prev[-1] not in st:
            continue
        p = prev[-1]
        s = st[p]
        up = t["direction"] == 1
        feat = {k + "_同向": (v if up else not v) for k, v in s.items()}
        if p in foi:
            feat["外資期貨OI增減_同向"] = (foi[p] > 0) == up
        rows.append((feat, t["r"]))
    if not rows:
        return {"n": 0}
    names = sorted(set.intersection(*[set(f) for f, _ in rows]))
    res = []
    for k in (1, 2, 3):
        for cs in itertools.combinations(names, k):
            for vals in itertools.product((True, False), repeat=k):
                inn = [r for f, r in rows if all(f[c] == v for c, v in zip(cs, vals))]
                out = [r for f, r in rows if not all(f[c] == v for c, v in zip(cs, vals))]
                if len(inn) < 2 or not out:
                    continue
                res.append({"combo": " + ".join(c + ("" if v else "(不成立)") for c, v in zip(cs, vals)),
                            "n": len(inn), "mean_r": round(stt.mean(inn), 3),
                            "rest_mean_r": round(stt.mean(out), 3)})
    res.sort(key=lambda x: -(x["mean_r"] - x["rest_mean_r"]))
    return {"trades": len(rows), "features": names, "combos": len(res),
            "max_n": max(x["n"] for x in res) if res else 0,
            "n_ge_20": sum(1 for x in res if x["n"] >= 20), "top": res[:8], "bottom": res[-5:]}


def near_cases(bars):
    out = {}
    v = nm.run(bars, trend_filter=False)
    tf = v["s4"], v["s1"]
    for date, d, entry, stop in (("2026-11-10", 1, 42353, 41788), ("2026-11-23", -1, 36093, 36858)):
        same = [t for t in v["trades"] if t["entry_time"][:10] == date]
        # 無濾網、不受持倉跳過影響的所有型態（直接看 setups）
        sess = [b for b in bars if not b["night"]]
        sets = [s for s in nm.find_setups_swing(sess, nm.P) if s["date"] == date]
        day_bars = [b for b in sess if b["date"] == date]
        noon = [b for b in day_bars if b["dt"].hour == 11]
        t_mid = (noon or day_bars or [bars[-1]])[0]["t"]
        out[date] = {
            "author": {"dir": d, "entry": entry, "stop": stop},
            "day_range": [min(b["l"] for b in day_bars), max(b["h"] for b in day_bars)] if day_bars else None,
            "author_entry_in_day_range": bool(day_bars) and min(b["l"] for b in day_bars) <= entry <= max(
                b["h"] for b in day_bars),
            "setups_same_day": [{"dir": s["direction"], "retest": sess[s["retest_i"]]["dt"].strftime("%H:%M"),
                                 "sweep_extreme": round(s["sweep_extreme"]), "bos": round(s["bos_level"])}
                                for s in sets],
            "nofilter_trades_same_day": key_trades(same),
            "trend4_1H_at_11": [nm.trend_at(tf[0], t_mid)[0], nm.trend_at(tf[1], t_mid)[0]],
        }
    return out


def run():
    nm.selftest()
    full = nm.load_txf()
    bars = [b for b in full if b["dt"].strftime("%Y-%m-%d %H:%M") <= FROZEN_END]
    frozen = json.loads((ROOT / "docs/data/nange_mtf.json").read_text(encoding="utf-8"))["backtest_frozen"]
    vs = nm.variants(bars)
    recon = {}
    for k, v in vs.items():
        f = frozen["variants"].get(k, {})
        recon[k] = {"ours": [v["setups"], v["skipped_trend"], v["stats"].get("n"), v["stats"].get("total_r")],
                    "frozen": [f.get("setups"), f.get("skipped_trend"), (f.get("stats") or {}).get("n"),
                               (f.get("stats") or {}).get("total_r")]}
        recon[k]["match"] = recon[k]["ours"] == recon[k]["frozen"]
    prim = vs["primary_BOS趨勢_日盤趨勢"]["trades"]
    trades_match = key_trades(prim) == key_trades(frozen["primary_trades"])
    out = {"data": f"{bars[0]['dt']:%Y-%m-%d %H:%M}~{bars[-1]['dt']:%Y-%m-%d %H:%M} {len(bars)}根",
           "recon": recon, "all_variants_match": all(x["match"] for x in recon.values()),
           "primary_trades_match": trades_match,
           "primary_trades": key_trades(prim)}
    # 4H 尾段
    for nmn, fn in (("4H整日盤一根", resample_day_whole), ("4H丟partial", resample_drop_partial)):
        v2 = with_resample(fn, bars)
        p2 = v2["primary_BOS趨勢_日盤趨勢"]
        out[nmn] = {"stats": p2["stats"], "skipped_trend": p2["skipped_trend"],
                    "trades": key_trades(p2["trades"]),
                    "same_as_primary": key_trades(p2["trades"]) == key_trades(prim)}
    # partial 4H 讓趨勢翻向的次數
    tf4 = nm.resample(bars, 240, "day", 8 * 60 + 45)
    s4 = nm.trend_series(tf4, "bos", 240)
    flips = [(tf4[i]["dt"].strftime("%m-%d %H:%M"), s4[i][1]) for i in range(1, len(s4))
             if s4[i][1] != s4[i - 1][1]]
    out["4H_flips"] = {"total": len(flips),
                       "on_partial": sum(1 for i in range(1, len(s4))
                                         if s4[i][1] != s4[i - 1][1] and tf4[i]["partial"])}
    # 換月跳空
    rd = roll_days(bars)
    out["roll_gaps_top"] = rd
    rset = {d for _, d, _ in rd[:2]}
    out["trades_across_roll"] = [t[0] for t, tt in zip(key_trades(prim), prim)
                                 if any(tt["entry_time"][:10] < d <= (tt.get("exit_time") or "9")[:10]
                                        for d in rset)]
    out["author_cases"] = near_cases(bars)
    nofilter = vs["無趨勢濾網_只看5分型態"]["trades"]
    out["combo_nofilter"] = combo_on_trades(nofilter)
    out["combo_primary"] = combo_on_trades(prim)
    # 最新資料（含 12/28）重跑主口徑，看是否出現前向訊號
    lv = nm.run(full)
    out["latest"] = {"through": f"{full[-1]['dt']:%Y-%m-%d %H:%M}", "stats": nm.stats(lv["trades"]),
                     "after_1224": key_trades([t for t in lv["trades"] if t["entry_time"] > FROZEN_END])}
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1, default=str), encoding="utf-8")
    print(json.dumps(out, ensure_ascii=False, indent=1, default=str)[:9000])
    return out


def selftest():
    nm.selftest()
    b = [nm.bar(int(datetime(2026, 1, 5, 8, 45, tzinfo=nm.TW).timestamp() // 60) + 5 * i, 100, 101, 99, 100) for i in range(60)]
    whole = resample_day_whole(b, 240, "day", 8 * 60 + 45)
    assert len(whole) == 1
    assert len(nm.resample(b, 240, "day", 8 * 60 + 45)) == 2
    assert len(resample_drop_partial(b, 240, "day", 8 * 60 + 45)) == 1
    print("review_nange_mtf selftest ok")


if __name__ == "__main__":
    (selftest if sys.argv[1:] == ["selftest"] else run)()
