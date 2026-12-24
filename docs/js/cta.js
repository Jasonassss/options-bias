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
    const flipUp = s5 <= 3 && s >= 6, rise3 = s - s5 >= 3;
    const upState = flipUp && c[i] > ma20 ? '已觸發・翻多確認（分數翻上6且站回20日線）'
      : flipUp ? '分數已翻上6、但還沒站回20日線，差最後一步確認'
      : rise3 ? '早期訊號已亮（5日升≥3）、還沒到翻多確認'
      : '未觸發';
    const judge = s5 - s >= 3
      ? '剛集體翻空：預期波動放大、容易再探新低，不接刀也不要追空（歷史20日反而偏反彈）。'
      : s <= 4 ? '短線防再探底，但追空賠率差；等分數止跌回升或站回20日線，才觀察尬空反彈。'
      : s >= 8 ? '機器多單擁擠，跌破20日線容易觸發連鎖賣壓，不追高。'
      : '還沒集體翻倉，跌破50/200日線才會觸發新一輪機器賣壓，站穩則反之。';
    return `<h2>CTA 量化分數（機器趨勢跟隨・觀察・不進燈號）</h2>
<p style="line-height:1.8"><b>這個指標做什麼用：</b>CTA 是趨勢跟隨量化基金，程式看到價格跌破均線就自動賣、越跌賣越多，站回又快速買回，所以會放大跌勢也會放大反彈。這張卡用 10 個條件估機器現在偏多還是偏空。<b>看多久：</b>20／50／100／200 日線＋1／3／6／12 個月動能，看的是 1–6 個月的趨勢，不是盤中訊號。</p>
<p style="line-height:1.8"><b style="font-size:24px">${s} / 10</b>（${data.d[i]} 台指期日K收 ${Math.round(c[i]).toLocaleString()}，5 日前 ${s5} 分）<b>${state}</b>。20 日線 ${Math.round(ma20).toLocaleString()}，現價在${c[i] > ma20 ? '上方' : '下方'}。</p>
<p style="line-height:1.8"><b>對後續行情的影響：</b>${judge}</p>
<div style="border-top:1px dashed #888;padding-top:8px;margin-top:8px">
<p style="line-height:1.8"><b>上漲中繼（CTA翻多）△觀察・不進燈號：${upState}</b></p>
<p style="line-height:1.8"><b>這個區塊做什麼用：</b>下跌中繼看的是「機器集體翻空、跌勢容易延續」；上漲中繼看反過來——機器賣得差不多、開始集體買回時，漲勢是不是容易延續。它是<b>順勢延續確認</b>，不是低點買訊：等它觸發，價格通常已經從低點漲了一段。</p>
<p style="line-height:1.8"><b>定義（兩個觸發）：</b>①早期訊號＝CTA分數5日內升≥3（機器快速由空轉多）；②翻多確認＝分數5日內由≤3升到≥6，而且價格站回20日線（現在20日線 ${Math.round(ma20).toLocaleString()}，即時重算、每天會變）。</p>
<p style="line-height:1.8"><b>目前讀數：</b>分數 ${s}／10、5日前 ${s5} 分（5日變化 ${s - s5 >= 0 ? '+' : ''}${s - s5}），收盤 ${Math.round(c[i]).toLocaleString()} 在20日線${c[i] > ma20 ? '上方' : '下方'}（距離 ${((c[i] / ma20 - 1) * 100).toFixed(1)}%）。${upState === '未觸發' ? '現在賣壓還在、機器還沒翻多，上漲中繼還沒成立；要等分數升到≥6並站回20日線才算確認，單日反彈不算。' : '觸發後看的是後續10–20日延續，不是當天追價理由。'}</p>
<p style="line-height:1.8"><b>看多久／回測（台股2005–2026，事件間隔20日去重）：</b>翻多確認（≤3→≥6）共25次，之後10日內再創20日新高60%（平常日子48%）、20日平均+1.62%勝率68%、60日+1.74%。早期訊號（5日升≥3）共84次，再創新高67%、20日平均+1.47%勝率64%。也就是觸發後一到四週偏向續漲，但幅度不大、不是大行情保證。</p>
<p style="line-height:1.8"><b>怎麼用：</b>觸發＝「趨勢轉多得到機器買盤確認」，適合把看法由防跌改成順勢抱多、回檔找支撐，而不是觸發當天追高——觸發時已漲一段，追高遇到回檔的風險寫在前面：歷史上觸發後20日內平均最大回檔約-2.5%。未觸發時不要預判翻多，低分數只代表賣壓接近飽和、不代表馬上反轉（分數≤2後20日平均其實接近0）。</p>
<p class="muted" style="line-height:1.8">美股對照（只作說明、不混台股燈號）：SPY翻多後20日+0.75%、QQQ +1.59%且82%再創新高；但SOXX（半導體）2020年後翻多失效、20日-1.12%，所以半導體不能只靠這個訊號判買，要另外確認。每日驗證：GitHub 排程跑 daily_settle 用台指期日K全期重算分數與觸發，寫入 verify_log.json 的 cta_upcont（台指期翻多確認 6 次、5 日升≥3 共 25 次；上面的加權數字和它口徑不同）；⑦準確度 2026-12-24 改列待驗證，組合測試 CTA 單獨沒過關。</p>
</div>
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
