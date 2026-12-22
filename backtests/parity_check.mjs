// 確認回測用的 Python 規則與網站 JS 是同一套：直接執行 repo 裡的 JS 原始碼來比對。
// 用法（repo 根目錄）：node backtests/parity_check.mjs
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.dirname(here);
const D = JSON.parse(fs.readFileSync(path.join(root, 'docs/data/kline_d.json')));
const src = f => fs.readFileSync(path.join(root, 'docs/js', f), 'utf8');
const between = (s, a, b) => { const i = s.indexOf(a), j = s.indexOf(b, i);
  if (i < 0 || j < 0) throw new Error('原始碼已改版，找不到標記：' + a); return s.slice(i, j); };
const sweet = vm.runInNewContext(between(src('sweetzone.js'), 'function zonesOf', 'window.__txoSweetZone') + ';zonesOf');
const card = vm.runInNewContext('(function(daily,N){let hiP,loP,segTxt;const F=x=>x;'
  + between(src('vegaspa.js'), 'let hiI = Math.max(0, N - 21)', 'segTxt = `自動短波段20日') + 'return [hiP,loP]})');
const detail = vm.runInNewContext('(function(bars,N,c){let hiP,loP,upSeg,segTxt;const F=x=>x,tfName="";'
  + between(src('multik.js'), 'const fibW = {', 'const rg = hiP - loP, lv = [];').replace(/\}\s*$/, '') + 'return [upSeg?"up":"down",hiP,loP]})');
const ends = []; for (let i = 300; i < D.c.length; i += 7) ends.push(i); ends.push(D.c.length - 1);
const py = JSON.parse(execFileSync('python3', ['-c', `
import sys,json
sys.path.insert(0,sys.argv[1])
import review_177_178 as r
B=r.load('9999')
print(json.dumps([[[list(q) for q in r.zones(B,i)],list(r.fib_up(B,i)),list(r.fib_detail(B,i))] for i in json.loads(sys.argv[2])]))`,
  here, JSON.stringify(ends)], { maxBuffer: 1 << 28 }));
const bars = D.d.map((d, i) => ({ d, o: D.o[i], h: D.h[i], l: D.l[i], c: D.c[i], v: D.v[i] }));
const near = (a, b) => Math.abs(a - b) < 1e-6;
let bad = 0;
ends.forEach((e, k) => {
  const z = sweet(bars.slice(0, e + 1)).zones, p = py[k];
  const cut = { ...D, h: D.h.slice(0, e + 1), l: D.l.slice(0, e + 1), d: D.d.slice(0, e + 1) };
  const c = card(cut, e + 1), t = detail(bars.slice(0, e + 1), e + 1, { tf: 'D' });
  const ok = z.length === p[0].length && z.every((q, i) => near(q.lo, p[0][i][0]) && near(q.hi, p[0][i][1]) && q.n === p[0][i][3])
    && near(c[0], p[1][0]) && near(c[1], p[1][1]) && t[0] === p[2][0] && near(t[1], p[2][1]) && near(t[2], p[2][2]);
  if (!ok) { bad++; if (bad < 4) console.log('不一致', D.d[e], c, t, p.slice(1), z.length, p[0].length); }
});
console.log(`比對 ${ends.length} 個日期（區間、卡片錨點、詳情頁錨點），不一致 ${bad} 個`);
process.exit(bad ? 1 : 0);
