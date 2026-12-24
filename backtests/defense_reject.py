#!/usr/bin/env python3
"""防守位爆量拒絕觀察事件（2026-12-24 加入，觀察層・不進燈號）。

來源：林浩文 @linhou_8814 2026-12-24 上午 Threads 貼文，主張 12/17 外資
選擇權部位在 38,310 做防守，當日台指期到 38,310 附近高檔爆量是預掛
期貨空單成交。留言圖：近月 15 分 K 衝高 38,471、量柱約 4,000
（量 MA5 1,969、MA10 2,722）後拉回 38,248。圖中無 38,310 標線、
無外資/選擇權數字；「外資預掛空單」是作者推論，盤中無法驗證身分，
本站只登錄可驗證的型態：價格進入防守位附近＋15 分爆量＋收回防守位下方。

防守位（自動）：前一交易日盤後 chain.json 中、昨收上方 Call 未平倉
最大的履約價（與未平倉牆卡同口徑，昨收基準固定，價格穿過去不換牆）。
作者錨點事件（38,310）另行登錄並明標來源，不假裝是自動算出來的。

觸發（15 分，日盤）：15 分高點進入防守位 -0.4%～+0.8% 區間、
15 分量 >= 1.8 倍前 5 根 15 分量均、該根收回防守位下方、
上影線 >= 該根振幅 30%。同一天同一防守位只登錄一次。

回測（日線代理，2019–2026，kline_d.json）：防守位改用前 20 日最高價
（歷史 chain 未平倉不在 repo，無法用牆回測長歷史，明標代理）；
當日高進入防守 -0.6%～+0.6%、量 >= 1.2 倍前 20 日均量、收盤在防守
下方、上影 >= 振幅 30%，5 日去重。結果 n=13，後 5 日跌率 23%、
均 +1.68%，基準（全日）跌 41%、均 +0.39%——偏空解讀不被歷史支持，
比較像買盤吸收；樣本小，只作前向觀察累積，不進燈號、不推播。

第二種位階來源（2026-12-24 追加）：左邊型態頸線。波波流-投機指揮所
2026-12-24 11:48 Facebook 盤中播報「今天是頂38480左邊頸線，沒過就是
繼續往下」：38,480 橫線穿過左邊整理區上半部，當日反彈高 38,471
上影碰線未站上，與林浩文 38,310 防守同帶。頸線是型態主觀畫線，
本站自動代理定義：前 25~5 個交易日最高價（左邊整理/頭部上緣，
已跌離至少 5 日）且在昨收上方 5% 內；與作者畫的頸線不會完全相同，
明標代理與主觀性限制。事件分來源結算：OI 牆來源／頸線來源／
雙來源共振（同日兩位階相距 0.5% 內），各自 1/3/5 日，不混算。

用法：
  python3 backtests/defense_reject.py backtest   # 重跑日線代理回測＋門檻表
  python3 backtests/defense_reject.py live       # 每日結算：偵測＋登錄＋結算
  python3 backtests/defense_reject.py selftest   # 合成資料自測
daily_settle.py 結尾呼叫 live()，寫 docs/data/defense.json。
"""
import json, statistics, sys
from datetime import datetime, timezone, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "docs/data/defense.json"
TZ = timezone(timedelta(hours=8))

# 觸發門檻（凍結，改參數須在 HANDOFF/STRATEGIES 註明並重跑回測）
ZONE_LO, ZONE_HI = 0.996, 1.008   # 15 分高點進入防守位區間
VOL_MULT = 1.8                    # 15 分量 / 前5根15分量均
SHADOW_MIN = 0.30                 # 上影線 / 該根振幅

