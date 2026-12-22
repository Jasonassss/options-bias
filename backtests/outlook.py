#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""推播「接下來怎麼看」的依據：未平倉 P/C 近一年百分位 × 台指在50日線上下 → 之後 5/10/20 日。
用法：python backtests/outlook.py fetch（期交所官方 P/C，存 /tmp/pcr）→ python backtests/outlook.py
結論：多數格子和平常沒有顯著差別；高＋50日上 20日偏多（p=0.026）；低＋50日下漲跌4%都較常見、方向不明。push/push.py 的 OUT 由此而來。"""
import csv, datetime as dt, glob, json, os, sys, time
import numpy as np
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if sys.argv[1:] == ["fetch"]:
    sys.path.insert(0, ROOT)
    import build_market as bm
    os.makedirs("/tmp/pcr", exist_ok=True)
    m = dt.date(2017, 1, 1)
    while m <= dt.date.today():
        nx = (m + dt.timedelta(32)).replace(day=1)
        for k in range(5):
            e = min(nx - dt.timedelta(1), dt.date.today()) - dt.timedelta(k)
            t = bm.post("/cht/3/pcRatioDown", {"queryStartDate": f"{m:%Y/%m/%d}", "queryEndDate": f"{e:%Y/%m/%d}"})
            if t and "比率" in t.split("\n", 1)[0] and t.count("\n") > 1:
                open(f"/tmp/pcr/{m:%Y%m}.csv", "w").write(t)
                break
            time.sleep(1)
        m = nx
    sys.exit()
K = json.load(open(f"{ROOT}/docs/data/kline_d.json"))
D, C = K["d"], np.array(K["c"], float)
n, off, rng = len(D), {}, np.random.default_rng(3)
for f in glob.glob("/tmp/pcr/*.csv"):
    for r in csv.reader(open(f)):
        if r and r[0][:2] == "20":
            off["-".join(f"{int(v):02d}" for v in r[0].split("/"))] = float(r[6])
P = np.array([off.get(d, np.nan) for d in D])
q = np.full(n, np.nan)
for i in range(250, n):
    z = P[i - 250:i]
    z = z[~np.isnan(z)]
    if len(z) > 225 and not np.isnan(P[i]):
        q[i] = (z < P[i]).mean() * 100
ma=np.array([C[max(0,i-49):i+1].mean() for i in range(n)]); ab=C>=ma
r5=np.array([C[i]/C[i-5]-1 if i>4 else np.nan for i in range(n)])
def f(h):
    r=np.full(n,np.nan);lo=r.copy();hi=r.copy()
    for i in range(n-h): r[i]=C[i+h]/C[i]-1; lo[i]=C[i+1:i+h+1].min()/C[i]-1; hi[i]=C[i+1:i+h+1].max()/C[i]-1
    return r*100,lo*100,hi*100
P1={h:f(h) for h in(1,5,10,20)}
v=~np.isnan(q)
def show(nm,m):
    out=[]
    for h in(5,10,20):
        r,lo,hi=P1[h]; ok=v&~np.isnan(r); x=m&ok; V=np.where(ok)[0]; s=m[V]; R=r[V]; d=R[s].mean()-R.mean()
        sh=np.array([R[np.roll(s,k)].mean()-R.mean() for k in rng.integers(40,len(V)-40,2000)]); p=(1+(abs(sh)>=abs(d)).sum())/2001
        a,b=[(R[s&(np.array(D)[V]<'2023')].mean() if (s&(np.array(D)[V]<'2023')).any() else np.nan),(R[s&(np.array(D)[V]>='2023')].mean() if (s&(np.array(D)[V]>='2023')).any() else np.nan)]
        out.append(f'{h}日 漲{(R[s]>0).mean()*100:.0f}% 均{R[s].mean():+.2f} (前{a:+.1f}後{b:+.1f}) p{p:.3f}'+(f' 跌4%:{(lo[x]<=-4).mean()*100:.0f} 漲4%:{(hi[x]>=4).mean()*100:.0f}' if h==10 else ''))
    ev=0;l=-99
    for i in np.where(m&v)[0]:
        if i-l>=10: ev+=1;l=i
    print(f'{nm} n={int((m&v).sum())}/{ev}次 | '+' | '.join(out))
show('全部',v)
for a,b in((0,10),(10,30),(30,70),(70,90),(90,101)): show(f'PC {a}-{b}',(q>=a)&(q<b))
show('站上50日',ab); show('50日下',~ab)
B={'低':q<=20,'中':(q>20)&(q<80),'高':q>=80}
for k,m in B.items(): show(k+'+50日上',m&ab); show(k+'+50日下',m&~ab)
