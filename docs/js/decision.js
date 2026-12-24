/* ① 每日決策：市場溫度（公式公開）＋指標熱力圖＋紀律規則＋計畫/持倉處置彙整
   靈感來自公開分享的「每日決策儀表板」做法，但溫度公式用本站自己的指標、權重寫明在頁面上，
   不是黑箱分數；不改法人選擇權燈號，也不是買賣建議。 */
(() => {
  const clamp = v => Math.max(0, Math.min(100, v));
  const ld = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v) } catch (e) { return d } };
  const sv = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch (e) {} };
  let cacheD = null, loading = null, cache5 = null, loading5 = null;
  // 紀律規則與今日計數：存在這台裝置（計數跨日自動歸零）
  let disc = Object.assign({ maxTrades: 2, maxLoss: 20000, flatTime: '13:20', count: 0, date: '' }, ld('txo.discipline.v1', {}));
  if (disc.date !== todayISO()) { disc.count = 0; disc.date = todayISO(); sv('txo.discipline.v1', disc) }
  // 銀彈分級：總資金與 A/B/C 啟動價/比例/已用金額，存在這台裝置
  let cap = Object.assign({ total: 1000000, aPx: 0, aPct: 30, bPx: 0, bPct: 30,
    cPx: 0, cPct: 40, usedA: 0, usedB: 0, usedC: 0, dyn: 1 }, ld('txo.capital.v1', {}));
  // 舊寫死預設（39300/37080/34828 且未用過）視為未設定，改依現價動態產生
  if (cap.aPx === 39300 && cap.bPx === 37080 && cap.cPx === 34828 && !cap.usedA && !cap.usedB && !cap.usedC)
    cap = { ...cap, aPx: 0, bPx: 0, cPx: 0, dyn: 1 };

  async function loadDaily() {
    if (cacheD) return cacheD;
    if (!loading) loading = fetch('data/kline_d.json?t=' + Math.floor(Date.now() / 600000), { cache: 'no-store' })
      .then(r => r.ok ? r.json() : null).catch(() => null);
    const D = await loading;
    let bars = D?.d ? D.d.map((d, i) => ({ t: d, o: D.o[i], h: D.h[i], l: D.l[i], c: D.c[i], v: D.v[i] })) : [];
    const last = bars.length ? bars[bars.length - 1].t : '';
    for (const b of S.market?.kline || []) if (b.d > last) bars.push({ t: b.d, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v });
    if (bars.length >= 200) cacheD = bars;
    return bars;
  }

  async function load5m() {
    if (cache5) return cache5;
    if (!loading5) loading5 = fetch('data/kline_5m.json?t=' + Math.floor(Date.now() / 600000), { cache: 'no-store' })
      .then(r => r.ok ? r.json() : null).catch(() => null);
    const M = await loading5;
    cache5 = M?.bars || [];
    return cache5;
  }
  // 與 ② K 線頁相同的指標算法（KD、一目雲帶、自動通道），確保兩頁數字一致
  function indicators(bars) {
    const C = bars.map(b => b.c), i = bars.length - 1;
    const ma50 = Calc.sma(C, 50)[i], ma200 = Calc.sma(C, 200)[i];
    let K = 50, D = 50;
    bars.forEach((b, j) => {
      if (j < 8) return;
      const w = bars.slice(j - 8, j + 1), hh = Math.max(...w.map(x => x.h)), ll = Math.min(...w.map(x => x.l));
      const rsv = hh === ll ? 50 : (b.c - ll) / (hh - ll) * 100;
      K = K * 2 / 3 + rsv / 3; D = D * 2 / 3 + K / 3;
    });
    const mid = (j, p) => { const w = bars.slice(j - p + 1, j + 1); return (Math.max(...w.map(x => x.h)) + Math.min(...w.map(x => x.l))) / 2 };
    const cloudA = (mid(i - 26, 9) + mid(i - 26, 26)) / 2, cloudB = mid(i - 26, 52);
    return { ma50, ma200, kd: { k: K, d: D }, cloudTop: Math.max(cloudA, cloudB), cloudBot: Math.min(cloudA, cloudB) };
  }
  function channelPos(bars, forceAuto) {
    // 優先用使用者在 K 線頁調整過的通道；沒有就用同一個自動算法
    const saved = ld('txo.channel.v1', {});
    const idx = t => { const j = bars.findIndex(b => b.t >= t); return j < 0 ? bars.length - 1 : j };
    let ch = !forceAuto && saved.a && saved.b && saved.offset != null ? saved : null;
    if (!ch) {
      const avg = a => a.reduce((s, b) => s + b.c, 0) / a.length;
      const dir = avg(bars.slice(-20)) >= avg(bars.slice(-90, -70)) ? 'up' : 'down';
      const N = dir === 'up' ? 45 : 90, w = bars.slice(-N), half = Math.floor(w.length / 2);
      const pick = (arr, off, minIdx) => arr.reduce((m, b, j) => {
        if (off + j < minIdx) return m;
        const v = dir === 'up' ? b.l : b.h, mv = dir === 'up' ? m.b.l : m.b.h;
        return (dir === 'up' ? v < mv : v > mv) ? { b, i: off + j } : m;
      }, { b: arr[Math.max(0, minIdx - off)] || arr[0], i: Math.max(off, minIdx) });
      const A = pick(w.slice(0, half), 0, 0), B = pick(w.slice(half), half, A.i + 20);
      const pa = dir === 'up' ? A.b.l : A.b.h, pb = dir === 'up' ? B.b.l : B.b.h;
      const slope = (pb - pa) / Math.max(1, B.i - A.i);
      const dists = w.map((b, j) => ((dir === 'up' ? b.h : b.l) - (pa + slope * (j - A.i))) * (dir === 'up' ? 1 : -1)).sort((x, y) => x - y);
      const width = Math.max(100, dists[Math.floor(dists.length * 0.75)] || 100);
      const base = bars.length - N;
      ch = { mode: dir, a: { t: bars[base + A.i].t, p: pa }, b: { t: bars[base + B.i].t, p: pb }, offset: dir === 'up' ? width : -width };
    }
    const ai = idx(ch.a.t), bi = idx(ch.b.t), i = bars.length - 1;
    const slope = (ch.b.p - ch.a.p) / Math.max(1, bi - ai);
    // 通道寬度上限試行（與 K 線頁同步，預設開啟、12% 現價，回測驗證中，沒用就移除）
    const capOn = saved.capOn !== false, capPct = Math.max(1, Math.min(50, +saved.capPct || 12));
    const rawW = Math.abs(ch.offset), effW = capOn ? Math.min(rawW, bars[i].c * capPct / 100) : rawW;
    const base = ch.a.p + slope * (i - ai), other = base + Math.sign(ch.offset || 1) * effW;
    const upper = Math.max(base, other), lower = Math.min(base, other);
    return { slope, upper, lower, pos: (bars[i].c - lower) / Math.max(1, upper - lower) * 100,
             capped: effW < rawW, rawW, effW, capPct };
  }
  const pctile = arr => arr?.length ? arr.filter(v => v <= arr[arr.length - 1]).length / arr.length * 100 : null;

  // 市場溫度 0–100：六個分項各算 0–100 分，再依公開權重加權。分數高＝偏多/偏熱，不等於該追。
  function temperature(bars, ctx) {
    const L = bars[bars.length - 1], ind = indicators(bars), ch = channelPos(bars, ctx?.forceAuto);
    const bias = S.market?.bias, pcrArr = (S.market?.pcr || []).map(x => x.oi);
    const pf = ctx?.pf ?? pctile(bias?.foreign), pd = ctx?.pd ?? pctile(bias?.dealer), pp = ctx?.pp ?? pctile(pcrArr);
    const diff = ind.ma50 - ind.ma200;
    const comps = [
      { name: '法人選擇權偏向', w: 30, score: pf == null ? 50 : (pf * 2 + (pd ?? 50)) / 3,
        why: pf == null ? '沒有法人資料，用中性 50 分' : `外資百分位 ${pf.toFixed(1)}、自營商 ${pd?.toFixed(1)}（近 ${bias.dates.length} 天，2:1 加權）；百分位越高代表押多越擁擠` },
      { name: '50/200 日線趨勢', w: 20, score: clamp(50 + diff / L.c * 100 * 20),
        why: `50 日線 ${n(ind.ma50)}、200 日線 ${n(ind.ma200)}，差 ${s(diff)} 點（差 1% 約 ±20 分）` },
      { name: '一目均衡雲帶', w: 15, score: L.c > ind.cloudTop ? 90 : L.c < ind.cloudBot ? 10 : 50,
        why: `雲帶 ${n(ind.cloudBot)}–${n(ind.cloudTop)}，價格在${L.c > ind.cloudTop ? '雲帶上方' : L.c < ind.cloudBot ? '雲帶下方' : '雲帶裡面'}（上 90／中 50／下 10）` },
      { name: 'KD 動能', w: 15, score: ind.kd.k,
        why: `K ${ind.kd.k.toFixed(1)}、D ${ind.kd.d.toFixed(1)}，直接用 K 值當分數` },
      { name: '通道位置', w: 10, score: clamp(ch.pos),
        why: `${ch.slope >= 0 ? '上升' : '下降'}通道上軌 ${n(ch.upper)}、下軌 ${n(ch.lower)}，現價在 ${ch.pos.toFixed(0)}% 位置${ch.capped ? `（寬度上限 ${ch.capPct}% 試行中：原始寬 ${n(ch.rawW)} 點收至 ${n(ch.effW)} 點，回測驗證中）` : ''}` },
      { name: 'P/C 未平倉比', w: 10, score: pp ?? 50,
        why: pp == null ? '沒有 PCR 資料，用中性 50 分' : `PCR ${n(pcrArr[pcrArr.length - 1], 1)}%，在近 ${pcrArr.length} 天的百分位 ${pp.toFixed(1)}（台灣慣例 PCR 高＝下方有人撐）` },
    ];
    const temp = comps.reduce((a, c) => a + c.w * c.score / 100, 0);
    return { L, ind, ch, comps, temp };
  }
  const band = t => t >= 75 ? ['偏熱', '多方擁擠，追價要特別小心'] : t >= 60 ? ['偏多', '多方占上風，但留意過熱分項']
    : t >= 45 ? ['中性拉扯', '多空訊號互相抵銷，適合等確認或縮小部位'] : t >= 30 ? ['偏空', '空方占上風，反彈先當減碼/避險機會看']
    : ['偏冷', '空方擁擠，跌深反彈的機率也跟著變高'];
  const heatCol = v => v >= 75 ? '#ff4d4f' : v >= 60 ? '#ff8a3d' : v >= 45 ? '#f5c518' : v >= 30 ? '#6c9cff' : '#35d07f';


  // 市場溫度分桶回測：用自有公式重算歷史（法人/PCR 百分位用擴張窗、通道用當日自動通道，無未來函數），
  // 歷史範圍受法人資料限制（約 260 天、單一行情段），極端區樣本數明示，不當預測保證。
  function tempBacktest(bars) {
    const bias = S.market?.bias, pcr = S.market?.pcr || [];
    if (!bias?.dates?.length || bars.length < 220) return null;
    const barIdx = new Map(bars.map((b, i) => [b.t, i]));
    const pcrByDate = new Map(pcr.map(x => [x.d, x.oi]));
    const pctUpTo = (arr, j) => arr.slice(0, j + 1).filter(v => v <= arr[j]).length / (j + 1) * 100;
    const rows = [];
    bias.dates.forEach((d, j) => {
      const i = barIdx.get(d);
      if (i == null || i < 200 || j < 20) return;      // 百分位至少 20 天樣本才開始
      const pcrDates = pcr.filter(x => x.d <= d).map(x => x.oi);
      const pp = pcrDates.length ? pcrDates.filter(v => v <= pcrDates[pcrDates.length - 1]).length / pcrDates.length * 100 : null;
      const t = temperature(bars.slice(0, i + 1),
        { pf: pctUpTo(bias.foreign, j), pd: pctUpTo(bias.dealer, j), pp, forceAuto: true }).temp;
      rows.push({ d, i, temp: t });
    });
    const buckets = [[0, 30, '0–30 偏冷'], [30, 45, '30–45 偏空'], [45, 60, '45–60 中性'],
                     [60, 75, '60–75 偏多'], [75, 101, '75–100 偏熱']].map(([lo, hi, name]) => {
      const inB = rows.filter(r => r.temp >= lo && r.temp < hi);
      const fwd = h => {
        const rs = inB.filter(r => r.i + h < bars.length)
          .map(r => bars[r.i + h].c / bars[r.i].c * 100 - 100);
        return rs.length ? { n: rs.length, avg: rs.reduce((a, x) => a + x, 0) / rs.length,
                             win: rs.filter(x => x > 0).length / rs.length * 100 } : null;
      };
      return { lo, hi, name, n: inB.length, f1: fwd(1), f5: fwd(5), f20: fwd(20) };
    });
    return { rows, buckets, from: rows[0]?.d, to: rows[rows.length - 1]?.d };
  }
  function tempBucketCard(bars, temp) {
    const bt = tempBacktest(bars);
    if (!bt) return '';
    const cell = f => f ? `${s(f.avg, 2)}%／勝率 ${f.win.toFixed(0)}%（n=${f.n}）` : '–';
    const cur = bt.buckets.find(b => temp >= b.lo && temp < b.hi);
    return `<section class="sec" id="temp-backtest"><h2>市場溫度分桶回測（自有公式重算）</h2>
<p>歷史範圍 <b class="num">${bt.from}～${bt.to}</b>，共 <b class="num">${bt.rows.length}</b> 天（受法人選擇權資料限制，約 260 天、單一行情段）；
百分位用擴張窗（只用當日以前資料）、通道用當日自動通道，無未來函數。目前溫度 <b class="num" style="font-size:18px">${temp.toFixed(1)}</b>，落在
<b style="color:${heatCol(temp)}">${cur?.name || ''}</b> 區間（下表標示列）。</p>
<div style="overflow-x:auto"><table class="mini"><thead><tr><th class="tl">溫度區間</th><th>天數</th><th>未來1日 平均/勝率</th><th>未來5日</th><th>未來20日</th></tr></thead>
<tbody>${bt.buckets.map(b => `<tr${b === cur ? ' style="background:#3a2f14;font-weight:700"' : ''}>
<td class="tl">${b === cur ? '▶ ' : ''}${b.name}</td><td>${b.n}${b.n < 20 ? '（樣本少）' : ''}</td>
<td>${cell(b.f1)}</td><td>${cell(b.f5)}</td><td>${cell(b.f20)}</td></tr>`).join('')}</tbody></table></div>
<p class="muted">⚠️ 極端區（偏冷/偏熱）樣本數見上表天數欄，樣本少時平均與勝率都不穩定；狀態型樣本彼此重疊、不是獨立事件。
溫度是狀態彙整、不是預測分數，分桶結果只供對照，不改燈號、不是買賣建議。</p></section>`;
  }
  function consolCard(bars, px) {
    const c = window.__txoPattern?.consolidationInfo?.(bars);
    if (!c) return '';
    const pos = px ? (px - c.lo) / Math.max(1, c.hi - c.lo) * 100 : c.pos;
    return `<section class="sec" id="consol-card"><h2>盤整結構（區間框）</h2>
<p>區間 <b class="c-sup">${n(c.lo)}</b>（${c.loT} 波段低）→ <b class="c-res">${n(c.hi)}</b>（${c.hiT} 首波反彈高），寬 <b class="num">${n(c.width)}</b> 點（${c.widthPct.toFixed(1)}%）；
現價 <b class="num">${n(px || c.close)}</b> 在區間 <b class="num" style="font-size:18px">${pos.toFixed(0)}%</b> 位置；
上緣觸碰 <b class="num">${c.touchHi}</b> 次、下緣觸碰 <b class="num">${c.touchLo}</b> 次，近10日振幅為區間 ${(c.rangeRatio * 100).toFixed(0)}%。</p>
<div class="meter" style="height:16px"><i style="width:${Math.max(0, Math.min(100, pos))}%;background:#f5c518"></i></div>
<p><b>判讀：${c.verdict}。</b>與劇本看板同一組上下緣，突破/跌破看量價確認。</p></section>`;
  }
  function capitalCard(px) {
    if (px && cap.dyn) { // 動態預設：A現價+1.4%/B-4.4%/C-10.1%（原39,300/37,080/34,828對38,757的比例）
      const r50 = v => Math.round(v / 50) * 50;
      cap.aPx = r50(px * 1.014); cap.bPx = r50(px * 0.956); cap.cPx = r50(px * 0.899); // 未手動儲存前每日依現價更新
    }
    const tranches = [
      ['A', cap.aPx, cap.aPct, cap.usedA, '第一級：關鍵價位附近試單'],
      ['B', cap.bPx, cap.bPct, cap.usedB, '第二級：缺口/支撐區加碼'],
      ['C', cap.cPx, cap.cPct, cap.usedC, '第三級：波段低點附近最後防線'],
    ];
    const planned = tranches.map(([k, , pct]) => cap.total * pct / 100);
    const used = tranches.reduce((a, t) => a + (+t[3] || 0), 0);
    const remain = cap.total - used;
    const pctSum = tranches.reduce((a, t) => a + (+t[2] || 0), 0);
    return `<section class="sec" id="capital-card"><h2>銀彈分級（資金分批計畫）</h2>
<p>總資金 <b class="num" style="font-size:18px">${n(cap.total)} 元</b>，已用 <b class="num">${n(used)} 元</b>（${cap.total ? (used / cap.total * 100).toFixed(0) : 0}%），
剩餘 <b class="num" style="font-size:18px">${n(remain)} 元</b>。現價 <b class="num">${n(px)}</b>。比例合計 ${pctSum}%${pctSum !== 100 ? '（不等於 100%，請調整）' : ''}。</p>
<div class="sigs">${tranches.map(([k, price, pct, usedAmt, note], i) => `<div class="sig" style="border-top:4px solid ${['#ff8a3d', '#f5c518', '#35d07f'][i]}">
<div><b style="font-size:17px">${k} 級</b><span class="bd">${px <= price ? '已到/跌破啟動價' : '未到啟動價（距 ' + n(px - price) + ' 點）'}</span></div>
<p>啟動價 <b class="num" style="font-size:18px">${n(price)}</b>・比例 <b class="num">${pct}%</b>・預計 <b class="num">${n(planned[i])} 元</b></p>
<p>已用 <b class="num">${n(usedAmt)} 元</b>・本級剩餘 <b class="num">${n(planned[i] - usedAmt)} 元</b></p>
<p class="muted">${note}</p></div>`).join('')}</div>
<form class="form" id="capForm"><div class="g3">
<label>總資金（元）<input id="capTotal" type="number" inputmode="numeric" min="0" step="10000" value="${cap.total}"></label>
<label>A 啟動價<input id="capAPx" type="number" inputmode="numeric" step="1" value="${cap.aPx}"></label>
<label>A 比例 %<input id="capAPct" type="number" inputmode="decimal" min="0" max="100" step="1" value="${cap.aPct}"></label>
</div><div class="g3">
<label>B 啟動價<input id="capBPx" type="number" inputmode="numeric" step="1" value="${cap.bPx}"></label>
<label>B 比例 %<input id="capBPct" type="number" inputmode="decimal" min="0" max="100" step="1" value="${cap.bPct}"></label>
<label>C 啟動價<input id="capCPx" type="number" inputmode="numeric" step="1" value="${cap.cPx}"></label>
</div><div class="g3">
<label>C 比例 %<input id="capCPct" type="number" inputmode="decimal" min="0" max="100" step="1" value="${cap.cPct}"></label>
<label>A 已用（元）<input id="capUsedA" type="number" inputmode="numeric" min="0" step="1000" value="${cap.usedA}"></label>
<label>B 已用（元）<input id="capUsedB" type="number" inputmode="numeric" min="0" step="1000" value="${cap.usedB}"></label>
</div><div class="g3">
<label>C 已用（元）<input id="capUsedC" type="number" inputmode="numeric" min="0" step="1000" value="${cap.usedC}"></label>
</div>
<div class="seg"><button type="submit" class="pri">儲存銀彈分級</button><span class="muted">預設依現價動態產生（A現價+1.4%／B-4.4%／C-10.1%），改過就固定用你的數字；存在這台裝置。</span></div></form>
<p class="muted">⚠️ <b>槓桿與質押風險：</b>分級加碼不是保證攤平成功；用融資/質押/期貨槓桿時，跌破 C 級防線可能被追繳或斷頭，損失會超過投入比例。
先確認總資金是輸得起的錢、每一級都有停損或失效條件，不要把生活費與借款押進來。這是資金規劃工具，不是買賣建議。</p></section>`;
  }


  // 外資期貨未平倉檢驗：水準/日變化/百分位 vs 未來報酬相關與分桶。
  // 資料只有約 266 天、單一行情段；水準相關受趨勢混雜，日變化相關才是較乾淨的檢驗，弱關聯誠實標示、不改燈號。
  function foreignFutStats(bars) {
    const inst = (S.market?.inst_fut || []).filter(x => x.foreign != null);
    if (inst.length < 60 || !bars.length) return null;
    const idx = new Map(bars.map((b, i) => [b.t, i]));
    const vals = inst.map(x => x.foreign);
    const pct = vals.map((v, j) => vals.slice(0, j + 1).filter(x => x <= v).length / (j + 1) * 100);
    const chg = vals.map((v, j) => j ? v - vals[j - 1] : null);
    const corr = (series, h) => {
      const xs = [], ys = [];
      inst.forEach((x, j) => {
        const i = idx.get(x.d);
        if (j < 20 || series[j] == null || i == null || i + h >= bars.length) return;
        xs.push(series[j]); ys.push(bars[i + h].c / bars[i].c * 100 - 100);
      });
      if (xs.length < 30) return null;
      const mx = xs.reduce((a, v) => a + v, 0) / xs.length, my = ys.reduce((a, v) => a + v, 0) / ys.length;
      const num = xs.reduce((a, v, i) => a + (v - mx) * (ys[i] - my), 0);
      const den = Math.sqrt(xs.reduce((a, v) => a + (v - mx) ** 2, 0) * ys.reduce((a, v) => a + (v - my) ** 2, 0));
      return { n: xs.length, r: den ? num / den : null };
    };
    const buckets = [[0, 20], [20, 40], [40, 60], [60, 80], [80, 101]].map(([lo, hi]) => {
      const fwd = h => {
        const rs = inst.map((x, j) => ({ x, j })).filter(({ x, j }) =>
          j >= 20 && pct[j] >= lo && pct[j] < hi && idx.get(x.d) != null && idx.get(x.d) + h < bars.length)
          .map(({ x }) => bars[idx.get(x.d) + h].c / bars[idx.get(x.d)].c * 100 - 100);
        return rs.length ? { n: rs.length, avg: rs.reduce((a, v) => a + v, 0) / rs.length,
                             win: rs.filter(v => v > 0).length / rs.length * 100 } : null;
      };
      return { lo, hi, n: inst.filter((x, j) => j >= 20 && pct[j] >= lo && pct[j] < hi).length,
               f1: fwd(1), f5: fwd(5), f20: fwd(20) };
    });
    return { inst, last: inst[inst.length - 1], prev: inst[inst.length - 2],
             pctLast: pct[pct.length - 1], from: inst[0].d, to: inst[inst.length - 1].d,
             corr: { level: [1, 5, 20].map(h => corr(vals, h)),
                     chg: [1, 5, 20].map(h => corr(chg, h)),
                     pct: [1, 5, 20].map(h => corr(pct, h)) },
             buckets };
  }
  function foreignFutCard(bars) {
    const f = foreignFutStats(bars);
    if (!f) return '';
    const cr = c => c?.r == null ? '–' : c.r.toFixed(2) + `（n=${c.n}）`;
    const cell = x => x ? `${s(x.avg, 2)}%／勝率 ${x.win.toFixed(0)}%（n=${x.n}）` : '–';
    const curB = f.buckets.find(b => f.pctLast >= b.lo && f.pctLast < b.hi);
    return `<section class="sec" id="foreign-fut"><h2>外資期貨未平倉檢驗（燈號旁對照・不改燈號）</h2>
<p>外資台指期淨部位（${f.last.d}）：<b class="${cls(f.last.foreign)}" style="font-size:20px">${s(f.last.foreign)} 口</b>
（${f.last.foreign < 0 ? '淨空單' : '淨多單'}），日變化 <b class="${cls(f.last.foreign - f.prev.foreign)}">${s(f.last.foreign - f.prev.foreign)} 口</b>，
歷史百分位 <b class="num" style="font-size:18px">${f.pctLast.toFixed(1)}</b>（擴張窗，越低代表空單越極端）。
資料範圍 <b class="num">${f.from}～${f.to}</b>，共 <b class="num">${f.inst.length}</b> 天，單一行情段。</p>
<div style="overflow-x:auto"><table class="mini"><thead><tr><th>檢驗（與未來報酬相關）</th><th>未來1日</th><th>未來5日</th><th>未來20日</th></tr></thead>
<tbody>
<tr><td>水準（淨部位口數）</td><td>${cr(f.corr.level[0])}</td><td>${cr(f.corr.level[1])}</td><td>${cr(f.corr.level[2])}</td></tr>
<tr><td>日變化（口）</td><td>${cr(f.corr.chg[0])}</td><td>${cr(f.corr.chg[1])}</td><td>${cr(f.corr.chg[2])}</td></tr>
<tr><td>百分位</td><td>${cr(f.corr.pct[0])}</td><td>${cr(f.corr.pct[1])}</td><td>${cr(f.corr.pct[2])}</td></tr>
</tbody></table></div>
<p class="muted">誠實判讀：<b>日變化相關接近 0（弱關聯）</b>，外資單日加減碼對後續走勢幾乎沒有線性預測力；
水準/百分位在 20 日相關看似較高，主要是部位與價格同趨勢的混雜（趨勢段裡兩者一起走），不是因果訊號。
所以這張卡只當燈號旁對照，<b>不改法人選擇權燈號邏輯</b>。</p>
<div style="overflow-x:auto"><table class="mini"><thead><tr><th>百分位分桶</th><th>天數</th><th>未來1日</th><th>未來5日</th><th>未來20日</th></tr></thead>
<tbody>${f.buckets.map(b => `<tr${b === curB ? ' style="background:#3a2f14;font-weight:700"' : ''}>
<td>${b === curB ? '▶ ' : ''}${b.lo}–${b.hi > 100 ? 100 : b.hi}${b.lo === 0 ? '（空單極端）' : b.lo === 80 ? '（多單極端）' : ''}</td>
<td>${b.n}${b.n < 20 ? '（樣本少）' : ''}</td><td>${cell(b.f1)}</td><td>${cell(b.f5)}</td><td>${cell(b.f20)}</td></tr>`).join('')}</tbody></table></div>
<p class="muted">分桶樣本彼此重疊、極端桶天數少，平均與勝率不穩定；過去表現不代表未來。</p></section>`;
  }
  // 月線乖離：12 月均線乖離%（月收盤，含當月未完月）、歷史百分位、距前高跌幅、歷史跌幅情境價
  function monthlyBiasCard(bars) {
    if (!bars || bars.length < 400) return '';
    const months = new Map();
    for (const b of bars) months.set(b.t.slice(0, 7), b);
    const mk = [...months.keys()].sort(), closes = mk.map(k => months.get(k).c);
    if (closes.length < 24) return '';
    const ma12 = closes.slice(-12).reduce((a, v) => a + v, 0) / 12;
    const ma6 = closes.slice(-6).reduce((a, v) => a + v, 0) / 6;
    const smaAt = (p, i) => closes.slice(i - p + 1, i + 1).reduce((a, v) => a + v, 0) / p;
    let crossTxt = '尚無交叉紀錄';
    for (let i = 12; i < closes.length; i++) {
      const prev = smaAt(6, i - 1) - smaAt(12, i - 1), cur = smaAt(6, i) - smaAt(12, i);
      if ((prev > 0) !== (cur > 0)) crossTxt = `${mk[i]} ${cur > 0 ? '黃金交叉' : '死亡交叉'}`;
    }
    const mBars = mk.map((k, i) => ({ t: k, o: closes[i], h: closes[i], l: closes[i], c: closes[i] }));
    const mMacd = window.__txoPattern?.macdSeries?.(mBars);
    const mm = mMacd?.[mMacd.length - 1], mmp = mMacd?.[mMacd.length - 2];
    const ma20d = bars.slice(-20).reduce((a, b) => a + b.c, 0) / 20;
    const last = bars[bars.length - 1], bias = (last.c / ma12 - 1) * 100;
    const hist = [];
    for (let i = 11; i < closes.length; i++)
      hist.push((closes[i] / (closes.slice(i - 11, i + 1).reduce((a, v) => a + v, 0) / 12) - 1) * 100);
    const pctileB = hist.filter(v => v <= bias).length / hist.length * 100;
    const hiBar = bars.reduce((a, b) => b.h > a.h ? b : a, bars[0]);
    const dd = (last.c / hiBar.h - 1) * 100;
    return `<section class="sec" id="monthly-bias"><h2>月線乖離（12 月均線）</h2>
<p>12 月均線 <b class="num" style="font-size:18px">${n(ma12)}</b>（月收盤平均，含當月未完月 ${mk[mk.length - 1]}），
現價 <b class="num">${n(last.c)}</b>，乖離 <b class="${cls(bias)}" style="font-size:20px">${s(bias, 1)}%</b>；
歷史百分位 <b class="num">${pctileB.toFixed(0)}</b>（${hist.length} 個月乖離樣本，資料 ${bars[0].t}～${last.t}，台指期近月拼接）。
乖離歷史區間 ${s(Math.min(...hist), 1)}%～${s(Math.max(...hist), 1)}%。</p>
<p>距前高 <b class="c-res">${n(hiBar.h)}</b>（${hiBar.t}）跌幅 <b class="g" style="font-size:18px">${dd.toFixed(1)}%</b>。</p>
<p>月 K 均線：6 月線 <b class="num">${n(ma6)}</b>、12 月線 <b class="num">${n(ma12)}</b>，差距 <b class="${cls(ma6 - ma12)}">${s(ma6 - ma12)} 點</b>，
目前 <b>${ma6 >= ma12 ? '6 月線在 12 月線上方（尚未死叉）' : '6 月線已在 12 月線下方（死叉後）'}</b>，最近交叉：${crossTxt}。
${mm ? `月線 MACD：DIF <b class="num">${n(mm.dif)}</b>／DEA <b class="num">${n(mm.dea)}</b>／柱 <b class="${mm.hist >= 0 ? 'r' : 'g'}">${s(mm.hist)}</b>，
DIF 在 DEA <b>${mm.dif >= mm.dea ? '上方' : '下方'}</b>、零軸<b>${mm.dif >= 0 ? '上方' : '下方'}</b>${mmp && mm.hist < mmp.hist ? '，柱狀圖縮小中（動能轉弱）' : ''}。` : ''}</p>
<p class="muted">名詞區分：俗稱「月線」的 <b>20 日線</b>目前 <b class="num">${n(ma20d)}</b>，是日 K 的 20 日均線；
本卡的 6/12 月線與月線 MACD 是<b>月 K</b>（一根 K＝一個月），兩者不要混淆。
當月（${mk[mk.length - 1]}）尚未收盤，本卡月收盤用最新日收盤 <b class="num">${n(last.c)}</b>（${last.t}）<b>盤中估算</b>，月底收盤後數字會變。</p>
<div class="sigs">
<div class="sig" style="border-top:4px solid #f5c518"><div><b>2022 類比情境（前高 -43%）</b></div>
<p><b class="num" style="font-size:20px">${n(hiBar.h * 0.57)}</b>（距現價 ${s(hiBar.h * 0.57 / last.c * 100 - 100, 1)}%）</p></div>
<div class="sig" style="border-top:4px solid #35d07f"><div><b>2008 類比情境（前高 -60%）</b></div>
<p><b class="num" style="font-size:20px">${n(hiBar.h * 0.4)}</b>（距現價 ${s(hiBar.h * 0.4 / last.c * 100 - 100, 1)}%）</p></div>
</div>
<p class="muted">⚠️ 情境價只是把 2008（約 -60%）、2022（約 -43%）的歷史跌幅套到本次前高，<b>是類比、不是預測</b>；
本站日 K 只從 ${bars[0].t} 起，沒有 2008 年資料可驗證當時乖離，百分位也只涵蓋這段期間。
乖離負值代表價格在長線均線下方，歷史上可以長時間維持，不要單靠乖離摸底。</p></section>`;
  }

  function disciplineCard() {
    const now = new Date(), hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const warns = [];
    if (disc.count >= disc.maxTrades) warns.push(`今天已交易 ${disc.count} 筆，達到上限 ${disc.maxTrades} 筆——照規則停手。`);
    if (disc.flatTime && hm >= disc.flatTime) warns.push(`現在 ${hm}，已過檢視/平倉時間 ${disc.flatTime}——檢查持倉要不要處理。`);
    return `<section class="sec"><h2>今日紀律</h2>
${warns.length ? `<div class="banner">${warns.join('<br>')}</div>` : `<p>規則：最多交易 <b>${disc.maxTrades}</b> 筆、單筆最多賠 <b>${n(disc.maxLoss)} 元</b>、<b>${esc(disc.flatTime)}</b> 前檢視/平倉。今天已交易 <b>${disc.count}</b> 筆。</p>`}
<div class="seg"><button id="discPlus">＋ 記一筆交易</button><button id="discMinus">－ 取消一筆</button>
<span class="muted">下單前先看單筆風險有沒有超過上限（交易計畫頁會算）。</span></div>
<form class="form" id="discForm"><div class="g3">
<label>單日交易次數上限<input id="discMax" type="number" inputmode="numeric" min="0" value="${disc.maxTrades}"></label>
<label>單筆虧損上限（元）<input id="discLoss" type="number" inputmode="numeric" min="0" step="1000" value="${disc.maxLoss}"></label>
<label>檢視/平倉時間<input id="discFlat" type="time" value="${esc(disc.flatTime)}"></label>
</div><div class="seg"><button type="submit" class="pri">儲存紀律規則</button><span class="muted">存在這台裝置；計數每天自動歸零。</span></div></form></section>`;
  }

  // 計畫與模擬持倉的處置彙整（資料來自既有的交易計畫/模擬單，不重複建一套）
  async function disposition(el) {
    const box = el.querySelector('#disp'); if (!box) return;
    const u = S.chain.underlying.price;
    const [plans, paper] = await Promise.all([Store.load('plans'), Store.load('paper')]);
    let realAcct = '';
    if (S.src === 'live' && !S.chain.demo) {
      const a = await loadAccount();
      realAcct = `<h2>真實持倉（群益只讀）</h2>${realAccountHTML(a)}<h2 style="margin-top:16px">計畫與模擬持倉</h2>`;
    }
    const planRow = p => {
      const L = p.dir > 0;
      const st = (L ? u <= p.stop : u >= p.stop) ? ['已觸停損，照計畫處理', 'dn']
        : (L ? u >= p.target : u <= p.target) ? ['已達停利，考慮獲利了結', 'up']
        : Math.abs(u - p.entry) <= 20 ? ['到進場價附近，確認條件再動手', 'hl']
        : [(L ? u > p.entry : u < p.entry) ? '價格已過進場價，不要追著改計畫' : '等待進場', ''];
      return `<div class="item"><div class="ih"><b>${L ? '做多' : '做空'}計畫 × ${p.qty}</b><span class="bd ${st[1]}">${st[0]}</span></div>
<p>進場 ${n(p.entry)}・停損 ${n(p.stop)}・停利 ${n(p.target)}　現價 ${n(u)}（離停損 ${n(Math.abs(u - p.stop))} 點、離停利 ${n(Math.abs(p.target - u))} 點）${p.note ? '・' + esc(p.note) : ''}</p></div>`;
    };
    const open = paper.filter(t => t.exit == null);
    const curPx = t => t.kind === 'fut' ? u : (() => { const r = S.chain.rows.find(x => x.k === t.k); return r ? Calc.mid(t.cp === 'C' ? r.c : r.p) : null })();
    const paperRow = t => {
      const px = curPx(t), v = px == null ? null : (px - t.entry) * t.dir * t.qty * t.mult;
      const pct = px == null || !t.entry ? null : (px - t.entry) * t.dir / t.entry * 100;
      const hint = v == null ? '無報價' : pct >= 30 ? '獲利已達 30% 以上，考慮分批了結或上移停損'
        : pct <= -30 ? '虧損已達 30%，檢查當初理由還在不在' : '在計畫範圍內，照原計畫';
      return `<div class="item"><div class="ih"><b>${t.dir > 0 ? '買進' : '賣出'} ${esc(t.name)} × ${t.qty}</b><b class="${cls(v)}">${v == null ? '無報價' : s(v) + ' 元'}</b></div>
<p>${n(t.entry, 1)} → ${n(px, 1)}${pct == null ? '' : `（${s(pct, 1)}%）`}・${hint}</p></div>`;
    };
    box.innerHTML = `<h2>計畫與持倉處置</h2>${realAcct}
${plans.length ? plans.map(planRow).join('') : '<p class="muted">還沒有交易計畫。<a href="#plan">去寫第一個計畫 →</a>（進場、停損、停利先寫好，盤中照表操課）</p>'}
${open.length ? `<h2 style="margin-top:16px">模擬持倉（${open.length}）</h2>` + open.map(paperRow).join('') : '<p class="muted">沒有持有中的模擬單。<a href="#paper">模擬單驗證 →</a></p>'}`;
  }


  // 盤中 OP 籌碼流（估算）：後端用群益快照的成交量增量×內外盤分類自建近似，
  // 概念來自市面內外盤淨流指標，但公式自家、非付費指標、不宣稱相同。未連群益不編造。
  let opAt = 0;
  const wanS = v => (v > 0 ? '+' : v < 0 ? '−' : '') + wan(Math.abs(v)) + ' 元';
  function gates(bars, px) {
    const w = bars.slice(-20), H = Math.max(...w.map(b => b.h)), L = Math.min(...w.map(b => b.l));
    const strong = L + 0.618 * (H - L), weak = L + 0.382 * (H - L);
    const pos = px >= strong ? `現價在強關上方（+${n(px - strong)} 點），多方占上風區`
      : px >= weak ? `現價在弱關與強關之間（距強關 ${n(strong - px)} 點、距弱關 ${n(px - weak)} 點），中性區`
      : `現價在弱關下方（−${n(weak - px)} 點），空方占上風區`;
    return { H, L, strong, weak, pos };
  }
  function atmIV() {
    const c = S.chain, F = c?.underlying?.price; if (!c || F == null) return null;
    const T = Calc.yearsTo(c.expiry_date);
    const row = c.rows.reduce((m, r) => Math.abs(r.k - F) < Math.abs(m.k - F) ? r : m, c.rows[0]);
    const ivs = [['C', row.c], ['P', row.p]].map(([cp, o]) => Calc.iv(F, row.k, T, Calc.mid(o), cp)).filter(Boolean);
    return ivs.length ? { k: row.k, iv: ivs.reduce((a, b) => a + b, 0) / ivs.length * 100 } : null;
  }

  // BC/SC/BP/SP 四象限＋賣方牆：BC買Call(賭漲) SC賣Call(壓上方) BP買Put(賭跌/避險) SP賣Put(撐下方)
  let bcspPrev = ld('txo.bcspPrev.v1', null);
  function bcspQuadrant(d) {
    if (d?.quadrant?.key && d.quadrant.key !== 'none') return d.quadrant;
    const t = d?.totals; if (!t) return null;
    const cn = t.BC.premium - t.SC.premium, pn = t.BP.premium - t.SP.premium;
    const gross = ['BC','SC','BP','SP'].reduce((a,k)=>a+t[k].premium,0);
    if (!gross) return null;
    const key = cn>0&&pn<0?'bull':cn<0&&pn>0?'bear':cn>0&&pn>0?'buyer':'seller';
    return { key, strength: Math.min(100, Math.round(Math.min(Math.abs(cn),Math.abs(pn))/gross*200)),
             call_net: cn, put_net: pn };
  }
  function bcspWalls(d) {
    if (d?.walls) return d.walls;
    const agg = { SC:{}, SP:{} };
    for (const [code,v] of Object.entries(d?.by_code||{})) {
      const m = code.match(/(\d{4,6})/); if (!m) continue;
      const k = +m[1], isPut = /[MNOPQRSTUVWX]\d$/.test(code);
      const a = agg[isPut?'SP':'SC'][k] ||= { strike:k, contracts:0, premium:0 };
      a.contracts += v.sell||0; a.premium += v.sell_premium||0;
    }
    for (const k in agg) agg[k] = Object.values(agg[k]).filter(r=>r.contracts>0)
      .sort((a,b)=>(b.premium-a.premium)||(b.contracts-a.contracts)).slice(0,3);
    return agg;
  }
  const BCSP = {
    bull: ['BC＋SP 同向偏多','#ff4d4f','有人積極買Call賭漲、賣Put撐下方，兩邊同向看多；拉回守支撐牆偏多，追高看SC壓力牆'],
    bear: ['SC＋BP 同向偏空','#35d07f','有人積極賣Call壓上方、買Put賭跌避險，兩邊同向看空；反彈撞SC牆易被壓回'],
    buyer: ['BC＋BP 買方主導・波動放大','#ffb020','買Call又買Put，賭的是大波動不是方向（事件/結算前常見）；方向未定、部位放小、等一邊認輸'],
    seller: ['SC＋SP 賣方主導・區間盤整','#6c9cff','賣Call壓上方、賣Put撐下方，賣方賭區間內收租；靠近牆邊緣反向機會大，突破牆才轉趨勢'] };
  async function bcspLog(rec) {
    try { const log = await Store.load('bcsplog');
      if (log.some(r=>r.key===rec.key)) return;
      log.push(rec); Store.save('bcsplog', log.slice(-500)); } catch(e) {}
  }
  function bcspCard(d, px) {
    const on = ld('txo.bcspAlerts.v1', true);
    const toggle = `<label style="display:inline-flex;gap:6px;align-items:center;margin-top:8px">
<input type="checkbox" id="bcspAlertOn" ${on?'checked':''}> 翻象限／撞牆提醒（橫幅+聲音，同條件30分鐘不重複）</label>`;
    const legend = `<p class="muted"><b style="color:#ff8a8a">BC 買Call＝賭漲</b>・<b style="color:#ff4d4f">SC 賣Call＝壓上方</b>・<b style="color:#7fe8a8">BP 買Put＝賭跌/避險</b>・<b style="color:#35d07f">SP 賣Put＝撐下方</b>。賣方量最大的履約價就是牆：SC牆在上方擋漲、SP牆在下方撐跌，價格接近牆容易被擋、突破牆代表賣方認輸回補。</p>`;
    if (!d?.available) return `<div class="sig" style="margin-top:12px;border-top:4px solid #ffb020">
<div><b style="color:#ffb020;font-size:17px">BC/SC/BP/SP 四象限＋賣方牆</b><span class="bd">待驗證</span></div>
<p><b>接上群益 API 後啟用</b>（需重開後端到 build 2026-12-20-bcsp-walls-quadrant）。目前沒有盤中內外盤分類，不編造。</p>${legend}${toggle}</div>`;
    const q = bcspQuadrant(d), walls = bcspWalls(d);
    if (!q) return '';
    const [label, col, desc] = BCSP[q.key];
    const day = d.day || todayISO();
    const hm = (d.last_at||'').slice(11,16) || new Date().toTimeString().slice(0,5);
    // 翻象限提醒＋記錄（量太少不判，避免開盤噪音）
    if (bcspPrev?.day === day && bcspPrev.key !== q.key && (d.classified_contracts||0) >= 200) {
      const text = `🧭 OP四象限翻轉：${BCSP[bcspPrev.key][0]} → ${label}（強度 ${q.strength}）`;
      bcspLog({ key:`bcsp-${day}-${hm}-${q.key}`, date:day, time:hm, type:'flip',
                from:bcspPrev.key, to:q.key, strength:q.strength, px,
                sc_walls:walls.SC, sp_walls:walls.SP, text });
      if (on && !d.demo) Alerts.fire(`bcsp-flip-${day}-${q.key}-${hm.slice(0,2)}`, text, q.key==='bull');
    }
    if ((d.classified_contracts||0) >= 200) { bcspPrev = { day, key:q.key }; sv('txo.bcspPrev.v1', bcspPrev); }
    const wallHtml = (rows, kind, color) => rows?.length ? rows.map((w,i)=>{
      const dist = px ? w.strike - px : null;
      const near = dist != null && Math.abs(dist) <= px*0.003;
      const broken = dist != null && ((kind==='SC' && dist < 0) || (kind==='SP' && dist > 0));
      if (near && on && !d.demo && (d.classified_contracts||0) >= 200)
        Alerts.fire(`bcsp-wall-${day}-${kind}${w.strike}-${hm.slice(0,2)}`,
          `🧱 現價 ${n(px)} 接近 ${n(w.strike)}${kind} ${kind==='SC'?'壓力':'支撐'}牆（賣方 ${n(w.contracts)} 口），小心被擋`, kind==='SP');
      return `<div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;padding:4px 8px;border-radius:8px;${near?'background:rgba(255,176,32,.18);outline:1px solid #ffb020':''}">
<span>${i===0?'👑':''} <b style="color:${color};font-size:19px">${n(w.strike)}${kind}</b> 賣方累積 <b class="num">${n(w.contracts)} 口</b>／${wan(w.premium)}元</span>
<span>${dist==null?'':broken?'<b style="color:#ffb020">⚠️ 已穿牆，賣方可能回補</b>':near?`<b style="color:#ffb020">⚠️ 接近牆（距 ${n(Math.abs(dist))} 點）</b>`:`距現價 ${n(Math.abs(dist))} 點（${(Math.abs(dist)/px*100).toFixed(2)}%）`}</span></div>`;
    }).join('') : '<p class="muted">尚無賣方累積量。</p>';
    const hist = (d.bcsp_history||[]).slice().reverse();
    const histHtml = hist.length ? `<p class="muted">每日紀錄（隔日驗證牆有沒有擋住）：${hist.map(r=>
      `${esc(r.date)} ${esc(r.quadrant_label||r.quadrant)}・強度${r.quadrant_strength}・SC牆 ${(r.sc_walls||[]).map(w=>n(w.strike)).join('/')||'–'}・SP牆 ${(r.sp_walls||[]).map(w=>n(w.strike)).join('/')||'–'}`).join('；')}</p>` : '';
    const quadCell = k => `<div style="flex:1;min-width:140px;padding:8px;border-radius:10px;${k===q.key?`outline:2px solid ${BCSP[k][1]};background:rgba(255,255,255,.06)`:'opacity:.55'}">
<b style="color:${BCSP[k][1]}">${BCSP[k][0]}</b>${k===q.key?' <span class="bd">目前</span>':''}</div>`;
    return `<div class="sig" style="margin-top:12px;border-top:4px solid ${col}">
<div><b style="color:${col};font-size:17px">BC/SC/BP/SP 四象限＋賣方牆${d.demo?'・示範模式':''}</b><span class="bd">待驗證</span></div>
<p><b style="color:${col};font-size:24px">${label}</b>　強度 <b class="num" style="font-size:20px">${q.strength}</b>/100</p>
<p>${desc}。</p>
<div style="display:flex;gap:8px;flex-wrap:wrap">${['bull','bear','buyer','seller'].map(quadCell).join('')}</div>
${legend}
<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:12px;margin-top:8px">
<div><b style="color:#ff4d4f">🧱 SC 壓力牆（賣Call最多前3）</b>${wallHtml(walls.SC,'SC','#ff4d4f')}</div>
<div><b style="color:#35d07f">🧱 SP 支撐牆（賣Put最多前3）</b>${wallHtml(walls.SP,'SP','#35d07f')}</div></div>
${histHtml}${toggle}
<p class="muted">牆＝當日逐履約價賣方（內盤）累積權利金前3名（舊 tick-rule 口徑，嚴格口徑並行對照中）、非未平倉；賣方也可能是避險/價差單，牆不是保證擋得住。每日象限與牆位置自動記錄，08:35排程隔日驗證價格是否被牆擋住/穿牆後走勢，累積20個交易日再評分級。不改燈號。</p></div>`;
  }
  window.__txoBcsp = { quadrant: bcspQuadrant, walls: bcspWalls, card: bcspCard };

  // 紫線 OP 籌碼突破（自家版）：靈感來自 Threads @annie_gemsilica 分享的「紫線」概念
  // （OP 買賣累積、上下動態門檻、突破做多/跌破做空、門檻間不動作、背離先反向），
  // 原作者公式保密，本站用自家後端 C-P 累積淨流（權利金）正規化，定義全寫明、不是同一條線。
  // 紫值 = C-P 累積淨流 ÷ scale（預設 1 萬元 = 1 紫點，所以 1000 紫點 = 1,000 萬元淨流、2000 = 2,000 萬）。
  // 門檻：開盤後前 win 分鐘（預設30，後端晚啟動就用有資料的前 win 分鐘並標示）紫線高/低 ± buffer（預設100紫點），
  // 觀察窗結束後門檻固定當日不再移動（避免追著價格跑）；窗未滿只顯示形成中、不發訊號。
  let purpleCfg = Object.assign({ win: 30, buffer: 100, scale: 10000 }, ld('txo.purpleCfg.v1', {}));
  let purplePrev = null, purplePxSamples = [];
  function purpleCompute(series, cfg) {
    const pts = (series || []).map(x => ({ t: x.t, v: x.cum / cfg.scale }));
    if (!pts.length) return null;
    const winPts = pts.slice(0, cfg.win);
    const hi = Math.max(...winPts.map(x => x.v)), lo = Math.min(...winPts.map(x => x.v));
    const upper = hi + cfg.buffer, lower = lo - cfg.buffer;
    const cur = pts[pts.length - 1].v, ready = pts.length >= cfg.win;
    const state = !ready ? 'forming' : cur > upper ? 'breakUp' : cur < lower ? 'breakDown' : 'fuzzy';
    return { pts, cur, upper, lower, hi, lo, ready, state,
             winFrom: pts[0].t, winTo: winPts[winPts.length - 1].t };
  }
  window.__txoPurple = { compute: purpleCompute };
  async function purpleLog(rec) {
    try {
      const log = await Store.load('purplelog');
      if (log.some(r => r.key === rec.key)) return;
      log.push(rec); Store.save('purplelog', log.slice(-500));
    } catch (e) {}
  }
  function purpleCard(d, px) {
    const cfg = purpleCfg, P = purpleCompute(d?.series, cfg);
    const form = `<form id="purpleForm" style="display:flex;gap:10px;flex-wrap:wrap;align-items:end;margin-top:8px">
<label>觀察窗（分鐘）<input id="purpleWin" type="number" min="5" max="120" value="${cfg.win}" style="width:80px"></label>
<label>門檻緩衝（紫點）<input id="purpleBuf" type="number" min="0" max="1000" value="${cfg.buffer}" style="width:90px"></label>
<label>1紫點＝淨流（元）<input id="purpleScale" type="number" min="1000" step="1000" value="${cfg.scale}" style="width:110px"></label>
<button class="pill" type="submit">套用並儲存</button></form>`;
    if (!d?.available || !P) return `<div class="sig" style="margin-top:12px;border-top:4px solid #b26bff">
<div><b style="color:#c99aff;font-size:17px">紫線 OP 籌碼突破（自家版）</b></div>
<p><b>接上即時報價後啟用。</b>目前沒有盤中 OP 淨流，紫線算不出來，不編造。</p>
<p class="muted">啟用後：紫線＝本站 C−P 累積淨流正規化（預設 1 萬元＝1 紫點），上下淺綠門檻＝開盤前 ${cfg.win} 分鐘紫線高低 ± ${cfg.buffer} 紫點；突破上門檻偏多觀察、跌破下門檻偏空觀察、門檻之間模糊地帶不動作，期貨與紫線背離跳警示。原作者公式保密，這是自家定義、不是同一條線，準度待驗證。</p>${form}</div>`;
    // 背離：期貨價（頁面開啟後取樣）vs 紫線，近15分鐘方向相反且幅度夠大
    const nowMs = Date.now();
    purplePxSamples = purplePxSamples.filter(x => nowMs - x.at < 20 * 60000);
    if (px) purplePxSamples.push({ at: nowMs, px });
    const oldPx = purplePxSamples.find(x => nowMs - x.at >= 10 * 60000);
    const oldP = P.pts.length > 15 ? P.pts[P.pts.length - 16].v : null;
    let div = null;
    if (oldPx && oldP != null && px) {
      const dPx = (px / oldPx.px - 1) * 100, dP = P.cur - oldP;
      if (dPx > 0.1 && dP < -cfg.buffer / 2) div = { kind: '多頭背離', up: false, dPx, dP,
        txt: `期貨近15分鐘漲 ${dPx.toFixed(2)}%，紫線卻跌 ${n(Math.abs(dP))} 紫點：買盤沒跟上，先反向警戒、別追多` };
      else if (dPx < -0.1 && dP > cfg.buffer / 2) div = { kind: '空頭背離', up: true, dPx, dP,
        txt: `期貨近15分鐘跌 ${Math.abs(dPx).toFixed(2)}%，紫線卻漲 ${n(dP)} 紫點：賣壓沒跟上，先反向警戒、別追空` };
    }
    const stTxt = { forming: [`門檻形成中（已累積 ${P.pts.length}/${cfg.win} 分鐘）`, '#f5c518', '觀察窗未滿，先不判突破、不動作'],
      breakUp: ['突破上門檻・偏多觀察', '#ff4d4f', `紫線站上上門檻，趨勢盤才考慮順勢做多；目標看紫值 1000（還差 ${n(Math.max(0, 1000 - P.cur))} 紫點）、2000（還差 ${n(Math.max(0, 2000 - P.cur))} 紫點），跌回門檻內就失效`],
      breakDown: ['跌破下門檻・偏空觀察', '#35d07f', `紫線跌破下門檻，趨勢盤才考慮順勢做空；目標看紫值 −1000（還差 ${n(Math.max(0, P.cur + 1000))} 紫點）、−2000（還差 ${n(Math.max(0, P.cur + 2000))} 紫點），站回門檻內就失效`],
      fuzzy: ['模糊地帶・不動作', '#f5c518', `紫線在上下門檻之間，距上門檻 ${n(P.upper - P.cur)} 紫點、距下門檻 ${n(P.cur - P.lower)} 紫點；等突破再說，門檻內不猜方向`] }[P.state];
    // 訊號紀錄＋即時提醒（突破/跌破/到±1000/±2000/背離；同條件30分鐘不重複，Alerts.fire 把關）
    const day = d.day || todayISO(), hm = P.pts[P.pts.length - 1].t;
    const events = [];
    if (P.ready && purplePrev && purplePrev.day === day) {
      if (purplePrev.state !== 'breakUp' && P.state === 'breakUp') events.push(['breakUp', `🟣 紫線突破上門檻 ${n(P.upper)}，紫值 ${n(P.cur)}，偏多觀察`, true]);
      if (purplePrev.state !== 'breakDown' && P.state === 'breakDown') events.push(['breakDown', `🟣 紫線跌破下門檻 ${n(P.lower)}，紫值 ${n(P.cur)}，偏空觀察`, false]);
      for (const tg of [1000, 2000, -1000, -2000])
        if ((purplePrev.cur - tg) * (P.cur - tg) < 0 || (purplePrev.cur < tg && P.cur >= tg) || (purplePrev.cur > tg && P.cur <= tg))
          events.push(['target' + tg, `🟣 紫線到 ${n(tg)} 紫點（現 ${n(P.cur)}），趨勢目標刻度`, tg > 0]);
    }
    if (div) events.push(['div' + div.kind, `🟣 紫線${div.kind}：${div.txt}`, div.up]);
    for (const [type, text, up] of events) {
      const key = `purple-${day}-${type}-${hm.slice(0, 2)}`;
      purpleLog({ key, date: day, time: hm, type, text, px, purple: Math.round(P.cur),
                  upper: Math.round(P.upper), lower: Math.round(P.lower), state: P.state });
      if (!d.demo) Alerts.fire(key, text, up);
    }
    purplePrev = { day, state: P.state, cur: P.cur };
    const W = 640, Hh = 150, vs = P.pts.map(x => x.v);
    const lo2 = Math.min(P.lower, ...vs), hi2 = Math.max(P.upper, ...vs), pad = Math.max(50, (hi2 - lo2) * 0.08);
    const X = i => 8 + i / Math.max(1, P.pts.length - 1) * (W - 16);
    const Y = v => 8 + (hi2 + pad - v) / Math.max(1, hi2 - lo2 + pad * 2) * (Hh - 16);
    const hline = (v, col, label) => v < lo2 - pad || v > hi2 + pad ? '' :
      `<line x1="8" x2="${W - 8}" y1="${Y(v)}" y2="${Y(v)}" stroke="${col}" stroke-dasharray="6 4" stroke-width="1.5"/><text x="${W - 10}" y="${Y(v) - 3}" fill="${col}" font-size="12" text-anchor="end">${label} ${n(v)}</text>`;
    const chart = P.pts.length > 1 ? `<svg viewBox="0 0 ${W} ${Hh}" style="width:100%;height:auto" role="img" aria-label="紫線OP籌碼走勢">
${hline(2000, '#777', '目標')}${hline(1000, '#999', '目標')}${hline(0, '#888', '零軸')}${hline(-1000, '#999', '目標')}${hline(-2000, '#777', '目標')}
${hline(P.upper, '#7fe8a8', '上門檻')}${hline(P.lower, '#7fe8a8', '下門檻')}
<polyline fill="none" stroke="#b26bff" stroke-width="3" points="${P.pts.map((x, i) => X(i).toFixed(1) + ',' + Y(x.v).toFixed(1)).join(' ')}"/></svg>
<p class="muted">紫線 ${P.pts[0].t}–${hm}，淺綠虛線＝上下門檻，灰虛線＝±1000/±2000 目標刻度（圖面範圍內才顯示）。</p>` : '';
    return `<div class="sig" style="margin-top:12px;border-top:4px solid #b26bff">
<div><b style="color:#c99aff;font-size:17px">紫線 OP 籌碼突破（自家版）${d.demo ? '・示範模式' : ''}</b><span class="bd">待驗證</span></div>
<p>紫值 <b style="color:#c99aff;font-size:28px">${n(P.cur)}</b> 紫點（C−P 累積淨流 ${wanS(d.cp_net)} ÷ ${n(cfg.scale)} 元）・上門檻 <b style="color:#7fe8a8;font-size:18px">${n(P.upper)}</b>・下門檻 <b style="color:#7fe8a8;font-size:18px">${n(P.lower)}</b></p>
<p><b style="color:${stTxt[1]};font-size:20px">${stTxt[0]}</b>　${stTxt[2]}。</p>
${div ? `<p><b class="${div.up ? 'r' : 'g'}">⚠️ ${div.kind}：${div.txt}。</b></p>` : '<p class="muted">背離檢查：期貨與紫線近15分鐘方向未明顯相反（頁面開啟後取樣，開頁未滿10分鐘不判背離）。</p>'}
${chart}
<p class="muted">定義寫明：紫線＝本站後端 C−P 累積淨流（買Call/賣Put偏多、賣Call/買Put偏空，快照內外盤估算）÷ ${n(cfg.scale)} 元正規化；1000紫點＝${wan(1000 * cfg.scale)}元淨流、2000紫點＝${wan(2000 * cfg.scale)}元。門檻＝${P.winFrom} 起前 ${cfg.win} 分鐘紫線高 ${n(P.hi)}／低 ${n(P.lo)} ± 緩衝 ${cfg.buffer} 紫點，觀察窗到 ${P.winTo}，之後門檻固定當日不移動${d.first_at && d.first_at.slice(11, 16) > '08:50' ? '（後端晚啟動，觀察窗從有資料起算、不是真正開盤）' : ''}。概念來自 Threads @annie_gemsilica 分享，原作者公式保密、門檻是動態的；這是自家定義、不是同一條線，突破準度未驗證，訊號已記錄供每日08:35驗證後續期貨走勢。不改燈號、不是買賣建議，趨勢盤才順勢、盤整盤突破容易假突破。</p>${form}</div>`;
  }

  window.__txoPurple.card = purpleCard;

  // 差距翻轉警戒＋本盤30分鐘斜率（學自「選擇權買賣量監控」站，2026-12-23 加入，觀察卡不進燈號）：
  // CALL/PUT 本盤淨量口數（外盤-內盤）兩條累積線，差距 = CALL累積 − PUT累積。
  // CALL 累積淨賣突然大擴、超過 PUT 淨賣（差距翻負）＝強空警訊；反向差距翻正擴大＝偏多。
  // PUT 大量淨賣是長期部位、不保證當天不跌（12/22 PUT累積-11,800 仍跌853點）；
  // 當天方向看本盤＋最近30分鐘斜率（迴歸，口/分），累積只看格局。
  // 實例：12/23 盤前 CALL累積-12,126 vs PUT-11,088 差距翻負，當日加權跌1,396點。
  let gapPrev = ld('txo.gapPrev.v1', null);
  function slope30(pts, key) {
    const w = pts.slice(-30);
    if (w.length < 10 || w.some(x => x[key] == null)) return null;
    const mx = (w.length - 1) / 2, my = w.reduce((a, x) => a + x[key], 0) / w.length;
    let num = 0, den = 0;
    w.forEach((x, i) => { num += (i - mx) * (x[key] - my); den += (i - mx) ** 2 });
    return den ? num / den : null;
  }
  function gapCompute(d) {
    if (!d?.available) return null;
    const cc = d.call_net_contracts, pc = d.put_net_contracts;
    if (cc == null || pc == null) return null;
    const ser = (d.series || []).filter(x => x.cc != null && x.pc != null);
    const gap = cc - pc;
    const state = cc < 0 && gap < 0 ? 'strongBear'
      : cc > 0 && gap > 0 ? 'bull'
      : pc < 0 && gap > 0 ? 'calmBull' : 'mixed';
    let cross = null;
    for (let i = 1; i < ser.length; i++) {
      const a = ser[i - 1].cc - ser[i - 1].pc, b = ser[i].cc - ser[i].pc;
      if (a <= 0 && b > 0) cross = { t: ser[i].t, kind: '金叉（差距翻正）', up: true };
      else if (a >= 0 && b < 0) cross = { t: ser[i].t, kind: '死叉（差距翻負）', up: false };
    }
    const sc = slope30(ser, 'cc'), sp = slope30(ser, 'pc');
    const slopeState = sc == null || sp == null ? null
      : sc < 0 && sp > 0 ? 'strongBear' : sc > 0 && sp < 0 ? 'strongBull'
      : sc > sp ? 'leanBull' : sc < sp ? 'leanBear' : 'flat';
    const prior = d.prior_cum;
    return { cc, pc, gap, state, cross, sc, sp, slopeState, n: ser.length,
             whole: prior ? { cc: prior.call + cc, pc: prior.put + pc, days: prior.days } : null };
  }
  window.__txoGap = { compute: gapCompute, slope30 };
  async function gapLog(rec) {
    try { const log = await Store.load('gaplog');
      if (log.some(r => r.key === rec.key)) return;
      log.push(rec); Store.save('gaplog', log.slice(-500)); } catch (e) {}
  }
  const GAP = {
    strongBear: ['🚨 差距翻負・強空警戒', '#35d07f', 'CALL 賣壓已經超過 PUT 賣壓：賣 Call 壓上方的人比賣 Put 撐下方的人還積極，這是這站最值得學的警訊。反彈容易被壓、跌破支撐容易加速，先守紀律、別接刀；差距翻回正才解除警戒'],
    bull: ['差距為正・偏多格局', '#ff4d4f', 'CALL 買盤累積贏過 PUT，資金偏多；拉回守支撐偏多看，追高仍看 SC 壓力牆'],
    calmBull: ['PUT 淨賣撐盤・不看跌格局', '#ff8a8a', 'PUT 賣方守下方、CALL 賣壓還沒擴大，格局不看跌；但 PUT 淨賣是長期部位、不保證今天不跌（12/22 就是這樣跌 853 點），當天方向看下面斜率'],
    mixed: ['差距拉扯・方向未定', '#f5c518', 'CALL 與 PUT 累積互相拉扯，沒有一邊明顯贏；等差距翻邊或斜率同向再判，不猜'] };
  const SLOPE = {
    strongBear: ['CALL 降＋PUT 升・短線強空', '#35d07f', '最近30分鐘買 Call 的在退、買 Put 避險的在進，短線賣壓正在加速'],
    strongBull: ['CALL 升＋PUT 降・短線強多', '#ff4d4f', '最近30分鐘買 Call 的在進、PUT 被賣掉，短線買盤正在加速'],
    leanBull: ['斜率偏多', '#ff8a8a', '最近30分鐘 CALL 累積走得比 PUT 強，短線動能偏多但不是強多組合'],
    leanBear: ['斜率偏空', '#7fe8a8', '最近30分鐘 CALL 累積走得比 PUT 弱，短線動能偏空但不是強空組合'],
    flat: ['斜率持平', '#f5c518', '最近30分鐘兩邊速度差不多，短線沒方向'] };
  function gapCard(d, px) {
    const head = `<div><b style="color:#ffb020;font-size:17px">差距翻轉警戒＋本盤斜率（觀察卡）</b><span class="bd">待驗證・不進燈號</span></div>`;
    const teach = `<p class="muted"><b>怎麼看（白話）</b>：這張卡看「賣 Call 壓上方」和「賣 Put 撐下方」哪邊贏。差距＝CALL累積淨量−PUT累積淨量（口）。<b class="g">CALL 賣壓突然大擴、超過 PUT（差距翻負）＝強空警訊</b>；差距翻正擴大＝偏多。<b>累積看格局、本盤＋30分鐘斜率看當天方向</b>：PUT 大量淨賣是好幾天累積的長期部位，不保證今天不跌——12/22 PUT累積 −11,800 口，當天照樣跌 853 點；12/23 盤前 CALL累積 −12,126 超過 PUT −11,088 差距翻負，當天大跌 1,396 點。看多久：本盤是今天這一盤、斜率是最近30分鐘、整期累積是這組結算前格局。觸發：差距由正翻負（死叉）或 CALL 斜率轉負且 PUT 斜率轉正；失效：差距翻回正、斜率轉回 CALL 升＋PUT 降。</p>`;
    const G = gapCompute(d);
    if (!G) return `<div class="sig" style="margin-top:12px;border-top:4px solid #ffb020">${head}
<p><b>接上即時報價後啟用。</b>目前沒有本盤 CALL/PUT 淨量口數，不編造。</p>${teach}</div>`;
    const [label, col, desc] = GAP[G.state];
    const day = d.day || todayISO(), hm = (d.last_at || '').slice(11, 16);
    // 翻邊提醒＋前向驗證紀錄（量太少不判，避免開盤噪音）
    if (gapPrev?.day === day && gapPrev.state !== G.state && (d.classified_contracts || 0) >= 200) {
      const text = `⚖️ 差距翻邊：${GAP[gapPrev.state][0]} → ${label}（CALL累積 ${s(G.cc)} 口、PUT累積 ${s(G.pc)} 口、差距 ${s(G.gap)} 口）`;
      gapLog({ key: `gap-${day}-${hm}-${G.state}`, date: day, time: hm, type: 'flip',
               from: gapPrev.state, to: G.state, cc: G.cc, pc: G.pc, gap: G.gap,
               slope_call: G.sc, slope_put: G.sp, px, text });
      if (!d.demo) Alerts.fire(`gap-flip-${day}-${G.state}-${hm.slice(0, 2)}`, text, G.state === 'bull' || G.state === 'calmBull');
    }
    if ((d.classified_contracts || 0) >= 200) { gapPrev = { day, state: G.state }; sv('txo.gapPrev.v1', gapPrev); }
    const slopeHtml = G.slopeState
      ? `<p><b style="color:${SLOPE[G.slopeState][1]};font-size:19px">${SLOPE[G.slopeState][0]}</b>　CALL 斜率 <b class="${cls(G.sc)}" style="font-size:18px">${s(G.sc, 1)} 口/分</b>・PUT 斜率 <b class="${cls(-G.sp)}" style="font-size:18px">${s(G.sp, 1)} 口/分</b>（最近${Math.min(30, G.n)}分鐘迴歸）。${SLOPE[G.slopeState][2]}。</p>`
      : `<p class="muted">30分鐘斜率：${G.n < 10 ? `本盤分鐘資料只有 ${G.n} 分鐘，滿10分鐘才判` : '後端還沒送每分鐘口數（需重開新版後端），先只看差距'}，不編造。</p>`;
    return `<div class="sig" style="margin-top:12px;border-top:4px solid ${col}">${head}
<p><b style="color:${col};font-size:24px">${label}</b></p>
<p>本盤 CALL 累積淨量 <b class="${cls(G.cc)}" style="font-size:20px">${s(G.cc)} 口</b>（負＝賣Call較多）・PUT 累積淨量 <b class="${cls(-G.pc)}" style="font-size:20px">${s(G.pc)} 口</b>（負＝賣Put較多、不看跌）・差距 <b class="${cls(G.gap)}" style="font-size:22px">${s(G.gap)} 口</b>${G.cross ? `・本盤最近交叉：<b class="${G.cross.up ? 'r' : 'g'}">${G.cross.t} ${G.cross.kind}</b>` : '・本盤尚未交叉'}${G.whole ? `・整期累積（存檔${G.whole.days}日＋本盤，近似）CALL <b class="${cls(G.whole.cc)}">${s(G.whole.cc)} 口</b>／PUT <b class="${cls(-G.whole.pc)}">${s(G.whole.pc)} 口</b>` : ''}</p>
<p>${desc}。</p>${slopeHtml}${d.strict?.available ? `<p>嚴格口徑對照（富邦逐筆、成交在賣價=外盤／買價=內盤、中間價不列入）：CALL <b class="${cls(d.strict.call_net_contracts)}" style="font-size:18px">${s(d.strict.call_net_contracts)} 口</b>・PUT <b class="${cls(-d.strict.put_net_contracts)}" style="font-size:18px">${s(d.strict.put_net_contracts)} 口</b>・差距 <b class="${cls(d.strict.gap_contracts)}" style="font-size:18px">${s(d.strict.gap_contracts)} 口</b>・分類率 <b>${d.strict.classified_pct ?? '–'}%</b>（中間價 ${n(d.strict.unknown_contracts)} 口不硬分）。兩口徑同向才比較可信；嚴格口徑分類率低代表很多成交落在買賣價中間、方向本來就判不出。</p>` : `<p class="muted">嚴格口徑對照：後端更新後啟用（富邦逐筆、中間價不列入），目前尚無資料不編造。</p>`}${teach}
<p class="muted">口徑：主數字是舊 tick-rule 口徑（中間價用前一成交價硬分，歷史連續不中斷）；嚴格口徑為富邦逐筆 quote rule 並行對照中，群益 fallback 時用量增量同規則，遠端履約價期交所補價不計。學自「選擇權買賣量監控」站的判讀邏輯、數字是本站自己算的。樣本還少（該站驗證 2/2、12/22 混合），翻邊自動記錄供每日08:35前向驗證（翻邊後當日/隔日方向與幅度），滿30次翻邊才評分級；不改燈號、不是買賣建議。</p></div>`;
  }
  window.__txoGap.card = gapCard;

  async function opflow(el, bars, temp) {
    const box = el.querySelector('#opflow'); if (!box) return;
    const px = S.chain.underlying.price, g = gates(bars, px), iv = atmIV();
    const gateHtml = `<p>強關 <b class="r" style="font-size:18px">${n(g.strong)}</b>・弱關 <b class="g" style="font-size:18px">${n(g.weak)}</b>　${g.pos}。</p>
<p class="muted">算法：近 20 個交易日波段高 ${n(g.H)}、低 ${n(g.L)}，強關＝低＋0.618×波段、弱關＝低＋0.382×波段（費氏回撤概念，自動計算、非支撐保證）。${iv ? `價平（${n(iv.k)}）IV 約 <b>${iv.iv.toFixed(1)}%</b>（Black-76 反推，${S.src === 'live' && !S.chain.demo ? '即時價' : '盤後價'}）。` : ''}</p>`;
    let d = null;
    // 有設後端網址就打後端；頁面本身由本機後端提供時直接打同源
    const base = S.cfg.api ? apiBase() : /^(127\.|localhost|192\.168\.|10\.)/.test(location.hostname) ? '' : null;
    if (base != null) { try { d = await getJSON(base + '/api/opflow') } catch (e) {} }
    if (S.route !== 'decision' || !el.querySelector('#opflow')) return;
    const tailHist = (d?.tail_history || []).slice().reverse();
    const histHtml = `<p class="muted">尾盤訊號紀錄（隔日驗證用，後端自動存）：${tailHist.length
      ? tailHist.map(r => `${esc(r.date)} <b class="${r.direction.includes('多') ? 'r' : r.direction.includes('空') ? 'g' : ''}">${esc(r.direction)}</b>・強度${esc(r.strength)}・C−P ${wanS(r.cp_net)}・占比 ${r.share_pct ?? '–'}%・尖峰 ${r.spike_x ?? '–'} 倍`).join('；')
      : '尚無紀錄，接上即時報價跑完一個尾盤（13:45 後）就會自動記錄'}${d?.demo ? '；示範模式不寫入正式紀錄' : ''}。</p>`;
    if (!d?.available) {
      box.innerHTML = `<h2>盤中 OP 籌碼流（估算）</h2>
<p><b>接上即時報價後啟用。</b>${d?.reason ? esc(d.reason) + '。' : '目前沒有後端即時報價，盤後資料算不出盤中內外盤流，不編造數字。'}</p>
<p class="muted">啟用後這裡會顯示 Call/Put 淨流（BC/SC/BP/SP 分類）、C−P 淨多空、每分鐘流速、尾盤段（13:00–13:45）獨立累積與異常流判讀。估算方式：選擇權走富邦逐筆（成交附當下買賣價）、群益 fallback 用快照量增量，兩口徑（tick rule／嚴格 quote rule）並行對照；是近似值，也不是任何付費指標。</p>${gapCard(d, px)}${bcspCard(d, px)}${purpleCard(d, px)}${histHtml}${gateHtml}`;
      bindPurple(el, bars, temp); return;
    }
    const tl = d.tail || {}, tt = tl.totals || {};
    const tailCls = tl.direction?.includes('多') ? 'r' : tl.direction?.includes('空') ? 'g' : '';
    const tailHtml = `<div class="sig" style="margin-top:12px;border-top:4px solid ${tl.abnormal ? '#ffb020' : '#888'}">
<div><b>尾盤段 13:00–13:45${tl.active ? '（進行中）' : ''}${tl.demo_simulated ? '・示範流量模擬' : ''}</b><span class="bd">強度 ${tl.strength || '–'}</span></div>
<p><b class="${tailCls}" style="font-size:24px">${tl.direction || '尚無尾盤資料'}</b>　尾盤 C−P <b class="${cls(tl.cp_net || 0)}" style="font-size:20px">${wanS(tl.cp_net || 0)}</b></p>
<p class="muted">尾盤 Call 淨流 <b class="${cls(tl.call_net || 0)}">${wanS(tl.call_net || 0)}</b>（BC ${wan(tt.BC?.premium || 0)} 元／${n(tt.BC?.contracts || 0)} 口・SC ${wan(tt.SC?.premium || 0)} 元／${n(tt.SC?.contracts || 0)} 口）・Put 淨流 <b class="${cls(-(tl.put_net || 0))}">${wanS(tl.put_net || 0)}</b>（BP ${wan(tt.BP?.premium || 0)} 元／${n(tt.BP?.contracts || 0)} 口・SP ${wan(tt.SP?.premium || 0)} 元／${n(tt.SP?.contracts || 0)} 口）</p>
<p class="muted">尾盤流量占全日 <b>${tl.share_pct ?? '–'}%</b>・尖峰倍數 <b>${tl.spike_x ?? '–'} 倍</b>（尾盤每分鐘流速 ÷ 全日中位數，≥2 倍算異常、≥3 倍強）。尾盤常有結算與避險調整，異常流只當提醒、隔日用紀錄驗證，不單獨當進場訊號。</p></div>${histHtml}`;
    const t = d.totals;
    const bull = d.call_net > 0 && d.put_net < 0, bear = d.call_net < 0 && d.put_net > 0;
    const verdict = bull ? 'BC＋SP 同向偏多：有人積極買 Call、賣 Put。'
      : bear ? 'SC＋BP 同向偏空：有人積極賣 Call、買 Put。'
      : 'Call 與 Put 淨流同號，多空訊號不一致，先當中性看。';
    const align = (temp >= 55 && d.cp_net > 0) || (temp <= 45 && d.cp_net < 0) ? '與市場溫度同向（提醒項，不改溫度權重）'
      : (temp >= 55 && d.cp_net < 0) || (temp <= 45 && d.cp_net > 0) ? '與市場溫度反向，留意盤中資金跟盤後籌碼不同調（提醒項，不改溫度權重）'
      : '溫度中性，OP 流當盤中方向參考';
    const ser = d.series || [], W = 640, Hh = 120;
    let chart = '';
    if (ser.length > 1) {
      const vs = ser.map(x => x.cum), lo = Math.min(0, ...vs), hi = Math.max(0, ...vs);
      const X = i => 8 + i / (ser.length - 1) * (W - 16), Y = v => 8 + (hi - v) / Math.max(1, hi - lo) * (Hh - 16);
      chart = `<svg viewBox="0 0 ${W} ${Hh}" style="width:100%;height:auto" role="img" aria-label="C-P累積淨流走勢">
<line x1="8" x2="${W - 8}" y1="${Y(0)}" y2="${Y(0)}" stroke="#888" stroke-dasharray="4 4"/>
<polyline fill="none" stroke="${d.cp_net >= 0 ? '#ff4d4f' : '#35d07f'}" stroke-width="2.5" points="${ser.map((x, i) => X(i).toFixed(1) + ',' + Y(x.cum).toFixed(1)).join(' ')}"/></svg>
<p class="muted">C−P 累積淨流（權利金）${ser[0].t}–${ser[ser.length - 1].t}，紅在零軸上方＝偏多累積、綠在下方＝偏空累積。</p>`;
    }
    box.innerHTML = `<h2>盤中 OP 籌碼流（估算）${d.demo ? '・示範模式' : ''}</h2>
<div class="sigs">
<div class="sig"><div><b>Call 淨流</b><span class="bd">BC−SC</span></div><p><b class="${cls(d.call_net)}" style="font-size:24px">${wanS(d.call_net)}</b></p><p class="muted">買 Call（BC）${wan(t.BC.premium)} 元／${n(t.BC.contracts)} 口・賣 Call（SC）${wan(t.SC.premium)} 元／${n(t.SC.contracts)} 口；淨 ${s(d.call_net_contracts)} 口</p></div>
<div class="sig"><div><b>Put 淨流</b><span class="bd">BP−SP</span></div><p><b class="${cls(-d.put_net)}" style="font-size:24px">${wanS(d.put_net)}</b></p><p class="muted">買 Put（BP）${wan(t.BP.premium)} 元／${n(t.BP.contracts)} 口・賣 Put（SP）${wan(t.SP.premium)} 元／${n(t.SP.contracts)} 口；淨 ${s(d.put_net_contracts)} 口（Put 淨流為負＝賣 Put 較多，偏多）</p></div>
<div class="sig"><div><b>C−P 淨多空</b></div><p><b class="${cls(d.cp_net)}" style="font-size:24px">${wanS(d.cp_net)}</b></p><p class="muted">流速：近 5 分鐘 <b class="${cls(d.rate5)}">${wanS(d.rate5)}/分</b>・近 15 分鐘 <b class="${cls(d.rate15)}">${wanS(d.rate15)}/分</b>${d.tail_alert ? '・<b class="r">尾盤異常流：流速遠高於今日常態</b>' : ''}</p></div>
</div>
<p><b>${verdict}</b>${align}。</p>${gapCard(d, px)}${bcspCard(d, px)}${purpleCard(d, px)}${tailHtml}${chart}${gateHtml}
<p class="muted">估算說明：主數字舊口徑 tick rule（成交價≥賣價=外盤、≤買價=內盤、中間價用前一成交價硬分），分類率 ${d.classified_pct ?? '–'}%；嚴格口徑（差距卡內）富邦逐筆逐筆拆、中間價不列入，兩口徑並行對照中。方向是券商依當下報價推算、快市有誤差，只看淨大方向與集中履約價；後端啟動前的量不計，也不是任何付費指標。累積自 ${d.first_at ? d.first_at.slice(11, 16) : '–'}，最後更新 ${d.last_at ? d.last_at.slice(11, 16) : '–'}。</p>`;
    bindPurple(el, bars, temp);
  }
  function bindPurple(el, bars, temp) {
    const bc = el.querySelector('#bcspAlertOn');
    if (bc) bc.onchange = () => { sv('txo.bcspAlerts.v1', bc.checked); toast(bc.checked ? '翻象限/撞牆提醒已開啟' : '翻象限/撞牆提醒已關閉'); };
    const f = el.querySelector('#purpleForm'); if (!f) return;
    f.onsubmit = e => { e.preventDefault();
      purpleCfg = { win: Math.max(5, Math.min(120, +el.querySelector('#purpleWin').value || 30)),
        buffer: Math.max(0, Math.min(1000, +el.querySelector('#purpleBuf').value || 0)),
        scale: Math.max(1000, +el.querySelector('#purpleScale').value || 10000) };
      sv('txo.purpleCfg.v1', purpleCfg); purplePrev = null; toast('紫線參數已儲存'); opflow(el, bars, temp); };
  }


  // 劇本看板：四套劇本、一套紀律。判定邏輯與 K 線頁共用（window.__txoPattern.scenarioInfo），
  // 依現價與關鍵價位自動標進行中／待觸發／已失效；劇本失效就切換，不硬凹。
  function scenarioBoard(bars, px) {
    const info = window.__txoPattern?.scenarioInfo?.(bars, px);
    if (!info) return '';
    const stCol = st => st === '進行中' ? '#ff8a3d' : st === '已失效' ? '#888' : '#6c9cff';
    return `<section class="sec" id="scenario-board"><h2>劇本看板（四套劇本・一套紀律）</h2>
<p>型態是推演可能性、不是預言：<b>劇本可以很多套，紀律只能一套。</b>現價 <b class="num" style="font-size:18px">${n(info.close)}</b>（${info.date}${px && px !== bars[bars.length - 1].c ? '，即時價估算' : ''}），
下面依現價自動判定哪套活著；<b>劇本失效就切換下一套、不硬凹</b>，停損／次數／虧損上限不隨劇本改變（下方今日紀律）。不改法人選擇權燈號，也不是買賣建議。</p>
<div class="sigs">${info.scenarios.map(sc => `<div class="sig" style="border-top:4px solid ${sc.color}">
<div><b style="color:${sc.color};font-size:17px">${sc.name}</b><span class="bd" style="color:${stCol(sc.status)};font-weight:800">${sc.status}</span></div>
<p>觸發：<b class="num">${sc.triggerTxt}</b></p>
<p>失效：<b class="g">${sc.invalidTxt}</b></p>
<p>目標：<b class="r">${sc.targetTxt}</b></p>
<p>${sc.note}</p></div>`).join('')}</div>
<p><b>國安基金／安全期註記（鄭詩翰社團深挖，？待驗證）：</b>代表字「<b>控</b>」＝官方傾向控盤穩盤、上檔水位有上限思維（漲太快可能降溫），不是保證護盤；國安基金參考區看43月線（②K線頁，歷次進場距線-22%~+14%很寬）。社團主張2027上半年逃命波、勞動節（2027-05-01）後空手，只當日曆提醒、不改劇本判定與燈號。</p>
<p class="muted">價位來源：A 起點／B 低點／ABC 目標帶來自 K 線頁艾略特 ABC 自動數浪（主觀、未驗證）；W 底頸線與目標來自自動型態偵測；右肩區／頸線來自頭肩右肩觀察（未確認）。細節與參數在 ② K 線頁。</p></section>`;
  }


  // 量價確認＋多週期衝突（與劇本看板整合：短線看 60 分、中線看日線劇本）
  function volMtfCard(bars, raw5m) {
    const P2 = window.__txoPattern;
    if (!P2?.volumeInfo || !P2?.multiTfInfo) return '';
    const v = P2.volumeInfo(S.market?.turnover, bars);
    const mtf = P2.multiTfInfo(bars, raw5m);
    const yi2 = x => x == null ? '–' : x >= 1e12 ? (x / 1e12).toFixed(3) + ' 兆' : Math.round(x / 1e8).toLocaleString('en-US') + ' 億';
    const tfLine = x => !x?.ok ? `${x?.label || ''}資料不足（${x?.n || 0} 根，不編造）`
      : `${x.label} ${x.last.t} 收 <b class="num">${n(x.last.c)}</b>・KD <b class="num">K ${x.kd.k.toFixed(1)}／D ${x.kd.d.toFixed(1)}</b>${x.kd.k >= 80 ? '（<b class="r">過熱</b>）' : ''}・MACD DIF <b class="num">${n(x.macd.dif)}</b>／DEA <b class="num">${n(x.macd.dea)}</b>・布林上軌 <b class="c-res">${n(x.bb.upper)}</b> %B <b class="num">${x.bb.pctB.toFixed(2)}</b>・型態 <b>${x.pattern ? x.pattern.kind : '無明確 M 頭/W 底'}</b>${x.kdExtreme ? `<br><b class="r">⚠️ KD 極端值警示：K ${x.kd.k.toFixed(1)}（${x.kdExtreme === 'high' ? 'K&gt;95 極端過熱' : 'K&lt;5 極端超賣'}），距布林中線 ${s(x.distMid)} 點；只用小部位、先寫停損，強趨勢會鈍化、極端不等於馬上反轉（規則待回測驗證）</b>` : ''}`;
    return `<section class="sec" id="vol-mtf"><h2>量價確認・多週期衝突（短線 vs 中線劇本）</h2>
${v ? `<p>上市成交金額（證交所盤後 ${v.last.d}）<b style="font-size:18px">${yi2(v.last.amt)}</b>，量比（前5日均）<b class="num" style="font-size:18px">${v.ratio5.toFixed(2)} 倍</b>、前10日均量比 <b class="num">${v.ratio10.toFixed(2)} 倍</b>。<b>${v.verdict}。</b></p>
<p>W 底量能條件：${v.wStatus}</p>` : '<p class="muted">上市成交金額資料不足，不編造量價判讀。</p>'}
<p>${mtf ? tfLine(mtf.h) : '60 分資料不足'}<br>${mtf ? tfLine(mtf.d) : ''}</p>
${mtf ? `<p><b>週期衝突判讀：${mtf.conflict}</b></p>` : ''}
<p class="muted">短線劇本（60 分過熱/M 頭＝拉回風險）與中線劇本（日線 W 底/ABC，目標分層 41,547→44,300→45,705→50,269）分開看；細節與參數在 ② K 線頁量價/MACD/多週期區。不改燈號、不是買賣建議。</p></section>`;
  }


  // 三週期多空判讀：60分短線／日線中線／週月長線，透明計分（KD、MACD、布林/均線位置各 ±1），
  // 每日自動記錄一筆供後續驗證命中率（後端 JSON 或 localStorage，見卡片標示）。
  function weeklyBars(bars) {
    const map = new Map();
    for (const b of bars) {
      const d = new Date(b.t + 'T00:00:00Z');
      const monday = new Date(d - ((d.getUTCDay() + 6) % 7) * 864e5).toISOString().slice(0, 10);
      const w = map.get(monday) || { t: monday, o: b.o, h: b.h, l: b.l, c: b.c };
      w.h = Math.max(w.h, b.h); w.l = Math.min(w.l, b.l); w.c = b.c; map.set(monday, w);
    }
    return [...map.values()];
  }
  function tfJudge(bars, raw5m, px) {
    const P2 = window.__txoPattern; if (!P2?.multiTfInfo) return null;
    const mtf = P2.multiTfInfo(bars, raw5m);
    const w = P2.patternInfo?.(bars), ell = P2.elliottInfo?.(bars), hs = P2.headShoulderInfo?.(bars);
    const score = parts => parts.reduce((a, x) => a + x[1], 0);
    const label = sc => sc >= 2 ? '偏多' : sc <= -2 ? '偏空' : '中性';
    const rows = [];
    if (mtf?.h?.ok) {
      const h = mtf.h, parts = [
        [`KD K${h.kd.k.toFixed(0)}/D${h.kd.d.toFixed(0)}`, h.kd.k >= h.kd.d ? 1 : -1],
        [`MACD柱${s(h.macd.hist)}`, h.macd.hist >= 0 ? 1 : -1],
        [`布林%B ${h.bb.pctB.toFixed(2)}`, h.bb.pctB >= 0.5 ? 1 : -1]];
      rows.push({ tf: '60分短線', bias: label(score(parts)), sc: score(parts),
        why: parts.map(x => x[0]).join('、') + (h.kd.k >= 80 ? '；KD過熱，偏多但不追' : ''),
        trigger: `站穩布林上軌 ${n(h.bb.upper)} 轉強`, invalid: `跌破布林中線 ${n(h.bb.mid)} 短線轉弱` });
    } else rows.push({ tf: '60分短線', bias: '中性', sc: 0, why: '60分資料不足，不編造', trigger: '–', invalid: '–' });
    if (mtf?.d?.ok) {
      const d = mtf.d, sma50 = bars.slice(-50).reduce((a, b) => a + b.c, 0) / 50;
      const parts = [
        [`KD K${d.kd.k.toFixed(0)}/D${d.kd.d.toFixed(0)}`, d.kd.k >= d.kd.d ? 1 : -1],
        [`MACD柱${s(d.macd.hist)}`, d.macd.hist >= 0 ? 1 : -1],
        [`現價${px >= sma50 ? '在' : '低於'}50日線${n(sma50)}`, px >= sma50 ? 1 : -1],
        [`布林%B ${d.bb.pctB.toFixed(2)}`, d.bb.pctB >= 0.5 ? 1 : -1]];
      rows.push({ tf: '日線中線', bias: label(score(parts)), sc: score(parts),
        why: parts.map(x => x[0]).join('、') + (w ? `；W底${w.confirmed ? '已確認' : '形成中'}頸線${n(w.neck)}` : ''),
        trigger: w ? `收盤突破頸線 ${n(w.neck)} 且量比達門檻` : '–',
        invalid: ell ? `收盤跌破 ${n(ell.origin.p)}（A起點）` : '–' });
    }
    const wk = weeklyBars(bars), wkd = P2.kdSeries?.(wk)?.slice(-1)[0],
      wmacd = P2.macdSeries?.(wk)?.slice(-1)[0];
    const months = new Map(); for (const b of bars) months.set(b.t.slice(0, 7), b.c);
    const mc = [...months.values()], ma6 = mc.slice(-6).reduce((a, v) => a + v, 0) / 6,
      ma12 = mc.slice(-12).reduce((a, v) => a + v, 0) / 12,
      mmacd = P2.macdSeries?.(mc.map((c, i) => ({ t: i, o: c, h: c, l: c, c })))?.slice(-1)[0];
    if (wkd && wmacd && mmacd) {
      const parts = [
        [`週KD K${wkd.k.toFixed(0)}/D${wkd.d.toFixed(0)}`, wkd.k >= wkd.d ? 1 : -1],
        [`週MACD柱${s(wmacd.hist)}`, wmacd.hist >= 0 ? 1 : -1],
        [`月6/12線${ma6 >= ma12 ? '多頭排列' : '空頭排列'}`, ma6 >= ma12 ? 1 : -1],
        [`現價${px >= ma12 ? '在' : '低於'}12月線${n(ma12)}`, px >= ma12 ? 1 : -1],
        [`月MACD柱${s(mmacd.hist)}`, mmacd.hist >= 0 ? 1 : -1]];
      rows.push({ tf: '週月長線', bias: label(score(parts)), sc: score(parts),
        why: parts.map(x => x[0]).join('、'),
        trigger: `站回12月線 ${n(ma12)} 長線轉強`, invalid: `6月線跌破12月線（現差 ${s(ma6 - ma12)} 點）長線轉空` });
    }
    const scen = P2.scenarioInfo?.(bars, px)?.scenarios || [];
    return { rows, scen: scen.map(x => `${x.name}:${x.status}`).join('、'),
             date: bars[bars.length - 1].t, px };
  }
  function tfJudgeCard(bars, raw5m, px, records) {
    const j = tfJudge(bars, raw5m, px); if (!j) return '';
    const col = b => b === '偏多' ? '#ff4d4f' : b === '偏空' ? '#35d07f' : '#f5c518';
    const idx = new Map(bars.map((b, i) => [b.t, i]));
    const verify = (rec, h, key) => {
      const i = idx.get(rec.date);
      if (i == null || i + h >= bars.length || rec[key] === '中性') return null;
      const r = bars[i + h].c / bars[i].c * 100 - 100;
      return { r, hit: rec[key] === '偏多' ? r > 0 : r < 0 };
    };
    const hitRate = (h, key) => {
      const vs = records.map(r => verify(r, h, key)).filter(Boolean);
      return vs.length ? `${vs.filter(v => v.hit).length}/${vs.length}（${(vs.filter(v => v.hit).length / vs.length * 100).toFixed(0)}%）` : '尚無可驗證紀錄';
    };
    const recRows = records.slice(-10).reverse().map(r => {
      const v5 = verify(r, 5, 'mid');
      return `<tr><td>${r.date}${r.backfill ? '（回補）' : ''}</td><td>${n(r.px)}</td><td style="color:${col(r.short)}">${r.short}</td>
<td style="color:${col(r.mid)}">${r.mid}</td><td style="color:${col(r.long)}">${r.long}</td>
<td>${v5 ? `5日 ${s(v5.r, 1)}% ${v5.hit ? '✅命中' : '❌未中'}` : '待驗證'}</td></tr>`;
    }).join('');
    return `<section class="sec" id="tf-judge"><h2>三週期多空判讀（持續驗證）</h2>
<div class="sigs">${j.rows.map(r => `<div class="sig" style="border-top:4px solid ${col(r.bias)}">
<div><b>${r.tf}</b><span class="bd">計分 ${s(r.sc)}</span></div>
<p><b style="color:${col(r.bias)};font-size:24px">${r.bias}</b></p>
<p>${r.why}</p><p>觸發：<b class="r">${r.trigger}</b></p><p>失效：<b class="g">${r.invalid}</b></p></div>`).join('')}</div>
<p>劇本狀態：<b>${j.scen}</b>。計分規則公開：每項指標 ±1，合計 ≥2 偏多、≤-2 偏空、其餘中性；是狀態彙整不是預測，不改燈號。</p>
<p class="muted">判斷紀錄：每日開啟本頁自動記錄一筆（${Store.where()}；後端模式存 <b>backend/data/tfjudge.json</b>，供每日 08:35 回測排程讀取驗證命中率；未接後端時存瀏覽器 localStorage <b>txo.tfjudge</b>，排程讀不到、需接後端才算數）。
命中率（方向 vs 未來報酬）：短線1日 ${hitRate(1, 'short')}・中線5日 ${hitRate(5, 'mid')}・長線20日 ${hitRate(20, 'long')}。共 ${records.length} 筆紀錄。</p>
${records.length ? `<div style="overflow-x:auto"><table class="mini"><thead><tr><th>日期</th><th>收盤</th><th>60分</th><th>日線</th><th>週月</th><th>中線驗證</th></tr></thead><tbody>${recRows}</tbody></table></div>` : '<p class="muted">尚無紀錄，今天這筆已自動存入。</p>'}
</section>`;
  }


  // V杯杯週一劇本價位（2026-12-21 專用）：來源 Threads @ven50353 2026-12-20 貼文。
  // 台指反彈5,296點趨勢多、富台指換倉成本約40,000整數；夜盤收39,571。
  // 單日劇本、非長期指標：日期標明，過 2026-12-21 自動淡化；實際開盤/高低/收盤記錄供 08:35 驗證。
  const VCUP = { date: '2026-12-21', nightClose: 39571,
    levels: [ [39361, '#35d07f', '多方防守線', '拉回不破找多；開在其下又拉過39,956反而是空方劇本'],
              [39659, '#f5c518', '開盤參考線', '開在附近＝先等拉回39,361確認'],
              [39880, '#ff8a3d', '突破找多線', '開39,361附近時突破這裡才找多'],
              [39956, '#ff4d4f', '過熱警戒線', '開在其上＝過熱，做空較安全'],
              [40000, '#c77dff', '富台換倉成本/整數關', '開在其上過熱更明顯，做空較安全'] ] };
  function vcupScenario(px, open) {
    if (px == null) return ['尚無即時價', '#888', '接上群益或等開盤後自動對照'];
    const o = open ?? VCUP.nightClose;
    if (px >= 40000) return ['過熱區（40,000上方）', '#c77dff', '劇本：做空較安全（開40,000以上過熱）；多單追價風險高，等拉回確認'];
    if (px >= 39956) return ['過熱警戒區（39,956上方）', '#ff4d4f', o < 39361
      ? '劇本：開39,361之下卻拉過39,956，做空較安全（假突破/過熱）'
      : '劇本：做空較安全（開39,956以上過熱）；不追多'];
    if (px >= 39880) return ['突破找多區（39,880上方）', '#ff8a3d', Math.abs(o - 39361) <= 300
      ? '劇本：開39,361附近已突破39,880，找多（跌回39,880下失效）'
      : '已站上突破線；原劇本找多條件是開39,361附近突破，開盤位置不同要打折看'];
    if (px >= 39659) return ['開盤參考區（39,659～39,880）', '#f5c518', '劇本：開39,659附近先等拉回39,361不破再找多；直接追要等突破39,880'];
    if (px >= 39361) return ['拉回防守區（39,361～39,659）', '#35d07f', '劇本：拉回39,361不破找多；跌破39,361就取消找多、轉觀望'];
    return ['防守線下方（39,361之下）', '#6c9cff', '劇本：多方防守失守先觀望；若之後拉過39,956，反而是做空較安全的假突破劇本'];
  }
  window.__txoVcup = { scenario: vcupScenario, levels: VCUP.levels };
  function vcupCard(bars, px, live) {
    const today = todayISO(), expired = today > VCUP.date, isDay = today === VCUP.date;
    const bar = bars.find(b => b.t === VCUP.date);
    const open = bar?.o ?? null;
    const judgePx = expired ? (bar?.c ?? null) : px; // 過期劇本用當天收盤結算對照，不用今日價判定
    const [name, col, note] = vcupScenario(judgePx, open);
    // 記錄週一實際開盤與走勢（後端 Store 或 localStorage），供每日08:35驗證劇本
    if (isDay || bar) {
      Store.load('vcup').then(recs => {
        const r = recs.find(x => x.date === VCUP.date) || { date: VCUP.date, source: '@ven50353 2026-12-20' };
        if (open) r.open = open;
        if (px) { r.last = px; r.high = Math.max(r.high ?? px, bar?.h ?? px, px); r.low = Math.min(r.low ?? px, bar?.l ?? px, px); }
        if (bar && !live) r.close = bar.c;
        r.scenario = name; r.updated = today;
        if (!recs.includes(r)) recs.push(r);
        Store.save('vcup', recs.slice(-60));
      }).catch(() => {});
    }
    const rows = VCUP.levels.map(([lv, c, label, desc]) => {
      const d = px == null ? null : px - lv;
      return `<div class="sig" style="border-top:4px solid ${c}">
<div><b style="color:${c}">${label}</b></div>
<p><b class="num" style="font-size:22px;color:${c}">${n(lv)}</b>　${d == null ? '' : `現價距 <b class="${cls(d)}">${s(d)} 點</b>（${s(d / lv * 100, 2)}%）`}</p>
<p class="muted">${desc}</p></div>`;
    }).join('');
    return `<section class="sec" id="vcup-card" style="border-color:#c77dff${expired ? ';opacity:.45' : ''}"><h2>週一劇本價位（2026-12-21 專用${expired ? '・已過期' : ''}）</h2>
<p>來源：Threads <b>@ven50353</b> 2026-12-20 貼文——台指反彈 <b class="r">5,296 點</b>趨勢多、富台指換倉成本約 <b class="num">40,000</b> 整數；週五夜盤收 <b class="num">39,571</b>。
${open ? `週一實際開盤 <b class="num" style="font-size:18px">${n(open)}</b>${bar ? `、高 <b class="r">${n(bar.h)}</b>、低 <b class="g">${n(bar.l)}</b>` : ''}。` : '週一開盤價待開盤後自動記錄。'}
${expired ? `當天收盤 <b class="num" style="font-size:20px">${n(bar?.c)}</b>（已結算對照，不用今日價判定）` : `現價 <b class="num" style="font-size:20px">${n(px)}</b>${live ? '（群益即時）' : '（盤後/夜盤參考）'}`}。</p>
<p><b style="color:${col};font-size:22px">${expired ? '當天落入' : '目前落入'}：${name}</b><br>${note}。</p>
<div class="sigs">${rows}</div>
<p><b>劇本總表（白話）：</b>①開 <b class="num">39,659</b> 附近 → 拉回 <b class="g">39,361</b> 不破找多；
②開 <b class="num">39,361</b> 附近 → 突破 <b class="r">39,880</b> 找多；
③做空較安全：開 <b class="r">39,956</b> 以上／<b class="num">40,000</b> 以上過熱，或開 39,361 之下卻拉過 39,956。</p>
<p class="muted">這是單日劇本、不是長期指標，準度未驗證（⑦準確度待驗證）；週一實際開盤/高低/收盤與落入劇本已自動記錄（${Store.where()} vcup），供每日08:35驗證。
${expired ? '日期已過，本卡自動淡化，只留紀錄對照。' : '過 2026-12-21 本卡自動淡化。'}不改法人選擇權燈號、不是買賣建議，進出仍照今日紀律與停損。</p></section>`;
  }

  async function render(el) {
    el.innerHTML = '<p class="empty">計算市場溫度中…</p>';
    const [bars, raw5m] = await Promise.all([loadDaily(), load5m()]);
    if (S.route !== 'decision') return;
    if (bars.length < 200) { el.innerHTML = '<p class="empty">台指期日 K 不足 200 根，算不出每日決策。</p>'; return }
    // 群益即時報價連上時，用即時價取代最後一根收盤估算溫度/通道（法人與 PCR 仍是盤後）
    const livePx = S.src === 'live' && !S.chain.demo && txSession() === '早盤' ? S.chain.underlying.price : null; // 盤前夜盤價不可當今日收盤判讀
    const useBars = livePx ? bars.map((b, i) => i === bars.length - 1
      ? { ...b, c: livePx, h: Math.max(b.h, livePx), l: Math.min(b.l, livePx) } : b) : bars;
    const { L, comps, temp } = temperature(useBars);
    const tfRecords = await Store.load('tfjudge');
    const tfNow = tfJudge(useBars, raw5m, livePx || L.c);
    // 燈號標籤複製 bias.html judge() 同一計分（只記錄供驗證，不改燈號邏輯）
    const biasArr = S.market?.bias;
    let light = null;
    if (biasArr?.foreign?.length) {
      const fl = biasArr.foreign, dl = biasArr.dealer, nn = fl.length, k = Math.min(5, nn - 1);
      let sc = (fl[nn - 1] > 0 ? 2 : fl[nn - 1] < 0 ? -2 : 0) + (dl[nn - 1] > 0 ? 1 : dl[nn - 1] < 0 ? -1 : 0)
        + (k > 0 ? (fl[nn - 1] - fl[nn - 1 - k] > 0 ? 1 : fl[nn - 1] - fl[nn - 1 - k] < 0 ? -1 : 0) : 0);
      light = sc >= 4 ? '強烈偏多' : sc >= 2 ? '偏多' : sc <= -4 ? '強烈偏空' : sc <= -2 ? '偏空' : '分歧／震盪';
    }
    // 判斷紀錄缺日回補：沒開頁就沒紀錄（如12/21），用當日以前K棒同規則重算並標回補，不冒充當日即時紀錄
    for (const b of bars.slice(-7, -1)) {
      if (tfRecords.some(r => r.date === b.t)) continue;
      const cut = bars.filter(x => x.t <= b.t);
      const m5 = (raw5m || []).filter(x => x[0] * 60000 <= Date.parse(b.t + 'T23:59:59+08:00'));
      const j = tfJudge(cut, m5, b.c);
      if (j) tfRecords.push({ date: b.t, px: b.c, short: j.rows[0]?.bias || '中性',
        mid: j.rows[1]?.bias || '中性', long: j.rows[2]?.bias || '中性', scen: j.scen,
        light: null, temp: null, backfill: true });
    }
    tfRecords.sort((a, b) => a.date < b.date ? -1 : 1);
    if (tfNow) {
      const rec = { date: tfNow.date, px: tfNow.px,
        short: tfNow.rows[0]?.bias || '中性', mid: tfNow.rows[1]?.bias || '中性',
        long: tfNow.rows[2]?.bias || '中性', scen: tfNow.scen, light, temp };
      const ex = tfRecords.find(r => r.date === tfNow.date);
      if (ex) Object.assign(ex, rec); else tfRecords.push(rec);
      Store.save('tfjudge', tfRecords.slice(-365));
    }
    const [bt, bs] = band(temp);
    const hot = comps.filter(c => c.score >= 75), cold = comps.filter(c => c.score <= 25);
    const decision = `溫度 ${temp.toFixed(0)}（${bt}）：${bs}。`
      + (hot.length ? `偏熱分項：${hot.map(c => c.name).join('、')}。` : '')
      + (cold.length ? `偏冷分項：${cold.map(c => c.name).join('、')}。` : '')
      + '先看紀律與計畫處置，再決定要不要動作。';
    el.innerHTML = `<section class="hero"><h1>每日決策：${bt}（溫度 ${temp.toFixed(0)}）</h1>
<p>${decision}</p>
<p class="muted">台指期${livePx ? `即時價 ${n(livePx)}（群益，溫度以即時價估算）` : `日 K ${L.t} 收 ${n(L.c)}（盤後，後端/群益連上後改用即時價估算）`}；法人與 PCR 為盤後資料。溫度是把本站六個指標加權成一個數字，公式公開在下面，不是黑箱、也不是買賣建議，不改法人選擇權燈號。回測提醒（2026-12-20）：法人/PCR 百分位只有約 260 天、單一行情段，分段檢驗方向不穩，溫度當狀態彙整看、不要當預測分數。</p></section>
${tfJudgeCard(useBars, raw5m, livePx || L.c, tfRecords)}
${vcupCard(useBars, livePx || L.c, !!livePx)}
${foreignFutCard(useBars)}
${scenarioBoard(useBars, livePx || L.c)}
${volMtfCard(useBars, raw5m)}
${consolCard(useBars, livePx || L.c)}
${tempBucketCard(useBars, temp)}
${monthlyBiasCard(useBars)}
<section class="sec"><h2>市場溫度 ${temp.toFixed(1)} / 100</h2>
<div class="meter" style="height:16px"><i style="width:${temp}%;background:${heatCol(temp)}"></i></div>
<p class="muted">0–30 偏冷・30–45 偏空・45–60 中性拉扯・60–75 偏多・75–100 偏熱。分數高代表偏多/擁擠，不代表該追價。</p>
<div class="sigs">${comps.map(c => `<div class="sig" style="border-top:4px solid ${heatCol(c.score)}">
<div><b>${c.name}</b><span class="bd">權重 ${c.w}%</span></div>
<p><b style="font-size:20px;color:${heatCol(c.score)}">${c.score.toFixed(1)}</b> 分（貢獻 ${(c.w * c.score / 100).toFixed(1)}）</p>
<p>${c.why}</p></div>`).join('')}</div>
<p class="muted">公式：溫度 ＝ Σ（權重 × 分項分數）÷ 100。法人選擇權 30%（外資/自營商百分位 2:1）、50/200 趨勢 20%、雲帶 15%、KD 15%、通道位置 10%、PCR 百分位 10%。</p></section>
<section class="sec" id="opflow"><h2>盤中 OP 籌碼流（估算）</h2><p class="muted">載入中…</p></section>
${capitalCard(livePx || L.c)}
<div class="cols"><div>${disciplineCard()}</div>
<section class="sec" id="disp"><h2>計畫與持倉處置</h2><p class="muted">載入中…</p></section></div>`;
    el.querySelector('#discPlus').onclick = () => { disc.count++; sv('txo.discipline.v1', disc); render(el) };
    el.querySelector('#discMinus').onclick = () => { disc.count = Math.max(0, disc.count - 1); sv('txo.discipline.v1', disc); render(el) };
    el.querySelector('#discForm').onsubmit = e => {
      e.preventDefault();
      disc = { ...disc, maxTrades: Math.max(0, +$('discMax').value || 0), maxLoss: Math.max(0, +$('discLoss').value || 0), flatTime: $('discFlat').value || '13:20' };
      sv('txo.discipline.v1', disc); toast('紀律規則已儲存'); render(el);
    };
    const capF = el.querySelector('#capForm');
    if (capF) capF.onsubmit = e => {
      e.preventDefault();
      const gv = id => +$(id).value || 0;
      cap = { total: Math.max(0, gv('capTotal')), aPx: gv('capAPx'), aPct: gv('capAPct'),
              bPx: gv('capBPx'), bPct: gv('capBPct'), cPx: gv('capCPx'), cPct: gv('capCPct'),
              usedA: Math.max(0, gv('capUsedA')), usedB: Math.max(0, gv('capUsedB')), usedC: Math.max(0, gv('capUsedC')) };
      cap.dyn = 0; sv('txo.capital.v1', cap); toast('銀彈分級已儲存'); render(el);
    };
    disposition(el);
    opAt = Date.now(); opflow(el, useBars, temp);
    el._opBars = useBars; el._opTemp = temp;
  }
  P.decision = { render, tick: el => {
    if (el.querySelector('#disp')) disposition(el);
    if (el._opBars && Date.now() - opAt > 10000) { opAt = Date.now(); opflow(el, el._opBars, el._opTemp) }
  } };
  X['page-decision'] = ['每日決策怎麼看', '<ul><li><b>市場溫度</b>：把法人選擇權偏向、50/200 日線、雲帶、KD、通道位置、PCR 六個指標，依頁面上公開的權重加權成 0–100。分數高是偏多/擁擠，不是叫你追價。</li><li><b>熱力圖</b>：每個分項一張卡，顏色越紅越熱、越綠越冷，先看互相矛盾的分項（例如法人很熱但價格在雲帶下方）。</li><li><b>劇本看板</b>：地獄列車直下／W 底反彈／右肩成形再跌／ABC 攻目標帶四套劇本，每套有觸發價、失效價、目標與目前狀態（進行中／待觸發／已失效），依現價自動判定。劇本可以很多套、紀律只能一套；失效就切換、不硬凹。</li><li><b>量價確認/多週期</b>：上市成交金額量比與價量背離、W 底突破量能門檻；60 分 vs 日線 KD/MACD/布林/型態衝突判讀，短線與中線劇本分開看。</li><li><b>今日紀律</b>：自己設定單日交易次數、單筆虧損上限與檢視/平倉時間，下單後按「記一筆」，超限會跳提醒。</li><li><b>計畫與持倉處置</b>：彙整你在交易計畫與模擬單的部位，依現價提示觸停損、達停利或獲利了結。</li><li><b>盤中 OP 籌碼流（估算）</b>：接上群益 API 後，後端用快照成交量增量分內外盤，累積買/賣 Call/Put（BC/SC/BP/SP）淨流與 C−P 淨多空；是近似估算、不是逐筆，也不是付費指標。強關/弱關是近 20 日波段的費氏 0.618/0.382 自動計算。</li><li><b>週一劇本價位（2026-12-21專用）</b>：@ven50353的39,361/39,659/39,880/39,956/40,000五價位，現價自動對照落入哪個劇本，過期自動淡化，實際走勢記錄驗證。</li><li><b>BC/SC/BP/SP 四象限＋賣方牆</b>：BC買Call賭漲、SC賣Call壓上方、BP買Put賭跌、SP賣Put撐下方；BC+SP偏多、SC+BP偏空、BC+BP買方主導波動放大、SC+SP賣方主導區間盤整。逐履約價賣方量最大前3名是SC壓力牆/SP支撐牆，接近牆警示、翻象限提醒，每日記錄隔日驗證。</li><li><b>紫線 OP 籌碼突破（自家版）</b>：紫線是本站 C−P 累積淨流正規化（預設1萬元=1紫點），淺綠門檻是開盤前30分鐘高低±100紫點；突破偏多、跌破偏空、門檻間不動作，背離跳警示。原作者公式保密，這是自家定義、待驗證。</li><li>這頁只是把狀態與紀律放在一起，不改法人選擇權燈號，也不是買賣建議。</li></ul>'];
})();
