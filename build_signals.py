"""轉折警示：把回測過、確定有用（或有條件有用）的策略，每天盤後算一次，輸出 docs/data/signals.json。

用到的資料：
  - docs/data/market.json（build_market.py 產生）：加權指數 taiex、台指 VIX vix、外資選擇權未平倉 opt_oi
  - 外資現貨買賣超：FinMind 公開 API（抓不到就略過這一條）

每條策略的歷史回測數字寫在 STRATS 裡，來源與驗證方式見 STRATEGIES.md。
同一套 compute() 也拿來跑 2010 年以來的歷史資料驗證（--validate）。
盤後更新管線：update.yml 排程偶爾延遲未跑時，15:20 盤後檢查會以 push 觸發同一管線重跑，確認資料日期進站才結案（2026-12-28、2026-12-29、2026-12-30、2026-12-31 實例）。
"""
import argparse, datetime as dt, json, os, sys, time

STRATS = {
    "vix_div": {
        "cycle": "long", "kind": "bottom", "title": "台指 VIX 背離（低點可能接近）",
        "rule": "加權指數收盤跌破前一波低點（往回 5～40 天內的最低收盤），而且是近 20 天新低；但台指 VIX 比前一波低點時的高點至少低 10%。",
        "plain": "指數還在破底，恐慌指數卻沒有跟著創高，代表賣壓已經不像上次那麼慌。",
        "stats": "2010–2026 共 10 次：60 天後上漲 90%、平均 +6.0%（平常 67%、+2.9%）。5～20 天內跟平常差不多，不是馬上止跌。",
        "horizon": "1～3 個月", "grade": "B",
    },
    "fsell": {
        "cycle": "long", "kind": "bottom", "title": "外資現貨賣超創一年最大（恐慌賣壓）",
        "rule": "外資當天現貨賣超金額是近 250 個交易日最大。",
        "plain": "外資一口氣倒貨，常是情緒最差的時候；短線可能還會跌，但 3 個月後多半比較高。",
        "stats": "2010–2026 共 17 次：60 天後上漲 81%、平均 +8.2%（平常 68%、+3.5%）；但 20 天內再跌 5% 以上的機率 29%（平常 19%），短線常常還沒到底。",
        "horizon": "1～3 個月", "grade": "B-",
    },
    "opt_put": {
        "cycle": "short", "kind": "bottom", "title": "外資賣權淨未平倉轉負且再減",
        "rule": "外資臺指選擇權 Put 淨未平倉 < 0 且比前一天更少（避開月結算當天與隔天）；Call 淨未平倉同時增加算加強。",
        "plain": "外資在賣 Put（等於押不會大跌）、同時加碼 Call，短線偏多。",
        "stats": "2024–2026 條件成立日 T+5 上漲 70%、平均 +1.3%（同期平常 62%、+0.6%）。只有約 10 段獨立事件，樣本少。",
        "horizon": "1 週", "grade": "C",
    },
    "retail_short": {
        "cycle": "short", "kind": "bottom", "title": "小台散戶多空比偏空到極端",
        "rule": "小台指散戶淨部位（＝ −三大法人淨未平倉 ÷ 全市場未平倉）落在近 250 天最低的 20%。",
        "plain": "散戶一面倒做空時，反向來看常是低點附近；散戶一面倒做多時則沒有參考價值。",
        "stats": "2024–2026：之後 20 天上漲 76%、平均 +4.6%（同期平常 66%、+2.1%）。散戶極端偏多時跟平常一樣，不能當高點訊號。只有 3 年資料。",
        "horizon": "2～4 週", "grade": "C",
    },
    "deep_dd": {
        "cycle": "long", "kind": "bottom", "title": "大回檔區（離一年高點跌 25% 以上）",
        "rule": "加權指數收盤比近 250 個交易日的最高收盤低 25% 以上。",
        "plain": "台股近年幾次大回檔多在 25～32% 止跌（2011、2015、2020、2022、2025），但 2000、2002、2008 都跌到 40～57%。進這個區間代表長線勝率提高，不代表馬上見底。",
        "stats": "1997 年以來第一次進入的 11 次：1 年後上漲 70%、平均 +21.8%（中位 +10.9%；平常 67%、+8.6%）；但之後一年內再跌的中位數 −8%、最慘 −46%。",
        "horizon": "半年～1 年", "grade": "C",
    },
    "weekly_turn": {
        "cycle": "short", "kind": "bottom", "title": "跌深後週 K 止跌",
        "rule": "加權從一年高點跌超過 20%，而且這週收盤站上前一週最高，或收出長下影線（下影線佔整週振幅一半以上、收盤不低於開盤）。",
        "plain": "跌深之後，週線第一次出現明顯的止跌型態。",
        "stats": "2005–2026（只算跌 20% 以上的期間）共 8 次：20 天後上漲 88%、+3.3%；60 天後 62%、+7.5%（同期間任意一天 60 天後 72%、+5.9%）。短線比較準，樣本很少。",
        "horizon": "2～4 週", "grade": "C",
    },
    "usd_weak": {
        "cycle": "long", "kind": "bottom", "title": "跌深後美元轉弱",
        "rule": "加權從一年高點跌超過 20%，而且台幣 20 天內升值超過 1%，或美元指數由上往下跌破 50 日線。",
        "plain": "國際資金回流新興市場的跡象，常出現在大跌之後的低點附近。",
        "stats": "2005–2026（只算跌 20% 以上的期間）共 10 次：20 天後上漲 70%、+5.4%；60 天後 90%、+10.5%（同期間任意一天 72%、+5.9%）。樣本很少。",
        "horizon": "1～3 個月", "grade": "C",
    },
    "trend_up": {
        "cycle": "short", "kind": "bottom", "title": "突破下降趨勢線（年線之上）",
        "rule": "收盤站上由兩個遞減高點連成的下降壓力線，而且指數在 200 日線之上。",
        "plain": "年線之上的下降線突破，歷史上多半是真突破。",
        "stats": "約 25 檔指數與權值股合計：20 天超額報酬 +1.5%、勝率 67%，帶不帶量沒差；加權指數本身 6 次，20 天後上漲 83%、平均 +4.4%。",
        "horizon": "2～4 週", "grade": "B",
    },
    "trend_trap": {
        "cycle": "short", "kind": "risk", "title": "年線之下的突破（假突破風險）",
        "rule": "收盤突破下降壓力線，但指數還在 200 日線之下。",
        "plain": "年線下的突破歷史上常常是假突破，追進去要小心；帶大量的反而更差。",
        "stats": "約 25 檔指數與權值股合計：20 天平均比平常差 1.8%；帶量（≥1.5 倍均量）的 60 天平均 −9.8%。但只看加權指數本身 8 次，沒有出現這個現象，所以只當提醒。",
        "horizon": "2～8 週", "grade": "C",
    },
    "hot": {
        "cycle": "short", "kind": "risk", "title": "年線乖離過大（波動警示，不是賣訊）",
        "rule": "加權指數高於 200 日線 17% 以上（歷史前 10%）。",
        "plain": "漲太快離年線太遠，接下來 20 天內出現 5% 以上回檔的機率變高；但歷史上之後的報酬仍然是正的，所以是「別追高加碼、設好停利」，不是放空訊號。",
        "stats": "2010–2026 乖離前 10% 的日子：20 天內跌超過 5% 的機率 29%（平常 18%），但每段過熱只算第一天時（5 次）就跟平常差不多；60 天後平均仍 +8% 以上。證據弱，只當提醒。",
        "horizon": "1 個月", "grade": "C",
    },
    "below200": {
        "cycle": "long", "kind": "regime", "title": "指數在 200 日線（年線）之下",
        "rule": "加權指數收盤低於 200 日均線。",
        "plain": "空頭格局：突破訊號容易失敗，偏多的訊號要打折看。",
        "stats": "用來過濾其他訊號，本身不是買賣點。",
        "horizon": "—", "grade": "—",
    },
    "santa": {
        "cycle": "short", "kind": "season", "title": "耶誕行情期間",
        "rule": "12 月最後 5 個交易日＋1 月前 2 個交易日（約 12/24～1/5）。",
        "plain": "季節性偏多。美股最明顯；加權有一點；費半、SOXL 沒有。",
        "stats": "S&P 1950 年起上漲 76%、平均 +1.25%（平常 7 天 58%、+0.25%）；加權 2005 年起 67%、+1.6%。",
        "horizon": "約 7 個交易日", "grade": "B",
    },
}
# 確認還沒有通過驗證的「高點」訊號，網頁上會明講
NO_TOP_NOTE = ("目前收集的資訊裡，沒有一個「高點／轉空」訊號通過回測：指數創新高、VIX 低檔、年線乖離過大之後，"
               "加權指數歷史上反而多半繼續漲。所以高點這邊只提供「風險警示」，不提供賣出訊號。")


