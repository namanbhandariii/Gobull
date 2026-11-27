@echo off
cd /d "%~dp0"
if exist ".venv\Scripts\python.exe" (
  ".venv\Scripts\python.exe" sync_nse_symbols.py %*
) else (
  python sync_nse_symbols.py %*
)
pause
