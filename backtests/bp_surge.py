#!/usr/bin/env python3
"""外資 Buy Put 突增＝高點預警？回測（結論 ✗ 不納入，見 STRATEGIES.md）。

來源：V杯杯「外資大量 BP 遙指 39,130」＋使用者問 BP 突然明顯增加是否高點預警。
原版疑似盤中主動分類（全市場快照估算、無外資身份），本站已有 BC/SC/BP/SP
四象限卡；本腳本測盤後可驗證的外資口徑（期交所三大法人選擇權買賣權分計）：
  ① ΔBP留倉＝外資 Put 買方未平倉口數日變化（近250日百分位）
  ② Put 交易淨買＝外資 Put 交易口數買賣淨額（百分位）
  ③ ΔPut淨留倉、BP 交易毛量、BP 占比、5日 ΔBP、星期調整百分位
組合：高檔（60日價格位置>=80）/量縮（量比<1）/Call交易淨<0/散戶做多百分位>=80。
價格＝docs/data/kline_d.json 台指期近月。用法: python3 backtests/bp_surge.py
"""
import datetime, glob, json, os, statistics, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
import build_market as bm

per = {}
for fn in sorted(glob.glob(os.path.join(ROOT, "cache/TXO_*.csv"))):
    rows, H = bm.rows_of(open(fn, encoding="utf-8").read())
    if not H:
        continue
    for r in rows:
        if len(r) < len(H) or ("臺指" not in r[H["商品名稱"]] and "台指" not in r[H["商品名稱"]]):
            continue
        if not r[H["身份別"]].strip().startswith("外資"):
            continue
        cp = "call" if "CALL" in r[H["買賣權別"]].upper() else "put"
        d = bm.iso(r[H["日期"]])
        x = per.setdefault(d, {"d": d})
        x[cp + "_buy_trade"] = int(bm.num(r[H["買方交易口數"]]) or 0)
        x[cp + "_trade_net"] = int(bm.num(r[H["交易口數買賣淨額"]]) or 0)
        x[cp + "_buy_oi"] = int(bm.num(r[H["買方未平倉口數"]]) or 0)
        x[cp + "_sell_oi"] = int(bm.num(r[H["賣方未平倉口數"]]) or 0)
        x[cp + "_oi_net"] = int(bm.num(r[H["未平倉口數買賣淨額"]]) or 0)

kd = json.load(open(os.path.join(ROOT, "docs/data/kline_d.json"), encoding="utf-8"))
px = {d: (h, l, c, v) for d, h, l, c, v in zip(kd["d"], kd["h"], kd["l"], kd["c"], kd["v"])}
retail = {}
try:
    retail = {d["d"]: d.get("retail_pct") for d in bm.erge(os.path.join(ROOT, "cache"), n=100000)["days"]}
except Exception:
    pass

seq = []
for d in sorted(per):
    if d in px and "put_buy_oi" in per[d] and "call_buy_oi" in per[d]:
        h, l, c, v = px[d]
        seq.append({"d": d, "h": h, "l": l, "c": c, "v": v, "retail_pct": retail.get(d),
                    "wd": datetime.date.fromisoformat(d).weekday(), **per[d]})
print(f"樣本 {seq[0]['d']}..{seq[-1]['d']} 共 {len(seq)} 日")
for i, x in enumerate(seq):
    if i:
        p = seq[i - 1]
        x["d_bp_oi"] = x["put_buy_oi"] - p["put_buy_oi"]
        x["d_put_net_oi"] = x["put_oi_net"] - p["put_oi_net"]
    if i >= 5:
        x["d5_bp_oi"] = x["put_buy_oi"] - seq[i - 5]["put_buy_oi"]
    closes = [y["c"] for y in seq[max(0, i - 59):i + 1]]
    x["pos60"] = sum(z < x["c"] for z in closes) / len(closes) * 100
    vols = [y["v"] for y in seq[max(0, i - 20):i]]
    x["vol_ratio"] = x["v"] / statistics.mean(vols) if vols else 1
    x["bp_share"] = x["put_buy_oi"] / (x["put_buy_oi"] + x["put_sell_oi"]) * 100


