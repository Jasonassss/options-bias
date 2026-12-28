#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
台指看盤網頁的盤後資料
-------------------------------------------------
從期交所公開資料下載，產生網頁用的兩個檔案：
  docs/data/market.json  台指期日 K、三大法人期貨淨部位、P/C 比、法人選擇權部位、台指 VIX、法人選擇權多空偏向
  docs/data/chain.json   最近一個到期合約的 T 字報價（盤後：日盤收盤價、最後買賣價、未平倉）

來源（都是期交所「資料下載專區」，不用帳號）：
  期貨每日交易行情      /cht/3/futDataDown
  選擇權每日交易行情    /cht/3/optDataDown
  三大法人－期貨契約    /cht/3/futContractsDateDown
  P/C 比                /cht/3/pcRatioDown
  台指 VIX 每日收盤     /file/taifex/Dailydownload/vix/log2data/YYYYMMnew.txt
法人選擇權（買賣權分計）沿用 options_bias_monitor.py 下載的 cache/TXO_*.csv。

用法：
    python build_market.py                 # 預設抓最近 400 天
    python build_market.py --days 600 --out docs/data
下載過的月份存在 cache/，過去的月份不會重抓。
"""
import argparse
import csv
import datetime as dt
import glob
import io
import json
import os
import re
import time

BASE = "https://www.taifex.com.tw"
UA = {"User-Agent": "Mozilla/5.0"}


# ---------------- 下載 ----------------
def _req(method, url, data=None):
    """回傳 big5 解碼後的文字；網路失敗回傳 None。"""
    import requests
    for attempt in range(4):
        try:
            r = requests.request(method, url, data=data, headers=UA, timeout=90)
            if r.status_code == 404:
                return ""
            r.raise_for_status()
            time.sleep(1.2)  # 對期交所客氣一點
            return r.content.decode("big5", errors="ignore")
        except Exception as ex:  # noqa: BLE001
            print(f"  {url.split('/')[-1]} 第 {attempt + 1} 次失敗：{ex}")
            time.sleep(8 * (attempt + 1))
    return None


def post(path, data):
    return _req("POST", BASE + path, data)


def months(start, end):
    cur = start.replace(day=1)
    while cur <= end:
        nxt = (cur.replace(day=28) + dt.timedelta(days=4)).replace(day=1)
        yield max(cur, start), min(nxt - dt.timedelta(days=1), end)
        cur = nxt


def monthly(kind, path, body, start, end, cache, today, must="日期"):
    """依月份下載並快取；過去的月份有快取就不重抓。body(s, e) 回傳 POST 參數。
    must：正確的 CSV 第一行一定會有的欄名；期交所有時回 HTML 錯誤頁或「查無資料」，那種就不存。"""
    texts = []
    os.makedirs(cache, exist_ok=True)
    for s, e in months(start, end):
        fn = os.path.join(cache, f"{kind}_{s:%Y%m}.csv")
        old = open(fn, encoding="utf-8").read() if os.path.exists(fn) else ""
        # 快取可能只存了月中以後（以前用比較短的起始日下載過），這次要的比它早就重抓
        if old:
            m0 = re.search(r"(\d{4})/(\d{1,2})/(\d{1,2})", old.split("\n", 2)[1] if old.count("\n") > 1 else "")
            if m0 and (dt.date(int(m0[1]), int(m0[2]), int(m0[3])) - s).days > 6:
                old_partial = True
            else:
                old_partial = False
        if old and not old_partial and e < today.replace(day=1):
            texts.append(old)
            continue
        # 期交所遇到「結束日還沒有資料」（假日、還沒公布）有時會回錯誤頁，結束日往前退幾天再試
        end, ok, t = e, False, None
        for _ in range(6):
            t = post(path, body(s, end))
            ok = bool(t) and must in t.split("\n", 1)[0] and t.count("\n") > 1
            if ok or t is None or end <= s:
                break
            end -= dt.timedelta(days=1)
        if t and not ok:
            print(f"  {kind} {s:%Y-%m} 回應不是資料（{t[:80].strip()!r}），沿用快取")
        if ok:
            with open(fn, "w", encoding="utf-8") as f:
                f.write(t)
            texts.append(t)
        else:
            if t is None:
                print(f"  {kind} {s:%Y-%m} 下載失敗，沿用快取")
            texts.append(old)
    return texts


def rows_of(text):
    r = list(csv.reader(io.StringIO(text)))
    if not r:
        return [], {}
    head = [h.strip() for h in r[0]]
    return r[1:], {h: i for i, h in enumerate(head)}


def num(x):
    x = (x or "").replace(",", "").replace("%", "").strip()
    try:
        return float(x)
    except ValueError:
        return None


def iso(d):
    return d.strip().replace("/", "-")


def intish(v):
    return None if v is None else (int(v) if float(v).is_integer() else v)


# ---------------- 各項資料 ----------------
def kline(texts):
    """台指期近月（日盤）日 K：每天取成交量最大的月合約。"""
    best = {}
    for t in texts:
        rows, H = rows_of(t)
        if not all(k in H for k in ("交易日期", "契約", "到期月份(週別)", "收盤價", "成交量", "交易時段")):
            continue
        for r in rows:
            if len(r) < len(H) - 2 or r[H["契約"]].strip() != "TX" or r[H["交易時段"]].strip() != "一般":
                continue
            if not re.fullmatch(r"\d{6}", r[H["到期月份(週別)"]].strip()):
                continue
            o, h, l, c, v = (num(r[H[k]]) for k in ("開盤價", "最高價", "最低價", "收盤價", "成交量"))
            if c is None or v is None:
                continue
            d = iso(r[H["交易日期"]])
            if d not in best or v > best[d]["v"]:
                best[d] = {"d": d, "o": intish(o or c), "h": intish(h or c), "l": intish(l or c), "c": intish(c), "v": int(v),
                           "chg": intish(num(r[H["漲跌價"]])), "m": r[H["到期月份(週別)"]].strip()}
                st = num(r[H["結算價"]]) if "結算價" in H else None
                if st:
                    best[d]["s"] = intish(st)
        # 另外記「最近月」合約（含結算日當天到期的那一口）的收盤與結算價，給期現貨對照圖用
        for r in rows:
            if len(r) < len(H) - 2 or r[H["契約"]].strip() != "TX" or r[H["交易時段"]].strip() != "一般":
                continue
            mo = r[H["到期月份(週別)"]].strip()
            if not re.fullmatch(r"\d{6}", mo):
                continue
            d = iso(r[H["交易日期"]])
            c = num(r[H["收盤價"]])
            st = num(r[H["結算價"]]) if "結算價" in H else None
            if d in best and (c or st) and ("nm" not in best[d] or mo < best[d]["nm"]):
                best[d]["nm"], best[d]["nc"], best[d]["ns"] = mo, intish(c or st), intish(st or c)
    return [best[d] for d in sorted(best)]


def inst_fut(texts):
    who = {"外資及陸資": "foreign", "外資": "foreign", "投信": "trust", "自營商": "dealer"}
    out = {}
    for t in texts:
        rows, H = rows_of(t)
        if not all(k in H for k in ("日期", "商品名稱", "身份別")):
            continue
        c_net = next((i for h, i in H.items() if "未平倉" in h and "口數" in h and "淨額" in h), None)
        for r in rows:
            if c_net is None or len(r) <= c_net or "臺股期貨" not in r[H["商品名稱"]]:
                continue
            k = who.get(r[H["身份別"]].strip())
            v = num(r[c_net])
            if k and v is not None:
                out.setdefault(iso(r[H["日期"]]), {"d": iso(r[H["日期"]])})[k] = int(v)
    return [out[d] for d in sorted(out) if len(out[d]) == 4]


def pcr(texts):
    out = {}
    for t in texts:
        rows, H = rows_of(t)
        if "日期" not in H:
            continue
        cv = next((i for h, i in H.items() if "成交量比率" in h), None)
        co = next((i for h, i in H.items() if "未平倉量比率" in h), None)
        for r in rows:
            if cv is None or co is None or len(r) <= co:
                continue
            d, a, b = iso(r[H["日期"]]), num(r[cv]), num(r[co])
            if re.fullmatch(r"\d{4}-\d\d-\d\d", d) and a is not None and b is not None:
                out[d] = {"d": d, "vol": a, "oi": b}
    return [out[d] for d in sorted(out)]


def inst_opt(cache):
    """三大法人選擇權（買賣權分計）最新一天的未平倉口數，沿用 options_bias_monitor 的快取。"""
    per = {}
    for fn in sorted(glob.glob(os.path.join(cache, "TXO_*.csv"))):
        rows, H = rows_of(open(fn, encoding="utf-8").read())
        if not H:
            continue
        for r in rows:
            if len(r) < len(H) or ("臺指" not in r[H["商品名稱"]] and "台指" not in r[H["商品名稱"]]):
                continue
            raw = r[H["身份別"]].strip()
            name = "外資" if raw.startswith("外資") else raw
            if name not in ("外資", "投信", "自營商"):
                continue
            cp = "call" if "CALL" in r[H["買賣權別"]].upper() or "買" in r[H["買賣權別"]] else "put"
            d = iso(r[H["日期"]])
            x = per.setdefault(d, {}).setdefault(name, {"who": name})
            x[cp + "_buy"] = int(num(r[H["買方未平倉口數"]]) or 0)
            x[cp + "_sell"] = int(num(r[H["賣方未平倉口數"]]) or 0)
    if not per:
        return None
    d = max(per)
    return {"d": d, "rows": [per[d][k] for k in ("外資", "投信", "自營商") if k in per[d]]}


def bias(cache, n=260):
    """法人選擇權多空偏向（看漲差額，千元），給總覽小卡用。"""
    try:
        import options_bias_monitor as obm
    except ImportError:
        return None
    rows = {}
    for fn in sorted(glob.glob(os.path.join(cache, "TXO_*.csv"))):
        obm.parse(open(fn, encoding="utf-8").read(), rows)
    if not rows:
        return None
    dates, s = obm.build_series(rows, "daily")
    return {"dates": dates[-n:], "foreign": s["外資"][-n:], "dealer": s["自營商"][-n:], "trust": s["投信"][-n:]}


def opt_oi(cache):
    """外資臺指選擇權每天的未平倉淨口數：Call 留倉、Put 留倉（買方 − 賣方，口）。"""
    per = {}
    for fn in sorted(glob.glob(os.path.join(cache, "TXO_*.csv"))):
        rows, H = rows_of(open(fn, encoding="utf-8").read())
        if not H or "買方未平倉口數" not in H:
            continue
        for r in rows:
            if len(r) < len(H) or ("臺指" not in r[H["商品名稱"]] and "台指" not in r[H["商品名稱"]]):
                continue
            if not r[H["身份別"]].strip().startswith("外資"):
                continue
            cp = "call" if "CALL" in r[H["買賣權別"]].upper() or "買" in r[H["買賣權別"]] else "put"
            d = iso(r[H["日期"]])
            per.setdefault(d, {"d": d})[cp] = int((num(r[H["買方未平倉口數"]]) or 0) - (num(r[H["賣方未平倉口數"]]) or 0))
    return [per[d] for d in sorted(per) if "call" in per[d] and "put" in per[d]]



def linhou(cache, n=40):
    """林浩文外資合成多單代理（觀察層、不進燈號）：外資 Call/Put 交易淨額與未平倉淨額逐日。
    原版「遠月 buy call + sell put 位置」算法未公開、公開法人表無到期月/履約價拆分，
    本站代理：狀態=Call未平倉淨>0且Put未平倉淨<0；低吸=當日Call交易淨>0且Call未平倉淨不減。"""
    per = {}
    for fn_ in sorted(glob.glob(os.path.join(cache, "TXO_*.csv"))):
        rows, H = rows_of(open(fn_, encoding="utf-8").read())
        if not H or "交易口數買賣淨額" not in H:
            continue
        for r in rows:
            if len(r) < len(H) or ("臺指" not in r[H["商品名稱"]] and "台指" not in r[H["商品名稱"]]):
                continue
            if not r[H["身份別"]].strip().startswith("外資"):
                continue
            cp = "call" if "CALL" in r[H["買賣權別"]].upper() or "買" in r[H["買賣權別"]] else "put"
            d = iso(r[H["日期"]])
            x = per.setdefault(d, {"d": d})
            x[cp + "_trade"] = int(num(r[H["交易口數買賣淨額"]]) or 0)
            x[cp + "_oi"] = int(num(r[H["未平倉口數買賣淨額"]]) or 0)
            x[cp + "_oi_amt"] = int(num(r[H["未平倉契約金額買賣淨額(千元)"]]) or 0)
    days = [per[d] for d in sorted(per)
            if all(k in per[d] for k in ("call_trade", "put_trade", "call_oi", "put_oi"))
            and not (per[d]["call_oi"] == 0 and per[d]["put_oi"] == 0)]
    return {"source": "期交所三大法人選擇權買賣權分計（全到期月合計）", "days": days[-n:]} if days else None


def erge(cache, n=80):
    """二哥不接刀警戒代理（觀察層、不進燈號）：散戶做多高＋賣方壓同時極端亮黃燈。
    來源：二哥 2026-12-23 盤後「BP/SC 賣方壓、微台散戶一路做多，掉下來的刀子不接」。
    原版是盤中主動買賣分類（BPSC）＋微台散戶即時值，公開盤後資料沒有盤中分類、
    微台法人歷史本站未建，本站代理：①散戶比＝小台指 −三大法人淨未平倉÷全市場未平倉
    （與 build_signals.mtx_retail 同口徑）②賣方壓＝三大法人選擇權未平倉
    (SC+BP)÷(BC+SC+BP+SP)。兩者近250日百分位皆>=80 亮黃燈；百分位用含當日
    的近250日（不足250用全部，至少60日才給百分位）。"""
    oi, inst = {}, {}
    for fn_ in sorted(glob.glob(os.path.join(cache, "fut_MTX_*.csv"))):
        rows, H = rows_of(open(fn_, encoding="utf-8").read())
        if "未沖銷契約數" not in H:
            continue
        for r in rows:
            if len(r) < len(H) - 2 or r[H["契約"]].strip() != "MTX" or r[H["交易時段"]].strip() != "一般":
                continue
            v = num(r[H["未沖銷契約數"]])
            if v:
                d = iso(r[H["交易日期"]])
                oi[d] = oi.get(d, 0) + v
    for fn_ in sorted(glob.glob(os.path.join(cache, "inst_MXF_*.csv"))):
        rows, H = rows_of(open(fn_, encoding="utf-8").read())
        c = next((i for h, i in H.items() if "未平倉" in h and "口數" in h and "淨額" in h), None)
        if c is None:
            continue
        for r in rows:
            if len(r) <= c:
                continue
            v = num(r[c])
            if v is not None:
                d = iso(r[H["日期"]])
                inst[d] = inst.get(d, 0) + v
    retail = {d: -inst[d] / oi[d] * 100 for d in oi if d in inst and oi[d]}
    per = {}
    for fn_ in sorted(glob.glob(os.path.join(cache, "TXO_*.csv"))):
        rows, H = rows_of(open(fn_, encoding="utf-8").read())
        if not H or "買方未平倉口數" not in H:
            continue
        for r in rows:
            if len(r) < len(H) or ("臺指" not in r[H["商品名稱"]] and "台指" not in r[H["商品名稱"]]):
                continue
            cp = "call" if "CALL" in r[H["買賣權別"]].upper() or "買" in r[H["買賣權別"]] else "put"
            d = iso(r[H["日期"]])
            x = per.setdefault(d, {"bc": 0, "sc": 0, "bp": 0, "sp": 0})
            x["bc" if cp == "call" else "bp"] += int(num(r[H["買方未平倉口數"]]) or 0)
            x["sc" if cp == "call" else "sp"] += int(num(r[H["賣方未平倉口數"]]) or 0)
    days = []
    for d in sorted(set(retail) & set(per)):
        x = per[d]
        tot = x["bc"] + x["sc"] + x["bp"] + x["sp"]
        if tot:
            days.append({"d": d, "retail": round(retail[d], 2),
                         "seller": round((x["sc"] + x["bp"]) / tot * 100, 2), **x})
    for i, x in enumerate(days):
        w = days[max(0, i - 249):i + 1]
        if len(w) >= 60:
            x["retail_pct"] = round(sum(y["retail"] < x["retail"] for y in w) / len(w) * 100, 1)
            x["seller_pct"] = round(sum(y["seller"] < x["seller"] for y in w) / len(w) * 100, 1)
    days = [x for x in days if "retail_pct" in x]
    return {"source": "期交所盤後：小台散戶比反推＋三大法人選擇權未平倉賣方壓代理",
            "days": days[-n:]} if days else None


def haruto(cache, n=80):
    """haruto11d 代理（觀察層、不進燈號）：A/B 兩讀數逐日＋近250日百分位。
    原版公式未公開。A 疑似代理＝三大法人選擇權未平倉 Call(BC+SC)÷Put(BP+SP)，
    高＝Call 擁擠警戒、低＝Put 恐慌；B 精神代理（非本體）＝外資臺股期貨
    空方未平倉÷多方未平倉，只借外資空單擁擠度精神。百分位用含當日的近250日
    （不足250用全部，至少60日才給百分位）。浮動轉折價 (VWAP20+MA20)/2 在前端
    由 kline 計算，不進本函式。"""
    per = {}
    for fn_ in sorted(glob.glob(os.path.join(cache, "TXO_*.csv"))):
        rows, H = rows_of(open(fn_, encoding="utf-8").read())
        if not H or "買方未平倉口數" not in H:
            continue
        for r in rows:
            if len(r) < len(H) or ("臺指" not in r[H["商品名稱"]] and "台指" not in r[H["商品名稱"]]):
                continue
            cp = "call" if "CALL" in r[H["買賣權別"]].upper() or "買" in r[H["買賣權別"]] else "put"
            d = iso(r[H["日期"]])
            x = per.setdefault(d, {"bc": 0, "sc": 0, "bp": 0, "sp": 0})
            x["bc" if cp == "call" else "bp"] += int(num(r[H["買方未平倉口數"]]) or 0)
            x["sc" if cp == "call" else "sp"] += int(num(r[H["賣方未平倉口數"]]) or 0)
    bf = {}
    for fn_ in sorted(glob.glob(os.path.join(cache, "inst_TXF_*.csv"))):
        rows, H = rows_of(open(fn_, encoding="utf-8").read())
        if "多方未平倉口數" not in H or "空方未平倉口數" not in H:
            continue
        for r in rows:
            if len(r) < len(H) or not r[H["身份別"]].strip().startswith("外資"):
                continue
            lo = num(r[H["多方未平倉口數"]]); sh = num(r[H["空方未平倉口數"]])
            if lo and sh:
                bf[iso(r[H["日期"]])] = (int(lo), int(sh))
    days = []
    for d in sorted(set(per) & set(bf)):
        x = per[d]; call = x["bc"] + x["sc"]; put = x["bp"] + x["sp"]
        lo, sh = bf[d]
        if put and lo:
            days.append({"d": d, "a": round(call / put, 4), "b": round(sh / lo, 4),
                         "call_oi": call, "put_oi": put, "f_long": lo, "f_short": sh})
    for i, x in enumerate(days):
        w = days[max(0, i - 249):i + 1]
        if len(w) >= 60:
            x["a_pct"] = round(sum(y["a"] < x["a"] for y in w) / len(w) * 100, 1)
            x["b_pct"] = round(sum(y["b"] < x["b"] for y in w) / len(w) * 100, 1)
    days = [x for x in days if "a_pct" in x]
    return {"source": "期交所盤後：法人Call/Put未平倉比(A疑似代理)＋外資大台空/多(B精神代理非本體)",
            "days": days[-n:]} if days else None

def taiex(cache, start, today):
    """加權指數每日收盤（證交所 FMTQIK，每月一包），算期現貨價差用。"""
    import requests
    os.makedirs(cache, exist_ok=True)
    out = {}
    for s, e in months(start, today):
        fn = os.path.join(cache, f"twse_{s:%Y%m}.json")
        rows = json.load(open(fn, encoding="utf-8")) if os.path.exists(fn) else None
        if rows is None or e >= today.replace(day=1):
            got = None
            for attempt in range(3):
                try:
                    r = requests.get("https://www.twse.com.tw/rwd/zh/afterTrading/FMTQIK",
                                     params={"date": f"{s:%Y%m}01", "response": "json"}, headers=UA, timeout=60)
                    j = r.json()
                    if j.get("stat") == "OK":
                        f = j["fields"]
                        di = f.index("日期")
                        ci = next(i for i, x in enumerate(f) if "加權" in x)
                        got = {}
                        for row in j.get("data", []):
                            y, m_, dd = row[di].strip().split("/")
                            v = num(row[ci])
                            if v:
                                got[f"{int(y) + 1911}-{int(m_):02d}-{int(dd):02d}"] = v
                    else:
                        got = {}
                    break
                except Exception as ex:  # noqa: BLE001
                    print(f"  證交所 {s:%Y-%m} 第 {attempt + 1} 次失敗：{ex}")
                    time.sleep(6 * (attempt + 1))
            time.sleep(2.5)  # 證交所對頻繁查詢很敏感
            if got:
                rows = got
                with open(fn, "w", encoding="utf-8") as f_:
                    json.dump(rows, f_, ensure_ascii=False)
        out.update(rows or {})
    return [{"d": d, "v": round(v, 2)} for d, v in sorted(out.items())]


def turnover(cache, today, months_back=4):
    """上市成交金額（證交所 FMTQIK 市場成交資訊，含大盤/零股/盤後定價/鉅額）。
    只抓最近幾個月供 5/10 日均量與量比用；過去月份快取不重抓，當月每次更新。"""
    import requests
    os.makedirs(cache, exist_ok=True)
    out = {}
    y, mo = today.year, today.month
    wanted = []
    for _ in range(months_back):
        wanted.append((y, mo)); mo -= 1
        if mo == 0:
            y, mo = y - 1, 12
    for y, mo in reversed(wanted):
        fn = os.path.join(cache, f"twse_amt_{y}{mo:02d}.json")
        rows = json.load(open(fn, encoding="utf-8")) if os.path.exists(fn) else None
        if rows is None or (y, mo) == (today.year, today.month):
            got = None
            for attempt in range(3):
                try:
                    r = requests.get("https://www.twse.com.tw/rwd/zh/afterTrading/FMTQIK",
                                     params={"date": f"{y}{mo:02d}01", "response": "json"},
                                     headers=UA, timeout=60)
                    j = r.json()
                    if j.get("stat") == "OK":
                        f = j["fields"]
                        di, ai = f.index("日期"), f.index("成交金額")
                        ci = next(i for i, x in enumerate(f) if "加權" in x)
                        got = {}
                        for row in j.get("data", []):
                            yy, mm, dd = row[di].strip().split("/")
                            amt = num(row[ai])
                            if amt:
                                got[f"{int(yy) + 1911}-{int(mm):02d}-{int(dd):02d}"] = {
                                    "amt": int(amt), "close": num(row[ci])}
                    else:
                        got = {}
                    break
                except Exception as ex:  # noqa: BLE001
                    print(f"  證交所成交金額 {y}-{mo:02d} 第 {attempt + 1} 次失敗：{ex}")
                    time.sleep(6 * (attempt + 1))
            time.sleep(2.5)
            if got:
                rows = got
                with open(fn, "w", encoding="utf-8") as f_:
                    json.dump(rows, f_, ensure_ascii=False)
        out.update(rows or {})
    return [{"d": d, "amt": v["amt"], "close": v.get("close")} for d, v in sorted(out.items())]


def vix(cache, today):
    fn = os.path.join(cache, "vix.json")
    data = json.load(open(fn, encoding="utf-8")) if os.path.exists(fn) else {}
    for i in range(4):
        y, mo = today.year, today.month - i
        while mo <= 0:
            y, mo = y - 1, mo + 12
        t = _req("GET", f"{BASE}/file/taifex/Dailydownload/vix/log2data/{y}{mo:02d}new.txt")
        for line in (t or "").splitlines():
            p = line.split()
            if len(p) >= 3 and re.fullmatch(r"\d{8}", p[0]) and num(p[2]):
                data[f"{p[0][:4]}-{p[0][4:6]}-{p[0][6:]}"] = num(p[2])
    data = dict(sorted(data.items()))
    with open(fn, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False)
    return [{"d": d, "v": v} for d, v in data.items()]


def exp_label(code, d):
    w = "週三" if "W" in code else "週五" if "F" in code else ""
    kind = f"{w}週選（{code[-2:]}）" if w else "月選"
    # 名目星期遇休市順延（如2026-12-25週五休市→12/28週一結算）要註明，免誤讀星期寫錯
    if (w == "週五" and d.weekday() != 4) or (w == "週三" and d.weekday() != 2):
        kind += f"・原{w}休市順延"
    return f"{d.month}/{d.day} {kind}"


def chain(date, under, max_rows=61):
    """date 那天最近一個還沒到期的台指選擇權合約，日盤收盤的 T 字報價。"""
    t = post("/cht/3/optDataDown", {"down_type": "1", "commodity_id": "TXO", "commodity_id2": "",
                                     "queryStartDate": date.replace("-", "/"), "queryEndDate": date.replace("-", "/")})
    if not t:
        return None
    rows, H = rows_of(t)
    if not all(k in H for k in ("履約價", "買賣權", "收盤價", "結算價", "交易時段", "到期月份(週別)")):
        print(f"  選擇權行情回應不是資料：{t[:80].strip()!r}")
        return None
    c_exp = next((i for h, i in H.items() if "到期日" in h and "契約" in h), None)
    by = {}
    for r in rows:
        if len(r) < len(H) - 1 or r[H["交易時段"]].strip() != "一般":
            continue
        e = r[c_exp].strip() if c_exp is not None else ""
        if not re.fullmatch(r"\d{8}", e) or e <= date.replace("-", ""):
            continue   # 當天到期的已經結算
        by.setdefault((e, r[H["到期月份(週別)"]].strip()), []).append(r)
    if not by:
        return None
    (e, code), rr = min(by.items(), key=lambda x: x[0][0])
    ed = dt.date(int(e[:4]), int(e[4:6]), int(e[6:]))
    def px(r):   # 盤後用結算價（期交所算的合理價），沒有才用最後成交價
        st = num(r[H["結算價"]])
        return st if st and st > 0 else num(r[H["收盤價"]])
    side = lambda r: {
        "px": px(r), "last": num(r[H["收盤價"]]), "bid": num(r[H["最後最佳買價"]]), "ask": num(r[H["最後最佳賣價"]]),
        "chg": num(r[H["漲跌價"]]), "pct": num(r[H["漲跌%"]]), "vol": intish(num(r[H["成交量"]])),
        "oi": intish(num(r[H["未沖銷契約數"]])), "settle": num(r[H["結算價"]]), "cum": None, "net": None}
    strikes = {}
    for r in rr:
        k = num(r[H["履約價"]])
        cp = "c" if "買" in r[H["買賣權"]] else "p"
        strikes.setdefault(k, {})[cp] = side(r)
    ks = sorted(k for k in strikes if "c" in strikes[k] and "p" in strikes[k])
    ks = sorted(sorted(ks, key=lambda k: abs(k - under["price"]))[:max_rows], reverse=True)
    gaps = sorted({round(a - b) for a, b in zip(ks, ks[1:]) if a > b})
    others = sorted({(x[0], x[1]) for x in by})[:6]
    # 林浩文代理：最近月選（遠月位置參考）最大痛點與 OI 加權履約價（全市場、非外資專屬）
    far = None
    monthly = sorted((x for x in by if re.fullmatch(r"\d{6}", x[1])), key=lambda x: x[0])
    if monthly:
        fe, fcode = monthly[0]
        foi = {}
        for r in by[(fe, fcode)]:
            k = num(r[H["履約價"]]); oi = num(r[H["未沖銷契約數"]]) or 0
            if k is None: continue
            foi.setdefault(k, [0, 0])[0 if "買" in r[H["買賣權"]] else 1] += oi
        if foi:
            pain = lambda S: sum(c * max(0, S - k) + p * max(0, k - S) for k, (c, p) in foi.items())
            mp = min(foi, key=pain)
            tc = sum(c for c, p in foi.values()); tp = sum(p for c, p in foi.values())
            far = {"code": fcode, "expiry_date": f"{fe[:4]}-{fe[4:6]}-{fe[6:]}", "max_pain": intish(mp),
                   "call_oi": intish(tc), "put_oi": intish(tp),
                   "call_wavg_k": round(sum(k * c for k, (c, p) in foi.items()) / tc) if tc else None,
                   "put_wavg_k": round(sum(k * p for k, (c, p) in foi.items()) / tp) if tp else None}
    return {
        "source": f"期交所盤後資料（{date} 日盤，價格用結算價）", "data_date": date, "eod": True, "demo": False,
        "updated": dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).isoformat(timespec="seconds"),
        "product": "TXO", "code": code, "expiry": exp_label(code, ed), "expiry_date": ed.isoformat(),
        "multiplier": 50, "step": gaps[0] if gaps else 50, "underlying": under,
        "expiries": [{"code": c, "date": f"{x[:4]}-{x[4:6]}-{x[6:]}"} for x, c in others],
        "rows": [{"k": intish(k), "c": strikes[k]["c"], "p": strikes[k]["p"]} for k in ks], "far": far,
    }


def write_if_changed(fn, obj):
    """只有內容變了才寫（忽略 updated 欄位），避免每小時無意義的 commit。"""
    body = lambda o: json.dumps({k: v for k, v in o.items() if k != "updated"}, ensure_ascii=False, sort_keys=True)
    if os.path.exists(fn):
        try:
            if body(json.load(open(fn, encoding="utf-8"))) == body(obj):
                print(f"  {fn} 沒有變化")
                return False
        except ValueError:
            pass
    os.makedirs(os.path.dirname(fn), exist_ok=True)
    with open(fn, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
    print(f"  已更新 {fn}")
    return True


def _parse_large(text):
    """期交所選擇權大額交易人表 HTML：取「所有契約」列（買權、賣權各一列）。
    欄位：前五大買方(特定)、%、前十大買方(特定)、%、前五大賣方(特定)、%、前十大賣方(特定)、%、全市場。
    淨留倉定義（本站）：前十大買方 − 前十大賣方；特定法人同理用括號內數字。"""
    out = []
    for row in re.findall(r"<tr[^>]*>(.*?)</tr>", text, re.S | re.I):
        cells = [re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", c)).strip()
                 for c in re.findall(r"<t[dh][^>]*>(.*?)</t[dh]>", row, re.S | re.I)]
        cells = [c for c in cells if c]
        if len(cells) >= 9 and cells[0] == "所有 契約":
            def pair(s):
                m = re.findall(r"[\d,]+", s)
                return (int(m[0].replace(",", "")), int(m[1].replace(",", ""))) if len(m) >= 2 else (None, None)
            b10, b10s = pair(cells[3]); s10, s10s = pair(cells[7])
            if None not in (b10, s10, b10s, s10s):
                out.append({"top10_net": b10 - s10, "spec_net": b10s - s10s,
                            "top10_buy": b10, "top10_sell": s10, "total_oi": intish(num(cells[-1]))})
    return out  # [買權, 賣權]


def chips_day(cache, date):
    """單日盤後籌碼快訊：三大法人現貨買賣超（證交所 BFI82U）、選擇權最大未平倉履約價與
    近月 PCR（期交所選擇權行情彙總，排除當日到期契約）、十大交易人/特定法人淨留倉
    （期交所大額交易人表）。抓不到的欄位回 None，不編造；結果快取 cache/chips_YYYYMMDD.json。"""
    fn = os.path.join(cache, f"chips_{date.replace('-', '')}.json")
    if os.path.exists(fn):
        try:
            return json.load(open(fn, encoding="utf-8"))
        except ValueError:
            pass
    import requests
    out = {"d": date, "spot": None, "maxoi": None, "pcr_near": None, "near_code": None, "large": None}
    # 三大法人現貨（上市；自營商＝自行買賣＋避險）
    try:
        r = requests.get("https://www.twse.com.tw/rwd/zh/fund/BFI82U",
                         params={"response": "json", "dayDate": date.replace("-", ""), "type": "day"},
                         headers=UA, timeout=60)
        j = r.json()
        if j.get("stat") == "OK" and j.get("date") == date.replace("-", ""):
            v = {row[0]: num(row[3]) / 1e8 for row in j["data"]}  # 億元
            dealer = sum(x for k, x in v.items() if k.startswith("自營商"))
            out["spot"] = {"dealer": round(dealer, 1), "trust": round(v.get("投信", 0), 1),
                           "foreign": round(v.get("外資及陸資(不含外資自營商)", 0) + v.get("外資自營商", 0), 1),
                           "total": round(v.get("合計", 0), 1)}
        time.sleep(2.5)
    except Exception as ex:  # noqa: BLE001
        print(f"  三大法人現貨 {date} 失敗：{ex}")
    # 選擇權行情彙總：最大未平倉履約價（全契約合計，排除當日到期）＋近月（最近月選）PCR
    t = post("/cht/3/optDataDown", {"down_type": "1", "commodity_id": "TXO", "commodity_id2": "",
                                    "queryStartDate": date.replace("-", "/"), "queryEndDate": date.replace("-", "/")})
    if t:
        rows, H = rows_of(t)
        c_exp = next((i for h, i in H.items() if "到期日" in h), None)
        if c_exp is not None and "未沖銷契約數" in H:
            agg, per = {}, {}
            for r in rows:
                if len(r) < len(H) - 1 or r[H["交易時段"]].strip() != "一般":
                    continue
                if r[c_exp].strip() <= date.replace("-", ""):
                    continue  # 當日到期已結算，不計（與期交所 PCR/大額表口徑一致）
                cp = 0 if "買" in r[H["買賣權"]] else 1
                oi = num(r[H["未沖銷契約數"]]) or 0
                agg.setdefault(num(r[H["履約價"]]), [0, 0])[cp] += oi
                per.setdefault(r[H["到期月份(週別)"]].strip(), [0, 0])[cp] += oi
            if agg:
                mc = max(agg.items(), key=lambda x: x[1][0]); mp = max(agg.items(), key=lambda x: x[1][1])
                out["maxoi"] = {"call": {"k": intish(mc[0]), "oi": int(mc[1][0])},
                                "put": {"k": intish(mp[0]), "oi": int(mp[1][1])}}
                near = min((e for e in per if re.fullmatch(r"\d{6}", e)), default=None)
                if near and per[near][0]:
                    out["near_code"] = near
                    out["pcr_near"] = round(per[near][1] / per[near][0], 3)
    # 大額交易人（所有契約）
    try:
        r = requests.post(f"{BASE}/cht/3/largeTraderOptQry",
                          data={"queryDate": date.replace("-", "/"), "contractId": "TXO"},
                          headers=UA, timeout=60)
        lt = _parse_large(r.content.decode("utf-8", errors="ignore"))
        if len(lt) >= 2:
            out["large"] = {"call": lt[0], "put": lt[1]}
        time.sleep(1.2)
    except Exception as ex:  # noqa: BLE001
        print(f"  大額交易人 {date} 失敗：{ex}")
    if out["spot"] or out["maxoi"] or out["large"]:
        os.makedirs(cache, exist_ok=True)
        with open(fn, "w", encoding="utf-8") as f:
            json.dump(out, f, ensure_ascii=False)
    return out


def _margin_day(date):
    """證交所 MI_MARGN 某日上市融資金額（億元）；無資料回 None。"""
    import requests
    r = requests.get("https://www.twse.com.tw/rwd/zh/marginTrading/MI_MARGN",
                     params={"date": date.replace("-", ""), "selectType": "MS", "response": "json"},
                     headers=UA, timeout=60)
    j = r.json()
    if j.get("stat") != "OK":
        return None
    for tbl in j.get("tables", []):
        for row in tbl.get("data", []):
            if row and row[0].startswith("融資金額"):
                return round(num(row[5]) / 1e5, 1)  # 仟元→億元
    return None


def margin_snapshot(dates, cache="cache"):
    """融資餘額（證交所 MI_MARGN 信用交易統計，上市）：最近一個有資料的交易日。
    回 {d, amount_yi, prev_yi, chg_yi, source, timer}；抓不到回 None，不編造。
    供②K線頁融資四象限＋⑨CB頁融資清洗120天計時器（鄭詩翰，待驗證）。
    歷史累積 cache/margin_history.json（上市口徑）；每次管線最多回補近150天內
    缺漏的12個平日（對證交所客氣），高峰/觸發日以累積序列計算、缺漏會明標。
    上市櫃合計無穩定公開歷史管線，只附查證錨點（2026-10上旬高峰約8,830億、
    12/18合計5,512.19億，理財周刊2026-12-21），不與上市序列混算。"""
    import requests
    out = None
    for date in reversed(dates[-5:]):
        try:
            r = requests.get("https://www.twse.com.tw/rwd/zh/marginTrading/MI_MARGN",
                             params={"date": date.replace("-", ""), "selectType": "MS", "response": "json"},
                             headers=UA, timeout=60)
            j = r.json()
            if j.get("stat") != "OK":
                continue
            for tbl in j.get("tables", []):
                for row in tbl.get("data", []):
                    if row and row[0].startswith("融資金額"):
                        prev, today = num(row[4]) / 1e5, num(row[5]) / 1e5
                        out = {"d": date, "amount_yi": round(today, 1), "prev_yi": round(prev, 1),
                               "chg_yi": round(today - prev, 1), "source": "twse MI_MARGN（上市）"}
                        break
            if out:
                break
            time.sleep(2.5)
        except Exception as ex:  # noqa: BLE001
            print(f"  融資餘額 {date} 失敗：{ex}")
    if not out:
        return None
    try:
        os.makedirs(cache, exist_ok=True)
        fn = os.path.join(cache, "margin_history.json")
        hist = json.load(open(fn, encoding="utf-8")) if os.path.exists(fn) else []
        by = {h["d"]: h["listed_yi"] for h in hist if h.get("d") and h.get("listed_yi")}
        by[out["d"]] = out["amount_yi"]
        # 回補近150天缺漏平日（每次最多12天，管線每小時跑會逐漸補齊）
        last = dt.date.fromisoformat(out["d"])
        want = [last - dt.timedelta(days=i) for i in range(150, -1, -1)]
        want = [d for d in want if d.weekday() < 5 and d.isoformat() not in by][:12]
        for d in want:
            try:
                v = _margin_day(d.isoformat())
                if v:
                    by[d.isoformat()] = v
            except Exception as ex:  # noqa: BLE001
                print(f"  融資回補 {d} 失敗：{ex}")
            time.sleep(1.2)
        hist = [{"d": d, "listed_yi": by[d]} for d in sorted(by)]
        json.dump(hist, open(fn, "w", encoding="utf-8"), ensure_ascii=False)
        # 清洗計時器：近400天上市融資高峰回落>=30%首日=T0，T0+120日曆天
        win = [h for h in hist if (last - dt.date.fromisoformat(h["d"])).days <= 400]
        peak = max(win, key=lambda h: h["listed_yi"])
        drop = (out["amount_yi"] / peak["listed_yi"] - 1) * 100
        t0 = next((h["d"] for h in win if h["d"] > peak["d"]
                   and h["listed_yi"] <= peak["listed_yi"] * 0.7), None)
        timer = {"peak_d": peak["d"], "peak_yi": peak["listed_yi"],
                 "now_yi": out["amount_yi"], "now_d": out["d"], "drop_pct": round(drop, 1),
                 "trigger_yi": round(peak["listed_yi"] * 0.7, 1), "t0": t0,
                 "hist_n": len(hist), "hist_from": hist[0]["d"],
                 "anchor_total": "上市櫃合計查證錨點：2026-10上旬高峰約8,830億→12/18 5,512.19億（-37.57%，理財周刊2026-12-21）；計時器本體用上市口徑自動序列，不混算"}
        if t0:
            t0d = dt.date.fromisoformat(t0)
            timer.update({"end_d": (t0d + dt.timedelta(days=120)).isoformat(),
                          "elapsed_d": (last - t0d).days,
                          "remain_d": 120 - (last - t0d).days})
        out["timer"] = timer
        out["history"] = hist[-90:]
    except Exception as ex:  # noqa: BLE001
        print(f"  融資歷史/計時器失敗：{ex}")
    return out


def cb_snapshot(cache):
    """CB市場溫度自動計算（2026-12-21 使用者問無法算嗎→可以）：
    櫃買 OpenAPI bond_ISSBD5_data 轉(交)換債發行清單（ListingStatus=2 上櫃中）
    × 櫃買中心每日行情表（build_cb.latest_day；沒成交用參考價，2026-12-23 起優先），
    抓不到才退回 Yahoo Finance spark 逐檔最近收盤（3個月內最後一筆，.TWO）。
    回 {d, avg, median, below_pct, p25/p75/p90, below110_pct, dist[], stale30,
    risk180[], n, total, source}；覆蓋率<50% 視為失敗回 None 不編造。
    CB溫度2.0分布（鄭詩翰判底核心：<110%占比與PR75）；risk180=賣回/到期
    180天內清單（櫃買發行清單日期欄位齊全才做）。轉換價值/溢價率需現行
    轉換價（清單只有發行時轉換價、未含調整）不可靠，不做、不編造。
    歷史累積 cache/cb_history.json（不含risk180）供日後回測門檻。盤後更新。"""
    import requests, statistics, collections
    rows = []
    for _ in range(3):
        try:
            r = requests.get("https://www.tpex.org.tw/openapi/v1/bond_ISSBD5_data", headers=UA, timeout=60)
            rows = [x for x in r.json() if x.get("BondCode") and x.get("ListingStatus") == "2"]
            if rows:
                break
        except Exception:
            time.sleep(3)
    if not rows:
        return None
    codes = [x["BondCode"] for x in rows]
    vals, traded, vol, official = {}, None, None, False
    tz = dt.timezone(dt.timedelta(hours=8))
    try:
        import build_cb
        got = build_cb.latest_day()
        if got:
            ts0 = dt.datetime(got[0].year, got[0].month, got[0].day, 13, 30, tzinfo=tz).timestamp()
            vals = {c: (ts0, x[0]) for c, x in got[1].items()}
            traded = sum(x[1] for x in got[1].values()); vol = int(sum(x[2] for x in got[1].values()))
            official = True
    except Exception as ex:  # noqa: BLE001
        print(f"  櫃買每日行情表失敗，改用Yahoo：{ex}")
    for i in range(0, 0 if official else len(codes), 20):
        syms = ",".join(c + ".TWO" for c in codes[i:i + 20])
        rr = requests.get("https://query1.finance.yahoo.com/v7/finance/spark",
                          params={"symbols": syms, "range": "3mo", "interval": "1d"},
                          headers=UA, timeout=30)
        for it in (rr.json().get("spark") or {}).get("result") or []:
            resp = it.get("response") or []
            if not resp:
                continue
            ts = resp[0].get("timestamp") or []
            closes = (resp[0].get("indicators", {}).get("quote", [{}])[0].get("close") or [])
            pairs = [(t, c) for t, c in zip(ts, closes) if c]
            if pairs:
                vals[it["symbol"][:-4]] = pairs[-1]
        time.sleep(0.2)
    if len(vals) < len(codes) * 0.5:
        print(f"  CB均價覆蓋率太低 {len(vals)}/{len(codes)}，不採用")
        return None
    dates = collections.Counter(dt.datetime.fromtimestamp(t, tz).date().isoformat() for t, c in vals.values())
    v = sorted(c for t, c in vals.values())
    modal_d = dates.most_common(1)[0][0]

    def pctile(p):
        k = (len(v) - 1) * p / 100
        lo, hi = int(k), min(int(k) + 1, len(v) - 1)
        return round(v[lo] + (v[hi] - v[lo]) * (k - lo), 2)

    buckets = [("<95", 0, 95), ("95–100", 95, 100), ("100–105", 100, 105),
               ("105–110", 105, 110), ("110–120", 110, 120), ("≥120", 120, 1e18)]
    dist = [{"label": lab, "n": sum(lo <= x < hi for x in v),
             "pct": round(sum(lo <= x < hi for x in v) / len(v) * 100, 1)}
            for lab, lo, hi in buckets]
    modal = dt.date.fromisoformat(modal_d)
    stale30 = sum(1 for t, c in vals.values()
                  if (modal - dt.datetime.fromtimestamp(t, tz).date()).days > 30)
    # 賣回/到期180天清單（日期欄位來自櫃買發行清單，價格用逐檔最近收盤）
    risk = []
    for x in rows:
        for kind, field in (("賣回", "PutOptionDate"), ("到期", "MaturityDate")):
            raw = str(x.get(field) or "")
            try:
                dd = dt.datetime.strptime(raw, "%Y%m%d").date()
            except ValueError:
                continue
            if 0 <= (dd - modal).days <= 180:
                pv = vals.get(x["BondCode"])
                put = num(x.get("PutOptionPrice"))
                risk.append({"d": dd.isoformat(), "days": (dd - modal).days, "kind": kind,
                             "code": x["BondCode"], "name": x.get("ShortName") or "",
                             "price": round(pv[1], 2) if pv else None,
                             "price_d": dt.datetime.fromtimestamp(pv[0], tz).date().isoformat() if pv else None,
                             "put_price": round(put, 2) if put else None,
                             "outstanding_yi": round((num(x.get("OutstandingAmount")) or 0) / 1e8, 1)})
    risk.sort(key=lambda e: (e["d"], e["code"]))
    out = {"d": modal_d, "avg": round(statistics.mean(v), 2),
           "median": round(statistics.median(v), 2),
           "below_pct": round(sum(x < 100 for x in v) / len(v) * 100, 1),
           "p25": pctile(25), "p75": pctile(75), "p90": pctile(90),
           "below110_pct": round(sum(x < 110 for x in v) / len(v) * 100, 1),
           "dist": dist, "stale30": None if official else stale30, "traded": traded, "vol": vol, "risk180": risk[:60],
           "risk180_n": len(risk),
           "n": len(v), "total": len(v) if official else len(codes),
           "source": "櫃買中心每日行情表（沒成交用參考價）" if official else "櫃買發行清單×Yahoo逐檔最近收盤(3個月內)"}
    try:
        os.makedirs(cache, exist_ok=True)
        fn2 = os.path.join(cache, "cb_history.json")
        hist = json.load(open(fn2, encoding="utf-8")) if os.path.exists(fn2) else []
        hist = [h for h in hist if h.get("d") != out["d"]] + [{k: v for k, v in out.items() if k not in ("history", "risk180")}]
        json.dump(sorted(hist, key=lambda h: h["d"]), open(fn2, "w", encoding="utf-8"), ensure_ascii=False)
        out["history"] = sorted(hist, key=lambda h: h["d"])[-60:]
    except Exception as ex:  # noqa: BLE001
        print(f"  CB歷史累積失敗：{ex}")
    return out


def otc_rs_snapshot(cache):
    """櫃買相對強弱四格（鄭詩翰，⑨CB頁）：櫃買vs87MA × 加權vs87MA + RS60。
    櫃買指數公開長歷史不足（Yahoo ^TWOII 無資料、櫃買OpenAPI只回當月），
    用元大富櫃50 ETF 006201.TWO 當櫃買代理（明標代理、非櫃買指數本身），
    加權用 Yahoo ^TWII，15年日K對齊。回測2016起四格狀態後20/60日加權報酬、
    背離首日、RS60分桶（重疊樣本）。抓不到用 cache/otc_rs.json 上次結果標stale。"""
    import requests, statistics
    fn = os.path.join(cache, "otc_rs.json")
    try:
        def yahoo(sym):
            r = requests.get(f"https://query1.finance.yahoo.com/v8/finance/chart/{sym}"
                             "?range=15y&interval=1d", headers=UA, timeout=30)
            r.raise_for_status()
            res = r.json()["chart"]["result"][0]
            ts, q = res["timestamp"], res["indicators"]["quote"][0]
            off = res["meta"].get("gmtoffset", 0)
            return {dt.datetime.fromtimestamp(t + off, dt.timezone.utc).date().isoformat(): q["close"][i]
                    for i, t in enumerate(ts) if q["close"][i]}
        otc, tw = yahoo("006201.TWO"), yahoo("%5ETWII")
        # Yahoo 指數/ETF 收盤常落後一天（2026-12-21 為 null），用櫃買/證交所官方最新收盤補齊
        try:
            rows = requests.get("https://www.tpex.org.tw/openapi/v1/tpex_mainboard_daily_close_quotes",
                                headers=UA, timeout=60).json()
            row = next(x for x in rows if x.get("SecuritiesCompanyCode") == "006201")
            rd = str(row["Date"]); d = f"{int(rd[:3]) + 1911}-{rd[3:5]}-{rd[5:7]}"
            if num(row.get("Close")): otc[d] = num(row["Close"])
        except Exception as ex:  # noqa: BLE001
            print(f"  006201官方補值失敗：{ex}")
        try:
            today = dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).date()
            for x in taiex(cache, today.replace(day=1), today):
                tw[x["d"]] = x["v"]
        except Exception as ex:  # noqa: BLE001
            print(f"  加權官方補值失敗：{ex}")
        dates = sorted(set(otc) & set(tw))
        if len(dates) < 400:
            raise ValueError(f"對齊樣本太少 {len(dates)}")
        O = [otc[d] for d in dates]
        T = [tw[d] for d in dates]
        ma = lambda a, i: sum(a[i - 86:i + 1]) / 87 if i >= 86 else None
        states = [None if i < 86 else (O[i] >= ma(O, i), T[i] >= ma(T, i))
                  for i in range(len(dates))]
        keys = {(True, True): "both_up", (False, True): "divergence",
                (True, False): "otc_up_tw_down", (False, False): "both_down"}

        def fwd(idxs, h):
            rs = [T[i + h] / T[i] - 1 for i in idxs if i + h < len(dates)]
            if not rs:
                return None
            return {"n": len(rs), "win": round(sum(r > 0 for r in rs) / len(rs) * 100, 1),
                    "avg": round(statistics.mean(rs) * 100, 2)}
        bt = {}
        base = [i for i, d in enumerate(dates) if d >= "2016-01-01"]
        bt["base"] = {"d20": fwd(base, 20), "d60": fwd(base, 60)}
        for st, key in keys.items():
            idxs = [i for i in base if states[i] == st]
            bt[key] = {"d20": fwd(idxs, 20), "d60": fwd(idxs, 60), "days": len(idxs)}
        first = [i for i in base if states[i] == (False, True) and states[i - 1] != (False, True)]
        bt["divergence_first"] = {"d20": fwd(first, 20), "d60": fwd(first, 60)}
        rs60 = lambda i: ((O[i] / O[i - 60]) / (T[i] / T[i - 60]) - 1) * 100
        bt["rs60_buckets"] = []
        for lab, lo, hi in (("<-10%", -999, -10), ("-10~-5%", -10, -5), ("-5~0%", -5, 0),
                            ("0~5%", 0, 5), (">=5%", 5, 999)):
            idxs = [i for i in base if i >= 60 and lo <= rs60(i) < hi]
            bt["rs60_buckets"].append({"label": lab, "d60": fwd(idxs, 60)})
        i = len(dates) - 1
        streak = 1
        while i - streak >= 0 and states[i - streak] == states[i]:
            streak += 1
        out = {"d": dates[i], "state": keys[states[i]], "streak": streak,
               "since": dates[i - streak + 1],
               "otc_close": round(O[i], 2), "otc_ma87": round(ma(O, i), 2),
               "otc_dist_pct": round((O[i] / ma(O, i) - 1) * 100, 1),
               "tw_close": round(T[i], 1), "tw_ma87": round(ma(T, i), 1),
               "tw_dist_pct": round((T[i] / ma(T, i) - 1) * 100, 1),
               "rs60": round(rs60(i), 1),
               "otc60_pct": round((O[i] / O[i - 60] - 1) * 100, 1),
               "tw60_pct": round((T[i] / T[i - 60] - 1) * 100, 1),
               "sample": {"from": dates[0], "to": dates[i], "n": len(dates),
                          "bt_from": "2016-01-01"},
               "backtest": bt,
               "source": "櫃買代理006201.TWO(元大富櫃50)×加權^TWII，Yahoo 15年日K；非櫃買指數本身"}
        os.makedirs(cache, exist_ok=True)
        json.dump(out, open(fn, "w", encoding="utf-8"), ensure_ascii=False)
        return out
    except Exception as ex:  # noqa: BLE001
        print(f"  櫃買相對強弱失敗：{ex}")
        if os.path.exists(fn):
            old = json.load(open(fn, encoding="utf-8"))
            old["stale"] = True
            return old
        return None



def chips_snapshot(cache, dates):
    """最近兩個交易日的盤後籌碼快訊（供前端算日增減）。"""
    return [chips_day(cache, d) for d in dates[-2:]] if dates else []


def oi_card_svg(c, m, out):
    """每日 OI 籌碼圖卡存檔（2026-12-22 使用者同意）：盤後排程自動產
    docs/data/oi-card.svg，與 T 字表同源（chain rows 的 c.oi/p.oi）。
    籌碼偏薄（合計<5000口或最大牆<500口）誠實標牆未成形，不硬湊支撐壓力。
    回測牆不比同距離普通價位更擋得住（⑦準確度✗），只當位置地圖，不進燈號。"""
    import html as _h
    if not c or not c.get("rows"):
        return
    spot = (c.get("underlying") or {}).get("price")
    rows = [r for r in c["rows"] if spot is None or abs(r["k"] - spot) <= 2000]
    rows.sort(key=lambda r: -r["k"])
    tot_c = sum((r.get("c") or {}).get("oi") or 0 for r in rows)
    tot_p = sum((r.get("p") or {}).get("oi") or 0 for r in rows)
    wall_c = max((r for r in rows if spot is None or r["k"] >= spot),
                 key=lambda r: (r.get("c") or {}).get("oi") or 0, default=None)
    wall_p = max((r for r in rows if spot is None or r["k"] <= spot),
                 key=lambda r: (r.get("p") or {}).get("oi") or 0, default=None)
    thin = (tot_c + tot_p) < 5000 or max((wall_c or {}).get("c", {}).get("oi") or 0,
                                          (wall_p or {}).get("p", {}).get("oi") or 0) < 500
    # 第一壓力/第一支撐（2026-12-22 使用者要求雙層標示）：由現價往外第一個
    # OI 達最大牆 50% 的履約價；最近一檔太薄就往外找。最大牆定義不變。
    # 與 docs/js/oicard.js 同門檻（50%）。
    first_c = next((r for r in sorted(rows, key=lambda r: r["k"])
                    if (spot is None or r["k"] >= spot)
                    and ((r.get("c") or {}).get("oi") or 0) >= ((wall_c or {}).get("c", {}).get("oi") or 0) * 0.5),
                   wall_c) if wall_c else None
    first_p = next((r for r in sorted(rows, key=lambda r: -r["k"])
                    if (spot is None or r["k"] <= spot)
                    and ((r.get("p") or {}).get("oi") or 0) >= ((wall_p or {}).get("p", {}).get("oi") or 0) * 0.5),
                   wall_p) if wall_p else None
    pcr = [x for x in m.get("pcr") or [] if x.get("oi") is not None]
    inst = [x for x in m.get("inst_fut") or [] if x.get("foreign") is not None]
    tx = [x for x in m.get("taiex") or [] if x.get("v")]
    basis = (spot - tx[-1]["v"]) if spot is not None and tx else None
    fmt = lambda v: "–" if v is None else f"{round(v):,}"
    sgn = lambda v: "–" if v is None else ("+" if v > 0 else "") + fmt(v)
    W, row_h, top = 1080, 30, 478
    max_oi = max([1] + [max((r.get("c") or {}).get("oi") or 0, (r.get("p") or {}).get("oi") or 0) for r in rows])
    e = []  # svg 開頭與背景等圖高算完（判讀換行行數）再 insert 到最前面
    t = lambda x, y, s, size=29, fill="#f0e7e4", weight=400, anchor="start": e.append(
        f'<text x="{x}" y="{y}" font-size="{size}" fill="{fill}" font-weight="{weight}" text-anchor="{anchor}">{_h.escape(str(s))}</text>')
    date_txt = c.get("data_date") or (c.get("updated") or "")[:10]
    t(48, 72, "台指選擇權 OI 籌碼圖卡", 52, "#f7f1ee", 700)
    t(48, 130, f"{c.get('expiry','')}　資料日 {date_txt}", 30, "#c9bab6")
    chg = (c.get("underlying") or {}).get("change")
    t(48, 190, f"台指期 {fmt(spot)}" + (f"（{sgn(chg)}）" if chg is not None else ""), 40, "#f5c518", 700)
    chain_pcr = tot_p / tot_c * 100 if tot_c else None
    t(48, 246, f"正價差 {sgn(basis) + ' 點' if basis is not None else '–'}　PCR全市場 {fmt(pcr[-1]['oi']) + '%' if pcr else '–'}／本合約±2000自算 {fmt(chain_pcr) + '%' if chain_pcr is not None else '–'}　加權 {fmt(tx[-1]['v']) if tx else '–'}", 26)
    t(48, 296, f"外資淨部位 {sgn(inst[-1]['foreign']) + ' 口' if inst else '–'}　Call OI {fmt(tot_c)}／Put OI {fmt(tot_p)}")
    pct = lambda k: f"{(k / spot - 1) * 100:+.2f}%" if spot and k else "–"
    if thin:
        t(48, 352, "⚠ 籌碼偏薄、牆未成形，不硬湊第一壓力/支撐", 27, "#ff8a3d", 700)
    else:
        t(48, 352, (f"第一壓力＝最大Call牆 {fmt(wall_c['k'])}（{fmt(wall_c['c'].get('oi'))}口，{pct(wall_c['k'])}）"
                    if first_c["k"] == wall_c["k"] else
                    f"第一壓力 {fmt(first_c['k'])}（{fmt(first_c['c'].get('oi'))}口，{pct(first_c['k'])}）　最大Call牆 {fmt(wall_c['k'])}（{fmt(wall_c['c'].get('oi'))}口，{pct(wall_c['k'])}）"),
          27, "#ff8a3d", 700)
        t(48, 400, (f"第一支撐＝最大Put牆 {fmt(wall_p['k'])}（{fmt(wall_p['p'].get('oi'))}口，{pct(wall_p['k'])}）"
                    if first_p["k"] == wall_p["k"] else
                    f"第一支撐 {fmt(first_p['k'])}（{fmt(first_p['p'].get('oi'))}口，{pct(first_p['k'])}）　最大Put牆 {fmt(wall_p['k'])}（{fmt(wall_p['p'].get('oi'))}口，{pct(wall_p['k'])}）"),
          27, "#4be38f", 700)
    t(48, 448, "左紅Call右綠Put　橘框最大Call牆　粉虛框第一壓力　綠框最大Put牆　青虛框第一支撐　黃底現價", 23, "#c9bab6")
    cx = W // 2
    for i, r in enumerate(rows):
        y = top + i * row_h
        is_spot = spot is not None and r["k"] == min(rows, key=lambda r2: abs(r2["k"] - spot))["k"]
        if is_spot:
            e.append(f'<rect x="24" y="{y}" width="{W-48}" height="{row_h}" fill="rgba(245,197,24,.18)"/>')
        t(cx, y + 21, fmt(r["k"]), 24, "#f5c518" if is_spot else "#e8dcd8", 700 if is_spot else 400, "middle")
        coi = (r.get("c") or {}).get("oi") or 0
        poi = (r.get("p") or {}).get("oi") or 0
        cw, pw = coi / max_oi * 280, poi / max_oi * 280
        e.append(f'<rect x="{cx-90-cw:.0f}" y="{y+5}" width="{cw:.0f}" height="{row_h-10}" fill="#ff4d4f"/>')
        e.append(f'<rect x="{cx+90}" y="{y+5}" width="{pw:.0f}" height="{row_h-10}" fill="#35d07f"/>')
        if coi:
            t(cx - 96 - cw, y + 21, fmt(coi), 22, "#ffb3b4", 400, "end")
        if poi:
            t(cx + 96 + pw, y + 21, fmt(poi), 22, "#a9ecc6")
        if not thin:
            if first_c and r["k"] == first_c["k"] and r["k"] != (wall_c or {}).get("k"):
                e.append(f'<rect x="24" y="{y+2}" width="{W-48}" height="{row_h-4}" fill="none" stroke="#ff5da2" stroke-width="3" stroke-dasharray="10 6"/>')
            if first_p and r["k"] == first_p["k"] and r["k"] != (wall_p or {}).get("k"):
                e.append(f'<rect x="24" y="{y+2}" width="{W-48}" height="{row_h-4}" fill="none" stroke="#2dd4bf" stroke-width="3" stroke-dasharray="10 6"/>')
            if (wall_c and r["k"] == wall_c["k"]) or (wall_p and r["k"] == wall_p["k"]):
                col = "#ff8a3d" if wall_c and r["k"] == wall_c["k"] else "#4be38f"
                e.append(f'<rect x="24" y="{y+2}" width="{W-48}" height="{row_h-4}" fill="none" stroke="{col}" stroke-width="3"/>')
    fy = top + len(rows) * row_h + 60
    # 對行情判斷白話（2026-12-22 使用者要求圖卡加解釋）：與 oicard.js judge() 同邏輯
    if thin:
        verdict = ("目前對行情判斷【中性・無判斷】：籌碼偏薄、牆未成形，未平倉合計 " + fmt(tot_c + tot_p) +
                   " 口太少，最大 OI 先不要當支撐壓力；等累積幾天、牆變厚再判。")
    else:
        cw, pw = wall_c["k"], wall_p["k"]
        fc, fp = first_c["k"], first_p["k"]
        dc = (cw / spot - 1) * 100 if spot else None
        dp = (spot / pw - 1) * 100 if spot else None
        dfc = (fc / spot - 1) * 100 if spot else None
        dfp = (spot / fp - 1) * 100 if spot else None
        score, reasons = 0, []
        if dc is not None and dp is not None:
            # 計分維持原最大牆距離邏輯不變；第一壓力/支撐只補近端攻防說明
            if dp < 1.5:
                score += 1; reasons.append(f"現價貼近最大 Put 牆 {fmt(pw)}（只高 {dp:.2f}%），下方有緩衝、跌破防加速")
            elif dc < 1.5:
                score -= 1; reasons.append(f"現價貼近最大 Call 牆 {fmt(cw)}（只差 {dc:.2f}%），上方壓力近、追高賠率差")
            else:
                reasons.append(f"現價在兩道最大牆中間（距最大 Call 牆 {fmt(cw)} 還有 {dc:.2f}%、高於最大 Put 牆 {fmt(pw)} {dp:.2f}%），牆只給區間")
            if fc != cw:
                reasons.append(f"但第一壓力 {fmt(fc)} 只差 {dfc:.2f}% 就碰到，先看站不站得上它、站穩才輪到最大牆 {fmt(cw)}")
            if fp != pw:
                reasons.append(f"第一支撐 {fmt(fp)} 在下方 {dfp:.2f}%，跌破它先轉弱、最大支撐牆 {fmt(pw)} 是下一道")
        pv = pcr[-1]["oi"] if pcr else None
        if pv is not None:
            if pv >= 110:
                score += 1; reasons.append(f"PCR(OI全市場) {fmt(pv)}% 偏高＝賣Put多、下方有人撐偏多（台灣慣例2026-12-28回測定版）；本合約±2000自算PCR {fmt(chain_pcr)}%不同口徑僅並列不計分")
            elif pv <= 90:
                score -= 1; reasons.append(f"PCR(OI全市場) {fmt(pv)}% 偏低＝賣Put撐盤少偏空警戒（台灣慣例）；本合約±2000自算PCR {fmt(chain_pcr)}%不同口徑僅並列不計分")
            else:
                reasons.append(f"PCR(OI全市場) {fmt(pv)}% 中性（90~110）；本合約±2000自算PCR {fmt(chain_pcr)}%不同口徑僅並列")
        if basis is not None:
            if basis > 50:
                score += 1; reasons.append(f"正價差 +{fmt(basis)} 點，短線買盤積極")
            elif basis < -50:
                score -= 1; reasons.append(f"逆價差 {fmt(basis)} 點，短線偏保守")
            else:
                reasons.append(f"正逆價差 {sgn(basis)} 點接近平水")
        if inst:
            f = inst[-1]["foreign"]
            if f < -60000:
                score -= 1; reasons.append(f"外資淨空 {fmt(-f)} 口偏大，避險未退（也是回補燃料）")
            elif f > 0:
                score += 1; reasons.append(f"外資淨多 {fmt(f)} 口，法人站多方")
            else:
                reasons.append(f"外資淨空 {fmt(-f)} 口不極端")
        bias = "偏多" if score >= 2 else "偏空" if score <= -2 else "中性偏多" if score == 1 else "中性偏空" if score == -1 else "中性"
        flip_up = (f"轉強分兩層：收盤先站上第一壓力 {fmt(fc)} 守住才算突破第一道，再站上最大 Call 牆 {fmt(cw)} 壓力才解除"
                   if fc != cw else f"轉強：收盤站上第一壓力＝最大 Call 牆 {fmt(cw)} 守住，壓力解除")
        flip_dn = (f"轉弱分兩層：收盤跌破第一支撐 {fmt(fp)} 先轉弱，再跌破最大 Put 牆 {fmt(pw)} 緩衝失效防加速"
                   if fp != pw else f"轉弱：收盤跌破第一支撐＝最大 Put 牆 {fmt(pw)}，緩衝失效防加速")
        verdict = (f"目前對行情判斷【{bias}】（結算前短線區間）：" + "；".join(reasons) +
                   f"。{flip_up}；{flip_dn}。")
    verdict += ("解釋：未平倉(OI)＝還沒平倉的合約口數，柱越長部位堆越多；最大Call牆=上方Call最多處、"
                "最大Put牆=下方Put最多處，第一壓力/第一支撐=由現價往外第一個OI達最大牆一半(50%)的價位，"
                "是先碰到的攻防、最大牆是最厚的一道，要分開看；但牆只是部位堆積區、不知道買賣方，不保證撐壓；2019年起回測，壓力牆守住56.3%對普通價位55.8%、支撐牆59.0%對57.3%，差距未達顯著（⑦準確度✗），只當位置地圖、不可單靠牆放空或接多。"
                "PCR全市場含所有月份、與本合約±2000自算不同口徑；PCR高(≥110)=下方有人撐偏多、低(≤90)=撐盤少偏空（台灣慣例回測定版，單獨無進場邊際）；正價差正=積極、逆=保守；外資淨空大是壓抑也是回補燃料。")
    # 手機放大看得清：28px、每行約34字自動換行；行距只算一次，
    # 圖高依判讀＋頁尾實際換行行數動態計算（2026-12-22 修下方文字被切/壓頁尾）
    txt = "白話判讀：" + verdict
    lines = [txt[i:i + 34] for i in range(0, len(txt), 34)]
    foot = ["做什麼用：看籌碼堆在哪判斷支撐壓力區；看多久：結算前這幾天。不進燈號、非買賣建議。",
            f"來源：{c.get('source','期交所盤後資料')}；更新 {c.get('updated', date_txt)}；與 T 字表同源。"]
    foot_lines = [s[i:i + 42] for s in foot for i in range(0, len(s), 42)]
    last_y = fy + (len(lines) - 1) * 40
    foot_y = last_y + 58
    H = foot_y + (len(foot_lines) - 1) * 34 + 40
    e.insert(0, f'<rect width="{W}" height="{H}" fill="#171214"/>')
    e.insert(0, f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" font-family="Noto Sans TC,sans-serif">')
    for i, line in enumerate(lines):
        t(48, fy + i * 40, line, 28)
    for i, line in enumerate(foot_lines):
        t(48, foot_y + i * 34, line, 23, "#c9bab6")
    e.append("</svg>")
    fn = os.path.join(out, "oi-card.svg")
    txt = "\n".join(e)
    old = open(fn, encoding="utf-8").read() if os.path.exists(fn) else None
    if old != txt:
        with open(fn, "w", encoding="utf-8") as f:
            f.write(txt)
        print("  OI 圖卡已更新", fn)



def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--days", type=int, default=400)
    ap.add_argument("--cache", default="cache")
    ap.add_argument("--out", default="docs/data")
    a = ap.parse_args()
    today = dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).date()
    start = today - dt.timedelta(days=a.days)
    q = lambda s, e: {"queryStartDate": f"{s:%Y/%m/%d}", "queryEndDate": f"{e:%Y/%m/%d}"}

    print("台指期日 K")
    K = kline(monthly("fut_TX", "/cht/3/futDataDown", lambda s, e: {"down_type": "1", "commodity_id": "TX", "commodity_id2": "", **q(s, e)}, start, today, a.cache, today, must="契約"))
    print("三大法人期貨")
    F = inst_fut(monthly("inst_TXF", "/cht/3/futContractsDateDown", lambda s, e: {**q(s, e), "commodityId": "TXF"}, start, today, a.cache, today, must="身份別"))
    print("P/C 比")
    P = pcr(monthly("pcr", "/cht/3/pcRatioDown", q, start, today, a.cache, today, must="比率"))
    print("台指 VIX")
    V = vix(a.cache, today)
    print("加權指數（證交所）")
    try:
        T = taiex(a.cache, start, today)
    except Exception as ex:  # noqa: BLE001
        print(f"  加權指數失敗：{ex}")
        T = []
    print("上市成交金額（證交所 FMTQIK）")
    try:
        TO = turnover(a.cache, today)
    except Exception as ex:  # noqa: BLE001
        print(f"  上市成交金額失敗：{ex}")
        TO = []
    O = opt_oi(a.cache)
    print("盤後籌碼快訊（三大法人現貨/最大OI/近月PCR/十大交易人）")
    try:
        CH = chips_snapshot(a.cache, [x["d"] for x in K])
    except Exception as ex:  # noqa: BLE001
        print(f"  盤後籌碼快訊失敗：{ex}")
        CH = []
    print("融資餘額（證交所 MI_MARGN）")
    try:
        MG = margin_snapshot([x["d"] for x in K], a.cache)
    except Exception as ex:  # noqa: BLE001
        print(f"  融資餘額失敗：{ex}")
        MG = None
    print("CB市場溫度（櫃買每日行情表；備援Yahoo）")
    try:
        CB = cb_snapshot(a.cache)
    except Exception as ex:  # noqa: BLE001
        print(f"  CB均價失敗：{ex}")
        CB = None
    print("櫃買相對強弱（006201代理×加權87MA四格）")
    try:
        RS = otc_rs_snapshot(a.cache)
    except Exception as ex:  # noqa: BLE001
        print(f"  櫃買相對強弱失敗：{ex}")
        RS = None
    print("小台散戶比＋賣方壓（二哥不接刀代理）")
    try:
        monthly("fut_MTX", "/cht/3/futDataDown", lambda s, e: {"down_type": "1", "commodity_id": "MTX", "commodity_id2": "", **q(s, e)}, start, today, a.cache, today, must="契約")
        monthly("inst_MXF", "/cht/3/futContractsDateDown", lambda s, e: {**q(s, e), "commodityId": "MXF"}, start, today, a.cache, today, must="身份別")
        EG = erge(a.cache)
    except Exception as ex:  # noqa: BLE001
        print(f"  二哥不接刀代理失敗：{ex}")
        EG = None
    print("haruto11d 代理 A/B（觀察層）")
    try:
        monthly("inst_TXF", "/cht/3/futContractsDateDown", lambda s, e: {**q(s, e), "commodityId": "TXF"}, start, today, a.cache, today, must="身份別")
        HR = haruto(a.cache)
    except Exception as ex:  # noqa: BLE001
        print(f"  haruto11d 代理失敗：{ex}")
        HR = None
    if not K:
        raise SystemExit("沒有抓到台指期日 K，可能是期交所網站異常，這次不更新")

    flag = lambda x: "taifex" if x else "demo"
    m = {
        "source": "期交所公開資料", "updated": dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).isoformat(timespec="seconds"),
        "kline": K, "inst_fut": F, "pcr": P, "inst_opt": inst_opt(a.cache), "vix": V, "bias": bias(a.cache),
        "opt_oi": O[-a.days:], "linhou": linhou(a.cache), "erge": EG, "haruto": HR, "taiex": T, "turnover": TO, "chips": CH, "margin": MG, "cb": CB, "otc_rs": RS,
        "flags": {"kline": flag(K), "inst_fut": flag(F), "pcr": flag(P), "inst_opt": "taifex", "vix": flag(V), "opt_oi": flag(O), "taiex": "twse" if T else "demo", "turnover": "twse" if TO else "demo", "chips": "taifex+twse" if CH else "demo", "margin": "twse" if MG else "demo", "cb": "tpex+yahoo" if CB else "demo", "otc_rs": "yahoo-proxy" if RS else "demo", "account": "demo"},
    }
    write_if_changed(os.path.join(a.out, "market.json"), m)

    print("T 字報價（盤後）")
    last = K[-1]
    under = {"name": f"台指期近月（{last['m'][4:]}月）", "price": last["c"], "change": last.get("chg")}
    c = chain(last["d"], under)
    if c:
        write_if_changed(os.path.join(a.out, "chain.json"), c)
        try:
            oi_card_svg(c, m, a.out)
        except Exception as ex:  # noqa: BLE001
            print(f"  OI 圖卡失敗：{ex}")
    else:
        print("  沒有抓到選擇權行情，沿用上次的 chain.json")
    # 個股/族群盤後（stocks.json）：workflow 未排 build_stocks，掛在這裡每日一起更新，避免日期停滯
    try:
        import subprocess, sys
        print("個股族群盤後（build_stocks）")
        subprocess.run([sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), "build_stocks.py"),
                        "--out", a.out], check=True, timeout=600)
    except Exception as ex:  # noqa: BLE001
        print(f"  build_stocks 失敗（沿用上次 stocks.json）：{ex}")


if __name__ == "__main__":
    main()
