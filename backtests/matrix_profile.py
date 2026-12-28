#!/usr/bin/env python3
"""矩陣輪廓(Matrix Profile)相似走勢觀察回測+每日讀數。
來源 AlansPaPa @alanspapa 2026-12-28 09:18台北主張台積電自身歷史
子序列長度20、Top4距離0.866-1.232、歷史相似段2019 vs 2026，
明說非目前走勢預測。本站版：目前最近m日走勢找歷史最相似段，
看相似段之後5/20/60日報酬分布，驗證相似度有無預測力。
觀察層不進燈號。資料 Yahoo ^TWII / 2330.TW 日收盤(還原)。
live() 寫 docs/data/matrix_profile.json（回測摘要凍結不覆寫，
backtest 模式重算摘要）。"""
import urllib.request, json, datetime, statistics, os, sys, math
from operator import mul

SYMBOLS = [('twii', '%5ETWII', '加權指數'), ('tsmc', '2330.TW', '台積電2330')]

def fetch(sym):
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{sym}?period1=0&period2=9999999999&interval=1d&events=div,splits"
    req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
    d = json.load(urllib.request.urlopen(req, timeout=30)); r = d['chart']['result'][0]
    ind = r['indicators']
    closes = (ind.get('adjclose') or [{}])[0].get('adjclose') or ind['quote'][0]['close']
    return [(datetime.datetime.fromtimestamp(t, datetime.timezone.utc).date().isoformat(), x)
            for t, x in zip(r['timestamp'], closes) if x]

class Series:
    def __init__(self, rows):
        self.dates = [d for d, _ in rows]; self.c = [x for _, x in rows]
        self.n = len(rows)
        self.ps = [0.0]; self.ps2 = [0.0]
        for x in self.c:
            self.ps.append(self.ps[-1] + x); self.ps2.append(self.ps2[-1] + x * x)
    def win_stat(self, s, m):
        mu = (self.ps[s + m] - self.ps[s]) / m
        var = (self.ps2[s + m] - self.ps2[s]) / m - mu * mu
        return mu, math.sqrt(var) if var > 0 else 0.0
    def distances(self, q_end, m, max_cand_end):
        """query=結尾在q_end的m日走勢；候選段結尾<=max_cand_end。
        回傳 [(dist, cand_start)]，dist=z-normalize歐氏距離。"""
        qs = q_end - m + 1
        qmu, qsd = self.win_stat(qs, m)
        if qsd == 0: return []
        qz = [(x - qmu) / qsd for x in self.c[qs:q_end + 1]]
        out = []
        for s in range(0, max_cand_end - m + 2):
            mu, sd = self.win_stat(s, m)
            if sd == 0: continue
            corr = sum(map(mul, qz, self.c[s:s + m])) / m - qmu * 0  # qz已中心化
            corr = corr / sd
            # 上式: sum(qz*(x))/m/sd = corr（因sum(qz)=0，x的mu項消失）
            d2 = 2 * m * (1 - max(-1.0, min(1.0, corr)))
            out.append((math.sqrt(max(0.0, d2)), s))
        return out
    def topk(self, q_end, m, k, max_cand_end):
        cand = sorted(self.distances(q_end, m, max_cand_end))
        picked = []
        for dist, s in cand:
            if all(abs(s - p[1]) >= m for p in picked):
                picked.append((dist, s))
                if len(picked) >= k: break
        return picked
    def fwd(self, end_idx, h):
        if end_idx + h >= self.n: return None
        return (self.c[end_idx + h] / self.c[end_idx] - 1) * 100

def dist_stats(vals):
    vals = [v for v in vals if v is not None]
    if not vals: return None
    return dict(n=len(vals), median=round(statistics.median(vals), 2),
                mean=round(statistics.mean(vals), 2),
                up_pct=round(100 * sum(v > 0 for v in vals) / len(vals)),
                min=round(min(vals), 2), max=round(max(vals), 2))

def current(rows, m, k=4):
    s = Series(rows); q_end = s.n - 1
    # 候選段須與目前段不重疊，且留滿60日後續可結算分布
    max_cand_end = min(q_end - m, s.n - 1 - 60)
    picks = s.topk(q_end, m, k, max_cand_end)
    matches = []
    for dist, st in picks:
        e = st + m - 1
        matches.append(dict(start=s.dates[st], end=s.dates[e], dist=round(dist, 3),
                            seg_ret=round((s.c[e] / s.c[st] - 1) * 100, 2),
                            fwd={str(h): (round(s.fwd(e, h), 2) if s.fwd(e, h) is not None else None)
                                 for h in (5, 20, 60)}))
    return dict(m=m, query_start=s.dates[q_end - m + 1], query_end=s.dates[q_end],
                query_ret=round((s.c[q_end] / s.c[q_end - m + 1] - 1) * 100, 2),
                matches=matches,
                fwd_dist={str(h): dist_stats([mt['fwd'][str(h)] for mt in matches]) for h in (5, 20, 60)})

