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

## 目前狀態（2026-12-20 更新，Muse）
- 正式站 https://jasonassss.github.io/options-bias/ ，main 最新 PR #49（鄭詩翰均線）＋BC/SC/BP/SP四象限施工（籌碼表白話判讀＋即時提醒）；紫線OP籌碼突破（自家版）施工中，見交接紀錄。
- 已上線：法人燈號+百分位、每日決策/市場溫度、K線（50/200、雲帶、KD、布林、通道含寬度上限試行、關鍵價位自動判斷、W底、K棒、亞當、艾略特ABC、劇本看板、量價、MACD、多週期、溫度分桶、盤整結構、月線死叉、外資未平倉檢驗）、個股分頁、富台/摩台/費半/VIX/夜盤、OP籌碼流估算、準確度頁。
- 每日 08:35（Asia/Taipei）Muse 排程跑全指標回測+三週期判斷驗證+修正不準項；每週六 08:00 補更新週五夜盤/美股資料。
- 群益 API 已真連上（2026-12-20 18:37 使用者電腦 health 實測）：state=subscribed、已訂閱 123 檔、login_rc=0 SK_SUCCESS、last_quote_at 18:37:23、build=2026-12-20-diag2。後端在使用者電腦 Documents\options-bias\backend\，啟動檔目前叫 run_backend_new.bat（ASCII 版），黑色視窗不要關；重開前先關掉舊後端，避免舊程序佔 8765 port 讓 health 由舊版回答（曾發生）。後端未開時網站退回盤後資料並誠實標示。盤中即時判斷（OP籌碼流、尾盤訊號）準度追蹤已開始，標 API即時，與盤後訊號分開驗證。
- 2026-12-18 基準：日盤收 38,757，夜盤收 39,571（+814），燈號強烈偏多，溫度 56.3 中性。

## 待接手事項
- [x] 群益 API 已接通（2026-12-20 18:37 health subscribed 123 檔）；盤中判斷準度追蹤已開始（API即時標記、與盤後分開驗證），每日 08:35 回測排程納入即時判斷紀錄。盤中首次即時價與網站徽章待下個交易日盤中再確認一次。
- [ ] 通道寬度上限（現價12%）試行中，每日回測追蹤，沒改善就移除。
- [x] T字報價程式兩功能（大小微台價差警示、跌停價以下 Put 檢查）已直接做進 options-bias（2026-12-20），不再等 Claude 檔案；Claude 獨立程式若之後上傳再評估合併。

## 交接紀錄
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
- 2026-12-20 Muse BC/SC/BP/SP四象限＋賣方牆：決策頁OP卡新增四象限判讀（BC+SP偏多/SC+BP偏空/BC+BP買方主導/SC+SP賣方主導，強度0-100）、逐履約價SC壓力牆/SP支撐牆前3名、接近牆（≤0.3%）與翻象限橫幅+聲音提醒（30分鐘不重複、可關閉）、每日象限與牆記錄供08:35隔日驗證、⑦準確度待驗證。後端 op_flow 新增 by_code 權利金、quadrant/walls 輸出，build=2026-12-20-bcsp-walls-quadrant，需重開後端生效（不重開前端用舊by_code口數近似牆）。燈號未動、只台股。
