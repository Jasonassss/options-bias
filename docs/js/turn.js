/* 轉折警示：讀 data/signals.json（每天盤後由 build_signals.py 算好），顯示在總覽最上面，並在有新警示時提醒 */
const Turn = (() => {
  let D = null, loading = null;
  const KIND = {
    bottom: ['低點／轉強訊號', 'up'], risk: ['風險警示', 'hl'], regime: ['目前格局', ''], season: ['季節性', 'hl'],
  };
  const GRADE = { B: '有條件可用', 'B-': '有條件可用（短線不準）', C: '證據弱，僅供參考', '—': '' };
  const SEEN = 'turnSeen.v1';
  const seen = () => { try { return JSON.parse(localStorage.getItem(SEEN) || '[]') } catch (e) { return [] } };
  const keyOf = a => a.id + '@' + a.date;

  async function load() {
    if (D) return D;
    loading ||= getJSON('data/signals.json?t=' + Math.floor(Date.now() / 600000), 8000)
      .then(j => (D = j)).catch(() => (D = { alerts: [], history: [], strategies: {}, error: true }));
    await loading;
    notifyNew();
    if (typeof renderAll === 'function' && (S.route === 'overview' || S.route === 'turn')) renderAll(true);
    return D;
  }

  // 有新的「低點／風險」警示：頁面提示＋（有開權限的話）系統通知
  function notifyNew() {
    if (!D?.alerts?.length) return;
    const old = new Set(seen());
    const fresh = D.alerts.filter(a => (a.kind === 'bottom' || a.kind === 'risk') && !old.has(keyOf(a)));
    if (!fresh.length) return;
    const msg = fresh.map(a => a.title).join('、');
    const t = document.getElementById('toast');
    if (t) { t.textContent = '轉折警示：' + msg; t.classList.add('on'); setTimeout(() => t.classList.remove('on'), 6000) }
    if ('Notification' in window && Notification.permission === 'granted') {
      try { new Notification('台指轉折警示', { body: msg + `（${D.data_date} 盤後）`, icon: 'icon-192.png', tag: 'turn-' + D.data_date }) } catch (e) {}
    }
    localStorage.setItem(SEEN, JSON.stringify([...old, ...fresh.map(keyOf)].slice(-200)));
  }

  const card = a => {
    const [kname, kc] = KIND[a.kind] || ['', ''];
    return `<div class="sig"><div><b>${esc(a.title)}</b><span class="bd ${kc}">${kname}</span></div>
<p>${esc(a.plain)}</p>
${a.detail ? `<p class="muted">${esc(a.date)}：${esc(a.detail)}${a.strong ? '（Call 同時增加，訊號較強）' : ''}</p>` : `<p class="muted">${esc(a.date)}</p>`}
${a.regime_note ? `<p class="warn">⚠ ${esc(a.regime_note)}</p>` : ''}
<p class="muted">看多久：${esc(a.horizon)}・${esc(GRADE[a.grade] || '')}</p></div>`;
  };

  const CYC = [['short', '短週期轉折', '看 1 天～1 個月'], ['long', '大週期轉折', '看 1 個月～1 年']];
  function block(list, cyc) {
    const [, name, span] = CYC.find(c => c[0] === cyc);
    const reg = list.find(a => a.kind === 'regime');
    const act = list.filter(a => a.kind !== 'regime');
    const strong = act.filter(a => a.kind === 'bottom' && a.grade !== 'C');
    const head = strong.length ? '有低點／轉強訊號' : act.some(a => a.kind === 'risk') ? '有風險警示'
      : act.some(a => a.kind === 'bottom') ? '有偏多訊號（證據較弱）' : act.length ? '季節性提醒' : reg ? '空頭格局，還沒有轉折訊號' : '沒有訊號';
    return `<h3 class="cyc">${name}<small>${span}</small>：${head}</h3>
${reg ? `<p><span class="bd">${esc(reg.title)}</span> ${esc(reg.detail || '')}：${esc(reg.plain)}</p>` : ''}
${act.length ? `<div class="sigs">${act.map(card).join('')}</div>` : '<p class="muted">這個週期最新資料日沒有出現回測有效的訊號。</p>'}`;
  }
  function ovCard(hideTitle) {
    if (!D) { load(); return '' }
    if (D.error) return '';
    const cyc = a => a.cycle || (D.strategies[a.id]?.cycle) || 'short';
    return `<section class="sec turn">${hideTitle ? '' : '<h2>轉折警示</h2>'}
${CYC.map(([c]) => block(D.alerts.filter(a => cyc(a) === c), c)).join('')}
<p class="muted">${esc(D.data_date || '')} 盤後計算。<a href="#turn">看全部策略、歷史紀錄、開啟通知 →</a></p></section>`;
  }

  function page(el) {
    if (!D) { el.innerHTML = '<p class="muted">載入中…</p>'; load(); return }
    if (D.error) { el.innerHTML = '<p class="muted">還沒有轉折警示資料（data/signals.json），等下一次盤後更新。</p>'; return }
    const on = new Set(D.alerts.map(a => a.id));
    const lastHit = id => [...(D.history || [])].reverse().find(h => h.id === id)?.d;
    const stratOf = cyc => Object.entries(D.strategies).filter(([, x]) => (x.cycle || 'short') === cyc).map(([id, x]) => {
      const [kname, kc] = KIND[x.kind] || ['', ''];
      const lh = lastHit(id);
      return `<div class="sig"><div><b>${esc(x.title)}</b><span class="bd ${on.has(id) ? 'up' : ''}">${on.has(id) ? '觸發中' : '未觸發'}</span></div>
<p><span class="bd ${kc}" style="margin-left:0">${kname}</span> ${x.grade !== '—' ? `<span class="bd">${esc(GRADE[x.grade])}</span>` : ''}</p>
<p><b>條件：</b>${esc(x.rule)}</p><p>${esc(x.plain)}</p><p class="muted"><b>回測：</b>${esc(x.stats)}</p>
<p class="muted">看多久：${esc(x.horizon)}${lh ? `・最近一次：${esc(lh)}` : ''}</p></div>`;
    }).join('');
    const strat = CYC.map(([c, name, span]) => `<h3 class="cyc">${name}<small>${span}</small></h3><div class="sigs">${stratOf(c)}</div>`).join('');
    const hist = (D.history || []).slice().reverse().slice(0, 40)
      .map(h => `<tr><td>${esc(h.d)}</td><td>${(D.strategies[h.id]?.cycle === 'long') ? '大週期' : '短週期'}</td><td>${esc(D.strategies[h.id]?.title || h.id)}</td></tr>`).join('');
    const perm = !('Notification' in window) ? '這個瀏覽器不支援通知。iPhone 要先「加入主畫面」，從主畫面打開才能開通知。'
      : Notification.permission === 'granted' ? '已開啟：之後打開這個網頁時，有新的警示會跳系統通知。'
      : Notification.permission === 'denied' ? '通知被封鎖了，要到瀏覽器設定裡把這個網站的通知打開。' : '';
    el.innerHTML = `<section class="hero"><h1>轉折警示</h1><p>只放回測過、至少「有條件有用」的策略。每天盤後自動計算；不是買賣建議。</p></section>
${ovCard(true).replace('<a href="#turn">看全部策略、歷史紀錄、開啟通知 →</a>', '')}
<section class="sec"><h2>通知</h2><p>${perm || '開啟後，打開這個網頁時如果有新的低點訊號或風險警示，會跳出系統通知。'}</p>
${'Notification' in window && Notification.permission === 'default' ? '<button class="pill" id="turnNotify">開啟通知</button>' : ''}
<p class="muted">網頁本身沒辦法在你沒打開時主動推播；要手機背景推播，需要另外接推播服務。</p></section>
<section class="sec"><h2>高點／轉空訊號</h2><p>${esc(D.no_top_note || '')}</p></section>
<section class="sec"><h2>全部策略（${Object.keys(D.strategies).length} 條）</h2>${strat}</section>
<section class="sec"><h2>最近一年觸發紀錄</h2>${hist ? `<div class="scroll"><table class="mini"><tr><th>日期</th><th>週期</th><th>訊號</th></tr>${hist}</table></div>` : '<p class="muted">最近一年沒有觸發。</p>'}</section>
<p class="muted">資料：加權指數 ${esc(D.sources?.taiex)}、台指 VIX 與外資選擇權 ${esc(D.sources?.vix)}、外資現貨買賣超 ${esc(D.sources?.foreign_spot)}。策略來源與完整回測在 GitHub 專案的 STRATEGIES.md。</p>`;
    const b = el.querySelector('#turnNotify');
    if (b) b.onclick = async () => { await Notification.requestPermission(); page(el) };
  }

  P.turn = { render: page };
  X['page-turn'] = ['轉折警示怎麼看', '<ul><li>分成「短週期」（看 1 天～1 個月）和「大週期」（看 1 個月～1 年）兩區，同一天兩邊可能方向不同，例如大週期還在空頭格局、短週期出現反彈訊號。</li><li>最上面是今天觸發的警示：「低點／轉強訊號」代表歷史上之後比較常漲，「風險警示」代表要小心追高或假突破。</li><li>「目前格局」看指數在年線之上或之下，年線下的偏多訊號要打折看。</li><li>每條策略都寫了條件、回測數字和適合看多久。</li><li>「證據弱」的只當提醒，不要單獨拿來下單。</li></ul>'];
  load();
  return { ovCard, load };
})();
