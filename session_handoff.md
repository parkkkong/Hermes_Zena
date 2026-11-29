# 📋 Session Handoff Document

- **세션 일시:** 2026-11-29 11:27:51
- **프로젝트:** Hermes_Zena
- **현재 브랜치:** `main`
- **작성 에이전트:** 제나 (ZENA)

---

## 1. 완료된 주요 작업 & 핵심 결정 사항
* [x] **`work-menu-update` → `main` Fast-Forward 머지 완료 (`d03bfdc`)**: 이전 UI/모델 파서/세션 단일화 작업본을 `main`에 병합하고 `origin/main`에 푸시함(`work-menu-update` 브랜치는 보존 중).
* [x] **Hermes 듀얼 프로필 자동 라우팅 구축 (`zena-fast` ↔ `zena`)**:
  - **로컬 20~30B 경량 프로필 (`zena-fast`):** `gemma`, `qwen`, `coder`, `QFN_DQ8` 등 로컬 모델을 `/hermes/zena-fast/v1`로 자동 라우팅(`temperature: 0.25`, `reasoning_effort: none`, `memory_enabled: false`, `web` 툴셋 단독, `max_turns: 6`, 엄격한 `tool_loop_guardrails` 하드스톱 적용).
  - **외부/워크플로 풀스펙 프로필 (`zena`):** `gemini3.8`, `deepseek`, `solar`, `Erine5.5`, `exaone2.5` 등 외부 모델을 `/hermes/zena/v1`로 자동 라우팅(`temperature: 0.4`, `reasoning_effort: low` + 모델별 `reasoning_overrides`, `web`+`memory`+`terminal`+MCP 활성화, `max_turns: 12`, `tool_loop_guardrails` 하드스톱 적용).
* [x] **Hermes 코어 거짓 에러 메시지 패치**:
  - `hermes-agent\tools\tool_search_validation.py`의 `not_deferrable_error()`에 `visible_tool_names` 검증을 추가하고 `tool_search.py`에서 활성 툴 목록을 전달하도록 수정하여, 세션에 비활성화된 코어 툴(`terminal` 등)에 대해 *"Call it directly"* 대신 *"disabled in this session... answer directly"* 안내를 반환하게 함.
* [x] **KST 현재 시각 자동 주입 & Suno 원샷/줄바꿈 지침 추가**:
  - `systemPromptConstants.ts`, `index.tsx`, `chat.tsx`에서 매 요청마다 한국 현재 시각(KST)을 시스템 프롬프트에 주입하여 시간/날짜 질문 시 툴 호출 0회로 즉답 처리.
  - Suno `audio_create` 등 비동기 생성 작업은 `audio_wait` → `audio_download`까지 한 번에 완료 대기 후 출력하고, URL 링크는 항목별 1줄씩 줄바꿈하도록 지침 보완.
* [x] **Phase 1: 실전 Hermes MCP 허브 구축 & Suno 공식 OAuth MCP 연동 (`184e746`)**:
  - `McpPanel.tsx` 및 `chat.tsx`의 목업 MCP 배열과 `PREVIEW` 배지를 제거하고 `scripts/hermes_mcp_manager.py` + `src/pages/api/mcp/index.ts`로 실제 Hermes `config.yaml`과 연동.
  - 카드별 **`로컬 (fast)` / `외부 (zena)` 듀얼 토글**(`zena-fast`에 MCP 활성화 시 `tool_search: { enabled: off }` 자동 적용), 대용량 MCP(`vault-ai4pkm`, `filesystem`) 경고 표시, **`+ 추가` 모달**(Suno SSE `https://api.suno.com/mcp` OAuth / Suno STDIO / 직접 입력 프리셋), 상단 **`지금 반영` 게이트웨이 리로드 배너** 구현.
  - 루트 `config.yaml`의 OAuth MCP(`suno`)는 `enabled: false`로 격리하여 백그라운드 토큰 경쟁 갱신을 차단하고, `zena` / `zena-fast` 각각 독립 Suno OAuth 로그인 완료 및 실제 곡 생성·링크 반환 검증 완료(기존 `time` MCP는 사용자 확인 후 제거).
