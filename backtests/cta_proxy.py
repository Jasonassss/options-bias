import json,urllib.request,urllib.parse,datetime,statistics,math
def fetch(sym):
 p1=int(datetime.datetime(2005,1,1,tzinfo=datetime.timezone.utc).timestamp()); p2=int(datetime.datetime(2026,12,24,tzinfo=datetime.timezone.utc).timestamp())
 url=f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(sym)}?period1={p1}&period2={p2}&interval=1d&events=div,split"
 req=urllib.request.Request(url,headers={'User-Agent':'Mozilla/5.0'})
 d=json.load(urllib.request.urlopen(req,timeout=30))['chart']['result'][0]
 q=d['indicators']['quote'][0]; adj=(d['indicators'].get('adjclose') or [{}])[0].get('adjclose')
 out=[]
 for k,t in enumerate(d['timestamp']):
  c=(adj[k] if adj and adj[k] else q['close'][k]); h=q['high'][k]; l=q['low'][k]
  if None not in (h,l,c):
   # scale h/l by adj ratio approx
   r=c/q['close'][k] if q['close'][k] else 1
   out.append(dict(date=datetime.datetime.fromtimestamp(t,datetime.timezone.utc).date().isoformat(),h=h*r,l=l*r,c=c))
 return out

def ma(c,n,i): return sum(c[i-n+1:i+1])/n if i>=n-1 else None
def rsi(c,n,i):
 if i<n: return None
 g=l=0
 for j in range(i-n+1,i+1):
  d=c[j]-c[j-1]; g+=max(d,0); l+=max(-d,0)
 return 100 if l==0 else 100-100/(1+g/l)
def ema_series(c,n):
 k=2/(n+1); out=[c[0]]
 for x in c[1:]: out.append(out[-1]+k*(x-out[-1]))
 return out

