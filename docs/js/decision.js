/* ① 每日決策：市場溫度（公式公開）＋指標熱力圖＋紀律規則＋計畫/持倉處置彙整
   靈感來自公開分享的「每日決策儀表板」做法，但溫度公式用本站自己的指標、權重寫明在頁面上，
   不是黑箱分數；不改法人選擇權燈號，也不是買賣建議。 */
(() => {
  const clamp = v => Math.max(0, Math.min(100, v));
  const ld = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v) } catch (e) { return d } };
  const sv = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch (e) {} };
  let cacheD = null, loading = null;
  // 紀律規則與今日計數：存在這台裝置（計數跨日自動歸零）
  let disc = Object.assign({ maxTrades: 2, maxLoss: 20000, flatTime: '13:20', count: 0, date: '' }, ld('txo.discipline.v1', {}));
  if (disc.date !== todayISO()) { disc.count = 0; disc.date = todayISO(); sv('txo.discipline.v1', disc) }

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
  function channelPos(bars) {
    // 優先用使用者在 K 線頁調整過的通道；沒有就用同一個自動算法
    const saved = ld('txo.channel.v1', {});
    const idx = t => { const j = bars.findIndex(b => b.t >= t); return j < 0 ? bars.length - 1 : j };
    let ch = saved.a && saved.b && saved.offset != null ? saved : null;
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
  function temperature(bars) {
    const L = bars[bars.length - 1], ind = indicators(bars), ch = channelPos(bars);
    const bias = S.market?.bias, pcrArr = (S.market?.pcr || []).map(x => x.oi);
    const pf = pctile(bias?.foreign), pd = pctile(bias?.dealer), pp = pctile(pcrArr);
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
    box.innerHTML = `<h2>計畫與持倉處置</h2>
${plans.length ? plans.map(planRow).join('') : '<p class="muted">還沒有交易計畫。<a href="#plan">去寫第一個計畫 →</a>（進場、停損、停利先寫好，盤中照表操課）</p>'}
${open.length ? `<h2 style="margin-top:16px">模擬持倉（${open.length}）</h2>` + open.map(paperRow).join('') : '<p class="muted">沒有持有中的模擬單。<a href="#paper">模擬單驗證 →</a></p>'}`;
  }

  async function render(el) {
    el.innerHTML = '<p class="empty">計算市場溫度中…</p>';
    const bars = await loadDaily();
    if (S.route !== 'decision') return;
    if (bars.length < 200) { el.innerHTML = '<p class="empty">台指期日 K 不足 200 根，算不出每日決策。</p>'; return }
    // 群益即時報價連上時，用即時價取代最後一根收盤估算溫度/通道（法人與 PCR 仍是盤後）
    const livePx = S.src === 'live' && !S.chain.demo ? S.chain.underlying.price : null;
    const useBars = livePx ? bars.map((b, i) => i === bars.length - 1
      ? { ...b, c: livePx, h: Math.max(b.h, livePx), l: Math.min(b.l, livePx) } : b) : bars;
    const { L, comps, temp } = temperature(useBars);
    const [bt, bs] = band(temp);
    const hot = comps.filter(c => c.score >= 75), cold = comps.filter(c => c.score <= 25);
    const decision = `溫度 ${temp.toFixed(0)}（${bt}）：${bs}。`
      + (hot.length ? `偏熱分項：${hot.map(c => c.name).join('、')}。` : '')
      + (cold.length ? `偏冷分項：${cold.map(c => c.name).join('、')}。` : '')
      + '先看紀律與計畫處置，再決定要不要動作。';
    el.innerHTML = `<section class="hero"><h1>每日決策：${bt}（溫度 ${temp.toFixed(0)}）</h1>
<p>${decision}</p>
<p class="muted">台指期${livePx ? `即時價 ${n(livePx)}（群益，溫度以即時價估算）` : `日 K ${L.t} 收 ${n(L.c)}（盤後，後端/群益連上後改用即時價估算）`}；法人與 PCR 為盤後資料。溫度是把本站六個指標加權成一個數字，公式公開在下面，不是黑箱、也不是買賣建議，不改法人選擇權燈號。回測提醒（2026-12-20）：法人/PCR 百分位只有約 260 天、單一行情段，分段檢驗方向不穩，溫度當狀態彙整看、不要當預測分數。</p></section>
<section class="sec"><h2>市場溫度 ${temp.toFixed(1)} / 100</h2>
<div class="meter" style="height:16px"><i style="width:${temp}%;background:${heatCol(temp)}"></i></div>
<p class="muted">0–30 偏冷・30–45 偏空・45–60 中性拉扯・60–75 偏多・75–100 偏熱。分數高代表偏多/擁擠，不代表該追價。</p>
<div class="sigs">${comps.map(c => `<div class="sig" style="border-top:4px solid ${heatCol(c.score)}">
<div><b>${c.name}</b><span class="bd">權重 ${c.w}%</span></div>
<p><b style="font-size:20px;color:${heatCol(c.score)}">${c.score.toFixed(1)}</b> 分（貢獻 ${(c.w * c.score / 100).toFixed(1)}）</p>
<p>${c.why}</p></div>`).join('')}</div>
<p class="muted">公式：溫度 ＝ Σ（權重 × 分項分數）÷ 100。法人選擇權 30%（外資/自營商百分位 2:1）、50/200 趨勢 20%、雲帶 15%、KD 15%、通道位置 10%、PCR 百分位 10%。</p></section>
<div class="cols"><div>${disciplineCard()}</div>
<section class="sec" id="disp"><h2>計畫與持倉處置</h2><p class="muted">載入中…</p></section></div>`;
    el.querySelector('#discPlus').onclick = () => { disc.count++; sv('txo.discipline.v1', disc); render(el) };
    el.querySelector('#discMinus').onclick = () => { disc.count = Math.max(0, disc.count - 1); sv('txo.discipline.v1', disc); render(el) };
    el.querySelector('#discForm').onsubmit = e => {
      e.preventDefault();
      disc = { ...disc, maxTrades: Math.max(0, +$('discMax').value || 0), maxLoss: Math.max(0, +$('discLoss').value || 0), flatTime: $('discFlat').value || '13:20' };
      sv('txo.discipline.v1', disc); toast('紀律規則已儲存'); render(el);
    };
    disposition(el);
  }
  P.decision = { render, tick: el => { if (el.querySelector('#disp')) disposition(el) } };
  X['page-decision'] = ['每日決策怎麼看', '<ul><li><b>市場溫度</b>：把法人選擇權偏向、50/200 日線、雲帶、KD、通道位置、PCR 六個指標，依頁面上公開的權重加權成 0–100。分數高是偏多/擁擠，不是叫你追價。</li><li><b>熱力圖</b>：每個分項一張卡，顏色越紅越熱、越綠越冷，先看互相矛盾的分項（例如法人很熱但價格在雲帶下方）。</li><li><b>今日紀律</b>：自己設定單日交易次數、單筆虧損上限與檢視/平倉時間，下單後按「記一筆」，超限會跳提醒。</li><li><b>計畫與持倉處置</b>：彙整你在交易計畫與模擬單的部位，依現價提示觸停損、達停利或獲利了結。</li><li>這頁只是把狀態與紀律放在一起，不改法人選擇權燈號，也不是買賣建議。</li></ul>'];
})();
