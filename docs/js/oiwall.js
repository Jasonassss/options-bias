/* 未平倉牆提醒（2026-12-23 使用者同意加入）
   做什麼用：台指期靠近或穿過「前一日盤後未平倉最大的履約價」時提醒你看一眼。
   回測（backtests/oi_wall.py，2019–2026）：牆擋住的機率跟同距離的普通價位差不多，
   所以只是位置提醒，不是放空／接多訊號，不進燈號。
   牆用昨收當基準、同一合約同一份未平倉固定住：否則價格一穿過去，牆就自己換到下一檔，永遠測不到突破。
   與④決策頁的 SC/SP 牆不同：那個是當日賣方成交估算，這個是期交所盤後未平倉。
   v4（2026-12-24）：加「OI增倉簇」觀察區塊（cocola945945 案例）：約300點寬
   區間單日增倉總和（新錢堆在哪），與牆的存量分開；增倉看不到買賣身分，
   backtests/oi_cluster.py 每日結算讀 docs/data/oicluster.json，不進燈號。
   v6（2026-12-27）：加「How賣方損平＋GEX牆核對」觀察區塊：最大痛點曲線與
   Gamma 本來就有（③莊家／Gamma頁），不重複建卡；只補賣方損平上下點、
   GEX牆兩口徑（本站牆口徑 vs 淨Gamma最大價位）與 How 12/28 五項主張
   結算，backtests/how_seller_gex.py 每日結算讀 how_seller_gex.json。 */
