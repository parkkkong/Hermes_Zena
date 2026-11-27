# 📋 Session Handoff Document

- **세션 일시:** 2026-11-27 17:32:23
- **프로젝트:** Hermes_Zena
- **현재 브랜치:** `work-menu-update`
- **작성 에이전트:** 제나 (ZENA)

---

## 1. 완료된 주요 작업 & 핵심 결정 사항
* [x] **Git 브랜치 정리 및 작업 브랜치 분리**: 병합 완료된 로컬 브랜치(`diglog-card-update`, `feat/quick-model-switcher`, `workspace_upgrade`)를 삭제하고 `backup-before-reset` 및 원격(`origin/*`)은 보존한 채 `work-menu-update` 브랜치에서 작업 진행.
* [x] **3대 테마 시스템 & 카스케이드 버그 수정**: `:root`가 `[data-theme="dsh-pastel"]`을 덮어쓰던 CSS 우선순위 문제를 해결하고 `다크 글래스`, `라이트 파스텔`, `클래식 다크` 테마와 `.dsh-page-surface` 및 시맨틱 CSS 변수 체계를 구축.
* [x] **좌측 사이드바 모듈화 & 상단 바·설정 모달·채팅 UI 개편**:
  - `SidebarRail.tsx`와 `sidebar/` 하위 8개 컴포넌트로 모듈화(모노라인 SVG 아이콘, 날짜별 대화 기록 그룹, 아티팩트 필터/썸네일, 동적 워크스페이스 룸, 모델 프로바이더 배지, 워크플로우/MCP `PREVIEW` 표기, VS Code 스타일 접기/리사이즈 UX).
  - `TopNavbar.tsx`를 36×36px 평면 모노라인 아이콘 컨트롤로 통합하고, `GlobalSettingsModal.tsx`를 3탭 구조(`외관 & 테마`, `아바타 & 음성`, `프로필 & 시스템`)로 재구성.
  - `ChatTimeline.tsx`에 빈 메시지 필터링, 자연스러운 `w-fit` 어시스턴트 말풍선·복사, 마크다운/코드블록 캔버스 열기, 웰컴 슬로건(`Imagine Everything with ZENA` / `Think it. Prompt it. Manifest it.`), Stop 버튼/`Esc` 중단 UX 구현.
* [x] **3D 제나 아바타 이미지·말풍선 규칙·혼잣말 동기화**:
  - `public/zena-avatar.png`를 실제 3D 제나 캡처본(512×512 PNG)으로 교체.
  - `EmbeddedZenaAvatar.tsx`를 탭 전환 시 언마운트하지 않고 `isVisible`로 제어하며, 워크스페이스에서는 클릭·혼잣말·태스크(이미지/영상/코드/워크플로우) 알림만 머리 위 말풍선으로 표시하도록 제한.
  - `SET_SMALLTALK` 브로드캐스트/`storage` 리스너 추가 및 `DshAvatarRuntime.ts`의 사일런트 모션 시 타이머 갱신 누락 수정.
* [x] **LLM 추론/스트리밍 즉시 중단(Abort) 수정**: `openAiChat.ts`, `index.tsx`, `chat.tsx`에서 `AbortSignal` 시 `reader.cancel()`·`ReadableStream.cancel()` 즉시 호출, `/api/models/prepare`에 `signal` 전달, 2.5초 `cancelGuardUntilRef` 적용.
* [x] **모델 목록 YAML 앵커(`&id001`/`*id001`) 파싱 버그 수정**: `src/server/lmStudio.ts`와 `src/pages/api/models/index.ts`에 YAML 앵커 선스캔 해석, 예약 설정 키 차단, 엄격한 들여쓰기 추적을 적용해 `gemini3.8`이 3개(`gemini3.8`, `model`, `provider`)로 쪼개지던 문제를 1개 항목(`⚡ gemini3.8 (Google Gemini 3.8 Flash)`)으로 해결.
* [x] **세션 ID 단일화(1세션=1카드) & 과거 DB 전체 초기화**:
  - `index.tsx`·`chat.tsx` 간 `zena_current_session_id` / `chatVRMParams.sessionId` 영속화, `STREAM_END` 단일 전송 및 단일 `POST /api/sessions` 저장(`SESSION_SAVED`로 UI 목록 갱신), `SYNC_CHAT_LOG`의 `sessionId: null` 명시, `ChatLog` 이어하기 시 `sessionId` 전달로 매 턴 카드가 늘어나던 버그 해결.
  - 사용자 최종 승인 하에 `data/conversations.db`의 기존 `chat_sessions` 114건 전체 삭제(`after: 0`, `GET /api/sessions` 0건 검증).

