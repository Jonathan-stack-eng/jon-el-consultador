@echo off
cd /d "%~dp0"
wsl.exe -d Ubuntu-24.04 -u root -- bash -c "service docker start > /dev/null && docker compose up -d --wait --wait-timeout 360 && docker compose exec -w /lab oracle sqlplus -L JON_LAB@//localhost:1521/FREEPDB1"
if errorlevel 1 pause
