// B1 拉條縮放崩圖二次修復回歸測試（2026-12-25）
// 跑法：node backtests/b1_axis_zoom.test.js
// 證明：含斐波 1.618 遠目標 26,150 時，主圖軸 min 仍在可視K棒低點附近，
// 且縮放 240→239→240 根軸正確重算並還原。抽 multik.js 的 axisRange 原始碼實跑，
// 並靜態檢查 chart() 不再把 hlines/zones/lines 餵進軸計算。
'use strict';
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const src = fs.readFileSync(path.join(__dirname, '..', 'docs', 'js', 'multik.js'), 'utf8');
const m = src.match(/const axisRange = bars => \{[\s\S]*?\n  \};/);
assert(m, '找不到 axisRange');
const axisRange = eval('(' + m[0].replace('const axisRange =', '').replace(/;$/, '') + ')');

// 實測情境：台指期日K可視 240 根高 50,194／低 28,705（span 21,489），
// 舊版 capLo = 28,705 - 21,489*12% = 26,126，斐波1.618遠目標 26,150 剛好在
// cap 內被納入，軸底被拉到 26,150。造 240 根含該高低的模擬K棒：
const bars240 = Array.from({ length: 240 }, (_, i) => {
  const c = 38000 + Math.sin(i / 9) * 1500;
  return { d: 'd' + i, o: c, h: c + 200, l: c - 200, c };
});
bars240[10].h = 50194; bars240[20].l = 28705;
const FAR = 26150; // 斐波1.618遠目標（水平線/色帶下緣）

const r240 = axisRange(bars240);
assert(r240.lo > FAR + 1000, `軸底 ${r240.lo} 不可被遠目標 ${FAR} 拉下去`);
assert(Math.abs(r240.lo - (28705 - 21489 * .04)) < 1, `軸底應為可視低點-4%邊距，實得 ${r240.lo}`);
assert(Math.abs(r240.hi - (50194 + 21489 * .04)) < 1, `軸頂應為可視高點+4%邊距，實得 ${r240.hi}`);

// 縮放 240→239（去掉最舊一根）→拉回 240：軸重算且完全還原
const r239 = axisRange(bars240.slice(1));
assert(isFinite(r239.lo) && r239.lo > FAR + 1000, '239根軸底仍不可含遠目標');
const r240b = axisRange(bars240);
assert.strictEqual(r240b.lo, r240.lo, '拉回240根軸底須還原');
assert.strictEqual(r240b.hi, r240.hi, '拉回240根軸頂須還原');

// 小 span 情境（縮到 20 根、價格 37,777–38,471）：遠目標更不可進軸
const bars20 = Array.from({ length: 20 }, (_, i) => ({ h: 38471 - i * 10, l: 37777 + i * 5 }));
const r20 = axisRange(bars20);
assert(r20.lo > 37000 && r20.lo < 37777, `20根軸底應貼近可視低點，實得 ${r20.lo}`);

// 靜態檢查：chart() 軸只用 axisRange(k)，不再有 cand/cap 撐軸路徑
assert(src.includes('const { hi, lo } = axisRange(k);'), 'chart() 須用 axisRange(k)');
assert(!/const capHi|capLo =|cand\.push/.test(src), '不可再有指標撐軸 cap/cand 路徑');
// 圖外水平線走軸邊箭頭、指標線圖外斷開（不夾軸邊假水平線）
assert(src.includes("（圖外）"), '圖外水平線須標箭頭（圖外）');
assert(!src.includes('Y(Math.max(lo, Math.min(hi, v)))'), '指標線不可夾到軸邊');

// kchart.js 同口徑：不再無上限/40% 撐軸
const ksrc = fs.readFileSync(path.join(__dirname, '..', 'docs', 'js', 'kchart.js'), 'utf8');
assert(!ksrc.includes("if (t !== '測量目標') { lo = Math.min(lo, v)"), 'kchart 型態線不可無上限撐軸');
assert(!ksrc.includes('span * .4'), 'kchart 不可再有 40% 指標撐軸');

console.log(`B1 axis OK: 240根軸 ${Math.round(r240.lo)}–${Math.round(r240.hi)}（遠目標 ${FAR} 在軸外）、239根軸底 ${Math.round(r239.lo)}、拉回240還原、20根軸底 ${Math.round(r20.lo)}`);
