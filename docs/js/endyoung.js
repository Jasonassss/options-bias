/* ⑧ End Young 指標（還原版／代理指標）：來源 Threads @howjc.young.5 公開判讀規則（982篇貼文+900篇本人回覆解析）。
   原公式/參數未公開、券商軟體沒有；本頁公式全部寫死公開，是依判讀規則還原的代理指標，不是他的原指標。
   優先序：盤向 > 量能潮 > 力道。燈號邏輯不動、只台股、backend 不改。每日記錄 Store eylog 供 08:35 驗證。 */
(() => {
  const pc = v => v == null || isNaN(v) ? '–' : (v >= 0 ? '+' : '') + v.toFixed(2) + '%';
  const f2 = v => v == null || isNaN(v) ? '–' : (v >= 0 ? '+' : '') + v.toFixed(2);
  const ema = (x, p) => { const k = 2 / (p + 1); let v = null;
    return x.map(a => { if (a == null) return null; v = v == null ? a : a * k + v * (1 - k); return v }) };

  // 代理指標計算（日K/週K共用）：只用當根以前資料，無未來函數
  function compute(bars) {
    const N = bars.length, C = bars.map(b => b.c), V = bars.map(b => b.v || 0);
    const typ = bars.map(b => (b.h + b.l + b.c) / 3);
    const cost = [], sig = [], sma20 = [];
    for (let i = 0; i < N; i++) {
      if (i < 19) { cost.push(null); sig.push(null); sma20.push(null); continue }
      let sv = 0, stv = 0, st = 0, sc = 0;
      for (let j = i - 19; j <= i; j++) { sv += V[j]; stv += typ[j] * V[j]; st += typ[j]; sc += C[j] }
      cost.push(sv ? stv / sv : st / 20); sma20.push(sc / 20);
      const m = st / 20; let s2 = 0;
      for (let j = i - 19; j <= i; j++) s2 += (typ[j] - m) ** 2;
      sig.push(Math.sqrt(s2 / 20));
    }
    const costE = ema(cost, 12);
    const slope = costE.map((v, i) => i >= 5 && v != null && costE[i - 5] != null ? (v - costE[i - 5]) / 5 : null);
    const mom = C.map((c, i) => {
      if (!i) return 0;
      const w = V.slice(Math.max(0, i - 19), i + 1), avg = w.reduce((a, x) => a + x, 0) / w.length;
      return (c / C[i - 1] - 1) * 100 * (avg ? V[i] / avg : 1);
    });
    const e12 = ema(mom, 12), e26 = ema(mom, 26);
    // ×5 為顯示校準：讓「過1」約落在歷史九成位（原始柱 p90≈0.20）；校準係數看過全樣本，回測打折看
    const tide = e12.map((v, i) => (v - e26[i]) * 5);
    const e20 = ema(C, 20);
    const tr = bars.map((b, i) => i ? Math.max(b.h - b.l, Math.abs(b.h - C[i - 1]), Math.abs(b.l - C[i - 1])) : b.h - b.l);
    const atr = tr.map((_, i) => i >= 13 ? tr.slice(i - 13, i + 1).reduce((a, x) => a + x, 0) / 14 : null);
    const force = C.map((c, i) => atr[i] ? (c - e20[i]) / atr[i] : null);
    const main = cost.map((v, i) => v != null && atr[i] ? (v - sma20[i]) / atr[i] : null);
    const upper = cost.map((v, i) => v != null ? v + 2 * sig[i] : null);
    const lower = cost.map((v, i) => v != null ? v - 2 * sig[i] : null);
    return { cost, sig, sma20, costE, slope, mom, tide, e20, atr, force, main, upper, lower };
  }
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
  const weekBull = (wb, wr, j) => wr.slope[j] != null && wr.slope[j] > 0 && wr.tide[j] > 0 && wr.cost[j] != null && wb[j].c > wr.cost[j];

  function fwd(bars, idxs, h) {
    const rs = idxs.filter(i => i + h < bars.length).map(i => bars[i + h].c / bars[i].c * 100 - 100);
    return rs.length ? { n: rs.length, win: rs.filter(x => x > 0).length / rs.length * 100, avg: rs.reduce((a, x) => a + x, 0) / rs.length } : null;
  }
  function backtest(bars, r, wb, wr) {
    const N = bars.length, base = [...Array(N).keys()].filter(i => i >= 60);
    // 週訊號只用已完成週（上一週），無未來函數
    const wkey = b => { const d = new Date(b.t + 'T00:00:00'), day = (d.getDay() + 6) % 7;
      const mon = new Date(d); mon.setDate(d.getDate() - day); return mon.toISOString().slice(0, 10) };
    const widx = new Map(wb.map((w, j) => [w.key, j]));
    const wBullDay = bars.map(b => { const j = (widx.get(wkey(b)) ?? 0) - 1; return j >= 0 && weekBull(wb, wr, j) });
    const sat = i => satCount(bars, r, i).total;
    const rows = [
      ['基準（任意一天，i≥60）', base],
      ['盤向往下（斜率<0，狀態）', base.filter(i => r.slope[i] != null && r.slope[i] < 0)],
      ['盤向＋市場成本同向往下（狀態）', base.filter(i => r.slope[i] != null && r.slope[i] < 0 && r.cost[i] < r.cost[i - 5])],
      ['量能潮紅轉白（事件首日）', base.filter(i => r.tide[i - 1] >= 0 && r.tide[i] < 0)],
      ['量能潮紅縮（紅柱變短，狀態）', base.filter(i => r.tide[i] > 0 && r.tide[i] < r.tide[i - 1])],
      ['量能潮過1（狀態）', base.filter(i => r.tide[i] > 1)],
      ['力道高 >1（狀態）', base.filter(i => r.force[i] != null && r.force[i] > 1)],
      ['力道低 <-1（狀態）', base.filter(i => r.force[i] != null && r.force[i] < -1)],
      ['三滿足≥2項（事件首日）', base.filter(i => sat(i) >= 2 && sat(i - 1) < 2)],
      ['唯一門檻代理：力道>1＋量能>1＋站上市場成本', base.filter(i => r.force[i] > 1 && r.tide[i] > 1 && bars[i].c > r.cost[i])],
      ['週多方持續（已完成週，狀態）', base.filter(i => wBullDay[i])],
      ['週未多方持續（狀態）', base.filter(i => !wBullDay[i])],
      ['主力VS散戶代理 >0（成本>SMA20）', base.filter(i => r.main[i] != null && r.main[i] > 0)],
    ];
    return rows.map(([name, idx]) => ({ name, f5: fwd(bars, idx, 5), f20: fwd(bars, idx, 20) }));
  }

  // SVG 小圖：價格+成本+布林軌 / 量能潮紅白柱（含右側投影）/ 力道
  function lineChart(bars, r, nShow = 120) {
    const s = bars.slice(-nShow), rs = {}; for (const k in r) rs[k] = r[k].slice(-nShow);
    const W = 900, H = 260, vals = [...s.map(b => b.h), ...s.map(b => b.l), ...rs.upper.filter(v => v != null), ...rs.lower.filter(v => v != null)];
    const lo = Math.min(...vals), hi = Math.max(...vals), X = i => 8 + i / (s.length - 1) * (W - 16), Y = v => 8 + (hi - v) / (hi - lo || 1) * (H - 16);
    const path = arr => arr.map((v, i) => v == null ? '' : `${i && arr[i - 1] != null ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ');
    return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto" role="img" aria-label="價格與市場成本布林軌">
<path d="${path(rs.upper)}" fill="none" stroke="#f5c518" stroke-width="1.2" stroke-dasharray="5 4"/>
<path d="${path(rs.lower)}" fill="none" stroke="#f5c518" stroke-width="1.2" stroke-dasharray="5 4"/>
<path d="${path(rs.cost)}" fill="none" stroke="#f5c518" stroke-width="2"/>
<path d="${path(s.map(b => b.c))}" fill="none" stroke="#f7f1ee" stroke-width="1.8"/>
<text x="10" y="18" fill="#f5c518" font-size="13">黃＝市場成本±2σ布林軌</text><text x="230" y="18" fill="#f7f1ee" font-size="13">白＝收盤</text>
<text x="${W - 130}" y="18" fill="#c9bab6" font-size="13">${s[0].t}～${s[s.length - 1].t}</text></svg>`;
  }
  function tideChart(tide, proj, nShow = 90) {
    const s = tide.slice(-nShow), all = [...s, ...proj], W = 900, H = 220;
    const mx = Math.max(...all.map(Math.abs), 1), mid = H / 2, bw = (W - 16) / all.length;
    const bar = (v, i, ghost) => { const h = Math.abs(v) / mx * (mid - 14), y = v >= 0 ? mid - h : mid;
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
    for (const b of S.market?.kline || []) if (b.d > lastT) bars.push({ t: b.d, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v });
    if (bars.length < 120) { el.innerHTML = '<p class="empty">台指期日K不足，算不出代理指標。</p>'; return }
    const r = compute(bars), i = bars.length - 1, b = bars[i];
    const wb = weeklyBars(bars), wr = compute(wb), wj = wb.length - 1;
    const wBullNow = weekBull(wb, wr, wj);
    let wStreak = 0; for (let j = wj; j >= 0 && weekBull(wb, wr, j); j--) wStreak++;
    // 右側投影：未來20根價格不變、量=近20日中位數、ATR凍結（力道分母不隨假設量縮小）
    const medV = [...bars.slice(-20).map(x => x.v || 0)].sort((a, c) => a - c)[10];
    const fb = bars.concat([...Array(20)].map((_, k) => ({ t: '+' + (k + 1), o: b.c, h: b.c, l: b.c, c: b.c, v: medV })));
    const pr = compute(fb);
    const projTide = pr.tide.slice(-20);
    const projForce = pr.e20.slice(-20).map(v => (b.c - v) / r.atr[i]);
    const cross = (arr, level, dir) => { const k = arr.findIndex(v => dir > 0 ? v > level : v < level); return k < 0 ? '20根內不出現' : `約第 ${k + 1} 個交易日` };
    // 狀態標籤
    const panTxt = r.slope[i] > 0 ? '往上' : '往下', bothDown = r.slope[i] < 0 && r.cost[i] < r.cost[i - 5];
    const tideRed = r.tide[i] >= 0, tideShrink = tideRed && r.tide[i] < r.tide[i - 1];
    const redWhite = r.tide[i - 1] >= 0 && r.tide[i] < 0;
    const peakRecent = r.tide[i] > 0 && r.tide[i] < Math.max(...r.tide.slice(i - 5, i));
    const divTop = b.c >= Math.max(...bars.slice(i - 19, i + 1).map(x => x.c)) && r.tide[i] < Math.max(...r.tide.slice(i - 19, i + 1)) * 0.8;
    const divBot = b.c <= Math.min(...bars.slice(i - 19, i + 1).map(x => x.c)) && r.tide[i] > Math.min(...r.tide.slice(i - 19, i + 1)) * 0.8;
    const phase = r.tide[i] > 1 && r.force[i] > 1 ? 'C 過熱（量能強＋力道高，防力竭）'
      : !tideRed && r.force[i] < -1 ? 'E 拋售（白柱＋力道低，他說等E後才買）'
      : tideShrink ? 'D 買氣弱（紅縮＝修正訊號）' : tideRed ? '紅柱延續（買氣在）' : '白柱（空方主導，不接）';
    const sat = satCount(bars, r, i);
    const key = +(localStorage.getItem('txo.eyKey') || 39300);
    const chk = [r.force[i] > 1, r.tide[i] > 1, b.c > key];
    const w20 = bars.slice(-20), hi20 = Math.max(...w20.map(x => x.h)), lo20 = Math.min(...w20.map(x => x.l)), amp = hi20 - lo20;
    const upT = hi20 + amp * 0.382, dnT = lo20 - amp * 0.382;
    const bt = backtest(bars, r, wb, wr);
    const btCell = f => f ? `${f.n}次 勝率${f.win.toFixed(1)}% 均<b class="${f.avg >= 0 ? 'r' : 'g'}">${pc(f.avg)}</b>` : '樣本不足';
    const verdict = !wBullNow
      ? `週指標未多方持續（週盤向${wr.slope[wj] > 0 ? '上' : '下'}、週量能潮${wr.tide[wj] >= 0 ? '紅' : '白'} ${f2(wr.tide[wj])}）→ 依他的規則不安心抱多；日線盤向${panTxt}${bothDown ? '且與市場成本同向往下' : ''}，優先序先看盤向，力道只管反彈/回檔時機。`
      : `週多方持續 ${wStreak} 週 → 依他的規則才安心抱多；日線盤向${panTxt}，力道只管進出時機。`;
    el.innerHTML = `<section class="hero"><h1>⑧ End Young 指標（還原版）</h1>
<p>來源 Threads <b>@howjc.young.5</b> 公開判讀規則（982篇貼文＋900篇本人回覆解析）。<b class="r">誠實標註：他的原公式/參數未公開、券商軟體沒有，本頁是依公開判讀規則還原的「代理指標」，不是他的原指標。</b>公式全部寫死公開在下方；優先序 <b>盤向 &gt; 量能潮 &gt; 力道</b>，不逆長週期。資料：台指期日K ${bars[0].t}～${b.t} 共 ${bars.length} 根。</p></section>

<section class="sec"><h2>白話判讀卡（${b.t} 收 ${n(b.c)}）</h2>
<p><b>${verdict}</b></p>
<div class="kpis">
<div class="kpi"><span>① 盤向（最優先）</span><b class="${r.slope[i] > 0 ? 'r' : 'g'}">${panTxt} ${s(r.slope[i])} 點/日</b><small>市場成本 ${n(r.cost[i])}（${r.cost[i] < r.cost[i - 5] ? '往下' : '往上'}）${bothDown ? '・與盤向同向往下，他說九成往下（回測見下，打折）' : ''}；布林上軌成本壓力 ${n(r.upper[i])}、下軌支撐 ${n(r.lower[i])}</small></div>
<div class="kpi"><span>② 量能潮（≠成交量）</span><b class="${tideRed ? 'r' : ''}">${tideRed ? '紅柱' : '白柱'} ${f2(r.tide[i])}</b><small>${phase}${redWhite ? '・剛紅轉白＝他說空方無解不接' : ''}${peakRecent ? '・波峰後縮小' : ''}${divTop ? '・頂背離（價20日高、量能潮未跟上）' : ''}${divBot ? '・底背離（價20日低、量能潮未再破低）' : ''}</small></div>
<div class="kpi"><span>③ 力道乖離（只管時機）</span><b>${f2(r.force[i])}</b><small>${r.force[i] > 1 ? '力道高＝多方力竭，作空/離場時機' : r.force[i] < -1 ? '力道低＝空方力竭，作多時機' : '力道中性，不單獨動作'}（EMA20 ${n(r.e20[i])}、ATR14 ${n(r.atr[i])}）</small></div>
<div class="kpi"><span>主力 VS 散戶（代理）</span><b>${f2(r.main[i])}</b><small>${r.main[i] > 0 ? '量加權成本高於簡單均線：量集中在高價區' : '量加權成本低於簡單均線：量集中在低價區'}。誠實標代理：無逐筆大戶資料，用成本線 vs SMA20 乖離/ATR 近似</small></div>
<div class="kpi"><span>漲跌滿足（測量目標代理）</span><b>${n(dnT)} ～ ${n(upT)}</b><small>近20日高低 ${n(lo20)}～${n(hi20)}，幅 ${n(amp)}；上滿足=高+0.382幅、下滿足=低-0.382幅</small></div>
<div class="kpi"><span>週線版（長週期）</span><b class="${wBullNow ? 'r' : 'g'}">${wBullNow ? `週多方持續 ${wStreak} 週` : '週未多方持續'}</b><small>本週（至${wb[wj].t}）週盤向 ${s(wr.slope[wj])} 點/週、週量能潮 ${f2(wr.tide[wj])}、週力道 ${f2(wr.force[wj])}、週市場成本 ${n(wr.cost[wj])}。只有週多方持續才安心抱多</small></div>
</div>
<p><b>三滿足計數：${sat.total}/3</b>（量能波峰後縮 ${sat.peak ? '✓' : '✗'}・力道高 ${sat.fh ? '✓' : '✗'}・盤向高/貼近上軌 ${sat.ph ? '✓' : '✗'}）${sat.total >= 2 ? '→ 滿足兩項，他說行情暫告一段' : '→ 未達兩項，行情未滿足'}。</p>
<p><b>唯一轉強門檻檢核</b>（力道過1＋量能潮過1＋站上關鍵價，三者全過才轉強）：
力道 ${f2(r.force[i])} ${chk[0] ? '✓' : '✗'}・量能潮 ${f2(r.tide[i])} ${chk[1] ? '✓' : '✗'}・收盤 ${n(b.c)} vs 關鍵價
<input id="eyKey" type="number" value="${key}" style="width:110px;min-height:36px"> ${chk[2] ? '✓ 已站上' : '✗ 未站上'}
→ <b>${chk.every(Boolean) ? '三項全過＝轉強成立' : `只過 ${chk.filter(Boolean).length}/3，未轉強`}</b></p>
<p><b>與他 12/18 主張對照（逐日結算）：</b>「39,300 跌破飄下去、週指標未多方持續不抱多」。最新日K ${b.t} 收 ${n(b.c)}，${b.c < key ? `在關鍵價 ${n(key)} 下方` : `已站上關鍵價 ${n(key)}`}；
週指標${wBullNow ? '已多方持續，與他當時主張不同調，待他新發言對照' : '仍未多方持續，與他主張一致：不抱多'}。主張逐日存 eylog，08:35/08:42 結算對錯，新主張以他最新發言為準。</p>
<p><b>置頂五圖定義（2026-04-19，已讀完）：</b>圖一力道▲線疊價格、力道高遠離K=乖離力竭不追多、力道低遠離=力竭、右側預告走勢；圖二量能潮非成交量、多空資金進出，紅柱主力白柱散戶柱長=強弱；圖三波峰轉下走空/波谷轉上走多；圖四盤向成本配合判讀；圖五藍盤向/白市場成本/紅多空點/黃布林壓撐，藍上紅多方、藍破紅空方、藍白交錯盤整。</p>
<p><b>依五圖擬合（1,934根）：</b>D組合（力道高＋主力柱最長買）48次20日勝率<b class="num">87.5%</b>均<b class="r">+4.44%</b>最強；E散戶反向做空勝率28.8%、F買進低於基準、波峰走空反而續漲，代理版不成立（分流定義差距大，待每日標籤校準）。</p></section>

<section class="sec"><h2>盤向 VS 市場成本（黃色布林軌）</h2>${lineChart(bars, r)}
<p class="muted">上軌＝成本壓力、下軌＝支撐（他的判讀）；大漲大跌後 σ 變大、軌道自動變寬，不要把寬軌當精準價位。</p></section>

<section class="sec"><h2>量能潮（紅白柱）＋右側投影</h2>${tideChart(r.tide, projTide)}
<p>右側投影假設（誠實標模擬）：<b>未來20根價格完全不變（${n(b.c)}）、量＝近20日中位數、ATR凍結</b>，程式模擬指標自然衰減：
量能潮跌破1 ${cross(projTide, 1, -1)}、轉白（&lt;0）${cross(projTide, 0, -1)}；力道升破0 ${cross(projForce, 0, 1)}、升破1 ${cross(projForce, 1, 1)}、跌破-1 ${cross(projForce, -1, -1)}。
投影只回答「價格不動時指標何時自然轉折」，不是價格預測；實際價格一動，投影全部重算。</p></section>

<section class="sec"><h2>回測（${bars.length}根，無未來函數；前瞻5/20日 vs 基準）</h2>
<div style="overflow-x:auto"><table class="mini"><thead><tr><th>訊號（代理定義）</th><th>5日後</th><th>20日後</th></tr></thead>
<tbody>${bt.map(x => `<tr><td>${x.name}</td><td>${btCell(x.f5)}</td><td>${btCell(x.f20)}</td></tr>`).join('')}</tbody></table></div>
<p class="muted">讀法：狀態型樣本彼此重疊、勝率不可當獨立事件；多頭行情段基準本來就偏上（任意一天20日勝率約六成四），訊號要贏基準才算有用。
實測重點寫在 STRATEGIES.md 與⑦準確度：盤向往下後20日仍平均上漲（「九成往下」在代理版不成立）、力道高反而續漲（力竭說在日線代理不成立）、
量能潮過1與唯一門檻組合20日明顯贏基準（但×5校準看過全樣本、打折）、週多方持續5日較穩。原指標公式未知，代理回測不能證明/推翻他的原指標。</p></section>

<section class="sec"><h2>公式（寫死公開，代理定義）</h2>
<ul>
<li><b>市場成本</b>＝20日成交量加權典型價 Σ(((H+L+C)/3)×V)/ΣV；<b>盤向</b>＝成本 EMA12 的5日斜率（點/日）；<b>布林軌</b>＝成本 ±2σ，σ＝20日典型價標準差。</li>
<li><b>量能潮</b>＝5×(EMA12−EMA26)(量加權動能)，量加權動能＝日漲跌幅%×相對量（量/20日均量）；正紅負白。×5 是顯示校準讓「過1」約在歷史九成位，非他的參數。</li>
<li><b>力道乖離</b>＝(收盤−EMA20)/ATR14；&gt;1 力道高、&lt;-1 力道低。</li>
<li><b>主力VS散戶代理</b>＝(市場成本−SMA20)/ATR14（無逐筆大戶資料，誠實標代理）。</li>
<li><b>漲跌滿足</b>＝近20日高+0.382×(高−低)／近20日低−0.382×(高−低)；<b>三滿足</b>＝量能波峰後縮（紅柱低於近5日峰且縮小）＋力道&gt;1＋(收盤−成本)/(2σ)&gt;0.5，≥2項。</li>
<li><b>週線版</b>＝日K合成週K（週一分組）同公式；週多方持續＝週盤向&gt;0＋週量能潮&gt;0＋週收&gt;週成本。回測週訊號只用已完成週。</li>
<li><b>右側投影</b>＝未來20根價格不變模擬（假設寫在圖下）。每日狀態存 <b>eylog</b>（${Store.where()}），供每日08:35驗證判讀與12/18主張。</li>
</ul><p class="muted">不是買賣建議；燈號邏輯未因本頁更動，只加台股內容。</p></section>`;
    const inp = el.querySelector('#eyKey');
    if (inp) inp.onchange = () => { save('txo.eyKey', String(+inp.value || 39300)); render(el) };
    // 每日記錄 eylog：同日期覆寫，供08:35驗證
    try {
      const rec = { date: b.t, close: b.c, cost: Math.round(r.cost[i]), slope: Math.round(r.slope[i]),
        tide: +r.tide[i].toFixed(3), force: +r.force[i].toFixed(3), main: +r.main[i].toFixed(3),
        sat: sat.total, chk: chk.map(x => x ? 1 : 0), key, weekBull: wBullNow, weekTide: +wr.tide[wj].toFixed(3),
        claim39300: b.c < 39300 ? 'below' : 'above', claimKey: b.c < key ? 'below' : 'above' };
      const log = await Store.load('eylog');
      const old = log.findIndex(x => x.date === rec.date);
      if (old >= 0) log[old] = rec; else log.push(rec);
      await Store.save('eylog', log.slice(-400));
    } catch (e) {}
  }
  P.endyoung = { render };
  X['page-endyoung'] = ['End Young 指標（還原版）怎麼看', '<ul><li><b>先看盤向</b>（市場成本 EMA12 斜率），再看量能潮紅白柱，最後力道只管反彈/回檔時機。</li><li><b>紅縮＝修正、紅轉白＝不接</b>；力道高防力竭、力道低等反彈；三滿足≥2項行情暫告一段。</li><li><b>週未多方持續不抱多</b>；轉強要力道過1＋量能過1＋站上關鍵價三項全過。</li><li>原公式未公開，本頁是代理還原版；回測表在頁面下方，贏基準才算有用。</li></ul>'];
})();
