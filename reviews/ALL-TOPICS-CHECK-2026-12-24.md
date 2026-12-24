# 全部主題空間檢查（2026-12-24，Claude）

> 2026-12-24 第二輪：已用 Muse 匯出的 `reviews/spaces/` 補完空間那一半，見「空間那一半」一節；下方第一輪各表的 S 欄以該節為準。

依 HANDOFF「Claude 待接手：全部主題空間檢查」與 2026-12-24 09:10 派工狀態執行。基準：main e258252。

## 先說限制（不要混稱已檢查）

28 個空間本身在 Muse 的 artifact 目錄，**Claude 這邊打不開**（claude.ai 帳號的 artifact 清單只有 6 個舊頁，沒有這 28 個 slug）。所以：

- 五項裡「空間頁面」那部分（空間的第一屏、手機版面、空間自己的排程紀錄、空間裡的主張與結算文字、圖片是否已讀）**全部標「待確認」**，Claude 沒看到、不宣稱通過。
- 這次實際檢查的是 **options-bias repo 裡對應每個主題的東西**：觀察卡、作者最新主張卡、⑦準確度分級、`backtests/` 腳本能否重跑、組合測試（規則 8）、update.yml 排程、`docs/data` 新鮮度、跟 STRATEGIES/HANDOFF 是否一致，並用 repo 內行情資料核對到期主張。
- 要把空間那一半也檢查完，請 Muse 每個空間匯出「目前頁面全文＋最後更新時間＋排程設定與最近 3 次執行紀錄」到 `reviews/spaces/<slug>.md`（或任何 Claude 讀得到的位置），Claude 再補完五項。

## 這個 PR 已修（只改文字／標籤／快取版本，燈號與推播邏輯沒動）

| 檔案 | 改了什麼 | 證據 |
|---|---|---|
| `docs/js/accuracy.js` 組合條目（✓下跌中繼組合、？觀察中） | 數字對齊 `docs/data/combo_chip.json`：2,744→**3,868 次檢定**、效果 +21.4→**+23.7**、p 0.01→**0.016**、建模 p 0.038→**0.0499**、切點 11-17→**11-19**、觀察中 5→**8 組**（新增 K>D＋P/C高＋突破牆、外資選擇權偏多＋籌碼4項＋成本線上），各組驗證段 p 改成 json 值 | combo_chip.json `tested`、`rows` |
| `haruto.js`、`accuracy.js`、`STRATEGIES.md` | haruto A≥80「擁擠警戒成立」改成**未證實**：-0.68% 是重疊計算 n=207；20 日去重只有 19 次、均 **+0.77%**、跌 37%，方向相反。STRATEGIES 的 ◎ 改 ？（⑦ 的 ◎ 是「複核中」） | 實跑 `backtests/haruto11d.py` 輸出 |
| `accuracy.js` 維加斯、PA 結構條目 | 原寫「每日狀態由管線重算寫入 verify_log.json」不實：verify_log 只有 sweet／fib／buare。改成「只存本機瀏覽器、自動結算待補」 | `daily_settle.py`、verify_log.json `stats` |
| `hushifib.js` | 卡片標題補「本站代理規則」（作者手動選點，腳本本來就寫代理版） | `backtests/hushi_fib.py:5` |
| `sweetzone.js` | 檔頭註解 △ 改 ◎複核中，跟⑦一致 | `accuracy.js` sweet 條目 |
| `HANDOFF.md:147` | 「update.yml 排程推不上去」標已解決（multik/stocks/global/margin8/daily_settle 都已在 update.yml） | update.yml:67-79 |
| `docs/index.html` | accuracy v64、hushifib v3、haruto v2，避免手機吃舊快取 | — |

## 逐空間結果（A＝repo 觀察卡／標示、B＝backtests 可重跑、C＝⑦分級一致、D＝組合測試、S＝空間頁面）

符號：✓ 通過、✗ 問題、？ 待確認、— 不適用。S 欄全部「？」（理由見上）。

### 作者 14

