# AI 交接協議（Muse ↔ Claude）

使用者洪洪千庭的兩個 AI 助理（Muse 與 Claude）透過本檔案互相接手工作。
誰開始工作前先讀本檔；誰結束或中斷工作時更新本檔並 commit。

## 規則
1. 開工先 `git pull`，讀本檔「目前狀態」與「待接手事項」。
2. 改動走 branch + PR，合併後更新本檔狀態（做了什麼、PR 編號、是否已確認正式網站上線）。
3. 中斷時寫明：做到哪一步、哪些檔案改了一半、還沒驗證什麼、下一步是什麼。不要只寫「未完成」。
4. 燈號判斷邏輯若更動，必須在本檔與回報中明說改了什麼、判斷如何不同。
5. 只加台股內容；美股/全球指標僅限使用者明確要求已加入的（VIX、費半、指數期貨等），不要自行擴充。
6. 不要把帳密、API key 寫進 repo 或聊天。群益帳密只放在使用者電腦 backend/config.json。
7. 指標準確度以「⑦ 準確度」頁與每日 08:35 回測為準；不準的指標要寫明為什麼不行。
8. **指標測試一律包含組合測試，不要只做單獨測試**（使用者 2026-12-23 固定規則，Muse 與 Claude 都適用）：新指標或複測時，除了單獨測，還要和價格動能（KD、MACD、RSI、均線）及其他指標做兩兩、三項組合，反轉預警與上漲／下跌中繼兩種用途都測；同樣嚴格標準（同位置對照、≥20 段、≥2 年度一致、多重檢定校正），用前段建模、後段驗證防過度擬合；有效才推播，其餘網站標觀察中。可直接把新指標加進 backtests/combo_chip.py 的 all_states 重跑。

## 目前狀態（2026-12-22 更新，Muse）
- 正式站 https://jasonassss.github.io/options-bias/ ，main 最新 PR #185（MIS SSL備援、已同步PC重開）；#184 自選今日收盤、#183 全面修復、#182 盤別切換、#181 日K即時合成。分K即時修復（fix/minute-live-today2，替代與#185衝突的#186）進行中。燈號邏輯未動。Claude 逐頁稽核（待接手 B）進行中，衝突以 main 最新為準。
- 已上線：法人燈號+百分位、每日決策/市場溫度、K線（50/200、雲帶、KD、布林、通道含寬度上限試行、關鍵價位自動判斷、W底、K棒、亞當、艾略特ABC、劇本看板、量價、MACD、多週期、溫度分桶、盤整結構、月線死叉、外資未平倉檢驗）、個股分頁、富台/摩台/費半/VIX/夜盤、OP籌碼流估算、準確度頁。
- 每日 08:35（Asia/Taipei）Muse 排程跑全指標回測+三週期判斷驗證+修正不準項；每週六 08:00 補更新週五夜盤/美股資料。
- 群益 API 已真連上（2026-12-20 18:37 使用者電腦 health 實測）：state=subscribed、已訂閱 123 檔、login_rc=0 SK_SUCCESS、last_quote_at 18:37:23、build=2026-12-20-diag2。後端在使用者電腦 Documents\options-bias\backend\，啟動檔目前叫 run_backend_new.bat（ASCII 版），黑色視窗不要關；重開前先關掉舊後端，避免舊程序佔 8765 port 讓 health 由舊版回答（曾發生）。後端未開時網站退回盤後資料並誠實標示。盤中即時判斷（OP籌碼流、尾盤訊號）準度追蹤已開始，標 API即時，與盤後訊號分開驗證。
- 2026-12-18 基準：日盤收 38,757，夜盤收 39,571（+814），燈號強烈偏多，溫度 56.3 中性。

## 待接手事項
- [x] **【Claude 立即】停掉 Claude 三個雲端推播排程（使用者 2026-12-25 06:42 明說「直接停claude」，不等下個交易日確認）**：盤中每小時、開盤前 08:36、盤後 20:43 三個 Claude 雲端排程立即停用。電腦 bot 已於 2026-12-25 03:31 真實送出每小時盤中推播（relay_sync.log「定時推播已送 2026-12-25 03 intra」），推播改由電腦 bot 送，不要停電腦 bot。Muse 無法操作 Claude 雲端排程、無法直接按停，**已結案（2026-12-25 使用者截圖確認）**：Claude 回覆三個排程（每小時、開盤前、盤後總整理）都已停，就是使用者回「停用」時停的；電腦 TG bot 沒動照常推，03:31 那則已收到。電腦 bot 為唯一推播來源，不再重複推播。
- [x] **【Muse 優先】部署「每小時／開盤前／盤後推播改送 TG」到使用者電腦**（使用者 2026-12-25 同意；Claude 雲端碰不到電腦）
  1. 備份後從 main 同步三檔：`backend/sched_push.py`（新）、`backend/relay_sync.py`、`push/push.py`。**不要動 config.json**，後端不用重開（工作排程器每 10 分鐘跑的 relay_sync.py 下一輪就用新版）。
  2. 在 backend 資料夾跑 `python sched_push.py --test`（TG 要收到測試訊息）和 `python sched_push.py --dry intra`（盤中要印出內容；印 NO_PUSH 沒有報價＝期交所連不上，要查）。
  3. 確認 relay_sync 的工作排程是全天每 10 分鐘跑（08:30–08:59、20:40 後、週六 00–04 點都要有）。
  4. 下一個交易時段的整點後 5～15 分，`backend/data/relay_sync.log` 要有「定時推播已送」。
  5. ~~使用者確認 TG 收到後，才停掉 Claude 的三個雲端排程~~（使用者 2026-12-25 06:42 改為立即停，見待接手第一條；電腦 bot 03:31 已真實送出）。
  - **2026-12-25 03:25 Muse 已部署**：電腦上線，備份 relay_sync.py／push.py 為 *.bak-20261225-schedpush，三檔從 main 同步、回讀 sha256 與 main 一致，config 未動、後端未重開。relay_sync.log 證明工作排程每 10 分鐘全天跑（00:01–03:21 每輪都有）；03:31 下一輪 log 出現「定時推播已送 2026-12-25 03 intra」、sched_push_state.json done 已記，TG 真實發送成功。**未做**：Muse 無法在電腦直接跑 python，`--test` 的 ✅ 測試訊息沒有另外送（03:31 送的是真的每小時盤中推播）、`--dry intra` 未跑（但 intra 產生成功、非 NO_PUSH）。使用者 2026-12-25 06:42 明說直接停 Claude 三排程；同日使用者截圖確認 Claude 三排程（每小時／開盤前／盤後總整理）已停、電腦 bot 照常推且 03:31 已收到，本項打勾結案，電腦 bot 為唯一推播來源。燈號判讀未動。
- [x] **【Muse 優先】部署 TG 即時推播新版到使用者電腦**（使用者 2026-12-23 04:22 指示由 Muse 部署；PR #202 已合併）——2026-12-23 04:32 Claude 在使用者電腦完成：三檔從 main 同步、舊檔備份 *.bak-20261223-pre-tg2，config.json 未動；舊後端已停，8765 只剩新後端；health build＝2026-12-23-wall-push-tg2、群益 subscribed 130 檔、wall_push 運作中。之後同晚再部署 PR #204（見交接紀錄），build 字串未變。
  1. 先備份 `Documents\options-bias\backend\server.py`、`wall_push.py`。
  2. 從 main 同步三檔：`backend/server.py`（sha256 開頭 39348e0bb9eb）、`backend/wall_push.py`（098c4795a995）、`push/push.py`（b1861e82762d，放專案根目錄的 push 資料夾，沒有就新建）。**不要動 config.json**。
  3. 重開後端。時間選 05:00 夜盤收盤後、08:40 日盤前，避免盤中斷線；確認沒有舊後端佔住 8765。
  4. 驗收：`/api/health` 的 build＝`2026-12-23-wall-push-tg2`；開盤後 `wall_push`＝「運作中」；TG 的 📍 即時看板有「方向：」那行。
  5. 失敗就還原備份再重開（舊版照常會推），把錯誤寫回本檔。完成後打勾，並在 TG 或聊天告訴使用者。
- [x] 群益 API 已接通（2026-12-20 18:37 health subscribed 123 檔）；盤中判斷準度追蹤已開始（API即時標記、與盤後分開驗證），每日 08:35 回測排程納入即時判斷紀錄。盤中首次即時價與網站徽章待下個交易日盤中再確認一次。
- [ ] 通道寬度上限（現價12%）試行中，每日回測追蹤，沒改善就移除。
- [x] T字報價程式兩功能（大小微台價差警示、跌停價以下 Put 檢查）已直接做進 options-bias（2026-12-20），不再等 Claude 檔案；Claude 獨立程式若之後上傳再評估合併。

## Claude 待接手清單（2026-12-22 13:05 Muse 寫入，待 Claude 接手）
背景：使用者授權 Muse 看情況分工作給 Claude、兩人可討論，Claude 開分支/PR、不直接合併，做完由 Muse 檢查優化後整合。2026-12-22 13:10 Muse 實測 claude.ai 登入失效（停在 /login），任務訊息尚未送出，待使用者重新登入後 Muse 立即送出討論。額度重置時間 12/22 13:00 已到，但 AI Atelier 為 12/21 舊資料（登入失效），實際額度以 Claude 能正常回覆為準。
- [x] A. 獨立 code review + 回測複核 PR#177（sweet 區間撐壓互換）與 PR#178（斐波週期動態錨點）：用不同方法重算關鍵數字（sweet 回測守住/突破追價/收破做空、斐波確認組 vs 未確認組），找 look-ahead bias、小樣本、成本假設、錨點切換邊界問題；數字對不上明說差多少。產出 review 報告或 PR 留言。（2026-12-22 Claude：第一階段報告已出，見 reviews/PR177-178.md，待 Muse 檢查與對帳，尚未結案）
- [x] B. options-bias 全站 bug 稽核：逐頁（手機觸控+電腦滑鼠情境）查資料新鮮度標示、控制項看不見/藏太深、狀態標籤與實際不一致、重新整理跳回；只列可重現問題（頁面、步驟、預期 vs 實際），修復開 PR。（2026-12-22 Claude：已稽核並修 7 項，分支 claude/site-audit-1222，Muse 已檢查整合合併 PR #188（merge 153d30e），報告 reviews/SITE-AUDIT-2026-12-22.md）
- [x] C. 指標組合優化提案：組合搜尋空間、評分方式、去重原則（避免高度相關指標重複計票），給可直接跑的版本，不只給概念。（2026-12-22 Claude：可跑版已完成，結論無組合可採用；分支 claude/combo-search，Muse 已檢查整合合併 PR #189，報告 reviews/COMBO-SEARCH-2026-12-22.md）
- [x] D.（2026-12-25 Muse 對帳定稿：嚴格門檻採用為進燈號必要資格、寬鬆只進觀察；過嚴格還要凍結後新樣本滿20段且命中高於對照才提案進燈號，目前無組合進燈號、燈號未動。K<D 單項降純觀察。見交接紀錄 12/25）持續優化方案定稿待辦：雙門檻測試組並行（寬鬆=進觀察、嚴格+凍結後新資料過關=才進燈號）。**負責人（2026-12-23 Muse 補明）**：Claude 做每週六自動比較寬鬆/嚴格兩套門檻的報表（誤殺/誤放差異，腳本放 backtests/、開分支/PR），Muse 對帳重跑後定稿採用與否；定稿前兩套都只當測試組、不進燈號。頻率/門檻/驗收依下方方案段。

## 持續優化方案（2026-12-22 Claude 已逐條討論、使用者決定：都納入測試，持續驗證持續優化）
使用者決定（2026-12-22 13:58）：不先選邊——斐波上漲/下跌兩方向都做、各自回測結算；嚴格與寬鬆門檻都當測試組跑、比較誤殺誤放再定稿；複核中項目繼續每日結算累積新樣本。以下草案與 Claude 定稿版（n>=30、超額信賴下界>0、多重比較校正、2026-12-22起新資料為真正驗證段、回滾改黃燈複查/降觀察/立即停用三級）並行測試，每週六彙總兩組差異再定稿。
1. 每日 08:35 全量 walk-forward：樣本外採用門檻建議 n>=30、扣成本後勝率與均報酬同時贏基準、連續 3 個交易日通過才採用；未達只觀察不進燈號。
2. 退化回滾：上線後滾動 20 個訊號勝率跌破採用時下限 10 個百分點以上、或連續 5 個訊號全錯，先降為觀察級並回滾參數，Muse 執行、Claude 複核原因。
3. 盤中/盤後分開統計：盤中只計群益 API 即時標記者，盤後另計；各別 n<20 只標待驗證、不下結論。
4. 指標組合搜尋與去重：每週全量搜尋一次、每日只驗證現行組合；訊號相關係數 >0.7 視為同票只留一支；組合上限先試 3-5 支。
5. 作者代理版校準：每位作者獨立驗證，新主張當日登記、每週結算一次；代理版連續 4 週不贏基準就降級標黑箱/不可複製，不硬湊。
6. 每日 07:47 bug 檢測：逐頁模擬手機觸控+電腦滑鼠，有 bug 當日修復合併並回報新連結，沒 bug 一句告知。
7. 分工與複核：Claude 做的由 Claude 自己合併，Muse 合併後再檢查（使用者 2026-12-23 01:21 指示，取代原「寫 code 者不自己合併」）；檢查時看 diff、回測數字、燈號是否被動到；合併前檢查清單=回測數字可重現、⑦準確度已更新、白話說明已附、正式站已驗證看得到。
8. 額度節省：日常排程與即時檢查 Muse 做；獨立複核、全站稽核、組合提案等可平行且需第二意見的工作才找 Claude；同一件事不兩邊重做，交接一律寫本檔。
9. 落地步驟：先定稿本方案寫入本檔→排程逐項對齊（08:35/07:47 已有）→Claude 接 A/B/C 開 PR→Muse review 整合→每週六彙總準度與回滾紀錄。

## 交接紀錄
- 2026-12-25 Muse 月線量價背離中空（探吃人的簡單股市 12/25 主張中空看32k，觀察層、不進燈號）：backtests/monthly_vol_divergence.py（backtest/live/selftest）——加權月線Yahoo OHLC+證交所FMTQIK官方成交金額日均口徑；A背離=月高創12月新高+日均額<=此前6月天量月70%，B確認=A後3月內量增價跌+月收破季線(60日均)，結算後3/6/12月+32k觸及，daily_settle每日呼叫live()寫docs/data/monthly_vol.json（抓取失敗保留舊檔）；②K線週線收斂卡下方monthly-vol.js v1卡；⑦待驗證條。回測1997-2026：A共4次含本次2026-09，歷史3次後12月均-2.8%、觸-36% 0次（基準後12月均+9.6%）；B歷史2次後12月均+3.8%不贏無A對照（18次+7.6%）；80%門檻9次後12月均+2.7%。目前A 2026-09、B 2026-10皆成立，12月收38,040、季線42,645、距32,000 -15.9%、本波低34,848未觸；失效本站自定（月收站回季線+日均額回升創6月新高，作者未給）。誠實結論背離弱警戒非中空保證、32k歷史同型從未達成、不可單靠做空。**燈號未動**、backend不用重開。待使用者真機確認②月線量價背離卡顯示；Claude待複核：重跑backtest對帳（需抓證交所353個月FMTQIK）、門檻/去重敏感度。
- 2026-12-25 Muse B1 拉條崩圖**四次修復（防禦性自我修復，明說非根因確認）**（PR #283/multik46 部署後正式站 15:40 實測仍崩：②台指期詳情日K全盤、全指標開，初始 240 根正常，拉條 240→239 K 棒擠左上右下空白、軸 51,050/27,926 正確，239→240 不還原，切 60 正常、切回 240 仍崩，總根數 1939；**燈號未動**、backend 不用重開）：精讀 slider handler→chart() 全路徑（slider 只寫 mkDragging/c.n/c.off/localStorage/zoomQueued，經 setDetailChart 只換 .multik-chart innerHTML，初始渲染走 detailHtml 整卡）；headless Chromium 帶持久化 cfg 五情境（乾淨全指標、off=1500、斐波手動覆寫、n=0 全部、組合測試開啟中）＋390px 手機寬＋鍵盤方向鍵＋合成 input，240→239→240→60→240 全部正常（svg 1186×494/344×143、K 棒 xMax 631.8/634、根數與日期正確），**仍無法重現、根因未確認**。改防禦性自我修復：(1) cfg() 型別消毒（持久化字串 n/off、非陣列 ma、非物件 on 夾回合法值）；(2) 主圖/量/副圖 svg 加固有 width/height＋max-width:100%；(3) 每次重繪/openDetail/resize 後及每 3 秒巡檢量測實際版面（svg 寬≥容器 90%、K 棒 x 填滿繪圖寬 70%、實際根數=showN），不合格先 inline !important 強制尺寸、仍不合格走初始渲染路徑整卡重建（保留捲動、最多兩輪），容器寬≤50（隱藏/摺疊）不誤判等展開再驗；(4) slider 值夾回 [20,total]、off 夾回 [0,max]。版本號 multik 46→47。證據：node --check 過；b1_slider_layout/b1_axis_zoom 回歸實跑過；headless 注入敵意 CSS 把 svg 壓成 300×150（重現擠左上症狀）後拉條 239/240 皆自動修回 1186×494，髒 cfg（n/off 字串）初始渲染正常。待真機確認：正式站 multik47 拉條 240→239→240 不再擠左上（若仍崩，巡檢應在 3 秒內自動修回，請回報是否自動還原）。
- 2026-12-25 Muse B1 拉條崩圖**三次修復**（PR #282 部署後正式站 15:08 實測：Y 軸已正確 51,050/27,926→拉回 27,845，但 K 棒仍擠左上、右下空白、拉回 240 不還原、日期標籤「25-12-30～26-12-25」；**燈號未動**、backend 不用重開）：先以 headless Chromium 全站實測（390px/1280px、全指標開、真實滑鼠拖曳）240→239→240，產出 SVG 座標與版面皆正確、無法在 Chromium 重現擠壓，判定屬重繪路徑脆弱點而非軸/座標公式錯誤。修法四項：(1) 可視窗＋x 座標抽純函式 `chartLayout(total,wantN,wantOff,fut)` 統一計算（初始與拉條重繪同路），showN/off 夾限、未來投影 fut 最多佔可視根數 1/5（≤40，往前看不留投影），K 棒至少填滿繪圖寬 83%，不可被投影區擠左邊（60 根舊版只填 70%）；(2) 主圖/成交量/副圖 svg 尺寸改 inline `width:100%;height:auto`，不只靠注入 stylesheet——CSS 被洗掉時無尺寸 svg 會縮成預設 300x150 貼左上角；(3) 拉條重繪 rAF 加 setTimeout 80ms 備援，rAF 被節流丟棄時 zoomQueued 不再卡死導致拉回不還原；(4) 日期標籤改完整 YYYY-MM-DD、右標籤錨繪圖區右緣。版本號 multik 45→46。證據：`node --check` 過；新增 `backtests/b1_slider_layout.test.js` 實跑過（1939 根 240→239→240 窗/軸 27,845/27,926 正確還原、bar x 填滿≥80%、60 根/off/全部/異常輸入無 NaN），既有 b1_axis_zoom 測試續過；headless Chromium 全站複測 240→239→240→60→240 座標/日期正確。待真機確認：正式站新版拉條 240→239→240 主圖不再擠左上。
- 2026-12-25 Muse B1 拉條縮放崩圖**二次修復**（PR #281 合併後正式站 14:31 實測仍崩：②台指期詳情拉條 240→239 根主圖 K 棒擠左上、右下僅「26,150」大片空白，拉回 240 不還原；**燈號未動**、backend 不用重開）：根因是上一版「指標最多撐軸 12%」在 240 根可視 span 很大（台指期 28,705–50,194、span 21,489）時 12%＝2,579 點，capLo＝26,126，斐波 1.618 遠目標 26,150 剛好落在 cap 內被納入軸、色帶部分重疊也推到 cap，軸底被拉到 26,150。修法：詳情主圖實際繪圖函式 multik.js `chart()` 軸改抽 `axisRange(k)`——只由可視 K 棒高低＋4% 邊距決定，指標線/水平線/斐波延伸目標/色帶一律不撐軸（圖外水平線軸邊箭頭標「圖外」、圖外色帶裁到軸邊、圖外指標線段斷開不夾軸邊畫假水平線）；kchart.js `draw()` 同口徑（移除 40% 指標撐軸與頸線/頭部無上限撐軸，型態線圖外改軸邊箭頭）。版本號 multik 44→45、kchart 51→52。證據：`node --check` 兩支 JS 過；新增 `backtests/b1_axis_zoom.test.js` 實跑過（240 根軸 27,845–51,054、遠目標 26,150 在軸外、239 根重算、拉回 240 還原、20 根軸底貼近可視低點）。待真機確認：正式站新版拉條 240→239→240 主圖不再崩。
- 2026-12-25 Muse 盤前全面檢測修復包（main 4cb2038，B1–B13，只改 docs/ 前端＋本檔，**燈號未動**、資料檔未改、backend不用重開）：B1 multik 主圖價格軸以可視K棒為準、指標最多撐開12%，斐波1.618遠目標改軸邊箭頭標「圖外」、縮放永遠夾 off 拉回還原；B2 無量資料寫「—/無資料」不寫0/undefined（multik量價/VRVP、kchart量占比、decision自營商百分位）；B3 core 新增共用假日表 TW_HOLIDAYS＋twClosedNote/txSession 休市判斷，multik/vol/cb 休市標「休市・下一交易日12/28」類文案；B4 台VIX百分位含今日同值計入與①統一（37.88/78天=62.8→63）、global VIX卡改動態目前判讀＋一般說明分開、費半只寫單日漲跌不寫連跌、guide 不再稱近一年；B5 guide 配對：巢狀子卡文字不算父卡、hero頁首不配導引、別指標句/靜態條件句不用、門檻提高寧可不顯示；B6 組合測試1原地生效（combo 通知 multik/kchart 重讀設定＋保存捲動，不再 reload 跳頂）；B7 結算日假日順延（12/25→12/28、1/1→1/4）並列目前合約；B8 轉折警示不重複標題、C/P價格（權利金）/成交量（口數）區分、最大痛點詳細只放③、②雙面板標作用範圍；B9 熱力圖 clamp+box-sizing、右軸標籤縮字/標記夾限、標題換行不被隱藏鈕壓、裝飾emoji換●/■/✓/✗等常見符號（作者名高🎡保留）；B10 示範帳戶已到期合約（TXO 12/23、台指期12月）不列未平倉並註明；B11 OHLC收盤暫代（closeOnly/全等）停判K棒型態並明標（multik+kchart）；B12 CB距87MA兩口徑標註（-13.3%加權日K vs -13.1%預警20年序列，口徑差）、跌幅前段註明當日下跌族群數、時間對稱負值改「已過期N根」；B13 富台/摩台/費半海外休市（12/25、1/1）快照標「休市前最後報價（非今日盤中）」，資料檔時間戳疑抓取日標記、產生器未改（超出本次範圍，待管線修）。版本號：core58/vol10/guide12/global9/multik44/kchart51/combo3/cb9/cbwarn2/pages23/stocks13/turn4/collapse5/decision19/accuracy73/bchip2/divergence6/erge3/fragile2/oiwall5/tquote16。證據：改過21支JS全 node --check 過；回歸測試45項全過（假日/結算順延/百分位/guide配對/示範到期抽原始碼實跑）。待真機確認：B1縮放、B6捲動、B9 390px裁切。
- 2026-12-24 Muse 量價累計成本區POC（Rex鴻勁案例，使用者同意，觀察層、不進燈號）：backtests/poc_cost.py（backtest/live/selftest）——近120日日K、0.5%價格箱、量按高低區間分配，POC=最大堆積、上下成本區=最近量峰；標的台指期+2330/2412；事件距<=2%+觸及+量比>=1.5分跌近下方/上方被擋/上方突破結算後5/20日，daily_settle結尾呼叫live()寫docs/data/poc.json；②K線poc.js v1卡（林浩文卡後）；⑦待驗證條（accuracy v69）。回測選定參數：台指期跌近下方7次後5日勝86%均+2.29%（基準59%/+0.42%）、上方被擋10次均+2.00%偏漲；台積電7次均+1.10%、中華電30次均-0.03%，樣本小結論不一致、成本區非保證支撐明標。目前讀數台指期POC 45,967/上方39,382/下方36,726，台積電POC 2,388/上方2,150/下方2,015，中華電POC 136.4/下方165.6/上方無量峰。**燈號未動**、backend不用重開。待使用者真機確認②POC卡顯示。
- 2026-12-25 Muse 週線收斂突破（吳志成@acer.wu三角收斂主張，使用者丟連結，觀察層、不進燈號）：既有CTA/背離承接/單邊預警/日線帶寬擠壓/均線離散度皆未涵蓋週線收斂突破事件結算，故新建。backtests/weekly_squeeze.py（backtest/live/selftest）——加權週線BBW20分位<=20（此前156週）=收斂、週收盤突破前10週高/低=事件、結算後4/8/13週，daily_settle結尾呼叫live()寫docs/data/weekly_squeeze.json；②K線weekly-squeeze.js v1卡（POC卡後）；⑦待驗證條。回測加權週線2007-2026：收斂後向上17次延續71%/65%/65%均向+0.70%/+1.03%/+1.61%不贏非收斂基準、向下9次延續44%/56%/44%均向+0.68%/+1.87%/+3.02%樣本小不可單靠做空。目前讀數2026-12-24加權38,040帶寬分位90/ATR分位100/區間分位95＝波動擴張非收斂（與作者手繪結論不同），上突破49,413下突破34,848。**燈號未動**、backend不用重開。待使用者真機確認②週線收斂卡顯示。
- 2026-12-24 Muse OI增倉簇＋左頸線回測拒絕（使用者同意，觀察層、不進燈號）：
  - OI增倉簇（cocola945945 12/23案例）：backtests/oi_cluster.py（fetch/backtest/live/selftest）——最近到期合約、昨收上/下方0.8%寬區間Call/Put單日增倉總和最大者、增倉比>=10%登錄、3日去重；daily_settle結尾呼叫live()每日偵測結算後1/3/5日突破寫docs/data/oicluster.json；③未平倉牆卡v4加觀察區塊；⑦待驗證條（accuracy v68）。回測2023-2026期交所逐履約價OI 958日：上方Call簇77次後5日突破37%（對照35%）均+1.24%、下方Put簇40次跌破18%（對照23%）均+1.22%，增倉簇後偏漲、非可靠壓力/防守；增倉身分看不到明標。首筆12/23上下簇結算中（上方隔日突破、下方守住）；目前簇未達門檻。
  - 左頸線（波波流12/24 11:48頸線38,480）：defense_reject.py加第二來源，自動代理=前25~5日高（主觀畫線限制明標，目前無自動頸線）；事件分OI牆/頸線/雙來源共振（同日相距0.5%內）分桶結算不混算；首筆12/24頸線38,480與38,310共振待收盤；林浩文卡v3顯示頸線/共振/分桶。頸線日線回測選定參數僅3次後5日均+2.78%、放寬15次均+0.70%，偏空不被支持。
  - **燈號未動**、backend不用重開、config/帳密未動。待使用者真機確認③牆卡增倉簇區塊與②林浩文卡頸線區塊顯示。
