# 全站稽核：先在 docs/ 跑 python3 -m http.server 8099，並 mkdir -p /tmp/shots
import json,re,sys
from playwright.sync_api import sync_playwright
out={}
SCAN='''()=>{const vw=innerWidth,m=document.getElementById('view');const vis=e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return r.width>0&&r.height>0&&s.visibility!='hidden'};
const t=m.innerText;const bad=[...new Set((t.match(/.{0,25}(NaN|undefined|Infinity|\\[object|Invalid Date|\\bnull\\b).{0,25}/g)||[]))].slice(0,8);
const inScroll=e=>{for(let p=e.parentElement;p&&p!==m;p=p.parentElement){const o=getComputedStyle(p).overflowX;if((o=='auto'||o=='scroll'||o=='hidden')&&p.getBoundingClientRect().right<=vw+2)return true}return false};
const of=[...m.querySelectorAll('*')].filter(e=>vis(e)&&!e.closest('svg')&&e.getBoundingClientRect().right>vw+3&&!inScroll(e)).slice(0,5).map(e=>e.tagName+'.'+e.className+' '+Math.round(e.getBoundingClientRect().right)+' '+(e.innerText||'').slice(0,40));
const small=[...m.querySelectorAll('button,select,input,a,summary')].filter(e=>vis(e)&&e.getBoundingClientRect().height<28).map(e=>e.tagName+':'+(e.innerText||e.type||'').slice(0,16)+':'+Math.round(e.getBoundingClientRect().height));
const ids={};document.querySelectorAll('[id]').forEach(e=>ids[e.id]=(ids[e.id]||0)+1);
return {len:t.length,h:m.scrollHeight,bad,of,small:[...new Set(small)].slice(0,12),nsmall:small.length,dup:Object.keys(ids).filter(k=>ids[k]>1),loading:(t.match(/.{0,20}載入中.{0,10}/g)||[]).slice(0,4),badge:document.getElementById('badge').innerText,bar:document.querySelector('.bar').innerText.replace(/\\n/g,' ').slice(0,260)}}'''
with sync_playwright() as p:
  b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
  for w,h,mob in((390,844,True),(1280,900,False)):
    c=b.new_context(viewport=dict(width=w,height=h),has_touch=mob,is_mobile=mob,timezone_id='Asia/Taipei',locale='zh-TW')
    c.route(re.compile(r'^https?://(?!localhost:8099)'),lambda r:r.abort())
    pg=c.new_page();errs=[]
    pg.on('pageerror',lambda e:errs.append('PE '+str(e)[:300]))
    pg.on('console',lambda m:errs.append('CE '+m.text[:200]) if m.type=='error' and 'ERR_FAILED' not in m.text else None)
    pg.on('response',lambda r:errs.append(f'{r.status} {r.url}') if r.status>=400 else None)
    pg.goto('http://localhost:8099/');pg.wait_for_timeout(5000)
    subs=pg.evaluate("()=>MAIN.map(m=>[m[0],m[1]])")
    if w==390: print(json.dumps(subs,ensure_ascii=False))
    for m,rs in subs:
      for r in rs:
        if not isinstance(r,str): r=r[0]
        errs.clear();pg.evaluate("r=>location.hash=r",r);pg.wait_for_timeout(4800)
        d=pg.evaluate(SCAN);d['errs']=list(dict.fromkeys(errs))[:6]
        d['route']=pg.evaluate("()=>S.route")
        out[f'{w}/{r}']=d;pg.screenshot(path=f'/tmp/shots/{w}_{r}.png')
        pg.evaluate("()=>document.getElementById('view').scrollTop=600");pg.wait_for_timeout(200);y0=pg.evaluate("()=>document.getElementById('view').scrollTop")
        pg.wait_for_timeout(4500);y1=pg.evaluate("()=>document.getElementById('view').scrollTop");d['scrollkeep']=[y0,y1]
        print(w,r,json.dumps({k:v for k,v in d.items() if v and k not in('bar',)},ensure_ascii=False),flush=True)
        if r==rs[0] or r==(rs[0][0] if not isinstance(rs[0],str) else 0): print('   BAR',d['bar'])
json.dump(out,open('/tmp/out.json','w'),ensure_ascii=False)
