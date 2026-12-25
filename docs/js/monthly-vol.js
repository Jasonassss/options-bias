// 月線量價背離中空觀察（觀察層・不進燈號，2026-12-25 加入）
// 來源：「探吃人的簡單股市」2026-12-25 主張 6 月天量後量縮、
// 9 月創高量價背離、10 月量增價跌破季線，中空先看 32k（圖黃線
// 約 32,000，無精確標、無失效、無期限）。本站量化：A=月高創12月
// 新高+日均成交金額<=此前6月天量月70%（證交所官方金額）；
// B=A後3月內量增價跌+月收破季線。backtests/monthly_vol_divergence.py
// 每日結算，寫 data/monthly_vol.json。
(() => {
  let data = null, loading = false;
  const F = v => v == null || !isFinite(v) ? '—' : Math.round(v).toLocaleString('zh-TW');
  const P = v => v == null || !isFinite(v) ? '—' : (v > 0 ? '+' : '') + v.toFixed(1) + '%';
  const style = document.createElement('style');
  style.textContent = `.mvol-card{line-height:1.8;max-width:100%;overflow-x:clip;overflow-anchor:none;font-variant-numeric:tabular-nums}
.mvol-card .mvol-row{margin:8px 0;overflow-wrap:anywhere}`;
  document.head.appendChild(style);
  const setHtml = (el, h) => { if (el && el.innerHTML !== h) el.innerHTML = h; };
  function render(card) {
    if (!data || !data.reading) { setHtml(card, '<h2>月線量價背離中空（觀察・不進燈號）</h2><div class="mvol-row">資料載入中…</div>'); return; }
    const r = data.reading;
    const ev = (data.events || []).map(e =>
      `${e.ym} ${e.kind === 'A' ? '背離' : '確認'}（收 ${F(e.close)}，後3/6/12月 ${P(e.ret3)}/${P(e.ret6)}/${P(e.ret12)}，其後最低 ${F(e.min_low)}${e.hit_target ? '，已觸 32,000' : ''}）`).join('；');
    const months = (r.months || []).map(m =>
      `${m.ym} 高${F(m.h)} 收${F(m.c)} 日均額${F(m.avgval)}億`).join('；');
    setHtml(card, `<h2>月線量價背離中空（觀察・不進燈號）</h2>`
      + `<div class="mvol-row"><b>這個觀察做什麼用：</b>作者主張台股 2026 年 6 月爆天量後成交金額一路縮、9 月價格再創高但量跟不上（量價背離），10 月量增價跌跌破季線，中期偏空先看 32,000。本站把它量化成兩個事件持續結算：<b>A 背離</b>=月高創 12 個月新高、且日均成交金額只剩此前 6 個月天量月的 70% 以下；<b>B 確認</b>=A 後 3 個月內出現量增價跌月且月收盤跌破季線（60 日均線）。<b>看多久：</b>月線級距，看 3～12 個月，不是短線訊號。量用證交所官方成交金額的日均值（消除每月交易日數差異），與作者圖上數字略有出入、方向一致。</div>`
      + `<div class="mvol-row"><b>目前階段（${r.ym}，加權收 ${F(r.close)}）：</b>A 背離已於 ${r.a_ym || '—'} 成立（9 月高 48,602 創高、日均額 8,812 億，只有 6 月天量月日均 13,839 億的 64%）；B 確認已於 ${r.b_ym || '—'} 成立（10 月高 49,969 後收跌、日均額回升、月收跌破季線）。本月日均額 ${F(r.avgval)} 億（${r.days} 個交易日，月總額 ${F(r.val)} 億），季線 ${F(r.ma60)}，現價在季線${r.below_ma60 ? '下方' : '上方'}；月 KD K${r.k}/D${r.d}、月 RSI ${r.rsi}，已從高檔回落。作者目標 32,000 距現價 ${P(r.target_dist_pct)}（距 10 月高 49,969 約 -36%），本波最低 34,848 尚未觸及。近 8 月：${months}。</div>`
      + `<div class="mvol-row"><b>歷史回測（加權月線 1997-08～2026-12，毛報酬未扣成本）：</b>A 背離 29 年只出現 4 次（含本次），歷史 3 次後 12 個月跌 33%、均 -2.8%，12 個月內最大回撤均 -14.5%，觸及 -20% 占 33%、觸及 -36%（32k 類幅度）<b>0 次</b>；任意月基準後 12 個月均 +9.6%、觸 -20% 占 29%，背離後確實比平常弱，但樣本太小。B 確認歷史 2 次後 12 個月均 +3.8%，不比無背離的同型確認月（18 次均 +7.6%、觸 -36% 22%）更空。門檻放寬到 80% 有 9 次、後 12 個月均 +2.7% 反而偏漲；A 加月 RSI≥70 只有 2 次（含本次）歷史那次跌深。誠實講：<b>背離是弱警戒、不是中空保證，32,000 在歷史同型事件從未達成過</b>，價值是標記大週期風險狀態並累積前向結算，<b>不可單靠它做空</b>。</div>`
      + `<div class="mvol-row"><b>失效條件（作者未給，本站自定）：</b>月收盤站回季線、且日均成交金額回升創 6 個月新高，代表量價重新同步，本次中空觀察失效；只站回季線但量沒回來，先降為中性觀察。事件前向結算：${ev || '尚無'}。</div>`
      + `<div class="mvol-row"><b>口徑與限制：</b>${data.method || ''}。資料截至 ${data.updated || '—'} 月（進行中月為未收月值、每日更新，不是即時價）。</div>`);
  }
  function mount() {
    const route = document.body.dataset.route || location.hash.slice(1);
    const detail = document.getElementById('multik-detail');
    const detailOpen = detail && !detail.hidden && detail.innerHTML;
    let card = document.getElementById('mvol-ind');
    if (route !== 'kline' || detailOpen) { card?.remove(); return; }
    const nav = document.getElementById('multik-nav'), settings = document.getElementById('k-settings');
    if (!nav && !settings) return;
    if (!data && !loading) { loading = true;
      fetch('data/monthly_vol.json?t=' + Math.floor(Date.now() / 600000), { cache: 'no-store' })
        .then(r => r.json()).catch(() => null)
        .then(d => { data = d; loading = false; mount(); });
    }
    if (window.__userScrolling && window.__userScrolling()) return;
    if (window.getSelection && String(window.getSelection())) return;
    if (!card) { card = document.createElement('section'); card.id = 'mvol-ind'; card.className = 'sec mvol-card';
      const anchor = document.getElementById('wsqueeze-ind') || document.getElementById('poc-ind');
      if (anchor) anchor.after(card); else nav ? nav.after(card) : settings.before(card); }
    render(card);
  }
  let queued = false;
  new MutationObserver(() => { if (queued) return; queued = true;
    requestAnimationFrame(() => { queued = false; mount(); }); })
    .observe(document.body, { childList: true, subtree: true });
  addEventListener('hashchange', () => setTimeout(mount, 50));
  mount();
  setInterval(mount, 4000);
})();
