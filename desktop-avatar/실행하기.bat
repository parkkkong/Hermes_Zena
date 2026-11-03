@echo off
title ZENA 3D Desktop Avatar
cd /d "%~dp0"

REM 이미 백그라운드(최소화) 모드로 실행된 경우가 아니면, 최소화 상태로 프로세스를 분기하고 현재 콘솔창은 즉시 닫음
if not "%1"=="--minimized" (
    start "" /min cmd /c ""%~f0" --minimized"
    exit /b
)

npm start
