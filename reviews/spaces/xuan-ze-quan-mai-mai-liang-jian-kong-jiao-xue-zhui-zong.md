# 選擇權買賣量監控教學追蹤（xuan-ze-quan-mai-mai-liang-jian-kong-jiao-xue-zhui-zong）
- 匯出時間：2026-12-24（台北，Asia/Taipei；任務時間約 09:29 CST）
- 查證方式與限制：本子代理的 artifact 工具僅有 `artifact.restore`，`artifact.list_actions`／`artifact.inspect` 不在可用工具清單（實測回 Unknown tool），故無法以 artifact 唯讀 action／inspect 查第一屏。改以本機唯讀檔案實查：`~/workspace/ts-spaces/<slug>/space.json`、`server/src/actions.ts`（唯讀 action 名稱）、`app.db` 以 SQLite `mode=ro` 唯讀查詢；未呼叫任何寫入 action、未改空間內容。第一屏實際渲染畫面查不到（明標），以下為空間描述＋唯讀資料表最新值摘要，不等同目視第一屏。

## 第一屏／頁面內容摘要
- space.json 描述：台股選擇權買賣量監控站白話教學與持續追蹤，逐框說明用途、判讀與可信度。註：原站為別人作品，本空間只教學對照。
- 唯讀 action：getLatest、listCheckRecords（另 refreshLatest／addCheckRecord 未呼叫）。
- latest_state snapshot：臺指選擇權週五 W4（TXY，2026-12-28 到期），日盤 2026-12-24，大台 fut 37,910，CALL 本盤 -386／累積 +990，PUT 本盤 -568／累積 -4,199（累積自 2026-12-11），OI 日期 2026/12/23，updated 09:28:28，09:07 金叉，斜率 CALL +4.1/分、PUT -2.3/分；判讀「兩邊淨賣、PUT 賣壓較重＝資金不看跌，偏多但 CALL 買盤未跟上；累積不看跌但不保證當天不跌」。
- 6 卡：CALL 最大未平倉 36,800/4,012、買方大量 37,600/61、賣方大量（壓力牆）38,500/-132；PUT 最大未平倉 37,000/1,287、買方大量 36,400/82、賣方大量（支撐牆）37,500/-194。
- check_records 25 筆，最新 id25（2026-12-24 09:25 台北）：大台 38,023 站回 38,000 上，恢復偏反彈、收紅機率約 55–60%，力道待確認；關鍵價守 38,000、跌破 37,248 反彈失敗看 36,947/36,620、上方 39,000。註：latest_state 09:28 大台 37,910 已回落 38,000 下，與 09:25 紀錄不同時點，並記不合併。

## 最後更新時間
- latest_state fetched_at／last_attempt_at：台北 2026-12-24 09:28:27，last_error 空；snapshot updated 09:28:28。
- check_records 最新 checked_at 2026-12-24 09:25 台北，data_updated_at 09:25:43。
- 第一屏實際顯示最後更新字樣：查不到（無 artifact.inspect）。

## 主張／結算狀態
- 已結算命中：盤後排程摘要稱累計已結算 2 次、命中 2 次（12/21 命中、12/23 強空組合命中；12/22 混合未定不計）。樣本仍少。
- 未結算：12/24 日盤判讀（09:25 偏反彈、09:28 兩邊淨賣偏多）待今日收盤結算；check_records id21–25 為盤中看法變化紀錄，未見結算標記。
- 逐筆結算欄位：check_records 無專門 outcome 欄，結算狀態以排程摘要與 judgment 文字為準，完整逐筆結算表查不到。

## 相關排程最近 3 次紀錄
- owner=space:xuan-ze-quan-mai-mai-liang-jian-kong-jiao-xue-zhui-zong：options-monitor-site-latest-30m（interval 30m）；名稱相關：options-monitor-site-premarket-check（平日 08:20）、options-monitor-site-postmarket-check（平日 15:10）。
- options-monitor-site-latest-30m：2026-12-24 09:30 CST succeeded；09:00 succeeded；08:30 succeeded（皆 refreshLatest；09:30 為排程時間，started 略早）。
- premarket-check：12/24 08:20 succeeded（無重大改變、命中維持 2/2、紀錄 id20）；12/23 08:20 succeeded（方向翻偏空強空組合）；12/22 08:20 succeeded（無摘要）。
- postmarket-check：12/23 15:10 succeeded（訊號命中、累計 2/2）；12/22 15:10 succeeded（混合未定、維持 1/1）；12/21 15:10 succeeded（命中 1/1）。
