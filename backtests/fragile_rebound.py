#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""脆弱反彈觀察（台股・觀察層・不進燈號，2026-12-24 上線）。

背景：12/21 加權量縮大漲 +2.82% 後，12/22 跌 853 點、12/23 跌 1,396 點，
事前只有黃燈警戒、沒有大跌預警。回測（backtests/fragile_backtest_20261224.py，
2019-2026/11，2026-12 不進選參）結論：沒有任何一組通過樣本外驗證到可進燈號；
≥4 分歷史上幾乎沒出現過，只能做觀察卡前向累積，連續 3 個月樣本外優於現有
H1 狀態或 R2 才提案進燈號（HANDOFF D 項雙門檻協議）。

分數 0-5（各 1 分，只用當日收盤前可知資料；外資盤後公布、隔日生效）：
 1 量縮大漲：加權漲 >=1.5% 且上市成交金額 <=0.85 x 前日（證交所 FMTQIK）。
 2 均線下：加權收盤 < 60MA（維加斯隧道下另標註，不另計分）。
 3 正價差相對高：(台指期收盤-加權收盤)/加權 >= 前 250 日（不含今日）85 百分位。
 4 急漲乖離：5 日漲幅 >=4% 且收盤 < 60MA。
 5 外資極端淨空：外資臺股期貨淨部位 <= 前 250 日（不含今日）20 百分位。
分級：>=4 脆弱警戒、3 脆弱偏高、2 留意。另顯示近 5 日窗最高分。
缺口成分（櫃買背離、台VIX、八大行庫、融資）只顯示讀數不計分，累積滿
250 日再回測是否加分。讀不到的成分標缺值、不計分、不編造。

每日結算：重算近 250 日分數與成分，標後 1/3/5 日大跌事件
（單日 <=-2% 或 3 日累計 <=-4%）；前向累積自 2026-12-24 起算
抓到/漏報/假警報（>=3 分 episode 5 日合併，後 5 日無事件＝假警報）。
由 backtests/daily_settle.py 每日呼叫 live()（08:35 排程與 Actions 同跑），
寫 docs/data/fragile.json 供①每日決策觀察卡（docs/js/fragile.js）顯示。

用法：python backtests/fragile_rebound.py live|selftest
     [--root DIR] [--out FILE] [--no-fetch] [--amt-seed FILE]
