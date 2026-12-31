#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Gamma 頁、VIX 頁、Gamma 牆推播的同到期反推 IV 測試（網頁與後端要算出同一組數字，盤中要跟著掛單更新）。
在 docs/ 開 python3 -m http.server 8099，再執行 python3 ../backtests/iv_parity_ui_test.py [截圖資料夾]
1) 隨機造 200 張報價表（混入停住、單邊、矛盾、太寬的掛單），網頁 calc.js 與後端 wall_push.py 逐一對照
2) 假後端：台指期不動、只動選擇權掛單，Gamma 頁和 VIX 頁要跟著變；掛單全停要退回台指期
3) 設 LIVE=http://127.0.0.1:8765 加跑真報價（只讀 /api/chain，其他一律擋掉），LIVE_MIN 分鐘；沒設就跳過
沒裝 Playwright 內建瀏覽器時設 CHANNEL=chrome。"""
import datetime as dt, json, os, random, re, sys, time, urllib.request
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "backend"))
import iv_parity as ip, wall_push as w

SHOT = sys.argv[1] if len(sys.argv) > 1 else None
LIVE, rng = os.environ.get("LIVE"), random.Random(7)
JS = '''c=>{const g=Calc.gammaTable(c,c.eod?'eod':'live'),u=c.underlying.price,A=g.rows.slice().sort((a,b)=>a.k-b.k),m=(L,f)=>L.reduce((a,b)=>b[f]>a[f]?b:a).k;
 return {F:g.F,from:g.from,net:g.total,iv:A.map(r=>r.iv),up:m(A.filter(r=>r.k>=u),'callG'),dn:m(A.filter(r=>r.k<=u),'putG')}}'''


def chain(F, fut, now, bad=0.0, age=0, seed=0):
    rnd, exp = random.Random(seed), (now + dt.timedelta(days=4)).strftime("%Y-%m-%d")
    eod = (now - dt.timedelta(days=1)).strftime("%Y-%m-%d")
    T, T0, E = ip.years(exp, now), ip.years(exp, dt.datetime.fromisoformat(eod + "T13:45:00+08:00")), F + rnd.uniform(-600, 600)
    rows, v = [], lambda k, f: max(.12, .30 - .9 * (k - f) / f)
    for k in range(round(F / 100) * 100 - 1500, round(F / 100) * 100 + 1501, 100):
        r = {"k": k}
        for s in "cp":
            p, sp = ip.black76(F, k, T, v(k, F), s), rnd.choice([.5, 1, 2, 4])
            o = {"px": round(p, 1), "bid": round(max(.1, p - sp), 2), "ask": round(p + sp, 2), "oi": rnd.randrange(50, 4000), "vol": 10,
                 "settle": round(ip.black76(E, k, T0, v(k, E), s), 2), "live": True, "t": (now - dt.timedelta(seconds=age)).isoformat(timespec="seconds")}
            if rnd.random() < bad:
                z = rnd.randrange(5)
                if z == 0: o["t"] = (now - dt.timedelta(minutes=rnd.uniform(6, 300))).isoformat(timespec="seconds"); o["bid"] += 400; o["ask"] += 400
                if z == 1: o[rnd.choice(["bid", "ask"])] = None
                if z == 2: o["bid"], o["ask"] = o["bid"] + 500, o["ask"] + 500
                if z == 3: o["ask"] = o["bid"] * 3 + 40
                if z == 4: o["live"] = False
            r[s] = o
        rows.append(r)
    return {"code": "T1", "expiry": "測試", "expiry_date": exp, "data_date": now.strftime("%Y-%m-%d"), "oi_date": eod, "updated": now.isoformat(timespec="seconds"), "live": True,
            "eod": False, "demo": False, "multiplier": 50, "step": 100, "source": "測試", "underlying": {"name": "台指期近月", "price": fut, "change": 0}, "rows": rows}


def py(c):
    legs = {(r["k"], s): r[s] for r in c["rows"] for s in "cp" if r[s].get("live") is not False}
    a = (c["rows"], c["underlying"]["price"], c["expiry_date"], dt.datetime.fromisoformat(c["updated"]), legs, c.get("oi_date") or c["data_date"])
    sm = ip.smile(*a); I = ip.fill(sm["iv"]); return dict(w.gex(*a), iv=[I[k] for k in sorted(I)])


def same(c, j, tag):
    p = py(c)
    assert j["from"] == p["from"] and abs(j["F"] - p["F"]) < 1e-6 and (j["up"], j["dn"]) == (p["up"], p["dn"]), (tag, {k: v for k, v in j.items() if k != "iv"}, {k: v for k, v in p.items() if k != "iv"})
    assert max(abs(a - b) for a, b in zip(j["iv"], p["iv"])) < 1e-5 and abs(j["net"] - p["net"]) < 1e-4 * max(1e6, abs(p["net"])), (tag, j["net"], p["net"])
    return p


with sync_playwright() as pw:
    b = pw.chromium.launch(**({"channel": os.environ["CHANNEL"]} if os.environ.get("CHANNEL") else {}))
    errs, feed = [], {}
    def route(r):
        u = r.request.url
        if u.split("?")[0].endswith("/api/chain") and r.request.method == "GET" and feed.get("on"):
            return r.fulfill(json=feed["next"]())
        if u.endswith("/api/health") and feed.get("on"): return r.fulfill(json={"ok": True})
        if "/api/" in u or "relay.json" in u: return r.fulfill(status=404, body="")
        return r.continue_() if u.startswith("http://localhost:8099") else r.abort()
    def page(width):
        c = b.new_context(viewport=dict(width=width, height=844), timezone_id="Asia/Taipei", device_scale_factor=2); c.route("**/*", route)
        if feed.get("on"): c.add_init_script("localStorage.setItem('txo.cfg','{\"api\":\"http://localhost:8099\"}')")   # 假後端同一個網址
        g = c.new_page(); g.on("pageerror", lambda e: "Failed to fetch" in str(e) or errs.append(str(e)[:200])); return g
    g = page(390); g.goto("http://localhost:8099/#gamma"); g.wait_for_selector(".gb .gr", timeout=20000)

    base, cnt = dt.datetime.now(ip.TW).replace(microsecond=0), {"parity": 0, "future": 0}
    for i in range(200):
        c = chain(rng.uniform(37000, 40000), 0, base, rng.choice([0, .1, .4, .8, .97]), rng.choice([0, 0, 0, 400]), i)
        c["underlying"]["price"] = round(ip.forward(ip.eod_quotes(c["rows"])) + rng.uniform(-250, 250))
        cnt[same(c, g.evaluate(JS, c), i)["from"]] += 1
    assert min(cnt.values()) > 20, cnt
    e = json.load(open(os.path.join(os.path.dirname(w.__file__), "..", "docs", "data", "chain.json"), encoding="utf-8"))
    j = g.evaluate(JS, e); p = w.gex(e["rows"], e["underlying"]["price"], e["expiry_date"], dt.datetime.fromisoformat(e["data_date"] + "T13:45:00+08:00"), None, e["data_date"])
    assert (j["from"], j["up"], j["dn"]) == ("parity", p["up"], p["dn"]) and abs(j["F"] - p["F"]) < 1e-6, (j, p)
    print("網頁＝後端：200 張隨機報價表", cnt, "；盤後檔標的", round(j["F"], 1), "台指期", e["underlying"]["price"])

    # 假後端：台指期固定 39205，選擇權掛單隱含的標的價會動
    F = {"v": 39015, "age": 0}
    feed.update(on=True, next=lambda: chain(F["v"], 39205, dt.datetime.now(ip.TW).replace(microsecond=0), 0, F["age"], 1))
    for width in (390, 1280):
        F.update(v=39015, age=0); g = page(width); g.goto("http://localhost:8099/#gamma"); g.reload()
        read = lambda: (re.search(r"標的 ([\d,]+)：(\S+)", g.inner_text("#page-gamma, main, body")) or [None, None, None])
        def wait(want, src):
            for _ in range(60):
                m = read()
                if m[1] and abs(int(m[1].replace(",", "")) - want) <= 2 and src in m[2]: return
                g.wait_for_timeout(500)
            raise AssertionError((width, want, src, read()[0], g.evaluate("[S.src,S.mode,S.route]")))
        wait(39015, "同到期"); t0 = time.time(); F["v"] = 38700; wait(38700, "同到期"); lag = time.time() - t0
        if SHOT: g.screenshot(path=f"{SHOT}/gamma_{width}.png")
        F["age"] = 400; wait(39205, "掛單不足"); F.update(age=0, v=38700); wait(38700, "同到期")
        over = g.evaluate("document.documentElement.scrollWidth-innerWidth"); assert over <= 0, over
        g.goto("http://localhost:8099/#vix"); g.wait_for_timeout(2500); a = re.search(r"週選價平 IV\s+([\d.]+)%", g.inner_text("body"))
        assert a and abs(float(a[1]) - 30) < 1.5, a
        if SHOT: g.screenshot(path=f"{SHOT}/vix_{width}.png")
        g.goto("http://localhost:8099/#decision"); g.wait_for_timeout(5000); d = re.search(r"價平（([\d,]+)）IV 約\s*([\d.]+)%", g.evaluate("document.body.textContent"))
        assert d and abs(int(d[1].replace(",", "")) - 38700) <= 100 and abs(float(d[2]) - float(a[1])) <= .11, (d, a)     # 每日決策頁和 VIX 頁同一個數字
        g.goto("http://localhost:8099/#endday"); g.wait_for_timeout(1500); assert "還差幾點從 38,70" in g.inner_text("body") or "還差幾點從 38,69" in g.inner_text("body")
        print(width, "px：只動掛單，Gamma 頁", round(lag, 1), "秒內更新；掛單停住會退回台指期；VIX 頁價平 IV", a[1] + "%"); g.context.close()

    if LIVE:                                       # 真報價：畫面數字＝後端算法對同一筆報價重算
        last = {}
        def real():
            last["c"] = json.load(urllib.request.urlopen(LIVE + "/api/chain", timeout=8)); last.setdefault("all", []).append(last["c"]); return last["c"]
        feed["next"] = real; g = page(1280); g.goto("http://localhost:8099/#gamma"); g.reload(); g.wait_for_timeout(5000); seen, end = [], time.time() + 60 * float(os.environ.get("LIVE_MIN", "3"))
        while time.time() < end:
            c, m = g.evaluate("(()=>{const m=document.body.innerText.match(/標的 ([\\d,]+)：(\\S+)/);return [S.src==='live'?S.chain:null,m&&[m[1],m[2]]]})()")
            if c and m:
                q = same(c, g.evaluate(JS, c), c["updated"]); near = [py(x)["F"] for x in last["all"][-4:]]; assert min(abs(int(m[0].replace(",", "")) - v) for v in near) <= 1, (m, near)   # 畫面最多慢幾次輪詢
                seen.append((c["updated"][11:19], round(q["F"], 1), c["underlying"]["price"], q["from"], q["up"], q["dn"], round(q["net"] / 1e8, 2)))
            g.wait_for_timeout(5000)
        if SHOT: g.screenshot(path=f"{SHOT}/gamma_live.png"); g.goto("http://localhost:8099/#vix"); g.wait_for_timeout(2500); g.screenshot(path=f"{SHOT}/vix_live.png"); print(re.search(r"週選價平 IV\s+([^\n]+)", g.inner_text("body"))[0].replace("\n", " "))
        assert len({x[1] for x in seen}) > 3, seen
        print("真報價", len(seen), "次畫面與重算一致，反推價出現", len({x[1] for x in seen}), "個不同值"); [print(*x) for x in seen[::max(1, len(seen) // 10)]]
    assert not errs, errs; print("PASS")
