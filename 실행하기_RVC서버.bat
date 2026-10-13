@echo off
title ZENA RVC Server (IU Voice)
cd /d "%~dp0"

echo ===================================================
echo [ZENA] Starting RVC Voice Conversion Service (IU)
echo [ZENA] Port: 8002 ^| Model: IUs_KLM.pth
echo ===================================================

.venv\Scripts\python.exe scripts\rvc_server.py --port 8002
pause
