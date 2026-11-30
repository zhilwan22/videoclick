@echo off
cd /d "%~dp0"
if not exist bin\yt-dlp.exe node setup.js
node server.js
pause
