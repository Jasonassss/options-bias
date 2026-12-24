# 癡心的三角函數多空整合
- slug：chi-xin-de-san-jiao-han-shu-duo-kong-zheng-he
- 匯出時間：2026-12-24 09:29（Asia/Taipei，任務時間）
- 查核方式：本子代理的 artifact 工具僅開放 restore，`artifact.list_actions`／`artifact.inspect`／invoke 未開放，無法實呼叫唯讀 action；改以唯讀方式讀取空間原始碼中定義的唯讀 action 名稱（getDashboard/getState/getHome 等）及其背後 app.db（sqlite mode=ro&immutable=1），未改空間內容。第一屏即時渲染畫面查不到（無 inspect），以下為 get* action 背後資料摘要。

## 第一屏／頁面內容摘要
- 空間說明：整合 Patreon 作者「癡心的三角函數」Gmail 週結報、Morning Call、台指期波段流與個股文章，判各市場多空與轉換位。唯讀 action：getHome、listEmails、getEmail、searchSignals、getTracking。本匯出不含 gmail_id／Patreon 連結等私人識別資料。
- 資料量：emails 34、signals 270（15 個市場）、outcomes 18（僅台股加權自動結算）。
- 最新信：Morning Call 1224（2026-12-24 06:33 台北）；前一封 Morning Call 1223（12/23 06:34）。
- 12/24 訊號節選：台股加權偏空（價 37,271、轉折 37,752 未收復偏空，失守 37,007 測 36,688）；BTC 偏空（47,114／轉折 47,726）；DXY 偏多（106.336／105.805）；美10年殖利率偏多（5.018%／4.995%）；黃金偏多（3,625.7／3,596.172）；日經、恆生、A50、銅偏多；原油偏空。

## 最後更新時間
- 最新信 sent_at 2026-12-24 06:33 台北；outcomes 最近 updated_at 2026-12-24 07:33 台北（自動結算）。

## 主張／結算狀態
- outcomes：hit 7、miss 9、pending 2。
- 未結算：#261 台股加權 12/24 偏空（尚無主張後收盤，等待結算）；#213 台股加權 2026-11-24 中性主張（不自動判命中，待人工標記）。
- 最近結算：#243 12/23 台股偏空 hit（收 37,271.13 先觸下探目標 38,027）；#232 12/22 miss（收 38,667.49 先跌破轉弱位 39,046）。
- 非台股市場訊號無 outcome 紀錄，結算狀態查不到。

## 相關排程最近 3 次
- chi-xin-taiwan-auto-settle（owner=space:chi-xin-de-san-jiao-han-shu-duo-kong-zheng-he，平日 15:10）：無執行紀錄（cron.runs 回空）。
- chi-xin-san-jiao-daily-gmail-check（每日 07:12）：2026-12-24 07:12:42 succeeded；2026-12-23 07:12:42 succeeded；2026-12-22 07:12:42 succeeded。
- chi-xin-san-jiao-sunday-weekly-check（週日 20:46）：僅 1 次，2026-12-20 20:46:32 succeeded。

## 查不到的欄位
- 第一屏即時渲染畫面（artifact.inspect 未開放）；非台股訊號結算；chi-xin-taiwan-auto-settle 執行紀錄（無）。
