# 📋 Session Handoff Document

- **세션 일시:** 2026-11-29 14:58:50
- **프로젝트:** Hermes_Zena
- **현재 브랜치:** `main`
- **작성 에이전트:** 제나 (ZENA)

---

## 1. 완료된 주요 작업 & 핵심 결정 사항
* [x] **Phase 3-B: 워크룸 5대 오케스트레이션 토폴로지 완성:**
  - **타입 확장 (`src/types/workspace.ts`):** `WorkspaceRunEvent`의 `effectiveTopology`를 `MultiAgentTopology` 5종 전체로 확장, `WorkflowNodeTelemetry` 및 추상 워크플로우 모듈 필드(`moduleType`, `triggerCommands`, `engine`, `mcpTool`, `promptGuide`, `agentModel`, `agentProfile`) 추가.
  - **서버 오케스트레이터 완성 (`src/server/workspaceOrchestrator.ts`):**
    * 공통 실행 배치 헬퍼 `executeAgentTask`, `executeWithProfileQueue`, `getRoundTableCoords` 추출(`zena-fast` 순차 큐 / `zena` 병렬 실행 일관 처리).
    * 기존 `hierarchical`, `sequential`에 더해 **`consensus`**(1라운드 초기 발제 → 2라운드 교차 피드백 → 의장 합의), **`generator_critic`**(생성 초안 ↔ `[APPROVED]`/`[REVISE]` 비평 루프 최대 2라운드), **`fan_out_in`**(디스패처 분배 → 병렬 Map 수집 → 애그리게이터 Reduce 종합) 실행기 구현.
  - **워크룸 토폴로지 선택 UI 확장 (`src/components/workspace/WorkspaceContainer.tsx`):** 미션 커맨드 바에서 5종 토폴로지(`👑 계층형`, `⛓️ 릴레이`, `🏛️ 원탁합의`, `🎯 생성·비평`, `🌐 병렬종합`) 전체 선택 가능.
* [x] **워크플로우 탭 범용화 & `<워크스테이션>-<모듈>` 네이밍 및 추상 모듈 분리:**
  - **목업 제거 & 추상 모듈 분리 (`data/workflows.json`):** 실체 없던 `wf-finbert`, `wf-lora` 목업 삭제 후 **`5090-Comfy-Flux`**(`/이미지`, `flux`, `mcp__zenos-comfy__generate_image_flux`)와 **`5090-Comfy-MiniMax`**(`/동영상`, `minimax_h3`, `mcp__zenos-comfy__generate_video_minimax`) 2개의 특화 추상 워크플로우 모듈로 분리.
  - **5090 실전 세팅/복원 스크립트 & 브리지 (`scripts/setup_5090_comfy.py`, `src/server/workflowComfyBridge.ts`):** `zenos_comfy_mcp` 뮤텍스 함수를 재사용해 `status` / `start`(`Basalt QFN_DQ8` 언로드 → ComfyUI 도커 기동) / `stop`(ComfyUI 종료 → `QFN_DQ8` 복원) 구현 및 Windows `cp949` `UnicodeEncodeError` 해결(`reconfigure(utf-8)` + `ensure_ascii=True` + `PYTHONIOENCODING=utf-8`).
  - **실시간 5090 텔레메트리·CRUD·자동 에이전트 전환 (`src/pages/api/workflows/*`, `WorkflowsPanel.tsx`, `SidebarRail.tsx`, `src/pages/chat.tsx`):**
    * `GET /api/workflows`에서 5090 모니터(`192.168.0.26:9100/metrics.json`), ComfyUI(`:8188/system_stats`), Basalt(`:8080/health`) 병렬 조회해 실물 GPU 온도·VRAM·가동 상태 자동 동기화.
    * 론칭 시 `solar`/`zena` 에이전트 자동 세팅 + 우측 `[Workflow Console]` 로그 + 채팅창 준비 완료 메시지 자동 출력 및 `QFN 복원` 버튼 제공.
