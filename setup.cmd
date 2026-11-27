@echo off
REM Double-click to run setup.ps1 with ExecutionPolicy bypass (no admin needed).
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0setup.ps1" %*
echo.
pause
