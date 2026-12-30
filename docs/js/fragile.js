// 脆弱反彈觀察（台股・觀察層・不進燈號，2026-12-24 加入）
// 背景：12/21 量縮大漲後連跌兩天，事前只有黃燈警戒。回測 2019-2026/11
// （backtests/fragile_backtest_20261224.py）沒有任何一組通過樣本外驗證到可進
// 燈號，>=4 分歷史上幾乎沒出現過；本卡只做前向累積驗證，連續 3 個月樣本外
// 優於現有 H1 狀態或 R2 才提案進燈號。分數與結算由
// backtests/fragile_rebound.py 每日盤後重算寫 docs/data/fragile.json
// （daily_settle.py 08:35 呼叫），本檔只顯示、不改燈號計算。
(() => {
  const ONKEY = 'txo.fragile.on';
  let data = null, loading = false;
  const F = v => v == null || !isFinite(v) ? '—'
    : Math.round(v).toLocaleString('zh-TW');
  const S = (v, d = 2) => v == null || !isFinite(v) ? '—'
    : (v > 0 ? '+' : '') + v.toFixed(d);
  const isOn = () => { try { return localStorage.getItem(ONKEY) !== '0' }
    catch (e) { return true } };
  const style = document.createElement('style');
  style.textContent = `.fr-card{line-height:1.8;max-width:100%;overflow-x:clip;overflow-anchor:none;font-variant-numeric:tabular-nums}
.fr-card button{min-height:48px;font-size:16px;font-weight:800;border-radius:10px;padding:10px 14px;margin:4px 8px 4px 0;cursor:pointer;background:#1d2422;color:#eef7f2;border:2px solid #ffb020;max-width:100%;white-space:normal;overflow-wrap:anywhere;line-height:1.35}
.fr-card button.on{background:#ffb020;color:#332200}
.fr-card .fr-row{margin:8px 0;overflow-wrap:anywhere}
.fr-card .fr-score{font-size:28px;font-weight:900}
.fr-card .fr-red{color:#ff4d4f;font-weight:900}
.fr-card .fr-amber{color:#ffb020;font-weight:900}
.fr-card ul{margin:4px 0;padding-left:22px}
@media(max-width:420px){.fr-card button{width:100%;margin-right:0}}`;
  document.head.appendChild(style);
  const setHtml = (el, h) => { if (el && el.innerHTML !== h) el.innerHTML = h; };
  const pts = c => c.pts == null ? '缺值・不計分' : (c.pts ? '● 1 分' : '○ 0 分');

  function compRows(cur) {
    const c = cur.comp;
    const rows = [
      `<li><b>量縮大漲</b>（${pts(c.vol_up)}）：加權 ${S(c.vol_up.ret_pct)}%、`
      + `成交金額 ${F(c.vol_up.amt_yi)} 億、量比前日 `
      + `${c.vol_up.amt_ratio == null ? '—' : c.vol_up.amt_ratio.toFixed(2) + 'x'}。`
      + `漲 ≥1.5% 但金額 ≤0.85x 前日＝漲得兇、錢沒跟上，反彈根基薄。</li>`,
      `<li><b>均線下</b>（${pts(c.below_ma60)}）：加權 ${F(c.below_ma60.close)}、`
      + `60 日均線 ${F(c.below_ma60.ma60)}`
      + (c.below_ma60.tunnel
        ? `、維加斯隧道 ${F(c.below_ma60.tunnel[1])}–${F(c.below_ma60.tunnel[0])}`
          + `（${c.below_ma60.below_tunnel ? '隧道下方' : '隧道上方'}）` : '')
      + `。還在 60MA 下＝中線趨勢未翻多，反彈先當反彈看。</li>`,
      `<li><b>正價差相對高</b>（${pts(c.basis_high)}）：台指期比加權貴 `
      + `${S(c.basis_high.basis_pts, 0)} 點（${S(c.basis_high.basis_pct, 3)}%），`
      + `前 250 日 85 百分位門檻 ${S(c.basis_high.p85_pct, 3)}%。`
      + `期貨溢價相對歷史偏高＝追價情緒熱、或避險買盤墊高，溢價收斂時跌得快。</li>`,
      `<li><b>急漲乖離</b>（${pts(c.surge)}）：5 日漲幅 ${S(c.surge.ret5_pct)}%。`
      + `5 日漲 ≥4% 且還在 60MA 下＝短線衝太快、中線還沒翻多，容易回吐。</li>`,
      `<li><b>外資極端淨空</b>（${pts(c.foreign_short)}）：外資臺股期貨淨部位 `
      + `${F(c.foreign_short.net)} 口，前 250 日 20 百分位門檻 `
      + `${F(c.foreign_short.p20)} 口。淨空極端＝外資避險/看空部位重，`
      + `是狀態警戒、不是隔天必跌（盤後公布、隔日生效）。</li>`,
    ];
    return `<ul>${rows.join('')}</ul>`;
  }

  function gapRows(gap) {
    if (!gap) return '缺口成分讀數缺值（不編造）。';
    const parts = [];
    parts.push(gap.tpex_div
      ? `櫃買背離（${gap.tpex_div.d}）：櫃買 ${S(gap.tpex_div.tpex_pct)}% vs `
        + `加權 ${S(gap.tpex_div.taiex_pct)}%，差 ${S(gap.tpex_div.diff_pp)} 個百分點`
        + (gap.tpex_div.diff_pp < 0 ? `（櫃買比加權弱，中小型先退、廣度變差）` : gap.tpex_div.diff_pp > 0 ? `（櫃買比加權強，中小型跟上、廣度不差）` : `（櫃買與加權同步）`)
      : '櫃買背離：缺值');
    parts.push(gap.twvix
      ? `台VIX（${gap.twvix.d}）：${gap.twvix.v}（已累積 ${gap.twvix.n_days} 日，`
        + `恐慌指數高＝市場買保險貴、波動風險高）`
      : '台VIX：缺值');
    parts.push(gap.margin8
      ? `八大行庫（${gap.margin8.d}）：${S(gap.margin8.eight_banks_yi, 1)} 億`
        + `（正＝買超承接、負＝賣超調節）；融資餘額合計 `
        + `${F(gap.margin8.margin_total_yi)} 億、單日 ${S(gap.margin8.margin_change_yi)} 億`
        + `（散戶槓桿溫度；已累積 ${gap.margin8.n_days} 日）`
      : '八大行庫／融資：缺值');
    return parts.join('；') + '。以上只顯示讀數、不計分（歷史不足 250 日，'
      + '累積滿再回測是否加分）。';
  }

  function judgeHtml(d) {
    const cur = d.current, score = cur.score;
    const lvlCls = score >= 4 ? 'fr-red' : score >= 2 ? 'fr-amber' : '';
    let judge;
    if (score >= 4) {
      judge = '五個脆弱條件幾乎全滿：這種反彈最怕一根長黑就翻臉。'
        + '不追高、反彈減碼節奏，跌破失效價先退，不要把反彈當反轉。';
    } else if (score === 3) {
      judge = '脆弱條件過半：反彈可以看、但根基不穩，追價要小、'
        + '失效價要緊，跌破就先降部位。';
    } else if (score === 2) {
      judge = '有兩個脆弱條件在：還不到警戒，但反彈的品質打折，'
        + '看它會不會再疊加到 3 分以上。';
    } else {
      judge = '脆弱條件少：這張卡目前不警戒，反彈品質相對正常，'
        + '照其他指標與燈號判斷即可。';
    }
    let conflict = '';
    if (cur.daily_bull && score >= 3) {
      const tight = Math.max(cur.prev_low || 0, cur.ma20 || 0);
      conflict = `<div class="fr-row fr-amber">⚠ 偏多但脆弱：日線代理偏多`
        + `（站上 20 日均線 ${F(cur.ma20)} 且 5 日漲幅為正），但脆弱分數 `
        + `${score} 分 ≥3——信心上限壓「中低」、失效價收緊到 `
        + `${F(tight)}（前一日低點 ${F(cur.prev_low)} 與 20MA 取較高者），`
        + `收破就先退、不等原失效價`
        + (score >= 4 ? '；≥4 分再加：不追高、反彈減碼節奏' : '')
        + `。這是紀律降級、只改文案呈現，不改燈號計算。</div>`;
    } else if (score >= 3) {
      conflict = `<div class="fr-row">日線代理目前未偏多（未同時站上 20MA `
        + `${F(cur.ma20)} 與 5 日漲幅為正），衝突降級未觸發；`
        + `若之後日線轉偏多而分數仍 ≥3，信心上限壓中低、失效價收緊。</div>`;
    }
    const change = '什麼情況改變判斷：分數退到 1 分以下＝脆弱解除；'
      + '加權站回 60MA 上方、外資淨空退回門檻上方、正價差收斂到門檻下，'
      + '都是降分訊號；反過來量縮大漲再出現、5 日急漲又疊上來，'
      + '分數衝到 3 分以上就升級警戒。';
    return `<b>對行情判斷【<span class="${lvlCls}">${d.level}</span>】</b>`
      + `（看 1–5 日）：${judge}${change}` + conflict;
  }

  function buildCard(card) {
    card.innerHTML = `<h2>脆弱反彈觀察（台股・觀察・不進燈號）</h2>`
      + `<div class="fr-row"><b>這個觀察做什麼用：</b>抓「漲得很兇、但根基很薄」`
      + `的反彈——量縮大漲、還在 60 日均線下、正價差相對歷史偏高、5 日急漲、`
      + `外資極端淨空，五個條件各 1 分，疊越多越脆弱、越怕一跌就翻臉。`
      + `12/21 就是滿分 5 分，隔天起連跌 853＋1,396 點。<b>看多久：</b>`
      + `每日盤後結算，看 1–5 日，不是中長線方向，也不是做空訊號。</div>`
      + `<div class="fr-row"><button type="button" data-fr-toggle>脆弱反彈觀察・目前開・按了關</button></div>`
      + `<div class="fr-row" data-fr-reading>資料載入中…</div>`
      + `<div class="fr-row" data-fr-judge></div>`
      + `<div class="fr-row" data-fr-acc></div>`;
  }

  function update(card) {
    const on = isOn();
    const tog = card.querySelector('[data-fr-toggle]');
    const t = `脆弱反彈觀察・目前${on ? '開・按了關' : '關・按了開'}`;
    if (tog.textContent !== t) tog.textContent = t;
    tog.classList.toggle('on', on);
    const reading = card.querySelector('[data-fr-reading]');
    const judgeEl = card.querySelector('[data-fr-judge]');
    const accEl = card.querySelector('[data-fr-acc]');
    if (!on) {
      setHtml(reading, '已關閉（只控制本卡顯示，不影響燈號）。');
      setHtml(judgeEl, ''); setHtml(accEl, '');
      return;
    }
    if (!data) return;
    const cur = data.current;
    if (!cur) {
      setHtml(reading, '脆弱反彈資料缺值，暫不判讀（不編造）。');
      setHtml(judgeEl, ''); setHtml(accEl, '');
      return;
    }
    const lvlCls = cur.score >= 4 ? 'fr-red'
      : cur.score >= 2 ? 'fr-amber' : '';
    setHtml(reading,
      `<span class="fr-score ${lvlCls}">${cur.score} / 5 分</span> `
      + `<b class="${lvlCls}">${data.level}</b>（${cur.d} 盤後結算`
      + (cur.scored_n < 5 ? `，僅 ${cur.scored_n} 項可計分、缺值不計分` : '')
      + `）；近 5 日窗最高 <b>${data.win5_max} 分</b>`
      + `（≥4 脆弱警戒、3 脆弱偏高、2 留意）。`
      + compRows(cur)
      + `<b>缺口成分（累積中）：</b>${gapRows(data.gap)}`);
    setHtml(judgeEl, judgeHtml(data));
    const fw = data.forward || {};
    const hist = (data.history || []).slice(-8)
      .map(h => `${h.d.slice(5)} ${h.score}分`).join('、');
    setHtml(accEl,
      `<b>準度與結算（誠實版）：</b>回測 ${data.backtest_ref?.window || ''}：`
      + `${data.backtest_ref?.ge3_5dwin || ''}；${data.backtest_ref?.ge4 || ''}。`
      + `${data.backtest_ref?.verdict || ''}。`
      + `前向累積自 ${fw.since || data.freeze}：≥3 分警戒 ${fw.episodes_ge3 ?? 0} 次`
      + `（抓到大跌 ${fw.hit ?? 0}、假警報 ${fw.false_alarm ?? 0}、`
      + `待結算 ${fw.pending ?? 0}），大跌事件 ${fw.events ?? 0} 次`
      + `（抓到 ${fw.caught ?? 0}、漏報 ${fw.missed ?? 0}）。`
      + `每日 08:35 結算分數/成分與後 1/3/5 日大跌事件。`
      + (hist ? `<br>近 8 日分數：${hist}。` : '')
      + `<br><b>來源與口徑：</b>加權與成交金額證交所 FMTQIK、台指期日K、`
      + `外資臺股期貨未平倉期交所三大法人；百分位用前 250 日（不含今日），`
      + `不用絕對門檻（正價差與外資淨空有年代位移）。本卡觀察層，不進法人燈號。`);
  }

  function mount(force) {
    const route = document.body.dataset.route || location.hash.slice(1);
    let card = document.getElementById('fragile-ind');
    if (route !== 'decision') { card?.remove(); return; }
    const anchor = document.getElementById('tf-judge')
      || document.getElementById('scenario-board')
      || document.getElementById('vol-mtf')
      || document.getElementById('opflow');
    if (!anchor) return;
    if (!data && !loading) {
      loading = true;
      const t = Math.floor(Date.now() / 600000);
      fetch('data/fragile.json?t=' + t, { cache: 'no-store' })
        .then(r => r.ok ? r.json() : null).catch(() => null)
        .then(m => { data = m; loading = false; mount(true); });
    }
    if (!force && window.__userScrolling && window.__userScrolling()) return;
    if (window.getSelection && String(window.getSelection())) return;
    if (!card) {
      card = document.createElement('section');
      card.id = 'fragile-ind';
      card.className = 'sec fr-card';
      buildCard(card);
      anchor.after(card);
    }
    update(card);
  }
  document.addEventListener('click', e => {
    if (!e.target.closest?.('[data-fr-toggle]')) return;
    try { localStorage.setItem(ONKEY, isOn() ? '0' : '1') } catch (err) {}
    mount(true);
  });
  let queued = false;
  new MutationObserver(() => {
    if (queued) return; queued = true;
    requestAnimationFrame(() => { queued = false; mount(); });
  }).observe(document.body, { childList: true, subtree: true });
  addEventListener('hashchange', () => setTimeout(mount, 50));
  mount();
  setInterval(mount, 4000);
})();