| 空間 | A | B | C | D | S | 主要問題（證據） |
|---|---|---|---|---|---|---|
| 618哥 `618ge-ce-lue-yan-zheng` | ✓ 代理卡 kchart.js:1789、摩台轉倉 rollover.js | ✗ 618 代理「n=18」沒有腳本 | ✓ 三條 wait；✗ 摩台轉倉卡沒有⑦條目 | ✗ 未納入 | ？ | 卡寫「08:35 結算 txo.t618log」（kchart.js:1814），repo 沒有程式結算；⑦讀數停在 12/18 |
| Abby `abby-ce-lue-yan-zheng` | ✓ 空軍守則、維加斯/斐波/PA 標「非原參數」 | 部分：斐波在 daily_settle；掃盤/Tempo/維加斯/PA 沒腳本 | ✗ 斐波⑦是 ◎（12/22 優化），STRATEGIES:702 還是 ？，沒記改分級 | 部分：vegas 只在 combo_search 投票式 | ？ | PA/SNR 來源含聊天室成員 cody.0508（STRATEGIES:700），卡和⑦只寫 Abby；Threads @abby.crycry 與 X @abbycrycry 是否同一人待確認 |
| 陳飛鳥 `chen-fei-niao-xi-tong-yan-zheng` | 部分：三關價代理標黑箱；**DiXi 代理在 repo 不存在** | ✗ 只在瀏覽器即時重算 | ✓ | ✗ | ？ | HANDOFF「DiXi 代理吻合約 65%」repo 無代理可查；作者卡「38,000/38,150 測幅未到」已過期：12/23 台指期低 37,305 |
| End Young `end-young-ji-shu-fen-xi-yan-zheng` | ✓ ⑧分頁標還原版 | ✗ 沒腳本 | ✗ D 組合 STRATEGIES:542「48次勝87.5%均+4.44%」vs ⑦「勝85%均+4.39%」 | 部分：只有 cost20 | ？ | 作者卡 38,200「待確認」已跌破；同一列混用台指期高點與加權收盤沒標；STRATEGIES:504 量能潮公式舊 |
| 二哥 `er-ge-ce-lue-yan-zheng` | ✓ erge.js 標代理 | ✓ erge_noknife.py 重現 9 次、隔日跌 67% | ✓ wait | 部分：只有 retail_mtx | ？ | 卡寫「短線警戒成立」只有 9 次事件，未達顯著；HANDOFF:339 PR 號未補 |
| Frank Yu `frank-yu-ji-shu-fen-xi-yan-zheng` | 部分：型態指標在 kchart，沒標來源 | ✗ | ✗ STRATEGIES:29-33 寫「尚未回測」，⑦ 已分級（一目 good、KD bad…） | 部分 | ？ | repo 只到 12/20 方法；HANDOFF 說最新 12/23 18:39 文，repo 無紀錄、無不納入理由 |
| haruto11d `haruto11d-ce-lue-yan-zheng` | ✓ 標疑似／精神代理 | ✓ haruto11d.py 重現 | **已修**（見上） | 部分：B≈f_ratio 反向在 combo_chip（觀察中），卡沒引用；A 未納入 | ？ | HANDOFF 說 A/B 都是「空方比」，repo A 是 Call/Put OI 比，請 Muse 對原文 |
| 加密胡適 `jia-mi-hu-shi-ce-lue-yan-zheng` | **已修**（代理標示） | ✓ hushi_fib.py selftest 通過 | ✓ wait | ✗ | ？ | 作者卡「VIX 未觸 35.90」：repo 台VIX 12/17 起都在 35.90 之上（12/23 39.14），要標是哪個 VIX；YT 限流不能當「沒新片」 |
| keenspie 塚哥 `keenspie-zhong-ge-zhi-bo-xue-xi-yan-zheng` | — repo 完全沒有 | — | — | — | ？ | 沒寫不複製的原因（建議：直播主觀、字幕不全） |
| Logan羅根 `loganluo-gen-ce-lue-yan-zheng` | 只有作者卡一列 | — | — | — | ？ | 「跌破 38,400 全面轉空未觸發」已觸發（12/23 加權收 37,271）；12/22 22:34 的主張用 12/22 13:30 收盤算命中＝事後主張；價位沒標加權或台指期 |
| sweet `sweet-ce-lue-yan-zheng` | ✓ 標代理、預設關 | 部分：daily_settle ✓；原 #177 腳本沒留 | ✓（檔頭註解已修）；✗ STRATEGIES 沒有 sweet 一節 | ✗ | ？ | ⑦「5日勝82%」是近 250 日 verify_log 口徑，沒註明；作者卡停在 12/22，38,353 三根內站回沒結算；「留言補中繼」是否作者本人待確認 |
| 徐國華 `xu-guo-hua-ce-lue-yan-zheng` | **已處理**：溫度計代理卡已從網站移除（使用者決定） | ✗ 只在瀏覽器重算 | ✓ | ✗ | ？ | HANDOFF 說溫度計獨立不進 options-bias，**請使用者或 Muse 決定留或拿掉**；支撐二 38,000 已跌破沒結算 |
| YUNO `yuno-ce-lue-yan-zheng` | ✓ 標主觀計數 | ✗ 只在瀏覽器 | ✓ 分級；✗ ⑦讀數停 12/18「距失守 1,171 點」，12/23 台指期收 37,391 已跌破 38,400 | 部分 | ？ | 重數移線沒有版本紀錄（YUNO_DEF 還是 12/21 價位）；yunoting.com 在 repo 沒出現 |
| 鄭詩翰 `zheng-shi-han-ce-lue-yan-zheng` | ✓ CB 預警標觀察級 | ✓ cb_warning.py selftest 通過 | ✓；名稱「鄭大」「鄭詩翰」不統一 | ✗ CB 未進組合 | ？ | 作者卡沒有鄭詩翰一列；粉專 403 期間不能說沒新文 |

