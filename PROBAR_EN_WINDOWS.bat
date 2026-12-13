@echo off
cd /d "%~dp0"
echo Deja esta ventana abierta mientras pruebas la pagina.
set CALPPA_ABRIR=1
py servidor.py || python servidor.py
pause