def add_pct(key, out, win=250):
    for i, x in enumerate(seq):
        if key not in x:
            x[out] = None
            continue
        w = [y[key] for y in seq[max(0, i - win + 1):i + 1] if key in y]
        x[out] = sum(z < x[key] for z in w) / len(w) * 100 if len(w) >= 60 else None


for k, o in [("d_bp_oi", "d_bp_pctile"), ("put_trade_net", "put_trade_pctile"),
             ("d_put_net_oi", "d_putnet_pctile"), ("put_buy_trade", "bp_trade_pctile"),
             ("bp_share", "bp_share_pctile"), ("d5_bp_oi", "d5_bp_pctile")]:
    add_pct(k, o)
for i, x in enumerate(seq):  # 星期調整：只跟同星期比，排除結算週三/重建週四效應
    w = [y["d_bp_oi"] for y in seq[max(0, i - 249):i + 1] if "d_bp_oi" in y and y["wd"] == x["wd"]]
    x["d_bp_wd_pctile"] = (sum(z < x["d_bp_oi"] for z in w) / len(w) * 100
                           if len(w) >= 30 and "d_bp_oi" in x else None)


def stats(idxs, label):
    parts = []
    for h in (1, 5, 20):
        rets = [seq[i + h]["c"] / seq[i]["c"] - 1 for i in idxs if i + h < len(seq)]
        if rets:
            parts.append(f"{h}日 n={len(rets)} 跌{sum(r < 0 for r in rets) / len(rets):.0%} 均{statistics.mean(rets):+.2%}")
    dd = [min(seq[j]["l"] for j in range(i + 1, i + 6)) / seq[i]["c"] - 1
          for i in idxs if i + 5 < len(seq)]
    if dd:
        parts.append(f"5日回檔均{statistics.mean(dd):+.2%} 跌≥2% {sum(z <= -0.02 for z in dd) / len(dd):.0%}")
    print(f"{label:42s} " + " | ".join(parts))


def events(idxs, gap=10):
    out, last = [], -999
    for i in idxs:
        if i - last >= gap:
            out.append(i)
            last = i
    return out


score = lambda x: sum([x["pos60"] >= 80, x["vol_ratio"] < 1,
                       x["call_trade_net"] < 0, (x.get("retail_pct") or 0) >= 80])
stats(range(len(seq)), "基準")
for key, label in [("d_bp_pctile", "ΔBP留倉"), ("put_trade_pctile", "Put交易淨買"),
                   ("d_putnet_pctile", "ΔPut淨留倉"), ("bp_trade_pctile", "BP交易毛量"),
                   ("d_bp_wd_pctile", "ΔBP留倉(星期調整)"), ("d5_bp_pctile", "5日ΔBP留倉")]:
    for th in (80, 90):
        idx = [i for i, x in enumerate(seq) if (x.get(key) or 0) >= th]
        stats(events(idx), f"{label}百分位>={th} 事件")
        idx2 = [i for i in idx if score(seq[i]) >= 3]
        if len(idx2) >= 5:
            stats(events(idx2), f"  +高檔/量縮/Call淨賣/散戶高 三取")
# 窄組合的結算污染分解：ΔBP>=80 + 三取，週四 vs 非週四
combo = [i for i, x in enumerate(seq) if (x.get("d_bp_pctile") or 0) >= 80 and score(x) >= 3]
stats(events(combo), "ΔBP>=80+三取 事件")
stats([i for i in combo if seq[i]["wd"] == 3], "  其中週四(結算後重建) 原始")
stats([i for i in combo if seq[i]["wd"] != 3], "  其中非週四 原始")
print("星期 ΔBP留倉中位數:", [(wd, int(statistics.median(
    [x["d_bp_oi"] for x in seq if x["wd"] == wd and "d_bp_oi" in x]))) for wd in range(5)])
x = seq[-1]
print("最新:", x["d"], "收", x["c"], "ΔBP", x.get("d_bp_oi"),
      "百分位", round(x["d_bp_pctile"], 1) if x.get("d_bp_pctile") else None,
      "Put交易淨", x["put_trade_net"], "60日位置", round(x["pos60"]))
