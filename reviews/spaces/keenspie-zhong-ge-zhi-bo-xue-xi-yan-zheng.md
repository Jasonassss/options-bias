# keenspie 塚哥直播學習驗證

- 名稱：keenspie 塚哥直播學習驗證
- slug：`keenspie-zhong-ge-zhi-bo-xue-xi-yan-zheng`
- 匯出時間：2026-12-24 09:29（台北時間）
- 空間說明（space.json）：YouTube 頻道 keenspie（群益期貨黃傳盛/塚哥）直播內容的持續分析、學習與主張驗證獨立空間。
- 讀取方式：本子代理的 artifact 工具僅有 `artifact.restore`，`artifact.list_actions`／`inspect`／invoke 不可用；改以唯讀方式讀原始碼（唯讀 action 為 `getDashboard`，未呼叫寫入類 action）與 `app.db`（sqlite `mode=ro`）。未修改空間內容。

## 第一屏／頁面內容摘要

- 頁面區塊：KeensPie 塚哥《盤中速解讀》直播學習與驗證、準度拆開看（觀念價值 vs 喊單）、待驗證主張、突發觀念、最新判讀、「崩盤前，他有沒有預警？」、章節重點、驗證條件／證據。
- 資料量：lives 48 場（analyzed 24、pending_subtitle 24）、concepts 76 條、claims 64 條、candidates 5 項、check_runs 13 筆。
- 最近直播/影片：
  - 2026-12-23「期貨新手 7 大錯誤【期貨從零開始 EP05】」analyzed（主講品嫺、非塚哥本人，無行情喊單；核心：先決定可承受虧損與停損距離、再決定部位大小）。
  - 2026-12-23「台股還能漲嗎？塚哥聊聊天 20261223」pending_subtitle（已轉私人，只保留標題、不編造內容；12/24 早上複查仍私人）。
  - 2026-12-22「台股重挫853點！美國祭出史上最全面晶片管制…盤中速解讀」pending_subtitle（無中文逐字稿，僅英文自動字幕）。
  - 2026-12-21、2026-12-18 盤中速解讀同為 pending_subtitle。
- 候選整合項（candidates，皆 candidate）：負 Gamma／選擇權到期效應提醒（high）、被動賣壓清單（high）、RSI 背離偵測（mid）、W 底加碼配置表（mid）、進場前風險檢查清單（停損距離→口數，low，2026-12-23 新增）。

## 最後更新時間

- 最近 check_run：2026-12-24 08:36:31（台北）早上隔日補抓，無新直播；待補 4 場複查皆維持 pending_subtitle；主張無到期可判定者，#59 補 12/23 ANT 收152.91 仍未破155.99前高、維持待驗證。
- claims 最大 updated_at：2026-12-24 08:36:25（台北，換算自 epoch ms）。
- 最近 lives created_at：2026-12-23 23:37:04（EP05 登錄）。

## 主張／結算狀態

- 統計（claims.status）：correct 19、partial 21、wrong 7、pending 17（共 64）。
- 最近日期未結算（pending 節錄）：
  - id4（2026-12-18）2027 年 AI 行情大分化，verify_by 2027-12-31。
  - id3（2026-12-18）記憶體報價下滑會影響相關股價，verify_by 2027-01-15。
  - id59（2026-12-17）Anthropic 12/21納入納指100可能是短線高點，verify_by 2027-01-15（12/23 收152.91仍低於12/18高155.99，初步成立未定版）。
  - id2（2026-12-17）台股真的落底、W 底成立，verify_by 2027-01-15。
  - id1（2026-12-17）聖誕行情來了（年底行情偏多），verify_by 2026-12-31。
  - 其餘 pending 多為 2027–2028 長期主張（折舊壓獲利、股票供給潮、私募信貸等）。
- 最近已結算代表：id58（2026-12-17）超賣技術性反彈非確認落底=correct；id60 日銀/日圓干預引爆點=partial（引爆未發生）。

## 相關排程最近 3 次紀錄

### keenspie-live-evening-check（owner=space:keenspie-zhong-ge-zhi-bo-xue-xi-yan-zheng，weekly Mon–Fri@22:45，啟用中）
- 2026-12-23 22:45 CST：succeeded（invoke refreshCheck）
- 2026-12-22 22:45 CST：succeeded
- 2026-12-21 22:45 CST：succeeded

### keenspie-live-morning-catchup（owner=space:keenspie-zhong-ge-zhi-bo-xue-xi-yan-zheng，weekly Mon–Fri@08:20，啟用中）
- 2026-12-24 08:20 CST：succeeded（invoke refreshCheck）
- 2026-12-23 08:20 CST：succeeded
- 2026-12-22 08:20 CST：succeeded

### keenspie-stream-check（名稱相關，owner=goal:keenspie，weekly Mon–Fri@23:35:39，啟用中）
- 2026-12-23 23:35:39 CST：succeeded（聊聊天轉私人、EP05 已登錄）
- 2026-12-22 23:35:39 CST：succeeded（無新內容需通知）
- 2026-12-21 23:35:39 CST：succeeded（新直播 pending_subtitle）

### keenspie-backfill-retry（名稱相關，owner=goal:keenspie，daily@03:31:44，啟用中）
- 2026-12-24 03:31:44 CST：succeeded（trigger=dependency_probe，result_summary 為空）
- 2026-12-23 03:31:44 CST：failed（YouTube 字幕 HTTP 429，待補仍 21 場）
- 2026-12-22 03:31:44 CST：failed（同上 429）

## 查不到／缺口

- artifact 第一屏即時渲染畫面查不到（工具不可用）；以上為 getDashboard 資料來源唯讀摘要。
- pending_subtitle 24 場內容查不到（空間明示：轉私人／無中文字幕，只記標題不編造）。
