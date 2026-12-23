#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""中繼訊號預警（上漲中繼／下跌中繼）：每日更新 docs/data/trendcont.json（⑦準確度頁「中繼訊號預警」）。

問題：已經在趨勢中時，這個訊號出現後，趨勢是不是比較容易延續？
  跌勢日＝台指期收盤在 20 日均線之下；漲勢日＝收盤在 20 日均線之上。
  結果＝之後 10 個交易日內是否「再創新低／新高」（跌破／突破近 20 日最低／最高價），以及再走 ≥3%、10 日報酬。
  對照 1：同樣在趨勢中、但沒有訊號的日子（循環位移置換檢定）。
  對照 2：同樣在趨勢中、且離 20 日低／高點一樣近（每 0.5% 一格）的日子（格內打亂置換）——
         避免「訊號日本來就比較靠近高低點，所以本來就容易創新高低」的假象。
分級：配對 p<0.05、≥20 段、且有 ≥2 個年度方向一致＝有效（才夠格推播，需另經 PR 才接推播）；
      配對 p<0.10 且位移 p<0.25＝觀察中；其餘＝✗ 不行。只顯示、不進燈號、不推播。
資料：cache/inst_TXF_*（外資台指期）、cache/inst_MXF_*＋cache/fut_MTX_*（小台散戶）、docs/data/kline_d.json。
用法：python backtests/trend_cont.py live（update.yml 每日跑）／selftest
"""
import collections, csv, glob, io, json, os, random, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = f"{ROOT}/docs/data/trendcont.json"
H = 10
PERM = 1000


def _num(v):
    v = v.replace(",", "").strip()
    return float(v) if v not in ("", "-") else 0.0


def _csv(f):
    R = list(csv.reader(io.StringIO(open(f, encoding="utf-8").read())))
    return ({h.strip(): i for i, h in enumerate(R[0])}, R[1:]) if R else ({}, [])


def foreign(cache):
    rat, net = {}, {}
    for f in glob.glob(f"{cache}/inst_TXF_*.csv"):
        Hd, R = _csv(f)
        if not all(k in Hd for k in ("商品名稱", "身份別", "多方未平倉口數", "空方未平倉口數")):
            continue
        for r in R:
            if len(r) < len(Hd) - 2 or "臺股期貨" not in r[Hd["商品名稱"]] or r[Hd["身份別"]].strip() not in ("外資及陸資", "外資"):
                continue
            d = r[0].strip().replace("/", "-")
            lo, sh = _num(r[Hd["多方未平倉口數"]]), _num(r[Hd["空方未平倉口數"]])
            if sh:
                rat[d] = lo / sh
            net[d] = lo - sh
    return rat, net


def retail(cache, inst="inst_MXF", fut="fut_MTX", sym="MTX"):
    net, oi = collections.defaultdict(float), collections.defaultdict(float)
    for f in glob.glob(f"{cache}/{inst}_*.csv"):
        Hd, R = _csv(f)
        if "多空未平倉口數淨額" not in Hd:
            continue
        for r in R:
            if len(r) >= len(Hd) - 2 and r[Hd["身份別"]].strip() in ("外資及陸資", "外資", "投信", "自營商"):
                net[r[0].strip().replace("/", "-")] += _num(r[Hd["多空未平倉口數淨額"]])
    for f in glob.glob(f"{cache}/{fut}_*.csv"):
        Hd, R = _csv(f)
        if "未沖銷契約數" not in Hd or "交易時段" not in Hd:
            continue
        for r in R:
            if len(r) >= len(Hd) - 2 and r[1].strip() == sym and r[Hd["交易時段"]].strip() == "一般":
                oi[r[0].strip().replace("/", "-")] += _num(r[Hd["未沖銷契約數"]])
    return {d: -net[d] / oi[d] for d in net if oi.get(d)}


def pctl(vals, w=250, mn=120):
    """近 w 日（不含當天）百分位，至少 mn 筆才算。"""
    out = [None] * len(vals)
    for i, v in enumerate(vals):
        if v is None:
            continue
        x = [u for u in vals[max(0, i - w):i] if u is not None]
        if len(x) >= mn:
            out[i] = sum(u < v for u in x) / len(x)
    return out


def evaluate(D, Hh, L, C, sig, side, rng=None):
    """sig：每天 True/False/None（None＝沒資料）。side=-1 下跌中繼、+1 上漲中繼。"""
    rng = rng or random.Random(11)
    n = len(D)
    ma = [sum(C[i - 19:i + 1]) / 20 if i >= 19 else None for i in range(n)]
    hi20 = [max(Hh[max(0, i - 19):i + 1]) for i in range(n)]
    lo20 = [min(L[max(0, i - 19):i + 1]) for i in range(n)]
    have, new, far, ret, dist = [], {}, {}, {}, {}
    for i in range(n):
        if ma[i] is None or i + H >= n or sig[i] is None:
            continue
        if (side < 0 and C[i] >= ma[i]) or (side > 0 and C[i] <= ma[i]):
            continue
        have.append(i)
        if side < 0:
            mn = min(L[i + 1:i + 1 + H]); new[i] = mn < lo20[i]; far[i] = mn / C[i] - 1 <= -.03; dist[i] = C[i] / lo20[i] - 1
        else:
            mx = max(Hh[i + 1:i + 1 + H]); new[i] = mx > hi20[i]; far[i] = mx / C[i] - 1 >= .03; dist[i] = C[i] / hi20[i] - 1
        ret[i] = C[i + H] / C[i] - 1
    s = [i for i in have if sig[i]]
    o = [i for i in have if not sig[i]]
    first, last = [], -99
    for i in s:
        if i - last > 5:
            first.append(i)
            last = i
    mean = lambda ix, m: round(sum(m[i] for i in ix) / len(ix) * 100, 1) if ix else None  # noqa: E731
    res = {"n": len(s), "ep": len(first), "n_o": len(o),
           "new": mean(s, new), "new_o": mean(o, new), "far": mean(s, far), "far_o": mean(o, far),
           "ret": mean(s, ret) if s else None, "ret_o": mean(o, ret) if o else None,
           "p_shift": None, "p_match": None, "new_m": None, "years": {}, "grade": "bad"}
    if len(s) < 8 or len(o) < 8:
        res["grade"] = "wait"
        return res
    # 對照 1：循環位移
    lab = [bool(sig[i]) for i in have]; y = [new[i] for i in have]

    def diff(lb):
        a = [v for v, b in zip(y, lb) if b]; b_ = [v for v, b in zip(y, lb) if not b]
        return (sum(a) / len(a) - sum(b_) / len(b_)) if a and b_ else 0
    obs = diff(lab); cnt = 0
    for _ in range(PERM):
        k = rng.randrange(10, len(lab) - 10)
        cnt += diff(lab[k:] + lab[:k]) >= obs
    res["p_shift"] = round((cnt + 1) / (PERM + 1), 3)
    # 對照 2：同距離格內打亂
    cell = collections.defaultdict(list)
    for i in have:
        cell[int(dist[i] // 0.005)].append(i)
    use = {b: ix for b, ix in cell.items() if sum(bool(sig[i]) for i in ix) and sum(not sig[i] for i in ix) >= 3}

    def mdiff(lb):
        tot = w = 0
        for b, ix in use.items():
            a = [new[i] for i in ix if lb[i]]; c = [new[i] for i in ix if not lb[i]]
            if a and c:
                tot += (sum(a) / len(a) - sum(c) / len(c)) * len(a); w += len(a)
        return tot / w if w else 0
    base = {i: bool(sig[i]) for i in have}
    mobs = mdiff(base); cnt = 0
    for _ in range(PERM):
        lb = dict(base)
        for ix in use.values():
            v = [base[i] for i in ix]; rng.shuffle(v); lb.update(zip(ix, v))
        cnt += mdiff(lb) >= mobs
    res["p_match"] = round((cnt + 1) / (PERM + 1), 3)
    res["new_m"] = round(res["new"] - mobs * 100, 1) if res["new"] is not None else None
    for i in s:
        yy = res["years"].setdefault(D[i][:4], [0, 0])
        yy[0] += 1; yy[1] += new[i]
    agree = 0
    for Y, (k, hit) in res["years"].items():
        oy = [new[i] for i in o if D[i][:4] == Y]
        if k >= 5 and oy and hit / k > sum(oy) / len(oy):
            agree += 1
    res["years"] = {Y: {"n": k, "new": round(hit / k * 100)} for Y, (k, hit) in sorted(res["years"].items())}
    if res["p_match"] < .05 and len(first) >= 20 and agree >= 2:
        res["grade"] = "good"
    elif res["p_match"] < .10 and res["p_shift"] < .25:
        res["grade"] = "watch"
    return res


SIGS = [  # id, 名稱, side, 資料, 條件
    ("fr_hi", "外資台指期多空比 近一年最高 10%", 1, "fr", lambda p: p > .9),
    ("fn_up", "外資台指期淨單 5 日增加 近一年最多 10%", 1, "fn", lambda p: p > .9),
    ("rt_lo", "小台散戶多空比 近一年最低 10%（散戶極度偏空）", 1, "rt", lambda p: p < .1),
    ("fn_dn", "外資台指期淨單 5 日減少 近一年最多 10%", -1, "fn", lambda p: p < .1),
    ("fr_lo", "外資台指期多空比 近一年最低 10%", -1, "fr", lambda p: p < .1),
    ("rt_hi", "小台散戶多空比 近一年最高 10%（散戶極度偏多）", -1, "rt", lambda p: p > .9),
]


def live():
    K = json.load(open(f"{ROOT}/docs/data/kline_d.json", encoding="utf-8"))
    D, Hh, L, C = K["d"], K["h"], K["l"], K["c"]
    cache = f"{ROOT}/cache"
    rat, net = foreign(cache)
    rt = retail(cache)
    fn = [net.get(d) for d in D]
    dfn = [fn[i] - fn[i - 5] if i >= 5 and fn[i] is not None and fn[i - 5] is not None else None for i in range(len(D))]
    P = {"fr": pctl([rat.get(d) for d in D]), "fn": pctl(dfn), "rt": pctl([rt.get(d) for d in D])}
    i0 = len(D) - 1
    ma = sum(C[i0 - 19:i0 + 1]) / 20
    trend = 1 if C[i0] > ma else -1
    out = {"updated": D[i0], "close": C[i0], "ma20": round(ma, 1), "trend": trend, "h": H, "sigs": []}
    for sid, name, side, key, cond in SIGS:
        p = P[key]
        sig = [None if v is None else cond(v) for v in p]
        r = evaluate(D, Hh, L, C, sig, side)
        r.update({"id": sid, "name": name, "side": side, "pct": None if p[i0] is None else round(p[i0] * 100),
                  "on": bool(sig[i0]) and trend == side})
        out["sigs"].append(r)
        print(f"{'上漲' if side > 0 else '下跌'}中繼｜{name}：{r['n']}天/{r['ep']}段 新{'高' if side > 0 else '低'} {r['new']}% vs {r['new_o']}%"
              f"（同距離 {r['new_m']}%）p位移={r['p_shift']} p配對={r['p_match']} → {r['grade']}{'｜今日亮' if r['on'] else ''}")
    json.dump(out, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))


def selftest():
    # 合成：跌勢中、訊號日之後一定再破低，非訊號日不破 → 新低率 100% vs 0%
    n = 200
    C = [100 - i * 0.05 for i in range(n)]
    Hh = [c + 0.3 for c in C]
    L = [c - 0.3 for c in C]
    D = [f"{2024 + i // 100}-01-{i % 100:02d}" for i in range(n)]
    sig = [None] * 20 + [False] * (n - 20)
    for i in range(30, 180, 12):
        sig[i] = True
        L[i + 3] = C[i] - 5  # 訊號後 3 天大跌破低
    r = evaluate(D, Hh, L, C, sig, -1)
    assert r["n"] == 13 and r["new"] == 100.0, r
    assert r["new_o"] < 100, r
    assert r["p_shift"] < .05, r
    sig2 = [None if s is None else False for s in sig]
    assert evaluate(D, Hh, L, C, sig2, -1)["grade"] == "wait"
    assert pctl([1, 2, 3, None, 4], w=3, mn=2) == [None, None, 1.0, None, 1.0]
    print("selftest ok")


if __name__ == "__main__":
    {"live": live, "selftest": selftest}.get((sys.argv[1:] or ["live"])[0], live)()
