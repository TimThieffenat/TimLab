@echo off
rem Deletes old files that nothing uses any more. Add one exact path per line.
cd /d "%~dp0"
echo This deletes the old networks of Snake, Digits, Highway and Mover, and the photo of the About page.
choice /m "Continue"
if errorlevel 2 exit /b
del /q "workshop\models\snake\00100.json"
del /q "workshop\models\snake\00500.json"
del /q "workshop\models\snake\01000.json"
del /q "site\src\data\snake\00100.json"
del /q "site\src\data\snake\00500.json"
del /q "site\src\data\snake\01000.json"
del /q "site\src\data\digits\1000000.json"
del /q "site\src\data\highway\0740.json"
del /q "site\src\data\highway\1140.json"
del /q "site\public\tim.jpg"
del /q "site\src\demos\mover\plan.js"
del /q "site\src\data\timelines\mover\plan.json"
del /q "site\src\data\timelines\mover\alone.json"
echo Done.
pause
