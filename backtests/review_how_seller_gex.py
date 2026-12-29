#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Claude 複核：How 賣方損平＋GEX（Muse 2026-12-27，how_seller_gex.py）。

只 import 原模組函式，不寫 docs/data/how_seller_gex.json、不動燈號。
1. 抓期交所 optDataDown 2026-12-24 全部履約價（202612F4，12/28 到期），
   用原模組 pain()/gex() 分別算「截斷 61 檔（同 chain.json）」與「全部履約價」，
   對作者數字（損平 36,008／38,504、淨 GEX +48.9 億、壓力 39,000、支撐 37,900）。
2. GEX 的到期時間 T 敏感度：原模組用「執行當下」算 T，live() 首次凍結；
   分別用 12/24 13:45（收盤）、12/24 20:00、12/27 14:43（作者發文）三個時點並列
   （IV 由同一價格反推，σ√T 不變，理論上 T 不影響，實測確認）。
   另列淨 GEX 算法敏感度：標的價 38,150/38,306/38,450 × IV 價外共用/買賣權各自 ×
   結算價/最後成交價，看作者 48.9 億落在哪個口徑範圍。
3. 12/28 結算定義敏感度：守＝日低≥價位（Muse 現行）vs 收盤≥價位 vs
   日低≥價位−0.3% 容忍；開低走高另列「收盤>前收」嚴格版。
