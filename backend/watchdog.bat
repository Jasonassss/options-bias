@echo off
title options-bias backend watchdog - do not close
cd /d %~dp0
set FAILS=0
:loop
if exist ".watchdog_pause" (
  set FAILS=0
  timeout /t 60 /nobreak >nul
  goto loop
)
powershell -NoProfile -Command "try { $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 5 http://127.0.0.1:8765/api/health; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }"
if %errorlevel%==0 (
  set FAILS=0
  timeout /t 60 /nobreak >nul
  goto loop
)
set /a FAILS+=1
echo [%date% %time%] backend not responding, restart attempt %FAILS% >> watchdog.log
where py >nul 2>nul
if %errorlevel%==0 (set PY=py -3) else (set PY=python)
start "options-bias backend" /min %PY% server.py
if %FAILS% GEQ 5 (
  echo [%date% %time%] 5 failed attempts, waiting 10 minutes >> watchdog.log
  timeout /t 600 /nobreak >nul
  set FAILS=0
) else (
  timeout /t 60 /nobreak >nul
)
goto loop
