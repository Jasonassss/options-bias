#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""指標組合搜尋（HANDOFF 待接手 C）。從 repo 根目錄執行：

    python backtests/combo_search.py search   # 每週：去重→全量搜尋→樣本外驗證→寫 combo_search.json 並凍結候選
    python backtests/combo_search.py verify   # 每日：只用凍結的候選結算新資料，寫 combo_live.json（不重新挑選）
    python backtests/combo_search.py auto     # 給 GitHub Actions：每天 verify，週五有新資料再加跑 search
    python backtests/combo_search.py selftest # 檢查沒有偷看未來、評分公式正確、真的有效的訊號抓得到

規則（先寫死再跑，不看結果調參數）
* 訊號：第 t 天收盤後才算得出的狀態票 +1／0／-1，參數一律用網站現有預設值。
* 進出：t+1 日開盤執行、抱到下一次開盤；每次進或出扣 0.05%（來回 0.10%，同全站口徑）；換月用同一合約算漲跌。
* 去重：只用訓練段，|相關|>0.7 視為同一票（含完全相反），每群留最能代表該群的一支（不看報酬）。
* 組合：1–5 支等權投票；過半做多／全數同意做多／過半多空三種。
* 評分：扣成本後，超過「同樣持有比例但不挑時間」的報酬，換算年化資訊比率（IR）。只是多頭時一直抱著，得分是 0。
* 樣本外：逐年 walk-forward（只用該年以前資料重做去重與挑選），另留 2024 年起固定驗證段。
* 運氣檢查：報酬整段環狀平移，重跑整個搜尋，看「隨便搜也能搜到這麼好」的機率（多重比較校正）。
"""
import csv, glob, io, itertools, json, os, re, sys, datetime as dt
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "docs/data/combo_search.json")
LIVE = os.path.join(ROOT, "docs/data/combo_live.json")
SIDE, CORR, KMAX, VAL, SHIFTS, SEED = 0.0005, 0.7, 5, "2024-01-01", 500, 7
MODES = {"maj": "過半做多，否則空手", "all": "全數同意才做多，否則空手", "ls": "過半做多、過半做空"}


# ---------- 資料 ----------
def load():
    d = json.load(open(os.path.join(ROOT, "docs/data/kline_d.json"), encoding="utf-8"))
    B = {k: np.array(d[k], float) for k in "ohlcv"}
    B["d"] = np.array(d["d"])
    return B


def open_to_open(B):
    """r[t]：t 日收盤決定、t+1 開盤進、t+2 開盤出的報酬（同一合約）。算不出來為 nan。"""
    K = {}
    for fn in sorted(glob.glob(os.path.join(ROOT, "cache/fut_TX_*.csv"))):
        rows = csv.reader(io.StringIO(open(fn, encoding="utf-8-sig").read()))
        H = {h.strip(): i for i, h in enumerate(next(rows))}
        for r in rows:
            if len(r) < 18 or r[H["契約"]].strip() != "TX" or r[H["交易時段"]].strip() != "一般":
                continue
            m = r[H["到期月份(週別)"]].strip()
            try:
                o, v = float(r[H["開盤價"]]), float(r[H["成交量"]])
            except ValueError:
                continue
            if re.fullmatch(r"\d{6}", m) and o > 0:
                K.setdefault(r[H["交易日期"]].strip().replace("/", "-"), {})[m] = (o, v)
    n = len(B["d"]); r = np.full(n, np.nan); miss = 0
    for t in range(n - 2):
        a, b = K.get(B["d"][t + 1], {}), K.get(B["d"][t + 2], {})
        both = [m for m in a if m in b]
        if both:
            m = max(both, key=lambda x: a[x][1]); r[t] = b[m][0] / a[m][0] - 1
        else:
            miss += 1; r[t] = B["o"][t + 2] / B["o"][t + 1] - 1
    return r, miss


# ---------- 訊號 ----------
def sma(a, n):
    c = np.cumsum(np.insert(a, 0, 0.0)); o = np.full(len(a), np.nan)
    o[n - 1:] = (c[n:] - c[:-n]) / n
    return o


def ema(a, n):
    o = np.empty(len(a)); k = 2 / (n + 1); o[0] = a[0]
    for i in range(1, len(a)):
        o[i] = a[i] * k + o[i - 1] * (1 - k)
    return o


def roll(a, n, f, lag=0):
    o = np.full(len(a), np.nan)
    for i in range(n - 1 + lag, len(a)):
        o[i] = f(a[i - n + 1 - lag:i + 1 - lag])
    return o


def signals(B):
    o, h, l, c, v = (B[k] for k in "ohlcv"); N = len(c)
    sg = lambda x: np.nan_to_num(np.sign(x))
    hi, lo = (lambda n, lag=0: roll(h, n, np.max, lag)), (lambda n, lag=0: roll(l, n, np.min, lag))
    S = {}
    S["ma5_20"] = ("5/20 均線", sg(sma(c, 5) - sma(c, 20)))
    S["ma20_60"] = ("20/60 均線", sg(sma(c, 20) - sma(c, 60)))
    S["ma50_200"] = ("50/200 均線", sg(sma(c, 50) - sma(c, 200)))
    S["ma87_284"] = ("87/284 均線", sg(sma(c, 87) - sma(c, 284)))
    S["px20"] = ("站上布林中線(20日)", sg(c - sma(c, 20)))
    S["px87"] = ("站上87日線", sg(c - sma(c, 87)))
    S["px200"] = ("站上200日線", sg(c - sma(c, 200)))
    S["fib"] = ("斐波均線55/89濾網", (sg(c - sma(c, 55)) + sg(c - sma(c, 89))) / 2)
    e1, e2 = ema(c, 144), ema(c, 169)
    S["vegas"] = ("維加斯隧道", np.where(c > np.maximum(e1, e2), 1.0, np.where(c < np.minimum(e1, e2), -1.0, 0.0)))
    # 一目均衡雲帶（先行帶往前推26根，只用過去資料）
    mid = lambda n: (hi(n) + lo(n)) / 2
    sh = lambda x: np.concatenate([np.full(26, np.nan), x[:-26]])
    a, b = sh((mid(9) + mid(26)) / 2), sh(mid(52))
    S["cloud"] = ("一目均衡雲帶", np.where(c > np.fmax(a, b), 1.0, np.where(c < np.fmin(a, b), -1.0, 0.0)))
    H20, L20, H10, L10 = hi(20, 1), lo(20, 1), hi(10, 1), lo(10, 1)
    brk, pag, s, q = np.zeros(N), np.zeros(N), 0, 0
    for i in range(21, N):
        if c[i] > H20[i]: s = 1
        elif c[i] < L20[i]: s = -1
        elif (s == 1 and c[i] < L10[i]) or (s == -1 and c[i] > H10[i]): s = 0
        if c[i] > H10[i]: q = 1
        elif c[i] < L10[i]: q = -1
        brk[i], pag[i] = s, q
    S["brk"] = ("20日區間突破", brk); S["pagoda"] = ("寶塔線10日", pag)
    dif = ema(c, 12) - ema(c, 26); dea = ema(dif, 9)
    S["dif0"] = ("MACD 零軸", sg(dif)); S["macdh"] = ("MACD 柱", sg(dif - dea))
    hh, ll = hi(9), lo(9); K, D, Ks, Ds = 50.0, 50.0, np.zeros(N), np.zeros(N)
    for i in range(N):
        if i >= 8 and hh[i] > ll[i]:
            K = K * 2 / 3 + (c[i] - ll[i]) / (hh[i] - ll[i]) * 100 / 3
        D = D * 2 / 3 + K / 3; Ks[i], Ds[i] = K, D
    S["kd"] = ("KD 多空", sg(Ks - Ds))
    H60, L60 = hi(60), lo(60)
    S["rng60"] = ("60日區間位置", sg((c - L60) / (H60 - L60) - .5))
    ch = np.diff(c, prepend=c[0]); up, dn = np.zeros(N), np.zeros(N)
    for i in range(1, N):
        up[i] = up[i - 1] * 13 / 14 + max(ch[i], 0) / 14; dn[i] = dn[i - 1] * 13 / 14 + max(-ch[i], 0) / 14
    rsi = 100 * up / np.maximum(up + dn, 1e-9)
    S["rsi50"] = ("RSI14 強弱", sg(rsi - 50))
    S["rsi_rev"] = ("RSI14 超買超賣反向", np.where(rsi < 30, 1.0, np.where(rsi > 70, -1.0, 0.0)))
    sd = roll(c, 20, np.std); m20 = sma(c, 20)
    S["bb_rev"] = ("布林上下軌反向", np.where(c < m20 - 2 * sd, 1.0, np.where(c > m20 + 2 * sd, -1.0, 0.0)))
    S["rev5"] = ("5日漲跌反向", -sg(c - np.concatenate([np.full(5, np.nan), c[:-5]])))
    S["volpx"] = ("放量方向", np.where(v > sma(v, 20), sg(ch), 0.0))
    lr = np.concatenate([[0], np.diff(np.log(c))]); rv = roll(lr, 20, np.std); rm = np.full(N, np.nan)
    for i in range(270, N): rm[i] = np.median(rv[i - 249:i + 1])
    S["lowvol"] = ("低波動環境", sg(rm - rv))
    return {k: x[0] for k, x in S.items()}, {k: x[1] for k, x in S.items()}


# ---------- 去重、組合、評分 ----------
def dedupe(V, idx, corr=CORR):
    ks = list(V); C = np.abs(np.nan_to_num(np.corrcoef(np.array([V[k][idx] for k in ks]))))
    left, groups = set(range(len(ks))), []
    while left:   # 每次取「剩下的裡面，高相關同伴最多」者為代表；同數比平均相關
        L = sorted(left)
        rep = max(L, key=lambda i: (sum(C[i, j] > corr for j in L), sum(C[i, j] for j in L if C[i, j] > corr), -i))
        g = [j for j in L if j == rep or C[rep, j] > corr]
        groups.append({"rep": ks[rep], "members": [ks[j] for j in g if j != rep]}); left -= set(g)
    return groups, ks, C


def position(V, combo, mode):
    X = np.array([V[k] for k in combo])
    if mode == "all": return (X > 0).all(0).astype(np.float32)
    s = np.sign(X.sum(0)).astype(np.float32)
    return np.maximum(s, 0) if mode == "maj" else s


def build(V, reps):
    names, P = [], []
    for k in range(1, KMAX + 1):
        for cb in itertools.combinations(reps, k):
            for m in MODES:
                if k == 1 and m == "all": continue   # 與 maj 相同
                names.append((cb, m)); P.append(position(V, cb, m))
    return names, np.array(P, np.float32)


def cost_of(P):
    return SIDE * np.abs(np.diff(P, axis=-1, prepend=0 * P[..., :1]))


def excess(p, r):
    """扣成本後，超過「同樣平均部位一直抱著」的逐日報酬。"""
    return p * r - cost_of(p) - p.mean() * r


def scores(P, r, K=None):
    """整批 IR，等同逐支算 excess 後 mean/std*sqrt(252)。"""
    T = P.shape[1]; K = cost_of(P) if K is None else K; e = P.mean(1, keepdims=True)
    r = r.astype(np.float32); r2 = r * r
    mean = (P @ r) / T - K.mean(1) - e[:, 0] * r.mean()
    # E[((p-e)r-k)^2]
    q = (P * P) @ r2 / T - 2 * e[:, 0] * (P @ r2) / T + e[:, 0] ** 2 * r2.mean()
    q += -2 * ((P * K) @ r / T - e[:, 0] * (K @ r) / T) + (K * K).mean(1)
    return mean / np.sqrt(np.maximum(q - mean ** 2, 1e-12)) * np.sqrt(252)


def trades(p, r):
    """連續同方向＝一筆；回傳每筆扣成本報酬與持有天數。"""
    out, i, n = [], 0, len(p)
    while i < n:
        if p[i] == 0: i += 1; continue
        j = i
        while j < n and p[j] == p[i]: j += 1
        out.append((np.prod(1 + p[i] * r[i:j]) - 1 - 2 * SIDE, j - i, p[i])); i = j
    return out


def boot_ci(x, T=2000, block=20, seed=SEED):
    g = np.random.default_rng(seed); n = len(x); nb = int(np.ceil(n / block))
    st = g.integers(0, n, (T, nb)); ix = (st[..., None] + np.arange(block)).reshape(T, -1)[:, :n] % n
    m = x[ix].mean(1) * 252 * 100
    return [round(float(np.quantile(m, q)), 2) for q in (.025, .975)], float(((m <= 0).sum() + 1) / (T + 1))


def report(p, r):
    p, r = np.asarray(p, float), np.asarray(r, float); x = excess(p, r); tr = trades(p, r)
    net = p * r - cost_of(p); eq = np.cumprod(1 + net); pk = np.maximum.accumulate(np.maximum(eq, 1))
    n = len(tr); avg = float(np.mean([t[0] for t in tr])) if n else 0; win = float(np.mean([t[0] > 0 for t in tr])) if n else 0
    # 每筆基準：同方向、同天數，但任意日子進場
    lc = np.concatenate([[0], np.cumsum(np.log1p(r))]); bw, ba = [], []
    cache = {}
    for _, h, s in tr:
        if (h, s) not in cache:
            q = np.expm1(lc[h:] - lc[:-h]) * s - 2 * SIDE; cache[h, s] = ((q > 0).mean(), q.mean())
        bw.append(cache[h, s][0]); ba.append(cache[h, s][1])
    ci, pv = boot_ci(x); sdv = x.std()
    return {"days": len(r), "exposure": round(float(np.abs(p).mean()) * 100, 1), "trades": n,
            "win": round(win * 100, 1), "win_base": round(float(np.mean(bw)) * 100, 1) if n else None,
            "avg": round(avg * 100, 2), "avg_base": round(float(np.mean(ba)) * 100, 2) if n else None,
            "ann_net": round((float(eq[-1]) ** (252 / len(r)) - 1) * 100, 1), "mdd": round(float((eq / pk - 1).min()) * 100, 1),
            "excess_ann": round(float(x.mean()) * 25200, 2), "excess_ci": ci, "p": round(pv, 4),
            "ir": round(float(x.mean() / sdv * np.sqrt(252)), 2) if sdv > 0 else 0}


def gate_loose(s): return bool(s["trades"] >= 30 and s["win"] > s["win_base"] and s["avg"] > s["avg_base"])
def gate_strict(s, q=0.0): return bool(s["trades"] >= 30 and s["excess_ci"][0] > 0 and q < .05)


def bh(p):
    p = np.asarray(p); o = np.argsort(p); q = np.empty(len(p)); m = 1.0
    for k in range(len(p) - 1, -1, -1):
        m = min(m, p[o[k]] * len(p) / (k + 1)); q[o[k]] = m
    return q


def luck(P, r, best, T=SHIFTS, seed=SEED):
    """報酬環狀平移 T 次，每次重搜全部組合取最高分；回傳 p 與分布。"""
    g = np.random.default_rng(seed); n = len(r); K = cost_of(P)
    mx = np.array([scores(P, np.roll(r, int(s)), K).max() for s in g.integers(40, n - 40, T)])
    return float(((mx >= best).sum() + 1) / (T + 1)), mx


def label(nm, cb, m): return "＋".join(nm[k] for k in cb) + f"（{MODES[m]}）"


# ---------- 每週搜尋 ----------
def search():
    B = load(); r, miss = open_to_open(B); nm, V = signals(B); D = B["d"]; N = len(D)
    ok = np.arange(284, N - 2); tr = ok[D[ok + 2] < VAL]; va = ok[D[ok] >= VAL]
    groups, ks, C = dedupe(V, tr); reps = [g["rep"] for g in groups]
    names, P = build(V, reps)
    print(f"資料 {D[0]}～{D[-1]}，訓練 {len(tr)} 天、驗證 {len(va)} 天；{len(V)} 支去重成 {len(reps)} 票，組合 {len(names)} 個；合約缺漏補價 {miss} 天")
    for g in groups: print("  ", nm[g["rep"]], "←", "、".join(nm[m] for m in g["members"]) or "（獨立）")
    s_tr, s_va = scores(P[:, tr], r[tr]), scores(P[:, va], r[va])
    order = np.argsort(-s_tr); top = [int(i) for i in order[:10]]
    p_tr, mx = luck(P[:, tr], r[tr], s_tr[top[0]])
    # 驗證段：只檢定訓練段前 10 名，BH 校正
    vr = [report(P[i][va], r[va]) for i in top]; q = bh([x["p"] for x in vr])
    cands = []
    for i, x, qq in zip(top, vr, q):
        cands.append({"combo": list(names[i][0]), "mode": names[i][1], "label": label(nm, *names[i]), "train": report(P[i][tr], r[tr]),
                      "valid": x, "q": round(float(qq), 4), "loose": gate_loose(x), "strict": gate_strict(x, qq)})
    # 寬鬆／嚴格門檻：訓練段過關者，驗證段是否仍有超額（誤放），被擋者其實有效（誤殺）
    rt = [report(P[i][tr], r[tr]) for i in range(len(names))]
    qt = bh([x["p"] for x in rt]); good = s_va > 0
    L = np.array([gate_loose(x) for x in rt]); S = np.array([gate_strict(x, a) for x, a in zip(rt, qt)])
    gates = {}
    for k, G in (("loose", L), ("strict", S)):
        gates[k] = {"pass": int(G.sum()), "pass_pct": round(float(G.mean()) * 100, 1),
                    "false_accept_pct": round(float((~good[G]).mean()) * 100, 1) if G.any() else None,
                    "false_reject_pct": round(float((~G[good]).mean()) * 100, 1) if good.any() else None}
    # 安慰劑：報酬平移後訊號必然無效，還會放行多少
    g = np.random.default_rng(SEED + 1); pick = g.choice(len(names), min(300, len(names)), replace=False); pl, ps = [], []
    for s in g.integers(60, len(tr) - 60, 8):
        rr = np.roll(r[tr], int(s)); z = [report(P[i][tr], rr) for i in pick]; qz = bh([x["p"] for x in z])
        pl += [gate_loose(x) for x in z]; ps += [gate_strict(x, a) for x, a in zip(z, qz)]
    gates["loose"]["placebo_pct"], gates["strict"]["placebo_pct"] = round(float(np.mean(pl)) * 100, 1), round(float(np.mean(ps)) * 100, 1)
    # 逐年 walk-forward：每年重新去重、重搜，取訓練段第 1 名與前 20 名合議
    years = sorted({x[:4] for x in D[ok] if x[:4] >= "2022"}); W = {"top1": [], "top20": []}; R = []; ix_all = []; folds = []
    for y in years:
        a = ok[D[ok + 2] < y + "-01-01"]; b = ok[[x[:4] == y for x in D[ok]]]
        if len(a) < 250 or not len(b): continue
        gr, *_ = dedupe(V, a); nn, PP = build(V, [x["rep"] for x in gr]); sc = scores(PP[:, a], r[a]); od = np.argsort(-sc)
        W["top1"].append(PP[od[0]][b]); W["top20"].append(PP[od[:20]][:, b].mean(0)); R.append(r[b]); ix_all.append(b)
        folds.append({"year": y, "votes": len(gr), "combos": len(nn), "pick": label(nm, *nn[od[0]]), "train_ir": round(float(sc[od[0]]), 2),
                      "test_ir": round(float(scores(PP[od[:1]][:, b], r[b])[0]), 2)})
    rw, ib = np.concatenate(R), np.concatenate(ix_all)
    vote = lambda kk: np.maximum(np.sign(np.array([V[k] for k in kk]).sum(0)), 0)
    wf = {"第1名組合": np.concatenate(W["top1"]), "前20名合議": np.concatenate(W["top20"]),
          "去重後全部等權": vote(reps)[ib], "未去重全部等權": vote(list(V))[ib], "一直做多": np.ones(len(ib))}
    wf = {k: report(p, rw) for k, p in wf.items()}
    for k in ("trades", "win", "win_base", "avg", "avg_base"): wf["前20名合議"][k] = None   # 部位有小數，「幾筆」沒有意義
    singles = [{"id": k, "name": nm[k], "train_ir": round(float(scores(position(V, [k], "maj")[None, tr], r[tr])[0]), 2),
                "valid_ir": round(float(scores(position(V, [k], "maj")[None, va], r[va])[0]), 2)} for k in V]
    rank = lambda a: np.argsort(np.argsort(a))
    res = {"updated": dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).isoformat(timespec="seconds"), "data_date": str(D[-1]),
           "train": [str(D[tr[0]]), str(D[tr[-1]])], "valid": [str(D[va[0]]), str(D[va[-1]])], "signals": len(V), "votes": len(reps),
           "combos": len(names), "groups": [{"rep": nm[g["rep"]], "id": g["rep"], "members": [nm[m] for m in g["members"]]} for g in groups],
           "luck": {"best_train_ir": round(float(s_tr[top[0]]), 2), "p": round(p_tr, 3), "random_best_median": round(float(np.median(mx)), 2),
                    "random_best_p95": round(float(np.quantile(mx, .95)), 2)},
           "rank_corr_train_valid": round(float(np.corrcoef(rank(s_tr), rank(s_va))[0, 1]), 2),
           "positive_valid_pct": round(float(good.mean()) * 100, 1), "candidates": cands, "gates": gates,
           "walk_forward": {"from": folds[0]["year"], "folds": folds, "results": wf}, "singles": singles,
           "adopted": [c["label"] for c in cands if c["strict"] and p_tr < .05]}
    json.dump(res, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(json.dumps({k: res[k] for k in ("luck", "rank_corr_train_valid", "positive_valid_pct", "gates", "adopted")}, ensure_ascii=False, indent=1))
    for c in cands[:10]: print(c["label"], "| 訓練IR", c["train"]["ir"], "| 驗證", {k: c["valid"][k] for k in ("ir", "trades", "win", "win_base", "avg", "avg_base", "excess_ann", "excess_ci", "ann_net", "mdd")}, "q", c["q"], c["loose"], c["strict"])
    for f in folds: print(f)
    for k, x in wf.items(): print(k, x)
    for x in singles: print(x)
    # 首次凍結前 3 名做前向觀察；之後只新增嚴格過關者，不換掉舊的，避免每週偷偷換人
    j = json.load(open(LIVE, encoding="utf-8")) if os.path.exists(LIVE) else {"note": "各組合凍結日之後的資料才算真正沒看過；觀察用，不進燈號", "watch": []}
    first = not j["watch"]; have = {(tuple(w["combo"]), w["mode"]) for w in j["watch"]}
    for c in (cands[:3] if first else []) + [c for c in cands if c["strict"] and p_tr < .05]:
        if (tuple(c["combo"]), c["mode"]) in have: continue
        have.add((tuple(c["combo"]), c["mode"]))
        j["watch"].append({"combo": c["combo"], "mode": c["mode"], "label": c["label"], "frozen_on": str(D[-1]),
                           "history": "歷史驗證嚴格過關" if c["strict"] else "歷史驗證未過嚴格門檻，只當對照"})
    json.dump(j, open(LIVE, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    verify()


# ---------- 每日驗證 ----------
def verify():
    if not os.path.exists(LIVE): return print("還沒有凍結的候選，先跑 search")
    j = json.load(open(LIVE, encoding="utf-8")); B = load(); r, _ = open_to_open(B); _, V = signals(B); D = B["d"]; N = len(D)
    for w in j["watch"]:
        new = np.array([t for t in range(N - 2) if D[t] > w["frozen_on"]], int)
        p = position(V, w["combo"], w["mode"])
        w["now"] = {1: "做多", 0: "空手", -1: "做空"}[int(p[-1])]; w["votes"] = {k: float(V[k][-1]) for k in w["combo"]}
        w["settled_days"] = int(len(new)); w["status"] = "累積中（不到30筆交易，不下結論）"
        if len(new) >= 20:
            s = report(p[new], r[new]); t = [x[0] for x in trades(p[new], r[new])]; w["forward"] = s
            w["loose"], w["strict"] = gate_loose(s), gate_strict(s)
            if len(t) >= 5 and all(x <= 0 for x in t[-5:]): w["status"] = "連續5筆虧損：停止觀察、回報複查"
            elif s["trades"] >= 30: w["status"] = "嚴格過關" if w["strict"] else "寬鬆過關" if w["loose"] else "未過關"
    j["data_date"] = str(D[-1])
    json.dump(j, open(LIVE, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("每日驗證", D[-1], [(w["label"], w["now"], w["settled_days"]) for w in j["watch"]])


def auto():
    last = json.load(open(OUT, encoding="utf-8"))["data_date"] if os.path.exists(OUT) else ""
    today = dt.datetime.now(dt.timezone(dt.timedelta(hours=8)))
    if today.weekday() == 4 and str(load()["d"][-1]) == today.strftime("%Y-%m-%d") > last: search()
    else: verify()


def selftest():
    B = load(); r, _ = open_to_open(B); _, V = signals(B); N = len(r); g = np.random.default_rng(1)
    for t in g.integers(400, N - 3, 12):   # 截斷到 t 日重算，t 日的票必須一樣
        _, W = signals({k: a[:t + 1] for k, a in B.items()})
        bad = [k for k in V if V[k][t] != W[k][-1]]; assert not bad, (B["d"][t], bad)
    P = np.array([position(V, ["ma5_20", "kd", "brk"], m) for m in MODES]); ix = np.arange(284, N - 2)
    for i, a in enumerate(scores(P[:, ix], r[ix])):
        x = excess(P[i][ix].astype(float), r[ix]); assert abs(a - x.mean() / x.std() * 252 ** .5) < 5e-3
    out = {}
    for hit in (.53, .56, .60):   # 正控制：假造每天猜對機率已知的訊號，每 5 天換一次方向
        ok = n = 0
        for s in range(40):
            z = np.random.default_rng(s); fut = np.add.reduceat(r[ix], np.arange(0, len(ix), 5))
            c = np.where(z.random(len(fut)) < hit, np.sign(fut), -np.sign(fut)); p = np.maximum(np.repeat(c, 5)[:len(ix)], 0)
            va = B["d"][ix] >= VAL; x = report(p[va], r[ix][va]); n += 1; ok += gate_strict(x, x["p"])
        out[f"每5天方向猜對{hit:.0%}"] = f"嚴格門檻抓到 {ok / n:.0%}"
    print("自我檢查通過：無偷看未來、公式一致。偵測力：", out)


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    {"search": search, "verify": verify, "auto": auto, "selftest": selftest}.get(cmd, lambda: print(__doc__))()
