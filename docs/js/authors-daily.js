// 作者最新主張與結算（2026-12-23 08:27 台北檢查）：②K線頁觀察卡。
// 加密胡適／聾五／睿紳／Logan羅根／海伊股倉，只標註對照、不進法人燈號、不是買賣訊號。
// 白話：每位作者最新說什麼、價位在哪、到期結算結果；讀不到的明標未確認，不猜。
(() => {
  const ROWS = [
    ['Logan羅根', '12/22 22:34 衝浪日誌「國安防線不可破」：聖誕假期外資放假、元旦前量縮、一次突破季線困難、年底前先拉回測底、2027 再挑戰季線。付費段關鍵價未確認。',
     '結算：收破 39,300 轉弱已觸發（12/22 收 38,667）；跌破 38,400 全面轉空未觸發（低 38,550）；站穩 40,111 升級未達成。白話：短線已轉弱，38,400 是下一道防線，守不住才全面轉空。'],
    ['睿紳', '12/23 日占偏空：09時預期修正、10時偏空下探、11時反轉失敗可能相對低點、12時低檔整理、13時略反彈；週占上漲缺乏持續性。另：華南金 30 以下才進、浩鼎 700 以上才有把握。附圖未確認。',
     '結算：12/22 日占方向偏弱命中、11點高點時段落空（高點在早盤 39,539、收 38,667 近最低），判部分命中，累計命中7/部分5/落空4。12/31 收 40,725 還差 2,058 點。占卜包裝、無規則，不當訊號。'],
    ['聾五', '12/21 23:18 新文大意：現況像鏡子、不能再用同樣方式看市場。無新價位；附圖未確認。',
     '結算進行中：目標 40,432/40,614/40,700 未觸及；12/22 收 38,667 仍在失效判準 38,400 上方（緩衝 267 點）；時間對稱投影 12/23 09:45 到期，12/26 後依寫死判準結算；12/30 富台結算轉折待驗證。'],
    ['加密胡適', '無新主張：12/22 社團重貼 12/20 主張、YouTube 最新仍是 12/22 影片。日線實體收上 40,300（圖面 40,350）→之後 4–6 個月 12345 路線。',
     '結算：12/22 收 38,667，未觸發；VIX 未觸 35.90 警戒。白話：沒站上 40,350 前，這條偏多路線還沒啟動，不要提前當多頭確認。'],
    ['海伊股倉', '12/23 07:18：ANT 跌破五日線、估值 352x 偏貴，116–122 美元是支撐觀察區；MU 估值 4.2–4.5x，論述是衰退幅度可能比市場預期小。美股個股觀察、不進台股燈號。',
     '結算：SPX 12/22 收 7,318，仍在共振區 7,379–7,439 下方未確認；Put 牆 7,245/7,250 未跌破、7,200 失效未觸發；12/23 PCE 為變數。'],
  ];
  function mount() {
    const route = document.body.dataset.route || location.hash.slice(1);
    const detail = document.getElementById('multik-detail');
    let card = document.getElementById('authors-daily-ind');
    if (route !== 'kline' || (detail && !detail.hidden && detail.innerHTML)) { card?.remove(); return; }
    if (card) return;
    const anchor = document.getElementById('hushifib-ind') || document.getElementById('longwu-ind') || document.getElementById('multik-nav');
    if (!anchor) return;
    if (window.__userScrolling && window.__userScrolling()) return;
    card = document.createElement('section');
    card.id = 'authors-daily-ind'; card.className = 'sec';
    card.innerHTML = '<h2>作者最新主張與結算（12/23 08:27 更新・觀察・不進燈號）</h2>'
      + '<p class="muted">怎麼看：這張卡把五位作者最新說法和到期結算放在一起對照，看多久以每條標的期限為準；作者說法不是本站訊號，價位到了/破了才算數，讀不到的標未確認。</p>'
      + ROWS.map(([n, a, b]) => `<h3>${n}</h3><p>${a}</p><p class="muted">${b}</p>`).join('');
    anchor.after(card);
  }
  let queued = false;
  new MutationObserver(() => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; mount(); }); })
    .observe(document.body, { childList: true, subtree: true });
  addEventListener('hashchange', () => setTimeout(mount, 50));
  mount(); setInterval(mount, 4000);
})();
