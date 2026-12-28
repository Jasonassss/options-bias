// 摩台轉倉提醒（618哥觀念・觀察・不進燈號，2026-12-23 加入）
// 來源：618哥 IG 分享（2026-12-22 晚）：本週放假，月底摩台轉倉提前；
// 轉倉期間震幅過去幾次上下 2,000–2,500 點，方向未定、做錯邊很痛；
// 加權 12/16 有跳空缺口，不能排除先補缺口再上，多方耐心等訊號。
// 本卡只做波動警戒與缺口觀察，不判方向、不進法人燈號。
// 轉倉窗：2026-12 已知窗 12/23–12/30（618哥口徑）；其他月份以「月底前約一週」估算並標估算。
(() => {
  const ONKEY = 'txo.rollover.on';
  let multik = null, signals = null, loading = false;
  const F = v => v == null || !isFinite(v) ? '—' : Math.round(v).toLocaleString('zh-TW');
  const isOn = () => { try { return localStorage.getItem(ONKEY) !== '0' } catch (e) { return true } };
  const KNOWN = { '2026-12': ['2026-12-23', '2026-12-30'] };
  // 本地日期格式化（toISOString 是 UTC，台北時間會少一天，PR#194 事後檢查修正）
  const fmtD = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  function windowOf(now) {
    const y = now.getFullYear(), m = now.getMonth();
    const key = `${y}-${String(m + 1).padStart(2, '0')}`;
    if (KNOWN[key]) return { start: KNOWN[key][0], end: KNOWN[key][1], known: true };
    const end = new Date(y, m + 1, 0);
    const start = new Date(y, m + 1, 0); start.setDate(end.getDate() - 7);
    return { start: fmtD(start), end: fmtD(end), known: false };
  }
  function compute(bars, todayStr) {
    if (!bars || bars.length < 20) return null;
    const last = bars[bars.length - 1];
    // ATR14
    let trs = [];
    for (let i = bars.length - 14; i < bars.length; i++) {
      const b = bars[i], p = bars[i - 1];
      trs.push(Math.max(b.h - b.l, Math.abs(b.h - p.c), Math.abs(b.l - p.c)));
    }
    const atr = trs.reduce((s, x) => s + x, 0) / trs.length;
    // 最近未補向上跳空缺口（下方缺口）：low[i] > high[i-1]；
    // 之後低點跌到下緣以下才算補完，部分回補時上緣縮到回補後最低點
    let gap = null;
    for (let i = bars.length - 1; i >= Math.max(1, bars.length - 60); i--) {
      if (bars[i].l > bars[i - 1].h) {
        const bot = bars[i - 1].h;
        const minLow = bars.slice(i + 1).reduce((s, b) => Math.min(s, b.l), Infinity);
        if (minLow > bot && last.c > bot) { gap = { date: bars[i].d, bot, top: Math.min(bars[i].l, minLow) }; break; }
      }
    }
    const win = windowOf(new Date(todayStr + 'T12:00:00'));
    const inWin = todayStr >= win.start && todayStr <= win.end;
    const before = todayStr < win.start;
    return { last, atr, gap, win, inWin, before };
  }
  window.__txoRollover = { compute, windowOf };

  const style = document.createElement('style');
  style.textContent = `.ro-card{line-height:1.8;max-width:100%;overflow-x:clip;overflow-anchor:none;font-variant-numeric:tabular-nums}
.ro-card button{min-height:48px;font-size:16px;font-weight:800;border-radius:10px;padding:10px 14px;margin:4px 8px 4px 0;cursor:pointer;background:#1d2422;color:#eef7f2;border:2px solid #4db6ac;max-width:100%;white-space:normal;overflow-wrap:anywhere;line-height:1.35}
.ro-card button.on{background:#4db6ac;color:#06302b}
.ro-card .ro-row{margin:8px 0;overflow-wrap:anywhere}
@media(max-width:420px){.ro-card button{width:100%;margin-right:0}}`;
  document.head.appendChild(style);
  const setTxt = (el, t) => { if (el && el.textContent !== t) el.textContent = t; };
  const setHtml = (el, h) => { if (el && el.innerHTML !== h) el.innerHTML = h; };

  function buildCard(card) {
    card.innerHTML = `<h2>摩台轉倉提醒（618哥・觀察・不進燈號）</h2>`
      + `<div class="ro-row"><b>這個提醒做什麼用：</b>月底摩台指期貨轉倉時，大資金換倉會放大震幅、方向常未定，這段時間追高追空都容易被甩。提醒你降部位、等訊號，不判方向。<b>看多久：</b>每月月底約一週的轉倉窗，屬波動警戒，不是買賣訊號。</div>`
      + `<div class="ro-row"><button type="button" data-ro-toggle>摩台轉倉提醒・目前開・按了關</button></div>`
      + `<div class="ro-row" data-ro-reading>資料載入中…</div>`
      + `<div class="ro-row" data-ro-judge></div>`
      + `<div class="ro-row"><b>來源與口徑：</b>618哥 2026-12-22 分享：本週放假使月底摩台轉倉提前，過去幾次轉倉震幅上下約 2,000–2,500 點（約 5–6.5%，不可跨年代照套絕對點數，本卡同時顯示 ATR14 對照）；加權 12/16 跳空缺口未補前，不能排除先補再上。2026-12 轉倉窗 12/23–12/30 為已知口徑，其他月份以月底前約一週估算、會標「估算」。缺口由加權日K自動偵測（最近未補向上跳空），不是寫死價位。每日盤前約 08:20 另有聊天提醒，窗後結算實際震幅與缺口是否回補，持續驗證。</div>`;
  }
  function update(card) {
    const on = isOn();
    const tog = card.querySelector('[data-ro-toggle]');
    setTxt(tog, `摩台轉倉提醒・目前${on ? '開・按了關' : '關・按了開'}`); tog.classList.toggle('on', on);
    const reading = card.querySelector('[data-ro-reading]');
    const judgeEl = card.querySelector('[data-ro-judge]');
    if (!on) { setHtml(reading, '已關閉（只控制本卡顯示，不影響燈號）。'); setHtml(judgeEl, ''); return; }
    if (!multik) return;
    let bars = (multik.items?.taiex?.bars || []).slice();
    // Yahoo/TWSE 日K 常慢一天：signals.json 每日盤後有最新加權收盤，較新就補一根（開高低以收盤代，僅供距離/ATR估算並標示）
    if (signals?.data_date && signals?.taiex && bars.length && signals.data_date > bars[bars.length-1].d) {
      const c = signals.taiex, prev = bars[bars.length-1];
      bars.push({d: signals.data_date, o: prev.c, h: Math.max(prev.c,c), l: Math.min(prev.c,c), c, v:0, supplemented:true});
    }
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Taipei' });
    const r = compute(bars, today);
    if (!r) { setHtml(reading, '加權日K資料不足，暫不判讀（不編造）。'); return; }
    const gapTxt = r.gap
      ? `下方未補缺口 <b style="color:#4db6ac">${F(r.gap.bot)}–${F(r.gap.top)}</b>（${r.gap.date} 跳空），距最新收盤 ${F(r.last.c)} 約 ${F(r.last.c - r.gap.top)}–${F(r.last.c - r.gap.bot)} 點`
      : '近60日無未補向上跳空缺口';
    setHtml(reading,
      `<b>目前讀數（${today}）：</b>轉倉窗 <b>${r.win.start} ～ ${r.win.end}</b>${r.win.known ? '（618哥口徑）' : '（估算）'}，現在${r.inWin ? '<b style="color:#ffb74d">在轉倉窗內</b>' : r.before ? '還沒進窗' : '本月窗已過'}。`
      + `<br>加權最新收盤 ${F(r.last.c)}（資料至 ${r.last.d}${r.last.supplemented?'，盤後訊號檔補齊':''}）；${gapTxt}。ATR14（近14日平均真實波幅）約 <b>${F(r.atr)} 點</b>，618哥說的轉倉震幅 2,000–2,500 點約等於 ${(2000 / r.atr).toFixed(1)}–${(2500 / r.atr).toFixed(1)} 倍 ATR，屬極端波動等級。`);
    const judge = r.inWin
      ? `方向未定、震幅放大：不追高不追空、部位降下來，等訊號出現再動；${r.gap ? `若先往下補缺口 ${F(r.gap.bot)}–${F(r.gap.top)} 守住，比較像第二隻腳，跌破缺口下緣才轉弱警戒` : '突破窗內高低點才算方向表態'}。`
      : r.before
        ? `還沒進轉倉窗，先把缺口與窗期記著；進窗後震幅可能放大，提前想好部位與停損。`
        : `本月轉倉窗已過，等下個月月底再警戒；缺口若仍未補，仍是下方磁吸區。`;
    setHtml(judgeEl, `<b>對行情判斷【${r.inWin ? '轉倉窗內・波動警戒' : '窗外觀察'}】</b>（約一週）：${judge}本卡只當波動警戒，不判方向、不進法人燈號。`);
  }
  function mount(force) {
    const route = document.body.dataset.route || location.hash.slice(1);
    const detail = document.getElementById('multik-detail');
    const detailOpen = detail && !detail.hidden && detail.innerHTML;
    let card = document.getElementById('rollover-ind');
    if (route !== 'kline' || detailOpen) { card?.remove(); return; }
    const nav = document.getElementById('multik-nav'), settings = document.getElementById('k-settings');
    if (!nav && !settings) return;
    if (!multik && !loading) { loading = true;
      const t = Math.floor(Date.now() / 600000);
      Promise.all([
        fetch('data/multik.json?t=' + t, { cache: 'no-store' }).then(r => r.json()).catch(() => null),
        fetch('data/signals.json?t=' + t, { cache: 'no-store' }).then(r => r.json()).catch(() => null)
      ]).then(([k, sg]) => { multik = k; signals = sg; loading = false; mount(true); });
    }
    if (!force && window.__userScrolling && window.__userScrolling()) return;
    if (window.getSelection && String(window.getSelection())) return;
    if (!card) { card = document.createElement('section'); card.id = 'rollover-ind'; card.className = 'sec ro-card'; buildCard(card);
      const anchor = document.getElementById('buare-ind') || document.getElementById('sweetzone-ind');
      if (anchor) anchor.after(card); else nav ? nav.after(card) : settings.before(card); }
    update(card);
  }
  document.addEventListener('click', e => {
    if (!e.target.closest?.('[data-ro-toggle]')) return;
    try { localStorage.setItem(ONKEY, isOn() ? '0' : '1') } catch (err) {}
    mount(true);
  });
  let queued = false;
  new MutationObserver(() => { if (queued) return; queued = true;
    requestAnimationFrame(() => { queued = false; mount(); }); })
    .observe(document.body, { childList: true, subtree: true });
  addEventListener('hashchange', () => setTimeout(mount, 50));
  mount();
  setInterval(mount, 4000);
})();
