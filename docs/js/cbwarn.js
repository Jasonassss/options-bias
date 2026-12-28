/* ⑨CB頁最上方：CB預警（高檔轉弱／冷卻區）＋20年走勢圖＋回測表。
   資料 data/cb_signal.json（build_cb.py，每日盤後）。統計全部由資料檔帶入，不在這裡寫死。不改法人燈號。 */
(() => {
  let D = null, at = 0, busy = false, range = 'y1';
  try { range = localStorage.getItem('txo.cbwarn.range') === 'all' ? 'all' : 'y1' } catch (e) {}
  const C = { med: '#3987e5', p75: '#199e70', avg: '#c98500' };
  const sg = (v, d = 1) => v == null ? '–' : (v > 0 ? '+' : '') + v.toFixed(d) + '%';
  const f1 = v => v == null ? '–' : v.toFixed(1);
  async function load(cb) {
    if (busy || (D && Date.now() - at < 6e5)) return;
    busy = true;
    try { D = await getJSON('data/cb_signal.json?t=' + Math.floor(Date.now() / 6e5), 10000); at = Date.now(); cb() }
    catch (e) { at = Date.now(); const b = document.getElementById('cbWarn'); if (b && !D) b.innerHTML = '<p class="muted">CB預警資料讀取失敗，稍後會自動再試。</p>' }
    busy = false;
  }
  function head() {
    const w = D.now, B = D.bt, W = B.warn, U = B.cold_up, N = B.cold_dn, base = B.base.all.drop10;
    const T = {
      warn: ['⚠ 高檔轉弱預警中', '--org', `加權離一年高點不到5%，但CB已經連60天走弱。歷史上這種日子，之後60天內再跌10%以上的機率是 <b>${W.all.drop10}%</b>（平常 ${base}%）。${D.warn20 >= 5 ? `近20天已亮 ${D.warn20} 天，持續越久越要當真（亮滿5天的日子是 ${B.warn5.all.drop10}%）。` : '剛亮的前幾天誤報多，先不追高，連續亮5天以上再認真降部位。'}`],
      near_ok: ['高檔，CB沒有轉弱', '--blu', `加權在一年高點附近，CB沒跟著變弱。歷史上之後60天內跌10%以上的機率 ${B.near_ok.all.drop10}%，比平常的 ${base}% 低。`],
      cold_up: ['CB夠冷，指數已站回87日線', '--red', `破百占比仍高、但加權站回87日線。歷史上這是CB唯一站得住的低點訊號，${U.first.ev_n}次裡有${U.first.ev_drop}次之後60天內又跌10%以上，適合分批、不要一次買滿。`],
      cold_up_x: ['CB偏冷，但剛亮過高檔轉弱', '--yel', `近60天內亮過 ${D.warn60} 天高檔轉弱預警，不當低點訊號。2026-10-12就是這種情況，之後大跌。`],
      cold_dn: ['CB很冷，但指數還在87日線下', '--yel', `便宜，但還沒止跌。歷史上這種日子之後60天平均 ${sg(N.all.avg60)}，可是再跌10%以上的機率也有 <b>${N.all.drop10}%</b>（平常 ${base}%），2008年最慘再跌 ${Math.abs(N.all.worst)}%。等加權站回87日線（目前 ${n(w.ma)}，要再漲 ${((w.ma / w.tw - 1) * 100).toFixed(1)}%）再說。`],
      neutral: [D.warn60 ? '預警後已跌出高檔區' : '目前沒有CB訊號', D.warn60 ? '--org' : '--mute', D.warn60 ? `近60天亮過 ${D.warn60} 天高檔轉弱，指數已離開高檔，預警的風險還沒過期。` : '指數不在高檔、CB也不夠冷，這頁不給方向。'],
    }[D.state];
    return `<h3>CB 預警（${D.from.slice(0, 4)}年至今回測）</h3>
<div class="lv" style="border-left-color:var(${T[1]})"><b style="font-size:21px;color:var(${T[1]})">${T[0]}</b><small style="display:block;color:#ddd0cb">${D.d} 盤後・這個狀態第 ${D.streak} 個交易日</small>
<p style="margin:6px 0 0">${T[2]}</p></div>
<div class="kpis">
<div class="kpi"><span>加權離一年高點</span><b class="num">${sg(w.hi)}</b><small>大於 -5% 才算高檔</small></div>
<div class="kpi"><span>CB 60天變化</span><b class="num">${w.d60 > 0 ? '+' : ''}${f1(w.d60)}</b><small>高檔時 ≤ -1.5 就預警</small></div>
<div class="kpi"><span>破百占比</span><b class="num">${f1(w.b100)}%</b><small>≥ 25% 算冷</small></div>
<div class="kpi"><span>加權距87日線</span><b class="num">${sg(w.ma_dist)}</b><small>87日線 ${n(w.ma)}（CB預警20年序列口徑）</small></div>
</div>`;
  }
  /* 三張小圖共用同一條時間軸：加權、破百占比、CB價格 */
  function chart(W) {
    const S0 = D[range], N = S0.d.length, L = 44, Rr = 10, pw = W - L - Rr;
    const x = i => L + pw * i / (N - 1);
    const panes = [
      { t: '加權指數' + (range === 'all' ? '（對數刻度）' : ''), h: 130, log: range === 'all', s: [['tw', '#f7f1ee']] },
      { t: '破百占比（越高越冷，黃虛線25%＝冷）', h: 100, s: [['b100', '#f7f1ee']], ref: D.rule.cold, unit: '%' },
      { t: 'CB價格', h: 120, s: [['med', C.med], ['p75', C.p75], ['avg', C.avg]], cap: range === 'all' ? 180 : null },
    ];
    let y0 = 0, g = '';
    const bands = [];
    for (let i = 0; i < N; i++) if (S0.w[i]) { const b = bands[bands.length - 1]; if (b && b[1] === i - 1) b[1] = i; else bands.push([i, i]) }
    for (const p of panes) {
      const top = y0 + 22, all = p.s.flatMap(([k]) => S0[k]).map(v => p.cap ? Math.min(v, p.cap) : v);
      let lo = Math.min(...all), hi = Math.max(...all); if (p.ref) hi = Math.max(hi, p.ref * 1.1); if (p.unit) lo = 0;
      const T = p.log ? Math.log : v => v, a = T(lo), b = T(hi), y = v => top + p.h - (T(p.cap ? Math.min(v, p.cap) : v) - a) / (b - a) * p.h;
      g += `<text x="0" y="${y0 + 13}" fill="#e2d5d1" font-size="13" font-weight="700">${p.t}</text>`;
      for (const [s, e] of bands) { const x1 = x(s) - 1, w = Math.max(3, x(e) - x(s) + 2); g += `<rect x="${x1.toFixed(1)}" y="${top}" width="${w.toFixed(1)}" height="${p.h}" fill="#ff8a3d" opacity=".28"/>` }
      const mid = p.log ? Math.exp((a + b) / 2) : (lo + hi) / 2;
      for (const v of [lo, mid, hi]) g += `<line x1="${L}" x2="${W - Rr}" y1="${y(v)}" y2="${y(v)}" stroke="#3a2f31"/><text x="${L - 5}" y="${y(v) + 4}" fill="#c9bab6" font-size="11" text-anchor="end">${v >= 1000 ? n(v) : v.toFixed(0)}${p.unit || ''}</text>`;
      if (p.ref) g += `<line x1="${L}" x2="${W - Rr}" y1="${y(p.ref)}" y2="${y(p.ref)}" stroke="#f5c518" stroke-dasharray="5 4"/>`;
      for (const [k, c] of p.s) g += `<path d="${S0[k].map((v, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1)).join('')}" fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round"/>`;
      y0 = top + p.h + 12;
    }
    for (const [f, an] of [[0, 'start'], [.5, 'middle'], [1, 'end']]) g += `<text x="${L + pw * f}" y="${y0 + 6}" fill="#c9bab6" font-size="11" text-anchor="${an}">${S0.d[Math.round((N - 1) * f)].slice(0, range === 'all' ? 7 : 10)}</text>`;
    return `<svg id="cbwSvg" width="${W}" height="${y0 + 12}" viewBox="0 0 ${W} ${y0 + 12}" style="display:block;touch-action:pan-y" role="img" aria-label="加權指數、CB破百占比與CB價格走勢，橘色為高檔轉弱預警期間">${g}<line id="cbwX" y1="22" y2="${y0 - 12}" stroke="#f7f1ee" stroke-dasharray="2 3" visibility="hidden"/></svg>`;
  }
  const BTN = (k, t) => `<button type="button" data-cbr="${k}" aria-pressed="${range === k}" ${range === k ? 'style="outline:2px solid var(--yel)"' : ''}>${t}</button>`;
  const sw = (c, t) => `<span style="display:inline-flex;align-items:center;gap:5px"><i style="width:14px;height:3px;background:${c};display:inline-block"></i>${t}</span>`;
  function tables() {
    const B = D.bt;
    const r = (k, t) => { const b = B[k], a = b.all, c = v => v?.n ? v.drop10 + '%' : '–'; return `<tr><td>${t}</td><td class="num">${a.n}</td><td class="num"><b>${a.drop10}%</b></td><td class="num">${c(b.h1)}／${c(b.h2)}</td><td class="num">${a.win60}%／${sg(a.avg60)}</td><td class="num">${a.win120 ?? '–'}%／${sg(a.avg120)}</td></tr>` };
    const ev = (xs, bad) => `<div class="scroll"><table class="mini" style="white-space:nowrap"><thead><tr><th>第一天</th><th>加權</th><th>60天後</th><th>60天內最深</th><th>結果</th></tr></thead><tbody>${xs.slice().reverse().map(x => { const hit = x.dd != null && x.dd <= -10; return `<tr><td>${x.d}</td><td class="num">${n(x.tw)}</td><td class="num">${x.r60 == null ? '未滿' : sg(x.r60)}</td><td class="num">${sg(x.dd)}</td><td>${x.pend && !hit ? '結算中' : bad ? (hit ? '✓ 有大跌' : '✗ 誤報') : (hit ? '✗ 又大跌' : '✓ 沒大跌')}</td></tr>` }).join('')}</tbody></table></div>`;
    const W = B.warn.first, U = B.cold_up.first, live = D.live_events;
    return `<h3>準不準（${D.days.toLocaleString()}個交易日）</h3>
<div class="scroll"><table class="mini" style="white-space:nowrap"><thead><tr><th>當天狀態</th><th>天數</th><th>60天內跌10%↑</th><th>前10年／後10年</th><th>60天勝率／均</th><th>120天勝率／均</th></tr></thead><tbody>
${r('base', '任意一天')}${r('near_ok', '高檔、CB沒轉弱')}${r('warn', '<b>高檔轉弱預警</b>')}${r('warn5', '<b>同上，近20天亮滿5天</b>')}${r('cold_dn', '冷、87日線下')}${r('cold_up', '<b>冷、站上87日線</b>')}${r('abc_a', 'ABC劇本：A積極')}${r('abc_c', 'ABC劇本：C保守')}
</tbody></table></div>
<ul class="cmp-why">
<li><b>最重要的限制：</b>上表算的是「天」，同一次大跌會重複算很多天。用「事件第一天」算，高檔轉弱亮過 ${W.ev_n} 次，只有 ${W.ev_drop} 次之後60天內跌10%以上，<b>誤報比命中多</b>。它是提醒降風險，不是放空訊號。</li>
<li><b>也會漏：</b>2007年以來加權有19段跌幅12%以上的下跌，其中11段沒有亮，包括2008年主跌段、2020疫情、2024年8月、2026年7月。沒亮不代表安全。</li>
<li><b>冷＋站上87日線：</b>${U.ev_n} 次裡 ${U.ev_drop} 次失敗（2026-10-12，幾乎買在最高點）。所以頁面規定近60天亮過高檔轉弱就不算低點訊號；這條是看到失敗後才加的，沒有拿來美化上面的統計。</li>
<li><b>ABC劇本（回測✗）：</b>A積極占了九成五的日子，表現跟任意一天一樣，等於沒有訊息。C保守叫你在最冷的時候減碼，但那些日子之後120天平均 ${sg(B.abc_c.all.avg120)}，且幾乎都集中在2008年。「均價跌破100」${D.from.slice(0, 4)}年以來從沒發生，最低是 ${D.now.min_avg.toFixed(1)}。</li>
<li><b>規則 ${D.frozen} 定案：</b>試過約50種門檻組合後選出，之後不再調。定案後的新事件：${live.length ? live.map(x => `${x.d}（${x.kind === 'warn' ? '高檔轉弱' : '冷＋站上87日線'}）${x.pend ? '結算中' : sg(x.r60)}`).join('、') : '還沒有'}。觀察級，不改法人燈號。</li>
</ul>
<details><summary style="cursor:pointer;padding:8px 0;font-size:15px">高檔轉弱預警：全部 ${D.warn_events.length} 次紀錄</summary>${ev(D.warn_events, true)}</details>
<details><summary style="cursor:pointer;padding:8px 0;font-size:15px">冷＋站上87日線：全部 ${D.cold_events.length} 次紀錄</summary>${ev(D.cold_events, false)}</details>
<h3>歷次風暴，CB冷到哪裡</h3>
<div class="scroll"><table class="mini"><thead><tr><th>風暴</th><th>中位數最低</th><th>破百占比最高</th></tr></thead><tbody>
${D.crises.map(c => `<tr${c.name === '這次' ? ' style="outline:2px solid #c65d8f"' : ''}><td><b>${c.name}</b></td><td class="num">${c.med == null ? '–' : c.med.toFixed(2)}<br><small>${c.med_d}</small></td><td class="num">${f1(c.b100)}%<br><small>${c.b100_d}</small></td></tr>`).join('')}
</tbody></table></div>
<p class="muted">鄭大社團 12/21 圖卡說「CB冷到歐債那一級」，用櫃買每日行情自己重算，方向成立：這次比歐債略冷、離金融海嘯還遠。口徑：有成交用收盤價、沒成交用參考價，每檔一票；「CB 60天變化」用截尾均價（單檔最高算130）避免少數飆股干擾。圖中橘色＝高檔轉弱預警期間。</p>`;
  }
  function draw(box) {
    if (!D) { box.innerHTML = '<p class="muted">CB預警載入中…</p>'; return }
    const open = [...box.querySelectorAll('details')].map(d => d.open);
    box.innerHTML = head() + `<div class="seg" style="display:flex;gap:8px;margin:10px 0">${BTN('y1', '近1年')}${BTN('all', '2007年至今')}</div><div id="cbwC"></div>
<div class="lg">${sw(C.med, '中位數')}${sw(C.p75, 'PR75')}${sw(C.avg, '均價')}${sw('#ff8a3d', '高檔轉弱預警')}</div><p id="cbwT" class="num" style="min-height:3.6em;font-size:14px" aria-live="off"></p>` + tables();
    box.querySelectorAll('details').forEach((d, i) => { if (open[i]) d.open = true });
    const c = box.querySelector('#cbwC'), W = Math.max(280, Math.floor(c.clientWidth || 340));
    c.innerHTML = chart(W);
    const S0 = D[range], N = S0.d.length, svg = c.firstElementChild, line = svg.querySelector('#cbwX'), tip = box.querySelector('#cbwT');
    const show = i => { tip.innerHTML = `<b>${S0.d[i]}</b>　加權 ${n(S0.tw[i])}・破百 ${S0.b100[i]}%${S0.w[i] ? '・<b style="color:var(--org)">高檔轉弱預警</b>' : ''}<br>中位數 ${S0.med[i].toFixed(2)}・PR75 ${S0.p75[i].toFixed(1)}・均價 ${S0.avg[i].toFixed(1)}` };
    show(N - 1);
    const mv = e => { const r = svg.getBoundingClientRect(), i = Math.max(0, Math.min(N - 1, Math.round((e.clientX - r.left - 44) / (W - 54) * (N - 1)))); const px = 44 + (W - 54) * i / (N - 1); line.setAttribute('x1', px); line.setAttribute('x2', px); line.setAttribute('visibility', 'visible'); show(i) };
    svg.addEventListener('pointermove', mv); svg.addEventListener('pointerdown', mv);
    svg.addEventListener('pointerleave', () => { line.setAttribute('visibility', 'hidden'); show(N - 1) });
    box.querySelectorAll('[data-cbr]').forEach(b => b.onclick = () => { range = b.dataset.cbr; save('txo.cbwarn.range', range); draw(box) });
  }
  window.CBWarn = { mount(el) { const b = el.querySelector('#cbWarn'); if (!b) return; draw(b); load(() => { const x = document.getElementById('cbWarn'); if (x) draw(x) }) },
    tick() { load(() => { const x = document.getElementById('cbWarn'); if (x) draw(x) }) } };
  let rw = innerWidth; addEventListener('resize', () => { if (innerWidth === rw) return; rw = innerWidth; const x = document.getElementById('cbWarn'); if (x && D) draw(x) });
})();
