// 梁邦儀兩年線(480日)/三年線(720日)長線觀察（觀察層・不進燈號，2026-12-28）
// 來源：梁邦儀 2026-12-28 主張加權跌破月/季/半年/年線後觀察480日線
// 33,000-35,000、720日線28,600，月MACD死叉警戒不猜底。
// backtests/liang_long_ma.py 每日結算寫 data/liang_long_ma.json。
(() => {
  let data = null, loading = false;
  const F = v => v == null || !isFinite(v) ? '—' : Math.round(v).toLocaleString('zh-TW');
  const P = v => v == null || !isFinite(v) ? '—' : (v > 0 ? '+' : '') + v.toFixed(1) + '%';
  const style = document.createElement('style');
  style.textContent = `.llm-card{line-height:1.8;max-width:100%;overflow-x:clip;overflow-anchor:none;font-variant-numeric:tabular-nums}
.llm-card .llm-row{margin:8px 0;overflow-wrap:anywhere}`;
  document.head.appendChild(style);
  const setHtml = (el, h) => { if (el && el.innerHTML !== h) el.innerHTML = h; };
  function render(card) {
    if (!data || !data.reading) { setHtml(card, '<h2>兩年線／三年線長線觀察（觀察・不進燈號）</h2><div class="llm-row">資料載入中…</div>'); return; }
    const r = data.reading, s = data.summary;
    setHtml(card, `<h2>兩年線／三年線長線觀察（觀察・不進燈號）</h2>`
      + `<div class="llm-row"><b>這個觀察做什麼用：</b>梁邦儀主張加權已跌破月線、季線、半年線、年線（240日均），長線下一個要觀察的是兩年線（480日均，作者估33,000–35,000）與三年線（720日均，作者估28,600），月MACD死叉警戒、不猜底。<b>看多久：</b>年線級距，看未來數月到兩年，不是短線訊號。</div>`
      + `<div class="llm-row"><b>目前讀數（${r.date} 加權收 ${F(r.close)}）：</b>月線20日 ${F(r.ma['20'])}（${P(r.dist['20'])}）、季線60日 ${F(r.ma['60'])}（${P(r.dist['60'])}）、半年線120日 ${F(r.ma['120'])}（${P(r.dist['120'])}）、年線240日 ${F(r.ma['240'])}（${P(r.dist['240'])}）全在價上；<b>兩年線480日 ${F(r.ma['480'])}，現價在它上方 ${P(r.dist['480'])}，跌到它要再跌約 ${P(-(1-1/(1+r.dist['480']/100))*100)}；三年線720日 ${F(r.ma['720'])}，現價上方 ${P(r.dist['720'])}</b>。本站自算480線比作者區間下緣還低、720線與作者28,600吻合，差異是均線每日移動、作者用區間估。</div>`
      + `<div class="llm-row"><b>本站回測（加權1997–2026）：</b>收盤跌破年線且距兩年線超過5%的事件共 ${s.n_prior} 次（不含本波），之後480個交易日內<b>${s.hit480} 次全部觸到兩年線、${s.hit720} 次全部觸到三年線</b>，期間最低點中位 ${P(s.median_min_pct)}。但要注意：歷史事件發生時距兩年線中位只有 ${P(s.median_dist480)}，<b>本波距兩年線 ${P(r.dist['480'])} 是歷史最大</b>（前兩年漲太快、均線還在低處），觸線需要的跌幅比歷史任何一次都大，不能把11/11直接當保證。兩年線本身當支撐：回測480線附近 ${s.support_n} 次，先反彈10%的 ${s.support_bounce} 次、先跌破線下5%的 ${s.support_break} 次，約一半一半，<b>兩年線不是鐵板支撐、不可單靠它抄底</b>。</div>`
      + `<div class="llm-row"><b>與其他長線主張對照（分開結算不混）：</b>Frank Yu年線門檻41,500看2027年春站不站得上；月線量價背離看32,000，與兩年線 ${F(r.ma['480'])} 接近但定義不同；本卡看480/720日均線實際值，每日移動。</div>`
      + `<div class="llm-row"><b>失效條件（作者未給，本站自定）：</b>加權收盤站回年線240日 ${F(r.ma['240'])} 上方並維持，長線警戒解除；跌破兩年線則看三年線。口徑：${data.method}。資料截至 ${data.updated}${data.updated && Date.now()-Date.parse(data.updated)>2*864e5?'（⚠資料已逾2天未更新，來源延遲，讀數先打折）':''}，每日更新、不是即時價。</div>`);
  }
  function mount() {
    const route = document.body.dataset.route || location.hash.slice(1);
    const detail = document.getElementById('multik-detail');
    const detailOpen = detail && !detail.hidden && detail.innerHTML;
    let card = document.getElementById('llm-ind');
    if (route !== 'kline' || detailOpen) { card?.remove(); return; }
    const nav = document.getElementById('multik-nav'), settings = document.getElementById('k-settings');
    if (!nav && !settings) return;
    if (!data && !loading) { loading = true;
      fetch('data/liang_long_ma.json?t=' + Math.floor(Date.now() / 600000), { cache: 'no-store' })
        .then(r => r.json()).catch(() => null)
        .then(d => { data = d; loading = false; mount(); });
    }
    if (window.__userScrolling && window.__userScrolling()) return;
    if (window.getSelection && String(window.getSelection())) return;
    if (!card) { card = document.createElement('section'); card.id = 'llm-ind'; card.className = 'sec llm-card';
      const anchor = document.getElementById('nmtf-ind') || document.getElementById('mblk-ind') || document.getElementById('mvol-ind');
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
