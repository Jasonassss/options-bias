// 二哥不接刀警戒代理（觀察層・不進燈號，2026-12-23 加入）
// 來源：二哥 2026-12-23 盤後「BP/SC 賣方壓、微台散戶一路做多，掉下來的刀子不接」。
// 原版是盤中主動買賣分類（BPSC）＋微台散戶即時值，公開盤後資料做不到；
// 本卡代理：①散戶比＝小台指 −三大法人淨未平倉÷全市場未平倉
// ②賣方壓＝三大法人選擇權未平倉 (SC+BP)÷(BC+SC+BP+SP)
// 兩者近250日百分位皆>=80 亮黃燈（不接刀）；散戶百分位退到<60 且價格站回
// 20日均線（關鍵價）＝警戒解除、才觀察反彈。回測見 backtests/erge_noknife.py：
// 黃燈後1日偏弱（事件9次跌67%均-0.37%），但5/20日反而偏漲，只能當短線警戒、
// 不能當做空訊號；⑦準確度列待驗證。
(() => {
  const ONKEY = 'txo.erge.on';
  let market = null, loading = false;
  const F = v => v == null || !isFinite(v) ? '—' : Math.round(v).toLocaleString('zh-TW');
  const isOn = () => { try { return localStorage.getItem(ONKEY) !== '0' } catch (e) { return true } };
  function compute(days, kline) {
    if (!days || days.length < 2) return null;
    const last = days[days.length - 1];
    const yellow = last.retail_pct >= 80 && last.seller_pct >= 80;
    const near = !yellow && (last.retail_pct >= 80 || last.seller_pct >= 80
      || (last.retail_pct >= 70 && last.seller_pct >= 70));
    let streak = 0;
    for (let i = days.length - 1; i >= 0; i--) {
      if (days[i].retail_pct >= 80 && days[i].seller_pct >= 80) streak++; else break;
    }
    const closes = (kline || []).map(k => k.c).filter(v => v > 0);
    const ma20 = closes.length >= 20
      ? closes.slice(-20).reduce((a, b) => a + b, 0) / 20 : null;
    const px = closes.length ? closes[closes.length - 1] : null;
    const released = !yellow && last.retail_pct < 60 && ma20 && px >= ma20;
    return { last, yellow, near, streak, ma20, px, released };
  }
  window.__txoErge = { compute };
  const style = document.createElement('style');
  style.textContent = `.eg-card{line-height:1.8;max-width:100%;overflow-x:clip;overflow-anchor:none;font-variant-numeric:tabular-nums}
.eg-card button{min-height:48px;font-size:16px;font-weight:800;border-radius:10px;padding:10px 14px;margin:4px 8px 4px 0;cursor:pointer;background:#1d2422;color:#eef7f2;border:2px solid #ffb020;max-width:100%;white-space:normal;overflow-wrap:anywhere;line-height:1.35}
.eg-card button.on{background:#ffb020;color:#332200}
.eg-card .eg-row{margin:8px 0;overflow-wrap:anywhere}
@media(max-width:420px){.eg-card button{width:100%;margin-right:0}}`;
  document.head.appendChild(style);
  const setHtml = (el, h) => { if (el && el.innerHTML !== h) el.innerHTML = h; };
  function buildCard(card) {
    card.innerHTML = `<h2>不接刀警戒（二哥・觀察・不進燈號）</h2>`
      + `<div class="eg-row"><b>這個觀察做什麼用：</b>跌勢中散戶越做多、選擇權賣方越壓（賣 Call 擋上方＋買 Put 賭跌），越像刀子還沒落地、先不要伸手接。兩邊同時極端亮黃燈；等散戶退潮、價格站回關鍵價，警戒才解除。<b>看多久：</b>每日盤後更新，看 1～5 日短線警戒，不是中長線方向。</div>`
      + `<div class="eg-row"><button type="button" data-eg-toggle>不接刀警戒・目前開・按了關</button></div>`
      + `<div class="eg-row" data-eg-reading>資料載入中…</div>`
      + `<div class="eg-row" data-eg-judge></div>`
      + `<div class="eg-row"><b>來源與口徑（代理版、非原版）：</b>二哥 2026-12-23 盤後主張 BP/SC 賣方壓＋微台散戶一路做多、不接刀。原版是盤中主動買賣分類，公開盤後資料做不到；本卡代理：散戶比＝小台指「−三大法人淨未平倉÷全市場未平倉」（正值＝散戶淨做多），賣方壓＝三大法人選擇權未平倉 (SC+BP)÷全部四邊。兩者近 250 日百分位皆 ≥80 亮黃燈。回測 2024–2026 黃燈事件 9 次：隔日跌 67% 均 −0.37%，但只有 9 次、未達統計顯著，而且門檻放寬到 70/70（18 次）隔日反而均 +0.98%，方向會隨門檻翻號；20 日均 +3.43%。所以只能當「先別接」的提醒、不能拿來做空。2026-12-24 組合測試（加進價格、籌碼兩兩／三項）也沒有任何組合過關。結算靠重跑 backtests/erge_noknife.py，未排進每日排程。</div>`;
  }
  function update(card) {
    const on = isOn();
    const tog = card.querySelector('[data-eg-toggle]');
    const t = `不接刀警戒・目前${on ? '開・按了關' : '關・按了開'}`;
    if (tog.textContent !== t) tog.textContent = t;
    tog.classList.toggle('on', on);
    const reading = card.querySelector('[data-eg-reading]');
    const judgeEl = card.querySelector('[data-eg-judge]');
    if (!on) { setHtml(reading, '已關閉（只控制本卡顯示，不影響燈號）。'); setHtml(judgeEl, ''); return; }
    if (!market) return;
    const r = compute(market.erge?.days, market.kline);
    if (!r) { setHtml(reading, '散戶比／賣方壓逐日資料不足，暫不判讀（不編造）。'); setHtml(judgeEl, ''); return; }
    const L = r.last;
    setHtml(reading,
      `<b>目前讀數（${L.d} 盤後）：</b>小台散戶比 <b>${L.retail.toFixed(2)}%</b>（近250日百分位 <b>${L.retail_pct}</b>，${L.retail > 0 ? '散戶淨做多' : '散戶淨做空'}）；`
      + `賣方壓 <b>${L.seller.toFixed(2)}%</b>（百分位 <b>${L.seller_pct}</b>，SC ${F(L.sc)} 口＋BP ${F(L.bp)} 口 對 BC ${F(L.bc)} 口＋SP ${F(L.sp)} 口）。`
      + (r.ma20 ? `<br>關鍵價（台指期 20 日均線）<b>${F(r.ma20)}</b>，最新收盤 ${F(r.px)} ${r.px >= r.ma20 ? '在關鍵價上方' : '在關鍵價下方'}。` : ''));
    const judge = r.yellow
      ? `散戶做多與賣方壓同時極端（連續 ${r.streak} 天黃燈），刀子可能還沒落地：不接刀、不摸底，等散戶百分位退到 60 以下且價格站回關鍵價${r.ma20 ? ` ${F(r.ma20)}` : ''} 才解除警戒、觀察反彈。`
      : r.released
        ? '散戶已退潮（百分位 <60）且價格站回 20 日均線，警戒解除，可以觀察反彈是否延續；這不是買訊，仍要看量價與燈號。'
        : r.near
          ? '一邊已極端、另一邊還沒跟上，接近黃燈但未同時極端：先提高警戒、不追空也不急接，兩邊都衝上百分位 80 才亮黃燈。'
          : `兩邊未同時極端，黃燈未觸發。目前散戶百分位 ${L.retail_pct}、賣方壓百分位 ${L.seller_pct}，要兩邊都 ≥80 才算不接刀警戒；解除條件是散戶退潮（百分位 <60）＋站回關鍵價${r.ma20 ? ` ${F(r.ma20)}` : ''}。`;
    setHtml(judgeEl, `<b>對行情判斷【${r.yellow ? '● 黃燈・不接刀' : r.released ? '警戒解除・觀察反彈' : r.near ? '接近黃燈' : '未觸發'}】</b>（1～5 日）：${judge}本卡觀察層，不進法人燈號。`);
  }
  function mount(force) {
    const route = document.body.dataset.route || location.hash.slice(1);
    const detail = document.getElementById('multik-detail');
    const detailOpen = detail && !detail.hidden && detail.innerHTML;
    let card = document.getElementById('erge-ind');
    if (route !== 'kline' || detailOpen) { card?.remove(); return; }
    const nav = document.getElementById('multik-nav'), settings = document.getElementById('k-settings');
    if (!nav && !settings) return;
    if (!market && !loading) { loading = true;
      const t = Math.floor(Date.now() / 600000);
      fetch('data/market.json?t=' + t, { cache: 'no-store' }).then(r => r.json()).catch(() => null)
        .then(m => { market = m; loading = false; mount(true); });
    }
    if (!force && window.__userScrolling && window.__userScrolling()) return;
    if (window.getSelection && String(window.getSelection())) return;
    if (!card) { card = document.createElement('section'); card.id = 'erge-ind'; card.className = 'sec eg-card'; buildCard(card);
      const anchor = document.getElementById('linhou-ind') || document.getElementById('rollover-ind') || document.getElementById('buare-ind');
      if (anchor) anchor.after(card); else nav ? nav.after(card) : settings.before(card); }
    update(card);
  }
  document.addEventListener('click', e => {
    if (!e.target.closest?.('[data-eg-toggle]')) return;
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