def analyze(sym,arr):
 c=[x['c'] for x in arr]; dates=[x['date'] for x in arr]
 e12=ema_series(c,12); e26=ema_series(c,26); macd=[a-b for a,b in zip(e12,e26)]; sig=ema_series(macd,9)
 score=[]; pos=[]
 for i in range(len(c)):
  if i<260: score.append(None); pos.append(None); continue
  comps=[c[i]>ma(c,20,i),c[i]>ma(c,50,i),c[i]>ma(c,100,i),c[i]>ma(c,200,i),
         ma(c,20,i)>ma(c,50,i),ma(c,50,i)>ma(c,200,i),
         c[i]>c[i-21],c[i]>c[i-63],c[i]>c[i-126],c[i]>c[i-252]]
  score.append(sum(comps))  # 0..10
  # vol-scaled multi-horizon momentum position proxy -1..1
  rets=[math.log(c[j]/c[j-1]) for j in range(i-59,i+1)]
  vol=statistics.pstdev(rets)*math.sqrt(252) or 0.2
  ms=[]
  for n in (21,63,126,252):
   ms.append(math.tanh((c[i]/c[i-n]-1)/(vol*math.sqrt(n/252)*1.5)))
  pos.append(sum(ms)/len(ms))
 def dedupe(idxs,gap=20):
  out=[];last=-999
  for i in idxs:
   if i-last>=gap: out.append(i);last=i
  return out
 def stats(idxs,label):
  idxs=dedupe([i for i in idxs if i+61<len(c)])
  print(f"\n{sym} {label}: n={len(idxs)} last={[dates[i] for i in idxs[-6:]]}")
  for seg,lo,hi in [('2006-2019','2006','2020'),('2020-2026','2020','2027'),('all','2006','2027')]:
   ev=[i for i in idxs if lo<=dates[i]<hi]
   if len(ev)<3: print(f" {seg} n={len(ev)}"); continue
   parts=[]
   for n in (5,10,20,60):
    rs=[(c[i+n]/c[i]-1)*100 for i in ev]
    dd=[(min(x['l'] for x in arr[i+1:i+n+1])/c[i]-1)*100 for i in ev]
    up=[(max(x['h'] for x in arr[i+1:i+n+1])/c[i]-1)*100 for i in ev]
    parts.append(f"{n}d {statistics.mean(rs):+.2f}% win{sum(r>0 for r in rs)/len(rs)*100:.0f}% dd{statistics.mean(dd):+.2f} up{statistics.mean(up):+.2f}")
   # continuation: new 20d low/high within 10d
   nl=sum(1 for i in ev if min(x['l'] for x in arr[i+1:i+11])<min(x['l'] for x in arr[i-19:i+1]))/len(ev)*100
   nh=sum(1 for i in ev if max(x['h'] for x in arr[i+1:i+11])>max(x['h'] for x in arr[i-19:i+1]))/len(ev)*100
   # realized vol next20 vs prior60
   rv=[]
   for i in ev:
    r=[math.log(c[j]/c[j-1]) for j in range(i+1,i+21)]; rv.append(statistics.pstdev(r)*math.sqrt(252)*100)
   print(f" {seg} n={len(ev)} | "+" | ".join(parts)+f" | newLow10 {nl:.0f}% newHigh10 {nh:.0f}% vol20 {statistics.mean(rv):.1f}%")
  return idxs
 print(f"\n===== {sym} {len(arr)} {dates[0]}..{dates[-1]} close={c[-1]:.2f} score={score[-1]} pos={pos[-1]:+.2f} MA20={ma(c,20,len(c)-1):.1f} MA50={ma(c,50,len(c)-1):.1f} MA200={ma(c,200,len(c)-1):.1f}")
 stats(list(range(260,len(c)-61,20)),'BASELINE every20d')
 # flip down variants
 stats([i for i in range(265,len(c)) if score[i] is not None and score[i-5]>=7 and score[i]<=4],'CTA flipDOWN score>=7-><=4 in5d')
 stats([i for i in range(265,len(c)) if score[i] is not None and score[i]-score[i-5]<=-3],'CTA score drop>=3 in5d')
 stats([i for i in range(265,len(c)) if pos[i]-pos[i-5]<=-0.5],'CTA position drop>=0.5 in5d')
 stats([i for i in range(265,len(c)) if c[i-1]>=ma(c,50,i-1) and c[i]<ma(c,50,i)],'cross below 50MA')
 stats([i for i in range(265,len(c)) if c[i-1]>=ma(c,200,i-1) and c[i]<ma(c,200,i)],'cross below 200MA')
 # existing down-continuation proxy: price<20MA, 5<20, RSI<50, MACD hist<0 (KD omitted approx)
 stats([i for i in range(265,len(c)) if c[i]<ma(c,20,i) and ma(c,5,i)<ma(c,20,i) and (rsi(c,14,i) or 99)<50 and macd[i]<sig[i]],'EXISTING down-cont proxy (state, dedup20)')
 # flip down AND existing
 stats([i for i in range(265,len(c)) if score[i]-score[i-5]<=-3 and c[i]<ma(c,20,i) and ma(c,5,i)<ma(c,20,i)],'CTA drop>=3 + below20/5<20')
 # flip up
 stats([i for i in range(265,len(c)) if score[i-5]<=3 and score[i]>=6],'CTA flipUP score<=3->>=6 in5d')
 stats([i for i in range(265,len(c)) if score[i]-score[i-5]>=3],'CTA score rise>=3 in5d')
 stats([i for i in range(265,len(c)) if pos[i]-pos[i-5]>=0.5],'CTA position rise>=0.5 in5d')
 stats([i for i in range(265,len(c)) if c[i-1]<=ma(c,50,i-1) and c[i]>ma(c,50,i)],'cross above 50MA')
 # proximity: within1% of 50 or 200MA and score 4-6 (near flip zone), state dedup
 stats([i for i in range(265,len(c)) if 4<=score[i]<=6 and (abs(c[i]/ma(c,50,i)-1)<0.01 or abs(c[i]/ma(c,200,i)-1)<0.01)],'PROXIMITY score4-6 within1% 50/200MA')
 stats([i for i in range(265,len(c)) if score[i]<=2],'score<=2 extreme short state')
 stats([i for i in range(265,len(c)) if score[i]>=8],'score>=8 extreme long state')
 # score level buckets forward (every day, not dedup, for level effect) - print 20d mean by bucket
 print(f"{sym} score bucket -> next20d mean/win (all days):")
 for lo,hi in [(0,2),(3,4),(5,5),(6,7),(8,10)]:
  rs=[(c[i+20]/c[i]-1)*100 for i in range(260,len(c)-20) if lo<=score[i]<=hi]
  if rs: print(f"  {lo}-{hi}: n={len(rs)} {statistics.mean(rs):+.2f}% win{sum(r>0 for r in rs)/len(rs)*100:.0f}%")

for sym in ['^TWII','SPY','QQQ','SOXX']:
 analyze(sym,fetch(sym))
