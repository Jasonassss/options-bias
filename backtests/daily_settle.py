#!/usr/bin/env python3
"""每日結算管線（2026-12-22 修 Claude 問題2）。

txo.sweetlog / txo.vegaslog 只存在開網頁那台瀏覽器的 localStorage，
08:35 排程讀不到。本腳本改由管線用 repo 內 docs/data/kline_d.json
逐日重算 sweet 區間狀態、斐波（上漲/下跌兩方向）與 Buare 無量反彈
（優化版）狀態，寫入
docs/data/verify_log.json，並結算每個狀態後 5/20 日報酬。
只用當日（含）以前資料，swing pivot 需右側 5 根、天然不偷看未來。
冪等：重跑覆寫同一份檔案。08:35 排程與 GitHub Actions 都跑這支。
"""
import json, statistics, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
KL = ROOT / "docs/data/kline_d.json"
OUT = ROOT / "docs/data/verify_log.json"
COST = 0.0010
BACKFILL = 250  # 結算紀錄保留最近 250 個交易日狀態


def zones_of(bars):
    """與 docs/js/sweetzone.js zonesOf 同法。bars: list of dict h/l/c/v。"""
    N = len(bars)
    if N < 60:
        return None
    atr = sum(max(bars[i]["h"] - bars[i]["l"], abs(bars[i]["h"] - bars[i-1]["c"]),
                  abs(bars[i]["l"] - bars[i-1]["c"])) for i in range(N-14, N)) / 14
    pts, span = [], 5
    for i in range(max(span, N-250), N-span):
        if all(bars[j]["h"] <= bars[i]["h"] for j in range(i-span, i+span+1)):
            pts.append((i, bars[i]["h"], bars[i]["v"] or 0))
        elif all(bars[j]["l"] >= bars[i]["l"] for j in range(i-span, i+span+1)):
            pts.append((i, bars[i]["l"], bars[i]["v"] or 0))
    pts.sort(key=lambda x: x[1])
    tol, cls = 0.5*atr, []
    for pt in pts:
        if cls and pt[1] - cls[-1][-1][1] <= tol:
            cls[-1].append(pt)
        else:
            cls.append([pt])
    zones = []
    for cl in cls:
        lo, hi = min(x[1] for x in cl), max(x[1] for x in cl)
        if hi - lo < 0.2*atr:
            lo -= 0.1*atr; hi += 0.1*atr
        zones.append({"lo": lo, "hi": hi, "mid": (lo+hi)/2, "n": len(cl)})
    last = bars[-1]["c"]
    up = min((z for z in zones if z["mid"] > last), key=lambda z: z["mid"], default=None)
    dn = max((z for z in zones if z["mid"] <= last), key=lambda z: z["mid"], default=None)
    state = "區間外整理"
    for i in range(max(1, N-10), N):
        for z in zones:
            if z is dn and bars[i-1]["c"] <= z["hi"] and bars[i]["c"] > z["hi"] and last > z["mid"]:
                retest = any(b["l"] <= z["hi"]*1.003 and b["c"] >= z["mid"] for b in bars[i+1:])
                state = "回測守住・撐壓互換確認" if retest else "突破區間上緣・待回測"
            elif z is up and bars[i-1]["c"] >= z["lo"] and bars[i]["c"] < z["lo"] and last < z["mid"]:
                state = "收破區間下緣・失效警示"
    if state == "區間外整理" and any(z["lo"] <= last <= z["hi"] for z in zones):
        state = "區間內整理"
    zf = lambda z: [round(z["lo"]), round(z["hi"]), round(z["mid"]), z["n"]] if z else None
    return {"state": state, "up": zf(up), "dn": zf(dn)}


def fib_of(d, i):
    """與 vegaspa.js/multik.js 日K同法：上漲/下跌波段都算取幅度大者。i=當日索引。"""
    h, l, c, o, v = d["h"], d["l"], d["c"], d["o"], d["v"]
    hiI = max(range(max(0, i-20), i), key=lambda j: h[j])
    loI = min(range(max(0, hiI-20), hiI+1), key=lambda j: l[j])
    loI2 = min(range(max(0, i-20), i), key=lambda j: l[j])
    hiI2 = max(range(max(0, loI2-20), loI2+1), key=lambda j: h[j])
    up = h[hiI]/l[loI] >= h[hiI2]/l[loI2]
    hiP, loP = (h[hiI], l[loI]) if up else (h[hiI2], l[loI2])
    rg = hiP - loP
    retr = lambda r: hiP - r*rg if up else loP + r*rg
    golden = [r for r in (0.382, 0.5, 0.618)
              if ((l[i] <= retr(r)*1.005 and c[i] >= retr(r)) if up
                  else (h[i] >= retr(r)*0.995 and c[i] <= retr(r)))]
    ma50 = sum(c[i-49:i+1])/50
    vol_up = v[i] > sum(v[i-19:i+1])/20
    red = c[i] > o[i]
    if not up:
        state = "下跌波段・反彈觸及黃金區壓力" if golden else "下跌波段・未觸及"
    elif golden and red and vol_up and c[i] > ma50:
        state = "反彈確認"
    elif golden:
        state = "觸及黃金區・未確認"
    else:
        state = "未觸及黃金區"
    return {"upSeg": up, "seg": [round(loP), round(hiP)], "state": state,
            "golden": golden, "above50": c[i] > ma50}


