// CTA 量化分數（台股・觀察層・不進燈號，2026-12-24 加入）
// Abby 提到 CTA 量化放大跌勢：趨勢跟隨基金跌破均線自動賣、站回自動買。
// 代理分數 0-10（backtests/cta_proxy.py）：價在20/50/100/200日線上各1分、
// 20>50、50>200各1分、1/3/6/12月動能為正各1分。用本站日K即時重算。
// 回測2005-2026：5日掉>=3後10日再創20日新低74%（平常27%）波動放大，
// 但20日平均+1.20%偏反彈，追空會被尬。只當不接刀濾網，不當方向訊號，
// 與下跌中繼成分重疊不重複計票、不進燈號。
(() => {
  let data = null, loading = false;
  const ma = (c, n, i) => c.slice(i - n + 1, i + 1).reduce((a, b) => a + b, 0) / n;
  function scoreAt(c, i) {
    return [c[i] > ma(c, 20, i), c[i] > ma(c, 50, i), c[i] > ma(c, 100, i),
      c[i] > ma(c, 200, i), ma(c, 20, i) > ma(c, 50, i), ma(c, 50, i) > ma(c, 200, i),
      c[i] > c[i - 21], c[i] > c[i - 63], c[i] > c[i - 126], c[i] > c[i - 252]]
      .filter(Boolean).length;
  }
  function html() {
    if (!data) return '<h2>CTA 量化分數（機器趨勢跟隨・觀察・不進燈號）</h2><p>資料載入中…</p>';
    const c = data.c, i = c.length - 1, s = scoreAt(c, i), s5 = scoreAt(c, i - 5);
    const ma20 = ma(c, 20, i);
    const state = s <= 2 ? '賣壓接近飽和' : s <= 4 ? '機器偏空、賣壓已釋放大半'
      : s <= 6 ? '中性拉扯、接近翻倉區' : s <= 7 ? '機器偏多' : '機器強多、擁擠';
    const judge = s5 - s >= 3
      ? '剛集體翻空：預期波動放大、容易再探新低，不接刀也不要追空（歷史20日反而偏反彈）。'
      : s <= 4 ? '短線防再探底，但追空賠率差；等分數止跌回升或站回20日線，才觀察尬空反彈。'
      : s >= 8 ? '機器多單擁擠，跌破20日線容易觸發連鎖賣壓，不追高。'
      : '還沒集體翻倉，跌破50/200日線才會觸發新一輪機器賣壓，站穩則反之。';
    return `<h2>CTA 量化分數（機器趨勢跟隨・觀察・不進燈號）</h2>
<p style="line-height:1.8"><b>這個指標做什麼用：</b>CTA 是趨勢跟隨量化基金，程式看到價格跌破均線就自動賣、越跌賣越多，站回又快速買回，所以會放大跌勢也會放大反彈。這張卡用 10 個條件估機器現在偏多還是偏空。<b>看多久：</b>20／50／100／200 日線＋1／3／6／12 個月動能，看的是 1–6 個月的趨勢，不是盤中訊號。</p>
<p style="line-height:1.8"><b style="font-size:24px">${s} / 10</b>（${data.d[i]} 台指期日K收 ${Math.round(c[i]).toLocaleString()}，5 日前 ${s5} 分）<b>${state}</b>。20 日線 ${Math.round(ma20).toLocaleString()}，現價在${c[i] > ma20 ? '上方' : '下方'}。</p>
<p style="line-height:1.8"><b>對後續行情的影響：</b>${judge}</p>
<p class="muted" style="line-height:1.8">算法：價在 20／50／100／200 日線上各 1 分、20 日線&gt;50 日線 1 分、50 日線&gt;200 日線 1 分、近 1／3／6／12 個月上漲各 1 分。回測 2005–2026：分數 5 日內掉 ≥3（集體翻空）後 10 日再創 20 日新低 74%（平常 27%），但 20 日平均 +1.20% 偏反彈，所以只能當「不接刀」濾網、不能追空。它和⑦下跌中繼成分重疊（都看均線轉弱），不重複計票、不進法人燈號。腳本 backtests/cta_proxy.py。</p>`;
  }
  function mount() {
    const route = document.body.dataset.route || location.hash.slice(1);
    if (!data && !loading) {
      loading = true;
      fetch('data/kline_d.json?t=' + Math.floor(Date.now() / 600000), { cache: 'no-store' })
        .then(r => r.ok ? r.json() : null).catch(() => null)
        .then(m => { data = m; loading = false; mount(); });
    }
    if (window.__userScrolling && window.__userScrolling()) return;
    if (window.getSelection && String(window.getSelection())) return;
    // ①每日決策第一屏：hero 正下方
    let card = document.getElementById('cta-ind');
    if (route === 'decision') {
      const hero = document.querySelector('.hero');
      if (hero && !card) {
        card = document.createElement('section');
        card.id = 'cta-ind'; card.className = 'sec';
        hero.after(card);
      }
      if (card && card.innerHTML !== html()) card.innerHTML = html();
    } else if (card) card.remove();
    // ⑦準確度：下跌中繼卡頂部同步同一分數
    const tc = document.getElementById('trendcontSec');
    if (tc && data && !document.getElementById('cta-in-trendcont')) {
      const d = document.createElement('div');
      d.id = 'cta-in-trendcont';
      d.innerHTML = html();
      tc.prepend(d);
    }
  }
  let queued = false;
  new MutationObserver(() => {
    if (queued) return; queued = true;
    requestAnimationFrame(() => { queued = false; mount(); });
  }).observe(document.body, { childList: true, subtree: true });
  addEventListener('hashchange', () => setTimeout(mount, 50));
  mount();
  setInterval(mount, 4000);
})();