* [x] **채팅 클릭 링크 · 인라인 오디오 플레이어 · 줄바꿈 보존**:
  - `ChatTimeline.tsx`에 마크다운 링크(`[제목](url)`) 및 일반 URL 하이퍼링크 클릭 지원과 `.mp3`/`.wav`/`audiopipe.suno.ai` 오디오 URL 자동 감지 인라인 `<audio controls>` 미니 플레이어 추가.
  - `textSanitizer.ts`의 `cleanDisplayMessage()`가 스트리밍 종료 시 `\n` 줄바꿈까지 공백으로 뭉개던 버그(`replace(/\s+/g, " ")`)를 수정하여 줄바꿈 및 리스트 서식을 보존.
* [x] **Electron 데스크탑 3D 아바타 창 팝업 버그 수정 (`ad37cca`)**:
  - `desktop-avatar/index.js`에 `isWorkspaceActive()` 가드를 추가하여 워크스페이스 창이 활성 상태일 때 숨겨진 아바타 창(`/`)이 리로드(`did-finish-load`/`ready-to-show`/`activate`)되더라도 다시 튀어나오지 않도록 차단.

## 2. 변경/생성된 주요 파일 목록
* `src/features/chat/openAiChat.ts`, `src/pages/api/chat.ts`: 모델별 `zena-fast`/`zena` 프로필 자동 라우팅 및 `temperature` 차등 전달
* `src/features/constants/systemPromptConstants.ts`, `src/pages/index.tsx`, `src/pages/chat.tsx`: KST 현재 시각 자동 주입, Suno 원샷/링크 줄바꿈 지침, 실전 MCP 상태 연동
* `scripts/hermes_mcp_manager.py`, `src/pages/api/mcp/index.ts`: Hermes 3개 `config.yaml`(root/zena/zena-fast) 기반 MCP 목록·토글·추가(OAuth 지원)·삭제·게이트웨이 리로드 백엔드
* `src/components/workspace/sidebar/McpPanel.tsx`, `src/components/workspace/SidebarRail.tsx`, `src/types/workspace.ts`: 목업 제거 및 모델 티어별 듀얼 MCP 허브 UI
* `src/components/workspace/ChatTimeline.tsx`, `src/utils/textSanitizer.ts`: 클릭 가능한 링크, 인라인 오디오 플레이어, 줄바꿈 보존
* `desktop-avatar/index.js`, `desktop-avatar/window-bounds.json`: 워크스페이스 활성 시 아바타 창 팝업 방지 및 창 좌표 상태
* *(외부 Hermes 설정/코어)* `C:\Users\zenabyss\AppData\Local\hermes\config.yaml`, `profiles\zena\config.yaml`, `profiles\zena-fast\config.yaml`, `hermes-agent\tools\tool_search_validation.py`, `tool_search.py`

