# 未平倉牆提醒畫面測試：在 docs/ 開 python3 -m http.server 8099，再於 docs/ 執行 python3 ../backtests/oi_wall_ui_test.py [390|1280] [截圖資料夾]
# 模擬即時價：昨收→靠近壓力牆→退回→站上→再靠近，檢查各只響一次；重新整理後不重複響。
import json, os, sys
from datetime import datetime, timezone, timedelta
from playwright.sync_api import sync_playwright
W = int(sys.argv[1]) if len(sys.argv) > 1 else 390
SHOT = sys.argv[2] if len(sys.argv) > 2 else None
ch = json.load(open('data/chain.json')); base = ch['underlying']['price']; px = [base]
tz = timezone(timedelta(hours=8))
def chain():
    c = json.loads(json.dumps(ch))
    c['underlying'].update(price=px[0], ref=base, change=px[0] - base)
    c.update(updated=datetime.now(tz).isoformat(timespec='seconds'), live=True, eod=False, oi_date=ch['data_date'])
    return c
errs = []
with sync_playwright() as p:
    exe = os.environ.get('CHROME')
    b = p.chromium.launch(**({'executable_path': exe} if exe else {}))
    c = b.new_context(viewport=dict(width=W, height=844), timezone_id='Asia/Taipei')
    def h(r):
        u = r.request.url
        if '/api/health' in u: return r.fulfill(json={'ok': True})
        if '/api/chain' in u: return r.fulfill(json=chain())
        if '/api/' in u or 'relay.json' in u: return r.fulfill(status=404, body='')
        if u.startswith('http://localhost:8099'): return r.continue_()
        r.abort()
    c.route('**/*', h); g = c.new_page(); g.on('pageerror', lambda e: errs.append(str(e)[:200]))
    g.add_init_script("if(!localStorage['txo.cfg'])localStorage['txo.cfg']=JSON.stringify({api:location.origin,ms:1500});window.__F=[];")
    hook = "()=>{const f=Alerts.fire.bind(Alerts);Alerts.fire=(k,t,u,o)=>{const r=f(k,t,u,o);if(r&&k.startsWith('oiwall'))__F.push(t);return r}}"
    g.goto('http://localhost:8099/#tquote'); g.evaluate(hook); g.wait_for_timeout(7000)
    lv = g.evaluate('__oiWall.current().st.lv'); print('src', g.evaluate('S.src'), '昨收', base, [(x['name'], x['k'], x['oi']) for x in lv])
    first = min((x for x in lv if x['up']), key=lambda x: x['k'])['k']
    def go(v, name):
        px[0] = v; g.wait_for_timeout(6500); f = g.evaluate('__F.splice(0)'); print(f'{name} {v}', f); return f
    g.evaluate('__F.splice(0)')
    go(round(first * .985), '遠離'); a = go(round(first * .999), '靠近')
    go(round(first * .985), '退回'); a2 = go(round(first * .999), '再靠近')
    b1 = go(round(first * 1.002), '站上')
    if SHOT:
        g.evaluate("document.getElementById('oiwall').scrollIntoView()"); g.wait_for_timeout(500); g.screenshot(path=f'{SHOT}/oiwall_{W}.png')
    g.reload(); g.evaluate(hook); g.wait_for_timeout(7000); r = go(round(first * .999), '重新整理後再靠近')
    k = f'{first:,}'
    has = lambda L, w: sum(w in t and k in t for t in L)
    print('溢出寬度', g.evaluate("(()=>{const e=document.getElementById('oiwall');return e.scrollWidth-e.clientWidth})()"), 'JS錯誤', errs)
    assert has(a, '靠近') == 1 and has(a2, '靠近') == 0 and has(b1, '站上') == 1 and has(r, k) == 0 and not errs
    print('PASS')
