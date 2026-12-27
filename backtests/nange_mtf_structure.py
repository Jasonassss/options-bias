# 南哥多週期裸K結構觀察（觀察層・不進燈號，2026-12-27 加入）
# 來源：南哥量化交易 @steven821212 2026-12-27 10:23 台北時間主張
# 純日盤 4H 多頭 + 1H 多頭同向才切 5 分K找進場：掃流動性低點
# Sweep -> 結構突破 BOS（實體收盤站上前高）-> 回測收紅確認進場，
# 停損 Sweep 外退 0.2%，停利 2R，夜盤只監控不出新倉；空方對稱。
# 作者未公開趨勢定義、無勝率/總筆數/期望值彙總，本檔全部是
# 本站代理版（非原版），參數先寫死再跑、幾組並列不挑最好看。
#
# 資料限制（明標）：台指期免費 5 分K歷史只有期交所「前30個
# 交易日期貨每筆成交資料」，repo build_kbars.py 每日合成累積在
# docs/data/kline_5m.json（保留60個交易日、當天量最大月合約，
# 換月有跳空）。抓不到長歷史，不編造；另用 Yahoo ^TWII 5分K
# （約60天、只有日盤、加權指數非台指期）當較長代理對照。
#
# 用法：
#   python3 nange_mtf_structure.py backtest        # 台指期 kline_5m
#   python3 nange_mtf_structure.py backtest-yahoo  # 加權 ^TWII 代理
#   python3 nange_mtf_structure.py live            # 每日結算寫 json
#   python3 nange_mtf_structure.py selftest
import json, os, statistics as st, sys, urllib.request
from datetime import datetime, timedelta, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TW = timezone(timedelta(hours=8))
OUT = os.path.join(ROOT, "docs", "data", "nange_mtf.json")
K5 = os.path.join(ROOT, "docs", "data", "kline_5m.json")

# ---- 寫死的代理參數（改參數要同步改卡片與⑦，不可只挑好看的）----
P = dict(
    lookback=12,        # Sweep/BOS 參考窗：同日盤前12根5分K（1小時）
    min_prior=6,        # 同日盤至少先有6根才找 Sweep
    reclaim_bars=1,     # Sweep 當根收回參考低點上方（嚴格版）
    bos_bars=12,        # Sweep 後12根內要 BOS
    retest_bars=12,     # BOS 後12根內要回測確認
    retest_tol=0.001,   # 回測低點距 BOS 價 0.1% 內
    stop_buf=0.002,     # 停損 = Sweep 極值外退 0.2%（作者規則）
    target_r=2.0,       # 停利 2R（作者規則）
    max_hold_days=5,    # 最多抱5個交易日，夜盤只監控停損/停利
    cost_pts=7.0,       # 來回成本+滑價約7點（稅+手續費+2點滑價/邊）
)

def bar(tmin, o, h, l, c, v=0, night=0):
    dt = datetime.fromtimestamp(tmin * 60, TW)
    return dict(t=tmin, dt=dt, o=o, h=h, l=l, c=c, v=v, night=bool(night),
                date=dt.strftime("%Y-%m-%d"))

def load_txf(path=K5):
    d = json.load(open(path, encoding="utf-8"))
    return [bar(b[0], b[1], b[2], b[3], b[4], b[5], b[6]) for b in d["bars"]]

def fetch_yahoo():
    url = ("https://query1.finance.yahoo.com/v8/finance/chart/%5ETWII"
           "?range=60d&interval=5m")
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    d = json.load(urllib.request.urlopen(req, timeout=30))["chart"]["result"][0]
    q = d["indicators"]["quote"][0]
    out = []
    for i, t in enumerate(d["timestamp"]):
        if q["close"][i] is None:
            continue
        out.append(bar(t // 60, q["open"][i], q["high"][i], q["low"][i],
                       q["close"][i], q["volume"][i] or 0, 0))
    return out

