# Telegram 遠端控制後端（只控制，不推播）

手機 Telegram 傳指令，控制這台 Windows 電腦上的 options-bias 群益後端：
啟動／停止／重開／狀態。電腦要開著且本控制程式有在跑，手機才能控制；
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
3. 雙擊 `backend\run_telegram_control.bat`，黑色視窗不要關。
4. 手機打開你剛建的機器人，傳 `/start`。
   第一次傳訊會自動綁定你的 chat id 並寫回 config.json，
   之後只接受你的指令，其他人傳訊一律拒絕。
   選單按鈕：▶️ 啟動後端／⏹ 停止後端／🔄 重開後端／📊 狀態。按鈕只在 /start（或 /menu、選單）那則訊息出現，狀態／啟動／停止／重開的回覆不再重複附按鈕；找不到按鈕就再傳 /start。
   也可以直接打字：`啟動`、`停止`、`重開`、`狀態`。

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
