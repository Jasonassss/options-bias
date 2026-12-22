#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""最大未平倉牆回測：靠近／碰到牆之後，牆有沒有比「同樣距離的普通價位」更擋得住。

規則與網站 oicard.js 相同（最近一個還沒到期的合約、現價±1500點、最大牆與50%第一道、偏薄不判）。
前一日盤後未平倉 → 只看隔天日盤，不偷看當天資料。
對照組：把同樣的距離（除以近20日平均振幅）套到同一段期間的其他日子，只算有碰到的。
用法：python backtests/oi_wall.py fetch（抓期交所逐月，約15分鐘，存 --dir，不進repo）
      python backtests/oi_wall.py        （回測，印 JSON）
      python backtests/oi_wall.py seed    （把 fetch 的歷史壓成 cache/oi_walls.json，只需做一次）
      python backtests/oi_wall.py live    （每日結算，update.yml 自動跑，寫 docs/data/oiwall_live.json）
      python backtests/oi_wall.py selftest
"""
import argparse, calendar, collections, csv, datetime as dt, glob, io, json, os, random, sys, time
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NEAR = 0.003
FREEZE = "2026-12-22"   # 規則凍結日：之後的交易日才算真正的新資料，不可往後挪
CACHE, LIVE = f"{ROOT}/cache/oi_walls.json", f"{ROOT}/docs/data/oiwall_live.json"
NAMES = {"Cmax": "最大壓力牆", "Cfirst": "第一壓力", "Pmax": "最大支撐牆", "Pfirst": "第一支撐"}


def fetch(out, start=2019):
    sys.path.insert(0, ROOT)
    import build_market as bm
    os.makedirs(out, exist_ok=True)
    today = dt.date.today()
    for y in range(start, today.year + 1):
        for m in range(1, 13):
            if (y, m) > (today.year, today.month):
                break
            fn, cur = f"{out}/{y}{m:02d}.json", (y, m) == (today.year, today.month)
            if os.path.exists(fn) and not cur:
                continue
            last = today.day if cur else calendar.monthrange(y, m)[1]
            t = None
            for back in range(5):  # 結束日沒資料時期交所回錯誤頁，往前退
                t = bm.post("/cht/3/optDataDown", {"down_type": "1", "commodity_id": "TXO", "commodity_id2": "",
                            "queryStartDate": f"{y}/{m:02d}/01", "queryEndDate": f"{y}/{m:02d}/{max(1, last - back):02d}"})
                if t and "契約" in t.split("\n", 1)[0]:
                    break
                t = None
                time.sleep(2)
            if not t:
                print("缺", y, m)
                continue
            R = list(csv.reader(io.StringIO(t)))
            H = {h.strip(): i for i, h in enumerate(R[0])}
            d = collections.defaultdict(lambda: collections.defaultdict(lambda: {"C": {}, "P": {}}))
            for r in R[1:]:
                if len(r) < len(H) - 2 or r[1].strip() != "TXO" or r[H["交易時段"]].strip() != "一般":
                    continue
                try:
                    oi, k = int(r[H["未沖銷契約數"]]), int(float(r[3]))
                except ValueError:
                    continue
                if oi:
                    d[r[0].replace("/", "-")][r[2].strip()]["C" if "買" in r[4] else "P"][str(k)] = oi
            json.dump(d, open(fn, "w"))
            time.sleep(1)


def walls(book, px):
    """book={'C':{k:oi},'P':{k:oi}} → {'C':(最大牆,第一道),'P':(...)}；偏薄回 None。"""
    C = {int(k): v for k, v in book["C"].items() if abs(int(k) - px) <= 1500}
    P = {int(k): v for k, v in book["P"].items() if abs(int(k) - px) <= 1500}
    up, dn = {k: v for k, v in C.items() if k >= px}, {k: v for k, v in P.items() if k <= px}
    if not up or not dn:
        return None
    # 同量時與網站一致：由高履約價往低掃，先到的優先
    wc = max(sorted(up, reverse=True), key=lambda k: up[k])
    wp = max(sorted(dn, reverse=True), key=lambda k: dn[k])
    if sum(C.values()) + sum(P.values()) < 5000 or max(up[wc], dn[wp]) < 500:
        return None
    return {"C": (wc, min(k for k in up if up[k] >= up[wc] * .5)),
            "P": (wp, max(k for k in dn if dn[k] >= dn[wp] * .5))}


def load(folder):
    days = {}
    for f in sorted(glob.glob(f"{folder}/*.json")):
        days.update(json.load(open(f)))
    exp = {}
    for d in sorted(days):
        for c in days[d]:
            exp[c] = d       # 合約最後出現日≒到期日（到期日事先公告，不算偷看）
    return days, exp


def run(folder, reps=400, month=False):
    """month=True 改看最近的月選合約（⑦準確度原條目口徑）。"""
    K = json.load(open(f"{ROOT}/docs/data/kline_d.json"))
    D, H, L, C = K["d"], K["h"], K["l"], K["c"]
    days, exp = load(folder)
    rng = [0.0] * len(D)
    for i in range(21, len(D)):
        rng[i] = sum((H[j] - L[j]) / C[j - 1] for j in range(i - 20, i)) / 20
    ev, usable = [], 0
    for i in range(21, len(D) - 1):
        y = D[i - 1]
        if y not in days:
            continue
        live = [c for c in days[y] if exp[c] > y and (not month or len(c) == 6)]
        if not live:
            continue
        near = min(live, key=lambda c: exp[c])
        W = walls(days[y][near], C[i - 1])
        if not W:
            continue
        usable += 1
        for sd, sg in (("C", 1), ("P", -1)):
            for kind, k in zip(("max", "first"), W[sd]):
                ev.append((i, sd, sg, kind, (k / C[i - 1] - 1) * sg / rng[i], exp[near] == D[i]))

    def look(i, sg, z):
        """距離 z 個平均振幅的價位：回傳 None=沒靠近，否則 (收盤守住, 有碰到, 靠近價到收盤的反向報酬%, 隔日續行%)"""
        lv = C[i - 1] * (1 + sg * z * rng[i])
        ext = H[i] if sg > 0 else L[i]
        if (ext - lv * (1 - sg * NEAR)) * sg < 0:
            return None
        return ((lv - C[i]) * sg > 0, (ext - lv) * sg >= 0,
                (lv * (1 - sg * NEAR) - C[i]) * sg / C[i] * 100, (C[i + 1] / C[i] - 1) * sg * 100)

    def rows(sel):
        base_days = list(range(21, len(D) - 1))
        hit = [(e, look(e[0], e[2], e[4])) for e in sel]
        hit = [(e, r) for e, r in hit if r]
        if len(hit) < 5:
            return {"n": len(hit)}
        R = random.Random(7)
        sim = []
        pools = []
        for e, _ in hit:  # 對照只用前後250日內
            pool = [r for j in base_days if abs(j - e[0]) <= 250 and j != e[0] for r in [look(j, e[2], e[4])] if r]
            pools.append(pool)
        ok = [(h, p) for h, p in zip(hit, pools) if p]
        for _ in range(reps):
            s = [R.choice(p) for _, p in ok]
            sim.append((sum(x[0] for x in s) / len(s), sum(x[2] for x in s) / len(s)))
        n = len(ok)
        hold = sum(h[1][0] for h, _ in ok) / n
        rev = sum(h[1][2] for h, _ in ok) / n
        broke = [h[1] for h, _ in ok if not h[1][0]]
        bb = [x for _, p in ok for x in p if not x[0]]
        return {"n": n, "hold": round(hold * 100, 1), "hold_base": round(sum(x[0] for x in sim) / reps * 100, 1),
                "p_hold": round((1 + sum(x[0] >= hold for x in sim)) / (reps + 1), 3),
                "fade": round(rev, 3), "fade_base": round(sum(x[1] for x in sim) / reps, 3),
                "broke_n": len(broke), "after_break": round(sum(x[3] for x in broke) / max(1, len(broke)), 3),
                "after_break_base": round(sum(x[3] for x in bb) / max(1, len(bb)), 3)}

    out = {"from": D[21], "to": D[-1], "days": usable}
    for sd in "CP":
        for kind in ("max", "first"):
            s = [e for e in ev if e[1] == sd and e[3] == kind]
            key = ("壓力" if sd == "C" else "支撐") + ("_最大牆" if kind == "max" else "_第一道")
            out[key] = {"全部": rows(s), "2019-2023": rows([e for e in s if D[e[0]] < "2024"]),
                        "2024起": rows([e for e in s if D[e[0]] >= "2024"]), "結算日": rows([e for e in s if e[5]])}
    return out


def bars():
    K = json.load(open(f"{ROOT}/docs/data/kline_d.json"))
    return K["d"], K["h"], K["l"], K["c"]


def pack(code, w):
    """存檔格式 [合約, 最大壓力, 第一壓力, 最大支撐, 第一支撐]；牆沒成形只存合約。"""
    return [code, *w["C"], *w["P"]] if w else [code]


def seed(folder):
    D, _, _, C = bars()
    days, exp = load(folder)
    px, out = dict(zip(D, C)), {}
    for d in sorted(days):
        live = [c for c in days[d] if exp[c] > d]
        if d in px and live and d < max(days):   # 最後一天的到期日看不到，留給 live 抓
            near = min(live, key=lambda c: exp[c])
            out[d] = pack(near, walls(days[d][near], px[d]))
    json.dump(out, open(CACHE, "w"), separators=(",", ":"))
    print("seed", len(out), "天，到", max(out))


def day_walls(date, px):
    """抓一天的盤後未平倉算牆；抓不到或還沒公布回 None（下次再補）。"""
    sys.path.insert(0, ROOT)
    import build_market as bm
    q = date.replace("-", "/")
    t = bm.post("/cht/3/optDataDown", {"down_type": "1", "commodity_id": "TXO", "commodity_id2": "",
                                       "queryStartDate": q, "queryEndDate": q})
    if not t or "契約" not in t.split("\n", 1)[0]:
        return None
    R = list(csv.reader(io.StringIO(t)))
    H = {h.strip(): i for i, h in enumerate(R[0])}
    ex = next((i for h, i in H.items() if "到期日" in h and "契約" in h), None)
    if ex is None:
        return None
    books = {}
    for r in R[1:]:
        if len(r) < len(H) - 2 or r[1].strip() != "TXO" or r[H["交易時段"]].strip() != "一般":
            continue
        e = r[ex].strip()
        if len(e) != 8 or e <= date.replace("-", ""):
            continue
        b = books.setdefault((e, r[H["到期月份(週別)"]].strip()), {"C": {}, "P": {}})
        try:
            b["C" if "買" in r[4] else "P"][str(int(float(r[3])))] = int(r[H["未沖銷契約數"]])
        except ValueError:
            pass
    if not books:
        return None
    (_, code), book = min(books.items(), key=lambda x: x[0])
    if not sum(book["C"].values()) + sum(book["P"].values()):
        return None   # 未平倉還沒公布
    return pack(code, walls(book, px))


def settle(W, D, H, L, C, since):
    """逐日結算 since 之後的交易日。普通價位＝事件前250個交易日裡同距離、同樣有靠近的平均守住率（只用過去）。"""
    rng = [0.0] * len(D)
    for i in range(21, len(D)):
        rng[i] = sum((H[j] - L[j]) / C[j - 1] for j in range(i - 20, i)) / 20

    def held(i, sg, z):
        lv = C[i - 1] * (1 + sg * z * rng[i])
        if ((H[i] if sg > 0 else L[i]) - lv * (1 - sg * NEAR)) * sg < 0:
            return None
        return (lv - C[i]) * sg > 0
    ev = []
    for i in range(21, len(D)):
        w = W.get(D[i - 1])
        if D[i] <= since or not w or len(w) < 5:
            continue
        for key, k in zip(NAMES, w[1:]):
            sg = 1 if key[0] == "C" else -1
            z = (k / C[i - 1] - 1) * sg / rng[i]
            h = held(i, sg, z)
            if h is None:
                continue
            pool = [x for j in range(max(21, i - 250), i) for x in [held(j, sg, z)] if x is not None]
            ev.append({"d": D[i], "w": key, "k": k, "c": C[i], "hold": int(h),
                       "base": round(sum(pool) / len(pool), 3) if pool else None})
    return ev


def summary(ev):
    out = {}
    for key in (*NAMES, "max"):   # max＝兩道最大牆合計
        e = [x for x in ev if (x["w"].endswith("max") if key == "max" else x["w"] == key) and x["base"] is not None]
        n = len(e)
        if not n:
            out[key] = {"n": 0}
            continue
        d = [x["hold"] - x["base"] for x in e]
        m = sum(d) / n
        sd = (sum((x - m) ** 2 for x in d) / (n - 1)) ** .5 if n > 1 else 0
        out[key] = {"n": n, "hold": round(sum(x["hold"] for x in e) / n * 100, 1),
                    "base": round(sum(x["base"] for x in e) / n * 100, 1),
                    "low": round((m - 1.645 * sd / n ** .5) * 100, 1), "high": round((m + 1.645 * sd / n ** .5) * 100, 1)}
    return out


def verdict(m):
    """事先寫死的判定，只看兩道最大牆合計的新資料。"""
    if m["n"] < 30:
        return "wait", f"累積中（{m['n']}／30 次），還不能下結論"
    if m["low"] > 0:
        return "good", "新資料贏過普通價位，可重新評估分級"
    if m["n"] >= 100:
        return "drop", "滿 100 次仍沒贏過普通價位，建議移除提醒"
    return "bad", "新資料仍沒贏過普通價位，維持不當訊號"


def live():
    D, H, L, C = bars()
    W = json.load(open(CACHE))
    for i in range(len(D) - 1, max(0, len(D) - 15), -1):   # 漏跑的日子最多往回補15天
        if D[i] not in W:
            w = day_walls(D[i], C[i])
            if w:
                W[D[i]] = w
                print("新增", D[i], w)
            else:
                print("未公布或抓不到", D[i])
    json.dump(dict(sorted(W.items())), open(CACHE, "w"), separators=(",", ":"))
    ev = settle(W, D, H, L, C, FREEZE)
    st = summary(ev)
    v, txt = verdict(st["max"])
    out = {"updated": D[-1], "freeze": FREEZE, "names": NAMES, "verdict": v, "text": txt, "stats": st,
           "missing": [d for d in D if d >= FREEZE and d not in W], "events": ev[-40:]}
    json.dump(out, open(LIVE, "w"), ensure_ascii=False, indent=1)
    print(txt, st)


def selftest():
    # 結算：昨收100、牆102，高點碰到、收盤在下＝守住；收盤在上＝沒守住；沒靠近＝不計
    n = 60
    D = [f"d{i:03d}" for i in range(n)]
    H, L, C = [101.0] * n, [99.0] * n, [100.0] * n
    H[50], H[51], C[51] = 102.5, 103, 102.6
    W = {D[49]: ["x", 102, 102, 90, 90], D[50]: ["x", 102, 102, 90, 90], D[52]: ["x", 105, 105, 90, 90], D[53]: ["x"]}
    e = settle(W, D, H, L, C, "d049")
    assert [(x["d"], x["w"], x["hold"]) for x in e] == [("d050", "Cmax", 1), ("d050", "Cfirst", 1), ("d051", "Cmax", 0), ("d051", "Cfirst", 0)], e
    H2 = H[:51] + [999.0] * (n - 51)   # 改未來不可影響過去的結果
    assert settle(W, D, H2, L, C, "d049")[:2] == e[:2]
    assert verdict({"n": 12})[0] == "wait" and verdict({"n": 40, "low": 1})[0] == "good"
    assert verdict({"n": 40, "low": -3})[0] == "bad" and verdict({"n": 120, "low": -3})[0] == "drop"
    b = {"C": {"40000": 5000, "39500": 2600, "39000": 900}, "P": {"38000": 3000, "38500": 1400, "36000": 9999}}
    w = walls(b, 38900)
    assert w == {"C": (40000, 39500), "P": (38000, 38000)}, w
    assert walls({"C": {"40000": 30}, "P": {"38000": 20}}, 39000) is None
    print("selftest ok")


if __name__ == "__main__":
    a = argparse.ArgumentParser()
    a.add_argument("cmd", nargs="?", default="run", choices=["run", "fetch", "seed", "live", "selftest"])
    a.add_argument("--dir", default="/tmp/txo")
    z = a.parse_args()
    if z.cmd == "fetch":
        fetch(z.dir)
    elif z.cmd == "seed":
        seed(z.dir)
    elif z.cmd == "live":
        live()
    elif z.cmd == "selftest":
        selftest()
    else:
        print(json.dumps({"最近到期": run(z.dir), "月選": run(z.dir, month=True)}, ensure_ascii=False, indent=1))
