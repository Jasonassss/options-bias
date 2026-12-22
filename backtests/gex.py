#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""GEX 回測（2026-12-23 使用者要求）：①Gamma 集中價位有沒有比普通價位更擋得住 ②淨 GEX 正負能不能預告隔天波動。
算法同 backend/wall_push.py 與網站 calc.js；前一日盤後資料 → 只看隔天日盤；普通價位＝前250日內同距離的平均守住率。
用法：先 python backtests/oi_wall.py fetch，再 python backtests/gex.py fetch（約10分鐘，存 /tmp/txg），最後 python backtests/gex.py
"""
import sys,os,time,csv,io,json,calendar,collections,glob,datetime as dt
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path[:0]=[ROOT,ROOT+'/backend',ROOT+'/backtests']
import numpy as np, wall_push as w, oi_wall as o


def fetch():
    import build_market as bm
    os.makedirs('/tmp/txg',exist_ok=True); days,exp=o.load('/tmp/txo'); D,H,L,C=o.bars(); px=dict(zip(D,C))
    near={d:min((c for c in days[d] if exp[c]>d),key=lambda c:exp[c],default=None) for d in days}
    for y in range(2019,2027):
        for m in range(1,13):
            f=f'/tmp/txg/{y}{m:02d}.json'
            if os.path.exists(f): continue
            e=22 if (y,m)==(2026,12) else calendar.monthrange(y,m)[1]; t=None
            for _ in range(4):
                t=bm.post("/cht/3/optDataDown",{"down_type":"1","commodity_id":"TXO","commodity_id2":"","queryStartDate":f"{y}/{m:02d}/01","queryEndDate":f"{y}/{m:02d}/{e:02d}"})
                if t and '契約' in t[:400]: break
                t=None; time.sleep(4)
            if not t: print('缺',y,m,flush=True); continue
            R=list(csv.reader(io.StringIO(t))); X={h.strip():i for i,h in enumerate(R[0])}; out=collections.defaultdict(dict)
            for r in R[1:]:
                if len(r)<len(X)-2 or r[1].strip()!='TXO' or r[X['交易時段']].strip()!='一般': continue
                d=r[0].replace('/','-'); c=r[2].strip()
                if near.get(d)!=c or d not in px: continue
                k=int(float(r[3]))
                if abs(k-px[d])>1550: continue
                n=lambda v:float(v.replace(',','')) if v.strip() not in('','-') else 0
                out[d].setdefault(k,{'k':k,'c':{},'p':{}})['c' if '買' in r[4] else 'p']={'oi':int(n(r[X['未沖銷契約數']])),'px':n(r[X['結算價']]) or n(r[X['收盤價']])}
            json.dump({d:{'exp':exp[near[d]],'rows':list(v.values())} for d,v in out.items()},open(f,'w')); time.sleep(.7)
    print('done',len(os.listdir('/tmp/txg')))


def run():
    D,H,L,C=o.bars(); n=len(D); X={}
    for f in sorted(glob.glob('/tmp/txg/*.json')): X.update(json.load(open(f)))
    rng=np.zeros(n)
    for i in range(21,n): rng[i]=np.mean([(H[j]-L[j])/C[j-1] for j in range(i-20,i)])
    G={}
    for i,d in enumerate(D):
        x=X.get(d)
        if not x or w.levels(x['rows'],C[i]) is None: continue
        g=w.gex(x['rows'],C[i],x['exp'],dt.datetime.fromisoformat(d+'T13:45:00+08:00'))
        if g: G[i]=dict(g,exp=x['exp'],lv=w.levels(x['rows'],C[i]))
    print('天數',len(G),D[min(G)],D[max(G)])
    def held(i,s,z):
        lv=C[i-1]*(1+s*z*rng[i])
        if ((H[i] if s>0 else L[i])-lv*(1-s*.003))*s<0: return None
        return (lv-C[i])*s>0
    def lev(key,s,sel=lambda i:True):
        ev=[]
        for j in G:
            i=j+1
            if i>=n or i<272 or not sel(i): continue
            k=key(G[j]); z=(k/C[j]-1)*s/rng[i]; h=held(i,s,z)
            if h is None: continue
            p=[v for q in range(max(21,i-250),i) for v in [held(q,s,z)] if v is not None]
            if len(p)>=10: ev.append((h,np.mean(p)))
        a=np.array(ev,float); d=a[:,0]-a[:,1]; return f'n={len(a)} 守住{a[:,0].mean()*100:.1f}% 普通{a[:,1].mean()*100:.1f}% 差{d.mean()*100:+.1f}±{1.96*d.std()/len(a)**.5*100:.1f}'
    for nm,s,key in (('GEX上方',1,lambda g:g['up']),('GEX下方',-1,lambda g:g['dn'])):
        far=lambda i,k=key:abs(k(G[i-1])/C[i-1]-1)>=.005
        print(nm,'全部',lev(key,s),'| 離現價0.5%以上',lev(key,s,far)); print('   2024前',lev(key,s,lambda i:D[i]<'2024' and far(i)),'2024起',lev(key,s,lambda i:D[i]>='2024' and far(i)))
    ov=lambda i:G[i-1]['up']==G[i-1]['lv'][0]['k']; print('GEX上方=最大壓力牆 重疊',lev(lambda g:g['up'],1,ov))
    ov=lambda i:G[i-1]['dn']==G[i-1]['lv'][-1]['k']; print('GEX下方=最大支撐牆 重疊',lev(lambda g:g['dn'],-1,ov))
    # 淨GEX正負 → 隔天振幅（除以近20日平均振幅）
    I=[j for j in G if j+1<n and j>=21]; y=np.array([(H[j+1]-L[j+1])/C[j]/rng[j+1] for j in I]); r=np.array([(C[j+1]/C[j]-1)*100 for j in I])
    net=np.array([G[j]['net'] for j in I])
    mom=np.array([C[j]/C[max(0,j-5)]-1 for j in I]); td=np.array([(H[j]-L[j])/C[j-1]/rng[j] for j in I]); yr=np.array([D[j] for j in I])
    for nm,m in (('全部',yr>'0'),('2024前',yr<'2024'),('2024起',yr>='2024')):
        p,q=m&(net>=0),m&(net<0); R=np.random.default_rng(1); df=y[q].mean()-y[p].mean(); V=np.where(m)[0]; s=(net[V]<0); sh=[(lambda t:y[V][t].mean()-y[V][~t].mean())(np.roll(s,k)) for k in R.integers(20,len(V)-20,2000)]
        print(nm,f'正{p.sum()}天 隔日振幅{y[p].mean():.2f}倍 大震(≥1.5倍){(y[p]>=1.5).mean()*100:.0f}% 均{r[p].mean():+.2f}% | 負{q.sum()}天 {y[q].mean():.2f}倍 {(y[q]>=1.5).mean()*100:.0f}% 均{r[q].mean():+.2f}% p={(1+sum(x>=df for x in sh))/2001:.4f}')
    A=np.c_[np.ones(len(I)),net<0,mom<0,td,np.abs(mom)*100]; b,*_=np.linalg.lstsq(A,y,rcond=None); e=y-A@b; se=np.sqrt(np.diag(np.linalg.inv(A.T@A)@(A.T*(e**2))@A@np.linalg.inv(A.T@A)))
    print('控制近5日漲跌、當日振幅後，負GEX多出',round(b[1],3),'倍, t=',round(b[1]/se[1],2))


if __name__=='__main__':
    fetch() if sys.argv[1:]==['fetch'] else run()
