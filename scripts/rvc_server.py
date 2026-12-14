import os
import sys
import io
import gc
import time
import tempfile
import argparse
import base64
import asyncio
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Optional, Tuple

import soundfile as sf
from fastapi import FastAPI, UploadFile, File, Form, Request, HTTPException, Query
from fastapi.responses import Response, JSONResponse
from fastapi.middleware.cors import CORSMiddleware
import uvicorn

# 워크스페이스 루트를 기준으로 경로 설정
WORKSPACE_ROOT = Path(__file__).resolve().parent.parent
os.chdir(WORKSPACE_ROOT)

# 전역 컨버터 인스턴스 및 상태 (torch / infer_rvc_python은 첫 변환 시 지연 임포트)
converter: Optional[Any] = None
CURRENT_MODEL = "IUs_KLM.pth"
CURRENT_INDEX = "IUs_KLM.index"
PITCH_ALGO = "rmvpe+"
DEFAULT_INDEX_RATE = 0.7
TAG = "zena_iu"
PRELOAD_ON_STARTUP = os.environ.get("RVC_PRELOAD", "0") == "1"
IDLE_TIMEOUT_SECONDS = int(os.environ.get("RVC_IDLE_TIMEOUT", "180"))  # 3분 미사용 시 자동 언로드 (0이면 비활성화)

lock = asyncio.Lock()
_applied_conf: Optional[Tuple[str, str, int, float]] = None
_model_loaded: bool = False
_last_used_at: float = 0.0


def _ensure_converter_ready(pitch: int, index_rate: float) -> Any:
    """필요 시 BaseLoader를 지연 초기화하고, 설정이 바뀐 경우에만 apply_conf를 호출합니다."""
    global converter, _applied_conf

    if not os.path.exists(CURRENT_MODEL):
        raise FileNotFoundError(f"Model file not found: {CURRENT_MODEL}")

    index_path = CURRENT_INDEX if os.path.exists(CURRENT_INDEX) else ""

    if converter is None:
        print(f"[RVC] Lazy-initializing BaseLoader for model: {CURRENT_MODEL}...")
        from infer_rvc_python import BaseLoader
        converter = BaseLoader(only_cpu=False)
        _applied_conf = None

    desired_conf = (CURRENT_MODEL, index_path, int(pitch), float(index_rate))
    if _applied_conf != desired_conf:
        converter.apply_conf(
            tag=TAG,
            file_model=CURRENT_MODEL,
            file_index=index_path,
            pitch_algo=PITCH_ALGO,
            pitch_lvl=int(pitch),
            index_influence=float(index_rate),
            resample_sr=0,
        )
        _applied_conf = desired_conf

    return converter


def _unload_models_sync() -> bool:
    """GPU/RAM에 캐시된 RVC·HuBERT·RMVPE·FAISS 모델을 즉시 언로드합니다."""
    global _model_loaded, _applied_conf

    if converter is None or not _model_loaded:
        return False

    print("[RVC] Unloading cached models from GPU/RAM...")
    converter.unload_models()
    _model_loaded = False
    _applied_conf = None
    gc.collect()
    try:
        import torch
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
            torch.cuda.ipc_collect()
    except Exception:
        pass
    print("[RVC] Models unloaded.")
    return True


async def _idle_unload_watcher():
    """일정 시간 요청이 없으면 자동으로 GPU/RAM 캐시를 비우는 백그라운드 감시 루프."""
    while True:
        await asyncio.sleep(30)
        if IDLE_TIMEOUT_SECONDS <= 0 or not _model_loaded:
            continue
        idle_sec = time.monotonic() - _last_used_at
        if idle_sec >= IDLE_TIMEOUT_SECONDS:
            async with lock:
                if _model_loaded and (time.monotonic() - _last_used_at) >= IDLE_TIMEOUT_SECONDS:
                    loop = asyncio.get_running_loop()
                    await loop.run_in_executor(None, _unload_models_sync)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    global _model_loaded, _last_used_at

    if not os.path.exists(CURRENT_MODEL):
        raise FileNotFoundError(f"Model file not found: {CURRENT_MODEL}")

    if PRELOAD_ON_STARTUP:
        _ensure_converter_ready(0, DEFAULT_INDEX_RATE)
        _model_loaded = True
        _last_used_at = time.monotonic()
        print(f"[RVC] Model {CURRENT_MODEL} preloaded into GPU memory.")
    else:
        print(f"[RVC] Service ready (lazy-load enabled, idle_timeout={IDLE_TIMEOUT_SECONDS}s).")

    watcher_task = asyncio.create_task(_idle_unload_watcher())
    try:
        yield
    finally:
        watcher_task.cancel()
        try:
            await watcher_task
        except asyncio.CancelledError:
            pass
        _unload_models_sync()


