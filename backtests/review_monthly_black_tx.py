#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Claude 複核：月黑K高點突破改用台指期連續合約重跑（Muse 2026-12-26，monthly_black_breakout.py）。

資料：期交所 futDataDown 台指期 TX 每日行情 1998-07-21 起（2019 前月檔 246 個
用 build_market.monthly 下載到 repo 外暫存目錄，2019 起沿用 repo cache/fut_TX_*.csv）。
為方便重跑，整理成 cache/review_tx_cont.json（每日近月／量最大月 OHLC＋夜盤高低），
有此檔就直接用；要從 CSV 重建：run <放 1998-2018 fut_TX_*.csv 的目錄>。
連續合約口徑全部並列、不挑最好看：
  near   ＝每日最近到期月合約（結算日當天仍算舊約，隔天換新約；看盤軟體「台指近」常見口徑）
  maxvol ＝每日成交量最大的月合約（build_market.kline 同口徑）
  near_adj＝near 換約時用前一日新舊約收盤比回溯調整（消除換月價差）
  near_full＝near 但月高低含夜盤（2017-05 起才有夜盤）
事件口徑：A＝次月月收站上前月高；B＝次月內首個日收站上前月高（Muse 主口徑）；
  C＝次月盤中最高價突破前月高、以前月高（跳空則開盤）進場。
結算：觸發月後 k=2 個月月收（Muse 同口徑），另列 k=1。毛報酬未扣成本。
組合測試（規則 8）：B 口徑事件 × 日線動能（季線/均線排列/KD/MACD/RSI）＋前月月KD＋
  前月跌幅大小，單項/兩兩/三項，上漲中繼（up）與突破失敗預警（down）兩用途。
