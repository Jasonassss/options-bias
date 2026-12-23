#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""脆弱反彈預警回測（2026-12-24，觀察卡上線依據；不進燈號）。

結論：沒有任何一組通過樣本外驗證到可進燈號。>=4 分歷史上幾乎沒出現過
（同日 >=4 訓練段 0 次、樣本外 2025-26 僅 2-3 次），12/21 滿分 5/5
抓到大跌不能證明有效，只能做觀察卡前向累積（docs/js/fragile.js +
backtests/fragile_rebound.py 每日結算）。能用版（>=2 分）抓到率與假警報
都沒有比現有單邊預警 H1 狀態/R2 好。量縮大漲、急漲乖離單獨預警不行；
正價差/外資絕對門檻跨期不行（regime shift），改近 250 日百分位。

紀律：2026-12 整月不進選參、也不進樣本外統計，只當案例；價格核心
2019-2022 訓練挑門檻 -> 2023-2026/11 樣本外；含外資版 2024/6-年底
訓練（僅 5 次事件）-> 2025-2026/11 樣本外。事件＝單日 <=-2% 或
3 日累計 <=-4%（5 日去重）；預警窗事件前 1/3/5 日；假警報＝亮燈
episode（5 日合併）後 5 日無事件。對照 H1/R2 用 Yahoo 日收盤重建
（gamma/SKEW/PCR 無法重建，近似）。缺口（櫃買背離、台VIX、八大行庫、
融資）無長歷史，不編造、前向累積。

