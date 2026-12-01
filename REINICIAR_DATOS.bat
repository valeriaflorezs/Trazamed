@echo off
REM Reinicia SIGEC con los datos de prueba originales (fechas calculadas desde hoy).
REM BORRA todo lo que se haya hecho en la app: citas agendadas, atenciones, pagos, auditoria.
REM Al terminar deja la app corriendo y la ventana mostrando los logs (no la cierre durante la demo).
cd /d "%~dp0"
echo.
echo  Esto BORRA todos los datos de SIGEC y vuelve a cargar los datos de prueba.
echo.
choice /c SN /m " Desea continuar"
if errorlevel 2 exit /b
for /f "delims=" %%i in ('wsl wslpath -a "%cd%"') do set WSLDIR=%%i
echo.
echo  Borrando contenedores y datos...
wsl -u root --cd "%WSLDIR%" -- docker compose down -v
echo.
echo  Levantando SIGEC con datos nuevos...
wsl -u root -- bash "%WSLDIR%/scripts/levantar_wsl.sh"
start "" http://localhost:8000
wsl -u root --cd "%WSLDIR%" -- docker compose logs -f api
