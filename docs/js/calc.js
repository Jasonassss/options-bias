/* 計算工具：選擇權定價、隱含波動率、Gamma、最大痛點、技術指標、回測。
   全部只用畫面上的資料，沒有外部依賴。 */
window.Calc = (() => {
  const ncdf = x => {               // 標準常態累積分配
    const t = 1 / (1 + 0.2316419 * Math.abs(x));
    const d = 0.3989423 * Math.exp(-x * x / 2);
    const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
    return x > 0 ? 1 - p : p;
  };
  const npdf = x => Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI);

  // Black-76（標的用台指期，利率影響小，忽略）
  function price(F, K, T, v, cp) {
    if (T <= 0 || v <= 0) return Math.max(0, cp === 'C' ? F - K : K - F);
    const sq = v * Math.sqrt(T), d1 = (Math.log(F / K) + v * v * T / 2) / sq, d2 = d1 - sq;
    return cp === 'C' ? F * ncdf(d1) - K * ncdf(d2) : K * ncdf(-d2) - F * ncdf(-d1);
  }
  function gamma(F, K, T, v) {
    if (T <= 0 || v <= 0) return 0;
    const sq = v * Math.sqrt(T), d1 = (Math.log(F / K) + v * v * T / 2) / sq;
    return npdf(d1) / (F * sq);
  }
  function delta(F, K, T, v, cp) {
    if (T <= 0 || v <= 0) return cp === 'C' ? (F > K ? 1 : 0) : (F < K ? -1 : 0);
    const d1 = (Math.log(F / K) + v * v * T / 2) / (v * Math.sqrt(T));
    return cp === 'C' ? ncdf(d1) : ncdf(d1) - 1;
  }
  function iv(F, K, T, px, cp) {
    if (!(px > 0) || T <= 0) return null;
    const intr = Math.max(0, cp === 'C' ? F - K : K - F);
    if (px <= intr + 0.05) return null;
    let lo = 0.01, hi = 3;
    for (let i = 0; i < 60; i++) {
      const mid = (lo + hi) / 2;
      price(F, K, T, mid, cp) > px ? hi = mid : lo = mid;
    }
    return (lo + hi) / 2;
  }

  // 距到期（年）。台指選擇權到期日 13:30 收盤
  // yearsTo 有 0.5 天下限，只給 IV/Gamma 定價用（到期當天 T 太小會讓 IV 爆掉）；
  // 倒數顯示一律用 daysTo 真實值，不可拿 yearsTo*365（2026-12-23 結算日早上誤顯示 12 小時）。
  function yearsTo(expiryISO, now = new Date()) {
    if (!expiryISO) return 4 / 365;
    const [y, m, d] = expiryISO.split('-').map(Number);
    const end = new Date(Date.UTC(y, m - 1, d, 5, 30)); // 台北 13:30 結算（UTC+8），不依裝置時區
    return Math.max(0.5 / 365, (end - now) / 864e5 / 365);
  }
  function daysTo(expiryISO, now = new Date()) {
    if (!expiryISO) return 4;
    const [y, m, d] = expiryISO.split('-').map(Number);
    const end = new Date(Date.UTC(y, m - 1, d, 5, 30)); // 台北 13:30 結算（UTC+8），不依裝置時區
    return Math.max(0, (end - now) / 864e5);
  }

  const mid = o => o.px ?? (o.bid != null && o.ask != null ? (o.bid + o.ask) / 2 : null);

  // 現在能成交的價格：盤中用買賣中價（掛單要新、價差不能太寬），沒有才用成交價；盤後用結算價
  const quotePx = (o, chain, src) => { const q = src === 'demo' ? null : Greeks.quote(o, chain, src); return Greeks.usable(q) ? q.px : mid(o) };

  /* 標的價與各履約價 IV：同到期日買賣權反推（F＝K＋C－P，算法在 greeks.js），報價不足才退回台指期。
     退回台指期時，IV 用盤後結算價在盤後那個時間點反推，不拿昨天的權利金配今天的指數。
     規則與 backend/iv_parity.py 相同，改一邊要改兩邊 */
  function smile(chain, src) {
    const fut = chain.underlying.price, minT = .5 / 24 / 365, ks = chain.rows.map(r => r.k);
    if (src === 'demo' || chain.demo) {
      const T = yearsTo(chain.expiry_date), m = new Map();
      for (const r of chain.rows) { const side = r.k >= fut ? 'C' : 'P'; m.set(r.k, { iv: iv(fut, r.k, T, mid(side === 'C' ? r.c : r.p), side), side }) }
      return { F: fut, T, from: 'future', iv: m };
    }
    const T = Math.max(minT, daysTo(chain.expiry_date, new Date(Date.parse(chain.updated) || Date.now())) / 365);
    const ivs = (Q, F, t) => new Map(ks.map(k => {
      const x = Q.get(k), at = (q, call) => Greeks.usable(q) ? Greeks.iv(q.px, F, k, t, call) : null, c = at(x.c, true), p = at(x.p, false);
      return [k, k >= F ? { iv: c || p, side: c || !p ? 'C' : 'P' } : { iv: p || c, side: p || !c ? 'P' : 'C' }];
    }));
    if (src !== 'eod') { const Q = Greeks.clean(chain, src), f = Greeks.forward(chain, src, Q); if (f.from === 'parity') return { F: f.F, T, from: 'parity', iv: ivs(Q, f.F, T) } }
    const day = src === 'eod' ? chain.data_date : chain.oi_date || chain.data_date;
    const T0 = Math.max(minT, daysTo(chain.expiry_date, new Date(`${day}T13:45:00+08:00`)) / 365);
    const Q = Greeks.clean(chain, 'eod'), f = Greeks.forward(chain, 'eod', Q), I = ivs(Q, f.F, T0);
    return src === 'eod' ? { F: f.F, T: T0, from: f.from, iv: I } : { F: fut, T, from: 'future', iv: I };
  }

  // 每個履約價的隱含波動率與 Gamma 曝險
  function gammaTable(chain, src = 'eod') {
    const { F, T, from, iv: I } = smile(chain, src), M = chain.multiplier || 50;
    const rows = chain.rows.map(r => ({ k: r.k, iv: I.get(r.k).iv, ivSide: I.get(r.k).side, coi: r.c.oi || 0, poi: r.p.oi || 0 }));
    // 沒算出 IV 的用鄰近值補（ivFill），同距離取低履約價
    const ok = rows.filter(r => r.iv).sort((a, b) => a.k - b.k);
    for (const r of rows) if (!r.iv && ok.length) { r.iv = ok.reduce((a, b) => Math.abs(b.k - r.k) < Math.abs(a.k - r.k) ? b : a).iv; r.ivFill = true }
    // IV 異常標記（2026-12-23）：價平兩側斷層的主因是用台指期當標的（2026-12-31 改反推價後消失），留著當檢查。
    // 只有「孤立尖峰」（左右鄰居彼此接近、只有自己差 >15 個百分點且 >1.5 倍）才標 ivCliff，
    // Gamma 改用鄰近中位數估；兩側落差由 atmGap 揭露，Gamma 各用該側 IV。
    const ascIv = rows.slice().sort((a, b) => a.k - b.k);
    const med2 = xs => xs.length ? xs.slice().sort((a, b) => a - b)[Math.floor(xs.length / 2)] : null;
    ascIv.forEach((r, i) => {
      if (!r.iv) return;
      const L = med2([ascIv[i - 2], ascIv[i - 1]].filter(x => x && x.iv).map(x => x.iv));
      const R = med2([ascIv[i + 1], ascIv[i + 2]].filter(x => x && x.iv).map(x => x.iv));
      if (L == null || R == null || Math.abs(L - R) > 0.10) return;
      const med = (L + R) / 2;
      if (Math.abs(r.iv - med) > 0.15 && (r.iv > med * 1.5 || r.iv < med / 1.5)) {
        r.ivRaw = r.iv; r.ivCliff = true; r.ivNeighbor = med; r.iv = med;
      }
    });
    const putSide = ascIv.filter(r => r.k < F && r.iv).slice(-1)[0];
    const callSide = ascIv.filter(r => r.k >= F && r.iv)[0];
    const atmGap = (putSide && callSide)
      ? { putK: putSide.k, putIv: putSide.iv, callK: callSide.k, callIv: callSide.iv,
          gap: Math.abs(putSide.iv - callSide.iv) } : null;
    for (const r of rows) {
      r.g = r.iv ? gamma(F, r.k, T, r.iv) : 0;
      const unit = r.g * M * F * F * 0.01;          // 指數動 1% 時，這一口的 Delta 變化換算成元
      r.callG = r.coi * unit;
      r.putG = r.poi * unit;
      r.net = r.callG - r.putG;                     // 常見假設：造市／賣方持有買權多、賣權空
      r.tot = r.callG + r.putG;
    }
    // Gamma 翻轉點：把淨 Gamma 從低履約價往上累加，正負交界處
    const asc = rows.slice().sort((a, b) => a.k - b.k);
    let cum = 0, flip = null;
    for (const r of asc) { const before = cum; cum += r.net; if (flip == null && before !== 0 && Math.sign(cum) !== Math.sign(before)) flip = r.k; }
    const atm = rows.length ? rows.reduce((m, r) => Math.abs(r.k - F) < Math.abs(m.k - F) ? r : m).k : null;   // 價平＝離標的價最近的履約價
    return { F, T, from, atm, rows, flip, atmGap, total: rows.reduce((s, r) => s + r.net, 0) };
  }

  // 最大痛點：結算在哪個價位時，買方拿回的錢最少（賣方最賺）
  function maxPain(chain) {
    const ks = chain.rows.map(r => r.k).sort((a, b) => a - b), M = chain.multiplier || 50;
    const curve = ks.map(S => ({
      S, pay: chain.rows.reduce((s, r) => s + (r.c.oi || 0) * Math.max(0, S - r.k) + (r.p.oi || 0) * Math.max(0, r.k - S), 0) * M
    }));
    const best = curve.reduce((a, b) => b.pay < a.pay ? b : a, curve[0]);
    return { k: best?.S, curve, hasOI: chain.rows.some(r => r.c.oi || r.p.oi) };
  }

  function oiSummary(chain) {
    let cOI = 0, pOI = 0, cV = 0, pV = 0, cN = 0, pN = 0, maxC = null, maxP = null;
    for (const r of chain.rows) {
      cOI += r.c.oi || 0; pOI += r.p.oi || 0; cV += r.c.vol || 0; pV += r.p.vol || 0;
      cN += r.c.cum || 0; pN += r.p.cum || 0;
    }
    // 壓力＝指數上方買權未平倉最多的履約價；支撐＝指數下方賣權未平倉最多的履約價
    const F = chain.underlying?.price, pick = (sd, ok) => chain.rows.filter(r => r[sd].oi && ok(r.k)).reduce((m, r) => !m || r[sd].oi > m.oi ? { k: r.k, oi: r[sd].oi } : m, null);
    maxC = pick('c', k => F == null || k >= F) || pick('c', () => true);
    maxP = pick('p', k => F == null || k <= F) || pick('p', () => true);
    return { cOI, pOI, cV, pV, cN, pN, maxC, maxP, pcr: cOI ? pOI / cOI * 100 : null, pcrV: cV ? pV / cV * 100 : null };
  }

  // ---------- 技術指標 ----------
  const sma = (a, n) => a.map((_, i) => i < n - 1 ? null : a.slice(i - n + 1, i + 1).reduce((s, x) => s + x, 0) / n);
  const vwap = (k, n) => k.map((_, i) => {
    if (i < n - 1) return null;
    let pv = 0, v = 0;
    for (const b of k.slice(i - n + 1, i + 1)) { pv += (b.h + b.l + b.c) / 3 * b.v; v += b.v; }
    return v ? pv / v : null;
  });

  // ---------- 回測規則 ----------
  // 每條規則回傳「每天收盤後要持有的方向」：+1 多、-1 空、0 空手；隔天開盤執行
  const RULES = [
    { id: 'ma', name: '均線交叉', plain: '短天期均線在長天期均線上面就做多，下面就做空。',
      params: [['ma1', '短均線（天）', 5], ['ma2', '長均線（天）', 20]],
      pos(k, p) { const c = k.map(b => b.c), a = sma(c, p.ma1), b = sma(c, p.ma2); return c.map((_, i) => a[i] == null || b[i] == null ? 0 : a[i] > b[i] ? 1 : -1); } },
    { id: 'brk', name: '區間突破', plain: '收盤創 N 天新高就做多、創新低就做空；反向跌破較短區間就出場。',
      params: [['brk', '突破天數', 20], ['ext', '出場天數', 10]],
      pos(k, p) {
        let s = 0; return k.map((b, i) => {
          if (i < p.brk) return 0;
          const w = k.slice(i - p.brk, i), x = k.slice(Math.max(0, i - p.ext), i);
          if (b.c > Math.max(...w.map(q => q.h))) s = 1; else if (b.c < Math.min(...w.map(q => q.l))) s = -1;
          else if (s === 1 && b.c < Math.min(...x.map(q => q.l))) s = 0; else if (s === -1 && b.c > Math.max(...x.map(q => q.h))) s = 0;
          return s;
        });
      } },
    { id: 'fx', name: '跟著外資', plain: '外資台指期淨部位比 N 天前增加就做多，減少就做空。',
      params: [['fdays', '比較天數', 5]],
      pos(k, p, m) {
        // 盤中live bar無當日盤後值：用最近已知外資值，並與它之前fdays個盤後值比
        // （carry後直接比k[i-fdays]會比到自己變0觀望，2026-12-28殘留修）
        const inst = (m?.inst_fut || []).filter(x => x.foreign != null);
        return k.map(b => { let j = -1; for (let i = 0; i < inst.length; i++) if (inst[i].d <= b.d) j = i;
          if (j < p.fdays) return 0; const v = inst[j].foreign, pv = inst[j - p.fdays].foreign;
          return v > pv ? 1 : v < pv ? -1 : 0; });
      } },
    { id: 'pcr', name: 'P/C 比', plain: '賣權未平倉比買權多很多（P/C 高），通常代表下方有人撐，做多；P/C 很低就做空。',
      params: [['pcrHi', '做多門檻（%）', 110], ['pcrLo', '做空門檻（%）', 90]],
      pos(k, p, m) {
        const by = new Map((m?.pcr || []).map(x => [x.d, x.oi]));
        let lastV = null; return k.map(b => { const v0 = by.get(b.d); if (v0 != null) lastV = v0; const v = lastV; return v == null ? 0 : v >= p.pcrHi ? 1 : v <= p.pcrLo ? -1 : 0; }); // carry-forward盤後值
      } },
    { id: 'hold', name: '一直做多（對照組）', plain: '什麼都不判斷，一直抱著多單。用來比較其他規則有沒有比較好。',
      params: [], pos(k) { return k.map(() => 1); } },
  ];

  function backtest(k, pos, mult = 200) {
    const trades = [];
    let cur = 0, entry = null, eq = 0, peak = 0, dd = 0;
    const curve = [];
    for (let i = 1; i < k.length; i++) {
      const want = pos[i - 1];                       // 昨天收盤的判斷，今天開盤執行
      if (want !== cur) {
        if (cur) trades.push({ d0: entry.d, d1: k[i].d, dir: cur, in: entry.px, out: k[i].o, pts: (k[i].o - entry.px) * cur });
        cur = want; entry = cur ? { d: k[i].d, px: k[i].o } : null;
      }
      const mark = cur ? (k[i].c - entry.px) * cur : 0;
      const realized = trades.reduce((s, t) => s + t.pts, 0);
      eq = realized + mark; peak = Math.max(peak, eq); dd = Math.min(dd, eq - peak);
      curve.push({ d: k[i].d, eq });
    }
    if (cur && entry) { const l = k[k.length - 1]; trades.push({ d0: entry.d, d1: l.d + '（未平）', dir: cur, in: entry.px, out: l.c, pts: (l.c - entry.px) * cur, open: true }); }
    const wins = trades.filter(t => t.pts > 0).length, total = trades.reduce((s, t) => s + t.pts, 0);
    return { trades, n: trades.length, win: trades.length ? wins / trades.length * 100 : 0, total, avg: trades.length ? total / trades.length : 0, dd, money: total * mult, curve, now: pos[pos.length - 1] };
  }

  return { ncdf, price, gamma, delta, iv, yearsTo, daysTo, mid, quotePx, gammaTable, maxPain, oiSummary, sma, vwap, RULES, backtest };
})();
