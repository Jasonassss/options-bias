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
    return {
        "source": f"期交所盤後資料（{date} 日盤，價格用結算價）", "data_date": date, "eod": True, "demo": False,
        "updated": dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).isoformat(timespec="seconds"),
        "product": "TXO", "code": code, "expiry": exp_label(code, ed), "expiry_date": ed.isoformat(),
        "multiplier": 50, "step": gaps[0] if gaps else 50, "underlying": under,
        "expiries": [{"code": c, "date": f"{x[:4]}-{x[4:6]}-{x[6:]}"} for x, c in others],
        "rows": [{"k": intish(k), "c": strikes[k]["c"], "p": strikes[k]["p"]} for k in ks],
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


def margin_snapshot(dates):
    """融資餘額（證交所 MI_MARGN 信用交易統計，上市）：最近一個有資料的交易日。
    回 {d, amount_yi（融資金額億元）, prev_yi, chg_yi, units}；抓不到回 None，不編造。
    供②K線頁融資四象限（鄭詩翰社團深挖，待驗證）。"""
    import requests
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
                        prev, today = num(row[4]) / 1e5, num(row[5]) / 1e5  # 仟元→億元
                        return {"d": date, "amount_yi": round(today, 1), "prev_yi": round(prev, 1),
                                "chg_yi": round(today - prev, 1), "source": "twse MI_MARGN"}
            time.sleep(2.5)
        except Exception as ex:  # noqa: BLE001
            print(f"  融資餘額 {date} 失敗：{ex}")
    return None


def cb_snapshot(cache):
    """CB市場溫度自動計算（2026-12-21 使用者問無法算嗎→可以）：
    櫃買 OpenAPI bond_ISSBD5_data 轉(交)換債發行清單（ListingStatus=2 上櫃中）
    × Yahoo Finance spark 批次逐檔最近收盤（3個月內最後一筆，.TWO）。
    回 {d, avg, median, below_pct, n, total, source}；覆蓋率<50% 視為失敗回 None 不編造。
    歷史累積 cache/cb_history.json 供日後回測門檻。盤後每日管線更新，非盤中即時。"""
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
    vals = {}
    for i in range(0, len(codes), 20):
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
    tz = dt.timezone(dt.timedelta(hours=8))
    dates = collections.Counter(dt.datetime.fromtimestamp(t, tz).date().isoformat() for t, c in vals.values())
    v = [c for t, c in vals.values()]
    out = {"d": dates.most_common(1)[0][0], "avg": round(statistics.mean(v), 2),
           "median": round(statistics.median(v), 2),
           "below_pct": round(sum(x < 100 for x in v) / len(v) * 100, 1),
           "n": len(v), "total": len(codes),
           "source": "櫃買發行清單×Yahoo逐檔最近收盤(3個月內)"}
    try:
        os.makedirs(cache, exist_ok=True)
        fn2 = os.path.join(cache, "cb_history.json")
        hist = json.load(open(fn2, encoding="utf-8")) if os.path.exists(fn2) else []
        hist = [h for h in hist if h.get("d") != out["d"]] + [{k: v for k, v in out.items() if k != "history"}]
        json.dump(sorted(hist, key=lambda h: h["d"]), open(fn2, "w", encoding="utf-8"), ensure_ascii=False)
        out["history"] = sorted(hist, key=lambda h: h["d"])[-60:]
    except Exception as ex:  # noqa: BLE001
        print(f"  CB歷史累積失敗：{ex}")
    return out


def chips_snapshot(cache, dates):
    """最近兩個交易日的盤後籌碼快訊（供前端算日增減）。"""
    return [chips_day(cache, d) for d in dates[-2:]] if dates else []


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
        MG = margin_snapshot([x["d"] for x in K])
    except Exception as ex:  # noqa: BLE001
        print(f"  融資餘額失敗：{ex}")
        MG = None
    print("CB市場溫度（櫃買清單×Yahoo逐檔收盤）")
    try:
        CB = cb_snapshot(a.cache)
    except Exception as ex:  # noqa: BLE001
        print(f"  CB均價失敗：{ex}")
        CB = None
    if not K:
        raise SystemExit("沒有抓到台指期日 K，可能是期交所網站異常，這次不更新")

    flag = lambda x: "taifex" if x else "demo"
    m = {
        "source": "期交所公開資料", "updated": dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).isoformat(timespec="seconds"),
        "kline": K, "inst_fut": F, "pcr": P, "inst_opt": inst_opt(a.cache), "vix": V, "bias": bias(a.cache),
        "opt_oi": O[-a.days:], "taiex": T, "turnover": TO, "chips": CH, "margin": MG, "cb": CB,
        "flags": {"kline": flag(K), "inst_fut": flag(F), "pcr": flag(P), "inst_opt": "taifex", "vix": flag(V), "opt_oi": flag(O), "taiex": "twse" if T else "demo", "turnover": "twse" if TO else "demo", "chips": "taifex+twse" if CH else "demo", "margin": "twse" if MG else "demo", "cb": "tpex+yahoo" if CB else "demo", "account": "demo"},
    }
    write_if_changed(os.path.join(a.out, "market.json"), m)

    print("T 字報價（盤後）")
    last = K[-1]
    under = {"name": f"台指期近月（{last['m'][4:]}月）", "price": last["c"], "change": last.get("chg")}
    c = chain(last["d"], under)
    if c:
        write_if_changed(os.path.join(a.out, "chain.json"), c)
    else:
        print("  沒有抓到選擇權行情，沿用上次的 chain.json")


if __name__ == "__main__":
    main()
