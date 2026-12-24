# 中繼 CTA（上漲＋下跌）（xia-die-zhong-ji-cta）
- 匯出時間：2026-12-24（台北，Asia/Taipei；任務時間約 09:29 CST）
- 查證方式與限制：本子代理的 artifact 工具僅有 `artifact.restore`，`artifact.list_actions`／`artifact.inspect` 不在可用工具清單（實測回 Unknown tool），故無法以 artifact 唯讀 action／inspect 查第一屏。改以本機唯讀檔案實查：`~/workspace/ts-spaces/<slug>/space.json`、`server/src/actions.ts`（唯讀 action 名稱）、`app.db` 以 SQLite `mode=ro` 唯讀查詢；未呼叫任何寫入 action、未改空間內容。第一屏實際渲染畫面查不到（明標），以下為空間描述＋唯讀資料表最新值摘要，不等同目視第一屏。

## 第一屏／頁面內容摘要
- space.json 描述：CTA 量化趨勢跟隨代理分數與上漲／下跌中繼獨立驗證；目前分數白話判讀、歷史回測、前向結算、每日更新優化，只觀察不進燈號。
- 唯讀 action：getState（另 refreshNow／checkLatest／saveCheckNote 未呼叫）。
- snapshots（date 2026-12-23）：TWII 加權 37,271.13、CTA 1/10、RSI 31.2、relay_count 3，判讀「機器賣壓近飽和、追空賠率差、站回 20 日線才觀察翻多」；SPY 734.44、6/10、RSI 49.0，上漲中繼觸發；QQQ 677.26、4/10、RSI 52.1，上漲中繼觸發；SOXX 143.13、3/10、RSI 47.1，中性偏穩。
- check_notes 最新（2026-12-24 08:41 台北檢查，資料日 12/23）：判讀不變、無新觸發；加權 20 日線約 38,986；前向結算 12/23 登錄台股「賣壓飽和觀察」觸發價 37,271.13，10／20 日未到期；回測基準（2005–2026 台股）翻多 n=25、20 日 +1.62%、勝 68% 等（照原文）。

## 最後更新時間
- hatch_refresh_status as_of：2026-12-24T00:41:18.791Z（台北 08:41），error 無。
- snapshots created_at 約台北 2026-12-24 07:05；資料日 2026-12-23。
- 第一屏實際顯示最後更新字樣：查不到（無 artifact.inspect）。

## 主張／結算狀態
- 未結算：2026-12-23 台股「賣壓飽和觀察」前向結算 10／20 日未到期（check_notes）。
- 已結算主張清單：資料表無 claims 表，查不到逐條已結算清單（僅 backtests 4 筆與 check_notes 1 筆）。
- backtests：4 標的 payload 已存（computed_at 見 DB，本次未展開 payload 全文）。

## 相關排程最近 3 次紀錄
- owner=space:xia-die-zhong-ji-cta：xia-die-zhong-ji-cta-daily-refresh（daily 08:35）；名稱相關：zhong-ji-cta-daily-verify（08:40，owner goal:cta）。
- xia-die-zhong-ji-cta-daily-refresh：2026-12-24 08:35:00 CST succeeded（refreshNow）；更早紀錄查不到（cron.runs 僅回 1 筆，history_may_be_truncated=false）。
- zhong-ji-cta-daily-verify：2026-12-24 08:40:00 CST succeeded（result_summary 無）；更早紀錄查不到（僅回 1 筆）。
