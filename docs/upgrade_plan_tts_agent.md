# 🚀 Hermes_Zena 업그레이드 계획서 (TTS 로컬화 · 백그라운드 에이전트 · 기능 백로그)

- **작성일:** 2026-10-14 (KST)
- **작성 에이전트:** 제나 (ZENA)
- **출처:** 아카라이브 알파카 채널 #185841237 (로컬 AI 비서 자작기) 비교 분석 + 로컬 환경 실측
- **상태:** 분석·결정 단계 완료, **구현 미착수**

---

## 0. 참고한 원글 요약

5090 단일 GPU 취미 개발자의 로컬 AI 비서:
- 채팅: **Gemma4 uncensored** (평소), 에이전트 모드 시 **Qwen3.8 27B + Hermes**로 모델 교체
- 음성: **Qwen-TTS 가속엔진 → RVC 변환**으로 원하는 목소리 출력
- 캐릭터 등록 / 페르소나 / 아이덴티티 / **호감도** / **장기기억**
- 대화 맥락 요약 → **Z-Image Turbo**로 이미지 생성
- 에이전트로 음성 파일 편집 (노이즈 제거, 화자 분리) 시도
- 예정: **영어회화 센세**, **웹소설 PD**(비평·원고 관리 에이전트)

## 1. 원글 vs Hermes_Zena 현황

| 기능 | 원글 | Hermes_Zena 현재 | 격차 |
|---|---|---|---|
| 채팅 LLM | Gemma4 uncensored | Gemma4 26B-A4B / Qwen3.8 27B (LM Studio) | 동등 |
| TTS | Qwen3-TTS + RVC (로컬) | Edge TTS 클라우드, `ko-KR-SunHiNeural` 고정 | 🔴 큼 |
| 캐릭터/호감도 | 있음 | 시스템 프롬프트 + SQLite 세션 요약만 | 🟡 |
| 이미지 생성 | Z-Image Turbo | 없음 | 🔴 |
| 에이전트 모드 전환 | 있음 | 모델 preload/unload/warmup API 있음 | 🟢 |
| 백그라운드 작업 | 언급 없음 | 5090 러너(도커) 골격만, Hermes runs 미연동 | 🟡 |
| 3D 아바타 / 데스크탑 위젯 | 없음 | VRM + 립싱크 + 표정 + Electron | 🟢 우위 |

---

## 2. 실측된 환경 정보 (2026-10-14)

### 2-1. 하드웨어 / 디스크
- 이 PC GPU: **RTX 3090 Ti 24GB (24,564 MiB)** — 5090은 별도 노드 (`scripts/zena_5090_runner.py`, 포트 8001)
- 디스크 여유: C: 128GB / **D: 425GB** / E: 264GB / G: 251GB
- HF 캐시: `%USERPROFILE%\.cache\huggingface` 에 이미 **94.5GB** 점유 (`HF_HOME` 미설정)
- 프로젝트 `.venv` **없음** (TTS 서버용으로 신규 생성 필요, uv 사용)

### 2-2. VRAM 프로세스별 실측 (LLM 미로드 상태)
| 프로세스 | VRAM |
|---|---|
| dwm (Windows 컴포지터) | 1,025 MB |
| **electron (3D 아바타)** | **733 MB** |
| 브라우저 / IDE / OBS / 기타 | ~1.1 GB |
| **합계** | **≈ 2.85 GB** |

> 결론: **3D 아바타는 VRAM 병목이 아님.** 2D로 바꿔도 절약은 ~0.5GB 수준.
> 측정 명령: `Get-Counter '\GPU Process Memory(*)\Dedicated Usage'`

### 2-3. LM Studio 보유 모델 (`lms ls`)
| 모델 | 구조 | 파일 크기 |
|---|---|---|
| gemma-4-31b-it | Dense 31B | 19.89 GB |
| google/gemma-4-26b-a4b | MoE 26B-A4B | 17.99 GB |
| qwen/qwen3-coder-30b | MoE 30B-A3B | 18.63 GB |
| qwen/qwen3.8-27b | Dense 27B | 17.74 GB |
| nomic-embed-text-v1.5 | 임베딩 | 84 MB |

