@echo off
rem Deletes old files that nothing uses any more. Add one exact path per line.
cd /d "%~dp0"
echo This deletes the six old networks of Snake, replaced by the ones trained by evolution.
choice /m "Continue"
if errorlevel 2 exit /b
del /q "workshop\models\snake\00100.json"
del /q "workshop\models\snake\00500.json"
del /q "workshop\models\snake\01000.json"
del /q "site\src\data\snake\00100.json"
del /q "site\src\data\snake\00500.json"
del /q "site\src\data\snake\01000.json"
echo Done.
pause
