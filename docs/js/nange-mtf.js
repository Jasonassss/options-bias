// 南哥多週期裸K結構觀察（觀察層・不進燈號，2026-12-27 加入）
// 來源：南哥量化交易 @steven821212 2026-12-27 10:23 台北時間主張
// 純日盤 4H+1H 同向、5分K Sweep->BOS->回測進場、停損 Sweep 外
// 0.2%、停利 2R、夜盤只監控。作者未公開趨勢定義，本站代理版
// （非原版）定義與回測見 backtests/nange_mtf_structure.py，
// daily_settle 每日結算寫 data/nange_mtf.json，前向訊號自
// 2026-12-28 起登錄不覆寫。
(() => {
  let data = null, loading = false;
  const F = v => v == null || !isFinite(v) ? '—' : Math.round(v).toLocaleString('zh-TW');
  const D = v => v > 0 ? '多頭' : v < 0 ? '空頭' : '中性';
  const style = document.createElement('style');
  style.textContent = `.nmtf-card{line-height:1.8;max-width:100%;overflow-x:clip;overflow-anchor:none;font-variant-numeric:tabular-nums}
.nmtf-card .nmtf-row{margin:8px 0;overflow-wrap:anywhere}`;
  document.head.appendChild(style);
  const setHtml = (el, h) => { if (el && el.innerHTML !== h) el.innerHTML = h; };
  function render(card) {
    if (!data || !data.reading) { setHtml(card, '<h2>南哥多週期裸K結構（觀察・不進燈號）</h2><div class="nmtf-row">資料載入中…</div>'); return; }
    const r = data.reading, b = r.bos_day || {};
    const same = b.trend4 && b.trend4 === b.trend1;
    const fs = data.forward_stats || {};
    const fwd = fs.n ? `前向已結算 ${fs.n} 筆、勝率 ${fs.win_pct}%、期望值 ${fs.expectancy_r}R、最大回撤 ${fs.max_dd_r}R`
      : '前向樣本自 2026-12-28 起登錄，目前 0 筆已結算';
    const open = r.open_position
      ? `目前有一筆未結算訊號：${r.open_position.entry_time} ${r.open_position.direction > 0 ? '多' : '空'} ${F(r.open_position.entry)}，停損 ${F(r.open_position.stop)}、停利 ${F(r.open_position.target)}。`
      : '目前沒有未結算訊號。';
    setHtml(card, `<h2>南哥多週期裸K結構（觀察・不進燈號）</h2>`
      + `<div class="nmtf-row"><b>這個觀察做什麼用：</b>作者主張先看大週期方向、再用小週期找進場點：純日盤 4 小時K與 1 小時K同為多頭（或同為空頭）才切到 5 分K，等價格先刺破前一個擺盪低點掃掉停損單（Sweep）、再實體收盤站上內部前高確認結構突破（BOS）、回測突破價收紅K才進場做多，空方完全對稱；停損放在 Sweep 極值外再退 0.2%，停利 2R（R＝進場到停損的距離，例如風險 500 點、停利就是賺 1,000 點），夜盤只監控停損停利、不出新倉。<b>看多久：</b>4 小時與 1 小時定方向、5 分鐘找進場，抱倉最多 5 個交易日，屬短線波段、不是當沖也不是長線。<b>本站是代理版、不是作者原版</b>：作者沒公開 4H／1H 趨勢怎麼定義，本站主口徑用「最後一次 BOS 方向」（收上擺盪高＝多、收破擺盪低＝空），嚴格高高低高版與均線版並列回測在下方，數字差很多、不可挑最好看的當結論。</div>`
      + `<div class="nmtf-row"><b>目前讀數（資料截至 ${r.data_through} ${r.data_through_session}，台指期日盤收 ${F(r.last_day_close)}，盤後資料、不是即時價）：</b>主口徑 4H ${D(b.trend4)}（${b.trend4_why || '—'}）、1H ${D(b.trend1)}（${b.trend1_why || '—'}）。${same ? '兩週期同向，可以開始等 5 分K的 Sweep→BOS→回測型態，沒出現型態就不進場。' : '<b>兩週期不同向，照作者規則現在不找進場</b>，等 1H 與 4H 同向再說；硬做就是違反這套方法自己的前提。'}${open}對照定義分歧很大：嚴格高高低高版 4H／1H 與主口徑同向判斷一致，均線版（日盤）4H 與 1H 都是空頭，全盤（含夜盤）均線版卻都是多頭——趨勢定義不同、結論就不同，這正是作者未公開定義的最大風險。</div>`
      + `<div class="nmtf-row"><b>本站回測（台指期 5 分K，${r.first_bar} 至 ${r.data_through}，共 ${F(r.bars_total)} 根、約 33 個交易日，扣來回成本滑價 7 點）：</b>主口徑型態 29 個、趨勢濾網擋下 16 個、持倉中跳過 5 個，實際交易 8 筆（多 2、空 6），勝率 37.5%（3 筆停利 2R、5 筆停損），期望值 +0.11R／筆、總 +0.88R，最大回撤 -5.09R（連續 5 筆停損），平均風險 521 點／筆，出場 7 筆在夜盤、1 筆在日盤。2R 停利的損益兩平勝率約 34%，37.5% 只高一點、8 筆樣本完全不能下結論。其他定義：全盤趨勢版 8 筆期望值 +0.11R；嚴格高高低高版只剩 3 筆全停損、期望值 -1.02R；均線日盤版 8 筆 -0.27R、均線全盤版 7 筆 +0.27R；拿掉趨勢濾網 21 筆 -0.10R；夜盤也進場的對照組 27 筆 -0.07R（作者夜盤不出新倉的限制在這段資料有避開虧損，但樣本小）；日盤收盤就出場 8 筆 -0.01R，代表獲利主要靠抱過夜、不是當日行情。成本 0 點期望值 +0.13R、15 點 +0.09R，成本不是主要問題，勝率才是。</div>`
      + `<div class="nmtf-row"><b>較長代理對照（加權指數 5 分K，2026-09-30 至 12-24，約 60 天，非台指期、無夜盤K）：</b>主口徑 11 筆全是空單，勝率 63.6%、期望值 +0.89R、最大回撤 -2.04R。數字好看但不可直接信：這段是大多頭反轉大跌段、空單占盡便宜，而且加權指數沒有夜盤、停損停利只能用隔日跳空近似，台指期實盤夜盤就會先出場（上面台指期 8 筆有 7 筆夜盤出場就是證據）。兩邊差這麼多，說明結論高度依賴資料與時段，先當前向驗證的起點、不是已證實的優勢。</div>`
      + `<div class="nmtf-row"><b>作者案例核對：</b>作者舉 11/10 多 42,353 停損 41,788 停利 43,482（+1,124 點）與 11/23 空 36,093 停損 36,858（-770 點）兩例，沒有給總筆數、勝率與期望值彙總。本站代理版在這兩天都沒有產生相同進場訊號，停損反推的 Sweep 極值量級對得上、但進場時點對不上，表示本站定義與作者實際畫法仍有差距，案例不能當本站代理版的績效。</div>`
      + `<div class="nmtf-row"><b>怎麼用與失效：</b>只當觀察與前向驗證，不進燈號、不可單靠它下單。用法是等 4H 與 1H 同向後，看 5 分K是否依序完成 Sweep、BOS、回測三步，缺一步就不算訊號；進場後停損停利照規則、夜盤只監控。失效分兩層：單筆訊號跌破（做多）Sweep 極值外 0.2% 就停損出場、不凹單；整套代理版若前向累積滿 20 筆後期望值仍小於等於 0，就在⑦準確度頁列為不行並降級。${fwd}，每日盤後自動登錄結算、進場紀錄不覆寫。</div>`
      + `<div class="nmtf-row"><b>口徑與限制：</b>${data.method || ''}。免費台指期 5 分K歷史只有期交所前 30 個交易日逐筆檔、repo 每日累積保留 60 個交易日，抓不到更長歷史，所以回測只有約 33 個交易日、又是單邊大跌段，空單占多數，多頭環境完全沒測到；量最大月合約換月有跳空、4H 日盤尾段是不足 4 小時的短K，這些都會影響趨勢判斷。資料每日盤後更新，盤中看到的是上一個交易日收盤狀態、不是即時訊號。重跑：backtests/nange_mtf_structure.py backtest／backtest-yahoo／selftest。</div>`);
  }
  function mount() {
    const route = document.body.dataset.route || location.hash.slice(1);
    const detail = document.getElementById('multik-detail');
    const detailOpen = detail && !detail.hidden && detail.innerHTML;
    let card = document.getElementById('nmtf-ind');
    if (route !== 'kline' || detailOpen) { card?.remove(); return; }
    const nav = document.getElementById('multik-nav'), settings = document.getElementById('k-settings');
    if (!nav && !settings) return;
    if (!data && !loading) { loading = true;
      fetch('data/nange_mtf.json?t=' + Math.floor(Date.now() / 600000), { cache: 'no-store' })
        .then(r => r.json()).catch(() => null)
        .then(d => { data = d; loading = false; mount(); });
    }
    if (window.__userScrolling && window.__userScrolling()) return;
    if (window.getSelection && String(window.getSelection())) return;
    if (!card) { card = document.createElement('section'); card.id = 'nmtf-ind'; card.className = 'sec nmtf-card';
      const anchor = document.getElementById('mblk-ind') || document.getElementById('mvol-ind') || document.getElementById('wsqueeze-ind') || document.getElementById('poc-ind');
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
