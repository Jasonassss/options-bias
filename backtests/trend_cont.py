#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""中繼訊號預警（上漲中繼／下跌中繼）：每日更新 docs/data/trendcont.json（⑦準確度頁「中繼訊號預警」）。

問題：已經在趨勢中時，這個訊號出現後，趨勢是不是比較容易延續？
  跌勢日＝台指期收盤在 20 日均線之下；漲勢日＝收盤在 20 日均線之上。
  結果＝之後 10 個交易日內是否「再創新低／新高」（跌破／突破近 20 日最低／最高價），以及再走 ≥3%、10 日報酬。
  對照 1：同樣在趨勢中、但沒有訊號的日子（循環位移置換檢定）。
  對照 2：同樣在趨勢中、且離 20 日低／高點一樣近（每 0.5% 一格）的日子；置換用整條訊號循環位移（保留連續亮燈結構）——
         避免「訊號日本來就比較靠近高低點，所以本來就容易創新高低」的假象。
指標：網站現有、有歷史資料的全部指標（IND，價格 2019 起、籌碼 2024 起）＋3 個組合，兩個方向都測，依效果排名。
分級：配對 p<0.05、≥20 段、≥2 個年度方向一致、且全部檢定一起做 BH 校正（q=0.10）仍通過＝有效 good；
      配對 p<0.10 且位移 p<0.25＝觀察中 watch；其餘＝✗ bad。不進燈號。
推播：push/push.py trend_alert() 只推 grade=good 且今天亮（on）的，放在盤後總整理；分級每日重算，掉級自動停推。
資料：kline_d.json；cache/inst_TXF_*、inst_MXF_*＋fut_MTX_*、TXO_*（三大法人選擇權）、pcr_*、foreign_spot.json、oi_walls.json。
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
    use = {b: ix for b, ix in cell.items() if len(ix) >= 4}

    def mdiff(lb):
        tot = w = 0
        for b, ix in use.items():
            a = [new[i] for i in ix if lb[i]]; c = [new[i] for i in ix if not lb[i]]
            if a and c:
                tot += (sum(a) / len(a) - sum(c) / len(c)) * len(a); w += len(a)
        return tot / w if w else 0
    base = {i: bool(sig[i]) for i in have}
    mobs = mdiff(base); cnt = 0
    # 置換：整條訊號序列循環位移（保留連續亮燈的天數結構），距離格固定不動
    labs = [base[i] for i in have]
    for _ in range(PERM):
        k = rng.randrange(10, len(labs) - 10)
        cnt += mdiff(dict(zip(have, labs[k:] + labs[:k]))) >= mobs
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
    res["agree"] = agree
    if res["p_match"] < .05 and len(first) >= 20 and agree >= 2:
        res["grade"] = "good"
    elif res["p_match"] < .10 and res["p_shift"] < .25:
        res["grade"] = "watch"
    return res


# ---------- 指標：每一個回傳每天的狀態 +1 偏多／−1 偏空／0 中性／None 沒資料 ----------
def _ema(x, n):
    out, a, k = [], None, 2 / (n + 1)
    for v in x:
        a = v if a is None else a + k * (v - a)
        out.append(a)
    return out


def _ma(x, n):
    return [sum(x[i - n + 1:i + 1]) / n if i >= n - 1 else None for i in range(len(x))]


def _sgn(v, lo=0.0, hi=0.0):
    return None if v is None else (1 if v > hi else -1 if v < lo else 0)


