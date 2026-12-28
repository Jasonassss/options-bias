// haruto11d 代理觀察卡（觀察層・不進燈號，2026-12-23 加入）
// A 代理（疑似）：法人 Call/Put 未平倉比＝三大法人 (BC+SC)÷(BP+SP)，近250日百分位。
//   高＝Call 擁擠警戒、低＝Put 恐慌（回測見 backtests/haruto11d.py）。
// B 精神代理（非本體）：外資大台 空方未平倉÷多方未平倉，近250日百分位；
//   原版算法未公開，本卡只借「外資期貨空單擁擠度」精神，不是原指標。
// 浮動轉折價＝(VWAP20＋MA20)÷2（台指期日K，VWAP 用典型價量加權）；
//   站上偏多觀察、跌破空手（不做空）：回測翻轉做空輸給持有，空手版降回撤。
(() => {
  const ONKEY = 'txo.haruto.on';
  let market = null, loading = false;
  const F = v => v == null || !isFinite(v) ? '—' : Math.round(v).toLocaleString('zh-TW');
  const isOn = () => { try { return localStorage.getItem(ONKEY) !== '0' } catch (e) { return true } };
  function compute(days, kline) {
    if (!days || days.length < 2) return null;
    const last = days[days.length - 1];
    const k = (kline || []).filter(x => x.c > 0);
    let vwap = null, ma20 = null, pivot = null, px = null;
    if (k.length >= 20) {
      const w = k.slice(-20);
      const tv = w.reduce((a, x) => a + (x.v || 0), 0);
      vwap = tv ? w.reduce((a, x) => a + ((x.h + x.l + x.c) / 3) * (x.v || 0), 0) / tv
        : w.reduce((a, x) => a + x.c, 0) / 20;
      ma20 = w.reduce((a, x) => a + x.c, 0) / 20;
      pivot = (vwap + ma20) / 2;
      px = k[k.length - 1].c;
    }
    return { last, vwap, ma20, pivot, px, above: pivot != null && px >= pivot };
  }
  window.__txoHaruto = { compute };
  const style = document.createElement('style');
  style.textContent = `.hr-card{line-height:1.8;max-width:100%;overflow-x:clip;overflow-anchor:none;font-variant-numeric:tabular-nums}
.hr-card button{min-height:48px;font-size:16px;font-weight:800;border-radius:10px;padding:10px 14px;margin:4px 8px 4px 0;cursor:pointer;background:#1d2422;color:#eef7f2;border:2px solid #4cc2ff;max-width:100%;white-space:normal;overflow-wrap:anywhere;line-height:1.35}
.hr-card button.on{background:#4cc2ff;color:#06283d}
.hr-card .hr-row{margin:8px 0;overflow-wrap:anywhere}
@media(max-width:420px){.hr-card button{width:100%;margin-right:0}}`;
  document.head.appendChild(style);
  const setHtml = (el, h) => { if (el && el.innerHTML !== h) el.innerHTML = h; };
  function buildCard(card) {
    card.innerHTML = `<h2>haruto11d 代理（A／B／浮動轉折・觀察・不進燈號）</h2>`
      + `<div class="hr-row"><b>這個觀察做什麼用：</b>三個代理讀數一起看位置。A＝法人 Call／Put 未平倉比，太高代表押漲的人擠在一起（擁擠警戒）、太低代表買 Put 避險恐慌（跌深反彈燃料）；B＝外資大台空單÷多單，看外資期貨空單擠不擠；浮動轉折價＝近 20 日量加權均價（VWAP20）與 20 日均線（MA20）的平均，價格站上偏多觀察、跌破就空手等，不拿來做空。<b>看多久：</b>每日盤後更新，A／B 看 5～20 日位置，轉折價看約 1 個月趨勢分界。</div>`
      + `<div class="hr-row"><button type="button" data-hr-toggle>haruto11d 代理・目前開・按了關</button></div>`
      + `<div class="hr-row" data-hr-reading>資料載入中…</div>`
      + `<div class="hr-row" data-hr-judge></div>`
      + `<div class="hr-row"><b>來源與口徑（代理版、非原版）：</b>haruto11d 原版公式未公開。A 是疑似代理：三大法人選擇權未平倉 (BC+SC)÷(BP+SP)；B 是精神代理、非本體：外資臺股期貨空方未平倉÷多方未平倉，只借空單擁擠度精神。兩者都看近 250 日百分位。回測 2024-04～2026-12（653 日）：A 百分位 ≥80 的日子（重疊計算 n=207）後 20 日均 −0.68%、跌 49%（基準均 +2.36%、跌 31%），但 20 日去重只有 19 次、均 +0.77%、跌 37%，擁擠警戒未證實；A ≤20 後 20 日均 +5.50%、跌 13%＝恐慌低檔偏反彈。轉折價 2024 年起：上多下空翻轉累計 −13.9% 輸給持有不動 +110.1%，上多下空手 +45.4% 但最大回撤 −18.7% 小於持有的 −29.4%，所以跌破只空手、不做空。2026-12-24 組合測試：A≥80 單獨沒過關，但「5 日線在 20 日線下＋P/C 近一年最低 20%＋A≥80」跌勢中 10 日內再破 20 日低 59%（沒亮 36%，22 段，驗證段 BH 通過），已列⑦有效、凍結後新樣本累積中。A 碼是代理，尺度和作者公布的 A 碼不同，不能拿來對作者數字。結算靠重跑 backtests/haruto11d.py、combo_authors.py。</div>`;
  }
  function update(card) {
    const on = isOn();
    const tog = card.querySelector('[data-hr-toggle]');
    const t = `haruto11d 代理・目前${on ? '開・按了關' : '關・按了開'}`;
    if (tog.textContent !== t) tog.textContent = t;
    tog.classList.toggle('on', on);
    const reading = card.querySelector('[data-hr-reading]');
    const judgeEl = card.querySelector('[data-hr-judge]');
    if (!on) { setHtml(reading, '已關閉（只控制本卡顯示，不影響燈號）。'); setHtml(judgeEl, ''); return; }
    if (!market) return;
    const r = compute(market.haruto?.days, market.kline);
    if (!r) { setHtml(reading, 'A／B 逐日資料不足，暫不判讀（不編造）。'); setHtml(judgeEl, ''); return; }
    const L = r.last;
    const aState = L.a_pct >= 80 ? '擁擠警戒' : L.a_pct <= 20 ? '恐慌低檔' : '中性';
    const bState = L.b_pct >= 80 ? '外資空單擁擠' : L.b_pct <= 20 ? '外資空單退潮' : '中性';
    setHtml(reading,
      `<b>目前讀數（${L.d} 盤後）：</b>A 法人 Call／Put 未平倉比 <b>${L.a.toFixed(2)}</b>（Call ${F(L.call_oi)} 口÷Put ${F(L.put_oi)} 口，近250日百分位 <b>${L.a_pct}</b>，${aState}）；`
      + `B 外資大台空／多 <b>${L.b.toFixed(2)}</b>（空 ${F(L.f_short)} 口÷多 ${F(L.f_long)} 口，百分位 <b>${L.b_pct}</b>，${bState}，精神代理非本體）。`
      + (r.pivot ? `<br>浮動轉折價 <b>${F(r.pivot)}</b>（VWAP20 ${F(r.vwap)}、MA20 ${F(r.ma20)}），最新收盤 ${F(r.px)} 在轉折價${r.above ? '上方' : '下方'}。` : ''));
    const parts = [];
    parts.push(L.a_pct >= 80
      ? 'A 在擁擠區：押漲部位擠，追高風險大、拉回機率升，先降追價。'
      : L.a_pct <= 20
        ? 'A 在恐慌區：Put 避險擁擠，歷史上之後 20 日偏反彈，但恐慌中可先再探低，分批不摸底。'
        : 'A 中性：法人 Call／Put 位置不極端，不單獨給方向。');
    parts.push(L.b_pct >= 80
      ? 'B 外資空單擁擠：空單擠代表下跌有燃料也可能回補，單看 B 歷史預警力弱，只當位置提醒。'
      : L.b_pct <= 20
        ? 'B 外資空單退潮：空方壓力減輕。'
        : 'B 中性。');
    if (r.pivot) parts.push(r.above
      ? `價格站上轉折價 ${F(r.pivot)}：偏多觀察、拉回守轉折價才算趨勢未壞。`
      : `價格跌破轉折價 ${F(r.pivot)}：空手等站回，不做空（回測翻轉做空輸給持有）。`);
    setHtml(judgeEl, `<b>對行情判斷【${aState}・${r.pivot ? (r.above ? '站上轉折偏多觀察' : '跌破轉折空手') : '轉折資料不足'}】</b>（5～20 日）：${parts.join('')}本卡觀察層，不進法人燈號。`);
  }
  function mount(force) {
    const route = document.body.dataset.route || location.hash.slice(1);
    const detail = document.getElementById('multik-detail');
    const detailOpen = detail && !detail.hidden && detail.innerHTML;
    let card = document.getElementById('haruto-ind');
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
    if (!card) { card = document.createElement('section'); card.id = 'haruto-ind'; card.className = 'sec hr-card'; buildCard(card);
      const anchor = document.getElementById('erge-ind') || document.getElementById('linhou-ind') || document.getElementById('rollover-ind');
      if (anchor) anchor.after(card); else nav ? nav.after(card) : settings.before(card); }
    update(card);
  }
  document.addEventListener('click', e => {
    if (!e.target.closest?.('[data-hr-toggle]')) return;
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
