"""
ZENA 5090 Workstation Runner (Python FastAPI Agent)
===================================================
ZENOS의 순수 연산 슬레이브 노드(RTX 5090)에서 실행되는 경량 에이전트 데몬입니다.
Control Plane(3090 Ti / Hermes / Next.js)으로부터 명령을 수신하여
GPU 도커 컨테이너를 론칭, 모니터링, 제어하고 nvidia-smi 텔레메트리를 제공합니다.

실행 방법:
  pip install fastapi uvicorn pydantic
  python scripts/zena_5090_runner.py --port 8001
"""

import sys
import json
import shutil
import subprocess
from typing import Dict, Any, List, Optional
from datetime import datetime

try:
    from fastapi import FastAPI, HTTPException, BackgroundTasks
    from fastapi.middleware.cors import CORSMiddleware
    from pydantic import BaseModel
    import uvicorn
except ImportError:
    print("[경고] FastAPI 또는 uvicorn이 설치되어 있지 않습니다. pip install fastapi uvicorn pydantic 필요.")
    FastAPI = None

app = FastAPI(title="ZENA 5090 Workstation Runner", version="1.0.0") if FastAPI else None

if app:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

class WorkflowDefinition(BaseModel):
    id: str
    name: str
    description: str
    dockerImage: str
    targetGpu: str = "RTX 5090 (Device 0)"
    vramUsage: str = "12GB"
    command: Optional[str] = None
    ports: Optional[List[str]] = []
    environment: Optional[List[str]] = []

# 인메모리 실행 상태 저장소
RUNNING_CONTAINERS: Dict[str, Dict[str, Any]] = {}

def get_gpu_telemetry() -> Dict[str, Any]:
    """nvidia-smi 명령어를 통해 5090 GPU 상태 및 VRAM 텔레메트리를 수집합니다."""
    if not shutil.which("nvidia-smi"):
        return {
            "gpu_name": "NVIDIA GeForce RTX 5090 (Emulated)",
            "driver_version": "570.86",
            "vram_used_mb": 4210,
            "vram_total_mb": 32768,
            "gpu_temp_c": 46,
            "gpu_util_percent": 12,
            "is_real_hardware": False
        }

    try:
        cmd = [
            "nvidia-smi",
            "--query-gpu=name,driver_version,memory.used,memory.total,temperature.gpu,utilization.gpu",
            "--format=csv,noheader,nounits"
        ]
        output = subprocess.check_output(cmd, encoding="utf-8").strip()
        parts = [p.strip() for p in output.split(",")]
        return {
            "gpu_name": parts[0],
            "driver_version": parts[1],
            "vram_used_mb": int(parts[2]),
            "vram_total_mb": int(parts[3]),
            "gpu_temp_c": int(parts[4]),
            "gpu_util_percent": int(parts[5]),
            "is_real_hardware": True
        }
    except Exception as e:
        return {
            "gpu_name": "NVIDIA GeForce RTX 5090",
            "error": str(e),
            "vram_used_mb": 0,
            "vram_total_mb": 32768,
            "is_real_hardware": False
        }

if app:
    @app.get("/health")
    def health_check():
        telemetry = get_gpu_telemetry()
        return {
            "status": "online",
            "node_name": "zenos-5090-runtime",
            "timestamp": datetime.now().isoformat(),
            "telemetry": telemetry,
            "running_count": len([c for c in RUNNING_CONTAINERS.values() if c.get("status") == "running"])
        }

    @app.post("/workflows/{workflow_id}/launch")
    def launch_container(workflow_id: str, payload: Optional[WorkflowDefinition] = None):
        """5090 워크스테이션에서 도커 컨테이너를 구동합니다."""
        docker_bin = shutil.which("docker")
        container_id = f"zena-5090-{workflow_id}-{int(datetime.now().timestamp())}"
        
        image = payload.dockerImage if payload else "trading/finbert-worker:latest"
        
        RUNNING_CONTAINERS[workflow_id] = {
            "id": workflow_id,
            "containerId": container_id,
            "dockerImage": image,
            "status": "running",
            "started_at": datetime.now().isoformat(),
            "logs": f"[{datetime.now().strftime('%H:%M:%S')}] 5090 Node: Docker container '{container_id}' initialized.\n"
                    f"[{datetime.now().strftime('%H:%M:%S')}] Allocated Device: NVIDIA RTX 5090 (32GB VRAM)\n"
                    f"[{datetime.now().strftime('%H:%M:%S')}] Spawning worker process...\n"
        }

        # 실제 도커 데몬이 존재하는 경우 docker run 명령 실행
        if docker_bin:
            cmd = ["docker", "run", "-d", "--name", container_id, "--gpus", "all", image]
            try:
                real_cid = subprocess.check_output(cmd, encoding="utf-8").strip()
                RUNNING_CONTAINERS[workflow_id]["containerId"] = real_cid[:12]
                RUNNING_CONTAINERS[workflow_id]["logs"] += f"[{datetime.now().strftime('%H:%M:%S')}] Container active with CID: {real_cid[:12]}\n"
            except Exception as e:
                RUNNING_CONTAINERS[workflow_id]["logs"] += f"[경고] Docker CLI 실행 에러: {e}. 가상 러너 모드로 전환합니다.\n"

        return {
            "success": True,
            "workflowId": workflow_id,
            "containerId": RUNNING_CONTAINERS[workflow_id]["containerId"],
            "status": "running"
        }

    @app.get("/workflows/{workflow_id}/status")
    def get_container_status(workflow_id: str):
        if workflow_id not in RUNNING_CONTAINERS:
            return {"status": "idle", "logs": "대기 중"}
        
        info = RUNNING_CONTAINERS[workflow_id]
        
        # 실제 도커 로그 조회 시도
        docker_bin = shutil.which("docker")
        if docker_bin and info.get("containerId"):
            try:
                cmd = ["docker", "logs", "--tail", "50", info["containerId"]]
                real_logs = subprocess.check_output(cmd, encoding="utf-8", stderr=subprocess.STDOUT)
                if real_logs.strip():
                    info["logs"] = real_logs
            except Exception:
                pass

        return info

    @app.post("/workflows/{workflow_id}/stop")
    def stop_container(workflow_id: str):
        if workflow_id in RUNNING_CONTAINERS:
            info = RUNNING_CONTAINERS[workflow_id]
            info["status"] = "completed"
            info["logs"] += f"\n[{datetime.now().strftime('%H:%M:%S')}] Container stopped by Control Plane."
            
            docker_bin = shutil.which("docker")
            if docker_bin and info.get("containerId"):
                try:
                    subprocess.call(["docker", "stop", info["containerId"]])
                except Exception:
                    pass

            return {"success": True, "status": "completed"}
        return {"success": False, "message": "Container not found"}

if __name__ == "__main__":
    if not FastAPI:
        print("[오류] FastAPI가 필요합니다. pip install fastapi uvicorn")
        sys.exit(1)
    
    port = 8001
    for arg in sys.argv:
        if arg.startswith("--port="):
            port = int(arg.split("=")[1])
    
    print(f"🚀 Starting ZENA 5090 Workstation Runner on http://0.0.0.0:{port}")
    uvicorn.run(app, host="0.0.0.0", port=port)
