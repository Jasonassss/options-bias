#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""push/push.py 的「日盤大震機率」怎麼來：昨晚夜盤振幅（≥近20夜平均 1.3 倍）× 淨 GEX 正負 → 今天日盤振幅 ≥ 近20日平均 1.5 倍的比例。
只用開盤前看得到的資料：前一日盤後結算價與未平倉、夜盤高低收；GEX 用夜盤收盤價、08:36 的剩餘時間（同開盤前推播）。
用法：先照 backtests/gex.py 抓歷史，再 python backtests/vol_odds.py [/tmp/txg]"""
import csv, datetime as dt, glob, json, os, sys
import numpy as np
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path[:0] = [ROOT, ROOT + "/backend", ROOT + "/backtests"]
import oi_wall as o, wall_push as w


def nights(sym="TX"):
    """{期交所標的日期: (高, 低, 收, 開)}，每天取成交量最大的月份。"""
    V = {}
    for f in sorted(glob.glob(ROOT + f"/cache/fut_{sym}_*.csv")):
        for enc in ("utf-8-sig", "cp950"):
            try:
                R = list(csv.reader(open(f, encoding=enc))); break
            except UnicodeDecodeError:
                continue
        for r in R:
            if len(r) > 17 and r[17].strip() == "盤後" and len(r[2].strip()) == 6:
                try:
                    v, x = int(r[9]), (float(r[4]), float(r[5]), float(r[6]), float(r[3]))
                except ValueError:
                    continue
                d = r[0].replace("/", "-")
                if v > V.get(d, (0,))[0]:
                    V[d] = (v, x)
    return {d: x for d, (v, x) in V.items()}


def run(folder, gex=None, sym="TX"):
    gex = gex or (lambda rows, base, F, exp, day, at: (lambda g: g and g["net"])(w.gex(rows, F, exp, at, None, day)))
    D, H, L, C = o.bars()
    X, NT, n = {}, nights(sym), len(D)
    for f in sorted(glob.glob(folder + "/*.json")):
        X.update(json.load(open(f)))
    # 夜盤那列標的是哪一天：開盤價接近當日或前一日日盤收盤，哪個近就是哪個
    same = np.median([abs(NT[D[i]][3] - C[i]) for i in range(1, n) if D[i] in NT]); prev = np.median([abs(NT[D[i]][3] - C[i - 1]) for i in range(1, n) if D[i] in NT])
    key = (lambda i: D[i]) if prev < same else (lambda i: D[i - 1])       # 第 i 天日盤之前那個夜盤
    R = [NT[key(i)][0] - NT[key(i)][1] if i and key(i) in NT else None for i in range(n)]
    out = []
    for i in range(22, n):
        x = X.get(D[i - 1])
        past = [r for r in R[max(0, i - 20):i] if r]
        if not x or not R[i] or len(past) < 15 or x["exp"] < D[i] or w.levels(x["rows"], C[i - 1]) is None:
            continue
        g = gex(x["rows"], C[i - 1], NT[key(i)][2], x["exp"], D[i - 1], dt.datetime.fromisoformat(D[i] + "T08:36:00+08:00"))
        if g is None:
            continue
        rng = np.mean([(H[j] - L[j]) / C[j - 1] for j in range(i - 20, i)])
        out.append((D[i], R[i] / np.mean(past) >= 1.3, g < 0, (H[i] - L[i]) / C[i - 1] / rng >= 1.5))
    return out


def show(A):
    for lab, a, b in (("全部", "0", "9"), ("2024前", "0", "2024"), ("2024起", "2024", "9")):
        Z = [x for x in A if a <= x[0] < b]
        c = lambda s: f"{100 * np.mean([x[3] for x in s]):.0f}%（{len(s)}天）" if s else "–"
        print(lab, "平均", c(Z), "|", "、".join(f"夜盤{'大' if bg else '平'}×GEX{'負' if ng else '正'} {c([x for x in Z if (x[1], x[2]) == (bg, ng)])}" for bg in (True, False) for ng in (True, False)))


if __name__ == "__main__":
    show(run(sys.argv[1] if len(sys.argv) > 1 else "/tmp/txg"))
