@echo off
rem Deletes old files that the website no longer uses. Only the files listed here, after a confirmation.
rem It can run again without risk: files that are already gone are skipped.
title TimLab clean-up
cd /d "%~dp0"

if not exist "site\src\pages\index.astro" (
  echo This file must stay in the TimLab folder, next to start.bat.
  pause
  exit /b 1
)

set "found="
echo Old files that the website no longer uses:
echo.
call :each show
if not defined found (
  echo   None: everything is already clean.
  echo.
  pause
  exit /b 0
)

echo.
choice /c YN /m "Delete these files"
if errorlevel 2 goto kept
if not errorlevel 1 goto kept

set "found="
call :each delete
rem Without /s, rmdir only removes a folder that is empty.
for %%D in ("site\src\fonts" "site\src\demos\training") do if exist %%D rmdir %%D
echo.
if defined found (
  echo Some files could not be deleted. They are listed above. Close the programs that use them and try again.
) else (
  echo Done.
)
pause
exit /b 0

:kept
echo Nothing was deleted.
pause
exit /b 0

:each
for %%F in (
  "site\src\fonts\pixelify-sans.woff2"
  "site\src\fonts\pixelify-sans-LICENSE.txt"
  "site\src\home\Inset.astro"
  "site\src\home\insets.js"
  "site\src\home\Screenshots.astro"
  "site\src\demos\training\games.js"
  "site\src\demos\training\TrainingView.astro"
  "site\src\data\timelines\snake.json"
  "site\src\data\timelines\snake\8.json"
  "site\src\data\timelines\snake\16.json"
  "site\src\data\timelines\snake\32.json"
  "site\src\data\timelines\snake\64.json"
  "site\src\content\projects\perfectpitch.png"
  "site\src\content\projects\perfectpitch-chords.png"
  "site\src\content\projects\perfectpitch-neck.png"
  "site\src\content\projects\perfectpitch-notes.png"
  "site\src\content\projects\perfectpitch-stats.png"
  "site\src\content\projects\perfectpitch-trophies.png"
  "site\src\content\projects\rifffinder.png"
  "site\src\content\projects\rifffinder-create.png"
  "site\src\content\projects\rifffinder-licks.png"
  "site\src\content\projects\rifffinder-progressions.png"
  "site\src\content\projects\rifffinder-strumming.png"
  "site\src\content\projects\rifffinder-tuner.png"
  "site\src\content\projects\rifffinder-bass.png"
  "site\src\content\projects\rifffinder-bass-analysis.png"
  "site\src\content\projects\rifffinder-bass-create.png"
  "site\src\content\projects\rifffinder-bass-licks.png"
  "site\src\content\projects\rifffinder-bass-progressions.png"
  "site\src\content\projects\rifffinder-bass-tuner.png"
) do if exist %%F call :%1 %%F
exit /b 0

:show
set "found=1"
echo   %~1
exit /b 0

:delete
del /q %1
if exist %1 (
  set "found=1"
  echo   Not deleted: %~1
)
exit /b 0
