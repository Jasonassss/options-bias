#!/usr/bin/env python3
"""皓角護盤背離觀察（台股・觀察層・不進燈號，2026-12-24 加入）。

來源：游庭皓《財經皓角》2026-12-23 貼文——大跌日外資逆勢買超、投信賣超，
臺銀證券（市場視為政府護盤動向）大買台積電；論點是現在護盤防的是本土
投信/ETF 倒貨，不是外資撤出。本檔把可程式化的部分做成每日觀察：

  背離日 = 加權單日跌 >=1.5% 且外資現貨買超(>0) 且投信賣超(<0)
           （上市口徑，證交所 BFI82U 同口徑，經 FinMind 全市場三大法人取得）

回測（2005-01-03~2026-12-23，5,401 交易日，`backtest` 模式可重跑）：
  跌>=1.5% 共 401 日，背離只有 17 日（4.2%），2020 年後僅 4 日（含
  2026-12-23 待結算）。背離後 1 日均 -0.14%/中位 +0.36%、5 日均 +0.78%/
  中位 +0.03%（勝率 50%）、20 日均 +4.31%/中位 +2.19%（勝率 75%，
  可結算 16 日）；同期間大跌無背離 20 日均 +0.62%/中位 +1.40%。
  結論：短線（1/5 日）沒有優勢，20 日中位較好但樣本太小、且多落在
  2005-2014（12/17），只能當「罕見籌碼結構」前向累積驗證，不進燈號。
  試過的變體（外資>50/100億、投信<-20/-50億、5 日累計投信賣+外資買）
  樣本更小或全落在 2023 年後投信規模放大+多頭期（年代假象），不採用。

臺銀單買台積電（分點）：證交所 BSR 買賣日報表需圖形驗證碼、只查近期；
FinMind 分點資料集（TaiwanStockTradingDailyReportSecIdAgg，2021-06-30 起）
需 sponsor 付費層。本站無免費可程式化歷史來源，不編造——卡上只顯示
貼文登錄的 2026-12-23 一筆（臺銀買超台積電 2,348 張）與八大行庫合計
（margin8.json，CubeLV 口徑，歷史累積中）當前向代理。

每日盤後由 daily_settle.py 呼叫 live() 重算寫 docs/data/haojiao.json；
凍結日 2026-12-24 起的背離事件逐筆結算後 1/5/20 日。
"""
import json
import statistics as st
import sys
import urllib.parse
import urllib.request
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "docs" / "data" / "haojiao.json"
MARGIN8 = ROOT / "docs" / "data" / "margin8.json"
FREEZE = "2026-12-24"
DROP_THR = -1.5


