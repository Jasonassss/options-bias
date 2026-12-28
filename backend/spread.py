# -*- coding: utf-8 -*-
"""大小微台價差 + 跌停價以下 Put 檢查（只讀行情，不下單）。

群益商品代碼（查證：capfutures/iT邦範例 TX00、MTX00；
2.13.59 實測套件文件 TM0000 微台近月）：訂閱前由 adapter
逐一 GetStockByNoLONG 驗證，失效代碼列 invalid_codes。
"""

FUTURES = [("tx", "大台 TX", "TX00"), ("mtx", "小台 MTX", "MTX00"),
           ("tmf", "微台 TM", "TM0000")]


def spread_snapshot(store, codes, warn=30, strong=50):
    """codes: {tx,mtx,tmf} 代碼。回三合約價與兩兩價差、警示等級。"""
    items = {}
    for key, label, default in FUTURES:
        code = codes.get(key) or default
        q = store.get(code) or {}
        items[key] = {"label": label, "code": code, "price": q.get("price"),
                      "bid": q.get("bid"), "ask": q.get("ask"),
                      "vol": q.get("vol"), "ref": q.get("ref")}
    pairs = []
    for a, b in (("mtx", "tx"), ("tmf", "tx"), ("tmf", "mtx")):
        pa, pb = items[a]["price"], items[b]["price"]
        diff = round(pa - pb, 1) if pa is not None and pb is not None else None
        level = None
        if diff is not None:
            level = "strong" if abs(diff) >= strong else "warn" if abs(diff) >= warn else "normal"
        pairs.append({"pair": f"{a}-{b}", "label": f"{items[a]['label']}－{items[b]['label']}",
                      "diff": diff, "level": level})
    return {"futures": items, "pairs": pairs, "warn": warn, "strong": strong,
            "available": any(v["price"] is not None for v in items.values())}


def limit_down_puts(chain, prev_close=None):
    """跌停價=昨收×0.9；掃履約價<跌停價的 Put 報價。

    prev_close 優先用即時報價 ref，否則 chain underlying ref/prev_close。
    """
    u = chain.get("underlying") or {}
    ref = prev_close or u.get("ref") or u.get("prev_close")
    if not ref:
        # underlying.price - change 推昨收
        if u.get("price") is not None and u.get("change") is not None:
            ref = u["price"] - u["change"]
    if not ref:
        return {"available": False, "reason": "無昨收資料，無法算跌停價", "puts": []}
    limit = round(ref * 0.9, 1)
    puts = []
    for r in chain.get("rows", []):
        if r["k"] < limit:
            p = r.get("p") or {}
            puts.append({"k": r["k"], "px": p.get("px"), "bid": p.get("bid"),
                         "ask": p.get("ask"), "vol": p.get("vol"), "oi": p.get("oi")})
    puts.sort(key=lambda x: -x["k"])
    return {"available": True, "prev_close": ref, "limit_down": limit,
            "expiry_date": chain.get("expiry_date"), "puts": puts,
            "note": "口徑：後端跌停價=昨收×0.9（無緩衝）；本站盤後送分題floor另含0.5%緩衝（×0.995）且依剩餘交易日複利，兩數字不同屬正常不可直接比。僅到期日/次一交易日結算合約此檢查才有意義；賣出 Put 需保證金並受期交所規則約束，非下單建議，只讀不下單。"}
