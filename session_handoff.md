# 📋 Session Handoff Document

- **세션 일시:** 2026-11-29 11:51:37
- **프로젝트:** Hermes_Zena
- **현재 브랜치:** `main`
- **작성 에이전트:** 제나 (ZENA)

---

## 1. 완료된 주요 작업 & 핵심 결정 사항
* [x] **브랜치 정합성 확인 및 `main` 전환**: 구버전 `work-menu-update`(`d03bfdc`)가 이미 `main`(`5c41b14`)에 병합·추월된 상태임을 확인하고 최신 `main` 브랜치로 전환하여 작업 진행.
* [x] **Phase 2: 모델 능력치 × Hermes 프로필/활성 MCP 상태 가시화 및 수동 오버라이드 구현**:
  - **백엔드 프로필 메타데이터 반환 (`scripts/hermes_mcp_manager.py`, `src/pages/api/mcp/index.ts`):** `build_profile_summary()`, `build_profiles_map()`으로 `zena` / `zena-fast` 각각의 `toolsets`, `memoryEnabled`, `maxTurns`, `reasoningEffort`, `mcpIds`를 추출하여 `/api/mcp`의 `GET` 및 `POST (toggle/add/delete/reload)` 응답 `profiles` 필드에 포함.
  - **수동 프로필 오버라이드 라우팅 (`src/types/workspace.ts`, `src/features/chat/openAiChat.ts`, `src/pages/api/chat.ts`):** `HermesProfileId`, `HermesProfileOverride` (`"auto" | "zena" | "zena-fast"`), `HermesProfilesMap` 및 `ZenaBusEvent`(`PROFILE_OVERRIDE_CHANGED`) 정의, `getHermesProfileForModel(model, override)`/`getChatResponse()`/`getChatResponseStream()` 오버라이드 지원(`temperature`는 모델 자체 특성인 로컬 `0.25` / 외부 `0.4` 유지).
  - **상단 바·사이드바·타임라인 UI (`TopNavbar.tsx`, `ModelsPanel.tsx`, `SidebarRail.tsx`, `ChatTimeline.tsx`):**
    * `TopNavbar` 중앙에 활성 모델 칩 + Hermes 프로필 요약 칩(`⚡ zena-fast` / `🚀 zena` + `수동` 배지 + 툴/MCP 태그 미리보기) 및 **프로필 & 활성 툴 인스펙터 팝오버**(3단 오버라이드 스위치, 코어 툴셋/스펙, 활성 MCP 목록, `MCP 허브에서 관리` 이동) 구현.
    * `ModelsPanel`에 상단 현재 라우팅/오버라이드 카드(로컬 모델 선택 시 `이 대화만 🚀 zena 풀 툴셋 임시 전환` 원클릭 토글 포함)와 카드별 프로필 배지 + 활성 툴셋/MCP 미니 칩 행 추가.
    * `ChatTimeline` 상단 컨텍스트 바 우측 칩을 실제 적용 프로필(`⚡ zena-fast` / `🚀 zena`, 오버라이드 시 `· 수동`)로 동적화.
  - **상태 동기화 및 자동 복원 (`src/pages/chat.tsx`, `src/pages/index.tsx`):** `hermesProfiles`/`profileOverride` 상태와 `BroadcastChannel("zena_agent_bus")` 양방향 동기화, **`새 대화` 또는 모델 변경 시 수동 오버라이드를 `"auto"`로 자동 복원**하도록 정책 적용.
* [x] **워크스페이스 우측 하단 3D 아바타 VRM 모델 동기화 (`EmbeddedZenaAvatar.tsx`, `VrmDb.ts`, `DshAvatarRuntime.ts`):**
  - `EmbeddedZenaAvatar.tsx`의 `350ms` `Promise.race` 타임아웃 폴백을 제거해 IndexedDB 커스텀 VRM 로드가 중단되어 `/custom.vrm`으로 빠지던 버그 해결.
  - `VrmDb.saveVrm()` / `deleteVrm()` 시 `localStorage("zena_vrm_updated_at")` 및 `BroadcastChannel("zena_agent_bus")` `VRM_UPDATED` 이벤트 발행, `DshAvatarRuntime.loadVrm()` 재로드 시 기존 믹서/VRM 씬 `VRMUtils.deepDispose()` 정리 후 실시간 교체 구현.