資料：證交所 FMTQIK、期交所外資未平倉、Yahoo QQQ/SOXX/^VIX，
快取 cache/fragile_bt/（首次執行自動抓）；台指期收盤用 docs/data/kline_d.json。
用法：python backtests/fragile_backtest_20261224.py [windowed]
需 numpy + requests（回測環境；每日結算 fragile_rebound.py 只用標準庫）。
"""
import csv, io, itertools, json, os, sys, time
import numpy as np
import requests

import csv, io, json, os, time
import requests

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "cache", "fragile_bt")
os.makedirs(DATA, exist_ok=True)
UA = {"User-Agent": "Mozilla/5.0"}


def cached(name, fn):
    p = os.path.join(DATA, name)
    if os.path.exists(p):
        return json.load(open(p, encoding="utf-8"))
    out = fn()
    json.dump(out, open(p, "w", encoding="utf-8"), ensure_ascii=False)
    return out


def twse():
    rows = {}
    for y in range(2019, 2027):
        for m in range(1, 13):
            if (y, m) > (2026, 12):
                continue
            d = {}
            for attempt in range(5):
                r = requests.get("https://www.twse.com.tw/rwd/zh/afterTrading/FMTQIK",
                                 params={"date": f"{y}{m:02d}01", "response": "json"},
                                 headers=UA, timeout=30)
                try:
                    d = r.json()
                    break
                except Exception:
                    print("twse retry", y, m, r.status_code, r.text[:60])
                    time.sleep(10 * (attempt + 1))
            for row in d.get("data", []):
                # 日期(民國), 成交股數, 成交金額, 成交筆數, 加權指數, 漲跌點數
                yy, mm, dd = row[0].split("/")
                date = f"{int(yy)+1911}-{mm}-{dd}"
                rows[date] = {"amt": float(row[2].replace(",", "")),
                              "close": float(row[4].replace(",", ""))}
            time.sleep(1.2)
    return rows


def foreign():
    rows = {}
    for y in range(2024, 2027):
        for m in range(1, 13):
            if (y, m) > (2026, 12):
                continue
            import calendar
            last = calendar.monthrange(y, m)[1]
            r = requests.post("https://www.taifex.com.tw/cht/3/futContractsDateDown",
                              data={"queryStartDate": f"{y}/{m:02d}/01",
                                    "queryEndDate": f"{y}/{m:02d}/{last}",
                                    "commodityId": "TXF"}, headers=UA, timeout=30)
            t = r.content.decode("big5", errors="ignore")
            rd = list(csv.reader(io.StringIO(t)))
            if len(rd) < 2 or "身份別" not in rd[0]:
                print("foreign miss", y, m)
                continue
            H = {h.strip(): i for i, h in enumerate(rd[0])}
            cnet = next(i for h, i in H.items() if "未平倉" in h and "口數" in h and "淨額" in h)
            for row in rd[1:]:
                if len(row) <= cnet or "臺股期貨" not in row[H["商品名稱"]]:
                    continue
                if row[H["身份別"]].strip().startswith("外資"):
                    d = row[H["日期"]].strip().replace("/", "-")
                    rows[d] = float(row[cnet].replace(",", ""))
            time.sleep(1.2)
    return rows


def yahoo(sym):
    r = requests.get(f"https://query2.finance.yahoo.com/v8/finance/chart/{sym}",
                     params={"range": "10y", "interval": "1d"}, headers=UA, timeout=30)
    res = r.json()["chart"]["result"][0]
    ts, cl = res["timestamp"], res["indicators"]["quote"][0]["close"]
    import datetime as dt
    out = {}
    for t, c in zip(ts, cl):
        if c is None:
            continue
        d = dt.datetime.fromtimestamp(t, dt.timezone(dt.timedelta(hours=-5))).date().isoformat()
        out[d] = c
    return out





def load():
    tw = json.load(open(f"{DATA}/twse_fmtqik.json"))
    dates = sorted(tw)
    close = np.array([tw[d]["close"] for d in dates])
    amt = np.array([tw[d]["amt"] for d in dates])
    kd = json.load(open(os.path.join(ROOT, "docs/data/kline_d.json")))
    tx = dict(zip(kd["d"], kd["c"]))
    txc = np.array([tx.get(d, np.nan) for d in dates], float)
    fo = json.load(open(f"{DATA}/foreign_net.json"))
    foreign = np.array([fo.get(d, np.nan) for d in dates], float)
    us = {}
    for name in ["qqq", "soxx", "vix_us"]:
        us[name] = json.load(open(f"{DATA}/{name}.json"))
    return dates, close, amt, txc, foreign, us


def ema(x, n):
    a = 2 / (n + 1)
    out = np.full_like(x, np.nan, dtype=float)
    v = x[0]
    for i, xi in enumerate(x):
        v = xi if i == 0 else a * xi + (1 - a) * v
        out[i] = v
    return out


def ma(x, n):
    out = np.full(len(x), np.nan)
    c = np.cumsum(np.insert(x, 0, 0))
    out[n - 1:] = (c[n:] - c[:-n]) / n
    return out


def shift(x, k):
    out = np.full(len(x), np.nan)
    if k > 0:
        out[k:] = x[:-k]
    elif k < 0:
        out[:k] = x[-k:]
    else:
        out[:] = x
    return out


def build(dates, close, amt, txc, foreign, us):
    n = len(dates)
    ret = np.full(n, np.nan); ret[1:] = close[1:] / close[:-1] - 1
    ret3 = np.full(n, np.nan); ret3[3:] = close[3:] / close[:-3] - 1
    ret5 = np.full(n, np.nan); ret5[5:] = close[5:] / close[:-5] - 1
    amt_ma20_prev = shift(ma(amt, 20), 1)          # 不含今日的20日均量
    vol_ratio = amt / amt_ma20_prev
    e144, e169 = ema(close, 144), ema(close, 169)
    tunnel_lo = np.minimum(e144, e169)
    ma20, ma60, ma200 = ma(close, 20), ma(close, 60), ma(close, 200)
    basis = txc - close
    basis_pct = basis / close * 100
    sig = {}
    # A 量縮大漲（門檻變體在搜尋時組）
    sig["ret"] = ret; sig["vol_ratio"] = vol_ratio
    sig["below_tunnel"] = close < tunnel_lo
    sig["below_ma60"] = close < ma60
    sig["below_ma200"] = close < ma200
    sig["below_ma20"] = close < ma20
    sig["ret5"] = ret5
    sig["basis_pct"] = basis_pct
    sig["basis_narrow3"] = basis_pct - shift(basis_pct, 3)   # 3日變化(pp)
    sig["foreign"] = foreign
    # 現有燈號重建（美股日期對齊：美股 d 日收盤 -> 台股下一個交易日生效）
    def us_series(d):
        # 對每個台股日 t，取「嚴格早於 t 的最近美股日」收盤（美股 d 晚間=台股 d+1 清晨）
        ds = sorted(d)
        out = np.full(n, np.nan)
        j = 0
        for i, td in enumerate(dates):
            while j < len(ds) and ds[j] < td:
                j += 1
            if j > 0:
                out[i] = d[ds[j - 1]]
        return out
    qqq, soxx, vix = us_series(us["qqq"]), us_series(us["soxx"]), us_series(us["vix_us"])
    # H1: QQQ 穿越跌破50MA（用美股自身序列算MA再對齊較準，這裡用對齊後序列近似，交易日曆接近）
    q50 = ma(np.nan_to_num(qqq, nan=np.nanmean(qqq)), 50)
    sig["H1"] = (qqq < q50) & (shift(qqq, 1) >= shift(q50, 1))
    s20 = ma(np.nan_to_num(soxx, nan=np.nanmean(soxx)), 20)
    vix_ret = vix / shift(vix, 1) - 1
    sig["R2"] = (soxx < s20) & (s20 < shift(s20, 5)) & (vix_ret >= 0.10)
    sig["qqq_below50"] = qqq < q50
    return ret, ret3, sig


def events(ret, ret3, dates, lo, hi):
    """事件觸發日 index（lo<=date<hi），5日去重。"""
    idx = []
    for i, d in enumerate(dates):
        if not (lo <= d < hi):
            continue
        if (not np.isnan(ret[i]) and ret[i] <= -0.02) or (not np.isnan(ret3[i]) and ret3[i] <= -0.04):
            if idx and i - idx[-1] <= 5:
                continue
            idx.append(i)
    return idx


def evaluate(alert, dates, ev_idx, lo, hi):
    """alert: bool array（t日收盤亮燈）。回傳抓到率(1/3/5日窗)、假警報率、提前量、亮燈頻率。"""
    ev = [i for i in ev_idx if lo <= dates[i] < hi]
    res = {"events": len(ev)}
    for h in (1, 3, 5):
        caught, leads = 0, []
        for i in ev:
            win = [j for j in range(max(0, i - h), i) if alert[j]]
            if win:
                caught += 1
                leads.append(i - win[0])
        res[f"catch{h}"] = caught / len(ev) if ev else np.nan
        res[f"lead{h}"] = float(np.mean(leads)) if leads else np.nan
    # 假警報：亮燈 episode（5日內合併）後5日無事件
    days = [i for i, d in enumerate(dates) if lo <= d < hi and alert[i]]
    eps = []
    for i in days:
        if eps and i - eps[-1][-1] <= 5:
            eps[-1].append(i)
        else:
            eps.append([i])
    evset = set(ev_idx)
    false_eps = sum(1 for ep in eps
                    if not any((j + k) in evset for j in ep for k in range(1, 6)))
    res["episodes"] = len(eps)
    res["false_rate"] = false_eps / len(eps) if eps else np.nan
    seg = sum(1 for d in dates if lo <= d < hi)
    res["alert_freq"] = len(days) / seg if seg else np.nan
    # 無條件基準：任一日後5日內有事件的比例
    base = np.mean([any((i + k) in evset for k in range(1, 6))
                    for i, d in enumerate(dates) if lo <= d < hi])
    res["base5"] = float(base)
    return res


def fmt(r):
    return (f"事件{r['events']} 抓到率1/3/5日={r['catch1']:.0%}/{r['catch3']:.0%}/{r['catch5']:.0%} "
            f"提前量(5日窗)={r['lead5']:.1f}日 假警報={r['false_rate']:.0%}(ep{r['episodes']}) "
            f"亮燈頻率={r['alert_freq']:.1%} 基準5日事件率={r['base5']:.0%}")




def roll_pct(x, win, q):
    out = np.full(len(x), np.nan)
    for i in range(len(x)):
        seg = x[max(0, i - win):i]
        seg = seg[~np.isnan(seg)]
        if len(seg) >= 60:
            out[i] = np.percentile(seg, q)
    return out


def main():
    dates, close, amt, txc, foreign, us = load()
    ret, ret3, S = build(dates, close, amt, txc, foreign, us)
    ev = events(ret, ret3, dates, "2019-01-01", "2026-12-01")
    bp, fo = S["basis_pct"], S["foreign"]
    bp85, bp90 = roll_pct(bp, 250, 85), roll_pct(bp, 250, 90)
    fo10, fo20 = roll_pct(fo, 250, 10), roll_pct(fo, 250, 20)
    amt_prev = amt / shift(amt, 1)
    print(f"事件 {len(ev)} 次（至2026/11，12月不計）")

    def parts(up, vr_prev, ma_kind, bp_q, fo_kind=None, surge=None):
        p = {
            "量縮大漲": (ret >= up) & (amt_prev <= vr_prev),
            "均線下": S["below_tunnel"] if ma_kind == "tunnel" else S["below_ma60"],
            "正價差相對高": bp >= (bp85 if bp_q == 85 else bp90),
        }
        if fo_kind == "p10":
            p["外資極端淨空"] = fo <= fo10
        elif fo_kind == "p20":
            p["外資極端淨空"] = fo <= fo20
        elif fo_kind == "abs40k":
            p["外資極端淨空"] = fo <= -40000
        if surge:
            p["急漲乖離"] = (S["ret5"] >= surge) & p["均線下"]
        return {k: np.nan_to_num(v.astype(float)).astype(bool) for k, v in p.items()}

    def alert_of(p, k):
        return sum(v.astype(int) for v in p.values()) >= k

    print("\n=== 價格核心組合搜尋（訓練2019-2022挑、樣本外2023-2026/11）===")
    res = []
    for up, vr, mk, bq, surge, k in itertools.product(
            [.01, .015, .02], [.75, .85, .95], ["tunnel", "ma60"], [85, 90],
            [None, .04], [2, 3]):
        p = parts(up, vr, mk, bq, surge=surge)
        if k > len(p):
            continue
        a = alert_of(p, k)
        tr = evaluate(a, dates, ev, "2019-06-01", "2023-01-01")
        te = evaluate(a, dates, ev, "2023-01-01", "2026-12-01")
        obj = tr["catch5"] - 0.5 * (tr["false_rate"] if not np.isnan(tr["false_rate"]) else 1)
        res.append((obj, (up, vr, mk, bq, surge, k), tr, te))
    res.sort(key=lambda x: -x[0])
    for obj, p, tr, te in res[:6]:
        print(f"漲>={p[0]:.1%} 量<={p[1]}x前日 {p[2]} 價差p{p[3]} 急漲={p[4]} >={p[5]}分 | 訓練 {fmt(tr)} | 樣本外 {fmt(te)}")

    print("\n=== 含外資組合搜尋（訓練2024/6-2024年底、樣本外2025-2026/11）===")
    print("（外資資料2024起、百分位需250日暖機，訓練段短，結論信心低）")
    res2 = []
    for up, vr, mk, bq, fk, k in itertools.product(
            [.01, .015], [.85, .95], ["tunnel", "ma60"], [85, 90],
            ["p10", "p20", "abs40k"], [3, 4]):
        p = parts(up, vr, mk, bq, fo_kind=fk, surge=.04)
        a = alert_of(p, k)
        tr = evaluate(a, dates, ev, "2024-06-01", "2025-01-01")
        te = evaluate(a, dates, ev, "2025-01-01", "2026-12-01")
        obj = tr["catch5"] - 0.5 * (tr["false_rate"] if not np.isnan(tr["false_rate"]) else 1)
        res2.append((obj, (up, vr, mk, bq, fk, k), tr, te))
    res2.sort(key=lambda x: -x[0])
    for obj, p, tr, te in res2[:6]:
        print(f"漲>={p[0]:.1%} 量<={p[1]}x前日 {p[2]} 價差p{p[3]} 外資={p[4]} >={p[5]}分 | 訓練 {fmt(tr)} | 樣本外 {fmt(te)}")

    # 固定一組「直覺版」逐年看（不挑參數，檢查穩定性）
    print("\n=== 直覺版固定組合逐年（量縮大漲1.5%/0.85x + 60MA下 + 價差p85 + 急漲4%，>=3分）===")
    p = parts(.015, .85, "ma60", 85, surge=.04)
    a = alert_of(p, 3)
    for y in range(2020, 2027):
        hi = "2026-12-01" if y == 2026 else f"{y+1}-01-01"
        print(y, fmt(evaluate(a, dates, ev, f"{y}-01-01", hi)))
    print("含外資直覺版（+外資p20，>=4分）逐年:")
    p2 = parts(.015, .85, "ma60", 85, fo_kind="p20", surge=.04)
    a2 = alert_of(p2, 4)
    for y in (2024, 2025, 2026):
        hi = "2026-12-01" if y == 2026 else f"{y+1}-01-01"
        print(y, fmt(evaluate(a2, dates, ev, f"{y}-01-01", hi)))

    print("\n=== 對照：現有燈號成分重建（樣本外2023-2026/11）===")
    for name, al in [("H1當日(QQQ破50MA)", S["H1"]), ("QQQ在50MA下狀態", S["qqq_below50"]),
                     ("R2", S["R2"]), ("H1狀態或R2", S["qqq_below50"] | S["R2"])]:
        print(name, fmt(evaluate(al, dates, ev, "2023-01-01", "2026-12-01")))

    print("\n=== 衝突降級規則 ===")
    print("日線偏多代理=站上20MA且5日漲>0；脆弱=直覺版分數>=2（黃）/>=3（紅）")
    bullish = (~S["below_ma20"]) & (S["ret5"] > 0)
    score = sum(v.astype(int) for v in p.values())
    evset = set(ev)
    for lo, hi, lab in [("2019-06-01", "2023-01-01", "訓練2019-2022"),
                        ("2023-01-01", "2026-12-01", "樣本外2023-2026/11")]:
        idx = [i for i, d in enumerate(dates) if lo <= d < hi]
        for name, mask in [("偏多且脆弱>=3", bullish & (score >= 3)),
                           ("偏多且脆弱=2", bullish & (score == 2)),
                           ("偏多且脆弱<=1", bullish & (score <= 1)),
                           ("全部偏多", bullish)]:
            sel = [i for i in idx if mask[i]]
            if not sel:
                print(lab, name, "n=0"); continue
            bad3 = np.mean([any((i + k) in evset for k in range(1, 4)) for i in sel])
            fwd5 = [close[i + 5] / close[i] - 1 for i in sel if i + 5 < len(dates)]
            print(f"{lab} {name}: n={len(sel)} 3日內大跌率={bad3:.1%} 後5日均={np.mean(fwd5):+.2%} 上漲率={np.mean(np.array(fwd5)>0):.0%}")

    print("\n=== 案例 2026-12-21（不進統計）===")
    i = dates.index("2026-12-21")
    print(f"漲{ret[i]:+.2%} 量vs前日{amt_prev[i]:.2f}x 量vs20日均{S['vol_ratio'][i]:.2f}x 5日漲{S['ret5'][i]:+.2%} "
          f"隧道下={bool(S['below_tunnel'][i])} 60MA下={bool(S['below_ma60'][i])} 正價差{bp[i]:.2f}%(p85門檻{bp85[i]:.2f}/p90{bp90[i]:.2f}) "
          f"外資{fo[i]:.0f}(p20門檻{fo20[i]:.0f}) H1={bool(S['H1'][i])} R2={bool(S['R2'][i])}")
    print("價格核心直覺版成分", {k: bool(v[i]) for k, v in p.items()}, "分數", int(score[i]), "/4")
    print("含外資直覺版成分", {k: bool(v[i]) for k, v in p2.items()},
          "分數", sum(bool(v[i]) for v in p2.values()), "/5")




# ---- 附錄：5日窗累計版（成分在近5日內出現即計分；脆弱是狀態不是單日事件）----
def windowed():
    dates, close, amt, txc, foreign, us = load()
    ret, ret3, S = build(dates, close, amt, txc, foreign, us)
    ev = events(ret, ret3, dates, "2019-01-01", "2026-12-01")
    bp, fo = S["basis_pct"], S["foreign"]
    bp85, fo20 = roll_pct(bp, 250, 85), roll_pct(fo, 250, 20)
    amt_prev = amt / shift(amt, 1)
    def anywin(a, w):
        a = np.nan_to_num(a.astype(float)); c = np.cumsum(np.insert(a, 0, 0))
        return np.array([c[i+1] - c[max(0, i-w+1)] > 0 for i in range(len(a))])
    base = {"量縮大漲": (ret >= .015) & (amt_prev <= .85), "60MA下": S["below_ma60"],
            "價差p85": bp >= bp85, "急漲4%+60MA下": (S["ret5"] >= .04) & S["below_ma60"],
            "外資p20": fo <= fo20}
    print("\n=== 附錄：窗累計版 ===")
    for w in (3, 5):
        for usefo in (False, True):
            keys = list(base)[:4] + (["外資p20"] if usefo else [])
            sc = sum(anywin(base[k], w).astype(int) for k in keys)
            for k in (2, 3, 4):
                if k > len(keys):
                    continue
                lo_tr, lo_te = ("2024-06-01", "2025-01-01") if usefo else ("2019-06-01", "2023-01-01")
                print(f"窗{w}日 {'含外資' if usefo else '價格'} >={k}分 訓練",
                      fmt(evaluate(sc >= k, dates, ev, lo_tr, lo_te)),
                      "| 樣本外", fmt(evaluate(sc >= k, dates, ev, lo_te, "2026-12-01")))


def ensure_data():
    cached("twse_fmtqik.json", twse)
    cached("foreign_net.json", foreign)
    for sym, name in [("QQQ", "qqq.json"), ("SOXX", "soxx.json"),
                      ("%5EVIX", "vix_us.json")]:
        cached(name, lambda s=sym: yahoo(s))


if __name__ == "__main__":
    ensure_data()
    if len(sys.argv) > 1 and sys.argv[1] == "windowed":
        windowed()
    else:
        main()