# ---- 趨勢：4H / 1H 兩種定義、兩種資料來源，全部並列 ----
def resample(bars, minutes, source, session_start_min):
    """source=day：只用日盤K，時段錨定合成（1H=12根、4H=48根，
    日盤尾段不足一根照樣收一根並標 partial）。
    source=all：日+夜盤，時鐘對齊合成。回傳已收盤K（含 end_t）。"""
    groups, order = {}, []
    for b in bars:
        if source == "day" and b["night"]:
            continue
        if source == "day":
            mins = b["dt"].hour * 60 + b["dt"].minute - session_start_min
            key = (b["date"], mins // minutes)
        else:
            key = (b["t"] // minutes,)
        if key not in groups:
            groups[key] = dict(t=b["t"], o=b["o"], h=b["h"], l=b["l"],
                               c=b["c"], n=0, dt=b["dt"])
            order.append(key)
        g = groups[key]
        g["h"] = max(g["h"], b["h"]); g["l"] = min(g["l"], b["l"])
        g["c"] = b["c"]; g["n"] += 1; g["end_t"] = b["t"] + 5
    out = [groups[k] for k in order]
    for g in out:
        g["partial"] = g["n"] < minutes // 5
    return out

def swings(tf, k=2):
    """分形擺盪高低點，右邊 k 根確認後才成立（不偷看未來）。"""
    highs, lows = [], []
    for i in range(k, len(tf) - k):
        if all(tf[i]["h"] > tf[j]["h"] for j in range(i - k, i + k + 1) if j != i):
            highs.append((tf[i + k]["end_t"], tf[i]["h"]))
        if all(tf[i]["l"] < tf[j]["l"] for j in range(i - k, i + k + 1) if j != i):
            lows.append((tf[i + k]["end_t"], tf[i]["l"]))
    return highs, lows

def trend_series(tf, method, minutes=60):
    """回傳 [(生效epoch分鐘, +1多/-1空/0中性, 說明)]，只用已收盤K。
    bos=最後一次結構突破方向（收上擺盪高=多、收破擺盪低=空，
    裸K結構趨勢的標準讀法，主口徑）；structure=嚴格HH+HL/LH+LL；
    ma=收盤與均線同向。"""
    out = []
    if method == "bos":
        highs, lows = swings(tf)
        cur, why = 0, "尚無結構突破"
        for g in tf:
            hs = [v for t, v in highs if t <= g["end_t"]]
            ls = [v for t, v in lows if t <= g["end_t"]]
            if hs and g["c"] > hs[-1]:
                cur, why = 1, f"{g['dt']:%m/%d}收{g['c']:,.0f}站上擺盪高{hs[-1]:,.0f}後未跌破擺盪低"
            elif ls and g["c"] < ls[-1]:
                cur, why = -1, f"{g['dt']:%m/%d}收{g['c']:,.0f}跌破擺盪低{ls[-1]:,.0f}後未站上擺盪高"
            out.append((g["end_t"], cur, why))
    elif method == "structure":
        highs, lows = swings(tf)
        # 每根TF收盤時，用當時已確認的最後兩個擺盪高/低判 HH+HL / LH+LL
        for g in tf:
            hs = [v for t, v in highs if t <= g["end_t"]][-2:]
            ls = [v for t, v in lows if t <= g["end_t"]][-2:]
            if len(hs) < 2 or len(ls) < 2:
                out.append((g["end_t"], 0, "擺盪點不足"))
            elif hs[1] > hs[0] and ls[1] > ls[0]:
                out.append((g["end_t"], 1, f"HH {hs[0]:,.0f}->{hs[1]:,.0f}、HL {ls[0]:,.0f}->{ls[1]:,.0f}"))
            elif hs[1] < hs[0] and ls[1] < ls[0]:
                out.append((g["end_t"], -1, f"LH {hs[0]:,.0f}->{hs[1]:,.0f}、LL {ls[0]:,.0f}->{ls[1]:,.0f}"))
            else:
                out.append((g["end_t"], 0, "高低點不同向"))
    else:  # ma：收盤在均線上且均線向上=多，反之=空
        n = 10 if minutes >= 240 else 20  # 4H用10、1H用20
        closes = [g["c"] for g in tf]
        for i, g in enumerate(tf):
            if i < n:
                out.append((g["end_t"], 0, "均線暖身不足")); continue
            ma = sum(closes[i - n + 1:i + 1]) / n
            ma_prev = sum(closes[i - n:i]) / n
            if g["c"] > ma and ma > ma_prev:
                out.append((g["end_t"], 1, f"收{g['c']:,.0f}>MA{n} {ma:,.0f}且均線向上"))
            elif g["c"] < ma and ma < ma_prev:
                out.append((g["end_t"], -1, f"收{g['c']:,.0f}<MA{n} {ma:,.0f}且均線向下"))
            else:
                out.append((g["end_t"], 0, f"收{g['c']:,.0f}、MA{n} {ma:,.0f}不同向"))
    return out

def trend_at(series, tmin):
    cur = (0, "無資料")
    for end_t, d, why in series:
        if end_t <= tmin:
            cur = (d, why)
        else:
            break
    return cur

# ---- 5分K Sweep -> BOS -> 回測 狀態機 ----
def find_setups(day_bars, p):
    """只在給定時段K（日盤或夜盤）內找型態，回傳候選進場清單。
    每筆含方向、Sweep/BOS/回測時間與價位、進場K索引（day_bars內）。"""
    setups = []
    by_date = {}
    for i, b in enumerate(day_bars):
        by_date.setdefault(b["date"] if not b["night"] else
                           (b["dt"] - timedelta(hours=15)).strftime("%Y-%m-%d"),
                           []).append(i)
    for date, idxs in sorted(by_date.items()):
        for pos in range(len(idxs)):
            i = idxs[pos]
            prior = idxs[max(0, pos - p["lookback"]):pos]
            if len(prior) < p["min_prior"]:
                continue
            for direction in (1, -1):
                if direction == 1:
                    ref = min(day_bars[j]["l"] for j in prior)
                    bos_level = max(day_bars[j]["h"] for j in prior)
                    if not (day_bars[i]["l"] < ref and day_bars[i]["c"] > ref):
                        continue
                    extreme = day_bars[i]["l"]
                else:
                    ref = max(day_bars[j]["h"] for j in prior)
                    bos_level = min(day_bars[j]["l"] for j in prior)
                    if not (day_bars[i]["h"] > ref and day_bars[i]["c"] < ref):
                        continue
                    extreme = day_bars[i]["h"]
                # BOS：其後 bos_bars 根內實體收盤穿越 bos_level
                bos_pos = None
                for q in range(pos + 1, min(len(idxs), pos + 1 + p["bos_bars"])):
                    b = day_bars[idxs[q]]
                    if direction == 1:
                        extreme = min(extreme, b["l"]) if q == pos else extreme
                        if b["c"] < extreme:
                            break
                        if b["c"] > bos_level:
                            bos_pos = q; break
                    else:
                        if b["c"] > extreme:
                            break
                        if b["c"] < bos_level:
                            bos_pos = q; break
                if bos_pos is None:
                    continue
                # 回測：BOS 後 retest_bars 根內回到 bos_level 附近、
                # 收盤站回正確邊且K棒同向（多收紅=收>開、空收黑）
                for q in range(bos_pos + 1,
                               min(len(idxs), bos_pos + 1 + p["retest_bars"])):
                    b = day_bars[idxs[q]]
                    if direction == 1:
                        touched = b["l"] <= bos_level * (1 + p["retest_tol"])
                        ok = touched and b["c"] > bos_level and b["c"] > b["o"]
                        dead = b["c"] < extreme
                    else:
                        touched = b["h"] >= bos_level * (1 - p["retest_tol"])
                        ok = touched and b["c"] < bos_level and b["c"] < b["o"]
                        dead = b["c"] > extreme
                    if dead:
                        break
                    if ok:
                        setups.append(dict(
                            direction=direction, date=date,
                            sweep_i=i, bos_i=idxs[bos_pos], retest_i=idxs[q],
                            sweep_extreme=extreme, bos_level=bos_level,
                            ref_level=ref))
                        break
    return setups

def find_setups_swing(day_bars, p):
    """主口徑：Sweep=刺破最近已確認擺盪低/高（36根內）後3根內收回；
    BOS=實體收盤穿越 Sweep 前的內部擺盪高/低；回測同區間版。
    作者兩案例（11/10多42,353停41,788、11/23空36,093停36,858）
    的停損反推 Sweep 極值約41,873/36,786，與此口徑量級相符，
    區間版（前12根高低）BOS 價太遠、型態太少，列對照組。"""
    setups = []
    by_date = {}
    for i, b in enumerate(day_bars):
        by_date.setdefault(b["date"] if not b["night"] else
                           (b["dt"] - timedelta(hours=15)).strftime("%Y-%m-%d"),
                           []).append(i)
    for date, idxs in sorted(by_date.items()):
        # 同日時段內的擺盪點（分形k=2，確認位置=擺盪位置+2）
        sh, sl = {}, {}
        for pos in range(2, len(idxs) - 2):
            b = day_bars[idxs[pos]]
            if all(b["h"] > day_bars[idxs[q]]["h"]
                   for q in range(pos - 2, pos + 3) if q != pos):
                sh[pos] = b["h"]
            if all(b["l"] < day_bars[idxs[q]]["l"]
                   for q in range(pos - 2, pos + 3) if q != pos):
                sl[pos] = b["l"]
        for pos in range(len(idxs)):
            for direction in (1, -1):
                refs = sl if direction == 1 else sh
                cand = [q for q in refs if q + 2 < pos and pos - q <= 36]
                if not cand:
                    continue
                ref_pos = max(cand); ref = refs[ref_pos]
                b = day_bars[idxs[pos]]
                if direction == 1:
                    if not b["l"] < ref:
                        continue
                elif not b["h"] > ref:
                    continue
                # 3根內收回參考價
                reclaim = None; extreme = b["l"] if direction == 1 else b["h"]
                for q in range(pos, min(len(idxs), pos + 3)):
                    bb = day_bars[idxs[q]]
                    extreme = min(extreme, bb["l"]) if direction == 1 \
                        else max(extreme, bb["h"])
                    if (direction == 1 and bb["c"] > ref) or \
                       (direction == -1 and bb["c"] < ref):
                        reclaim = q; break
                if reclaim is None:
                    continue
                # BOS 價：ref 擺盪點到 Sweep 之間的內部擺盪高/低極值
                inner = (sh if direction == 1 else sl)
                vals = [v for q, v in inner.items() if ref_pos < q < pos]
                if vals:
                    bos_level = max(vals) if direction == 1 else min(vals)
                else:
                    seg = [day_bars[idxs[q]] for q in range(ref_pos, pos)]
                    bos_level = max(x["h"] for x in seg) if direction == 1 \
                        else min(x["l"] for x in seg)
                bos_pos = None
                for q in range(reclaim + 1,
                               min(len(idxs), reclaim + 1 + p["bos_bars"])):
                    bb = day_bars[idxs[q]]
                    if direction == 1:
                        if bb["c"] < extreme:
                            break
                        if bb["c"] > bos_level:
                            bos_pos = q; break
                    else:
                        if bb["c"] > extreme:
                            break
                        if bb["c"] < bos_level:
                            bos_pos = q; break
                if bos_pos is None:
                    continue
                for q in range(bos_pos + 1,
                               min(len(idxs), bos_pos + 1 + p["retest_bars"])):
                    bb = day_bars[idxs[q]]
                    if direction == 1:
                        ok = bb["l"] <= bos_level * (1 + p["retest_tol"]) \
                            and bb["c"] > bos_level and bb["c"] > bb["o"]
                        dead = bb["c"] < extreme
                    else:
                        ok = bb["h"] >= bos_level * (1 - p["retest_tol"]) \
                            and bb["c"] < bos_level and bb["c"] < bb["o"]
                        dead = bb["c"] > extreme
                    if dead:
                        break
                    if ok:
                        setups.append(dict(
                            direction=direction, date=date,
                            sweep_i=idxs[pos], bos_i=idxs[bos_pos],
                            retest_i=idxs[q], sweep_extreme=extreme,
                            bos_level=bos_level, ref_level=ref))
                        break
    # 同方向同回測K去重，保留最早 Sweep
    seen, out = set(), []
    for s in sorted(setups, key=lambda x: (x["retest_i"], x["sweep_i"])):
        k = (s["direction"], s["retest_i"])
        if k not in seen:
            seen.add(k); out.append(s)
    return out

def settle_trade(bars, entry_i, direction, entry, stop, target, p,
                 flatten_day=False, gap_at_open=True):
    """從 entry_i（含）逐根結算；同根同時碰停損停利算停損先到；
    跳空穿價以開盤價出場。回傳 (出場價, 原因, 出場K索引)。"""
    entry_date = bars[entry_i]["date"]
    day_dates = []
    for b in bars[entry_i:]:
        if not b["night"] and b["date"] not in day_dates:
            day_dates.append(b["date"])
    last_date = day_dates[min(p["max_hold_days"], len(day_dates) - 1)] \
        if day_dates else entry_date
    for j in range(entry_i, len(bars)):
        b = bars[j]
        if flatten_day and not b["night"] and b["date"] == entry_date:
            nxt = bars[j + 1] if j + 1 < len(bars) else None
            if nxt is None or nxt["night"] or nxt["date"] != entry_date:
                return b["c"], "日盤收盤出場", j
        if direction == 1:
            if b["o"] <= stop and j > entry_i and gap_at_open:
                return b["o"], "跳空停損", j
            if b["l"] <= stop:
                return stop, "停損", j
            if b["o"] >= target and j > entry_i and gap_at_open:
                return b["o"], "跳空停利", j
            if b["h"] >= target:
                return target, "停利2R", j
        else:
            if b["o"] >= stop and j > entry_i and gap_at_open:
                return b["o"], "跳空停損", j
            if b["h"] >= stop:
                return stop, "停損", j
            if b["o"] <= target and j > entry_i and gap_at_open:
                return b["o"], "跳空停利", j
            if b["l"] <= target:
                return target, "停利2R", j
        if not b["night"] and b["date"] == last_date:
            nxt = bars[j + 1] if j + 1 < len(bars) else None
            if nxt is None or nxt["night"] or nxt["date"] != last_date:
                return b["c"], f"抱滿{p['max_hold_days']}個交易日出場", j
    return None, "資料結束未結算", None

def run(bars, method="bos", source="day", entry_session="day",
        p=None, flatten_day=False, trend_filter=True,
        session_start_min=8 * 60 + 45, entry_style="swing",
        gap_at_open=True):
    p = dict(P, **(p or {}))
    tf4 = resample(bars, 240, source, session_start_min)
    tf1 = resample(bars, 60, source, session_start_min)
    s4 = trend_series(tf4, method, 240)
    s1 = trend_series(tf1, method, 60)
    sess_bars = [b for b in bars if b["night"] == (entry_session == "night")]
    setups = find_setups_swing(sess_bars, p) if entry_style == "swing" \
        else find_setups(sess_bars, p)
    index_of = {id(b): i for i, b in enumerate(bars)}
    trades, skipped_busy, skipped_trend = [], 0, 0
    busy_until_t = -1
    for s in sorted(setups, key=lambda x: sess_bars[x["retest_i"]]["t"]):
        retest_bar = sess_bars[s["retest_i"]]
        if retest_bar["t"] <= busy_until_t:
            skipped_busy += 1; continue
        d4, _ = trend_at(s4, retest_bar["t"])
        d1, _ = trend_at(s1, retest_bar["t"])
        if trend_filter and not (d4 == s["direction"] and d1 == s["direction"]):
            skipped_trend += 1; continue
        # 進場：回測確認後下一根同時段K開盤
        nxt = [b for b in sess_bars if b["t"] > retest_bar["t"]]
        if not nxt:
            continue
        entry_bar = nxt[0]
        entry = entry_bar["o"]
        if s["direction"] == 1:
            stop = s["sweep_extreme"] * (1 - p["stop_buf"])
            risk = entry - stop
            target = entry + p["target_r"] * risk
        else:
            stop = s["sweep_extreme"] * (1 + p["stop_buf"])
            risk = stop - entry
            target = entry - p["target_r"] * risk
        if risk <= 0:
            continue
        exit_px, reason, exit_i = settle_trade(
            bars, index_of[id(entry_bar)], s["direction"], entry, stop,
            target, p, flatten_day, gap_at_open)
        trade = dict(
            direction=s["direction"],
            sweep_time=sess_bars[s["sweep_i"]]["dt"].strftime("%Y-%m-%d %H:%M"),
            bos_time=sess_bars[s["bos_i"]]["dt"].strftime("%Y-%m-%d %H:%M"),
            retest_time=retest_bar["dt"].strftime("%Y-%m-%d %H:%M"),
            entry_time=entry_bar["dt"].strftime("%Y-%m-%d %H:%M"),
            entry=round(entry, 1), stop=round(stop, 1),
            target=round(target, 1), risk_pts=round(risk, 1),
            risk_pct=round(risk / entry * 100, 2),
            bos_level=round(s["bos_level"], 1),
            sweep_extreme=round(s["sweep_extreme"], 1),
            trend4=d4, trend1=d1, exit_reason=reason)
        if exit_px is None:
            trade.update(exit=None, r=None, pts=None)
            busy_until_t = 10 ** 12
        else:
            pts = (exit_px - entry) * s["direction"] - p["cost_pts"]
            trade.update(
                exit_time=bars[exit_i]["dt"].strftime("%Y-%m-%d %H:%M"),
                exit=round(exit_px, 1), pts=round(pts, 1),
                r=round(pts / risk, 3),
                exit_session="夜盤" if bars[exit_i]["night"] else "日盤")
            busy_until_t = bars[exit_i]["t"]
        trades.append(trade)
    return dict(trades=trades, setups=len(setups),
                skipped_busy=skipped_busy, skipped_trend=skipped_trend,
                tf4=tf4, tf1=tf1, s4=s4, s1=s1)

def stats(trades):
    done = [t for t in trades if t["r"] is not None]
    if not done:
        return dict(n=0, open=len(trades))
    rs = [t["r"] for t in done]
    wins = [r for r in rs if r > 0]
    cum, peak, maxdd = 0.0, 0.0, 0.0
    for r in rs:
        cum += r; peak = max(peak, cum); maxdd = min(maxdd, cum - peak)
    return dict(
        n=len(done), open=len(trades) - len(done),
        win_pct=round(len(wins) / len(rs) * 100, 1),
        expectancy_r=round(st.mean(rs), 3),
        total_r=round(sum(rs), 2),
        median_r=round(st.median(rs), 3),
        best_r=round(max(rs), 2), worst_r=round(min(rs), 2),
        max_dd_r=round(maxdd, 2),
        avg_pts=round(st.mean([t["pts"] for t in done]), 1),
        total_pts=round(sum(t["pts"] for t in done), 1),
        avg_risk_pts=round(st.mean([t["risk_pts"] for t in done]), 1),
        r_dist=dict(
            stop=sum(1 for t in done if "停損" in t["exit_reason"]),
            target=sum(1 for t in done if "停利" in t["exit_reason"]),
            time_exit=sum(1 for t in done
                          if "停損" not in t["exit_reason"]
                          and "停利" not in t["exit_reason"])),
        long_n=sum(1 for t in done if t["direction"] == 1),
        short_n=sum(1 for t in done if t["direction"] == -1),
        exit_night=sum(1 for t in done if t.get("exit_session") == "夜盤"),
        exit_day=sum(1 for t in done if t.get("exit_session") == "日盤"))

def variants(bars, session_start_min=8 * 60 + 45, gap_at_open=True):
    """幾組定義並列跑，不挑最好看；primary 是卡片主口徑。"""
    defs = [
        ("primary_BOS趨勢_日盤趨勢", dict(method="bos", source="day")),
        ("BOS趨勢_全盤趨勢", dict(method="bos", source="all")),
        ("嚴格HHHL趨勢_日盤趨勢", dict(method="structure", source="day")),
        ("均線趨勢_日盤趨勢", dict(method="ma", source="day")),
        ("均線趨勢_全盤趨勢", dict(method="ma", source="all")),
        ("無趨勢濾網_只看5分型態", dict(trend_filter=False)),
        ("區間版進場_BOS趨勢", dict(method="bos", source="day",
                                     entry_style="range")),
        ("primary_日盤收盤出場", dict(method="bos", source="day",
                                      flatten_day=True)),
        ("primary_夜盤也進場_對照", dict(method="bos", source="day",
                                          entry_session="night")),
        ("primary_回測容忍0.2%", dict(method="bos", source="day",
                                       p=dict(retest_tol=0.002))),
        ("primary_成本0點", dict(method="bos", source="day",
                                  p=dict(cost_pts=0))),
        ("primary_成本15點", dict(method="bos", source="day",
                                   p=dict(cost_pts=15))),
    ]
    out = {}
    for name, kw in defs:
        r = run(bars, session_start_min=session_start_min,
                gap_at_open=gap_at_open, **kw)
        out[name] = dict(stats=stats(r["trades"]), setups=r["setups"],
                         skipped_trend=r["skipped_trend"],
                         skipped_busy=r["skipped_busy"],
                         trades=r["trades"])
    return out

def current_reading(bars, session_start_min=8 * 60 + 45,
                    gap_at_open=True):
    last = bars[-1]
    day_bars = [b for b in bars if not b["night"]]
    reading = dict(
        data_through=last["dt"].strftime("%Y-%m-%d %H:%M"),
        data_through_session="夜盤" if last["night"] else "日盤",
        last_day_close=day_bars[-1]["c"] if day_bars else None,
        last_day_date=day_bars[-1]["date"] if day_bars else None,
        bars_total=len(bars),
        day_bars=len(day_bars),
        first_bar=bars[0]["dt"].strftime("%Y-%m-%d %H:%M"))
    for method in ("bos", "structure", "ma"):
        for source in ("day", "all"):
            tf4 = resample(bars, 240, source, session_start_min)
            tf1 = resample(bars, 60, source, session_start_min)
            d4, w4 = trend_at(trend_series(tf4, method, 240), last["t"] + 5)
            d1, w1 = trend_at(trend_series(tf1, method, 60), last["t"] + 5)
            reading[f"{method}_{source}"] = dict(
                trend4=d4, trend4_why=w4, trend1=d1, trend1_why=w1)
    r = run(bars, session_start_min=session_start_min,
            gap_at_open=gap_at_open)
    reading["primary_trades"] = r["trades"]
    reading["primary_stats"] = stats(r["trades"])
    open_t = [t for t in r["trades"] if t["r"] is None]
    reading["open_position"] = open_t[-1] if open_t else None
    return reading

def backtest(bars, label, session_start_min=8 * 60 + 45,
             gap_at_open=True):
    vs = variants(bars, session_start_min, gap_at_open)
    print(f"== {label}：{bars[0]['dt']:%Y-%m-%d %H:%M} ~ "
          f"{bars[-1]['dt']:%Y-%m-%d %H:%M}，共{len(bars)}根5分K ==")
    for name, v in vs.items():
        s = v["stats"]
        print(f"{name}: 型態{v['setups']} 趨勢擋下{v['skipped_trend']} "
              f"持倉跳過{v['skipped_busy']} 交易{s}")
        for t in v["trades"]:
            print("   ", t)
    print("目前讀數:", json.dumps(
        {k: v for k, v in current_reading(bars, session_start_min,
                                          gap_at_open).items()
         if k != "primary_trades"}, ensure_ascii=False))
    return vs

def live():
    bars = load_txf()
    reading = current_reading(bars)
    old = {}
    if os.path.exists(OUT):
        try:
            old = json.load(open(OUT, encoding="utf-8"))
        except Exception:
            old = {}
    # 回測摘要首次凍結，之後 kline_5m 滾動視窗改變不覆寫凍結值；
    # 另存最新重算值供對照，兩者分開標。
    frozen = old.get("backtest_frozen")
    vs = variants(bars)
    summary = {k: dict(stats=v["stats"], setups=v["setups"],
                       skipped_trend=v["skipped_trend"])
               for k, v in vs.items()}
    if not frozen:
        frozen = dict(frozen_on=reading["data_through"], variants=summary,
                      primary_trades=vs["primary_BOS趨勢_日盤趨勢"]["trades"])
    # 前向訊號登錄：2026-12-28 起才算前向（之前的交易在凍結回測裡，
    # 不冒充前向樣本）；進場紀錄不覆寫，只補結算欄位
    log = {s["id"]: s for s in old.get("forward_log", [])}
    for t in [x for x in reading["primary_trades"]
              if x["entry_time"] >= "2026-12-28"]:
        sid = t["entry_time"] + ("_long" if t["direction"] == 1 else "_short")
        if sid not in log:
            log[sid] = dict(id=sid, **t)
        elif log[sid].get("r") is None and t["r"] is not None:
            for k in ("exit_time", "exit", "pts", "r", "exit_reason",
                      "exit_session"):
                log[sid][k] = t.get(k)
    data = dict(
        updated=reading["data_through"],
        method=("本站代理版（非南哥原版）：4H與1H結構趨勢（最後一次"
                "BOS方向：收上擺盪高=多、收破擺盪低=空，日盤K合成）"
                "同向，5分K刺破36根內最近擺盪低/高Sweep、3根內收回、"
                "12根內BOS實體穿越內部擺盪高/低、12根內回測BOS價"
                "0.1%內同向K確認，下一根日盤K開盤進場；"
                "停損Sweep極值外0.2%、停利2R、最多抱5個交易日、"
                "夜盤只監控停損停利不出新倉；來回成本滑價7點。"
                "資料=期交所每筆成交合成kline_5m（量最大月合約，"
                "免費歷史約30個交易日、repo累積保留60個交易日）"),
        reading={k: v for k, v in reading.items() if k != "primary_trades"},
        backtest_frozen=frozen,
        backtest_latest=dict(as_of=reading["data_through"], variants=summary),
        forward_log=sorted(log.values(), key=lambda x: x["entry_time"]),
        forward_stats=stats(list(log.values())))
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    print(json.dumps({k: data[k] for k in
                      ("updated", "reading", "forward_stats")},
                     ensure_ascii=False))
    return data

def selftest():
    # 合成：日盤連續5天，每根5分K；造一個多方 Sweep->BOS->回測
    bars, t = [], int(datetime(2026, 1, 5, 8, 45, tzinfo=TW).timestamp() // 60)
    px = 100.0
    for day in range(6):
        base = t + day * 1440
        for i in range(60):
            o = px; c = px + (0.05 if day < 5 else 0)
            bars.append(bar(base + i * 5, o, max(o, c) + 0.05,
                            min(o, c) - 0.05, c, 10, 0))
            px = c
    # 第6天（index 300..）手工型態：前12根高110低100
    for i in range(12):
        b = bars[300 + i]
        b.update(o=105, h=110, l=100, c=105)
    bars[312].update(o=101, h=102, l=99, c=101)      # Sweep 破100收回
    bars[313].update(o=101, h=111, l=101, c=110.5)   # BOS 收上110
    bars[314].update(o=110.2, h=110.6, l=109.95, c=110.4)  # 回測收紅
    bars[315].update(o=110.4, h=140, l=110.4, c=117)  # 進場後衝停利
    setups = find_setups([b for b in bars if not b["night"]], P)
    longs = [s for s in setups if s["direction"] == 1
             and s["sweep_extreme"] == 99]
    assert longs, setups
    s = longs[0]
    assert s["bos_level"] == 110, s
    stop = 99 * (1 - 0.002); entry = 110.4; risk = entry - stop
    target = entry + 2 * risk
    exit_px, reason, _ = settle_trade(bars, 315, 1, entry, stop, target, P)
    assert reason == "停利2R" and abs(exit_px - target) < 1e-9, (exit_px, reason)
    # 同根碰停損停利算停損
    bars[315].update(o=110.4, h=999, l=1, c=110)
    exit_px, reason, _ = settle_trade(bars, 315, 1, entry, stop, target, P)
    assert reason == "停損", reason
    print("selftest ok")

if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "backtest"
    if cmd == "selftest":
        selftest()
    elif cmd == "live":
        live()
    elif cmd == "backtest-yahoo":
        backtest(fetch_yahoo(), "加權指數^TWII 5分K代理（非台指期、"
                 "無夜盤K跳空以停損停利價計）",
                 session_start_min=9 * 60, gap_at_open=False)
    else:
        path = sys.argv[2] if len(sys.argv) > 2 else K5
        backtest(load_txf(path), "台指期 kline_5m（期交所每筆成交合成）")
