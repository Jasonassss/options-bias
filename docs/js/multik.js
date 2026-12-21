/* ② K 線頁指數/匯率圖（2026-12-21 使用者要求）：
   最上方兩欄：左加權指數、右台指期主圖（#kchart-main 移入右欄，設定區仍在下方全寬）；
   其餘富台/摩台/櫃買/美元指數/美元台幣在下方橫排（寬螢幕每排 4 個、手機每排 2 個）。
   每張圖都能放技術分析：均線 5/10/20/60/120/240、布林通道、KD、MACD 開關（存本機），
   附白話判讀。資料 docs/data/multik.json（build_multik.py）；資料太少時明示累積中、不硬算。
   每張是 .sec 大區塊，摺疊開關由 collapse.js 自動加上並記住狀態。紅漲綠跌。 */
(() => {
  const REST = ['ftse', 'msci', 'tpex', 'dxy', 'usdtwd'];
  const MAS = [5, 10, 20, 60, 120, 240];
  const MACOL = { 5: '#f5c518', 10: '#4da3ff', 20: '#ff7ab6', 60: '#b388ff', 120: '#4dd0c4', 240: '#ff9f43' };
  let data = null, loading = false, liveQ = null;
  // 詳情頁狀態保持：即時重繪把 DOM 洗掉時靠這個補回，不會突然跳出來
  let detailKey = null;
  try { detailKey = sessionStorage.getItem('txo.multik.detail') || null } catch (e) {}
  const setDetailKey = k => { detailKey = k;
    try { k ? sessionStorage.setItem('txo.multik.detail', k)
            : sessionStorage.removeItem('txo.multik.detail') } catch (e) {} };

  // 每張圖的技術分析開關，存這台裝置
  const KEY = 'txo.multik.ta.v1';
  let ta = {};
  try { ta = JSON.parse(localStorage.getItem(KEY) || '{}') || {} } catch (e) { ta = {} }
  const cfg = k => ta[k] || (ta[k] = { ma: [5, 20, 60], bb: false, kd: false, macd: false });
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(ta)) } catch (e) { } };

  const style = document.createElement('style');
  style.textContent = `
.multik-top{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:10px 0;align-items:start}
.multik-top>.sec{margin:0;padding:10px;min-width:0}
.multik-top .chart svg{width:100%;height:auto}
.multik-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:10px 0}
.multik-grid>.sec{margin:0;padding:10px;min-width:0}
.multik-grid>h2{grid-column:1/-1;margin:4px 2px 0;font-size:19px}
.multik-card h2{font-size:16px;margin:0 0 2px}
.multik-last{font-size:22px;font-weight:800;line-height:1.25}
.multik-sub{font-size:12px;color:var(--muted,#9a8f8f);line-height:1.5;word-break:break-all}
.multik-chart svg{display:block;width:100%;height:auto}
.multik-ta{display:flex;flex-wrap:wrap;gap:5px;margin:6px 0}
.multik-ta button{min-height:36px;padding:4px 9px;border-radius:999px;border:1px solid var(--line,#4a3a3a);background:#241a1c;color:var(--ink,#f2e9e9);font-size:13px;font-weight:700}
.multik-ta button.on{background:#3a3216;border-color:#8a6d1f;color:var(--yel,#f5c518)}
.multik-read{font-size:13px;line-height:1.6;margin:6px 0 2px}
.multik-nav{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:10px 0;padding:10px;border:1px solid var(--line,#4a3a3a);border-radius:12px;background:#1d1416}
.multik-nav h2{grid-column:1/-1;margin:0;font-size:16px}
.multik-nav button{min-height:48px;border-radius:8px;border:1px solid var(--line,#4a3a3a);background:#241a1c;color:var(--ink,#f2e9e9);font-size:14px;font-weight:700;display:flex;justify-content:space-between;align-items:center;gap:6px;padding:6px 10px;text-align:left}
.multik-nav button b{font-size:16px;white-space:nowrap}
.multik-nav button small{display:block;font-size:11.5px;font-weight:600}
.multik-nav-note{grid-column:1/-1;font-size:12.5px;color:var(--muted,#9a8f8f)}
.multik-detail-btn,.multik-back-btn{width:100%;height:42px;border-radius:8px;border:1px solid #8a6d1f;background:#3a3216;color:var(--yel,#f5c518);font-size:14px;font-weight:700;margin:6px 0}
.multik-back-btn{margin:10px 0 0}
#multik-detail .multik-chart svg{width:100%;height:auto}
@media(max-width:1100px){.multik-grid{grid-template-columns:repeat(2,1fr)}}
@media(max-width:640px){.multik-top{gap:6px}.multik-top>.sec{padding:7px}}
@media(max-width:420px){.multik-grid{gap:6px}.multik-grid>.sec{padding:7px}.multik-last{font-size:18px}}`;
  document.head.appendChild(style);

  const fmt = (v, dec) => v == null || !isFinite(v) ? '—'
    : Number(v).toLocaleString('zh-TW', { minimumFractionDigits: dec, maximumFractionDigits: dec });
  const decOf = key => (key === 'usdtwd' ? 3 : key === 'dxy' || key === 'tpex' ? 2 : 0);

  // ---- 指標計算（用全部日K算，畫最後 120 根）----
  const sma = (a, p) => a.map((_, i) => i + 1 < p ? null : a.slice(i + 1 - p, i + 1).reduce((s, v) => s + v, 0) / p);
  function bollinger(c, p = 20, m = 2) {
    return c.map((_, i) => {
      if (i + 1 < p) return null;
      const w = c.slice(i + 1 - p, i + 1), mu = w.reduce((s, v) => s + v, 0) / p;
      const sd = Math.sqrt(w.reduce((s, v) => s + (v - mu) ** 2, 0) / p);
      return { up: mu + m * sd, mid: mu, lo: mu - m * sd };
    });
  }
  function kd(bars, p = 9) {
    let K = 50, D = 50; const out = [];
    bars.forEach((b, i) => {
      if (i + 1 < p) { out.push(null); return; }
      const w = bars.slice(i + 1 - p, i + 1);
      const hi = Math.max(...w.map(x => x.h)), lo = Math.min(...w.map(x => x.l));
      const rsv = hi === lo ? 50 : (b.c - lo) / (hi - lo) * 100;
      K = K * 2 / 3 + rsv / 3; D = D * 2 / 3 + K / 3;
      out.push({ k: K, d: D });
    });
    return out;
  }
  function macd(c) {
    const ema = (a, p) => { const k = 2 / (p + 1); let e = a[0]; return a.map(v => (e = v * k + e * (1 - k))); };
    const e12 = ema(c, 12), e26 = ema(c, 26);
    const dif = e12.map((v, i) => v - e26[i]);
    const dea = ema(dif, 9);
    return dif.map((v, i) => ({ dif: v, dea: dea[i], hist: (v - dea[i]) * 2 }));
  }
  const lastOf = a => { for (let i = a.length - 1; i >= 0; i--) if (a[i] != null) return a[i]; return null; };

  function chart(key, bars) {
    const c = cfg(key), all = bars || [], k = all.slice(-120), off = all.length - k.length;
    if (!k.length) return '<p class="multik-sub">資料暫缺</p>';
    const closes = all.map(b => b.c);
    const maAll = {}; for (const p of MAS) maAll[p] = sma(closes, p);
    const bbAll = c.bb ? bollinger(closes) : null;
    const W = 320, H = 150, padR = 44, padT = 6, padB = 16, dec = decOf(key);
    let hi = Math.max(...k.map(b => b.h)), lo = Math.min(...k.map(b => b.l));
    const inView = [];
    for (const p of c.ma) inView.push(...maAll[p].slice(off));
    if (bbAll) for (const v of bbAll.slice(off)) if (v) inView.push(v.up, v.lo);
    const span0 = (hi - lo) || 1;
    for (const v of inView) if (v != null && v > lo - span0 * .4 && v < hi + span0 * .4) { hi = Math.max(hi, v); lo = Math.min(lo, v); }
    const span = (hi - lo) || 1;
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
    const line = (arr, col, dash = '') => {
      const pts = arr.map((v, i) => v == null ? null : `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).filter(Boolean);
      return pts.length > 1 ? `<polyline points="${pts.join(' ')}" fill="none" stroke="${col}" stroke-width="1.4" ${dash}/>` : '';
    };
    if (bbAll) {
      const seg = bbAll.slice(off);
      g += line(seg.map(v => v?.up ?? null), '#9a8f8f', 'stroke-dasharray="4 3"')
        + line(seg.map(v => v?.mid ?? null), '#cbb')
        + line(seg.map(v => v?.lo ?? null), '#9a8f8f', 'stroke-dasharray="4 3"');
    }
    for (const p of c.ma) g += line(maAll[p].slice(off), MACOL[p]);
    g += `<text x="0" y="${H - 3}" font-size="10" fill="#cbb">${k[0].d.slice(2)}</text>`
      + `<text x="${W - padR}" y="${H - 3}" font-size="10" fill="#cbb" text-anchor="end">${k[k.length - 1].d.slice(2)}</text></svg>`;
    if (c.kd) g += subPanel(kd(all).slice(off), [['k', '#f5c518'], ['d', '#4da3ff']], 0, 100, 'KD');
    if (c.macd) {
      const m = macd(closes).slice(off);
      const mx = Math.max(...m.map(v => Math.abs(v.hist)), ...m.map(v => Math.abs(v.dif)), 1e-9);
      g += subPanel(m, [['dif', '#f5c518'], ['dea', '#4da3ff']], -mx, mx, 'MACD', m.map(v => v.hist));
    }
    return g;
  }

  function subPanel(seg, series, lo, hi, label, hist) {
    const W = 320, H = 64, padR = 44;
    const X = i => (i + 0.5) * (W - padR) / Math.max(seg.length, 1);
    const Y = v => 4 + (hi - v) / ((hi - lo) || 1) * (H - 14);
    let g = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}">`;
    if (lo < 0) g += `<line x1="0" x2="${W - padR}" y1="${Y(0)}" y2="${Y(0)}" stroke="#ffffff33"/>`;
    if (hist) hist.forEach((v, i) => {
      g += `<rect x="${X(i) - 1}" y="${Y(Math.max(0, v))}" width="2" height="${Math.max(1, Math.abs(Y(v) - Y(0)))}" fill="${v >= 0 ? '#ff4d4f' : '#35d07f'}" opacity=".6"/>`;
    });
    for (const [field, col] of series) {
      const pts = seg.map((v, i) => v == null ? null : `${X(i).toFixed(1)},${Y(v[field]).toFixed(1)}`).filter(Boolean);
      if (pts.length > 1) g += `<polyline points="${pts.join(' ')}" fill="none" stroke="${col}" stroke-width="1.3"/>`;
    }
    const last = lastOf(seg);
    g += `<text x="${W - padR + 3}" y="14" font-size="10" fill="#cbb">${label}</text>`
      + (last ? `<text x="${W - padR + 3}" y="28" font-size="10" fill="#f5c518">${last[series[0][0]].toFixed(1)}</text>`
        + `<text x="${W - padR + 3}" y="42" font-size="10" fill="#4da3ff">${last[series[1][0]].toFixed(1)}</text>` : '')
      + '</svg>';
    return g;
  }

  // 白話判讀：價格對均線、KD、MACD、布林位置；資料不足明說
  function reading(key, bars) {
    const all = bars || [], dec = decOf(key);
    if (all.length < 20) return `日K 只有 ${all.length} 根，技術分析資料不足、累積中（至少 20 根才判讀均線/KD）。`;
    const closes = all.map(b => b.c), last = closes[closes.length - 1];
    const parts = [];
    for (const p of [20, 60]) {
      const m = lastOf(sma(closes, p));
      if (m != null) parts.push(`<span style="color:${MACOL[p]}">${p}日線 ${fmt(m, dec)}</span>，價格在${last >= m ? '<b class="r">上面</b>' : '<b class="g">下面</b>'}`);
    }
    const kdv = lastOf(kd(all));
    if (kdv) parts.push(`KD K=${kdv.k.toFixed(0)} D=${kdv.d.toFixed(0)}${kdv.k > 80 ? '（過熱）' : kdv.k < 20 ? '（超跌）' : ''}`);
    const mv = macd(closes)[closes.length - 1];
    if (mv) parts.push(`MACD ${mv.dif >= mv.dea ? '<b class="r">多方</b>' : '<b class="g">空方</b>'}（柱${mv.hist >= 0 ? '紅' : '綠'}）`);
    const bb = lastOf(bollinger(closes));
    if (bb) parts.push(`布林${last >= bb.up ? '碰上軌（偏熱）' : last <= bb.lo ? '碰下軌（偏冷）' : last >= bb.mid ? '在中線之上' : '在中線之下'}`);
    return parts.join('；') + '。';
  }

  function taBar(key) {
    const c = cfg(key);
    return `<div class="multik-ta" role="group" aria-label="技術分析開關">`
      + MAS.map(p => `<button type="button" data-mk-ta="${key}:ma${p}" class="${c.ma.includes(p) ? 'on' : ''}" style="border-left:4px solid ${MACOL[p]}">${p}日線</button>`).join('')
      + `<button type="button" data-mk-ta="${key}:bb" class="${c.bb ? 'on' : ''}">布林</button>`
      + `<button type="button" data-mk-ta="${key}:kd" class="${c.kd ? 'on' : ''}">KD</button>`
      + `<button type="button" data-mk-ta="${key}:macd" class="${c.macd ? 'on' : ''}">MACD</button></div>`;
  }

  // 群益即時價（後端 /api/indices）；拿不到就標延遲，不假裝即時
  const liveOf = key => liveQ?.items?.[key]?.live ? liveQ.items[key] : null;
  const badge = key => { const q = liveOf(key);
    return q ? `<span class="r" style="font-weight:800">● 群益即時 ${(q.updated || '').slice(11, 19)}</span>`
             : `<span style="color:#f5c518;font-weight:800">○ 延遲</span>`; };
  const priceHtml = (key, it) => { const dec = decOf(key), q = liveOf(key);
    const last = q ? q.price : it.last, pct = q ? q.pct : it.pct, chg = q ? q.chg : it.chg;
    const cls = pct == null ? '' : pct >= 0 ? 'r' : 'g';
    return { cls, html: fmt(last, dec) + (pct == null ? '' :
      ` <span class="${cls}">${chg >= 0 ? '+' : ''}${fmt(chg, dec)}（${pct >= 0 ? '+' : ''}${pct}%）</span>`) }; };

  function card(key, it) {
    const p = priceHtml(key, it);
    // 列表頁簡潔版：價格+圖+判讀，技術分析開關進詳情頁再開
    return `<section class="sec multik-card" id="multik-${key}"><h2>${it.label} K 線圖 <small data-mk-badge="${key}">${badge(key)}</small></h2>`
      + `<div class="multik-last ${p.cls}" data-mk-price="${key}">${p.html}</div>`
      + `<div class="multik-chart">${chart(key, it.bars || [])}</div>`
      + `<p class="multik-read">${reading(key, it.bars || [])}</p>`
      + `<button type="button" class="multik-detail-btn" data-mk-open="${key}">點進去看詳情・技術分析 ▸</button>`
      + `<p class="multik-sub">${it.date || ''}・日K ${(it.bars || []).length} 根${it.note ? '・' + it.note : ''}<br>來源：${it.source}</p></section>`;
  }

  // 詳情頁：獨立一頁，只顯示這個指數，技術分析開關在這裡
  function detailHtml(key) {
    const it = data.items[key], p = priceHtml(key, it);
    return `<button type="button" class="multik-back-btn" data-mk-back="1">◂ 回列表（全部 7 張圖）</button>`
      + `<section class="sec multik-card" id="multik-detail-card" data-collapse-key="kline|multik-detail-${key}"><h2>${it.label} 詳情 <small data-mk-badge="${key}">${badge(key)}</small></h2>`
      + `<div class="multik-last ${p.cls}" data-mk-price="${key}">${p.html}</div>`
      + taBar(key)
      + `<div class="multik-chart">${chart(key, it.bars || [])}</div>`
      + `<p class="multik-read">${reading(key, it.bars || [])}</p>`
      + `<p class="multik-sub">${it.date || ''}・日K ${(it.bars || []).length} 根${it.note ? '・' + it.note : ''}<br>來源：${it.source}</p></section>`;
  }
  function openDetail(key, scroll = true) {
    setDetailKey(key);
    let box = document.getElementById('multik-detail');
    if (!box) {
      box = document.createElement('div');
      box.id = 'multik-detail';
      const nav = document.getElementById('multik-nav');
      if (nav) nav.before(box);
      else document.getElementById('pg')?.prepend(box);
    }
    box.innerHTML = detailHtml(key);
    box.hidden = false;
    for (const id of ['multik-nav', 'multik-top', 'multik-grid']) {
      const el = document.getElementById(id);
      if (el) el.hidden = true;
    }
    if (scroll) box.scrollIntoView({ block: 'start' });
  }
  window.__mkCloseDetail = silent => { if (detailKey) { setDetailKey(null); const b = document.getElementById('multik-detail'); if (b) { b.hidden = true; b.innerHTML = '' } for (const id of ['multik-nav','multik-top','multik-grid']) { const el = document.getElementById(id); if (el) el.hidden = false } } };
  function closeDetail() {
    setDetailKey(null);
    const box = document.getElementById('multik-detail');
    if (box) { box.hidden = true; box.innerHTML = ''; }
    for (const id of ['multik-nav', 'multik-top', 'multik-grid']) {
      const el = document.getElementById(id);
      if (el) el.hidden = false;
    }
    document.getElementById('multik-nav')?.scrollIntoView({ block: 'start' });
  }

  // 開關點擊：只重畫該張圖，不動台指期主圖
  document.addEventListener('click', e => {
    if (e.target.closest?.('[data-mk-back]')) { closeDetail(); return; }
    const open = e.target.closest?.('[data-mk-open]');
    if (open && data?.items[open.dataset.mkOpen]) { openDetail(open.dataset.mkOpen); return; }
    const jump = e.target.closest?.('[data-mk-jump]');
    if (jump) {
      const id = jump.dataset.mkJump;
      if (id.startsWith('multik-') && data?.items[id.slice(7)]) { openDetail(id.slice(7)); return; }
      const el = document.getElementById(id);
      if (el) {
        if (el.classList.contains('is-collapsed'))
          el.querySelector('.collapse-btn')?.click();
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      return;
    }
    const btn = e.target.closest?.('[data-mk-ta]');
    if (!btn || !data) return;
    const [key, what] = btn.dataset.mkTa.split(':');
    const c = cfg(key);
    if (what.startsWith('ma')) {
      const p = +what.slice(2);
      c.ma = c.ma.includes(p) ? c.ma.filter(x => x !== p) : [...c.ma, p].sort((a, b) => a - b);
    } else c[what] = !c[what];
    save();
    if (!data.items[key]) return;
    const detail = document.getElementById('multik-detail-card');
    if (detail) {
      detail.querySelector('.multik-ta').outerHTML = taBar(key);
      detail.querySelector('.multik-chart').innerHTML = chart(key, data.items[key].bars || []);
    }
    const list = document.getElementById('multik-' + key);
    if (list) list.querySelector('.multik-chart').innerHTML = chart(key, data.items[key].bars || []);
  });

  function inject() {
    if (window.__userScrolling && window.__userScrolling()) return; // 滑動中不插入/搬移節點，避免畫面跳動，停手後 interval 補上
    const main = document.getElementById('kchart-main');
    if (!main) return;
    if (!data) { load(); return; }
    const txp = document.getElementById('multik-nav-tx-price');
    if (txp) { const u = document.getElementById('uprice')?.textContent?.trim();
      const c = document.getElementById('uchg')?.textContent?.trim();
      const html = u ? u + (c ? ` <small class="${document.getElementById('uchg')?.className || ''}">${c}</small>` : '') : '';
      if (html && txp.innerHTML !== html) txp.innerHTML = html; }
    // 詳情開啟中：DOM 被即時重繪洗掉就補回詳情、藏好列表，不要跳出來
    if (detailKey && data.items[detailKey]) {
      const box = document.getElementById('multik-detail');
      if (!box || box.hidden || !document.getElementById('multik-detail-card')) {
        if (!document.getElementById('multik-nav')) { /* 先讓下面把清單建好再開詳情 */ }
        else { openDetail(detailKey, false); return; }
      } else {
        for (const id of ['multik-nav', 'multik-top', 'multik-grid']) {
          const el = document.getElementById(id); if (el) el.hidden = true;
        }
        return;
      }
    }
    if (main.parentElement?.id === 'multik-top' && document.getElementById('multik-grid')
      && document.getElementById('multik-nav') && !document.getElementById('multik-nav').hidden && !detailKey) return;
    const existingNav = document.getElementById('multik-nav');
    if (existingNav) {
      const detailOpen = document.getElementById('multik-detail') && !document.getElementById('multik-detail').hidden;
      if (!detailOpen) existingNav.hidden = false;
      const pg = document.getElementById('pg');
      if (pg && existingNav.parentElement === pg && pg.firstElementChild !== existingNav) pg.prepend(existingNav);
    }
    // 七張圖快速跳轉列：上方兩張（加權/台指期）+ 下方五張，一眼看到全部都在
    if (!document.getElementById('multik-nav')) {
      const nav = document.createElement('div');
      nav.className = 'multik-nav';
      nav.id = 'multik-nav';
      const row = (key, label, id) => { const it = data.items[key] || {};
        const p = priceHtml(key, it);
        return `<button type="button" data-mk-jump="${id}"><span>${label} ▸<small data-mk-badge="${key}">${badge(key)}</small></span><b class="${p.cls}" data-mk-price="${key}">${p.html}</b></button>`; };
      nav.innerHTML = '<h2>指數清單（共 7 項）</h2>'
        + row('taiex', '加權指數', 'multik-taiex')
        + `<button type="button" data-mk-jump="kchart-main"><span>台指期 ▸<small data-mk-badge="tx">${badge('tx')}</small></span><b id="multik-nav-tx-price">${document.getElementById('uprice')?.textContent?.trim() || '—'}</b></button>`
        + REST.filter(k => data.items[k]).map(k => row(k, data.items[k].label, 'multik-' + k)).join('')
        + '<span class="multik-nav-note">點任一項進詳情頁看大圖、開關技術分析（均線／布林／KD／MACD）</span>';
      const pg = document.getElementById('pg');
      if (pg) pg.prepend(nav); else main.before(nav);
    }
    // 最上方兩欄：左加權指數、右台指期主圖
    if (main.parentElement?.id !== 'multik-top' && data.items.taiex) {
      const top = document.createElement('div');
      top.className = 'multik-top';
      top.id = 'multik-top';
      main.before(top);
      top.innerHTML = card('taiex', data.items.taiex);
      top.appendChild(main);   // 台指期移到右欄（設定區留在下方全寬）
    }
    if (!document.getElementById('multik-grid')) {
      const grid = document.createElement('div');
      grid.className = 'multik-grid';
      grid.id = 'multik-grid';
      grid.innerHTML = '<h2>其他指數與匯率 K 線（日K）</h2>'
        + REST.filter(k => data.items[k]).map(k => card(k, data.items[k])).join('');
      (document.getElementById('multik-top') || main).after(grid);
    }
    if (detailKey && data.items[detailKey]) openDetail(detailKey, false);
  }

  let loadFails = 0;
  function load() {
    if (loading || data) return;
    loading = true;
    fetch('data/multik.json?t=' + Math.floor(Date.now() / 600000), { cache: 'no-store' })
      .then(r => r.ok ? r.json() : null).catch(() => null)
      .then(j => { loading = false;
        if (j && j.items && Object.keys(j.items).length) { data = j; loadFails = 0; inject(); }
        else { loadFails++; setTimeout(load, Math.min(30000, 3000 * loadFails)); } }); // 失敗退避重試，不永久缺席
  }

  async function pollLive() {
    let api = '';
    try { api = (JSON.parse(localStorage.getItem('txo.cfg') || '{}').api || '').replace(/\/$/, '') } catch (e) {}
    try {
      const r = await fetch(api + '/api/indices', { cache: 'no-store' });
      if (!r.ok) return;
      liveQ = await r.json();
    } catch (e) { return; }
    if (!data) return;
    for (const key of ['taiex', 'tx', 'ftse', 'msci', 'tpex', 'dxy', 'usdtwd']) {
      const bh = badge(key);
      document.querySelectorAll(`[data-mk-badge="${key}"]`).forEach(el => { if (el.innerHTML !== bh) el.innerHTML = bh });
      const it = data.items[key]; if (!it) continue;
      const p = priceHtml(key, it);
      document.querySelectorAll(`[data-mk-price="${key}"]`).forEach(el => {
        if (el.innerHTML !== p.html) el.innerHTML = p.html;
        el.classList.toggle('r', p.cls === 'r'); el.classList.toggle('g', p.cls === 'g');
      });
    }
  }
  pollLive(); setInterval(pollLive, 2000);

  let queued = false;
  const obs = new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; inject(); });
  });
  obs.observe(document.body, { childList: true, subtree: true });
  setInterval(inject, 1000);
  inject();
})();
