#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""How 賣方損平＋GEX 牆核對與 12/28 主張結算（2026-12-27，觀察層、不進燈號）。

背景：How@howrrr.07 2026-12-27 14:43（台北）主張夜盤 38,746 被加權 38,500
損平壓住修正 37,988，下方 GEX 支撐 37,900、未平倉大量 37,500，主觀撐住
開低走高、日K收紅，SuperTrend 分界 38,314 期貨保守站回做多。圖為 12/24
收盤、12/28 到期合約：賣方最大獲利 37,350、損平 36,008／38,504、大台收
38,306、GEX 正 48.9 億、壓力 39,000、支撐 37,900；圖自註 3 年回測擋住率
只比隨機略高、不顯著。

既有功能核對（不重複建卡）：最大痛點曲線已在③莊家頁（Calc.maxPain）、
Gamma 已在③Gamma 監測（Calc.gammaTable）、未平倉牆＋OI 增倉簇已在③T字
報價頁未平倉牆卡（oiwall.js）。本模組只補三件既有卡沒有的：①賣方損益
平衡上下點 ②GEX 牆兩種口徑並列（本站牆口徑 vs 淨 Gamma 最大價位口徑）
③作者 12/28 五項主張登錄結算。顯示併入未平倉牆卡下方觀察區塊。

算法（同 backtests/max_pain.py 與 backend/wall_push.py gex）：
- 賣方損益(S)＝Σ OI×結算價（權利金市值估算，非實際成交價）
  −Σ CallOI×max(S−K,0)＋PutOI×max(K−S,0)；最大痛點＝損益最大點，
  損平＝損益≥0 的上下界（1 點格）。
- GEX：價外那側權利金反推 IV（Black-76，忽略利率），Gamma×OI×50×F²×1%。
  買權正、賣權負（常見假設，實際持倉方向未公開）。牆口徑＝現價上方買權
  Gamma 最大／下方賣權 Gamma 最大（同 wall_push）；淨口徑＝各履約價
  淨 Gamma（買−賣）最大處，作者 37,900 屬此口徑，兩口徑並列不混。
- 資料源：repo docs/data/chain.json（期交所盤後逐履約價 OI／結算價，
  履約價範圍約昨收±1,500 點截斷，範圍外履約價不計，損平與淨 GEX 會與
  全履約價口徑有差，明標不編造）。

結算（凍結定義，台指期日K docs/data/kline_d.json，2026-12-28 日盤）：
1. 開低走高：開盤 < 前一交易日收盤 38,306 且收盤 > 開盤。
2. 日K收紅：收盤 > 開盤。
3. 站回 38,314：收盤 > 38,314（SuperTrend 參數作者未公開，只結算價位）。
4. 守 37,900：日低 ≥ 37,900（盤中跌破再拉回不算守，收盤另記錄供對照）。
5. 守 37,500：日低 ≥ 37,500（同上）。
主張登錄不覆寫：live() 保留既有 claim 登錄欄位，只在 12/28 日K 出現後
填結算；已結算不重算覆寫。每日讀數快照同日同合約不覆寫。

回測結論（既有，不因本次主張改變）：最大痛點吸引力 2019–2026 共 480
合約往痛點走 41–48%、不成立（backtests/max_pain.py）；GEX 牆擋住率與
隨機／同距離普通價位差不顯著（backtests/gex_random.py），作者圖自註
亦同。不可單靠做多做空、不進燈號。

