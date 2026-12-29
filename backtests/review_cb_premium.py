#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Claude 複核：CB 逐檔溢價率（Muse 2026-12-27，cb_premium.py）。

只讀原模組函式，不寫 docs/data/cb_premium.json、不動 cache 快照、不動燈號。
1. 重跑 selftest。
2. 即時資料重算覆蓋率（發行清單/CB價/轉換價/同日股價/溢價率），與 repo 現檔對帳。
3. 轉換價月檔落後一期的影響：抓公開資訊觀測站 CBTRN 近 13 期，
   逐期統計「下一期轉換價有變動」的檔數與幅度；溢價率誤差
   ＝(1+溢價率)×(新轉換價/舊轉換價−1)，套到目前每檔溢價率估計誤差、
   低溢價(≤5%)事件會不會翻、以及月檔沒有的新上櫃 CB 檔數。
用法：python backtests/review_cb_premium.py [run|selftest]
結果寫 reviews/data/review_cb_premium.json。
"""
import datetime as dt
import json
import statistics as stt
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import cb_premium as cp  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "reviews" / "data" / "review_cb_premium.json"
UA = {"User-Agent": "Mozilla/5.0"}


def fetch_period(y, m):
    import requests
    r = requests.get(f"https://mopsov.twse.com.tw/nas/t120/CBTRN{y}{m:02d}.htm", headers=UA, timeout=60)
    if r.status_code == 200 and len(r.content) > 5000:
        c = cp.parse_mops_conv(r.content)
        return c if len(c) >= 50 else None
    return None


def lag_stats(periods):
    """periods: [(ym, conv dict)] 依時間排序 → 每對相鄰期的變動統計。"""
    out = []
    for (ya, a), (yb, b) in zip(periods, periods[1:]):
        common = set(a) & set(b)
        ch = [(b[k]["conv"] / a[k]["conv"] - 1) * 100 for k in common if a[k]["conv"] != b[k]["conv"]]
        out.append({"from": ya, "to": yb, "common": len(common), "changed": len(ch),
                    "changed_pct": round(100 * len(ch) / len(common), 1) if common else None,
                    "median_abs_chg_pct": round(stt.median(abs(x) for x in ch), 2) if ch else 0,
                    "max_abs_chg_pct": round(max(abs(x) for x in ch), 2) if ch else 0,
                    "down_n": sum(x < 0 for x in ch), "up_n": sum(x > 0 for x in ch),
                    "new_in_next": len(set(b) - set(a))})
    return out


def prem_error(prem, chg_pct):
    """轉換價從舊變新（變動 chg_pct%）時，用舊價算的溢價率要修正多少百分點。"""
    return (1 + prem / 100) * chg_pct


def run():
    out = {"run_at": dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).isoformat(timespec="minutes")}
    cp.selftest()
    out["selftest"] = "ok"
    repo = json.loads((ROOT / "docs/data/cb_premium.json").read_text(encoding="utf-8"))
    out["repo_file"] = {"d": repo["d"], "conv_period": repo["conv_period"], "coverage": repo["coverage"],
                        "median_prem": repo["median_prem"], "low_n": repo["low_n"], "neg_n": repo["neg_n"],
                        "in_money_n": repo["in_money_n"], "hist_days": repo["hist_days"]}
    listed = cp.fetch_listed()
    cb_day, cb = cp.fetch_cb_day()
    period, conv = cp.fetch_conv()
    stocks = cp.fetch_stocks()
    rows, cov = cp.build_rows(listed, cb_day, cb, conv, stocks)
    ranked = [r for r in rows if r["prem"] is not None]
    out["live"] = {"cb_day": cb_day.isoformat(), "conv_period": period, "coverage": cov,
                   "coverage_pct": round(100 * cov["premium"] / cov["listed"], 1),
                   "median_prem": round(stt.median(r["prem"] for r in ranked), 2),
                   "low_n": sum(r["prem"] <= cp.LOW_PREM for r in ranked),
                   "neg_n": sum(r["prem"] < 0 for r in ranked),
                   "stock_dates": sorted({v[0] for v in stocks.values() if v[0]})[-3:]}
    miss = [r for r in rows if r["prem"] is None]
    out["live"]["missing_reasons"] = {
        "no_cb_price": sum(1 for r in miss if r["cb_price"] is None),
        "no_conv": sum(1 for r in miss if r["conv"] is None),
        "no_stock_same_day": sum(1 for r in miss if r["stock"] is None),
        "no_conv_codes": [f"{r['code']}{r['name']}" for r in miss if r["conv"] is None][:30],
    }
    # 轉換價落後：近 13 期
    y, m = int(period[:4]), int(period[5:7])
    periods = []
    for _ in range(13):
        c = conv if f"{y}-{m:02d}" == period else fetch_period(y, m)
        if c:
            periods.append((f"{y}-{m:02d}", c))
        m -= 1
        if m == 0:
            y, m = y - 1, 12
    periods.sort()
    ls = lag_stats(periods)
    out["lag_by_period"] = ls
    out["lag_summary"] = {
        "pairs": len(ls),
        "mean_changed_pct": round(stt.mean(x["changed_pct"] for x in ls), 1),
        "max_changed_pct": max(x["changed_pct"] for x in ls),
        "max_month": max(ls, key=lambda x: x["changed_pct"])["to"],
        "median_of_median_abs_chg": round(stt.median(x["median_abs_chg_pct"] for x in ls), 2),
        "total_down": sum(x["down_n"] for x in ls), "total_up": sum(x["up_n"] for x in ls),
    }
    # 套到目前列：用近 12 期每檔實際的「一期變動」分布估計目前溢價率誤差
    chg = []
    for (ya, a), (yb, b) in zip(periods, periods[1:]):
        chg += [(b[k]["conv"] / a[k]["conv"] - 1) * 100 for k in set(a) & set(b)]
    chg_nz = [x for x in chg if x != 0]
    p_change = len(chg_nz) / len(chg)
    errs = sorted(abs(prem_error(r["prem"], x)) for r in ranked for x in chg_nz)
    low = [r for r in ranked if r["prem"] <= cp.LOW_PREM and r["traded"]]
    flip = 0
    for r in low:
        for x in chg_nz:
            if r["prem"] + prem_error(r["prem"], x) > cp.LOW_PREM:
                flip += 1
    # 反方向：目前 >5% 的有成交檔，若轉換價其實已下修，真值可能 ≤5%（漏登低溢價事件）
    above = [r for r in ranked if r["prem"] > cp.LOW_PREM and r["traded"]]
    miss_hits = sum(1 for r in above for x in chg_nz
                    if r["prem"] + prem_error(r["prem"], x) <= cp.LOW_PREM)
    out["impact_missed_low_prem"] = {
        "traded_above_5pct": len(above),
        "expected_missed_low_prem_now": round(p_change * miss_hits / len(chg_nz), 2),
        "within_5_to_15pct": sum(1 for r in above if r["prem"] <= 15),
    }
    out["impact_now"] = {
        "p_any_bond_changed_next_period": round(100 * p_change, 1),
        "if_changed_abs_err_pts_median": round(errs[len(errs) // 2], 2),
        "if_changed_abs_err_pts_p90": round(errs[int(len(errs) * .9)], 2),
        "expected_bonds_wrong_now": round(p_change * len(ranked), 1),
        "low_prem_traded_now": len(low),
        "low_prem_flip_prob_if_changed_pct": round(100 * flip / (len(low) * len(chg_nz)), 1) if low else None,
        "low_prem_expected_flips": round(p_change * flip / len(chg_nz), 2) if low else None,
        "listed_not_in_month_file": cov["listed"] - cov["conv"],
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps({k: v for k, v in out.items() if k != "lag_by_period"}, ensure_ascii=False, indent=1))
    for x in ls:
        print(x)
    return out


def selftest():
    cp.selftest()
    a = {"1": {"conv": 100.0}, "2": {"conv": 50.0}}
    b = {"1": {"conv": 95.0}, "2": {"conv": 50.0}, "3": {"conv": 10.0}}
    s = lag_stats([("2026-01", a), ("2026-02", b)])[0]
    assert s["changed"] == 1 and s["down_n"] == 1 and s["new_in_next"] == 1
    # 溢價率 10%、轉換價下修 5% → 用舊價高估：真值 = 1.1*0.95-1 = 4.5%，誤差 -5.5 點
    assert abs(prem_error(10, -5) - (-5.5)) < 1e-9
    print("review_cb_premium selftest ok")


if __name__ == "__main__":
    (selftest if sys.argv[1:] == ["selftest"] else run)()
