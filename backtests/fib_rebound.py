"""下跌段反彈到 0.618 之後的表現（來源 Threads @michael_icwang，2026-12-23）。
規則：6% 反轉轉折法（只用當下已知高低點），下跌段 >=10%，盤中最高價第一次碰到比例當天收盤進場。
「理論」= 隨機漫步下先到前高、後破低點的機率。執行：python3 backtests/fib_rebound.py
"""
import pandas as pd, numpy as np, yfinance as yf, os, tempfile
os.chdir(os.environ.get('FIB_CACHE') or tempfile.mkdtemp())
for t in ('^TWII','^NDX','^SOX','^GSPC','^N225','^KS11','^HSI','^GDAXI'):
    f=t.strip('^')+'.csv'
    if not os.path.exists(f):
        d=yf.download(t,period='max',progress=False,auto_adjust=False); d.columns=[c[0] for c in d.columns]; d.to_csv(f)
def ev(d,thr=.06,leg=.10,rs=(.382,.5,.618,.786)):
    H,L,C=d.High.values,d.Low.values,d.Close.values; out={r:[] for r in rs}
    # causal zigzag on high/low
    dirn=1; hi=H[0]; lo=None; hh=None; done=set()
    for i in range(1,len(d)):
        if dirn==1:
            if H[i]>hi: hi=H[i]
            elif L[i]<=hi*(1-thr): dirn=-1; hh=hi; lo=L[i]; loi=i; done=set()
        else:
            if L[i]<lo: lo=L[i]; loi=i; done=set()
            elif i>loi:
                if (hh-lo)/hh>=leg:
                    for r in rs:
                        if r not in done and H[i]>=lo+r*(hh-lo): done.add(r); out[r].append((i,hh,lo))
                if H[i]>=lo*(1+thr) and H[i]>=hh or (H[i]>=lo*(1+thr) and (hh-lo)/hh<leg): dirn=1; hi=H[i]
                elif H[i]>=lo*(1+thr):  # rebound leg; if it later drops thr from its own high, new down leg starts
                    rh=H[loi+1:i+1].max()
                    if L[i]<=rh*(1-thr) and H[i]<rh: hh=rh; lo=L[i]; loi=i; done=set()
    return out
if __name__=='__main__':
    tot={}
    for t in ('TWII','GSPC','NDX','SOX','N225','KS11','HSI','GDAXI'):
        d=pd.read_csv(t+'.csv',index_col=0,parse_dates=True).dropna(subset=['Close']); d=d[d.index>='1990']; C=d.Close.values;H=d.High.values;L=d.Low.values; ma=d.Close.rolling(200).mean().values
        o=ev(d); print('==',t,len(d)); b={h:pd.Series(C).pct_change(h).dropna() for h in (5,20,60)}
        print('  平常 '+' '.join(f'{h}d {100*(x>0).mean():.0f}% {100*x.mean():+.1f}%' for h,x in b.items()))
        for r,e in o.items():
            race=[]; 
            for i,hh,lo in e:
                p=(C[i]-lo)/(hh-lo)
                for j in range(i+1,len(C)):
                    if L[j]<lo: race.append((0,p)); break
                    if H[j]>hh: race.append((1,p)); break
            fw={h:np.array([C[i+h]/C[i]-1 for i,_,_ in e if i+h<len(C)]) for h in (5,20,60)}
            tot.setdefault(r,[]).append(({h:fw[h]-b[h].mean() for h in fw},race))
            print(f'  {r} n={len(e)} '+' '.join(f'{h}d {100*(x>0).mean():.0f}% {100*x.mean():+.1f}%' for h,x in fw.items())+f' | 先到前高 {100*np.mean([a for a,_ in race]):.0f}% 理論 {100*np.mean([q for _,q in race]):.0f}%')
            if t=='TWII' and r==.618:
                ee=[i for i,_,_ in e if i>200 and C[i]<ma[i]]; print('    年線下 n',len(ee),*[f'{h}d {100*np.mean([C[i+h]>C[i] for i in ee if i+h<len(C)]):.0f}% {100*np.mean([C[i+h]/C[i]-1 for i in ee if i+h<len(C)]):+.1f}%' for h in (5,20,60)]); print('   ',[(str(d.index[i].date()),round(a),round(l)) for i,a,l in e][-14:])
    print('== 合計超額')
    for r,v in tot.items():
        rc=[x for _,q in v for x in q]; print(r,*[f'{h}d n={sum(len(a[h]) for a,_ in v)} {100*np.concatenate([a[h] for a,_ in v]).mean():+.2f}%' for h in (5,20,60)],f'先到前高 {100*np.mean([a for a,_ in rc]):.0f}% 理論 {100*np.mean([q for _,q in rc]):.0f}%')
    d=pd.read_csv('TWII.csv',index_col=0,parse_dates=True).dropna(); hi=d.High.rolling(250,min_periods=60).max(); dd=d.Low/hi-1; p=-999
    print('跌30%首次'); 
    for i in np.flatnonzero((dd<=-.30).values):
        if i-p>120: print(d.index[i].date(),*[f'{h}d {100*(d.Close.iloc[i+h]/d.Close.iloc[i]-1):+.1f}' for h in (20,60,120,250) if i+h<len(d)])
        p=i
    # 顯著性：把整串事件日期一起平移，保留事件間距
    d=pd.read_csv('TWII.csv',index_col=0,parse_dates=True).dropna(); C=d.Close.values; e=ev(d)[.618]; rng=np.random.default_rng(1); n=len(C)
    idx=np.array([i for i,_,_ in e]); print(len(idx),'同一波重複:',len(idx)-len(set(idx)))
    for lab,ix in (('全部',idx),('1997-2011',idx[d.index[idx].year<2012]),('2012-',idx[d.index[idx].year>=2012])):
        for h in (20,60):
            v=ix[ix+h<n]; f=C[h:]/C[:-h]-1; o=f[v].mean(); w=(f[v]>0).mean()
            sh=[f[(v+k)%len(f)] for k in rng.integers(0,len(f),5000)]
            print(lab,h,'n',len(v),f'{w:.0%} {o:+.1%} 平常 {(f>0).mean():.0%} {f.mean():+.1%}','p均',np.mean([x.mean()>=o for x in sh]).round(3),'p勝',np.mean([(x>0).mean()>=w for x in sh]).round(3))
    ms=[C[i:i+21].min()/C[i]-1 for i in idx if i+20<n]; print('20日內曾跌5%+',np.mean(np.array(ms)<=-.05), '平常',np.mean([C[i:i+21].min()/C[i]-1<=-.05 for i in range(n-20)]))
