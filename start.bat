@echo off
rem Starts the website on this computer and opens it in the browser. Close the window to stop it.
title TimLab
cd /d "%~dp0site"

where npm >nul 2>nul
if errorlevel 1 (
  echo Node.js is missing. Install it from https://nodejs.org and run this file again.
  pause
  exit /b 1
)

rem Quick when nothing changed: only installs what is missing.
call npm install --no-audit --no-fund
if errorlevel 1 goto failed

rem --force replaces a server left running by an earlier start.
call npm run dev -- --open --force
if errorlevel 1 goto failed
exit /b 0

:failed
echo.
echo The website could not start. The reason is written above.
pause
exit /b 1
