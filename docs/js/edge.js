/* 送分題監控：讀 data/edges.json（每天盤後由 build_edges.py 算好）
   1. 跌停價以下、到期一定歸零的賣權（觀察清單＋歷史成交最高價）
   2. 大台／小台／微台收盤價差 */
const Edge = (() => {
  let D = null, loading = null;
  const dd = d => d ? d.slice(5).replace('-', '/') : '';
  const WD = d => '日一二三四五六'[new Date(d + 'T12:00:00+08:00').getDay()];

  async function load() {
    if (D) return D;
    loading ||= getJSON('data/edges.json?t=' + Math.floor(Date.now() / 600000), 8000)
      .then(j => (D = j)).catch(() => (D = { error: true }));
    await loading;
    if (typeof renderAll === 'function' && ['overview', 'edge', 'tquote'].includes(S.route)) renderAll(true);
    return D;
  }

  // T 字報價用：這個履約價的 Put 到期前一定歸零嗎（只對清單上那個到期合約）
  function zeroPut(c, k) {
    const w = D?.put_floor?.watch;
    return !!(w && c?.expiry_date === w.expiry && k < w.floor);
  }

  const watchTxt = w => {
    if (!w) return '<p class="muted">今天沒有抓到選擇權行情。</p>';
    const head = `${dd(w.date)} 加權收 <b>${n(w.taiex, 0)}</b>。下一個到期：<b>${dd(w.expiry)}（週${WD(w.expiry)}）${esc(w.code)}</b>，中間最多還有 ${w.days} 個交易日。`;
    if (!w.count) return `<p>${head}</p><p>到期前指數最低只可能到約 <b>${n(w.floor)}</b>，目前沒有比這更低、還在交易的 Put，所以<b>今天沒有送分題</b>。</p>
<p class="muted">到期前一天收盤後清單才會最長：如果那天收在 ${n(w.taiex, 0)} 附近，履約價 <b>${n(w.floor1)}</b> 以下的 Put 到期就一定歸零。</p>`;
    const rows = w.rows.map(r => `<tr><td><b>${n(r.k)}</b></td><td>${n(r.bid, 1)} / ${n(r.ask, 1)}</td><td>${n(r.last, 1)}</td><td>${n(r.hi, 1)}</td><td>${n(r.vol)}</td><td>${n(r.oi)}</td></tr>`).join('');
    return `<p>${head}</p><p>到期前指數不可能跌破約 <b>${n(w.floor)}</b>（每天最多跌 10%，再多留 0.5%），所以下面 ${w.count} 個履約價的 Put 到期<b>一定歸零</b>：</p>
<div class="scroll"><table class="mini"><tr><th>履約價</th><th>收盤買價 / 賣價</th><th>收盤</th><th>今天最高</th><th>成交量</th><th>未平倉</th></tr>${rows}</table></div>
<p class="muted">怎麼用：收盤時這些 Put 通常只剩 0.1～0.5 點，直接賣幾乎賺不到。機會在有人恐慌或亂掛單時用高價買走，所以是事先在高一點的價位（例如 5～10 點）掛賣單等成交，持有到結算歸零。</p>`;
  };

  const putHist = p => {
    const h = (p.history || []).slice().reverse().slice(0, 15);
    if (!h.length) return '<p class="muted">還沒有紀錄。</p>';
    return `<div class="scroll"><table class="mini"><tr><th>到期</th><th>時段</th><th>跌停價以下</th><th>成交最高</th><th>收盤最高買價</th></tr>${h.map(x =>
      `<tr><td>${dd(x.exp)}</td><td>${x.sess === '夜盤' ? '前一晚夜盤' : '到期日日盤'}</td><td>${n(x.floor)} 以下 ${x.n} 檔</td><td class="${x.hi >= 5 ? 'r' : ''}"><b>${n(x.hi, 1)}</b> 點（${n(x.hi_k)}）</td><td>${n(x.bid, 1)}</td></tr>`).join('')}</table></div>`;
  };

  const sessTxt = r => r.sess === '夜盤' ? `${dd(r.d)} 前一晚夜盤` : `${dd(r.d)} 日盤`;
  const spCell = (c, m) => {
    if (c == null) return '–';
    const th = D.fut_spread.thresholds, hc = Math.abs(c) >= th.close, hm = m != null && Math.abs(m) >= th.mid;
    return `<span class="${hc ? 'r' : ''}">${s(c)}</span> <i class="${hm ? 'r' : 'muted'}">（中間價 ${s(m, 1)}）</i>`;
  };
  const spRows = xs => xs.map(r => `<tr><td>${sessTxt(r)}</td><td>${esc(r.m)}</td><td>${n(r.tx)}</td><td>${spCell(r.mtx_c, r.mtx_m)}</td><td>${spCell(r.tmf_c, r.tmf_m)}</td></tr>`).join('');
  const spTable = xs => `<div class="scroll"><table class="mini"><tr><th>時段</th><th>月份</th><th>大台收盤</th><th>小台 − 大台</th><th>微台 − 大台</th></tr>${spRows(xs)}</table></div>`;

  function ovCard() {
    if (!D) { load(); return '' }
    if (D.error) return '';
    const w = D.put_floor?.watch, f = D.fut_spread;
    const putOn = w && w.count > 0, futOn = (f?.latest || []).some(r => r.flag);
    if (!putOn && !futOn) return '';
    const items = [];
    if (putOn) items.push(`<div class="sig"><div><b>跌停價以下的 Put：${w.count} 檔到期一定歸零</b><span class="bd up">送分題</span></div>
<p>${dd(w.expiry)} 到期的 ${n(w.rows[0].k)} 以下賣權，指數再怎麼跌都碰不到。可以先掛高價賣單，等有人恐慌買走。</p></div>`);
    if (futOn) items.push(`<div class="sig"><div><b>大小微台收盤價差偏大</b><span class="bd hl">價差</span></div>
<p>${(f.latest || []).filter(r => r.flag).map(r => `${sessTxt(r)}：微台 − 大台 ${s(r.tmf_c)} 點（收盤買賣中間價 ${s(r.tmf_m, 1)}）、小台 − 大台 ${s(r.mtx_c)} 點（${s(r.mtx_m, 1)}）`).join('；')}。收盤時已經不一定還在，盤中要看即時報價。</p></div>`);
    return `<section class="sec turn"><h2>送分題監控</h2><div class="sigs">${items.join('')}</div>
<p class="muted">${esc(D.data_date)} 盤後計算。<a href="#edge">看清單、歷史紀錄與怎麼操作 →</a></p></section>`;
  }

  function page(el) {
    if (!D) { el.innerHTML = '<p class="muted">載入中…</p>'; load(); return }
    if (D.error) { el.innerHTML = '<p class="muted">還沒有送分題資料（data/edges.json），等下一次盤後更新。</p>'; return }
    const p = D.put_floor || {}, st = p.stats || {}, f = D.fut_spread || {}, fs = f.stats || {};
    el.innerHTML = `<section class="hero"><h1>送分題監控</h1><p>不用猜漲跌、由交易規則保證的價差。每天盤後自動計算；不是買賣建議，下單前請自己確認規則與保證金。</p></section>
<section class="sec"><h2>① 跌停價以下的賣權（Put）</h2>
<p>台股一天最多跌 10%，台指選擇權到期時用「到期日 13:00～13:30 加權指數的平均」結算。所以到期前最後一個收盤一出來，履約價比「收盤 × 0.9」還低的 Put 到期<b>一定是 0</b>。</p>
${watchTxt(p.watch)}
<h3>以前有沒有人用高價買？</h3>
<p>${st.since ? st.since.replace(/-/g, '/') : ''} 以來 ${st.sessions || 0} 個「到期前一晚夜盤／到期日日盤」：跌停價以下的 Put 有人用 1 點以上成交 ${st.hi_ge_1 || 0} 次、5 點以上 ${st.hi_ge_5 || 0} 次、<b>10 點以上 ${st.hi_ge_10 || 0} 次</b>；但收盤時買價 1 點以上只有 ${st.bid_ge_1 || 0} 次。</p>
<p class="muted">意思是：高價成交只會在盤中一下子出現，而且量很少，要事先掛好賣單才吃得到；收盤再去賣，幾乎都只剩零點幾點。賣出 Put 要繳保證金，每口獲利扣掉手續費和期交稅後也不多。</p>
${putHist(p)}
<p class="muted">「成交最高」是那一盤跌停價以下所有 Put 裡，被成交過的最高價（括號是履約價）。</p></section>
<section class="sec"><h2>② 大台／小台／微台價差</h2>
<p>三種台指期追蹤同一個指數，正常收盤只差幾點。差很多時，可以買便宜的那個、賣貴的那個（口數換算成一樣大：1 口大台＝4 口小台＝20 口微台），等價差收斂獲利。</p>
<p>${fs.since ? fs.since.replace(/-/g, '/') : ''} 以來 ${n(fs.n)} 盤：微台 − 大台（收盤買賣中間價）一般差 ${n(fs.tmf_mid_p50, 1)} 點，90% 在 ${n(fs.tmf_mid_p90, 1)} 點以內，最偏的 1% 超過 ${n(fs.tmf_mid_p99, 1)} 點。中間價差 ≥ ${f.thresholds?.mid} 點或成交價差 ≥ ${f.thresholds?.close} 點標紅。</p>
<h3>最新一個交易日</h3>${(f.latest || []).length ? spTable(f.latest) : '<p class="muted">沒有資料。</p>'}
<h3>收盤價差偏大的紀錄（最近 15 筆）</h3>${(f.flagged || []).length ? spTable(f.flagged.slice().reverse().slice(0, 15)) : '<p class="muted">沒有。</p>'}
<p class="muted">限制：盤後資料只有收盤那一刻的價差。像 2026/7/3 盤中微台貴了 50～60 點，到收盤只剩 27 點（夜盤 36 點）。要抓盤中的瞬間價差，得等接上券商即時報價。同月份才比，成交量太小的那一盤不比。</p></section>`;
  }

  P.edge = { render: page };
  X['page-edge'] = ['送分題監控怎麼看', '<ul><li>這頁放「交易規則保證」的價差，不是預測漲跌。</li><li>①：清單上的 Put 到期一定歸零，賣掉它等於收權利金。但收盤價通常只剩零點幾點，要事先掛高價賣單等人來買。</li><li>②：大台、小台、微台價差變大時，一買一賣可以鎖住價差。盤後只看得到收盤價差，盤中要接即時報價。</li><li>賣選擇權、做價差都要保證金，也有手續費、稅和成交不到的風險。</li></ul>'];
  load();
  return { ovCard, page, load, zeroPut };
})();
