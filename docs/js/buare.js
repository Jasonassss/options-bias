// 無量反彈警戒（Buare Chen 優化版・觀察・不進燈號，2026-12-22 加入）：
// 原主張：無量 W 底對三山 M 頭，一週成交額不過 1.3197 兆反彈都是空點，頸線 42,655、跌破 34,848 續跌。
// 查證：1.3197 兆約等於崩跌日成交額、約 20 日均量 1.67 倍，幾乎永遠未過、不可證偽，
// 跨年代絕對金額失效，原版不可完整複製。回測 2018–2026：原版做空 20 日勝 38%、樣本外 -2.02%（✗）；
// 破頸線＋量 1.0–1.2 倍 20 日均量做多勝 71%、均 +5.38%、樣本外 +6.66%（△）；爆量破頸線假突破 80%（✗）。
// 本卡是優化版：無量只警戒不追多、不做空；量甜蜜區（1.0–1.2 倍）破頸線順勢；爆量先防假突破。
// 頸線自動判斷：加權日K最近 swing 高點 pivot（左右各 5 根、近 60 日內取最近一個），
// 2026-12-22 口徑算出 42,655，與作者本次頸線一致；失效價＝近 60 日最低（本次 34,848）。
// 每日狀態由 backtests/daily_settle.py 管線重算寫入 docs/data/verify_log.json 供 08:35 結算；
// localStorage txo.buarelog 僅本機參考（排程讀不到）。
(() => {
  const LOGKEY = 'txo.buarelog', ONKEY = 'txo.buare.on';
  let market = null, multik = null, loading = false;
  const F = v => v == null || !isFinite(v) ? '—' : Math.round(v).toLocaleString('zh-TW');
  const pct = v => (v >= 0 ? '+' : '') + v.toFixed(2) + '%';
  const isOn = () => { try { return localStorage.getItem(ONKEY) !== '0' } catch (e) { return true } };

  const style = document.createElement('style');
  style.textContent = `.bu-card{line-height:1.8;max-width:100%;overflow-x:clip;overflow-anchor:none;font-variant-numeric:tabular-nums}
.bu-card button{min-height:48px;font-size:16px;font-weight:800;border-radius:10px;padding:10px 14px;margin:4px 8px 4px 0;cursor:pointer;background:#2a2124;color:#f7f1ee;border:2px solid #ffb74d;max-width:100%;white-space:normal;overflow-wrap:anywhere;line-height:1.35}
.bu-card button.on{background:#ffb74d;color:#3a2403}
.bu-card .bu-row{margin:8px 0;overflow-wrap:anywhere}
@media(max-width:420px){.bu-card button{width:100%;margin-right:0}}`;
  document.head.appendChild(style);

  // ---- 規則核心（與 backtests/daily_settle.py buare_of 同法）----
  // to: [{d,amt,close}] 上市成交金額序列（market.json turnover）；bars: 加權日K [{d,h,l,c}]
  function compute(to, bars) {
    if (!to || to.length < 25 || !bars || bars.length < 65) return null;
    const last = to[to.length - 1];
    const prior20 = to.slice(-21, -1);
    const avgAmt = prior20.reduce((s, x) => s + x.amt, 0) / prior20.length;
    const ratio = last.amt / avgAmt;                       // 量比：今日成交額 ÷ 前20日均額
    const weekMax = Math.max(...to.slice(-5).map(x => x.amt));
    const closes = to.map(x => x.close);
    const w20 = closes.slice(-20);
    const mid = w20.reduce((s, x) => s + x, 0) / 20;       // 布林20期中軌
    const sd = Math.sqrt(w20.reduce((s, x) => s + (x - mid) ** 2, 0) / 20);
    const up = mid + 2 * sd, dn = mid - 2 * sd;
    // 頸線：近60日內最近 swing 高點 pivot（左右各5根）；失效價：近60日最低
    const span = 5, N = bars.length;
    let neck = null, neckDate = null;
    for (let i = N - span - 1; i >= Math.max(span, N - 60); i--) {
      let isH = true;
      for (let j = i - span; j <= i + span; j++) if (bars[j].h > bars[i].h) { isH = false; break; }
      if (isH) { neck = bars[i].h; neckDate = bars[i].d; break; }
    }
    const low60 = Math.min(...bars.slice(-60).map(b => b.l));
    const close = last.close;
    const rebound = close >= low60 * 1.03 && (neck == null || close < neck);
    let state, judge;
    if (neck != null && close > neck) {
      if (ratio >= 1.0 && ratio <= 1.2) { state = '量甜蜜區破頸線・順勢確認△';
        judge = `收盤站上頸線 ${F(neck)}、量比 ${ratio.toFixed(2)} 倍落在 1.0–1.2 甜蜜區，是回測裡唯一站得住的用法（20日勝71%、均+5.38%）：順勢優先、回測頸線不收破續看，收回頸線下方就當假突破退出。`; }
      else if (ratio > 1.2) { state = '爆量破頸線・防假突破✗';
        judge = `站上頸線 ${F(neck)} 但量比 ${ratio.toFixed(2)} 倍過大，爆量破頸線回測假突破約80%：不要追價，等回測頸線守住、量縮回 1.0–1.2 倍再看。`; }
      else { state = '無量破頸線・待確認';
        judge = `站上頸線 ${F(neck)} 但量比只有 ${ratio.toFixed(2)} 倍，量沒跟上先當待確認：等量補到 1.0–1.2 倍且守住頸線才算順勢確認，收回頸線下方警戒解除不了。`; }
    } else if (close < low60) { state = '跌破失效價・結構失效';
      judge = `收盤跌破近60日低 ${F(low60)}（作者本次失效價 34,848 同口徑），W底結構失效、反彈先當壓力；但原版跌破做空回測✗不行，不追空，等重新站回布林中軌 ${F(mid)} 再評估。`; }
    else if (close < mid) { state = '布林中軌站不回・反彈未修復警戒';
      judge = `收盤還在布林20期中軌 ${F(mid)} 下方，反彈未修復：無量（量比 ${ratio.toFixed(2)} 倍）反彈只警戒、不追多也不做空；站回中軌才解除警戒，往上先看頸線 ${F(neck)}、量要進 1.0–1.2 倍甜蜜區才算確認。`; }
    else if (rebound && ratio < 1.0) { state = '無量反彈・警戒不追多不做空';
      judge = `反彈中但量比 ${ratio.toFixed(2)} 倍未過均量，屬無量反彈：只警戒、不追多；原版「反彈都是空點」做空回測✗（勝38%），所以也不做空。等帶量（1.0–1.2倍）站上頸線 ${F(neck)} 才轉順勢，跌回中軌 ${F(mid)} 下方警戒加重。`; }
    else { state = '中性觀察';
      judge = `收盤在中軌 ${F(mid)} 上方、頸線 ${F(neck)} 下方，量比 ${ratio.toFixed(2)} 倍：還沒到確認也未失效，站上頸線＋量進甜蜜區轉順勢，跌回中軌下方轉警戒。`; }
    return { date: last.d, close, amt: last.amt, avgAmt, ratio, weekMax,
      mid, up, dn, neck, neckDate, low60, state, judge,
      barsDate: bars[N - 1].d };
  }
  window.__txoBuare = { compute };

  function logDaily(r) {
    try { const arr = JSON.parse(localStorage.getItem(LOGKEY) || '[]');
      const rec = { date: r.date, close: Math.round(r.close), ratio: +r.ratio.toFixed(3),
        neck: r.neck ? Math.round(r.neck) : null, mid: Math.round(r.mid),
        low60: Math.round(r.low60), state: r.state };
      const i = arr.findIndex(x => x.date === r.date);
      if (i >= 0) arr[i] = rec; else arr.push(rec);
      localStorage.setItem(LOGKEY, JSON.stringify(arr.slice(-240))); } catch (e) {}
  }

  const setTxt = (el, t) => { if (el && el.textContent !== t) el.textContent = t; };
  const setHtml = (el, h) => { if (el && el.innerHTML !== h) el.innerHTML = h; };

  function buildCard(card) {
    card.innerHTML = `<h2>無量反彈警戒（Buare 優化版・觀察・不進燈號）</h2>`
      + `<div class="bu-row"><b>這個指標做什麼用：</b>看反彈有沒有量跟上——量沒跟上的反彈容易漲不遠（警戒不追多），量剛剛好（前20日均量 1.0–1.2 倍）站上頸線才是順勢確認，爆量衝過頸線反而常是假突破。<b>看多久：</b>日線數週波段，不是當沖訊號。</div>`
      + `<div class="bu-row"><button type="button" data-bu-toggle>無量反彈警戒・目前開・按了關</button></div>`
      + `<div class="bu-row" data-bu-reading>資料載入中…</div>`
      + `<div class="bu-row" data-bu-judge></div>`
      + `<div class="bu-row"><b>原版為什麼不能完整複製：</b>作者門檻「一週量不過 1.3197 兆反彈都是空點」是絕對金額，約等於崩跌日成交額、20日均量 1.67 倍，幾乎永遠未過、無法證偽，跨年代也失效；本卡改用量比（今日額÷前20日均額）。頸線自動判斷（加權日K最近 swing 高點），本次算出與作者 42,655 一致，之後隨新高點自動更新、不是寫死；失效價＝近60日低（本次 34,848），跌破結構失效。作者圖上三條線是布林上／中／下軌（中軌約 38,937、推測26期），本卡用標準20期中軌、口徑不同數字會差一點。</div>`
      + `<div class="bu-row"><b>回測分級（2018–2026）：</b>原版無量反彈做空✗不行（20日勝38%、樣本外 -2.02%）；優化版量甜蜜區破頸線順勢△普通（勝71%、均+5.38%、樣本外+6.66%）；爆量破頸線追價✗不行（假突破約80%）。每日狀態由管線重算進 verify_log.json，08:35 結算狀態後5/20日，持續驗證不是一次性。</div>`;
  }

  function update(card) {
    const on = isOn();
    const tog = card.querySelector('[data-bu-toggle]');
    setTxt(tog, `無量反彈警戒・目前${on ? '開・按了關' : '關・按了開'}`); tog.classList.toggle('on', on);
    const reading = card.querySelector('[data-bu-reading]');
    const judgeEl = card.querySelector('[data-bu-judge]');
    if (!on) { setHtml(reading, '已關閉（只控制本卡顯示，不影響燈號）。'); setHtml(judgeEl, ''); return; }
    if (!market || !multik) return;
    const to = (market.turnover || []).filter(x => x.amt > 0 && x.close > 0);
    const bars = multik.items?.taiex?.bars || [];
    const r = compute(to, bars);
    if (!r) { setHtml(reading, '成交額或加權日K資料不足，暫不判讀（不編造）。'); return; }
    logDaily(r);
    setHtml(reading,
      `<b>目前讀數（${r.date}加權收 ${F(r.close)}）：</b>成交額 ${(r.amt / 1e12).toFixed(3)} 兆，前20日均額 ${(r.avgAmt / 1e12).toFixed(3)} 兆，<b style="color:#ffb74d">量比 ${r.ratio.toFixed(2)} 倍</b>（甜蜜區 1.0–1.2）；近5日最大額 ${(r.weekMax / 1e12).toFixed(3)} 兆（作者絕對門檻 1.3197 兆，僅對照、不用它判讀）。`
      + `<br>頸線（自動，${r.neckDate || '—'} swing高點）<b>${F(r.neck)}</b>，距收盤 ${r.neck ? pct((r.neck / r.close - 1) * 100) : '—'}；布林20期中軌 <b>${F(r.mid)}</b>（上軌 ${F(r.up)}／下軌 ${F(r.dn)}），收盤在中軌${r.close >= r.mid ? '上方' : '下方'}；失效價（近60日低）${F(r.low60)}。加權日K資料至 ${r.barsDate}。`);
    setHtml(judgeEl, `<b>對行情判斷【${r.state}】</b>（日線數週）：${r.judge}本卡只當警戒／確認參考，不進法人燈號，配燈號與量價一起看。`);
  }

  function mount(force) {
    const route = document.body.dataset.route || location.hash.slice(1);
    const detail = document.getElementById('multik-detail');
    const detailOpen = detail && !detail.hidden && detail.innerHTML;
    let card = document.getElementById('buare-ind');
    if (route !== 'kline' || detailOpen) { card?.remove(); return; }
    const nav = document.getElementById('multik-nav'), settings = document.getElementById('k-settings');
    if (!nav && !settings) return;
    if ((!market || !multik) && !loading) { loading = true;
      const t = Math.floor(Date.now() / 600000);
      Promise.all([
        fetch('data/market.json?t=' + t, { cache: 'no-store' }).then(r => r.json()).catch(() => null),
        fetch('data/multik.json?t=' + t, { cache: 'no-store' }).then(r => r.json()).catch(() => null),
      ]).then(([m, k]) => { market = m; multik = k; loading = false; mount(true); });
    }
    if (!force && window.__userScrolling && window.__userScrolling()) return;
    if (window.getSelection && String(window.getSelection())) return;
    if (!card) { card = document.createElement('section'); card.id = 'buare-ind'; card.className = 'sec bu-card'; buildCard(card);
      const anchor = document.getElementById('sweetzone-ind') || document.getElementById('vegaspa-ind')
        || document.getElementById('divergence-ind');
      if (anchor) anchor.after(card); else nav ? nav.after(card) : settings.before(card); }
    update(card);
  }

  document.addEventListener('click', e => {
    if (!e.target.closest?.('[data-bu-toggle]')) return;
    try { localStorage.setItem(ONKEY, isOn() ? '0' : '1') } catch (err) {}
    mount(true);
  });
  let queued = false;
  new MutationObserver(() => { if (queued) return; queued = true;
    requestAnimationFrame(() => { queued = false; mount(); }); })
    .observe(document.body, { childList: true, subtree: true });
  addEventListener('hashchange', () => setTimeout(mount, 50));
  mount();
  setInterval(mount, 4000);
})();
