/* ③ 選擇權 → T 字報價 */
(() => {
  const bg = v => v == null ? '' : Math.abs(v) >= 150 ? (v > 0 ? ' bR' : ' bG') : '';
  const spark = (arr, up, dim) => {
    if (!arr || arr.length < 2) return '';
    const mn = Math.min(...arr), mx = Math.max(...arr), rg = mx - mn || 1, w = 64 / (arr.length - 1);
    const pts = arr.map((v, i) => (i * w).toFixed(1) + ',' + (18 - (v - mn) / rg * 16).toFixed(1)).join(' ');
    return `<svg class="sp" viewBox="0 0 64 20"><polyline fill="none" stroke="${dim ? '#777' : up ? '#ff4d4f' : '#35d07f'}" stroke-width="1.4" points="${pts}"/></svg>`;
  };
  function flashCls(k, sd, px) { const key = k + sd, old = S.prev[key]; S.prev[key] = px; if (old == null || px == null || old === px) return ''; return px > old ? ' fu' : ' fd' }
  let headCompact = null, greeksOn = false;   // greeksOn：欄位換成 IV／Greeks（算法在 greeks.js）
  try { greeksOn = localStorage.getItem('txo.tqGreeks') === '1' } catch (e) {}
  const GC = [['g_iv', 'IV', 'f'], ['g_theta', 'Theta', 'f'], ['g_vega', 'Vega', 'f'], ['g_gamma', 'Gamma', 'f'], ['g_delta', 'Delta', 'f o'], ['chg', '漲跌', 'ch'], ['px', '成交價', '']];
  const beBase = () => (apiBase() || S.beOk) ? apiBase() : null; // 無後端不打 /api/*（apiBase='' 不是 null，舊判斷永遠成立）
  function head() {
    const ce = S.compact ? 2 : 7;
    const C = greeksOn ? GC : [['trend', '本盤走勢', 'f'], ['oi', '未平倉', 'f o'], ['vol', '總量', 'f'], ['cum', '累積淨', 'f'], ['net', '本盤淨', 'f'], ['chg', '漲跌', 'ch'], ['px', '成交價', '']];
    const th = ([h, t, f]) => `<th data-h="${h}"${f ? ` class="${f}"` : ''}>${t}</th>`;
    $('th').innerHTML = `<tr class="side"><th colspan="${ce}" class="call">CALL　買權</th><th></th><th colspan="${ce}" class="put">PUT　賣權</th></tr>
<tr>${C.map(th).join('')}<th data-h="k">履約價</th>${C.slice().reverse().map(th).join('')}</tr>`;
  }
  const dayLbl = () => { const d = S.chain?.data_date || (S.chain?.updated || '').slice(0, 10);
    const today = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
    const mins=new Date(Date.now()+8*3600e3);const hm=mins.getUTCHours()*60+mins.getUTCMinutes();return d && d !== today ? d.slice(5).replace('-','/')+'（資料日，非今日）' : (hm<525?'夜盤已收盤・日盤未開（昨晚夜盤值）':'今天'); };
  function oneLine(r, U) { const DL = dayLbl();
    const c = r.c, p = r.p, cITM = r.k < U, pITM = r.k > U;
    let t = `<b>${n(r.k)}</b>｜買權 ${c.px == null ? DL + '未成交' : n(c.px, 1) + ' 點（一口約 ' + money(c.px) + ' 元），' + DL + ' ' + s(c.chg, 1) + ' 點'}；${cITM ? '已在價內' : c.px != null ? '價外，到期要漲過 ' + n(r.k + c.px) + ' 才回本' : '價外'}。`;
    t += p.px != null ? `　賣權 ${n(p.px, 1)} 點（約 ${money(p.px)} 元），${DL} ${s(p.chg, 1)} 點；${pITM ? '已在價內' : '價外，到期要跌破 ' + n(r.k - p.px) + ' 才回本'}。` : `　賣權${DL}沒成交，掛單 ${n(p.bid, 1)}／${n(p.ask, 1)}。`;
    return t;
  }
  // 即時與否誠實標示（2026-12-23）：即時模式下沒收到群益報價的格子是盤後值→反灰；
  // 收過但 5 分鐘沒再更新→標「停 HH:MM」。
  if (!document.getElementById('tq-live-css')) { const st = document.createElement('style'); st.id = 'tq-live-css';
    st.textContent = '#tq td.px.nolive>b,#tq td.px.nolive>i,td.px.nolive>b,td.px.nolive>i{opacity:.45}td.px small.lt{display:block;font-size:11px;color:#9aa0a6;line-height:1.3}td.px small.lt.w{color:#ffb74d}';
    document.head.appendChild(st); }
  function liveTag(o, c) {
    if (S.src !== 'live' || !o || o.live == null) return { cls: '', tag: '', tip: '' };
    if (o.live === false) return { cls: ' nolive', tag: '<small class="lt">非即時（盤後值）</small>', tip: '這檔沒收到群益即時報價，顯示的是盤後資料，不是現在的價格' };
    const age = o.t && c.updated ? (Date.parse(c.updated) - Date.parse(o.t)) / 1000 : 0;
    if (o.src === 'mis' && age <= 60) return { cls: '', tag: '<small class="lt">期交所≈5秒</small>', tip: `群益這檔收不到即時報價，改用期交所公開報價補（約 5 秒延遲）${o.tt ? '，最後成交 ' + o.tt : ''}` };
    if (age > 300) return { cls: ' nolive', tag: `<small class="lt">停 ${esc(String(o.t).slice(11, 16))}</small>`, tip: `這檔報價 ${String(o.t).slice(11, 16)} 後沒再更新（可能很久沒人掛單，或報價中斷）` };
    return { cls: '', tag: '', tip: '' };
  }
  // 最後成交價在買賣價外（多半是很久以前的成交）或低於內含價值：加註參考中價；內含價值用加權現貨（結算依據），不是台指期
  function oddLast(o, k, sd, c) {
    if (!o || o.px == null) return '';
    const spot = c.spot?.price, intr = spot ? Math.max(0, sd === 'p' ? k - spot : spot - k) : null;
    const mid = o.bid != null && o.ask != null ? (o.bid + o.ask) / 2 : null;
    const out = mid != null && (o.px < o.bid || o.px > o.ask), low = intr != null && intr > 0 && o.px < intr - 1;
    if (!out && !low) return '';
    const why = [out ? `最後成交在目前買賣價外（${o.tt ? '成交於 ' + o.tt : '成交時間較早'}）` : '', low ? `低於內含價值 ${n(intr)}（以加權 ${n(spot)} 算）` : ''].filter(Boolean).join('；');
    return `<small class="lt w" title="${why}">${mid != null ? '參考中價 ' + n(mid, 1) : '低於內含 ' + n(intr)}</small>`;
  }
  const trendCell = (o, up, dim) => S.src === 'eod' ? '<span class="muted" title="盤後資料沒有本盤走勢，不畫隨機假線">–</span>' : spark(o.trend, up, dim);
  // Greeks 五格（買權由左到右；賣權由右到左）。Gamma 換算成指數動 100 點時 Delta 變多少，比較好讀
  function greekCells(r, sd, d) {
    const g = Greeks.table(S.chain, S.src)?.rows.get(r.k), x = g?.[sd], v = sd === 'c' ? g?.ivC : g?.ivP;
    const o = [[v == null ? '–' : n(v * 100, 1) + '%', 'f'], [x ? n(x.theta, 1) : '–', 'f'], [x ? n(x.vega, 1) : '–', 'f'], [x ? n(x.gamma * 100, 3) : '–', 'f'], [x ? n(x.delta, 2) : '–', 'f o']]
      .map(([t, k]) => `<td class="${k}${d}">${t}</td>`);
    return (sd === 'c' ? o : o.reverse()).join('');
  }
  function row(r, c, maxOI) {
    const U = c.underlying.price, atm = c.atm, cd = r.k < U ? ' dim' : '', pd = r.k > U ? ' dim' : '';
    const edge = Math.abs(r.k - atm) === 500, C = r.c, Pp = r.p;
    const px = (o, sd, d) => { const q = liveTag(o, c), m = oddLast(o, r.k, sd, c);
      return `<td class="px ${sd}${d}${q.cls}${flashCls(r.k, sd, o.px)}"${q.tip ? ` title="${q.tip}"` : ''}><b>${o.px == null ? '–' : n(o.px, 1)}</b><i>${n(o.bid, 1)} / ${n(o.ask, 1)}${o.bid != null && o.ask != null ? ' · 差 ' + n(o.ask - o.bid, 1) : ''}</i>${q.tag}${m}<em class="cc ${cls(o.chg)}">${o.chg == null ? '掛 ' + n(o.bid, 1) + '/' + n(o.ask, 1) : s(o.chg, 1) + (o.pct != null ? ' ' + s(o.pct, 0) + '%' : '')}</em></td>`; };
    const chg = (o, d) => `<td class="ch${d}"><span class="chg ${cls(o.chg)}">${s(o.chg, 1)}${o.pct != null ? `<em>${s(o.pct, 1)}%</em>` : ''}</span></td>`;
    return `<tr class="${r.k === atm ? 'atm' : ''}${edge ? ' edge' : ''}" data-k="${r.k}" tabindex="0">
${greeksOn ? greekCells(r, 'c', cd) : `<td class="f${cd}">${trendCell(C, true, cd)}</td>
<td class="f o${cd}${C.oi != null && C.oi === maxOI ? ' box' : ''}">${n(C.oi)}</td>
<td class="f${cd}">${n(C.vol)}</td>
<td class="f${cd} ${cls(C.cum)}${bg(C.cum)}">${s(C.cum)}</td>
<td class="f${cd} ${cls(C.net)}${bg(C.net)}">${s(C.net)}</td>`}
${chg(C, cd)}${px(C, 'c', cd)}
<td class="k">${n(r.k)}${edge ? '<small>±500</small>' : ''}${typeof Edge !== 'undefined' && Edge.zeroPut(c, r.k) ? (Edge.best(Pp) >= Edge.th().x ? `<small class="z hot" title="到期前指數跌不到這裡，這檔 Put 到期一定歸零，但買價或成交價還有 ${n(Edge.best(Pp), 1)} 點">P 歸零 ${n(Edge.best(Pp), 1)}</small>` : '<small class="z" title="到期前指數跌不到這裡，這檔 Put 到期一定歸零">P 必歸零</small>') : ''}</td>
${px(Pp, 'p', pd)}${chg(Pp, pd)}
${greeksOn ? greekCells(r, 'p', pd) : `<td class="f${pd} ${cls(Pp.net)}${bg(Pp.net)}">${s(Pp.net)}</td>
<td class="f${pd} ${cls(Pp.cum)}${bg(Pp.cum)}">${s(Pp.cum)}</td>
<td class="f${pd}">${n(Pp.vol)}</td>
<td class="f o${pd}">${n(Pp.oi)}</td>
<td class="f${pd}">${trendCell(Pp, false, pd)}</td>`}
</tr><tr class="note"${S.expanded ? '' : ' hidden'}><td colspan="15">${oneLine(r, U)}</td></tr>`;
  }
  function greekExplain(r) {
    const t = Greeks.table(S.chain, S.src), g = t?.rows.get(r.k), m = S.chain.multiplier || 50; if (!t) return '';
    if (!g?.iv) return `<h4>Greeks</h4><p class="muted">${t.T ? '這個履約價買賣價差太大、沒人掛價，或價格不合理，算不出可信的隱含波動率，不硬給數字。' : '離結算太近（或已結算），模型不適用。'}</p>`;
    const li = (nm, x) => `<li>${nm}：指數漲 100 點約 <b>${s(Math.round(x.delta * 100 * m))} 元</b>（Delta ${n(x.delta, 2)}，再漲 100 點 Delta ${s(x.gamma * 100, 3)}）；放一天約 <b>${s(Math.round(x.theta * m))} 元</b>（Theta）；IV 升 1 個百分點約 <b>${s(Math.round(x.vega * m))} 元</b>（Vega）。</li>`;
    return `<h4>Greeks（買一口的估計，賣方正負相反）</h4><ul><li>隱含波動率 <b>${n(g.iv * 100, 1)}%</b>。</li>${li('買權', g.c)}${li('賣權', g.p)}</ul><p class="muted">用 ${n(t.F)} 當標的（${t.from === 'parity' ? '買賣權報價反推這個到期日的指數，不是台指期' : '報價不足，暫用台指期，IV 可能偏差'}）。一次只看一個變數、其他不變；行情大動或接近結算時會差很多。</p>`;
  }
  function rowExplain(r) { const DL = dayLbl();
    const c = S.chain, U = c.underlying.price, C = r.c, Pp = r.p, cITM = r.k < U, pITM = r.k > U;
    const oiTxt = o => o.oi == null ? '未平倉暫無資料' : '未平倉 ' + n(o.oi) + ' 口';
    let h = `<p><span class="tag">${r.k === c.atm ? '價平（最接近目前指數）' : r.k > U ? '在目前指數上方' : '在目前指數下方'}</span>目前${esc(c.underlying.name || '指數')}約 ${n(U)}。</p>`;
    const spot = c.spot?.price;
    if (spot) h += `<p class="muted">到期用加權現貨結算：以加權 ${n(spot)} 算，買權內含價值 ${n(Math.max(0, spot - r.k))} 點、賣權內含價值 ${n(Math.max(0, r.k - spot))} 點。${[[C, '買權'], [Pp, '賣權']].map(([o, t]) => o.live === false ? `${t}沒收到即時報價（顯示盤後值）。` : '').join('')}</p>`;
    h += `<h4 class="r">買權（Call，賭漲）</h4><ul>`;
    h += C.px == null ? `<li>${DL}還沒成交，掛單 ${n(C.bid, 1)}／${n(C.ask, 1)}。</li>` : `<li>最新價 <b>${n(C.px, 1)} 點</b>，買一口要付約 <b>${money(C.px)} 元</b>。</li><li>${DL} ${s(C.chg, 1)} 點（${s(C.pct, 1)}%）。</li>`;
    h += `<li>${cITM ? '履約價低於目前指數，已經「價內」，本身就有價值。' : C.px != null ? `現在是「價外」：到期時指數要高於 <b>${n(r.k + C.px)}</b>（履約價＋權利金）買方才開始賺。` : '現在是「價外」。'}</li>`;
    h += `<li>${DL}成交 ${n(C.vol)} 口、${oiTxt(C)}${C.vol > 5000 ? '，非常熱門' : C.vol != null && C.vol < 500 ? '，相對冷門' : ''}。</li>`;
    if (C.cum != null) h += `<li>累積淨 ${s(C.cum)}：${C.cum > 0 ? '主動買的人比較多' : C.cum < 0 ? '主動賣的人比較多' : '買賣力道差不多'}。</li>`;
    if (C.bid != null && C.ask != null) h += `<li>買賣價差 ${n(C.ask - C.bid, 1)} 點${C.ask - C.bid <= 3 ? '，很好成交' : C.ask - C.bid >= 10 ? '，偏大，下單要小心' : ''}。</li>`;
    h += `</ul><h4 class="g">賣權（Put，賭跌）</h4><ul>`;
    h += Pp.px == null ? `<li>${DL}還沒成交，有人出 ${n(Pp.bid, 1)} 想買、有人要 ${n(Pp.ask, 1)} 才賣，價差 ${n(Pp.ask - Pp.bid, 1)} 點${Pp.ask - Pp.bid >= 50 ? '，非常冷門' : ''}。</li>` : `<li>最新價 <b>${n(Pp.px, 1)} 點</b>，約 <b>${money(Pp.px)} 元</b>。</li><li>${DL} ${s(Pp.chg, 1)} 點（${s(Pp.pct, 1)}%）。</li>`;
    h += `<li>${pITM ? '履約價高於目前指數，已經「價內」。' : Pp.px != null ? `現在是「價外」：到期時指數要低於 <b>${n(r.k - Pp.px)}</b>（履約價－權利金）買方才開始賺。` : '現在是「價外」。'}</li>`;
    if (Pp.vol != null) h += `<li>${DL}成交 ${n(Pp.vol)} 口、${oiTxt(Pp)}${Pp.cum != null ? `，累積淨 ${s(Pp.cum)}（${Pp.cum > 0 ? '主動買較多' : Pp.cum < 0 ? '主動賣較多' : '力道相當'}）` : ''}。</li>`;
    h += `</ul>${greekExplain(r)}<div class="row"><button class="pri" data-paper="${r.k}">用這個履約價下模擬單</button></div><p class="muted">以上只是把數字翻成白話，不是買賣建議。打開時數字會跟著報價更新。</p>`;
    return h;
  }
  const H = {
    trend: ['本盤走勢', '這一格是這個履約價「這一盤」的成交價小走勢圖（只畫真的收到的即時價累積；盤後資料沒有這一盤的走勢，顯示「–」，不畫隨機假線）。<ul><li>左邊（買權）紅線往上＝買權越來越貴。</li><li>右邊（賣權）綠線往下＝賣權越來越便宜。</li><li>灰色的是價內那一側，被畫面刻意淡化。</li></ul>'],
    oi: ['未平倉', '還沒結清、仍留在市場上的合約口數。每一口都有一個買方和一個賣方。<ul><li>數字大＝很多人在這個價位押注或防守，常被拿來當「壓力」或「支撐」的參考。</li><li>橘框是目前畫面上買權未平倉最大的履約價。</li><li>未平倉是期交所盤後公布，盤中顯示的是前一個交易日的數字。</li></ul>'],
    vol: ['總量', '當日這個履約價總共成交了多少口。<ul><li>量大＝很多人在交易，進出比較容易。</li><li>量很小的價位，買賣價差通常也很大。</li></ul>'],
    cum: ['累積淨', '用「主動買進的口數 − 主動賣出的口數」估算誰比較積極，「累積」是把之前的盤一起加總。<ul><li>紅色正數＝主動買的人比較多。</li><li>綠色負數＝主動賣的人比較多。</li><li>底色越深代表數字越大。</li><li>各家算法不一定一樣，把它當「力道參考」就好。</li></ul>'],
    net: ['本盤淨', '跟「累積淨」同一個概念，但只算目前這一盤（日盤或夜盤）。<ul><li>用來看「現在這段時間」買方還是賣方比較急。</li></ul>'],
    chg: ['漲跌', '跟前一盤的結算價比，漲或跌了幾點，以及漲跌幅。<ul><li>買權普遍大漲、賣權普遍大跌＝大盤上漲；反過來就是下跌。</li><li>選擇權有槓桿，大盤動一點，權利金的百分比會被放大很多。</li></ul>'],
    px: ['成交價', '大字是最新一筆成交價，單位是「點」，台指選擇權 1 點 = 50 元。<ul><li>小字「買價 / 賣價 · 差」：現在有人願意出多少買、願意多少賣。</li><li>「差」越小越好成交；差很大代表冷門，下單容易吃虧。</li><li>「–」＝當日還沒有成交。</li><li>數字閃紅＝剛剛變貴，閃綠＝剛剛變便宜。</li></ul>'],
    g_iv: ['IV（隱含波動率）', '從權利金反推市場預期的年化波動，越高代表權利金越貴。<ul><li>盤中用買賣中價算，盤後用結算價算。</li><li>「–」＝沒掛價、價差太大、太久沒更新或價格不合理，不硬給數字。</li><li>只看貴不貴，不能判斷漲跌。</li></ul>'],
    g_theta: ['Theta（時間價值流失）', '其他都不變，過一個日曆天權利金少幾點。買方每天付出、賣方每天收到，1 點 = 50 元。越接近結算流失越快。'],
    g_vega: ['Vega', 'IV 上升 1 個百分點，權利金大約多幾點。離到期越遠越大。'],
    g_gamma: ['Gamma', '指數每動 100 點，Delta 會變多少。價平、快到期時最大，代表損益變化會突然加速。'],
    g_delta: ['Delta', '指數漲 1 點，權利金大約變幾點。<ul><li>買權 0～1，賣權 -1～0；價平約 ±0.5。</li><li>例：Delta 0.30，指數漲 100 點，權利金約多 30 點（1,500 元）。</li></ul>'],
    k: ['履約價', '合約約定的指數價位，是整張 T 字的中線。<ul><li>左邊是買權（Call，賭漲）、右邊是賣權（Put，賭跌）。</li><li>黃框那一列最接近目前指數，叫「價平」，會跟著指數移動。</li><li>標 ±500 的線是距離價平 500 點的位置，方便框出主要交易區。</li></ul>'],
  };
  function toATM() { const tr = $('tb').querySelector('tr.atm'); if (!tr) return; const w = $('tqscroll') || $('tbl'); w.scrollTop += tr.getBoundingClientRect().top - w.getBoundingClientRect().top - w.clientHeight / 2 + tr.offsetHeight / 2 }



  /* 籌碼表（影片 Excel 版自動化）：逐履約價 成交/總量/內外盤比/淨流，
     淨流公式同影片 = ((內外盤比-50)/50)×總量；即時由後端快照分類 buy-sell，
     盤後無內外盤資料時顯示總量/未平倉並誠實標示。黃底=量最大列，合成價=K+C-P。 */
  /* 白話判讀＋即時提醒：把淨流翻成一句話，異常時主動跳提醒。
     判讀/提醒邏輯待驗證（⑦準確度），提醒紀錄存 localStorage 供 08:35 驗證。 */
  let chipPrev = null, chipSettingsSynced = false;
  const CHIP_TYPES = [['flip', '翻向'], ['surge', '淨流異常'], ['main', '主力轉移'], ['inout', '內外盤極端']];
  function chipSettings() {
    let d = { enabled: localStorage.getItem('txo.chipAlerts') !== '0', sound: true, types: {} };
    try { const v = JSON.parse(localStorage.getItem('txo.chipAlertSettings') || 'null'); if (v) d = { ...d, ...v, types: v.types || {} } } catch (e) {}
    for (const [t] of CHIP_TYPES) if (d.types[t] == null) d.types[t] = true;
    return d;
  }
  function saveChipSettings(st, sync) {
    localStorage.setItem('txo.chipAlertSettings', JSON.stringify(st));
    localStorage.setItem('txo.chipAlerts', st.enabled ? '1' : '0');
    if (sync !== false) { const b = beBase(); if (b != null) fetch(b + '/api/chip-alerts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(st) }).catch(() => {}) }
  }
  function syncChipSettingsFromBackend() {
    if (chipSettingsSynced) return; chipSettingsSynced = true;
    const b = beBase(); if (b == null) { chipSettingsSynced = false; return; } // 後端之後連上還能再同步
    getJSON(b + '/api/chip-alerts').then(d => { if (d?.settings) saveChipSettings({ ...chipSettings(), ...d.settings }, false) }).catch(() => {});
  }
  function chipVerdict(c, rows, totC, totP) {
    const cp = totC - totP, denom = Math.abs(totC) + Math.abs(totP);
    const ratio = denom ? cp / denom : 0;
    const mood = ratio > 0.15 ? ['資金偏多', '#ff4d4f', '買權那邊主動買的力道明顯大於賣權，短線買方比較急'] :
      ratio < -0.15 ? ['資金偏空', '#35d07f', '賣權那邊主動買（避險/看跌）的力道明顯大於買權，短線賣壓比較重'] :
      ['多空拉扯', '#ffb020', '買權賣權力道差不多，沒有明顯方向，先看價格突破哪邊'];
    let main = null;
    for (const r of rows) for (const sd of ['c', 'p']) {
      const v = r[sd].net; if (v != null && (!main || Math.abs(v) > Math.abs(main.net))) main = { k: r.k, sd, net: v, vol: r[sd].vol || 0 };
    }
    const atmRow = rows.find(r => r.k === c.atm);
    const syn = atmRow && atmRow.c.px != null && atmRow.p.px != null ? atmRow.k + atmRow.c.px - atmRow.p.px : null;
    const synDiff = syn != null && c.underlying?.price != null ? syn - c.underlying.price : null;
    return { cp, ratio, mood, main, syn, synDiff };
  }
  function chipAlerts(c, rows, v) {
    const st = chipSettings(), on = st.enabled;
    const prev = chipPrev;
    chipPrev = { cp: v.cp, mainK: v.main?.k, mainSd: v.main?.sd, at: Date.now() };
    if (!on || !prev || typeof Alerts === 'undefined') return;
    const px = c.underlying?.price;
    const log = (type, text) => { try { const a = JSON.parse(localStorage.getItem('txo.chipAlertLog') || '[]'); a.push({ t: new Date().toISOString(), type, text, px, cp: Math.round(v.cp) }); localStorage.setItem('txo.chipAlertLog', JSON.stringify(a.slice(-200))) } catch (e) {} };
    const fire = (key, type, text, up) => { if (st.types[type] === false) return; if (Alerts.fire('chip:' + key, text, up, { sound: st.sound })) log(type, text) };
    if (Math.abs(prev.cp) > 200 && Math.abs(v.cp) > 200 && Math.sign(prev.cp) !== Math.sign(v.cp))
      fire('flip' + Math.sign(v.cp), 'flip', `⚠ 籌碼翻向：C−P淨流由${prev.cp > 0 ? '偏多' : '偏空'}翻成${v.cp > 0 ? '偏多' : '偏空'}（${s(v.cp)}），代表選擇權資金方向剛剛反轉，先別追原方向`, v.cp > 0);
    if (Math.abs(v.cp) > 500 && Math.abs(v.cp) > Math.abs(prev.cp) * 2)
      fire('surge' + Math.sign(v.cp), 'surge', `⚠ 籌碼淨流異常放大：C−P淨流衝到 ${s(v.cp)}，${v.cp > 0 ? '買權買盤突然湧入，短線偏多力道增強' : '賣權買盤突然湧入，避險/看跌力道增強'}`, v.cp > 0);
    if (v.main && prev.mainK && (v.main.k !== prev.mainK || v.main.sd !== prev.mainSd) && Math.abs(v.main.net) > 300)
      fire('main' + v.main.k + v.main.sd, 'main', `⚠ 主力履約價轉移：現在資金最集中在 ${n(v.main.k)} ${v.main.sd === 'c' ? '買權（賭漲）' : '賣權（賭跌）'}，淨流 ${s(v.main.net)}，這個價位附近容易有支撐/壓力`, v.main.sd === 'c');
    for (const r of rows) for (const sd of ['c', 'p']) {
      const o = r[sd];
      if (o.inout != null && (o.vol || 0) >= 1000 && (o.inout > 80 || o.inout < 20))
        fire(`inout${r.k}${sd}${o.inout > 80 ? 'hi' : 'lo'}`, 'inout', `⚠ ${n(r.k)} ${sd === 'c' ? '買權' : '賣權'}內外盤比 ${n(o.inout, 0)}（量 ${n(o.vol)}）：${o.inout > 80 ? '幾乎都在主動買，有人急著進場' : '幾乎都在主動賣，有人急著出場'}`, o.inout > 80);
    }
  }
  function chipCard(c) {
    const el = $('chipcard'); if (!el) return;
    if (el.contains(document.activeElement) && document.activeElement.tagName === 'INPUT' && document.activeElement.type !== 'checkbox') return;
    const rows = c.rows.filter(r => Math.abs(r.k - c.atm) <= 1500);
    const hasNet = rows.some(r => r.c.net != null || r.p.net != null);
    const maxVol = Math.max(0, ...rows.map(r => Math.max(r.c.vol || 0, r.p.vol || 0)));
    const tot = k => rows.reduce((a, r) => a + (r[k].net || 0), 0);
    const totC = tot('c'), totP = tot('p'), v = chipVerdict(c, rows, totC, totP);
    if (hasNet) chipAlerts(c, rows, v);
    syncChipSettingsFromBackend(); const cst = chipSettings();
    const chipControls = `<div style="margin-top:10px;font-size:15px;line-height:2"><b>籌碼提醒開關</b>（後端監控，頁面沒開也跳 Windows 通知；同條件30分鐘不重複。電腦關機/後端沒開就不會響）<br><label><input type="checkbox" id="chipAlertOn" ${cst.enabled ? 'checked' : ''}> 跳訊息（總開關）</label>　<label><input type="checkbox" id="chipAlertSound" ${cst.sound ? 'checked' : ''}> 聲音（取消勾選＝靜音，只跳訊息不響）</label> <button id="chipAlertTest" type="button">測試通知</button><br>提醒類型：${CHIP_TYPES.map(([t, label]) => `<label><input type="checkbox" class="chipAlertType" data-t="${t}" ${cst.types[t] ? 'checked' : ''}> ${label}</label>`).join('　')}</div>`;
    const verdict = hasNet ? `<div style="border:2px solid ${v.mood[1]};border-radius:12px;padding:14px 16px;margin:10px 0;background:rgba(255,255,255,.04)">
<div style="font-size:30px;font-weight:800;color:${v.mood[1]}">${v.mood[0]}</div>
<p style="font-size:17px;margin:6px 0">${v.mood[2]}。</p>
<div style="display:flex;flex-wrap:wrap;gap:18px;font-size:16px">
<span>C−P 淨流 <b class="${cls(v.cp)}" style="font-size:26px">${s(v.cp)}</b><br><small class="muted">買權力道減賣權力道，正＝偏多、負＝偏空</small></span>
<span>主力壓 <b style="font-size:26px">${v.main ? n(v.main.k) + ' ' + (v.main.sd === 'c' ? '買權' : '賣權') : '–'}</b><br><small class="muted">淨流最大的履約價${v.main ? '（' + s(v.main.net) + '）' : ''}，資金最集中處</small></span>
<span>合成價 <b style="font-size:26px">${v.syn == null ? '–' : n(v.syn, 0)}</b>${v.synDiff == null ? '' : `（比期貨${v.synDiff > 5 ? '貴' : v.synDiff < -5 ? '便宜' : '差不多'} ${s(v.synDiff, 0)}）`}<br><small class="muted">用選擇權價格反推的指數，偏貴＝買權相對熱</small></span>
</div>
${chipControls}
</div>` : `<div style="border:2px solid #ffb020;border-radius:12px;padding:14px 16px;margin:10px 0"><div style="font-size:24px;font-weight:800;color:#ffb020">等即時報價累積中</div><p style="font-size:16px">盤後資料沒有內外盤，判讀要等群益後端盤中累積後自動出現。先看下方總量：量最大的履約價（黃底）就是目前最熱門的價位。</p>${chipControls}</div>`;
    const bar = v2 => v2 == null ? '' : `<span style="display:inline-block;width:64px;height:10px;background:#35d07f;vertical-align:middle"><span style="display:block;height:10px;background:#ff4d4f;width:${Math.max(0, Math.min(100, v2))}%"></span></span> ${n(v2, 1)}`;
    const cell = o => `<td>${n(o.px, 1)}</td><td>${n(o.vol)}</td><td>${bar(o.inout)}</td><td class="${cls(o.net)}" style="font-size:16px;font-weight:700">${o.net == null ? '–' : s(o.net)}</td>`;
    const prevScroll = el.querySelector('[data-chip-scroll]');
    const keepL = prevScroll ? prevScroll.scrollLeft : 0, keepT = prevScroll ? prevScroll.scrollTop : 0;
    el.innerHTML = `<h2>選擇權籌碼表（內外盤淨流・${esc(c.expiry || '')}）</h2><p class="muted">這張看資金主動買賣力道（淨流），與上方 T 字報價表（看價格/未平倉）用途不同、不是重複表。</p>
${verdict}
<p class="muted">怎麼看：<b>淨流</b>紅正＝主動買多、綠負＝主動賣多；<b>內外盤比</b>紅條越長買方越急；<b>黃底</b>＝量最大履約價。${hasNet ? '群益即時估算，後端啟動後累積。' : '目前盤後無內外盤，淨流待即時累積。'}判讀與提醒為待驗證邏輯（⑦準確度），非買賣建議。</p>
<div data-chip-scroll style="overflow:auto"><table style="width:100%;min-width:900px;border-collapse:collapse;font-size:14px;text-align:right">
<thead><tr><th colspan="4" style="color:var(--org)">CALL 買權（賭漲）</th><th>履約價</th><th>合成價</th><th colspan="4" style="color:var(--blu)">PUT 賣權（賭跌）</th></tr>
<tr><th>成交價</th><th>總量</th><th>內外盤比</th><th>淨流</th><th></th><th></th><th>淨流</th><th>內外盤比</th><th>總量</th><th>成交價</th></tr></thead>
<tbody>${rows.map(r => `<tr${Math.max(r.c.vol || 0, r.p.vol || 0) === maxVol && maxVol ? ' style="background:#5a4a00"' : r.k === c.atm ? ' style="outline:2px solid var(--yel)"' : ''}>${cell(r.c)}<td style="font-size:16px;font-weight:700;text-align:center">${n(r.k)}</td><td>${r.c.px != null && r.p.px != null ? n(r.k + r.c.px - r.p.px, 1) : '–'}</td><td class="${cls(r.p.net)}" style="font-size:16px;font-weight:700">${r.p.net == null ? '–' : s(r.p.net)}</td><td>${bar(r.p.inout)}</td><td>${n(r.p.vol)}</td><td>${n(r.p.px, 1)}</td></tr>`).join('')}
<tr style="border-top:2px solid var(--line);font-size:16px;font-weight:700"><td colspan="3">Call 淨流總和</td><td class="${cls(totC)}">${hasNet ? s(totC) : '–'}</td><td colspan="2">C−P 淨多空 ${hasNet ? s(v.cp) : '–'}</td><td class="${cls(totP)}">${hasNet ? s(totP) : '–'}</td><td colspan="3">Put 淨流總和</td></tr>
</tbody></table></div>`;
    const newScroll = el.querySelector('[data-chip-scroll]');
    if (newScroll && (keepL || keepT)) { newScroll.scrollLeft = keepL; newScroll.scrollTop = keepT }
    const upd = () => { const st = chipSettings(); const on = $('chipAlertOn'), so = $('chipAlertSound'); if (on) st.enabled = on.checked; if (so) st.sound = so.checked; document.querySelectorAll('.chipAlertType').forEach(x => st.types[x.dataset.t] = x.checked); saveChipSettings(st) };
    ['chipAlertOn', 'chipAlertSound'].forEach(id => { const x = $(id); if (x) x.onchange = upd });
    document.querySelectorAll('.chipAlertType').forEach(x => x.onchange = upd);
    const tb = $('chipAlertTest'); if (tb) tb.onclick = () => { const b = beBase(); if (b != null) fetch(b + '/api/chip-alerts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ test: true }) }).catch(() => {}); else toast('後端未連上，測試通知要接後端才會跳') };
  }
  let spreadAt = 0, spreadAlerted = {};
  async function spreadCard() {
    const el = $('spreadcard'); if (!el || Date.now() - spreadAt < 10000) return;
    if (el.contains(document.activeElement)) return; // 正在改門檻，不要重建洗掉輸入
    spreadAt = Date.now();
    const warn = +(localStorage.getItem('txo.spreadWarn') || 30), strong = +(localStorage.getItem('txo.spreadStrong') || 50);
    let d = null; const base = beBase();
    if (base != null) { try { d = await getJSON(base + '/api/spread-putcheck') } catch (e) {} }
    if (!d) { el.innerHTML = '<h2>大小微台價差警示＋跌停價以下 Put 檢查</h2><p class="muted">後端未連上，無法取得小台／微台即時價。啟動群益後端後自動顯示。</p>'; return }
    const f = d.spread.futures, pc = d.putcheck;
    const fp = k => f[k].price == null ? '–' : n(f[k].price);
    const pairHtml = d.spread.pairs.map(p0 => { const p = {...p0, level: p0.diff == null ? null : Math.abs(p0.diff) >= strong ? 'strong' : Math.abs(p0.diff) >= warn ? 'warn' : 'normal'};
      const col = p.level === 'strong' ? '#ff4d4f' : p.level === 'warn' ? '#ffb020' : 'var(--mute)';
      if ((p.level === 'warn' || p.level === 'strong') && spreadAlerted[p.pair] !== p.level) {
        spreadAlerted[p.pair] = p.level;
        try { const a = new (window.AudioContext || window.webkitAudioContext)(); const o = a.createOscillator(); o.frequency.value = p.level === 'strong' ? 880 : 660; o.connect(a.destination); o.start(); o.stop(a.currentTime + 0.25) } catch (e) {}
      }
      if (p.level === 'normal') delete spreadAlerted[p.pair];
      return `<span style="margin-right:16px">${esc(p.label)} <b style="font-size:20px;color:${col}">${p.diff == null ? '–' : s(p.diff, 0)}</b> 點${p.level === 'strong' ? ' ⚠強警示' : p.level === 'warn' ? ' 警示' : ''}</span>`;
    }).join('');
    const puts = pc.available ? (pc.puts.length ? pc.puts.map(x => `<span style="margin-right:14px">Put <b>${n(x.k)}</b> 買/賣 ${n(x.bid, 1)}/${n(x.ask, 1)} 成交 ${n(x.px, 1)} 量 ${n(x.vol)}</span>`).join('') : '跌停價以下無 Put 履約價') : esc(pc.reason || '');
    el.innerHTML = `<h2>大小微台價差警示＋跌停價以下 Put 檢查${d.demo ? '（示範）' : ''}</h2>
<p>大台 <b style="font-size:22px">${fp('tx')}</b>　小台 <b style="font-size:22px">${fp('mtx')}</b>　微台 <b style="font-size:22px">${fp('tmf')}</b></p>
<p>${pairHtml}</p>
<p class="muted">門檻：警示 <input id="spWarn" type="number" value="${warn}" style="width:56px"> 點／強警示 <input id="spStrong" type="number" value="${strong}" style="width:56px"> 點（預設 30／50，改完即時生效；同一等級只響一次）</p>
<p>跌停價 <b style="font-size:20px;color:#35d07f">${pc.available ? n(pc.limit_down) : '–'}</b>（昨收 ${pc.available ? n(pc.prev_close) : '–'} × 0.9）以下 Put：${puts}</p>
<p class="muted">${esc(pc.note || '僅次一交易日結算合約此檢查才有意義；賣出 Put 需保證金並受期交所規則約束，非下單建議，只讀不下單。')}</p>`;
    const w = $('spWarn'), st = $('spStrong');
    if (w) w.onchange = () => localStorage.setItem('txo.spreadWarn', w.value);
    if (st) st.onchange = () => localStorage.setItem('txo.spreadStrong', st.value);
  }
  P.tquote = {
    render(first) {
      const c = S.chain;
      $('t').classList.toggle('cmp', S.compact);
      $('modeBtn').textContent = S.compact ? '完整欄位' : '精簡欄位';
      const gb = $('greeksBtn'); if (gb) gb.textContent = greeksOn ? '看成交量欄位' : '看 Greeks';
      const hk = S.compact + '|' + greeksOn; if (headCompact !== hk) { head(); headCompact = hk }
      const rg = +S.cfg.range || 0;
      const rows = rg ? c.rows.filter(r => Math.abs(r.k - c.atm) <= rg * c.step) : c.rows;
      const maxOI = Math.max(0, ...rows.map(r => r.c.oi || 0));
      const tblEl = $('tqscroll') || $('tbl'), keepL = tblEl ? tblEl.scrollLeft : 0, keepT = tblEl ? tblEl.scrollTop : 0;
      $('tb').innerHTML = rows.map(r => row(r, c, maxOI)).join('');
      if (tblEl && !first) { tblEl.scrollLeft = keepL; tblEl.scrollTop = keepT }
      $('foot').textContent = (S.src === 'eod' ? '資料來源：' + (c.source || '期交所盤後資料') + '。「成交價」欄是資料日（見頂欄日期）的結算價，盤中即時報價要接券商 API；「本盤走勢」盤後無資料顯示「–」，不畫隨機假線。' : c.demo ? '目前是示範資料（後端示範報價），不是真實行情。' : S.src === 'relay' ? '資料來源：中繼資料（真報價延遲約數分鐘；瀏覽器未允許區域網路存取或電腦後端沒開）' + (c.oi_date ? '；未平倉為期交所 ' + c.oi_date + ' 盤後資料' : '') + '。' : S.src === 'live' ? '資料來源：' + (c.source || '後端') + (c.oi_date ? '；未平倉為期交所 ' + c.oi_date + ' 盤後資料' : '') + '。' : '目前是示範資料：數字以截圖為起點，每 ' + (S.cfg.ms / 1000) + ' 秒模擬跳動，不是真實行情。') + ' 台指選擇權每 1 點 = 新台幣 ' + c.multiplier + ' 元。白話解釋只是幫你看懂畫面，不是買賣建議。';
      if (greeksOn) { const t = Greeks.table(c, S.src); $('foot').textContent = (!t ? '示範資料不計算 Greeks。' : !t.T ? '離結算不到 30 分鐘或已結算，不計算 Greeks。' : `價平 IV ${t.atm ? n(t.atm * 100, 1) + '%' : '–'}；賣權比買權貴（25Δ 偏斜）${t.skew == null ? '–' : s(t.skew * 100, 1) + ' 個百分點'}，只供看權利金貴賤，不是多空訊號。標的用 ${n(t.F)}（${t.from === 'parity' ? '買賣權報價反推' : '報價不足，暫用台指期'}）。Theta、Vega 單位是點，Gamma 是指數動 100 點的 Delta 變化。`) + ' ' + $('foot').textContent }
      chipCard(c); spreadCard();
      if (first && !S.tqEntered) { S.tqEntered = true; const w = $('tqscroll'); if (w) w.scrollTop = 0; } // 進頁先看頂卡（籌碼表判讀），價平用「回到價平」鈕跳，不自動捲走首屏
      if (S.openK != null && $('sh').classList.contains('on') && !(window.__userInteracting && window.__userInteracting())) { const r = c.rows.find(x => x.k === S.openK); if (r && $('sbody')) $('sbody').innerHTML = rowExplain(r) }
    },
  };

  $('th').addEventListener('click', e => { const th = e.target.closest('th[data-h]'); if (th) open(...H[th.dataset.h]) });
  $('tb').addEventListener('click', e => { const tr = e.target.closest('tr[data-k]'); if (!tr) return; const k = +tr.dataset.k; open(`履約價 ${n(k)} 白話解釋`, rowExplain(S.chain.rows.find(r => r.k === k)), k) });
  $('tb').addEventListener('keydown', e => { if (e.key === 'Enter') { const tr = e.target.closest('tr[data-k]'); tr && tr.click() } });
  $('sub').addEventListener('click', e => {
    if (e.target.id === 'expand') { S.expanded = true; renderAll(false,true) }
    if (e.target.id === 'collapse') { S.expanded = false; renderAll(false,true) }
    if (e.target.id === 'guide') open('新手教學：三分鐘看懂 T 字報價', `
<h4>1. 先找中線</h4><p>中間那一欄是「履約價」，像一把尺。左邊是<b class="r">買權（賭漲）</b>，右邊是<b class="g">賣權（賭跌）</b>，形狀像 T，所以叫 T 字報價。</p>
<h4>2. 再找黃框</h4><p>黃框是最接近目前指數的價位（價平），會跟著指數移動，按「回到價平」可以跳回去。灰掉的格子是「價內」那一側，刻意淡化讓你專心看價外。</p>
<h4>3. 價格怎麼換成錢</h4><p>「成交價」是權利金點數，1 點 = 50 元。例：120 點 ≈ 6,000 元。</p>
<h4>4. 看人氣與力道</h4><ul><li>總量：當日成交多少口。</li><li>未平倉：還留在市場上的口數，橘框是最大的那個。</li><li>累積淨／本盤淨：紅＝主動買多、綠＝主動賣多。</li></ul>
<h4>5. 手機怎麼看</h4><p>手機預設「精簡欄位」，只留未平倉、成交價與漲跌；按「完整欄位」可看全部、左右滑動。點任一列都能看到完整白話說明，還能直接下模擬單。</p>`);
  });
  $('modeBtn').onclick = () => { S.compact = !S.compact; save('txo.compact', S.compact ? '1' : '0'); renderAll(false,true) };
  if ($('greeksBtn')) $('greeksBtn').onclick = () => { greeksOn = !greeksOn; save('txo.tqGreeks', greeksOn ? '1' : '0'); renderAll(false, true) };
  $('atmBtn').onclick = toATM;
})();
