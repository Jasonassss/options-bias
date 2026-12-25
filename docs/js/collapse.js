// 大區塊摺疊：每個 .sec / .hero / .lvbox（關鍵價位） 標題右邊加「隱藏／打開」按鈕，狀態存 localStorage。
// 只改顯示，不改任何判斷邏輯。頁面重繪（innerHTML 換掉）後由 MutationObserver 重新套用。
(() => {
  const KEY = 'txo.collapse.v1';
  let state = {};
  try { state = JSON.parse(localStorage.getItem(KEY) || '{}') || {} } catch (e) { state = {} }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)) } catch (e) { } };

  const style = document.createElement('style');
  style.textContent = `
.sec>h2,.hero>h1,.lvbox>h2{display:flex;align-items:flex-start;gap:10px;justify-content:flex-start;flex-wrap:wrap;min-width:0;overflow-wrap:anywhere} /* 標題長時換行，隱藏按鈕不壓字（2026-12-25檢測B9）；space-between會把標題文字節點撐開字距（④標題） */
.sec>h2 .collapse-btn,.hero>h1 .collapse-btn,.lvbox>h2 .collapse-btn{margin-left:auto}
.collapse-btn{flex:none;min-height:40px;min-width:76px;padding:6px 12px;border-radius:999px;border:1px solid #8a6d1f;background:#3a3216;color:var(--yel);font-size:14px;font-weight:700;line-height:1.2}
.collapse-btn:active{filter:brightness(1.3)}
.sec.is-collapsed>:not(h2):not(.collapse-head),.hero.is-collapsed>:not(h1):not(.collapse-head),.lvbox.is-collapsed>:not(h2):not(.collapse-head){display:none!important}
.sec:not(.is-collapsed)>.collapse-head>span,.hero:not(.is-collapsed)>.collapse-head>span,.lvbox:not(.is-collapsed)>.collapse-head>span{visibility:hidden}
.collapse-head{display:flex;align-items:center;gap:10px;justify-content:space-between;font-size:19px;font-weight:700}
.sec.is-collapsed>h2,.hero.is-collapsed>h1,.lvbox.is-collapsed>h2{margin-bottom:0!important}
.kchart-main{padding:8px 8px 4px}
.kchart-main>h2{font-size:16px;margin:0 2px 4px}
@media(max-width:640px){
  #pg{padding-left:8px;padding-right:8px}
  .sec{padding:10px}
  .collapse-btn{min-width:68px;min-height:42px}
  .kchart-main{padding:6px 4px 2px}
}`;
  document.head.appendChild(style);

  const apply = (el, btn, collapsed) => {
    if (el.classList.contains('is-collapsed') !== collapsed) el.classList.toggle('is-collapsed', collapsed);
    const txt = collapsed ? '打開 ›' : '隱藏 ⌄'; // ▾/▸ 在部分字型缺字變方框，改用常見字元
    if (btn.textContent !== txt) btn.textContent = txt;   // 值沒變不寫，避免 MutationObserver 自我觸發無限重跑
    const ex = String(!collapsed);
    if (btn.getAttribute('aria-expanded') !== ex) btn.setAttribute('aria-expanded', ex);
    const lab = (collapsed ? '打開' : '隱藏') + '這個區塊';
    if (btn.getAttribute('aria-label') !== lab) btn.setAttribute('aria-label', lab);
  };

  function keyFor(el, seen) {
    const route = (typeof S !== 'undefined' && S.route) || document.body.dataset.route || location.hash || 'page';
    const head = el.querySelector(':scope>h2,:scope>h1');
    const title = (head ? head.textContent : '').replace(/隱藏\s*▾|打開\s*▸/g, '')
      .replace(/[0-9０-９][0-9０-９,，.．%％+＋\-−/／:：]*/g, '#').replace(/\s+/g, ' ').trim().slice(0, 80); // 標題含即時數字時 key 不跟著變
    const base = route + '|' + (el.id || title || el.className);
    const n = seen.get(base) || 0;
    seen.set(base, n + 1);
    return n ? base + '#' + n : base;
  }

  function enhance() {
    const seen = new Map();
    document.querySelectorAll('.sec,.hero,.lvbox').forEach(el => {
      if (el.closest('#card')) return;              // 說明彈窗裡的不加
      let head = el.querySelector(':scope>h2,:scope>h1');
      if (!head) {
        // 少數區塊標題不在第一層（如 VIX 卡的 .vt>h2）：補一條自己的標題列，摺疊後才打得開
        head = el.querySelector(':scope>.collapse-head');
        if (!head) {
          const inner = el.querySelector('h2,h1');
          head = document.createElement('div');
          head.className = 'collapse-head';
          head.innerHTML = '<span></span>';
          head.firstChild.textContent = inner ? inner.textContent.trim() : '區塊';
          el.prepend(head);
        }
      }
      const key = el.dataset.collapseKey || keyFor(el, seen);
      el.dataset.collapseKey = key;
      let btn = head.querySelector(':scope>.collapse-btn');
      if (!btn) {
        btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'collapse-btn';
        btn.addEventListener('click', e => {
          e.stopPropagation();
          const collapsed = !el.classList.contains('is-collapsed');
          apply(el, btn, collapsed);
          state[key] = collapsed;
          save();
          // 圖表類區塊在隱藏時量到的寬度是 0，打開後通知重畫
          if (!collapsed) setTimeout(() => window.dispatchEvent(new Event('resize')), 60);
        });
        head.appendChild(btn);
      }
      apply(el, btn, !!state[key]);
    });
  }

  let queued = false;
  const obs = new MutationObserver(muts => {
    if (queued) return;
    const relevant = muts.some(m => [...m.addedNodes].some(n => n.nodeType === 1 &&
      (n.matches?.('.sec,.hero,.lvbox') || n.querySelector?.('.sec,.hero,.lvbox'))));
    if (!relevant) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; enhance() });
  });
  obs.observe(document.body, { childList: true, subtree: true });
  enhance();
})();
