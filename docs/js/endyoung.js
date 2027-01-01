/* ⑧ End Young 指標（還原版／代理指標）：來源 Threads @howjc.young.5 公開判讀規則＋置頂五圖定義（2026-04-19）。
   原公式/參數未公開、券商軟體沒有；本頁公式全部寫死公開，是依判讀規則還原的代理指標，不是他的原指標。
   2026-12-21 校準升級：盤向成本四線（藍EMA12/白20日VWAP/紅EMA55/黃布林）、主力/散戶雙柱（CLV×量＋量中位數分流）、
   量能潮改 flow-MACD 族。優先序：盤向 > 量能潮 > 力道。燈號邏輯不動、只台股、backend 不改。每日記錄 Store eylog 供 08:35 驗證。 */
(() => {
  const pc = v => v == null || isNaN(v) ? '–' : (v >= 0 ? '+' : '') + v.toFixed(2) + '%';
  const f2 = v => v == null || isNaN(v) ? '–' : (v >= 0 ? '+' : '') + v.toFixed(2);
  const ema = (x, p) => { const k = 2 / (p + 1); let v = null;
    return x.map(a => { if (a == null) return null; v = v == null ? a : a * k + v * (1 - k); return v }) };
  const z120 = x => x.map((v, i) => {
    if (i < 119 || v == null) return null;
    const w = x.slice(i - 119, i + 1); if (w.some(a => a == null)) return null;
    const m = w.reduce((a, b) => a + b, 0) / 120;
    const sd = Math.sqrt(w.reduce((a, b) => a + (b - m) ** 2, 0) / 119);
    return sd ? (v - m) / sd : null;
  });
  const pct60 = (arr, i) => { // 目前值在近60根中的百分位（柱最長=接近100）
    if (arr[i] == null) return null;
    const w = arr.slice(Math.max(0, i - 59), i + 1).filter(v => v != null);
    return w.length ? w.filter(v => v <= arr[i]).length / w.length * 100 : null;
  };

  // 代理指標計算（日K/週K共用）：只用當根以前資料，無未來函數
  function compute(bars) {
    const N = bars.length, C = bars.map(b => b.c), V = bars.map(b => b.v || 0);
    // 圖五盤向成本四線：藍盤向=EMA12、白市場成本=20日VWAP、紅多空點=EMA55、黃布林=成本±2σ(20日收盤)
    const blue = ema(C, 12), red = ema(C, 55), cost = [], sig = [];
    for (let i = 0; i < N; i++) {
      if (i < 19) { cost.push(null); sig.push(null); continue }
      let sv = 0, scv = 0, sc = 0;
      for (let j = i - 19; j <= i; j++) { sv += V[j]; scv += C[j] * V[j]; sc += C[j] }
      cost.push(sv ? scv / sv : sc / 20);
      const m = sc / 20; let s2 = 0;
      for (let j = i - 19; j <= i; j++) s2 += (C[j] - m) ** 2;
      sig.push(Math.sqrt(s2 / 19));
    }
    const upper = cost.map((v, i) => v != null ? v + 2 * sig[i] : null);
    const lower = cost.map((v, i) => v != null ? v - 2 * sig[i] : null);
    const slope = blue.map((v, i) => i >= 5 ? (v - blue[i - 5]) / 5 : null); // 藍線斜率 點/日
    // 圖二量能潮：資金流 flow=CLV×量（CLV=收盤在當日高低區間的位置，-1~+1）；潮=flow-MACD(10,26) 後 z 化(120)
    const clv = bars.map(b => b.h > b.l ? ((b.c - b.l) - (b.h - b.c)) / (b.h - b.l) : 0);
    const flow = clv.map((v, i) => v * V[i]);
    const flowMacd = f => { const a = ema(f, 10), b = ema(f, 26); return a.map((v, i) => v - b[i]) };
    const tide = z120(flowMacd(flow));
    // 主力/散戶分流（代理）：量相對60日中位數，量越大越偏主力；權重 w=min(max(量/中位數,0),2)/2
    const med60 = V.map((_, i) => { const w = [...V.slice(Math.max(0, i - 59), i + 1)].sort((a, b) => a - b);
      return w.length % 2 ? w[(w.length - 1) / 2] : (w[w.length / 2 - 1] + w[w.length / 2]) / 2 });
    const wMain = V.map((v, i) => med60[i] ? Math.min(Math.max(v / med60[i], 0), 2) / 2 : 0.5);
    const mainCol = z120(flowMacd(flow.map((v, i) => v * wMain[i])));       // 紅柱 主力
    const retailCol = z120(flowMacd(flow.map((v, i) => v * (1 - wMain[i])))); // 白柱 散戶
    // 力道：z120((收盤-EMA20)/ATR14 Wilder)；>1 力道高、<-1 力道低（純價格乖離，無時間相位，見相位缺口）
    const e20 = ema(C, 20);
    const tr = bars.map((b, i) => i ? Math.max(b.h - b.l, Math.abs(b.h - C[i - 1]), Math.abs(b.l - C[i - 1])) : b.h - b.l);
    const atr = []; let av = null;
    for (const a of tr) { av = av == null ? a : av + (a - av) / 14; atr.push(av) }
    const force = z120(C.map((c, i) => (c - e20[i]) / atr[i]));
    return { blue, red, cost, sig, upper, lower, slope, clv, flow, tide, mainCol, retailCol, e20, atr, force };
  }
  // 圖二 D/E/F 觸發：柱「最長」=60日百分位≥90、「最短」=≤10
  const q60 = (arr, i, q) => { const w = arr.slice(Math.max(0, i - 59), i + 1).filter(v => v != null).sort((a, b) => a - b);
    if (!w.length) return null; const pos = (w.length - 1) * q, lo = Math.floor(pos);
    return w[lo] + (w[Math.min(lo + 1, w.length - 1)] - w[lo]) * (pos - lo) };
  const defTrig = (r, i) => ({
    D: r.force[i] != null && r.force[i] > 1 && r.mainCol[i] >= q60(r.mainCol, i, 0.9),
    E: r.force[i] != null && r.force[i] < -1 && r.retailCol[i] >= q60(r.retailCol, i, 0.9),
    F: r.force[i] != null && r.force[i] < -1 && r.retailCol[i] <= q60(r.retailCol, i, 0.1),
    mainPct: pct60(r.mainCol, i), retailPct: pct60(r.retailCol, i),
  });
  const satCount = (bars, r, i) => {
    const peak = r.tide[i] > 0 && r.tide[i] < Math.max(...r.tide.slice(i - 5, i)) && r.tide[i] <= r.tide[i - 1] ? 1 : 0;
    const fh = r.force[i] != null && r.force[i] > 1 ? 1 : 0;
    const ph = r.cost[i] != null && r.sig[i] && (bars[i].c - r.cost[i]) / (2 * r.sig[i]) > 0.5 ? 1 : 0;
    return { peak, fh, ph, total: peak + fh + ph };
  };
  function weeklyBars(bars) {
    const map = new Map();
    for (const b of bars) {
      const d = new Date(b.t + 'T00:00:00'), day = (d.getDay() + 6) % 7;
      const mon = new Date(d); mon.setDate(d.getDate() - day);
      const key = mon.toISOString().slice(0, 10);
      if (!map.has(key)) map.set(key, { t: b.t, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v || 0, key });
      else { const w = map.get(key); w.t = b.t; w.h = Math.max(w.h, b.h); w.l = Math.min(w.l, b.l); w.c = b.c; w.v += b.v || 0 }
    }
    return [...map.values()];
  }
  const weekBull = (wb, wr, j) => wr.blue[j] > wr.red[j] && wr.tide[j] != null && wr.tide[j] > 0 && wr.cost[j] != null && wb[j].c > wr.cost[j];

  function fwd(bars, idxs, h, dir = 1) {
    const rs = idxs.filter(i => i + h < bars.length).map(i => (bars[i + h].c / bars[i].c * 100 - 100) * dir);
    return rs.length ? { n: rs.length, win: rs.filter(x => x > 0).length / rs.length * 100, avg: rs.reduce((a, x) => a + x, 0) / rs.length } : null;
  }
  function backtest(bars, r, wb, wr) {
    const N = bars.length, base = [...Array(N).keys()].filter(i => i >= 180);
    const wkey = b => { const d = new Date(b.t + 'T00:00:00'), day = (d.getDay() + 6) % 7;
      const mon = new Date(d); mon.setDate(d.getDate() - day); return mon.toISOString().slice(0, 10) };
    const widx = new Map(wb.map((w, j) => [w.key, j]));
    const wBullDay = bars.map(b => { const j = (widx.get(wkey(b)) ?? 0) - 1; return j >= 0 && weekBull(wb, wr, j) });
    const sat = i => satCount(bars, r, i).total;
    const rows = [
      ['基準（任意一天）', base, 1],
      ['藍>紅 多方格局（狀態）', base.filter(i => r.blue[i] > r.red[i]), 1],
      ['藍&lt;紅 空方格局（狀態，做多報酬）', base.filter(i => r.blue[i] < r.red[i]), 1],
      ['D 力道高>1＋主力柱60日最長10%→買', base.filter(i => defTrig(r, i).D), 1],
      ['E 力道低&lt;-1＋散戶柱最長→空（代理不成立，見下）', base.filter(i => defTrig(r, i).E), -1],
      ['F 力道低&lt;-1＋散戶柱最短→買', base.filter(i => defTrig(r, i).F), 1],
      ['量能潮過1（flow-MACD z>1，狀態）', base.filter(i => r.tide[i] > 1), 1],
      ['量能潮紅轉白（事件首日）', base.filter(i => r.tide[i - 1] >= 0 && r.tide[i] < 0), 1],
      ['力道高 >1（狀態）', base.filter(i => r.force[i] > 1), 1],
      ['力道低 &lt;-1（狀態）', base.filter(i => r.force[i] < -1), 1],
      ['硬門檻代理：力道>1＋量能潮>1＋站上白線成本', base.filter(i => r.force[i] > 1 && r.tide[i] > 1 && bars[i].c > r.cost[i]), 1],
      ['三滿足≥2項（事件首日）', base.filter(i => sat(i) >= 2 && sat(i - 1) < 2), 1],
      ['週多方持續（已完成週，狀態）', base.filter(i => wBullDay[i]), 1],
      ['週未多方持續（狀態）', base.filter(i => !wBullDay[i]), 1],
    ];
    return rows.map(([name, idx, dir]) => ({ name, f5: fwd(bars, idx, 5, dir), f20: fwd(bars, idx, 20, dir) }));
  }

  // SVG 小圖：四線圖 / 主力散戶雙柱 / 量能潮紅白柱（含右側投影）
  function fourLineChart(bars, r, nShow = 120) {
    const s = bars.slice(-nShow), rs = {}; for (const k in r) rs[k] = r[k].slice(-nShow);
    const W = 900, H = 280;
    const vals = [...s.map(b => b.c), ...rs.blue, ...rs.red, ...rs.cost.filter(v => v != null)];
    const lo = Math.min(...vals), hi = Math.max(...vals), X = i => 8 + i / (s.length - 1) * (W - 16), Y = v => 22 + (hi - v) / (hi - lo || 1) * (H - 34);
    const path = arr => arr.map((v, i) => v == null ? '' : `${i && arr[i - 1] != null ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ');
    return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto" role="img" aria-label="盤向成本四線圖">
<path d="${path(rs.upper)}" fill="none" stroke="#f5c518" stroke-width="1.2" stroke-dasharray="5 4"/>
<path d="${path(rs.lower)}" fill="none" stroke="#f5c518" stroke-width="1.2" stroke-dasharray="5 4"/>
<path d="${path(rs.red)}" fill="none" stroke="#ff4d4f" stroke-width="2"/>
<path d="${path(rs.cost)}" fill="none" stroke="#f7f1ee" stroke-width="2"/>
<path d="${path(rs.blue)}" fill="none" stroke="#4da3ff" stroke-width="2.2"/>
<path d="${path(s.map(b => b.c))}" fill="none" stroke="#9b8b8f" stroke-width="1.2"/>
<text x="10" y="16" fill="#4da3ff" font-size="13">藍＝盤向 EMA12</text><text x="150" y="16" fill="#f7f1ee" font-size="13">白＝市場成本 20日VWAP</text><text x="360" y="16" fill="#ff4d4f" font-size="13">紅＝多空點 EMA55</text><text x="520" y="16" fill="#f5c518" font-size="13">黃虛線＝布林壓撐</text><text x="660" y="16" fill="#9b8b8f" font-size="13">灰＝收盤</text>
<text x="${W - 170}" y="16" fill="#c9bab6" font-size="13">${s[0].t}～${s[s.length - 1].t}</text></svg>`;
  }
  function dualColChart(r, nShow = 60) {
    const main = r.mainCol.slice(-nShow), retail = r.retailCol.slice(-nShow);
    const W = 900, H = 220, mx = Math.max(...[...main, ...retail].filter(v => v != null).map(Math.abs), 1), mid = H / 2;
    const bw = (W - 16) / nShow;
    const bar = (v, i, off, fill, op) => { if (v == null) return '';
      const h = Math.abs(v) / mx * (mid - 16), y = v >= 0 ? mid - h : mid;
      return `<rect x="${(8 + i * bw + off).toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(1, bw / 2 - 1).toFixed(1)}" height="${h.toFixed(1)}" fill="${fill}" opacity="${op}"/>` };
    return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto" role="img" aria-label="主力散戶雙柱">
<line x1="8" x2="${W - 8}" y1="${mid}" y2="${mid}" stroke="#6b5a5e"/>
${main.map((v, i) => bar(v, i, 0, '#ff4d4f', 0.95)).join('')}${retail.map((v, i) => bar(v, i, bw / 2, '#f7f1ee', 0.75)).join('')}
<text x="10" y="16" fill="#ff4d4f" font-size="13">紅柱＝主力（左）</text><text x="160" y="16" fill="#f7f1ee" font-size="13">白柱＝散戶（右）</text><text x="${W - 150}" y="16" fill="#c9bab6" font-size="13">近${nShow}日，柱長＝強弱</text></svg>`;
  }
  function tideChart(tide, proj, nShow = 90) {
    const s = tide.slice(-nShow), all = [...s, ...proj], W = 900, H = 220;
    const mx = Math.max(...all.filter(v => v != null).map(Math.abs), 1), mid = H / 2, bw = (W - 16) / all.length;
    const bar = (v, i, ghost) => { if (v == null) return '';
      const h = Math.abs(v) / mx * (mid - 14), y = v >= 0 ? mid - h : mid;
      return `<rect x="${(8 + i * bw).toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(1, bw - 1).toFixed(1)}" height="${h.toFixed(1)}" fill="${v >= 0 ? '#ff4d4f' : '#f7f1ee'}" opacity="${ghost ? 0.35 : 0.92}"/>` };
    const y1 = mid - 1 / mx * (mid - 14);
    return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto" role="img" aria-label="量能潮紅白柱與右側投影">
<line x1="8" x2="${W - 8}" y1="${mid}" y2="${mid}" stroke="#6b5a5e"/><line x1="8" x2="${W - 8}" y1="${y1}" y2="${y1}" stroke="#f5c518" stroke-dasharray="5 4"/>
<text x="10" y="${y1 - 4}" fill="#f5c518" font-size="13">量能潮=1</text>
${s.map((v, i) => bar(v, i, false)).join('')}${proj.map((v, i) => bar(v, s.length + i, true)).join('')}
<text x="${8 + s.length * bw}" y="16" fill="#c9bab6" font-size="13">右側投影（價格不變模擬）→</text></svg>`;
  }

  async function render(el) {
    el.innerHTML = '<p class="empty">計算 End Young 還原版代理指標中…</p>';
    const D = await fetch('data/kline_d.json?t=' + Math.floor(Date.now() / 600000), { cache: 'no-store' })
      .then(x => x.ok ? x.json() : null).catch(() => null);
    if (S.route !== 'endyoung') return;
    let bars = D?.d ? D.d.map((d, i) => ({ t: d, o: D.o[i], h: D.h[i], l: D.l[i], c: D.c[i], v: D.v[i] })) : [];
    const lastT = bars.length ? bars[bars.length - 1].t : '';
    for (const b of S.market?.kline || []) if (b.d > lastT) bars.push({ t: b.d, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v, live: !!b.live });
    // 今日即時暫定棒（core liveBar 用即時價合成、盤前價=昨收 carry-forward）不是
    // 完整日K：不可標成「今日收」也不能進指標/回測/eylog（2026-12-31 第二批：
    // 12/31 盤前把 12/30 收 39,205 寫成 12/31 收）。分離出來只當暫定價提示，
    // 判讀與回測一律用最後一根完整日K，標題明寫實際資料日。
    const lastBar = bars[bars.length - 1];
    const nowD = new Date(), todayStr = `${nowD.getFullYear()}-${String(nowD.getMonth() + 1).padStart(2, '0')}-${String(nowD.getDate()).padStart(2, '0')}`;
    // 13:45 日盤收盤後今日棒視為完整（後端盤後仍標 live 並以收盤價覆寫，不可誤排除）
    const liveBar = lastBar?.live && lastBar.t >= todayStr && nowD.getHours() * 60 + nowD.getMinutes() < 13 * 60 + 45 ? lastBar : null;
    if (liveBar) bars = bars.slice(0, -1);
    if (bars.length < 200) { el.innerHTML = '<p class="empty">台指期日K不足，算不出代理指標。</p>'; return }
    const r = compute(bars), i = bars.length - 1, b = bars[i];
    const wb = weeklyBars(bars), wr = compute(wb), wj = wb.length - 1;
    const wBullNow = weekBull(wb, wr, wj);
    let wStreak = 0; for (let j = wj; j >= 0 && weekBull(wb, wr, j); j--) wStreak++;
    const def = defTrig(r, i);
    // 右側投影：未來20根價格不變、量=近20日中位數（CLV=0，資金流歸零，潮自然衰減）
    const medV = [...bars.slice(-20).map(x => x.v || 0)].sort((a, c) => a - c)[10];
    const fb = bars.concat([...Array(20)].map((_, k) => ({ t: '+' + (k + 1), o: b.c, h: b.c, l: b.c, c: b.c, v: medV })));
    const pr = compute(fb);
    const projTide = pr.tide.slice(-20), projForce = pr.force.slice(-20);
    const cross = (arr, level, dir) => { const k = arr.findIndex(v => v != null && (dir > 0 ? v > level : v < level)); return k < 0 ? '20根內不出現' : `約第 ${k + 1} 個交易日` };
    // 四線相對位置（圖五判讀）
    const blueRed = r.blue[i] > r.red[i];
    const blueWhite = r.blue[i] > r.cost[i];
    const crossBW = [...Array(10)].some((_, k) => (r.blue[i - k] - r.cost[i - k]) * (r.blue[i - k - 1] - r.cost[i - k - 1]) < 0);
    const whitePos = r.cost[i] > b.c ? '白線在現價上方＝多方空間小（上方套牢成本壓著）' : '白線在現價下方＝多方空間大（成本在下面撐）';
    const divBW = (r.blue[i] - r.cost[i]) / r.atr[i];
    const relTxt = `${blueRed ? '藍在紅上方＝多方格局' : '藍破紅＝空方格局'}；${crossBW ? '藍白近10日交錯＝盤整' : blueWhite ? '藍在白上方＝盤向領先成本' : '藍在白下方＝盤向落後成本'}；${whitePos}；藍白乖離 ${f2(divBW)} ATR${Math.abs(divBW) > 1 ? '（乖離大，圖五說是買賣參考區）' : ''}。`;
    const panTxt = r.slope[i] > 0 ? '往上' : '往下';
    const tideRed = r.tide[i] >= 0, tideShrink = tideRed && r.tide[i] < r.tide[i - 1];
    const redWhite = r.tide[i - 1] >= 0 && r.tide[i] < 0;
    const peakRecent = r.tide[i] > 0 && r.tide[i] < Math.max(...r.tide.slice(i - 5, i));
    const phase = r.tide[i] > 1 && r.force[i] > 1 ? '過熱（量能強＋力道高，防力竭）'
      : !tideRed && r.force[i] < -1 ? '拋售（白柱＋力道低，他說等拋售後才買）'
      : tideShrink ? '買氣弱（紅縮＝修正訊號）' : tideRed ? '紅柱延續（買氣在）' : '白柱（空方主導，不接）';
    const sat = satCount(bars, r, i);
    const key = +(localStorage.getItem('txo.eyKey3') || 39500); // 預設關鍵價：他 2026-12-31 說一舉站上 39,500 才解除紅棒不追
    const chk = [r.force[i] > 1, r.tide[i] > 1, b.c > key];
    const w20 = bars.slice(-20), hi20 = Math.max(...w20.map(x => x.h)), lo20 = Math.min(...w20.map(x => x.l)), amp = hi20 - lo20;
    const upT = hi20 + amp * 0.382, dnT = lo20 - amp * 0.382;
    const bt = backtest(bars, r, wb, wr);
    const btCell = f => f ? `${f.n}次 勝率${f.win.toFixed(1)}% 均<b class="${f.avg >= 0 ? 'r' : 'g'}">${pc(f.avg)}</b>` : '樣本不足/幾乎不觸發';
    const liveTxt = liveBar ? `（${liveBar.t} 今日日K未收盤、即時暫定價 ${n(liveBar.c)} 未計入；判讀用最後完整日K ${b.t}）` : '';
    const verdict = !wBullNow
      ? `週指標未多方持續（週藍${wr.blue[wj] > wr.red[wj] ? '上紅' : '破紅'}、週量能潮${wr.tide[wj] >= 0 ? '紅' : '白'} ${f2(wr.tide[wj])}）→ 依他的規則不安心抱多；日線${relTxt}優先序先看盤向，力道只管反彈/回檔時機。`
      : `週多方持續 ${wStreak} 週 → 依他的規則才安心抱多；日線${relTxt}力道只管進出時機。`;
    const defRow = (name, on, desc) => `<tr><td><b>${name}</b></td><td>${desc}</td><td>${on ? '<b class="r">觸發</b>' : '未觸發'}</td></tr>`;
    el.innerHTML = `<section class="hero"><h1>⑧ End Young 指標（還原版）</h1>
<p>來源 Threads <b>@howjc.young.5</b> 公開判讀規則＋置頂五圖定義（2026-04-19）。<b class="r">誠實標註：他的原公式/參數未公開、券商軟體沒有，本頁是依公開判讀規則還原的「代理指標」，不是他的原指標。</b>公式全部寫死公開在下方；優先序 <b>盤向 &gt; 量能潮 &gt; 力道</b>，不逆長週期。資料：台指期完整日K ${bars[0].t}～${b.t} 共 ${bars.length} 根${liveTxt}。2026-12-21 校準升級：四線圖＋主力/散戶雙柱＋量能潮改 flow-MACD 族。</p></section>

<section class="sec"><h2>白話判讀卡（資料日 ${b.t} 收 ${n(b.c)}${liveBar ? `・${liveBar.t} 暫定價 ${n(liveBar.c)} 未計入` : ''}）</h2>
<p><b>${verdict}</b></p>
<div class="kpis">
<div class="kpi"><span>① 盤向四線（最優先）</span><b class="${blueRed ? 'r' : 'g'}">${blueRed ? '藍上紅 多方' : '藍破紅 空方'}・藍${panTxt}</b><small>藍盤向 ${n(r.blue[i])}（斜率 ${s(r.slope[i])} 點/日）・白成本 ${n(r.cost[i])}・紅多空點 ${n(r.red[i])}・黃布林 ${n(r.lower[i])}～${n(r.upper[i])}。${relTxt}</small></div>
<div class="kpi"><span>② 量能潮（≠成交量，flow-MACD）</span><b class="${tideRed ? 'r' : ''}">${tideRed ? '紅柱' : '白柱'} ${f2(r.tide[i])}</b><small>${phase}${redWhite ? '・剛紅轉白＝他說空方無解不接' : ''}${peakRecent ? '・波峰後縮小' : ''}。資金流 CLV×量 的 MACD(10,26) 再 z 化，&gt;1 算強</small></div>
<div class="kpi"><span>③ 力道（只管時機）</span><b>${f2(r.force[i])}</b><small>${r.force[i] > 1 ? '力道高＝多方力竭，作空/離場時機' : r.force[i] < -1 ? '力道低＝空方力竭，作多時機' : '力道中性，不單獨動作'}（乖離 z 化；<b>無時間相位，代理做不到他的力道高時間排程，見下方相位缺口</b>）</small></div>
<div class="kpi"><span>主力紅柱 / 散戶白柱（代理分流）</span><b>${f2(r.mainCol[i])} / ${f2(r.retailCol[i])}</b><small>主力柱60日百分位 ${def.mainPct == null ? '–' : def.mainPct.toFixed(0)}、散戶柱 ${def.retailPct == null ? '–' : def.retailPct.toFixed(0)}（100=最長）。分流靠量相對60日中位數，非真大單/小單</small></div>
<div class="kpi"><span>漲跌滿足（測量目標代理）</span><b>${n(dnT)} ～ ${n(upT)}</b><small>近20日高低 ${n(lo20)}～${n(hi20)}，幅 ${n(amp)}；上滿足=高+0.382幅、下滿足=低-0.382幅</small></div>
<div class="kpi"><span>週線版（長週期）</span><b class="${wBullNow ? 'r' : 'g'}">${wBullNow ? `週多方持續 ${wStreak} 週` : '週未多方持續'}</b><small>本週（至${wb[wj].t}）週藍 ${n(wr.blue[wj])} vs 週紅 ${n(wr.red[wj])}、週量能潮 ${f2(wr.tide[wj])}、週力道 ${f2(wr.force[wj])}、週成本 ${n(wr.cost[wj])}。只有週多方持續才安心抱多</small></div>
</div>
<p><b>三滿足計數：${sat.total}/3</b>（量能波峰後縮 ${sat.peak ? '✓' : '✗'}・力道高 ${sat.fh ? '✓' : '✗'}・貼近布林上軌 ${sat.ph ? '✓' : '✗'}）${sat.total >= 2 ? '→ 滿足兩項，他說行情暫告一段' : '→ 未達兩項，行情未滿足'}。</p>
<p><b>唯一轉強硬門檻檢核</b>（力道過1＋量能潮過1＋站上關鍵價，三者全過才轉強）：
力道 ${f2(r.force[i])} ${chk[0] ? '✓' : '✗'}・量能潮 ${f2(r.tide[i])} ${chk[1] ? '✓' : '✗'}・收盤 ${n(b.c)} vs 關鍵價
<input id="eyKey" type="number" value="${key}" style="width:110px;min-height:36px"> ${chk[2] ? '✓ 已站上' : '✗ 未站上'}
→ <b>${chk.every(Boolean) ? '三項全過＝轉強成立' : `只過 ${chk.filter(Boolean).length}/3，未轉強`}</b></p></section>

<section class="sec"><h2>與他主張對照（已登記主張至 12/21）</h2>
<p class="muted">⚠ 本卡已登記的主張最新到 12/21；12/22 之後的新發言由追蹤排程補登，未補登前不代表他沒發言，也不要拿 12/21 的主張做今天的行情。</p>
<p><b>12/21 09:23「高勿搶多／低接設損可試／高空設損」；10:06「60K紅棒量能潮不太對」。</b>
當日開 39,575（較 12/18 日收 38,757 跳空 +818 點，但夜盤已先反映、盤中是平開下殺 39,056 再拉回），
<b>39,960 壓力缺口</b>：日高 39,965 只越 5 點、收 39,873 在壓力下方 87 點＝壓力當日有效、未站上。
硬門檻只過 <b>1/3</b>：力道代理 <b>0.48</b> ✗（12/18 為 0.04）、日量能潮代理 <b>1.10</b> ✓、站上 39,960 ✗
→ 與他「高勿搶多」一致：價格強，但力道與關鍵價都沒過，不追高、低接要設損。</p>
<p><b>錨定 60K 校準發現：</b>他的 60K 是盤面錨定切分（08:45 起），不是鐘點切分。12/21 錨定 60K 紅棒那根量能潮代理 −0.68、全日潮皆負（價格漲、潮不跟），正好重現他說的「紅棒量能潮不太對」；鐘點切分則算出 +1.16 看似正常。後續校準一律用錨定版（本頁日K版不受影響）。</p>
<p><b>12/18 主張：</b>「39,300 跌破飄下去、週指標未多方持續不抱多」→ 最新 ${b.t} 收 ${n(b.c)}，${b.c >= 39300 ? '已站回 39,300 上方，該主張的跌破前提已解除' : '已跌破 39,300，該主張的跌破前提成立、飄下去風險未解除'}；週指標${wBullNow ? '已多方持續' : '仍未多方持續'}。主張逐日存 eylog，08:35/08:42 結算對錯，新主張以他最新發言為準。</p></section>

<section class="sec"><h2>盤向成本四線圖（圖五）</h2>${fourLineChart(bars, r)}
<p><b>相對位置白話：</b>${relTxt}藍上紅多方、藍破紅空方、藍白交錯盤整；白線在上多方空間小、在下空間大；黃布林上軌＝壓力、下軌＝支撐，大漲大跌後軌道自動變寬，不要把寬軌當精準價位。</p>
<p class="muted">校準（2026-12-21 四線圖校準版，台指日K 1,934根、狀態樣本重疊未去重）：藍&gt;紅濾網成立（藍&gt;紅後20日均 +2.08% vs 藍&lt;紅 +0.38%）；但「白線在上空間小」代理版不成立（白在上反而 +2.70% 優於白在下 +1.87%），空間說法只當參考。</p></section>

<section class="sec"><h2>主力／散戶雙柱（圖二）＋ D/E/F 觸發</h2>${dualColChart(r)}
<div style="overflow-x:auto"><table class="mini"><thead><tr><th>組合</th><th>定義（代理）</th><th>目前</th></tr></thead><tbody>
${defRow('D 買進', def.D, `力道高（${f2(r.force[i])}，需&gt;1）＋主力紅柱最長（百分位 ${def.mainPct == null ? '–' : def.mainPct.toFixed(0)}，需≥90）`)}
${defRow('E 賣出做空', def.E, `力道低（${f2(r.force[i])}，需&lt;-1）＋散戶白柱最長（百分位 ${def.retailPct == null ? '–' : def.retailPct.toFixed(0)}，需≥90）`)}
${defRow('F 買進', def.F, `力道低（${f2(r.force[i])}，需&lt;-1）＋散戶白柱最短（百分位 ${def.retailPct == null ? '–' : def.retailPct.toFixed(0)}，需≤10）`)}
</tbody></table></div>
<p><b>校準結論（2026-12-21，五種分流重測）：</b>D 成立且穩健——五種分流 20 日勝率 71–88%、均 +3.28%～+4.44%（基準 +1.65%），但本質接近「趨勢強＋資金流強」順勢組合。
<b class="r">E 代理不成立</b>——有號柱版跨分流一致反向：力道低＋散戶柱長之後反而漲（做空 20 日均 −0.99%～−2.35%），比較像散戶承接/跌深反彈，E 觸發也不要照做空；他的白柱可能不是有號資金流、而是活動量類無號量，待驗證。
F 弱至中（+0.92%～+3.45%，不穩定）。真籌碼分流（法人未平倉/PCR）公開歷史只有約 267 日、樣本太短，驗證不了。</p></section>

<section class="sec"><h2>量能潮（flow-MACD 族）＋右側投影</h2>${tideChart(r.tide, projTide)}
<p>量能潮已改 <b>flow-MACD 族</b>：資金流＝CLV×量（收盤位置×量），潮＝(EMA10−EMA26)資金流再 z 化。校準依據：流量變化型才符合他 12/18「紅且&gt;1」與過1約一成頻率，水準型（價格MACD/成本乖離）出局；快窗8–15、慢窗15–50 是平台區，參數不敏感。錨定 60K 校準發現見上方主張對照（60K 須盤面錨定切分；錨定潮翻多有用、翻空沒用、潮&gt;1 追多反而回落，小樣本待累積）。</p>
<p>右側投影假設（誠實標模擬）：<b>未來20根價格完全不變（${n(b.c)}）、量＝近20日中位數</b>，程式模擬指標自然衰減：
量能潮跌破1 ${cross(projTide, 1, -1)}、轉白（&lt;0）${cross(projTide, 0, -1)}；力道升破0 ${cross(projForce, 0, 1)}、升破1 ${cross(projForce, 1, 1)}、跌破-1 ${cross(projForce, -1, -1)}。
投影只回答「價格不動時指標何時自然轉折」，不是價格預測；實際價格一動，投影全部重算。</p></section>

<section class="sec"><h2>相位缺口（誠實標：代理做不到）</h2>
<p>他說<b>力道高時間可事前排程、且價格路徑改變時力道高時間不變</b>（沒上漲力道也會自然達最高）。2026-12-21 校準結論：這在數學上需要力道含<b>與價格路徑脫鉤的時鐘（固定週期相位）成分、且相位主導</b>（價格乖離權重 α≲0.3，α≥0.5 峰時就被價格路徑拖走）。
價格資料本身找不到固定週期證據（純價格力道峰間距變異係數 0.75，固定週期應≈0），純相位也幾乎沒有預測力。
<b class="r">本頁力道是純價格乖離，結構上做不到他的力道高時間排程</b>——只能當乖離位置看，不能拿來預告他說的力道高時間。要補這塊需要累積他的力道高低時間標籤，參數目前未知、列待驗證。</p></section>

<section class="sec"><h2>回測（資料至 ${b.t}・完整日K ${bars.length}根，無未來函數；前瞻5/20日 vs 基準）</h2>
<div style="overflow-x:auto"><table class="mini"><thead><tr><th>訊號（代理定義）</th><th>5日後</th><th>20日後</th></tr></thead>
<tbody>${bt.map(x => `<tr><td>${x.name}</td><td>${btCell(x.f5)}</td><td>${btCell(x.f20)}</td></tr>`).join('')}</tbody></table></div>
<p class="muted">讀法：狀態型樣本彼此重疊、勝率不可當獨立事件；多頭行情段基準本來就偏上（任意一天20日勝率約六成四、均約+1.65%），訊號要贏基準才算有用。
本表為開頁即時重算（根數隨資料更新，如藍&gt;紅列數字會與下方寫死的 2026-12-21 校準版略有不同，屬口徑期間不同、不是算錯）。重點：D 組合與藍&gt;紅濾網可用；E 代理不成立（觸發不做空）；量能潮波峰後走空、力竭反轉在日線代理也不成立。原指標公式未知，代理回測不能證明/推翻他的原指標。⑦準確度同步列管。</p>
<p><b>嚴格回測（2026-12-21，事件去重＋扣0.05%成本＋MAE，台指日K 1,935根）：</b>
去重就是同訊號間隔滿持有期才算新事件，避免連續觸發灌水；MAE＝持有期間最深回撤中位數。
<b>D 組合去重後仍成立</b>：20日14次勝79%均+4.50%、MAE中位僅-1.22%，前後半樣本都正（+4.10%/+4.72%）；
<b>硬門檻代理</b>（力道&gt;1＋潮&gt;1＋站成本）20日26次勝77%均+3.34%、MAE-1.33%，60日15次勝80%均+6.32%。
基準去重20日勝61%均+1.67%、MAE-2.65%。
<b>量能潮單獨過1去重後弱</b>（20日56次勝61%均+1.31%，沒贏基準），要跟力道＋成本組合才有用；
潮翻多20日65次勝65%均+1.81%普通；<b class="r">潮翻空做空、波峰確認走空都不行</b>（20日均-1.92%/-2.29%，翻空後反而漲）。
藍&gt;紅是格局濾網（嚴格回測版、1,935根：狀態20日均+2.03% vs 藍&lt;紅+0.35%；與上方四線圖校準版 +2.08%/+0.38% 差異來自樣本根數與計算批次，結論相同），但藍紅交叉事件本身沒用（上穿20日均-0.31%、下穿做空-3.46%）。
F 只有1日反彈（71%勝、+0.58%），20日去重均-0.12%不成立；E 幾乎不觸發（2次）且做空虧。
白線空間說法弱：白在下20日+2.13% vs 白在上+1.96%，差距小、只當參考。
持續驗證：每日 eylog 記錄＋08:35/08:42 結算 D/硬門檻觸發後5/20/60日與 MAE，累積新事件再評分級，不因單日改參數。</p></section>

<section class="sec"><h2>公式（寫死公開，代理定義）</h2>
<ul>
<li><b>四線</b>：藍盤向＝EMA12（收盤）；白市場成本＝20日VWAP Σ(收盤×量)/Σ量；紅多空點＝EMA55；黃布林＝白線 ±2σ，σ＝20日收盤標準差。盤向斜率＝藍線5日變化/5。</li>
<li><b>量能潮</b>＝z120((EMA10−EMA26)(CLV×量))，CLV＝((收盤−低)−(高−收盤))/(高−低)；正紅負白，&gt;1 算強。flow-MACD 族、非成交量本身。</li>
<li><b>主力/散戶雙柱</b>：同一資金流依量相對60日中位數分流（權重 w=min(max(量/中位數,0),2)/2，主力拿 w、散戶拿 1−w），各自 flow-MACD(10,26) 後 z 化；柱最長＝60日百分位≥90、最短≤10。非真大單/小單，誠實標代理。</li>
<li><b>力道</b>＝z120((收盤−EMA20)/ATR14)；&gt;1 力道高、&lt;-1 力道低。純價格乖離、無時間相位（相位缺口見上）。</li>
<li><b>D/E/F</b>＝圖二組合（D 買/E 空/F 買），觸發條件與校準結論見雙柱區；E 代理不成立。</li>
<li><b>漲跌滿足</b>＝近20日高+0.382×(高−低)／近20日低−0.382×(高−低)；<b>三滿足</b>＝量能波峰後縮＋力道&gt;1＋(收盤−成本)/(2σ)&gt;0.5，≥2項。</li>
<li><b>週線版</b>＝日K合成週K（週一分組）同公式；週多方持續＝週藍&gt;週紅＋週量能潮&gt;0＋週收&gt;週成本。回測週訊號只用已完成週。</li>
<li><b>右側投影</b>＝未來20根價格不變模擬（假設寫在圖下）。每日狀態存 <b>eylog</b>（${Store.where()}），供每日08:35驗證判讀與主張。</li>
</ul><p class="muted">不是買賣建議；燈號邏輯未因本頁更動，只加台股內容。</p></section>`;
    const inp = el.querySelector('#eyKey');
    if (inp) inp.onchange = () => { save('txo.eyKey3', String(+inp.value || 39500)); render(el) };
    // 每日記錄 eylog：同日期覆寫，供08:35驗證
    try {
      const rec = { date: b.t, close: b.c, blue: Math.round(r.blue[i]), cost: Math.round(r.cost[i]), red: Math.round(r.red[i]),
        slope: Math.round(r.slope[i]), tide: +r.tide[i].toFixed(3), force: +r.force[i].toFixed(3),
        main: +r.mainCol[i].toFixed(3), retail: +r.retailCol[i].toFixed(3),
        mainPct: def.mainPct == null ? null : Math.round(def.mainPct), retailPct: def.retailPct == null ? null : Math.round(def.retailPct),
        D: def.D, E: def.E, F: def.F, sat: sat.total, chk: chk.map(x => x ? 1 : 0), key, weekBull: wBullNow,
        weekTide: wr.tide[wj] == null ? null : +wr.tide[wj].toFixed(3),
        claim39960: b.c < 39960 ? 'below' : 'above', claimKey: b.c < key ? 'below' : 'above' };
      const log = await Store.load('eylog');
      const old = log.findIndex(x => x.date === rec.date);
      if (old >= 0) log[old] = rec; else log.push(rec);
      await Store.save('eylog', log.slice(-400));
    } catch (e) {}
  }
  P.endyoung = { render, every: 600000 }; // 只讀日K（10分鐘快取），10分鐘重算一次
  X['page-endyoung'] = ['End Young 指標（還原版）怎麼看', '<ul><li><b>先看四線</b>：藍上紅多方、藍破紅空方、藍白交錯盤整；白線在下空間大、在上空間小。</li><li><b>量能潮紅縮＝修正、紅轉白＝不接</b>；力道高防力竭、力道低等反彈，但力道高時間排程代理做不到（相位缺口）。</li><li><b>D 組合可用、E 代理不成立不要照做空</b>；週未多方持續不抱多；轉強要力道過1＋量能過1＋站上關鍵價三項全過。</li><li>原公式未公開，本頁是代理還原版；回測表在頁面下方，贏基準才算有用。</li></ul>'];
})();