app = FastAPI(title="ZENA RVC Voice Conversion Service", version="1.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
async def health():
    idle_sec = round(time.monotonic() - _last_used_at, 1) if _model_loaded and _last_used_at > 0 else None
    torch_mod = sys.modules.get("torch")
    cuda_available = bool(torch_mod.cuda.is_available()) if torch_mod is not None else None
    device_name = (
        torch_mod.cuda.get_device_name(0)
        if (torch_mod is not None and cuda_available)
        else ("lazy (not loaded)" if torch_mod is None else "CPU")
    )
    return {
        "status": "ok",
        "model": CURRENT_MODEL,
        "index": CURRENT_INDEX,
        "pitch_algo": PITCH_ALGO,
        "loaded": _model_loaded,
        "idle_seconds": idle_sec,
        "idle_timeout_seconds": IDLE_TIMEOUT_SECONDS,
        "cuda_available": cuda_available,
        "device_name": device_name,
    }


@app.post("/unload")
async def unload_endpoint():
    """수동으로 RVC 모델 VRAM/RAM 캐시를 즉시 해제합니다."""
    async with lock:
        loop = asyncio.get_running_loop()
        unloaded = await loop.run_in_executor(None, _unload_models_sync)
    return {"status": "ok", "unloaded": unloaded, "loaded": _model_loaded}


def _run_cached_inference(input_path: str, pitch: int, index_rate: float) -> bytes:
    """BaseLoader.generate_from_cache를 사용해 모델·FAISS 인덱스를 재로딩 없이 재사용합니다."""
    global _model_loaded, _last_used_at

    conv = _ensure_converter_ready(pitch, index_rate)
    audio_opt, final_sr = conv.generate_from_cache(audio_data=input_path, tag=TAG)
    _model_loaded = True
    _last_used_at = time.monotonic()

    buf = io.BytesIO()
    sf.write(buf, audio_opt, final_sr, format="WAV", subtype="PCM_16")
    return buf.getvalue()


@app.post("/convert")
async def convert_voice(
    request: Request,
    pitch: int = Query(0, description="Pitch semitones (-12 to 12)"),
    index_rate: float = Query(DEFAULT_INDEX_RATE, description="Feature index influence (0.0 to 1.0)"),
):
    """
    오디오 데이터를 받아 아이유 RVC 모델로 변환하여 WAV 바이너리로 반환합니다.
    지원 입력 형식:
    - multipart/form-data (file 또는 audio 파라미터)
    - raw audio binary (application/octet-stream 등)
    - JSON: {"audio_base64": "...", "pitch": 0, "index_rate": 0.7}
    """
    audio_bytes: bytes = b""
    content_type = request.headers.get("content-type", "")

    if "multipart/form-data" in content_type:
        form = await request.form()
        uploaded = form.get("file") or form.get("audio")
        if uploaded and hasattr(uploaded, "read"):
            audio_bytes = await uploaded.read()
        pitch_val = form.get("pitch")
        if pitch_val is not None:
            try:
                pitch = int(pitch_val)
            except ValueError:
                pass
        index_val = form.get("index_rate")
        if index_val is not None:
            try:
                index_rate = float(index_val)
            except ValueError:
                pass
    elif "application/json" in content_type:
        try:
            body = await request.json()
            raw_b64 = body.get("audio_base64") or body.get("audio") or ""
            if raw_b64.startswith("data:"):
                raw_b64 = raw_b64.split(",", 1)[1]
            audio_bytes = base64.b64decode(raw_b64)
            if "pitch" in body:
                pitch = int(body["pitch"])
            if "index_rate" in body:
                index_rate = float(body["index_rate"])
        except Exception as e:
            raise HTTPException(status_code=400, detail=f"Invalid JSON body: {str(e)}")
    else:
        # Raw binary
        audio_bytes = await request.body()

    if not audio_bytes or len(audio_bytes) < 100:
        raise HTTPException(status_code=400, detail="Empty or invalid audio data received")

    # 임시 디렉토리에서 변환 수행 (generate_from_cache로 모델/FAISS 재로딩 방지 + 메모리 WAV 인코딩)
    with tempfile.TemporaryDirectory() as tmp_dir:
        # 입력 데이터 헤더 감지: RIFF인 경우 .wav, 그 외에는 .mp3
        input_ext = ".wav" if audio_bytes.startswith(b"RIFF") else ".mp3"
        input_path = os.path.join(tmp_dir, f"input_source{input_ext}")
        with open(input_path, "wb") as f:
            f.write(audio_bytes)

        async with lock:
            loop = asyncio.get_running_loop()
            converted_wav = await loop.run_in_executor(
                None,
                _run_cached_inference,
                input_path,
                pitch,
                index_rate,
            )

        if not converted_wav:
            raise HTTPException(status_code=500, detail="Voice conversion returned empty output")

    return Response(
        content=converted_wav,
        media_type="audio/wav",
        headers={
            "Content-Disposition": "inline; filename=converted.wav",
            "X-RVC-Model": CURRENT_MODEL,
            "X-RVC-Pitch": str(pitch),
        }
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="ZENA RVC Voice Conversion Server")
    parser.add_argument("--host", type=str, default="127.0.0.1", help="Host address")
    parser.add_argument("--port", type=int, default=8002, help="Port to listen on")
    parser.add_argument("--model", type=str, default="IUs_KLM.pth", help="Model path (.pth)")
    parser.add_argument("--index", type=str, default="IUs_KLM.index", help="Index path (.index)")
    parser.add_argument(
        "--idle-timeout",
        type=int,
        default=IDLE_TIMEOUT_SECONDS,
        help="Seconds of inactivity before unloading GPU/RAM models (0 to disable)",
    )
    parser.add_argument(
        "--preload",
        action="store_true",
        default=PRELOAD_ON_STARTUP,
        help="Preload model into GPU on startup instead of lazy-loading on first request",
    )
    args = parser.parse_args()

    CURRENT_MODEL = args.model
    CURRENT_INDEX = args.index
    IDLE_TIMEOUT_SECONDS = args.idle_timeout
    PRELOAD_ON_STARTUP = args.preload

    print(f"Starting ZENA RVC Server on http://{args.host}:{args.port}")
    uvicorn.run(app, host=args.host, port=args.port, log_level="info")