def sma(xs, n):
    out, s = [], 0.0
    for i, x in enumerate(xs):
        s += x
        if i >= n: s -= xs[i - n]
        out.append(s / n if i >= n - 1 else None)
    return out


def third_wed(y, m):
    d = dt.date(y, m, 1)
    return d + dt.timedelta(days=(2 - d.weekday()) % 7 + 14)


def compute(dates, px, vix=None, fnet=None, put=None, call=None, k=10, retail=None, week=None, usd=None):
    """每個交易日算出觸發的策略 id。輸入都是跟 dates 對齊的 list（缺值放 None）。回傳 list[set]。"""
    n = len(px)
    ma = sma(px, 200)
    hits = [set() for _ in range(n)]
    # 下降趨勢線：用收盤價找 k 日轉折高點
    piv = [i for i in range(k, n - k) if px[i] == max(px[i - k:i + k + 1])]
    used = set()
    for a, b in zip(piv, piv[1:]):
        if px[b] >= px[a]: continue
        slope = (px[b] - px[a]) / (b - a)
        line = lambda t: px[b] + slope * (t - b)
        if any(px[t] > line(t) for t in range(b + 1, b + k)): continue
        for t in range(b + k, min(n, b + 250)):
            if px[t] > line(t):
                if t in used or min(px[a:t + 1]) > px[a] * 0.92: break
                used.add(t)
                if ma[t] and px[t] > ma[t]: hits[t].add("trend_up")
                elif ma[t]: hits[t].add("trend_trap")
                break
    last_vd = -99
    for t in range(n):
        d = dates[t]
        if ma[t]:
            if px[t] < ma[t]: hits[t].add("below200")
            if px[t] > ma[t] * 1.17: hits[t].add("hot")
        # 台指 VIX 背離
        if vix and t >= 45 and t - last_vd >= 20 and vix[t]:
            j = min(range(t - 40, t - 5), key=lambda i: px[i])
            if px[t] < px[j] and px[t] <= min(px[t - 20:t]):
                around = [v for v in vix[max(0, j - 5):j + 6] if v]
                if around:
                    last_vd = t
                    if vix[t] < max(around) * 0.9: hits[t].add("vix_div")
        # 外資現貨賣超一年最大
        if fnet and t >= 250 and fnet[t] is not None and fnet[t] < 0:
            w = [x for x in fnet[t - 249:t + 1] if x is not None]
            if len(w) > 200 and fnet[t] <= min(w): hits[t].add("fsell")
        # 外資選擇權
        if put and t >= 1 and put[t] is not None and put[t - 1] is not None:
            y, m, dd = map(int, d.split("-"))
            sw = third_wed(y, m)
            near_settle = dt.date(y, m, dd) in (sw, sw + dt.timedelta(days=1)) or (t >= 1 and dates[t - 1] == sw.isoformat())
            if put[t] < 0 and put[t] < put[t - 1] and not near_settle:
                hits[t].add("opt_put")
                if call and call[t] is not None and call[t - 1] is not None and call[t] > call[t - 1]:
                    hits[t].add("opt_put+")
        # 大回檔區
        if t >= 1:
            hi250 = max(px[max(0, t - 249):t + 1])
            if px[t] <= hi250 * 0.75: hits[t].add("deep_dd")
        # 小台散戶多空比極端偏空
        if retail and retail[t] is not None:
            w = [x for x in retail[max(0, t - 249):t + 1] if x is not None]
            if len(w) >= 120 and sum(x < retail[t] for x in w) / len(w) <= 0.2: hits[t].add("retail_short")
        # 跌深（離一年高點 20% 以上）後的週 K 止跌、美元轉弱
        deep = px[t] <= max(px[max(0, t - 249):t + 1]) * 0.8
        if deep and week and week[t]: hits[t].add("weekly_turn")
        if deep and usd and usd[t]: hits[t].add("usd_weak")
        # 耶誕行情
        y, m, dd = map(int, d.split("-"))
        if (m == 12 and dd >= 23) or (m == 1 and dd <= 5): hits[t].add("santa")
    return hits


