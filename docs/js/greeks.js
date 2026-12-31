/* 各履約價 Greeks、隱含波動率、多腳到期損益（③ T字報價用）
   算法移植自 https://github.com/Viprasol-Tech/claude-options-trading-skills （options_calc.py、options_strategy.py）
   Copyright (c) 2026 Viprasol Tech Private Limited，MIT License：
   Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
   documentation files (the "Software"), to deal in the Software without restriction, including without limitation the
   rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit
   persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright notice and
   this permission notice shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED
   "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
   MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT
   HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE,
   ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

   台指選擇權調整：
   1. 標的用「買賣權平價反推的遠期價」F＝K＋C－P，不用近月台指期。週選和近月期貨到期日不同，除息旺季或期貨停更時可差上百點，
      會讓同一履約價的買權、賣權 IV 差很多（2026-12-30 實例：期貨 39,205、反推 39,020，IV 25% 對 36%，改用反推後都約 30%）。
   2. 即時只用買賣中價，價差太寬、單邊沒掛價、互相矛盾、超過 5 分鐘沒更新就不算，顯示「–」，不硬湊數字。
   3. 到期時間算到分鐘（到期日 13:30），盤後資料以資料日 13:45 為準。利率忽略。
   只顯示，不進燈號、不推播。 */
