#!/usr/bin/env python3
"""梁邦儀兩年線(480日)/三年線(720日)長線觀察回測+每日讀數。
來源 2026-12-28 主張加權跌破月/季/半年/年線後觀察480日線33,000-35,000、
720日線28,600，月MACD死叉警戒不猜底。觀察層不進燈號。
資料 Yahoo ^TWII 日收盤。live() 寫 docs/data/liang_long_ma.json。"""
import urllib.request, json, datetime, statistics, os

def fetch():
    url="https://query1.finance.yahoo.com/v8/finance/chart/%5ETWII?period1=0&period2=9999999999&interval=1d"
    req=urllib.request.Request(url,headers={'User-Agent':'Mozilla/5.0'})
    d=json.load(urllib.request.urlopen(req,timeout=30)); r=d['chart']['result'][0]
    return [(datetime.datetime.fromtimestamp(t,datetime.timezone.utc).date().isoformat(),x)
            for t,x in zip(r['timestamp'],r['indicators']['quote'][0]['close']) if x]

def analyze(rows):
    closes=[x for _,x in rows]
    def ma(i,n): return sum(closes[i-n+1:i+1])/n if i>=n-1 else None
    # 跌破年線(240)且距480線>5%事件，後480交易日是否觸480/720線
    eps=[];last=-999
    for i in range(720,len(rows)-1):
        if closes[i-1]>=ma(i-1,240) and closes[i]<ma(i,240) and closes[i]>ma(i,480)*1.05 and i-last>120:
            last=i;fut=closes[i:i+481]
            h4=next((j for j in range(len(fut)) if fut[j]<=ma(i+j,480)),None)
            h7=next((j for j in range(len(fut)) if fut[j]<=ma(i+j,720)),None)
            eps.append(dict(date=rows[i][0],close=round(closes[i]),dist480=round((closes[i]/ma(i,480)-1)*100,1),
                            min_pct=round((min(fut)/closes[i]-1)*100,1),hit480_d=h4,hit720_d=h7))
    # 480線支撐測試
    sup=[];last=-999
    for i in range(720,len(rows)-120):
        m=ma(i,480)
        if m*0.98<=closes[i]<=m*1.02 and max(closes[i-60:i])>m*1.05 and i-last>120:
            last=i;fut=closes[i:i+121]
            up=next((j for j,x in enumerate(fut) if x>=closes[i]*1.10),999)
            dn=next((j for j,x in enumerate(fut) if x<=ma(i+j,480)*0.95),999)
            sup.append(dict(date=rows[i][0],result='bounce' if up<dn else 'break' if dn<up else 'none'))
    i=len(rows)-1
    reading=dict(date=rows[i][0],close=round(closes[i],2),
        ma={str(n):round(ma(i,n),1) for n in (20,60,120,240,480,720)},
        dist={str(n):round((closes[i]/ma(i,n)-1)*100,2) for n in (20,60,120,240,480,720)})
    prior=[e for e in eps if e['date']<'2026-01-01']
    return dict(reading=reading,episodes=eps,
        summary=dict(n_prior=len(prior),hit480=sum(e['hit480_d'] is not None for e in prior),
            hit720=sum(e['hit720_d'] is not None for e in prior),
            median_min_pct=round(statistics.median(e['min_pct'] for e in prior),1),
            median_dist480=round(statistics.median(e['dist480'] for e in prior),1),
            support_n=len(sup),support_bounce=sum(s['result']=='bounce' for s in sup),
            support_break=sum(s['result']=='break' for s in sup)),
        method='Yahoo ^TWII日收盤1997起；事件=收盤跌破240日線且距480日線>5%、間隔>120交易日，後480交易日觸線以當時均線計；支撐=回測480線±2%後120日先漲10%或先跌破線下5%')

def live():
    rows=fetch()
    # 排除未收盤的今日盤中值：台北時間15:00前丟棄今日
    now=datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=8)))
    if now.hour<15: rows=[r for r in rows if r[0]<now.date().isoformat()]
    out=analyze(rows); out['updated']=rows[-1][0]
    p=os.path.join(os.path.dirname(__file__),'..','docs','data','liang_long_ma.json')
    os.makedirs(os.path.dirname(p),exist_ok=True)
    with open(p,'w',encoding='utf-8') as f: json.dump(out,f,ensure_ascii=False,indent=1)
    print(out['reading'],out['summary']); return out

if __name__=='__main__': live()