### 2-4. Hermes 구성
- 게이트웨이: `http://localhost:8643/p/zena/v1` (API 키 `zena-local-api-key-2026`)
- 프로필 설정: `%LOCALAPPDATA%\hermes\profiles\zena\config.yaml`
  - `model.default: qwen/qwen3.8-27b`, `context_length: 65536`
  - `agent.max_turns: 10` ← 에이전트 작업엔 부족
  - `platform_toolsets.cli`: file, memory, skills, terminal, vision, web, mcp ← **delegation 없음**
  - `tts.edge.voice: ko-KR-SunHiNeural` ← **메신저 플랫폼용 설정이며 제나 앱 TTS와 무관**
- Next.js 리라이트: `/hermes/:profile/v1/*` → `localhost:8643/p/:profile/v1/*` (`next.config.js`)

---

## 3. 결정 사항 ① — TTS 로컬화

### 3-1. 선택: `Qwen/Qwen3-TTS-12Hz-0.6B-Base` + `faster-qwen3-tts`
- 한국어 네이티브, 3~10초 레퍼런스 음성으로 제로샷 목소리 복제, Apache 2.0
- `faster-qwen3-tts` v0.5.4 (MIT): CUDA Graph 가속, `[demo]` extra에 **OpenAI 호환 `POST /v1/audio/speech`** 서버 포함
  - 의존성: `qwen-tts-hf>=0.1.1.post1,<0.2`, `transformers>=5.15.1,<6`, `torch>=2.5.1`, `huggingface-hub>=1.5.0,<2`, Python ≥3.10
  - 설치: `faster-qwen3-tts[demo]` (fastapi, uvicorn 포함)

### 3-2. 용량
| 항목 | 크기 | 근거 |
|---|---|---|
| model.safetensors | 1.74 GB | HF API 실측 |
| speech_tokenizer/model.safetensors | 0.65 GB | HF API 실측 (Base 저장소에 포함 → 별도 Tokenizer 저장소 불필요) |
| 모델 합계 | **2.34 GB** | 실측 |
| torch(CUDA) + 의존성 | ~4.5~5.5 GB | 추정 |
| **디스크 총합** | **≈ 7~8 GB** (uv 캐시 중복 시 최대 ~13GB) | |
| **VRAM 상주** | **≈ 3~4 GB** | 추정, 실측 필요 |

> ⚠️ uv 캐시(C:)와 프로젝트(D:)가 다른 드라이브면 하드링크 불가 → torch 중복 복사.
> `$env:UV_CACHE_DIR="D:\.uv-cache"` 및 `$env:HF_HOME="D:\.hf-cache"` 지정 권장.

### 3-3. 통합 지점
- 현재 흐름: `speakCharacter.ts` → `synthesizeVoice.ts` → `POST /api/tts` → `msedge-tts` → `{ audio: "data:audio/mp3;base64,..." }`
- **수정 대상은 `src/pages/api/tts.ts` 한 곳.** 응답 형식 `{ audio: dataURL }`만 유지하면 립싱크(`lipSync.ts`)는 무수정 동작
- 설계: `TTS_PROVIDER=qwen|edge`, `TTS_SERVER_URL` 환경변수 → Qwen 서버 실패 시 **Edge TTS 폴백**
- mime: Qwen 서버가 wav를 주면 `data:audio/wav;base64,...`로 반환 (Web Audio `decodeAudioData`는 wav 지원)