## 2. 변경/생성된 주요 파일 목록
* `src/styles/globals.css`, `src/utils/themeSettings.ts`: 3대 테마 토큰 및 CSS 우선순위 수정
* `src/components/workspace/SidebarRail.tsx`, `src/components/workspace/sidebar/*` (8개 파일): 사이드바 모듈화 및 모노라인 SVG UI
* `src/components/workspace/TopNavbar.tsx`, `src/components/workspace/GlobalSettingsModal.tsx`, `src/components/workspace/ChatTimeline.tsx`: 내비바·설정 모달·채팅 타임라인 전면 개편
* `src/components/workspace/EmbeddedZenaAvatar.tsx`, `src/features/dshAvatar/DshAvatarRuntime.ts`, `public/zena-avatar.png`: 3D 아바타 표시/말풍선/혼잣말 동기화 및 프로필 이미지 교체
* `src/features/chat/openAiChat.ts`: `AbortSignal` 시 리더/스트림 즉시 취소
* `src/server/lmStudio.ts`, `src/pages/api/models/index.ts`: PyYAML 앵커(`&id001`/`*id001`) 해석 및 중복 모델 항목 제거
* `src/types/workspace.ts`, `src/pages/api/sessions/index.ts`, `src/components/chatLog.tsx`, `src/components/menu.tsx`, `src/pages/index.tsx`, `src/pages/chat.tsx`: 단일 세션 ID 유지·동기화 및 중복 카드 방지
* `desktop-avatar/window-bounds.json`: 데스크톱 앱 실행 중 갱신된 윈도우 좌표 상태

## 3. 트러블슈팅 및 주의사항 (Gotchas)
* **Charcoal Tailwind 프리셋 제약**: `tailwind.config.js`의 `@charcoal-ui/tailwind-config`가 기본 `spacing`/`borderRadius`/`colors`를 덮어쓰므로, 새 UI에서는 `px-[12px]`, `gap-[10px]`, `rounded-[12px]` 등 명시적 임의 값(arbitrary values)과 CSS 변수/인라인 스타일을 사용해야 함. 또한 그라디언트 배경에는 `bg-[var(...)]` 대신 `.dsh-page-surface`(`background: var(--dsh-page-bg)`)를 사용할 것.
* **`next dev` 실행 중 `npm run build` 금지**: 포트 3000에 `next dev`가 떠 있는 상태에서 `npm run build`를 돌리면 `.next` 디렉토리 충돌이 나므로, dev 중에는 `npx tsc --noEmit`, `npx next lint` 및 라이브 HTTP 확인으로 검증하고 프로덕션 빌드는 dev 서버 종료 후 실행할 것.
* **Windows PowerShell 5.1 문법**: `&&` 대신 `; if ($LASTEXITCODE -eq 0) { ... }` 사용.
* **외부 Hermes 설정 여분 블록**: `C:\Users\zenabyss\AppData\Local\hermes\profiles\zena\config.yaml` 94–100번 줄(`model_routes:` 바깥의 `model`/`provider`/`gemi3.8`)은 UI 파서에서 차단되도록 처리했으나 필요 시 외부 설정 파일 직접 정리 가능.
* **보안/시크릿 파일**: `google-tts-key.json`, `zena-hermes-edc3f6fce1a3.json`, `.env.local`, `data/*.db`는 `.gitignore` 대상이며 절대 커밋·노출 금지.

## 4. 🎯 다음 세션에서 바로 이어갈 To-Do (우선순위순)
1. [ ] **실사용 브라우저 QA 및 `work-menu-update` → `main` 머지 여부 결정**: 빈 DB 상태에서 새 대화/이어하기 1카드 유지, `gemini3.8` 단일 표시, 3대 테마 전환, 혼잣말/Stop 동작을 UI에서 최종 확인 후 필요 시 `main` 병합.
2. [ ] **모의(PREVIEW) 상태인 워크플로우/MCP 탭 실데이터 연동 검토**: 현재 `WorkflowsPanel`과 `McpPanel`은 정직한 `PREVIEW` 배지로 분리되어 있으며, 추후 실제 5090 러너/MCP 서버 상태 API와 연결 가능.
3. [ ] **(`next dev` 미실행 시) `npm run build` 프로덕션 빌드 검증**: 릴리즈 전 프로덕션 번들링 최종 점검.

## 5. 실행 환경 및 명령어 참고
* **웹/VRM 개발 서버**: `npm run dev` (포트 `3000`, `/chat` 워크스페이스 / `/` 3D 아바타)
* **Hermes Gateway**: `C:\Users\zenabyss\AppData\Local\hermes\gateway-service\Hermes_Gateway.cmd` (포트 `8643`)
* **타입체크 & 린트 (PowerShell 5.1)**: `npx tsc --noEmit; if ($LASTEXITCODE -eq 0) { npx next lint }`
* **가상환경**: 기존 `.venv` (`uv`) 사용 (새 가상환경 생성 금지)
