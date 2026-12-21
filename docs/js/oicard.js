/* 每日 OI 籌碼圖卡（2026-12-22 使用者同意加入）
   做什麼用：把 T 字表同一份未平倉（OI）畫成一張可下載/分享的圖，
   一眼看 Call/Put 籌碼堆在哪、現價在哪、牆厚不厚。
   看多久：盤後資料看結算前這幾天；牆準度待驗證（⑦準確度），不進燈號。
   數字與 T 字表/牆同源：S.chain rows 的 c.oi/p.oi、S.market 的 pcr/inst_fut/taiex。
   每日盤後 build_market.py 另產 docs/data/oi-card.svg 存檔（排程自動），
   本檔負責頁面即時產 PNG（手機可下載）與顯示最新圖卡日期。 */
(() => {
  const fmt = v => v == null || isNaN(v) ? '–' : Number(v).toLocaleString('en-US');
  const sgn = v => v == null || isNaN(v) ? '–' : (v > 0 ? '+' : '') + fmt(Math.round(v));

  function oiData() {
    const c = S.chain, m = S.market || {};
    if (!c?.rows?.length) return null;
    const spot = c.underlying?.price;
    const rows = c.rows.filter(r => spot == null || Math.abs(r.k - spot) <= 2000)
      .slice().sort((a, b) => b.k - a.k);
    const totC = rows.reduce((a, r) => a + (r.c.oi || 0), 0);
    const totP = rows.reduce((a, r) => a + (r.p.oi || 0), 0);
    const wallC = rows.filter(r => spot == null || r.k >= spot)
      .reduce((best, r) => (r.c.oi || 0) > (best?.c.oi || 0) ? r : best, null);
    const wallP = rows.filter(r => spot == null || r.k <= spot)
      .reduce((best, r) => (r.p.oi || 0) > (best?.p.oi || 0) ? r : best, null);
    // 籌碼偏薄判定：新契約首日 OI 只有幾十口時不硬湊牆
    const thin = (totC + totP) < 5000 || Math.max(wallC?.c.oi || 0, wallP?.p.oi || 0) < 500;
    const pcrArr = (m.pcr || []).filter(x => x.oi != null);
    const pcr = pcrArr.length ? pcrArr[pcrArr.length - 1] : null;
    const inst = (m.inst_fut || []).filter(x => x.foreign != null);
    const foreign = inst.length ? inst[inst.length - 1] : null;
    const tx = (m.taiex || []).filter(x => x.v > 0);
    const taiex = tx.length ? tx[tx.length - 1] : null;
    const basis = spot != null && taiex ? spot - taiex.v : null;
    return { c, rows, spot, totC, totP, wallC, wallP, thin, pcr, foreign, taiex, basis,
      chainPcr: totC ? totP / totC * 100 : null };
  }

  // 對行情判斷白話（2026-12-22 使用者要求圖卡加解釋）：依牆位距離/PCR/正價差/外資即時組裝，非固定模板
  function judge(d) {
    if (d.thin) return { bias: '中性・無判斷', text: '籌碼偏薄、牆未成形：未平倉合計 ' + fmt(d.totC + d.totP) +
      ' 口太少，最大 OI 價位先不要當支撐壓力；等累積幾天、牆變厚再判。現在只看現價與其他指標，不靠這張圖下方向。' };
    const spot = d.spot, cw = d.wallC?.k, pw = d.wallP?.k;
    const dC = spot != null && cw ? (cw / spot - 1) * 100 : null;   // 距Call牆%
    const dP = spot != null && pw ? (spot / pw - 1) * 100 : null;   // 高於Put牆%
    const pcr = d.pcr?.oi;
    const reasons = [];
    let score = 0;
    if (dC != null && dP != null) {
      if (dP < 1.5) { score += 1; reasons.push('現價貼近 Put 牆 ' + fmt(pw) + '（只高 ' + dP.toFixed(2) + '%），下方有部位堆積區當緩衝、但跌破要防加速'); }
      else if (dC < 1.5) { score -= 1; reasons.push('現價貼近 Call 牆 ' + fmt(cw) + '（只差 ' + dC.toFixed(2) + '%），上方壓力近、追高賠率差'); }
      else reasons.push('現價在兩牆中間（距 Call 牆 ' + fmt(cw) + ' 還有 ' + dC.toFixed(2) + '%、高於 Put 牆 ' + fmt(pw) + ' ' + dP.toFixed(2) + '%），牆只給區間、方向要看價格往哪邊靠');
    }
    if (pcr != null) {
      if (pcr < 70) { score += 1; reasons.push('PCR(OI) ' + fmt(pcr) + '% 偏低＝Call 部位相對多、市場偏樂觀（也代表避險買得少、跌時緩衝薄）'); }
      else if (pcr > 110) { score -= 1; reasons.push('PCR(OI) ' + fmt(pcr) + '% 偏高＝Put 避險/看跌部位多，情緒偏保守'); }
      else reasons.push('PCR(OI) ' + fmt(pcr) + '% 中性，Call/Put 部位沒有一面倒');
    }
    if (d.basis != null) {
      if (d.basis > 50) { score += 1; reasons.push('正價差 +' + fmt(Math.round(d.basis)) + ' 點，期貨比現貨貴、短線買盤偏積極'); }
      else if (d.basis < -50) { score -= 1; reasons.push('逆價差 ' + fmt(Math.round(d.basis)) + ' 點，期貨比現貨便宜、短線偏保守'); }
      else reasons.push('正逆價差 ' + sgn(d.basis) + ' 點接近平水，期現貨態度中性');
    }
    if (d.foreign) {
      const f = d.foreign.foreign;
      if (f < -60000) { score -= 1; reasons.push('外資期貨淨空 ' + fmt(-f) + ' 口偏大，是上方壓抑/避險未退（但空單也是回補燃料，不能單看它做空）'); }
      else if (f > 0) { score += 1; reasons.push('外資期貨淨多 ' + fmt(f) + ' 口，法人期貨站在多方'); }
      else reasons.push('外資期貨淨空 ' + fmt(-f) + ' 口不算極端，壓抑有限');
    }
    const bias = score >= 2 ? '偏多' : score <= -2 ? '偏空' : score === 1 ? '中性偏多' : score === -1 ? '中性偏空' : '中性';
    const flip = (cw ? '轉強條件：收盤站上 Call 牆 ' + fmt(cw) + ' 且守住，壓力解除、上看下一檔 Call 堆積；' : '') +
      (pw ? '轉弱條件：收盤跌破 Put 牆 ' + fmt(pw) + '，下方緩衝失效、防加速下探下一檔 Put 堆積。' : '');
    return { bias, text: '目前對行情判斷【' + bias + '】（結算前這幾天的短線區間判斷）：' + reasons.join('；') + '。' + flip };
  }
  function explain(d) {
    return '解釋：未平倉(OI)＝還沒結算/平倉的合約口數，柱子越長代表那個履約價堆的部位越多。' +
      'Call 牆＝現價上方 Call 未平倉最多的價位，常被當壓力區；Put 牆＝現價下方 Put 最多的價位，常被當支撐區。' +
      '但牆只是部位堆積區，不知道是買方還是賣方建的，不保證撐得住/壓得住，準度待驗證（⑦準確度）。' +
      '現價離牆越近，越快碰到壓力/緩衝；離兩牆都遠時，這張圖只給區間不給方向。' +
      'PCR(OI)＝Put 未平倉÷Call 未平倉，低=偏樂觀、高=避險濃；正價差＝期貨減現貨，正=短線積極、逆=保守；' +
      '外資淨部位看法人期貨站哪邊，淨空大是壓抑也是回補燃料。';
  }
  function verdict(d) {
    const j = judge(d);
    if (d.thin) return j.text + explain(d);
    return '上方 Call 最大 OI 在 ' + fmt(d.wallC?.k) + '（' + fmt(d.wallC?.c.oi) + ' 口），接近時容易有壓、站穩穿過才算壓力解除；' +
      '下方 Put 最大 OI 在 ' + fmt(d.wallP?.k) + '（' + fmt(d.wallP?.p.oi) + ' 口），接近時常有撐、跌破要防加速。' +
      j.text + explain(d);
  }

  function drawCard(d) {
    const W = 1080, rowH = 30, top = 430;
    // 先量測判讀＋頁尾換行行數再定 canvas 高度（2026-12-22 修下方文字溢出壓頁尾）
    const fy = top + d.rows.length * rowH + 46;
    const meas = document.createElement('canvas').getContext('2d');
    meas.font = '400 28px "Noto Sans TC",sans-serif';
    const verdictLines = wrapLines(meas, '白話判讀：' + verdict(d), W - 96);
    meas.font = '400 23px "Noto Sans TC",sans-serif';
    const dateTxt0 = d.c.data_date || (d.c.updated || '').slice(0, 10) || '日期未標';
    const footLines = [
      ...wrapLines(meas, '做什麼用：看籌碼堆在哪判斷支撐壓力區；看多久：結算前這幾天。牆準度待驗證（⑦準確度），不進燈號、非買賣建議。', W - 96),
      ...wrapLines(meas, '來源：' + (d.c.source || '期交所盤後資料') + '；更新 ' + (d.c.updated || dateTxt0) + '；與 T 字表同源。', W - 96)];
    const footY = fy + (verdictLines.length - 1) * 38 + 56;
    const H = footY + (footLines.length - 1) * 34 + 42;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const x = cv.getContext('2d');
    x.fillStyle = '#171214'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#f7f1ee'; x.textBaseline = 'middle';
    x.font = '700 52px "Noto Sans TC",sans-serif';
    x.fillText('台指選擇權 OI 籌碼圖卡', 48, 64);
    x.font = '400 30px "Noto Sans TC",sans-serif'; x.fillStyle = '#c9bab6';
    const dateTxt = d.c.data_date || (d.c.updated || '').slice(0, 10) || '日期未標';
    x.fillText((d.c.expiry || '') + '　資料日 ' + dateTxt, 48, 122);
    x.font = '700 40px "Noto Sans TC",sans-serif'; x.fillStyle = '#f5c518';
    x.fillText('台指期 ' + fmt(d.spot) + (d.c.underlying?.change != null ? '（' + sgn(d.c.underlying.change) + '）' : ''), 48, 182);
    x.font = '400 29px "Noto Sans TC",sans-serif'; x.fillStyle = '#f0e7e4';
    const line2 = '正價差 ' + (d.basis == null ? '–' : sgn(d.basis) + ' 點') +
      '　PCR(OI) ' + (d.pcr ? fmt(d.pcr.oi) + '%' : '–') + '　加權 ' + (d.taiex ? fmt(Math.round(d.taiex.v)) : '–');
    x.fillText(line2, 48, 238);
    const line3 = '外資淨部位 ' + (d.foreign ? sgn(d.foreign.foreign) + ' 口' : '–') +
      '　Call OI ' + fmt(d.totC) + '／Put OI ' + fmt(d.totP);
    x.fillText(line3, 48, 288);
    x.font = '700 30px "Noto Sans TC",sans-serif';
    x.fillStyle = d.thin ? '#ff8a3d' : '#4be38f';
    x.fillText(d.thin ? '⚠ 籌碼偏薄、牆未成形，不硬湊支撐壓力'
      : 'Call牆 ' + fmt(d.wallC?.k) + '（' + fmt(d.wallC?.c.oi) + '口）　Put牆 ' + fmt(d.wallP?.k) + '（' + fmt(d.wallP?.p.oi) + '口）', 48, 344);
    x.font = '400 25px "Noto Sans TC",sans-serif'; x.fillStyle = '#c9bab6';
    x.fillText('左紅=Call未平倉（賭漲部位堆積）　右綠=Put未平倉（賭跌/避險堆積）　黃線=現價', 48, 392);
    const cx = W / 2, maxOi = Math.max(1, ...d.rows.flatMap(r => [r.c.oi || 0, r.p.oi || 0]));
    const barMax = 280;
    d.rows.forEach((r, i) => {
      const y = top + i * rowH;
      const isSpot = d.spot != null && r.k === d.rows.reduce((m2, r2) => Math.abs(r2.k - d.spot) < Math.abs(m2 - d.spot) ? r2.k : m2, d.rows[0].k);
      if (isSpot) { x.fillStyle = 'rgba(245,197,24,.18)'; x.fillRect(24, y, W - 48, rowH); }
      x.font = (isSpot ? '700 ' : '400 ') + '24px "Noto Sans TC",sans-serif';
      x.fillStyle = isSpot ? '#f5c518' : '#e8dcd8'; x.textAlign = 'center';
      x.fillText(fmt(r.k), cx, y + rowH / 2);
      x.textAlign = 'left';
      const cw = (r.c.oi || 0) / maxOi * barMax, pw = (r.p.oi || 0) / maxOi * barMax;
      x.fillStyle = '#ff4d4f'; x.fillRect(cx - 90 - cw, y + 5, cw, rowH - 10);
      x.fillStyle = '#35d07f'; x.fillRect(cx + 90, y + 5, pw, rowH - 10);
      x.font = '400 22px "Noto Sans TC",sans-serif';
      if (r.c.oi) { x.fillStyle = '#ffb3b4'; x.textAlign = 'right'; x.fillText(fmt(r.c.oi), cx - 96 - cw, y + rowH / 2); }
      if (r.p.oi) { x.fillStyle = '#a9ecc6'; x.textAlign = 'left'; x.fillText(fmt(r.p.oi), cx + 96 + pw, y + rowH / 2); }
      x.textAlign = 'left';
      if (!d.thin && ((d.wallC && r.k === d.wallC.k) || (d.wallP && r.k === d.wallP.k))) { x.strokeStyle = d.wallC && r.k === d.wallC.k ? '#ff8a3d' : '#4be38f'; x.lineWidth = 3; x.strokeRect(24, y + 2, W - 48, rowH - 4); }
    });
    x.font = '400 28px "Noto Sans TC",sans-serif'; x.fillStyle = '#f0e7e4';
    verdictLines.forEach((line, i) => x.fillText(line, 48, fy + i * 38));
    x.font = '400 23px "Noto Sans TC",sans-serif'; x.fillStyle = '#c9bab6';
    footLines.forEach((line, i) => x.fillText(line, 48, footY + i * 34));
    return cv;
  }
  function wrapLines(x, text, maxW) {
    const lines = []; let line = '';
    for (const ch of text) {
      if (line && x.measureText(line + ch).width > maxW) { lines.push(line); line = ch; }
      else line += ch;
    }
    if (line) lines.push(line);
    return lines;
  }

  async function exportCard() {
    const d = oiData();
    if (!d) { toast('OI 資料還沒載入，等一下再按'); return; }
    const cv = drawCard(d);
    const blob = await new Promise(res => cv.toBlob(res, 'image/png'));
    if (!blob) { toast('圖卡產生失敗'); return; }
    const dateTxt = d.c.data_date || 'latest';
    const name = 'oi-card-' + dateTxt + '.png';
    const url = URL.createObjectURL(blob);
    open('每日 OI 圖卡（' + dateTxt + '）',
      '<p>' + esc(verdict(d)) + '</p>' +
      '<img src="' + url + '" alt="OI 籌碼圖卡" style="width:100%;border-radius:10px">' +
      '<div class="row"><a class="pri" style="flex:1;text-align:center;padding:12px;border-radius:8px;background:var(--yel);color:#1a1300;font-weight:700;text-decoration:none" href="' + url + '" download="' + name + '">下載圖片</a>' +
      (navigator.share ? '<button id="oiShare" class="pri">分享</button>' : '') + '</div>' +
      '<p class="msg">手機若下載沒反應，長按圖片存到相簿。每日盤後排程也會自動產圖存檔（data/oi-card.svg），頁面打開看得到最新圖卡日期。</p>');
    const sh = $('oiShare');
    if (sh) sh.onclick = async () => {
      try {
        const f = new File([blob], name, { type: 'image/png' });
        if (navigator.canShare && navigator.canShare({ files: [f] })) await navigator.share({ files: [f], title: '台指選擇權 OI 圖卡' });
        else await navigator.share({ title: '台指選擇權 OI 圖卡', text: verdict(d) });
      } catch (e) { /* 使用者取消分享不報錯 */ }
    };
  }

  function mount() {
    const bar = document.querySelector('.bar');
    if (bar && !$('oiCardBtn')) {
      const b = document.createElement('button');
      b.id = 'oiCardBtn'; b.textContent = '匯出OI圖卡';
      b.title = '把未平倉籌碼畫成一張可下載分享的圖';
      b.onclick = exportCard;
      bar.insertBefore(b, $('cfgBtn'));
    }
    // ③選擇權頁第一屏卡：最新圖卡日期＋判讀＋匯出鈕（籌碼表上方）
    const tq = $('tqscroll');
    if (tq && !$('oicard')) {
      const sec = document.createElement('section');
      sec.className = 'sec'; sec.id = 'oicard';
      sec.style.cssText = 'max-width:1240px;margin:8px auto';
      tq.insertBefore(sec, tq.firstChild);
      const render = () => {
        const d = oiData(); if (!d) return;
        const dateTxt = d.c.data_date || (d.c.updated || '').slice(0, 10) || '–';
        sec.innerHTML = '<h2>每日 OI 籌碼圖卡（最新 ' + esc(dateTxt) + '）</h2>' +
          '<p>做什麼用：看 Call／Put 未平倉堆在哪，判斷支撐壓力區；看多久：結算前這幾天。' +
          (d.thin ? '<b class="warn">目前籌碼偏薄、牆未成形，不硬湊支撐壓力。</b>'
            : 'Call牆 <b class="num">' + fmt(d.wallC?.k) + '</b>（' + fmt(d.wallC?.c.oi) + '口）、Put牆 <b class="num">' + fmt(d.wallP?.k) + '</b>（' + fmt(d.wallP?.p.oi) + '口），現價 ' + fmt(d.spot) + '。') +
          '</p><p><b>對行情判斷：</b>' + esc(judge(d).text) + '</p><p class="muted">' + esc(explain(d)) + ' 每日盤後排程自動產圖存檔，按鈕可匯出 PNG 下載/分享。</p>' +
          '<div class="acts"><button class="pri" id="oiCardBtn2">匯出OI圖卡</button>' +
          '<a href="data/oi-card.svg" download style="align-self:center">下載盤後存檔圖（SVG）</a></div>';
        const b2 = $('oiCardBtn2'); if (b2) b2.onclick = exportCard;
      };
      render(); setInterval(() => { if (!document.hidden) render(); }, 30000);
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
  window.__oiCard = { oiData, verdict, judge, explain, drawCard, exportCard };
})();
