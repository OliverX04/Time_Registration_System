@echo off
setlocal
cd /d "%~dp0Backend" || goto missing
if not exist .env goto missing
if not exist node_modules\dotenv goto missing
echo Stop the application before changing network settings.
node windows/configureNetwork.mjs
if errorlevel 1 goto failed
echo Start the application again to use the saved settings.
pause
exit /b 0

:missing
echo Run Setup.cmd first.
:failed
pause
exit /b 1
