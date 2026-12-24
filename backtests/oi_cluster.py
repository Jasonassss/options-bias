#!/usr/bin/env python3
"""OI 增倉簇觀察事件（2026-12-24 加入，觀察層・不進燈號）。

來源：cocola945945 2026-12-23 盤後 Threads 週選擇權 OI 整理，主張上方
37,700–38,000 Call 未平倉單日大增形成「鐵板蓋」壓力、下方
37,000–37,300 Put 大增為防守區。12/24 驗證：37,000 守住（低 37,272），
但 37,700–38,000 被突破衝 38,471，壓力判錯。

與未平倉牆的差別：牆看單一履約價的存量（舊部位堆在哪），增倉簇看
約 300 點寬區間內未平倉的單日增倉總和（今天新進場的錢堆在哪）。
關鍵限制：逐履約價 OI 看不到買賣身分，增倉可能是賣方防守，也可能是
買方抄底/避險；作者把增倉全解讀成賣方是跳躍，本站只結算型態：
增倉簇出現後，價格突破簇區間的機率與後續報酬。作者圖卡有瑕疵
（頁腳日期、重複列、合計對不起來），正式數字一律用期交所盤後資料
自算，作者案例只作首筆登錄並明標來源。

定義（凍結，改參數須註明並重跑回測）：
  合約＝最近到期（與未平倉牆同口徑），增倉＝今日 OI − 前一交易日 OI
  （同合約才可比，換合約日跳過）。
  上方簇：昨收上方、寬度 WIDTH_PCT 區間內 Call 增倉總和最大者；
  下方簇：昨收下方同寬區間內 Put 增倉總和最大者。
  增倉比＝簇增倉 / 該合約 Call+Put 總未平倉，達門檻才登錄事件。
結算：事件後 1/3/5 個交易日內收盤突破簇外緣（上方簇收 > 區間上緣、
下方簇收 < 區間下緣）的比率與報酬。

用法：
  python3 backtests/oi_cluster.py fetch    # 抓期交所逐月逐履約價 OI（存 /tmp，不進 repo）
  python3 backtests/oi_cluster.py backtest # 門檻表＋選定參數回測
  python3 backtests/oi_cluster.py live     # 每日偵測登錄＋結算，寫 docs/data/oicluster.json
  python3 backtests/oi_cluster.py selftest
daily_settle.py 結尾呼叫 live()。
"""
import collections, csv, io, json, statistics, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "docs/data/oicluster.json"
FETCH_DIR = "/tmp/txo-cluster"

WIDTH_PCT = 0.008     # 簇寬度（約 300 點 @37,000；用比例跨年代可比）
RATIO_MIN = 0.10      # 簇增倉 / 合約總 OI 門檻（約歷史90百分位，回測選定）
DEDUPE_DAYS = 3       # 同側事件最小間隔（交易日）

SEED_EVENTS = [
    {"date": "2026-12-23", "side": "call", "zone": [37700, 38000],
     "source": "作者案例（cocola945945）", "base_price": 37391,
     "note": "作者主張Call增倉簇為鐵板蓋壓力；12/24盤中突破衝38,471，"
             "壓力判錯（增倉身分看不到，可能是買方/避險非賣方）"},
    {"date": "2026-12-23", "side": "put", "zone": [37000, 37300],
     "source": "作者案例（cocola945945）", "base_price": 37391,
     "note": "作者主張Put增倉簇為防守區；12/24低37,272未跌破37,000，"
             "支撐守住（增倉身分看不到）"},
]


def load_daily(root=ROOT):
    d = json.loads((root / "docs/data/kline_d.json").read_text())
    return d["d"], d["o"], d["h"], d["l"], d["c"], d["v"]


