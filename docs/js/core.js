/* 共用：狀態、格式、連線、儲存、對話框、路由、圖表小工具 */
const $ = id => document.getElementById(id);
const S = {
  chain: null, market: null, account: null, src: null, mode: 'demo', err: 0,
  openK: null, expanded: false, prev: {}, route: 'overview', lastPageTick: 0,
  compact: matchMedia('(max-width:760px)').matches,
  cfg: { api: '', token: '', ms: 1500, range: 0 }, pipe: [], // 資料管線失敗紀錄（不靜默吞錯，頂欄標示）
  beOk: false, noBackend: false, beProbeAt: 0, lastMarketAt: 0, eodAt: 0, beAt: 0, marketFail: 0, marketLoading: false, chainFail: 0, beErr: '', relayAt: 0, relayDataAt: null,
  params: {},
};
try { Object.assign(S.cfg, JSON.parse(localStorage.getItem('txo.cfg') || '{}')) } catch (e) {}
try { const c = localStorage.getItem('txo.compact'); if (c !== null) S.compact = c === '1' } catch (e) {}
try { S.params = JSON.parse(localStorage.getItem('txo.params') || '{}') } catch (e) {}
const save = (k, v) => { try { localStorage.setItem(k, v) } catch (e) {} };
const pipeFail = (name, e) => { const msg = name + '失敗：' + (e?.name === 'AbortError' ? '逾時' : e?.message || e || '未知');
  S.pipe = [...S.pipe.filter(x => !x.startsWith(name)), msg].slice(-4); console.warn('[pipe]', msg); };
const pipeOk = name => { S.pipe = S.pipe.filter(x => !x.startsWith(name)) };
const relayOk = () => { pipeOk('中繼資料'); pipeOk('後端chain'); pipeOk('後端market'); }; // 中繼正常接手時，後端直連失敗是已知狀態（防火牆擋），不跳警告
const directOk = () => { pipeOk('中繼資料'); pipeOk('後端chain'); }; // 手機直連後端成功時，中繼過舊是已知狀態（同步已停），不可還跳「管線：中繼資料失敗」（2026-12-22 17:23實測）

