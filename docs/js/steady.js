/* ②K線頁停著不動時畫面不准自己移動（2026-12-23）。只管版面，不碰任何數字與燈號。
   1. Steady.paint：報價更新只改有變的文字／屬性，不整頁 innerHTML 重建；結構真的變了才重建，
      而且維加斯、撐壓、背離、指數清單等外掛卡片原封不動放回原位（舊版會消失幾秒再補回，高度差上千 px）。
   2. 位置固定：畫面頂端那個區塊的位置記住，上方任何內容變高變矮都在同一格畫面內補回捲動量
      （iPhone Safari 沒有內建捲動錨定，一定要自己做）。使用者滑動、點按時不介入。
   3. 高度只增不減：文字多一行少一行不讓下面的區塊上下抖；使用者點按或寬度改變時重算。 */
(() => {
  const isK = () => typeof S !== 'undefined' && S.route === 'kline';
  const view = () => document.getElementById('view'), page = () => document.getElementById('pg');

  // ---------- 1. 只改有變的地方 ----------
  const ACT = 'button,input,select,textarea,form,details,[data-x]';
  const parse = html => { const t = document.createElement('template'); t.innerHTML = html; return t.content; };
  const same = (a, b) => a.nodeType === b.nodeType && a.nodeName === b.nodeName;
  let old = null, live = new WeakMap(), owner = null; // old=上次範本；live=範本節點→畫面節點
  const link = (t, l) => { live.set(t, l); for (let i = 0; i < t.childNodes.length; i++) link(t.childNodes[i], l.childNodes[i]); };
  const make = t => { const l = document.importNode(t, true); link(t, l); return l; };
  const NEED = {}; // 需要整頁重建的訊號
  function patch(a, b) {
    const l = live.get(a); if (!l) throw NEED;
    live.set(b, l);
    if (a.nodeType !== 1 && a.nodeType !== 11) { if (a.nodeValue !== b.nodeValue) l.nodeValue = b.nodeValue; return; }
    if (a.nodeType === 1) {
      for (const { name } of [...a.attributes]) if (!b.hasAttribute(name) && name !== 'class') { l.removeAttribute(name);
        if (name === 'checked' && 'checked' in l) l.checked = false; if (name === 'selected' && 'selected' in l) l.selected = false; }
      for (const { name, value } of [...b.attributes]) { if (a.getAttribute(name) === value || name === 'class') continue;
        l.setAttribute(name, value); if (name === 'value' && 'value' in l && document.activeElement !== l) l.value = value;
        // 使用者點過的 checkbox 屬性改了 property 不會跟著變，要直接同步（模板沒變時不碰，保留使用者勾選）
        if (name === 'checked' && 'checked' in l) l.checked = true; if (name === 'selected' && 'selected' in l) l.selected = true; }
      if (a.className !== b.className) { // 收合等外加 class 要留著
        const x = (a.getAttribute('class') || '').split(/\s+/).filter(Boolean), y = (b.getAttribute('class') || '').split(/\s+/).filter(Boolean);
        l.classList.remove(...x.filter(c => !y.includes(c))); l.classList.add(...y.filter(c => !x.includes(c))); }
    }
    const x = [...a.childNodes], y = [...b.childNodes];
    if (x.length === y.length && x.every((n, i) => same(n, y[i]))) { x.forEach((n, i) => patch(n, y[i])); return; }
    if (a.nodeType === 11) throw NEED;
    if ([...x, ...y].some(n => n.nodeType === 1 && (n.matches(ACT) || n.querySelector(ACT)))) throw NEED; // 有按鈕要重新綁事件
    const first = x.map(n => live.get(n)).find(n => n?.parentNode === l), mark = document.createComment('');
    first ? l.insertBefore(mark, first) : l.appendChild(mark);
    x.forEach(n => live.get(n)?.remove()); y.forEach(n => l.insertBefore(make(n), mark)); mark.remove();
  }
  const name = n => n.id || (n.querySelector?.('h1,h2')?.textContent || '').replace(/[\d,.%+\-（）() ]/g, '').slice(0, 24) || n.className || '';
  // 回傳 true＝整頁重建過（呼叫端要重新綁按鈕），false＝原地更新完成
  function paint(el, html) {
    const next = parse(html);
    for (const n of [...next.childNodes]) if (n.nodeType !== 1) n.remove();
    const mine = old && owner === el && [...old.childNodes].every(n => live.get(n)?.parentNode === el);
    if (mine) { try { patch(old, next); old = next; settle(); return false; } catch (e) { if (e !== NEED) console.warn('[steady]', e); } }
    const olds = old && owner === el ? new Map([...old.childNodes].map(n => [live.get(n), n])) : new Map();
    // 重建前的順序（含外掛卡片）。模板節點被外部移除時 mine=false，其餘外掛卡仍要留著，
    // 只認已知外掛 id，避免把「載入中」之類的暫時內容也留下來
    const EXT = /^(vegaspa|sweetzone|multik-nav|multik-detail|buare-ind|combo-bar|divergence-ind|oicard)/;
    const seq = mine ? [...el.childNodes].filter(n => n.nodeType === 1)
      : owner === el ? [...el.childNodes].filter(n => n.nodeType === 1 && (olds.has(n) || EXT.test(n.id || ''))) : [];
    live = new WeakMap();
    const frag = document.createDocumentFragment(); live.set(next, el);
    const fresh = [...next.childNodes].map(t => [t, make(t)]), used = new Set(), keyOf = new Map();
    for (const [t, l] of fresh) { const k = name(t); if (!keyOf.has(k)) keyOf.set(k, []); keyOf.get(k).push(l); } // 同名卡片排隊配對，不掉卡、不移位
    for (const n of seq) {
      if (!olds.has(n)) { frag.appendChild(n); continue; }
      const l = (keyOf.get(name(olds.get(n))) || []).find(x => !used.has(x));
      if (l && !used.has(l)) { used.add(l);
        // 收合狀態與導引先帶過去，不等下一輪補，避免先展開再縮回
        if (n.dataset.collapseKey) l.dataset.collapseKey = n.dataset.collapseKey;
        l.classList.toggle('is-collapsed', n.classList.contains('is-collapsed')); l.classList.toggle('combo-hidden', n.classList.contains('combo-hidden'));
        const g = n.querySelector(':scope>.ind-guide'), h = l.querySelector(':scope>h2,:scope>h1'); if (g && h) h.after(g);
        frag.appendChild(l); }
    }
    let prev = null; // 新出現的區塊照範本順序插在前一個後面
    for (const [, l] of fresh) { if (!used.has(l)) prev ? prev.after(l) : seq.length ? frag.prepend(l) : frag.appendChild(l); prev = l; }
    el.replaceChildren(frag); old = next; owner = el; settle();
    return true;
  }

  // ---------- 2. 位置固定 ----------
  let anchor = [], actAt = 0, selfAt = 0, seenW = innerWidth;
  const busy = () => (window.__userScrolling && window.__userScrolling()) || Date.now() - actAt < 1200;
  const chainAt = () => { // 畫面頂端附近的元素，由內到外，內層不見了就用外層
    const v = view(), pg = page(); if (!v || !pg) return [];
    const r = v.getBoundingClientRect(); let hit = null;
    let box = pg; // 逐層找第一個跨過／低於頂端的子元素
    for (let d = 0; d < 6; d++) {
      const c = [...box.children].find(n => { const q = n.getBoundingClientRect(); return q.height > 0 && q.bottom > r.top + 4 && !/sticky|fixed/.test(getComputedStyle(n).position); });
      if (!c || (c.getBoundingClientRect().top >= r.top && hit && d > 0)) { if (c) hit = c; break; }
      hit = box = c;
    }
    const out = []; for (let n = hit; n && n !== pg; n = n.parentElement) out.push([n, n.getBoundingClientRect().top]); // 對螢幕而不是對捲動區：頂欄多一行也不推動內容
    return out;
  };
  const capture = () => { anchor = isK() ? chainAt() : []; };
  // 2b. 按開關時：被按的那顆按鈕留在手指原位（2026-12-23）。開關會重畫圖、圖例多一行少一行、
  //     整排按鈕重建，舊版只固定畫面頂端那塊，按鈕本身會被推走幾十到幾百 px。
  //     按下後 1.5 秒內（內容還在變就延長，最多 3 秒）每次版面變動都用同一顆按鈕（重建後重新找）把捲動量補回；
  //     使用者再碰螢幕、或按鈕自己要捲動（跳到某段、返回清單）就立刻放手。
  let pin = null;
  const PINQ = 'button,input,select,label,summary,[role=button],[data-x]';
  const pinKey = el => { const sel = [...el.attributes].filter(a => /^data-|^id$|^name$|^value$/.test(a.name))
    .map(a => `[${a.name}="${CSS.escape(a.value)}"]`).join('');
    return { tag: el.tagName.toLowerCase(), sel, text: sel ? '' : el.textContent.trim().slice(0, 40) }; };
  const pinFind = () => { const p = pin, pg = page(); if (!pg) return null;
    if (p.el.isConnected && p.el.getClientRects().length) return p.el;
    const all = [...pg.querySelectorAll(p.k.tag + p.k.sel)].filter(n => n.getClientRects().length && (p.k.sel || n.textContent.trim().slice(0, 40) === p.k.text));
    if (!all.length) return null;
    const near = all.sort((a, b) => Math.abs(a.getBoundingClientRect().top - p.top) - Math.abs(b.getBoundingClientRect().top - p.top))[0];
    p.el = near; return near; };
  const unpin = () => { if (!pin) return; pin = null; capture(); };
  function pinFix() {
    const v = view(), now = Date.now();
    if (!pin || !v || !isK()) return false;
    if (now > pin.until || Math.abs(v.scrollTop - pin.st) > 1) { unpin(); return false; } // 時間到，或別的程式／使用者捲動了
    const el = pinFind(); if (!el) return true;
    const d = el.getBoundingClientRect().top - pin.top;
    if (Math.abs(d) >= 1) { selfAt = now; v.scrollTop += d; pin.st = v.scrollTop; pin.until = Math.min(pin.end, Math.max(pin.until, now + 600)); }
    return true;
  }
  const pinLoop = () => { if (pin) { pinFix(); requestAnimationFrame(pinLoop); } };
  function pinStart(e) {
    const v = view(), pg = page(), el = e?.target?.closest?.(PINQ);
    if (!isK() || !v || !pg || !el || !pg.contains(el) || (pin && Date.now() - pin.at < 80)) return;
    const now = Date.now(), wasPinned = pin;
    pin = { el, k: pinKey(el), top: el.getBoundingClientRect().top, st: v.scrollTop, at: now, until: now + 1500, end: now + 3000 };
    if (!wasPinned) requestAnimationFrame(pinLoop);
  }
  ['touchstart', 'wheel', 'keydown'].forEach(t => addEventListener(t, () => { pin = null; }, { passive: true, capture: true })); // 再碰螢幕就放手

  function settle(force) {
    if (pinFix()) return;
    if (!isK() || !anchor.length) return;
    if (force !== true && busy()) { queueMicrotask(capture); return; }
    const v = view();
    if (v.scrollTop < 2) return; // 本來就在最頂端：留在最頂端
    const hit = anchor.find(([n]) => n.isConnected && n.getClientRects().length); if (!hit) return;
    const d = hit[0].getBoundingClientRect().top - hit[1];
    if (Math.abs(d) >= 1) { selfAt = Date.now(); v.scrollTop += d; }
  }

  // ---------- 3. 高度只增不減 ----------
  const held = new Map();
  const INNER = 'p,li,.ind-guide,.lv,.kpi,.vp-row,.dv-cell,.lvgrid,.kpis';
  const targets = () => { const out = [...document.querySelectorAll('.bar .updwrap,.bar .u,#badge,#multik-nav>button,#multik-session')];
    for (const c of page()?.children || []) { const r = c.getBoundingClientRect(); if (!r.height) continue; out.push(c);
      if (c.id !== 'multik-detail' && r.bottom > -innerHeight * 3 && r.top < innerHeight * 3) for (const n of c.querySelectorAll(INNER)) { // 畫面附近的段落逐段固定（範圍放寬，上方段落變高變矮才不會推到畫面裡的內容）
        const q = n.getBoundingClientRect(); if (q.height && q.bottom > -innerHeight * 3 && q.top < innerHeight * 3) out.push(n); } }
    return out; };
  const release = box => { held.forEach((h, n) => { if (!box || n === box || box.contains(n)) { n.style.minHeight = ''; held.delete(n); } }); };
  function hold() {
    if (!isK()) { if (held.size) release(); return; }
    if (Date.now() - actAt < 1200) return;
    const grow = []; // 先全部量完再一起寫，不反覆重排
    for (const n of targets()) {
      if (n.id === 'multik-detail' || n.classList.contains('is-collapsed') || n.hidden) { if (held.delete(n)) n.style.minHeight = ''; continue; }
      const h = n.getBoundingClientRect().height; if (h > (held.get(n) || 0) + .5) grow.push([n, h]);
    }
    for (const [n, h] of grow) { held.set(n, h); n.style.minHeight = h + 'px'; }
    for (const n of held.keys()) if (!n.isConnected) held.delete(n);
    shrink();
  }
  // 內容真的穩定變矮（不是來回抖）就把固定高度降下來，不留大片空白。
  // 每秒輪流探測幾個：同一格畫面內拿掉 minHeight 量自然高再放回，不會閃；穩定20秒才降，降完補捲動位置。
  const cand = new WeakMap(); let cursor = 0;
  function shrink() {
    const list = [...held.keys()].filter(n => n.isConnected && held.get(n) > 120);
    if (!list.length) return;
    let changed = false;
    for (let i = 0; i < Math.min(6, list.length); i++) {
      const n = list[cursor++ % list.length], h = held.get(n);
      if (Math.abs(n.getBoundingClientRect().height - h) > 1) { cand.delete(n); continue; } // 沒被 minHeight 撐住，不用探
      n.style.minHeight = ''; const nat = n.getBoundingClientRect().height; n.style.minHeight = h + 'px';
      if (h - nat < 24) { cand.delete(n); continue; }
      const c0 = cand.get(n); // 自然高要連續穩定 20 秒才降，報價來回換行造成的假變矮不算
      if (c0 && Math.abs(c0[0] - nat) < 2) { if (Date.now() - c0[1] > 20000) { held.set(n, nat); n.style.minHeight = nat + 'px'; cand.delete(n); changed = true; } }
      else cand.set(n, [nat, Date.now()]);
    }
    if (changed) settle();
  }
  const act = e => { if (e.isTrusted === false) return; actAt = Date.now(); };
  const acted = e => { actAt = Date.now(); // 只放開點到的那一塊，並先把位置補回，再讓按鈕自己的動作執行
    if (e?.type === 'click') pinStart(e);
    const top = e?.target?.closest?.('#pg > *'); if (!pin) capture(); release(e?.target ? top || document.createElement('i') : null); settle(true);
    setTimeout(capture, 1250); };
  ['touchstart', 'pointerdown', 'wheel', 'keydown'].forEach(t => addEventListener(t, act, { passive: true, capture: true }));
  ['click', 'change', 'submit'].forEach(t => addEventListener(t, acted, { capture: true }));
  addEventListener('resize', () => { if (innerWidth !== seenW) { seenW = innerWidth; acted(); } });
  addEventListener('hashchange', () => { anchor = []; release(); actAt = Date.now(); setTimeout(capture, 1250); });

  const start = () => {
    const v = view(), pg = page(); if (!v || !pg) return;
    let capQueued = false; // 捲動時每格畫面最多量一次位置，不跟手指搶效能
    v.addEventListener('scroll', () => { if (capQueued || Date.now() - selfAt <= 150) return; capQueued = true;
      requestAnimationFrame(() => { capQueued = false; if (Date.now() - selfAt > 150) capture(); }); }, { passive: true });
    let on = false; // 自己改 minHeight 不觸發（只看節點與文字）
    const run = () => { if (on || !isK()) return; on = true; settle(); on = false; };
    new MutationObserver(run).observe(pg, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'hidden', 'open'] });
    if (window.ResizeObserver) { const ro = new ResizeObserver(run); ro.observe(pg); ro.observe(v); }
    setInterval(() => { hold(); if (!anchor.length) capture(); }, 1000);
  };
  window.Steady = { paint, settle, active: isK, reset: () => { old = null; } }; // reset：下次整頁重建（測試比對用）
  document.body ? start() : addEventListener('DOMContentLoaded', start);
})();
