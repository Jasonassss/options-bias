# Telegram 遠端控制後端（只控制，不推播）

手機 Telegram 傳指令，控制這台 Windows 電腦上的 options-bias 群益後端：
啟動／停止／重開／狀態／診斷。電腦要開著且本控制程式有在跑，手機才能控制；
電腦關機或休眠時任何方式都拉不起來。

## 第一次設定（約 5 分鐘，在電腦前做一次）

1. 手機 Telegram 搜尋 **@BotFather**，傳 `/newbot`，依指示取名字，
   拿到一串 token（像 `123456:ABC-...`）。**token 不要貼到聊天或任何地方**，
   只填進自己電腦的設定檔。
2. 電腦打開 `backend\config.json`，加上兩行（沒有這兩行就自己加，
   注意 JSON 逗號）：
   ```json
   "telegram_bot_token": "貼上 BotFather 給的 token",
   "telegram_chat_id": ""
   ```
   `telegram_chat_id` 留空即可。
3. 雙擊 `backend\run_telegram_control.bat`，視窗會印版本、綁定狀態與等待指令，收到指令也會印時間與結果，不要關。
4. 手機打開你剛建的機器人，傳 `/start`。
   第一次傳訊會自動綁定你的 chat id 並寫回 config.json，
   之後只接受你的指令，其他人傳訊一律拒絕。
   選單按鈕：▶️ 啟動後端／⏹ 停止後端／🔄 重開後端／📊 狀態／🩺 診斷。按鈕只在 /start（或 /menu、選單）那則訊息出現，狀態／啟動／停止／重開的回覆不再重複附按鈕；找不到按鈕就再傳 /start。
   也可以直接打字：`啟動`、`停止`、`重開`、`狀態`、`診斷`。

換手機或綁錯人：把 config.json 的 `telegram_chat_id` 清空、
重開控制程式，再用正確手機傳一次 `/start`。

## 開機自動啟動（二選一）

**方法 A：啟動資料夾（簡單）**
1. 按 `Win+R`，輸入 `shell:startup`，Enter。
2. 把 `backend\run_telegram_control.bat` 按右鍵「建立捷徑」，
   捷徑剪下貼進剛開的啟動資料夾。
3. 之後每次開機登入，控制程式自動跑（會跳黑色視窗，不要關；
   可最小化）。

**方法 B：工作排程器（不跳視窗較乾淨）**
1. 開「工作排程器」→「建立基本工作」，名稱填 `options-bias telegram`。
2. 觸發程序選「當我登入時」。
3. 動作選「啟動程式」：程式填 pythonw.exe 完整路徑
   （通常 `C:\Users\<你>\AppData\Local\Programs\Python\Python3xx\pythonw.exe`），
   引數填 `telegram_control.py`，開始位置填 backend 資料夾完整路徑。
4. 完成後右鍵該工作「執行」測試一次，手機傳 `/start` 有回應即成功。

看門狗（watchdog.bat，自動重開後端）跟本程式可並存，全部手機控制：
- 看門狗負責後端意外死了自動拉起；
- 你在 Telegram 按「停止後端」時，程式會寫入 `backend\.watchdog_pause`
  旗標檔，看門狗看到旗標就不重開，後端真的停住，不用去電腦關視窗；
- 按「啟動後端」或「重開後端」會清除旗標，看門狗恢復自動監控。
所以看門狗有必要留著（防意外當機），但不會跟你的手機指令打架。
「狀態」會顯示目前是意外未啟動，還是手機停止（看門狗暫停中）。

## 安全說明

- token 只存在本機 `config.json`（已被 .gitignore 保護，不進 GitHub）。
- 只接受綁定的 chat id，且只接受私人聊天（群組訊息不理）。
- 停止後端只結束 health 回報的後端 pid；health 沒回應時只結束
  本程式自己啟動並記錄、且命令列驗證為本資料夾 `server.py` 的程序，
  不會誤殺其他 Python 程式。
- 本程式只控制後端啟停與查狀態，不下單、不推播提醒。

## 回應速度與無反應判讀

- 按「狀態／診斷／啟動／停止／重開」會先立刻回「⏳ 查詢中…」（或處理中），
  代表指令已收到、電腦開著且網路通；查完自動把同一則更新成結果，不洗版。
  health 查詢逾時 1.2 秒、2.5 秒內重複查狀態用快取，不會一直等。
- 「🩺 診斷」逐項檢查：控制程式運行時間、後端 health、群益連線、
  Telegram 連線、電腦外網、看門狗是否暫停，每項 ✅／❌ 附白話原因。
- **傳訊息後 10 秒內連「查詢中…」都沒出現**：控制程式沒收到指令，
  多半是電腦關機／休眠、電腦斷網，或控制程式沒在跑。這時機器人本身
  無法回覆（它跑在你電腦上），不是按鈕壞掉。分辨方法：
  1. 看家裡其他裝置 Wi-Fi 是否正常（不正常＝家裡網路問題）；
  2. 問 Muse 這台電腦是否在線：電腦在線但機器人沒反應＝控制程式沒跑
     或連不到 Telegram（回電腦雙擊 run_telegram_control.bat）；
     電腦不在線＝關機／休眠／斷網，需開機或恢復網路，手機無法遠端救。

## 視窗狀態文字

- Telegram 控制視窗：啟動印版本、綁定狀態、等待指令；收到指令印時間、指令與結果第一行。
- 看門狗視窗：啟動印說明；狀態變化印時間與 OK／PAUSED／RESTARTING，每 5 分鐘一行 heartbeat，不洗版。
- 更新後要重開兩個視窗才生效：關掉舊視窗，`watchdog.txt` 改名覆蓋 `watchdog.bat` 後雙擊；Telegram 控制關掉再雙擊 `run_telegram_control.bat`。

## Muse 聊天控制通道（2026-12-21 新增）

不用開 Telegram：在 Muse 聊天說「啟動／停止／重開／查狀態／診斷後端」，
Muse 遠端寫請求旗標檔 `backend\data\muse_control_request.json`，
本控制程式每 2 秒檢查、執行後寫回 `backend\data\muse_control_result.json`，
Muse 讀結果回報。同一 id 只執行一次，不會重複啟停。
Telegram 按鈕保留當備援，兩邊共用同一控制邏輯。
更新後需重開 Telegram 控制視窗一次（關掉再雙擊 run_telegram_control.bat），
視窗會印「Muse 聊天控制通道已啟用」。

## 盤中即時推播（wall_push.py，2026-12-23）

後端連上群益後，用同一個機器人推播，不用另外設定：
- 📍 即時看板：日盤、夜盤各一則，每分鐘原地更新，不會響。
- 會響的提醒：台指靠近／穿過／退回未平倉牆、GEX 集中價位移動、淨 GEX 翻正負、SC/SP 賣方牆換價位、期交所公布新未平倉。
- 同一件事 30 分鐘內不重複；GEX 與 SC/SP 要維持 5 分鐘才提醒。
- 關閉：config.json 加 `"wall_push": false` 後重開後端。狀態看 `/api/health` 的 `wall_push`。
