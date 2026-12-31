// ②詳情圖右上標籤重疊回歸測試（2026-12-31 第二批）
// 跑法：node backtests/multik_label_overlap.test.js
// 抽 multik.js 實際的 labelWidth/placeChartLabels 原始碼實跑（非另寫一套），
// 重現正式站右上多標籤情境（HH・掃高／頂背離／底背離／BOS 右軸標籤同區），
// 證明顯示中的標籤重疊對數 = 0；塞不下的必須 hidden 收進圖例、不可壓字。
'use strict';
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const src = fs.readFileSync(path.join(__dirname, '..', 'docs', 'js', 'multik.js'), 'utf8');
const m = src.match(/const labelWidth =[\s\S]*?const placeChartLabels = \(items, placed, box\) => \{[\s\S]*?\n  \};/);
assert(m, '找不到 labelWidth/placeChartLabels');
const { labelWidth, placeChartLabels } = eval(m[0] + '\n;({ labelWidth, placeChartLabels })');

// 主圖幾何（與 chart() 相同）：W=720 H=300 padR=86 padT=8 padB=20
const W = 720, H = 300, padR = 86, padB = 20;
const box = { x0: 4, x1: W - padR - 4, y0: 11, y1: H - padB - 2 };

// 先登記已佔位：色帶標籤（左上）、右軸標籤（BOS前20高/低＋刻度，x 在右軸）、時間窗標籤
const placed = [
  { x: 6 + labelWidth('斐波空間 0–0.236 38,900~39,400 ◀現價在這', 13) / 2, y: 25, w: labelWidth('斐波空間 0–0.236 38,900~39,400 ◀現價在這', 13) },
  { x: W - padR + 4 + labelWidth('39,500', 13) / 2, y: 12, w: labelWidth('39,500', 13) },
  { x: W - padR + 4 + labelWidth('BOS前20高', 11.5) / 2, y: 30, w: labelWidth('BOS前20高', 11.5) },
  { x: W - padR + 4 + labelWidth('BOS前20低', 11.5) / 2, y: 250, w: labelWidth('BOS前20低', 11.5) },
];

// 右上多標籤情境：錨點全擠在右上（x 540~628、y 11~45），含正式站回報的標籤
const labels = ['HH・掃高', '頂背離KD+MACD', '底背離✗KD', 'LH', '掃高', '頂背離RSI',
  'HH', 'HL・掃低', '頂背離MACD', 'LL', '掃高', '頂背離KD+RSI', 'HH・掃高', '底背離✗MACD'];
const items = labels.map((t, i) => ({
  x: 628 - (i % 5) * 18, y: 11 + (i % 4) * 9, w: labelWidth(t, 11), txt: t,
}));
const res = placeChartLabels(items, placed, box);
const shown = res.map((r, i) => ({ ...r, w: items[i].w, txt: items[i].txt })).filter(r => !r.hidden);
const hidden = res.filter(r => r.hidden).length;

// 重疊定義與程式 hit 相同：|dx| < (w1+w2)/2+4 且 |dy| < 13
function overlapPairs(boxes) {
  let n = 0; const pairs = [];
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j];
    if (Math.abs(a.x - b.x) < (a.w + b.w) / 2 + 4 && Math.abs(a.y - b.y) < 13) { n++; pairs.push([a.txt || i, b.txt || j]); }
  }
  return { n, pairs };
}
const all = overlapPairs(placed.map((p, i) => ({ ...p, txt: 'placed' + i })));
console.log(`右上情境：標籤 ${labels.length} 個，顯示 ${shown.length}、收起 ${hidden}，含已佔位重疊對數 ${all.n}`);
assert.strictEqual(all.n, 0, '顯示標籤不可重疊：' + JSON.stringify(all.pairs));
assert.strictEqual(hidden, 0, '此情境全圖搜尋應塞得下，不應收起標籤');
for (const r of shown) {
  assert(r.x - r.w / 2 >= box.x0 - 0.01 && r.x + r.w / 2 <= box.x1 + 0.01, `標籤 ${r.txt} 超出繪圖區 x`);
  assert(r.y >= box.y0 && r.y <= box.y1, `標籤 ${r.txt} 超出繪圖區 y`);
}

// 極端情境：200 個寬標籤同錨點，塞不下的必須 hidden，顯示的仍零重疊
const placed2 = [];
const items2 = Array.from({ length: 200 }, (_, i) => ({ x: 600, y: 15, w: labelWidth('頂背離KD+MACD', 11), txt: 'L' + i }));
const res2 = placeChartLabels(items2, placed2, box);
const shown2 = res2.filter(r => !r.hidden).length, hidden2 = res2.filter(r => r.hidden).length;
const ov2 = overlapPairs(placed2);
console.log(`極端情境：200 個同點寬標籤，顯示 ${shown2}、收起 ${hidden2}，重疊對數 ${ov2.n}`);
assert.strictEqual(ov2.n, 0, '極端情境顯示標籤仍不可重疊');
assert(hidden2 > 0, '塞不下時必須收起（hidden），不可 fallback 壓字');

// 靜態檢查：vline/marker 都走統一避讓、右軸標籤有登記、舊 9 列 fallback 已移除
assert((src.match(/placeChartLabels\(/g) || []).length >= 2, 'vline＋marker 兩處呼叫統一避讓');
assert(src.includes('placedLabels.push({ x: W - padR + 4 + l.w / 2'), '右軸標籤須登記佔位');
assert(!src.includes('[0, -13, -26, -39, 13, 26, 39, -52, 52]'), '舊 9 列 fallback 不可留');
assert(src.includes('hiddenLabels'), '收起標籤須進圖例說明');
console.log('OK multik_label_overlap');
