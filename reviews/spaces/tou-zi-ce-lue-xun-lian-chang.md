# 投資策略訓練場（tou-zi-ce-lue-xun-lian-chang）
- 匯出時間：2026-12-24（台北，Asia/Taipei；任務時間約 09:29 CST）
- 查證方式與限制：本子代理的 artifact 工具僅有 `artifact.restore`，`artifact.list_actions`／`artifact.inspect` 不在可用工具清單（實測回 Unknown tool），故無法以 artifact 唯讀 action／inspect 查第一屏。改以本機唯讀檔案實查：`~/workspace/ts-spaces/<slug>/space.json`、`server/src/actions.ts`（唯讀 action 名稱）、`app.db` 以 SQLite `mode=ro` 唯讀查詢；未呼叫任何寫入 action、未改空間內容。第一屏實際渲染畫面查不到（明標），以下為空間描述＋唯讀資料表最新值摘要，不等同目視第一屏。

## 第一屏／頁面內容摘要
- space.json 描述：丟連結分析能否為你所用；含策略庫、行情、總經週期（Minervini 主張、遠期本益比、美股廣度、阿克曼 13F、海伊 SPX 阻力共振、HTF 大週期動能、定位／逼空追蹤）、台美多空轉折訓練、選擇權訓練；策略卡每日驗證欄位（主張／判定日／狀態／證據／最後檢查日）；第一屏「立即檢查最新」，資料落後標「已過期·落後N個交易日」、策略卡未今日檢查標「待今日檢查」。
- 唯讀 action（actions.ts）：getHome、getCase、getOptionsTraining、listStrategiesForVerification、getAckman、getBreadth、getMacroCycle、getForwardPE、getResonance、getPositioning、getHtf（另有 refresh*/save* 等寫入類，本次未呼叫）。
- 行情最新（quotes，as_of 2026-12-23）：0050.TW 87.05（-3.759%）、2330.TW 台積電 2065（-3.7296%）、2317.TW 鴻海 219.5（-2.6608%）、2454.TW 聯發科 3510（-5.8981%）、SPY 734.44（+0.7877%）、QQQ 677.26（+1.2059%）、NVDA 140.81（+4.3578%）等 14 檔。
- 定位／逼空判讀：verdictAsOf 2026-12-24，判讀「燃料消耗中、接力初步未確認」（資料至 12-23 收盤）；lastCheckedAt 2026-12-24T07:33:00+08:00。
- 資料表規模：strategies 120、cases 20、option_questions 20、breadth_snapshots 1464、htf_snapshots 506、resonance_snapshots 123、link_analyses 0。

## 最後更新時間
- home_meta quoteCheckedAt：2026-12-23T23:56:07.540Z（台北 2026-12-24 07:56）。
- 策略卡 last_checked_at 最新：2026-12-24 09:02 台北（epoch 1798074120000）。
- breadth/macro/pe/htf/resonance lastRefreshAt 約 2026-12-23T23:06–23:13Z（台北 12/24 07:06–07:13），dataDate 2026-12-23。
- 第一屏頁面實際顯示的「最後更新」字樣：查不到（無 artifact.inspect）。

## 主張／結算狀態
- strategies 120 張狀態分布：進行中 69、僅框架-回測中 26、僅觀念-事件觸發 9、已失效 8、已結算-正確 4、已結算-錯誤 4。
- 最近新增／未結算（進行中，judge_date 多為「持續追蹤」，last_checked 2026-12-24 09:02）：id120 二哥夜盤法人流量換算（外資+222、自營-150）；id119 布萊恩利空鈍化三確認＋新應材打底；id118 V杯杯 12/23 紫色向上反彈波；id117 皓角護盤背離；id116 齊克用費半假突破島型反轉；id115 林浩文外資選擇權籌碼目標 37,660；id113 2026-12-23 收盤統整日週月三層偏空。
- 09:02 驗證排程摘要新結算：id95「12/22 收盤統整日偏空」已結算-正確；id103 徐國華 12/23 盤前震盪已結算-錯誤；id46/54/97/105/107 已失效（見排程紀錄）。

## 相關排程最近 3 次紀錄
- owner=space:tou-zi-ce-lue-xun-lian-chang：tou-zi-ce-lue-daily-refresh（daily 07:56:02）、htf-momentum-daily-refresh（07:12:42）、macro-cycle-daily-refresh（07:05:51）、options-training-daily-generate（07:33:02）、positioning-squeeze-daily-update（07:33:02，另 positioning-auto／spx-resonance／us-breadth 同 owner，本次未逐一查 runs，明標）；名稱相關：tou-zi-ce-lue-strategy-verify-daily（09:02，owner goal:goal-3）。
- tou-zi-ce-lue-daily-refresh：2026-12-24 07:56:02 CST succeeded；2026-12-23 07:56:02 succeeded；2026-12-22 07:56:02 succeeded（皆 refreshDaily）。
- htf-momentum-daily-refresh：12/24、12/23、12/22 07:12:42 CST 皆 succeeded（refreshHtf）。
- macro-cycle-daily-refresh：12/24、12/23、12/22 07:05:51 CST 皆 succeeded（refreshMacroCycle）。
- options-training-daily-generate：12/24、12/23、12/22 07:33:02 CST 皆 succeeded（refreshOptionsTraining）。
- positioning-squeeze-daily-update：12/24 07:33:02 succeeded（SPX 7,378.44 貼共振區下緣、gamma 翻正、判讀不變）；12/23 07:33:02 succeeded；12/22 07:33:02 succeeded。
- tou-zi-ce-lue-strategy-verify-daily：12/24 09:02 succeeded（120 卡全驗證，基準台股 12/23 收 37,271、夜盤 38,162）；12/23 09:02 succeeded（108 卡）；12/22 09:02 succeeded（85 卡）。
- positioning-auto-daily-refresh／spx-resonance-daily-refresh／us-breadth-daily-refresh 最近 3 次：查不到（本次未查，明標）。