用法：python backtests/review_how_seller_gex.py [run|selftest]
結果寫 reviews/data/review_how_seller_gex.json。
"""
import datetime as dt
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import how_seller_gex as hg  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "reviews" / "data" / "review_how_seller_gex.json"
TW = dt.timezone(dt.timedelta(hours=8))
F = 38306
LEVELS = {"37900": 37900, "37500": 37500, "38314": 38314}


def settle_variants(o, h, l, c, prev_c, tol=0.003):
    r = {
        "開低走高_現行(開<前收且收>開)": o < prev_c and c > o,
        "開低走高_嚴格(開<前收且收>前收)": o < prev_c and c > prev_c,
        "日K收紅": c > o,
        "站回38314_收盤": c > 38314,
    }
    for name, lv in (("37900", 37900), ("37500", 37500)):
        r[f"守{name}_現行日低"] = l >= lv
        r[f"守{name}_收盤"] = c >= lv
        r[f"守{name}_日低容忍0.3%"] = l >= lv * (1 - tol)
    return r


def net_gex_variant(rows, S, T, ivmode="otm", px="settle"):
    """淨 GEX（億）算法敏感度：ivmode=otm 同原模組（價外那側反推 IV 兩邊共用）；
    each＝買權、賣權各用自己的價格反推 IV。px=settle 結算價／last 最後成交價。"""
    import math
    N = lambda x: .5 * (1 + math.erf(x / math.sqrt(2)))  # noqa: E731
    st = math.sqrt(T)

    def bs(K, v, cp):
        q = v * st
        a = (math.log(S / K) + v * v * T / 2) / q
        return S * N(a) - K * N(a - q) if cp == "c" else K * N(q - a) - S * N(-a)

    def iv(K, p, cp):
        if not p or p <= max(0, S - K if cp == "c" else K - S) + .05:
            return None
        lo, hi = .01, 3.0
        for _ in range(50):
            m = (lo + hi) / 2
            lo, hi = (lo, m) if bs(K, m, cp) > p else (m, hi)
        return (lo + hi) / 2

    def P(r, s):
        o = r.get(s) or {}
        return (o.get("settle") if px == "settle" else o.get("last")) or o.get("settle") or 0
    ivs = {}
    for r in rows:
        k = r["k"]
        if ivmode == "otm":
            cp = "c" if k >= S else "p"
            v = iv(k, P(r, cp), cp)
            ivs[k] = (v, v)
        else:
            ivs[k] = (iv(k, P(r, "c"), "c"), iv(k, P(r, "p"), "p"))
    okc = [k for k in ivs if ivs[k][0]]
    okp = [k for k in ivs if ivs[k][1]]
    tot = 0.0
    for r in rows:
        k = r["k"]
        vc = ivs[k][0] or ivs[min(okc, key=lambda z: abs(z - k))][0]
        vp = ivs[k][1] or ivs[min(okp, key=lambda z: abs(z - k))][1]

        def g(v):
            a = (math.log(S / k) + v * v * T / 2) / (v * st)
            return math.exp(-a * a / 2) / math.sqrt(2 * math.pi) / (S * v * st)
        tot += (hg._oi(r, "c") * g(vc) - hg._oi(r, "p") * g(vp)) * 50 * S * S * .01
    return round(tot / 1e8, 1)


def run():
    import build_market as bm
    ch = bm.chain("2026-12-24", {"name": "台指期", "price": F}, max_rows=9999)
    rows = ch["rows"]
    trunc = sorted(sorted(rows, key=lambda r: abs(r["k"] - F))[:61], key=lambda r: r["k"])
    out = {"contract": ch["code"], "expiry": ch["expiry_date"],
           "full_range": [min(r["k"] for r in rows), max(r["k"] for r in rows)], "full_n": len(rows),
           "trunc_range": [min(r["k"] for r in trunc), max(r["k"] for r in trunc)],
           "author": hg.CLAIM["author_numbers"]}
    # 與 repo 凍結的 12/24 快照比對截斷版
    try:
        cur = json.loads((ROOT / "docs/data/how_seller_gex.json").read_text(encoding="utf-8"))
        out["repo_author_check"] = cur.get("author_check")
    except Exception:  # noqa: BLE001
        pass
    out["pain"] = {"trunc": hg.pain(trunc), "full": hg.pain(rows)}
    times = {"1224_1345": dt.datetime(2026, 12, 24, 13, 45, tzinfo=TW),
             "1224_2000": dt.datetime(2026, 12, 24, 20, 0, tzinfo=TW),
             "1227_1443": dt.datetime(2026, 12, 27, 14, 43, tzinfo=TW)}
    out["gex"] = {}
    for tn, now in times.items():
        for nm, rr in (("trunc", trunc), ("full", rows)):
            out["gex"][f"{nm}_{tn}"] = hg.gex(rr, F, ch["expiry_date"], now)
    T0 = (dt.datetime(2026, 12, 28, 13, 30, tzinfo=TW) - times["1224_1345"]).total_seconds() / 86400 / 365
    out["net_gex_method_variants_full"] = {
        f"S{S}_{m}_{p}": net_gex_variant(rows, S, T0, m, p)
        for S in (38306, 38150, 38450) for m in ("otm", "each") for p in ("settle", "last")}
    # OI 在截斷範圍外的占比（解釋損平差異）
    oi = lambda rr: sum(hg._oi(r, s) for r in rr for s in "cp")  # noqa: E731
    out["oi_outside_trunc_pct"] = round(100 * (1 - oi(trunc) / oi(rows)), 2)
    kl = json.loads((ROOT / "docs/data/kline_d.json").read_text(encoding="utf-8"))
    i = kl["d"].index("2026-12-28")
    o, h, l, c = (kl[k][i] for k in "ohlc")
    out["kline_1228"] = {"o": o, "h": h, "l": l, "c": c, "prev_c": kl["c"][i - 1]}
    out["settle_variants"] = settle_variants(o, h, l, c, kl["c"][i - 1])
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps(out, ensure_ascii=False, indent=1))
    return out


def selftest():
    hg.selftest()
    r = settle_variants(37966, 38500, 37309, 37980, 38306)
    assert r["開低走高_現行(開<前收且收>開)"] and not r["開低走高_嚴格(開<前收且收>前收)"]
    assert not r["守37900_現行日低"] and r["守37900_收盤"] and not r["守37500_日低容忍0.3%"]
    print("review_how_seller_gex selftest ok")


if __name__ == "__main__":
    (selftest if sys.argv[1:] == ["selftest"] else run)()
