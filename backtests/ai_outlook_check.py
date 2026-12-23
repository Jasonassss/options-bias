"""四個 AI 對台股三個月走勢的說法檢查（來源 FB 雨果的投資理財生活觀 2026-12-23）。
RSI＋MACD 底背離回測、三個月區間機率（歷史跌深時／波動率模擬）。執行：python3 backtests/ai_outlook_check.py
"""
import yfinance as yf, pandas as pd, numpy as np, json, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
d=yf.download('^TWII',period='max',progress=False,auto_adjust=False); d.columns=[c[0] for c in d.columns]; d=d.dropna()
mk={b['d']:b for b in json.load(open(''+ROOT+'/docs/data/multik.json'))['items']['taiex']['bars']}
for k in ('2026-12-21','2026-12-22','2026-12-23'):
    t=pd.Timestamp(k)
    if k in mk: b=mk[k]; d.loc[t,['Open','High','Low','Close']]=[b['o'],b['h'],b['l'],b['c']]
d=d.sort_index(); C=d.Close; print(d.tail(4)[['High','Low','Close']].round(0))
for m in (5,10,20,60,120,240): print('MA',m,round(C.rolling(m).mean().iloc[-1]),end=' ')
M=C.resample('ME').last(); print('\n月均',{m:round(M.rolling(m).mean().iloc[-1]) for m in (5,10,20)}); print('年線斜率20日',C.rolling(240).mean().diff(20).iloc[-1])
dl=C.diff(); r=100-100/(1+dl.clip(lower=0).ewm(alpha=1/14,adjust=False).mean()/(-dl.clip(upper=0)).ewm(alpha=1/14,adjust=False).mean())
dif=C.ewm(span=12,adjust=False).mean()-C.ewm(span=26,adjust=False).mean(); h=dif-dif.ewm(span=9,adjust=False).mean()
x=pd.DataFrame(dict(L=d.Low,C=C,rsi=r,dif=dif,h=h)); print(x.loc[['2026-11-20','2026-11-23','2026-12-15','2026-12-16']].round(1)); print(x.tail(2).round(1))
# 底背離：低點創60日新低、前一個波段低點在10~40日前、RSI與DIF皆較高、離年高跌>=15%；隔日收高確認
n=len(C); c=C.values; lo=d.Low.values; R=r.values; D=dif.values/c; hi=d.High.rolling(250,min_periods=60).max().values
def low5(i): return lo[i]==lo[max(0,i-5):i+4].min() and i+3<n
def run(dd):
    ev=[];p=-99
    for i in range(260,n-3):
        if not low5(i) or lo[i]>lo[i-59:i+1].min() or lo[i]/hi[i]-1>-dd: continue
        w=[j for j in range(i-40,i-9) if low5(j)]
        if not w: continue
        j=min(w,key=lambda k:lo[k])
        if lo[i]<lo[j] and R[i]>R[j] and D[i]>D[j] and i+3-p>=20: ev.append(i+3); p=i+3
    return ev
f=lambda ix,h: np.array([c[i+h]/c[i]-1 for i in ix if i+h<n])
al=range(260,n)
ddv=lo/hi-1
for dd in (.0,.15):
    e=run(dd); st=[i for i in al if ddv[i]<=-dd]
    # 對照：同樣是近4日內剛創60日低
    ctl=[i for i in st if low5(i-3) and lo[i-3]<=lo[max(0,i-62):i-2].min()]
    print('跌幅門檻',dd,'背離 n',len(e),[str(d.index[i].date()) for i in e][-9:])
    for h_ in (20,60): print('  ',h_,*[f'{nm} n{len(f(ix,h_))} {100*(f(ix,h_)>0).mean():.0f}% {100*f(ix,h_).mean():+.1f}%' for nm,ix in (('背離',e),('同樣創低',ctl),('平常',al))])
# 3個月情境：從現價出發，歷史上跌>=20%時的60日路徑
now=c[-1]; L_,U_=35000/now-1,42000/now-1; low=34848/now-1
S_=[i for i in al if ddv[i]<=-.20 and i+60<n]; 
for nm,ix in (('跌20%以上時',S_),('平常',[i for i in al if i+60<n])):
    mn=np.array([lo[i+1:i+61].min()/c[i]-1 for i in ix]); mx=np.array([d.High.values[i+1:i+61].max()/c[i]-1 for i in ix]); en=f(ix,60)
    print(nm,len(ix),'全程在35000-42000',f'{((mn>L_)&(mx<U_)).mean():.0%}','期末在內',f'{((en>L_)&(en<U_)).mean():.0%}','曾破34848',f'{(mn<low).mean():.0%}','曾破33600',f'{(mn<33600/now-1).mean():.0%}','曾過42655',f'{(mx>42655/now-1).mean():.0%}')
from math import erf,sqrt,log
g=json.load(open(''+ROOT+'/docs/data/global.json')); print(str(g)[:300])
for iv in (.32,.36,.40):
    s=iv*sqrt(60/245); rng=np.random.default_rng(1); z=np.cumsum(rng.normal(-iv*iv/2/245/10,iv/sqrt(245*10),(20000,600)),1); a,b=np.exp(z.min(1))-1,np.exp(z.max(1))-1; en=np.exp(z[:,-1])-1
    print('IV',iv,f'全程 {((a>L_)&(b<U_)).mean():.0%} 期末 {((en>L_)&(en<U_)).mean():.0%} 破34848 {(a<low).mean():.0%} 過42655 {(b>42655/now-1).mean():.0%}')
