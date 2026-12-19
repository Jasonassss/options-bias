@echo off
chcp 65001 >nul
cd /d %~dp0
echo ============================================
echo  options-bias 本機後端（群益 API 即時報價）
echo  這個視窗不要關，關掉即時報價就停了。
echo ============================================
where py >nul 2>nul
if %errorlevel%==0 (set PY=py -3) else (set PY=python)
%PY% --version >nul 2>nul
if errorlevel 1 (
  echo [錯誤] 找不到 Python。請先安裝 64 位元 Python（python.org），安裝時勾選 Add to PATH。
  pause
  exit /b 1
)
%PY% -c "import comtypes, win32com" >nul 2>nul
if errorlevel 1 (
  echo 第一次啟動：安裝需要的套件 comtypes、pywin32...
  %PY% -m pip install -r requirements-windows.txt
  if errorlevel 1 (
    echo [錯誤] 套件安裝失敗。請檢查網路，或手動執行：%PY% -m pip install -r requirements-windows.txt
    pause
    exit /b 1
  )
)
echo 啟動後端，瀏覽器會自動開啟狀態頁...
%PY% server.py --open
echo.
echo 後端已停止。若上面有錯誤訊息，把訊息貼給 Muse（不要貼帳密）。
pause