def finmind_foreign(cache, start):
    import requests
    fn = os.path.join(cache, "foreign_spot.json")
    data = json.load(open(fn, encoding="utf-8")) if os.path.exists(fn) else {}
    since = max(data) if data else start
    try:
        r = requests.get("https://api.finmindtrade.com/api/v4/data",
                         params={"dataset": "TaiwanStockTotalInstitutionalInvestors", "start_date": since}, timeout=60)
        for row in r.json().get("data", []):
            if row["name"].startswith("Foreign"):
                data.setdefault(row["date"], {})[row["name"]] = (row["buy"] - row["sell"]) / 1e8
        os.makedirs(cache, exist_ok=True)
        json.dump(data, open(fn, "w", encoding="utf-8"), ensure_ascii=False)
    except Exception as ex:  # noqa: BLE001
        print(f"  外資現貨買賣超抓取失敗：{ex}")
    return {d: round(sum(v.values()), 2) for d, v in data.items()}


def mtx_retail(cache, start, today):
    """小台指散戶淨部位比例（%）＝ −三大法人淨未平倉 ÷ 全市場未平倉（日盤各月合計）。"""
    import build_market as BM
    q = lambda s, e: {"queryStartDate": f"{s:%Y/%m/%d}", "queryEndDate": f"{e:%Y/%m/%d}"}
    T = BM.monthly("fut_MTX", "/cht/3/futDataDown", lambda s, e: {"down_type": "1", "commodity_id": "MTX", "commodity_id2": "", **q(s, e)}, start, today, cache, today, must="契約")
    I = BM.monthly("inst_MXF", "/cht/3/futContractsDateDown", lambda s, e: {**q(s, e), "commodityId": "MXF"}, start, today, cache, today, must="身份別")
    oi, inst = {}, {}
    for t in T:
        rows, H = BM.rows_of(t)
        if "未沖銷契約數" not in H: continue
        for r in rows:
            if len(r) < len(H) - 2 or r[H["契約"]].strip() != "MTX" or r[H["交易時段"]].strip() != "一般": continue
            v = BM.num(r[H["未沖銷契約數"]])
            if v: d = BM.iso(r[H["交易日期"]]); oi[d] = oi.get(d, 0) + v
    for t in I:
        rows, H = BM.rows_of(t)
        c = next((i for h, i in H.items() if "未平倉" in h and "口數" in h and "淨額" in h), None)
        if c is None: continue
        for r in rows:
            if len(r) <= c: continue
            v = BM.num(r[c])
            if v is not None: d = BM.iso(r[H["日期"]]); inst[d] = inst.get(d, 0) + v
    return {d: round(-inst[d] / oi[d] * 100, 2) for d in oi if d in inst and oi[d]}


