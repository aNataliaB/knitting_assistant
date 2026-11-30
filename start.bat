@echo off
cd /d "%~dp0"

set "PYTHON_EXE=python"
if exist ".venv\Scripts\python.exe" set "PYTHON_EXE=.venv\Scripts\python.exe"

start "" cmd /c "ping -n 3 127.0.0.1 >nul & start "" http://127.0.0.1:5000"
"%PYTHON_EXE%" app.py

echo.
echo Serwer zostal zatrzymany.
pause