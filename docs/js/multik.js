/* ② K 線頁小圖：加權指數／富台指／摩台指／櫃買指數／美元指數／美元台幣 日K
   橫向排列（寬螢幕每排 4 個、手機每排 2 個），每張是 .sec 大區塊，
   摺疊開關由 collapse.js 自動加上並記住狀態。資料 docs/data/multik.json（build_multik.py）。 */
(() => {
  const ORDER = ['taiex', 'ftse', 'msci', 'tpex', 'dxy', 'usdtwd'];
  let data = null, loading = false;

  const style = document.createElement('style');
  style.textContent = `
.multik-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:10px 0}
.multik-grid>.sec{margin:0;padding:10px;min-width:0}
.multik-grid>h2{grid-column:1/-1;margin:4px 2px 0;font-size:19px}
.multik-card h2{font-size:16px;margin:0 0 2px}
.multik-last{font-size:22px;font-weight:800;line-height:1.25}
.multik-sub{font-size:12px;color:var(--muted,#9a8f8f);line-height:1.5;word-break:break-all}
.multik-chart svg{display:block;width:100%;height:auto}
@media(max-width:1100px){.multik-grid{grid-template-columns:repeat(2,1fr)}}
@media(max-width:420px){.multik-grid{gap:6px}.multik-grid>.sec{padding:7px}.multik-last{font-size:18px}}`;
  document.head.appendChild(style);

  const fmt = (v, dec) => v == null ? '—'
    : Number(v).toLocaleString('zh-TW', { minimumFractionDigits: dec, maximumFractionDigits: dec });
  const decOf = key => (key === 'usdtwd' ? 3 : key === 'dxy' || key === 'tpex' ? 2 : 0);

  function chart(key, bars) {
    const k = bars.slice(-120);
    if (!k.length) return '<p class="multik-sub">資料暫缺</p>';
    const W = 320, H = 150, padR = 44, padT = 6, padB = 16;
    const hi = Math.max(...k.map(b => b.h)), lo = Math.min(...k.map(b => b.l));
    const span = (hi - lo) || 1, dec = decOf(key);
    const X = i => (i + 0.5) * (W - padR) / k.length;
    const Y = v => padT + (hi - v) / span * (H - padT - padB);
    const bw = Math.max(1, (W - padR) / k.length * 0.65);
    let g = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="日K圖">`;
    for (const v of [hi, (hi + lo) / 2, lo])
      g += `<line x1="0" x2="${W - padR}" y1="${Y(v)}" y2="${Y(v)}" stroke="#ffffff22"/>`
        + `<text x="${W - padR + 3}" y="${Y(v) + 4}" font-size="10" fill="#cbb">${fmt(v, dec)}</text>`;
    k.forEach((b, i) => {
      const up = b.c >= b.o, col = up ? '#ff4d4f' : '#35d07f';   // 紅漲綠跌（台股慣例）
      g += `<line x1="${X(i)}" x2="${X(i)}" y1="${Y(b.h)}" y2="${Y(b.l)}" stroke="${col}"/>`
        + `<rect x="${X(i) - bw / 2}" y="${Y(Math.max(b.o, b.c))}" width="${bw}" `
        + `height="${Math.max(1, Math.abs(Y(b.o) - Y(b.c)))}" fill="${col}"/>`;
    });
    g += `<text x="0" y="${H - 3}" font-size="10" fill="#cbb">${k[0].d.slice(2)}</text>`
      + `<text x="${W - padR}" y="${H - 3}" font-size="10" fill="#cbb" text-anchor="end">${k[k.length - 1].d.slice(2)}</text></svg>`;
    return g;
  }

  function card(key, it) {
    const dec = decOf(key);
    const cls = it.pct == null ? '' : it.pct >= 0 ? 'r' : 'g';
    const chgTxt = it.pct == null ? '' :
      ` <span class="${cls}">${it.chg >= 0 ? '+' : ''}${fmt(it.chg, dec)}（${it.pct >= 0 ? '+' : ''}${it.pct}%）</span>`;
    return `<section class="sec multik-card" id="multik-${key}"><h2>${it.label} K 線圖</h2>`
      + `<div class="multik-last ${cls}">${fmt(it.last, dec)}${chgTxt}</div>`
      + `<div class="multik-chart">${chart(key, it.bars || [])}</div>`
      + `<p class="multik-sub">${it.date || ''}・日K ${(it.bars || []).length} 根${it.note ? '・' + it.note : ''}<br>來源：${it.source}</p></section>`;
  }

  function inject() {
    const main = document.getElementById('kchart-main');
    if (!main || document.getElementById('multik-grid')) return;
    if (!data) { load(); return; }
    const grid = document.createElement('div');
    grid.className = 'multik-grid';
    grid.id = 'multik-grid';
    grid.innerHTML = '<h2>其他指數與匯率 K 線（日K）</h2>'
      + ORDER.filter(k => data.items[k]).map(k => card(k, data.items[k])).join('');
    main.after(grid);
  }

  function load() {
    if (loading || data) return;
    loading = true;
    fetch('data/multik.json?t=' + Math.floor(Date.now() / 600000), { cache: 'no-store' })
      .then(r => r.ok ? r.json() : null).catch(() => null)
      .then(j => { data = j || { items: {} }; loading = false; inject(); });
  }

  let queued = false;
  const obs = new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; inject(); });
  });
  obs.observe(document.body, { childList: true, subtree: true });
  inject();
})();