def cluster(book, prev, px, side, width_pct=WIDTH_PCT):
    """book/prev={'C':{k:oi},'P':{k:oi}}。回傳增倉最大的簇或 None。
    side='call' 看 px 上方 Call 增倉；'put' 看 px 下方 Put 增倉。"""
    s = "C" if side == "call" else "P"
    total = sum(book["C"].values()) + sum(book["P"].values())
    if total < 5000:
        return None
    width = px * width_pct
    inc = {}
    for k, oi in book[s].items():
        k = int(k)
        if (side == "call" and k > px) or (side == "put" and k < px):
            inc[k] = oi - prev[s].get(str(k), prev[s].get(k, 0))
    if not inc:
        return None
    best = None
    for k in sorted(inc):
        lo, hi = (k, k + width) if side == "call" else (k - width, k)
        tot = sum(v for kk, v in inc.items() if lo <= kk <= hi)
        if best is None or tot > best["inc"]:
            best = {"zone": [round(lo), round(hi)], "inc": tot,
                    "ratio": round(tot / total, 4), "total_oi": total}
    return best


def outcomes(D, C, i, side, zone):
    """事件日 i 之後 1/3/5 日：收盤突破簇外緣與否、報酬%。"""
    out = {}
    for k in (1, 3, 5):
        seg = C[i + 1:i + 1 + k]
        if len(seg) < k:
            out[f"break{k}"] = None
            out[f"ret{k}"] = None
            continue
        edge = zone[1] if side == "call" else zone[0]
        out[f"break{k}"] = int(any((c > edge) if side == "call" else (c < edge)
                                   for c in seg))
        out[f"ret{k}"] = round((C[i + k] / C[i] - 1) * 100, 2)
    return out


def summarize(rows):
    out = {"n": len(rows)}
    for k in (1, 3, 5):
        b = [r[f"break{k}"] for r in rows if r[f"break{k}"] is not None]
        rs = [r[f"ret{k}"] for r in rows if r[f"ret{k}"] is not None]
        out[f"d{k}"] = {"n": len(b),
                        "break": round(100 * sum(b) / len(b)) if b else None,
                        "avg": round(statistics.mean(rs), 2) if rs else None}
    return out


def backtest(folder=FETCH_DIR, root=ROOT, quiet=False):
    sys.path.insert(0, str(root / "backtests"))
    import oi_wall
    days, exp = oi_wall.load(folder)
    D, O, H, L, C, V = load_daily(root)
    idx = {d: i for i, d in enumerate(D)}
    # 每日最近到期合約的上下簇（增倉需前一交易日同合約）
    daily = []
    for i in range(1, len(D)):
        d, p = D[i], D[i - 1]
        if d not in days or p not in days:
            continue
        live = [c for c in days[d] if exp[c] > d and c in days[p]]
        if not live:
            continue
        code = min(live, key=lambda c: exp[c])
        daily.append((i, d, code, days[d][code], days[p][code], C[i]))
    if not quiet:
        print(f"可用日 {len(daily)}（{daily[0][1]}~{daily[-1][1]}）")
    grid = []
    for wp in (0.006, 0.008, 0.010):
        for side in ("call", "put"):
            cls = [(i, d, cluster(b, pb, px, side, wp))
                   for i, d, code, b, pb, px in daily]
            cls = [(i, d, c) for i, d, c in cls if c]
            # 對照：不設門檻、每日最大簇的突破率（普通區間基準）
            ctrl = summarize([outcomes(D, C, i, side, c["zone"])
                              for i, d, c in cls])
            for thr in (0.08, 0.10, 0.12):
                ev, last = [], -99
                for i, d, c in cls:
                    if c["ratio"] < thr or i - last <= DEDUPE_DAYS:
                        continue
                    ev.append({"date": d, **c, **outcomes(D, C, i, side, c["zone"])})
                    last = i
                st = summarize(ev)
                grid.append({"width_pct": wp, "side": side, "thr": thr,
                             **st, "ctrl_break5": ctrl["d5"]["break"],
                             "ctrl_avg5": ctrl["d5"]["avg"]})
                if not quiet:
                    print(f"寬{wp} {side} 門檻{thr}: n={st['n']} "
                          f"破1/3/5={st['d1']['break']}/{st['d3']['break']}/"
                          f"{st['d5']['break']}% 均5={st['d5']['avg']}% "
                          f"（對照破5={ctrl['d5']['break']}% 均5={ctrl['d5']['avg']}%）")
    chosen = {}
    for side in ("call", "put"):
        cls = [(i, d, cluster(b, pb, px, side, WIDTH_PCT))
               for i, d, code, b, pb, px in daily]
        cls = [(i, d, c) for i, d, c in cls if c]
        ctrl = summarize([outcomes(D, C, i, side, c["zone"]) for i, d, c in cls])
        ev, last = [], -99
        for i, d, c in cls:
            if c["ratio"] < RATIO_MIN or i - last <= DEDUPE_DAYS:
                continue
            ev.append({"date": d, **c, **outcomes(D, C, i, side, c["zone"])})
            last = i
        chosen[side] = {**summarize(ev), "ctrl": ctrl,
                        "events": [e["date"] for e in ev]}
    return {"period": f"{daily[0][1]}~{daily[-1][1]}", "days": len(daily),
            "width_pct": WIDTH_PCT, "ratio_min": RATIO_MIN,
            "chosen": chosen, "grid": grid,
            "note": "最近到期合約、增倉=今日OI-前日OI（同合約）；"
                    "對照=每日最大簇不設門檻；增倉身分（買/賣方）看不到"}


