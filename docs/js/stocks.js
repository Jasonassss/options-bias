/* ⑥ 個股：族群熱力圖、今日漲什麼族群、個股排行、強勢股（盤後資料 data/stocks.json） */
const Stocks = (() => {
  let D = null, loading = false, selSector = null, rankKind = 'gainers';
  const RANKN = { gainers: '漲幅榜', losers: '跌幅榜', value: '成交金額榜', volume: '成交量榜' };
  async function load() {
    if (D || loading) return;
    loading = true;
    try { D = await getJSON('data/stocks.json?t=' + Math.floor(Date.now() / 600000), 8000) }
    catch (e) { D = { err: true } }
    loading = false;
    if (S.route === 'stocks') renderAll(true);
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
    <td><b>${n(r[4], r[4] < 100 ? 2 : 1)}</b></td>
    <td class="${cls(r[5])}"><b>${s(r[5], 2)}%</b></td>
    <td>${yi(r[6])}</td><td>${lots(r[7])}</td></tr>`;
  const stockTable = rows => `<div class="scroll"><table class="dt stk"><thead><tr>
    <th class="tl">個股</th><th>收盤</th><th>漲跌幅</th><th>成交金額</th><th>成交量</th></tr></thead>
    <tbody>${rows.map(stockRow).join('') || '<tr><td class="tl" colspan="5">沒有符合的個股</td></tr>'}</tbody></table></div>`;

  function page(el) {
    load();
    if (!D) { el.innerHTML = '<p class="empty">載入個股資料中…</p>'; return }
    if (D.err) { el.innerHTML = '<p class="empty">個股資料暫缺（產生器還沒跑出 stocks.json），其他分頁不受影響。</p>'; return }
    const b = D.breadth;
    const secs = D.sectors;
    const byPct = [...secs].sort((a, b2) => b2.pct - a.pct);
    const boxes = treemap(heatWeight(secs));
    if (!selSector || !secs.find(s2 => s2.name === selSector)) selSector = byPct[0]?.name;
    const sel = secs.find(s2 => s2.name === selSector);
    const liveNote = S.src === 'live'
      ? '群益即時已連上，但個股族群資料仍是盤後彙總（即時個股行情未串接）。'
      : '盤後資料，非即時；群益後端連上後台指期會切即時，個股族群仍以盤後為準。';
    el.innerHTML = `<section class="hero"><h1>個股：${esc(D.date)} 漲什麼族群？</h1>
<p>全市場 <b class="num">${n(b.n)}</b> 檔普通股（上市＋上櫃），上漲 <b class="r">${n(b.up)}</b> 家、下跌 <b class="g">${n(b.dn)}</b> 家、平盤 ${n(b.flat)} 家；漲停附近 <b class="r">${n(b.lu)}</b> 家、跌停附近 <b class="g">${n(b.ld)}</b> 家；總成交金額 <b class="num">${yi(b.val)}</b>。${liveNote}</p></section>

<section class="sec"><h2>族群熱力圖 <small class="muted">方塊大小＝成交金額，顏色＝族群漲跌幅（金額加權），點方塊看個股</small></h2>
<div class="heat" role="list" aria-label="族群熱力圖">${boxes.map(x => {
      const s2 = x.item.s, area = x.w * x.h;
      // 字級依方塊寬高縮放（cqw＝熱力圖寬的百分比），小方塊縮字但名稱＋漲跌幅永遠顯示
      const fs = Math.max(1.0, Math.min(2.4, x.w * 0.9 / Math.max(s2.name.length, 4.5), x.h * 0.40));
      const big = area > 260, mid = area > 70;
      return `<button class="heatbox${s2.name === selSector ? ' sel' : ''}" data-sec="${esc(s2.name)}" role="listitem"
        style="left:${x.x}%;top:${x.y}%;width:${x.w}%;height:${x.h}%;background:${heat(s2.pct)};font-size:${fs}cqw"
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

<section class="sec"><h2>今日漲什麼族群 <small class="muted">族群漲跌幅排行（成交金額加權）</small></h2>
<div class="cols">
<div><h3 class="cyc">漲幅前段</h3>${byPct.slice(0, 8).map(s2 => secRow(s2)).join('')}</div>
<div><h3 class="cyc">跌幅前段</h3>${byPct.slice(-8).reverse().map(s2 => secRow(s2)).join('')}</div>
</div></section>

<section class="sec"><h2>個股排行</h2>
<div class="seg">${Object.entries(RANKN).map(([k, t]) =>
      `<button data-rank="${k}" class="${rankKind === k ? 'on' : ''}">${t}</button>`).join('')}</div>
${stockTable(D.rank[rankKind] || [])}
<p class="muted">漲跌幅榜可能出現超過 10%：新上市櫃股票前 5 個交易日沒有漲跌幅限制，屬正常現象，不要當成一般漲停追。</p></section>

<section class="sec"><h2>強勢股 <small class="muted">條件寫在標題，盤後快照</small></h2>
<h3 class="cyc">漲停／接近漲停（漲幅 ≥ 9.4%，共 ${n(b.lu)} 家，依成交金額）</h3>
${stockTable(D.strong.limit_up.slice(0, 20))}
<h3 class="cyc">接近漲停但未鎖（漲幅 7%～9.4%）</h3>
${stockTable(D.strong.near_limit.slice(0, 15))}
${D.strong.limit_down.length ? `<h3 class="cyc">跌停／接近跌停（跌幅 ≥ 9.4%，共 ${n(b.ld)} 家）</h3>${stockTable(D.strong.limit_down.slice(0, 15))}` : ''}
<p class="muted">創近期新高需要歷史價格資料，目前資料源只給當日收盤，這項先不做、不編造。強勢股清單只是盤後整理，不是買賣建議；漲停股隔日開高追價風險通常很高。</p></section>
<p class="muted">資料：${esc(D.source)}，資料日 ${esc(D.date)}（週末/假日顯示最近交易日）。只含普通股，不含 ETF、權證。白話說明只是幫你看懂，不是買賣建議。</p>`;
    el.querySelectorAll('[data-sec]').forEach(btn => btn.onclick = () => { selSector = btn.dataset.sec; page(el) });
    el.querySelectorAll('[data-rank]').forEach(btn => btn.onclick = () => { rankKind = btn.dataset.rank; page(el) });
  }
  const secRow = s2 => `<button class="secrow" data-sec="${esc(s2.name)}">
    <b>${esc(s2.name)}</b><span class="${cls(s2.pct)}"><b>${s(s2.pct, 2)}%</b></span>
    <small>成交 ${yi(s2.val)}・漲 ${s2.up}／跌 ${s2.dn}／平 ${s2.flat}${s2.lu ? `・漲停 ${s2.lu}` : ''}${s2.ld ? `・跌停 ${s2.ld}` : ''}</small></button>`;

  X['page-stocks'] = ['個股怎麼看', '<ul><li>熱力圖：方塊越大代表該族群今天成交金額越大，紅色漲、綠色跌，先看大方塊的顏色就知道今天錢往哪去。</li><li>點任一族群方塊或排行列，下方會列出該族群成交金額最大的個股。</li><li>族群漲跌幅用成交金額加權，權值股一句話就能決定族群顏色；家數（漲幾家跌幾家）看排行右邊。</li><li>這是盤後資料，週末顯示最近交易日，不是即時報價。</li></ul>'];
  P.stocks = { render: page };
  return { load };
})();
