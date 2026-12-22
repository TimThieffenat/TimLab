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

rem npm writes this file last, so an interrupted install starts over.
if not exist "node_modules\.package-lock.json" call npm install
if errorlevel 1 goto failed

call npm run dev -- --open
if errorlevel 1 goto failed
exit /b 0

:failed
echo.
echo The website could not start. The reason is written above.
pause
exit /b 1
