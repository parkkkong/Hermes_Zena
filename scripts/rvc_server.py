import os
import sys
import tempfile
import argparse
import base64
import asyncio
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, UploadFile, File, Form, Request, HTTPException, Query
from fastapi.responses import Response, JSONResponse
from fastapi.middleware.cors import CORSMiddleware
import uvicorn

# 워크스페이스 루트를 기준으로 경로 설정
WORKSPACE_ROOT = Path(__file__).resolve().parent.parent
os.chdir(WORKSPACE_ROOT)

from infer_rvc_python import BaseLoader

app = FastAPI(title="ZENA RVC Voice Conversion Service", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# 전역 컨버터 인스턴스
converter: Optional[BaseLoader] = None
CURRENT_MODEL = "IUs_KLM.pth"
CURRENT_INDEX = "IUs_KLM.index"
PITCH_ALGO = "rmvpe+"
DEFAULT_INDEX_RATE = 0.7
TAG = "zena_iu"
lock = asyncio.Lock()


def init_converter(model_path: str = "IUs_KLM.pth", index_path: str = "IUs_KLM.index"):
    global converter, CURRENT_MODEL, CURRENT_INDEX
    print(f"[RVC] Initializing converter with model: {model_path}, index: {index_path}...")
    
    if not os.path.exists(model_path):
        raise FileNotFoundError(f"Model file not found: {model_path}")
    
    converter = BaseLoader(only_cpu=False)
    converter.apply_conf(
        tag=TAG,
        file_model=model_path,
        file_index=index_path if os.path.exists(index_path) else "",
        pitch_algo=PITCH_ALGO,
        pitch_lvl=0,
        index_influence=DEFAULT_INDEX_RATE,
        resample_sr=0,
    )
    CURRENT_MODEL = model_path
    CURRENT_INDEX = index_path
    print(f"[RVC] Model {model_path} loaded successfully into GPU memory.")


@app.on_event("startup")
async def startup_event():
    init_converter()
    print("[RVC] Service is ready to serve requests.")


@app.get("/health")
async def health():
    import torch
    return {
        "status": "ok",
        "model": CURRENT_MODEL,
        "index": CURRENT_INDEX,
        "pitch_algo": PITCH_ALGO,
        "cuda_available": torch.cuda.is_available(),
        "device_name": torch.cuda.get_device_name(0) if torch.cuda.is_available() else "CPU",
    }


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
    if converter is None:
        raise HTTPException(status_code=503, detail="RVC Converter not initialized")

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

    # 임시 디렉토리에서 변환 수행
    with tempfile.TemporaryDirectory() as tmp_dir:
        # 입력 데이터 헤더 감지: RIFF인 경우 .wav, 그 외에는 .mp3
        input_ext = ".wav" if audio_bytes.startswith(b"RIFF") else ".mp3"
        input_path = os.path.join(tmp_dir, f"input_source{input_ext}")
        with open(input_path, "wb") as f:
            f.write(audio_bytes)

        async with lock:
            # 피치나 인덱스 레이트 동적 적용 필요 시 apply_conf 재호출
            converter.apply_conf(
                tag=TAG,
                file_model=CURRENT_MODEL,
                file_index=CURRENT_INDEX if os.path.exists(CURRENT_INDEX) else "",
                pitch_algo=PITCH_ALGO,
                pitch_lvl=pitch,
                index_influence=index_rate,
            )
            # 변환 실행
            loop = asyncio.get_event_loop()
            results = await loop.run_in_executor(
                None,
                lambda: converter([input_path], [TAG], overwrite=True, show_progress=False)
            )

        if not results or not os.path.exists(results[0]):
            raise HTTPException(status_code=500, detail="Voice conversion output file missing")

        output_path = results[0]
        with open(output_path, "rb") as f:
            converted_wav = f.read()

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
    args = parser.parse_args()

    CURRENT_MODEL = args.model
    CURRENT_INDEX = args.index

    print(f"Starting ZENA RVC Server on http://{args.host}:{args.port}")
    uvicorn.run(app, host=args.host, port=args.port, log_level="info")
