# 本機後端：串富邦 Neo API／群益 API 即時報價

> 2026-12-23 起 `mode: "fubon"`：選擇權報價走富邦新一代 API，其他（期貨、指數、個股、海外、帳戶、歷史K）照舊群益；富邦登入失敗時群益自動把選擇權接回來。`mode: "capital"` 為全部群益。設定與連線測試見 [FUBON.md](FUBON.md)。

GitHub Pages 是靜態網站，連不了群益 API。群益 SKCOM 是 **Windows COM 元件**
（官方 FAQ：API 僅適用 Windows、每台電腦需申請 WebCA 憑證），必須在你自己的
Windows 電腦上跑這支後端，網頁再連後端拿即時報價：

```
網頁（GitHub Pages 或後端同源）→ 本機後端（這支）→ 群益 SKCOM → 即時報價
後端沒開／群益沒連上 → 網頁自動退回期交所盤後資料，徽章會標「盤後資料」
```

後端只讀行情、**不下單**。帳密只存在本機 `config.json`（已被 `.gitignore`
保護），絕不要 commit 或貼到聊天。

## 你需要先準備（群益那邊）

1. 群益證券／期貨帳戶，開通 API：金融網 → 軟體下載 → API 下單 →
   完成 **API 連線測試**，線上簽署 **API 同意書（期貨）**（要期貨行情就簽期貨；
   簽署後立即生效）。
2. 下載安裝 **群益 API 元件（SKCOM.dll）**，位元數與 Python 一致（建議 64 位元），
   以系統管理員註冊元件。
3. 在這台電腦安裝 **WebCA 憑證**（可透過策略王安裝；每台電腦都要）。
4. Windows + 64 位元 Python，`pip install -r requirements-windows.txt`
   （comtypes、pywin32）。

官方入口：<https://www.capital.com.tw/apiforum/faqs>（申請、安裝、連線 FAQ）

## 啟動（最簡：填帳密 → 雙擊）

1. 雙擊 `run_backend.bat`：第一次會自動檢查 Python、自動安裝
   comtypes/pywin32；`config.json` 不存在會自動建立、沒填帳密會自動
   用記事本開啟讓你填（填 `capital_id` / `capital_password` 存檔後
   關掉視窗再雙擊一次）。帳密也可用環境變數
   `CAPITAL_ID` / `CAPITAL_PASSWORD`。
2. 啟動後瀏覽器會自動開狀態頁 `http://127.0.0.1:8765/api/health`：
   群益已連線、已訂閱檔數 > 0 就是成功。
3. 網頁右上「⚙ 設定」→ 後端網址填 `http://127.0.0.1:8765` → 測試連線。
   手機要用：`config.json` 的 `host` 改 `0.0.0.0`、務必設 `token`
   （網頁設定也要填同一組存取密碼），手機與電腦同 Wi-Fi，
   後端網址填 `http://<電腦區網IP>:8765`。
   注意：GitHub Pages 是 https，瀏覽器可能擋 http 區網連線（mixed content）；
   被擋時改用後端同源開網頁（`http://<電腦IP>:8765/`），後端會直接供網頁。

## 安全與自動處理（2026-12-21）

- **只有自己的網站讀得到**：`config.json` 的 `cors_origins` 預設只有
  `https://jasonassss.github.io`。其他網站的網頁讀不到後端回應（帳戶、部位、報價），
  也改不了交易計畫或提醒開關（回 403）。後端同源開的網頁、watchdog、Telegram 控制不受影響。
  免密碼（`token_required:false`）時這是主要防線，不要填 `"*"`。
- **沒成交不顯示 0**：群益對還沒成交的商品回 0，後端當成「沒報價」，T 字保留盤後價。
- **斷線自動重連**：收到行情斷線（OnConnection 3002／3021）會自動重新進入行情、重訂閱，
  失敗就 15 秒起退避重試（最多 5 分鐘一次），`/api/health` 的 state 會顯示 `reconnecting`。
- **換約不用重開**：每分鐘重讀 `docs/data/chain.json`，換到下一期就自動改訂新合約。

## 後端提供什麼

| 路徑 | 內容 |
|---|---|
| `GET /api/health` | 後端與群益連線狀態（state/detail、已訂閱檔數、代碼驗證不過清單） |
| `GET /api/chain` | T 字報價：群益即時價併進盤後 chain；沒連上就回盤後並標 `live:false` |
| `GET /api/market` | 籌碼/K 線盤後資料，台指即時價更新最後一根日 K |
| `GET /api/quote` | 目前所有即時報價快照（除錯用） |
| `GET/PUT /api/store/<name>` | 交易計畫/模擬單跨裝置同步（存 `backend/data/`，已 gitignore） |

訂閱方式：登入 → `SKQuoteLib_EnterMonitorLONG` → 等 `OnConnection` 3003 →
`SKQuoteLib_RequestStocks` 快照層訂閱台指期近月（`TX00`）與最近到期選擇權
全部履約價（每 100 檔一批）。訂閱前逐一用 `SKQuoteLib_GetStockByNoLONG`
驗代碼，驗不過的列在 `/api/health` 的 `invalid_codes`——如果整批都驗不過，
代表群益代碼格式與預設模板不同，改 `config.json` 的
`option_code_template`（可用變數：`{root}` `{strike}` `{month_code}`
`{year_digit}` `{year}` `{month}` `{side}`）。

## 測試（不用群益帳號）

```bash
python server.py --mode mock     # 示範報價，網頁徽章會標「示範報價（後端）」
python -m unittest test_backend -v
```

mock 只是驗證介面與前端切換，數字不是真實行情。
真正的群益連線只能在你的 Windows 電腦上驗證；第一次跑請看後端視窗與
`/api/health` 的 `detail`，把錯誤代碼/訊息貼回來（不要貼帳密）就能調整。

## 第一次真連驗證點

- 商品代碼格式已核對：台指期近月 `TX00`、選擇權
  `{root}{履約價}{月份碼}{年碼}`（例 `TXO39000A7`、週選 `TX439000L6`），
  與群益訂閱代碼格式一致。
- 若 health 的 `invalid_codes` 整批出現，先確認該到期合約是否已上市、
  chain 資料是否為最新，再考慮改 `option_code_template`。
- 登入失敗代碼、憑證錯誤、等不到 3003：看後端視窗與 health 的
  `detail`，把錯誤訊息貼回來（不要貼帳密）。

## 盤中 OP 籌碼流（估算）`/api/opflow`

後端用群益快照自建的近似版：每檔選擇權成交量增量，依成交價相對買/賣價
（中間價用 tick rule）分內外盤，累積 BC/SC/BP/SP、Call/Put 淨流、C−P 淨多空、
近 5/15 分鐘流速、尾盤（13:15 後）異常流標記與每分鐘序列，顯示在
「① 每日決策」頁。概念來自市面內外盤淨流指標，公式自家、非付費指標。
當日累積存 `backend/data/opflow.json`，後端重啟可接續（停機期間的量不計）。
未連上群益或尚無成交增量時回 `available:false`，前端顯示啟用說明、不編造。
