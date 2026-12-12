@echo off
cd /d "%~dp0"
if exist ".venv\Scripts\python.exe" (
    start "16-Color QR Code" ".venv\Scripts\python.exe" app.py
) else (
    start "16-Color QR Code" python app.py
)
exit /b 0
