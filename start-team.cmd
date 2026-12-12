@echo off
setlocal
cd /d "%~dp0" || exit /b 1
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 24 ? 0 : 1)" 2>nul
if errorlevel 1 (
  echo Install Node.js 24 LTS or later, then run this file again.
  pause
  exit /b 1
)
node team\server.mjs
if errorlevel 1 (
  pause
  exit /b 1
)
