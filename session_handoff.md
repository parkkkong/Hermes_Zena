# 📋 Session Handoff Document

- **세션 일시:** 2026-11-29 18:46:19
- **프로젝트:** Hermes_Zena
- **현재 브랜치:** `main` (로컬 커밋 완료 · 원격 미푸시 `ahead of origin/main`)
- **작성 에이전트:** 제나 (ZENA)

---

## 1. 완료된 주요 작업 & 핵심 결정 사항
* [x] **K-POP MV 5단계 메타워크플로우 (`meta_pipeline`) 풀스택 구현:**
  - `src/types/workspace.ts`, `data/workflows.json`: `meta_pipeline` 모듈 타입, `kpop-mv-meta-pipeline` 카탈로그(트리거 `/뮤비`, `/kpop`, `/mv`), 5단계 스키마(`KpopMetaPipelineState`, `MetaPipelineEvent` 등) 추가.
  - `src/server/metaWorkflowRunner.ts`: Stage 1(Suno 음원·가사·BPM, 폴백 ACE-Step) → Stage 2(디렉터 5초 샷 리스트 JSON) → Stage 3(`5090-Comfy-Flux` 순차 큐 마스터 시트·키프레임) → Stage 4(`5090-Comfy-MiniMax` I2V + B-Node/로컬 `ffmpeg` 키프레임 추출 + `gemini3.8` 비전 Critic `[APPROVED]`/`[REVISE]` 루프) → Stage 5(`concat_videos` 최종 BGM 합성) 및 `data/meta_runs/<runId>.json` 영속화, `dryRun` 모드 구현.
  - `src/pages/api/workflows/meta/run.ts`, `src/pages/api/workflows/meta/[runId].ts`, `src/pages/api/workflows/[id]/launch.ts`: SSE 스트리밍 실행·상태 조회 API 및 `meta_pipeline` 분기 추가.
  - `src/components/workspace/sidebar/WorkflowsPanel.tsx`, `src/components/workspace/SidebarRail.tsx`, `src/pages/chat.tsx`: 실행 설정 모달(컨셉·샷 수·재검수·비율·Dry-Run 토글), 5단계 실시간 진행률·Critic 배지, 아티팩트 캔버스 라이브 리포트, `/뮤비`/`/kpop`/`/mv` 슬래시 Fast-Path 연동.
* [x] **워크룸(`영상작업실`) & 오케스트레이터 실제 MCP 도구 바인딩:**
  - `src/server/workflowToolRegistry.ts` 신설: `5090-Comfy-Flux`, `5090-Comfy-MiniMax`, `5090-Basalt-QFN`, `Suno`, `Concat-Videos`, `Vision-Critic`을 실제 MCP 도구 및 5090 순차 큐 규약으로 매핑 (`ensure5090Mode`, `isVisionCriticAgent`, `buildAgentToolBindingPrompt`).
  - `src/constants/workspacesData.ts`, `src/server/workspaceOrchestrator.ts`: `video_studio` 5인 에이전트 `mcp_tools` 실도구 교체, heavy MCP 타임아웃 `180s` 상향, 비전 Critic `gemini3.8` 자동 고정 라우팅 적용.
* [x] **답변 완료 후 채팅 입력창 자동 포커스 복원:**
  - `src/components/workspace/ChatTimeline.tsx`, `src/components/messageInput.tsx`: 스트리밍/답변 처리 종료(`disabled` 해제) 직후 `requestAnimationFrame` + `40ms` 타이머(`preventScroll: true`)로 자동 포커스 복원 (타 입력 필드 조작 중 강탈 방지 가드 포함).
* [x] **VRM 아바타 불필요한 "모델 변경" 알림 원천 차단:**
  - `src/pages/index.tsx`: 초기 로드 시 `preloadAndWarmupModel(initialModel, { silent: true })` 적용 및 `selectedModelRef` 기반 동일 모델 중복 호출/브로드캐스트 차단.
  - `src/pages/chat.tsx`: `handleSelectModel` 동일 모델 조기 리턴 가드 추가.
  - `src/components/assistantText.tsx`: 상시 유지 예외를 `"모델 변경 중"` 등 진행 중 문구로 한정해 완료 안내문은 설정된 페이드아웃 타임아웃에 따라 닫히도록 수정.
