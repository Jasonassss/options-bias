/* 波動・恐慌指數（台指 VIX）與末日・結算：兩個分頁＋總覽小卡 */
const Vol = (() => {
  const ZONES = [[0, 15, '平靜', 'z0'], [15, 22, '正常', 'z1'], [22, 30, '偏高', 'z2'], [30, 999, '恐慌', 'z3']];
  const zoneOf = v => ZONES.find(z => v >= z[0] && v < z[1]) || ZONES[3];
  const ADVICE = {
    z0: ['權利金便宜', '買方划算：買保險或買突破的成本低；賣方收的權利金少，風險報酬不划算。'],
    z1: ['權利金合理', '買賣雙方都沒有明顯便宜可撿，照自己的方向判斷做就好。'],
    z2: ['權利金偏貴', '買方要看得更準才賺得到；賣方收得比較多，但記得設停損或用價差。'],
    z3: ['權利金很貴', '買方容易「方向看對還是賠」：恐慌退燒時 IV 下降，權利金會一起縮水。賣方收得多，但行情可能非常大，一定要用價差或嚴格停損。'],
  };
  const pctOf = (a, v) => a.length ? a.filter(x => x <= v).length / a.length * 100 : null; // 含今日同值計入，與①global百分位同口徑（37.88/78天=62.8→63）
  const U = () => S.chain?.underlying?.price;
  const vixList = () => (S.market?.vix || []).filter(x => x && x.v > 0).sort((a, b) => a.d < b.d ? -1 : 1);
  // 台指期日 K 的 20 日實際波動（年化 %）
  function hv20() {
    const c = (S.market?.kline || []).filter(b => !b.live && b.c > 0).map(b => b.c);
    if (c.length < 22) return null;
    const r = []; for (let i = c.length - 20; i < c.length; i++) r.push(Math.log(c[i] / c[i - 1]));
    const m = r.reduce((a, b) => a + b, 0) / r.length;
    return Math.sqrt(r.reduce((a, b) => a + (b - m) ** 2, 0) / (r.length - 1) * 252) * 100;
  }
  // 價平 IV（週選，%）
  function atmIV() {
    try { const g = Calc.gammaTable(S.chain), a = g.rows.find(r => r.k === S.chain.atm) || g.rows.reduce((m, r) => Math.abs(r.k - U()) < Math.abs(m.k - U()) ? r : m); return a?.iv ? a.iv * 100 : null } catch (e) { return null }
  }
  function stats() {
    const L = vixList(); if (!L.length) return null;
    const last = L.at(-1), vals = L.map(x => x.v), win = L.slice(-60);
    const peak = win.reduce((m, x) => x.v > m.v ? x : m, win[0]);
    const d5 = L.length > 5 ? last.v - L.at(-6).v : null;
    const z = zoneOf(last.v), hv = hv20(), iv = atmIV();
    const u = U() || (S.market?.kline || []).at(-1)?.c, dte = Calc.daysTo(S.chain.expiry_date);
    const mv = days => u ? u * last.v / 100 * Math.sqrt(days / 365) : null;
    return { L, last, vals, peak, d5, z, hv, iv, u, dte, pct: pctOf(vals, last.v), fromPeak: (last.v / peak.v - 1) * 100,
      mDay: u ? u * last.v / 100 / Math.sqrt(252) : null, mExp: mv(Math.max(dte, 1 / 24)), m30: mv(30) };
  }
  const trendTxt = st => { const d1 = st.L.length > 1 ? st.last.v - st.L.at(-2).v : null; return st.d5 == null ? '' : st.fromPeak < -20 && st.d5 < 0 ? '恐慌在降溫' : st.d5 > 3 || d1 > 1 ? '恐慌在升溫' : st.d5 < -3 || d1 < -1 ? '在回落' : '持平'; }; // 單日大跳（如12/23 +1.72）不可只看5日寫持平
  const flag = () => { const f = S.market?.flags?.vix; return !f ? '示範資料' : f === 'taifex' ? '期交所每日收盤（接上後端，每天自動更新）' : f.startsWith('snapshot') ? `期交所資料快照（${f.slice(9)}，接上後端後每天自動更新）` : f };
  const gauge = v => { const lo = 10, hi = 60, p = Math.min(98.5, Math.max(1.5, (v - lo) / (hi - lo) * 100)), w = z => (Math.min(z[1], hi) - Math.max(z[0], lo)) / (hi - lo) * 100;
    return `<div class="vg"><div class="vgb">${ZONES.map(z => `<i class="${z[3]}" style="width:${w(z)}%"></i>`).join('')}<b style="left:${p}%"><em>${n(v, 1)}</em></b></div>
<div class="vgl">${ZONES.map(z => `<span style="width:${w(z)}%">${z[2]}<small>${z[0] ? (z[1] < 999 ? z[0] + '–' + z[1] : '≥' + z[0]) : '<15'}</small></span>`).join('')}</div></div>` };

  /* ---------- 總覽小卡 ---------- */
  function ovCard() {
    const st = stats(), dte = Calc.daysTo(S.chain.expiry_date), end = S.chain.expiry_date === new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10); // 結算前一天下午<24h不是末日
    const lv0 = typeof Global !== 'undefined' ? Global.twLive?.() : null;
    const lv = lv0 && !lv0.approx ? lv0 : null; // 自算近似是週選價平IV（到期近偏高），不是官方VIX，不可當VIX顯示
    const curV = lv?.value ?? st?.last.v, curZ = curV != null ? zoneOf(curV) : st?.z;
    const v = st ? `<a class="vmini ${curZ[3]}" href="#vix"><span>台指 VIX（恐慌指數）</span><b>${n(curV, 1)}</b><small>${lv ? `${lv.approx ? '自算近似' : '群益即時'} ${esc(lv.at)}` : `官方收盤 ${esc(st.last.d.slice(5))}`}・${curZ[2]}區・${trendTxt(st)}・${twClosedNote() ? '下一交易日約' : '今天約'} ±${n(st.mDay)} 點・30天約 ±${n(curV != null && st.u ? st.u * curV / 100 * Math.sqrt(30 / 365) : st.m30)} 點</small></a>` : '';
    const e = `<a class="vmini ${end ? 'z3' : ''}" href="#endday"><span>${end ? '今天是末日（結算日）' : '下一次結算'}</span><b>${end ? n(dte * 24, 1) + ' 小時' : n(dte, 1) + ' 天'}</b><small>${esc(S.chain.expiry || '')}・${end ? '價外權利金會快速歸零' : '看末日玩法與風險'}</small></a>`;
    return `<div class="vminis">${v}${e}</div>${biasCard()}`;
  }


  /* ---------- 預期波動觀察卡（OP投資理財學院 @opop.tw 12/20 手法，2026-12-22） ----------
     做什麼用：把台股VIX（30天價平隱含波動率的官方版）換算成「未來30天市場預期動多大」。
     不是方向訊號：只量波動大小與權利金貴不貴。期限結構需多月份鏈，本站只有最近一期，明標做不到。 */
  function skewInfo() {
    try {
      if (S.src === 'demo' || S.chain?.demo || !S.chain?.rows?.length) return null; // 示範鏈IV不可冒充即時
      const F = U(); if (!F) return null;
      const T = Calc.yearsTo(S.chain.expiry_date); if (!(T > 0)) return null;
      const pick = target => S.chain.rows.reduce((m, r) => Math.abs(r.k - target) < Math.abs(m.k - target) ? r : m).k;
      const ivAt = (k, cp) => { const r = S.chain.rows.find(x => x.k === k); if (!r) return null;
        const px = Calc.mid(cp === 'C' ? r.c : r.p); const v = px ? Calc.iv(F, k, T, px, cp) : null;
        return v && v > 0.01 && v < 3 ? v * 100 : null };
      const kp = pick(F * 0.95), kc = pick(F * 1.05), ka = pick(F);
      const vp = ivAt(kp, 'P'), vc = ivAt(kc, 'C'), va = ivAt(ka, ka >= F ? 'C' : 'P');
      if (vp == null || vc == null) return null;
      return { kp, kc, ka, vp, vc, va, diff: vp - vc, expiry: S.chain.expiry || '', dte: Calc.daysTo(S.chain.expiry_date) }; // 顯示剩餘天數用真實值，T有0.5天下限只給IV定價
    } catch (e) { return null }
  }
  function expVolCard(st) {
    const L = st.L, last = st.last, prev = L.at(-2);
    const lv0 = typeof Global !== 'undefined' ? Global.twLive?.() : null;
    const lv = lv0 && !lv0.approx ? lv0 : null; // 近似值是週選價平IV，不能當30天IV換算區間
    const curV = lv?.value ?? last.v;
    const chg = lv?.chg ?? (prev ? last.v - prev.v : null);
    const srcTxt = (lv ? `群益即時 TAIWANVIX ${esc(lv.at || '')}` : `官方收盤 ${esc(last.d)}`)
      + (lv0?.approx ? `；另有週選價平IV近似 ${n(lv0.value, 1)}%（到期近、偏高，非30天VIX，不用來換算）` : '');
    const m30pct = curV * Math.sqrt(30 / 365);
    const pts = st.u ? st.u * m30pct / 100 : null;
    const hi = L.reduce((m, x) => x.v > m.v ? x : m, L[0]), lo = L.reduce((m, x) => x.v < m.v ? x : m, L[0]);
    const sk = skewInfo();
    const verdict = curV >= 30 ? '權利金很貴：買方最怕波動先縮（方向看對、IV回落照樣賠），賣方收得多但要防大行情、用價差或嚴格停損。'
      : curV >= 22 ? '權利金偏貴：買方要看得更準才賺得到；賣方收得比較多，但仍要設停損或用價差。'
      : curV >= 15 ? '權利金合理：買賣雙方都沒有明顯便宜可撿，照方向判斷做，區間只當風險參考。'
      : '權利金便宜：買保險或買突破成本低；賣方收得少，風險報酬不划算。';
    const crush = st.fromPeak < -20 ? `已從近3個月高點 ${n(st.peak.v, 1)}（${esc(st.peak.d.slice(5))}）回落 ${n(Math.abs(st.fromPeak), 0)}%，恐慌在釋放——這正是買方怕的「波動先縮」階段，新買權利金要先扣掉IV繼續縮的成本。` : '';
    try { const KEY = 'txo.expvollog'; let arr = []; try { arr = JSON.parse(localStorage.getItem(KEY) || '[]') } catch (e) {}
      const rec = { d: last.d, vix: last.v, chg: prev ? +(last.v - prev.v).toFixed(2) : null, pctile: st.pct != null ? +st.pct.toFixed(1) : null, n: L.length, u: st.u ? Math.round(st.u) : null, m30pct: +(last.v * Math.sqrt(30 / 365)).toFixed(2), pts: st.m30 ? Math.round(st.m30) : null, lo: st.u && st.m30 ? Math.round(st.u - st.m30) : null, hi: st.u && st.m30 ? Math.round(st.u + st.m30) : null, skewDiff: sk ? +sk.diff.toFixed(2) : null };
      arr = arr.filter(x => x.d !== rec.d); arr.push(rec); localStorage.setItem(KEY, JSON.stringify(arr.slice(-240))); } catch (e) {}
    return `<section class="sec" id="expvol"><h2>預期波動（30天）<small class="muted">市場預期動多大・不是方向</small></h2>
<p><b>做什麼用：</b>把選擇權價格裡含的波動預期（台股VIX＝30天價平隱含波動率的官方版）換算成點數區間，看權利金貴不貴、未來一個月大概動多大。<b>看多久：</b>未來30天（約一個月）。它不告訴你漲還是跌。</p>
<div class="kpis">
<div class="kpi"><span>30天隱含波動 IV</span><b>${n(curV, 2)}%</b><small>${srcTxt}${chg != null ? `・日變化 ${s(chg, 2)}pp` : ''}</small></div>
<div class="kpi"><span>換算月波動</span><b>約 ${n(m30pct, 1)}%</b><small>${n(curV, 2)}% × √(30/365)</small></div>
<div class="kpi"><span>30天預期區間（現價±）</span><b>${pts ? '±' + n(pts) + ' 點' : '–'}</b><small>${pts && st.u ? `${n(st.u - pts)} – ${n(st.u + pts)}（現價 ${n(st.u)}）` : ''}</small></div>
<div class="kpi"><span>歷史百分位</span><b>${st.pct != null ? '第 ' + n(st.pct, 0) + ' 百分位' : '–'}</b><small>樣本 ${L.length} 天（${esc(L[0].d)} 起）・高 ${n(hi.v, 2)}（${esc(hi.d.slice(5))}）・低 ${n(lo.v, 2)}（${esc(lo.d.slice(5))}）</small></div>
</div>
<p class="tip"><b>目前讀數對後續的影響：</b>${verdict}${crush}區間是「一個標準差」：大約三分之二的機會30天後落在 ${pts && st.u ? n(st.u - pts) + '–' + n(st.u + pts) : '區間內'}，跑出去代表比市場預期更大的行情，不是買賣點。${st.hv ? `對照台指期近20天實際波動 ${n(st.hv, 1)}%（年化），IV是它的 ${n(curV / st.hv, 2)} 倍${curV / st.hv > 1.3 ? '，保險明顯比最近實際波動貴' : curV / st.hv < 0.9 ? '，保險比最近實際波動便宜' : ''}。` : ''}</p>
<div class="kv vkv">
<span>偏斜（怕跌程度）</span><span>${sk ? `價外Put ${n(sk.kp)} IV ${n(sk.vp, 1)}% − 價外Call ${n(sk.kc)} IV ${n(sk.vc, 1)}% ＝ <b>${s(sk.diff, 1)}pp</b>（${esc(sk.expiry)}，剩 ${sk.dte < 1 ? n(sk.dte * 24, 1) + ' 小時' : n(sk.dte, 1) + ' 天'}${sk.va ? `；價平 ${n(sk.ka)} IV ${n(sk.va, 1)}%` : ''}）。${sk.diff > 3 ? 'Put明顯較貴，市場願意多付錢防跌。' : sk.diff < -3 ? 'Call反而較貴，追漲情緒較強。' : '兩邊差不多，沒有特別怕跌或追漲。'}` : '目前算不出（示範報價或T字報價不足）；接上群益即時/盤後鏈後自動顯示價外Put−Call IV差。'}</span>
<span>期限結構（近月−遠月）</span><span>累積中・目前做不到：本站選擇權鏈只有最近一期，沒有遠月IV可比，不硬湊。等後端訂到多月份鏈再加。</span>
<span>分級</span><span>方向訊號 <b>✗</b>（台VIX≥35後20日勝21%均-5.72%，同期平常-6.36%，74日樣本太少、無方向優勢證據）；波動濾網 <b>△</b>（判斷權利金貴便宜與區間風險可用）。每日盤後累積、08:35驗證IV高低後實際波動與區間命中率。</span>
</div>
<p class="muted">手法來源：OP投資理財學院 @opop.tw 12/20貼文（12/18 IV 35.28%、月波動約10.1%、±約3,900點）與其工具頁 opop.tw/txo-implied-volatility（資料源期交所公開行情）。本站用既有台股VIX換算，數字口徑相同、來源不同，不混用對方序列。</p></section>`;
  }

  /* ---------- 波動・恐慌指數 ---------- */
  function vixPage(el) {
    const st = stats();
    if (!st) { el.innerHTML = '<p class="empty">還沒有台指 VIX 資料。</p>'; return }
    const [adT, adB] = ADVICE[st.z[3]], ratio = st.hv ? st.last.v / st.hv : null;
    const rng = (lbl, m, sub) => m == null ? '' : `<div class="mv"><span>${lbl}<small>${sub}</small></span><div class="mvb"><i style="left:${50 - Math.min(48, m / st.u * 100 * 6)}%;right:${50 - Math.min(48, m / st.u * 100 * 6)}%"></i><em></em></div><b>±${n(m)} 點<small>${n(st.u - m)} – ${n(st.u + m)}</small></b></div>`;
    el.innerHTML = `<section class="hero"><h1>台指 VIX ${n(st.last.v, 1)}：${st.z[2]}區${trendTxt(st) ? '，' + trendTxt(st) : ''}</h1>
<p>VIX 是用台指選擇權價格算出的「市場預期未來 30 天會動多大」（年化 %），越高代表大家越緊張、權利金越貴。官方最新收盤 ${esc(st.last.d)}${twClosedNote() ? `；今天${twClosedNote()}，顯示上一交易日收盤` : ''}；盤中近似/即時值看下方橫幅（有標來源與時間）。</p></section>
${typeof Global !== 'undefined' ? Global.vixBanner() : ''}
${expVolCard(st)}
<section class="sec vix ${st.z[3]}"><div class="vt"><h2>現在權利金貴不貴？</h2><b>${adT}</b></div>
${gauge(st.last.v)}
<p class="tip">${adB}</p>
<div class="kv vkv"><span>5 天變化</span><span class="${cls(st.d5)}">${st.d5 == null ? '–' : s(st.d5, 1) + ' 點'}</span>
<span>近 3 個月高點</span><span>${n(st.peak.v, 1)}（${esc(st.peak.d.slice(5))}），現在${st.fromPeak < 0 ? '低' : '高'} ${n(Math.abs(st.fromPeak), 0)}%</span>
<span>在手上 ${st.vals.length} 天資料裡</span><span>第 ${n(st.pct, 0)} 百分位（樣本含今日，與①同口徑）</span>
<span>週選價平 IV</span><span>${S.src === 'demo' || S.chain?.demo ? '示範報價不顯示（接上券商報價後顯示）' : st.iv ? n(st.iv, 1) + (S.src === 'eod' ? '%（盤後結算價反推）' : '%（即時，從 T 字報價反推）') : '–'}</span>
<span>台指期實際波動（20 天）</span><span>${st.hv ? n(st.hv, 1) + '%' : '–'}${ratio ? `・VIX 是它的 ${n(ratio, 2)} 倍${ratio > 1.3 ? '（權利金比實際波動貴）' : ratio < 0.9 ? '（權利金比實際波動便宜）' : ''}` : ''}</span></div>
<p class="muted">長期來看，台指 VIX 大多落在 15–25；30 以上通常是大跌或重大事件期間。</p></section>
<section class="sec"><h2>換算成點數：市場預期會動多大</h2>
<p class="muted">用 VIX 換算，大約三分之二的時候會落在這個範圍裡（一個標準差）。</p>
${rng(twClosedNote() ? '下一交易日' : '今天', st.mDay, '一個交易日')}${rng('到這次結算', st.mExp, `${st.dte < 1 ? n(st.dte * 24, 1) + ' 小時' : n(st.dte, 1) + ' 天'}`)}${rng('一個月', st.m30, '30 天')}
<p>舉例：${twClosedNote() ? '下一交易日' : '今天'} ±${n(st.mDay)} 點的意思是，台指期${twClosedNote() ? '下一交易日' : '今天'}收在 ${n(st.u - st.mDay)}–${n(st.u + st.mDay)} 之間算正常；跑出這個範圍，就是比市場預期還大的行情。</p></section>
<section class="sec"><h2>VIX 走勢 <small class="muted">黃線＝台指期收盤（右軸）</small></h2><div class="chart" id="vixc"></div>
<p>VIX 跟指數大多反向：指數急跌時 VIX 衝高，跌勢穩下來後 VIX 才慢慢回落。VIX 從高點明顯回落，常出現在跌勢趨緩的時候，但不保證會反彈。</p></section>
<p class="muted">資料：${flag()}。台指 VIX 由期交所依 CBOE VIX 公式計算。白話說明只是幫你看懂，不是買賣建議。</p>`;
    draw(st);
  }
  function draw(st) {
    const box = $('vixc'); if (!box) return;
    const W = Chart.W(box), H = W < 500 ? 220 : 280, pl = 30, pr = 46, pt = 8, pb = 20, L = st.L;
    const hi = Math.max(60, ...st.vals) * 1.02, y = Chart.scale(10, hi, H - pb, pt), x = Chart.scale(0, L.length - 1, pl, W - pr);
    const K = new Map((S.market?.kline || []).map(b => [b.d, b.c])), kc = L.map(p => K.get(p.d) ?? null), kv = kc.filter(v => v != null);
    const ky = kv.length ? Chart.scale(Math.min(...kv), Math.max(...kv), H - pb, pt) : null;
    const band = ZONES.map(z => { const a = y(Math.min(z[1], hi)), b = y(Math.max(z[0], 10)); return `<rect x="${pl}" width="${W - pl - pr}" y="${a}" height="${Math.max(0, b - a)}" class="${z[3]}"/>` }).join('');
    const line = L.map((p, i) => `${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
    let kl = ''; if (ky) { let seg = []; const segs = []; kc.forEach((v, i) => { if (v == null) { if (seg.length) segs.push(seg); seg = [] } else seg.push(`${x(i).toFixed(1)},${ky(v).toFixed(1)}`) }); if (seg.length) segs.push(seg); kl = segs.map(sg => `<polyline points="${sg.join(' ')}" fill="none" stroke="#f5c518" stroke-opacity=".55" stroke-width="1.3"/>`).join('') }
    const ticks = [15, 22, 30, 45].filter(t => t < hi).map(t => `<text x="${pl - 4}" y="${y(t) + 4}" class="ax" text-anchor="end">${t}</text>`).join('');
    const xl = [0, Math.floor(L.length / 2), L.length - 1].map(i => `<text x="${x(i)}" y="${H - 4}" class="ax" text-anchor="${i ? i === L.length - 1 ? 'end' : 'middle' : 'start'}">${L[i].d.slice(5)}</text>`).join('');
    const kt = ky ? [Math.min(...kv), Math.max(...kv)].map(v => `<text x="${W - pr + 4}" y="${ky(v) + 4}" class="ax" fill="#f5c518">${n(v)}</text>`).join('') : '';
    const lx = x(L.length - 1), lyy = y(st.last.v);
    box.innerHTML = `<svg width="${W}" height="${H}" role="img" aria-label="台指 VIX 走勢" class="vixsvg"><g class="bands">${band}</g>${kl}<polyline points="${line}" fill="none" stroke="#ece6e3" stroke-width="1.8"/><circle cx="${lx}" cy="${lyy}" r="4" fill="#ece6e3"/>${ticks}${xl}${kt}</svg>`;
  }

  /* ---------- 末日・結算 ---------- */
  const P_ = { prev: false };
  const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  function nextDates() {
    // 結算日：名目週三/週五遇假日或週末順延到下一營業日（2026-12-25檢測：
    // 12/25休市週五週選順延12/28、2027-01-01休市順延1/4，舊版直接跳過漏列）
    const t = new Date(), out = [], seen = new Set();
    const start = new Date(t.getFullYear(), t.getMonth(), t.getDate());
    if (t.getHours() * 60 + t.getMinutes() >= 13 * 60 + 30) start.setDate(start.getDate() + 1);
    const HOL = typeof TW_HOLIDAYS !== 'undefined' ? TW_HOLIDAYS
      : new Set(['2026-01-01','2026-12-25','2027-01-01','2027-02-26','2027-04-02','2027-09-17','2027-10-08','2028-01-01']);
    const isBiz = d => d.getDay() > 0 && d.getDay() < 6 && !HOL.has(ymd(d));
    for (let i = -4; i < 70 && out.length < 5; i++) { // 從4天前找名目日，順延的目前合約才有說明
      const d = new Date(start); d.setDate(d.getDate() + i);
      const w = d.getDay(); if (w !== 3 && w !== 5) continue;
      const nominal = ymd(d), sd = new Date(d);
      while (!isBiz(sd)) sd.setDate(sd.getDate() + 1); // 順延
      const key = ymd(sd);
      if (seen.has(key) || sd < start) continue;
      seen.add(key);
      const third = w === 3 && d.getDate() >= 15 && d.getDate() <= 21;
      const shifted = key !== nominal;
      out.push({ d: key, lbl: `${sd.getMonth() + 1}/${sd.getDate()}（週${'日一二三四五六'[sd.getDay()]}）`,
        kind: (third ? '月選結算（第三個週三）' : w === 3 ? '週三週選結算' : '週五週選結算')
          + (shifted ? `・原${d.getMonth() + 1}/${d.getDate()}休市順延` : '') });
    }
    // 目前合約一定要列出來並標明（舊版清單從下一組起算，使用者找不到自己這組）
    const cur = S.chain?.expiry_date;
    if (cur && cur >= ymd(new Date(t.getFullYear(), t.getMonth(), t.getDate()))) {
      const hit = out.find(x => x.d === cur);
      if (hit) hit.kind += '・目前合約';
      else { const cd = new Date(cur + 'T00:00:00');
        out.unshift({ d: cur, lbl: `${cd.getMonth() + 1}/${cd.getDate()}（週${'日一二三四五六'[cd.getDay()]}）`,
          kind: '目前合約結算' }); }
    }
    return out.slice(0, 5);
  }
  function endday(el) {
    const c = S.chain, F = U(), M = c.multiplier || 50, realT = Calc.yearsTo(c.expiry_date);
    const T = P_.prev ? 1.5 / 24 / 365 : realT, hrs = P_.prev ? 1.5 : Calc.daysTo(c.expiry_date) * 24, end = P_.prev || c.expiry_date === new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10); // 末日=到期日當天，非剩<24h // 倒數顯示真實值；realT有0.5天下限（定價用）會誤報12.0小時（2026-12-28檢測）
    const live = S.src !== 'demo' && !S.chain?.demo, vx = (vixList().at(-1)?.v || 20) / 100;
    const g = Calc.gammaTable(c), ivAt = k => live ? (g.rows.find(r => r.k === k) || {}).iv : vx * (1 - 1.2 * Math.log(k / F) + 25 * Math.log(k / F) ** 2);
    const theo = (r, cp) => { const v = ivAt(r.k); return v ? Math.max(0.1, Math.round(Calc.price(F, r.k, T, v, cp) * 10) / 10) : null };
    const px = (r, cp) => live && !P_.prev ? Calc.mid(cp === 'C' ? r.c : r.p) : theo(r, cp);
    const atm = c.rows.reduce((m, r) => Math.abs(r.k - F) < Math.abs(m.k - F) ? r : m, c.rows[0]);
    const strad = (px(atm, 'C') || 0) + (px(atm, 'P') || 0), aiv = ivAt(atm.k);
    const tvNow = aiv ? Calc.price(F, atm.k, T, aiv, 'C') + Calc.price(F, atm.k, T, aiv, 'P') : null;
    const tv1h = aiv ? Calc.price(F, atm.k, Math.max(1e-7, T - 1 / 24 / 365), aiv, 'C') + Calc.price(F, atm.k, Math.max(1e-7, T - 1 / 24 / 365), aiv, 'P') : null;
    const theta = tvNow != null ? tvNow - tv1h : null;
    const prob = (K, v, up) => { if (!v || T <= 0) return null; const sq = v * Math.sqrt(T), d2 = (Math.log(F / K) - v * v * T / 2) / sq; return (up ? Calc.ncdf(d2) : Calc.ncdf(-d2)) * 100 };
    const side = cp => c.rows.filter(r => cp === 'C' ? r.k > F : r.k < F).sort((a, b) => cp === 'C' ? a.k - b.k : b.k - a.k).filter((r, i, a) => a.length <= 7 || [0, 1, 2, 3, 4, 5, 6].some(j => i === Math.round(j * (a.length - 1) / 6))).map(r => {
      const p = px(r, cp), v = ivAt(r.k); if (!p) return null;
      const be = cp === 'C' ? r.k + p : r.k - p;
      return { k: r.k, p, cost: p * M, dist: r.k - F, be, need: be - F, itm: prob(r.k, v, cp === 'C'), win: prob(be, v, cp === 'C') };
    }).filter(Boolean);
    const C = side('C'), Pp = side('P');
    const bar = v => v == null ? '–' : `<span class="pb"><i style="width:${Math.min(100, v)}%"></i></span>${n(v, v < 10 ? 1 : 0)}%`;
    const tbl = (rows, up) => `<div class="eds">${rows.map(r => `<div class="ed">
<div class="edk"><b>${n(r.k)}</b><small>${s(r.dist)} 點</small></div>
<div class="edp"><b>${n(r.p, 1)} 點</b><small>一口 ${n(r.cost)} 元</small></div>
<div class="edb"><span>要${up ? '漲' : '跌'}到 ${n(r.be)}<small>（${s(r.need)} 點・${s(r.need / F * 100, 1)}%）</small></span>
<span class="edr"><em>結算有價值</em>${bar(r.itm)}</span><span class="edr"><em>回本</em>${bar(r.win)}</span></div></div>`).join('')}</div>`;
    const ND = nextDates(), mp = Calc.maxPain(c), sum = Calc.oiSummary(c);
    el.innerHTML = `<section class="hero ${end ? 'endhero' : ''}"><h1>${end ? `末日：離結算剩 ${n(hrs, 1)} 小時` : `離這次結算還有 ${n(hrs / 24, 1)} 天`}</h1>
<p>${esc(c.expiry || '')}，${esc(c.expiry_date || '')} 13:30 結算。${P_.prev ? '<b>目前是預覽模式：</b>用現在的報價假設「結算日 12:00」重算理論價。' : end ? '結算當天價外合約的時間價值會快速歸零。' : '下面的數字會隨時間更新，越接近結算變化越劇烈。'}</p>
<button class="pill" id="edPrev">${P_.prev ? '關閉預覽，看實際報價' : '預覽：假設現在是結算日 12:00'}</button></section>
<div class="kpis">
<div class="kpi"><span>市場預期到結算</span><b>±${n(strad)} 點</b><small>價平 ${n(atm.k)} 買權＋賣權權利金：${n(F - strad)}–${n(F + strad)}</small></div>
<div class="kpi"><span>時間價值每小時流失</span><b>${theta != null ? n(theta, 1) + ' 點' : '–'}</b><small>${theta != null ? `價平一組約 ${n(theta * M)} 元／小時，越接近 13:30 越快` : ''}</small></div>
<div class="kpi"><span>最大痛點</span><b>${mp.k ? n(mp.k) : '–'}</b><small>${mp.k ? `指數離它 ${s(F - mp.k)} 點` : ''}</small></div>
<div class="kpi"><span>壓力／支撐（未平倉最大）</span><b><em class="r">${sum.maxC ? n(sum.maxC.k) : '–'}</em> / <em class="g">${sum.maxP ? n(sum.maxP.k) : '–'}</em></b><small>結算前常在這兩個價位之間拉鋸</small></div>
</div>
<section class="sec"><h2>什麼是末日期權</h2>
<p>「末日」是合約的最後交易日（結算日）。台指選擇權每週三、週五都有週選結算，每月第三個週三是月選結算。這天的價外選擇權很便宜，常常只要幾點，所以有人拿來當「樂透」：小錢押大行情。</p>
<ul class="rd"><li><b>結算價怎麼算：</b>期交所規定用到期日收盤前 30 分鐘內加權指數的算術平均（約 13:00–13:30），不是收盤那一點。所以 13:00 以後想靠拉尾盤改變結算價，效果會被平均掉。</li>
<li><b>為什麼便宜：</b>剩下的時間很短，指數要在幾小時內跑到履約價外面的機率很低，權利金幾乎都是「機率錢」。</li>
<li><b>為什麼危險：</b>買方大多歸零；賣方看起來穩收，但末日 Gamma 最大，指數一跑，價外幾小時內就變價內，虧損沒有上限。</li></ul></section>
<section class="sec"><h2>買權（押大漲）<small class="muted">${!live ? '示範：用台指 VIX 算的理論價' : P_.prev ? '預覽理論價' : S.src === 'eod' ? '盤後結算價' : '即時報價'}</small></h2>${C.length ? tbl(C, true) : '<p class="muted">沒有價外買權報價</p>'}</section>
<section class="sec"><h2>賣權（押大跌）<small class="muted">${!live ? '示範：用台指 VIX 算的理論價' : P_.prev ? '預覽理論價' : S.src === 'eod' ? '盤後結算價' : '即時報價'}</small></h2>${Pp.length ? tbl(Pp, false) : '<p class="muted">沒有價外賣權報價</p>'}
<p class="muted">機率用 Black-76 模型、各履約價的隱含波動率估算，只代表「依目前報價，市場隱含的機率」，不是預測。回本機率＝結算價超過「履約價＋權利金」的機率。</p></section>
<div class="cols"><section class="sec"><h2>末日要注意</h2><ul class="rd">
<li>買方：當彩券，只放「全部歸零也沒關係」的錢，買之前先算好最多賠多少。</li>
<li>賣方：不要裸賣價外；改用價差（賣一口、買一口更價外的）把最大虧損鎖住。</li>
<li>VIX 高的時候，末日權利金比平常貴，買方更難回本；VIX 低時便宜，但大行情也比較少。</li>
<li>週五結算前一晚有美股財報、CPI 等消息時，波動常常特別大。</li>
<li>合約在 13:30 停止交易，價內部位自動以現金結算，不用自己平倉。</li></ul></section>
<section class="sec"><h2>接下來的結算日（含目前合約 ${esc(c.expiry_date || '')}）</h2><div class="kv">${ND.map(x => `<span>${x.lbl}</span><span>${x.kind}</span>`).join('')}</div>
<p class="muted">遇到假日會順延到下一個營業日，實際日期以期交所公告為準。</p></section></div>
<p class="muted">報價：${S.chain?.demo ? '示範報價（不是真實行情）' : S.src === 'relay' ? '中繼資料（群益真報價延遲約數分鐘）' : S.src === 'live' ? '券商即時報價' : S.src === 'eod' ? esc(S.chain.source || '期交所盤後資料') + '；末日當天盤中的變化要接券商即時報價才看得到' : '示範報價'}。白話說明只是幫你看懂，不是買賣建議。</p>`;
    $('edPrev').onclick = () => { P_.prev = !P_.prev; endday(el) };
  }
  /* 法人選擇權多空偏向小卡（看漲差額＝買權淨未平倉金額 − 賣權淨未平倉金額，千元） */
  function biasCard(full) {
    const b = S.market?.bias; if (!b?.dates?.length) return '';
    const i = b.dates.length - 1, k = Math.min(5, i), yi = x => x == null ? '–' : (x >= 0 ? '+' : '−') + n(Math.abs(x) / 1e5, 1) + ' 億';
    const one = (name, a) => { const v = a[i], ch = v - a[i - k], up = v > 0; let flip = ''; for (let j = i; j > 0 && j > i - 10; j--) if ((a[j] >= 0) !== (a[j - 1] >= 0)) { flip = `${b.dates[j].slice(5)} ${a[j] >= 0 ? '由空翻多' : '由多翻空'}`; break }
      return `<a class="vmini ${up ? 'zr' : 'zg'}" href="#bias"><span>${name}選擇權：押漲 − 押跌</span><b class="${cls(v)}">${yi(v)}</b><small>${up ? '偏多' : '偏空'}・近 ${k} 天${ch >= 0 ? '往多方' : '往空方'} ${yi(Math.abs(ch)).replace(/^[+−]/, '')}${flip ? '・' + flip : ''}</small></a>` };
    return `<div class="vminis">${one('外資', b.foreign)}${one('自營商', b.dealer)}</div>${full ? '' : ''}`;
  }
  return { ovCard, biasCard, vixPage, endday, draw: () => { const st = stats(); if (st) draw(st) }, stats };
})();
P.vix = { render: Vol.vixPage };
Object.assign(X, {
  'page-vix': ['波動・恐慌指數怎麼看', '<p>台指 VIX 是市場預期未來波動有多大：數字越高，選擇權權利金越貴。</p><ul><li>低檔：買方便宜、賣方不划算。</li><li>高檔：賣方收得多，但行情可能很大，要用價差或嚴格停損。</li><li>VIX 從高檔快速回落時，買方容易方向看對還是賠（IV 縮水）。</li></ul>'],
  'page-endday': ['末日・結算怎麼看', '<p>結算日當天權利金時間價值快速歸零，價外選擇權多半歸零。</p><ul><li>看剩餘時間與距離履約價多遠，判斷還值不值得抱。</li><li>賣方當天風險是尾盤急拉急殺穿價，不要裸賣。</li></ul>'],
  'page-bias': ['法人選擇權多空怎麼看', '<p>看外資與自營商選擇權淨部位（押漲減押跌）的方向與百分位。</p><ul><li>正值偏多、負值偏空；看變化方向比看絕對值重要。</li><li>百分位高代表相對歷史極端，追價要小心。</li></ul>'],
});
/* 法人選擇權多空偏向（原本的 options-bias 監控頁，同一個網站的 bias.html） */
P.bias = {
  live: false, // iframe 嵌入盤後圖表，不跟即時重繪
  async render(el) {
    el.innerHTML = '<p class="empty">載入中…</p>';
    let ok = false; try { ok = (await fetch('bias.html', { method: 'HEAD', cache: 'no-store' })).ok } catch (e) {} if (S.route !== 'bias') return;
    if (!ok) { el.innerHTML = `<section class="hero"><h1>法人選擇權多空偏向</h1><p>這頁在 GitHub 網站上才有完整圖表：<a href="https://jasonassss.github.io/options-bias/#bias">jasonassss.github.io/options-bias</a></p></section>${Vol.biasCard(true)}`; return }
    el.innerHTML = '<iframe class="bframe" src="bias.html?embed=1" title="法人選擇權多空偏向監控"></iframe>';
    const f = el.querySelector('iframe'), fit = () => { try { f.style.height = f.contentDocument.documentElement.scrollHeight + 'px' } catch (e) {} };
    f.onload = () => { fit(); try { new ResizeObserver(fit).observe(f.contentDocument.body) } catch (e) {} };
  },
};
P.endday = { render: Vol.endday, tick: el => Vol.endday(el) };
