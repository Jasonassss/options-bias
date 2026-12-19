/* ② K 線：多週期（5／15／30／60 分、日、週、月）＋常用均線＋平均成本線
   ＋台指期日 K 型態指標（50/200 日線、一目均衡雲帶、KD、可自訂關鍵價位與費氏時間窗） */
(() => {
  const TF = [['5', '5 分'], ['15', '15 分'], ['30', '30 分'], ['60', '60 分'], ['D', '日'], ['W', '週'], ['M', '月']];
  const MAS = [[5, '#f5c518'], [10, '#ff8a3d'], [20, '#6c9cff'], [60, '#c77dff'], [120, '#35c3d0'], [240, '#e6e6e6']];
  const COST_COL = '#ff6fb5';
  const kpi = (x, label, val, sub, c = '') => `<button class="kpi" data-x="${x}"><span>${label}</span><b class="${c}">${val}</b><small>${sub}</small></button>`;
  const ld = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v) } catch (e) { return d } };
  const sv = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch (e) {} };
  let st = Object.assign({ tf: 'D', n: 120, off: 0, night: false, ma: [5, 10, 20, 60], cost: true }, ld('txo.k2', {}));
  // 型態指標設定：開關與使用者自己判斷的關鍵價位（左肩／頭部／頸線／費氏起算日），存在這台裝置
  let pat = Object.assign({ cloud: true, ma50200: true, levels: true, left: '', head: '', neck: '', fibStart: '' }, ld('txo.pattern.v1', {}));
  const PAT_COL = { ma50: '#ff6b6b', ma200: '#4dd0e1', neck: '#f5c518', head: '#ff8a3d', left: '#c77dff', target: '#35d07f' };
  const cacheD = { d: null, m5: null, loading: {} };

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
    const cloudB = bars.map((_, i) => i < 26 ? null : mid(i - 26, 52));
    let cross = null;
    for (let i = 1; i < bars.length; i++) {
      if (ma50[i - 1] == null || ma200[i - 1] == null || ma50[i] == null || ma200[i] == null) continue;
      const a = ma50[i - 1] - ma200[i - 1], b = ma50[i] - ma200[i];
      if (a > 0 && b <= 0) cross = { t: bars[i].t, type: '死亡交叉' };
      if (a < 0 && b >= 0) cross = { t: bars[i].t, type: '黃金交叉' };
    }
    return { bars, ma50, ma200, kd, ten, kij, cloudA, cloudB, cross };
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
  const patLevels = () => {
    const left = +pat.left || null, head = +pat.head || null, neck = +pat.neck || null;
    const target = head && neck && head > neck ? neck - (head - neck) : null;
    return { left, head, neck, target };
  };
  function patternSection(ind) {
    const bars = ind.bars, L = bars[bars.length - 1], i = bars.length - 1;
    if (!L || bars.length < 200) return `<section class="sec" id="pattern-ind"><h2>型態指標：50/200 日線・一目均衡・KD</h2><p class="muted">台指期日 K 不足 200 根，還算不出 200 日線。</p></section>`;
    const m50 = ind.ma50[i], m200 = ind.ma200[i], diff = m50 - m200, kd = ind.kd[i];
    const top = Math.max(ind.cloudA[i], ind.cloudB[i]), bot = Math.min(ind.cloudA[i], ind.cloudB[i]);
    const cloudPos = L.c > top ? '雲帶上方' : L.c < bot ? '雲帶下方' : '雲帶裡面';
    const maState = diff > 0 ? '50 日線還在 200 日線上方（尚未死叉）' : '50 日線已在 200 日線下方（死叉後）';
    const near = Math.abs(diff) / L.c < 0.005 ? `，兩線只差 ${n(Math.abs(diff))} 點，接近交叉` : '';
    const kdState = kd.k >= kd.d ? 'K 在 D 上方（短線動能偏強）' : 'K 在 D 下方（短線動能偏弱）';
    const { left, head, neck, target } = patLevels(), fib = fibInfo(bars);
    const levelTxt = neck
      ? `現價距頸線 ${n(neck)}：${s(L.c - neck)} 點（在頸線${L.c >= neck ? '上方' : '下方'}）`
        + (left ? `；距左肩 ${n(left)}：${s(L.c - left)} 點` : '')
        + (head ? `；距頭部 ${n(head)}：${s(L.c - head)} 點，突破並站穩頭部才算型態失效` : '')
        + (target ? `；標準測量目標 ${n(target)}（頸線 −（頭部 − 頸線），只是測量值、不是保證會到）` : '；再填頭部價位就會算標準測量目標')
        + '。'
      : '尚未設定頸線／頭部：填好下面價位後，這裡會算距頸線、測量目標與失效條件。系統不會自動認定頭肩頂，左肩／頭部／頸線要你自己判斷。';
    return `<section class="sec" id="pattern-ind"><h2>型態指標：50/200 日線・一目均衡・KD</h2>
<p>台指期日 K（${L.t} 收 <b>${n(L.c)}</b>）：${maState}${near}；價格在<b>${cloudPos}</b>；${kdState}。這是狀態顯示，不是買賣訊號，也不改法人選擇權燈號。</p>
<div class="kpis">
${kpi('k-pattern', '50 日均線', n(m50), `現價 ${s(L.c - m50)} 點`, cls(L.c - m50))}
${kpi('k-pattern', '200 日均線', n(m200), `現價 ${s(L.c - m200)} 點`, cls(L.c - m200))}
${kpi('k-pattern', '50 − 200 日線', s(diff), ind.cross ? `最近交叉：${ind.cross.t} ${ind.cross.type}` : '尚無交叉紀錄', cls(diff))}
${kpi('k-pattern', 'KD（9,3,3）', `K ${kd.k.toFixed(1)}`, `D ${kd.d.toFixed(1)}・${kd.k >= 80 ? '高檔區，鈍化時要小心' : kd.k <= 20 ? '低檔區' : kd.k >= kd.d ? 'K 在 D 上方' : 'K 在 D 下方'}`, cls(kd.k - kd.d))}
${kpi('k-pattern', '一目均衡雲帶', `${n(bot)}–${n(top)}`, `價格在${cloudPos}；轉換線 ${n(ind.ten[i])}／基準線 ${n(ind.kij[i])}`, L.c > top ? 'r' : L.c < bot ? 'g' : '')}
</div>
<div class="calc"><p><b>關鍵價位狀態：</b>${levelTxt}</p>
<p><b>費氏時間窗（只當提醒）：</b>起算日 ${fib.start}${fib.auto ? '（自動帶入近 60 日最低點那天，可改）' : ''}，到最新一根已過 ${fib.elapsed} 個交易日；+21 個交易日約 ${fib.d21.t}${fib.d21.est ? '（估算，只跳週末、未扣台股假日）' : ''}，+34 個交易日約 ${fib.d34.t}${fib.d34.est ? '（估算，只跳週末、未扣台股假日）' : ''}。時間到不代表一定轉折。</p></div>
<form class="form" id="patForm"><div class="g3">
<label>左肩價位<input id="patLeft" type="number" inputmode="numeric" min="0" step="1" value="${esc(pat.left)}" placeholder="自己判斷的價位"></label>
<label>頭部價位<input id="patHead" type="number" inputmode="numeric" min="0" step="1" value="${esc(pat.head)}" placeholder="自己判斷的價位"></label>
<label>頸線價位<input id="patNeck" type="number" inputmode="numeric" min="0" step="1" value="${esc(pat.neck)}" placeholder="自己判斷的價位"></label>
</div><div class="g3">
<label>費氏起算日<input id="patFib" type="date" max="${L.t}" value="${esc(pat.fibStart || fib.start)}"></label>
</div>
<div class="seg"><button type="submit" class="pri">儲存價位</button><button type="button" id="patClear">清除價位</button><span class="muted">存在這台裝置；雲帶、50/200 日線與關鍵價位畫在日 K 圖上（切到「日」看），開關在上方。</span></div></form>
<ul class="cmp-why">
<li><b>50/200 日線：</b>50 日線由上往下穿過 200 日線叫死亡交叉，反過來叫黃金交叉；這是落後指標，交叉出現時趨勢通常已經走一段。</li>
<li><b>一目均衡雲帶：</b>價格在雲帶上方偏強、下方偏弱、裡面是盤整區；雲帶本身常被當成支撐／壓力區（轉換線 9、基準線 26、先行帶 52）。</li>
<li><b>KD：</b>K 在 D 上方短線動能偏強，反之偏弱；80 以上高檔、20 以下低檔，強趨勢裡會鈍化，不要單靠 KD 摸頭摸底。</li>
<li><b>頸線與測量目標：</b>反彈過不了前高、再跌破頸線，型態才算偏空確認；突破並站穩頭部，型態失效。測量目標只是把型態高度往下量，不是保證。</li>
</ul></section>`;
  }

  // ---------- 畫面 ----------
  async function render(el) {
    const needM = !['D', 'W', 'M'].includes(st.tf);
    if (!cacheD.d && cacheD.d !== false) { el.innerHTML = '<p class="empty">載入 K 線中…</p>'; await load('d') }
    if (needM && !cacheD.m5 && cacheD.m5 !== false) { el.innerHTML = '<p class="empty">載入分 K 中…</p>'; await load('m5') }
    const all = bars();
    if (!all.length) {
      el.innerHTML = head() + `<p class="empty">${needM ? '分 K 資料還沒準備好（每天盤後從期交所每筆成交資料產生，第一次要等排程跑完）。' : '沒有 K 線資料'}</p>`; bind(el); return;
    }
    const C = all.map(b => b.c), mas = {}; for (const [p] of MAS) mas[p] = Calc.sma(C, p);
    const cost = Calc.vwap(all, 20);
    const maxOff = Math.max(0, all.length - st.n); st.off = Math.min(st.off, maxOff);
    const e = all.length - st.off, s0 = Math.max(0, e - st.n), k = all.slice(s0, e), L = all[all.length - 1];
    const lastMA = p => mas[p][mas[p].length - 1], c20 = cost[cost.length - 1];
    const on = st.ma.filter(p => lastMA(p) != null);
    const ind = indicators(dailyBars());
    const above = on.filter(p => L.c >= lastMA(p));
    const order = on.slice().sort((a, b) => a - b).map(lastMA);
    const bull = order.length > 1 && order.every((v, i) => !i || order[i - 1] >= v), bear = order.length > 1 && order.every((v, i) => !i || order[i - 1] <= v);

    el.innerHTML = head() + `
<section class="hero"><h1>${n(L.c)}，站上 ${above.length}／${on.length} 條均線${bull ? '，<span class="r">多頭排列</span>' : bear ? '，<span class="g">空頭排列</span>' : ''}</h1>
<p>${c20 != null ? `最近 20 ${unit()}的平均成本約 <b>${n(c20)}</b>，現價${L.c >= c20 ? '在上面，這段期間進場的人多數賺錢' : '在下面，這段期間進場的人多數被套'}（${s(L.c - c20)} 點）。` : ''}</p></section>
<div class="chart" id="kc2"></div><p class="kinfo" id="kinfo2">在圖上滑動或點一下，看那根 K 棒的開高低收和均線。</p>
${all.length > st.n ? `<div class="seg"><span class="muted">往前看</span><input type="range" id="koff" min="0" max="${maxOff}" value="${maxOff - st.off}" style="flex:1;min-width:160px"><button data-klast>回到最新</button></div>` : ''}
<div class="kpis">
${on.map(p => kpi('k-ma2', `${p} ${unit()}均線`, n(lastMA(p)), L.c >= lastMA(p) ? `價格在上面（${s(L.c - lastMA(p))}）` : `價格在下面（${s(L.c - lastMA(p))}）`, cls(L.c - lastMA(p)))).join('')}
${c20 != null ? kpi('k-cost2', `20 ${unit()}平均成本`, n(c20), `現價 ${s(L.c - c20)} 點`, cls(L.c - c20)) : ''}
</div>
${patternSection(ind)}
<section class="sec"><h2>均線、成本線怎麼看</h2><ul class="cmp-why">
<li><b>均線</b>＝最近 N 根 K 棒收盤價的平均。5、10 看短線，20、60 看波段（約一個月、一季），120、240 看長線（半年、一年，日 K 時又叫半年線、年線）。</li>
<li>價格在均線上面＝這段期間買的人大多賺錢；短天期均線由下往上穿過長天期叫<b>黃金交叉</b>，反過來叫<b>死亡交叉</b>。</li>
<li>均線由短到長、由上往下排（5 &gt; 10 &gt; 20 &gt; 60…）叫<b>多頭排列</b>，趨勢向上；反過來是<b>空頭排列</b>。</li>
<li><b>20 成本（粉紅線）</b>：最近 20 根 K 棒「每根的平均價 × 成交量」加總再除以總量，也就是用成交量加權的平均價（VWAP），可以想成<b>這段期間進場的人平均買在哪</b>。和 20 均線的差別是：均線每根一樣重，成本線<b>量大的那幾根算比較重</b>，所以更接近真實的平均持有成本。現價在成本上面，賣壓通常較小；跌破成本，反彈到成本附近常有解套賣壓。</li>
</ul></section>${srcNote()}`;
    bind(el);
    Store.load('plans').then(plans => draw($('kc2'), k, s0, mas, cost, plans.filter(p => p.show), ind)).catch(() => draw($('kc2'), k, s0, mas, cost, [], ind));
  }
  function head() {
    const needM = !['D', 'W', 'M'].includes(st.tf);
    return `<div class="seg">${TF.map(([v, t]) => `<button data-tf="${v}" class="${v === st.tf ? 'on' : ''}">${t}</button>`).join('')}
${needM ? `<button data-night class="${st.night ? 'on' : ''}">夜盤：${st.night ? '顯示中' : '不顯示'}</button>` : ''}</div>
<div class="seg"><span class="muted">顯示</span>${[60, 120, 240].map(v => `<button data-kn="${v}" class="${v === st.n ? 'on' : ''}">${v} 根</button>`).join('')}</div>
<div class="seg"><span class="muted">均線</span>${MAS.map(([p, c]) => `<button data-ma="${p}" class="${st.ma.includes(p) ? 'on' : ''}" style="border-left:4px solid ${c}">${p}</button>`).join('')}
<button data-cost class="${st.cost ? 'on' : ''}" style="border-left:4px solid ${COST_COL}">20 成本</button><button data-x="k-cost2" aria-label="成本線說明">？</button></div>
<div class="seg"><span class="muted">型態指標（日 K）</span>
<button data-pat="cloud" class="${pat.cloud ? 'on' : ''}">一目均衡雲帶</button>
<button data-pat="ma50200" class="${pat.ma50200 ? 'on' : ''}" style="border-left:4px solid ${PAT_COL.ma50}">50/200 日線</button>
<button data-pat="levels" class="${pat.levels ? 'on' : ''}" style="border-left:4px solid ${PAT_COL.neck}">關鍵價位</button>
<button data-x="k-pattern" aria-label="型態指標說明">？</button></div>`;
  }
  function bind(el) {
    const re = () => { sv('txo.k2', st); render(el) };
    el.querySelectorAll('[data-tf]').forEach(b => b.onclick = () => { st.tf = b.dataset.tf; st.off = 0; re() });
    el.querySelectorAll('[data-kn]').forEach(b => b.onclick = () => { st.n = +b.dataset.kn; st.off = 0; re() });
    el.querySelectorAll('[data-ma]').forEach(b => b.onclick = () => { const p = +b.dataset.ma; st.ma = st.ma.includes(p) ? st.ma.filter(x => x !== p) : [...st.ma, p].sort((a, b) => a - b); re() });
    el.querySelector('[data-cost]')?.addEventListener('click', () => { st.cost = !st.cost; re() });
    el.querySelector('[data-night]')?.addEventListener('click', () => { st.night = !st.night; st.off = 0; re() });
    el.querySelectorAll('[data-pat]').forEach(b => b.onclick = () => { pat[b.dataset.pat] = !pat[b.dataset.pat]; sv('txo.pattern.v1', pat); render(el) });
    const pf = el.querySelector('#patForm');
    if (pf) pf.onsubmit = e => {
      e.preventDefault();
      pat.left = el.querySelector('#patLeft').value; pat.head = el.querySelector('#patHead').value;
      pat.neck = el.querySelector('#patNeck').value; pat.fibStart = el.querySelector('#patFib').value;
      sv('txo.pattern.v1', pat); render(el);
    };
    el.querySelector('#patClear')?.addEventListener('click', () => { pat.left = pat.head = pat.neck = pat.fibStart = ''; sv('txo.pattern.v1', pat); render(el) });
    el.querySelector('[data-klast]')?.addEventListener('click', () => { st.off = 0; re() });
    const r = el.querySelector('#koff'); if (r) r.onchange = () => { st.off = +r.max - +r.value; re() };
  }

  function draw(box, k, s0, mas, cost, plans, ind) {
    if (!box) return;
    const W = Chart.W(box), H = W < 500 ? 280 : 360, VH = 56, padR = 58, padT = 10;
    const seg = a => a.slice(s0, s0 + k.length);
    // 型態指標只畫在日 K（數值以台指期日 K 計算，其他週期不硬套）
    const showPat = st.tf === 'D' && ind;
    const lv = patLevels();
    const patLines = showPat && pat.levels
      ? [[lv.neck, PAT_COL.neck, '頸線'], [lv.head, PAT_COL.head, '頭部'], [lv.left, PAT_COL.left, '左肩'], [lv.target, PAT_COL.target, '測量目標']].filter(([v]) => v)
      : [];
    const lines = [...plans.flatMap(p => [p.entry, p.stop, p.target]).filter(Boolean), ...patLines.map(([v]) => v)];
    const shown = [...st.ma.map(p => seg(mas[p])), ...(st.cost ? [seg(cost)] : []),
      ...(showPat && pat.ma50200 ? [seg(ind.ma50), seg(ind.ma200)] : []),
      ...(showPat && pat.cloud ? [seg(ind.cloudA), seg(ind.cloudB)] : [])];
    const inView = shown.flat().filter(v => v != null);
    let lo = Math.min(...k.map(b => b.l)), hi = Math.max(...k.map(b => b.h));
    // 均線只在差不多範圍內才撐開座標，避免 240 均線離太遠把 K 棒壓扁
    const span = hi - lo; for (const v of [...inView, ...lines]) { if (v > lo - span * .4 && v < hi + span * .4) { lo = Math.min(lo, v); hi = Math.max(hi, v) } }
    const pad = (hi - lo) * .05; lo -= pad; hi += pad;
    const y = Chart.scale(lo, hi, H - 4, padT), bw = (W - padR) / k.length, x = i => i * bw + bw / 2;
    const vmax = Math.max(...k.map(b => b.v), 1), vy = v => H + VH - v / vmax * (VH - 6);
    let g = `<svg width="${W}" height="${H + VH + 18}" role="img" aria-label="台指期 K 線圖"><defs><clipPath id="kclip"><rect x="0" y="0" width="${W - padR}" height="${H}"/></clipPath></defs>`;
    for (const t of Chart.ticks(lo, hi, 5)) g += `<line x1="0" x2="${W - padR}" y1="${y(t)}" y2="${y(t)}" class="grid"/><text x="${W - padR + 4}" y="${y(t) + 4}" class="ax">${n(t)}</text>`;
    // 換日（分 K）或換年（日 K 以上）畫淡淡的分隔線
    k.forEach((b, i) => { if (i && (st.tf.match(/\d/) ? b.t.slice(0, 10) !== k[i - 1].t.slice(0, 10) && !b.night : b.t.slice(0, 4) !== k[i - 1].t.slice(0, 4))) g += `<line x1="${i * bw}" x2="${i * bw}" y1="${padT}" y2="${H + VH}" stroke="#ffffff18"/>` });
    k.forEach((b, i) => {
      const up = b.c >= b.o, col = up ? '#ff4d4f' : '#35d07f', w = Math.max(1, bw * .65);
      g += `<line x1="${x(i)}" x2="${x(i)}" y1="${y(b.h)}" y2="${y(b.l)}" stroke="${col}"/><rect x="${x(i) - w / 2}" y="${y(Math.max(b.o, b.c))}" width="${w}" height="${Math.max(1, Math.abs(y(b.o) - y(b.c)))}" fill="${col}"/>`;
      g += `<rect x="${x(i) - w / 2}" y="${vy(b.v)}" width="${w}" height="${H + VH - vy(b.v)}" fill="${col}" opacity=".45"/>`;
    });
    const path = (a, col, wd = 1.4, dash = '') => { const p = a.map((v, i) => v == null ? null : `${x(i).toFixed(1)},${y(v).toFixed(1)}`).filter(Boolean); return p.length > 1 ? `<polyline clip-path="url(#kclip)" points="${p.join(' ')}" fill="none" stroke="${col}" stroke-width="${wd}" ${dash}/>` : '' };
    if (showPat && pat.cloud) {
      // 雲帶：先行帶 A 在 B 上方填淡紅（偏多）、下方填淡綠（偏空），依台灣紅漲綠跌
      const A = seg(ind.cloudA), B = seg(ind.cloudB); let run = [];
      const flush = () => {
        if (run.length > 1) {
          const upCloud = A[run[0]] >= B[run[0]];
          const pts = [...run.map(i => `${x(i).toFixed(1)},${y(A[i]).toFixed(1)}`),
            ...run.slice().reverse().map(i => `${x(i).toFixed(1)},${y(B[i]).toFixed(1)}`)].join(' ');
          g += `<polygon clip-path="url(#kclip)" points="${pts}" fill="${upCloud ? '#ff4d4f' : '#35d07f'}" opacity=".13"/>`;
        }
        run = [];
      };
      A.forEach((v, i) => {
        if (v == null || B[i] == null) { flush(); return }
        if (run.length && (A[run[0]] >= B[run[0]]) !== (v >= B[i])) flush();
        run.push(i);
      });
      flush();
      g += path(A, '#ff8a8b', 1, 'opacity=".55"') + path(B, '#6fe3a5', 1, 'opacity=".55"');
    }
    for (const [p, c] of MAS) if (st.ma.includes(p)) g += path(seg(mas[p]), c);
    if (st.cost) g += path(seg(cost), COST_COL, 1.8, 'stroke-dasharray="6 3"');
    if (showPat && pat.ma50200) g += path(seg(ind.ma50), PAT_COL.ma50, 1.8) + path(seg(ind.ma200), PAT_COL.ma200, 1.8);
    for (const [v, col, t] of patLines) if (v > lo && v < hi) g += `<line x1="0" x2="${W - padR}" y1="${y(v)}" y2="${y(v)}" stroke="${col}" stroke-dasharray="7 4"/><text x="4" y="${y(v) - 3}" class="ax" fill="${col}">${t} ${n(v)}</text>`;
    for (const p of plans) for (const [v, col, t] of [[p.entry, '#f5c518', '進場'], [p.stop, '#9aa0a6', '停損'], [p.target, '#ff8a3d', '停利']]) if (v && v > lo && v < hi) g += `<line x1="0" x2="${W - padR}" y1="${y(v)}" y2="${y(v)}" stroke="${col}" stroke-dasharray="5 4"/><text x="4" y="${y(v) - 3}" class="ax" fill="${col}">${t} ${n(v)}</text>`;
    const Lb = k[k.length - 1];
    g += `<rect x="${W - padR + 1}" y="${y(Lb.c) - 9}" width="${padR - 2}" height="18" rx="3" fill="#f5c518"/><text x="${W - padR + 4}" y="${y(Lb.c) + 4}" class="ax" fill="#1a1300">${n(Lb.c)}</text>`;
    g += `<text x="0" y="${H + VH + 14}" class="ax">${lab(k[0])}</text><text x="${W - padR}" y="${H + VH + 14}" class="ax" text-anchor="end">${lab(Lb)}</text>`;
    g += `<line id="kx2" x1="0" x2="0" y1="0" y2="${H + VH}" stroke="#ffffff55" visibility="hidden"/><rect width="${W - padR}" height="${H + VH}" fill="transparent" id="khit2"/></svg>`;
    box.innerHTML = g;
    const hit = box.querySelector('#khit2'), cx = box.querySelector('#kx2');
    const show = e => {
      const r = hit.getBoundingClientRect(), i = Math.max(0, Math.min(k.length - 1, Math.floor((e.clientX - r.left) / (r.width / k.length)))), b = k[i];
      cx.setAttribute('x1', x(i)); cx.setAttribute('x2', x(i)); cx.setAttribute('visibility', 'visible');
      const pc = i ? k[i - 1].c : b.o, gi = s0 + i;
      const maTxt = MAS.filter(([p]) => st.ma.includes(p) && mas[p][gi] != null).map(([p, c]) => `<span style="color:${c}">MA${p} ${n(mas[p][gi])}</span>`).join('　');
      const patTxt = st.tf === 'D' && ind && ind.ma50[gi] != null
        ? `<br><span style="color:${PAT_COL.ma50}">50 日線 ${n(ind.ma50[gi])}</span>　<span style="color:${PAT_COL.ma200}">200 日線 ${n(ind.ma200[gi])}</span>`
          + (ind.cloudA[gi] != null ? `　雲帶 ${n(Math.min(ind.cloudA[gi], ind.cloudB[gi]))}–${n(Math.max(ind.cloudA[gi], ind.cloudB[gi]))}` : '')
          + (ind.kd[gi] ? `　KD K ${ind.kd[gi].k.toFixed(1)}／D ${ind.kd[gi].d.toFixed(1)}` : '')
        : '';
      $('kinfo2').innerHTML = `<b>${lab(b)}${b.night ? '（夜盤）' : ''}</b>　開 ${n(b.o)}　高 ${n(b.h)}　低 ${n(b.l)}　收 <b class="${cls(b.c - pc)}">${n(b.c)}（${s(b.c - pc)}）</b>　量 ${n(b.v)} 口${b.live ? '（今天，即時）' : ''}<br>${maTxt}${st.cost && cost[gi] != null ? `　<span style="color:${COST_COL}">20 成本 ${n(cost[gi])}</span>` : ''}${patTxt}`;
    };
    hit.addEventListener('pointermove', show); hit.addEventListener('pointerdown', show);
  }
  function srcNote() {
    return `<p class="muted">資料：期交所台指期近月合約（日 K 取每天成交量最大的月合約日盤；分 K 由期交所每筆成交資料合成，每天盤後更新，網站從開始收集那天起累積）。白話說明只是幫你看懂，不是買賣建議。</p>`;
  }

  // 定時刷新：只有最新一根 K 棒真的變了（盤中即時）才重畫，避免一直重建畫面吃掉點擊
  let sig = '';
  const sigNow = () => { const k = S.market?.kline || [], b = k[k.length - 1]; return b ? [b.d, b.c, b.h, b.l, b.v].join() : '' };
  P.kline = {
    render(el) { sig = sigNow(); return render(el) },
    tick(el) {
      const now = sigNow(); if (now === sig || !['D', 'W', 'M'].includes(st.tf)) return; sig = now;
      const keep = $('kinfo2')?.innerHTML; render(el).then(() => { if (keep && $('kinfo2')) $('kinfo2').innerHTML = keep });
    },
  };
  Object.assign(X, {
    'k-ma2': ['均線', '<p>最近 N 根 K 棒收盤價的平均（日 K 就是 N 天）。</p><ul><li>5、10：短線（一、兩週）。20：約一個月（月線）。60：約一季（季線）。120：半年線。240：年線。</li><li>價格在均線上面＝這段期間買的人多數賺錢。</li><li>短均線在長均線上面而且由短到長依序往下排，叫多頭排列；反過來叫空頭排列。</li></ul>'],
    'k-cost2': ['20 成本是什麼', '<p>「20 成本」＝最近 20 根 K 棒的<b>成交量加權平均價</b>（VWAP）：每根 K 棒取（最高＋最低＋收盤）÷3 當作那根的平均成交價，乘上成交量加總，再除以總成交量。</p><ul><li>可以想成：<b>最近 20 根 K 棒期間進場的人，平均買在哪裡</b>。日 K 就是最近 20 個交易日（約一個月）。</li><li>和 20 均線的差別：20 均線每天一樣重；20 成本是<b>量大的日子比重大</b>，更貼近大家真正的持有成本。</li><li>現價在成本上面：這段期間進場的人多數賺錢，賣壓較小，常被當成支撐。</li><li>現價在成本下面：多數人被套，反彈到成本附近時，解套的賣壓常讓價格過不去，常被當成壓力。</li></ul><p class="muted">這是用公開的價量估算，不是真的知道「主力」的成本。</p>'],
    'k-pattern': ['型態指標怎麼看', '<ul><li><b>50/200 日線</b>：50 日線下穿 200 日線是死亡交叉、上穿是黃金交叉；是落後指標，交叉時趨勢通常已走一段。</li><li><b>一目均衡雲帶</b>（轉換線 9、基準線 26、先行帶 52）：價格在雲帶上方偏強、下方偏弱、裡面盤整；雲帶常當支撐／壓力區。</li><li><b>KD(9,3,3)</b>：K 在 D 上方短線動能偏強；80 以上高檔、20 以下低檔，強趨勢會鈍化。</li><li><b>左肩／頭部／頸線</b>要自己判斷填入，系統不自動認定頭肩頂；填好會算距頸線、標準測量目標（頸線 −（頭部 − 頸線））與失效條件（突破站穩頭部）。</li><li><b>費氏時間窗</b>：從起算日往後數 21／34 個交易日，只當提醒，時間到不代表一定轉折。</li><li>這些只顯示台指期狀態，不改法人選擇權燈號，也不是買賣建議。</li></ul>'],
    'page-kline': ['K 線怎麼看', '<ul><li>上面可以切換 5／15／30／60 分、日、週、月 K。分 K 預設只看日盤（08:45–13:45），可以切成含夜盤。</li><li>每一根：紅＝收比開高（漲），綠＝收比開低（跌）；上下細線是最高、最低價；下面柱子是成交量。</li><li>均線按鈕可以開關 5、10、20、60、120、240；粉紅虛線是 20 成本線。</li><li>日 K 另有型態指標：50/200 日線、一目均衡雲帶、KD 與可自訂的關鍵價位（左肩／頭部／頸線），在圖下方「型態指標」區看數值與填價位。</li><li>K 棒很多時用「往前看」拉桿回看以前。</li><li>虛線是你在「交易計畫」裡勾選要畫上來的進場、停損、停利價。</li></ul>'],
  });
})();
