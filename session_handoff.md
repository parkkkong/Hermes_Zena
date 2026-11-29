# 📋 Session Handoff Document

- **세션 일시:** 2026-11-29 15:16:00
- **프로젝트:** Hermes_Zena
- **현재 브랜치:** `main`
- **작성 에이전트:** 제나 (ZENA)

---

## 1. 완료된 주요 작업 & 핵심 결정 사항
* [x] **`5090-Basalt-QFN` 로컬 코딩·추론 LLM 워크플로우 모듈 등록:**
  - `data/workflows.json`, `src/types/workspace.ts`, `src/server/workflowComfyBridge.ts` 확장(`moduleType: "basalt_llm"`, `endpoint` 필드, `isBasalt5090WorkflowId` 헬퍼 추가).
  - OpenAI/Anthropic 호환 API(`http://192.168.0.26:8080/v1`), 모델 `Qwen3.8-FN-NVFP4-DQ8` (262K 컨텍스트·비전 지원, Hermes 별칭 `QFN_DQ8` / `zena-fast`), MCP 도구 `mcp__zenos-comfy__manage_b_node_mode(target_mode='basalt')`, 트리거 `/qfn`, `/로컬코딩`, `/basalt` 등록.
  - `GET /api/workflows`에서 `:8080/health`의 `loaded` 상태로 `5090-basalt-qfn` 자동 동기화(`running` ↔ `idle`).
  - `POST /api/workflows/5090-basalt-qfn/launch` 시 `setup_5090_comfy.py stop` (`switch_to_basalt`)을 실행해 ComfyUI 도커 종료 → Basalt(`QFN_DQ8`) VRAM 적재, 상호배타 상태(`5090-comfy-*` → `idle`) 일괄 반영, `QFN_DQ8` 모델 자동 전환 및 엔드포인트 안내 `readyMessage` 반환.
  - `PATCH /api/workflows` (`action: "stop"`)에서 `${BASALT_5090_URL}/v1/unload` 호출로 Basalt VRAM 언로드 및 `WorkflowsPanel`의 `VRAM 언로드` 버튼/채팅 알림(`src/pages/chat.tsx`) 연동.
* [x] **LLM 모델 & 워크플로우 카드 기본 접힘(Compact) 모드 개선:**
  - `ModelsPanel.tsx`, `WorkflowsPanel.tsx` 모두 디폴트 상태에서 **이름 + 상태 배지 + 상단 상태 배지 레벨의 펼침/접기(`IconChevronDown`) 아이콘**만 1줄로 간결하게 표시하고, 확장 시 기존 상세 정보·컨트롤 전체를 표시.
  - `ModelsPanel.tsx`의 펼침/접기 버튼은 `e.stopPropagation()`으로 카드 본체의 모델 선택(`onSelectModel`)과 분리해 실수 전환 방지.
* [x] **LLM 패널 상단 라우팅/MCP 카드 시각적 분리 (`ModelsPanel.tsx`):**
  - 프로필 상태별 컬러 `1.5px dashed` 외곽선(`zena-fast` 에메랄드 / `zena` 바이올렛 / 수동 오버라이드 앰버), 옅은 틴트 배경, `연결된 프로필 · MCP` 마이크로 라벨, 하단 구분선(`border-b`)을 추가해 모델 카드 목록과 명확히 구분.
* [x] **검증 완료:**
  - `npx tsc --noEmit` & `npx next lint` 종료 코드 `0` (에러 0건).
  - `GET http://localhost:3000/api/workflows` 읽기 전용 응답에서 `5090-basalt-qfn` 등록(`status: "idle"`, `endpoint: "http://192.168.0.26:8080/v1"`) 및 실시간 5090 텔레메트리 정상 확인.

## 2. 변경/생성된 주요 파일 목록
* `data/workflows.json`: `5090-basalt-qfn` 워크플로우 모듈 등록
* `src/types/workspace.ts`: `WorkstationWorkflow.moduleType`에 `"basalt_llm"` 및 `endpoint?: string` 추가
* `src/server/workflowComfyBridge.ts`: `isBasalt5090WorkflowId` 헬퍼 추가
* `src/pages/api/workflows/index.ts`: Basalt 실상태 동기화 및 `PATCH` VRAM 언로드(`/v1/unload`) 추가
* `src/pages/api/workflows/[id]/launch.ts`: `5090-basalt-qfn` 실전 전환(`setup_5090_comfy.py stop`) 및 상호배타 상태 동기화
* `src/components/workspace/sidebar/WorkflowsPanel.tsx`: `API` 엔드포인트 표시, `5090-Basalt-QFN` 프리셋, `VRAM 언로드` 버튼, 기본 접힘/확장 카드 적용
* `src/components/workspace/sidebar/ModelsPanel.tsx`: 기본 접힘/확장 카드 및 상단 `연결된 프로필 · MCP` 점선 외곽선 카드 분리
* `src/pages/chat.tsx`: `5090-basalt-qfn` 론칭(`QFN_DQ8` 자동 전환) 및 `VRAM 언로드` 핸들러 연동
* `session_handoff.md`: 세션 인계 문서 최신화

