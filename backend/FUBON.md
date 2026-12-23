# 富邦新一代 API（Fubon Neo SDK）當主要報價

後端 `mode: "fubon"` 時用富邦 Neo SDK 拿台指期、選擇權、加權／櫃買指數、2330／2412 即時報價；
群益程式完全保留，`mode: "capital"` 就切回群益。富邦登入失敗（權限還沒開通、沒裝 SDK、帳密沒填）時，
`fubon_fallback: "capital"`（預設）會**自動改用群益**，網站不會斷。只讀行情，不下單、不查帳務。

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
狀態頁 `/api/health` 的 `capital.provider` 會顯示「富邦 Neo API」，T 字報價來源列會寫「富邦 Neo API 即時報價」。
要切回群益：`"mode": "capital"` 再重開。

## 細節
- 訂閱：期貨三檔（台指 TXF／小台 MXF／微台 TMF 近月）＋這一期選擇權價平優先，先給每檔「成交」頻道，額度（`fubon_max_subs`，預設 200）有剩再給前 `fubon_books`（預設 60）檔即時五檔；額度外的履約價照舊由期交所公開報價補（約 5 秒）。
- 夜盤自動改訂 afterHours，日夜盤切換時重連；盤中 120 秒沒行情自動重連。
- 分K：台指期、加權、櫃買、2330、2412 每 10 分鐘用富邦 REST 重抓。
- **混合模式**（`capital_extras: true`，預設）：富邦模式下群益**同時保持連線**，只負責富邦沒有的項目——
  富台／摩台／美元指數／美元台幣海外報價、帳戶權益（只讀）、群益歷史日K（分K富邦還沒抓到時才用群益的補）。
  群益這條線不訂國內報價、不跑國內停滯重連；它的狀態寫在 `/api/health` 的 `capital.capital_extras`，
  **群益斷線或登入失敗只影響這幾項**，台指期／選擇權／指數／個股照樣走富邦。沒填群益帳密時這幾項顯示延遲，富邦不受影響。
- 富邦失敗（`fubon_fallback: "capital"`）時，同一個群益連線就地升級成全功能（不會開第二個群益元件）；
  群益附屬那條線沒起來時才另外開一個群益。`capital_extras: false` 可關掉群益附屬連線。
- 指數卡來源標示：國內項目寫「富邦即時」，海外項目寫「群益即時」。
- 程式：`fubon_adapter.py`（轉接層）、`fubon_check.py`（連線測試）、`test_fubon_adapter.py`（假 SDK 離線測試）。
