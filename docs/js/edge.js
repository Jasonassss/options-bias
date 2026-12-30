/* 送分題監控：讀 data/edges.json（每天盤後由 build_edges.py 算好）
   1. 跌停價以下、到期一定歸零的賣權（觀察清單＋歷史成交最高價）
   2. 大台／小台／微台收盤價差 */
const Edge = (() => {
  let D = null, loading = null;
  const dd = d => d ? d.slice(5).replace('-', '/') : '';
  const SEEN = 'edgeSeen.v1';
  // 提醒門檻（可在送分題監控頁自己改，存在這台裝置）：Put 權利金幾點以上、微台／小台 − 大台差幾點以上
  const TH = () => {
    const x = +S.cfg.edgeX, sp = +S.cfg.edgeSp;
    const mid = sp > 0 ? sp : D?.fut_spread?.thresholds?.mid || 20;
    return { x: x > 0 ? x : 5, mid, close: mid + 10 };   // 最後成交價不同時成交，門檻多 10 點
  };
  const spFlag = r => { const t = TH(); return ['mtx', 'tmf'].some(k => Math.abs(r[k + '_m'] ?? 0) >= t.mid || Math.abs(r[k + '_c'] ?? 0) >= t.close) };
  const best = o => Math.max(o?.bid ?? 0, o?.last ?? 0);   // 買價或成交價（盤後的「成交」欄是結算價，不算）

  // T 字報價裡：到期一定歸零、但買價或成交價還在門檻以上的 Put
  function hotPuts() {
    const c = S.chain;
    if (!c?.rows || !zeroPut(c, -Infinity)) return [];
    const x = TH().x;
    return c.rows.filter(r => zeroPut(c, r.k) && best(r.p) >= x).map(r => ({ k: r.k, v: best(r.p), bid: r.p.bid, last: r.p.last }));
  }

  // 新的送分題：頁面提示＋（有開權限的話）系統通知，同一個不重複提醒
  function notifyNew() {
    if (!D || D.error) return;
    let old; try { old = new Set(JSON.parse(localStorage.getItem(SEEN) || '[]')) } catch (e) { old = new Set() }
    const w = effWatch(), t = TH(), fresh = [];
    for (const h of hotPuts()) { const key = `p@${w.expiry}@${h.k}@${t.x}`; if (!old.has(key)) fresh.push([key, `${n(h.k)} Put 到期必歸零，報價還有 ${n(h.v, 1)} 點`]) }
    for (const r of (D.fut_spread?.latest || []).filter(spFlag)) { const key = `s@${r.d}@${r.sess}@${t.mid}`; if (!old.has(key)) fresh.push([key, `${sessTxt(r)} 微台 − 大台 ${s(r.tmf_c)}、小台 − 大台 ${s(r.mtx_c)} 點`]) }
    if (!fresh.length) return;
    const msg = fresh.map(f => f[1]).join('；');
    const el = document.getElementById('toast');
    if (el) { el.textContent = '送分題：' + msg; el.classList.add('on'); setTimeout(() => el.classList.remove('on'), 6000) }
    if ('Notification' in window && Notification.permission === 'granted') {
      try { new Notification('送分題監控', { body: msg, icon: 'icon-192.png', tag: 'edge-' + fresh[0][0] }) } catch (e) {}
    }
    save(SEEN, JSON.stringify([...old, ...fresh.map(f => f[0])].slice(-300)));
  }
  const WD = d => '日一二三四五六'[new Date(d + 'T12:00:00+08:00').getDay()];

  async function load() {
    if (D) return D;
    loading ||= getJSON('data/edges.json?t=' + Math.floor(Date.now() / 600000), 8000)
      .then(j => (D = j)).catch(() => (D = { error: true }));
    await loading;
    notifyNew();
    if (typeof renderAll === 'function' && ['overview', 'edge', 'tquote'].includes(S.route)) renderAll(true);
    return D;
  }

  // T 字報價用：這個履約價的 Put 到期前一定歸零嗎（只對清單上那個到期合約）
  const todayTW = () => new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
  // 到期日當天重算：盤後檔是前一交易日算的（days含休市舊值），到期日只剩1個交易日，
  // floor改用floor1（前收×0.9×0.995）；三口徑標明：本站盤後floor含0.5%緩衝、
  // 後端即時跌停價=昨收×0.9無緩衝、floor1為到期前一日預估，三者不可直接比。
  function effWatch() {
    const w = D?.put_floor?.watch; if (!w) return w;
    const today = todayTW();
    if (today > w.expiry) return null; // 過期watch不顯示舊清單
    if (today === w.expiry && w.date < w.expiry) {
      // 只在w.date為到期日前一交易日時floor1才是保證底價：中間交易日數須為1
      let n = 0; const d = new Date(w.date + 'T12:00:00+08:00'), e = new Date(w.expiry + 'T12:00:00+08:00');
      while (d < e) { d.setDate(d.getDate() + 1); const iso = d.toISOString().slice(0, 10);
        if (d.getDay() > 0 && d.getDay() < 6 && !(typeof TW_HOLIDAYS !== 'undefined' && TW_HOLIDAYS.has(iso))) n++; }
      if (n === 1) return { ...w, days: 1, floor: w.floor1, expiryDay: true,
        count: (w.rows || []).filter(r => r.k < w.floor1).length,
        rows: (w.rows || []).filter(r => r.k < w.floor1) };
    }
    return w;
  }
  function zeroPut(c, k) {
    const w = effWatch();
    return !!(w && c?.expiry_date === w.expiry && k < w.floor);
  }

  const watchTxt = w => {
    if (!w) return '<p class="muted">今天沒有抓到選擇權行情。</p>';
    const head = `${dd(w.date)} 加權收 <b>${n(w.taiex, 0)}</b>。${w.expiryDay ? '今天到期' : '下一個到期'}：<b>${dd(w.expiry)}（週${WD(w.expiry)}）${esc(w.code)}</b>，最多還有 ${w.days} 個交易日（含到期日、已扣週末與國定假日，${dd(w.date)} 盤後計算${w.expiryDay ? '、到期日當天已重算為1天' : ''}、非即時倒數）。口徑：本站floor＝前收×0.9^天數×0.995（含0.5%緩衝）；後端即時跌停價＝昨收×0.9（無緩衝）；floor1＝到期前一日預估，三者數字不同屬正常、不可直接比。`;
    if (!w.count) return `<p>${head}</p><p>到期前指數最低只可能到約 <b>${n(w.floor)}</b>，目前沒有比這更低、還在交易的 Put，所以<b>該資料日沒有送分題</b>。</p>
<p class="muted">到期前一天收盤後清單才會最長：如果那天收在 ${n(w.taiex, 0)} 附近，履約價 <b>${n(w.floor1)}</b> 以下的 Put 到期就一定歸零。</p>`;
    const x = TH().x, hot = r => Math.max(r.bid ?? 0, r.last ?? 0, r.hi ?? 0) >= x;
    const rows = w.rows.map(r => `<tr><td><b>${n(r.k)}</b>${hot(r) ? ' <span class="bd up">≥ ' + n(x, 1) + '</span>' : ''}</td><td class="${(r.bid ?? 0) >= x ? 'r' : ''}">${n(r.bid, 1)} / ${n(r.ask, 1)}</td><td class="${(r.last ?? 0) >= x ? 'r' : ''}">${n(r.last, 1)}</td><td class="${(r.hi ?? 0) >= x ? 'r' : ''}">${n(r.hi, 1)}</td><td>${n(r.vol)}</td><td>${n(r.oi)}</td></tr>`).join('');
    return `<p>${head}</p><p>到期前指數不可能跌破約 <b>${n(w.floor)}</b>（每天最多跌 10%，再多留 0.5%），所以下面 ${w.count} 個履約價的 Put 到期<b>一定歸零</b>：</p>
<p class="muted">買價、收盤或資料日最高到 ${n(x, 1)} 點以上的標紅（門檻在下面「提醒門檻」改）。</p>
<div class="scroll"><table class="mini"><tr><th>履約價</th><th>收盤買價 / 賣價</th><th>收盤</th><th>資料日最高</th><th>成交量</th><th>未平倉</th></tr>${rows}</table></div>
<p class="muted">怎麼用：收盤時這些 Put 通常只剩 0.1～0.5 點，直接賣幾乎賺不到。機會在有人恐慌或亂掛單時用高價買走，所以是事先在高一點的價位（例如 5～10 點）掛賣單等成交，持有到結算歸零。</p>`;
  };

  const putHist = p => {
    const h = (p.history || []).slice().reverse().slice(0, 15);
    if (!h.length) return '<p class="muted">還沒有紀錄。</p>';
    return `<div class="scroll"><table class="mini"><tr><th>到期</th><th>時段</th><th>跌停價以下</th><th>成交最高</th><th>收盤最高買價</th></tr>${h.map(x =>
      `<tr><td>${dd(x.exp)}</td><td>${x.sess === '夜盤' ? '前一晚夜盤' : '到期日日盤'}</td><td>${n(x.floor)} 以下 ${x.n} 檔</td><td class="${x.hi >= TH().x ? 'r' : ''}"><b>${n(x.hi, 1)}</b> 點（${n(x.hi_k)}）</td><td>${n(x.bid, 1)}</td></tr>`).join('')}</table></div>`;
  };

  const sessTxt = r => r.sess === '夜盤' ? `${dd(r.d)} 前一晚夜盤` : `${dd(r.d)} 日盤`;
  const spCell = (c, m) => {
    if (c == null) return '–';
    const th = TH(), hc = Math.abs(c) >= th.close, hm = m != null && Math.abs(m) >= th.mid;
    return `<span class="${hc ? 'r' : ''}">${s(c)}</span> <i class="${hm ? 'r' : 'muted'}">（中間價 ${s(m, 1)}）</i>`;
  };
  const spRows = xs => xs.map(r => `<tr><td>${sessTxt(r)}</td><td>${esc(r.m)}</td><td>${n(r.tx)}</td><td>${spCell(r.mtx_c, r.mtx_m)}</td><td>${spCell(r.tmf_c, r.tmf_m)}</td></tr>`).join('');
  const spTable = xs => `<div class="scroll"><table class="mini"><tr><th>時段</th><th>月份</th><th>大台收盤</th><th>小台 − 大台</th><th>微台 − 大台</th></tr>${spRows(xs)}</table></div>`;

  function ovCard() {
    if (!D) { load(); return '' }
    if (D.error) return '';
    notifyNew();
    const w = effWatch(), f = D.fut_spread, t = TH(), hot = hotPuts(), flagged = (f?.latest || []).filter(spFlag);
    const putOn = w && w.count > 0, futOn = flagged.length > 0;
    if (!putOn && !futOn) return '';
    const items = [];
    if (hot.length) items.push(`<div class="sig"><div><b>必歸零的 Put 還有人出價：${hot.length} 檔 ≥ ${n(t.x, 1)} 點</b><span class="bd up">送分題</span></div>
<p>${hot.slice(0, 4).map(h => `${n(h.k)}（買價 ${n(h.bid, 1)}、成交 ${n(h.last, 1)}）`).join('、')}。${dd(w.expiry)} 到期前指數跌不到這些履約價，賣出持有到結算一定歸零。下單前請確認保證金。</p></div>`);
    else if (putOn) items.push(`<div class="sig"><div><b>跌停價以下的 Put：${w.count} 檔到期一定歸零</b><span class="bd up">送分題</span></div>
<p>${dd(w.expiry)} 到期的 ${n(w.rows[0].k)} 以下賣權，指數再怎麼跌都碰不到。可以先掛高價賣單，等有人恐慌買走。</p></div>`);
    if (futOn) items.push(`<div class="sig"><div><b>大小微台收盤價差 ≥ ${n(t.mid)} 點</b><span class="bd hl">價差</span></div>
<p>${flagged.map(r => `${sessTxt(r)}：微台 − 大台 ${s(r.tmf_c)} 點（收盤買賣中間價 ${s(r.tmf_m, 1)}）、小台 − 大台 ${s(r.mtx_c)} 點（${s(r.mtx_m, 1)}）`).join('；')}。收盤時已經不一定還在，盤中要看即時報價。</p></div>`);
    return `<section class="sec turn"><h2>送分題監控</h2><div class="sigs">${items.join('')}</div>
<p class="muted">${esc(D.data_date)} 盤後計算。<a href="#edge">看清單、歷史紀錄與怎麼操作 →</a></p></section>`;
  }

  function page(el) {
    if (!D) { el.innerHTML = '<p class="muted">載入中…</p>'; load(); return }
    if (D.error) { el.innerHTML = '<p class="muted">還沒有送分題資料（data/edges.json），等下一次盤後更新。</p>'; return }
    const p = D.put_floor || {}, st = p.stats || {}, f = D.fut_spread || {}, fs = f.stats || {}, t = TH();
    const rec = f.recent || [], cut = rec[0]?.d || '9999';
    const flaggedAll = [...(f.flagged || []).filter(r => r.d < cut), ...rec].filter(spFlag);
    const hot = hotPuts();
    const perm = !('Notification' in window) ? '這個瀏覽器不支援通知。iPhone 要先「加入主畫面」，從主畫面打開才能開通知。'
      : Notification.permission === 'granted' ? '通知已開啟：打開這個網頁時，有新的送分題會跳系統通知。'
      : Notification.permission === 'denied' ? '通知被封鎖了，要到瀏覽器設定裡把這個網站的通知打開。' : '開啟後，打開這個網頁時有新的送分題會跳系統通知。';
    el.innerHTML = `<section class="hero"><h1>送分題監控</h1><p>不用猜漲跌、由交易規則保證的價差。每天盤後自動計算；不是買賣建議，下單前請自己確認規則與保證金。</p></section>
<section class="sec"><h2>① 跌停價以下的賣權（Put）</h2>
<p>台股一天最多跌 10%，台指選擇權到期時用「到期日 13:00～13:30 加權指數的平均」結算。所以到期前最後一個收盤一出來，履約價比「收盤 × 0.9」還低的 Put 到期<b>一定是 0</b>。</p>
${watchTxt(effWatch())}
${hot.length ? `<p class="r"><b>T 字報價現在有 ${hot.length} 檔必歸零的 Put 報價 ≥ ${n(t.x, 1)} 點：</b>${hot.map(h => `${n(h.k)}（買價 ${n(h.bid, 1)}、成交 ${n(h.last, 1)}）`).join('、')}</p>` : ''}
<h3>以前有沒有人用高價買？</h3>
<p>${st.since ? st.since.replace(/-/g, '/') : ''} 以來 ${st.sessions || 0} 個「到期前一晚夜盤／到期日日盤」：跌停價以下的 Put 有人用 1 點以上成交 ${st.hi_ge_1 || 0} 次、5 點以上 ${st.hi_ge_5 || 0} 次、<b>10 點以上 ${st.hi_ge_10 || 0} 次</b>；但收盤時買價 1 點以上只有 ${st.bid_ge_1 || 0} 次。</p>
<p class="muted">意思是：高價成交只會在盤中一下子出現，而且量很少，要事先掛好賣單才吃得到；收盤再去賣，幾乎都只剩零點幾點。賣出 Put 要繳保證金，每口獲利扣掉手續費和期交稅後也不多。</p>
${putHist(p)}
<p class="muted">「成交最高」是那一盤跌停價以下所有 Put 裡，被成交過的最高價（括號是履約價）。</p></section>
<section class="sec"><h2>② 大台／小台／微台價差</h2>
<p>三種台指期追蹤同一個指數，正常收盤只差幾點。差很多時，可以買便宜的那個、賣貴的那個（口數換算成一樣大：1 口大台＝4 口小台＝20 口微台），等價差收斂獲利。</p>
<p>${fs.since ? fs.since.replace(/-/g, '/') : ''} 以來 ${n(fs.n)} 盤：微台 − 大台（收盤買賣中間價）一般差 ${n(fs.tmf_mid_p50, 1)} 點，90% 在 ${n(fs.tmf_mid_p90, 1)} 點以內，最偏的 1% 超過 ${n(fs.tmf_mid_p99, 1)} 點。中間價差 ≥ <b>${n(t.mid)}</b> 點或成交價差 ≥ ${n(t.close)} 點標紅並提醒。</p>
<h3>最新一個交易日</h3>${(f.latest || []).length ? spTable(f.latest) : '<p class="muted">沒有資料。</p>'}
<h3>收盤價差達門檻的紀錄（最近 15 筆）</h3>${flaggedAll.length ? spTable(flaggedAll.slice().reverse().slice(0, 15)) : '<p class="muted">沒有。</p>'}
<p class="muted">限制：盤後資料只有收盤那一刻的價差。像 2026/7/3 盤中微台貴了 50～60 點，到收盤只剩 27 點（夜盤 36 點）。要抓盤中的瞬間價差，得等接上券商即時報價。同月份才比，成交量太小的那一盤不比。</p></section>
<section class="sec"><h2>提醒門檻</h2><div class="form g3" id="edgeTh">
<label>Put 權利金幾點以上提醒<input id="edgeX" type="number" inputmode="decimal" min="0.1" step="0.1" value="${t.x}"></label>
<label>微台／小台 − 大台差幾點以上提醒<input id="edgeSp" type="number" inputmode="numeric" min="1" step="1" value="${t.mid}"></label></div>
<p class="muted">Put：跌停價以下、到期一定歸零的 Put，買價或成交價到這個點數就提醒（盤後清單、T 字報價、總覽都會標出來）。價差：收盤買賣中間價差到這個點數、或最後成交價差多 10 點以上就提醒。設定只存在這台裝置。</p>
<p>${perm}</p>${'Notification' in window && Notification.permission === 'default' ? '<button class="pill" id="edgeNotify">開啟通知</button>' : ''}
<p class="muted">網頁本身沒辦法在你沒打開時主動推播；接上券商即時報價後，開著網頁就會隨報價檢查。</p></section>`;
    el.querySelector('#edgeTh').onchange = e => {
      const v = +e.target.value;
      if (e.target.id === 'edgeX') S.cfg.edgeX = v > 0 ? v : 5;
      if (e.target.id === 'edgeSp') S.cfg.edgeSp = v > 0 ? Math.round(v) : 20;
      save('txo.cfg', JSON.stringify(S.cfg)); page(el);
    };
    const b = el.querySelector('#edgeNotify');
    if (b) b.onclick = async () => { await Notification.requestPermission(); page(el) };
  }

  P.edge = { render: page };
  X['page-edge'] = ['送分題監控怎麼看', '<ul><li>這頁放「交易規則保證」的價差，不是預測漲跌。</li><li>①：清單上的 Put 到期一定歸零，賣掉它等於收權利金。但收盤價通常只剩零點幾點，要事先掛高價賣單等人來買。</li><li>②：大台、小台、微台價差變大時，一買一賣可以鎖住價差。盤後只看得到收盤價差，盤中要接即時報價。</li><li>賣選擇權、做價差都要保證金，也有手續費、稅和成交不到的風險。</li></ul>'];
  load();
  return { ovCard, page, load, zeroPut, hotPuts, th: TH, best };
})();
