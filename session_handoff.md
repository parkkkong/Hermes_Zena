# 📋 Session Handoff Document

- **세션 일시:** 2026-11-29 12:05:52
- **프로젝트:** Hermes_Zena
- **현재 브랜치:** `main`
- **작성 에이전트:** 제나 (ZENA)

---

## 1. 완료된 주요 작업 & 핵심 결정 사항
* [x] **Phase 3-A (MVP): 워크스페이스 에이전트 팀 실전 오케스트레이션 구현**:
  - **타입 및 SSE 이벤트 스키마 확장 (`src/types/workspace.ts`):** `WorkspaceAgent`에 `assignedProfile`, `assignedModel` 추가 및 `WorkspaceRunStatus`, `WorkspaceAgentRoute`, `WorkspaceAgentRunResult`, `WorkspaceRunEvent` 판별 유니온 정의.
  - **서버 오케스트레이터 구현 (`src/server/workspaceOrchestrator.ts`):**
    * `resolveAgentRoute()`: 총괄 리더(`isLeader`) 및 복합/정밀 MCP 키워드(`approve`, `audit`, `execute`, `rag`, `vector`, `formulate`, `suno`, `comfy`, `render`, `terminal`, `sql`, `deploy`) 보유 에이전트는 외부 풀스펙 **`zena`** 프로필(`leaderModel`)로, 나머지 일반 분석/초안/요약 워커는 로컬 고속 **`zena-fast`** 프로필(`workerFastModel`)로 자동 분배.
    * `callHermesAgent()`: Hermes Gateway(`/p/${profile}/v1/chat/completions`, 90초 타임아웃 + `AbortSignal`) 호출 및 **`zena-fast` 네트워크/타임아웃/5xx 오류 시 `zena` + `leaderModel`로 1회 자동 폴백** 적용.
    * `runWorkspaceOrchestration()`: **`hierarchical` (계층형)** (리더 지시 하달 → `zena-fast` 순차 큐 & `zena` 병렬 워커 실행 → 완료 시 중앙 원형 회의실 주변 보고 이동 → 리더 최종 종합) 및 **`sequential` (릴레이)** 파이프라인 지원.
  - **SSE 스트리밍 엔드포인트 (`src/pages/api/workspace/run.ts`):** `POST /api/workspace/run` 구현 (`text/event-stream`, `flushHeaders`, `req.on("close")` 시 `AbortController` 즉시 중단).
  - **2D 픽셀 캔버스 & 인스펙터 실시간 연동 (`PixelCanvasView.tsx`, `InspectorPanel.tsx`):**
    * 같은 워크스페이스 내 상태 갱신 시 에이전트 좌표가 초기화되지 않고 `target_coords`로 부드럽게 보간 이동하도록 개선, `TOOL_CALL` 상태 펄스 애니메이션 추가.
    * `InspectorPanel`에 배정된 Hermes 프로필/모델 배지, 실제 SSE 로그 스트림(`전체 팀`/`선택 에이전트` 필터 + 자동 스크롤), 선택 에이전트 산출물 미리보기, `📄 최종 팀 종합 리포트` 캔버스 열기 버튼, 상태 바 동적 표시 및 Charcoal 색상 인라인 보정 적용.
  - **워크스페이스 실행 바 & 아티팩트 연동 (`WorkspaceContainer.tsx`, `src/pages/chat.tsx`):**
    * 상단 미션 커맨드 바(`Enter` 실행, `👑 계층형` / `⛓️ 릴레이` 선택, 자동 라우팅 요약 배지, `▶ 팀 실행` / `■ 중지`, `📄 리포트 캔버스`) 추가 및 실행 중 자율 랜덤 배회(`isSimulating`) 자동 제어.
* [x] **검증 완료:**
  - `npx tsc --noEmit` 및 `npx next lint` 종료 코드 `0` (에러 0건).
  - 라이브 `POST http://localhost:3000/api/workspace/run` SSE 테스트에서 `HTTP 200 text/event-stream`, `run_start` → `agent_state` → `log` → `agent_output` → `run_complete (ms=126336, len=1544)` 전 구간 및 `zena-fast` 타임아웃 시 `zena` 폴백 동작 실전 검증.

## 2. 변경/생성된 주요 파일 목록
* `src/types/workspace.ts`: `assignedProfile`/`assignedModel` 및 `WorkspaceRunEvent` 등 오케스트레이션 타입 추가
* `src/server/workspaceOrchestrator.ts`: *(신규)* `resolveAgentRoute`, `callHermesAgent`, `hierarchical`/`sequential` 오케스트레이션 실행기
* `src/pages/api/workspace/run.ts`: *(신규)* `POST /api/workspace/run` SSE 실시간 스트리밍 API
* `src/components/workspace/pixel/PixelCanvasView.tsx`: 런타임 `target_coords` 부드러운 보간 및 `TOOL_CALL` 펄스 애니메이션 보강
* `src/components/workspace/pixel/InspectorPanel.tsx`: 프로필 배지, 실시간 SSE 로그 스트림, 산출물 미리보기, 리포트 열기, Charcoal 인라인 스타일 보정
* `src/components/workspace/WorkspaceContainer.tsx`: 미션 커맨드 바, 토폴로지 선택, SSE 스트림 파싱 및 아티팩트 캔버스 연동
* `src/pages/chat.tsx`: `WorkspaceContainer`에 `models`, `selectedModel`, `onOpenArtifact` 전달
* `session_handoff.md`: Phase 3-A 완료 및 Phase 3-B 인계 문서 갱신