def day_books(date):
    """抓一天期交所盤後逐履約價 OI，回傳 {(到期日,合約): book} 或 None。"""
    sys.path.insert(0, str(ROOT))
    import build_market as bm
    q = date.replace("-", "/")
    t = bm.post("/cht/3/optDataDown", {"down_type": "1", "commodity_id": "TXO",
                "commodity_id2": "", "queryStartDate": q, "queryEndDate": q})
    if not t or "契約" not in t.split("\n", 1)[0]:
        return None
    R = list(csv.reader(io.StringIO(t)))
    H = {h.strip(): i for i, h in enumerate(R[0])}
    ex = next((i for h, i in H.items() if "到期日" in h and "契約" in h), None)
    if ex is None:
        return None
    books = {}
    for r in R[1:]:
        if len(r) < len(H) - 2 or r[1].strip() != "TXO" or \
                r[H["交易時段"]].strip() != "一般":
            continue
        e = r[ex].strip()
        if len(e) != 8 or e <= date.replace("-", ""):
            continue
        b = books.setdefault((e, r[H["到期月份(週別)"]].strip()),
                             {"C": {}, "P": {}})
        try:
            b["C" if "買" in r[4] else "P"][str(int(float(r[3])))] = \
                int(r[H["未沖銷契約數"]])
        except ValueError:
            pass
    books = {k: v for k, v in books.items()
             if sum(v["C"].values()) + sum(v["P"].values()) > 0}
    return books or None


def settle(events, D, C):
    idx = {d: i for i, d in enumerate(D)}
    for e in events:
        i = idx.get(e["date"])
        if i is None:
            e["status"] = "待當日收盤"
            continue
        e.update(outcomes(D, C, i, e["side"], e["zone"]))
        e["close"] = C[i]
        e["status"] = ("已結算5日" if e["ret5"] is not None else "結算中")
    stats = {}
    for side in ("call", "put"):
        rows = [e for e in events if e["side"] == side and "break5" in e]
        stats[side] = summarize(rows)
    return stats