def backtest_one(rows, m):
    """walk-forward: 每20交易日一查詢，候選段結尾<=查詢段起點-1，
    預測=Top5相似段後20日報酬中位，實際=查詢後20日報酬。"""
    s = Series(rows); recs = []
    start_t = max(1000, m + 60)
    for t in range(start_t, s.n - 60, 20):
        picks = s.topk(t, m, 5, t - m)
        if len(picks) < 5: continue
        pred = statistics.median(s.fwd(st + m - 1, 20) for _, st in picks)
        ma60 = sum(s.c[t - 59:t + 1]) / 60
        recs.append(dict(date=s.dates[t], dist1=round(picks[0][0], 3),
                         pred20=round(pred, 2), act20=round(s.fwd(t, 20), 2),
                         act5=round(s.fwd(t, 5), 2), act60=round(s.fwd(t, 60), 2),
                         trend_up=s.c[t] > ma60))
    def metrics(rs):
        if len(rs) < 10: return dict(n=len(rs))
        sign = [r for r in rs if abs(r['pred20']) > 0.5]
        mp = statistics.mean(r['pred20'] for r in rs); ma = statistics.mean(r['act20'] for r in rs)
        cov = sum((r['pred20'] - mp) * (r['act20'] - ma) for r in rs)
        den = math.sqrt(sum((r['pred20'] - mp) ** 2 for r in rs) * sum((r['act20'] - ma) ** 2 for r in rs))
        return dict(n=len(rs),
                    corr=round(cov / den, 3) if den else None,
                    sign_n=len(sign),
                    sign_acc=round(100 * sum((r['pred20'] > 0) == (r['act20'] > 0) for r in sign) / len(sign), 1) if sign else None,
                    base_up=round(100 * sum(r['act20'] > 0 for r in rs) / len(rs), 1),
                    pred_up_act=round(statistics.mean(r['act20'] for r in rs if r['pred20'] > 0.5), 2) if any(r['pred20'] > 0.5 for r in rs) else None,
                    pred_dn_act=round(statistics.mean(r['act20'] for r in rs if r['pred20'] < -0.5), 2) if any(r['pred20'] < -0.5 for r in rs) else None)
    ds = sorted(r['dist1'] for r in recs)
    lo = ds[len(ds) // 3]; hi = ds[2 * len(ds) // 3]
    agree = [r for r in recs if (r['pred20'] > 0) == r['trend_up']]
    disagree = [r for r in recs if (r['pred20'] > 0) != r['trend_up']]
    return dict(m=m, all=metrics(recs),
                dist_low=metrics([r for r in recs if r['dist1'] <= lo]),
                dist_high=metrics([r for r in recs if r['dist1'] > hi]),
                combo_trend_agree=metrics(agree), combo_trend_disagree=metrics(disagree),
                period=[recs[0]['date'], recs[-1]['date']] if recs else None)

def analyze(all_rows, with_backtest=False):
    out = dict(symbols={}, method='Yahoo日收盤(還原)；z-normalize歐氏距離(矩陣輪廓口徑)，'
               '候選段與目前段不重疊且留滿60日後續；Top4再做非重疊去重(段起點間隔>=m)。'
               '回測walk-forward每20交易日查詢、候選只用查詢段之前資料、預測=Top5相似段後20日中位，'
               '組合=預測方向與60日均線趨勢同向/反向分開。毛報酬未扣成本。')
    for key, sym, name in SYMBOLS:
        rows = all_rows[key]
        entry = dict(name=name, date=rows[-1][0], close=round(rows[-1][1], 2),
                     current={str(m): current(rows, m) for m in (20, 60)})
        if with_backtest:
            entry['backtest'] = {str(m): backtest_one(rows, m) for m in (10, 20, 40, 60)}
        out['symbols'][key] = entry
    out['updated'] = max(r[-1][0] for r in all_rows.values())
    return out

def load_rows():
    now = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=8)))
    all_rows = {}
    for key, sym, _ in SYMBOLS:
        rows = fetch(sym)
        if now.hour < 15: rows = [r for r in rows if r[0] < now.date().isoformat()]
        all_rows[key] = rows
    return all_rows

def json_path():
    return os.path.join(os.path.dirname(__file__), '..', 'docs', 'data', 'matrix_profile.json')

def live(with_backtest=False):
    out = analyze(load_rows(), with_backtest=with_backtest)
    p = json_path()
    if not with_backtest and os.path.exists(p):
        try:
            old = json.load(open(p, encoding='utf-8'))
            for key in out['symbols']:
                if 'backtest' in old.get('symbols', {}).get(key, {}):
                    out['symbols'][key]['backtest'] = old['symbols'][key]['backtest']
        except Exception:
            pass
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    for key, e in out['symbols'].items():
        for m, cur in e['current'].items():
            print(key, e['date'], 'm=' + m, 'query', cur['query_start'], cur['query_ret'],
                  [(mt['start'], mt['dist']) for mt in cur['matches']])
    return out

def selftest():
    rows = [(f'2020-01-{(i % 28) + 1:02d}', 100 + 10 * math.sin(i / 5)) for i in range(400)]
    cur = current(rows, 20)
    assert cur['matches'] and cur['matches'][0]['dist'] < 1.0, cur
    print('selftest ok', cur['matches'][0])

if __name__ == '__main__':
    if len(sys.argv) > 1 and sys.argv[1] == 'selftest':
        selftest()
    elif len(sys.argv) > 1 and sys.argv[1] == 'backtest':
        out = live(with_backtest=True)
        print(json.dumps({k: v.get('backtest') for k, v in out['symbols'].items()},
                         ensure_ascii=False, indent=1))
    else:
        live()