def taiex_ohlc(cache, start, today):
    """加權指數每日開高低收（證交所 MI_5MINS_HIST，每月一包，過去月份快取）。"""
    import requests
    os.makedirs(cache, exist_ok=True)
    out, cur = {}, start.replace(day=1)
    while cur <= today:
        fn = os.path.join(cache, f"twse_ohlc_{cur:%Y%m}.json")
        rows = json.load(open(fn, encoding="utf-8")) if os.path.exists(fn) else None
        if rows is None or (cur.year, cur.month) == (today.year, today.month):
            try:
                j = requests.get("https://www.twse.com.tw/rwd/zh/TAIEX/MI_5MINS_HIST", params={"date": f"{cur:%Y%m}01", "response": "json"},
                                 headers={"User-Agent": "Mozilla/5.0"}, timeout=60).json()
                if j.get("stat") == "OK":
                    rows = {}
                    for r in j.get("data", []):
                        y, m, d = r[0].strip().split("/")
                        rows[f"{int(y) + 1911}-{int(m):02d}-{int(d):02d}"] = [float(x.replace(",", "")) for x in r[1:5]]
                    json.dump(rows, open(fn, "w", encoding="utf-8"))
            except Exception as ex:  # noqa: BLE001
                print(f"  加權開高低收 {cur:%Y-%m} 失敗：{ex}")
            time.sleep(2.5)
        out.update(rows or {})
        cur = (cur.replace(day=28) + dt.timedelta(days=4)).replace(day=1)
    return out


