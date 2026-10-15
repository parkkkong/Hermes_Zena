@echo off
title ZENA Workspace (Electron Desktop App)
cd /d "%~dp0"

REM RVC 서버(포트 8002)가 꺼져있으면 백그라운드로 자동 실행
powershell -Command "if (!(Test-NetConnection -ComputerName 127.0.0.1 -Port 8002 -InformationLevel Quiet)) { Start-Process -WindowStyle Hidden -FilePath '%~dp0.venv\Scripts\python.exe' -ArgumentList '%~dp0scripts\rvc_server.py --port 8002' }"

REM Hermes 게이트웨이(포트 8643)가 꺼져있으면 백그라운드로 자동 실행
powershell -Command "if (!(Test-NetConnection -ComputerName 127.0.0.1 -Port 8643 -InformationLevel Quiet)) { Start-Process -WindowStyle Hidden -FilePath 'cmd.exe' -ArgumentList '/c hermes -p default gateway start' }"

cd /d "%~dp0desktop-avatar"
npm run workspace
