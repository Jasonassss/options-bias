@echo off
cd /d %~dp0
echo ============================================
echo  options-bias local backend (Capital API)
echo  Do not close this window.
echo ============================================
where py >nul 2>nul
if %errorlevel%==0 (set PY=py -3) else (set PY=python)
%PY% --version >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Python not found. Install 64-bit Python from python.org, check Add to PATH.
  pause
  exit /b 1
)
%PY% -c "import comtypes, win32com" >nul 2>nul
if errorlevel 1 (
  echo First run: installing comtypes and pywin32...
  %PY% -m pip install -r requirements-windows.txt
  if errorlevel 1 (
    echo [ERROR] Package install failed. Check network.
    pause
    exit /b 1
  )
)
echo Starting backend, browser will open status page...
%PY% server.py --open
echo.
echo Backend stopped. Send the error above to Muse (no passwords).
pause
