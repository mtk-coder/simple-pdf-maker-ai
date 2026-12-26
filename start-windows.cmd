@echo off
cd /d "%~dp0"
where py >nul 2>&1
if errorlevel 1 (
  python editor.py --open
) else (
  py -3 editor.py --open
)
if errorlevel 1 pause
