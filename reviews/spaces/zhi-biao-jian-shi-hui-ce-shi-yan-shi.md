# 指標檢視回測實驗室（zhi-biao-jian-shi-hui-ce-shi-yan-shi）
- 匯出時間：2026-12-24（台北，Asia/Taipei；任務時間約 09:29 CST）
- 查證方式與限制：本子代理的 artifact 工具僅有 `artifact.restore`，`artifact.list_actions`／`artifact.inspect` 不在可用工具清單（實測回 Unknown tool），故無法以 artifact 唯讀 action／inspect 查第一屏。改以本機唯讀檔案實查：`~/workspace/ts-spaces/<slug>/space.json`、`server/src/actions.ts`（唯讀 action 名稱）、`app.db` 以 SQLite `mode=ro` 唯讀查詢；未呼叫任何寫入 action、未改空間內容。第一屏實際渲染畫面查不到（明標），以下為空間描述＋唯讀資料表最新值摘要，不等同目視第一屏。

## 第一屏／頁面內容摘要
- space.json 描述：定時檢視、修正與優化看盤軟體技術分析指標，用真實行情回測並記錄即時判斷；綁定 options-bias。
- 唯讀 action：getDashboard、listOptimizationLab（另 refreshMarket／dailyReview／runBacktest／runOptimizationCycle 等未呼叫）。
- market_snapshots 7 檔（as_of 2026-12-24T00:40–00:42Z＝台北 08:40–08:42，bar_date 標 2026-12-22）：0050.TW 87.05 偏空（-3）、2330.TW 2065 偏空（-3）、SPY 734.44 偏多（+3）、QQQ 677.26 偏多（+3）、SOXX 143.13 中性偏多（+1）、SOXL 40.05 中性偏多（+1）、SOXS 35.91 偏空（-7）。註：price 與 12/23 收盤一致但 bar_date 標 12/22，並記不修正。
- indicators 15、backtest_runs 611、judgments 182、optimization_runs 3、reviews 12。
- 最新 review id12：每日優化循環，13 策略×9 標的，12 個不準標待修正、1 個列觀察。
- optimization_runs 最新 run_date 2026-12-23：無新採用、做空類維持不行、sweet/斐波維持複核中；inventory 128（方向47/轉折45/價位19/籌碼即時17），分級可用4/普通36/不行32（payload 截斷，餘查不到）。

## 最後更新時間
- market_snapshots updated_at 約台北 2026-12-24 08:43；reviews 最新 created_at 台北 2026-12-24 08:43:09。
- optimization_runs 最新 updated_at 對應 run_date 2026-12-23（12/24 08:45 優化排程已跑，但 optimization_runs 未見 12/24 新筆，明標）。
- 第一屏實際顯示最後更新字樣：查不到（無 artifact.inspect）。

## 主張／結算狀態
- judgments 182 筆 outcome 全為「待驗證」，已結算 0 筆（DB 分組實查）。
- 最近未結算：id175–182 SOXS 偏空系列（signal_date 2026-12-22，price 37.76，理由含燈號偏空-7、短均在長均下、MACD/KD 偏空等），eval_date／eval_return 皆空。
- options-bias 回測排程摘要另稱 verify_log 已更新至 12/23、sweet/斐波維持◎複核中，但實驗室 judgments 未結算，兩口徑分開記。

## 相關排程最近 3 次紀錄
- owner=space:zhi-biao-jian-shi-hui-ce-shi-yan-shi：zhi-biao-lab-daily-review（daily 14:15:47）、zhi-biao-lab-optimization-cycle（daily 08:45）；名稱相關：options-bias-backtest-daily（08:35，owner goal:options-bias，寫入實驗室）。
- zhi-biao-lab-daily-review：2026-12-23 14:15:47 succeeded（dailyReview）；12/22 14:15:47 succeeded；12/21 14:15:47 succeeded。
- zhi-biao-lab-optimization-cycle：2026-12-24 08:45 succeeded（runOptimizationCycle，started 08:43）；12/23 08:35 succeeded；12/22 08:35 succeeded。
- options-bias-backtest-daily：12/24 08:35 failed（repo 未通過執行風險檢查，未跑 daily_settle/walk-forward，待使用者同意補跑；evaluatejudgments=0）；12/23 08:35 failed（部分完成、管線落後未修）；12/22 08:35 failed（管線標籤未修、待授權）。
