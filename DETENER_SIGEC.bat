@echo off
REM Detiene los contenedores de SIGEC (los datos se conservan en el volumen).
cd /d "%~dp0"
for /f "delims=" %%i in ('wsl wslpath -a "%cd%"') do set WSLDIR=%%i
wsl -u root --cd "%WSLDIR%" -- docker compose down
pause