/* ---------- 格式 ---------- */
const n = (v, d = 0) => { if (v == null || isNaN(v)) return '–'; const r = Number(Number(v).toFixed(d)); return (Object.is(r, -0) ? 0 : r).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: true }); }; // -0.001 四捨五入後不可顯示 -0
const s = (v, d = 0) => v == null || isNaN(v) ? '–' : (v > 0 ? '+' : '') + n(v, d);
const cls = v => v == null ? '' : v > 0 ? 'r' : v < 0 ? 'g' : '';
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (v, m) => v == null ? '–' : Math.round(v * (m ?? S.chain?.multiplier ?? 50)).toLocaleString('en-US');
const wan = v => { if (v == null) return '–'; const z = x => Object.is(Number(x), -0) ? '0' : x; return Math.abs(v) >= 1e8 ? z((v / 1e8).toFixed(2)) + ' 億' : Math.abs(v) >= 1e4 ? z((v / 1e4).toFixed(1)) + ' 萬' : n(v); };
const tickOf = p => p < 10 ? 0.1 : p < 50 ? 0.5 : p < 500 ? 1 : p < 1000 ? 5 : 10;
const roundT = p => { const t = tickOf(p); return +(Math.round(p / t) * t).toFixed(1) };
let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` };
// 台灣休市日（已知假日表，全站共用；實際以期交所/證交所公告為準，2026-12-25檢測新增）
const TW_HOLIDAYS = new Set(['2026-01-01','2026-12-25','2027-01-01','2027-02-26','2027-04-02','2027-09-17','2027-10-08','2028-01-01']);
const twTodayISO = () => new Date(Date.now() + 8 * 36e5).toISOString().slice(0, 10); // 台北日期
const twIsHoliday = iso => TW_HOLIDAYS.has(iso);
const twIsTradingDay = iso => { const dow = new Date(iso + 'T00:00:00Z').getUTCDay();
  return dow > 0 && dow < 6 && !TW_HOLIDAYS.has(iso); };
const twNextTradingDay = fromISO => { let t = Date.parse((fromISO || twTodayISO()) + 'T00:00:00Z');
  do { t += 864e5 } while (!twIsTradingDay(new Date(t).toISOString().slice(0, 10)));
  return new Date(t).toISOString().slice(0, 10); };
const twMD = iso => iso ? (+iso.slice(5, 7)) + '/' + (+iso.slice(8, 10)) : '';
// 今天休市（假日/週末）回「休市・下一交易日 M/D」，交易日回空字串
const twClosedNote = () => { const t = twTodayISO();
  return twIsTradingDay(t) ? '' : `休市・下一交易日 ${twMD(twNextTradingDay(t))}`; };
// 海外市場（SGX/HKEX/美股）聖誕/元旦休市：該日快照不可標盤中（B13）
const overseasHoliday = iso => /-(12-25|01-01)$/.test(iso || '') || [0, 6].includes(new Date((iso || '') + 'T00:00:00').getDay()); // 週末快照同休市：非今日盤中
// 台指期時段（台北時間）：早盤 08:45–13:45、夜盤 15:00–次日05:00；空檔標上一盤已收盤；休市日標休市
const txSession = (when) => {
  const d = new Date((when ? Date.parse(when) : Date.now()) + 8 * 36e5); // 台北時間（無日光節約）
  const mins = d.getUTCHours() * 60 + d.getUTCMinutes(), iso = d.toISOString().slice(0, 10);
  if (!twIsTradingDay(iso)) {
    // 前一交易日夜盤跨到休市日凌晨05:00前仍算夜盤；之後休市，不可寫「早盤08:45開盤」
    const prev = new Date(Date.parse(iso + 'T00:00:00Z') - 864e5).toISOString().slice(0, 10);
    if (mins < 300 && twIsTradingDay(prev)) return '夜盤';
    return '休市';
  }
  if (mins >= 525 && mins < 825) return '早盤';
  if (mins >= 900 || mins < 300) return '夜盤';
  return mins < 525 ? '夜盤已收盤' : '早盤已收盤';
};
// 報價屬於哪一盤：盤後檔用的是日盤結算價，不可拿「現在幾點」去標成夜盤
const quoteSession = c => S.src === 'eod' ? `${(c.data_date || '').slice(5).replace('-', '/')} 日盤收盤`.trim()
  : txSession(S.src === 'live' || S.src === 'relay' ? c.updated : null);
// 平日 15:30 後盤後檔還是舊日期：明講今天的還沒進來
const eodLate = c => { if (S.src !== 'eod' || !c.data_date) return false;
  const d = new Date(Date.now() + 8 * 36e5), day = d.getUTCDay(), m = d.getUTCHours() * 60 + d.getUTCMinutes();
  const iso = d.toISOString().slice(0, 10);
  return day > 0 && day < 6 && !twIsHoliday(iso) && m >= 930 && c.data_date < iso; }; // 休市日盤後檔舊日期是正常的
const P = {};       // 各分頁：P[路由] = { render(el), tick?(el) }

/* ---------- 連線 ---------- */
const apiBase = () => String(S.cfg.api || '').trim().replace(/\/$/, '');
// 使用者電腦的 Tailscale 位址（已寫在 HANDOFF）：手機 localStorage 網址遺失/存錯（如 127.0.0.1）時自動探測備援，
// 連上就自動存回設定，使用者不用手填。tailnet 位址只有自己帳號的裝置連得到，公開也連不進來。
const TAILSCALE_API = 'http://100.68.142.113:8765';
// Tailscale HTTPS（tailscale serve 代理到後端 8765，2026-12-24 啟用）：https 網站只能連 https 後端，GitHub Pages 用這個直連即時資料
const TAILSCALE_HTTPS = 'https://desktop-ndsohjm.taila2cad3.ts.net';
const backendCandidates = () => {
  const out = [], push = b => { if (!out.includes(b)) out.push(b) };
  const cur = apiBase();
  const localPage = /^(127\.|localhost|100\.|192\.168\.|10\.)/.test(location.hostname) || /\.ts\.net$/.test(location.hostname);
  if (localPage) { push(''); if (cur) push(cur); return out; } // 後端供出的頁面同源最優先，不繞域名
  // 2026-12-24 10:28 手機實測：IP 直連通（指數清單即時跳、後端 access log 有手機 /api/indices），
  // 但 ts.net 域名在手機 NXDOMAIN（MagicDNS／私人 DNS 未解析），core 只試域名就永遠停在中繼。
  // 兩條都試、不依賴域名：先 IP（getJSON 帶 targetAddressSpace:'local'），https 域名當備援；自訂設定值優先。
  if (cur && cur !== TAILSCALE_API && cur !== TAILSCALE_HTTPS) push(cur);
  push(TAILSCALE_API); push(TAILSCALE_HTTPS);
  return out;
};
const beErrText = e => !e ? '' : e.name === 'AbortError' ? '逾時（後端沒回應）'
  : /401/.test(e.message || '') ? '密碼不對（HTTP 401）'
  : /403/.test(e.message || '') ? '來源被後端擋（HTTP 403）'
  : /Failed to fetch|NetworkError|Load failed/i.test(e.message || '') ? '連不上（依序檢查：手機 Tailscale 有沒有連上／瀏覽器有沒有允許「區域網路存取」／電腦後端有沒有開）'
  : (e.message || String(e));
// 後端是否該打：有設定後端網址，或已證實同源後端（頁面由後端供出、/api 成功過）。
// 無後端盤後模式（GitHub Pages）只低頻探測同源，失敗不算管線失敗、不每分鐘/每2秒打不存在的 API。
const backendWanted = () => !!apiBase() || S.beOk;
const backendProbeDue = () => backendWanted() || Date.now() - S.beProbeAt > 600000;
const authH = () => S.cfg.token ? { Authorization: 'Bearer ' + S.cfg.token } : {};
async function getJSON(url, ms = 4000) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
  try {
    const base = apiBase(), isBackend = url.startsWith('/api/') || (base && url.startsWith(base + '/api/'));
    const opt = { signal: ctl.signal, headers: isBackend ? authH() : {}, cache: 'no-store' }; // 密碼只送後端，不送 GitHub Pages
    // https 網站連 http 的 Tailscale/區網後端：Chrome「區域網路存取」需標明目標是本機網路，才會跳權限詢問而不是直接當混合內容擋掉（其他瀏覽器忽略此選項）
    if (location.protocol === 'https:' && /^http:\/\//.test(url)) opt.targetAddressSpace = 'local';
    const r = await fetch(url, opt);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    if (!(r.headers.get('content-type') || '').includes('json')) throw new Error('不是 JSON');
    return await r.json();
  } finally { clearTimeout(t) }
}

function norm(c) {
  c.multiplier = c.multiplier || 50; c.step = c.step || 50;
  // 合約標籤順延註記（2026-12-28檢測）：週五週選遇12/25休市順延12/28週一結算，
  // 標籤只寫「12/28 週五週選」會誤讀成星期寫錯；名目星期與到期日實際星期不符就補註。
  if (c.expiry && c.expiry_date && !/順延/.test(c.expiry)) {
    const wd = new Date(c.expiry_date + 'T00:00:00').getDay();
    if (/週五週選/.test(c.expiry) && wd !== 5) c.expiry += '・原週五休市順延';
    else if (/週三週選/.test(c.expiry) && wd !== 3) c.expiry += '・原週三休市順延';
  }
  c.rows.sort((a, b) => b.k - a.k);
  const U = c.underlying?.price;
  if (c.atm == null && U != null) c.atm = c.rows.reduce((m, r) => Math.abs(r.k - U) < Math.abs(m - U) ? r.k : m, c.rows[0].k);
  for (const r of c.rows) for (const sd of ['c', 'p']) {
    const o = r[sd] || (r[sd] = {});
    if (o.px != null && o.chg != null && o.ref == null) o.ref = +(o.px - o.chg).toFixed(1);
  }
  return c;
}
function seedTrends(c) {
  for (const r of c.rows) for (const sd of ['c', 'p']) {
    const o = r[sd]; if (o.trend || o.px == null) continue;
    const end = o.px, start = Math.max(0.1, o.ref ?? end * .5); o.trend = [];
    for (let i = 0; i < 30; i++) { const t = i / 29; o.trend.push(Math.max(0.1, start + (end - start) * t + (rnd() - .5) * Math.abs(end - start) * .18)) }
    o.trend[29] = end;
  }
}
// 示範合約的到期日：今天以後最近的週三
function demoExpiry(c) {
  const d = new Date(); d.setHours(0, 0, 0, 0);
  while (d.getDay() !== 3) d.setDate(d.getDate() + 1);
  c.expiry_date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  c.expiry = `${d.getMonth() + 1}/${d.getDate()} 週選（示範）`;
}

function simTick() {
  const c = S.chain, dU = Math.round((rnd() - .5) * 26);
  c.underlying.price += dU; c.underlying.change = (c.underlying.change || 0) + dU;
  const U = c.underlying.price;
  for (const r of c.rows) for (const sd of ['c', 'p']) {
    const o = r[sd]; let d = 1 / (1 + Math.exp(-(U - r.k) / 180)); if (sd === 'p') d -= 1;
    const base = o.px ?? (o.bid + o.ask) / 2, mv = d * dU + (rnd() - .5) * tickOf(base) * 1.2;
    if (o.bid != null && o.ask != null) { const sp = o.ask - o.bid; o.bid = roundT(Math.max(0.1, o.bid + mv)); o.ask = roundT(Math.max(o.bid + tickOf(o.bid), o.bid + sp)) }
    if (o.px != null) {
      o.px = roundT(Math.max(0.1, o.px + mv));
      if (o.ref) { o.chg = +(o.px - o.ref).toFixed(1); o.pct = +(o.chg / o.ref * 100).toFixed(1) }
      (o.trend = o.trend || []).push(o.px); if (o.trend.length > 40) o.trend.shift();
      if (rnd() < .4 && o.vol != null) {
        const q = 1 + Math.floor(rnd() * rnd() * Math.max(3, o.vol / 300));
        const sg = rnd() < (sd === 'c' ? (dU >= 0 ? .62 : .42) : (dU <= 0 ? .62 : .42)) ? 1 : -1;
        o.vol += q; if (o.net != null) o.net += sg * q; if (o.cum != null) o.cum += sg * q;
      }
    }
  }
  c.atm = c.rows.reduce((m, r) => Math.abs(r.k - U) < Math.abs(m - U) ? r.k : m, c.rows[0].k);
  c.updated = new Date().toISOString();
}
// 用即時價更新 K 線最後一根（示範：改最後一根；真實：今天的 K 棒）
function liveBar() {
  const k = S.market?.kline, U = S.chain?.underlying?.price; if (!k?.length || U == null) return;
  if (S.chain.demo || (S.src !== 'live' && S.src !== 'relay')) return;   // 示範／盤後報價不要畫進 K 線（中繼是真報價只是延遲，可畫）
  let b = k[k.length - 1];
  if (S.market?.flags?.kline === 'taifex' && b.d < todayISO()) { b = { d: todayISO(), o: U, h: U, l: U, c: U, v: 0, live: true }; k.push(b) }
  b.c = U; b.h = Math.max(b.h, U); b.l = Math.min(b.l, U);
}

async function loadMarket() {
  if (S.marketLoading) return; // 每分鐘排程/切頁/連線可能同時觸發，重疊抓取經Tailscale易逾時
  S.marketLoading = true;
  try { await loadMarketInner(); } finally { S.marketLoading = false; }
}
async function loadMarketInner() {
  S.lastMarketAt = Date.now();
  let gotLive = false;
  if (backendProbeDue()) {
    S.beProbeAt = Date.now();
    // market 是120KB級盤後籌碼包、每分鐘才抓一次：逾時放寬15秒，單次逾時先自動重試一次
    for (let attempt = 0; attempt < 2 && !gotLive; attempt++) {
      try { const mk = await getJSON(apiBase() + '/api/market', 15000); if (!mk || typeof mk !== 'object' || !Object.keys(mk).length) throw new Error('market 回傳空資料'); S.market = mk; S.market.live = true; S.beOk = true; S.noBackend = false; S.marketFail = 0; pipeOk('後端market'); gotLive = true }
      catch (e) {
        if (!backendWanted()) { S.noBackend = true; pipeOk('後端market'); break; } // 無後端盤後模式：正常退回，不誤報
        if (attempt === 0) { await new Promise(r => setTimeout(r, 1200)); continue; }
        // 連續2輪（約2分鐘）都失敗才跳警告；chain還即時跳動時單輪逾時多半是Tailscale瞬斷，不跳假警告
        S.marketFail = (S.marketFail || 0) + 1;
        if (S.marketFail >= 2 && S.src !== 'relay') pipeFail('後端market', e); else pipeOk('後端market');
      }
    }
  }
  if (!gotLive && S.market?.live && backendWanted()) {
    // 後端market暫時逾時：保留上一份即時market，不要被盤後market.json蓋掉變舊資料
    return;
  }
  if (!gotLive) {
    // GitHub Pages：每天由 GitHub Actions 從期交所更新的盤後資料
    try { const mk = await getJSON('data/market.json?t=' + Math.floor(Date.now() / 60000), 8000); if (!mk || typeof mk !== 'object') throw new Error('market.json 空資料'); S.market = mk; S.market.live = false; S.market.eod = true; pipeOk('盤後market') }
    catch (e1) { pipeFail('盤後market', e1); try { const mk = await getJSON('sample_market.json'); if (!mk || typeof mk !== 'object') throw new Error('示範 market 空資料'); S.market = mk; S.market.live = false; pipeFail('market', '改用示範資料') } catch (e2) { pipeFail('示範market', e2) } }
  }
  // 台指 VIX：後端有裝 extras 就用即時累積的資料，沒有就用快照
  if (S.market?.live) {
    try { const v = await getJSON(apiBase() + '/api/vix', 8000); if (v?.vix?.length) { S.market.vix = v.vix; (S.market.flags ||= {}).vix = 'taifex'; pipeOk('VIX') } } catch (e) {}
    if (!S.market.vix?.length) { try { const sm = await getJSON('sample_market.json'); S.market.vix = sm.vix; (S.market.flags ||= {}).vix = sm.flags?.vix; if (S.market.vix?.length) pipeOk('VIX') } catch (e) {} }
    if (!S.market.vix?.length) pipeFail('VIX', '後端與快照都無資料'); else pipeOk('VIX')
    // CB均價/櫃買相對強弱/融資計時器是每日盤後自動資料，後端即時 market 沒有這些欄，要從盤後 market.json 補上，不然CB頁空白
    // 後端即時 market 只有即時欄位；turnover（量價確認/W底量能）、chips、linhou、erge、haruto 等盤後欄位一律從 market.json 補，
    // 只補即時版沒有的欄，不覆蓋即時值。盤後檔10分鐘內重用，不每分鐘重抓。
    try {
      if (!S.eodMarket || Date.now() - (S.eodMarketAt || 0) > 600000) { const fresh = await getJSON('data/market.json?t=' + Math.floor(Date.now() / 600000), 8000); if (fresh && typeof fresh === 'object') { S.eodMarket = fresh; S.eodMarketAt = Date.now() } }
      const eod = S.eodMarket;
      if (eod) {
        const fl = (S.market.flags ||= {});
        for (const k of Object.keys(eod)) {
          if (k === 'source' || k === 'updated' || k === 'flags' || k === 'live' || k === 'eod') continue;
          const cur = S.market[k];
          const empty = cur == null || (Array.isArray(cur) && !cur.length) || (k === 'margin' && !cur?.timer && eod.margin?.timer);
          if (empty && eod[k] != null) { S.market[k] = eod[k]; if (eod.flags?.[k] && !fl[k]) fl[k] = eod.flags[k] }
        }
        if (S.market.cb && !fl.cb) fl.cb = 'tpex+yahoo';
        if (S.market.otc_rs && !fl.otc_rs) fl.otc_rs = 'yahoo-proxy';
      }
      pipeOk('CB盤後') } catch (e) { pipeFail('CB盤後', e) }
  }
}
async function loadAccount() {
  let got = false;
  if (backendWanted()) { try { S.account = await getJSON(apiBase() + '/api/account'); got = true } catch (e) {} }
  if (!got) {
    // 後端未連上：盤後 market.json 沒有帳戶欄位，改用示範帳戶並明標示範，不要整頁空白
    if (S.market?.account) S.account = { ...S.market.account, demo: true, source: '示範資料（後端未連上）' };
    else {
      try { const sm = await getJSON('sample_market.json'); S.account = sm.account ? { ...sm.account, demo: true, source: '示範資料（後端未連上，串上群益後顯示真實帳戶）' } : null }
      catch (e2) { S.account = null }
    }
  }
  return S.account;
}
// 真實帳戶（群益只讀）摘要 HTML：每日決策與我的帳戶共用；憑證問題明示，不假裝讀到
function realAccountHTML(a) {
  if (!a) return '<p class="muted">尚未連上本機後端，讀不到真實帳戶。後端開好、群益連上後自動顯示（只讀，不下單）。</p>';
  if (!a.available) return `<p class="banner">真實帳戶尚未讀到：${esc(a.detail || a.state || '未知狀態')}</p>`;
  const r = a.rights || {}, pos = a.positions || [];
  const use = r.initial_margin && r.equity ? r.initial_margin / r.equity * 100 : null;
  return `<p>帳號 ${esc(a.account_masked || '')}・更新 ${esc((a.updated_at || '').slice(0, 19).replace('T', ' '))}・只讀顯示，資料只在本機</p>
