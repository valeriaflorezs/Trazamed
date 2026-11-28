@echo off
REM Levanta SIGEC con el Docker de WSL (Ubuntu) y deja la ventana abierta mostrando los logs.
REM Mientras esta ventana este abierta, la API estara en http://localhost:8000/docs
REM Cierre la ventana (o Ctrl+C) para dejar de ver los logs; para detener todo: DETENER_SIGEC.bat
cd /d "%~dp0"
for /f "delims=" %%i in ('wsl wslpath -a "%cd%"') do set WSLDIR=%%i
wsl -u root -- bash "%WSLDIR%/scripts/levantar_wsl.sh"
start "" http://localhost:8000/docs
wsl -u root --cd "%WSLDIR%" -- docker compose logs -f api