def buare_of(to, bars, date):
    """與 docs/js/buare.js compute 同法。to: market.json turnover（至 date 為止）；
    bars: multik.json 加權日K（至 date 為止）。資料不足回 None。"""
    to = [x for x in to if x["d"] <= date and x["amt"] > 0 and x["close"] > 0]
    bars = [b for b in bars if b["d"] <= date]
    if len(to) < 25 or len(bars) < 65:
        return None
    last = to[-1]
    avg_amt = sum(x["amt"] for x in to[-21:-1]) / 20
    ratio = last["amt"] / avg_amt
    closes = [x["close"] for x in to[-20:]]
    mid = sum(closes) / 20
    span, n = 5, len(bars)
    neck = None
    for i in range(n - span - 1, max(span, n - 60) - 1, -1):
        if all(bars[j]["h"] <= bars[i]["h"] for j in range(i - span, i + span + 1)):
            neck = bars[i]["h"]
            break
    low60 = min(b["l"] for b in bars[-60:])
    close = last["close"]
    rebound = close >= low60 * 1.03 and (neck is None or close < neck)
    if neck is not None and close > neck:
        state = ("量甜蜜區破頸線・順勢確認△" if 1.0 <= ratio <= 1.2
                 else "爆量破頸線・防假突破✗" if ratio > 1.2
                 else "無量破頸線・待確認")
    elif close < low60:
        state = "跌破失效價・結構失效"
    elif close < mid:
        state = "布林中軌站不回・反彈未修復警戒"
    elif rebound and ratio < 1.0:
        state = "無量反彈・警戒不追多不做空"
    else:
        state = "中性觀察"
    return {"state": state, "ratio": round(ratio, 3),
            "neck": round(neck) if neck else None, "mid": round(mid),
            "low60": round(low60), "amtDate": last["d"]}



def cta_upcont(d):
    """CTA翻多上漲中繼每日結算（2026-12-24加入，觀察層不進燈號）。
    與 docs/js/cta.js 同分數定義，用 kline_d.json 全段重算：
    早期訊號=分數5日升>=3；翻多確認=5日內<=3->>=6。
    事件20日去重，前向結算10日再創20日新高與10/20日報酬。"""
    c, h, dates = d["c"], d["h"], d["d"]
    def ma(n, i):
        return sum(c[i-n+1:i+1]) / n
    def score(i):
        return sum([c[i] > ma(20, i), c[i] > ma(50, i), c[i] > ma(100, i),
                    c[i] > ma(200, i), ma(20, i) > ma(50, i), ma(50, i) > ma(200, i),
                    c[i] > c[i-21], c[i] > c[i-63], c[i] > c[i-126], c[i] > c[i-252]])
    n = len(c)
    scores = [score(i) if i >= 252 else None for i in range(n)]
    def settle(idxs):
        ev, last = [], -999
        for i in idxs:
            if i - last >= 20:
                ev.append(i); last = i
        out = {"events": len(ev), "last": [dates[i] for i in ev[-6:]]}
        for k in (10, 20):
            rs = [(c[i+k]/c[i] - 1) * 100 for i in ev if i + k < n]
            out[f"d{k}"] = {"n": len(rs),
                            "win": round(100*sum(r > 0 for r in rs)/len(rs)) if rs else None,
                            "avg": round(statistics.mean(rs), 2) if rs else None}
        nh = [i for i in ev if i + 10 < n]
        out["newHigh10"] = (round(100*sum(1 for i in nh
                            if max(h[i+1:i+11]) > max(h[i-19:i+1]))/len(nh))
                            if nh else None)
        return out
    flip = [i for i in range(257, n) if scores[i-5] <= 3 and scores[i] >= 6]
    rise = [i for i in range(257, n) if scores[i] - scores[i-5] >= 3]
    i = n - 1
    return {"date": dates[i], "score": scores[i], "score5dAgo": scores[i-5],
            "ma20": round(ma(20, i)), "aboveMa20": c[i] > ma(20, i),
            "flipUpNow": scores[i-5] <= 3 and scores[i] >= 6,
            "rise3Now": scores[i] - scores[i-5] >= 3,
            "flipUp": settle(flip), "rise3": settle(rise),
            "note": "事件20日去重；每日 daily_settle 全期重算（不是凍結後前向），10日再創20日新高與10/20日報酬；台指期日K口徑，⑦的25次是加權2005起；觀察層不進燈號"}


