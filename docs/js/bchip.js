/* 外資台指期多空比（B籌碼）風險預警圖：上＝台指期收盤、下＝外資多÷空＋0.08 門檻線，橘色＝低於門檻的日子。
   資料 data/bchip.json 由 backtests/bchip.py live 每日產生。觀察級：不改燈號、不推播。 */
(function () {
  let D = null, loading = false;
  const n = v => Math.round(v).toLocaleString();
  const pct = v => v == null ? '–' : (v > 0 ? '+' : '') + v.toFixed(1) + '%';
  function load(cb) {
    if (D || loading) return cb && D && cb();
    loading = true;
    fetch('data/bchip.json?t=' + Math.floor(Date.now() / 600000), { cache: 'no-store' })
      .then(r => r.ok ? r.json() : null).then(j => { D = j; loading = false; cb && cb() })
      .catch(() => { loading = false });
  }
  function chart(W) {
    const S = D.series, N = S.length, L = 52, Rr = 10, pw = W - L - Rr, th = D.th;
    const x = i => L + pw * i / Math.max(1, N - 1);
    const bands = [];
    S.forEach((s, i) => { if (s.r < th) { const b = bands[bands.length - 1]; if (b && b[1] === i - 1) b[1] = i; else bands.push([i, i]) } });
    const panes = [
      { t: '台指期收盤', h: 130, k: 'c', fmt: v => n(v) },
      { t: `外資台指期 多÷空（黃虛線＝${th}）`, h: 100, k: 'r', ref: th, lo0: true, fmt: v => v.toFixed(2) },
    ];
    let y0 = 0, g = '';
    for (const p of panes) {
      const top = y0 + 22, vals = S.map(s => s[p.k]);
      let lo = Math.min(...vals), hi = Math.max(...vals);
      if (p.lo0) lo = 0;
      const y = v => top + p.h - (v - lo) / (hi - lo || 1) * p.h;
      g += `<text x="0" y="${y0 + 13}" fill="#e2d5d1" font-size="13" font-weight="700">${p.t}</text>`;
      for (const [s, e] of bands) g += `<rect x="${(x(s) - 1).toFixed(1)}" y="${top}" width="${Math.max(3, x(e) - x(s) + 2).toFixed(1)}" height="${p.h}" fill="#ff8a3d" opacity=".28"/>`;
      for (const v of [lo, (lo + hi) / 2, hi]) g += `<line x1="${L}" x2="${W - Rr}" y1="${y(v)}" y2="${y(v)}" stroke="#3a2f31"/><text x="${L - 5}" y="${y(v) + 4}" fill="#c9bab6" font-size="11" text-anchor="end">${p.fmt(v)}</text>`;
      if (p.ref) g += `<line x1="${L}" x2="${W - Rr}" y1="${y(p.ref)}" y2="${y(p.ref)}" stroke="#f5c518" stroke-dasharray="5 4"/>`;
      g += `<path d="${vals.map((v, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1)).join('')}" fill="none" stroke="#f7f1ee" stroke-width="2" stroke-linejoin="round"/>`;
      y0 = top + p.h + 12;
    }
    for (const [f, an] of [[0, 'start'], [.5, 'middle'], [1, 'end']]) g += `<text x="${L + pw * f}" y="${y0 + 6}" fill="#c9bab6" font-size="11" text-anchor="${an}">${S[Math.round((N - 1) * f)].d.slice(0, 7)}</text>`;
    return `<svg width="${W}" height="${y0 + 12}" viewBox="0 0 ${W} ${y0 + 12}" style="display:block;touch-action:pan-y" role="img" aria-label="台指期收盤與外資台指期多空比走勢，橘色為多空比低於${th}的日子"><desc>${S.length}個交易日；完整數字見下方表格</desc>${g}<line class="bcx" y1="22" y2="${y0 - 12}" stroke="#f7f1ee" stroke-dasharray="2 3" visibility="hidden"/></svg>`;
  }
  function table() {
    const row = (t, s) => `<tr><td>${t}</td><td class="num">${s.n}</td><td class="num"><b>${s.n ? s.p2 + '%' : '–'}</b></td><td class="num"><b>${s.n ? s.p3 + '%' : '–'}</b></td><td class="num">${s.n ? pct(s.med) : '–'}</td><td class="num">${s.n ? pct(s.avg) : '–'}</td></tr>`;
    return D.stats.map(st => `<h3>多空比 &lt; ${st.th}：之後 ${D.fwd} 個交易日內最大回檔</h3>
<div class="scroll"><table class="mini" style="white-space:nowrap"><thead><tr><th>情況</th><th>天數</th><th>跌≥2%</th><th>跌≥3%</th><th>回檔中位</th><th>回檔平均</th></tr></thead><tbody>
${row(`<b>低於 ${st.th}（全部天）</b>`, st.sig)}${row(`<b>低於 ${st.th}（每段第一天）</b>`, st.first)}${row(`平常日子（${D.first} 起全部）`, st.base)}${row(`同期平常日子（${st.recent_from || '–'} 起）`, st.base_recent)}
</tbody></table></div>`).join('') + `
<details><summary style="cursor:pointer;padding:8px 0;font-size:15px">低於 ${D.th} 的每一段（第一天）</summary><div class="scroll"><table class="mini"><thead><tr><th>第一天</th><th>多空比</th><th>5日內最大回檔</th></tr></thead><tbody>
${D.stats[0].episodes.slice().reverse().map(e => `<tr><td>${e.d}</td><td class="num">${e.r.toFixed(3)}</td><td class="num">${pct(e.dd)}</td></tr>`).join('')}</tbody></table></div></details>`;
  }
  function draw(box) {
    if (!D) { box.innerHTML = '<h2>外資多空比風險預警（觀察中）</h2><p class="muted">載入中…</p>'; return }
    const s = D.stats[0];
    box.innerHTML = `<h2>外資多空比風險預警（觀察中）</h2>
<p>最新 ${D.updated}：外資台指期 多÷空 <b class="num">${D.cur.toFixed(3)}</b>${D.warn ? `，<b style="color:var(--org)">⚠️ 低於 ${D.th}</b>` : `，高於 ${D.th}`}。
低於 ${D.th} 之後 5 日內跌≥3% 的機率 <b class="num">${s.sig.p3 ?? '–'}%</b>，平常日子 ${s.base.p3}%；<b>但只和同一段行情（${s.recent_from || '–'} 起）比是 ${s.base_recent.p3 ?? '–'}%，差距小</b>。</p>
<div class="bcc"></div><p class="bct num" style="min-height:2.4em;font-size:14px" aria-live="off"></p>` + table() + `
<ul class="cmp-why">
<li><b>結論：</b>看起來的預警力大多來自「2026 下半年本來就波動大」。低於門檻的日子全部集中在 2026-06 之後，2024–2025 一次都沒出現，沒有樣本外可以驗；和同期平常日子比只多幾個百分點，不顯著（置換檢定 p≈0.06–0.08）。</li>
<li><b>重疊：</b>「全部天」會把同一段下跌重複算；「每段第一天」只有 ${s.first.n} 次，樣本太少。</li>
<li><b>來源：</b>Threads 作者說「B籌碼&lt;0.08 之後大跌」，他的 B 定義沒公開；期交所公開資料裡最接近的是外資台指期多空比，他舉的 5 天實際是 0.085～0.099，沒有一天低於 0.08。</li>
<li>只當風險提醒參考，不進燈號、不推播。每天自動更新，等出現 2026 下半年以外的訊號再重新評估。</li>
</ul>`;
    const c = box.querySelector('.bcc'), W = Math.max(280, Math.floor(c.clientWidth || 340));
    c.innerHTML = chart(W);
    const S = D.series, N = S.length, svg = c.firstElementChild, line = svg.querySelector('.bcx'), tip = box.querySelector('.bct');
    const show = i => { tip.innerHTML = `<b>${S[i].d}</b>　台指期 ${n(S[i].c)}・外資多÷空 ${S[i].r.toFixed(3)}${S[i].r < D.th ? `・<b style="color:var(--org)">低於 ${D.th}</b>` : ''}` };
    show(N - 1);
    const mv = e => { const r = svg.getBoundingClientRect(), i = Math.max(0, Math.min(N - 1, Math.round((e.clientX - r.left - 52) / (W - 62) * (N - 1)))); const px = 52 + (W - 62) * i / Math.max(1, N - 1); line.setAttribute('x1', px); line.setAttribute('x2', px); line.setAttribute('visibility', 'visible'); show(i) };
    svg.addEventListener('pointermove', mv); svg.addEventListener('pointerdown', mv);
    svg.addEventListener('pointerleave', () => { line.setAttribute('visibility', 'hidden'); show(N - 1) });
  }
  window.BChip = {
    mount(el) { const b = el.querySelector('#bchipSec'); if (!b) return; draw(b); load(() => { const x = document.getElementById('bchipSec'); if (x) draw(x) }) },
  };
  let rw = innerWidth; addEventListener('resize', () => { if (innerWidth === rw) return; rw = innerWidth; const x = document.getElementById('bchipSec'); if (x && D) draw(x) });
})();
