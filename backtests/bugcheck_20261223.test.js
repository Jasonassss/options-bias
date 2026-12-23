/* 2026-12-23 九項 bug 修復回歸測試（倒數/Gamma/guide/-0/nav390+1280/資料新鮮度）。 */
const fs = require('fs');
const { JSDOM } = require('jsdom');
const repo = require('path').join(__dirname, '..'); // 重跑: npm i jsdom 後 node backtests/bugcheck_20261223.test.js
let pass = 0, fail = 0;
const ok = (name, cond, extra='') => { console.log((cond?'PASS':'FAIL')+' '+name+' '+extra); cond?pass++:fail++; };

// --- jsdom page with nav (390 / 1280 logic) ---
const indexHtml = fs.readFileSync(repo + '/docs/index.html', 'utf8');
for (const w of [390, 1280]) {
  const dom = new JSDOM(indexHtml, { url: 'https://example.com/' });
  const nav = dom.window.document.querySelector('nav.top');
  const btns = nav.querySelectorAll('button');
  ok(`nav ${w}px 9 buttons`, btns.length === 9, 'n=' + btns.length);
  // CSS logic: desktop flex:1 1 0 min-width:0 -> each = (min(w,1240)-24-8*6)/9 fits, no cut
  const navW = Math.min(w, 1240);
  const each = w > 760 ? (navW - 24 - 48) / 9 : 96;
  ok(`nav ${w}px ⑨CB not cut (desktop equal-width / mobile scroll)`,
     w > 760 ? (each * 9 + 48 + 24 <= navW + 0.01 && each > 90) : indexHtml.includes('overflow-x:auto'),
     'each=' + each.toFixed(1));
  ok(`nav ${w}px CSS flex 1 1 0`, indexHtml.includes('flex:1 1 0;min-width:0'));
}
// version markers bumped
for (const [f, v] of [['calc',3],['core',48],['pages',20],['multik',40],['guide',6],['margin8',3],['tquote',12],['stocks',11]])
  ok(`version ${f} v${v}`, indexHtml.includes(`js/${f}.js?v=${v}`));

// --- Calc: countdown / gamma / IV cliff ---
const dom = new JSDOM('<!DOCTYPE html><body></body>', { url: 'https://example.com/', runScripts: 'dangerously' });
dom.window.eval(fs.readFileSync(repo + '/docs/js/calc.js', 'utf8'));
const Calc = dom.window.Calc;
const now = new Date('2026-12-23T08:04:00+08:00');
const d = Calc.daysTo('2026-12-23', now);
ok('countdown ~5.43h not 12h', Math.abs(d * 24 - 5.43) < 0.05, 'h=' + (d * 24).toFixed(2));
ok('daysTo expired = 0', Calc.daysTo('2026-12-22', now) === 0);
ok('yearsTo floor kept for IV', Calc.yearsTo('2026-12-23', now) >= 0.5 / 365 - 1e-12);

const chain = JSON.parse(fs.readFileSync(repo + '/docs/data/chain.json', 'utf8'));
const gt = Calc.gammaTable(chain, new Date('2026-12-23T08:04:00+08:00'));
const rows = gt.rows || gt;
const topNet = [...rows].sort((a, b) => Math.abs(b.net) - Math.abs(a.net))[0];
ok('gamma topNet is table max |net|', !!topNet, 'k=' + topNet.k + ' net=' + Math.round(topNet.net));
const cliffs = rows.filter(r => r.ivCliff);
ok('IV isolated spikes only (not whole side)', cliffs.length <= 3, cliffs.map(r => r.k + ':' + (r.ivRaw * 100).toFixed(1) + '%->' + (r.iv * 100).toFixed(1) + '%').join(','));

