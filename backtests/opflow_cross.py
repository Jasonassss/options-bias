#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""主動買賣淨量前測（2026-12-23 起累積）：讀後端 data/opflow_days/*.json。
CALL 淨量線＝全部 Call（外盤−內盤）口數累積、PUT 淨量線＝全部 Put 同法累積。
訊號：CALL 線由下往上穿過 PUT 線＝偏多；由上往下＝偏空（本盤＝當日累積；整期＝跨日累積到結算）。
驗證：交叉後 15/30/60 分鐘台指期報酬，與「任意分鐘進場」對照；樣本 <30 次只報數字不下結論。
用法：python opflow_cross.py DATA_DIR（另含30分鐘斜率驗證）／python opflow_cross.py selftest"""
import glob, json, sys
import numpy as np


def mins(hm):
    h, m = hm.split(":")
    return int(h) * 60 + int(m)


# 資料源切換（前測要分段看，不可前後混算）：
#   2026-12-23 12:14 起 群益 API 快照（成交價對快照買賣價＋tick rule；遠端履約價由期交所補價的不計入）
#   2026-12-23 18:43 起 富邦 Neo API 逐筆（每筆成交附當下買賣價；涵蓋同一期約 290 檔）
# 之後的切換由後端寫進 opflow_days/*.json 的 sources 欄；這天的切換發生在欄位加上之前，記在這裡。
KNOWN_SOURCES = {"2026-12-23": [{"at": "2026-12-23T12:14:00+08:00", "source": "群益 API 快照"},
                                {"at": "2026-12-23T18:43:00+08:00", "source": "富邦 Neo API 逐筆"}]}


def day_sources(d):
    known = KNOWN_SOURCES.get(d.get("day"), [])
    last = known[-1]["at"] if known else ""
    return known + [s for s in d.get("sources") or [] if s.get("at", "") > last]


def source_at(srcs, hm):
    cur = "未標註"
    for s in srcs:
        if s.get("at", "")[11:16] <= hm:
            cur = s.get("source", cur)
    return cur


def run(folder):
    files = sorted(glob.glob(folder + "/*.json"))
    sig, base, daily = {15: [], 30: [], 60: []}, {15: [], 30: [], 60: []}, []
    by_src = {}
    per = {"c": 0, "p": 0}
    for f in files:
        d = json.load(open(f, encoding="utf-8"))
        srcs = day_sources(d)
        if srcs:
            print(d.get("day"), "資料源：", "；".join(f"{s['at'][11:16]} 起 {s['source']}" for s in srcs))
        M, U = d.get("minutes", {}), {mins(k): v for k, v in d.get("under", {}).items()}
        if len(U) < 30:
            continue
        ts = sorted(U)

        def px_at(t):
            c = [x for x in ts if x <= t]
            return U[c[-1]] if c else None
        cc = cp = 0
        prev = None
        for hm in sorted(M, key=mins):
            t = mins(hm)
            cc += M[hm].get("cn", 0)
            cp += M[hm].get("pn", 0)
            s = np.sign(cc - cp)
            p0 = px_at(t)
            for hz in sig:
                p1 = px_at(t + hz) if t + hz <= ts[-1] else None
                if p0 and p1:
                    base[hz].append(p1 / p0 - 1)
                    if prev is not None and s != 0 and s != prev:
                        sig[hz].append(s * (p1 / p0 - 1))
                        by_src.setdefault(source_at(srcs, hm), {15: [], 30: [], 60: []})[hz].append(s * (p1 / p0 - 1))
            if s != 0:
                prev = s
        per["c"] += cc
        per["p"] += cp
        daily.append((d["day"], cc - cp, per["c"] - per["p"], U[ts[-1]]))
    print("天數", len(daily))
    for hz in sig:
        a, b = np.array(sig[hz]), np.array(base[hz])
        if not len(a):
            print(f"{hz}分鐘：尚無交叉樣本"); continue
        tag = "（樣本不足 30，不下結論）" if len(a) < 30 else ""
        print(f"交叉後{hz}分鐘：n={len(a)} 順向率 {np.mean(a>0)*100:.1f}% 平均 {a.mean()*1e4:+.1f}bp"
              f" | 任意分鐘絕對報酬均值 {np.abs(b).mean()*1e4:.1f}bp{tag}")
    for src, dd in sorted(by_src.items()):
        a = np.array(dd[30])
        if len(a):
            print(f"  └ {src}：交叉後30分鐘 n={len(a)} 順向率 {np.mean(a>0)*100:.1f}%"
                  + ("（樣本不足 30）" if len(a) < 30 else ""))
    if len(daily) >= 2:
        nx = [(np.sign(daily[i][k]) * (daily[i + 1][3] / daily[i][3] - 1)) for i in range(len(daily) - 1) for k in (1,)]
        print(f"本盤收盤 CALL−PUT 淨量方向 → 隔日：n={len(nx)} 順向率 {np.mean(np.array(nx)>0)*100:.0f}%")




def slope(vals):
    """最近一串累積值的迴歸斜率（口/分），與前端 slope30 同口徑。"""
    n = len(vals)
    if n < 10:
        return None
    mx, my = (n - 1) / 2, sum(vals) / n
    den = sum((i - mx) ** 2 for i in range(n))
    return sum((i - mx) * (v - my) for i, v in enumerate(vals)) / den if den else None


def run_slope(folder):
    """本盤30分鐘斜率訊號：CALL降+PUT升=強空、CALL升+PUT降=強多（狀態轉換才計一次），
    驗證後 15/30/60 分鐘順向報酬 vs 任意分鐘。樣本<30 只報數字。"""
    files = sorted(glob.glob(folder + "/*.json"))
    sig, base = {15: [], 30: [], 60: []}, {15: [], 30: [], 60: []}
    for f in files:
        d = json.load(open(f, encoding="utf-8"))
        M, U = d.get("minutes", {}), {mins(k): v for k, v in d.get("under", {}).items()}
        if len(U) < 30:
            continue
        ts = sorted(U)

        def px_at(t):
            c = [x for x in ts if x <= t]
            return U[c[-1]] if c else None
        cc = cp = 0
        hist_c, hist_p, prev = [], [], None
        for hm in sorted(M, key=mins):
            t = mins(hm)
            cc += M[hm].get("cn", 0); cp += M[hm].get("pn", 0)
            hist_c.append(cc); hist_p.append(cp)
            sc, sp = slope(hist_c[-30:]), slope(hist_p[-30:])
            state = None
            if sc is not None and sp is not None:
                state = -1 if sc < 0 and sp > 0 else 1 if sc > 0 and sp < 0 else 0
            p0 = px_at(t)
            for hz in sig:
                p1 = px_at(t + hz) if t + hz <= ts[-1] else None
                if p0 and p1:
                    base[hz].append(p1 / p0 - 1)
                    if state and prev is not None and state != prev:
                        sig[hz].append(state * (p1 / p0 - 1))
            if state is not None:
                prev = state
    print("--- 本盤30分鐘斜率（強空/強多轉換）---")
    for hz in sig:
        a, b = np.array(sig[hz]), np.array(base[hz])
        if not len(a):
            print(f"{hz}分鐘：尚無斜率訊號樣本（前向累積中）"); continue
        tag = "（樣本不足 30，不下結論）" if len(a) < 30 else ""
        print(f"斜率轉換後{hz}分鐘：n={len(a)} 順向率 {np.mean(a>0)*100:.1f}% 平均 {a.mean()*1e4:+.1f}bp"
              f" | 任意分鐘絕對報酬均值 {np.abs(b).mean()*1e4:.1f}bp{tag}")


def selftest():
    # 差距翻轉：CALL累積由正翻負且低於PUT -> sign(cc-cp) 轉負
    cc = [100, 50, -200, -12000]; cp = [-500, -800, -1000, -11088]
    signs = [np.sign(a - b) for a, b in zip(cc, cp)]
    assert signs == [1, 1, 1, -1], signs
    # 斜率：線性累積斜率精確、不足10點回None
    assert abs(slope([i * 3 for i in range(30)]) - 3) < 1e-9
    assert abs(slope([100 - i * 2 for i in range(30)]) + 2) < 1e-9
    assert slope([1, 2, 3]) is None
    # 資料源分段：2026-12-23 18:43 前群益、之後富邦；之後的切換讀檔內 sources
    s = day_sources({"day": "2026-12-23", "sources": [{"at": "2026-12-23T19:00:00+08:00", "source": "富邦 Neo API 逐筆"}]})
    assert source_at(s, "13:00") == "群益 API 快照" and source_at(s, "18:43") == "富邦 Neo API 逐筆", s
    assert source_at(day_sources({"day": "2026-12-24"}), "09:00") == "未標註"
    print("selftest OK：差距翻轉 sign、30分鐘斜率口徑、資料源分段正確")


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "selftest":
        selftest()
    else:
        run(sys.argv[1])
        run_slope(sys.argv[1])
