/* ② K 線：多週期（5／15／30／60 分、日、週、月）＋常用均線＋平均成本線 */
(() => {
  const TF = [['5', '5 分'], ['15', '15 分'], ['30', '30 分'], ['60', '60 分'], ['D', '日'], ['W', '週'], ['M', '月']];
  const MAS = [[5, '#f5c518'], [10, '#ff8a3d'], [20, '#6c9cff'], [60, '#c77dff'], [120, '#35c3d0'], [240, '#e6e6e6']];
  const COST_COL = '#ff6fb5';
  const kpi = (x, label, val, sub, c = '') => `<button class="kpi" data-x="${x}"><span>${label}</span><b class="${c}">${val}</b><small>${sub}</small></button>`;
  const ld = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v) } catch (e) { return d } };
  const sv = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch (e) {} };
  let st = Object.assign({ tf: 'D', n: 120, off: 0, night: false, ma: [5, 10, 20, 60], cost: true }, ld('txo.k2', {}));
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
<section class="sec"><h2>均線、成本線怎麼看</h2><ul class="cmp-why">
<li><b>均線</b>＝最近 N 根 K 棒收盤價的平均。5、10 看短線，20、60 看波段（約一個月、一季），120、240 看長線（半年、一年，日 K 時又叫半年線、年線）。</li>
<li>價格在均線上面＝這段期間買的人大多賺錢；短天期均線由下往上穿過長天期叫<b>黃金交叉</b>，反過來叫<b>死亡交叉</b>。</li>
<li>均線由短到長、由上往下排（5 &gt; 10 &gt; 20 &gt; 60…）叫<b>多頭排列</b>，趨勢向上；反過來是<b>空頭排列</b>。</li>
<li><b>20 成本（粉紅線）</b>：最近 20 根 K 棒「每根的平均價 × 成交量」加總再除以總量，也就是用成交量加權的平均價（VWAP），可以想成<b>這段期間進場的人平均買在哪</b>。和 20 均線的差別是：均線每根一樣重，成本線<b>量大的那幾根算比較重</b>，所以更接近真實的平均持有成本。現價在成本上面，賣壓通常較小；跌破成本，反彈到成本附近常有解套賣壓。</li>
</ul></section>${srcNote()}`;
    bind(el);
    Store.load('plans').then(plans => draw($('kc2'), k, s0, mas, cost, plans.filter(p => p.show))).catch(() => draw($('kc2'), k, s0, mas, cost, []));
  }
  function head() {
    const needM = !['D', 'W', 'M'].includes(st.tf);
    return `<div class="seg">${TF.map(([v, t]) => `<button data-tf="${v}" class="${v === st.tf ? 'on' : ''}">${t}</button>`).join('')}
${needM ? `<button data-night class="${st.night ? 'on' : ''}">夜盤：${st.night ? '顯示中' : '不顯示'}</button>` : ''}</div>
<div class="seg"><span class="muted">顯示</span>${[60, 120, 240].map(v => `<button data-kn="${v}" class="${v === st.n ? 'on' : ''}">${v} 根</button>`).join('')}</div>
<div class="seg"><span class="muted">均線</span>${MAS.map(([p, c]) => `<button data-ma="${p}" class="${st.ma.includes(p) ? 'on' : ''}" style="border-left:4px solid ${c}">${p}</button>`).join('')}
<button data-cost class="${st.cost ? 'on' : ''}" style="border-left:4px solid ${COST_COL}">20 成本</button><button data-x="k-cost2" aria-label="成本線說明">？</button></div>`;
  }
  function bind(el) {
    const re = () => { sv('txo.k2', st); render(el) };
    el.querySelectorAll('[data-tf]').forEach(b => b.onclick = () => { st.tf = b.dataset.tf; st.off = 0; re() });
    el.querySelectorAll('[data-kn]').forEach(b => b.onclick = () => { st.n = +b.dataset.kn; st.off = 0; re() });
    el.querySelectorAll('[data-ma]').forEach(b => b.onclick = () => { const p = +b.dataset.ma; st.ma = st.ma.includes(p) ? st.ma.filter(x => x !== p) : [...st.ma, p].sort((a, b) => a - b); re() });
    el.querySelector('[data-cost]')?.addEventListener('click', () => { st.cost = !st.cost; re() });
    el.querySelector('[data-night]')?.addEventListener('click', () => { st.night = !st.night; st.off = 0; re() });
    el.querySelector('[data-klast]')?.addEventListener('click', () => { st.off = 0; re() });
    const r = el.querySelector('#koff'); if (r) r.onchange = () => { st.off = +r.max - +r.value; re() };
  }

  function draw(box, k, s0, mas, cost, plans) {
    if (!box) return;
    const W = Chart.W(box), H = W < 500 ? 280 : 360, VH = 56, padR = 58, padT = 10;
    const lines = plans.flatMap(p => [p.entry, p.stop, p.target]).filter(Boolean);
    const seg = a => a.slice(s0, s0 + k.length);
    const shown = [...st.ma.map(p => seg(mas[p])), ...(st.cost ? [seg(cost)] : [])];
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
    for (const [p, c] of MAS) if (st.ma.includes(p)) g += path(seg(mas[p]), c);
    if (st.cost) g += path(seg(cost), COST_COL, 1.8, 'stroke-dasharray="6 3"');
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
      $('kinfo2').innerHTML = `<b>${lab(b)}${b.night ? '（夜盤）' : ''}</b>　開 ${n(b.o)}　高 ${n(b.h)}　低 ${n(b.l)}　收 <b class="${cls(b.c - pc)}">${n(b.c)}（${s(b.c - pc)}）</b>　量 ${n(b.v)} 口${b.live ? '（今天，即時）' : ''}<br>${maTxt}${st.cost && cost[gi] != null ? `　<span style="color:${COST_COL}">20 成本 ${n(cost[gi])}</span>` : ''}`;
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
    'page-kline': ['K 線怎麼看', '<ul><li>上面可以切換 5／15／30／60 分、日、週、月 K。分 K 預設只看日盤（08:45–13:45），可以切成含夜盤。</li><li>每一根：紅＝收比開高（漲），綠＝收比開低（跌）；上下細線是最高、最低價；下面柱子是成交量。</li><li>均線按鈕可以開關 5、10、20、60、120、240；粉紅虛線是 20 成本線。</li><li>K 棒很多時用「往前看」拉桿回看以前。</li><li>虛線是你在「交易計畫」裡勾選要畫上來的進場、停損、停利價。</li></ul>'],
  });
})();
