@echo off
cd /d "%~dp0"
where python.exe >nul 2>nul
if errorlevel 1 (
  echo Python 3 is required. Use your existing Python installation.
  pause
  exit /b 1
)
python.exe serve-phone-demo.py %*
if errorlevel 1 pause
