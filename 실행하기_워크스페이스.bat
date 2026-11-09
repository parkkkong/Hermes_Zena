@echo off
title ZENA Workspace (Electron Desktop App)
cd /d "%~dp0"

REM 이미 백그라운드(최소화) 모드로 실행된 경우가 아니면, 최소화 상태로 프로세스를 분기하고 현재 콘솔창은 즉시 닫음
if not "%1"=="--minimized" (
    start "" /min cmd /c ""%~f0" --minimized"
    exit /b
)

REM RVC 서버(포트 8002)가 꺼져있으면 백그라운드로 자동 실행
powershell -Command "if (!(Test-NetConnection -ComputerName 127.0.0.1 -Port 8002 -InformationLevel Quiet)) { Start-Process -WindowStyle Hidden -FilePath '%~dp0.venv\Scripts\python.exe' -ArgumentList '%~dp0scripts\rvc_server.py --port 8002' }"

REM Hermes 게이트웨이(포트 8643)를 항상 재시작하여 최신 config.yaml 반영
powershell -Command "$conns = Get-NetTCPConnection -LocalPort 8643 -State Listen -ErrorAction SilentlyContinue; foreach ($c in $conns) { Stop-Process -Id $c.OwningProcess -Force -ErrorAction SilentlyContinue }; Start-Sleep -Milliseconds 500; Start-Process -WindowStyle Hidden -FilePath \"$env:LOCALAPPDATA\hermes\gateway-service\Hermes_Gateway.cmd\""

cd /d "%~dp0desktop-avatar"
npm run workspace