### 策略／指標 9

| 空間 | A | B | C | D | E 排程（repo） | S | 主要問題 |
|---|---|---|---|---|---|---|---|
| 投資策略訓練場 `tou-zi-ce-lue-xun-lian-chang` | 部分：117 張卡只有 3 張在 repo | ✗ | ✓ | 部分 | ？ 09:02 結算不在 repo | ？ | madisplog/snrlog 只存瀏覽器，STRATEGIES 寫 08:35 結算不成立 |
| 指標檢視回測實驗室 `zhi-biao-jian-shi-hui-ce-shi-yan-shi` | ✓ | ✓ daily_settle、daily_walkforward 重跑數字一致 | **已修**組合條目 | ✓ combo_chip 3,868 次 | ✗ daily_walkforward 不在 update.yml、結果不存檔 | ？ | — |
| 單邊行情預警 `dan-bian-xing-qing-yu-jing` | — 無 | — | — | — | ？ 07:12 不在 repo | ？ | 沒寫不複製原因（含美股 QQQ/SOXX，不能進 options-bias） |
| 下跌中繼 CTA `xia-die-zhong-ji-cta` | ✓ ①第一屏、標觀察 | ✗ cta_proxy.py 一載入就連網、結束日寫死、沒 selftest | ✗ 只有上漲中繼一條 △，翻空沒條目；△ 是加權回測、卡用台指期，沒樣本外就給 △ | ✗ | ✓ cta_upcont 在 daily_settle | ？ | 上漲中繼**部分同步**：卡、⑦、daily_settle 有；沒進 trend_cont/combo_chip、STRATEGIES 沒條目；「前向結算」其實是全期重算沒凍結日；cta.js 卡上放 SPY/QQQ/SOXX 對照文字 |
| 脆弱反彈 `cui-ruo-fan-dan-yu-jing-yan-zheng` | ✓ | ✓ fragile_rebound selftest；fragile_backtest 要連網 | ✓ wait；STRATEGIES 沒條目 | ✗ 只測反轉、沒兩兩／三項 | ✓ fragile.json 到 12/23，前向樣本 0 | ？ | — |
| 市場溫度計 `shi-chang-wen-du-ji` | 已從 options-bias 移除 | — | — | — | — | ？ | 只在獨立空間追蹤 |
| 癡心三角函數 `chi-xin-de-san-jiao-han-shu-duo-kong-zheng-he` | — 無 | — | — | — | ？ | ？ | 沒寫原因（來源是 Gmail、沒公式） |
| 選擇權買賣量教學 `xuan-ze-quan-mai-mai-liang-jian-kong-jiao-xue-zhui-zong` | ✓ 差距翻轉卡標待驗證 | ✓ opflow_cross selftest | ✓；STRATEGIES 沒條目 | 原因有寫（沒歷史） | gaplog 在電腦後端 | ？ | 已關翻邊頁內提醒、保留紀錄（使用者交 Claude 決定） |
| Threads @howjc.young.5 `threads-te-ding-zhang-hao-fa-yan-zhui-zong` | ✓ ⑧ 標還原版 | ✗ | ✓ | 部分 | eylog 在電腦後端 | ？ | 主張只登記到 12/21（卡上有明標） |