# 作者錨點首筆事件（明標來源，非自動偵測）
SEED_EVENTS = [{
    "date": "2026-12-24", "defense": 38310, "kind": "oi",
    "source": "作者錨點（林浩文）",
    "high": 38471, "snap": 38248, "vol_ratio": 2.03,
    "note": "林浩文主張12/17外資選擇權部位38,310防守、爆量為預掛空單；"
            "身分推論盤中無法驗證，只結算型態後走勢",
}, {
    "date": "2026-12-24", "defense": 38480, "kind": "neck",
    "source": "作者頸線（波波流）",
    "high": 38471, "snap": 37865, "vol_ratio": None,
    "note": "波波流2026-12-24 11:48盤中播報左邊頸線38,480沒過繼續往下；"
            "高38,471上影碰線未站上，12:03留言現價37,865；"
            "與38,310防守相距0.44%共振。頸線為型態主觀畫線，只結算型態",
}]
RESONANCE_PCT = 0.005   # 雙來源位階相距此比例內算共振


def load_daily(root=ROOT):
    d = json.loads((root / "docs/data/kline_d.json").read_text())
    return d["d"], d["o"], d["h"], d["l"], d["c"], d["v"]


def fwd_stats(D, C, idxs):
    n = len(D)
    out = {}
    for k in (1, 3, 5):
        rs = [(C[i + k] / C[i] - 1) * 100 for i in idxs if i + k < n]
        out[f"d{k}"] = {
            "n": len(rs),
            "down": round(100 * sum(r < 0 for r in rs) / len(rs)) if rs else None,
            "avg": round(statistics.mean(rs), 2) if rs else None,
        }
    return out


def daily_proxy_events(D, O, H, L, C, V, zone=0.006, vm=1.2, shadow=0.3):
    ev, last = [], -99
    for i in range(60, len(D)):
        df = max(H[i - 20:i])
        if not (df * (1 - zone) <= H[i] <= df * (1 + zone)):
            continue
        if V[i] < vm * statistics.mean(V[i - 20:i]):
            continue
        if C[i] >= df:
            continue
        rng = H[i] - L[i]
        if rng <= 0 or (H[i] - max(O[i], C[i])) / rng < shadow:
            continue
        if i - last < 5:
            continue
        ev.append(i)
        last = i
    return ev


def backtest(root=ROOT, quiet=False):
    D, O, H, L, C, V = load_daily(root)
    base = fwd_stats(D, C, list(range(60, len(D) - 5)))
    if not quiet: print(f"基準（全日 {D[60]}~{D[-1]}）：", base)
    rows = []
    for zone in (0.002, 0.004, 0.006):
        for vm in (1.2, 1.5, 2.0):
            for sh in (0.3, 0.4):
                ev = daily_proxy_events(D, O, H, L, C, V, zone, vm, sh)
                st = fwd_stats(D, C, ev)
                rows.append({"zone": zone, "vol": vm, "shadow": sh,
                             "n": len(ev), **st})
                if not quiet: print(f"zone{zone} vol{vm} shadow{sh}: n={len(ev)} {st}")
    # 對照：爆量＋上影、不看防守位
    ev, last = [], -99
    for i in range(60, len(D)):
        if V[i] < 1.5 * statistics.mean(V[i - 20:i]):
            continue
        rng = H[i] - L[i]
        if rng <= 0 or (H[i] - max(O[i], C[i])) / rng < 0.4:
            continue
        if i - last < 5:
            continue
        ev.append(i); last = i
    if not quiet: print(f"對照 爆量1.5+上影0.4 無防守位: n={len(ev)} {fwd_stats(D, C, ev)}")
    chosen = daily_proxy_events(D, O, H, L, C, V)
    neck_grid = []
    for zone in (0.004, 0.006, 0.010):
        for vm in (1.0, 1.2, 1.5):
            for sh in (0.3, 0.4):
                ev = neckline_events(D, O, H, L, C, V, zone, vm, sh)
                st = fwd_stats(D, C, ev)
                neck_grid.append({"zone": zone, "vol": vm, "shadow": sh,
                                  "n": len(ev), **st})
                if not quiet:
                    print(f"頸線 zone{zone} vol{vm} shadow{sh}: n={len(ev)} {st}")
    neck = neckline_events(D, O, H, L, C, V)
    return {"period": f"{D[0]}~{D[-1]}", "baseline": base,
            "neckline": {"zone": 0.006, "vol": 1.2, "shadow": 0.3,
                         "n": len(neck), **fwd_stats(D, C, neck),
                         "events": [D[i] for i in neck], "grid": neck_grid,
                         "note": "頸線=前25~5日高且近5日曾跌離2%（代理，"
                                 "作者頸線為主觀畫線）"},
            "chosen": {"zone": 0.006, "vol": 1.2, "shadow": 0.3,
                       "n": len(chosen), **fwd_stats(D, C, chosen),
                       "events": [D[i] for i in chosen]},
            "grid": rows,
            "note": "日線代理：防守位=前20日最高價（歷史未平倉牆不在repo）；"
                    "偏空解讀不被支持，後5日偏漲，樣本小待前向累積"}


