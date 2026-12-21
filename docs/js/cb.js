/* CB可轉債專頁：均價/破百/ABC水位＋鄭詩翰策略結合判讀。資料 market.json cb（每日盤後自動）。 */
(() => {
  const ld = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d } catch (e) { return d } };
  function render(el) {
    const cb = S.market?.cb;
    let cfg = Object.assign({ avg: '', below: '', date: '' }, ld('txo.cbTemp.v1', {}));
    const avg = cb?.avg ?? (+cfg.avg || null);
    const below = cb?.below_pct ?? (cfg.below === '' ? null : +cfg.below);
    const plan = avg == null ? null
      : avg > 105 && (below == null || below < 40) ? ['A 積極水位', 'r', 'CB均價>105且破百<40%：市場願意給溢價、風險偏好高，鄭詩翰劇本可提高水位']
      : avg < 100 || (below != null && below > 45) ? ['C 保守水位', 'g', 'CB均價<100或破百>45%：CB被當債券賣、風險偏好低，先保守降水位']
      : ['B 中性水位', '', '均價已過105但破百還在40–45%（或均價100–105）：溫度中間，照原劇本、不加碼不恐慌'];
    // 鄭詩翰結合：43MA生命線（台指期日K）
    const bars = (S.market?.kline || []).filter(b => b.c > 0);
    let life = '43MA資料不足';
    if (bars.length >= 43) {
      const ma43 = bars.slice(-43).reduce((a, b) => a + b.c, 0) / 43;
      const close = bars[bars.length - 1].c;
      let streak = 0; for (let i = bars.length - 1; i >= 42; i--) { const m = bars.slice(i - 42, i + 1).reduce((a, b) => a + b.c, 0) / 43; if ((bars[i].c >= m) === (close >= ma43)) streak++; else break; }
      life = close >= ma43 ? `台指期在43MA（${n(ma43)}）上方第${streak}天${streak >= 3 ? '，已站穩＝短波安全期（△普通）' : '，還沒站穩2–3天先觀察'}`
        : `台指期在43MA（${n(ma43)}）下方第${streak}天，短波安全期未到，站回站穩2–3天才轉強`;
    }
    const daysMay = Math.ceil((new Date('2027-05-01') - new Date()) / 864e5);
    const hist = (cb?.history || []).slice(-30).reverse();
    const inp = 'style="width:110px;font-size:16px;padding:7px 9px;background:#151012;border:1px solid var(--line);border-radius:8px;color:var(--ink)"';
    el.innerHTML = `<section class="sec"><h2>⑨ CB可轉債專頁（鄭詩翰CB策略）</h2>
<p class="muted">位置：上方分頁最右邊「⑨ CB可轉債」。CB相關全部統一放這頁，K線頁只留連結。</p>
<div class="kpis">
<div class="kpi"><span>CB均價</span><b class="num" style="font-size:34px">${avg == null ? '–' : avg.toFixed(2)}</b><small>${cb ? `自動 ${cb.d}・${cb.n}/${cb.total}檔` : '手動備援'}</small></div>
<div class="kpi"><span>中位數</span><b class="num" style="font-size:34px">${cb?.median?.toFixed(1) ?? '–'}</b><small>一半CB在這之下</small></div>
<div class="kpi"><span>破百占比</span><b class="num" style="font-size:34px">${below == null ? '–' : below + '%'}</b><small>價格&lt;100的比例</small></div>
<div class="kpi"><span>ABC水位</span><b class="${plan?.[1] || ''}" style="font-size:28px">${plan ? plan[0] : '資料不足'}</b><small>鄭詩翰劇本（待驗證）</small></div>
</div>
<p style="font-size:17px"><b>結合判讀：</b>${plan ? plan[2] : '無CB資料不判讀'}。距A門檻：均價${avg == null ? '–' : (avg > 105 ? '已過105' : '還差' + (105 - avg).toFixed(1))}、破百${below == null ? '–' : (below < 40 ? '已低於40%' : '還差降' + (below - 40).toFixed(1) + '個百分點到40%以下')}；距C警戒：均價跌破100或破百升破45%就轉保守。</p>
<p><b>鄭詩翰其他條件一起看：</b>${life}。CB是風險偏好溫度、43MA是價格位置，兩個都偏多才積極；CB中性＋43MA下方＝不加碼等站回。2027勞動節倒數 ${daysMay} 天（社團主張勞動節後空手、逃命波，待驗證只當日曆）。</p>
<ul class="cmp-why">
<li><b>A積極：</b>均價&gt;105且破百&lt;40%（可提高水位）</li>
<li><b>B中性：</b>均價100–105或破百40–45%（照劇本）← 目前</li>
<li><b>C保守：</b>均價&lt;100或破百&gt;45%（降水位保命）</li>
<li>算法：櫃買中心轉(交)換債發行清單上櫃中 ${cb?.total ?? '—'} 檔，逐檔抓最近收盤（3個月內最後一筆）平均，覆蓋 ${cb ? cb.n + '/' + cb.total : '—'} 檔；每日盤後自動更新、非盤中即時，沒成交用舊收盤。門檻本站整理、非作者公式，歷史每日累積滿1年回測（⑦準確度同步）。不改法人燈號。</li>
</ul>
${hist.length ? `<h3>歷史累積（最近${hist.length}筆）</h3><div class="scroll"><table class="mini"><thead><tr><th>日期</th><th>均價</th><th>中位數</th><th>破百%</th><th>檔數</th></tr></thead><tbody>${hist.map(h => `<tr><td>${h.d}</td><td class="num">${h.avg.toFixed(2)}</td><td>${h.median.toFixed(1)}</td><td>${h.below_pct}%</td><td>${h.n}/${h.total}</td></tr>`).join('')}</tbody></table></div>` : ''}
<form id="cbForm2"><div class="seg">
<label>CB均價 <input id="cbAvg2" type="text" inputmode="decimal" value="${esc(cfg.avg)}" placeholder="例如 103.5" ${inp}></label>
<label>破百占比% <input id="cbBelow2" type="text" inputmode="decimal" value="${esc(cfg.below)}" placeholder="例如 42" ${inp}></label>
<label>資料日期 <input id="cbDate2" type="date" value="${esc(cfg.date)}" ${inp}></label>
<button type="submit" class="pri">儲存手動備援</button><span class="muted">自動值優先，手動只當備援。</span></div></form>
</section>`;
    el.querySelector('#cbForm2').onsubmit = e => { e.preventDefault();
      cfg = { avg: el.querySelector('#cbAvg2').value.trim(), below: el.querySelector('#cbBelow2').value.trim(), date: el.querySelector('#cbDate2').value };
      save('txo.cbTemp.v1', JSON.stringify(cfg)); render(el); };
  }
  P.cb = { render };
  X['page-cb'] = ['CB可轉債怎麼看', '<ul><li>CB均價越高＝市場越願意給溢價、風險偏好高。</li><li>破百占比越高＝越多CB被當債券賣、偏保守。</li><li>A/B/C水位結合鄭詩翰43MA一起看，不要單獨下單。</li></ul>'];
})();
