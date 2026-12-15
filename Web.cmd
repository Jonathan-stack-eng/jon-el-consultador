@echo off
cd /d "%~dp0"
wsl.exe -d Ubuntu-24.04 -u root -- bash -c "service docker start > /dev/null && docker compose up -d --wait --wait-timeout 360"
if errorlevel 1 goto fallo
start "" /min wsl.exe -d Ubuntu-24.04 -u root -- docker wait jon-el-consultador-oracle-1
if exist ".runtime\node.exe" set "PATH=%CD%\.runtime;%PATH%"
node abrir.js
if not errorlevel 1 exit /b
:fallo
pause
