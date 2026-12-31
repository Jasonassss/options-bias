#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""用同到期日買賣權反推標的價（F＝K＋C－P）再算隱含波動率。規則與 docs/js/greeks.js、calc.js gammaTable 相同，改一邊要改兩邊。

- 盤中只用買賣中價：單邊沒掛價、買價高於賣價、超過 5 分鐘沒更新、互相矛盾、價差太寬的都不用，也不拿最後成交價頂替。
- 標的價：兩邊價差最窄的 9 個履約價取中位數，至少要 3 個；不夠才退回台指期。
- 退回台指期時，IV 改用盤後結算價在「盤後那個時間點」反推，不拿昨天的權利金配今天的指數。
wall_push.py（Gamma 牆推播）與 server.py（VIX 頁的價平 IV 近似）共用。"""
import datetime as dt
import math

TW = dt.timezone(dt.timedelta(hours=8))
FRESH = 300                  # 掛單超過 5 分鐘沒更新就不用
YEAR = 365 * 86400
MIN_T = 1800 / YEAR          # 最後 30 分鐘在算結算平均價，時間不再往下縮


def N(x):
    return .5 * math.erfc(-x / math.sqrt(2))


def black76(F, K, T, v, cp):
    q = v * math.sqrt(T)
    a = math.log(F / K) / q + q / 2
    return F * N(a) - K * N(a - q) if cp == "c" else K * N(q - a) - F * N(-a)


def iv(px, F, K, T, cp):
    """價格超出無套利範圍回 None，不硬給數字。"""
    if not px or not F or F <= 0 or T <= 0 or not max(0, F - K if cp == "c" else K - F) < px < (F if cp == "c" else K):
        return None
    lo, hi = 1e-6, 20.
    if black76(F, K, T, hi, cp) < px:
        return None
    for _ in range(60):
        m = (lo + hi) / 2
        lo, hi = (lo, m) if black76(F, K, T, m, cp) > px else (m, hi)
    return (lo + hi) / 2


def years(expiry, at):
    return max(MIN_T, (dt.datetime.fromisoformat(expiry + "T13:30:00+08:00") - at).total_seconds() / YEAR)


def usable(q):
    return bool(q) and q[1] <= max(5, q[0] * .3)


def live_quotes(live, now):
    """live: {(履約價,'c'|'p'): {bid, ask, t}} → {(k,s): (中價, 價差)}，不能用的直接拿掉。"""
    Q = {}
    for key, o in (live or {}).items():
        b, a, t = o.get("bid"), o.get("ask"), o.get("t")
        if not b or not a or b <= 0 or a < b:
            continue
        if t:
            try:
                x = dt.datetime.fromisoformat(t)
            except ValueError:
                continue
            if (now - (x if x.tzinfo else x.replace(tzinfo=TW))).total_seconds() > FRESH:
                continue
        Q[key] = ((b + a) / 2, a - b)
    # 互相矛盾的掛單（低履約價賣權的買價高於高履約價賣權的賣價）分不出誰是舊的，兩個都不用
    for s in "cp":
        L = [(k, Q[k]) for k in sorted((k for k in Q if k[1] == s), key=lambda k: k[0], reverse=s == "c") if usable(Q[k])]
        bad = set()
        for i, (ka, a) in enumerate(L):
            for kb, b in L[i + 1:]:
                if a[0] - a[1] / 2 > b[0] + b[1] / 2:
                    bad |= {ka, kb}
        for k in bad:
            del Q[k]
    return Q


def eod_quotes(rows):
    return {(r["k"], s): (px, 0) for r in rows for s in "cp"
            for px in [(r.get(s) or {}).get("settle") or (r.get(s) or {}).get("px")] if px and px > 0}


def forward(Q):
    """同到期日買賣權反推的標的價；報價不足回 None。"""
    L = [(Q[k, "c"][1] + Q[k, "p"][1], abs(Q[k, "c"][0] - Q[k, "p"][0]), -k, k + Q[k, "c"][0] - Q[k, "p"][0])
         for k in {k for k, _ in Q} if (k, "c") in Q and (k, "p") in Q]
    L = sorted(L)[:9]
    if len(L) < 3 or L[0][0] > L[0][3] * .01:
        return None
    f = sorted(x[3] for x in L)
    m = len(f) // 2
    return f[m] if len(f) % 2 else (f[m - 1] + f[m]) / 2


def _ivs(ks, Q, F, T):
    out = {}
    for k in ks:
        c, p = (iv(Q[k, s][0], F, k, T, s) if usable(Q.get((k, s))) else None for s in "cp")
        a, b = (c, p) if k >= F else (p, c)        # 先用價外那側，沒有才用另一側
        out[k] = a or b
    return out


def smile(rows, spot, expiry, now, live=None, eod=None):
    """回 {F, T, from: 'parity'|'future', iv: {k: 波動率或 None}}。
    eod：rows 盤後結算價的資料日；不給＝rows 就是 now 當下的價格（回測用）。"""
    ks = sorted(r["k"] for r in rows)
    T = years(expiry, now)
    if live:
        Q = live_quotes(live, now)
        F = forward(Q)
        if F:
            return {"F": F, "T": T, "from": "parity", "iv": _ivs(ks, Q, F, T)}
    at = dt.datetime.fromisoformat(eod + "T13:45:00+08:00") if eod else now
    Q = eod_quotes(rows)
    F0 = forward(Q)
    T0 = years(expiry, at)
    I = _ivs(ks, Q, F0 or spot, T0)
    if F0 and abs((now - at).total_seconds()) <= FRESH:      # 就是盤後那個時間點，反推價直接能用
        return {"F": F0, "T": T0, "from": "parity", "iv": I}
    return {"F": spot, "T": T, "from": "future", "iv": I}


def fill(I):
    """沒有 IV 的用最近履約價補；左右都正常、只有自己突出的孤立尖峰改用鄰近值（同 calc.js）。"""
    ks = sorted(I)
    ok = [k for k in ks if I[k]]
    if not ok:
        return None
    V = [I[k] or I[min(ok, key=lambda z: abs(z - k))] for k in ks]
    med = lambda a: sorted(a)[len(a) // 2] if a else None  # noqa: E731
    for i, v in enumerate(V):
        a, b = med(V[max(0, i - 2):i]), med(V[i + 1:i + 3])
        if a is None or b is None or abs(a - b) > .10:
            continue
        m = (a + b) / 2
        if abs(v - m) > .15 and (v > m * 1.5 or v < m / 1.5):
            V[i] = m
    return dict(zip(ks, V))
