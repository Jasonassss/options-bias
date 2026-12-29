// 矩陣輪廓相似走勢觀察（觀察層・不進燈號，2026-12-28）
// 來源：AlansPaPa @alanspapa 2026-12-28 09:18台北，台積電自身歷史
// 子序列長度20、Top4距離0.866-1.232、相似段2019 vs 2026，非目前預測。
// 本站版：目前最近20/60日走勢找歷史最相似段，看後5/20/60日分布。
// backtests/matrix_profile.py 每日結算寫 data/matrix_profile.json。
(() => {
  let data = null, loading = false;
  const P = v => v == null || !isFinite(v) ? '—' : (v > 0 ? '+' : '') + v.toFixed(1) + '%';
  const style = document.createElement('style');
  style.textContent = `.mp-card{line-height:1.8;max-width:100%;overflow-x:clip;overflow-anchor:none;font-variant-numeric:tabular-nums}
.mp-card .mp-row{margin:8px 0;overflow-wrap:anywhere}`;
  document.head.appendChild(style);
  const setHtml = (el, h) => { if (el && el.innerHTML !== h) el.innerHTML = h; };
  function block(e, m) {
    const cur = e.current[String(m)];
    const rows = cur.matches.map(mt =>
      `${mt.start}～${mt.end}（距離${mt.dist.toFixed(2)}，該段${P(mt.seg_ret)}，之後5個交易日${P(mt.fwd['5'])}、20個交易日${P(mt.fwd['20'])}、60個交易日${P(mt.fwd['60'])}）`).join('；');
    const d20 = cur.fwd_dist['20'], d60 = cur.fwd_dist['60'];
    return `<div class="mp-row"><b>${e.name}最近${m}個交易日（${cur.query_start}～${cur.query_end}，這段${P(cur.query_ret)}）最像：</b>${rows}。`
      + `這4段之後20個交易日中位${P(d20 && d20.median)}（上漲${d20 ? d20.up_pct : '—'}%）、60個交易日中位${P(d60 && d60.median)}，但只有4段、分散很大，只能當情境參考。</div>`;
  }
  function render(card) {
    if (!data || !data.symbols) { setHtml(card, '<h2>矩陣輪廓相似走勢（觀察・不進燈號）</h2><div class="mp-row">資料載入中…</div>'); return; }
    const tw = data.symbols.twii, ts = data.symbols.tsmc;
    const bt = tw.backtest && tw.backtest['20'], bt60 = tw.backtest && tw.backtest['60'];
    const btTxt = bt ? `<div class="mp-row"><b>本站回測（walk-forward，每20個交易日查一次、只用當時以前的歷史）：</b>`
      + `加權20日走勢版共${bt.all.n}次，相似段預測與實際後20個交易日相關${bt.all.corr}、方向猜對${bt.all.sign_acc}%`
      + `（同期隨便猜漲的基準上漲率${bt.all.base_up}%）；60日版相關${bt60.all.corr}、方向${bt60.all.sign_acc}%。`
      + `距離最接近的那三分之一也沒有更準，台積電四種長度（10個交易日、20個交易日、40個交易日、60個交易日）結論相同；`
      + `加上60日均線趨勢同向的組合方向略好，但預測跌的那組實際平均仍是漲的。<b>誠實結論：形狀像不代表後面走法像，相似度沒有穩定預測力，不可單靠它做多做空。</b></div>` : '';
    setHtml(card, `<h2>矩陣輪廓相似走勢（觀察・不進燈號）</h2>`
      + `<div class="mp-row"><b>這個觀察做什麼用：</b>把目前最近一段走勢的形狀，跟歷史上每一段同長度走勢比對（先把價格高低標準化，只比形狀不比價位，距離越小越像），找出最像的4段，看那4段之後怎麼走。原作者AlansPaPa比的是台積電歷史裡彼此最像的段落（距離0.866–1.232），明說不是預測目前走勢；本站改成拿目前走勢去找歷史。<b>看多久：</b>20個交易日版看約一個月、60個交易日版看約一季。</div>`
      + block(tw, 20) + block(tw, 60) + block(ts, 20) + block(ts, 60)
      + btTxt
      + `<div class="mp-row"><b>怎麼用／失效：</b>只當「現在像哪個年代」的情境地圖，例如加權60日版最像2007–2008年那種急跌段，提醒尾部風險；相似段後續分布中位轉正或最像段落換代，就是情境失效、重新判讀。口徑：${data.method}資料截至${data.updated}${data.updated && Date.now()-Date.parse(data.updated)>2*864e5?'（⚠加權版資料已逾2天未更新，來源延遲，讀數先打折）':''}，每日更新、不是即時價。</div>`);
  }
  function mount() {
    const route = document.body.dataset.route || location.hash.slice(1);
    const detail = document.getElementById('multik-detail');
    const detailOpen = detail && !detail.hidden && detail.innerHTML;
    let card = document.getElementById('mp-ind');
    if (route !== 'kline' || detailOpen) { card?.remove(); return; }
    const nav = document.getElementById('multik-nav'), settings = document.getElementById('k-settings');
    if (!nav && !settings) return;
    if (!data && !loading) { loading = true;
      fetch('data/matrix_profile.json?t=' + Math.floor(Date.now() / 600000), { cache: 'no-store' })
        .then(r => r.json()).catch(() => null)
        .then(d => { data = d; loading = false; mount(); });
    }
    if (window.__userScrolling && window.__userScrolling()) return;
    if (window.getSelection && String(window.getSelection())) return;
    if (!card) { card = document.createElement('section'); card.id = 'mp-ind'; card.className = 'sec mp-card';
      const anchor = document.getElementById('llm-ind') || document.getElementById('nmtf-ind') || document.getElementById('mblk-ind');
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