## 3. 트러블슈팅 및 주의사항 (Gotchas)
* **OAuth MCP 토큰 프로필 간 복사 절대 금지**: Suno(`https://api.suno.com/mcp`) 등 OAuth 2.1 Refresh Token Rotation을 쓰는 서버는 프로필 간 `mcp-tokens` 복사 시 한쪽이 토큰을 갱신하는 즉시 다른 쪽이 `401` 만료됨. 반드시 `hermes -p <profile> mcp login <name>`으로 프로필별 독립 로그인하고, 루트 `config.yaml`에서는 `enabled: false`로 유지할 것(매니저 스크립트에 자동 반영됨).
* **OpenRouter 무료 모델(`Erine5.5`) `429` 주의**: 공용 풀 분당 토큰 제한(`tpm_rate_limit_exceeded`)에 자주 걸리므로 외부 MCP/워크플로 테스트는 `gemini3.8` / `deepseek` / `solar` 권장.
* **Suno 원샷 실행 확인**: `systemPromptConstants.ts`와 `textSanitizer.ts` 수정분은 `/`·`/chat` 탭 브라우저 새로고침(`F5`) 후 반영되며, Electron 아바타 창 팝업 방지 패치(`desktop-avatar/index.js`)는 Electron 앱 재실행 시 적용됨.
* **Hermes 코어 패치 유지**: `hermes-agent`를 업그레이드하면 `tool_search_validation.py` / `tool_search.py` 패치가 덮어씌워질 수 있으니 업그레이드 시 재확인 필요.
* **Charcoal Tailwind & 빌드 제약**: `@charcoal-ui/tailwind-config` 프리셋으로 인해 새 UI에는 `px-[12px]` 등 임의 값과 `.dsh-page-surface`/시맨틱 CSS 변수를 사용해야 함. 포트 `3000`에 `next dev` 실행 중엔 `npm run build` 금지(타입체크/린트는 `npx tsc --noEmit; if ($LASTEXITCODE -eq 0) { npx next lint }` 사용).
* **PowerShell 5.1 & 보안**: `&&` 대신 `; if ($LASTEXITCODE -eq 0) { ... }` 사용. 기존 `.venv`(`uv`) 유지. `google-tts-key.json`, `.env.local`, `data/*.db`, OAuth 토큰은 절대 커밋 금지.

## 4. 🎯 다음 세션에서 바로 이어갈 To-Do (우선순위순)
1. **[최우선] Phase 2: 모델 능력치 × Hermes 프로필/활성 MCP 상태 가시화**:
   - `TopNavbar.tsx` 및 `ModelsPanel.tsx`에 현재 선택된 모델이 어느 Hermes 프로필(`⚡ zena-fast` vs `🚀 zena`)로 라우팅되는지, 그리고 해당 프로필에 현재 활성화된 툴/MCP(`suno`, `zenos-comfy`, `terminal` 등)가 무엇인지 상태 칩/뱃지로 한눈에 표시.
   - 필요 시 로컬 모델 사용 중에도 특정 대화에서 풀 툴셋(`zena` 프로필)으로 임시 전환할 수 있는 수동 오버라이드 스위치 설계·구현 검토.
2. **[후속] Phase 3: 워크스페이스 에이전트 팀 & 워크플로 실전 트리거**:
   - `src/types/workspace.ts`의 `MultiAgentTopology`(`hierarchical`, `sequential`, `consensus`, `generator_critic`, `fan_out_in`)와 `WorkspaceAgent.mcp_tools`를 실제 Hermes 오케스트레이션 API(`/api/workspace/run`)로 연결.
   - 총괄 리더/복잡한 MCP 작업은 외부 `zena` 프로필, 빠른 요약/초안/단순 검색 워커는 로컬 `zena-fast` 프로필에 배정하고 `WorkspaceContainer` 2D 캐릭터 상태(`THINKING` → `TOOL_CALL` → `WORKING` → `DONE`) 및 로그와 실시간 연동.
3. **[후속] `WorkflowsPanel` 5090 Runner 실데이터 연동 & 프로덕션 빌드 검증**:
   - `next dev` 미실행 상태에서 `npm run build` 최종 검증.

## 5. 실행 환경 및 명령어 참고
* **웹/VRM 개발 서버**: `npm run dev` (포트 `3000`, `/chat` 워크스페이스 / `/` 3D 아바타)
* **Hermes Gateway**: 포트 `8643` (`/p/zena/v1`, `/p/zena-fast/v1`)
* **LM Studio**: 포트 `1234` (권장 로컬 프리셋: `Temperature 0.25~0.3`, `Enable Thinking: OFF`, `Repeat Penalty 1.05~1.1`)
* **타입체크 & 린트 (PowerShell 5.1)**: `npx tsc --noEmit; if ($LASTEXITCODE -eq 0) { npx next lint }`
* **Suno OAuth 독립 재로그인 예시**:
  - `C:\Users\zenabyss\AppData\Local\hermes\hermes-agent\venv\Scripts\python.exe -m hermes_cli.main -p zena mcp login suno` (또는 `-p zena-fast`)
* **가상환경**: 기존 `.venv` (`uv`) 사용 (새 가상환경 생성 금지)
