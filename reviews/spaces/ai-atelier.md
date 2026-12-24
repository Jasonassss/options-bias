# AI Atelier
- slug：ai-atelier
- 匯出時間：2026-12-24 09:29（Asia/Taipei，任務時間）
- 查核方式：本子代理的 artifact 工具僅開放 restore，`artifact.list_actions`／`artifact.inspect`／invoke 未開放，無法實呼叫唯讀 action；改以唯讀方式讀取空間原始碼中定義的唯讀 action 名稱（getDashboard/getState/getHome 等）及其背後 app.db（sqlite mode=ro&immutable=1），未改空間內容。第一屏即時渲染畫面查不到（無 inspect），以下為 get* action 背後資料摘要。

## 第一屏／頁面內容摘要
- 空間說明：Muse／Claude／ChatGPT 三間工作室額度儀表板，顯示剩餘額度、重置倒數與用量紀錄。唯讀 action：getState（另有 exportData）。
- Muse（免費版，auto）：每週剩 0%，重置 2026-12-25 00:39 台北；額外符元剩餘 35 億；updated_at 2026-12-24 09:22 台北。hatch_refresh_status as_of 2026-12-24T01:22:13Z（台北 09:22）、error 無。
- Claude（Pro，manual）：5 小時剩 100%、每週剩 0%（舊值，weekly_reset_at 2026-12-22 13:00 台北已過）；Duet US$43.12/US$500（2026-12-21 08:08 台北）；status_note：登入失效，顯示 12/21 08:08 舊資料（12/24 09:09 檢查仍未登入）。
- ChatGPT：plan／剩餘／重置皆空；status_note：尚未登入，無法讀取。
- usage_records 8 筆，最新為 Claude five_hour 100%（手動）與 Muse weekly 0%（自動），皆 2026-12-21 前後。

## 最後更新時間
- Muse：2026-12-24 09:22 台北；Claude：2026-12-21 08:08 台北（舊資料）；ChatGPT：查不到（updated_at 空）。

## 主張／結算狀態
- 本空間無主張／結算欄位（用量儀表板）；查不到此類資料。

## 相關排程最近 3 次
- ai-atelier-muse-usage-daily（owner=space:ai-atelier，每 15 分）：2026-12-24 09:21:55 succeeded；09:06:55 succeeded；08:51:55 succeeded。
- ai-atelier-other-ai-usage-2h（Claude/ChatGPT 用量每 30 分）：2026-12-24 09:09:05 failed（claude.ai 需使用者登入，ChatGPT 未登入）；08:39:05 succeeded；08:09:05 succeeded。
- ai-atelier-muse-usage-alert（每小時低量提醒）：2026-12-24 08:46:13 succeeded；07:46:13 succeeded；06:46:13 succeeded。

## 查不到的欄位
- 第一屏即時渲染畫面（artifact.inspect 未開放）；Claude 新週期用量（登入失效）；ChatGPT 全部用量（未登入）。
