@echo off
title NeuroGuard - Stroke Risk Prediction
cd /d "%~dp0"

python --version >nul 2>&1
if errorlevel 1 (
    echo.
    echo  [!] Python is not installed.
    echo      Install Python 3.12 from python.org and tick "Add python.exe to PATH",
    echo      then run this file again.
    echo.
    start "" https://www.python.org/downloads/release/python-31210/
    pause
    exit /b 1
)

python -c "import flask, sklearn, imblearn, pandas, joblib" >nul 2>&1
if errorlevel 1 (
    echo.
    echo  First run: installing required libraries, please wait...
    echo.
    python -m pip install --disable-pip-version-check -r requirements.txt
    if errorlevel 1 (
        echo.
        echo  [!] Installation failed. Check your internet connection and try again.
        pause
        exit /b 1
    )
)

python app.py
pause