- 2026-12-24 Muse 防守位爆量拒絕觀察事件（林浩文38,310案例，使用者同意加入；觀察層、不進燈號）：
  - 來源：林浩文12/24上午主張12/17外資選擇權38,310防守、當日爆量為預掛空單；圖面衝高38,471量比約2.0倍拉回38,248。身分推論盤中無法驗證，只登錄型態。
  - 做了什麼：backtests/defense_reject.py（backtest/live/selftest）——自動防守位=昨收上方Call未平倉牆（chain盤後），觸發=15分高進防守-0.4%~+0.8%＋量>=1.8倍前5根量均＋收回防守下方＋上影>=30%；作者錨點首筆事件2026-12-24登錄；daily_settle.py結尾呼叫live()每日08:35偵測結算後1/3/5日寫docs/data/defense.json；②K線林浩文卡v2加觀察區塊（防守位/今日狀態/前向結算/回測白話）；⑦待驗證條（accuracy v67）；STRATEGIES新節。
  - 回測（日線代理防守=前20日高，2019-2026）：事件13次後5日跌23%均+1.68%，基準跌41%均+0.39%，**偏空解讀不被支持**，樣本小前向累積滿20次再評。證據：selftest過、live實跑產出defense.json（防守牆37,700、事件1筆待收盤）、JS語法檢查過。
  - **燈號未動**、backend不用重開、config/帳密未動。待使用者真機確認林浩文卡新區塊顯示。
- 2026-12-24 Muse 每日盤前全面檢測（07:48–07:59 瀏覽器逐頁實測，main 7e6770d、無進行中PR）修復包（分支 muse/bugcheck-20261224）：
  - 昨日9項複查：加權清單過期、融資/八大不一致、熱力圖日期、台指期漲跌口徑、Gamma白話已修；結算倒數變形（12/25行憲紀念日休市未列假日、結算清單誤列12/25，實際週五週選順延12/28）、白話張冠李戴、富台文案矛盾、版面小問題仍在。
  - 本次修：vol.js假日表加2026-12-25＋VIX單日跳>1點不再寫持平；guide.js白話配對改標題最前面命中優先（鄭詩翰/艾略特/量價/型態/通道不再配錯文）＋方向句門檻2→5減少大跌日滿卡「偏多證據較多」；core.js中繼同步已停用不再跳管線失敗警告（loop重試兩處漏改，PR#254上線驗證發現，core52補修）；cb.js同日同檔賣回＋到期合併一列、剩天以今天重算；stocks.js強勢/跌停標明下列前N家；endyoung.js主張對照改最新收盤日與39,300動態判讀（原寫12/21收且方向已反）；multik.js海外無即時價時不再寫即時跳動中。版本號 core51/vol9/guide10/cb8/stocks12/endyoung7/multik41。
  - 未修/待確認：台指期夜盤K後端未連時0根（已有誠實標示，需後端分K）、富台清單與富台頁數字不同源（3,208 vs 3,244）、Abby過期文案、第一支撐定義、Gamma IV斷層、版面重疊、組合測試1未點、390px/console/即時跳價/聲音/下載未驗。**燈號未動**、backend不用重開。
- 2026-12-24 Muse 脆弱反彈觀察卡（12/21 量縮大漲後連跌兩天、事前只有黃燈警戒，使用者問如何優化後加入；觀察層、不進燈號）：
  - 回測（backtests/fragile_backtest_20261224.py，2019–2026/11，2026-12 不進選參）：**沒有任何一組通過樣本外驗證到可進燈號**；≥4 分歷史幾乎未出現（同日 ≥4 訓練段 0 次），12/21 滿分 5/5 只是案例；≥3 分 5 日窗樣本外抓到 22–41%、假警報約 67%，沒贏現有 H1 狀態或 R2（抓 57%、假警報 65%）。量縮大漲/急漲乖離單獨不行；正價差/外資絕對門檻跨期不行（regime shift），改前 250 日百分位（不含今日）。
  - 做了什麼：①每日決策頁三週期判讀卡下方新增觀察卡（docs/js/fragile.js v1）：分數 0–5（量縮大漲/60MA 下/正價差≥p85/急漲乖離/外資淨空≤p20 各 1 分）、近 5 日窗最高分、各成分白話讀數、缺口成分（櫃買背離/台VIX/八大行庫/融資）只顯示不計分明標累積中、缺值不編造；日線偏多代理（站上 20MA 且 5 日漲>0）且 ≥3 分時文案明寫「偏多但脆弱」、信心上限中低、失效價收緊到前日低/20MA 較高者，≥4 分加不追高/反彈減碼（只改文案呈現，不改燈號計算）。②backtests/fragile_rebound.py（標準庫，live/selftest）：每日重算分數/成分、後 1/3/5 日大跌事件（單日≤-2% 或 3 日≤-4%）、前向累積（自 2026-12-24）抓到/漏報/假警報，寫 docs/data/fragile.json；daily_settle.py 結尾呼叫（08:35 與 Actions 同跑，失敗不影響 verify_log），成交金額向證交所 FMTQIK 補抓近 16 個月寫 cache/twse_amt_*.json。③⑦準確度新增待驗證條目（accuracy.js v60）。
  - 證據：fragile_rebound selftest 過；以 12/23 資料實算 2/5 分（留意）、近 5 日窗最高 5 分（12/21 滿分、12/22 3 分），成分讀數與盤後報告一致（外資 -98,603、門檻 -87,251；正價差 +120 點/+0.322%、p85 門檻 +0.744%）；組裝後回測腳本重跑數字與報告一致（H1/R2 對照、衝突降級、12/21 5/5）；卡片渲染模擬（一般/衝突降級/缺值三情境）過。
  - 限制：前向樣本自 2026-12-24 起算、目前 0 次，連續 3 個月樣本外優於 H1 狀態或 R2 才提案進燈號（D 項雙門檻）；缺口成分累積滿 250 日再回測是否加分。**燈號未動**、backend 不用重開、config/帳密未動。
- 2026-12-23 Claude 價差單試算（使用者 23:37 同意加入；分支 claude/spread-calc，Claude 自行合併，待 Muse 事後檢查）：
  - 做了什麼：新增 docs/js/spreadcalc.js v1（③T字報價頁，報價表上方）：四種垂直價差選兩個履約價，顯示最多賺賠、損益兩平、至少要的勝率、保證金或權利金；買賣價差太大、賺賠比太差、沒人掛價會警告。賣用買價、買用賣價，只試算不下單。**燈號未動**、backend 不用重開。
  - 證據：backtests/spreadcalc_ui_test.py 用獨立算法驗算 412 組到期損益與兩平點全部一致；390px／1280px 無溢出、無 JS 錯誤。
  - 另記：FB「四個 AI 看台股」評估（backtests/ai_outlook_check.py、STRATEGIES.md 一列），不進警示；底背離結果與既有⑦「底背離✗」一致。
  - 未驗證：真機、群益即時報價下的更新。下一步：Muse 事後檢查。