def week_flags(dates, ohlc):
    """每週最後一個交易日標記：週收盤站上前週最高，或週線長下影。只看已經走完的週。"""
    flags = [False] * len(dates)
    wk = {}
    for i, d in enumerate(dates):
        if d in ohlc: wk.setdefault(dt.date.fromisoformat(d).isocalendar()[:2], []).append(i)
    keys = sorted(wk)
    for n_, k in enumerate(keys):
        idx = wk[k]; last = idx[-1]
        done = n_ < len(keys) - 1 or dt.date.fromisoformat(dates[last]).weekday() == 4
        if not done or n_ == 0: continue
        o = ohlc[dates[idx[0]]][0]; h = max(ohlc[dates[i]][1] for i in idx); l = min(ohlc[dates[i]][2] for i in idx); c = ohlc[dates[last]][3]
        ph = max(ohlc[dates[i]][1] for i in wk[keys[n_ - 1]])
        rng = h - l
        flags[last] = c > ph or (rng > 0 and min(o, c) - l >= 0.5 * rng and c >= o * 0.99)
    return flags


def yahoo_close(sym):
    import requests
    j = requests.get(f"https://query1.finance.yahoo.com/v8/finance/chart/{sym}", params={"range": "2y", "interval": "1d"},
                     headers={"User-Agent": "Mozilla/5.0"}, timeout=60).json()["chart"]["result"][0]
    tz = dt.timezone(dt.timedelta(hours=8))
    return {dt.datetime.fromtimestamp(ts, tz).date().isoformat(): c for ts, c in zip(j["timestamp"], j["indicators"]["quote"][0]["close"]) if c}