### 3-4. 대안 모델 (참고)
| 모델 | 한국어 | 특징 | 용도 |
|---|---|---|---|
| Qwen3-TTS 1.7B Base | ✅ | 유사도↑, VRAM 6~8GB | 품질 우선 |
| Qwen3-TTS 1.7B VoiceDesign | ✅ | 텍스트로 목소리 설계 | 제나 목소리 창작 |
| GPT-SoVITS v2Pro/v4 | ✅ | 1분 파인튜닝 시 최강 | 특정 캐릭터 박제 |
| CosyVoice 3 | ✅ | Instruct 감정 제어, 150ms 스트리밍 | 감정 표현 |
| Fish Speech / OpenAudio | ✅ | 품질 우수 | ⚠️ 비상업 라이선스 |
| Chatterbox Multilingual | ⚠️ | 한국어 CER 높음 | 비추천 |
| Kokoro | ❌ | 한국어 미지원 | 제외 |
| RVC v2 / Applio | - | 후처리 음색 변환 | 원글 방식 재현 시 |

---

## 4. 결정 사항 ② — VRAM 예산 & LLM 구성

### 4-1. 예산 (3090 Ti)
```
24.5 GB − 2.85 (데스크탑+아바타) − 3.5 (TTS) − 1.0 (여유) ≈ 17 GB  → LLM 가중치 + KV 캐시
```
현재 `gemma-4-26b-a4b` (17.99GB)는 KV 포함 시 **초과**.

### 4-2. Gemma 4 라인업 (MoE는 26B-A4B 하나뿐)
| 모델 | 구조 | 비고 |
|---|---|---|
| E2B | Dense(PLE) ~2.3B 유효 | 엣지용 |
| E4B | Dense(PLE) ~4.5B 유효 | 작지만 한국어 RP 품질 하락 |
| **26B-A4B** | **MoE, 4B 활성** | 유일한 MoE |
| 31B | Dense | 보유 중 |

### 4-3. 검토 옵션
| 옵션 | LLM VRAM(추정) | 3D+TTS 동시 | 품질 | 비고 |
|---|---|---|---|---|
| **A. 26B-A4B IQ4_XS 재다운로드** | ~13.5GB + KV ~1.5GB | ✅ (~21GB) | 경미한 손실 | mmproj(비전) 생략 시 추가 절약 |
| **B. 26B-A4B MoE 전문가 일부 CPU 오프로드** | 5~10GB | ✅ 여유 | 무손실 | LM Studio "MoE 전문가 가중치 CPU 강제" 레이어 수 옵션, 추가 다운로드 불필요 |
| C. E4B로 다운그레이드 | ~5~8GB | ✅ | ❌ 하락 | 비추천 |
| D. 2D 아바타 + 26B Q4 + TTS | ~17GB | 빠듯 | 유지 | 절약 0.5GB뿐, 비추천 |

**추천:** 3D + TTS + 26B-A4B 유지, **B 먼저 실측 → 부족하면 A**.
**에이전트 모드(Qwen 27B, 17.7GB)**: TTS와 동시 불가 → 에이전트 진입 시 TTS 언로드, 종료 시 재로드 (원글과 동일 전략). 또는 TTS를 5090 노드로 이전.

> 모든 A/B 수치는 파라미터×비트 기반 **추정치**. 로드 후 `nvidia-smi`로 실측할 것.

---

## 5. 결정 사항 ③ — 백그라운드 서브에이전트 + 제나 보고

### 5-1. Hermes 제공 기능
| 기능 | 성격 | 용도 |
|---|---|---|
| `delegate_task` | fork→join 함수 호출, 기본 최대 10 병렬, `output_schema` 지원 | 대화 중 짧은 위임 |
| **`/v1/runs` API** | 비동기 실행 + SSE + steer/stop/approval | **앱 주도 백그라운드 잡** ⭐ |
| Kanban | SQLite 영속 작업 큐, 재시작 생존, 사람 개입 | 장기 작업 (웹소설 PD 등) |

> ⚠️ 공식 문서: **API 서버 모드에서는 async delegation 완료가 세션 타임라인 row만 추가되고, 다음 모델 턴은 클라이언트 책임.** 메신저처럼 자동 푸시되지 않음 → 앱에 감시/보고 레이어 필요.

