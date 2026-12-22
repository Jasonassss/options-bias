# ②K線頁停住不動測試：在 docs/ 開 python3 -m http.server 8099，再於 docs/ 執行 python3 ../backtests/idle_jump_test.py live 65 [390|1280]；moved 有內容＝畫面自己移動了
import re,json,random,time,sys
from datetime import datetime,timezone,timedelta
from playwright.sync_api import sync_playwright
SC=sys.argv[1]; DUR=int(sys.argv[2]); W=int(sys.argv[3]) if len(sys.argv)>3 else 390
rl=json.load(open('data/relay.json'));tz=timezone(timedelta(hours=8));n=[0];base=rl['chain']['underlying']['price']
ALL=json.load(open('data/multik.json'))['items']
def now():return datetime.now(tz).isoformat(timespec='seconds')
def jit():
  c=json.loads(json.dumps(rl['chain']));p=base+random.choice([-600,-150,-20,5,40,260,900])+random.random()*30
  c['underlying'].update(price=round(p),change=round(p-38952));c.update(updated=now(),live=True)
  for r in c['rows']:
    for s in 'cp':
      for f in('px','last'):
        if isinstance(r[s].get(f),(int,float)): r[s][f]=round(r[s][f]*random.uniform(.8,1.2),1)
  return c
def idx():
  it=json.loads(json.dumps(rl['indices']['items']))
  for k,v in it.items():
    if isinstance(v.get('price'),(int,float)): v['price']=round(v['price']*random.uniform(.97,1.03),2);v['chg']=round(random.uniform(-900,900),2);v['pct']=round(random.uniform(-3,3),2)
    v['live']=True;v['at']=now()
  return {'items':it,'updated':now()}
REC='''()=>{const v=document.getElementById('view');window.__L=[];const nm=e=>(e.id?'#'+e.id:e.tagName+'.'+String(e.className).slice(0,40))+' "'+(e.innerText||'').trim().replace(/\\s+/g,' ').slice(0,26)+'"';
const snap=()=>{const m=new Map();const pg=document.getElementById('pg');[...pg.children].forEach(c=>{m.set(c,c.getBoundingClientRect());[...c.children].forEach(d=>{m.set(d,d.getBoundingClientRect());[...d.children].forEach(x=>m.set(x,x.getBoundingClientRect()))})});return m};
let a=snap(),sy=v.scrollTop,t0=Date.now(),bh=document.querySelector('.bar').offsetHeight;
window.__iv=setInterval(()=>{const b=snap(),vis=v.getBoundingClientRect();const mv=[],hh=[],add=[];
b.forEach((r,e)=>{const o=a.get(e);if(!o){if(r.height)add.push(nm(e)+' h'+Math.round(r.height));return}if(Math.abs(r.height-o.height)>1)hh.push(nm(e)+' '+Math.round(o.height)+'→'+Math.round(r.height));
 if(r.height&&r.bottom>vis.top&&r.top<vis.bottom&&Math.abs(r.top-o.top)>1)mv.push([nm(e),Math.round(r.top-o.top)])});
const rm=[...a.keys()].filter(e=>!b.has(e)&&a.get(e).height).map(e=>nm(e)+' h'+Math.round(a.get(e).height));const nb=document.querySelector('.bar').offsetHeight;
if(mv.length||Math.abs(v.scrollTop-sy)>1||nb!=bh)__L.push({t:((Date.now()-t0)/1000).toFixed(1),scroll:[Math.round(sy),Math.round(v.scrollTop)],bar:nb!=bh?[bh,nb]:undefined,moved:mv.slice(0,3),height:hh.slice(0,5),add:add.slice(0,4),rm:rm.slice(0,4)});
a=b;sy=v.scrollTop;bh=nb},120)}'''
with sync_playwright() as p:
  b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
  c=b.new_context(viewport=dict(width=W,height=844),has_touch=W<800,is_mobile=W<800,timezone_id='Asia/Taipei')
  def h(r):
    u=r.request.url;n[0]+=1
    flap=SC=='flap' and int(time.time()/18)%2
    if '/api/' in u or 'relay.json' in u:
      if flap: return r.abort()
      if '/api/health' in u and SC!='relay': return r.fulfill(json={'ok':True})
      if '/api/indices' in u and SC!='relay': return r.fulfill(json=idx())
      if '/api/chain' in u and SC!='relay': return r.fulfill(json=jit())
      if 'relay.json' in u: return r.fulfill(json={**rl,'relay_at':now(),'chain':jit(),'indices':idx()})
      return r.fulfill(status=404,body='')
    if u.startswith('http://localhost:8099'): return r.continue_()
    r.abort()
  c.route('**/*',h);pg=c.new_page();pg.add_init_script("if(!localStorage['txo.cfg'])localStorage['txo.cfg']=JSON.stringify({api:location.origin,ms:1500})") if SC!='relay' else None;errs=[];pg.on('pageerror',lambda e:errs.append(str(e)[:120]))
  tot={}
  pg.goto('http://localhost:8099/#kline');pg.wait_for_timeout(9000)
  H=pg.evaluate("document.getElementById('view').scrollHeight")
  for fr in(0.0,.25,.5,.8):
    pg.evaluate("y=>document.getElementById('view').scrollTop=y",int(H*fr));pg.wait_for_timeout(4500)
    pg.evaluate(REC);pg.wait_for_timeout(DUR*1000);L=pg.evaluate("()=>{clearInterval(__iv);return __L}")
    print(f'--- {SC} {W}px 捲到{fr:.0%} src={pg.evaluate("S.src+S.mode")} 移動次數 {len(L)}')
    for x in L[:7]: print('  ',json.dumps({k:v for k,v in x.items() if v},ensure_ascii=False))
  print('errs',errs)