def live(root=ROOT, out=None):
    out = out or (root / "docs/data/oicluster.json")
    D, O, H, L, C, V = load_daily(root)
    events = {}
    prev_data = {}
    if out.exists():
        try:
            prev_data = json.loads(out.read_text())
            for e in prev_data.get("events") or []:
                events[(e["date"], e["side"])] = e
        except Exception:
            pass
    for e in SEED_EVENTS:
        events.setdefault((e["date"], e["side"]), dict(e))
    # 最新兩交易日盤後 OI 算目前簇（抓不到就保留舊讀數並明標）
    current = prev_data.get("current")
    try:
        b1, b0 = day_books(D[-1]), day_books(D[-2])
    except Exception as ex:  # noqa: BLE001
        b1 = b0 = None
        print(f"OI增倉簇抓取失敗（保留舊讀數）：{ex}")
    if b1 and b0:
        common = [k for k in b1 if k in b0]
        if common:
            key = min(common)
            code = key[1]
            cur = {"date": D[-1], "code": code, "base_price": C[-1]}
            for side in ("call", "put"):
                cl = cluster(b1[key], b0[key], C[-1], side)
                cur[side] = cl
                if cl and cl["ratio"] >= RATIO_MIN and \
                        (D[-1], side) not in events:
                    # 同側去重：近 DEDUPE_DAYS 個交易日已有事件就不重登
                    recent = [e for e in events.values() if e["side"] == side
                              and e["date"] in D[-DEDUPE_DAYS - 1:]]
                    if not recent:
                        events[(D[-1], side)] = {
                            "date": D[-1], "side": side, "zone": cl["zone"],
                            "inc": cl["inc"], "ratio": cl["ratio"],
                            "source": f"自動（{code}盤後OI）",
                            "base_price": C[-1],
                            "note": "增倉身分（買/賣方）看不到，只結算突破與否"}
            current = cur
    ev_list = sorted(events.values(), key=lambda e: (e["date"], e["side"]))
    stats = settle(ev_list, D, C)
    bt = prev_data.get("backtest")
    data = {
        "updated": D[-1],
        "definition": f"最近到期合約、昨收上/下方{int(WIDTH_PCT*1000)/10}%寬區間"
                      f"Call/Put單日增倉總和最大者，增倉比>={int(RATIO_MIN*100)}%"
                      "（簇增倉/合約總OI）登錄事件",
        "current": current,
        "events": ev_list,
        "forward_stats": stats,
        "backtest": bt,
        "note": "觀察層不進燈號、不推播；逐履約價OI看不到買賣身分，增倉可能"
                "是賣方防守也可能是買方抄底/避險，只結算後1/3/5日突破與報酬；"
                "每日08:35 daily_settle自動偵測結算",
    }
    out.write_text(json.dumps(data, ensure_ascii=False, indent=1))
    print(f"oicluster.json: 目前={current} 事件{len(ev_list)}筆 前向={stats}")
    return data


def selftest():
    book = {"C": {"105": 3000, "110": 2000, "130": 9000},
            "P": {"95": 2500, "90": 2000, "70": 9000}}
    prev = {"C": {"105": 1000, "110": 500, "130": 9000},
            "P": {"95": 500, "90": 500, "70": 9000}}
    # px=100 寬8%：上方窗[105,113]增倉3500；下方窗[87,95]增倉3500
    c = cluster(book, prev, 100, "call", 0.08)
    assert c["zone"] == [105, 113] and c["inc"] == 3500, c
    p = cluster(book, prev, 100, "put", 0.08)
    assert p["zone"] == [87, 95] and p["inc"] == 3500, p
    assert cluster({"C": {"105": 10}, "P": {}}, prev, 100, "call") is None
    D = [f"d{i}" for i in range(8)]
    C = [100, 101, 114, 102, 103, 104, 105, 106]
    o = outcomes(D, C, 0, "call", [105, 113])
    assert o["break1"] == 0 and o["break3"] == 1 and o["ret5"] == 4.0, o
    ev = [dict(SEED_EVENTS[0])]
    st = settle(ev, ["2026-12-23", "2026-12-24", "2026-12-28",
                     "2026-12-29", "2026-12-30", "2026-12-31"],
                [37391, 38248, 38000, 38000, 38000, 38000])
    assert ev[0]["break1"] == 1 and st["call"]["n"] == 1, ev
    print("selftest OK")


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "live"
    if cmd == "fetch":
        sys.path.insert(0, str(ROOT / "backtests"))
        import oi_wall
        oi_wall.fetch(FETCH_DIR, start=2023)
    elif cmd == "backtest":
        print(json.dumps(backtest(), ensure_ascii=False, indent=1))
    elif cmd == "selftest":
        selftest()
    else:
        live()
