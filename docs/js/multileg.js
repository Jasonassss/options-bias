/* 多腳組合試算（③T字報價頁，價差單試算下方）：最多 4 腳，到期損益＋整組 Greeks。
   買用賣價、賣用買價。只讀報價，不下單；不改任何燈號。算法在 greeks.js。 */
(() => {
  const KEY = 'txo.multileg.v1', NM = { C: 'Call', P: 'Put' };
  // 每腳：口數、買賣權、離價平幾倍「到期前預期波動」、再往外幾點
  const PRE = {
    ic: { t: '鐵兀鷹：賣兩邊、買更外側保護（盤整賺）', L: [[-1, 'P', -1, 0], [1, 'P', -1, -200], [-1, 'C', 1, 0], [1, 'C', 1, 200]] },
    ib: { t: '鐵蝶：賣價平兩邊、買外側保護（盤整賺）', L: [[-1, 'P', 0, 0], [1, 'P', -1, 0], [-1, 'C', 0, 0], [1, 'C', 1, 0]] },
    ls: { t: '買進跨式：價平 Call＋Put 都買（大動賺）', L: [[1, 'C', 0, 0], [1, 'P', 0, 0]] },
    lg: { t: '買進勒式：價外 Call＋Put 都買（大動賺）', L: [[1, 'C', .5, 0], [1, 'P', -.5, 0]] },
    bf: { t: 'Call 蝶式：買一、賣二、買一（停在中間賺）', L: [[1, 'C', -.5, 0], [-2, 'C', 0, 0], [1, 'C', .5, 0]] },
    my: { t: '自己組', L: null },
  };
  let st = { pre: 'ic', legs: [] };
  try { const v = JSON.parse(localStorage.getItem(KEY) || 'null'); if (v && PRE[v.pre] && Array.isArray(v.legs)) st = v } catch (e) {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)) } catch (e) {} };
  let el = null, last = '', sig = '';

  function preset(c) {
    if (st.pre === 'my') { if (!st.legs.length) st.legs = [{ q: 1, t: 'C', k: c.atm }]; return }
    // 預期波動＝標的×價平IV×√時間，取整百
    const G = Greeks.table(c, S.src), em = Math.max(200, Math.round((G?.atm && G.T ? G.F * G.atm * Math.sqrt(G.T) : 500) / 100) * 100);
    const ks = c.rows.map(r => r.k), mid = Math.round(c.atm / 100) * 100, near = v => ks.reduce((m, k) => Math.abs(k - v) < Math.abs(m - v) ? k : m, ks[0]);
    st.legs = PRE[st.pre].L.map(([q, t, o, x]) => ({ q, t, k: near(mid + Math.round(o * em / 100) * 100 + x) }));
  }
  function form(c) {
    const ks = c.rows.map(r => r.k), opt = (L, v) => L.map(([a, b]) => `<option value="${a}"${String(a) === String(v) ? ' selected' : ''}>${b}</option>`).join('');
    el.querySelector('[data-legs]').innerHTML = st.legs.map((l, i) => `<div data-i="${i}" style="display:grid;grid-template-columns:1.1fr 1.1fr 1.4fr 1fr auto;gap:6px;margin:6px 0;align-items:center">
<select data-f="s" aria-label="買或賣">${opt([[1, '買進'], [-1, '賣出']], Math.sign(l.q))}</select><select data-f="t" aria-label="買權或賣權">${opt([['C', 'Call'], ['P', 'Put']], l.t)}</select>
<select data-f="k" aria-label="履約價">${opt(ks.map(k => [k, n(k)]), l.k)}</select><input data-f="n" aria-label="口數" type="number" inputmode="numeric" min="1" max="99" step="1" value="${Math.abs(l.q)}">
<button type="button" data-del aria-label="刪除這一腳" style="background:#2a2124;color:var(--ink);border:1px solid var(--line);border-radius:8px;min-width:40px;min-height:40px"${st.legs.length < 2 ? ' disabled' : ''}>✕</button></div>`).join('') + (st.legs.length < 4 ? '<button type="button" data-add style="background:#2a2124;color:var(--ink);border:1px solid var(--line);border-radius:8px;padding:8px 14px;min-height:40px">＋加一腳</button>' : '');
  }
  function build() {
    el = document.createElement('section'); el.className = 'sec'; el.id = 'multileg'; el.dataset.noguide = ''; el.style.cssText = 'max-width:1240px;margin:8px auto';
    el.innerHTML = `<h2>多腳組合試算</h2><div class="form"><label>做哪一種<select data-pre>${Object.entries(PRE).map(([k, v]) => `<option value="${k}"${k === st.pre ? ' selected' : ''}>${v.t}</option>`).join('')}</select></label><div data-legs></div></div><div data-out></div>`;
    $('tqscroll').appendChild(el);
    const mine = () => { st.pre = 'my'; el.querySelector('[data-pre]').value = 'my' };
    el.addEventListener('change', e => {
      const c = S.chain, x = e.target; if (!c) return;
      if (x.dataset.pre != null) { st.pre = x.value; if (st.pre !== 'my') preset(c); form(c) }
      const box = x.closest('[data-i]');
      if (box) {
        const l = st.legs[+box.dataset.i], g = f => box.querySelector(`[data-f="${f}"]`), q = Math.min(99, Math.max(1, Math.floor(+g('n').value) || 1));
        g('n').value = q; l.q = +g('s').value * q; l.t = g('t').value; l.k = +g('k').value; mine();
      }
      save(); render();
    });
    el.addEventListener('click', e => {
      const c = S.chain, d = e.target.closest('[data-del]'), a = e.target.closest('[data-add]'); if (!c || !d && !a) return;
      if (d) st.legs.splice(+d.closest('[data-i]').dataset.i, 1); else st.legs.push({ q: 1, t: 'C', k: c.atm });
      mine(); save(); form(c); render();
    });
  }
  // 每腳補上成交得到的價格；有一腳沒掛價回 null
  function priced(c, legs) {
    const o = legs.map(l => { const r = c.rows.find(x => x.k === l.k), q = r?.[l.t.toLowerCase()], px = l.q > 0 ? q?.ask : q?.bid; return px > 0 ? { ...l, px, live: q.live } : null });
    return o.every(Boolean) ? o : null;
  }
  function out(c) {
    const L = priced(c, st.legs), m = c.multiplier || 50, F0 = c.underlying.price;
    if (!L) return '<p class="warn">有一腳現在沒人掛價，這組成交不了，先不試算。換有買價和賣價的履約價。</p>';
    const R = Greeks.analyse(L), yuan = p => money(p, m) + ' 元', kpi = (t, v, sm, col) => `<div class="kpi"><span>${t}</span><b class="num"${col ? ` style="color:var(${col})"` : ''}>${v}</b><small>${sm}</small></div>`;
    const G = Greeks.table(c, S.src), g = G && L.map(l => [l.q, G.rows.get(l.k)?.[l.t.toLowerCase()]]), sum = g && g.every(x => x[1]) ? k => g.reduce((s, [q, x]) => s + q * x[k], 0) * m : null;
    const W = [];
    if (R.min === -Infinity) W.push('這組有沒被保護到的賣出 Call，指數一直漲，虧損沒有上限。');
    if (Greeks.pnl(L, 0) < Math.min(...L.map(l => Greeks.pnl(L, l.k))) - 1e-6 && L.reduce((s, l) => s + (l.t === 'P' ? l.q : 0), 0) < 0) W.push('這組有沒被保護到的賣出 Put，大跌時虧損會一直擴大；「最多賠」是指數跌到 0 的極端值。');
    if (R.max <= 0) W.push('照現在掛價，這組不管結算在哪都賺不到錢。多半是買賣價差太大，不要用市價單。');
    if (R.min >= 0) W.push('照掛價算不會賠，通常是報價過期，實際多半成交不到。');
    if (L.some(l => l.live === false)) W.push('有一腳不是即時報價（盤後值），數字只能參考。');
    if (S.src === 'eod') W.push(`現在是 ${esc(c.data_date || '')} 盤後的買賣價，開盤後會不同。`);
    if (S.src === 'demo' || c.demo) W.push('這是示範資料，不是真的報價。');
    const at = [...new Set([-1000, -500, 0, 500, 1000].map(d => Math.round((F0 + d) / 50) * 50).concat(st.legs.map(l => l.k)))].sort((a, b) => a - b);
    return `<div class="kpis">
${kpi('最多賺', R.max === Infinity ? '沒有上限' : yuan(R.max), R.max === Infinity ? '指數越漲賺越多' : n(R.max, 1) + ' 點', '--red')}
${kpi('最多賠', R.min === -Infinity ? '沒有上限' : yuan(Math.max(0, -R.min)), R.min === -Infinity ? '指數越漲賠越多' : n(Math.max(0, -R.min), 1) + ' 點', '--grn')}
${kpi('損益兩平', R.be.length ? R.be.map(x => n(x)).join('／') : '沒有', `現在${esc(c.underlying.name || '指數')} ${n(F0)}${G?.from === 'parity' ? '，選擇權反推 ' + n(G.F) : ''}`)}
${kpi(R.net >= 0 ? '進場先收' : '進場先付', yuan(Math.abs(R.net)), n(Math.abs(R.net), 1) + ' 點')}
${sum ? kpi('指數漲 100 點', s(Math.round(sum('delta') * 100)) + ' 元', '整組 Delta，現在馬上動的估計') + kpi('放著過一天', s(Math.round(sum('theta'))) + ' 元', '整組 Theta，其他都不變') + kpi('IV 上升 1 個百分點', s(Math.round(sum('vega'))) + ' 元', '整組 Vega') : ''}</div>
<p>${L.map(l => `${l.q > 0 ? '買' : '賣'} ${n(l.k)} ${NM[l.t]} ${Math.abs(l.q)} 口 @${n(l.px, 1)}`).join('、')}。</p>
<div class="scroll"><table class="dt"><thead><tr><th>結算在</th>${at.map(x => `<th>${n(x)}</th>`).join('')}</tr></thead><tbody><tr><td>損益（元）</td>${at.map(x => { const v = Math.round(Greeks.pnl(L, x) * m); return `<td class="${cls(v)}">${s(v)}</td>` }).join('')}</tr></tbody></table></div>
${W.map(t => `<p class="warn"><b>${t}</b></p>`).join('')}
<p class="muted">買用賣價、賣用買價，抱到 ${esc(c.expiry || '')} 結算。未含手續費、交易稅和保證金（有賣出就要保證金，金額以券商為準）。只是試算，不會下單，也不是買賣建議。</p>`;
  }
  function render() {
    const c = S.chain; if (!$('tqscroll') || !c?.rows?.length || !c.underlying?.price) return;
    if (!el || !el.isConnected) { last = sig = ''; build() }
    const ks = c.rows.map(r => r.k), now = c.code + ks[0] + '-' + ks.at(-1) + ks.length;
    if (now !== sig && !el.contains(document.activeElement)) {   // 換合約或履約價範圍變了才重建，不打斷正在選的人
      if (st.code !== c.code || !st.legs.length || st.legs.some(l => !ks.includes(l.k))) { if (st.pre === 'my') st.legs = st.legs.filter(l => ks.includes(l.k)); preset(c); st.code = c.code }
      sig = now; form(c);
    }
    const h = out(c); if (h !== last && !String(getSelection?.() || '')) { last = h; el.querySelector('[data-out]').innerHTML = h }
  }
  const tick = () => { try { if (!document.hidden && S.route === 'tquote') render() } catch (e) { console.error('multileg', e) } };
  setInterval(tick, 1500); setTimeout(tick, 1100);
})();