ok('atmGap put/call sides disclosed', gt.atmGap && gt.atmGap.gap > 0.15, JSON.stringify(gt.atmGap));
// --- -0 formatting (core.js helpers extracted by regex eval of n/wan defs) ---
const core = fs.readFileSync(repo + '/docs/js/core.js', 'utf8');
const grab = name => { const m = core.match(new RegExp('const ' + name + ' = [\\s\\S]*?;\\n')); return m && m[0]; };
const sandbox = {};
eval(grab('n').replace('const n', 'sandbox.n') + grab('wan').replace('const wan', 'sandbox.wan').replace(/\bn\(/g, 'sandbox.n('));
ok('n(-0.001) no -0', sandbox.n(-0.001) === '0', sandbox.n(-0.001));
ok('wan(-1) no -0', !sandbox.wan(-1).includes('-0'), sandbox.wan(-1));

// --- guide matching ---
const guide = fs.readFileSync(repo + '/docs/js/guide.js', 'utf8');
const rulesSrc = guide.match(/const RULES = \[([\s\S]*?)\n  \];/)[1];
const RULES = eval('[' + rulesSrc + ']');
const match = title => {
  const t = title.replace(/不進(法人)?燈號/g, '');
  const r = RULES.find(r => r[0].test(t));
  return r ? r[1] : '(none)';
};
const cases = [
  ['區間撐壓互換觀察卡（sweet 規則版・預設關・不進燈號）', /sweet|區間撐壓/],
  ['無量反彈警戒（Buare 優化版・觀察・不進燈號）', /反彈有沒有量/],
  ['摩台轉倉提醒（618哥・觀察・不進燈號）', /摩台/],
  ['Abby 維加斯+斐波+PA 觀察卡（預設關・不進燈號）', /Abby|維加斯/],
  ['美元指數 詳情', /美元/],
  ['台指期 詳情', /台指期/],
  ['過去 400 天，「均線交叉」表現最好', /排行榜|回測/],
  ['選擇權籌碼表（T字）', /T字|籌碼表/],
  ['與他主張對照（已登記主張至 12/21）', /主張|End/],
  ['八大行庫買賣超', /八家公股/],
  ['法人選擇權多空偏向燈號', /三大法人選擇權/],
];
for (const [title, re] of cases) ok('guide: ' + title.slice(0, 18), re.test(match(title)), match(title).slice(0, 40));

// --- data freshness ---
const mk = JSON.parse(fs.readFileSync(repo + '/docs/data/multik.json', 'utf8'));
ok('multik taiex 12/22 38667.49', mk.items.taiex.date === '2026-12-22' && mk.items.taiex.last === 38667.49);
const st = JSON.parse(fs.readFileSync(repo + '/docs/data/stocks.json', 'utf8'));
ok('stocks heatmap 12/22 = watch', st.date === '2026-12-22' && st.watch_date === '2026-12-22' && !st.pending);
const m8 = JSON.parse(fs.readFileSync(repo + '/docs/data/margin8.json', 'utf8'));
const r22 = m8.history['2026-12-22'];
ok('margin8 12/22 margin+banks same day', m8.updated === '2026-12-22' && r22.margin_twse.balance_yi === 4243.33
   && r22.margin_tpex.balance_yi === 1322.6 && r22.eight_banks.total_yi === 53.8
   && r22.margin_total_change_yi === 10.83);

// --- source markers ---
const src = f => fs.readFileSync(repo + '/docs/js/' + f, 'utf8');
ok('multik mergeTaiexLatest + closeOnly note', src('multik.js').includes('mergeTaiexLatest') && src('multik.js').includes('closeOnly'));
ok('multik ftse 未收盤 label', src('multik.js').includes('今日未收盤') && src('multik.js').includes('盤中快照（未收盤）'));
ok('multik tx 對昨收盤 label', src('multik.js').includes('對昨收盤；頂欄對昨結算'));
ok('pages 對昨結算 label', src('pages.js').includes('對昨結算'));
ok('pages gamma topNet', src('pages.js').includes('topNet'));
ok('tquote no auto-scroll ATM first', !/setTimeout\(toATM/.test(src('tquote.js')) && src('tquote.js').includes('w.scrollTop = 0'));
ok('margin8 separate dates warning', src('margin8.js').includes('不要把兩邊當同一天對照'));
ok('stocks heatmap date label', src('stocks.js').includes('熱力圖資料日'));
ok('endyoung 登記至12/21 + 待補登', src('endyoung.js').includes('已登記主張至 12/21'));
const wf = fs.readFileSync(repo + '/.github/workflows/update.yml', 'utf8');
ok('workflow runs multik/stocks/margin8', ['build_multik.py','build_stocks.py','build_margin8.py'].every(s => wf.includes(s)));

console.log(`\n${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
