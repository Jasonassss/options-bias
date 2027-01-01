/* 中繼訊號預警（上漲中繼／下跌中繼）：已經在趨勢中時，哪些指標讓趨勢比較容易延續，全部現有指標排名。
   資料 data/trendcont.json 由 backtests/trend_cont.py live 每日產生。
   只有分級「✓ 有效」且今天亮的訊號會出現在盤後總整理推播（push/push.py trend_alert）；不改燈號。 */
(function () {
  let D = null, loading = false;
  const pct = v => v == null ? '–' : v.toFixed(0) + '%';
  const pp = v => v == null ? '–' : (v > 0 ? '+' : '') + v.toFixed(1);
  const GR = { good: ['✓ 有效・推播', '#35d07f'], watch: ['觀察中', '#6c9cff'], bad: ['✗ 不行', '#ff4d4f'], wait: ['樣本不足', '#8a8f98'] };
  function load(cb) {
    if (D || loading) return;
    loading = true;
    fetch('data/trendcont.json?t=' + Math.floor(Date.now() / 600000), { cache: 'no-store' })
      .then(r => r.ok ? r.json() : null).then(j => { D = j; loading = false; cb && cb() })
      .catch(() => { loading = false });
  }
  const sideTxt = s => s > 0 ? '<b class="r">上漲中繼</b>' : '<b class="g">下跌中繼</b>';
  const nowTxt = s => s.now == null ? '–' : s.now === s.side ? (s.on ? '<b style="color:#ff8a3d">● 亮</b>' : '同向（不在趨勢中）') : s.now === 0 ? '中性' : '反向';
  function table(rows, rank) {
    return `<div class="scroll"><table class="mini" style="white-space:nowrap"><thead><tr>${rank ? '<th>#</th>' : ''}<th>中繼</th><th>指標</th><th>今日</th><th>天／段</th>
<th>10日再創新高低</th><th>沒訊號</th><th>同距離</th><th>效果</th><th>再走≥3%（有/沒）</th><th>p</th><th>分級</th></tr></thead><tbody>
${rows.map(s => { const g = GR[s.grade] || GR.wait; return `<tr>${rank ? `<td class="num">${D.sigs.indexOf(s) + 1}</td>` : ''}<td>${sideTxt(s.side)}</td>
<td style="white-space:normal;min-width:190px">${s.name}<br><span class="muted" style="font-size:12px">${s.cat}・${s.from || ''} 起</span></td><td>${nowTxt(s)}</td>
<td class="num">${s.n}／${s.ep}</td><td class="num">${pct(s.new)}</td><td class="num">${pct(s.new_o)}</td><td class="num">${pct(s.new_m)}</td>
<td class="num"><b>${pp(s.eff)}</b></td><td class="num">${pct(s.far)} / ${pct(s.far_o)}</td><td class="num">${s.p_match ?? '–'}</td>
<td><b style="color:${g[1]}">${g[0]}</b></td></tr>` }).join('')}</tbody></table></div>`;
  }
  function draw(el) {
    if (!D) { el.innerHTML = '<h2>中繼訊號預警（上漲中繼／下跌中繼）</h2><p class="muted">讀取中…</p>'; return }
    const tr = D.trend > 0 ? '<b class="r">漲勢中</b>（站上 20 日線）' : '<b class="g">跌勢中</b>（跌破 20 日線）';
    const on = D.sigs.filter(s => s.on && (s.grade === 'good' || s.grade === 'watch')), onBad = D.sigs.filter(s => s.on && s.grade === 'bad').length;
    const top = D.sigs.filter(s => s.grade === 'good' || s.grade === 'watch');
    const nGood = D.sigs.filter(s => s.grade === 'good').length;
    el.innerHTML = `<h2>中繼訊號預警（上漲中繼／下跌中繼）</h2>
<p>問題：<b>已經在趨勢中</b>時，這個指標出現後，趨勢是不是比較容易延續（${D.h} 個交易日內再創 20 日新高／新低）？網站上 ${new Set(D.sigs.map(s => s.key)).size} 個指標（含組合）兩個方向全部回測、依「效果」排名。</p>
<p>${D.updated} 台指期收盤 <b class="num">${Math.round(D.close).toLocaleString()}</b>、20 日線 ${Math.round(D.ma20).toLocaleString()}：${tr}。
該資料日亮燈（有效／觀察中）：${on.length ? on.map(s => `${s.name}（${(GR[s.grade] || GR.wait)[0]}）`).join('、') : '無'}${onBad ? `；另有 ${onBad} 項 ✗ 指標同向，不算` : ''}。</p>
<p class="muted">分級：<b style="color:#35d07f">✓ 有效</b>＝同距離對照 p&lt;0.05、≥20 段、≥2 個年度方向一致、且通過多重檢定校正（BH q=0.10），只有這一級會進盤後總整理推播（目前 ${nGood} 項）；
<b style="color:#6c9cff">觀察中</b>＝p&lt;0.10 但不夠穩，只在網站顯示；其餘 ✗。不改燈號。</p>
${top.length ? table(top, true) : '<p>目前沒有有效或觀察中的訊號。</p>'}
<details><summary style="cursor:pointer;padding:8px 0;font-size:15px">全部指標延續效果排名（${D.sigs.length} 項）</summary>${table(D.sigs, true)}</details>
<p class="muted">「效果」＝有訊號再創新高低的比例 − 同距離對照（百分點）。「同距離」＝同樣在趨勢中、離 20 日高／低點一樣近的日子（每 0.5% 一格）：貼近高低點本來就容易再創新高低，要贏過這個才算數；
p 用整條訊號循環位移（保留連續亮燈結構）。「天／段」：連續亮燈隔 5 個交易日以上才算新的一段。籌碼資料 2024-01 起（期交所只給近 3 年），價格指標 2019 起。</p>
<details><summary style="cursor:pointer;padding:8px 0;font-size:15px">沒放進排名的指標</summary><ul style="margin:4px 0 0 18px;line-height:1.7">
${(D.not_tested || []).map(x => `<li>${x.name}：${x.why}</li>`).join('')}
<li>微台散戶多空比（一次性分析 2024-08～2026-12）✗：跌勢中散戶極度偏多，之後 10 日再創新低 46% vs 沒偏多 51%、10 日報酬 +2.9% vs −1.7%，反而比較會止跌；極度偏空→再創新高 84% vs 81%（p=0.38）。</li>
</ul></details>`;
  }
  window.TrendCont = {
    mount(el) { const b = el.querySelector('#trendcontSec'); if (!b) return; draw(b); load(() => { const x = document.getElementById('trendcontSec'); if (x) draw(x) }) },
  };
})();