def price_states(O, Hh, L, C, V):
    n = len(C)
    S = {}
    K, Dd, k, d = [], [], 50.0, 50.0
    for i in range(n):
        lo, hi = min(L[max(0, i - 8):i + 1]), max(Hh[max(0, i - 8):i + 1])
        rsv = (C[i] - lo) / (hi - lo) * 100 if hi > lo else 50
        k = k * 2 / 3 + rsv / 3; d = d * 2 / 3 + k / 3
        K.append(k); Dd.append(d)
    S["kd"] = [None if i < 20 else (1 if K[i] > Dd[i] else -1) for i in range(n)]
    S["kd_x"] = [None if i < 20 else (1 if K[i] > 80 else -1 if K[i] < 20 else 0) for i in range(n)]
    dif = [a - b for a, b in zip(_ema(C, 12), _ema(C, 26))]
    hist = [a - b for a, b in zip(dif, _ema(dif, 9))]
    S["macd_h"] = [None if i < 35 else _sgn(hist[i]) for i in range(n)]
    S["macd_dif"] = [None if i < 35 else _sgn(dif[i]) for i in range(n)]
    g, l_, rsi = 0.0, 0.0, [None] * n
    for i in range(1, n):
        ch = C[i] - C[i - 1]
        if i <= 14:
            g += max(ch, 0) / 14; l_ += max(-ch, 0) / 14
        else:
            g = (g * 13 + max(ch, 0)) / 14; l_ = (l_ * 13 + max(-ch, 0)) / 14
        if i >= 14:
            rsi[i] = 100 - 100 / (1 + g / l_) if l_ else 100
    S["rsi"] = [None if v is None else (1 if v > 60 else -1 if v < 40 else 0) for v in rsi]
    m5, m20, m60, m87, m284 = _ma(C, 5), _ma(C, 20), _ma(C, 60), _ma(C, 87), _ma(C, 284)
    S["ma5_20"] = [None if m20[i] is None else _sgn(m5[i] - m20[i]) for i in range(n)]
    S["ma60"] = [None if m60[i] is None else _sgn(C[i] - m60[i]) for i in range(n)]
    S["ma87_284"] = [None if m284[i] is None else _sgn(m87[i] - m284[i]) for i in range(n)]
    cost = [sum(C[j] * V[j] for j in range(i - 19, i + 1)) / max(1, sum(V[i - 19:i + 1])) if i >= 19 else None for i in range(n)]
    S["cost20"] = [None if cost[i] is None else _sgn(C[i] - cost[i]) for i in range(n)]
    bb = []
    for i in range(n):
        if i < 19:
            bb.append(None); continue
        w = C[i - 19:i + 1]; m = sum(w) / 20; sd = (sum((x - m) ** 2 for x in w) / 20) ** .5
        bb.append(1 if C[i] > m + 2 * sd else -1 if C[i] < m - 2 * sd else 0)
    S["boll"] = bb
    S["volpx"] = [None if i < 20 else (0 if V[i] < 1.5 * sum(V[i - 20:i]) / 20 else (1 if C[i] > O[i] else -1 if C[i] < O[i] else 0)) for i in range(n)]
    snr = [None] * n
    for i in range(14, n):
        body = [C[j] - O[j] for j in range(i - 13, i + 1)]; den = sum(abs(x) for x in body)
        if den and abs(sum(body)) / den >= .55:
            snr[i] = _sgn(C[i] - C[i - 14])
        else:
            snr[i] = 0
    S["snr"] = snr
    S["brk20"] = [None if i < 20 else (1 if C[i] > max(Hh[i - 20:i]) else -1 if C[i] < min(L[i - 20:i]) else 0) for i in range(n)]
    return S