def main():
    d = json.loads(KL.read_text())
    mkt = json.loads((ROOT / "docs/data/market.json").read_text())
    mk = json.loads((ROOT / "docs/data/multik.json").read_text())
    turnover = mkt.get("turnover") or []
    taiex_bars = (mk.get("items") or {}).get("taiex", {}).get("bars") or []
    n = len(d["d"])
    recs = []
    for i in range(max(260, n-BACKFILL), n):
        bars = [{"h": d["h"][j], "l": d["l"][j], "c": d["c"][j], "v": d["v"][j]}
                for j in range(i+1)]
        rec = {"date": d["d"][i], "close": d["c"][i],
               "sweet": zones_of(bars), "fib": fib_of(d, i),
               "buare": buare_of(turnover, taiex_bars, d["d"][i])}
        for k in (5, 20):
            rec[f"ret{k}"] = (round((d["c"][i+k]/d["c"][i] - 1 - COST)*100, 2)
                              if i+k < n else None)
        recs.append(rec)
    # 統計：各狀態後5/20日（去重：同狀態連續日只算首日，避免重疊灌水）
    stats = {}
    for key in ("sweet", "fib", "buare"):
        groups = {}
        prev = None
        for r in recs:
            st = (r[key] or {}).get("state")
            if st is None:
                prev = None
                continue
            if st != prev:
                groups.setdefault(st, []).append(r)
            prev = st
        stats[key] = {}
        for st, rs in groups.items():
            row = {"events": len(rs)}
            for k in (5, 20):
                vals = [r[f"ret{k}"] for r in rs if r[f"ret{k}"] is not None]
                row[f"d{k}"] = {"n": len(vals),
                                "win": round(100*sum(x > 0 for x in vals)/len(vals)) if vals else None,
                                "avg": round(statistics.mean(vals), 2) if vals else None}
            stats[key][st] = row
    out = {"updated": recs[-1]["date"], "source": "backtests/daily_settle.py 重算 docs/data/kline_d.json",
           "note": "localStorage 的 txo.sweetlog/txo.vegaslog/txo.buarelog 排程讀不到，結算以本檔為準；狀態只用當日以前資料",
           "stats": stats, "cta_upcont": cta_upcont(d), "records": recs}
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1))
    print(f"verify_log.json: {len(recs)} 筆，最新 {recs[-1]['date']} "
          f"sweet={recs[-1]['sweet']['state']} fib={recs[-1]['fib']['state']} "
          f"buare={(recs[-1]['buare'] or {}).get('state')}")
    for key in ("sweet", "fib", "buare"):
        for st, row in stats[key].items():
            print(f"  {key} {st}: 事件{row['events']} 5日 n={row['d5']['n']} 勝{row['d5']['win']}% 均{row['d5']['avg']}%"
                  f"｜20日 n={row['d20']['n']} 勝{row['d20']['win']}% 均{row['d20']['avg']}%")


