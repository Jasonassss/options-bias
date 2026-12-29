#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Claude 複核：月線量價背離中空（Muse 2026-12-25，monthly_vol_divergence.py）。

做三件事（只讀原模組函式，不改原模組、不動燈號）：
1. 重跑 backtest 對帳：抓 Yahoo ^TWII 月線＋證交所 FMTQIK 全部月份
   （逐月快取到 cache/review_fmtqik.json，對證交所每次間隔 3 秒），
   用原模組 is_a / is_confirm / collect / outcome 重算 Muse 寫的數字。
2. 門檻／去重敏感度：X=50~90%、新高窗 6/12/24 月、天量窗 3/6/12 月、
   去重 3/6/12 月全格點，列每格事件數與後 12 月均報酬。
3. 組合測試（規則 8）：A 背離事件當「反轉預警（下跌）」與「上漲中繼」
   兩種用途，和月 KD、月 RSI、月 MACD、季線、月黑K突破做單項/兩兩/三項。
用法：python backtests/review_monthly_vol.py [run|selftest]
結果寫 reviews/data/review_monthly_vol.json。
"""
import json
import statistics as stt
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import monthly_vol_divergence as mv  # noqa: E402
import review_combo as rc  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "cache" / "review_fmtqik.json"
OUT = ROOT / "reviews" / "data" / "review_monthly_vol.json"


_MEM = None


def cached_twse_month(ym, _orig=mv.fetch_twse_month):
    global _MEM
    if _MEM is None:
        _MEM = json.loads(CACHE.read_text(encoding="utf-8")) if CACHE.exists() else {}
    cur = time.strftime("%Y-%m")
    if ym in _MEM and ym < cur:
        return [tuple(x) for x in _MEM[ym]]
    for k in range(4):
        try:
            rows = _orig(ym)
            time.sleep(3)
            if ym < cur and rows:
                _MEM[ym] = rows
                CACHE.parent.mkdir(parents=True, exist_ok=True)
                CACHE.write_text(json.dumps(_MEM, separators=(",", ":")), encoding="utf-8")
            return rows
        except Exception as ex:  # noqa: BLE001
            print("  FMTQIK", ym, "retry", k, ex)
            time.sleep(10 * (k + 1))
    return []


mv.fetch_twse_month = cached_twse_month


def macd_month(bars):
    h = rc.macd_hist([b["c"] for b in bars])
    for b, x in zip(bars, h):
        b["macd_h"] = x


def is_a_param(bars, i, x=70, hi_win=12, peak_win=6):
    if i < max(hi_win, peak_win):
        return False
    if bars[i]["h"] <= max(b["h"] for b in bars[i - hi_win:i]):
        return False
    peak = max(b["avgval"] for b in bars[i - peak_win:i])
    return bars[i]["avgval"] <= peak * x / 100


def black_breakout_month(bars, i):
    """月黑K高點突破（口徑A，月收站上前月高，前月黑K）。"""
    if i < 1:
        return False
    p, c = bars[i - 1], bars[i]
    return p["c"] < p["o"] and c["c"] > p["h"]


def run():
    bars = mv.kd_rsi(mv.build_bars())
    macd_month(bars)
    out = {"data": f"{bars[0]['ym']}~{bars[-1]['ym']} 共{len(bars)}月"}
    # 1) 對帳：原模組口徑
    def summ(ev):
        r = {"n": len(ev), "yms": [e["ym"] for e in ev]}
        for k in (3, 6, 12):
            v = [e[k] for e in ev if e.get(k) is not None]
            r[f"ret{k}_mean"] = round(stt.mean(v), 2) if v else None
            r[f"ret{k}_n"] = len(v)
        full = [e for e in ev if e["full12"]]
        r["hit36_n"] = sum(e["hit36"] for e in full)
        r["dd_mean"] = round(stt.mean(e["dd"] for e in full), 2) if full else None
        return r
    a_idx = [i for i in range(12, len(bars)) if mv.is_a(bars, i)]
    out["recon"] = {
        "baseline": summ(mv.collect(bars, lambda i: True, dedup=1)),
        "A70": summ(mv.collect(bars, lambda i: mv.is_a(bars, i))),
        "A60": summ(mv.collect(bars, lambda i: mv.is_a(bars, i, 60))),
        "A80": summ(mv.collect(bars, lambda i: mv.is_a(bars, i, 80))),
        "B_after_A": summ(mv.collect(bars, lambda i: mv.is_confirm(bars, i)
                                     and any(i - 3 <= a <= i for a in a_idx))),
        "confirm_noA": summ(mv.collect(bars, lambda i: mv.is_confirm(bars, i)
                                       and not any(i - 6 <= a <= i for a in a_idx))),
        "A_KD80": summ(mv.collect(bars, lambda i: mv.is_a(bars, i) and bars[i].get("k", 0) >= 80)),
        "A_RSI70": summ(mv.collect(bars, lambda i: mv.is_a(bars, i) and bars[i].get("rsi", 0) >= 70)),
        "muse_claim": "A共4次含2026-09，歷史3次後12月均-2.8%、觸-36% 0次；基準後12月均+9.6%；"
                      "B歷史2次後12月均+3.8%；無A確認18次+7.6%；80%門檻9次後12月均+2.7%",
    }
    # 2) 敏感度格點
    grid = []
    for x in (50, 60, 65, 70, 75, 80, 90):
        for hw in (6, 12, 24):
            for pw in (3, 6, 12):
                for dd in (3, 6, 12):
                    ev = mv.collect(bars, lambda i: is_a_param(bars, i, x, hw, pw), dedup=dd)
                    v12 = [e[12] for e in ev if e.get(12) is not None]
                    grid.append({"x": x, "hi_win": hw, "peak_win": pw, "dedup": dd,
                                 "n": len(ev), "n12": len(v12),
                                 "ret12_mean": round(stt.mean(v12), 2) if v12 else None,
                                 "down12_pct": round(100 * sum(v < 0 for v in v12) / len(v12)) if v12 else None})
    base12 = [e[12] for e in mv.collect(bars, lambda i: True, dedup=1) if e.get(12) is not None]
    out["baseline12_mean"] = round(stt.mean(base12), 2)
    # 同位置對照：只要「月高創前 N 月新高」不看量（量縮條件到底有沒有額外貢獻）
    out["newhigh_only"] = {}
    for hw in (6, 12, 24):
        for dd in (1, 6):
            ev = mv.collect(bars, lambda i, hw=hw: i >= hw and bars[i]["h"] > max(b["h"] for b in bars[i - hw:i]),
                            dedup=dd)
            v12 = [e[12] for e in ev if e.get(12) is not None]
            out["newhigh_only"][f"hi{hw}_dedup{dd}"] = {"n12": len(v12), "ret12_mean": round(stt.mean(v12), 2)}
    out["grid"] = grid
    ok = [g for g in grid if g["n12"] >= 3]
    out["grid_summary"] = {
        "cells": len(grid), "cells_n12_ge3": len(ok),
        "cells_below_baseline": sum(1 for g in ok if g["ret12_mean"] < out["baseline12_mean"]),
        "cells_negative": sum(1 for g in ok if g["ret12_mean"] < 0),
        "cells_below_newhigh12": sum(1 for g in ok if g["ret12_mean"]
                                     < out["newhigh_only"]["hi12_dedup6"]["ret12_mean"]),
        "max_n12": max(g["n12"] for g in grid),
    }
    # 3) 組合測試（月頻：事件=A 背離月，對照=所有月，報酬=後 12 月）
    def st_of(ym):
        i = by_ym.get(ym)
        if i is None or i < 26:
            return None
        b = bars[i]
        if b.get("k") is None or b.get("rsi") is None or b.get("ma60") is None:
            return None
        return {"月KD高檔(K>=80)": b["k"] >= 80, "月KD多(K>D)": b["k"] > b["d"],
                "月RSI>=70": b["rsi"] >= 70, "月MACD柱>0": b["macd_h"] > 0,
                "月收站上季線": b["c"] > b["ma60"],
                "近2月有月黑K突破": black_breakout_month(bars, i) or black_breakout_month(bars, i - 1)}
    by_ym = {b["ym"]: i for i, b in enumerate(bars)}
    def ret_k(i, k):
        return (bars[i + k]["c"] / bars[i]["c"] - 1) * 100 if i + k < len(bars) else None
    combos = {}
    a_dedup, last = [], -99
    for i in range(12, len(bars)):
        if mv.is_a(bars, i) and i - last >= mv.DEDUP:
            a_dedup.append(i); last = i
    for k in (3, 12):
        evs = [{"date": bars[i]["ym"] + "-01", "ret": ret_k(i, k)} for i in a_dedup
               if ret_k(i, k) is not None]
        pool = [{"date": bars[i]["ym"] + "-01", "ret": ret_k(i, k)} for i in range(12, len(bars))
                if ret_k(i, k) is not None]
        sof = lambda d: st_of(d[:7])  # noqa: E731
        for use in ("down", "up"):
            r = rc.combo_test(evs, pool, sof, split="2013-01-01", use=use, min_n=20)
            combos[f"A背離_後{k}月_{use}"] = {kk: r[kk] for kk in
                                              ("n_events", "n_pool", "combos_tested", "combos_n_ge_min",
                                               "bh_pass", "passed", "top")}
    # 寬鬆版（X=80、去重3）讓樣本多一點，看組合是否有方向
    evs = [{"date": bars[i]["ym"] + "-01", "ret": ret_k(i, 12)} for i in range(12, len(bars))
           if is_a_param(bars, i, 80, 12, 6) and ret_k(i, 12) is not None]
    pool = [{"date": bars[i]["ym"] + "-01", "ret": ret_k(i, 12)} for i in range(12, len(bars))
            if ret_k(i, 12) is not None]
    r = rc.combo_test(evs, pool, lambda d: st_of(d[:7]), split="2013-01-01", use="down")
    combos["A背離X80無去重_後12月_down"] = {kk: r[kk] for kk in
                                       ("n_events", "n_pool", "combos_tested", "combos_n_ge_min",
                                        "bh_pass", "passed", "top")}
    out["combos"] = combos
    cur = bars[-1]
    out["current"] = {k: cur.get(k) for k in ("ym", "h", "c", "avgval", "ma60", "k", "d", "rsi")}
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps({k: out[k] for k in ("data", "recon", "baseline12_mean", "grid_summary")},
                     ensure_ascii=False, indent=1))
    for k, v in combos.items():
        print(k, "events", v["n_events"], "n>=20組合", v["combos_n_ge_min"], "BH過", v["bh_pass"],
              "過關", len(v["passed"]))
    return out


def selftest():
    mv.selftest()
    bars = [{"ym": f"2020-{i % 12 + 1:02d}", "o": 100, "h": 100 + i, "l": 90, "c": 100 + i,
             "avgval": 100} for i in range(30)]
    bars[25].update(h=300, avgval=50)
    assert is_a_param(bars, 25, 70, 12, 6) and not is_a_param(bars, 25, 40, 12, 6)
    bars[26].update(o=100, c=90); bars[27].update(c=400)
    assert black_breakout_month(bars, 27)
    rc.selftest()
    print("review_monthly_vol selftest ok")


if __name__ == "__main__":
    (selftest if sys.argv[1:] == ["selftest"] else run)()
