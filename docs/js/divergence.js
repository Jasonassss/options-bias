// 背離提示（2026-12-22 回測後加入）：②K線頁白話卡＋8指數詳情「背離提示」開關共用計算。
// 回測：台指日K 2019–2026/12/21，選參2019–2023／驗證2024–2026，基準20日驗證+2.56%，無指標達「適合」。
// 頂背離普通△：KD-K超額+0.89%(n22,原始+1.67%)最佳、MACD柱+0.34%(n23,原始+2.22%)、RSI14+0.26%(n20,原始+2.31%)。
// 規格寫死：價格收盤創W日新高（KD/RSI W60、MACD柱W20），指標落後前W日高點≥近250日指標全距5%，
// 且3日內收盤轉弱（收盤低於背離日收盤）才算成立。頂背離後平均仍漲，只能不追高/減碼警示、不能做空。
// 底背離全不行/樣本不足（驗證超額-1.00%~-7.59%，急跌接刀）：只顯示狀態、標✗不當抄底、不提醒。
// 不採用：MACD線/ROC/威廉/量比/SNR/OBV背離（驗證超額皆負，OBV選參最佳驗證最差=過擬合），見⑦準確度。
// 提示開關預設開、聲音提醒獨立開關預設關（可靜音）；沿用core.js Alerts.fire同key30分不重複，
// 每日去重與記錄存 txo.divlog 供08:35結算。不進法人燈號、backend不用重開（自選清單的backend改動另計）。
(() => {
  const CFGKEY = 'txo.divcfg', LOGKEY = 'txo.divlog';
  let daily = null, loading = false;
  const F = v => v == null || !isFinite(v) ? '—' : Math.round(v).toLocaleString('zh-TW');
  const F1 = v => v == null || !isFinite(v) ? '—' : (+v).toFixed(1);
  const pct = v => v == null || !isFinite(v) ? '—' : (v >= 0 ? '+' : '') + v.toFixed(2) + '%';
  const loadCfg = () => { try { return { prompt: true, sound: false, ...(JSON.parse(localStorage.getItem(CFGKEY) || '{}') || {}) } } catch (e) { return { prompt: true, sound: false } } };
  const saveCfg = c => { try { localStorage.setItem(CFGKEY, JSON.stringify(c)) } catch (e) {} };
  const livePrice = () => { const t = document.getElementById('uprice')?.textContent || '';
    const m = t.replace(/,/g, '').match(/\d{4,6}(?:\.\d+)?/); return m ? parseFloat(m[0]) : null; };
  const todayTW = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Taipei' });

  // ---- 指標序列（與kchart/multik同算法：KD(9,3,3)、Wilder RSI14、MACD(12,26,9)柱=(DIF-DEA)x2）----
  const ema = (a, p) => { const k = 2 / (p + 1); let e = a[0]; return a.map((v, i) => (e = i === 0 ? v : v * k + e * (1 - k))); };
  function kdK(bars) {
    let K = 50, D = 50; const out = [];
    bars.forEach((b, i) => {
      if (i < 8) { out.push(null); return; }
      const w = bars.slice(i - 8, i + 1);
      const hi = Math.max(...w.map(x => x.h)), lo = Math.min(...w.map(x => x.l));
      const rsv = hi === lo ? 50 : (b.c - lo) / (hi - lo) * 100;
      K = K * 2 / 3 + rsv / 3; D = D * 2 / 3 + K / 3; out.push(K);
    });
    return out;
  }
  function rsi14(closes) {
    const out = new Array(closes.length).fill(null);
    if (closes.length <= 14) return out;
    let g = 0, l = 0;
    for (let i = 1; i <= 14; i++) { const d = closes[i] - closes[i - 1]; if (d > 0) g += d; else l -= d; }
    g /= 14; l /= 14;
    out[14] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
    for (let i = 15; i < closes.length; i++) {
      const d = closes[i] - closes[i - 1];
      g = (g * 13 + Math.max(d, 0)) / 14; l = (l * 13 + Math.max(-d, 0)) / 14;
      out[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
    }
    return out;
  }
  function macdHist(closes) {
    const e12 = ema(closes, 12), e26 = ema(closes, 26);
    const dif = closes.map((_, i) => e12[i] - e26[i]), dea = ema(dif, 9);
    return dif.map((v, i) => (v - dea[i]) * 2);
  }

  const DEFS = [
    { id: 'kdk', label: 'KD-K', W: 60, stat: '驗證20日超額+0.89%（n22，原始+1.67%，基準+2.56%），三支最佳' },
    { id: 'macdhist', label: 'MACD柱', W: 20, stat: '驗證20日超額+0.34%（n23，原始+2.22%，基準+2.56%）' },
    { id: 'rsi14', label: 'RSI14', W: 60, stat: '驗證20日超額+0.26%（n20，原始+2.31%，基準+2.56%）' },
  ];

  // 單一指標背離掃描：回傳事件清單（去重gap>=10根，與回測一致）與目前狀態
  function scan(bars, vals, W, side) {
    const N = bars.length, closes = bars.map(b => b.c), events = [];
    let lastEventI = -99;
    for (let i = Math.max(W, 15); i < N; i++) {
      if (vals[i] == null || i - lastEventI < 10) continue;
      const prevC = closes.slice(i - W, i), prevV = vals.slice(i - W, i).filter(v => v != null);
      if (prevV.length < W * 0.8) continue;
      const rangeVals = vals.slice(Math.max(0, i - 249), i + 1).filter(v => v != null);
      const range = Math.max(...rangeVals) - Math.min(...rangeVals);
      if (!(range > 0)) continue;
      let lag = null, peak = null;
      if (side === 'top') {
        if (!(closes[i] > Math.max(...prevC))) continue;
        peak = Math.max(...prevV); lag = (peak - vals[i]) / range;
      } else {
        if (!(closes[i] < Math.min(...prevC))) continue;
        peak = Math.min(...prevV); lag = (vals[i] - peak) / range;
      }
      if (lag < 0.05) continue;
      let confirm = null;
      for (let j = i + 1; j <= Math.min(i + 3, N - 1); j++) {
        if (side === 'top' ? closes[j] < closes[i] : closes[j] > closes[i]) { confirm = j; break; }
      }
      const expired = !confirm && i + 3 < N;
      if (expired) continue; // 3日內沒轉弱/轉強確認，不算成立、也不佔去重名額
      events.push({ i, date: bars[i].d || bars[i].t, close: closes[i], val: vals[i], peak,
        lagPct: lag * 100, confirm, confirmDate: confirm != null ? (bars[confirm].d || bars[confirm].t) : null });
      lastEventI = i;
    }
    const last = events[events.length - 1] || null;
    let state = 'none';
    if (last && last.confirm != null && N - 1 - last.confirm <= 20) state = 'confirmed';
    else if (last && last.confirm == null && N - 1 - last.i <= 3) state = 'pending';
    // 目前距離：現價距W日高/低收盤、指標距前W日高/低點落後幾%全距
    const prevC = closes.slice(Math.max(0, N - 1 - W), N - 1);
    const prevV = vals.slice(Math.max(0, N - 1 - W), N - 1).filter(v => v != null);
    const rangeVals = vals.slice(Math.max(0, N - 250), N).filter(v => v != null);
    const range = rangeVals.length ? Math.max(...rangeVals) - Math.min(...rangeVals) : 0;
    const curVal = vals[N - 1];
    const distPct = prevC.length ? (side === 'top'
      ? (closes[N - 1] / Math.max(...prevC) - 1) * 100
      : (closes[N - 1] / Math.min(...prevC) - 1) * 100) : null;
    const lagNow = (range > 0 && curVal != null && prevV.length)
      ? ((side === 'top' ? Math.max(...prevV) - curVal : curVal - Math.min(...prevV)) / range * 100) : null;
    return { events, last, state, curVal, distPct, lagNow, rangeBars: rangeVals.length };
  }

  // bars: [{d或t,o,h,l,c}]；回傳三支指標各自頂/底狀態（multik詳情共用）
  function analyzeBars(bars) {
    if (!bars || bars.length < 70) return null;
    const closes = bars.map(b => b.c);
    const series = { kdk: kdK(bars), rsi14: rsi14(closes), macdhist: macdHist(closes) };
    return DEFS.map(def => ({ ...def,
      top: scan(bars, series[def.id], def.W, 'top'),
      bottom: scan(bars, series[def.id], def.W, 'bottom') }));
  }
  if (typeof window !== 'undefined') window.__txoDivergence = { analyzeBars, DEFS };

  const style = document.createElement('style');
  style.textContent = `.dv-card{overflow-anchor:none;font-variant-numeric:tabular-nums;line-height:1.8}
.dv-card button{min-height:48px;font-size:16px;font-weight:800;border-radius:10px;padding:10px 14px;margin:4px 8px 4px 0;cursor:pointer;background:#2a2124;color:#f7f1ee;border:2px solid #ff9100}
.dv-card button.on{background:#ff9100;color:#2b1600}
.dv-row{margin:8px 0;overflow-wrap:anywhere}
.dv-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:8px 0}
.dv-cell{border:1px solid var(--line,#4a3a3a);border-radius:10px;padding:8px 10px;min-width:0;overflow-wrap:anywhere}
.dv-cell.warn{border-color:#ff5252;background:#3a1414}
.dv-cell.pend{border-color:#ffd740;background:#332a10}
@media(max-width:640px){.dv-grid{grid-template-columns:1fr}.dv-card button{width:100%;margin-right:0}}`;
  document.head.appendChild(style);

  function barsWithLive() {
    if (!daily?.c?.length) return null;
    const bars = daily.d.map((d, i) => ({ d, o: daily.o[i], h: daily.h[i], l: daily.l[i], c: daily.c[i] }));
    const px = livePrice(), today = todayTW(), last = bars[bars.length - 1];
    let provisional = false;
    const dow = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Taipei' })).getDay();
    if (px && today > last.d && dow !== 0 && dow !== 6 && px !== last.c) { bars.push({ d: today, o: px, h: px, l: px, c: px }); provisional = true; }
    else if (px && today === last.d && Math.abs(px - last.c) > 0.5) {
      bars[bars.length - 1] = { ...last, c: px, h: Math.max(last.h, px), l: Math.min(last.l, px) };
      provisional = true;
    }
    return { bars, price: px || last.c, lastClose: last.c, lastDate: last.d, provisional };
  }

  function logAndAlert(res, ctx) {
    const cfg = loadCfg();
    const recDate = ctx.bars[ctx.bars.length - 1].d;
    let arr = [];
    try { arr = JSON.parse(localStorage.getItem(LOGKEY) || '[]') } catch (e) {}
    const old = arr.find(x => x.date === recDate);
    const alerted = old?.alerted || [];
    const rec = { date: recDate, close: ctx.lastClose, price: ctx.price, provisional: ctx.provisional,
      alerted,
      rows: res.map(r => ({ id: r.id, label: r.label, W: r.W,
        topState: r.top.state, topDate: r.top.last?.date || null, topConfirm: r.top.last?.confirmDate || null,
        topDistPct: r.top.distPct != null ? +r.top.distPct.toFixed(2) : null,
        bottomState: r.bottom.state, bottomDate: r.bottom.last?.date || null,
        bottomConfirm: r.bottom.last?.confirmDate || null })) };
    // 只在頂背離「今天確認成立」時提醒；底背離✗不提醒。每日同指標只提醒一次（divlog去重），
    // Alerts.fire 再擋同key 30分鐘不重複。聲音開關預設關=靜音只跳畫面訊息。
    if (cfg.prompt) {
      for (const r of res) {
        const ev = r.top.last;
        if (!ev || ev.confirmDate !== recDate || alerted.includes(r.id)) continue;
        const text = `⚠ 頂背離警示（${r.label}△普通）：${ev.date}價格創${r.W}日新高、指標沒跟上，今日收盤轉弱確認（現價 ${F(ctx.price)}${ctx.provisional ? '，盤中暫算、收盤才定版' : ''}）。白話：漲勢力竭警示，先不追高/考慮減碼；回測頂背離後20日平均仍漲（${r.stat}），不是做空訊號。`;
        let fired = false;
        try { fired = typeof Alerts !== 'undefined' && Alerts.fire('div-' + r.id + '-' + ev.date, text, false, { sound: cfg.sound }); } catch (e) {}
        if (fired) alerted.push(r.id);
      }
    }
    const i = arr.findIndex(x => x.date === recDate);
    if (i >= 0) arr[i] = rec; else arr.push(rec);
    try { localStorage.setItem(LOGKEY, JSON.stringify(arr.slice(-240))) } catch (e) {}
  }

  function html() {
    const cfg = loadCfg(), ctx = barsWithLive();
    const head = `<h2>背離提示（頂背離警示）<small class="muted"> △普通・不追高警示・非做空・不進燈號</small></h2>`;
    const toggles = `<div class="dv-row">`
      + `<button type="button" data-div-toggle="prompt" class="${cfg.prompt ? 'on' : ''}">背離提示・目前${cfg.prompt ? '開・按了關' : '關・按了開'}</button>`
      + `<button type="button" data-div-toggle="sound" class="${cfg.sound ? 'on' : ''}">聲音提醒・目前${cfg.sound ? '開・按了關' : '關（靜音）・按了開'}</button>`
      + `<span>提示預設開、聲音預設關；只有頂背離確認成立那天才跳提醒（同指標一天只跳一次），沒背離不洗版。</span></div>`;
    if (!ctx) return head + toggles + '<p>日K資料載入中…</p>';
    const res = analyzeBars(ctx.bars);
    if (!res) return head + toggles + '<p>日K資料不足（需至少70根），背離判讀暫缺、不硬算。</p>';
    logAndAlert(res, ctx);
    const anyTop = res.filter(r => r.top.state === 'confirmed');
    const anyPend = res.filter(r => r.top.state === 'pending');
    const closes = ctx.bars.map(b => b.c);
    const hi20 = Math.max(...closes.slice(-21, -1)), lo20 = Math.min(...closes.slice(-21, -1));
    const nowTxt = anyTop.length
      ? `<b style="color:#ff8a80">⚠ 目前有頂背離成立：${anyTop.map(r => r.label).join('、')}</b>（確認日 ${anyTop.map(r => r.top.last.confirmDate).join('、')}，20日觀察期內）。先不追高、考慮減碼；不要做空——回測頂背離後20日平均仍漲、只是漲得比平常少。`
      : anyPend.length
        ? `<b style="color:#ffd740">頂背離形成中、待確認：${anyPend.map(r => r.label).join('、')}</b>（價格創高但指標沒跟上，3日內收盤轉弱才算成立；沒轉弱就取消，先不追高）。`
        : `<b>目前無頂背離</b>（現價 ${F(ctx.price)} 距20日高收盤 ${F(hi20)} 為 ${pct((ctx.price / hi20 - 1) * 100)}，還沒創高就沒有頂背離可言）。`;
    const cell = r => {
      const t = r.top, b = r.bottom;
      const tTxt = t.state === 'confirmed' ? `⚠ 頂背離成立（${t.last.date}創${r.W}日高、${t.last.confirmDate}收盤轉弱確認，指標落後前高 ${F1(t.last.lagPct)}%全距）`
        : t.state === 'pending' ? `形成中待確認（${t.last.date}創${r.W}日高、指標落後 ${F1(t.last.lagPct)}%全距，3日內收盤轉弱才成立）`
        : `無頂背離（距${r.W}日高收盤 ${pct(t.distPct)}，指標現值 ${F1(t.curVal)}、落後前高 ${F1(t.lagNow)}%全距）`;
      const bTxt = b.state === 'confirmed' ? `底背離出現（${b.last.date}創${r.W}日低、${b.last.confirmDate}確認）——✗回測不行、不當抄底`
        : b.state === 'pending' ? `底背離形成中——✗回測不行、不當抄底`
        : `無底背離（距${r.W}日低收盤 ${pct(b.distPct)}）`;
      return `<div class="dv-cell${t.state === 'confirmed' ? ' warn' : t.state === 'pending' ? ' pend' : ''}">`
        + `<b>${r.label} 頂背離 △普通</b><br>${tTxt}<br><span class="muted">${r.stat}。</span>`
        + `<br><b>${r.label} 底背離 ✗不行</b><br>${bTxt}</div>`;
    };
    return head + toggles
      + `<div class="dv-row"><b>這個指標做什麼用：</b>頂背離＝價格創高、動能指標沒跟上（漲勢力竭警示）；底背離反之（價格破低、指標沒跟著破）。<b>看多久：</b>日K，KD-K/RSI14看60日新高、MACD柱看20日新高，成立後看後20日（約1個月）漲勢有沒有變弱。</div>`
      + `<div class="dv-row"><b>目前讀數（日K至 ${ctx.lastDate} 收 ${F(ctx.lastClose)}，現價 ${F(ctx.price)}${ctx.provisional ? '，盤中暫算、收盤才定版' : ''}）：</b>${nowTxt}底背離目前${res.some(r => r.bottom.state !== 'none') ? '有出現（見下，✗不當抄底）' : `無（現價距20日低收盤 ${F(lo20)} 為 ${pct((ctx.price / lo20 - 1) * 100)}）`}。</div>`
      + `<div class="dv-grid">${res.map(cell).join('')}</div>`
      + `<div class="dv-row"><b>成立規格（寫死，跟回測同口徑）：</b>收盤創W日新高＋指標落後前W日高點≥近250日指標全距5%＋3日內收盤轉弱確認。只上KD-K/RSI14/MACD柱三支頂背離（△普通）；MACD線/ROC/威廉/量比/SNR/OBV背離回測驗證超額皆負✗不採用（OBV選參最佳、驗證最差，過擬合），量價卡的MACD線波段背離文字同理只描述、不當警示。</div>`
      + `<div class="dv-row"><b>對行情判斷【${anyTop.length ? '中性偏空・不追高' : anyPend.length ? '中性・警戒' : '中性・無背離壓抑'}】</b>（看後20日約1個月）：${anyTop.length ? '頂背離已成立，漲勢力竭證據出現，追高賠率變差、先減碼/收緊停損，但回測平均仍漲、不要反手做空；價格再創高且指標跟上（落後縮到5%全距內）警示解除。' : anyPend.length ? '背離形成中還沒確認，先不追高，等3日內收盤轉弱才算成立、沒轉弱就取消，不預先做空。' : '沒有背離訊號壓著，行情方向交給趨勢/格局指標判，這張卡目前不給偏空理由；價格創60日新高且指標落後時才會亮警示。'}</div>`
      + `<div class="dv-row"><b>對後續行情的影響：</b>頂背離成立代表追高賠率變差（後20日平均仍漲+1.67%~+2.31%、但比任意一天的基準+2.56%少），作法是不追高/減碼/停損收緊，不是放空；價格若再創高且指標跟上（落後縮小到5%全距內），警示解除。底背離回測全不行（驗證超額-1.00%~-7.59%，急跌時接刀），出現也不要抄底、等其他止跌證據。每日狀態存 txo.divlog，08:35結算成立後5/20日。8個指數詳情的「下方指標區與動能」組也有背離提示開關（圖上標記預設關、各自保存；與本卡提示預設開是兩個不同開關），圖上標背離點。</div>`;
  }

  function mount() {
    const route = document.body.dataset.route || location.hash.slice(1);
    const detail = document.getElementById('multik-detail');
    const detailOpen = detail && !detail.hidden && detail.innerHTML;
    let card = document.getElementById('divergence-ind');
    if (route !== 'kline' || detailOpen) { card?.remove(); return; }
    const nav = document.getElementById('multik-nav'), settings = document.getElementById('k-settings');
    if (!nav && !settings) return;
    if (!daily && !loading) { loading = true;
      fetch('data/kline_d.json?t=' + Math.floor(Date.now() / 600000), { cache: 'no-store' })
        .then(r => r.json()).then(d => { daily = d; mount(); }).catch(() => { loading = false; });
    }
    if (window.__userScrolling && window.__userScrolling()) return; // 滑動中不更新，停手補上
    if (window.getSelection && String(window.getSelection())) return; // 選字複製中凍結
    const anchor = document.getElementById('vegaspa-ind') || nav;
    if (!card) { card = document.createElement('section'); card.id = 'divergence-ind'; card.className = 'sec dv-card';
      anchor ? anchor.after(card) : settings.before(card); }
    else if (anchor && card.previousElementSibling !== anchor && !card.contains(document.activeElement)) anchor.after(card);
    // 原地逐列更新（不重建整卡）：舊版 innerHTML 整卡重建會洗掉 guide 白話導引框再插回，高度一縮一脹一直跳
    const tpl = document.createElement('template'); tpl.innerHTML = html();
    const fresh = [...tpl.content.children];
    const guide = card.querySelector(':scope>.ind-guide');
    const cur = [...card.children].filter(el => el !== guide);
    fresh.forEach((node, i) => {
      const old = cur[i];
      if (!old) { card.appendChild(node); return; }
      if (old.tagName !== node.tagName || old.className !== node.className) { old.replaceWith(node); return; }
      if (old.innerHTML !== node.innerHTML) old.innerHTML = node.innerHTML;
    });
    cur.slice(fresh.length).forEach(el => el.remove());
    if (guide && card.children[1] !== guide) card.children[0]?.after(guide);
  }

  document.addEventListener('click', e => {
    const tog = e.target.closest?.('[data-div-toggle]');
    if (!tog) return;
    const cfg = loadCfg(), id = tog.dataset.divToggle;
    cfg[id] = !cfg[id];
    saveCfg(cfg);
    mount();
  });
  let queued = false;
  new MutationObserver(() => { if (queued) return; queued = true;
    requestAnimationFrame(() => { queued = false; mount(); }); })
    .observe(document.body, { childList: true, subtree: true });
  addEventListener('hashchange', () => setTimeout(mount, 50));
  mount();
  setInterval(mount, 4000); // 跟行情：現價變了背離狀態跟著重算
})();
