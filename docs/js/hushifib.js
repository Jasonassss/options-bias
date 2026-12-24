// 第一波菲波擴展（加密胡適 2026-12-22 影片畫法，使用者 2026-12-23 要求加入）：②K線頁觀察卡。
// 止跌低點=0、第一波高點=1，拉回 0.382–0.618 後看 1.272／1.5 擴展。規則與 backtests/hushi_fib.py 完全相同（加權收盤）。
// 待驗證、不進法人燈號、不是買賣訊號；只讀 data/market.json，backend 不用重開。
(() => {
  const KEY = 'txo.hushifib', LOOK = 120, DROP = 0.10, RISE = 0.05, PULL = 0.382;
  let rows = null, loading = false, fetchedAt = 0;
  const F = v => v == null || !isFinite(v) ? '—' : Math.round(v).toLocaleString('zh-TW');
  const md = d => d.slice(5).replace('-', '/');
  const cfg = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {} } catch (e) { return {} } };
  const save = c => { try { localStorage.setItem(KEY, JSON.stringify(c)) } catch (e) {} };

  // c=收盤陣列、i=當日；只用當日以前的資料
  function state(c, i) {
    const a = Math.max(0, i - LOOK + 1); let h = a, l, p;
    for (let k = a; k <= i; k++) if (c[k] >= c[h]) h = k;
    if (h >= i) return null;
    l = h; for (let k = h; k <= i; k++) if (c[k] <= c[l]) l = k;
    if ((c[h] - c[l]) / c[h] < DROP || l >= i) return null;
    p = l; for (let k = l; k <= i; k++) if (c[k] >= c[p]) p = k;
    if (c[p] / c[l] - 1 < RISE) return null;
    let s = null; // 下降趨勢線：從高點 H 往下、貼住 H~L 之間收盤的上緣
    for (let k = h + 5; k <= l; k++) { const v = (c[k] - c[h]) / (k - h); if (s === null || v > s) s = v; }
    let brk = false; if (s !== null) for (let k = l + 1; k <= i; k++) if (c[k] > c[h] + s * (k - h)) brk = true;
    return { h, l, p, r: (c[p] - c[i]) / (c[p] - c[l]), brk };
  }
  window.HushiFib = { state };

  const style = document.createElement('style');
  style.textContent = `.hf-card{line-height:1.8;max-width:100%;overflow-x:clip;overflow-anchor:none;font-variant-numeric:tabular-nums}
.hf-card .hf-row{margin:8px 0;overflow-wrap:anywhere}
.hf-card table{width:100%;border-collapse:collapse;font-size:15px}.hf-card td{padding:6px 8px;border-bottom:1px solid var(--line,#4a3a3a)}.hf-card td:nth-child(2){text-align:right;font-weight:800;white-space:nowrap}
.hf-card input{width:130px;max-width:42vw;min-height:48px;font-size:16px;padding:6px 10px;margin:4px 6px 4px 0;background:#151012;border:1px solid var(--line,#4a3a3a);border-radius:8px;color:var(--ink,#f2e9e9)}
.hf-card button{min-height:48px;font-size:16px;font-weight:800;border-radius:10px;padding:10px 14px;margin:4px 8px 4px 0;background:#2a2124;color:#f7f1ee;border:2px solid #ffb74d;cursor:pointer}`;
  document.head.appendChild(style);

  function buildCard(card) {
    card.innerHTML = `<h2>第一波菲波擴展（加密胡適畫法・本站代理規則・待驗證・不進燈號）</h2>`
      + `<div class="hf-row"><b>怎麼用：</b>大跌止跌的低點當 0，第一波反彈高點當 1。等指數拉回到一半左右站穩，再往上抓 1.272 和 1.5 當目標；跌破 0 就作廢。跟 Abby 斐波不同：那張抓近 20 日波段的回檔，這張抓大跌後的反彈目標。這張只看日線（近 120 個交易日自動找錨點，不隨分K／週／月切換），看約 1–6 個月。</div>`
      + `<div class="hf-row" data-hf-now>資料載入中…</div><table><tbody data-hf-lv></tbody></table>`
      + `<div class="hf-row">自己填：<input type="text" inputmode="decimal" data-hf-lo placeholder="0＝低點" aria-label="止跌低點"><input type="text" inputmode="decimal" data-hf-hi placeholder="1＝第一波高點" aria-label="第一波高點"><button type="button" data-hf-save>套用</button><button type="button" data-hf-clear>回自動</button></div>`
      + `<div class="hf-row"><b>準不準：</b>加權 2007–2026 收盤回測，跌一成以上、反彈 5% 以上才算。拉回後 120 個交易日內，先到 1.272 的有 <b>51%</b>（平常 43%，35 次），先到 1.5 的有 <b>47%</b>（平常 35%，34 次）；有先突破下降趨勢線的是 64%、55%，但只有 11 次。<b>比平常好一點，次數太少還不能確定。</b></div>`
      + `<div class="hf-row"><b>不行的用法：</b>把 1.5 當成最高點放空。作者舉的 2008 年剛好到 1.5 就反轉，但歷史上最後停在 0.2 倍到 7.7 倍都有。拉回時也有近一半會先跌破低點，要有失效價。</div>`;
  }
  const setHtml = (el, h) => { if (el && el.__h !== h) { el.__h = h; el.innerHTML = h; } };
  function update(card) {
    const g = cfg();
    for (const [q, v] of [['[data-hf-lo]', g.lo || ''], ['[data-hf-hi]', g.hi || '']]) { const e = card.querySelector(q);
      if (e && document.activeElement !== e && e.dataset.v !== String(v)) { e.value = v; e.dataset.v = String(v); } }
    if (!rows || rows.length < LOOK) return;
    const c = rows.map(x => x.v), i = c.length - 1, now = c[i], man = +g.lo > 0 && +g.hi > +g.lo;
    let lo, hi, head, tail = '';
    if (man) { lo = +g.lo; hi = +g.hi; head = `手動：0＝${F(lo)}、1＝${F(hi)}`; }
    else { const s = state(c, i);
      if (!s) { setHtml(card.querySelector('[data-hf-now]'), `<b>${md(rows[i].d)} 收 ${F(now)}：</b>目前沒有符合的型態（要先跌一成以上、再反彈 5% 以上）。`);
        setHtml(card.querySelector('[data-hf-lv]'), ''); return; }
      lo = c[s.l]; hi = c[s.p]; const deep = (hi - Math.min(...c.slice(s.p, i + 1))) / (hi - lo);
      head = `自動（收盤）：0＝${F(lo)}（${md(rows[s.l].d)}）、1＝${F(hi)}（${md(rows[s.p].d)}）`;
      tail = `；${s.brk ? '反彈時已突破' : '還沒突破'}從高點 ${F(c[s.h])}（${md(rows[s.h].d)}）下來的下降趨勢線` + (deep > 0.786 ? `。<b>這一波拉回最深到 ${Math.round(deep * 100)}%，幾乎跌回起點，型態偏弱</b>` : ''); }
    const r = (hi - now) / (hi - lo);
    const st = now < lo ? '已跌破 0，這組作廢' : r <= 0 ? '已高過第一波高點' : r < PULL ? '還沒拉回到觀察區' : r <= 0.618 ? '在 0.382–0.618 拉回觀察區' : '拉回超過 0.618，偏深';
    setHtml(card.querySelector('[data-hf-now]'), `<b>${md(rows[i].d)} 收 ${F(now)}：${st}</b>${r > 0 && r <= 1 ? `（第一波漲幅吐回 ${Math.round(r * 100)}%）` : ''}。${head}${tail}。盤中高低點可能跟收盤不同，要照盤中價畫請用下面自己填。`);
    const at = k => lo + k * (hi - lo), dist = v => { const p = (v / now - 1) * 100; return `${p >= 0 ? '+' : ''}${p.toFixed(1)}%`; };
    setHtml(card.querySelector('[data-hf-lv]'), [[1.5, '目標二（作者 2008 年例子的高點）'], [1.272, '目標一'], [1, '第一波高點，站上才算續漲'], [0.618, '拉回 0.382 的位置（觀察區上緣）'], [0.5, '拉回一半'], [0.382, '拉回 0.618 的位置（觀察區下緣）'], [0, '失效價：收盤跌破就作廢']]
      .map(([k, t]) => `<tr><td>${k}　${t}</td><td>${F(at(k))}<br><small>${dist(at(k))}</small></td></tr>`).join(''));
  }
  function mount(force) {
    const route = document.body.dataset.route || location.hash.slice(1), detail = document.getElementById('multik-detail');
    let card = document.getElementById('hushifib-ind');
    if (route !== 'kline' || (detail && !detail.hidden && detail.innerHTML)) { card?.remove(); return; }
    const nav = document.getElementById('multik-nav'), settings = document.getElementById('k-settings');
    if (!nav && !settings) return;
    if ((!rows || Date.now() - fetchedAt > 3600000) && !loading) { loading = true; fetchedAt = Date.now();
      fetch('data/market.json?t=' + Math.floor(Date.now() / 600000), { cache: 'no-store' }).then(r => r.json())
        .then(m => { rows = (m.taiex || []).filter(x => x.v); loading = false; mount(true); }).catch(() => { setTimeout(() => { loading = false; }, 30000); }); }
    if (!force && window.__userScrolling && window.__userScrolling()) return;
    if (window.getSelection && String(window.getSelection())) return;
    if (!card) { card = document.createElement('section'); card.id = 'hushifib-ind'; card.className = 'sec hf-card'; buildCard(card);
      const anchor = document.getElementById('vegaspa-ind') || nav; anchor ? anchor.after(card) : settings.before(card); }
    update(card);
  }
  document.addEventListener('click', e => {
    const s = e.target.closest?.('[data-hf-save]'), x = e.target.closest?.('[data-hf-clear]'); if (!s && !x) return;
    const num = q => parseFloat((document.querySelector(q)?.value || '').replace(/,/g, '')) || '';
    const lo = num('[data-hf-lo]'), hi = num('[data-hf-hi]');
    if (s && !(lo > 0 && hi > lo)) { if (typeof toast === 'function') toast('低點和高點都要填，而且高點要大於低點'); return; }
    save(s ? { lo, hi } : {}); if (x) document.querySelectorAll('.hf-card input').forEach(n => { n.value = ''; });
    mount(true);
  });
  let queued = false;
  new MutationObserver(() => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; mount(); }); })
    .observe(document.body, { childList: true, subtree: true });
  addEventListener('hashchange', () => setTimeout(mount, 50));
  mount(); setInterval(mount, 4000);
})();
