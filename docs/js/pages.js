/* 其他分頁：總覽、K 線、交易計畫、期貨籌碼、Gamma、期權籌碼／莊家／C-P 曲線、訊號驗證、帳戶 */
(() => {
  const FUT = [['TX', '台指期（大台）', 200], ['MTX', '小台指', 50], ['TMF', '微台指', 10]];
  const flagTxt = f => !f ? '' : f === 'taifex' ? '期交所公開資料（每天盤後更新）' : f.startsWith('snapshot') ? `期交所資料快照（${f.slice(9, 19)}，接上後端後會每天自動更新）` : f.startsWith('demo') ? '示範資料' + (f.includes('累積') ? f.slice(4) : '') : f;
  const srcNote = (...keys) => `<p class="muted">資料：${keys.map(k => flagTxt(S.market?.flags?.[k])).filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join('、') || '示範資料'}。白話說明只是幫你看懂，不是買賣建議。</p>`;
  const U = () => S.chain.underlying.price;
  const params = () => { const p = {}; for (const r of Calc.RULES) for (const [k, , d] of r.params) p[k] = +(S.params[k] ?? d); return p };
  const dirTxt = v => v > 0 ? '<span class="bd up">偏多</span>' : v < 0 ? '<span class="bd dn">偏空</span>' : '<span class="bd">觀望</span>';
  const daysLeft = () => Calc.daysTo(S.chain.expiry_date); // 真實倒數，不用 yearsTo 的 0.5 天下限
  const kpi = (x, label, val, sub, c = '') => `<button class="kpi" data-x="${x}"><span>${label}</span><b class="${c}">${val}</b><small>${sub}</small></button>`;

  /* ================= ① 總覽 ================= */
  function ruleNow() {
    const k = S.market?.kline || [], p = params();
    return Calc.RULES.filter(r => r.id !== 'hold').map(r => { const pos = r.pos(k, p, S.market || {});
      const na = (r.id === 'fx' && !(S.market?.inst_fut || []).length) || (r.id === 'pcr' && !(S.market?.pcr || []).length);
      return { r, now: pos[pos.length - 1] || 0, na }; });
  }
  function overview() {
    const c = S.chain, sum = Calc.oiSummary(c), mp = Calc.maxPain(c), m = S.market || {};
    const u = U(), ch = c.underlying.change, inst = m.inst_fut || [], fl = inst[inst.length - 1], fp = inst[inst.length - 2];
    const pcrM = (m.pcr || []).slice(-1)[0];
    const pcr = pcrM?.oi ?? sum.pcr;   // 優先用期交所公布的全市場 P/C
    const dl = daysLeft();
    const hasFlow = c.rows.some(r => r.c.cum != null || r.p.cum != null); // 盤後 cum 全 null 時 cN/pN=0 是「無資料」不是「雙方差不多」
    const flowBias = sum.cN - sum.pN;
    const mpBias = mp.k == null ? 0 : u > mp.k + 150 ? -1 : u < mp.k - 150 ? 1 : 0;
    const pp = params(), wk = d => `約${Math.round(d / 5 * 10) / 10}週`;
    // 每個訊號看的週期長度不一樣，必須逐個講清楚（使用者要求），不能只寫總票數
    const sigMeta = {
      ma: { period: `看最近${pp.ma2}個交易日（${wk(pp.ma2)}）`, how: `算法：最近${pp.ma1}日收盤平均和最近${pp.ma2}日收盤平均比，短的在上面偏多、下面偏空。盤中先拿現在價格當今天收盤暫算，收盤後才定版。` },
      brk: { period: `看最近${pp.brk}個交易日（${wk(pp.brk)}）`, how: `算法：收盤高過前${pp.brk}日最高價偏多、低過前${pp.brk}日最低價偏空；之後反向跌破前${pp.ext}日最低價（或站上前${pp.ext}日最高價）就改觀望。盤中先拿現在價格當今天收盤暫算。` },
      fx: { period: `看最近${pp.fdays}個交易日的變化（${wk(pp.fdays)}）`, how: `算法：最新盤後公布的外資台指期淨部位，和${pp.fdays}個交易日前比，增加偏多、減少偏空。盤後才公布，盤中看到的是上一個交易日的數字。` },
      pcr: { period: '看最新一個交易日的盤後值（不是幾天平均）', how: `算法：全市場賣權未平倉÷買權未平倉×100%，≥${pp.pcrHi}%偏多、≤${pp.pcrLo}%偏空、中間觀望。未平倉是還沒結清的部位，盤後更新。` },
    };
    const sigs = [
      ...ruleNow().map(({ r, now, na }) => ({ name: r.name, v: now, na, period: sigMeta[r.id]?.period || '', why: sigMeta[r.id]?.how || r.plain })),
      { name: '選擇權主動買賣', v: hasFlow ? Math.sign(flowBias) : 0, na: !hasFlow, period: '看今天到現在（當日累積）', why: hasFlow ? `買權累積淨 ${s(sum.cN)}、賣權累積淨 ${s(sum.pN)}：${flowBias > 0 ? '主動買買權的人比較多，市場偏向追漲' : flowBias < 0 ? '主動買賣權的人比較多，市場偏向避險或看跌' : '雙方差不多'}。算法：把今天後端累積到的主動買賣淨口數，買權總和和賣權總和比，買權那邊大偏多、賣權那邊大偏空；後端沒開的那段累積不到。` : '無資料：目前是盤後資料、沒有後端累積的主動買賣淨口數，這張不投票（不是多空打平）。接上群益後端盤中累積後才會出現。' },
      { name: '最大痛點拉力', v: mpBias, period: `看到這組選擇權結算為止（還剩${dl < 1 ? n(dl * 24, 1) + '小時' : n(dl, 1) + '天'}）`, why: mp.k == null ? '沒有未平倉資料，算不出來。' : `指數 ${n(u)}，最大痛點 ${n(mp.k)}，相差 ${s(u - mp.k)} 點。算法：用目前這組各履約價未平倉算出最大痛點（結算在哪買方拿回最少），指數高過它150點以上投偏空、低過它150點以上投偏多、相差150點內觀望。有一種說法是結算前價格容易被拉向最大痛點，僅供參考。` },
    ];
    const bull = sigs.filter(x => x.v > 0).length, bear = sigs.filter(x => x.v < 0).length;
    // 盤後資料不是今天時不要寫「今天漲/跌」，標明資料日期（週末看週五資料最容易誤會）
    const sessLbl = quoteSession(c); // 盤後檔標「日期 日盤收盤」，不用現在時間硬標夜盤
    const dayLbl = sessLbl.includes('日盤收盤') && c.data_date && c.data_date !== todayISO() ? c.data_date.slice(5).replace('-', '/') : S.mode === 'live' || S.mode === 'relay' ? (sessLbl.includes('夜盤') ? '夜盤' : '今天') : !c.data_date || c.data_date === todayISO() ? '今天' : c.data_date.slice(5).replace('-', '/'); // 盤前看昨收不可寫今天漲（2026-12-30） // 中繼/即時漲跌是夜盤對昨結算，data_date是盤後基準日不可拿來標日期
    const pct = c.underlying.pct ?? (ch != null && u - ch > 0 ? ch / (u - ch) * 100 : null);
    const head = `${esc(c.underlying.name || '台指期')}・${sessLbl} ${n(u)}${ch == null ? '，漲跌暫無資料' : `，${dayLbl}${ch >= 0 ? '漲' : '跌'} ${n(Math.abs(ch))} 點<span style="white-space:nowrap">${pct != null ? `（${s(pct, 2)}%）` : ''}<small style="font-size:.55em;font-weight:400;opacity:.8">（對昨結算）</small></span>`}`; // ②詳情漲跌對昨收盤，兩口徑差昨結算-昨收，須標明
    const sigDir = x => x.na ? '無資料' : x.v > 0 ? '偏多' : x.v < 0 ? '偏空' : '觀望';
    const sigList = sigs.map((x, i) => `${i + 1}. ${x.name}（${x.period}）：${sigDir(x)}`).join('；');
    // 最後統整一句白話總結（使用者要求）：講整體偏哪邊、誰在反方、現在該怎麼看
    const naCount = sigs.filter(x => x.na).length;
    const watch = sigs.length - bull - bear - naCount;
    const naTxt = naCount ? `、${naCount} 個無資料不計` : '';
    const namesOf = v => sigs.filter(x => Math.sign(x.v) === v).map(x => x.name).join('、') || '無';
    const sigSummary = bull > bear
      ? `總結：${sigs.length} 個訊號 ${bull} 個偏多、${bear} 個偏空、${watch} 個觀望${naTxt}，整體偏多（偏多的是 ${namesOf(1)}${bear ? `；反方是 ${namesOf(-1)}` : ''}）。白話就是多方票比較多，可以順著偏多看，但還不是 ${sigs.length} 個一起同方向，不要只看這一句就追高。`
      : bear > bull
        ? `總結：${sigs.length} 個訊號 ${bull} 個偏多、${bear} 個偏空、${watch} 個觀望${naTxt}，整體偏空（偏空的是 ${namesOf(-1)}${bull ? `；反方是 ${namesOf(1)}` : ''}）。白話就是空方票比較多，先保守看，不要只因為盤中反彈就追。`
        : `總結：${sigs.length} 個訊號 ${bull} 個偏多、${bear} 個偏空、${watch} 個觀望${naTxt}，多空打平（偏多的是 ${namesOf(1)}；偏空的是 ${namesOf(-1)}）。白話就是兩邊拉扯、方向還沒出來，先等票數拉開再說。`;
    const sub = `訊號共 ${sigs.length} 個：${bull} 個偏多、${bear} 個偏空、${watch} 個觀望${naTxt}。分別是 ${sigList}（每張只投一票、沒有加權，也不是法人燈號；下面「訊號」區有每張的白話理由）。上方壓力 ${sum.maxC ? n(sum.maxC.k) : '–'}，下方支撐 ${sum.maxP ? n(sum.maxP.k) : '–'}，距離結算 ${dl < 1 ? n(dl * 24, 1) + ' 小時' : n(dl, 1) + ' 天'}。`;
    const kv = (m.kline || []).filter(b => b.v > 0).slice(-1)[0];
    const volTxt = c.underlying.vol > 0 ? `成交量 ${n(c.underlying.vol)} 口（即時累計）。` : kv ? `成交量 ${n(kv.v)} 口（${kv.d.slice(5)} 盤後）。` : '成交量暫無資料。';
    const mpEdge = mp.k != null && (mp.k === Math.min(...c.rows.map(r => r.k)) || mp.k === Math.max(...c.rows.map(r => r.k)));
    // 加權指數放最上面，與台指期同一格式（即時優先，後端未連上退盤後並標日期）
    const tl = typeof Global !== 'undefined' ? Global.taiexLive() : null;
    const tEod = (m.taiex || []).slice(-2), tTurn = (m.turnover || []).slice(-1)[0];
    const tPx = tl?.price ?? tEod[1]?.v, tCh = tl?.chg ?? (tEod.length === 2 ? tEod[1].v - tEod[0].v : null);
    const tPct = tl?.pct ?? (tCh != null && tPx - tCh > 0 ? tCh / (tPx - tCh) * 100 : null);
    const tDay = tl ? '今天' : tEod[1] ? tEod[1].d.slice(5).replace('-', '/') : '';
    const tVol = tl?.vol > 0 ? `成交量 ${n(tl.vol)}（即時累計，群益${tl.stale ? '・⚠停滯 ' + (tl.updated || '').slice(11, 19) : ''}）。`
      : tTurn?.amt ? `成交金額 ${n(tTurn.amt / 1e8)} 億元（${tTurn.d.slice(5)} 盤後）。` : '成交量暫無資料。';
    const taiexHero = tPx ? `<section class="hero" data-noguide><h1 class="${cls(tCh)}">加權指數 ${n(tPx, 2)}，${tDay}${tCh >= 0 ? '漲' : '跌'} ${n(Math.abs(tCh), 2)} 點${tPct != null ? `（${s(tPct, 2)}%）` : ''}</h1><p><b>${tVol}</b>${tl ? '群益即時' + (tl.updated ? ' ' + tl.updated.slice(11, 19) : '') + '。' : '後端未連上，顯示盤後資料。'}</p></section>` : '';
    return `${taiexHero}<section class="hero" data-noguide><h1 class="${cls(ch)}">${head}</h1><p><b>${volTxt}</b>${sub}</p></section>
${typeof Global !== 'undefined' ? Global.ovBanner() : ''}
${typeof Turn !== 'undefined' ? Turn.ovCard() : ''}
${typeof Edge !== 'undefined' ? Edge.ovCard() : ''}
<div class="kpis">
${kpi('ov-press', '上方壓力', sum.maxC ? n(sum.maxC.k) : '–', sum.maxC ? `買權未平倉 ${n(sum.maxC.oi)} 口` : '無資料')}
${kpi('ov-supp', '下方支撐', sum.maxP ? n(sum.maxP.k) : '–', sum.maxP ? `賣權未平倉 ${n(sum.maxP.oi)} 口` : '無資料')}
${kpi('ov-mp', '最大痛點', mp.k ? n(mp.k) : '–', mp.k ? `指數離它 ${s(u - mp.k)} 點${mpEdge ? '・在資料邊緣' : ''}` : '無資料')}
${kpi('ov-pcr', 'P/C 未平倉比' + (pcrM ? '（全市場）' : ''), pcr != null ? n(pcr, 1) + '%' : '–', pcr == null ? '無資料' : pcr >= 110 ? '賣權多，下方有人撐' : pcr <= 90 ? '買權多，上方壓力重' : '多空差不多')}
${kpi('ov-fx', '外資台指期淨部位', fl ? s(fl.foreign) + ' 口' : '–', fl && fp ? `比前一天 ${s(fl.foreign - fp.foreign)} 口` : '', cls(fl?.foreign))}
${kpi('ov-exp', '距離結算', dl < 1 ? n(dl * 24, 1) + ' 小時' : n(dl, 1) + ' 天', esc(c.expiry || ''))}
</div>
${typeof Vol !== 'undefined' ? Vol.ovCard() : ''}
<section class="sec"><h2>訊號：${bull > bear ? '偏多的比較多' : bear > bull ? '偏空的比較多' : '多空互見'}</h2>
<div class="sigs">${sigs.map(x => `<div class="sig"><div><b>${x.name}</b>${x.na ? '<span class="bd">無資料</span>' : dirTxt(x.v)}</div><p><b>判斷週期：${x.period}</b></p><p>${x.why}</p></div>`).join('')}</div>
<p>白話：這 ${sigs.length} 個訊號就是上面這 ${sigs.length} 張卡，目前方向分別是 ${sigList}。每張看的週期長度不一樣（短的看今天、長的看約一個月），票數不能當同一個週期的共識。每張只投一票偏多／偏空／觀望、沒有加權，也不是法人燈號。數字只看票數、沒看強弱，當多空拉扯程度看就好。準不準在「④ 訊號驗證」。</p>
<p><b>${sigSummary}</b></p></section>
<div class="cols">
<section class="sec"><h2>量能：${sum.cV + sum.pV > 0 ? `買權成交 ${sum.cV > sum.pV ? '多於' : sum.cV < sum.pV ? '少於' : '與賣權相同'}${sum.cV === sum.pV ? '' : '賣權'}` : '成交量無資料'}</h2>
${Chart.hbars([{ label: '買權總量', v: sum.cV, cls: 'pos' }, { label: '賣權總量', v: sum.pV, cls: 'neg' }, { label: '台指期成交' + (kv ? `（${kv.d.slice(5)}）` : ''), v: kv?.v || 0, cls: 'mid' }], { fmt: v => n(v) + ' 口', plain: true })}
<p>${sum.pcrV == null ? 'P/C 成交量比無資料（買權成交量為 0 或缺資料），不判讀。' : `P/C 成交量比 ${n(sum.pcrV, 1)}%（${c.data_date ? c.data_date.slice(5).replace('-','/') + ' 資料日' : '資料日'}）：${sum.pcrV > 100 ? '該日買賣權的人比較多，偏避險' : sum.pcrV < 100 ? '該日買買權的人比較多，偏積極' : '買賣權成交量相同'}。`}</p></section>
<section class="sec"><h2>籌碼：三大法人台指期淨部位</h2>
${fl ? Chart.hbars([{ label: '外資', v: fl.foreign }, { label: '投信', v: fl.trust }, { label: '自營商', v: fl.dealer }], { fmt: v => s(v) + ' 口' }) : '<p class="muted">沒有資料</p>'}
<p>正數＝淨做多、負數＝淨做空。外資部位最大，市場最常看它。<a href="#futchip">看歷史變化 →</a></p></section>
</div>
${typeof Margin8 !== 'undefined' ? Margin8.cards() : ''}
<section class="sec"><h2>結算：${esc(c.expiry || '')}</h2>
<p>這組合約的最後交易日是 ${esc(c.expiry_date || '–')}，當天 13:30 用台股加權指數的特別結算價結算。最大痛點 ${n(mp.k)}（結算在這裡買方拿回最少，詳細曲線與說明只放在③莊家頁，這裡不重複）。<a href="#chips">看最大痛點曲線 →</a></p></section>
${srcNote('kline', 'inst_fut', 'pcr')}`;
  }
  P.overview = { render: el => el.innerHTML = overview(), tick: el => el.innerHTML = overview() };
  Object.assign(X, {
    'ov-press': ['上方壓力', '<p>買權未平倉最多的履約價。很多人在這裡「賣買權」，等於押注指數不會漲過這裡，所以常被當成上方壓力。</p><p class="muted">只是參考，突破的情況也很常見。</p>'],
    'ov-supp': ['下方支撐', '<p>賣權未平倉最多的履約價。很多人在這裡「賣賣權」，押注指數不會跌破這裡，所以常被當成下方支撐。</p>'],
    'ov-mp': ['最大痛點', '<p>假設現在就結算，把每個履約價的未平倉算一遍：結算在哪個價位時，選擇權買方拿回的錢最少（賣方最賺），那個價位就是最大痛點。</p><p>有一種說法是結算前價格容易往這裡靠，但沒有保證。</p>'],
    'ov-pcr': ['P/C 未平倉比', '<p>賣權未平倉 ÷ 買權未平倉。</p><ul><li>≥110%：賣權比較多。台灣慣例解讀成「下方有人賣賣權撐著」，偏多（2026-12-28回測定版）。</li><li>≤90%：買權相對多、撐盤少，偏空警戒。90~110%中性。</li></ul><p class="muted">全市場口徑；本合約自算PCR不同口徑、數字不同屬正常。單獨當進場時機無邊際、只當格局溫度計。</p>'],
    'ov-fx': ['外資台指期淨部位', '<p>外資在台指期「多單口數 − 空單口數」。正數＝淨做多、負數＝淨做空。每天盤後由期交所公布。</p><p>看的重點通常是「變化」：連續增加空單代表外資越來越保守。</p>'],
    'ov-exp': ['距離結算', '<p>這組選擇權到期前還剩多久。越接近結算，價外選擇權的價值掉得越快（時間價值流失），價平附近的價格也會變得很敏感。</p>'],
    'page-overview': ['總覽怎麼看', '<ul><li>最上面一句話：今天指數漲跌，以及訊號偏多還是偏空。</li><li>六個方塊：點一下就有白話說明。</li><li>訊號：每一條規則目前的判斷。</li><li>量能、籌碼、結算：今天的交易熱度、法人部位、離結算多久。</li></ul>'],
  });

  /* ================= ② K 線・成本 ================= */
  let kDays = +(localStorage.getItem('txo.kdays') || 60);
  function kline(el) {
    const all = S.market?.kline || []; if (!all.length) { el.innerHTML = '<p class="empty">沒有 K 線資料</p>'; return }
    const ma1 = Calc.sma(all.map(b => b.c), 5), ma2 = Calc.sma(all.map(b => b.c), 20), cost = Calc.vwap(all, 20), cost60 = Calc.vwap(all, 60);
    const st = Math.max(0, all.length - kDays), k = all.slice(st), last = all[all.length - 1];
    const c20 = cost[cost.length - 1], c60 = cost60[cost60.length - 1];
    el.innerHTML = `<section class="hero"><h1>${n(last.c)}，${last.c >= c20 ? '在' : '跌破'} 20 日平均成本 ${n(c20)} ${last.c >= c20 ? '上方' : ''}</h1>
<p>最近 20 天進場的人，平均成本約 ${n(c20)}，現在 ${last.c >= c20 ? '多數是賺錢的' : '多數是賠錢的'}（相差 ${s(last.c - c20)} 點）。</p></section>
<div class="seg">${[30, 60, 120].map(d => `<button data-kd="${d}" class="${d === kDays ? 'on' : ''}">${d} 天</button>`).join('')}<span class="lg"><i style="background:#f5c518"></i>5 日線 <i style="background:#6c9cff"></i>20 日線 <i style="background:#c77dff"></i>20 日成本</span></div>
<div class="chart" id="kc"></div><p class="kinfo" id="kinfo">在圖上滑動或點一下，看那天的開高低收。</p>
<div class="kpis">
${kpi('k-cost', '20 日平均成本', n(c20), `現價 ${s(last.c - c20)} 點`, cls(last.c - c20))}
${kpi('k-cost', '60 日平均成本', n(c60), `現價 ${s(last.c - c60)} 點`, cls(last.c - c60))}
${kpi('k-ma', '5 日線', n(ma1[ma1.length - 1]), last.c >= ma1[ma1.length - 1] ? '價格在上面' : '價格在下面')}
${kpi('k-ma', '20 日線', n(ma2[ma2.length - 1]), ma1[ma1.length - 1] > ma2[ma2.length - 1] ? '短線在長線上面（多頭排列）' : '短線在長線下面（空頭排列）')}
</div>${srcNote('kline')}`;
    Store.load('plans').then(plans => drawK($('kc'), k, ma1.slice(st), ma2.slice(st), cost.slice(st), plans.filter(p => p.show)));
    el.querySelectorAll('[data-kd]').forEach(b => b.onclick = () => { kDays = +b.dataset.kd; save('txo.kdays', kDays); kline(el) });
  }
  function drawK(box, k, ma1, ma2, cost, plans) {
    const W = Chart.W(box), H = W < 500 ? 260 : 340, VH = 56, padR = 54, padT = 10;
    const lines = plans.flatMap(p => [p.entry, p.stop, p.target]);
    let lo = Math.min(...k.map(b => b.l), ...lines.filter(Boolean)), hi = Math.max(...k.map(b => b.h), ...lines.filter(Boolean));
    const pad = (hi - lo) * .05; lo -= pad; hi += pad;
    const y = Chart.scale(lo, hi, H - 4, padT), bw = (W - padR) / k.length, x = i => i * bw + bw / 2;
    const vmax = Math.max(...k.map(b => b.v)), vy = v => H + VH - v / vmax * (VH - 6);
    let g = `<svg width="${W}" height="${H + VH + 18}" role="img" aria-label="台指期日 K 線圖">`;
    for (const t of Chart.ticks(lo, hi, 5)) g += `<line x1="0" x2="${W - padR}" y1="${y(t)}" y2="${y(t)}" class="grid"/><text x="${W - padR + 4}" y="${y(t) + 4}" class="ax">${n(t)}</text>`;
    k.forEach((b, i) => {
      const up = b.c >= b.o, col = up ? '#ff4d4f' : '#35d07f', w = Math.max(1, bw * .65);
      g += `<line x1="${x(i)}" x2="${x(i)}" y1="${y(b.h)}" y2="${y(b.l)}" stroke="${col}"/><rect x="${x(i) - w / 2}" y="${y(Math.max(b.o, b.c))}" width="${w}" height="${Math.max(1, Math.abs(y(b.o) - y(b.c)))}" fill="${col}"/>`;
      g += `<rect x="${x(i) - w / 2}" y="${vy(b.v)}" width="${w}" height="${H + VH - vy(b.v)}" fill="${col}" opacity=".45"/>`;
    });
    const path = (a, col) => { const p = a.map((v, i) => v == null ? null : `${x(i).toFixed(1)},${y(v).toFixed(1)}`).filter(Boolean); return p.length ? `<polyline points="${p.join(' ')}" fill="none" stroke="${col}" stroke-width="1.4"/>` : '' };
    g += path(ma1, '#f5c518') + path(ma2, '#6c9cff') + path(cost, '#c77dff');
    for (const p of plans) for (const [v, col, t] of [[p.entry, '#f5c518', '進場'], [p.stop, '#9aa0a6', '停損'], [p.target, '#ff8a3d', '停利']]) if (v) g += `<line x1="0" x2="${W - padR}" y1="${y(v)}" y2="${y(v)}" stroke="${col}" stroke-dasharray="5 4"/><text x="4" y="${y(v) - 3}" class="ax" fill="${col}">${t} ${n(v)}</text>`;
    const L = k[k.length - 1];
    g += `<rect x="${W - padR + 1}" y="${y(L.c) - 9}" width="${padR - 2}" height="18" rx="3" fill="#f5c518"/><text x="${W - padR + 4}" y="${y(L.c) + 4}" class="ax" fill="#1a1300">${n(L.c)}</text>`;
    g += `<text x="0" y="${H + VH + 14}" class="ax">${k[0].d}</text><text x="${W - padR}" y="${H + VH + 14}" class="ax" text-anchor="end">${L.d}</text>`;
    g += `<line id="kx" x1="0" x2="0" y1="0" y2="${H + VH}" stroke="#ffffff55" visibility="hidden"/><rect width="${W - padR}" height="${H + VH}" fill="transparent" id="khit" style="touch-action:none"/></svg>`;
    box.innerHTML = g;
    const hit = box.querySelector('#khit'), cx = box.querySelector('#kx');
    const show = e => {
      const r = hit.getBoundingClientRect(), i = Math.max(0, Math.min(k.length - 1, Math.floor((e.clientX - r.left) / bw))), b = k[i];
      cx.setAttribute('x1', x(i)); cx.setAttribute('x2', x(i)); cx.setAttribute('visibility', 'visible');
      const pc = i ? k[i - 1].c : b.o;
      $('kinfo').innerHTML = `<b>${b.d}</b>　開 ${n(b.o)}　高 ${n(b.h)}　低 ${n(b.l)}　收 <b class="${cls(b.c - pc)}">${n(b.c)}（${s(b.c - pc)}）</b>　量 ${n(b.v)} 口${b.live ? '（今天，即時）' : ''}`;
    };
    let kt = null; // 觸控方向鎖（同 multik）：直滑手動捲 main、橫拖十字線、鎖讀值框高度防推圖
    hit.addEventListener('pointermove', e => {
      if (e.pointerType === 'mouse') { show(e); return; }
      if (!kt || e.pointerId !== kt.id) return;
      const dx = e.clientX - kt.x, dy = e.clientY - kt.y;
      if (!kt.mode) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return;
        kt.mode = Math.abs(dy) > Math.abs(dx) * 1.2 ? 'scroll' : 'cross';
      }
      e.preventDefault();
      if (kt.mode === 'scroll') { const v = document.getElementById('view'); if (v) v.scrollTop = kt.sy - dy; return; }
      show(e);
    }, { passive: false });
    hit.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'mouse') {
        const info = $('kinfo'); if (info) info.style.minHeight = info.offsetHeight + 'px';
        kt = { id: e.pointerId, x: e.clientX, y: e.clientY, mode: null, sy: document.getElementById('view')?.scrollTop || 0 };
        try { hit.setPointerCapture(e.pointerId) } catch (err) {}
      }
      show(e);
    });
    const kend = e => { if (kt && e.pointerId === kt.id) { kt = null; const info = $('kinfo'); if (info) info.style.minHeight = ''; } };
    hit.addEventListener('pointerup', kend);
    hit.addEventListener('pointercancel', kend);
  }
  P.kline = { render: kline, tick(el) { const keep = $('kinfo')?.innerHTML; kline(el); if (keep && $('kinfo')) $('kinfo').innerHTML = keep } };
  Object.assign(X, {
    'k-cost': ['平均成本', '<p>把最近 N 天每天的「平均價 × 成交量」加起來再除以總量，可以想成最近 N 天進場的人平均買在哪裡。</p><ul><li>價格在成本上面：多數人賺錢，賣壓比較小。</li><li>價格在成本下面：多數人被套，反彈時容易有人解套賣出。</li></ul><p class="muted">這是用公開的價量估算，不是真的知道「主力」的成本。</p>'],
    'k-ma': ['均線', '<p>最近 N 天收盤價的平均。</p><ul><li>5 日線看短線、20 日線看一個月左右的趨勢。</li><li>5 日線在 20 日線上面叫「多頭排列」，反之叫「空頭排列」。</li></ul>'],
    'page-kline': ['K 線怎麼看', '<ul><li>每一根代表一天：紅色＝收盤比開盤高（漲），綠色＝收盤比開盤低（跌）。台灣習慣紅漲綠跌。</li><li>上下的細線是當天最高、最低價。</li><li>下面的柱子是成交量。</li><li>黃、藍、紫三條線是 5 日線、20 日線、20 日平均成本。</li><li>虛線是你在「交易計畫」裡勾選要畫上來的進場、停損、停利價。</li></ul>'],
  });

  /* ================= ② 交易計畫 ================= */
  const fmult = code => (FUT.find(f => f[0] === code) || FUT[0])[2];
  function planStatus(p, u) {
    const L = p.dir > 0;
    if (L ? u <= p.stop : u >= p.stop) return ['已觸停損', 'dn'];
    if (L ? u >= p.target : u <= p.target) return ['已達停利', 'up'];
    if (Math.abs(u - p.entry) <= 20) return ['到進場價附近', 'hl'];
    return [(L ? u > p.entry : u < p.entry) ? '價格已過進場價' : '等待進場', ''];
  }
  function planCalc(f) {
    const L = f.dir > 0, risk = (f.entry - f.stop) * f.dir, rew = (f.target - f.entry) * f.dir, m = fmult(f.code) * f.qty;
    const ok = f.entry && f.stop && f.target && risk > 0 && rew > 0;
    return { ok, risk, rew, rr: ok ? rew / risk : null, rm: risk * m, wm: rew * m, msg: ok ? '' : (L ? '做多時要：停損 < 進場 < 停利' : '做空時要：停利 < 進場 < 停損') };
  }
  async function plan(el) {
    const u = Math.round(U()), plans = await Store.load('plans'); if (S.route !== 'plan') return;
    el.innerHTML = `<section class="hero"><h1>先寫好計畫，再下單</h1><p>寫下進場、停損、停利，馬上算出最多賠多少、可能賺多少，盤中會即時提醒價格走到哪了。</p></section>
<div class="cols"><form class="sec form" id="pf">
<h2>新增計畫</h2>
<label>商品<select id="p_code">${FUT.map(f => `<option value="${f[0]}">${f[1]}（每點 ${f[2]} 元）</option>`).join('')}</select></label>
<div class="seg2"><label><input type="radio" name="p_dir" value="1" checked> 做多</label><label><input type="radio" name="p_dir" value="-1"> 做空</label></div>
<div class="g3"><label>進場價<input id="p_entry" type="number" inputmode="numeric" value="${u}"></label>
<label>停損價<input id="p_stop" type="number" inputmode="numeric" value="${u - 100}"></label>
<label>停利價<input id="p_target" type="number" inputmode="numeric" value="${u + 200}"></label></div>
<label>口數<input id="p_qty" type="number" inputmode="numeric" min="1" value="1"></label>
<label>保本停損提醒：獲利達幾點提醒把停損移到開倉價（0＝不用）<input id="p_be" type="number" inputmode="numeric" min="0" value="150"></label>
<label>理由／備註<input id="p_note" maxlength="120" placeholder="例如：站回 20 日線、外資轉多"></label>
<div class="calc" id="p_calc"></div>
<button class="pri big">儲存計畫</button></form>
<section class="sec"><h2>我的計畫（${plans.length}）</h2><div id="plist"></div><p class="muted">${Store.where()}。</p></section></div>`;
    const read = () => ({ code: $('p_code').value, dir: +el.querySelector('[name=p_dir]:checked').value, entry: +$('p_entry').value, stop: +$('p_stop').value, target: +$('p_target').value, qty: Math.max(1, +$('p_qty').value || 1), bePts: Math.max(0, +($('p_be')?.value || 0)), note: $('p_note').value.trim() });
    const upd = () => {
      const f = read(), r = planCalc(f);
      $('p_calc').innerHTML = r.ok ? `<p>最多賠 <b class="g">${n(r.risk)} 點 ＝ ${n(r.rm)} 元</b>，目標賺 <b class="r">${n(r.rew)} 點 ＝ ${n(r.wm)} 元</b>。</p><p>風報比 1 : ${n(r.rr, 2)}　${r.rr >= 2 ? '賺的空間是賠的兩倍以上，不錯' : r.rr >= 1 ? '賺賠差不多，勝率要夠高才划算' : '可能賺的比可能賠的少，要想清楚'}。</p>` : `<p class="warn">${r.msg}</p>`;
    };
    el.querySelector('#pf').addEventListener('input', upd);
    el.querySelectorAll('[name=p_dir]').forEach(r => r.onchange = () => { const d = +r.value, e = +$('p_entry').value; $('p_stop').value = e - 100 * d; $('p_target').value = e + 200 * d; upd() });
    el.querySelector('#pf').onsubmit = async e => {
      e.preventDefault(); const f = read(), r = planCalc(f); if (!r.ok) { toast(r.msg); return }
      const list = [{ id: Date.now().toString(36), t: new Date().toISOString(), show: true, ...f }, ...plans];
      await Store.save('plans', list); toast('計畫已儲存'); plan(el);
    };
    upd(); planList(el);
  }
  async function planList(el) {
    const box = el.querySelector('#plist'); if (!box) return;
    const plans = await Store.load('plans'), u = U();
    box.innerHTML = plans.length ? plans.map(p => { const [st, c] = planStatus(p, u), r = planCalc(p); return `<div class="item">
<div class="ih"><b>${p.dir > 0 ? '做多' : '做空'} ${esc((FUT.find(f => f[0] === p.code) || FUT[0])[1])} × ${p.qty}</b><span class="bd ${c}">${st}</span></div>
<p>進場 ${n(p.entry)}・停損 ${n(p.stop)}・停利 ${n(p.target)}　現價 ${n(u)}（離進場 ${s((u - p.entry) * p.dir)} 點）</p>
<p class="muted">風險 ${n(r.rm)} 元・目標 ${n(r.wm)} 元・風報比 1:${n(r.rr, 2)}${p.note ? '・' + esc(p.note) : ''}</p>
${p.bePts ? `<p>${(u - p.entry) * p.dir >= p.bePts && (p.stop - p.entry) * p.dir < 0
  ? `<b class="r">● 已獲利 ${n((u - p.entry) * p.dir)} 點（達保本門檻 ${n(p.bePts)} 點）：把停損移到開倉價 ${n(p.entry)}，這筆先立於不敗。</b>`
  : (p.stop - p.entry) * p.dir >= 0 ? `<b>✓ 停損已在開倉價${p.stop === p.entry ? '' : '外側'}（保本狀態）</b>`
  : `保本提醒：獲利達 <b class="num">${n(p.bePts)}</b> 點（價格到 <b class="num">${n(p.entry + p.bePts * p.dir)}</b>）時提醒移停損到開倉價 ${n(p.entry)}`}</p>` : ''}
<div class="acts"><label class="chk"><input type="checkbox" data-show="${p.id}"${p.show ? ' checked' : ''}> 畫在 K 線上</label>${p.bePts && (p.stop - p.entry) * p.dir < 0 ? `<button data-be="${p.id}">停損移到開倉價（保本）</button>` : ''}<button data-del="${p.id}">刪除</button></div></div>` }).join('') : '<p class="muted">還沒有計畫。</p>';
    box.onclick = async e => {
      const d = e.target.closest('[data-del]'); if (d) { await Store.save('plans', plans.filter(p => p.id !== d.dataset.del)); plan(el) }
      const be = e.target.closest('[data-be]'); if (be) { await Store.save('plans', plans.map(p => p.id === be.dataset.be ? { ...p, stop: p.entry } : p)); toast('停損已移到開倉價，保本'); plan(el) }
    };
    box.onchange = async e => { const c = e.target.closest('[data-show]'); if (c) { await Store.save('plans', plans.map(p => p.id === c.dataset.show ? { ...p, show: c.checked } : p)) } };
  }
  P.plan = { render: plan, tick: planList };
  X['page-plan'] = ['交易計畫怎麼用', '<ul><li>先選做多或做空，填進場、停損、停利。</li><li>下面會即時算出：最多賠多少、目標賺多少、風報比。</li><li>存好的計畫會依現價顯示狀態（等待進場、到進場價附近、已觸停損、已達停利）；保本停損提醒：獲利達你設的門檻點數會跳提醒，按鈕一鍵把停損移到開倉價。</li><li>勾「畫在 K 線上」，K 線圖會出現三條虛線。</li><li>這裡只是計畫，不會下單。</li></ul>'];

  /* ================= ② 期貨籌碼 ================= */
  function futchip(el) {
    const m = S.market || {}, inst = (m.inst_fut || []).slice(-60), k = new Map((m.kline || []).map(b => [b.d, b.c]));
    if (!inst.length) { el.innerHTML = '<p class="empty">沒有法人資料</p>'; return }
    const L = inst[inst.length - 1], Pv = inst[inst.length - 2] || L, W5 = inst[Math.max(0, inst.length - 6)];
    el.innerHTML = `<section class="hero"><h1>外資淨${L.foreign >= 0 ? '多' : '空'} ${n(Math.abs(L.foreign))} 口，比前一天${L.foreign >= Pv.foreign ? '偏多' : '偏空'} ${n(Math.abs(L.foreign - Pv.foreign))} 口</h1><p>近 5 天外資${L.foreign >= W5.foreign ? '加碼多單（或回補空單）' : '加碼空單（或減少多單）'} ${n(Math.abs(L.foreign - W5.foreign))} 口。資料日期 ${L.d}。</p></section>
<div class="chart" id="fc"></div>
<p class="lg"><i style="background:#ff4d4f"></i>外資淨多 <i style="background:#35d07f"></i>外資淨空 <i style="background:#f5c518"></i>台指期收盤</p>
<section class="sec"><h2>三大法人台指期淨未平倉</h2><div class="scroll"><table class="dt"><thead><tr><th>身份</th><th>淨部位（口）</th><th>比前一天</th><th>比 5 天前</th><th>白話</th></tr></thead><tbody>
${[['外資', 'foreign'], ['投信', 'trust'], ['自營商', 'dealer']].map(([t, f]) => `<tr><td>${t}</td><td class="${cls(L[f])}">${s(L[f])}</td><td class="${cls(L[f] - Pv[f])}">${s(L[f] - Pv[f])}</td><td class="${cls(L[f] - W5[f])}">${s(L[f] - W5[f])}</td><td class="tl">${L[f] >= 0 ? '淨做多' : '淨做空'}，${L[f] - Pv[f] >= 0 ? '該日偏多操作' : '該日偏空操作'}</td></tr>`).join('')}
</tbody></table></div></section>${srcNote('inst_fut', 'kline')}`;
    const box = $('fc'), W = Chart.W(box), H = W < 500 ? 220 : 280, pr = 54;
    const vals = inst.map(x => x.foreign), mx = Math.max(...vals.map(Math.abs), 1), y = Chart.scale(-mx, mx, H - 6, 8), bw = (W - pr) / inst.length;
    const cs = inst.map(x => k.get(x.d)).filter(v => v != null), cl = Math.min(...cs), chh = Math.max(...cs), yc = Chart.scale(cl, chh, H - 20, 20);
    let g = `<svg width="${W}" height="${H + 16}" role="img" aria-label="外資淨部位與台指期走勢"><line x1="0" x2="${W - pr}" y1="${y(0)}" y2="${y(0)}" class="grid"/>`;
    inst.forEach((x, i) => { const v = x.foreign; g += `<rect x="${i * bw + 1}" y="${Math.min(y(0), y(v))}" width="${Math.max(1, bw - 2)}" height="${Math.abs(y(v) - y(0))}" fill="${v >= 0 ? '#ff4d4f' : '#35d07f'}" opacity=".75"/>` });
    const pts = inst.map((x, i) => k.has(x.d) ? `${(i * bw + bw / 2).toFixed(1)},${yc(k.get(x.d)).toFixed(1)}` : null).filter(Boolean);
    g += `<polyline points="${pts.join(' ')}" fill="none" stroke="#f5c518" stroke-width="1.6"/>`;
    g += `<text x="${W - pr + 4}" y="${y(mx) + 10}" class="ax">${s(mx)}</text><text x="${W - pr + 4}" y="${y(-mx)}" class="ax">${s(-mx)}</text><text x="0" y="${H + 14}" class="ax">${inst[0].d}</text><text x="${W - pr}" y="${H + 14}" class="ax" text-anchor="end">${L.d}</text></svg>`;
    box.innerHTML = g;
  }
  P.futchip = { render: futchip };
  X['page-futchip'] = ['期貨籌碼怎麼看', '<ul><li>柱子是外資每天收盤後的台指期淨部位：紅色在零軸上面＝淨做多，綠色在下面＝淨做空。</li><li>黃線是台指期收盤價，可以對照外資部位變化和價格的關係。</li><li>表格看三大法人今天、5 天來的變化。</li><li>這些是期交所每天盤後公布的公開資料，盤中不會變。</li></ul>'];

  /* ================= ③ Gamma 監測 ================= */
  function gammaPage(el) {
    const c = S.chain, g = Calc.gammaTable(c, S.src), u = U(), rows = g.rows.slice().sort((a, b) => b.k - a.k);
    const top = rows.reduce((a, b) => b.tot > a.tot ? b : a, rows[0]), atm = rows.find(r => r.k === g.atm);
    const topNet = rows.reduce((a, b) => Math.abs(b.net) > Math.abs(a.net) ? b : a, rows[0]); // 白話要跟明細表最大淨Gamma一致，不可用總曝險冒充
    const above = g.flip != null && u > g.flip;
    const head = g.flip != null ? `Gamma 翻轉點約 ${n(g.flip)}，指數在它${above ? '上方，波動傾向收斂' : '下方，波動傾向放大'}` : `淨 Gamma ${g.total >= 0 ? '為正，波動傾向收斂' : '為負，波動傾向放大'}`;
    const mxv = Math.max(...rows.map(r => Math.abs(r.net)), 1);
    el.innerHTML = `<section class="hero"><h1>${head}</h1><p>明細表裡淨 Gamma 最大在 ${n(topNet.k)}（${wan(topNet.net)} 元）；買＋賣總曝險最大在 ${n(top.k)}。指數靠近淨 Gamma 最大處時，避險買賣會最頻繁。</p></section>
<div class="kpis">
${kpi('g-net', '總淨 Gamma', wan(g.total) + ' 元', '指數每動 1% 的避險金額', cls(g.total))}
${kpi('g-flip', '翻轉點', g.flip != null ? n(g.flip) : '–', g.flip != null ? `指數離它 ${s(u - g.flip)} 點` : '這段範圍內沒有翻轉')}
${kpi('g-iv', '價平隱含波動率', atm?.iv ? n(atm.iv * 100, 1) + '%' : '–', g.atmGap && g.atmGap.gap > 0.15 ? `⚠兩側斷層：賣權側 ${n(g.atmGap.putK)} 為 ${n(g.atmGap.putIv * 100, 1)}%、買權側 ${n(g.atmGap.callK)} 為 ${n(g.atmGap.callIv * 100, 1)}%（結算日/舊報價），勿只看單一值，Gamma 各用該側 IV 估` : atm?.ivCliff ? `⚠原始反推 ${n(atm.ivRaw * 100, 1)}% 為孤立尖峰，已用鄰近 ${n(atm.ivNeighbor * 100, 1)}% 估` : `標的 ${n(g.F, 0)}：${g.from === 'parity' ? '同到期買賣權反推' : S.src === 'demo' || c.demo ? '示範資料' : '掛單不足，暫用台指期'}`)}
${kpi('g-t', '距到期', Calc.daysTo(c.expiry_date) < 1 ? n(Calc.daysTo(c.expiry_date) * 24, 1) + ' 小時' : n(Calc.daysTo(c.expiry_date), 1) + ' 天', '越近 Gamma 越集中在價平')}
</div>
<div class="cols"><section class="sec"><h2>各履約價淨 Gamma</h2>
<div class="gb">${rows.map(r => `<div class="gr${r.k === c.atm ? ' atm' : ''}${g.flip === r.k ? ' flip' : ''}"><span class="gk">${n(r.k)}</span><span class="gl">${r.net < 0 ? `<i class="neg" style="width:${-r.net / mxv * 100}%"></i>` : ''}</span><span class="gr2">${r.net > 0 ? `<i class="pos" style="width:${r.net / mxv * 100}%"></i>` : ''}</span><b class="${cls(r.net)}">${wan(r.net)}</b></div>`).join('')}</div>
<p class="muted">紅＝正 Gamma（往右），綠＝負 Gamma（往左）。黃框是價平，藍線是翻轉點。</p></section>
<section class="sec"><h2>隱含波動率曲線</h2><div class="chart" id="ivc"></div><p>中間低、兩邊高的「微笑」形狀很常見；${(() => { const lo = rows.filter(r => r.k < u && r.iv), hi = rows.filter(r => r.k > u && r.iv); const a = lo.length ? lo.reduce((s, r) => s + r.iv, 0) / lo.length : 0, b = hi.length ? hi.reduce((s, r) => s + r.iv, 0) / hi.length : 0; return a > b ? '下方（賣權那側）比較貴，代表大家比較願意花錢防跌。' : '上方（買權那側）比較貴，代表大家比較願意花錢追漲。' })()}</p></section></div>
<section class="sec"><h2>明細</h2><div class="scroll"><table class="dt"><thead><tr><th>履約價</th><th>隱含波動率</th><th>每口 Gamma</th><th>買權曝險</th><th>賣權曝險</th><th>淨 Gamma</th></tr></thead><tbody>
${rows.map(r => `<tr${r.k === c.atm ? ' class="atm"' : ''}><td>${n(r.k)}</td><td>${r.iv ? n(r.iv * 100, 1) + '%（' + (r.ivSide === 'C' ? '買權側' : '賣權側') + '）' + (r.ivCliff ? ` <span class="warn">⚠孤立尖峰（原始 ${n(r.ivRaw * 100, 1)}%，已用鄰近估）</span>` : r.ivFill ? ' <span class="muted">鄰近估</span>' : '') : '–'}</td><td>${r.g ? r.g.toFixed(6) : '–'}</td><td>${wan(r.callG)}</td><td>${wan(-r.putG)}</td><td class="${cls(r.net)}">${wan(r.net)}</td></tr>`).join('')}
</tbody></table></div></section>
<p class="muted">用 Black-76 模型從每個履約價的權利金反推隱含波動率，再算 Gamma。${S.src === 'eod' ? '權利金用盤後結算價。' : '權利金用現在的買賣中價；沒掛價、價差太寬或超過 5 分鐘沒更新的不用。'}標的價用同到期日的買權、賣權反推，掛單不足才用台指期。淨 Gamma 用常見假設：造市與賣方「買權部位為正、賣權部位為負」。實際的持倉方向沒有公開資料，這只是推估。未平倉${c.oi_date ? '為期交所 ' + c.oi_date + ' 資料' : '為示範資料'}。</p>`;
    // IV 曲線
    const box = $('ivc'), W = Chart.W(box), H = 200, pts = rows.filter(r => r.iv && !r.ivCliff).sort((a, b) => a.k - b.k); // 斷層點不連線，避免假尖峰
    if (pts.length > 1) {
      const xs = Chart.scale(pts[0].k, pts[pts.length - 1].k, 10, W - 10), lo = Math.min(...pts.map(p => p.iv)), hi = Math.max(...pts.map(p => p.iv)), ys = Chart.scale(lo * .95, hi * 1.05, H - 20, 10);
      box.innerHTML = `<svg width="${W}" height="${H}" role="img" aria-label="隱含波動率曲線"><line x1="${xs(u)}" x2="${xs(u)}" y1="0" y2="${H - 16}" stroke="#f5c518" stroke-dasharray="4 3"/><text x="${xs(u) + 4}" y="12" class="ax" fill="#f5c518">指數 ${n(u)}</text>${(g.atmGap && g.atmGap.gap > 0.15 ? [pts.filter(p => p.k < u), pts.filter(p => p.k >= u)] : [pts]).map(seg => seg.length > 1 ? `<polyline points="${seg.map(p => xs(p.k).toFixed(1) + ',' + ys(p.iv).toFixed(1)).join(' ')}" fill="none" stroke="#6c9cff" stroke-width="2"/>` : '').join('')}${pts.map(p => `<circle cx="${xs(p.k)}" cy="${ys(p.iv)}" r="2.5" fill="#6c9cff"/>`).join('')}<text x="10" y="${H - 2}" class="ax">${n(pts[0].k)}</text><text x="${W - 10}" y="${H - 2}" class="ax" text-anchor="end">${n(pts[pts.length - 1].k)}</text><text x="${W - 10}" y="${ys(hi) - 4}" class="ax" text-anchor="end">${n(hi * 100, 0)}%</text><text x="${W - 10}" y="${ys(lo) + 12}" class="ax" text-anchor="end">${n(lo * 100, 0)}%</text></svg>`;
    }
  }
  P.gamma = { render: gammaPage, tick: gammaPage };
  Object.assign(X, {
    'g-net': ['淨 Gamma', '<p>Gamma 是「選擇權的 Delta 會變多快」，可以想成價格的加速度。</p><p>這裡把每個履約價的 Gamma × 未平倉加總，換算成「指數每動 1%，造市商和賣方要買賣多少錢的期貨來避險」。</p><ul><li>正值：指數漲他們要賣、跌他們要買，會把價格往回推，波動變小。</li><li>負值：指數漲他們要追買、跌要追賣，波動被放大。</li></ul>'],
    'g-flip': ['Gamma 翻轉點', '<p>淨 Gamma 由負轉正的價位。指數在它上方時，避險行為傾向「穩定市場」；跌到它下方時，傾向「放大波動」。</p>'],
    'g-iv': ['隱含波動率', '<p>用選擇權現在的價格倒推出來的「市場預期波動大小」，年化百分比。</p><p>例如 20% 大約代表市場預期一年內漲跌幅度在 ±20% 左右。數字越高，選擇權越貴。</p>'],
    'g-t': ['距到期', '<p>這組合約離結算還有多久。快到期時，價平附近的 Gamma 會變得非常大，指數小小移動就會讓選擇權價格大幅跳動。</p>'],
    'page-gamma': ['Gamma 監測怎麼看', '<ul><li>最上面一句：翻轉點在哪、現在指數在它上面還是下面。</li><li>長條圖：每個履約價的淨 Gamma，紅色往右是正、綠色往左是負。</li><li>隱含波動率曲線：每個履約價的權利金「貴不貴」。</li><li>這些都是用 T 字報價的價格與未平倉即時算出來的推估值。</li></ul>'],
  });

  /* ================= ③ 期權籌・莊家・C／P 曲線 ================= */
  function chips(el) {
    const c = S.chain, sum = Calc.oiSummary(c), mp = Calc.maxPain(c), u = U(), rows = c.rows, mx = Math.max(1, ...rows.flatMap(r => [r.c.oi || 0, r.p.oi || 0]));
    const io = S.market?.inst_opt;
    el.innerHTML = `<section class="hero"><h1>最大痛點 ${mp.k ? n(mp.k) : '–'}，指數離它 ${mp.k ? s(u - mp.k) : '–'} 點</h1><p>買權未平倉 ${n(sum.cOI)} 口、賣權 ${n(sum.pOI)} 口（本合約 ${esc(c.expiry_date||'')}、履約價 ${n(Math.min(...rows.map(r=>r.k)))}–${n(Math.max(...rows.map(r=>r.k)))} 子集口徑；本合約子集PCR ${sum.cOI?(sum.pOI/sum.cOI*100).toFixed(1):'–'}%，①全市場PCR ${(S.market?.pcr||[]).slice(-1)[0]?.oi!=null?n((S.market.pcr).slice(-1)[0].oi,1)+'%':'見①'}，兩者不同口徑、數字不同屬正常；子集PCR只核對不計分、不進燈號）。壓力 ${sum.maxC ? n(sum.maxC.k) : '–'}、支撐 ${sum.maxP ? n(sum.maxP.k) : '–'}。</p></section>
<div class="cols"><section class="sec"><h2>期權籌：各履約價未平倉</h2>
<div class="bf"><div class="bfh"><span class="r">買權未平倉</span><span>履約價</span><span class="g">賣權未平倉</span></div>
${rows.map(r => `<div class="bfr${r.k === c.atm ? ' atm' : ''}${r.k === mp.k ? ' mp' : ''}"><span class="bl"><em>${r.c.oi ? n(r.c.oi) : ''}</em><i style="width:${(r.c.oi || 0) / mx * 100}%"></i></span><span class="bk">${n(r.k)}</span><span class="br"><i style="width:${(r.p.oi || 0) / mx * 100}%"></i><em>${r.p.oi ? n(r.p.oi) : ''}</em></span></div>`).join('')}</div>
<p class="muted">黃框是價平，紫框是最大痛點。</p></section>
<section class="sec"><h2>莊家：結算在哪裡，賣方最賺</h2><div class="chart" id="mpc"></div>
<p>曲線是「如果結算在這個價位，買方總共能拿回多少錢」。最低點 ${n(mp.k)} 就是最大痛點（本合約履約價子集口徑，範圍外履約價未計），也是賣方（俗稱莊家）最賺的位置。${mp.k === Math.min(...rows.map(r => r.k)) || mp.k === Math.max(...rows.map(r => r.k)) ? '<b class="warn">最低點落在資料範圍的邊緣，代表某一邊的未平倉很少，真正的最大痛點可能在更外面。</b>' : ''}</p></section></div>
<section class="sec"><h2>三大法人臺指選擇權未平倉${io?.d ? '（' + io.d + '）' : ''}</h2>${io?.rows?.length ? `<div class="scroll"><table class="dt"><thead><tr><th>身份</th><th>買權 買方</th><th>買權 賣方</th><th>買權淨</th><th>賣權 買方</th><th>賣權 賣方</th><th>賣權淨</th><th>白話</th></tr></thead><tbody>
${io.rows.map(r => { const cn = r.call_buy - r.call_sell, pn = r.put_buy - r.put_sell; return `<tr><td>${esc(r.who)}</td><td>${n(r.call_buy)}</td><td>${n(r.call_sell)}</td><td class="${cls(cn)}">${s(cn)}</td><td>${n(r.put_buy)}</td><td>${n(r.put_sell)}</td><td class="${cls(-pn)}">${s(pn)}</td><td class="tl">${cn >= 0 ? '買權偏買（看漲）' : '買權偏賣（看不太漲）'}、${pn >= 0 ? '賣權偏買（防跌）' : '賣權偏賣（看不太跌）'}</td></tr>` }).join('')}
</tbody></table></div>` : '<p class="muted">沒有資料</p>'}</section>
<div class="cols"><section class="sec"><h2>C／P 價格曲線（權利金，點）</h2><div class="chart" id="cpp"></div><p class="lg"><i style="background:#ff4d4f"></i>買權價格 <i style="background:#35d07f"></i>賣權價格</p><p>兩條線交叉的地方大約就是市場認為的「合理中心」，通常很靠近目前指數。</p></section>
<section class="sec"><h2>C／P 成交量曲線（口數）</h2><div class="chart" id="cpv"></div><p class="lg"><i style="background:#ff4d4f"></i>買權成交量 <i style="background:#35d07f"></i>賣權成交量</p><p>該交易日大家最常交易的履約價在哪，量的高峰常是當天多空交戰的位置。</p></section></div>
${srcNote('inst_opt')}`;
    // 最大痛點曲線
    const line = (box, series, xs0, opt = {}) => {
      const W = Chart.W(box), H = 200, all = series.flatMap(s0 => s0.pts.map(p => p[1])).filter(v => v != null);
      if (!all.length) { box.innerHTML = '<p class="muted">沒有資料</p>'; return }
      const xs = Chart.scale(xs0[0], xs0[1], 8, W - 8), ys = Chart.scale(0, Math.max(...all) * 1.08, H - 18, 8);
      let g = `<svg width="${W}" height="${H}" role="img" aria-label="${opt.label || ''}"><line x1="${xs(u)}" x2="${xs(u)}" y1="0" y2="${H - 16}" stroke="#f5c518" stroke-dasharray="4 3"/><text x="${xs(u) + 4}" y="12" class="ax" fill="#f5c518">指數</text>`;
      for (const s0 of series) g += `<polyline points="${s0.pts.filter(p => p[1] != null).map(p => xs(p[0]).toFixed(1) + ',' + ys(p[1]).toFixed(1)).join(' ')}" fill="none" stroke="${s0.col}" stroke-width="2"/>`;
      if (opt.mark != null) g += `<circle cx="${xs(opt.mark[0])}" cy="${ys(opt.mark[1])}" r="5" fill="#c77dff"/><text x="${xs(opt.mark[0])}" y="${ys(opt.mark[1]) - 9}" class="ax" text-anchor="middle" fill="#c77dff">${n(opt.mark[0])}</text>`;
      g += `<text x="8" y="${H - 2}" class="ax">${n(xs0[0])}</text><text x="${W - 8}" y="${H - 2}" class="ax" text-anchor="end">${n(xs0[1])}</text></svg>`;
      box.innerHTML = g;
    };
    const ks = rows.map(r => r.k), xr = [Math.min(...ks), Math.max(...ks)], asc = rows.slice().sort((a, b) => a.k - b.k);
    if (mp.hasOI) line($('mpc'), [{ col: '#c77dff', pts: mp.curve.map(p => [p.S, p.pay]) }], xr, { mark: [mp.k, mp.curve.find(p => p.S === mp.k).pay], label: '最大痛點曲線' }); else $('mpc').innerHTML = '<p class="muted">沒有未平倉資料</p>';
    line($('cpp'), [{ col: '#ff4d4f', pts: asc.map(r => [r.k, Calc.mid(r.c)]) }, { col: '#35d07f', pts: asc.map(r => [r.k, Calc.mid(r.p)]) }], xr, { label: '買賣權價格曲線' });
    line($('cpv'), [{ col: '#ff4d4f', pts: asc.map(r => [r.k, r.c.vol]) }, { col: '#35d07f', pts: asc.map(r => [r.k, r.p.vol]) }], xr, { label: '買賣權成交量曲線' });
  }
  P.chips = { render: chips, tick: chips };
  X['page-chips'] = ['期權籌碼與莊家怎麼看', '<ul><li>期權籌：左邊紅色是買權未平倉、右邊綠色是賣權未平倉，越長代表越多人在那個價位有部位。</li><li>莊家：「莊家」是大家對選擇權賣方的俗稱。最大痛點曲線的最低點，就是結算時賣方最賺的價位。</li><li>三大法人：外資、投信、自營商在臺指選擇權的買方、賣方未平倉口數。</li><li>C／P 曲線：把每個履約價的買權、賣權價格和成交量連成線，一眼看出重心在哪。</li></ul>'];

  /* ================= ④ 訊號驗證：排行榜 ================= */
  function results() {
    const k = S.market?.kline || [], p = params();
    return Calc.RULES.map(r => ({ r, ...Calc.backtest(k, r.pos(k, p, S.market || {}), 200) })).sort((a, b) => b.total - a.total);
  }
  function rank(el) {
    const res = results(), k = S.market?.kline || [];
    if (k.length < 30) { el.innerHTML = '<p class="empty">K 線資料不足 30 天，無法回測。</p>'; return }
    const best = res[0];
    el.innerHTML = `<section class="hero"><h1>過去 ${k.length} 天，「${best.r.name}」表現最好：${s(best.total)} 點</h1><p>每條規則都用同一段台指期日 K 回測，昨天收盤判斷、今天開盤進出，1 口大台（每點 200 元），不計手續費與滑價。</p></section>
<div class="rk">${res.map((x, i) => `<button class="rkr" data-rule="${x.r.id}"><span class="rn">${i + 1}</span><span class="rt"><b>${x.r.name}</b>${dirTxt(x.now)}<small>${x.n} 筆・勝率 ${n(x.win, 0)}%・最大回落 ${n(x.dd)} 點</small></span><span class="rv"><b class="${cls(x.total)}">${s(x.total)} 點</b><small>${s(x.money)} 元</small></span></button>`).join('')}</div>
<p class="muted">點任一條規則，看資金曲線和每一筆交易。${(S.market?.flags?.kline || '').startsWith('demo') ? '<b class="warn">目前 K 線是示範資料，回測結果沒有參考價值，只是讓你先看功能。</b>' : ''}${(S.market?.pcr || []).length < 60 ? 'P/C 比只有 ' + (S.market?.pcr || []).length + ' 天資料，這條規則大部分時間是空手，要等後端每天累積。' : ''}過去表現不代表未來。</p>${srcNote('kline', 'inst_fut', 'pcr')}`;
    el.querySelector('.rk').onclick = e => { const b = e.target.closest('[data-rule]'); if (b) ruleDetail(res.find(x => x.r.id === b.dataset.rule)) };
  }
  function ruleDetail(x) {
    const W = Math.min(620, innerWidth - 60), H = 160, cv = x.curve, lo = Math.min(0, ...cv.map(p => p.eq)), hi = Math.max(0, ...cv.map(p => p.eq));
    const xs = Chart.scale(0, cv.length - 1, 0, W), ys = Chart.scale(lo, hi, H - 6, 6);
    const svg = `<svg width="${W}" height="${H}" role="img" aria-label="資金曲線"><line x1="0" x2="${W}" y1="${ys(0)}" y2="${ys(0)}" class="grid"/><polyline points="${cv.map((p, i) => xs(i).toFixed(1) + ',' + ys(p.eq).toFixed(1)).join(' ')}" fill="none" stroke="${x.total >= 0 ? '#ff4d4f' : '#35d07f'}" stroke-width="2"/></svg>`;
    open(x.r.name, `<p>${x.r.plain}</p><p>目前判斷：${dirTxt(x.now)}</p>
<div class="kv"><span>交易次數</span><b>${x.n}</b><span>勝率</span><b>${n(x.win, 1)}%</b><span>總損益</span><b class="${cls(x.total)}">${s(x.total)} 點（${s(x.money)} 元）</b><span>平均每筆</span><b>${s(x.avg, 1)} 點</b><span>最大回落</span><b class="g">${n(x.dd)} 點</b></div>
<h4>資金曲線（點）</h4>${svg}
<h4>交易明細</h4><div class="scroll"><table class="dt"><thead><tr><th>進場</th><th>出場</th><th>方向</th><th>進</th><th>出</th><th>點數</th></tr></thead><tbody>${x.trades.slice().reverse().map(t => `<tr><td>${t.d0}</td><td>${t.d1}</td><td>${t.dir > 0 ? '多' : '空'}</td><td>${n(t.in)}</td><td>${n(t.out)}</td><td class="${cls(t.pts)}">${s(t.pts)}</td></tr>`).join('')}</tbody></table></div>
<p class="muted">「最大回落」是資金曲線從最高點往下掉最多的幅度，代表這個方法最難熬的時候會賠多少。參數可以在「規則明細」調整。</p>`);
  }
  P.rank = { render: rank };
  X['page-rank'] = ['排行榜怎麼看', '<ul><li>每一列是一條交易規則，依過去的總損益排序。</li><li>勝率＝賺錢的交易佔幾成；最大回落＝最慘的時候從高點賠回多少。</li><li>「一直做多」是對照組：如果某條規則連它都贏不了，就沒必要用。</li><li>點進去可以看資金曲線和每一筆交易。</li></ul>'];

  /* ================= ④ 模擬單驗證 ================= */
  const optPrice = (k, cp) => { const r = S.chain.rows.find(x => x.k === k); return r ? Calc.mid(cp === 'C' ? r.c : r.p) : null };
  const curPx = t => t.kind === 'fut' ? U() : optPrice(t.k, t.cp);
  async function paper(el) {
    const list = await Store.load('paper'), pre = S.paperPre || {}; S.paperPre = null; if (S.route !== 'paper') return;
    const ks = S.chain.rows.map(r => r.k);
    el.innerHTML = `<section class="hero" id="pph"></section>
<div class="cols"><form class="sec form" id="pp"><h2>下一張模擬單</h2>
<div class="seg2"><label><input type="radio" name="q_kind" value="opt"${pre.k || !pre.kind ? ' checked' : ''}> 選擇權</label><label><input type="radio" name="q_kind" value="fut"${pre.kind === 'fut' ? ' checked' : ''}> 台指期</label></div>
<div id="q_opt" class="g3"><label>履約價<select id="q_k">${ks.map(k => `<option${k === (pre.k || S.chain.atm) ? ' selected' : ''}>${k}</option>`).join('')}</select></label>
<label>買權／賣權<select id="q_cp"><option value="C">買權（Call）</option><option value="P">賣權（Put）</option></select></label></div>
<div id="q_fut"><label>商品<select id="q_code">${FUT.map(f => `<option value="${f[0]}">${f[1]}（每點 ${f[2]} 元）</option>`).join('')}</select></label></div>
<div class="seg2"><label><input type="radio" name="q_dir" value="1" checked> 買進</label><label><input type="radio" name="q_dir" value="-1"> 賣出</label></div>
<div class="g3"><label>口數<input id="q_qty" type="number" inputmode="numeric" min="1" value="1"></label>
<label>成交價<input id="q_px" type="number" inputmode="decimal" step="0.1" placeholder="留空＝用現價"></label></div>
<label>理由<input id="q_note" maxlength="120" placeholder="例如：照均線交叉訊號"></label>
<p class="calc" id="q_now"></p><button class="pri big">建立模擬單</button></form>
<section class="sec"><h2>持有中</h2><div id="q_open"></div><h2 style="margin-top:18px">已平倉</h2><div id="q_done"></div><p class="muted">${Store.where()}。模擬單用現價成交，不計手續費與稅。</p></section></div>`;
    const kind = () => el.querySelector('[name=q_kind]:checked').value;
    const sync = () => {
      const o = kind() === 'opt'; $('q_opt').hidden = !o; $('q_fut').hidden = o;
      const px = o ? optPrice(+$('q_k').value, $('q_cp').value) : U();
      $('q_now').innerHTML = `現價 <b>${n(px, o ? 1 : 0)}</b>${o ? `，一口 ${money(px)} 元` : ''}`;
    };
    el.querySelector('#pp').addEventListener('input', sync); sync();
    el.querySelector('#pp').onsubmit = async e => {
      e.preventDefault();
      const o = kind() === 'opt', k = +$('q_k').value, cp = $('q_cp').value, code = $('q_code').value;
      const px = $('q_px').value ? +$('q_px').value : o ? optPrice(k, cp) : U();
      if (!(px > 0)) { toast('這個價位目前沒有價格'); return }
      const t = { id: Date.now().toString(36), t: new Date().toISOString(), kind: o ? 'opt' : 'fut', k: o ? k : null, cp: o ? cp : null, code: o ? null : code,
        name: o ? `TXO ${n(k)} ${cp === 'C' ? '買權' : '賣權'}` : (FUT.find(f => f[0] === code) || FUT[0])[1], mult: o ? 50 : fmult(code),
        dir: +el.querySelector('[name=q_dir]:checked').value, qty: Math.max(1, +$('q_qty').value || 1), entry: px, note: $('q_note').value.trim(), exp: o ? S.chain.expiry : null };
      await Store.save('paper', [t, ...list]); toast('模擬單已建立'); paper(el);
    };
    paperLists(el);
  }
  async function paperLists(el) {
    const list = await Store.load('paper'), op = list.filter(t => t.exit == null), dn = list.filter(t => t.exit != null);
    const pnl = (t, px) => px == null ? null : (px - t.entry) * t.dir * t.qty * t.mult;
    const unreal = op.reduce((a, t) => a + (pnl(t, curPx(t)) || 0), 0), real = dn.reduce((a, t) => a + pnl(t, t.exit), 0), wins = dn.filter(t => pnl(t, t.exit) > 0).length;
    const h = $('pph'); if (h) h.innerHTML = `<h1>已實現 <span class="${cls(real)}">${s(real)} 元</span>，未實現 <span class="${cls(unreal)}">${s(unreal)} 元</span></h1><p>已平倉 ${dn.length} 筆，勝率 ${dn.length ? n(wins / dn.length * 100, 0) + '%' : '–（尚無平倉）'}；持有中 ${op.length} 筆。用模擬單先驗證訊號，再決定要不要真的下單。</p>`;
    const row = (t, px, done) => { const v = pnl(t, px); return `<div class="item"><div class="ih"><b>${t.dir > 0 ? '買進' : '賣出'} ${esc(t.name)} × ${t.qty}</b><b class="${cls(v)}">${v == null ? '無報價' : s(v) + ' 元'}</b></div>
<p>${n(t.entry, 1)} → ${n(px, 1)}（${s(px == null ? null : (px - t.entry) * t.dir, 1)} 點）${t.exp ? '・' + esc(t.exp) : ''}</p><p class="muted">${new Date(t.t).toLocaleString('zh-TW', { hour12: false })}${done ? ' → ' + new Date(t.tExit).toLocaleString('zh-TW', { hour12: false }) : ''}${t.note ? '・' + esc(t.note) : ''}</p>
<div class="acts">${done ? '' : `<button class="pri" data-close="${t.id}">用現價平倉</button>`}<button data-del="${t.id}">刪除</button></div></div>` };
    const a = el.querySelector('#q_open'), b = el.querySelector('#q_done'); if (!a) return;
    a.innerHTML = op.length ? op.map(t => row(t, curPx(t), false)).join('') : '<p class="muted">沒有持有中的模擬單。</p>';
    b.innerHTML = dn.length ? dn.map(t => row(t, t.exit, true)).join('') : '<p class="muted">還沒有平倉紀錄。</p>';
    const act = async e => {
      const c = e.target.closest('[data-close]'), d = e.target.closest('[data-del]');
      if (c) { const px = curPx(list.find(t => t.id === c.dataset.close)); if (px == null) { toast('沒有報價，無法平倉'); return } await Store.save('paper', list.map(t => t.id === c.dataset.close ? { ...t, exit: px, tExit: new Date().toISOString() } : t)); paperLists(el) }
      if (d) { await Store.save('paper', list.filter(t => t.id !== d.dataset.del)); paperLists(el) }
    };
    a.onclick = act; b.onclick = act;
  }
  P.paper = { render: paper, tick: paperLists };
  X['page-paper'] = ['模擬單怎麼用', '<ul><li>選擇權或台指期都可以下，價格預設用現價，也可以自己填。</li><li>持有中的單會跟著報價即時算損益；按「用現價平倉」就結算。</li><li>上方會統計已實現、未實現損益與勝率。</li><li>在 T 字報價點任一列，也可以直接「用這個履約價下模擬單」。</li><li>完全是模擬，不會送出任何真實委託。</li></ul>'];

  /* ================= ④ 規則明細 ================= */
  function rules(el) {
    const p = params(), now = new Map(results().map(x => [x.r.id, x]));
    el.innerHTML = `<section class="hero"><h1>${Calc.RULES.length} 條規則，參數都可以調</h1><p>改完參數按「套用」，排行榜和總覽的訊號會一起更新。</p></section>
<form class="sec form" id="rf">${Calc.RULES.map(r => `<div class="item"><div class="ih"><b>${r.name}</b><small class="muted">目前部位</small>${dirTxt(now.get(r.id)?.now)}</div><p>${r.plain}</p>
${r.params.length ? `<div class="g3">${r.params.map(([k, t]) => `<label>${t}<input type="number" inputmode="numeric" id="r_${k}" value="${p[k]}"></label>`).join('')}</div>` : ''}
<p class="muted">回測：${now.get(r.id)?.n ?? 0} 筆、勝率 ${n(now.get(r.id)?.win, 0)}%、${s(now.get(r.id)?.total)} 點</p></div>`).join('')}
<div class="row"><button type="button" id="r_reset">恢復預設</button><button class="pri">套用</button></div></form>
<section class="sec"><h2>回測的共同假設</h2><ul><li>用台指期日 K：昨天收盤算訊號，今天開盤價進出。</li><li>1 口大台，每點 200 元；不計手續費、期交稅、滑價。</li><li>同一時間只會有一個方向的部位。</li></ul></section>`;
    el.querySelector('#rf').onsubmit = e => { e.preventDefault(); const np = {}; for (const r of Calc.RULES) for (const [k] of r.params) { const v = +$('r_' + k).value; if (v > 0) np[k] = v } S.params = np; save('txo.params', JSON.stringify(np)); toast('已套用'); rules(el) };
    $('r_reset').onclick = () => { S.params = {}; save('txo.params', '{}'); rules(el) };
  }
  // 即時重算方向徽章；表單有改過還沒套用就不重繪，避免洗掉輸入
  P.rules = { render: rules, tick: el => { const p = params(), dirty = Calc.RULES.some(r => r.params.some(([k]) => { const x = $('r_' + k); return x && String(x.value) !== String(p[k]) })); if (!dirty) rules(el) } };
  X['page-rules'] = ['規則明細怎麼看', '<ul><li>每條規則都用白話寫出它在判斷什麼。</li><li>數字欄位是參數，例如均線用幾天，可以自己改。</li><li>改完按「套用」，所有用到這些規則的地方都會更新，參數會記在這台裝置。</li></ul>'];

  /* ================= ⑤ 我的帳戶 ================= */
  async function account(el) {
    if (!el.querySelector('[data-acct]')) el.innerHTML = '<p class="empty">載入帳戶中…</p>'; // 先顯示載入，不要停在上一頁畫面；每30秒重算時不閃回載入中
    await loadAccount(); if (S.route !== 'account') return;
    const a = S.account; if (!a) { el.innerHTML = '<section class="hero" data-acct><h1>我的帳戶</h1><p>尚未連上本機後端，讀不到真實帳戶。電腦後端開好、群益連上後，這頁自動顯示權益數、保證金與未平倉部位（只讀，不下單）。</p></section>'; return }
    if (!a.demo && (a.available || a.state)) {  // 群益真實帳戶（只讀）
      el.innerHTML = `<section class="hero" data-acct><h1>我的帳戶（群益只讀）</h1><p>權益數、保證金與未平倉部位，資料只在本機後端與這個瀏覽器顯示，不上傳、不下單。</p></section>
<section class="sec">${realAccountHTML(a)}</section>
<p class="muted">每 30 秒由後端自動重新查詢。讀不到時多半是憑證未安裝/未驗證，照上方提示裝好群益 WebCA 憑證後重開後端。</p>`;
      return;
    }
    const allPos = a.positions || [], st = a.settled || [], sk = a.stocks || [], ln = a.loans || [];
    // 示範帳戶：已到期合約不可還列未平倉（TXO M/D 結算日、台指期 N月合約，2026-12-25檢測B10）
    const demoExpired = name => { if (!a.demo) return false;
      const tp = new Date(Date.now() + 8 * 36e5), ty = tp.getUTCFullYear(), tm = tp.getUTCMonth() + 1, td = tp.getUTCDate();
      const m1 = String(name).match(/(\d{1,2})\/(\d{1,2})/);
      if (m1) { const y = (+m1[1] < tm - 6) ? ty + 1 : ty;
        return Date.UTC(y, +m1[1] - 1, +m1[2]) < Date.UTC(ty, tm - 1, td); }
      const m2 = String(name).match(/(\d{1,2})月/);
      if (m2) return +m2[1] < tm || (+m2[1] === tm && td > 21); // 月合約第三週三後視為已結算
      return false; };
    const pos = allPos.filter(p => !demoExpired(p.name));
    const expiredPos = allPos.filter(p => demoExpired(p.name));
    const upnl = p => (p.last - p.avg) * (p.side === '多' ? 1 : -1) * p.qty * p.mult;
    const rp = t => (t.close - t.open) * (t.side === '多' ? 1 : -1) * t.qty * t.mult;
    const use = a.margin_used / (a.equity || 1) * 100;
    el.innerHTML = `${a.demo ? '<p class="banner">示範資料：串上券商 API 後，這裡會顯示你真實的帳戶。</p>' : ''}
<section class="hero" data-acct><h1>權益數 ${n(a.equity)} 元，${a.demo ? '示範損益（非今日真實損益）' : '今天'} <span class="${cls(a.pnl_today)}">${s(a.pnl_today)} 元</span></h1><p>保證金用了 ${n(use, 0)}%，還有 ${n(a.margin_avail)} 元可以用。</p></section>
<div class="kpis">${kpi('a-eq', '權益數', n(a.equity), '帳戶現在值多少')}${kpi('a-mg', '已用保證金', n(a.margin_used), `佔 ${n(use, 0)}%`)}${kpi('a-mg', '可用保證金', n(a.margin_avail), '還能拿來下單的錢')}${kpi('a-eq', a.demo ? '示範損益' : '今日損益', s(a.pnl_today), a.demo ? '示範資料，非今日真實損益' : '含未平倉的漲跌', cls(a.pnl_today))}</div>
<div class="meter"><i style="width:${Math.min(100, use)}%" class="${use > 70 ? 'hot' : ''}"></i></div><p class="muted">保證金使用率${use > 70 ? '偏高，行情不利時容易被追繳' : '還在安全範圍'}。</p>
<section class="sec"><h2>未平倉部位</h2>${pos.length ? '' : '<p class="empty">目前沒有未平倉部位。</p>'}${expiredPos.length ? `<p class="muted">示範資料裡 ${expiredPos.length} 筆已到期合約（${expiredPos.map(p => esc(p.name)).join('、')}）已結算、不列未平倉。</p>` : ''}<div class="scroll"><table class="dt"><thead><tr><th>商品</th><th>方向</th><th>口數</th><th>均價</th><th>現價</th><th>未實現損益</th></tr></thead><tbody>${pos.map(p => `<tr><td class="tl">${esc(p.name)}</td><td>${esc(p.side)}</td><td>${p.qty}</td><td>${n(p.avg, 1)}</td><td>${n(p.last, 1)}</td><td class="${cls(upnl(p))}">${s(upnl(p))}</td></tr>`).join('')}</tbody></table></div></section>
<section class="sec"><h2>沖銷紀錄</h2><div class="scroll"><table class="dt"><thead><tr><th>日期</th><th>商品</th><th>方向</th><th>口數</th><th>進</th><th>出</th><th>已實現損益</th></tr></thead><tbody>${st.map(t => `<tr><td>${esc(t.d)}</td><td class="tl">${esc(t.name)}</td><td>${esc(t.side)}</td><td>${t.qty}</td><td>${n(t.open, 1)}</td><td>${n(t.close, 1)}</td><td class="${cls(rp(t))}">${s(rp(t))}</td></tr>`).join('')}</tbody></table></div><p class="muted">「沖銷」就是平倉：把原本的部位反向買賣掉，損益才算真的實現。</p></section>
<div class="cols"><section class="sec"><h2>股票庫存</h2><div class="scroll"><table class="dt"><thead><tr><th>股票</th><th>股數</th><th>成本</th><th>現價</th><th>損益</th></tr></thead><tbody>${sk.map(x => `<tr><td class="tl">${esc(x.code)} ${esc(x.name)}</td><td>${n(x.qty)}</td><td>${n(x.avg, 2)}</td><td>${n(x.last, 2)}</td><td class="${cls(x.last - x.avg)}">${s((x.last - x.avg) * x.qty)}</td></tr>`).join('')}</tbody></table></div></section>
<section class="sec"><h2>貸款</h2>${ln.map(l => `<div class="item"><div class="ih"><b>${esc(l.name)}</b><b>${n(l.amount)} 元</b></div><p>年利率 ${n(l.rate, 2)}%・擔保品 ${esc(l.collateral)}</p><p>維持率 <b class="${l.maintenance < 140 ? 'g' : ''}">${n(l.maintenance, 1)}%</b>：${l.maintenance < 130 ? '低於 130%，可能被要求補繳' : '擔保品價值夠，安全'}</p></div>`).join('') || '<p class="muted">沒有貸款</p>'}</section></div>
<p class="muted">資料來源：${esc(a.source || '')}。</p>`;
  }
  P.account = { render: account, every: 30000 };
  Object.assign(X, {
    'a-eq': ['權益數', '<p>期貨帳戶現在的總價值＝存進去的錢＋已實現損益＋未平倉部位的漲跌。</p><p>今日損益是今天這些變動的合計。</p>'],
    'a-mg': ['保證金', '<p>下期貨、賣選擇權要先押在帳戶裡的錢。</p><ul><li>已用保證金：目前部位押住的金額。</li><li>可用保證金：還能拿來開新部位的錢。</li><li>如果虧損讓權益數掉到「維持保證金」以下，券商會要求補錢（追繳）。</li></ul>'],
    'page-account': ['我的帳戶怎麼看', '<ul><li>權益數、保證金：期貨帳戶的健康狀況。</li><li>未平倉部位：手上還抱著的單，以及現在賺賠多少。</li><li>沖銷紀錄：已經平倉的單和實際損益。</li><li>股票庫存、貸款：證券帳戶的部分。</li><li>群益連上後顯示真實權益/保證金/部位（只讀）；讀不到會提示憑證問題。</li></ul>'],
  });

  // T 字報價的「用這個履約價下模擬單」
  document.addEventListener('click', e => { const b = e.target.closest('[data-paper]'); if (b) { S.paperPre = { k: +b.dataset.paper }; close(); location.hash = 'paper' } });
})();
