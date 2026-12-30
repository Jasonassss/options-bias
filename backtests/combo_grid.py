#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""指標組合 × 參數網格 × 並排比較 × 穩健性測試（使用者 2026-12-30：把 vectorbt-backtesting-skills 接進指標組合回測流程）。

方法參考 https://github.com/marketcalls/vectorbt-backtesting-skills（MIT；optimize、strategy-compare、robustness-testing、walk-forward），
程式自己寫：改用本站資料、台指成本，評分改成「準度」＝比同位置沒亮的日子多命中幾個百分點（口徑同 combo_chip.py），不用總報酬挑參數。

流程（先寫死再跑）
1. 網格：每個指標數組參數；單獨、兩兩、三項（組合至少含一項非價格指標）AND；中繼／反轉預警 × 多／空都測。
2. 選參數：只看建模段。分數＝同位置效果 × 段數縮減 段/(段+10)，再和相鄰參數平均（挑平台、不挑尖峰）；建模段要 ≥10 段。
3. 並排比較：每季往前滾動，只用當季以前（再扣 10 天，避免結果重疊）的資料選，到當季結算。比較單獨／組合 × 預設／網格最高點／網格平台／平台＋穩健。
4. 驗證：前 60% 建模、後 40% 驗證；驗證段位移置換 p（每種位移各用一次，不重複抽），全部候選一起 BH（q=0.10）。
5. 穩健性：相鄰參數 ≥80% 有效、價格加 0.1% 雜訊 ≥70% 有效且效果保留一半、晚 1／2 天仍有效、半年分段 ≥70% 有效、整段重抽 5% 下界 >0。
6. 分級：good＝BH 過＋全期 ≥20 段＋≥2 年度一致＋穩健性適用項目全過；watch＝驗證 p<0.10 且效果為正；其餘 bad。
7. 持續優化：凍結名單只增不換，用凍結日之後的新資料結算；新樣本滿 20 段且贏對照才標「可提案」。
8. 挑戰者：對正在推播的組合（combo_chip.json good 或 keep_push），每週拿「同組換參數、減一項、換一項、單獨一項」逐季樣本外對打；
   贏得夠明顯才標「建議換」，由人決定，不自動改推播規則。
只寫 docs/data/combo_grid.json。不進燈號、不推播（推播程式不讀這個檔）。

用法：python backtests/combo_grid.py weekly     # 全跑＋更新凍結名單（weekly.yml 每週六）
      python backtests/combo_grid.py selftest   # 沒偷看未來、預設參數和 combo_chip 一致、正負控制
      python backtests/combo_grid.py crosscheck # 用 VectorBT 獨立重算損益（需 pip install vectorbt）
