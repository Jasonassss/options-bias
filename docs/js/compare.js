/* 台指期與外資期權籌碼、價差走勢對照（四格圖） */
(() => {
  const RANGES = [[25, '25 天'], [60, '60 天'], [120, '半年'], [250, '1 年'], [0, '全部']];
  let span = 25, pick = null;
  try { span = +(localStorage.getItem('cmp_span') ?? 25) } catch (e) {}

  // 把 market.json 的幾份資料對齊成同一組交易日
  function rows() {
    const m = S.market || {};
    const K = new Map((m.kline || []).map(b => [b.d, b]));
    const F = new Map((m.inst_fut || []).map(x => [x.d, x.foreign]));
    const O = new Map((m.opt_oi || []).map(x => [x.d, x]));
    const T = new Map((m.taiex || []).map(x => [x.d, x.v]));
    return [...K.keys()].sort().map(d => {
      const k = K.get(d), px = k.ns ?? k.s ?? k.c, close = k.nc ?? k.c, sp = T.get(d);
      return { d, px, nm: k.nm, fut: F.get(d), call: O.get(d)?.call, put: O.get(d)?.put,
               basis: sp != null && px != null ? Math.round((px - sp) * 10) / 10 : null, spot: sp };
    }).map((r, i, a) => (r.settleDay = !!(r.nm && a[i + 1]?.nm && a[i + 1].nm !== r.nm), r));
  }

  const md = d => d.slice(5).replace('-', '/');
  const sg = v => v == null ? '–' : (v > 0 ? '+' : '') + n(v, Number.isInteger(v) ? 0 : 1);

  // 一格圖：series=[{key,color,dash,area}] 或 bars
  function panel(R, { key, keys, bars, color = '#6c9cff', fmt = v => n(v), zero = false, H = 150 }, W) {
    const pr = 58, pl = 6, pt = 14, pb = 6, ks = keys || [{ key, color }];
    const vals = R.flatMap(r => ks.map(k => r[k.key])).filter(v => v != null);
    if (!vals.length) return `<p class="muted">沒有資料</p>`;
    let lo = Math.min(...vals), hi = Math.max(...vals);
    if (zero || bars) { lo = Math.min(lo, 0); hi = Math.max(hi, 0) }
    const pad = (hi - lo) * 0.08 || 1; lo -= pad; hi += pad;
    const y = Chart.scale(lo, hi, H - pb, pt), bw = (W - pr - pl) / R.length, x = i => pl + i * bw + bw / 2;
    let g = `<svg width="100%" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" style="height:${H}px" data-w="${W}" data-bw="${bw}" data-pl="${pl}">`;
    for (const t of Chart.ticks(lo, hi, 4)) g += `<line x1="${pl}" x2="${W - pr}" y1="${y(t)}" y2="${y(t)}" class="grid"/><text x="${W - pr + 4}" y="${y(t) + 4}" class="ax">${fmt(t + 0)}</text>`;
    if (zero || bars) g += `<line x1="${pl}" x2="${W - pr}" y1="${y(0)}" y2="${y(0)}" stroke="#9a9091" stroke-width="1"/>`;
    // 結算日底色
    R.forEach((r, i) => { if (r.settleDay) g += `<rect x="${x(i) - bw / 2}" y="${pt}" width="${bw}" height="${H - pt - pb}" fill="#f5c518" opacity=".10"/>` });
    if (bars) {
      R.forEach((r, i) => { const v = r[key]; if (v == null) return; g += `<rect x="${x(i) - bw * .36}" y="${Math.min(y(0), y(v))}" width="${Math.max(1, bw * .72)}" height="${Math.max(1, Math.abs(y(v) - y(0)))}" fill="${v >= 0 ? '#ff4d4f' : '#35d07f'}" opacity=".85"/>` });
    } else {
      for (const k of ks) {
        const pts = R.map((r, i) => r[k.key] == null ? null : [x(i), y(r[k.key])]).filter(Boolean);
        if (!pts.length) continue;
        if (k.area) g += `<polygon points="${pts[0][0]},${y(lo)} ${pts.map(p => p.join(',')).join(' ')} ${pts[pts.length - 1][0]},${y(lo)}" fill="${k.color}" opacity=".10"/>`;
        g += `<polyline points="${pts.map(p => p.map(v => v.toFixed(1)).join(',')).join(' ')}" fill="none" stroke="${k.color}" stroke-width="2" ${k.dash ? 'stroke-dasharray="5 4"' : ''}/>`;
        if (R.length <= 70) pts.forEach(p => g += `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="2.4" fill="${k.color}"/>`);
        const L = pts[pts.length - 1]; g += `<circle cx="${L[0]}" cy="${L[1]}" r="4" fill="${k.color}" stroke="#151012" stroke-width="1.5"/>`;
      }
    }
    if (pick != null && R[pick]) g += `<line x1="${x(pick)}" x2="${x(pick)}" y1="${pt}" y2="${H - pb}" stroke="#ece6e3" stroke-width="1" stroke-dasharray="3 3"/>`;
    return g + '</svg>';
  }

  function chg(R, k, i) { const a = R[i]?.[k], b = R[i - 1]?.[k]; return a == null || b == null ? null : a - b }

  function render(el) {
    let all = rows().filter(r => r.px != null);
    // 最後一列若外資/選擇權/價差全無（盤前假今日K或盤後未公布），不要標「最新」卻整列–
    while (all.length > 1 && all.at(-1).fut == null && all.at(-1).call == null && all.at(-1).basis == null) all.pop();
    if (!all.length) { el.innerHTML = '<p class="empty">沒有資料</p>'; return }
    const R = span ? all.slice(-span) : all;
    if (pick != null && pick >= R.length) pick = null;
    const i = pick ?? R.length - 1, r = R[i], pv = R[i - 1] || {};
    const W = Math.max(260, (el.querySelector('.cmp-p .chart')?.clientWidth || (el.clientWidth || 320) - 40));  // 圖寬＝卡片內寬，svg 再用 viewBox 縮放保險
    const dpx = chg(R, 'px', i), dfut = chg(R, 'fut', i), dcall = chg(R, 'call', i), dput = chg(R, 'put', i);
    const hasSpot = R.some(x => x.basis != null);

    // 白話：價格與外資期貨是否同向
    const pxUp = dpx > 0, futLong = dfut > 0;
    const sync = dpx == null || dfut == null ? '' : pxUp === futLong ? `該日（${r.d}）價格${pxUp ? '漲' : '跌'}、外資期貨也${futLong ? '偏多（加多或回補空單）' : '偏空（加空或減多）'}，<b>方向一致</b>。` : `該日（${r.d}）價格${pxUp ? '漲' : '跌'}，但外資期貨卻${futLong ? '偏多' : '偏空'}操作，<b>方向相反</b>，要留意${pxUp ? '漲勢是否撐得住' : '是否有低接或反彈'}。`;
    const callTxt = r.call == null ? '' : `外資買權淨留倉 ${n(r.call)} 口${dcall != null ? `（${sg(dcall)}）` : ''}${dcall > 0 ? '，押漲的單在增加' : dcall < 0 ? '，押漲的單在減少' : ''}`;
    const putTxt = r.put == null ? '' : `賣權淨留倉 ${n(r.put)} 口${dput != null ? `（${sg(dput)}）` : ''}${r.put > 0 ? '，有買保險（避險或押跌）' : r.put < 0 ? '，偏向賣出賣權（認為跌不深）' : ''}`;
    const bTxt = r.basis == null ? '' : r.basis < 0 ? `期貨比現貨低 ${n(-r.basis, 1)} 點（逆價差），市場對後市${r.basis < -100 ? '<b>明顯偏保守</b>' : '略偏保守'}` : `期貨比現貨高 ${n(r.basis, 1)} 點（正價差），市場對後市${r.basis > 100 ? '<b>明顯偏樂觀</b>' : '略偏樂觀'}`;

    el.innerHTML = `<div class="cmpw">
<section class="hero"><h1>台指期與外資期權籌碼、價差對照</h1>
<p>${pick != null ? `你點選的是 <b>${r.d}</b>（再點一次圖表空白處回到最新）。` : `最新資料 ${r.d}。`}${sync}</p></section>
<div class="seg">${RANGES.map(([v, t]) => `<button class="${v === span ? 'on' : ''}" data-span="${v}">${t}</button>`).join('')}<span class="muted">點圖上任一天可看當天數字</span></div>

<section class="sec cmp-p"><h2>台指期近月（結算價）：${n(r.px)} 點 <span class="${cls(dpx)}">${sg(dpx)}</span>${r.settleDay ? ' <span class="bd">結算日</span>' : ''}</h2>
<div class="chart" data-p="0">${panel(R, { key: 'px', color: '#9fb4ff', keys: [{ key: 'px', color: '#9fb4ff', area: true }] }, W)}</div>
<p class="muted">價格本身。下面三格都拿來和這條線對照。黃色底的那天是月結算日（換到下個月合約）。</p></section>

<section class="sec cmp-p"><h2>外資台指期淨未平倉：<span class="${cls(r.fut)}">${sg(r.fut)} 口</span> <span class="${cls(dfut)}">（${sg(dfut)}）</span></h2>
<div class="chart" data-p="1">${panel(R, { keys: [{ key: 'fut', color: '#2fbf8f', area: true }], zero: false }, W)}</div>
<p class="muted">外資在期貨上的多空：負數＝淨空單。<b>線往上</b>＝空單減少或多單增加（偏多）；<b>線往下</b>＝空單增加（偏空）。外資有大量現股，期貨空單常常是避險，所以重點看<b>變化方向</b>，不是絕對數字。</p></section>

<section class="sec cmp-p"><h2>外資選擇權留倉：Call <span class="r">${n(r.call)}</span> 口 <span class="${cls(dcall)}">（${sg(dcall)}）</span>、Put <span class="g">${n(r.put)}</span> 口 <span class="${cls(dput)}">（${sg(dput)}）</span></h2>
<div class="chart" data-p="2">${panel(R, { keys: [{ key: 'call', color: '#ff4d4f', area: true }, { key: 'put', color: '#35d07f', dash: true }], zero: true }, W)}</div>
<p class="lg"><i style="background:#ff4d4f"></i>Call 淨留倉（買方 − 賣方） <i style="background:#35d07f"></i>Put 淨留倉（虛線）</p>
<p class="muted"><b>Call 留倉越高</b>＝外資買進買權押漲越多（或少賣買權）；<b>Put 留倉為正</b>＝買賣權買保險、押跌或避險；<b>Put 為負</b>＝賣出賣權，認為跌不深。Call 高、Put 低是典型偏多配置。</p></section>

<section class="sec cmp-p"><h2>期現貨價差：${r.basis == null ? '–' : `<span class="${cls(r.basis)}">${sg(r.basis)} 點</span>${r.basis < 0 ? '（逆價差）' : '（正價差）'}`}</h2>
${hasSpot ? `<div class="chart" data-p="3">${panel(R, { key: 'basis', bars: true, fmt: v => sg(Math.round(v)) }, W)}</div>` : '<p class="muted">加權指數還沒抓到，下次更新後就會出現。</p>'}
<p class="muted">台指期近月結算價 − 加權指數收盤。<b>紅柱正價差</b>＝期貨比現貨貴，市場願意付溢價押漲，偏樂觀；<b>綠柱逆價差</b>＝期貨比現貨便宜，偏保守或避險多。逆價差擴大常出現在急跌、恐慌時；除息旺季（6～9 月）期貨會自然逆價差，那段要打折看。</p></section>

<section class="sec"><h2>${r.d} 白話總結</h2><ul class="cmp-why">
<li>${dpx == null ? '' : `台指期${dpx >= 0 ? '上漲' : '下跌'} ${n(Math.abs(dpx))} 點。`}${sync.replace(/<\/?b>/g, '')}</li>
${callTxt ? `<li>${callTxt}；${putTxt}。</li>` : ''}
${bTxt ? `<li>${bTxt}。</li>` : ''}
<li>四格怎麼一起看：<b>價格漲＋外資期貨空單減少＋Call 留倉增加＋價差轉正</b>＝多方訊號一致；反過來<b>價格跌＋空單增加＋Call 減少＋逆價差擴大</b>＝空方訊號一致。訊號互相矛盾時，行情通常比較容易來回。</li>
</ul>${srcNote()}</section></div>`;

    // 點圖選日期
    el.querySelectorAll('.chart[data-p] svg').forEach(svg => svg.addEventListener('click', ev => {
      const bw = +svg.dataset.bw, pl = +svg.dataset.pl, rc = svg.getBoundingClientRect();
      const k = Math.floor(((ev.clientX - rc.left) * (+svg.dataset.w / rc.width) - pl) / bw);
      pick = k >= 0 && k < R.length && k !== pick ? k : null; render(el);
    }));
    el.querySelectorAll('[data-span]').forEach(b => b.onclick = () => { span = +b.dataset.span; pick = null; try { localStorage.setItem('cmp_span', span) } catch (e) {} render(el) });
  }
  function srcNote() {
    const f = S.market?.flags || {};
    return `<p class="muted">資料：期交所（台指期每日行情、三大法人期貨、三大法人選擇權買賣權分計）${f.taiex === 'twse' ? '、證交所（加權指數）' : ''}，每天盤後更新。只是整理公開籌碼，不是買賣建議。</p>`;
  }

  P.cmp = { render: el => { pick = null; render(el) }, tick: el => render(el) }; // 即時重算、保留目前選的履約價
  X['page-cmp'] = ['這頁怎麼看', '<ul><li>四格圖用同一條時間軸，由上到下：台指期價格、外資期貨淨部位、外資選擇權留倉、期現貨價差。</li><li>點圖上任何一天，標題的數字會換成那天，方便對照。</li><li>上面的按鈕可以切換看 25 天、60 天、半年、1 年或全部。</li><li>這些都是期交所、證交所每天盤後公布的公開資料。</li></ul>'];
})();