* [x] **채팅창 Fast-Path 이미지 생성 무반응/거짓완료 버그 수정 & 실전 검증:**
  - `D:\GitHub\zenos_b_setting\mcp\zenos_comfy_mcp.py`에 Windows SMB 게스트 차단(`[WinError 1272]`) 우회용 SSH `/opt/comfyui/workflows/` 폴백 및 `exists_on_z_drive` `OSError` 가드 추가 *(별도 로컬 레포 수정분)*.
  - `src/pages/api/generate/direct.ts`가 `parsed.error` 시 `HTTP 500`을 정확히 반환하고 `workflowId`/`engine`을 분리 전달하도록 수정.
  - `src/pages/chat.tsx`가 `Z:` 드라이브 미마운트 시에도 `media[0].preview_url`로 우측 아티팩트 캔버스와 채팅 프리뷰를 즉시 렌더링하도록 보강.
* [x] **검증 완료:**
  - `npx tsc --noEmit` & `npx next lint` 종료 코드 `0` (에러 0건).
  - `/api/workspace/run` 라이브 SSE 테스트: `generator_critic` (`ms=125601`, Round 1 `[REVISE]` → Round 2 `[APPROVED]`), `fan_out_in` (`ms=174536`, 부분 타임아웃 후 Fan-In 완료) 통과.
  - `POST /api/generate/direct` 실전 FLUX 생성 테스트: `FLUX1_img_00005_.png` (`18.27초`) 및 `preview_url` `HTTP 200` 확인.
  - `GET /api/workflows`, `POST .../5090-comfy-flux/launch`, `POST .../5090-comfy-minimax/launch` 정상 검증.

## 2. 변경/생성된 주요 파일 목록
* `src/types/workspace.ts`: `MultiAgentTopology` 확장, `WorkflowNodeTelemetry`, 추상 워크플로우 모듈 필드 추가
* `src/server/workspaceOrchestrator.ts`: 5종 토폴로지 실행기 완성 (`consensus`, `generator_critic`, `fan_out_in` 추가)
* `src/components/workspace/WorkspaceContainer.tsx`: 상단 5종 토폴로지 선택 바 확장
* `scripts/setup_5090_comfy.py`: *(신규)* `5090-Comfy` 세팅/복원/상태조회 Python CLI 브리지
* `src/server/workflowComfyBridge.ts`: *(신규)* `setup_5090_comfy.py` 실행기 및 `isComfy5090WorkflowId` 공유 헬퍼
* `data/workflows.json`: 목업 제거 후 `5090-Comfy-Flux`, `5090-Comfy-MiniMax` 2개 추상 모듈 정의
* `src/pages/api/workflows/index.ts`: 실시간 5090 텔레메트리/가동상태 동기화, CRUD(`POST`/`PATCH`/`DELETE`), `QFN_DQ8` 복원
* `src/pages/api/workflows/[id]/launch.ts`: `5090-Comfy-*` 실전 세팅 실행 및 모듈별 `readyMessage` 반환
* `src/pages/api/workflows/[id]/status.ts`: 범용 Runner URL 통일 및 상태 저장
* `src/pages/api/generate/direct.ts`: `workflowId`/`engine` 전달, `PYTHONIOENCODING=utf-8`, `parsed.error` 전파
* `src/components/workspace/SidebarRail.tsx`: `"워크플로우"` 라벨 범용화 및 텔레메트리/CRUD props 연결
* `src/components/workspace/sidebar/WorkflowsPanel.tsx`: `<워크스테이션>-<모듈>` 네이밍, 트리거 배지, MCP 표시, `QFN 복원` UI
* `src/pages/chat.tsx`: mock 제거, `5090-Comfy-Flux`/`MiniMax` 분리 배당, 준비 완료 안내 및 `preview_url` 아티팩트 렌더링
* *(별도 레포 참고)* `D:\GitHub\zenos_b_setting\mcp\zenos_comfy_mcp.py`: SMB WinError 1272 시 SSH `/opt/comfyui/workflows/` 폴백 추가

