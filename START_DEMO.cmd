@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>nul
if errorlevel 1 (
    echo Install Node.js 18 or newer from https://nodejs.org/ and try again.
    pause
    exit /b 1
)
set "DATABASE_URL="
set "AUTH_ON=false"
set "HQ_PASS="
set "STORE_PASS="
set "DEMO_SEED=on"
set "BV_LISTEN_HOST=127.0.0.1"
set "PORT=37849"
echo BETTERVISION OS - local demo only. Use sample data. Ctrl+C stops the server.
echo http://127.0.0.1:37849/try-on.html
set "BV_OPEN_DEMO=1"
node server.js
pause
