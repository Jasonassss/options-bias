// 組合測試按鈕（使用者 2026-12-22 要求）：
// 「組合測試1」一鍵開啟目前推薦的 7 個指標、關閉其他，讓使用者觀察試用；再按一次回復按之前的設定。
// 推薦 7 個：①布林中軌/20MA ②KD＋趨勢濾網 ③SNR ④關鍵價＋量能
//            ⑤HTF週線動能 ⑥週10/43MA（43MA生命線卡） ⑦End Young D組合＋櫃買廣度
// 之後指標優化若有新的推薦組合，照此格式新增「組合測試2、3…」按鈕並通知使用者，不要覆蓋舊組合。
// 只改顯示開關與卡片可見性，不改任何指標算法、訊號或法人燈號。
(() => {
  const KEY = 'txo.comboTest.v1';
  const CFG_KEYS = ['txo.k2', 'txo.pattern.v1', 'txo.bollinger.v1', 'txo.qqqma.v1',
    'txo.channel.v1', 'txo.adam.v1', 'txo.elliott.v1', 'txo.volmacd.v1'];
  const KEEP_IDS = new Set(['k-settings', 'kchart-main', 'bollinger-ind', 'pattern-ind',
    'snr-ind', 'htf-ind', 'cheng-deep', 'vol-macd-ind']);
  const KEEP_TITLE = /指數清單|關鍵價位|布林|型態指標.*KD|SNR|HTF|43MA|量價確認|End Young|盤向|量能潮|族群|熱力|廣度|櫃買相對/;
  const ROUTES = new Set(['kline', 'endyoung', 'stocks']);
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {} } catch (e) { return {} } };
  const save = v => { try { localStorage.setItem(KEY, JSON.stringify(v)) } catch (e) {} };
  const getCfg = k => { try { const v = localStorage.getItem(k); return v == null ? null : JSON.parse(v) } catch (e) { return null } };
  const setCfg = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)) } catch (e) {} };

  function applyCombo1() {
    const prev = {};
    CFG_KEYS.forEach(k => { prev[k] = getCfg(k) });
    const k2 = Object.assign({}, prev['txo.k2'] || {}, { tf: 'D', ma: [20], cost: false });
    const pat = Object.assign({}, prev['txo.pattern.v1'] || {}, {
      cloud: false, ma50200: false, cheng: false, pagoda: false, ma43: false,
      ma43d: true, levels: true, candle: false, lucas: false, retrace: false,
      gaps: false, hsWatch: false });
    setCfg('txo.k2', k2);
    setCfg('txo.pattern.v1', pat);
    setCfg('txo.bollinger.v1', Object.assign({}, prev['txo.bollinger.v1'] || {}, { on: true, period: 20 }));
    setCfg('txo.qqqma.v1', Object.assign({}, prev['txo.qqqma.v1'] || {}, { on: false, zones: false, trend: false }));
    setCfg('txo.channel.v1', Object.assign({}, prev['txo.channel.v1'] || {}, { on: false }));
    setCfg('txo.adam.v1', Object.assign({}, prev['txo.adam.v1'] || {}, { on: false }));
    setCfg('txo.elliott.v1', Object.assign({}, prev['txo.elliott.v1'] || {}, { on: false }));
    setCfg('txo.volmacd.v1', Object.assign({}, prev['txo.volmacd.v1'] || {}, { on: true, macdOn: false, mtfOn: false }));
    save({ active: 'combo1', prev, at: new Date().toISOString() });
    location.hash = 'kline';
    location.reload();
  }
  function restore() {
    const st = load();
    if (st.prev) CFG_KEYS.forEach(k => setCfg(k, st.prev[k] ?? null));
    save({});
    location.reload();
  }

  const style = document.createElement('style');
  style.textContent = `.combo-bar{background:#1d2a18;border:2px solid #7ac74f;border-radius:12px;padding:12px;margin:10px 0;line-height:1.75}
.combo-bar button{min-height:48px;font-size:17px;font-weight:800;border-radius:10px;padding:10px 18px;margin:4px 8px 4px 0;cursor:pointer}
.combo-bar .combo-on{background:#7ac74f;color:#10240a;border:2px solid #b6e79a}
.combo-bar .combo-off{background:#2a2124;color:#f7f1ee;border:2px solid #7ac74f}
.combo-hidden{display:none!important}`;
  document.head.appendChild(style);

  function filterCards() {
    const active = load().active === 'combo1';
    const route = location.hash.slice(1) || 'overview';
    document.querySelectorAll('.sec,.hero').forEach(el => {
      if (!active || !ROUTES.has(route) || el.id === 'combo-bar') {
        el.classList.remove('combo-hidden'); return;
      }
      const head = el.querySelector(':scope>h2,:scope>h1') || el.querySelector('h2,h1');
      const title = head ? head.textContent : '';
      const keep = KEEP_IDS.has(el.id) || KEEP_TITLE.test(title) ||
        el.querySelector('#k-settings,#bollinger-ind,#snr-ind,#htf-ind');
      el.classList.toggle('combo-hidden', !keep);
    });
  }
  function mount() {
    const host = document.querySelector('#k-settings');
    if (!host) { filterCards(); return; }
    let bar = document.querySelector('#combo-bar');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'combo-bar'; bar.className = 'combo-bar';
      const head = host.querySelector(':scope>h2');
      head ? head.after(bar) : host.prepend(bar);
    }
    const active = load().active === 'combo1';
    const html = `<div><b style="font-size:18px">推薦組合一鍵開關</b></div>`
      + `<button type="button" id="combo1-btn" class="${active ? 'combo-on' : 'combo-off'}">組合測試1${active ? '（開啟中，再按回復）' : ''}</button>`
      + `<span>按下去只開這 7 個、其他關閉：布林中軌/20MA（短線趨勢）・KD＋趨勢（動能）・SNR（漲得乾不乾淨）・關鍵價＋量能（突破真假）・HTF（週線大方向）・43MA（中線壓力）・End Young D＋廣度（主力與中小型有沒有跟，⑧/⑥頁看）。`
      + `${active ? '<b>目前組合測試1開啟中</b>，其他指標卡已隱藏；再按一次回復你原本的開關。' : '目前未開啟，照你原本的開關顯示。'}</span>`;
    if (bar.innerHTML !== html) {
      bar.innerHTML = html;
      bar.querySelector('#combo1-btn').onclick = () => active ? restore() : applyCombo1();
    }
    filterCards();
  }
  let queued = false;
  const obs = new MutationObserver(() => {
    if (queued) return; queued = true;
    requestAnimationFrame(() => { queued = false; mount(); });
  });
  obs.observe(document.body, { childList: true, subtree: true });
  addEventListener('hashchange', () => setTimeout(mount, 50));
  mount();
  setInterval(mount, 4000);
})();
