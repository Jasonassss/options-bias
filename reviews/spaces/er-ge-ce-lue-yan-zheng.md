# 二哥策略驗證

- 名稱：二哥策略驗證
- slug：`er-ge-ce-lue-yan-zheng`
- 匯出時間：2026-12-24 09:29（台北時間）
- 空間說明（space.json）：二哥交易筆記台股籌碼策略驗證空間，追蹤主張、手法與不接刀警戒複製進度。
- 讀取方式：本子代理的 artifact 工具僅有 `artifact.restore`，`artifact.list_actions`／`inspect`／invoke 不可用；改以唯讀方式讀原始碼（唯讀 action 為 `getState`，未呼叫寫入類 action）與 `app.db`（sqlite `mode=ro`）。未修改空間內容。

## 第一屏／頁面內容摘要

- 最新判讀（meta `latest_reading`）：夜盤收 38,162 站上 38,000，反彈先成立一半；未站回 38,800、散戶退潮未證實，不接刀黃燈維持（代理判讀）。12/24 09:02 無新籌碼文。
- 警戒：alert_level=yellow；alert_note：不接刀黃燈維持（代理版：BPSC 定義與門檻作者未公開），未站回 38,800，散戶退潮無新讀數證實。
- 關鍵價階梯（節錄）：39,200 站回升級價、38,800 站回才觀察反彈／警戒解除價、38,411（12/23 盤後圖強關）、38,162 台指期夜盤收（12/24 清晨，+798）、38,000 守住反彈成立、37,988（12/23 盤後圖弱關）、37,271 加權收（其後欄位節錄未全列）。
- 手法讀數（節錄）：不接刀警戒黃燈維持（2026-12-24 盤前檢查）；BPSC 偏空壓盤為 12/23 盤後舊圖、12/24 盤前無新圖未更新；BC/SC/BP/SP 四象限賣方牆同為舊圖。
- 頁面區塊：二哥交易筆記（Threads 台股／台指期籌碼）、關鍵價位階梯、驗證成績、手法庫（白話：功能／看多久／後續影響）、複製進 options-bias 進度、主張歷史（含留言）、追蹤紀錄。
- 資料量：claims 6 條、records 6 條、meta 5 筆。
- 最近紀錄：id6（2026-12-24 09:04）每日檢查無新籌碼文、統計 hit2/miss1/open3；id5（08:58）盤前檢查無新主張。

## 最後更新時間

- meta 最新 updated_at：2026-12-24 09:04:13（台北，latest_reading／alert_level／alert_note）；levels_json／method_readings_json 為 2026-12-24 08:58:22。
- 最近 record created_at：2026-12-24 09:04:13（台北）。

## 主張／結算狀態

- 統計（claims.status）：hit 2、miss 1、open 3（共 6）。
- 未結算（open）：
  - id6（2026-12-23 16:10 夜盤）夜盤法人流量外資淨多222、自營淨空150大台；守38,000反彈成立、38,800/39,200升級、跌破37,248反彈失敗；夜盤收38,162，待 12/24 收盤結算當日窗，5/20日窗未到期。
  - id5（2026-12-23 盤後）BPSC 賣方壓＋散戶一路做多：不接刀；站回38,800才觀察反彈；解除條件兩者皆未達成，維持 open。
  - id4（2026-12-23 早盤前）外資回補2,579僅淨空2.5%不等於翻多；未站回38,800/39,200、外資淨空98,603口未轉淨多，維持 open。
- 最近已結算：id3 夜盤流量中性=miss（12/23 重挫 -3.61%）；id2 盤前背離警戒（外資淨空107,488）=hit；id1 BPSC＋散戶做多不追高=hit。

## 相關排程最近 3 次紀錄

### er-ge-space-morning-refresh（owner=space:er-ge-ce-lue-yan-zheng，daily@08:57，啟用中）
- 2026-12-24 08:57 CST：succeeded（invoke requestCheck）
- 其餘最近紀錄：查不到（cron.runs 僅回 1 筆，history_may_be_truncated=false）

### er-ge-space-postmarket-refresh（owner=space:er-ge-ce-lue-yan-zheng，weekly Mon–Fri@15:25，啟用中）
- 2026-12-23 15:20 CST：succeeded（invoke requestCheck；排程標示 15:25、該次 scheduled_for 15:20）
- 其餘最近紀錄：查不到（僅回 1 筆）

### er-ge-daily-verify（名稱相關，owner=goal:goal-12，daily@09:02，啟用中）
- 2026-12-24 09:02 CST：succeeded（result_summary 為空）
- 其餘最近紀錄：查不到（僅回 1 筆）

### er-ge-postmarket-verify（名稱相關，owner=goal:goal-12，weekly Mon–Fri@15:20，啟用中）
- 2026-12-23 15:20 CST：succeeded（盤後檢查完成、空間已更新；當時統計 5 主張 hit2/miss1/open2）
- 其餘最近紀錄：查不到（僅回 1 筆）

## 查不到／缺口

- artifact 第一屏即時渲染畫面查不到（工具不可用）；以上為 getState 資料來源唯讀摘要。
- 上列 4 個排程各自僅有 1 筆 run 紀錄可查，不足 3 筆部分查不到。
