# 脆弱反彈預警驗證
- slug：cui-ruo-fan-dan-yu-jing-yan-zheng
- 匯出時間：2026-12-24 09:29（Asia/Taipei，任務時間）
- 查核方式：本子代理的 artifact 工具僅開放 restore，`artifact.list_actions`／`artifact.inspect`／invoke 未開放，無法實呼叫唯讀 action；改以唯讀方式讀取空間原始碼中定義的唯讀 action 名稱（getDashboard/getState/getHome 等）及其背後 app.db（sqlite mode=ro&immutable=1），未改空間內容。第一屏即時渲染畫面查不到（無 inspect），以下為 get* action 背後資料摘要。

## 第一屏／頁面內容摘要
- 空間說明：台股脆弱反彈預警獨立驗證，五成分脆弱分數 0–5 與分級、成分白話讀數、歷史、回測結論與前向結算。唯讀 action：getState。觀察層、不進燈號。
- 目前快照（資料日 2026-12-23，freeze 2026-12-24）：分數 2/5、等級「留意」、收 37,271.13、MA20 38,986。
- 成分：量增上漲 0（單日 -3.61%、量比 1.002）；跌破 MA60 隧道 1（MA60 42,811、隧道 41,823/41,367 下方）；基差偏高 0（基差 120 點、0.322% < p85 0.744%）；急漲 0（5 日 +1.1%）；外資淨空 1（-98,603 口 < p20 -87,251）。
- 近史：12/21 滿分 5、12/22 分數 3、12/23 分數 2；win5_max 5。
- 回測誠實結論（空間內）：2019–2026/11，≥3 分樣本外抓到 22–41%、假警報約 67%、亮燈 5–18%；未通過樣本外驗證、不進燈號，前向累積連續 3 個月優於現有 H1／R2 才提案。

## 最後更新時間
- snapshot fetched_at／last_attempt_at：2026-12-24 06:38 台北；資料 updated 2026-12-23；last_error 無。

## 主張／結算狀態
- 前向結算（since 2026-12-24）：episodes_ge3 0、hit 0、false_alarm 0、pending 0、events 0、caught 0、missed 0；尚無前向樣本。
- 12/23 當日 event1/3/5 皆 null（待後 1/3/5 日結算）。
- optimization_log 1 筆（2026-12-24 建主題＋觀察卡上線 options-bias PR #242，每日 08:35 結算記錄）。

## 相關排程最近 3 次
- cui-ruo-fan-dan-space-daily-refresh（owner=space:cui-ruo-fan-dan-yu-jing-yan-zheng，每日 08:40）：僅 1 次紀錄，2026-12-24 08:40 succeeded。
- fragile-rebound-daily-check（脆弱反彈預警每日盤後檢查，每日 15:40）：無執行紀錄（cron.runs 回空）。
- fragile-rebound-weekly-review（每週五 16:30）：無執行紀錄（cron.runs 回空）。

## 查不到的欄位
- 第一屏即時渲染畫面（artifact.inspect 未開放）；fragile-rebound 兩排程執行紀錄（無）。
