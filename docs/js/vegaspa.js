// Abby「維加斯+斐波+PA」觀察組（使用者 2026-12-22 明確要求加入指標）：
// ②K線頁白話卡＋一鍵開關，與 8 指數詳情頁同一組開關（multik.js 的 vegas/fibo/pa，台指期 tx 同步）。
// 預設關閉、觀察模式、不進法人燈號、不是買賣訊號；回測分級誠實標示（隧道△/穿越追價✗/斐波？/PA BOS△）。
// 只讀 data/kline_d.json 與 data/kline_5m.json 計算，不改任何既有指標算法、訊號或燈號，backend 不用重開。
(() => {
  const CFGKEY = 'txo.multik.ta.v2', LOGKEY = 'txo.vegaslog';
  let daily = null, m60 = null, loading = false;
  const F = v => v == null || !isFinite(v) ? '—' : Math.round(v).toLocaleString('zh-TW');
  const pct = v => (v >= 0 ? '+' : '') + v.toFixed(2) + '%';
  const ema = (a, p) => { const k = 2 / (p + 1); let e = a[0]; return a.map((v, i) => (e = i === 0 ? v : v * k + e * (1 - k))); };
  const loadCfg = () => { try { return JSON.parse(localStorage.getItem(CFGKEY) || '{}') || {} } catch (e) { return {} } };
  const txCfg = () => { const all = loadCfg(); all.tx = all.tx || { tf: 'D', n: 120, ma: [5, 13, 20, 34, 55, 60, 89], levels: '', on: {} }; all.tx.on = all.tx.on || {}; return [all, all.tx]; };
  const saveTx = fn => { const [all, c] = txCfg(); fn(c); try { localStorage.setItem(CFGKEY, JSON.stringify(all)) } catch (e) {} };
  // 整頁 reload 會跳頂（捲動在 main、不在 window）：舊版 multik 無同步事件時才 reload，先存捲動、載入後還原
  const SCROLLKEY = 'txo.vp.scroll';
  const saveScroll = () => { try { const m = document.querySelector('main');
    sessionStorage.setItem(SCROLLKEY, JSON.stringify({ y: m ? m.scrollTop : scrollY, hash: location.hash, at: Date.now() })); } catch (e) {} };
  const restoreScroll = () => { let sv = null;
    try { sv = JSON.parse(sessionStorage.getItem(SCROLLKEY)); sessionStorage.removeItem(SCROLLKEY); } catch (e) {}
    if (!sv || Date.now() - sv.at > 15000 || sv.hash !== location.hash) return;
    let cancel = false; const stop = () => { cancel = true };
    addEventListener('wheel', stop, { once: true, passive: true });
    addEventListener('touchstart', stop, { once: true, passive: true });
    [0, 80, 250, 600, 1200, 2200, 3500].forEach(t => setTimeout(() => { if (cancel) return;
      const m = document.querySelector('main'); if (m) m.scrollTop = sv.y; else scrollTo(0, sv.y); }, t)); };
  const livePrice = () => { const t = document.getElementById('uprice')?.textContent || '';
    const m = t.replace(/,/g, '').match(/\d{4,6}(?:\.\d+)?/); return m ? parseFloat(m[0]) : null; };

  const style = document.createElement('style');
  style.textContent = `.vp-bar{background:#10222b;border:2px solid #00e5ff;border-radius:12px;padding:10px 12px;margin:10px 0;line-height:1.7;max-width:100%;overflow-x:clip}
.vp-card{max-width:100%;overflow-x:clip}
.vp-bar button,.vp-card button{min-height:48px;height:auto;font-size:16px;font-weight:800;border-radius:10px;padding:10px 14px;margin:4px 8px 4px 0;cursor:pointer;background:#2a2124;color:#f7f1ee;border:2px solid #00e5ff;max-width:100%;white-space:normal;overflow-wrap:anywhere;line-height:1.35}
.vp-bar button.on,.vp-card button.on{background:#00e5ff;color:#06222b}
.vp-card{line-height:1.8}
.vp-card input{min-width:0;max-width:100%;min-height:48px;font-size:16px;padding:6px 10px;background:#151012;border:1px solid var(--line,#4a3a3a);border-radius:8px;color:var(--ink,#f2e9e9);width:130px;max-width:42vw;margin:4px 6px 4px 0}
.vp-card .vp-row{margin:8px 0;overflow-wrap:anywhere}
.vp-card,.vp-bar{overflow-anchor:none;font-variant-numeric:tabular-nums}
.vp-band{height:34px;line-height:28px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
@media(max-width:420px){.vp-bar button,.vp-card button{width:100%;margin-right:0}}`;
  document.head.appendChild(style);

  function compute() {
    if (!daily || daily.c.length < 200) return null;
    const closes = daily.c, N = closes.length, lastClose = closes[N - 1];
    const price = livePrice() || lastClose;
    const e12 = ema(closes, 12)[N - 1], e144 = ema(closes, 144)[N - 1], e169 = ema(closes, 169)[N - 1];
    const tHi = Math.max(e144, e169), tLo = Math.min(e144, e169);
    let mTxt = '60分隧道資料載入中';
    if (m60 && m60.length >= 170) { const mc = m60.map(b => b.c);
      const a = ema(mc, 144).at(-1), b = ema(mc, 169).at(-1);
      mTxt = `60分隧道 ${F(Math.min(a, b))}~${F(Math.max(a, b))}，價格在${price > Math.max(a, b) ? '上方（短波段偏多）' : price < Math.min(a, b) ? '下方（短波段偏空）' : '隧道內（拉扯）'}（5分K合成、看約6天）`; }
    // 斐波（2026-12-22優化）：手動覆寫優先，否則短波段20日錨定（前20日高、其前20日低，與回測同法）。
    // 舊版60日高/180日低波段太寬、價位幾乎碰不到（事件n≤17），改短波段後黃金區才有觀察價值。
    const [, c] = txCfg(); let hiP, loP, segTxt, upSeg = true;
    if (+c.vpHi > 0 && +c.vpLo > 0 && +c.vpHi > +c.vpLo) { hiP = +c.vpHi; loP = +c.vpLo; segTxt = '手動波段（上漲波段）'; }
    else { // 與詳情頁 multik.js 同法（2026-12-22修錨點不一致）：上漲/下跌波段都算、取幅度較大者並標明方向，兩方向都納入測試持續驗證
      let hiI = Math.max(0, N - 21);
      for (let i = hiI; i < N - 1; i++) if (daily.h[i] > daily.h[hiI]) hiI = i;
      let loI = Math.max(0, hiI - 20);
      for (let i = loI; i <= hiI; i++) if (daily.l[i] < daily.l[loI]) loI = i;
      let loI2 = Math.max(0, N - 21);
      for (let i = loI2; i < N - 1; i++) if (daily.l[i] < daily.l[loI2]) loI2 = i;
      let hiI2 = Math.max(0, loI2 - 20);
      for (let i = hiI2; i <= loI2; i++) if (daily.h[i] > daily.h[hiI2]) hiI2 = i;
      if (daily.h[hiI] / daily.l[loI] >= daily.h[hiI2] / daily.l[loI2]) { hiP = daily.h[hiI]; loP = daily.l[loI]; upSeg = true;
        segTxt = `自動短波段20日・上漲波段 ${daily.d[loI]}低${F(loP)}→${daily.d[hiI]}高${F(hiP)}`; }
      else { hiP = daily.h[hiI2]; loP = daily.l[loI2]; upSeg = false;
        segTxt = `自動短波段20日・下跌波段 ${daily.d[hiI2]}高${F(hiP)}→${daily.d[loI2]}低${F(loP)}`; } }
    const rg = hiP - loP, lv = [0.236, 0.382, 0.5, 0.618, 0.786].map(r => [r, upSeg ? hiP - r * rg : loP + r * rg])
      .concat([1.272, 1.618].map(r => [r, upSeg ? loP + r * rg : hiP - r * rg]));
    const touch = lv.filter(([, p]) => Math.abs(price / p - 1) <= 0.005).map(([r]) => r);
    const priorH = Math.max(...daily.h.slice(N - 21, N - 1)), priorL = Math.min(...daily.l.slice(N - 21, N - 1));
    const bos = lastClose > priorH ? 'BOS向上成立' : lastClose < priorL ? 'BOS向下成立' : 'BOS未成立（區間內）';
    const sweepHi = daily.h[N - 1] > priorH && lastClose < priorH, sweepLo = daily.l[N - 1] < priorL && lastClose > priorL;
    // 回撤1=波段低、擴展1=波段高，兩個1不同價，須分開算（修0.786–1空間爆到波段高的bug）
    const retr = r => upSeg ? hiP - r * rg : loP + r * rg, ext = r => upSeg ? loP + r * rg : hiP - r * rg;
    const bands = [[0,0.236],[0.236,0.382],[0.382,0.5],[0.5,0.618],[0.618,0.786],[0.786,1]]
        .map(([r1,r2]) => ({ r1, r2, zlo: Math.min(retr(r1),retr(r2)), zhi: Math.max(retr(r1),retr(r2)) }))
      .concat([[1,1.272],[1.272,1.618]].map(([r1,r2]) => ({ r1, r2, zlo: Math.min(ext(r1),ext(r2)), zhi: Math.max(ext(r1),ext(r2)) })))
      .sort((a,b) => b.zhi - a.zhi); // 價格由高到低依序、不重疊不漏段
    const curBand = bands.find(b => price >= b.zlo && price <= b.zhi) || null;
    // 確認狀態（回測：黃金區觸及+收紅+量>20日均，5日勝79%均+1.23% n=28；未確認只觀察）
    const ma50 = closes.slice(N - 50).reduce((a, b) => a + b, 0) / 50;
    const volAvg = (daily.v || []).slice(N - 20).reduce((a, b) => a + b, 0) / 20;
    const goldenTouch = [0.382, 0.5, 0.618].filter(r => { const p = retr(r);
      return upSeg ? (daily.l[N - 1] <= p * 1.005 && lastClose >= p) : (daily.h[N - 1] >= p * 0.995 && lastClose <= p); });
    const deepTouch = upSeg ? (daily.l[N - 1] <= retr(0.786) * 1.005 && lastClose >= retr(0.786))
      : (daily.h[N - 1] >= retr(0.786) * 0.995 && lastClose <= retr(0.786));
    const redDay = lastClose > daily.o[N - 1], volUp = volAvg > 0 && daily.v[N - 1] > volAvg;
    const fiboState = !upSeg ? (goldenTouch.length ? '下跌波段・反彈觸及黃金區壓力（只觀察、不標反彈確認，兩方向測試中）' : '下跌波段・未觸及黃金區壓力（只當觀察價位）')
      : goldenTouch.length && redDay && volUp && lastClose > ma50 ? '反彈確認（黃金區觸及＋收紅＋放量＋站上50日線）'
      : goldenTouch.length ? '觸及黃金區・未確認（等收紅＋放量，不搶先買）'
      : deepTouch ? '深回檔警戒（觸及0.786，5日反彈不可靠、跌破波段結構轉弱）'
      : '未觸及黃金區（只當觀察價位）';
    return { date: daily.d[N - 1], lastClose, price, e12, tLo, tHi, mTxt, hiP, loP, segTxt, lv, touch, priorH, priorL, bos, sweepHi, sweepLo, bands, curBand,
      ma50, goldenTouch, deepTouch, redDay, volUp, fiboState, upSeg };
  }

  function logDaily(r) {
    try { const arr = JSON.parse(localStorage.getItem(LOGKEY) || '[]');
      const rec = { date: r.date, close: r.lastClose, price: r.price, tunnelLo: Math.round(r.tLo), tunnelHi: Math.round(r.tHi),
        pos: r.price > r.tHi ? 'above' : r.price < r.tLo ? 'below' : 'inside', ema12: Math.round(r.e12),
        fiboSeg: [r.loP, r.hiP], fiboUpSeg: r.upSeg, fibo: Object.fromEntries(r.lv.map(([k, p]) => [k, Math.round(p)])),
        fiboTouch: r.touch, fiboGoldenTouch: r.goldenTouch, fiboState: r.fiboState, fiboRed: r.redDay, fiboVolUp: r.volUp, fiboAbove50: r.lastClose > r.ma50, fiboSpace: r.curBand ? [r.curBand.r1, r.curBand.r2] : null, bos: r.bos, prior20H: r.priorH, prior20L: r.priorL, sweepHi: r.sweepHi, sweepLo: r.sweepLo };
      const i = arr.findIndex(x => x.date === r.date);
      if (i >= 0) arr[i] = rec; else arr.push(rec);
      localStorage.setItem(LOGKEY, JSON.stringify(arr.slice(-240))); } catch (e) {}
  }

  // 版面跳動修復：骨架只建一次，之後原地更新文字/樣式，不重建整卡。
  // 舊版每4秒 innerHTML 重建整卡，會洗掉 guide.js 插入的白話導引框（導引再插回），
  // 卡片高度一縮一脹＝使用者看到的「一直跳來跳去」；輸入框/按鈕也被反覆重建。
  const setTxt = (el, t) => { if (el && el.textContent !== t) el.textContent = t; };
  const setHtml = (el, h) => { if (el && el.innerHTML !== h) el.innerHTML = h; };
  function buildBar(bar) {
    bar.innerHTML = `<div><b style="font-size:18px">Abby 維加斯+斐波+PA（觀察・四項預設關、開過會記住・不進燈號）</b></div>`
      + `<button type="button" data-vp-all="1"></button>`
      + `<span>開了之後點上方「台指期」進詳情看線與標記；8 個指數詳情裡也有同一組開關、各自保存。分級：隧道△格局濾網、斐波◎複核中（短波段黃金區＋收紅放量確認）、PA BOS△；穿越追價、掃高做空、斐波未確認搶買✗不行。</span>`;
  }
  function buildCard(card) {
    const btn = (id, label, col) => `<button type="button" data-vp-toggle="${id}" style="border-color:${col}">${label}・目前關・按了開</button>`;
    card.innerHTML = `<h2>Abby 維加斯+斐波+PA 觀察卡（四項預設關、目前開關看下方按鈕・不進燈號）</h2>`
      + `<div class="vp-row"><b>這個指標做什麼用：</b>維加斯隧道定中期格局、斐波給回撤觀察區、PA看結構有沒有突破。Abby原參數未公開，本站標準版（EMA12/144/169）。<b>看多久：</b>日K隧道約7個月格局、60分約6天波段；斐波短波段20日看約1–4週、PA數天到數月。</div>`
      + `<div class="vp-row">${btn('vegas', '維加斯隧道', '#00e5ff')}${btn('fibo', '斐波線', '#ffd740')}<button type="button" data-vp-toggle="fibozone" style="border-color:#ff9100">斐波空間色帶・目前關・按了開</button>${btn('pa', 'PA結構', '#76ff03')}</div>`
      + `<div class="vp-row" data-vp-reading>日K資料載入中…</div>`
      + `<div class="vp-row"><span data-vp-fibo></span>手動覆寫：<input type="text" inputmode="decimal" data-vp-hi placeholder="波段高" aria-label="斐波波段高"><input type="text" inputmode="decimal" data-vp-lo placeholder="波段低" aria-label="斐波波段低"><button type="button" data-vp-save="1">儲存波段</button><button type="button" data-vp-clear="1">回自動波段</button></div>`
      + `<div class="vp-row"><span data-vp-bandhead></span>`
      + Array.from({ length: 8 }, () => `<div class="vp-band"></div>`).join('') + `</div>`
      + `<div class="vp-row" data-vp-pa></div>`
      + `<div class="vp-row" data-vp-judge></div>`
      + `<div class="vp-row"><b>回測分級與不行用法：</b>隧道狀態△（20日僅小幅贏基準、與87MA一致89.7%）；站上/跌破隧道首日追價✗（兩段皆虧）；斐波◎複核中（2026-12-22獨立複核：去重方式不同結果不同，5日去重 n=50 勝66%均+0.64% 不顯著、20日去重 n=31 勝71%均+1.19%；原數字5日勝79%均+1.23% n=28 未完全重現，兩方向波段都納入測試持續驗證；未確認觸及5日66%/+0.70%、20日不贏趨勢基準，單獨不當買點；0.786深回檔5日反彈不可靠只警戒；擴展1.272主目標、1.618遠目標低信心）；PA BOS△（20日+1.97%/+3.16%贏基準）；掃高回收做空✗（-1.26%/-3.58%）。每日狀態由管線重算寫入 docs/data/verify_log.json 供08:35結算（localStorage紀錄排程讀不到、僅本機參考）。</div>`;
  }
  function update(bar, card) {
    const [, c] = txCfg(), r = compute();
    const allOn = c.on.vegas && c.on.fibo && c.on.pa && c.on.fibozone === true;
    const allBtn = bar.querySelector('[data-vp-all]');
    setTxt(allBtn, `維加斯+斐波+PA・目前${allOn ? '開・按了關' : '關・按了開'}（維加斯${c.on.vegas ? '開' : '關'}・斐波${c.on.fibo ? '開' : '關'}・色帶${c.on.fibozone === true ? '開' : '關'}・PA${c.on.pa ? '開' : '關'}）`);
    allBtn.classList.toggle('on', !!allOn);
    const labels = { vegas: '維加斯隧道', fibo: '斐波線', fibozone: '斐波空間色帶', pa: 'PA結構' };
    card.querySelectorAll('[data-vp-toggle]').forEach(b => {
      const id = b.dataset.vpToggle, on = id === 'fibozone' ? c.on.fibozone === true : !!c.on[id];
      setTxt(b, `${labels[id]}・目前${on ? '開・按了關' : '關・按了開'}`); b.classList.toggle('on', on);
    });
    // 輸入框只在非輸入中同步手動波段值，節點不重建、打字不被洗掉
    for (const [sel, v] of [['[data-vp-hi]', c.vpHi || ''], ['[data-vp-lo]', c.vpLo || '']]) {
      const inp = card.querySelector(sel);
      if (inp && document.activeElement !== inp && inp.value !== String(v)) inp.value = v;
    }
    if (!r) return;
    logDaily(r);
    const pos = r.price > r.tHi ? `在日K隧道上方（距隧道頂 ${pct((r.price / r.tHi - 1) * 100)}）`
      : r.price < r.tLo ? `在日K隧道下方（距隧道底 ${pct((r.price / r.tLo - 1) * 100)}），格局未翻多`
      : '在日K隧道裡面（多空拉扯）';
    setHtml(card.querySelector('[data-vp-reading]'),
      `<b>目前讀數（${r.date}收 ${F(r.lastClose)}，現價 ${F(r.price)}）：</b>日K隧道 ${F(r.tLo)}~${F(r.tHi)}、EMA12 ${F(r.e12)}，價格${pos}；${r.mTxt}。`);
    setHtml(card.querySelector('[data-vp-fibo]'),
      `<b>斐波（${r.segTxt}）：</b>${r.lv.map(([k, p]) => k + '=' + F(p) + (k === 1.272 ? '（主目標）' : k === 1.618 ? '（遠目標・低信心）' : k === 0.786 ? '（深回檔警戒）' : '')).join('、')}${r.touch.length ? `；現價正觸及 ${r.touch.join('、')}（±0.5%內）` : ''}。<b>狀態：${r.fiboState}</b>（50日線 ${F(r.ma50)}、${r.lastClose > r.ma50 ? '站上' : '跌破'}；確認條件＝黃金區觸及＋收紅＋量大於20日均，失效＝收破0.618下方續往0.786看、收破波段低結構作廢）。`);
    setHtml(card.querySelector('[data-vp-bandhead]'),
      `<b>斐波空間（色帶，不是斐波均線）：</b>${r.curBand ? `現價 ${F(r.price)} 落在 <b>${r.curBand.r1}–${r.curBand.r2} 空間</b>（${F(r.curBand.zlo)}~${F(r.curBand.zhi)}）${r.curBand.r1 >= 0.5 && r.curBand.r2 <= 1 ? '，回檔已過半、還沒到0.618深回檔' : ''}` : '現價在波段空間之外'}`);
    const cols = ['#ff80ab','#ff4081','#ff5252','#ff9100','#ffd740','#69f0ae','#40c4ff','#b388ff'];
    card.querySelectorAll('.vp-band').forEach((el, i) => {
      const b = r.bands[i]; if (!b) return;
      const cur = r.curBand && b.r1 === r.curBand.r1;
      setTxt(el, `${b.r1}–${b.r2} 空間　${F(b.zlo)} ~ ${F(b.zhi)}${cur ? '　◀ 現價在這' : ''}`);
      const st = `background:${cols[i]}${cur ? '55' : '22'};border:${cur ? '2.5px' : '1px'} solid ${cols[i]};border-radius:6px;padding:3px 8px;margin:2px 0;font-size:14.5px`;
      if (el.getAttribute('style') !== st) el.setAttribute('style', st);
    });
    setHtml(card.querySelector('[data-vp-pa]'),
      `<b>PA：</b>前20日高 ${F(r.priorH)}、前20日低 ${F(r.priorL)}，${r.bos}${r.sweepHi ? '；今日掃高回收（假突破警示、不要做空）' : ''}${r.sweepLo ? '；今日掃低回收（不殺低警示）' : ''}。HH/HL/LH/LL標記在詳情圖上。`);
    setHtml(card.querySelector('[data-vp-judge]'),
      `<b>對行情判斷【${r.price > r.tHi ? '偏多格局' : r.price < r.tLo ? '格局未翻多・反彈看待' : '中性拉扯'}】</b>（日K看約7個月格局、60分看約6天）：${r.price > r.tHi ? `價格在日K隧道上方，順勢優先、拉回守隧道頂 ${F(r.tHi)} 不破格局不變；收盤跌回隧道內轉中性、跌破隧道底 ${F(r.tLo)} 格局翻空。` : r.price < r.tLo ? `價格在日K隧道下方，反彈先看隧道底 ${F(r.tLo)}~頂 ${F(r.tHi)} 與斐波0.5（${F(r.lv.find(([k]) => k === 0.5)?.[1])}）壓不壓，收盤站回隧道上方才算格局翻多；60分偏多只代表短波段、跟日K打架時縮小部位。` : `價格在隧道裡多空拉扯，站上隧道頂 ${F(r.tHi)} 偏多、跌破隧道底 ${F(r.tLo)} 偏空，沒出去之前不預設立場。`}${r.curBand ? `斐波空間在 ${r.curBand.r1}–${r.curBand.r2}（${F(r.curBand.zlo)}~${F(r.curBand.zhi)}），守住下緣 ${F(r.curBand.zlo)} 看上一空間、跌破往下一空間看。` : ''}PA ${r.bos}：破前20日高 ${F(r.priorH)} 是順勢確認不是追價理由，跌破前20日低 ${F(r.priorL)} 結構轉弱。`);
  }

  function mount(force) {
    const route = document.body.dataset.route || location.hash.slice(1);
    const detail = document.getElementById('multik-detail');
    const detailOpen = detail && !detail.hidden && detail.innerHTML;
    let bar = document.getElementById('vegaspa-bar'), card = document.getElementById('vegaspa-ind');
    if (route !== 'kline' || detailOpen) { bar?.remove(); card?.remove(); return; }
    const nav = document.getElementById('multik-nav'), settings = document.getElementById('k-settings');
    if (!nav && !settings) return;
    if (!daily && !loading) { loading = true;
      fetch('data/kline_d.json?t=' + Math.floor(Date.now() / 600000), { cache: 'no-store' }).then(r => r.json()).then(d => { daily = d; mount(); }).catch(() => { loading = false; });
      fetch('data/kline_5m.json?t=' + Math.floor(Date.now() / 600000), { cache: 'no-store' }).then(r => r.json()).then(d => {
        const buckets = new Map();
        for (const b of d.bars || []) { const k = Math.floor(b[0] / 60);
          const cur = buckets.get(k); if (!cur) buckets.set(k, { h: b[2], l: b[3], c: b[4] });
          else { cur.h = Math.max(cur.h, b[2]); cur.l = Math.min(cur.l, b[3]); cur.c = b[4]; } }
        m60 = [...buckets.values()]; mount(); }).catch(() => {});
    }
    if (!force && window.__userScrolling && window.__userScrolling()) return; // 滑動/按住中不更新，停手後下一輪補上，畫面不跟手指打架
    if (window.getSelection && String(window.getSelection())) return; // 選字複製中凍結
    if (!bar) { bar = document.createElement('div'); bar.id = 'vegaspa-bar'; bar.className = 'vp-bar';
      buildBar(bar); nav ? nav.before(bar) : settings.before(bar); }
    if (!card) { card = document.createElement('section'); card.id = 'vegaspa-ind'; card.className = 'sec vp-card';
      buildCard(card); nav ? nav.after(card) : settings.before(card); }
    update(bar, card);
  }

  document.addEventListener('click', e => {
    const all = e.target.closest?.('[data-vp-all]');
    const tog = e.target.closest?.('[data-vp-toggle]');
    const save = e.target.closest?.('[data-vp-save]');
    const clear = e.target.closest?.('[data-vp-clear]');
    if (!all && !tog && !save && !clear) return;
    saveTx(c => {
      if (all) { const on = !(c.on.vegas && c.on.fibo && c.on.pa && c.on.fibozone === true);
        c.on.vegas = c.on.fibo = c.on.pa = c.on.fibozone = on; } // 一鍵全關含色帶，不留色帶顯示開
      if (tog) { const id = tog.dataset.vpToggle; c.on[id] = id === 'fibozone' ? !(c.on.fibozone === true) : !c.on[id]; }
      if (save) { c.vpHi = parseFloat(document.querySelector('[data-vp-hi]')?.value) || '';
        c.vpLo = parseFloat(document.querySelector('[data-vp-lo]')?.value) || '';
        if (c.vpHi && c.vpLo) c.on.fibo = true; }
      if (clear) { c.vpHi = ''; c.vpLo = ''; }
    });
    // 不整頁 reload（會跳頂）：通知 multik 重讀開關，線與標記立刻一致；舊版 multik 沒回應才保存捲動後 reload
    const ev = new CustomEvent('txo-multik-cfg-reload', { detail: {} });
    dispatchEvent(ev);
    if (ev.detail.ack) mount(true);
    else { saveScroll(); location.reload(); }
  });
  let queued = false;
  new MutationObserver(() => { if (queued) return; queued = true;
    requestAnimationFrame(() => { queued = false; mount(); }); })
    .observe(document.body, { childList: true, subtree: true });
  addEventListener('hashchange', () => setTimeout(mount, 50));
  restoreScroll();
  mount();
  setInterval(mount, 4000); // 跟行情：現價變了讀數跟著重算
})();