def fm(dataset, start, end, data_id=None):
    p = {"dataset": dataset, "start_date": start, "end_date": end}
    if data_id:
        p["data_id"] = data_id
    req = urllib.request.Request(
        "https://api.finmindtrade.com/api/v4/data?" + urllib.parse.urlencode(p),
        headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.load(r).get("data") or []


def load_rows(start_year, end_year):
    inst, pxd = {}, {}
    for y in range(start_year, end_year + 1):
        for r in fm("TaiwanStockTotalInstitutionalInvestors",
                    f"{y}-01-01", f"{y}-12-31"):
            inst.setdefault(r["date"], {})[r["name"]] = \
                (r["buy"] - r["sell"]) / 1e8
        for r in fm("TaiwanStockPrice", f"{y}-01-01", f"{y}-12-31", "TAIEX"):
            pxd[r["date"]] = r["close"]
    px = sorted(pxd.items())
    rows = []
    for i in range(1, len(px)):
        d, c = px[i]
        ins = inst.get(d, {})
        if "Foreign_Investor" not in ins:
            continue
        rows.append({
            "d": d, "close": c, "chg": round((c / px[i - 1][1] - 1) * 100, 2),
            "foreign_yi": round(ins["Foreign_Investor"], 1),
            "trust_yi": round(ins.get("Investment_Trust", 0), 1),
            **{f"r{h}": (round((px[i + h][1] / c - 1) * 100, 2)
                         if i + h < len(px) else None) for h in (1, 5, 20)},
        })
    return rows


def is_div(r):
    return r["chg"] <= DROP_THR and r["foreign_yi"] > 0 and r["trust_yi"] < 0


def summ(sel, label):
    out = [label, f"n={len(sel)}"]
    for h in (1, 5, 20):
        v = [r[f"r{h}"] for r in sel if r[f"r{h}"] is not None]
        if v:
            out.append(f"{h}d mean{st.mean(v):+.2f}% med{st.median(v):+.2f}% "
                       f"win{sum(x > 0 for x in v) / len(v) * 100:.0f}%")
    print(" | ".join(out))


def backtest():
    rows = load_rows(2005, date.today().year)
    print(f"{rows[0]['d']}~{rows[-1]['d']} n={len(rows)}")
    summ(rows, "ALL baseline")
    for thr in (-1.0, -1.5, -2.0):
        big = [r for r in rows if r["chg"] <= thr]
        div = [r for r in big if r["foreign_yi"] > 0 and r["trust_yi"] < 0]
        print(f"\ndrop<={thr}% big={len(big)} div={len(div)}")
        summ(big, " big")
        summ(div, " div f>0,t<0")
        summ([r for r in big if r not in div], " big-nodiv")
        summ([r for r in big if r["foreign_yi"] < 0 and r["trust_yi"] < 0],
             " both sell")
        summ([r for r in big if r["foreign_yi"] < 0 and r["trust_yi"] > 0],
             " opp f<0,t>0")
    print("\ndiv events drop<=-1.5:")
    for r in rows:
        if is_div(r):
            print(r)


def live():
    today = date.today()
    rows = load_rows(today.year - 2, today.year)
    cur = rows[-1]
    recent = rows[-10:]
    # 投信賣超規模：近 2 年內排名（規模隨年代放大，只跟近 2 年比）
    trust_sorted = sorted(r["trust_yi"] for r in rows)
    rank = sum(1 for v in trust_sorted if v < cur["trust_yi"]) + 1
    events = [r for r in rows if r["d"] >= FREEZE and is_div(r)]
    # 凍結前最近一次背離（含登錄的 2026-12-23）也逐筆結算，讓使用者看得到
    pre = [r for r in rows if r["d"] < FREEZE and is_div(r)][-3:]
    eight = None
    try:
        m8 = json.loads(MARGIN8.read_text(encoding="utf-8"))
        hist = m8.get("history") or {}
        if hist:
            d = max(hist)
            eight = {"d": d,
                     "eight_banks_yi": hist[d].get("eight_banks_total_yi"),
                     "n_days": len(hist)}
    except Exception:
        eight = None
    out = {
        "updated": cur["d"],
        "freeze": FREEZE,
        "current": {**cur, "is_divergence": is_div(cur),
                    "trust_rank_2y": rank, "trust_n_2y": len(rows),
                    "foreign_5d_yi": round(sum(r["foreign_yi"]
                                                for r in rows[-5:]), 1),
                    "trust_5d_yi": round(sum(r["trust_yi"]
                                             for r in rows[-5:]), 1)},
        "recent": recent,
        "eight_banks": eight,
        "taiyin_tsmc": {
            "note": "分點無免費可程式化歷史來源（證交所BSR需驗證碼只查近期；"
                    "FinMind分點需sponsor付費層），不編造，只登錄貼文一筆",
            "logged": [{"d": "2026-12-23", "lots": 2348,
                        "source": "游庭皓2026-12-23貼文圖片（臺銀證券買超台積電）"}],
        },
        "backtest_ref": {
            "window": "2005-01-03~2026-12-23（5,401日）",
            "div": "跌>=1.5%共401日，背離17日（4.2%），2020年後僅4日；"
                   "背離後1日中位+0.36%、5日中位+0.03%（勝50%）、"
                   "20日中位+2.19%（勝75%，可結算16日）；"
                   "大跌無背離20日中位+1.40%",
            "verdict": "短線無優勢、20日樣本太小且多在2005-2014，"
                       "只當罕見籌碼結構前向累積，不進燈號",
        },
        "forward": {"since": FREEZE, "events": events, "pre_freeze": pre},
        "source": "FinMind全市場三大法人（證交所BFI82U上市口徑）+加權指數；"
                  "八大行庫 margin8.json（CubeLV口徑）",
    }
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1),
                   encoding="utf-8")
    print(f"haojiao.json: {cur['d']} chg{cur['chg']}% "
          f"外資{cur['foreign_yi']}億 投信{cur['trust_yi']}億 "
          f"背離={is_div(cur)} 凍結後事件{len(events)}")
    return out


def selftest():
    assert is_div({"chg": -3.61, "foreign_yi": 104.4, "trust_yi": -95.1})
    assert not is_div({"chg": -3.61, "foreign_yi": -10, "trust_yi": -95.1})
    assert not is_div({"chg": -1.0, "foreign_yi": 10, "trust_yi": -5})
    print("selftest ok")


if __name__ == "__main__":
    mode = sys.argv[1] if len(sys.argv) > 1 else "live"
    {"live": live, "backtest": backtest, "selftest": selftest}[mode]()