def chip_states(D, cache):
    n = len(D)
    S = {}
    rat, net = foreign(cache)
    p = pctl([rat.get(d) for d in D])
    S["f_ratio"] = [None if v is None else (1 if v > .9 else -1 if v < .1 else 0) for v in p]
    fn = [net.get(d) for d in D]
    dfn = [fn[i] - fn[i - 5] if i >= 5 and None not in (fn[i], fn[i - 5]) else None for i in range(n)]
    p = pctl(dfn)
    S["f_fut5x"] = [None if v is None else (1 if v > .9 else -1 if v < .1 else 0) for v in p]
    S["f_fut5"] = [_sgn(v) for v in dfn]
    inst = inst_fut_net(cache)
    tn = [inst.get(d) for d in D]
    S["i_fut5"] = [_sgn(tn[i] - tn[i - 5]) if i >= 5 and None not in (tn[i], tn[i - 5]) else None for i in range(n)]
    fo, io_ = opt_bias(cache)
    fov = [fo.get(d) for d in D]
    S["f_opt"] = [_sgn(v) for v in fov]
    S["f_opt5"] = [_sgn(fov[i] - fov[i - 5]) if i >= 5 and None not in (fov[i], fov[i - 5]) else None for i in range(n)]
    S["i_opt"] = [_sgn(io_.get(d)) for d in D]
    rt = retail(cache)
    p = pctl([rt.get(d) for d in D])
    S["retail_x"] = [None if v is None else (1 if v < .1 else -1 if v > .9 else 0) for v in p]   # 反向
    S["retail"] = [None if v is None else (1 if v < .5 else -1) for v in p]
    pc = pcr_oi(cache)
    p = pctl([pc.get(d) for d in D], mn=60)
    S["pcr"] = [None if v is None else (1 if v > .8 else -1 if v < .2 else 0) for v in p]
    fs = foreign_spot(cache)
    fsv = [fs.get(d) for d in D]
    S["f_spot5"] = [_sgn(sum(fsv[i - 4:i + 1])) if i >= 4 and None not in fsv[i - 4:i + 1] else None for i in range(n)]
    return S


def inst_fut_net(cache):
    out = collections.defaultdict(float)
    for f in glob.glob(f"{cache}/inst_TXF_*.csv"):
        Hd, R = _csv(f)
        if "多空未平倉口數淨額" not in Hd:
            continue
        for r in R:
            if len(r) >= len(Hd) - 2 and "臺股期貨" in r[Hd["商品名稱"]] and r[Hd["身份別"]].strip() in ("外資及陸資", "外資", "投信", "自營商"):
                out[r[0].strip().replace("/", "-")] += _num(r[Hd["多空未平倉口數淨額"]])
    return out


def opt_bias(cache):
    """選擇權偏向＝CALL 未平倉金額淨額 − PUT 未平倉金額淨額（買 Call／賣 Put＝偏多），外資與三大法人合計。"""
    fo, io_ = collections.defaultdict(float), collections.defaultdict(float)
    for f in glob.glob(f"{cache}/TXO_*.csv"):
        Hd, R = _csv(f)
        k = "未平倉契約金額買賣淨額(千元)"
        if k not in Hd or "買賣權別" not in Hd:
            continue
        for r in R:
            if len(r) < len(Hd) - 2:
                continue
            who, cp = r[Hd["身份別"]].strip(), r[Hd["買賣權別"]].strip().upper()
            if who not in ("外資及陸資", "外資", "投信", "自營商"):
                continue
            v = _num(r[Hd[k]]) * (1 if cp == "CALL" else -1)
            d = r[0].strip().replace("/", "-")
            io_[d] += v
            if who in ("外資及陸資", "外資"):
                fo[d] += v
    return fo, io_


def pcr_oi(cache):
    out = {}
    for f in glob.glob(f"{cache}/pcr_*.csv"):
        Hd, R = _csv(f)
        k = "買賣權未平倉量比率%"
        if k not in Hd:
            continue
        for r in R:
            if len(r) > Hd[k] and r[Hd[k]].strip():
                out[r[0].strip().replace("/", "-")] = _num(r[Hd[k]])
    return out