def bars15(root=ROOT):
    """kline_5m.json 日盤（session=0）聚合 15 分，回傳 {date: [bar,...]}。"""
    m = json.loads((root / "docs/data/kline_5m.json").read_text())["bars"]
    agg = {}
    for t, o, h, l, c, v, s in m:
        if s != 0:
            continue
        dt = datetime.fromtimestamp(t * 60, TZ)
        key = (dt.date().isoformat(), dt.hour, dt.minute // 15)
        b = agg.setdefault(key, {"date": key[0],
                                 "time": f"{dt.hour:02d}:{key[2]*15:02d}",
                                 "o": o, "h": h, "l": l, "c": c, "v": 0})
        b["h"] = max(b["h"], h); b["l"] = min(b["l"], l)
        b["c"] = c; b["v"] += v
    days = {}
    for key in sorted(agg):
        days.setdefault(key[0], []).append(agg[key])
    return days


def detect(day_bars, defense, kind="oi", source="自動（Call未平倉牆）"):
    """在單日 15 分 bars 找第一根觸發，回傳事件 dict 或 None。"""
    for j, b in enumerate(day_bars):
        if j < 5:
            continue
        if not (defense * ZONE_LO <= b["h"] <= defense * ZONE_HI):
            continue
        ma5 = statistics.mean(x["v"] for x in day_bars[j - 5:j])
        if ma5 <= 0 or b["v"] < VOL_MULT * ma5:
            continue
        if b["c"] >= defense:
            continue
        rng = b["h"] - b["l"]
        if rng <= 0 or (b["h"] - max(b["o"], b["c"])) / rng < SHADOW_MIN:
            continue
        return {"date": b["date"], "defense": defense, "kind": kind,
                "source": source, "time": b["time"],
                "high": b["h"], "snap": b["c"],
                "vol_ratio": round(b["v"] / ma5, 2),
                "note": "15分爆量收回防守位下方；賣方身分盤中無法驗證"}
    return None


def neckline_level(D, H, C):
    """自動左頸線代理：前25~5日最高價（左邊整理上緣），在昨收上方5%內才算。"""
    if len(D) < 30:
        return None
    seg = H[-25:-5]
    lv = max(seg)
    if not (C[-1] < lv <= C[-1] * 1.05):
        return None
    return {"defense": lv, "formed": D[-25 + seg.index(lv)],
            "base_price": C[-1], "source": "自動代理（前25~5日高）"}


def neckline_events(D, O, H, L, C, V, zone=0.006, vm=1.2, shadow=0.3):
    """日線頸線回測拒絕：頸線=前25~5日高、近5日曾跌離頸線2%以上、
    當日高回測頸線附近爆量收回下方＋上影。5日去重。"""
    ev, last = [], -99
    for i in range(60, len(D)):
        lv = max(H[i - 25:i - 5])
        if min(C[i - 5:i]) > lv * 0.98:
            continue
        if not (lv * (1 - zone) <= H[i] <= lv * (1 + zone)):
            continue
        if V[i] < vm * statistics.mean(V[i - 20:i]) or C[i] >= lv:
            continue
        rng = H[i] - L[i]
        if rng <= 0 or (H[i] - max(O[i], C[i])) / rng < shadow:
            continue
        if i - last < 5:
            continue
        ev.append(i)
        last = i
    return ev


def defense_wall(root=ROOT):
    """昨收上方 Call 未平倉最大的履約價（chain.json 盤後口徑）。"""
    c = json.loads((root / "docs/data/chain.json").read_text())
    px = (c.get("underlying") or {}).get("price")
    rows = [r for r in c.get("rows") or []
            if px and r["k"] > px and (r["c"].get("oi") or 0) > 0]
    if not rows:
        return None
    w = max(rows, key=lambda r: r["c"]["oi"])
    return {"defense": w["k"], "oi": w["c"]["oi"],
            "chain_date": c.get("data_date"), "base_price": px,
            "expiry": c.get("expiry")}


def settle(events, D, C):
    idx = {d: i for i, d in enumerate(D)}
    for e in events:
        i = idx.get(e["date"])
        e["close"] = C[i] if i is not None else None
        for k in (1, 3, 5):
            e[f"ret{k}"] = (round((C[i + k] / C[i] - 1) * 100, 2)
                            if i is not None and i + k < len(D) else None)
        e["status"] = ("已結算5日" if e["ret5"] is not None else
                       "結算中" if e["close"] is not None else "待當日收盤")
    done = [e for e in events if e["ret5"] is not None]

    def bucket(rows):
        st = {"events": len(rows),
              "settled5": len([e for e in rows if e["ret5"] is not None])}
        for k in (1, 3, 5):
            rs = [e[f"ret{k}"] for e in rows if e[f"ret{k}"] is not None]
            st[f"d{k}"] = {"n": len(rs),
                           "down": round(100 * sum(r < 0 for r in rs) / len(rs)) if rs else None,
                           "avg": round(statistics.mean(rs), 2) if rs else None}
        return st
    # 分來源結算不混算：共振事件只進共振桶
    by = {"oi": bucket([e for e in events if e.get("kind", "oi") == "oi"
                        and not e.get("resonance")]),
          "neck": bucket([e for e in events if e.get("kind") == "neck"
                          and not e.get("resonance")]),
          "resonance": bucket([e for e in events if e.get("resonance")])}
    return {**bucket(events), "by_bucket": by}


def live(root=ROOT, out=None):
    out = out or (root / "docs/data/defense.json")
    D, O, H, L, C, V = load_daily(root)
    wall = defense_wall(root)
    # 既有事件（前向累積，不覆寫歷史）＋種子事件
    events = {}
    if out.exists():
        try:
            for e in json.loads(out.read_text()).get("events") or []:
                e.setdefault("kind", "oi")
                events[(e["date"], e["defense"], e["kind"])] = e
        except Exception:
            pass
    for e in SEED_EVENTS:
        events.setdefault((e["date"], e["defense"], e["kind"]), dict(e))
    # 自動偵測：只掃 chain 資料日之後的日盤（牆用昨收基準固定）
    today_status = "尚未觸發"
    if wall:
        days = bars15(root)
        for date in sorted(days):
            if wall["chain_date"] and date <= wall["chain_date"]:
                continue
            hit = detect(days[date], wall["defense"])
            if hit:
                events.setdefault((hit["date"], hit["defense"], "oi"), hit)
                today_status = f"{date} 已觸發（{hit['time']} 高{hit['high']}）"
    neck = neckline_level(D, H, C)
    neck_status = "尚未觸發"
    if neck:
        days = bars15(root)
        for date in sorted(days):
            if date <= D[-1]:
                continue
            hit = detect(days[date], neck["defense"], kind="neck",
                         source="自動頸線代理（前25~5日高）")
            if hit:
                events.setdefault((hit["date"], hit["defense"], "neck"), hit)
                neck_status = f"{date} 已觸發（{hit['time']} 高{hit['high']}）"
    # 雙來源共振：同日 OI 來源與頸線來源位階相距 0.5% 內
    ev_all = list(events.values())
    for e in ev_all:
        e["resonance"] = any(
            o is not e and o["date"] == e["date"]
            and o.get("kind", "oi") != e.get("kind", "oi")
            and abs(o["defense"] / e["defense"] - 1) <= RESONANCE_PCT
            for o in ev_all)
    ev_list = sorted(events.values(), key=lambda e: (e["date"], e["defense"]))
    stats = settle(ev_list, D, C)
    bt = backtest(root, quiet=True)
    data = {
        "updated": D[-1],
        "definition": "價格進入防守位-0.4%~+0.8%、15分量>=1.8倍前5根量均、"
                      "收回防守位下方、上影>=振幅30%（日盤）",
        "defense_source": "OI來源自動=昨收上方Call未平倉最大履約價（chain盤後）；"
                          "頸線來源自動代理=前25~5日最高價（作者頸線為主觀畫線，"
                          "代理不會完全相同）；作者事件明標來源；"
                          "同日兩位階相距0.5%內=雙來源共振，分桶結算不混算",
        "wall": wall,
        "neckline": neck,
        "neck_status": neck_status,
        "today_status": today_status,
        "events": ev_list,
        "forward_stats": stats,
        "backtest": {"period": bt["period"], "baseline": bt["baseline"],
                     "chosen": bt["chosen"], "neckline": bt["neckline"],
                     "note": bt["note"]},
        "note": "觀察層不進燈號、不推播；賣方身分（外資預掛空單）盤中無法驗證，"
                "只結算型態後1/3/5日；每日08:35 daily_settle自動結算",
    }
    out.write_text(json.dumps(data, ensure_ascii=False, indent=1))
    print(f"defense.json: 防守牆={wall} 事件{len(ev_list)}筆 "
          f"前向結算{stats} 今日={today_status}")
    return data


def selftest():
    # 合成 15 分 bars：前5根量100，第6根衝到防守上方爆量收回下方
    bars = [{"date": "2026-01-01", "time": f"09:{i*15:02d}", "o": 100,
             "h": 101, "l": 99, "c": 100, "v": 100} for i in range(5)]
    bars.append({"date": "2026-01-01", "time": "10:15", "o": 102,
                 "h": 105.5, "l": 101, "c": 103, "v": 250})
    hit = detect(bars, 105)
    assert hit and hit["vol_ratio"] == 2.5, hit
    bars[-1]["v"] = 150  # 量不足不觸發
    assert detect(bars, 105) is None
    bars[-1]["v"] = 250; bars[-1]["c"] = 105.5  # 收在防守上方不觸發
    assert detect(bars, 105) is None
    ev = [dict(SEED_EVENTS[0])]
    st = settle(ev, ["2026-12-24", "2026-12-28", "2026-12-29",
                     "2026-12-30", "2026-12-31", "2027-01-04"],
                [38000, 37620, 38000, 38000, 38000, 37240])
    assert ev[0]["ret1"] == -1.0 and ev[0]["ret5"] == -2.0, ev
    assert st["settled5"] == 1 and st["d5"]["down"] == 100
    # 頸線代理與共振分桶
    D30 = [f"d{i:02d}" for i in range(30)]
    H30 = [100.0] * 30; H30[10] = 110.0
    C30 = [100.0] * 30; C30[-1] = 106.0
    nl = neckline_level(D30, H30, C30)
    assert nl and nl["defense"] == 110.0, nl
    ev2 = [dict(SEED_EVENTS[0]), dict(SEED_EVENTS[1])]
    for e in ev2:
        e["resonance"] = abs(ev2[0]["defense"] / ev2[1]["defense"] - 1) <= RESONANCE_PCT
    assert all(e["resonance"] for e in ev2)
    st2 = settle(ev2, ["2026-12-24", "2026-12-28", "2026-12-29",
                       "2026-12-30", "2026-12-31", "2027-01-04"],
                 [38000, 37620, 38000, 38000, 38000, 37240])
    assert st2["by_bucket"]["resonance"]["events"] == 2, st2
    assert st2["by_bucket"]["oi"]["events"] == 0, st2
    print("selftest OK")


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "live"
    if cmd == "backtest":
        backtest()
    elif cmd == "selftest":
        selftest()
    else:
        live()
