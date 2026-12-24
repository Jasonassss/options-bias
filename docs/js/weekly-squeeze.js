// 週線收斂突破觀察（觀察層・不進燈號，2026-12-25 加入）
// 來源：吳志成 @acer.wu 主張台股週線三角收斂接近尾部、偏空。
// 原圖三角手繪（下邊錨點低於實際低點）、背離指標未標、未給價位
// 失效目標；本站量化代理：週BBW20分位<=20（此前156週）為收斂，
// 週收盤突破此前10週高/低為事件，結算後4/8/13週。
// backtests/weekly_squeeze.py 每日結算，寫 data/weekly_squeeze.json。
(() => {
  let data = null, loading = false;
  const F = v => v == null || !isFinite(v) ? '—' : Math.round(v).toLocaleString('zh-TW');
  const P = v => v == null || !isFinite(v) ? '—' : (v > 0 ? '+' : '') + v.toFixed(2) + '%';
  const style = document.createElement('style');
  style.textContent = `.wsq-card{line-height:1.8;max-width:100%;overflow-x:clip;overflow-anchor:none;font-variant-numeric:tabular-nums}
.wsq-card .wsq-row{margin:8px 0;overflow-wrap:anywhere}`;
  document.head.appendChild(style);
  const setHtml = (el, h) => { if (el && el.innerHTML !== h) el.innerHTML = h; };
  function render(card) {
    if (!data || !data.reading) { setHtml(card, '<h2>週線收斂突破（觀察・不進燈號）</h2><div class="wsq-row">資料載入中…</div>'); return; }
    const r = data.reading, st = data.stats || {};
    const srow = (k, name) => { const s = st[k]; return s ? `${name}前向 ${s.n} 次（13週結算 ${s.w13.n} 次延續 ${s.w13.win ?? '—'}% 均向 ${P(s.w13.avg)}）` : ''; };
    const state = r.squeeze
      ? `<b>目前在收斂中</b>（帶寬分位 ${r.bbw_pct} ≤ 20）：波動被壓縮，等週收盤突破上/下緣表態，突破方向才算數，收斂本身不判方向。`
      : `<b>目前不是收斂，是波動擴張</b>（帶寬分位 ${r.bbw_pct}，遠高於收斂門檻 20；ATR 分位 ${r.atr_pct}、近10週區間分位 ${r.range_pct} 同樣在高檔）：這與作者手繪三角「收斂接近尾部」的結論不同——大跌之後波動還在放大，沒有被壓縮。此觀察短期不會觸發，先累積讀數，等帶寬分位真的降到 20 以下再看突破。`;
    setHtml(card, `<h2>週線收斂突破（觀察・不進燈號）</h2>`
      + `<div class="wsq-row"><b>這個觀察做什麼用：</b>看加權週線波動有沒有被壓縮到極窄（收斂），壓縮後週收盤往哪邊突破，之後 1～3 個月是否延續。<b>看多久：</b>週線級距，看約 4～13 週，不是短線訊號。收斂定義（本站量化，作者手繪三角不照抄）：週布林帶寬（近20週價格分散程度）落在此前 3 年最低 20% 區間。</div>`
      + `<div class="wsq-row"><b>目前讀數（${r.date} 加權收 ${F(r.close)}）：</b>週帶寬 ${r.bbw}%、分位 ${r.bbw_pct}；週 ATR 分位 ${r.atr_pct}；近10週區間寬度分位 ${r.range_pct}。${state}</div>`
      + `<div class="wsq-row"><b>突破價位：</b>上方 ${F(r.upper)}（前10週高，距現價 ${P(r.upper_dist_pct)}），週收盤站上才算向上突破；下方 ${F(r.lower)}（前10週低，距現價 ${P(r.lower_dist_pct)}），週收盤跌破才算向下突破。失效條件：突破後週收盤又回到區間內，該次突破作廢看待；而且必須先進入收斂（分位≤20）才登錄事件，沒收斂時的破高破低不算這個觀察的訊號。</div>`
      + `<div class="wsq-row"><b>歷史回測（加權週線 2007–2026，毛報酬未扣成本）：</b>收斂後向上突破 17 次，後4/8/13週延續 71%/65%/65%、均向 +0.70%/+1.03%/+1.61%，<b>不比非收斂向上突破強</b>（40 次延續 70%/60%/60%、均向 +1.07%/+2.01%/+2.63%）；收斂後向下突破 9 次，延續 44%/56%/44%、均向 +0.68%/+1.87%/+3.02%，均值靠少數大跌拉高、延續率不到六成，非收斂向下突破則多半反彈。誠實講：收斂本身沒有預測力加成，向下突破樣本太小，<b>不可單靠它做空</b>，價值是標記波動狀態與累積前向證據。${srow('up', '向上')}；${srow('down', '向下')}。</div>`
      + `<div class="wsq-row"><b>口徑與限制：</b>${data.method || ''}。作者原主張未給價位/失效/目標、背離指標未標，本站不替他認定；2008 中繼平台續跌是單一案例，不當統計。資料截至 ${data.updated || '—'}（盤中與休市不更新、不是即時價）。</div>`);
  }
  function mount() {
    const route = document.body.dataset.route || location.hash.slice(1);
    const detail = document.getElementById('multik-detail');
    const detailOpen = detail && !detail.hidden && detail.innerHTML;
    let card = document.getElementById('wsqueeze-ind');
    if (route !== 'kline' || detailOpen) { card?.remove(); return; }
    const nav = document.getElementById('multik-nav'), settings = document.getElementById('k-settings');
    if (!nav && !settings) return;
    if (!data && !loading) { loading = true;
      fetch('data/weekly_squeeze.json?t=' + Math.floor(Date.now() / 600000), { cache: 'no-store' })
        .then(r => r.json()).catch(() => null)
        .then(d => { data = d; loading = false; mount(); });
    }
    if (window.__userScrolling && window.__userScrolling()) return;
    if (window.getSelection && String(window.getSelection())) return;
    if (!card) { card = document.createElement('section'); card.id = 'wsqueeze-ind'; card.className = 'sec wsq-card';
      const anchor = document.getElementById('poc-ind') || document.getElementById('linhou-ind');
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
