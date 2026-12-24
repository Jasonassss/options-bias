# moomoo 指標腳本工坊

- 名稱：moomoo 指標腳本工坊
- slug：moomoo-zhi-biao-jiao-ben-gong-fang
- 匯出時間：2026-12-24（台北時間，約 09:29）
> 匯出方式：本子代理工具清單無 artifact.list_actions／artifact.inspect（呼叫回報 unknown tool），改以唯讀方式讀取空間本機資料（SQLite mode=ro、space.json／index.html），未呼叫任何寫入 action、未改空間內容。

## 第一屏／頁面內容摘要
- 空間用途（space.json）：貼上、改寫與優化 moomoo 指標腳本，保存腳本版本與修改紀錄；實際資料含自選掃描、SPX 環境、HTF、QQQ PCR、OI 牆與優化實驗室。
- 最新掃描：2026-12-24 06:33:50（台北）日線收盤掃描（Yahoo 還原價，保留 6 支；ZZDD 兩級制 200MA 上正式／下觀察＋混合止損 2×ATR14、槓桿上限 12%），掃描 99 檔，1 檔資料不足（US.ANT）。
- SPX 環境（資料日 2026-12-23）：SPX 收 7,378.44（+0.4%），共振區 7,385.37–7,421.2，狀態「共振區下方（未突破）」，判讀中性偏空（score -1）；Single-B 利差 399bp 低於 400bp。
- HTF（資料日 2026-12-23）：大週期動能偏多；SOXX 週 RSI 45.1、SPX 週 RSI 49.4。
- QQQ PCR（資料日 2026-12-23）：QQQ 收 677.26，低於 200MA 687.88（-1.54%）；QQQ 量 PCR 0.895、OI PCR 1.217；Equity PCR 0.57（2026-12-21，標 stale）。
- OI 牆（資料日 2026-12-23）：含 SOXX 等標的近月／月選牆位、max pain、PCR（例 SOXX 價 143.13、近月 2026-12-24 到期、max pain 131）。
- 優化實驗室：最新 run_date 2026-12-24（06:41:22 生成），adopted 20、overfit 6。
- 報價快照：最後 updated_at 2026-12-23T12:12:59+08:00，subscribed 72，非 fallback。
- 自選快照（2026-12-21）：持倉 0 筆、資金紀錄 0 筆（看盤帳號）。

## 最後更新時間
- 掃描 2026-12-24 06:33:50（台北）；SPX／HTF／QQQ PCR／OI 牆資料日皆 2026-12-23（payload updatedAt 約 2026-12-24 07:06–07:12 台北）。頁面第一屏實際顯示值查不到（無 inspect 工具），以上為資料庫最新紀錄值。

## 主張／結算狀態
- 最新訊號紀錄（scan_date 2026-12-23）：1 筆 watch——US..VVIX（VVIX Index）收 81.53，ZZDD 觀察級（200MA 下方，不得單獨判買入），止損價 62.8142，ret5／ret20 皆未結算（null）、stop_settled=0。
- 前一筆 2026-12-22：US.UBmain watch，收 107.25，止損 105.7098，未結算。
- 2026-12-21：4 筆 watch（AMZD、VXN、DJT、DJTU 等），皆未結算。

## 相關排程最近 3 次紀錄
owner=space:moomoo-zhi-biao-jiao-ben-gong-fang 共 4 個 job，皆啟用、最近 3 次皆 succeeded：
- moomoo-htf-daily-refresh（refreshHtf）：2026-12-24 07:05:51、2026-12-23 07:05:51、2026-12-22 07:05:51，皆 succeeded。
- moomoo-qqq-pcr-daily-refresh（refreshQqqPcr）：同上三個時間，皆 succeeded。
- moomoo-spx-env-daily-refresh（SPX大盤環境每日更新驗證）：同上三個時間，皆 succeeded。
- moomoo-oi-walls-daily-refresh（refreshOiWalls）：2026-12-24 07:15:00、2026-12-23 07:15:00、2026-12-22 07:15:00，皆 succeeded。
（另有 goal:moomoo 名稱相關 job 如每日掃描 06:31、Claude 複核 07:20 等，未逐一列 runs。）
