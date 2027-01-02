/* 外圍指標：富台指、摩台指、台股 VIX、美國 VIX 與 VIX 期貨、台指期日盤/夜盤
   ＋ VIX 頂部/底部訊號警示（資料 data/global.json，產生器 build_global.py）
   盤中更新（2026-12-21）：每 60 秒重抓 global.json（分鐘快取桶）；
   美國 VIX 前端直抓 TradingView 延遲行情 CBOE:VIX 覆蓋顯示；
   台股 VIX 抓後端 /api/indices tw_vix（群益即時或 TXO 價平 IV 自算近似明標）。
   盤中判讀/百分位每 15 秒用盤中值即時估算並明標估算；官方收盤/百分位保留對照，
   台股自算近似越過門檻只標待官方收盤確認，不假裝官方訊號成立。 */
const Global = (() => {
  let D = null, loading = false, timer = null;
  const live = { tw: null, us: null, taiex: null, ftse: null, msci: null };  // {value, chg, chg_pct, at, source, approx}
  const hhmmss = () => new Date().toLocaleTimeString('zh-TW', { hour12: false });
  async function loadGlobal() {
    try { D = await getJSON('data/global.json?t=' + Math.floor(Date.now() / 60000), 8000) }
    catch (e) { if (!D) D = { err: true } }
  }
  async function loadUsVix() {
    try {
      const r = await fetch('https://scanner.tradingview.com/global/scan', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ symbols: { tickers: ['CBOE:VIX'], query: { types: [] } },
          columns: ['name', 'close', 'change', 'change_abs'] }) });
      const row = (await r.json())?.data?.[0]?.d;
      if (row && row[1] > 0) live.us = { value: row[1], chg_pct: row[2], chg: row[3],
        at: hhmmss(), source: 'TradingView 延遲行情', approx: false };
    } catch (e) { /* 抓不到保留官方收盤並標日期，不假裝 */ }
  }
  async function loadTwVix() {
    const base = typeof apiBase === 'function' ? apiBase() : '';
    if (!base && S.src !== 'live' && S.src !== 'relay') return;
    try {
      const j = base ? await getJSON(base + '/api/indices', 6000) : null;
      const tx2 = j?.items?.taiex;
      if (tx2?.live && tx2.price > 0) live.taiex = { price: tx2.price, chg: tx2.chg, pct: tx2.pct,
        vol: tx2.vol, updated: tx2.updated, stale: !!tx2.stale, source: tx2.source || '群益即時' };
      const it = j?.items?.tw_vix;
      if (it?.live && it.price > 0) live.tw = { value: it.price,
        chg: it.ref ? it.price - it.ref : null,
        chg_pct: it.ref ? (it.price - it.ref) / it.ref * 100 : null,
        at: (it.updated || '').slice(11, 19) || hhmmss(),
        source: it.source || '群益即時', approx: !!it.approx, stale: !!it.stale };
      for (const k of ['ftse', 'msci']) { const q = j?.items?.[k];
        if (q?.live && q.price > 0) live[k] = { price: q.price, chg: q.chg, pct: q.pct, vol: q.vol,
          date: (q.updated || '').slice(0, 16).replace('T', ' '), source: q.source || '群益即時' }; }
    } catch (e) { /* 後端未連上改讀中繼，見下方 */ }
    const relayFresh = window.__relay?.at && Date.now() - Date.parse(window.__relay.at) <= 15 * 60 * 1000;
    if (!live.tw && relayFresh) { const q = window.__relay.indices?.items?.tw_vix;
      if (q?.live && q.price > 0) live.tw = { value: q.price, chg: q.ref ? q.price - q.ref : null,
        chg_pct: q.ref ? (q.price - q.ref) / q.ref * 100 : null,
        at: (window.__relay.at || '').slice(11, 19), source: '中繼資料（延遲約數分鐘）', approx: !!q.approx, stale: !!q.stale }; }
    if ((!live.ftse || !live.msci) && relayFresh) { const r = window.__relay;
      for (const k of ['ftse', 'msci']) { const q = r?.indices?.items?.[k];
        if (!live[k] && q?.price > 0) live[k] = { price: q.price, chg: q.chg, pct: q.pct, vol: q.vol,
          date: (r.at || '').slice(0, 16).replace('T', ' '), source: '中繼資料（群益真報價延遲約數分鐘）' }; } }
  }
  async function refresh() {
    if (loading) return;
    loading = true;
    await Promise.allSettled([loadGlobal(), loadUsVix(), loadTwVix()]);
    loading = false;
    if (['overview', 'ext', 'vix'].includes(S.route)) renderAll(true);
  }
  function load() {
    if (!timer) { timer = setInterval(refresh, 15000); refresh(); }
  }
  const pctTxt = v => v == null ? '–' : s(v, 2) + '%';
  const sigCls = k => k === 'bottom' ? 'sig-bottom' : k === 'top' ? 'sig-top'
    : k === 'bottom_watch' ? 'sig-bwatch' : 'sig-twatch';

  // 盤中百分位估算：優先用產生器每 5 百分位錨點插值；舊 global.json 無錨點時
  // 用 10 百分位門檻、官方收盤值與其百分位、90 百分位門檻三點插值/外推。
  function estimatePctile(v, value) {
    if (!v?.ok || !(value > 0)) return null;
    let a = Array.isArray(v.pctile_anchors) && v.pctile_anchors.length >= 2
      ? v.pctile_anchors.filter(x => x && x.v > 0 && x.p >= 0 && x.p <= 100)
      : [{ p: 10, v: v.lo_thr }, { p: v.pctile, v: v.value }, { p: 90, v: v.hi_thr }]
          .filter(x => x.v > 0 && x.p >= 0 && x.p <= 100);
    a = a.sort((x, y) => x.v - y.v || x.p - y.p)
      .filter((x, i, arr) => i === 0 || x.v > arr[i - 1].v);
    if (a.length < 2) return null;
    const seg = value <= a[0].v ? [a[0], a[1]]
      : value >= a.at(-1).v ? [a.at(-2), a.at(-1)]
      : a.slice(0, -1).map((x, i) => [x, a[i + 1]]).find(([x, y]) => value >= x.v && value <= y.v);
    if (!seg || seg[1].v === seg[0].v) return null;
    const pct = seg[0].p + (Math.log(value) - Math.log(seg[0].v)) / (Math.log(seg[1].v) - Math.log(seg[0].v)) * (seg[1].p - seg[0].p); // VIX 分布偏斜，對數插值較合理
    return Math.max(0, Math.min(100, pct));
  }
  const zoneOf = (label, value) => label.includes('台股')
    ? value >= 35 ? '35 以上恐慌偏高區' : value >= 22 ? '偏高區（22–35）'
      : value >= 15 ? '正常區（15–22）' : '平靜區（15 以下）'
    : value >= 30 ? '30 以上恐慌偏高區' : value >= 20 ? '偏高區（20–30）'
      : value >= 13 ? '正常區（13–20）' : '平靜區（13 以下）';
  function liveReading(label, v, lv) {
    if (!v?.ok || !lv) return null;
    const pct = estimatePctile(v, lv.value);
    const distHi = v.hi_thr - lv.value, distLo = lv.value - v.lo_thr;
    const diff = lv.value - v.value;
    let kind = 'none', name = '目前沒有頂/底訊號';
    if (pct != null && pct >= 90) {
      kind = lv.approx ? 'bottom_watch' : 'bottom';
      name = lv.approx ? '盤中近似已越過 90 百分位門檻（待官方收盤確認）'
        : '盤中底部機會訊號（恐慌極端）';
    } else if (pct != null && pct <= 10) {
      kind = lv.approx ? 'top_watch' : 'top';
      name = lv.approx ? '盤中近似已跌破 10 百分位門檻（待官方收盤確認）'
        : '盤中頂部風險訊號（過度樂觀）';
    } else if (lv.value >= v.hi_abs) {
      kind = 'bottom_watch'; name = '恐慌偏高（底部觀察）';
    } else if (lv.value <= v.lo_abs) {
      kind = 'top_watch'; name = '過度樂觀（頂部觀察）';
    }
    const hiTxt = distHi > 0 ? `距 90 百分位門檻 ${n(v.hi_thr, 1)} 還差 ${n(distHi, 1)}`
      : `已越過 90 百分位門檻 ${n(v.hi_thr, 1)} 共 ${n(-distHi, 1)}`;
    const loTxt = distLo > 0 ? `距 10 百分位門檻 ${n(v.lo_thr, 1)} 還差 ${n(distLo, 1)}`
      : `已跌破 10 百分位門檻 ${n(v.lo_thr, 1)} 共 ${n(-distLo, 1)}`;
    const absTxt = lv.value >= v.hi_abs
      ? `高出恐慌線 ${n(v.hi_abs)} 共 ${n(lv.value - v.hi_abs, 1)}`
      : lv.value <= v.lo_abs ? `低於平靜線 ${n(v.lo_abs)} 共 ${n(v.lo_abs - lv.value, 1)}`
      : `距恐慌線 ${n(v.hi_abs)} 還差 ${n(v.hi_abs - lv.value, 1)}`;
    const why = `盤中${lv.approx ? '近似' : ''}值 ${n(lv.value, 2)}（${esc(lv.at)} 更新，每 15 秒刷新）：目前在${zoneOf(label, lv.value)}，`
      + `${pct == null ? '盤中百分位暫無法估算' : `盤中${lv.approx ? '近似' : ''}百分位約第 ${n(pct, 0)} 百分位（估算）`}；`
      + `${absTxt}，${hiTxt}，${loTxt}；比官方收盤 ${esc(v.date)} ${n(v.value, 2)} ${diff >= 0 ? '高' : '低'} ${n(Math.abs(diff), 2)}。`
      + (lv.approx ? '自算近似到期近、數值偏高，不可直接比官方 VIX；越過門檻也只算盤中觀察，待官方收盤確認，不假裝官方底部訊號成立。' : '')
      + (v.n < 250 ? `注意：官方歷史只有 ${n(v.n)} 筆（單一行情段），百分位不穩，訊號先打折看。` : '');
    return { pct, kind, name, why, distHi, distLo, diff };
  }

  // VIX 訊號橫幅（總覽與 VIX 頁共用）：盤中整塊即時判讀；無盤中值才顯示官方收盤判讀
  function vixBanner(label, v, lv) {
    if (!v?.ok && !lv) return '';
    const rd = liveReading(label, v, lv);
    const head = lv
      ? `${label} <b>${n(lv.value, 2)}</b>（${lv.approx ? '自算近似・週選價平 IV（到期近、數值偏高，不可直接比官方 VIX）' : esc(lv.source)} ${esc(lv.at)}${lv.stale ? '・⚠ 已停滯' : ''}`
        + `${lv.chg != null ? `，${s(lv.chg, 2)}／${s(lv.chg_pct, 1)}%` : ''}；官方收盤 ${esc(v?.date || '')} ${n(v?.value, 2)}）`
        + (rd?.pct != null ? `・盤中${lv.approx ? '近似' : ''}第 <b>${n(rd.pct, 0)}</b> 百分位（估算，近 ${n(v.n)} 個交易日）` : '')
        + (v?.ok ? `・官方第 ${n(v.pctile, 0)} 百分位（對照）` : '')
      : `${label} <b>${n(v.value, 2)}</b>（官方收盤 ${esc(v.date)}${v.stale || Date.now() - Date.parse(v.date + 'T23:59:59+08:00') > 4 * 864e5 ? '・⚠資料已逾4天、可能停更（假日除外請留意）' : ''}，${s(v.chg, 2)}／${s(v.chg_pct, 1)}%）`
        + `・近 ${n(v.n)} 個交易日第 <b>${n(v.pctile, 0)}</b> 百分位`;
    if (rd) {
      const icon = rd.kind.startsWith('bottom') ? '<span style="color:#35d07f">●</span>' : rd.kind.startsWith('top') ? '<span style="color:#ff5252">●</span>' : '<span style="color:#cbb">●</span>';
      return `<div class="vixalert ${rd.kind === 'none' ? 'sig-none' : sigCls(rd.kind)}" role="alert">
        <b>${icon} ${esc(rd.name)}：${head}</b>
        <span>${rd.why}${v.aux?.length ? '官方日線輔助：' + esc(v.aux.join('、')) + '。' : ''}
        <a href="#ext">看訊號定義與歷史統計 →</a></span></div>`;
    }
    if (v.signal) {
      return `<div class="vixalert ${sigCls(v.signal.kind)}" role="alert">
        <b>${v.signal.kind.startsWith('bottom') ? '<span style="color:#35d07f">●</span>' : '<span style="color:#ff5252">●</span>'} ${esc(v.signal.name)}：${head}</b>
        <span>${esc(v.signal.why)}${v.aux?.length ? '輔助：' + esc(v.aux.join('、')) + '。' : ''}
        <a href="#ext">看訊號定義與歷史統計 →</a></span></div>`;
    }
    return `<div class="vixalert sig-none"><b>${head}</b>
      <span>目前沒有頂/底訊號。底部訊號門檻約 ${n(v.hi_thr, 1)}（還差 ${n(v.dist_hi, 1)}），`
      + `頂部訊號門檻約 ${n(v.lo_thr, 1)}（還差 ${n(v.dist_lo, 1)}）。<a href="#ext">看定義 →</a></span></div>`;
  }
  function ovBanner() {
    load();
    if (!D || D.err) return '';
    return vixBanner('台股 VIX', D.tw_vix, live.tw) + vixBanner('美國 VIX', D.us_vix, live.us);
  }

  const fwdTxt = (v, kind) => {
    const f = kind === 'bottom' ? v.fwd_bottom : v.fwd_top;
    if (!f) return '歷史統計資料不足。';
    if (!f.median && f.median !== 0) return `歷史樣本 ${f.n} 次，太少不做統計（不編數字）。`;
    return `過去訊號觸發 ${f.n} 次，${f.days} 個交易日後${esc(v.fwd_index || '指數')}中位數 ${s(f.median, 2)}%、`
      + `平均 ${s(f.avg, 2)}%、上漲機率 ${n(f.win, 0)}%、最差 ${s(f.worst, 2)}%、最好 ${s(f.best, 2)}%。`;
  };
  function vixCard(label, v, plain, lv) {
    if (!v?.ok) return `<section class="sec"><h2>${label}</h2><p class="muted">資料暫缺（來源未提供或抓取失敗），不顯示假數字。</p></section>`;
    const rd = liveReading(label, v, lv);
    const curPct = rd?.pct ?? v.pctile, distHi = rd?.distHi ?? v.dist_hi, distLo = rd?.distLo ?? v.dist_lo;
    return `<section class="sec"><h2>${label} <span class="${(lv?.chg ?? v.chg) > 0 ? 'warn' : 'g'}">${n(lv?.value ?? v.value, 2)}</span>
      <small class="muted">${lv ? `${lv.approx ? '自算近似（週選價平 IV，到期近偏高、非官方）' : esc(lv.source)} ${esc(lv.at)}${lv.chg != null ? `・${s(lv.chg, 2)}（${s(lv.chg_pct, 1)}%）` : ''}；官方收盤 ${esc(v.date)} ${n(v.value, 2)}` : `官方收盤 ${esc(v.date)}・${s(v.chg, 2)}（${s(v.chg_pct, 1)}%）`}</small></h2>
${vixBanner(label, v, lv)}
<div class="lvgrid">
  <div class="lv ${(rd?.kind || v.signal?.kind || '').startsWith('bottom') ? 'sup' : (rd?.kind || v.signal?.kind) && rd?.kind !== 'none' ? 'res' : 'neck'}">
    <div class="lv-name">${rd ? '盤中目前位置（估算）' : '目前位置'}</div><div class="lv-price">${n(curPct, 0)}<small style="font-size:15px"> 百分位</small></div>
    <div class="lv-basis">${rd ? `${esc(lv.at)} 盤中值 ${n(lv.value, 2)} 估算；官方收盤第 ${n(v.pctile, 0)} 百分位對照；` : ''}近 ${n(v.n)} 個交易日（${esc(v.from)} 起）${v.pctile_all != null ? `；全歷史第 ${n(v.pctile_all, 0)} 百分位` : ''}</div></div>
  <div class="lv sup"><div class="lv-name">底部訊號門檻（90 百分位）</div>
    <div class="lv-price c-sup">${n(v.hi_thr, 1)}</div>
    <div class="lv-basis">${distHi > 0 ? `還差 <b>${n(distHi, 1)}</b>` : `已越過 <b>${n(-distHi, 1)}</b>${lv?.approx ? '（近似，待官方收盤確認）' : ''}`}；或絕對值 ≥ ${v.hi_abs} 先進「恐慌偏高」觀察</div></div>
  <div class="lv res"><div class="lv-name">頂部訊號門檻（10 百分位）</div>
    <div class="lv-price c-res">${n(v.lo_thr, 1)}</div>
    <div class="lv-basis">${distLo > 0 ? `還差 <b>${n(distLo, 1)}</b>` : `已跌破 <b>${n(-distLo, 1)}</b>${lv?.approx ? '（近似，待官方收盤確認）' : ''}`}；或絕對值 ≤ ${v.lo_abs} 先進「過度樂觀」觀察</div></div>
</div>
<p>${plain}</p>
<p class="muted">歷史統計（訊號日後 20 個交易日，門檻只用訊號日以前資料算、無未來函數）：底部訊號後——${fwdTxt(v, 'bottom')}<br>頂部訊號後——${fwdTxt(v, 'top')}</p>
</section>`;
  }
  const quoteCard = (title, q, plain, unit = '') => {
    if (!q?.price) return `<div class="lv"><div class="lv-name">${title}</div>
      <div class="lv-basis">資料暫缺（來源未提供或抓取失敗），不顯示假數字。</div></div>`;
    return `<div class="lv ${q.pct > 0 ? 'res' : q.pct < 0 ? 'sup' : 'neck'}">
      <div class="lv-name">${title}</div>
      <div class="lv-price ${cls(q.pct)}">${n(q.price, q.price < 100 ? 2 : 2)}${unit}</div>
      <div class="lv-dist ${cls(q.pct)}">${q.chg != null ? s(q.chg, 2) + '（' + pctTxt(q.pct) + '）' : pctTxt(q.pct)}</div>
      <div class="lv-basis">${plain}<br><span class="dt2">${q.date ? esc((typeof overseasHoliday === 'function' && overseasHoliday(String(q.date).slice(0, 10)) ? '休市前最後報價（快照日期標 ' + String(q.date).slice(0, 10) + '，該市場休市、非今日盤中）' : (q.source || '').includes('TradingView') ? '抓取 ' + q.date + '（延遲行情）' : (q.source ? q.source + ' ' : '') + q.date)) : ''}${q.vol ? `・成交 ${n(q.vol)} 口` : ''}`
      + `${q.oi ? `・未平倉 ${n(q.oi)} 口` : ''}${q.night_close ? `・夜盤收 ${n(q.night_close, 1)}` : ''}`
      + `${q.pctile != null ? `・自身第 ${n(q.pctile, 0)} 百分位` : ''}`
      + `${title.includes('富台') ? '・漲跌為來源快照值，與②K線以日K收盤差計算可能差幾點' : ''}</span></div></div>`;
  };

  function page(el) {
    load();
    if (!D) { el.innerHTML = '<p class="empty">載入外圍指標中…</p>'; return }
    if (D.err) { el.innerHTML = '<p class="empty">外圍指標資料暫缺（產生器還沒跑出 global.json），其他分頁不受影響。</p>'; return }
    const tx = D.tx;
    const vx = D.vx_fut;
    el.innerHTML = `<section class="hero"><h1>富台・摩台・費半・VIX・夜盤</h1>
<p>外資在海外交易的台股期貨（富台、摩台）、市場恐慌程度（台股 VIX、美國 VIX 與 VIX 期貨），加上台指期日盤/夜盤價差。這些是「隔夜情緒」指標：台股休市時海外先動，隔天開盤常往那個方向跳。</p></section>
<!-- VIX橫幅在下方台股/美國VIX卡內各有一份，這裡不再重複放 ovBanner（2026-12-22檢測：富台VIX兩張重複） -->

<section class="sec"><h2>台指期日盤 / 夜盤 <small class="muted">${tx ? esc(tx.date) + '・' + esc(tx.contract) + ' 合約' : ''}</small></h2>
${tx ? `<div class="lvgrid">
  <div class="lv ${tx.day.chg > 0 ? 'res' : 'sup'}"><div class="lv-name">日盤收盤（08:45–13:45）</div>
    <div class="lv-price ${cls(tx.day.chg)}">${n(tx.day.c)}</div>
    <div class="lv-dist ${cls(tx.day.chg)}">${s(tx.day.chg)} 點</div>
    <div class="lv-basis">高 ${n(tx.day.h)}・低 ${n(tx.day.l)}・成交 ${n(tx.day.v)} 口</div></div>
  ${tx.night && tx.night_date === tx.date ? `<div class="lv ${tx.gap > 0 ? 'res' : 'sup'}"><div class="lv-name">夜盤收盤（${esc(tx.night_date)} 15:00–次日 05:00）</div>
    <div class="lv-price ${cls(tx.gap)}">${n(tx.night.c)}</div>
    <div class="lv-dist ${cls(tx.gap)}">比日盤 ${s(tx.gap)} 點（${s(tx.gap_pct, 2)}%）</div>
    <div class="lv-basis">高 ${n(tx.night.h)}・低 ${n(tx.night.l)}・成交 ${n(tx.night.v)} 口</div></div>`
    : tx.night ? `<div class="lv neck"><div class="lv-name">夜盤資料日期不一致</div>
    <div class="lv-basis">夜盤起始日 ${esc(tx.night_date || '未標')} 與日盤 ${esc(tx.date)} 不同（舊資料或管線未更新），不拿來跟日盤算跳空，避免舊夜盤掛新日期誤判。</div></div>` : ''}
</div>
${tx.night && tx.night_date === tx.date ? `<p>夜盤比日盤${tx.gap > 0 ? '高' : tx.gap < 0 ? '低' : '一樣'} <b class="num">${n(Math.abs(tx.gap || 0))}</b> 點，這就是隔天開盤的跳空壓力：夜盤大漲通常隔天開高，但開高後能不能守住要看現貨與法人燈號，夜盤漲幅太大反而容易開高走低。</p>` : tx.night ? '<p class="muted">夜盤與日盤日期不一致時不判跳空，等管線更新到同一交易日再判。</p>' : ''}`
      : '<p class="muted">日/夜盤資料暫缺。</p>'}
</section>

<section class="sec"><h2>海外台股期貨與費半 <small class="muted">看外資動向與半導體領先指標</small></h2>
<div class="lvgrid">
${quoteCard('富台指（SGX 富時台灣期貨）', live.ftse || D.ftse_tw, '新加坡交易的富時台灣指數期貨，外資避險與布局台股的主要海外工具；台股休市時它先反映外資態度。')}
${quoteCard('摩台指（HKEX MSCI 台灣期貨）', live.msci || D.msci_tw, '港交所的 MSCI 台灣(美元)指數期貨，結算價；夜盤收盤看隔夜外資情緒。')}
${quoteCard('費半（費城半導體指數 SOX）', D.sox, `美國半導體股指數，台積電 ADR、輝達、博通都在裡面。最新一筆${D.sox?.pct != null ? ` ${s(D.sox.pct, 2)}%（單日漲跌，本站只有最新快照、沒有連漲連跌序列，不寫「連跌」）` : ''}：費半大漲的隔天，台股半導體族群通常跟著開高；費半大跌，台積電與半導體權值股容易被拖累。跟燈號對照時只用這個單日數字打折或加分，連續走勢要等序列累積。`)}
</div>
<p class="muted">富台/摩台跟台指期方向不一致時（例如夜盤台指漲、富台跌），隔天開盤容易拉扯，先看誰的成交量大。資料：${esc(D.ftse_tw?.source || 'TradingView 延遲行情')}；${esc(D.msci_tw?.source || '港交所每日報告')}；${esc(D.sox?.source || 'TradingView 延遲行情 NASDAQ:SOX')}。</p></section>

<section class="sec"><h2>各指數期貨 <small class="muted">隔夜情緒・開盤跳空預判（延遲行情）</small></h2>
<div class="lvgrid">${(D.futures || []).map(f => quoteCard(
      `${esc(f.label)}（${esc(f.market)}）`, f.price ? f : null,
      f.note || '期貨幾乎全天交易，台股休市時先反映全球情緒；美股期貨大漲/大跌的隔天，台股開盤通常同方向跳空，科技股權重高時那斯達克期貨影響最大。')).join('')}
</div>
<p class="muted">台指期、富台期、摩台期、VIX 期貨在上方各區。看盤順序建議：先看那斯達克/S&P 期貨方向，再看費半與富台/摩台，最後對照台指期夜盤價差與法人燈號；方向一致時跳空較可信，互相矛盾時開盤容易拉扯。</p></section>

${vixCard('台股 VIX（臺指選擇權波動率指數）', D.tw_vix,
      `目前判讀：台股 VIX ${n(D.tw_vix?.value, 2)}（${esc(D.tw_vix?.date || '')} 官方收盤），近 ${n(D.tw_vix?.n)} 個交易日第 ${n(D.tw_vix?.pctile, 0)} 百分位（樣本只有 ${n(D.tw_vix?.n)} 天、不是近一年，百分位不穩要打折），${D.tw_vix?.signal ? '目前訊號是「' + esc(D.tw_vix.signal.name) + '」' : '目前沒有頂/底訊號'}。一般說明（不是目前狀態）：台股 VIX 是用台指選擇權價格算出的恐慌程度，越高代表大家越怕、權利金越貴；衝到高百分位常對應底部區，壓到低百分位常是高檔過度樂觀，跟燈號對照時看目前訊號那一行，不要拿一般說明當目前位置。`, live.tw)}
${vixCard('美國 VIX（CBOE，標明為美國指標）', D.us_vix,
      `目前判讀：美國 VIX ${n(D.us_vix?.value, 2)}（${esc(D.us_vix?.date || '')}），近 ${n(D.us_vix?.n)} 個交易日第 ${n(D.us_vix?.pctile, 0)} 百分位，${D.us_vix?.signal ? '目前訊號是「' + esc(D.us_vix.signal.name) + '」' : '目前沒有頂/底訊號'}。一般說明：美國 VIX 看美股恐慌，會傳染到台股，急升的隔天台股常開低；百分位用近 5 年算（全歷史含 2008、2020 極端值會失真，卡片有附全歷史百分位）。`, live.us)}
<section class="sec"><h2>美國 VIX 期貨（CBOE VX 近月）</h2>
<div class="lvgrid">${quoteCard('VIX 期貨近月', vx, '期貨價格代表市場預期未來一個月的恐慌程度。')}</div>
${vx?.signal ? `<p>目前期貨比現貨 VIX 貴 <b class="num">${n(vx.signal.premium, 2)}</b> 點（${s(vx.signal.premium_pct, 1)}%）。${esc(vx.signal.note)}</p>` : ''}
<p class="muted">VIX 期貨自身百分位需要歷史累積，產生器每天快照，滿 60 筆後自動計算；在此之前用現貨 VIX 百分位判讀頂/底訊號。資料：${esc(vx?.source || 'TradingView 延遲行情')}。</p></section>

<section class="sec"><h2>VIX 頂部 / 底部訊號定義（白話）</h2>
<ul class="cmp-why">
<li><b>底部機會訊號（綠）</b>：VIX 衝到近 N 個交易日第 90 百分位以上＝恐慌極端，過去常出現在股市底部區附近。絕對值先到高檔（台股 VIX ≥ 35、美國 VIX ≥ 30）但百分位未到 90，先標「恐慌偏高」觀察。</li>
<li><b>頂部風險訊號（紅）</b>：VIX 壓到第 10 百分位以下＝過度樂觀、沒人買避險，過去常是股市高檔風險區。絕對值先到低檔（台股 VIX ≤ 15、美國 VIX ≤ 13）先標「過度樂觀」觀察。</li>
<li><b>輔助條件</b>：VIX 單日急升 ≥ 20%（恐慌升溫）、急降 ≥ 15%（恐慌退潮），會另外標出來。</li>
<li>台股 VIX 歷史由期交所每日收盤累積（期交所只保留最近幾個月，百分位區間會隨累積變長，卡片有寫筆數）；美國 VIX 用近 5 年。</li>
<li><b>重要</b>：訊號是參考、不是買賣建議。VIX 高不代表立刻反彈，恐慌可以維持很久；VIX 低也不代表馬上跌。請跟法人燈號、價格型態一起看。</li>
</ul></section>
<p class="muted">日線資料更新 ${esc((D.updated || '').replace('T', ' ').slice(0, 16))}；VIX 盤中每 15 秒更新（美國 VIX 為 TradingView 延遲行情、台股 VIX 為群益即時或自算近似，橫幅有標來源與時間），盤中判讀與百分位每 15 秒用盤中值估算（台股近似偏高、待官方收盤確認），官方收盤百分位保留對照。台股VIX三個數字口徑不同不可混比：官方收盤（期交所）、盤中自算近似（週選價平IV、偏高）、②K線日K收盤（Yahoo/盤後檔），日期與來源各卡有標。</p>`;
  }
  X['page-ext'] = ['富台・摩台・VIX・夜盤怎麼看', '<ul><li>夜盤價差：台指期夜盤比日盤高/低多少，隔天開盤大概往那邊跳。</li><li>富台、摩台：外資在海外交易的台股期貨，台股休市時先看它們的方向。</li><li>VIX：恐慌指數，衝到歷史高百分位常是底部區、壓到低百分位常是頂部風險，訊號會在總覽跳警示。</li><li>美國 VIX 與 VIX 期貨是美國指標，標明區隔，用來看全球恐慌會不會傳染台股。</li></ul>'];
  P.ext = { render: page };
  return { load, ovBanner, estimatePctile, liveReading, twLive: () => live.tw, taiexLive: () => { load(); return live.taiex }, usLive: () => live.us, vixBanner: () => { load(); return D && !D.err ? vixBanner('台股 VIX', D.tw_vix, live.tw) : '' } };
})();
