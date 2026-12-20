@echo off
cd /d %~dp0
title options-bias Telegram control - do not close
where py >nul 2>nul
if %errorlevel%==0 (set PY=py -3) else (set PY=python)
%PY% telegram_control.py
echo.
echo Telegram control stopped. Check config.json telegram_bot_token.
pause
