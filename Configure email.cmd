@echo off
setlocal
cd /d "%~dp0Backend" || goto missing
if not exist .env goto missing
if not exist node_modules\nodemailer goto missing
echo Stop the application before changing email settings.
node windows/configureEmail.mjs
if errorlevel 1 goto failed
echo Start the application again to use the saved settings.
pause
exit /b 0

:missing
echo Run Setup.cmd first.
:failed
pause
exit /b 1
