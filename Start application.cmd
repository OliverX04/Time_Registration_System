@echo off
setlocal
cd /d "%~dp0Backend" || goto failed
if not exist .env goto failed
if not exist ..\Frontend\dist\index.html goto failed
node windows/start.mjs
if errorlevel 1 goto failed
exit /b 0
:failed
echo Could not start. On a new PC, run Setup.cmd first. See START-HERE.html.
pause
exit /b 1
