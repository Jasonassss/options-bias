# 台指選擇權看盤（含法人選擇權多空偏向監控）

網頁：https://jasonassss.github.io/options-bias/

手機、電腦都能看的台指選擇權看盤網站。每個交易日台灣時間 15:17 到 23:17，GitHub Actions 每小時從期交所抓一次盤後資料，有新資料才更新。

## 有哪些頁面

| 分頁 | 內容 |
|---|---|
| ① 總覽 | 一句話結論、壓力／支撐／最大痛點、台指 VIX、距結算、法人選擇權多空小卡、訊號 |
| ① 送分題監控 | 跌停價以下、到期一定歸零的 Put 清單與歷史成交最高價；大台／小台／微台收盤價差。可自訂提醒門檻（Put 權利金幾點以上、價差幾點以上），達到時在總覽、T 字報價標出並跳通知 |
| ① 法人選擇權多空 | 原本的「法人選擇權多空偏向監控」（`bias.html`），外資／自營商／投信押漲減押跌的走勢與判斷 |
| ② K 線・交易計畫・期貨籌碼 | 台指期近月日 K、三大法人期貨淨部位；日 K 型態指標（50/200 日線死叉／金叉、一目均衡雲帶、KD、可自訂左肩／頭部／頸線與測量目標、費氏時間窗、上升／下降通道可拖曳錨點動態調整，只顯示台指狀態、不改燈號） |
| ③ T 字報價 | 最近到期合約的盤後 T 字（日盤結算價、最後買賣價、未平倉） |
| ③ 波動・恐慌指數 | 台指 VIX 量表、換算成今天／到結算／一個月的預期點數 |
| ③ 末日・結算 | 價外買權／賣權的權利金、回本點、結算有價值機率、時間價值流失 |
| ③ Gamma・期權籌碼 | 隱含波動率曲線、淨 Gamma、未平倉分布、最大痛點 |
| ④ 訊號驗證 | 規則回測排行榜、模擬單 |

## 資料怎麼來

| 檔案 | 產生程式 | 來源（期交所，不用帳號） |
|---|---|---|
| `docs/bias.html` | `options_bias_monitor.py` | 選擇權買賣權分計－三大法人 |
| `docs/data/market.json` | `build_market.py` | 期貨每日行情（台指期日 K）、三大法人期貨、P/C 比、台指 VIX，加上上面的法人選擇權 |
| `docs/data/chain.json` | `build_market.py` | 選擇權每日行情（最近一個到期合約） |
| `docs/data/edges.json` | `build_edges.py` | 選擇權每日行情（賣權）、大台／小台／微台期貨每日行情；歷史紀錄累積在 `cache/edges_put.json` |

下載過的月份存在 `cache/`，過去的月份不會重抓。期交所的台指 VIX 只公開最近幾個月，所以 `cache/vix.json` 會每天累積，越用歷史越長。

本機跑一次：

```bash
pip install requests
python options_bias_monitor.py --start 2024-01-01 --out docs/bias.html
python build_market.py --out docs/data
python build_edges.py
cd docs && python -m http.server 8000   # 打開 http://localhost:8000
```

## 盤中即時報價（群益 API 本機後端）

GitHub Pages 只有盤後資料。盤中即時報價走 `backend/` 本機後端串群益 API
（SKCOM 是 Windows COM 元件，只能在自己的 Windows 電腦跑）：後端啟動後，
網頁「⚙ 設定」填後端網址（預設 http://127.0.0.1:8765）就改用群益即時報價；
後端沒開或群益沒連上，自動退回盤後資料並標示。申請、憑證、啟動與
代碼模板設定見 [backend/README.md](backend/README.md)。帳密只存本機
`backend/config.json`（已 gitignore），不要 commit。

網頁上的白話說明只是幫忙看懂數字，不是投資建議。
