/* ⑨CB逐檔溢價率與事件觀察（本站自行概念版，觀察層、不進燈號）。
   資料 data/cb_premium.json（backtests/cb_premium.py，daily_settle 每日盤後）。
   來源明標：櫃買中心發行清單與每日行情表＋公開資訊觀測站轉換價月檔＋證交所/櫃買個股收盤。 */
(() => {
  let D = null, at = 0, busy = false, q = '', sort = 'prem';
  const f = (v, d = 1) => v == null ? '缺值' : v.toFixed(d);
  const sg = v => v == null ? '缺值' : (v > 0 ? '+' : '') + v.toFixed(1) + '%';
  async function load(cb) {
    if (busy || (D && Date.now() - at < 6e5)) return;
    busy = true;
    try { D = await getJSON('data/cb_premium.json?t=' + Math.floor(Date.now() / 6e5), 10000); at = Date.now(); cb() }
    catch (e) { at = Date.now(); const b = document.getElementById('cbPremium'); if (b && !D) b.innerHTML = '<p class="muted">CB逐檔溢價率資料讀取失敗，稍後會自動再試。</p>' }
    busy = false;
  }
  const row = r => `<tr><td>${esc(r.code)}<br><small>${esc(r.name)}</small></td>
<td class="num">${f(r.stock, 2)}<br><small>${esc(r.issuer)} ${esc(r.issuer_name)}</small></td>
<td class="num">${f(r.cb_price, 2)}${r.traded ? '' : '<br><small>參考價</small>'}</td>
<td class="num">${f(r.conv, 2)}</td><td class="num">${f(r.value, 1)}</td>
<td class="num"><b>${sg(r.prem)}</b></td>
<td class="num">${r.moneyness == null ? '缺值' : (r.moneyness > 0 ? '價內 ' : '價外 ') + Math.abs(r.moneyness).toFixed(1) + '%'}</td>
<td class="num">${r.vol == null ? '缺值' : n(r.vol)}</td>
<td><small>${r.convertible ? '可轉換' : '未到轉換期 ' + esc(r.conv_start || '缺值')}<br>賣回 ${esc(r.put_d || '缺值')}${r.put_d && r.put_d < new Date().toISOString().slice(0,10) ? '（已過）' : ''}${r.put_price ? '（' + r.put_price + '）' : ''}<br>到期 ${esc(r.maturity || '缺值')}・餘額 ${r.outstanding_yi == null ? '缺值' : r.outstanding_yi + '億'}</small></td></tr>`;
  const table = rows => `<div class="scroll"><table class="mini" style="white-space:nowrap"><thead><tr>
<th>CB代號/名稱</th><th>標的股價</th><th>CB市價</th><th>轉換價</th><th>轉換價值</th><th>溢價率</th><th>價內外</th><th>成交張數</th><th>事件/餘額</th></tr></thead>
<tbody>${rows.map(row).join('') || '<tr><td colspan="9">無符合資料</td></tr>'}</tbody></table></div>`;
  function draw(box) {
    if (!D) { box.innerHTML = '<p class="muted">CB逐檔溢價率載入中…</p>'; return }
    const c = D.coverage;
    const all = D.rows.filter(r => r.prem != null &&
      (!q || (r.code + r.name + r.issuer + r.issuer_name).includes(q)));
    const sorted = [...all].sort((a, b) => sort === 'vol' ? (b.vol || 0) - (a.vol || 0)
      : sort === 'premDesc' ? b.prem - a.prem : a.prem - b.prem);
    const ev = D.events.slice().reverse();
    box.innerHTML = `<h3>CB逐檔溢價率與事件觀察（觀察・不進燈號）</h3>
<p style="font-size:17px"><b>目前讀數（${D.d} 盤後）：</b>上櫃中 ${c.listed} 檔，算得出溢價率 ${c.premium} 檔（覆蓋 ${(c.premium / c.listed * 100).toFixed(1)}%，三項資料齊全才算得出）；檔數口徑與下方 CB 溫度不同：這裡是發行清單上櫃中檔數，下方是每日行情表有價格檔數、資料日也可能不同，數字不一致屬正常；中位溢價率 ${D.median_prem}%（${D.d}）${Date.now()-Date.parse(D.d)>2*864e5?'・⚠逐檔資料已逾2天未更新（來源抓取失敗保留舊檔），與CB預警日期不同屬正常、讀數先打折':''}，溢價率低於 5% 的 ${D.low_n} 檔、負溢價 ${D.neg_n} 檔、價內 ${D.in_money_n} 檔。</p>
<ul class="cmp-why">
<li><b>這是什麼、看多久：</b>可轉債（CB）是「債券＋換股票的權利」。轉換價值＝現在把 CB 換成股票值多少（標的股價÷轉換價×100）；溢價率＝CB 市價比轉換價值貴多少。溢價低代表買 CB 跟買股票成本接近、還多一層債券底；溢價高代表主要在買債券、股價要漲很多才跟得上。看的是逐檔中線（數週到數月），不是大盤方向訊號，不進法人燈號。</li>
<li><b>怎麼判讀：</b>先看已可轉換、有成交的低溢價排行，再查公司還款能力與賣回日。負溢價不等於免費套利：申請轉換到股票入帳要好幾天，期間股價會動；未到轉換期的負溢價更不能換，已從排行排除並在表內標示。溢價最高那批多半是深度價外（股價離轉換價很遠），CB 價格靠債券價值撐著，不代表看好。</li>
<li><b>失效/不可用：</b>轉換價用公開資訊觀測站最新月檔（目前 ${D.conv_period} 期，月頻落後約一個月），月中若公司調整轉換價，溢價率會暫時失真；沒成交的 CB 用櫃買參考價（表內標示）；標的股價與 CB 不同日就不算溢價率。TCRI/評等官方清單欄位實測全空，缺值不推測、不做評等欄。</li>
<li><b>事件驗證：</b>低溢價（≤5%且有成交）與量增（成交≥前20日中位3倍且≥100張）事件每日登錄、同檔20日去重，結算後5個交易日與20個交易日 CB 與標的股報酬。快照自 ${D.hist_from} 起累積 ${D.hist_days} 天，樣本還少、只觀察不下結論；滿 20 次事件再評分級。</li>
<li><b>資料來源（明標）：</b>${esc(D.source)}。覆蓋明細：CB價格 ${c.cb_price}/${c.listed}、現行轉換價 ${c.conv}/${c.listed}、標的股同日收盤 ${c.stock_same_day}/${c.listed}。缺的欄位顯示缺值，不用發行時轉換價冒充現行轉換價。</li>
</ul>
<h4>溢價最低排行（已可轉換且當日有成交，前15）</h4>${table(D.lowest)}
<h4>溢價最高排行（已可轉換且當日有成交，前15）</h4>${table(D.highest)}
<div class="seg" style="display:flex;gap:8px;flex-wrap:wrap;margin:10px 0">
<input id="cbPremQ" type="search" placeholder="搜尋代號/名稱/標的" value="${esc(q)}" style="font-size:16px;padding:7px 9px;background:#151012;border:1px solid var(--line);border-radius:8px;color:var(--ink)">
<button type="button" data-cbps="prem">溢價低→高</button>
<button type="button" data-cbps="premDesc">溢價高→低</button>
<button type="button" data-cbps="vol">成交量大→小</button>
<span class="muted">全部 ${sorted.length} 檔（顯示前60）</span></div>
${table(sorted.slice(0, 60))}
${ev.length ? `<details><summary style="cursor:pointer;padding:8px 0">事件登錄與結算（最近 ${ev.length} 筆）</summary>
<div class="scroll"><table class="mini" style="white-space:nowrap"><thead><tr><th>日期</th><th>代號/名稱</th><th>事件</th><th>溢價率</th><th>成交張數</th><th>後5日 CB/標的</th><th>後20日 CB/標的</th></tr></thead><tbody>
${ev.map(e => `<tr><td>${e.d}</td><td>${esc(e.code)} ${esc(e.name)}</td><td>${e.kind === 'low_prem' ? '低溢價' : '量增'}</td><td class="num">${sg(e.prem)}</td><td class="num">${n(e.vol)}</td><td class="num">${sg(e.cb5)} / ${sg(e.stock5)}</td><td class="num">${sg(e.cb20)} / ${sg(e.stock20)}</td></tr>`).join('')}
</tbody></table></div></details>` : ''}`;
    const inp = box.querySelector('#cbPremQ');
    inp.oninput = () => { q = inp.value.trim(); const pos = inp.selectionStart; draw(box);
      const n2 = box.querySelector('#cbPremQ'); n2.focus(); n2.setSelectionRange(pos, pos) };
    box.querySelectorAll('[data-cbps]').forEach(b => b.onclick = () => { sort = b.dataset.cbps; draw(box) });
  }
  window.CBPremium = { mount(el) { const b = el.querySelector('#cbPremium'); if (!b) return; draw(b);
      load(() => { const x = document.getElementById('cbPremium'); if (x) draw(x) }) },
    tick() { load(() => { const x = document.getElementById('cbPremium'); if (x) draw(x) }) } };
})();