"""
import csv
import glob
import io
import json
import os
import sys
import urllib.parse
import urllib.request
from datetime import date

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FREEZE = "2026-12-24"  # 前向累積起算日（上線日，之前的分數只當案例對照）


def pctile(seg, q):
    """線性內插百分位（同 numpy 預設）。seg 需已去除 None。"""
    if not seg:
        return None
    s = sorted(seg)
    pos = (len(s) - 1) * q / 100.0
    lo = int(pos)
    hi = min(lo + 1, len(s) - 1)
    return s[lo] + (s[hi] - s[lo]) * (pos - lo)


def roll_threshold(vals, i, win, q, min_n=60):
    seg = [v for v in vals[max(0, i - win):i] if v is not None]
    return pctile(seg, q) if len(seg) >= min_n else None


def load_json(path):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return None


def fetch_fmtqik_month(y, mo):
    """證交所 FMTQIK 單月：回 {日期: {amt, close}}，失敗回 None。"""
    qs = urllib.parse.urlencode(
        {"date": f"{y}{mo:02d}01", "response": "json"})
    req = urllib.request.Request(
        "https://www.twse.com.tw/rwd/zh/afterTrading/FMTQIK?" + qs,
        headers={"User-Agent": "Mozilla/5.0"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            j = json.loads(r.read().decode("utf-8"))
    except Exception as ex:
        print(f"  FMTQIK {y}-{mo:02d} 抓取失敗：{ex}")
        return None
    if j.get("stat") != "OK":
        return {}
    f = j["fields"]
    di, ai = f.index("日期"), f.index("成交金額")
    ci = next(i for i, x in enumerate(f) if "加權" in x)
    out = {}
    for row in j.get("data", []):
        yy, mm, dd = row[di].strip().split("/")
        amt = float(str(row[ai]).replace(",", "") or 0)
        if amt:
            out[f"{int(yy) + 1911}-{int(mm):02d}-{int(dd):02d}"] = {
                "amt": amt,
                "close": float(str(row[ci]).replace(",", "") or 0)}
    return out


def amount_series(root, fetch=True, seed=None, months=16):
    """上市成交金額 {日期: amt}：cache/twse_amt_*.json + market.json turnover
    +（可選）seed 檔 +（可選）向證交所補抓近 months 個月並寫回 cache。"""
    amt = {}
    if seed:
        for d, v in (load_json(seed) or {}).items():
            if isinstance(v, dict) and v.get("amt"):
                amt[d] = float(v["amt"])
    for fn in sorted(glob.glob(os.path.join(root, "cache", "twse_amt_*.json"))):
        for d, v in (load_json(fn) or {}).items():
            if isinstance(v, dict) and v.get("amt"):
                amt[d] = float(v["amt"])
    mkt = load_json(os.path.join(root, "docs/data/market.json")) or {}
    for x in mkt.get("turnover") or []:
        if x.get("amt"):
            amt[x["d"]] = float(x["amt"])
    if fetch:
        today = date.today()
        y, mo = today.year, today.month
        wanted = []
        for _ in range(months):
            wanted.append((y, mo))
            mo -= 1
            if mo == 0:
                y, mo = y - 1, 12
        for y, mo in reversed(wanted):
            fn = os.path.join(root, "cache", f"twse_amt_{y}{mo:02d}.json")
            cur = (y, mo) == (today.year, today.month)
            if os.path.exists(fn) and not cur:
                continue
            got = fetch_fmtqik_month(y, mo)
            if got:
                try:
                    os.makedirs(os.path.dirname(fn), exist_ok=True)
                    with open(fn, "w", encoding="utf-8") as fh:
                        json.dump(got, fh, ensure_ascii=False)
                except Exception:
                    pass
                for d, v in got.items():
                    amt[d] = float(v["amt"])
    return amt


def foreign_net(root):
    """外資臺股期貨未平倉淨口數 {日期: net}（期交所三大法人 cache）。"""
    out = {}
    for fn in sorted(glob.glob(os.path.join(root, "cache", "inst_TXF_*.csv"))):
        try:
            rows = list(csv.reader(io.StringIO(
                open(fn, encoding="utf-8").read())))
        except Exception:
            continue
        if not rows:
            continue
        h = {x.strip(): i for i, x in enumerate(rows[0])}
        if not all(k in h for k in ("日期", "商品名稱", "身份別",
                                    "多方未平倉口數", "空方未平倉口數")):
            continue
        for r in rows[1:]:
            if len(r) < len(h) - 2 or "臺股期貨" not in r[h["商品名稱"]]:
                continue
            if r[h["身份別"]].strip() not in ("外資及陸資", "外資"):
                continue
            try:
                lo = float(r[h["多方未平倉口數"]].replace(",", ""))
                sh = float(r[h["空方未平倉口數"]].replace(",", ""))
            except ValueError:
                continue
            out[r[h["日期"]].strip().replace("/", "-")] = lo - sh
    return out


def build_series(root, fetch=True, seed=None):
    """對齊加權交易日：dates/close/low/amt/tx_close/foreign/tpex_close/twvix。"""
    mk = load_json(os.path.join(root, "docs/data/multik.json")) or {}
    items = mk.get("items") or {}

    def bars(key):
        return {b["d"]: b for b in (items.get(key) or {}).get("bars") or []
                if b.get("c")}

    tw, tp, vx = bars("taiex"), bars("tpex"), bars("twvix")
    kl = load_json(os.path.join(root, "docs/data/kline_d.json")) or {}
    tx = {d: kl["c"][i] for i, d in enumerate(kl.get("d") or [])
          if kl["c"][i]}
    amt = amount_series(root, fetch=fetch, seed=seed)
    fo = foreign_net(root)
    dates = sorted(tw)
    return {
        "dates": dates,
        "close": [tw[d]["c"] for d in dates],
        "low": [tw[d].get("l") for d in dates],
        "amt": [amt.get(d) for d in dates],
        "tx": [tx.get(d) for d in dates],
        "foreign": [fo.get(d) for d in dates],
        "tpex": [tp[d]["c"] if d in tp else None for d in dates],
        "twvix": [vx[d]["c"] if d in vx else None for d in dates],
    }


def score_day(S, i):
    """第 i 日分數與成分讀數。缺值成分 pts=None（不計分）。"""
    dates, close, amt = S["dates"], S["close"], S["amt"]
    n = len(dates)
    ret = close[i] / close[i - 1] - 1 if i >= 1 else None
    ret5 = close[i] / close[i - 5] - 1 if i >= 5 else None
    ma20 = sum(close[i - 19:i + 1]) / 20 if i >= 19 else None
    ma60 = sum(close[i - 59:i + 1]) / 60 if i >= 59 else None
    # 維加斯隧道（EMA144/169）只標註
    tunnel = None
    if i >= 169:
        def ema(p):
            k, v = 2 / (p + 1), close[0]
            for x in close[:i + 1]:
                v = x * k + v * (1 - k)
            return v
        tunnel = [round(ema(144)), round(ema(169))]
    basis = [(S["tx"][j] / close[j] - 1) if S["tx"][j] else None
             for j in range(n)]
    bp = basis[i]
    bp85 = roll_threshold(basis, i, 250, 85)
    fo = S["foreign"][i]
    fo20 = roll_threshold(S["foreign"], i, 250, 20)
    amt_ratio = (amt[i] / amt[i - 1]
                 if i >= 1 and amt[i] and amt[i - 1] else None)
    comp = {
        "vol_up": {"pts": None if (ret is None or amt_ratio is None)
                   else int(ret >= 0.015 and amt_ratio <= 0.85),
                   "ret_pct": None if ret is None else round(ret * 100, 2),
                   "amt_ratio": None if amt_ratio is None
                   else round(amt_ratio, 3),
                   "amt_yi": None if not amt[i] else round(amt[i] / 1e8)},
        "below_ma60": {"pts": None if ma60 is None
                       else int(close[i] < ma60),
                       "close": round(close[i], 2),
                       "ma60": None if ma60 is None else round(ma60),
                       "tunnel": tunnel,
                       "below_tunnel": None if not tunnel
                       else bool(close[i] < min(tunnel))},
        "basis_high": {"pts": None if (bp is None or bp85 is None)
                       else int(bp >= bp85),
                       "basis_pts": None if not S["tx"][i]
                       else round(S["tx"][i] - close[i]),
                       "basis_pct": None if bp is None
                       else round(bp * 100, 3),
                       "p85_pct": None if bp85 is None
                       else round(bp85 * 100, 3)},
        "surge": {"pts": None if (ret5 is None or ma60 is None)
                  else int(ret5 >= 0.04 and close[i] < ma60),
                  "ret5_pct": None if ret5 is None
                  else round(ret5 * 100, 2)},
        "foreign_short": {"pts": None if (fo is None or fo20 is None)
                          else int(fo <= fo20),
                          "net": None if fo is None else int(fo),
                          "p20": None if fo20 is None else int(round(fo20))},
    }
    scored = [c["pts"] for c in comp.values() if c["pts"] is not None]
    return {
        "d": dates[i], "score": sum(scored), "scored_n": len(scored),
        "comp": comp, "close": round(close[i], 2),
        "ma20": None if ma20 is None else round(ma20),
        "prev_low": None if i < 1 or not S["low"][i - 1]
        else round(S["low"][i - 1]),
        "daily_bull": bool(ma20 and ret5 is not None
                           and close[i] > ma20 and ret5 > 0),
    }


def event_after(S, i, horizon):
    """i 之後 horizon 日內是否出現大跌事件（單日<=-2% 或 3日累計<=-4%）。
    前瞻窗未走完回 None。"""
    close, n = S["close"], len(S["dates"])
    for j in range(i + 1, min(i + horizon, n - 1) + 1):
        if close[j] / close[j - 1] - 1 <= -0.02:
            return True
        if j >= 3 and close[j] / close[j - 3] - 1 <= -0.04:
            return True
    return False if i + horizon < n else None


def settle(S, recs):
    """前向累積（>=FREEZE）：>=3 分 episode 抓到/假警報、大跌事件抓到/漏報。
    只計前瞻 5 日窗已走完者；未走完標 pending。"""
    dates = S["dates"]
    idx = {d: i for i, d in enumerate(dates)}
    fwd = [r for r in recs if r["d"] >= FREEZE]
    episodes, last_ep = [], -99
    for r in fwd:
        if r["score"] >= 3 and idx[r["d"]] - last_ep > 5:
            episodes.append(r)
            last_ep = idx[r["d"]]
    hit = false = pending = 0
    for r in episodes:
        ev = event_after(S, idx[r["d"]], 5)
        if ev is None:
            pending += 1
        elif ev:
            hit += 1
        else:
            false += 1
    # 大跌事件日（5 日去重）：事件前 5 日內曾 >=3 分＝抓到，否則漏報
    events, caught, missed, last_ev = 0, 0, 0, -99
    score_by_idx = {idx[r["d"]]: r["score"] for r in recs}
    for j in range(1, len(dates)):
        if dates[j] < FREEZE:
            continue
        is_ev = (S["close"][j] / S["close"][j - 1] - 1 <= -0.02 or
                 (j >= 3 and S["close"][j] / S["close"][j - 3] - 1 <= -0.04))
        if is_ev and j - last_ev > 5:
            last_ev = j
            events += 1
            window = [score_by_idx.get(k, 0) for k in range(j - 5, j)]
            if window and max(window) >= 3:
                caught += 1
            else:
                missed += 1
    return {"since": FREEZE, "episodes_ge3": len(episodes),
            "hit": hit, "false_alarm": false, "pending": pending,
            "events": events, "caught": caught, "missed": missed}


def gap_readings(root, S):
    """缺口成分讀數（只顯示不計分）：櫃買背離、台VIX、八大行庫、融資。"""
    i = len(S["dates"]) - 1
    gap = {}
    if i >= 1 and S["tpex"][i] and S["tpex"][i - 1]:
        tp_ret = S["tpex"][i] / S["tpex"][i - 1] - 1
        tw_ret = S["close"][i] / S["close"][i - 1] - 1
        gap["tpex_div"] = {"d": S["dates"][i],
                           "tpex_pct": round(tp_ret * 100, 2),
                           "taiex_pct": round(tw_ret * 100, 2),
                           "diff_pp": round((tp_ret - tw_ret) * 100, 2)}
    else:
        gap["tpex_div"] = None
    vx = [(S["dates"][j], S["twvix"][j]) for j in range(len(S["dates"]))
          if S["twvix"][j]]
    gap["twvix"] = ({"d": vx[-1][0], "v": vx[-1][1], "n_days": len(vx)}
                    if vx else None)
    m8 = load_json(os.path.join(root, "docs/data/margin8.json")) or {}
    hist = m8.get("history") or {}
    if hist:
        d = max(hist)
        h = hist[d]
        tw = (h.get("margin_twse") or {}).get("balance_yi")
        tp = (h.get("margin_tpex") or {}).get("balance_yi")
        gap["margin8"] = {
            "d": d, "n_days": len(hist),
            "eight_banks_yi": h.get("eight_banks_total_yi"),
            "margin_total_yi": (round(tw + tp, 2)
                                if tw is not None and tp is not None
                                else None),
            "margin_change_yi": h.get("margin_total_change_yi")}
    else:
        gap["margin8"] = None
    return gap


def live(root=ROOT, out=None, fetch=True, seed=None):
    S = build_series(root, fetch=fetch, seed=seed)
    n = len(S["dates"])
    if n < 260:
        print(f"脆弱反彈觀察：加權日K不足（{n} 日），不產出")
        return None
    recs = []
    for i in range(max(260, n - 250), n):
        r = score_day(S, i)
        for h in (1, 3, 5):
            r[f"event{h}"] = event_after(S, i, h)
        recs.append(r)
    cur = recs[-1]
    win5 = max(r["score"] for r in recs[-5:])
    level = ("脆弱警戒" if cur["score"] >= 4 else
             "脆弱偏高" if cur["score"] == 3 else
             "留意" if cur["score"] == 2 else "未觸發")
    result = {
        "updated": cur["d"], "freeze": FREEZE,
        "note": "觀察層・不進燈號；分數0-5，缺值成分不計分；"
                "百分位用前250日不含今日；外資盤後公布隔日生效",
        "current": cur, "win5_max": win5, "level": level,
        "gap": gap_readings(root, S),
        "forward": settle(S, recs),
        "history": [{"d": r["d"], "score": r["score"],
                     "scored_n": r["scored_n"],
                     "event1": r["event1"], "event3": r["event3"],
                     "event5": r["event5"]} for r in recs[-30:]],
        "backtest_ref": {
            "window": "2019-2026/11（2026-12不進選參）",
            "ge3_5dwin": "樣本外抓到22-41%、假警報約67%、亮燈5-18%",
            "ge4": "歷史幾乎未出現（同日>=4訓練段0次），12/21滿分5/5為案例",
            "verdict": "未通過樣本外驗證，不進燈號；前向累積連續3個月"
                       "優於現有H1狀態或R2才提案"},
    }
    out = out or os.path.join(root, "docs/data/fragile.json")
    with open(out, "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, separators=(",", ":"))
    print(f"脆弱反彈觀察 {cur['d']}：{cur['score']}/{cur['scored_n']} 分"
          f"（{level}），近5日窗最高 {win5} 分；"
          f"前向 episode {result['forward']['episodes_ge3']}、"
          f"抓到 {result['forward']['hit']}、假警報 "
          f"{result['forward']['false_alarm']}、漏報 "
          f"{result['forward']['missed']}")
    return result


def selftest():
    assert pctile([1, 2, 3, 4], 50) == 2.5
    assert pctile(list(range(101)), 85) == 85
    # 合成：前 300 日平盤，301 日量縮大漲且在 60MA 下等成分逐一驗
    n = 320
    close = [100.0] * 300 + [90.0] * 19 + [92.0]  # 最後一日 +2.22%
    S = {"dates": [f"d{i:03d}" for i in range(n)], "close": close,
         "low": [c - 1 for c in close],
         "amt": [100.0] * (n - 1) + [70.0],
         "tx": [c * 1.001 for c in close[:-1]] + [92 * 1.01],
         "foreign": [-10000.0] * (n - 1) + [-90000.0],
         "tpex": [None] * n, "twvix": [None] * n}
    r = score_day(S, n - 1)
    assert r["comp"]["vol_up"]["pts"] == 1, r["comp"]["vol_up"]
    assert r["comp"]["below_ma60"]["pts"] == 1
    assert r["comp"]["basis_high"]["pts"] == 1
    assert r["comp"]["foreign_short"]["pts"] == 1
    assert r["comp"]["surge"]["pts"] == 0  # 5日漲幅未達4%
    assert r["score"] == 4 and r["scored_n"] == 5
    # 事件：訊號後第 2 日單日 -3%
    close2 = close + [92.0, 89.24, 89.24, 89.24, 89.24, 89.24]
    S2 = dict(S, dates=[f"d{i:03d}" for i in range(len(close2))],
              close=close2, low=[c - 1 for c in close2],
              amt=[100.0] * len(close2), tx=[c for c in close2],
              foreign=[0.0] * len(close2),
              tpex=[None] * len(close2), twvix=[None] * len(close2))
    assert event_after(S2, n - 1, 1) is False
    assert event_after(S2, n - 1, 3) is True
    assert event_after(S2, len(close2) - 1, 5) is None
    print("selftest ok")


if __name__ == "__main__":
    args = sys.argv[1:]
    cmd = args[0] if args and not args[0].startswith("-") else "live"

    def opt(name):
        return args[args.index(name) + 1] if name in args else None

    if cmd == "selftest":
        selftest()
    else:
        live(root=opt("--root") or ROOT, out=opt("--out"),
             fetch="--no-fetch" not in args, seed=opt("--amt-seed"))
