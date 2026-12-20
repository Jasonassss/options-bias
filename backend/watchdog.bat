@echo off
title options-bias backend watchdog - do not close
cd /d %~dp0
set FAILS=0
set LAST=
set TICKS=0
echo ============================================================
echo  options-bias watchdog (backend auto-restart)
echo  Checking backend every 60 seconds. Do NOT close this window.
echo  OK = backend running / PAUSED = stopped by phone on purpose
echo  RESTARTING = backend down, watchdog is bringing it back
echo ============================================================
:loop
if exist ".watchdog_pause" goto paused
powershell -NoProfile -Command "try { $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 5 http://127.0.0.1:8765/api/health; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }"
if %errorlevel%==0 goto ok
goto down
:paused
set FAILS=0
if "%LAST%"=="PAUSED" goto wait
echo [%date% %time%] PAUSED - stopped by phone, watchdog will not restart backend
set LAST=PAUSED
goto wait
:ok
set FAILS=0
if "%LAST%"=="OK" goto wait
echo [%date% %time%] OK - backend is running
set LAST=OK
goto wait
:down
set /a FAILS+=1
echo [%date% %time%] RESTARTING - backend not responding, attempt %FAILS%
echo [%date% %time%] backend not responding, restart attempt %FAILS% >> watchdog.log
where py >nul 2>nul
if %errorlevel%==0 (set PY=py -3) else (set PY=python)
start "options-bias backend" /min %PY% server.py
set LAST=RESTARTING
if %FAILS% GEQ 5 goto backoff
goto wait
:backoff
echo [%date% %time%] 5 failed attempts, waiting 10 minutes before retry
echo [%date% %time%] 5 failed attempts, waiting 10 minutes >> watchdog.log
timeout /t 600 /nobreak >nul
set FAILS=0
goto loop
:wait
set /a TICKS+=1
if %TICKS% LSS 5 goto sleep
echo [%date% %time%] heartbeat - still watching, last state: %LAST%
set TICKS=0
:sleep
timeout /t 60 /nobreak >nul
goto loop
