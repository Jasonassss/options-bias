/* 融資增減排行＋八大行庫買賣超（觀察卡，不進燈號）
   放在總覽「籌碼：三大法人台指期淨部位」正下方相鄰位置。
   資料：docs/data/margin8.json，每日 21:57 排程與主聊天回報同源更新。
   融資口徑：證交所 MI_MARGN（上市，ALL 含 ETF）＋櫃買中心（上櫃）。
   八大行庫口徑：八家公股券商上市＋上櫃含 ETF（CubeLV 日報彙整），與玩股網口徑不同、不混用。 */
const Margin8 = (() => {
  let D = null, loading = false, loadedAt = 0;
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const f2 = v => v == null ? '–' : (v > 0 ? '+' : '') + v.toFixed(2);
  const fi = v => v == null ? '–' : (v > 0 ? '+' : '') + Math.round(v).toLocaleString('en-US');
  const cls = v => v > 0 ? 'r' : v < 0 ? 'g' : ''; // 全站紅漲綠跌 class 是 r/g；up/dn 只有 .bd.up 有定義，單用會全白
  const arrow = v => v > 0 ? '▲' : v < 0 ? '▼' : '■';

  function load() {
    if (loading) return;
    if (D && Date.now() - loadedAt < 600000) return; // 長開頁面每 10 分鐘重抓，不永遠停在開頁那份
    loading = true;
    fetch('data/margin8.json?v=' + Math.floor(Date.now() / 60000))
      .then(r => r.ok ? r.json() : Promise.reject(r.status))
      .then(j => { D = j; loadedAt = Date.now(); })
      .catch(() => { if (!D) D = { history: {} }; loadedAt = Date.now() - 540000; }) // 失敗 60 秒後再試
      .finally(() => { loading = false; const el = document.getElementById('margin8-cards'); if (el && rows().length && el.textContent.includes('資料載入中')) el.outerHTML = cards(); }); // fetch完立刻換上真卡，不等每分鐘重繪（2026-12-30檢測）
  }

  function rows() {
    const h = (D && D.history) || {};
    return Object.keys(h).sort().map(d => ({ d, ...h[d] }));
  }

  /* ---- 融資：對行情判斷（依每日數字動態組文，非固定句） ---- */
  function marginJudge(rs) {
    const L = rs[rs.length - 1], tw = L.margin_twse || {}, tp = L.margin_tpex || {};
    const tot = L.margin_total_change_yi;
    const last5 = rs.slice(-5), sum5 = last5.reduce((a, r) => a + (r.margin_total_change_yi || 0), 0);
    const lotsCh = (tw.lots_change || 0) + (tp.lots_change || 0);
    // 反1/正2 要看增減排行「合計淨額」：同一天可能一檔反1增加、另一檔反1減少更多，
    // 只看增加榜有沒有反1會把淨方向講反（2026-12-21：富邦反1 +4,010、國泰反1 -8,559，淨減）。
    const rankAll = [...(L.margin_twse_top_inc || []), ...(L.margin_twse_top_dec || [])];
    const netOf = re => rankAll.filter(x => re.test(x[1])).reduce((a, x) => a + (x[2] || 0), 0);
    const hasBear = rankAll.some(x => /反1/.test(x[1])), hasBull = rankAll.some(x => /正2/.test(x[1]));
    const bearNet = netOf(/反1/), bullNet = netOf(/正2/);
    let stance, why;
    if (tot >= 60 && lotsCh > 20000) { stance = '偏熱・追價槓桿升溫'; why = '金額與張數同步大增，散戶全面借錢追價，短線回檔時融資賣壓會放大跌幅，追高風險升高'; }
    else if (tot <= -60 && lotsCh < -20000) { stance = '清洗中・槓桿快速退場'; why = '金額與張數同步大減，散戶被迫或主動降槓桿，跌勢中是斷頭賣壓、跌勢尾聲則是籌碼變乾淨，要配合指數是否止跌看'; }
    else if (tot > 0 && tw.lots_change < 0) { stance = '中性・未全面追價'; why = '上市金額增加但張數減少，錢集中在高價股、不是散戶全面進場，槓桿溫度還沒失控'; }
    else if (tot > 0 && tot < 30 && lotsCh > 20000) { stance = '中性・張數大增金額小增'; why = '張數大增但金額只小增，錢主要進低價 ETF（反1／正2 兩邊押），不是高價股全面追價，槓桿溫度未失控、但押方向的部位變多'; }
    else if (tot < 0 && lotsCh > 20000) { stance = '金額退場・張數押注'; why = '融資金額減少但張數大增，個股融資在退場、錢轉進低價 ETF 押方向（反1避險／正2押反彈），不是散戶全面追價；槓桿沒消失、是換了形狀，方向翻邊時回補會放大波動'; }
    else if (tot > 0) { stance = '中性偏熱'; why = '融資溫和增加，散戶有進場意願但還不到全面追價，回檔支撐與賣壓同時存在'; }
    else if (tot < 0) { stance = '中性偏冷'; why = '融資溫和減少，散戶偏保守，少了追價燃料、也少了斷頭賣壓'; }
    else { stance = '中性'; why = '融資幾乎沒變，散戶槓桿沒有方向'; }
    const etf = hasBear && hasBull && bearNet > 0 && bullNet < 0 ? `排行內反1融資合計淨增 ${fi(bearNet)} 張、正2合計淨減 ${fi(bullNet)} 張（僅排行內檔數），散戶押跌／避險的比押漲的多；這種一面倒押跌若指數續漲，容易被軋空推升。`
      : hasBear && hasBull && bearNet < 0 && bullNet < 0 ? `排行內反1融資合計淨減 ${fi(bearNet)} 張、正2合計淨減 ${fi(bullNet)} 張（僅排行內檔數），是兩邊槓桿都在退場、${Math.abs(bullNet) > Math.abs(bearNet) ? '正2退得更多，押漲槓桿先撤' : '反1退得更多，押跌先回補'}，不是押跌增加、不要解讀成軋空燃料變多。`
      : hasBear && hasBull && bearNet > 0 && bullNet > 0 ? `排行內反1融資合計淨增 ${fi(bearNet)} 張、正2合計淨增 ${fi(bullNet)} 張（僅排行內檔數），散戶兩邊槓桿同時加碼、${bearNet > bullNet ? '押跌／避險比押漲多' : '押漲比押跌多'}；方向一面倒翻邊時，輸的那邊回補會放大波動。`
      : hasBull && bullNet > 0 ? `排行內正2融資合計淨增 ${fi(bullNet)} 張（僅排行內檔數），散戶借錢押漲槓桿，漲勢順風但回檔殺傷力也大。`
      : hasBear && bearNet > 0 ? `排行內反1融資合計淨增 ${fi(bearNet)} 張（僅排行內檔數），有散戶借錢押跌／避險，留意軋空燃料。`
      : hasBear && bearNet < 0 ? `排行內反1融資合計淨減 ${fi(bearNet)} 張（僅排行內檔數），押跌／避險在退場回補，軋空燃料減少。` : '';
    return `<p><b>對行情判斷（${stance}，看日頻、約 1～5 日）：</b>${L.d.slice(5)} 上市＋上櫃融資合計 ${arrow(tot)}${f2(tot)} 億、近 ${last5.length} 日累計 ${f2(sum5)} 億。${why}。${etf}</p>
<p><b>什麼情況改變判斷：</b>融資連續大增（單日合計 +60 億以上且張數同步大增）轉「追價過熱、不追高」；連續大減且指數止跌轉「清洗近尾聲、分批留意」；反1／正2 排行方向翻邊，代表散戶押注方向翻轉，要重新評估軋空／殺多燃料。單日數字不改大方向，要看連續性。</p>`;
  }

  /* ---- 八大行庫：對行情判斷 ---- */
  function banksJudge(rs) {
    const L = rs[rs.length - 1], b = L.eight_banks || {}, tot = L.eight_banks_total_yi;
    const last5 = rs.slice(-5), sum5 = last5.reduce((a, r) => a + (r.eight_banks_total_yi || 0), 0);
    const by = b.by_bank_yi || {}, vals = Object.values(by);
    const allSell = vals.length === 8 && vals.every(v => v < 0), allBuy = vals.length === 8 && vals.every(v => v > 0);
    let stance, why;
    if (tot <= -100) { stance = '大賣超・逢高調節'; why = '公股通路大舉回收銀彈，常見於大漲日逢高調節，不等於看空，但短線少了公股買盤支撐、追高要更小心'; }
    else if (tot >= 100) { stance = '大買超・承接穩盤'; why = '公股通路大舉買進，常見於大跌日承接穩盤，短線有支撐意味，但要看是不是連續買、不是一日行情'; }
    else if (tot < -30) { stance = '賣超・調節'; why = '公股偏賣方，漲多回收或降低部位，短線支撐力道減弱'; }
    else if (tot > 30) { stance = '買超・偏承接'; why = '公股偏買方，對短線行情有支撐意味'; }
    else { stance = '中性'; why = '買賣接近平衡，公股沒有明顯方向'; }
    const sync = allSell ? '八家全數賣超，調節是同步的、不是單一家動作。' : allBuy ? '八家全數買超，承接是同步的。' : '';
    const trend = sum5 <= -100 ? `近 ${last5.length} 日累計賣超 ${f2(sum5)} 億，調節不是只有一天。`
      : sum5 >= 100 ? `近 ${last5.length} 日累計買超 ${f2(sum5)} 億，承接有連續性。`
      : `近 ${last5.length} 日累計 ${f2(sum5)} 億，方向還沒連成趨勢。`;
    return `<p><b>對行情判斷（${stance}，看日頻、約 1～5 日）：</b>${L.d.slice(5)} 八大行庫合計 ${arrow(tot)}${f2(tot)} 億。${why}。${sync}${trend}</p>
<p><b>什麼情況改變判斷：</b>大跌日轉大買超（+100 億以上）＝承接穩盤訊號轉強；大漲日連續大賣超＝調節未結束、追高降溫；買賣超縮回 ±30 億內＝回到中性。注意：這是公股券商通路進出、含一般客戶委託，不等於政府基金實際進出，只能當輔助觀察。</p>`;
  }

  function rankList(arr) {
    if (!arr || !arr.length) return '<span class="muted">無排行資料</span>';
    return arr.map(x => `${esc(x[1])} ${esc(x[0])}${x[3] ? '（ETF）' : ''} <b class="${cls(x[2])}">${fi(x[2])} 張</b>`).join('；');
  }

  function cards() {
    load();
    const rs = rows();
    if (!rs.length) return `<section class="sec" id="margin8-cards"><h2>融資增減＋八大行庫買賣超（盤後籌碼）</h2><p class="muted">資料載入中…（每日 21:57 更新，融資晚間才公布）</p></section>`;
    // 融資與八大分開取最新（2026-12-23：同站日期不一致根因是 updated 寫了新日期、history 卻沒新列；
    // 現在兩邊各標自己的資料日，缺的那邊明講未更新，不拿舊值冒充同日）
    const mRs = rs.filter(r => r.margin_twse || r.margin_tpex);
    const bRs = rs.filter(r => r.eight_banks_total_yi != null);
    const L = mRs[mRs.length - 1] || rs[rs.length - 1];
    const BL = bRs[bRs.length - 1] || L;
    const tw = L.margin_twse || {}, tp = L.margin_tpex || {}, b = BL.eight_banks || {};
    const totBal = (tw.balance_yi || 0) + (tp.balance_yi || 0);
    const last5 = mRs.slice(-5), blast5 = bRs.slice(-5);
    const m5 = last5.map(r => `${r.d.slice(5)} <b class="${cls(r.margin_total_change_yi)}">${f2(r.margin_total_change_yi)}</b>`).join('　');
    const b5 = blast5.map(r => `${r.d.slice(5)} <b class="${cls(r.eight_banks_total_yi)}">${f2(r.eight_banks_total_yi)}</b>`).join('　');
    const syncNote = L.d !== BL.d ? `<p class="warn">⚠ 融資資料日 ${L.d}、八大行庫資料日 ${BL.d}，兩邊更新時間不同（融資晚間公布、八大 19:40 出刊），不要把兩邊當同一天對照；管線更新後自動同日。</p>` : '';
    const byBank = Object.entries(b.by_bank_yi || {}).sort((a, c) => a[1] - c[1])
      .map(([k, v]) => `${esc(k)} <b class="${cls(v)}">${f2(v)}</b>`).join('　');
    return `<div id="margin8-cards" style="display:grid;gap:12px">
<section class="sec"><h2>融資增減排行（散戶槓桿溫度・${L.d}）</h2>
<p><b>做什麼用：</b>看散戶借錢買股的槓桿溫度。<b>看多久：</b>日頻盤後公布，判斷約 1～5 日短線。金額增但張數減＝錢集中高價股、未全面追價；反1／正2 進排行＝散戶押方向極端、容易被軋。</p>
<div class="scroll"><table class="dt"><thead><tr><th>市場</th><th>融資餘額（億）</th><th>增減（億）</th><th>張數增減</th></tr></thead><tbody>
<tr><td>上市（含 ETF）</td><td>${tw.balance_yi?.toLocaleString('en-US',{minimumFractionDigits:2}) ?? '–'}</td><td class="${cls(tw.change_yi)}"><b>${arrow(tw.change_yi)}${f2(tw.change_yi)}</b></td><td class="${cls(tw.lots_change)}">${fi(tw.lots_change)}</td></tr>
<tr><td>上櫃${tp.balance_yi == null ? '（未更新）' : ''}</td><td>${tp.balance_yi?.toLocaleString('en-US',{minimumFractionDigits:2}) ?? '–'}</td><td class="${cls(tp.change_yi)}"><b>${arrow(tp.change_yi)}${f2(tp.change_yi)}</b></td><td class="${cls(tp.lots_change)}">${fi(tp.lots_change)}</td></tr>
<tr><td><b>合計</b></td><td><b>${totBal.toLocaleString('en-US',{minimumFractionDigits:2})}</b></td><td class="${cls(L.margin_total_change_yi)}"><b>${arrow(L.margin_total_change_yi)}${f2(L.margin_total_change_yi)}</b></td><td class="${cls((tw.lots_change || 0) + (tp.lots_change || 0))}">${fi((tw.lots_change || 0) + (tp.lots_change || 0))}</td></tr>
</tbody></table></div>
<p><b>上市融資增加前5：</b>${rankList(L.margin_twse_top_inc)}<br><b>上市融資減少前5：</b>${rankList(L.margin_twse_top_dec)}</p>
<p><b>近 ${last5.length} 日合計增減（億）：</b>${m5}</p>
${marginJudge(mRs.length ? mRs : rs)}
<p class="muted">資料：證交所 MI_MARGN（上市 ALL 口徑含 ETF，ETF 算在融資統計內，排行冠軍常是反1／正2）＋櫃買中心融資融券餘額；增減以同表前日餘額定案值計算。每日 21:57 更新。觀察卡，不進燈號。</p></section>
<section class="sec"><h2>八大行庫買賣超（公股調節／承接・${BL.d}）</h2>${syncNote}
<p><b>做什麼用：</b>看公股行庫券商通路進出，市場拿來猜政府基金穩盤或逢高調節。<b>看多久：</b>日頻，判斷約 1～5 日。大漲日大賣超多是逢高回收銀彈、不必然看空；大跌日大買超是承接穩盤訊號。</p>
<p style="font-size:20px"><b class="${cls(BL.eight_banks_total_yi)}">合計 ${arrow(BL.eight_banks_total_yi)}${f2(BL.eight_banks_total_yi)} 億</b>　上市 ${f2(b.twse_yi)} 億　上櫃 ${f2(b.tpex_yi)} 億${b.twse_yi != null && b.tpex_yi != null && Math.abs(BL.eight_banks_total_yi - b.twse_yi - b.tpex_yi) > 0.005 ? '<small class="muted">（合計與上市＋上櫃差 ' + Math.abs(BL.eight_banks_total_yi - b.twse_yi - b.tpex_yi).toFixed(2) + ' 億，是各項四捨五入差）</small>' : ''}</p>
${byBank ? `<p><b>各行庫（億）：</b>${byBank}</p>` : ''}
${(b.top_buy || []).length ? `<p><b>買超最多：</b>${b.top_buy.map(esc).join('；')}　<b>賣超最多：</b>${(b.top_sell || []).map(esc).join('；')}</p>` : ''}
<p><b>近 ${blast5.length} 日合計（億）：</b>${b5}</p>
${banksJudge(bRs.length ? bRs : rs)}
<p class="muted">口徑：八家公股券商（臺銀1040／土銀1030／合庫1020／第一5380／華南9300／彰銀1230／兆豐7000／台企銀1110）上市＋上櫃含 ETF、興櫃不列，CubeLV 八大行庫日報彙整（原始資料證交所＋櫃買中心）；與玩股網同名圖口徑不同、數字不可混用。每日 21:57 更新。觀察卡，不進燈號。</p></section>
</div>`;
  }

  return { cards };
})();
