/* ② K 線頁指數/匯率圖（2026-12-21 使用者要求）：
   最上方兩欄：左加權指數、右台指期主圖（#kchart-main 移入右欄，設定區仍在下方全寬）；
   其餘富台/摩台/櫃買/美元指數/美元台幣在下方橫排（寬螢幕每排 4 個、手機每排 2 個）。
   每張圖都能放技術分析：均線 5/10/20/60/120/240、布林通道、KD、MACD 開關（存本機），
   附白話判讀。資料 docs/data/multik.json（build_multik.py）；資料太少時明示累積中、不硬算。
   每張是 .sec 大區塊，摺疊開關由 collapse.js 自動加上並記住狀態。紅漲綠跌。 */
(() => {
  const REST = ['ftse', 'msci', 'tpex', 'twvix', 'dxy', 'usdtwd'];
  const WATCH = [['s2330', '2330', '台積電'], ['s2412', '2412', '中華電信']]; // 自選（②K線清單下方＋⑥個股同步）
  const isWatch = key => WATCH.some(w => w[0] === key);
  let watchLive = null, watchLiveAt = 0; // 後端 /api/heatmap watch 即時價（每20秒）
  const MAS = [5, 10, 20, 60, 120, 240];
  const MACOL = { 5: '#f5c518', 10: '#4da3ff', 20: '#ff7ab6', 60: '#b388ff', 120: '#4dd0c4', 240: '#ff9f43' };
  let data = null, loading = false, liveQ = null, backendK = null, staticMinute = null, staticMinuteAt = 0, staticTx5 = null;
  // 詳情頁狀態保持：即時重繪把 DOM 洗掉時靠這個補回，不會突然跳出來
  let detailKey = null;
  try { detailKey = sessionStorage.getItem('txo.multik.detail') || null } catch (e) {}
  const setDetailKey = k => { detailKey = k;
    try { k ? sessionStorage.setItem('txo.multik.detail', k)
            : sessionStorage.removeItem('txo.multik.detail') } catch (e) {} };

  // 每張圖的技術分析開關，存這台裝置
  const KEY = 'txo.multik.ta.v2';
  let ta = {};
  try { ta = JSON.parse(localStorage.getItem(KEY) || 'null') || {} } catch (e) { ta = {} }
  if (!Object.keys(ta).length) { try { const old = JSON.parse(localStorage.getItem('txo.multik.ta.v1') || '{}');
    for (const [k, v] of Object.entries(old)) ta[k] = { tf: 'D', n: 120, ma: v.ma || [5, 13, 20, 34, 55, 60, 89], levels: '', on: { bb: !!v.bb, kd: !!v.kd, macd: !!v.macd } }; } catch (e) {} }
  const cfg = k => { const c = ta[k] || (ta[k] = { tf: 'D', n: 120, ma: [5, 13, 20, 34, 55, 60, 89], levels: '', on: {} });
    // 持久化 cfg 型別消毒（B1 四次修復）：舊版/組合測試寫入的字串 n/off、非陣列 ma、
    // 非物件 on 一律夾回合法型別，不讓髒狀態進 chart() 算出異常可視窗
    c.n = c.n == null || !isFinite(+c.n) || +c.n < 0 ? 120 : Math.floor(+c.n);
    c.off = c.off == null || !isFinite(+c.off) || +c.off < 0 ? 0 : Math.floor(+c.off);
    c.ma = Array.isArray(c.ma) ? c.ma.filter(p => isFinite(+p) && +p > 0).map(Number) : [5, 13, 20, 34, 55, 60, 89];
    c.on = c.on && typeof c.on === 'object' ? c.on : {};
    if (!c.fibInit) { c.fibInit = 1; for (const p of [13, 34, 55, 89]) if (!c.ma.includes(p)) c.ma.push(p); c.ma.sort((a, b) => a - b); }
    c.tf = c.tf || 'D'; c.session = c.session || 'all'; c.levels = c.levels || ''; return c; };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(ta)) } catch (e) { } };

  const style = document.createElement('style');
  style.textContent = `
.multik-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:10px 0}
.multik-grid>.sec{margin:0;padding:10px;min-width:0}
.multik-grid>h2{grid-column:1/-1;margin:4px 2px 0;font-size:19px}
.multik-card h2{font-size:16px;margin:0 0 2px}
.multik-last{font-size:22px;font-weight:800;line-height:1.25}
.multik-sub{font-size:12px;color:var(--muted,#9a8f8f);line-height:1.5;word-break:break-all}
.multik-chart svg{display:block;width:100%;height:auto}
.multik-ta{display:flex;flex-wrap:wrap;gap:5px;margin:6px 0}
.multik-ta button{min-height:36px;padding:4px 9px;border-radius:999px;border:1px solid var(--line,#4a3a3a);background:#241a1c;color:var(--ink,#f2e9e9);font-size:13px;font-weight:700}
.multik-ta button.on{background:#3a3216;border-color:#8a6d1f;color:var(--yel,#f5c518)}
.multik-read{font-size:13px;line-height:1.6;margin:6px 0 2px}
.multik-nav{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:10px 0;padding:10px;border:1px solid var(--line,#4a3a3a);border-radius:12px;background:#1d1416}
.multik-nav h2{grid-column:1/-1;margin:0;font-size:16px}
.multik-nav button{min-height:56px;min-width:0;overflow:hidden;border-radius:8px;border:1px solid var(--line,#4a3a3a);background:#241a1c;color:var(--ink,#f2e9e9);font-size:14px;font-weight:700;display:flex;flex-direction:column;justify-content:center;align-items:flex-start;gap:2px;padding:7px 10px;text-align:left}
.multik-nav button>span{min-width:0;max-width:100%;overflow-wrap:anywhere;line-height:1.35}
.multik-nav button b{font-size:15px;line-height:1.35;white-space:normal;overflow-wrap:anywhere;max-width:100%}
.multik-nav button b span{font-size:13px}
.multik-nav button small{display:inline;margin-left:6px;font-size:11.5px;font-weight:600;overflow-wrap:anywhere}
.multik-nav-note{grid-column:1/-1;font-size:12.5px;color:var(--muted,#9a8f8f)}
.multik-detail-btn,.multik-back-btn{width:100%;height:42px;border-radius:8px;border:1px solid #8a6d1f;background:#3a3216;color:var(--yel,#f5c518);font-size:14px;font-weight:700;margin:6px 0}
.multik-back-btn{margin:10px 0 0}
#multik-detail .multik-chart svg{width:100%;height:auto}
@media(max-width:1100px){.multik-grid{grid-template-columns:repeat(2,1fr)}}
@media(max-width:420px){.multik-grid{gap:6px}.multik-grid>.sec{padding:7px}.multik-last{font-size:18px}}
.multik-ta button{min-height:42px}
.multik-ta button small{display:block;font-size:10.5px;font-weight:600;color:#f5c518}
.multik-ta button.lack{opacity:.62;border-style:dashed}
.multik-ta button.lack.on{opacity:1;background:#3a2a16}
.multik-group{margin:8px 0}
.multik-gname{display:block;font-size:13px;font-weight:800;color:var(--yel,#f5c518);margin:4px 0 2px}
.multik-legend{font-size:12px;line-height:1.7;margin:2px 0 6px}
.multik-note{font-size:13.5px;line-height:1.65;margin:3px 0}
.multik-zoom{display:flex;align-items:center;gap:8px;margin:8px 0;flex-wrap:wrap}
.multik-zoom input[type=range]{flex:1;min-width:140px;height:42px;accent-color:#f5c518}
.multik-zoom .mz-lab{font-size:13px;font-weight:800;color:var(--yel,#f5c518);white-space:nowrap}
.multik-zoom .mz-val{font-size:13px;font-weight:700;white-space:nowrap}
.multik-zoom button{min-height:42px;padding:4px 12px;border-radius:999px;border:1px solid var(--line,#4a3a3a);background:#241a1c;color:var(--ink,#f2e9e9);font-size:13px;font-weight:700}
/* 稽核修復：index 固定高度+nowrap 截字（body 前綴同權重、後載入勝出）、手機橫向溢出 */
body .multik-ta{grid-template-columns:repeat(3,minmax(0,1fr))}
body .multik-ta button{height:auto;min-height:42px;white-space:normal;overflow-wrap:anywhere;line-height:1.3;padding:6px 4px;max-width:100%}
body .multik-ta input{min-width:0!important;max-width:100%;width:100%}
body .multik-detail-btn,body .multik-back-btn{height:auto;min-height:42px;white-space:normal;overflow-wrap:anywhere;line-height:1.35;padding:8px 10px;max-width:100%}
body .multik-card h2,body .multik-last{white-space:normal;overflow:visible;text-overflow:clip;overflow-wrap:anywhere}
.multik-chart,.multik-zoom,#multik-detail,#multik-nav{max-width:100%;overflow-x:clip}
.multik-chart svg{max-width:100%}
.multik-note,.multik-legend{overflow-wrap:anywhere}
.multik-zoom input[type=range]{flex:1 1 120px;min-width:0}
.multik-zoom .mz-val{white-space:normal;overflow-wrap:anywhere}
@media(max-width:560px){body .multik-ta{grid-template-columns:repeat(2,minmax(0,1fr))}.multik-nav{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}}
.mk-cross-info{min-height:46px;font-size:13.5px;line-height:1.6;background:#241a1c;border:1px solid var(--line,#4a3a3a);border-radius:8px;padding:6px 10px;margin:6px 0;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.multik-chart svg.mk-main-svg{touch-action:none;overscroll-behavior:contain;cursor:crosshair}`;
  document.head.appendChild(style);

  const fmt = (v, dec) => v == null || !isFinite(v) ? '—'
    : Number(v).toLocaleString('zh-TW', { minimumFractionDigits: dec, maximumFractionDigits: dec });
  const decOf = key => (key === 'usdtwd' ? 3 : key === 'dxy' || key === 'tpex' || key === 'twvix' ? 2 : isWatch(key) ? 1 : 0);

  // ---- 指標計算（用全部日K算，畫最後 120 根）----
  const sma = (a, p) => a.map((_, i) => i + 1 < p ? null : a.slice(i + 1 - p, i + 1).reduce((s, v) => s + v, 0) / p);
  function bollinger(c, p = 20, m = 2) {
    return c.map((_, i) => {
      if (i + 1 < p) return null;
      const w = c.slice(i + 1 - p, i + 1), mu = w.reduce((s, v) => s + v, 0) / p;
      const sd = Math.sqrt(w.reduce((s, v) => s + (v - mu) ** 2, 0) / p);
      return { up: mu + m * sd, mid: mu, lo: mu - m * sd };
    });
  }
  function kd(bars, p = 9) {
    let K = 50, D = 50; const out = [];
    bars.forEach((b, i) => {
      if (i + 1 < p) { out.push(null); return; }
      const w = bars.slice(i + 1 - p, i + 1);
      const hi = Math.max(...w.map(x => x.h)), lo = Math.min(...w.map(x => x.l));
      const rsv = hi === lo ? 50 : (b.c - lo) / (hi - lo) * 100;
      K = K * 2 / 3 + rsv / 3; D = D * 2 / 3 + K / 3;
      out.push({ k: K, d: D });
    });
    return out;
  }
  function macd(c) {
    const ema = (a, p) => { const k = 2 / (p + 1); let e = a[0]; return a.map(v => (e = v * k + e * (1 - k))); };
    const e12 = ema(c, 12), e26 = ema(c, 26);
    const dif = e12.map((v, i) => v - e26[i]);
    const dea = ema(dif, 9);
    return dif.map((v, i) => ({ dif: v, dea: dea[i], hist: (v - dea[i]) * 2 }));
  }
  const lastOf = a => { for (let i = a.length - 1; i >= 0; i--) if (a[i] != null) return a[i]; return null; };

  // ---- 全套指標引擎（詳情頁；算法對齊台指期主圖 kchart.js，資料不足不硬算）----
  const ALLMA = [5, 10, 13, 20, 34, 36, 43, 50, 55, 60, 87, 89, 100, 120, 200, 240, 250, 284];
  const MALAB = { 13: '13斐波', 34: '34斐波', 36: '36飛鳥', 43: '43MA生命線', 50: '50日線', 55: '55斐波多空', 87: '87MA', 89: '89斐波大方向', 100: '100均線組', 200: '200日線', 250: '250年線', 284: '284MA' };
  const MACOL2 = { 5: '#ffff4d', 10: '#ffa31a', 13: '#00e676', 20: '#80b2ff', 34: '#ffea00', 36: '#ff8a00', 43: '#00ff9d', 50: '#ff1a1a', 55: '#ff4081', 60: '#be5eed', 87: '#ff6d00', 89: '#9d7bff', 100: '#00bfa5', 120: '#30b7e8', 200: '#1affff', 240: '#eeeeee', 250: '#00b0ff', 284: '#d500f9' };
  // [id, 標籤, 需要根數(所選週期), 顏色]；need 為函式時依日K/月份/量另計
  const IND = [
    ['cost', '20成本線', 20, '#ff1ab2'], ['cloud', '一目均衡雲帶', 78, '#db70a9'],
    ['pagoda', '寶塔線', 11, '#00bfa5'], ['bb', '布林通道', 20, '#ff1aff'],
    ['channel', '上升／下降通道', 45, '#1a66ff'], ['levels', '關鍵價位/支撐壓力', 30, '#d1c847'],
    ['srzones', '支撐壓力區色帶', 60, '#ff5252'], ['trend', '趨勢線', 30, '#76ff03'],
    ['pattern', '型態W底/M頭/頭肩', 60, '#ffee58'], ['candle', 'K棒型態', 20, '#ffb300'],
    ['gaps', '缺口', 20, '#40c4ff'], ['hsWatch', '右肩觀察', 80, '#ffee58'],
    ['retrace', '波段回檔線', 30, '#ff9100'], ['adam', '亞當理論投影', 30, '#ff6e40'],
    ['elliott', '艾略特ABC', 60, '#b2ff59'], ['fibwin', '費氏時間窗', 60, '#ff80ff'],
    ['lucas', '魯卡斯時間窗', 60, '#00e676'], ['kd', 'KD', 9, '#d1ff1a'],
    ['macd', 'MACD', 35, '#00acc1'], ['htf', 'HTF大週期動能', 100, '#ff2e88'],
    ['vol', '量價確認', 11, '#ffd54f'],
    ['vrvp', 'VRVP成交密集區', 30, '#26c6da'], ['resonance', '共振區', 60, '#ff5252'],
    ['secondbuy', '第二買點(回測87/284)', 284, '#b388ff'], ['deduct', '扣抵倒數(87/284)', 87, '#c6ff00'],
    ['ma43m', '43月線', 43, '#a1887f'], ['chen', '三關價/乖離(飛鳥代理)', 250, '#c0ca33'],
    ['fib618', '618回撤(代理)', 120, '#4dd0c4'], ['mtf', '多週期判讀(日/週/月)', 60, '#7c4dff'],
    ['vegas', '維加斯隧道EMA144/169+EMA12', 169, '#00e5ff'], ['fibo', '斐波回撤/擴展線', 60, '#ffd740'],
    ['fibozone', '斐波空間色帶', 60, '#ff9100'],
    ['pa', 'PA結構HH/HL/BOS/掃盤', 25, '#76ff03'],
    ['divergence', '背離提示（頂背離警示）', 70, '#ff9100'],
    ['sweetzone', '區間撐壓互換(sweet規則版)', 60, '#e040fb'],
  ];
  const INDGROUPS = [
    ['區間撐壓互換 sweet規則版（觀察・預設關・不進燈號）', ['sweetzone']],
    ['Abby 維加斯+斐波+PA（觀察・預設關・不進燈號）', ['vegas', 'fibo', 'fibozone', 'pa']],
    ['型態與通道', ['cloud', 'pagoda', 'bb', 'channel', 'levels', 'srzones', 'trend', 'pattern', 'candle', 'gaps', 'hsWatch', 'retrace', 'adam', 'elliott']],
    ['時間窗', ['fibwin', 'lucas']],
    ['下方指標區與動能', ['kd', 'macd', 'htf', 'mtf', 'divergence']],
    ['量價與其他', ['vol', 'vrvp', 'resonance', 'secondbuy', 'deduct', 'ma43m', 'chen', 'fib618']],
  ];
  const indOf = id => IND.find(x => x[0] === id);
  const groupBars = (bars, tf) => {
    if (tf === 'D') return bars;
    const keyOf = tf === 'W'
      ? b => { const d = new Date(b.d + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); }
      : b => b.d.slice(0, 7);
    const out = []; let cur = null, k = null;
    for (const b of bars) { const kk = keyOf(b);
      if (kk !== k) { if (cur) out.push(cur); k = kk; cur = { d: tf === 'M' ? kk + '-01' : kk, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v || 0 }; }
      else { cur.h = Math.max(cur.h, b.h); cur.l = Math.min(cur.l, b.l); cur.c = b.c; cur.v += b.v || 0; } }
    if (cur) out.push(cur); return out;
  };
  // 後端群益歷史K：日K與公開資料合併（同日以後端為準）、分K用1分鐘合成
  const mergeBars = (a, b) => { const m = new Map(); [...(a || []), ...(b || [])].forEach(x => { if (x?.d) m.set(x.d, x) });
    const sorted = [...m.values()].sort((x, y) => x.d < y.d ? -1 : 1);
    return sorted.filter((x, i) => i === 0 || !['o','h','l','c','v'].every(k => sorted[i-1][k] === x[k])); }; // 連續全同=休市重抓假K摺疊
  // 即時分K累積（2026-12-22 修台指期分K停前一日13:45）：後端歷史K落後時，
  // 用每2秒直連即時價在前端累積1分K（存localStorage跨重開保留），與後端
  // 歷史K合併——後端有的分鐘以後端為準（量正確），缺的今日日盤/夜盤分鐘
  // 用即時累積補上、目前這一分鐘即時延伸跳動。中繼延遲價不累積（時間會錯位）。
  let liveMinute = {};
  try { liveMinute = JSON.parse(localStorage.getItem('txo.liveMinute.v1') || '{}') || {} } catch (e) { liveMinute = {} }
  const liveMinuteCache = {}, liveMinuteVol = {};
  let liveMinuteSavedAt = 0;
  const saveLiveMinute = () => { if (Date.now() - liveMinuteSavedAt < 10000) return;
    liveMinuteSavedAt = Date.now();
    try { localStorage.setItem('txo.liveMinute.v1', JSON.stringify(liveMinute)) } catch (e) {} };
  const minuteOf = key => {
    // B2修復：台指期靜態5分K(kline_5m)作備援，與後端分K非重疊合併（後端優先）
    const be = backendK?.items?.[key]?.minute?.bars || [];
    const st = key === 'tx' ? (staticTx5 || []) : (staticMinute?.[key] || []);
    const base = !be.length ? st : !st.length ? be
      : [...st.filter(b => b.d < be[0].d), ...be, ...st.filter(b => b.d > be[be.length - 1].d)];
    const live = liveMinute[key] || [];
    if (!live.length) return base;
    const sig = [base.length, base[base.length - 1]?.d, base[base.length - 1]?.c,
      live.length, live[live.length - 1]?.d, live[live.length - 1]?.c].join('|');
    const cached = liveMinuteCache[key];
    if (cached?.sig === sig) return cached.bars;
    const yd = new Date(tpToday() + 'T00:00:00Z'); yd.setUTCDate(yd.getUTCDate() - 1);
    const cut = yd.toISOString().slice(0, 10); // 只保留昨日夜盤起的累積
    const m = new Map(base.map(b => [b.d, b]));
    const baseLast = base[base.length - 1]?.d || '';
    for (const b of live) {
      if (b.d.slice(0, 10) < cut) continue;
      const old = m.get(b.d);
      if (!old) m.set(b.d, b);
      else if (b.d >= baseLast) m.set(b.d, { ...old, h: Math.max(old.h, b.h),
        l: Math.min(old.l, b.l), c: b.c, live: true }); // 目前分鐘即時延伸
    }
    const bars = [...m.values()].sort((a, b) => a.d < b.d ? -1 : 1);
    liveMinuteCache[key] = { sig, bars };
    return bars;
  };
  // 今日K棒即時合成（2026-12-22 修：歷史日K只到昨日、即時價只更新文字，圖上沒有今天這根）：
  // 用今天（台北日期）全部1分K聚合開高低收量（台指期含日盤+夜盤），再用即時價延伸高低收；
  // 無分K時用即時價補一根（開盤前不補，避免昨收假裝今日K）。8指數+自選同一套。
  const tpToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei' }).format(new Date());
  const tpMins = () => { const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Taipei', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date());
    return (+p.find(x => x.type === 'hour').value % 24) * 60 + (+p.find(x => x.type === 'minute').value); };
  // 自選即時價日期守衛（2026-12-22）：watchLive 帶報價日，收盤後今日收盤要顯示、昨價不冒充今日。
  // 舊後端 row 無日期時用抓取時間推（平日09:00後抓到才算今日）。
  const tpDateOf = ts => ts ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei' }).format(new Date(ts)) : null;
  const inferWatchDate = ts => { if (!ts) return null; const d = new Date(new Date(ts).toLocaleString('en-US', { timeZone: 'Asia/Taipei' }));
    return (d.getDay() >= 1 && d.getDay() <= 5 && d.getHours() * 60 + d.getMinutes() >= 540) ? tpDateOf(ts) : null; };
  const watchToday = key => { const w = watchLive?.[key]; return w && w.date === tpToday() ? w : null; };
  const mdOf = d => d ? d.slice(5).replace('-', '/') : '';
  // 盤別切換（2026-12-22 使用者要求台指期夜盤也要）：有夜盤商品可切日盤/夜盤/全盤。
  // 日盤=台北08:45–13:45、夜盤=15:00–隔日05:00（海外商品以台灣日盤時段為界，夜盤=其餘時段）。
  const HAS_NIGHT = ['tx', 'ftse', 'msci', 'dxy', 'usdtwd'];
  const hmMins = b => (+b.d.slice(11, 13)) * 60 + (+b.d.slice(14, 16));
  const inSess = (b, sess, key) => { if (!sess || sess === 'all') return true; const m = hmMins(b);
    if (sess === 'day') return m >= 525 && m < 825;
    // 台指期夜盤 15:00–05:00；海外商品以台灣日盤時段為界，夜盤＝其餘時段，
    // 不可把 05:00–08:45、13:45–15:00 的海外交易兩邊都丟掉。
    return key === 'tx' ? (m >= 900 || m < 300) : !(m >= 525 && m < 825); };
  const sessMins = (key, sess) => minuteOf(key).filter(b => inSess(b, sess, key));
  const sessDaily = (key, sess) => { const out = []; let cur = null, k = null;
    for (const b of sessMins(key, sess)) {
      const day = b.d.slice(0, 10), m = hmMins(b);
      let kd = day;
      if (sess === 'night' && m < 525) { const d = new Date(day + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - 1); kd = d.toISOString().slice(0, 10); }
      if (kd !== k) { if (cur) out.push(cur); k = kd; cur = { d: kd, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v || 0 }; }
      else { cur.h = Math.max(cur.h, b.h); cur.l = Math.min(cur.l, b.l); cur.c = b.c; cur.v += b.v || 0; } }
    if (cur) out.push(cur); return out; };
  // 夜盤日K：夜盤分K依夜盤起始日聚合（15:00起、隔日05:00止算同一根，日期標起始日）
  function nightDaily(key) {
    const out = sessDaily(key, 'night');
    // live 標只給「正在進行的這一夜」：白天/週末看夜盤，最後一根是已收盤，
    // 不可永遠標 live 假裝還在跳（2026-12-22 修）。
    const last = out[out.length - 1], m = tpMins();
    const inNight = key === 'tx' ? (m >= 900 || m < 300) : !(m >= 525 && m < 825);
    if (last && inNight) {
      const startDay = m < 525 ? (() => { const d = new Date(tpToday() + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); })() : tpToday();
      if (last.d === startDay) last.live = true;
    }
    return out;
  }
  function todayBar(key, sess) {
    sess = sess || cfg(key).session || 'all';
    const today = tpToday();
    let mins = minuteOf(key).filter(b => inSess(b, sess, key));
    // 夜盤今日根：昨晚15:00到今早05:00屬昨日起始；今天15:00後屬今日。取最近一組夜盤
    if (sess === 'night') { const nd = nightDaily(key); const last = nd[nd.length - 1];
      if (last) { const q = liveQ?.items?.[key]; const price = q?.live ? q.price : null;
        const m = tpMins(); const inNight = key === 'tx' ? (m >= 900 || m < 300) : !(m >= 525 && m < 825);
        if (price != null && inNight && last.live) {
          last.h = Math.max(last.h, price); last.l = Math.min(last.l, price); last.c = price;
          // 量只用夜盤分K加總：即時 q.vol 是全盤/當盤累計，拿來覆蓋夜盤量會污染
        }
        return last; } return null; }
    mins = mins.filter(b => b.d.slice(0, 10) === today && (key !== 'tx' || hmMins(b) >= 525)); // 凌晨屬昨夜，不另起今日全盤根
    const q = liveQ?.items?.[key === 'twvix' ? 'tw_vix' : key];
    const price = isWatch(key) ? watchToday(key)?.price : (q?.live ? q.price : null);
    let bar = null;
    if (mins.length) bar = { d: today, o: mins[0].o, h: Math.max(...mins.map(b => b.h)),
      l: Math.min(...mins.map(b => b.l)), c: mins[mins.length - 1].c,
      // 自選分K量是張、日K量是股，換算成股才不會量比差 1000 倍
      v: mins.reduce((s, b) => s + (b.v || 0), 0) * (isWatch(key) ? 1000 : 1), live: true };
    if (price != null && isFinite(price)) {
      const m = tpMins();
      const opened = isWatch(key) ? m >= 540 : key === 'tx' ? m >= 525
        : (key === 'taiex' || key === 'tpex' || key === 'twvix') ? m >= 535 : true;
      if (bar) { bar.h = Math.max(bar.h, price); bar.l = Math.min(bar.l, price); bar.c = price;
        // 有分K就只用分K量（盤別正確）；即時累計量只在全盤且無分K時補，
        // 日盤模式拿全盤量、夜盤拿日盤量都是量污染（2026-12-22 修）
        const vol = isWatch(key) ? watchToday(key)?.vol : (sess === 'all' ? q?.vol : null);
        if (vol && sess === 'all') bar.v = Math.max(bar.v, vol); }
      else if (opened) bar = { d: today, o: price, h: price, l: price, c: price,
        v: (isWatch(key) ? watchToday(key)?.vol : q?.vol) || 0, live: true };
    }
    return bar;
  }
  const dailyOf = key => { const sess = cfg(key).session || 'all';
    if (sess === 'night' && HAS_NIGHT.includes(key)) return nightDaily(key);
    let bars = mergeBars(data.items[key]?.bars || [], backendK?.items?.[key]?.daily?.bars || []);
    if (sess === 'day' && HAS_NIGHT.includes(key)) {
      // 日盤歷史過濾：分K涵蓋期間用日盤時段（08:45–13:45）合成覆蓋，
      // 不可拿全盤日K冒充日盤（台指期公開日K本身即日盤、合成結果一致；
      // 更早無分K期間保留公開日K，設定區文字有明示）。
      const synth = sessDaily(key, 'day');
      if (synth.length) bars = [...bars.filter(b => b.d < synth[0].d), ...synth];
    }
    if (sess === 'all' && key === 'tx') { // 全盤歷史真合併夜盤（官方日盤開盤不動）
      const nd = new Map(nightDaily(key).map(b => [b.d, b]));
      bars = bars.map(b => { const n = nd.get(b.d); return n
        ? { ...b, h: Math.max(b.h, n.h), l: Math.min(b.l, n.l), c: n.c,
            v: (b.v || 0) + (n.v || 0), live: b.live || n.live } : b; });
      for (const n of nd.values()) if (!bars.length || n.d > bars[bars.length - 1].d) bars.push({ ...n });
    }
    const tb = todayBar(key, sess); if (!tb) return bars;
    const last = bars[bars.length - 1];
    if (last?.d === tb.d) { // 已有今日官方/後端日K：與即時合成取聯集，不覆蓋開盤
      bars[bars.length - 1] = { ...last, o: last.o ?? tb.o, h: Math.max(last.h, tb.h),
        l: Math.min(last.l, tb.l), c: tb.c, v: Math.max(last.v || 0, tb.v || 0), live: true };
      return bars; }
    if (!last || last.d < tb.d) bars.push(tb);
    return bars; };
  // 中繼模式自選分K：讀網站 data/watch_minute.json（後端群益1分K經中繼同步，緊湊陣列）
  async function loadStaticMinute() {
    if (Date.now() - staticMinuteAt < 300000) return;
    staticMinuteAt = Date.now();
    try { let r = await fetch('https://raw.githubusercontent.com/Jasonassss/options-bias/main/docs/data/watch_minute.json?t=' + Math.floor(Date.now() / 300000), { cache: 'no-store' }).catch(() => null);
      if (!r?.ok) r = await fetch('data/watch_minute.json?t=' + Math.floor(Date.now() / 300000), { cache: 'no-store' });
      if (!r.ok) return; const j = await r.json(); const out = {};
      for (const [k, rows] of Object.entries(j.items || {}))
        out[k] = rows.map(a => ({ d: a[0], o: a[1], h: a[2], l: a[3], c: a[4], v: a[5] || 0 }));
      if (Object.keys(out).length) {
        // relay watch 空時用今日分K最後一根補自選今日價（量張→股、漲跌對昨收）
        const today = tpToday(), derived = {};
        for (const [k, bars] of Object.entries(out)) {
          const tb = bars.filter(b => b.d.slice(0, 10) === today);
          const daily = data?.items[k]?.bars || [];
          const prev = [...daily].reverse().find(b => b.d < today);
          if (tb.length && prev?.c) derived[k] = { price: tb[tb.length - 1].c,
            pct: +((tb[tb.length - 1].c / prev.c - 1) * 100).toFixed(2),
            vol: tb.reduce((s, b) => s + (b.v || 0), 0) * 1000,
            relay: true, relayAt: tb[tb.length - 1].d.slice(11, 16), date: today };
        }
        if (Object.keys(derived).length && !(watchLive && Object.values(watchLive).some(w => w.date === today && !w.relay)))
          watchLive = { ...(watchLive || {}), ...derived };
        const sig = o => JSON.stringify(Object.keys(o || {}).map(k => [k, o[k].length, o[k][o[k].length - 1]?.d, o[k][o[k].length - 1]?.c]));
        const had = sig(staticMinute);
        staticMinute = out;
        const now = sig(out);
        if (had !== now && detailKey && isWatch(detailKey) && data?.items[detailKey]) {
          const box = document.getElementById('multik-detail');
          if (box && !box.hidden && !mkDragging) box.innerHTML = detailHtml(detailKey); } }
    } catch (e) {}
  }
  // 開頁超過12秒仍沒連上後端：分K不是「載入中」，是要電腦後端開著才有
  const mkBootAt = Date.now(); let mkDirectAt = 0;
  const minuteNoBackend = () => !backendK && Date.now() - Math.max(mkBootAt, mkDirectAt) > 12000;
  const NOBE = '電腦後端沒連上，分K要後端開著才有；日K/週K/月K現在就能看';
  const minuteStatusTxt = key => { const bars = minuteOf(key), last = bars[bars.length - 1];
    const err = minuteErr(key);
    if (!last) return err ? `分K狀態：${err}` : '分K載入中（後端群益歷史K）';
    const hist = backendK?.items?.[key]?.minute?.bars?.slice(-1)[0]
      || staticMinute?.[key]?.slice(-1)[0];
    const stale = hist && hist.d.slice(0, 10) < tpToday() && sessionOf(key).open;
    return `分K最後一根 ${last.d}${last.live ? '（即時價延伸中、會跳）' : ''}`
      + (stale ? `・⚠後端歷史K停在 ${hist.d}，今日完整分K等後端重抓（新版後端需同步到PC重開），目前先用即時價累積補上今天` : '')
      + (err ? `・${err}` : ''); };
  const minuteErr = key => backendK?.items?.[key]?.minute?.error || (key === 'twvix' && !minuteOf(key).length ? '台股VIX分K盤中累積中（09:00–13:45每15秒一筆，後端開著才累積；官方無分K歷史）' : isWatch(key) && !minuteOf(key).length ? '自選分K載入中（中繼同步檔）；日K/週K/月K現在就能看' : !minuteOf(key).length && minuteNoBackend() ? NOBE : '');
  const groupMinute = (bars, tf) => { const mins = +tf, out = []; let cur = null, k = null;
    for (const b of bars) { const day = b.d.slice(0, 10), hm = b.d.slice(11, 16);
      const tot = (+hm.slice(0, 2)) * 60 + (+hm.slice(3, 5)), bucket = Math.floor(tot / mins) * mins;
      const kk = day + ' ' + String(Math.floor(bucket / 60)).padStart(2, '0') + ':' + String(bucket % 60).padStart(2, '0');
      if (kk !== k) { if (cur) out.push(cur); k = kk; cur = { d: kk, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v || 0 }; }
      else { cur.h = Math.max(cur.h, b.h); cur.l = Math.min(cur.l, b.l); cur.c = b.c; cur.v += b.v || 0; } }
    if (cur) out.push(cur); return out; };
  const groupMinuteSess = (key, tf) => { const sess = cfg(key).session || 'all';
    if (sess === 'all') return groupMinute(sessMins(key, sess), tf);
    // 盤別分K以盤別起點切桶（日盤08:45、夜盤15:00起算），
    // 不用整點切桶把夜盤跨午夜切成兩段、標籤也不亂（2026-12-22 修）
    const mins = +tf, out = []; let cur = null, k = null;
    for (const b of sessMins(key, sess)) {
      const m = hmMins(b);
      const off = sess === 'day' ? m - 525 : (m - 900 + 1440) % 1440;
      const bucket = Math.floor(off / mins) * mins;
      const startM = sess === 'day' ? 525 + bucket : (900 + bucket) % 1440;
      const day = b.d.slice(0, 10);
      let kd = day;
      if (sess === 'night' && m < 525) { const d = new Date(day + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - 1); kd = d.toISOString().slice(0, 10); }
      const kk = kd + ' ' + String(Math.floor(startM / 60)).padStart(2, '0') + ':' + String(startM % 60).padStart(2, '0');
      if (kk !== k) { if (cur) out.push(cur); k = kk; cur = { d: kk, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v || 0 }; }
      else { cur.h = Math.max(cur.h, b.h); cur.l = Math.min(cur.l, b.l); cur.c = b.c; cur.v += b.v || 0; } }
    if (cur) out.push(cur); return out; };
  const barsForTf = (key, tf) => /^\d+$/.test(tf) ? groupMinuteSess(key, tf) : groupBars(dailyOf(key), tf);
  const monthsOf = bars => new Set(bars.map(b => b.d.slice(0, 7))).size;
  const hasVol = bars => bars.filter(b => b.v > 0).length;
  // 每項可用性：{ok, need, have, unit, why}，逐項標需幾根目前幾根
  function avail(key, id) {
    const c = cfg(key), daily = dailyOf(key), tb = barsForTf(key, c.tf);
    const unit = /^\d+$/.test(c.tf) ? c.tf + '分K' : c.tf === 'W' ? '週K' : c.tf === 'M' ? '月K' : '日K';
    if (/^ma\d+$/.test(id)) { const p = +id.slice(2); return { ok: tb.length >= p, need: p, have: tb.length, unit }; }
    const need = indOf(id)?.[2] ?? 20;
    if (id === 'ma43m') { const m = monthsOf(daily); return { ok: m >= 44, need: 44, have: m, unit: '個月', why: '43月線需43個已完成月份' }; }
    if (id === 'htf') return { ok: daily.length >= 100, need: 100, have: daily.length, unit: '日K', why: '週RSI需約20週' };
    if (id === 'vol' || id === 'vrvp' || id === 'cost') {
      const hv = hasVol(tb);
      if (hv < need) return { ok: false, need, have: hv, unit: '根有量' + unit, why: hv === 0 ? '此商品無成交量資料' : '有量根數不足' };
      if (id !== 'cost') return { ok: true, need, have: hv, unit: '根有量' + unit };
    }
    return { ok: tb.length >= need, need, have: tb.length, unit };
  }
  const lackTxt = a => `資料不足累積中：需 ${a.need} ${a.unit}，目前 ${a.have} ${a.unit}${a.why ? '（' + a.why + '）' : ''}，不硬算`;
  const swing = (bars, span = 5) => {
    const out = [];
    for (let i = span; i < bars.length - span; i++) {
      const w = bars.slice(i - span, i + span + 1);
      if (bars[i].h === Math.max(...w.map(x => x.h))) out.push({ i, p: bars[i].h, t: bars[i].d, type: 'H' });
      else if (bars[i].l === Math.min(...w.map(x => x.l))) out.push({ i, p: bars[i].l, t: bars[i].d, type: 'L' });
    }
    const alt = [];
    for (const s of out) { const l = alt[alt.length - 1];
      if (l && l.type === s.type) { if ((s.type === 'H' && s.p > l.p) || (s.type === 'L' && s.p < l.p)) alt[alt.length - 1] = s; }
      else alt.push(s); }
    return alt;
  };
  const addDays = (iso, cnt) => { const d = new Date(iso + 'T00:00:00Z'); let l = cnt;
    while (l > 0) { d.setUTCDate(d.getUTCDate() + 1); if (![0, 6].includes(d.getUTCDay())) l--; } return d.toISOString().slice(0, 10); };
  const rsi = (c, p = 14) => { if (c.length <= p) return null; let g = 0, l = 0;
    for (let i = c.length - p; i < c.length; i++) { const d = c[i] - c[i - 1]; if (d > 0) g += d; else l -= d; }
    return l === 0 ? 100 : 100 - 100 / (1 + (g / p) / (l / p)); };

  function analyze(key) {
    const c = cfg(key), daily = dailyOf(key), bars = barsForTf(key, c.tf);
    const N = bars.length, closes = bars.map(b => b.c), last = closes[N - 1], dec = decOf(key);
    const F = v => fmt(v, dec), pct = v => (v >= 0 ? '+' : '') + v.toFixed(1) + '%';
    const maCache = {}; const MA = p => maCache[p] || (maCache[p] = sma(closes, p));
    const on = id => !!c.on[id] && avail(key, id).ok;
    const lines = [], hlines = [], zones = [], markers = [], vlines = [], notes = [], subs = [];
    let fut = 0;
    const sw = N >= 30 ? swing(bars) : [];
    // 均線 + 成本
    for (const p of c.ma) { const a = avail(key, 'ma' + p);
      if (!a.ok) { notes.push(`${MALAB[p] || p + '均線'}：${lackTxt(a)}。`); continue; }
      lines.push({ arr: MA(p), col: MACOL2[p], label: MALAB[p] || p + '均線' });
      const v = lastOf(MA(p)); if (v != null) notes.push(`${MALAB[p] || p + '均線'} ${F(v)}，價格在${last >= v ? '上面（偏多）' : '下面（偏空）'}（${pct((last / v - 1) * 100)}）。`); }
    if (c.on.cost) { if (!on('cost')) notes.push(`20成本線：${lackTxt(avail(key, 'cost'))}。`);
      else { const arr = bars.map((_, i) => { if (i < 19) return null; const w = bars.slice(i - 19, i + 1), tv = w.reduce((s, b) => s + (b.v || 0), 0);
          return tv ? w.reduce((s, b) => s + b.c * (b.v || 0), 0) / tv : null; });
        lines.push({ arr, col: '#ff1ab2', label: '20成本', dash: 'stroke-dasharray="6 3"' });
        const v = lastOf(arr); if (v != null) notes.push(`20成本線（量加權）${F(v)}，價格在${last >= v ? '成本之上' : '成本之下'}。`); } }
    if (c.on.cloud) { if (!on('cloud')) notes.push(`一目均衡雲帶：${lackTxt(avail(key, 'cloud'))}。`);
      else { const mid = (i, p) => i < p - 1 ? null : (Math.max(...bars.slice(i - p + 1, i + 1).map(x => x.h)) + Math.min(...bars.slice(i - p + 1, i + 1).map(x => x.l))) / 2;
        const ten = bars.map((_, i) => mid(i, 9)), kij = bars.map((_, i) => mid(i, 26)), spanB = bars.map((_, i) => mid(i, 52));
        fut = Math.max(fut, 26);
        const cA = [], cB = [];
        for (let i = 0; i < N + 26; i++) { const j = i - 26;
          cA.push(j >= 0 && ten[j] != null && kij[j] != null ? (ten[j] + kij[j]) / 2 : null);
          cB.push(j >= 0 ? spanB[j] : null); }
        lines.push({ arr: cA, col: '#db70a9', label: '先行帶A' }, { arr: cB, col: '#80ffd4', label: '先行帶B' },
          { arr: ten, col: '#ffbb80', label: '轉換線' }, { arr: kij, col: '#70db9b', label: '基準線' });
        const top = Math.max(cA[N - 1], cB[N - 1]), bot = Math.min(cA[N - 1], cB[N - 1]);
        notes.push(`雲帶 ${F(bot)}–${F(top)}，價格在${last > top ? '雲上（偏強）' : last < bot ? '雲下（偏弱）' : '雲裡（盤整）'}；轉換線 ${F(ten[N - 1])}／基準線 ${F(kij[N - 1])}。`); } }
    if (c.on.pagoda) { if (!on('pagoda')) notes.push(`寶塔線：${lackTxt(avail(key, 'pagoda'))}。`);
      else { let st = null, flip = null;
        bars.forEach((b, i) => { if (i >= 10) { const hh = Math.max(...bars.slice(i - 10, i).map(x => x.h)), ll = Math.min(...bars.slice(i - 10, i).map(x => x.l));
          if (b.c > hh && st !== 'red') { st = 'red'; flip = { i, t: b.d, type: '翻紅' }; markers.push({ i, p: b.l, col: '#ff4d4f', txt: '寶塔翻紅' }); }
          else if (b.c < ll && st !== 'green') { st = 'green'; flip = { i, t: b.d, type: '翻綠' }; markers.push({ i, p: b.h, col: '#35d07f', txt: '寶塔翻綠' }); } } });
        notes.push(`寶塔線目前${st === 'red' ? '紅（偏多狀態）' : st === 'green' ? '綠（偏空狀態）' : '未翻'}${flip ? `，最近 ${flip.t} ${flip.type}` : ''}（破前10根高翻紅／破前10根低翻綠，狀態有區分、翻當天不追）。`); } }
    if (c.on.bb) { if (!on('bb')) notes.push(`布林通道：${lackTxt(avail(key, 'bb'))}。`);
      else { const bb = bollinger(closes);
        lines.push({ arr: bb.map(v => v?.up ?? null), col: '#ff1aff', label: '布林上軌', dash: 'stroke-dasharray="4 3"' },
          { arr: bb.map(v => v?.mid ?? null), col: '#e7ffa3', label: '布林中線' },
          { arr: bb.map(v => v?.lo ?? null), col: '#b31aff', label: '布林下軌', dash: 'stroke-dasharray="4 3"' });
        const v = lastOf(bb); if (v) notes.push(`布林上軌 ${F(v.up)}／中線 ${F(v.mid)}／下軌 ${F(v.lo)}，價格${last >= v.up ? '碰上軌（偏熱）' : last <= v.lo ? '碰下軌（偏冷）' : last >= v.mid ? '在中線之上' : '在中線之下'}，帶寬 ${((v.up - v.lo) / v.mid * 100).toFixed(1)}%。`); } }
    let chanAt = null;
    if (c.on.channel || c.on.resonance) {
      if (avail(key, 'channel').ok) { const avg = a => a.reduce((s, b) => s + b.c, 0) / a.length;
        const dir = avg(bars.slice(-20)) >= avg(bars.slice(-Math.min(N, 90), -Math.min(N - 20, 70))) ? 'up' : 'down';
        const wN = Math.min(N, dir === 'up' ? 45 : 90), w = bars.slice(-wN), off0 = N - wN, half = Math.floor(wN / 2);
        const pick = (arr, o, minI) => arr.reduce((m, b, i) => { if (o + i < minI) return m;
          const v = dir === 'up' ? b.l : b.h, mv = dir === 'up' ? m.b.l : m.b.h;
          return (dir === 'up' ? v < mv : v > mv) ? { b, i: o + i } : m; }, { b: arr[0], i: o });
        const A = pick(w.slice(0, half), off0, off0), B = pick(w.slice(half), off0 + half, A.i + 20);
        const pa = dir === 'up' ? A.b.l : A.b.h, pb = dir === 'up' ? B.b.l : B.b.h, slope = (pb - pa) / Math.max(1, B.i - A.i);
        const dists = w.map((b, i) => Math.abs((dir === 'up' ? b.h : b.l) - (pa + slope * (off0 + i - A.i)))).sort((x, y) => x - y);
        const width = Math.min(Math.max(dists[Math.floor(dists.length * .75)] || 0, last * .01), last * .12);
        chanAt = gi => { const base = pa + slope * (gi - A.i), other = base + (dir === 'up' ? width : -width);
          return { upper: Math.max(base, other), lower: Math.min(base, other), mid: (base + other) / 2, slope, dir }; };
        if (c.on.channel) { fut = Math.max(fut, 20);
          const mk = f => Array.from({ length: N + 20 }, (_, i) => f(chanAt(i)));
          lines.push({ arr: mk(x => x.upper), col: '#d17e47', label: '通道上軌' }, { arr: mk(x => x.mid), col: '#c5acf6', label: '通道中線', dash: 'stroke-dasharray="3 3"' }, { arr: mk(x => x.lower), col: '#1a66ff', label: '通道下軌' });
          const at = chanAt(N - 1), pos = (last - at.lower) / Math.max(1e-9, at.upper - at.lower) * 100;
          notes.push(`${dir === 'up' ? '上升' : '下降'}通道（自動，寬度上限現價12%）：上軌 ${F(at.upper)}／中線 ${F(at.mid)}／下軌 ${F(at.lower)}，價格在通道 ${pos.toFixed(0)}% 位置${pos > 100 ? '（已突破上軌）' : pos < 0 ? '（已跌破下軌）' : pos >= 80 ? '（接近上軌）' : pos <= 20 ? '（接近下軌）' : ''}。`); } }
      else if (c.on.channel) notes.push(`上升／下降通道：${lackTxt(avail(key, 'channel'))}。`); }
    // 支撐壓力（波段群聚）
    const sr = (() => { const hi = sw.filter(s => s.type === 'H' && s.p > last).sort((a, b) => a.p - b.p)[0];
      const lo = sw.filter(s => s.type === 'L' && s.p < last).sort((a, b) => b.p - a.p)[0];
      return { res: hi?.p ?? Math.max(...bars.slice(-20).map(b => b.h)), sup: lo?.p ?? Math.min(...bars.slice(-20).map(b => b.l)) }; })();
    if (c.on.levels) { if (!on('levels')) notes.push(`關鍵價位/支撐壓力：${lackTxt(avail(key, 'levels'))}。`);
      else { hlines.push({ p: sr.res, col: '#ff5252', label: '壓力 ' + F(sr.res) }, { p: sr.sup, col: '#00e5ff', label: '支撐 ' + F(sr.sup) });
        const manual = String(c.levels || '').split(/[,，\s]+/).map(Number).filter(v => v > 0);
        manual.forEach(v => hlines.push({ p: v, col: '#f5c518', label: '手動 ' + F(v) }));
        notes.push(`自動壓力 ${F(sr.res)}（距 ${pct((sr.res / last - 1) * 100)}）、支撐 ${F(sr.sup)}（距 ${pct((sr.sup / last - 1) * 100)}）${manual.length ? '；手動關鍵價 ' + manual.map(F).join('、') : ''}。站穩壓力才算突破、跌破支撐轉弱，盤中碰到不算。`); } }
    if (c.on.srzones) { if (!on('srzones')) notes.push(`支撐壓力區色帶：${lackTxt(avail(key, 'srzones'))}。`);
      else { zones.push({ lo: sr.res * .995, hi: sr.res * 1.005, col: '#ff5252', label: '壓力區' }, { lo: sr.sup * .995, hi: sr.sup * 1.005, col: '#00e5ff', label: '支撐區' });
        notes.push(`壓力區 ${F(sr.res * .995)}–${F(sr.res * 1.005)}、支撐區 ${F(sr.sup * .995)}–${F(sr.sup * 1.005)}（波段點±0.5%色帶）。`); } }
    if (c.on.trend) { if (!on('trend')) notes.push(`趨勢線：${lackTxt(avail(key, 'trend'))}。`);
      else { const lows = sw.filter(s => s.type === 'L'), highs = sw.filter(s => s.type === 'H');
        const useLow = lows.length >= 2 && lows[lows.length - 1].p >= lows[lows.length - 2].p;
        const pts = useLow ? lows.slice(-2) : highs.slice(-2);
        if (pts.length === 2) { const [a, b] = pts, slope = (b.p - a.p) / Math.max(1, b.i - a.i);
          const arr = bars.map((_, i) => i < a.i ? null : a.p + slope * (i - a.i));
          lines.push({ arr, col: slope >= 0 ? '#76ff03' : '#ff6d00', label: slope >= 0 ? '上升趨勢線' : '下降趨勢線' });
          notes.push(`${slope >= 0 ? '上升' : '下降'}趨勢線（連最近兩個波段${useLow ? '低' : '高'}點 ${a.t} ${F(a.p)} → ${b.t} ${F(b.p)}），今天約 ${F(arr[N - 1])}，價格在${last >= arr[N - 1] ? '線上方' : '線下方'}。`); }
        else notes.push('趨勢線：波段點不足，暫無明確趨勢線，不硬畫。'); } }
    let patInfo = null;
    if (c.on.pattern || c.on.hsWatch) {
      const r = sw.slice(-5);
      if (r.length === 5) { const [a, b, cc, d, e] = r, neck = (b.p + d.p) / 2;
        if (a.type === 'L' && Math.abs(a.p - cc.p) / a.p < .03 && b.p > a.p * 1.03)
          patInfo = { kind: 'W底（雙底）', neck: b.p, target: b.p + (b.p - (a.p + cc.p) / 2), invalid: Math.min(a.p, cc.p) };
        else if (a.type === 'H' && Math.abs(a.p - cc.p) / a.p < .03 && b.p < a.p * .97)
          patInfo = { kind: 'M頭（雙頂）', neck: b.p, target: b.p - ((a.p + cc.p) / 2 - b.p), invalid: Math.max(a.p, cc.p) };
        else if (a.type === 'H' && cc.p > a.p && cc.p > e.p && Math.abs(a.p - e.p) / a.p < .06)
          patInfo = { kind: '疑似頭肩頂', neck, target: neck - (cc.p - neck), invalid: cc.p };
        else if (a.type === 'L' && cc.p < a.p && cc.p < e.p && Math.abs(a.p - e.p) / a.p < .06)
          patInfo = { kind: '疑似頭肩底', neck, target: neck + (neck - cc.p), invalid: cc.p }; } }
    if (c.on.pattern) { if (!on('pattern')) notes.push(`型態W底/M頭/頭肩：${lackTxt(avail(key, 'pattern'))}。`);
      else if (patInfo) { hlines.push({ p: patInfo.neck, col: '#d1c847', label: '頸線 ' + F(patInfo.neck) },
          { p: patInfo.target, col: '#1aff47', label: '測量目標 ' + F(patInfo.target) }, { p: patInfo.invalid, col: '#ff5252', label: '失效 ' + F(patInfo.invalid) });
        notes.push(`型態：${patInfo.kind}，頸線 ${F(patInfo.neck)}、測量目標 ${F(patInfo.target)}（只是量高度、不是保證）、失效 ${F(patInfo.invalid)}。`); }
      else notes.push('型態：目前無明確 W底/M頭/頭肩，不硬湊。'); }
    if (c.on.hsWatch) { if (!on('hsWatch')) notes.push(`右肩觀察：${lackTxt(avail(key, 'hsWatch'))}。`);
      else notes.push(patInfo?.kind.includes('頭肩頂') ? `右肩觀察：疑似頭肩頂形成中，右肩高點不過頭部、跌破頸線 ${F(patInfo.neck)} 才確認，未跌破前不提前做空。` : '右肩觀察：目前無明確頭肩頂右肩候選，不硬湊。'); }
    if (c.on.candle) { if (!on('candle')) notes.push(`K棒型態：${lackTxt(avail(key, 'candle'))}。`);
      else { const flatBar = b => b && (b.closeOnly || (b.o === b.h && b.h === b.l && b.l === b.c)); // OHLC以收盤暫代/無影線資料
        const name = i => { const b = bars[i], p = bars[i - 1], rng = Math.max(1e-9, b.h - b.l), body = Math.abs(b.c - b.o);
          if (flatBar(b)) return null; // 暫代OHLC不可判型態（2026-12-25檢測：加權12/24誤判孕線）
          if (body / rng < .1) return '十字線（拉鋸）';
          if (p && p.c < p.o && b.c > b.o && b.c >= p.o && b.o <= p.c) return '多方吞噬';
          if (p && p.c > p.o && b.c < b.o && b.c <= p.o && b.o >= p.c) return '空方吞噬';
          if ((Math.min(b.o, b.c) - b.l) > body * 2 && (b.h - Math.max(b.o, b.c)) < body) return '錘子線（下影長）';
          if ((b.h - Math.max(b.o, b.c)) > body * 2 && (Math.min(b.o, b.c) - b.l) < body) return '射擊之星（上影長）';
          if (body / rng > .8) return b.c >= b.o ? '長紅K' : '長黑K'; return null; };
        for (let i = Math.max(1, N - 60); i < N; i++) { const nm = name(i); if (nm) markers.push({ i, p: bars[i].c >= bars[i].o ? bars[i].l : bars[i].h, col: '#ffb300', txt: nm }); }
        notes.push(flatBar(bars[N - 1])
          ? `K棒型態：最新一根（${bars[N - 1].d}）OHLC不全（開高低以收盤暫代），停判型態、不當多空訊號；等官方OHLC更新後自動恢復判讀。`
          : `K棒型態：最新一根${name(N - 1) ? '是「' + name(N - 1) + '」' : '無明顯型態'}，型態需隔日確認、單根沒有明顯預測力（回測），當拉鋸痕跡看。`); } }
    if (c.on.gaps) { if (!on('gaps')) notes.push(`缺口：${lackTxt(avail(key, 'gaps'))}。`);
      else { const open = [];
        for (let i = 1; i < N; i++) { const p = bars[i - 1], b = bars[i];
          if (b.l > p.h) open.push({ lo: p.h, hi: b.l, t: b.d, dir: '向上' });
          else if (b.h < p.l) open.push({ lo: b.h, hi: p.l, t: b.d, dir: '向下' }); }
        const unfilled = open.filter(g => !bars.slice(bars.findIndex(x => x.d === g.t) + 1).some(b => b.l <= g.hi && b.h >= g.lo)).slice(-4);
        unfilled.forEach(g => zones.push({ lo: g.lo, hi: g.hi, col: g.dir === '向上' ? '#40c4ff' : '#e040fb', label: g.dir + '缺口' }));
        notes.push(unfilled.length ? `未回補缺口：${unfilled.map(g => `${g.t} ${g.dir} ${F(g.lo)}–${F(g.hi)}`).join('；')}（常被當支撐壓力，不保證回補）。` : '缺口：目前無未回補缺口。'); } }
    let retLevels = [];
    if (c.on.retrace || c.on.resonance) {
      if (avail(key, 'retrace').ok) { const w = bars.slice(-90);
        let dd = null, up = null, rHi = w[0], rLo = w[0];
        w.forEach(b => { if (b.h > rHi.h) rHi = b; const r = rHi.h - b.l; if (!dd || r > dd.range) dd = { hi: rHi, lo: b, range: r };
          if (b.l < rLo.l) rLo = b; const r2 = b.h - rLo.l; if (!up || r2 > up.range) up = { hi: b, lo: rLo, range: r2 }; });
        const seg = dd.range >= up.range ? dd : up, rebound = dd.range >= up.range;
        retLevels = [.382, .5, .618, .765].map(r => ({ r, p: rebound ? seg.lo.l + r * seg.range : seg.hi.h - r * seg.range }));
        if (c.on.retrace) { retLevels.forEach(x => hlines.push({ p: x.p, col: '#ff9100', label: '回檔' + x.r + ' ' + F(x.p) }));
          notes.push(`波段回檔（近90根大波段 ${F(seg.lo.l)}–${F(seg.hi.h)}）：${retLevels.map(x => x.r + '＝' + F(x.p)).join('、')}。`); } }
      else if (c.on.retrace) notes.push(`波段回檔線：${lackTxt(avail(key, 'retrace'))}。`); }
    if (c.on.adam) { if (!on('adam')) notes.push(`亞當理論投影：${lackTxt(avail(key, 'adam'))}。`);
      else { const upT = last >= closes[N - 6];
        const pick = [...sw].reverse().find(s => N - 1 - s.i >= 8 && N - 1 - s.i <= 60 && s.type === (upT ? 'L' : 'H')) || [...sw].reverse().find(s => N - 1 - s.i >= 8 && N - 1 - s.i <= 60);
        if (pick) { const len = N - 1 - pick.i; fut = Math.max(fut, len);
          const arr = Array(N + len).fill(null); arr[N - 1] = last;
          for (let j = 1; j <= len; j++) arr[N - 1 + j] = 2 * last - closes[N - 1 - j];
          lines.push({ arr, col: '#ff6e40', label: '亞當投影', dash: 'stroke-dasharray="5 3"' });
          const proj = arr.slice(N), ext = upT ? Math.max(...proj) : Math.min(...proj);
          notes.push(`亞當投影（起點 ${pick.t}、回望 ${len} 根鏡射）：投影極值 ${F(ext)}，只是鏡射推測、沒有統計保證。`); }
        else notes.push('亞當投影：近60根無合適波段起點，暫不畫。'); } }
    if (c.on.elliott) { if (!on('elliott')) notes.push(`艾略特ABC：${lackTxt(avail(key, 'elliott'))}。`);
      else { const lows = sw.filter(s => s.type === 'L' && s.i >= N - 180); let done = false;
        for (let j = lows.length - 1; j >= 0 && !done; j--) { const o = lows[j], seg = bars.slice(o.i);
          const hiB = seg.reduce((a, b) => b.h > a.h ? b : a, seg[0]); if (hiB.h < o.p * 1.02) continue;
          const hiI = bars.indexOf(hiB), after = bars.slice(hiI), loB = after.reduce((a, b) => b.l < a.l ? b : a, after[0]), loI = bars.indexOf(loB);
          const amp = hiB.h - o.p, tgt = loB.l + 1.382 * amp, endI = loI + 12; fut = Math.max(fut, Math.max(0, endI - (N - 1)));
          const arr = Array(Math.max(N, endI + 1)).fill(null);
          arr[o.i] = o.p; arr[hiI] = hiB.h; arr[loI] = loB.l; arr[endI] = tgt;
          lines.push({ arr, col: '#b2ff59', label: '艾略特ABC', dash: 'stroke-dasharray="5 3"' });
          notes.push(`艾略特ABC（主觀數浪、未驗證）：A起點 ${o.t} ${F(o.p)}→A高 ${F(hiB.h)}→B低 ${F(loB.l)}，C中目標（1.382倍）${F(tgt)}${last < o.p ? '，已跌破A起點、此數浪失效需重數' : ''}。`); done = true; }
        if (!done) notes.push('艾略特ABC：找不到合適A浪起點，暫不硬數。'); } }
    if (c.on.fibwin) { if (!on('fibwin')) notes.push(`費氏時間窗：${lackTxt(avail(key, 'fibwin'))}。`);
      else { const w = bars.slice(-60), startB = w.reduce((a, b) => b.l < a.l ? b : a, w[0]), idx = bars.indexOf(startB);
        [21, 34].forEach(cnt => { const gi = idx + cnt; if (gi < N + 40) { fut = Math.max(fut, Math.max(0, gi - (N - 1))); vlines.push({ i: gi, col: '#ff80ff', label: '費氏+' + cnt }); } });
        notes.push(`費氏時間窗：起算 ${startB.d}（近60根低點），已過 ${N - 1 - idx} 根；+21 約 ${idx + 21 < N ? bars[idx + 21].d : addDays(bars[N - 1].d, idx + 21 - (N - 1)) + '（估算）'}、+34 約 ${idx + 34 < N ? bars[idx + 34].d : addDays(bars[N - 1].d, idx + 34 - (N - 1)) + '（估算）'}。只當提醒、回測無明顯預測力。`); } }
    if (c.on.lucas) { if (!on('lucas')) notes.push(`魯卡斯時間窗：${lackTxt(avail(key, 'lucas'))}。`);
      else { const lows = sw.filter(s => s.type === 'L'), startB = lows.length ? bars[lows[lows.length - 1].i] : bars.slice(-60).reduce((a, b) => b.l < a.l ? b : a, bars[N - 1]);
        const idx = bars.indexOf(startB);
        [11, 18, 29, 47].forEach(cnt => { const gi = idx + cnt; if (gi < N + 40) { fut = Math.max(fut, Math.max(0, gi - (N - 1))); vlines.push({ i: gi, col: '#00e676', label: '魯卡斯+' + cnt }); } });
        notes.push(`魯卡斯時間窗：起算 ${startB.d}（最近波段低點），已過 ${N - 1 - idx} 根，11/18/29/47 窗已畫線。未驗證、只當提醒。`); } }
    if (c.on.kd) { if (!on('kd')) notes.push(`KD：${lackTxt(avail(key, 'kd'))}。`);
      else { const v = kd(bars); subs.push({ seg: v, series: [['k', '#d1ff1a'], ['d', '#715eed']], lo: 0, hi: 100, label: 'KD' });
        const l = lastOf(v); if (l) notes.push(`KD K=${l.k.toFixed(0)} D=${l.d.toFixed(0)}（${l.k >= l.d ? 'K在D上' : 'K在D下'}${l.k > 80 ? '、過熱' : l.k < 20 ? '、超跌' : ''}）。`); } }
    if (c.on.macd) { if (!on('macd')) notes.push(`MACD：${lackTxt(avail(key, 'macd'))}。`);
      else { const m = macd(closes), mx = Math.max(...m.map(v => Math.abs(v.hist)), ...m.map(v => Math.abs(v.dif)), 1e-9);
        subs.push({ seg: m, series: [['dif', '#00acc1'], ['dea', '#f4511e']], lo: -mx, hi: mx, label: 'MACD', hist: m.map(v => v.hist) });
        const v = m[N - 1]; notes.push(`MACD DIF ${v.dif.toFixed(dec ? 3 : 0)}／DEA ${v.dea.toFixed(dec ? 3 : 0)}，${v.dif >= v.dea ? '多方（柱紅）' : '空方（柱綠）'}${v.dif >= 0 ? '、零軸上' : '、零軸下'}。`); } }
    if (c.on.htf) { if (!on('htf')) notes.push(`HTF大週期動能：${lackTxt(avail(key, 'htf'))}。`);
      else { const wk = groupBars(daily, 'W').map(b => b.c), ser = [];
        for (let i = 14; i < wk.length; i++) ser.push(rsi(wk.slice(0, i + 1)));
        const hist = ser.map((v, i) => i < 4 ? null : v - ser.slice(i - 4, i + 1).reduce((s, x) => s + x, 0) / 5);
        const v = lastOf(hist);
        if (v != null) { const seg = hist.slice(-60).map(x => x == null ? null : { v: x });
          subs.push({ seg, series: [['v', '#ff2e88']], lo: -Math.max(...seg.filter(Boolean).map(x => Math.abs(x.v)), 1), hi: Math.max(...seg.filter(Boolean).map(x => Math.abs(x.v)), 1), label: 'HTF', hist: seg.map(x => x?.v ?? 0), raw: true });
          notes.push(`HTF週動能柱 ${v >= 0 ? '+' : ''}${v.toFixed(2)}（本指數週收盤RSI14減5週均，代理版；與②HTF卡的台指期Wilder暫算口徑不同、數字不可直接比）：${v >= 0 ? '大週期偏多' : '大週期偏空'}，只當方向濾網、不是進場訊號。`); } } }
    // 溫度計已移除（2026-12-24 使用者：不留在網頁，只在獨立空間追蹤）；舊設定 c.on.shu 不再顯示
    if (false && c.on.shu) { if (!on('shu')) notes.push(`市場溫度計(代理)：${lackTxt(avail(key, 'shu'))}。`);
      else { const bb = lastOf(bollinger(closes)), pctB = bb && bb.up > bb.lo ? (last - bb.lo) / (bb.up - bb.lo) : .5;
        const t = .5 * (rsi(closes, 14) ?? 50) / 10 + .25 * (rsi(closes, 6) ?? 50) / 10 + .25 * Math.max(0, Math.min(1, pctB)) * 10;
        notes.push(`市場溫度計代理版 ${t.toFixed(2)}／10（${t < 2 ? '冰點、反彈觀察' : t > 8 ? '過熱、追價空間小' : t < 4 ? '偏冷' : t > 6 ? '偏熱' : '中性'}；原公式未公開、非原版）。`); } }
    if (c.on.vol) { if (!on('vol')) notes.push(`量價確認：${lackTxt(avail(key, 'vol'))}。`);
      else { const volBars = bars.filter(b => b.v > 0), lv = volBars[volBars.length - 1];
        subs.push({ volBars: bars.slice(-120), label: '成交量' });
        if (!lv) notes.push('量價：無公開量資料（—），不判量比、不寫0。');
        else { const prior = volBars.slice(-6, -1), avg5 = prior.length ? prior.reduce((s, b) => s + b.v, 0) / prior.length : null;
          const ratio = avg5 ? lv.v / avg5 : null;
          const ratioTxt = ratio == null ? '量比 —（前5根有量資料不足）'
            : `量比（對前${prior.length}根有量均量）${ratio.toFixed(2)} 倍${ratio >= 1.5 ? '（明顯放量）' : ratio <= .6 ? '（量縮）' : ''}`;
          notes.push(lv === bars[bars.length - 1]
            ? `量價：最新量 ${fmt(lv.v, 0)}，${ratioTxt}，配合漲跌看：量增價漲健康、量增價跌警戒。`
            : `量價：最新一根（${bars[bars.length - 1].d}）無公開量資料（—，不寫0）；最近有量的是 ${lv.d} 量 ${fmt(lv.v, 0)}，${ratioTxt}。`); } } }
    let vrvp = null;
    if (c.on.vrvp || c.on.resonance) {
      if (avail(key, 'vrvp').ok && bars.slice(-180).some(b => b.v > 0)) { const w = bars.slice(-180).filter(b => b.v > 0);
        const lo = Math.min(...w.map(b => b.l)), hi = Math.max(...w.map(b => b.h)), bins = Array(24).fill(0);
        w.forEach(b => { const i = Math.min(23, Math.floor((b.c - lo) / Math.max(1e-9, hi - lo) * 24)); bins[i] += b.v; });
        const tot = bins.reduce((s, v) => s + v, 0), pocI = bins.indexOf(Math.max(...bins));
        let acc = bins[pocI], a = pocI, b2 = pocI;
        while (acc < tot * .7 && (a > 0 || b2 < 23)) { if (b2 < 23 && (a === 0 || bins[b2 + 1] >= bins[a - 1])) acc += bins[++b2]; else acc += bins[--a]; }
        const px = i => lo + (i + .5) / 24 * (hi - lo);
        vrvp = { poc: px(pocI), vah: lo + (b2 + 1) / 24 * (hi - lo), val: lo + a / 24 * (hi - lo), share: bins[pocI] / tot * 100 };
        if (c.on.vrvp) { hlines.push({ p: vrvp.poc, col: '#26c6da', label: 'VRVP POC ' + F(vrvp.poc) }, { p: vrvp.vah, col: '#26c6da', label: '價值區上緣 ' + F(vrvp.vah) }, { p: vrvp.val, col: '#26c6da', label: '價值區下緣 ' + F(vrvp.val) });
          notes.push(`VRVP（近${w.length}根有量K量價分布，量資料至 ${w[w.length - 1].d}）：最大量價 POC ${F(vrvp.poc)}（量佔 ${tot > 0 ? vrvp.share.toFixed(1) + '%' : '—（無量資料）'}）、70%價值區 ${F(vrvp.val)}–${F(vrvp.vah)}，價格在${last > vrvp.vah ? '價值區上' : last < vrvp.val ? '價值區下' : '價值區內'}。`); } }
      else if (c.on.vrvp) notes.push('VRVP成交密集區：無公開量資料（—），不算量占比、不寫0.0%。');
      else if (c.on.vrvp) notes.push(`VRVP成交密集區：${lackTxt(avail(key, 'vrvp'))}。`); }
    if (c.on.resonance) { if (!on('resonance')) notes.push(`共振區：${lackTxt(avail(key, 'resonance'))}。`);
      else { const lv = [];
        [20, 43, 50, 55, 87, 89, 100, 200, 284].forEach(p => { const v = lastOf(MA(p)); if (v) lv.push({ p: v, s: p + '均線' }); });
        if (chanAt) { const at = chanAt(N - 1); lv.push({ p: at.upper, s: '通道上軌' }, { p: at.lower, s: '通道下軌' }, { p: at.mid, s: '通道中線' }); }
        retLevels.forEach(x => lv.push({ p: x.p, s: '回檔' + x.r }));
        lv.push({ p: sr.res, s: '壓力' }, { p: sr.sup, s: '支撐' });
        if (vrvp) lv.push({ p: vrvp.poc, s: 'VRVP POC' }, { p: vrvp.vah, s: '價值區上緣' }, { p: vrvp.val, s: '價值區下緣' });
        const bb = lastOf(bollinger(closes)); if (bb) lv.push({ p: bb.up, s: '布林上軌' }, { p: bb.lo, s: '布林下軌' });
        const find = above => { let best = null;
          for (const x of lv) { const inWin = lv.filter(y => Math.abs(y.p / x.p - 1) <= .015 && (above ? y.p > last : y.p < last));
            if (inWin.length >= 3 && (!best || inWin.length > best.length)) best = inWin; } return best; };
        const upZ = find(true), dnZ = find(false);
        const zoneTxt = (z, name, col) => { if (!z) return `${name}：1.5%內無3個以上價位集中，暫無明顯共振區`;
          const lo = Math.min(...z.map(x => x.p)), hi = Math.max(...z.map(x => x.p));
          zones.push({ lo, hi, col, label: name }); return `${name} ${F(lo)}–${F(hi)}（${[...new Set(z.map(x => x.s))].join('＋')}集中）`; };
        notes.push(`共振區：${zoneTxt(upZ, '上方阻力共振區', '#ff5252')}；${zoneTxt(dnZ, '下方支撐共振區', '#00e5ff')}。突破要收盤站上上緣並回踩不破才確認。`); } }
    if (c.on.secondbuy) { if (!on('secondbuy')) notes.push(`第二買點：${lackTxt(avail(key, 'secondbuy'))}。`);
      else { const m87 = MA(87), m284 = MA(284), in87 = m87[N - 1] > m284[N - 1] && Math.abs(last / m87[N - 1] - 1) <= .02,
          in284 = m87[N - 1] > m284[N - 1] && Math.abs(last / m284[N - 1] - 1) <= .02;
        notes.push(`第二買點：${in87 ? '目前正回測87MA±2%帶內（觀察區）' : in284 ? '目前正回測284MA±2%帶內（乖離修正區）' : '不在87/284回測帶內'}（87${m87[N - 1] > m284[N - 1] ? '在284上方' : '在284下方'}；回測△普通、跌破帶下緣失效）。`); } }
    if (c.on.deduct) { if (!on('deduct')) notes.push(`扣抵倒數：${lackTxt(avail(key, 'deduct'))}。`);
      else { const ded = p => { const ma = MA(p), cur = ma[N - 1];
          const future = Array.from({ length: 20 }, (_, k) => bars[N - p + k]?.c).filter(v => v != null);
          const proj = cur + future.reduce((s, v) => s + (last - v), 0) / p;
          return `${p}MA ${F(cur)}，明日扣抵 ${bars[N - p]?.d} 收 ${F(bars[N - p]?.c)}；價格不動20根後約 ${F(proj)}（斜率${proj >= cur ? '往上' : '往下'}）`; };
        notes.push(`扣抵倒數（價格不動假設、只是均線數學）：${ded(87)}${avail(key, 'ma284').ok ? '；' + ded(284) : '；284MA ' + lackTxt(avail(key, 'ma284'))}。`); } }
    if (c.on.ma43m) { const a = avail(key, 'ma43m');
      if (!a.ok) notes.push(`43月線：${lackTxt(a)}。`);
      else { const mc = new Map(); daily.forEach(b => mc.set(b.d.slice(0, 7), b.c));
        const vals = [...mc.values()], done = vals.slice(0, -1), v = done.slice(-43).reduce((s, x) => s + x, 0) / 43;
        hlines.push({ p: v, col: '#a1887f', label: '43月線 ' + F(v) });
        notes.push(`43月線 ${F(v)}（43個已完成月份平均），價格距它 ${pct((daily[daily.length - 1].c / v - 1) * 100)}，當長線風險溫度計、不是進場線。`); } }
    if (c.on.chen) { if (!on('chen')) notes.push(`三關價/乖離：${lackTxt(avail(key, 'chen'))}。`);
      else { const L = daily[daily.length - 1], rng = L.h - L.l;
        const gate = { up: L.h + rng * .382, mid: (L.h + L.l) / 2, down: L.l - rng * .382 };
        hlines.push({ p: gate.up, col: '#c0ca33', label: '上關 ' + F(gate.up) }, { p: gate.mid, col: '#c0ca33', label: '中關 ' + F(gate.mid) }, { p: gate.down, col: '#c0ca33', label: '下關 ' + F(gate.down) });
        const m250 = lastOf(sma(daily.map(b => b.c), 250)), bias = m250 ? (L.c / m250 - 1) * 100 : null;
        notes.push(`傳統三關價（飛鳥改良版未公開、代理）：上關 ${F(gate.up)}／中關 ${F(gate.mid)}／下關 ${F(gate.down)}，只是強弱描述、無預測力；年線乖離 ${bias == null ? '—（年線資料不足）' : bias.toFixed(1) + '%'}${bias <= -8 ? '（極端弱反彈區）' : bias >= 8 ? '（過熱警戒）' : ''}。`); } }
    if (c.on.fib618) { if (!on('fib618')) notes.push(`618回撤：${lackTxt(avail(key, 'fib618'))}。`);
      else { const seg = n => { const w = bars.slice(-n), hi = w.reduce((a, b) => b.h > a.h ? b : a, w[0]), lo = w.reduce((a, b) => b.l < a.l ? b : a, w[0]);
          const upSeg = bars.indexOf(lo) < bars.indexOf(hi);
          return { n, upSeg, sup: hi.h - .618 * (hi.h - lo.l), res: lo.l + .618 * (hi.h - lo.l), hi: hi.h, lo: lo.l }; };
        const s20 = seg(20), s60 = seg(60), s120 = seg(120);
        [s20, s60, s120].forEach(s => hlines.push({ p: s.upSeg ? s.sup : s.res, col: '#4dd0c4', label: `618(${s.n}) ` + F(s.upSeg ? s.sup : s.res) }));
        notes.push(`618回撤代理（小20/大60/最大120根選段寫死）：${[s20, s60, s120].map(s => `${s.n}根${s.upSeg ? '多方618支撐' : '空方618反壓'} ${F(s.upSeg ? s.sup : s.res)}`).join('、')}。原作者選段與黑箱未公開、代理版。`); } }

    // ---- Abby「維加斯+斐波+PA」觀察組（使用者2026-12-22要求加入；預設關、不進燈號、非買賣訊號）----
    const emaArr = (a, p) => { const k = 2 / (p + 1); let e = a[0]; return a.map((v, i) => (e = i === 0 ? v : v * k + e * (1 - k))); };
    const tfName = /^\d+$/.test(c.tf) ? c.tf + '分K' : c.tf === 'W' ? '週K' : c.tf === 'M' ? '月K' : '日K';
    const tfMeaning = c.tf === 'D' ? '日K隧道看約7個月格局（144/169個交易日）'
      : c.tf === '60' ? '60分隧道看約6天波段（144/169根60分K）'
      : c.tf === 'W' ? '週K隧道看約3年格局（144/169週）'
      : c.tf === 'M' ? '月K隧道看十多年（144/169個月），多半資料不足'
      : tfName + '隧道看144/169根' + tfName + '的波段格局，週期越短看越短、不要拿短週期隧道當長線格局';
    if (c.on.vegas) { if (!on('vegas')) notes.push(`維加斯隧道：${lackTxt(avail(key, 'vegas'))}。`);
      else { const e12 = emaArr(closes, 12), e144 = emaArr(closes, 144), e169 = emaArr(closes, 169);
        lines.push({ arr: e144, col: '#00e5ff', label: '維加斯EMA144' });
        lines.push({ arr: e169, col: '#0091ea', label: '維加斯EMA169' });
        lines.push({ arr: e12, col: '#84ffff', label: 'EMA12濾線', dash: 'stroke-dasharray="5 3"' });
        const tHi = Math.max(e144[N - 1], e169[N - 1]), tLo = Math.min(e144[N - 1], e169[N - 1]);
        const pos = last > tHi ? `在隧道上方（距隧道頂 ${pct((last / tHi - 1) * 100)}，格局偏多、拉回看隧道守不守）`
          : last < tLo ? `在隧道下方（距隧道底 ${pct((last / tLo - 1) * 100)}，格局未翻多、反彈先看隧道壓不壓）`
          : '在隧道裡面（多空拉扯、方向未定）';
        notes.push(`維加斯隧道（做什麼用：用EMA144/169兩條慢線框出中期格局、EMA12當快慢濾線；看多久：${tfMeaning}；目前${tfName}隧道 ${F(tLo)}~${F(tHi)}、EMA12 ${F(e12[N - 1])}，價格 ${F(last)} ${pos}；對後續影響：隧道上方順勢優先、隧道下方不重倉做多，EMA12${e12[N - 1] > tHi ? '已在隧道上方、短線動能配合' : e12[N - 1] < tLo ? '在隧道下方、短線動能未配合' : '在隧道內、動能未確認'}。回測分級△普通：台指日K隧道上方20日僅小幅贏基準、與87MA一致89.7%，只當格局濾網；✗不行用法：站上/跌破隧道首日追價兩段回測皆虧，不要穿越當天追、等回踩守住）。`); } }
    if (c.on.fibo || c.on.fibozone === true) { if (!avail(key, 'fibo').ok) notes.push(`斐波${c.on.fibo ? '回撤' : '空間色帶'}：${lackTxt(avail(key, 'fibo'))}。`); // 色帶單獨開也要算，不能用 on('fibo')（線關閉時恆 false）
      else { let hiP, loP, upSeg, segTxt;
        if (+c.vpHi > 0 && +c.vpLo > 0 && +c.vpHi > +c.vpLo) { hiP = +c.vpHi; loP = +c.vpLo; upSeg = true; segTxt = '手動波段'; }
        else { // 自動錨點依週期動態調整（2026-12-22使用者要求，不可共用大波段）：每週期用該週期近段swing
          const fibW = { '5': 60, '15': 40, '30': 40, '60': 60, '120': 40, '180': 40, D: 20, W: 20, M: 12 }[c.tf] || 20;
          let hiI = Math.max(0, N - fibW - 1);
          for (let i = hiI; i < N - 1; i++) if (bars[i].h > bars[hiI].h) hiI = i;
          let loI = Math.max(0, hiI - fibW);
          for (let i = loI; i <= hiI; i++) if (bars[i].l < bars[loI].l) loI = i;
          let loI2 = Math.max(0, N - fibW - 1);
          for (let i = loI2; i < N - 1; i++) if (bars[i].l < bars[loI2].l) loI2 = i;
          let hiI2 = Math.max(0, loI2 - fibW);
          for (let i = hiI2; i <= loI2; i++) if (bars[i].h > bars[hiI2].h) hiI2 = i;
          const upMove = bars[hiI].h / bars[loI].l - 1, dnMove = bars[hiI2].h / bars[loI2].l - 1;
          if (upMove >= dnMove) { hiP = bars[hiI].h; loP = bars[loI].l; upSeg = true; segTxt = `${tfName}自動波段${fibW}根・上漲波段 ${bars[loI].d}低${F(loP)}→${bars[hiI].d}高${F(hiP)}`; }
          else { hiP = bars[hiI2].h; loP = bars[loI2].l; upSeg = false; segTxt = `${tfName}自動波段${fibW}根・下跌波段 ${bars[hiI2].d}高${F(hiP)}→${bars[loI2].d}低${F(loP)}（反彈確認只在上漲波段標示，兩方向都納入測試）`; } }
        const rg = hiP - loP, lv = [];
        for (const r of [0.236, 0.382, 0.5, 0.618, 0.786]) lv.push([r, upSeg ? hiP - r * rg : loP + r * rg]);
        for (const r of [1.272, 1.618]) lv.push([r, upSeg ? loP + r * rg : hiP - r * rg]);
        if (c.on.fibo) lv.forEach(([r, p]) => hlines.push({ p,
          col: r === 0.786 ? '#ff5252' : r === 1.272 ? '#ff4081' : r === 1.618 ? '#b388ff' : [0.382, 0.5, 0.618].includes(r) ? '#ffd740' : '#a1887f',
          label: '斐波' + r + (r === 0.786 ? '警戒' : r === 1.272 ? '主目標' : r === 1.618 ? '遠目標' : [0.382, 0.5, 0.618].includes(r) ? '黃金區' : '') }));
        // 斐波「空間」色帶（使用者2026-12-22要求：不能只有線，要畫出各比例之間的空間；與斐波均線13/34/55/89不同）
        // 回撤1與擴展1不同價（上漲段：回撤1=波段低、擴展1=波段高；下跌段鏡像），分開算才不重疊
        const retr = r => upSeg ? hiP - r * rg : loP + r * rg;
        const ext = r => upSeg ? loP + r * rg : hiP - r * rg;
        const bands = [[0, 0.236], [0.236, 0.382], [0.382, 0.5], [0.5, 0.618], [0.618, 0.786], [0.786, 1]]
            .map(([r1, r2]) => [r1, r2, Math.min(retr(r1), retr(r2)), Math.max(retr(r1), retr(r2))])
          .concat([[1, 1.272], [1.272, 1.618]].map(([r1, r2]) => [r1, r2, Math.min(ext(r1), ext(r2)), Math.max(ext(r1), ext(r2))]))
          .sort((a, b) => b[3] - a[3]); // 價格由高到低
        const bandCol = ['#ff80ab', '#ff4081', '#ff5252', '#ff9100', '#ffd740', '#69f0ae', '#40c4ff', '#b388ff'];
        let curBand = null;
        if (c.on.fibozone === true) bands.forEach(([r1, r2, zlo, zhi], bi) => {
          const isCur = last >= zlo && last <= zhi; if (isCur) curBand = [r1, r2, zlo, zhi];
          zones.push({ lo: zlo, hi: zhi, col: bandCol[bi], opacity: isCur ? 0.34 : 0.15, strong: isCur,
            label: `斐波空間 ${r1}–${r2} ${F(zlo)}~${F(zhi)}${isCur ? ' ◀現價在這' : ''}` }); });
        else bands.forEach(([r1, r2, zlo, zhi]) => {
          if (last >= zlo && last <= zhi) curBand = [r1, r2, zlo, zhi]; });
        const spaceTxt = curBand ? `現價落在斐波 ${curBand[0]}–${curBand[1]} 空間（${F(curBand[2])}~${F(curBand[3])}）${upSeg && curBand[0] >= 0.5 && curBand[1] <= 1 ? '，回檔已過半、還沒到0.618深回檔' : upSeg && curBand[1] <= 0.382 ? '，屬淺回檔、強勢區' : ''}；色帶可與線分開開關（斐波空間色帶開關）`
          : '現價在斐波空間之外（波段外）';
        const above = lv.filter(([, p]) => p > last).sort((a, b) => a[1] - b[1])[0];
        const below = lv.filter(([, p]) => p < last).sort((a, b) => b[1] - a[1])[0];
        notes.push(`${c.on.fibo ? '斐波回撤/擴展空間' : '斐波空間色帶（單獨開、未畫斐波線）'}（做什麼用：把一波漲跌切成0–0.236/0.236–0.382/0.382–0.5/0.5–0.618/0.618–0.786/0.786–1回撤空間與1–1.272/1.272–1.618擴展空間，半透明色帶填滿、不是斐波均線13/34/55/89；看多久：錨點依週期自動調整（5分60根約1日、15/30分40根約2–3日、60分60根約6日、日K20日約1–4週、週K20週約5月、月K12月約1年），切週期線與色帶同步重算；分K/60分回測僅約6週下跌段樣本且多為負、只當位置觀察不當訊號，週K觸及後4週均+1.01% n=17、月K樣本≤3不足明示；目前${segTxt}，${lv.map(([r, p]) => r + '=' + F(p)).join('、')}，價格 ${F(last)}，${spaceTxt}${above ? `，上方最近斐波${above[0]} ${F(above[1])}（${pct((above[1] / last - 1) * 100)}）` : ''}${below ? `，下方最近斐波${below[0]} ${F(below[1])}（${pct((below[1] / last - 1) * 100)}）` : ''}；對後續影響：回撤位與隧道/均線/前高低重疊時才是觀察區，守住才有意義、跌破就往下一檔看。回測分級◎複核中（2026-12-22獨立複核：去重方式不同結果不同，5日去重 n=50 勝66%均+0.64%不顯著、20日去重 n=31 勝71%均+1.19%，原5日勝79%均+1.23% n=28未完全重現；上漲/下跌兩方向都納入測試持續驗證；未確認觸及20日不贏站上50日線基準，證明不了單獨支撐力。擴展突破後先到1.272共171次、先跌3%停損52次，1.618為114比84，故1.272主目標、1.618遠目標低信心。確認＝黃金區觸及＋收紅＋量>20日均＋站上50日線，失效＝收破0.618往0.786警戒、收破波段低作廢）；✗不行用法：未確認搶買、0.786接刀、單獨拿斐波位當買點/停損，可在設定區手動覆寫波段高低）。`); } }
    if (c.on.pa) { if (!on('pa')) notes.push(`PA結構：${lackTxt(avail(key, 'pa'))}。`);
      else { const psw = swing(bars, 3), lastH = {}, labs = [];
        for (const s of psw) { const prev = lastH[s.type];
          const lab = prev == null ? (s.type === 'H' ? 'H' : 'L') : s.type === 'H' ? (s.p > prev ? 'HH' : 'LH') : (s.p > prev ? 'HL' : 'LL');
          lastH[s.type] = s.p; labs.push({ ...s, lab }); }
        labs.slice(-8).forEach(s => markers.push({ i: s.i, p: s.p, col: '#76ff03', txt: 'PA ' + s.lab, label: s.lab }));
        const prior = bars.slice(N - 21, N - 1);
        const pHi = Math.max(...prior.map(b => b.h)), pLo = Math.min(...prior.map(b => b.l));
        hlines.push({ p: pHi, col: '#76ff03', label: 'BOS前20高' });
        hlines.push({ p: pLo, col: '#00c853', label: 'BOS前20低' });
        let sweeps = 0;
        for (let i = Math.max(20, N - 60); i < N && sweeps < 6; i++) { const w = bars.slice(i - 20, i);
          const wh = Math.max(...w.map(b => b.h)), wl = Math.min(...w.map(b => b.l));
          if (bars[i].h > wh && bars[i].c < wh) { markers.push({ i, p: bars[i].h, col: '#ff5252', txt: '掃高回收', label: '掃高' }); sweeps++; }
          else if (bars[i].l < wl && bars[i].c > wl) { markers.push({ i, p: bars[i].l, col: '#69f0ae', txt: '掃低回收', label: '掃低' }); sweeps++; } }
        const bos = last > pHi ? `收盤已破前20${tfName === '日K' ? '日' : '根'}高 ${F(pHi)}、BOS向上成立（順勢確認、不是追價理由）`
          : last < pLo ? `收盤已破前20低 ${F(pLo)}、BOS向下成立（結構轉弱）`
          : `尚未BOS：前20高 ${F(pHi)}（距 ${pct((pHi / last - 1) * 100)}）、前20低 ${F(pLo)}（距 ${pct((pLo / last - 1) * 100)}），區間內不預設立場`;
        const struct = labs.slice(-4).map(s => s.lab).join('→') || '資料不足';
        notes.push(`PA價格行為（做什麼用：看高低點墊高/降低（HH/HL偏多結構、LH/LL偏空結構）與突破前20高低的BOS確認；看多久：${tfName}結構、約數天到數週；目前最近結構 ${struct}，${bos}；對後續影響：HH+HL且BOS向上，拉回守HL較健康；LH+LL且BOS向下，反彈先當壓力。回測分級△普通：台指日K BOS破前20日高20日兩段贏基準（+1.97%/+3.16%），與SNR突破檢核同源不重複加分；✗不行用法：掃高回收做空兩段皆虧（-1.26%/-3.58%），掃盤標記只當假突破警示、不要逆勢做空）。`); } }
    if (c.on.divergence) { if (!on('divergence')) notes.push(`背離提示：${lackTxt(avail(key, 'divergence'))}。`);
      else if (!window.__txoDivergence) notes.push('背離提示：計算模組載入中，稍後自動出現。');
      else { const res = window.__txoDivergence.analyzeBars(bars);
        if (!res) notes.push('背離提示：資料不足（需至少70根），不硬算。');
        else { const evs = [];
          for (const r of res) {
            for (const e of r.top.events) evs.push({ i: e.i, p: bars[e.i].h, col: '#ff9100', txt: `${r.label}頂背離${e.confirmDate ? '（' + e.confirmDate + '收盤轉弱確認）' : '形成中待確認'}`, label: '頂背離' + r.label });
            for (const e of r.bottom.events) evs.push({ i: e.i, p: bars[e.i].l, col: '#35d07f', txt: `${r.label}底背離（回測✗不行、不當抄底）`, label: '底背離✗' + r.label });
          }
          // 同日同側多指標合併一標籤（頂背離KD-K+RSI14），避免同點6標籤/圖頂5標籤重疊
          const merged = new Map();
          for (const m of evs) { const side = m.label.startsWith('頂') ? '頂背離' : '底背離✗';
            const key2 = m.i + side, ind = m.label.replace(side, '');
            if (!merged.has(key2)) merged.set(key2, { ...m, inds: [ind], txts: [m.txt] });
            else { const q = merged.get(key2); q.inds.push(ind); q.txts.push(m.txt); } }
          [...merged.values()].sort((a, b) => a.i - b.i).slice(-12).forEach(m => {
            const side = m.label.startsWith('頂') ? '頂背離' : '底背離✗';
            // 圖上標籤縮寫（KD-K→KD、MACD柱→MACD、RSI14→RSI）減少右上擠字，完整名稱在 title/判讀
            const shortInd = s => s.replace('KD-K', 'KD').replace('MACD柱', 'MACD').replace('RSI14', 'RSI');
            markers.push({ i: m.i, p: m.p, col: m.col, txt: m.txts.join('；'), label: side + m.inds.map(shortInd).join('+') }); });
          const line = r => `${r.label}頂${r.top.state === 'confirmed' ? '⚠成立(' + r.top.last.confirmDate + '確認)' : r.top.state === 'pending' ? '形成中待確認' : '無(距' + r.W + '日高' + pct(r.top.distPct) + ')'}／底${r.bottom.state === 'none' ? '無' : '出現✗'}`;
          notes.push(`背離提示（做什麼用：價格創高但KD-K/RSI14/MACD柱沒跟上＝漲勢力竭警示，底背離反之；看多久：${tfName}，KD/RSI看60根新高、MACD柱看20根新高，成立後看後20根；目前${res.map(line).join('、')}；對後續影響：頂背離成立先不追高/減碼、不要做空——台指日K回測（選參2019–2023/驗證2024–2026，基準20日+2.56%）KD-K超額+0.89%(n22)、MACD柱+0.34%(n23)、RSI14+0.26%(n20)，分級△普通、頂背離後平均仍漲只是漲得少；底背離全不行/樣本不足（超額-1.00%~-7.59%）✗不當抄底；MACD線/ROC/威廉/量比/SNR/OBV背離✗不採用。規格：創W日新高＋指標落後前高≥近250日全距5%＋3日內收盤轉弱確認${c.tf === 'D' ? '' : '；回測只驗證日K，' + tfName + '背離未驗證、只當觀察'}。預設關、各指數各自保存、不進燈號）。`); } } }
    if (c.on.sweetzone) { if (!on('sweetzone')) notes.push(`區間撐壓互換：${lackTxt(avail(key, 'sweetzone'))}。`);
      else if (!window.__txoSweetZone) notes.push('區間撐壓互換：計算模組載入中，稍後自動出現。');
      else { const r = window.__txoSweetZone.zonesOf(bars);
        if (!r) notes.push('區間撐壓互換：資料不足（需至少60根），不硬算。');
        else { const zt = (z, lab, col) => { if (!z) return lab + '無';
            zones.push({ lo: z.lo, hi: z.hi, col, opacity: .26, strong: last >= z.lo && last <= z.hi,
              label: `${lab} ${F(z.lo)}~${F(z.hi)} 中點${F(z.mid)}` });
            hlines.push({ p: z.mid, col, label: lab + '中點(中繼站)' });
            return `${lab} ${F(z.lo)}~${F(z.hi)}（中點/中繼站 ${F(z.mid)}、觸碰${z.n}次、距 ${pct((z.mid / last - 1) * 100)}）`; };
          const upT = zt(r.up, '上方壓力區', '#e040fb'), dnT = zt(r.dn, '下方支撐區', '#ba68c8');
          const tgt = r.up ? r.up.hi + (r.up.hi - r.up.lo) : null;
          notes.push(`區間撐壓互換 sweet規則版（做什麼用：前高前低密集處畫成區間色帶，突破後回測守住中點＝舊壓力變新支撐；原作者手畫選點主觀，本站規則代理非原版；看多久：${tfName}區間，60分看數日、日K看數週；目前狀態「${r.state}」，價格 ${F(last)}，${upT}，${dnT}${tgt ? `，等幅推估目標約 ${F(tgt)}` : ''}；對後續影響：回測守住才順勢、收破支撐區下緣 ${r.dn ? F(r.dn.lo) : '—'} 失效。回測分級△普通偏待驗證：台指日K回測守住20日驗證段n=17勝76%均+5.05%但選參段僅+0.27%輸基準；✗不行用法：突破當天追價（20日輸基準）、收破下緣做空（均-0.83%多反彈）。預設關、各指數各自保存、不進燈號）。`); } } }
    if (c.on.mtf) { if (!on('mtf')) notes.push(`多週期判讀：${lackTxt(avail(key, 'mtf'))}。`);
      else { const dirOf = tf => { const b = groupBars(daily, tf), cl = b.map(x => x.c), m20 = lastOf(sma(cl, 20)), m60 = lastOf(sma(cl, 60));
          const k = lastOf(kd(b)), m = macd(cl)[cl.length - 1];
          return `${tf === 'D' ? '日' : tf === 'W' ? '週' : '月'}線${m20 && cl[cl.length - 1] >= m20 ? '站上20均' : '在20均下'}${m60 ? (cl[cl.length - 1] >= m60 ? '、站上60均' : '、在60均下') : '、60均資料不足'}、KD ${k ? k.k.toFixed(0) : '—'}、MACD ${m.dif >= m.dea ? '多方' : '空方'}`; };
        notes.push(`多週期判讀（日/週/月合成）：${dirOf('D')}；${dirOf('W')}；${dirOf('M')}。三週期同向才順勢、衝突時縮小部位等確認。`); } }
    return { bars, lines, hlines, zones, markers, vlines, notes, subs, fut: Math.min(fut, 40) };
  }

  // 十字線（2026-12-22 使用者要求）：8指數+自選詳情圖滑鼠移動/手指橫拖吸附單根K棒讀值。
  // 2026-12-23 修「點K棒畫面往上移」：touch-action:none 不讓瀏覽器接管手勢（pan-y 時斜拖會被捲頁），
  // 改方向鎖：直滑手動捲 main、橫拖十字線；點按先鎖讀值框高度（少一行提示會縮高推圖），放開恢復。
  const crossState = {};
  function crossInfo(st, i) {
    const b = st.k[i], gi = st.off + i, prev = st.all[gi - 1];
    const chg = prev ? b.c - prev.c : b.c - b.o, pctv = prev && prev.c ? chg / prev.c * 100 : 0;
    const cls = chg >= 0 ? 'r' : 'g';
    const lineTxt = st.lines.map(l => { const v = l.arr[gi];
      return v == null || !isFinite(v) ? '' : `<span style="color:${l.col}">${l.label} ${fmt(v, st.dec)}</span>`; }).filter(Boolean).join('　');
    const subTxt = st.subs.filter(x => !x.volBars && x.seg).map(x => {
      const seg = x.raw ? x.seg : x.seg.slice(st.off, st.off + st.showN);
      const v = seg[i]; if (!v) return '';
      return x.series.map(([f, col]) => v[f] == null ? '' : `<span style="color:${col}">${x.label} ${v[f].toFixed(1)}</span>`).join('　');
    }).filter(Boolean).join('　');
    return `<b>${b.d}${b.live ? '（今日即時合成・未收盤）' : ''}</b>　開 ${fmt(b.o, st.dec)}　高 ${fmt(b.h, st.dec)}　低 ${fmt(b.l, st.dec)}　收 <b class="${cls}">${fmt(b.c, st.dec)}（${chg >= 0 ? '+' : ''}${fmt(chg, st.dec)}／${pctv >= 0 ? '+' : ''}${pctv.toFixed(2)}%）</b>`
      + (b.v ? `　量 ${fmt(b.v, 0)}` : '')
      + (lineTxt ? `<br>${lineTxt}` : '') + (subTxt ? `<br>${subTxt}` : '');
  }
  function bindCrosshair() {
    if (window.__mkCrossBound) return; window.__mkCrossBound = true;
    let touch = null;
    const locate = e => {
      const svg = e.target.closest?.('svg.mk-main-svg'); if (!svg) return null;
      const st = crossState[svg.dataset.mkCross]; if (!st) return null;
      const r = svg.getBoundingClientRect(); if (!r.width) return null;
      const vx = (e.clientX - r.left) / r.width * st.W, vy = (e.clientY - r.top) / r.height * st.H;
      const i = Math.max(0, Math.min(st.showN - 1, Math.floor(vx / ((st.W - st.padR) / st.slots))));
      return { svg, st, i, vy };
    };
    const show = e => {
      const L = locate(e); if (!L) return;
      const { svg, st, i, vy } = L;
      const g = svg.querySelector('.mk-cross'); if (!g) return;
      const x = (i + .5) * (st.W - st.padR) / st.slots;
      const yv = Math.max(st.padT, Math.min(st.H - st.padB, vy));
      const price = st.hi - (yv - st.padT) / (st.H - st.padT - st.padB) * (st.hi - st.lo);
      g.removeAttribute('hidden');
      const set = (sel, attrs) => { const el = g.querySelector(sel);
        for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v); };
      set('.mk-cv', { x1: x, x2: x });
      set('.mk-ch', { y1: yv, y2: yv });
      set('.mk-cdot', { cx: x, cy: st.padT + (st.hi - st.k[i].c) / ((st.hi - st.lo) || 1) * (st.H - st.padT - st.padB) });
      set('.mk-ctag', { y: yv - 10 });
      set('.mk-cprice', { y: yv + 4 });
      g.querySelector('.mk-cprice').textContent = fmt(price, st.dec);
      const info = svg.closest('.multik-chart')?.querySelector('[data-mk-cross-info]');
      if (info) { const h = crossInfo(st, i); if (info.innerHTML !== h) info.innerHTML = h; }
    };
    const hide = svg => {
      const st = crossState[svg?.dataset.mkCross]; if (!st) return;
      svg.querySelector('.mk-cross')?.setAttribute('hidden', '');
      const info = svg.closest('.multik-chart')?.querySelector('[data-mk-cross-info]');
      if (info) info.innerHTML = st.latestHtml;
    };
    document.addEventListener('pointermove', e => {
      if (e.pointerType === 'mouse') { show(e); return; }
      if (!touch || e.pointerId !== touch.id) return;
      const dx = e.clientX - touch.x, dy = e.clientY - touch.y;
      if (!touch.mode) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return; // 未定方向前不捲不換，避免抖動
        touch.mode = Math.abs(dy) > Math.abs(dx) * 1.2 ? 'scroll' : 'cross';
        if (touch.mode === 'scroll') hide(touch.svg); // 直滑＝捲頁，十字線收起、讀值回最新
      }
      e.preventDefault();
      if (touch.mode === 'scroll') { const v = document.getElementById('view'); if (v) v.scrollTop = touch.sy - dy; return; }
      show(e);
    }, { passive: false });
    document.addEventListener('pointerdown', e => {
      const svg = e.target.closest?.('svg.mk-main-svg'); if (!svg) return;
      if (e.pointerType === 'mouse') { show(e); return; }
      const info = svg.closest('.multik-chart')?.querySelector('[data-mk-cross-info]');
      if (info) info.style.minHeight = info.offsetHeight + 'px'; // 鎖高：換讀值少一行提示也不推圖
      touch = { id: e.pointerId, x: e.clientX, y: e.clientY, svg, mode: null,
        sy: document.getElementById('view')?.scrollTop || 0 };
      try { svg.setPointerCapture(e.pointerId) } catch (err) {}
      show(e); // 點按先顯示該根，橫拖跟著換，放開恢復最新
    });
    const end = e => {
      if (e.pointerType === 'mouse') return;
      if (touch && e.pointerId === touch.id) {
        hide(touch.svg);
        const info = touch.svg.closest('.multik-chart')?.querySelector('[data-mk-cross-info]');
        if (info) info.style.minHeight = '';
        touch = null;
      }
    };
    document.addEventListener('pointerup', end);
    document.addEventListener('pointercancel', end);
    document.addEventListener('pointerout', e => {
      if (e.pointerType !== 'mouse') return;
      const svg = e.target.closest?.('svg.mk-main-svg');
      if (svg && !svg.contains(e.relatedTarget)) hide(svg);
    });
  }

  // 主圖價格軸（B1 二次修復 2026-12-25）：只由「可視 K 棒」高低＋4% 邊距決定，
  // 任何指標線/水平線/斐波延伸目標/色帶都不撐軸（圖外水平線只在軸邊標箭頭、
  // 圖外色帶裁到軸邊、圖外線段不畫）。上一版「指標最多撐 12%」在 240 根可視
  // span 很大（台指期 28,705–50,194）時 12%＝2,579 點，斐波 1.618 遠目標
  // 26,150 剛好落在 capLo 26,126 之內被納入，軸底被拉到 26,150、大片空白，
  // 拉回 240 根也還原不了——所以改成指標完全不參與軸計算。
  const axisRange = bars => {
    let hi = -Infinity, lo = Infinity;
    for (const b of bars) { if (isFinite(b.h)) hi = Math.max(hi, b.h); if (isFinite(b.l)) lo = Math.min(lo, b.l); }
    if (!isFinite(hi) || !isFinite(lo)) return { hi: 1, lo: 0 };
    const pad = (hi - lo) * .04 || Math.max(Math.abs(hi) * .01, 1);
    return { hi: hi + pad, lo: lo - pad };
  };
  // 可視窗＋x 座標（B1 三次修復 2026-12-25）：抽成純函式統一計算，
  // 初始渲染與拉條重繪走同一條路，不可各算各的。showN/off 一律夾在
  // [1,total]/[0,total-showN]；未來投影 fut 最多佔可視根數 1/5（且≤40），
  // K 棒至少填滿繪圖寬 83%，不可被投影區擠到左邊、右下大片空白；
  // 往前看（off>0）不留投影。wantN=0 表示全部。
  const chartLayout = (total, wantN, wantOff, futIn, W = 720, padR = 86) => {
    const N = Math.max(0, Math.floor(total) || 0);
    const showN = !wantN ? N : Math.min(Math.max(Math.floor(wantN) || 1, 1), Math.max(N, 1));
    const off = Math.max(0, Math.min(Math.floor(wantOff) || 0, Math.max(0, N - showN)));
    const end = N - off, start = end - showN;
    const fut = off ? 0 : Math.max(0, Math.min(Math.floor(futIn) || 0, 40, Math.floor(showN / 5)));
    const slots = Math.max(1, showN + fut), plotW = W - padR;
    const x = i => (i + .5) * plotW / slots;
    const bw = Math.max(1, plotW / slots * .65);
    return { N, showN, off, start, end, fut, slots, plotW, x, bw };
  };
  // 圖上文字標籤寬度實估（中文≈字級、英數≈0.58字級）
  const labelWidth = (txt, fs) => [...String(txt)].reduce((a, ch) => a + (ch.charCodeAt(0) < 128 ? fs * 0.58 : fs), 0);
  // 統一標籤避讓（2026-12-31 第二批）：色帶/時間窗/右軸/事件標記共用 placed 清單。
  // 舊版事件標籤只試上下各 52px 共 9 列，貼圖頂的標籤向上列全出界、實際只剩 5 列，
  // 右上擠第 6 個就 fallback 壓字；右軸 BOS 等標籤又走另一套、未進避讓清單。
  // 本函式在整個繪圖區搜尋（y 逐列 13px、x 逐 32px 橫移），依離錨點距離排序取
  // 第一個不重疊位置；真的塞不下才 hidden（呼叫端把文字收進圖下圖例，不壓字）。
  // items: [{x:希望中心x, y:希望baseline, w:寬}]；placed: 已佔位 [{x,y,w}]（會被追加）；
  // box: {x0,x1,y0,y1,rowH}。回傳與 items 對齊的 [{x,y,hidden}]。
  const placeChartLabels = (items, placed, box) => {
    const rowH = box.rowH || 13;
    const hit = (x, y, w) => placed.some(q => Math.abs(q.x - x) < (w + q.w) / 2 + 4 && Math.abs(q.y - y) < rowH);
    return items.map(it => {
      const w = Math.min(it.w, box.x1 - box.x0);
      const clampX = x => Math.max(box.x0 + w / 2, Math.min(box.x1 - w / 2, x));
      const xs = new Set([clampX(it.x)]);
      for (let d = 32; d <= box.x1 - box.x0; d += 32) { xs.add(clampX(it.x - d)); xs.add(clampX(it.x + d)); }
      const ys = new Set();
      const yBase = Math.max(box.y0, Math.min(box.y1, it.y));
      for (let k = 0; k * rowH <= box.y1 - box.y0 + rowH; k++) {
        if (yBase - k * rowH >= box.y0) ys.add(yBase - k * rowH);
        if (yBase + k * rowH <= box.y1) ys.add(yBase + k * rowH);
      }
      const cands = [];
      for (const x of xs) for (const y of ys)
        cands.push({ x, y, cost: Math.abs(y - it.y) + Math.abs(x - it.x) * 0.6 + (y > it.y ? 2 : 0) });
      cands.sort((a, b) => a.cost - b.cost);
      for (const c of cands) if (!hit(c.x, c.y, w)) { placed.push({ x: c.x, y: c.y, w }); return { x: c.x, y: c.y, hidden: false }; }
      return { x: clampX(it.x), y: yBase, hidden: true };
    });
  };
  if (typeof window !== 'undefined') window.__txoMultikAxis = { axisRange, chartLayout, labelWidth, placeChartLabels };

  function chart(key, barsIn, detail = false) {
    const c = cfg(key);
    if (!detail) { // 列表小圖：只畫基本均線/布林/KD/MACD，不擠
      const saveOn = c.on, saveMa = c.ma, saveTf = c.tf, saveN = c.n;
      c.on = { bb: saveOn.bb, kd: saveOn.kd, macd: saveOn.macd }; c.ma = saveMa.filter(p => [5, 10, 20, 60, 120, 240].includes(p)); c.tf = 'D'; c.n = 120;
      const r = chart(key, barsIn, true);
      c.on = saveOn; c.ma = saveMa; c.tf = saveTf; c.n = saveN; return r;
    }
    const A = analyze(key), all = A.bars, N = all.length;
    if (!N) return '<p class="multik-sub">資料暫缺</p>';
    const W = 720, H = 300, padR = 86, padT = 8, padB = 20, dec = decOf(key);
    const L = chartLayout(N, c.n, c.off, A.fut, W, padR);
    c.off = L.off;
    const showN = L.showN, off = L.start, k = all.slice(L.start, L.end), fut = L.fut, slots = L.slots;
    // 軸只看可視K棒（axisRange），指標/斐波遠目標/色帶不撐軸（B1二次修復，見 axisRange 註解）
    const { hi, lo } = axisRange(k);
    const span = (hi - lo) || 1, X = L.x, Y = v => padT + (hi - v) / span * (H - padT - padB);
    const bw = L.bw;
    // svg 尺寸寫 inline，不只靠注入的 stylesheet：CSS 若被頁面重繪洗掉/未套用，
    // 無 width/height 的 svg 會縮成預設 300x150 貼左上角、右下大片空白（B1三次修復）
    let g = `<svg class="mk-main-svg" data-mk-cross="${key}" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" preserveAspectRatio="xMidYMid meet" style="display:block;width:100%;height:auto;max-width:100%" role="img" aria-label="K線圖（滑鼠移動或手指橫拖看單根K棒）">`;
    // 已佔位標籤（色帶/時間窗/右軸/事件標記共用避讓，2026-12-31 第二批統一）
    const placedLabels = [], hiddenLabels = [];
    const labelW = labelWidth;
    const rightLabels = []; // 右軸標籤：刻度＋水平線標籤（BOS前20高/低等）先算好位置
    for (const v of [hi, (hi + lo) / 2, lo]) {
      g += `<line x1="0" x2="${W - padR}" y1="${Y(v)}" y2="${Y(v)}" stroke="#ffffff22"/>`;
      rightLabels.push({ y: Y(v) + 4, txt: fmt(v, dec), col: '#cbb', fs: 13, pri: 3 });
    }
    A.hlines.forEach(h => {
      if (h.p < lo || h.p > hi) // 圖外目標只在軸邊標箭頭+文字，不撐開座標
        rightLabels.push({ y: h.p > hi ? padT + 10 : H - padB - 2,
          txt: (h.p > hi ? '↑' : '↓') + h.label + '（圖外）', col: h.col, fs: 11.5, pri: h.label.startsWith('BOS') ? 2 : 1 });
      else rightLabels.push({ y: Y(h.p) + 4, txt: h.label, col: h.col, fs: 11.5, pri: h.label.startsWith('BOS') ? 2 : 1 });
    });
    // 右軸容量上限：超過可排列數時先收起低優先且最擠的標籤（進圖下圖例），
    // 不可硬壓間距到 13px 以下互相壓字（舊版反向夾邊會把間距壓回去）
    const maxRightRows = Math.floor((H - padB - 11) / 13) + 1;
    while (rightLabels.length > maxRightRows) {
      let drop = -1, dropGap = Infinity;
      rightLabels.forEach((l, i) => {
        if (l.pri >= 3) return;
        const gap = Math.min(...rightLabels.filter((q, j) => j !== i).map(q => Math.abs(q.y - l.y)));
        if (l.pri < (rightLabels[drop]?.pri ?? 99) || (l.pri === rightLabels[drop]?.pri && gap < dropGap)) { drop = i; dropGap = gap; }
      });
      if (drop < 0) break;
      hiddenLabels.push(rightLabels.splice(drop, 1)[0].txt);
    }
    rightLabels.sort((a, b) => a.y - b.y);
    for (let i = 1; i < rightLabels.length; i++)
      if (rightLabels[i].y - rightLabels[i - 1].y < 13) rightLabels[i].y = rightLabels[i - 1].y + 13;
    for (let i = rightLabels.length - 1; i >= 0; i--) {
      rightLabels[i].y = Math.min(rightLabels[i].y, H - padB);
      if (i && rightLabels[i].y - rightLabels[i - 1].y < 13) rightLabels[i - 1].y = rightLabels[i].y - 13;
    }
    rightLabels.forEach(l => { // 右軸標籤依長度縮字，不超出SVG右緣被截斷（B9）；並登記佔位
      const wEst = [...l.txt].reduce((a, ch) => a + (ch.charCodeAt(0) < 128 ? .55 : 1), 0);
      l.fs = Math.max(8, Math.min(l.fs, (padR - 6) / Math.max(wEst, 1)));
      l.w = labelW(l.txt, l.fs);
      placedLabels.push({ x: W - padR + 4 + l.w / 2, y: Math.max(11, l.y), w: l.w });
    });
    let zoneLabelY = -99;
    A.zones.forEach(z => { const y1 = Y(Math.min(z.hi, hi)), y2 = Y(Math.max(z.lo, lo));
      if (y2 > y1) g += `<rect x="0" y="${y1}" width="${W - padR}" height="${Math.max(2, y2 - y1)}" fill="${z.col}" opacity="${z.opacity ?? 0.13}"/>`
        + (z.strong ? `<rect x="0" y="${y1}" width="${W - padR}" height="${Math.max(2, y2 - y1)}" fill="none" stroke="${z.col}" stroke-width="2.5"/>` : '')
        + (y2 - y1 >= 16 ? (() => { const ly = Math.max(Math.min(y2 - 4, y1 + 17), zoneLabelY + 16); zoneLabelY = ly;
            if (ly > y2 + 12) return '';
            const txt = z.label.length > 34 ? z.label.slice(0, 34) + '…' : z.label, w = labelW(txt, 13);
            placedLabels.push({ x: 6 + w / 2, y: ly, w });
            return `<text x="6" y="${ly}" font-size="13" font-weight="800" fill="${z.col}" stroke="#00000088" stroke-width="0.6">${txt}</text>`; })() : ''); });
    // 時間窗標籤走統一避讓（舊版只循環 3 列、x 夾 60px 會溢進右軸壓 BOS 標籤）
    const visVlines = A.vlines.map(v => ({ ...v, i: v.i - off })).filter(v => v.i >= 0 && v.i < slots);
    const vPlaced = placeChartLabels(
      visVlines.map(v => ({ x: X(v.i) + 2 + labelW(v.label, 11) / 2, y: padT + 12, w: labelW(v.label, 11) })),
      placedLabels, { x0: 4, x1: W - padR - 4, y0: 11, y1: H - padB - 2 });
    visVlines.forEach((v, j) => { const p = vPlaced[j];
      g += `<line x1="${X(v.i)}" x2="${X(v.i)}" y1="${padT}" y2="${H - padB}" stroke="${v.col}" stroke-dasharray="4 3" opacity=".7"/>`
        + (p.hidden ? (hiddenLabels.push(v.label), '') : `<text x="${p.x - labelW(v.label, 11) / 2}" y="${p.y}" font-size="11" fill="${v.col}">${v.label}</text>`); });
    k.forEach((b, i) => { const col = b.c >= b.o ? '#ff4d4f' : '#35d07f';
      g += `<line x1="${X(i)}" x2="${X(i)}" y1="${Y(b.h)}" y2="${Y(b.l)}" stroke="${col}"/><rect x="${X(i) - bw / 2}" y="${Y(Math.max(b.o, b.c))}" width="${bw}" height="${Math.max(1, Math.abs(Y(b.o) - Y(b.c)))}" fill="${col}"><title>${b.d} 開${fmt(b.o, dec)} 高${fmt(b.h, dec)} 低${fmt(b.l, dec)} 收${fmt(b.c, dec)}</title></rect>`; });
    // 指標線超出軸範圍的線段直接斷開不畫，不可夾到軸邊畫成假水平線（B1二次修復）
    const line = (arr, col, dash = '') => { let out = '', run = [];
      const flush = () => { if (run.length > 1) out += `<polyline points="${run.join(' ')}" fill="none" stroke="${col}" stroke-width="1.6" ${dash}/>`; run = []; };
      arr.forEach((v, i) => { if (v == null || !isFinite(v) || v < lo || v > hi) flush();
        else run.push(`${X(i).toFixed(1)},${Y(v).toFixed(1)}`); });
      flush(); return out; };
    A.lines.forEach(l => { g += line(l.arr.slice(off, off + slots), l.col, l.dash || ''); });
    A.hlines.forEach(h => { if (h.p >= lo && h.p <= hi) // 圖外水平線只留右軸箭頭標籤（已登記避讓）
      g += `<line x1="0" x2="${W - padR}" y1="${Y(h.p)}" y2="${Y(h.p)}" stroke="${h.col}" stroke-dasharray="6 3" opacity=".85"/>`; });
    rightLabels.forEach(l => {
      g += `<text x="${W - padR + 4}" y="${Math.max(11, l.y)}" font-size="${l.fs.toFixed(1)}" fill="${l.col}">${l.txt}</text>`; });
    // 事件標記（PA/掃盤/背離）：同根同價的短標籤先合併（HH・掃高只佔一列），
    // 再依優先序（背離>掃盤>結構、越新越先）批次走統一避讓；塞不下的收進圖例。
    const visMarkers = [];
    const mergeMap = new Map();
    for (const m of A.markers) { const i = m.i - off;
      if (i < 0 || i >= showN || m.p < lo || m.p > hi) continue;
      const mm = { ...m, i };
      if (mm.label && !mm.label.includes('背離')) {
        const key2 = i + '|' + mm.p;
        const prev = mergeMap.get(key2);
        if (prev) { if (!prev.label.split('・').includes(mm.label)) prev.label += '・' + mm.label;
          prev.txt += '；' + mm.txt; continue; }
        mergeMap.set(key2, mm);
      }
      visMarkers.push(mm);
    }
    const mPri = m => !m.label ? 0 : m.label.includes('背離') ? 3 : /掃[高低]/.test(m.label) ? 2 : 1;
    const labeled = visMarkers.filter(m => m.label)
      .sort((a, b) => mPri(b) - mPri(a) || b.i - a.i);
    const mPlaced = placeChartLabels(
      labeled.map(m => ({ x: X(m.i), y: Math.max(11, Y(m.p) - 6), w: labelW(m.label, 11) })),
      placedLabels, { x0: 4, x1: W - padR - 4, y0: 11, y1: H - padB - 2 });
    labeled.forEach((m, j) => { m._place = mPlaced[j];
      if (mPlaced[j].hidden) hiddenLabels.push(m.label); });
    visMarkers.forEach(m => {
      g += `<circle cx="${X(m.i)}" cy="${Y(m.p)}" r="3.5" fill="${m.col}"><title>${m.txt} ${all[off + m.i].d}</title></circle>`
        + (m.label && !m._place.hidden ? `<text x="${m._place.x}" y="${m._place.y}" font-size="11" font-weight="700" fill="${m.col}" text-anchor="middle" stroke="#00000088" stroke-width="0.5">${m.label}</text>` : ''); });
    // 圖例（已開且畫得出的線）
    const legend = A.lines.filter(l => l.arr.slice(off, off + showN).some(v => v != null)).map(l => `<span style="color:${l.col}">━ ${l.label}</span>`).join(' ');
    g += `<g class="mk-cross" hidden pointer-events="none"><line class="mk-cv" y1="${padT}" y2="${H - padB}" stroke="#ffffff88" stroke-dasharray="4 3"/><line class="mk-ch" x1="0" x2="${W - padR}" stroke="#ffffff55" stroke-dasharray="4 3"/><circle class="mk-cdot" r="4" fill="none" stroke="#f5c518" stroke-width="2"/><rect class="mk-ctag" x="${W - padR + 1}" width="${padR - 2}" height="20" rx="3" fill="#f5c518"/><text class="mk-cprice" x="${W - padR + 4}" font-size="13" font-weight="800" fill="#1a1300"></text></g>`;
    // 日期標籤用完整 YYYY-MM-DD（舊版 slice(2) 的「25-12-30」易誤讀），
    // 右標籤錨在繪圖區右緣，不因未來投影 slots 停在圖中間（B1三次修復）
    g += `<text x="0" y="${H - 4}" font-size="12" fill="#cbb">${k[0].d.slice(0, 10)}</text><text x="${W - padR}" y="${H - 4}" font-size="12" fill="#cbb" text-anchor="end">${k[k.length - 1].d.slice(0, 10)}${fut ? ' →未來投影' : ''}</text></svg>`;
    crossState[key] = { k, all, off, showN, slots, W, H, padR, padT, padB, hi, lo, dec, lines: A.lines, subs: A.subs };
    crossState[key].latestHtml = crossInfo(crossState[key], showN - 1)
      + '<br><span class="multik-sub">十字線：滑鼠移上圖、或手指在圖上橫拖，看單根K棒；放開/移開恢復最新。</span>';
    g = `<div class="mk-cross-info" data-mk-cross-info>${crossState[key].latestHtml}</div>` + g;
    bindCrosshair();
    if (legend) g += `<div class="multik-legend">${legend}</div>`;
    if (hiddenLabels.length) g += `<div class="multik-legend">圖上標籤太擠，已收起 ${hiddenLabels.length} 個避免壓字：${[...new Set(hiddenLabels)].map(t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;')).join('、')}（事件圓點仍在圖上，判讀見下方說明）</div>`;
    for (const s of A.subs) {
      if (s.volBars) { const vb = k.some(b => b.v > 0) ? k : s.volBars, mx = Math.max(...vb.map(b => b.v || 0), 1);
        let vg = `<svg viewBox="0 0 ${W} 70" width="${W}" height="70" preserveAspectRatio="xMidYMid meet" style="display:block;width:100%;height:auto;max-width:100%" role="img" aria-label="成交量">`;
        vb.forEach((b, i) => { const x = (i + .5) * (W - padR) / vb.length, h = (b.v || 0) / mx * 54;
          vg += `<rect x="${x - bw / 2}" y="${58 - h}" width="${bw}" height="${Math.max(1, h)}" fill="${b.c >= b.o ? '#ff4d4f' : '#35d07f'}" opacity=".6"/>`; });
        g += vg + `<text x="${W - padR + 4}" y="16" font-size="13" fill="#cbb">成交量</text></svg>`; continue; }
      const seg = s.raw ? s.seg : s.seg.slice(off, off + showN);
      g += subPanel(seg, s.series, s.lo, s.hi, s.label, s.hist ? (s.raw ? s.hist : s.hist.slice(off, off + showN)) : null);
    }
    return g;
  }

  function subPanel(seg, series, lo, hi, label, hist) {
    const W = 720, H = 90, padR = 86;
    const X = i => (i + .5) * (W - padR) / Math.max(seg.length, 1);
    const Y = v => 5 + (hi - v) / ((hi - lo) || 1) * (H - 16);
    let g = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" preserveAspectRatio="xMidYMid meet" style="display:block;width:100%;height:auto;max-width:100%" role="img" aria-label="${label}">`;
    if (lo < 0) g += `<line x1="0" x2="${W - padR}" y1="${Y(0)}" y2="${Y(0)}" stroke="#ffffff33"/>`;
    if (hist) hist.forEach((v, i) => { g += `<rect x="${X(i) - 1.5}" y="${Y(Math.max(0, v))}" width="3" height="${Math.max(1, Math.abs(Y(v) - Y(0)))}" fill="${v >= 0 ? '#ff4d4f' : '#35d07f'}" opacity=".6"/>`; });
    for (const [field, col] of series) {
      const pts = seg.map((v, i) => v == null || v[field] == null ? null : `${X(i).toFixed(1)},${Y(v[field]).toFixed(1)}`).filter(Boolean);
      if (pts.length > 1) g += `<polyline points="${pts.join(' ')}" fill="none" stroke="${col}" stroke-width="1.5"/>`;
    }
    const last = lastOf(seg);
    g += `<text x="${W - padR + 4}" y="16" font-size="13" fill="#cbb">${label}</text>`
      + (last ? series.map(([f, col], j) => `<text x="${W - padR + 4}" y="${34 + j * 16}" font-size="13" fill="${col}">${last[f] == null ? '—' : last[f].toFixed(1)}</text>`).join('') : '')
      + '</svg>';
    return g;
  }

  // 白話判讀：已開指標逐項判讀；資料不足逐項明說需幾根目前幾根
  function reading(key, bars, detail = false) {
    const all = bars || [];
    if (!detail) {
      if (all.length < 20) return `日K 只有 ${all.length} 根，技術分析資料不足、累積中（至少 20 根才判讀均線/KD）；點進詳情可看每一項需要幾根。`;
      const closes = all.map(b => b.c), last = closes[closes.length - 1], dec = decOf(key), parts = [];
      for (const p of [20, 60]) { const m = lastOf(sma(closes, p));
        if (m != null) parts.push(`${p}日線 ${fmt(m, dec)}，價格在${last >= m ? '<b class="r">上面</b>' : '<b class="g">下面</b>'}`); }
      const kdv = lastOf(kd(all)); if (kdv) parts.push(`KD K=${kdv.k.toFixed(0)} D=${kdv.d.toFixed(0)}`);
      const mv = macd(closes)[closes.length - 1]; if (mv) parts.push(`MACD ${mv.dif >= mv.dea ? '<b class="r">多方</b>' : '<b class="g">空方</b>'}`);
      return parts.join('；') + '。';
    }
    const A = analyze(key);
    if (!A.notes.length) return '尚未開啟任何指標：在上方開關區點選（均線／型態／時間窗／下方指標區／量價），這裡會逐項白話判讀；資料不足的項目會標明需幾根、目前幾根。';
    return A.notes.map(n => `<div class="multik-note">• ${n}</div>`).join('')
      + '<div class="multik-note" style="opacity:.75">以上是狀態判讀、不是買賣建議，也不改法人選擇權燈號。代理版指標（618/飛鳥/HTF）原公式未公開，已標明。</div>';
  }

  // 拉條縮放＋往前看（原台指期主圖功能，2026-12-21 使用者要求加進全部清單標的詳情）
  function zoomBar(key) {
    const c = cfg(key), total = barsForTf(key, c.tf).length;
    if (total < 21) return `<p class="multik-sub">目前週期只有 ${total} 根，拉條縮放需 21 根以上，累積中。</p>`;
    const showN = c.n === 0 ? total : Math.min(Math.max(c.n, 20), total);
    const maxOff = total - showN, off = Math.max(0, Math.min(c.off || 0, maxOff));
    return `<div class="multik-zoom"><span class="mz-lab">拉條縮放</span>`
      + `<input type="range" data-mk-zoom="${key}" min="20" max="${total}" step="1" value="${showN}" aria-label="拉條縮放K線顯示根數">`
      + `<span class="mz-val" data-mk-zoom-val="${key}">顯示 ${showN}／${total} 根</span></div>`
      + (maxOff > 0 ? `<div class="multik-zoom"><span class="mz-lab">往前看</span>`
        + `<input type="range" data-mk-off="${key}" min="0" max="${maxOff}" step="1" value="${maxOff - off}" aria-label="往前看歷史K線">`
        + `<button type="button" data-mk-last="${key}">回到最新</button></div>` : '');
  }

  function taBar(key) {
    const c = cfg(key), daily = dailyOf(key);
    const btn = (what, label, onState, col, a) => `<button type="button" data-mk-ta="${key}:${what}" class="${onState ? 'on' : ''}${a && !a.ok ? ' lack' : ''}" ${col ? `style="border-left:4px solid ${col}"` : ''} title="${a && !a.ok ? lackTxt(a) : label}">${label}・目前${onState ? '開・按了關' : '關・按了開'}${a && !a.ok ? `<small>需${a.need}/目前${a.have}${a.unit}</small>` : ''}</button>`;
    const mBars = minuteOf(key), mErr = minuteErr(key);
    const tfBtns = [['5', '5分'], ['15', '15分'], ['30', '30分'], ['60', '60分'], ['120', '120分'], ['180', '180分']]
      .map(([v, t]) => `<button type="button" data-mk-tf="${key}:${v}" class="${c.tf === v ? 'on' : ''}${mBars.length ? '' : ' lack'}" title="${mBars.length ? '群益1分K合成' : (mErr || '後端分K載入中（需後端連上群益）')}">${t}${mBars.length ? '' : `<small>${mErr === NOBE ? '需連後端' : mErr ? '抓不到' : '載入中'}</small>`}</button>`).join('')
      + [['D', '日K'], ['W', '週K'], ['M', '月K']].map(([v, t]) =>
        `<button type="button" data-mk-tf="${key}:${v}" class="${c.tf === v ? 'on' : ''}">${t}</button>`).join('');
    const nBtns = [[60, '60根'], [120, '120根'], [240, '240根'], [0, '全部']].map(([v, t]) =>
      `<button type="button" data-mk-n="${key}:${v}" class="${c.n === v ? 'on' : ''}">${t}</button>`).join('');
    const fibOn = [13, 34, 55, 89].every(p => c.ma.includes(p));
    const maBtns = `<button type="button" data-mk-fib="${key}" class="${fibOn ? 'on' : ''}" style="border-left:4px solid #00e676">費波那契均線 13/34/55/89（目前${fibOn ? '開・按了關' : '關・按了開'}）</button>`
      + ALLMA.map(p => btn('ma' + p, MALAB[p] || p + '均線', c.ma.includes(p), MACOL2[p], avail(key, 'ma' + p))).join('')
      + btn('cost', '20成本線', c.on.cost, '#ff1ab2', avail(key, 'cost'));
    const groups = INDGROUPS.map(([gname, ids]) =>
      `<div class="multik-group"><span class="multik-gname">${gname}</span><div class="multik-ta">`
      + ids.map(id => { const [, label, , col] = indOf(id); return btn(id, label, c.on[id], col, avail(key, id)); }).join('')
      + `<button type="button" data-mk-clear="${key}:${ids.join(',')}">清除本組</button></div></div>`).join('');
    return `<div class="multik-settings" role="group" aria-label="指標設定（每張主圖同一套）">
<p class="multik-sub"><b>作用範圍：</b>這裡的開關只影響「${data?.items[key]?.label || key} 詳情」這張主圖與下方判讀；②K線頁上方設定區是台指期判讀卡的開關，兩邊互不影響、不要混著調（例外：②頁「組合測試1」會同時改兩邊開關，維加斯/斐波/PA等非組合項暫時關閉，再按一次回復）。</p>
<div class="multik-group"><span class="multik-gname">週期（分K由群益1分K合成、日/週/月由日K合成）</span><div class="multik-ta">${tfBtns}</div></div>
${HAS_NIGHT.includes(key) ? `<div class="multik-group"><span class="multik-gname">盤別（夜盤K獨立合成：15:00–隔日05:00算一根日K）</span><div class="multik-ta">${[['day','日盤'],['night','夜盤'],['all','全盤']].map(([v,t]) => `<button type="button" data-mk-session="${key}:${v}" class="${(c.session||'all')===v?'on':''}">${t}</button>`).join('')}</div><p class="multik-sub">目前看${c.session==='night'?'夜盤：只顯示夜盤時段的K棒，夜盤日K由夜盤分K即時合成':c.session==='day'?'日盤：分K涵蓋期間只用08:45–13:45合成、更早為公開日K（台指期公開日K本身即日盤）':(key==='tx'&&nightDaily(key).length?`全盤：日盤+夜盤合併（夜盤涵蓋 ${nightDaily(key)[0].d}～${nightDaily(key).at(-1).d}，之前只有日盤）`:'全盤：目前只有日盤（夜盤分K未載入）')}。切換後所有週期（分K/日/週/月）都跟著盤別走。</p></div>` : ''}
<div class="multik-group"><span class="multik-gname">顯示根數（目前週期共 ${barsForTf(key, c.tf).length} 根、日K共 ${daily.length} 根、1分K共 ${minuteOf(key).length} 根）</span><div class="multik-ta">${nBtns}</div></div>
<div class="multik-group"><span class="multik-gname">均線（含斐波那契13/34/55/89、50/200、87/284、43MA、飛鳥36/60/250）</span><div class="multik-ta">${maBtns}<button type="button" data-mk-clear="${key}:ma">清除均線</button></div></div>
${groups}
<div class="multik-group"><span class="multik-gname">維加斯+斐波+PA 一鍵組合（觀察・不進燈號）／斐波波段手動覆寫</span>
<div class="multik-ta"><button type="button" data-mk-vpall="${key}" class="${c.on.vegas && c.on.fibo && c.on.pa && c.on.fibozone === true ? 'on' : ''}" style="border-left:4px solid #00e5ff">維加斯+斐波+PA（目前${c.on.vegas && c.on.fibo && c.on.pa && c.on.fibozone === true ? '開・按了關' : '關・按了開'}）</button>
<input type="text" inputmode="decimal" data-mk-vphi="${key}" value="${c.vpHi || ''}" placeholder="斐波波段高" aria-label="斐波波段高" style="min-height:42px;flex:1;min-width:0;font-size:16px;padding:6px 10px;background:#151012;border:1px solid var(--line,#4a3a3a);border-radius:8px;color:var(--ink,#f2e9e9)">
<input type="text" inputmode="decimal" data-mk-vplo="${key}" value="${c.vpLo || ''}" placeholder="斐波波段低" aria-label="斐波波段低" style="min-height:42px;flex:1;min-width:0;font-size:16px;padding:6px 10px;background:#151012;border:1px solid var(--line,#4a3a3a);border-radius:8px;color:var(--ink,#f2e9e9)">
<button type="button" data-mk-vpsave="${key}">儲存波段</button><button type="button" data-mk-vpclear="${key}">回自動波段</button></div>
<p class="multik-sub">四項（維加斯/斐波線/斐波色帶/PA）預設關閉、每個指數各自保存；目前這台裝置此指數：維加斯${c.on.vegas ? '開' : '關'}、斐波線${c.on.fibo ? '開' : '關'}、斐波色帶${c.on.fibozone === true ? '開' : '關'}、PA${c.on.pa ? '開' : '關'}（開過會記住，不是預設開啟）。切換上方週期（日K/60分等）隧道與PA就跟著該週期算，意義不同（日K約7個月格局、60分約6天波段）。斐波留空用依週期自動錨點（5分60根/15・30分40根/60分60根/日20日/週20週/月12月，2026-12-22優化），填高低價按儲存就覆寫。</p></div>
<div class="multik-group"><span class="multik-gname">手動關鍵價位（逗號分隔，存本機；留空用自動支撐壓力）</span>
<div class="multik-ta"><input type="text" inputmode="decimal" data-mk-levels="${key}" value="${String(c.levels || '').replace(/"/g, '')}" placeholder="例如 39300, 38500" style="min-height:42px;flex:1;min-width:0;font-size:16px;padding:6px 10px;background:#151012;border:1px solid var(--line,#4a3a3a);border-radius:8px;color:var(--ink,#f2e9e9)"><button type="button" data-mk-levels-save="${key}">儲存關鍵價位</button></div></div>
<p class="multik-sub">每個商品的開關各自存這台裝置。按鈕下方小字＝資料不足（需幾根／目前幾根），累積夠了會自動能算，不硬算。燈號邏輯不變、不用重開後端。</p></div>`;
  }


  // 台北時間與盤別：盤前/收盤誠實標示，不讓國內四項看起來凍結
  const tpNow = () => new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Taipei' }));
  const tpClock = () => { const d = tpNow(); return [d.getHours(), d.getMinutes(), d.getSeconds()].map(x => String(x).padStart(2, '0')).join(':'); };
  function sessionOf(key) {
    const d = tpNow(), mins = d.getHours() * 60 + d.getMinutes(), dow = d.getDay();
    if (typeof twIsHoliday === 'function' && twIsHoliday(tpToday())) {
      // 休市日不可寫「未開盤・約08:55開盤」；台指期前一交易日夜盤到凌晨05:00仍算夜盤
      const prev = new Date(Date.parse(tpToday() + 'T00:00:00Z') - 864e5).toISOString().slice(0, 10);
      if (key === 'tx' && mins < 300 && twIsTradingDay(prev)) return { open: true, label: '夜盤交易中（15:00–05:00）' };
      if (!['taiex', 'tpex', 'twvix', 'tx'].includes(key) && !isWatch(key)) return { open: true, label: '海外即時' };
      return { open: false, label: `休市・下一交易日 ${twMD(twNextTradingDay(tpToday()))}，顯示上一交易日收盤`, next: '下一交易日開盤自動切即時' };
    }
    if (dow === 0 || dow === 6) return { open: false, label: '週末未開盤・顯示上一交易日收盤', next: '下個交易日開盤自動切即時' };
    if (key === 'tx') {
      if (mins >= 525 && mins < 825) return { open: true, label: '早盤交易中（08:45–13:45）' };
      if (mins >= 900 || mins < 300) return { open: true, label: '夜盤交易中（15:00–05:00）' };
      return { open: false, label: mins < 525 ? '夜盤已收盤・早盤 08:45 開盤' : '早盤已收盤・夜盤 15:00 開盤', next: '開盤自動切即時' };
    }
    if (['taiex', 'tpex', 'twvix'].includes(key) || isWatch(key)) {
      const openM = isWatch(key) ? 540 : 535, closeM = isWatch(key) ? 810 : 830; // 個股09:00-13:30、指數約08:55-13:50
      if (mins >= openM && mins <= closeM) return { open: true, label: isWatch(key) ? '交易中（09:00–13:30）' : '盤中（約08:55–13:50）' };
      return { open: false, label: mins < openM ? `未開盤・顯示昨收，${isWatch(key) ? '09:00' : '約08:55'} 開盤` : '已收盤・顯示今日收盤', next: '開盤自動切即時' };
    }
    if (key === 'ftse') { // SGX 富台：日盤08:45-13:50、夜盤15:00-隔日05:15，清晨05:15-08:45休市不可稱盤中（2026-12-30）
      if ((mins >= 525 && mins < 830) || mins >= 900 || mins < 315) return { open: true, label: '海外交易中' };
      return { open: false, label: '夜盤已收盤・08:45 開盤', next: '開盤自動切即時' };
    }
    if (key === 'msci') { // HKEX 摩台：日盤08:45-16:30、夜盤17:15-隔日03:00
      if ((mins >= 525 && mins < 990) || mins >= 1035 || mins < 180) return { open: true, label: '海外交易中' };
      return { open: false, label: mins < 525 ? '夜盤已收盤・08:45 開盤' : '日盤已收盤・17:15 夜盤', next: '開盤自動切即時' };
    }
    return { open: true, label: '海外即時' };
  }
  const sessionNote = () => {
    const tx = sessionOf('tx'), tw = sessionOf('taiex');
    return `現在台北 ${tpClock()}・國內指數：${tw.label}・自選個股：${sessionOf('s2330').label}・台指期：${tx.label}・海外（富台/摩台/美元台幣）${(liveOf('ftse') || liveOf('msci') || liveOf('usdtwd')) ? '即時跳動中' : '目前無即時價，顯示延遲快照並標日期'}${liveOf('dxy') ? '' : '・美元指數目前無即時價，顯示延遲日K並標日期'}。國內價格不動是還沒開盤/已收盤，不是凍結；開盤後自動切即時、每2秒更新。`;
  };
  // 加權取最新（2026-12-23）：multik 管線凌晨跑時證交所 OpenAPI 未更新、Yahoo 收盤 null，
  // 清單停在前一日；market.json 已有較新收盤時補一根「收盤補齊」K（OHLC 待官方、明標），
  // 清單/詳情/判讀都用最新收盤，不可只改靜態值。
  function mergeTaiexLatest() {
    const it = data?.items?.taiex, mk = (typeof S !== 'undefined' && S.market) || null;
    const tl = mk?.taiex?.[mk.taiex.length - 1];
    if (!it?.bars?.length || !tl?.d || !(tl.v > 0)) return;
    const last = it.bars[it.bars.length - 1];
    if (tl.d <= last.d) return;
    it.bars = [...it.bars, { d: tl.d, o: tl.v, h: tl.v, l: tl.v, c: tl.v, v: 0, closeOnly: true }];
    const prev = it.bars[it.bars.length - 2];
    it.last = tl.v; it.date = tl.d;
    it.chg = prev ? +(tl.v - prev.c).toFixed(2) : null;
    it.pct = prev ? +((tl.v / prev.c - 1) * 100).toFixed(2) : null;
    it.note = `最新收盤 ${tl.d} 由 market.json 補齊（官方 OHLC 待管線更新，該根開高低以收盤暫代）`;
  }
  // 群益即時價（後端 /api/indices）；拿不到就標延遲，不假裝即時
  const liveOf = key => { const q = liveQ?.items?.[key === 'twvix' ? 'tw_vix' : key]; return q?.live ? q : null; };
  const badge = key => { const sess = sessionOf(key);
    if (isWatch(key)) {
      const w = watchToday(key), bars = data?.items[key]?.bars || [], lastD = bars[bars.length - 1]?.d;
      const today = tpToday(), haveToday = !!w || lastD === today;
      if (w?.relay && sess.open) return `<span style="color:#f5c518;font-weight:800">● 中繼資料 ${w.relayAt || ''}（延遲約${w.relayDelayMin || '?'}分鐘）</span>`;
      if (w && sess.open) return `<span class="r" style="font-weight:800">● 證交所即時 ${watchLiveAt ? new Date(watchLiveAt).toLocaleTimeString('zh-TW', { hour12: false, timeZone: 'Asia/Taipei' }) : ''}</span>`;
      if (!sess.open) {
        if (sess.label.startsWith('休市')) return `<span style="color:#c9b8b8;font-weight:800">○ ${sess.label}（${mdOf(lastD)} 收盤）</span>`;
        if (haveToday) return `<span style="color:#c9b8b8;font-weight:800">○ 已收盤・今日收盤 ${mdOf(today)}</span>`;
        return `<span style="color:#f5c518;font-weight:800">○ ${tpMins() < 540 ? '未開盤' : '已收盤'}・顯示 ${mdOf(lastD)} 收盤（今日資料未更新）</span>`;
      }
      if (lastD === today) return `<span class="r" style="font-weight:800">● 今日 ${mdOf(today)}（盤後檔）</span>`;
      return `<span style="color:#f5c518;font-weight:800">○ 今日即時價未取得，顯示 ${lastD || '上一交易日'} 收盤（不是今日價）</span>`;
    }
    const q = liveOf(key);
    if (!q) { const dd = data?.items[key]?.date;
      const staleRelay = window.__relayStaleAt ? `・中繼停在 ${window.__relayStaleAt} 已過期不用` : '';
      const overseas = !['taiex', 'tpex', 'twvix', 'tx'].includes(key);
      // 海外今日日K是盤中快照（富台/摩台/美元），未收盤不可標「收盤」
      const ddTxt = dd ? (overseas && typeof overseasHoliday === 'function' && overseasHoliday(dd)
        ? `・休市前最後報價（快照日期標 ${dd}，該市場休市、非今日盤中）`
        : overseas && dd === tpToday() ? (sess.open ? `・今日 ${dd} 盤中快照（未收盤）` : `・延遲快照（快照日期標 ${dd}，該市場未開盤、非今日盤中）`) : `・日K ${dd} 收盤`) : '';
      return sess.open ? `<span style="color:#f5c518;font-weight:800">○ 延遲${ddTxt}${key === 'dxy' ? '（美元指數無即時價）' : ''}${staleRelay}</span>`
        : `<span style="color:#c9b8b8;font-weight:800">○ ${sess.label}${dd ? (overseas && dd === tpToday() ? `・延遲快照（快照日期標 ${dd}，該市場未開盤、非今日盤中）` : '・日K ' + dd) : ''}${staleRelay}</span>`; }
    if (q.relay) return `<span style="color:#f5c518;font-weight:800">● 中繼資料 ${q.relayAt || ''}（延遲約${q.relayDelayMin || '?'}分鐘）</span>`;
    const age = q.updated ? (Date.now() - Date.parse(q.updated)) / 1000 : 0;
    const qtime = q.updated ? new Date(q.updated).toLocaleTimeString('zh-TW', { hour12: false, timeZone: 'Asia/Taipei' }) : '';
    // 報價停滯（後端事件凍結）不要還標即時：2026-12-21 國內停在 11:01 卻顯示即時
    if (q.stale || age > 90) { const t=qtime;
      if (!sess.open) return `<span style="color:#c9b8b8;font-weight:800">○ ${sess.label}（最後報價 ${t}）</span>`;
      return `<span style="color:#ff5252;font-weight:800">⚠ 群益停滯 ${t} 未更新</span>`; }
    if (key === 'twvix') return q.approx
      ? `<span style="color:#f5c518;font-weight:800">● 盤中自算近似 ${qtime}（非官方）</span>`
      : `<span class="r" style="font-weight:800">● 群益即時 TAIWANVIX ${qtime}</span>`;
    return `<span class="r" style="font-weight:800">● 群益即時 ${qtime}</span>`; };
  const watchVolHtml = key => {
    const bars = data?.items[key]?.bars || [], w = watchToday(key);
    const last = bars[bars.length - 1];
    // 量/量比同口徑：今日量（官方日K量優先、MIS量備援）vs 今日以前20日均量；
    // 無今日價用最後一根日K量 vs 它以前20日。舊版 slice(-21,-1) 少算昨日、盤後丟棄今日量。
    const vol = last?.d === tpToday() && last?.v ? Math.max(last.v, w?.vol || 0) : (w?.vol || last?.v);
    const volD = vol === w?.vol && last?.d !== tpToday() ? tpToday() : last?.d;
    if (vol == null) return '量資料累積中';
    const prior = bars.filter(b => b.d < volD).slice(-20).map(b => b.v).filter(v => v > 0);
    const avg = prior.length >= 5 ? prior.reduce((a, v) => a + v, 0) / prior.length : null;
    const lots = Math.round(vol / 1000).toLocaleString('en-US');
    const ratio = avg ? vol / avg : null;
    const dLab = volD === tpToday() ? '' : `（${mdOf(volD)}）`;
    return `量 ${lots} 張${dLab}${ratio != null ? `・量比 ${ratio.toFixed(2)} 倍（vs前${prior.length}日均量${w && sessionOf(key).open ? '，盤中累積量、收盤才定版' : ''}）` : '・量比累積中'}`;
  };
  const priceHtml = (key, it) => { const dec = decOf(key);
    if (isWatch(key) && watchToday(key)) {
      const w = watchToday(key), cls = w.pct >= 0 ? 'r' : 'g';
      const bars = it.bars || [], prev = bars.filter(b => b.d < tpToday()).slice(-1)[0];
      const chg = prev ? +(w.price - prev.c).toFixed(1)
        : w.pct != null ? +(w.price - w.price / (1 + w.pct / 100)).toFixed(1) : null;
      return { cls, html: fmt(w.price, dec) + (w.pct == null ? '' : ` <span class="${cls}">${chg >= 0 ? '+' : ''}${fmt(chg, dec)}（${w.pct >= 0 ? '+' : ''}${w.pct}%）</span>`) };
    }
    const q = liveOf(key);
    const last = q ? q.price : it.last; let pct = q ? q.pct : it.pct, chg = q ? q.chg : it.chg;
    const overseas = !['taiex', 'tpex', 'twvix', 'tx'].includes(key);
    const dateTag = (!q && overseas && typeof overseasHoliday === 'function' && overseasHoliday(it.date)
      ? ' <small style="font-size:12px;color:#c9b8b8">休市前最後報價（非今日盤中）</small>'
      : !q && it.date && it.date !== tpToday() ? ` <small style="font-size:12px;color:#c9b8b8">${it.date.slice(5).replace('-', '/')}收</small>`
      : !q && overseas && it.date === tpToday() ? ' <small style="font-size:12px;color:#f5c518">今日未收盤</small>' : '')
      + (key === 'tx' ? ' <small style="font-size:12px;color:#c9b8b8">（對昨收盤；頂欄對昨結算）</small>' : '');
    if (q && pct == null && it.last) { chg = +(q.price - it.last).toFixed(2); pct = +((q.price / it.last - 1) * 100).toFixed(2); }
    const cls = pct == null ? '' : pct >= 0 ? 'r' : 'g';
    return { cls, html: fmt(last, dec) + (pct == null ? '' :
      ` <span class="${cls}">${chg >= 0 ? '+' : ''}${fmt(chg, dec)}（${pct >= 0 ? '+' : ''}${pct}%）</span>`) + dateTag }; };

  function card(key, it) {
    const p = priceHtml(key, it);
    // 列表頁簡潔版：價格+圖+判讀，全部指標開關進詳情頁再開
    return `<section class="sec multik-card" id="multik-${key}"><h2>${it.label} K 線圖 <small data-mk-badge="${key}">${badge(key)}</small></h2>`
      + `<div class="multik-last ${p.cls}" data-mk-price="${key}">${p.html}</div>`
      + `<div class="multik-chart">${chart(key, it.bars || [])}</div>`
      + `<p class="multik-read">${reading(key, it.bars || [])}</p>`
      + `<button type="button" class="multik-detail-btn" data-mk-open="${key}">點進去看詳情・全部指標 ▸</button>`
      + `<p class="multik-sub">最新日K ${dailyOf(key).slice(-1)[0]?.d || it.date || ''}・日K ${dailyOf(key).length} 根${it.note ? '・' + it.note : ''}<br>來源：${it.source}</p></section>`;
  }

  // 詳情頁：獨立一頁，只顯示這個指數，技術分析開關在這裡
  function detailHtml(key) {
    const it = data.items[key], p = priceHtml(key, it);
    return `<button type="button" class="multik-back-btn" data-mk-back="1">◂ 回指數清單（共 8 項）＋自選</button>`
      + `<section class="sec multik-card" id="multik-detail-card" data-collapse-key="kline|multik-detail-${key}"><h2>${it.label} 詳情 <small data-mk-badge="${key}">${badge(key)}</small></h2>`
      + `<div class="multik-last ${p.cls}" data-mk-price="${key}">${p.html}</div>`
      + (isWatch(key) ? `<p class="multik-read" data-mk-watchvol="${key}">${watchVolHtml(key)}（自選與⑥個股同步，點進來就是這檔的主圖）</p>` : '')
      + `<div class="multik-chart">${chart(key, it.bars || [], true)}</div><div data-mk-zoombar="${key}">${zoomBar(key)}</div>`
      + taBar(key)
      + `<div class="multik-read">${reading(key, it.bars || [], true)}</div>`
      + `<p class="multik-sub" data-mk-minstatus="${key}">${minuteStatusTxt(key)}</p>`
      + ((cfg(key).session === 'night' && !nightDaily(key).length) ? '<p class="multik-sub">夜盤K由分K合成（後端即時或靜態5分K備援），目前分K未載入，所以夜盤圖暫無K棒；切回全盤/日盤可看公開日K，不拿日盤冒充夜盤。</p>' : '')
      + `<p class="multik-sub">最新日K ${dailyOf(key).slice(-1)[0]?.d || it.date || ''}・日K ${dailyOf(key).length} 根${it.note ? '・' + it.note : ''}<br>來源：${it.source}</p></section>`;
  }
  function openDetail(key, scroll = true) {
    setDetailKey(key);
    let box = document.getElementById('multik-detail');
    if (!box) {
      box = document.createElement('div');
      box.id = 'multik-detail';
      const nav = document.getElementById('multik-nav');
      if (nav) nav.before(box);
      else document.getElementById('pg')?.prepend(box);
    }
    box.innerHTML = detailHtml(key);
    box.hidden = false;
    for (const id of ['multik-nav']) {
      const el = document.getElementById(id);
      if (el) el.hidden = true;
    }
    if (scroll) box.scrollIntoView({ block: 'start' });
    scheduleVerify(key);
  }
  window.__mkCloseDetail = silent => { if (detailKey) { setDetailKey(null); const b = document.getElementById('multik-detail'); if (b) { b.hidden = true; b.innerHTML = '' } for (const id of ['multik-nav']) { const el = document.getElementById(id); if (el) el.hidden = false } } };
  function closeDetail() {
    setDetailKey(null);
    const box = document.getElementById('multik-detail');
    if (box) { box.hidden = true; box.innerHTML = ''; }
    for (const id of ['multik-nav']) {
      const el = document.getElementById(id);
      if (el) el.hidden = false;
    }
    document.getElementById('multik-nav')?.scrollIntoView({ block: 'start' });
  }

  // 詳情重繪：圖與拉條分開容器，拖曳中只換圖、不重建拉條 DOM（重建會中斷拖曳）
  let mkDragging = false, mkPendingDetail = false;
  function setDetailChart(detail, key, rebuildZoom = false) {
    const ch = detail.querySelector('.multik-chart');
    if (ch) ch.innerHTML = chart(key, data.items[key].bars || [], true);
    if (rebuildZoom) { const zb = detail.querySelector('[data-mk-zoombar]');
      if (zb) zb.innerHTML = zoomBar(key); }
    scheduleVerify(key);
  }
  // B1 四次修復（防禦性自我修復）：正式站拉條 240→239 後主圖擠左上、右下空白、
  // 拉回 240 不還原、切 60 正常切回 240 仍崩；headless Chromium 帶持久化 cfg
  //（舊 off/組合測試/斐波覆寫/n=0）、390px/1280px、鍵盤與合成 input 都無法重現，
  // 座標與軸公式已證明正確。改在每次重繪後量測實際版面：svg 寬須≥容器寬 90%、
  // K 棒 x 須填到繪圖寬 70% 以上；不合格先以 inline !important 強制尺寸，
  // 仍不合格就走初始渲染路徑整卡重建（保留捲動），最多兩輪不無限重繪。
  window.__mkVer = 52;
  let verifyToken = 0, lastRebuildAt = 0, rebuildCount = 0;
  function scheduleVerify(key) {
    const tok = ++verifyToken;
    const run = () => { if (tok !== verifyToken) return;
      const detail = document.getElementById('multik-detail-card');
      if (detail && detailKey === key) verifyChart(detail, key, 0); };
    requestAnimationFrame(run);
    setTimeout(run, 150); // rAF 被節流時備援，與拉條重繪同口徑
  }
  function verifyChart(detail, key, attempt) {
    const ch = detail.querySelector('.multik-chart');
    const svg = ch?.querySelector('svg.mk-main-svg');
    if (!ch || !svg) return;
    const cw = ch.clientWidth;
    if (cw <= 50) { // 容器隱藏/摺疊中量不到寬：等展開（resize）再驗，不誤判不重繪
      if (attempt < 3) setTimeout(() => { const d = document.getElementById('multik-detail-card');
        if (d && detailKey === key) verifyChart(d, key, attempt + 1); }, 400);
      return;
    }
    let bars = 0, barMaxX = 0;
    svg.querySelectorAll('rect').forEach(x => { if (x.querySelector('title')) { bars++;
      barMaxX = Math.max(barMaxX, (+x.getAttribute('x') || 0) + (+x.getAttribute('width') || 0)); } });
    const st = crossState[key];
    // B1六次修復：基準改獨立祖先 main/#pg（卡片自己塌陷時舊基準同縮、永遠判正常）；
    // 並量 K 棒 x 分布（svg 滿寬但內部擠左也抓得到，正常末根≥71.5%）
    const cs = getComputedStyle(detail);
    const pg = document.getElementById('pg'), mainEl = document.querySelector('main');
    const pgCs = pg ? getComputedStyle(pg) : null;
    const outerW = Math.min(mainEl?.clientWidth || innerWidth, 1240)
      - (pgCs ? parseFloat(pgCs.paddingLeft || 0) + parseFloat(pgCs.paddingRight || 0) : 24);
    const expectW = outerW - parseFloat(cs.paddingLeft || 0) - parseFloat(cs.paddingRight || 0) - 2;
    const bad = () => { const r = svg.getBoundingClientRect();
      return detail.clientWidth < outerW * .9 || cw < expectW * .9 || r.width < expectW * .9
        || r.height < r.width * 300 / 720 * .9 || barMaxX < 720 * .65 || (st && bars !== st.showN); };
    try { const diag = { t: Date.now(), ver: window.__mkVer, innerWidth, dpr: devicePixelRatio,
      cardW: detail.clientWidth, expectW: Math.round(expectW), cw,
      svgW: Math.round(svg.getBoundingClientRect().width), svgH: Math.round(svg.getBoundingClientRect().height),
      bars, showN: st?.showN, outerW: Math.round(outerW), boxW: document.getElementById('multik-detail')?.clientWidth, pgW: pg?.clientWidth, barMaxX: Math.round(barMaxX), bad: bad() };
      window.__mkB1Diag = diag; localStorage.setItem('txo.b1diag', JSON.stringify(diag)); } catch (e) {}
    if (!bad()) return;
    // 第一段：同時強制容器與 svg 尺寸（inline !important 蓋過任何外來 stylesheet）
    for (const el of [document.getElementById('multik-detail'), detail, ch]) if (el) {
      el.style.setProperty('width', '100%', 'important');
      el.style.setProperty('max-width', '100%', 'important');
      el.style.setProperty('grid-column', '1 / -1', 'important');
      el.style.setProperty('flex', '1 1 100%', 'important'); }
    svg.style.setProperty('aspect-ratio', '720 / 300', 'important');
    svg.setAttribute('width', '720'); svg.setAttribute('height', '300');
    svg.style.setProperty('display', 'block', 'important');
    svg.style.setProperty('width', '100%', 'important');
    svg.style.setProperty('height', 'auto', 'important');
    svg.style.setProperty('max-width', '100%', 'important');
    if (!bad() || attempt >= 2) return;
    // 熔斷：60秒內最多整卡重建2次，避免巡檢無限重建閃爍
    const now = Date.now();
    if (now - lastRebuildAt > 60000) { lastRebuildAt = now; rebuildCount = 0; }
    if (++rebuildCount > 2) return;
    // 第二段：以初始渲染路徑整卡重建（detailHtml），保留捲動位置
    const box = document.getElementById('multik-detail');
    if (!box || detailKey !== key || !data?.items[key]) return;
    const m = document.querySelector('main'), y = m ? m.scrollTop : null;
    box.innerHTML = detailHtml(key);
    if (m && y != null) m.scrollTop = y;
    requestAnimationFrame(() => { const d = document.getElementById('multik-detail-card');
      if (d && detailKey === key) verifyChart(d, key, attempt + 1); });
  }
  addEventListener('resize', () => { if (detailKey) scheduleVerify(detailKey); });
  setInterval(() => { if (detailKey && !mkDragging) scheduleVerify(detailKey); }, 3000); // 崩在重繪外也巡檢修回
  function refreshDetail(key) {
    const detail = document.getElementById('multik-detail-card');
    if (!detail || detailKey !== key || !data?.items[key]) return;
    detail.querySelector('.multik-settings')?.remove();
    const zb = detail.querySelector('[data-mk-zoombar]') || detail.querySelector('.multik-chart');
    zb.insertAdjacentHTML('afterend', taBar(key)); // 開關在圖+拉條下方
    setDetailChart(detail, key, true);
    const rd = detail.querySelector('.multik-read');
    if (rd) rd.innerHTML = reading(key, data.items[key].bars || [], true);
  }
  // vegaspa/combo 改完 localStorage 後通知重讀，免整頁 reload 跳頂
  window.addEventListener('txo-multik-cfg-reload', e => {
    try { ta = JSON.parse(localStorage.getItem(KEY) || '{}') || {} } catch (err) { ta = {} }
    if (e.detail) e.detail.ack = true;
    if (detailKey && data?.items[detailKey] && !mkDragging) {
      const m = document.querySelector('main'), y = m ? m.scrollTop : null;
      refreshDetail(detailKey);
      if (m && y != null) m.scrollTop = y;
    }
  });

  // 開關點擊：只重畫該張圖，不動台指期主圖
  document.addEventListener('click', e => {
    if (e.target.closest?.('[data-mk-back]')) { closeDetail(); return; }
    const open = e.target.closest?.('[data-mk-open]');
    if (open && data?.items[open.dataset.mkOpen]) { openDetail(open.dataset.mkOpen); return; }
    const jump = e.target.closest?.('[data-mk-jump]');
    if (jump) {
      const id = jump.dataset.mkJump;
      if (id.startsWith('multik-') && data?.items[id.slice(7)]) { openDetail(id.slice(7)); return; }
      const el = document.getElementById(id);
      if (el) {
        if (el.classList.contains('is-collapsed'))
          el.querySelector('.collapse-btn')?.click();
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      return;
    }
    if (e.target.closest?.('[data-mk-nomin]')) return; // 無分K：按鈕小字已說明，不跳頁不假算
    if (e.target.closest?.('[data-mk-txmain]')) { closeDetail();
      setTimeout(() => document.getElementById('k-settings')?.scrollIntoView({ block: 'start' }), 50); return; }
    const fibB = e.target.closest?.('[data-mk-fib]');
    if (fibB && data) { const key = fibB.dataset.mkFib, c = cfg(key);
      const allOn = [13, 34, 55, 89].every(p => c.ma.includes(p));
      c.ma = allOn ? c.ma.filter(p => ![13, 34, 55, 89].includes(p))
                   : [...new Set([...c.ma, 13, 34, 55, 89])].sort((a, b) => a - b);
      save(); refreshDetail(key); return; }
    const vpAll = e.target.closest?.('[data-mk-vpall]');
    if (vpAll && data) { const key = vpAll.dataset.mkVpall, c = cfg(key);
      const allOn = c.on.vegas && c.on.fibo && c.on.pa && c.on.fibozone === true;
      c.on.vegas = c.on.fibo = c.on.pa = c.on.fibozone = !allOn; save(); refreshDetail(key); return; }
    const vpSave = e.target.closest?.('[data-mk-vpsave]');
    if (vpSave && data) { const key = vpSave.dataset.mkVpsave, c = cfg(key);
      c.vpHi = parseFloat(document.querySelector(`[data-mk-vphi="${key}"]`)?.value) || '';
      c.vpLo = parseFloat(document.querySelector(`[data-mk-vplo="${key}"]`)?.value) || '';
      if (c.vpHi && c.vpLo) c.on.fibo = true; save(); refreshDetail(key); return; }
    const vpClear = e.target.closest?.('[data-mk-vpclear]');
    if (vpClear && data) { const key = vpClear.dataset.mkVpclear, c = cfg(key);
      c.vpHi = ''; c.vpLo = ''; save(); refreshDetail(key); return; }
    const sessB = e.target.closest?.('[data-mk-session]');
    if (sessB && data) { const [key, v] = sessB.dataset.mkSession.split(':'); cfg(key).session = v; cfg(key).off = 0; save(); refreshDetail(key); return; }
    const tfB = e.target.closest?.('[data-mk-tf]');
    if (tfB && data) { const [key, v] = tfB.dataset.mkTf.split(':'); cfg(key).tf = v; cfg(key).off = 0; save(); refreshDetail(key); return; }
    const nB = e.target.closest?.('[data-mk-n]');
    if (nB && data) { const [key, v] = nB.dataset.mkN.split(':'); cfg(key).n = +v; cfg(key).off = 0; save(); refreshDetail(key); return; }
    const clr = e.target.closest?.('[data-mk-clear]');
    if (clr && data) { const [key, what] = clr.dataset.mkClear.split(':'); const c = cfg(key);
      if (what === 'ma') { c.ma = []; c.on.cost = false; } else what.split(',').forEach(id => c.on[id] = false);
      save(); refreshDetail(key); return; }
    const lvSave = e.target.closest?.('[data-mk-levels-save]');
    if (lvSave && data) { const key = lvSave.dataset.mkLevelsSave;
      const inp = document.querySelector(`[data-mk-levels="${key}"]`);
      cfg(key).levels = inp ? inp.value.trim() : ''; if (cfg(key).levels) cfg(key).on.levels = true;
      save(); refreshDetail(key); return; }
    const btn = e.target.closest?.('[data-mk-ta]');
    if (!btn || !data) return;
    const [key, what] = btn.dataset.mkTa.split(':');
    const c = cfg(key);
    if (/^ma\d+$/.test(what)) { const p = +what.slice(2);
      c.ma = c.ma.includes(p) ? c.ma.filter(x => x !== p) : [...c.ma, p].sort((a, b) => a - b);
    } else if (what === 'fibozone') c.on.fibozone = !c.on.fibozone;
    else c.on[what] = !c.on[what];
    save();
    if (!data.items[key]) return;
    refreshDetail(key);
  });

  // 拉條即時重畫圖：拖曳中只換圖的 innerHTML，拉條節點本身不重建（重建會丟失拖曳/焦點）；
  // 放開（change）才重建拉條區，同步往前看拉條的 max 與「回到最新」按鈕有無。rAF 合併連續 input
  let zoomQueued = false;
  document.addEventListener('pointerdown', e => {
    if (e.target.closest?.('[data-mk-zoom],[data-mk-off]')) mkDragging = true;
  }, true);
  const endDrag = () => { if (!mkDragging) return; mkDragging = false;
    if (mkPendingDetail && detailKey && data?.items[detailKey]) {
      mkPendingDetail = false;
      const box = document.getElementById('multik-detail');
      const m = document.querySelector('main'), y = m ? m.scrollTop : null;
      if (box && !box.hidden) box.innerHTML = detailHtml(detailKey);
      if (m && y != null) m.scrollTop = y;
    } };
  addEventListener('pointerup', endDrag, true);
  addEventListener('pointercancel', endDrag, true);
  document.addEventListener('change', e => {
    const el = e.target.closest?.('[data-mk-zoom],[data-mk-off]');
    if (!el || !data) return;
    const key = el.dataset.mkZoom || el.dataset.mkOff;
    const wasFocused = document.activeElement === el;
    const detail = document.getElementById('multik-detail-card');
    if (detail && detailKey === key) setDetailChart(detail, key, true);
    endDrag();
    if (wasFocused) document.querySelector(el.dataset.mkZoom ? `[data-mk-zoom="${key}"]` : `[data-mk-off="${key}"]`)?.focus({ preventScroll: true });
  });
  document.addEventListener('input', e => {
    const z = e.target.closest?.('[data-mk-zoom]'), o = e.target.closest?.('[data-mk-off]');
    if ((!z && !o) || !data) return;
    mkDragging = true; // 鍵盤調整也算拖曳中，直到 change
    const key = (z || o).dataset.mkZoom || (z || o).dataset.mkOff, c = cfg(key);
    const total = barsForTf(key, c.tf).length;
    if (z) { const v = Math.max(20, Math.min(total, Math.floor(+z.value) || 20)); // 拉條值夾回 [20,total]（B1四次）
      c.n = v >= total ? 0 : v;
      const val = document.querySelector(`[data-mk-zoom-val="${key}"]`);
      if (val) val.textContent = `顯示 ${v}／${total} 根`;
      const maxOff = Math.max(0, total - v);
      c.off = Math.max(0, Math.min(c.off || 0, maxOff)); // 無往前看拉條也要夾，縮放拉回才還原（B1）
      const offEl = document.querySelector(`[data-mk-off="${key}"]`);
      if (offEl) { offEl.max = maxOff; offEl.value = maxOff - c.off; } }
    if (o) c.off = Math.max(0, Math.min(Math.floor(+o.max) || 0, (Math.floor(+o.max) || 0) - (Math.floor(+o.value) || 0)));
    save();
    if (zoomQueued) return; zoomQueued = true;
    // rAF 被節流/丟棄時 zoomQueued 會永遠卡 true，之後拉條再怎麼拉都不重繪、
    // 拉回原根數也不還原（B1三次修復）：加 setTimeout 備援，先到先重繪
    let ran = false;
    const run = () => { if (ran) return; ran = true; zoomQueued = false;
      const detail = document.getElementById('multik-detail-card');
      if (detail && detailKey === key) setDetailChart(detail, key, false);
    };
    requestAnimationFrame(run);
    setTimeout(run, 80);
  });
  document.addEventListener('click', e => {
    const last = e.target.closest?.('[data-mk-last]');
    if (!last || !data) return;
    const key = last.dataset.mkLast; cfg(key).off = 0; save();
    const detail = document.getElementById('multik-detail-card');
    if (detail && detailKey === key) setDetailChart(detail, key, true);
  });

  function inject() {
    // 指數清單只放②K線頁（使用者2026-12-21要求）：其他頁一律移除清單/詳情，不注入
    mergeTaiexLatest();
    if (document.body.dataset.route !== 'kline') {
      document.querySelectorAll('#multik-nav, #multik-detail, #multik-grid').forEach(el => el.remove());
      return;
    }
    // 舊版殘留的下方重複卡片一律清掉（滑動中/詳情開啟中也清，避免快取舊 DOM 還在）
    document.querySelectorAll('#multik-grid, section.multik-card[id^="multik-"]:not(#multik-detail-card)').forEach(el => el.remove());
    if (window.__userScrolling && window.__userScrolling()) return; // 滑動中不插入/搬移節點，避免畫面跳動，停手後 interval 補上
    document.getElementById('kchart-main')?.remove(); // 台指期主圖已移除（與清單台指期詳情重複）
    const main = document.getElementById('k-settings') || document.getElementById('pg');
    if (!main) return;
    if (!data) { load(); return; }
    const txp = document.getElementById('multik-nav-tx-price');
    if (txp) { const u = document.getElementById('uprice')?.textContent?.trim();
      const c = document.getElementById('uchg')?.textContent?.trim();
      const html = u ? u + (c ? ` <small class="${document.getElementById('uchg')?.className || ''}">${c}</small>` : '') : '';
      if (html && txp.innerHTML !== html) txp.innerHTML = html; }
    // 詳情開啟中：DOM 被即時重繪洗掉就補回詳情、藏好列表，不要跳出來
    if (detailKey && data.items[detailKey]) {
      const box = document.getElementById('multik-detail');
      if (!box || box.hidden || !document.getElementById('multik-detail-card')) {
        if (!document.getElementById('multik-nav')) { /* 先讓下面把清單建好再開詳情 */ }
        else { openDetail(detailKey, false); return; }
      } else {
        for (const id of ['multik-nav']) {
          const el = document.getElementById(id); if (el) el.hidden = true;
        }
        return;
      }
    }
    // 清單已可點進詳情，下方不再重複放各指數卡片（台指期主圖保留在清單下方）
    document.getElementById('multik-grid')?.remove();
    const navNow = document.getElementById('multik-nav');
    if (navNow && (!document.getElementById('multik-watch') || !document.getElementById('multik-session')) && !detailKey) navNow.remove(); // 舊版清單缺自選/盤別列就重建
    if (document.getElementById('multik-nav') && !document.getElementById('multik-nav').hidden
      && !detailKey && (document.getElementById('multik-nav').compareDocumentPosition(main) & Node.DOCUMENT_POSITION_FOLLOWING)) return;
    const existingNav = document.getElementById('multik-nav');
    if (existingNav) {
      const detailOpen = document.getElementById('multik-detail') && !document.getElementById('multik-detail').hidden;
      if (!detailOpen) existingNav.hidden = false;
      const pg = document.getElementById('pg');
      if (pg && existingNav.parentElement === pg && pg.firstElementChild !== existingNav) pg.prepend(existingNav);
    }
    // 指數清單（共8項，含台股VIX）：點任一項進詳情
    if (!document.getElementById('multik-nav')) {
      const nav = document.createElement('div');
      nav.className = 'multik-nav';
      nav.id = 'multik-nav';
      const row = (key, label, id) => { const it = data.items[key] || {};
        const p = priceHtml(key, it);
        return `<button type="button" data-mk-jump="${id}"><span>${label} ▸<small data-mk-badge="${key}">${badge(key)}</small></span><b class="${p.cls}" data-mk-price="${key}">${p.html}</b></button>`; };
      const watchRow = ([key, code, name]) => { const it = data.items[key] || {}; const p = priceHtml(key, it);
        return `<button type="button" data-mk-open="${key}"><span>${name} ${code} ▸<small data-mk-badge="${key}">${badge(key)}</small></span><b class="${p.cls}" data-mk-price="${key}">${p.html}</b><span data-mk-watchvol="${key}" style="font-size:12.5px;font-weight:600">${watchVolHtml(key)}</span></button>`; };
      nav.innerHTML = '<h2>指數清單（共 8 項）</h2>'
        + `<span class="multik-nav-note" id="multik-session">${sessionNote()}</span>`
        + row('taiex', '加權指數', 'multik-taiex')
        + `<button type="button" data-mk-open="tx"><span>台指期 ▸<small data-mk-badge="tx">${badge('tx')}</small></span><b id="multik-nav-tx-price">${document.getElementById('uprice')?.textContent?.trim() || '—'}</b></button>`
        + REST.filter(k => data.items[k]).map(k => row(k, data.items[k].label, 'multik-' + k)).join('')
        + '<h2 id="multik-watch">自選清單（台積電＋中華電信）</h2>'
        + WATCH.map(watchRow).join('')
        + '<span class="multik-nav-note">點任一項進去就是它的主圖、開關全部指標（每張主圖同一套：週期／均線／型態／通道／時間窗／量價等；資料不足會標需幾根）。自選與⑥個股同步，即時價盤中每20秒更新、未開盤顯示昨收。</span>';
      const pg = document.getElementById('pg');
      if (pg) pg.prepend(nav); else main.before(nav);
    }
    // 清單下方接判讀卡與設定區，不再重複各指數卡片與台指期主圖
    const navEl = document.getElementById('multik-nav');
    if (navEl && main.id !== 'pg' && !main.contains(navEl) && !(navEl.compareDocumentPosition(main) & Node.DOCUMENT_POSITION_FOLLOWING)) navEl.after(main);
    if (detailKey && data.items[detailKey]) openDetail(detailKey, false);
  }

  let loadFails = 0;
  function load() {
    if (loading || data) return;
    loading = true;
    fetch('data/multik.json?t=' + Math.floor(Date.now() / 600000), { cache: 'no-store' })
      .then(r => r.ok ? r.json() : null).catch(() => null)
      .then(async j => { loading = false;
        if (j && j.items && Object.keys(j.items).length) { data = j; loadFails = 0;
          // 休市快照重複棒摺疊（2026-12-28檢測富台假0%）：連續OHLCV全同只留第一根，
          // 漲跌改對真正前一根算，不顯示週日假0%
          for (const it of Object.values(data.items)) { if (!it?.bars?.length) continue;
            const dd = it.bars.filter((b, i, a) => i === 0 || !['o','h','l','c','v'].every(k => a[i-1][k] === b[k]));
            if (dd.length !== it.bars.length) { it.bars = dd; const L = dd.at(-1), P = dd.at(-2);
              it.last = L.c; it.date = L.d;
              it.chg = P ? +(L.c - P.c).toFixed(2) : null;
              it.pct = P ? +((L.c / P.c - 1) * 100).toFixed(2) : null; } }
          try { const r = await fetch('data/kline_d.json?t=' + Math.floor(Date.now() / 600000), { cache: 'no-store' });
            const kd2 = r.ok ? await r.json() : null;
            if (kd2?.d?.length) { const bars = kd2.d.map((d, i) => ({ d, o: kd2.o[i], h: kd2.h[i], l: kd2.l[i], c: kd2.c[i], v: kd2.v[i] }));
              const L = bars[bars.length - 1], P = bars[bars.length - 2];
              data.items.tx = { label: '台指期', source: '期交所日K（kline_d.json，近月拼接）＋群益即時價', bars,
                date: L.d, last: L.c, chg: P ? L.c - P.c : null, pct: P ? +((L.c / P.c - 1) * 100).toFixed(2) : null,
                note: '分K在詳情週期列（拉條縮放/往前看在圖下方）' }; } } catch (e) {}
          try { const r5 = await fetch('data/kline_5m.json?t=' + Math.floor(Date.now() / 600000), { cache: 'no-store' });
            const j5 = r5.ok ? await r5.json() : null;
            if (j5?.bars?.length) staticTx5 = j5.bars.map(a => ({
              d: new Date((a[0] + 480) * 60000).toISOString().slice(0, 16).replace('T', ' '),
              o: a[1], h: a[2], l: a[3], c: a[4], v: a[5] || 0 })); } catch (e) {}
          inject(); }
        else { loadFails++; setTimeout(load, Math.min(30000, 3000 * loadFails)); } }); // 失敗退避重試，不永久缺席
  }

  let kPollN = 0;
  async function pollKlines(api) {
    try { const r = await mkFetch(api + '/api/klines');
      if (!r.ok) return; const j = await r.json();
      const sigOf = items => JSON.stringify(Object.entries(items || {}).map(([k, v]) =>
        [k, v.minute?.bars?.length, v.minute?.bars?.slice(-1)[0]?.d, v.minute?.bars?.slice(-1)[0]?.c,
         v.daily?.bars?.length, v.daily?.bars?.slice(-1)[0]?.d, v.minute?.error]));
      const before = sigOf(backendK?.items);
      backendK = j;
      const after = sigOf(j.items);
      if (before !== after && detailKey && data?.items[detailKey]) {
        if (mkDragging) mkPendingDetail = true; // 拖曳中不重建，拖完補上
        else { const box = document.getElementById('multik-detail');
          if (box && !box.hidden) box.innerHTML = detailHtml(detailKey); } }
    } catch (e) {}
  }
  // 後端候選網址與 core.js 同邏輯：設定值遺失時自動探 Tailscale 備援，
  // 不可只讀 localStorage 設定值就放棄直連、退回中繼/盤後分K。
  let mkApi = null;
  const apiCandidates = () => { let cfgApi = '';
    try { cfgApi = (JSON.parse(localStorage.getItem('txo.cfg') || '{}').api || '').replace(/\/$/, '') } catch (e) {}
    // 與 core.js 同口徑：IP 先、https 域名備援（域名在手機可能 NXDOMAIN，不可只靠域名）；後端供出的頁面同源優先
    const out = [], push = b => { if (!out.includes(b)) out.push(b) };
    const localPage = /^(127\.|localhost|100\.|192\.168\.|10\.)/.test(location.hostname) || /\.ts\.net$/.test(location.hostname);
    if (localPage) { push(''); if (cfgApi) push(cfgApi); }
    else {
      if (cfgApi && cfgApi !== 'http://100.68.142.113:8765' && cfgApi !== 'https://desktop-ndsohjm.taila2cad3.ts.net') push(cfgApi);
      push('http://100.68.142.113:8765'); push('https://desktop-ndsohjm.taila2cad3.ts.net');
    }
    return mkApi != null ? [mkApi, ...out.filter(a => a !== mkApi)] : out; };
  // https 網頁連 http IP 後端：標明目標是本機網路，Chrome 才跳「區域網路存取」詢問而不是直接擋（與 core.js getJSON 同做法）
  const mkFetch = url => { const o = { cache: 'no-store' };
    if (location.protocol === 'https:' && /^http:\/\//.test(url)) o.targetAddressSpace = 'local';
    return fetch(url, o); };
  // 把直連即時價累積成1分K（8指數+自選同一套）；中繼/停滯/近似價不累積
  function recordLiveMinute() {
    if (liveQ?.relay) return;
    const now = tpNow(), stamp = tpToday() + ' '
      + [now.getHours(), now.getMinutes()].map(x => String(x).padStart(2, '0')).join(':');
    let changed = false;
    const put = (key, price, vol) => {
      if (price == null || !isFinite(price) || !sessionOf(key).open) return;
      const bars = liveMinute[key] || (liveMinute[key] = []);
      let dv = 0;
      if (vol != null && (key === 'tx' || isWatch(key))) {
        const prev = liveMinuteVol[key];
        if (prev != null && vol >= prev) dv = (vol - prev) / (isWatch(key) ? 1000 : 1);
        liveMinuteVol[key] = vol;
      }
      const last = bars[bars.length - 1];
      if (last?.d === stamp) {
        if (last.c !== price || price > last.h || price < last.l) changed = true;
        last.h = Math.max(last.h, price); last.l = Math.min(last.l, price);
        last.c = price; last.v = (last.v || 0) + dv; last.live = true;
      } else if (!last || last.d < stamp) {
        bars.push({ d: stamp, o: price, h: price, l: price, c: price, v: dv, live: true });
        if (bars.length > 1600) liveMinute[key] = bars.slice(-1600);
        changed = true;
      }
    };
    for (const key of ['taiex', 'tx', 'ftse', 'msci', 'tpex', 'twvix', 'dxy', 'usdtwd']) {
      const q = liveOf(key);
      if (!q || q.relay || q.stale || (key === 'twvix' && q.approx)) continue;
      if (q.updated && Date.now() - Date.parse(q.updated) > 180000) continue;
      put(key, q.price, q.vol);
    }
    for (const [key] of WATCH) { const w = watchToday(key);
      if (w && !w.relay) put(key, w.price, w.vol); }
    if (changed) saveLiveMinute();
  }
  async function pollLive() {
    const cands = apiCandidates();
    let api = cands[0] || '', direct = false;
    for (const cand of cands) {
      try {
        const r = await mkFetch(cand + '/api/indices');
        if (!r.ok) throw new Error('indices ' + r.status);
        liveQ = await r.json(); api = cand; mkApi = cand; direct = true; break;
      } catch (e) { /* 試下一個候選網址 */ }
    }
    if (!direct) {
      // 後端連不上（防火牆擋）：改讀 core.js 抓到的中繼快照，標中繼+延遲，不假裝即時
      const relay = window.__relay;
      if (relay?.indices?.items) {
      // 中繼停更（例如停在 10:27）不可繼續當即時/中繼價顯示：超過15分鐘
      // 整包不用，退回日K並標日期（2026-12-22 修 relay 停更假即時）
      if (!(Date.now() - Date.parse(relay.at) <= 15 * 60 * 1000)) {
        window.__relayStaleAt = (relay.at || '').slice(11, 19);
        if (liveQ?.relay) liveQ = null;
        if (watchLive && Object.values(watchLive).some(w => w.relay)) watchLive = null;
      } else {
      window.__relayStaleAt = null;
      const delayMin = Math.max(1, Math.round((Date.now() - Date.parse(relay.at)) / 60000));
      const items = {};
      for (const [k, v] of Object.entries(relay.indices.items)) items[k] = { ...v, relay: true, relayAt: (relay.at || '').slice(11, 19), relayDelayMin: delayMin };
      liveQ = { items, relay: true };
      if (relay.watch?.length) {
        const out = {};
        for (const row of relay.watch) { const w = WATCH.find(x => x[1] === row[0]);
          if (w) out[w[0]] = { price: row[4], pct: row[5], vol: row[7], date: row[8] || inferWatchDate(relay.at), relay: true, relayAt: (relay.at || '').slice(11, 19), relayDelayMin: delayMin }; }
        if (Object.keys(out).length) { watchLive = out; watchLiveAt = Date.parse(relay.at); }
      }
      }
      }
      // 直連斷線超過60秒又沒有可用中繼：最後一筆即時價不可繼續標「即時」，退回日K並標日期
      if (liveQ && !liveQ.relay && Date.now() - mkDirectAt > 60000) {
        liveQ = null; if (watchLive && !Object.values(watchLive).some(w => w.relay)) watchLive = null; }
    } else { mkDirectAt = Date.now(); window.__mkDirect?.(); } // 指數直連成功就通知 core 重探 chain，頂欄同步切即時
    if (direct) recordLiveMinute(); // 直連即時價累積1分K，分K最後一根即時跳（斷線時不拿舊價補K）
    loadStaticMinute(); // 自選今日價也要（不只詳情頁），5分鐘節流
    if (direct) {
      if (kPollN % 10 === 0) pollWatch(api);
      if (kPollN++ % 15 === 0) pollKlines(api);
    }
    // 後端有無狀態翻轉：詳情頁週期按鈕的「載入中／需連後端」跟著換，不永遠停在載入中
    const nb = minuteNoBackend();
    if (nb !== pollLive._nb && !mkDragging && !(window.__userScrolling && window.__userScrolling())) {
      pollLive._nb = nb;
      const box = document.getElementById('multik-detail');
      if (box && !box.hidden && detailKey && data?.items[detailKey]) box.innerHTML = detailHtml(detailKey);
    }
    const sessEl = document.getElementById('multik-session');
    if (sessEl && sessEl.textContent !== sessionNote()) sessEl.textContent = sessionNote(); // 時鐘每2秒走，證明沒凍結
    if (!data) return;
    if (window.__hasTextSelection && window.__hasTextSelection()) return; // 選字複製中不換價格文字，免得選取跳掉
    for (const key of ['taiex', 'tx', 'ftse', 'msci', 'tpex', 'twvix', 'dxy', 'usdtwd', 's2330', 's2412']) {
      const bh = badge(key);
      document.querySelectorAll(`[data-mk-badge="${key}"]`).forEach(el => { if (el.innerHTML !== bh) el.innerHTML = bh });
      const it = data.items[key]; if (!it) continue;
      const p = priceHtml(key, it);
      document.querySelectorAll(`[data-mk-price="${key}"]`).forEach(el => {
        if (el.innerHTML !== p.html) el.innerHTML = p.html;
        el.classList.toggle('r', p.cls === 'r'); el.classList.toggle('g', p.cls === 'g');
      });
      if (isWatch(key)) { const vh = watchVolHtml(key);
        document.querySelectorAll(`[data-mk-watchvol="${key}"]`).forEach(el => {
          const txt = el.closest('#multik-detail-card') ? `${vh}（自選與⑥個股同步，點進來就是這檔的主圖）` : vh;
          if (el.textContent !== txt) el.textContent = txt; }); }
    }
    // 最後一根K變了就重畫詳情圖：分K看目前分鐘即時延伸、日/週/月看今日K棒
    // （舊版排除分K週期，分K詳情永遠不重畫、停在開頁那刻；拖曳/滑動中不動）
    if (detailKey && data.items[detailKey]
        && !mkDragging && !(window.__userScrolling && window.__userScrolling())) {
      const c = cfg(detailKey), bars = barsForTf(detailKey, c.tf);
      const tb = /^\d+$/.test(c.tf) ? bars[bars.length - 1] : todayBar(detailKey);
      const sig = tb ? `${c.tf}|${c.session}|${bars.length}|${tb.d}|${tb.o}|${tb.h}|${tb.l}|${tb.c}` : '';
      if (sig && sig !== pollLive._tbSig
          && Date.now() - (pollLive._tbAt || 0) > (/^\d+$/.test(c.tf) ? 1900 : 4000)) {
        pollLive._tbSig = sig; pollLive._tbAt = Date.now();
        const detail = document.getElementById('multik-detail-card');
        if (detail) { setDetailChart(detail, detailKey, false);
          const rd = detail.querySelector('.multik-read');
          if (rd) rd.innerHTML = reading(detailKey, data.items[detailKey].bars || [], true);
          const ms = detail.querySelector('[data-mk-minstatus]');
          if (ms) ms.textContent = minuteStatusTxt(detailKey); } }
    }
  }
  async function pollWatch(api) {
    try { const r = await mkFetch(api + '/api/heatmap');
      if (!r.ok) return; const j = await r.json();
      if (!j.watch?.length) return; // heatmap 族群失敗但 watch 備援有值也要用
      const out = {};
      for (const row of j.watch) { const w = WATCH.find(x => x[1] === row[0]);
        if (w) out[w[0]] = { price: row[4], pct: row[5], vol: row[7], date: row[8] || inferWatchDate(j.updated || Date.now()) }; }
      if (Object.keys(out).length) { watchLive = out; watchLiveAt = Date.now(); }
    } catch (e) {}
  }
  pollLive(); setInterval(pollLive, 2000);

  let queued = false;
  const obs = new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; inject(); });
  });
  obs.observe(document.body, { childList: true, subtree: true });
  setInterval(inject, 1000);
  inject();
})();
