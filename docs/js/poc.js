// 量價累計成本區 POC 觀察（觀察層・不進燈號，2026-12-24 加入）
// 來源：Rex 量化研究室 @rexquantlab 主張一再破底會往下方量價累計
// 成本區靠近再爆大量（鴻勁 7769 案例指 1500）。原圖回溯參數單位不明、
// 算法不透明；本站自定義代理：近120日日K、0.5%價格箱、量按高低
// 區間分配，POC=最大堆積箱，上下成本區=最近量峰。舊成交持股人可能
// 已換手，成本區不是保證支撐/壓力。backtests/poc_cost.py 每日結算。
// v2（2026-12-24）：資料截至日明標＋三標的日期不一致警示（盤中/休市非即時）。
(() => {
  let data = null, loading = false;
  const F = v => v == null || !isFinite(v) ? '—' : Math.round(v).toLocaleString('zh-TW');
  const P = v => v == null || !isFinite(v) ? '—' : (v > 0 ? '+' : '') + v.toFixed(2) + '%';
  const style = document.createElement('style');
  style.textContent = `.poc-card{line-height:1.8;max-width:100%;overflow-x:clip;overflow-anchor:none;font-variant-numeric:tabular-nums}
.poc-card .poc-row{margin:8px 0;overflow-wrap:anywhere}`;
  document.head.appendChild(style);
  const setHtml = (el, h) => { if (el && el.innerHTML !== h) el.innerHTML = h; };
  function zone(z) {
    return z ? `${F(z.price)}（佔近120日量 ${z.share}%，距現價 ${P(z.dist_pct)}）` : '無明顯量峰';
  }
  function render(card) {
    if (!data) { setHtml(card, '<h2>量價累計成本區 POC（觀察・不進燈號）</h2><div class="poc-row">資料載入中…</div>'); return; }
    const dates = [...new Set(Object.values(data.readings || {}).map(r => r.date))];
    const stale = dates.length > 1
      ? `<div class="poc-row"><b>⚠ 三標的資料日期不一致（${dates.sort().join('、')}）：</b>落後標的的成本區與距離是舊收盤算的，等盤後更新（約 15:17 起）再看，不要當目前價位。</div>` : '';
    const rows = Object.values(data.readings || {}).map(r =>
      `<div class="poc-row"><b>${r.label}</b>（${r.date} 收 ${F(r.close)}）：最大成本區 POC ${zone(r.poc)}；上方最近成本區 ${zone(r.above)}；下方最近成本區 ${zone(r.below)}。</div>`).join('');
    const st = data.stats || {};
    const srow = (k, name) => { const s = st[k]; return s ? `${name}前向 ${s.n} 次（5日結算 ${s.d5.n} 次勝 ${s.d5.win ?? '—'}% 均 ${P(s.d5.avg)}）` : ''; };
    setHtml(card, `<h2>量價累計成本區 POC（觀察・不進燈號）</h2>`
      + `<div class="poc-row"><b>這個觀察做什麼用：</b>把近 120 日成交量按價位堆起來，哪個價位成交最多就是多數人的成本區（POC）。價格跌近下方成本區又爆量，代表套牢與承接在那裡換手；漲近上方成本區則看突破或被擋。<b>看多久：</b>每日盤後更新，看數日到數週，不是盤中訊號。與未平倉牆不同：牆是選擇權部位堆積，這裡是實際成交堆積。</div>`
      + stale + rows
      + `<div class="poc-row"><b>歷史結算：</b>${srow('below_touch', '跌近下方成本區爆量')}；${srow('above_reject', '漲近上方成本區被擋')}；${srow('above_break', '漲破上方成本區')}。回測（台指期 2019–2026、台積電/中華電 2022–2026，W120/距2%/量比1.5）：台指期跌近下方成本區 7 次後5日勝86%均+2.29%（基準勝59%均+0.42%）但樣本小；上方被擋 10 次後5日均+2.00%反而偏漲、突破 3 次均+1.78%；台積電/中華電結論不一致。成本區比較像換手區、不是保證支撐壓力，不可單靠它接刀或做空。</div>`
      + `<div class="poc-row"><b>口徑與限制：</b>本站自定義（原作者算法未公開）：0.5% 價格箱、每日量按高低區間均勻分配（實際成交分佈未知）；舊成交持股人可能已換手。盤後自動更新讀數、偵測事件、結算後 5/20 日（${data.method || ''}）。<b>資料截至 ${data.updated || '—'} 收盤</b>（各標的日期見列首；盤中與休市期間不更新、不是即時價）。</div>`);
  }
  function mount() {
    const route = document.body.dataset.route || location.hash.slice(1);
    const detail = document.getElementById('multik-detail');
    const detailOpen = detail && !detail.hidden && detail.innerHTML;
    let card = document.getElementById('poc-ind');
    if (route !== 'kline' || detailOpen) { card?.remove(); return; }
    const nav = document.getElementById('multik-nav'), settings = document.getElementById('k-settings');
    if (!nav && !settings) return;
    if (!data && !loading) { loading = true;
      fetch('data/poc.json?t=' + Math.floor(Date.now() / 600000), { cache: 'no-store' })
        .then(r => r.json()).catch(() => null)
        .then(d => { data = d; loading = false; mount(); });
    }
    if (window.__userScrolling && window.__userScrolling()) return;
    if (window.getSelection && String(window.getSelection())) return;
    if (!card) { card = document.createElement('section'); card.id = 'poc-ind'; card.className = 'sec poc-card';
      const anchor = document.getElementById('linhou-ind') || document.getElementById('rollover-ind');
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