def foreign_spot(cache):
    try:
        j = json.load(open(f"{cache}/foreign_spot.json", encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return {d: v.get("Foreign_Investor", 0) + v.get("Foreign_Dealer_Self", 0) for d, v in j.items() if isinstance(v, dict)}


def wall_states(D, C, cache):
    try:
        W = json.load(open(f"{cache}/oi_walls.json", encoding="utf-8"))
    except (OSError, ValueError):
        return [None] * len(D)
    out = [None] * len(D)
    for i in range(1, len(D)):
        w = W.get(D[i - 1])
        if not w or len(w) < 5:
            continue
        cw, pw = w[1], w[3]
        out[i] = 1 if C[i] > cw >= C[i - 1] else -1 if C[i] < pw <= C[i - 1] else 0
    return out


IND = [  # key, 名稱, 類別
    ("kd", "KD 黃金交叉狀態（K>D／K<D）", "價格"), ("kd_x", "KD 極端（K>80／K<20）", "價格"),
    ("macd_h", "MACD 柱 >0／<0", "價格"), ("macd_dif", "MACD 線 DIF >0／<0", "價格"),
    ("rsi", "RSI14 >60／<40", "價格"), ("ma5_20", "5 日線在 20 日線上／下", "價格"),
    ("ma60", "收盤在 60 日線上／下", "價格"), ("ma87_284", "87/284 均線多頭／空頭排列", "價格"),
    ("cost20", "20 成本線（20 日量加權均價）上／下", "價格"), ("boll", "收盤突破布林上軌／跌破下軌", "價格"),
    ("volpx", "量比≥1.5 紅K／黑K", "價格"), ("snr", "SNR14≥0.55 乾淨推進（照14日方向）", "價格"),
    ("brk20", "收盤突破前 20 日高／跌破前 20 日低", "價格"), ("wall", "突破壓力牆／跌破支撐牆（最近到期未平倉）", "選擇權"),
    ("f_ratio", "外資台指期多空比 近一年最高／最低 10%", "期貨籌碼"), ("f_fut5x", "外資台指期淨單 5 日大增／大減（近一年 10%）", "期貨籌碼"),
    ("f_fut5", "外資台指期淨單 5 日增加／減少", "期貨籌碼"), ("i_fut5", "三大法人台指期淨單 5 日增加／減少", "期貨籌碼"),
    ("f_opt", "外資選擇權多空偏向（Call−Put 未平倉金額）", "選擇權"), ("f_opt5", "外資選擇權偏向 5 日變多／變空", "選擇權"),
    ("i_opt", "三大法人選擇權多空偏向", "選擇權"), ("pcr", "P/C ratio（未平倉）近一年高 20%／低 20%", "選擇權"),
    ("retail_x", "小台散戶多空比 極度偏空／偏多（反向，近一年 10%）", "散戶"), ("retail", "小台散戶多空比 低於／高於近一年中位（反向）", "散戶"),
    ("f_spot5", "外資現貨 5 日買超／賣超", "現貨"),
    ("combo_px", "組合：價格動能 4 項同向（KD、MACD 柱、RSI>50/<50、5/20 日線）", "組合"),
    ("combo_chip", "組合：籌碼 ≥4 項同向（外資期貨5日、三大法人期貨5日、外資選擇權、三大法人選擇權、外資現貨、散戶反向）", "組合"),
    ("combo_all", "組合：價格 4 項＋籌碼 ≥4 項全部同向", "組合"),
]
NOT_TESTED = [
    ("主動買賣淨量 CALL／PUT 兩線交叉", "沒有歷史（2026-12-23 起前測存檔）"),
    ("SC／SP 賣方牆、尾盤異常、紫線 OP 籌碼突破", "盤中群益快照，沒有歷史"),
    ("GEX 牆", "要逐履約價 Gamma 歷史，另測過當壓力支撐沒有好過隨機（⑦準確度 ✗）"),
    ("微台散戶多空比", "repo cache 沒有微台三大法人；一次性分析 ✗（見下方）"),
    ("融資、VIX", "歷史太短或只有月資料"),
]


def all_states(D, O, Hh, L, C, V, cache):
    S = price_states(O, Hh, L, C, V)
    S.update(chip_states(D, cache))
    S["wall"] = wall_states(D, C, cache)
    n = len(D)
    # 價格動能 4 項：RSI 用 >50/<50 方向
    rsi50 = [None] * n
    g, l_ = 0.0, 0.0
    for i in range(1, n):
        ch = C[i] - C[i - 1]
        if i <= 14:
            g += max(ch, 0) / 14; l_ += max(-ch, 0) / 14
        else:
            g = (g * 13 + max(ch, 0)) / 14; l_ = (l_ * 13 + max(-ch, 0)) / 14
        if i >= 14:
            rsi50[i] = _sgn((100 - 100 / (1 + g / l_) if l_ else 100) - 50)
    px = [S["kd"], S["macd_h"], rsi50, S["ma5_20"]]
    ch = [S["f_fut5"], S["i_fut5"], S["f_opt"], S["i_opt"], S["f_spot5"], S["retail"]]

    def agree(cols, need, i):
        v = [c[i] for c in cols if c[i] is not None]
        if len(v) < need:
            return None
        return 1 if sum(x == 1 for x in v) >= need else -1 if sum(x == -1 for x in v) >= need else 0
    S["combo_px"] = [agree(px, 4, i) for i in range(n)]
    S["combo_chip"] = [agree(ch, 4, i) for i in range(n)]
    S["combo_all"] = [None if None in (S["combo_px"][i], S["combo_chip"][i]) else
                      (S["combo_px"][i] if S["combo_px"][i] == S["combo_chip"][i] else 0) for i in range(n)]
    return S


def bh(ps, q=.10):
    """Benjamini–Hochberg：回傳每個 p 是否通過。"""
    idx = sorted(range(len(ps)), key=lambda i: ps[i])
    m, ok, cut = len(ps), [False] * len(ps), -1
    for r, i in enumerate(idx, 1):
        if ps[i] <= q * r / m:
            cut = r
    for r, i in enumerate(idx, 1):
        ok[i] = r <= cut
    return ok


def live():
    K = json.load(open(f"{ROOT}/docs/data/kline_d.json", encoding="utf-8"))
    D, O, Hh, L, C = K["d"], K["o"], K["h"], K["l"], K["c"]
    V = K.get("v") or [1] * len(D)
    V = [v or 0 for v in V]
    S = all_states(D, O, Hh, L, C, V, f"{ROOT}/cache")
    i0 = len(D) - 1
    ma = sum(C[i0 - 19:i0 + 1]) / 20
    trend = 1 if C[i0] > ma else -1
    rows = []
    for key, name, cat in IND:
        st = S[key]
        for side in (1, -1):
            sig = [None if v is None else v == side for v in st]
            r = evaluate(D, Hh, L, C, sig, side)
            first = next((D[i] for i, v in enumerate(st) if v is not None), None)
            r.update({"id": f"{key}{'+' if side > 0 else '-'}", "key": key, "name": name, "cat": cat, "side": side, "from": first,
                      "now": st[i0], "on": st[i0] == side and trend == side})
            rows.append(r)
    tested = [r for r in rows if r["p_match"] is not None]
    for r, ok in zip(tested, bh([r["p_match"] for r in tested])):
        r["bh"] = ok
    for r in rows:
        if r["p_match"] is None:
            r["grade"] = "wait"
        elif r["p_match"] < .05 and r["ep"] >= 20 and r.get("agree", 0) >= 2 and r.get("bh"):
            r["grade"] = "good"
        elif r["p_match"] < .10 and r["p_shift"] < .25:
            r["grade"] = "watch"
        else:
            r["grade"] = "bad"
        r["eff"] = None if r["new_m"] is None else round(r["new"] - r["new_m"], 1)
    rows.sort(key=lambda r: (r["eff"] is None, -(r["eff"] or 0)))
    out = {"updated": D[i0], "close": C[i0], "ma20": round(ma, 1), "trend": trend, "h": H, "sigs": rows,
           "not_tested": [{"name": a, "why": b} for a, b in NOT_TESTED]}
    json.dump(out, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    for k, r in enumerate(rows, 1):
        print(f"{k:2d} {'漲' if r['side'] > 0 else '跌'} {r['name'][:30]:<30} {r['n']:4d}天/{r['ep']:3d}段 新高低 {r['new']}% 沒訊號 {r['new_o']}% "
              f"同距離 {r['new_m']}% 效果 {r['eff']} p配={r['p_match']} p移={r['p_shift']} BH={r.get('bh')} 年={r.get('agree')} {r['from']} → {r['grade']}{' ●亮' if r['on'] else ''}")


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
