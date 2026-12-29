// 月黑K高點突破觀察（觀察層・不進燈號，2026-12-26 加入）
// 來源：南哥量化交易 @steven821212 2026-12-26 主張前月黑K、次月
// 站上上月高點後2個月偏漲。作者圖案例成立日為月中日期，本站
// 分兩口徑複核：A=次月月收站上、B=次月內首個日收站上（作者
// 實際口徑）。加權指數代理（非台指期）。backtests/
// monthly_black_breakout.py 每日結算寫 data/monthly_black.json。
(() => {
  let data = null, loading = false;
  const F = v => v == null || !isFinite(v) ? '—' : Math.round(v).toLocaleString('zh-TW');
  const P = v => v == null || !isFinite(v) ? '—' : (v > 0 ? '+' : '') + v.toFixed(1) + '%';
  const style = document.createElement('style');
  style.textContent = `.mblk-card{line-height:1.8;max-width:100%;overflow-x:clip;overflow-anchor:none;font-variant-numeric:tabular-nums}
.mblk-card .mblk-row{margin:8px 0;overflow-wrap:anywhere}`;
  document.head.appendChild(style);
  const setHtml = (el, h) => { if (el && el.innerHTML !== h) el.innerHTML = h; };
  function render(card) {
    if (!data || !data.reading) { setHtml(card, '<h2>月黑K高點突破（觀察・不進燈號）</h2><div class="mblk-row">資料載入中…</div>'); return; }
    const r = data.reading;
    const ev = (data.recent_events || []).map(e =>
      `${e.date} 觸發進場 ${F(e.entry)}，後2個月 ${P(e.ret2)}`).join('；');
    const state = r.triggered
      ? `本月已於 ${r.triggered.date} 收盤站上前月高觸發（進場 ${F(r.triggered.entry)}），結算觸發月後 2 個月月收。`
      : `本月尚未觸發：${r.prev_ym} 是黑K、前月高 ${F(r.prev_high)}，本月收 ${F(r.close)} 距前月高還有 ${P(r.dist_to_prev_high_pct)}。若本月收黑K（目前開 ${F(r.cur_open)}、收 ${F(r.close)}，${r.cur_black_so_far ? '進行中為黑K' : '進行中非黑K'}），下月觸發條件改看本月高點 ${F(r.cur_high)}，距現價 ${P(r.dist_to_cur_high_pct)}：下月任一交易日收盤站上 ${F(r.cur_high)} 才算觸發，沒站上就沒有這個訊號、不可預先當多頭訊號用。`;
    setHtml(card, `<h2>月黑K高點突破（觀察・不進燈號）</h2>`
      + `<div class="mblk-row"><b>這個觀察做什麼用：</b>作者主張台指前一個月收黑K（月收低於月開）之後，下一個月站上前月最高點，代表空方月被多頭完全收復，後 2 個月偏漲。<b>看多久：</b>月線級距，看觸發後 2 個月，不是短線訊號。作者文字寫「隔月收盤站上」，但圖上案例成立日是月中日期（2021/06/28、2025/12/26、2026/04/10），本站分開複核兩口徑：<b>A</b>=次月月收站上前月高才進場；<b>B</b>=次月內第一個日收盤站上就進場（作者實際口徑）。本站用加權指數代理、非台指期連續合約，數字與作者略有出入。</div>`
      + `<div class="mblk-row"><b>目前狀態（${r.ym}，加權收 ${F(r.close)}）：</b>${state}</div>`
      + `<div class="mblk-row"><b>本站複核回測（加權 1998–2026，毛報酬未扣成本）：</b>作者宣稱 39 次、後2個月勝率 69.2%、均 +2.82%、累計 +23,285 點。本站口徑 B 算出 40 次、26 漲 14 跌勝率 65.0%、均 +3.43%、中位 +3.29%、累計 +28,539 點、最差 -13.4%——方向與量級對得上，次數差 1 次與數字差異來自加權代理台指期與出場定義。口徑 A（等月收確認）只有 31 次、勝率 58.1%、均 +1.67%，明顯弱於 B，因為等月收時進場前平均已漲 8.0%（B 為 5.1%），追高成本吃掉優勢。任意月基準後2個月勝率 60.2%、均 +1.23%，B 只比基準好一截、不是保證。去最近兩次極端值（2025/12 +24.0%、2026/04 +30.2%）後 B 勝率 63.2%、均 +2.18%，結論不靠那兩次撐，但 2020 後 12 次勝率 75% 明顯強於早期，多頭年樣本偏重。組合檢查：B 且觸發日站上季線（60 日均）38 次勝率 68.4%、均 +4.07%；在季線下觸發只有 2 次、兩次都跌，均 -8.6%。誠實講：<b>這是月線轉強確認、不是抄底訊號，觸發時已漲一段，不可單靠它追高</b>。</div>`
      + `<div class="mblk-row"><b>失效條件（作者未給，本站自定）：</b>觸發後月收盤跌回前月高點下方，代表突破失敗，本次觀察失效；未觸發前不成立任何方向判斷。最近事件：${ev}。</div>`
      + `<div class="mblk-row"><b>口徑與限制：</b>${data.method || ''}。資料截至 ${data.updated || '—'}${data.updated && Date.now()-Date.parse(data.updated)>2*864e5?'（⚠資料已逾2天未更新，來源延遲，讀數先打折）':''}（進行中月為未收月值、每日更新，不是即時價）。與上方月線量價背離卡方向相反時兩邊分開結算、不混算：那張看 3～12 個月風險，這張看觸發後 2 個月。</div>`);
  }
  function mount() {
    const route = document.body.dataset.route || location.hash.slice(1);
    const detail = document.getElementById('multik-detail');
    const detailOpen = detail && !detail.hidden && detail.innerHTML;
    let card = document.getElementById('mblk-ind');
    if (route !== 'kline' || detailOpen) { card?.remove(); return; }
    const nav = document.getElementById('multik-nav'), settings = document.getElementById('k-settings');
    if (!nav && !settings) return;
    if (!data && !loading) { loading = true;
      fetch('data/monthly_black.json?t=' + Math.floor(Date.now() / 600000), { cache: 'no-store' })
        .then(r => r.json()).catch(() => null)
        .then(d => { data = d; loading = false; mount(); });
    }
    if (window.__userScrolling && window.__userScrolling()) return;
    if (window.getSelection && String(window.getSelection())) return;
    if (!card) { card = document.createElement('section'); card.id = 'mblk-ind'; card.className = 'sec mblk-card';
      const anchor = document.getElementById('mvol-ind') || document.getElementById('wsqueeze-ind') || document.getElementById('poc-ind');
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
