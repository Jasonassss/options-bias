# 富邦新一代 API（Fubon Neo SDK）負責選擇權報價

後端 `mode: "fubon"` 時：**富邦只負責選擇權報價**；台指期／小台／微台、加權／櫃買指數、個股、
富台／摩台／美元指數／美元台幣等海外報價、帳戶權益、歷史K**全部照舊由群益提供**（群益帳密照樣要填）。
`mode: "capital"` 就是全部群益。富邦登入失敗（權限還沒開通、沒裝 SDK、帳密沒填）時，
`fubon_fallback: "capital"`（預設）會**讓群益把選擇權也接回來**，網站不會斷。只讀行情，不下單、不查帳務。

## 1. 安裝 SDK（一次）
1. 到富邦「新一代 API」網站下載 Python 版 SDK（檔名像 `fubon_neo-x.x.x-cp37-abi3-win_amd64.whl`）。
2. 在 `backend` 資料夾開命令列：`py -3 -m pip install 下載的檔名.whl`
   （這台電腦是 Python 3.15 64 位元；如果 pip 說不支援這個版本，回報錯誤訊息即可，不要貼帳密）

## 2. 自己填設定（不要貼到聊天）
用記事本開 `backend\config.json`，加上（或填好）這幾欄：

| 欄位 | 填什麼 |
|---|---|
| `fubon_id` | 富邦登入身分證字號 |
| `fubon_password` | 富邦登入密碼 |
| `fubon_cert_path` | 憑證檔完整路徑，例如 `C:\\CAFubon\\身分證字號\\身分證字號.pfx`（JSON 裡反斜線要寫兩個） |
| `fubon_cert_password` | 憑證密碼；沒改過可以留空（預設就是身分證字號） |
| `fubon_fallback` | `"capital"`（富邦失敗自動用群益，建議）或 `"none"` |

不想寫在檔案裡，也可以改用 Windows 使用者環境變數 `FUBON_ID`、`FUBON_PASSWORD`、`FUBON_CERT_PATH`、`FUBON_CERT_PASSWORD`。
`config.json` 已被 .gitignore 擋住，不會上 GitHub；程式的訊息、log、網頁狀態都會把這四個值換成 `***`。

## 3. 今天：完成富邦要求的「API 連線測試」
```
cd backend
py -3 fubon_check.py --login-only
```
出現「登入結果：未成功…訊息：…無簽署完成API…」就代表**連線測試已完成**，權限會在測試隔天自動開通。
（畫面只會顯示「憑證檔：找到」、登入結果與富邦回的訊息，不會顯示帳號、密碼、憑證路徑。）

## 4. 明天（開通後）：確認再切換
```
py -3 fubon_check.py
```
應該看到「登入結果：成功」、台指期近月 REST 報價、以及「收到 N 筆即時資料」（盤中或夜盤時段；休市收不到成交是正常的）。
確認後把 `config.json` 的 `"mode"` 改成 `"fubon"`，重開後端（關掉後端視窗讓 watchdog 重開，或重新雙擊 run_backend.bat）。
狀態頁 `/api/health` 的 `capital.option_provider` 會顯示「富邦 Neo API」、`capital.fubon_options` 是富邦連線狀態；
`capital.state`／`detail` 仍是群益的。T 字報價來源列會寫「群益 API＋富邦 Neo API（選擇權） 即時報價」。
要切回全部群益：`"mode": "capital"` 再重開。

## 細節
- 分工：富邦只訂這一期選擇權（價平優先），先給每檔「成交」頻道（逐筆，每筆附成交當下買賣價），額度（`fubon_max_subs`，預設 300）有剩再給前 `fubon_books`（預設 60）檔即時五檔。富邦這條線不連現貨 websocket、不抓分K。
- 富邦訂閱上限（2026-12-23 夜盤實測）：**每條連線最多 300 個訂閱**，第 301 個回 `Subscription limit exceeded`；成交與五檔各算一個。
- 主動買賣淨量涵蓋（`fubon_full_expiry: true`，預設）：除了 T 字報價那幾十個履約價，另外用富邦 tickers 補訂**同一期其他履約價**（離價平由近到遠），檔數超過 300 時保留 `fubon_books_reserved`（預設 10）格給價平五檔，其餘全給成交，實測同一期 338 檔訂到 290 檔成交＋10 檔五檔。補訂的代碼自動加進 OP 籌碼流，T 字報價額度外的履約價照舊由期交所公開報價補（約 5 秒）。
- 前測分段：OP 籌碼流每天的存檔（`data/opflow_days/*.json`）有 `sources` 欄記錄資料源切換（「群益 API 快照」／「富邦 Neo API 逐筆」），`backtests/opflow_cross.py` 依此分段列出；2026-12-23 的切換（12:14 群益、18:43 富邦）寫在程式裡。
- 群益：訂台指期／小台／微台、加權／櫃買、2330／2412、台股 VIX 候選代碼，加上海外報價、帳戶權益、歷史日K與分K，跟 `mode: "capital"` 一樣，只是不訂選擇權。
- 富邦的狀態寫在 `status.fubon_options`，不會蓋掉群益的連線狀態；富邦斷線只影響選擇權（期交所公開報價照常補），群益斷線不影響富邦選擇權。
- 富邦登入失敗時群益下一輪（1 分鐘內）重讀代碼清單就把選擇權加訂回來，不用重開後端。
- 夜盤自動改訂 afterHours，日夜盤切換時重連；盤中 120 秒沒行情自動重連。
- 程式：`fubon_adapter.py`（轉接層，`FubonOptionsStore`＝只放行選擇權的 store 外層）、`fubon_check.py`（連線測試）、`test_fubon_adapter.py`（假 SDK 離線測試）。