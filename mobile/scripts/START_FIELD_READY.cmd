@echo off
cd /d "%~dp0"
echo BETTERVISION 0.50.0 - installation file verification
where py >nul 2>nul
if %errorlevel%==0 (
  py -3 "%~dp0field-ready.py"
) else (
  python "%~dp0field-ready.py"
)
echo.
echo No phone connected, software installed, or clinical measurement performed.
echo See FIELD_READY_KR.txt for next steps.
pause
