/* ⑦ 準確度檢視／不行清單：全部指標統一分級，準確度低的置頂。
   能用日K重算的即時重算（每日資料更新後自動變新），不能的引用 STRATEGIES.md 實測或標待驗證，不編造。
   每日 08:35 回測排程依 STRATEGIES.md「準確度頁更新方式」更新靜態條目與分級。燈號邏輯不動。 */
(() => {
  const PAL = ['#ff4d4f','#ff8a3d','#f5c518','#35d07f','#2dd4bf','#6c9cff','#c77dff','#ff6bb5','#a3e635','#38bdf8','#fbbf24','#fb7185','#34d399','#818cf8','#e879f9','#facc15','#4ade80','#60a5fa','#f472b6','#a78bfa','#2dd4bf','#f97316','#84cc16','#06b6d4','#d946ef','#eab308','#22c55e','#3b82f6','#ec4899','#8b5cf6'];
  const GRADE = {
    bad:  ['✗ 不行（無預測力／弱關聯）', '#ff4d4f', '這些不要拿來做方向判斷，頂多當背景參考。'],
    mid:  ['△ 普通（有條件／區分力弱）', '#f5c518', '有點用，但要配合其他條件，不能單獨用。'],
    wait: ['？ 待驗證（樣本不足）', '#6c9cff', '還沒驗證過或樣本太少，先不要當訊號，驗證方式寫在每張卡。'],
    good: ['✓ 可用（有預測力）', '#35d07f', '實測有區分力，可當格局／方向依據（仍不是保證）。'],
  };
  const pc = v => v == null ? '–' : (v >= 0 ? '+' : '') + v.toFixed(2) + '%';
  const colN = v => v == null ? '' : v >= 0 ? 'r' : 'g';

  async function loadBars() {
    const D = await fetch('data/kline_d.json?t=' + Math.floor(Date.now() / 600000), { cache: 'no-store' })
      .then(r => r.ok ? r.json() : null).catch(() => null);
    let bars = D?.d ? D.d.map((d, i) => ({ t: d, o: D.o[i], h: D.h[i], l: D.l[i], c: D.c[i], v: D.v[i] })) : [];
    const last = bars.length ? bars[bars.length - 1].t : '';
    for (const b of S.market?.kline || []) if (b.d > last) bars.push({ t: b.d, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v });
    return bars;
  }
  // 前瞻報酬統計：訊號日收盤後 1/5/20 日
  function fwd(bars, idxs) {
    const out = {};
    for (const h of [1, 5, 20]) {
      const r = idxs.filter(i => i + h < bars.length).map(i => bars[i + h].c / bars[i].c * 100 - 100);
      out[h] = r.length ? { n: r.length, win: r.filter(x => x > 0).length / r.length * 100,
        avg: r.reduce((a, x) => a + x, 0) / r.length } : null;
    }
    return out;
  }
  const fmtF = f => [1, 5, 20].map(h => f[h]
    ? `${h}日 <b class="num">${f[h].n}</b>次 勝率<b class="num">${f[h].win.toFixed(0)}%</b> 均<b class="${colN(f[h].avg)}">${pc(f[h].avg)}</b>`
    : `${h}日 樣本不足`).join('・');

  function liveEntries(bars) {
    const C = bars.map(b => b.c), N = bars.length;
    const base = fwd(bars, [...Array(N).keys()].filter(i => i >= 200));
    const sma = (i, p) => i + 1 >= p ? C.slice(i - p + 1, i + 1).reduce((a, x) => a + x, 0) / p : null;
    const mid = (i, p) => { const w = bars.slice(i - p + 1, i + 1);
      return (Math.max(...w.map(x => x.h)) + Math.min(...w.map(x => x.l))) / 2 };
    const cloud = i => i >= 78 ? [Math.min((mid(i - 26, 9) + mid(i - 26, 26)) / 2, mid(i - 26, 52)),
                                  Math.max((mid(i - 26, 9) + mid(i - 26, 26)) / 2, mid(i - 26, 52))] : null;
    // KD
    let K = 50, Dv = 50; const ks = [], ds = [];
    bars.forEach((b, j) => { if (j >= 8) { const w = bars.slice(j - 8, j + 1);
      const hh = Math.max(...w.map(x => x.h)), ll = Math.min(...w.map(x => x.l));
      const rsv = hh === ll ? 50 : (b.c - ll) / (hh - ll) * 100;
      K = K * 2 / 3 + rsv / 3; Dv = Dv * 2 / 3 + K / 3; } ks.push(K); ds.push(Dv); });
    // MACD
    const ema = (x, p) => { const k = 2 / (p + 1); let v = x[0];
      return x.map(a => v = a * k + v * (1 - k)) };
    const e12 = ema(C, 12), e26 = ema(C, 26), dif = C.map((_, i) => e12[i] - e26[i]), dea = ema(dif, 9);
    const idx = fn => [...Array(N).keys()].filter(fn);
    const upCloud = idx(i => cloud(i) && C[i] > cloud(i)[1]);
    const dnCloud = idx(i => cloud(i) && C[i] < cloud(i)[0]);
    const kdUp = idx(i => i > 9 && ks[i - 1] <= ds[i - 1] && ks[i] > ds[i]);
    const kdDn = idx(i => i > 9 && ks[i - 1] >= ds[i - 1] && ks[i] < ds[i]);
    const macdUp = idx(i => i > 35 && dif[i - 1] <= dea[i - 1] && dif[i] > dea[i]);
    const macdDn = idx(i => i > 35 && dif[i - 1] >= dea[i - 1] && dif[i] < dea[i]);
    const difPos = idx(i => i > 35 && dif[i] > 0), difNeg = idx(i => i > 35 && dif[i] < 0);
    const ma200up = idx(i => sma(i, 200) && C[i] > sma(i, 200));
    const ma200dn = idx(i => sma(i, 200) && C[i] < sma(i, 200));
    // 布林突破/擠壓
    const bb = i => { if (i < 19) return null; const w = C.slice(i - 19, i + 1);
      const m = w.reduce((a, x) => a + x, 0) / 20;
      const sd = Math.sqrt(w.reduce((a, x) => a + (x - m) ** 2, 0) / 20);
      return { m, up: m + 2 * sd, lo: m - 2 * sd, width: 4 * sd / m * 100 } };
    const bbUp = idx(i => bb(i) && bb(i - 1) && C[i] > bb(i).up && C[i - 1] <= bb(i - 1).up);
    const bbSq = idx(i => bb(i) && bb(i).width < 5);
    // 60日區間位置（盤整結構代理）
    const rangePos = i => { if (i < 59) return null; const w = bars.slice(i - 59, i + 1);
      const hh = Math.max(...w.map(x => x.h)), ll = Math.min(...w.map(x => x.l));
      return (C[i] - ll) / (hh - ll) * 100 };
    const rLow = idx(i => rangePos(i) != null && rangePos(i) < 20);
    const rMid = idx(i => rangePos(i) != null && rangePos(i) >= 40 && rangePos(i) < 60);
    const rHigh = idx(i => rangePos(i) != null && rangePos(i) >= 80);
    // 量比（台指期成交量代理；上市成交金額只有近74天，另列待驗證）
    const volRatio = i => { if (i < 5) return null;
      const avg = bars.slice(i - 5, i).reduce((a, x) => a + x.v, 0) / 5;
      return avg ? bars[i].v / avg : null };
    const volWeak = idx(i => volRatio(i) >= 1.5 && bars[i].c < bars[i].o);
    // 月線乖離（月末）
    const months = new Map(); bars.forEach((b, i) => months.set(b.t.slice(0, 7), i));
    const mi = [...months.values()], mc = mi.map(i => C[i]);
    const mbLow = [], mbHigh = [];
    mi.forEach((bi, j) => { if (j < 11) return;
      const bias = mc[j] / (mc.slice(j - 11, j + 1).reduce((a, x) => a + x, 0) / 12) * 100 - 100;
      if (bias < -5) mbLow.push(bi); if (bias > 10) mbHigh.push(bi); });
    // 鄭詩翰均線系統（87/284・寶塔）：台指期即時重算，長樣本數字見靜態條目/STRATEGIES.md
    const ma87 = C.map((_, i) => sma(i, 87)), ma284 = C.map((_, i) => sma(i, 284));
    const chengUp = idx(i => ma284[i] && ma87[i] > ma284[i]);
    const chengDn = idx(i => ma284[i] && ma87[i] < ma284[i]);
    const reclaim87 = idx(i => i > 0 && ma87[i] && ma87[i - 1] && C[i - 1] <= ma87[i - 1] && C[i] > ma87[i]);
    const lose87 = idx(i => i > 0 && ma87[i] && ma87[i - 1] && C[i - 1] >= ma87[i - 1] && C[i] < ma87[i]);
    const pgState = []; let pg = null;
    bars.forEach((b, i) => {
      if (i >= 10) {
        const hh = Math.max(...bars.slice(i - 10, i).map(x => x.h));
        const ll = Math.min(...bars.slice(i - 10, i).map(x => x.l));
        if (b.c > hh) pg = 'red'; else if (b.c < ll) pg = 'green';
      }
      pgState.push(pg);
    });
    const pgRed = idx(i => pgState[i] === 'red'), pgGreen = idx(i => pgState[i] === 'green');

    // 趨勢里昂轉折：跌破5MA+扣抵扭轉／不過高長上引線／測壓3次不過／突破10日高
    const ma5 = C.map((_, i) => sma(i, 5));
    const turnConfirm = idx(i => i > 5 && C[i - 1] >= ma5[i - 1] && C[i] < ma5[i] && C[i] < C[i - 5]);
    const longShadow = idx(i => { if (i < 6) return false; const b = bars[i];
      return b.h - Math.max(b.o, b.c) >= Math.max(Math.abs(b.c - b.o), 0.004 * b.c)
        && b.h <= Math.max(...bars.slice(i - 5, i).map(x => x.h)) });
    const testIdx = idx(i => i >= 10 && bars[i].h >= Math.max(...bars.slice(i - 10, i).map(x => x.h)) * 0.995
      && C[i] < Math.max(...bars.slice(i - 10, i).map(x => x.h)));
    const test3 = testIdx.filter(i => testIdx.filter(j => j > i - 10 && j <= i).length >= 3
      && testIdx.filter(j => j > i - 11 && j < i).length < 3);
    const break20 = idx(i => i >= 10 && C[i] > Math.max(...bars.slice(i - 10, i).map(x => x.h))
      && C[i - 1] <= Math.max(...bars.slice(i - 11, i - 1).map(x => x.h)));
    return { base, entries: [
      { g: 'good', name: '一目均衡雲帶位置', def: '價格在雲帶上方 vs 下方（狀態）',
        stat: `上方 ${fmtF(fwd(bars, upCloud))}<br>下方 ${fmtF(fwd(bars, dnCloud))}`,
        why: '格局區分最清楚的一項：上方20日平均明顯高於下方。雲帶同時含趨勢與支撐壓力，狀態持續性強。',
        act: '可用：當中線格局依據，溫度權重15%。' },
      { g: 'mid', name: '200日線位置', def: '價格在200日線上 vs 下（狀態）',
        stat: `線上 ${fmtF(fwd(bars, ma200up))}<br>線下 ${fmtF(fwd(bars, ma200dn))}`,
        why: '有區分但比雲帶弱；線下不代表不能反彈，只是平均報酬較低。',
        act: '普通：格局過濾，不單獨進出。' },
      { g: 'bad', name: 'KD 交叉', def: 'K上穿D（買訊）/ K下穿D（賣訊）',
        stat: `上穿 ${fmtF(fwd(bars, kdUp))}<br>下穿 ${fmtF(fwd(bars, kdDn))}`,
        why: '為什麼不行：KD是落後指標，交叉時短線行情常已走完；上下穿後報酬幾乎一樣、跟任意一天差不多，假訊號多。K≤20低檔首日稍好、K≥80不代表要跌。',
        act: '處置：不當買賣訊號，只看高低檔位置與鈍化風險；溫度KD分項僅當動能狀態。' },
      { g: 'bad', name: 'MACD 交叉／柱狀正負', def: 'DIF上穿DEA / 下穿；柱狀轉正轉負',
        stat: `上穿 ${fmtF(fwd(bars, macdUp))}<br>下穿 ${fmtF(fwd(bars, macdDn))}`,
        why: '為什麼不行：跟KD同病，EMA平滑後訊號落後，交叉後5/20日報酬與基準無明顯差別，下穿後甚至照樣上漲（多頭市場基準本來就偏上）。',
        act: '處置：交叉不當訊號；只看DIF零軸位置（下一張）。' },
      { g: 'mid', name: 'MACD DIF 零軸位置', def: 'DIF>0（中線偏強）vs DIF<0（狀態）',
        stat: `零軸上 ${fmtF(fwd(bars, difPos))}<br>零軸下 ${fmtF(fwd(bars, difNeg))}`,
        why: '狀態有區分（20日平均差距約1個百分點），但樣本重疊、屬趨勢延續而非預測轉折。',
        act: '普通：多週期計分的一票，不單獨用。' },
      { g: 'mid', name: '布林通道突破／擠壓', def: '收盤突破上軌首日；帶寬<5%擠壓',
        stat: `突破上軌 ${fmtF(fwd(bars, bbUp))}<br>擠壓中 ${fmtF(fwd(bars, bbSq))}`,
        why: '突破上軌偏續漲、不是賣訊；「擠壓後必有大行情」不成立（擠壓後20日絕對漲跌比平常還小）。',
        act: '普通：突破看站穩續強，擠壓只當波動提醒。' },
      { g: 'mid', name: '盤整區間位置（60日）', def: '現價在近60日高低區間的%位置',
        stat: `低檔<20% ${fmtF(fwd(bars, rLow))}<br>中段40–60% ${fmtF(fwd(bars, rMid))}<br>高檔≥80% ${fmtF(fwd(bars, rHigh))}`,
        why: '中段最弱（方向未定）、高檔偏續強、低檔反彈平均不差但勝率普通。區間位置本身不預測突破方向。',
        act: '普通：判讀位置與風險報酬，突破要等收盤確認。' },
      { g: 'wait', name: '月線乖離（12月均線）', def: '月末收盤對12月均線乖離%（月K死叉另看）',
        stat: `乖離<-5% ${fmtF(fwd(bars, mbLow))}<br>乖離>+10% ${fmtF(fwd(bars, mbHigh))}`,
        why: '為什麼還不能下結論：2019年起只有85個月、極端乖離月末樣本個位數，統計噪音大；2008/2022類比是情境不是機率。',
        act: '待驗證：只當長線風險提醒；每月累積一筆，樣本到30個極端月再評。' },
      { g: 'mid', name: '鄭詩翰87/284格局（神奇均線）', def: '87MA>284MA（中期多頭架構）vs 87MA<284MA（狀態）；台指期即時重算',
        stat: `87>284 ${fmtF(fwd(bars, chengUp))}<br>87<284 ${fmtF(fwd(bars, chengDn))}<br>加權1997–2026長樣本：87>284共4,628天20日勝率58.6%均+0.63%、跌>5%佔13.0%；87<284共2,290天勝率56.2%均+0.86%、跌>5%佔19.7%`,
        why: '格局看風險有用（87在284上方大跌機率明顯較低，兩分段一致），但平均報酬反而是87<284較高（跌深反彈），所以「87>284=中期做多訊號」只對一半。鄰近參數80/260、90/300結果幾乎一樣，有效的是格局不是87/284數字本身。',
        act: '普通：當中期格局/風險濾網，不當買進保證；87<284時反彈平均不差但波動大，部位要小。' },
      { g: 'mid', name: '站回87MA（化解做頭）', def: '昨收在87MA下、今收站上87MA（事件）；台指期即時重算',
        stat: `站回87 ${fmtF(fwd(bars, reclaim87))}<br>跌破87 ${fmtF(fwd(bars, lose87))}<br>加權長樣本：站回150次20日勝率66.7%均+2.40%（前/後半勝率68%/65%）；跌破150次20日均+1.62%照樣偏上`,
        why: '這套裡最實在的事件：站回後勝率與平均都贏基準且分段穩定。但跌破87後平均也不差（均值回歸），所以跌破不是做空訊號；台指期2019後樣本較弱（37次），故只列普通不列可用。',
        act: '普通：站回87當做頭疑慮化解的確認之一，配合量價/雲帶；跌破87只降風險不反手做空。' },
      { g: 'mid', name: '寶塔線10日狀態', def: '收盤破前10日高翻紅、破前10日低翻綠，狀態維持到反向翻；台指期即時重算',
        stat: `寶塔紅 ${fmtF(fwd(bars, pgRed))}<br>寶塔綠 ${fmtF(fwd(bars, pgGreen))}<br>加權長樣本：紅3,982天20日勝率60.0%均+0.98%、綠3,201天勝率53.2%均+0.10%；翻紅/翻綠當天事件20日均+0.65%/+0.29%≈基準`,
        why: '紅/綠狀態有區分（本質是趨勢延續），但翻的那一天本身沒有優勢，追翻紅第一天跟任意一天差不多；綠狀態平均仍為正，翻綠不是做空訊號。',
        act: '普通：當短線狀態燈（紅偏多操作、綠保守），不追翻轉當天。' },

      { g: 'bad', name: '跌破5MA＋扣抵扭轉＝空方轉折（趨勢里昂）', def: '收盤跌破5MA且5MA斜率轉下（今收<5天前收，扣抵扭轉）首日',
        stat: `確認 ${fmtF(fwd(bars, turnConfirm))}`,
        why: '為什麼不行：確認後5/20日平均仍為正、與基準無差別。5MA太短，跌破時短線常已跌完，均值回歸蓋過趨勢延續；加扣抵條件也沒救回來。',
        act: '處置：只當短線降部位警戒（②K線頁轉折判讀卡），不當做空訊號。' },
      { g: 'bad', name: '不過高長上引線＝止漲轉折（趨勢里昂）', def: '上引線≥實體且≥0.4%，高點未過前5日高',
        stat: `出現 ${fmtF(fwd(bars, longShadow))}`,
        why: '為什麼不行：出現後20日平均反而高於基準。上引線多出現在強勢回檔日，賣壓被承接的隔日延續比反轉常見；單根K猜頭正是原主張警告的事。',
        act: '處置：只列轉折警戒、等5MA+扣抵確認，不單看一根K。' },
      { g: 'bad', name: '測壓3次不過轉空（留言規則）', def: '近10日內3次碰10日高壓力（0.5%內）收盤未站上',
        stat: `第3次不過 ${fmtF(fwd(bars, test3))}`,
        why: '為什麼不行：3次不過後20日平均仍為正、勝率近七成——反覆測壓代表買盤持續敲門，多數最後突破；把「不過」當轉空是逆勢。',
        act: '處置：測壓次數只當壓力位置提醒；轉空要等跌破5MA+扣抵或結構破壞。' },
      { g: 'mid', name: '測壓通過（收盤突破10日高）', def: '收盤站上前10日最高價首日（測壓2次過的代理定義）',
        stat: `突破 ${fmtF(fwd(bars, break20))}`,
        why: '突破後20日平均與勝率都贏基準，趨勢延續在這邊成立；但突破第一根追價滑點與假突破仍在，樣本含多頭行情段。',
        act: '普通：突破收盤站穩當轉強確認之一，配合量能，不追盤中越線。' },
      { g: 'wait', name: '量價確認（量大價弱）', def: '量比≥1.5且收黑（台指期量代理）；上市成交金額版待累積',
        stat: `量大價弱 ${fmtF(fwd(bars, volWeak))}`,
        why: '期貨量代理結果與直覺相反（之後反而偏上，疑似恐慌量/換月量混雜）；上市成交金額歷史只有近74天、調整日量能被放大，無法乾淨驗證。',
        act: '待驗證：量只當確認條件（突破頸線量比門檻），不單獨判方向；成交金額累積滿1年再測。' },
    ] };
  }

  // 靜態條目：STRATEGIES.md 實測（2026-12-20），每日08:35排程更新
  const STATIC = [
    { g: 'bad', name: '284MA碰線反轉／斜率轉向（鄭詩翰）', def: '284斜率走升時價格碰284（±1%首日）會反彈；284斜率由負轉正/由正轉負',
      stat: '加權1997–2026：斜率走升碰284共99次20日勝率55.6%均<b class="g">-0.12%</b>；斜率走跌碰284共52次20日均<b class="r">+1.75%</b>；斜率負轉正22次20日均<b class="g">-2.07%</b>、正轉負21次均<b class="g">-1.59%</b>',
      why: '為什麼不行：結果與直覺相反。284斜率走升代表長線成本已漲一段、價格回測284常是趨勢轉弱途中；斜率走跌時碰284反而多是跌深區。斜率轉向是284天平均的落後結果，轉向時行情常已走完。',
      act: '處置：284只當長線成本位置參考，碰線/斜率轉向不當反轉訊號；②K線頁文案已明示。' },
    { g: 'mid', name: '43月線距離（國安基金參考區）', def: '現價距43月均線%分桶（只用已完成月份，無未來函數）',
      stat: '加權1997–2026：-10~0%共705天20日勝率<b class="num">70.9%</b>均<b class="r">+2.18%</b>（最好）；0~10%均+0.98%；10~25%均+0.03%（最弱）；25~50%均+0.64%；<-10%勝率51%均+0.97%（60日+4.87%靠大反彈）；>50%數字被2026單一行情段灌水',
      why: '距離分桶非單調：貼近/略低於43月線後續最好，高出10–25%最弱。國安基金歷次進場月份距43月線-22%~+14%都有，「在43月線附近」很寬，不能當精準進場線；>50%與<-10%分桶都集中在少數年代，樣本不獨立。',
      act: '普通：當長線風險溫度計（離越遠越不追、回到線附近才提高關注），不當進場線。' },
    { g: 'wait', name: '87/284黃金/死亡交叉', def: '87MA上穿284MA（黃金交叉）/下穿（死亡交叉）',
      stat: '加權1997–2026：黃金交叉僅<b class="num">11</b>次20日勝率81.8%均<b class="r">+3.27%</b>、60日+5.50%；死亡交叉僅<b class="num">10</b>次20日均<b class="g">-0.11%</b>、60日+0.27%',
      why: '方向符合直覺但29年只有約10次，統計上跟擲硬幣分不出來；且交叉是284天均線的落後結果，出現時趨勢已走很久。台指期2019後各3次更不能下結論。',
      act: '待驗證：只當格局確認的背景，不等交叉才動作；每日08:35記錄狀態累積。' },
    { g: 'wait', name: '台指VIX恐慌背離／VIX寶塔翻綠', def: '底部背離=指數收盤創20日新低且台指VIX未創20日新高；VIX寶塔翻綠=VIX收盤破前10日低點',
      stat: '台指VIX歷史只有74天（2026-09-01~12-18，期交所只保留近4個月）：底部背離首日3次（10/22、11/4、11/19）20日均<b class="g">-8.67%</b>；VIX翻綠3次；嚴格版（VIX≤前20日高×0.95）0次',
      why: '樣本只有單一崩跌行情段，背離後照樣大跌，現在用就是拿3次經驗當規則。定義已寫死在②K線頁並每日顯示，等累積滿1年/30次事件再評。',
      act: '待驗證：只當觀察提醒，不當抄底訊號；08:35排程每日記錄背離/翻綠狀態結算5/20/60日。' },
    { g: 'wait', name: '鄭詩翰2027展望（CB計畫/逃命波/勞動節空手）', def: 'CB均價105/100 ABC計畫；2027上半年逃命波、勞動節後空手；43月線26,000–27,000',
      stat: '43月線實測（2026-12-18）：台指期口徑已完成月份<b class="num">26,459</b>、含本月估算26,977，與展望區間吻合；CB均價本站無歷史資料、無法回測；逃命波/勞動節是未來主張',
      why: '展望主張不是可回測規則：CB計畫需要CB均價序列（未取得），時間主張（勞動節）無定義可驗證。43月線數字本身已驗證並上線顯示。',
      act: '待驗證：只記錄主張與日期，2027年逐季對照；不做成訊號、不改燈號。' },
    { g: 'bad', name: 'K棒型態', def: '吞噬/錘子/晨星等自動偵測型態',
      stat: '偏多 <b class="num">144</b>次／偏空 <b class="num">181</b>次，5日與20日報酬都跟任意一天差不多（STRATEGIES.md）',
      why: '為什麼不行：型態定義主觀、同一根K在不同位置意義相反；台指期日K噪音大，型態出現後沒有延續優勢。',
      act: '處置：僅提醒看位置，不當訊號，文案已加註。' },
    { g: 'bad', name: '費氏／魯卡斯時間窗', def: '起算日後21/34日（費氏）、11/18/29/47日（魯卡斯）',
      stat: '費氏窗轉折率 <b class="num">14%/11%</b>，任意一天 <b class="num">11%</b>；魯卡斯未驗證',
      why: '為什麼不行：時間對稱是假設、無統計證據，起算點一換日期全變，事後總能找到「剛好轉折」的日子。',
      act: '處置：只當提醒日，時間到不代表轉折。' },
    { g: 'bad', name: '外資期貨未平倉（日變化）', def: '外資台指期淨部位日變化/百分位',
      stat: '266天：日變化與未來1/5/20日相關 <b class="num">-0.00/0.02/0.10</b>（弱關聯）',
      why: '為什麼不行：外資期貨空單大量是現貨避險與套利，不是方向押注；水準相關高是趨勢混雜假象，日變化才是乾淨檢驗、結果近乎零。',
      act: '處置：不看水準猜方向，只看極端百分位當情緒對照，不改燈號。' },
    { g: 'bad', name: '法人選擇權燈號（預測力）', def: '強烈偏多/偏空燈號對未來20日',
      stat: '260天：強烈偏多20日 <b class="r">+6.53%</b>、強烈偏空 <b class="r">+1.45%</b>，但分前後半段相關<b>翻號</b>',
      why: '為什麼不行（暫時）：樣本只有單一行情段，表面單調是行情段假象；分段檢驗方向不穩，據此調燈號就是過擬合。',
      act: '處置：燈號邏輯不動、繼續累積樣本，每日判斷紀錄驗證中（見下方判斷驗證區）。' },
    { g: 'bad', name: '市場溫度中性區（45–60）', def: '溫度落在中性區的未來報酬',
      stat: '240天分桶：中性區20日均 <b class="r">+0.37%</b>、勝率 <b class="num">53%</b>，與基準無差別',
      why: '為什麼不行：中性區就是多空訊號互相抵銷，本來就沒有方向資訊；溫度只有極端區才有區分度（見可用清單）。',
      act: '處置：中性區不動作、等確認；溫度當狀態彙整不當預測分數。' },
    { g: 'bad', name: '布林擠壓必出大行情／通道接近上軌追多', def: '帶寬<5%後大波動；通道位置80–100%續漲',
      stat: '擠壓42次後20日絕對漲跌 <b class="num">4.55%</b>（平常4.99%）；通道80–100%共249天20日均 <b class="r">+0.14%</b>',
      why: '為什麼不行：擠壓只說波動低、不說方向與時機；接近通道上軌是全樣本最弱位置，追多風險報酬差，突破站穩才轉強。',
      act: '處置：文案已修正；通道寬度上限12%試行中、每日追蹤去留。' },
    { g: 'bad', name: 'W底形成中先買／M頭跌破頸線做空', def: '雙底未突破頸線先進場；雙頂跌破頸線',
      stat: 'W底形成中26次20日 <b class="g">-0.55%</b>；突破頸線9次 <b class="r">+3.17%</b>；M頭跌破15次 <b class="g">-0.10%</b>',
      why: '為什麼不行：形成中隨時可被破壞（第二底再破就是地獄列車）；M頭跌破後常已跌完。確認後的W底才有意義但樣本小。',
      act: '處置：等突破頸線＋量能確認；劇本看板標狀態不預判。' },
    { g: 'mid', name: '亞當理論投影', def: '過去走勢以現價鏡射到未來',
      stat: '方向命中 <b class="num">56.0%</b>（1,712次），終點誤差平均 <b class="num">7.24%</b>',
      why: '略高於擲硬幣，本質是趨勢延續假設；起點一換投影全變，目標價精度差。',
      act: '普通：只當目標分層的一個情境價，不當預測。' },
    { g: 'mid', name: '台股VIX高檔（≥35）底部觀察', def: '台股VIX衝高百分位標底部訊號',
      stat: '74天樣本：33天20日均 <b class="g">-5.72%</b>（同期平常-6.36%）',
      why: '樣本只有單邊下跌段，恐慌高不代表跌完；百分位門檻參考性有限。',
      act: '普通：底部觀察打折看，累積歷史後再評。' },
    { g: 'good', name: '美國VIX底部訊號', def: '美VIX衝歷史高百分位（擴張窗門檻，無未來函數）',
      stat: '<b class="num">16</b>次、勝率 <b class="num">81%</b>、平均 <b class="r">+3.04%</b>',
      why: '恐慌極端後均值回歸在美股樣本成立；但次數少、屬事件型訊號。',
      act: '可用：極端時當底部觀察加分，不單獨抄底。' },
    { g: 'good', name: '市場溫度偏多／偏熱區（60–100）', def: '溫度60–75、75–100分桶未來20日',
      stat: '60–75：20日 <b class="r">+3.76%</b>勝率<b class="num">75%</b>；75–100：<b class="r">+5.85%</b>勝率<b class="num">82%</b>（240天，極端區樣本少）',
      why: '溫度高代表多項指標同向，趨勢延續效果明顯；但單一行情段、狀態樣本重疊，要打折。',
      act: '可用（打折）：偏熱不追價、但也不逆勢做空；每日驗證累積中。' },
    { g: 'mid', name: '均線組站上條數（20/50/100/200）', def: 'QQQ圖手法：多組均線排列與現價站上條數',
      stat: '約1,700根：站上0條20日均 <b class="r">+0.30%</b>、4條 <b class="r">+2.03%</b>單調遞增；多頭排列20日 <b class="r">+1.83%</b>、空頭排列 <b class="r">+2.28%</b>',
      why: '站上條數有區分度（趨勢狀態），但排列本身不行：空頭排列後常均值回歸反彈，樣本又是多頭行情段。',
      act: '普通：看站上條數與短均斜率當格局，不看排列標籤下單；每日08:35重算。' },
    { g: 'mid', name: '斐波那契均線55/89多空濾網（13/34/55/89）', def: '高🎡手法：55判斷多空、89判斷大方向與壓力、看週K收盤',
      stat: '1,934根：站上55後20日 <b class="r">+2.23%</b>勝<b class="num">67.6%</b>、站上89 <b class="r">+2.25%</b>勝<b class="num">66.8%</b>；站上50 +2.20%、87 +2.26%幾乎一樣',
      why: '有效的是中長均線格局，不是斐波那契數字本身；與50/200、87/284區分度相同。',
      act: '普通：55/89當多空與大方向濾網，週K收盤確認；每日08:35重算。' },
    { g: 'bad', name: '55上穿89交叉進場', def: '55日均線上穿89日均線做多',
      stat: '僅 <b class="num">8</b>次，20日均 <b class="g">-0.36%</b>、60日 +6.07%（7次）',
      why: '為什麼不行：交叉太慢、樣本太小，20日無優勢；50上穿200（3次）、87上穿284（3次）同樣不能當訊號。',
      act: '處置：交叉只當格局標籤，不當進場觸發。' },
    { g: 'bad', name: '支撐壓力區突破追價／跌破做空', def: '波段群聚+成交密集區間，收盤突破上緣/跌破下緣',
      stat: '突破壓力區 <b class="num">86</b>次20日均 <b class="r">+0.66%</b>勝率<b class="num">56%</b>；跌破支撐區 <b class="num">79</b>次20日均 <b class="r">+0.53%</b>（假跌破多）',
      why: '為什麼不行：區間突破第一根常是假突破/假跌破，追價報酬薄；區間本身當「在哪裡小心」有用，當觸發訊號不行。',
      act: '處置：區間只當壓力支撐地圖，突破要收盤站穩+量能，不追第一根。' },
    { g: 'wait', name: '艾略特ABC投影', def: 'A/B/C數浪、目標帶1.0/1.382/1.618',
      stat: '未回測；目前目標帶 42,741／45,705／47,536',
      why: '數浪主觀、事後可重數，自動規則（波段低→高→低）雖已寫死，但目標達標率從未統計。',
      act: '待驗證：只當情境對照；驗證方式＝歷史自動數浪達標率/失效率，08:35排程補測。' },
    { g: 'wait', name: '劇本看板四劇本', def: '地獄列車/W底/右肩/ABC狀態判定',
      stat: '2026-12-20上線，尚無完整劇本走完紀錄',
      why: '劇本是情境管理工具、不是預測；準不準要看觸發後走勢與切換是否及時，現在沒樣本。',
      act: '待驗證：每日記錄劇本狀態（判斷驗證區），走完一套結算一套。' },
    { g: 'wait', name: '籌碼表白話判讀／即時提醒', def: 'C-P淨流比判偏多/偏空/拉扯；翻向/異常放大/主力轉移/內外盤極端跳提醒',
      stat: '2026-12-20上線，零實盤提醒樣本；提醒紀錄存瀏覽器 chipAlertLog',
      why: '判讀門檻（淨流比±0.15）與提醒門檻是經驗值未回測；快照內外盤分類本身是近似，提醒後走勢未統計前不能當訊號。',
      act: '待驗證：08:35排程讀提醒紀錄，統計提醒後當日/隔日走勢方向與幅度，累積20個交易日再評門檻。' },
    { g: 'wait', name: 'OP籌碼流／尾盤異常', def: '群益快照內外盤淨流、C-P、尾盤尖峰倍數',
      stat: '群益未真連線，零實盤樣本',
      why: '快照分類是近似（多筆成交壓一筆），方向與量級誤差未知；付費指標宣稱領先未公開驗證。',
      act: '待驗證：連上後每日存尾盤紀錄，隔日驗證方向，累積20個交易日再評。' },
    { g: 'wait', name: '紫線OP籌碼突破（自家版）', def: 'C-P累積淨流正規化紫值，開盤30分鐘高低±100紫點門檻，突破/跌破/±1000/±2000/背離提醒',
      stat: '2026-12-20上線，零實盤訊號樣本；訊號紀錄存 purplelog（後端或localStorage）',
      why: '概念來自Threads @annie_gemsilica分享，原作者公式保密、門檻動態；本站門檻與正規化是自家定義，突破後趨勢延續率、假突破率、背離反向效果全未統計，盤整盤容易來回假突破。',
      act: '待驗證：08:35排程讀purplelog，統計訊號後當日/隔日期貨方向與幅度，累積20個交易日再評門檻與緩衝。' },
    { g: 'wait', name: 'BC/SC/BP/SP四象限＋SC/SP賣方牆', def: 'BC+SP偏多/SC+BP偏空/BC+BP買方主導波動放大/SC+SP賣方主導區間；逐履約價賣方累積前3名為壓力/支撐牆',
      stat: '2026-12-20上線，零實盤樣本；每日象限與牆存後端紀錄、翻象限存bcsplog',
      why: '快照內外盤分類是近似，賣方量含避險與價差單不全是方向牆；象限強度與撞牆/穿牆後走勢未統計，How貼文39000/40000SC壓制是單日觀察。',
      act: '待驗證：08:35排程隔日驗證價格是否被牆擋住、穿牆後1日走勢、翻象限後當日/隔日方向，累積20個交易日再評。' },
    { g: 'wait', name: '三週期判讀（60分/日線/週月計分）', def: 'KD/MACD/布林/均線±1計分判多空',
      stat: '2026-12-20開始每日記錄，命中率見下方判斷驗證區',
      why: '計分是透明彙整、不是回測最佳化權重；各週期命中率要累積才知道。',
      act: '待驗證：短線1日/中線5日/長線20日自動驗證，08:35排程彙整。' },
    { g: 'wait', name: '60分KD極端值（K>95/K<5）', def: '極端過熱/超賣小賭回布林中線',
      stat: '日K版K>95首日僅4次；60分歷史不足',
      why: '強趨勢KD會鈍化，極端值出現次數少，單次成功（如12/18）不代表規則成立。',
      act: '待驗證：群益分鐘K累積後回測4/12/24根報酬與鈍化分段。' },
    { g: 'wait', name: '最大未平倉履約價壓力/支撐', def: 'Call最大OI履約價當壓力、Put最大OI當支撐（盤後籌碼快訊）',
      stat: '2026-12-20上線；12/18 Call最大 42,900（9,554口）、Put最大 36,000（2,142口）',
      why: '賣方牆邏輯直觀，但遠月大OI會入選、結算後牆會移動，價格碰牆反彈率從未統計。',
      act: '待驗證：每日記錄最大OI價位，08:35排程統計碰觸後1/5日反彈/跌破率，累積30次再評。' },
    { g: 'wait', name: 'PCR極端值（近月/全月）', def: 'PCR低=Call OI遠多於Put、PCR高=Put避險擁擠',
      stat: '12/18近月0.536、全月0.380；歷史百分位在溫度分項已有，極端事件未單獨統計',
      why: '結算日PCR跳動大（到期契約消失），極端值常是結算機械效應而非情緒；需分結算/非結算日看。',
      act: '待驗證：累積PCR序列，測百分位<10/>90後1/5/20日報酬，結算日分開統計。' },
    { g: 'wait', name: '初升波量能門檻／記憶體循環提醒', def: '上市成交金額1.05兆/低標9,000億；長約+擴產=報價族群高點',
      stat: '12/18上市1.0597兆達門檻（含富時調整放大）；觀點來自公開節目，未回測',
      why: '門檻是經驗值非統計最佳化，調整日量能失真；記憶體提醒是產業觀點、無量化規則。',
      act: '待驗證：記錄達標日後5/20日走勢與族群相對表現，累積樣本再評。' },
    { g: 'wait', name: 'V杯杯週一劇本價位（2026-12-21）', def: '39,361/39,659/39,880/39,956/40,000五價位，依開盤位置分找多/做空劇本',
      stat: '2026-12-20貼文，週一單日劇本，尚無結果；夜盤收39,571',
      why: '單日價位劇本、作者判讀邏輯未公開回測；富台換倉成本40,000為估計值，劇本條件（開盤附近定義）有主觀空間。',
      act: '待驗證：決策頁自動記錄週一實際開盤/高低/收盤與落入劇本，08:35排程結算劇本方向與幅度，單次結果只當紀錄不下結論。' },
    { g: 'wait', name: '4小時頭肩底/頂＋頸線回測確認（秋爸移植）', def: '60分合成4小時K，頭肩型態突破頸線後回測守住才確認，雙劇本分支', stat: '4小時資料約6週178根、完整型態0次無法驗證；日K同規則2019–2026突破6次：回測守住3次20日均-1.08%、沒回測直接走3次+6.35%', why: '樣本太小且回測守住組反而較差（等回測可能錯過強勢段）；幣圈24小時連續交易與台指日夜盤跳空不同，移植效果未證。', act: '待驗證：K線頁每日記錄4小時型態狀態（txo.hs4log），08:35排程結算突破/回測後6/12根4小時走勢，累積10次型態再評。' },
    { g: 'wait', name: 'Edith真假W底檢核表（五項健康分數）', def: '第二底賣壓減弱/探底量縮反彈增量/突破下降趨勢線/帶量突破頸線站穩/高低點墊高，②K線頁自動打勾打叉',
      stat: '2026-12-20上線；12/18檢核 <b class="num">2/5</b>（第二底34,982墊高154點✓、探底量縮反彈增量✓；趨勢線40,685未破✗、頸線42,587未破✗、高低點未墊高✗），收38,757',
      why: '檢核表是確認清單不是回測規則：五項門檻與權重未統計，分數與後續報酬關係未知；形成中W底先買回測本來就弱（26次20日-0.55%），檢核分數高是否真的改善未驗證。',
      act: '待驗證：每日記錄分數與逐項狀態（localStorage txo.wchecklog），08:35排程對照5/20日走勢與頸線突破/失效結果，累積30個W底事件再評分級。' },
    { g: 'wait', name: '爆量滯漲（金額大增指數不漲）', def: '上市成交金額較前一日+25%以上且指數漲幅≤0.8%（量價卡自動偵測）',
      stat: '12/18觸發：金額+38.5%、指數+0.44%（含富時調整放大）；歷史事件未統計',
      why: '調整日/換股量會機械放大金額，爆量不全是賣壓；門檻25%/0.8%是經驗值，觸發後隔日/5日走勢未統計前不能當轉弱訊號。',
      act: '待驗證：08:35排程記錄觸發日，結算隔日/5日報酬並標記調整日，累積30次再評。' },
    { g: 'wait', name: 'Edith逐條主張（MACD零軸下改善/布林中軌攻防）', def: 'MACD零軸下金叉改善不等於反轉；布林中軌攻防失敗偏弱；頸線未破W底未確認',
      stat: '12/18：DIF零軸下改善中、收38,757低於布林中軌38,988、頸線42,587未破；主張待後續走勢對照',
      why: '單次盤勢判讀、無樣本；MACD交叉回測本來就無預測力（見不行清單），零軸位置只是狀態；布林中軌攻防成敗定義需事前寫死才可驗證。',
      act: '待驗證：08:35排程逐條記錄對錯（站回中軌/頸線突破/跌破失效價），走完本波W底結算一次。' },
    { g: 'mid', name: 'Abby低流動性掃盤警示（午夜前假突破不追）', def: '夜盤60分掃破前10根前高/前低≥0.12%後同根/下一根收盤猴回區間＝掃流動性；12點後仍收區間外＝真突破確認（@abby.crycry）',
      stat: '2026-11-09~12-19夜盤44次掃破回收：反向4根60分勝率<b class="num">59%</b>但平均<b class="g">-0.01%</b>、夜盤收盤勝率48%平均-0.17%；午夜前31次4根勝率61%平均-0.01%；量縮子集僅5次；午夜前收盤突破22次，12點後延續率僅50%、平均-0.14%',
      why: '勝率過半但平均≈0：小贏多次、真突破時被碾一次（肥尾），逆勢進場期望值不成立；但「午夜前突破追價」延續率只有50%，不追、等12點確認是對的防禦。量縮子集樣本太小，量縮是否加分未證。',
      act: '普通：只當不追警示與12點確認框架，不當逆勢訊號；②K線頁Abby卡每日記錄事件（txo.abbylog），08:35結算掃盤後4/12根、夜盤收盤與12點確認對錯，累積100次再評。' },
    { g: 'mid', name: 'Abby動能Tempo（1H/4H/1D一致性＋速度）', def: '三週期收盤vs20期均線方向一致性；1H速度=6小時漲跌幅，強動能=歷史前1/3（≥1.79%）逆勢危險（@abby.crycry）',
      stat: '60分565根（2026-11-09~12-19）：三週期一致232根後12根延續勝率<b class="num">55%</b>平均+0.13%，不一致43%平均+0.25%；強動能逆勢勝率僅<b class="num">40%</b>平均<b class="g">-0.73%</b>，弱動能逆勢57%平均+0.08%',
      why: '最有證據的是「動能太強不要逆勢」；一致性提高勝率但平均報酬沒贏不一致組（樣本僅6週、重疊根數高估有效樣本、多頭段為主）。上下刷警示（穿越20均線≥3次）未單獨回測。',
      act: '普通：強動能時禁止摸頭摸底、一致時順勢優先；08:35每日記錄Tempo狀態結算12根延續，累積3個月60分資料再評分級。' },
    { g: 'wait', name: 'Abby保本出場紀律（保本停損）', def: '獲利達門檻把停損移到開倉價（交易計畫頁既有提醒，預設150點）',
      stat: '紀律規則非方向預測，無回測勝率；效果取決於使用者實際執行與門檻設定',
      why: '保本太早會被正常波動洗出場、太晚失去保護，150點門檻未用使用者交易紀錄驗證；它降低單筆尾部虧損，不提高方向準確率。',
      act: '待驗證：只當出場紀律提醒連結交易計畫；累積模擬/實際交易紀錄後比較保本前後期望值再調門檻。' },
    { g: 'bad', name: 'End Young盤向往下／同向往下（還原版代理）', def: '市場成本(20日量加權典型價)EMA12斜率<0；同向=成本本身也往下。原公式未公開，⑧頁代理定義', stat: '1,934根：盤向往下614天5日勝率57.0%均<b class="r">+0.24%</b>、20日63.9%均<b class="r">+1.27%</b>；同向往下518天20日62.8%均<b class="r">+1.29%</b>；基準20日64.1%均+1.57%', why: '為什麼不行：「同向往下九成往下」在代理版不成立——往下後20日仍六成上漲、平均為正，只是略弱於基準。多頭行情段+跌深反彈蓋過盤向延續；也可能原指標盤向定義與代理不同，代理回測不能推翻原指標。', act: '處置：盤向只當格局背景/不抱多理由，不當做空訊號；每日eylog累積驗證。' },
    { g: 'bad', name: 'End Young力道高力竭／力道低反彈（還原版代理）', def: '力道乖離=(收盤-EMA20)/ATR14，>1力道高作空/離場、<-1力道低作多', stat: '力道高802天5日勝率59.7%均<b class="r">+0.52%</b>、20日66.7%均<b class="r">+1.88%</b>（贏基準）；力道低315天20日60.9%均<b class="r">+1.10%</b>', why: '為什麼不行：日線代理力道高是強趨勢狀態、反而續漲，力竭說不成立；力道低也只是平均較弱、不是反彈保證。EMA20乖離在趨勢盤長期>1，本質是趨勢延續不是力竭量測。', act: '處置：力道只當乖離位置提醒，不逆勢作空/摸底；原指標力道定義未知，待eylog與他主張逐日對照。' },
    { g: 'mid', name: 'End Young量能潮過1／唯一門檻組合（還原版代理）', def: '量能潮=5×(EMA12-EMA26)(漲跌幅%×相對量)>1；組合=力道>1+量能>1+站上市場成本', stat: '量能過1共193天5日勝率64.8%均<b class="r">+0.81%</b>、20日78.6%均<b class="r">+3.66%</b>；組合111天20日81.1%均<b class="r">+3.49%</b>；基準20日64.1%均+1.57%', why: '這組代理訊號明顯贏基準（量價同向強動能延續），但×5校準係數看過全樣本、狀態樣本重疊、強動能段集中，數字要打折；紅轉白178次20日勝率55.9%均+1.01%只算轉弱警戒、不是做空。', act: '普通：量能過1+站成本當轉強確認之一，不追第一根；08:35讀eylog累積樣本再評，樣本小待驗證。' },
    { g: 'mid', name: 'End Young週多方持續／三滿足（還原版代理）', def: '週K同公式：週盤向>0+週量能潮>0+週收>週成本（回測只用已完成週）；三滿足≥2=量能波峰後縮+力道>1+貼近布林上軌', stat: '週多方持續681天5日勝率60.2%均<b class="r">+0.59%</b>、20日64.2%均<b class="r">+1.87%</b>；週未持續20日均+1.40%。三滿足事件123次20日勝率61.0%均<b class="r">+1.67%</b>≈基準', why: '週多方持續短線較穩、符合「不逆長週期」當抱多濾網，但20日勝率與基準相同；三滿足後不跌、行情暫告一段在代理版無證據。主力VS散戶代理>0共275天20日70.7%均+2.93%，但只是成本位置代理、非真大戶資料。', act: '普通：週持續當抱多濾網、三滿足只當減碼警戒；12/18主張(39300/週未持續不抱多)逐日eylog結算，累積30次事件再評。' },
    { g: 'wait', name: '族群熱力圖強弱延續', def: '今日強勢族群隔日/5日延續',
      stat: '歷史自2026-12-20開始累積（sector_hist）',
      why: '之前每日覆蓋無歷史，無法驗證；族群輪動快，延續性存疑。',
      act: '待驗證：累積60個交易日後測延續率。' },
  ];

  // 判斷驗證區：讀 tfjudge 紀錄（後端或localStorage），驗三週期/劇本/燈號/溫度
  function judgeSection(bars, records) {
    const idx = new Map(bars.map((b, i) => [b.t, i]));
    const ret = (rec, h) => { const i = idx.get(rec.date);
      return i == null || i + h >= bars.length ? null : bars[i + h].c / bars[i].c * 100 - 100 };
    const dirOf = v => v == null ? null : /偏多/.test(v) ? 1 : /偏空/.test(v) ? -1 : 0;
    const hit = (key, h, dirFn) => {
      const vs = records.map(r => { const d = dirFn(r), rr = ret(r, h);
        return d && rr != null ? { hit: d > 0 ? rr > 0 : rr < 0, rr: d * rr } : null }).filter(Boolean);
      return vs.length ? `<b class="num">${vs.filter(v => v.hit).length}/${vs.length}</b>（${(vs.filter(v => v.hit).length / vs.length * 100).toFixed(0)}%）方向均<b class="${colN(vs.reduce((a, v) => a + v.rr, 0) / vs.length)}">${pc(vs.reduce((a, v) => a + v.rr, 0) / vs.length)}</b>`
        : '尚無可驗證紀錄';
    };
    const tempDir = r => r.temp == null ? null : r.temp >= 60 ? 1 : r.temp < 45 ? -1 : 0;
    const rows = records.slice(-15).reverse().map(r => {
      const v1 = ret(r, 1), v5 = ret(r, 5), v20 = ret(r, 20);
      const cell = (v, d) => v == null ? '待驗證' : `<b class="${colN(v)}">${pc(v)}</b>${d ? (d > 0 === v > 0 ? ' ✅' : ' ❌') : ''}`;
      return `<tr><td>${r.date}</td><td>${n(r.px)}</td>
<td>${r.short || '–'}</td><td>${r.mid || '–'}</td><td>${r.long || '–'}</td>
<td>${r.light || '–'}</td><td>${r.temp != null ? r.temp.toFixed(0) : '–'}</td>
<td style="min-width:180px">${r.scen || '–'}</td>
<td>${cell(v1, dirOf(r.short))}</td><td>${cell(v5, dirOf(r.mid))}</td><td>${cell(v20, dirOf(r.long))}</td></tr>`;
    }).join('');
    return `<section class="sec" id="judge-verify"><h2>判斷驗證：每日判斷準不準、錯在哪</h2>
<p>紀錄來源：${Store.where()}（<b>tfjudge</b>，每日開啟每日決策頁自動記一筆；接後端存 backend/data/tfjudge.json，08:35排程讀取彙整）。共 <b class="num">${records.length}</b> 筆。
中性判斷不計命中率（沒方向就不能算對）。</p>
<div class="sigs">
<div class="sig" style="border-top:4px solid #ff4d4f"><div><b>60分短線 → 1日</b></div><p>${hit('short', 1, r => dirOf(r.short))}</p></div>
<div class="sig" style="border-top:4px solid #f5c518"><div><b>日線中線 → 5日</b></div><p>${hit('mid', 5, r => dirOf(r.mid))}</p></div>
<div class="sig" style="border-top:4px solid #6c9cff"><div><b>週月長線 → 20日</b></div><p>${hit('long', 20, r => dirOf(r.long))}</p></div>
<div class="sig" style="border-top:4px solid #c77dff"><div><b>法人燈號 → 5日／20日</b></div><p>5日 ${hit('light', 5, r => dirOf(r.light))}<br>20日 ${hit('light', 20, r => dirOf(r.light))}</p></div>
<div class="sig" style="border-top:4px solid #ff8a3d"><div><b>市場溫度方向 → 5日／20日</b></div><p>5日 ${hit('temp', 5, tempDir)}<br>20日 ${hit('temp', 20, tempDir)}<br><span class="muted">溫度≥60算偏多、&lt;45算偏空、中性不計</span></p></div>
</div>
${records.length ? `<div style="overflow-x:auto"><table class="mini"><thead><tr><th>日期</th><th>收盤</th><th>60分</th><th>日線</th><th>週月</th><th>燈號</th><th>溫度</th><th>劇本狀態</th><th>1日後</th><th>5日後</th><th>20日後</th></tr></thead><tbody>${rows}</tbody></table></div>
<p class="muted">✅＝該週期方向與後續漲跌一致，❌＝不一致（錯在哪看同一列：哪個週期判錯、當時劇本與燈號是什麼）。劇本本身走完一套才結算，狀態變化先看這張表逐日對照。</p>`
: '<p class="muted">尚無紀錄：先開一次「① 總覽→每日決策」就會自動記下今天這筆，之後每天累積、自動驗證。</p>'}
</section>`;
  }

  async function render(el) {
    el.innerHTML = '<p class="empty">重算全部指標準確度中…</p>';
    const bars = await loadBars();
    if (S.route !== 'accuracy') return;
    if (bars.length < 220) { el.innerHTML = '<p class="empty">台指期日K不足，算不出準確度。</p>'; return }
    const records = await Store.load('tfjudge');
    const { base, entries } = liveEntries(bars);
    const all = [...entries, ...STATIC];
    const order = ['bad', 'mid', 'wait', 'good'];
    let ci = 0;
    const card = e => `<div class="sig" style="border-top:4px solid ${PAL[ci++ % PAL.length]}">
<div><b>${e.name}</b><span class="bd">${GRADE[e.g][0].split(' ')[0]}</span></div>
<p><b>訊號定義：</b>${e.def}</p><p><b>實測：</b>${e.stat}</p>
<p>${e.why}</p><p><b>${e.act}</b></p></div>`;
    const counts = order.map(g => `${GRADE[g][0]} <b class="num">${all.filter(e => e.g === g).length}</b>項`).join('・');
    el.innerHTML = `<section class="hero"><h1>準確度檢視／不行清單</h1>
<p>全部指標統一分級，<b class="r">不行的置頂</b>，每項寫明實測數字與為什麼不行。${counts}。</p>
<p class="muted">基準（對照組）：台指期日K ${bars[0].t}～${bars[bars.length - 1].t} 共 <b class="num">${bars.length}</b>根，
任意一天進場 ${fmtF(base)}。多頭市場基準本來就偏上，訊號要贏過基準才算有用。
能重算的條目每次開頁即時重算（資料更新自動變新）；靜態條目引用 STRATEGIES.md 實測，最後更新 2026-12-20，每日08:35回測排程更新分級與數字。</p></section>
${order.map(g => `<section class="sec" style="border-color:${GRADE[g][1]}"><h2 style="color:${GRADE[g][1]}">${GRADE[g][0]}</h2>
<p class="muted">${GRADE[g][2]}</p><div class="sigs">${all.filter(e => e.g === g).map(card).join('')}</div></section>`).join('')}
${judgeSection(bars, records)}
<section class="sec"><h2>回測方法與限制（先看懂再用數字）</h2>
<p>方法：訊號只用當日以前資料（百分位用擴張窗、無未來函數），前瞻報酬為訊號日收盤後1/5/20個交易日，
與任意一天的基準比較；狀態型訊號（雲帶位置等）樣本彼此重疊，勝率不可當獨立事件看。</p>
<p>限制：①日K為近月合約拼接、未還原換月價差，換月跳空會影響均線/雲帶/缺口；
②未計滑點與手續費，短線訊號實際更差；③法人/PCR只有近260天、台股VIX近74天，屬單一行情段，
分段翻號的結論一律打折；④參數看過全樣本再挑就是過擬合，本頁分級以分段穩定與贏基準為準；
⑤過去有效不保證未來，市場結構改變（如暗池DIX 2019後失效）要靠每日驗證抓出來。</p>
<p class="muted">不是買賣建議。燈號邏輯未因本頁更動；要改任何權重/門檻，先在這裡看到證據再改。</p></section>`;
  }
  P.accuracy = { render };
  X['page-accuracy'] = ['準確度頁怎麼看', '<ul><li><b>不行清單置頂</b>：紅色區是實測無預測力的指標，不要拿來判方向。</li><li><b>實測數字</b>：1/5/20日勝率與平均報酬，要跟頁首基準比，贏基準才算有用。</li><li><b>判斷驗證區</b>：三週期/燈號/溫度每日判斷紀錄與命中率，錯在哪看逐日表。</li><li>每日08:35排程更新分級；能重算的條目開頁即時重算。</li></ul>'];
})();