### 其他 5（只核第一屏與更新時間，全部在空間端）

台股監控網站 `tai-gu-jian-kong-wang-zhan`、moomoo 指標腳本工坊 `moomoo-zhi-biao-jiao-ben-gong-fang`、AI Atelier `ai-atelier`、Muse 額度追蹤 `muse-e-du-zhui-zong`、Muse 雲端硬碟 `muse-yun-duan-ying-die`：**全部 ？**，Claude 讀不到。moomoo 那邊 repo 的 HANDOFF 由 Claude 另案處理（moomoo-us-indicators PR #2）。

### 三條禁令

- 睿紳：程式與資料都已移除 ✓（只剩 HANDOFF 歷史紀錄）
- AI 群組：沒有重建 ✓
- 美股不混台股：燈號沒混 ✓；但 `cta.js:44` 有 SPY/QQQ/SOXX 對照文字、`authors-daily.js` 有海伊股倉（美股個股）與 Ant 美股圖 ✗

## 空間那一半（2026-12-24 補完，依 `reviews/spaces/` 28 份匯出）

**依據與限制：** Muse 匯出的是每個空間資料庫的唯讀摘要＋排程紀錄。匯出工具打不開空間的即時畫面，所以「第一屏、手機版面、按鈕能不能按」**還是待確認**，下表的「第一屏」只核資料有沒有更新到最新。行情用 repo 資料核對：12/23 加權收 37,271、低 37,263（multik.json）；台指期收 37,391、低 37,305（kline_d.json）；12/16 加權低 34,848、台指期低 34,982。

符號：✓ 通過、✗ 問題、？ 待確認。欄位：資料＝第一屏資料是否更新到 12/23 收盤或 12/24 盤前；準確＝價位／日期／商品口徑對得上；結算＝到期主張有結算、事後不計事前、分母誠實；排程＝最近幾次有跑成功。

### 作者 14

