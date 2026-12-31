/* ② K 線：多週期（5／15／30／60／120／180 分、日、週、月）＋常用均線＋平均成本線
   ＋台指期日 K 型態指標（50/200 日線、一目均衡雲帶、KD、布林通道、亞當理論第二次反射、可自訂關鍵價位與費氏時間窗） */
(() => {
  const TF = [['5', '5 分'], ['15', '15 分'], ['30', '30 分'], ['60', '60 分'], ['120', '120 分'], ['180', '180 分'], ['D', '日'], ['W', '週'], ['M', '月']];
  const MAS = [5, 10, 13, 20, 34, 55, 60, 89, 120, 240];
  const FIB_MAS = [13, 34, 55, 89];   // 高🎡斐波那契均線組：55判多空、89判大方向/壓力
  // 每個指標的顏色都可自訂，存在這台裝置；33 項預設色全部不同、彼此可區分（K 棒維持紅漲綠跌）
  const COL_DEF = {
    ma5: '#ffff4d', ma10: '#ffa31a', ma20: '#80b2ff', ma60: '#be5eed', ma120: '#30b7e8', ma240: '#eeeeee',
    cost: '#ff1ab2', ma50: '#ff1a1a', ma200: '#1affff', ma87: '#ff6d00', ma284: '#d500f9', ma43m: '#a1887f', pagoda: '#00bfa5',
    cloudUp: '#ffbb80', cloudDown: '#70db9b', spanA: '#db70a9', spanB: '#80ffd4',
    kdK: '#d1ff1a', kdD: '#715eed',
    bbUpper: '#ff1aff', bbMid: '#e7ffa3', bbLower: '#b31aff',
    chanUp: '#d17e47', chanDown: '#1a66ff', chanMid: '#c5acf6',
    neck: '#d1c847', head: '#f6acc5', left: '#88d147', target: '#1aff47', fib: '#ff80ff',
    planEntry: '#a1ff80', planStop: '#1affb2', planTarget: '#57ff1a',
    up: '#ff4d4f', down: '#35d07f', candlePat: '#ffb300', adam: '#ff6e40',
    lucas: '#00e676', retrace: '#ff9100', gapUp: '#40c4ff', gapDown: '#e040fb', rightShoulder: '#ffee58',
    elliottA: '#448aff', elliottB: '#ff4081', elliottC: '#b2ff59',
    macdDif: '#00acc1', macdDea: '#f4511e', macdHistUp: '#ff1744', macdHistDown: '#00c853',
    volAmt: '#ffd54f', volRatio: '#7c4dff', volAvg: '#69f0ae',
    ma100: '#00bfa5', ma13: '#00e676', ma34: '#ffea00', ma55: '#ff4081', ma89: '#651fff', srRes: '#ff5252', srSup: '#00e5ff', trendUp: '#76ff03', trendDown: '#ff6d00',
    ma43d: '#00ff9d', deduct: '#c6ff00', cbTemp: '#ff5c8a', marginQ: '#4da3ff', secondBuy: '#b388ff', htfUp: '#ff2e88', htfDown: '#00c853', chen36: '#ff8a00', chen60: '#7c4dff', chen250: '#00b0ff', chenGate: '#c0ca33', shuCold: '#29b6f6', shuHot: '#ff7043', maDisp: '#64ffda', maDispExp: '#ff5252', maDispConv: '#69f0ae', yunoWave: '#ba68c8', yunoSup: '#26c6da', yunoRes: '#ef5350', snrLine: '#aeea00', tnrLine: '#ff3d00',
  };
  const COL_ITEMS = [
    ['ma5', '5 均線'], ['ma10', '10 均線'], ['ma20', '20 均線'], ['ma60', '60 均線'],
    ['ma120', '120 均線'], ['ma240', '240 均線'], ['cost', '20 成本線'],
    ['ma50', '50 日線'], ['ma200', '200 日線'], ['ma87', '87MA 神奇均線'], ['ma284', '284MA 神奇均線'],
    ['ma43m', '43月線（國安基金參考）'], ['pagoda', '寶塔線翻紅／翻綠'],
    ['cloudUp', '雲帶填色（偏多）'], ['cloudDown', '雲帶填色（偏空）'],
    ['spanA', '先行帶 A'], ['spanB', '先行帶 B'],
    ['kdK', 'KD 的 K'], ['kdD', 'KD 的 D'],
    ['bbUpper', '布林上軌'], ['bbMid', '布林中線'], ['bbLower', '布林下軌'],
    ['chanUp', '上升通道'], ['chanDown', '下降通道'], ['chanMid', '通道中線'],
    ['neck', '頸線'], ['head', '頭部'], ['left', '左肩'], ['target', '測量目標'],
    ['fib', '費氏時間窗'], ['planEntry', '計畫進場'], ['planStop', '計畫停損'],
    ['planTarget', '計畫停利'], ['up', 'K 棒上漲'], ['down', 'K 棒下跌'], ['candlePat', 'K棒型態標記'],
    ['adam', '亞當理論投影'], ['lucas', '魯卡斯時間窗'], ['retrace', '波段回檔線'],
    ['gapUp', '向上缺口'], ['gapDown', '向下缺口'], ['rightShoulder', '右肩觀察區'],
    ['elliottA', '艾略特 A 浪'], ['elliottB', '艾略特 B 浪'], ['elliottC', '艾略特 C 浪'],
    ['macdDif', 'MACD DIF'], ['macdDea', 'MACD DEA'], ['macdHistUp', 'MACD 柱（正）'], ['macdHistDown', 'MACD 柱（負）'],
    ['volAmt', '上市成交金額'], ['volRatio', '量比'], ['volAvg', '均量'],
    ['ma100', '100 均線（均線組）'], ['ma13','13日均線（斐波那契）'], ['ma34','34日均線（斐波那契）'], ['ma55','55日均線（斐波那契多空）'], ['ma89','89日均線（斐波那契大方向）'], ['srRes', '壓力區色帶'], ['srSup', '支撐區色帶'],
    ['trendUp', '上升趨勢線'], ['trendDown', '下降趨勢線'],
    ['ma43d', '43MA 日生命線'], ['deduct', '扣抵倒數'], ['cbTemp', 'CB市場溫度'],
    ['marginQ', '融資四象限'], ['secondBuy', '第二買點標記'],
    ['htfUp', 'HTF動能柱（正）'], ['htfDown', 'HTF動能柱（負）'],
    ['chen36', '飛鳥36MA'], ['chen60', '飛鳥60MA'], ['chen250', '飛鳥250MA年線'], ['chenGate', '飛鳥三關價'],
    ['maDisp', '均線離散度線'], ['maDispExp', '離散度擴散中'], ['maDispConv', '離散度收斂中'],
    ['yunoWave', 'YUNO波浪狀態'], ['yunoSup', 'YUNO支撐階梯'], ['yunoRes', 'YUNO壓力階梯'],
    ['snrLine', 'SNR推進乾淨度線'], ['tnrLine', 'TNR趨勢效率線'],
  ];
  const kpi = (x, label, val, sub, c = '') => `<button class="kpi" data-x="${x}"><span>${label}</span><b class="${c}">${val}</b><small>${sub}</small></button>`;
  const ld = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v) } catch (e) { return d } };
  const sv = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch (e) {} };
  // 顏色儲存升級 v2：舊 v1 預設有多項同色，不再讀取，打開直接看到新的不同色預設；
  // 之後使用者自己改的顏色存在 v2，下次開啟保留
  let COL = { ...COL_DEF };
  for (const [k, v] of Object.entries(ld('txo.colors.v2', {})))
    if (k in COL_DEF && /^#[0-9a-f]{6}$/i.test(v)) COL[k] = v;
  let colOpen = true;   // 改色面板預設展開，避免使用者找不到
  let st = Object.assign({ tf: 'D', n: 120, off: 0, night: false, ma: [5, 10, 20, 60], cost: true }, ld('txo.k2', {}));
  // 型態指標設定：開關與使用者自己判斷的關鍵價位（左肩／頭部／頸線／費氏起算日），存在這台裝置
  let pat = Object.assign({ cloud: true, ma50200: true, cheng: true, pagoda: true, ma43: true, ma43d: true, levels: true, candle: true, lucas: true, retrace: true, gaps: true, hsWatch: true, left: '', head: '', neck: '', fibStart: '', lucasStart: '' }, ld('txo.pattern.v1', {}));
  // 上升／下降通道：錨點 A/B（日期+價位）決定基準線斜率，offset 是另一條平行軌的垂直距離（點，可正可負）
  // capOn/capPct：通道寬度上限試行（2026-12-20 起，預設開啟、12% 現價）——崩跌時自動通道
  // 寬度可達現價 21%，位置 % 與市場溫度通道分項被撐高；回測（2019-11~2026-12，1,734 根）
  // 顯示 12% 上限（約歷史 90 百分位、僅 8.8% 日子觸發）位置與後續走勢負相關略改善。
  // 每日回測排程追蹤中，沒用就移除。手動寬度超過上限時同樣以有效寬度顯示，原始值保留。
  let chan = Object.assign({ on: true, edit: false, mode: 'auto', a: null, b: null, offset: null, capOn: true, capPct: 12 }, ld('txo.channel.v1', {}));
  // 布林通道：中軌＝N 日 SMA，上下軌＝中軌 ± 倍數 × N 日收盤標準差（母體標準差，看盤軟體慣例）
  let bb = Object.assign({ on: true, period: 20, mult: 2 }, ld('txo.bollinger.v1', {}));
  // 亞當理論：start 留空＝自動抓最近波段高／低點當反射起點，填日期＝手動指定
  let adam = Object.assign({ on: true, start: '' }, ld('txo.adam.v1', {}));
  // 艾略特 ABC 情境投影：時間窗預設 A4／B8／C12 個交易日，C 浪中目標倍數預設 1.382（可調）
  let elliott = Object.assign({ on: true, aDays: 4, bDays: 8, cDays: 12, cRatio: 1.382 }, ld('txo.elliott.v1', {}));
  // 量價確認：W 底突破頸線的量比門檻（相對前 5 日均量）與金額參考線（億元），可調
  let qqqCfg = Object.assign({ on: true, zones: true, trend: true, edit: false, p: [20, 50, 100, 200], a: null, b: null }, ld('txo.qqqma.v1', {}));
  let volCfg = Object.assign({ on: true, macdOn: true, mtfOn: true, ratio: 1.5, amtYi: 12000 }, ld('txo.volmacd.v1', {}));
  // combo 組合測試改完 localStorage 後通知重讀設定，原地生效免整頁 reload 跳頂（2026-12-25檢測B6）
  window.addEventListener('txo-kchart-cfg-reload', e => {
    st = Object.assign({ tf: 'D', n: 120, off: 0, night: false, ma: [5, 10, 20, 60], cost: true }, ld('txo.k2', {}));
    pat = Object.assign({ cloud: true, ma50200: true, cheng: true, pagoda: true, ma43: true, ma43d: true, levels: true, candle: true, lucas: true, retrace: true, gaps: true, hsWatch: true, left: '', head: '', neck: '', fibStart: '', lucasStart: '' }, ld('txo.pattern.v1', {}));
    chan = Object.assign({ on: true, edit: false, mode: 'auto', a: null, b: null, offset: null, capOn: true, capPct: 12 }, ld('txo.channel.v1', {}));
    bb = Object.assign({ on: true, period: 20, mult: 2 }, ld('txo.bollinger.v1', {}));
    adam = Object.assign({ on: true, start: '' }, ld('txo.adam.v1', {}));
    elliott = Object.assign({ on: true, aDays: 4, bDays: 8, cDays: 12, cRatio: 1.382 }, ld('txo.elliott.v1', {}));
    qqqCfg = Object.assign({ on: true, zones: true, trend: true, edit: false, p: [20, 50, 100, 200], a: null, b: null }, ld('txo.qqqma.v1', {}));
    volCfg = Object.assign({ on: true, macdOn: true, mtfOn: true, ratio: 1.5, amtYi: 12000 }, ld('txo.volmacd.v1', {}));
    if (e.detail) e.detail.ack = true;
  });
  const cacheD = { d: null, m5: null, stocks: null, multi: null, loading: {} };

  async function load(kind) {
    if (cacheD[kind] || cacheD.loading[kind]) return cacheD.loading[kind];
    const url = kind === 'd' ? 'data/kline_d.json' : 'data/kline_5m.json';
    cacheD.loading[kind] = fetch(url + '?t=' + Math.floor(Date.now() / 600000), { cache: 'no-store' })
      .then(r => r.ok ? r.json() : null).catch(() => null).then(j => (cacheD[kind] = j || false));
    return cacheD.loading[kind];
  }

  // ---------- 資料整理 ----------
  function dailyBars() {
    const D = cacheD.d, mk = (S.market?.kline || []).map(b => ({ t: b.d, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v, live: b.live }));
    if (!D || !D.d) return mk;
    const out = D.d.map((d, i) => ({ t: d, o: D.o[i], h: D.h[i], l: D.l[i], c: D.c[i], v: D.v[i] }));
    const last = out.length ? out[out.length - 1].t : '';
    for (const b of mk) if (b.t > last) out.push(b);            // 接上 market.json 比較新的（或盤中即時）那幾天
    return out;
  }
  function group(bars, keyOf) {
    const out = []; let cur = null, key = null;
    for (const b of bars) {
      const k = keyOf(b);
      if (k !== key) { cur && out.push(cur); key = k; cur = { t: b.t, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v, night: b.night } }
      else { cur.h = Math.max(cur.h, b.h); cur.l = Math.min(cur.l, b.l); cur.c = b.c; cur.v += b.v }
    }
    cur && out.push(cur); return out;
  }
  const wkey = t => { const d = new Date(t + 'T00:00:00'); const day = (d.getDay() + 6) % 7; d.setDate(d.getDate() - day); return d.toISOString().slice(0, 10) };
  function minuteBars(step) {
    const M = cacheD.m5; if (!M || !M.bars) return [];
    let b = M.bars.map(x => {
      const dt = new Date((x[0] + 480) * 60000);                  // 轉成台灣時間（用 UTC 欄位讀）
      const t = dt.toISOString().slice(0, 16).replace('T', ' ');
      return { m: x[0], t, o: x[1], h: x[2], l: x[3], c: x[4], v: x[5], night: !!x[6] };
    });
    if (!st.night) b = b.filter(x => !x.night);
    if (step === 5) return b;
    // 以各盤開盤時間為起點分組：日盤 08:45、夜盤 15:00
    return group(b, x => {
      const hm = +x.t.slice(11, 13) * 60 + +x.t.slice(14, 16);
      const base = x.night ? 15 * 60 : 8 * 60 + 45;
      let mins = hm - base; if (mins < 0) mins += 24 * 60;      // 夜盤跨午夜
      const sessDay = x.night && hm < base ? new Date((x.m + 480 - 24 * 60) * 60000).toISOString().slice(0, 10) : x.t.slice(0, 10);
      return sessDay + (x.night ? 'N' : 'D') + Math.floor(mins / step);
    });
  }
  function bars() {
    if (st.tf === 'D') return dailyBars();
    if (st.tf === 'W') return group(dailyBars(), b => wkey(b.t));
    if (st.tf === 'M') return group(dailyBars(), b => b.t.slice(0, 7));
    return minuteBars(+st.tf);
  }
  const unit = () => ({ D: '日', W: '週', M: '月' }[st.tf] || '根');
  const lab = (b) => st.tf === 'M' ? b.t.slice(0, 7) : st.tf === 'W' ? b.t + ' 那週' : b.t;

  // ---------- 型態指標（只用台指期日 K） ----------
  function indicators(bars) {
    const C = bars.map(b => b.c), ma50 = Calc.sma(C, 50), ma200 = Calc.sma(C, 200);
    const ma87 = Calc.sma(C, 87), ma284 = Calc.sma(C, 284), ma43d = Calc.sma(C, 43);
    // 寶塔線10日（鄭詩翰口徑簡化版）：收盤破前10日最高高點翻紅、破前10日最低低點翻綠，狀態維持到反向翻
    const pagoda = bars.map(() => null), pagodaFlips = [];
    let pgState = null;
    bars.forEach((b, i) => {
      if (i >= 10) {
        const hh = Math.max(...bars.slice(i - 10, i).map(x => x.h));
        const ll = Math.min(...bars.slice(i - 10, i).map(x => x.l));
        if (b.c > hh && pgState !== 'red') { pgState = 'red'; pagodaFlips.push({ i, t: b.t, type: '翻紅' }) }
        else if (b.c < ll && pgState !== 'green') { pgState = 'green'; pagodaFlips.push({ i, t: b.t, type: '翻綠' }) }
      }
      pagoda[i] = pgState;
    });
    // 43月均線：月收盤的43個月平均。completed=只用已完成月份（回測口徑，無未來函數）；
    // incl=含本月最新收盤的盤中估算（本月未收盤會變）。
    const monthClose = new Map(); bars.forEach(b => monthClose.set(b.t.slice(0, 7), b.c));
    const mKeys = [...monthClose.keys()], mVals = mKeys.map(k => monthClose.get(k));
    const ma43Of = arr => arr.length >= 43 ? arr.slice(-43).reduce((a, x) => a + x, 0) / 43 : null;
    const ma43m = { completed: ma43Of(mVals.slice(0, -1)), incl: ma43Of(mVals),
                    months: mKeys.length, curMonth: mKeys[mKeys.length - 1] };
    // KD(9,3,3)：RSV 用近 9 日高低，K、D 各以 1/3 平滑，起始 50
    const kd = bars.map(() => null); let K = 50, D = 50;
    bars.forEach((b, i) => {
      if (i < 8) return;
      const w = bars.slice(i - 8, i + 1), hh = Math.max(...w.map(x => x.h)), ll = Math.min(...w.map(x => x.l));
      const rsv = hh === ll ? 50 : (b.c - ll) / (hh - ll) * 100;
      K = K * 2 / 3 + rsv / 3; D = D * 2 / 3 + K / 3; kd[i] = { k: K, d: D };
    });
    // 一目均衡：轉換線 9、基準線 26、先行帶往後移 26 根（雲帶＝先行帶 A/B 之間）
    const mid = (i, p) => i < p - 1 ? null
      : (Math.max(...bars.slice(i - p + 1, i + 1).map(x => x.h)) + Math.min(...bars.slice(i - p + 1, i + 1).map(x => x.l))) / 2;
    const ten = bars.map((_, i) => mid(i, 9)), kij = bars.map((_, i) => mid(i, 26));
    const cloudA = bars.map((_, i) => i < 26 || ten[i - 26] == null || kij[i - 26] == null ? null : (ten[i - 26] + kij[i - 26]) / 2);
    const spanB = bars.map((_, i) => mid(i, 52));
    const cloudB = bars.map((_, i) => i < 26 ? null : spanB[i - 26]);
    let cross = null;
    for (let i = 1; i < bars.length; i++) {
      if (ma50[i - 1] == null || ma200[i - 1] == null || ma50[i] == null || ma200[i] == null) continue;
      const a = ma50[i - 1] - ma200[i - 1], b = ma50[i] - ma200[i];
      if (a > 0 && b <= 0) cross = { t: bars[i].t, type: '死亡交叉' };
      if (a < 0 && b >= 0) cross = { t: bars[i].t, type: '黃金交叉' };
    }
    return { bars, ma50, ma200, ma87, ma284, ma43d, pagoda, pagodaFlips, ma43m, kd, ten, kij, cloudA, cloudB, spanB, cross, bb: bollinger(bars) };
  }
  // 布林通道（只用當根與之前 period-1 根收盤，無未來函數）
  function bollinger(bars) {
    const p = Math.max(2, Math.min(240, Math.round(+bb.period) || 20));
    const m = Math.max(0.1, Math.min(5, +bb.mult || 2));
    return bars.map((b, i) => {
      if (i < p - 1) return null;
      const w = bars.slice(i - p + 1, i + 1).map(x => x.c);
      const mid = w.reduce((s, x) => s + x, 0) / p;
      const sd = Math.sqrt(w.reduce((s, x) => s + (x - mid) ** 2, 0) / p);   // 母體標準差
      const upper = mid + m * sd, lower = mid - m * sd;
      return { mid, sd, upper, lower, period: p, mult: m,
               bandwidth: mid ? (upper - lower) / mid * 100 : null,
               pctB: upper > lower ? (b.c - lower) / (upper - lower) : null };
    });
  }
  function bbSection(ind) {
    const bars = ind.bars, L = bars[bars.length - 1], i = bars.length - 1, v = ind.bb?.[i];
    if (!L || !v) return '';
    const state = L.c > v.upper ? '收盤已突破上軌' : L.c < v.lower ? '收盤已跌破下軌'
      : v.pctB >= 0.8 ? '接近上軌' : v.pctB <= 0.2 ? '接近下軌' : '在通道內';
    const squeeze = v.bandwidth < 5 ? '帶寬很窄（擠壓中），代表波動壓縮；但 2019 年以來回測（42 次）擠壓後 20 日漲跌幅度反而比平常小（平均 4.6% vs 平常 5.0%），不要預設馬上出大方向'
      : v.bandwidth > 15 ? '帶寬很寬，代表近期波動劇烈，上下軌離現價很遠，參考性降低、追價風險高'
      : '帶寬在中間範圍';
    return `<section class="sec" id="bollinger-ind"><h2>布林通道（${v.period} 日 ±${v.mult}σ）</h2>
<p>台指期日 K（${L.t} 收 <b class="num">${n(L.c)}</b>）：<b style="color:#ff9dff">${state}</b>，%B <b class="num">${v.pctB.toFixed(2)}</b>（0＝下軌、0.5＝中軌、1＝上軌）；
${squeeze}。中軌就是 ${v.period} 日均線，價格在中軌<b>${L.c >= v.mid ? '上方' : '下方'}</b>（<b class="${cls(L.c - v.mid)}">${s(L.c - v.mid)}</b> 點）。這是狀態顯示，不是買賣訊號，也不改法人選擇權燈號。</p>
<div class="kpis">
${kpi('k-bb', '上軌', n(v.upper), `現價 ${s(L.c - v.upper)} 點`, cls(L.c - v.upper))}
${kpi('k-bb', `中軌（${v.period} 日均線）`, n(v.mid), `現價 ${s(L.c - v.mid)} 點`, cls(L.c - v.mid))}
${kpi('k-bb', '下軌', n(v.lower), `現價 ${s(L.c - v.lower)} 點`, cls(L.c - v.lower))}
${kpi('k-bb', '帶寬', v.bandwidth.toFixed(2) + '%', `標準差 σ ${n(v.sd)} 點；越窄越擠壓`, '')}
${kpi('k-bb', '%B', v.pctB.toFixed(2), state, v.pctB > 1 ? 'r' : v.pctB < 0 ? 'g' : '')}
</div>
<form class="form" id="bbForm"><div class="g3">
<label>週期（日）<input id="bbPeriod" type="number" inputmode="numeric" min="2" max="240" step="1" value="${v.period}"></label>
<label>倍數（σ）<input id="bbMult" type="number" inputmode="decimal" min="0.1" max="5" step="0.1" value="${v.mult}"></label>
</div>
<div class="seg"><button type="submit" class="pri">套用參數</button><button type="button" id="bbReset">回到 20 日 ±2σ</button><span class="muted">存在這台裝置；畫在日 K 圖上（切到「日」看），開關在上方。</span></div></form>
<ul class="cmp-why">
<li><b>怎麼算：</b>中軌＝${v.period} 日收盤平均，上下軌＝中軌 ± ${v.mult} 倍 ${v.period} 日收盤標準差（母體標準差）。</li>
<li><b>%B：</b>價格在通道裡的位置，1＝碰到上軌、0＝碰到下軌、0.5＝中軌；超過 1 是突破上軌，小於 0 是跌破下軌。強趨勢裡價格可以沿著上軌走（walk the band），碰到上軌不代表要跌。</li>
<li><b>帶寬：</b>（上軌 − 下軌）÷ 中軌。帶寬收窄到很低（擠壓）是波動壓縮，但回測顯示擠壓後 20 日幅度並不比平常大（42 次平均 4.6%、平常 5.0%），方向與幅度都不保證；帶寬突然放大代表波動正在擴張。</li>
<li><b>中軌：</b>就是 ${v.period} 日均線，常被當短線多空分界與回測支撐／壓力。</li>
</ul></section>`;
  }
  const addWeekdays = (iso, cnt) => {
    const d = new Date(iso + 'T00:00:00Z'); let left = cnt;
    while (left > 0) { d.setUTCDate(d.getUTCDate() + 1); const w = d.getUTCDay(); if (w !== 0 && w !== 6) left-- }
    return d.toISOString().slice(0, 10);
  };
  // 費氏時間窗：起算日為第 0 天，往後數 21／34 個交易日；未來日期只跳週末估算（未扣台股假日）
  function fibInfo(bars) {
    let start = pat.fibStart, auto = false;
    if (!start) { const w = bars.slice(-60); start = w.reduce((a, b) => b.l < a.l ? b : a, w[0]).t; auto = true }
    let idx = bars.findIndex(b => b.t >= start); if (idx < 0) idx = bars.length - 1;
    const at = cnt => idx + cnt < bars.length
      ? { t: bars[idx + cnt].t, est: false }
      : { t: addWeekdays(bars[bars.length - 1].t, idx + cnt - (bars.length - 1)), est: true };
    return { start: bars[idx].t, auto, elapsed: bars.length - 1 - idx, d21: at(21), d34: at(34) };
  }
  // 魯卡斯數時間窗：與費氏窗並列的另一組時間數列（11/18/29/47，Lucas 數列），
  // 起點自動用最近確認波段低點、可手動改。未驗證：費氏窗先前回測無明顯預測力，
  // 魯卡斯窗同樣只當提醒、回測中，時間到不代表轉折。
  function timeAt(bars, idx, cnt) {
    return idx + cnt < bars.length
      ? { t: bars[idx + cnt].t, est: false }
      : { t: addWeekdays(bars[bars.length - 1].t, idx + cnt - (bars.length - 1)), est: true };
  }
  function lucasInfo(bars) {
    let start = pat.lucasStart, auto = false;
    if (!start) {
      const lows = swingPoints(bars).filter(x => x.type === 'L');
      start = lows.length ? lows[lows.length - 1].t
        : bars.slice(-60).reduce((a, b) => b.l < a.l ? b : a, bars[bars.length - 1]).t;
      auto = true;
    }
    let idx = bars.findIndex(b => b.t >= start); if (idx < 0) idx = bars.length - 1;
    return { start: bars[idx].t, auto, elapsed: bars.length - 1 - idx,
             wins: [11, 18, 29, 47].map(c => ({ n: c, ...timeAt(bars, idx, c) })) };
  }
  // 波段回檔價位：近 90 根最大波段（高低點誰先誰後決定方向）。
  // 高→低的大跌段：反彈回檔位＝低點＋比例×波段幅度；低→高的大漲段：拉回支撐位＝高點−比例×幅度。
  function retraceInfo(bars) {
    const w = bars.slice(-90), off = bars.length - w.length;
    if (w.length < 30) return null;
    // 取幅度最大的方向波段：最大跌段（高→之後的低）vs 最大漲段（低→之後的高），
    // 不能直接拿全窗最高最低（可能低點在高點之前、跨了兩段行情）。
    let dd = null, runHi = { b: w[0], i: off };
    w.forEach((b, i) => { if (b.h > runHi.b.h) runHi = { b, i: off + i };
      const r = runHi.b.h - b.l; if (!dd || r > dd.range) dd = { hi: runHi, lo: { b, i: off + i }, range: r } });
    let up = null, runLo = { b: w[0], i: off };
    w.forEach((b, i) => { if (b.l < runLo.b.l) runLo = { b, i: off + i };
      const r = b.h - runLo.b.l; if (!up || r > up.range) up = { hi: { b, i: off + i }, lo: runLo, range: r } });
    const seg = dd.range >= up.range ? dd : up, hi = seg.hi, lo = seg.lo, range = seg.range;
    if (range <= 0) return null;
    const rebound = dd.range >= up.range;   // 跌段反彈看回檔壓力；漲段拉回看支撐
    const close = bars[bars.length - 1].c;
    const levels = [0.382, 0.5, 0.618, 0.765].map(r => {
      const p = rebound ? lo.b.l + r * range : hi.b.h - r * range;
      return { r, p, dist: p - close, distPct: (p / close - 1) * 100 };
    });
    const nowR = rebound ? (close - lo.b.l) / range : (hi.b.h - close) / range;
    return { hi: { t: hi.b.t, p: hi.b.h }, lo: { t: lo.b.t, p: lo.b.l }, range, rebound, levels, nowR, close };
  }
  // 跳空缺口：今日低 > 昨高＝向上缺口（區間在下方，常當支撐）；今日高 < 昨低＝向下缺口（區間在上方，常當壓力）。
  // 之後價格交易穿過缺口遠端＝已回補，只進到區間內＝部分回補。近月合約拼接的換月跳空也會被偵測到，要留意。
  function gapInfo(bars) {
    const close = bars[bars.length - 1].c, gaps = [];
    for (let i = Math.max(1, bars.length - 250); i < bars.length; i++) {
      const prev = bars[i - 1], cur = bars[i];
      let g = null;
      if (cur.l > prev.h) g = { type: 'up', i, t: cur.t, lo: prev.h, hi: cur.l };
      else if (cur.h < prev.l) g = { type: 'down', i, t: cur.t, lo: cur.h, hi: prev.l };
      if (!g) continue;
      g.size = g.hi - g.lo; g.status = '未回補'; g.fillT = '';
      for (let j = i + 1; j < bars.length; j++) {
        const b = bars[j];
        if ((g.type === 'up' && b.l <= g.lo) || (g.type === 'down' && b.h >= g.hi)) { g.status = '已回補'; g.fillT = b.t; break }
        if (b.l < g.hi && b.h > g.lo) g.status = '部分回補';
      }
      gaps.push(g);
    }
    const open = gaps.filter(g => g.status !== '已回補');
    const below = open.filter(g => g.hi < close).sort((a, b) => b.hi - a.hi)[0] || null;
    const above = open.filter(g => g.lo > close).sort((a, b) => a.lo - b.lo)[0] || null;
    return { gaps, open, below, above, recent: gaps.slice(-8).reverse(), close };
  }
  // 頭肩頂右肩觀察（嚴格偵測沒成立時的寬鬆候選，不硬判）：
  // 近 160 根最高波段高點當頭部候選，左邊前一個波段高點當左肩候選，
  // 頸線取頭部左右兩側波段低點平均，右肩取頭部之後、頸線低點之後的最高波段高點；
  // 右肩區＝右肩價 ±2%。未跌破頸線一律標「未確認」，突破頭部失效。
  function hsWatch(bars) {
    const alt = swingPoints(bars), lastI = bars.length - 1, close = bars[lastI].c;
    const recent = alt.filter(x => x.i >= lastI - 160);
    const heads = recent.filter(x => x.type === 'H');
    if (heads.length < 2) return null;
    const head = heads.reduce((a, x) => x.p > a.p ? x : a, heads[0]);
    const left = [...recent].reverse().find(x => x.type === 'H' && x.i < head.i);
    const neckL = [...recent].reverse().find(x => x.type === 'L' && x.i < head.i);
    const after = recent.filter(x => x.i > head.i);
    const neckR = after.filter(x => x.type === 'L').sort((a, b) => a.p - b.p)[0];
    if (!left || !neckL || !neckR) return null;
    const rightCands = after.filter(x => x.type === 'H' && x.i > neckR.i && x.p < head.p);
    const right = rightCands.length ? rightCands.reduce((a, x) => x.p > a.p ? x : a, rightCands[0]) : null;
    if (!right || head.p < Math.max(left.p, right.p) * 1.01) return null;
    const neck = (neckL.p + neckR.p) / 2;
    const strict = detectPattern(bars, alt)?.kind === '疑似頭肩頂';
    return { left, head, neckL, neckR, neck, right,
             zoneLo: right.p * 0.98, zoneHi: right.p * 1.02,
             target: neck - (head.p - neck), strict, close,
             status: close > head.p ? '已突破頭部，型態失效'
               : strict ? (close < neck ? '嚴格型態成立且已跌破頸線' : '嚴格型態成立，未跌破頸線（未確認）')
               : close < neck ? '寬鬆候選：現價在頸線候選下方，但型態未嚴格成立（未確認）'
               : '寬鬆候選：未跌破頸線（未確認）' };
  }
  const cleanPrice = v => String(v ?? '').replace(/[,，\s]/g, '');
  const patLevels = () => {
    const left = +cleanPrice(pat.left) || null, head = +cleanPrice(pat.head) || null, neck = +cleanPrice(pat.neck) || null;
    const target = head && neck && head > neck ? neck - (head - neck) : null;
    return { left, head, neck, target };
  };

  // ---------- 自動關鍵價位 ----------
  // 波段點：高點比左右各 5 根都高（低點反之）才算確認，避免把單日尖刺當支撐壓力。
  // 支撐／壓力由波段點群聚、近 10 日高低、整數關卡與既有指標（均線／雲帶／布林／通道）彙整，
  // 只是參考價位，不是買賣建議。日 K 是近月合約拼接，換月跳空可能讓舊價位失真。
  function swingPoints(bars, span = 5) {
    const out = [];
    for (let i = span; i < bars.length - span; i++) {
      const w = bars.slice(i - span, i + span + 1);
      if (bars[i].h === Math.max(...w.map(x => x.h)) && w.filter(x => x.h === bars[i].h).length === 1)
        out.push({ type: 'H', i, t: bars[i].t, p: bars[i].h });
      if (bars[i].l === Math.min(...w.map(x => x.l)) && w.filter(x => x.l === bars[i].l).length === 1)
        out.push({ type: 'L', i, t: bars[i].t, p: bars[i].l });
    }
    // 連續同型只留最極端的一個，得到高低交替的波段序列
    const alt = [];
    for (const s of out) {
      const last = alt[alt.length - 1];
      if (last && last.type === s.type) {
        if ((s.type === 'H' && s.p > last.p) || (s.type === 'L' && s.p < last.p)) alt[alt.length - 1] = s;
      } else alt.push(s);
    }
    return alt;
  }
  function detectPattern(bars, alt) {
    const lastI = bars.length - 1, L = bars[lastI];
    // 形成中型態：最後一個已確認波段之後的極值，右邊還沒滿 5 根、波段未確認，
    // 但價格已離開極值 1% 以上，先當「暫定波段點」參與偵測並標明形成中。
    // （例：第二底剛出現 2 根就反彈，不加這步，W 底要等 5 根後才看得到。）
    const alt2 = [...alt], lastSw = alt[alt.length - 1];
    if (lastSw && lastI - lastSw.i >= 2) {
      const tail = bars.slice(lastSw.i + 1);
      if (lastSw.type === 'H') {
        const m = tail.reduce((a, b) => b.l < a.l ? b : a, tail[0]);
        const mi = bars.indexOf(m);
        if (mi < lastI && m.l < lastSw.p && L.c / m.l - 1 >= 0.01)
          alt2.push({ type: 'L', i: mi, t: m.t, p: m.l, prov: true });
      } else {
        const m = tail.reduce((a, b) => b.h > a.h ? b : a, tail[0]);
        const mi = bars.indexOf(m);
        if (mi < lastI && m.h > lastSw.p && 1 - L.c / m.h >= 0.01)
          alt2.push({ type: 'H', i: mi, t: m.t, p: m.h, prov: true });
      }
    }
    const recent = alt2.filter(s => s.i >= lastI - 150);
    // 頭肩頂／底：H-L-H-L-H（或反向），頭部明顯高／低於雙肩，頸線兩點接近
    for (let k = recent.length - 5; k >= 0; k--) {
      const [a, b, c, d, e] = recent.slice(k, k + 5);
      if (lastI - e.i > 60 || e.i - a.i > 120) continue;
      if (a.type === 'H' && c.p > a.p * 1.015 && c.p > e.p * 1.015
          && Math.abs(a.p - e.p) / c.p < 0.04 && Math.abs(b.p - d.p) / c.p < 0.03) {
        const neck = (b.p + d.p) / 2;
        return { kind: '疑似頭肩頂', left: a.p, head: c.p, neck, target: neck - (c.p - neck),
                 basis: `左肩 ${a.t} ${n(a.p)}、頭部 ${c.t} ${n(c.p)}、右肩 ${e.t} ${n(e.p)}，頸線取 ${b.t} 與 ${d.t} 兩低點平均` };
      }
      if (a.type === 'L' && c.p < a.p * 0.985 && c.p < e.p * 0.985
          && Math.abs(a.p - e.p) / c.p < 0.04 && Math.abs(b.p - d.p) / c.p < 0.03) {
        const neck = (b.p + d.p) / 2;
        return { kind: '疑似頭肩底', left: a.p, head: c.p, neck, target: neck + (neck - c.p),
                 basis: `左肩 ${a.t} ${n(a.p)}、頭部 ${c.t} ${n(c.p)}、右肩 ${e.t} ${n(e.p)}，頸線取 ${b.t} 與 ${d.t} 兩高點平均` };
      }
    }
    // 雙頂／雙底：兩高（低）接近，中間回檔（反彈）夠深
    for (let k = recent.length - 3; k >= 0; k--) {
      const [a, b, c] = recent.slice(k, k + 3);
      if (lastI - c.i > 60 || c.i - a.i < 10 || c.i - a.i > 90) continue;
      if (a.type === 'H' && Math.abs(a.p - c.p) / a.p < 0.015 && b.p < Math.min(a.p, c.p) * 0.975) {
        const head = (a.p + c.p) / 2, confirmed = L.c < b.p;
        return { kind: '疑似雙頂（M頭）', left: a.p, head, neck: b.p, target: b.p - (head - b.p),
                 status: confirmed ? '已跌破頸線確認' : '形成中，尚未跌破頸線',
                 invalid: Math.max(a.p, c.p), pts: [a, b, c],
                 basis: `兩高點 ${a.t} ${n(a.p)} 與 ${c.t} ${n(c.p)}（差 ${(Math.abs(a.p - c.p) / a.p * 100).toFixed(2)}%，隔 ${c.i - a.i} 根）接近，頸線取中間低點 ${b.t} ${n(b.p)}${c.prov ? '；第二高點右邊未滿 5 根，波段尚未確認' : ''}` };
      }
      if (a.type === 'L' && Math.abs(a.p - c.p) / a.p < 0.015 && b.p > Math.max(a.p, c.p) * 1.025) {
        const head = (a.p + c.p) / 2, confirmed = L.c > b.p;
        return { kind: '疑似雙底（W底）', left: a.p, head, neck: b.p, target: b.p + (b.p - head),
                 status: confirmed ? '已突破頸線確認' : '形成中，尚未突破頸線',
                 invalid: Math.min(a.p, c.p), pts: [a, b, c],
                 basis: `兩低點 ${a.t} ${n(a.p)} 與 ${c.t} ${n(c.p)}（差 ${(Math.abs(a.p - c.p) / a.p * 100).toFixed(2)}%，隔 ${c.i - a.i} 根）接近，頸線取中間反彈高點 ${b.t} ${n(b.p)}${c.prov ? '；第二底右邊未滿 5 根，波段尚未確認，先以暫定低點看待' : ''}` };
      }
    }
    return null;
  }

  // Edith 真假 W 底檢核表（2026-12-20）：五項自動打勾/打叉＋健康分數。
  // 健康＝第二底賣壓減弱、探底量縮反彈增量、突破下降趨勢線、帶量突破頸線站穩、高低點墊高；
  // 假＝持續破底放量下殺、反彈無力遇壓、頸線假突破、突破後放量失守、高低點下移。
  // 判定口徑寫死（上市成交金額 turnover 對照日期；無量資料該項標待確認不編造）：
  // 1 第二底低點不低於第一底（墊高或持平）且第二底當日收盤離低點回收幅度≥第一底
  // 2 第二底前後3日均額 < 第一底前後3日均額（探底量縮）且第二底後反彈日均額 > 第二底均額（反彈增量）
  // 3 下降趨勢線＝第一底前90根最高高點連頸線高點延伸至今，收盤站上才算突破
  // 4 收盤突破頸線且當日量比（對前5日均額）≥門檻且金額達參考線，之後未收回頸線下
  // 5 第二底後最近波段低點墊高（>第二底）且最近波段高點高於前一個反彈高點；未形成波段先看近5日低點>第二底
  function wChecklist(bars) {
    const pat = detectPattern(bars, swingPoints(bars));
    if (!pat?.kind.includes('雙底') || !pat.pts) return null;
    const [a, b, c] = pat.pts, L = bars[bars.length - 1], lastI = bars.length - 1;
    const to = (S.market?.turnover || []).filter(x => x.amt > 0);
    const amtOn = date => to.find(x => x.d === date)?.amt ?? null;
    const amtAvgAround = (date, before, after) => {
      const i = to.findIndex(x => x.d === date); if (i < 0) return null;
      const w = to.slice(Math.max(0, i - before), i + after + 1);
      return w.length ? w.reduce((s2, x) => s2 + x.amt, 0) / w.length : null;
    };
    const rec = pt => { const bar = bars[pt.i]; return bar.h > bar.l ? (bar.c - bar.l) / (bar.h - bar.l) : 0 };
    const c1 = c.p >= a.p * 0.999 && rec(c) >= rec(a) * 0.8;
    const amtA = amtAvgAround(a.t, 1, 1), amtC = amtAvgAround(c.t, 1, 1);
    const rebound = bars.slice(c.i + 1, Math.min(lastI + 1, c.i + 6)).map(x => amtOn(x.t)).filter(x => x != null);
    const amtReb = rebound.length ? rebound.reduce((s2, x) => s2 + x, 0) / rebound.length : null;
    const c2 = (amtA == null || amtC == null || amtReb == null) ? null : (amtC < amtA && amtReb > amtC);
    let hiI = Math.max(0, a.i - 90);
    for (let i = hiI; i < a.i; i++) if (bars[i].h > bars[hiI].h) hiI = i;
    const slope = b.i > hiI ? (b.p - bars[hiI].h) / (b.i - hiI) : 0;
    const trendToday = bars[hiI].h + slope * (lastI - hiI);
    const c3 = slope < 0 && L.c > trendToday;
    const broke = bars.slice(c.i + 1).findIndex(x => x.c > pat.neck);
    let c4 = false, c4note = `尚未突破頸線 ${n(pat.neck)}（距 ${n(pat.neck - L.c)} 點）`;
    if (broke >= 0) {
      const bi = c.i + 1 + broke, bd = bars[bi].t;
      const i2 = to.findIndex(x => x.d === bd);
      const ratio = i2 >= 5 ? to[i2].amt / (to.slice(i2 - 5, i2).reduce((s2, x) => s2 + x.amt, 0) / 5) : null;
      const held = bars.slice(bi).every(x => x.c >= pat.neck * 0.995);
      c4 = held && ratio != null && ratio >= volCfg.ratio && to[i2].amt >= (volCfg.amtYi || 0) * 1e8;
      c4note = `${bd} 收盤突破頸線，量比 ${ratio == null ? '–' : ratio.toFixed(2)} 倍（門檻 ${volCfg.ratio}），${held ? '之後未收回頸線下' : '之後已收回頸線下＝假突破警訊'}`;
    }
    const swAfter = swingPoints(bars).filter(x => x.i > c.i);
    const lastLow = swAfter.filter(x => x.type === 'L').pop();
    const highsAfter = swAfter.filter(x => x.type === 'H');
    const recentLow = Math.min(...bars.slice(-5).map(x => x.l));
    const c5 = (lastLow ? lastLow.p > c.p : recentLow > c.p)
      && (highsAfter.length >= 2 ? highsAfter[highsAfter.length - 1].p > highsAfter[highsAfter.length - 2].p
          : L.c > c.p * 1.05);
    const items = [
      { name: '第二底賣壓減弱', ok: c1, note: `第一底 ${a.t} ${n(a.p)}、第二底 ${c.t} ${n(c.p)}（${c.p >= a.p ? '墊高 ' + n(c.p - a.p) : '低 ' + n(a.p - c.p)} 點）；第二底當日收盤回收幅度 ${(rec(c) * 100).toFixed(0)}% vs 第一底 ${(rec(a) * 100).toFixed(0)}%` },
      { name: '探底量縮、反彈增量', ok: c2, note: amtA == null ? '上市成交金額資料對不到兩底日期，待確認不編造'
          : `第一底前後均額 ${yi(amtA)}、第二底 ${yi(amtC)}（${amtC < amtA ? '量縮' : '未量縮'}）、反彈日均額 ${amtReb == null ? '–' : yi(amtReb)}（${amtReb > amtC ? '增量' : '未增量'}）` },
      { name: '突破下降趨勢線', ok: c3, note: `趨勢線 ${bars[hiI].t} 高 ${n(bars[hiI].h)} 連頸線高點 ${b.t} ${n(b.p)}，今天線在 ${n(trendToday)}，收盤 ${n(L.c)} 在線${L.c > trendToday ? '上' : '下 ' + n(trendToday - L.c) + ' 點'}` },
      { name: '帶量突破頸線站穩', ok: c4, note: c4note },
      { name: '高低點墊高', ok: c5, note: `${lastLow ? '第二底後波段低點 ' + lastLow.t + ' ' + n(lastLow.p) : '近5日低點 ' + n(recentLow)} vs 第二底 ${n(c.p)}；${highsAfter.length >= 2 ? '最近波段高點 ' + n(highsAfter[highsAfter.length - 1].p) + ' vs 前高 ' + n(highsAfter[highsAfter.length - 2].p) : '波段高點尚未形成兩個，先看收盤離第二底 ' + (L.c / c.p * 100 - 100).toFixed(1) + '%'}` },
    ];
    const score = items.filter(x => x.ok === true).length;
    const known = items.filter(x => x.ok != null).length;
    const verdict = L.c < pat.invalid ? '已跌破兩底低點，W 底失效（假 W 底/地獄列車劇本）'
      : score >= 4 ? '健康 W 底特徵多，頸線確認後可信度高'
      : score >= 2 ? '形成中、條件未齊：還不能當健康 W 底，缺的項目就是要等的確認'
      : '假 W 底特徵多：反彈先當修正，守失效價、不追';
    // 每日記錄供 08:35 驗證（同日覆寫，保留最近 120 筆）
    try {
      const log = ld('txo.wchecklog', []).filter(x => x.d !== L.t);
      log.push({ d: L.t, close: L.c, neck: pat.neck, invalid: pat.invalid, score, known,
                 items: items.map(x => x.ok === null ? '?' : x.ok ? 1 : 0) });
      sv('txo.wchecklog', log.slice(-120));
    } catch (e) {}
    return { pat, items, score, known, verdict, date: L.t, close: L.c };
  }
  function wCheckSection(ind) {
    const w = wChecklist(ind.bars);
    if (!w) return '';
    const mark = ok => ok === null ? '<b class="num">？待確認</b>' : ok ? '<b class="r">✓ 符合</b>' : '<b class="g">✗ 不符合</b>';
    return `<div class="calc" id="w-check"><p><b style="color:#fff;font-size:17px">真假 W 底檢核表（Edith）</b>
<span class="bd">健康分數 ${w.score}/${w.known}${w.known < 5 ? '（1 項待確認）' : ''}</span></p>
<p><b>判讀：${w.verdict}。</b>頸線 <b class="c-neck">${n(w.pat.neck)}</b> 未帶量突破站穩前，W 底只是形成中；跌破 <b class="c-inv">${n(w.pat.invalid)}</b> 失效。檢核是確認清單不是預測，分數低不等於馬上跌、高也不保證漲；每日記錄供 08:35 對照後續走勢驗證，⑦準確度列待驗證。</p>
<ul class="cmp-why">${w.items.map(x => `<li>${mark(x.ok)} <b>${x.name}：</b>${x.note}</li>`).join('')}</ul></div>`;
  }
  // ---------- K 棒型態自動偵測 ----------
  // 同一形狀在高檔／低檔意義相反（錘子 vs 上吊、倒錘 vs 射擊之星），
  // 所以先看位置（近 20 日區間百分位）與前 5 日趨勢，再給型態名稱。
  // 型態只是「多空拉鋸的痕跡」，需隔日確認，不是買賣建議。
  function candlePatterns(bars) {
    const out = [], N = bars.length;
    const body = b => Math.abs(b.c - b.o), range = b => Math.max(1, b.h - b.l);
    const upper = b => b.h - Math.max(b.o, b.c), lower = b => Math.min(b.o, b.c) - b.l;
    const bull = b => b.c > b.o, bear = b => b.c < b.o;
    for (let i = Math.max(20, N - 180); i < N; i++) {
      const b = bars[i], p = bars[i - 1], p2 = bars[i - 2];
      if (b.closeOnly || (b.o === b.h && b.h === b.l && b.l === b.c)) continue; // OHLC以收盤暫代，停判型態（B11）
      const w20 = bars.slice(i - 19, i + 1);
      const hi20 = Math.max(...w20.map(x => x.h)), lo20 = Math.min(...w20.map(x => x.l));
      const pos = hi20 > lo20 ? (b.c - lo20) / (hi20 - lo20) : 0.5;
      const ctx = pos >= 0.67 ? '高檔' : pos <= 0.33 ? '低檔' : '盤整區';
      const trend5 = p.c / bars[i - 6].c - 1;
      const afterFall = trend5 < -0.01 || pos <= 0.33, afterRise = trend5 > 0.01 || pos >= 0.67;
      const cand = [];
      const add = (pri, name, bias, note) => cand.push({ pri, i, t: b.t, name, bias, ctx, note });
      const bd = body(b), rg = range(b), up = upper(b), dn = lower(b);
      // 三根：晨星／夜星
      if (bear(p2) && body(p2) > range(p2) * 0.5 && body(p) < range(p) * 0.35
          && bull(b) && bd > rg * 0.5 && b.c > (p2.o + p2.c) / 2 && afterFall)
        add(90, '晨星', '偏多', '大跌後小實體止跌、再拉出長紅收回跌幅一半以上，空方力道轉弱的痕跡');
      if (bull(p2) && body(p2) > range(p2) * 0.5 && body(p) < range(p) * 0.35
          && bear(b) && bd > rg * 0.5 && b.c < (p2.o + p2.c) / 2 && afterRise)
        add(90, '夜星', '偏空', '大漲後小實體停滯、再拉出長黑跌回漲幅一半以下，多方力道轉弱的痕跡');
      // 三根：三白兵／三烏鴉
      const t3 = [p2, p, b];
      if (t3.every(x => bull(x) && body(x) > range(x) * 0.55 && upper(x) < body(x) * 0.35)
          && p.c > p2.c && b.c > p.c && p.o > p2.o && p.o < p2.c && b.o > p.o && b.o < p.c)
        add(85, '三白兵', '偏多', '連三根長紅、收盤逐日墊高，買盤持續進場；高檔出現要防追價過熱');
      if (t3.every(x => bear(x) && body(x) > range(x) * 0.55 && lower(x) < body(x) * 0.35)
          && p.c < p2.c && b.c < p.c && p.o < p2.o && p.o > p2.c && b.o < p.o && b.o > p.c)
        add(85, '三烏鴉', '偏空', '連三根長黑、收盤逐日下移，賣壓持續；低檔出現要防恐慌殺低');
      // 兩根：吞噬
      if (bear(p) && bull(b) && b.c >= p.o && b.o <= p.c && bd > body(p))
        add(80, '多頭吞噬', '偏多', '長紅實體完全包住前一根長黑，低檔出現代表買盤把賣壓整根吃掉');
      if (bull(p) && bear(b) && b.o >= p.c && b.c <= p.o && bd > body(p))
        add(80, '空頭吞噬', '偏空', '長黑實體完全包住前一根長紅，高檔出現代表賣壓把買盤整根吃掉');
      // 兩根：貫穿線／烏雲罩頂
      if (bear(p) && body(p) > range(p) * 0.5 && bull(b) && b.o < p.c && b.c > (p.o + p.c) / 2 && b.c < p.o)
        add(70, '貫穿線', '偏多', '開低後拉回收復前根長黑一半以上，低檔有買盤承接');
      if (bull(p) && body(p) > range(p) * 0.5 && bear(b) && b.o > p.c && b.c < (p.o + p.c) / 2 && b.c > p.o)
        add(70, '烏雲罩頂', '偏空', '開高後殺回收盤跌回前根長紅一半以下，高檔有賣壓倒貨');
      // 兩根：孕線
      if (body(p) > range(p) * 0.55 && bd < body(p) * 0.45
          && Math.max(b.o, b.c) <= Math.max(p.o, p.c) && Math.min(b.o, b.c) >= Math.min(p.o, p.c))
        add(60, bear(p) ? '多頭孕線' : '空頭孕線', bear(p) ? '偏多' : '偏空',
            '小實體完全躲在前根大實體裡面，原方向力道停頓，要看隔日往哪邊突破');
      // 單根：十字線家族
      if (bd <= rg * 0.1) {
        if (up >= rg * 0.55 && dn <= rg * 0.15) add(65, '墓碑十字', '偏空', '開盤收盤都在低點附近、留長上影線，盤中拉高被打回');
        else if (dn >= rg * 0.55 && up <= rg * 0.15) add(65, '蜻蜓十字', '偏多', '開盤收盤都在高點附近、留長下影線，盤中殺低被拉回');
        else add(55, '十字線', '中性', '開收幾乎同價，多空拉鋸；高檔是警訊、低檔是止跌觀察，方向看隔日');
      }
      // 單根：長下影（錘子／上吊）、長上影（倒錘／射擊之星）
      if (bd > rg * 0.08 && bd <= rg * 0.4 && dn >= bd * 2 && up <= bd * 0.6) {
        if (afterFall && !afterRise) add(75, '錘子線', '偏多', '低檔留長下影線，殺低有買盤拉回，是止跌觀察訊號');
        else if (afterRise) add(75, '上吊線', '偏空', '形狀同錘子但出現在高檔，盤中曾被殺低，是獲利了結警訊');
      }
      if (bd > rg * 0.08 && bd <= rg * 0.4 && up >= bd * 2 && dn <= bd * 0.6) {
        if (afterRise && !afterFall) add(75, '射擊之星', '偏空', '高檔留長上影線，拉高被賣壓打回，是轉弱警訊');
        else if (afterFall) add(75, '倒錘線', '偏多', '形狀同射擊之星但出現在低檔，盤中曾嘗試拉高，是止跌觀察訊號');
      }
      if (cand.length) out.push(cand.sort((x, y) => y.pri - x.pri)[0]);
    }
    return out;
  }
  function autoLevels(ind) {
    const bars = ind.bars, L = bars[bars.length - 1], i = bars.length - 1;
    if (!L || bars.length < 60) return null;
    const alt = swingPoints(bars);
    const pattern = detectPattern(bars, alt);
    const cand = [];
    const add = (p, label, basis, strength) => { if (p && p > 0) cand.push({ p, label, basis, strength }) };
    // 波段點群聚：近 120 根內、價格差 0.6% 內的波段點併成一個價位，碰觸次數越多越重要
    const recentSw = alt.filter(s => s.i >= i - 120);
    const clusters = [];
    for (const s of recentSw) {
      const cl = clusters.find(c => Math.abs(c.p - s.p) / s.p < 0.006);
      if (cl) { cl.pts.push(s); cl.p = cl.pts.reduce((a, x) => a + x.p, 0) / cl.pts.length }
      else clusters.push({ p: s.p, pts: [s] });
    }
    for (const cl of clusters) {
      const kinds = [...new Set(cl.pts.map(s => s.type === 'H' ? '波段高點' : '波段低點'))].join('／');
      add(cl.p, kinds, cl.pts.map(s => `${s.t} ${n(s.p)}`).join('、') + (cl.pts.length > 1 ? `（${cl.pts.length} 次碰觸）` : ''),
          2 + cl.pts.length);
    }
    const w10 = bars.slice(-10);
    const hi10 = w10.reduce((a, b) => b.h > a.h ? b : a, w10[0]);
    const lo10 = w10.reduce((a, b) => b.l < a.l ? b : a, w10[0]);
    add(hi10.h, '近 10 日高點', `${hi10.t} 高點（波段未確認）`, 2);
    add(lo10.l, '近 10 日低點', `${lo10.t} 低點（波段未確認）`, 2);
    // 近 20 日高／低點群聚：同價位附近被碰 2 次以上，代表短線有人守／有人賣
    for (const [key, label] of [['h', '近 20 日高點群'], ['l', '近 20 日低點群']]) {
      const groups = [];
      for (const b of bars.slice(-20)) {
        const g = groups.find(x => Math.abs(x.p - b[key]) / b[key] < 0.006);
        if (g) { g.pts.push(b); g.p = g.pts.reduce((a, x) => a + x[key], 0) / g.pts.length }
        else groups.push({ p: b[key], pts: [b] });
      }
      for (const g of groups) if (g.pts.length >= 2)
        add(g.p, label, g.pts.map(b => `${b.t} ${n(b[key])}`).join('、') + `（${g.pts.length} 次碰觸）`, 2 + g.pts.length);
    }
    add(Math.ceil((L.c + 1) / 500) * 500, '整數關卡', '上方最近的 500 點整數', 1);
    add(Math.floor((L.c - 1) / 500) * 500, '整數關卡', '下方最近的 500 點整數', 1);
    add(ind.ma50[i], '50 日線', '50 日均線位置', 2);
    add(ind.ma200[i], '200 日線', '200 日均線位置', 2);
    if (ind.cloudA[i] != null) {
      add(Math.max(ind.cloudA[i], ind.cloudB[i]), '雲帶上緣', '一目均衡雲帶上緣', 2);
      add(Math.min(ind.cloudA[i], ind.cloudB[i]), '雲帶下緣', '一目均衡雲帶下緣', 2);
    }
    if (ind.bb?.[i]) {
      add(ind.bb[i].upper, '布林上軌', '布林通道上軌', 1);
      add(ind.bb[i].mid, '布林中線', '20 日均線（布林中軌）', 2);
      add(ind.bb[i].lower, '布林下軌', '布林通道下軌', 1);
    }
    if (bars.length >= 90) {
      const at = channelAt(bars, ensureChan(bars), i);
      add(at.upper, '通道上軌', '上升／下降通道上軌（今天）', 2);
      add(at.lower, '通道下軌', '上升／下降通道下軌（今天）', 2);
    }
    // 太接近的價位只留依據較強的一個，避免清單重複
    cand.sort((a, b) => b.strength - a.strength);
    const levels = [];
    for (const c of cand) {
      const near = levels.find(x => Math.abs(x.p - c.p) / c.p < 0.0035);
      if (near) { if (!near.basis.includes(c.label)) near.basis += `；另有${c.label} ${n(c.p)}` }
      else levels.push(c);
    }
    for (const x of levels) {
      x.type = x.p > L.c ? '壓力' : '支撐';
      // 標籤講清楚翻轉：低點群在現價上方＝已跌破轉壓力；高點群在現價下方＝已突破轉支撐（不是標反）
      if (x.type === '壓力' && /低點/.test(x.label)) x.label += '（已跌破，轉壓力）';
      if (x.type === '支撐' && /高點/.test(x.label)) x.label += '（已突破，轉支撐）';
      x.dist = x.p - L.c; x.distPct = x.dist / L.c * 100;
    }
    levels.sort((a, b) => b.p - a.p);
    const resistance = levels.filter(x => x.p > L.c).sort((a, b) => a.p - b.p)[0] || null;
    const support = levels.filter(x => x.p < L.c).sort((a, b) => b.p - a.p)[0] || null;
    // 頸線候選：型態頸線優先，否則取現價下方最近的波段低點群聚
    const neckCand = pattern ? { p: pattern.neck, basis: `${pattern.kind}頸線` }
      : (() => {
          const lows = clusters.filter(cl => cl.p < L.c && cl.pts.some(s => s.type === 'L'))
            .sort((a, b) => b.p - a.p)[0];
          return lows ? { p: lows.p, basis: `下方最近波段低點（${lows.pts.map(s => s.t).join('、')}）` } : null;
        })();
    return { levels, resistance, support, neckCand, pattern, swings: alt.slice(-8), close: L.c, date: L.t };
  }
  // 有效關鍵價位：手動填的優先，空白用自動判斷
  function effLevels(ind) {
    const man = patLevels(), auto = autoLevels(ind);
    const left = man.left ?? auto?.pattern?.left ?? null;
    const head = man.head ?? auto?.pattern?.head ?? null;
    const neck = man.neck ?? auto?.neckCand?.p ?? null;
    const target = (man.head && man.neck) ? man.target : (auto?.pattern?.target ?? man.target);
    return { left, head, neck, target, auto,
             src: { left: man.left ? '手動' : left ? '自動判斷' : '',
                    head: man.head ? '手動' : head ? '自動判斷' : '',
                    neck: man.neck ? '手動' : neck ? '自動判斷' : '' } };
  }

  // ---------- QQQ 圖手法：多組均線＋支撐壓力區色帶＋單條趨勢線 ----------
  // 來源：使用者提供的 QQQ 日線截圖（短均綠、藍色雙均下彎壓制、橘色雙均支撐、
  // 水平支撐壓力色帶、下降趨勢線、成交量）。套到台指期日K：均線組預設
  // 20/50/100/200（週期可調、顏色可改）；壓力/支撐區不是單一線，而是
  // 波段高低點群聚＋近180根成交密集區（量價分布）合併出的區間上下緣；
  // 趨勢線自動連波段高點（下降）或低點（上升），可拖曳錨點。
  function maGroupInfo(bars) {
    const C = bars.map(b => b.c), i = bars.length - 1;
    const periods = (qqqCfg.p || [20, 50, 100, 200]).map(v => Math.max(2, Math.min(400, Math.round(+v) || 20)));
    const series = periods.map(p => Calc.sma(C, p));
    const vals = series.map(a => a[i]);
    const slopes = series.map(a => a[i] != null && a[i - 5] != null ? a[i] - a[i - 5] : null);
    const order = vals.every(v => v != null)
      ? (vals.every((v, j) => !j || vals[j - 1] >= v) ? '多頭排列'
        : vals.every((v, j) => !j || vals[j - 1] <= v) ? '空頭排列' : '均線糾結')
      : '資料不足';
    const above = vals.filter(v => v != null && bars[i].c >= v).length;
    return { periods, series, vals, slopes, order, above, close: bars[i].c, date: bars[i].t };
  }
  function srZones(bars) {
    const i = bars.length - 1, L = bars[i];
    if (!L || bars.length < 120) return null;
    const alt = swingPoints(bars).filter(s => s.i >= i - 180);
    const clusters = [];
    for (const s of alt) {
      const cl = clusters.find(c => Math.abs(c.p - s.p) / s.p < 0.006);
      if (cl) { cl.pts.push(s); cl.p = cl.pts.reduce((a, x) => a + x.p, 0) / cl.pts.length }
      else clusters.push({ p: s.p, pts: [s] });
    }
    // 成交密集區：近180根以0.5%價位分箱，典型價×量累積，取量最大的箱
    const w = bars.slice(-180), binW = L.c * 0.005, bins = new Map();
    let totV = 0;
    for (const b of w) {
      const tp = (b.h + b.l + b.c) / 3, key = Math.floor(tp / binW);
      bins.set(key, (bins.get(key) || 0) + b.v); totV += b.v;
    }
    const topBins = [...bins.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6)
      .map(([k, v]) => ({ p: (k + 0.5) * binW, share: totV ? v / totV * 100 : null }));
    const raw = [
      ...clusters.map(cl => ({ p: cl.p, touches: cl.pts.length, basis: `波段點 ${cl.pts.map(s => s.t.slice(5)).join('、')}（${cl.pts.length}次）`, volShare: 0 })),
      ...topBins.map(b => ({ p: b.p, touches: 0, basis: b.share == null ? '成交密集（無量資料）' : `成交密集（近180根量 ${b.share.toFixed(1)}%）`, volShare: b.share })),
    ];
    // 接近的合併成區：區間上下緣＝中心±0.35%（至少涵蓋群聚點範圍）
    const zones = [];
    for (const r of raw.sort((a, b) => b.touches + b.volShare - a.touches - a.volShare)) {
      const z = zones.find(z => Math.abs(z.p - r.p) / r.p < 0.007);
      if (z) { z.touches += r.touches; z.volShare = (z.volShare == null && r.volShare == null) ? null : (z.volShare || 0) + (r.volShare || 0); z.basis += '；' + r.basis;
               z.lo = Math.min(z.lo, r.p); z.hi = Math.max(z.hi, r.p) }
      else zones.push({ p: r.p, lo: r.p, hi: r.p, touches: r.touches, volShare: r.volShare, basis: r.basis });
    }
    for (const z of zones) {
      const half = Math.max(z.p * 0.0035, (z.hi - z.lo) / 2);
      z.lo = z.p - half; z.hi = z.p + half;
      z.type = z.lo > L.c ? '壓力區' : z.hi < L.c ? '支撐區' : '現價所在區';
      z.dist = z.type === '壓力區' ? z.lo - L.c : z.type === '支撐區' ? z.hi - L.c : 0;
      z.score = z.touches * 2 + (z.volShare || 0);
    }
    zones.sort((a, b) => b.p - a.p);
    const res = zones.filter(z => z.type === '壓力區').sort((a, b) => a.lo - b.lo);
    const sup = zones.filter(z => z.type === '支撐區').sort((a, b) => b.hi - a.hi);
    const inside = zones.find(z => z.type === '現價所在區') || null;
    return { zones, res1: res[0] || null, res2: res[1] || null, sup1: sup[0] || null, sup2: sup[1] || null,
             inside, close: L.c, date: L.t };
  }
  function autoTrend(bars) {
    const i = bars.length - 1;
    const down = bars[i].c < bars.slice(-90).reduce((a, b) => a + b.c, 0) / 90;
    const alt = swingPoints(bars).filter(s => s.i >= i - 150 && s.type === (down ? 'H' : 'L'));
    if (alt.length >= 2) {
      // 錨點A＝期間最極端波段點，B＝其後同向但較不極端、至少隔20根的波段點
      const A = alt.reduce((m, s) => (down ? s.p > m.p : s.p < m.p) ? s : m, alt[0]);
      const after = alt.filter(s => s.i >= A.i + 20 && (down ? s.p < A.p : s.p > A.p));
      if (after.length) {
        const B = after[after.length - 1];
        return { dir: down ? 'down' : 'up', a: { t: A.t, p: Math.round(A.p), i: A.i }, b: { t: B.t, p: Math.round(B.p), i: B.i }, auto: true };
      }
    }
    const ch = autoChannel(bars, down ? 'down' : 'up');
    return { dir: ch.mode, a: { ...ch.a, i: chanIdx(bars, ch.a.t) }, b: { ...ch.b, i: chanIdx(bars, ch.b.t) }, auto: true };
  }
  function trendInfo(bars) {
    const i = bars.length - 1, L = bars[i];
    if (!L || bars.length < 90) return null;
    let tr;
    if (qqqCfg.a && qqqCfg.b) {
      const ai = chanIdx(bars, qqqCfg.a.t), bi = chanIdx(bars, qqqCfg.b.t);
      tr = { dir: qqqCfg.b.p >= qqqCfg.a.p ? 'up' : 'down',
             a: { ...qqqCfg.a, i: ai }, b: { ...qqqCfg.b, i: bi }, auto: false };
    } else tr = autoTrend(bars);
    const slope = (tr.b.p - tr.a.p) / Math.max(1, tr.b.i - tr.a.i);
    const at = gi => tr.a.p + slope * (gi - tr.a.i);
    const now = at(i), fut = at(i + 20);
    const broken = tr.dir === 'down' ? L.c > now : L.c < now;
    return { ...tr, slope, now, fut, broken, dist: L.c - now, close: L.c, date: L.t, at };
  }
  function qqqSection(ind) {
    const bars = ind.bars;
    if (!bars.length || bars.length < 120) return '';
    const mg = maGroupInfo(bars), z = srZones(bars), tr = trendInfo(bars);
    const maCols = mg.periods.map(pp => COL['ma'+pp] || [COL.ma20,COL.ma50,COL.ma100,COL.ma200][mg.periods.indexOf(pp)]);
    const zoneCard = (zz, cls, name) => !zz ? '' :
      `<div class="lv ${cls}"><div class="lv-name">${name}</div>
<div class="lv-price ${cls === 'res' ? 'c-res' : 'c-sup'}">${n(zz.lo)}–${n(zz.hi)}</div>
<div class="lv-dist ${zz.dist >= 0 ? 'c-res' : 'c-sup'}">距現價 ${s(zz.dist)} 點（${s(zz.dist / z.close * 100, 1)}%）・碰觸 ${zz.touches} 次・量占比 ${zz.volShare == null || zz.volShare === 0 ? '—（無量資料）' : zz.volShare.toFixed(1) + '%'}</div>
<div class="lv-basis">${zz.basis}</div></div>`;
    const posTxt = z.inside
      ? `現價正在<b class="c-neck">${n(z.inside.lo)}–${n(z.inside.hi)}</b> 區間裡面，區間內多空拉鋸，站上區間上緣才轉強、跌破下緣轉弱`
      : `現價在最近壓力區下方、支撐區上方，往上先看壓力區、往下先看支撐區`;
    const isFib = mg.periods.join(',') === '13,34,55,89';
    const fibTxt = isFib ? `<p><b>斐波那契判讀（高🎡）：</b>55日 <b style="color:${COL.ma55}">${n(mg.vals[2])}</b> 判斷多空——現價${mg.close>=mg.vals[2]?'<b class="c-sup">站上55，短中線偏多</b>':'<b class="c-res">在55下方，短中線偏空</b>'}；89日 <b style="color:${COL.ma89}">${n(mg.vals[3])}</b> 判斷大方向與壓力——現價${mg.close>=mg.vals[3]?'<b class="c-sup">站上89，大方向偏多</b>':'<b class="c-res">在89下方，大方向未轉多，89是上方壓力</b>'}；55${mg.vals[2]>=mg.vals[3]?'在89上方（55-89多頭排列）':'在89下方（55-89空頭排列，差 '+n(mg.vals[3]-mg.vals[2])+' 點）'}。週K收盤也要看：週五收盤站上55才算週線確認，盤中越線不算。</p>` : '';
    return `<section class="sec" id="qqq-ind"><h2>均線組＋支撐壓力區＋趨勢線（QQQ 圖手法）</h2>
<p>均線組 <b>${mg.periods.join('／')}</b>：現價 <b class="num">${n(mg.close)}</b> 站上 <b class="num">${mg.above}／${mg.periods.length}</b> 條，
排列<b>${mg.order}</b>。${mg.periods.map((p, j) => `<span style="color:${maCols[j]}"><b>${p}日 ${n(mg.vals[j])}</b>（5日斜率 ${s(mg.slopes[j])}）</span>`).join('　')}。
短均在長均下方且下彎＝反彈先當修正看；站回短均且斜率轉上，才是短線轉強的第一步。</p>${fibTxt}
<div class="sig" style="border-top:4px solid #ff6bb5"><div><b>高🎡系統解析（來源 @kktto1o6）</b><span class="bd">獨立標註</span></div>
<p><b>能還原：</b>斐波那契13/34/55/89（55多空、89大方向與壓力、週K收盤確認）、關鍵價位站穩才算數、頸線＋融資清洗判築底、停損鎖利紀律。</p>
<p><b>黑箱：</b>紅嗅柱與TV多空訊號公式在訂閱群未公開，本卡不宣稱複製原版；近似訊號=13日轉折＋55/89格局＋週K確認。</p>
<p><b>準度：</b>公開喊話8次4對1半對3錯（35,925支撐精準、假跌破被騙）；站上13且上彎73次20日勝率71.2%均+2.40%，跌破13做空不行、空頭排列不能追空。每日08:44追蹤驗證，沒新東西不回報。</p></div>
<p>${posTxt}。壓力區不是一條線：<b class="c-res">${z.res1 ? n(z.res1.lo) + '–' + n(z.res1.hi) : '—'}</b> 是套牢／賣壓密集帶，
要<b>收盤站上區間上緣</b>才算突破，盤中碰到不算；支撐區 <b class="c-sup">${z.sup1 ? n(z.sup1.lo) + '–' + n(z.sup1.hi) : '—'}</b> 跌破下緣才算失守。</p>
<p>${tr.dir === 'down' ? '下降' : '上升'}趨勢線（${tr.a.t} ${n(tr.a.p)} → ${tr.b.t} ${n(tr.b.p)}，斜率 <b class="num">${s(tr.slope, 1)}</b> 點／日）：
今天線在 <b class="num">${n(tr.now)}</b>，現價${tr.dist >= 0 ? '在線上方' : '在線下方'} <b class="${cls(tr.dist)}">${s(tr.dist)}</b> 點，
<b>${tr.broken ? (tr.dir === 'down' ? '已突破下降趨勢線' : '已跌破上升趨勢線') : '尚未突破'}</b>；延伸 20 個交易日後線約在 <b class="num">${n(tr.fut)}</b>。
突破要看收盤站穩，單日盤中越線常是假突破。</p>
<div class="lvgrid">${zoneCard(z.res1, 'res', '最近壓力區')}${zoneCard(z.sup1, 'sup', '最近支撐區')}
${zoneCard(z.res2, 'res', '下一道壓力區')}${zoneCard(z.sup2, 'sup', '下一道支撐區')}</div>
<form class="form" id="qqqForm"><div class="g3">
${mg.periods.map((p, j) => `<label>均線${j + 1}週期<input id="qqqP${j}" type="number" min="2" max="400" step="1" value="${p}"></label>`).join('')}
</div><div class="seg"><button type="submit" class="pri">套用週期</button>
<button type="button" id="qqqReset">預設 20/50/100/200</button>
<button type="button" id="qqqFib">斐波那契 13/34/55/89</button>
<button type="button" id="qqqTrendAuto">趨勢線回復自動</button>
<button type="button" id="qqqEdit" class="${qqqCfg.edit ? 'on' : ''}">拖曳趨勢線・目前${qqqCfg.edit ? '開（拖圖上圓點）・按了關' : '關・按了開'}</button>
<span class="muted">開關在上方「均線組／壓力區色帶／趨勢線」，顏色在改色面板。設定存在這台裝置。</span></div></form>
<ul class="cmp-why">
<li><b>回測（2019起約1,700根日K）：</b>站上均線條數越多、後20日平均報酬越好（0條 +0.30%／4條 +2.03%），但「多頭排列」本身區分度弱、空頭排列後反而常反彈，排列不要單獨當訊號。</li>
<li><b>壓力區突破</b>後20日平均 +0.66%、勝率56%，偏弱；跌破支撐區後平均 +0.53%（常是假跌破），所以突破／跌破都要收盤確認、不要追第一根。</li>
<li><b>斐波那契13/34/55/89回測（1,934根）：</b>站上55後20日 +2.23%/勝67.6%、站上89 +2.25%/66.8%，與站上50（+2.20%）、87（+2.26%）幾乎一樣；55上穿89僅8次、20日 -0.36%（太慢、樣本小）。55/89當多空與大方向濾網可以，交叉不要當進場訊號。</li>
<li>區間由波段點群聚＋成交密集自動算，換月跳空會讓舊區間失真；這是參考，不是買賣建議，不改燈號。</li></ul></section>`;
  }



  // ---------- 均線離散度（陳韋廷 Andrew Chen 2026-12-21 概念量化） ----------
  // 作者主張：真底要型態確認＋均線向下擴散後收斂向上。本站把「擴散/收斂」
  // 量化寫死：離散度=(20/50/100/200日均線最高-最低)/收盤×100%。
  // 數字大=四條均線散很開；20日變化≥+0.5個百分點=擴散中、≤-0.5=收斂中。
  // 只當底部確認的背景濾網，不當買訊、不改法人燈號。每日存 txo.madisplog。
  function maDispSeries(bars) {
    const C = bars.map(b => b.c);
    const mas = [20, 50, 100, 200].map(p => Calc.sma(C, p));
    return bars.map((b, i) => {
      const vals = mas.map(a => a[i]);
      if (vals.some(v => v == null)) return null;
      return { i, t: b.t, c: b.c, vals,
               disp: (Math.max(...vals) - Math.min(...vals)) / b.c * 100 };
    });
  }
  function maDispInfo(bars) {
    const ser = maDispSeries(bars), valid = ser.filter(Boolean);
    if (valid.length < 80) return null;
    const cur = valid[valid.length - 1], i = cur.i;
    const d20 = ser[i - 20] ? cur.disp - ser[i - 20].disp : null;
    const d5 = ser[i - 5] ? cur.disp - ser[i - 5].disp : null;
    const pct = valid.filter(x => x.disp <= cur.disp).length / valid.length * 100;
    const above = cur.vals.filter(v => cur.c >= v).length;
    const state = d20 == null ? '資料不足' : d20 >= 0.5 ? '擴散中' : d20 <= -0.5 ? '收斂中' : '持平';
    const verdict = state === '擴散中' ? '擴散中・底部未確認'
      : state === '收斂中' && cur.c >= cur.vals[0] ? '收斂中＋站回20日線・初步轉強觀察'
      : state === '收斂中' ? '收斂中・觀察（還沒站回20日線）' : '持平・觀察';
    return { ser, valid, cur, d20, d5, pct, above, state, verdict };
  }
  function maDispBacktest(bars) {
    const ser = maDispSeries(bars);
    const stat = idxs => [5, 20, 60].map(hz => {
      const rs = idxs.filter(j => j + hz < bars.length).map(j => bars[j + hz].c / bars[j].c * 100 - 100);
      return rs.length ? { n: rs.length, win: rs.filter(r => r > 0).length / rs.length * 100,
                           avg: rs.reduce((a, r) => a + r, 0) / rs.length } : null;
    });
    const dedup = idxs => { const out = []; let last = -999;
      for (const j of idxs) if (j - last >= 60) { out.push(j); last = j } return out };
    const all = [], conv = [], convUp = [], exp = [];
    for (let i = 220; i < bars.length; i++) {
      if (!ser[i] || !ser[i - 20]) continue;
      all.push(i);
      const d = ser[i].disp - ser[i - 20].disp;
      if (ser[i].disp >= 8 && d <= -0.5) { conv.push(i); if (bars[i].c >= ser[i].vals[0]) convUp.push(i) }
      if (d >= 0.5) exp.push(i);
    }
    return { base: stat(all), conv: stat(dedup(conv)), convN: dedup(conv).length,
             convUp: stat(dedup(convUp)), convUpN: dedup(convUp).length,
             exp: stat(exp), expN: exp.length };
  }
  function maDispSection(ind) {
    const bars = ind.bars, info = maDispInfo(bars);
    if (!info) return '';
    const { cur, d20, d5, pct, above, state, verdict } = info;
    try {
      const log = ld('txo.madisplog', []).filter(x => x.d !== cur.t);
      log.push({ d: cur.t, close: cur.c, disp: +cur.disp.toFixed(2),
                 d20: d20 == null ? null : +d20.toFixed(2), pct: +pct.toFixed(1),
                 above, state, verdict });
      sv('txo.madisplog', log.slice(-180));
    } catch (e) {}
    const bt = maDispBacktest(bars);
    const seg = info.valid.slice(-60);
    const lo = Math.min(...seg.map(x => x.disp)), hi = Math.max(...seg.map(x => x.disp));
    const W = 720, H = 110;
    const px = j => 30 + j * (W - 60) / Math.max(1, seg.length - 1);
    const py = v => H - 12 - (v - lo) / Math.max(0.1, hi - lo) * (H - 24);
    const pts = seg.map((x, j) => `${px(j).toFixed(1)},${py(x.disp).toFixed(1)}`).join(' ');
    const stateCol = state === '擴散中' ? COL.maDispExp : state === '收斂中' ? COL.maDispConv : '#ffd54f';
    const btRow = (label, a) => `<tr><td>${label}</td>${a.map(x => x
      ? `<td>${x.n} 次，勝率 <b class="num">${n(x.win, 0)}%</b>，平均 <b class="${cls(x.avg)}">${s(x.avg, 2)}%</b></td>` : '<td>—</td>').join('')}</tr>`;
    const maTxt = [20, 50, 100, 200].map((p, j) =>
      `<span style="color:${[COL.ma20, COL.ma50, COL.ma100, COL.ma200][j]}"><b>${p}日 ${n(cur.vals[j])}</b></span>（現價${cur.c >= cur.vals[j] ? '在上' : '在下'} <b class="${cls(cur.c - cur.vals[j])}">${s(cur.c - cur.vals[j])}</b> 點）`).join('　');
    return `<section class="sec" id="madisp-ind"><h2>均線離散度：擴散還是收斂（陳韋廷 Andrew Chen 概念・本站量化）</h2>
<p>白話：四條均線（20／50／100／200日）散得越開，代表短、中、長線成本差越大、趨勢還在拉開；
散開到高點後開始往中間靠（收斂），才像跌勢慢慢停下來。作者說真底要<b>型態確認＋均線先向下擴散、再收斂向上</b>，
本卡只量化後半段，型態確認看上方 W 底檢核表，兩邊都過才算初步轉強。</p>
<p>公式寫死：<b>離散度＝（四條均線最高 − 最低）÷ 收盤 × 100%</b>。
20日變化 <b class="num">≥+0.5</b> 個百分點＝擴散中、<b class="num">≤−0.5</b>＝收斂中、中間＝持平（門檻本站自訂、非作者原參數）。</p>
<p style="font-size:17px">目前（${cur.t} 日K收盤 <b class="num">${n(cur.c)}</b>）：離散度
<b style="color:${COL.maDisp};font-size:22px">${n(cur.disp, 2)}%</b>，
歷史百分位 <b class="num">${n(pct, 0)}</b>（比過去 ${info.valid.length} 天裡 ${n(pct, 0)}% 的日子還散），
20日變化 <b class="${cls(d20)}">${s(d20, 2)}</b> 個百分點、近5日 <b class="${cls(d5)}">${s(d5, 2)}</b> 個百分點，
現價站上 <b class="num">${above}／4</b> 條均線。</p>
<p style="border-left:6px solid ${stateCol};padding:6px 10px"><b style="color:${stateCol};font-size:18px">判讀：${verdict}</b><br>
${state === '擴散中' ? '均線還在散開，依作者規則底部未確認；反彈先當修正看，要等離散度由高點往下縮（20日變化轉負）＋站回20日線＋W底頸線確認，才升級。注意：擴散中不等於會繼續跌（回測見下），只是「還沒確認」不是做空訊號。'
  : state === '收斂中' && cur.c >= cur.vals[0] ? '離散度在縮、價格也站回20日線，初步轉強觀察；還要 W 底頸線突破量價確認才算型態確認，收斂本身不是買訊。'
  : state === '收斂中' ? '離散度開始縮是好事，但價格還在20日線下方，先觀察；站回20日線才升級初步轉強。'
  : '離散度變化不大，方向未明，照燈號與結構判讀。'}
${d5 != null && d20 != null && Math.sign(d5) !== Math.sign(d20) ? `近5日與20日方向相反（短線${d5 < 0 ? '微縮' : '微擴'}、20日仍${d20 > 0 ? '擴散' : '收斂'}），以20日為準、不因幾天就翻判讀。` : ''}</p>
<p>${maTxt}。</p>
<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block" role="img" aria-label="近60日均線離散度走勢">
<polyline points="${pts}" fill="none" stroke="${COL.maDisp}" stroke-width="2.5"/>
<circle cx="${px(seg.length - 1).toFixed(1)}" cy="${py(cur.disp).toFixed(1)}" r="4" fill="${stateCol}"/></svg>
<p class="muted">近60個交易日離散度（${seg[0].t} <b class="num">${n(seg[0].disp, 2)}%</b> → ${cur.t} <b class="num">${n(cur.disp, 2)}%</b>，
區間 ${n(lo, 2)}%–${n(hi, 2)}%；線色可在改色面板「均線離散度線」改）。大區塊右上角可隱藏／打開。</p>
<div style="overflow-x:auto"><table class="tbl"><thead><tr><th>回測（台指日K開頁即時重算，2019起）</th><th>後5日</th><th>後20日</th><th>後60日</th></tr></thead><tbody>
${btRow('基準（全部日子）', bt.base)}
${btRow(`高檔收斂事件（離散度≥8%且20日縮≥0.5，60日內只算第一次，共${bt.convN}次）`, bt.conv)}
${btRow(`高檔收斂＋站回20日線（共${bt.convUpN}次）`, bt.convUp)}
${btRow(`擴散中日子（20日擴≥0.5，共${bt.expN}天、重疊樣本）`, bt.exp)}
</tbody></table></div>
<p class="muted">誠實判讀：<b>？待驗證</b>。高檔收斂事件數字看起來贏基準，但去重後只有 ${bt.convN} 次、門檻是本站事後自訂，
樣本太小不能當買訊；擴散中日子後續反而常反彈，所以「擴散中」只能說底部未確認、<b>不能反著做空</b>。
每日記錄存本機 txo.madisplog，每日08:35回測排程結算狀態變化後5/20/60日，累積30次事件再評分級（⑦準確度已列）。不改法人燈號、不是買賣建議。</p></section>`;
  }


  // ---------- Adaptive SNR / TNR 突破品質濾網（2026-12-21） ----------
  // 來源：TradingView 開源 Adaptive SNR & S/R Pro 概念（MPL 2.0，訓練場卡 id55）。
  // 白話：SNR 看最近14根K棒「漲跌得乾不乾淨」，TNR 看「走了多遠、繞了多少路」。
  // 本站實作寫死：SNR14=|Σ(收-開)|/Σ|收-開|（實體同向一致性，0~1）；
  // TNR14=|收盤-14日前收盤|/Σ|每日收盤變化|（趨勢效率，0~1）。
  // 兩者都不帶方向：高分只代表推進乾淨，方向另看14日淨變化與價格位置。
  // 突破五重檢核沿用原指標門檻：越前20日高+0.12ATR、實體≥45%振幅、
  // 振幅≥0.85ATR、量≥0.9倍20日均量、SNR≥0.55。只當突破品質濾網，
  // 不當買賣訊號、不改法人燈號。每日存 txo.snrlog 供08:35結算。
  function snrSeries(bars) {
    return bars.map((b, i) => {
      if (i < 14) return null;
      const w = bars.slice(i - 13, i + 1);
      const bodyDen = w.reduce((a, x) => a + Math.abs(x.c - x.o), 0);
      const dcDen = w.reduce((a, x, j) => a + Math.abs(x.c - bars[i - 14 + j].c), 0);
      const net = b.c - bars[i - 14].c;
      return { i, t: b.t, c: b.c, net,
               snr: bodyDen ? Math.abs(w.reduce((a, x) => a + x.c - x.o, 0)) / bodyDen : 0,
               tnr: dcDen ? Math.abs(net) / dcDen : 0 };
    });
  }
  function snrAgg(bars, mode) {
    const groups = new Map();
    for (const b of bars) {
      const key = mode === 'M' ? b.t.slice(0, 7)
        : (() => { const d = new Date(b.t + 'T00:00:00Z'); const day = (d.getUTCDay() + 6) % 7;
                   d.setUTCDate(d.getUTCDate() - day); return d.toISOString().slice(0, 10) })();
      if (!groups.has(key)) groups.set(key, { t: key, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v || 0 });
      const g = groups.get(key); g.h = Math.max(g.h, b.h); g.l = Math.min(g.l, b.l); g.c = b.c; g.v += b.v || 0;
    }
    const agg = [...groups.values()], ser = snrSeries(agg);
    const valid = ser.filter(Boolean);
    return valid.length ? valid[valid.length - 1] : null;
  }
  function snrBreakoutChecks(bars, i, ser) {
    if (i < 30 || !ser[i]) return null;
    const b = bars[i], prior = Math.max(...bars.slice(i - 20, i).map(x => x.h));
    const atr = bars.slice(i - 13, i + 1).reduce((a, x, j) => {
      const pc = bars[i - 14 + j].c;
      return a + Math.max(x.h - x.l, Math.abs(x.h - pc), Math.abs(x.l - pc));
    }, 0) / 14;
    const rng = b.h - b.l, volAvg = bars.slice(i - 20, i).reduce((a, x) => a + (x.v || 0), 0) / 20;
    const checks = [
      { label: '站出前20日高＋0.12ATR', ok: b.c >= prior + 0.12 * atr, val: `收盤 ${n(b.c)}／門檻 ${n(prior + 0.12 * atr)}` },
      { label: '實體夠大（≥45%振幅）', ok: rng > 0 && Math.abs(b.c - b.o) >= 0.45 * rng, val: rng ? `實體佔 ${n(Math.abs(b.c - b.o) / rng * 100, 0)}%` : '無振幅' },
      { label: '振幅夠大（≥0.85ATR）', ok: rng >= 0.85 * atr, val: `振幅 ${n(rng)}／ATR ${n(atr)}` },
      { label: '量夠（≥0.9倍20日均量）', ok: volAvg > 0 && (b.v || 0) >= 0.9 * volAvg, val: volAvg ? `量比 ${n((b.v || 0) / volAvg, 2)} 倍` : '無量資料' },
      { label: '推進乾淨（SNR≥0.55）', ok: ser[i].snr >= 0.55, val: `SNR ${n(ser[i].snr, 2)}` },
    ];
    return { prior, atr, checks, score: checks.filter(x => x.ok).length, isBreakout: b.c > prior };
  }
  function snrBacktest(bars) {
    const ser = snrSeries(bars);
    const stat = (idxs, signed) => [5, 20, 60].map(hz => {
      const rs = idxs.filter(j => j + hz < bars.length).map(j => {
        const r = bars[j + hz].c / bars[j].c * 100 - 100;
        return signed ? (ser[j].net >= 0 ? r : -r) : r;
      });
      return rs.length ? { n: rs.length, win: rs.filter(r => r > 0).length / rs.length * 100,
                           avg: rs.reduce((a, r) => a + r, 0) / rs.length } : null;
    });
    const all = [], hi = [], mid = [], lo = [], bo = [], bo4 = [], bo5 = [], boLo = [];
    for (let i = 30; i < bars.length; i++) {
      if (!ser[i]) continue;
      all.push(i);
      if (ser[i].snr >= 0.70) hi.push(i);
      if (ser[i].snr >= 0.55) mid.push(i);
      if (ser[i].snr < 0.40) lo.push(i);
      const chk = snrBreakoutChecks(bars, i, ser);
      if (chk && chk.isBreakout) { bo.push(i); if (chk.score >= 4) bo4.push(i);
        if (chk.score === 5) bo5.push(i); if (chk.score <= 2) boLo.push(i) }
    }
    return { base: stat(all), hi: stat(hi, true), hiN: hi.length, mid: stat(mid, true), midN: mid.length,
             lo: stat(lo, true), loN: lo.length, bo: stat(bo), boN: bo.length,
             bo4: stat(bo4), bo4N: bo4.length, bo5: stat(bo5), bo5N: bo5.length,
             boLo: stat(boLo), boLoN: boLo.length };
  }
  function snrSection(ind) {
    const bars = ind.bars, ser = snrSeries(bars), valid = ser.filter(Boolean);
    if (valid.length < 60) return '';
    const cur = valid[valid.length - 1], i = cur.i, chk = snrBreakoutChecks(bars, i, ser);
    const wk = snrAgg(bars, 'W'), mo = snrAgg(bars, 'M');
    const grade = v => v >= 0.70 ? '很乾淨' : v >= 0.55 ? '偏乾淨' : v >= 0.40 ? '普通' : '雜訊多';
    const dirTxt = cur.net >= 0 ? '14日淨往上' : '14日淨往下';
    const verdict = cur.snr < 0.40 && cur.tnr < 0.25 ? '走走停停・不追價'
      : cur.snr >= 0.55 && cur.tnr >= 0.40 ? `推進乾淨・${dirTxt}延續觀察`
      : cur.snr >= 0.55 ? '實體同向但淨推進有限・等確認' : '普通・照結構判讀';
    try {
      const log = ld('txo.snrlog', []).filter(x => x.d !== cur.t);
      log.push({ d: cur.t, close: cur.c, snr: +cur.snr.toFixed(3), tnr: +cur.tnr.toFixed(3),
                 net14: cur.net, breakout: chk ? chk.isBreakout : null,
                 score: chk ? chk.score : null, verdict });
      sv('txo.snrlog', log.slice(-400));
    } catch (e) {}
    const bt = snrBacktest(bars);
    const seg = valid.slice(-60), W = 720, H = 110;
    const px = j => 30 + j * (W - 60) / Math.max(1, seg.length - 1);
    const py = v => H - 12 - Math.min(1, Math.max(0, v)) * (H - 24);
    const line = key => seg.map((x, j) => `${px(j).toFixed(1)},${py(x[key]).toFixed(1)}`).join(' ');
    const btRow = (label, a) => `<tr><td>${label}</td>${a.map(x => x
      ? `<td>${x.n} 次，勝率 <b class="num">${n(x.win, 0)}%</b>，平均 <b class="${cls(x.avg)}">${s(x.avg, 2)}%</b></td>` : '<td>—</td>').join('')}</tr>`;
    return `<section class="sec" id="snr-ind"><h2>SNR／TNR：漲得乾不乾淨（Adaptive SNR 概念・突破品質濾網）</h2>
<p>白話：<b>SNR</b> 看最近14根K棒是不是一路同方向推進（分數高＝乾淨、低＝來回拉扯雜訊多）；
<b>TNR</b> 看14天實際走了多遠、繞了多少路（高＝直線推進、低＝走走停停）。
兩個分數都<b>不帶方向</b>：跌得很乾淨也會高分，所以要配方向一起看，不能高分就買、低分就空。</p>
<p>公式寫死（本站實作原指標概念）：<b>SNR14＝|Σ實體|÷Σ|實體|</b>、<b>TNR14＝|14日淨變化|÷Σ|每日收盤變化|</b>，都在0–1。
門檻沿用原指標：SNR <b class="num">≥0.55</b> 算偏乾淨、<b class="num">≥0.70</b> 很乾淨、<b class="num">&lt;0.40</b> 雜訊多。</p>
<p style="font-size:17px">目前（${cur.t} 日K收盤 <b class="num">${n(cur.c)}</b>，${dirTxt} <b class="${cls(cur.net)}">${s(cur.net)}</b> 點）：
SNR <b style="color:${COL.snrLine};font-size:22px">${n(cur.snr, 2)}</b>（${grade(cur.snr)}）、
TNR <b style="color:${COL.tnrLine};font-size:22px">${n(cur.tnr, 2)}</b>（${cur.tnr >= 0.55 ? '趨勢效率高' : cur.tnr >= 0.25 ? '效率普通' : '走走停停'}）。
${wk ? `週線等級 SNR <b class="num">${n(wk.snr, 2)}</b>／TNR <b class="num">${n(wk.tnr, 2)}</b>；` : ''}${mo ? `月線等級 SNR <b class="num">${n(mo.snr, 2)}</b>／TNR <b class="num">${n(mo.tnr, 2)}</b>（週／月用日K合成、未完成週月為暫算）。` : ''}</p>
<p style="border-left:6px solid ${COL.snrLine};padding:6px 10px"><b style="font-size:18px">判讀：${verdict}</b><br>
${cur.snr < 0.40 ? '最近14根來回拉扯多，這種盤追價容易被甩；等拉回守支撐、或SNR升上0.55且收盤站穩關鍵價再升級。低分不等於會跌，不要反著做空。'
  : cur.snr >= 0.55 && cur.net < 0 ? '推進乾淨但方向是往下，別接刀；等SNR降下來或價格站回關鍵價、方向翻正再看。'
  : cur.snr >= 0.55 ? '推進偏乾淨，突破若同時過下面五重檢核，延續機會較好；仍要收盤確認、不追第一根。'
  : '乾淨度普通，突破成敗看量價與關鍵價守不守，SNR只當輔助。'}</p>
${chk ? `<p><b>今日突破五重檢核：${chk.score}／5</b>（${chk.isBreakout ? '收盤已突破前20日高' : `尚未突破前20日高 ${n(chk.prior)}`}；五項全過才算高品質突破，≤2項的突破先當假突破防）</p>
<ul class="cmp-why">${chk.checks.map(x => `<li>${x.ok ? '✓' : '✗'} ${x.label}：${x.val}</li>`).join('')}</ul>` : ''}
<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block" role="img" aria-label="近60日SNR與TNR走勢">
<line x1="30" y1="${py(0.55)}" x2="${W - 30}" y2="${py(0.55)}" stroke="#888" stroke-dasharray="4 4"/>
<polyline points="${line('snr')}" fill="none" stroke="${COL.snrLine}" stroke-width="2.5"/>
<polyline points="${line('tnr')}" fill="none" stroke="${COL.tnrLine}" stroke-width="2"/></svg>
<p class="muted">近60個交易日：<span style="color:${COL.snrLine}"><b>SNR</b></span>／<span style="color:${COL.tnrLine}"><b>TNR</b></span>，虛線＝0.55乾淨門檻（顏色可在改色面板改）。大區塊右上角可隱藏／打開。</p>
<div style="overflow-x:auto"><table class="tbl"><thead><tr><th>回測（台指日K開頁即時重算，2019起；延續＝照14日淨方向算）</th><th>後5日</th><th>後20日</th><th>後60日</th></tr></thead><tbody>
${btRow('基準（全部日子）', bt.base)}
${btRow(`SNR≥0.70 很乾淨、照方向延續（${bt.hiN}天，重疊樣本）`, bt.hi)}
${btRow(`SNR≥0.55 偏乾淨、照方向延續（${bt.midN}天）`, bt.mid)}
${btRow(`SNR<0.40 雜訊多、照方向延續（${bt.loN}天）`, bt.lo)}
${btRow(`突破前20日高全部（${bt.boN}次）`, bt.bo)}
${btRow(`突破五重檢核≥4項（${bt.bo4N}次）`, bt.bo4)}
${btRow(`突破五重全過5/5（${bt.bo5N}次）`, bt.bo5)}
${btRow(`突破檢核≤2項（${bt.boLoN}次）`, bt.boLo)}
</tbody></table></div>
<p class="muted">誠實判讀：<b>？待驗證</b>。五重全過的突破歷史上延續較好，但次數很少；檢核≥4項整體並不比≤2項好，
所以只把「5/5全過」當加分、「雜訊多不追價」當紀律，不當買賣訊號。每日記錄存本機 txo.snrlog，
每日08:35回測排程結算日／週／月SNR狀態與突破事件後5/20/60日，累積30次突破事件再評分級（⑦準確度已列）。不改法人燈號、不是買賣建議。</p></section>`;
  }

  // ---------- 海伊手法台股版：共振區＋VRVP＋台積電權重＋相對強弱 ----------
  // 來源：海伊股倉 SPX 雙底貼文（阻力共振區、VRVP 大量成交區、NVDA 權重、
  // SOXX/QQQ 與 RSP/SPY 相對強弱、Single-B 信用利差）。台股移植：
  // 共振區＝均線組＋頸線＋通道軌＋回檔位＋趨勢線＋支撐壓力區＋VRVP 密集價
  // 在 1.5% 寬度內集中；VRVP 用近180根日K量價分布算 POC 與70%價值區；
  // 台積電權重預設44.02%（期交所2026/11/30比重，可調）試算帶動點數；
  // 相對強弱＝半導體族群 vs 加權、族群中位數（等權概念替代 RSP/SPY）、
  // 漲跌家數廣度；信用利差台股無對應公開即時指標，不硬湊（融資/VIX另有卡）。
  let haiyiCfg = Object.assign({ weight: 44.02, weightDate: '2026-11-30' }, ld('txo.haiyi.v1', {}));
  function vrvpInfo(bars, lookback = 180) {
    const w = bars.slice(-lookback); if (w.length < 60) return null;
    const close = bars[bars.length - 1].c, binW = close * 0.005, bins = new Map(); let tot = 0;
    for (const b of w) { const tp = (b.h + b.l + b.c) / 3, k = Math.floor(tp / binW);
      bins.set(k, (bins.get(k) || 0) + b.v); tot += b.v; }
    const arr = [...bins.entries()].map(([k, v]) => ({ k, p: (k + 0.5) * binW, v, share: tot ? v / tot * 100 : 0 }))
      .sort((a, b) => a.k - b.k);
    const poc = arr.reduce((m, x) => x.v > m.v ? x : m, arr[0]);
    // 70% 價值區：由 POC 向兩側擴張，先加量較大的一側
    let loI = arr.indexOf(poc), hiI = loI, acc = poc.v;
    while (acc < tot * 0.7 && (loI > 0 || hiI < arr.length - 1)) {
      const lv = loI > 0 ? arr[loI - 1].v : -1, hv = hiI < arr.length - 1 ? arr[hiI + 1].v : -1;
      if (hv >= lv) acc += arr[++hiI].v; else acc += arr[--loI].v;
    }
    const hvn = [...arr].sort((a, b) => b.v - a.v)
      .filter((x, i, a) => a.slice(0, i).every(y => Math.abs(y.p - x.p) / close > 0.01)).slice(0, 3)
      .sort((a, b) => b.p - a.p);
    return { poc: poc.p, pocShare: poc.share, vah: arr[hiI].p + binW / 2, val: arr[loI].p - binW / 2,
             vaShare: tot ? acc / tot * 100 : 0, hvn, lookback: w.length, close };
  }
  function haiyiInfo(ind, stocks) {
    const bars = ind.bars, i = bars.length - 1, L = bars[i];
    if (!L || bars.length < 300) return null;
    const C = bars.map(b => b.c), levels = [];
    const add = (p, label, cat) => { if (p != null && isFinite(p) && p > 0) levels.push({ p, label, cat }) };
    for (const p of [5, 10, 20, 43, 50, 55, 87, 89, 100, 200, 284]) {
      const a = Calc.sma(C, p); add(a[i], p + '日均線', '均線');
    }
    const eff = effLevels(ind); add(eff.neck, '頸線', '頸線');
    ensureChan(bars); const ch = channelAt(bars, chan, i);
    add(ch.upper, '通道上軌', '通道'); add(ch.lower, '通道下軌', '通道'); add(ch.mid, '通道中線', '通道');
    const ret = retraceInfo(bars);
    if (ret) for (const x of ret.levels) add(x.p, '回檔' + x.r, '回檔');
    const tr = trendInfo(bars); if (tr) add(tr.now, (tr.dir === 'down' ? '下降' : '上升') + '趨勢線', '趨勢線');
    const z = srZones(bars);
    if (z) { if (z.res1) add((z.res1.lo + z.res1.hi) / 2, '壓力區', '區間');
             if (z.sup1) add((z.sup1.lo + z.sup1.hi) / 2, '支撐區', '區間'); }
    const vr = vrvpInfo(bars);
    if (vr) { add(vr.poc, 'VRVP最大量價POC', 'VRVP'); add(vr.vah, '價值區上緣', 'VRVP'); add(vr.val, '價值區下緣', 'VRVP'); }
    // 共振區：1.5% 寬度滑動窗，強度＝價位數＋類別數
    const width = L.c * 0.015, sorted = [...levels].sort((a, b) => a.p - b.p), cands = [];
    for (let a = 0; a < sorted.length; a++) {
      const grp = sorted.filter(x => x.p >= sorted[a].p && x.p <= sorted[a].p + width);
      const cats = [...new Set(grp.map(x => x.cat))];
      cands.push({ lo: Math.min(...grp.map(x => x.p)), hi: Math.max(...grp.map(x => x.p)),
                   items: grp, cats, score: grp.length + cats.length });
    }
    const pick = side => {
      const pool = cands.filter(c => side > 0 ? c.lo > L.c * 1.001 : c.hi < L.c * 0.999)
        .filter(c => c.items.length >= 3 || c.cats.length >= 2);
      if (!pool.length) return null;
      // 先比強度，強度接近（差≤1）取離現價近的
      pool.sort((a, b) => (Math.abs(b.score - a.score) > 1 ? b.score - a.score
        : side > 0 ? a.lo - b.lo : b.hi - a.hi));
      const c = pool[0];
      return { ...c, dist: side > 0 ? c.lo - L.c : c.hi - L.c,
               distPct: (side > 0 ? c.lo / L.c - 1 : c.hi / L.c - 1) * 100 };
    };
    const res = pick(1), sup = pick(-1);
    // 台積電權重試算
    const taiexArr = S.market?.taiex || [], taiex = taiexArr.length ? taiexArr[taiexArr.length - 1].v : null;
    const taiexPrev = taiexArr.length > 1 ? taiexArr[taiexArr.length - 2].v : null;
    const taiexPct = taiex && taiexPrev ? (taiex / taiexPrev - 1) * 100 : null;
    let tsmc = null;
    const rows = stocks?.rank?.value || [];
    const trow = rows.find(r => r[0] === '2330');
    if (trow) tsmc = { price: trow[4], pct: trow[5], date: stocks.date };
    const wgt = Math.max(1, Math.min(80, +haiyiCfg.weight || 44.02)) / 100;
    const impact = pct => taiex ? taiex * wgt * pct / 100 : null;
    const needPct = res && taiex ? (res.lo - L.c) / taiex / wgt * 100 : null; // 期現價差下以台指距共振區點數估
    // 相對強弱與廣度
    let rs = null;
    if (stocks?.sectors?.length) {
      const semi = stocks.sectors.find(x => x.name === '半導體');
      const pcts = stocks.sectors.map(x => x.pct).filter(x => x != null).sort((a, b) => a - b);
      const median = pcts.length ? pcts[Math.floor(pcts.length / 2)] : null;
      const br = stocks.breadth || {};
      rs = { date: stocks.date, semiPct: semi?.pct ?? null, median,
             semiVsTaiex: semi && taiexPct != null ? semi.pct - taiexPct : null,
             semiVsMedian: semi && median != null ? semi.pct - median : null,
             semiUpRatio: semi && (semi.up + semi.dn) ? semi.up / (semi.up + semi.dn) * 100 : null,
             breadthUp: br.up != null && (br.up + br.dn) ? br.up / (br.up + br.dn) * 100 : null,
             up: br.up, dn: br.dn };
    }
    return { date: L.t, close: L.c, res, sup, vr, taiex, taiexPct, tsmc, wgt: wgt * 100,
             impact1: impact(1), impact5: impact(5), impact10: impact(10),
             perDollar: taiex && tsmc ? taiex * wgt / tsmc.price : null, needPct, rs };
  }
  function haiyiSection(ind) {
    const h = haiyiInfo(ind, cacheD.stocks);
    if (!h) return '';
    try {
      const log = ld('txo.haiyilog', []).filter(x => x.d !== h.date);
      log.push({ d: h.date, close: h.close,
        resLo: h.res ? Math.round(h.res.lo) : null, resHi: h.res ? Math.round(h.res.hi) : null,
        supLo: h.sup ? Math.round(h.sup.lo) : null, supHi: h.sup ? Math.round(h.sup.hi) : null,
        poc: h.vr ? Math.round(h.vr.poc) : null, vah: h.vr ? Math.round(h.vr.vah) : null,
        val: h.vr ? Math.round(h.vr.val) : null, tsmcW: +h.wgt.toFixed(2),
        semiPct: h.rs?.semiPct ?? null, breadthUp: h.rs?.breadthUp ? +h.rs.breadthUp.toFixed(1) : null });
      sv('txo.haiyilog', log.slice(-180));
    } catch (e) {}
    const zoneTxt = (zz, name, col) => zz
      ? `<b style="color:${col}">${name} ${n(zz.lo)}–${n(zz.hi)}</b>（距現價 ${s(zz.dist)} 點／${s(zz.distPct, 1)}%，${zz.items.length} 個價位、${zz.cats.length} 類：${zz.items.map(x => x.label + ' ' + n(x.p)).join('、')}）`
      : `<b>${name}</b>：1.5% 寬度內沒有 3 個以上價位集中，暫無明顯共振區`;
    const rsTxt = h.rs ? `半導體族群 <b class="${cls(h.rs.semiPct)}">${s(h.rs.semiPct, 2)}%</b>（${h.rs.date}），
相對加權 <b class="${cls(h.rs.semiVsTaiex)}">${s(h.rs.semiVsTaiex, 2)}%</b>、相對族群中位數（等權概念）<b class="${cls(h.rs.semiVsMedian)}">${s(h.rs.semiVsMedian, 2)}%</b>；
半導體上漲家數佔 <b class="num">${n(h.rs.semiUpRatio, 0)}%</b>，全市場漲跌家數 ${n(h.rs.up)}／${n(h.rs.dn)}（上漲佔 <b class="num">${n(h.rs.breadthUp, 0)}%</b>）。
半導體領漲＋廣度過半＝突破比較健康；只靠台積電、廣度弱＝假突破風險高。`
      : '族群資料暫缺（stocks.json 未載入），相對強弱待資料更新。';
    return `<section class="sec" id="haiyi-ind"><h2>共振區＋VRVP＋台積電權重（海伊手法台股版）</h2>
<p>台指期 <b class="num">${n(h.close)}</b>（${h.date}）。${zoneTxt(h.res, '上方阻力共振區', '#ff5252')}；
${zoneTxt(h.sup, '下方支撐共振區', '#00e5ff')}。
共振區是多種算法同時指向同一帶，突破要<b>收盤站上區間上緣並回踩不破</b>才算確認，盤中碰到不算；跌破支撐共振區下緣同理轉弱。</p>
<p><b>VRVP 成交密集區</b>（近 ${h.vr?.lookback} 根日K量價分布）：最大量價 POC <b class="num">${n(h.vr?.poc)}</b>（量佔 ${n(h.vr?.pocShare, 1)}%），
70% 價值區 <b class="num">${n(h.vr?.val)}–${n(h.vr?.vah)}</b>；大量成交價位 ${h.vr ? h.vr.hvn.map(x => n(x.p) + '（' + n(x.share, 1) + '%）').join('、') : '—'}。
現價在價值區${h.vr && h.close > h.vr.vah ? '上方（接受更高價，偏強）' : h.vr && h.close < h.vr.val ? '下方（接受更低價，偏弱）' : '裡面（多空拉鋸，POC 是磁吸價）'}。</p>
<p><b>台積電權重試算</b>：權重 <b class="num">${n(h.wgt, 2)}%</b>（期交所 ${esc(haiyiCfg.weightDate)} 比重，可調），
加權 <b class="num">${n(h.taiex)}</b>${h.tsmc ? `，台積電 ${n(h.tsmc.price)} 元（${s(h.tsmc.pct, 2)}%，${h.tsmc.date}）` : ''}。
其他股票不動時，台積電漲 1% 約帶動加權 <b class="num">${n(h.impact1)}</b> 點、漲 5% 約 <b class="num">${n(h.impact5)}</b> 點、漲 10% 約 <b class="num">${n(h.impact10)}</b> 點
${h.perDollar ? `；台積電每漲 1 元約 <b class="num">${n(h.perDollar, 1)}</b> 點` : ''}。
${h.needPct != null ? `光靠台積電把加權推到阻力共振區下緣，台積電約需漲 <b class="num">${n(h.needPct, 1)}%</b>（其他股票不動的假設，實際有產業連動）。` : ''}</p>
<p><b>相對強弱</b>：${rsTxt}</p>
<p class="muted">信用利差（海伊看 Single-B）台股沒有對應的公開即時指標，不硬湊；台股的風險溫度看融資四象限與台股 VIX 卡。每日記錄存本機 txo.haiyilog，08:35 驗證共振區突破／跌破後 5／20 日走勢與 POC 磁吸，⑦準確度列待驗證。不改法人燈號。</p>
<form class="form" id="haiyiForm"><div class="g3">
<label>台積電權重 %<input id="haiyiWeight" type="number" min="1" max="80" step="0.01" value="${h.wgt}"></label>
<label>權重資料日期<input id="haiyiWeightDate" type="date" value="${esc(haiyiCfg.weightDate)}"></label>
</div><div class="seg"><button type="submit" class="pri">套用權重</button>
<span class="muted">期交所每月月底更新成分股市值比重，更新後改這裡；設定存在這台裝置。</span></div></form></section>`;
  }


  // ---------- 海伊 HTF Momentum Filter（自建代理版） ----------
  // 概念來自海伊股倉：用大週期（週線）動能過濾日線方向。原參數未公開，
  // 自建代理版定義寫死：週線 RSI(14, Wilder) 減其 5 週移動平均＝動能柱；
  // 日線呈現時，本週 RSI 用當日收盤當暫定週收盤逐日更新（無未來函數）。
  // 柱>0＝週動能強於其均線（大週期偏多），柱<0 偏空；柱擴張＝動能加速，
  // 柱收縮＝動能減速。非海伊原版，不宣稱相同。回測見卡片與⑦準確度。
  function htfSeries(bars) {
    // 週分組（週一為週首，與 wkey 一致），週收盤＝該週最後一根日K收盤
    const weeks = []; // {key, lastIdx, close}
    bars.forEach((b, i) => {
      const k = wkey(b.t);
      if (weeks.length && weeks[weeks.length - 1].key === k) {
        weeks[weeks.length - 1].lastIdx = i; weeks[weeks.length - 1].close = b.c;
      } else weeks.push({ key: k, lastIdx: i, close: b.c });
    });
    const wc = weeks.map(w => w.close);
    // Wilder RSI14 逐週狀態（avgGain/avgLoss/rsi）
    const stW = new Array(wc.length).fill(null);
    if (wc.length > 14) {
      let ag = 0, al = 0;
      for (let i = 1; i <= 14; i++) { const ch = wc[i] - wc[i - 1]; ag += Math.max(ch, 0); al += Math.max(-ch, 0); }
      ag /= 14; al /= 14;
      stW[14] = { ag, al, rsi: al === 0 ? 100 : 100 - 100 / (1 + ag / al) };
      for (let i = 15; i < wc.length; i++) {
        const ch = wc[i] - wc[i - 1];
        ag = (ag * 13 + Math.max(ch, 0)) / 14; al = (al * 13 + Math.max(-ch, 0)) / 14;
        stW[i] = { ag, al, rsi: al === 0 ? 100 : 100 - 100 / (1 + ag / al) };
      }
    }
    // 每根日K：本週暫定 RSI（用當日收盤取代本週收盤，自上週狀態推一步）
    const out = bars.map(() => null);
    let wi = 0;
    bars.forEach((b, i) => {
      while (wi < weeks.length - 1 && i > weeks[wi].lastIdx) wi++;
      if (wi < 19 || !stW[wi - 1]) return; // 需 RSI 本身＋5週均線（前4週已完成）
      const prev = stW[wi - 1], ch = b.c - wc[wi - 1];
      const ag = (prev.ag * 13 + Math.max(ch, 0)) / 14;
      const al = (prev.al * 13 + Math.max(-ch, 0)) / 14;
      const rsi = al === 0 ? 100 : 100 - 100 / (1 + ag / al);
      let ma = rsi;
      for (let k = 1; k <= 4; k++) ma += stW[wi - k].rsi;
      ma /= 5;
      out[i] = { rsi, ma, hist: rsi - ma };
    });
    return out;
  }
  function htfInfo(bars) {
    if (!bars || bars.length < 300) return null;
    const ser = htfSeries(bars), i = bars.length - 1;
    if (!ser[i]) return null;
    const cur = ser[i], prev = ser[i - 1], prev5 = ser[i - 5];
    // 狀態：正/負 × 擴張/收縮（與昨日比絕對值）
    const expanding = prev ? Math.abs(cur.hist) > Math.abs(prev.hist) : null;
    const state = cur.hist > 0
      ? (expanding ? '大週期動能偏多且加速' : '大週期動能偏多但減速')
      : (expanding ? '大週期動能偏空且加速' : '大週期動能偏空但減速（空方力道收斂）');
    // 最近翻正/翻負日
    let lastFlip = null;
    for (let j = i; j > 0; j--) {
      if (ser[j] && ser[j - 1] && ((ser[j - 1].hist <= 0 && ser[j].hist > 0) || (ser[j - 1].hist >= 0 && ser[j].hist < 0))) {
        lastFlip = { t: bars[j].t, dir: ser[j].hist > 0 ? '翻正' : '翻負', ago: i - j }; break;
      }
    }
    // 即時重算回測：翻正/翻負/正柱開始收縮/負柱開始收縮 後 5/20 日
    const stat = idxs => [5, 20].map(h => {
      const rs = idxs.filter(j => j + h < bars.length).map(j => bars[j + h].c / bars[j].c - 1);
      return rs.length ? { n: rs.length, win: rs.filter(r => r > 0).length / rs.length * 100,
                           avg: rs.reduce((a, r) => a + r, 0) / rs.length * 100 } : null;
    });
    const idx = { flipPos: [], flipNeg: [], contract: [], negContract: [], base: [] };
    for (let j = 2; j < bars.length; j++) {
      if (!ser[j] || !ser[j - 1] || !ser[j - 2]) continue;
      idx.base.push(j);
      if (ser[j - 1].hist <= 0 && ser[j].hist > 0) idx.flipPos.push(j);
      if (ser[j - 1].hist >= 0 && ser[j].hist < 0) idx.flipNeg.push(j);
      if (ser[j].hist > 0 && ser[j].hist < ser[j - 1].hist && ser[j - 1].hist >= ser[j - 2].hist) idx.contract.push(j);
      if (ser[j].hist < 0 && ser[j].hist > ser[j - 1].hist && ser[j - 1].hist <= ser[j - 2].hist) idx.negContract.push(j);
    }
    return { date: bars[i].t, close: bars[i].c, cur, prev, prev5, expanding, state, lastFlip,
             ser, bars,
             bt: { base: stat(idx.base), flipPos: stat(idx.flipPos), flipNeg: stat(idx.flipNeg),
                   contract: stat(idx.contract), negContract: stat(idx.negContract) } };
  }
  function htfSection() {
    const h = htfInfo(dailyBars());
    if (!h) return '';
    try {
      const log = ld('txo.htflog', []).filter(x => x.d !== h.date);
      log.push({ d: h.date, close: h.close, rsi: +h.cur.rsi.toFixed(2), ma: +h.cur.ma.toFixed(2),
                 hist: +h.cur.hist.toFixed(2), state: h.state });
      sv('txo.htflog', log.slice(-180));
    } catch (e) {}
    // 近60根日K動能柱 SVG（紅正綠負，擴張亮、收縮淡）
    const N = 60, seg = h.ser.slice(-N), segBars = h.bars.slice(-N);
    const mx = Math.max(1, ...seg.filter(Boolean).map(x => Math.abs(x.hist)));
    const W = 720, H = 120, mid = H / 2, bw = W / N;
    const rects = seg.map((x, j) => {
      if (!x) return '';
      const bh = Math.abs(x.hist) / mx * (mid - 6);
      const p = j > 0 ? seg[j - 1] : null;
      const exp = p ? Math.abs(x.hist) > Math.abs(p.hist) : true;
      const col = x.hist > 0 ? COL.htfUp : COL.htfDown;
      return `<rect x="${(j * bw + 0.5).toFixed(1)}" y="${(x.hist > 0 ? mid - bh : mid).toFixed(1)}" width="${(bw - 1).toFixed(1)}" height="${Math.max(1, bh).toFixed(1)}" fill="${col}" opacity="${exp ? 1 : 0.45}"><title>${segBars[j].t} 柱 ${x.hist >= 0 ? '+' : ''}${x.hist.toFixed(2)}</title></rect>`;
    }).join('');
    const btRow = (label, a) => `<tr><td>${label}</td>${a.map(x => x
      ? `<td>${x.n} 次，勝率 <b class="num">${n(x.win, 1)}%</b>，平均 <b class="${cls(x.avg)}">${s(x.avg, 2)}%</b></td>` : '<td>—</td>').join('')}</tr>`;
    return `<section class="sec" id="htf-ind"><h2>HTF 大週期動能濾網（週線等級・看約 1 到 3 個月大方向｜海伊概念・自建代理版）</h2>
<p><b>先講清楚時間尺度：這是週線等級、看約 1 到 3 個月的大方向，不是日線短線訊號。</b>
算法是週線 RSI(14週) 減它的 5 週平均；每天用當天收盤暫算、週五收盤才定版。
柱在零上＝大方向偏多、零下＝偏空，只當方向濾網，不要單獨拿來進場。</p>
<p>台指期 <b class="num">${n(h.close)}</b>（${h.date}）：週線 RSI(14) <b class="num">${n(h.cur.rsi, 1)}</b>，
其 5 週均線 <b class="num">${n(h.cur.ma, 1)}</b>，動能柱 <b class="${cls(h.cur.hist)}">${s(h.cur.hist, 2)}</b>
（昨日 ${s(h.prev?.hist, 2)}、一週前 ${s(h.prev5?.hist, 2)}）＝<b>${h.state}</b>。
${h.lastFlip ? `最近一次${h.lastFlip.dir}在 ${h.lastFlip.t}（${h.lastFlip.ago} 個交易日前）。` : ''}
柱 &gt; 0 代表週動能強於自己的均線，日線做多順大週期；柱 &lt; 0 反之。柱擴張＝動能加速、收縮＝減速。</p>
<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block" role="img" aria-label="近60日HTF動能柱">
<line x1="0" y1="${mid}" x2="${W}" y2="${mid}" stroke="#888" stroke-width="1"/>${rects}</svg>
<p class="muted">近 60 根日 K 動能柱：<span style="color:${COL.htfUp}">紅＝正</span>、<span style="color:${COL.htfDown}">綠＝負</span>，亮＝擴張、淡＝收縮（顏色可在改色面板改）。
本週 RSI 用當日收盤逐日更新，週五收盤才定版；週中翻正/翻負可能被週五收盤推翻，不要只看一天。</p>
<table class="tbl"><thead><tr><th>台指回測（開頁即時重算）</th><th>後 5 日</th><th>後 20 日</th></tr></thead><tbody>
${btRow('基準（全部日子）', h.bt.base)}
${btRow('柱翻正', h.bt.flipPos)}
${btRow('柱翻負', h.bt.flipNeg)}
${btRow('正柱開始收縮', h.bt.contract)}
${btRow('負柱開始收縮（往 0）', h.bt.negContract)}
</tbody></table>
<p class="muted">誠實判讀：翻正後表現只比基準略好、翻負後也不差，這是<b>大週期方向濾網</b>不是進場訊號；
正柱收縮後 20 日不輸基準，<b>收縮不要當賣訊</b>。原參數未公開，本卡是自建代理版（週 RSI14 − 其 5 週均線），不是海伊原版。
每日記錄存本機 txo.htflog，08:35 驗證翻正/收縮後 5/20 日，⑦準確度已分級。不改法人燈號。注意：指數詳情圖的 HTF 柱是各指數週收盤 RSI 版，與本卡台指期 Wilder 暫算版口徑不同、數字不可直接比。</p></section>`;
  }


  // ---------- 陳飛鳥系統代理卡（來源 @chen806334，核心公式黑箱） ----------
  // 作者主打獨創「飛鳥系統」預判高低轉折，打勾/紅點/紫色極區/vol/改良三關價
  // 公式全未公開、靠私訊借用 TradingView 指標，無法複製原版。本卡只做公開可算
  // 的代理：36/60/250MA 均線結構、年線(250MA)乖離、傳統三關價、乖離警示。
  // 公開主張事前9條加權命中50%（2026-11-12~12-20），價位測幅較準、轉折喊話最差。
  function chenSection() {
    const bars = dailyBars();
    if (!bars || bars.length < 300) return '';
    const C = bars.map(b => b.c), i = bars.length - 1, L = bars[i];
    const ma = p => Calc.sma(C, p);
    const m36 = ma(36), m60 = ma(60), m250 = ma(250), m20 = ma(20);
    const cur = { ma36: m36[i], ma60: m60[i], ma250: m250[i] };
    if (cur.ma250 == null) return '';
    const bias250 = (L.c / cur.ma250 - 1) * 100;
    const bias20 = m20[i] ? (L.c / m20[i] - 1) * 100 : null;
    const belowDays = arr => { let k = 0; for (let j = i; j >= 0 && arr[j] != null && C[j] < arr[j]; j--) k++; return k; };
    const structure = L.c >= cur.ma36 && L.c >= cur.ma60 && L.c >= cur.ma250 ? '三線全在現價下方，多方結構'
      : L.c < cur.ma36 && L.c < cur.ma60 && L.c < cur.ma250 ? '三線全在現價上方，空方結構'
      : '三線交錯，結構未定';
    // 傳統三關價（作者改良版公式未公開，只能傳統版代理）：以最新一根日K推算下一交易日
    const rng = L.h - L.l;
    const gate = { up: L.h + rng * 0.382, mid: (L.h + L.l) / 2, down: L.l - rng * 0.382 };
    const gateState = L.c >= gate.up ? '收盤在上關之上' : L.c <= gate.down ? '收盤在下關之下' : L.c >= gate.mid ? '收盤在中關之上、上關之下' : '收盤在中關之下、下關之上';
    // 乖離警示（寫死門檻）：年線乖離 -8% 極端弱反彈、-5% 警戒；20MA乖離±5% 無3日轉折力
    const alerts = [];
    if (bias250 <= -8) alerts.push('年線乖離已達 -8% 極端區：歷史弱反彈傾向（13次後20日均+2.08%），但回測年線多數不到，不要預設彈回年線');
    else if (bias250 <= -5) alerts.push('年線乖離 -5% 以下警戒：歷史後20日約等於基準，反彈回測年線僅36%到達');
    if (bias250 >= 8) alerts.push('年線乖離 +8% 以上過熱警戒：漲多乖離大，追價風險高');
    if (bias20 != null && Math.abs(bias20) >= 5) alerts.push(`20MA乖離 ${s(bias20, 1)}% 達±5%：公開版回測無3日轉折預測力，不要單獨當轉折訊號`);
    if (!alerts.length) alerts.push('乖離未達警示門檻（年線±5%／20MA±5%）');
    // 即時重算回測（2020起，事件收盤進場）：跌破36MA/跌破250MA/年線乖離穿越-8%
    const stat = idxs => [5, 20].map(hz => {
      const rs = idxs.filter(j => j + hz < bars.length).map(j => C[j + hz] / C[j] - 1);
      return rs.length ? { n: rs.length, win: rs.filter(r => r > 0).length / rs.length * 100,
                           avg: rs.reduce((a, r) => a + r, 0) / rs.length * 100 } : null;
    });
    const idx = { base: [], cross36: [], cross250: [], bias8: [] };
    for (let j = 250; j < bars.length; j++) {
      idx.base.push(j);
      if (m36[j - 1] != null && C[j - 1] >= m36[j - 1] && C[j] < m36[j]) idx.cross36.push(j);
      if (m250[j - 1] != null && C[j - 1] >= m250[j - 1] && C[j] < m250[j]) idx.cross250.push(j);
      const b0 = (C[j - 1] / m250[j - 1] - 1) * 100, b1 = (C[j] / m250[j] - 1) * 100;
      if (b0 > -8 && b1 <= -8) idx.bias8.push(j);
    }
    try {
      const log = ld('txo.chenlog', []).filter(x => x.d !== L.t);
      log.push({ d: L.t, close: L.c, ma36: Math.round(cur.ma36), ma60: Math.round(cur.ma60),
                 ma250: Math.round(cur.ma250), bias250: +bias250.toFixed(2),
                 gateUp: Math.round(gate.up), gateMid: Math.round(gate.mid), gateDown: Math.round(gate.down),
                 structure });
      sv('txo.chenlog', log.slice(-180));
    } catch (e) {}
    const row = (label, val, days, col) => `<tr><td><span style="color:${col}">●</span> ${label}</td><td><b class="num">${n(val)}</b></td><td>${L.c >= val ? '<b class="c-sup">現價在上方</b>' : '<b class="c-res">現價在下方</b>'}（${s(L.c - val)} 點${days ? `，已連續 ${days} 天在下方` : ''}）</td></tr>`;
    const btRow = (label, a) => `<tr><td>${label}</td>${a.map(x => x
      ? `<td>${x.n} 次，勝率 <b class="num">${n(x.win, 1)}%</b>，平均 <b class="${cls(x.avg)}">${s(x.avg, 2)}%</b></td>` : '<td>—</td>').join('')}</tr>`;
    return `<section class="sec" id="chen-ind"><h2>陳飛鳥系統代理卡（來源 @chen806334｜核心公式黑箱・公開代理版）</h2>
<p><b>先講清楚：飛鳥系統核心訊號（打勾、紅點、紫色極區、vol、改良三關價）公式全未公開，本卡不是原版，只是公開可算的代理。</b>
作者公開主張事前 9 條加權命中約 <b class="num">50%</b>（2026-11-12～12-20）：價位測幅較準、轉折方向喊話最差，不值得跟單，概念可學、訊號持續驗證。</p>
<p>台指期 <b class="num">${n(L.c)}</b>（${L.t}）：<b>${structure}</b>。年線乖離 <b class="${cls(bias250)}">${s(bias250, 2)}%</b>（現價距 250MA ${s(L.c - cur.ma250)} 點）。</p>
<table class="tbl"><thead><tr><th>均線結構</th><th>數值</th><th>現價位置</th></tr></thead><tbody>
${row('36MA（作者稱空方啟動線）', cur.ma36, belowDays(m36), COL.chen36)}
${row('60MA（季線）', cur.ma60, belowDays(m60), COL.chen60)}
${row('250MA（年線）', cur.ma250, belowDays(m250), COL.chen250)}
</tbody></table>
<p>傳統三關價（以 ${L.t} 高低推算下一交易日，改良版公式未公開）：上關 <b style="color:${COL.chenGate}">${n(gate.up)}</b>、中關 <b class="num">${n(gate.mid)}</b>、下關 <b style="color:${COL.chenGate}">${n(gate.down)}</b>；${gateState}。
回測突破上關後 3 日與基準幾乎相同，三關價只是當日強弱描述、<b>沒有預測力</b>，不要當突破追價訊號。</p>
<p><b>乖離警示：</b>${alerts.join('；')}。</p>
<table class="tbl"><thead><tr><th>台指回測（開頁即時重算，2020起）</th><th>後 5 日</th><th>後 20 日</th></tr></thead><tbody>
${btRow('基準（全部日子）', stat(idx.base))}
${btRow('跌破 36MA（作者稱啟動空方）', stat(idx.cross36))}
${btRow('跌破 250MA 年線', stat(idx.cross250))}
${btRow('年線乖離穿越 -8%（極端）', stat(idx.bias8))}
</tbody></table>
<p class="muted">誠實判讀：跌破 36MA 後反而偏漲，做空不合格（跌破時多已跌深）；36MA 領先 60MA 中位僅 6 天、非宣稱 24 天。
跌破年線後 20 日偏空延續較明確；年線乖離 -8% 有弱反彈但樣本小。每日記錄存本機 txo.chenlog，08:35 驗證事件後 5/20 日與作者新主張，⑦準確度已分級。不改法人燈號。</p></section>`;
  }

// ---------- 徐國華市場溫度計代理卡（來源 @shu3438，公式未公開） ----------
  // 作者 2026-12-17 公開台股市場溫度計：0–10 分、當日 5.11 中性、近20日走勢、
  // 2016–2026 分桶回測後1/3/5/10/20日。成分與權重未公開，無法複製原版；
  // 本卡是概念移植的自製代理版：把「S&P RSI 判冷熱」概念搬到台指，
  // 溫度 = 50%×RSI14/10 + 25%×RSI6/10 + 25%×布林%B(20,2)×10（%B 夾0–1），
  // 全部日K收盤可算、無未來函數。回測結論：<2 冷極端有反彈、>8 熱極端
  // 不是賣訊（熱會更熱），兩端對稱逆勢的溫度計用法不成立。
  function shuTempSeries(bars) {
    const C = bars.map(b => b.c);
    const rsi = p => {
      const out = new Array(C.length).fill(null); let g = 0, l = 0;
      for (let i = 1; i < C.length; i++) {
        const ch = C[i] - C[i - 1], up = Math.max(ch, 0), dn = Math.max(-ch, 0);
        if (i <= p) { g += up / p; l += dn / p; if (i < p) continue; }
        else { g = (g * (p - 1) + up) / p; l = (l * (p - 1) + dn) / p; }
        out[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
      }
      return out;
    };
    const r14 = rsi(14), r6 = rsi(6);
    return bars.map((b, i) => {
      if (r14[i] == null || r6[i] == null || i < 19) return null;
      const w = C.slice(i - 19, i + 1), m = w.reduce((a, x) => a + x, 0) / 20;
      const sd = Math.sqrt(w.reduce((a, x) => a + (x - m) ** 2, 0) / 20);
      const pb = sd === 0 ? 0.5 : Math.max(0, Math.min(1, (C[i] - (m - 2 * sd)) / (4 * sd)));
      const temp = Math.max(0, Math.min(10, 0.5 * r14[i] / 10 + 0.25 * r6[i] / 10 + 0.25 * pb * 10));
      return { t: b.t, c: b.c, temp, r14: r14[i], r6: r6[i], pb };
    });
  }
  function shuSection() {
    const bars = dailyBars();
    if (!bars || bars.length < 300) return '';
    const ser = shuTempSeries(bars), valid = ser.map((x, i) => x && i).filter(i => i !== null && i !== false);
    const i = bars.length - 1, cur = ser[i];
    if (!cur) return '';
    const zone = t => t < 2 ? '冰點（冷極端）' : t < 4 ? '偏冷' : t < 6 ? '中性' : t <= 8 ? '偏熱' : '過熱（熱極端）';
    const stat = idxs => [5, 20].map(hz => {
      const rs = idxs.filter(j => j + hz < bars.length).map(j => bars[j + hz].c / bars[j].c - 1);
      return rs.length ? { n: rs.length, win: rs.filter(r => r > 0).length / rs.length * 100,
                           avg: rs.reduce((a, r) => a + r, 0) / rs.length * 100 } : null;
    });
    const bucket = (lo, hi) => valid.filter(j => ser[j].temp >= lo && ser[j].temp < hi);
    const episode = cond => valid.filter(j => cond(ser[j].temp) && (j === 0 || !ser[j - 1] || !cond(ser[j - 1].temp)));
    try {
      const log = ld('txo.shulog', []).filter(x => x.d !== cur.t);
      log.push({ d: cur.t, close: cur.c, temp: +cur.temp.toFixed(2), r14: +cur.r14.toFixed(1),
                 r6: +cur.r6.toFixed(1), pb: +cur.pb.toFixed(3), zone: zone(cur.temp) });
      sv('txo.shulog', log.slice(-180));
    } catch (e) {}
    // 近20日溫度走勢 SVG（對照作者圖的20日溫度線）＋0–10刻度條
    const seg = ser.slice(-20).filter(Boolean);
    const W = 720, H = 110, px = j => 30 + j * (W - 60) / Math.max(1, seg.length - 1), py = t => H - 12 - t / 10 * (H - 24);
    const pts = seg.map((x, j) => `${px(j).toFixed(1)},${py(x.temp).toFixed(1)}`).join(' ');
    const dots = seg.map((x, j) => `<circle cx="${px(j).toFixed(1)}" cy="${py(x.temp).toFixed(1)}" r="3" fill="${x.temp < 2 ? COL.shuCold : x.temp > 8 ? COL.shuHot : '#ffd54f'}"><title>${x.t} 溫度 ${x.temp.toFixed(2)}</title></circle>`).join('');
    const btRow = (label, a) => `<tr><td>${label}</td>${a.map(x => x
      ? `<td>${x.n} 天，勝率 <b class="num">${n(x.win, 1)}%</b>，平均 <b class="${cls(x.avg)}">${s(x.avg, 2)}%</b></td>` : '<td>—</td>').join('')}</tr>`;
    const cold = episode(t => t < 2), hot = episode(t => t > 8);
    return `<section class="sec" id="shu-ind"><h2>徐國華市場溫度計代理卡（來源 @shu3438｜公式未公開・自製代理版）</h2>
<p><b>先講清楚：作者只公開溫度 0–10 分、2026-12-17 為 5.11 中性與十年分桶回測圖，成分權重沒公開，本卡不是原版。</b>
代理版把「用 RSI 判市場冷熱」的概念移植台指：溫度＝<b class="num">50%×RSI14/10＋25%×RSI6/10＋25%×布林%B×10</b>，日K收盤即時重算。
同日對照：作者 12/17 讀數 5.11，本代理版同日約 4.76，同屬中性但差 0.35 分——只能說量級接近，不能宣稱複製成功。</p>
<p>台指期 <b class="num">${n(cur.c)}</b>（${cur.t}）：溫度 <b class="num">${n(cur.temp, 2)}</b> 分＝<b>${zone(cur.temp)}</b>
（RSI14 <b class="num">${n(cur.r14, 1)}</b>、RSI6 <b class="num">${n(cur.r6, 1)}</b>、布林%B <b class="num">${n(cur.pb, 2)}</b>）。
${cur.temp < 2 ? '已進冷極端：歷史反彈傾向明確，但第一次跌進冰點常還會再跌（接刀風險），分批、不要一次重倉摸底。'
  : cur.temp > 8 ? '已進熱極端：歷史上熱極端後 20 日反而續漲，<b>不要拿來做空或清倉</b>，只代表追價空間變小、回檔幅度可能變大。'
  : '未進極端區（&lt;2 或 &gt;8）：溫度只描述現在冷熱，不給方向，照燈號與結構判讀。'}</p>
<div style="position:relative;height:18px;border-radius:9px;background:linear-gradient(90deg,${COL.shuCold},#35d07f 35%,#ffd54f 55%,#ff9100 78%,${COL.shuHot});margin:8px 0 4px">
<div style="position:absolute;left:calc(${(cur.temp * 10).toFixed(1)}% - 2px);top:-4px;width:4px;height:26px;background:#fff;border-radius:2px;box-shadow:0 0 4px #000"></div></div>
<p class="muted" style="display:flex;justify-content:space-between"><span>0 冰點</span><span>2</span><span>4</span><span>5 中性</span><span>6</span><span>8</span><span>10 過熱</span></p>
<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block" role="img" aria-label="近20日市場溫度走勢">
<line x1="30" y1="${py(2)}" x2="${W - 30}" y2="${py(2)}" stroke="${COL.shuCold}" stroke-dasharray="4 4"/>
<line x1="30" y1="${py(8)}" x2="${W - 30}" y2="${py(8)}" stroke="${COL.shuHot}" stroke-dasharray="4 4"/>
<line x1="30" y1="${py(5)}" x2="${W - 30}" y2="${py(5)}" stroke="#888" stroke-dasharray="2 4"/>
<polyline points="${pts}" fill="none" stroke="#ffd54f" stroke-width="2"/>${dots}</svg>
<p class="muted">近 20 個交易日溫度（虛線：<span style="color:${COL.shuCold}">2 冷極端</span>、5 中性、<span style="color:${COL.shuHot}">8 熱極端</span>；顏色可在改色面板改）。</p>
<table class="tbl"><thead><tr><th>台指回測（開頁即時重算，2019起）</th><th>後 5 日</th><th>後 20 日</th></tr></thead><tbody>
${btRow('基準（全部日子）', stat(valid))}
${btRow('0–2 冰點', stat(bucket(0, 2)))}
${btRow('2–4 偏冷', stat(bucket(2, 4)))}
${btRow('4–6 中性', stat(bucket(4, 6)))}
${btRow('6–8 偏熱', stat(bucket(6, 8)))}
${btRow('8–10 過熱', stat(bucket(8, 10.01)))}
${btRow(`首次跌進冰點事件（${cold.length} 次）`, stat(cold))}
${btRow(`首次衝進過熱事件（${hot.length} 次）`, stat(hot))}
</tbody></table>
<p class="muted">誠實判讀：<b>冷極端有用、熱極端不能反著做。</b>溫度&lt;2 後 5/20 日明顯贏基準（跌深反彈），
但首次跌進冰點的事件報酬較弱、曾有 5 日再跌近兩成的接刀案例；溫度&gt;8 後 5 日只是漲勢暫歇、20 日反而贏基準（熱會更熱），
拿過熱當賣訊會賣在半山腰。2–4 偏冷區反而是全表最弱（冷但未冰＝跌勢中繼），溫度不是越冷越買、要等冰點。
每日記錄存本機 txo.shulog，08:35 驗證極端事件後 5/20 日與作者新讀數對照，⑦準確度已分級。不改法人燈號。</p></section>`;
  }


  // ---------- YUNO 艾略特小浪計數卡（來源 @yuno05199，獨立標註） ----------
  // 作者計數（2026-12-21 轉述，價位可調）：大3自34,816起；小3 36,779→40,111；
  // 小4低38,400；小5確認=站上40,111，目標40,500–40,800；失守38,400計數受損；
  // 跌破34,816作廢。支撐39,450/布林中(自動)/38,888/38,400；
  // 壓力39,760/34均(自動)/40,111/SAR(自動)。數浪是作者主觀計數，本卡只把
  // 價位規則寫死自動判讀距離/觸發，不宣稱計數正確、不改法人燈號。
  const YUNO_DEF = { wave3Start: 34816, w3Lo: 36779, confirm: 40111, w4Lo: 38400,
                     targetLo: 40500, targetHi: 40800, sup1: 39450, sup3: 38888, res1: 39760 };
  let yunoCfg = Object.assign({ ...YUNO_DEF }, ld('txo.yuno.v1', {}));
  // 5分K合成任意分鐘（含夜盤，日盤08:45/夜盤15:00起算，同bars60From5m口徑）
  function barsStepFrom5m(raw, step) {
    if (!raw?.length) return [];
    const groups = new Map();
    for (const x of raw) {
      const dt = new Date((x[0] + 480) * 60000), t = dt.toISOString().slice(0, 16).replace('T', ' ');
      const night = !!x[6], hm = +t.slice(11, 13) * 60 + +t.slice(14, 16), base = night ? 15 * 60 : 8 * 60 + 45;
      let mins = hm - base; if (mins < 0) mins += 24 * 60;
      const sess = night && hm < base ? new Date((x[0] + 480 - 24 * 60) * 60000).toISOString().slice(0, 10) : t.slice(0, 10);
      const key = sess + (night ? 'N' : 'D') + Math.floor(mins / step);
      const g = groups.get(key);
      if (!g) groups.set(key, { t, o: x[1], h: x[2], l: x[3], c: x[4], v: x[5], night, sess });
      else { g.h = Math.max(g.h, x[2]); g.l = Math.min(g.l, x[3]); g.c = x[4]; g.v += x[5] }
    }
    return [...groups.values()];
  }
  // 拋物線SAR（AF 0.02起、每創新高/低+0.02、上限0.2，看盤軟體慣例），日K
  function sarLast(bars) {
    if (!bars || bars.length < 10) return null;
    let sar = bars[0].l, ep = bars[0].h, af = 0.02, up = true;
    for (let i = 1; i < bars.length; i++) {
      sar = sar + af * (ep - sar);
      if (up) {
        sar = Math.min(sar, bars[i - 1].l, i >= 2 ? bars[i - 2].l : bars[i - 1].l);
        if (bars[i].l < sar) { up = false; sar = ep; ep = bars[i].l; af = 0.02; }
        else if (bars[i].h > ep) { ep = bars[i].h; af = Math.min(af + 0.02, 0.2); }
      } else {
        sar = Math.max(sar, bars[i - 1].h, i >= 2 ? bars[i - 2].h : bars[i - 1].h);
        if (bars[i].h > sar) { up = true; sar = ep; ep = bars[i].h; af = 0.02; }
        else if (bars[i].l < ep) { ep = bars[i].l; af = Math.min(af + 0.02, 0.2); }
      }
    }
    return { sar, up };
  }
  function yunoMacdState(bs, label) {
    if (!bs || bs.length < 35) return { label, ok: false, n: bs?.length || 0 };
    const md = macdSeries(bs), m = md[md.length - 1], p = md[md.length - 2];
    let cross = '無交叉', crossAgo = null;
    for (let i = md.length - 1; i >= 1; i--) {
      if (md[i - 1].dif >= md[i - 1].dea && md[i].dif < md[i].dea) { cross = '死叉'; crossAgo = md.length - 1 - i; break; }
      if (md[i - 1].dif <= md[i - 1].dea && md[i].dif > md[i].dea) { cross = '金叉'; crossAgo = md.length - 1 - i; break; }
    }
    const histDir = Math.abs(m.hist) > Math.abs(p.hist) ? (m.hist >= 0 ? '紅柱擴張' : '綠柱擴張')
      : (m.hist >= 0 ? '紅柱縮小' : '綠柱縮小');
    return { label, ok: true, n: bs.length, t: bs[bs.length - 1].t, close: bs[bs.length - 1].c,
             dif: m.dif, dea: m.dea, hist: m.hist, prevHist: p.hist, histDir, cross, crossAgo,
             state: m.dif > m.dea ? 'DIF在DEA上方（短線動能偏強）' : 'DIF在DEA下方（短線動能偏弱，死叉狀態）' };
  }
  function yunoInfo() {
    const bars = dailyBars(); if (!bars || bars.length < 60) return null;
    const raw = cacheD.m5?.bars || [];
    const b5 = barsStepFrom5m(raw, 5), b15 = barsStepFrom5m(raw, 15);
    const L = bars[bars.length - 1];
    const last5 = b5[b5.length - 1];
    // 現價：分K最新收盤（含夜盤）比日K新就用分K，否則日K收盤；誠實標時間
    const price = last5 ? last5.c : L.c, priceT = last5 ? last5.t + (last5.night ? ' 夜盤' : '') : L.t + ' 日K收盤';
    const bb = bollingerLast(bars, 20, 2);
    const ma34 = bars.slice(-34).reduce((a, b) => a + b.c, 0) / 34;
    const sar = sarLast(bars);
    const c = yunoCfg;
    let state, detail;
    if (price < c.wave3Start) { state = '作廢'; detail = `現價已跌破大3起點 ${n(c.wave3Start)}，作者計數作廢，不要再用這套價位。`; }
    else if (price < c.w4Lo) { state = '失守小4低'; detail = `現價跌破小4低 ${n(c.w4Lo)}：小5確認劇本受損/失效，先看能否快速收回，收不回就當計數重數。`; }
    else if (price >= c.targetHi) { state = '小5目標達成（上緣）'; detail = `現價已達目標區上緣 ${n(c.targetHi)}，小5測幅完成，追價風險最高、看轉折訊號。`; }
    else if (price >= c.targetLo) { state = '小5目標區內'; detail = `現價進目標區 ${n(c.targetLo)}–${n(c.targetHi)}，小5接近完成，留意15分/5分死叉與量價背離。`; }
    else if (price >= c.confirm) { state = '小5確認觸發'; detail = `現價站上小3高 ${n(c.confirm)}，小5確認成立，下一站目標 ${n(c.targetLo)}–${n(c.targetHi)}（距 ${n(c.targetLo - price)}–${n(c.targetHi - price)} 點）；跌回 ${n(c.confirm)} 下方確認打折。`; }
    else { state = '小4回檔後反彈中・小5待確認'; detail = `現價在小4低 ${n(c.w4Lo)} 上方（緩衝 ${n(price - c.w4Lo)} 點）、小3高 ${n(c.confirm)} 下方（還差 ${n(c.confirm - price)} 點確認）；未站上確認價前，小5只是劇本不是事實。`; }
    const weekly = group(bars, b => wkey(b.t));
    const wm = macdSeries(weekly), wCur = wm[wm.length - 1], wPrev = wm[wm.length - 2];
    const wHistDir = wCur.hist < 0 ? (wCur.hist > wPrev.hist ? '綠柱縮小（跌勢動能衰減）' : '綠柱擴張（跌勢動能還在放大）')
      : (wCur.hist > wPrev.hist ? '紅柱擴張' : '紅柱縮小');
    return { bars, b5, b15, price, priceT, dayClose: L.c, dayT: L.t, state, detail,
             bbMid: bb?.mid, ma34, sar, cfg: c,
             sup: [[c.sup1, '作者支撐1'], [bb?.mid, '布林中軌（自動・日K20）'], [c.sup3, '作者支撐3'], [c.w4Lo, '小4低＝失守線']],
             res: [[c.res1, '作者壓力1'], [ma34, '34日均線（自動）'], [c.confirm, '小3高＝小5確認線'], [sar?.sar, `SAR（自動・日K${sar?.up ? '多頭' : '空頭'}）`]],
             m15: yunoMacdState(b15, '15分'), m5: yunoMacdState(b5, '5分'),
             weekly: { t: weekly[weekly.length - 1].t, dif: wCur.dif, dea: wCur.dea, hist: wCur.hist, prevHist: wPrev.hist, histDir: wHistDir } };
  }
  // 回測：作者單一計數無法回測，驗的是同型規則（突破前高確認/失守前低/MACD死叉/週綠柱縮）
  function yunoBacktest(bars, b15, b5) {
    const stat = (bs, idx, hz) => {
      const rs = idx.filter(i => i + hz < bs.length).map(i => bs[i + hz].c / bs[i].c - 1);
      return rs.length ? { n: rs.length, win: rs.filter(r => r > 0).length / rs.length * 100,
                           avg: rs.reduce((a, r) => a + r, 0) / rs.length * 100 } : null;
    };
    const dedup = idx => { const out = []; for (const i of idx) if (!out.length || i - out[out.length - 1] > 10) out.push(i); return out; };
    const conf = [], inv = [];
    const C = bars.map(b => b.c);
    for (let i = 60; i < bars.length; i++) {
      const ph = Math.max(...bars.slice(i - 20, i).map(b => b.h)), pl = Math.min(...bars.slice(i - 20, i).map(b => b.l));
      const ph1 = Math.max(...bars.slice(i - 21, i - 1).map(b => b.h)), pl1 = Math.min(...bars.slice(i - 21, i - 1).map(b => b.l));
      const ma50p = C.slice(i - 50, i).reduce((a, x) => a + x, 0) / 50;
      if (bars[i].c > ph && bars[i - 1].c <= ph1 && pl < ph * 0.97) conf.push(i);
      if (bars[i].c < pl && bars[i - 1].c >= pl1 && bars[i - 1].c > ma50p) inv.push(i);
    }
    const confD = dedup(conf), invD = dedup(inv);
    let raceW = 0, raceL = 0;
    for (const i of confD) for (let j = i + 1; j <= Math.min(bars.length - 1, i + 20); j++) {
      if (bars[j].l <= bars[i].c * (1 - 0.0427)) { raceL++; break; }
      if (bars[j].h >= bars[i].c * 1.0125) { raceW++; break; }
    }
    const deathX = bs => { const md = macdSeries(bs), out = [];
      for (let i = 35; i < bs.length; i++) if (md[i - 1].dif >= md[i - 1].dea && md[i].dif < md[i].dea) out.push(i);
      return out; };
    const weekly = group(bars, b => wkey(b.t)), wm = macdSeries(weekly);
    const shrink = [], expand = [];
    for (let i = 35; i < weekly.length - 1; i++) if (wm[i].hist < 0)
      (wm[i].hist > wm[i - 1].hist ? shrink : expand).push(i);
    return { conf: [stat(bars, confD, 5), stat(bars, confD, 20)], confN: confD.length, raceW, raceL,
             inv: [stat(bars, invD, 5), stat(bars, invD, 20)], invN: invD.length,
             base: [stat(bars, bars.map((_, i) => i).filter(i => i >= 60), 5), stat(bars, bars.map((_, i) => i).filter(i => i >= 60), 20)],
             d15: [stat(b15, deathX(b15), 4), stat(b15, deathX(b15), 16)],
             d5: [stat(b5, deathX(b5), 12), stat(b5, deathX(b5), 48)],
             shrink: [stat(weekly, shrink, 4), stat(weekly, shrink, 13)],
             expand: [stat(weekly, expand, 4), stat(weekly, expand, 13)] };
  }
  function yunoSection() {
    const v = yunoInfo(); if (!v) return '';
    const c = v.cfg;
    try {
      const log = ld('txo.yunolog', []).filter(x => x.d !== v.dayT);
      log.push({ d: v.dayT, close: v.dayClose, price: v.price, priceT: v.priceT, state: v.state,
                 confirm: c.confirm, w4Lo: c.w4Lo, bbMid: v.bbMid ? Math.round(v.bbMid) : null,
                 ma34: Math.round(v.ma34), sar: v.sar ? Math.round(v.sar.sar) : null,
                 m15: v.m15.ok ? v.m15.cross + '/' + v.m15.histDir : '資料不足',
                 m5: v.m5.ok ? v.m5.cross + '/' + v.m5.histDir : '資料不足',
                 wHist: Math.round(v.weekly.hist), wHistDir: v.weekly.histDir });
      sv('txo.yunolog', log.slice(-180));
    } catch (e) {}
    const ladder = (rows, kind) => rows.filter(([p]) => p != null).slice().sort((a,b)=>kind==='sup'?b[0]-a[0]:a[0]-b[0]).map(([p, label]) => {
      const d = p - v.price, passed = kind === 'sup' ? v.price >= p : v.price >= p;
      return `<tr><td>${label}</td><td class="num"><b style="color:${kind === 'sup' ? COL.yunoSup : COL.yunoRes}">${n(p)}</b></td>
<td class="num ${cls(d)}">${s(d)} 點（${s(d / v.price * 100, 2)}%）</td><td>${kind === 'sup' ? (passed ? '在現價下方・守住中' : '已跌破・支撐失效（現價下方才算支撐）') : (passed ? '已站上' : '在現價上方・待突破')}</td></tr>`;
    }).join('');
    const macdRow = m => m.ok
      ? `<tr><td><b>${m.label} MACD</b>（${m.t}，${m.n} 根）</td><td>DIF <b class="num">${n(m.dif, 1)}</b>／DEA <b class="num">${n(m.dea, 1)}</b>／柱 <b class="${m.hist >= 0 ? 'r' : 'g'}">${s(m.hist, 1)}</b></td>
<td>${m.state}；${m.histDir}；最近${m.cross}${m.crossAgo === 0 ? '就是這一根' : `在 ${m.crossAgo} 根前`}</td></tr>`
      : `<tr><td><b>${m.label} MACD</b></td><td colspan="2">分K資料不足（${m.n} 根），算不出來，不編造。</td></tr>`;
    const bt = yunoBacktest(v.bars, v.b15, v.b5);
    const btCell = x => x ? `${x.n} 次，勝率 <b class="num">${n(x.win, 1)}%</b>，平均 <b class="${cls(x.avg)}">${s(x.avg, 2)}%</b>` : '—';
    const btRow = (label, a) => `<tr><td>${label}</td><td>${btCell(a[0])}</td><td>${btCell(a[1])}</td></tr>`;
    const inp = (id, label, val) => `<label>${label}<input id="${id}" type="number" inputmode="numeric" step="1" value="${val}"></label>`;
    return `<section class="sec" id="yuno-ind"><h2>YUNO 艾略特小浪計數（來源 @yuno05199｜獨立標註）</h2>
<p><b>計數狀態：<span style="color:${COL.yunoWave};font-size:19px">${v.state}</span></b>（現價 <b class="num">${n(v.price)}</b>，${v.priceT}；日K收盤 ${n(v.dayClose)}，${v.dayT}）。
${v.detail}</p>
<p>作者計數：大3自 <b class="num">${n(c.wave3Start)}</b> 起 → 小3 <b class="num">${n(c.w3Lo)}→${n(c.confirm)}</b> → 小4低 <b class="num">${n(c.w4Lo)}</b> →
小5確認站上 <b class="num">${n(c.confirm)}</b>、目標 <b class="num">${n(c.targetLo)}–${n(c.targetHi)}</b>；失守 <b class="num">${n(c.w4Lo)}</b> 計數受損、跌破 <b class="num">${n(c.wave3Start)}</b> 作廢。
數浪是作者主觀判斷，換一個人數法就不同；本卡只把他的價位規則寫死、隨現價自動判讀距離與觸發，<b>不代表本站認同計數</b>。
確認/失守以現價觸發標示，日K收盤站穩才算數（夜盤衝過不算日K確認）。</p>
<div style="overflow-x:auto"><table class="tbl"><thead><tr><th>支撐階梯</th><th>價位</th><th>距現價</th><th>狀態</th></tr></thead>
<tbody>${ladder(v.sup, 'sup')}</tbody></table></div>
<div style="overflow-x:auto"><table class="tbl"><thead><tr><th>壓力階梯</th><th>價位</th><th>距現價</th><th>狀態</th></tr></thead>
<tbody>${ladder(v.res, 'res')}</tbody></table></div>
<p class="muted">布林中軌＝日K 20日均線、34均＝34日均線、SAR＝日K拋物線（AF 0.02–0.2），三個自動價位每天隨日K更新；其餘是作者固定價位，下方表單可改（作者改口就改這裡，存在這台裝置）。</p>
<div style="overflow-x:auto"><table class="tbl"><thead><tr><th>MACD 狀態（12,26,9・分K含夜盤合成）</th><th>數值</th><th>判讀</th></tr></thead><tbody>
${macdRow(v.m15)}${macdRow(v.m5)}
<tr><td><b>週線 MACD</b>（${v.weekly.t} 那週，本週至今）</td><td>DIF <b class="num">${n(v.weekly.dif)}</b>／DEA <b class="num">${n(v.weekly.dea)}</b>／柱 <b class="${v.weekly.hist >= 0 ? 'r' : 'g'}">${s(v.weekly.hist)}</b>（上週 ${s(v.weekly.prevHist)}）</td>
<td>${v.weekly.histDir}；週線 DIF 還在零軸${v.weekly.dif >= 0 ? '上方' : '下方'}，綠柱縮小只代表跌勢動能衰減、不是翻多確認。</td></tr>
</tbody></table></div>
<p class="muted">15分/5分 MACD 用本站 5分K（含夜盤，2026-11-09 起累積）真算，不是拿60分/日K冒充；分K歷史只有約6週，死叉回測樣本短、數字打折看。</p>
<div style="overflow-x:auto"><table class="tbl"><thead><tr><th>同型規則回測（開頁即時重算；作者單一計數無法回測）</th><th>後 5 日／短</th><th>後 20 日／長</th></tr></thead><tbody>
${btRow('基準（全部日子）', bt.base)}
${btRow(`確認突破：收盤站上前20日高且期間曾回檔≥3%（${bt.confN} 次）`, bt.conf)}
${btRow(`失守：收盤跌破前20日低且前日還在50日線上（${bt.invN} 次）`, bt.inv)}
${btRow('15分 MACD 死叉後（4根/16根）', bt.d15)}
${btRow('5分 MACD 死叉後（12根/48根）', bt.d5)}
${btRow('週線綠柱縮小後（4週/13週）', bt.shrink)}
${btRow('週線綠柱擴張後（4週/13週）', bt.expand)}
</tbody></table></div>
<p class="muted">誠實判讀：確認突破後20日平均贏基準、且先到 +1.25%（目標區中點幅度）比先跌 -4.27%（確認價到失守價幅度）常見得多
（${bt.raceW} 比 ${bt.raceL}，20日內）——但那是因為停損距離本來就遠3倍多，不代表期望值好，突破當天追價的最差20日曾跌近兩成。
失守前低後反而偏漲（跌深反彈），拿失守當做空訊號不合格，只當多方劇本取消。15分死叉後短線偏弱、5分死叉幾乎沒預測力，
死叉只當減碼/不追警示。週綠柱縮小後走勢不比擴張好，縮小≠見底。每日記錄存本機 txo.yunolog，08:35 驗證確認/失守觸發與目標到達，⑦準確度已分級。不改法人燈號。</p>
<form class="form" id="yunoForm"><div class="g3">
${inp('yunoWave3Start', '大3起點（作廢價）', c.wave3Start)}${inp('yunoW3Lo', '小3起點', c.w3Lo)}${inp('yunoConfirm', '小3高＝小5確認價', c.confirm)}
${inp('yunoW4Lo', '小4低＝失守價', c.w4Lo)}${inp('yunoTargetLo', '小5目標下緣', c.targetLo)}${inp('yunoTargetHi', '小5目標上緣', c.targetHi)}
${inp('yunoSup1', '支撐1', c.sup1)}${inp('yunoSup3', '支撐3', c.sup3)}${inp('yunoRes1', '壓力1', c.res1)}
</div><div class="seg"><button type="submit" class="pri">套用價位</button><button type="button" id="yunoReset">回復作者原價位</button>
<span class="muted">作者改計數/價位就改這裡；布林中/34均/SAR 自動算不用填。設定存在這台裝置。</span></div></form></section>`;
  }


  // ---------- 618哥代理卡（來源 Threads @trader__618，代理版非原版） ----------
  // 作者公開概念：多方618＝上漲段回踩0.618支撐、空方618＝下跌段反彈0.618反壓（空方成本區）、
  // 1.618延伸作滿足/大壓；富台/摩台先創高（破低）、台指未同步＝之後還高（還低）；
  // 有效突破＝中長紅站上且回踩不破；三目標管理＝第1-2關大幅減碼、突破第一關保利架第一關。
  // 未公開（黑箱不做）：波段起訖點怎麼選（小組/大組/最大組切換）、神秘均線參數、主力多空倉判斷、
  // 露米籌碼、時間波、三目標生成公式。本卡代理規則寫死公開：小組20日/大組60日/最大組120日，
  // 取該窗最高/最低為波段端點，先低後高＝上漲段、先高後低＝下跌段，每日開頁重算（含最新一根K）。
  // 研究回測（加權2025-04~2026-12極端單邊樣本）：20日區間代理多方618附近n=18，未來5日均+2.72%勝率83%；
  // 60日區間代理零事件——選哪段波決定一切，樣本小、不可外推，空方618在多頭樣本幾乎不構成壓力。
  function trader618Leg(bars, W) {
    const w = bars.slice(-W);
    if (w.length < W) return null;
    let hi = w[0], lo = w[0];
    for (const b of w) { if (b.h > hi.h) hi = b; if (b.l < lo.l) lo = b; }
    const R = hi.h - lo.l, up = lo.t < hi.t, cur = bars[bars.length - 1].c;
    const l618 = up ? hi.h - 0.618 * R : lo.l + 0.618 * R;
    const ext = up ? lo.l + 1.618 * R : hi.h - 1.618 * R;
    return { W, up, hi, lo, R, l618, ext,
             dist: (cur / l618 - 1) * 100, extDist: (cur / ext - 1) * 100,
             targets: [1, 1.272, 1.618].map(r => up ? lo.l + r * R : hi.h - r * R) };
  }
  // 富台/摩台領先背離代理：某日富台/摩台突破前20日高（低）、同日台指未突破自己的前20日高（低）
  // ＝還高（還低）待補，目標＝台指當時前20日高（低），期限自訂20個交易日（作者未公開期限）。
  // 資料：docs/data/multik.json（富台每日快照累積、摩台港交所日盤報告），非作者用的夜盤即時高低，會失真。
  function trader618Diverge(bars, items) {
    const out = [];
    const txIdx = new Map(bars.map((b, i) => [b.t, i]));
    for (const [key, label] of [['ftse', '富台指'], ['msci', '摩台指']]) {
      const ib = items?.[key]?.bars || [];
      if (ib.length < 21) { out.push({ label, insufficient: ib.length }); continue; }
      let pending = null;
      for (let i = 20; i < ib.length; i++) {
        const prior = ib.slice(i - 20, i);
        const ph = Math.max(...prior.map(b => b.h)), pl = Math.min(...prior.map(b => b.l));
        const ti = txIdx.get(ib[i].d);
        if (ti == null || ti < 20) continue;
        const tp = bars.slice(ti - 20, ti);
        const tph = Math.max(...tp.map(b => b.h)), tpl = Math.min(...tp.map(b => b.l));
        if (ib[i].h > ph && bars[ti].h <= tph)
          pending = { label, dir: '還高', date: ib[i].d, inst: ib[i].h, instPrior: ph, target: tph, ti };
        else if (ib[i].l < pl && bars[ti].l >= tpl)
          pending = { label, dir: '還低', date: ib[i].d, inst: ib[i].l, instPrior: pl, target: tpl, ti };
        if (pending && ti > pending.ti) {
          const done = pending.dir === '還高' ? bars[ti].h > pending.target : bars[ti].l < pending.target;
          if (done) pending = null;
        }
      }
      if (pending) {
        pending.elapsed = bars.length - 1 - pending.ti;
        pending.left = 20 - pending.elapsed;
        pending.expired = pending.left < 0;
      }
      out.push(pending || { label, none: true, bars: ib.length, last: ib[ib.length - 1].d });
    }
    return out;
  }
  function trader618Section() {
    const bars = dailyBars();
    if (!bars || bars.length < 130) return '';
    const cur = bars[bars.length - 1];
    const legs = [20, 60, 120].map(W => trader618Leg(bars, W)).filter(Boolean);
    const small = legs[0], big = legs[1];
    const div = trader618Diverge(bars, cacheD.multi?.items);
    // 有效突破檢核：對象＝大組關鍵壓力（下跌段空方618反壓／上漲段波段高點）
    const keyLevel = big.up ? big.hi.h : big.l618;
    const keyName = big.up ? '大組波段高點' : '大組空方618反壓';
    const recent = bars.slice(-6);
    const longRed = b => b.c > b.o && (b.c / b.o - 1) >= 0.008 && (b.h > b.l ? (b.c - b.l) / (b.h - b.l) >= 0.6 : true);
    const breakBar = recent.find(b => longRed(b) && b.c > keyLevel);
    let retest = null;
    if (breakBar) {
      const after = bars.slice(bars.indexOf(breakBar) + 1);
      retest = after.some(b => b.l <= keyLevel * 1.005 && b.c >= keyLevel) ? 'ok'
        : after.some(b => b.c < keyLevel) ? 'fail' : 'wait';
    }
    const effOk = !!breakBar && retest === 'ok';
    try {
      const log = ld('txo.t618log', []).filter(x => x.d !== cur.t);
      log.push({ d: cur.t, close: cur.c,
        legs: legs.map(L => ({ W: L.W, up: L.up, l618: Math.round(L.l618), dist: +L.dist.toFixed(2), ext: Math.round(L.ext) })),
        div: div.map(x => x.insufficient != null ? { label: x.label, insufficient: x.insufficient }
          : x.none ? { label: x.label, none: true }
          : { label: x.label, dir: x.dir, date: x.date, target: Math.round(x.target), elapsed: x.elapsed, expired: !!x.expired }),
        keyLevel: Math.round(keyLevel), effBreak: effOk });
      sv('txo.t618log', log.slice(-180));
    } catch (e) {}
    const legRow = L => `<tr><td>${L.W === 20 ? '小組' : L.W === 60 ? '大組' : '最大組'}（${L.W}日）</td>
<td>${L.up ? '上漲段' : '下跌段'}<br><span class="muted">高 ${n(L.hi.h)}（${L.hi.t}）／低 ${n(L.lo.l)}（${L.lo.t}）</span></td>
<td>${L.up ? '多方618支撐' : '空方618反壓'} <b class="num">${n(L.l618)}</b><br>現價距 <b class="${cls(L.dist)}">${s(L.dist, 2)}%</b>${Math.abs(L.dist) <= 1 ? '（已到價±1%內）' : L.up ? (L.dist > 0 ? '（守在支撐上方）' : '（已跌破支撐）') : (L.dist < 0 ? '（還在反壓下方）' : '（已站上反壓）')}</td>
<td>1.618延伸 <b class="num">${n(L.ext)}</b><br>現價距 <b class="${cls(L.extDist)}">${s(L.extDist, 1)}%</b></td></tr>`;
    const divRow = x => x.insufficient != null
      ? `<li><b>${x.label}</b>：資料不足（目前只有 ${x.insufficient} 根日K，至少要 21 根才能判 20 日新高低；每日快照累積中，不硬判）。</li>`
      : x.none
      ? `<li><b>${x.label}</b>：近段無未完成的領先背離（資料 ${x.bars} 根，最新 ${x.last}）。</li>`
      : `<li><b>${x.label} ${x.dir}待補</b>：${x.date} ${x.label}${x.dir === '還高' ? '先創20日新高' : '先破20日新低'} <b class="num">${n(x.inst, 1)}</b>（前20日${x.dir === '還高' ? '高' : '低'} ${n(x.instPrior, 1)}），台指同日未同步；待補目標＝台指${x.dir === '還高' ? '突破' : '跌破'} <b class="num">${n(x.target)}</b>，已過 ${x.elapsed} 個交易日，${x.expired ? '<b>已逾自訂20日期限、視為失效不再追</b>' : `自訂期限20日還剩 ${x.left} 日`}。</li>`;
    const tgt = small.targets;
    return `<section class="sec" id="t618-ind"><h2>618哥代理卡（來源 Threads @trader__618｜代理版・非原版）</h2>
<p><b>先講清楚：這是代理版，不是作者原版。</b>作者只公開概念（多方618回踩支撐、空方618反壓、1.618延伸、富摩台領先還高還低、有效突破定義、三目標管理），
波段怎麼選段（小組/大組/最大組）沒公開。本卡規則寫死：<b>小組20日／大組60日／最大組120日</b>，取該窗最高最低為波段端點，
先低後高＝上漲段算多方618支撐、先高後低＝下跌段算空方618反壓，每日開頁重算。與現有指標分開看，不改法人燈號。</p>
<p>台指期 <b class="num">${n(cur.c)}</b>（${cur.t}）：小組${small.up ? '多方618支撐' : '空方618反壓'} <b class="num">${n(small.l618)}</b>（現價距 ${s(small.dist, 2)}%）、
大組${big.up ? '多方618支撐' : '空方618反壓'} <b class="num">${n(big.l618)}</b>（現價距 ${s(big.dist, 2)}%）。小組看短線回踩/反壓、大組看波段格局，兩者方向不一致時以大組為格局、小組為進出位置。</p>
<table class="tbl"><thead><tr><th>組別（代理選段）</th><th>波段</th><th>618位與現價距離</th><th>1.618延伸目標</th></tr></thead>
<tbody>${legs.map(legRow).join('')}</tbody></table>
<p class="muted">誠實提醒：研究回測（加權2025-04~2026-12極端單邊樣本）20日區間代理多方618附近 n=18、未來5日均+2.72%勝率83%，
但60日區間代理零事件——<b>選哪段波決定一切，而選段正是作者沒公開的部分</b>；樣本小、空方618在多頭樣本幾乎不構成壓力，不要把代理位當作者的線。</p>
<h3>富台／摩台領先背離監控（代理）</h3>
<ul>${div.map(divRow).join('')}</ul>
<p class="muted">規則寫死：富台/摩台突破前20日高（低）而台指同日未同步＝還高（還低）待補，期限自訂20個交易日（作者未公開期限，過去還低型曾20日內未補）。
資料是網站 multik 日K（富台每日快照累積、摩台港交所日盤結算），不是作者看的夜盤即時高低，會失真；幅度很小的破位（如只破0.1%）訊號更弱。</p>
<h3>有效突破檢核＋三目標管理（代理）</h3>
<ul>
<li>檢核對象：${keyName} <b class="num">${n(keyLevel)}</b>（現價距 ${s((cur.c / keyLevel - 1) * 100, 2)}%）。</li>
<li>① 中長紅站上（漲≥0.8%且收盤在當日區間上段、收盤站上關鍵位）：${breakBar ? `<b>✓ ${breakBar.t} 已站上</b>` : '<b>✗ 近6日沒有</b>（有中長紅但收盤未站上關鍵位不算）'}。</li>
<li>② 回踩不破（站上後低點回測關鍵位±0.5%內且收盤守住）：${!breakBar ? '— 未觸發' : retest === 'ok' ? '<b>✓ 已回踩守住</b>' : retest === 'fail' ? '<b>✗ 回踩跌破、假突破</b>' : '… 已站上、尚未回踩測試'}。</li>
<li>結論：${effOk ? '<b>有效突破成立</b>，壓力轉支撐，回踩不破可追。' : '<b>有效突破未成立</b>，不追價；等中長紅站上關鍵位、回踩不破再說，確定過不了反壓才考慮空。'}</li>
<li>三目標（代理生成、非作者公式：小組波段 1.0／1.272／1.618 延伸）：第1關 <b class="num">${n(tgt[0])}</b>（距 ${s((tgt[0] / cur.c - 1) * 100, 1)}%）、
第2關 <b class="num">${n(tgt[1])}</b>（距 ${s((tgt[1] / cur.c - 1) * 100, 1)}%）、第3關 <b class="num">${n(tgt[2])}</b>（距 ${s((tgt[2] / cur.c - 1) * 100, 1)}%）。
管理規則（作者公開）：到第1–2關大幅減碼保利、突破第一關把保利架在第一關；三關全達有運氣成分，不要全押最後一關。</li>
</ul>
<p class="muted"><b>黑箱不可複製（本卡不做）：</b>神秘均線參數、主力多空倉判斷、露米籌碼/選擇權佈局、時間波、三目標生成公式、限動/群組即時更新。
每日記錄存本機 txo.t618log，08:35 驗證618到價後5/20日、背離還高還低是否在20日內補上、有效突破後延續率，⑦準確度已列代理待驗證。</p></section>`;
  }


  // ---------- 聾五獨立標註卡（艾略特計數＋時間對稱＋過熱，獨立標註） ----------
  // 作者計數：大浪/中浪/小浪 1-2-3、3-1-3-2-3-3（主觀數浪）；目標階梯
  // 40,432／40,614／40,700；時間對稱中心 2026-12-15 09:45、114 根 60分K、
  // 投影 2026-12-23 09:45。失效價作者未公開，本站判準：收破 38,400 前觸及
  // 目標才算。只標註不畫覆線、不加開關、不改法人燈號、backend 不動。
  const LONGWU_DEF = { t1: 40432, t2: 40614, t3: 40700, invalid: 38400,
                       center: '2026-12-15 09:45', span: 114, proj: '2026-12-23 09:45' };
  let longwuCfg = Object.assign({ ...LONGWU_DEF }, ld('txo.longwu.v1', {}));
  function longwuSection() {
    const bars = dailyBars(); if (!bars || bars.length < 60) return '';
    const c = longwuCfg, L = bars[bars.length - 1];
    const raw = cacheD.m5?.bars || [];
    const b5 = barsStepFrom5m(raw, 5), b60 = bars60From5m(raw);
    const last5 = b5[b5.length - 1];
    const price = last5 ? last5.c : L.c;
    const priceT = last5 ? last5.t + (last5.night ? ' 夜盤' : '') : L.t + ' 日K收盤';
    const hiSince = Math.max(...bars.filter(b => b.t >= c.center.slice(0, 10)).map(b => b.h), price);
    const targets = [['第1檔', c.t1], ['第2檔', c.t2], ['第3檔', c.t3]];
    const touched = targets.map(([, t]) => hiSince >= t);
    const invalidHit = L.c < c.invalid;
    // 時間對稱：中心之後已走幾根 60分K（bars60From5m 合成，含夜盤）
    const elapsed = b60.filter(b => b.t > c.center).length;
    const remain = c.span - elapsed;
    const lastT = b60.length ? b60[b60.length - 1].t : priceT;
    const due = lastT >= c.proj;
    // 過熱一行：60分KD＋日KD＋日RSI14
    const kd60 = b60.length >= 9 ? kdSeries(b60)[b60.length - 1] : null;
    const kdD = kdSeries(bars)[bars.length - 1];
    const shu = shuTempSeries(bars).filter(Boolean);
    const rsi14 = shu.length ? shu[shu.length - 1].r14 : null;
    try {
      const log = ld('txo.longwulog', []).filter(x => x.d !== L.t);
      log.push({ d: L.t, close: L.c, price, targets: targets.map(([, t]) => t), touched,
                 invalid: c.invalid, invalidHit, center: c.center, span: c.span, proj: c.proj,
                 elapsed, remain, due, kd60: kd60 ? +kd60.k.toFixed(1) : null,
                 kdDay: kdD ? +kdD.k.toFixed(1) : null, rsi14: rsi14 != null ? +rsi14.toFixed(1) : null });
      sv('txo.longwulog', log.slice(-180));
    } catch (e) {}
    const tgtRow = ([label, t], i) => {
      const d = t - price;
      return `<tr><td>${label}</td><td class="num"><b>${n(t)}</b></td>
<td class="num ${cls(d)}">${s(d)} 點（${s(d / price * 100, 2)}%）</td>
<td>${price >= t ? '<b>現價已觸及</b>' : touched[i] ? '中心日後高點曾觸及、現價已回落' : '未觸及'}</td></tr>`;
    };
    const inp = (id, label, val, type = 'number') =>
      `<label>${label}<input id="${id}" type="${type}" ${type === 'number' ? 'inputmode="numeric" step="1"' : ''} value="${val}"></label>`;
    return `<section class="sec" id="longwu-ind"><h2>聾五計數・時間對稱（獨立標註）</h2>
<h3>① 計數與目標階梯</h3>
<p>作者計數：大浪／中浪／小浪 <b>1-2-3</b>、細部 <b>3-1-3-2-3-3</b>。<b>數浪是主觀判斷</b>，換一個人數法就不同；
本卡只把作者價位寫死、隨現價自動判讀距離與觸及，<b>不代表本站認同計數</b>，不畫覆線、不改法人燈號。
現價 <b class="num">${n(price)}</b>（${priceT}；日K收盤 ${n(L.c)}，${L.t}）。</p>
<div style="overflow-x:auto"><table class="tbl"><thead><tr><th>目標階梯</th><th>價位</th><th>距現價</th><th>觸及狀態</th></tr></thead>
<tbody>${targets.map(tgtRow).join('')}</tbody></table></div>
<p class="muted">注意：這組目標與 YUNO 小5目標 <b class="num">40,500–40,800</b> 重疊，兩位作者看到同一區間<b>非獨立證據</b>、不算兩份，
只是同一個價位區被兩種數法指到。作者<b>失效價未公開</b>；本站判準寫死：日K收盤收破 <b class="num">${n(c.invalid)}</b> 之前觸及目標才算命中，
先收破就判計數失效、不再追目標。${invalidHit ? `<b>目前日K收盤已收破 ${n(c.invalid)}，依本站判準計數失效。</b>` : `緩衝距離統一以現價 <b class="num">${n(price)}</b>（${priceT}）為基準：距失效價 ${n(c.invalid)} 還有 <b class="num">${n(price - c.invalid)}</b> 點，與上方目標距離同一基準；失效判準本身看日K收盤（${n(L.c)}，${L.t}，距失效價 ${n(L.c - c.invalid)} 點），兩個價不要混著比。`}
價位可在下方表單調整（作者改口就改這裡，存這台裝置 txo.longwu.v1）。</p>
<h3>② 時間對稱投影</h3>
<p>中心 <b class="num">${c.center}</b>、跨度 <b class="num">${c.span}</b> 根 60分K、投影到期 <b class="num">${c.proj}</b>（皆可調）。
用本站 5分K合成的 60分K（含夜盤）實數：中心之後已走 <b class="num">${elapsed}</b> 根、${remain > 0 ? `還剩 <b class="num">${remain}</b> 根` : remain === 0 ? '剛好到期（剩 0 根）' : `已過期 <b class="num">${Math.abs(remain)}</b> 根`}
（最新 60分K ${lastT}）。狀態：${due ? '<b>已到期</b>，等結算判準驗證' : '<b>未到期</b>，投影窗還沒到'}。</p>
<p class="muted">結算判準寫死：<b>${c.proj.slice(0, 10)} 前後 1 日內出現局部低點、之後 3 日反彈 ≥2% 才算命中</b>；
沒有低點、或反彈不到 2%，都判未命中，不事後放寬窗口。回測提醒：6日對稱翻轉命中率只有 45.4%、相關 -0.052，
時間對稱歷史上幾乎沒有預測力（見⑦準確度），只當日曆提醒、不當進場訊號。</p>
<h3>③ 過熱一行</h3>
<p>60分KD K＝<b class="num">${kd60 ? n(kd60.k, 1) : '資料不足'}</b>／日KD K＝<b class="num">${kdD ? n(kdD.k, 1) : '—'}</b>／日RSI14＝<b class="num">${rsi14 != null ? n(rsi14, 1) : '—'}</b>。
對照作者說的「約93」：核對屬實的是 60分K KD（當時 94.8），日RSI14 當時僅 76、沒那麼熱，兩者不要混為一談。
過熱只提醒不追高——⑦準確度回測：KD&gt;90 後 20 日平均 <b class="r">+2.72%</b> 續漲，<b>過熱不是賣訊</b>，拿來做空不合格。</p>
<form class="form" id="longwuForm"><div class="g3">
${inp('lwT1', '目標第1檔', c.t1)}${inp('lwT2', '目標第2檔', c.t2)}${inp('lwT3', '目標第3檔', c.t3)}
${inp('lwInvalid', '本站失效判準（收破）', c.invalid)}${inp('lwSpan', '時間對稱跨度（60分K根數）', c.span)}
${inp('lwCenter', '對稱中心（YYYY-MM-DD HH:MM）', c.center, 'text')}${inp('lwProj', '投影到期（YYYY-MM-DD HH:MM）', c.proj, 'text')}
</div><div class="seg"><button type="submit" class="pri">套用</button><button type="button" id="longwuReset">回復作者原值</button>
<span class="muted">作者改計數/價位/中心就改這裡；設定存這台裝置。每日記錄存本機 txo.longwulog，08:35 驗證目標觸及順序與時間對稱結算，⑦準確度已列待驗證。</span></div></form></section>`;
  }

  // ---------- 上升／下降通道（可動態調整） ----------
  // 自動通道算法（只是初始值，之後可拖曳微調）：下降取最近 90 根、上升取最近 45 根日 K，
  // 方向先看前後段平均收盤（auto），上升通道用前後半段各一個波段低點連基準線、
  // 下降通道用前後半段各一個波段高點；另一軌距離取期間內價格離基準線的
  // 75 百分位距離，避免單一極端值把通道撐太寬。這不是精準預測，只是把
  // 「平行線」畫法變成可調整的工具。
  function autoChannel(bars, mode) {
    const avg = a => a.reduce((s, b) => s + b.c, 0) / a.length;
    const dir = mode === 'up' || mode === 'down' ? mode
      : (avg(bars.slice(-20)) >= avg(bars.slice(-90, -70)) ? 'up' : 'down');
    const N = dir === 'up' ? 45 : 90;   // 上升通道看近段反彈低點，下降通道看較長波段高點
    const w = bars.slice(-N), half = Math.floor(w.length / 2);
    const pick = (arr, off, minIdx) => arr.reduce((m, b, i) => {
      if (off + i < minIdx) return m;
      const v = dir === 'up' ? b.l : b.h, mv = dir === 'up' ? m.b.l : m.b.h;
      return (dir === 'up' ? v < mv : v > mv) ? { b, i: off + i } : m;
    }, { b: arr[Math.max(0, minIdx - off)] || arr[0], i: Math.max(off, minIdx) });
    const A = pick(w.slice(0, half), 0, 0);
    const B = pick(w.slice(half), half, A.i + 20);   // 錨點至少隔 20 根，斜率才不會被相鄰極值扭曲
    const pa = dir === 'up' ? A.b.l : A.b.h, pb = dir === 'up' ? B.b.l : B.b.h;
    const slope = (pb - pa) / Math.max(1, B.i - A.i);
    const dists = w.map((b, i) => (dir === 'up' ? b.h : b.l) - (pa + slope * (i - A.i)))
      .map(v => dir === 'up' ? v : -v).sort((x, y) => x - y);
    const width = Math.max(100, dists[Math.floor(dists.length * 0.75)] || 100);
    return { mode: dir, a: { t: A.b.t, p: Math.round(pa) }, b: { t: B.b.t, p: Math.round(pb) },
             offset: Math.round(dir === 'up' ? width : -width), auto: true };
  }
  const chanIdx = (bars, t) => { const i = bars.findIndex(b => b.t >= t); return i < 0 ? bars.length - 1 : i };
  // 寬度上限試行：有效寬度 = min(原始寬度, 現價 × capPct%)，錨點基準軌不動、另一軌往內收
  const chanCap = (bars, ch) => {
    const raw = Math.abs(ch.offset), px = bars[bars.length - 1]?.c || 0;
    const cap = ch.capOn === false || !px ? Infinity : px * Math.max(1, Math.min(50, +ch.capPct || 12)) / 100;
    return { raw, eff: Math.min(raw, cap), capped: raw > cap };
  };
  // 通道在第 gi 根（可為未來根數）的上下軌與中線
  function channelAt(bars, ch, gi) {
    const ai = chanIdx(bars, ch.a.t), bi = chanIdx(bars, ch.b.t);
    const slope = (ch.b.p - ch.a.p) / Math.max(1, bi - ai);
    const cap = chanCap(bars, ch);
    const base = ch.a.p + slope * (gi - ai), other = base + Math.sign(ch.offset || 1) * cap.eff;
    return { slope, base, upper: Math.max(base, other), lower: Math.min(base, other),
             mid: (base + other) / 2, ai, bi, rawWidth: cap.raw, effWidth: cap.eff, capped: cap.capped };
  }
  function ensureChan(bars) {
    if (!chan.a || !chan.b || chan.offset == null) {
      const ac = autoChannel(bars, chan.mode);
      chan = { ...chan, mode: ac.mode, a: ac.a, b: ac.b, offset: ac.offset };
    }
    return chan;
  }
  function channelSection(ind) {
    const bars = ind.bars, L = bars[bars.length - 1], i = bars.length - 1;
    if (!L || bars.length < 90) return '';
    ensureChan(bars);
    const at = channelAt(bars, chan, i), fut = channelAt(bars, chan, i + 20);
    const pos = (L.c - at.lower) / Math.max(1, at.upper - at.lower) * 100;
    const dirTxt = at.slope > 0 ? '上升通道' : at.slope < 0 ? '下降通道' : '水平通道';
    const state = pos > 100 ? '已突破上軌' : pos < 0 ? '已跌破下軌'
      : pos >= 80 ? '接近上軌' : pos <= 20 ? '接近下軌' : '在通道中段';
    return `<section class="sec" id="channel-ind"><h2>上升／下降通道（可動態調整）</h2>
<p>目前是<b style="color:#8ab4ff">${dirTxt}</b>（斜率 <b class="num">${s(at.slope, 1)}</b> 點／日），現價 <b class="num">${n(L.c)}</b> 在通道
<b class="num">${pos.toFixed(0)}%</b> 位置（0%＝下軌、100%＝上軌），<b>${state}</b>。
上軌 <b class="c-res">${n(at.upper)}</b>、中線 <b class="c-neck">${n(at.mid)}</b>、下軌 <b class="c-sup">${n(at.lower)}</b>；
照目前斜率延伸 20 個交易日後，上軌約 <b class="c-res">${n(fut.upper)}</b>、下軌約 <b class="c-sup">${n(fut.lower)}</b>（圖上已畫出延伸段）。
通道只是把平行線畫法工具化，突破／跌破不代表一定續漲續跌。</p>
<p class="muted">⚠ <b>通道寬度上限試行中，回測驗證中</b>：寬度上限 ${chan.capOn === false ? '已關閉' : `現價 ${chan.capPct || 12}%`}，
原始寬度 <b class="num">${n(at.rawWidth)}</b> 點${at.capped ? `，已收至有效寬度 <b class="num">${n(at.effWidth)}</b> 點（錨點軌不動、另一軌往內收），位置 % 與市場溫度通道分項同步用收窄後算法` : '，未觸發上限'}。
每日回測追蹤有用與否，沒用就移除。</p>
<div class="seg"><span class="muted">自動抓</span>
<button data-chan-auto="auto">自動方向</button><button data-chan-auto="up">上升通道</button>
<button data-chan-auto="down">下降通道</button>
<button data-chan-edit class="${chan.edit ? 'on' : ''}">拖曳調整・目前${chan.edit ? '開（拖圖上圓點）・按了關' : '關・按了開'}</button>
<button data-chan-cap class="${chan.capOn === false ? '' : 'on'}">寬度上限試行・目前${chan.capOn === false ? '關・按了開' : '開・按了關'}</button></div>
<form class="form" id="chanForm"><div class="g3">
<label>錨點 A 日期<input id="chanAt" type="date" max="${L.t}" value="${esc(chan.a.t)}"></label>
<label>錨點 A 價位<input id="chanAp" type="number" inputmode="numeric" step="1" value="${Math.round(chan.a.p)}"></label>
<label>錨點 B 日期<input id="chanBt" type="date" max="${L.t}" value="${esc(chan.b.t)}"></label>
</div><div class="g3">
<label>錨點 B 價位<input id="chanBp" type="number" inputmode="numeric" step="1" value="${Math.round(chan.b.p)}"></label>
<label>斜率（點／日）<input id="chanSlope" type="number" inputmode="decimal" step="0.1" value="${at.slope.toFixed(1)}"></label>
<label>通道寬度（點）<input id="chanWidth" type="number" inputmode="numeric" min="10" step="10" value="${Math.round(Math.abs(chan.offset))}"></label>
<label>寬度上限（% 現價，試行）<input id="chanCapPct" type="number" inputmode="decimal" min="1" max="50" step="1" value="${chan.capPct || 12}"></label>
</div>
<div class="seg"><button type="submit" class="pri">套用調整</button>
<span class="muted">改斜率會自動換算錨點 B 價位；設定存在這台裝置。開「拖曳調整」後，圖上 A／B 圓點改斜率與位置、另一軌圓點改寬度，拖的時候即時重繪；關閉時滑動 K 棒照常看價。</span></div></form>
<ul class="cmp-why"><li><b>自動通道算法：</b>下降通道取最近 90 根、上升通道取最近 45 根，連前後半段波段高／低點（錨點至少隔 20 根），另一軌距離取期間 75 百分位距離。它只是初始值，趨勢轉折時要自己拖曳或重抓，不要當精準支撐壓力。</li></ul></section>`;
  }

  // 鄭詩翰均線系統（87MA/284MA・43月線・寶塔線・台指VIX恐慌背離）
  // 回測：加權指數1997-07~2026-12（7,221根）＋台指期2019~2026交叉驗證，詳見 STRATEGIES.md。
  // 分級誠實標示：格局/狀態普通可用、交叉與碰線事件弱、VIX背離樣本74天待驗證。不改燈號。
  function chengInfo(ind) {
    const bars = ind.bars, i = bars.length - 1, L = bars[i];
    if (!L || ind.ma284[i] == null) return null;
    const ma87 = ind.ma87[i], ma284 = ind.ma284[i];
    const slope20 = ind.ma284[i - 20] ? ma284 / ind.ma284[i - 20] * 100 - 100 : null;
    const flips = ind.pagodaFlips;
    // 台指VIX背離：對齊日K日期。底部背離=指數收盤創20日新低且VIX未創20日新高；
    // 指數新高VIX未新高一併顯示（回測樣本74天，待驗證）。VIX寶塔：VIX收盤破前10日低翻綠=恐慌退潮。
    const vixMap = new Map((S.market?.vix || []).map(x => [x.d, x.v]));
    const aligned = bars.map((b, j) => ({ j, t: b.t, c: b.c, v: vixMap.get(b.t) })).filter(x => x.v != null);
    let vixInfo = null;
    if (aligned.length >= 21) {
      const a = aligned[aligned.length - 1], prev = aligned.slice(-21, -1);
      let st = null, lastFlip = null;
      aligned.forEach((x, j) => {
        if (j < 10) return;
        const w = aligned.slice(j - 10, j).map(y => y.v);
        if (x.v > Math.max(...w) && st !== 'red') { st = 'red'; lastFlip = { t: x.t, type: '翻紅（恐慌升溫）' } }
        else if (x.v < Math.min(...w) && st !== 'green') { st = 'green'; lastFlip = { t: x.t, type: '翻綠（恐慌退潮）' } }
      });
      vixInfo = { date: a.t, vix: a.v, n: aligned.length,
        idxNewLow: a.c < Math.min(...prev.map(x => x.c)),
        idxNewHigh: a.c > Math.max(...prev.map(x => x.c)),
        vixNewHigh: a.v > Math.max(...prev.map(x => x.v)),
        vix20High: Math.max(...prev.map(x => x.v)), vix20Low: Math.min(...prev.map(x => x.v)),
        pagoda: st, lastFlip };
      vixInfo.bottomDiv = vixInfo.idxNewLow && !vixInfo.vixNewHigh;
      vixInfo.topNote = vixInfo.idxNewHigh && !vixInfo.vixNewHigh;
    }
    return { date: L.t, close: L.c, ma87, ma284, slope20,
      closeVs87: L.c / ma87 * 100 - 100, closeVs284: L.c / ma284 * 100 - 100,
      ma87Vs284: ma87 / ma284 * 100 - 100,
      deduct87: bars[i - 86] ? { t: bars[i - 86].t, c: bars[i - 86].c } : null,
      deduct284: bars[i - 283] ? { t: bars[i - 283].t, c: bars[i - 283].c } : null,
      pagoda: ind.pagoda[i], lastFlip: flips.length ? flips[flips.length - 1] : null,
      ma43m: ind.ma43m,
      dist43: ind.ma43m.completed ? L.c / ind.ma43m.completed * 100 - 100 : null,
      vix: vixInfo };
  }

  // 鄭詩翰社團深挖（2026-12-20）：43MA日生命線／扣抵倒數／回測第二買點／CB溫度／融資四象限／安全期日曆。
  // 回測數字（加權20年）由深挖報告提供，寫死文案並標分級；CB均價由櫃買清單×Yahoo逐檔收盤自動計算；
  // 融資餘額由 build_market.py 抓證交所 MI_MARGN 自動更新（S.market.margin），抓不到才用手動欄。不改燈號。
  let cbCfg = Object.assign({ avg: '', below: '', date: '' }, ld('txo.cbTemp.v1', {}));
  let marginCfg = Object.assign({ amt: '', chg: '', date: '' }, ld('txo.marginQ.v1', {}));
  function deductForecast(bars, ma, p) {
    const i = bars.length - 1, close = bars[i].c;
    const seq = [];
    for (let k = 1; k <= 20; k++) {
      const d = bars[i - p + k]; if (!d) break;
      seq.push({ k, t: d.t, c: d.c, push: close - d.c }); // push>0：若價格不動，該日扣抵把均線往上推
    }
    const proj20 = ma[i] + seq.reduce((a, x) => a + x.push, 0) / p;
    let turn = null;
    for (let k = 1; k < seq.length; k++)
      if ((seq[k - 1].push > 0) !== (seq[k].push > 0)) { turn = seq[k]; break }
    const hi = seq.reduce((a, x) => x.c > a.c ? x : a, seq[0] || { c: 0 });
    const lo = seq.reduce((a, x) => x.c < a.c ? x : a, seq[0] || { c: 0 });
    return { p, seq, proj20, turn, hi, lo,
      upDays: seq.filter(x => x.push > 0).length,
      dir: proj20 > ma[i] ? '往上' : proj20 < ma[i] ? '往下' : '持平' };
  }
  function chengDeepInfo(ind) {
    const bars = ind.bars, i = bars.length - 1, L = bars[i];
    if (!L || ind.ma284[i] == null || ind.ma43d[i] == null) return null;
    // 43MA日生命線：連續站上/跌破天數、最近站上日、假突破（站上隔天灌破）
    let streak = 0; const above = L.c > ind.ma43d[i];
    for (let j = i; j >= 0 && ind.ma43d[j] != null && (bars[j].c > ind.ma43d[j]) === above; j--) streak++;
    const crossUp = j => j > 0 && ind.ma43d[j] != null && ind.ma43d[j - 1] != null
      && bars[j - 1].c <= ind.ma43d[j - 1] && bars[j].c > ind.ma43d[j];
    let lastCrossUp = null;
    for (let j = i; j > 0; j--) if (crossUp(j)) { lastCrossUp = { t: bars[j].t, daysAgo: i - j }; break }
    const fakeBreak = i > 0 && crossUp(i - 1) && L.c < ind.ma43d[i]; // 昨天站上、今天灌破
    // 第二買點/乖離修正：87>284架構下，價格回測87±2%或284±2%（進帶首日事件）
    const events = [];
    for (let j = 1; j <= i; j++) {
      if (ind.ma284[j] == null || ind.ma87[j] <= ind.ma284[j]) continue;
      for (const [p, ma] of [[87, ind.ma87], [284, ind.ma284]]) {
        const inBand = x => ma[x] != null && Math.abs(bars[x].c / ma[x] - 1) <= 0.02;
        if (inBand(j) && !inBand(j - 1)) events.push({ i: j, t: bars[j].t, p });
      }
    }
    const in87 = ind.ma87[i] > ind.ma284[i] && Math.abs(L.c / ind.ma87[i] - 1) <= 0.02;
    const in284 = ind.ma87[i] > ind.ma284[i] && Math.abs(L.c / ind.ma284[i] - 1) <= 0.02;
    // 安全期日曆：2027勞動節（5/1）後空手倒數
    const target = new Date('2027-05-01T00:00:00Z'), cur = new Date(L.t + 'T00:00:00Z');
    const daysToMay = Math.round((target - cur) / 864e5);
    return { date: L.t, close: L.c, ma43d: ind.ma43d[i], above, streak, lastCrossUp, fakeBreak,
      dist43d: L.c / ind.ma43d[i] * 100 - 100,
      ded87: deductForecast(bars, ind.ma87, 87), ded284: deductForecast(bars, ind.ma284, 284),
      events, lastEvent: events.length ? events[events.length - 1] : null, in87, in284, daysToMay };
  }
  function chengDeepSection(ind) {
    const v = chengDeepInfo(ind);
    if (!v) return '';
    const pct = (x, d = 1) => `<b class="${x >= 0 ? 'r' : 'g'}">${x >= 0 ? '+' : ''}${x.toFixed(d)}%</b>`;
    const life = v.fakeBreak
      ? `<b class="g">假突破警示：昨天才站上43MA、今天就灌破</b>（社團說法是短線轉弱；但回測36次假突破後20日反而均+1.58%，警訊很弱，✗不要單靠它做空）`
      : v.above && v.streak >= 3
        ? `<b class="r">已站穩 ${v.streak} 天（≥3天）</b>，社團說法是短波安全期；回測站穩3天106次、後20日均+1.80%勝率62.3%（基準+0.92%/60.6%），只比基準好一點，△普通、不是保證`
        : v.above
          ? `剛站上第 ${v.streak} 天，還沒站穩2–3天；社團說法要站穩2–3天才算短波安全期，先觀察隔天會不會灌破`
          : `在43MA下方已 ${v.streak} 天，短波安全期未到；站回並站穩2–3天才轉強（回測△普通）`;
    const dedCard = (d, col) => `<div class="sig" style="border-top:4px solid ${col}">
<div><b style="color:${col}">${d.p}MA 扣抵倒數（未來20日）</b></div>
<p>若價格停在現價不動，20日後 ${d.p}MA 約移到 <b class="num">${n(d.proj20)}</b>（斜率${d.dir}）；未來20日扣抵有 <b class="num">${d.upDays}/20</b> 天低於現價（把均線往上推）。</p>
<p class="muted">扣抵最高 ${d.hi.t} 收 ${n(d.hi.c)}（那天均線最容易被往下拉）、最低 ${d.lo.t} 收 ${n(d.lo.c)}。${d.turn ? `扣抵高低在第 ${d.turn.k} 個交易日附近換邊（扣抵 ${d.turn.t} 收 ${n(d.turn.c)}），斜率方向可能在那時轉折（估算、未扣假日）。` : '未來20日扣抵都在現價同一側，斜率方向暫不轉折。'}扣抵只是均線的數學、不是價格預測，價格一動結論就變。</p></div>`;
    const second = v.in87 ? '<b class="r">目前正回測87MA±2%帶內</b>（第二買點觀察區）'
      : v.in284 ? '<b class="r">目前正回測284MA±2%帶內</b>（乖離修正觀察區）'
      : `目前不在回測帶內${v.lastEvent ? `；最近一次進帶是 ${v.lastEvent.t} 回測${v.lastEvent.p}MA` : ''}`;
    // CB市場溫度（自動：build_market.py 櫃買發行清單×Yahoo逐檔最近收盤；手動值只當備援）
    const cbAuto = S.market?.cb;
    const cbAvg = cbAuto?.avg ?? (+cbCfg.avg || null);
    const cbBelow = cbAuto?.below_pct ?? (cbCfg.below === '' ? null : +cbCfg.below);
    const cbPlan = cbAvg == null ? null
      : cbAvg > 105 && (cbBelow == null || cbBelow < 40) ? ['A 積極水位', 'CB均價>105且破百占比<40%：市場願意給溢價，風險偏好高']
      : cbAvg < 100 || (cbBelow != null && cbBelow > 45) ? ['C 保守水位', 'CB均價<100或破百占比>45%：CB被當債券賣、風險偏好低，先保守']
      : ['B 中性水位', 'CB均價100–105或破百占比40–45%：溫度中間，照原劇本、不加碼不恐慌'];
    // 融資四象限（自動：證交所MI_MARGN；無自動資料才用手動）
    const mg = S.market?.margin;
    const mgAmt = mg?.amount_yi ?? (+marginCfg.amt || null);
    const mgChg = mg?.chg_yi ?? (marginCfg.chg === '' ? null : +marginCfg.chg);
    const bars = ind.bars, idxChg = bars.length > 1 ? v.close - bars[bars.length - 2].c : 0;
    const quad = mgChg == null ? null
      : idxChg >= 0 && mgChg <= 0 ? ['健康多頭', '指數漲、融資不增反減：漲勢不靠槓桿追價，籌碼較乾淨']
      : idxChg >= 0 && mgChg > 0 ? ['風險累積', '指數漲、融資同步增加：槓桿在追價，漲多時回檔會被融資賣壓放大']
      : idxChg < 0 && mgChg < 0 ? ['清洗進行/完成觀察', '指數跌、融資跟著減：槓桿在退場，清洗後浮額較少（要連續幾天才算完成）']
      : ['接刀風險', '指數跌、融資還在增加：有人用槓桿接刀，斷頭賣壓還沒出清，最危險的一格'];
    const inp = 'style="width:110px;font-size:16px;padding:7px 9px;background:#151012;border:1px solid var(--line);border-radius:8px;color:var(--ink)"';
    return `<section class="sec" id="cheng-deep"><h2>鄭詩翰社團深挖：43MA生命線・扣抵倒數・第二買點・融資四象限・安全期日曆</h2>
<p>台指期日K（${v.date} 收 <b class="num">${n(v.close)}</b>；加權口徑數值略有差、方向對照為主（舊12/18對照快照已移除，避免停舊誤讀））。不改法人選擇權燈號。</p>
<div class="kpis">
${kpi('k-cheng', '43MA日生命線', n(v.ma43d), `現價距它 ${v.dist43d.toFixed(1)}%・${v.above ? '站上' : '跌破'}第 ${v.streak} 天${v.lastCrossUp ? `・最近站上 ${v.lastCrossUp.t}` : ''}`, cls(v.close - v.ma43d))}
${kpi('k-cheng', '回測第二買點', v.in87 ? '回測87中' : v.in284 ? '回測284中' : '不在帶內', '87>284時回測87±2%／284±2%（△普通）', v.in87 || v.in284 ? 'r' : '')}
${kpi('k-cheng', '融資四象限', quad ? quad[0] : '資料不足', mgAmt == null ? '無自動資料也未手動輸入' : `融資餘額 ${n(mgAmt)} 億・日變化 ${mgChg >= 0 ? '+' : ''}${mgChg.toFixed(1)} 億（${mg ? '證交所自動' : '手動'}）`, '')}
${kpi('k-cheng', '2027勞動節倒數', v.daysToMay > 0 ? v.daysToMay + ' 天' : '已到/已過', '社團主張：2027勞動節後空手（待驗證）', '')}
</div>
<p><b style="color:${COL.ma43d}">43MA日生命線（△普通）：</b>${life}。圖上<span style="color:${COL.ma43d}">亮綠線</span>就是43MA（顏色可在改色面板改）。</p>
<div class="sigs">${dedCard(v.ded87, COL.ma87)}${dedCard(v.ded284, COL.ma284)}</div>
<p><b style="color:${COL.secondBuy}">回測284第二買點／乖離修正（△普通）：</b>${second}。回測（加權20年）：87&gt;284架構下回測87±2%共85次、後20日均+0.88%勝率64.7%；回測284共28次、均+0.75%勝率75%（次數少）。圖上<span style="color:${COL.secondBuy}">紫圈</span>標進帶首日。這是「回檔到成本附近」的位置參考、不是必買點，跌破帶下緣就失效。</p>
<p>CB相關（均價/破百/ABC水位/歷史）統一放 <a href="#cb"><b>⑨ CB可轉債專頁</b></a>，這頁不重複顯示。</p>
<p><b style="color:${COL.marginQ}">融資四象限（？待驗證）：</b>${quad ? `<b>${quad[0]}</b>：${quad[1]}。（融資餘額 <b class="num">${n(mgAmt)}</b> 億、日變化 <b class="${cls(mgChg)}">${mgChg >= 0 ? '+' : ''}${mgChg.toFixed(1)} 億</b>，${mg ? `證交所MI_MARGN自動抓取 ${mg.d}` : '手動輸入'}；指數日變化 ${s(idxChg)} 點）` : '融資資料不足，不編造判讀。'}融資是散戶槓桿溫度，四象限是本站整理定義、尚未回測，不要單獨下單。</p>
<form id="marginForm"><div class="seg">
<label>融資餘額(億) <input id="mgAmt" type="text" inputmode="decimal" value="${esc(marginCfg.amt)}" placeholder="自動抓取時免填" ${inp}></label>
<label>日變化(億) <input id="mgChg" type="text" inputmode="decimal" value="${esc(marginCfg.chg)}" placeholder="例如 -25.6" ${inp}></label>
<button type="submit" class="pri">儲存融資手動值</button><span class="muted">有證交所自動資料時以自動為準，手動只當備援。</span></div></form>
<p><b>國安基金／安全期日曆（？待驗證）：</b>距2027勞動節（5/1）還有 <b class="num">${v.daysToMay}</b> 天；社團主張2027上半年逃命波、勞動節後空手，是時間主張、無回測證據，只當日曆提醒。國安基金參考區看43月線（上方鄭詩翰卡），歷次進場距43月線-22%~+14%很寬。代表字「<b>控</b>」註記：官方傾向控盤穩盤、上檔水位有上限思維（漲太快可能被降溫），不是保證護盤、也不是買進訊號；已同步寫進每日決策頁劇本看板。</p>
<ul class="cmp-why"><li><b>分級（⑦準確度頁同步）：</b>43MA站穩、回測第二買點＝△普通；假突破灌破警示＝✗不行（回測後反而偏上）；扣抵倒數＝數學推算（價格不動假設）；CB溫度、融資四象限、安全期日曆＝？待驗證。每日08:35排程記錄狀態並結算5/20日。</li></ul>
</section>`;
  }

  // 扣抵值影響計算（2026-12-21 使用者要求）：全均線扣抵門檻＋即時動態重算。
  // 原理：N日均線明天變化 =(明日收盤－N天前收盤)/N；N天前收盤就是「明日扣抵值」。
  // 明日收盤高於扣抵值均線往上、低於往下；差多少除以N就是每天推升/下拉幾點。
  // 盤中用群益即時價(S.chain.underlying.price)當暫定收盤，價格一變整卡重算（tick sig 含即時價）；
  // 未來5/20日投影假設價格停在現價不動，是均線數學不是價格預測。不改燈號。
  function deductImpactInfo(ind) {
    const bars = ind.bars, i = bars.length - 1, L = bars[i];
    if (!L || i < 300) return null;
    const livePx = S.chain?.underlying?.price;
    const pc = (livePx != null && livePx > 0 && Math.abs(livePx / L.c - 1) < 0.15) ? livePx : L.c;
    const live = pc !== L.c || !!L.live;
    const C = bars.map(b => b.c);
    const rows = [5, 10, 20, 43, 55, 60, 87, 89, 200, 284].map(p => {
      const maArr = Calc.sma(C, p), ma0 = maArr[i];
      if (ma0 == null || !bars[i - p]) return null;
      const ma = ma0 + (pc - L.c) / p;                 // 以即時價暫算的目前均線
      const todayDed = bars[i - p];                    // 今天扣掉的舊收盤
      const todayPush = (pc - todayDed.c) / p;         // 今天均線被推升/下拉點數
      const nextDed = bars[i - p + 1];                 // 明日扣抵值＝明日門檻
      const nextPush = (pc - nextDed.c) / p;           // 明日收盤=現價時均線變化
      const fut = [];                                  // 未來20個交易日依序扣抵
      for (let k = 1; k <= 20; k++) { const d = bars[i - p + k]; if (d) fut.push({ k, t: d.t, c: d.c, push: (pc - d.c) / p }); }
      const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
      const proj = h => ma + fut.slice(0, h).reduce((a, x) => a + x.push, 0);
      let turn = null;
      for (let k = 1; k < fut.length; k++) if ((fut[k - 1].push > 0) !== (fut[k].push > 0)) { turn = fut[k]; break }
      return { p, ma, todayDed, todayPush, nextDed, nextPush, fut,
        avgDed5: avg(fut.slice(0, 5).map(x => x.c)), avgDed20: avg(fut.map(x => x.c)),
        push5: avg(fut.slice(0, 5).map(x => x.push)), push20: avg(fut.map(x => x.push)),
        proj5: proj(5), proj20: proj(20), upDays: fut.filter(x => x.push > 0).length, turn,
        dist: pc - ma };
    }).filter(Boolean);
    const grp = ps => { const r = rows.filter(x => ps.includes(x.p));
      return { n: r.length, up: r.filter(x => x.nextPush > 0).length,
        push: r.length ? r.reduce((a, x) => a + x.nextPush, 0) / r.length : 0 }; };
    return { date: L.t, close: L.c, pc, live, rows,
      short: grp([5, 10, 20]), mid: grp([43, 55, 60, 87, 89]), long: grp([200, 284]) };
  }
  function deductImpactSection(ind) {
    const v = deductImpactInfo(ind);
    if (!v) return '';
    try { // 每日記錄供08:35驗證扣抵方向與實際均線斜率
      const log = ld('txo.deductlog', []).filter(x => x.d !== v.date);
      log.push({ d: v.date, pc: v.pc, rows: v.rows.map(r => ({ p: r.p, ma: +r.ma.toFixed(1), nextDed: r.nextDed.c, nextPush: +r.nextPush.toFixed(2), push20: +r.push20.toFixed(2), proj20: +r.proj20.toFixed(1) })) });
      sv('txo.deductlog', log.slice(-180));
    } catch (e) {}
    const dir = x => x > 0.05 ? '<b class="r">往上推</b>' : x < -0.05 ? '<b class="g">往下拉</b>' : '<b>幾乎不動</b>';
    const grpTxt = (name, g) => `${name} ${g.up}/${g.n} 條扣抵順風（平均每天 ${s(g.push, 1)} 點）`;
    const verdict = v.short.push > 0 && v.mid.push > 0 ? '短中線扣抵都順風：價格只要不跌破各扣抵門檻，均線自己會往上爬，拉回守門檻上方就好'
      : v.short.push < 0 && v.mid.push < 0 ? '短中線扣抵都逆風：未來扣掉的都是高價舊收盤，均線會被往下拉，價格要漲更多才拉得動均線，反彈先保守'
      : '扣抵方向不一致：短線與中線一順一逆，均線斜率會互相打架，等價格站穩門檻再判方向';
    const trs = v.rows.map(r => `<tr>
<td><b>${r.p}MA</b><br><small>${r.p <= 10 ? '短線1-2週' : r.p <= 20 ? '約1個月' : r.p <= 60 ? '約2-3個月' : r.p <= 89 ? '約4個月' : r.p <= 200 ? '約10個月' : '約14個月'}</small></td>
<td class="num">${n(r.ma)}<br><small>現價${r.dist >= 0 ? '在上' : '在下'} ${s(r.dist)}點</small></td>
<td class="num"><b>${n(r.nextDed.c)}</b><br><small>${r.nextDed.t} 收盤</small></td>
<td>${dir(r.nextPush)}<br><small>明日收在現價，均線 ${s(r.nextPush, 1)} 點/日；收盤要 ${v.pc >= r.nextDed.c ? '守住' : '站上'} ${n(r.nextDed.c)} 才往上</small></td>
<td class="num">${s(r.push5, 1)} 點/日<br><small>5日扣抵均 ${n(r.avgDed5)}</small></td>
<td class="num">${n(r.proj20)}<br><small>20日 ${s(r.proj20 - r.ma)} 點・順風 ${r.upDays}/20天${r.turn ? `・第${r.turn.k}天換邊` : ''}</small></td></tr>`).join('');
    const ex20 = v.rows.find(r => r.p === 20);
    // 對後續行情的影響：最近支撐/壓力被扣抵推升或下拉、金叉死叉還差幾天（價格不動假設）
    const sup = [...v.rows].filter(r => r.ma < v.pc).sort((a, b) => b.ma - a.ma)[0];
    const res = [...v.rows].filter(r => r.ma > v.pc).sort((a, b) => a.ma - b.ma)[0];
    const supTxt = sup ? `<li><b>支撐：</b>現價下方最近的是 <b>${sup.p}MA ${n(sup.ma)}</b>（下方 ${n(v.pc - sup.ma)} 點），未來5日扣抵平均每天${sup.push5 >= 0 ? `把這道支撐<b class="r">往上抬 ${Math.abs(sup.push5).toFixed(1)} 點</b>——地板自己升高，拉回不用跌那麼深就碰到支撐、比較好守，反彈有墊；但若連抬高的地板都跌破，代表賣壓真的強，轉弱更明確` : `把這道支撐<b class="g">往下沉 ${Math.abs(sup.push5).toFixed(1)} 點</b>——地板自己往下退，拉回時支撐跟著退、守起來更吃力，跌破後容易續弱，低接要等更深或等價格先站穩`}。</li>` : '<li><b>支撐：</b>現價在所有均線下方，下方沒有均線支撐，拉回先看關鍵價位，不要假設均線會接。</li>';
    const resTxt = res ? `<li><b>壓力：</b>現價上方最近的是 <b>${res.p}MA ${n(res.ma)}</b>（上方 ${n(res.ma - v.pc)} 點），未來5日扣抵平均每天${res.push5 < 0 ? `把這道壓力<b class="g">往下壓 ${Math.abs(res.push5).toFixed(1)} 點</b>——天花板自己降下來，價格不用漲太多就會碰到，突破門檻變低；但反壓也更近，收盤站上才算真突破，站不上容易被壓回` : `把這道壓力<b class="r">往上退 ${Math.abs(res.push5).toFixed(1)} 點</b>——天花板自己升高，價格要追更遠才碰到、追高成本變高；好處是真站上之後上方空間比較開`}。</li>` : '<li><b>壓力：</b>現價在所有均線上方，上方沒有均線壓力，續攻看關鍵價位與量能，不要因為沒均線壓就追高。</li>';
    const crossPairs = [[5, 20], [10, 20], [20, 60], [43, 87], [55, 89], [87, 284]];
    const crosses = crossPairs.map(([a, b]) => {
      const ra = v.rows.find(r => r.p === a), rb = v.rows.find(r => r.p === b);
      if (!ra || !rb) return null;
      const gap0 = ra.ma - rb.ma;
      for (let k = 1; k <= Math.min(20, a); k++) { // 超過短均線天數的扣抵值是未來收盤、還不知道，不投影
        const ga = ra.ma + ra.fut.slice(0, k).reduce((x, y) => x + y.push, 0);
        const gb = rb.ma + rb.fut.slice(0, k).reduce((x, y) => x + y.push, 0);
        if ((gap0 < 0) !== (ga - gb < 0)) return { a, b, k, golden: gap0 < 0, gap0 };
      }
      return null;
    }).filter(Boolean).sort((x, y) => x.k - y.k);
    const crossTxt = crosses.length
      ? crosses.slice(0, 3).map(c => `<b>${c.a}MA／${c.b}MA</b> 現在差 ${n(Math.abs(c.gap0))} 點，價格若停在現價不動，扣抵約 <b>${c.k} 個交易日</b>後就會${c.golden ? '<b class="r">金叉</b>（短線均線由下往上穿長線，短線轉強訊號）' : '<b class="g">死叉</b>（短線均線由上往下穿長線，短線轉弱訊號）'}`).join('；') + '。這是扣抵自己推的、價格還沒真的動，所以金叉／死叉出現時要再看價格有沒有跟著站上／跌破，不要只看交叉就追。'
      : '主要均線組合（5/20、20/60、43/87、55/89、87/284）未來20日內、價格不動假設下都不會金叉或死叉，交叉要靠價格自己大漲大跌才會發生，扣抵暫時推不動格局。';
    const assistTxt = v.short.push > 0 && v.mid.push > 0
      ? '<b class="r">助漲</b>：短中線均線都被扣抵往上推，拉回支撐自己抬高、金叉比較容易出現，反彈比較有底；操作上等拉回守門檻，不用追高。'
      : v.short.push < 0 && v.mid.push < 0
      ? '<b class="g">助跌</b>：短中線均線都被扣抵往下拉，支撐自己下沉、死叉比較容易出現，反彈容易被往下的均線壓住；操作上反彈先保守，價格要漲得比扣抵門檻更高才扭得轉。'
      : v.short.push > 0
      ? '<b>短線助漲、中線助跌</b>：短線支撐自己抬高、反彈有墊，但中線均線（天花板）自己往下壓，漲到中線均線附近容易卡住；收盤站上中線均線才算升級，站不上先當反彈看。'
      : '<b>短線助跌、中線助漲</b>：短線支撐自己下沉、拉回容易續弱，但中線均線自己往上抬，大方向的地板在升高；短線先保守，等價格止跌站回短線門檻再看反彈。';
    return `<section class="sec" id="deduct-impact"><h2>扣抵值影響計算：對後續行情有什麼影響（即時動態）</h2>
<p><b>白話：</b>均線每天會「扣掉」一個舊收盤、加入新收盤。明日收盤比扣抵值高，均線往上；比扣抵值低，均線往下。差多少÷天數，就是每天推升/下拉幾點。
目前以 <b class="num">${n(v.pc)}</b> 試算（${v.live ? '群益即時價當暫定收盤，價格一變這張卡即時重算' : `日K收盤 ${v.date}，後端即時價未連上`}）。</p>
<div class="calc"><p><b>這個功能是做什麼用的？</b>提前算出「還沒發生的均線變化」：明天到未來20天，每條均線的支撐／壓力會被扣抵推到哪、價格要守住哪個門檻均線才續往上、金叉／死叉是不是快被扣抵推出來。用法是先有心理準備——拉回要守哪、反彈會卡在哪、交叉訊號有幾分是數學推的——再配合價格、量能、籌碼判方向；它不是預測明天漲跌的買賣訊號。</p>
<p><b>對後續行情有什麼影響？（白話，先看這段）</b></p><ul class="cmp-why">
${supTxt}
${resTxt}
<li><b>金叉／死叉：</b>${crossTxt}</li>
<li><b>助漲還是助跌：</b>${assistTxt}</li>
</ul><p>一句話：扣抵不會直接決定明天漲跌，它決定的是<b>支撐和壓力自己會往哪移、金叉死叉容不容易出現</b>。價格不動均線也會動，所以看到金叉或均線轉上，先分清是價格真的變強，還是扣抵把均線推上去的；反過來死叉也可能只是扣到以前的高價日子。</p></div>
<div class="calc"><p><b>扣抵值是什麼？</b>把均線想成一排固定人數的隊伍：20MA 就是最近20天收盤排隊平均。明天新收盤進隊，最舊那一天就被踢出去，被踢掉的那個舊收盤價，就叫<b>扣抵值</b>。87MA 明天踢掉的是87天前的收盤，284MA 踢掉284天前的，道理都一樣，只是隊伍長短不同。</p>
<p><b>怎麼看？只比兩個數字：新收盤 vs 扣抵值。</b>新收盤比扣抵值高＝換進來的比踢掉的高，均線往上；新收盤比扣抵值低＝換進來的比踢掉的低，均線往下；兩個差不多，均線走平。扣抵值很低（要踢掉的是以前跌很低的日子）叫<b>低扣抵</b>，價格不用漲、均線自己就會被往上推，俗稱扣抵助漲；扣抵值很高（要踢掉的是以前漲很高的日子）叫<b>高扣抵</b>，價格要漲得比那個高價還高，均線才拉得上去，俗稱扣抵助跌。</p>
${ex20 ? `<p><b>拿現在的20MA舉例：</b>20MA目前約 <b class="num">${n(ex20.ma)}</b>，明天要踢掉 ${ex20.nextDed.t} 的收盤 <b class="num">${n(ex20.nextDed.c)}</b>，這就是明天的門檻。明天收盤只要守在 <b class="num">${n(ex20.nextDed.c)}</b> 上方，20MA就往上；若明天就收在現價 <b class="num">${n(v.pc)}</b>，20MA一天會${ex20.nextPush >= 0 ? '往上爬' : '往下掉'}約 <b class="num">${Math.abs(ex20.nextPush).toFixed(1)}</b> 點（算法：（現價－扣抵值）÷20）。下面每一條均線都照這個算法，只是天數不同：天數越短（5MA、10MA）每天被推的點數越大、反應越快；天數越長（200MA、284MA）每天只動一點點、看的是大方向。</p>` : ''}
<p><b>每天怎麼更新？</b>門檻（扣抵值）是舊收盤、早就定好了，不會變；會變的是現價——盤中即時價一變，下面表格的推升／下拉點數和總結就即時重算。每天收盤後隊伍往前移一格，換下一個舊收盤被踢，門檻跟著換新的一格，所以這張卡每天都要重新看，不能拿昨天的門檻用到底。</p></div>
<p><b>總結：${verdict}。</b>${grpTxt('短線(5/10/20)', v.short)}；${grpTxt('中線(43/55/60/87/89)', v.mid)}；${grpTxt('長線(200/284)', v.long)}。</p>
<div style="overflow-x:auto"><table class="tbl"><thead><tr><th>均線（週期）</th><th>目前均線（即時試算）</th><th>明日扣抵值（門檻）</th><th>扣抵影響</th><th>未來5日平均影響</th><th>價格不動20日後均線</th></tr></thead><tbody>${trs}</tbody></table></div>
<p class="muted">怎麼用：看「門檻」那欄——明天收盤守在門檻上方，該均線就續往上（順風）；跌破門檻，均線轉下（逆風），短線5/10/20先看、43/87看波段、200/284看大方向。
「價格不動20日後」是假設現價每天收一樣，純均線數學、不是價格預測；價格一動，門檻不變但推升/下拉點數即時跟著變。換邊＝扣抵由低價換成高價（或反過來）的那天，均線斜率容易在那時轉折。
每日記錄存 txo.deductlog，08:35排程對照實際均線斜率驗證；⑦準確度列待驗證。不改法人燈號。</p></section>`;
  }
  function chengSection(ind) {
    const v = chengInfo(ind);
    if (!v) return `<section class="sec" id="cheng-ind"><h2>鄭詩翰均線系統：87MA／284MA・43月線・寶塔線</h2><p class="muted">台指期日 K 不足 284 根，還算不出 284MA。</p></section>`;
    const pct = (x, d = 1) => `<b class="${x >= 0 ? 'r' : 'g'}">${x >= 0 ? '+' : ''}${x.toFixed(d)}%</b>`;
    const regime = v.ma87Vs284 > 0
      ? `87MA 還在 284MA 上方（${pct(v.ma87Vs284)}），中期架構<b>尚未死叉</b>`
      : `87MA 已在 284MA 下方（${pct(v.ma87Vs284)}），中期架構<b>死叉後</b>`;
    const pos87 = v.closeVs87 >= 0
      ? `價格站上 87MA（${pct(v.closeVs87)}），做頭疑慮化解中`
      : `價格在 87MA 下方 ${pct(v.closeVs87)}，<b>站回 87MA 才化解做頭疑慮</b>`;
    const pos284 = Math.abs(v.closeVs284) <= 1
      ? `價格正貼著 284MA（${pct(v.closeVs284)}），在測長線成本`
      : `價格距 284MA ${pct(v.closeVs284)}`;
    const slopeTxt = v.slope20 == null ? '' : v.slope20 > 0
      ? `284MA 斜率仍走升（近20日 ${pct(v.slope20, 2)}），長線成本還在往上`
      : `284MA 斜率走跌（近20日 ${pct(v.slope20, 2)}），長線成本往下`;
    const bucket = v.dist43 == null ? null
      : v.dist43 < -10 ? ['低於43月線10%以上', '歷史60日均+4.87%但勝率只有51%（靠大反彈拉平均），不是穩賺區']
      : v.dist43 < 0 ? ['43月線下方10%內（國安基金參考區）', '歷史20日勝率71%、均+2.18%，是分桶裡最好的一區']
      : v.dist43 < 10 ? ['43月線上方10%內', '歷史20日勝率63%、均+0.98%']
      : v.dist43 < 25 ? ['高出43月線10–25%', '歷史20日均只有+0.03%，分桶裡最弱，追價報酬差']
      : v.dist43 < 50 ? ['高出43月線25–50%', '歷史20日勝率56%、均+0.64%，長線乖離偏大、風險報酬普通']
      : ['高出43月線50%以上', '歷史數字被2025–26單一行情段灌水（218/232天在2026），不要當常態'];
    const vix = v.vix;
    const vixTxt = !vix ? '台指VIX資料不足（需至少21天），背離判讀暫缺，不編造。'
      : `台指VIX <b class="num">${vix.vix.toFixed(2)}</b>（${vix.date}，樣本 <b class="num">${vix.n}</b> 天）；`
        + (vix.bottomDiv ? '<b class="r">底部背離出現中</b>：指數創20日新低、VIX未創20日新高，聰明錢進場的觀察訊號（待驗證）'
          : vix.idxNewLow ? '指數創20日新低且VIX同步創20日新高，<b>沒有</b>底部背離，恐慌還在擴大'
          : vix.topNote ? '指數創20日新高、VIX未創20日新高（上漲時VIX不升是常態，本身不是賣訊）'
          : '目前沒有背離（指數未創20日新高／新低）')
        + `；VIX寶塔線<b style="color:${COL.pagoda}">${vix.pagoda === 'green' ? '綠（恐慌退潮）' : vix.pagoda === 'red' ? '紅（恐慌升溫）' : '未翻'}</b>`
        + (vix.lastFlip ? `，最近 ${vix.lastFlip.t} ${vix.lastFlip.type}` : '')
        + '。VIX歷史只有近幾個月（期交所只保留近4個月），背離分級<b>待驗證</b>，每日累積中。';
    return `<section class="sec" id="cheng-ind"><h2>鄭詩翰均線系統：87MA／284MA・43月線・寶塔線・恐慌背離</h2>
<p>台指期日 K（${v.date} 收 <b class="num">${n(v.close)}</b>）：${regime}；${pos87}；${pos284}；${slopeTxt}。
白話：87MA 是約4個月成本、284MA 是約14個月成本。回測（加權1997–2026）顯示這套<b>看格局與風險有用、猜轉折沒用</b>：
87在284上方時20日跌超過5%的機率 <b class="num">13%</b>、下方時 <b class="num">20%</b>，但平均報酬反而是下方較高（跌深反彈），所以不要把「87&gt;284」當買進保證。
站回87MA 後20日勝率 <b class="num">67%</b>、均 <b class="r">+2.40%</b>（150次）是這套裡最實在的事件；284斜率走升時碰到284，20日均 <b class="g">-0.12%</b>，<b>碰到不保證反彈</b>。不改法人選擇權燈號。</p>
<div class="kpis">
${kpi('k-cheng', '87MA（約4個月成本）', n(v.ma87), `現價 ${s(v.close - v.ma87)} 點（${v.closeVs87.toFixed(1)}%）${v.deduct87 ? `・明日扣抵 ${v.deduct87.t} 收 ${n(v.deduct87.c)}` : ''}`, cls(v.close - v.ma87))}
${kpi('k-cheng', '284MA（約14個月成本）', n(v.ma284), `現價 ${s(v.close - v.ma284)} 點（${v.closeVs284.toFixed(1)}%）・斜率20日 ${v.slope20 == null ? '–' : v.slope20.toFixed(2) + '%'}${v.deduct284 ? `・扣抵 ${v.deduct284.t} 收 ${n(v.deduct284.c)}` : ''}`, cls(v.close - v.ma284))}
${kpi('k-cheng', '87MA − 284MA', s(v.ma87 - v.ma284), v.ma87Vs284 > 0 ? '87在284上方，中期架構未死叉' : '87在284下方，死叉後', cls(v.ma87 - v.ma284))}
${v.ma43m.completed ? kpi('k-cheng', '43月線（國安基金參考）', n(v.ma43m.completed), `現價距它 ${v.dist43.toFixed(1)}%・${bucket[0]}；含本月估算 ${n(v.ma43m.incl)}`, cls(v.dist43)) : ''}
${kpi('k-cheng', '寶塔線10日', v.pagoda === 'red' ? '紅（偏多狀態）' : v.pagoda === 'green' ? '綠（偏空狀態）' : '未翻', v.lastFlip ? `最近 ${v.lastFlip.t} ${v.lastFlip.type}；翻紅=破前10日高、翻綠=破前10日低` : '尚無翻轉紀錄', v.pagoda === 'red' ? 'r' : 'g')}
${vix ? kpi('k-cheng', '台指VIX恐慌指數', vix.vix.toFixed(2), `20日高 ${vix.vix20High.toFixed(2)}／低 ${vix.vix20Low.toFixed(2)}・${vix.bottomDiv ? '底部背離出現中' : '無底部背離'}（待驗證）`, vix.bottomDiv ? 'r' : '') : ''}
</div>
<p><b style="color:${COL.ma43m}">43月線怎麼看：</b>${v.ma43m.completed ? `43月線 <b class="num">${n(v.ma43m.completed)}</b>（只用已完成月份；含本月估算 <b class="num">${n(v.ma43m.incl)}</b>），現價高出 ${pct(v.dist43)}，落在「${bucket[0]}」：${bucket[1]}。` : '月K不足43個月，算不出43月線。'}
鄭詩翰說國安基金歷次在43月線附近進場、2027展望約26,000–27,000；實測歷次進場月份距43月線從 <b class="g">-22%</b> 到 <b class="r">+14%</b> 都有，「附近」很寬，當長線風險溫度計可以、當進場線不行。現在距43月線還很遠，國安基金區不在眼前。</p>
<p><b style="color:${COL.pagoda}">寶塔線與恐慌背離：</b>價格寶塔目前<b class="${v.pagoda === 'red' ? 'r' : 'g'}">${v.pagoda === 'red' ? '紅' : '綠'}</b>${v.lastFlip ? `（${v.lastFlip.t} ${v.lastFlip.type}）` : ''}；回測紅狀態20日均 <b class="r">+0.98%</b>、綠狀態 <b class="r">+0.10%</b>，狀態有區分，但「翻的那一天」本身跟任意一天差不多，不要追翻紅第一天。${vixTxt}</p>
<ul class="cmp-why">
<li><b>分級（⑦準確度頁同步）：</b>87/284格局、站回87、寶塔狀態、43月線距離＝△普通（看格局/風險）；87/284交叉（29年只有11/10次）與VIX背離（74天）＝？待驗證；284碰線反轉、斜率轉向＝✗不行（回測與直覺相反）。</li>
<li><b>參數提醒：</b>87/284是奇特參數，鄰近的80/260、90/300結果幾乎一樣，代表有效的是「短成本在長成本上方」這個格局，不是87/284這兩個數字本身，不要過度擬合。</li>
<li>CB均價105/100 ABC計畫、2027上半年逃命波、勞動節後空手是鄭詩翰的展望主張，本站無CB均價歷史可回測，列待驗證、不做成訊號。</li>
</ul></section>`;
  }

  function patternSection(ind) {
    const bars = ind.bars, L = bars[bars.length - 1], i = bars.length - 1;
    if (!L || bars.length < 200) return `<section class="sec" id="pattern-ind"><h2>型態指標：50/200 日線・一目均衡・KD</h2><p class="muted">台指期日 K 不足 200 根，還算不出 200 日線。</p></section>`;
    const m50 = ind.ma50[i], m200 = ind.ma200[i], diff = m50 - m200, kd = ind.kd[i];
    const top = Math.max(ind.cloudA[i], ind.cloudB[i]), bot = Math.min(ind.cloudA[i], ind.cloudB[i]);
    const cloudPos = L.c > top ? '雲帶上方' : L.c < bot ? '雲帶下方' : '雲帶裡面';
    const maState = diff > 0 ? '50 日線還在 200 日線上方（尚未死叉）' : '50 日線已在 200 日線下方（死叉後）';
    const near = Math.abs(diff) / L.c < 0.005 ? `，兩線只差 ${n(Math.abs(diff))} 點，接近交叉` : '';
    const kdState = kd.k >= kd.d ? 'K 在 D 上方（短線動能偏強）' : 'K 在 D 下方（短線動能偏弱）';
    const eff = effLevels(ind), { left, head, neck, target, auto } = eff, fib = fibInfo(bars);
    const levelTxt = neck
      ? `頸線${eff.src.neck === '自動判斷' ? '候選' : ''} <b class="c-neck">${n(neck)}</b>（${eff.src.neck}）：現價距它 <b class="num">${s(L.c - neck)}</b> 點（在頸線<b>${L.c >= neck ? '上方' : '下方'}</b>）`
        + (left ? `；${auto?.pattern?.kind.includes('雙底') ? '第一底' : auto?.pattern?.kind.includes('雙頂') ? '第一高' : '左肩'} ${n(left)}（${eff.src.left}），距 ${s(L.c - left)} 點` : '')
        + (head ? `；${auto?.pattern?.kind.includes('雙') ? '兩底／兩高平均' : '頭部'} ${n(head)}（${eff.src.head}），距 ${s(L.c - head)} 點` : '')
        + (target ? `；測量目標 <b class="c-tgt">${n(target)}</b>（只是把型態高度量出來，不是保證會到）` : '')
        + '。'
      : '自動判斷找不到頸線候選（下方沒有波段低點），可自己在下方手動填。';
    const P = auto?.pattern;
    const patternTxt = P
      ? `自動偵測到<b style="color:#d9a7ff">${P.kind}</b>（<b class="num">${P.status || '觀察中'}</b>）：${P.basis}。`
        + (P.invalid ? `頸線 <b class="c-neck">${n(P.neck)}</b>（現價距頸線 <b class="num">${s(L.c - P.neck)}</b> 點，<b class="num">${(100 * (L.c / P.neck - 1)).toFixed(1)}%</b>）；測量目標 <b class="c-tgt">${n(P.target)}</b>（${P.kind.includes('雙底') ? '突破頸線' : P.kind.includes('雙頂') ? '跌破頸線' : '型態確認'}後才有意義，只是把型態高度量出來）；失效條件：${P.kind.includes('雙底') ? '跌破' : '突破'} <b class="c-inv">${n(P.invalid)}</b>。` : `測量目標 ${n(P.target)}。`)
        + '欄位留空就是用自動值。型態只是參考，不是買賣建議。'
      : '自動偵測：<b>目前無明確頭肩或雙頂／雙底型態</b>，不硬湊；頸線候選改用下方最近的波段低點。';
    const autoList = auto ? auto.levels.filter(x => Math.abs(x.distPct) <= 15).slice(0, 12) : [];
    const autoHtml = auto ? `<div class="calc lvbox" id="auto-key-levels"><h2 style="color:#fff;font-size:17px;margin:0 0 8px">自動關鍵價位 <span class="muted" style="font-size:13px;font-weight:400">波段點群聚＋整數關卡＋均線／雲帶／布林／通道彙整；參考價位，不是買賣建議。</span></h2><p>${patternTxt}</p>
<div class="kpis">${autoList.map(x => kpi('k-pattern', `${x.type}・${x.label}`, n(x.p), `距現價 ${s(x.dist)} 點（${s(x.distPct, 1)}%）・${x.basis}`, x.type === '壓力' ? 'r' : 'g')).join('')}</div>
<p class="muted">日 K 是台指期近月合約拼接，換月跳空可能讓舊波段價位失真；價位被突破／跌破後，支撐壓力角色會互換。</p></div>` : '';
    return `<section class="sec" id="pattern-ind"><h2>型態指標：50/200 日線・一目均衡・KD</h2>
<p>台指期日 K（${L.t} 收 <b class="num">${n(L.c)}</b>）：${maState}${near}；價格在<b class="c-info">${cloudPos}</b>；${kdState}。這是狀態顯示，不是買賣訊號，也不改法人選擇權燈號。</p>
<div class="kpis">
${kpi('k-pattern', '50 日均線', n(m50), `現價 ${s(L.c - m50)} 點`, cls(L.c - m50))}
${kpi('k-pattern', '200 日均線', n(m200), `現價 ${s(L.c - m200)} 點`, cls(L.c - m200))}
${kpi('k-pattern', '50 − 200 日線', s(diff), ind.cross ? `最近交叉：${ind.cross.t} ${ind.cross.type}` : '尚無交叉紀錄', cls(diff))}
${kpi('k-pattern', 'KD（9,3,3）', `K ${kd.k.toFixed(1)}`, `D ${kd.d.toFixed(1)}・${kd.k >= 80 ? '高檔區，鈍化時要小心' : kd.k <= 20 ? '低檔區' : kd.k >= kd.d ? 'K 在 D 上方' : 'K 在 D 下方'}`, cls(kd.k - kd.d))}
${kpi('k-pattern', '一目均衡雲帶', `${n(bot)}–${n(top)}`, `價格在${cloudPos}；轉換線 ${n(ind.ten[i])}／基準線 ${n(ind.kij[i])}`, L.c > top ? 'r' : L.c < bot ? 'g' : '')}
</div>
${autoHtml}
${wCheckSection(ind)}
<div class="calc"><p><b>關鍵價位狀態：</b>${levelTxt}</p>
<p><b style="color:#ff9dff">費氏時間窗（只當提醒）：</b>起算日 <b class="num">${fib.start}</b>${fib.auto ? '（自動帶入近 60 日最低點那天，可改）' : ''}，到最新一根已過 <b class="num">${fib.elapsed}</b> 個交易日；+21 個交易日約 <b class="c-info">${fib.d21.t}</b>${fib.d21.est ? '（估算，只跳週末、未扣台股假日）' : ''}，+34 個交易日約 <b class="c-info">${fib.d34.t}</b>${fib.d34.est ? '（估算，只跳週末、未扣台股假日）' : ''}。時間到不代表一定轉折。</p></div>
<form class="form" id="patForm"><div class="g3">
<label>左肩（手動覆寫，空白＝自動${left ? ' ' + n(left) : ''}）<input id="patLeft" type="text" inputmode="decimal" value="${esc(pat.left)}" placeholder="${left ? '自動 ' + Math.round(left) : '無自動值'}"></label>
<label>頭部（手動覆寫，空白＝自動${head ? ' ' + n(head) : ''}）<input id="patHead" type="text" inputmode="decimal" value="${esc(pat.head)}" placeholder="${head ? '自動 ' + Math.round(head) : '無自動值'}"></label>
<label>頸線（手動覆寫，空白＝自動${neck ? ' ' + n(neck) : ''}）<input id="patNeck" type="text" inputmode="decimal" value="${esc(pat.neck)}" placeholder="${neck ? '自動 ' + Math.round(neck) : '無自動值'}"></label>
</div><div class="g3">
<label>費氏起算日<input id="patFib" type="date" max="${L.t}" value="${esc(pat.fibStart || fib.start)}"></label>
</div>
<div class="seg"><button type="submit" class="pri">儲存手動覆寫</button><button type="button" id="patClear">回復自動判斷</button><span class="muted">不用自己判斷：欄位留空就用自動值，填了以手動為準；按「回復自動判斷」清掉手動值。關鍵價位畫在日 K 圖上，開關在上方。</span></div></form>
<ul class="cmp-why">
<li><b>50/200 日線：</b>50 日線由上往下穿過 200 日線叫死亡交叉，反過來叫黃金交叉；這是落後指標，交叉出現時趨勢通常已經走一段。</li>
<li><b>一目均衡雲帶：</b>價格在雲帶上方偏強、下方偏弱、裡面是盤整區；雲帶本身常被當成支撐／壓力區（轉換線 9、基準線 26、先行帶 52）。</li>
<li><b>KD：</b>K 在 D 上方短線動能偏強，反之偏弱；80 以上高檔、20 以下低檔，強趨勢裡會鈍化，不要單靠 KD 摸頭摸底。</li>
<li><b>頸線與測量目標：</b>反彈過不了前高、再跌破頸線，型態才算偏空確認；突破並站穩頭部，型態失效。測量目標只是把型態高度往下量，不是保證。</li>
</ul></section>`;
  }

  function frankSection(ind) {
    const bars = ind.bars, L = bars[bars.length - 1];
    if (!L || bars.length < 60) return '';
    const luc = lucasInfo(bars), fib = fibInfo(bars), ret = retraceInfo(bars),
          gap = gapInfo(bars), hs = hsWatch(bars);
    const gapCard = (g, name) => g
      ? kpi('k-pattern', name, `${n(g.lo)}–${n(g.hi)}`,
            `${g.t} ${g.type === 'up' ? '向上' : '向下'}缺口 ${n(g.size)} 點・${g.status}・距現價 ${s((g.lo + g.hi) / 2 - L.c)} 點`,
            g.type === 'up' ? 'g' : 'r')
      : kpi('k-pattern', name, '無', '近 250 根內沒有未回補缺口在這一側', '');
    return `<section class="sec" id="frank-ind"><h2>回檔・缺口・時間窗・右肩觀察</h2>
<p>台指期日 K（${L.t} 收 <b class="num">${n(L.c)}</b>）。這一區把「大波段反彈到哪裡算強、缺口在哪、時間窗何時到、右肩在哪」自動算好，開關在上方，顏色在改色面板。參考用，不改法人選擇權燈號，也不是買賣建議。</p>
${ret ? `<p><b style="color:${COL.retrace}">波段回檔：</b>近 90 根大波段 ${ret.rebound ? `高 <b class="c-res">${n(ret.hi.p)}</b>（${ret.hi.t}）→ 低 <b class="c-sup">${n(ret.lo.p)}</b>（${ret.lo.t}），幅度 <b class="num">${n(ret.range)}</b> 點；目前反彈回檔約 <b class="num">${(ret.nowR * 100).toFixed(1)}%</b>（0%＝低點、100%＝回到高點）` : `低 <b class="c-sup">${n(ret.lo.p)}</b>（${ret.lo.t}）→ 高 <b class="c-res">${n(ret.hi.p)}</b>（${ret.hi.t}），幅度 <b class="num">${n(ret.range)}</b> 點；目前自高點拉回約 <b class="num">${(ret.nowR * 100).toFixed(1)}%</b>`}。回檔線畫在日 K 圖上（開關「回檔線」）。</p>
<div class="kpis">${ret.levels.map(x => kpi('k-pattern', `回檔 ${x.r}`, n(x.p), `距現價 ${s(x.dist)} 點（${s(x.distPct, 1)}%）${Math.abs(x.distPct) < 1 ? '・現價就在附近' : ''}`, x.dist >= 0 ? 'r' : 'g')).join('')}</div>` : ''}
<p><b style="color:${COL.gapUp}">跳空缺口：</b>下方最近未回補缺口 ${gap.below ? `<b class="c-sup">${n(gap.below.lo)}–${n(gap.below.hi)}</b>（${gap.below.t}，${gap.below.status}）` : '無'}；
上方最近未回補缺口 ${gap.above ? `<b class="c-res">${n(gap.above.lo)}–${n(gap.above.hi)}</b>（${gap.above.t}，${gap.above.status}）` : '無'}。
缺口常被當支撐／壓力與回補目標，但不保證一定回補；日 K 是近月合約拼接，換月跳空也會形成缺口。圖上以色帶顯示（開關「缺口」）。</p>
<div class="kpis">${gapCard(gap.below, '下方最近缺口（支撐區）')}${gapCard(gap.above, '上方最近缺口（壓力區）')}
${gap.recent.slice(0, 4).map(g => kpi('k-pattern', `${g.t} ${g.type === 'up' ? '向上' : '向下'}缺口`, `${n(g.lo)}–${n(g.hi)}`, `${n(g.size)} 點・${g.status}${g.fillT ? '（' + g.fillT + ' 回補）' : ''}`, g.type === 'up' ? 'g' : 'r')).join('')}</div>
<p><b style="color:${COL.lucas}">魯卡斯時間窗（未驗證、回測中）：</b>起算日 <b class="num">${luc.start}</b>${luc.auto ? '（自動帶入最近波段低點，可改）' : ''}，已過 <b class="num">${luc.elapsed}</b> 個交易日；
${luc.wins.map(w => `+${w.n} 約 <b class="c-info">${w.t}</b>${w.est ? '（估算）' : ''}`).join('、')}。
與費氏窗（起算 ${fib.start}，+21 約 <b class="c-info">${fib.d21.t}</b>、+34 約 <b class="c-info">${fib.d34.t}</b>）並列顯示，圖上不同顏色垂直線。
⚠ 費氏窗先前回測無明顯預測力，魯卡斯窗同樣未驗證，只當提醒、回測中，時間到不代表轉折。</p>
${hs ? `<p><b style="color:${COL.rightShoulder}">頭肩頂右肩觀察（${hs.strict ? '嚴格型態' : '寬鬆候選'}）：</b>
左肩候選 <b class="num">${n(hs.left.p)}</b>（${hs.left.t}）、頭部候選 <b class="c-res">${n(hs.head.p)}</b>（${hs.head.t}）、
頸線候選 <b class="c-neck">${n(hs.neck)}</b>（左低 ${n(hs.neckL.p)} 與右低 ${n(hs.neckR.p)} 平均）、
右肩 <b class="num">${n(hs.right.p)}</b>（${hs.right.t}），右肩觀察區 <b class="c-info">${n(hs.zoneLo)}–${n(hs.zoneHi)}</b>（右肩 ±2%，圖上黃色帶）；
測量目標 <b class="c-tgt">${n(hs.target)}</b>（頸線 − 型態高度，只是量出來，不是保證）。
狀態：<b>${hs.status}</b>；現價距頸線 <b class="num">${s(L.c - hs.neck)}</b> 點。未跌破頸線不硬判頭肩頂成立。</p>`
: '<p><b>頭肩頂右肩觀察：</b>近 160 根找不到合格的左肩／頭部／右肩候選，不硬湊。</p>'}
<form class="form" id="lucasForm"><div class="g3">
<label>魯卡斯起算日（留空＝自動波段低點）<input id="lucasStart" type="date" max="${L.t}" value="${esc(pat.lucasStart)}"></label>
</div><div class="seg"><button type="submit" class="pri">套用起算日</button><button type="button" id="lucasAuto">回復自動</button>
<span class="muted">費氏起算日在上方型態指標區改；兩個時間窗開關都在上方。</span></div></form>
</section>`;
  }

  function candleSection(ind) {
    const bars = ind.bars, L = bars[bars.length - 1];
    if (!L || bars.length < 30) return '';
    const list = candlePatterns(bars).slice(-10).reverse();
    const latest = list[0];
    const flatL = L.closeOnly || (L.o === L.h && L.h === L.l && L.l === L.c);
    const latestTxt = flatL
      ? `最新一根（${L.t}）OHLC不全（開高低以收盤暫代），<b>停判K棒型態</b>，不當多空訊號；等官方OHLC更新後自動恢復判讀。`
      : latest && latest.t === L.t
      ? `最新一根（${L.t}）偵測到<b style="color:#ffb03d">${latest.name}</b>（<b class="${latest.bias === '偏多' ? 'r' : latest.bias === '偏空' ? 'g' : 'num'}">${latest.bias}</b>，${latest.ctx}）：${latest.note}。`
      : `最新一根（${L.t}）<b>無明顯K棒型態</b>（實體佔全距 ${Math.round(Math.abs(L.c - L.o) / Math.max(1, L.h - L.l) * 100)}%，上下影線都不長），不要硬解讀。`;
    return `<section class="sec" id="candle-pat"><h2>K棒型態自動偵測（日K）</h2>
<p>${latestTxt}型態需隔日確認（隔日收盤往型態方向走才算數），單根型態不是買賣建議。回測提醒（2019 年以來）：偏多型態 144 次、偏空型態 181 次，之後 5/20 日走勢都跟平常差不多，型態本身沒有明顯預測力，當拉鋸痕跡看就好；圖上標記開關在上方「K棒型態」。</p>
<div class="kpis">${list.map(x => kpi('k-candle', `${x.t}・${x.ctx}`, x.name, `${x.bias}・${x.note}`, x.bias === '偏多' ? 'r' : x.bias === '偏空' ? 'g' : '')).join('') || '<p class="muted">近 180 根內無偵測結果。</p>'}</div>
<ul class="cmp-why"><li><b>怎麼判斷：</b>先看位置（近 20 日區間高／低檔）與前 5 日趨勢，再看形狀。同樣長下影線，低檔叫錘子線（止跌觀察）、高檔叫上吊線（警訊）；長上影線低檔是倒錘、高檔是射擊之星。吞噬、晨星／夜星、三白兵／三烏鴉看 2–3 根組合，十字線看多空拉鋸。</li>
<li><b>確認與失效：</b>偏多型態隔日收盤續漲、或突破型態高點才算確認；跌破型態低點就是失效。偏空反之。型態出現在趨勢末端才有意義，盤整區的型態參考價值低。</li></ul></section>`;
  }


  // ---------- 艾略特 ABC 情境投影（主觀數浪，未驗證） ----------
  // 自動數法（只是把一種常見 zigzag 數浪規則寫死，方便對照，不代表唯一正確數法）：
  // A 起點＝最近一個確認波段低點（之後要有至少 2% 反彈），A 高點＝起點之後最高價，
  // B 低點＝A 高點之後最低價。C 目標＝B 低點＋倍數×A 幅度，目標帶用 1.0／自訂倍數／1.618。
  // 時間窗預設 A4／B8／C12 個交易日（可調），只用來畫預估路徑與階段提醒；
  // 實際 A／B 已走天數會一併顯示，天數對不上就代表這套數浪的時間假設已偏離。
  // 失效：收盤跌破 A 起點，或 B 低點已跌破 A 起點。數浪主觀、事後可重數，未回測驗證。
  function elliottInfo(bars, opts) {
    const cfg = { ...elliott, ...(opts || {}) };
    const aDays = Math.max(1, Math.min(60, Math.round(+cfg.aDays) || 4));
    const bDays = Math.max(1, Math.min(60, Math.round(+cfg.bDays) || 8));
    const cDays = Math.max(1, Math.min(90, Math.round(+cfg.cDays) || 12));
    const cRatio = Math.max(0.382, Math.min(2.618, +cfg.cRatio || 1.382));
    const lastI = bars.length - 1, L = bars[lastI];
    if (!L || bars.length < 60) return null;
    const lows = swingPoints(bars).filter(x => x.type === 'L' && x.i >= lastI - 180);
    let origin = null, aHigh = null, bLow = null;
    for (let j = lows.length - 1; j >= 0; j--) {
      const o = lows[j];
      const seg = bars.slice(o.i);
      const hiBar = seg.reduce((a, b) => b.h > a.h ? b : a, seg[0]);
      if (hiBar.h < o.p * 1.02) continue;              // 反彈太小，不當 A 浪
      origin = o;
      aHigh = { i: bars.indexOf(hiBar), t: hiBar.t, p: hiBar.h };
      const after = bars.slice(aHigh.i);
      const loBar = after.reduce((a, b) => b.l < a.l ? b : a, after[0]);
      bLow = { i: bars.indexOf(loBar), t: loBar.t, p: loBar.l };
      break;
    }
    if (!origin || !aHigh || !bLow) return null;
    const aAmp = aHigh.p - origin.p;
    if (aAmp <= 0) return null;
    const bRetrace = (aHigh.p - bLow.p) / aAmp;
    const targets = [1, cRatio, 1.618].map(r => ({ r, p: bLow.p + r * aAmp,
      dist: bLow.p + r * aAmp - L.c, distPct: (bLow.p + r * aAmp) / L.c * 100 - 100 }));
    const mid = targets[1];
    const invalid = L.c < origin.p || bLow.p < origin.p;
    const stage = invalid ? '已失效（跌破 A 起點，需重數）'
      : aHigh.i >= lastI - 1 || bRetrace < 0.05 ? 'A 浪進行中／待 B 浪拉回'
      : bLow.i >= lastI - 1 && L.c <= bLow.p * 1.01 ? 'B 浪末端觀察（尚未確認反轉）'
      : L.c >= mid.p ? 'C 浪已達中目標（觀察是否延伸至上緣）'
      : `C 浪進行中（B 低點後第 ${lastI - bLow.i} 根）`;
    return { origin, aHigh, bLow, aAmp, bRetrace, targets, mid, stage, invalid,
             aDays, bDays, cDays, cRatio, close: L.c, date: L.t, lastI,
             aActual: aHigh.i - origin.i, bActual: bLow.i - aHigh.i, cElapsed: lastI - bLow.i,
             aExp: timeAt(bars, origin.i, aDays), bExp: timeAt(bars, aHigh.i, bDays),
             cEnd: timeAt(bars, bLow.i, cDays), cEndI: bLow.i + cDays };
  }
  function elliottSection(ind) {
    const e = elliottInfo(ind.bars);
    if (!e) return '';
    const a = adamInfo(ind.bars), eff = effLevels(ind), hs = hsWatch(ind.bars), ret = retraceInfo(ind.bars);
    const cmp = [
      a ? ['亞當投影目標', a.extreme.p, COL.adam, `約 ${a.extremeDate}`] : null,
      hs ? ['右肩觀察區', (hs.zoneLo + hs.zoneHi) / 2, COL.rightShoulder, `${n(hs.zoneLo)}–${n(hs.zoneHi)}`] : null,
      ret?.levels?.find(x => x.r === 0.618) ? ['回檔 0.618 目標', ret.levels.find(x => x.r === 0.618).p, COL.retrace, '大波段反彈 0.618'] : null,
      ['艾略特 C 中目標', e.mid.p, COL.elliottC, `${e.cRatio} 倍 A 幅度`],
      eff.auto?.pattern?.target ? [`${eff.auto.pattern.kind}測量目標`, eff.auto.pattern.target, COL.target,
        `頸線 ${n(eff.auto.pattern.neck)}`] : null,
    ].filter(Boolean).sort((x, y) => x[1] - y[1]);
    const card = (name, price, col, basis) => `<div class="lv pat"><div class="lv-name">${name}</div>
<div class="lv-price" style="color:${col}">${n(price)}</div>
<div class="lv-dist ${price >= e.close ? 'c-res' : 'c-sup'}">距現價 ${s(price - e.close)} 點（${s(price / e.close * 100 - 100, 1)}%）</div>
<div class="lv-basis">${basis}</div></div>`;
    return `<section class="sec" id="elliott-ind"><h2>艾略特波浪 ABC 情境投影（主觀數浪・未驗證）</h2>
<p>⚠ <b>先講清楚：數浪是主觀的，同一段走勢可以數出好幾種版本，事後也常被重數；這裡沒有回測勝率，只是把一套固定規則自動畫出來當情境對照，不是預測、不是買賣建議，也不改法人選擇權燈號。</b></p>
<p>自動數法：A 起點＝最近確認波段低點 <b style="color:${COL.elliottA}">${e.origin.t} ${n(e.origin.p)}</b>，
A 高點＝之後最高 <b style="color:${COL.elliottA}">${e.aHigh.t} ${n(e.aHigh.p)}</b>（A 幅度 <b class="num">${n(e.aAmp)}</b> 點，實際走了 <b class="num">${e.aActual}</b> 根，時間窗設定 ${e.aDays} 根），
B 低點＝A 高點後最低 <b style="color:${COL.elliottB}">${e.bLow.t} ${n(e.bLow.p)}</b>（回檔 A 的 <b class="num">${(e.bRetrace * 100).toFixed(1)}%</b>，實際走了 <b class="num">${e.bActual}</b> 根，時間窗設定 ${e.bDays} 根）。
目前階段：<b style="color:${COL.elliottC};font-size:18px">${e.stage}</b>；現價 <b class="num">${n(e.close)}</b>（${e.date}）。</p>
<p><b>目標帶公式：C 目標 ＝ B 低點 ${n(e.bLow.p)} ＋ 倍數 × A 幅度 ${n(e.aAmp)}</b>。
下緣 1.0 倍＝<b class="c-res">${n(e.targets[0].p)}</b>（距現價 ${s(e.targets[0].distPct, 1)}%）、
中目標 ${e.cRatio} 倍＝<b style="color:${COL.elliottC};font-size:20px">${n(e.mid.p)}</b>（距現價 <b class="c-res">${s(e.mid.dist)} 點／${s(e.mid.distPct, 1)}%</b>）、
上緣 1.618 倍＝<b class="c-res">${n(e.targets[2].p)}</b>（距現價 ${s(e.targets[2].distPct, 1)}%）。
C 浪時間窗 ${e.cDays} 根，預估走完約 <b class="c-info">${e.cEnd.t}</b>${e.cEnd.est ? '（只跳週末估算，未扣台股假日）' : ''}；圖上 A／B／C 三段虛線不同色，C 段畫到中目標、色帶是目標帶。</p>
<p><b>失效條件：</b>收盤跌破 A 起點 <b class="c-inv">${n(e.origin.p)}</b>，或 B 低點跌破 A 起點，這套數浪就失效、要重數；
目前 B 低點只比 A 起點高 <b class="num">${n(e.bLow.p - e.origin.p)}</b> 點，守不住就換劇本（看每日決策頁劇本看板）。</p>
<div class="lvgrid">${cmp.map(([name, price, col, basis]) => card(name, price, col, basis)).join('')}</div>
<p class="muted">多個方法目標由近到遠排：${cmp.map(([name, price]) => `${name} ${n(price)}`).join(' → ')}。目標收斂只代表「那一帶壓力集中」，不代表一定會到。</p>
<form class="form" id="elliottForm"><div class="g3">
<label>A 浪時間窗（交易日）<input id="ellADays" type="number" inputmode="numeric" min="1" max="60" step="1" value="${e.aDays}"></label>
<label>B 浪時間窗（交易日）<input id="ellBDays" type="number" inputmode="numeric" min="1" max="60" step="1" value="${e.bDays}"></label>
<label>C 浪時間窗（交易日）<input id="ellCDays" type="number" inputmode="numeric" min="1" max="90" step="1" value="${e.cDays}"></label>
</div><div class="g3">
<label>C 中目標倍數（× A 幅度）<input id="ellCRatio" type="number" inputmode="decimal" min="0.382" max="2.618" step="0.001" value="${e.cRatio}"></label>
</div>
<div class="seg"><button type="submit" class="pri">套用參數</button><button type="button" id="elliottReset">回到 A4／B8／C12・1.382 倍</button>
<span class="muted">存在這台裝置；開關在上方「艾略特ABC」，顏色在改色面板。改倍數只改中目標，下緣 1.0／上緣 1.618 固定當目標帶。</span></div></form>
</section>`;
  }
  // ---------- 劇本看板（四套劇本、一套紀律） ----------
  // 把現有投影收斂成四套互相排斥的劇本，每套有觸發價／失效價／目標，依現價自動判定狀態。
  // 劇本失效就切換下一套、不硬凹；紀律（停損／次數／虧損上限）不隨劇本改變。
  function scenarioInfo(bars, px) {
    const L = bars[bars.length - 1], close = px ?? L?.c;
    if (!L || !close || bars.length < 60) return null;
    const e = elliottInfo(bars), hs = hsWatch(bars);
    const pat = detectPattern(bars, swingPoints(bars));
    const origin = e?.origin.p ?? null, bLow = e?.bLow.p ?? null;
    const wNeck = pat?.kind.includes('雙底') ? pat.neck : null;
    const wTarget = pat?.kind.includes('雙底') ? pat.target : null;
    const wInvalid = pat?.kind.includes('雙底') ? pat.invalid : origin;
    const zoneLo = hs?.zoneLo ?? 41735, zoneHi = hs?.zoneHi ?? 43439;
    const hsNeck = hs?.neck ?? 40065, hsTarget = hs?.target ?? 29936;
    const abcTarget = e?.mid.p ?? 45645;
    const pct = v => v == null ? '' : `（距現價 ${s(v - close)} 點／${s(v / close * 100 - 100, 1)}%）`;
    const scenarios = [
      { id: 'hell', name: '地獄列車直下', color: '#35d07f',
        trigger: origin, triggerTxt: `收盤跌破 ${n(origin)}（A 起點／W 底失效）`,
        invalid: bLow, invalidTxt: `站回並守住 ${n(bLow)}（B 低點）上方`,
        target: hsTarget, targetTxt: `下方測量 ${n(hsTarget)}${pct(hsTarget)}`,
        status: origin != null && close < origin ? '進行中' : '待觸發',
        note: origin != null && close < origin ? '已跌破起點，反彈劇本全失效，先照紀律處理部位。'
          : `還沒跌破；距觸發 ${origin == null ? '–' : n(close - origin) + ' 點'}，跌破前不先做空猜底。` },
      { id: 'w', name: 'W 底反彈', color: '#ff4d4f',
        trigger: wNeck, triggerTxt: wNeck ? `突破並站穩頸線 ${n(wNeck)} 才確認` : '尚無 W 底頸線',
        invalid: wInvalid, invalidTxt: `跌破 ${n(wInvalid)}（兩底低點／A 起點）`,
        target: wTarget, targetTxt: wTarget ? `測量目標 ${n(wTarget)}${pct(wTarget)}` : '尚無測量目標',
        status: wInvalid != null && close < wInvalid ? '已失效'
          : wNeck != null && close >= wNeck ? '進行中' : '進行中',
        note: wNeck != null && close >= wNeck ? '已突破頸線，W 底確認，目標才有意義。'
          : `形成中、未確認：現價距頸線 ${wNeck == null ? '–' : n(wNeck - close) + ' 點'}，突破前不要先當已成立。` },
      { id: 'shoulder', name: '右肩成形再跌', color: '#ffee58',
        trigger: zoneLo, triggerTxt: `先進右肩區 ${n(zoneLo)}–${n(zoneHi)} 遇阻，再跌破頸線 ${n(hsNeck)}`,
        invalid: abcTarget, invalidTxt: `突破並站穩 ${n(abcTarget)}（ABC 中目標／右肩上緣）`,
        target: hsTarget, targetTxt: `測量目標 ${n(hsTarget)}${pct(hsTarget)}`,
        status: close > abcTarget ? '已失效'
          : close >= zoneLo ? '進行中' : '待觸發',
        note: close >= zoneLo ? '已在右肩觀察區，看遇阻反轉與 OP 流是否轉空；未跌破頸線仍未確認。'
          : `尚未進右肩區；現價雖在頸線 ${n(hsNeck)} ${close < hsNeck ? '下方' : '上方'}，但型態未嚴格成立，不算確認、不提前做空。` },
      { id: 'abc', name: 'ABC 攻目標帶', color: '#b2ff59',
        trigger: e?.aHigh.p ?? null, triggerTxt: e ? `守住 B 低點 ${n(bLow)}，站上 A 高點 ${n(e.aHigh.p)} 加速確認` : '尚無 ABC 結構',
        invalid: origin, invalidTxt: `收盤跌破 A 起點 ${n(origin)}`,
        target: abcTarget, targetTxt: `C 中目標 ${n(abcTarget)}${pct(abcTarget)}（目標帶 ${e ? n(e.targets[0].p) + '–' + n(e.targets[2].p) : '–'}）`,
        status: origin != null && close < origin ? '已失效'
          : close >= abcTarget ? '進行中' : '進行中',
        note: e ? `${e.stage}；目標分層：亞當 41,547（${s(41547 / close * 100 - 100, 1)}%）→ 回檔0.618 約44,300（${s(44300 / close * 100 - 100, 1)}%）→ ABC中目標 ${n(abcTarget)}（${s(abcTarget / close * 100 - 100, 1)}%）→ W底 ${n(wTarget || 50269)}（${s((wTarget || 50269) / close * 100 - 100, 1)}%）；主觀數浪未驗證，目標帶只是情境參考。` : '資料不足。' },
    ];
    return { close, date: L.t, elliott: e, scenarios };
  }


  // ---------- MACD / KD / 量價 / 多週期 ----------
  const emaSeries = (a, p) => { const k = 2 / (p + 1), out = []; let v = null;
    for (const x of a) { v = v == null ? x : x * k + v * (1 - k); out.push(v) } return out };
  // MACD(12,26,9)：DIF=EMA12-EMA26，DEA=DIF 的 EMA9，柱=(DIF-DEA)×2（台股看盤軟體慣例）
  function macdSeries(bars) {
    const C = bars.map(b => b.c), e12 = emaSeries(C, 12), e26 = emaSeries(C, 26);
    const dif = C.map((_, i) => e12[i] - e26[i]), dea = emaSeries(dif, 9);
    return bars.map((b, i) => ({ t: b.t, dif: dif[i], dea: dea[i], hist: (dif[i] - dea[i]) * 2 }));
  }
  function kdSeries(bars) {
    let K = 50, D = 50; const out = [];
    bars.forEach((b, i) => {
      if (i < 8) { out.push(null); return }
      const w = bars.slice(i - 8, i + 1), hh = Math.max(...w.map(x => x.h)), ll = Math.min(...w.map(x => x.l));
      const rsv = hh === ll ? 50 : (b.c - ll) / (hh - ll) * 100;
      K = K * 2 / 3 + rsv / 3; D = D * 2 / 3 + K / 3; out.push({ k: K, d: D });
    });
    return out;
  }
  function bollingerLast(bars, period = 20, mult = 2) {
    if (bars.length < period) return null;
    const w = bars.slice(-period).map(b => b.c), mid = w.reduce((a, x) => a + x, 0) / period;
    const sd = Math.sqrt(w.reduce((a, x) => a + (x - mid) ** 2, 0) / period);
    const upper = mid + mult * sd, lower = mid - mult * sd, c = bars[bars.length - 1].c;
    return { mid, upper, lower, sd, pctB: upper > lower ? (c - lower) / (upper - lower) : null,
             bandwidth: mid ? (upper - lower) / mid * 100 : null };
  }
  // MACD 背離：最近兩個波段高點價更高但 DIF 更低＝頂背離；波段低點價更低但 DIF 更高＝底背離
  function macdDivergence(bars) {
    const macd = macdSeries(bars), sw = swingPoints(bars, bars.length > 400 ? 5 : 3);
    const highs = sw.filter(x => x.type === 'H').slice(-2), lows = sw.filter(x => x.type === 'L').slice(-2);
    const out = [];
    if (highs.length === 2 && highs[1].p > highs[0].p && macd[highs[1].i].dif < macd[highs[0].i].dif)
      out.push({ type: 'MACD線頂背離（✗回測不行）', txt: `價格高點 ${n(highs[0].p)}→${n(highs[1].p)} 墊高，DIF ${n(macd[highs[0].i].dif)}→${n(macd[highs[1].i].dif)} 卻降低；這是MACD線(DIF)波段背離，2026-12-22回測驗證超額-0.08%✗不行，只描述動能、不當警示也不做空，正式背離提示看②K線「背離提示」卡的KD-K/RSI14/MACD柱△` });
    if (lows.length === 2 && lows[1].p < lows[0].p && macd[lows[1].i].dif > macd[lows[0].i].dif)
      out.push({ type: 'MACD線底背離（✗回測不行）', txt: `價格低點 ${n(lows[0].p)}→${n(lows[1].p)} 破低，DIF ${n(macd[lows[0].i].dif)}→${n(macd[lows[1].i].dif)} 卻墊高；底背離回測全不行/樣本不足（超額-1.00%~-7.59%），✗不當抄底、不當止跌確認` });
    return { macd, last: macd[macd.length - 1], prev: macd[macd.length - 2], divergence: out };
  }
  const yi = v => v == null ? '–' : v >= 1e12 ? (v / 1e12).toFixed(3) + ' 兆' : Math.round(v / 1e8).toLocaleString('en-US') + ' 億';
  // 量價確認：上市成交金額（證交所 FMTQIK 盤後）5/10 日均量（不含今日）、量比、價量背離、W 底量能條件
  function volumeInfo(turnover, bars, opts) {
    const cfg = { ...volCfg, ...(opts || {}) };
    const to = (turnover || []).filter(x => x.amt > 0).sort((a, b) => a.d < b.d ? -1 : 1);
    if (to.length < 11 || !bars.length) return null;
    const last = to[to.length - 1], vals = to.map(x => x.amt);
    const avg = n => vals.slice(-n - 1, -1).reduce((a, x) => a + x, 0) / n;   // 前 n 日均量（不含今日）
    const avg5 = avg(5), avg10 = avg(10), ratio5 = last.amt / avg5, ratio10 = last.amt / avg10;
    const L = bars[bars.length - 1], P = bars[bars.length - 2];
    const chg = P ? L.c - P.c : 0, intra = L.c - L.o;
    // 爆量滯漲（Edith）：成交金額較前一日大增、指數漲幅卻很小＝買盤被賣壓吃掉。
    // 口徑：金額增幅 vs 前一日；漲幅用上市指數（turnover.close），對不到就用台指期漲幅。
    const prevTo = to[to.length - 2];
    const amtChgPct = prevTo ? (last.amt / prevTo.amt - 1) * 100 : null;
    const idxChgPct = (last.close && prevTo?.close) ? (last.close / prevTo.close - 1) * 100
      : (P ? (L.c / P.c - 1) * 100 : null);
    const stagnant = amtChgPct != null && idxChgPct != null
      && amtChgPct >= 25 && Math.abs(idxChgPct) <= 0.8;
    const stagnantTxt = stagnant
      ? `⚠ 爆量滯漲：成交金額較前一日 +${amtChgPct.toFixed(1)}%，指數只 ${idxChgPct >= 0 ? '+' : ''}${idxChgPct.toFixed(2)}%——量爆出來價格卻推不動，買盤被賣壓吃掉（調整日換股量也會放大，先看隔日是否續量站穩）。`
      : amtChgPct != null && idxChgPct != null
        ? `爆量滯漲檢核：金額較前一日 ${amtChgPct >= 0 ? '+' : ''}${amtChgPct.toFixed(1)}%、指數 ${idxChgPct >= 0 ? '+' : ''}${idxChgPct.toFixed(2)}%，未達爆量滯漲門檻（金額 +25% 以上且漲幅 ≤0.8%）。`
        : '';
    const verdict = ratio5 >= 1.2 && intra < 0 ? '量大價弱（開高走低）：成交金額放大但收盤被壓回，富時調整/換股量或追價賣壓都可能，量能不等於買盤確認'
      : ratio5 >= 1.2 && chg > 0 && intra >= 0 ? '量增價漲：量價配合偏健康'
      : ratio5 >= 1.2 && chg < 0 ? '量增價跌：賣壓放大，留意續跌'
      : ratio5 < 0.8 && chg > 0 ? '量縮價漲：漲勢量能不足，突破可信度打折'
      : ratio5 < 0.8 && chg < 0 ? '量縮價跌：賣壓暫歇，但也沒有買盤表態'
      : '量價中性：量比接近常態，方向看價格本身';
    const pat = detectPattern(bars, swingPoints(bars));
    const w = pat?.kind.includes('雙底') ? pat : null;
    const needAmt = Math.max(cfg.ratio * avg5, (cfg.amtYi || 0) * 1e8);
    const wStatus = !w ? '目前無 W 底型態'
      : L.c < w.invalid ? 'W 底已失效（跌破兩底低點）'
      : L.c >= w.neck ? (ratio5 >= cfg.ratio && last.amt >= (cfg.amtYi || 0) * 1e8
          ? '已突破頸線且量能達標，W 底量價確認' : '已突破頸線但量能未達門檻，確認打折、等量能補上')
      : `尚未突破頸線 ${n(w.neck)}（距 ${n(w.neck - L.c)} 點）；突破當日量比需 ≥ ${cfg.ratio} 倍且金額 ≥ ${yi((cfg.amtYi || 0) * 1e8)} 才算量價確認`;
    return { last, avg5, avg10, ratio5, ratio10, chg, intra, verdict, w, wStatus, needAmt, amtChgPct, idxChgPct, stagnant, stagnantTxt,
             ratioThr: cfg.ratio, amtYi: cfg.amtYi, close: L.c, date: L.t, open: L.o };
  }
  // 5 分 K 合成 60 分 K（含夜盤，Buare 小時圖口徑；日盤 08:45 起算、夜盤 15:00 起算）
  function bars60From5m(raw) {
    if (!raw?.length) return [];
    const groups = new Map();
    for (const x of raw) {
      const dt = new Date((x[0] + 480) * 60000), t = dt.toISOString().slice(0, 16).replace('T', ' ');
      const night = !!x[6], hm = +t.slice(11, 13) * 60 + +t.slice(14, 16), base = night ? 15 * 60 : 8 * 60 + 45;
      let mins = hm - base; if (mins < 0) mins += 24 * 60;
      const sess = night && hm < base ? new Date((x[0] + 480 - 24 * 60) * 60000).toISOString().slice(0, 10) : t.slice(0, 10);
      const key = sess + (night ? 'N' : 'D') + Math.floor(mins / 60);
      const g = groups.get(key);
      if (!g) groups.set(key, { t, o: x[1], h: x[2], l: x[3], c: x[4], v: x[5], night, sess });
      else { g.h = Math.max(g.h, x[2]); g.l = Math.min(g.l, x[3]); g.c = x[4]; g.v += x[5] }
    }
    return [...groups.values()];
  }
  function tfSnapshot(bars, label) {
    if (!bars || bars.length < 35) return { label, ok: false, n: bars?.length || 0 };
    const kd = kdSeries(bars), md = macdDivergence(bars), bb = bollingerLast(bars);
    const pat = detectPattern(bars, swingPoints(bars, bars.length > 400 ? 5 : 3));
    const L = bars[bars.length - 1];
    const kdLast = kd[kd.length - 1];
    return { label, ok: true, n: bars.length, last: L, kd: kdLast,
             kdExtreme: kdLast.k > 95 ? 'high' : kdLast.k < 5 ? 'low' : null,
             distMid: bb ? L.c - bb.mid : null,
             macd: md.last, macdPrev: md.prev, divergence: md.divergence, bb, pattern: pat };
  }
  // 多週期衝突判讀：60 分（短線）vs 日線（中線）KD/MACD/布林/型態並列
  function multiTfInfo(dailyBars, raw5m) {
    const b60 = bars60From5m(raw5m);
    const h = tfSnapshot(b60, '60 分'), d = tfSnapshot(dailyBars, '日線');
    if (!d.ok) return null;
    let conflict = '資料不足，無法判讀週期衝突（60 分 K 不足 35 根，不編造）';
    if (h.ok) {
      const hHot = h.kd.k >= 80, hCold = h.kd.k <= 20;
      const dW = d.pattern?.kind.includes('雙底'), hM = h.pattern?.kind.includes('雙頂');
      conflict = hHot && dW ? '週期衝突：60 分 KD 過熱（短線追價風險高）vs 日線 W 底形成中（中線反彈劇本未確認）。短線不追、等拉回或頸線突破量價確認；中線劇本守兩底低點。'
        : hM && dW ? '週期衝突：60 分 M 頭疑似 vs 日線 W 底形成中。短線先防拉回，中線未跌破 W 底失效價前不翻空。'
        : hCold && d.macd.dif < 0 ? '短線超賣 vs 日線 MACD 仍在零軸下：反彈先當修正，等日線 DIF 站回零軸或突破頸線再升級。'
        : h.kd.k > h.kd.d && d.kd.k > d.kd.d ? '兩週期 KD 同向偏強，短中線方向一致（仍看關鍵價位與量能）。'
        : h.kd.k < h.kd.d && d.kd.k < d.kd.d ? '兩週期 KD 同向偏弱，短中線方向一致偏空。'
        : '兩週期訊號不一致，縮小部位、等其中一邊確認。';
    }
    return { h, d, conflict, b60n: b60.length };
  }
  function volMacdSection(ind) {
    const bars = ind.bars, L = bars[bars.length - 1];
    const v = volumeInfo(S.market?.turnover, bars), md = macdDivergence(bars);
    const m = md.last, mp = md.prev;
    const cross = mp && mp.dif <= mp.dea && m.dif > m.dea ? 'DIF 剛上穿 DEA（金叉）'
      : mp && mp.dif >= mp.dea && m.dif < m.dea ? 'DIF 剛下穿 DEA（死叉）'
      : m.dif > m.dea ? 'DIF 在 DEA 上方（短線動能偏強）' : 'DIF 在 DEA 下方（短線動能偏弱）';
    const seg = md.macd.slice(-120), W = 640, H = 150;
    const vals = seg.flatMap(x => [x.dif, x.dea, x.hist]), lo = Math.min(0, ...vals), hi = Math.max(0, ...vals);
    const X = i => 8 + i / Math.max(1, seg.length - 1) * (W - 16), Y = val => 8 + (hi - val) / Math.max(1, hi - lo) * (H - 16);
    const line = key => seg.map((x, i) => X(i).toFixed(1) + ',' + Y(x[key]).toFixed(1)).join(' ');
    const bw = Math.max(1, (W - 16) / seg.length * 0.7);
    const chart = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto" role="img" aria-label="MACD 圖">
<line x1="8" x2="${W - 8}" y1="${Y(0)}" y2="${Y(0)}" stroke="#888" stroke-dasharray="4 4"/>
${seg.map((x, i) => `<rect x="${(X(i) - bw / 2).toFixed(1)}" y="${Math.min(Y(0), Y(x.hist)).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1, Math.abs(Y(x.hist) - Y(0))).toFixed(1)}" fill="${x.hist >= 0 ? COL.macdHistUp : COL.macdHistDown}" opacity=".75"/>`).join('')}
<polyline fill="none" stroke="${COL.macdDif}" stroke-width="2.2" points="${line('dif')}"/>
<polyline fill="none" stroke="${COL.macdDea}" stroke-width="2.2" points="${line('dea')}"/></svg>
<p class="muted"><span style="color:${COL.macdDif}">DIF</span>／<span style="color:${COL.macdDea}">DEA</span>／柱狀圖 (DIF−DEA)×2，近 120 根日 K；顏色在改色面板可改。</p>`;
    return `<section class="sec" id="vol-macd-ind"><h2>量價確認・MACD（台指期日 K＋上市成交金額）</h2>
${v ? `<p>上市成交金額（證交所 FMTQIK 盤後，${v.last.d}）：<b style="color:${COL.volAmt};font-size:20px">${yi(v.last.amt)}</b>；
前 5 日均量 <b style="color:${COL.volAvg}">${yi(v.avg5)}</b>、量比 <b style="color:${COL.volRatio};font-size:18px">${v.ratio5.toFixed(2)} 倍</b>；
前 10 日均量 <b style="color:${COL.volAvg}">${yi(v.avg10)}</b>、量比 <b style="color:${COL.volRatio}">${v.ratio10.toFixed(2)} 倍</b>（均量不含今日）。
台指期 ${v.date} 開 <b class="num">${n(v.open)}</b>、收 <b class="num">${n(v.close)}</b>（日漲跌 <b class="${cls(v.chg)}">${s(v.chg)}</b>、開高走低/走高 <b class="${cls(v.intra)}">${s(v.intra)}</b>）。</p>
<p><b>價量判讀：${v.verdict}。</b>提醒：指數調整日（富時等）成交金額會被換股放大，量大不自動等於買盤確認，要看收盤位置。</p>
${v.stagnantTxt ? `<p><b>${v.stagnantTxt}</b></p>` : ''}
<p><b>W 底量能確認條件：</b>${v.wStatus}。門檻金額約 <b style="color:${COL.volAmt}">${yi(v.needAmt)}</b>（量比 ${v.ratioThr} 倍與 ${yi(v.amtYi * 1e8)} 參考線取高者）。</p>`
: '<p class="muted">上市成交金額資料不足（market.json 尚無 turnover 序列），量價確認暫不顯示，不編造。</p>'}
<p>MACD(12,26,9) 台指期日 K（${L.t} 收 <b class="num">${n(L.c)}</b>）：DIF <b style="color:${COL.macdDif};font-size:18px">${n(m.dif)}</b>、
DEA <b style="color:${COL.macdDea};font-size:18px">${n(m.dea)}</b>、柱 <b class="${m.hist >= 0 ? 'r' : 'g'}">${s(m.hist)}</b>；${cross}，DIF 在零軸<b>${m.dif >= 0 ? '上方（中線偏多區）' : '下方（中線偏空區，反彈先當修正）'}</b>。
${md.divergence.length ? '<b>MACD線背離偵測（✗回測不行、只描述）：</b>' + md.divergence.map(x => `${x.type}——${x.txt}`).join('；') + '。' : '目前無 MACD線波段背離（此口徑回測✗不當訊號；背離提示卡另看KD-K/RSI14/MACD柱△）。'}
不同軟體/指數（加權 vs 台指期）與 EMA 起算點不同，DIF 數值會差幾十到上百點，方向與交叉位置才是重點。</p>
${chart}
<form class="form" id="volForm"><div class="g3">
<label>W 底突破量比門檻（倍）<input id="volRatio" type="number" inputmode="decimal" min="0.5" max="3" step="0.1" value="${volCfg.ratio}"></label>
<label>金額參考線（億元）<input id="volAmtYi" type="number" inputmode="numeric" min="0" step="500" value="${volCfg.amtYi}"></label>
</div><div class="seg"><button type="submit" class="pri">套用門檻</button><span class="muted">存在這台裝置；開關在上方「量價/MACD」。</span></div></form>
</section>`;
  }

  // 秋爸幣圈手法移植：60分K合成4小時K（日盤08:45起、夜盤15:00起，每4根60分合成1根，
  // 場次尾巴不足4根的殘根照樣顯示並標根數），自動偵測頭肩底/頂與頸線回測確認。
  function bars4From60(b60) {
    const groups = new Map();
    for (const b of b60) {
      const key = (b.sess || b.t.slice(0, 10)) + (b.night ? 'N' : 'D');
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(b);
    }
    const out = [];
    for (const arr of groups.values()) for (let i = 0; i < arr.length; i += 4) {
      const ch = arr.slice(i, i + 4);
      out.push({ t: ch[0].t, o: ch[0].o, h: Math.max(...ch.map(x => x.h)), l: Math.min(...ch.map(x => x.l)),
                 c: ch[ch.length - 1].c, v: ch.reduce((a, x) => a + x.v, 0), n60: ch.length, night: ch[0].night });
    }
    return out;
  }
  function hs4Info(raw5m) {
    const b4 = bars4From60(bars60From5m(raw5m));
    if (b4.length < 30) return { b4, pat: null, insufficient: true };
    const alt = swingPoints(b4, 2), lastI = b4.length - 1, L = b4[lastI];
    let pat = null;
    for (let k = alt.length - 5; k >= 0 && !pat; k--) {
      const [a, b, c, d, e] = alt.slice(k, k + 5);
      if (lastI - e.i > 80 || e.i - a.i > 90) continue;
      const bottom = a.type === 'L' && c.p < a.p * 0.99 && c.p < e.p * 0.99
        && Math.abs(a.p - e.p) / c.p < 0.06 && Math.abs(b.p - d.p) / c.p < 0.04;
      const top = a.type === 'H' && c.p > a.p * 1.01 && c.p > e.p * 1.01
        && Math.abs(a.p - e.p) / c.p < 0.06 && Math.abs(b.p - d.p) / c.p < 0.04;
      if (!bottom && !top) continue;
      const dir = bottom ? 1 : -1, neck = (b.p + d.p) / 2;
      // 狀態機：右肩確認（e.i+2）後掃描 突破頸線→回測守住／跌回失效
      let status = '形成中（未突破頸線）', breakT = '', retestT = '';
      if (dir * (L.c - c.p) < 0) status = '已失效（跌破/突破頭部）';
      else {
        let broke = false;
        for (let j = e.i + 3; j <= lastI; j++) {
          const bar = b4[j];
          if (!broke && dir * (bar.c - neck) > 0) { broke = true; breakT = bar.t; status = '已突破頸線（等回測確認）'; continue }
          if (broke) {
            if (dir * (bar.c - neck) < -0.001 * neck) { status = '跌回頸線，突破失效'; retestT = bar.t; break }
            const touched = dir > 0 ? bar.l <= neck * 1.003 : bar.h >= neck * 0.997;
            if (touched && dir * (bar.c - neck) > 0) { status = '回測頸線守住（確認）'; retestT = bar.t; break }
          }
        }
      }
      pat = { kind: bottom ? '頭肩底' : '頭肩頂', dir, left: a, neckL: b, head: c, neckR: d, right: e,
              neck, target: neck + dir * Math.abs(neck - c.p), status, breakT, retestT };
    }
    return { b4, pat, last: L, swings: alt.slice(-6) };
  }
  function hs4Section(ind) {
    const info = hs4Info(cacheD.m5?.bars);
    if (!info.b4.length) return '';
    const L = info.b4[info.b4.length - 1];
    // 每日記錄狀態供08:35驗證（同日覆寫，保留60筆）
    try {
      const log = ld('txo.hs4log', []), day = L.t.slice(0, 10);
      const rec = { day, t: L.t, close: L.c, kind: info.pat?.kind || '無型態',
                    neck: info.pat ? Math.round(info.pat.neck) : null,
                    target: info.pat ? Math.round(info.pat.target) : null, status: info.pat?.status || '無明確型態' };
      const i = log.findIndex(x => x.day === day);
      if (i >= 0) log[i] = rec; else log.push(rec);
      sv('txo.hs4log', log.slice(-60));
    } catch (e) {}
    const p = info.pat;
    const body = !p
      ? `<p><b>目前無明確 4 小時頭肩底／頭肩頂，不硬湊。</b>4 小時 K 共 <b class="num">${info.b4.length}</b> 根（${info.b4[0].t} 起），最新一根 ${L.t} 收 <b class="num">${n(L.c)}</b>（含 ${L.n60} 根 60 分）。</p>
<p>最近波段點：${info.swings.map(x => `${x.type === 'H' ? '高' : '低'} <b class="num">${n(x.p)}</b>（${x.t}）`).join(' → ')}</p>
<p><b>雙劇本（等型態出現才啟動）：</b>劇本A＝出現頭肩底、突破頸線後回測守住，才當反彈確認往測量目標看；劇本B＝出現頭肩頂、跌破頸線後反彈不過頸線，才當轉弱確認。沒有型態就沒有劇本，不先猜方向。</p>`
      : `<p><b style="font-size:18px">${p.kind}</b>・狀態：<b>${p.status}</b>${p.breakT ? `（突破 ${p.breakT}）` : ''}${p.retestT ? `（回測 ${p.retestT}）` : ''}</p>
<p>左肩 <b class="num">${n(p.left.p)}</b>（${p.left.t}）→ 頭部 <b class="num">${n(p.head.p)}</b>（${p.head.t}）→ 右肩 <b class="num">${n(p.right.p)}</b>（${p.right.t}）；頸線 <b class="c-neck" style="font-size:18px">${n(p.neck)}</b>（兩${p.dir > 0 ? '高' : '低'}點 ${n(p.neckL.p)}／${n(p.neckR.p)} 平均）；測量目標 <b class="c-tgt" style="font-size:18px">${n(p.target)}</b>；現價 <b class="num">${n(L.c)}</b> 距頸線 <b class="num">${s(L.c - p.neck)}</b> 點。</p>
<p><b>雙劇本分支：</b>劇本A（${p.dir > 0 ? '偏多' : '偏空'}延續）＝${p.dir > 0 ? '突破頸線後回測守住，往測量目標' : '跌破頸線後反彈不過頸線，往測量目標'} ${n(p.target)}；劇本B（失效）＝${p.dir > 0 ? '跌回頸線下方' : '站回頸線上方'}，型態作廢、切換劇本不硬凹。保本紀律：進場後獲利達門檻，先把停損移到開倉價（交易計畫頁可設定提醒）。</p>`;
    return `<section class="sec" id="hs4-ind"><h2>4 小時頭肩底／頭肩頂（秋爸幣圈手法移植）</h2>
${body}
<p class="muted">規則寫死：60 分 K 每 4 根合成 4 小時（日盤 08:45／夜盤 15:00 起算，殘根標根數）；波段點左右各 2 根確認；頭部須比雙肩${'高/低'} 1% 以上、雙肩差 &lt;6%、頸線兩點差 &lt;4%。回測誠實話：4 小時資料只有約 6 週（${info.b4.length} 根）、完整型態 0 次，無法驗證；日 K 同規則 2019–2026 只有 6 次突破，回測頸線守住 3 次後 20 日平均 -1.08%（反而比沒回測直接走的 +6.35% 差，樣本太小）。所以只當劇本框架、待驗證，不當訊號、不改燈號。每日狀態存本機供 08:35 驗證。</p></section>`;
  }

  // 趨勢里昂轉折判斷：轉折不能只看一根K，須跌破5MA＋均線扣抵扭轉（5MA斜率轉下）；
  // 不過高長上引線＝止漲警戒；測壓2次過轉強、3次不過轉空警戒。定義寫死如下。
  function turnInfo(bars) {
    const i = bars.length - 1, L = bars[i];
    if (!L || bars.length < 30) return null;
    const C = bars.map(b => b.c), ma5 = Calc.sma(C, 5);
    const m5 = ma5[i], m5p = ma5[i - 1], slope = m5 - m5p;
    // 未來5天依序扣抵的舊收盤；當天收盤>扣抵值，5MA才續往上（扣抵扭轉門檻）
    const deduct = bars.slice(i - 4, i + 1).map(b => ({ t: b.t, c: b.c }));
    const twistIn = deduct.findIndex(d => d.c > L.c); // 價格不動時第幾天扣抵高於現價、5MA轉下
    const shadowOf = b => b.h - Math.max(b.o, b.c);
    const longShadow = j => { const b = bars[j];
      return shadowOf(b) >= Math.max(Math.abs(b.c - b.o), 0.004 * b.c)
        && b.h <= Math.max(...bars.slice(j - 5, j).map(x => x.h)) };
    let shadowRun = 0;
    for (let j = i; j >= 5 && longShadow(j); j--) shadowRun++;
    const shadow = shadowOf(L), body = Math.abs(L.c - L.o);
    const prior5High = Math.max(...bars.slice(i - 5, i).map(x => x.h));
    // 測壓：近10日最高價為壓力，高點碰到壓力0.5%內但收盤未站上＝測壓不過（相隔>2日算新一次）
    const R = Math.max(...bars.slice(i - 9, i + 1).map(x => x.h));
    const tests = []; let lastTest = -99;
    bars.slice(i - 9, i + 1).forEach((b, k) => { const j = i - 9 + k;
      if (b.h >= R * 0.995 && b.c < R && j - lastTest > 2) { tests.push({ t: b.t, h: b.h, c: b.c }); lastTest = j } });
    const brokeR = L.c > R;
    const below = L.c < m5, deductDown = slope < 0;
    const state = below && deductDown ? '空方轉折確認'
      : (below || deductDown || shadowRun >= 1 || tests.length >= 3) ? '轉折警戒' : '多方延續';
    return { date: L.t, close: L.c, high: L.h, ma5: m5, slope, below, deductDown, deduct,
             twistIn: twistIn < 0 ? null : twistIn + 1, shadow, body, prior5High,
             shadowRun, R, tests, brokeR, state };
  }
  function turnSection(ind) {
    const v = turnInfo(ind.bars);
    if (!v) return '';
    try {
      const log = ld('txo.turnlog', []);
      const rec = { day: v.date, close: v.close, ma5: Math.round(v.ma5), slope: Math.round(v.slope),
                    state: v.state, shadowRun: v.shadowRun, tests: v.tests.length, R: v.R };
      const j = log.findIndex(x => x.day === v.date);
      if (j >= 0) log[j] = rec; else log.push(rec);
      sv('txo.turnlog', log.slice(-90));
    } catch (e) {}
    const stateCls = v.state === '多方延續' ? 'r' : v.state === '轉折警戒' ? 'c-neck' : 'g';
    const deductTxt = v.deduct.map((d, k) => `第${k + 1}天扣 <b class="num">${n(d.c)}</b>（${d.t.slice(5)}收）`).join('・');
    return `<section class="sec" id="turn-ind"><h2>轉折判讀（趨勢里昂：5MA＋扣抵扭轉）</h2>
<p>目前狀態：<b class="${stateCls}" style="font-size:20px">${v.state}</b>（${v.date} 收 <b class="num">${n(v.close)}</b>）。
轉折不能只看一根K：要<b>跌破5MA</b>而且<b>5MA扣抵扭轉往下</b>，兩個同時成立才算空方轉折確認；只成立一個、或出現不過高長上引線、或測壓3次不過，先列轉折警戒。</p>
<div class="kpis">
${kpi('k-turn', '5MA（5日平均成本）', n(v.ma5), `現價 ${s(v.close - v.ma5)} 點（${v.below ? '已跌破' : '在上方'}）`, cls(v.close - v.ma5))}
${kpi('k-turn', '5MA斜率（扣抵方向）', s(v.slope) + ' 點/日', v.deductDown ? '扣抵已扭轉往下' : '扣抵仍往上', cls(v.slope))}
${kpi('k-turn', '明日扣抵門檻', n(v.deduct[0].c), `明日收盤高於它，5MA續往上；低於它，5MA轉下`, '')}
${kpi('k-turn', '不過高長上引線', v.shadowRun + ' 根', `最新上引線 ${n(v.shadow)} 點／實體 ${n(v.body)} 點・前5日高 ${n(v.prior5High)}`, v.shadowRun ? 'g' : '')}
${kpi('k-turn', '測壓次數（近10日）', v.tests.length + ' 次不過', `壓力 ${n(v.R)}${v.tests.length ? '・' + v.tests.map(t => t.t.slice(5)).join('、') : ''}`, v.tests.length >= 3 ? 'g' : '')}
</div>
<p><b>扣抵表（未來5天）：</b>${deductTxt}。${v.twistIn
  ? `價格若不動，第 <b class="num">${v.twistIn}</b> 天扣抵值高於現價，5MA會開始轉下——那天前價格要先站上扣抵值，扣抵才不扭轉。`
  : '未來5天扣抵值都低於現價，價格不動5MA也續往上，扣抵暫無扭轉壓力。'}</p>
<p><b>下一根K怎麼判：</b>高點不過 <b class="num">${n(v.high)}</b>（最新高點）又留長上引線（上引線≥實體且≥0.4%）＝下降趨勢線下止漲、轉折警戒升級；
收盤站上壓力 <b class="num">${n(v.R)}</b>＝測壓通過轉強；測壓累積到3次不過＝轉空警戒。最後確認仍看跌破5MA＋扣抵扭轉，不單看一根K。</p>
<p class="muted">回測誠實話（台指期日K 2019–2026，1,934根）：跌破5MA＋扣抵扭轉120次，後5日均 <b class="r">+0.46%</b>、20日 <b class="r">+1.46%</b>（基準+0.41%/+1.61%），
不過高長上引線76次20日均 <b class="r">+2.32%</b>，測壓3次不過63次20日均 <b class="r">+1.40%</b>——三條空方規則歷史上反而偏漲（跌深/均值回歸、多頭樣本），
<b>只能當降部位警戒、不能當做空訊號</b>，已列⑦準確度✗不行。突破10日高（測壓通過）188次20日均 <b class="r">+2.15%</b>勝率68%，那邊才有區分。
每日狀態存本機供08:35驗證主張對錯；不改燈號、不是買賣建議。</p></section>`;
  }
  // Abby空軍守則（來源 @abby.crycry，2026-12-20）：獨立標註卡，不混入現有指標、不改燈號。
  // 1) 低流動性掃盤警示：夜盤60分K掃破前10根前高/前低≥0.12%後，同根或下一根收盤猴回區間內
  //    ＝掃流動性（假突破/假跌破）；午夜12點前不追、等12點後確認；真恐慌拋售不會只到午夜
  //    （12點後仍收在區間外＝真突破/真跌破確認，掃盤假設失效）。
  // 2) 動能Tempo：1H/4H/1D方向（收盤 vs 20期均線）一致性＋漲跌速度（ROC）強弱；
  //    動能太強逆勢危險、大壓力區上下刷警示。
  // 3) 保本出場紀律：連結交易計畫既有保本停損提醒。
  function abbyInfo(daily, raw5m) {
    const b60 = bars60From5m(raw5m);
    if (b60.length < 40) return null;
    const med = a => { const x = [...a].sort((p, q) => p - q); return x.length ? x[Math.floor(x.length / 2)] : null };
    // 同時段夜盤量中位數（量縮基準；排除事件當晚避免自己污染基準）
    const hourVols = {};
    for (const b of b60) if (b.night) (hourVols[b.t.slice(11, 13)] ||= []).push(b);
    const events = [], lastEv = {};
    for (let i = 10; i < b60.length - 1; i++) {
      const b = b60[i]; if (!b.night) continue;
      const prior = b60.slice(i - 10, i);
      const ph = Math.max(...prior.map(x => x.h)), pl = Math.min(...prior.map(x => x.l));
      for (const [dir, lvl, exc] of [[1, ph, b.h / ph - 1], [-1, pl, 1 - b.l / pl]]) {
        if (exc < 0.0012) continue;
        const inside = c => dir > 0 ? c < lvl : c > lvl;
        const recI = inside(b.c) ? i : inside(b60[i + 1].c) ? i + 1 : null;
        if (recI == null || i - (lastEv[dir] ?? -99) <= 3) continue;
        lastEv[dir] = i;
        const hour = +b.t.slice(11, 13);
        const peers = (hourVols[b.t.slice(11, 13)] || []).filter(x => x.sess !== b.sess).map(x => x.v);
        const volRatio = peers.length >= 5 ? b.v / med(peers) : null;
        const entry = b60[recI].c, fade = -dir;
        const fwd = k => recI + k < b60.length ? fade * (b60[recI + k].c / entry - 1) * 100 : null;
        let sessClose = null;
        for (let j = recI; j < b60.length && b60[j].sess === b.sess && b60[j].night; j++) sessClose = b60[j].c;
        // 午夜確認：同晚12點後是否又收回區間外（掃盤假設失效＝真突破/真跌破）
        const post = b60.filter(x => x.sess === b.sess && x.night && +x.t.slice(11, 13) < 5);
        const reconfirmed = post.length ? dir * (post[post.length - 1].c - lvl) > 0 : null;
        events.push({ i, t: b.t, sess: b.sess, dir, lvl, exc: exc * 100, pre: hour >= 15,
                      volRatio, lowVol: volRatio != null && volRatio <= 0.8, entry,
                      f4: fwd(4), f12: fwd(12),
                      fsess: sessClose ? fade * (sessClose / entry - 1) * 100 : null, reconfirmed });
      }
    }
    const stat = evs => {
      const g = k => { const v = evs.map(e => e[k]).filter(x => x != null);
        return v.length ? { n: v.length, win: v.filter(x => x > 0).length / v.length * 100,
                            avg: v.reduce((a, x) => a + x, 0) / v.length } : null };
      return { n: evs.length, f4: g('f4'), f12: g('f12'), fsess: g('fsess') };
    };
    // Tempo：三週期方向＋速度
    const smaLast = (C, p) => C.length >= p ? C.slice(-p).reduce((a, x) => a + x, 0) / p : null;
    const tempoOf = (bars, rocK, label) => {
      const C = bars.map(b => b.c), L = bars[bars.length - 1], ma = smaLast(C, 20);
      if (!L || ma == null || C.length <= rocK) return { label, ok: false };
      return { label, ok: true, t: L.t, close: L.c, ma, dir: L.c > ma ? 1 : L.c < ma ? -1 : 0,
               roc: (L.c / C[C.length - 1 - rocK] - 1) * 100 };
    };
    const b4 = bars4From60(b60);
    const t1 = tempoOf(b60, 6, '1H'), t4 = tempoOf(b4, 3, '4H'), tD = tempoOf(daily, 5, '1D');
    const rocs = [];
    for (let i = 6; i < b60.length; i++) rocs.push(Math.abs(b60[i].c / b60[i - 6].c - 1) * 100);
    rocs.sort((a, b) => a - b);
    const strongThr = rocs.length ? rocs[Math.floor(rocs.length * 2 / 3)] : null;
    const strong = t1.ok && strongThr != null && Math.abs(t1.roc) >= strongThr;
    const dirs = [t1, t4, tD].filter(x => x.ok).map(x => x.dir);
    const aligned = dirs.length === 3 && dirs.every(d => d === dirs[0] && d !== 0);
    // 上下刷：近12根60分收盤穿越20均線次數≥3，或近壓力（前20根高點0.5%內）反覆掃高回收
    const C60 = b60.map(b => b.c);
    let flips = 0, prevSign = 0;
    for (let i = Math.max(19, b60.length - 12); i < b60.length; i++) {
      const ma = C60.slice(i - 19, i + 1).reduce((a, x) => a + x, 0) / 20;
      const sg = Math.sign(C60[i] - ma);
      if (prevSign && sg && sg !== prevSign) flips++;
      if (sg) prevSign = sg;
    }
    const last = b60[b60.length - 1];
    const prior10 = b60.slice(-11, -1);
    const watch = { ph: Math.max(...prior10.map(x => x.h)), pl: Math.min(...prior10.map(x => x.l)) };
    const nearRes = last.c >= watch.ph * 0.995;
    const lastSess = [...b60].reverse().find(b => b.night)?.sess;
    const sessEvents = events.filter(e => e.sess === lastSess);
    return { b60, events, statAll: stat(events), statPre: stat(events.filter(e => e.pre)),
             statLow: stat(events.filter(e => e.lowVol)), tempo: [t1, t4, tD], aligned, strong,
             strongThr, flips, whipsaw: flips >= 3, watch, nearRes, last, lastSess, sessEvents };
  }
  function abbySection(ind) {
    const a = abbyInfo(ind.bars, cacheD.m5?.bars);
    if (!a) return '';
    // 記錄掃盤事件＋Tempo狀態供每日08:35驗證（事件以時間去重，保留200筆）
    try {
      const log = ld('txo.abbylog', []);
      const seen = new Set(log.filter(x => x.t).map(x => x.t + x.dir));
      for (const e of a.events) if (!seen.has(e.t + e.dir))
        log.push({ t: e.t, sess: e.sess, dir: e.dir, lvl: e.lvl, exc: +e.exc.toFixed(2), pre: e.pre,
                   lowVol: e.lowVol, volRatio: e.volRatio ? +e.volRatio.toFixed(2) : null, entry: e.entry });
      const day = a.lastSess, di = log.findIndex(x => x.tempoDay === day);
      const trec = { tempoDay: day, dirs: a.tempo.map(x => x.ok ? x.dir : 0), aligned: a.aligned,
                     strong: a.strong, roc1h: a.tempo[0].ok ? +a.tempo[0].roc.toFixed(2) : null, close: a.last.c };
      if (di >= 0) log[di] = trec; else log.push(trec);
      sv('txo.abbylog', log.slice(-200));
    } catch (e) {}
    const dirTxt = d => d > 0 ? '<b class="r">偏多</b>' : d < 0 ? '<b class="g">偏空</b>' : '中性';
    const tempoRows = a.tempo.map(x => x.ok
      ? `<div class="sig"><div><b style="font-size:17px">${x.label}</b><span class="bd">${x.t} 收 ${n(x.close)}</span></div>
<p>方向 ${dirTxt(x.dir)}（20期均線 ${n(x.ma)}，現價 ${s(x.close - x.ma)} 點）・速度 <b class="${cls(x.roc)}">${s(x.roc, 2)}%</b>${x.label === '1H' ? '／6小時' : x.label === '4H' ? '／12小時' : '／5日'}</p></div>`
      : `<div class="sig"><div><b>${x.label}</b><span class="bd">資料不足</span></div></div>`).join('');
    const statTxt = (label, st) => st.n
      ? `${label} <b class="num">${st.n}</b> 次${st.f4 ? `，回收後4根60分反向勝率 <b class="num">${st.f4.win.toFixed(0)}%</b>、平均 <b class="${cls(st.f4.avg)}">${s(st.f4.avg, 2)}%</b>` : ''}${st.fsess ? `，到夜盤收盤勝率 <b class="num">${st.fsess.win.toFixed(0)}%</b>、平均 <b class="${cls(st.fsess.avg)}">${s(st.fsess.avg, 2)}%</b>` : ''}`
      : `${label} 0 次`;
    const evRows = a.events.slice(-6).reverse().map(e =>
      `<li>${e.t} ${e.dir > 0 ? '<b class="r">掃高</b>' : '<b class="g">掃低</b>'} ${n(e.lvl)}（掃出 ${e.exc.toFixed(2)}%）${e.pre ? '・午夜前' : '・午夜後'}${e.lowVol ? '・量縮' : ''}，回收價 ${n(e.entry)}；後4根 ${e.f4 == null ? '待結算' : `<b class="${cls(e.f4)}">${s(e.f4, 2)}%</b>`}、夜盤收盤 ${e.fsess == null ? '待結算' : `<b class="${cls(e.fsess)}">${s(e.fsess, 2)}%</b>`}${e.reconfirmed == null ? '' : e.reconfirmed ? '・<b>12點後仍在區間外＝真突破確認，掃盤假設失效</b>' : '・12點後守在區間內，掃盤回收成立'}</li>`).join('');
    const sessVerdict = a.sessEvents.length
      ? a.sessEvents.map(e => `${e.t.slice(11)} ${e.dir > 0 ? '掃高' : '掃低'} ${n(e.lvl)} 後猴回 ${n(e.entry)}${e.reconfirmed ? '，但12點後價格又站回區間外——這次不是假突破，是真突破，別逆勢摸頭/摸底' : e.reconfirmed === false ? '，12點後守在區間內，掃流動性成立，午夜前追的那邊被掃' : '，等12點後確認：守在區間內才是掃盤，站回區間外就是真突破'}`).join('；')
      : `最近夜盤（${a.lastSess}）無掃破回收事件。盯前高 <b class="num">${n(a.watch.ph)}</b>／前低 <b class="num">${n(a.watch.pl)}</b>（前10根60分）：午夜前單向掃破又快速猴回＝掃流動性不追；掃破後收在區間外、12點後還守得住＝真突破才跟。`;
    return `<section class="sec" id="abby-ind"><h2>Abby空軍守則（來源 @abby.crycry）</h2>
<p class="muted">獨立標註卡：只用台指期60分/4小時/日K判讀，不混入現有指標、不改法人燈號、不是買賣建議。</p>
<p><b>① 低流動性掃盤警示。</b>白話：夜盤人少、量縮時，價格常被單向掃破前高/前低去觸發停損，然後快速猴回原區間——那是掃流動性，不是真突破。<b>午夜12點前的假突破/假跌破不追，等12點後確認</b>；真恐慌拋售不會只到午夜，12點後還收在區間外、越跌越深，才是真的。</p>
<p>${sessVerdict}</p>
<p>回測（60分K ${a.b60[0].t} 起、夜盤掃破前10根高低≥0.12%且同根/下一根回收）：${statTxt('全部', a.statAll)}；${statTxt('午夜前', a.statPre)}；${statTxt('量縮（同時段量≤中位數0.8倍）', a.statLow)}。勝率過半但平均接近0＝小贏多次、偶爾被真突破碾一次，所以只當「不追」警示、不能當逆勢進場訊號，見⑦準確度。</p>
<ul class="cmp-why">${evRows}</ul>
<p><b>② 動能Tempo判讀。</b>三週期方向${a.aligned ? `<b>一致（${dirTxt(a.tempo[0].dir)}）</b>，順勢那邊勝率較高、逆勢要更小心` : '<b>不一致</b>，短中線打架，縮小部位等一邊確認'}；1H速度 ${a.tempo[0].ok ? `<b class="${cls(a.tempo[0].roc)}">${s(a.tempo[0].roc, 2)}%/6小時</b>` : '–'}${a.strong ? `，<b>已達強動能區（歷史前1/3，門檻 ${a.strongThr.toFixed(2)}%）：動能太強時逆勢危險，回測逆勢勝率僅約40%、平均為負，不要摸頭摸底</b>` : `（強動能門檻 ${a.strongThr ? a.strongThr.toFixed(2) : '–'}%/6小時，未達）`}。${a.whipsaw ? `<b>⚠ 上下刷警示：近12根60分收盤穿越20均線 ${a.flips} 次${a.nearRes ? '、且貼近前高壓力區' : ''}，大壓力區上下刷最容易兩邊停損，先等方向出來。</b>` : `上下刷檢核：近12根穿越20均線 ${a.flips} 次，未達上下刷警示（≥3次）。`}</p>
<div class="sigs">${tempoRows}</div>
<p><b>③ 保本出場紀律。</b>進場後先求不敗：獲利達門檻就把停損移到開倉價，剩下的是市場給的。用既有<a href="#plan">交易計畫頁保本停損提醒</a>（預設獲利150點提醒、一鍵移停損到開倉價），不要用感覺凹單。</p>
<p class="muted">規則寫死：掃盤＝夜盤60分掃破前10根高低≥0.12%、同根或下一根收盤回區間內，同方向3根內不重複計；量縮＝該根量≤同時段歷史中位數0.8倍；Tempo方向＝收盤 vs 20期均線，速度＝1H看6小時/4H看12小時/1D看5日漲跌幅。事件與Tempo狀態存本機 txo.abbylog，每日08:35驗證掃盤後4/12根與夜盤收盤走勢、12點確認對錯。</p></section>`;
  }
  function mtfSection(ind) {
    const info = multiTfInfo(ind.bars, cacheD.m5?.bars);
    if (!info) return '';
    const card = x => !x.ok
      ? `<div class="sig"><div><b>${x.label}</b><span class="bd">資料不足</span></div><p class="muted">只有 ${x.n} 根，不編造指標；60 分資料來自期交所每筆成交合成的 5 分 K（盤後更新、含夜盤），累積夠了自動顯示。</p></div>`
      : `<div class="sig"><div><b style="font-size:17px">${x.label}</b><span class="bd">${x.last.t} 收 ${n(x.last.c)}</span></div>
<p>KD <b class="num">K ${x.kd.k.toFixed(1)}／D ${x.kd.d.toFixed(1)}</b>${x.kd.k >= 80 ? '（<b class="r">過熱區</b>）' : x.kd.k <= 20 ? '（<b class="g">超賣區</b>）' : ''}・MACD DIF <b style="color:${COL.macdDif}">${n(x.macd.dif)}</b>／DEA <b style="color:${COL.macdDea}">${n(x.macd.dea)}</b>／柱 <b class="${x.macd.hist >= 0 ? 'r' : 'g'}">${s(x.macd.hist)}</b></p>
<p>布林(20,2) 上軌 <b class="c-res">${n(x.bb.upper)}</b>／中線 <b class="num">${n(x.bb.mid)}</b>／下軌 <b class="c-sup">${n(x.bb.lower)}</b>，%B <b class="num">${x.bb.pctB.toFixed(2)}</b>${x.bb.pctB >= 0.8 ? '（接近上緣）' : x.bb.pctB <= 0.2 ? '（接近下緣）' : ''}</p>
<p>型態：<b>${x.pattern ? x.pattern.kind + '（' + (x.pattern.status || '觀察中') + '，頸線 ' + n(x.pattern.neck) + '）' : '無明確 M 頭/W 底'}</b>${x.divergence.length ? '・MACD ' + x.divergence.map(d => d.type).join('、') : ''}</p>
${x.kdExtreme ? `<div class="banner">⚠ ${x.label} KD 極端值警示：K ${x.kd.k.toFixed(1)}（${x.kdExtreme === 'high' ? 'K&gt;95 極端過熱' : 'K&lt;5 極端超賣'}），現價距布林中線 <b class="num">${s(x.distMid)} 點</b>。${x.kdExtreme === 'high' ? '追價風險極高，拉回中線的距離就是潛在回檔空間' : '殺低風險極高，反彈中線的距離就是潛在反彈空間'}；若要動作只用小部位、先寫好停損。⚠ 鈍化風險：強趨勢裡 KD 可以長時間停在極端區（鈍化），極端值不等於馬上反轉，不要單靠它摸頭摸底。此規則已列入回測清單待實驗室驗證。</div>` : ''}</div>`;
    return `<section class="sec" id="mtf-ind"><h2>多週期面板（60 分 vs 日線）</h2>
<div class="sigs">${card(info.h)}${card(info.d)}</div>
<p><b>週期衝突判讀：${info.conflict}</b></p>
<p class="muted">短線劇本看 60 分（KD 過熱/M 頭＝拉回風險），中線劇本看日線（W 底/ABC＝反彈確認條件），與每日決策頁劇本看板同一套價位；60 分含夜盤、日盤 08:45 起算。不同指數（加權/台指期）數值會有差，方向對照為主。不改燈號、不是買賣建議。</p></section>`;
  }


  // 盤整結構：波段低點→首波反彈高點的區間框，現價位置、觸碰次數、收斂/突破判讀
  function consolidationInfo(bars) {
    const e = elliottInfo(bars);
    if (!e) return null;
    const lo = e.origin.p, hi = e.aHigh.p, L = bars[bars.length - 1];
    const pos = (L.c - lo) / Math.max(1, hi - lo) * 100;
    const episodes = test => {
      let cnt = 0, inEp = false, lastI = -99;
      bars.forEach((b, i) => {
        if (i < e.origin.i) return;
        if (test(b)) { if (!inEp && i - lastI > 3) cnt++; inEp = true; lastI = i }
        else inEp = false;
      });
      return cnt;
    };
    const touchHi = episodes(b => b.h >= hi * 0.995);
    const touchLo = episodes(b => b.l <= lo * 1.005);
    const recent = bars.slice(-10);
    const recentRange = Math.max(...recent.map(b => b.h)) - Math.min(...recent.map(b => b.l));
    const rangeRatio = recentRange / Math.max(1, hi - lo);
    const verdict = L.c > hi ? '已突破區間上緣（看量能確認與回測不破）'
      : L.c < lo ? '已跌破區間下緣（盤整失效，轉地獄列車劇本）'
      : pos >= 85 ? '接近區間上緣，突破前先當壓力看'
      : pos >= 70 ? '區間上半部、偏上緣，追價空間有限，靠近上緣先當壓力看'
      : pos <= 15 ? '接近區間下緣，跌破前先當支撐看'
      : pos <= 30 ? '區間下半部、偏下緣，靠近下緣先看支撐守不守'
      : rangeRatio < 0.4 ? '區間內收斂中（近10日振幅不到區間四成），等方向表態'
      : '區間中段震盪，上下緣之間來回，靠近邊緣再動作';
    return { lo, hi, loT: e.origin.t, hiT: e.aHigh.t, close: L.c, date: L.t, pos,
             width: hi - lo, widthPct: (hi / lo - 1) * 100, touchHi, touchLo,
             recentRange, rangeRatio, verdict };
  }
  function consolidationSection(ind) {
    const c = consolidationInfo(ind.bars);
    if (!c) return '';
    return `<section class="sec" id="consol-ind"><h2>盤整結構（區間框）</h2>
<p>區間：波段低點 <b class="c-sup" style="font-size:18px">${n(c.lo)}</b>（${c.loT}）→ 首波反彈高點 <b class="c-res" style="font-size:18px">${n(c.hi)}</b>（${c.hiT}），
寬 <b class="num">${n(c.width)}</b> 點（<b class="num">${c.widthPct.toFixed(1)}%</b>）。
現價 <b class="num">${n(c.close)}</b> 在區間 <b class="num" style="font-size:18px">${c.pos.toFixed(0)}%</b> 位置（0%＝下緣、100%＝上緣）；
上緣觸碰 <b class="num">${c.touchHi}</b> 次、下緣觸碰 <b class="num">${c.touchLo}</b> 次（相隔 3 根以上才算新的一次）；
近 10 日振幅 <b class="num">${n(c.recentRange)}</b> 點（區間的 ${(c.rangeRatio * 100).toFixed(0)}%）。</p>
<div class="meter" style="height:16px"><i style="width:${Math.max(0, Math.min(100, c.pos))}%;background:#f5c518"></i></div>
<p class="muted">左＝下緣 ${n(c.lo)}，右＝上緣 ${n(c.hi)}，黃條長度＝現價位置。</p>
<p><b>判讀：${c.verdict}。</b>區間內追價容易被來回洗，靠近上下緣、用劇本看板的觸發/失效價決定動作；突破/跌破要看量價確認（上方量價區）。不改燈號、不是買賣建議。</p></section>`;
  }

  // ---------- 亞當理論（Adam Theory, J. Welles Wilder）第二次反射 ----------
  // 把過去一段走勢以目前價格為軸心，水平＋垂直翻轉投影到未來：
  // 未來第 j 根的投影價 = 2×現價 − 過去第 j 根的收盤價。
  // 起點自動判斷：近 5 日趨勢向上取最近確認波段低點、向下取最近確認波段高點
  // （段長至少 8 根、至多 60 根，太短投影沒意義、太長會把圖撐爆），可手動改日期。
  // 這只是鏡射推測，沒有統計保證，不是買賣建議。
  function adamInfo(bars) {
    const lastI = bars.length - 1, L = bars[lastI];
    if (!L || bars.length < 30) return null;
    let startI = -1, auto = true, swingType = '';
    if (adam.start) {
      startI = bars.findIndex(b => b.t >= adam.start);
      if (startI >= 0 && lastI - startI >= 3 && lastI - startI <= 120) auto = false;
      else startI = -1;
    }
    if (startI < 0) {
      auto = true;
      const upTrend = L.c >= bars[lastI - 5].c;
      const alt = swingPoints(bars).filter(s => lastI - s.i >= 8 && lastI - s.i <= 60);
      const pick = [...alt].reverse().find(s => s.type === (upTrend ? 'L' : 'H')) || alt[alt.length - 1];
      if (!pick) return null;
      startI = pick.i; swingType = pick.type;
    }
    const len = lastI - startI, C = L.c;
    const proj = [];
    for (let j = 1; j <= len; j++) proj.push({ j, srcT: bars[lastI - j].t, p: 2 * C - bars[lastI - j].c });
    const end = proj[proj.length - 1];
    const dirUp = end.p >= C;
    const extreme = proj.reduce((a, x) => (dirUp ? x.p > a.p : x.p < a.p) ? x : a, proj[0]);
    return { startI, startT: bars[startI].t, startBar: bars[startI], auto, swingType,
             len, close: C, date: L.t, proj, end, extreme, dirUp,
             endDate: addWeekdays(L.t, len), extremeDate: addWeekdays(L.t, extreme.j) };
  }
  function adamSection(ind) {
    const a = adamInfo(ind.bars);
    if (!a) return '';
    const dirTxt = a.dirUp ? '向上' : '向下';
    const dirCls = a.dirUp ? 'c-res' : 'c-sup';
    const startDesc = a.auto
      ? `自動判斷：近 5 日趨勢${a.swingType === 'L' ? '向上，取最近確認波段低點' : '向下，取最近確認波段高點'} <b class="c-info">${a.startT}</b>（當日${a.swingType === 'L' ? '低' : '高'} <b class="num">${n(a.swingType === 'L' ? a.startBar.l : a.startBar.h)}</b>、收 <b class="num">${n(a.startBar.c)}</b>）`
      : `手動指定起點 <b class="c-info">${a.startT}</b>（當日收 <b class="num">${n(a.startBar.c)}</b>）`;
    return `<section class="sec" id="adam-ind"><h2>亞當理論・第二次反射投影</h2>
<p>亞當理論（J. Welles Wilder）的做法：把過去一段走勢<b>以目前價格為軸心，水平＋垂直翻轉</b>，鏡射投影到未來，
假設「市場會重演剛走完的這段路，只是方向反過來」。投影公式：<b>未來第 j 根投影價 ＝ 2×現價 − 過去第 j 根收盤價</b>。</p>
<p>${startDesc}，回望 <b class="num">${a.len}</b> 根日 K；現價 <b class="num">${n(a.close)}</b>（${a.date}）。
投影方向<b class="${dirCls}">${dirTxt}</b>：投影極值（目標價）<b class="${dirCls}" style="font-size:20px">${n(a.extreme.p)}</b>
（約 <b class="c-info">${a.extremeDate}</b>，距現價 <b class="${dirCls}">${s(a.extreme.p - a.close)}</b> 點，鏡射自 ${a.extreme.srcT} 收盤）；
投影終點約 <b class="c-info">${a.endDate}</b>、<b class="num">${n(a.end.p)}</b>（鏡射自起點日收盤 ${n(a.startBar.c)}：2×${n(a.close)} − ${n(a.startBar.c)} ＝ ${n(a.end.p)}）。</p>
<div class="lvgrid">
<div class="lv ${a.dirUp ? 'res' : 'sup'}"><div class="lv-name">投影目標價（極值）</div><div class="lv-price ${dirCls}">${n(a.extreme.p)}</div><div class="lv-dist ${dirCls}">距現價 ${s(a.extreme.p - a.close)} 點（${s((a.extreme.p / a.close - 1) * 100, 1)}%）</div><div class="lv-basis">約 ${a.extremeDate}（未來第 ${a.extreme.j} 根，日期只跳週末估算、未扣台股假日）</div></div>
<div class="lv neck"><div class="lv-name">投影終點</div><div class="lv-price c-neck">${n(a.end.p)}</div><div class="lv-dist ${a.end.p >= a.close ? 'c-res' : 'c-sup'}">距現價 ${s(a.end.p - a.close)} 點</div><div class="lv-basis">約 ${a.endDate}（未來第 ${a.len} 根）・方向${dirTxt}</div></div>
<div class="lv pat"><div class="lv-name">反射起點${a.auto ? '（自動）' : '（手動）'}</div><div class="lv-price c-info">${a.startT.slice(5)}</div><div class="lv-basis">${a.startT} 收 ${n(a.startBar.c)}・回望 ${a.len} 根・現價 ${n(a.close)}</div></div>
</div>
<form class="form" id="adamForm"><div class="g3">
<label>反射起點日期（留空＝自動）<input id="adamStart" type="date" max="${a.date}" value="${esc(adam.start)}"></label>
</div>
<div class="seg"><button type="submit" class="pri">套用起點</button><button type="button" id="adamAuto">回復自動判斷</button>
<span class="muted">圖上橘色虛線就是投影（顏色可在上方改色面板調整），開關在上方「亞當理論」。設定存在這台裝置。</span></div></form>
<ul class="cmp-why">
<li><b>限制：</b>第二次反射只是把過去走勢鏡射到未來，<b>沒有統計保證</b>，市場不會照鏡子走；起點選哪裡，投影就完全不同，換一個起點目標價差很多。</li>
<li><b>怎麼用比較合理：</b>把投影目標當「如果走勢重演，大概會到哪」的參考價位，配合通道、關鍵價位、布林等一起看；投影方向與其他指標矛盾時，不要只信鏡射。</li>
<li>日 K 是近月合約拼接，換月跳空會讓鏡射失真。這不是買賣建議，也不改法人選擇權燈號。</li>
</ul></section>`;
  }

  // ---------- 畫面 ----------
  async function render(el) {
    const needM = !['D', 'W', 'M'].includes(st.tf);
    if (!cacheD.d && cacheD.d !== false) { el.innerHTML = '<p class="empty">載入 K 線中…</p>'; await load('d') }
    if (needM && !cacheD.m5 && cacheD.m5 !== false) { el.innerHTML = '<p class="empty">載入分 K 中…</p>'; await load('m5') }
    if (!needM && !cacheD.m5 && cacheD.m5 !== false) await load('m5'); // 多週期/4小時/Abby卡都要60分資料
    if (!cacheD.stocks) { try { cacheD.stocks = await getJSON('data/stocks.json?t=' + Math.floor(Date.now() / 600000), 8000) } catch (e) { cacheD.stocks = false } }
    if (!cacheD.multi) { try { cacheD.multi = await getJSON('data/multik.json?t=' + Math.floor(Date.now() / 600000), 8000) } catch (e) { cacheD.multi = false } }
    if (S.route !== 'kline') return; // 載入期間切走就不要寫進新頁面
    const all = bars();
    if (!all.length) {
      el.innerHTML = `<p class="empty">${needM ? '分 K 資料還沒準備好（每天盤後從期交所每筆成交資料產生，第一次要等排程跑完）。' : '沒有 K 線資料'}</p>`
        + `<section class="sec" id="k-settings"><h2>設定：週期・均線・指標開關・關鍵價位・顏色</h2><p class="muted"><b>作用範圍：</b>這裡是台指期判讀卡的開關；指數清單點進詳情後，詳情主圖有自己的指標開關，兩邊互不影響（例外：「組合測試1」會同時改兩邊開關，再按一次回復）。</p>${head()}</section>`; bind(el); return;
    }
    const C = all.map(b => b.c), mas = {}; for (const p of MAS) mas[p] = Calc.sma(C, p);
    const cost = Calc.vwap(all, 20);
    const maxOff = Math.max(0, all.length - st.n); st.off = Math.min(st.off, maxOff);
    const e = all.length - st.off, s0 = Math.max(0, e - st.n), k = all.slice(s0, e), L = all[all.length - 1];
    const lastMA = p => mas[p][mas[p].length - 1], c20 = cost[cost.length - 1];
    const on = st.ma.filter(p => lastMA(p) != null);
    const ind = indicators(dailyBars());
    const above = on.filter(p => L.c >= lastMA(p));
    const order = on.slice().sort((a, b) => a - b).map(lastMA);
    const bull = order.length > 1 && order.every((v, i) => !i || order[i - 1] >= v), bear = order.length > 1 && order.every((v, i) => !i || order[i - 1] <= v);

    // 排版（2026-12-21 使用者要求）：台指期主圖已移除（與指數清單台指期詳情重複，拉條縮放/往前看已加進全部清單標的詳情）；下方保留判讀卡與設定
    const page = `
<section class="hero"><h1>${n(L.c)}，站上 ${above.length}／${on.length} 條均線${bull ? '，<span class="r">多頭排列</span>' : bear ? '，<span class="g">空頭排列</span>' : ''}</h1>
<p>${c20 != null ? `最近 20 ${unit()}的平均成本約 <b>${n(c20)}</b>，現價${L.c >= c20 ? '在上面，這段期間進場的人多數賺錢' : '在下面，這段期間進場的人多數被套'}（${s(L.c - c20)} 點）。` : ''}</p></section>
<section class="sec" id="k-settings"><h2>設定：週期・均線・指標開關・關鍵價位・顏色</h2><p class="muted"><b>作用範圍：</b>這裡是台指期判讀卡的開關；指數清單點進詳情後，詳情主圖有自己的指標開關，兩邊互不影響（例外：「組合測試1」會同時改兩邊開關，再按一次回復）。</p>
${head(ind)}
</section>
<div class="kpis">
${on.map(p => kpi('k-ma2', `${FIB_MAS.includes(p) ? '斐波那契 ' : ''}${p} ${unit()}均線${p===55?'（多空）':p===89?'（大方向）':''}`, n(lastMA(p)), L.c >= lastMA(p) ? `價格在上面（${s(L.c - lastMA(p))}）` : `價格在下面（${s(L.c - lastMA(p))}）`, cls(L.c - lastMA(p)))).join('')}
${c20 != null ? kpi('k-cost2', `20 ${unit()}平均成本`, n(c20), `現價 ${s(L.c - c20)} 點`, cls(L.c - c20)) : ''}
</div>
${chengSection(ind)}
${chengDeepSection(ind)}
${deductImpactSection(ind)}
${patternSection(ind)}
${frankSection(ind)}
${candleSection(ind)}
${bbSection(ind)}
${qqqSection(ind)}
${maDispSection(ind)}
${snrSection(ind)}
${haiyiSection(ind)}
${htfSection()}
${chenSection()}
${yunoSection()}
${trader618Section()}
${longwuSection()}
${channelSection(ind)}
${adamSection(ind)}
${elliottSection(ind)}
${volCfg.on || volCfg.macdOn ? volMacdSection(ind) : ''}
${volCfg.mtfOn ? mtfSection(ind) : ''}
${hs4Section(ind)}
${turnSection(ind)}
${abbySection(ind)}
${consolidationSection(ind)}
<section class="sec"><h2>均線、成本線怎麼看</h2><ul class="cmp-why">
<li><b>均線</b>＝最近 N 根 K 棒收盤價的平均。5、10 看短線，20、60 看波段（約一個月、一季），120、240 看長線（半年、一年，日 K 時又叫半年線、年線）。</li>
<li>價格在均線上面＝這段期間買的人大多賺錢；短天期均線由下往上穿過長天期叫<b>黃金交叉</b>，反過來叫<b>死亡交叉</b>。</li>
<li>均線由短到長、由上往下排（5 &gt; 10 &gt; 20 &gt; 60…）叫<b>多頭排列</b>，趨勢向上；反過來是<b>空頭排列</b>。</li>
<li><b>20 成本線</b>：最近 20 根 K 棒「每根的平均價 × 成交量」加總再除以總量，也就是用成交量加權的平均價（VWAP），可以想成<b>這段期間進場的人平均買在哪</b>。和 20 均線的差別是：均線每根一樣重，成本線<b>量大的那幾根算比較重</b>，所以更接近真實的平均持有成本。現價在成本上面，賣壓通常較小；跌破成本，反彈到成本附近常有解套賣壓。</li>
</ul></section>${srcNote()}`;
    // 報價更新只改有變的文字，不整頁重建（停著不動時區塊不可自己移動，見 steady.js）；真的重建才重新綁按鈕
    if (window.Steady ? Steady.paint(el, page) : (el.innerHTML = page, true)) bind(el);
    Store.load('plans').then(plans => draw($('kc2'), k, s0, mas, cost, plans.filter(p => p.show), ind)).catch(() => draw($('kc2'), k, s0, mas, cost, [], ind));
  }
  function head(ind) {
    const needM = !['D', 'W', 'M'].includes(st.tf);
    const eff = ind ? effLevels(ind) : null, auto = eff?.auto;
    const lvCard = (cls, name, price, priceCls, dist, basis) => price == null ? '' :
      `<div class="lv ${cls}"><div class="lv-name">${name}</div><div class="lv-price ${priceCls}">${n(price)}</div>`
      + (dist != null ? `<div class="lv-dist ${dist >= 0 ? 'c-res' : 'c-sup'}">距現價 ${s(dist)} 點（${s(dist / auto.close * 100, 1)}%）</div>` : '')
      + `<div class="lv-basis">${basis}</div></div>`;
    const P = auto?.pattern;
    const patCard = !auto ? '' : P
      ? `<div class="lv pat" style="grid-column:1/-1"><div class="lv-name">${P.kind}・${P.status || '觀察中'}</div>`
        + `<div class="kvrow"><span>頸線 <b class="c-neck" style="font-size:20px">${n(P.neck)}</b></span>`
        + (P.target ? `<span>測量目標 <b class="c-tgt" style="font-size:20px">${n(P.target)}</b></span>` : '')
        + (P.invalid ? `<span>失效 <b class="c-inv" style="font-size:20px">${n(P.invalid)}</b></span>` : '') + `</div>`
        + `<div class="lv-basis">${P.basis}</div></div>`
      : `<div class="lv pat" style="grid-column:1/-1"><div class="lv-name">型態</div><div class="lv-basis">目前無明確頭肩／雙頂雙底型態，不硬湊。</div></div>`;
    const autoCards = auto ? `<div class="lvgrid">`
      + lvCard('res', '最近壓力', auto.resistance?.p, 'c-res', auto.resistance?.dist,
          auto.resistance ? `${auto.resistance.label}<br>${auto.resistance.basis}` : '')
      + lvCard('sup', '最近支撐', auto.support?.p, 'c-sup', auto.support?.dist,
          auto.support ? `${auto.support.label}<br>${auto.support.basis}` : '')
      + lvCard('neck', `頸線${eff.src.neck === '自動判斷' ? '候選' : ''}（${eff.src.neck}）`, eff.neck, 'c-neck',
          eff.neck ? eff.neck - auto.close : null, auto.neckCand?.basis || '')
      + patCard + `</div>`
      + `<p class="muted">${pat.levels ? '圖上虛線顯示中' : '關鍵價位開關關閉中，開啟上方「關鍵價位」看虛線'}；完整清單在下方型態指標區。參考價位，不是買賣建議。</p>`
      : '<p class="muted">自動判斷載入中…</p>';
    return `<div class="seg">${TF.map(([v, t]) => `<button data-tf="${v}" class="${v === st.tf ? 'on' : ''}">${t}</button>`).join('')}
${needM ? `<button data-night class="${st.night ? 'on' : ''}">夜盤：${st.night ? '顯示中' : '不顯示'}</button>` : ''}</div>
<div class="seg"><span class="muted">顯示</span>${[60, 120, 240].map(v => `<button data-kn="${v}" class="${v === st.n ? 'on' : ''}">${v} 根</button>`).join('')}</div>
<div class="seg"><span class="muted">均線</span>${[5,10,20,60,120,240].map(p => `<button data-ma="${p}" class="${st.ma.includes(p) ? 'on' : ''}" style="border-left:4px solid ${COL['ma' + p]}">${p}</button>`).join('')}
<button data-cost class="${st.cost ? 'on' : ''}" style="border-left:4px solid ${COL.cost}">20 成本</button><button data-x="k-cost2" aria-label="成本線說明">？</button><button data-clear-row="ma" aria-label="清除均線行選擇">清除</button></div>
<div class="seg"><span class="muted">高🎡斐波那契均線</span>${FIB_MAS.map(p => `<button data-ma="${p}" class="${st.ma.includes(p) ? 'on' : ''}" style="border-left:4px solid ${COL['ma' + p]}" aria-label="斐波那契 ${p} 日均線">${p}${p===55?' 多空':p===89?' 大方向':''}</button>`).join('')}<span class="muted">55 站上偏多／跌破偏空，89 是大方向與壓力</span><button data-clear-row="fib" aria-label="清除斐波那契均線行選擇">清除</button></div>
<div class="seg"><span class="muted">型態指標（日 K）</span>
<button data-pat="cloud" class="${pat.cloud ? 'on' : ''}" style="border-left:4px solid ${COL.spanA}">一目均衡雲帶</button>
<button data-pat="ma50200" class="${pat.ma50200 ? 'on' : ''}" style="border-left:4px solid ${COL.ma50}">50/200 日線</button>
<button data-pat="cheng" class="${pat.cheng ? 'on' : ''}" style="border-left:4px solid ${COL.ma87}">87/284 神奇均線</button>
<button data-pat="pagoda" class="${pat.pagoda ? 'on' : ''}" style="border-left:4px solid ${COL.pagoda}">寶塔線</button>
<button data-pat="ma43" class="${pat.ma43 ? 'on' : ''}" style="border-left:4px solid ${COL.ma43m}">43月線</button>
<button data-pat="ma43d" class="${pat.ma43d ? 'on' : ''}" style="border-left:4px solid ${COL.ma43d}">43MA生命線</button>
<button data-pat="levels" class="${pat.levels ? 'on' : ''}" style="border-left:4px solid ${COL.neck}">關鍵價位</button>
<button data-pat="candle" class="${pat.candle ? 'on' : ''}" style="border-left:4px solid ${COL.candlePat}">K棒型態</button>
<button data-bb-on class="${bb.on ? 'on' : ''}" style="border-left:4px solid ${COL.bbUpper}">布林通道</button>
<button data-qqq-on class="${qqqCfg.on ? 'on' : ''}" style="border-left:4px solid ${COL.ma100}">均線組</button>
<button data-qqq-zones class="${qqqCfg.zones ? 'on' : ''}" style="border-left:4px solid ${COL.srRes}">壓力區色帶</button>
<button data-qqq-trend class="${qqqCfg.trend ? 'on' : ''}" style="border-left:4px solid ${COL.trendDown}">趨勢線</button>
<button data-chan-on class="${chan.on ? 'on' : ''}" style="border-left:4px solid ${COL.chanDown}">上升／下降通道</button>
<button data-adam-on class="${adam.on ? 'on' : ''}" style="border-left:4px solid ${COL.adam}">亞當理論</button>
<button data-elliott-on class="${elliott.on ? 'on' : ''}" style="border-left:4px solid ${COL.elliottC}">艾略特ABC</button>
<button data-vol-on class="${volCfg.on ? 'on' : ''}" style="border-left:4px solid ${COL.volAmt}">量價確認</button>
<button data-macd-on class="${volCfg.macdOn ? 'on' : ''}" style="border-left:4px solid ${COL.macdDif}">MACD</button>
<button data-mtf-on class="${volCfg.mtfOn ? 'on' : ''}" style="border-left:4px solid ${COL.volRatio}">多週期</button>
<button data-pat="lucas" class="${pat.lucas ? 'on' : ''}" style="border-left:4px solid ${COL.lucas}">魯卡斯窗</button>
<button data-pat="retrace" class="${pat.retrace ? 'on' : ''}" style="border-left:4px solid ${COL.retrace}">回檔線</button>
<button data-pat="gaps" class="${pat.gaps ? 'on' : ''}" style="border-left:4px solid ${COL.gapUp}">缺口</button>
<button data-pat="hsWatch" class="${pat.hsWatch ? 'on' : ''}" style="border-left:4px solid ${COL.rightShoulder}">右肩觀察</button>
<button data-x="k-pattern" aria-label="型態指標說明">？</button><button data-clear-row="pat" aria-label="清除型態指標行選擇">清除</button></div>
<div class="lvbox" id="k-key-levels">
<h2 style="font-weight:800;font-size:18px;color:#fff;margin:0 0 8px">關鍵價位（自動判斷）${auto ? `　<span class="muted" style="font-weight:400">現價 <b class="num">${n(auto.close)}</b>（${auto.date}）</span>` : ''}</h2>
${autoCards}
<div class="seg">
<label>手動覆寫頸線 <input id="quickNeck" type="text" inputmode="decimal" placeholder="${eff?.neck ? '自動 ' + Math.round(eff.neck) : '例如 39300'}" value="${esc(cleanPrice(pat.neck))}" style="width:110px;font-size:16px;padding:7px 9px;background:#151012;border:1px solid var(--line);border-radius:8px;color:var(--ink)"></label>
<button data-quick-neck class="pri">手動覆寫</button>
${pat.left || pat.head || pat.neck ? '<button data-auto-reset>回復自動判斷</button>' : ''}
<span class="muted">不用自己判斷，留空就是自動；想改再填，填了以手動為準。</span></div></div>
<details id="colPanel" ${colOpen ? 'open' : ''} style="margin:8px 0;border:2px solid var(--yel);border-radius:10px;background:#241d12;padding:0 10px 10px">
<summary style="cursor:pointer;padding:12px 2px;font-size:16px;font-weight:700">指標顏色（點色塊改色）<span style="margin-left:8px;vertical-align:middle">${['ma5', 'ma10', 'ma20', 'ma60', 'bbUpper', 'chanDown', 'up', 'down'].map(k => `<span style="display:inline-block;width:14px;height:14px;border-radius:50%;background:${COL[k]};margin-right:3px"></span>`).join('')}</span></summary>
<p class="muted" style="margin:0 0 8px">每個指標預設顏色都不同。點任一色塊選新顏色，圖上即時變色，自動存在這台裝置。</p>
<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(128px,1fr));gap:6px;margin:8px 0">
${COL_ITEMS.map(([k, t]) => `<label style="display:flex;align-items:center;gap:8px;background:#2a2124;border:1px solid var(--line);border-radius:8px;padding:6px 8px;font-size:13px;min-height:40px"><input type="color" data-col="${k}" value="${COL[k]}" aria-label="${t}顏色" style="width:38px;height:30px;padding:0;border:none;background:none;flex:none;cursor:pointer">${t}</label>`).join('')}
</div>
<div class="seg"><button data-col-reset>回復預設顏色</button><span class="muted">改了即時重繪，下次開啟保留。</span></div>
</details>`;
  }
  function bind(el) {
    const re = () => { sv('txo.k2', st); render(el) };
    el.querySelectorAll('[data-tf]').forEach(b => b.onclick = () => { st.tf = b.dataset.tf; st.off = 0; re() });
    el.querySelectorAll('[data-kn]').forEach(b => b.onclick = () => { st.n = +b.dataset.kn; st.off = 0; re() });
    el.querySelectorAll('[data-ma]').forEach(b => b.onclick = () => { const p = +b.dataset.ma; st.ma = st.ma.includes(p) ? st.ma.filter(x => x !== p) : [...st.ma, p].sort((a, b) => a - b); re() });
    el.querySelector('[data-cost]')?.addEventListener('click', () => { st.cost = !st.cost; re() });
    el.querySelector('[data-night]')?.addEventListener('click', () => { st.night = !st.night; st.off = 0; re() });
    el.querySelectorAll('[data-clear-row]').forEach(b => b.onclick = () => {
      const row = b.dataset.clearRow;
      if (row === 'ma') { st.ma = st.ma.filter(p => ![5,10,20,60,120,240].includes(p)); st.cost = false; sv('txo.k2', st) }
      else if (row === 'fib') { st.ma = st.ma.filter(p => !FIB_MAS.includes(p)); sv('txo.k2', st) }
      else if (row === 'pat') {
        for (const k of ['cloud','ma50200','cheng','pagoda','ma43','ma43d','levels','candle','lucas','retrace','gaps','hsWatch']) pat[k] = false;
        bb.on = false; qqqCfg.on = qqqCfg.zones = qqqCfg.trend = false; chan.on = false; adam.on = false; elliott.on = false;
        volCfg.on = volCfg.macdOn = volCfg.mtfOn = false;
        sv('txo.pattern.v1', pat); sv('txo.bollinger.v1', bb); sv('txo.qqqma.v1', qqqCfg); sv('txo.channel.v1', chan);
        sv('txo.adam.v1', adam); sv('txo.elliott.v1', elliott); sv('txo.volmacd.v1', volCfg);
      }
      render(el);
    });
    el.querySelectorAll('[data-pat]').forEach(b => b.onclick = () => { pat[b.dataset.pat] = !pat[b.dataset.pat]; sv('txo.pattern.v1', pat); render(el) });
    el.querySelector('#colPanel')?.addEventListener('toggle', e => { colOpen = e.target.open });
    el.querySelectorAll('[data-col]').forEach(inp => {
      inp.addEventListener('input', () => {
        COL[inp.dataset.col] = inp.value; sv('txo.colors.v2', COL);
        if (drawCtx) draw(drawCtx.box, drawCtx.k, drawCtx.s0, drawCtx.mas, drawCtx.cost, drawCtx.plans, drawCtx.ind);
      });
      inp.addEventListener('change', () => render(el));   // 選完色重繪按鈕邊框與文字顏色
    });
    el.querySelector('[data-col-reset]')?.addEventListener('click', () => {
      COL = { ...COL_DEF }; sv('txo.colors.v2', COL); colOpen = true; render(el);
    });
    const quickNeck = el.querySelector('#quickNeck');
    const saveQuickNeck = () => {
      const v = cleanPrice(quickNeck?.value);
      if (!v || !(+v > 0)) { quickNeck?.focus(); if (quickNeck) quickNeck.style.borderColor = 'var(--red)'; return }
      pat.neck = v; pat.levels = true; sv('txo.pattern.v1', pat); render(el);
    };
    el.querySelector('[data-quick-neck]')?.addEventListener('click', saveQuickNeck);
    quickNeck?.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); saveQuickNeck() } });
    const pf = el.querySelector('#patForm');
    if (pf) pf.onsubmit = e => {
      e.preventDefault();
      pat.left = cleanPrice(el.querySelector('#patLeft').value); pat.head = cleanPrice(el.querySelector('#patHead').value);
      pat.neck = cleanPrice(el.querySelector('#patNeck').value); pat.fibStart = el.querySelector('#patFib').value;
      if (pat.left || pat.head || pat.neck) pat.levels = true;   // 存了價位就自動開啟顯示，避免存了卻看不到
      sv('txo.pattern.v1', pat); render(el);
    };
    const autoReset = () => { pat.left = pat.head = pat.neck = ''; pat.levels = true; sv('txo.pattern.v1', pat); render(el) };
    el.querySelector('#patClear')?.addEventListener('click', autoReset);
    el.querySelector('[data-auto-reset]')?.addEventListener('click', autoReset);
    el.querySelector('[data-bb-on]')?.addEventListener('click', () => { bb.on = !bb.on; sv('txo.bollinger.v1', bb); render(el) });
    const bf = el.querySelector('#bbForm');
    if (bf) bf.onsubmit = e => {
      e.preventDefault();
      bb.period = Math.max(2, Math.min(240, Math.round(+el.querySelector('#bbPeriod').value) || 20));
      bb.mult = Math.max(0.1, Math.min(5, +el.querySelector('#bbMult').value || 2));
      bb.on = true; sv('txo.bollinger.v1', bb); render(el);
    };
    el.querySelector('#bbReset')?.addEventListener('click', () => { bb = { ...bb, on: true, period: 20, mult: 2 }; sv('txo.bollinger.v1', bb); render(el) });

    el.querySelector('[data-qqq-on]')?.addEventListener('click', () => { qqqCfg.on = !qqqCfg.on; sv('txo.qqqma.v1', qqqCfg); render(el) });
    el.querySelector('[data-qqq-zones]')?.addEventListener('click', () => { qqqCfg.zones = !qqqCfg.zones; sv('txo.qqqma.v1', qqqCfg); render(el) });
    el.querySelector('[data-qqq-trend]')?.addEventListener('click', () => { qqqCfg.trend = !qqqCfg.trend; sv('txo.qqqma.v1', qqqCfg); render(el) });
    const qf = el.querySelector('#qqqForm');
    if (qf) qf.onsubmit = e => {
      e.preventDefault();
      qqqCfg.p = [0,1,2,3].map(j => Math.max(2, Math.min(400, Math.round(+el.querySelector('#qqqP'+j).value) || [20,50,100,200][j])));
      qqqCfg.on = true; sv('txo.qqqma.v1', qqqCfg); render(el);
    };
    el.querySelector('#qqqReset')?.addEventListener('click', () => { qqqCfg.p = [20,50,100,200]; qqqCfg.on = true; sv('txo.qqqma.v1', qqqCfg); render(el) });
    el.querySelector('#qqqFib')?.addEventListener('click', () => { qqqCfg.p = [13,34,55,89]; qqqCfg.on = true; sv('txo.qqqma.v1', qqqCfg); render(el) });
    el.querySelector('#qqqTrendAuto')?.addEventListener('click', () => { qqqCfg.a = qqqCfg.b = null; qqqCfg.trend = true; sv('txo.qqqma.v1', qqqCfg); render(el) });
    el.querySelector('#qqqEdit')?.addEventListener('click', () => {
      qqqCfg.edit = !qqqCfg.edit; qqqCfg.trend = true;
      if (qqqCfg.edit && !qqqCfg.a) { const tr = trendInfo(dailyBars()); if (tr) { qqqCfg.a = { t: tr.a.t, p: tr.a.p }; qqqCfg.b = { t: tr.b.t, p: tr.b.p } } }
      sv('txo.qqqma.v1', qqqCfg); render(el);
    });
    const hf = el.querySelector('#haiyiForm');
    if (hf) hf.onsubmit = e => { e.preventDefault();
      haiyiCfg = { weight: Math.max(1, Math.min(80, +el.querySelector('#haiyiWeight').value || 44.02)),
                   weightDate: el.querySelector('#haiyiWeightDate').value || '2026-11-30' };
      sv('txo.haiyi.v1', haiyiCfg); render(el); };
    el.querySelector('[data-chan-on]')?.addEventListener('click', () => { chan.on = !chan.on; sv('txo.channel.v1', chan); render(el) });
    el.querySelectorAll('[data-chan-auto]').forEach(b => b.onclick = () => {
      const ac = autoChannel(dailyBars(), b.dataset.chanAuto);
      chan = { ...chan, on: true, mode: ac.mode, a: ac.a, b: ac.b, offset: ac.offset };
      sv('txo.channel.v1', chan); render(el);
    });
    el.querySelector('[data-chan-edit]')?.addEventListener('click', () => { chan.edit = !chan.edit; chan.on = true; sv('txo.channel.v1', chan); render(el) });
    el.querySelector('[data-chan-cap]')?.addEventListener('click', () => { chan.capOn = chan.capOn === false; chan.on = true; sv('txo.channel.v1', chan); render(el) });
    const cf = el.querySelector('#chanForm');
    if (cf) cf.onsubmit = e => {
      e.preventDefault();
      const bars = dailyBars(), at = el.querySelector('#chanAt').value, bt = el.querySelector('#chanBt').value;
      const ap = +el.querySelector('#chanAp').value, slope = +el.querySelector('#chanSlope').value;
      const width = Math.max(10, +el.querySelector('#chanWidth').value || 10);
      const ai = chanIdx(bars, at), bi = chanIdx(bars, bt);
      // 斜率欄位與錨點 B 價位連動：以斜率為準換算 B（使用者改哪個都一致）
      const bp = Math.round(ap + slope * Math.max(1, bi - ai));
      chan = { ...chan, on: true, a: { t: at, p: ap }, b: { t: bt, p: bp },
               offset: (chan.offset < 0 ? -width : width), mode: slope >= 0 ? 'up' : 'down',
               capPct: Math.max(1, Math.min(50, +el.querySelector('#chanCapPct')?.value || 12)) };
      sv('txo.channel.v1', chan); render(el);
    };
    el.querySelector('[data-adam-on]')?.addEventListener('click', () => { adam.on = !adam.on; sv('txo.adam.v1', adam); render(el) });
    const af = el.querySelector('#adamForm');
    if (af) af.onsubmit = e => {
      e.preventDefault();
      adam.start = el.querySelector('#adamStart').value; adam.on = true;
      sv('txo.adam.v1', adam); render(el);
    };
    el.querySelector('#adamAuto')?.addEventListener('click', () => { adam.start = ''; adam.on = true; sv('txo.adam.v1', adam); render(el) });
    el.querySelector('[data-elliott-on]')?.addEventListener('click', () => { elliott.on = !elliott.on; sv('txo.elliott.v1', elliott); render(el) });
    const ef = el.querySelector('#elliottForm');
    if (ef) ef.onsubmit = e => {
      e.preventDefault();
      elliott = { ...elliott, on: true,
        aDays: Math.max(1, Math.min(60, Math.round(+el.querySelector('#ellADays').value) || 4)),
        bDays: Math.max(1, Math.min(60, Math.round(+el.querySelector('#ellBDays').value) || 8)),
        cDays: Math.max(1, Math.min(90, Math.round(+el.querySelector('#ellCDays').value) || 12)),
        cRatio: Math.max(0.382, Math.min(2.618, +el.querySelector('#ellCRatio').value || 1.382)) };
      sv('txo.elliott.v1', elliott); render(el);
    };
    el.querySelector('#elliottReset')?.addEventListener('click', () => {
      elliott = { on: true, aDays: 4, bDays: 8, cDays: 12, cRatio: 1.382 };
      sv('txo.elliott.v1', elliott); render(el);
    });
    const lf = el.querySelector('#lucasForm');
    if (lf) lf.onsubmit = e => { e.preventDefault(); pat.lucasStart = el.querySelector('#lucasStart').value; pat.lucas = true; sv('txo.pattern.v1', pat); render(el) };
    el.querySelector('#lucasAuto')?.addEventListener('click', () => { pat.lucasStart = ''; pat.lucas = true; sv('txo.pattern.v1', pat); render(el) });
    el.querySelector('[data-vol-on]')?.addEventListener('click', () => { volCfg.on = !volCfg.on; sv('txo.volmacd.v1', volCfg); render(el) });
    el.querySelector('[data-macd-on]')?.addEventListener('click', () => { volCfg.macdOn = !volCfg.macdOn; sv('txo.volmacd.v1', volCfg); render(el) });
    el.querySelector('[data-mtf-on]')?.addEventListener('click', () => { volCfg.mtfOn = !volCfg.mtfOn; sv('txo.volmacd.v1', volCfg); render(el) });
    const vf = el.querySelector('#volForm');
    if (vf) vf.onsubmit = e => {
      e.preventDefault();
      volCfg = { ...volCfg, on: true,
        ratio: Math.max(0.5, Math.min(3, +el.querySelector('#volRatio').value || 1.5)),
        amtYi: Math.max(0, +el.querySelector('#volAmtYi').value || 0) };
      sv('txo.volmacd.v1', volCfg); render(el);
    };
    const yf = el.querySelector('#yunoForm');
    if (yf) yf.onsubmit = e => { e.preventDefault();
      const num = (id, d) => { const v = Math.round(+el.querySelector(id).value); return v > 0 ? v : d; };
      yunoCfg = { wave3Start: num('#yunoWave3Start', YUNO_DEF.wave3Start), w3Lo: num('#yunoW3Lo', YUNO_DEF.w3Lo),
        confirm: num('#yunoConfirm', YUNO_DEF.confirm), w4Lo: num('#yunoW4Lo', YUNO_DEF.w4Lo),
        targetLo: num('#yunoTargetLo', YUNO_DEF.targetLo), targetHi: num('#yunoTargetHi', YUNO_DEF.targetHi),
        sup1: num('#yunoSup1', YUNO_DEF.sup1), sup3: num('#yunoSup3', YUNO_DEF.sup3), res1: num('#yunoRes1', YUNO_DEF.res1) };
      sv('txo.yuno.v1', yunoCfg); render(el); };
    el.querySelector('#yunoReset')?.addEventListener('click', () => { yunoCfg = { ...YUNO_DEF }; sv('txo.yuno.v1', yunoCfg); render(el) });
    const lwf = el.querySelector('#longwuForm');
    if (lwf) lwf.onsubmit = e => { e.preventDefault();
      const num = (id, d) => { const v = Math.round(+el.querySelector(id).value); return v > 0 ? v : d; };
      const dt = (id, d) => { const v = el.querySelector(id).value.trim(); return /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(v) ? v : d; };
      longwuCfg = { t1: num('#lwT1', LONGWU_DEF.t1), t2: num('#lwT2', LONGWU_DEF.t2), t3: num('#lwT3', LONGWU_DEF.t3),
        invalid: num('#lwInvalid', LONGWU_DEF.invalid), span: num('#lwSpan', LONGWU_DEF.span),
        center: dt('#lwCenter', LONGWU_DEF.center), proj: dt('#lwProj', LONGWU_DEF.proj) };
      sv('txo.longwu.v1', longwuCfg); render(el); };
    el.querySelector('#longwuReset')?.addEventListener('click', () => { longwuCfg = { ...LONGWU_DEF }; sv('txo.longwu.v1', longwuCfg); render(el) });
    const cbf = el.querySelector('#cbForm');
    if (cbf) cbf.onsubmit = e => { e.preventDefault();
      cbCfg = { avg: cleanPrice(el.querySelector('#cbAvg').value), below: cleanPrice(el.querySelector('#cbBelow').value), date: el.querySelector('#cbDate').value };
      sv('txo.cbTemp.v1', cbCfg); render(el); };
    const mgf = el.querySelector('#marginForm');
    if (mgf) mgf.onsubmit = e => { e.preventDefault();
      marginCfg = { amt: cleanPrice(el.querySelector('#mgAmt').value), chg: cleanPrice(el.querySelector('#mgChg').value), date: '' };
      sv('txo.marginQ.v1', marginCfg); render(el); };
    el.querySelector('[data-klast]')?.addEventListener('click', () => { st.off = 0; re() });
    const r = el.querySelector('#koff'); if (r) r.onchange = () => { st.off = +r.max - +r.value; re() };
  }

  function draw(box, k, s0, mas, cost, plans, ind) {
    if (!box) return;
    const W = Math.max(150, box.clientWidth || 320), H = W < 300 ? 210 : W < 500 ? 280 : 360, VH = 56, padR = W < 300 ? 44 : 58, padT = 10; // 頂部右欄半寬也要畫得下（2026-12-21 加權左/台指右）
    const seg = a => a.slice(s0, s0 + k.length);
    // 型態指標只畫在日 K（數值以台指期日 K 計算，其他週期不硬套）
    const showPat = st.tf === 'D' && ind;
    const lv = showPat ? effLevels(ind) : patLevels();
    const patLines = showPat && pat.levels
      ? [[lv.neck, COL.neck, lv.auto?.pattern?.kind.includes('雙底') ? 'W底頸線' : lv.auto?.pattern?.kind.includes('雙頂') ? 'M頭頸線' : lv.src.neck === '自動判斷' ? '頸線候選（自動）' : '頸線'],
         [lv.head, COL.head, lv.auto?.pattern?.kind.includes('雙') ? '兩底平均' : '頭部'], [lv.left, COL.left, lv.auto?.pattern?.kind.includes('雙底') ? '第一底' : lv.auto?.pattern?.kind.includes('雙頂') ? '第一高' : '左肩'], [lv.target, COL.target, '測量目標'],
         [lv.auto?.resistance?.p, COL.head, '自動壓力'], [lv.auto?.support?.p, COL.left, '自動支撐']]
          .filter(([v]) => v)
          .filter(([v], idx, arr) => arr.findIndex(([x]) => Math.abs(x - v) / v < 0.0035) === idx)
      : [];
    const lines = [...plans.flatMap(p => [p.entry, p.stop, p.target]).filter(Boolean), ...patLines.map(([v]) => v)];
    const shown = [...st.ma.map(p => seg(mas[p])), ...(st.cost ? [seg(cost)] : []),
      ...(showPat && pat.ma50200 ? [seg(ind.ma50), seg(ind.ma200)] : []),
      ...(showPat && pat.cheng ? [seg(ind.ma87), seg(ind.ma284)] : []),
      ...(showPat && pat.ma43d ? [seg(ind.ma43d)] : []),
      ...(showPat && bb.on ? [seg(ind.bb.map(v => v?.upper ?? null)), seg(ind.bb.map(v => v?.lower ?? null))] : []),
      ...(showPat && pat.cloud ? [seg(ind.cloudA), seg(ind.cloudB)] : [])];
    const inView = shown.flat().filter(v => v != null);
    // 通道與雲帶往未來延伸 20 根（雲帶未來值今天就已知：先行帶往後移 26 根）
    const adamA = showPat && adam.on ? adamInfo(ind.bars) : null;
    const ellA = showPat && elliott.on ? elliottInfo(ind.bars) : null;
    const ellFut = ellA ? Math.max(0, ellA.cEndI - (ind.bars.length - 1)) : 0;
    const lucA = showPat && pat.lucas ? lucasInfo(ind.bars) : null;
    const lucFut = lucA ? Math.max(0, ...lucA.wins.map(w => w.n - lucA.elapsed)) : 0;
    const FUT = showPat && (chan.on || pat.cloud || adamA || lucA || ellA || qqqCfg.trend) ? Math.min(60, Math.max(20, adamA ? adamA.len : 0, lucFut, ellFut)) : 0;
    const ch = showPat && chan.on ? ensureChan(ind.bars) : null;
    const chanVals = ch ? [s0, s0 + k.length + FUT - 1].flatMap(gi => {
      const at = channelAt(ind.bars, ch, gi); return [at.upper, at.lower];
    }) : [];
    let lo = Math.min(...k.map(b => b.l)), hi = Math.max(...k.map(b => b.h));
    // 軸只由可視K棒＋5%邊距決定（B1二次修復 2026-12-25，與 multik 詳情主圖同口徑）：
    // 均線/通道/亞當/艾略特/型態頸線頭部等指標一律不撐軸，圖外靠 clipPath 裁切、
    // 型態水平線改軸邊箭頭標「圖外」。舊版 40% 內指標可撐軸＋頸線/頭部無上限撐軸，
    // span 大時遠目標仍會把軸拉開、K棒擠成一團。
    const pad = ((hi - lo) || Math.max(Math.abs(hi) * .01, 1)) * .05; lo -= pad; hi += pad;
    const y = Chart.scale(lo, hi, H - 4, padT), bw = (W - padR) / (k.length + FUT), x = i => i * bw + bw / 2;
    const vmax = Math.max(...k.map(b => b.v), 1), vy = v => H + VH - v / vmax * (VH - 6);
    let g = `<svg width="${W}" height="${H + VH + 18}" role="img" aria-label="台指期 K 線圖"><defs><clipPath id="kclip"><rect x="0" y="0" width="${W - padR}" height="${H}"/></clipPath></defs>`;
    for (const t of Chart.ticks(lo, hi, 5)) g += `<line x1="0" x2="${W - padR}" y1="${y(t)}" y2="${y(t)}" class="grid"/><text x="${W - padR + 4}" y="${y(t) + 4}" class="ax">${n(t)}</text>`;
    // 換日（分 K）或換年（日 K 以上）畫淡淡的分隔線
    k.forEach((b, i) => { if (i && (st.tf.match(/\d/) ? b.t.slice(0, 10) !== k[i - 1].t.slice(0, 10) && !b.night : b.t.slice(0, 4) !== k[i - 1].t.slice(0, 4))) g += `<line x1="${i * bw}" x2="${i * bw}" y1="${padT}" y2="${H + VH}" stroke="#ffffff18"/>` });
    k.forEach((b, i) => {
      const up = b.c >= b.o, col = up ? COL.up : COL.down, w = Math.max(1, bw * .65);
      g += `<line x1="${x(i)}" x2="${x(i)}" y1="${y(b.h)}" y2="${y(b.l)}" stroke="${col}"/><rect x="${x(i) - w / 2}" y="${y(Math.max(b.o, b.c))}" width="${w}" height="${Math.max(1, Math.abs(y(b.o) - y(b.c)))}" fill="${col}"/>`;
      g += `<rect x="${x(i) - w / 2}" y="${vy(b.v)}" width="${w}" height="${H + VH - vy(b.v)}" fill="${col}" opacity=".45"/>`;
    });
    const path = (a, col, wd = 1.4, dash = '') => { const p = a.map((v, i) => v == null ? null : `${x(i).toFixed(1)},${y(v).toFixed(1)}`).filter(Boolean); return p.length > 1 ? `<polyline clip-path="url(#kclip)" points="${p.join(' ')}" fill="none" stroke="${col}" stroke-width="${wd}" ${dash}/>` : '' };
    if (showPat && pat.cloud) {
      // 雲帶：先行帶 A 在 B 上方填淡紅（偏多）、下方填淡綠（偏空），依台灣紅漲綠跌
      // 未來雲帶：gi 超過最後一根時，用 26 根前的轉換/基準/52 中點（今天已知的先行帶）
      const cloudAt = gi => gi < ind.bars.length
        ? [ind.cloudA[gi], ind.cloudB[gi]]
        : [ind.ten[gi - 26] == null || ind.kij[gi - 26] == null ? null : (ind.ten[gi - 26] + ind.kij[gi - 26]) / 2,
           ind.spanB[gi - 26]];
      const AB = Array.from({ length: k.length + FUT }, (_, i) => cloudAt(s0 + i));
      const A = AB.map(v => v[0]), B = AB.map(v => v[1]); let run = [];
      const flush = () => {
        if (run.length > 1) {
          const upCloud = A[run[0]] >= B[run[0]];
          const pts = [...run.map(i => `${x(i).toFixed(1)},${y(A[i]).toFixed(1)}`),
            ...run.slice().reverse().map(i => `${x(i).toFixed(1)},${y(B[i]).toFixed(1)}`)].join(' ');
          g += `<polygon clip-path="url(#kclip)" points="${pts}" fill="${upCloud ? COL.cloudUp : COL.cloudDown}" opacity=".13"/>`;
        }
        run = [];
      };
      A.forEach((v, i) => {
        if (v == null || B[i] == null) { flush(); return }
        if (run.length && (A[run[0]] >= B[run[0]]) !== (v >= B[i])) flush();
        run.push(i);
      });
      flush();
      g += path(A, COL.spanA, 1, 'opacity=".55"') + path(B, COL.spanB, 1, 'opacity=".55"');
    }
    for (const p of MAS) if (st.ma.includes(p)) g += path(seg(mas[p]), COL['ma' + p]);
    if (st.cost) g += path(seg(cost), COL.cost, 1.8, 'stroke-dasharray="6 3"');
    if (showPat && pat.ma50200) g += path(seg(ind.ma50), COL.ma50, 1.8) + path(seg(ind.ma200), COL.ma200, 1.8);
    if (showPat && pat.cheng) {
      g += path(seg(ind.ma87), COL.ma87, 2.2) + path(seg(ind.ma284), COL.ma284, 2.2);
      const gi2 = s0 + k.length - 1, haloC = 'style="paint-order:stroke;stroke:#151012;stroke-width:3px;font-weight:700"';
      if (ind.ma87[gi2] >= lo && ind.ma87[gi2] <= hi) g += `<text x="${x(k.length - 1) - 4}" y="${y(ind.ma87[gi2]) - 5}" class="ax" text-anchor="end" fill="${COL.ma87}" ${haloC}>87MA ${n(ind.ma87[gi2])}</text>`;
      if (ind.ma284[gi2] >= lo && ind.ma284[gi2] <= hi) g += `<text x="${x(k.length - 1) - 4}" y="${y(ind.ma284[gi2]) + 14}" class="ax" text-anchor="end" fill="${COL.ma284}" ${haloC}>284MA ${n(ind.ma284[gi2])}</text>`;
    }
    if (showPat && pat.ma43d) {
      g += path(seg(ind.ma43d), COL.ma43d, 2.2);
      const gi43 = s0 + k.length - 1, halo43 = 'style="paint-order:stroke;stroke:#151012;stroke-width:3px;font-weight:700"';
      if (ind.ma43d[gi43] != null && ind.ma43d[gi43] >= lo && ind.ma43d[gi43] <= hi)
        g += `<text x="${x(k.length - 1) - 4}" y="${y(ind.ma43d[gi43]) - 5}" class="ax" text-anchor="end" fill="${COL.ma43d}" ${halo43}>43MA生命線 ${n(ind.ma43d[gi43])}</text>`;
      // 第二買點標記：87>284時進回測帶（87/284±2%）首日畫紫圈
      const deepEv = chengDeepInfo(ind)?.events || [];
      for (const ev of deepEv) {
        const i = ev.i - s0; if (i < 0 || i >= k.length) continue;
        g += `<circle cx="${x(i)}" cy="${y(k[i].l) + 12}" r="5" fill="none" stroke="${COL.secondBuy}" stroke-width="2.2"/>`
          + `<text x="${x(i)}" y="${y(k[i].l) + 28}" class="ax" text-anchor="middle" fill="${COL.secondBuy}" ${halo43}>回測${ev.p}</text>`;
      }
    }
    if (showPat && pat.pagoda) {
      for (const f of ind.pagodaFlips) {
        const i = f.i - s0; if (i < 0 || i >= k.length) continue;
        const b = k[i], red = f.type === '翻紅', col = red ? COL.up : COL.down;
        const my = red ? y(b.h) - 14 : y(b.l) + 20;
        if (my < padT + 8 || my > H - 4) continue;
        g += `<path d="M ${x(i)} ${red ? y(b.h) - 5 : y(b.l) + 5} l -5 ${red ? -8 : 8} l 10 0 z" fill="${COL.pagoda}"/>`
          + `<text x="${x(i)}" y="${my + (red ? -2 : 8)}" class="ax" text-anchor="middle" fill="${col}" style="paint-order:stroke;stroke:#151012;stroke-width:3px;font-weight:700">寶塔${f.type}</text>`;
      }
    }
    if (showPat && pat.ma43 && ind.ma43m.completed) {
      const v43 = ind.ma43m.completed, haloC = 'style="paint-order:stroke;stroke:#151012;stroke-width:3px;font-weight:700"';
      if (v43 >= lo && v43 <= hi) g += `<line x1="0" x2="${W - padR}" y1="${y(v43)}" y2="${y(v43)}" stroke="${COL.ma43m}" stroke-width="2" stroke-dasharray="10 5"/><text x="4" y="${y(v43) - 4}" class="ax" fill="${COL.ma43m}" ${haloC}>43月線（國安基金參考） ${n(v43)}</text>`;
      else g += `<text x="4" y="${v43 > hi ? padT + 11 : H - 4}" class="ax" fill="${COL.ma43m}" ${haloC}>43月線（國安基金參考） ${n(v43)} ${v43 > hi ? '↑（圖外）' : '↓（圖外，距現價 ' + (k[k.length - 1].c / v43 * 100 - 100).toFixed(0) + '%）'}</text>`;
    }
    if (showPat && bb.on) {
      const U = seg(ind.bb.map(v => v?.upper ?? null)), Md = seg(ind.bb.map(v => v?.mid ?? null)), Lw = seg(ind.bb.map(v => v?.lower ?? null));
      let run = [];
      const flushBb = () => {
        if (run.length > 1) {
          const pts = [...run.map(i => `${x(i).toFixed(1)},${y(U[i]).toFixed(1)}`),
            ...run.slice().reverse().map(i => `${x(i).toFixed(1)},${y(Lw[i]).toFixed(1)}`)].join(' ');
          g += `<polygon clip-path="url(#kclip)" points="${pts}" fill="${COL.bbUpper}" opacity=".06"/>`;
        }
        run = [];
      };
      U.forEach((v, i) => { if (v == null || Lw[i] == null) flushBb(); else run.push(i) });
      flushBb();
      // 中線（中軌）用實線加粗畫出，顏色與上下軌明顯不同，圖上附數值標籤
      g += path(U, COL.bbUpper, 1.4) + path(Lw, COL.bbLower, 1.4) + path(Md, COL.bbMid, 2.2);
      const lv2 = ind.bb[s0 + k.length - 1];
      const halo = 'style="paint-order:stroke;stroke:#151012;stroke-width:3px;font-weight:700"';
      if (lv2) g += `<text x="${x(k.length - 1) - 4}" y="${y(lv2.upper) - 4}" class="ax" text-anchor="end" fill="${COL.bbUpper}" ${halo}>布林上軌 ${n(lv2.upper)}</text>`
        + `<text x="${x(k.length - 1) - 4}" y="${y(lv2.mid) - 5}" class="ax" text-anchor="end" fill="${COL.bbMid}" ${halo}>布林中線 ${n(lv2.mid)}</text>`
        + `<text x="${x(k.length - 1) - 4}" y="${y(lv2.lower) + 13}" class="ax" text-anchor="end" fill="${COL.bbLower}" ${halo}>布林下軌 ${n(lv2.lower)}</text>`;
    }
    for (const [v, col, t] of patLines) {
      if (v >= lo && v <= hi) g += `<line x1="0" x2="${W - padR}" y1="${y(v)}" y2="${y(v)}" stroke="${col}" stroke-width="1.8" stroke-dasharray="7 4"/><text x="4" y="${y(v) - 4}" class="ax" fill="${col}" style="paint-order:stroke;stroke:#151012;stroke-width:3px;font-weight:700">${t} ${n(v)}</text>`;
      else g += `<text x="4" y="${v > hi ? padT + 11 : H - 4}" class="ax" fill="${col}" style="paint-order:stroke;stroke:#151012;stroke-width:3px;font-weight:700">${t} ${n(v)} ${v > hi ? '↑（圖外）' : '↓（圖外）'}</text>`;
    }
    // W底／M頭兩底（兩高）與頸線點標記
    if (showPat && pat.levels && lv.auto?.pattern?.pts) {
      const names = lv.auto.pattern.kind.includes('雙底') ? ['第一底', '頸線高點', '第二底']
        : lv.auto.pattern.kind.includes('雙頂') ? ['第一高', '頸線低點', '第二高'] : null;
      if (names) lv.auto.pattern.pts.forEach((pt, j) => {
        const i = pt.i - s0; if (i < 0 || i >= k.length) return;
        const below = pt.type === 'L';
        g += `<circle cx="${x(i)}" cy="${y(pt.p)}" r="5" fill="none" stroke="${COL.candlePat}" stroke-width="2"/>`
          + `<text x="${x(i)}" y="${y(pt.p) + (below ? 18 : -10)}" class="ax" text-anchor="middle" fill="${COL.candlePat}" style="paint-order:stroke;stroke:#151012;stroke-width:3px;font-weight:700">${names[j]} ${n(pt.p)}</text>`;
      });
    }
    // K棒型態標記：偏多在低點下方、偏空在高點上方、中性在高點上方
    if (showPat && pat.candle) {
      for (const cp of candlePatterns(ind.bars)) {
        const i = cp.i - s0; if (i < 0 || i >= k.length) continue;
        const b = k[i], below = cp.bias === '偏多';
        const my = below ? y(b.l) + 16 : y(b.h) - 16;
        if (my < padT + 8 || my > H - 4) continue;
        g += `<path d="M ${x(i)} ${below ? y(b.l) + 6 : y(b.h) - 6} l -5 ${below ? 8 : -8} l 10 0 z" fill="${COL.candlePat}"/>`
          + `<text x="${x(i)}" y="${my + (below ? 10 : -4)}" class="ax" text-anchor="middle" fill="${COL.candlePat}" style="paint-order:stroke;stroke:#151012;stroke-width:3px;font-weight:700">${cp.name}</text>`;
      }
    }
    for (const p of plans) for (const [v, col, t] of [[p.entry, COL.planEntry, '進場'], [p.stop, COL.planStop, '停損'], [p.target, COL.planTarget, '停利']]) if (v && v > lo && v < hi) g += `<line x1="0" x2="${W - padR}" y1="${y(v)}" y2="${y(v)}" stroke="${col}" stroke-dasharray="5 4"/><text x="4" y="${y(v) - 3}" class="ax" fill="${col}">${t} ${n(v)}</text>`;
    if (showPat && pat.levels) {
      // 費氏時間窗標記：+21／+34 個交易日畫垂直虛線（未來日期以延伸根數估位置）
      const fib = fibInfo(ind.bars);
      for (const [d, t] of [[fib.d21, '費氏+21'], [fib.d34, '費氏+34']]) {
        let gi = ind.bars.findIndex(b => b.t >= d.t);
        if (gi < 0) gi = ind.bars.length + Math.round((new Date(d.t) - new Date(ind.bars[ind.bars.length - 1].t)) / 86400000 * 5 / 7);
        const i = gi - s0;
        if (i >= 0 && i < k.length + FUT)
          g += `<line x1="${x(i)}" x2="${x(i)}" y1="${padT}" y2="${H}" stroke="${COL.fib}" stroke-dasharray="3 4" opacity=".8"/><text x="${x(i) + 3}" y="${padT + 11}" class="ax" fill="${COL.fib}">${t}</text>`;
      }
    }
    if (showPat && pat.retrace) {
      const ret = retraceInfo(ind.bars);
      if (ret) for (const x of ret.levels) if (x.p >= lo && x.p <= hi)
        g += `<line x1="0" x2="${W - padR}" y1="${y(x.p)}" y2="${y(x.p)}" stroke="${COL.retrace}" stroke-width="1.3" stroke-dasharray="2 5" opacity=".9"/><text x="${W - padR - 4}" y="${y(x.p) - 4}" class="ax" text-anchor="end" fill="${COL.retrace}" style="paint-order:stroke;stroke:#151012;stroke-width:3px;font-weight:700">回檔 ${x.r} ${n(x.p)}</text>`;
    }
    if (showPat && pat.gaps) {
      const gi2 = gapInfo(ind.bars);
      for (const gp of gi2.open.filter(v => v.i - s0 >= -5 && v.i - s0 < k.length).slice(-6)) {
        const col = gp.type === 'up' ? COL.gapUp : COL.gapDown;
        const x0 = Math.max(0, x(gp.i - s0));
        g += `<rect clip-path="url(#kclip)" x="${x0}" y="${y(gp.hi)}" width="${W - padR - x0}" height="${Math.max(2, y(gp.lo) - y(gp.hi))}" fill="${col}" opacity=".14"/>`
          + `<text x="${Math.min(x0 + 4, W - padR - 4)}" y="${y(gp.hi) - 4}" class="ax" fill="${col}" style="paint-order:stroke;stroke:#151012;stroke-width:3px;font-weight:700">${gp.type === 'up' ? '向上缺口' : '向下缺口'} ${n(gp.lo)}–${n(gp.hi)}${gp.status === '部分回補' ? '（部分回補）' : ''}</text>`;
      }
    }
    if (showPat && pat.hsWatch) {
      const hs = hsWatch(ind.bars);
      if (hs) {
        const x0 = Math.max(0, x(hs.right.i - s0));
        g += `<rect clip-path="url(#kclip)" x="${x0}" y="${y(hs.zoneHi)}" width="${W - padR - x0}" height="${Math.max(2, y(hs.zoneLo) - y(hs.zoneHi))}" fill="${COL.rightShoulder}" opacity=".13"/>`
          + `<text x="${Math.min(x0 + 4, W - padR - 4)}" y="${y(hs.zoneHi) - 4}" class="ax" fill="${COL.rightShoulder}" style="paint-order:stroke;stroke:#151012;stroke-width:3px;font-weight:700">右肩觀察區 ${n(hs.zoneLo)}–${n(hs.zoneHi)}（未確認）</text>`;
      }
    }
    if (lucA) {
      for (const w of lucA.wins) {
        let gi = ind.bars.findIndex(b => b.t >= w.t);
        if (gi < 0) gi = ind.bars.length - 1 + (w.n - lucA.elapsed);
        const i = gi - s0;
        if (i >= 0 && i < k.length + FUT)
          g += `<line x1="${x(i)}" x2="${x(i)}" y1="${padT}" y2="${H}" stroke="${COL.lucas}" stroke-dasharray="6 3" opacity=".85"/><text x="${x(i) + 3}" y="${padT + 24}" class="ax" fill="${COL.lucas}" style="paint-order:stroke;stroke:#151012;stroke-width:3px;font-weight:700">魯卡斯+${w.n}</text>`;
      }
    }

    if (showPat && qqqCfg.zones) {
      const zz = srZones(ind.bars);
      if (zz) for (const z of [zz.res2, zz.res1, zz.inside, zz.sup1, zz.sup2].filter(Boolean)) {
        if (z.hi < lo || z.lo > hi) continue;
        const col = z.type === '壓力區' ? COL.srRes : z.type === '支撐區' ? COL.srSup : COL.neck;
        g += `<rect clip-path="url(#kclip)" x="0" y="${y(z.hi)}" width="${W - padR}" height="${Math.max(2, y(z.lo) - y(z.hi))}" fill="${col}" opacity=".15"/>`
          + `<line x1="0" x2="${W - padR}" y1="${y(z.hi)}" y2="${y(z.hi)}" stroke="${col}" stroke-dasharray="5 4" opacity=".8"/>`
          + `<line x1="0" x2="${W - padR}" y1="${y(z.lo)}" y2="${y(z.lo)}" stroke="${col}" stroke-dasharray="5 4" opacity=".8"/>`
          + `<text x="4" y="${y(z.hi) - 4}" class="ax" fill="${col}" style="paint-order:stroke;stroke:#151012;stroke-width:3px;font-weight:700">${z.type} ${n(z.lo)}–${n(z.hi)}</text>`;
      }
    }
    if (showPat && qqqCfg.on) {
      const mg = maGroupInfo(ind.bars), maCols = mg.periods.map((pp,j) => COL['ma'+pp] || [COL.ma20,COL.ma50,COL.ma100,COL.ma200][j]);
      mg.series.forEach((a, j) => { g += path(seg(a), maCols[j], 1.8) });
      mg.periods.forEach((pp, j) => {
        const v = mg.vals[j];
        if (v != null && v >= lo && v <= hi)
          g += `<text x="${x(k.length - 1) - 4}" y="${y(v) - 4}" class="ax" text-anchor="end" fill="${maCols[j]}" style="paint-order:stroke;stroke:#151012;stroke-width:3px;font-weight:700">${pp}日 ${n(v)}</text>`;
      });
    }
    let trendHandles = [];
    if (showPat && qqqCfg.trend) {
      const tr = trendInfo(ind.bars);
      if (tr) {
        const col = tr.dir === 'down' ? COL.trendDown : COL.trendUp;
        const i1 = Math.max(0, tr.a.i - s0), i2 = k.length + FUT - 1;
        g += `<line clip-path="url(#kclip)" x1="${x(i1)}" y1="${y(tr.at(s0 + i1))}" x2="${x(i2)}" y2="${y(tr.at(s0 + i2))}" stroke="${col}" stroke-width="2.2"/>`
          + `<text x="${Math.min(x(i1) + 4, W - padR - 4)}" y="${y(tr.at(s0 + i1)) - 6}" class="ax" fill="${col}" style="paint-order:stroke;stroke:#151012;stroke-width:3px;font-weight:700">${tr.dir === 'down' ? '下降趨勢線' : '上升趨勢線'} ${n(tr.now)}${tr.broken ? '（已突破）' : ''}</text>`;
        if (qqqCfg.edit) {
          trendHandles = [
            { type: 'qa', x: x(tr.a.i - s0), y: y(tr.a.p), label: 'A' },
            { type: 'qb', x: x(tr.b.i - s0), y: y(tr.b.p), label: 'B' },
          ].filter(hd => hd.x >= 0 && hd.x <= W - padR);
          for (const hd of trendHandles) g += `<circle cx="${hd.x}" cy="${hd.y}" r="11" fill="#1a1300" stroke="${col}" stroke-width="2"/><text x="${hd.x}" y="${hd.y + 4}" class="ax" text-anchor="middle" fill="${col}">${hd.label}</text>`;
        }
      }
    }
    let handles = trendHandles;
    if (ch) {
      const at0 = channelAt(ind.bars, ch, s0), col = at0.slope >= 0 ? COL.chanUp : COL.chanDown;
      const rail = key => {
        const pts = [];
        for (let i = 0; i < k.length + FUT; i++) pts.push(`${x(i).toFixed(1)},${y(channelAt(ind.bars, ch, s0 + i)[key]).toFixed(1)}`);
        return `<polyline clip-path="url(#kclip)" points="${pts.join(' ')}" fill="none" stroke="${key === 'mid' ? COL.chanMid : col}" stroke-width="${key === 'mid' ? 1 : 1.8}" ${key === 'mid' ? 'stroke-dasharray="4 4" opacity=".7"' : ''}/>`;
      };
      // 通道底色
      const topPts = [], botPts = [];
      for (let i = 0; i < k.length + FUT; i++) {
        const at = channelAt(ind.bars, ch, s0 + i);
        topPts.push(`${x(i).toFixed(1)},${y(at.upper).toFixed(1)}`);
        botPts.unshift(`${x(i).toFixed(1)},${y(at.lower).toFixed(1)}`);
      }
      g += `<polygon clip-path="url(#kclip)" points="${[...topPts, ...botPts].join(' ')}" fill="${col}" opacity=".07"/>`;
      g += rail('upper') + rail('lower') + rail('mid');
      const atL = channelAt(ind.bars, ch, s0 + k.length - 1);
      g += `<text x="${x(k.length - 1) - 4}" y="${y(atL.upper) - 4}" class="ax" text-anchor="end" fill="${col}">通道上軌 ${n(atL.upper)}</text>`;
      g += `<text x="${x(k.length - 1) - 4}" y="${y(atL.lower) + 13}" class="ax" text-anchor="end" fill="${col}">下軌 ${n(atL.lower)}</text>`;
      if (chan.edit) {
        const ai = chanIdx(ind.bars, ch.a.t), bi = chanIdx(ind.bars, ch.b.t);
        const wi = Math.min(s0 + k.length - 1, Math.max(s0, Math.round((ai + bi) / 2)));
        const wat = channelAt(ind.bars, ch, wi);
        handles = [
          { type: 'a', x: x(ai - s0), y: y(ch.a.p), label: 'A' },
          { type: 'b', x: x(bi - s0), y: y(ch.b.p), label: 'B' },
          { type: 'w', x: x(wi - s0), y: y(wat.base + ch.offset), label: '寬' },
        ].filter(hd => hd.x >= 0 && hd.x <= W - padR);
        for (const hd of handles) g += `<circle cx="${hd.x}" cy="${hd.y}" r="11" fill="#1a1300" stroke="#f5c518" stroke-width="2"/><text x="${hd.x}" y="${hd.y + 4}" class="ax" text-anchor="middle" fill="#f5c518">${hd.label}</text>`;
      }
    }
    if (adamA) {
      // 第二次反射投影：從最新一根收盤往右鏡射，虛線＋目標標籤（圖外標邊緣）
      const ai = ind.bars.length - 1 - s0;
      if (ai >= 0 && ai < k.length) {
        const pts = [`${x(ai).toFixed(1)},${y(adamA.close).toFixed(1)}`,
          ...adamA.proj.map(pr => `${x(ai + pr.j).toFixed(1)},${y(pr.p).toFixed(1)}`)].join(' ');
        g += `<polyline clip-path="url(#kclip)" points="${pts}" fill="none" stroke="${COL.adam}" stroke-width="2" stroke-dasharray="6 4"/>`;
        const halo2 = 'style="paint-order:stroke;stroke:#151012;stroke-width:3px;font-weight:700"';
        const ex = ai + adamA.extreme.j, ep = adamA.extreme.p;
        if (ep >= lo && ep <= hi)
          g += `<circle cx="${x(ex)}" cy="${y(ep)}" r="5" fill="none" stroke="${COL.adam}" stroke-width="2"/>`
            + `<text x="${Math.min(x(ex), W - padR - 4)}" y="${y(ep) + (adamA.dirUp ? -10 : 18)}" class="ax" text-anchor="end" fill="${COL.adam}" ${halo2}>亞當投影目標 ${n(ep)}</text>`;
        else
          g += `<text x="${W - padR - 4}" y="${ep > hi ? padT + 11 : H - 4}" class="ax" text-anchor="end" fill="${COL.adam}" ${halo2}>亞當投影目標 ${n(ep)} ${ep > hi ? '↑（圖外）' : '↓（圖外）'}</text>`;
        const endX = ai + adamA.len;
        if (adamA.end.p >= lo && adamA.end.p <= hi)
          g += `<text x="${Math.min(x(endX), W - padR - 4)}" y="${y(adamA.end.p) + (adamA.dirUp ? 16 : -8)}" class="ax" text-anchor="end" fill="${COL.adam}" ${halo2}>投影終點 ${n(adamA.end.p)}</text>`;
      }
    }
    if (ellA) {
      // ABC 路徑：A／B 用實際波段點，C 從 B 低點投影到時間窗結束的中目標，色帶＝目標帶
      const halo3 = 'style="paint-order:stroke;stroke:#151012;stroke-width:3px;font-weight:700"';
      const segLine = (p1, p2, col, label) => {
        const i1 = p1.i - s0, i2 = p2.i - s0;
        if (i2 < 0 || i1 > k.length + FUT) return '';
        return `<line clip-path="url(#kclip)" x1="${x(i1)}" y1="${y(p1.p)}" x2="${x(i2)}" y2="${y(p2.p)}" stroke="${col}" stroke-width="2.4" stroke-dasharray="7 4"/>`
          + `<circle cx="${x(i2)}" cy="${y(p2.p)}" r="5" fill="none" stroke="${col}" stroke-width="2"/>`
          + `<text x="${Math.min(Math.max(x(i2), 30), W - padR - 4)}" y="${y(p2.p) + (p2.p >= p1.p ? -10 : 18)}" class="ax" text-anchor="middle" fill="${col}" ${halo3}>${label} ${n(p2.p)}</text>`;
      };
      const cEndPt = { i: ellA.cEndI, p: ellA.mid.p };
      const bi = ellA.bLow.i - s0, ci = ellA.cEndI - s0;
      if (bi < k.length + FUT && ci >= 0) {
        const bandPts = `${x(bi)},${y(ellA.bLow.p)} ${x(ci)},${y(ellA.targets[2].p)} ${x(ci)},${y(ellA.targets[0].p)}`;
        g += `<polygon clip-path="url(#kclip)" points="${bandPts}" fill="${COL.elliottC}" opacity=".10"/>`;
      }
      g += segLine(ellA.origin, ellA.aHigh, COL.elliottA, 'A高');
      g += segLine(ellA.aHigh, ellA.bLow, COL.elliottB, 'B低');
      if (ellA.mid.p >= lo && ellA.mid.p <= hi) g += segLine(ellA.bLow, cEndPt, COL.elliottC, 'C目標');
      else g += `<text x="${W - padR - 4}" y="${ellA.mid.p > hi ? padT + 36 : H - 22}" class="ax" text-anchor="end" fill="${COL.elliottC}" ${halo3}>C目標 ${n(ellA.mid.p)} ${ellA.mid.p > hi ? '↑（圖外）' : '↓（圖外）'}</text>`;
      const oi = ellA.origin.i - s0;
      if (oi >= 0 && oi < k.length)
        g += `<text x="${x(oi)}" y="${y(ellA.origin.p) + 18}" class="ax" text-anchor="middle" fill="${COL.elliottA}" ${halo3}>A起點 ${n(ellA.origin.p)}</text>`;
    }
    const Lb = k[k.length - 1];
    g += `<rect x="${W - padR + 1}" y="${y(Lb.c) - 9}" width="${padR - 2}" height="18" rx="3" fill="#f5c518"/><text x="${W - padR + 4}" y="${y(Lb.c) + 4}" class="ax" fill="#1a1300">${n(Lb.c)}</text>`;
    g += `<text x="0" y="${H + VH + 14}" class="ax">${lab(k[0])}</text><text x="${W - padR}" y="${H + VH + 14}" class="ax" text-anchor="end">${lab(Lb)}</text>`;
    g += `<line id="kx2" x1="0" x2="0" y1="0" y2="${H + VH}" stroke="#ffffff55" visibility="hidden"/><rect width="${W - padR}" height="${H + VH}" fill="transparent" id="khit2" style="touch-action:none"/></svg>`;
    box.innerHTML = g;
    const hit = box.querySelector('#khit2'), cx = box.querySelector('#kx2');
    const show = e => {
      const r = hit.getBoundingClientRect(), i = Math.max(0, Math.min(k.length - 1, Math.floor((e.clientX - r.left) / (r.width / k.length)))), b = k[i];
      cx.setAttribute('x1', x(i)); cx.setAttribute('x2', x(i)); cx.setAttribute('visibility', 'visible');
      const pc = i ? k[i - 1].c : b.o, gi = s0 + i;
      const maTxt = MAS.filter(p => st.ma.includes(p) && mas[p][gi] != null).map(p => `<span style="color:${COL['ma' + p]}">MA${p} ${n(mas[p][gi])}</span>`).join('　');
      const patTxt = st.tf === 'D' && ind && ind.ma50[gi] != null
        ? `<br><span style="color:${COL.ma50}">50 日線 ${n(ind.ma50[gi])}</span>　<span style="color:${COL.ma200}">200 日線 ${n(ind.ma200[gi])}</span>`
          + (ind.cloudA[gi] != null ? `　雲帶 ${n(Math.min(ind.cloudA[gi], ind.cloudB[gi]))}–${n(Math.max(ind.cloudA[gi], ind.cloudB[gi]))}` : '')
          + (ind.kd[gi] ? `　<span style="color:${COL.kdK}">KD K ${ind.kd[gi].k.toFixed(1)}</span>／<span style="color:${COL.kdD}">D ${ind.kd[gi].d.toFixed(1)}</span>` : '')
          + (bb.on && ind.bb[gi] ? `<br><span style="color:${COL.bbUpper}">布林 上 ${n(ind.bb[gi].upper)}／中 ${n(ind.bb[gi].mid)}／下 ${n(ind.bb[gi].lower)}　%B ${ind.bb[gi].pctB.toFixed(2)}　帶寬 ${ind.bb[gi].bandwidth.toFixed(1)}%</span>` : '')
          + (ind.ma284[gi] != null ? `<br><span style="color:${COL.ma87}">87MA ${n(ind.ma87[gi])}</span>　<span style="color:${COL.ma284}">284MA ${n(ind.ma284[gi])}</span>　<span style="color:${COL.pagoda}">寶塔${ind.pagoda[gi] === 'red' ? '紅' : ind.pagoda[gi] === 'green' ? '綠' : '未翻'}</span>` : '')
          + (ind.ma43d[gi] != null ? `　<span style="color:${COL.ma43d}">43MA生命線 ${n(ind.ma43d[gi])}</span>` : '')
        : '';
      $('kinfo2').innerHTML = `<b>${lab(b)}${b.night ? '（夜盤）' : ''}</b>　開 ${n(b.o)}　高 ${n(b.h)}　低 ${n(b.l)}　收 <b class="${cls(b.c - pc)}">${n(b.c)}（${s(b.c - pc)}）</b>　量 ${n(b.v)} 口${b.live ? '（今天，即時）' : ''}<br>${maTxt}${st.cost && cost[gi] != null ? `　<span style="color:${COL.cost}">20 成本 ${n(cost[gi])}</span>` : ''}${patTxt}`;
    };
    drawCtx = { box, k, s0, mas, cost, plans, ind, bw, lo, hi, H, padT, handles };
    // 觸控方向鎖（同 multik）：touch-action:none 防瀏覽器捲頁接管；直滑手動捲 main、橫拖十字線；鎖讀值框高度防推圖
    let kt = null;
    hit.addEventListener('pointermove', e => {
      if (dragHandle) return;
      if (e.pointerType === 'mouse') { show(e); return; }
      if (!kt || e.pointerId !== kt.id) return;
      const dx = e.clientX - kt.x, dy = e.clientY - kt.y;
      if (!kt.mode) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return;
        kt.mode = Math.abs(dy) > Math.abs(dx) * 1.2 ? 'scroll' : 'cross';
      }
      e.preventDefault();
      if (kt.mode === 'scroll') { const v = document.getElementById('view'); if (v) v.scrollTop = kt.sy - dy; return; }
      show(e);
    }, { passive: false });
    hit.addEventListener('pointerdown', e => {
      if ((chan.edit || qqqCfg.edit) && handles.length) {
        const r = hit.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
        const hd = handles.find(h => Math.hypot(h.x - px, h.y - py) < 26);
        if (hd) { dragHandle = hd.type; try { hit.setPointerCapture(e.pointerId) } catch (err) {} e.preventDefault(); return }
      }
      if (e.pointerType !== 'mouse') {
        const info = $('kinfo2'); if (info) info.style.minHeight = info.offsetHeight + 'px';
        kt = { id: e.pointerId, x: e.clientX, y: e.clientY, mode: null, sy: document.getElementById('view')?.scrollTop || 0 };
        try { hit.setPointerCapture(e.pointerId) } catch (err) {}
      }
      show(e);
    });
    const kend = e => { if (kt && e.pointerId === kt.id) { kt = null; const info = $('kinfo2'); if (info) info.style.minHeight = ''; } };
    hit.addEventListener('pointerup', kend);
    hit.addEventListener('pointercancel', kend);
  }
  // 通道拖曳：掛在 window 上，圖重繪換掉 SVG 也不會斷；放開才存檔並更新狀態區
  let drawCtx = null, dragHandle = null;
  addEventListener('pointermove', e => {
    if (!dragHandle || !drawCtx) return;
    const { box, k, s0, mas, cost, plans, ind, bw, lo, hi, H, padT } = drawCtx;
    const r = box.querySelector('svg')?.getBoundingClientRect(); if (!r) return;
    const px = e.clientX - r.left, py = e.clientY - r.top;
    const gi = Math.max(0, Math.min(ind.bars.length - 1, s0 + Math.floor(px / bw)));
    const price = Math.round(lo + (py - (H - 4)) / (padT - H + 4) * (hi - lo));
    if (dragHandle === 'qa') qqqCfg.a = { t: ind.bars[gi].t, p: price };
    else if (dragHandle === 'qb') qqqCfg.b = { t: ind.bars[gi].t, p: price };
    else if (dragHandle === 'a') chan.a = { t: ind.bars[gi].t, p: price };
    else if (dragHandle === 'b') chan.b = { t: ind.bars[gi].t, p: price };
    else {
      const at = channelAt(ind.bars, chan, gi);
      let off = price - at.base; if (Math.abs(off) < 10) off = (off < 0 ? -10 : 10);
      chan.offset = Math.round(off);
    }
    if (!dragHandle.startsWith('q')) chan.mode = channelAt(ind.bars, chan, ind.bars.length - 1).slope >= 0 ? 'up' : 'down';
    draw(box, k, s0, mas, cost, plans, ind);
    const set = (id, v) => { const el = $(id); if (el) el.value = v };
    set('chanAt', chan.a.t); set('chanAp', Math.round(chan.a.p));
    set('chanBt', chan.b.t); set('chanBp', Math.round(chan.b.p));
    set('chanWidth', Math.round(Math.abs(chan.offset)));
    set('chanSlope', channelAt(ind.bars, chan, ind.bars.length - 1).slope.toFixed(1));
    e.preventDefault();
  });
  const endDrag = () => {
    if (!dragHandle) return;
    dragHandle = null; sv('txo.channel.v1', chan); sv('txo.qqqma.v1', qqqCfg);
    const pg = $('pg'); if (pg && S.route === 'kline') render(pg);
  };
  addEventListener('pointerup', endDrag);
  addEventListener('pointercancel', endDrag); // 瀏覽器接管手勢時也要結束拖曳，不然之後滑圖都在拖通道
  function srcNote() {
    return `<p class="muted">資料：期交所台指期近月合約（日 K 取每天成交量最大的月合約日盤；分 K 由期交所每筆成交資料合成，每天盤後更新，網站從開始收集那天起累積）。白話說明只是幫你看懂，不是買賣建議。</p>`;
  }

  // 定時刷新：只有最新一根 K 棒真的變了（盤中即時）才重畫，避免一直重建畫面吃掉點擊
  let sig = '';
  const sigNow = () => { const k = S.market?.kline || [], b = k[k.length - 1]; return (b ? [b.d, b.c, b.h, b.l, b.v].join() : '') + '|' + (S.chain?.underlying?.price ?? ''); }; // 含即時價：扣抵卡盤中動態重算
  P.kline = {
    render(el) { sig = sigNow(); return render(el) },
    tick(el) {
      const now = sigNow(); if (now === sig || !['D', 'W', 'M'].includes(st.tf)) return; sig = now;
      const keep = $('kinfo2')?.innerHTML; render(el).then(() => { if (keep && $('kinfo2')) $('kinfo2').innerHTML = keep });
    },
  };
  // 給本機測試用（node 載入驗算公式），不影響畫面
  if (typeof window !== 'undefined') window.__txoPattern = { indicators, chengInfo, chengSection, chengDeepInfo, chengDeepSection, deductForecast, autoChannel, channelAt, fibInfo, lucasInfo, retraceInfo, gapInfo, hsWatch, bollinger, swingPoints, autoLevels, effLevels, candlePatterns, detectPattern, adamInfo, elliottInfo, elliottSection, scenarioInfo, macdSeries, macdDivergence, kdSeries, bollingerLast, volumeInfo, bars60From5m, multiTfInfo, consolidationInfo, maGroupInfo, srZones, trendInfo, vrvpInfo, haiyiInfo, haiyiSection, htfSeries, htfInfo, htfSection, turnInfo, turnSection, wChecklist, abbyInfo, abbySection, shuTempSeries, shuSection, yunoInfo, yunoSection, yunoBacktest, barsStepFrom5m, sarLast, trader618Leg, trader618Diverge, trader618Section, longwuSection, maDispSeries, maDispInfo, maDispBacktest, maDispSection, snrSeries, snrAgg, snrBreakoutChecks, snrBacktest, snrSection, deductImpactInfo, deductImpactSection };
  Object.assign(X, {
    'k-ma2': ['均線', '<p>最近 N 根 K 棒收盤價的平均（日 K 就是 N 天）。</p><ul><li>5、10：短線（一、兩週）。20：約一個月（月線）。60：約一季（季線）。120：半年線。240：年線。</li><li>價格在均線上面＝這段期間買的人多數賺錢。</li><li>短均線在長均線上面而且由短到長依序往下排，叫多頭排列；反過來叫空頭排列。</li></ul>'],
    'k-cost2': ['20 成本是什麼', '<p>「20 成本」＝最近 20 根 K 棒的<b>成交量加權平均價</b>（VWAP）：每根 K 棒取（最高＋最低＋收盤）÷3 當作那根的平均成交價，乘上成交量加總，再除以總成交量。</p><ul><li>可以想成：<b>最近 20 根 K 棒期間進場的人，平均買在哪裡</b>。日 K 就是最近 20 個交易日（約一個月）。</li><li>和 20 均線的差別：20 均線每天一樣重；20 成本是<b>量大的日子比重大</b>，更貼近大家真正的持有成本。</li><li>現價在成本上面：這段期間進場的人多數賺錢，賣壓較小，常被當成支撐。</li><li>現價在成本下面：多數人被套，反彈到成本附近時，解套的賣壓常讓價格過不去，常被當成壓力。</li></ul><p class="muted">這是用公開的價量估算，不是真的知道「主力」的成本。</p>'],
    'k-pattern': ['型態指標怎麼看', '<ul><li><b>50/200 日線</b>：50 日線下穿 200 日線是死亡交叉、上穿是黃金交叉；是落後指標，交叉時趨勢通常已走一段。</li><li><b>一目均衡雲帶</b>（轉換線 9、基準線 26、先行帶 52）：價格在雲帶上方偏強、下方偏弱、裡面盤整；雲帶常當支撐／壓力區。</li><li><b>KD(9,3,3)</b>：K 在 D 上方短線動能偏強；80 以上高檔、20 以下低檔，強趨勢會鈍化。</li><li><b>關鍵價位自動判斷</b>：波段高低點（左右各 5 根確認）群聚＋整數關卡＋均線／雲帶／布林／通道彙整成支撐壓力清單；偵測到疑似頭肩或雙頂／雙底才自動填左肩／頭部／頸線與測量目標，沒有就明說無明確型態、頸線候選用下方最近波段低點。欄位留空用自動值，填了以手動為準，可回復自動。第二底／第二高右邊未滿 5 根時先以暫定波段點偵測並標「形成中」，突破頸線才算確認、跌破第二底失效。只是參考價位，不是買賣建議。</li><li><b>K棒型態</b>：自動偵測錘子／上吊／倒錘／射擊之星、吞噬、十字線家族、晨星／夜星、三白兵／三烏鴉、孕線、貫穿線、烏雲罩頂，先看高低檔位置與趨勢背景再命名；型態需隔日確認，不是買賣建議。</li><li><b>亞當理論</b>：第二次反射，把過去走勢以現價為軸心鏡射到未來（投影價＝2×現價−過去收盤），只是推測、無統計保證，詳見下方亞當理論區。</li><li><b>費氏／魯卡斯時間窗</b>：費氏從起算日往後數 21／34 個交易日，魯卡斯數 11／18／29／47（起點自動用最近波段低點）；費氏窗回測無明顯預測力、魯卡斯未驗證，都只當提醒、回測中，時間到不代表轉折。</li><li><b>波段回檔線</b>：近 90 根大波段的 0.382／0.5／0.618／0.765 回檔價位，反彈到哪一檔看強弱，只是參考壓力／支撐。</li><li><b>跳空缺口</b>：向上缺口在下方當支撐區、向下缺口在上方當壓力區，標未回補／部分回補／已回補；不保證回補，換月跳空也會形成缺口。</li><li><b>右肩觀察</b>：嚴格頭肩偵測沒成立時的寬鬆候選（左肩／頭部／頸線／右肩區與測量目標），未跌破頸線一律未確認，不硬判。</li><li><b>量價確認/MACD/多週期</b>：上市成交金額（證交所盤後）5/10 日均量與量比、價量背離、W 底突破量能門檻；MACD(12,26,9) DIF/DEA/柱與背離；60 分 vs 日線 KD/MACD/布林/型態衝突判讀。調整日量能會被換股放大，量大不自動等於買盤。</li><li><b>艾略特 ABC</b>：自動抓最近波段低點為 A 起點、之後高點為 A 高、B 低點為拉回低點，C 目標＝B 低點＋倍數×A 幅度（目標帶 1.0／自訂／1.618，時間窗預設 A4／B8／C12 可調）。數浪主觀、未驗證，只當情境對照；跌破 A 起點失效。每日決策頁有四套劇本看板收斂這些投影。</li><li><b>上升／下降通道</b>：在圖下方「上升／下降通道」區自動抓或自己調整；開「拖曳調整」後拖圖上 A／B 圓點改斜率、拖「寬」圓點改通道寬度，即時重繪並延伸到未來 20 根。位置 % 是現價在上下軌之間的位置，突破上軌／跌破下軌不代表一定續漲續跌。</li><li>這些只顯示台指期狀態，不改法人選擇權燈號，也不是買賣建議。</li></ul>'],
    'k-cheng': ['鄭詩翰均線系統怎麼看', '<ul><li><b>87MA／284MA</b>：約4個月／14個月平均成本。87在284上方＝中期架構未死叉（看風險：大跌機率較低），不是買進保證；價格站回87MA是回測裡最實在的化解做頭事件。</li><li><b>284斜率與碰線</b>：斜率走升只代表長線成本往上，回測碰到284不保證反彈。</li><li><b>43月線</b>：43個月平均，鄭詩翰稱國安基金參考區；實測進場距離很寬，當長線溫度計、不要當進場線。圖上在圖外時只標數字不撐開座標。</li><li><b>寶塔線10日</b>：收盤破前10日高翻紅、破前10日低翻綠；紅/綠狀態有區分，翻的那天不要追。</li><li><b>恐慌背離</b>：指數創20日新低但台指VIX未創20日新高＝底部背離觀察；VIX寶塔翻綠＝恐慌退潮。VIX歷史短，待驗證中。</li><li><b>43MA日生命線</b>：站穩2–3天社團稱短波安全期（回測△普通、只比基準好一點）；站上隔天灌破的假突破警示回測反而偏上（✗弱警訊）。</li><li><b>扣抵倒數</b>：未來20日87/284MA要扣掉的舊收盤價高低，推估價格不動時均線斜率方向與轉折日，是數學不是預測。</li><li><b>第二買點</b>：87&gt;284時回測87±2%/284±2%（△普通），圖上紫圈標進帶首日。</li><li><b>CB溫度/融資四象限/安全期日曆</b>：CB手動輸入未自動化、融資證交所自動抓、四象限與勞動節空手待驗證。</li><li>顏色可在上方「指標顏色」面板改；不改法人選擇權燈號。</li></ul>'],
    'k-candle': ['K棒型態怎麼看', '<p>自動偵測錘子／上吊／倒錘／射擊之星、吞噬、十字線、墓碑／蜻蜓十字、晨星／夜星、三白兵／三烏鴉、孕線、貫穿線、烏雲罩頂。先看位置（近20日高低檔）與趨勢背景，同一形狀在高低檔意義相反。</p><ul><li>偏多型態隔日收盤續漲或突破型態高點才算確認，跌破型態低點失效；偏空反之。</li><li>盤整區的型態參考價值低，型態不是買賣建議。</li></ul>'],
    'k-adam': ['亞當理論怎麼看', '<p>亞當理論（J. Welles Wilder）的第二次反射：把過去一段走勢以目前價格為軸心，水平＋垂直翻轉，鏡射投影到未來。未來第 j 根投影價 ＝ 2×現價 − 過去第 j 根收盤價。</p><ul><li>起點自動抓最近波段低點（趨勢向上時）或高點（向下時），也可以自己改日期；起點不同，投影完全不同。</li><li>投影目標只是「走勢重演會到哪」的參考，沒有統計保證，市場不會照鏡子走。</li><li>配合通道、關鍵價位一起看，不要單靠鏡射下單；這不是買賣建議。</li></ul>'],
    'k-bb': ['布林通道怎麼看', '<ul><li><b>中軌</b>＝20 日收盤平均（20 日均線），<b>上下軌</b>＝中軌 ± 2 倍 20 日收盤標準差（母體標準差）。週期與倍數可以在布林通道區自己改。</li><li><b>%B</b> 是價格在通道裡的位置：1＝上軌、0.5＝中軌、0＝下軌；超過 1 突破上軌、小於 0 跌破下軌。強趨勢裡價格會沿著上軌走，碰上軌不代表要跌。</li><li><b>帶寬</b>＝（上軌 − 下軌）÷ 中軌，代表波動大小；帶寬擠到很窄（擠壓）是波動壓縮，回測（2019 起 42 次）擠壓後 20 日幅度平均 4.6%、不比平常 5.0% 大，不要預設大行情；帶寬很寬代表波動劇烈、追價風險高。</li><li>只顯示台指期日 K 狀態，不改法人選擇權燈號，也不是買賣建議。</li></ul>'],
    'k-deduct': ['扣抵值對行情有什麼影響','<ul><li><b>功能用途：</b>提前算未來均線支撐／壓力會被扣抵推到哪、價格守哪個門檻、金叉死叉快不快出現，先準備拉回守哪、反彈卡哪；不是預測漲跌的買賣訊號。</li><li><b>支撐／壓力會自己移：</b>支撐均線被扣抵往上抬＝地板升高、拉回好守（助漲）；往下沉＝地板退、拉回容易續弱（助跌）。壓力往下壓＝天花板降低、突破門檻變低但反壓更近；往上退＝要追更遠才碰到。</li><li><b>金叉／死叉：</b>卡上算價格不動時扣抵幾天後會把短線均線推過長線均線；交叉是扣抵推的也要看價格有沒有跟上，不要只看交叉就追。</li><li><b>扣抵值</b>＝明天均線要扣掉的舊收盤，明日收盤高於它均線往上、低於它往下；影響點數＝（現價－扣抵值）÷天數。</li><li>盤中用即時價暫算、即時更新；未來5/20日投影假設價格不動，是均線數學不是價格預測。</li></ul>'],
    'k-turn': ['轉折判讀怎麼看', '<ul><li><b>5MA</b>＝最近5天收盤平均，短線成本線。</li><li><b>扣抵</b>＝明天5MA會扣掉哪一天的舊收盤；明日收盤高於扣抵值，5MA續往上，低於它就轉下（扣抵扭轉）。</li><li><b>空方轉折確認</b>要跌破5MA＋扣抵扭轉同時成立；只成立一個是警戒。</li><li><b>不過高長上引線</b>：高點沒過前5日高、上引線又長，代表上方賣壓；<b>測壓</b>是碰近10日高點壓力收不上去的次數，3次不過列警戒、收盤站上壓力轉強。</li><li>回測三條空方規則反而偏漲，只能降部位警戒、不能做空，見⑦準確度。</li></ul>'],
    'k-abby': ['Abby空軍守則怎麼看', '<ul><li><b>掃盤</b>：夜盤量縮時價格掃破前高/前低又快速猴回區間，是掃停損流動性；午夜12點前不追假突破，等12點後還守在區間外才算真突破。</li><li><b>Tempo</b>：1H/4H/1D方向一致＋速度強＝順勢，逆勢危險；大壓力區上下刷先等方向。</li><li><b>保本</b>：獲利達門檻把停損移到開倉價，交易計畫頁有提醒與一鍵按鈕。</li><li>獨立標註、不改燈號，回測見⑦準確度。</li></ul>'],
    'k-yuno': ['YUNO小浪計數怎麼看', '<ul><li><b>計數</b>：大3自34,816起、小3到40,111、小4低38,400；站上40,111小5確認、目標40,500–40,800，失守38,400劇本受損、跌破34,816作廢。數浪主觀，本站只自動判讀價位距離/觸發。</li><li><b>階梯</b>：支撐39,450/布林中(自動)/38,888/38,400，壓力39,760/34均(自動)/40,111/SAR(自動)。</li><li><b>MACD</b>：15分/5分用5分K含夜盤真算，死叉只當不追警示（回測5分死叉無預測力）；週線綠柱縮小≠見底。</li><li>獨立標註、不改燈號，回測見⑦準確度。</li></ul>'],
    'page-kline': ['K 線怎麼看', '<ul><li>上面可以切換 5／15／30／60／120／180 分、日、週、月 K。分 K 預設只看日盤（08:45–13:45），可以切成含夜盤。</li><li>每一根：紅＝收比開高（漲），綠＝收比開低（跌）；上下細線是最高、最低價；下面柱子是成交量。</li><li>均線按鈕可以開關 5、10、20、60、120、240；虛線是 20 成本線。</li><li>日 K 另有型態指標：50/200 日線、一目均衡雲帶、KD 與自動判斷的關鍵價位（支撐／壓力／頸線候選，可手動覆寫），在圖下方「型態指標」區看完整清單與依據。</li><li>K 棒很多時用「往前看」拉桿回看以前。</li><li>虛線是你在「交易計畫」裡勾選要畫上來的進場、停損、停利價。</li></ul>'],
  });
})();
