// 皓角護盤背離觀察（台股・觀察層・不進燈號，2026-12-24 加入）
// 來源：游庭皓《財經皓角》2026-12-23 貼文。大跌日外資買超、投信賣超＝
// 背離（跌>=1.5%＋外資>0＋投信<0，上市口徑）。回測 2005~2026 背離僅
// 17/401 個大跌日，短線無優勢、20 日中位較好但樣本太小，只前向累積
// 驗證（backtests/haojiao_divergence.py，daily_settle 每日盤後重算
// docs/data/haojiao.json）。臺銀買台積電分點無免費歷史來源，不編造。
(() => {
  const ONKEY = 'txo.haojiao.on';
  let data = null, loading = false;
  const S = (v, d = 1) => v == null || !isFinite(v) ? '—'
    : (v > 0 ? '+' : '') + v.toFixed(d);
  const isOn = () => { try { return localStorage.getItem(ONKEY) !== '0' }
    catch (e) { return true } };
  const style = document.createElement('style');
  style.textContent = `.hj-card{line-height:1.8;max-width:100%;overflow-x:clip;overflow-anchor:none;font-variant-numeric:tabular-nums}
.hj-card button{min-height:48px;font-size:16px;font-weight:800;border-radius:10px;padding:10px 14px;margin:4px 8px 4px 0;cursor:pointer;background:#1d2422;color:#eef7f2;border:2px solid #ffb020;max-width:100%;white-space:normal;overflow-wrap:anywhere;line-height:1.35}
.hj-card button.on{background:#ffb020;color:#332200}
.hj-card .hj-row{margin:8px 0;overflow-wrap:anywhere}
.hj-card .hj-big{font-size:24px;font-weight:900}
.hj-card .hj-amber{color:#ffb020;font-weight:900}
.hj-card table{border-collapse:collapse;font-size:14px}
.hj-card td,.hj-card th{padding:2px 8px 2px 0;text-align:right}
.hj-card td:first-child,.hj-card th:first-child{text-align:left}
@media(max-width:420px){.hj-card button{width:100%;margin-right:0}}`;
  document.head.appendChild(style);
  const setHtml = (el, h) => { if (el && el.innerHTML !== h) el.innerHTML = h; };

  function buildCard(card) {
    card.innerHTML = `<h2>皓角護盤背離觀察（台股・觀察・不進燈號）</h2>`
      + `<div class="hj-row"><b>這個觀察做什麼用：</b>游庭皓 12/23 的論點——`
      + `大跌那天外資反而買超、賣壓來自本土投信（ETF／主動基金贖回倒貨），`
      + `政府護盤（臺銀大買台積電）防的是本土法人、不是外資撤出。這張卡每天`
      + `盤後檢查這種「外資買、投信賣」背離有沒有出現、投信賣壓有多大、`
      + `八大行庫有沒有進場承接。<b>看多久：</b>盤後資料，看後 1／5／20 日，`
      + `不是盤中訊號、也不是買進訊號——歷史上背離後短線沒有優勢。</div>`
      + `<div class="hj-row"><button type="button" data-hj-toggle>皓角護盤背離觀察・目前開・按了關</button></div>`
      + `<div class="hj-row" data-hj-reading>資料載入中…</div>`
      + `<div class="hj-row" data-hj-judge></div>`
      + `<div class="hj-row" data-hj-acc></div>`;
  }

  function evRows(list, label) {
    if (!list || !list.length) return `${label}：尚無事件。`;
    const f = v => v == null ? '待結算' : S(v, 2) + '%';
    return `${label}：` + list.map(r =>
      `${r.d}（跌${S(r.chg, 2)}%、外資${S(r.foreign_yi, 0)}億、`
      + `投信${S(r.trust_yi, 0)}億；後1日${f(r.r1)}、5日${f(r.r5)}、`
      + `20日${f(r.r20)}）`).join('；') + '。';
  }

  function update(card) {
    const on = isOn();
    const tog = card.querySelector('[data-hj-toggle]');
    const t = `皓角護盤背離觀察・目前${on ? '開・按了關' : '關・按了開'}`;
    if (tog.textContent !== t) tog.textContent = t;
    tog.classList.toggle('on', on);
    const reading = card.querySelector('[data-hj-reading]');
    const judgeEl = card.querySelector('[data-hj-judge]');
    const accEl = card.querySelector('[data-hj-acc]');
    if (!on) {
      setHtml(reading, '已關閉（只控制本卡顯示，不影響燈號）。');
      setHtml(judgeEl, ''); setHtml(accEl, '');
      return;
    }
    if (!data) return;
    const cur = data.current;
    if (!cur) {
      setHtml(reading, '背離觀察資料缺值，暫不判讀（不編造）。');
      setHtml(judgeEl, ''); setHtml(accEl, '');
      return;
    }
    const eb = data.eight_banks;
    const ty = (data.taiyin_tsmc?.logged || [])
      .map(x => `${x.d} 臺銀買超台積電 ${x.lots.toLocaleString('zh-TW')} 張`)
      .join('；');
    setHtml(reading,
      `<span class="hj-big ${cur.is_divergence ? 'hj-amber' : ''}">`
      + `${cur.is_divergence ? '背離成立' : '未背離'}</span> `
      + `（${cur.d} 盤後）加權 ${S(cur.chg, 2)}% 收 `
      + `${Math.round(cur.close).toLocaleString('zh-TW')}；`
      + `外資現貨 <b>${S(cur.foreign_yi)} 億</b>、投信 <b>${S(cur.trust_yi)} 億</b>`
      + `（投信賣壓近 2 年第 ${cur.trust_rank_2y} 重／${cur.trust_n_2y} 日，`
      + `規模隨年代放大、只跟近 2 年比）。近 5 日累計外資 ${S(cur.foreign_5d_yi)} 億、`
      + `投信 ${S(cur.trust_5d_yi)} 億。`
      + (eb ? `<br>八大行庫（${eb.d}，CubeLV 口徑）：<b>${S(eb.eight_banks_yi)} 億</b>`
        + `（正＝買超承接、負＝賣超調節；已累積 ${eb.n_days} 日，`
        + `大跌日大買＝護盤承接的代理讀數）。` : '<br>八大行庫：缺值。')
      + `<br>臺銀買台積電（分點）：${ty || '無登錄'}。`
      + `${data.taiyin_tsmc?.note || ''}。`);
    setHtml(judgeEl, cur.is_divergence
      ? `<b>對行情判斷【留意・不追空也不搶反彈】</b>（看 1–20 日）：`
        + `賣壓主體是本土投信、外資站在買方，結構上不是外資撤退型崩跌；`
        + `但歷史背離後 1／5 日中位報酬接近 0（不保證隔天反彈，`
        + `2025-04-07 背離隔天還跌 4%），20 日中位 +2.19% 樣本僅 16 次。`
        + `投信若連續大賣（贖回壓力未消）跌勢可能延長；投信賣壓收斂、`
        + `八大行庫續買，才偏向賣壓出清。照燈號與失效價紀律，不單靠本卡進場。`
      : `<b>對行情判斷【本卡不警戒】</b>：最新資料日（${cur.d}）不是「大跌＋外資買＋投信賣」`
        + `背離結構（定義：跌 ≥1.5%、外資買超、投信賣超）。盯投信賣壓排名`
        + `與八大行庫方向即可，方向判斷照其他指標與燈號。`);
    const fw = data.forward || {};
    setHtml(accEl,
      `<b>準度與結算（誠實版）：</b>回測 ${data.backtest_ref?.window || ''}：`
      + `${data.backtest_ref?.div || ''}。${data.backtest_ref?.verdict || ''}。`
      + `<br>${evRows(fw.pre_freeze, '凍結前最近背離')}`
      + `<br>${evRows(fw.events, `前向累積（自 ${fw.since || data.freeze}）`)}`
      + `每日盤後自動結算後 1／5／20 日，事件累積滿 10 次再評分級。`
      + `<br><b>來源與口徑：</b>${data.source || ''}；背離定義凍結不調參。`
      + `本卡觀察層，不進法人燈號。`);
  }

  function mount(force) {
    const route = document.body.dataset.route || location.hash.slice(1);
    let card = document.getElementById('haojiao-ind');
    if (route !== 'decision') { card?.remove(); return; }
    const anchor = document.getElementById('fragile-ind')
      || document.getElementById('tf-judge')
      || document.getElementById('scenario-board');
    if (!anchor) return;
    if (!data && !loading) {
      loading = true;
      const t = Math.floor(Date.now() / 600000);
      fetch('data/haojiao.json?t=' + t, { cache: 'no-store' })
        .then(r => r.ok ? r.json() : null).catch(() => null)
        .then(m => { data = m; loading = false; mount(true); });
    }
    if (!force && window.__userScrolling && window.__userScrolling()) return;
    if (window.getSelection && String(window.getSelection())) return;
    if (!card) {
      card = document.createElement('section');
      card.id = 'haojiao-ind';
      card.className = 'sec hj-card';
      buildCard(card);
      anchor.after(card);
    }
    update(card);
  }
  document.addEventListener('click', e => {
    if (!e.target.closest?.('[data-hj-toggle]')) return;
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
