/* ⑥ 個股：族群熱力圖、今日漲什麼族群、個股排行、強勢股（盤後資料 data/stocks.json） */
const Stocks = (() => {
  let D = null, loading = false, selSector = null, rankKind = 'gainers', liveAt = null, polling = false, liveWatch = new Set(), relayWatchAt = null, txDaily = null, txLoading = false, loadedAt = 0, liveErr = false, nextPollAt = 0, watchDaily = null;
  const RANKN = { gainers: '漲幅榜', losers: '跌幅榜', value: '成交金額榜', volume: '成交量榜' };
  // 假歷史去重：相鄰兩天重疊代碼的收盤/漲跌/量/金額全部一模一樣＝同一份資料被標了兩個日期
  // （2026-12-18 與 12-21 四檔相同），只保留第一天，量比/三重底/E型不把假日當真樣本。
  function cleanWatchHist(hist) {
    const out = {}; let prev = null;
    for (const d of Object.keys(hist || {}).sort()) {
      const cur = hist[d] || {}, overlap = Object.keys(cur).filter(c => prev && prev[c]);
      const dup = overlap.length > 0 && overlap.every(c => JSON.stringify(prev[c]) === JSON.stringify(cur[c]));
      if (!dup) { out[d] = cur; prev = cur; }
    }
    return out;
  }
  const liveFresh = () => !!(D?.live && !liveErr && liveAt && Date.now() - new Date(liveAt).getTime() < 90000);
  const tpToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei' }).format(new Date());
  const tpMins = () => { const d = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Taipei' })); return d.getHours() * 60 + d.getMinutes(); };
  const inferDate = ts => { if (!ts) return null; const d = new Date(new Date(ts).toLocaleString('en-US', { timeZone: 'Asia/Taipei' }));
    return (d.getDay() >= 1 && d.getDay() <= 5 && d.getHours() * 60 + d.getMinutes() >= 540)
      ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei' }).format(new Date(ts)) : null; };
  // 自選列有效日期：row[8]=報價日；舊列無日期用 liveAt/relayAt 推（平日09:00後才算今日）
  const rowDate = r => r?.[8] || (liveWatch.has(r?.[0]) ? (inferDate(liveAt) || inferDate(relayWatchAt) || D.date) : (D.watch_date || D.date));
  const mergeWatchRow = (merged, r) => { const old = merged.get(r[0]);
    if (old && old[8] === r[8] && (old[7] || 0) > (r[7] || 0)) r = [...r.slice(0, 6), old[6], old[7], r[8]];
    merged.set(r[0], r); liveWatch.add(r[0]); };
  async function load(force) {
    if (loading) return;
    if (D && !force) {
      if (Date.now() - loadedAt > 600000 && !document.hidden) load(true); // 長開頁面每10分鐘重抓盤後檔
      return;
    }
    loading = true;
    const prevLive = D?.live ? D : null;
    try {
      const fresh = await getJSON('data/stocks.json?t=' + Math.floor(Date.now() / 60000), 8000);
      fresh.watch_hist = cleanWatchHist(fresh.watch_hist);
      D = prevLive ? { ...fresh, sectors: prevLive.sectors, breadth: prevLive.breadth, rank: prevLive.rank,
          strong: prevLive.strong, watch: prevLive.watch, live: true, sample_n: prevLive.sample_n } : fresh;
      loadedAt = Date.now();
    }
    catch (e) { if (!D) D = { err: true }; loadedAt = Date.now() - 540000; }
    loading = false;
    if (!watchDaily) { // 自選量比/E型用官方日K前20日均量（watch_hist 才累積3天，不夠算）
      getJSON('data/multik.json?t=' + Math.floor(Date.now() / 60000), 8000)
        .then(m => { watchDaily = { '2330': m.items?.s2330?.bars || [], '2412': m.items?.s2412?.bars || [] };
          if (S.route === 'stocks') renderAll(true); }).catch(() => {}); }
    if (!txDaily && !txLoading) { txLoading = true; // 中華電E型量價判讀用：台指期日K當大盤代理算3日漲跌
      getJSON('data/kline_d.json?t=' + Math.floor(Date.now() / 60000), 8000)
        .then(d => { txDaily = d; if (S.route === 'stocks') renderAll(true); })
        .catch(() => { txLoading = false; }); }
    if (S.route === 'stocks') renderAll(true);
    pollLive();
  }
  // 熱力圖即時：後端 /api/heatmap（證交所MIS樣本）每20秒更新；抓不到/資料過舊標即時中斷，不冒充即時。
  // 同源後端（apiBase='' 但已證實 /api 可用）也要能即時，舊版只認有設定網址。
  async function pollLive() {
    // 中繼模式：後端直連被擋時用 relay watch 補自選今日價（15分鐘內才用，
    // 停更就不用、顯示盤後並標日期，不拿舊中繼價冒充今日）
    const relay = window.__relay;
    if (relay?.watch?.length && D && !D.err && Date.now() - Date.parse(relay.at) <= 15 * 60 * 1000
        && relayWatchAt !== relay.at) {
      relayWatchAt = relay.at;
      const merged = new Map((D.watch || []).map(r => [r[0], r]));
      liveWatch = new Set();
      relay.watch.forEach(r => mergeWatchRow(merged, r[8] ? r : [...r, inferDate(relay.at)]));
      D = { ...D, watch: [...merged.values()] };
      if (S.route === 'stocks') renderAll(true);
    }
    if (polling || Date.now() < nextPollAt || !(apiBase() || S.beOk)) return;
    polling = true; nextPollAt = Date.now() + 20000;
    try {
      const h = await getJSON(apiBase() + '/api/heatmap', 20000);
      if (h?.watch?.length && D && !D.err && !(h.live && h.sectors?.length)) {
        // 族群樣本失敗但自選備援有今日價：只更新自選，不假裝熱力圖即時
        const merged = new Map((D.watch || []).map(r => [r[0], r]));
        liveWatch = new Set();
        h.watch.forEach(r => mergeWatchRow(merged, r));
        D = { ...D, watch: [...merged.values()] };
        liveAt = h.updated || new Date().toISOString(); liveErr = false;
        if (S.route === 'stocks' && !(window.__userInteracting && window.__userInteracting())) renderAll(true);
      } else if (h?.live && h.sectors?.length && D && !D.err) {
        const merged = new Map((D.watch || []).map(r => [r[0], r]));
        liveWatch = new Set();
        (h.watch || []).forEach(r => mergeWatchRow(merged, r));
        D = { ...D, sectors: h.sectors, breadth: h.breadth, rank: h.rank,
              strong: h.strong, watch: [...merged.values()],
              live: true, sample_n: h.sample_n };
        liveAt = h.updated;
        liveErr = false;
        if (S.route === 'stocks' && !(window.__userInteracting && window.__userInteracting())) renderAll(true);
      } else if (D?.live) { liveErr = true; if (S.route === 'stocks') renderAll(true); }
    } catch (e) { // 斷線：保留最後快照但標即時中斷，不繼續標即時更新中
      if (D?.live && !liveErr) { liveErr = true; if (S.route === 'stocks') renderAll(true); }
    }
    polling = false;
    setTimeout(pollLive, 20000);
  }
  const yi = v => v == null ? '–' : (v / 1e8).toLocaleString('en-US', { maximumFractionDigits: 1 }) + ' 億';
  const lots = v => v == null ? '–' : n(Math.round(v / 1000)) + ' 張';
  // 熱力圖顏色：紅漲綠跌，±4% 封頂，越深越極端（漸層增加層次）
  const heat = pct => {
    const t = Math.min(1, Math.abs(pct) / 4);
    if (!pct) return 'linear-gradient(135deg,#4a3f42,#332a2d)';
    const [r, g, b] = pct > 0 ? [214, 40, 57] : [16, 138, 72];
    const a1 = 0.32 + t * 0.68, a2 = 0.18 + t * 0.62;
    return `linear-gradient(135deg,rgba(${r},${g},${b},${a1}),rgba(${r},${g},${b},${a2}))`;
  };
  // 面積權重：成交金額開平方根＋保底，讓小族群方塊大到能放字（大小順序不變，非線性比例，圖例有註明）
  const heatWeight = secs => {
    const sq = secs.map(s2 => Math.sqrt(Math.max(s2.val, 0)));
    const floor = sq.reduce((a, v) => a + v, 0) * 0.016;
    return secs.map((s2, i) => ({ v: sq[i] + floor, s: s2 }));
  };
  // squarified treemap：items=[{v,...}]，回傳 [{x,y,w,h,item}]（百分比座標）
  function treemap(items, W = 100, H = 100) {
    const total = items.reduce((a, i) => a + i.v, 0) || 1;
    const nodes = items.map(i => ({ item: i, area: i.v / total * W * H })).sort((a, b) => b.area - a.area);
    const out = [];
    let x = 0, y = 0, w = W, h = H, row = [];
    const worst = (row, side) => {
      const s = row.reduce((a, n) => a + n.area, 0);
      return Math.max(...row.map(n => Math.max(side * side * n.area / (s * s), s * s / (side * side * n.area))));
    };
    const layout = () => {
      const s = row.reduce((a, n) => a + n.area, 0);
      if (w >= h) {
        const rw = s / h; let cy = y;
        for (const n of row) { const nh = n.area / rw; out.push({ x, y: cy, w: rw, h: nh, item: n.item }); cy += nh }
        x += rw; w -= rw;
      } else {
        const rh = s / w; let cx = x;
        for (const n of row) { const nw = n.area / rh; out.push({ x: cx, y, w: nw, h: rh, item: n.item }); cx += nw }
        y += rh; h -= rh;
      }
      row = [];
    };
    for (const n of nodes) {
      const side = Math.min(w, h);
      if (row.length && worst([...row, n], side) > worst(row, side)) layout();
      row.push(n);
    }
    if (row.length) layout();
    return out;
  }
  const stockRow = (r, i) => `<tr>
    <td class="tl"><span class="muted">${i + 1}</span> <b>${esc(r[1])}</b> <span class="muted">${esc(r[0])}・${esc(r[2])}・${esc(r[3])}</span></td>
    <td><b>${n(r[4], r[4] < 100 ? 2 : r[4] < 500 ? 1 : 0)}</b></td>
    <td class="${cls(r[5])}"><b>${s(r[5], 2)}%</b></td>
    <td>${yi(r[6])}</td><td>${lots(r[7])}</td></tr>`;
  const stockTable = rows => `<div class="scroll"><table class="dt stk"><thead><tr>
    <th class="tl">個股</th><th>收盤</th><th>漲跌幅</th><th>成交金額</th><th>成交量</th></tr></thead>
    <tbody>${rows.map(stockRow).join('') || '<tr><td class="tl" colspan="5">沒有符合的個股</td></tr>'}</tbody></table></div>`;

  // V杯杯三重底四大天王（來源 Threads @ven50353 2026-12-20「比W底更棒的三重底」；
  // 作者未標股票，四大天王為本站核對候選：台積電/鴻海/聯發科/台達電，頸線與低點為2026-12-18核對值）
  const TRIPLE = [
    { code: '2317', name: '鴻海', neck: 235, low: 201, lowNote: '201–204' },
    { code: '2330', name: '台積電', neck: 2350, low: 1960, lowNote: '1,960' },
    { code: '2454', name: '聯發科', neck: 4300, low: 3115, lowNote: '3,115–3,165' },
    { code: '2308', name: '台達電', neck: 1305, low: 864, lowNote: '864–870' },
  ];
  function tripleState(cfg, series) {
    // series: [{d,c,pct,vol}] 依日期升冪；只用收盤判定（盤中突破不算）
    if (!series.length) return { st: '資料累積中', col: '#6c9cff', note: '尚無盤後歷史，等每日資料更新。' };
    const last = series[series.length - 1];
    const distNeck = (cfg.neck / last.c - 1) * 100, distLow = (last.c / cfg.low - 1) * 100;
    let breakout = null, invalidDay = null;
    series.forEach((x, i) => {
      if (x.c < cfg.low) invalidDay = x.d;
      if (!breakout && x.c > cfg.neck) {
        const prev = series.slice(Math.max(0, i - 20), i).map(y => y.vol).filter(v => v > 0);
        const avg = prev.length >= 3 ? prev.reduce((a, v) => a + v, 0) / prev.length : null;
        breakout = { d: x.d, i, volRatio: avg ? x.vol / avg : null };
      }
    });
    const target = cfg.neck + (cfg.neck - cfg.low);
    let st, col, note;
    if (last.c < cfg.low) {
      st = '✗ 已失效'; col = '#ff4d4f';
      note = `收盤跌破三重底低點 ${n(cfg.low)}，型態作廢，不再當底部觀察（除非重新築底）。`;
    } else if (!breakout) {
      st = '形成中・未確認'; col = '#f5c518';
      note = `還沒站上頸線 ${n(cfg.neck)}，三重底未成立；距頸線還差 <b class="r">${distNeck.toFixed(1)}%</b>，距失效低點緩衝 <b class="num">${distLow.toFixed(1)}%</b>。形成中先買回測偏弱（見⑦），等收盤帶量突破再說。`;
    } else {
      const after = series.slice(breakout.i + 1);
      const minAfter = after.length ? Math.min(...after.map(x => x.c)) : null;
      const volTxt = breakout.volRatio == null ? '突破日量比資料不足（歷史累積中）'
        : `突破日量比 <b class="num">${breakout.volRatio.toFixed(2)}倍</b>${breakout.volRatio >= 1.5 ? '（帶量✓）' : breakout.volRatio >= 1.2 ? '（量略增）' : '（未帶量，假突破風險高）'}`;
      if (last.c < cfg.neck * 0.99) {
        st = '⚠ 假突破'; col = '#ff8a3d';
        note = `${breakout.d} 曾收上頸線、現已跌回頸線下1%以上，突破失敗；${volTxt}。重新站回頸線前不算確認。`;
      } else if (after.length >= 2 && minAfter != null && minAfter <= cfg.neck * 1.03 && last.c > cfg.neck) {
        st = '✓ 突破＋回測守住'; col = '#35d07f';
        note = `${breakout.d} 收盤突破頸線，之後回測頸線附近（最低收 ${n(minAfter)}）未跌破、現仍在頸線上，三重底確認；${volTxt}。等幅目標約 <b class="num">${n(target)}</b>（頸線＋頸線到低點距離，只是測量、不是保證）。`;
      } else {
        st = '突破待回測'; col = '#2dd4bf';
        note = `${breakout.d} 收盤站上頸線 ${n(cfg.neck)}，但還沒完成回測確認；${volTxt}。回測頸線不破才升級確認，跌回頸線下1%算假突破。等幅目標約 <b class="num">${n(target)}</b>。`;
      }
    }
    return { st, col, note, last, distNeck, distLow, target, breakout, invalidDay };
  }
  // 自選清單（2026-12-22使用者要求）：固定台積電2330+中華電信2412，第一屏附近。
  // 即時價走後端 /api/heatmap watch（每20秒，backend強制併入自選代碼，掉出族群top20也不消失）；
  // 後端未連上/該檔無即時價時顯示盤後價並標資料日。名稱寫死（證交所簡稱「中華電」顯示為中華電信）。
  const SELF_WATCH = [{ code: '2330', name: '台積電' }, { code: '2412', name: '中華電信' }];
  // 中華電量價E型觀察（2026-12-22研究結論，待驗證？）：單日量價不同向回測無預測力，
  // 只有E型「大盤跌段中2412連3日量比≥1.5＋3日價不跌＋大盤3日跌」值得保留觀察
  // （n=5、20日+6.35%勝80%，樣本小、事後挑選；這次觀察真有發生但只領先第一隻腳）。
  // 量比=當日量/前20日均量，資料用watch_hist+盤後量；需23日歷史，算不出標資料累積中。
  // 大盤用台指期日K（kline_d.json）3日漲跌代理。觸發只當恐慌可能近尾聲、留意止跌確認，
  // 非買訊、不進燈號。每日狀態存txo.chtlog供08:35結算觸發後5/20日。
  function chtEState(r, isLive, effDate) { effDate = effDate || D.date;
    const hist = D.watch_hist || {};
    let series = (watchDaily?.['2412'] || []).filter(b => b.d < effDate)
      .map(b => ({ d: b.d, c: b.c, vol: b.v }));
    if (series.length < 23) series = Object.keys(hist).sort().filter(d => hist[d]['2412'])
      .map(d => ({ d, c: hist[d]['2412'][0], vol: hist[d]['2412'][2] }));
    if (!series.length || series[series.length - 1].d < effDate) series.push({ d: effDate, c: r[4], vol: r[7] });
    else series[series.length - 1] = { d: effDate, c: r[4], vol: r[7] }; // 今日用最新價量覆寫
    const N = series.length;
    let tx3 = null;
    if (txDaily?.d?.length) { let i = txDaily.d.length - 1;
      while (i > 0 && txDaily.d[i] > effDate) i--;
      if (i >= 3) tx3 = (txDaily.c[i] / txDaily.c[i - 3] - 1) * 100; }
    const price3 = N >= 4 ? (series[N - 1].c / series[N - 4].c - 1) * 100 : null;
    let ratios = null;
    if (N >= 23) ratios = [N - 3, N - 2, N - 1].map(idx => {
      const prior = series.slice(idx - 20, idx).map(x => x.vol).filter(v => v > 0);
      return prior.length >= 20 ? series[idx].vol / (prior.reduce((a, v) => a + v, 0) / 20) : null;
    });
    const ready = ratios && ratios.every(v => v != null) && price3 != null && tx3 != null;
    let state, met = null;
    if (!ready) state = 'accumulating';
    else { met = (ratios.every(v => v >= 1.5) ? 1 : 0) + (price3 >= 0 ? 1 : 0) + (tx3 < 0 ? 1 : 0);
      state = met === 3 ? 'triggered' : met === 2 ? 'near' : 'none'; }
    try { const log = JSON.parse(localStorage.getItem('txo.chtlog') || '[]').filter(x => x.date !== effDate);
      log.push({ date: effDate, close: r[4], vol: r[7], ratios: ratios?.map(v => v != null ? +v.toFixed(2) : null),
        price3: price3 != null ? +price3.toFixed(2) : null, tx3: tx3 != null ? +tx3.toFixed(2) : null, met, state, histDays: N });
      localStorage.setItem('txo.chtlog', JSON.stringify(log.slice(-240))); } catch (e) {}
    const chk = (label, cond, val) => `${cond ? '✓' : '✗'}${label}${val ? '（' + val + '）' : ''}`;
    if (!ready) return `<p><b>量價狀態（E型觀察・待驗證？）：資料累積中</b>（中華電歷史量已累積 ${N} 日，需 23 日才能算連3日量比≥1.5；大盤3日${tx3 != null ? ' ' + s(tx3, 2) + '%（台指期代理）' : '資料載入中'}，中華電3日價${price3 != null ? ' ' + s(price3, 2) + '%' : '累積中'}）。單日量價不同向回測無預測力，不要單看一天；E型湊齊才留意，非買訊、不進燈號。</p>`;
    const head = state === 'triggered' ? '<b style="color:#ffd740">⚠ E型觸發</b>'
      : state === 'near' ? '<b>接近E型（還差1項）</b>' : '<b>未觸發E型</b>';
    const verdict = state === 'triggered'
      ? '白話：大盤跌、中華電卻連3日放量且價格不跌，恐慌可能近尾聲，留意止跌確認（台指站回關鍵價/量價轉強）；樣本只有n=5、事後挑選，非買訊、不進燈號、不要單靠它抄底。'
      : state === 'near' ? '白話：條件快湊齊了，先留意不要急著下結論；三項全到才算E型觸發，非買訊、不進燈號。'
      : '白話：條件沒湊齊，單日量價不同向回測無預測力（這次觀察也只領先第一隻腳），不要單看中華電一天量價猜大盤見底。';
    return `<p><b>量價狀態（E型觀察・待驗證？）：</b>${head}${isLive ? '（盤中暫算、收盤才定版）' : ''}<br>`
      + `${chk('連3日量比≥1.5', ratios.every(v => v >= 1.5), ratios.map(v => v.toFixed(2)).join('/'))}・`
      + `${chk('3日價不跌', price3 >= 0, s(price3, 2) + '%')}・`
      + `${chk('大盤3日跌', tx3 < 0, '台指期' + s(tx3, 2) + '%')}<br>${verdict}</p>`;
  }
  // 自選量價對行情判斷白話（2026-12-22 使用者要求）：依當日漲跌×量比×3日價即時組裝
  function watchJudge(cfg, r, volRatio, isLive, effDate) { effDate = effDate || D.date;
    const pctv = r[5];
    let hist = (watchDaily?.[cfg.code] || []).filter(b => b.d < effDate).map(b => b.c);
    if (hist.length < 3) hist = Object.keys(D.watch_hist || {}).sort().filter(d => d < effDate && D.watch_hist[d][cfg.code])
      .map(d => D.watch_hist[d][cfg.code][0]);
    const p3 = hist.length >= 3 ? (r[4] / hist[hist.length - 3] - 1) * 100 : null;
    let bias, why;
    if (volRatio == null) { bias = pctv > 0.5 ? '中性偏多' : pctv < -0.5 ? '中性偏空' : '中性';
      why = '量比歷史累積中，先只看價格方向，量價是否同向還不能判'; }
    else if (pctv > 0.5 && volRatio >= 1.2) { bias = '偏多'; why = '價漲量增，量價同向、買盤有跟上'; }
    else if (pctv > 0.5 && volRatio < 0.7) { bias = '中性偏多但追價意願弱'; why = '價漲量縮，漲得動但追的人少、防漲多拉回'; }
    else if (pctv < -0.5 && volRatio >= 1.2) { bias = '偏空'; why = '價跌量增，賣壓放大、量價同向轉弱'; }
    else if (pctv < -0.5 && volRatio < 0.7) { bias = '中性偏空但賣壓不重'; why = '價跌量縮，比較像漲多休息/沒人追殺，不急著看空'; }
    else if (volRatio >= 1.5) { bias = '中性・量先動'; why = '價格沒什麼動但量放大，有人在換手/布局，等價格表態再判方向'; }
    else { bias = '中性'; why = '價量都平淡，沒有方向訊號'; }
    const role = cfg.code === '2330'
      ? '台積電權重約四成，它偏多偏空幾乎等於大盤方向，它轉弱大盤很難獨強'
      : '中華電信是防禦股，大盤跌它逆勢放量不跌是恐慌尾聲觀察（見下方E型），大盤漲它量縮平盤是避險退潮';
    const flip = cfg.code === '2330'
      ? '轉強看帶量站穩當日高點上方、轉弱看放量跌破當日低點'
      : '轉強/轉弱主要看大盤：它自己量價只當情緒溫度計、不單獨下方向';
    return `<p><b>對行情判斷【${bias}】</b>（看當日到數日）：${why}；${effDate} ${s(pctv, 2)}%${volRatio != null ? '、量比 ' + volRatio.toFixed(2) + '倍' : ''}${p3 != null ? '、3日價 ' + s(p3, 2) + '%' : ''}${isLive ? '（盤中暫算、收盤才定版）' : ''}。${role}；${flip}。</p>`;
  }
  function selfWatchCard() {
    const watch = {};
    (D.watch || []).forEach(r => watch[r[0]] = r);
    if (!watch['2330'] || !watch['2412']) { // 舊stocks.json fallback：族群前段/金額榜找
      D.sectors.forEach(sec => sec.top.forEach(r => { if (SELF_WATCH.some(c => c.code === r[0])) watch[r[0]] ??= r }));
      (D.rank.value || []).forEach(r => { if (SELF_WATCH.some(c => c.code === r[0])) watch[r[0]] ??= r });
    }
    const rows = SELF_WATCH.map(cfg => {
      const r = watch[cfg.code];
      const effDate = r ? rowDate(r) : D.date, today = tpToday();
      const inSession = tpMins() >= 540 && tpMins() <= 810;
      const relayFresh = relayWatchAt && Date.now() - Date.parse(relayWatchAt) <= 15 * 60 * 1000;
      const isLive = liveWatch.has(cfg.code) && effDate === today && inSession
        && ((liveAt && Date.now() - new Date(liveAt).getTime() < 90000) || relayFresh);
      const src = isLive && relayFresh && !(liveAt && Date.now() - new Date(liveAt).getTime() < 90000)
          ? `中繼資料 ${relayWatchAt.slice(11, 19)}（今日價、延遲約數分鐘）`
        : isLive ? `即時 ${liveAt ? liveAt.slice(11, 19) : ''}（每20秒更新）`
        : effDate === today ? `今日收盤 ${esc(effDate)}（證交所）`
        : `盤後 ${esc(effDate)}（今日資料未更新，後端連上/盤後檔更新後自動切今日）`;
      if (!r) return `<div class="sig"><div><b>${cfg.name} ${cfg.code}</b><span class="bd">資料累積中</span></div>
<p>目前抓不到這檔價格（盤後清單與即時樣本都沒有），等每日盤後資料更新或後端連上後自動出現，不編造。</p></div>`;
      // 量比：今日量 vs watch_hist 前20日均量（不含今日）；歷史不足5日標累積中、不編造。
      // 只顯示價量數字方便盯量價是否同向，不加未驗證的量價訊號標示。
      let histVols = (watchDaily?.[cfg.code] || []).filter(b => b.d < effDate && b.v > 0)
        .map(b => b.v).slice(-20);
      if (histVols.length < 5) histVols = Object.keys(D.watch_hist || {}).sort().filter(d => d < effDate && D.watch_hist[d][cfg.code])
        .map(d => D.watch_hist[d][cfg.code][2]).filter(v => v > 0).slice(-20);
      const volRatio = histVols.length >= 5 && r[7] > 0
        ? r[7] / (histVols.reduce((a, v) => a + v, 0) / histVols.length) : null;
      const volTxt = volRatio != null ? `量比 <b class="num">${volRatio.toFixed(2)}倍</b>（vs前${histVols.length}日均量${isLive ? '，即時量為今日累積、盤中偏低正常、收盤才定版' : ''}）`
        : '量比累積中（歷史量不足5日）';
      return `<div class="sig" style="border-top:4px solid ${r[5] >= 0 ? '#ff4d4f' : '#35d07f'}">
<div><b>${cfg.name} ${cfg.code}</b><span class="bd">${src}</span></div>
<p><b class="num" style="font-size:24px">${n(r[4], r[4] < 100 ? 2 : r[4] < 500 ? 1 : 0)}</b> <b class="${cls(r[5])}" style="font-size:18px">${Math.abs(r[5])>100?'漲跌幅資料異常（原始值 '+s(r[5],2)+'%）':s(r[5], 2)+'%'}</b>
<span class="muted">・${esc(r[2])}・${esc(r[3])}</span></p>
<p>成交量 <b class="num">${lots(r[7])}</b>・成交金額 <b class="num">${yi(r[6])}</b>・${volTxt}</p>${watchJudge(cfg, r, volRatio, isLive, effDate)}${cfg.code === '2412' ? chtEState(r, isLive, effDate) : ''}</div>`;
    }).join('');
    return `<section class="sec" id="self-watch" style="border-color:#ffd740"><h2>自選清單 <small class="muted">固定台積電2330＋中華電信2412，${liveFresh() && tpMins() >= 540 && tpMins() <= 810 ? '即時價每20秒更新' : '盤中即時、顯示最近收盤，日期標在每張卡上'}</small></h2>
<div class="sigs">${rows}</div>
<p class="muted">這兩檔固定顯示、不會因為掉出族群成交金額前20名就消失（後端 heatmap 強制併入自選代碼抓即時價；後端還沒同步新版時，中華電信先顯示盤後價並標日期）。台積電同時也在下方三重底檢核與半導體熱力圖裡，中華電信在通信網路族群裡，這裡是把兩檔拉到第一屏方便盯價，不是買賣建議。</p></section>`;
  }
  function tripleCard() {
    const hist = D.watch_hist || {};
    const watch = {};
    (D.watch || []).forEach(r => watch[r[0]] = r);
    if (!Object.keys(watch).length) { // 舊資料 fallback：族群前段/金額榜找
      D.sectors.forEach(sec => sec.top.forEach(r => { if (TRIPLE.some(c => c.code === r[0])) watch[r[0]] = r }));
      (D.rank.value || []).forEach(r => { if (TRIPLE.some(c => c.code === r[0])) watch[r[0]] ??= r });
    }
    const rows = TRIPLE.map(cfg => {
      let series = Object.keys(hist).sort().filter(d => hist[d][cfg.code])
        .map(d => ({ d, c: hist[d][cfg.code][0], pct: hist[d][cfg.code][1], vol: hist[d][cfg.code][2] }));
      const cur = watch[cfg.code];
      if (cur && (!series.length || series[series.length - 1].d < D.date))
        series.push({ d: D.date, c: cur[4], pct: cur[5], vol: cur[7] });
      const r = tripleState(cfg, series);
      return { cfg, cur, series, r };
    }).sort((a, b) => (a.r.distNeck ?? 999) - (b.r.distNeck ?? 999));
    // 每日記錄供08:35結算（同日覆寫、保留180筆）
    try {
      const log = JSON.parse(localStorage.getItem('txo.triplelog') || '[]').filter(x => x.d !== D.date);
      log.push({ d: D.date, rows: rows.map(({ cfg, r }) => ({ code: cfg.code, c: r.last?.c ?? null, st: r.st, distNeck: r.distNeck != null ? +r.distNeck.toFixed(2) : null })) });
      localStorage.setItem('txo.triplelog', JSON.stringify(log.slice(-180)));
    } catch (e) { /* localStorage不可用不擋畫面 */ }
    const confirmed = rows.filter(x => x.r.st.startsWith('✓')).length;
    return `<section class="sec" id="triple-bottom" style="border-color:#c77dff"><h2>V杯杯三重底・四大天王檢核 <small class="muted">來源 @ven50353 2026-12-20「比W底更棒的三重底」；作者未標股票，四檔為本站核對候選</small></h2>
<p>判讀規則寫死：<b>收盤帶量站上頸線＋回測頸線不破</b>才算三重底確認；<b>收盤跌破低點</b>失效；突破後跌回頸線下1%算假突破。目前確認 <b class="num">${confirmed}/4</b> 檔（資料日 ${esc(D.date)}，盤後收盤判定，盤中突破不算）。依距頸線由近到遠排：</p>
<div class="sigs">${rows.map(({ cfg, cur, r }) => `<div class="sig" style="border-top:4px solid ${r.col}">
<div><b>${esc(cfg.name)} ${cfg.code}</b><span class="bd">${r.st}</span></div>
<p>收盤 <b class="num">${cur ? n(cur[4], cur[4] < 1000 ? 1 : 0) : '–'}</b>（<b class="${cls(cur?.[5])}">${cur ? s(cur[5], 2) + '%' : '–'}</b>）・頸線 <b class="num">${n(cfg.neck)}</b>・低點 ${cfg.lowNote}・等幅目標約 <b class="num">${n(r.target)}</b></p>
<p>${r.note}</p></div>`).join('')}</div>
<p class="muted">「送分題」是作者說法、不是驗證結果：四檔2026-12-18核對時頸線都還沒突破（鴻海最近約差5.3%），嚴格三重底未確認。每日盤後資料自動更新四檔收盤/量並累積歷史（build_stocks watch_hist），狀態每日記錄 txo.triplelog，每日08:35排程結算突破/回測/失效與後5/20日走勢，⑦準確度列待驗證。不是買賣建議。</p></section>`;
  }

  function page(el) {
    load(); pollLive();
    if (!D) { el.innerHTML = '<p class="empty">載入個股資料中…</p>'; return }
    if (D.err) { el.innerHTML = '<p class="empty">個股資料暫缺（產生器還沒跑出 stocks.json），其他分頁不受影響。</p>'; return }
    const b = D.breadth;
    const secs = D.sectors;
    const byPct = [...secs].sort((a, b2) => b2.pct - a.pct);
    const boxes = treemap(heatWeight(secs));
    if (!selSector || !secs.find(s2 => s2.name === selSector)) selSector = byPct[0]?.name;
    const sel = secs.find(s2 => s2.name === selSector);
    const fresh = liveFresh();
    const liveNote = fresh
      ? `即時更新中（證交所MIS，族群前段 ${n(D.sample_n)} 檔樣本，每20秒刷新，最後更新 ${liveAt ? liveAt.slice(11, 19) : ''}；家數/金額為樣本非全市場）。`
      : D.live
        ? `⚠即時中斷（最後更新 ${liveAt ? liveAt.slice(11, 19) : '未知'}，目前顯示最後一次即時快照、非即時；後端恢復後自動更新）。`
        : `盤後資料（熱力圖資料日 ${esc(D.date)}${D.watch_date && D.watch_date > D.date ? `、自選已更新至 ${esc(D.watch_date)}` : ''}，非即時${D.pending ? `；上市 ${esc(D.pending.listed || '')}/上櫃 ${esc(D.pending.otc || '')} 資料日不一致，熱力圖等兩邊到齊才更新、不拿舊資料標新日期` : ''}；後端連上後自動切即時熱力圖）。`;
    el.innerHTML = `<section class="hero"><h1>個股：${fresh ? '即時' : D.live ? '即時中斷（最後快照）' : esc(D.date)} 漲什麼族群？</h1>
<p>${D.live ? '樣本' : '全市場'} <b class="num">${n(b.n)}</b> 檔普通股（上市＋上櫃），上漲 <b class="r">${n(b.up)}</b> 家、下跌 <b class="g">${n(b.dn)}</b> 家、平盤 ${n(b.flat)} 家；漲停附近 <b class="r">${n(b.lu)}</b> 家、跌停附近 <b class="g">${n(b.ld)}</b> 家；總成交金額 <b class="num">${yi(b.val)}</b>。${liveNote}</p></section>
${selfWatchCard()}
${tripleCard()}

<section class="sec"><h2>族群熱力圖（資料日 ${esc(D.date)}${D.watch_date && D.watch_date > D.date ? `・自選 ${esc(D.watch_date)}` : ''}) <small class="muted">方塊大小＝成交金額，顏色＝族群漲跌幅（金額加權），點方塊看個股</small></h2>
<div class="heat" role="list" aria-label="族群熱力圖">${boxes.map(x => {
      const s2 = x.item.s, area = x.w * x.h;
      // 字級依方塊寬高縮放（cqw＝熱力圖寬的百分比），小方塊縮字但名稱＋漲跌幅永遠顯示
      const fs = Math.max(0.85, Math.min(2.4, x.w * 0.82 / Math.max(s2.name.length, 4.5), x.h * 0.36)); // 小方塊縮字避免截斷
      // 三行（名稱/漲跌/成交）還要方塊夠高，否則第三行被 overflow 裁掉（2026-12-31檢測）；
      // 字級另用 cqh（容器高百分比）封頂：三行內容約 3.36em＋上下 padding，
      // fs≤0.21×方塊高% 才塞得下；兩行 fs≤0.27×方塊高%。
      const big = area > 260 && x.h >= 11, mid = area > 70 && x.h >= 9.5;
      const fh = (big || mid ? x.h * 0.21 : x.h * 0.27).toFixed(2);
      return `<button class="heatbox${s2.name === selSector ? ' sel' : ''}" data-sec="${esc(s2.name)}" role="listitem"
        style="left:${Math.min(x.x, 99.5)}%;top:${Math.min(x.y, 99.5)}%;width:${Math.min(x.w, 100 - x.x)}%;height:${Math.min(x.h, 100 - x.y)}%;background:${heat(s2.pct)};font-size:${fs}cqw;font-size:min(${fs}cqw,${fh}cqh)"
        title="${esc(s2.name)} ${s(s2.pct, 2)}%・成交 ${yi(s2.val)}・漲 ${s2.up} 跌 ${s2.dn}（點看個股）"
        aria-label="${esc(s2.name)} ${s(s2.pct, 2)}%，成交 ${yi(s2.val)}">
        <b>${esc(s2.name)}</b><span>${s(s2.pct, 2)}%</span>${big ? `<small>成交 ${yi(s2.val)}・漲 ${s2.up}／跌 ${s2.dn}</small>` : mid ? `<small>${yi(s2.val)}</small>` : ''}</button>`;
    }).join('')}</div>
<div class="heatlegend" aria-hidden="true"><span>跌 -4%</span><i></i><span>0</span><i class="up"></i><span>漲 +4%</span></div>
<p class="muted">紅＝漲、綠＝跌，顏色越深漲跌越大。方塊大小依成交金額排序（小族群有放大保底才看得到字，非線性比例，實際金額看方塊內或點開）。族群漲跌幅用成交金額加權，大型權值股影響最大；想看家數用下方排行。</p>
${sel ? `<h3 class="cyc">${esc(sel.name)}：<span class="${cls(sel.pct)}">${s(sel.pct, 2)}%</span>
  <small>成交 ${yi(sel.val)}・上漲 ${sel.up} 家・下跌 ${sel.dn} 家・漲停附近 ${sel.lu} 家（以下為該族群成交金額前 ${sel.top.length} 名）</small></h3>
  ${stockTable(sel.top)}` : ''}
</section>

<section class="sec"><h2>${esc(D.date)} 漲什麼族群 <small class="muted">族群漲跌幅排行（成交金額加權）${fresh ? '・盤中即時樣本' : '・盤後資料，非今日盤中'}</small></h2>
<div class="cols">
<div><h3 class="cyc">漲幅前段</h3>${byPct.slice(0, 8).map(s2 => secRow(s2)).join('')}</div>
<div><h3 class="cyc">跌幅前段${(() => { const dn = secs.filter(s2 => s2.pct < 0).length;
      return dn < 8 ? `（當日僅 ${dn} 個族群下跌，其餘為漲幅最小族群、不是下跌）` : `（當日 ${dn} 個族群下跌）`; })()}</h3>${byPct.slice(-8).reverse().map(s2 => secRow(s2)).join('')}</div>
</div></section>

<section class="sec"><h2>個股排行</h2>
<div class="seg">${Object.entries(RANKN).map(([k, t]) =>
      `<button data-rank="${k}" class="${rankKind === k ? 'on' : ''}">${t}</button>`).join('')}</div>
${stockTable(D.rank[rankKind] || [])}
<p class="muted">漲跌幅榜可能出現超過 10%：新上市櫃股票前 5 個交易日沒有漲跌幅限制，屬正常現象，不要當成一般漲停追。</p></section>

<section class="sec"><h2>強勢股 <small class="muted">條件寫在標題，${fresh ? '即時樣本' : D.live ? '最後即時快照（已中斷）' : '盤後快照'}</small></h2>
<h3 class="cyc">漲停／接近漲停（漲幅 ≥ 9.4%，共 ${n(b.lu)} 家，下列前 ${Math.min(20, D.strong.limit_up.length)} 家，依成交金額）</h3>
${stockTable(D.strong.limit_up.slice(0, 20))}
<h3 class="cyc">接近漲停但未鎖（漲幅 7%～9.4%，下列前 ${Math.min(15, D.strong.near_limit.length)} 家）</h3>
${stockTable(D.strong.near_limit.slice(0, 15))}
${D.strong.limit_down.length ? `<h3 class="cyc">跌停／接近跌停（跌幅 ≥ 9.4%，共 ${n(b.ld)} 家，下列前 ${Math.min(15, D.strong.limit_down.length)} 家）</h3>${stockTable(D.strong.limit_down.slice(0, 15))}` : ''}
<p class="muted">創近期新高需要歷史價格資料，目前資料源只給當日收盤，這項先不做、不編造。強勢股清單只是盤後整理，不是買賣建議；漲停股隔日開高追價風險通常很高。</p></section>
<p class="muted">資料：${esc(D.source)}，資料日 ${esc(D.date)}（週末/假日顯示最近交易日）。只含普通股，不含 ETF、權證。白話說明只是幫你看懂，不是買賣建議。</p>`;
    el.querySelectorAll('[data-sec]').forEach(btn => btn.onclick = () => { selSector = btn.dataset.sec; page(el) });
    el.querySelectorAll('[data-rank]').forEach(btn => btn.onclick = () => { rankKind = btn.dataset.rank; page(el) });
  }
  const secRow = s2 => `<button class="secrow" data-sec="${esc(s2.name)}">
    <b>${esc(s2.name)}</b><span class="${cls(s2.pct)}"><b>${s(s2.pct, 2)}%</b></span>
    <small>成交 ${yi(s2.val)}・漲 ${s2.up}／跌 ${s2.dn}／平 ${s2.flat}${s2.lu ? `・漲停 ${s2.lu}` : ''}${s2.ld ? `・跌停 ${s2.ld}` : ''}</small></button>`;

  X['page-stocks'] = ['個股怎麼看', '<ul><li>熱力圖：方塊越大代表該族群今天成交金額越大，紅色漲、綠色跌，先看大方塊的顏色就知道今天錢往哪去。</li><li>點任一族群方塊或排行列，下方會列出該族群成交金額最大的個股。</li><li>族群漲跌幅用成交金額加權，權值股一句話就能決定族群顏色；家數（漲幾家跌幾家）看排行右邊。</li><li>後端連上時熱力圖每20秒即時更新（證交所MIS樣本）；未連上顯示盤後資料並標日期。</li><li>自選清單：固定台積電2330＋中華電信2412在第一屏，即時價每20秒更新、抓不到即時價就標盤後日期，兩檔不會消失。</li><li>三重底檢核：收盤帶量站上頸線＋回測不破才確認，跌破低點失效，形成中先買不算訊號。</li></ul>'];
  P.stocks = { render: page, tick: () => { load(); pollLive(); } }; // 長開：10分鐘重抓盤後檔、後端後連上也能切即時
  return { load };
})();
