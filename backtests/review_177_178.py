#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""PR #177（sweet 區間撐壓互換）與 PR #178（斐波動態錨點）獨立回測複核。

只用 Python 標準庫、不連網、不寫入網站資料。從 repo 根目錄執行：
    python backtests/review_177_178.py                 # 印出全部表格
    python backtests/review_177_178.py --json out.json # 另存機器可讀結果
    python backtests/review_177_178.py --until 2026-12-21   # 固定資料截止日（預設）

原則：
* 第 i 根的訊號只用 0..i 根資料；swing 要右邊 5 根走完才算已知（避免偷看未來）。
* 報酬＝訊號日收盤進場、n 個交易日後收盤出場，每事件扣來回成本 0.10%。
* 另列「隔日開盤進場」與「還原換月價差」兩種敏感度。
* 規格文字沒寫清楚的地方（去重方式等）不猜哪個才是原版，全部列出來。
"""
import argparse, csv, glob, hashlib, io, json, os, random, re, statistics as st

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
COST, SPLIT = 0.10, "2024"


# ---------------- 資料 ----------------
def load(until):
    fn = os.path.join(ROOT, "docs/data/kline_d.json")
    d = json.load(open(fn, encoding="utf-8"))
    k = sum(x <= until for x in d["d"])
    B = {a: d[a][:k] for a in "dohlcv"}
    B["sha"] = hashlib.sha256(json.dumps([B[a] for a in "dohlcv"]).encode()).hexdigest()[:16]
    return B


def contracts(until):
    """每個交易日各月合約的日盤收盤與成交量：{日期: {月份: (收盤, 量)}}"""
    out = {}
    for fn in sorted(glob.glob(os.path.join(ROOT, "cache/fut_TX_*.csv"))):
        rows = csv.reader(io.StringIO(open(fn, encoding="utf-8-sig").read()))
        H = {h.strip(): i for i, h in enumerate(next(rows))}
        for r in rows:
            if len(r) < 18 or r[H["契約"]].strip() != "TX" or r[H["交易時段"]].strip() != "一般":
                continue
            m = r[H["到期月份(週別)"]].strip()
            if not re.fullmatch(r"\d{6}", m):
                continue
            try:
                c, v = float(r[H["收盤價"]]), float(r[H["成交量"]])
            except ValueError:
                continue
            day = r[H["交易日期"]].strip().replace("/", "-")
            if day <= until:
                out.setdefault(day, {})[m] = (c, v)
    return out


def rolled_steps(B, K):
    """每一步都用同一個月份合約算漲跌，還原換月價差；回傳逐日倍率與換月次數。"""
    step, rolls, front = [1.0], 0, None
    for i in range(1, len(B["d"])):
        a, b = K.get(B["d"][i - 1], {}), K.get(B["d"][i], {})
        m0 = max(a, key=lambda m: a[m][1]) if a else None
        m1 = max(b, key=lambda m: b[m][1]) if b else None
        rolls += m0 != m1
        m = m0 if m0 in b else m1
        step.append(b[m][0] / a[m][0] if m in a and m in b else B["c"][i] / B["c"][i - 1])
    return step, rolls


class Bench:
    def __init__(self, B, step):
        self.B, self.N = B, len(B["c"])
        self.cum = [1.0]
        for s in step[1:]:
            self.cum.append(self.cum[-1] * s)

    def ret(self, i, n, mode="close"):
        B = self.B
        if i + n >= self.N:
            return None
        if mode == "roll":
            return (self.cum[i + n] / self.cum[i] - 1) * 100
        p = B["o"][i + 1] if mode == "open" else B["c"][i]
        return (B["c"][i + n] / p - 1) * 100

    def stat(self, ev, n, sign=1, mode="close", seg=None):
        x = [sign * r - COST for i in ev if (seg is None or seg(self.B["d"][i]))
             and (r := self.ret(i, n, mode)) is not None]
        return dict(n=len(x), win=round(100 * sum(a > 0 for a in x) / len(x), 1),
                    avg=round(st.mean(x), 2)) if x else dict(n=0, win=None, avg=None)


SEGS = {"all": None, "<2024": lambda d: d < SPLIT, ">=2024": lambda d: d >= SPLIT}
fmt = lambda s: f"n={s['n']:<4d} 勝{s['win']:.0f}% 均{s['avg']:+.2f}%" if s["n"] else "n=0"


def cluster(ev, g):
    """距「上一個觸發日」超過 g 根才算新事件（連續狀態只計首日）。"""
    out, last = [], -10**9
    for i in ev:
        if i - last > g:
            out.append(i)
        last = i
    return out


def cooldown(ev, g):
    """距「上一個採計事件」超過 g 根才算新事件。"""
    out, last = [], -10**9
    for i in ev:
        if i - last > g:
            out.append(i)
            last = i
    return out


def sma(a, i, n):
    return sum(a[i - n + 1:i + 1]) / n


# ---------------- PR #178 斐波 ----------------
def fib_up(B, i, w=20):
    """vegaspa.js 卡片的錨點：前 w 根（不含當根）最高點，再取它之前 w 根的最低點。"""
    H, L, s = B["h"], B["l"], i - w
    hi = max(range(s, i), key=lambda k: (H[k], -k))
    lo = min(range(max(0, hi - w), hi + 1), key=lambda k: (L[k], k))
    return H[hi], L[lo]


def fib_detail(B, i, w=20):
    """multik.js 詳情頁的錨點：漲段、跌段取幅度大者。"""
    H, L, s = B["h"], B["l"], i - w
    h, l = fib_up(B, i, w)
    lo = min(range(s, i), key=lambda k: (L[k], k))
    hi = max(range(max(0, lo - w), lo + 1), key=lambda k: (H[k], -k))
    return ("up", h, l) if h / l >= H[hi] / L[lo] else ("down", H[hi], L[lo])


def fib_events(B, band="ui", minleg=0.03, trend=True, start=60):
    O, L, C, V = B["o"], B["l"], B["c"], B["v"]
    conf, unc, deep = [], [], []
    for i in range(start, len(C)):
        h, l = fib_up(B, i)
        if h / l - 1 <= minleg:
            continue
        lv = lambda q: h - q * (h - l)
        lower = 0 if band == "ui" else 0.995      # ui＝網站實際程式；text＝⑦頁文字「±0.5%」
        hit = lambda q: lv(q) * lower <= L[i] <= lv(q) * 1.005 and C[i] >= lv(q)
        if any(hit(q) for q in (.382, .5, .618)):
            ok = C[i] > O[i] and V[i] > sma(V, i, 20) and (not trend or C[i] > sma(C, i, 50))
            (conf if ok else unc).append(i)
        if hit(.786):
            deep.append(i)
    return conf, unc, deep


def fib_ext(B, tgt, stop=0.03, horizon=20):
    """收盤突破前 20 日高後，先到擴展目標或先跌 3%；同一天都碰到另計，不偏袒任何一邊。"""
    H, L, C = B["h"], B["l"], B["c"]
    ev = cluster([i for i in range(60, len(C)) if C[i] > max(H[i - 20:i])], 0)
    r = dict(events=len(ev), target=0, stop=0, same_day=0, neither=0, already=0)
    for i in ev:
        h, l = fib_up(B, i)
        t, s = l + tgt * (h - l), C[i] * (1 - stop)
        if C[i] >= t:
            r["already"] += 1
            continue
        for j in range(i + 1, min(i + horizon + 1, len(C))):
            a, b = H[j] >= t, L[j] <= s
            if a or b:
                r["same_day" if a and b else "target" if a else "stop"] += 1
                break
        else:
            r["neither"] += 1
    return r


# ---------------- PR #177 sweet ----------------
def zones(B, i, look=250, future=0):
    """sweetzone.js zonesOf 的移植：把第 i 根當最後一根。future>0＝故意偷看幾根，只用來量測偏差。"""
    H, L, C, V, n = B["h"], B["l"], B["c"], B["v"], i + 1
    atr = sum(max(H[k] - L[k], abs(H[k] - C[k - 1]), abs(L[k] - C[k - 1])) for k in range(n - 14, n)) / 14
    pts = []
    for k in range(max(5, n - look), min(n - 5 + future, len(C) - 5)):
        if H[k] == max(H[k - 5:k + 6]):
            pts.append(H[k])
        elif L[k] == min(L[k - 5:k + 6]):
            pts.append(L[k])
    pts.sort()
    cl = []
    for p in pts:
        if cl and p - cl[-1][-1] <= .5 * atr:
            cl[-1].append(p)
        else:
            cl.append([p])
    out = []
    for c in cl:
        lo, hi = c[0], c[-1]
        if hi - lo < .2 * atr:
            lo, hi = lo - .1 * atr, hi + .1 * atr
        out.append((lo, hi, (lo + hi) / 2, len(c)))
    return out


def sweet_events(B, future=0, look=250, mintouch=1, start=260, Z=None):
    """突破／回測守住／收破。區間用前一根收盤時已知的 swing。"""
    H, L, C = B["h"], B["l"], B["c"]
    brk, dn = [], []
    for i in range(start, len(C)):
        z = [q for q in (Z[i - 1] if Z else zones(B, i - 1, look, future)) if q[3] >= mintouch]
        up = [q for q in z if C[i - 1] <= q[1] < C[i]]
        if up:
            brk.append((i, max(up, key=lambda q: q[1])))
        if any(C[i - 1] >= q[0] > C[i] for q in z):
            dn.append(i)
    return brk, dn


def retests(B, brk, tol=0.003, win=5, strict=True):
    """突破後 win 根內：低點觸及上緣（容差 tol）且收盤守住中點。strict＝中途收破中點就作廢。"""
    out = []
    for i, q in brk:
        for j in range(i + 1, min(i + win + 1, len(B["c"]))):
            if B["l"][j] <= q[1] * (1 + tol) and B["c"][j] >= q[2]:
                out.append(j)
                break
            if strict and B["c"][j] < q[2]:
                break
    return sorted(set(out))


def pick(pairs, days):
    keep, seen, out = set(days), set(), []
    for p in pairs:
        if p[0] in keep and p[0] not in seen:
            seen.add(p[0])
            out.append(p)
    return out


# ---------------- 顯著性 ----------------
def perm_p(bench, ev, pool, n, sign=1, T=20000, seed=7):
    """同一年份內隨機抽同樣多天，均報酬 ≥ 實際的機率（控制多空年份差異）。"""
    rng, D = random.Random(seed), bench.B["d"]
    by, need = {}, {}
    for i in pool:
        if (r := bench.ret(i, n)) is not None:
            by.setdefault(D[i][:4], []).append(sign * r)
    ev = [i for i in ev if bench.ret(i, n) is not None]
    for i in ev:
        need[D[i][:4]] = need.get(D[i][:4], 0) + 1
    real = sum(sign * bench.ret(i, n) for i in ev)
    hit = sum(sum(sum(rng.sample(by[y], k)) for y, k in need.items()) >= real for _ in range(T))
    return round((hit + 1) / (T + 1), 3)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--until", default="2026-12-21")
    ap.add_argument("--json")
    a = ap.parse_args()
    B = load(a.until)
    step, rolls = rolled_steps(B, contracts(a.until))
    T, N, C, res = Bench(B, step), len(B["c"]), B["c"], {}
    print(f"資料 {B['d'][0]}~{B['d'][-1]} 共 {N} 根，sha256[:16]={B['sha']}，主力月份切換 {rolls} 次，成本 {COST}%")

    def row(name, ev, sign=1, modes=("close",)):
        for mode in modes:
            for n in (5, 20):
                s = {k: T.stat(ev, n, sign, mode, f) for k, f in SEGS.items()}
                res[f"{name}|{mode}|{n}"] = s
                tag = {"close": "", "open": "〔隔日開盤進場〕", "roll": "〔還原換月〕"}[mode]
                print(f"{name}{tag} {n}日：" + "｜".join(f"{k} {fmt(v)}" for k, v in s.items()))

    ALL3 = ("close", "open", "roll")
    days = list(range(60, N))
    above = [i for i in days if C[i] > sma(C, i, 50)]
    print("\n== 基準 ==")
    row("任意一天", days, modes=ALL3)
    row("站上50日線", above, modes=ALL3)

    print("\n== PR #178 斐波 ==")
    for band in ("ui", "text"):
        conf, unc, deep = fib_events(B, band)
        for g in (0, 1, 5):
            row(f"確認組[{band}] 去重{g}", cluster(conf, g), modes=ALL3 if g == 5 else ("close",))
        row(f"確認組[{band}] 去重20", cluster(conf, 20), modes=ALL3)
        row(f"未確認[{band}] 去重5", cluster(unc, 5))
        row(f"未確認[{band}] 去重20", cluster(unc, 20))
        row(f"0.786[{band}] 去重5", cluster(deep, 5))
    for g in (0, 1, 3, 5, 10, 15, 20, 30):
        for fn in (cluster, cooldown):
            ev = fn(fib_events(B)[0], g)
            p5, p20 = (perm_p(T, ev, above, n) for n in (5, 20))
            res[f"p_fib_{fn.__name__}{g}"] = [p5, p20]
            print(f"確認組[ui] {fn.__name__}{g}：5日 {fmt(T.stat(ev, 5))} p={p5}；20日 {fmt(T.stat(ev, 20))} p={p20}（對照同年份站上50日線隨機日）")
    nofilter = fib_events(B, minleg=0)[0]
    print(f"網站卡片沒有「波段>3%」過濾：未過濾 {len(nofilter)} 天 vs 過濾 {len(fib_events(B)[0])} 天")
    for t in (1.272, 1.618, 2.0):
        res[f"ext_{t}"] = r = fib_ext(B, t)
        print(f"擴展 {t}：{r}")
    dn = [i for i in days if fib_detail(B, i)[0] == "down"]
    res["detail_down_days"] = [len(dn), len(days)]
    h, l = fib_up(B, N - 1)
    k, h2, l2 = fib_detail(B, N - 1)
    both = lambda q: (round(h - q * (h - l)), round(h2 - q * (h2 - l2) if k == "up" else l2 + q * (h2 - l2)))
    print(f"詳情頁改用跌段 {len(dn)}/{len(days)} 天（{100 * len(dn) / len(days):.0f}%）；"
          f"{B['d'][-1]} 卡片/詳情：" + "、".join(f"{q}={both(q)[0]:,}/{both(q)[1]:,}" for q in (.382, .5, .618, .786)))
    jump = [i for i in range(61, N) if fib_up(B, i) != fib_up(B, i - 1)]
    big = [i for i in jump if abs((lambda x, y: (x[0] - .618 * (x[0] - x[1])) / (y[0] - .618 * (y[0] - y[1])) - 1)
                                  (fib_up(B, i), fib_up(B, i - 1))) > .01]
    res["anchor_jump"] = [len(jump), len(big)]
    print(f"卡片錨點隔日改變 {len(jump)} 天；其中 0.618 價位一天跳超過 1% 的有 {len(big)} 天（{100 * len(big) / len(days):.0f}%）")

    print("\n== PR #177 sweet ==")
    for fut, tag in ((0, "不偷看"), (5, "偷看5根")):
        Z = {i: zones(B, i, 250, fut) for i in range(259, N)}
        brk, dnb = sweet_events(B, fut, Z=Z)
        b5 = pick(brk, cooldown(sorted({i for i, _ in brk}), 5))
        modes = ALL3 if fut == 0 else ("close",)
        row(f"突破追價[{tag}]", [i for i, _ in b5], modes=modes)
        rt = retests(B, b5)
        row(f"回測守住[{tag}]", rt, modes=modes)
        row(f"回測守住[{tag}] 20日不重疊", cooldown(rt, 19))
        row(f"收破做空[{tag}]", cooldown(dnb, 5), -1, modes=modes)
        if fut == 0:
            for n in (5, 20):
                res[f"p_sweet_{n}"] = p = perm_p(T, rt, list(range(260, N)), n)
                print(f"回測守住 vs 同年份隨機日 {n}日 p={p}")
            full = Z

    # 網站卡片：今天的區間回頭判斷近 10 根有沒有突破，區間可能用到突破當時還不知道的 swing
    lab = late = 0
    for e in range(270, N):
        z = zones(B, e)
        dnz = [q for q in z if q[2] <= C[e]]
        if not dnz:
            continue
        q = max(dnz, key=lambda x: x[2])
        hits = [i for i in range(e - 9, e + 1) if C[i - 1] <= q[1] < C[i]]
        if hits:
            lab += 1
            i = hits[-1]
            late += not any(C[i - 1] <= x[1] < C[i] for x in full[i - 1])
    res["ui_relabel"] = [late, lab]
    print(f"卡片顯示突破類狀態 {lab} 天，其中 {late} 天（{100 * late / lab:.0f}%）的突破在當時用已知區間看不到（事後才成立）")

    print("\n== 對帳：哪些規格組合能重現原數字 ==")
    # 只為找出定義差異，不是挑參數；結果不得當成採用依據
    best = []
    for band in ("ui", "text"):
        for leg in (0, .03, .05):
            for trend in (True, False):
                ev = fib_events(B, band, leg, trend)[0]
                for fn in (cluster, cooldown):
                    for g in (0, 1, 3, 5, 10, 20):
                        x = fn(ev, g)
                        s5, s20 = T.stat(x, 5), T.stat(x, 20)
                        d = abs(s5["n"] - 28) / 28 + abs(s5["win"] - 79) / 10 + abs(s5["avg"] - 1.23) + abs(s20["avg"] - 1.54)
                        best.append((round(d, 2), f"{band} 波段>{leg:.0%} 50日線={trend} {fn.__name__}{g}：5日 {fmt(s5)}；20日 {fmt(s20)}"))
    best.sort()
    print("斐波確認組（目標 n=28 勝79% +1.23%；20日 +1.54%），144 組裡最接近的 3 組：")
    for b in best[:3]:
        print("  距離", *b)
    best2 = []
    for look in (120, 250, 5000):
        Z = {i: zones(B, i, look) for i in range(119, N)}
        for mt in (1, 2, 3):
            for start in (120, 260):
                brk, dnb = sweet_events(B, look=look, mintouch=mt, start=start, Z=Z)
                for g in (0, 5, 10, 20):
                    b = pick(brk, cooldown(sorted({i for i, _ in brk}), g))
                    r = retests(B, b)
                    sb, sr = T.stat([i for i, _ in b], 20), T.stat(r, 20)
                    sv = T.stat(r, 20, seg=SEGS[">=2024"])
                    sd = T.stat(cooldown(dnb, g), 20, -1)
                    if not (sr["n"] and sv["n"]):
                        continue
                    d = abs(sb["n"] - 85) / 85 + abs(sr["n"] - 51) / 51 + abs(sd["n"] - 54) / 54 + abs(sb["avg"] - 1.07) + abs(sv["avg"] - 5.05)
                    best2.append((round(d, 2), f"回看{look} 觸碰>={mt} 起點{start} 冷卻{g}：突破 {fmt(sb)}；回測 {fmt(sr)}；回測2024起 {fmt(sv)}；收破空 {fmt(sd)}"))
    best2.sort()
    print(f"sweet（目標 突破85次+1.07%；回測51次、2024起17次勝76%+5.05%；收破54次-0.83%），{len(best2)} 組裡最接近的 3 組：")
    for b in best2[:3]:
        print("  距離", *b)
    res["closest_fib"], res["closest_sweet"] = best[:3], best2[:3]
    if a.json:
        json.dump(dict(data=dict(first=B["d"][0], last=B["d"][-1], n=N, sha=B["sha"], rolls=rolls), results=res),
                  open(a.json, "w", encoding="utf-8"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
