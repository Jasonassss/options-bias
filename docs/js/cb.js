/* CB可轉債專頁：均價/破百/ABC水位＋CB溫度2.0分布＋櫃買相對強弱四格＋融資清洗120天＋賣回/到期180天清單＋鄭詩翰結合判讀。資料 market.json cb/otc_rs/margin（每日盤後自動）。 */
(() => {
  const ld = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d } catch (e) { return d } };
  let lastKey = '';
  function render(el) {
    const cb = S.market?.cb;
    let cfg = Object.assign({ avg: '', below: '', date: '' }, ld('txo.cbTemp.v1', {}));
    const avg = cb?.avg ?? (+cfg.avg || null);
    const below = cb?.below_pct ?? (cfg.below === '' ? null : +cfg.below);
    const plan = avg == null ? null
      : avg > 105 && (below == null || below < 40) ? ['A 積極水位', 'r', 'CB均價>105且破百<40%：作者劇本說可提高水位；但2007年以來九成五的日子都符合，回測跟任意一天一樣，不能當加碼理由']
      : avg < 100 || (below != null && below > 45) ? ['C 保守水位', 'g', 'CB均價<100或破百>45%：作者劇本說降水位；但回測這是最冷的時候，要配合加權有沒有站回87日線，不宜只因為這條砍在低點']
      : ['B 中性水位', '', '均價已過105但破百還在40–45%（或均價100–105）：作者劇本是不加碼不恐慌；破百40%以上其實已經是歷次風暴的低溫，以上方CB預警為準'];
    // 鄭詩翰結合：43MA生命線（台指期日K）
    const bars = (S.market?.kline || []).filter(b => b.c > 0);
    let life = '43MA資料不足';
    if (bars.length >= 43) {
      const ma43 = bars.slice(-43).reduce((a, b) => a + b.c, 0) / 43;
      const close = bars[bars.length - 1].c;
      let streak = 0; for (let i = bars.length - 1; i >= 42; i--) { const m = bars.slice(i - 42, i + 1).reduce((a, b) => a + b.c, 0) / 43; if ((bars[i].c >= m) === (close >= ma43)) streak++; else break; }
      life = close >= ma43 ? `台指期在43MA（${n(ma43)}）上方第${streak}天${streak >= 3 ? '，已站穩＝短波安全期（△普通）' : '，還沒站穩2–3天先觀察'}`
        : `台指期在43MA（${n(ma43)}）下方第${streak}天，短波安全期未到，站回站穩2–3天才轉強`;
    }

    // 鄭詩翰 VIX 背離自動偵測（2026-12-21 加入CB頁）：加權/台指期破20日低、台VIX未創20日高
    const vixMap = {}; (S.market?.vix || []).forEach(x => { if (x.v > 0) vixMap[x.d] = x.v });
    const aligned = (S.market?.taiex || []).filter(x => vixMap[x.d]).map(x => ({ d: x.d, c: x.v, vix: vixMap[x.d] }));
    const lowMap = {}; bars.forEach(b => { lowMap[b.d] = b.l });
    if (window.__taiexLows) Object.assign(lowMap, window.__taiexLows);
    else if (!window.__taiexLowsLoading) { window.__taiexLowsLoading = 1;
      getJSON('data/multik.json?t=' + Math.floor(Date.now() / 600000), 8000).then(m => {
        window.__taiexLows = {}; (m?.items?.taiex?.bars || []).forEach(b => { window.__taiexLows[b.d] = b.l }); render(el);
      }).catch(() => {}); }
    let vixHtml = '<p class="muted">VIX背離：資料不足（需加權與台VIX同日至少21筆）。</p>';
    if (aligned.length >= 21) {
      const ev = [], evIntra = []; let lastEv = -99, lastIntra = -99;
      for (let i = 19; i < aligned.length; i++) {
        const prior = aligned.slice(i - 19, i), vixHi = Math.max(...prior.map(x => x.vix));
        if (aligned[i].c <= Math.min(...prior.map(x => x.c)) && aligned[i].vix < vixHi && i - lastEv > 5) { ev.push(i); lastEv = i; }
        const lows = prior.map(x => lowMap[x.d]).filter(x => x > 0);
        if (lowMap[aligned[i].d] > 0 && lows.length >= 15 && lowMap[aligned[i].d] <= Math.min(...lows) && aligned[i].vix < aligned[i - 1].vix && i - lastIntra > 5) { evIntra.push(i); lastIntra = i; }
      }
      const stat = (list, h) => { const rs = list.filter(i => i + h < aligned.length).map(i => aligned[i + h].c / aligned[i].c - 1);
        return rs.length ? `${rs.length}次勝${Math.round(rs.filter(r => r > 0).length / rs.length * 100)}%均${(rs.reduce((a, b) => a + b, 0) / rs.length * 100).toFixed(2)}%` : '樣本不足'; };
      const cur = aligned[aligned.length - 1], prior20 = aligned.slice(-20, -1);
      const isDiv = cur.c <= Math.min(...prior20.map(x => x.c)) && cur.vix < Math.max(...prior20.map(x => x.vix));
      const last = evIntra.length ? aligned[evIntra[evIntra.length - 1]] : null;
      const since = last ? ((cur.c / last.c - 1) * 100).toFixed(1) : null;
      try { const log = ld('txo.vixdivlog', []); const rec = { d: cur.d, div: isDiv, vix: cur.vix, c: cur.c };
        if (!log.length || log[log.length - 1].d !== cur.d) { log.push(rec); save('txo.vixdivlog', JSON.stringify(log.slice(-400))); } } catch (e) {}
      vixHtml = `<h3>鄭詩翰 VIX 背離（自動偵測）</h3>
<p style="font-size:17px"><b>${isDiv ? '● 背離觸發中' : '目前無背離'}</b>（${cur.d}：加權 ${n(cur.c)}、台VIX ${cur.vix.toFixed(2)}，前20日VIX高 ${Math.max(...prior20.map(x => x.vix)).toFixed(2)}）。白話：指數破底但恐慌沒創新高＝聰明錢可能進場，只當分批低接觀察、不是見底保證。</p>
<ul class="cmp-why">
<li><b>定義（寫死）：</b>收盤版＝加權收盤創20日新低且台VIX未創20日新高；盤中版＝加權盤中低創20日新低且VIX較前日下降（作者12/16案例：盤中破底34,847、VIX降至39.11，收盤未破底故收盤版不觸發）。</li>
<li><b>最近盤中版事件：</b>${last ? `${last.d}（加權收 ${n(last.c)}、VIX ${last.vix.toFixed(2)}），至今 ${since}%` : '無'}；事件清單：${evIntra.map(i => aligned[i].d).join('、') || '無'}。</li>
<li><b>回測（本站即時重算，${aligned[0].d}~${cur.d}共${aligned.length}天，期交所只保留近幾個月）：</b>收盤版${ev.length}次，5日${stat(ev, 5)}、20日${stat(ev, 20)}；盤中版${evIntra.length}次，5日${stat(evIntra, 5)}、20日${stat(evIntra, 20)}。近期單一崩跌段背離後照樣大跌，短線不可靠。</li>
<li><b>長樣本（STRATEGIES.md，TXO結算價重算VIX與官方相關0.97）：</b>2010–2026共10次，60日上漲90%均+6.0%（平常67%/+2.9%），5–20日跟平常差不多。結論：△普通、只看60日分批，不當短線抄底；⑦準確度同步，08:35每日結算5/20/60日（txo.vixdivlog）。失效：再破背離日低點且VIX創波段新高。</li>
</ul>`;
    }

    // ---- CB溫度2.0分布（鄭詩翰判底核心：<110%占比與PR75）----
    let distHtml = '';
    if (cb?.dist?.length) {
      try { const log = ld('txo.cbdistlog', []); const rec = { d: cb.d, avg: cb.avg, p75: cb.p75, p90: cb.p90, below110: cb.below110_pct, below100: cb.below_pct };
        if (!log.length || log[log.length - 1].d !== cb.d) { log.push(rec); save('txo.cbdistlog', JSON.stringify(log.slice(-400))); } } catch (e) {}
      const bar = pct => `<div style="background:#2a2026;border-radius:6px;height:16px;min-width:120px"><div style="width:${Math.min(100, pct)}%;height:16px;border-radius:6px;background:#c65d8f"></div></div>`;
      distHtml = `<h3>CB溫度2.0：價格分布（不只看均價）</h3>
<div class="kpis">
<div class="kpi"><span>PR75（75%在這之下）</span><b class="num" style="font-size:30px">${cb.p75?.toFixed(1) ?? '–'}</b><small>作者判底核心之一</small></div>
<div class="kpi"><span>PR90（90%在這之下）</span><b class="num" style="font-size:30px">${cb.p90?.toFixed(1) ?? '–'}</b><small>高價尾巴有多長</small></div>
<div class="kpi"><span>低於110占比</span><b class="num" style="font-size:30px">${cb.below110_pct ?? '–'}%</b><small>作者判底核心之一</small></div>
${cb.traded != null ? `<div class="kpi"><span>${cb.d ? cb.d.slice(5).replace('-', '/') + ' 有成交' : '有成交'}</span><b class="num" style="font-size:30px">${cb.traded}/${cb.n}</b><small>共${n(cb.vol)}張，其餘用參考價</small></div>` : `<div class="kpi"><span>舊價格檔數</span><b class="num" style="font-size:30px">${cb.stale30 ?? '–'}</b><small>超過30天沒成交用舊收盤</small></div>`}
</div>
<div class="scroll"><table class="mini"><thead><tr><th>CB價格區間</th><th>檔數</th><th>占比</th><th></th></tr></thead><tbody>
${cb.dist.map(b => `<tr><td>${esc(b.label)}</td><td class="num">${b.n}</td><td class="num">${b.pct}%</td><td>${bar(b.pct)}</td></tr>`).join('')}
</tbody></table></div>
<ul class="cmp-why">
<li><b>白話：</b>均價會被少數高價CB拉高（目前均價${cb.avg}但中位數只有${cb.median}，≥120的尾巴占${cb.dist[5]?.pct ?? '–'}%）。PR75=把全部CB由低到高排，75%那一檔的價格；低於110占比=有多少CB還沒被炒上去。兩個一起看，才知道是「全面回暖」還是「少數飆股拉均價」。</li>
<li><b>作者判底參照（2022年底）：</b>低於110占比86%、PR75只有103.65。目前低於110占比${cb.below110_pct}%、PR75 ${cb.p75}——離2022年底那種全面便宜還很遠，不要把現在當歷史大底。</li>
<li><b>固定門檻會漂移✗：</b>110/103.65是當年市場結構下的數字，CB檔數、利率、發行條件變了門檻就該重估；2007年起的歷史已重建（見上方CB預警），不把固定數字當永遠有效的買訊。逐檔轉換價值/溢價率見上方專區：現行轉換價改用公開資訊觀測站月檔（公開清單只有發行時轉換價、沒含調整，不可用），期別與覆蓋率明標。</li>
</ul>`;
    }

    // ---- 櫃買相對強弱四格（櫃買代理006201 vs 加權，各自對87MA）----
    let rsHtml = '';
    const rs = S.market?.otc_rs;
    if (rs) {
      try { const log = ld('txo.otcrslog', []); const rec = { d: rs.d, state: rs.state, rs60: rs.rs60, otcDist: rs.otc_dist_pct, twDist: rs.tw_dist_pct };
        if (!log.length || log[log.length - 1].d !== rs.d) { log.push(rec); save('txo.otcrslog', JSON.stringify(log.slice(-400))); } } catch (e) {}
      const names = { both_up: '雙強（櫃買、加權都在87MA上）', divergence: '背離（櫃買弱、加權強）',
        otc_up_tw_down: '櫃強權弱（櫃買在87MA上、加權在下）', both_down: '雙弱（櫃買、加權都在87MA下）' };
      const bt = rs.backtest || {};
      const cell = (key, lab) => { const b = bt[key]; if (!b) return '';
        const cur = rs.state === key;
        return `<tr${cur ? ' style="outline:2px solid #c65d8f"' : ''}><td><b>${lab}${cur ? ' ←目前' : ''}</b></td><td class="num">${b.days ?? '–'}天</td><td class="num">${b.d20 ? b.d20.win + '%／' + (b.d20.avg > 0 ? '+' : '') + b.d20.avg + '%' : '–'}</td><td class="num">${b.d60 ? b.d60.win + '%／' + (b.d60.avg > 0 ? '+' : '') + b.d60.avg + '%' : '–'}</td></tr>`; };
      rsHtml = `<h3>櫃買相對強弱四格（鄭詩翰87MA）</h3>
<p style="font-size:17px"><b>目前：${names[rs.state] || rs.state}</b>，已持續第${rs.streak}個交易日（自${rs.since}）。櫃買代理006201收${rs.otc_close}、距87MA ${rs.otc_dist_pct}%；加權${n(rs.tw_close)}、距87MA ${rs.tw_dist_pct}%（${rs.d}${rs.stale ? '，⚠本次抓取失敗沿用上次' : ''}）。87MA口徑：本卡用加權日K 87日均線，上方CB預警卡用其20年序列87日線，起算資料不同、數字差約0.2個百分點屬口徑差，方向判讀相同、不要當兩個訊號。</p>
<p><b>RS60 ${rs.rs60}%</b>（近60日櫃買代理${rs.otc60_pct}% vs 加權${rs.tw60_pct}%的相對差距；負數=中小型股跑輸大型股）。白話：櫃買是中小型股溫度計，它先弱、加權靠權值股硬撐，就是「背離」；兩個都弱代表不是單一族群問題。</p>
<div class="scroll"><table class="mini"><thead><tr><th>狀態（2016起回測）</th><th>天數</th><th>後20日勝率／均</th><th>後60日勝率／均</th></tr></thead><tbody>
${cell('both_up', '雙強')}${cell('divergence', '背離（櫃弱權強）')}${cell('otc_up_tw_down', '櫃強權弱')}${cell('both_down', '雙弱')}
<tr><td>任意一天（基準）</td><td class="num">–</td><td class="num">${bt.base?.d20.win}%／+${bt.base?.d20.avg}%</td><td class="num">${bt.base?.d60.win}%／+${bt.base?.d60.avg}%</td></tr>
</tbody></table></div>
<ul class="cmp-why">
<li><b>怎麼用：</b>背離「狀態持續中」後60日明顯弱於基準（勝率${bt.divergence?.d60.win}%、均${bt.divergence?.d60.avg}% vs 基準${bt.base?.d60.win}%／+${bt.base?.d60.avg}%），是中線降風險的背景；雙弱後60日也弱於基準但比背離好（跌深反彈混在裡面）。櫃強權弱反而最強。</li>
<li><b>背離首日當賣訊✗：</b>背離第一天後60日勝率${bt.divergence_first?.d60.win}%、均+${bt.divergence_first?.d60.avg}%（${bt.divergence_first?.d60.n}次），第一天就賣/做空反而賣在反彈前；要看的是狀態拖久、RS60繼續惡化。RS60分桶後60日：${(bt.rs60_buckets || []).map(b => esc(b.label) + ' ' + b.d60.win + '%／' + (b.d60.avg > 0 ? '+' : '') + b.d60.avg + '%').join('；')}——RS60越負、後續越弱，單調性比四格更清楚。</li>
<li><b>資料誠實標示：</b>櫃買指數公開長歷史不足（Yahoo無櫃買指數、櫃買中心只給當月），用元大富櫃50 ETF 006201當代理（成分是櫃買大型股、不是全部櫃買），樣本${rs.sample?.from}~${rs.sample?.to}共${rs.sample?.n}天、回測自2016年、重疊樣本。每日記錄txo.otcrslog供08:35結算20/60日。不改法人燈號。</li>
</ul>`;
    }

    // ---- 融資清洗120天計時器 ----
    let marginHtml = '';
    const mg = S.market?.margin, tm = mg?.timer;
    if (tm) {
      try { const log = ld('txo.margintimerlog', []); const rec = { d: tm.now_d, yi: tm.now_yi, drop: tm.drop_pct, t0: tm.t0 };
        if (!log.length || log[log.length - 1].d !== tm.now_d) { log.push(rec); save('txo.margintimerlog', JSON.stringify(log.slice(-400))); } } catch (e) {}
      const remainToday = tm.end_d ? Math.ceil((new Date(tm.end_d) - new Date()) / 864e5) : null;
      marginHtml = `<h3>融資清洗120天計時器（鄭詩翰，待驗證）</h3>
<div class="kpis">
<div class="kpi"><span>上市融資（${tm.now_d}）</span><b class="num" style="font-size:30px">${n(tm.now_yi)}億</b><small>證交所MI_MARGN</small></div>
<div class="kpi"><span>自高峰回落</span><b class="num" style="font-size:30px">${tm.drop_pct}%</b><small>高峰${tm.peak_d} ${n(tm.peak_yi)}億</small></div>
<div class="kpi"><span>觸發日T0（回落≥30%）</span><b style="font-size:24px">${tm.t0 || '尚未觸發'}</b><small>門檻${n(tm.trigger_yi)}億以下</small></div>
<div class="kpi"><span>T0+120天倒數</span><b class="num" style="font-size:30px">${remainToday == null ? '–' : remainToday + '天'}</b><small>${tm.end_d ? '到' + tm.end_d : ''}（日曆天）</small></div>
</div>
<ul class="cmp-why">
<li><b>白話：</b>融資=散戶借錢買股還沒還的總額。從高峰砍掉三成以上叫「清洗」（借錢的人被迫賣股還錢）；主張是清洗後約120天內籌碼才沉澱、行情才有機會重新走多。計時器只是日曆，不是到期就漲的保證。</li>
<li><b>本波：</b>上市融資${tm.peak_d}高峰${n(tm.peak_yi)}億→${tm.now_d} ${n(tm.now_yi)}億（${tm.drop_pct}%），${tm.t0}首度跌破三成門檻${n(tm.trigger_yi)}億觸發，120天到${tm.end_d}。期間加權自觸發日低點反彈中，仍要配合43MA/87MA站回確認，不單看計時器抄底。</li>
<li><b>口徑與證據：</b>${esc(tm.anchor_total)}。歷史上「融資砍三成」完成樣本只有5次（2015/2018/2020/2022/2025月頻抽樣，觸發後120個交易日全漲均+14.7%，但中途最大回撤達-10.9%；注意回測是120個交易日、計時器倒數是120日曆天，兩者不同），分級？待驗證；每日記錄txo.margintimerlog，08:35結算觸發後20/60/120日。歷史序列累積${tm.hist_n}筆（自${tm.hist_from}，管線每日回補缺漏）。</li>
</ul>`;
    }

    // ---- CB賣回/到期180天風險清單 ----
    let riskHtml = '';
    if (cb?.risk180?.length) {
      // 同日同檔賣回+到期合併成一列（種類併寫）；剩天以今天（台北）重算，不用資料日舊值（2026-12-24檢測）
      const tpToday = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
      const riskMap = new Map();
      for (const e of cb.risk180) { const k = e.d + '|' + e.code;
        if (riskMap.has(k)) { const o = riskMap.get(k); if (!o.kind.includes(e.kind)) o.kind += '＋' + e.kind; }
        else riskMap.set(k, { ...e, days: Math.round((Date.parse(e.d) - Date.parse(tpToday)) / 864e5) }); }
      const allRisk = [...riskMap.values()];
      cb.risk180 = allRisk.filter(e => e.days >= 0); // 已過期賣回/到期不混入未來180天清單（2026-12-28檢測-3/-1天）
      const expiredN = allRisk.length - cb.risk180.length;
      riskHtml = `<h3>CB賣回／到期180天清單（${cb.risk180.length}件）</h3>
<p class="muted">賣回=持有人可把CB賣回公司拿回約100元；到期=公司要還本金。價格明顯低於賣回價、或到期金額大的，要留意公司還款能力；這是風險清單、不是買賣訊號。當天沒成交的用櫃買參考價。${expiredN ? `另有 ${expiredN} 件日期已過（資料日後到期/賣回），已移出清單不列。` : ''}</p>
<div class="scroll"><table class="mini"><thead><tr><th>日期</th><th>剩天</th><th>種類</th><th>代碼</th><th>名稱</th><th>最近價</th><th>賣回價</th><th>餘額億</th></tr></thead><tbody>
${cb.risk180.map(e => `<tr><td>${e.d}</td><td class="num">${e.days}</td><td>${esc(e.kind)}</td><td>${esc(e.code)}</td><td>${esc(e.name)}</td><td class="num">${e.price ?? '–'}${e.price_d ? '<br><small>' + e.price_d + '</small>' : ''}</td><td class="num">${e.put_price ?? '–'}</td><td class="num">${e.outstanding_yi > 0 ? e.outstanding_yi : '–'}</td></tr>`).join('')}
</tbody></table></div>`;
    }

    const daysMay = Math.ceil((new Date('2027-05-01') - new Date()) / 864e5);
    const hist = (cb?.history || []).slice(-30).reverse();
    const inp = 'style="width:110px;font-size:16px;padding:7px 9px;background:#151012;border:1px solid var(--line);border-radius:8px;color:var(--ink)"';
    el.innerHTML = `<section class="sec"><h2>⑨ CB可轉債專頁（鄭詩翰CB策略）</h2>
<div id="cbWarn"></div>
<div id="cbPremium"></div>
<h3>${cb?.d ? cb.d.slice(5).replace('-', '/') + ' 的' : ''}CB溫度與作者ABC劇本${typeof twClosedNote === 'function' && twClosedNote() ? '（今天' + twClosedNote() + '，顯示上一交易日盤後）' : ''}</h3>
<div class="kpis">
<div class="kpi"><span>CB均價</span><b class="num" style="font-size:34px">${avg == null ? '–' : avg.toFixed(2)}</b><small>${cb ? `自動 ${cb.d}・${cb.n}/${cb.total}檔（每日行情表有價格口徑，與上方逐檔溢價率的發行清單檔數不同）` : '手動備援'}</small></div>
<div class="kpi"><span>中位數</span><b class="num" style="font-size:34px">${cb?.median?.toFixed(2) ?? '–'}</b><small>一半CB在這之下</small></div>
<div class="kpi"><span>破百占比</span><b class="num" style="font-size:34px">${below == null ? '–' : below + '%'}</b><small>價格&lt;100的比例</small></div>
<div class="kpi"><span>ABC水位</span><b class="${plan?.[1] || ''}" style="font-size:28px">${plan ? plan[0] : '資料不足'}</b><small>鄭詩翰劇本（回測✗，僅對照）</small></div>
</div>
<p style="font-size:17px"><b>結合判讀：</b>${plan ? plan[2] : '無CB資料不判讀'}。距A門檻：均價${avg == null ? '–' : (avg > 105 ? '已過105' : '還差' + (105 - avg).toFixed(1))}、破百${below == null ? '–' : (below < 40 ? '已低於40%' : '還差降' + (below - 40).toFixed(1) + '個百分點到40%以下')}；距C警戒：均價跌破100或破百升破45%就轉保守（均價跌破100在2007年以來沒發生過）。</p>
<p><b>鄭詩翰其他條件一起看：</b>${life}。CB是風險偏好溫度、43MA是價格位置；CB冷＋指數還在均線下方＝先等站回。2027勞動節倒數 ${daysMay} 天（社團主張勞動節後空手、逃命波，待驗證只當日曆）。</p>
<ul class="cmp-why">
<li><b>A積極：</b>均價&gt;105且破百&lt;40%（可提高水位）${plan?.[0].startsWith('A') ? ' ← 目前' : ''}</li>
<li><b>B中性：</b>均價100–105或破百40–45%（照劇本）${plan?.[0].startsWith('B') ? ' ← 目前' : ''}</li>
<li><b>C保守：</b>均價&lt;100或破百&gt;45%（降水位保命）${plan?.[0].startsWith('C') ? ' ← 目前' : ''}</li>
<li>算法：${esc(cb?.source || '—')}，${cb ? cb.n + '/' + cb.total : '—'} 檔每檔一票；每日盤後自動更新、非盤中即時。門檻本站整理、非作者公式，已用2007年起資料回測（見上方表格與⑦準確度）。不改法人燈號。</li>
</ul>
${vixHtml}
${distHtml}
${rsHtml}
${marginHtml}
${riskHtml}
${hist.length ? `<h3>歷史累積（最近${hist.length}筆）</h3><div class="scroll"><table class="mini"><thead><tr><th>日期</th><th>均價</th><th>中位數</th><th>破百%</th><th>PR75</th><th>&lt;110%</th><th>檔數</th></tr></thead><tbody>${hist.map(h => `<tr><td>${h.d}</td><td class="num">${h.avg.toFixed(2)}</td><td>${h.median.toFixed(2)}</td><td>${h.below_pct}%</td><td>${h.p75 ?? '–'}</td><td>${h.below110_pct ?? '–'}${h.below110_pct != null ? '%' : ''}</td><td>${h.n}/${h.total}</td></tr>`).join('')}</tbody></table></div>` : ''}
<form id="cbForm2"><div class="seg">
<label>CB均價 <input id="cbAvg2" type="text" inputmode="decimal" value="${esc(cfg.avg)}" placeholder="例如 103.5" ${inp}></label>
<label>破百占比% <input id="cbBelow2" type="text" inputmode="decimal" value="${esc(cfg.below)}" placeholder="例如 42" ${inp}></label>
<label>資料日期 <input id="cbDate2" type="date" value="${esc(cfg.date)}" ${inp}></label>
<button type="submit" class="pri">儲存手動備援</button><span class="muted">自動值優先，手動只當備援。</span></div></form>
</section>`;
    window.CBWarn?.mount(el);
    window.CBPremium?.mount(el);
    el.querySelector('#cbForm2').onsubmit = e => { e.preventDefault();
      cfg = { avg: el.querySelector('#cbAvg2').value.trim(), below: el.querySelector('#cbBelow2').value.trim(), date: el.querySelector('#cbDate2').value };
      save('txo.cbTemp.v1', JSON.stringify(cfg)); render(el); };
  }
  P.cb = { render, tick: el => { // 長開頁面：market 每分鐘重抓，CB/43MA 資料變了就重畫（打字中不洗掉輸入）
    if (el.contains(document.activeElement) && /INPUT/.test(document.activeElement.tagName)) return;
    window.CBWarn?.tick();
    window.CBPremium?.tick();
    const bars2 = (S.market?.kline || []).filter(b => b.c > 0);
    const key = [S.market?.cb?.d, S.market?.cb?.avg, S.market?.cb?.below_pct, bars2[bars2.length - 1]?.d, bars2[bars2.length - 1]?.c].join('|');
    if (key !== lastKey) { lastKey = key; render(el); }
  } };
  X['page-cb'] = ['CB可轉債怎麼看', '<ul><li><b>先看最上面的CB預警</b>：高檔轉弱＝指數還在高點、CB先變弱，要降風險；冷＋站回87日線才考慮分批低接；冷但在87日線下先等。</li><li>CB均價越高＝市場越願意給溢價、風險偏好高；但均價會被高價尾巴拉高，要連PR75與低於110占比一起看。</li><li>破百占比越高＝越多CB被當債券賣、偏保守。</li><li>櫃買相對強弱四格看中小型股有沒有跟上；背離首日不是賣訊，狀態拖久才降風險。</li><li>融資清洗120天只是日曆，配合43MA/87MA站回才算數。</li><li>A/B/C水位是作者劇本對照，回測沒有預測力。</li></ul>'];
})();