用法：python backtests/how_seller_gex.py [live|selftest]
"""
import datetime as dt
import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "docs/data/how_seller_gex.json"
CHAIN = ROOT / "docs/data/chain.json"
KLINE = ROOT / "docs/data/kline_d.json"

# 作者主張登錄（凍結，2026-12-27 登錄；數字來自貼文與圖，見 docstring）
CLAIM = {
    "id": "how-20261227-1228",
    "author": "How@howrrr.07",
    "posted": "2026-12-27T14:43:00+08:00",
    "url": "https://www.threads.com/@howrrr.07/post/DhcT6i3kh-7",
    "target_date": "2026-12-28",
    "contract": "202612F4（12/28 到期；作者圖稱 W4）",
    "author_numbers": {
        "max_pain": 37350, "breakeven_lo": 36008, "breakeven_hi": 38504,
        "gex_net_yi": 48.9, "gex_up": 39000, "gex_dn": 37900,
        "oi_mass": 37500, "supertrend": 38314,
        "night_high": 38746, "night_pullback": 37988, "fut_close_1224": 38306,
    },
    "items": [
        {"key": "open_low_close_high", "label": "開低走高",
         "def": "12/28 台指期日盤開盤<38,306（前收）且收盤>開盤"},
        {"key": "red_k", "label": "日K收紅", "def": "12/28 收盤>開盤"},
        {"key": "above_38314", "label": "站回38,314",
         "def": "12/28 收盤>38,314（SuperTrend參數未公開，只結算價位）"},
        {"key": "hold_37900", "label": "守37,900",
         "def": "12/28 日低≥37,900（跌破拉回不算守，收盤另記）"},
        {"key": "hold_37500", "label": "守37,500",
         "def": "12/28 日低≥37,500（跌破拉回不算守，收盤另記）"},
    ],
    "status": "待結算",
    "settlement": None,
}


def _oi(r, s):
    return (r.get(s) or {}).get("oi") or 0


def _px(r, s):
    o = r.get(s) or {}
    return o.get("settle") or o.get("px") or 0


def pain(rows):
    """賣方損益：回傳最大痛點、損平上下界、權利金總額（點×口）。"""
    if not rows:
        return None
    prem = sum(_oi(r, s) * _px(r, s) for r in rows for s in "cp")
    ks = [r["k"] for r in rows]

    def pnl(S):
        return prem - sum(_oi(r, "c") * max(S - r["k"], 0)
                          + _oi(r, "p") * max(r["k"] - S, 0) for r in rows)

    lo_g, hi_g = min(ks) - 3000, max(ks) + 3000
    best_s, best_v, pos = None, None, []
    for S in range(lo_g, hi_g + 1):
        v = pnl(S)
        if best_v is None or v > best_v:
            best_s, best_v = S, v
        if v >= 0:
            pos.append(S)
    return {"max_pain": best_s,
            "breakeven_lo": pos[0] if pos else None,
            "breakeven_hi": pos[-1] if pos else None,
            "premium_pts": round(prem)}


def gex(rows, F, expiry, now):
    """GEX 兩口徑＋淨總額（元）。算法同 backend/wall_push.py gex。"""
    if not rows or not F or not expiry:
        return None
    end = dt.datetime.fromisoformat(expiry + "T13:30:00+08:00")
    T = max(.5 / 365, (end - now).total_seconds() / 86400 / 365)
    st = math.sqrt(T)
    N = lambda x: .5 * (1 + math.erf(x / math.sqrt(2)))  # noqa: E731

    def bs(K, v, cp):
        q = v * st
        a = (math.log(F / K) + v * v * T / 2) / q
        return F * N(a) - K * N(a - q) if cp == "c" else K * N(q - a) - F * N(-a)

    def iv(K, p, cp):
        if not p or p <= max(0, F - K if cp == "c" else K - F) + .05:
            return None
        lo, hi = .01, 3.0
        for _ in range(45):
            m = (lo + hi) / 2
            lo, hi = (lo, m) if bs(K, m, cp) > p else (m, hi)
        return (lo + hi) / 2

    R = sorted(rows, key=lambda r: r["k"])
    I = {}
    for r in R:
        cp = "c" if r["k"] >= F else "p"
        I[r["k"]] = iv(r["k"], _px(r, cp), cp)
    ok = [k for k, v in I.items() if v]
    if not ok:
        return None
    G = []
    for r in R:
        k = r["k"]
        v = I[k] or I[min(ok, key=lambda z: abs(z - k))]
        a = (math.log(F / k) + v * v * T / 2) / (v * st)
        g = math.exp(-a * a / 2) / math.sqrt(2 * math.pi) / (F * v * st) * 50 * F * F * .01
        G.append({"k": k, "call_g": _oi(r, "c") * g, "put_g": _oi(r, "p") * g})
        G[-1]["net_g"] = G[-1]["call_g"] - G[-1]["put_g"]
    up = [x for x in G if x["k"] >= F]
    dn = [x for x in G if x["k"] <= F]
    if not up or not dn:
        return None
    return {
        # 本站牆口徑（同 wall_push／⑦回測口徑）
        "wall_up": max(up, key=lambda x: x["call_g"])["k"],
        "wall_dn": max(dn, key=lambda x: x["put_g"])["k"],
        # 淨 Gamma 最大價位口徑（作者 37,900 屬此口徑）
        "net_up": max(up, key=lambda x: x["net_g"])["k"],
        "net_dn": max(dn, key=lambda x: x["net_g"])["k"],
        "net_yi": round(sum(x["net_g"] for x in G) / 1e8, 1),
    }


def walls(rows, base):
    """未平倉牆（同 oiwall.js levels：昨收±1500、最大牆＋第一個達50%）。"""
    R = sorted((r for r in rows if abs(r["k"] - base) <= 1500),
               key=lambda r: -r["k"])
    up = [r for r in R if r["k"] >= base]
    dn = [r for r in R if r["k"] <= base]
    if not up or not dn:
        return None
    wc = max(up, key=lambda r: _oi(r, "c"))
    wp = max(dn, key=lambda r: _oi(r, "p"))
    if sum(_oi(r, s) for r in R for s in "cp") < 5000 or \
            max(_oi(wc, "c"), _oi(wp, "p")) < 500:
        return None
    fc = [r for r in up if _oi(r, "c") >= _oi(wc, "c") * .5][-1]
    fp = [r for r in dn if _oi(r, "p") >= _oi(wp, "p") * .5][0]
    return {"max_call_wall": wc["k"], "max_call_oi": _oi(wc, "c"),
            "first_call": fc["k"], "first_call_oi": _oi(fc, "c"),
            "first_put": fp["k"], "first_put_oi": _oi(fp, "p"),
            "max_put_wall": wp["k"], "max_put_oi": _oi(wp, "p")}


def reading(chain, now=None):
    rows = chain.get("rows") or []
    F = (chain.get("underlying") or {}).get("price")
    if not rows or not F or chain.get("demo"):
        return None
    now = now or dt.datetime.now(dt.timezone(dt.timedelta(hours=8)))
    ks = [r["k"] for r in rows]
    return {
        "date": chain.get("oi_date") or chain.get("data_date"),
        "code": chain.get("code"), "expiry": chain.get("expiry"),
        "expiry_date": chain.get("expiry_date"),
        "fut_close": F, "strike_range": [min(ks), max(ks)],
        "total_oi": sum(_oi(r, s) for r in rows for s in "cp"),
        "pain": pain(rows),
        "gex": gex(rows, F, chain.get("expiry_date"), now),
        "walls": walls(rows, F),
    }


def check_author(cur):
    """作者 12/24 圖數字 vs 本站同日自算（chain 12/24、F=38,306）。"""
    if not cur or cur["date"] != "2026-12-24":
        return None
    a, p, g, w = CLAIM["author_numbers"], cur["pain"], cur["gex"], cur["walls"]
    return {
        "basis": "本站 chain.json 2026-12-24 盤後（202612F4、台指期收38,306、"
                 "履約價36,800–39,800截斷）自算；權利金用結算價市值估算",
        "max_pain": {"author": a["max_pain"], "ours": p["max_pain"],
                     "diff": p["max_pain"] - a["max_pain"]},
        "breakeven_hi": {"author": a["breakeven_hi"], "ours": p["breakeven_hi"],
                         "diff": p["breakeven_hi"] - a["breakeven_hi"]},
        "breakeven_lo": {"author": a["breakeven_lo"], "ours": p["breakeven_lo"],
                         "diff": p["breakeven_lo"] - a["breakeven_lo"]},
        "gex_up": {"author": a["gex_up"], "ours_wall": g["wall_up"],
                   "ours_net": g["net_up"]},
        "gex_dn": {"author": a["gex_dn"], "ours_wall": g["wall_dn"],
                   "ours_net": g["net_dn"],
                   "note": "作者37,900=淨Gamma最大下方價位口徑；本站牆口徑"
                           "（下方賣權Gamma最大）為37,500，兩口徑不同不混"},
        "gex_net_yi": {"author": a["gex_net_yi"], "ours": g["net_yi"],
                       "diff": round(g["net_yi"] - a["gex_net_yi"], 1),
                       "note": "差異可能來自履約價範圍截斷、IV/T/標的價口徑，"
                               "本站不湊數"},
        "oi_mass": {"author": a["oi_mass"], "ours_max_put_wall": w["max_put_wall"],
                    "ours_max_put_oi": w["max_put_oi"],
                    "ours_first_put": w["first_put"]},
        "supertrend": {"author": a["supertrend"],
                       "note": "參數未公開，本站無法複算，只登錄價位結算"},
    }


def settle_claim(claim, kline):
    """12/28 日K 出現後填五項結算；已結算不覆寫。回傳是否已結算。"""
    if claim.get("settlement"):
        return True
    d = kline.get("d") or []
    if CLAIM["target_date"] not in d:
        return False
    i = d.index(CLAIM["target_date"])
    o, h, l, c = (kline[k][i] for k in "ohlc")
    prev_c = kline["c"][i - 1] if i > 0 else None
    res = {
        "open_low_close_high": bool(prev_c and o < prev_c and c > o),
        "red_k": bool(c > o),
        "above_38314": bool(c > 38314),
        "hold_37900": bool(l >= 37900),
        "hold_37500": bool(l >= 37500),
    }
    claim["settlement"] = {
        "date": CLAIM["target_date"], "prev_close": prev_c,
        "o": o, "h": h, "l": l, "c": c, "results": res,
        "hits": sum(res.values()), "of": len(res),
        "source": "docs/data/kline_d.json 台指期日K（日盤）",
    }
    claim["status"] = "已結算"
    return True


def live(root=ROOT, out=None):
    out = out or OUT
    prev = {}
    if out.exists():
        try:
            prev = json.loads(out.read_text(encoding="utf-8"))
        except Exception:
            prev = {}
    chain = json.loads((root / "docs/data/chain.json").read_text(encoding="utf-8"))
    cur = reading(chain)
    # 主張登錄不覆寫：沿用既有 claim（結算欄位除外由 settle_claim 填）
    claim = prev.get("claim") or json.loads(json.dumps(CLAIM))
    # 作者核對快照凍結：首次算出後保留，不因 chain 換日消失
    check = prev.get("author_check") or check_author(cur)
    try:
        kline = json.loads((root / "docs/data/kline_d.json").read_text(encoding="utf-8"))
        settle_claim(claim, kline)
    except Exception as ex:  # noqa: BLE001
        print(f"How主張結算讀kline失敗（保留待結算）：{ex}")
    hist = prev.get("history") or []
    if cur and not any(x.get("date") == cur["date"] and x.get("code") == cur["code"]
                       for x in hist):
        hist.append(cur)
    data = {
        "updated": cur["date"] if cur else prev.get("updated"),
        "source": "backtests/how_seller_gex.py 自算 docs/data/chain.json"
                  "（期交所盤後逐履約價OI/結算價，履約價±1500點截斷）",
        "note": "觀察層不進燈號。最大痛點吸引力與GEX牆擋住率回測皆不顯著"
                "（max_pain.py／gex_random.py，作者圖自註亦同），"
                "不可單靠做多做空。",
        "current": cur or prev.get("current"),
        "author_check": check,
        "claim": claim,
        "history": hist[-60:],
    }
    out.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    p = (cur or {}).get("pain") or {}
    print(f"how_seller_gex.json: {data['updated']} 痛點{p.get('max_pain')} "
          f"損平{p.get('breakeven_lo')}–{p.get('breakeven_hi')} "
          f"主張{claim['status']}")
    return data


def selftest():
    rows = [
        {"k": 100, "c": {"oi": 10, "settle": 5}, "p": {"oi": 10, "settle": 5}},
        {"k": 110, "c": {"oi": 10, "settle": 1}, "p": {"oi": 0, "settle": 11}},
        {"k": 90, "c": {"oi": 0, "settle": 11}, "p": {"oi": 10, "settle": 1}},
    ]
    p = pain(rows)
    assert p["max_pain"] == 100, p
    assert p["breakeven_lo"] < 100 < p["breakeven_hi"], p
    # 結算定義：開低走高＋紅K＋站回＋守住
    claim = json.loads(json.dumps(CLAIM))
    kl = {"d": ["2026-12-24", "2026-12-28"], "o": [37935, 38000],
          "h": [38471, 38500], "l": [37777, 37950], "c": [38306, 38400]}
    assert settle_claim(claim, kl)
    r = claim["settlement"]["results"]
    assert all(r.values()) and claim["settlement"]["hits"] == 5, r
    # 跌破拉回：守37,900不算、守37,500算
    claim2 = json.loads(json.dumps(CLAIM))
    kl2 = {"d": ["2026-12-24", "2026-12-28"], "o": [37935, 38400],
           "h": [38471, 38450], "l": [37777, 37800], "c": [38306, 38350]}
    settle_claim(claim2, kl2)
    r2 = claim2["settlement"]["results"]
    assert not r2["open_low_close_high"] and not r2["red_k"]
    assert r2["above_38314"] and not r2["hold_37900"] and r2["hold_37500"], r2
    # 已結算不覆寫
    settle_claim(claim2, kl)
    assert claim2["settlement"]["c"] == 38350
    # 未到日期不結算
    claim3 = json.loads(json.dumps(CLAIM))
    assert not settle_claim(claim3, {"d": ["2026-12-24"], "o": [1], "h": [1],
                                     "l": [1], "c": [1]})
    print("selftest ok")


if __name__ == "__main__":
    if sys.argv[1:] == ["selftest"]:
        selftest()
    else:
        live()
