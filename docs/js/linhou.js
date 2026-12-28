// 林浩文外資合成多單代理觀察（觀察層・不進燈號，2026-12-23 加入）
// v3（2026-12-24）：防守事件加第二來源「左頸線回測拒絕」（波波流38,480
// 首筆登錄）與雙來源共振分桶結算；自動頸線代理=前25~5日高（主觀畫線限制明標）。
// v2（2026-12-24）：加「防守位爆量拒絕」觀察事件（作者38,310錨點首筆登錄，
// 自動防守位=昨收上方Call未平倉牆；backtests/defense_reject.py 每日結算，
// 讀 docs/data/defense.json）。賣方身分盤中無法驗證，只結算型態。
// 來源：林浩文 @linhou_8814 2026-12-22 主張「遠月 buy call + sell put 位置 38,310，
// 接下來三天外資盤後持續低吸 call，盤中突破再順勢跟進」。
// 原版算法未公開、原圖只是15分K線圖；期交所法人表無到期月/履約價拆分，算不出遠月成本。
// 本卡代理：①外資 Call 未平倉淨>0 且 Put 未平倉淨<0（BC+SP 狀態）
// ②近3日低吸（Call 交易淨>0 且 Call 未平倉淨不減的天數）
// ③最近月選最大痛點（全市場 OI，非外資專屬，只當位置參考，⑦已列最大痛點✗不判方向）
(() => {
  const ONKEY = 'txo.linhou.on';
  let market = null, chain = null, defense = null, loading = false;
  const F = v => v == null || !isFinite(v) ? '—' : Math.round(v).toLocaleString('zh-TW');
  const S = v => v == null || !isFinite(v) ? '—' : (v > 0 ? '+' : '') + F(v);
  const isOn = () => { try { return localStorage.getItem(ONKEY) !== '0' } catch (e) { return true } };
  function compute(days) {
    if (!days || days.length < 4) return null;
    const last = days[days.length - 1];
    const state = last.call_oi > 0 && last.put_oi < 0;
    let low = 0; const lowDays = [];
    for (let i = days.length - 3; i < days.length; i++) {
      const ok = days[i].call_trade > 0 && days[i].call_oi >= days[i - 1].call_oi;
      if (ok) low++; lowDays.push({ d: days[i].d, trade: days[i].call_trade, ok });
    }
    let streak = 0;
    for (let i = days.length - 1; i >= 0; i--) {
      if (days[i].call_oi > 0 && days[i].put_oi < 0) streak++; else break;
    }
    return { last, state, low, lowDays, streak };
  }
  window.__txoLinhou = { compute };
  const style = document.createElement('style');
  style.textContent = `.lh-card{line-height:1.8;max-width:100%;overflow-x:clip;overflow-anchor:none;font-variant-numeric:tabular-nums}
.lh-card button{min-height:48px;font-size:16px;font-weight:800;border-radius:10px;padding:10px 14px;margin:4px 8px 4px 0;cursor:pointer;background:#1d2422;color:#eef7f2;border:2px solid #ba68c8;max-width:100%;white-space:normal;overflow-wrap:anywhere;line-height:1.35}
.lh-card button.on{background:#ba68c8;color:#2a0a33}
.lh-card .lh-row{margin:8px 0;overflow-wrap:anywhere}
@media(max-width:420px){.lh-card button{width:100%;margin-right:0}}`;
  document.head.appendChild(style);
  const setHtml = (el, h) => { if (el && el.innerHTML !== h) el.innerHTML = h; };
  function buildCard(card) {
    card.innerHTML = `<h2>外資合成多單代理（林浩文・觀察・不進燈號）</h2>`
      + `<div class="lh-row"><b>這個觀察做什麼用：</b>外資同時「買 Call（買上漲機會）＋賣 Put（賭不會大跌）」等於先布一張偏多的合成多單，看的是中長線布局有沒有撤。價格還沒突破位置前不抄底，突破＋持續低吸才升級。<b>看多久：</b>每日盤後更新，看數日到數週（遠月布局），不是盤中訊號。</div>`
      + `<div class="lh-row"><button type="button" data-lh-toggle>合成多單代理・目前開・按了關</button></div>`
      + `<div class="lh-row" data-lh-reading>資料載入中…</div>`
      + `<div class="lh-row" data-lh-judge></div>`
      + `<div class="lh-row" data-lh-defense>防守位爆量拒絕：資料載入中…</div>`
      + `<div class="lh-row"><b>來源與口徑（代理版、非原版）：</b>林浩文 2026-12-22 主張遠月 BC+SP 位置 38,310（12/17 籌碼），三天持續低吸 Call、突破再跟進；原版算法未公開，公開法人表是全到期月合計、無履約價，算不出他的遠月成本。本卡用期交所三大法人選擇權表代理：狀態＝外資 Call 未平倉淨&gt;0 且 Put 未平倉淨&lt;0；低吸＝當日 Call 交易淨&gt;0 且 Call 未平倉淨不減（結算/轉倉日交易淨會被污染，僅供參考）；位置＝最近月選最大痛點（全市場未平倉、非外資專屬，⑦準確度已列最大痛點✗，只當位置參考不判方向）。外資期貨若仍大淨空，選擇權偏多也可能只是避險，不能單看本卡翻多。回測 2024–2026 此狀態後 20 日勝 97% 均 +5.92%，但進入事件僅 9 次、多在多頭年，待驗證。每日 08:35 結算 1/5/20 日。</div>`;
  }
  function update(card) {
    const on = isOn();
    const tog = card.querySelector('[data-lh-toggle]');
    const t = `合成多單代理・目前${on ? '開・按了關' : '關・按了開'}`;
    if (tog.textContent !== t) tog.textContent = t;
    tog.classList.toggle('on', on);
    const reading = card.querySelector('[data-lh-reading]');
    const judgeEl = card.querySelector('[data-lh-judge]');
    if (!on) { setHtml(reading, '已關閉（只控制本卡顯示，不影響燈號）。'); setHtml(judgeEl, ''); setHtml(card.querySelector('[data-lh-defense]'), ''); return; }
    if (!market) return;
    const r = compute(market.linhou?.days);
    if (!r) { setHtml(reading, '外資選擇權逐日資料不足，暫不判讀（不編造）。'); setHtml(judgeEl, ''); return; }
    const far = chain?.far, px = chain?.underlying?.price;
    const farTxt = far
      ? `最近月選 ${far.code}（${far.expiry_date} 到期）最大痛點 <b style="color:#ba68c8">${F(far.max_pain)}</b>${px ? `，台指期 ${F(px)} 距它 ${S(px - far.max_pain)} 點` : ''}；Call OI 加權履約價 ${F(far.call_wavg_k)}、Put ${F(far.put_wavg_k)}`
      : '遠月最大痛點資料未取得';
    setHtml(reading,
      `<b>目前讀數（${r.last.d} 盤後）：</b>外資 Call 未平倉淨 <b>${S(r.last.call_oi)} 口</b>、Put 未平倉淨 <b>${S(r.last.put_oi)} 口</b>，BC+SP 狀態${r.state ? `<b style="color:#66bb6a">成立（連續 ${r.streak} 天）</b>` : '<b style="color:#ef5350">未成立</b>'}。`
      + `<br>近3日低吸 <b>${r.low}/3 天</b>（${r.lowDays.map(x => `${x.d.slice(5)} Call交易淨${S(x.trade)}${x.ok ? '✓' : '✗'}`).join('、')}）。`
      + `<br>${farTxt}。`);
    const judge = !r.state
      ? '合成多單狀態未成立，外資選擇權沒有偏多布局，不用這套找買點。'
      : r.low >= 2
        ? `狀態成立且近3日有低吸，布局沒撤；等價格站上位置${far ? ` ${F(far.max_pain)}` : ''} 且 Call 續增才升級偏多，沒突破前不抄底。`
        : '狀態成立但近3日低吸不足（Call 沒持續買），比較像舊部位還在、沒有新錢進來，先觀察不跟進；要看到低吸恢復＋價格突破位置才升級。';
    setHtml(judgeEl, `<b>對行情判斷【${r.state ? (r.low >= 2 ? '布局延續・等突破' : '狀態在・低吸不足') : '未成立'}】</b>（數日到數週）：${judge}本卡觀察層，不進法人燈號。`);
    const defEl = card.querySelector('[data-lh-defense]');
    if (defEl) {
      if (!defense) setHtml(defEl, '<b>防守位爆量拒絕（觀察）：</b>結算資料未取得，暫不判讀（不編造）。');
      else {
        const w = defense.wall, ev = defense.events || [], fs = defense.forward_stats || {};
        const bt = defense.backtest?.chosen, base = defense.backtest?.baseline;
        const neck = defense.neckline, nbt = defense.backtest?.neckline, by = fs.by_bucket || {};
        const lastEv = ev[ev.length - 1];
        const bucket = (label, b) => `${label} ${b?.events ?? 0}筆${b?.d5?.n ? `（後5日跌率${b.d5.down}%、均${b.d5.avg > 0 ? '+' : ''}${b.d5.avg}%）` : ''}`;
        const pct = v => v == null ? '—' : (v > 0 ? '+' : '') + v + '%';
        setHtml(defEl,
          `<b>防守位爆量拒絕（觀察・不進燈號）：</b>價格衝到防守位附近爆量、又收回防守位下方，代表那個價位有人大量賣（或多單停利）；賣方是誰盤中看不到，作者說的「外資預掛空單」無法驗證，本卡只結算型態後走勢。<b>看多久：</b>觸發後 1/3/5 日。`
          + `<br>自動防守位（昨收上方 Call 未平倉牆）：${w ? `<b>${F(w.defense)}</b>（未平倉 ${F(w.oi)} 口，${w.chain_date} 盤後、昨收 ${F(w.base_price)} 基準）` : '未取得'}；今日狀態：<b>${defense.today_status || '尚未觸發'}</b>。`
          + `<br>左頸線來源（波波流案例）：前期整理區上緣被跌破後、反彈回測頸線沒站上叫頸線回測拒絕；頸線是型態主觀畫線，自動代理用前25~5日最高價，不會和作者畫的完全相同。目前自動頸線：${neck ? `<b>${F(neck.defense)}</b>（${neck.formed} 高點、昨收 ${F(neck.base_price)} 上方）` : '無（前期高點離昨收太遠，不硬湊）'}；今日狀態：<b>${defense.neck_status || '尚未觸發'}</b>。`
          + (lastEv ? `<br>最新登錄事件：${lastEv.date} 位階 <b>${F(lastEv.defense)}</b>（${lastEv.source}${lastEv.resonance ? '・<b>雙來源共振</b>' : ''}），高 ${F(lastEv.high)}${lastEv.vol_ratio ? `、量比 ${lastEv.vol_ratio} 倍` : ''}，${lastEv.status}${lastEv.close ? `，當日收 ${F(lastEv.close)}` : ''}；後1日 ${pct(lastEv.ret1)}、後3日 ${pct(lastEv.ret3)}、後5日 ${pct(lastEv.ret5)}。` : '')
          + `<br>前向結算分來源不混算：${bucket('OI牆來源', by.oi)}、${bucket('頸線來源', by.neck)}、${bucket('雙來源共振', by.resonance)}；已結算5日共 ${fs.settled5 ?? 0} 筆。`
          + (bt ? `<br>歷史回測（日線代理，防守=前20日高）：${bt.n} 次，後5日跌率 ${bt.d5.down}%、均 ${pct(bt.d5.avg)}，基準跌 ${base.d5.down}%、均 ${pct(base.d5.avg)}——<b>偏空解讀不被歷史支持</b>，比較像買盤吸收，樣本小只觀察累積，不可單靠它做空。` : '')
          + (nbt ? `<br>頸線回測（日線代理，頸線=前25~5日高且曾跌離2%）：${nbt.n} 次，後5日跌率 ${nbt.d5.down}%、均 ${pct(nbt.d5.avg)}——樣本更小、偏空同樣不被支持。每日 08:35 自動結算。` : ''));
      }
    }
  }
  function mount(force) {
    const route = document.body.dataset.route || location.hash.slice(1);
    const detail = document.getElementById('multik-detail');
    const detailOpen = detail && !detail.hidden && detail.innerHTML;
    let card = document.getElementById('linhou-ind');
    if (route !== 'kline' || detailOpen) { card?.remove(); return; }
    const nav = document.getElementById('multik-nav'), settings = document.getElementById('k-settings');
    if (!nav && !settings) return;
    if (!market && !loading) { loading = true;
      const t = Math.floor(Date.now() / 600000);
      Promise.all([
        fetch('data/market.json?t=' + t, { cache: 'no-store' }).then(r => r.json()).catch(() => null),
        fetch('data/chain.json?t=' + t, { cache: 'no-store' }).then(r => r.json()).catch(() => null),
        fetch('data/defense.json?t=' + t, { cache: 'no-store' }).then(r => r.json()).catch(() => null)
      ]).then(([m, c, df]) => { market = m; chain = c; defense = df; loading = false; mount(true); });
    }
    if (!force && window.__userScrolling && window.__userScrolling()) return;
    if (window.getSelection && String(window.getSelection())) return;
    if (!card) { card = document.createElement('section'); card.id = 'linhou-ind'; card.className = 'sec lh-card'; buildCard(card);
      const anchor = document.getElementById('rollover-ind') || document.getElementById('buare-ind');
      if (anchor) anchor.after(card); else nav ? nav.after(card) : settings.before(card); }
    update(card);
  }
  document.addEventListener('click', e => {
    if (!e.target.closest?.('[data-lh-toggle]')) return;
    try { localStorage.setItem(ONKEY, isOn() ? '0' : '1') } catch (err) {}
    mount(true);
  });
  let queued = false;
  new MutationObserver(() => { if (queued) return; queued = true;
    requestAnimationFrame(() => { queued = false; mount(); }); })
    .observe(document.body, { childList: true, subtree: true });
  addEventListener('hashchange', () => setTimeout(mount, 50));
  mount();
  setInterval(mount, 4000);
})();
