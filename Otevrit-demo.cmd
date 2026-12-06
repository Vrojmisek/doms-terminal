@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Nainstaluj Node.js 22 nebo novejsi z https://nodejs.org/
  pause
  exit /b 1
)
if not exist node_modules call npm ci --no-fund
if errorlevel 1 exit /b 1
call npm run build
if errorlevel 1 exit /b 1
echo.
echo Verejne demo otevri na http://127.0.0.1:5188
echo Zavrenim tohoto okna server zastavis.
call npm start
