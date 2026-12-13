@echo off
title FotoLab
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js belum dipasang. Pasang dari https://nodejs.org (pilih LTS), kemudian buka fail ni semula.
  start "" https://nodejs.org
  pause
  exit /b
)
echo FotoLab sedang jalan. Jangan tutup tetingkap ni selagi guna app.
start "" http://localhost:5173
node server.js
pause
