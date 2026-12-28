// B1 拉條崩圖三次修復回歸測試（2026-12-25）
// 跑法：node backtests/b1_slider_layout.test.js
// 情境：正式站台指期詳情總數 1939 根，拉條 240→239→240 後 K 棒擠左上、
// 右下空白、拉回不還原、日期標籤「25-12-30～26-12-25」。
// 抽 multik.js 的 chartLayout/axisRange 原始碼實跑，證明：
//  1) 可視窗 start/end 正確（239 根起訖日期與軸一致）、拉回 240 完全還原
//  2) bar x 分布填滿繪圖寬（未來投影 fut 不可把 K 棒擠到左邊）
//  3) off 夾限、wantN=0 全部、異常輸入不產生 NaN 座標
// 並靜態檢查 svg inline 尺寸、rAF 備援、日期全格式。
'use strict';
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const src = fs.readFileSync(path.join(__dirname, '..', 'docs', 'js', 'multik.js'), 'utf8');
const grab = name => {
  const m = src.match(new RegExp('const ' + name + ' = [\\s\\S]*?\\n  \\};'));
  assert(m, '找不到 ' + name);
  return eval('(' + m[0].replace('const ' + name + ' =', '').replace(/;$/, '') + ')');
};
const chartLayout = grab('chartLayout');
const axisRange = grab('axisRange');

// 造 1939 根日K（日期遞增），最後 240 根高 50,194／低 28,705，
// 倒數第 240 根（2025-12-29）低 28,713、倒數第 239 根（2025-12-30）低 28,782，
// 對齊正式站軸：240 根軸底 27,845、239 根軸底 27,926。
const N = 1939;
const bars = Array.from({ length: N }, (_, i) => {
  const c = 30000 + (i % 500);
  return { d: 'd' + i, o: c, h: c + 100, l: c - 100, c };
});
bars[N - 240] = { d: '2025-12-29', o: 28749, h: 28998, l: 28705, c: 28950 };
bars[N - 239] = { d: '2025-12-30', o: 28777, h: 28942, l: 28782, c: 28881 };
bars[N - 100].h = 50194;
bars[N - 1] = { d: '2026-12-25', o: 37988, h: 38471, l: 37777, c: 38306 };

const plotW = 720 - 86;
for (const futIn of [0, 26, 40, 999]) {
  const L240 = chartLayout(N, 240, 0, futIn);
  const L239 = chartLayout(N, 239, 0, futIn);
  const L240b = chartLayout(N, 240, 0, futIn);
  // 可視窗起訖
  assert.strictEqual(L240.start, N - 240); assert.strictEqual(L240.end, N);
  assert.strictEqual(L239.start, N - 239); assert.strictEqual(L239.end, N);
  assert.strictEqual(bars[L239.start].d, '2025-12-30', '239根首日應為 2025-12-30');
  assert.strictEqual(bars[L239.end - 1].d, '2026-12-25', '239根末日應為 2026-12-25');
  // 拉回 240 完全還原（start/end/slots/x/bw 全等）
  assert.deepStrictEqual(
    [L240b.start, L240b.end, L240b.slots, L240b.bw, L240b.x(0), L240b.x(239)],
    [L240.start, L240.end, L240.slots, L240.bw, L240.x(0), L240.x(239)],
    '拉回240須完全還原');
  // bar x 分布填滿：首根貼左、末根至少到繪圖寬 80%，且單調遞增、無 NaN
  for (const L of [L240, L239]) {
    const xs = Array.from({ length: L.showN }, (_, i) => L.x(i));
    assert(xs.every(v => isFinite(v)), 'x 不可 NaN');
    assert(xs[0] < plotW * .02, `首根 x=${xs[0]} 應貼左`);
    assert(xs[xs.length - 1] >= plotW * .8,
      `末根 x=${xs[xs.length - 1]} 應填滿繪圖寬 ${plotW} 的 80%（futIn=${futIn}），不可擠左邊`);
    assert(xs[xs.length - 1] <= plotW, '末根不可超出繪圖寬');
    for (let i = 1; i < xs.length; i++) assert(xs[i] > xs[i - 1], 'x 須單調遞增');
    assert(L.bw >= 1 && isFinite(L.bw), 'bw 須有效');
  }
  // 軸與可視窗一致：240 軸底約 27,845、239 軸底約 27,926（首根低點不同）
  const a240 = axisRange(bars.slice(L240.start, L240.end));
  const a239 = axisRange(bars.slice(L239.start, L239.end));
  assert(Math.abs(a240.lo - 27845) < 2, `240軸底 ${a240.lo}`);
  assert(Math.abs(a239.lo - 27926) < 2, `239軸底 ${a239.lo}`);
  assert(Math.abs(a240.hi - 51054) < 2, `240軸頂 ${a240.hi}`);
}