## 3. 트러블슈팅 및 주의사항 (Gotchas)
* **Windows `cp949` 파이프 인코딩:** Next.js `execFile`로 Python 호출 시 반드시 `PYTHONIOENCODING=utf-8`, `PYTHONUTF8=1` 및 `sys.stdout.reconfigure(encoding="utf-8")` / `ensure_ascii=True`를 유지할 것.
* **Windows SMB 게스트 차단 (`WinError 1272`) & `Z:` 드라이브:** `\\192.168.0.26\comfy-workflows\`가 막힌 환경에서도 SSH(`zenos-b`) 폴백과 ComfyUI HTTP `preview_url` (`http://192.168.0.26:8188/view?...`)로 정상 동작함.
* **5090 VRAM 상호배타 (Basalt `QFN_DQ8` ↔ ComfyUI):** 동시 적재 시 OOM 위험이 있으므로 `setup_5090_comfy.py` 뮤텍스 전환을 거치고, K-POP MV 등 연속 렌더는 반드시 1건씩 순차 큐로 실행할 것.
* **멀티모달 검수자 모델:** 영상/이미지 검수(Critic) 에이전트는 텍스트 전용 모델(`DeepSeek` 등) 사용 시 404 에러가 발생하므로 반드시 `gemini3.8` 등 비전 지원 모델로 고정할 것.
* **Charcoal Tailwind & 빌드 주의:** 임의 값(`px-[8px]` 등) 및 인라인 `style` 색상 유지. `next dev`(3000) 실행 중 `npm run build` 금지. PowerShell 5.1 사용. 시크릿(`google-tts-key.json`, `.env.local`, `data/*.db`) 커밋 금지.

## 4. 🎯 다음 세션에서 바로 이어갈 To-Do (우선순위순)
1. **[최우선] K-POP MV 메타워크플로우 (`meta_pipeline`) & 워크룸 MCP 연동 구현:**
   - **메타워크플로우 스키마 & 실행기 (`metaWorkflowRunner.ts`):**
     1. `Suno` MCP로 20대 K-POP 걸그룹 비트감 있는 음악·가사·BPM 생성.
     2. 최상위 디렉터 LLM이 가사·템포·구간(Intro/Verse/Chorus/Bridge)을 분석해 타임스탬프별 5초 샷 리스트 JSON(캐릭터 시트 스펙·배경·의상·안무 `visual_prompt`·`audio_prompt`) 생성.
     3. `5090-Comfy-Flux` 순차 큐로 아이돌 마스터 캐릭터 시트 및 구간별 키프레임 이미지 생성.
     4. `5090-Comfy-MiniMax` I2V로 5초 클립 생성 ↔ `ffmpeg` 키프레임 추출 + 비전 Critic(`gemini3.8`) 검수 루프(`[APPROVED]` / `[REVISE]`).
     5. `zenos_comfy_mcp.py`의 `concat_videos`로 통과 클립 + Suno 음원(`music_filename`) 최종 BGM 합성 MV 완성.
   - 워크룸(`workspaceOrchestrator.ts` / `영상작업실`) 워커가 추상 워크플로우 모듈(`5090-Comfy-Flux`, `5090-Comfy-MiniMax`, `Suno`)을 실제 도구로 호출할 수 있도록 연결.
2. **[후속] 프로덕션 빌드 검증:**
   - `next dev` 미실행 상태에서 `npm run build` 최종 점검.
3. **[참고] 별도 레포(`D:\GitHub\zenos_b_setting`) 변경분:**
   - 필요 시 `D:\GitHub\zenos_b_setting` 레포에서도 `mcp/zenos_comfy_mcp.py` SSH 폴백 수정분 별도 커밋/푸시 확인.

## 5. 실행 환경 및 명령어 참고
* **웹/VRM 개발 서버:** `npm run dev` (포트 `3000`, `/chat` 워크스페이스 / `/` 3D 아바타)
* **Hermes Gateway:** 포트 `8643` (`/p/zena/v1`, `/p/zena-fast/v1`)
* **5090 노드 엔드포인트 (`192.168.0.26`):** 모니터 `:9100/metrics.json`, Basalt `:8080`, ComfyUI `:8188`
* **5090-Comfy CLI:** `D:\GitHub\zenos_b_setting\.venv\Scripts\python.exe scripts/setup_5090_comfy.py <status|start|stop>`
* **타입체크 & 린트 (PowerShell 5.1):** `npx tsc --noEmit; if ($LASTEXITCODE -eq 0) { npx next lint }`
* **가상환경:** 기존 `.venv` (`uv`) 사용 (새 가상환경 생성 금지)
