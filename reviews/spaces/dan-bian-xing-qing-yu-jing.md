# 單邊行情預警
- slug：dan-bian-xing-qing-yu-jing
- 匯出時間：2026-12-24 09:29（Asia/Taipei，任務時間）
- 查核方式：本子代理的 artifact 工具僅開放 restore，`artifact.list_actions`／`artifact.inspect`／invoke 未開放，無法實呼叫唯讀 action；改以唯讀方式讀取空間原始碼中定義的唯讀 action 名稱（getDashboard/getState/getHome 等）及其背後 app.db（sqlite mode=ro&immutable=1），未改空間內容。第一屏即時渲染畫面查不到（無 inspect），以下為 get* action 背後資料摘要。

## 第一屏／頁面內容摘要
- 空間說明：台股與美股分開的單邊行情預警儀表板，綠黃紅燈、訊號讀數、目標區與確認步驟。唯讀 action：getDashboard。
- 最新快照（trade_date 2026-12-23）：台股黃燈、風險分 6.0、方向「警戒單邊往下（尚未確認）」、加權收 37,271.13，標題「日K格局未翻多、多訊號偏空，但短線反彈未破，提早警戒不是立刻看空」；美股綠燈、風險分 2.0、「無單邊警戒」、指數收 143.13（SOXX 口徑）。
- 預警機（12/24 檢查紀錄）：下行 0.5 分（僅 SKEW>140＋VIX<18）綠燈、上行觀察 0 分；合成黃燈洗盤；台法人 PCR_OI 缺資料未計分（空間已標明）。
- 資料量：snapshots 6（台美各 12/21–12/23）、settlements 18、opt_log 23、weight_versions 11（active v11-confirm-bottom）、cases 5、checks 4。

## 最後更新時間
- snapshots checked_at：2026-12-24 07:32 台北；checks 最新 scheduled done，message「台股 2026-12-23 yellow燈、美股 green燈、預警機下行0.5分green燈、上行觀察0分」。

## 主張／結算狀態
- settlements 分布：台股 1日 hit1/miss1/pending1、5日 pending3、20日 pending3；美股 1日 false_alarm1/miss1/pending1、5日 pending3、20日 pending3。
- 最近結算：12/22 台股黃燈→1日 -3.61% hit（領先 1 日）；12/22 美股黃燈→1日 +1.79% false_alarm；12/21 台美黃燈→1日 -2.16%／-4.68% 皆 miss（漏報）。
- 未結算：12/23 台美快照 1/5/20 日全 pending，及 12/21、12/22 的 5/20 日 pending。

## 相關排程最近 3 次
- 無 owner=space:dan-bian-xing-qing-yu-jing 的排程（cron.list 查無）；名稱相關：dan-bian-xing-qing-daily-warning（單邊行情預警每日更新與黃紅燈通知，每日 07:12，owner=goal:goal-9）：2026-12-24 07:12:42 succeeded；2026-12-23 07:12:42 succeeded；2026-12-22 07:12:42 succeeded。

## 查不到的欄位
- 第一屏即時渲染畫面（artifact.inspect 未開放）；space-owner 排程（無，以名稱相關 job 代替並註明）。