(() => {
  const NEAR = 0.003, BREAK = 0.001, KEY = 'txo.oiwall.v1', CFG = 'txo.oiwallCfg.v1';
  const rd = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d } catch (e) { return d } };
  const wr = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch (e) {} };
  const cfg = () => ({ on: true, sound: true, ...rd(CFG, {}) });

  // rows: [{k,c:{oi},p:{oi}}]；base=昨收。規則同 oicard.js（最大牆＋由內往外第一個達50%的價位、偏薄不判）
  function levels(rows, base) {
    const R = rows.filter(r => Math.abs(r.k - base) <= 1500).sort((a, b) => b.k - a.k);
    const oi = (r, s) => r?.[s]?.oi || 0;
    const top = (L, s) => L.reduce((m, r) => oi(r, s) > oi(m, s) ? r : m, null);
    const up = R.filter(r => r.k >= base), dn = R.filter(r => r.k <= base), wc = top(up, 'c'), wp = top(dn, 'p');
    const sum = R.reduce((a, r) => a + oi(r, 'c') + oi(r, 'p'), 0);
    if (!wc || !wp || sum < 5000 || Math.max(oi(wc, 'c'), oi(wp, 'p')) < 500) return null;
    const fc = up.filter(r => oi(r, 'c') >= oi(wc, 'c') * .5).pop(), fp = dn.find(r => oi(r, 'p') >= oi(wp, 'p') * .5);
    const out = [{ k: wc.k, oi: oi(wc, 'c'), up: true, name: '最大壓力牆' }];
    if (fc.k !== wc.k) out.push({ k: fc.k, oi: oi(fc, 'c'), up: true, name: '第一壓力' });
    if (fp.k !== wp.k) out.push({ k: fp.k, oi: oi(fp, 'p'), up: false, name: '第一支撐' });
    out.push({ k: wp.k, oi: oi(wp, 'p'), up: false, name: '最大支撐牆' });
    return out;
  }
  // 價格對牆的狀態：far 還沒到／near 0.3%內／broke 已穿過0.1%以上
  function stateOf(l, px) {
    const past = (px - l.k) * (l.up ? 1 : -1) / l.k;
    return past >= BREAK ? 'broke' : past >= -NEAR ? 'near' : 'far';
  }
  function current() {
    const c = S.chain, px = c?.underlying?.price;
    if (!c?.rows?.length || !px || c.demo) return null;
    const oiDate = c.oi_date || c.data_date || '', id = c.code + '@' + oiDate;
    let st = rd(KEY, {});
    if (st.id !== id) {
      const base = S.src === 'eod' ? px : (c.underlying.ref || px - (c.underlying.change || 0));
      st = { id, base, lv: levels(c.rows, base), last: {}, done: {} };
      if (S.src === 'live') wr(KEY, st);   // 只有即時報價才固定，盤後頁只顯示
    }
    return { st, px, c, oiDate };
  }
  function check() {
    const x = current(), g = cfg();
    if (!x?.st.lv || S.src !== 'live' || !g.on || beOn()) return;
    const { st, px } = x; let dirty = false;
    for (const l of st.lv) {
      const s = stateOf(l, px), old = st.last[l.k];
      if (s === old) continue;
      st.last[l.k] = s; dirty = true;
      // 剛打開頁面就已穿過的不補響；同一道牆靠近、穿過各只提醒一次（換合約或未平倉更新才重來）
      if (s === 'far' || (s === 'broke' && old == null) || st.done[l.k + s]) continue;
      const side = l.up ? 'Call' : 'Put';
      const text = s === 'near'
        ? `■ 台指期 ${n(px)} 靠近${l.name} ${n(l.k)}（${side} 未平倉 ${n(l.oi)} 口，差 ${n(Math.abs(l.k - px))} 點）。位置提醒，不是${l.up ? '放空' : '接多'}訊號`
        : `■ 台指期 ${n(px)} 已${l.up ? '站上' : '跌破'}${l.name} ${n(l.k)}，看收盤守不守得住`;
      if (Alerts.fire('oiwall:' + st.id + l.k + s, text, s === 'near' ? !l.up : l.up, { sound: g.sound })) st.done[l.k + s] = 1;
    }
    if (dirty) wr(KEY, st);
  }
  let html = '', LV = null, lvAt = 0, CL = null, HG = null;
  // 後端盤中提醒（backend/wall_push.py：牆＋GEX＋SC/SP 牆）。後端是新版就由它判斷，網頁不重複響
  let BE = null, beAt = 0; const seen = new Set();
  async function loadBackend() {
    if (S.src !== 'live' || Date.now() - beAt < 5000) return; beAt = Date.now();
    try {
      const d = await getJSON(apiBase() + '/api/wall-push', 4000), firstLoad = !BE;
      BE = d; BE.at = Date.now();
      for (const e of d.events || []) {
        if (seen.has(e.id)) continue; seen.add(e.id);
        if (firstLoad && Date.now() - new Date(e.t) > 6e4) continue;   // 剛開頁不補響舊的
        const g = cfg(); if (g.on) Alerts.fire('be:' + e.id, e.text, /站上|站回|支撐|翻正/.test(e.text), { sound: g.sound });
      }
    } catch (e) { BE = null }
  }
  const beOn = () => BE && BE.card && Date.now() - BE.at < 3e4;
  const beHTML = () => S.src === 'live' && beOn() ? `<div class="lv" style="border-left-color:var(--blu)">${esc(BE.card).replace(/\n/g, '<br>')}</div>`
    + (BE.events.length ? `<p class="muted">今天的提醒：${BE.events.slice(-6).reverse().map(e => esc(e.t.slice(11, 16) + ' ' + e.text)).join('；')}</p>` : '') : '';
  // 上線後每日結算（backtests/oi_wall.py live，盤後自動更新）
  async function loadLive() {
    if (Date.now() - lvAt < 6e5) return; lvAt = Date.now();
    try { LV = await getJSON('data/oiwall_live.json?t=' + Math.floor(Date.now() / 6e5), 8000) } catch (e) { /* 讀不到就不顯示這段 */ }
    try { CL = await getJSON('data/oicluster.json?t=' + Math.floor(Date.now() / 6e5), 8000) } catch (e) { /* 同上 */ }
    try { HG = await getJSON('data/how_seller_gex.json?t=' + Math.floor(Date.now() / 6e5), 8000) } catch (e) { /* 同上 */ }
  }
  function liveHTML() {
    const m = LV?.stats?.max; if (!m) return '';
    const last = LV.events.filter(e => e.w.endsWith('max')).slice(-5).reverse();
    return `<p><b>上線後每日驗證（${esc(LV.freeze)} 之後的新資料）：</b>${esc(LV.text)}${m.n ? `。兩道最大牆守住 ${m.hold}%，普通價位 ${m.base}%` : ''}。</p>`
      + (last.length ? `<p class="muted">最近：${last.map(e => `${esc(e.d.slice(5))} ${esc(LV.names[e.w])} ${n(e.k)} ${e.hold ? '守住' : '沒守住'}`).join('；')}</p>` : '');
  }
  function clusterHTML() {
    if (!CL) return '';
    const cur = CL.current, bt = CL.backtest?.chosen, ev = CL.events || [];
    const zone = z => z ? `${n(z.zone[0])}～${n(z.zone[1])}（增倉 ${n(z.inc)} 口、占合約總OI ${(z.ratio * 100).toFixed(1)}%${z.ratio >= 0.10 ? '，達事件門檻10%' : '，未達事件門檻10%'}）` : '未取得';
    const last = ev.slice(-2).map(e => `${esc(e.date.slice(5))} ${e.side === 'call' ? '上方Call簇' : '下方Put簇'} ${n(e.zone[0])}～${n(e.zone[1])}（${esc(e.source)}）${e.status}`).join('；');
    const btTxt = bt ? `歷史回測2023–2026（最近到期合約958日）：上方Call簇事件${bt.call.n}次，後5日收盤突破簇上緣${bt.call.d5.break}%（對照普通區間${bt.call.ctrl.d5.break}%）、均${bt.call.d5.avg > 0 ? '+' : ''}${bt.call.d5.avg}%；下方Put簇${bt.put.n}次，後5日跌破下緣${bt.put.d5.break}%（對照${bt.put.ctrl.d5.break}%）、均${bt.put.d5.avg > 0 ? '+' : ''}${bt.put.d5.avg}%。增倉簇後反而偏漲、不是可靠的壓力/防守訊號，只觀察累積。` : '';
    return `<p><b>OI增倉簇（觀察・不進燈號）：</b>牆看舊部位堆在哪，增倉簇看「今天新進場的錢」堆在哪：基準收盤任意距離、寬度0.8%區間內（以基準計約${cur?Math.round(cur.base_price*0.008):300}點，區間實際範圍見下方目前讀數），Call/Put未平倉單日增倉總和最大的一段。增倉看不到買賣身分，可能是賣方防守，也可能是買方抄底/避險，不可直接當壓力或支撐。看觸發後1/3/5日突破與否，每日盤後更新、08:35結算。</p>`
      + (cur ? `<p>目前讀數（${esc(cur.date)} 盤後，${esc(cur.code)}，基準收盤 ${n(cur.base_price)}）：上方Call簇 <b>${zone(cur.call)}</b>；下方Put簇 <b>${zone(cur.put)}</b>。</p>` : '<p>目前增倉簇讀數未取得（不編造）。</p>')
      + (last ? `<p class="muted">登錄事件：${last}。首筆作者案例12/23上方簇37,700～38,000隔日被突破、下方簇37,000～37,300守住。</p>` : '')
      + (btTxt ? `<p class="muted">${btTxt}</p>` : '');
  }

  function howHTML() {
    if (!HG?.current) return '';
    const cur = HG.current, p = cur.pain || {}, g = cur.gex || {}, w = cur.walls || {};
    const chk = HG.author_check, cl = HG.claim || {};
    const diff = d => d == null ? '' : `（差 ${d > 0 ? '+' : ''}${n(d)}）`;
    const chkTxt = chk ? `<p class="muted">作者數字核對（12/24圖 vs 本站同日自算，履約價${n(cur.strike_range?.[0])}–${n(cur.strike_range?.[1])}截斷、權利金用結算價估算）：賣方最大獲利作者 ${n(chk.max_pain.author)}、本站 ${n(chk.max_pain.ours)}${diff(chk.max_pain.diff)}；上損平作者 ${n(chk.breakeven_hi.author)}、本站 ${n(chk.breakeven_hi.ours)}${diff(chk.breakeven_hi.diff)}；下損平作者 ${n(chk.breakeven_lo.author)}、本站 ${n(chk.breakeven_lo.ours)}${diff(chk.breakeven_lo.diff)}（損平差可能來自範圍外履約價，本站不湊數）；GEX壓力作者 ${n(chk.gex_up.author)}、本站 ${n(chk.gex_up.ours_wall)}；GEX支撐作者 ${n(chk.gex_dn.author)}＝淨Gamma最大下方價位口徑，本站同口徑 ${n(chk.gex_dn.ours_net)}、牆口徑（下方賣權Gamma最大）${n(chk.gex_dn.ours_wall)}，兩口徑不同不混；淨GEX作者 +${chk.gex_net_yi.author}億、本站 +${chk.gex_net_yi.ours}億（差 ${chk.gex_net_yi.diff}億，範圍截斷與IV口徑差）；未平倉大量作者 ${n(chk.oi_mass.author)}、本站最大Put牆 ${n(chk.oi_mass.ours_max_put_wall)}（${n(chk.oi_mass.ours_max_put_oi)}口）一致。SuperTrend ${n(chk.supertrend.author)} 參數未公開無法複算，只登錄價位結算。</p>` : '';
    const st = cl.settlement;
    const items = (cl.items || []).map(it => {
      const r = st?.results?.[it.key];
      return `${esc(it.label)}${st ? (r ? ' ✓命中' : ' ✗未命中') : '（待結算）'}`;
    }).join('；');
    const settleTxt = st
      ? `<p>How 12/28主張結算（台指期日盤 開${n(st.o)} 高${n(st.h)} 低${n(st.l)} 收${n(st.c)}，前收${n(st.prev_close)}）：${items}，共命中 ${st.hits}/${st.of}。定義：開低走高=開&lt;前收且收&gt;開；站回=收&gt;38,314；守=日低不破該價（跌破拉回不算守）。</p>`
      : `<p>How 12/28主張待結算（12/27 14:43台北，主觀撐住開低走高）：${items}。定義先凍結：開低走高=開&lt;38,306且收&gt;開；日K收紅=收&gt;開；站回=收&gt;38,314；守37,900／37,500=日低不破該價（跌破拉回不算守，收盤另記）。12/28日K出來後每日結算自動填，不覆寫登錄。</p>`;
    return `<p><b>How賣方損平＋GEX牆核對（觀察・不進燈號）：</b>做什麼用：把這組選擇權全部未平倉假設是賣方部位，算結算在哪個價位賣方最賺（最大痛點，曲線在③莊家頁）、結算在哪兩個價位賣方剛好不賺不賠（損平上下點），再看造市避險的Gamma集中在哪（GEX牆，明細在③Gamma頁）。看多久：只看這組週選擇權到期前（目前${esc(cur.expiry || '')}，到期後換下一組合約重算，舊價位作廢）。</p>`
      + `<p>目前讀數（${esc(cur.date || '')}盤後，${esc(cur.code || '')}，台指期收 ${n(cur.fut_close)}）：最大痛點 <b>${n(p.max_pain)}</b>，損平區間 <b>${n(p.breakeven_lo)}–${n(p.breakeven_hi)}</b>；GEX牆口徑壓力 ${n(g.wall_up)}／支撐 ${n(g.wall_dn)}，淨Gamma最大價位上方 ${n(g.net_up)}／下方 ${n(g.net_dn)}，淨GEX ${g.net_yi >= 0 ? '+' : ''}${g.net_yi}億；最大Call牆 ${n(w.max_call_wall)}（${n(w.max_call_oi)}口）、最大Put牆 ${n(w.max_put_wall)}（${n(w.max_put_oi)}口）。</p>`
      + `<p class="muted">代表什麼：現價在損平區間內，代表以結算價估算賣方整體還在賺；衝出上損平或跌破下損平，賣方整體轉虧，避險買賣可能變急、波動放大。淨GEX為正時避險傾向逆勢（漲賣跌買、壓波動），為負時順勢放大。對後續影響：只當位置與波動背景，靠近牆或損平邊界時多看一眼收盤守不守得住，不預測方向。失效條件：合約到期、未平倉大換倉、或價格收盤站上上損平／跌破下損平後這組數字就不再是支撐壓力，換新合約重算。怎麼用：配合未平倉牆與增倉簇看「錢堆在哪」，三者同價位才比較值得留意；單獨亮起不做多不做空。</p>`
      + `<p class="muted"><b>準不準：</b>本站回測最大痛點吸引力不成立（480個合約往痛點走41–48%），GEX牆擋住率只比隨機略高、不顯著（作者圖自註3年回測亦同）。所以這區只核對數字與結算主張，<b>不可單靠它做多或做空</b>，不進燈號。</p>`
      + chkTxt + settleTxt;
  }
  function render() {
    const host = $('tqscroll'); if (!host) return;
    let el = $('oiwall');
    if (!el) {
      el = document.createElement('section'); el.className = 'sec'; el.id = 'oiwall';
      el.style.cssText = 'max-width:1240px;margin:8px auto';
      const card = $('oicard'); card ? card.before(el) : host.insertBefore(el, host.firstChild);
      el.addEventListener('change', e => { if (e.target.dataset.w) wr(CFG, { ...cfg(), [e.target.dataset.w]: e.target.checked }) });
    }
    const x = current(), g = cfg(); if (!x) return;
    const { st, px, c, oiDate } = x;
    const T = { far: ['還沒到', '--mute'], near: ['靠近中', '--yel'], broke: ['已穿過', '--org'] };
    const body = !st.lv ? '<p><b>這個合約未平倉太少，牆還沒成形，不提醒。</b></p>'
      : '<div class="kpis">' + st.lv.map(l => { const s = stateOf(l, px), t = T[s]; return `<div class="kpi"><span>${l.name}</span><b class="num" style="color:var(${l.up ? '--red' : '--grn'})">${n(l.k)}</b><small>${n(l.oi)} 口・差 ${n(Math.abs(l.k - px))} 點・<em style="font-style:normal;font-weight:700;color:var(${t[1]})">${t[0]}</em></small></div>` }).join('') + '</div>';
    const today = new Date(Date.now() + 288e5).toISOString().slice(0, 10);
    const h = `<h2>未平倉牆提醒（${esc(c.expiry || '')}）</h2>${body}${beHTML()}
${c.expiry_date === today ? '<p class="warn">這個合約今天結算，收盤後這幾道牆就作廢，會換成下一個合約重算。</p>' : ''}
<p><label><input type="checkbox" data-w="on" ${g.on ? 'checked' : ''}> 靠近或穿過時提醒</label>　<label><input type="checkbox" data-w="sound" ${g.sound ? 'checked' : ''}> 聲音</label></p>
<p class="muted">做什麼用：台指期走到大量未平倉的價位時叫你看一眼。小週期用，看當天到結算前。未平倉為 ${esc(oiDate)} 盤後。差 0.3% 內算靠近，每道牆靠近、穿過各提醒一次；要開著網頁且接上群益即時報價才會響。</p>
<p class="muted"><b>準不準：</b>2019 年起回測，靠近壓力牆後收盤守住 56.3%，同距離的普通價位也有 55.8%；支撐牆 59.0% 對 57.3%。所以只告訴你「到了哪裡」，不能單靠它放空或接多。</p>${liveHTML()}${clusterHTML()}${howHTML()}`;
    if (h !== html) { html = h; el.innerHTML = h }
  }
  const tick = () => { try { loadLive(); loadBackend(); check(); if (!document.hidden) render() } catch (e) { console.error('oiwall', e) } };
  setInterval(tick, 3000); setTimeout(tick, 800);
  window.__oiWall = { levels, stateOf, check, current };
})();
