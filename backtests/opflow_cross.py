#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""主動買賣淨量前測（2026-12-23 起累積）：讀後端 data/opflow_days/*.json。
CALL 淨量線＝全部 Call（外盤−內盤）口數累積、PUT 淨量線＝全部 Put 同法累積。
訊號：CALL 線由下往上穿過 PUT 線＝偏多；由上往下＝偏空（本盤＝當日累積；整期＝跨日累積到結算）。
驗證：交叉後 15/30/60 分鐘台指期報酬，與「任意分鐘進場」對照；樣本 <30 次只報數字不下結論。
用法：python opflow_cross.py DATA_DIR"""
import glob, json, sys
import numpy as np


def mins(hm):
    h, m = hm.split(":")
    return int(h) * 60 + int(m)


def run(folder):
    files = sorted(glob.glob(folder + "/*.json"))
    sig, base, daily = {15: [], 30: [], 60: []}, {15: [], 30: [], 60: []}, []
    per = {"c": 0, "p": 0}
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
    if len(daily) >= 2:
        nx = [(np.sign(daily[i][k]) * (daily[i + 1][3] / daily[i][3] - 1)) for i in range(len(daily) - 1) for k in (1,)]
        print(f"本盤收盤 CALL−PUT 淨量方向 → 隔日：n={len(nx)} 順向率 {np.mean(np.array(nx)>0)*100:.0f}%")


if __name__ == "__main__":
    run(sys.argv[1])
