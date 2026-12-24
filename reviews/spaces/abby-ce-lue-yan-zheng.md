# Abby 策略驗證
- slug：abby-ce-lue-yan-zheng
- 匯出時間：2026-12-24 09:29（Asia/Taipei，任務時間）
- 查核方式：本子代理的 artifact 工具僅開放 restore，`artifact.list_actions`／`artifact.inspect`／invoke 未開放，無法實呼叫唯讀 action；改以唯讀方式讀取空間原始碼中定義的唯讀 action 名稱（getDashboard/getState/getHome 等）及其背後 app.db（sqlite mode=ro&immutable=1），未改空間內容。第一屏即時渲染畫面查不到（無 inspect），以下為 get* action 背後資料摘要。

## 第一屏／頁面內容摘要
- 空間說明：Abby 雙平台（Threads @abby.crycry＋X @abbycrycry）台指策略獨立驗證，含手法、主張驗證、準度、覆蓋進度與三條守則複製進度。唯讀 action：getState。
- 資料量：claims 11、records 13。
- 主張分布（皆本人）：對 1、部分對 2、待驗證 6、不計入 2。
- 覆蓋：Threads 每日增量追蹤中（cursor 2026-12-24T08:48+08:00）；聊天室每日增量（成員與本人分開，「台股養猴子」2026-12-24 08:15 結束）；X 分批回溯中但 0/約1,620、cursor 無、種子文 HTTP 403、最後成功讀取無。
- 最新紀錄（2026-12-24）：Threads 無新主文、聊天室 Abby 無新方向價位（成員說法不計入）；12/23 大跌兌現大格局看空／不信 V 轉一側，夜盤反彈收 38,162 未站回 38,500/39,000；CTA 代理分數台股 1/10、SPY 6、QQQ 4、SOXX 3（資料日 2026-12-23），不接刀不追空。

## 最後更新時間
- meta last_checked_at：2026-12-24T00:49:16Z（台北 08:49）；x_updated_at 同。

## 主張／結算狀態
- 最近已結算：12/18 大格局看空短線偏多＝部分對；守則二動能 Tempo＝對；守則一低流動性掃盤＝部分對。
- 待驗證：CTA 量化（台1/SPY6/QQQ4/SOXX3）、BTC 90,000 與 QQQ 620 門檻、SQQQ 避險表達、不信 V 轉（以上 X 主張原文日期未核對）、守則三保本出場、低流動性不亂掛單。
- 不計入：6600 標的未明；12/23 09:57 斐波 0.5 標的未知、無錨點價位，不可結算。

## 相關排程最近 3 次
- abby-space-daily-refresh（owner=space:abby-ce-lue-yan-zheng，每日 08:47）：2026-12-24 08:47 succeeded；2026-12-23 08:40 succeeded；2026-12-22 08:40 succeeded。
- abby-daily-verify（Abby每日追蹤驗證，每日 08:40）：2026-12-24 08:40 failed（部分完成，X 403 未確認待補）；2026-12-23 08:40 succeeded；2026-12-22 08:40 succeeded。

## 查不到的欄位
- 第一屏即時渲染畫面（artifact.inspect 未開放）；X 原文內容（HTTP 403，空間內亦標未確認）。
