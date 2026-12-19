@echo off
chcp 65001 >nul
cd /d %~dp0
echo 啟動 options-bias 本機後端（群益 API 轉接）...
python server.py
pause
