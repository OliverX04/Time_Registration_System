@echo off
setlocal
cd /d "%~dp0Mailpit" || goto missing
if not exist mailpit.exe goto missing
echo Open http://127.0.0.1:8025 to read test mail. Press Ctrl+C to stop.
mailpit.exe --listen 127.0.0.1:8025 --smtp 127.0.0.1:1025 --database inbox.db
if errorlevel 1 pause
exit /b
:missing
echo See START-HERE.html for the optional Mailpit download.
pause
exit /b 1
