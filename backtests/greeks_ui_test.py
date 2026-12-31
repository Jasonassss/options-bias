# T字報價 Greeks／IV／多腳損益測試：在 docs/ 開 python3 -m http.server 8099，再執行 python3 ../backtests/greeks_ui_test.py [截圖資料夾]
# 1) 定價、Greeks、IV 用獨立算法（math.erfc＋數值微分）對照 2) 多腳損益用逐點暴力法對照 3) 報價過濾 4) 手機／電腦畫面與操作
# 沒裝 Playwright 內建瀏覽器時設環境變數 CHANNEL=chrome 用電腦的 Chrome
import math, os, random, sys
from playwright.sync_api import sync_playwright
SHOT = sys.argv[1] if len(sys.argv) > 1 else None
N = lambda x: .5 * math.erfc(-x / math.sqrt(2))
def px(F, K, T, v, call):
    q = v * math.sqrt(T); d = (math.log(F / K) + v * v * T / 2) / q
    return F * N(d) - K * N(d - q) if call else K * N(q - d) - F * N(-d)
rng = random.Random(3); errs = []
cases = [[39205, rng.randrange(33000, 45000, 50), rng.choice([.1, .5, 1, 5, 21, 49]) / 365, rng.uniform(.08, .9), rng.random() < .5] for _ in range(500)]
with sync_playwright() as pw:
    b = pw.chromium.launch(**({'channel': os.environ['CHANNEL']} if os.environ.get('CHANNEL') else {}))
    for W in (390, 1280):
        c = b.new_context(viewport=dict(width=W, height=844), timezone_id='Asia/Taipei', device_scale_factor=2)
        c.route('**/*', lambda r: r.fulfill(status=404, body='') if '/api/' in r.request.url or 'relay.json' in r.request.url
                else r.continue_() if r.request.url.startswith('http://localhost:8099') else r.abort())
        g = c.new_page(); g.on('pageerror', lambda e: 'Failed to fetch' in str(e) or errs.append(str(e)[:200]))   # 測試擋掉外部網址，抓取失敗不算
        g.goto('http://localhost:8099/#tquote'); g.wait_for_selector('#multileg [data-out] .kpis, #multileg .warn', timeout=20000)
        if W == 390:
            J = g.evaluate('cs=>cs.map(([F,K,T,v,c])=>{const r=Greeks.black76(F,K,T,v,c);return {...r,iv:Greeks.iv(r.price,F,K,T,c)}})', cases); solved = 0
            for (F, K, T, v, call), r in zip(cases, J):
                p = px(F, K, T, v, call); assert abs(p - r['price']) < 1e-7, (F, K, T, v, p, r)
                e, h = .5, T * 1e-4; d = (px(F + e, K, T, v, call) - px(F - e, K, T, v, call)) / 2 / e
                assert abs(d - r['delta']) < 1e-4 and abs((px(F, K, T, v + 1e-5, call) - px(F, K, T, v - 1e-5, call)) / 2e-5 / 100 - r['vega']) < 1e-4
                th = -(px(F, K, T + h, v, call) - px(F, K, T - h, v, call)) / 2 / h / 365; assert abs(th - r['theta']) < 1e-3 * max(1, abs(th)), (th, r)
                gm = (px(F + 5, K, T, v, call) - 2 * p + px(F - 5, K, T, v, call)) / 25; assert abs(gm - r['gamma']) < 1e-4 * max(1, 10 * gm / 1e-3), (gm, r)
                if p - max(0, F - K if call else K - F) > .1: assert abs(r['iv'] - v) < 1e-6, (K, T, v, r); solved += 1
            assert solved > 300
            assert g.evaluate('[Greeks.iv(5,39000,38900,.01,true),Greeks.iv(0,39000,39000,.01,true),Greeks.iv(50,39000,39000,0,true)]') == [None] * 3   # 低於內含價值、沒價格、已到期
            bad = 0
            for _ in range(500):
                L = [dict(q=rng.choice([-2, -1, 1, 2]), t=rng.choice('CPCPF'), k=rng.randrange(38000, 40500, 100), px=rng.randrange(2, 1600) / 2) for _ in range(rng.randrange(1, 5))]
                for l in L:
                    if l['t'] == 'F': l['px'] = 39200
                f = lambda S: sum(l['q'] * ((max(0, S - l['k']) if l['t'] == 'C' else max(0, l['k'] - S) if l['t'] == 'P' else S) - l['px']) for l in L)
                r = g.evaluate('L=>{const r=Greeks.analyse(L);return {...r,max:r.max===Infinity?null:r.max,min:r.min===-Infinity?null:r.min}}', L)
                xs = [0] + list(range(37900, 40600, 50)) + [200000, 200001]; y = [f(x) for x in xs]; sl = y[-1] - y[-2]
                assert (r['max'] is None) == (sl > 0) and (r['min'] is None) == (sl < 0), (L, r)
                assert (sl > 0 or abs(r['max'] - max(y)) < 1e-6) and (sl < 0 or abs(r['min'] - min(y)) < 1e-6), (L, r)
                assert all(abs(f(x)) < .1 for x in r['be']), (L, r)
                z = [v for v in y if abs(v) > 1e-9]; assert sum(a * b2 < 0 for a, b2 in zip(z, z[1:])) <= len(r['be']) + len(r['flat']), (L, r)
            # 即時報價：用已知 IV 造一張表，期貨故意偏 185 點，要還原遠期價與 IV；壞報價要留白
            R = g.evaluate('''()=>{const F=39020,T=5/365,now='2026-12-30T13:30:00+08:00',q=(k,c)=>{const p=Greeks.black76(F,k,T,.3,c).price;return {bid:p-1,ask:p+1,live:true,t:now}};
              const mk=()=>({code:'t',expiry_date:'2027-01-04',updated:now,step:50,underlying:{price:39205},rows:Array.from({length:41},(_,i)=>38000+i*50).map(k=>({k,c:q(k,true),p:q(k,false)}))});
              const a=Greeks.table(mk(),'live'), c=mk(), at=k=>c.rows.find(r=>r.k===k); at(39500).c.ask=900; at(39500).p.live=false; at(38500).p.t='2026-12-30T13:20:00+08:00'; at(38500).c.ask=null; at(39700).c.bid=0; at(38200).p.bid+=300; at(38200).p.ask+=300;
              const b=Greeks.table(c,'live'), d=mk(); d.updated='2027-01-04T13:05:00+08:00'; const e=mk(); e.rows.forEach(r=>r.p.bid=0);
              return {F:a.F,from:a.from,T:a.T*365,ivs:[...a.rows.values()].flatMap(x=>[x.ivC,x.ivP]).filter(x=>x!=null),atm:a.atm,skew:a.skew,bad:[b.rows.get(39500).iv,b.rows.get(38500).iv,b.rows.get(39700).ivC,b.rows.get(38200).ivP],near:Greeks.table(d,'live').T,fall:Greeks.table(e,'live').from,demo:Greeks.table(mk(),'demo')}}''')
            assert abs(R['F'] - 39020) < 1e-6 and R['from'] == 'parity' and abs(R['T'] - 5) < 1e-9 and max(abs(v - .3) for v in R['ivs']) < 1e-6 and abs(R['atm'] - .3) < 1e-6 and abs(R['skew']) < 1e-6, R
            assert R['bad'] == [None] * 4 and R['near'] == 0 and R['fall'] == 'future' and R['demo'] is None, R
            print('算法、多腳、報價過濾通過；IV 還原', solved, '組')
        base = g.evaluate("[...document.querySelectorAll('#th tr:last-child th')].map(x=>x.textContent)"); assert '未平倉' in base
        g.click('#greeksBtn'); g.wait_for_timeout(300)
        cols = g.evaluate("[...document.querySelectorAll('#th tr:last-child th')].map(x=>x.textContent)"); assert cols.count('Delta') == 2 and len(cols) == len(base), cols
        n = g.evaluate("[...document.querySelectorAll('#tb tr[data-k]')].map(r=>r.children.length)"); assert set(n) == {len(cols)}, set(n)
        vis = g.evaluate("(()=>{const v=r=>[...r.children].filter(x=>getComputedStyle(x).display!=='none').length;return [v(document.querySelector('#th tr:last-child')),v(document.querySelector('#tb tr[data-k]'))]})()"); assert vis[0] == vis[1], vis
        t = g.evaluate("(()=>{const t=Greeks.table(S.chain,S.src);return {F:t.F,from:t.from,fut:S.chain.underlying.price,atm:t.atm,skew:t.skew,days:t.T*365,gap:[...t.rows].filter(([k,x])=>Math.abs(k-t.F)<300&&x.ivC&&x.ivP).map(([k,x])=>+(100*(x.ivP-x.ivC)).toFixed(2))}})()"); print(W, g.evaluate('S.src'), t)
        print(W, '價平列', g.inner_text('#tb tr.atm').replace('\n', ' ').replace('\t', ' | '))
        g.click('#atmBtn'); g.wait_for_timeout(500)
        if SHOT: g.screenshot(path=f'{SHOT}/greeks_{W}.png')
        g.click('#tb tr.atm td.k'); g.wait_for_timeout(300); assert 'Theta' in g.inner_text('#sbody') if g.query_selector('#sbody') else 'Theta' in g.inner_text('#card')
        if SHOT: g.screenshot(path=f'{SHOT}/explain_{W}.png')
        g.keyboard.press('Escape'); g.wait_for_timeout(500)
        g.reload(); g.wait_for_selector('#multileg .kpis, #multileg .warn', timeout=20000); assert 'Delta' in g.inner_text('#th')            # 記住選擇
        g.click('#greeksBtn'); g.wait_for_timeout(300); assert g.evaluate("[...document.querySelectorAll('#th tr:last-child th')].map(x=>x.textContent)") == base
        for p in ('ic', 'ib', 'ls', 'lg', 'bf'):
            g.select_option('#multileg [data-pre]', p); g.wait_for_timeout(200); print(W, p, g.inner_text('#multileg [data-out]').replace('\n', ' ')[:330])
        g.click('#multileg [data-add]'); g.wait_for_timeout(200); assert g.input_value('#multileg [data-pre]') == 'my' and g.locator('#multileg [data-i]').count() == 4 and not g.query_selector('#multileg [data-add]')
        g.select_option('#multileg [data-i="3"] [data-f=s]', '-1'); g.fill('#multileg [data-i="3"] [data-f=n]', '3'); g.press('#multileg [data-i="3"] [data-f=n]', 'Tab'); g.wait_for_timeout(300)
        assert '沒有上限' in g.inner_text('#multileg [data-out]') or '沒人掛價' in g.inner_text('#multileg [data-out]')
        g.click('#multileg [data-i="3"] [data-del]'); g.wait_for_timeout(200); assert g.locator('#multileg [data-i]').count() == 3
        g.select_option('#multileg [data-pre]', 'ic'); g.wait_for_timeout(300)
        over = g.evaluate("(()=>{const e=document.getElementById('multileg');return [e.scrollWidth-e.clientWidth,document.documentElement.scrollWidth-innerWidth]})()"); assert max(over) <= 0, over
        g.locator('#multileg').scroll_into_view_if_needed(); assert g.query_selector('#spreadcalc')
        if SHOT: g.locator('#multileg').screenshot(path=f'{SHOT}/multileg_{W}.png')
        for h in ('gamma', 'vix', 'overview'): g.goto(f'http://localhost:8099/#{h}'); g.wait_for_timeout(900)
    assert not errs, errs; print('PASS')