### 5-2. 로컬 게이트웨이 지원 확인 (`GET /p/zena/v1/capabilities` 실측)
```
POST /v1/runs                     잡 제출
GET  /v1/runs/{run_id}            상태
GET  /v1/runs/{run_id}/events     SSE 이벤트 (10초마다 ": keepalive" 주석 라인 → 파서에서 무시)
POST /v1/runs/{run_id}/steer      실행 중 방향 수정
POST /v1/runs/{run_id}/stop       중단
POST /v1/runs/{run_id}/approval   위험 작업 승인
GET  /api/sessions/{id}/messages  세션 타임라인 (위임 완료 row 확인)
POST /v1/responses                서버측 대화 상태 (previous_response_id / conversation)
```
> `/v1/runs` 요청/응답 바디 스키마는 아직 미확인 → 구현 전 Hermes 소스(`NousResearch/hermes-agent`) 또는 실제 호출로 확인 필요.

### 5-3. 목표 흐름
```mermaid
sequenceDiagram
    participant U as 사용자
    participant Z as 제나 (채팅)
    participant N as Next.js JobManager
    participant H as Hermes /v1/runs (worker)
    participant DB as SQLite jobs

    U->>Z: "이 음성파일 노이즈 제거해줘"
    Z->>N: /bg 명령 or [JOB:...] 태그 감지
    N->>H: POST /v1/runs
    H-->>N: run_id
    N->>DB: INSERT running
    Z-->>U: "맡겨놨어, 끝나면 말해줄게"
    H-->>N: SSE 진행 이벤트
    N->>DB: 진행 업데이트
    H-->>N: 완료 + 결과(JSON)
    N->>Z: 결과를 시스템 메시지로 주입
    Z-->>U: 🔔 결과 보고 (TTS + 표정)
```

### 5-4. 설계 원칙
- **worker 프로필 분리** (`profiles/worker`): `max_turns` 60~100, 전체 도구, 페르소나 없음
- worker 결과는 **건조한 JSON** (`output_schema`) → **말투 입히기는 제나**가 담당 (토큰 절약, 결과 일관성)
- zena 프로필은 `max_turns: 10` 유지 + `delegation` 툴셋만 추가

---

## 6. 📋 기능 백로그 (다음 에이전트용)

우선순위: P0(즉시) > P1 > P2 > P3. 난이도: 🟢하 🟡중 🔴상

### P0 — TTS 로컬화
| ID | 작업 | 대상 파일 | 난이도 |
|---|---|---|---|
| TTS-1 | uv로 TTS 전용 venv 생성 (`UV_CACHE_DIR`, `HF_HOME`을 D:로) 후 `faster-qwen3-tts[demo]` 설치 | `tts-server/` (신규, 위치는 사용자 확인) | 🟢 |
| TTS-2 | `Qwen/Qwen3-TTS-12Hz-0.6B-Base` 다운로드 + OpenAI 호환 서버 기동 스크립트 | `scripts/start_tts_server.ps1` (신규) | 🟢 |
| TTS-3 | 제나 레퍼런스 음성(3~10초 wav + 대본) 준비 | `data/voices/zena/` (신규) | 🟢 (사용자 자료 필요) |
| TTS-4 | `/api/tts`를 provider 스위치 구조로 변경, Qwen 실패 시 Edge 폴백 | `src/pages/api/tts.ts` | 🟢 |
| TTS-5 | Electron 기동 시 TTS 서버 자동 실행/종료 (Hermes 기동 패턴 재사용) | `desktop-avatar/index.js` | 🟡 |
| TTS-6 | VRAM/지연시간 실측 후 이 문서 수치 갱신 | - | 🟢 |

### P0 — LLM VRAM 최적화
| ID | 작업 | 난이도 |
|---|---|---|
| VRAM-1 | Gemma 26B-A4B에 MoE 전문가 CPU 오프로드 적용 후 VRAM·tok/s 측정 (옵션 B) | 🟢 |
| VRAM-2 | 부족 시 IQ4_XS GGUF 다운로드 (옵션 A), mmproj 제외 | 🟢 |
| VRAM-3 | 에이전트 모드 진입/종료 시 TTS 언로드/재로드 훅 (`src/pages/api/models/prepare.ts`, `unload.ts` 확장) | 🟡 |