| 空間 | 資料 | 準確 | 結算 | 排程 | 問題（交 Muse） |
|---|---|---|---|---|---|
| 618哥 | ✓ 12/24 09:00 | ✓ | ✓ #33 摩台轉倉等 12/30 結算 | ✓ 兩支 3/3 成功 | 無 |
| Abby | ✓ 12/24 08:49 | ？ | ✗ | ✗ 12/24 verify 失敗 | X 回溯其實是 **0/約1,620**、cursor 無、種子文 403，不能寫「分批回溯中」，要寫「X 未讀到」；4 條 X 主張「原文日期未核對」卻列待驗證，原文讀到前應標未確認、不排入結算 |
| 陳飛鳥 | ✗ | ✓ 38,000/38,150 事後展示不計事前 ✓ | ✓ 事前 9 條對3/半3/錯3 | ✓ | 12/24 檢查時代理對照還停在 **12/22 收 38,952**，沒更新到 12/23 台指期收 37,391 |
| End Young | ✓ 12/24 08:51 | ✗ 小 | ✓ | ✓ | id13「距 37,200 僅 71 點」用的是收盤；用最低 37,263 是 **63 點**，判 partial 不變、數字改 |
| 二哥 | ✓ 12/24 09:04 | ✓ 價位都標加權／台指期 | ✓ id6 今天收盤結算當日窗 | ？ 4 支排程各只查得到 1 筆紀錄 | 無 |
| Frank Yu | ✓ 12/24 08:31 | ✗ | ？ 30 條裡 24 條未結算 | ✓ 12h＋3h 都成功 | id29 寫「加權守 34,982 三日」，但 34,982 是**台指期** 12/16 低，加權 12/16 低是 34,848；台指期條（id27）沒問題。24 條 in_progress/pending 很多沒有期限，建議逐條補判定日 |
| haruto11d | ✓ 12/24 09:04（作者 A/B 舊讀數有標 12/22） | ✓ | ✓ 長期主張 2029 不計短線 | ？ 各只 1 筆紀錄 | 作者 A 碼 1.59／B 碼 4.31，本站代理 12/23 是 A 2.45／B 16.46，**兩邊尺度差很多**，代理只能看自己的百分位，不能拿來對作者數字（本站卡已標精神代理，空間也建議寫明） |
| 加密胡適 | ✗ 主張判讀停在 12/22（限流） | ✓ VIX 指美股 VIX，空間口徑正確 | ✗ | ✗ verify 12/23、12/24 連兩天失敗 | 頁面寫「**事前命中率 0%**」，但事前主張 0 筆已結算，分母是 0，應寫「尚無樣本」不是 0%。本站卡原寫「VIX 未觸 35.90」，空間沒有 35.90 這條線，**本 PR 已改成美股 VIX 15.68、51.60/81–86** |
| keenspie 塚哥 | ✓ 12/24 08:36 | ✓ 轉私人只記標題 ✓ | ✓ 分母 64 條、觀念與喊單分開 | ✓（補抓 12/22–23 遇 429 失敗，12/24 成功） | 48 場只分析 24 場，覆蓋率要在第一屏寫明，避免把半數直播的結果當全部 |
| Logan羅根 | ✓ 12/24 09:13 | ✓ | ✗ 小 | ✗ 沒有空間自己的刷新排程；12/24 verify 失敗（429） | id2「條件式判讀＝命中」：多分支條件主張任一分支觸發就算命中，會灌水，建議標「條件式、不計入命中率」或拆分支。原本擔心的「事後主張算命中」：空間記的發文日是 12/21，不成立 |
| sweet | ✓ 12/24 09:03 | ✓ | ？ | ？ 只有 2 筆紀錄 | id1「5 日約 12/28」、id2「5 日約 12/29」看起來沒扣 **12/25 行憲紀念日休市**，若照台灣交易日應是 12/29、12/30，請用期交所行事曆確認 |
| 徐國華 | ✓ 12/24 08:58 | ？ 五線沒標加權或台指期 | ✗ | ✓ | 12/23 同一主張**重複兩條**（id4、id5）都記「錯」，列表會變成 1 對 3 錯，排程摘要是 1 對 2 錯，要合併成一條 |
| YUNO | ✓ 12/24 08:56 | ✓ 重數移線有記錄、作者認錯有標 | ✗ | ✓ | id3「12/17 注意 38,4xx 支撐」還在進行中，12/23 台指期收 37,391 已跌破，該結算為支撐失守 |
| 鄭詩翰 | ✓ 12/24 08:27 | ✓ 粉專 403 有標、不說沒新文 ✓ | ？ 11 條待驗證沒列出 | ✓ | 待驗證 11 條請在第一屏列出期限，否則看不出哪些該結算 |

### 策略／指標 9

