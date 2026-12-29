#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Claude 複核共用：組合測試（HANDOFF 規則 8，2026-12-29）。

用法（被其他 review_*.py import）：
  st = momentum_states(dates, o, h, l, c)        # 逐日動能狀態（只用當天以前資料）
  rep = combo_test(events, pool, state_of, split="2013-01-01", use="up")

標準（同 HANDOFF 規則 8，寫死、不因結果調整）：
- 單項、兩兩、三項組合；每個狀態取「成立/不成立」兩種，全部並列。
- 同位置對照：對照組＝同一規則套到所有可進場日（pool），且組合狀態相同。
  超額＝事件平均報酬 − 對照平均報酬。
- p 值：從同組合對照池重抽與事件同樣筆數 4,000 次（固定亂數種子），
  use="up"（上漲中繼/延續）算事件平均 ≥ 重抽平均的比例，
  use="down"（反轉預警/下跌）算 ≤ 的比例。對照池日資料自相關高，
  p 值偏樂觀，只能當篩選、不當證據。
- 多重檢定：Benjamini–Hochberg，q<0.10。
- 過關＝n≥20 且 BH 過 且 前段（split 前）與後段超額同方向且後段方向正確
  且 有事件的年度≥2、其中≥60% 年度超額方向正確。
"""
import itertools
import random
import statistics as stt

SEED = 20261229
DRAWS = 4000


def sma(xs, n):
    out, s = [], 0.0
    for i, x in enumerate(xs):
        s += x
        if i >= n:
            s -= xs[i - n]
        out.append(s / n if i >= n - 1 else None)
    return out


def ema(xs, n):
    out, e, a = [], None, 2 / (n + 1)
    for x in xs:
        e = x if e is None else e + a * (x - e)
        out.append(e)
    return out


def kd(h, l, c, n=9):
    K, D, k, d = [], [], 50.0, 50.0
    for i in range(len(c)):
        if i >= n - 1:
            hh, ll = max(h[i - n + 1:i + 1]), min(l[i - n + 1:i + 1])
            rsv = 100 * (c[i] - ll) / (hh - ll) if hh > ll else 50
            k = k * 2 / 3 + rsv / 3
            d = d * 2 / 3 + k / 3
            K.append(k); D.append(d)
        else:
            K.append(None); D.append(None)
    return K, D


def rsi(c, n=14):
    out, g, ls = [None], None, None
    for i in range(1, len(c)):
        ch = c[i] - c[i - 1]
        up, dn = max(ch, 0), max(-ch, 0)
        if g is None:
            g, ls = up, dn
        else:
            g = (g * (n - 1) + up) / n
            ls = (ls * (n - 1) + dn) / n
        out.append(100 - 100 / (1 + g / ls) if ls else 100.0)
    for i in range(min(n, len(out))):
        out[i] = None
    return out


def macd_hist(c, a=12, b=26, s=9):
    dif = [x - y for x, y in zip(ema(c, a), ema(c, b))]
    sig = ema(dif, s)
    return [x - y for x, y in zip(dif, sig)]


def momentum_states(dates, o, h, l, c):
    """{date: {狀態名: bool}}；只用當天收盤以前資料（當天收盤後才知道）。"""
    ma20, ma60 = sma(c, 20), sma(c, 60)
    K, D = kd(h, l, c)
    R = rsi(c)
    M = macd_hist(c)
    out = {}
    for i, d in enumerate(dates):
        if ma60[i] is None or K[i] is None or R[i] is None or i < 35:
            continue
        out[d] = {
            "站上季線": c[i] > ma60[i],
            "月季線多頭排列": ma20[i] > ma60[i],
            "KD多(K>D)": K[i] > D[i],
            "MACD柱>0": M[i] > 0,
            "RSI>50": R[i] > 50,
        }
    return out


def _bh(ps, q=0.10):
    m = len(ps)
    order = sorted(range(m), key=lambda i: ps[i])
    passed, thr_k = [False] * m, 0
    for rank, i in enumerate(order, 1):
        if ps[i] <= q * rank / m:
            thr_k = rank
    for rank, i in enumerate(order, 1):
        if rank <= thr_k:
            passed[i] = True
    return passed


def combo_test(events, pool, state_of, split, use="up", min_n=20,
               max_order=3, top=8):
    """events/pool: [{"date": 'YYYY-MM-DD', "ret": float}]；
    state_of(date) -> {name: bool} 或 None（暖身不足的日子剔除）。"""
    rng = random.Random(SEED)
    sign = 1 if use == "up" else -1
    ev = [dict(e, st=state_of(e["date"])) for e in events]
    ev = [e for e in ev if e["st"]]
    pl = [dict(p, st=state_of(p["date"])) for p in pool]
    pl = [p for p in pl if p["st"]]
    if not ev or not pl:
        return {"n_events": len(ev), "combos": 0, "passed": [], "top": []}
    names = sorted(ev[0]["st"])
    lits = [(n, v) for n in names for v in (True, False)]
    combos = []
    for k in range(1, max_order + 1):
        for cs in itertools.combinations(names, k):
            for vals in itertools.product((True, False), repeat=k):
                combos.append(tuple(zip(cs, vals)))
    rows = []
    for cmb in combos:
        f = lambda x: all(x["st"].get(n) == v for n, v in cmb)  # noqa: E731
        e = [x for x in ev if f(x)]
        p = [x for x in pl if f(x)]
        if len(e) < 2 or len(p) < 30:
            rows.append(None)
            continue
        em = stt.mean(x["ret"] for x in e)
        pm = stt.mean(x["ret"] for x in p)
        prets = [x["ret"] for x in p]
        n = len(e)
        hit = 0
        for _ in range(DRAWS):
            s = sum(rng.choice(prets) for _ in range(n)) / n
            if (s >= em) if sign > 0 else (s <= em):
                hit += 1
        pv = (hit + 1) / (DRAWS + 1)
        tr = [x["ret"] for x in e if x["date"] < split]
        va = [x["ret"] for x in e if x["date"] >= split]
        ptr = [x["ret"] for x in p if x["date"] < split]
        pva = [x["ret"] for x in p if x["date"] >= split]
        ex_tr = stt.mean(tr) - stt.mean(ptr) if tr and ptr else None
        ex_va = stt.mean(va) - stt.mean(pva) if va and pva else None
        years = {}
        for x in e:
            years.setdefault(x["date"][:4], []).append(x["ret"])
        good_years = sum(1 for y, r in years.items() if sign * (stt.mean(r) - pm) > 0)
        rows.append(dict(
            combo=" + ".join(f"{n}{'' if v else '(不成立)'}" for n, v in cmb),
            order=len(cmb), n=n, mean=round(em, 2), ctrl=round(pm, 2),
            excess=round(em - pm, 2), p=round(pv, 4),
            ex_train=None if ex_tr is None else round(ex_tr, 2),
            ex_valid=None if ex_va is None else round(ex_va, 2),
            n_train=len(tr), n_valid=len(va),
            years=len(years), good_years=good_years))
    valid = [r for r in rows if r]
    bh = _bh([r["p"] for r in valid])
    passed = []
    for r, b in zip(valid, bh):
        r["bh"] = b
        ok = (r["n"] >= min_n and b and r["ex_train"] is not None
              and r["ex_valid"] is not None
              and sign * r["ex_train"] > 0 and sign * r["ex_valid"] > 0
              and r["years"] >= 2 and r["good_years"] >= 0.6 * r["years"])
        r["pass"] = ok
        if ok:
            passed.append(r)
    ranked = sorted(valid, key=lambda r: (-sign * r["excess"]))
    return {
        "use": use, "n_events": len(ev), "n_pool": len(pl),
        "combos_tested": len(valid), "combos_n_ge_min": sum(1 for r in valid if r["n"] >= min_n),
        "bh_pass": sum(1 for r in valid if r["bh"]),
        "passed": passed,
        "top": ranked[:top],
        "top_n_ge_min": [r for r in ranked if r["n"] >= min_n][:top],
    }


def selftest():
    # 指標數值基本檢查
    c = [float(x) for x in range(1, 101)]
    assert sma(c, 3)[2] == 2.0 and sma(c, 3)[1] is None
    assert rsi(c)[-1] == 100.0
    K, D = kd(c, c, c)
    assert K[-1] > 90
    assert macd_hist(c)[-1] is not None
    # 組合測試：事件報酬明顯高於對照時 up 用途應有組合過關
    rng = random.Random(1)
    dates = [f"{2000 + i // 200}-{(i // 17) % 12 + 1:02d}-{i % 28 + 1:02d}" for i in range(4000)]
    st = {d: {"A": i % 2 == 0, "B": i % 3 == 0} for i, d in enumerate(dates)}
    pool = [{"date": d, "ret": rng.gauss(0, 1)} for d in dates]
    events = [{"date": d, "ret": rng.gauss(2, 1)} for i, d in enumerate(dates) if i % 50 == 0]
    rep = combo_test(events, pool, st.get, split="2010-01-01", use="up")
    assert rep["passed"], rep["top"][:2]
    rep2 = combo_test(events, pool, st.get, split="2010-01-01", use="down")
    assert not rep2["passed"]
    print("review_combo selftest ok")


if __name__ == "__main__":
    selftest()
