#!/usr/bin/env python3
"""CB 預警規則的研究與檢查（資料 cache/cb_daily.json，規則本體在 build_cb.py）。
python backtests/cb_warning.py            對照組、門檻穩健度、隨機平移檢定、大跌召回
python backtests/cb_warning.py selftest   檢查當天狀態只用當天以前的資料、解析口徑"""
import json, os, random, sys
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
sys.path.insert(0, ROOT)
import build_cb as b
ROWS = json.load(open(os.path.join(ROOT, "cache", "cb_daily.json"), encoding="utf-8"))["rows"]
ROWS = [r for r in ROWS if r[0] <= b.FROZEN]


def rate(xs):
    v = [x["dd"] for x in xs if x["dd"] is not None]
    return f"{sum(d <= -10 for d in v) / len(v) * 100:3.0f}% (n={len(v)})" if v else "–"


def show(R, lab, f):
    print(f"{lab:28s} 全 {rate([x for x in R if f(x)])}  前 {rate([x for x in R if x['d'] < '2017' and f(x)])}  後 {rate([x for x in R if x['d'] >= '2017' and f(x)])}")


def main():
    R = b.features(ROWS)
    for i, x in enumerate(R):
        x["t60"] = (x["tw"] / R[i - 60]["tw"] - 1) * 100 if i >= 60 else None
    R = R[60:]
    print("== 60天內再跌10%以上的機率")
    show(R, "任意一天", lambda x: True); show(R, "高檔", lambda x: x["near"])
    show(R, "高檔＋指數60日<0（對照）", lambda x: x["near"] and x["t60"] < 0)
    show(R, "高檔轉弱", lambda x: x["warn"])
    show(R, "高檔轉弱＋指數60日>=0", lambda x: x["warn"] and x["t60"] >= 0)
    show(R, "CB沒轉弱＋指數60日<0", lambda x: x["near"] and not x["warn"] and x["t60"] < 0)
    print("== 門檻穩健度")
    for hi in (-3, -5, -7, -10):
        for w in (-1, -1.5, -2, -2.5):
            show(R, f"離高{hi}% CB60<={w}", lambda x: x["hi"] is not None and x["hi"] > hi and x["d60"] <= w)
    print("== 隨機平移（保留高檔條件、平移CB訊號）")
    ok = [x for x in R if x["dd"] is not None]; n = len(ok); weak = [x["d60"] <= b.WEAK for x in ok]
    near = [i for i, x in enumerate(ok) if x["near"]]; bad = [x["dd"] <= -10 for x in ok]
    def p(s):
        h = [bad[i] for i in near if weak[(i - s) % n]]
        return sum(h) / len(h) if h else 0
    rnd = random.Random(7); obs = p(0); K = 5000
    print(f"實際 {obs * 100:.1f}%  p={(1 + sum(p(rnd.randrange(120, n - 120)) >= obs for _ in range(K))) / (K + 1):.4f}")
    print("== 跌幅12%以上的下跌段：高點前60天到低點之間有沒有亮")
    c = [x["tw"] for x in R]; Z, d, e = [], 1, 0
    for i in range(1, len(c)):
        if (c[i] - c[e]) * d > 0: e = i
        elif (c[i] / c[e] - 1) * d <= -.12: Z.append((e, d)); d, e = -d, i
    Z.append((e, d)); hit = tot = 0
    for (i, s), (j, _) in zip(Z, Z[1:]):
        if s != 1: continue
        w = [k for k in range(max(0, i - 60), j + 1) if R[k]["warn"]]; tot += 1; hit += bool(w)
        print(R[i]["d"], "→", R[j]["d"], f"{(c[j] / c[i] - 1) * 100:.0f}%", f"首亮 {R[w[0]]['d']}（距高點 {w[0] - i} 天）" if w else "沒亮")
    print(f"有亮 {hit}/{tot}")


def selftest():
    keys = ("hi", "ma", "d60", "warn", "cold", "up", "warn20", "warn60")
    full = {x["d"]: x for x in b.features(ROWS)}
    for cut in (500, 1500, 3000, 4500):
        t = b.features(ROWS[:cut])[-1]
        assert all(t[k] == full[t["d"]][k] for k in keys), ("用到未來資料", t["d"])
    r = dict(zip(b.COLS, next(r for r in ROWS if r[0] == "2026-12-21")))
    assert (r["avg"], r["med"], r["p75"], r["p90"], r["vol"]) == (109.38, 100.75, 108.95, 128.0, 12839), r
    raw = ('BODY,"11111","甲","等價","","","","","","","","","101.00 ","99.00 ","",""\n'
           'BODY,"","","議價","50.00","","","","","","9","","","","",""\n'
           'BODY,"22222","乙","等價","120.00 ","","","","","3","1,234","","","121.00 ","",""\n').encode("cp950")
    assert b.parse_day(raw) == {"11111": (99.0, False, 0), "22222": (120.0, True, 1234.0)}
    print("selftest OK")


if __name__ == "__main__":
    selftest() if "selftest" in sys.argv else main()