* [x] **검증 완료:**
  - `npx tsc --noEmit` & `npx next lint` 종료 코드 `0` (에러 0건).
  - `http://localhost:3000` 실서버 대상 `kpop-mv-meta-pipeline` `launch`, `meta/run` (`dryRun: true`, 47개 SSE 이벤트 및 Stage 1~5·Critic `[REVISE]→[APPROVED]` 루프), `meta/[runId]` 상태 조회 E2E 검증 완료 (테스트 후 임시 파일 및 상태 `idle` 정리 완료).

## 2. 변경/생성된 주요 파일 목록
* `data/workflows.json`: `kpop-mv-meta-pipeline` 워크플로우 모듈 등록
* `src/types/workspace.ts`: `meta_pipeline` 및 K-POP MV 파이프라인 상태/이벤트 타입 추가
* `src/constants/workspacesData.ts`: `video_studio` 에이전트 `mcp_tools` 실제 모듈·MCP ID 연동
* `src/server/workflowToolRegistry.ts`: 추상 모듈 ↔ 실제 MCP 도구 바인딩 레지스트리 (신규)
* `src/server/metaWorkflowRunner.ts`: K-POP MV 5단계 메타워크플로우 실행 코어 (신규)
* `src/server/workspaceOrchestrator.ts`: MCP 바인딩 프롬프트 주입·180s 타임아웃·`gemini3.8` Critic 고정 라우팅
* `src/pages/api/workflows/[id]/launch.ts`: `meta_pipeline` 분기 및 SSE 엔드포인트 안내 반환
* `src/pages/api/workflows/meta/run.ts`: K-POP MV 메타워크플로우 SSE 실행 API (신규)
* `src/pages/api/workflows/meta/[runId].ts`: 실행 이력 조회 API (신규)
* `src/components/workspace/sidebar/WorkflowsPanel.tsx`: 5단계 진행률·Critic 배지·실행 설정 모달 UI
* `src/components/workspace/SidebarRail.tsx`: 메타워크플로우 props 전달
* `src/pages/chat.tsx`: `handleRunMetaPipeline`/`handleAbortMetaPipeline`, `/뮤비` Fast-Path, `handleSelectModel` 중복 가드
* `src/components/workspace/ChatTimeline.tsx`: 스트리밍 종료 후 입력창 자동 포커스 복원
* `src/components/messageInput.tsx`: VRM 아바타 답변 종료 후 입력창 포커스 복원 보강
* `src/pages/index.tsx`: 초기 워밍업 `{ silent: true }` 및 동일 모델 중복 알림·브로드캐스트 차단
* `src/components/assistantText.tsx`: 진행 중 문구만 상시 유지하도록 필터 정교화
* `session_handoff.md`: 세션 인계 문서 최신화

## 3. 트러블슈팅 및 주의사항 (Gotchas)
* **로컬 커밋 완료 / 원격 미푸시:** 사용자 요청에 따라 로컬 커밋만 생성했고 `git push`는 보류함 (`5090` 실물 테스트 확인 후 푸시 예정).
* **5090 VRAM 상호배타 (Basalt `QFN_DQ8` ↔ ComfyUI):** 동시 적재 시 OOM 위험이 있으므로 `ensure5090Mode("comfy")` 전환 후 Flux/MiniMax를 반드시 1건씩 순차 큐로 실행할 것.
* **멀티모달 검수자 모델:** Critic 에이전트는 텍스트 전용 모델 사용 시 404 에러가 발생하므로 `gemini3.8` 등 비전 지원 모델로 고정할 것(`resolveSafeCriticModel`).
* **Windows `cp949` 파이프 인코딩 & 빌드 주의:** Next.js `execFile`로 Python 호출 시 UTF-8 환경변수 유지. `next dev`(3000) 실행 중 `npm run build` 금지. PowerShell 5.1 사용. 시크릿(`google-tts-key.json`, `.env.local`, `data/*.db`, `desktop-avatar/window-bounds.json`) 커밋 금지.

## 4. 🎯 다음 세션에서 바로 이어갈 To-Do (우선순위순)
1. **[최우선] 5090 실물 노드 전원 인가 후 실전 테스트 & GitHub 푸시:**
   - 5090 노드 온라인 상태에서 `K-POP MV Meta-Pipeline` Live 실행(`Suno` + `Flux` + `MiniMax I2V` + `gemini3.8 Critic` + `concat_videos`) 및 워크스페이스/VRM 입력창 포커스·모델 변경 알림 미발생 동작 확인.
   - 작동 확인 완료 후 `git push` 실행.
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