window.Greeks = (() => {
  // 標準常態累積分配，雙精度（West 2005 / Hart），深價外尾端也準
  function ncdf(x) {
    const a = Math.abs(x); let c = 0;
    if (a <= 37) {
      const e = Math.exp(-a * a / 2);
      if (a < 7.07106781186547) {
        const p = [3.52624965998911e-2, .700383064443688, 6.37396220353165, 33.912866078383, 112.079291497871, 221.213596169931, 220.206867912376];
        const q = [8.83883476483184e-2, 1.75566716318264, 16.064177579207, 86.7807322029461, 296.564248779674, 637.333633378831, 793.826512519948, 440.413735824752];
        const h = z => z.reduce((s, v) => s * a + v, 0);
        c = e * h(p) / h(q);
      } else c = e / (a + 1 / (a + 2 / (a + 3 / (a + 4 / (a + .65))))) / 2.506628274631;
    }
    return x > 0 ? 1 - c : c;
  }
  const npdf = x => Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI);

  /* Black-76。delta、gamma＝遠期價每動 1 點；vega＝IV 每動 1 個百分點；theta＝每過 1 個日曆天。單位都是權利金點數 */
  function black76(F, K, T, v, call) {
    if (!(F > 0 && K > 0) || T < 0 || v < 0) return null;
    if (T === 0 || v === 0) { const itm = call ? F > K : K > F; return { price: Math.max(0, call ? F - K : K - F), delta: itm ? (call ? 1 : -1) : 0, gamma: 0, vega: 0, theta: 0 } }
    const q = Math.sqrt(T), sq = v * q, d1 = (Math.log(F / K) + v * v * T / 2) / sq, d2 = d1 - sq, w = npdf(d1);
    return { price: call ? F * ncdf(d1) - K * ncdf(d2) : K * ncdf(-d2) - F * ncdf(-d1), delta: call ? ncdf(d1) : -ncdf(-d1),
      gamma: w / (F * sq), vega: F * w * q / 100, theta: -F * w * v / (2 * q) / 365 };
  }

  /* 隱含波動率：牛頓法，跑出範圍就改二分；價格超出無套利範圍回 null，不硬給數字 */
  function iv(px, F, K, T, call) {
    if (!(px > 0) || !(T > 0) || !(F > 0)) return null;
    const lo0 = Math.max(0, call ? F - K : K - F), hi0 = call ? F : K;
    if (!(px > lo0 && px < hi0)) return null;
    let lo = 1e-9, hi = 10;
    while (black76(F, K, T, hi, call).price < px) { hi *= 4; if (hi > 1e4) return null }
    let v = Math.max(lo * 10, Math.min(hi / 2, Math.sqrt(2 * Math.PI / T) * px / F));
    for (let i = 0; i < 200; i++) {
      const r = black76(F, K, T, v, call), d = r.price - px, vg = r.vega * 100, step = vg > 1e-300 ? d / vg : Infinity;
      d > 0 ? hi = Math.min(hi, v) : lo = Math.max(lo, v);
      if (Math.abs(d) < 1e-8 && Math.abs(step) < 1e-9) return v;
      const nx = v - step; v = nx > lo && nx < hi ? nx : (lo + hi) / 2;
      if (hi - lo < 1e-12 * Math.max(1, v)) break;
    }
    return Math.abs(black76(F, K, T, v, call).price - px) > 1e-5 ? null : v;
  }

  // 報價時間 → 到期日 13:30（台北）的年數。最後 30 分鐘在算結算平均價，模型不適用，回 0
  function years(c, src) {
    const end = Date.parse(`${c.expiry_date}T13:30:00+08:00`);
    const at = src === 'eod' && c.data_date ? Date.parse(`${c.data_date}T13:45:00+08:00`) : Date.parse(c.updated) || Date.now();
    const m = (end - at) / 6e4; return m > 30 ? m / 1440 / 365 : 0;
  }
  // 算 IV 用的價格：盤後用結算價；即時用買賣中價。回 {px, w(價差)}，不能用回 null
  function quote(o, c, src) {
    if (!o) return null;
    if (src === 'eod') { const p = o.settle > 0 ? o.settle : null; return p ? { px: p, w: 0 } : null }
    if (o.live === false || !(o.bid > 0) || !(o.ask >= o.bid)) return null;
    if (o.t && c.updated && Date.parse(c.updated) - Date.parse(o.t) > 3e5) return null;
    return { px: (o.bid + o.ask) / 2, w: o.ask - o.bid };
  }
  const usable = q => q && q.w <= Math.max(5, q.px * .3);
  // 互相矛盾的舊掛單（例：低履約價賣權的買價，比高履約價賣權的賣價還高）分不出誰是舊的，兩個都不用
  function clean(c, src) {
    const m = new Map(c.rows.map(r => [r.k, { c: quote(r.c, c, src), p: quote(r.p, c, src) }])), ks = [...m.keys()].sort((a, b) => a - b);
    if (src !== 'eod') for (const sd of ['c', 'p']) {
      const L = (sd === 'p' ? ks : ks.slice().reverse()).map(k => m.get(k)).filter(x => usable(x[sd])), bad = new Set();   // 由便宜排到貴
      L.forEach((a, i) => { for (const b of L.slice(i + 1)) if (a[sd].px - a[sd].w / 2 > b[sd].px + b[sd].w / 2) { bad.add(a); bad.add(b) } });
      bad.forEach(x => { x[sd] = null });
    }
    return m;
  }
  const median = a => { const b = a.slice().sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2 };

  // 遠期價：兩邊價差最窄（盤後則最接近價平）的 9 個履約價，取 K＋C－P 中位數；不到 3 個才退回台指期
  function forward(c, src, Q = clean(c, src)) {
    const L = [...Q].map(([k, x]) => ({ k, ...x })).filter(r => r.c && r.p)
      .map(r => ({ f: r.k + r.c.px - r.p.px, w: r.c.w + r.p.w, d: Math.abs(r.c.px - r.p.px) })).sort((a, b) => a.w - b.w || a.d - b.d).slice(0, 9);
    if (L.length >= 3 && L[0].w <= L[0].f * .01) return { F: median(L.map(x => x.f)), from: 'parity' };
    return { F: c.underlying?.price, from: 'future' };
  }

  // 整張 T 字：{F, T, from, rows: Map(k → {iv, ivC, ivP, c:{…}, p:{…}})}。Greeks 用價外那側的 IV（報價較準），沒有才用另一側
  let memo = null;
  function table(c, src) {
    if (!c?.rows?.length || src === 'demo' || c.demo) return null;
    if (memo?.c === c && memo.src === src && memo.u === c.updated) return memo.t;
    const Q = clean(c, src), { F, from } = forward(c, src, Q), T = years(c, src), rows = new Map(); if (!(F > 0)) return null;
    for (const r of c.rows) {
      const at = (sd, call) => { const q = Q.get(r.k)[sd]; return T && usable(q) ? iv(q.px, F, r.k, T, call) : null };
      const ivC = at('c', true), ivP = at('p', false), v = r.k >= F ? ivC ?? ivP : ivP ?? ivC;
      rows.set(r.k, { iv: v, ivC, ivP, c: v ? black76(F, r.k, T, v, true) : null, p: v ? black76(F, r.k, T, v, false) : null });
    }
    // 價平 IV（價平兩側線性內插，中間缺超過 300 點就不算）與 25Δ 偏斜（賣權 IV－買權 IV）
    const A = [...rows].filter(([, x]) => x.iv).sort((a, b) => a[0] - b[0]);
    const cross = (g, t) => { for (let i = 1; i < A.length; i++) { const a = g(A[i - 1]), b = g(A[i]); if (a !== b && (a - t) * (b - t) <= 0) return A[i][0] - A[i - 1][0] > 300 ? null : A[i - 1][1].iv + (A[i][1].iv - A[i - 1][1].iv) * (t - a) / (b - a) } return null };
    const atm = cross(x => x[0], F), p25 = cross(x => x[1].p.delta, -.25), c25 = cross(x => x[1].c.delta, .25);
    const t = { F, T, from, rows, atm, skew: p25 != null && c25 != null ? p25 - c25 : null };
    memo = { c, src, u: c.updated, t }; return t;
  }

  /* 多腳到期損益（點）。legs：[{q:±口數, t:'C'|'P'|'F', k, px}]。到期損益是折線，最大賺賠與兩平點是精確值，不是取樣 */
  const value = (l, S) => l.q * ((l.t === 'C' ? Math.max(0, S - l.k) : l.t === 'P' ? Math.max(0, l.k - S) : S) - l.px);
  const pnl = (legs, S) => legs.reduce((s, l) => s + value(l, S), 0);
  function analyse(legs) {
    const z = v => Math.abs(v) < 1e-9 ? 0 : v, f = S => z(pnl(legs, S));
    const ks = [...new Set(legs.filter(l => l.t !== 'F').map(l => l.k))].sort((a, b) => a - b), X = [0, ...ks];
    X.push((ks.at(-1) ?? Math.max(1, ...legs.map(l => l.px))) * 2 + 1);
    const Y = X.map(f), last = X.length - 1, slope = z(f(X[last] + 1) - Y[last]), be = [], flat = [];
    for (let i = 0; i <= last; i++) {
      const tail = i === last, a = Y[i], b = Y[i + 1];
      if (a === 0 && (tail ? slope === 0 : b === 0)) { const p = flat.at(-1); p && p[1] === X[i] ? p[1] = tail ? null : X[i + 1] : flat.push([X[i], tail ? null : X[i + 1]]); continue }
      if (!tail && a * b < 0) be.push(X[i] + (X[i + 1] - X[i]) * -a / (b - a));
      if (tail && a * slope < 0) be.push(X[i] - a / slope);
    }
    X.forEach((x, i) => { if (Y[i] === 0 && !flat.some(([a, b]) => a <= x && (b == null || x <= b))) be.push(x) });
    return { net: z(-legs.filter(l => l.t !== 'F').reduce((s, l) => s + l.q * l.px, 0)), max: slope > 0 ? Infinity : Math.max(...Y), min: slope < 0 ? -Infinity : Math.min(...Y),
      be: [...new Set(be.map(x => Math.round(x * 100) / 100))].sort((a, b) => a - b), flat };
  }
  return { ncdf, black76, iv, years, quote, usable, clean, forward, table, analyse, pnl };
})();