* [x] **Charcoal Tailwind 프리셋 색상 누락 일괄 보정 (`McpPanel.tsx`, `TopNavbar.tsx`, `ModelsPanel.tsx`, `ChatTimeline.tsx`):**
  - `@charcoal-ui/tailwind-config` 프리셋이 기본 `emerald-*` / `violet-*` / `amber-*` / `sky-*` 색상을 덮어써 `로컬 (fast)` 활성 버튼·상태 점·프로필 배지가 무색으로 보이던 문제를 인라인 `style` 색상으로 보정.
* [x] **검증 완료:** Python 매니저 단위 검증(`zena` / `zena-fast` 프로필 JSON 출력), `npx tsc --noEmit`, `npx next lint` (에러 0), 라이브 `GET /api/mcp`, `GET /api/models`, `GET /chat` HTTP `200` 확인. *(단, Chrome 원격 디버깅 미활성화로 `browser` 서브에이전트 자동 클릭 QA는 미실행, 사용자 브라우저 수동 확인 진행)*

## 2. 변경/생성된 주요 파일 목록
* `scripts/hermes_mcp_manager.py`: 프로필별 `toolsets`/`memoryEnabled`/`maxTurns`/`reasoningEffort`/`mcpIds` 요약 추출 추가
* `src/pages/api/mcp/index.ts`: `GET` 및 `POST (reload)` 응답에 `profiles` 맵 추가
* `src/types/workspace.ts`: `HermesProfileId`, `HermesProfileOverride`, `HermesProfileSummary`, `HermesProfilesMap` 및 `PROFILE_OVERRIDE_CHANGED`, `VRM_UPDATED` 이벤트 추가
* `src/features/chat/openAiChat.ts`, `src/pages/api/chat.ts`: `profileOverride` 기반 Hermes 프로필 라우팅 지원
* `src/components/workspace/TopNavbar.tsx`: 활성 모델·Hermes 프로필 요약 칩, 인스펙터 팝오버(3단 스위치/툴셋/MCP), 인라인 색상 보정
* `src/components/workspace/sidebar/ModelsPanel.tsx`, `src/components/workspace/SidebarRail.tsx`: 라우팅/임시 전환 카드, 모델 카드별 프로필 배지 & 툴/MCP 미니 칩, 인라인 색상 보정
* `src/components/workspace/ChatTimeline.tsx`: 컨텍스트 바 우측 동적 Hermes 프로필 칩 및 인라인 색상 보정
* `src/components/workspace/sidebar/McpPanel.tsx`: `로컬 (fast)` 활성 버튼·연결 상태 점·`대용량` 배지/경고 박스 인라인 색상 보정
* `src/pages/chat.tsx`, `src/pages/index.tsx`: `hermesProfiles` / `profileOverride` 상태 연동, `BroadcastChannel` 동기화, 새 대화/모델 변경 시 자동 복원
* `src/utils/vrmDb.ts`, `src/features/dshAvatar/DshAvatarRuntime.ts`, `src/components/workspace/EmbeddedZenaAvatar.tsx`: IndexedDB VRM 풀 대기 로드, 기존 씬 `deepDispose`, `VRM_UPDATED` 실시간 VRM 동기화
* `desktop-avatar/window-bounds.json`: Electron 실행 중 갱신된 윈도우 바운드 상태