<div class="kpis">
<div class="kpi"><span>權益數</span><b style="font-size:22px">${n(r.equity)}</b><small>帳戶現在值多少</small></div>
<div class="kpi"><span>浮動損益</span><b style="font-size:22px" class="${cls(r.floating_pnl)}">${s(r.floating_pnl)}</b><small>未平倉漲跌</small></div>
<div class="kpi"><span>可用保證金</span><b style="font-size:22px">${n(r.available ?? r.excess_margin)}</b><small>足額可用／超額</small></div>
<div class="kpi"><span>原始保證金</span><b style="font-size:22px">${n(r.initial_margin)}</b><small>${use == null ? '' : '佔權益 ' + n(use, 0) + '%'}${r.maintenance_rate != null ? '・維持率 ' + n(r.maintenance_rate, 1) + '%' : ''}</small></div>
</div>
${pos.length ? `<div class="scroll"><table class="dt"><thead><tr><th>商品</th><th>方向</th><th>口數</th><th>當沖口數</th><th>平均成本</th></tr></thead><tbody>${pos.map(p => `<tr><td class="tl">${esc(p.name)}</td><td>${esc(p.side)}</td><td>${n(p.qty)}</td><td>${n(p.daytrade_qty)}</td><td>${n(p.avg, 1)}</td></tr>`).join('')}</tbody></table></div>`
  : '<p class="muted">目前沒有未平倉部位。</p>'}`;
}

async function fetchBackendChain(attempts = 2, base = null) {
  let lastErr;
  for (let i = 0; i < attempts; i++) {
    try { const c = norm(await getJSON((base ?? apiBase()) + '/api/chain', 15000));
      S.chainFail = 0; S.beErr = ''; pipeOk('後端chain'); return c; }
    catch (e) { lastErr = e; S.beErr = beErrText(e); if (i + 1 < attempts) await new Promise(r => setTimeout(r, 1000)); }
  }
  throw lastErr;
}
// 依序探測候選後端網址（設定值→Tailscale備援）：health 先行（快），通了自動存回設定
async function probeBackendChain() {
  let lastErr;
  for (const base of backendCandidates()) {
    try {
      await getJSON(base + '/api/health', 6000);
      const c = await fetchBackendChain(1, base);
      if (base && base !== apiBase()) { S.cfg.api = base; save('txo.cfg', JSON.stringify(S.cfg)); }
      return c;
    } catch (e) { lastErr = e; S.beErr = beErrText(e); }
  }
  throw lastErr || new Error('無後端候選網址');
}
// multik 指數清單直連成功、但 core 還停在中繼／盤後時，立刻重探 chain 切即時，
// 頂欄與指數清單口徑一致，不再一邊即時一邊中繼（2026-12-24 10:28 實測）。15 秒節流防連打。
let mkProbeAt = 0;
window.__mkDirect = () => {
  if (S.src === 'live' || Date.now() - mkProbeAt < 15000) return;
  mkProbeAt = Date.now();
  probeBackendChain().then(c => {
    S.beOk = true;
    if (c.live !== false) { S.chain = c; S.src = S.mode = 'live'; S.err = 0; directOk(); loadMarket(); renderAll(); }
  }).catch(() => {});
};
// 中繼資料：手機被防火牆擋連不上後端時，Muse 每約2分鐘把後端快照同步到網站 data/relay.json。
// 只在 relay_at 夠新（<15分鐘）才用，誠實標更新時間與延遲，不假裝即時、不顯示示範舊值。
async function fetchRelay() {
  // 改讀 raw 原始檔繞過 GitHub Pages 部署延遲（部署跟不上每2.5分鐘commit，正式站曾落後14分鐘+）；失敗退回網站 data/
  let r;
  try { r = await getJSON('https://raw.githubusercontent.com/Jasonassss/options-bias/main/docs/data/relay.json?t=' + Date.now(), 8000); }
  catch (e) { r = await getJSON('data/relay.json?t=' + Date.now(), 8000); }
  const at = r?.relay_at ? Date.parse(r.relay_at) : NaN;
  if (!r?.chain?.rows?.length || isNaN(at) || Date.now() - at > 15 * 60 * 1000) throw new Error('中繼資料過舊或缺失');
  window.__relay = { indices: r.indices || null, watch: r.watch || [], at: r.relay_at };
  S.relayDataAt = r.relay_at; S.relayAt = Date.now();
  return norm(r.chain);
}
async function connect() {
  // 先用盤後 chain 立即渲染（不等後端/market串行逾時造成整頁空白），後端成功再升級即時
  let rendered = false;
  const renderFirst = () => { if (!rendered && S.chain) { rendered = true; Store.cache = {}; renderAll(true, true); loop(); } };
  const eodP = (async () => {
    try { const eod = norm(await getJSON('data/chain.json?t=' + Math.floor(Date.now() / 60000), 8000));
      pipeOk('盤後chain');
      if (!S.beOk && S.src !== 'relay') { S.chain = eod; S.src = 'eod'; S.mode = backendWanted() ? 'err' : 'eod'; S.eodAt = Date.now(); renderFirst(); }
    } catch (e1) { pipeFail('盤後chain', e1) }
  })();
  const marketP = loadMarket().then(() => { if (rendered) renderAll(); }).catch(() => {});
  // 中繼與後端探測並行：防火牆擋住時後端探測要等逾時，中繼先到先顯示，不讓使用者盯著盤後舊值等
  const relayP = (async () => {
    try {
      const rc = await fetchRelay();
      if (!S.beOk && S.src !== 'live') { S.chain = rc; S.src = S.mode = 'relay'; S.err = 0; relayOk(); renderFirst(); if (rendered) renderAll(); }
      return true;
    } catch (e3) { pipeOk('中繼資料'); return false; } // 中繼同步已停用（使用者2026-12-22），盤前未連後端標盤後即可，不跳管線失敗警告洗版
  })();
  try {
    const c = await probeBackendChain();
    S.chain = c; S.err = 0; S.beOk = true; S.noBackend = false; directOk(); if (c.demo) seedTrends(S.chain);
    if (c.live === false) { S.src = 'eod'; S.mode = 'eod' } else { S.src = S.mode = 'live' }
    renderFirst(); if (rendered) renderAll();
  } catch (e) {
    S.chainFail = (S.chainFail || 0) + 1;
    if (backendWanted()) { if (S.chainFail >= 1 && S.src !== 'relay') pipeFail('後端chain', e); else pipeOk('後端chain'); }
    else { S.noBackend = true; S.beProbeAt = Date.now(); pipeOk('後端chain') }
    if (!(await relayP) && S.src !== 'relay') {
      // 首次中繼抓取失敗（瞬斷/快照剛好過舊）再試一次，不要一次失敗就整頁盤後
      try {
        const rc = await fetchRelay();
        S.chain = rc; S.src = S.mode = 'relay'; S.err = 0; relayOk();
        renderFirst(); if (rendered) renderAll();
      } catch (e3) { pipeOk('中繼資料') }
    }
    await eodP;
    if (S.src === 'relay') { /* 中繼已接手，不退回盤後/示範 */ }
    else if (!S.chain) {
      try { S.chain = norm(await getJSON('sample_chain.json')); demoExpiry(S.chain); seedTrends(S.chain); S.src = 'demo' }
      catch (e2) { $('pg').innerHTML = '<p class="empty">讀不到資料，請用後端網址開啟此頁。</p>'; return }
      S.mode = S.cfg.api ? 'err' : 'demo';
    } else if (S.src === 'eod') S.mode = backendWanted() ? 'err' : 'eod';
    renderFirst();
  }
  marketP.then(() => { if (rendered) renderAll(); });
}
function loop() {
  clearTimeout(S.t);
  S.t = setTimeout(async () => {
    if (!document.hidden) {
      if (S.src === 'demo' && !S.cfg.api) simTick();
      else if (S.src === 'relay') {
        // 中繼模式：每60秒重抓中繼快照＋探測後端，防火牆規則完成就自動切回真即時
        if (Date.now() - (S.relayAt || 0) > 60000) {
          S.relayAt = Date.now();
          try { const c = await probeBackendChain(); S.beOk = true;
            if (c.live !== false) { S.chain = c; S.src = S.mode = 'live'; S.err = 0; directOk(); loadMarket(); }
          } catch (e) {
            try { S.chain = await fetchRelay(); relayOk() } catch (e2) {
              pipeOk('中繼資料'); // 中繼已停用，降級盤後誠實標示即可，不跳管線警告
              // 中繼停更超過15分鐘：不可一直顯示停在舊時刻的「中繼價」，
              // 降級盤後並標日期，等中繼恢復再自動切回（2026-12-22 修停10:27）
              if (Date.now() - Date.parse(S.relayDataAt || 0) > 15 * 60 * 1000) {
                window.__relayStaleAt = (S.relayDataAt || '').slice(11, 19);
                try { S.chain = norm(await getJSON('data/chain.json?t=' + Date.now())); S.src = 'eod'; S.mode = backendWanted() ? 'err' : 'eod'; S.eodAt = Date.now(); }
                catch (e3) { S.mode = 'err'; }
              }
            }
          }
        }
      }
      else if (S.src === 'eod') {
        // 有設後端但目前盤後：每 15 秒試一次後端，群益連上就自動切即時
        if ((S.cfg.api || S.beOk) && Date.now() - (S.beAt || 0) > 15000) {
          S.beAt = Date.now();
          try {
            const c = await probeBackendChain(); S.beOk = true;
            if (c.live !== false) { S.chain = c; S.src = S.mode = 'live'; S.err = 0; directOk(); if (c.demo) seedTrends(c); loadMarket() }
            else S.chain = c;   // 後端在、群益未連上：用後端回的盤後（含狀態說明）
          } catch (e) {}
        }
        // 盤後模式也要每60秒重試中繼：首次抓取失敗不能永遠停在盤後舊值（2026-12-22 使用者實測bug）
        if (!S.beOk && Date.now() - (S.relayTryAt || 0) > 60000) {
          S.relayTryAt = Date.now();
          try { S.chain = await fetchRelay(); S.src = S.mode = 'relay'; S.err = 0; relayOk() } catch (e) { pipeOk('中繼資料') }
        }
        // 長開頁面：盤後 chain 每 10 分鐘重抓（有後端時由上面 15 秒探測更新，不重複抓檔）
        if (!S.beOk && Date.now() - (S.eodAt || 0) > 600000) { S.eodAt = Date.now(); try { S.chain = norm(await getJSON('data/chain.json?t=' + Date.now())); pipeOk('盤後chain') } catch (e) { pipeFail('盤後chain', e) } }
      }
      else if (S.err > 0 && Date.now() - (S.beAt || 0) < 10000) {
        if (S.src === 'demo') simTick(); // 後端剛失敗：10 秒後再試，不每 1.5~2 秒打不存在的 API
      }
      else {
        S.beAt = Date.now();
        try {
          const c = norm(await getJSON(apiBase() + '/api/chain', 15000)); directOk(); S.beOk = true;
          if (S.src === 'live') for (const r of c.rows) for (const sd of ['c', 'p']) {
            const old = S.chain.rows.find(x => x.k === r.k)?.[sd];
            // 本盤走勢只累積真的收到的即時價（不種隨機假線）；第一筆起累積，滿2筆才畫
            if (!r[sd].trend) { r[sd].trend = old?.trend ? old.trend.slice(-39) : []; if (r[sd].px != null) r[sd].trend.push(r[sd].px) }
          }
          if (S.src !== 'live') { S.prev = {}; if (c.demo) seedTrends(c); loadMarket() }
          S.chain = c; S.src = S.mode = 'live'; S.err = 0;
        } catch (e) { S.err++; if (S.err > 2 || S.src === 'demo') S.mode = 'err'; if (S.src === 'demo') simTick() }
      }
      try { liveBar(); Alerts.check(); renderAll(); }
      catch (e) { console.warn('[loop]', e); pipeFail('畫面更新', e) }
    }
    loop();
  }, Math.max(500, +S.cfg.ms || 1500));
}
setInterval(() => { if (!document.hidden) loadMarket() }, 60 * 1000); // 每分鐘重抓market（即時/盤後都更新，CB等盤後欄位跟著換日）

/* ---------- 盤中警示：即時價穿越關鍵位＋均線金叉/死叉（聲音＋畫面，同觸發不重複轟炸） ----------
   價位：動態關鍵價（通道中線，隨行情更新，不寫死）、自動關鍵價位最近壓力/支撐、通道上下軌、
   劇本觸發/失效價。均線交叉：5/20、13/34、20/60、55/89、50/200、87/284 日均線，
   以即時價當今日暫定收盤與昨日均線差比較，盤中翻邊就跳、白話標週期，收盤守住才算確認。
   只在群益即時報價時觸發；穿越才響，同一價位同方向 30 分鐘內不重複，
   且價格離開價位 0.15% 後才重新武裝；同一組均線同方向一天只提醒一次。開關在連線設定。 */
const Alerts = {
  levels: [], at: 0, prev: null, fired: {},
  enabled: () => S.cfg.alerts !== false,
  refreshLevels() {
    if (Date.now() - this.at < 5 * 60 * 1000 && this.levels.length) return;
    const k = S.market?.kline; if (!k?.length) return;
    const bars = k.map(b => ({ t: b.d, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v }));
    const out = [];
    try {
      const pat = window.__txoPattern;
      if (pat && bars.length >= 90) {
        const ind = pat.indicators(bars), auto = pat.autoLevels(ind);
        if (auto?.resistance) out.push({ p: auto.resistance.p, label: `自動壓力（${auto.resistance.label}）` });
        if (auto?.support) out.push({ p: auto.support.p, label: `自動支撐（${auto.support.label}）` });
        const ch = pat.autoChannel(bars), at = pat.channelAt(bars, ch, bars.length - 1);
        out.push({ p: at.upper, label: '通道上軌' }, { p: at.lower, label: '通道下軌' });
        // 動態關鍵價：通道中線（多空分界），隨每日資料更新；使用者在 End Young 頁設的關鍵價優先
        const userKey = +(localStorage.getItem('txo.eyKey') || 0);
        out.push(userKey > 0 ? { p: userKey, label: '自訂關鍵價' }
          : { p: Math.round((at.upper + at.lower) / 2 / 50) * 50, label: '動態關鍵價（通道中線）' });
        const scen = pat.scenarioInfo(bars, S.chain?.underlying?.price);
        for (const sc of scen?.scenarios || []) {
          if (sc.trigger) out.push({ p: sc.trigger, label: `劇本「${sc.name}」觸發` });
          if (sc.invalid) out.push({ p: sc.invalid, label: `劇本「${sc.name}」失效` });
        }
      }
    } catch (e) { pipeFail('警示價位計算', e) }
    if (!out.length) { const px = S.chain?.underlying?.price || bars[bars.length - 1].c;
      out.push({ p: Math.round(px / 100) * 100, label: '動態關鍵價（現價整百）' }); }
    // 太接近的價位合併標籤，避免同一位置響好幾次
    const merged = [];
    for (const lv of out.filter(x => x.p > 0).sort((a, b) => a.p - b.p)) {
      const near = merged.find(x => Math.abs(x.p - lv.p) / lv.p < 0.0015);
      if (near) { if (!near.label.includes(lv.label)) near.label += '／' + lv.label }
      else merged.push({ ...lv });
    }
    this.levels = merged; this.at = Date.now();
  },
  beep(up) {
    try {
      const ctx = this._ctx ||= new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state === 'suspended') ctx.resume();
      [0, 220].forEach((d, i) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.value = up ? 880 + i * 220 : 660 - i * 110;
        g.gain.setValueAtTime(0.18, ctx.currentTime + d / 1000);
        g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + d / 1000 + 0.35);
        o.connect(g).connect(ctx.destination);
        o.start(ctx.currentTime + d / 1000); o.stop(ctx.currentTime + d / 1000 + 0.4);
      });
    } catch (e) {}
  },
  banner(text, up, sound) {
    let el = $('alertBanner');
    if (!el) {
      el = document.createElement('div'); el.id = 'alertBanner';
      el.style.cssText = 'position:fixed;top:calc(8px + env(safe-area-inset-top));left:50%;transform:translateX(-50%);z-index:8;padding:12px 18px;border-radius:12px;font-size:17px;font-weight:700;color:#fff;box-shadow:0 4px 24px rgba(0,0,0,.5);max-width:92vw;text-align:center;cursor:pointer';
      el.onclick = () => el.remove();
      document.body.appendChild(el);
    }
    el.style.background = up ? '#c62828' : '#1b7a43';
    el.textContent = text + '（點一下關閉）';
    clearTimeout(el._t); el._t = setTimeout(() => el.remove(), 12000);
    try { if (Notification?.permission === 'granted') new Notification('options-bias 盤中警示', { body: text, silent: sound === false }) } catch (e) {}
  },
  fire(key, text, up, opts) { // 其他模組（籌碼表等）共用：同 key 30 分鐘不重複；opts.sound=false 靜音只跳訊息
    if (!this.enabled() || S.src !== 'live' || S.chain?.demo) return false;
    if (this.fired[key] && Date.now() - this.fired[key] < 30 * 60 * 1000) return false;
    this.fired[key] = Date.now();
    if (!opts || opts.sound !== false) this.beep(up);
    this.banner(text, up, opts?.sound); toast(text);
    return true;
  },
  maPairs: [ // [短天數, 長天數, 白話週期, 金叉白話, 死叉白話]
    [5, 20, '短線（5日約1週、20日約1個月）', '近1週平均成本站上近1個月，短線轉強跡象', '近1週平均成本跌破近1個月，短線轉弱跡象'],
    [13, 34, '短中線（13日約3週、34日約7週）', '近3週平均成本站上近7週，短中線轉強跡象', '近3週平均成本跌破近7週，短中線轉弱跡象'],
    [20, 60, '中線（20日約1個月、60日約3個月）', '近1個月平均成本站上近3個月，中線轉強跡象', '近1個月平均成本跌破近3個月，中線轉弱跡象'],
    [55, 89, '中長線（55日約11週、89日約18週，高🎡多空/大方向）', '55日多空線站上89日大方向線，中長線轉強跡象', '55日多空線跌破89日大方向線，中長線轉弱跡象'],
    [50, 200, '長線（50日約2.5個月、200日約10個月）', '50日線站上200日線，長線格局轉強跡象', '50日線跌破200日線，長線格局轉弱跡象'],
    [87, 284, '鄭詩翰中期架構（87日約4個月、284日約14個月）', '87MA站上284MA，中期架構轉多跡象', '87MA跌破284MA，中期架構轉空跡象'],
  ],
  checkMaCross(px) {
    const k = S.market?.kline; if (!k?.length || k.length < 285) return;
    const today = todayISO();
    const hist = k.filter(b => b.d < today).map(b => b.c).filter(v => v != null);
    if (hist.length < 284) return;
    const sma = (arr, p) => arr.slice(-p).reduce((a, b) => a + b, 0) / p;
    let firedDay = {}; try { firedDay = JSON.parse(localStorage.getItem('txo.macrossFired') || '{}') } catch (e) {}
    if (firedDay.date !== today) firedDay = { date: today, keys: [] };
    let log = []; try { log = JSON.parse(localStorage.getItem('txo.macrosslog') || '[]') } catch (e) {}
    let changed = false;
    for (const [a, b, period, upTxt, dnTxt] of this.maPairs) {
      const prevDiff = sma(hist, a) - sma(hist, b);
      const now = [...hist, px], diff = sma(now, a) - sma(now, b);
      const up = prevDiff <= 0 && diff > 0, down = prevDiff >= 0 && diff < 0;
      if (!up && !down) continue;
      const key = `${a}/${b}${up ? 'u' : 'd'}`;
      if (firedDay.keys.includes(key)) continue;
      firedDay.keys.push(key); changed = true;
      const text = `⚠ 均線${up ? '金叉' : '死叉'}：${a}日均線${up ? '上穿' : '下穿'}${b}日均線（${period}），現價 ${n(px)}。白話：${up ? upTxt : dnTxt}；盤中暫算，收盤守住才算確認，不要只靠它${up ? '追價' : '做空'}（交叉回測見⑦準確度）`;
      this.beep(up); this.banner(text, up); toast(text);
      log.push({ date: today, time: new Date().toISOString(), pair: `${a}/${b}`, dir: up ? 'golden' : 'death', px, diff: Math.round(diff) });
    }
    if (changed) { save('txo.macrossFired', JSON.stringify(firedDay)); save('txo.macrosslog', JSON.stringify(log.slice(-200))) }
  },
  check() {
    if (!this.enabled() || S.src !== 'live' || S.chain?.demo) { this.prev = null; return }
    const px = S.chain?.underlying?.price; if (px == null) return;
    try { this.checkMaCross(px) } catch (e) { pipeFail('均線交叉提醒', e) }
    this.refreshLevels();
    const prev = this.prev; this.prev = px;
    if (prev == null || prev === px) return;
    for (const lv of this.levels) {
      const up = prev < lv.p && px >= lv.p, down = prev > lv.p && px <= lv.p;
      const key = Math.round(lv.p) + (up ? 'u' : 'd');
      // 價格離開價位 0.15% 後重新武裝
      if (Math.abs(px - lv.p) / lv.p > 0.0015) { delete this.fired[Math.round(lv.p) + 'u']; delete this.fired[Math.round(lv.p) + 'd'] }
      if (!up && !down) continue;
      if (this.fired[key] && Date.now() - this.fired[key] < 30 * 60 * 1000) continue;
      this.fired[key] = Date.now();
      const text = `⚠ 台指期 ${up ? '突破' : '跌破'} ${lv.label} ${n(lv.p)}，現價 ${n(px)}`;
      this.beep(up); this.banner(text, up); toast(text);
    }
  },
};


/* ---------- 交易計畫、模擬單：有後端就存後端（電腦手機同步），沒有就存在這台裝置 ---------- */
const Store = {
  cache: {},
  async load(name) {
    if (this.cache[name]) return this.cache[name];
    let v = null, local = [];
    try { local = JSON.parse(localStorage.getItem('txo.' + name) || '[]') } catch (e) {}
    if (S.src === 'live') { try { v = await getJSON(apiBase() + '/api/store/' + name) } catch (e) {} }
    if (!Array.isArray(v)) v = local;
    else if (Array.isArray(local) && local.length) {
      // 離線建立的資料與後端合併，不消失：以 id/date 為鍵，後端版優先同鍵
      const key = x => x && (x.id ?? x.date ?? JSON.stringify(x));
      const seen = new Set(v.map(key));
      const extra = local.filter(x => !seen.has(key(x)));
      if (extra.length) { v = [...v, ...extra]; this.cache[name] = v; this.save(name, v); return v; }
    }
    return this.cache[name] = v;
  },
  async save(name, items) {
    this.cache[name] = items;
    save('txo.' + name, JSON.stringify(items));
    if (S.src !== 'live') return;
    try {
      const r = await fetch(apiBase() + '/api/store/' + name, { method: 'PUT', headers: { ...authH(), 'Content-Type': 'application/json' }, body: JSON.stringify(items) });
      if (!r.ok) throw 0;
    } catch (e) { toast('沒有同步到後端，先存在這台裝置') }
  },
  where: () => S.src === 'live' ? '存在後端，電腦和手機會同步' : '目前存在這台裝置的瀏覽器裡；接上後端後會改存後端、跨裝置同步',
};

/* ---------- 對話框與提示 ---------- */
let lastFocus = null;
function open(title, html, k) {
  lastFocus = document.activeElement; S.openK = k ?? null;
  $('card').innerHTML = `<button class="x" aria-label="關閉">✕</button><h3>${title}</h3><div id="sbody">${html}</div>`;
  $('sh').classList.add('on'); $('card').querySelector('.x').focus();
}
function close() { $('sh').classList.remove('on'); S.openK = null; lastFocus?.focus?.() }
function toast(t) { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(e._t); e._t = setTimeout(() => e.classList.remove('on'), 2600) }
// 帶 data-x="主題" 的元素，點了顯示白話說明
const X = {};
document.addEventListener('click', e => { const el = e.target.closest('[data-x]'); if (el && X[el.dataset.x]) open(...X[el.dataset.x]) });

/* ---------- 圖表小工具（SVG） ---------- */
const Chart = {
  W: el => Math.max(280, el.clientWidth || 320),
  scale(lo, hi, a, b) { const r = hi - lo || 1; return v => a + (v - lo) / r * (b - a) },
  ticks(lo, hi, n = 4) { const st = Math.pow(10, Math.floor(Math.log10((hi - lo) / n || 1))), m = [1, 2, 5, 10].find(x => (hi - lo) / (st * x) <= n) * st; const out = []; for (let v = Math.ceil(lo / m) * m; v <= hi; v += m) out.push(v); return out },
  // 橫向長條：rows=[{label, v, cls}]
  hbars(rows, { fmt = v => n(v), plain = false } = {}) {
    const mx = Math.max(...rows.map(r => Math.abs(r.v)), 1);
    return `<div class="hb">${rows.map(r => `<div class="hbr"><span class="hl">${r.label}</span><span class="ht"><i class="${r.cls || (r.v >= 0 ? 'pos' : 'neg')}" style="width:${Math.abs(r.v) / mx * 100}%"></i></span><b class="${plain ? '' : cls(r.v)}">${fmt(r.v)}</b></div>`).join('')}</div>`;
  },
};

/* ---------- 路由 ---------- */
const MAIN = [
  ['ov', ['overview', 'decision', 'ext', 'turn', 'edge', 'bias', 'cmp']], ['k', ['kline', 'plan', 'futchip']], ['op', ['tquote', 'vix', 'endday', 'gamma', 'chips']],
  ['sig', ['rank', 'paper', 'rules']], ['acc', ['account']], ['stk', ['stocks']], ['accu', ['accuracy']], ['ey', ['endyoung']], ['cbm', ['cb']],
];
const SUBN = { overview: '總覽', decision: '每日決策', ext: '富台・摩台・VIX・夜盤', turn: '轉折警示', edge: '送分題監控', bias: '法人選擇權多空', cmp: '外資期權・價差對照', kline: 'K 線・成本', plan: '交易計畫', futchip: '期貨籌碼', tquote: 'T 字報價', vix: '波動・恐慌指數', endday: '末日・結算', gamma: 'Gamma 監測', chips: '期權籌・莊家・C／P 曲線', rank: '排行榜', paper: '模擬單驗證', rules: '規則明細', account: '我的帳戶', stocks: '個股・族群熱力圖', accuracy: '準確度／不行清單', endyoung: 'End Young指標（還原版）', cb: 'CB可轉債・鄭詩翰策略' };
function route() {
  if ($('sh').classList.contains('on')) close();
  const h = location.hash.slice(1);
  S.route = SUBN[h] ? h : 'overview';
  const main = MAIN.find(m => m[1].includes(S.route));
  document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', b.dataset.m === main[0]));
  $('sub').innerHTML = (main[1].length > 1 ? main[1].map(r => `<a class="tab${r === S.route ? ' on' : ''}" href="#${r}">${SUBN[r]}</a>`).join('') : `<span class="tab on">${SUBN[S.route]}</span>`)
    + (S.route === 'tquote' ? '<button class="pill" id="expand">・全部展開</button><button class="pill" id="collapse">・全部收起</button><button class="pill" id="guide">新手教學</button>'
      : `<button class="pill" data-x="page-${S.route}">這頁怎麼看</button>`);
  document.body.dataset.route = S.route;
  if (S.route !== 'kline') { try { sessionStorage.removeItem('txo.multik.detail') } catch (e) {} window.__mkCloseDetail && window.__mkCloseDetail(true); }
  $('view').scrollTop = 0;
  const tq = $('tqscroll'); if (tq && S.route === 'tquote') { /* 保留 T 字位置，不強制跳價平 */ }
  renderAll(true,true);
  requestAnimationFrame(() => { document.querySelector('#sub .tab.on')?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
    document.querySelector('#nav button.on')?.scrollIntoView({ inline: 'nearest', block: 'nearest' }); });
}
addEventListener('hashchange', route);
// 重新整理（含自動更新重載）後回到原本區塊；換頁照舊從頂端開始。
// 錨點還原（2026-12-23）：舊版只存絕對捲動位置 y，但②K線等頁內容非同步
// 長高（清單/詳情/Abby/sweet 卡晚注入），同一 y 在高度不同時對到不同區塊，
// 使用者看到「重新整理後畫面變了」。改存「畫面頂端是哪個區塊＋區塊內偏移」，
// 重載後等內容長高再對準同一區塊；找不到錨點才退回絕對位置。燈號未動。
{
  const KEY = 'txo.reloadScroll', box = () => $(S.route === 'tquote' ? 'tqscroll' : 'view');
  const cands = b => [...b.querySelectorAll('#pg > *, section, .hero, [data-collapse-key]')]
    .filter(el => el.offsetHeight > 40 && el.getClientRects().length);
  const keyOf = el => el.id ? 'id:' + el.id
    : el.dataset?.collapseKey ? 'ck:' + el.dataset.collapseKey
    : 'h:' + (el.querySelector('h1,h2,h3,b')?.textContent || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 60);
  const anchorOf = b => {
    const top = b.getBoundingClientRect().top;
    let best = null, below = null;
    for (const el of cands(b)) {
      const r = el.getBoundingClientRect();
      if (r.top <= top + 2 && r.bottom > top + 2) { if (!best || r.height < best.r.height) best = { el, r }; }
      else if (r.top > top + 2 && (!below || r.top < below.r.top)) below = { el, r };
    }
    const hit = best || below;
    return hit ? { ak: keyOf(hit.el), off: Math.max(0, Math.round(top - hit.r.top)) } : {};
  };
  const findAnchor = (b, ak) => cands(b).find(el => keyOf(el) === ak) || null;
  addEventListener('pagehide', () => { try { const b = box(); sessionStorage.setItem(KEY, JSON.stringify({ r: S.route, y: b.scrollTop, ...anchorOf(b), at: Date.now() })) } catch (e) {} });
  let sv = null; try { sv = JSON.parse(sessionStorage.getItem(KEY)); sessionStorage.removeItem(KEY) } catch (e) {}
  if (sv && sv.y > 0 && Date.now() - sv.at < 60000 && performance.getEntriesByType('navigation')[0]?.type === 'reload') {
    let stop = false; const off = () => { stop = true };
    ['wheel', 'touchstart', 'pointerdown', 'keydown', 'hashchange'].forEach(t => addEventListener(t, off, { once: true, passive: true, capture: true }));
    // 內容非同步長高：分次對準同一錨點區塊，高度再變也補；使用者一動就停
    [300, 700, 1200, 2000, 3000, 4500, 6500].forEach((t, i, arr) => setTimeout(() => {
      if (stop || S.route !== sv.r) return;
      const b = box(), el = sv.ak && findAnchor(b, sv.ak);
      if (el) {
        const target = b.scrollTop + (el.getBoundingClientRect().top - b.getBoundingClientRect().top) + (sv.off || 0);
        if (Math.abs(b.scrollTop - target) > 2) b.scrollTop = target;
      } else if (i === arr.length - 1 && Math.abs(b.scrollTop - sv.y) > 2) b.scrollTop = sv.y;
    }, t));
  }
}
$('nav').addEventListener('click', e => { const b = e.target.closest('button'); if (b) location.hash = MAIN.find(m => m[0] === b.dataset.m)[1][0] });


/* 頂欄時間統一台北時間（2026-12-22）：藍行中繼/更新行固定 Asia/Taipei，出國不差小時。綠色最後優化行已依使用者要求移除 */
function tpeParts(ts){const d=new Date(ts);const o={};new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Taipei',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).formatToParts(d).forEach(x=>o[x.type]=x.value);return o;}
function parseTpe(v){if(!v)return Date.now();const t=String(v);return Date.parse(/(Z|[+-]\d{2}:?\d{2})$/.test(t)?t:t.replace(' ','T')+'+08:00');}

function renderBar() {
  if (hasTextSelection()) return; // 選字複製中：頂欄文字也不換，免得選取被洗掉
  const c = S.chain; if (!c) return;
  const b = $('badge'); b.className = 'badge ' + (S.mode === 'live' && c.demo ? 'demo' : S.mode === 'relay' ? 'eod' : S.mode);
  b.textContent = S.mode === 'relay' ? `中繼資料・更新 ${(()=>{const q=tpeParts(parseTpe(S.relayDataAt));return q.hour+':'+q.minute+':'+q.second})()}（台北時間）・延遲約 ${Math.max(1, Math.round((Date.now() - Date.parse(S.relayDataAt || 0)) / 60000))} 分鐘${Date.now() - Date.parse(S.relayDataAt || 0) > 15 * 60 * 1000 ? '・⚠中繼已停更、即將退回盤後' : ''}（直連沒通，依序檢查：手機 Tailscale 已連上／瀏覽器已允許「區域網路存取」／電腦後端已開・點這裡用 IP 開直連版）` : S.mode === 'eod' ? `盤後資料 ${c.data_date ? c.data_date.slice(5).replace('-', '/') : ''}${S.cfg.api ? '（後端／群益未連上）' : ''}` : S.mode === 'live' && c.demo ? '示範報價（後端）' : S.mode === 'live' ? (c.backend_status?.option_provider ? '即時報價（群益＋富邦選擇權）' : '即時報價（群益）') : S.mode === 'err' ? ((S.src === 'live' ? '連線中斷・最後資料' : '連不上後端・顯示盤後') + `（${apiBase() || '同源'}${S.beErr ? '・' + S.beErr : ''}）`) : '示範資料';
  // 中繼／連不上時點頂欄：用 IP 開電腦後端供出的同一網站（同源即時報價，不依賴 ts.net 域名解析，
  // 手機 MagicDNS／私人 DNS 沒解析域名時域名版會 NXDOMAIN，IP 版只要 Tailscale 連著就能開）
  b.style.cursor = (S.mode === 'relay' || S.mode === 'err') ? 'pointer' : '';
  b.onclick = (S.mode === 'relay' || S.mode === 'err') ? () => { location.href = TAILSCALE_API + '/' + location.hash; } : null;
  $('uname').textContent = (c.underlying.name || '台指期') + '・' + quoteSession(c);
  $('uprice').textContent = n(c.underlying.price);
  const uc = $('uchg'); const upct = c.underlying.pct ?? (c.underlying.change != null && c.underlying.price - c.underlying.change > 0 ? c.underlying.change / (c.underlying.price - c.underlying.change) * 100 : null);
  uc.textContent = c.underlying.change != null ? s(c.underlying.change) + (upct != null ? ` (${s(upct, 2)}%)` : '') + (c.underlying.vol > 0 ? `・量 ${n(c.underlying.vol)} 口` : '') : ''; uc.className = cls(c.underlying.change);
  $('exp').textContent = c.expiry ? '合約 ' + c.expiry : '';
  const q = tpeParts(c.updated ? parseTpe(c.updated) : Date.now());
  // 更新時間要帶日期且固定台北時間：只顯示時刻，週末/假日會誤以為是今天剛更新
  $('upd').textContent = '更新 ' + `${q.month}/${q.day} ${q.hour}:${q.minute}:${q.second}（台北時間）`
    + (c.backend_status?.detail ? `・群益${c.backend_status.fubon_options ? '（期貨／指數／個股）' : ''}：${c.backend_status.detail}` : '')
    + (c.backend_status?.fubon_options ? `・選擇權：${c.backend_status.fubon_options.provider || '富邦'} ${c.backend_status.fubon_options.state === 'subscribed' ? '已訂閱 ' + (c.backend_status.fubon_options.subscribed ?? '') + ' 檔' : (c.backend_status.fubon_options.detail || c.backend_status.fubon_options.state || '')}` : '')
    + (c.quote_age_sec > 300 ? `・報價已 ${Math.round(c.quote_age_sec / 60)} 分鐘未更新` : '')
    + (S.pipe.length ? `・⚠管線：${S.pipe.join('；')}` : '')
    + (eodLate(c) ? '・今天的盤後資料還沒更新（休市日除外）' : '')
    + (c.oi_date && c.oi_date !== c.data_date ? `・未平倉 ${c.oi_date} 盤後` : '')
    + (c.data_date && (Date.now() - new Date(c.data_date + 'T23:59:59')) > 4 * 864e5 ? `・⚠資料日期 ${c.data_date} 已逾4天，管線可能停更` : '');
  // 頂欄高度只增不減（2026-12-24 使用者：頁面自己上下跳）：更新文字長短變化讓頂欄在 1～3 行間換行，
  // 下方內容跟著被推上推下。記住最高高度撐住，視窗寬度變了才重算。
  const bar = b.closest('.bar');
  if (bar) { if (bar._w !== innerWidth) { bar._w = innerWidth; bar._mh = 0; bar.style.minHeight = '' }
    const h = bar.offsetHeight; if (h > (bar._mh || 0)) { bar._mh = h; bar.style.minHeight = h + 'px' } }
}
// 頁面重繪的視窗錨定：記下視窗頂端那個區塊與它的位移，重繪後同一區塊放回同一位置；
// 上方卡片高度變了也不會把正在看的內容推走（取代只還原 scrollTop 絕對值）
const ANCHOR_SEL = 'section, .sec, .card, h2, h3, table, details';
function pageAnchor(view, pg) {
  const vt = view.getBoundingClientRect().top, list = [...pg.querySelectorAll(ANCHOR_SEL)];
  for (let i = 0; i < list.length; i++) { const r = list[i].getBoundingClientRect(); if (r.bottom > vt + 1 && r.height > 0) return { i, n: list.length, off: r.top - vt } }
  return null;
}
function restoreAnchor(view, pg, a) {
  if (!a) return false;
  const list = [...pg.querySelectorAll(ANCHOR_SEL)]; if (list.length !== a.n) return false;
  const d = list[a.i].getBoundingClientRect().top - view.getBoundingClientRect().top - a.off;
  if (Math.abs(d) > 1) view.scrollTop += d;
  return true;
}
/* 捲動守衛：使用者滑動中（手指未放／慣性滑動／滾輪）絕不整頁重繪。
   舊做法每 2.5 秒 innerHTML 重建整頁再把 scrollTop 拉回舊位置，
   跟手指與慣性打架，畫面一直跳。改為：滑動中只更新頂欄價格，
   停手約 0.9 秒後才重繪；重繪時先撐住舊高度避免塌陷夾捲動。 */
let scrollBusyUntil = 0, touching = false, restoring = false, pointerDown = false, pendingRender = null, flushTimer = null;
const markScroll = () => { if (!restoring) scrollBusyUntil = Date.now() + 900 };
addEventListener('touchstart', () => { touching = true; markScroll() }, { passive: true, capture: true });
addEventListener('touchmove', markScroll, { passive: true, capture: true });
addEventListener('touchend', () => { touching = false; markScroll() }, { passive: true, capture: true });
addEventListener('touchcancel', () => { touching = false; markScroll() }, { passive: true, capture: true });
addEventListener('wheel', markScroll, { passive: true, capture: true });
addEventListener('scroll', markScroll, { passive: true, capture: true });
// 滑鼠拖曳捲軸/拉桿/選字、手指按住按鈕：pointerdown 期間不重建（點擊才不會被吃掉）
addEventListener('pointerdown', () => { pointerDown = true; markScroll() }, { passive: true, capture: true });
addEventListener('pointerup', () => { pointerDown = false; markScroll() }, { passive: true, capture: true });
addEventListener('pointercancel', () => { pointerDown = false; markScroll() }, { passive: true, capture: true });
// 正在輸入（打字/拉桿/選單）：不重建，焦點與未存的值才不會消失
const editing = () => { const a = document.activeElement;
  return a && /INPUT|SELECT|TEXTAREA/.test(a.tagName) && a.type !== 'checkbox' && a.type !== 'radio' && a.type !== 'button'; };
// 選字守衛：手機長按選字後手指已放開，舊守衛只擋0.9秒，之後整頁innerHTML重繪把選取洗掉（複製選單跳掉）。
// 只要畫面上還有選取文字就凍結重繪；取消選取後把排隊的更新補上。
function hasTextSelection() {
  try { const sel = window.getSelection(); return !!(sel && !sel.isCollapsed && sel.toString().trim()); }
  catch (e) { return false; }
}
window.__hasTextSelection = hasTextSelection;
document.addEventListener('selectionchange', () => {
  if (!hasTextSelection() && pendingRender !== null) queueRender(pendingRender);
});
window.__userScrolling = () => touching || pointerDown || editing() || hasTextSelection() || Date.now() < scrollBusyUntil;
window.__userInteracting = window.__userScrolling;
function queueRender(full) {
  pendingRender = pendingRender || full ? true : pendingRender;
  if (flushTimer) return;
  flushTimer = setTimeout(() => { flushTimer = null;
    if (window.__userScrolling()) { queueRender(pendingRender); return; }
    const f = pendingRender; pendingRender = null; renderAll(f, true);
  }, 950);
}

function renderAll(full, force) {
  if (!S.chain) return;
  renderBar();
  const isT = S.route === 'tquote';
  $('tq').hidden = !isT; $('pg').hidden = isT;
  // 使用者正在滑動：跳過這次重繪（不更新 lastPageTick，停手後下一輪立刻補上）
  if (!force && window.__userScrolling()) { queueRender(full); return; }
  const view = $('view'), sy = view.scrollTop, sx = view.scrollLeft;
  const pg = $('pg');
  // 頁內橫向/縱向捲動區（寬表格等）位置保存，重建後還原，不跳回最左
  const scrollers = [...document.querySelectorAll('#view .scroll, #view [data-chip-scroll]')];
  const keepScroll = scrollers.map((el, i) => [el.dataset.scrollKey || (el.dataset.scrollKey = S.route + ':' + i), el.scrollLeft, el.scrollTop]);
  if (!isT && pg.offsetHeight) pg.style.minHeight = pg.offsetHeight + 'px';
  const own0 = window.Steady && Steady.active();
  const anchor = !isT && !full && !own0 && sy > 0 ? pageAnchor(view, pg) : null;
  try {
    if (isT) { P.tquote.render(full) }
    else {
      const p = P[S.route];
      if (full) { p.render(pg); S.lastPageTick = Date.now() }
      else if (p.tick && Date.now() - S.lastPageTick > 2500) { p.tick(pg); S.lastPageTick = Date.now() }
      // 沒有 tick 的頁也要跟著即時行情重算文字（使用者 2026-12-23：「每個頁面的文字都要即時更新」）：
      // 預設每 5 秒整頁重繪一次（捲動/打字中照樣跳過，停手後補上）；只讀日K的重頁用 every 放慢，live:false 的頁（iframe）不重繪
      else if (!p.tick && p.live !== false && Date.now() - S.lastPageTick > (p.every || 5000)) {
        // 重繪前記下展開中的 <details>，重繪後還原，免得使用者打開的說明被收起來
        const open = [...pg.querySelectorAll('details')].map(d => d.open);
        p.render(pg); S.lastPageTick = Date.now();
        pg.querySelectorAll('details').forEach((d, i) => { if (open[i]) d.open = true });
      }
    }
  } catch (e) { console.warn('[render]', S.route, e); pipeFail('畫面更新', e) }
  for (const [key, l, t] of keepScroll) {
    const el = document.querySelector(`#view [data-scroll-key="${key}"]`) ||
      [...document.querySelectorAll('#view .scroll, #view [data-chip-scroll]')][+key.split(':')[1]];
    if (el) { if (l) el.scrollLeft = l; if (t) el.scrollTop = t; el.dataset.scrollKey = key; }
  }
  restoring = true;
  const own = window.Steady && Steady.active(); // ②K線頁由 steady.js 依區塊固定位置，不拉回絕對數字
  if (!own && Math.abs(view.scrollTop - sy) > 2) view.scrollTop = sy;
  const anchored = !own && restoreAnchor(view, pg, anchor);
  if (view.scrollLeft !== sx) view.scrollLeft = sx;
  requestAnimationFrame(() => {
    if (!own && !window.__userScrolling()) { if (anchored) restoreAnchor(view, pg, anchor); else if (Math.abs(view.scrollTop - sy) > 2) view.scrollTop = sy; }
    pg.style.minHeight = '';
    if (!own && anchored && !window.__userScrolling()) restoreAnchor(view, pg, anchor);
    restoring = false;
  });
}
// 只有寬度真的變了才重畫（手機捲動時網址列伸縮只改高度，不要整頁重建）
let rz, lastW = innerWidth; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (innerWidth === lastW) return; lastW = innerWidth; if (S.route !== 'tquote') renderAll(true) }, 250) });
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.chain) { if (Date.now() - S.lastMarketAt > 60000) loadMarket(); renderAll() } });
// 自我更新檢查：PWA/主畫面可能長期停在舊 index，每 10 分鐘比對版號，有新版且使用者沒在操作就重載一次
setInterval(async () => {
  if (document.hidden || (window.__userInteracting && window.__userInteracting())) return;
  try {
    const html = await (await fetch('index.html?t=' + Date.now(), { cache: 'no-store' })).text();
    const ver = (html.match(/core\.js\?v=(\d+)/) || [])[1];
    const cur = (document.querySelector('script[src*="core.js"]')?.src.match(/v=(\d+)/) || [])[1];
    if (ver && cur && +ver > +cur && sessionStorage.getItem('txo.reloadedFor') !== ver) {
      sessionStorage.setItem('txo.reloadedFor', ver); toast('有新版，自動更新中…'); setTimeout(() => location.reload(), 800);
    }
  } catch (e) {}
}, 10 * 60 * 1000);