// 小根數：60 根 + fut 26 時 K 棒仍填滿 80%（舊版 slots=86 只填 70%）
const L60 = chartLayout(N, 60, 0, 26);
assert(L60.x(59) >= plotW * .8, `60根末根 x=${L60.x(59)} 應填滿 80%`);
// 往前看：off 夾限、不留投影、窗正確
const Loff = chartLayout(N, 240, 99999, 26);
assert.strictEqual(Loff.off, N - 240); assert.strictEqual(Loff.start, 0);
assert.strictEqual(Loff.fut, 0); assert.strictEqual(Loff.x(239) > plotW * .99, true);
// wantN=0 全部、異常輸入
const Lall = chartLayout(N, 0, 0, 26);
assert.strictEqual(Lall.showN, N); assert.strictEqual(Lall.start, 0);
for (const bad of [[N, NaN, NaN, NaN], [N, -5, -9, -3], [0, 240, 0, 26], [N, '239', '0', '26']]) {
  const L = chartLayout(...bad);
  assert(isFinite(L.x(0)) && isFinite(L.bw) && L.slots >= 1, '異常輸入不可 NaN: ' + bad);
}

// 靜態檢查：chart() 走 chartLayout、svg inline 尺寸、rAF 備援、日期全格式
assert(src.includes('const L = chartLayout(N, c.n, c.off, A.fut, W, padR);'),
  'chart() 須用 chartLayout 統一算可視窗');
assert(src.includes('class="mk-main-svg"') && src.includes('style="display:block;width:100%;height:auto;max-width:100%"'),
  '主圖 svg 須 inline 尺寸，不只靠注入 stylesheet');
assert((src.match(/style="display:block;width:100%;height:auto;max-width:100%"/g) || []).length >= 3,
  '主圖/成交量/副圖 svg 都須 inline 尺寸');
assert(src.includes('setTimeout(run, 80)'), '拉條重繪須有 rAF 備援，不可 queued 卡死');
assert(src.includes('k[0].d.slice(0, 10)') && !src.includes('k[0].d.slice(2)'),
  '日期標籤須完整 YYYY-MM-DD');

// B1 四次修復（防禦性自我修復）靜態檢查：cfg 消毒、svg 固有尺寸、
// 重繪後量測驗證（svg 寬≥容器90%、K棒 x 填滿70%、根數=showN）、
// 強制尺寸→整卡重建兩段修復、slider 值夾限、resize 再驗
assert(src.includes("c.n = c.n == null || !isFinite(+c.n)"), 'cfg 須消毒持久化 n');
assert(src.includes("c.off = c.off == null || !isFinite(+c.off)"), 'cfg 須消毒持久化 off');
assert(src.includes('Array.isArray(c.ma)'), 'cfg 須消毒持久化 ma');
assert((src.match(/width="\$\{W\}"/g) || []).length >= 3, 'svg 須有固有 width/height');
assert(src.includes('function verifyChart(detail, key, attempt)'), '須有重繪後量測驗證');
assert(src.includes('cw < expectW * .9'), '驗證須以卡片內容寬為基準量容器（容器塌陷也要抓）');
assert(src.includes('r.height < r.width * 300 / 720 * .9'), '驗證須量 svg 高度比例');
assert(src.includes("ch.style.setProperty('width', '100%', 'important')"), '第一段修復須同時強制容器寬');
assert(src.includes('txo.b1diag'), '須留診斷紀錄分辨塌陷類型/舊快取');
assert(src.includes("svg.style.setProperty('width', '100%', 'important')"), '第一段修復須 inline !important 強制尺寸');
assert(src.includes('box.innerHTML = detailHtml(key)'), '第二段修復須走初始渲染路徑整卡重建');
assert(src.includes('attempt >= 2'), '自我修復須有輪數上限不無限重繪');
assert(src.includes('scheduleVerify(key)'), '重繪/openDetail 後須排驗證');
assert(src.includes("addEventListener('resize'"), 'resize/展開後須再驗');
assert(src.includes('Math.max(20, Math.min(total, Math.floor(+z.value)'), 'slider 值須夾回 [20,total]');

console.log('B1 slider layout OK: 1939根 240→239→240 窗/軸正確還原、bar x 填滿繪圖寬>=80%、60根/off/全部/異常輸入皆有效');
