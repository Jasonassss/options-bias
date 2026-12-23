# 價差單試算測試：在 docs/ 開 python3 -m http.server 8099，再執行 python3 ../backtests/spreadcalc_ui_test.py [截圖資料夾]
# 用固定報價對四種價差逐一驗算到期損益，並檢查手機／電腦版面與切換操作。
import json, os, sys
from playwright.sync_api import sync_playwright
SHOT = sys.argv[1] if len(sys.argv) > 1 else None
errs = []
def pay(t, near, far, net, S):   # 到期損益（點），獨立算法
    c = lambda k: max(0, S - k); p = lambda k: max(0, k - S)
    return {'sp': net - p(near) + p(far), 'sc': net - c(near) + c(far), 'bc': c(near) - c(far) - net, 'bp': p(near) - p(far) - net}[t]
with sync_playwright() as pw:
    exe = os.environ.get('CHROME'); b = pw.chromium.launch(**({'executable_path': exe} if exe else {}))
    for W in (390, 1280):
        c = b.new_context(viewport=dict(width=W, height=844), timezone_id='Asia/Taipei')
        c.route('**/*', lambda r: r.fulfill(status=404, body='') if '/api/' in r.request.url or 'relay.json' in r.request.url
                else r.continue_() if r.request.url.startswith('http://localhost:8099') else r.abort())
        g = c.new_page(); g.on('pageerror', lambda e: errs.append(str(e)[:200]))
        g.goto('http://localhost:8099/#tquote'); g.wait_for_selector('#spreadcalc .kpis, #spreadcalc .warn', timeout=20000)
        rows = {r['k']: r for r in g.evaluate('S.chain.rows')}; n = 0
        for t, d, sd in (('sp', -1, 'p'), ('sc', 1, 'c'), ('bc', 1, 'c'), ('bp', -1, 'p')):
            for near in rows:
                for w in (50, 200, 500):
                    far = near + d * w
                    if far not in rows: continue
                    R = g.evaluate('([t,n,f,a,b])=>__spreadCalc.calc(t,n,f,a,b)', [t, near, far, rows[near][sd], rows[far][sd]])
                    if R.get('err'): continue
                    v = [pay(t, near, far, R['net'], S) for S in range(near - 1500, near + 1501, 1)]
                    assert abs(max(v) - R['max']) < 1e-6 and abs(min(v) + R['loss']) < 1e-6, (t, near, far, R)
                    assert abs(pay(t, near, far, R['net'], R['be'])) < 1e-6, ('be', t, near, far, R); n += 1
            g.select_option('#spreadcalc [data-c=type]', t); g.wait_for_timeout(200)
            print(W, t, g.inner_text('#spreadcalc [data-out]').replace('\n', ' ')[:230])
        assert n > 100
        g.select_option('#spreadcalc [data-c=type]', 'sp'); g.select_option('#spreadcalc [data-c=near]', '36500'); g.select_option('#spreadcalc [data-c=far]', '36000')
        g.fill('#spreadcalc [data-c=lots]', '2'); g.press('#spreadcalc [data-c=lots]', 'Tab'); g.wait_for_timeout(2500)
        txt = g.inner_text('#spreadcalc'); print(W, '驗算組數', n, txt[-520:].replace('\n', ' '))
        print('溢出', g.evaluate("(()=>{const e=document.getElementById('spreadcalc');return e.scrollWidth-e.clientWidth})()"))
        if SHOT: g.locator('#spreadcalc').screenshot(path=f'{SHOT}/spread_{W}.png')
    assert not errs, errs; print('PASS')
