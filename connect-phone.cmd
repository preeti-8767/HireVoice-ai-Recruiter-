@echo off
setlocal
cd /d "%~dp0"
powershell.exe -NoProfile -File "%~dp0backend\connect-phone.ps1"
pause
