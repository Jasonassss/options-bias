#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Claude 排程推播的訊息產生器；電腦端 backend/sched_push.py 送 Telegram 也用這支（使用者 2026-12-23 要求：每則都要能幫助判斷後續行情）。只讀公開資料、不寫檔。

用法：python3 push.py morning｜intra｜evening   → 印出要推播的全文；第一行是 NO_PUSH 就不推播
      PUSH_NOW=2026-12-22T15:06 可模擬時間。
判讀數字全部來自回測（backtests/outlook.py、gex.py、oi_wall.py、vol_odds.py），凍結於 2026-12-22；大震機率 2026-12-31 隨 GEX 新算法重算。不要憑感覺改。
美股 P/C 只在極端時出現（使用者明確要求）；不影響網站燈號。
"""
import csv, datetime as dt, io, json, os, ssl, sys, time, urllib.parse as up, urllib.request as ur
from concurrent.futures import ThreadPoolExecutor
from math import exp, log, pi, sqrt

sys.path.append(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "backend"))
try:
    import iv_parity
except ImportError:      # 只下載這一支單獨跑：其他照推，GEX 顯示算不出來
    iv_parity = None

TW = dt.timezone(dt.timedelta(hours=8))
NOW = dt.datetime.fromisoformat(os.environ["PUSH_NOW"]).replace(tzinfo=TW) if os.environ.get("PUSH_NOW") else dt.datetime.now(TW)
TODAY = NOW.strftime("%Y-%m-%d")
RAW = "https://raw.githubusercontent.com/Jasonassss/options-bias/main/"
MIS = "https://mis.taifex.com.tw/futures/api/"
CLOSED = {"2026-12-25"}      # 證交所假日表已換成 2027 年，今年剩這天

# (P/C 高低, 站上50日線) → 10日後上漲機率、期間曾跌4%、曾漲4%、天數；平常 61／19／27
OUT = {("低", 1): (55, 17, 24, 176), ("低", 0): (57, 33, 32, 310), ("中", 1): (62, 16, 24, 602),
       ("中", 0): (57, 27, 26, 199), ("高", 1): (69, 10, 27, 357), ("高", 0): (69, 21, 50, 42)}


class NoPush(Exception):
    pass


def _open(req):
    """期交所憑證缺 Subject Key Identifier，Python 3.13+ 的嚴格檢查會擋；只關掉那一項，憑證鏈與網域照樣驗證。"""
    try:
        return ur.urlopen(req, timeout=30)
    except Exception as e:  # noqa: BLE001
        if "CERTIFICATE_VERIFY_FAILED" not in str(e):
            raise
        ctx = ssl.create_default_context()
        ctx.verify_flags &= ~getattr(ssl, "VERIFY_X509_STRICT", 0)
        return ur.urlopen(req, timeout=30, context=ctx)


def get(url, body=None, form=None, enc="utf-8", tries=3):
    h = {"User-Agent": "Mozilla/5.0", "Referer": "https://mis.taifex.com.tw/futures/"}
    data = None
    if body is not None:
        data, h["Content-Type"] = json.dumps(body).encode(), "application/json"
    if form is not None:
        data = up.urlencode(form).encode()
    for i in range(tries):
        try:
            return _open(ur.Request(url, data=data, headers=h)).read().decode(enc, "ignore")
        except Exception as e:  # noqa: BLE001
            if getattr(e, "code", 0) in (403, 404):
                return None
            time.sleep(2)
    return None


def js(url, body=None):
    t = get(url, body)
    try:
        return json.loads(t) if t else None
    except ValueError:
        return None


f0 = lambda v: f"{v:,.0f}"                                   # noqa: E731
pc = lambda k, s: f"{(k / s - 1) * 100:+.1f}%"                # noqa: E731
oi = lambda r, s: (r.get(s) or {}).get("oi") or 0             # noqa: E731


def quote(night):
    """台指期近月（成交量最大）報價；夜盤過午夜期交所日期仍標起始日。"""
    d = js(MIS + "getQuoteList", {"MarketType": "1" if night else "0", "SymbolType": "F", "KindID": "1", "CID": "TXF",
                                  "ExpireMonth": "", "RowSize": "全部", "PageNo": "", "SortColumn": "", "AscDesc": "A"})
    q = [x for x in ((d or {}).get("RtData") or {}).get("QuoteList", []) if x["SymbolID"][3:4].isalpha() and x["CLastPrice"]]
    if not q:
        return None
    q = max(q, key=lambda x: int(x["CTotalVolume"] or 0))
    t = dt.datetime.strptime(q["CDate"] + q["CTime"].zfill(6), "%Y%m%d%H%M%S").replace(tzinfo=TW)
    day = t.strftime("%Y-%m-%d")
    if night and t.hour < 8:
        t += dt.timedelta(days=1)
    return {"id": q["SymbolID"], "px": float(q["CLastPrice"]), "t": t, "day": day,
            "hi": float(q["CHighPrice"] or 0), "lo": float(q["CLowPrice"] or 0)}


def minutes(q):
    d = js(MIS + "getChartData1M", {"SymbolID": q["id"]})
    B = []
    for r in ((d or {}).get("RtData") or {}).get("Ticks", []):
        h = str(r[0]).zfill(6)
        x = q["t"].replace(hour=int(h[:2]) % 24, minute=int(h[2:4]), second=0)
        if x > q["t"] + dt.timedelta(minutes=2):
            x -= dt.timedelta(days=1)
        B.append((x, *(float(v) for v in r[1:5])))
    return sorted(B)


def fresh_chain(day):
    """網站還沒更新時，直接抓期交所當天未平倉（格式同 docs/data/chain.json）。"""
    q = day.replace("-", "/")
    b = get("https://www.taifex.com.tw/cht/3/optDataDown", form={"down_type": "1", "commodity_id": "TXO", "commodity_id2": "",
            "queryStartDate": q, "queryEndDate": q}, enc="cp950", tries=1)
    A = list(csv.reader(io.StringIO(b or "")))
    H = {x.strip(): i for i, x in enumerate(A[0])} if A else {}
    e = next((i for x, i in H.items() if "到期日" in x and "契約" in x), None)
    if "未沖銷契約數" not in H or e is None:
        return None
    n = lambda v: float(v) if v.strip() not in ("", "-") else None  # noqa: E731
    Y = {}
    for r in A[1:]:
        if len(r) < len(H) - 1 or r[1].strip() != "TXO" or r[H["交易時段"]].strip() != "一般" or r[e].strip() <= day.replace("-", ""):
            continue
        k = int(float(r[3]))
        Y.setdefault((r[e].strip(), r[2].strip()), {}).setdefault(k, {"k": k, "c": {}, "p": {}})["c" if "買" in r[4] else "p"] = {
            "oi": int(n(r[H["未沖銷契約數"]]) or 0), "px": n(r[H["結算價"]]) or n(r[H["收盤價"]])}
    if not Y:
        return None
    (x, code), z = min(Y.items(), key=lambda v: v[0])
    d = quote(False)
    if not sum(oi(r, s) for r in z.values() for s in "cp") or not d or d["day"] != day:
        return None
    return {"data_date": day, "code": code, "expiry_date": f"{x[:4]}-{x[4:6]}-{x[6:]}", "underlying": {"price": d["px"]},
            "rows": [r for r in z.values() if abs(r["k"] - d["px"]) <= 1550]}


def chain(wait=0):
    c = js(RAW + "docs/data/chain.json")
    if NOW.hour >= 15 and (not c or c["data_date"] < TODAY):
        for i in range(wait + 1):
            z = fresh_chain(TODAY)
            if z:
                return z
            if i < wait:
                time.sleep(60)
    return c


def walls(c):
    """規則同網站 oicard.js／oiwall.js。回傳 [(名稱, 價位, 方向)]，沒成形回 None。"""
    base = c["underlying"]["price"]
    R = sorted((r for r in c["rows"] if abs(r["k"] - base) <= 1500), key=lambda r: r["k"])
    U, L = [r for r in R if r["k"] >= base], [r for r in R if r["k"] <= base]
    if not U or not L:
        return None
    wc, wp = max(reversed(U), key=lambda r: oi(r, "c")), max(reversed(L), key=lambda r: oi(r, "p"))
    if sum(oi(r, "c") + oi(r, "p") for r in R) < 5000 or max(oi(wc, "c"), oi(wp, "p")) < 500:
        return None
    a = next(r for r in U if oi(r, "c") >= oi(wc, "c") / 2)
    b = next(r for r in reversed(L) if oi(r, "p") >= oi(wp, "p") / 2)
    W = [("最大壓力牆", wc["k"], 1), ("第一壓力", a["k"], 1), ("第一支撐", b["k"], -1), ("最大支撐牆", wp["k"], -1)]
    return [w for i, w in enumerate(W) if not (i == 1 and w[1] == wc["k"]) and not (i == 2 and w[1] == wp["k"])]


def expiry(c):
    return dt.datetime.fromisoformat(c["expiry_date"] + "T13:30:00+08:00")


def opt_quotes(c, night):
    """期交所現在的選擇權掛單：{(履約價,'c'|'p'): {bid, ask}}；抓不到回空的。只在盤中用。"""
    d = js(MIS + "getQuoteList", {"MarketType": "1" if night else "0", "SymbolType": "O", "KindID": "1", "CID": "TXO", "ExpireMonth": c["code"],
                                  "RowSize": "全部", "PageNo": "", "SortColumn": "", "AscDesc": "A"})
    Q = {}
    for x in ((d or {}).get("RtData") or {}).get("QuoteList") or []:
        s = str(x.get("SymbolID") or "")          # TXU38500A7-O：A～L 買權、M～X 賣權
        try:
            Q[int(s[3:8]), "c" if s[8] < "M" else "p"] = {"bid": float(x.get("CBestBidPrice") or 0), "ask": float(x.get("CBestAskPrice") or 0)}
        except (ValueError, IndexError):
            continue
    return Q


def gex(c, F, at, live=None, now=None):
    """同即時推播 wall_push.py 與網站 calc.js（backend/iv_parity.py）：同到期買賣權反推標的價，掛單不足才用台指期。
    買權正、賣權負（推估）。回 (上方, 下方, 淨值億, 標的價來源)。now=(現在台指, 現在時間)：估稍早的 GEX 時，IV 沿用現在的、標的價平移。"""
    if iv_parity is None:
        return None
    S, t = now or (F, at)
    m = iv_parity.smile(c["rows"], S, c["expiry_date"], t, live, c["data_date"])
    I, U, T = iv_parity.fill(m["iv"]), m["F"] + F - S, iv_parity.years(c["expiry_date"], at)
    if not I:
        return None
    G = []
    for r in c["rows"]:
        k = r["k"]
        g = I[k] * sqrt(T)
        a = (log(U / k) + g * g / 2) / g
        y = exp(-a * a / 2) / (U * g) * 50 * U * U * .01 / sqrt(2 * pi)
        G.append((k, oi(r, "c") * y, oi(r, "p") * y))
    G.sort()
    U, L = [x for x in G if x[0] >= F], [x for x in G if x[0] <= F]
    if not U or not L:
        return None
    return max(U, key=lambda x: x[1])[0], max(L, key=lambda x: x[2])[0], sum(x[1] - x[2] for x in G) / 1e8, m["from"]


def gline(g):
    return f"GEX：上方 {f0(g[0])}｜下方 {f0(g[1])}，淨值{'正' if g[2] >= 0 else '負'}" if g else "GEX：現在算不出來"


def wline(W, S):
    a, b = W[0], W[-1]
    t = f"壓力 {f0(a[1])}（{pc(a[1], S)}）｜支撐 {f0(b[1])}（{pc(b[1], S)}）"
    m = "｜".join(f"{n} {f0(k)}（{pc(k, S)}）" for n, k, _ in W[1:-1])
    return t + ("\n" + m if m else "")


def month_back(n):
    m = NOW.date().replace(day=1)
    for _ in range(n):
        yield m
        m = (m - dt.timedelta(1)).replace(day=1)


def pcr():
    """期交所官方 P/C：{日期:(成交量比, 未平倉比)}。"""
    R = {}
    with ThreadPoolExecutor(4) as p:
        for t in p.map(lambda m: get(RAW + f"cache/pcr_{m:%Y%m}.csv", tries=2), list(month_back(15))):
            for r in csv.reader(io.StringIO(t or "")):
                if r and r[0][:2] == "20":
                    R["-".join(f"{int(v):02d}" for v in r[0].split("/"))] = (float(r[3]), float(r[6]))
    return R


def rank(x, i, w):
    z = x[max(0, i - w):i]
    return 100 * sum(a < x[i] - 1e-9 for a in z) / len(z) if len(z) >= w * .95 else None


def state(S):
    """方向背景：未平倉 P/C 近一年百分位＋台指在50日線上下。"""
    K, R = js(RAW + "docs/data/kline_d.json"), pcr()
    if not K:
        return None
    D = [d for d in K["d"] if d in R]
    q = rank([R[d][1] for d in D], len(D) - 1, 250)
    ma = sum(K["c"][-50:]) / 50
    if q is None:
        return None
    lab = "低" if q <= 20 else "高" if q >= 80 else "中"
    return {"K": K, "R": R, "D": D, "q": q, "ma": ma, "up": S >= ma, "lab": lab, "o": OUT[(lab, int(S >= ma))], "d": D[-1]}


def direction(s, short=False):
    if not s:
        return "方向：背景資料抓不到，今天不判斷。"
    u, dn, hi, n = s["o"]
    head = {("高", True): "方向：略偏多，歷史上後續漲多跌少。", ("高", False): "方向：偏多但樣本少，反彈機會較高。",
            ("低", False): "方向：看不出多空，但大漲、大跌都比平常容易發生。", ("低", True): "方向：站上50日線但選擇權沒跟上，後續漲幅低於平常。",
            ("中", True): "方向：中性，和平常差不多。", ("中", False): "方向：反彈還沒確認，下跌風險高於平常。"}[(s["lab"], s["up"])]
    if short:
        return f"{head}（10天內曾跌4% {dn}%、曾漲4% {hi}%；平常19%、27%）"
    return (f"{head}\n・未來10天：收漲 {u}%（平常61%）、中途曾跌4% {dn}%（平常19%）、曾漲4% {hi}%（平常27%），過去{n}天類似"
            f"\n・依據：未平倉P/C在近一年第{s['q']:.0f}百分位，台指在50日線 {f0(s['ma'])} {'上' if s['up'] else '下'}")


def session():
    m = NOW.hour * 60 + NOW.minute
    return m >= 900 or m < 480


def holiday():
    if TODAY in CLOSED or NOW.weekday() > 4:
        return True
    roc = f"{NOW.year - 1911}{NOW:%m%d}"
    # 「…開始交易日」「…最後交易日」有開盤：春節前最後交易日的說明會提到後兩天「無交易」，不能只看說明
    return any(x.get("Date") == roc and not x.get("Name", "").endswith("交易日")
               and any(k in x.get("Name", "") + x.get("Description", "") for k in ("放假", "補假", "無交易"))
               for x in js("https://openapi.twse.com.tw/v1/holidaySchedule/holidaySchedule") or [])


# 收盤穿過牆之後的隔天（oi_wall.py）：都沒有續走慣性
AFTER = {"最大支撐牆": "過去收盤跌破最大支撐牆後，隔天平均反彈0.3%（162次），沒有續跌慣性。",
         "第一支撐": "過去收盤跌破第一支撐後，隔天沒有續跌慣性（474次），先看最大支撐牆。",
         "最大壓力牆": "過去收盤站上最大壓力牆後，隔天只比平常多漲0.06%（186次），續漲優勢很小。",
         "第一壓力": "過去收盤站上第一壓力後，隔天沒有續漲優勢（584次）。"}


def intra():
    night = session()
    q = quote(night)
    if not q:
        raise NoPush("沒有報價（休市、未開盤或期交所連不上）")
    if (NOW - q["t"]).total_seconds() > 1200:
        raise NoPush("報價超過20分鐘沒更新：休市或已收盤")
    B = minutes(q)
    if os.environ.get("PUSH_NOW"):               # 模擬：只看當時以前的K棒
        B = [b for b in B if b[0] <= NOW]
        q["px"], q["t"] = B[-1][4], B[-1][0]
    S, first = q["px"], NOW.hour in (9, 15)
    c = chain(int(os.environ.get("PUSH_WAIT", 8)) if NOW.hour == 15 else 0)   # 電腦端設 0，改由下一輪再試
    tag = f"{q['t']:%H:%M} 台指 {f0(S)}"
    st, full = state(S), NOW.hour in (9, 15)     # 方向背景一天只變一次，開盤那則才寫完整依據
    tail = "\n— 接下來怎麼看 —\n" + direction(st, not full)
    if not c or (NOW.hour >= 15 and c["data_date"] < TODAY) or NOW >= expiry(c):
        return f"📍 {tag}\n今天的新牆還沒出來，舊的已經不能用。{tail}"
    W = walls(c)
    if not W:
        return f"📍 {tag}\n新合約未平倉太少，牆還沒成形。{tail}"
    span = 120 if NOW.hour == 9 else 60
    since, E = NOW - dt.timedelta(minutes=span), []
    for n, k, s in W:
        z = None
        for x, o, h, l, cl in B:
            p, e = ((h if s > 0 else l) - k) * s / k, (cl - k) * s / k
            y = "穿過" if e >= .001 or (z == "穿過" and e > -.001) else "靠近" if p >= -.003 or (z in ("靠近", "退回") and e >= -.006) else "遠離"
            if y == "靠近" and z in ("穿過", "退回"):
                y = "退回"
            if y != z and z is not None and y != "遠離" and x >= since:
                E.append((x, y, n, k, s))
            z = y
    R = [b for b in B if b[0] >= since] or B[-1:]
    live = {} if os.environ.get("PUSH_NOW") else opt_quotes(c, night)
    g1 = gex(c, S, q["t"], live)
    g0 = gex(c, R[0][1], R[0][0], live, (S, q["t"])) if R else None
    L, hint = [], None
    if E:
        x, y, n, k, s = max(E, key=lambda e: ({"穿過": 3, "退回": 2, "靠近": 1}[e[1]], e[0]))
        verb = {"穿過": ("站上", "跌破"), "退回": ("又跌回", "又站回"), "靠近": ("靠近", "靠近")}[y][s < 0]
        L.append(f"{ {'穿過': '🚨', '退回': '↩️', '靠近': '🧱'}[y]} {x:%H:%M} {verb}{n} {f0(k)}｜現在 {f0(S)}")
        cnt = sum(1 for e in E if e[3] == k)
        if cnt >= 3:
            L.append(f"這段時間在 {f0(k)} 附近來回 {cnt} 次，多空僵持。")
        hint = AFTER[n] if y == "穿過" else (f"{f0(k)} 又回到原來那側，剛才的{'站上' if s > 0 else '跌破'}還不算數，看收盤在哪一邊。" if y == "退回"
                                           else f"到 {f0(k)} 了。牆擋住的機率跟普通價位差不多，等收盤方向，不要先猜。")
    else:
        L.append(("🆕 今天的新牆" if NOW.hour == 15 else "📍 牆沒有變動") + f"｜{tag}")
    L.append(wline(W, S))
    if R:
        L.append(f"{'開盤到現在' if first else '這小時'} {f0(min(b[3] for b in R))}–{f0(max(b[2] for b in R))}")
    L.append(gline(g1) + ("（選擇權掛單不足，暫用台指期估）" if g1 and g1[3] == "future" else ""))
    L.append("— 接下來怎麼看 —")
    if hint:
        L.append(hint)
    if g1:
        if g0 and (g0[2] >= 0) != (g1[2] >= 0):
            L.append("⚡ 淨GEX剛翻" + ("正，波動有機會收斂。" if g1[2] >= 0 else "負，波動容易放大，來回洗的機會增加。"))
        elif g1[2] < 0:
            L.append("波動：淨GEX為負，日盤大震機率略高（20%，正值時11%）。")
        else:
            L.append("波動：淨GEX為正，傾向收斂。")
    L.append(direction(st, not full))
    if c["expiry_date"] == TODAY:
        L.append("今天13:30結算，收盤後這組牆作廢。")
    return "\n".join(L)


def night_ratio(q):
    """昨晚夜盤高低差是近20個夜盤平均的幾倍（小台近月，盤後時段）。"""
    V = {}
    for m in month_back(3):
        for r in csv.reader(io.StringIO(get(RAW + f"cache/fut_MTX_{m:%Y%m}.csv", tries=2) or "")):
            if len(r) > 17 and r[17].strip() == "盤後" and len(r[2].strip()) == 6 and r[0].replace("/", "-") < TODAY:
                try:
                    v, d = int(r[9]), float(r[4]) - float(r[5])
                except ValueError:
                    continue
                if v > V.get(r[0], (0, 0))[0]:
                    V[r[0]] = (v, d)
    A = [V[k][1] for k in sorted(V)[-20:]]
    return (q["hi"] - q["lo"]) / (sum(A) / len(A)) if len(A) >= 15 else None


def morning():
    if holiday():
        raise NoPush("今天休市")
    c, q = chain(), quote(True)
    if q and c and q["day"] < c["data_date"]:
        q = None
    S = q["px"] if q else c["underlying"]["price"] if c else None
    if S is None:
        return "開盤前：未平倉和夜盤報價都抓不到，今天沒有判讀。"
    W = walls(c) if c and NOW < expiry(c) else None
    g, r = gex(c, S, NOW) if W else None, night_ratio(q) if q else None
    big, neg = bool(r and r >= 1.3), bool(g and g[2] < 0)
    p = 27 if big and neg else 18 if big else 13 if neg else 8      # backtests/vol_odds.py（2019-01～2026-12，1,900天）
    L = ["⚡ 開盤前｜今天早盤波動可能偏大" if big else "開盤前｜今天早盤波動看起來正常"]
    if q:
        L.append(f"夜盤收 {f0(S)}，比昨天日盤 {S - c['underlying']['price']:+,.0f} 點" + (f"；夜盤震盪是平常的 {r:.1f} 倍" if r else "")) if c else None
    L.append(wline(W, S) if W else "牆還沒成形或合約已結算，今天先不看牆。")
    for n, k, s in W or []:
        if (S - k) * s > 0:
            L.append(f"注意：夜盤已{'站上' if s > 0 else '跌破'}{n} {f0(k)}")
    if W:
        L.append(gline(g))
    L += ["— 接下來怎麼看 —",
          f"波動：日盤大震機率約 {p}%（平均13%）" + ("，明顯高於平常。" if big else "，和平常差不多。"), direction(state(S))]
    if c and c["expiry_date"] == TODAY:
        L.append("今天13:30結算，收盤後這組牆作廢。")
    return "\n".join(L)


def us_alert():
    """美股總 P/C 5日平均極端才回傳文字；第一天與之後每5天提醒一次。"""
    def px(s):
        r = js(f"https://query1.finance.yahoo.com/v8/finance/chart/{s}?range=5y&interval=1d")["chart"]["result"][0]
        return {dt.datetime.fromtimestamp(t, dt.timezone.utc).strftime("%Y-%m-%d"): v
                for t, v in zip(r["timestamp"], r["indicators"]["quote"][0]["close"]) if v}
    S = px("%5EGSPC")
    A = sorted(S)

    def one(d):
        j = js(f"https://cdn.cboe.com/data/us/options/market_statistics/daily/{d}_daily_options")
        try:
            return d, float({r["name"]: r["value"] for r in j["ratios"]}["TOTAL PUT/CALL RATIO"])
        except Exception:  # noqa: BLE001
            return d, None
    with ThreadPoolExecutor(4) as p:
        R = dict(p.map(one, A[-545:]))
    D = [d for d in A[-545:] if R[d]]
    T = [R[d] for d in D]
    M = [sum(T[i - 4:i + 1]) / 5 for i in range(4, len(T))]
    D = D[4:]
    hi = lambda d: S[d] / max(S[k] for k in A[max(0, A.index(d) - 251):A.index(d) + 1]) - 1  # noqa: E731

    def sig(i):
        q = rank(M, i, 504)
        return "" if q is None else "高" if q <= 5 and hi(D[i]) >= -.05 else "低" if q >= 95 else ""
    n, k = len(D) - 1, 0
    s = sig(n)
    while s and k < 25 and sig(n - k) == s:
        k += 1
    if not s or not (k == 1 or k % 5 == 0):
        return ""
    if s == "高":
        return (f"⚠️ 美股高點預警（第{k}天，{D[n][5:]}）：押漲過熱。過去20天內S&P 500曾跌5%的機率 23.5%（平常高檔11.9%），"
                "連續亮多天才比較準。")
    return (f"⚠️ 美股低點預警（第{k}天，{D[n][5:]}）：避險過熱。過去20天內S&P 500曾漲5%的機率 36.6%（平常17.3%），"
            "但跟一般回檔後差不多。")


def tw_alert(s, c, W):
    """台指 P/C 極端＋位置（使用者指定：極端時才跳）。高點那半邊 2026-12-24 起只在 regime_fix 判有效時才推。"""
    if not s or not W:
        return ""
    K, D, R, S = s["K"], s["D"], s["R"], c["underlying"]["price"]
    qv = rank([R[d][0] for d in D], len(D) - 1, 250)
    h, l = max(K["h"][-20:]), min(K["l"][-20:])
    # 高點預警 2026-12-24 起改觀察中：原 1% 規則全期只 6 段、沒達推播門檻（使用者交 Claude 決定），先從推播撤下；
    # backtests/regime_fix.py live 每日重評 1%／3% 兩版，達有效門檻（grade=good）且今天亮才推，否則只在網站⑦準確度觀察中
    rf = js(RAW + "docs/data/regime_fix.json") or {}
    for w in sorted(rf.get("watch_alert", []), key=lambda w: w.get("x", 1)):
        if w.get("grade") == "good" and w.get("on") and w.get("date") == c["data_date"] and 0 <= W[0][1] / S - 1 <= w["x"]:
            f = w.get("full") or {}
            return (f"⚠️ 台指高點預警：未平倉P/C極低又在最大壓力牆下方{w['x'] * 100:.0f}%內。過去10天內曾跌4%的機率 "
                    f"{f.get('hit', 0):.0f}%（同樣位置沒亮 {f.get('hit_o', 0):.0f}%），{f.get('ep')} 段樣本。")
    if (s["q"] >= 90 and 0 <= 1 - W[-1][1] / S <= .01) or (100 * (S - l) / (h - l) <= 20 and qv is not None and qv <= 5):
        return "⚠️ 台指低點預警：P/C極端又靠近支撐或箱底。過去10天內曾漲4%的機率 42%（平常27%）。"
    return ""


def trend_alert(j=None):
    """中繼訊號預警（⑦準確度頁「中繼訊號預警」）：只推回測分級「有效」（trendcont.json grade=good）且今天亮的訊號。
    分級由 backtests/trend_cont.py 每日重算（同距離對照 p<0.05、≥20 段、≥2 年一致、BH 校正），這裡不另加門檻。"""
    j = j if j is not None else js(RAW + "docs/data/trendcont.json")
    if not j or j.get("updated") != TODAY:
        return ""
    L = []
    for s in j.get("sigs", []):
        if s.get("grade") != "good" or not s.get("on"):
            continue
        up_ = s["side"] > 0
        L.append(f"⚠️ {'上漲' if up_ else '下跌'}中繼預警：{'漲' if up_ else '跌'}勢中「{s['name']}」。"
                 f"過去 {j.get('h', 10)} 天內再創20日新{'高' if up_ else '低'} {s['new']:.0f}%（同樣位置平常 {s['new_m']:.0f}%），"
                 f"再{'漲' if up_ else '跌'}≥3% {s['far']:.0f}%（沒訊號 {s['far_o']:.0f}%），{s['ep']} 段樣本。")
    return "\n".join(L)


def combo_alert(j=None):
    """籌碼×價格組合預警（⑦準確度頁「組合測試」）：只推 backtests/combo_chip.py 分級「有效」（建模/驗證分段＋BH 校正＋
    全期≥20段＋≥2年一致）且今天亮的組合；觀察中不推，
    但從有效降下來的（keep_push）亮燈照推，改標「風險升高，僅供參考」（使用者 2026-12-30：不要讓它靜音）。"""
    j = j if j is not None else js(RAW + "docs/data/combo_chip.json")
    if not j or j.get("updated") != TODAY:
        return ""
    L = []
    for r in j.get("rows", []):
        good = r.get("grade") == "good"
        if not r.get("on") or not (good or r.get("keep_push")):
            continue
        f = r.get("full") or {}
        head = "⚠️ 組合預警" if good else "⚠️ 風險升高，僅供參考"
        what = ("10 天內再創20日新" + ("高" if r["side"] > 0 else "低")) if r["use"] == "cont" else \
            ("10 天內反彈≥3%" if r["side"] > 0 else "10 天內回檔≥3%")
        L.append(f"{head}（{r['kind']}）：「{r['name']}」同時成立。過去{what} {f.get('hit', 0):.0f}%"
                 f"（同樣位置沒亮 {f.get('hit_o', 0):.0f}%），{f.get('ep')} 段樣本。")
    return "\n".join(L)


def evening():
    if holiday():
        raise NoPush("今天休市")
    c = chain()
    if not c:
        return "盤後總整理：今天抓不到未平倉資料。"
    S = c["underlying"]["price"]
    W, s = walls(c), state(S)
    g = gex(c, S, dt.datetime.fromisoformat(c["data_date"] + "T13:45:00+08:00")) if W else None
    al = [tw_alert(s, c, W) if s and s["d"] == c["data_date"] == TODAY else ""]
    try:
        al.append(trend_alert())
    except Exception:  # noqa: BLE001 中繼預警抓不到不影響盤後總整理
        pass
    try:
        al.append(combo_alert())
    except Exception:  # noqa: BLE001 組合預警抓不到不影響盤後總整理
        pass
    try:
        al.append(us_alert())
    except Exception:  # noqa: BLE001 美股抓不到不影響台指
        pass
    L = [a for a in al if a]
    L.append(("" if c["data_date"] == TODAY else f"（資料還停在 {c['data_date'][5:]}）") + f"盤後總整理｜台指收 {f0(S)}")
    L.append(wline(W, S) if W else "新合約未平倉太少，牆還沒成形。")
    old = js(RAW + "cache/oi_walls.json") or {}
    pv = [old[d] for d in sorted(old) if d < c["data_date"]][-1:]
    if W and pv and len(pv[0]) == 5:
        if pv[0][0] != c["code"]:
            L.append("換新合約，牆不和昨天比。")
        else:
            mv = [f"{n} {f0(o)}→{f0(k)}" for n, o, k in (("壓力", pv[0][1], W[0][1]), ("支撐", pv[0][3], W[-1][1])) if o != k]
            L.append("和昨天比：" + ("、".join(mv) if mv else "牆沒動"))
    if W:
        L.append(gline(g))
    L.append("— 接下來怎麼看 —")
    if g:
        L.append("波動：淨GEX為負，明天大震機率 20%（正值時11%）。" if g[2] < 0 else "波動：淨GEX為正，明天大震機率 11%，偏正常。")
    L.append(direction(s))
    return "\n".join(L)


if __name__ == "__main__":
    try:
        print({"morning": morning, "intra": intra, "evening": evening}[sys.argv[1]]())
    except NoPush as e:
        print("NO_PUSH", e)
