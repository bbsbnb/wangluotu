@echo off
setlocal
cd /d "%~dp0"
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 22 ? 0 : 1)" >nul 2>nul
if not errorlevel 1 goto launch
echo Node.js 22+ is required.
pause
exit /b 1
:launch
node start.cjs --open
if errorlevel 1 pause