| 空間 | 資料 | 準確 | 結算 | 排程 | 問題（交 Muse） |
|---|---|---|---|---|---|
| 投資策略訓練場 | ✓ 120 卡 12/24 09:02 驗證 | ✓ | ✓ 已結算 4 對 4 錯、8 張失效有記 | ✓ | 3 支排程（positioning-auto、spx-resonance、us-breadth）匯出沒查，待確認 |
| 指標檢視回測實驗室 | ✗ | ✗ | ✗ | ✗ | ① market_snapshots 價格是 12/23 收盤，**bar_date 卻標 12/22**，「並記不修正」不行，日期要改；② **judgments 182 筆全部待驗證、0 筆結算**，eval_date 都空，結算沒在跑；③ **options-bias-backtest-daily 12/22、12/23、12/24 連三天失敗**（repo 沒過執行風險檢查），08:35 全靠 Muse 手動補跑；④ 空間綁定 options-bias 卻放 SPY/QQQ/SOXX/SOXL/SOXS 判斷，美股應移到 moomoo 那邊 |
| 單邊行情預警 | ✓ 12/24 07:32 | ✓ 台美分開 ✓ | ✓ 漏報、假警報都有記 | ？ 沒有空間自己的排程，只有 goal 排程 | 無 |
| 中繼 CTA | ✓ 12/24 08:41 | ✗ | ？ 沒有 claims 表 | ？ 各只 1 筆紀錄 | 回測基準「翻多 n=25」是**加權 2005–2026**，但 options-bias 的 CTA 卡用台指期日 K 算；兩邊口徑要寫明（本站 ⑦ 同樣問題，已列上一輪報告） |
| 脆弱反彈 | ✓ 12/24 06:38 | ✓ | ✓ 前向從 12/24 起算、0 樣本有寫 | ？ 15:40 每日檢查、週五回顧今天新建、還沒到時間 | 今天 15:40 後確認第一次有跑 |
| 市場溫度計 | ✓ 12/23 15:36（今天 15:35 更新） | ✓ 跟 options-bias 已分開 ✓ | — 沒有主張表 | ✓ | 無（徐國華空間的溫度計讀數只有 12/17 種子 1 筆，跟這個獨立空間的 12/23 讀數 4.02 不同步，徐國華空間第一屏若顯示 5.11 會誤導） |
| 癡心三角函數 | ✓ 12/24 06:33 | ✓ | ✓ hit 7 miss 9 有誠實記 | ✗ | **chi-xin-taiwan-auto-settle（平日 15:10）從沒執行過**（runs 空），結算實際由誰在跑要寫明；非台股 15 個市場訊號沒有結算 |
| 選擇權買賣量教學 | ✓ 12/24 09:28（30 分一次） | ✓ 盤中不同時點分開記 ✓ | ？ 2/2 樣本太少、沒有逐筆結算欄 | ✓ | 加 outcome 欄位，否則 2/2 只能從排程摘要看 |
| Threads @howjc.young.5 | ✓ 12/24 09:09 | ✓ | — | ✓ 30 分一次 | 09:05「38,248 附近壓好即可」只通知、沒進 End Young 空間的待結算 |

### 其他 5

| 空間 | 資料 | 問題 |
|---|---|---|
| 台股監控網站 | ✓ 捷徑連到正式站各分頁 | 頁面沒有「最後更新」欄位（靜態捷徑頁，可接受）；②K 線溫度計卡已移除，捷徑說明若有提到要拿掉 |
| moomoo 指標腳本工坊 | ✓ 12/24 06:33 | ZZDD 訊號打在 **VVIX、VXN** 這類波動率指數上，不能直接買，應排除指數類；代號「US..VVIX」多一個點；報價快照停在 12/23 12:12 |
| AI Atelier | ✓ Muse 12/24 09:22 | Claude 用量停在 12/21（登入失效）有誠實標，OK |
| Muse 額度追蹤 | ✓ 15 分一次 | 無 |
| Muse 雲端硬碟 | ✓ 12/24 07:09 | 無 |

### 跟 options-bias 卡的一致性

- **作者最新主張卡（authors-daily.js）**：之前停在 12/23 08:27，空間都比它新、而且結算比較對（Logan 38,400 已觸發、陳飛鳥 38,000 事後展示不計、End Young 38,000 已打穿）。**本 PR 已照空間更新** sweet、徐國華、陳飛鳥、End Young、Logan、加密胡適六列，標明加權／台指期；V杯杯、南哥、聾五、海伊四列空間沒匯出，只補 12/23 收盤的機械結算（聾五 38,400 失效判準已收破、V杯杯 37,696 找多區已到），並標「12/23 08:27 後未重查」。
- 其餘卡與空間一致（二哥、haruto、618、YUNO 代理卡口徑同空間）。

### 這一輪結論

