@echo off
cd /d "%~dp0"

if exist ".venv\Scripts\python.exe" (
  start "" cmd /c "ping -n 3 127.0.0.1 >nul & start "" http://127.0.0.1:5000"
  ".venv\Scripts\python.exe" app.py
) else (
  start "" cmd /c "ping -n 3 127.0.0.1 >nul & start "" http://127.0.0.1:5000"
  python app.py
)

echo.
echo Serwer zostal zatrzymany.
pause