## 3. 트러블슈팅 및 주의사항 (Gotchas)
* **Windows `cp949` 파이프 인코딩:** Next.js `execFile`로 Python 호출 시 반드시 `PYTHONIOENCODING=utf-8`, `PYTHONUTF8=1` 및 `sys.stdout.reconfigure(encoding="utf-8")` / `ensure_ascii=True`를 유지할 것.
* **Windows SMB 게스트 차단 (`WinError 1272`) & `Z:` 드라이브:** `\\192.168.0.26\comfy-workflows\`가 막힌 환경에서도 SSH(`zenos-b`) 폴백과 ComfyUI HTTP `preview_url` (`http://192.168.0.26:8188/view?...`)로 정상 동작함.
* **5090 VRAM 상호배타 (Basalt `QFN_DQ8` ↔ ComfyUI):** 동시 적재 시 OOM 위험이 있으므로 `setup_5090_comfy.py` 뮤텍스 전환을 거치고, K-POP MV 등 연속 렌더는 반드시 1건씩 순차 큐로 실행할 것.
* **Basalt `:8080` 실측 스펙:** 모델 `Qwen3.8-FN-NVFP4-DQ8` (`max_context: 262144`, `vision.enabled: true`, OpenAI `/v1/chat/completions` & Anthropic `/v1/messages` 지원).
* **멀티모달 검수자 모델:** 영상/이미지 검수(Critic) 에이전트는 텍스트 전용 모델(`DeepSeek` 등) 사용 시 404 에러가 발생하므로 반드시 `gemini3.8` 등 비전 지원 모델로 고정할 것.
* **Charcoal Tailwind & 빌드 주의:** 임의 값(`px-[11px]` 등) 및 인라인 `style`(회전 transform 포함) 유지. `next dev`(3000) 실행 중 `npm run build` 금지. PowerShell 5.1 사용. 시크릿(`google-tts-key.json`, `.env.local`, `data/*.db`) 커밋 금지.

## 4. 🎯 다음 세션에서 바로 이어갈 To-Do (우선순위순)
1. **[최우선] K-POP MV 메타워크플로우 (`meta_pipeline`) & 워크룸 MCP 연동 구현:**
   - **메타워크플로우 스키마 & 실행기 (`metaWorkflowRunner.ts`):**
     1. `Suno` MCP로 20대 K-POP 걸그룹 비트감 있는 음악·가사·BPM 생성.
     2. 최상위 디렉터 LLM이 가사·템포·구간(Intro/Verse/Chorus/Bridge)을 분석해 타임스탬프별 5초 샷 리스트 JSON(캐릭터 시트 스펙·배경·의상·안무 `visual_prompt`·`audio_prompt`) 생성.
     3. `5090-Comfy-Flux` 순차 큐로 아이돌 마스터 캐릭터 시트 및 구간별 키프레임 이미지 생성.
     4. `5090-Comfy-MiniMax` I2V로 5초 클립 생성 ↔ `ffmpeg` 키프레임 추출 + 비전 Critic(`gemini3.8`) 검수 루프(`[APPROVED]` / `[REVISE]`).
     5. `zenos_comfy_mcp.py`의 `concat_videos`로 통과 클립 + Suno 음원(`music_filename`) 최종 BGM 합성 MV 완성.
   - 워크룸(`workspaceOrchestrator.ts` / `영상작업실`) 워커가 추상 워크플로우 모듈(`5090-Comfy-Flux`, `5090-Comfy-MiniMax`, `5090-Basalt-QFN`, `Suno`)을 실제 도구로 호출할 수 있도록 연결.
2. **[후속] 프로덕션 빌드 검증:**
   - `next dev` 미실행 상태에서 `npm run build` 최종 점검.
3. **[참고] 별도 레포(`D:\GitHub\zenos_b_setting`) 변경분:**
   - 필요 시 `D:\GitHub\zenos_b_setting` 레포에서도 `mcp/zenos_comfy_mcp.py` SSH 폴백 수정분 별도 커밋/푸시 확인.

## 5. 실행 환경 및 명령어 참고
* **웹/VRM 개발 서버:** `npm run dev` (포트 `3000`, `/chat` 워크스페이스 / `/` 3D 아바타)
* **Hermes Gateway:** 포트 `8643` (`/p/zena/v1`, `/p/zena-fast/v1`)
* **5090 노드 엔드포인트 (`192.168.0.26`):** 모니터 `:9100/metrics.json`, Basalt `:8080/v1`, ComfyUI `:8188`
* **5090-Comfy CLI:** `D:\GitHub\zenos_b_setting\.venv\Scripts\python.exe scripts/setup_5090_comfy.py <status|start|stop>`
* **타입체크 & 린트 (PowerShell 5.1):** `npx tsc --noEmit; if ($LASTEXITCODE -eq 0) { npx next lint }`
* **가상환경:** 기존 `.venv` (`uv`) 사용 (새 가상환경 생성 금지)