if __name__ == "__main__":
    main()
    # 脆弱反彈觀察每日結算（2026-12-24 加入，觀察層不進燈號）：
    # 重算分數/成分與後1/3/5日大跌事件，寫 docs/data/fragile.json。
    # 失敗不影響上面的 verify_log 結算。
    try:
        import fragile_rebound
        fragile_rebound.live()
    except Exception as ex:  # noqa: BLE001
        print(f"脆弱反彈觀察結算失敗（不影響 verify_log）：{ex}")
    # 皓角護盤背離觀察每日結算（2026-12-24 加入，觀察層不進燈號）：
    # 重算背離讀數與事件後1/5/20日，寫 docs/data/haojiao.json。
    try:
        import haojiao_divergence
        haojiao_divergence.live()
    except Exception as ex:  # noqa: BLE001
        print(f"皓角護盤背離結算失敗（不影響 verify_log）：{ex}")
    # 防守位爆量拒絕觀察每日結算（2026-12-24 加入，觀察層不進燈號）：
    # 偵測15分爆量拒絕、登錄事件、結算後1/3/5日，寫 docs/data/defense.json。
    try:
        import defense_reject
        defense_reject.live()
    except Exception as ex:  # noqa: BLE001
        print(f"防守位爆量拒絕結算失敗（不影響 verify_log）：{ex}")
    # OI增倉簇觀察每日結算（2026-12-24 加入，觀察層不進燈號）：
    # 偵測上下增倉簇、登錄事件、結算後1/3/5日突破，寫 docs/data/oicluster.json。
    try:
        import oi_cluster
        oi_cluster.live()
    except Exception as ex:  # noqa: BLE001
        print(f"OI增倉簇結算失敗（不影響 verify_log）：{ex}")

    # 量價累計成本區 POC 觀察每日結算（2026-12-24 加入，觀察層不進燈號）：
    # 更新台指期/2330/2412 POC 讀數、偵測靠近成本區爆量事件、結算後5/20日，
    # 寫 docs/data/poc.json。
    try:
        import poc_cost
        poc_cost.live()
    except Exception as ex:  # noqa: BLE001
        print(f"POC成本區結算失敗（不影響 verify_log）：{ex}")

    # 週線收斂突破觀察每日結算（2026-12-25 加入，觀察層不進燈號）：
    # 更新加權週線帶寬分位讀數、登錄收斂突破事件、結算後4/8/13週，
    # 寫 docs/data/weekly_squeeze.json。
    try:
        import weekly_squeeze
        weekly_squeeze.live()
    except Exception as ex:  # noqa: BLE001
        print(f"週線收斂突破結算失敗（不影響 verify_log）：{ex}")

    # 月線量價背離中空觀察每日結算（2026-12-25 加入，觀察層不進燈號）：
    # 更新加權月線量價讀數、登錄背離/確認事件、結算後3/6/12月與32k目標，
    # 寫 docs/data/monthly_vol.json。抓取失敗保留舊檔。
    try:
        import monthly_vol_divergence
        monthly_vol_divergence.live()
    except Exception as ex:  # noqa: BLE001
        print(f"月線量價背離結算失敗（不影響 verify_log）：{ex}")

    # 月黑K高點突破觀察每日結算（2026-12-26 加入，觀察層不進燈號）：
    # 更新觸發狀態與目前讀數、結算觸發後2個月，寫 docs/data/monthly_black.json。
    try:
        import monthly_black_breakout
        monthly_black_breakout.live()
    except Exception as ex:  # noqa: BLE001
        print(f"月黑K高點突破結算失敗（不影響 verify_log）：{ex}")

    # CB逐檔溢價率與事件觀察每日結算（觀察層不進燈號）：
    # 更新逐檔溢價率排行、保存每日快照、登錄低溢價/量增事件結算後5/20日，
    # 寫 docs/data/cb_premium.json。抓取失敗保留舊檔。
    try:
        import cb_premium
        cb_premium.live()
    except Exception as ex:  # noqa: BLE001
        print(f"CB逐檔溢價率結算失敗（不影響 verify_log）：{ex}")

    # How賣方損平＋GEX牆核對觀察每日結算（2026-12-27加入，觀察層不進燈號）：
    # 更新痛點/損平/GEX兩口徑讀數、結算12/28五項主張，
    # 寫 docs/data/how_seller_gex.json。主張登錄不覆寫。
    try:
        import how_seller_gex
        how_seller_gex.live()
    except Exception as ex:  # noqa: BLE001
        print(f"How賣方損平GEX結算失敗（不影響 verify_log）：{ex}")

    # 南哥多週期裸K結構觀察每日結算（2026-12-27加入，觀察層不進燈號）：
    # 更新4H/1H趨勢讀數、登錄前向訊號（2026-12-28起、不覆寫）並結算，
    # 寫 docs/data/nange_mtf.json。
    try:
        import nange_mtf_structure
        nange_mtf_structure.live()
    except Exception as ex:  # noqa: BLE001
        print(f"南哥多週期裸K結構結算失敗（不影響 verify_log）：{ex}")

    # 梁邦儀兩年線/三年線長線觀察每日更新（2026-12-28加入，觀察層不進燈號）：
    # 更新480/720日均線讀數與距離，寫 docs/data/liang_long_ma.json。
    try:
        import liang_long_ma
        liang_long_ma.live()
    except Exception as ex:  # noqa: BLE001
        print(f"兩年線三年線更新失敗（不影響 verify_log）：{ex}")

    # 矩陣輪廓相似走勢觀察每日更新（2026-12-28加入，觀察層不進燈號）：
    # 更新加權/台積電目前20/60日最相似歷史段與後5/20/60日分布，
    # 寫 docs/data/matrix_profile.json（回測摘要凍結不覆寫）。
    try:
        import matrix_profile
        matrix_profile.live()
    except Exception as ex:  # noqa: BLE001
        print(f"矩陣輪廓相似走勢更新失敗（不影響 verify_log）：{ex}")
