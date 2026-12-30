#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""籌碼／選擇權／寬度指標 × 價格動能 組合測試（2026-12-23 使用者固定規則：「指標測試要包含組合測試，不要只是單獨測試」）。

測什麼：單獨被判 ✗ 或觀察中的指標（市場寬度、寬度背離、VWAP 偏離、小台／微台散戶多空比、外資多空比、
  外資成本線、最大痛點、GEX 牆突破、未平倉牆突破、P/C、外資選擇權偏向），和價格動能（KD、MACD 柱、RSI、5/20 均線）
  及彼此的兩兩、三項組合（至少含一項非價格指標）。組合＝每一項都指向同方向那天才算亮（AND）。
兩種用途各測一次，兩個方向都測：
  中繼：已在趨勢中（收盤在 20 日線上／下）→ 10 日內再創 20 日新高／新低（同 trend_cont.py）。
  反轉預警：漲勢中亮空方組合 → 10 日內從訊號日收盤回檔 ≥3%；跌勢中亮多方組合 → 10 日內反彈 ≥3%。
對照（同位置）：同樣趨勢、離 20 日高／低點同距離（每 0.5% 一格）沒亮的日子；p 值用整條訊號循環位移置換（保留連續亮燈結構）。
防過度擬合（先寫死再跑）：每個組合可用日子依時間前 60% 當建模段、後 40% 當驗證段。
  建模段 ≥10 段、同位置 p<0.05 且效果為正 才進候選；候選只在驗證段重測，全部候選一起做 BH 校正（q=0.10）。
  有效 good＝驗證段 BH 通過且效果為正＋全期 ≥20 段＋≥2 個年度方向一致；觀察中 watch＝候選且驗證段 p<0.10 效果為正；其餘 ✗。
資料：kline_d.json、cache（三大法人、P/C、小台/微台、oi_walls）＋ --data 目錄（twse/逐日收盤＝寬度、opt/逐履約價＝最大痛點/GEX，
  由 scratch 抓取、不進 repo）。缺資料的指標標「未測」，不編造。
用法：python backtests/combo_chip.py [--cache DIR] [--data DIR] [--out docs/data/combo_chip.json]（研究：全量搜尋＋凍結）
      python backtests/combo_chip.py live（update.yml 每日：只算凍結組合今天亮不亮＋凍結後新樣本）／selftest
      python backtests/combo_chip.py regrade（weekly.yml 每週：凍結組合用最新資料重驗，有效 ⇄ 觀察中 自動升降；降級照樣推播，只換等級）
