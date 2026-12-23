/* 中繼訊號預警（上漲中繼／下跌中繼）：已經在趨勢中時，哪些籌碼訊號讓趨勢比較容易延續。
   資料 data/trendcont.json 由 backtests/trend_cont.py live 每日產生。只顯示：不改燈號、不推播（目前沒有訊號達「有效」）。 */
(function () {
  let D = null, loading = false;
  const pct = v => v == null ? '–' : v.toFixed(0) + '%';
  const sg = v => v == null ? '–' : (v > 0 ? '+' : '') + v.toFixed(1) + '%';
  const GR = { good: ['✓ 有效', '#35d07f'], watch: ['觀察中', '#6c9cff'], bad: ['✗ 不行', '#ff4d4f'], wait: ['樣本不足', '#8a8f98'] };
  function load(cb) {
    if (D || loading) return;
    loading = true;
    fetch('data/trendcont.json?t=' + Math.floor(Date.now() / 600000), { cache: 'no-store' })
      .then(r => r.ok ? r.json() : null).then(j => { D = j; loading = false; cb && cb() })
      .catch(() => { loading = false });
  }
  function rows(side) {
    return D.sigs.filter(s => s.side === side).map(s => {
      const g = GR[s.grade] || GR.wait;
      const today = s.pct == null ? '–' : `${s.pct}%${s.on ? ' <b style="color:#ff8a3d">● 亮</b>' : ''}`;
      return `<tr><td style="white-space:normal;min-width:170px">${s.name}</td><td class="num">${today}</td>
<td class="num">${s.n}／${s.ep}</td>
<td class="num">${pct(s.new)}</td><td class="num">${pct(s.new_o)}</td><td class="num">${pct(s.new_m)}</td>
<td class="num">${pct(s.far)} / ${pct(s.far_o)}</td><td class="num">${sg(s.ret)} / ${sg(s.ret_o)}</td>
<td class="num">${s.p_match ?? '–'}</td><td><b style="color:${g[1]}">${g[0]}</b></td></tr>`;
    }).join('');
  }
  function table(side) {
    const w = side > 0 ? '高' : '低', t = side > 0 ? '上漲中繼（收盤在 20 日線之上）' : '下跌中繼（收盤在 20 日線之下）';
    return `<h3 style="margin:14px 0 6px">${t}</h3>
<div class="scroll"><table class="mini" style="white-space:nowrap"><thead><tr><th>訊號</th><th>今日百分位</th><th>天／段</th>
<th>10日再創新${w}</th><th>沒訊號</th><th>同距離對照</th><th>再走≥3%（有/沒）</th><th>10日報酬（有/沒）</th><th>p（配對）</th><th>分級</th></tr></thead>
<tbody>${rows(side)}</tbody></table></div>`;
  }
  function draw(el) {
    if (!D) { el.innerHTML = '<h2>中繼訊號預警（上漲中繼／下跌中繼）</h2><p class="muted">讀取中…</p>'; return }
    const tr = D.trend > 0 ? '<b class="r">漲勢中</b>（站上 20 日線）' : '<b class="g">跌勢中</b>（跌破 20 日線）';
    const on = D.sigs.filter(s => s.on);
    el.innerHTML = `<h2>中繼訊號預警（上漲中繼／下跌中繼）</h2>
<p>問題：<b>已經在趨勢中</b>時，這個籌碼訊號出現後，趨勢是不是比較容易延續（${D.h} 個交易日內再創 20 日新高／新低）？</p>
<p>${D.updated} 台指期收盤 <b class="num">${Math.round(D.close).toLocaleString()}</b>、20 日線 ${Math.round(D.ma20).toLocaleString()}：${tr}。
今日亮燈：${on.length ? on.map(s => `<b>${s.name}</b>（${(GR[s.grade] || GR.wait)[0]}）`).join('、') : '無'}。</p>
<p class="muted">目前<b>沒有任何訊號達「有效」</b>（同距離配對 p&lt;0.05、≥20 段、≥2 個年度方向一致），所以這一類不推播、不進燈號；
「觀察中」只代表有一點跡象但樣本少，不要單獨當進出依據。</p>
${table(1)}${table(-1)}
<p class="muted">「同距離對照」＝同樣在趨勢中、離 20 日高／低點一樣近的日子：訊號日如果本來就比較貼近高低點，自然比較容易再創新高低，要贏過這個才算數。
「天／段」：連續亮燈只算一段（隔 5 個交易日以上才算新的一段）。資料：期交所三大法人（2024-01 起）、台指期日K。</p>
<details><summary style="cursor:pointer;padding:8px 0;font-size:15px">另外測過、不行的（2026-12-23）</summary>
<ul style="margin:4px 0 0 18px;line-height:1.7">
<li>微台散戶多空比極度偏多 → 下跌中繼 ✗：跌勢中散戶偏多，之後 10 日再創新低 46% vs 沒偏多 51%、10 日報酬 +2.9% vs −1.7%，<b>反而比較會止跌</b>；4 種跌勢定義、2 種門檻都一樣（p=0.58–0.72）。</li>
<li>微台散戶極度偏空 → 上漲中繼 ✗：再創新高 84% vs 81%（p=0.38）。</li>
<li>收盤突破壓力牆（call 未平倉最大）／跌破支撐牆（put 未平倉最大），2019–2026：看起來再創新高 86% vs 74%（p&lt;0.001）、新低 61% vs 50%（p=0.03），
但和「同樣貼近高低點」的日子比只有 86% vs 85%（p=0.36）、62% vs 66%（p=0.79），<b>只是因為突破日本來就靠近高低點</b>，再走 ≥3% 的機率也沒有比較高。</li>
</ul></details>`;
  }
  window.TrendCont = {
    mount(el) { const b = el.querySelector('#trendcontSec'); if (!b) return; draw(b); load(() => { const x = document.getElementById('trendcontSec'); if (x) draw(x) }) },
  };
})();