新指標：在 families() 加一筆（狀態 +1／−1／0／nan＋參數網格），就會自動做單獨、兩兩、三項。
"""
import datetime as dt, itertools, json, os, sys
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "backtests"))
import combo_chip as cc  # noqa: E402
import combo_search as cs  # noqa: E402
import trend_cont as tc  # noqa: E402

OUT = os.path.join(ROOT, "docs/data/combo_grid.json")
H, MIN_EP, SHRINK, SPLIT, SEED, TOP = cc.H, 10, 10, .6, 30, 10
CASES = [("cont", 1), ("cont", -1), ("rev", 1), ("rev", -1)]
nan = np.nan


# ---------- 指標與參數網格 ----------
def sgn(x):
    return np.where(np.isnan(x), nan, np.sign(x))


def pctl(v, w=250, mn=120):
    """同 trend_cont.pctl：近 w 日（不含當天）百分位。"""
    v = np.asarray(v, float); P = np.concatenate([np.full(w, nan), v])
    W = np.lib.stride_tricks.sliding_window_view(P, w)[:len(v)]
    k = (~np.isnan(W)).sum(1)
    with np.errstate(invalid="ignore"):
        o = (W < v[:, None]).sum(1) / np.maximum(k, 1)
    return np.where(np.isnan(v) | (k < mn), nan, o)


def tail(p, q, hi, lo):
    return np.where(np.isnan(p), nan, np.where(p > 1 - q, hi, np.where(p < q, lo, 0.)))


def lagdiff(v, k):
    o = np.full(len(v), nan); o[k:] = v[k:] - v[:-k]
    return o


def rsum(v, k):
    o = np.full(len(v), nan); o[k - 1:] = np.lib.stride_tricks.sliding_window_view(v, k).sum(1)
    return o


def price_families(K):
    h, l, c = (np.array(K[k], float) for k in "hlc"); v = np.array([x or 0 for x in K["v"]], float); n = len(c); t = np.arange(n)
    ma = {k: cs.sma(c, k) for k in (5, 10, 20, 40, 60, 120, 200, 240)}

    def kd(m):
        a, b, o = 50., 50., np.full(n, nan)
        for i in range(n):
            lo, hi = l[max(0, i - m + 1):i + 1].min(), h[max(0, i - m + 1):i + 1].max()
            a = a * 2 / 3 + ((c[i] - lo) / (hi - lo) * 100 if hi > lo else 50) / 3; b = b * 2 / 3 + a / 3
            if i >= max(20, m): o[i] = 1 if a > b else -1
        return o

    def macd(p):
        d = cs.ema(c, p[0]) - cs.ema(c, p[1])
        return np.where(t < p[1] + 9, nan, np.sign(d - cs.ema(d, 9)))

    def rsi(m):
        g = b = 0.; o = np.full(n, nan)
        for i in range(1, n):
            x = c[i] - c[i - 1]
            if i <= m: g += max(x, 0) / m; b += max(-x, 0) / m
            else: g = (g * (m - 1) + max(x, 0)) / m; b = (b * (m - 1) + max(-x, 0)) / m
            if i >= m: o[i] = 100 - 100 / (1 + g / b) if b else 100
        return o
    R = {m: rsi(m) for m in (7, 14, 21)}
    VD = {m: pctl(c / (rsum(c * v, m) / np.maximum(rsum(v, m), 1)) - 1) for m in (10, 20, 40)}
    lv = lambda x, a: np.where(np.isnan(x), nan, np.where(x > a, 1., np.where(x < 100 - a, -1., 0.)))  # noqa: E731
    return {
        "kd": fam("KD", 1, [("天數", (5, 9, 14, 21))], (9,), kd),
        "macd_h": fam("MACD 柱", 1, [("快慢線", ((8, 17), (12, 26), (19, 39)))], ((12, 26),), macd),
        "rsi": fam("RSI", 1, [("天數", (7, 14, 21)), ("門檻", (55, 60, 65))], (14, 60), lambda m, a: lv(R[m], a)),
        "ma_x": fam("短均線在長均線上／下", 1, [("短", (5, 10, 20)), ("長", (20, 40, 60))], (5, 20), lambda a, b: sgn(ma[a] - ma[b]) if a < b else None),
        "ma_env": fam("收盤在長期均線上／下", 1, [("天數", (120, 200, 240))], (200,), lambda a: sgn(c - ma[a])),
        "vwap_dev": fam("成交量均價偏離（反向）", 1, [("天數", (10, 20, 40)), ("極端比例", (.1, .2, .3))], (20, .1), lambda m, q: tail(VD[m], q, -1, 1)),
    }


def fam(name, price, dims, default, f):
    shape = [len(d[1]) for d in dims]; V = {}
    for ix in itertools.product(*map(range, shape)):
        p = tuple(d[1][i] for d, i in zip(dims, ix)); s = f(*p)
        if s is not None: V[ix] = (p, np.asarray(s, float))
    return {"name": name, "price": bool(price), "dims": [d[0] for d in dims], "V": V,
            "default": next(k for k, x in V.items() if x[0] == tuple(default))}


def level_families(K, cache):
    """用到收盤價的非價格指標（雜訊測試時要跟著重算）。"""
    D, C = K["d"], list(K["c"]); num = lambda s: np.array([nan if x is None else x for x in s], float)  # noqa: E731
    return {"wall": fam("突破未平倉壓力牆／跌破支撐牆", 0, [], (), lambda: num(tc.wall_states(D, C, cache))),
            "f_cost": fam("收盤在外資期貨成本線上／下", 0, [], (), lambda: num(cc.foreign_cost(D, C, cache)))}


def chip_families(K, cache):
    D = K["d"]; get = lambda m: np.array([nan if m.get(d) is None else m[d] for d in D], float)  # noqa: E731
    rat, net = tc.foreign(cache); fo, io_ = tc.opt_bias(cache); inst = tc.inst_fut_net(cache); cst = tc.chip_states(D, cache)
    fs, fo, net = get(tc.foreign_spot(cache)), get(fo), get(net)
    pr, pp = pctl(get(rat)), pctl(get(tc.pcr_oi(cache)), mn=60)
    pm, pt = pctl(get(tc.retail(cache))), pctl(get(tc.retail(cache, "inst_TMF", "fut_TMF", "TMF")))
    ch = np.array([[nan if x is None else x for x in cst[k]] for k in ("f_fut5", "i_fut5", "f_opt", "i_opt", "f_spot5", "retail")], float)

    def agree(k):
        up, dn = (ch == 1).sum(0), (ch == -1).sum(0)
        return np.where((~np.isnan(ch)).sum(0) < 4, nan, np.where((up >= k) & (up > dn), 1., np.where((dn >= k) & (dn > up), -1., 0.)))
    Q, N = [("極端比例", (.1, .2, .3))], [("天數", (3, 5, 10))]
    return {
        "f_ratio": fam("外資台指期多空比 近一年高／低", 0, Q, (.1,), lambda q: tail(pr, q, 1, -1)),
        "pcr": fam("P/C 未平倉 近一年高／低", 0, Q, (.2,), lambda q: tail(pp, q, 1, -1)),
        "retail_mtx": fam("小台散戶（反向）", 0, Q, (.1,), lambda q: tail(pm, q, -1, 1)),
        "retail_tmf": fam("微台散戶（反向）", 0, Q, (.1,), lambda q: tail(pt, q, -1, 1)),
        "f_opt": fam("外資選擇權偏向", 0, [], (), lambda: sgn(fo)),
        "f_opt_d": fam("外資選擇權偏向變化", 0, N, (5,), lambda k: sgn(lagdiff(fo, k))),
        "f_fut_d": fam("外資期貨淨單變化", 0, N, (5,), lambda k: sgn(lagdiff(net, k))),
        "f_spot_d": fam("外資現貨累計買賣超", 0, N, (5,), lambda k: sgn(rsum(fs, k))),
        "chip4": fam("法人籌碼 N 項同向（共 6 項）", 0, [("項數", (3, 4, 5))], (4,), agree),
    }


def families(K, cache):
    return {**price_families(K), **level_families(K, cache), **chip_families(K, cache)}


def load():
    K = json.load(open(os.path.join(ROOT, "docs/data/kline_d.json"), encoding="utf-8"))
    return K, families(K, os.path.join(ROOT, "cache"))


# ---------- 評分 ----------
class Case:
    """一種用途＋方向的結果標籤；score() 一次算整批訊號的同位置效果，口徑同 combo_chip.test。"""

    def __init__(self, K, use, side):
        self.fr = cc.Frame(K["d"], K["h"], K["l"], K["c"], use, side); self.use, self.side = use, side

    def score(self, X, idx):
        """X：bool [B, 全部日子]；idx：可用日子。回傳 n、ep、hit、hit_o、eff（百分點，算不出為 nan）。"""
        y, cel = self.fr.y[idx].astype(np.float32), self.fr.cell[idx]; A = X[:, idx].astype(np.float32); n = len(idx)
        _, inv, cnt = np.unique(cel, return_inverse=True, return_counts=True); M = np.zeros((n, len(cnt)), np.float32)
        M[np.arange(n), inv] = cnt[inv] >= 4
        an, ay = A @ M, (A * y) @ M; cn, cy = M.sum(0) - an, y @ M - ay; ok = (an > 0) & (cn > 0)
        w = np.where(ok, an, 0)
        eff = (np.where(ok, ay / np.maximum(an, 1) - cy / np.maximum(cn, 1), 0) * w).sum(1) / np.maximum(w.sum(1), 1)
        k, hy = A.sum(1), A @ y
        with np.errstate(invalid="ignore", divide="ignore"):
            hit, hit_o = hy / k, (y.sum() - hy) / (n - k)
        # 段：離上一段起點超過 5 天才算新的一段（同 combo_chip.test）
        T = X.shape[1]; lit = np.zeros((len(X), T + 7), bool); lit[:, idx] = X[:, idx]; at = np.where(lit, np.arange(T + 7), T)
        nxt = np.minimum(np.minimum.accumulate(at[:, ::-1], 1)[:, ::-1], T); pos, ep, z = nxt[:, 0], np.zeros(len(X), int), np.arange(len(X))
        while (pos < T).any(): ep += pos < T; pos = nxt[z, np.minimum(pos + 6, T)]
        return {"n": k.astype(int), "ep": ep, "hit": hit * 100, "hit_o": hit_o * 100,
                "eff": np.where((k >= 8) & (n - k >= 8), eff * 100, nan)}


class Grid:
    """一組指標（1～3 個）的全部參數組合。"""

    def __init__(self, F, keys, only_default=False):
        self.keys = keys; L = [[F[k]["default"]] if only_default else sorted(F[k]["V"]) for k in keys]
        self.pt = list(itertools.product(*L)); at = {p: i for i, p in enumerate(self.pt)}
        self.default = at[tuple(F[k]["default"] for k in keys)]
        self.nb = []
        for p in self.pt:       # 相鄰＝只有一個參數差一格
            o = []
            for a, ix in enumerate(p):
                for b in range(len(ix)):
                    for s in (-1, 1):
                        q = p[:a] + (ix[:b] + (ix[b] + s,) + ix[b + 1:],) + p[a + 1:]
                        if q in at: o.append(at[q])
            self.nb.append(o)
        self.have = np.all([~np.isnan(x[1]) for k in keys for x in F[k]["V"].values()], axis=0)   # 各參數用同一批日子比
        self.sel = {k: np.array([L[a].index(p[a]) for p in self.pt]) for a, k in enumerate(keys)}
        self.raw = {k: np.array([F[k]["V"][ix][1] for ix in L[a]]) for a, k in enumerate(keys)}

    def masks(self, side):
        X = None
        for k in self.keys:
            m = (self.raw[k] == side)[self.sel[k]]; X = m if X is None else X & m
        return X

    def plateau(self, s):
        return np.array([np.mean([s[i]] + [s[j] for j in o]) for i, o in enumerate(self.nb)])


def keysets(F, kmax=3):
    ks = list(F); out = [(k,) for k in ks]
    for r in range(2, kmax + 1):
        out += [c for c in itertools.combinations(ks, r) if any(not F[k]["price"] for k in c)]
    return out


def point_score(r):
    return np.where((r["ep"] >= MIN_EP) & ~np.isnan(r["eff"]), np.nan_to_num(r["eff"]) * r["ep"] / (r["ep"] + SHRINK), 0.)


def delayed(X, k):
    o = np.zeros_like(X); o[:, k:] = X[:, :-k]
    return o


def exact(fr, x, idx):
    """每種位移剛好用一次（79 天只有 59 種，p 最小約 0.017）。"""
    return cc.test(fr, x, idx, 10 ** 9, None)


def nb_share(g, i, eff):
    v = [eff[j] for j in g.nb[i] if not np.isnan(eff[j])]
    return float(np.mean(np.array(v) > 0)) if v else None


def quick_robust(c, g, X, i, r, tr):
    """建模段內就能算的穩健性（並排比較用，不看樣本外）。"""
    s = nb_share(g, i, r["eff"])
    if s is not None and s < .8: return False
    if any(not c.score(delayed(X[i:i + 1], d), tr)["eff"][0] > 0 for d in (1, 2)): return False
    a, b = np.array_split(tr, 2)
    return all(c.score(X[i:i + 1], z)["eff"][0] > 0 for z in (a, b))


# ---------- 並排比較（逐季往前滾動） ----------
METHODS = ["單獨・預設參數", "單獨・網格平台", "組合・預設參數", "組合・網格最高點", "組合・網格平台", "組合・平台＋穩健"]


def quarter_lift(c, x, ok, te, t0):
    """一季的亮燈日 [(命中, 對照)]；整季都亮或都沒亮回 []。"""
    on, off = te[x[te]], te[~x[te]]
    if not len(on) or len(off) < 3: return []       # 整季都亮就沒有同期對照，不計
    past = ok[(ok + H < t0) & ~x[ok]]
    if not len(past): return []

    def exp(i):                                     # 建模段裡同位置沒亮的命中率
        z = past[c.fr.cell[past] == c.fr.cell[i]]
        return float(c.fr.y[z if len(z) >= 4 else past].mean())
    drift = float(np.mean([c.fr.y[i] - exp(i) for i in off]))   # 同一季沒亮的日子也變好／變差多少，要扣掉
    return [(float(c.fr.y[i]), exp(i) + drift) for i in on]


def walk_forward(K, F, sets, start="2025-07-01"):
    D = np.array(K["d"]); n = len(D); C = {x: Case(K, *x) for x in CASES}; G = {k: Grid(F, k) for k in sets}
    q = lambda d: f"{d[:4]}Q{(int(d[5:7]) + 2) // 3}"  # noqa: E731
    qs = sorted({q(d) for d in D[:n - H] if d >= start}); Q = np.array([q(d) for d in D]); folds, pool = [], {m: [] for m in METHODS}
    for Y in qs:
        t0 = int(np.where(Q == Y)[0][0]); book = {m: [] for m in METHODS}
        for key, g in G.items():
            for case in CASES:
                c = C[case]; ok = np.where(g.have & c.fr.trend)[0]; tr, te = ok[ok + H < t0], ok[Q[ok] == Y]
                if len(tr) < 60 or len(te) < 3: continue
                X = g.masks(c.side); r = c.score(X, tr); s = point_score(r); pl = g.plateau(s); one = len(key) == 1
                pick = {METHODS[0 if one else 2]: (s[g.default], g.default), METHODS[1 if one else 4]: (pl.max(), int(pl.argmax()))}
                if not one:
                    pick[METHODS[3]] = (s.max(), int(s.argmax())); b = int(pl.argmax())
                    if pl[b] > 0 and quick_robust(c, g, X, b, r, tr): pick[METHODS[5]] = (pl[b], b)
                for m, (v, i) in pick.items():
                    if v > 0: book[m].append((float(v), case, X[i], ok, te, float(r["eff"][i])))
        row = {"q": Y}
        for m, L in book.items():
            got = []
            for v, case, x, ok, te, tre in sorted(L, key=lambda z: -z[0])[:TOP]:
                got += [(a, b, tre) for a, b in quarter_lift(C[case], x, ok, te, t0)]
            a = np.array(got).reshape(-1, 3); pool[m].append(a)
            row[m] = {"n": len(a), "lift": round(float((a[:, 0] - a[:, 1]).mean()) * 100, 1) if len(a) else None}
        folds.append(row)
    g_ = np.random.default_rng(SEED); res = {}
    for m, P in pool.items():
        a = np.concatenate(P); P = [p for p in P if len(p)]
        if not len(a): res[m] = {"n": 0}; continue
        lf = a[:, 0] - a[:, 1]; ql = np.array([(p[:, 0] - p[:, 1]).mean() for p in P]) * 100
        bt = [ql[g_.integers(0, len(ql), len(ql))].mean() for _ in range(2000)]
        res[m] = {"n": len(a), "hit": round(float(a[:, 0].mean()) * 100, 1), "base": round(float(a[:, 1].mean()) * 100, 1), "lift": round(float(lf.mean()) * 100, 1),
                  "train_lift": round(float(a[:, 2].mean()), 1), "q_mean": round(float(ql.mean()), 1), "q_pos": int((ql > 0).sum()), "q": len(ql),
                  "ci80": [round(float(np.quantile(bt, z)), 1) for z in (.1, .9)]}
    return {"from": qs[0], "to": qs[-1], "top": TOP, "results": res, "folds": folds,
            "note": "每季各方法取建模段分數前 10 名；對照＝同一季沒亮的日子，並校正離高低點的位置差；80% 區間以季重抽，季數少只供參考"}


# ---------- 挑戰者（正在推播的組合 vs 換參數／減一項／換一項／單獨） ----------
CC2GRID = {"ma5_20": "ma_x", "ma200": "ma_env"}      # combo_chip 的指標名 → 這裡的指標名，其餘同名


def rivals(F, inc):
    """和現行組合至少共用 k-1 項的組合，加上每一項單獨；三項以內，組合至少含一項非價格指標。"""
    s = set(inc); return [k for k in keysets(F) if set(k) == s or (len(k) == 1 and k[0] in s) or (len(k) > 1 and len(k) <= len(s) and len(s & set(k)) >= len(s) - 1)]


def best_rival(F, G, c, end):
    """只用 end 之前的資料選一組：建模段平台分數最高、通過快速穩健性的。"""
    L = []
    for key, g in G.items():
        ok = np.where(g.have & c.fr.trend)[0]; tr = ok[ok + H < end]
        if len(tr) < 60: continue
        X = g.masks(c.side); r = c.score(X, tr); pl = g.plateau(point_score(r)); i = int(pl.argmax())
        if pl[i] > 0: L.append((float(pl[i]), key, i, X, r, tr, ok))
    for v, key, i, X, r, tr, ok in sorted(L, key=lambda z: -z[0]):
        if quick_robust(c, G[key], X, i, r, tr): return key, i, X[i], ok
    return None


def challenge(K, F, w, start="2025-01-01"):
    inc = tuple(CC2GRID.get(k, k) for k in w["combo"])
    if any(k not in F for k in inc): return None
    inc = tuple(k for k in F if k in inc); c = Case(K, w["use"], w["side"]); G = {k: Grid(F, k) for k in rivals(F, inc)}
    D = np.array(K["d"]); n = len(D); q = np.array([f"{d[:4]}Q{(int(d[5:7]) + 2) // 3}" for d in D]); g0 = G[inc]; x0 = g0.masks(c.side)[g0.default]; ok0 = np.where(g0.have & c.fr.trend)[0]
    qs, A = [], {"現行": [], "挑戰者": []}
    for Y in sorted({z for z, d in zip(q[:n - H], D) if d >= start}):
        t0 = int(np.where(q == Y)[0][0]); b = best_rival(F, G, c, t0); row = {"q": Y}
        for nm, x, ok in [("現行", x0, ok0)] + ([("挑戰者", b[2], b[3])] if b else []):
            te = ok[(q[ok] == Y) & (ok + H < n)]; a = quarter_lift(c, x, ok, te, t0); hits = int(c.fr.y[te].sum())
            A[nm] += a; row[nm] = {"n": len(a), "lift": round(float(np.mean([u - v for u, v in a])) * 100, 1) if a else None, "catch": [int(c.fr.y[te[x[te]]].sum()), hits]}
        if b: row["pick"] = param_label(F, b[0], G[b[0]].pt[b[1]], c.side)
        qs.append(row)
    dif = np.array([r["挑戰者"]["lift"] - r["現行"]["lift"] for r in qs if (r.get("挑戰者") or {}).get("lift") is not None and r["現行"]["lift"] is not None])
    rng = np.random.default_rng(SEED); ci = [round(float(np.quantile([dif[rng.integers(0, len(dif), len(dif))].mean() for _ in range(2000)], z)), 1) for z in (.1, .9)] if len(dif) else None
    tot = {}
    for nm, a in A.items():
        cat = [r[nm]["catch"] for r in qs if nm in r]; h, t = sum(z[0] for z in cat), sum(z[1] for z in cat)
        tot[nm] = {"n": len(a), "hit": round(float(np.mean([u for u, _ in a])) * 100, 1) if a else None, "lift": round(float(np.mean([u - v for u, v in a])) * 100, 1) if a else None, "catch_pct": round(h / t * 100) if t else None}
    b = best_rival(F, G, c, n); now = None
    if b: now = {"keys": list(b[0]), "params": [list(map(int, z)) for z in G[b[0]].pt[b[1]]], "name": param_label(F, b[0], G[b[0]].pt[b[1]], c.side)}
    win = len(dif) >= 6 and ci[0] > 0
    return {"name": w["name"], "use": w["use"], "side": w["side"], "incumbent": list(inc), "rivals": len(G), "quarters": qs, "total": tot, "diff": {"q": len(dif), "mean": round(float(dif.mean()), 1) if len(dif) else None, "ci80": ci}, "now": now,
            "verdict": "挑戰者明顯較準，建議換（仍要人工決定）" if win else f"可比的季數不到 6 季（現在 {len(dif)} 季），維持現行" if len(dif) < 6 else "挑戰者沒有明顯較準，維持現行"}


def challengers(K, F, old, path=None):
    """挑戰者換人時追加一筆凍結（不刪舊的），之後只用凍結日後的新資料和現行組合比。"""
    path = path or os.path.join(ROOT, "docs/data/combo_chip.json")
    if not os.path.exists(path): return []
    prev = {(o["name"], o["use"], o["side"]): o.get("frozen", []) for o in old}; out = []
    for w in json.load(open(path, encoding="utf-8"))["rows"]:
        if w["grade"] != "good" and not w.get("keep_push"): continue
        r = challenge(K, F, w)
        if not r: continue
        W = prev.get((r["name"], r["use"], r["side"]), []); base = {"use": r["use"], "side": r["side"], "grade": "watch"}
        if not W: W = [{**base, "role": "現行", "name": r["name"], "keys": r["incumbent"], "params": [list(map(int, F[k]["default"])) for k in r["incumbent"]], "frozen_on": K["d"][-1]}]
        if r["now"] and len(W) < 11 and all((z["keys"], z["params"]) != (r["now"]["keys"], r["now"]["params"]) for z in W):
            W.append({**base, "role": "挑戰者", **r["now"], "frozen_on": K["d"][-1]})
        r["frozen"] = forward(K, F, W); out.append(r)
    return out


# ---------- 穩健性 ----------
def noise_families(K, cache, base, runs=30, pct=.001):
    rng = np.random.default_rng(SEED); out = []
    for _ in range(runs):
        e = lambda: 1 + rng.normal(0, pct, len(K["d"]))  # noqa: E731
        c = np.array(K["c"], float) * e(); h = np.maximum(np.array(K["h"], float) * e(), c); l = np.minimum(np.array(K["l"], float) * e(), c)
        k = {**K, "c": c.tolist(), "h": h.tolist(), "l": l.tolist()}; out.append({**base, **price_families(k), **level_families(k, cache)})
    return out


def boot_low(c, x, idx, T=2000):
    """整段（連續亮燈算同一段，中斷 >5 天才算新的，比一般段數嚴格）重抽：命中減同位置對照的 5% 下界，百分點。"""
    on, off = idx[x[idx]], idx[~x[idx]]; seg, last = [], -99
    for i in on:
        z = off[c.fr.cell[off] == c.fr.cell[i]]
        if i - last > 5: seg.append([])
        last = i
        if len(z): seg[-1].append(float(c.fr.y[i]) - float(c.fr.y[z].mean()))
    s = np.array([[sum(v), len(v)] for v in seg if v]); rng = np.random.default_rng(SEED)
    if len(s) < 5: return None
    t = s[rng.integers(0, len(s), (T, len(s)))].sum(1)
    return round(float(np.quantile(t[:, 0] / t[:, 1], .05)) * 100, 1)


def robustness(K, c, g, i, NF):
    ok = np.where(g.have & c.fr.trend)[0]; X = g.masks(c.side); r = c.score(X, ok); x = X[i:i + 1]; e0 = float(r["eff"][i]); T = {}
    s = nb_share(g, i, r["eff"]); T["相鄰參數"] = [None if s is None else round(s * 100), None if s is None else s >= .8]
    d = [float(c.score(delayed(x, k), ok)["eff"][0]) for k in (1, 2)]; T["晚1／2天"] = [[round(v, 1) for v in d], all(v > 0 for v in d)]
    D = K["d"]; per = {}
    for t in ok: per.setdefault(D[t][:4] + ("上" if D[t][5:7] <= "06" else "下"), []).append(t)
    z = []
    for ix in per.values():
        ix = np.array(ix); a, b = ix[x[0, ix]], ix[~x[0, ix]]
        if len(a) >= 3 and len(b) >= 3: z.append(c.fr.y[a].mean() > c.fr.y[b].mean())
    T["半年分段"] = [f"{sum(z)}/{len(z)}", bool(np.mean(z) >= .7) if len(z) >= 3 else None]
    lo = boot_low(c, x[0], ok); T["整段重抽下界"] = [lo, None if lo is None else lo > 0]
    if NF and any(k in ("wall", "f_cost") or f["price"] for k, f in ((k, NF[0][k]) for k in g.keys)):
        v = []
        for F in NF:
            m = np.ones(len(D), bool)
            for k, ix in zip(g.keys, g.pt[i]): m &= F[k]["V"][ix][1] == c.side
            v.append(float(c.score(m[None], ok)["eff"][0]))
        v = np.nan_to_num(np.array(v)); T["價格雜訊"] = [[round(float((v > 0).mean()) * 100), round(float(v.mean()), 1)], bool((v > 0).mean() >= .7 and v.mean() >= e0 / 2)]
    else: T["價格雜訊"] = [None, None]
    use = [b for _, b in T.values() if b is not None]
    return {"tests": T, "pass": sum(use), "of": len(use), "ok": len(use) >= 3 and all(use)}


# ---------- 全量搜尋 ----------
def param_label(F, keys, p, side):
    o = []
    for k, ix in zip(keys, p):
        f = F[k]; v = f["V"][ix][0]; show = lambda z: "/".join(map(str, z)) if isinstance(z, tuple) else f"{z:.0%}" if isinstance(z, float) else str(z)  # noqa: E731
        o.append(f["name"] + (f"〔{'、'.join(d + show(z) for d, z in zip(f['dims'], v))}〕" if v else ""))
    return "＋".join(o) + ("（偏多側）" if side > 0 else "（偏空側）")


def search(K, F, sets):
    D = np.array(K["d"]); C = {x: Case(K, *x) for x in CASES}; rows, tested, points = [], 0, 0
    for key in sets:
        g = Grid(F, key)
        for case in CASES:
            c = C[case]; ok = np.where(g.have & c.fr.trend)[0]
            if len(ok) < 60: continue
            tested += 1; points += len(g.pt); cut = ok[int(len(ok) * SPLIT)]; tr, va = ok[ok + H < cut], ok[ok >= cut]
            X = g.masks(c.side); r = c.score(X, tr); pl = g.plateau(point_score(r)); i = int(pl.argmax())
            if pl[i] <= 0 or r["ep"][i] < MIN_EP or not quick_robust(c, g, X, i, r, tr): continue
            t = exact(c.fr, X[i], tr)
            if not t or t.get("p_match") is None or t["p_match"] >= .05 or t["eff"] <= 0: continue
            v, d = exact(c.fr, X[i], va), exact(c.fr, X[g.default], va); ag, yrs = cc.years_agree(c.fr, X[i], ok)
            rows.append({"use": case[0], "side": case[1], "keys": list(key), "params": [list(map(int, z)) for z in g.pt[i]], "g": (g, i, case),
                         "name": param_label(F, key, g.pt[i], case[1]), "kind": cc.label({"use": case[0], "side": case[1], "combo": []})[0], "split": str(cut and D[cut]),
                         "train": t, "valid": v, "valid_default": d, "full": exact(c.fr, X[i], ok), "agree": ag, "years": yrs})
    T = [r for r in rows if (r["valid"] or {}).get("p_match") is not None]
    for r, ok in zip(T, tc.bh([r["valid"]["p_match"] for r in T]) if T else []): r["bh"] = bool(ok)
    need = [r for r in T if r["valid"]["eff"] > 0 and r["valid"]["p_match"] < .10]
    NF = noise_families(K, os.path.join(ROOT, "cache"), F) if need else []
    for r in rows:
        r["grade"] = "bad"; g, i, case = r.pop("g")
        if r in need or any(r is x for x in need):
            r["robust"] = robustness(K, C[case], g, i, NF); f = r["full"]
            r["grade"] = "good" if r.get("bh") and f["ep"] >= 20 and r["agree"] >= 2 and r["robust"]["ok"] else "watch"
    return rows, tested, points


# ---------- 損益並排（t 收盤亮燈 → t+1 開盤進，抱到最後一次亮燈後 10 天；同全站成本） ----------
def hold(x, side):
    p = np.zeros(len(x), np.float32)
    for t in np.where(x)[0]: p[t:t + H] = side
    return p


def pnl_table(K, F, rows):
    B = cs.load(); r, _ = cs.open_to_open(B); out = []
    for w in rows:
        c = Case(K, w["use"], w["side"]); x = mask_of(F, w) & c.fr.trend; dirn = w["side"]
        ok = np.where(have_of(F, w["keys"]))[0]; ok = ok[(ok < len(r) - 2)]; a = np.arange(ok[0], ok[-1] + 1)
        s = cs.report(hold(x, dirn)[a], r[a])
        out.append({"kind": w["kind"], "name": w["name"], **{k: s[k] for k in ("trades", "win", "win_base", "avg", "avg_base", "excess_ann", "excess_ci", "ir", "mdd")}})
    return out


def have_of(F, keys):
    return np.all([~np.isnan(x[1]) for k in keys for x in F[k]["V"].values()], axis=0)


def mask_of(F, w):
    return np.all([F[k]["V"][tuple(p)][1] == w["side"] for k, p in zip(w["keys"], w["params"])], axis=0)


# ---------- 凍結名單 ----------
def forward(K, F, W):
    D = np.array(K["d"])
    for w in W:
        c = Case(K, w["use"], w["side"]); x = mask_of(F, w); ok = np.where(have_of(F, w["keys"]) & c.fr.trend & (D > w["frozen_on"]))[0]
        old = np.where(have_of(F, w["keys"]) & c.fr.trend & (D <= w["frozen_on"]) & ~x)[0]; on = ok[x[ok]]; ep, last, base = 0, -99, []
        for i in on:
            if i - last > 5: ep += 1; last = i
            z = old[c.fr.cell[old] == c.fr.cell[i]]; base.append(c.fr.y[z if len(z) >= 4 else old].mean())
        hit = round(float(c.fr.y[on].mean()) * 100, 1) if len(on) else None; b = round(float(np.mean(base)) * 100, 1) if base else None
        w["fwd"] = {"days": len(ok), "n": len(on), "ep": int(ep), "hit": hit, "base": b}
        w["status"] = "累積中（新樣本不到20段，不下結論）" if ep < 20 else "可提案（仍要人工複核）" if hit > b and w["grade"] == "good" else "新樣本沒有贏過對照" if hit <= b else "新樣本贏過對照，但歷史驗證未全過，續觀察"
    return W


def weekly(out=OUT, write=True):
    K, F = load(); sets = keysets(F); old = json.load(open(out, encoding="utf-8")) if os.path.exists(out) else {}
    ch = challengers(K, F, old.get("challengers", [])); wf = walk_forward(K, F, sets); rows, tested, pts = search(K, F, sets)
    keep = sorted([r for r in rows if r["grade"] != "bad"], key=lambda r: (r["grade"] != "good", -r["robust"]["pass"] / r["robust"]["of"], r["valid"]["p_match"]))
    W = old.get("frozen", []); have = {json.dumps([w["use"], w["side"], w["keys"], w["params"]]) for w in W}
    fams = [set(w["keys"]) | {w["use"], w["side"]} for w in W]; new = 0
    for r in keep:      # 有新資料才加，每次最多 5 組、總數上限 20；只收穩健性全過的，同用途同指標組不重複，舊的不換掉
        s = json.dumps([r["use"], r["side"], r["keys"], r["params"]]); f = set(r["keys"]) | {r["use"], r["side"]}
        if new >= 5 or len(W) >= 20 or old.get("data_date") == K["d"][-1] or s in have or f in fams or not r["robust"]["ok"]: continue
        W.append({**{k: r[k] for k in ("use", "side", "keys", "params", "name", "kind", "grade")}, "frozen_on": K["d"][-1]}); fams.append(f); new += 1
    now = {json.dumps([r["use"], r["side"], r["keys"], r["params"]]): r["grade"] for r in rows}
    for w in W:         # 凍結後規則不變，但歷史分級每週用最新資料重算；不再入選就算 bad
        w["grade"] = now.get(json.dumps([w["use"], w["side"], w["keys"], w["params"]]), "bad")
    val = [(r["valid"]["eff"], r["valid_default"]["eff"]) for r in rows if (r["valid"] or {}).get("eff") is not None and (r["valid_default"] or {}).get("eff") is not None]
    res = {"updated": dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).isoformat(timespec="seconds"), "data_date": K["d"][-1],
           "note": "觀察層：不進燈號、不推播。準度＝比同位置沒亮的日子多命中幾個百分點", "source": "方法參考 marketcalls/vectorbt-backtesting-skills（MIT）",
           "indicators": {k: {"name": f["name"], "price": f["price"], "params": len(f["V"])} for k, f in F.items()},
           "not_tested": ["前100大寬度", "寬度背離", "最大痛點", "GEX 牆"], "tested": tested, "param_points": pts, "candidates": len(rows),
           "good": sum(r["grade"] == "good" for r in rows), "watch": sum(r["grade"] == "watch" for r in rows),
           "grid_vs_default": {"n": len(val), "grid": round(float(np.mean([a for a, _ in val])), 1), "default": round(float(np.mean([b for _, b in val])), 1),
                               "better_pct": round(float(np.mean([a > b for a, b in val])) * 100)} if val else None,
           "walk_forward": wf, "rows": keep[:40], "pnl": pnl_table(K, F, keep[:15]), "frozen": forward(K, F, W), "challengers": ch}
    if write: json.dump(res, open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(json.dumps({k: res[k] for k in ("data_date", "tested", "param_points", "candidates", "good", "watch", "grid_vs_default")}, ensure_ascii=False))
    for m, x in wf["results"].items(): print(m, x)
    for r in keep[:15]: print(r["grade"], r["kind"], r["name"], "| 驗證", r["valid"], "BH", r.get("bh"), "| 全期", r["full"], "年", r["agree"], "| 穩健", r["robust"])
    for x in res["pnl"][:8]: print("損益", x)
    for r in ch: print("挑戰者", r["name"], r["total"], r["diff"], r["verdict"], "| 現在選", (r["now"] or {}).get("name"))
    print("凍結", [(w["name"], w["status"]) for w in W])
    return res


# ---------- 檢查 ----------
def crosscheck():
    """VectorBT 獨立重算：同樣部位、同樣成本，累積報酬要和本站算法一致。"""
    import pandas as pd
    import vectorbt as vbt
    K, F = load(); r, _ = cs.open_to_open(cs.load()); ix = np.where(~np.isnan(r))[0]; r = r[ix]
    px = pd.Series(np.concatenate([[100.], 100 * np.cumprod(1 + r)])); bad = 0
    for keys, side in ((("ma_x",), 1), (("kd", "f_opt"), 1), (("ma_x", "pcr", "f_opt"), -1), (("rsi", "wall"), 1)):
        w = {"keys": keys, "params": [F[k]["default"] for k in keys], "side": side}; p = hold(mask_of(F, w), side)[ix].astype(float)
        net = p * r - cs.cost_of(p); mine = float(np.prod(1 + net) - 1)
        q = np.append(p, 0.); chg = np.diff(q, prepend=0.) != 0
        size = np.where(chg, q, np.nan)        # 只在換部位時下單
        pf = vbt.Portfolio.from_orders(px, size=size, size_type="targetpercent", fees=cs.SIDE, freq="1D", init_cash=1e6)
        theirs = float(pf.total_return())
        if side < 0:                            # 放空部位 VectorBT 不每日再平衡，改用同一段報酬逐日複利比對
            pf = vbt.Portfolio.from_orders(px, size=q, size_type="targetpercent", fees=0., freq="1D", init_cash=1e6)
            theirs = float((1 + pf.total_return()) * np.prod(1 - cs.cost_of(p)) - 1)
        d = abs((1 + mine) / (1 + theirs) - 1); bad += d > .01
        print("＋".join(keys), "多" if side > 0 else "空", f"本站 {mine:+.2%}、VectorBT {theirs:+.2%}、差 {d:.3%}")
    assert not bad, "損益和 VectorBT 對不上"
    print("VectorBT 對照通過")


def selftest():
    K, F = load(); cache = os.path.join(ROOT, "cache"); n = len(K["d"]); S = cc.all_states(K, cache, "")
    same = {"kd": "kd", "macd_h": "macd_h", "rsi": "rsi", "ma_x": "ma5_20", "ma_env": "ma200", "vwap_dev": "vwap_dev", "f_ratio": "f_ratio", "pcr": "pcr",
            "retail_mtx": "retail_mtx", "retail_tmf": "retail_tmf", "f_opt": "f_opt", "chip4": "chip4", "wall": "wall", "f_cost": "f_cost"}
    for a, b in same.items():           # 預設參數要和 combo_chip 每天一致
        x = F[a]["V"][F[a]["default"]][1]; y = np.array([nan if v is None else v for v in S[b]], float); ok = ~np.isnan(x) & ~np.isnan(y)
        assert ok.sum() > 400 and (x[ok] == y[ok]).all(), (a, ok.sum(), (x[ok] != y[ok]).sum())
    rng = np.random.default_rng(1)
    for t in rng.integers(900, n - 1, 6):    # 截斷到 t 日重算，t 日狀態必須一樣（沒偷看未來）
        G = families({k: (v[:t + 1] if isinstance(v, list) else v) for k, v in K.items()}, cache)
        for k in F:
            for ix, (_, x) in F[k]["V"].items():
                y = G[k]["V"][ix][1]; assert x[t] == y[-1] or (np.isnan(x[t]) and np.isnan(y[-1])), (k, ix, K["d"][t])
    c = Case(K, "cont", -1); g = Grid(F, ("ma_x", "f_opt")); X = g.masks(-1); ok = np.where(g.have & c.fr.trend)[0]; r = c.score(X, ok)
    for i in (0, g.default, len(g.pt) - 1):  # 批次算法和 combo_chip.test 一致
        z = cc.test(c.fr, X[i], ok, 50, rng); assert z["n"] == r["n"][i] and z["ep"] == r["ep"][i] and abs(z.get("eff", 0) - np.nan_to_num(r["eff"][i])) < .06, (z, i)
    # 正控制：植入知道結果的假指標（八成準），要拿 good；負控制：全換成亂數指標，good 應極少
    base = {k: F[k] for k in ("kd", "ma_x", "f_opt")}; c1 = Case(K, "rev", -1)
    y = c1.fr.y; block = np.repeat(rng.random(n // 5 + 1) < .8, 5)[:n]; oracle = np.where(np.where(block, y, ~y), -1., 1.)
    P = {**base, "oracle": fam("正控制", 0, [], (), lambda: oracle)}; rows, *_ = search(K, P, [("oracle",)])
    assert any(x["grade"] == "good" for x in rows), rows
    N = {f"r{j}": fam(f"亂數{j}", 0, [("n", (0, 1, 2))], (1,), lambda k, j=j: np.repeat(np.random.default_rng(100 * j + k).choice([-1., 0., 1.], n // 4 + 1), 4)[:n]) for j in range(8)}
    rows, t, _ = search(K, N, keysets(N)); bad = sum(x["grade"] == "good" for x in rows); assert bad <= max(1, .01 * t), bad
    print(f"自我檢查通過：預設參數與 combo_chip 一致、無偷看未來、正控制抓得到、亂數指標 {t} 次測試誤判 {bad} 次")


if __name__ == "__main__":
    {"weekly": weekly, "selftest": selftest, "crosscheck": crosscheck}.get((sys.argv[1:2] or [""])[0], lambda: print(__doc__))()
