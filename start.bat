@echo off
cd /d "%~dp0"
where py >nul 2>nul
if %errorlevel%==0 (set "PY=py") else (set "PY=python")
if not exist .venv ( %PY% -m venv .venv )
call .venv\Scripts\activate.bat
python -m pip install -r requirements.txt
if not exist data mkdir data
start http://localhost:8000
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
pause