def usd_flags(dates, twd, dxy):
    """台幣 20 個交易日升值超過 1%，或美元指數由上往下跌破 50 日線。"""
    def ff(src):
        out, last = [], None
        for d in dates:
            last = src.get(d, last); out.append(last)
        return out
    tw, dx = ff(twd), ff(dxy)
    ma = sma([x if x is not None else 0 for x in dx], 50)
    flags = []
    for t in range(len(dates)):
        a = t >= 20 and tw[t] and tw[t - 20] and tw[t] / tw[t - 20] - 1 < -0.01
        b = t >= 51 and dx[t] and dx[t - 1] and ma[t] and ma[t - 1] and dx[t] < ma[t] and dx[t - 1] >= ma[t - 1] and dx[t - 50]
        flags.append(bool(a or b))
    return flags


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--market", default="docs/data/market.json")
    ap.add_argument("--cache", default="cache")
    ap.add_argument("--out", default="docs/data/signals.json")
    a = ap.parse_args()
    m = json.load(open(a.market, encoding="utf-8"))
    tx = {r["d"]: r["v"] for r in m.get("taiex", [])}
    dates = sorted(tx)
    if len(dates) < 220:
        raise SystemExit(f"加權指數只有 {len(dates)} 天，不夠算 200 日線")
    vx = {r["d"]: r["v"] for r in m.get("vix", [])}
    oi = {r["d"]: r for r in m.get("opt_oi", [])}
    fs = finmind_foreign(a.cache, (dt.date.fromisoformat(dates[0]) - dt.timedelta(days=5)).isoformat())
    px = [tx[d] for d in dates]
    try:
        rt = mtx_retail(a.cache, dt.date.fromisoformat(dates[0]), dt.date.fromisoformat(dates[-1]) + dt.timedelta(days=1))
    except Exception as ex:  # noqa: BLE001
        print(f"  小台散戶多空比失敗：{ex}"); rt = {}
    try:
        week = week_flags(dates, taiex_ohlc(a.cache, dt.date.fromisoformat(dates[-1]) - dt.timedelta(days=120), dt.date.fromisoformat(dates[-1])))
    except Exception as ex:  # noqa: BLE001
        print(f"  週 K 失敗：{ex}"); week = None
    try:
        twd, dxy = yahoo_close("TWD=X"), yahoo_close("DX-Y.NYB")
        usd = usd_flags(dates, twd, dxy)
    except Exception as ex:  # noqa: BLE001
        print(f"  美元資料失敗：{ex}"); usd, twd, dxy = None, {}, {}
    hits = compute(dates, px, [vx.get(d) for d in dates], [fs.get(d) for d in dates] if fs else None,
                   [oi[d]["put"] if d in oi else None for d in dates], [oi[d]["call"] if d in oi else None for d in dates],
                   retail=[rt.get(d) for d in dates] if rt else None, week=week, usd=usd)
    ma = sma(px, 200)
    last = len(dates) - 1
    try:
        REGIME = json.load(open("docs/data/regime_fix.json", encoding="utf-8")).get("bull_regime", {})
    except (OSError, ValueError):
        REGIME = {}
    LOOK = {"weekly_turn": 5, "usd_weak": 5, "deep_dd": 0, "retail_short": 0, "vix_div": 10, "fsell": 10, "trend_up": 5, "trend_trap": 5, "opt_put": 0, "hot": 0, "below200": 0, "santa": 0}
    alerts = []
    for sid, s in STRATS.items():
        recent = [t for t in range(max(0, last - LOOK[sid]), last + 1) if sid in hits[t]]
        if not recent: continue
        t = recent[-1]
        al = {"id": sid, **{k: s[k] for k in ("cycle", "kind", "title", "plain", "rule", "stats", "horizon", "grade")},
              "date": dates[t], "fresh": t == last}
        # 年線下打折（backtests/regime_fix.py 2026-12-24：年線下重測沒有優勢的看多訊號，網站明講，不當買點）
        if s["kind"] == "bottom" and ma[t] and px[t] < ma[t] and REGIME.get(sid, {}).get("bear_discount"):
            b = (REGIME[sid].get("bear") or {}).get("full") or {}
            al["regime_note"] = ("年線下打折：這個訊號在年線（200 日線）之下重測沒有優勢"
                                 + (f"（{b.get('n')} 天／{b.get('ep')} 段，命中 {b.get('hit')}%、同位置沒亮 {b.get('hit_o')}%）" if b.get("hit") is not None else "（年線下樣本太少）")
                                 + "，空頭時別當買點。")
        if sid == "opt_put":
            al["strong"] = "opt_put+" in hits[t]
            r = oi.get(dates[t], {})
            al["detail"] = f"外資 Put 淨未平倉 {r.get('put', 0):+,} 口、Call {r.get('call', 0):+,} 口"
        if sid == "vix_div":
            al["detail"] = f"加權 {px[t]:,.0f}、台指 VIX {vx.get(dates[t])}"
        if sid == "deep_dd":
            hi = max(px[max(0, t - 249):t + 1]); al["detail"] = f"加權 {px[t]:,.0f}，離一年高點 {hi:,.0f} 跌 {px[t] / hi - 1:.1%}"
        if sid == "usd_weak":
            tw = [twd[d] for d in sorted(twd) if d <= dates[t]]
            al["detail"] = f"美元兌台幣 {tw[-1]:.2f}" + (f"（20 天 {tw[-1] / tw[-21] - 1:+.1%}）" if len(tw) > 21 else "")
        if sid == "retail_short":
            al["detail"] = f"小台散戶淨部位 {rt.get(dates[t], 0):+.1f}%"
        if sid == "fsell":
            al["detail"] = f"外資賣超 {fs.get(dates[t], 0):,.0f} 億"
        if sid in ("hot", "below200"):
            al["detail"] = f"加權 {px[t]:,.0f}、200 日線 {ma[t]:,.0f}（乖離 {px[t] / ma[t] - 1:+.1%}）"
        alerts.append(al)
    hist = [{"d": dates[t], "id": sid} for t in range(max(0, last - 250), last + 1)
            for sid in sorted(hits[t]) if sid in STRATS and sid not in ("below200", "santa", "hot")
            and not (sid == "deep_dd" and t > 0 and "deep_dd" in hits[t - 1])]
    out = {
        "updated": dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).isoformat(timespec="seconds"),
        "data_date": dates[last], "taiex": px[last], "ma200": round(ma[last], 2),
        "alerts": alerts, "history": hist, "strategies": STRATS, "no_top_note": NO_TOP_NOTE,
        "sources": {"taiex": "證交所", "vix": "期交所", "opt_oi": "期交所", "foreign_spot": "FinMind" if fs else "無資料", "retail": "期交所" if rt else "無資料",
                    "ohlc": "證交所" if week else "無資料", "usd": "Yahoo Finance" if usd else "無資料"},
        "retail_now": rt.get(dates[last]) if rt else None,
    }
    os.makedirs(os.path.dirname(a.out), exist_ok=True)
    old = open(a.out, encoding="utf-8").read() if os.path.exists(a.out) else ""
    new = json.dumps(out, ensure_ascii=False, indent=1)
    if json.loads(old or "{}").get("alerts") != out["alerts"] or json.loads(old or "{}").get("data_date") != out["data_date"]:
        open(a.out, "w", encoding="utf-8").write(new)
        print(f"  寫入 {a.out}：{len(alerts)} 個警示")
    else:
        print("  訊號沒變，不更新")


if __name__ == "__main__":
    main()