- 空間整體：每日排程大多有跑、事後主張多數有分開、讀不到有標未確認。
- 最該先修的 3 件：① 實驗室結算完全沒在跑（182 筆 0 結算）、08:35 回測排程連三天失敗；② Abby X「回溯中」其實 0 篇；③ 加密胡適「事前命中率 0%」分母為 0。
- 第一屏畫面、手機版面、按鈕：匯出工具看不到，仍待確認，需要有人實際打開空間截圖。

## 共通問題（交 Muse，沒有在這個 PR 改）

1. **作者最新主張卡過期**：`authors-daily.js` 最後檢查 12/23 08:27；12/23 加權收 37,271（低 37,263）、台指期收 37,391（低 37,305），以下已觸發但卡上寫未到：陳飛鳥 38,000/38,150、End Young 38,200、Logan 38,400、聾五 38,400、徐國華支撐二 38,000、sweet 38,353 未站回。每個價位也要標「加權」或「台指期」。Claude 沒改，因為作者 12/23 之後有沒有新主張要看空間或原文。
2. **「08:35 結算」寫了但做不到**：618（t618log）、摩台轉倉、Abby、二哥、haruto、End Young、YUNO（yunolog）、溫度計（shulog）、VIX 背離（vixdivlog）、訓練場（madisplog/snrlog）的紀錄只存瀏覽器，`daily_settle.py` 只結算 sweet/fib/buare/cta_upcont。若 Muse 在 repo 外另有排程結算，請寫明排程名稱；否則要嘛搬進 daily_settle，要嘛改文案。（這次只修了⑦裡明寫「寫入 verify_log.json」的兩處。）
3. **組合測試（規則 8）沒涵蓋作者代理**：14 位作者的代理指標、CTA、脆弱反彈、溫度計、CB 預警都不在 `combo_chip.py` all_states，也沒寫不測的原因。建議下一輪把 hushi_fib、sweet、YUNO 失守/確認、CTA、脆弱反彈、溫度計冷極端、CB 預警、二哥賣方壓、haruto A 加進 all_states 重跑。
4. **在瀏覽器裡才算的回測沒有腳本**：陳飛鳥、End Young、YUNO、溫度計、618、掃盤/Tempo、Frank Yu 型態。依 HANDOFF:194「回測腳本一律進 repo 才算數」，要搬進 `backtests/`。
5. **STRATEGIES.md 缺條目**：sweet、CTA（上漲／下跌）、脆弱反彈、差距翻轉、中繼（trend_cont/combo_chip）；不複製原因缺：keenspie、Logan、單邊行情、癡心三角函數、Frank Yu 12/23 新文。
6. **update.yml push paths** 漏 trend_cont、oi_wall、bchip、combo_search、fragile_rebound、haojiao_divergence（改了腳本不會自動觸發）。workflow 檔需 workflows 權限，Claude 沒動。
7. **cta_proxy.py** 包成 main()＋selftest、結束日改今天、美股對照移出。

## 使用者決定（2026-12-24 已處理，同一 PR）

- 徐國華溫度計：使用者「溫度計卡不用留在網頁」→ 已移除②K線卡、多週期詳情「市場溫度計(代理)」開關與說明、⑦兩條分級、改色面板兩項；STRATEGIES 該節標「已從網站移除」，研究紀錄保留。只在獨立空間「市場溫度計」追蹤。
- 差距翻轉：使用者交給 Claude 決定 → 翻邊不再跳頁內提醒（還沒驗證），翻邊照常寫 gapLog 前向紀錄，卡片標「翻邊不跳提醒（只記錄）」；前向驗證有效再開。後端與 TG 本來就沒推這個訊號。
- 回歸測試 bugcheck_20261223.test.js：改前改後都是 36 過 10 不過，失敗項與本 PR 無關。

## 實跑紀錄

離線跑過且結果與 HANDOFF 一致：`hushi_fib.py selftest`、`cb_warning.py selftest`、`fragile_rebound`、`haojiao_divergence`、`combo_chip`、`trend_cont`、`opflow_cross` 的 selftest、`daily_walkforward.py`、`erge_noknife.py`、`haruto11d.py`。
