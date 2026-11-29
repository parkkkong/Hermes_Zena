"""
5090-Comfy 원클릭 세팅 & Basalt(QFN_DQ8) 복원 CLI 브리지
========================================================
D:\\GitHub\\zenos_b_setting\\mcp\\zenos_comfy_mcp.py 의 검증된 뮤텍스 제어 함수를 재사용하여
1) status: 5090 모니터(:9100), Basalt(:8080), ComfyUI(:8188) 상태 조회
2) start : Basalt(QFN_DQ8) 언로드 -> ComfyUI 도커 기동 -> :8188 준비 대기
3) stop  : ComfyUI 메모리 해제 및 도커 중지 -> Basalt(QFN_DQ8) 복원
을 수행하고 결과를 단일 JSON으로 stdout에 출력합니다.
"""

import json
import sys
import urllib.request
from datetime import datetime
from pathlib import Path

for _stream in (sys.stdout, sys.stderr):
    if hasattr(_stream, "reconfigure"):
        _stream.reconfigure(encoding="utf-8", errors="replace")

ZENOS_MCP_DIR = Path(r"D:\GitHub\zenos_b_setting\mcp")
if str(ZENOS_MCP_DIR) not in sys.path:
    sys.path.insert(0, str(ZENOS_MCP_DIR))

from zenos_comfy_mcp import (  # noqa: E402
    BASALT_BASE_URL,
    COMFY_BASE_URL,
    MONITOR_BASE_URL,
    ensure_comfy_active,
    get_vram_used_mib,
    is_basalt_loaded,
    is_comfy_alive,
    switch_to_basalt,
)


def fetch_json(url: str, timeout: float = 2.0):
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "zena-5090-comfy-setup"})
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except Exception:
        return None


def ts() -> str:
    return datetime.now().strftime("%H:%M:%S")


def cmd_status() -> int:
    metrics = fetch_json(f"{MONITOR_BASE_URL}/metrics.json", timeout=2.0)
    basalt = fetch_json(f"{BASALT_BASE_URL}/health", timeout=2.0)
    comfy_alive = is_comfy_alive()
    basalt_loaded = is_basalt_loaded()
    vram_mib = get_vram_used_mib()

    gpu = (metrics or {}).get("gpu") if isinstance(metrics, dict) else None
    payload = {
        "success": True,
        "action": "status",
        "comfyAlive": comfy_alive,
        "comfyUrl": COMFY_BASE_URL,
        "basaltAlive": basalt is not None,
        "basaltLoaded": basalt_loaded,
        "basaltModel": (basalt or {}).get("model") if isinstance(basalt, dict) else None,
        "vramUsedMib": vram_mib if vram_mib < 99999.0 else None,
        "gpu": gpu,
    }
    print(json.dumps(payload, ensure_ascii=True))
    return 0


def cmd_start() -> int:
    logs = []
    try:
        initial_basalt = is_basalt_loaded()
        initial_comfy = is_comfy_alive()
        initial_vram = get_vram_used_mib()
        vram_text = f"{initial_vram:.0f} MiB" if initial_vram < 99999.0 else "unknown"
        logs.append(
            f"[{ts()}] [5090-Comfy] 초기 상태 - Basalt 로드: {initial_basalt}, ComfyUI 활성: {initial_comfy}, VRAM: {vram_text}"
        )

        if initial_basalt:
            logs.append(f"[{ts()}] [5090-Comfy] Basalt(QFN_DQ8) VRAM 언로드 요청 중...")

        if not initial_comfy:
            logs.append(f"[{ts()}] [5090-Comfy] ComfyUI 도커 컨테이너 기동 및 :8188 헬스체크 대기 중...")

        result = ensure_comfy_active()
        final_vram = get_vram_used_mib()
        final_basalt = is_basalt_loaded()
        final_comfy = is_comfy_alive()
        final_vram_text = f"{final_vram:.0f} MiB" if final_vram < 99999.0 else "unknown"

        logs.append(
            f"[{ts()}] [5090-Comfy] 기동 완료 (status={result.get('status')}, ComfyUI={final_comfy}, VRAM={final_vram_text})"
        )

        payload = {
            "success": True,
            "action": "start",
            "comfyStatus": result.get("status"),
            "comfyUrl": result.get("comfy_url", COMFY_BASE_URL),
            "basaltUnloaded": initial_basalt and not final_basalt,
            "vramUsedMib": final_vram if final_vram < 99999.0 else None,
            "logs": "\n".join(logs),
        }
        print(json.dumps(payload, ensure_ascii=True))
        return 0
    except Exception as exc:
        logs.append(f"[{ts()}] [5090-Comfy] ERROR: {exc}")
        payload = {
            "success": False,
            "action": "start",
            "error": str(exc),
            "logs": "\n".join(logs),
        }
        print(json.dumps(payload, ensure_ascii=True))
        return 1


def cmd_stop() -> int:
    logs = []
    try:
        logs.append(f"[{ts()}] [5090-Comfy] ComfyUI 메모리 해제 및 도커 중지 -> Basalt(QFN_DQ8) 복원 시작...")
        result = switch_to_basalt()
        status = result.get("status", "unknown")
        final_basalt = is_basalt_loaded()
        final_comfy = is_comfy_alive()
        logs.append(
            f"[{ts()}] [5090-Comfy] 복원 결과 (status={status}, Basalt={final_basalt}, ComfyUI={final_comfy})"
        )

        success = status != "busy"
        payload = {
            "success": success,
            "action": "stop",
            "resultStatus": status,
            "basaltLoaded": final_basalt,
            "comfyAlive": final_comfy,
            "message": result.get("message", ""),
            "logs": "\n".join(logs),
        }
        if not success:
            payload["error"] = result.get("message", "ComfyUI 작업 중이라 복원할 수 없습니다.")
        print(json.dumps(payload, ensure_ascii=True))
        return 0 if success else 1
    except Exception as exc:
        logs.append(f"[{ts()}] [5090-Comfy] ERROR: {exc}")
        payload = {
            "success": False,
            "action": "stop",
            "error": str(exc),
            "logs": "\n".join(logs),
        }
        print(json.dumps(payload, ensure_ascii=True))
        return 1


def main() -> int:
    action = sys.argv[1].lower().strip() if len(sys.argv) > 1 else "status"
    if action == "status":
        return cmd_status()
    if action == "start":
        return cmd_start()
    if action == "stop":
        return cmd_stop()

    print(
        json.dumps(
            {"success": False, "error": f"Unknown action: {action}. Use status|start|stop."},
            ensure_ascii=True,
        )
    )
    return 1


if __name__ == "__main__":
    sys.exit(main())
