// sweet 規則版「區間撐壓互換」（使用者 2026-12-22 同意加入觀察模式）：
// 原作者 @albt_love 手畫緩衝帶/中繼站選點主觀、規則未公開；本站用寫死規則重做（代理版、非原版）：
// 60分K與日K swing pivots（左右各5根）抓前高前低，0.5×ATR14 內群聚成區間色帶，
// 突破區間上緣後回測守住中點＝撐壓互換確認。預設關、觀察、不進燈號、不是買賣訊號。
// 回測分級（同⑦）：回測守住◎複核中、突破當天追價✗、跌破做空✗。
(() => {
  const CFGKEY = 'txo.multik.ta.v2', LOGKEY = 'txo.sweetlog';
  let daily = null, m60 = null, loading = false;
  const F = v => v == null || !isFinite(v) ? '—' : Math.round(v).toLocaleString('zh-TW');
  const pct = v => (v >= 0 ? '+' : '') + v.toFixed(2) + '%';
  const loadCfg = () => { try { return JSON.parse(localStorage.getItem(CFGKEY) || '{}') || {} } catch (e) { return {} } };
  const txCfg = () => { const all = loadCfg(); all.tx = all.tx || { tf: 'D', n: 120, ma: [5, 13, 20, 34, 55, 60, 89], levels: '', on: {} }; all.tx.on = all.tx.on || {}; return [all, all.tx]; };
  const livePrice = () => { const t = document.getElementById('uprice')?.textContent || '';
    const m = t.replace(/,/g, '').match(/\d{4,6}(?:\.\d+)?/); return m ? parseFloat(m[0]) : null; };

  const style = document.createElement('style');
  style.textContent = `.sw-bar{background:#241026;border:2px solid #e040fb;border-radius:12px;padding:10px 12px;margin:10px 0;line-height:1.7;max-width:100%;overflow-x:clip;overflow-anchor:none}
.sw-bar button,.sw-card button{min-height:48px;font-size:16px;font-weight:800;border-radius:10px;padding:10px 14px;margin:4px 8px 4px 0;cursor:pointer;background:#2a2124;color:#f7f1ee;border:2px solid #e040fb;max-width:100%;white-space:normal;overflow-wrap:anywhere;line-height:1.35}
.sw-bar button.on,.sw-card button.on{background:#e040fb;color:#2b0a33}
.sw-card{line-height:1.8;max-width:100%;overflow-x:clip;overflow-anchor:none;font-variant-numeric:tabular-nums}
.sw-card .sw-row{margin:8px 0;overflow-wrap:anywhere}
.sw-zone{height:34px;line-height:28px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;border-radius:6px;padding:3px 8px;margin:2px 0;font-size:14.5px}
@media(max-width:420px){.sw-bar button,.sw-card button{width:100%;margin-right:0}}`;
  document.head.appendChild(style);

  // ---- 規則核心（與回測腳本同法；multik.js 詳情頁有一份相同邏輯）----
  function zonesOf(bars) { // bars: [{h,l,c,v}]
    const N = bars.length; if (N < 60) return null;
    let atr = 0; const p = 14;
    for (let i = N - p; i < N; i++) atr += Math.max(bars[i].h - bars[i].l,
      Math.abs(bars[i].h - bars[i - 1].c), Math.abs(bars[i].l - bars[i - 1].c));
    atr /= p;
    const pts = [], span = 5;
    for (let i = Math.max(span, N - 250); i < N - span; i++) {
      let isH = true, isL = true;
      for (let j = i - span; j <= i + span; j++) {
        if (bars[j].h > bars[i].h) isH = false;
        if (bars[j].l < bars[i].l) isL = false;
      }
      if (isH) pts.push({ i, p: bars[i].h, v: bars[i].v || 0 });
      else if (isL) pts.push({ i, p: bars[i].l, v: bars[i].v || 0 });
    }
    pts.sort((a, b) => a.p - b.p);
    const tol = 0.5 * atr, cls = [];
    for (const pt of pts) {
      const last = cls[cls.length - 1];
      if (last && pt.p - last[last.length - 1].p <= tol) last.push(pt); else cls.push([pt]);
    }
    const avgV = bars.slice(-60).reduce((s, b) => s + (b.v || 0), 0) / 60 || 1;
    const zones = cls.map(cl => {
      let lo = Math.min(...cl.map(x => x.p)), hi = Math.max(...cl.map(x => x.p));
      if (hi - lo < 0.2 * atr) { lo -= 0.1 * atr; hi += 0.1 * atr; }
      const score = cl.length + Math.max(...cl.map(x => x.i)) / N
        + Math.min(1, cl.reduce((s, x) => s + x.v, 0) / cl.length / avgV) * 0.5;
      return { lo, hi, mid: (lo + hi) / 2, n: cl.length, score };
    });
    const last = bars[N - 1].c;
    const up = zones.filter(z => z.mid > last).sort((a, b) => a.mid - b.mid)[0] || null;
    const dn = zones.filter(z => z.mid <= last).sort((a, b) => b.mid - a.mid)[0] || null;
    // 狀態：近10根收盤穿越區間上緣/下緣
    let state = '區間外整理', stateZone = null;
    for (let i = Math.max(1, N - 10); i < N; i++) {
      for (const z of zones) {
        // 只認最近的下方支撐區突破/上方壓力區跌破，避免舊的遠區間中點蓋掉目前區間（2026-12-22修：37,694誤報）
        if (z === dn && bars[i - 1].c <= z.hi && bars[i].c > z.hi && last > z.mid) {
          const retest = bars.slice(i + 1).some(b => b.l <= z.hi * 1.003 && b.c >= z.mid);
          state = retest ? '回測守住・撐壓互換確認' : '突破區間上緣・待回測';
          stateZone = z;
        } else if (z === up && bars[i - 1].c >= z.lo && bars[i].c < z.lo && last < z.mid) {
          state = '收破區間下緣・失效警示'; stateZone = z;
        }
      }
    }
    if (state === '區間外整理') {
      const inside = zones.find(z => last >= z.lo && last <= z.hi);
      if (inside) { state = '區間內整理'; stateZone = inside; }
    }
    return { atr, zones, up, dn, state, stateZone, last };
  }
  window.__txoSweetZone = { zonesOf };

  function compute() {
    if (!daily || daily.c.length < 120) return null;
    const N = daily.c.length;
    const bars = daily.d.map((d, i) => ({ d, h: daily.h[i], l: daily.l[i], c: daily.c[i], v: daily.v[i] }));
    const dz = zonesOf(bars);
    const mz = m60 && m60.length >= 60 ? zonesOf(m60) : null;
    const price = livePrice() || dz.last;
    const ma250 = N >= 250 ? daily.c.slice(N - 250).reduce((s, x) => s + x, 0) / 250 : null;
    const round = Math.ceil(price / 1000) * 1000;
    const tgt = dz.up ? dz.up.hi + (dz.up.hi - dz.up.lo) : null;
    return { date: daily.d[N - 1], close: dz.last, price, dz, mz, ma250, round, tgt };
  }

  function logDaily(r) {
    try { const arr = JSON.parse(localStorage.getItem(LOGKEY) || '[]');
      const z = x => x ? [Math.round(x.lo), Math.round(x.hi), Math.round(x.mid), x.n] : null;
      const rec = { date: r.date, close: r.close, price: Math.round(r.price),
        state: r.dz.state, up: z(r.dz.up), dn: z(r.dz.dn),
        m60state: r.mz?.state || null, m60up: z(r.mz?.up), m60dn: z(r.mz?.dn) };
      const i = arr.findIndex(x => x.date === r.date);
      if (i >= 0) arr[i] = rec; else arr.push(rec);
      localStorage.setItem(LOGKEY, JSON.stringify(arr.slice(-240))); } catch (e) {}
  }

  const setTxt = (el, t) => { if (el && el.textContent !== t) el.textContent = t; };
  const setHtml = (el, h) => { if (el && el.innerHTML !== h) el.innerHTML = h; };
  const zoneTxt = (z, price) => z
    ? `<b style="color:#f48fb1">${F(z.lo)}~${F(z.hi)}</b>（中點/中繼站 <b style="color:#e040fb">${F(z.mid)}</b>，觸碰${z.n}次，距現價 ${pct((z.mid / price - 1) * 100)}）`
    : '無（資料範圍內找不到）';

  function buildBar(bar) {
    bar.innerHTML = `<div><b style="font-size:18px">區間撐壓互換（sweet 規則版・觀察・預設關・不進燈號）</b></div>`
      + `<button type="button" data-sw-all="1"></button>`
      + `<span>原作者手畫緩衝帶選點主觀，本站用寫死規則重做（代理版、非原版）。開了之後點上方指數進詳情看粉紫色帶；8 個指數詳情裡也有同一開關、各自保存。分級：回測守住◎複核中、突破追價✗、跌破做空✗。</span>`;
  }
  function buildCard(card) {
    card.innerHTML = `<h2>區間撐壓互換觀察卡（sweet 規則版・預設關・不進燈號）</h2>`
      + `<div class="sw-row"><b>這個指標做什麼用：</b>把前高前低密集的位置畫成「區間色帶」（不是一條線），看價格突破區間後回測守不守得住——守住代表舊壓力變新支撐（撐壓互換），是 sweet 緩衝帶/中繼站的規則版。<b>看多久：</b>60分K區間看數日、日K區間看數週波段。</div>`
      + `<div class="sw-row"><b>sweet 最新主張（12/22 22:08，附圖已讀：台指近全60分K現價38,195，紅圈圈現價）：</b>前一條 39,153 未站回、價格跌出緩衝帶，這條方向結算正確。新線是 <b>38,353</b>：看 60 分K（約數日短線），三根 60 分K 內站回 38,353 才算假跌破、重回區間，之後才有機會先回中繼 <b>39,153</b>、再看頂 <b>39,655</b>；三根內站不回 38,353，就不是假跌破、偏真跌破，反彈先當壓力、不要預設會回頂。觀察模式、不進燈號。</div>`
      + `<div class="sw-row"><button type="button" data-sw-toggle="sweetzone">區間撐壓互換・目前關・按了開</button></div>`
      + `<div class="sw-row" data-sw-reading>日K資料載入中…</div>`
      + `<div class="sw-row" data-sw-zones></div>`
      + `<div class="sw-row" data-sw-judge></div>`
      + `<div class="sw-row"><b>回測分級與不行用法（台指日K 2019–2026/12/21，扣0.10%成本）：</b>突破後5日內回測守住中點◎複核中（2026-12-22獨立複核 n=55、20日勝54%均+0.49%，2024起 n=21 勝62%均+2.14%低於基準+2.46%，原驗證段 n=17 勝76%均+5.05%未能重現，持續每日結算累積新樣本再定級）；突破當天追價✗（20日均+1.07%輸基準、5日近乎零）；收破區間下緣做空✗（20日均-0.83%，跌破後多反彈）。60分K樣本僅約6週且在下跌段，突破/回測皆負、只當位置參考。每日狀態由管線重算寫入 docs/data/verify_log.json 供08:35結算（localStorage紀錄排程讀不到、僅本機參考）。</div>`;
  }
  function update(bar, card) {
    const [, c] = txCfg(), r = compute();
    const on = !!c.on.sweetzone;
    const allBtn = bar.querySelector('[data-sw-all]');
    setTxt(allBtn, `區間撐壓互換・目前${on ? '開・按了關' : '關・按了開'}`);
    allBtn.classList.toggle('on', on);
    const tog = card.querySelector('[data-sw-toggle]');
    setTxt(tog, `區間撐壓互換・目前${on ? '開・按了關' : '關・按了開'}`); tog.classList.toggle('on', on);
    if (!r) return;
    logDaily(r);
    const { dz, mz } = r;
    setHtml(card.querySelector('[data-sw-reading]'),
      `<b>目前讀數（${r.date}收 ${F(r.close)}，現價 ${F(r.price)}）：</b>日K狀態「<b style="color:#e040fb">${dz.state}</b>」；上方壓力區 ${zoneTxt(dz.up, r.price)}；下方支撐區 ${zoneTxt(dz.dn, r.price)}。`
      + (mz ? `<br>60分K狀態「<b style="color:#ba68c8">${mz.state}</b>」；上方區 ${zoneTxt(mz.up, r.price)}；下方區 ${zoneTxt(mz.dn, r.price)}（5分K合成、看數日）。` : '<br>60分K區間資料載入中。'));
    const rows = [dz.up, dz.dn].filter(Boolean).map(z => {
      const inside = r.price >= z.lo && r.price <= z.hi;
      return `<div class="sw-zone" style="background:#e040fb${inside ? '55' : '22'};border:${inside ? '2.5px' : '1px'} solid #e040fb">${z === dz.up ? '上方壓力區' : '下方支撐區'}　${F(z.lo)} ~ ${F(z.hi)}　中點 ${F(z.mid)}${inside ? '　◀ 現價在這' : ''}</div>`;
    }).join('');
    setHtml(card.querySelector('[data-sw-zones]'), rows);
    const invalid = dz.dn ? dz.dn.lo : null;
    setHtml(card.querySelector('[data-sw-judge]'),
      `<b>對行情判斷【${dz.state}】</b>（日K看數週、60分看數日）：`
      + (dz.state.includes('回測守住')
        ? `突破後回測守住中點，撐壓互換確認，順勢優先；守住支撐區中點 ${F(dz.dn?.mid)} 不收破，往上方壓力區 ${F(dz.up?.lo)}~${F(dz.up?.hi)} 看${r.tgt ? `，等幅推估目標約 ${F(r.tgt)}` : ''}${r.ma250 ? `、年線 ${F(r.ma250)}` : ''}、整數關 ${F(r.round)} 都是要過的關，收破支撐區下緣 ${F(invalid)} 失效。`
        : dz.state.includes('突破')
        ? `剛站上區間上緣還沒回測，不要追價（回測✗）；等回測支撐區中點 ${F(dz.dn?.mid)} 守住才算確認，收回區間內就是假突破。`
        : dz.state.includes('失效')
        ? `收破區間下緣，舊支撐失效、反彈先當壓力；但跌破做空回測✗不行（多反彈），等站回壓力區中點 ${F(dz.up?.mid)} 才解除警示。`
        : `價格在區間${dz.state.includes('內') ? '裡面' : '之間'}整理，站上上方區上緣 ${F(dz.up?.hi)} 並回測守住才轉強，收破下方區下緣 ${F(invalid)} 轉弱，沒出去之前不預設立場。`)
      + `區間是位置參考不是買賣訊號，配燈號與量價一起看。`);
  }

  function mount(force) {
    const route = document.body.dataset.route || location.hash.slice(1);
    const detail = document.getElementById('multik-detail');
    const detailOpen = detail && !detail.hidden && detail.innerHTML;
    let bar = document.getElementById('sweetzone-bar'), card = document.getElementById('sweetzone-ind');
    if (route !== 'kline' || detailOpen) { bar?.remove(); card?.remove(); return; }
    const nav = document.getElementById('multik-nav'), settings = document.getElementById('k-settings');
    if (!nav && !settings) return;
    if (!daily && !loading) { loading = true;
      fetch('data/kline_d.json?t=' + Math.floor(Date.now() / 600000), { cache: 'no-store' }).then(r => r.json()).then(d => { daily = d; mount(); }).catch(() => { loading = false; });
      fetch('data/kline_5m.json?t=' + Math.floor(Date.now() / 600000), { cache: 'no-store' }).then(r => r.json()).then(d => {
        const buckets = new Map();
        for (const b of d.bars || []) { const k = Math.floor(b[0] / 60);
          const cur = buckets.get(k); if (!cur) buckets.set(k, { h: b[2], l: b[3], c: b[4], v: b[5] || 0 });
          else { cur.h = Math.max(cur.h, b[2]); cur.l = Math.min(cur.l, b[3]); cur.c = b[4]; cur.v += b[5] || 0; } }
        m60 = [...buckets.values()]; mount(); }).catch(() => {});
    }
    if (!force && window.__userScrolling && window.__userScrolling()) return;
    if (window.getSelection && String(window.getSelection())) return;
    if (!bar) { bar = document.createElement('div'); bar.id = 'sweetzone-bar'; bar.className = 'sw-bar'; buildBar(bar);
      const vp = document.getElementById('vegaspa-bar');
      if (vp) vp.after(bar); else nav ? nav.before(bar) : settings.before(bar); }
    if (!card) { card = document.createElement('section'); card.id = 'sweetzone-ind'; card.className = 'sec sw-card'; buildCard(card);
      const vp = document.getElementById('vegaspa-ind');
      if (vp) vp.after(card); else nav ? nav.after(card) : settings.before(card); }
    update(bar, card);
  }

  document.addEventListener('click', e => {
    if (!e.target.closest?.('[data-sw-all],[data-sw-toggle]')) return;
    const [all, c] = txCfg(); c.on.sweetzone = !c.on.sweetzone;
    try { localStorage.setItem(CFGKEY, JSON.stringify(all)) } catch (err) {}
    const ev = new CustomEvent('txo-multik-cfg-reload', { detail: {} });
    dispatchEvent(ev);
    mount(true);
  });
  let queued = false;
  new MutationObserver(() => { if (queued) return; queued = true;
    requestAnimationFrame(() => { queued = false; mount(); }); })
    .observe(document.body, { childList: true, subtree: true });
  addEventListener('hashchange', () => setTimeout(mount, 50));
  mount();
  setInterval(mount, 4000);
})();
