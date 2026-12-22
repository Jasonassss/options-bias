#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""最大未平倉牆回測：靠近／碰到牆之後，牆有沒有比「同樣距離的普通價位」更擋得住。

規則與網站 oicard.js 相同（最近一個還沒到期的合約、現價±1500點、最大牆與50%第一道、偏薄不判）。
前一日盤後未平倉 → 只看隔天日盤，不偷看當天資料。
對照組：把同樣的距離（除以近20日平均振幅）套到同一段期間的其他日子，只算有碰到的。
用法：python backtests/oi_wall.py fetch（抓期交所逐月，約15分鐘，存 --dir，不進repo）
      python backtests/oi_wall.py        （回測，印 JSON）
      python backtests/oi_wall.py selftest
"""
import argparse, calendar, collections, csv, datetime as dt, glob, io, json, os, random, sys, time
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NEAR = 0.003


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


def selftest():
    b = {"C": {"40000": 5000, "39500": 2600, "39000": 900}, "P": {"38000": 3000, "38500": 1400, "36000": 9999}}
    w = walls(b, 38900)
    assert w == {"C": (40000, 39500), "P": (38000, 38000)}, w
    assert walls({"C": {"40000": 30}, "P": {"38000": 20}}, 39000) is None
    print("selftest ok")


if __name__ == "__main__":
    a = argparse.ArgumentParser()
    a.add_argument("cmd", nargs="?", default="run", choices=["run", "fetch", "selftest"])
    a.add_argument("--dir", default="/tmp/txo")
    z = a.parse_args()
    if z.cmd == "fetch":
        fetch(z.dir)
    elif z.cmd == "selftest":
        selftest()
    else:
        print(json.dumps({"最近到期": run(z.dir), "月選": run(z.dir, month=True)}, ensure_ascii=False, indent=1))