## 3. 트러블슈팅 및 주의사항 (Gotchas)
* **Charcoal Tailwind 팔레트 덮어쓰기:** `tailwind.config.js`의 `@charcoal-ui/tailwind-config` 프리셋이 기본 `emerald-*` / `violet-*` / `amber-*` / `sky-*` 및 `spacing`/`borderRadius` 토큰을 덮어쓰므로, 신규 UI에서는 `px-[10px]` / `rounded-[9999px]` 같은 임의 값(arbitrary values)과 에메랄드/바이올렛/앰버/스카이 인라인 `style` 또는 `--dsh-*`/`--zena-pink*` CSS 변수를 반드시 사용할 것.
* **VRM IndexedDB 오리진 분리 & 동기화:** `VrmDb`는 브라우저 오리진(`localhost:3000` 등)별로 IndexedDB가 분리되므로 동일 오리진에서 `/`와 `/chat`이 같은 VRM을 공유하며, 교체 시 `VRM_UPDATED` 이벤트로 즉시 반영됨.
* **OAuth MCP 토큰 프로필 간 복사 금지:** Suno(`https://api.suno.com/mcp`) 등 OAuth 2.1 Refresh Token Rotation 서버는 `zena` / `zena-fast` 각 프로필에서 독립 로그인하고 루트 `config.yaml`에서는 `enabled: false` 유지.
* **`next dev` 중 `npm run build` 금지:** 포트 `3000`에 dev 서버 실행 중엔 `.next` 충돌이 나므로 타입체크·린트(`npx tsc --noEmit; if ($LASTEXITCODE -eq 0) { npx next lint }`)로 검증하고 프로덕션 빌드는 dev 서버 종료 후 실행할 것.
* **PowerShell 5.1 & 시크릿 보호:** `&&` 대신 `; if ($LASTEXITCODE -eq 0) { ... }` 사용. 기존 `.venv`(`uv`) 유지. `google-tts-key.json`, `zena-hermes-edc3f6fce1a3.json`, `.env.local`, `data/*.db`는 절대 커밋 금지.

## 4. 🎯 다음 세션에서 바로 이어갈 To-Do (우선순위순)
1. **[최우선] Phase 3-A (MVP): 워크스페이스 에이전트 팀 실전 오케스트레이션**:
   - `/api/workspace/run` 오케스트레이션 API 구현 및 `WorkspaceContainer` 연동.
   - 총괄 리더/복잡한 MCP 작업은 외부 `zena` 프로필, 빠른 요약/초안/단순 검색 워커는 로컬 `zena-fast` 프로필에 자동 분배.
   - `WorkspaceContainer` 2D 픽셀 캐릭터 상태(`THINKING` → `TOOL_CALL` → `WORKING` → `DONE`) 및 실시간 로그 패널 연동, 대표 토폴로지(`hierarchical`, `sequential`) 우선 완성.
2. **[후속] Phase 3-B: 나머지 토폴로지 확장 & `WorkflowsPanel` 실데이터 연동**:
   - `consensus`, `generator_critic`, `fan_out_in` 토폴로지 실행기 추가 및 `WorkflowsPanel` 5090 Runner 실데이터 연동 검토.
3. **[후속] 프로덕션 빌드 검증**:
   - `next dev` 미실행 상태에서 `npm run build` 최종 점검.

## 5. 실행 환경 및 명령어 참고
* **웹/VRM 개발 서버:** `npm run dev` (포트 `3000`, `/chat` 워크스페이스 / `/` 3D 아바타)
* **Hermes Gateway:** 포트 `8643` (`/p/zena/v1`, `/p/zena-fast/v1`)
* **LM Studio:** 포트 `1234` (권장 로컬 프리셋: `Temperature 0.25~0.3`, `Enable Thinking: OFF`, `Repeat Penalty 1.05~1.1`)
* **타입체크 & 린트 (PowerShell 5.1):** `npx tsc --noEmit; if ($LASTEXITCODE -eq 0) { npx next lint }`
* **Suno OAuth 독립 재로그인 예시:**
  - `C:\Users\zenabyss\AppData\Local\hermes\hermes-agent\venv\Scripts\python.exe -m hermes_cli.main -p zena mcp login suno` (또는 `-p zena-fast`)
* **가상환경:** 기존 `.venv` (`uv`) 사용 (새 가상환경 생성 금지)