## 3. 트러블슈팅 및 주의사항 (Gotchas)
* **Charcoal Tailwind 팔레트 덮어쓰기:** `tailwind.config.js`의 `@charcoal-ui/tailwind-config` 프리셋이 기본 `emerald-*` / `violet-*` / `amber-*` / `sky-*` 및 `spacing`/`borderRadius` 토큰을 덮어쓰므로, 신규 UI에서는 `px-[10px]` / `rounded-[9999px]` 같은 임의 값(arbitrary values)과 인라인 `style` 색상 또는 `--dsh-*`/`--zena-pink*` CSS 변수를 반드시 사용할 것.
* **`zena-fast` 로컬 워커 지연/폴백 동작:** LM Studio가 꺼져 있거나 로컬 모델(`gemma` 등)이 미로드 상태이면 `zena-fast` 워커가 90초 타임아웃 후 `zena` + `leaderModel`로 1회 자동 폴백함. 빠른 로컬 워커 실행을 원할 경우 LM Studio에 로컬 모델을 사전 로드할 것.
* **VRM IndexedDB 오리진 분리 & 동기화:** `VrmDb`는 브라우저 오리진별로 IndexedDB가 분리되며 교체 시 `VRM_UPDATED` 이벤트로 즉시 반영됨.
* **OAuth MCP 토큰 프로필 간 복사 금지:** Suno 등 OAuth 2.1 서버는 `zena` / `zena-fast` 각 프로필에서 독립 로그인하고 루트 `config.yaml`에서는 `enabled: false` 유지.
* **`next dev` 중 `npm run build` 금지:** 포트 `3000`에 dev 서버 실행 중엔 `.next` 충돌이 나므로 타입체크·린트(`npx tsc --noEmit; if ($LASTEXITCODE -eq 0) { npx next lint }`)로 검증하고 프로덕션 빌드는 dev 서버 종료 후 실행할 것.
* **PowerShell 5.1 & 시크릿 보호:** `&&` 대신 `; if ($LASTEXITCODE -eq 0) { ... }` 사용. 기존 `.venv`(`uv`) 유지. `google-tts-key.json`, `zena-hermes-edc3f6fce1a3.json`, `.env.local`, `data/*.db`는 절대 커밋 금지.

## 4. 🎯 다음 세션에서 바로 이어갈 To-Do (우선순위순)
1. **[최우선] Phase 3-B: 워크룸 토폴로지 확장 & 워크플로우 탭 범용화·실데이터 연동**:
   - 워크룸 나머지 3개 토폴로지 실행기 추가: `consensus` (원탁 토론·합의), `generator_critic` (생성-비평 루프), `fan_out_in` (병렬 수집-종합) 및 `WorkspaceContainer` 토폴로지 선택 UI 확장.
   - **워크플로우 탭(`WorkflowsPanel.tsx` / `SidebarRail.tsx` 등) 이름·라벨에서 `5090` 제거:** 향후 M5U, 3090Ti 등 멀티 GPU/노드 자원까지 확장 활용할 수 있도록 범용 명칭(예: `워크플로우` / `컴퓨트 워크플로우` 등)으로 정리.
   - `WorkflowsPanel` 및 `/api/workflows/*` 실데이터 연동 점검·보완.
2. **[후속] 프로덕션 빌드 검증**:
   - `next dev` 미실행 상태에서 `npm run build` 최종 점검.

## 5. 실행 환경 및 명령어 참고
* **웹/VRM 개발 서버:** `npm run dev` (포트 `3000`, `/chat` 워크스페이스 / `/` 3D 아바타)
* **Hermes Gateway:** 포트 `8643` (`/p/zena/v1`, `/p/zena-fast/v1`)
* **LM Studio:** 포트 `1234` (권장 로컬 프리셋: `Temperature 0.25~0.3`, `Enable Thinking: OFF`, `Repeat Penalty 1.05~1.1`)
* **타입체크 & 린트 (PowerShell 5.1):** `npx tsc --noEmit; if ($LASTEXITCODE -eq 0) { npx next lint }`
* **Suno OAuth 독립 재로그인 예시:**
  - `C:\Users\zenabyss\AppData\Local\hermes\hermes-agent\venv\Scripts\python.exe -m hermes_cli.main -p zena mcp login suno` (또는 `-p zena-fast`)
* **가상환경:** 기존 `.venv` (`uv`) 사용 (새 가상환경 생성 금지)
