"""加密胡適「第一波菲波擴展」回測（2026-12-22 影片 _7TkWxpm5gI 7:53–8:41 畫法，價位由畫面讀出）。

畫法：大跌後止跌低點=0、反彈第一波高點=1；拉回(2)約 0.382–0.618 後，看 1.272／1.5 擴展當目標。
資料：加權指數收盤（cache/cb_daily.json 的 tw，2007 起）。全部只用當日以前收盤，隔日起算結果。
規則寫死（作者手動選點，本站代理版）：
  H=近120日最高收盤；L=H之後最低收盤；(H-L)/H>=DROP；W1=L之後最高收盤且漲幅>=RISE；
  收盤首次拉回到 (W1-c)/(W1-L)>=0.382 且未破 L → 事件。創反彈新高就重畫 W1，每組 (L,W1) 算一次＝網站卡片口徑；
  另列「同一低點只取第一次」作敏感度（事件較不重疊）。
  結果：120日內先碰目標還是先收破 L。
對照：同樣的「漲幾%／跌幾%」套到所有交易日，看平常先碰目標的比例。
跑法：python backtests/hushi_fib.py [selftest]
"""
import json, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
LOOK, HOLD, PULL = 120, 120, 0.382

def load():
    d = json.load(open(ROOT / "cache/cb_daily.json")); i = d["cols"].index("tw")
    return [(r[0], r[i]) for r in d["rows"] if r[i]]

def state(c, i, drop, rise):
    a = max(0, i - LOOK + 1); w = c[a:i + 1]
    h = a + max(range(len(w)), key=lambda k: (w[k], k))
    if h >= i: return None
    l = min(range(h, i + 1), key=lambda k: (c[k], -k))
    if (c[h] - c[l]) / c[h] < drop or l >= i: return None
    p = max(range(l, i + 1), key=lambda k: (c[k], -k))
    if c[p] / c[l] - 1 < rise: return None
    # 下降趨勢線：從 H 往下、貼住 H~L 之間所有收盤的上緣線（至少隔5日），看 L 之後有沒有收盤站上
    s = max((c[k] - c[h]) / (k - h) for k in range(h + 5, l + 1)) if l >= h + 5 else None
    brk = s is not None and any(c[k] > c[h] + s * (k - h) for k in range(l + 1, i + 1))
    return dict(h=h, l=l, p=p, r=(c[p] - c[i]) / (c[p] - c[l]), brk=brk)

def first_hit(c, i, up, dn):
    for k in range(i + 1, min(len(c), i + HOLD + 1)):
        if c[k] >= up: return 1, k
        if c[k] < dn: return -1, k
    return (0, None) if i + HOLD < len(c) else (None, None)

def events(c, drop, rise, redraw=True):
    out, seen = [], set()
    for i in range(LOOK, len(c)):
        s = state(c, i, drop, rise)
        if s and s["p"] < i and s["r"] >= PULL and (s["l"], redraw and s["p"]) not in seen:
            seen.add((s["l"], redraw and s["p"])); out.append((i, s))
    return out

def base(c, i, up, dn):
    u, d = up / c[i], dn / c[i]; r = [first_hit(c, k, c[k] * u, c[k] * d)[0] for k in range(LOOK, len(c), 5)]
    r = [x for x in r if x is not None]; return sum(x == 1 for x in r) / len(r)

def report(D, drop, rise, show=False, redraw=True):
    c = [v for _, v in D]; ev = events(c, drop, rise, redraw); res = {}
    for t in (1.0, 1.272, 1.5, 1.618):
        for f in ("全部", "突破趨勢線"):
            n = w = lo = 0; b = 0.0
            for i, s in ev:
                if f != "全部" and not s["brk"]: continue
                L, P = c[s["l"]], c[s["p"]]; up = L + t * (P - L)
                if c[i] < L: continue
                o, _ = first_hit(c, i, up, L)
                if o is None: continue
                n += 1; w += o == 1; lo += o == -1; b += base(c, i, up, L)
            res[f"{t}|{f}"] = dict(n=n, win=w, stop=lo, rate=round(w / n * 100, 1) if n else None, base=round(b / n * 100, 1) if n else None)
    print(f"\n[{'重畫W1' if redraw else '同低點只取第一次'}] 跌幅>={drop:.0%} 第一波>={rise:.0%}")
    for k, v in res.items(): print("  ", k, v)
    if show:
        for i, s in ev:
            L, P = c[s["l"]], c[s["p"]]; m = max(c[i:i + HOLD + 1]); lo1 = first_hit(c, i, 9e9, L)[1]
            m = max(c[i:(lo1 or i + HOLD) + 1])
            print("  ", D[i][0], f"L {D[s['l']][0]} {L:.0f} W1 {D[s['p']][0]} {P:.0f} 突破{s['brk']} 破底前最高到 {(m - L) / (P - L):.2f}", "破底" + D[lo1][0] if lo1 else "未破底")
    return res

def selftest(D):
    c = [v for _, v in D]
    for i in range(LOOK, len(c), 97): assert state(c, i, .08, .04) == state(c[:i + 1], i, .08, .04)
    print("selftest OK（未來資料不影響當日判斷）")

if __name__ == "__main__":
    D = load(); print(D[0], D[-1], len(D)); selftest(D)
    if "selftest" not in sys.argv:
        for a in ((.08, .04), (.10, .05), (.10, .08), (.15, .08), (.20, .10)): [report(D, *a, show=a == (.10, .05) and rd, redraw=rd) for rd in (True, False)]
        print("現在", state([v for _, v in D], len(D) - 1, .10, .05))
