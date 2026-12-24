# 加密胡適策略驗證

- 名稱：加密胡適策略驗證
- slug：`jia-mi-hu-shi-ce-lue-yan-zheng`
- 匯出時間：2026-12-24 09:29（台北時間）
- 空間說明（space.json）：加密胡適技術分析的獨立驗證空間，追蹤其VIX抄底等主張、準度與複製進度。
- 讀取方式：本子代理的 artifact 工具僅有 `artifact.restore`，`artifact.list_actions`／`inspect`／invoke 不可用；改以唯讀方式讀原始碼（唯讀 action 為 `getState`，未呼叫寫入類 action）與 `app.db`（sqlite `mode=ro`）。未修改空間內容。

## 第一屏／頁面內容摘要

- 第一屏主軸：VIX 突破 51.60 預警線離現值還很遠，觀察窗 2027 年至 2028 年 3 月前；階梯：40.20 既有線非觸發 → 51.60 突破預警 → 約66.3 歷史極端 → 81–86 歷史抄底區 → 127.68 閉眼買。
- meta：vixValue=15.68、vixStatus=「VIX 未觸發」、vixDate=2026-12-24（追蹤紀錄註明為 2026-12-23 美股收盤 15.68）；judgmentAsOf=2026-12-22；lastUpdated=2026-12-22；lastCheckStatus=limited，lastCheckMessage=「限流或來源讀不到，已停止硬抓，待下次補查」。
- 頁面區塊：一句話總評（算不出命中率）、待驗證主張／已命中、事前命中率 0%、作者是誰（@MC-si3rr）、怎麼用這頁。
- 資料量：claims 9 條、tracking_logs 7 條、meta 8 筆。
- 最近紀錄：id7（2026-12-24）YouTube 限流待補、VIX 15.68 未觸發；id6（2026-12-24）FB 新文「台灣指數可以等到元旦過後再看了」（12/23 12:22）、YouTube 限流待補。

## 最後更新時間

- meta `lastCheckedAt`：2026-12-24T01:04:50.050Z（= 台北 2026-12-24 09:04:50），狀態 limited。
- meta `lastUpdated`／`judgmentAsOf`：2026-12-22（主張判讀截至日未因限流推進；12/24 僅更新已知價位距離）。
- 最近 tracking_log created_at：2026-12-24 09:04:49（台北）。

## 主張／結算狀態

- 統計（claims.status）：pending 6、hit 2、historical 1（共 9）。hit 2 條皆為作者自述（ETH 1914／2220，無分母、不計命中率）；事前主張尚無結算樣本。
- 未結算（pending）：
  - id9（2026-12-22）加權日線實體收上40,350後做右邊倒U，彈向缺口45,000-47,000；12/23 收37,271.13 未觸發，距 40,350 差 3,078.87 點。
  - id8（2026-12-20）台指日線實體收上40,300 → 之後4~6個月走12345路線；期限約至2027-01-20，未觸發。
  - id5（2026-12-19）41.5 抄底 CRCL；12/23 收約46.8（+12.8%），原主張無目標價與期限，維持待驗證不結算。
  - id3 時間窗：2028/03 前未破51.60則失效；id2 VIX到127.68以上閉眼買；id1 VIX突破51.60=底部形態往上噴預警（現值15.68，距51.60差35.92點）。
- historical：id4 破約66.3／到81–86抄底（歷史樣本 2 次，不計命中率）。

## 相關排程最近 3 次紀錄

### jia-mi-hushi-space-daily-refresh（owner=space:jia-mi-hu-shi-ce-lue-yan-zheng，daily@09:02，啟用中）
- 2026-12-24 09:02 CST：succeeded（invoke refreshTracking）
- 2026-12-23 08:55 CST：succeeded
- 2026-12-22 08:55 CST：succeeded

### jiami-hushi-daily-verify（名稱相關，owner=goal:goal-7，daily@08:55，啟用中）
- 2026-12-24 08:55 CST：failed（worker 回報未完成：FB 新文已讀、YouTube 限流覆蓋有缺口）
- 2026-12-23 08:55 CST：failed（同上，YouTube 限流待補查）
- 2026-12-22 08:55 CST：succeeded

### jiami-hushi-40350-breakout-alert（名稱相關，owner=goal:goal-7，weekly Mon–Fri@14:15:47，啟用中）
- 2026-12-23 14:15:47 CST：succeeded（result_summary 為空）
- 其餘最近紀錄：查不到（僅回 1 筆）

## 查不到／缺口

- artifact 第一屏即時渲染畫面查不到（工具不可用）；以上為 getState 資料來源唯讀摘要。
- YouTube 新影片／留言：空間紀錄明示 12/24 限流未確認，待補查（非匯出時新查）。
- jiami-hushi-40350-breakout-alert 僅 1 筆 run 紀錄，不足 3 筆部分查不到。
