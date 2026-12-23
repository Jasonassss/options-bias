/* 價差單試算（2026-12-23 使用者同意加入，③T字報價頁）
   只算兩腳同到期日、口數相同的垂直價差。一律用「現在真的成交得到」的價格：賣用買價、買用賣價。
   只讀報價，不下單；不改任何燈號。 */
(() => {
  const KEY = 'txo.spreadcalc.v1';
  const TYPES = {
    sp: { t: '看不跌：賣 Put 價差（SP＋BP）', side: 'p', credit: true, dir: '收權利金，不跌破就賺' },
    sc: { t: '看不漲：賣 Call 價差（SC＋BC）', side: 'c', credit: true, dir: '收權利金，不漲過就賺' },
    bc: { t: '看漲：買 Call 價差（BC＋SC）', side: 'c', credit: false, dir: '付權利金，漲過才賺' },
    bp: { t: '看跌：買 Put 價差（BP＋SP）', side: 'p', credit: false, dir: '付權利金，跌破才賺' },
  };
  let st = { type: 'sp', w: 200, lots: 1, off: 500 };
  try { st = { ...st, ...JSON.parse(localStorage.getItem(KEY) || '{}') } } catch (e) {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)) } catch (e) {} };

  /* a＝近履約價那腳（收錢型是賣、付錢型是買），b＝保護／賣出的遠腳。回傳點數 */
  function calc(type, near, far, a, b) {
    const T = TYPES[type], w = Math.abs(near - far);
    const nearPx = T.credit ? a?.bid : a?.ask, farPx = T.credit ? b?.ask : b?.bid;
    if (!w || nearPx == null || farPx == null) return { err: 'quote' };
    const net = nearPx - farPx; // 收錢型＝淨收；付錢型＝淨付
    if (net <= 0 || net >= w) return { err: 'price', net, w };
    const max = T.credit ? net : w - net, loss = T.credit ? w - net : net;
    const down = type === 'sp' || type === 'bp', be = down ? near - net : near + net;
    // 現在馬上反向平倉的損失＝兩腳買賣價差之和
    const slip = [a, b].every(o => o.bid != null && o.ask != null) ? (a.ask - a.bid) + (b.ask - b.bid) : null;
    return { w, net, max, loss, be, win: loss / w * 100, slip, nearPx, farPx };
  }
  const farOf = (type, near, w) => (type === 'sp' || type === 'bp') ? near - w : near + w;

  let el = null, ksig = '', last = '';
  function build(host) {
    el = document.createElement('section'); el.className = 'sec'; el.id = 'spreadcalc'; el.dataset.noguide = '';
    el.style.cssText = 'max-width:1240px;margin:8px auto';
    el.innerHTML = `<h2>價差單試算</h2>
<div class="form" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px">
<label style="grid-column:1/-1">做哪一種<select data-c="type">${Object.entries(TYPES).map(([k, v]) => `<option value="${k}">${v.t}</option>`).join('')}</select></label>
<label><span data-l="near"></span><select data-c="near"></select></label>
<label><span data-l="far"></span><select data-c="far"></select></label>
<label>組數<input data-c="lots" type="number" inputmode="numeric" min="1" max="999" step="1"></label></div><div data-out></div>`;
    const anchor = $('t'); anchor?.parentNode === host ? host.insertBefore(el, anchor) : host.appendChild(el);
    const q = c => el.querySelector(`[data-c="${c}"]`);
    q('type').value = TYPES[st.type] ? st.type : (st.type = 'sp'); q('lots').value = st.lots;
    el.addEventListener('change', e => {
      const c = e.target.dataset.c, U = S.chain?.underlying?.price; if (!c) return;
      if (c === 'type') { st.type = e.target.value; st.near = st.far = null; ksig = '' }
      if (c === 'near') { const w = Math.abs(st.near - st.far) || st.w; st.near = +e.target.value; st.far = farOf(st.type, st.near, w); ksig = '' }
      if (c === 'far') { st.far = +e.target.value; st.w = Math.abs(st.near - st.far) || st.w }
      if (c === 'lots') { st.lots = Math.min(999, Math.max(1, Math.floor(+e.target.value) || 1)); e.target.value = st.lots }
      if (U && st.near) st.off = Math.abs(st.near - U);
      save(); render();
    });
  }
  function fill(c) {
    const ks = c.rows.map(r => r.k).sort((a, b) => a - b), U = c.underlying.price, sig = c.code + ks[0] + '-' + ks.at(-1) + ks.length + st.type;
    if (sig === ksig || el.contains(document.activeElement) && ksig && document.activeElement.tagName === 'SELECT' && document.activeElement.dataset.c !== 'type' && document.activeElement.dataset.c !== 'near') return;
    ksig = sig;
    const close = (v, L) => L.reduce((m, k) => Math.abs(k - v) < Math.abs(m - v) ? k : m, L[0]);
    const T = TYPES[st.type], down = st.type === 'sp' || st.type === 'bp';
    if (!ks.includes(st.near)) { st.near = close(T.credit ? U + (down ? -1 : 1) * st.off : U, ks); st.far = null }
    const okFar = ks.filter(k => down ? k < st.near : k > st.near);
    if (!okFar.includes(st.far)) st.far = okFar.length ? close(farOf(st.type, st.near, st.w), okFar) : null;
    const opt = (L, v) => L.slice().reverse().map(k => `<option value="${k}"${k === v ? ' selected' : ''}>${n(k)}</option>`).join('');
    el.querySelector('[data-c="near"]').innerHTML = opt(ks, st.near);
    el.querySelector('[data-c="far"]').innerHTML = opt(okFar, st.far);
    const nm = T.side === 'p' ? 'Put' : 'Call';
    el.querySelector('[data-l="near"]').textContent = (T.credit ? '賣出 ' : '買進 ') + nm;
    el.querySelector('[data-l="far"]').textContent = (T.credit ? '買進 ' : '賣出 ') + nm + (T.credit ? '（保護）' : '');
  }
  function out(c) {
    const T = TYPES[st.type], nm = T.side === 'p' ? 'Put' : 'Call', U = c.underlying.price, m = c.multiplier || 50;
    const at = k => c.rows.find(r => r.k === k)?.[T.side], a = at(st.near), b = at(st.far);
    if (st.far == null) return '<p class="warn">這個履約價外面沒有更遠的履約價可以搭配，請換一個。</p>';
    const R = calc(st.type, st.near, st.far, a, b);
    if (R.err === 'quote') return '<p class="warn">有一腳現在沒人掛價，這組成交不了，先不試算。換有買價和賣價的履約價。</p>';
    if (R.err === 'price') return `<p class="warn">照現在掛價，這組${R.net <= 0 ? (T.credit ? '收不到錢' : '報價不合理') : '進場就穩賠'}（淨${T.credit ? '收' : '付'} ${n(R.net, 1)} 點、履約價差 ${n(R.w)} 點）。多半是買賣價差太大，不要用市價單。</p>`;
    const L = st.lots, yuan = p => money(p * L, m) + ' 元', gap = R.be - U, sg = st.type === 'sp' || st.type === 'bc';
    const kpi = (t, v, sm, col) => `<div class="kpi"><span>${t}</span><b class="num"${col ? ` style="color:var(${col})"` : ''}>${v}</b><small>${sm}</small></div>`;
    const W = [];
    const slipBad = R.slip != null && R.slip > R.max * .5;
    if (slipBad) W.push(`兩腳買賣價差合計 ${n(R.slip, 1)} 點，進場後馬上平倉就先賠掉，占最多可賺的 ${n(R.slip / R.max * 100)}%。用組合單掛限價，不要用市價。`);
    if (R.max / R.loss < .2) W.push(`賺賠比太差：賠一次，要賺 ${n(Math.ceil(R.loss / R.max))} 次才補得回來。`);
    if ([a, b].some(o => o.live === false)) W.push('有一腳不是即時報價（盤後值），數字只能參考。');
    if (S.src === 'eod') W.push(`現在是 ${esc(c.data_date || '')} 盤後的買賣價，開盤後會不同。`);
    if (S.src === 'demo' || c.demo) W.push('這是示範資料，不是真的報價。');
    return `<div class="kpis">
${kpi('最多賺', yuan(R.max), `${n(R.max, 1)} 點`, '--red')}
${kpi('最多賠', yuan(R.loss), `${n(R.loss, 1)} 點`, '--grn')}
${kpi('損益兩平', n(R.be, 1), `離現在${esc(c.underlying.name || '指數')} ${n(U)}　${s(gap, 0)} 點`)}
${kpi('至少要多少勝率', n(R.win, 0) + '%', '低於這個，長期會賠')}
${kpi(T.credit ? '大約要準備的保證金' : '要付的權利金', yuan(T.credit ? R.w : R.net), T.credit ? '履約價差 × 每點金額' : '付權利金的價差不用保證金')}</div>
<p>${T.credit ? '賣' : '買'} ${n(st.near)} ${nm} ${n(R.nearPx, 1)}、${T.credit ? '買' : '賣'} ${n(st.far)} ${nm} ${n(R.farPx, 1)}，淨${T.credit ? '收' : '付'} <b>${n(R.net, 1)}</b> 點。${esc(c.expiry || '')} 結算${sg ? '高於' : '低於'} <b>${n(R.be, 1)}</b> 才賺錢。</p>
${W.map(t => `<p class="warn"><b>${t}</b></p>`).join('')}
<p class="muted">賣用買價、買用賣價計算，未含手續費和交易稅。勝率是抱到結算、只看全賺或全賠的粗估。要用組合單，單獨平掉買進那一腳就會變成裸賣，虧損不再有上限。只是試算，不會下單，也不是買賣建議。</p>`;
  }
  function render() {
    const host = $('tqscroll'), c = S.chain; if (!host || !c?.rows?.length || !c.underlying?.price) return;
    if (st.code !== c.code) { st.code = c.code; st.near = st.far = null } // 換合約就重選履約價
    if (!el || !el.isConnected) { ksig = last = ''; build(host) }
    fill(c); const h = out(c);
    if (h !== last && !String(getSelection?.() || '')) { last = h; el.querySelector('[data-out]').innerHTML = h }
  }
  const tick = () => { try { if (!document.hidden && S.route === 'tquote') render() } catch (e) { console.error('spreadcalc', e) } };
  setInterval(tick, 1500); setTimeout(tick, 900);
  window.__spreadCalc = { calc, farOf };
})();