- 2026-12-23 Claude 主動買賣淨量改用富邦逐筆、擴大涵蓋（使用者：「實測富邦」→「三項都做」；分支 claude/fubon-opflow，Claude 自行合併，待 Muse 事後檢查）：
  - 實測（夜盤，另開連線不影響後端）：富邦每條連線最多 300 個訂閱（同一期 338 檔訂到第 301 個回 Subscription limit exceeded）；每筆成交訊息都附成交當下買賣價（65 秒 291 筆全有），可直接分外盤／內盤。群益：選擇權約 92 檔、逐筆約 4 檔。
  - 使用者 18:43 已把電腦 mode 切成 fubon（富邦只負責選擇權），OP 籌碼流從那時起吃富邦逐筆（store.listener 本來就接主報價）。
  - (1) 擴大涵蓋：fubon_adapter options_only 時用富邦 tickers 補訂同一期 T 字報價以外的履約價（same_expiry_symbols，離價平由近到遠，每天每盤別查一次），on_extra 回呼讓 server 把新代碼加進 opflow.code_map（option_side_strike 解析買賣權與履約價）。真 SDK 實測：290 檔成交＋10 檔五檔、300 個訂閱都拿到伺服器 id、價平移動重排 0 錯誤。T 字報價那幾十檔一定在，MIS 補價範圍不變。
  - (2) 上限：fubon_max_subs 預設 200→300；plan_subscriptions 加 reserve_books（options_only 時預設 fubon_books_reserved=10，檔數超過上限才保留給價平五檔）；狀態字分開寫「T 字報價額度外由期交所補」與「最遠的 N 檔超過 300 上限未訂」。
  - (3) 前測分段：OpFlowTracker 加 sources（set_source 換源才記一筆，存進 opflow.json 與 opflow_days/*.json、snapshot 也帶），server.live_codes 每分鐘依 mode／option_provider 記「群益 API 快照」或「富邦 Neo API 逐筆」（富邦登入中／重連中不記）；backtests/opflow_cross.py 加 KNOWN_SOURCES（2026-12-23 12:14 群益、18:43 富邦）與交叉訊號依資料源分段；accuracy.js 主動買賣淨量卡註明切換（v=57）。
  - 驗證：test_fubon_adapter 27（新增 5）、test_backend 64、test_wall_push 20（1 跳過）、test_telegram_control 26、opflow_cross selftest 全過。
- 2026-12-23 Muse 差距翻轉警戒＋本盤30分鐘斜率觀察卡（學自別人的「選擇權買賣量監控」站，使用者同意加入；分支 muse/gapflip-slope-card，待合併後確認正式站）：
  - 做了什麼：①每日決策 OP 區新增整合觀察卡（decision.js v17，gapCard）：本盤 CALL/PUT 累積淨量口數、差距（CALL−PUT）、金叉/死叉、最近30分鐘迴歸斜率（口/分）、整期累積近似、翻邊提醒＋gaplog 前向驗證紀錄；白話寫明累積看格局、本盤+斜率看當天、PUT淨賣不保證不跌、12/22與12/23實例。②backend/op_flow.py snapshot series 加 cn/pn/cc/pc、prior_cum（存檔舊日合計，近似、換約不切分）；**使用者電腦需同步 op_flow.py 並重開後端，斜率才有資料**（差距用既有 totals 口數、舊後端也能顯示）。③backtests/opflow_cross.py 擴充斜率訊號驗證＋selftest；⑦準確度新增待驗證條目（accuracy.js v56）、guide.js v8 加白話條目。
  - 證據：opflow_cross selftest 過、合成資料斜率訊號可跑；gapCompute 以12/23實例（CALL-12,126 vs PUT-11,088）正確判強空+斜率強空；gapCard 渲染模擬過；backend test_backend/test_wall_push/test_telegram_control 全過（1跳過）。
  - 限制：樣本極少（來源站2/2、12/22混合），滿30次翻邊才評分級；08:35排程讀 gaplog 前向結算。**燈號未動**、config/帳密未動。
- 2026-12-23 Claude 修正富邦分工：**富邦只負責選擇權報價**，其他全部照舊群益（使用者：「那就富邦專門選擇權的部分」，取代下一條 PR #230 的混合模式；分支 claude/fubon-options-only，Claude 自行合併，待 Muse 事後檢查）：
  - 移除 PR #230 的 CapitalExtrasStore／extras_only／promote，capital_adapter.py 回到 PR #229 版本，只多 merge_live_chain 讀 status.option_provider（來源字「群益 API＋富邦 Neo API（選擇權）」）。config 的 capital_extras 拿掉。
  - fubon_adapter.py 新增 FubonOptionsStore（只放行選擇權代碼；set_status 寫 status.fubon_options，訂閱成功才設 option_provider；不寫K線、不吃K線重抓旗標）與 options_only（只連 futopt websocket、只訂選擇權、不抓分K、不查期貨近月）。
  - server._start_fubon：群益用真 store＋代碼清單去掉選擇權（期貨三檔、加權櫃買、2330/2412、VIX 候選，海外／帳戶／歷史K跟 capital 模式一樣）；富邦用外層＋只給選擇權。富邦啟動失敗 fallback 只把旗標切掉，群益 refresh_codes 每分鐘重讀清單就加訂選擇權，不重開。indices() 改回原樣（全部標群益）。
  - 驗證：test_fubon_adapter 22（新增 5：外層過濾／狀態隔離／options_only 訂閱與 merge 來源字／server 分工／富邦失敗群益接回選擇權）、test_backend 63、test_wall_push 20（1 跳過）、test_telegram_control 26 全過。**未驗證**：真富邦 SDK（開通後實測）。
- 2026-12-23（已被上一條取代）Claude 富邦／群益混合模式（使用者直接指示：「富邦模式還是需要摩台、富台、美元指數這些海外報價…台指期、選擇權、指數、個股報價走富邦，群益同時保持連線，只負責富邦沒有的項目…群益斷線時其他功能照常跑」；分支 claude/fubon-hybrid，Claude 自行合併，待 Muse 事後檢查）：
  - capital_adapter.py 新增 CapitalExtrasStore（store 外層）：put 只放行 OS:* 且不算 last_quote_at（不掩蓋富邦停滯）；set_status 改寫進 status.capital_extras（群益斷線／重連／例外不蓋富邦 state/detail/diag）；set_account 照常；set_kline 日K照常、國內分K（tx/taiex/tpex/s2330/s2412）富邦已有就不覆蓋；consume_kline_refresh 用獨立的 extras 旗標（QuoteStore.request_kline_refresh 同時設兩份，富邦與群益各消費一次）。
  - CapitalAdapter：extras_only（看 store 是不是外層）時不訂國內、斷線重連後不重訂國內、不跑 domestic_stale_check／index_stale_poll／option_stale_poll／refresh_codes（否則沒國內事件會一直重連）；海外 SKOSQuoteLib、帳戶只讀查詢、歷史K照舊。promote()：富邦失敗時同一個群益連線就地升級成全功能（主迴圈看到後訂國內＋補抓K），不開第二個 SKCOM；running 旗標在 _run 結束時歸 False，附屬線沒起來才另開全功能群益。mode="capital" 行為不變。
  - server.py：fubon 分支抽成 _start_fubon()，config capital_extras（預設 true）時先起群益附屬線再起富邦；indices() 合併 capital_extras.diag 的海外診斷（1074 同意書等提示照常），來源字國內寫「富邦即時」、海外「群益即時」。config.example.json 加 capital_extras、FUBON.md 改寫限制段。
  - 驗證：test_fubon_adapter 29（新增 12：外層過濾／狀態隔離／K線／refresh 兩份／promote／群益未設定不影響富邦／假 SKCOM 實跑 _run：附屬模式不送 RequestStocks、3002 斷線重連後富邦 detail 不變、promote 後送第 1 頁含 TX00 且主 status 變群益接手／server 接線 4 種／指數來源與海外診斷）、test_backend、test_wall_push、test_telegram_control 全過。**未驗證**：真實富邦 SDK 與真群益附屬模式並行（開通後實測）。
- 2026-12-23 Claude 主要報價改串富邦新一代 API（Fubon Neo SDK），群益保留當備援（使用者直接指示：富邦 e點通線上簽署 API 已完成，簽署後要完成一次 API 連線測試、測試隔天才開通；分支 claude/fubon-neo，Claude 自行合併，待 Muse 事後檢查）：
  - 新增 backend/fubon_adapter.py：mode="fubon" 時登入富邦 → init_realtime → futopt／stock websocket。期貨三檔（TXF/MXF/TMF 近月，REST tickers 判斷、失敗用第三個週三推算）、這一期選擇權（價平優先）、加權 IX0001／櫃買 IX0043、2330／2412，寫進同一個 QuoteStore、沿用群益代碼（TX00/MTX00/TM0000/TSEA/OTCA/期交所選擇權代碼），網站其他部分不用改。訂閱額度 fubon_max_subs（預設 200）先給每檔成交、剩的給前 fubon_books（60）檔五檔，額度外由期交所 MIS 補；夜盤自動 afterHours、日夜切換重連、盤中 120 秒沒行情重連；參考價／高低用 REST quote 慢慢補；分K（tx/taiex/tpex/s2330/s2412）每 10 分鐘 REST 重抓。
  - 備援：富邦沒填帳密／沒裝 SDK／登入失敗（含【無簽署完成API】）時，fubon_fallback="capital"（預設）自動啟動 CapitalAdapter，status.provider 標「群益 API（富邦備援）」，diag.fubon_detail 留富邦原因。mode="capital" 照舊純群益；CapitalAdapter 程式沒改。
  - 帳密：fubon_id／fubon_password／fubon_cert_path／fubon_cert_password 只從本機 config.json（gitignore）或環境變數 FUBON_*；所有狀態、錯誤訊息經 redact() 遮掉這四個值（含憑證檔名），測試驗證 status 裡找不到。
  - 新增 backend/fubon_check.py（連線測試：--login-only 登入一次就是富邦要的「SDK 範例登入」測試；開通後跑完整版看 REST 報價與 websocket 收量）、backend/FUBON.md（安裝、要填的欄位、今天／明天要跑什麼）、backend/test_fubon_adapter.py（假 SDK 17 項）。server.py：LIVE_MODES=("capital","fubon")、start_adapter 加 fubon 分支、籌碼提醒／牆推播／config_problems／--mode 認得 fubon；capital_adapter.merge_live_chain 與 /api/market 來源字串改用 status.provider。config.example.json 加富邦欄位（空白）、mode 預設 fubon。
  - 驗證：test_fubon_adapter 17、test_backend 63、test_wall_push 20（1 跳過）、test_telegram_control 26 全過；server.py --mode fubon 空設定實跑：/api/health mode=fubon、富邦 unconfigured → 自動改群益備援。**未驗證**：真實富邦 SDK（電腦尚未安裝，SDK 的 websocket 訊息欄位依官方／Fugle 格式寫，開通後用 fubon_check.py 確認）。
  - 限制：富邦模式沒有海外報價（富台／摩台／美元）、帳戶查詢、群益歷史日K；之後要的話可讓群益同時只跑這些。
  - 部署：使用者電腦 backend 已放 fubon_adapter.py／fubon_check.py／FUBON.md／test_fubon_adapter.py 與新版 server.py／capital_adapter.py／config.example.json（備份 *.bak-20261223-fubon）；**config.json 沒動、mode 仍是 capital、後端沒重開**（下次重開載入新版，行為同群益）。使用者自己裝 SDK、填欄位、跑 fubon_check.py，開通後自己把 mode 改 fubon。燈號、wall_push、持續追蹤沒動。- 2026-12-23 Claude 中繼訊號預警擴充成「全部現有指標」＋接推播（使用者「把我所有現有指標加入納入計算」；分支 claude/trend-all，Claude 自行合併，待 Muse 事後檢查）：
  - backtests/trend_cont.py 改成 28 個指標（價格 14、選擇權 5、期貨籌碼 4、散戶 2、現貨 1、組合 3）×上漲／下跌兩個方向全部回測、依「效果」（有訊號再創新高低 − 同距離對照，百分點）排名。檢定改成：同距離配對＋整條訊號循環位移（狀態型指標會連續亮很多天，舊的格內打亂會把 p 算太小，舊版「外資多空比偏高→上漲中繼」p=0.013 改正後 0.23，降為 ✗）。分級 good 需同距離 p<0.05、≥20 段、≥2 年一致、且全部 56 項一起 BH 校正（q=0.10）仍通過。
  - **唯一有效：下跌中繼「跌勢中價格動能 4 項同向轉空」**（KD 的 K<D、MACD 柱<0、RSI14<50、5 日線<20 日線，收盤在 20 日線下）：2019–2026 共 293 天／77 段，10 日內再創 20 日新低 70% vs 同距離 46%（p=0.001，BH 通過），再跌≥3% 對照多 22 個百分點、最大回檔多 1.6%，8 個年度都比沒訊號高（2019–23 73%、2024 起 62%）。10 日報酬只比對照少 0.7%＝延續預警，不是做空訊號。漲勢中 4 項轉多無效（83% vs 84%）。
  - 觀察中（只顯示）：MACD 柱<0、KD K<D、5/20 日線（下跌中繼）；外資選擇權偏多、籌碼 ≥4 項同向偏多、RSI>60、60 日線、MACD 線>0（上漲中繼）；P/C 未平倉低（只有 2026 年 14 段）。其餘 ✗（含牆突破、布林、突破 20 日高低、散戶、外資期貨、三大法人選擇權、外資現貨）。沒有歷史的主動買賣淨量／SC-SP 牆／尾盤／GEX／融資／VIX 列在網頁「沒放進排名」。
  - **推播**：push/push.py 新增 trend_alert()，盤後總整理（evening）在 trendcont.json 有 grade=good 且今天 on 時多一行「⚠️ 下跌中繼預警…」，數字從 json 讀；trendcont.json 日期不是今天就不推。分級每日重算，掉級自動停推。morning／intra／evening 三種都跑過正常。wall_push、持續追蹤、燈號、config、帳密、後端沒動。
  - 改的檔：backtests/trend_cont.py、docs/data/trendcont.json、docs/js/trendcont.js（排名表＋有效/觀察中表＋今日亮燈）、docs/js/accuracy.js（中繼 3 條：✓／觀察中／✗，取代上一版 2 條）、docs/index.html（trendcont.js?v=2、accuracy.js?v=53）、push/push.py。
- 2026-12-23 Claude 散戶指標回測＋新分類「中繼訊號預警（上漲中繼／下跌中繼）」（使用者「回測散戶指標」→「我想到一個 下跌中繼，這個適合加入在下跌中繼類嗎」→「要」→「要加個分類是下跌中繼，上漲中繼 訊號預警」；分支 claude/trend-continuation，Claude 自行合併，待 Muse 事後檢查）：
  - 散戶多空比（−三大法人淨未平倉÷全市場未平倉，微台 2024-08 起、小台 2024-01 起）當反向預警 ✗：微台極度偏多（近一年第 90 百分位以上）每段第一天 10 日內跌≥3% 71% vs 43%（p=0.002），但全部訊號天 p=0.09、分年 2025 p=0.34／2026 p=0.27，且訊號日平均已從 10 日高點跌 −5.3%（平常 −2.5%）；和「已跌≥3%」的日子比只多 9 個百分點，訊號後 10 日報酬反而 +2.4%（平常 +1.25%）＝反映波動大，不是會再跌。小台 p=0.17–0.23、2025 相反。極度偏空之後不偏漲（p=0.5–0.9）。
  - 中繼回測（backtests/trend_cont.py）：趨勢中（收盤在 20 日線下／上）有訊號 vs 同樣趨勢中沒訊號，看 10 日內再創 20 日新低／新高；另加「同距離對照」（離 20 日高低點一樣近的日子，每 0.5% 一格、格內打亂置換），避免訊號日本來就貼近高低點的假象。
    - 微台散戶偏多→下跌中繼 ✗（反向：再創新低 46% vs 51%、10 日報酬 +2.9% vs −1.7%）；小台 ✗；散戶偏空→上漲中繼 ✗。
    - 壓力牆突破／支撐牆跌破（txraw 期交所逐履約價 OI 全到期合計，2019–2026）✗：表面 86% vs 74%（p<0.001），同距離對照 86% vs 85%（p=0.36）；跌破支撐 62% vs 同距離 66%。只是突破日本來貼近高低點。（一次性分析，未放進 trend_cont.py，cache 沒有逐履約價 OI 歷史。）
    - 外資多空比近一年最高 10%→上漲中繼「觀察中」：32 天／9 段再創新高 100% vs 73%、同距離 85%（配對 p=0.013，位移 p=0.16），9 段全在 2025。外資 5 日淨單大減→下跌中繼「觀察中」：13 天／7 段 69% vs 44%（p=0.07）。其餘（外資多空比最低、外資 5 日大加多、小台散戶）✗。
  - 推播：（本版當時）沒有任何訊號達「有效」，不推播；**已由上一條「全部現有指標」版取代**（外資多空比偏高改正檢定後為 ✗）。wall_push、持續追蹤、燈號、config、帳密、後端都沒動。
  - 改的檔：backtests/trend_cont.py（新，live／selftest）、docs/data/trendcont.json（新）、docs/js/trendcont.js（新，⑦準確度頁「中繼訊號預警」表：今日趨勢、各訊號今日百分位與是否亮、回測對照與分級）、docs/js/accuracy.js（2 條：觀察中＋✗）、docs/index.html（trendcont.js?v=1、accuracy.js?v=52）、update.yml 每日跑 trend_cont.py live。
  - 腳本：一次性散戶／牆分析在使用者電腦 scratchpad（retail.py、retail3.py、cont.py、cont2.py），微台三大法人 inst_TMF 2024-07～2026-12 已抓，未放進 repo cache。
- 2026-12-23 Claude 外資多空比（B籌碼）風險預警回測＋⑦準確度圖表（使用者 12:07「回測」＋後續「只要能當預警、不用抓準高低點」「要量化顯示、圖表或統計」；分支 claude/bchip-warning，Claude 自行合併，待 Muse 事後檢查）：
  - 結論：**不夠格當預警旗標，沒加進推播／燈號**。外資台指期 多÷空<0.08（2024-01～2026-12，期交所三大法人）：30 天／9 段，5 日內跌≥3% 60%、回檔中位 −4.2%，全期平常日子 27%、−1.2%；但訊號全在 2026-06-24 之後，和同期平常日子比是 53%、−3.4%，差距小（置換 p≈0.06–0.08），2024–2025 沒出現過、沒有樣本外。門檻 0.07～0.12、外資大台+小台金額版、相對門檻（近 250 日第 10 百分位，每段第一天 p≈0.3）結果相同。Threads 作者舉的 5 天外資多空比是 0.085～0.099，13 個候選比率（三大法人各別／合計、小台、散戶小台、選擇權）沒有一個 5 天都 <0.08。
  - 新增 backtests/bchip.py（live／selftest）、docs/data/bchip.json、docs/js/bchip.js（⑦準確度頁下方：台指期收盤＋外資多空比兩張同時間軸小圖、0.08 黃虛線、橘色＝低於門檻、滑動看數值；統計表含同期對照與每段第一天）、accuracy.js 條目「觀察中」、index.html（bchip.js?v=1、accuracy.js?v=49）、update.yml 每日跑 bchip.py live。cache/ 補 inst_TXF 2024-01～2025-10（期交所只給近 3 年）。
  - 「前 100 大市場寬度」回測 ✗（使用者 13:53「回測市場寬度」；backtests/breadth.py，2023-04～2026-12 共 898 天；宇宙＝前一日近 60 日平均成交金額前 100 檔上市股，市值前 100 的代理）：寬度低（20/60 日線上比例 <20–40%）之後 5/10/20 日報酬**不比平常差**（20 日 +2.9～+5.6% vs +2.3%），只有 10 日內回檔較深（約 −6% vs −3%，波動大而已）；「指數近 60 日高點、寬度偏弱」的背離反而之後更好（20 日 +4.0% vs +2.3%、回檔較淺）；寬度 20 下穿 50% 和指數跌破 20MA 幾乎同時，4 個大高點（2024-07、2025-02、2026-06、2026-10）只早 0～1 個交易日，且高點當天寬度都還在 62–83%，沒有先轉弱；「寬度先轉弱、指數還在 20MA 上」26 次之後 10 日反而 +2.6%，誤報。結論：不能比指數更早抓轉折，不加推播、不進⑦準確度。12/22 寬度 20=29%、寬度 60=15%（偏弱，但歷史上這種位置之後不是偏跌）。
  - 燈號、config、帳密、wall_push、持續追蹤都沒動；後端沒改。
- 2026-12-23 Claude 新指標回測：主動買賣淨量、最大痛點、GEX 牆 vs 隨機（使用者 12:1x 直接指示「以提升準度為準，測過有效再考慮加進推播」；分支 claude/flow-maxpain-backtest，Claude 自行合併，**使用者電腦已部署並重開**，待 Muse 事後檢查）：
  - **修使用者電腦 OP 籌碼流停擺**：電腦上 backend/op_flow.py 停在 12/20 舊版，不認得 server.py 傳的 {side,strike} 合約表，**12/20 起盤中籌碼流（含 T字逐履約價淨流、SC/SP 牆、尾盤訊號）一筆都沒記**；12:14 換成 main 版＋本 PR 後恢復（12:15 起 ticks 開始累積）。其他後端檔已逐一比對 main，只有這檔落後。
  - ① 主動買賣淨量（前測）：期交所／群益都沒有逐履約價內外盤歷史，無法回測。後端 op_flow.py 新增每日存檔 backend/data/opflow_days/YYYY-MM-DD.json（每 60 秒覆寫）：逐履約價外盤／內盤口數（本盤；整期累積＝同合約各日相加）、每分鐘 CALL 淨量 cn／PUT 淨量 pn（外盤−內盤口數）、台指期每分鐘價。群益逐筆配額只有約 4 檔，所以沿用快照分類（成交價對買賣價＋tick rule）涵蓋群益訂閱的 104 檔；期交所補的遠端履約價不計入。驗證：python backtests/opflow_cross.py backend/data/opflow_days（CALL 線上穿／下穿 PUT 線後 15/30/60 分鐘台指期報酬 vs 任意分鐘；收盤淨量方向 → 隔日）。**交叉樣本滿 30 次才下結論**，在那之前不進推播、不進燈號。⑦準確度新增「待驗證」條目。
  - ② 最大痛點 ✗：backtests/max_pain.py（fetch 期交所逐履約價 OI＋結算價、證交所到期日 09:00–09:15 加權指數 5 秒值平均＝最後結算價、加權指數日K；約 50 分鐘，存 /tmp/mp）。2019-02～2026-12 共 480 個合約（週選 385、月選 95），結算前 1／2／3／5／10 日：往痛點方向走 41–48%（全部低於 50%）；結算比當時更靠近痛點 21–36%，**都低於鏡像對照** 30–40%；拿痛點猜結算價，誤差比直接用現價**多 52–160 點**（95% 區間全部為負）；賣方損益平衡區間命中 57–75%，低於同寬、置中現價的區間 73–86%。吸引斜率 16 組裡只有 3 組 p<0.05 且方向不一致，視為雜訊。月選／週選、2024 前／後都一樣。結論：不加進推播、不進燈號。
  - ③ GEX 牆 vs 隨機 ✗：backtests/gex_random.py（口徑同 backtests/gex.py：前一日盤後 → 隔天日盤，靠近 0.3% 才算）。上方 734 次擋住 54.9%，同距離前 250 日 52.8%（差 +2.1±3.6，不顯著），隨機價位 52.3%（單尾 p=0.045，但 2024 起只剩 49.0%）；下方 714 次 52.9%，同距離 55.2%、隨機 53.3%（p=0.62）。順便驗最大未平倉牆：壓力 53.8%／支撐 58.2%，對照 55.6–55.9%／55.9–57.3%，都不顯著。結論：GEX 牆沒有明顯好過隨機，維持 ⑦準確度「✗ 只當位置參考」，推播裡 GEX 價位維持只當參考、不改。
  - 改的檔：backend/op_flow.py（存檔＋cn/pn＋台指期分鐘價）、backend/server.py（傳 archive_dir、under_code）、backend/test_backend.py（新增存檔測試）、backtests/max_pain.py／gex_random.py／opflow_cross.py（新）、docs/js/accuracy.js（3 條）、docs/index.html（accuracy.js?v=48）。燈號、config、帳密、wall_push.py、「持續追蹤」都沒動。
  - 電腦備份：backend/op_flow.py.bak-20261223-flowlog、server.py.bak-20261223-flowlog。
  - 下一步（Muse）：每天 08:35 排程可加跑 opflow_cross.py（資料在使用者電腦 backend/data/opflow_days，不在 repo；需要時由電腦端同步或 Claude 在電腦上跑）；滿 30 次交叉再評估是否加進推播。
- 2026-12-23 Claude 群益訂閱上限實測＋遠端履約價改群益逐筆（使用者 11:45「我有群益api啊」「全部都要即時」「現在馬上做」；分支 claude/capital-far-ticks，Claude 自行合併，**使用者電腦已部署，盤中 11:55～12:06 為實測重開後端 4 次**，待 Muse 事後檢查）：
  - 實測結果（diag subscribe_rcs）：SKQuoteLib_RequestStocks 第 1 頁 100 檔 rc=0；第 2 頁 rc=3006、頁碼 -1 自動配置也 rc=3006 → **這個帳號報價訂閱上限 100 檔**。SKQuoteLib_RequestTicks 前約 4 檔 rc=0，之後 rc=3027 → 逐筆訂閱額度也很小。
  - 做了什麼：第 1 頁以外改用 RequestTicks（頁碼 10～39 回收使用，3027 後不再重試、重連才重來）；新增 OnNotifyTicksLONG／OnNotifyBest5LONG 直接用事件內的成交價、買賣價（逐筆代碼的快照沒有價格，不能用快照）；OnNotifyQuoteLONG 加防護：空快照不可蓋掉已有報價。其餘遠端履約價仍由 PR #215 的期交所 MIS 備援（≤5 秒）。
  - 證據：12:08 全部 122 格即時：群益 104 格（第 1 頁 100＋逐筆 4）、期交所 18 格，非即時 0；tick/best5 事件正常進來。後端測試與修前相同。
  - **要問群益客服**：①國內報價 RequestStocks 是否帳號上限 100 檔（第 2 頁回 3006）、能否加大；②RequestTicks 回 3027 的上限是多少、能否加大；③加大是否需另簽約或收費。若能加到 150 檔，全部履約價都可走群益、期交所備援就只在斷線時用。
  - 燈號、config、帳密沒動；wall_push.py 沒改；「持續追蹤」沒改。
- 2026-12-23 Claude T字全部履約價即時（B：期交所公開報價補遠端履約價）（使用者 11:41「要像這個穩定又即時」、11:45「要和他一樣好，不是要吃他的資料」；分支 claude/tquote-mis-fill，Claude 自行合併，**使用者電腦已部署並於 11:47／11:50 盤中重開後端**，待 Muse 事後檢查）：
  - 做了什麼：新增 backend/mis_options.py，每 5 秒向期交所 MIS getQuoteList 抓一次整串台指選擇權（一次請求全部履約價，含成交價、最佳買賣、總量、成交時間），只補群益沒有或 90 秒沒更新的代碼，標 src=mis；被擋（429/403）或失敗退避 30 秒起、最多 5 分鐘；非交易時段暫停。QuoteStore.put 加 primary=False：備援值不算群益最後報價時間、不餵 OP 籌碼流；option_stale_poll 把 mis 補的視為群益停住。merge_live_chain：今天未成交只有即時掛單的格子，成交欄留空、掛單用即時（不再拿昨天結算價冒充），每格帶 src/tt（成交時間）。tquote.js 期交所補的格子標「期交所≈5秒」，成交價異常加註成交時間。config 可設 "mis_options": false 關掉（預設開，沒改 config.json）。
  - 證據：重開後 122 格全部即時：群益 100 格（價平附近每秒跳）＋期交所 22 格（39,750 以上，最舊 2 秒）；非即時 0。後端測試與修前相同（3 項環境相關失敗修前就有）；test_wall_push 只有複製目錄缺 chain.json 那項錯誤（修前就有）。headless 渲染無 JS 錯誤。
  - 注意：遠端深價外買權若今天未成交，GEX 反推 IV 不再用昨天結算價，改用最近履約價的 IV（影響很小）。燈號、config、帳密沒動；wall_push.py 沒改；「持續追蹤」沒改。
  - 下一步（A，13:45 收盤後）：試群益第 2 頁自動配置頁碼、遠端履約價改逐筆成交訂閱；成功就把主動買／賣口數、本盤淨、近 5 分鐘、累積淨做進 T字頁。
- 2026-12-23 Claude 修 T字報價價平附近不即時（使用者 11:00「網頁這個好像沒有即時更新」、11:17「現在修並重開」；分支 claude/tquote-atm-sub，Claude 自行合併，**使用者電腦已部署並於 11:22／11:29 盤中重開後端**，待 Muse 事後檢查）：
  - 原因：後端把約 130 檔代碼分兩頁訂閱（每頁 100），舊順序從高履約價往低排。實測**群益只有第 1 頁有報價，第 2 頁完全收不到**（連開機快照都沒有或只有一次）。今天跌到 37,500，37,450～38,150 剛好落在第 2 頁：37,950～38,150 停在 06:32 開機快照，37,450～37,900 顯示昨天盤後值。
  - 做了什麼：①server.live_codes 選擇權改「離台指期最近的先訂」（無即時價時用 chain 標的價），第 1 頁約 46 個履約價（±1,150 點）；②capital_adapter.refresh_codes 每分鐘檢查價平最近 30 個履約價是否都在第 1 頁，不在就重訂（diag codes_reordered_at）；③option_stale_poll：盤中台指期有跳、價平附近代碼 90 秒沒更新→抓快照（有變才寫）、每 2 分鐘最多重訂第 1 頁一次；第 2 頁的遠端履約價輪流抓快照（實測快照也拿不到，維持非即時）；④merge_live_chain 每格加 live/t、chain 加 spot（加權現貨）；⑤tquote.js：即時模式下沒收到報價的格子反灰標「非即時（盤後值）」，5 分鐘沒更新標「停 HH:MM」，最後成交在買賣價外或低於內含價值加註「參考中價」，詳情用加權現貨算內含價值。**燈號、config、帳密都沒動**；wall_push.py 沒改。
  - 證據：重開後 37,450～39,700（79 檔）每秒更新，修前 37,450～38,150 停住；後端測試與修前相同（3 項環境相關失敗修前就有）；T字頁 headless 注入即時資料檢查無 JS 錯誤、反灰與加註正常。
  - **已知限制**：離價平 1,150 點以外（目前約 39,750 以上、22 檔）收不到即時報價，頁面誠實標非即時。若要全部即時需查群益訂閱上限（是否帳號只給 100 檔）或改用其他報價來源，請 Muse 評估。
  - **今天盤中 GEX 推播受影響**：wall_push 的 GEX 用價外那側價格反推 IV，09:47 以後台指在 38,150 以下，價平附近用的是 06:32 舊價／盤後值，09:51 翻正、10:15/10:24 GEX 價位移動、10:28 翻負、10:40 翻正這幾則不可靠（08:45/09:05 用到的舊價離價平較遠，影響較小）。牆的跌破/站回/延伸推播只用台指期與未平倉，不受影響。11:29 重開後 GEX 已用即時價。- 2026-12-23 Claude 修②K線頁按指標開關畫面跳動（使用者「開啟指標和關閉指標時，畫面都會一直被移動」；分支 claude/kline-toggle-pin，Claude 自行合併，待 Muse 事後檢查）：
  - 原因：開關會重畫圖（圖例多一行少一行、整排按鈕重建），按鈕在圖下方所以被推走；steady.js 按下後 1.2 秒內刻意不補位，且只固定畫面頂端那塊、不是手指按的那顆。
  - 做了什麼：只改 docs/js/steady.js（＋index.html 版本號 v=3）。按下後 1.5 秒內（內容還在變就延長、最多 3 秒）每次版面變動都用被按的那顆按鈕（重建後依 data-* 重新找）補回捲動量；使用者再碰螢幕或按鈕自己要捲動（跳到某段、返回清單）就立刻放手。**燈號、數字、backend、config 都沒動**。
  - 證據（headless Chrome 390×844 觸控模擬，乾淨設定檔，每顆開＋關各一次，量按鈕中心位移）：加權詳情 22 顆（均線 5～240、斐波組、維加斯+斐波+PA、5/15分、60/120根）修前 18 次位移、最大 51/64/67 px，切 5 分 −421 px；修後 44 次全部 0 px。富台詳情 24 顆修前切 5 分 −307 px，修後 48 次全 0。返回清單、清單點進詳情的捲動位置修前修後一致。
  - 未驗真機：Android Chrome 實機手感、iPhone Safari。- 2026-12-23 Muse 修今日 9 項 bug（分支 bugfix-20261223-9items，燈號邏輯未動、backend 不用重開）：
  - ①結算倒數改 Calc.daysTo 真實值（台北 13:30 明確時區），yearsTo 0.5 天下限只留 IV 定價。②加權清單：build_multik 補 FMTQIK/market.json 收盤備援（closeOnly 明標）、前端 mergeTaiexLatest 用 market.json 補最新收盤；multik 已更新 12/22 收 38,667.49。③新增 build_margin8.py 管線（上市 MI_MARGN、上櫃張數 OpenAPI＋CubeLV 融資維持率日報金額、八大 CubeLV 日報），margin8 已同日 12/22：融資合計 5,565.93 億 +10.83 億、八大 +53.8 億；前端融資/八大分開標日期、不同日警告。④build_stocks 日期不一致寫 pending 誠實標示，熱力圖已同步 12/22（1,951 檔）；workflow 新增 multik/stocks/global/margin8 排程步驟。⑤guide 專屬規則＋配對前移除「不進燈號」＋只認第一層標題；End Young 改「已登記主張至 12/21」並明示待補登。⑥台指漲跌標口徑：頂欄/總覽對昨結算、②詳情對昨收盤。⑦Gamma 白話改明細表最大淨 Gamma（40,000、+7.40 億）；IV 斷層實為價平兩側落差（賣權側 79.8% vs 買權側 36.0%），KPI 兩側揭露、曲線價平斷開、孤立尖峰才標異常；-0 全域正規化。⑧富台等海外今日標「盤中快照（未收盤）」；Abby 文案改四項預設關＋動態顯示本機開關（開過會記住）。⑨nav 九分頁等寬不切邊、標題字距、圖標籤防重疊、T字進頁停頂卡。
  - 證據：backtests/bugcheck_20261223.test.js 46 項全過（jsdom nav 390/1280、倒數 5.43h、Gamma/IV、guide 11 標題、資料新鮮度）；三條資料管線實跑成功。
  - ~~待補~~（2026-12-24 Claude 核對：update.yml 已有 multik/stocks/global/margin8/daily_settle 步驟，已解決）：.github/workflows/update.yml 新增 multik/stocks/global/margin8 排程步驟的修改，GitHub integration 無 workflows 權限（403）推不上去，本地 commit bd376e1 有完整 diff；請 Claude 或使用者電腦把該檔推上 main（或在 GitHub 網頁編輯），在那之前 Actions 排程仍只跑舊步驟，靠前端 mergeTaiexLatest 與手動/外部排程補資料。
  - 未驗真機：390px 觸控、1280 實際版面、群益即時跳價、警示聲音、手機下載、console error、後端連上時 T字首屏。
- 2026-12-23 Claude 評估「反彈到 0.618 偏多」（@michael_icwang，branch claude/fib-rebound-618）：
  - 做了什麼：新增 backtests/fib_rebound.py、STRATEGIES.md 一列。只有文件和回測，**燈號、網頁、backend 都沒動**。
  - 證據：加權 34 次 20 天 +2.8%（平常 +0.6%），但 2012 年後不顯著、8 個指數合計沒有優勢，所以不進警示。
  - 未完成：無。下一步：Muse 事後檢查；618 代理卡可考慮註明「碰到反壓後歷史上不偏空」。
- 2026-12-23 Claude 跌破/突破後追蹤＋下個支撐壓力推播（使用者 04:53「跌破支撐後有沒有波動放大成單邊走勢，或是拉回來守住；下個支撐下個壓力位在哪，都要即時推播」；PR #204，Claude 自行合併，**使用者電腦已部署並於 05:00 夜盤收盤後重開**，待 Muse 事後檢查）：
  - 做了什麼：backend/wall_push.py 穿過牆後開始追蹤：①回到另一側連續 3 分鐘才推「✅ 站回…守住，偏假跌破」（壓力為「跌回…偏假突破」），碰線計時重來；原本一退回就推的「又站回／又跌回」拿掉 ②往同方向延伸 0.3%／0.6%／1.0%（約 115／230／385 點）各推一次，附近 5 分鐘振幅 vs 前 1 小時每 5 分鐘振幅平均，≥1.5 倍寫「波動放大，偏單邊走勢」，否則「沒有明顯放大」；資料不到 1 小時（重開後）寫先不判斷 ③守住後又穿過推「⚠️ 守住後又跌破／又站上」 ④所有牆相關推播與 📍 看板附「下個支撐／下個壓力」（差幾點＋來源：未平倉牆、±1500 點內 Call/Put 未平倉 ≥ 該側最大 30% 且 ≥500 口、GEX 集中價位、盤中 SC/SP 賣方牆；至少離現價 0.03%）。
  - 防洗版：同價位兩則延伸至少隔 3 分鐘；「守住」「又跌破」同價位各 30 分鐘一次；追蹤最多 3 小時、換盤別停、守住後再盯 1 小時。門檻都是 wall_push.py 開頭常數（FOLLOW_HOLD、FOLLOW_EXT、FOLLOW_GAP、VOL_*、REBREAK_CD、FOLLOW_TTL、HELD_TTL、LADDER_*、NEXT_MIN），為預設值、尚未回測，**不要憑感覺改**，要改先跑 test_wall_push.py。
  - 證據：test_wall_push.py 19 項中 18 過、1 跳過（需 12/22 盤後檔，已換日）；新增 9 個模擬報價情境（站回守住、碰線重算、延伸＋波動放大、慢跌沒放大、每 30 秒貼線 30 分鐘只 1 則、每 4 分鐘換邊 30 分鐘 3 則、假突破、下個支撐壓力來源、重開時已穿過不補報）。電腦重開後看板已顯示下個支撐/壓力。未驗證：真實盤中的跌破後追蹤推播。燈號未動。
- 2026-12-23 Claude config 讀取出錯不帶出內容（使用者要求；PR #204，使用者電腦已部署）：server.py／telegram_control.py／wall_push.py／diag_skcom.py 讀 config.json 改走 read_config_json()，出錯只報檔名＋錯誤類型＋行/欄，不輸出檔案內容；save_config_key 讀失敗不覆寫。背景：先前一次外洩是部署時用 PowerShell 檢查 config 的錯誤訊息帶出內容，不是後端程式造成的；已建議使用者更換相關密碼與 token。TG 控制程式已重開成新版（只剩一份在跑）。
- 2026-12-23 Claude 即時推播恢復 Telegram（使用者 04:19「要即時推播」，電腦上 PR #198 版已實際用真實群益報價推成功；分支 claude/tg-realtime，Claude 自行合併，待 Muse 部署）：Telegram＋網頁都送，提醒加「接下來怎麼看」與方向背景，Windows 仍預設不跳，build=2026-12-23-wall-push-tg2。**部署三檔：backend/wall_push.py、backend/server.py、push/push.py（放在專案根目錄的 push 資料夾）**，再重開後端；沒部署前現有版本照常推。上一則「不要部署會發 Telegram 的版本」作廢。燈號未動。
- 2026-12-23 Claude 推播加「接下來怎麼看」（使用者要求每則都要能幫助判斷後續；分支 claude/push-outlook，Claude 自行合併，待 Muse 事後檢查）：新增 push/push.py（Claude 雲端排程用，morning/intra/evening 三種訊息，直接讀 main 上這支檔案執行，**改壞會影響使用者手機推播，改前請先三種都跑一次**）、backtests/outlook.py。內含美股 P/C 極端預警（使用者明確要求）。判讀數字凍結，不要憑感覺改。網站與燈號未動、backend 不用重開。
- 2026-12-23 Claude 盤中提醒改成不用 Telegram（使用者 03:45 指示「不要用tg推播」「windows也先不用跳」；分支 claude/wall-push-no-tg，Claude 自行合併）：wall_push 只顯示在網頁，Windows 通知也預設關（config wall_push_windows:true 才跳）（新端點 /api/wall-push，③未平倉牆卡片顯示即時看板與提醒），build=2026-12-23-wall-push-local。**部署只需 wall_push.py、server.py 兩檔**，不要部署 PR #198 的版本（會發 Telegram）。Telegram 仍只做後端控制。燈號未動。
- 2026-12-23 Claude GEX 回測（使用者要求；分支 claude/gex-backtest，Claude 自行合併，待 Muse 事後檢查）：新增 backtests/gex.py、⑦準確度 2 條（淨GEX為負＝波動放大△、GEX集中價位當撐壓✗）。燈號未動。wall_push.py 只改說明文字。
- 2026-12-23 Claude 盤中即時推播到 Telegram（使用者要求「盤中有更新都要即時跳」；分支 claude/wall-live-push，Claude 自行合併，待 Muse 事後檢查與部署）：
  - 做了什麼：①新增 backend/wall_push.py（即時看板每分鐘原地更新不響；靠近／穿過／退回牆、GEX 集中價位移動、淨 GEX 翻正負、SC/SP 牆換價位、新未平倉公布會響）②server.py 新增 wall-push 執行緒、/api/health 加 wall_push 狀態，build=2026-12-23-wall-push ③修：電腦 docs/data/chain.json 沒同步時（12/22 盤中仍是 12/18 未平倉），後端每10分鐘抓 GitHub 較新盤後檔到記憶體，訂閱合約、未平倉、牆都跟著用新的，不寫檔。**燈號未動**。
  - **需要部署**：把 backend/wall_push.py、server.py、telegram_control.py 同步到使用者電腦並重開後端；token／chat id 沿用原設定，不用重填。
  - 證據：test_wall_push.py 9 項＋原後端測試全過；假報價＋假 Telegram 端到端通過；牆與 GEX 數字和網站一致。未驗證：真實群益報價、真實 Telegram 發送。
  - 下一步：部署後看 /api/health 的 wall_push 是否為「運作中」。不要調門檻。
- 2026-12-23 Muse 事後檢查 PR #195/#197 完成：獨立重抓期交所 2019–2026 逐月未平倉（96 檔）重跑 backtests/oi_wall.py，1,907 交易日、壓力牆 426 次守住 56.3% 對普通 55.8%、支撐牆 395 次 59.0% 對 57.3%、2024 起 46.1%/50.0% 對 51.5%/54.0%，與⑦✗條目完全一致，selftest 過。提醒模擬（node mock）：靠近/穿過各響一次、退回再靠近不重複、重新整理不重複、靜音 sound=false、關閉不響、開頁已穿過不補響、支撐側同樣成立。修圖卡文字不一致：build_market.py 圖卡判讀「準度待驗證」改回測數字＋✗結論、oicard.js 註解同步、docs/data/oi-card.svg 以 12/22 chain/market 重產。未動：oicard judge() 貼近牆±1 分計分（屬判斷邏輯、非文字，待使用者決定是否拿掉）、牆門檻、法人燈號。未驗證：真機、真實群益後端。
- 2026-12-23 Claude 未平倉牆每日前向驗證（使用者要求持續驗證；分支 claude/oi-wall-live，Claude 自行合併，待 Muse 事後檢查）：oi_wall.py 新增 seed/live，update.yml 加一步，結果顯示在③未平倉牆卡片。規則與判定門檻已凍結，08:35 只需讀 docs/data/oiwall_live.json 的 verdict/missing，不要調門檻、不要挪 FREEZE。證據：單日抓取與月檔、網站 chain 三方一致；selftest 含防偷看未來。燈號未動、backend 不用重開。
- 2026-12-23 Claude 未平倉牆提醒＋修 SC 牆提醒失效（使用者同意加入；分支 claude/oi-wall-alert，Claude 自行合併，待 Muse 事後檢查）：
  - 做了什麼：①新增 docs/js/oiwall.js v1（③T字報價頁最上方卡片，靠近0.3%／穿過0.1%提醒，可關提醒、可靜音）②修 bug：decision.js 三處呼叫不存在的 IntradayAlerts，條件一成立就丟錯，SC/SP撞牆、翻象限、紫線提醒從未響過，四象限卡也會整張消失；改用 Alerts.fire ③新增 backtests/oi_wall.py、oi_wall_ui_test.py ④⑦準確度「最大未平倉壓力/支撐」由待驗證改✗ ⑤oicard.js 說明文字改成回測結論、guide.js 跳過本卡。**法人燈號未動**、backend 不用重開。
  - 證據：1,907 個交易日，壓力牆守住 56.3% 對普通價位 55.8%、支撐牆 59.0% 對 57.3%，未達顯著；模擬即時價 390px／1280px 各只響一次、重新整理不重複、無 JS 錯誤；SC 牆修前丟 IntradayAlerts is not defined、修後正常。
  - 限制：要開著網頁且接上群益即時報價才響；後端 Windows 通知未加這一類。未驗證：真機、真實群益後端、紫線提醒實際觸發。
  - 下一步（Muse）：事後檢查；oicard.js judge() 與 build_market.py 圖卡仍用「貼近牆±1分」和「準度待驗證」文字，與新回測不一致，請決定是否拿掉；不要調牆的門檻。
- 2026-12-23 Claude 第一波菲波擴展卡（使用者要求加入加密胡適的菲波用法；分支 claude/hushi-fib，Claude 自行合併，待 Muse 事後檢查）：
  - 做了什麼：新增 docs/js/hushifib.js v1（②K線頁觀察卡，接在 Abby 卡後）、backtests/hushi_fib.py（含 selftest）、⑦準確度「待驗證」1 條（accuracy.js v44）、STRATEGIES.md 一節。**燈號未動**、backend 不用重開。
  - 證據：1.272 先到 51% 對平常 43%（n=35）、1.5 47% 對 35%（n=34），未達顯著；JS 與 Python 逐日對照一致。
  - 限制：影片無字幕，畫法由畫面讀出；用收盤不用盤中高低。未驗證：真機。下一步：Muse 檢查；新事件累積後重跑回測，不要調門檻。
- 2026-12-23 Claude CB 預警（使用者要求把鄭大 12/21 貼文實用部分併入⑨CB頁並提高預警準確度；PR #192，使用者 2026-12-23 01:21 指示由 Claude 合併，待 Muse 事後檢查）：
  - 做了什麼：①新增 build_cb.py，用櫃買 CB 每日行情檔重建 2007 年起 4,924 天 CB 溫度（cache/cb_daily.json），update.yml 每日只補新的一天 ②⑨CB頁最上方新增 CB 預警（docs/js/cbwarn.js v1、cb.js v7）：高檔轉弱、冷卻＋87MA、1年/20年圖、回測表、全部事件紀錄 ③build_market.cb_snapshot 改以櫃買官方檔為主、Yahoo 備援（381 檔取代 351 檔；cache/cb_history.json 12/21、12/22 兩筆已改官方口徑）④⑦準確度新增 2 條△、ABC 水位由待驗證改✗（accuracy.js v43）。
  - 判斷如何不同：CB 頁結論改以 CB 預警為準，ABC 只留作者劇本對照。**法人燈號未動**、backend 不用重開。
  - 證據：backtests/cb_warning.py（含 selftest 防偷看未來）；12/21 五個數字與社團成員公布值完全相同；390px/1280px 開頁無 JS 錯誤。
  - 限制：事件層級高檔轉弱 14 次中 5 次、冷＋87MA 11 次錯 1 次；約試 50 種組合；「近60天亮過轉弱就不算低點」是看到 2026-10-12 失敗後加的，統計未套用。
  - 未驗證：GitHub Actions 實跑、合併後正式站、真機。下一步：Muse 事後檢查；08:35 結算改讀 cb_signal.json 的 live_events，不要調門檻。
- 2026-12-23 Claude 修②K線頁停著不動區塊自己移動（使用者回報；PR #191，使用者 2026-12-23 01:00 指示 Claude 先合併、Muse 事後檢查）：原因＝kchart 每次換價整頁 innerHTML 重建，維加斯/撐壓/背離/指數清單等外掛卡片消失後才補回，高度差約1,500px；renderAll 的捲動還原又早於補回。修法＝新增 docs/js/steady.js（只改有變的文字、外掛卡片保留、畫面頂端區塊位置固定、段落高度只增不減），kchart 改走 Steady.paint，core 在②不再拉回絕對捲動值。燈號與數字未動、backend 不用重開。往後在②新增卡片：不要對 #pg 整頁 innerHTML。測試 backtests/idle_jump_test.py。Muse 事後檢查完成（2026-12-23，手機390模擬停留換價：0/25/50/80% 移動0/3/1/1次、皆≤29px內部換行、無大跳動；修副作用：外掛卡被外部移除時其餘外掛卡保留、同名卡排隊配對不移位、checkbox/selected property同步、高度穩定20秒才釋放降空白、捲動量測rAF節流，steady v2，commit 71512d1）。未驗證：真機 iPhone/Android、真實群益後端。
- 2026-12-22 Muse 檢查整合 PR #189（Claude C 組合搜尋）：獨立重跑 selftest 通過、search 全量數字一致（22指標去重10票、1901組合、訓練最佳IR1.15、permutation p=0.341、隨機最佳中位1.03、名次相關-0.16、驗證前10全負超額、walk-forward第1名年化-12.9% vs 一直做多+19.2%；寬鬆放行251/1901=13.2%、誤放59.8%、雜訊放行約21%、誤殺78.3%；嚴格放行0、誤殺100%）。結論成立：無組合採用、燈號不改，前3名凍結每日結算 combo_live.json。C打勾；D定稿待辦=雙門檻測試組並行、週六彙總誤殺誤放。
- 2026-12-22 Claude 指標組合搜尋（待接手 C；分支 claude/combo-search，未合併）：新增 backtests/combo_search.py（search/verify/auto/selftest）、docs/data/combo_search.json、combo_live.json、⑦準確度 1 條✗、update.yml 加跑 auto。結果：22 支價量指標去重剩 10 票；1,901 組合的訓練前 10 名在 2024 後驗證全輸、運氣檢定 p=0.34，無一採用。門檻比較：寬鬆對純雜訊放行 20.8%、嚴格 0% 但偵測力低（5日猜對60%只抓到25%）。給 D 的建議：寬鬆＝進觀察，嚴格＋凍結後新資料過關＝才進燈號。燈號未動、backend 不用重開。未驗證：GitHub Actions 實跑、合併後正式站；籌碼/PCR/VIX 歷史太短未納入。請 Muse 確認是否有更長的外資期貨與 PCR 歷史可補。
- 2026-12-22 Claude 全站稽核（待接手 B；分支 claude/site-audit-1222，未合併，待 Muse 檢查）：23 分頁×手機/電腦寬度，找到並修 7 項：①後端斷線後仍標群益即時 ②無後端無中繼時自選分K永不載入 ③分K永遠「載入中」改標需連後端 ④盤後日盤價被標成夜盤 ⑤重新整理跳回頂端 ⑥斐波卡△與⑦◎不一致 ⑦盤後資料晚到無提示＋排程改每半小時。燈號邏輯未動、backend 不用重開。未驗證：真機、真實群益後端、合併後正式站。請 Muse：每交易日 15:20 檢查盤後資料，沒更新就手動觸發 update.yml（12/22 排程到 17:40 都沒跑）。下一步：C 組合搜尋。
- 2026-12-22 Muse 台指期分K即時修復（使用者17:23截圖：分K停2026-12-21 13:45、頂欄「管線：中繼資料失敗」但手機已直連後端訂閱128）：根因三層——①後端歷史K重抓只排日盤08:40–13:40（#184）、夜盤不重抓，海外K只在開機抓，PC跑舊版時更停在開機那刻；②前端分K只畫後端歷史K、即時價不延伸分K最後一根，pollLive詳情重畫還排除分K週期；③core.js並行抓中繼失敗就寫管線警告、直連成功後從未清除。修：backend歷史K日盤+夜盤每10分鐘重抓＋海外平日每10分鐘＋/api/klines發現落後>10分鐘按需觸發（節流2分鐘）＋重連補抓＋重抓失敗保留舊K不洗掉；/api/klines用即時價overlay目前這一分鐘（8指數+自選、停滯價不假造）；前端每2秒直連即時價累積1分K存localStorage與歷史K合併（後端有的分鐘以後端為準、缺的今日分鐘補上）、分K詳情即時重畫、後端候選網址與core同邏輯自動探Tailscale、分K狀態明示最後一根時間與後端歷史停滯警告；core直連成功directOk清除中繼警告。core v44/multik v37、backend build=2026-12-22-minute-live-ssl（含#185 SSL備援；需同步PC重開才有完整今日分K重抓，未重開前前端即時累積先補今天）。燈號未動。驗證：backend全套62測試OK（含新增TestMinuteLive 6項）、Node模擬後端停昨日+即時價今日夜盤→分K最後一根今天即時延伸、跳價重畫、中繼警告清除。未驗證：真機PC同步重開後歷史K重抓補齊今日日盤+夜盤、手機實看。PR #186與#185同改server/HANDOFF衝突，改以含#185的main開替代分支fix/minute-live-today2，PR編號合併後補。
- 2026-12-22 Muse 自選今日收盤修復（使用者17:06截圖：2330/2412停12/21卻標今日收盤）：根因三層——①前端收盤後丟棄今日即時價改顯示multik.json昨收、量比slice少算昨日；②PC後端heatmap MIS批次失敗watch=[]且無備援/無diag、群益歷史K只在開機抓一次（08:30抓到昨收、整天無今日分K）；③盤後管線TWSE STOCK_DAY_ALL晚到（17:14仍12/21、櫃買已12/22）build_stocks日期不一致整包不更新。修：watch row[8]報價日守衛（收盤顯示今日收盤、舊資料明標日期不冒充）、量/量比官方量口徑前20日、⑥量比/E型改讀multik官方日K、build_stocks/build_multik自選用證交所個股官方日成交覆蓋（watch_date明標、族群日不混）、backend heatmap五檔MIS備援+群益訂閱2330/2412+錯誤快取20秒+heatmap_diag進diag.json、capital_adapter盤中每10分鐘重抓歷史K+收盤後補抓。12/22官方：2330收2,145 -50(-2.28%)量23,081張量比0.60、2412收172.5平盤量7,422張量比0.28。multik v36/stocks v10、backend build=2026-12-22-watch-today-close-ssl。燈號未動。PR #184已合併並同步PC重開；重開後heatmap_diag實證PC Python驗證MIS憑證失敗（Missing Subject Key Identifier）是heatmap全滅真根因，公開行情抓取改憑證驗證失敗時不驗證重試一次（無帳密/不傳使用者資料）；relay watch已回2330=2,145/-2.28%/2026-12-22、2412=172.5/0%/2026-12-22，s2330/s2412日K1063根、分K8640根含今日。
- 2026-12-22 Muse 全面修復（使用者同意執行風險檢查；PR #183）：①index.html divergence.js 重複載入移除；②relay 停更>15分鐘前端整包不用並降級盤後標日期（停10:27不再假即時）、backend relay watch 在 heatmap 失敗時改用群益分K合成自選今日價、前端 relay watch 空時用 watch_minute 今日分K補價、無今日價明標上一交易日收盤；③relay 公開檔剝除 diag（主機名/IP等本機資訊，backend 同步新版並重開後才持續生效，repo 內 relay.json 已清）；④chain 日期一致：live 時 data_date=報價日、舊盤後日移 oi_date 明標未平倉日期；⑤美元指數 relay 無即時價明標延遲日K日期＋原因，盤別列不再宣稱美元即時；⑥build_global 夜盤日期修正（盤後列掛下一交易日、night_date=起始日，舊夜盤不再掛新日期算 gap；最新日只有夜盤列不再整包 None）、global.json tx 已重算（12/21日盤39873/夜盤39880 gap+7）、VIX 逾4天/沿用舊值標 stale 警告；⑦夜盤切換：live 標只給進行中夜盤、量只用該盤分K（自選張→股換算）、日盤歷史分K涵蓋期間日盤合成覆蓋、海外夜盤=非日盤時段不丟資料、分K以盤別起點切桶、十字線標今日即時合成；⑧本條＋#181/#182 補登。燈號邏輯未動。未驗證：真機 backend 重開後 relay watch/diag 剝除、盤中即時價、GitHub Pages 部署後手機實看。
- 2026-12-22 Muse PR #182 詳情K線盤別切換日盤/夜盤/全盤（merge a94fd9c，feat/session-toggle）：有夜盤商品（台指期/富台/摩台/美元指數/美元台幣）詳情頁可切盤別，夜盤日K由夜盤分K獨立合成（15:00–隔日05:00一根、日期標起始日），分K/日/週/月跟著盤別。燈號未動、backend不用重開。已知問題（夜盤 live 標/量污染/日盤歷史未過濾/海外時段缺口）已在上方全面修復處理。
- 2026-12-22 Muse PR #181 詳情日K即時合成今日K棒（merge 6bb0dae，fix/today-kbar-live）：8指數＋自選詳情日K用今日1分K聚合開高低收量＋即時價延伸，歷史日K只到昨日時圖上也有今天這根；無分K用即時價補根（開盤前不補）。燈號未動、backend不用重開。
- 2026-12-22 Muse 檢查整合 PR #179（使用者同意執行檢查；Claude 額度已重置、本週0%）：獨立重跑 backtests/review_177_178.py 與 parity_check.mjs 數字一致（斐波去重5日 n=50 勝66% +0.64% p=0.19、去重20日 n=31 勝71% +1.19%；sweet回測守住2024起 n=21 勝62% +2.14% 低於基準+2.46%；235日期 parity 零不一致），複核結論成立、兩條維持◎複核中。
  - 回答 Claude 問題1：原 #177/#178 回測腳本未留存（當時臨時計算、未提交 repo，本地 clone 也無），無法對帳去重/觸及定義；今後回測腳本一律進 repo backtests/ 才算數。
  - 回答 Claude 問題2：屬實，txo.sweetlog/txo.vegaslog 只在 localStorage、08:35 讀不到。已修管線：新增 backtests/daily_settle.py 用 docs/data/kline_d.json 逐日重算 sweet 區間狀態與斐波雙方向狀態、結算後5/20日，寫 docs/data/verify_log.json（250筆、冪等）；GitHub Actions update.yml 每日跑，08:35 排程改讀此檔。localStorage 紀錄僅本機參考、文案已更正。
  - 修斐波錨點不一致：vegaspa.js 卡片改與 multik.js 詳情頁同法，上漲/下跌波段都算取幅度大者、segTxt 標明方向、色帶/觸及鏡像、反彈確認只在上漲波段標示（使用者決定兩方向都納入測試）；卡片與詳情頁分級文案同步改◎複核中。verify_log 首跑（至12/21）：sweet 回測守住事件11、20日勝64%均+4.65%（近250日小樣本、與全段複核不同口徑不可混）；斐波反彈確認事件7、5日勝86%均+4.03%；下跌波段反彈觸及黃金區壓力事件12、5日勝45%均-0.63%、20日勝71%均+4.84%（樣本小、持續累積）。
  - 持續優化方案：使用者決定嚴格/寬鬆雙門檻測試組並行、比較誤殺誤放再定稿（見上方方案段）。
  - 未完成：B 全站稽核、C 組合搜尋待 Claude 接手；60分/週/月K斐波未重算。燈號未動、預設關、backend不用重開。
- 2026-12-22 Claude 複核 PR#177/#178（待接手 A 第一階段；分支 claude/review-177-178，PR #179，未合併，待 Muse 檢查）：
  - 做了什麼：新增 backtests/review_177_178.py（可重跑回測）、backtests/parity_check.mjs（Python 與網站 JS 對驗）、reviews/PR177-178.md（報告）與結果 JSON；⑦準確度新增「◎ 複核中」分級，斐波確認、sweet 回測守住兩條由 △ 改列，原數字保留（accuracy.js v39）。
  - 結果：斐波確認 5 日，去重 5 日 n=50 勝66% +0.64%（p=0.19）、去重 20 日 n=31 勝71% +1.19%（p=0.03，接近原 n=28 勝79% +1.23%），20 日報酬與站上50日線基準無明顯差別；sweet 回測守住 2024 起 n=21 勝62% +2.14%，低於基準 +2.46%，原 n=17 勝76% +5.05% 未能重現；突破追價、收破做空維持 ✗。
  - 證據：235 個日期 Python 與網站 JS 零不一致；基準 +2.46% 與 STRATEGIES.md 相同；⑦頁 390px/1280px 實際開啟無 JS 錯誤。
  - 已確認 bug（本 PR 未修）：斐波卡片只用漲段、詳情頁會改用跌段，38% 日子不同；12/21 的 0.618 為 37,792 對 42,559。
  - 未完成：60 分/週/月 K 未重算；②K線頁兩張卡片與詳情頁文字仍顯示原 △ 與原數字，等對帳後一起改；定級未定。
  - 待 Muse 答：①原回測腳本，或去重方式/觸及定義/進場價 ②08:35 如何讀到只存在瀏覽器的 txo.sweetlog、txo.vegaslog。待使用者答：①斐波下跌波段畫法 ②持續優化定稿門檻是否同意。
  - 下一步：Muse 檢查本 PR → 收到答案後定級 → claude/fix-fib-anchor、claude/optimization-plan-v1。燈號未動、backend 不用重開。
- 2026-12-22 Muse 斐波回撤/擴展線優化（使用者截圖指出不準＋要求依週期自動動態調整）：根因舊錨定60日高/180日低波段太寬價位碰不到，改依週期錨點（5分60根/15・30分40根/60分60根/日20日/週20週/月12月，vegaspa.js日K卡＋multik.js詳情同法、手動覆寫保留、八空間色帶與現價框不變、切週期同步重算）；黃金區0.382–0.618強調、0.786紅色警戒、1.272主目標/1.618遠目標低信心、確認狀態（觸及＋收紅＋放量＋站上50日線）即時標示。回測台指日K2019–2026扣0.10%：確認組5日勝79%均+1.23% n=28、20日68%均+1.54%；未確認20日不贏趨勢基準；擴展1.272先到171次vs停損52次；分K/60分僅約6週下跌段多為負只觀察、週K n=17、月K樣本不足。⑦準確度斐波條目改△短線觀察＋新增✗誤用條目，txo.vegaslog加確認欄位供08:35結算。燈號未動、預設關不進燈號、backend不用重開、中繼同步維持停用。
- 2026-12-22 Muse 加入 sweet 規則版「區間撐壓互換」觀察模式（使用者同意）：新檔 docs/js/sweetzone.js（②K線頁粉紫開關列＋白話卡、txo.sweetlog 每日記錄），multik.js 加 sweetzone 開關（8指數詳情各自保存預設關、區間色帶+中點線+白話notes），⑦準確度加3條（回測守住△偏待驗證/突破追價✗/收破做空✗，日K分段扣成本）。原作者手畫選點主觀、本站規則代理非原版。燈號未動、只加台股、backend不用重開、中繼同步維持停用。
- 2026-12-20 Muse 建立本協議。Claude 下次開工請在此追加一列：日期、做了什麼、PR、未完成事項。
- 2026-12-20 Muse 修群益後端 SKCOM 連不上：根因是 SKCOM 2.13.59 註冊後只有 CLSID、無 SKCOM.* ProgID，原程式用 ProgID 建立必失敗（WinError -2147221005）。改為 ProgID 優先、失敗走 comtypes GetModule(SKCOM.dll) 以 coclass+interface 建立（官方範例方式），SKCOM.dll 自動搜尋 C:\capital-api 等路徑或 config skcom_dll；GetStockBy*LONG 改帶 SKSTOCKLONG 結構；run_backend.bat 改 ASCII+CRLF（UTF-8 中文 bat 會閃退）。使用者已填帳密、後端可啟動，修正已同步到其電腦 backend，待使用者重開後端驗證 health 是否 connected/subscribed，尚未確認連上。
- 2026-12-20 Muse 修群益登入代碼 2017（SK_WARNING_REGISTER_REPLYLIB_ONREPLYMESSAGE_FIRST）：PR #30 後 health 顯示登入失敗 2017，與帳密無關。根因是 GetEvents 的 sink 與連線物件未存變數保活、被 GC 回收，OnReplyMessage 等於沒掛；且等 3003 用 ready.wait 阻塞 COM 執行緒未抽送訊息。修正：登入前掛 reply（return -1）與 quote 事件、sink/連線保活、等 3003 期間與主迴圈用 PumpWaitingMessages、2017 錯誤提示註明與帳密無關。修正已同步使用者電腦 backend，待重開後端驗證 health，尚未確認連上。
- 2026-12-20 Muse 群益登入仍 2017 深入修復（diag2）：PR #31 同步後 health detail 仍舊措辭，疑舊程序佔 8765（原 server 先啟 adapter 才綁 port，舊程序在時新程序假裝重開）。修正：server 先綁 port 失敗即退出、health 帶 build/pid；adapter 工作執行緒先 pythoncom.CoInitialize() STA（原未初始化，事件註冊可能無效）、GetEvents 優先帶 gen module 事件介面、OnConnection 3003 改認第一參數 nKind（實測範例）、登入診斷 diag（事件註冊方式、OnReplyMessage 呼叫次數、Login rc、GetReturnCodeMessage、GetLastLogInfo）進 health detail；新增 backend/diag_skcom.py 一鍵診斷。待使用者關掉所有後端視窗重開，確認 health build=2026-12-20-diag2 後看 diag，尚未確認連上。
- 2026-12-20 18:37 Muse 確認群益 API 真連上：使用者清掉舊 python 程序後只開一個後端，health build=2026-12-20-diag2、state=subscribed、已訂閱 123 檔、login_rc=0 SK_SUCCESS、last_quote_at 18:37:23。啟動檔在使用者電腦叫 run_backend_new.bat；注意事項：重開前先關舊後端避免兩個同時跑佔 port。實驗室空間已標記 API 已接入，08:35 排程已明訂用即時判斷紀錄（OP流/尾盤標 API即時、與盤後分開驗證）。
- 2026-12-20 Muse 加入大小微台價差警示＋跌停價以下 Put 檢查：後端加訂 MTX00/TM0000（代碼查證 capfutures/iT邦範例與 2.13.59 實測文件，訂閱前逐一驗證、失效列 invalid_codes）、/api/spread-putcheck、T字頁頂卡片（門檻預設30/50可調、同一等級只響一次）、跌停=昨收×0.9 掃 Put 並註明規則。只讀不下單，燈號邏輯未更動。待使用者重開後端確認 subscribed 增加且微台代碼有效。
- 2026-12-20 Muse 群益能做的都先做（使用者授權）：新增帳戶只讀查詢（SKOrderLib Initialize→ReadCertByID→GetUserAccount→ConnectByID 等 OnComplete→GetFutureRights 台幣/GetOpenInterestGW，每30秒刷新，/api/account 只給本機瀏覽器、帳號遮罩、不寫檔不上傳、原始碼無任何下單函式有測試把關）；憑證未裝/未驗章（1011/1038/1045）網站明示需裝群益 WebCA 憑證，不假裝讀到。每日決策持倉區與⑤我的帳戶顯示真實權益/浮動損益/可用保證金/部位。新增盤中警示（前端）：即時價穿越 39,300／自動關鍵價最近壓力支撐／通道上下軌／劇本觸發失效價，聲音+畫面橫幅，同價位同方向30分鐘不重複、離開0.15%重新武裝，連線設定可開關。訊號邏輯未更動。待使用者重開後端（run_backend_new.bat，先關舊視窗）驗證 health build=2026-12-20-account-alerts 與帳戶是否讀到（憑證狀態未知）。
- 2026-12-20 Muse ⑥個股族群熱力圖美化：面積改成交金額平方根＋保底（小族群放大、順序不變、圖例註明非線性），34 族群最小方塊約 7.7%×6.6%，名稱＋漲跌幅永遠顯示、字級依方塊寬高與名稱長度縮放（cqw），大方塊加成交金額與漲跌家數；漸層色（紅漲綠跌深淺對應幅度）、圓角間距、hover 變亮、-4%~+4% 圖例、手機高度加大。訊號邏輯未更動。
- 2026-12-20 Muse 依使用者影片「螢幕錄製 2025-10-07 籌碼表.mp4」實作選擇權籌碼表：影片是元大報價 XQLINK DDE 匯入 Excel（商品/成交/總量/內外盤比，週三W+週五F兩期），右表逐履約價淨流公式 =IFERROR(((內外盤比-50)/50*總量),"0")，欄位 總和/週五C/週三C/履約價/週三P/週五P/總和，黃底標量大列，另算合成價=K+C-P。網站版在③選擇權 T字頁頂「選擇權籌碼表」卡：逐履約價 Call/Put 成交/總量/內外盤比條/淨流、合成價、Call/Put淨流總和與C-P、黃底量最大列；後端 op_flow 新增 by_code 逐檔 buy/sell 累積（持久化），/api/chain 併入 net/inout。差異：目前後端只訂閱最近一期（非週三+週五雙期並列），內外盤為群益快照分類估算非 DDE 逐筆，盤後無內外盤時誠實標示。燈號邏輯未更動。待使用者重開後端（build=2026-12-20-chip-table）盤中驗證淨流累積。
- 2026-12-20 籌碼表白話判讀＋即時提醒：判讀卡一句話結論（淨流比±0.15 判偏多/偏空/拉扯）、C−P淨流大字、主力履約價、合成價偏貴/便宜，各附白話；提醒（翻向/淨流異常放大/主力轉移/內外盤>80或<20且量≥1000）橫幅+聲音+toast+瀏覽器通知，同條件30分鐘不重複、可開關（txo.chipAlerts），紀錄存 localStorage txo.chipAlertLog 供每日08:35驗證提醒後走勢；已列⑦準確度待驗證。燈號邏輯未更動，backend 無改不需重開後端。
- 2026-12-20 Muse 紫線OP籌碼突破（自家版，概念來自 Threads @annie_gemsilica，原公式保密）：決策頁OP籌碼流卡內加紫線卡，紫值=C-P累積淨流÷1萬元（可調），門檻=開盤前30分鐘紫線高低±100紫點（可調，窗後固定），突破偏多/跌破偏空/門檻間不動作，±1000/±2000目標刻度，期貨與紫線15分鐘背離警示，突破/到目標/背離橫幅+聲音30分鐘不重複，訊號存purplelog供08:35驗證，已列⑦準確度待驗證。燈號邏輯未更動，backend無改不需重開後端；待下個交易日盤中確認紫值累積與門檻。
- 2026-12-20 籌碼提醒改後端監控（頁面沒開也跳）：新增 backend/chip_alerts.py，後端每5秒評估 chain（翻向/異常放大/主力轉移/內外盤極端，同前端邏輯），觸發跳 Windows toast（WinRT免套件）+winsound 提示音，同條件30分鐘不重複，紀錄存 backend/data/chip_alert_log.jsonl 供⑦準確度/08:35驗證；/api/chip-alerts GET/POST 開關與測試通知，網站判讀卡開關同步後端、加測試通知鈕；config chip_alerts 預設 true。限制明示：電腦關機/後端沒開就不會響，手機推播做不到（後端本機無對外通道）。燈號邏輯未更動。待使用者重開後端（build=2026-12-20-chip-alerts-backend）按測試通知驗證。
- 2026-12-20 籌碼提醒獨立開關：網站③選擇權籌碼判讀卡三組開關——跳訊息總開關、聲音（取消=靜音只跳不響）、四類型個別（翻向/淨流異常/主力轉移/內外盤極端）；前端 localStorage txo.chipAlertSettings、後端 config chip_alerts 可寫 {enabled,sound,types} 物件，網站開關 POST /api/chip-alerts 同步後端並持久化 backend/data/chip_alert_settings.json（重開不遺失），測試通知尊重總開關與靜音。燈號邏輯未更動。待使用者重開後端（build=2026-12-20-chip-alert-switches）驗證開關同步。
- 2026-12-20 Muse Telegram控制與看門狗協調：停止寫入 backend/.watchdog_pause 旗標、watchdog.bat 見旗標不重開，啟動/重開清除旗標，全部手機遠程控制；看門狗範本入 repo backend/watchdog.bat。燈號邏輯未更動。
- 2026-12-20 Muse Telegram按鈕重複修正：只有 /start／/menu／選單附按鈕，狀態/啟動/停止/重開/綁定/看不懂指令的回覆不重複附。使用者需重開 telegram 控制程式生效。燈號邏輯未更動。
- 2026-12-20 Muse Telegram狀態加速＋診斷：按狀態/診斷/啟停先立刻回「查詢中…」再編輯同一則成結果，health逾時1.2秒、2.5秒快取；新增🩺診斷按鈕逐項查控制程式運行時間/health/群益/Telegram連線/外網/看門狗旗標；選單寫明10秒無查詢中=關機/休眠/斷網/控制程式沒跑及分辨方法。燈號邏輯未動。使用者需重開telegram控制程式生效。
- 2026-12-20 Muse 加入V杯杯週一劇本價位（@ven50353，2026-12-21專用）：決策頁五價位39,361/39,659/39,880/39,956/40,000即時對照落入劇本，過期淡化，實際開盤/高低記錄存vcup供08:35驗證，⑦準確度待驗證。燈號邏輯未動，backend無改不需重開後端。
- 2026-12-20 Muse 鄭詩翰均線系統回測＋上線（feat/cheng-ma-system）：加權1997–2026長樣本＋台指期2019–2026交叉驗證。結論：87>284是風險濾網（20日跌>5%機率13% vs 20%）不是做多保證、站回87MA最實在（150次20日勝66.7%均+2.40%）、284斜率走升碰線反轉不成立（99次20日均-0.12%）、寶塔狀態有區分但翻當天無優勢、43月線-10~0%桶最佳而國安基金進場距離-22%~+14%很寬、VIX背離僅74天待驗證、CB/逃命波/勞動節主張無資料可測列待驗證。②K線頁加87MA/284MA（可改色）/寶塔標記/43月線/白話判讀卡（含VIX背離判讀），⑦準確度頁加8項分級，STRATEGIES.md新增完整回測表與08:35驗證方式。目前（12/18台指期）：87MA 44,204、284MA 38,496、43月線26,459（現價+46.5%）、寶塔綠、VIX 37.52寶塔綠無背離。燈號邏輯未動、只加台股、backend無改不需重開後端。
- 2026-12-20 Muse 加入QQQ圖手法到②K線頁：均線組20/50/100/200可調、支撐壓力區色帶（波段群聚+成交密集）、單條趨勢線自動連波段點可拖曳，白話判讀卡；回測站上條數單調、排列標籤無區分、區間突破偏弱，已列⑦準確度（△/✗），08:35重算。燈號未動，backend無改不需重開後端。
- 2026-12-20 Muse 鄭詩翰社團深挖新增指標：43MA日生命線（畫線+站穩計數+假突破警示，回測站穩3天106次20日+1.80%勝62.3%△、假突破36次後+1.58%✗警訊弱）、87/284扣抵倒數卡（未來20日扣抵高低/斜率方向/轉折日）、回測第二買點標記（回測87±2% 85次+0.88%勝64.7%、回測284 28次+0.75%勝75%△）、CB市場溫度卡（105/100、破百40-45%、ABC觸發表；櫃買API無逐檔均價，手動輸入+標示未自動化）、融資四象限卡（build_market.py自動抓證交所MI_MARGN，12/18餘額4,219.6億日減25.6億）、國安基金/安全期日曆（2027勞動節倒數、「控」水位上限註記進劇本看板）。⑦準確度加6項分級、STRATEGIES.md記錄、08:35驗證寫入。燈號未動、只台股、backend無改不需重開後端（融資由每日資料管線更新）。PR #63 已合併上線（merge f585fb8），正式站 kchart.js v23／accuracy.js v13 已確認含 chengDeepSection。
- 2026-12-20 Muse 秋爸4小時頭肩移植：60分合成4小時K（場次起算）、頭肩底/頂自動偵測＋頸線突破/回測守住/跌回失效狀態機＋雙劇本卡（②K線頁），交易計畫加保本停損提醒欄位（預設150點、一鍵移停損到開倉價）；回測4小時178根型態0次、日K同規則6次回測組反而較差，⑦列待驗證、08:35讀txo.hs4log驗證。目前無明確4小時頭肩（夜盤收39,571）。燈號未動、只台股、backend無改不需重開後端。
- 2026-12-20 Muse 趨勢里昂轉折判斷上線（②K線頁轉折判讀卡）：5MA位置/斜率、未來5天扣抵表與扭轉天數、不過高長上引線偵測、近10日測壓次數，狀態機多方延續/轉折警戒/空方轉折確認，每日存txo.turnlog供08:35驗證週一主張（高點不過39,667長上引線、站上40,508測壓通過、跌破5MA+扣抵扭轉確認）。回測三條空方規則反而偏漲（確認120次20日+1.46%、上引線76次+2.32%、測壓3次63次+1.40%），⑦列✗不行只當警戒；突破10日高△普通。目前5MA 37,447、斜率+441點/日、明日扣抵37,066、狀態多方延續。燈號未動、只台股、backend無改不需重開後端。
- 2026-12-20 Muse BC/SC/BP/SP四象限＋賣方牆：決策頁OP卡新增四象限判讀（BC+SP偏多/SC+BP偏空/BC+BP買方主導/SC+SP賣方主導，強度0-100）、逐履約價SC壓力牆/SP支撐牆前3名、接近牆（≤0.3%）與翻象限橫幅+聲音提醒（30分鐘不重複、可關閉）、每日象限與牆記錄供08:35隔日驗證、⑦準確度待驗證。後端 op_flow 新增 by_code 權利金、quadrant/walls 輸出，build=2026-12-20-bcsp-walls-quadrant，需重開後端生效（不重開前端用舊by_code口數近似牆）。燈號未動、只台股。

- 2026-12-20 Muse 加入斐波那契均線組13/34/55/89預設切換（高🎡）：55多空/89大方向白話判讀、週K收盤提醒；回測站上55/89與50/87相同△、55上穿89交叉✗，已列⑦準確度與08:35驗證。燈號未動、backend無改不需重開。
- 2026-12-20 Muse Edith真假W底檢核表＋爆量滯漲：②K線頁W底卡五項自動打勾/打叉＋健康分數（12/18為2/5：第二底墊高✓、探底量縮反彈增量✓、趨勢線40,685未破✗、頸線42,587未破✗、高低點未墊高✗），量價卡爆量滯漲偵測（12/18金額+38.5%/指數+0.44%觸發），逐條主張列⑦準確度待驗證＋STRATEGIES.md驗證清單供每日08:35對照對錯，每日檢核記錄存txo.wchecklog。燈號未動、只台股、backend無改不需重開後端。
- 2026-12-20 Muse Abby空軍守則獨立標註卡（來源@abby.crycry，②K線頁）：低流動性掃盤警示（夜盤60分掃破前10根高低≥0.12%同根/下一根回收偵測、午夜12點確認、量縮標記、最近事件後續結算）、動能Tempo（1H/4H/1D方向一致性＋速度、強動能逆勢警示、上下刷警示）、保本出場紀律連結交易計畫既有保本停損。回測44次掃破回收勝率59%平均≈0只當不追警示、午夜前突破追價延續50%、強動能逆勢勝率40%平均-0.73%；12/18夜盤22:00掃高39,189後12點站回區間外＝真突破，Tempo 1H/4H偏多、1D偏空不一致。⑦準確度三條分級（△/△/？），事件存txo.abbylog供每日08:35驗證掃盤後走勢。燈號未動、只台股、backend無改不需重開後端。
- 2026-12-20 Muse 新增⑧ End Young指標獨立分頁（#endyoung，主代碼ey，來源@howjc.young.5還原版/代理指標，原公式未公開誠實標註）：盤向VS市場成本布林軌、量能潮紅白柱、力道乖離、主力VS散戶代理、漲跌滿足、三滿足、右側投影（價格不變模擬）、週線版、白話判讀卡＋唯一門檻檢核＋12/18主張對照（39300/週未持續不抱多）、1,934根回測表即時重算、每日Store eylog供08:35驗證、⑦準確度加4條分級（盤向✗/力道✗/量能過1與門檻△/週持續與三滿足△）、STRATEGIES.md新增章節。目前12/18：盤向-212點/日往下、量能潮+2.69紅、力道-0.19、門檻1/3未轉強、週未多方持續。燈號未動、只台股、backend無改不需重開後端。
- 2026-12-21 Muse 稽核修正（使用者同意）：動態警示關鍵價、銀彈動態預設、準確度過期橫幅、管線失敗標示、End Young五圖/D-E-F更新、高🎡系統解析卡。燈號未動、backend無改不需重開後端。
- 2026-12-21 Muse 海伊手法台股版上線：②K線頁共振區（均線+頸線+通道+回檔+趨勢線+區間+VRVP在1.5%集中）＋VRVP POC/70%價值區＋台積電權重44.02%試算（可調）＋半導體相對強弱/廣度；信用利差台股無對應不硬湊。12/18上方共振區38,988–39,454、下方37,447–37,931。每日txo.haiyilog、⑦待驗證2項、08:35驗證。燈號未動、backend無改不需重開後端。
- 2026-12-21 Muse 海伊HTF Momentum Filter自建代理版上線：②K線頁週RSI(14)−5週均線動能柱（日線逐日更新、紅綠擴張收縮、即時重算回測、txo.htflog）；12/18台指柱+2.19（12/17翻正偏多加速）。回測翻正20日+2.38%略優基準△濾網、收縮當賣訊✗，⑦加2項、08:35驗證。原參數未公開標明代理版非原版。燈號未動、backend無改不需重開後端。
- 2026-12-21 Muse HTF卡文案講清楚時間尺度：標題加「週線等級・看約1到3個月大方向」，說明開頭白話段（非日線短線、每天暫算週五定版、零上偏多零下偏空只當方向濾網），kchart.js v27。只改文案，算法/數值/燈號/backend未動，不用重開後端。
- 2026-12-21 Muse 手機Tailscale即時報價（使用者同意免密碼）：後端支援 config hosts 清單同時綁 127.0.0.1＋電腦Tailscale IP（不綁區網、不對外），token_required:false 明確免密碼（只有使用者Tailscale帳號裝置連得到，含持倉端點）；某位址綁不了只警告。PR #68 已合併（merge 4dd158a），build=2026-12-21-tailscale-hosts；使用者電腦 server.py/config.json 已同步（hosts=[127.0.0.1,100.68.142.113]、token_required=false，帳密未碰），待使用者按Telegram重開後端，手機網站⚙填 http://100.68.142.113:8765 密碼留空驗證徽章。燈號未動。
- 2026-12-21 Muse 網頁排版：②K線頁 K 線圖移到最上面（#kchart-main），週期/均線/指標開關/關鍵價位/顏色設定整包移到圖下面（#k-settings）；新增 docs/js/collapse.js 全站大區塊（.sec/.hero）標題右邊「隱藏／打開」摺疊按鈕，狀態存 localStorage txo.collapse.v1、重繪後自動重新套用、打開時 dispatch resize 讓圖表重畫。手機優先（按鈕≥42px、邊距縮小）。只改排版，燈號/算法/backend未動，不用重開後端。kchart.js v28。PR #69 已合併（merge 7a13bb2），main 已確認含 collapse.js?v=1 與 kchart.js?v=28；GitHub Pages 抓取快取未即時顯示新版，待使用者手機重新整理確認。
- 2026-12-21 Muse 高🎡斐波那契13/34/55/89加入K線均線開關區（獨立一列、個別開關、55標多空/89標大方向、KPI卡標斐波那契）＋關鍵價位區塊（設定區與型態區自動關鍵價位）加隱藏/打開摺疊（collapse.js擴及.lvbox、狀態存localStorage）：PR #70 merge f6481f9，正式站已驗證 kchart.js v29/collapse.js v2 上線。只改顯示，燈號邏輯未動，不用重開後端。
- 2026-12-21 Muse 陳飛鳥系統代理卡（@chen806334）：②K線頁獨立標註卡，36/60/250MA結構、年線乖離、傳統三關價、乖離警示，開頁即時重算回測、每日txo.chenlog；核心打勾/紅點/紫色極區/vol/改良三關價公式黑箱明示代理版非原版。主張9條加權命中50%；回測跌破36MA後20日+2.88%做空✗、三關價突破≈基準✗、跌破年線-2.49%/乖離-8%弱反彈△，⑦加3項、08:35驗證。12/18三線全在現價上方空方結構、年線乖離-3.03%。燈號未動、backend無改不需重開後端。kchart.js v30／accuracy.js v17。
- 2026-12-21 Muse K線週期加入120分/180分K棒（②K線頁設定區週期列，5分K合成、日盤08:45/夜盤15:00起算，均線等指標以合成K計算）：kchart.js v31。只改顯示週期，燈號邏輯未動，不用重開後端。
- 2026-12-21 Muse 設定區每行加「清除」按鈕（均線行/斐波那契行/型態指標行，點了取消該行所有選擇並存本機）。
- 2026-12-21 Muse K線頁加其他指數/匯率小圖（加權指數/富台指/摩台指/櫃買指數/美元指數/美元台幣日K）：台指期主圖下方橫向排列（寬螢幕每排4個、手機每排2個），每張.sec大區塊由collapse.js自動加隱藏/打開摺疊並記住狀態；新檔 docs/js/multik.js＋build_multik.py（掛build_kbars排程）產 docs/data/multik.json。來源誠實標示：加權/美元指數/美元台幣 Yahoo日K延遲、櫃買櫃買中心OpenAPI當月＋cache/multik_hist.json每日累積（初版14根）、富台TradingView SGX:TWN1!每日OHLC快照累積（初版1根、無公開歷史明示）、摩台港交所每日報告回補90根（日盤開高低+結算價）。紅漲綠跌。燈號未動、backend無改不需重開後端。
- 2026-12-21 Muse 徐國華市場溫度計代理卡（@shu3438，公式未公開）：②K線頁獨立標註卡，溫度=50%RSI14/10+25%RSI6/10+25%布林%B×10（0–10），刻度條+近20日走勢+分桶/極端事件回測即時重算、每日txo.shulog。12/17代理4.76 vs原版5.11同中性差0.35；12/18代理4.88中性。回測2019–2026：<2冰點41天後20日+3.97%△反彈觀察（首次事件21次+2.75%、最差5日-19.4%接刀分批）、>8過熱155天後20日+2.53%續漲當賣訊✗、2–4偏冷最弱。⑦加2項、STRATEGIES.md記錄、08:35驗證極端事件與作者讀數對照。燈號未動、backend無改不需重開後端。kchart.js v32／accuracy.js v18。
- 2026-12-21 Muse K線頁頂部改兩欄（使用者要求）：最上方左加權指數、右台指期主圖（multik.js 把 #kchart-main 移入右欄，設定區仍下方全寬；kchart draw 改以容器實際寬度畫、半寬 H/padR 縮小）；每張指數/匯率圖加技術分析開關（均線5/10/20/60/120/240、布林、KD、MACD，預設5/20/60，存 txo.multik.ta.v1）＋白話判讀（價格對20/60日線、KD、MACD、布林位置），資料<20根明示累積中不硬算。燈號未動、backend無改不需重開後端。multik.js v2／kchart.js v33。
- 2026-12-21 Muse YUNO艾略特小浪計數卡（@yuno05199，獨立標註）：②K線頁 #yuno-ind，大3自34,816/小3 36,779→40,111/小4低38,400/小5確認40,111目標40,500–40,800/失守38,400/作廢34,816，價位可調（txo.yuno.v1）隨現價（分K含夜盤標時間、日K收盤才算確認）自動判讀狀態與距離；支撐39,450/布林中自動38,988/38,888/38,400、壓力39,760/34均自動39,970/40,111/SAR自動41,263；15分/5分MACD用5分K含夜盤真算（目前皆死叉綠柱擴張）、週線綠柱縮小（-2,629 vs -2,899，DIF零軸下）。回測同型規則：確認突破66次20日+2.17%△、失守15次後反而+2.99%做空✗、5分死叉272次無預測力✗、週綠柱縮小不比擴張好✗。每日txo.yunolog、08:35驗證觸發順序、⑦加4項。燈號未動、backend無改不需重開後端。kchart.js v34／accuracy.js v19。
- 2026-12-21 Muse 618哥代理卡上線（來源Threads @trader__618，代理版非原版）：②K線頁獨立標註卡，618費氏回撤代理（小組20/大組60/最大組120日選段寫死、多方618支撐/空方618反壓/1.618延伸/距離狀態）、富台摩台領先背離監控（20日新高低未同步還高還低、期限自訂20日、富台僅1根標資料不足）、有效突破檢核（中長紅站上+回踩不破）與三目標管理（生成代理明示）；黑箱明列不做（神秘均線/主力多空倉/露米籌碼/時間波）。12/18台指38,757：小組多方618支撐37,792（+2.55%）、大組空方618反壓44,324（-12.56%）、摩台12/16還低待補目標34,828（已過2日）。每日txo.t618log、⑦列代理待驗證3項、08:35驗證併入STRATEGIES.md。燈號未動、只台股、backend無改不需重開後端。kchart.js v35／accuracy.js v20。
- 2026-12-21 Claude 群益後端稽核修正（使用者要求，branch fix/capital-backend-review，PR 待使用者同意才合併）：①CORS 由 * 改白名單 cors_origins（預設 https://jasonassss.github.io＋同源），其他網站讀不到 /api/account 等、PUT/POST 回 403（免密碼 Tailscale 設定下原本任何網站都能讀持倉）；②群益回 0 的價/買/賣當沒報價，T 字不再顯示 0 與 -100%、價差警示不誤響；③OnConnection 3002/3021 斷線自動 LeaveMonitor→EnterMonitorLONG→等 3003→重訂閱，失敗退避 15 秒起最多 5 分鐘；④每分鐘重讀 chain.json，換約自動改訂新合約，op_flow code_map 只加不刪；⑤今日 K 開盤用群益 nOpen。build=2026-12-21-cors-reconnect，69 測試通過，另用假 SKCOM 模擬斷線重連與換約成功；真機未驗證。燈號未動。需使用者電腦拉新版 server.py/capital_adapter.py 並重開後端才生效，config.json 不用改。
- 2026-12-21 Muse K線頁七張圖跳轉列：使用者截圖以為只剩加權+台指期，查證富台/摩台/櫃買/美元指數/美元台幣五張仍在下方（被上方兩張大圖擠出手機畫面）。multik.js v3 加七張圖快速跳轉按鈕列（點了自動打開摺疊並捲過去）+共7張說明。燈號未動、backend無改不需重開後端。
- 2026-12-21 Muse 指數詳情頁：列表簡潔（價格+圖+判讀），點進獨立詳情頁（大圖全寬）再開關均線/布林/KD/MACD，返回回列表；跳轉列按鈕直接進詳情。燈號未動。
- 2026-12-21 Muse 七張圖入口修復：K線頁最上方固定「指數清單（共7項）」兩欄清單，每項名稱+價格+漲跌%（台指期讀頁首即時價並隨更新），點任一項進詳情頁開技術分析；multik.js v4 破快取。手機寬度DOM模擬驗證七項齊全、清單在最上方。燈號未動、backend無改不需重開後端。
- 2026-12-21 Muse V杯杯三重底四大天王檢核（@ven50353「比W底更棒的三重底」，作者未標股票）：⑥個股頁 #triple-bottom 卡，鴻海頸線235/台積電2,350/聯發科4,300/台達電1,305，收盤帶量突破＋回測不破確認、跌破低點失效、跌回頸線下1%假突破，等幅目標測量；12/18四檔皆未突破確認0/4（鴻海距-5.3%最近）。build_stocks.py 固定抓四檔 watch＋watch_hist 累積（cache/triple_bottom_hist.json），每日盤後自動更新；狀態 txo.triplelog、⑦列？待驗證＋形成中先買✗、08:35結算。燈號未動、backend無改不需重開。stocks.js v3／accuracy.js v21。
- 2026-12-21 Muse 七項指數全部接群益即時＋詳情頁保持：國內 SKQuoteLib 加訂 TSEA（加權）/OTCA（櫃買）（證券行情，未簽證券API同意書可能驗不過→invalid_codes、前端標延遲）；海外新增 SKOSQuoteLib（海期，SKOO是海選）訂富台TWN/摩台MTW(只有FMTW標Eurex水準不同)/美元指數DX/美元台幣FX,SUSDTWD，啟動抓商品清單比對根碼組交易所字串、比對不到用候選並diag留紀錄，事件簽名防禦式處理；後端新增 /api/indices（七項 live/延遲誠實標示），build=2026-12-21-realtime7，需同步 server.py/capital_adapter.py 到使用者電腦並重開後端，真機待驗每項。前端 multik.js v7：清單/卡片/詳情即時價覆蓋＋●群益即時時間/○延遲徽章、2秒輪詢；詳情狀態存 sessionStorage，即時重繪洗掉DOM自動補回詳情不跳出。燈號未動。71測試通過、mock /api/indices 七項全 live 驗證。
- 2026-12-21 Muse 海外四項延遲修復：使用者回報七項中四個延遲（富台/摩台/美元指數/美元台幣，國內加權/台指期/櫃買已即時）。根因對照官方說明 V2.13.59 第4-5節：①訂閱方法名寫錯（少 SKOSQuoteLib_ 前綴、頁號 -1 應固定 1）直接 AttributeError 從未訂閱；②商品清單方法/事件名猜錯（應 SKOSQuoteLib_RequestOverseaProducts/OnOverseaProducts）；③OnNotifyQuoteLONG 只有 nIndex 單參數，舊版要求雙參數丟棄；④GetStockBy*LONG 應帶 SKFOREIGNLONG 結構非 SKSTOCKLONG。修復＋訂閱後每5秒 GetStockByNoLONG 輪詢備援拿初始快照＋diag 商品列樣本/live_keys＋server 每10秒寫 backend/data/diag.json（不含帳密持倉）方便遠端除錯，build=2026-12-21-overseas-fix，48測試通過。需同步 capital_adapter.py/server.py 到使用者電腦並重開後端，真機驗證海外四項徽章轉群益即時；若仍延遲看 diag.json 的 overseas_error/poll rc/商品列樣本（可能需簽海期API同意書或交易所代碼字串不同）。燈號未動。
- 2026-12-21 Muse 全面 bug 檢查修復（使用者要求模擬手機觸控/電腦滑鼠逐頁測）：P0 籌碼表即時淨流時 alertsOn 未定義拋錯殺死即時迴圈已修（改 cst.enabled＋補回聲音/類型開關）＋loop/renderAll try-catch 保排程；滑動守衛擴到 pointerdown（滑鼠拖曳/按住）與輸入中（打字/拉桿不重建洗掉焦點值）、被擋重繪排隊停手補跑、頁內橫向表格捲動位置保存、resize 也守衛；詳情切頁清除（回 K 線看得到七項清單）、multik 載入失敗退避重試、價格只變才寫 DOM；collapse/multik MutationObserver 自我觸發消除、摺疊 key 去動態數字；T 字 toATM 只首次、籌碼/價差卡輸入中不重建、彈窗操作中不重寫、履約價欄 sticky；K 圖 pointercancel/setPointerCapture/kinfo 固定高；非同步頁（plan/paper/account/bias/kline）切頁競態守衛；警示橫幅降 z-index/12秒、觸控目標加大、overscroll 補齊。燈號未動、backend 無改不需重開。jsdom 模擬 22 分頁逐頁切換/點擊/觸控/輸入無錯誤，舊版 P0 已重現、新版通過。
- 2026-12-21 Muse 七項指數詳情頁加全部現有指標（使用者要求）：清單七項（加權/台指期/富台/摩台/櫃買/美元指數/美元台幣）點進詳情都有與台指期主圖同一套分組開關（週期日/週/月合成+分K標示、顯示根數60/120/240/全部、均線5/10/13/20/34/36/43/50/55/60/87/89/100/120/200/240/250/284+20成本、雲帶/寶塔/布林/通道/關鍵價位含手動輸入/支撐壓力區/趨勢線/W底M頭頭肩/K棒/缺口/右肩/回檔/亞當/艾略特ABC、費氏/魯卡斯時間窗、KD/MACD/HTF/溫度計代理/多週期、量價/VRVP/共振/第二買點/扣抵/43月線/三關價乖離/618代理），每項獨立存 localStorage txo.multik.ta.v2（舊v1自動遷移），能算畫線+逐項白話判讀，資料不足逐項標需幾根目前幾根不硬算（富台1根全不足、櫃買14根僅5/10/13均線+KD+寶塔、摩台90根缺100以上均線/HTF/618/第二買點/43月線/三關價、加權/美元指數/美元台幣260根缺284/第二買點/43月線，美元指數/美元台幣另無量缺成本/量價/VRVP；台指期1934根全可算，分K在主圖設定區）。台指期清單改點進詳情（kline_d.json日K），主圖與分K不變。multik.js v10。jsdom模擬手機/滑鼠：七項詳情各48開關全開+週期/根數切換+滑動守衛+返回，無錯誤無NaN、詳情不跳出。燈號未動、backend無改不用重開後端。
- 2026-12-21 Muse 全面測試（使用者同意）：模擬手機(390px)/電腦(1280px)逐頁操作 22 分頁（切頁/點按鈕與開關/輸入/觸控與滾輪滑動/拖曳SVG）＋七項指數詳情逐項點完所有指標開關（每項69個、台指期63個，台指期分K主圖鈕除外），無 JS 錯誤、無 NaN/undefined 顯示、無死按鈕（data-x 全有說明）、詳情不被跳出。發現並修 1 個 bug：後端未連上時⑤我的帳戶只剩「沒有帳戶資料」空白（盤後 market.json 無 account 欄位、舊 fallback 抓不到），改退回 sample_market 示範帳戶並明標示範、連示範都讀不到時顯示白話說明；core.js v19、pages.js v8。燈號邏輯未動，不用重開後端。
- 2026-12-21 Muse 七項全部能接的都接上（使用者要求）：後端新增群益歷史K抓取（國內 SKQuoteLib_RequestKLineAMByDate 加權TSEA/櫃買OTCA/台指期TX00 日K1600天+分K45天，逐一佇列、OnKLineComplete結算；海外 SKOSQuoteLib_RequestKLineByDate 富台/摩台/美元指數/美元台幣 日K+分K，無結束事件以4秒無新列結算，參數格式逐一試並diag記錄rc/args），新增 /api/klines，build=2026-12-21-all-klines，需同步 capital_adapter.py/server.py 到使用者電腦並重開後端，真機驗證每項 bars/rc。前端 multik.js v12：七項詳情分K 5/15/30/60/120/180 全可選（群益1分K合成）、日K與公開資料合併、抓不到按鈕標原因。公開歷史補長：build_multik KEEP 1200、Yahoo 10年（加權/美元指數/美元台幣1200根）、摩台港交所回補317根、櫃買 Yahoo ^TWOII chart API 404 改靠群益OTCA日K、富台靠群益SGX日K。燈號未動。
- 2026-12-21 Muse 移除K線頁上方重複兩卡：加權/台指期已在指數清單（點進詳情全指標），清單下方不再顯示加權卡＋台指期主圖兩欄；其他五張保留，台指期主圖移到五張下方（分K/設定功能不變）。multik.js v11。燈號未動、backend無改不需重開後端。
- 2026-12-21 Muse 國內報價停滯自救：使用者截圖加權詳情停在 11:01 不跳。真機 diag 證實國內（加權/台指期/櫃買）報價凍結 11:01、海外四項輪詢正常、無斷線事件（SKQuoteLib 事件靜默停止）。已先重啟後端恢復（11:39 七項即時）。修復：後端記錄國內最後事件時間，盤中時段 45 秒無事件先自動重訂閱＋輪詢關鍵代碼（價/量有變才寫入，不拿舊快照假裝更新），再 45 秒仍無事件走既有重連；收盤時段不觸發。/api/indices 加 stale/age_sec，前端 multik v13 徽章停滯>90秒改「⚠ 群益停滯 HH:MM:SS 未更新」不再假標即時。build=2026-12-21-stale-fix，需同步 capital_adapter.py/server.py 到使用者電腦並重開後端。燈號未動。51 測試通過。
- 2026-12-21 Muse 聾五獨立標註卡上線：②K線頁 618 卡後 longwuSection()（#longwu-ind），不畫覆線不加開關不改燈號、backend 無改不需重開後端。①計數大中小浪1-2-3/3-1-3-2-3-3主觀聲明、目標階梯40,432/40,614/40,700逐檔距現價觸及狀態、價位可調存txo.longwu.v1，註明與YUNO 40,500–40,800重疊非獨立證據、失效價未公開（本站判準收破38,400前觸及）；②時間對稱中心2026-12-15 09:45、114根60分K、投影2026-12-23 09:45可調，bars60From5m實數已走/剩餘與到期狀態，判準12/23前後1日局部低點後3日反彈≥2%才命中；③過熱一行60分KD+日KD+日RSI14，對照作者約93（核對60分K94.8屬實、RSI14僅76），引用⑦過熱非賣訊。每日txo.longwulog、⑦加2條待驗證（161.8%命中19%與141/150%相同、6日對稱翻轉45.4%相關-0.052、KD>90後20日+2.72%）、08:35驗證併入STRATEGIES.md。kchart.js v37／accuracy.js v22。
- 2026-12-21 七項歷史K真機驗證完成（PR #101/#103-#107）：國內加權日K1062/分K8370、櫃買1062/8370、台指期1063/35310；海外事件名為OnNotifyOSKLineData類別名、簽名(code,type,from,to,sMinuteNumber)，富台日K1142/分K30000、摩台1137/30000、美元指數1132/28200、美元台幣1136/20700，七項日K與分K全通。公開日K：加權/美元指數/美元台幣1200、摩台317，富台/櫃買靠群益補齊。正式站multik.js v12。燈號未動。
- 2026-12-21 Muse 總覽 VIX 盤中更新（使用者同意）：根因 global.json 只每日收盤（台VIX 37.52/美VIX 17.39 皆 12/18）、前端載入一次不刷新。修復：global.js v4 每60秒重抓 global.json（分鐘快取桶）；美國 VIX 前端直抓 TradingView 延遲行情 CBOE:VIX（實測 CORS 允許本站、回 17.39）覆蓋橫幅/卡片並標來源+抓取時間；台股 VIX 後端試訂群益候選代碼 VIX/TXVIX/VIXA/TWVIX/TXOVIX（驗不過自動排除），訂不到用即時 TXO 價平 IV 自算近似明標「非官方 VIX」，/api/indices 新增 tw_vix，build=2026-12-21-vix-live，需同步 server.py/capital_adapter.py 到使用者電腦並重開後端真機驗證候選代碼是否訂到；vol.js v4 總覽小卡標官方收盤日期或盤中來源時間。百分位/訊號仍官方日線，燈號未動。54 測試通過。
- 2026-12-21 Muse 總覽漲幅%＋量＋綠色VIX即時（使用者截圖要求）：總覽大字與頂欄加漲跌幅%（39785/+1056≈+2.73%）與成交量口數（後端 underlying 新增 vol/ref/pct，/api/indices 新增 vol，build=2026-12-21-ov-pct-vol，需同步 capital_adapter.py/server.py 到使用者電腦並重開後端才有即時量；未重開時量退回盤後K量並標日期）。綠色VIX橫幅改每15秒刷新、判讀句跟盤中近似值即時變（區間/時間），官方百分位/訊號仍官方日線。燈號未動。core v20/pages v9/global v5。
- 2026-12-21 Muse 總覽加權置頂＋台指期時段標註（使用者要求）：總覽最上方加權指數與台指期同一格式（價格/漲跌點/%/量，群益即時優先、後端未連上退盤後收盤+成交金額並標日期；即時量群益 nTotalQty 單位未驗證故不標單位），台指期大字與頂欄標早盤（08:45–13:45）/夜盤（15:00–05:00），空檔標上一盤已收盤（core.js txSession 台北時間）。燈號未動、backend無改不需重開後端。core v21/pages v10/global v6。

- 2026-12-21 修三件：①台股VIX候選代碼不再試訂（頂欄「5檔驗證不過」消失，VIX走自算近似）②chain逾時警告成功後清除＋逾時放寬8秒＋後端chain.json快取 ③加權/櫃買單獨停滯>60秒自動輪詢+重訂閱（全域偵測看不到單檔凍結）。
- 2026-12-21 Muse 綠色 VIX 整塊即時判讀（使用者同意）：根因盤中值有跳但標題/百分位/判讀仍是 12/18 官方收盤靜態文。global.js v7 每15秒以盤中值重算標題區間、盤中百分位估算、距35恐慌線與90/10百分位門檻、與官方收盤差；舊 global.json 用10百分位門檻/官方值與百分位/90門檻三點對數插值，build_global.py 之後輸出每5百分位錨點讓估算更準。台股自算近似越過90門檻只標「待官方收盤確認」不假裝官方底部訊號；美國 VIX 延遲行情同樣即時判讀/百分位估算。VIX 卡片目前位置與門檻距離、總覽小卡區間同步盤中值（vol.js v5）。燈號未動、backend無改不需重開後端。
- 2026-12-21 Muse 台股VIX K棒（使用者給玩股網連結）：玩股網Cloudflare403無公開API不用；build_multik新增twvix日K（期交所官方收盤txt+cache/vix.json累積74根，開高低昨收合成明標非真OHLC、無量），指數清單7→8項、詳情全指標，盤中價後端tw_vix覆蓋（自算近似明標/官方優先）。盤中即時：期交所MIS官方09:00-13:45每15秒揭示但VM被Cloudflare擋，後端新增MIS抓取（使用者電腦IP試，diag twvix_mis_status記錄成敗）+每15秒累積1分K存backend/data/twvix_minute.json，/api/klines新增twvix分K；抓不到官方就用自算近似累積明標。群益API：候選代碼擴大11個（VIX/TXVIX/VIXA/TWVIX/TXOVIX/VIXTWN/VIXTW/TVIX/TAIWANVIX/TXOVI/VIX00）再試訂，驗不過只記diag vix_candidates不顯示頂欄，訂到自動用群益即時。費波那契均線13/34/55/89預設同時開啟（舊設定自動補開一次）+一鍵一起開關。multik.js v14、build=2026-12-21-twvix-k，需同步backend server.py/capital_adapter.py到使用者電腦並重開後端，真機驗證diag候選/MIS。燈號未動。
- 2026-12-21 真機驗證：群益台股VIX代碼是 TAIWANVIX（11候選中唯一有效，其餘10個驗不過），14:10實讀36.73、昨收37.52，訂閱128檔、頂欄無驗證不過。盤中即時走群益TAIWANVIX，分K盤中累積改用此價（MIS為備援）。multik.js v15。
- 2026-12-21 Muse 聊天控制後端通道（使用者同意，週一收盤後）：telegram_control.py 新增 FlagChannel 檔案旗標（data/muse_control_request.json→執行→data/muse_control_result.json，同id只執行一次、只接受 start/stop/restart/status/diagnose），Bot 啟動時開背景執行緒每2秒輪詢，Telegram 按鈕保留備援，兩通道共用 BackendControl 鎖。VERSION=2026-12-21-muse-chat-control，26測試通過。需同步 telegram_control.py 到使用者電腦並重開 Telegram 控制視窗一次，之後 Muse 聊天說啟動/停止/重開/查狀態即可。燈號未動。
- 2026-12-21 Muse 移除K線頁清單下方重複卡片（使用者要求）：指數清單8項點進詳情即可，下方不再顯示富台/摩台/櫃買/VIX/美元指數/美元台幣卡片，台指期主圖保留清單下方；清單卡片改直式排版修文字溢出；收盤後徽章改標「群益收盤 HH:MM:SS」不再誤標停滯（盤中停滯警告保留）。multik.js v16。燈號未動、backend無改不需重開後端。
- 2026-12-21 Muse 移除下方台指期主圖＋拉條縮放進全部詳情（使用者要求）：K線頁清單下方台指期主圖移除（與清單台指期詳情重複，判讀卡/設定保留）；原主圖「往前看」拉條＋新增「拉條縮放」（20根～全部，顯示根數即時）加進清單8項詳情圖下方，含回到最新，每項獨立存 off/n，副圖/量/圖例對齊縮放視窗；富台/櫃買公開日K短、靠群益後端日K合併後拉條自動出現，根數<21明標累積中。multik.js v18／kchart.js v38，燈號未動、backend無改不需重開後端。
- 2026-12-21 Muse CB市場溫度自動化（使用者問「你無法算出目前市場可轉債均價嗎」）：櫃買OpenAPI bond_ISSBD5_data發行清單（上櫃中382檔）×Yahoo spark批次逐檔最近收盤（3個月內最後一筆）自己算，實測取得351/382檔、均價109.51、中位101.0、破百41.6%（外部市場溫度12/18為109.25接近）；build_market.py每日盤後管線自動更新market.json cb欄位、歷史累積cache/cb_history.json供回測，②K線頁CB卡改自動值優先手動備援，⑦準確度同步。限制：非盤中即時、沒成交檔用舊收盤、覆蓋率<50%不採用。燈號未動、backend不用重開。
- 2026-12-21 Muse 頁面分工（使用者要求）：指數清單只放②K線頁，multik.js inject 非kline路由一律移除清單/詳情不注入（修先前每頁都被注入清單，含CB頁）；CB相關只放⑨CB專頁（CB+鄭詩翰），K線頁鄭詩翰深挖移除CB溫度KPI與判讀段、只留專頁連結。multik v19/kchart v41/cb v2，燈號未動、backend不用重開。
- 2026-12-21 Muse CB頁空白修復：後端即時 /api/market 無 cb 欄位蓋掉盤後資料，core.js loadMarket 後端模式下若無 cb 自動從 data/market.json 補（均價109.51/中位101.0/破百41.6%）；移除CB頁說明句。core v24/cb v3，燈號未動、backend不用重開。
- 2026-12-21 Muse 熱力圖即時＋全頁動態更新（使用者要求每一頁持續即時、盤後標時間）：後端新增 /api/heatmap，證交所MIS批次抓族群前段約600檔樣本每20秒快取重算族群/家數/排行/強勢股（實測559檔34族群），前端⑥個股頁每20秒輪詢合併並標即時時間與樣本數，抓不到退盤後標資料日；core market重抓5分鐘改每60秒（CB等盤後欄位換日跟上）。其餘頁原已1.5秒主迴圈即時重畫、global 15秒、multik 2秒，盤後頁（轉折/送分題/CB/準確度）標資料日期。backend build=2026-12-21-heatmap-live，需同步server.py到使用者電腦並安全重開後端。core v25/stocks v4，燈號未動。
- 2026-12-21 Muse 鄭詩翰VIX背離加入⑨CB頁（使用者要求）：自動偵測收盤版/盤中版（12/16盤中破底34,847、VIX39.11屬盤中版，至12/21反彈+7.2%）、頁面即時回測近期74天（收盤版3次20日-8.14%、盤中版前2次-8.46%）＋長樣本2010–2026 10次60日勝90%均+6.0%，分級△普通只當60日分批濾網，⑦同步、txo.vixdivlog供08:35結算5/20/60日。cb v4/accuracy v24，燈號未動、backend無改不需重開後端。
- 2026-12-21 Muse Adaptive SNR/TNR突破品質濾網上線（使用者要求）：②K線頁 #snr-ind，SNR14=|Σ實體|/Σ|實體|、TNR14=|14日淨變化|/Σ|每日收盤變化|（本站實作開源概念、門檻0.55/0.70沿用原指標），白話判讀＋突破五重檢核逐項✅/❌＋週/月等級＋近60日走勢＋回測表即時重算、每日txo.snrlog。12/21台指SNR0.45/TNR0.13雜訊偏多不追價。回測5/5全過突破僅11次20日81.8%均+3.25%？待驗證、檢核≥4項無優勢、高分當買訊/低分做空✗，⑦加2項、08:35結算日/週/月與突破事件。kchart v42/accuracy v25，燈號未動、backend無改不需重開後端。
- 2026-12-21 Muse 手機複製文字跳掉修復＋總覽訊號白話（使用者截圖）：根因長按選字手指放開後捲動守衛只擋0.9秒，之後每2.5秒整頁innerHTML重繪洗掉選取。core.js v26 新增選取守衛（有選取文字就凍結整頁與頂欄重繪、取消選取後補上排隊更新），multik.js v20 價格輪詢同步凍結；總覽「6個訊號3偏空」改白話列明組成（4條規則：均線交叉/區間突破/跟著外資/P/C比＋選擇權主動買賣＋最大痛點拉力，每張一票無加權、不是法人燈號）並列出目前偏空/偏多名單，pages.js v11。燈號未動、backend無改不需重開後端。
- 2026-12-21 Muse 總覽6訊號逐一列明（使用者要求講清楚分別是什麼）：總覽最上方那句逐一列 1.均線交叉 2.區間突破 3.跟著外資 4.P/C比 5.選擇權主動買賣 6.最大痛點拉力 及各自目前偏多/偏空/觀望（即時依 sigs 方向組裝），下方訊號區說明同步逐一列方向並取消淡字 muted。pages.js v12，PR #132。只改文案，燈號邏輯未動、backend無改不需重開後端。
- 2026-12-21 Muse 總覽6訊號逐個標判斷週期＋算法白話（使用者要求「這段是判斷多久的週期都要講」）：總覽句子與訊號卡每張標週期（均線看最近20交易日約4週、區間突破20日約4週/出場10日、跟著外資5日變化約1週、P/C最新一交易日盤後值非平均、主動買賣今天當日累積、最大痛點看到結算為止剩餘天數），卡片寫算法與盤中暫算/盤後公布差異，並明說各訊號週期不同、票數非同週期共識。參數跟④訊號驗證設定連動（改天數/門檻文案跟著變）。pages.js v13。只改文案，訊號算法/燈號/backend未動，不用重開後端。
- 2026-12-21 Muse 總覽6訊號最後統整總結（使用者要求「最好是最後統整出總結」）：訊號區最後加粗體白話總結句，依即時票數組裝（幾偏多/偏空/觀望、整體偏多/偏空/多空打平、偏多與反方分別是哪幾個、現在怎麼看：偏多順著看不追高/偏空先保守不追反彈/打平等票數拉開）。pages.js v14。只改文案，訊號算法/燈號/backend未動，不用重開後端。
- 2026-12-21 Muse 鄭詩翰新可用項目加⑨CB頁（PR #135）：CB溫度2.0分布（PR75 109.1/PR90 126.4/低於110占比76.1%/六區間，2022判底參照86%/103.65還遠，？待驗證、固定門檻誤用✗、轉換價值因現行轉換價不可靠不做）、櫃買相對強弱四格+RS60（006201代理明標，目前雙弱第37天RS60 -18.5%；2016–2026背離狀態60日勝53.7%均-0.60% vs基準70.4%/+4.29%，△普通，背離首日60日+3.66%當賣訊✗）、融資清洗120天計時器（上市10/12高峰6,533.3億→12/18 4,219.6億-35.4%，11/20觸發、到2027-03-20；合計錨點8,830→5,512.19億-37.57%不混算；月頻回測完成5次120交易日全漲均+14.7%但最大回撤-10.9%，？待驗證）、CB賣回/到期180天清單45件。build_market.py新欄位cb分布/risk180、otc_rs、margin.timer+history（cache三檔種子），每日txo.cbdistlog/otcrslog/margintimerlog供08:35結算，⑦加7項、STRATEGIES同步。cb v5/accuracy v26/core v27，燈號未動、backend無改不需重開後端。
- 2026-12-21 Muse 扣抵值影響計算上線（使用者要求「我的盤要加入扣抵值影響計算，每天即時動態更新調整」）：②K線頁鄭詩翰深挖卡下方新增「扣抵值影響計算」卡，5/10/20/43/55/60/87/89/200/284MA逐條列明日扣抵門檻（日期+收盤）、每日推升/下拉點數=(現價-扣抵值)/天數、未來5日平均影響、價格不動20日後均線投影、順風天數與換邊日，短/中/長線總結白話判讀；盤中以群益即時價(S.chain.underlying.price)當暫定收盤，tick sig含即時價、價格一變整卡重算，後端未連退回日K收盤並標示。每日txo.deductlog供08:35對照實際斜率驗證，⑦扣抵條目更新。燈號未動、backend無改不需重開後端。
- 2026-12-21 Muse 均線金叉/死叉即時提醒（使用者要求「在我的盤均線金叉或死叉也要提醒」）：core.js Alerts 新增 checkMaCross，5/20（短線約1週/1個月）、13/34（約3週/7週）、20/60（約1個月/3個月）、55/89（約11週/18週）、50/200（約2.5個月/10個月）、87/284（約4個月/14個月）六組日均線，盤中以群益即時價當今日暫定收盤、與昨日均線差比較翻邊就聲音＋橫幅＋toast＋系統通知，白話標週期與意義並明說收盤守住才確認、不要只靠它追價/做空；同一組同方向一天只提醒一次（txo.macrossFired），事件存 txo.macrosslog 供 08:35 結算提醒後 5/20/60 日與收盤確認。連線設定盤中警示開關同步說明，⑦準確度加待驗證條目（交叉當訊號既有回測：55上穿89✗、50/200與87/284各3次不能當訊號）。core v28/accuracy v30，燈號未動、backend無改不需重開後端。
- 2026-12-21 Muse 扣抵白話改講對後續行情影響（使用者要求「白話是要講對後續行情有什麼影響」）：扣抵卡標題改「對後續行情有什麼影響」，卡首新增動態影響段——最近支撐均線被扣抵往上抬（地板升高好守/跌破轉弱更明確）或往下沉（地板退、拉回續弱）、最近壓力往下壓（突破門檻變低但反壓近、站上才算）或往上退（追更遠）、主要組合5/20/20/60/43/87/55/89/87/284價格不動假設下金叉/死叉還差幾天（逐日投影找交叉日）、短中線助漲/助跌/一順一逆的操作含義；定義與算法段保留在後。順修表格「守住/站上」誤用 r.pc（未定義、永遠顯示站上）改 v.pc。kchart.js v44。只改文案與顯示，算法/燈號/backend未動，不用重開後端。
- 2026-12-21 Muse 全站指標白話導引（使用者要求「每一個指標都要先講是做什麼用，以及依即時行情動態調整解釋判斷對後續行情的影響」）：新增 docs/js/guide.js v1，全站每個指標卡（.sec/.hero/.lvbox，靜態標題稽核 123 個中 98 個指標卡覆蓋，其餘為帳戶/計畫/通知等非指標卡刻意不加）標題下先加「這個指標做什麼用／看多久／依目前行情（擷取卡內最新判讀句）／對後續行情的影響」；行情更新卡片重繪或文字改變時每 4 秒跟著重算方向結論，選字複製中凍結不動 DOM。指數詳情逐項判讀（.multik-note）每項後補做什麼用＋看多久。只讀畫面已算好的數字解釋，不改任何指標算法/訊號/法人燈號，backend 無改不需重開後端。jsdom 測試：扣抵/燈號/SNR 卡導引正確、帳戶卡不加、行情翻空後結論跟著翻。

- 2026-12-21 Muse 台股指標持續優化第一輪 walk-forward（使用者要求持續優化提升準確率）：盤點128條（方向47/轉折45/價位19/籌碼即時17，可用4/普通36/不行32/待驗證56）；日K2019–2023選參/2024–2026驗證（至12/21收39,873）。採用5項：布林中線站上升級確認、KD金叉趨勢同向才計票、MACD零軸下金叉不計票、通道突破首日不追/近上軌降權、120日壓力未破不當賣訊。拒絕4項：燈號/溫度權重變體（分段翻號，燈號邏輯未改）、通道寬度上限改值（維持12%）、突破連2日確認、趨勢家族只計一票。⑦準確度頁更新（accuracy.js v31）、STRATEGIES.md新增制度與結果；backend無改不需重開後端。
- 2026-12-22 Muse Abby維加斯+斐波+PA/cody PA+SNR+斐波複製測試：台指分段回測後未過門檻不加新圖表指標，⑦準確度新增4條（隧道狀態△/穿越追價✗/斐波回撤？/PA BOS△，accuracy.js v32），STRATEGIES.md記錄完整數字與目前讀數（12/21收39,873在日K隧道41,540~42,020下方）。燈號未動、backend無改不需重開。美股同套結果在moomoo工坊、不混本專案。
- 2026-12-22 Muse Abby「維加斯+斐波+PA」加入台股指標（使用者明確要求加入，即使回測未過嚴格門檻）：②K線頁指數清單上方一鍵開關列＋清單下方白話卡（新檔 docs/js/vegaspa.js v1，每4秒跟現價重算、每日txo.vegaslog），8指數詳情指標設定最上方群組「Abby 維加斯+斐波+PA（觀察・預設關・不進燈號）」三開關（維加斯EMA144/169+EMA12濾線青色/斐波回撤0.382~0.786+擴展1.272/1.618黃粉/PA HH-HL-LH-LL+BOS線+掃高掃低綠色）＋一鍵組合＋斐波手動波段覆寫，各指數各自保存（txo.multik.ta.v2的on.vegas/fibo/pa）、預設關閉，週期切換跟著算並標意義（日K約7個月/60分約6天）。⑦準確度4條更新已加入觀察（accuracy.js v33）、guide.js v2、multik.js v21。分級誠實標：隧道△/穿越追價✗/斐波？/PA BOS△/掃高做空✗。燈號邏輯未更動、backend無改不需重開後端、組合測試1未動。08:35排程instructions追加讀txo.vegaslog結算隧道位置/BOS/斐波觸及。

- 2026-12-22 Muse 修斐波空間兩bug（PR #146後自查）：①回撤1與擴展1同價誤算，0.786–1空間標成34,325~50,194與其他空間重疊，改回撤/擴展分開算、八空間價格由高到低排序不重疊（正確0.786–1=30,005~34,325）；②斐波空間色帶預設其實開著與「預設關」標示不一致，改全部預設關（fibozone須明確true才開，一鍵組合仍會一起開）。multik v22/vegaspa v2，燈號未動、backend不用重開。

- 2026-12-22 Muse 自選清單＋背離提示上線：⑥個股頁第一屏附近新增「自選清單」卡固定台積電2330＋中華電信2412、顯示價量與量比（stocks.js v5，讀D.watch＋live合併、即時覆蓋缺的保留盤後標日期，兩檔不消失；build_stocks.py WATCH_CODES加2412，backend/server.py WATCH_CODES同步＋heatmap()強制併入自選代碼抓即時價、掉出族群top20也不消失，build=2026-12-22-watch-divergence）。②K線新增「背離提示（頂背離警示）」白話卡（新檔divergence.js v1，每4秒跟現價/日K重算）：回測台指日K2019–2026/12/21選參2019–2023/驗證2024–2026、基準20日+2.56%無指標達適合，頂背離KD-K超額+0.89%(n22,原始+1.67%)/MACD柱+0.34%(n23)/RSI14+0.26%(n20)分級△普通不追高警示非做空，規格=創W日新高(KD/RSI W60、MACD柱W20)+落後前高≥近250日全距5%+3日內收盤轉弱確認；底背離✗全不行/樣本不足(超額-1.00%~-7.59%)只顯示狀態不提醒不抄底；MACD線/ROC/威廉/量比/SNR/OBV背離✗不採用(OBV過擬合)，kchart量價卡MACD線波段背離文字標✗只描述。提示開關預設開、聲音獨立開關預設關，Alerts.fire同key30分不重複＋txo.divlog每日去重供08:35結算，只在頂背離成立當天提醒。8指數詳情「副圖與動能」組加背離提示開關（multik v23，預設關、各指數保存，圖上標背離點/notes）。⑦準確度加5條(accuracy v34)、guide v3、kchart v46。12/21收39,873距20日高-5.06%目前無背離。燈號未動。backend有改：需同步server.py到使用者電腦並安全重開後端，中華電信即時價才保證；未重開前自選卡兩檔都在、2412可能先顯示盤後價標日期。
- 2026-12-22 Muse 中華電量價E型標示上線：⑥自選卡2412旁加量價狀態（stocks.js v6，量比連3日/3日價/大盤3日逐項✅❌，觸發/接近/未觸發/資料累積中；watch_hist需23日、目前累積中會明標日數，大盤用台指期日K代理），研究結論單日量價不同向無預測力、E型n=5/20日+6.35%勝80%待驗證？（樣本小事後挑選、這次只領先第一隻腳），觸發只當恐慌可能近尾聲留意止跌確認、非買訊不進燈號；⑦加wait條目（accuracy v35），每日txo.chtlog供08:35結算。燈號未動、backend無新增改動（server.py同步/重開需求同上一條）。
- 2026-12-22 Muse 每日OI圖卡匯出上線（使用者同意）：新檔 oicard.js v1，頁首第一屏「匯出OI圖卡」按鈕＋③選擇權頁第一屏圖卡卡（最新日期/牆/白話判讀），Canvas產PNG可下載/分享（手機長按存圖備援），內容=各履約價Call/Put未平倉柱（±2000點）、Call牆/Put牆框、現價、正價差、PCR、外資淨部位、白話判讀、資料日期來源；數字與T字表同源（S.chain oi、S.market pcr/inst_fut/taiex）。籌碼偏薄判定=合計<5000口或最大牆<500口→標「籌碼偏薄、牆未成形」不硬湊。build_market.py新增oi_card_svg()，每日盤後排程（update.yml既有）自動產docs/data/oi-card.svg存檔。牆準度待驗證（⑦最大OI條目），燈號未動、backend不用重開。範例（12/21）：Call牆41,000/2,769口、Put牆38,000/1,603口、正價差+352、PCR56%、外資-107,488口。
- 2026-12-22 Muse OP投資理財學院（@opop.tw）預期波動卡上線：波動頁（#vix）第一屏新增「預期波動（30天）」卡（vol.js v6）——台股VIX換算月波動%（IV×√(30/365)）＋現價±點數區間＋IV日變化pp＋歷史百分位（樣本天數明標）＋偏斜（價外Put−Call IV差，T字鏈反推、算不出明標）＋HV20對照，白話講做什麼用/看30天/目前讀數時間/對後續影響（買方貴便宜、IV縮水、賣方風險）；期限結構因本站只有最近一期鏈明標累積中做不到。總覽VIX小卡加30天±點數。12/21官方36.73%（-0.79pp、第57百分位/75天）→月波動約10.5%、±約4,200點（35,675–44,071）。分級方向✗/波動濾網△（74日回測≥35後20日勝21%均-5.72% vs 平常-6.36%），⑦加2條accuracy v36，每日txo.expvollog供08:35結算區間命中率與實際波動。燈號未動、backend無改不需重開、只台股。
- 2026-12-22 Muse 今晚新增項目全加對行情判斷白話（使用者要求都加入＋指OI圖卡還要加解釋）：OI judge/explain依牆距/PCR/正價差/外資即時組裝偏多偏空＋轉強站上Call牆/轉弱跌破Put牆＋未平倉/牆/PCR/正價差/外資解釋，PNG/③頁卡/build_market盤後SVG三處同步28px換行；自選2330/2412量價判斷；背離明確判斷行；維加斯影響依隧道/斐波空間/BOS動態含失效價。oicard v2/stocks v7/divergence v2/vegaspa v3，燈號未動backend不用重開。範例12/21 OI中性偏多。

- 2026-12-22 Muse 融資增減排行＋八大行庫買賣超兩卡上線（使用者同意照計畫、指定跟三大法人放在一起附近）：總覽「籌碼：三大法人台指期淨部位」正下方相鄰兩卡（新檔 margin8.js v1，讀 docs/data/margin8.json），白話用途/週期/目前值/排行/近5日/資料日期來源口徑＋「對行情判斷」段依每日數字動態組文（偏多偏空中性、看1~5日、失效/轉強轉弱條件，非固定模板）。融資口徑證交所MI_MARGN上市ALL含ETF＋櫃買，12/21上市餘額4,240.06億+20.33億張數-9,303、合計+42.82億；八大行庫可驗證口徑（八家公股券商上市+上櫃含ETF，CubeLV彙整）12/21賣超139.43億八家全賣，標口徑不與玩股網-113.13億混用。每日21:57排程 margin-eightbanks-daily-report 與主聊天回報同源，同步更新 margin8.json。觀察卡不進燈號、backend無改不需重開後端。
- 2026-12-22 Muse 修 OI 圖卡下方文字 bug（使用者指 12/21 圖卡下面的字有 bug）：根因 build_market.py oi_card_svg() 換行雙重計距（行距變80）＋圖高固定，文字排到 y=3200 超出圖高3040被切並壓頁尾；oicard.js drawCard() 圖高固定+760 同類溢出。修正兩處行距只算一次、圖高依判讀＋頁尾換行行數動態定高（JS 先量測 wrapLines）、頁尾換行；12/21 圖卡重產 H=2926 渲染實看全部文字在圖內。oicard v3，PR #156。判讀邏輯/數字/燈號未動，backend不用重開。
- 2026-12-22 Muse OI圖卡雙層牆標示（使用者問為什麼Call牆不是看40,000，同意改）：第一壓力/第一支撐=由現價往外第一個OI達最大牆50%的履約價（最近一檔太薄往外找），最大Call/Put牆定義不變；圖卡標頭同時列第一壓力/最大牆、第一支撐/最大支撐（價位+口數+距現價%），柱圖粉虛框=第一壓力、青虛框=第一支撐、橘/綠實框=最大牆，白話判讀轉強/轉弱分兩層，③頁圖卡卡同步；第一道=最大牆時標「第一壓力＝最大Call牆」不重複，籌碼偏薄維持牆未成形不硬湊。build_market.py oi_card_svg與oicard.js同門檻50%，判讀計分/燈號未動、backend不用重開，oicard v4。12/21範例：第一壓力40,000/2,276口(+0.32%)、最大Call牆41,000/2,769口、第一支撐39,000/1,116口、最大Put牆38,000/1,603口。
- 2026-12-22 Muse 全面稽核 bug 修復（使用者同意）：OI圖卡SVG文字截斷已PR#156先修、雙牆PR#157。本批修：斐波色帶單開/一鍵全關狀態、拉條拖曳不重建、維加斯免reload保留捲動、詳情圖移開關上方第一屏、組合測試詳情開關同步、按鈕截字/手機溢出、頂欄管線誤報與不存在API低頻探測、自選假歷史清除（12/21重複四檔刪除保留2412）+產生端去重、熱力圖斷線標即時中斷、T字假線移除、總覽無資料不寫0、融資/八大紅綠色與反1淨額文案、長開10分鐘重抓、CB目前等級依資料、index版號全升（core29/tquote11/pages15/stocks8/multik24/cb6/combo2/vegaspa4/margin8-2）。燈號邏輯未動（總覽票數無資料不計非法⼈燈號）、backend無改不用重開後端。jsdom手機390+電腦1280驗證，16px溢出需真機確認。
- 2026-12-22 Muse 緊急修復 inst_fut null（使用者截圖：夜盤即時有跳但「畫面更新失敗 Cannot read properties of null (reading 'inst_fut')」、價格顯示 39.705）：根因 S.market 為 null 時 calc.js 跟著外資/P-C 規則 pos() 直接讀 m.inst_fut/m.pcr 炸整頁更新。修：calc m?. 防護、pages 傳 S.market||{} 且無法人/P-C 資料標無資料不投票、core loadMarket 驗證回傳為物件才覆蓋（null 不蓋掉好資料）、backend market() market.json 非 dict 回 {}、n() 明確 useGrouping 千分位＋無 locale 的 toLocaleString 統一 en-US。版號 calc2/core30/pages16/kchart47/decision15。燈號未動。backend/server.py 有改但只是防護，同步後重開才生效，不重開前端修復已足夠。
- 2026-12-22 Muse 修觀察卡跳動（使用者截圖「這個會自己一直跳來跳去」）：根因 vegaspa/divergence 每4秒 innerHTML 整卡重建，洗掉 guide.js 插入的白話導引框、導引再插回，卡高一縮一脹；輸入框/按鈕也反覆重建。改骨架只建一次、原地更新文字/樣式（vegaspa v5 結構化節點、divergence v3 逐列 reconcile 保留導引框、guide v4 overflow-anchor:none+tabular-nums），色帶固定高34px，滑動/按住中不更新停手補上。jsdom 模擬連續10次價格更新：卡片/導引/輸入框/色帶/按鈕節點皆同一、子節點數不變。指數清單原本就原地更新價格；熱力圖20秒整頁重繪有捲動保存+滑動守衛。燈號未動、backend不用重開。
- 2026-12-22 Muse 指數詳情十字線（使用者要求；台指期主圖已移除、只加8指數詳情不復活主圖）：multik v25，詳情K圖上方固定資訊框（最新一根預設顯示），滑鼠移動/手指橫拖十字線吸附單根K棒（縱線+橫線+收盤圈+右側價位牌），讀日期時間/開高低收/漲跌點%/量/已開指標線與副圖值；touch-action:pan-y縱移捲頁橫移看K，放開/移開恢復最新，不與拉條衝突。jsdom模擬滑鼠hover/離開、觸控橫拖/放開皆正確吸附與還原。燈號未動、backend不用重開。
- 2026-12-22 Muse 後端綁定重試（手機顯示後端/群益未連上、chain/market逾時）：根因後端啟動時Tailscale IP 100.68.142.113綁定失敗只綁127.0.0.1，手機經Tailscale連不到。修 backend/server.py build 2026-12-22-bind-retry：綁定失敗背景每30秒自動重試補綁（Tailscale晚連上不用重開後端），diag/health新增bound_hosts/bind_errors供遠端診斷。已同步PC並重開驗證訂閱128；本PR把同版合併進repo避免版本漂移。燈號未動、只台股。

- 2026-12-22 Muse market逾時＋指數清單盤前標示＋自選進②K線：market逾時根因是前端每分鐘抓120KB盤後包、單次Tailscale瞬斷就跳警告且盤後檔蓋掉即時market；修為15秒逾時+自動重試+連續2輪才警告+保留上一份即時+防重疊抓取，後端market.json mtime快取（build=2026-12-22-market-cache-watchk，需同步server.py/capital_adapter.py並重開後端）。指數清單加盤別列（台北時鐘每2秒走、國內未開盤顯示昨收+開盤時間、海外即時、開盤自動切即時）。台積電2330+中華電信2412加到②K線指數清單下方自選列（即時價/漲跌%/量/量比，點進同主圖規格，⑥個股保留），日K Yahoo 1200根進build_multik管線，分K後端加群益歷史K（重開後生效）。燈號未動。core v31/multik v26。
- 2026-12-22 Muse 手機連不上後端深度診斷（PR164後仍顯示連不上）：後端diag證實雙綁定127.0.0.1+100.68.142.113、訂閱128、海外報價持續更新，後端沒掛；手機端錯誤原因未顯示無法分辨網址存錯/防火牆/瀏覽器擋。修：前端自動探測候選後端網址（設定值→Tailscale備援100.68.142.113:8765，health先行、通了自動存回localStorage，網址遺失/存錯127.0.0.1自癒）、頂欄徽章顯示實際連線網址+白話錯誤原因（逾時/連不上/401/403）、core.js v33；後端build 2026-12-22-accesslog-connfix：access_log（時間/來源IP/路徑）+cors_origins+token_required旗標進diag.json，遠端可查手機IP有無連入。燈號未動。

- 2026-12-22 Muse 中繼資料備援（使用者不在電腦前、防火牆擋手機直連後端，無法按管理員規則）：後端 build 2026-12-22-relay-snapshot 每10秒寫 backend/data/relay.json（chain+indices+自選watch，不含帳戶/持倉）；Muse 排程每約2分鐘經 device 通道讀 PC relay.json 同步到網站 docs/data/relay.json（直接 commit main 資料檔）；前端 core v34 連不上後端時自動改讀中繼（relay_at<15分鐘才用）、頂欄標「中繼資料・更新HH:MM:SS・延遲約X分鐘」、每60秒重抓中繼＋探測後端，防火牆規則完成自動切回真即時並停用同步排程（保留前端備援）；multik v27 指數清單/自選改讀中繼並標中繼延遲。延遲約2-4分鐘（同步+Pages部署），非真即時誠實標示。燈號未動。使用者回家仍建議做防火牆管理員一步（指令在剪貼簿）恢復真即時。

- 2026-12-22 Muse 每頁頂欄資料年齡：更新行下方加「X秒/分鐘前更新」每秒跳動（中繼/即時/盤後分模式、過舊黃紅變色警告），core v37。燈號未動、backend無改不需重開後端。

- 2026-12-22 Muse 自選分K中繼＋最後更新時間：後端 build 2026-12-22-watch-minute-relay 每60秒寫 backend/data/watch_minute.json（2330/2412群益1分K緊湊陣列，不含帳戶），中繼同步排程每15分鐘一併帶到網站 docs/data/watch_minute.json；前端 multik v28 中繼模式讀該檔合成5/15/30/60/120/180分K。頂欄更新行下方改顯示「最後更新 M/D HH:MM:SS・X前（模式）」每秒跳（core v38），不再只顯示版本。燈號未動。後端已同步PC重開驗證。
- 2026-12-22 Muse 修日期標籤停12/18＋綠行改最後優化：stocks.json 資料停12/18因 workflow 未排 build_stocks，掛進 build_market.py 每日一起跑並重產12/21；櫃買相對強弱 Yahoo 12/21收盤null，改櫃買/證交所官方補值（006201=31.12、加權39520.69，雙弱第37天）；頂欄綠行改只顯示最後優化時間（data/optimization.json，08:35回測完成後由排程更新此檔），更新時間藍行已有不重複。燈號未動、backend不用重開。

- 2026-12-22 Muse 頂欄三行統一台北時間（使用者同意）：藍行中繼/更新行/綠行最後優化皆固定 Asia/Taipei 並標（台北時間），core v40。燈號未動、backend無改不需重開。

- 2026-12-22 Muse 無量反彈警戒（Buare Chen 優化版）上線：原主張一週量不過1.3197兆反彈都是空點、頸線42,655、跌破34,848續跌；查證絕對門檻約20日均量1.67倍幾乎永遠未過不可證偽、原版不可完整複製，回測2018–2026原版做空20日勝38%樣本外-2.02%✗、量1.0–1.2倍破頸線順勢勝71%均+5.38%樣本外+6.66%△、爆量破頸線假突破80%✗。②K線頁新增觀察卡（docs/js/buare.js v1，開關預設開只控本卡、不進燈號）：量比=今日成交額÷前20日均額、頸線自動swing高點pivot（本次42,655與作者一致不寫死）、失效價近60日低34,848、布林20期中軌，四態判讀（無量警戒不追多不做空/甜蜜區順勢/爆量防假突破/中軌站不回未修復）。⑦準確度加3條（accuracy v41）、STRATEGIES.md記錄；daily_settle.py新增buare_of逐日重算進verify_log.json供08:35結算，update.yml補掛daily_settle步驟（原HANDOFF稱Actions已跑、實際未掛）。12/21讀數：加權收39,520.69量比0.93倍無量反彈警戒；12/22收約38,667跌回中軌下，管線更新後自動轉未修復警戒。燈號未動、backend無改不需重開。

- 2026-12-23 Muse 事後檢查 PR #206／#207（Claude 指出 HANDOFF 無檢查紀錄，補記）：
  - PR #206（06:14 合併）反彈到 0.618 偏多評估：只加 backtests/fib_rebound.py 與 STRATEGIES.md 一列，燈號/網頁/backend 未動；加權 34 次 20 天 +2.8%（平常 +0.6%）但 2012 年後不顯著、8 指數合計無優勢，**不進警示**，Muse 同意此結論。618 代理卡註明「碰到反壓後歷史上不偏空」待 Muse 後續處理。
  - PR #207（06:31 合併）修下個支撐/壓力 GEX 慢一分鐘：GEX 重算移到組候選之前、新增回歸測試、test_wall_push 20 項全過，燈號/config 未動。**部署狀態誠實標示**：06:39 檢查時 wall_push.py 待確認同步部署到使用者電腦，尚無部署完成證據，不可寫已部署；待 Muse 確認同步+重開後端驗收後再更新本條。
  - 通道更正：moomoo 美股任務在 moomoo-us-indicators repo 的 HANDOFF.md「Claude 待接手清單」，不在本 repo；AI 群組任務是 Muse 內部紀錄、未送達 Claude 聊天，正式派工以各 repo HANDOFF 待接手清單推上 GitHub 為準。

- 2026-12-23 08:35 每日回測（Muse 排程）：資料到 12/22（加權 38,667.49 -2.16%、台指期 38,952 -940、台VIX 37.42 +0.69）。daily_settle.py 已跑，verify_log.json 更新到 2026-12-22：12/22 sweet=收破區間下緣・失效警示、fib=觸及黃金區・未確認（0.5）、buare=布林中軌站不回・反彈未修復警戒。結算：sweet 回測守住事件11、5日勝82%均+1.28%/20日勝64%均+4.65%（樣本小、維持◎複核中）；fib 反彈確認事件7、5日勝86%均+4.03%/20日勝86%均+4.95%（維持◎複核中）；buare 各態事件≤3 待驗證。新增 backtests/daily_walkforward.py 可重跑（2019–2023選參/2024–2026驗證、扣0.10%）：無新採用——跌破20/50日線做空、KD死叉做空、RSI>70做空、觸布林上軌做空驗證段20日全為負（-4.37%/-2.94%/-3.09%/-2.32%/-3.26%）維持✗；站上20日線首日與站上布林中線首日是同一訊號（數字完全相同）不重複計票。燈號未動。管線健檢：Actions 資料更新 12/23 03:08/03:24 成功；stocks.json 熱力圖 date 停 12/21、multik 加權停 12/21、sector_hist 缺 12/22、margin8 history 最後 12/21（updated 欄 12/22）、relay 停 12/22 10:27、watch_minute 停 12/22 08:30——待修（與 07:47 bug 檢測一致），本輪未改管線程式。後端當下連線狀態排程無法確認，即時判斷用盤後資料、未假裝即時。

- 2026-12-23 Muse 補作者網站同步（使用者 08:27「全部作者檢查更新、主題和網站都要更新」未完成項，基於 main ee34447 對帳後推送，未覆蓋 PR #210 移除睿紳與 PR #211 九項 bug 修復）：②K線 sweet 卡加最新主張（39,153未站回結算正確；三根60分站回38,353才算假跌破、中繼39,153、頂39,655，附圖已讀：台指近全60分K現價38,195、紅圈圈現價，sweetzone v4）；作者最新主張卡加 sweet/徐國華（39,600/39,200/38,800/38,400/38,000圖已讀）/陳飛鳥（38,000/38,150、第2圖已讀：賣出訊號、「兵」在38,000）/End Young結算/V杯杯（圖已讀斐波39,180.55/38,770.50/38,360.45/37,696.72）/南哥月線背離38,028、Ant圖已讀；聾五原圖已讀114根時間對稱（authors-daily v2，圖已讀版、無睿紳）。觀察模式、燈號未動、backend不用重開。

- 2026-12-23 Muse 林浩文外資合成多單代理觀察卡上線（使用者同意 repo 風險後施工）：build_market.py 新增 linhou()（market.json linhou.days 近40日外資 Call/Put 交易淨與未平倉淨）與 chain far（最近月選最大痛點/OI加權履約價）；②K線新增 docs/js/linhou.js v1 觀察卡（摩台轉倉卡下方，開關只控本卡、不進燈號），白話三讀數：BC+SP狀態/近3日低吸/遠月最大痛點位置。原版38,310算法未公開標代理版。⑦加待驗證條（accuracy v50），backtests/linhou_bcsp.py 可重跑（狀態後20日勝97%均+5.92%、事件9次樣本小）。12/22讀數：Call淨+14,333、Put淨-2,852狀態成立、低吸1/3、202701最大痛點39,000。燈號未動、backend不用重開。
- 2026-12-23 Muse 二哥不接刀警戒代理卡（使用者「加」；branch feat/erge-noknife-card，PR 待合併後補號）：build_market.erge()＋market.json erge.days、docs/js/erge.js v1（②K線林浩文卡下方、黃燈/接近/解除三態、開關只控本卡）、backtests/erge_noknife.py、⑦待驗證條、guide 條目。黃燈=小台散戶比與賣方壓(SC+BP)百分位皆≥80；回測事件9次隔日跌67%均-0.37%、20日均+3.43%只當短線警戒。燈號未動、backend 不用重開。12/22未觸發（散戶百分位74、賣方壓18.4）。
- 2026-12-23 Muse 外資 Buy Put 突增高點預警回測（使用者指 V杯杯 BP 主張問能不能納入指標）：結論✗不納入、不加卡。backtests/bp_surge.py（721日）：ΔBP留倉突增單獨無預警力，Put交易淨買等乾淨口徑反而偏漲；窄組合ΔBP≥80+高檔/量縮/Call淨賣/散戶高三取表面5日跌71%均-1.31%，分解後全是週四結算後重建假象（非週四5日均+0.17%、星期調整版+1.36%）。⑦加「不行」條目（accuracy v53）、STRATEGIES.md記錄，08:35重跑累積。盤中BP看既有四象限/不接刀卡。燈號未動、backend不用重開。原PR #224與#223衝突，改新branch重開。
- 2026-12-23 Muse haruto11d 代理觀察卡（A 法人Call/Put OI 疑似代理、B 外資大台空/多精神代理非本體、VWAP20+MA20 浮動轉折上多下空手；branch feat/haruto11d-card，PR 待合併後補號）：build_market.haruto()＋market.json haruto.days（近80日 A/B 百分位）、docs/js/haruto.js v1（②K線二哥卡下方、開關只控本卡、不進燈號）、backtests/haruto11d.py、⑦待驗證條（accuracy v55）、guide 條目（v7）。回測 653 日：A≥80 後20日均-0.68%擁擠警戒、A≤20 後20日均+5.50%恐慌反彈、B 單獨弱；轉折翻轉-13.9%輸持有+110.1%、空手+45.4%回撤-18.7%。12/23 A=2.45百分位96、B=16.46百分位96.4、跌破轉折。燈號未動、backend 不用重開。
- 2026-12-23 19:10 全站資料補更新（使用者「每個頁面每個欄位能更新的全部都更新」）：①②K線「量價確認・MACD」卡與決策 W底量能顯示「market.json 尚無 turnover」根因＝後端即時 /api/market 只有即時欄位（無 turnover/chips/linhou/erge/haruto/cb/otc_rs/margin），前端整包取代盤後檔；core v49 改為即時 market 缺的欄位一律從盤後 market.json 補（不覆蓋即時值，盤後檔10分鐘內重用），量價卡恢復 12/23。②build_stocks：證交所 openapi STOCK_DAY_ALL 常到隔天早上才換日（上櫃當晚就有）造成熱力圖卡前一日，落後台北今日時改抓證交所 MI_INDEX（同為每日收盤行情、約14:30公布），stocks.json 已補到 12/23（上市1081＋上櫃859）。③update.yml 補 build_multik/build_stocks/build_global/build_margin8/daily_settle 步驟（使用者電腦 gh token 有 workflow 權限推上），Actions 每天自己跑。④relay.json/watch_minute.json：PC 後端每10秒/60秒照常寫本機檔（已確認），停更原因是同步到網站的 Muse 中繼排程已不在；本次從 PC 手動同步一次到 12/23 19:0x，之後仍需同步排程才會持續（PC 不設排程）。燈號未動。
- 2026-12-23 20:50 Claude 籌碼×價格組合測試（使用者：「指標測試要包含組合測試 不要只是單獨測試」；寫入規則 8）：新增 backtests/combo_chip.py（研究：全量搜尋＋凍結；live：update.yml 每日只算凍結組合今天亮不亮＋凍結後新樣本，寫 docs/data/combo_chip.json）。測 16 項（KD、MACD柱、RSI、5/20均線＋前100大寬度、寬度背離、VWAP20偏離、小台/微台散戶、外資多空比、外資期貨成本線代理、最大痛點、GEX牆突破、未平倉牆突破、P/C、外資選擇權偏向），單項＋兩兩＋三項（至少一項非價格）AND 組合，中繼（10日內再創20日新高低）與反轉預警（10日內反向≥3%）兩用途兩方向，共 2,744 次檢定；同位置對照＋循環位移置換，前60%建模（p<0.05、≥10段、效果正）→後40%驗證＋BH q=0.10，good 另需全期≥20段、≥2年一致。結果：建模過關 41、**有效 1**＝跌勢中「5日線在20日線下＋P/C近一年最低20%＋外資選擇權偏空」→10日內再破20日低 63.5%（同樣跌勢沒亮 38.7%，23段，驗證段7段 81% vs 28%、p=0.0005、BH 過），已接 push.py combo_alert（只盤後總整理、今天亮才推；三種推播模式皆實跑過）；觀察中 5（B籌碼低回檔、高於最大痛點回檔、P/C低＋外資選擇權偏空、P/C高＋突破壓力牆±Gamma牆），其餘 ✗。⑦準確度新增 3 張卡（accuracy v58）。資料限制：期交所法人/選擇權法人只給近3年（2019–2023 補抓回 HTML 錯誤頁），籌碼組合只有 2023-09～2025-02 起；寬度（證交所 MI_INDEX 2023 起逐日）與 TXO 逐履約價（2019 起，最大痛點/GEX）抓在 scratch、不進 repo，所以 Actions 上這兩類組合標「今日無資料」；cache 補 pcr 2023-07～2025-10、inst_TMF 2024-07 起。燈號未動。待辦：有效組合凍結後新樣本滿20段由 08:35 排程複評，命中率不高於對照就降級停推。
- 2026-12-23 21:05 Claude 中繼同步排程（使用者：「設同步排程」，取代原本 PC 不設排程規則、只限這項同步）：新增 backend/relay_sync.py，使用者電腦 Windows 工作排程器「options-bias relay sync」每 10 分鐘用 pythonw 跑（不閃窗），把 backend/data/relay.json（盤中即時價）與 watch_minute.json（2330/2412 分K，至少隔15分鐘）用 gh api 一次 commit 到 main docs/data/。只在日盤 08:40–13:50、夜盤 14:55–05:05 且後端檔 5 分鐘內有更新、報價內容有變才推（Pages 每小時約 10 次部署上限）；紀錄 backend/data/relay_sync.log。已實跑：手動 4d2c8ab、排程 96a7eb9。停用：schtasks /Change /TN "options-bias relay sync" /DISABLE。不讀 config、不碰帳密。燈號未動。
- 2026-12-23 21:35 Claude 總覽文字修正（使用者截圖「文字沒更新」）：根因不是沒重算（總覽每 2.5 秒重繪、訊號票數跟即時價走），而是 guide.js 自動導引把總覽兩個報價標題列（加權、台指期夜盤）也當指標卡，夜盤標題被配到「海外/夜盤」規則，「依目前行情」又挑到訊號清單第 5 項「選擇權主動買賣：偏多」，和總結偏空相反、看起來像舊文字。修：報價標題列加 data-noguide 不配導引；pickNow 不挑清單單項／「分別是」清單句／以前日期開頭的事件句／「這個指標做什麼用」重複句／風險聲明，卡片自己的「總結/結論/判讀/目前」句優先；台指期標題（+0.67%）（對昨結算）改不換行小字，不再手機斷成孤行。guide v9、pages v21。逐頁 headless 檢查總覽/每日決策/轉折/送分題/海外/K線/選擇權/個股/CB 導引句。燈號未動。
- 2026-12-23 22:00 Claude 每頁文字即時更新（使用者：「每個頁面的文字都要即時更新」）：原本只有有 tick 的頁（總覽、K線、劇本、Gamma、籌碼、模擬、決策、CB、個股、尾盤、T字）跟著即時行情重算，其他頁只在切頁時畫一次。core.js v50 renderAll 加通用預設：沒有 tick 的頁每 5 秒整頁重繪（捲動/打字/選字中照舊跳過、停手補上；重繪前後保留 <details> 展開狀態），頁面可用 every 放慢、live:false 關閉。各頁設定：海外/轉折/送分題/期貨籌碼/排行/VIX＝5 秒；指標規則改 tick（參數輸入框改了未套用時不重繪，避免蓋掉）；比較頁 tick 保留目前選取；帳戶 30 秒且不再閃「載入中」；尾盤青年/準確度只讀日K＝10 分鐘；乖離頁（iframe）不重繪。pages v22、compare v4、accuracy v59、endyoung v6、vol v8。本機 headless 實測各頁重繪次數與無 JS 錯誤。燈號未動。
- 2026-12-24 Claude 大跌漏抓檢討與修正（使用者：兩件都測＋依漏抓原因測修正，前段找後段驗證，達門檻才推播）：(1) combo_chip.py 加「法人籌碼≥4項同向」chip4 與「年線上/下」ma200（多空環境，歸價格類），18 指標單項＋兩兩＋三項、中繼/反轉兩用途共 3,868 次檢定，結果仍只有 1 組有效（原下跌中繼三項，凍結重設 12/23），外資多空比最低10% 仍觀察中（驗證 p=0.047 但 BH 未過），法人4項偏空及其組合建模段即未過，年線下組合建模段段數不足。combo_chip.json 重產（8 組觀察）。(2) 新增 backtests/regime_fix.py＋docs/data/regime_fix.json：看多訊號年線上/下分測——外資賣權淨未平倉轉負再減年線下效果 −15.9（p=0.90，19天/5段）、年線上 +18.8（p=0.019）；小台散戶極度偏空年線下 +6.2（p=0.22）；週K止跌樣本只 5 段——三者年線下都打折：build_signals 在年線下亮時加 regime_note，轉折頁（turn.js v3）顯示「⚠️ 年線下打折…空頭時別當買點」。(3) 台指高點預警放寬：P/C≤10百分位＋離最大壓力牆 1/2/3/5%/不限 × 反彈中/年線下/外資多空比低/法人4項偏空 共 75 組，沒有一組通過建模段（3% 版 12/21 有亮，全期 26 段命中 58% vs 26%，但建模 p=0.08、2% 版建模 p=0.095），原 1% 規則建模段 0 段、全期只 6 段——不改推播。無新推播；push.py 未動；燈號未動。與 Muse 同日 fragile_rebound（脆弱反彈觀察卡）互補。
- 2026-12-24 07:00 Claude 高點預警撤推播改觀察中（使用者對「原 1% 規則沒達門檻要不要停用」回「你決定」）：台指高點預警（P/C≤10百分位＋貼近最大壓力牆）全期只 6 段、未達推播門檻，push.py tw_alert 高點半邊改成只在 docs/data/regime_fix.json watch_alert 判 grade=good 且當天亮才推（目前 1%、3% 兩版都 watch → 不推）；低點預警照舊。新增 regime_fix.py live（update.yml 每日跑）：建模/驗證切點凍結 2025-12-15，之後新資料都算驗證段，兩版一起從嚴（驗證 p<0.025）＋全期≥20段＋≥2年一致才升 good。現況：1% 版 6 段/驗證 p=0.048/1 年；3% 版 26 段命中 58% vs 26%/驗證 p=0.087/2 年。⑦準確度新增觀察中條目（accuracy v61）。push 三模式改前改後都跑過、模擬 good 時文字正常。燈號未動。

- 2026-12-24 Muse 皓角護盤背離觀察卡（游庭皓 2026-12-23 貼文：大跌日外資買超+投信賣超+臺銀大買台積電；觀察層、不進燈號）：
  - 回測 2005-01-03~2026-12-23（5,401 日，FinMind 全市場三大法人＝證交所 BFI82U 上市口徑＋加權）：跌>=1.5% 共 401 日，背離（外資>0 且投信<0）僅 17 日（4.2%），2020 年後僅 4 日含 12/23 待結算。背離後 1 日中位 +0.36%、5 日中位 +0.03%（勝 50%）、20 日中位 +2.19%（勝 75%，可結算 16 日）；大跌無背離 20 日中位 +1.40%。短線無優勢、20 日樣本太小多在 2005-2014，只前向累積。金額門檻／5 日累計變體為年代假象（投信規模 2023 年後放大）不採用，定義凍結不調參。
  - 臺銀 2330 分點：證交所 BSR 需圖形驗證碼只查近期、FinMind 分點（2021-06-30 起）需 sponsor 付費層，無免費可程式化歷史，不編造；卡上只登錄貼文 12/23 一筆（2,348 張），八大行庫（margin8，12/23 +168.9 億）當護盤承接代理。
  - 新增 backtests/haojiao_divergence.py（live/backtest/selftest）、docs/data/haojiao.json、docs/js/haojiao.js（①每日決策、脆弱反彈卡下方）、⑦待驗證條目（accuracy.js v62）、daily_settle.py 每日盤後呼叫 live()。燈號、backend、config 未動，不用重開後端。12/23 讀數：加權 -3.61% 收 37,271、外資 +104.4 億、投信 -95.1 億（近 2 年第 12 重賣壓）、背離成立待結算。注意貼文摘要投信 -77.19 億與證交所 BFI82U -95.12 億不一致，卡上以證交所口徑為準。


## Claude 待接手：全部主題空間檢查（2026-12-24 07:02 使用者要求，Muse 寫入）

使用者問「這邊所有的主題能給 claude 檢查嗎」——可以。以下為 2026-12-24 當下 artifact 目錄全部 28 個空間清單（slug 為準），請 Claude 逐一檢查。**Claude 開 branch/PR、不直接合併**，做完由 Muse 檢查對帳後整合；燈號邏輯不動，美股不混台股 options-bias，睿紳已完全移除不要加回，AI 群組已移除不要重建。

### 每個空間的檢查項目（五項全查，逐空間回報）
1. **內容準確**：主張、價位、日期、命中率與原文/行情對得上；圖片主張有讀圖、標的市場沒判錯；讀不到的明標未確認、不編造；他人/聊天室成員說法與作者本人分開、不計命中率；標的未知不計入。
2. **第一屏**：打開第一屏看得到最新判讀、價位階梯、最後檢查/更新時間（台北時間）、「立即檢查最新」真按鈕（真派工、不被去重吞）；文字讀得清、控制項看得見、手機觸控與電腦滑鼠都操作得到；狀態標籤與實際一致（已上線/觀察中/待驗證不寫錯）。
3. **更新排程**：排程存在且有在跑、水位/去重正確、限流退避、沒新文不洗版；頁面日期跟著更新、不停在舊值；排程時間與下次執行寫明。查不到排程的標「待確認」，不要宣稱有。
4. **主張結算**：到期主張有結算（命中/部分/落空/不可結算）、事後主張不計事前命中、重數移線要標明、命中率分母誠實（樣本小明示）。
5. **指標複製**：能複製的邏輯有沒有進 options-bias 觀察卡（不進燈號）、黑箱公式誠實標代理版不宣稱原版、回測腳本在 repo `backtests/` 可重跑、⑦準確度分級同步、組合測試（單獨＋兩兩＋三項、中繼/反轉兩用途）有做；不能納入的寫明為什麼（回測無優勢/與現有重複/資料拿不到）。

白話標準：每個指標先講功能做什麼用、看多久週期、目前讀數代表什麼、對後續行情影響；術語一句話解釋。發現問題直接在 PR 修（空間內容修正走 artifact edit 需 Muse 執行時，在 PR 說明列出逐空間問題清單與建議改法，不要假裝已改空間）。

### 作者獨立驗證空間（14）
| 空間 | slug | 已知排程/備註（待 Claude 核實） |
|---|---|---|
| 618哥策略驗證 | `618ge-ce-lue-yan-zheng` | 每日約08:50；摩台轉倉主張、轉倉窗12/23–12/30 |
| Abby 策略驗證 | `abby-ce-lue-yan-zheng` | 每日08:40，Threads＋聊天室＋X @abbycrycry 三來源；X約1,620篇分批回溯中；6600標的未知不計命中 |
| 陳飛鳥系統驗證 | `chen-fei-niao-xi-tong-yan-zheng` | 每日08:46；DiXi代理吻合約65%標代理非原版 |
| End Young 技術分析驗證 | `end-young-ji-shu-fen-xi-yan-zheng` | 每日08:42＋Threads每30分增量；他沒有20MA，代理參數分開標 |
| 二哥策略驗證 | `er-ge-ce-lue-yan-zheng` | 每日約08:57＋平日15:20；不接刀卡PR #222 |
| Frank Yu 技術分析驗證 | `frank-yu-ji-shu-fen-xi-yan-zheng` | 每3小時增量水位、限流共用冷卻；最新12/23 18:39文 |
| haruto11d 策略驗證 | `haruto11d-ce-lue-yan-zheng` | 每日08:53/09:02；A/B空方比黑箱只作精神代理，代理卡PR #228 |
| 加密胡適策略驗證 | `jia-mi-hu-shi-ce-lue-yan-zheng` | 每日約08:55；40,350觸發提醒平日14:15；YT限流待補 |
| keenspie 塚哥直播學習驗證 | `keenspie-zhong-ge-zhi-bo-xue-xi-yan-zheng` | 每日；字幕限流慢速補抓，轉私人直播只記標題不編造 |
| Logan羅根策略驗證 | `loganluo-gen-ce-lue-yan-zheng` | 每日約09:12 |
| sweet 策略驗證 | `sweet-ce-lue-yan-zheng` | 每日08:55；區間撐壓互換PR #177觀察模式 |
| 徐國華策略驗證 | `xu-guo-hua-ce-lue-yan-zheng` | 每日08:48；溫度計獨立空間不進options-bias |
| YUNO 策略驗證 | `yuno-ce-lue-yan-zheng` | 每日08:50含網站 yunoting.com 增量；重數移線要標 |
| 鄭詩翰策略驗證 | `zheng-shi-han-ce-lue-yan-zheng` | 每3小時錯開25分；粉專403未恢復前不可宣稱無新文 |

### 策略/指標主題空間（9）
| 空間 | slug | 已知排程/備註（待 Claude 核實） |
|---|---|---|
| 投資策略訓練場 | `tou-zi-ce-lue-xun-lian-chang` | 策略卡每日09:02驗證結算；卡id至117 |
| 指標檢視回測實驗室 | `zhi-biao-jian-shi-hui-ce-shi-yan-shi` | 每日08:35結算＋全量walk-forward；樣本外通過才採用 |
| 單邊行情預警 | `dan-bian-xing-qing-yu-jing` | 每日07:12；台美合成三格局；誠實準度約六成、漏報主缺點 |
| 下跌中繼 CTA | `xia-die-zhong-ji-cta` | 2026-12-24新建；CTA分數卡PR #247在①第一屏；上漲中繼加入中，查是否已同步 |
| 脆弱反彈預警驗證 | `cui-ruo-fan-dan-yu-jing-yan-zheng` | 2026-12-24新空間，排程/結算待核實 |
| 市場溫度計 | `shi-chang-wen-du-ji` | 平日15:35；徐國華複製版、獨立不混options-bias |
| 癡心的三角函數多空整合 | `chi-xin-de-san-jiao-han-shu-duo-kong-zheng-he` | 每日約07:12、週日20:46；只看第一個Gmail該作者信 |
| 選擇權買賣量監控教學追蹤 | `xuan-ze-quan-mai-mai-liang-jian-kong-jiao-xue-zhui-zong` | 別人的站只學不改；平日08:20/15:10只讀驗證；差距翻轉卡PR #232 |
| Threads 特定帳號發言追蹤 | `threads-te-ding-zhang-hao-fa-yan-zhui-zong` | @howjc.young.5每30分；舊文不包裝新發言、時間核對原文 |

### 其他空間（5，非本聊天策略主題，順帶核第一屏與更新時間即可）
| 空間 | slug | 備註 |
|---|---|---|
| 台股監控網站 | `tai-gu-jian-kong-wang-zhan` | options-bias捷徑，查連結是否最新版 |
| moomoo 指標腳本工坊 | `moomoo-zhi-biao-jiao-ben-gong-fang` | 美股專用不混台股；每日06:31優化，repo Jasonassss/moomoo-us-indicators 另有HANDOFF |
| AI Atelier | `ai-atelier` | 用量自動更新；claude.ai登入狀態工作階段不一致，不可只憑單一工作階段宣稱已登入 |
| Muse 額度追蹤 | `muse-e-du-zhui-zong` | 每15分鐘更新 |
| Muse 雲端硬碟 | `muse-yun-duan-ying-die` | 每日約07:02掃描 |

### 驗收
- 逐空間五項檢查結果表（通過/問題/待確認），問題附證據（頁面文字、日期、排程紀錄）。
- 能修的 options-bias 相關問題開 PR 修（回測腳本進 `backtests/`）；空間內容問題列清單交 Muse 用 artifact edit 修。
- 不改燈號、不新增未驗證推播；新指標先觀察層＋組合測試＋樣本外，達門檻才談升級。
- 2026-12-24 07:35 Claude 預警群組改用原本的 bot（使用者：不要另開新 bot、不需要 alert_bot_token，預警仍送獨立群組、不混進原本推播）：alert_channel.py 改讀既有 telegram_bot_token，移除自己的 getUpdates（同一個 bot 兩邊同時輪詢會互搶/409）；綁定改由 telegram_control.py 處理——本人（from.id＝telegram_chat_id）在群組打 /start（或 /alerts）→ 寫 data/alert_channel_state.json，群組其他訊息一律不理、控制指令仍只收私訊；alert_channel 只送綁定的群組，沒綁或綁到私訊 id 一律不送。ALERT_CHANNEL.md 改寫步驟、config.example.json 拿掉 alert_bot_token。test_telegram_control 26 項通過＋群組綁定/路由模擬測試。已部署使用者電腦並重開 telegram_control（備份 *.bak-20261224b）。

## 2026-12-24 08:35 每日回測補跑（Muse，使用者同意執行 repo 內容後）
- daily_settle.py 已跑：verify_log 最新 2026-12-23，sweet=收破區間下緣・失效警示（連續第2日）、fib=未觸及黃金區、buare=布林中軌站不回。事件統計不變：sweet回測守住11（20日勝64%均+4.65%）、fib反彈確認7（20日勝86%均+4.95%），維持◎複核中。新增 cta_upcont 欄位（分數1、未觸發翻多）。
- daily_walkforward.py 已跑（2019-2023選/2024-2026驗、去重、扣0.10%）：基準20日驗證勝69%均+2.45%。做空類持續不行（跌破20日線20日勝19%均-4.37%、KD死叉勝27%均-3.09%），無新採用、燈號未改、分級無變動。
- ⑦準確度 sweet/斐波結算日期更新至12/23。
## 2026-12-24 09:10 全部主題檢查派工狀態（Muse 查證，使用者追問後補強）
- 使用者 2026-12-24 09:09 追問「我不是說要讓claude檢查這邊所有主題嗎」。查證結論：**Claude 尚未接手本項**。PR #250（清單派工）只有 Muse 一則留言，Claude 未回覆；#250 後 PR #251–#257 無主題檢查相關，唯一 open PR #256（claude/update-commit-conflict）是更新流程修正、與主題檢查無關。Muse 昨晚已自行逐一檢查修復 25 投資主題，不等於 Claude 已檢查，不要混稱。
- 清單完整性 Muse 2026-12-24 09:10 核對：artifact 目錄共 28 空間，與上表一致無缺漏；25 投資主題＝28 扣 AI Atelier、Muse 額度追蹤、Muse 雲端硬碟。抽查：選擇權教學主題第一屏即時資料更新至 2026-12-24 09:10（日盤、TXY 週五W4）；訓練場 120 卡今早 09:02 已驗證；sweet 今早新區間已更新。
- **Claude 接手時請直接執行，不要再問範圍**：依上表 28 slug 逐一五項檢查（內容準確含圖片已讀/主張結算/第一屏與手機版面/白話四問/與 options-bias 卡一致性/更新排程），產出 `reviews/ALL-TOPICS-CHECK-2026-12-24.md`：逐主題 pass/問題/待確認表＋證據（頁面文字、日期、排程紀錄），能修的 options-bias 問題開 branch/PR（不直接合併、燈號不動），空間內容問題列清單交 Muse artifact edit。優先序：作者 14 → 策略/指標 9 → 台股監控/moomoo → 其他 3 只核第一屏與更新時間。
- 完成後在本節下方回填：接手日期、PR 編號、逐主題結果連結；Muse 對帳整合後才算結案。
- 2026-12-24 Claude 接手（分支 claude/all-topics-check-1224，PR 見 PR 列表，不自行合併）：結果在 reviews/ALL-TOPICS-CHECK-2026-12-24.md。**限制：28 個空間本身 Claude 打不開**，空間頁面那一半（第一屏、空間排程紀錄、空間內主張文字）全部標待確認；請 Muse 把各空間頁面全文＋最後更新時間＋排程最近 3 次紀錄匯出到 reviews/spaces/<slug>.md，Claude 再補完。repo 端已修：⑦組合條目對齊 combo_chip.json（3,868 次、觀察中 8 組）、haruto A≥80 擁擠警戒改未證實（去重 19 次均+0.77%）、維加斯/PA 不實的 verify_log 說法、加密胡適代理標示、sweet 註解、HANDOFF:147 標已解決。交 Muse：作者主張卡 12/23 已觸發未結算 6 條、「08:35 結算」只存瀏覽器的 10 類、規則 8 組合測試沒涵蓋作者代理。使用者決定（同 PR）：溫度計卡不留在網頁（②K線卡、多週期開關、⑦兩條已移除，只在獨立空間追蹤）；差距翻轉交 Claude 決定→翻邊不跳頁內提醒、gapLog 照常記錄，驗證有效再開。燈號未動。
- 2026-12-24 Muse 對帳合併 PR #260（merge e63ebfa）：重跑 hushi_fib/cb_warning/fragile_rebound/haojiao_divergence/combo_chip/trend_cont/opflow_cross selftest/daily_walkforward/erge_noknife/haruto11d 數字一致（haruto 去重19次均+0.77%、combo 觀察中8組）；溫度計卡已不渲染（②K線卡/多週期開關/⑦兩條移除，死碼未清）；差距翻轉只移除 Alerts.fire、gapLog 照常記錄。28 空間匯出已放 `reviews/spaces/`（28 份＋INDEX，每份含內容摘要/最後更新時間/主張結算/排程最近3次，限制已在各檔明標）。**Claude 下一步**：用 reviews/spaces/ 28 份匯出補完空間那一半檢查，逐主題 pass/問題/待確認表更新 reviews/ALL-TOPICS-CHECK-2026-12-24.md，能修的開 branch/PR（不直接合併、燈號不動），空間內容問題列清單交 Muse artifact edit。
- 2026-12-24 Claude 第二輪（分支 claude/spaces-check-1224，PR 不自行合併）：用 reviews/spaces/ 補完空間那一半，結果在 reviews/ALL-TOPICS-CHECK-2026-12-24.md「空間那一半」。repo 已修：作者最新主張卡照空間更新 6 列（加權／台指期分開標）、其餘 4 列補 12/23 機械結算。交 Muse（artifact edit）優先 3 件：①實驗室 judgments 182 筆 0 結算、market_snapshots bar_date 標錯日、options-bias-backtest-daily 連三天失敗；②Abby X 回溯實為 0/約1,620，不能寫回溯中；③加密胡適「事前命中率 0%」分母 0 改「尚無樣本」。其餘：陳飛鳥代理對照停 12/22、徐國華重複主張、YUNO id3 38,4xx 未結算、Frank id29 34,982 是台指期非加權、sweet 5 日結算日未扣 12/25 休市（待確認）、癡心 auto-settle 從未執行、Logan 無空間刷新排程與條件式主張計命中、moomoo ZZDD 掃到 VVIX/VXN 指數。第一屏畫面仍待確認（匯出工具看不到）。燈號未動。

## 2026-12-24 09:20 手機直連與「群益 8 檔」（Claude，PR 見下）
- 手機被擋的真因不是防火牆：Windows 防火牆 8765 允許規則仍在、Tailscale 連線正常，後端 access log 完全沒有手機的請求 → 是瀏覽器擋「https 的 GitHub Pages 網頁去連 http://100.68.142.113:8765」（混合內容／區域網路存取）。
- 修正：core.js v53 連 http 後端時加 `targetAddressSpace:'local'`（新版 Chrome 會改跳「允許存取區域網路」詢問，按允許即可直連）；中繼模式頂欄改寫真因，點頂欄直接開電腦後端供出的同一網站 http://100.68.142.113:8765/（同源 http，不受擋，即時報價）。使用者電腦 docs 資料夾已同步到最新 main（舊版備份 docs.bak-20261224），後端供出的網站即為最新版。
- 根治（GitHub Pages 本身也能直連）需 Tailscale HTTPS：使用者在 Tailscale 管理後台開 HTTPS 憑證，並同意在電腦執行 `tailscale serve --bg 8765`；自動模式擋下，未執行。
- 群益 8 檔是正常的：mode=fubon 時選擇權全交富邦（今天 290 檔＋10 檔五檔），群益只訂期貨／指數／個股 8 檔，08:17 斷線 3 秒後已自動重連。頂欄改顯示「群益（期貨／指數／個股）：已訂閱 8 檔・選擇權：富邦 Neo API 已訂閱 290 檔」，即時徽章改「即時報價（群益＋富邦選擇權）」。後端、config、帳密未動。
## 2026-12-24 09:15 qsx 第二意見警戒器每日驗證（Muse 排程 qsx-second-opinion-daily）
- 今日 08:35 結算無新候選組合／新指標代理曲線（daily_walkforward 無新採用），未編造、未重跑舊曲線灌水；qsx_daily.py run 既有 A/B 對照組同曲線同迄日去重跳過。
- 帳本數字（summary.md 為準）：前向候選 0、已結算 0、紅燈命中率尚無樣本、誤封頂 0；最新讀數仍為對照組 A 87.0 PROVISIONAL 非紅燈、B 59.0 NEEDS WORK 紅燈（皆組數缺失、不計前向樣本）。
- 同步：⑦準確度頁新增「qsx 第二意見警戒器」待驗證條目（本 PR）；回測實驗室空間已加檢視紀錄。燈號邏輯未動、不改採用結論；只用本機 CLI 零外連，未碰 Overlay／Streamlit、未執行 assets.py。
- 升級／淘汰照寫死條件：結算≥20且紅燈命中率≥70%且作者校準完成才考慮升候選排序參考（仍不進燈號）；命中率≈50%（結算≥20）、誤封頂佔紅燈結算≥40%、或外送邊界改變即停用並在⑦準確度頁列明。

## 2026-12-24 09:58 Tailscale HTTPS 直連（Claude，使用者同意後執行）
- 使用者已在 Tailscale 後台開 HTTPS 憑證；電腦已執行 `tailscale serve --bg 8765`：https://desktop-ndsohjm.taila2cad3.ts.net/ → http://127.0.0.1:8765（僅 tailnet 可連，重開機後仍保留；關閉：`tailscale serve --https=443 off`）。
- core.js v54：https 網頁（GitHub Pages）優先連 TAILSCALE_HTTPS，舊存的 http://100.68.142.113:8765 在 https 頁自動換成 https 版；中繼時點頂欄開 https 同源版。後端 CORS 已允許 github.io（實測 ACAO 正確）。後端、config、帳密未動。

## Muse 待接手：空間內容修正清單（2026-12-24 10:30 Claude 寫入；使用者「你直接全部全權處理」，空間只有 Muse 能 artifact edit）
依 reviews/ALL-TOPICS-CHECK-2026-12-24.md「空間那一半」。每項改完在這裡打勾並記日期。
**優先**
- [x] 指標檢視回測實驗室（2026-12-24 Muse 修復驗證：snapshots 價格與 bar_date 同為 12/23、judgments 顯示到期日、已結算 2 筆、未到期 179、無法自動結算 1 筆 ^TWII 需手動；③排程被擋與④美股移 moomoo 仍待處理）：①market_snapshots 的 bar_date 改成真正資料日（價格是 12/23 收盤卻標 12/22）；②judgments 182 筆 0 結算，補結算流程（eval_date／eval_return），不然⑦對照永遠是空的；③options-bias-backtest-daily 12/22–12/24 連三天被執行風險檢查擋下，請確認排程要怎麼跑才不被擋（daily_settle／daily_walkforward 都只讀寫 repo，不連帳密）；④SPY／QQQ／SOXX／SOXL／SOXS 判斷移到 moomoo 空間，實驗室綁 options-bias 只留台股。
- [x] Abby（2026-12-24 Muse 修復驗證）：X 回溯實際 0／約 1,620、cursor 無、種子文 403 → 第一屏改「X 未讀到」，不寫「分批回溯中」；4 條「原文日期未核對」的 X 主張改標未確認、不排進結算。
- [x] 加密胡適（2026-12-24 Muse 修復驗證，命中率改尚無樣本）：「事前命中率 0%」改「尚無已結算樣本」（分母 0）；YouTube 連兩天限流，標「新片未確認」。
**其他**
- [ ] 陳飛鳥：代理對照更新到 12/23（台指期收 37,391），現在停在 12/22 收 38,952。
- [ ] End Young：id13「距 37,200 僅 71 點」改用最低 37,263＝差 63 點（判 partial 不變）。
- [ ] Frank Yu：id29「加權守 34,982」口徑錯，34,982 是台指期 12/16 低，加權是 34,848；24 條 in_progress／pending 逐條補判定日。
- [ ] haruto11d：註明作者 A／B 碼與本站代理尺度不同（作者 A 1.59／B 4.31 vs 代理 A 2.45／B 16.46），代理只看自己百分位。
- [ ] keenspie：第一屏寫明覆蓋率（48 場只分析 24 場）。
- [ ] Logan：補空間自己的刷新排程；id2「條件式判讀＝命中」改標條件式、不計命中率或拆分支。
- [ ] sweet：id1／id2 的「5 日」結算日請扣 12/25 行憲紀念日休市後重算（應為 12/29、12/30，請用期交所行事曆確認）。
- [ ] 徐國華：12/23 同一主張 id4、id5 重複，合併成一條（統計變 1 對 2 錯）；五線標明加權或台指期；溫度計讀數只有 12/17 種子，改連到獨立空間「市場溫度計」。
- [ ] YUNO：id3「12/17 注意 38,4xx 支撐」結算為支撐失守（12/23 台指期收 37,391）。
- [ ] 鄭詩翰：第一屏列出 11 條待驗證主張與期限。
- [ ] 中繼 CTA：回測基準寫明是加權 2005–2026，options-bias 卡是台指期。
- [ ] 癡心三角函數：chi-xin-taiwan-auto-settle（平日 15:10）從沒執行過，確認結算由誰在跑並寫明。
- [ ] 選擇權買賣量教學：check_records 加 outcome 欄。
- [ ] Threads 追蹤：End Young 12/24 09:05「38,248 附近壓好即可」進 End Young 空間待結算。
- [ ] moomoo 工坊：ZZDD 掃描排除 VVIX／VXN 等指數；修「US..VVIX」代號；報價快照停在 12/23 12:12。
- [ ] 全部空間：第一屏畫面、手機版面、按鈕仍沒人看過（匯出工具看不到），請實際打開截圖確認。

- 2026-12-24 Muse 對帳合併 PR #262（merge 20a87a4）與 PR #265（merge b4f5da2）：combo_authors 重跑一致、12/23 有效組合亮燈、先只上網站不推播；空間優先 3 件已修（見上打勾），其餘 16 項待逐項處理。

## 2026-12-24 10:28 手機頂欄中繼、點直連 NXDOMAIN（Muse 診斷修復，core v56／multik v43）
- 症狀：手機頂欄「中繼延遲約 8 分」、點頂欄開 desktop-ndsohjm.taila2cad3.ts.net 顯示 DNS NXDOMAIN；但指數清單群益即時 10:28 正常跳。
- 根因（口徑不一致）：core.js v54/v55 在 https 頁把存的 http://100.68.142.113:8765 換成 TAILSCALE_HTTPS 域名、且候選只剩域名，永不試 IP；multik.js 只試 IP。所以手機 Tailscale 其實通（後端 diag access log 10:28–10:30 手機 100.87.68.112 每幾秒打 /api/indices、/api/heatmap、/api/klines 成功，bound_hosts 127.0.0.1+100.68.142.113、bind_errors 空、群益訂閱 8 檔），但 core 的 /api/health、/api/chain 一筆都沒到後端——死在手機端域名解析（MagicDNS／私人 DNS 未解析 ts.net；serve 本身 09:58 已啟用、域名 taila2cad3 為 serve 輸出）。中繼每 10 分鐘同步（10:01／10:11／10:21），頂欄 8 分是中繼檔年齡。
- 修復：①core backendCandidates 改 IP 先、https 域名備援、自訂設定優先，後端供出的頁面同源優先，不再依賴 MagicDNS；②頂欄中繼／連不上時點按改開 http://100.68.142.113:8765/ 同源直連版；③multik 候選與 core 同口徑（補域名備援、ts.net 同源、fetch 帶 targetAddressSpace:'local'），指數直連成功時通知 core 立刻重探 chain 切即時，頂欄與清單同步；④錯誤文案分清三項檢查：手機 Tailscale 已連上／瀏覽器已允許「區域網路存取」／電腦後端已開。燈號、後端、config、帳密未動，不需重開後端；電腦 docs 資料夾需同步新版（直連版頁面才吃到 v56）。

## 2026-12-24 15:30 選擇權頁自己上下跳（Claude）
- 原因：頂欄（徽章／更新時間／匯出OI圖卡那列）文字長短每幾秒變，換行數在 1～3 行間跳，下方整個捲動區被推上推下（實測對照：未修 36px 跳動）。
- 修正 core.js v57：頂欄高度只增不減（視窗寬度變才重算）；沒有 tick 的頁 5 秒重繪改用「區塊錨定」（記下視窗頂的區塊與位移，重繪後放回原位），取代只還原 scrollTop。選擇權表上方卡片高度變動由瀏覽器內建捲動錨定處理（實測表格不動）。tquote.js v15 中繼說明文字更新。燈號邏輯、config、帳密未動。

## 2026-12-24 15:50 D 項寬鬆／嚴格門檻比較報表（Claude）
- 新增 backtests/threshold_compare.py（run/selftest）＋ .github/workflows/weekly.yml（每週六 09:23 台北時間自動跑、只提交 docs/data/threshold_compare.json）。
- 方法（先寫死再跑）：自 2023-01 起每半年切一刀，只用切點前資料跑 combo_chip 組合搜尋與兩套門檻（寬鬆＝watch 或 good；嚴格＝good），切點後半年新資料逐一重測：效果>0 且同位置 p<0.10＝有效、效果≤0＝失效、其餘不明；誤放＝放行但失效、誤殺＝擋下但有效。寬度／最大痛點／GEX 要本機 --data，Actions 上不測。
- 首次結果（2026-12-24，8 段）：寬鬆放行 28 次→後段有效 1、誤放 15、不明 12（誤放率 93.8%）；嚴格放行 4 次→有效 1、誤放 1、不明 2（誤放率 50%）。嚴格比寬鬆多擋的組合裡後段有效 0 次（沒有多出來的誤殺）；擋下組合在新資料有效比例 12.2%，接近亂數 10%。白話：寬鬆門檻放行的組合幾乎都撐不過新資料，只適合當觀察；嚴格門檻沒多殺掉好訊號。注意：嚴格唯一 good「下跌中繼 K<D」在 2026-07 之後半年新資料失效（效果 −16.7、9 段），Muse 對帳時請一併看 combo_chip 凍結後前向。
- 富邦 Neo SDK：使用者要求升級 2.5.0，查證電腦已是 fubon_neo 2.5.0（2026-12-23 17:51 安裝），今天 08:04 起的後端即此版、選擇權 290 檔即時正常，無需變更。
- 燈號、推播、config、帳密未動。

## 2026-12-24 晚 POC 成本區資料新鮮度修正（Muse，觀察層、不進燈號）
- 問題：PR #270 初版 poc.json 台指期停在 2026-12-23 收 37,391（kline_d 期交所日盤未公布），台積電 2,115／中華電 169.5 是 12/24 盤中未收盤價（multik 12:19 部分量 bar），updated=max 日期掩蓋不一致；15:02 回報「台指期下方成本區 36,726（-1.8%）已進 2% 觀察距離」不成立。
- 已自癒部分：15:14 update.yml（PR #270 merge push 觸發）盤後重算 poc.json 至 12/24 收盤——台指期 38,306、上方 39,382（+2.81%）、下方 37,280（-2.68%，納入 12/24 量價後由 36,726 上移）；台積電 2,120、上方 2,150（+1.43%）、下方 2,015（-4.94%）；中華電 170、下方 165.6（-2.57%）、上方無量峰。事件清單未新增（12/24 無觸發）。
- 本次修：poc_cost.py 15:00 前不納入當日未收盤 K（防盤中 push 觸發 workflow 把部分量 bar 寫進量價分佈/事件）、updated 改記三標的最舊日期；poc.js v2 資料截至日明標＋日期不一致警示（休市期間顯示 12/24 收盤、不誤認即時）；accuracy v70／STRATEGIES 靜態讀數更新至 12/24 收盤。daily_settle 路徑檢查：workflow 先 build_kbars/build_multik 再 daily_settle→poc_cost.live() 重算，中繼同步只推 relay.json/watch_minute，不會把舊值寫回。燈號未動、backend 不用重開。
## 2026-12-25 01:37 D 項門檻對帳定稿（Muse）
- 對帳：重跑 backtests/threshold_compare.py（selftest 過），輸出與 docs/data/threshold_compare.json（2026-12-24）逐字一致：寬鬆放行28（有效1/誤放15/不明12、誤放率93.8%）、嚴格放行4（有效1/誤放1/不明2、誤放率50.0%）、嚴格多擋24次其中後段有效0次、被擋組合新資料有效12.2%（112/918，亂數約10%）。嚴格4次放行全是同一個組合「下跌中繼 K<D」不同切點重複計：2023-07後有效（8段效果+82.6）、2026-07後失效（9段、62.9% vs 對照68.2%、效果-16.7），另2次不明（跌勢天數不足40天測不出）。
- 定稿決策：**嚴格門檻採用為進燈號的必要資格，寬鬆只進觀察**。理由：寬鬆放行幾乎全撐不過新資料（15/16誤放），嚴格沒多殺好訊號（多擋24次有效0次）。但嚴格樣本極小（4次同一組合、明朗結果只有2次），50%不可當精確值，所以過嚴格≠自動進燈號：還要凍結後新樣本滿20段且命中率仍高於同位置對照，才提案進燈號。
- 現行組合處置：combo_chip 唯一 good「5日線在20日線下＋P/C近一年最低20%＋外資選擇權偏空」凍結2026-12-23、凍結後新樣本0段，維持盤後推播、不進燈號。K<D 單項降純觀察、不具進燈號資格（trend_cont 本來就是 watch、不推播，無需改程式）；「價格動能4項同向」組合（77段、BH通過）是另一套檢定，不受影響、維持有效推播。
- 更新：⑦準確度新增「進燈號資格門檻定稿」條目（accuracy v71）、中繼觀察中與 combo good 條目註記定稿與 K<D 失效數字。燈號、推播、config、帳密未動，backend 不用重開。每週六 weekly.yml 繼續重跑報表，數字明顯變差再複查定稿。

## 2026-12-25 03:25 每小時／開盤前／盤後推播改送 Telegram（Claude，分支 claude/tg-scheduled-push，Claude 自行合併）
- 起因：12/24「統一都用同個bot」只改到預警，這三個還從 Claude 雲端排程跳；使用者 12/25 同意改由電腦送原本的 bot 私訊。
- 做了什麼：新增 backend/sched_push.py（時段、去重、失敗重試；內容仍由 push/push.py 產生，時段與雲端排程相同），relay_sync.py 在同步之後呼叫；config `"sched_push": false` 可關。push.py 補期交所憑證備援（只關 X509 嚴格檢查，仍驗證憑證鏈與網域），否則電腦上抓不到期交所報價會靜默不送；另加 PUSH_WAIT 環境變數，雲端行為不變。
- 證據：test_sched_push 7 項、原後端測試全過；三種訊息都實跑／模擬過。**未驗證**：使用者電腦上的憑證備援、真實 TG 發送、部署。燈號、判讀數字、config 未動。
- 下一步：見「待接手事項」第一條。