用法：python backtests/review_monthly_black_tx.py [run|selftest] [extra_csv_dir]
"""
import glob
import json
import os
import re
import statistics as stt
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import review_combo as rc  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
CONT = ROOT / "cache" / "review_tx_cont.json"
OUT = ROOT / "reviews" / "data" / "review_monthly_black_tx.json"
AUTHOR = {"n": 39, "up": 27, "win_pct": 69.2, "mean": 2.82, "pts_sum": 23285}


def _num(s):
    s = (s or "").strip().replace(",", "")
    try:
        return float(s)
    except ValueError:
        return None


def build_cont(dirs):
    """讀期交所 TX csv → {date: {contract: {o,h,l,c,v}}, night...} → 連續序列。"""
    day, night = {}, {}
    files = []
    for d in dirs:
        files += glob.glob(os.path.join(d, "fut_TX_*.csv"))
    for fn in sorted(set(files), key=os.path.basename):
        txt = open(fn, encoding="utf-8").read()
        for line in txt.splitlines()[1:]:
            r = line.split(",")
            if len(r) < 18 or r[1].strip() != "TX":
                continue
            m = r[2].strip()
            if not re.fullmatch(r"\d{6}", m):
                continue
            o, h, l, c, v = (_num(r[i]) for i in (3, 4, 5, 6, 9))
            if c is None:
                continue
            d = r[0].strip().replace("/", "-")
            rec = {"o": o or c, "h": h or c, "l": l or c, "c": c, "v": v or 0}
            (night if r[17].strip() == "盤後" else day).setdefault(d, {})[m] = rec
    dates = sorted(day)
    out = []
    prev_near = None
    for d in dates:
        cs = day[d]
        near = min(cs)
        mv = max(cs, key=lambda m: cs[m]["v"])
        row = {"d": d, "near": near, "maxvol": mv,
               "n": [cs[near][k] for k in "ohlc"], "x": [cs[mv][k] for k in "ohlc"]}
        nt = (night.get(d) or {}).get(near)
        if nt:
            row["nh"], row["nl"], row["no"] = nt["h"], nt["l"], nt["o"]
        # 換約調整比：今天 near 與昨天不同時，昨天新約收盤/昨天舊約收盤
        if prev_near and near != prev_near and out:
            pc = day[out[-1]["d"]]
            if near in pc and prev_near in pc:
                row["roll_ratio"] = pc[near]["c"] / pc[prev_near]["c"]
        prev_near = near
        out.append(row)
    return out


def series(cont, kind):
    """回傳 [(date,o,h,l,c)]。"""
    if kind == "maxvol":
        return [(r["d"], *r["x"]) for r in cont]
    if kind == "near_full":
        rows = []
        for r in cont:
            o, h, l, c = r["n"]
            if "nh" in r:
                o, h, l = r["no"], max(h, r["nh"]), min(l, r["nl"])
            rows.append((r["d"], o, h, l, c))
        return rows
    rows = [(r["d"], *r["n"]) for r in cont]
    if kind == "near_adj":
        f = 1.0
        adj = [1.0] * len(cont)
        for i in range(len(cont) - 1, -1, -1):
            adj[i] = f
            if "roll_ratio" in cont[i]:
                f *= cont[i]["roll_ratio"]
        rows = [(d, o * a, h * a, l * a, c * a) for (d, o, h, l, c), a in zip(rows, adj)]
    return rows


def months_of(rows):
    m = {}
    for d, o, h, l, c in rows:
        ym = d[:7]
        if ym not in m:
            m[ym] = {"ym": ym, "o": o, "h": h, "l": l, "c": c, "last": d}
        else:
            x = m[ym]
            x["h"] = max(x["h"], h); x["l"] = min(x["l"], l); x["c"] = c; x["last"] = d
    return [m[k] for k in sorted(m)]


def events(rows, ms, mode):
    ev = []
    by_ym = {}
    for r in rows:
        by_ym.setdefault(r[0][:7], []).append(r)
    for i in range(1, len(ms)):
        p, cur = ms[i - 1], ms[i]
        if not p["c"] < p["o"]:
            continue
        e = {"ym": cur["ym"], "prev_high": p["h"], "prev_close": p["c"], "prev_open": p["o"], "i": i}
        if mode == "A":
            if cur["c"] > p["h"]:
                ev.append(dict(e, date=cur["last"], entry=cur["c"]))
        elif mode == "B":
            hit = [r for r in by_ym[cur["ym"]] if r[4] > p["h"]]
            if hit:
                ev.append(dict(e, date=hit[0][0], entry=hit[0][4]))
        else:
            hit = [r for r in by_ym[cur["ym"]] if r[2] > p["h"]]
            if hit:
                ev.append(dict(e, date=hit[0][0], entry=max(p["h"], hit[0][1])))
    return ev


def settle(ev, ms, k):
    out = []
    for e in ev:
        j = e["i"] + k
        r = dict(e)
        r["ret"] = (ms[j]["c"] / e["entry"] - 1) * 100 if j < len(ms) else None
        r["pts"] = ms[j]["c"] - e["entry"] if j < len(ms) else None
        out.append(r)
    return out


def summary(ev):
    rs = [e["ret"] for e in ev if e["ret"] is not None]
    if not rs:
        return {"n": 0}
    up = sum(r > 0 for r in rs)
    return {"n": len(rs), "open": len(ev) - len(rs), "up": up, "win_pct": round(100 * up / len(rs), 1),
            "mean": round(stt.mean(rs), 2), "median": round(stt.median(rs), 2),
            "min": round(min(rs), 1), "pts_sum": round(sum(e["pts"] for e in ev if e["pts"] is not None)),
            "dist_to_author": round(abs(len(rs) - AUTHOR["n"]) + abs(100 * up / len(rs) - AUTHOR["win_pct"]) / 5
                                    + abs(stt.mean(rs) - AUTHOR["mean"]), 2)}


def run(extra_dirs=()):
    if CONT.exists() and not extra_dirs:
        cont = json.loads(CONT.read_text(encoding="utf-8"))
    else:
        dirs = [str(ROOT / "cache")] + list(extra_dirs)
        cont = build_cont(dirs)
        CONT.write_text(json.dumps(cont, separators=(",", ":")), encoding="utf-8")
    first, last = cont[0]["d"], cont[-1]["d"]
    # 資料只用到最後一個完整月（作者截至 2026-11 結算；本月未收不算觸發）
    res = {"data": f"台指期 TX {first}~{last} 共{len(cont)}日", "author": AUTHOR, "variants": {}}
    grid = []
    for kind in ("near", "maxvol", "near_adj", "near_full"):
        rows = series(cont, kind)
        if kind == "near_full":
            rows_used = rows
        else:
            rows_used = rows
        ms = months_of(rows_used)
        for mode in ("A", "B", "C"):
            for k in (1, 2):
                ev = settle(events(rows_used, ms, mode), ms, k)
                s = summary(ev)
                s.update(kind=kind, mode=mode, k=k)
                grid.append(s)
                res["variants"][f"{kind}_{mode}_k{k}"] = {
                    "stats": s,
                    "since2017": summary([e for e in ev if e["ym"] >= "2017-05"]),
                    "events": [{"ym": e["ym"], "date": e["date"], "entry": round(e["entry"]),
                                "ret": None if e["ret"] is None else round(e["ret"], 2)} for e in ev]}
    res["closest_to_author"] = sorted([g for g in grid if g["n"]], key=lambda g: g["dist_to_author"])[:5]
    # Muse 加權代理 B_k2 事件月 vs 台指期 near B_k2 事件月 差異
    try:
        import monthly_black_breakout as mb
        tw = mb.fetch()
        tms = mb.months_of(tw)
        tev = mb.settle(mb.events(tw, tms, "B"), tms)
        tw_yms = {e["ym"] for e in tev}
        tx_yms = {e["ym"] for e in res["variants"]["near_B_k2"]["events"]}
        res["twii_vs_tx"] = {"twii_B_n": len(tev),
                             "twii_B": mb.stats([e["ret"] for e in tev]),
                             "both": len(tw_yms & tx_yms),
                             "only_twii": sorted(tw_yms - tx_yms), "only_tx": sorted(tx_yms - tw_yms)}
    except Exception as ex:  # noqa: BLE001
        res["twii_vs_tx"] = {"error": str(ex)}
    # 組合測試：near 口徑 B 事件
    rows = series(cont, "near")
    ms = months_of(rows)
    ms_idx = {m["ym"]: i for i, m in enumerate(ms)}
    d = [r[0] for r in rows]
    stmap = rc.momentum_states(d, [r[1] for r in rows], [r[2] for r in rows],
                               [r[3] for r in rows], [r[4] for r in rows])
    mk, md = rc.kd([m["h"] for m in ms], [m["l"] for m in ms], [m["c"] for m in ms])

    def state_of(date):
        s = stmap.get(date)
        i = ms_idx.get(date[:7])
        if not s or i is None or i < 2 or mk[i - 1] is None:
            return None
        p = ms[i - 1]
        s = dict(s)
        s["前月月KD多(K>D)"] = mk[i - 1] > md[i - 1]
        s["前月黑K跌幅>5%"] = p["c"] < p["o"] * 0.95
        return s
    ev = settle(events(rows, ms, "B"), ms, 2)
    evs = [{"date": e["date"], "ret": e["ret"]} for e in ev if e["ret"] is not None]
    pool = []
    for date, o, h, l, c in rows:
        j = ms_idx[date[:7]] + 2
        if j < len(ms):
            pool.append({"date": date, "ret": (ms[j]["c"] / c - 1) * 100})
    res["combo"] = {}
    for use in ("up", "down"):
        r = rc.combo_test(evs, pool, state_of, split="2013-01-01", use=use)
        res["combo"][use] = {k: r[k] for k in ("n_events", "n_pool", "combos_tested", "combos_n_ge_min",
                                               "bh_pass", "passed", "top_n_ge_min", "top")}
    # 單獨：B 事件 vs 同位置對照（全部交易日、同結算口徑）
    pm = stt.mean(p["ret"] for p in pool)
    em = stt.mean(e["ret"] for e in evs)
    import random
    rng = random.Random(rc.SEED)
    pr = [p["ret"] for p in pool]
    hit = sum(1 for _ in range(rc.DRAWS)
              if sum(rng.choice(pr) for _ in range(len(evs))) / len(evs) >= em)

    def part(a, b):
        e = [x["ret"] for x in evs if a <= x["date"] < b]
        p = [x["ret"] for x in pool if a <= x["date"] < b]
        return {"n": len(e), "excess": round(stt.mean(e) - stt.mean(p), 2) if e else None}
    res["standalone_vs_pool"] = {"event_mean": round(em, 2), "pool_mean": round(pm, 2),
                                 "excess": round(em - pm, 2), "p_boot": round((hit + 1) / (rc.DRAWS + 1), 4),
                                 "train_lt2013": part("1900", "2013"), "valid_ge2013": part("2013", "2100"),
                                 "event_win_pct": round(100 * sum(e["ret"] > 0 for e in evs) / len(evs), 1),
                                 "pool_win_pct": round(100 * sum(p["ret"] > 0 for p in pool) / len(pool), 1)}
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")
    for g in grid:
        print(g)
    print("closest", res["closest_to_author"][:3])
    print("twii_vs_tx", json.dumps(res["twii_vs_tx"], ensure_ascii=False))
    print("standalone", res["standalone_vs_pool"])
    for use, v in res["combo"].items():
        print(use, {k: v[k] for k in ("n_events", "combos_tested", "combos_n_ge_min", "bh_pass")},
              "passed", [p["combo"] for p in v["passed"]])
    return res


def selftest():
    rows = [("2026-01-05", 100, 110, 95, 105), ("2026-01-30", 105, 108, 90, 92),
            ("2026-02-10", 95, 112, 94, 111), ("2026-02-27", 111, 115, 108, 109),
            ("2026-03-31", 109, 120, 108, 118), ("2026-04-30", 118, 125, 115, 122)]
    ms = months_of(rows)
    b = events(rows, ms, "B"); a = events(rows, ms, "A"); c = events(rows, ms, "C")
    assert len(b) == 1 and b[0]["date"] == "2026-02-10" and not a
    assert c[0]["entry"] == 110  # 盤中突破以前月高進場
    s = settle(b, ms, 2)
    assert abs(s[0]["ret"] - (122 / 111 - 1) * 100) < 1e-9
    # 換約調整：舊約 100、新約 102 → 換約前價格乘 1.02
    cont = [{"d": "2026-01-01", "near": "202601", "maxvol": "202601", "n": [100, 100, 100, 100], "x": [0] * 4},
            {"d": "2026-01-02", "near": "202602", "maxvol": "202602", "n": [103, 103, 103, 103], "x": [0] * 4,
             "roll_ratio": 1.02}]
    adj = series(cont, "near_adj")
    assert abs(adj[0][4] - 102) < 1e-9 and adj[1][4] == 103
    print("review_monthly_black_tx selftest ok")


if __name__ == "__main__":
    if sys.argv[1:2] == ["selftest"]:
        selftest()
    else:
        run(sys.argv[2:])