### P1 — 백그라운드 에이전트
| ID | 작업 | 대상 파일 | 난이도 |
|---|---|---|---|
| BG-1 | `/v1/runs` 요청/응답 스키마 확인 (소스 또는 curl) | - | 🟢 |
| BG-2 | Hermes `worker` 프로필 생성 (Qwen 27B, max_turns↑, 전체 도구) | `%LOCALAPPDATA%\hermes\profiles\worker\config.yaml` | 🟢 |
| BG-3 | zena 프로필에 `delegation` 툴셋 추가 | `profiles\zena\config.yaml` | 🟢 |
| BG-4 | `jobs` 테이블 추가 | `src/server/db.ts` | 🟢 |
| BG-5 | JobManager: runs 제출, SSE 구독, 서버 재시작 시 running 잡 복구 | `src/server/jobManager.ts` (신규) | 🟡 |
| BG-6 | 잡 API (생성/목록/SSE 중계/중단) | `src/pages/api/jobs/*` (신규) | 🟡 |
| BG-7 | `/bg <작업>` 명령 및 `[JOB:...]` 태그 감지 | `src/utils/chatCommands.ts`, `src/utils/textSanitizer.ts` | 🟢 |
| BG-8 | 진행 중 잡 패널 (기존 workflows UI 재활용) | `src/components/workspace/SidebarRail.tsx` | 🟡 |
| BG-9 | 완료 이벤트 → 제나 보고 턴 자동 생성 + TTS + 표정 | `src/pages/index.tsx` | 🟡 |
| BG-10 | 5090 러너를 실제 runs/TTS 워커와 연결 (현재는 도커 시뮬레이션 수준) | `scripts/zena_5090_runner.py` | 🔴 |

### P2 — 원글 기능 따라잡기
| ID | 작업 | 난이도 |
|---|---|---|
| IMG-1 | 대화 요약 → SD 프롬프트 변환 → ComfyUI(Z-Image Turbo) 호출, **BG 잡으로 실행** | 🟡 |
| IMG-2 | 생성 이미지를 `ArtifactCanvas.tsx`에 표시 + 세션에 첨부 | 🟢 |
| CHR-1 | 캐릭터 카드 분리: `data/characters/*.json` (페르소나, 말투, 목소리 ref, VRM 경로, 호감도) | 🟡 |
| CHR-2 | 호감도 수치 (대화 이벤트 기반 증감, 프롬프트 반영) | 🟡 |
| CHR-3 | 캐릭터 전환 시 목소리+아바타+프롬프트 동시 교체 | 🟡 |
| MEM-1 | 장기기억: Hermes memory / `summarizer.ts` 요약 + 임베딩(nomic) 검색 | 🔴 |

### P3 — 특화 에이전트 (Hermes 프로필로 분리)
| ID | 작업 | 난이도 |
|---|---|---|
| AGT-1 | 영어회화 센세 프로필 (`profiles/sensei`) — 교정 피드백, 영어 TTS 음성 | 🟡 |
| AGT-2 | 웹소설 PD 프로필 (`profiles/novel-pd`) — 원고 비평, Kanban으로 장기 관리, Vault MCP 연동 | 🔴 |
| AGT-3 | 음성 편집 스킬 (노이즈 제거/화자 분리: demucs, pyannote 등) — 원글 실험 재현 | 🟡 |

> 프론트는 `/hermes/:profile/v1` 리라이트가 이미 있어 프로필 추가만으로 대부분 연결 가능.

---

## 7. 열린 질문 (사용자 확인 필요)
1. TTS 서버 위치: 3090 Ti 로컬 vs 5090 노드
2. TTS 서버 코드 위치: 워크스페이스 내 `tts-server/` vs 별도 저장소
3. 제나 레퍼런스 음성 소스 (직접 녹음 / 기존 음성 / VoiceDesign으로 생성)
4. RVC 후처리 도입 여부
