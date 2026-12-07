@echo off
setlocal
cd /d "%~dp0Backend" || goto failed
node -e "process.exit(process.versions.node.split('.')[0] === '24' ? 0 : 1)" || goto missing
echo Close any running copy of this installation before continuing.
echo Installing server dependencies...
call npm.cmd ci --ignore-scripts || goto failed
cd ..\Frontend || goto failed
echo Installing and building the website...
call npm.cmd ci || goto failed
call npm.cmd run build || goto failed
cd ..\Backend || goto failed
echo Set up email and the first Supervisor. Existing settings are kept. Use Configure email.cmd or Configure network.cmd for later changes.
node windows/setup.mjs || goto failed
call "..\Start application.cmd"
exit /b %errorlevel%

:missing
echo Install the Windows x64 version of Node.js 24 with npm from https://nodejs.org/en/download
:failed
echo Setup stopped. Check the message above and START-HERE.html, then try again.
pause
exit /b 1