"""
import argparse, collections, glob, itertools, json, math, os, sys
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "backtests"))
import trend_cont as tc  # noqa: E402

H, REV, SPLIT, SEED = 10, 0.03, 0.6, 23
PRICE = ["kd", "macd_h", "rsi", "ma5_20", "ma200"]  # ma200＝多空環境（年線上／下），和價格同類：組合至少要含一項非價格指標
NAMES = {
    "kd": "KD（K>D／K<D）", "macd_h": "MACD 柱 >0／<0", "rsi": "RSI14 >60／<40", "ma5_20": "5 日線在 20 日線上／下",
    "breadth": "前100大寬度（站上20MA比例 >60%／<40%）", "breadth_div": "寬度背離（近60日高點2%內寬度<50%＝空／低點2%內寬度>50%＝多）",
    "vwap_dev": "VWAP20 偏離 近一年最低／最高 10%（反向）", "retail_mtx": "小台散戶多空比 極度偏空／偏多（反向）",
    "retail_tmf": "微台散戶多空比 極度偏空／偏多（反向）", "f_ratio": "外資台指期多空比 近一年最高／最低 10%（B籌碼）",
    "f_cost": "收盤在外資期貨成本線上／下（本站代理）", "max_pain": "最大痛點：收盤低於／高於痛點 1% 以上（被吸方向）",
    "gex_wall": "突破 Gamma 壓力牆／跌破 Gamma 支撐牆", "wall": "突破未平倉壓力牆／跌破支撐牆",
    "pcr": "P/C（未平倉）近一年高 20%／低 20%", "f_opt": "外資選擇權多空偏向（Call−Put 未平倉金額）",
    "ma200": "收盤在 200 日線（年線）上／下（多空環境）",
    "chip4": "法人籌碼 ≥4 項同向（外資期貨5日、三大法人期貨5日、外資選擇權、三大法人選擇權、外資現貨5日、散戶反向）",
}


# ---------------- 指標狀態（每天 +1／−1／0／None） ----------------
def pctl_state(vals, hi_state, lo_state, q=.1, mn=120):
    p = tc.pctl(vals, mn=mn)
    return [None if v is None else (hi_state if v > 1 - q else lo_state if v < q else 0) for v in p]


def vwap_dev(C, V):
    n = len(C); out = [None] * n
    for i in range(19, n):
        vv = sum(V[i - 19:i + 1])
        if vv > 0:
            out[i] = C[i] / (sum(C[j] * V[j] for j in range(i - 19, i + 1)) / vv) - 1
    return pctl_state(out, -1, 1)


def foreign_cost(D, C, cache):
    _, net = tc.foreign(cache)
    out, cost, prev, seen = [None] * len(D), None, None, 0
    for i, d in enumerate(D):
        x = net.get(d)
        if x is None:
            continue
        if prev is None or cost is None or (x > 0) != (prev > 0) or prev == 0:
            cost = C[i]
        elif abs(x) > abs(prev):
            cost = (cost * abs(prev) + C[i] * (abs(x) - abs(prev))) / abs(x)
        prev = x; seen += 1
        if seen > 60:
            out[i] = tc._sgn(C[i] - cost)
    return out


def breadth_states(D, C, data):
    files = sorted(glob.glob(os.path.join(data or "", "twse", "*.csv")))
    if len(files) < 120:
        return None, None
    days = [os.path.basename(f)[:-4] for f in files]
    px, val = collections.defaultdict(dict), collections.defaultdict(dict)
    for d, f in zip(days, files):
        for line in open(f, encoding="utf-8"):
            p = line.strip().split(",")
            if len(p) != 3 or p[0].startswith("0"):
                continue
            try:
                px[p[0]][d] = float(p[2]); val[p[0]][d] = float(p[1] or 0)
            except ValueError:
                continue
    codes = list(px); ix = {d: k for k, d in enumerate(days)}
    P = np.full((len(codes), len(days)), np.nan); Vv = np.zeros((len(codes), len(days)))
    for a, c in enumerate(codes):
        for d, v in px[c].items():
            P[a, ix[d]] = v
        for d, v in val[c].items():
            Vv[a, ix[d]] = v
    b20 = {}
    for t in range(80, len(days)):
        av = Vv[:, t - 60:t].mean(1)                     # 前一日為止 60 日均額（不含當天）
        top = np.argsort(-av)[:100]
        w = P[top, t - 19:t + 1]
        ok = ~np.isnan(w).any(1)
        if ok.sum() >= 80:
            b20[days[t]] = float((w[ok, -1] > w[ok].mean(1)).mean())
    br, dv = [None] * len(D), [None] * len(D)
    for i, d in enumerate(D):
        v = b20.get(d)
        if v is None:
            continue
        br[i] = 1 if v > .6 else -1 if v < .4 else 0
        if i >= 59:
            hi, lo = max(C[i - 59:i + 1]), min(C[i - 59:i + 1])
            dv[i] = -1 if (C[i] >= hi * .98 and v < .5) else 1 if (C[i] <= lo * 1.02 and v > .5) else 0
    return br, dv


def _ncdf(x):
    return .5 * (1 + math.erf(x / math.sqrt(2)))


def _bs(S, K, T, s, call):
    if s <= 0 or T <= 0:
        return max(0.0, (S - K) if call else (K - S))
    d1 = (math.log(S / K) + s * s * T / 2) / (s * math.sqrt(T)); d2 = d1 - s * math.sqrt(T)
    return S * _ncdf(d1) - K * _ncdf(d2) if call else K * _ncdf(-d2) - S * _ncdf(-d1)


def _iv(price, S, K, T, call):
    if price is None or price <= 0 or T <= 0:
        return None
    lo, hi = .01, 3.0
    if _bs(S, K, T, hi, call) < price:
        return None
    for _ in range(50):
        m = (lo + hi) / 2
        if _bs(S, K, T, m, call) > price:
            hi = m
        else:
            lo = m
    return (lo + hi) / 2


def option_states(D, C, data):
    raw = {}
    for f in sorted(glob.glob(os.path.join(data or "", "opt_raw", "*.json"))):
        raw.update(json.load(open(f)))
    if len(raw) < 120:
        return None, None
    exp = {}
    for d in sorted(raw):
        for c in raw[d]:
            exp[c] = d          # 合約最後出現日＝到期日（到期日事先公告，不算偷看；同 oi_wall.load）
    import datetime as dt
    mp, walls = [None] * len(D), {}
    for i, d in enumerate(D):
        live = [c for c in raw.get(d, {}) if exp[c] > d]
        if not live:
            continue
        near = min(live, key=lambda c: (exp[c], c))
        b = dict(raw[d][near], exp=exp[near].replace("-", ""))
        S = C[i]
        cK = {int(k): v for k, v in b["C"].items() if abs(int(k) - S) <= 1500}
        pK = {int(k): v for k, v in b["P"].items() if abs(int(k) - S) <= 1500}
        if not cK or not pK or sum(v[0] for v in cK.values()) + sum(v[0] for v in pK.values()) < 5000:
            continue
        ks = sorted(set(cK) | set(pK))
        pain = {s: sum(v[0] * max(s - k, 0) for k, v in cK.items()) + sum(v[0] * max(k - s, 0) for k, v in pK.items()) for s in ks}
        m = min(pain, key=pain.get)
        mp[i] = -1 if S > m * 1.01 else 1 if S < m * .99 else 0
        e = b["exp"]; T = max((dt.date(int(e[:4]), int(e[4:6]), int(e[6:])) - dt.date.fromisoformat(d)).days, 1) / 365
        gc, gp = {}, {}
        for k, (oi, st) in cK.items():
            if k >= S and oi:
                s = _iv(st, S, k, T, True)
                if s:
                    d1 = (math.log(S / k) + s * s * T / 2) / (s * math.sqrt(T)); gc[k] = oi * math.exp(-d1 * d1 / 2) / (S * s * math.sqrt(T))
        for k, (oi, st) in pK.items():
            if k <= S and oi:
                s = _iv(st, S, k, T, False)
                if s:
                    d1 = (math.log(S / k) + s * s * T / 2) / (s * math.sqrt(T)); gp[k] = oi * math.exp(-d1 * d1 / 2) / (S * s * math.sqrt(T))
        if gc and gp:
            walls[d] = (max(gc, key=gc.get), max(gp, key=gp.get))
    gx = [None] * len(D)
    for i in range(1, len(D)):
        w = walls.get(D[i - 1])
        if w:
            cw, pw = w
            gx[i] = 1 if C[i] > cw >= C[i - 1] else -1 if C[i] < pw <= C[i - 1] else 0
    return mp, gx


def all_states(K, cache, data):
    D, O, Hh, L, C = K["d"], K["o"], K["h"], K["l"], K["c"]
    V = [v or 0 for v in (K.get("v") or [1] * len(D))]
    ps = tc.price_states(O, Hh, L, C, V)
    cs = tc.chip_states(D, cache)
    S = {k: ps[k] for k in PRICE if k in ps}
    S["vwap_dev"] = vwap_dev(C, V)
    S["retail_mtx"] = cs["retail_x"]
    rt = tc.retail(cache, "inst_TMF", "fut_TMF", "TMF")
    S["retail_tmf"] = pctl_state([rt.get(d) for d in D], -1, 1) if rt else None
    S["f_ratio"], S["pcr"], S["f_opt"] = cs["f_ratio"], cs["pcr"], cs["f_opt"]
    m200 = tc._ma(C, 200)
    S["ma200"] = [None if m200[i] is None else tc._sgn(C[i] - m200[i]) for i in range(len(D))]
    ch = [cs[k] for k in ("f_fut5", "i_fut5", "f_opt", "i_opt", "f_spot5", "retail")]   # 同 trend_cont combo_chip（2026-12-24 補進組合測試）
    def agree(i):
        v = [c[i] for c in ch if c[i] is not None]
        return None if len(v) < 4 else 1 if sum(x == 1 for x in v) >= 4 else -1 if sum(x == -1 for x in v) >= 4 else 0
    S["chip4"] = [agree(i) for i in range(len(D))]
    S["f_cost"] = foreign_cost(D, C, cache)
    S["wall"] = tc.wall_states(D, C, cache)
    S["breadth"], S["breadth_div"] = breadth_states(D, C, data)
    S["max_pain"], S["gex_wall"] = option_states(D, C, data)
    return {k: v for k, v in S.items() if v is not None and sum(x is not None for x in v) >= 120}


# ---------------- 檢定（numpy 向量化，口徑同 trend_cont.evaluate） ----------------
class Frame:
    def __init__(self, D, Hh, L, C, use, side):
        n = len(D); self.D = D
        ma = [sum(C[i - 19:i + 1]) / 20 if i >= 19 else None for i in range(n)]
        hi20 = [max(Hh[max(0, i - 19):i + 1]) for i in range(n)]
        lo20 = [min(L[max(0, i - 19):i + 1]) for i in range(n)]
        self.trend, self.y, self.cell = np.zeros(n, bool), np.zeros(n, bool), np.zeros(n, int)
        for i in range(n):
            if ma[i] is None or i + H >= n:
                continue
            # 中繼看同向趨勢；反轉預警：空方訊號看漲勢中、多方訊號看跌勢中
            up = C[i] > ma[i]; dn = C[i] < ma[i]
            if (use == "cont" and ((side > 0 and up) or (side < 0 and dn))) or (use == "rev" and ((side < 0 and up) or (side > 0 and dn))):
                self.trend[i] = True
                mn, mx = min(L[i + 1:i + 1 + H]), max(Hh[i + 1:i + 1 + H])
                if use == "cont":
                    self.y[i] = mn < lo20[i] if side < 0 else mx > hi20[i]
                else:
                    self.y[i] = mn / C[i] - 1 <= -REV if side < 0 else mx / C[i] - 1 >= REV
                dist = C[i] / hi20[i] - 1 if up else C[i] / lo20[i] - 1
                self.cell[i] = int(math.floor(dist / 0.005))


def test(fr, sig, idx, shifts, rng):
    """sig：bool 陣列；idx：可用日子（趨勢中且組合每項都有資料）。回傳效果與同位置/位移 p。"""
    idx = idx[fr.trend[idx]]
    n = len(idx)
    if n < 40:
        return None
    lab, y, cel = sig[idx], fr.y[idx].astype(np.float32), fr.cell[idx]
    k_on = int(lab.sum())
    first, last = 0, -99
    for t in idx[lab]:
        if t - last > 5:
            first += 1; last = t
    res = {"n": k_on, "ep": first, "days": n}
    if k_on < 8 or n - k_on < 8:
        return res
    cells, inv, cnt = np.unique(cel, return_inverse=True, return_counts=True)
    keep = cnt[inv] >= 4
    G = len(cells)
    M = np.zeros((n, G), np.float32); M[np.arange(n), inv] = 1; M[~keep] = 0
    # 位移只有 n-20 種。要求次數超過種類數時每種各用一次；隨機重複抽會把 p 算得比做得到的最小值還小（2026-12-30 修）
    ks = np.arange(10, n - 10) if shifts >= n - 20 else rng.integers(10, n - 10, shifts)
    Lm = np.stack([np.roll(lab, -int(k)) for k in ks] + [lab]).astype(np.float32)   # 最後一列＝實際
    a_sum, a_n = (Lm * y) @ M, Lm @ M
    c_sum, c_n = (y @ M)[None, :] - a_sum, M.sum(0)[None, :] - a_n
    ok = (a_n > 0) & (c_n > 0)
    md = np.where(ok, (a_sum / np.maximum(a_n, 1) - c_sum / np.maximum(c_n, 1)) * a_n, 0).sum(1) / np.maximum(np.where(ok, a_n, 0).sum(1), 1)
    A, nA = Lm @ y, Lm.sum(1)
    ud = A / nA - (y.sum() - A) / (n - nA)
    res.update({"hit": round(float(y[lab].mean()) * 100, 1), "hit_o": round(float(y[~lab].mean()) * 100, 1),
                "eff": round(float(md[-1]) * 100, 1),
                "p_match": round(float(((md[:-1] >= md[-1]).sum() + 1) / (len(ks) + 1)), 4),
                "p_shift": round(float(((ud[:-1] >= ud[-1]).sum() + 1) / (len(ks) + 1)), 4)})
    return res


def years_agree(fr, sig, idx):
    idx = idx[fr.trend[idx]]; agree = 0; yrs = {}
    for Y in sorted({fr.D[i][:4] for i in idx}):
        yi = np.array([i for i in idx if fr.D[i][:4] == Y])
        on, off = yi[sig[yi]], yi[~sig[yi]]
        if len(on) >= 5 and len(off):
            a, b = fr.y[on].mean(), fr.y[off].mean(); yrs[Y] = [int(len(on)), round(float(a) * 100)]
            agree += a > b
    return int(agree), yrs


def run(K, S, shifts_train=500, shifts_valid=2000):
    D, Hh, L, C = K["d"], K["h"], K["l"], K["c"]; n = len(D)
    keys = list(S); other = [k for k in keys if k not in PRICE]
    combos = [(k,) for k in keys]
    for r in (2, 3):
        combos += [c for c in itertools.combinations(keys, r) if any(k in other for k in c)]
    rng = np.random.default_rng(SEED)
    frames = {(u, s): Frame(D, Hh, L, C, u, s) for u in ("cont", "rev") for s in (1, -1)}
    arr = {k: np.array([np.nan if v is None else v for v in S[k]], float) for k in keys}
    rows = []
    for (u, s), fr in frames.items():
        for cb in combos:
            have = np.ones(n, bool); sig = np.ones(n, bool)
            for k in cb:
                have &= ~np.isnan(arr[k]); sig &= arr[k] == s
            idx = np.where(have & fr.trend)[0]
            if len(idx) < 60:
                continue
            cut = idx[int(len(idx) * SPLIT)]
            tr, va = idx[idx < cut], idx[idx >= cut]
            r_tr = test(fr, sig, tr, shifts_train, rng)
            row = {"use": u, "side": s, "combo": list(cb), "k": len(cb), "from": D[idx[0]], "split": D[cut], "train": r_tr}
            row["cand"] = bool(r_tr and r_tr.get("p_match") is not None and r_tr["ep"] >= 10 and r_tr["p_match"] < .05 and r_tr["eff"] > 0)
            rows.append(row)
    cands = [r for r in rows if r["cand"]]
    for r in cands:
        fr = frames[(r["use"], r["side"])]
        have = np.ones(n, bool); sig = np.ones(n, bool)
        for k in r["combo"]:
            have &= ~np.isnan(arr[k]); sig &= arr[k] == r["side"]
        idx = np.where(have & fr.trend)[0]
        r["valid"] = test(fr, sig, idx[idx >= np.searchsorted(D, r["split"])], shifts_valid, rng)
        r["full"] = test(fr, sig, idx, shifts_train, rng)
        r["agree"], r["years"] = years_agree(fr, sig, idx)
    pv = [(r["valid"] or {}).get("p_match") for r in cands]
    tested = [(r, p) for r, p in zip(cands, pv) if p is not None]
    for (r, _), ok in zip(tested, tc.bh([p for _, p in tested]) if tested else []):
        r["bh"] = ok
    for r in rows:
        v = r.get("valid") or {}; f = r.get("full") or {}
        if r["cand"] and r.get("bh") and v.get("eff", 0) > 0 and f.get("ep", 0) >= 20 and r.get("agree", 0) >= 2:
            r["grade"] = "good"
        elif r["cand"] and v.get("p_match") is not None and v["p_match"] < .10 and v.get("eff", 0) > 0:
            r["grade"] = "watch"
        else:
            r["grade"] = "bad"
    return rows


def label(r):
    s = r["side"]
    word = ("上漲中繼" if s > 0 else "下跌中繼") if r["use"] == "cont" else ("跌勢中反彈預警" if s > 0 else "漲勢中回檔預警")
    return word, "＋".join(SIDE[k][0 if s > 0 else 1] for k in r["combo"])


SIDE = {  # 每項在「偏多 +1／偏空 −1」那天的白話（推播與網站用，避免「高／低」看不出是哪邊）
    "kd": ("K>D", "K<D"), "macd_h": ("MACD 柱>0", "MACD 柱<0"), "rsi": ("RSI>60", "RSI<40"),
    "ma5_20": ("5 日線在 20 日線上", "5 日線在 20 日線下"), "breadth": ("前100大寬度>60%", "前100大寬度<40%"),
    "breadth_div": ("低點附近寬度>50%（寬度背離偏多）", "高點附近寬度<50%（寬度背離偏空）"),
    "vwap_dev": ("VWAP20 偏離近一年最低 10%", "VWAP20 偏離近一年最高 10%"),
    "retail_mtx": ("小台散戶極度偏空", "小台散戶極度偏多"), "retail_tmf": ("微台散戶極度偏空", "微台散戶極度偏多"),
    "f_ratio": ("外資多空比近一年最高 10%", "外資多空比近一年最低 10%（B籌碼低）"),
    "f_cost": ("收盤在外資期貨成本線上", "收盤在外資期貨成本線下"),
    "max_pain": ("收盤低於最大痛點 1% 以上", "收盤高於最大痛點 1% 以上"),
    "gex_wall": ("突破 Gamma 壓力牆", "跌破 Gamma 支撐牆"), "wall": ("突破未平倉壓力牆", "跌破未平倉支撐牆"),
    "pcr": ("P/C 近一年最高 20%", "P/C 近一年最低 20%"), "f_opt": ("外資選擇權偏多", "外資選擇權偏空"),
    "ma200": ("年線之上（多頭環境）", "年線之下（空頭環境）"), "chip4": ("法人籌碼 4 項以上偏多", "法人籌碼 4 項以上偏空"),
}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache", default=os.path.join(ROOT, "cache"))
    ap.add_argument("--data", default="")
    ap.add_argument("--out", default=os.path.join(ROOT, "docs/data/combo_chip.json"))
    a = ap.parse_args()
    K = json.load(open(os.path.join(ROOT, "docs/data/kline_d.json"), encoding="utf-8"))
    S = all_states(K, a.cache, a.data)
    cover = {k: next(K["d"][i] for i, v in enumerate(S[k]) if v is not None) for k in S}
    missing = [NAMES[k] for k in NAMES if k not in S]
    rows = run(K, S)
    cnt = collections.Counter((r["use"], r["k"]) for r in rows)
    good = [r for r in rows if r["grade"] == "good"]; watch = [r for r in rows if r["grade"] == "watch"]
    i0 = len(K["d"]) - 1
    out_rows = []
    for r in sorted(good + watch, key=lambda r: (r["grade"] != "good", -(r["valid"] or {}).get("eff", 0))):
        w, nm = label(r)
        on = all(S[k][i0] == r["side"] for k in r["combo"])
        ma = sum(K["c"][i0 - 19:i0 + 1]) / 20
        tr_ok = (K["c"][i0] > ma) == ((r["side"] > 0) if r["use"] == "cont" else (r["side"] < 0))
        out_rows.append({"grade": r["grade"], "use": r["use"], "side": r["side"], "kind": w, "name": nm, "combo": r["combo"],
                         "from": r["from"], "split": r["split"], "train": r["train"], "valid": r["valid"], "full": r["full"],
                         "agree": r["agree"], "years": r["years"], "bh": r.get("bh", False), "on": bool(on and tr_ok)})
    res = {"updated": K["d"][i0], "frozen_on": K["d"][i0], "rule": "指標測試要包含組合測試（2026-12-23 使用者固定規則）",
           "method": "AND 組合；中繼＝10日內再創20日新高/新低，反轉預警＝10日內反向走≥3%；同位置對照＋循環位移置換；前60%建模、後40%驗證＋BH q=0.10；good 另需全期≥20段、≥2年度一致",
           "indicators": {k: {"name": NAMES[k], "from": cover[k]} for k in S}, "not_tested": missing,
           "tested": {f"{u}_{k}": c for (u, k), c in sorted(cnt.items())}, "candidates": sum(r["cand"] for r in rows),
           "good": sum(r["grade"] == "good" for r in rows), "watch": sum(r["grade"] == "watch" for r in rows), "rows": out_rows}
    json.dump(res, open(a.out, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print(json.dumps({k: res[k] for k in ("indicators", "not_tested", "tested", "candidates", "good", "watch")}, ensure_ascii=False, indent=1))
    for r in out_rows[:40]:
        v, f = r["valid"] or {}, r["full"] or {}
        print(f"{r['grade']:5} {r['kind']} {r['name'][:70]} | 建模 p={r['train']['p_match']} 效果{r['train']['eff']} {r['train']['ep']}段"
              f" | 驗證 p={v.get('p_match')} 效果{v.get('eff')} {v.get('ep')}段 BH={r['bh']} | 全期 {f.get('ep')}段 命中{f.get('hit')}%/對照{f.get('hit_o')}% 年{r['agree']} {r['years']}{' ●亮' if r['on'] else ''}")


def masks(S, r, n):
    """凍結組合的（每項都有資料, 亮燈）；缺資料回 None。"""
    if not all(k in S for k in r["combo"]):
        return None
    a = np.array([[np.nan if v is None else v for v in S[k]] for k in r["combo"]], float)
    return ~np.isnan(a).any(0), (a == r["side"]).all(0)


def forward(fr, have, sig, D, frozen):
    """凍結日之後的新樣本：天數、段數、命中，對照＝新樣本裡同位置沒亮的日子（test 的 hit_o／eff）。"""
    i = np.where(have & fr.trend & (np.array(D) > frozen))[0]; on = i[sig[i]]; ep, last = 0, -99
    for t in on:
        if t - last > 5:
            ep += 1; last = t
    r = {"days": len(i), "n": len(on), "ep": ep, "hit": round(float(fr.y[on].mean()) * 100, 1) if len(on) else None}
    t = test(fr, sig, i, 10 ** 9, None)
    if t and t.get("p_match") is not None:
        r.update({"hit_o": t["hit_o"], "eff": t["eff"], "p_match": t["p_match"]})
    return r


def judge(rows, m):
    """rows：[(valid, full, agree, fwd)]；m＝當初一起檢定的候選數。回傳 [(good?, 原因)]。
    甲（原標準）：驗證段 BH q=0.10 過＋效果為正＋全期 ≥20 段＋≥2 年度一致。這次算不到的候選一律當 p=1（只會更嚴）。
    乙（全新資料）：凍結後新樣本 ≥20 段、效果為正，且在追蹤名單內做 BH q=0.10 過。"""
    pa = [(v or {}).get("p_match") for v, *_ in rows]; pa = [1. if p is None else p for p in pa]
    pb = [f["p_match"] if f and f.get("ep", 0) >= 20 and f.get("p_match") is not None else 1. for *_, f in rows]
    A, B = tc.bh(pa + [1.] * max(m - len(pa), 0))[:len(pa)], tc.bh(pb); out = []
    for (v, full, ag, f), a, b in zip(rows, A, B):
        if a and v["eff"] > 0 and full["ep"] >= 20 and ag >= 2:
            out.append((True, "驗證段通過多重檢定校正"))
        elif b and f["eff"] > 0:
            out.append((True, f"凍結後新樣本 {f['ep']} 段贏過同位置對照"))
        else:
            out.append((False, "驗證段沒通過多重檢定校正，凍結後新樣本也還不夠或沒贏"))
    return out


def regrade(out=os.path.join(ROOT, "docs/data/combo_chip.json"), cache=os.path.join(ROOT, "cache"), data=""):
    """每週：規則與切割日都不變，用最新資料重驗凍結組合。只在 有效 ⇄ 觀察中 之間自動升降，不會降到不推。
    從有效降下來的加 keep_push：亮燈照樣推，改用「⚠️ 風險升高，僅供參考」（push.py、alert_channel.py 讀這個欄位）。"""
    j = json.load(open(out, encoding="utf-8"))
    K = json.load(open(os.path.join(ROOT, "docs/data/kline_d.json"), encoding="utf-8"))
    D = K["d"]; n = len(D); S = all_states(K, cache, data); frozen = j.get("frozen_on") or j["updated"]; got = []
    for r in j["rows"]:
        m = masks(S, r, n)
        if m is None:
            continue            # 需要本機寬度／逐履約價資料的組合：這裡驗不到，分級維持原樣
        fr = Frame(D, K["h"], K["l"], K["c"], r["use"], r["side"]); have, sig = m
        ix = np.where(have & fr.trend)[0]; c = np.searchsorted(D, r["split"])
        v, full = (test(fr, sig, z, 10 ** 9, None) for z in (ix[ix >= c], ix))
        if not full or full.get("eff") is None:
            continue
        r["valid"], r["full"] = v, full; r["agree"], r["years"] = years_agree(fr, sig, ix); r["fwd"] = forward(fr, have, sig, D, frozen); got.append(r)
    need = j["candidates"]
    for r, (ok, why) in zip(got, judge([(r["valid"], r["full"], r["agree"], r["fwd"]) for r in got], need)):
        new = "good" if ok else "watch"; r["bh"] = bool(ok); v = r["valid"] or {}
        # 這個檢定最小只能到 1/(天數-19)；樣本太短時再準也過不了，寫清楚免得誤會成「沒效」
        r["gate"] = {"p": v.get("p_match"), "p_min": round(1 / max(v.get("days", 0) - 19, 1), 4), "p_need": round(.10 / need, 4), "fwd_ep": r["fwd"]["ep"], "fwd_need": 20, "why": why}
        if new != r["grade"]:
            j.setdefault("grade_log", []).append({"date": D[-1], "name": r["name"], "from": r["grade"], "to": new, "why": why})
            if r["grade"] == "good":
                r["keep_push"] = True
            print("分級變動", r["name"], r["grade"], "→", new, why)
            r["grade"] = new
    j["regraded"] = D[-1]
    j["good"], j["watch"] = (sum(r["grade"] == g for r in j["rows"]) for g in ("good", "watch"))
    json.dump(j, open(out, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    for r in got:
        print(r["grade"], r["name"], r["gate"], "照推" if r.get("keep_push") else "")
    return j


def live(out=os.path.join(ROOT, "docs/data/combo_chip.json"), cache=os.path.join(ROOT, "cache"), data=""):
    """每日（update.yml）：不重新挑選，只對研究當天凍結的有效/觀察中組合算今天亮不亮，並結算凍結日之後的新樣本。
    寬度/最大痛點/GEX 需要 --data（不在 repo），Actions 上算不到的組合標「今日無資料」，不編造。"""
    if not os.path.exists(out):
        return print("還沒有研究結果，先跑 python backtests/combo_chip.py --data DIR")
    j = json.load(open(out, encoding="utf-8"))
    if "regraded" not in j:         # 還沒用修正後的檢定重驗過（剛上線或剛重跑研究）：先重驗一次，之後由 weekly.yml 每週做
        j = regrade(out, cache, data)
    K = json.load(open(os.path.join(ROOT, "docs/data/kline_d.json"), encoding="utf-8"))
    D, Hh, L, C = K["d"], K["h"], K["l"], K["c"]; n = len(D); i0 = n - 1
    S = all_states(K, cache, data)
    ma = sum(C[i0 - 19:i0 + 1]) / 20
    frozen = j.get("frozen_on") or j["updated"]
    for r in j["rows"]:
        if not all(k in S for k in r["combo"]):
            r["on"], r["today"] = False, "今日無資料（需本機寬度/選擇權逐履約價資料）"
            continue
        on = all(S[k][i0] == r["side"] for k in r["combo"])
        tr_ok = (C[i0] > ma) == ((r["side"] > 0) if r["use"] == "cont" else (r["side"] < 0))
        r["on"], r["today"] = bool(on and tr_ok), ("亮" if on and tr_ok else "未亮")
        fr = Frame(D, Hh, L, C, r["use"], r["side"])
        r["fwd"] = forward(fr, *masks(S, r, n), D, frozen)
    j["frozen_on"], j["updated"] = frozen, D[i0]
    json.dump(j, open(out, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print("combo_chip live", D[i0], [(r["kind"], r["name"][:30], r["today"]) for r in j["rows"]])


def selftest():
    rng = np.random.default_rng(1)
    n = 900
    C = list(100 * np.cumprod(1 + rng.normal(0, .003, n))); Hh = [c * 1.004 for c in C]; L = [c * .996 for c in C]
    D = [f"{2019 + i // 250}-{(i % 250) // 21 + 1:02d}-{i % 21 + 1:02d}" for i in range(n)]
    fr = Frame(D, Hh, L, C, "rev", -1)
    sig = np.zeros(n, bool)
    up = np.where(fr.trend)[0]
    for t in up[::15]:   # 正控制：訊號後一定大跌
        sig[t] = True
        for j in range(t + 2, min(n, t + 4)):
            L[j] = C[t] * .95
    fr = Frame(D, Hh, L, C, "rev", -1)
    r = test(fr, sig, np.arange(n), 300, np.random.default_rng(2))
    assert r["hit"] == 100.0 and r["p_match"] < .05, r
    z = test(fr, rng.random(n) < .2, np.arange(n), 300, np.random.default_rng(3))   # 負控制：隨機訊號不該顯著
    assert z["p_match"] > .01, z
    # 位移不可重複抽：80 天只有 60 種位移，p 不可能小於 1/61
    k = np.zeros(n, bool); k[up[:20]] = True; w = test(fr, k, up[:80], 2000, np.random.default_rng(4))
    assert w["p_match"] >= round(1 / 61, 4), w
    # 升降級：現況（89 天、p=0.0143、53 候選）不過；驗證段夠小、或凍結後新樣本滿 20 段且贏才升；19 段不升
    F = {"ep": 23}; no = {"ep": 0}; J = lambda p, f: judge([({"p_match": p, "eff": 30.}, F, 3, f)], 53)[0][0]   # noqa: E731
    fw = lambda e, x, p: {"ep": e, "eff": x, "p_match": p}   # noqa: E731
    assert not J(.0143, no) and J(.0018, no) and J(.0143, fw(20, 15., .02)), "升級規則"
    assert not J(.0143, fw(19, 15., .02)) and not J(.0143, fw(25, -5., .02)) and not J(.0143, fw(25, 5., .4)), "不該升級"
    print("selftest ok", r["p_match"], z["p_match"])


if __name__ == "__main__":
    {"selftest": selftest, "live": live, "regrade": regrade}.get((sys.argv[1:2] or [""])[0], main)()
