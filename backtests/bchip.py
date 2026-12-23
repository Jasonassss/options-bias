#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""外資台指期多空比（B籌碼）風險預警：每日更新 docs/data/bchip.json（⑦準確度頁圖表＋統計）。

比率＝外資及陸資 臺股期貨 多方未平倉口數 ÷ 空方未平倉口數（期交所三大法人，cache/inst_TXF_*.csv）。
預警只看「之後 5 個交易日內最大回檔」（台指期日盤最低價 ÷ 訊號日收盤 − 1），不猜高點：
  跌≥2%、跌≥3% 機率與回檔中位數，和「全部有比率的日子」比；
  重疊處理：除了全部訊號天，也算「每段第一天」（距上一個訊號第一天 >5 個交易日才算新的一段）。
來源想法：Threads @Haruto11d「B籌碼<0.08 之後大跌」，作者的 B 定義未公開，本檔用外資台指期多空比當最接近的可驗證版本
（10/15、10/21、10/29、11/18、11/25 五天實際為 0.086、0.099、0.085、0.091、0.098）。
用法：python backtests/bchip.py live（update.yml 每日跑）／selftest
"""
import csv, glob, io, json, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = f"{ROOT}/docs/data/bchip.json"
TH = (0.08, 0.10)
FWD = 5


def ratios(cache=f"{ROOT}/cache"):
    out = {}
    for f in sorted(glob.glob(f"{cache}/inst_TXF_*.csv")):
        R = list(csv.reader(io.StringIO(open(f, encoding="utf-8").read())))
        if not R:
            continue
        H = {h.strip(): i for i, h in enumerate(R[0])}
        if not all(k in H for k in ("日期", "商品名稱", "身份別", "多方未平倉口數", "空方未平倉口數")):
            continue
        for r in R[1:]:
            if len(r) < len(H) - 2 or "臺股期貨" not in r[H["商品名稱"]] or r[H["身份別"]].strip() not in ("外資及陸資", "外資"):
                continue
            try:
                lo, sh = float(r[H["多方未平倉口數"]].replace(",", "")), float(r[H["空方未平倉口數"]].replace(",", ""))
            except ValueError:
                continue
            if sh > 0:
                out[r[H["日期"]].strip().replace("/", "-")] = round(lo / sh, 4)
    return out


def stats(D, L, C, rat, th):
    """回傳 {sig, base, first}：各自 n、跌≥2%/≥3% 機率、5日最大回檔中位/平均（%）。"""
    n = len(D)
    dd = [min(L[i + 1:i + 1 + FWD]) / C[i] - 1 if i + FWD < n else None for i in range(n)]
    have = [i for i in range(n) if D[i] in rat and dd[i] is not None]
    sig = [i for i in have if rat[D[i]] < th]
    first, last = [], -99
    for i in [i for i in range(n) if D[i] in rat and rat[D[i]] < th]:
        if i - last > FWD:
            if dd[i] is not None:
                first.append(i)
            last = i

    def s(ix):
        if not ix:
            return {"n": 0}
        v = sorted(dd[i] for i in ix)
        return {"n": len(ix), "p2": round(sum(x <= -.02 for x in v) / len(v) * 100, 1),
                "p3": round(sum(x <= -.03 for x in v) / len(v) * 100, 1),
                "med": round(v[len(v) // 2] * 100, 2), "avg": round(sum(v) / len(v) * 100, 2)}
    # 同期對照：只拿第一次出現訊號之後的日子比（2026 下半年波動本來就大，避免只是「行情變兇」）
    recent = [i for i in have if sig and i >= sig[0]]
    return {"th": th, "sig": s(sig), "first": s(first), "base": s(have), "base_recent": s(recent),
            "recent_from": D[sig[0]] if sig else None,
            "episodes": [{"d": D[i], "r": rat[D[i]], "dd": round(dd[i] * 100, 2)} for i in first]}


def live():
    K = json.load(open(f"{ROOT}/docs/data/kline_d.json", encoding="utf-8"))
    D, L, C = K["d"], K["l"], K["c"]
    rat = ratios()
    days = [d for d in D if d in rat]
    if not days:
        print("沒有外資台指期多空比資料")
        return
    st = [stats(D, L, C, rat, th) for th in TH]
    cur = rat[days[-1]]
    out = {"updated": days[-1], "fwd": FWD, "th": TH[0], "cur": cur, "warn": cur < TH[0],
           "first": days[0], "stats": st,
           "series": [{"d": d, "r": rat[d], "c": C[D.index(d)]} for d in days]}
    json.dump(out, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    s = st[0]
    print(f"{days[-1]} 外資多空比 {cur:.3f}{'（低於0.08，風險預警）' if out['warn'] else ''}｜<0.08 {s['sig']['n']}天："
          f"5日跌≥3% {s['sig'].get('p3')}% vs 平常 {s['base'].get('p3')}%")


def selftest():
    D = [f"d{i:03d}" for i in range(20)]
    C = [100.0] * 20
    L = [99.5] * 20
    L[6] = 96.0  # 訊號日 d005 之後 5 日內最低 96 → 回檔 -4%
    rat = {d: 0.3 for d in D}
    rat["d005"] = rat["d006"] = 0.05
    s = stats(D, L, C, rat, 0.08)
    assert s["sig"]["n"] == 2 and s["first"]["n"] == 1, s
    assert s["first"]["p3"] == 100.0 and s["episodes"][0]["dd"] == -4.0, s
    assert s["base"]["n"] == 15, s  # 最後 5 天沒有完整 5 日前瞻，不計
    L2 = L[:11] + [50.0] * 9  # 訊號日 5 日窗外的價格不可影響該次結果
    assert stats(D, L2, C, rat, 0.08)["episodes"][0]["dd"] == -4.0
    print("selftest ok")


if __name__ == "__main__":
    {"live": live, "selftest": selftest}.get((sys.argv[1:] or ["live"])[0], live)()
