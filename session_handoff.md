# 📋 Session Handoff Document

- **세션 일시:** 2026-11-16 15:06:00
- **프로젝트:** Hermes_Zena (AI Agent Studio & Multi-Agent Spatial Workspace)
- **작성 에이전트:** 제나 (ZENA)
- **작업 브랜치:** `diglog-card-update`

---

## 1. 완료된 주요 작업 & 핵심 결정 사항

* [x] **대화 세션 다중 복제 및 중간 스냅샷 쪼개짐 버그 원천 박멸**:
  - 대화 시작 시점에 세션 ID를 확정하지 않아 메시지 턴(3개, 5개, 7개...)마다 새 세션 ID로 분기 저장되던 결함 수정.
  - 첫 메시지 전송 시점에 고유 세션 ID(`activeSessionId`)를 즉시 락 확정하고 `USER_SEND_MESSAGE`로 3D 아바타 창과 완전 동기화하여, 턴이 아무리 길어져도 단 1개의 세션 카드에만 누적 갱신(UPDATE)되도록 단일화.
  - `STREAM_END` 이벤트 처리 시 `setMessages` 내부에서 비동기 fetch를 수행하던 React 18 안티패턴을 외부 단독 실행으로 분리.
* [x] **과거 세션 전환 지연 완전 해결 (인메모리 캐시 & 호버 프리패치)**:
  - `sessionCacheRef` 인메모리 Map 캐시를 도입하여, 한 번이라도 로드되었거나 대화한 세션은 네트워크 대기 0ms 만에 즉각 화면 렌더링.
  - `SidebarRail.tsx` 세션 카드에 `onMouseEnter` 백그라운드 프리패치를 장착하여, 마우스를 올리는 0.1~0.2초 사이에 캐싱 완료 -> 클릭 시 0.000초 즉시 전환.
  - `ChatTimeline.tsx`의 `scroll-smooth`를 제거하여 수십 개 메시지 로딩 시 스크롤 애니메이션 렉을 없애고 즉시 하단 점프 이동 처리.
* [x] **오프라인 SMB(Z:) 6.7초 블로킹 병목 제거 (192배 가속)**:
  - B-Node(26번 IP / `Z:\output`) 오프라인 시 `fs.existsSync`가 Windows OS 레벨에서 6,747ms 동안 Node.js 메인 스레드를 동기적으로 얼려버리던 치명적 결함 발견.
  - 300ms 초고속 비동기 타임아웃 및 20초 가용성 캐시를 적용하여 응답 속도를 6,747ms -> 35ms로 192배 쾌속화.
* [x] **워크스페이스 창 생명주기 리팩토링 (무손실 Hide/Show & 0초 인스턴트 복원)**:
  - 워크스페이스 창(`workspaceWin`)의 `X` 닫기 버튼 클릭 시 창을 완전히 파괴(destroy)하던 방식을 `hide()` 무손실 보존 방식으로 전환.
  - 아바타에서 워크스페이스를 다시 열 때 창 재생성 및 Next.js 재로딩 없이 0.000초 만에 기존 화면 즉시 복원.
  - 아바타 부팅 완료 후 1.5초 뒤 백그라운드 프리로드(`isPreload = true`)를 수행하여 최초 실행 시에도 검은 화면 딜레이 0초 달성.
* [x] **SQLite DB 스키마 고속화 & 더티 레코드 36건 일괄 정리**:
  - `chat_sessions` 테이블에 `message_count INTEGER` 컬럼 추가 및 백필 마이그레이션 적용. `getAllSessions()`에서 본문 텍스트 전체 SELECT 및 `JSON.parse` 풀 루프 제거.
  - 동일 메시지 복제본 10건 및 과거 중간 스냅샷 26건을 영구 삭제 정리하여 129개 -> 93개의 완성본 세션으로 복구 완료.

---

## 2. 변경/생성된 주요 파일 목록

* `desktop-avatar/index.js`: 워크스페이스 창 무손실 `hide/show` 생명주기, `before-quit` 안전 종료, 백그라운드 프리로드.
* `src/pages/api/artifacts/media.ts`: 오프라인 SMB 네트워크 타임아웃 6.7초 블로킹 해결 (300ms 비동기 타임아웃 + 캐싱).
* `src/server/db.ts`: `message_count` 컬럼 추가, `getAllSessions()` 경량 메타데이터 쿼리 최적화.
* `src/pages/api/sessions/index.ts`: 경량 메타데이터 API 반환.
* `src/pages/api/sessions/summarize.ts`: 개별 세션 필요 시 `getSessionById` 연동.
* `src/pages/chat.tsx`: 첫 턴 세션 ID 즉시 락, `sessionCacheRef` 인메모리 캐시, 상위 세션 자동 프리워밍, Optimistic UI.
* `src/components/workspace/SidebarRail.tsx`: 카드 `onMouseEnter` 프리패치 연동, `useMemo` 중복 ID 필터링.
* `src/components/workspace/ChatTimeline.tsx`: `scroll-smooth` 제거 및 0초 점프 스크롤, `isLoadingSession` 로딩 인디케이터.
* `src/pages/index.tsx`: BroadcastChannel `chatLog` 의존성 제거로 핑퐁 루프 차단, `handleSaveAndNewChat` 0ms 초기화.
* `.gitignore`: `data/*.db*` 백업 파일 무시 패턴 추가.

---

## 3. 트러블슈팅 및 주의사항 (Gotchas)

1. **Windows SMB 네트워크 드라이브 동기 호출 금지**:
   - `fs.existsSync("Z:\\...")` 또는 UNC 경로(`\\\\192.168.0.26\\...`)는 대상 호스트가 꺼져있을 때 Windows SMB 클라이언트 타임아웃으로 Node.js 메인 스레드를 수 초간 블로킹한다. 반드시 비동기 타임아웃(`fs.promises.access`)과 캐싱을 사용해야 한다.
2. **Electron 창 생명주기 관리**:
   - 무거운 WebGL 및 React 앱을 띄우는 창은 `close` 시 destroy하지 않고 `hide()`로 상주시켜야 사용자가 창을 여닫을 때 딜레이가 0이 된다. 전체 종료 시에는 `app.on('before-quit')` 플래그로 완전히 닫아야 한다.
3. **세션 ID 단일화**:
   - 세션 ID는 답변이 끝난 뒤가 아니라 **첫 메시지 전송 시점에 즉시 발급/확정**되어야 3D 아바타 창과 양방향 동기화 시 중간 스냅샷이 새 카드로 분기되지 않는다.

---

## 4. 🎯 다음 세션에서 바로 이어갈 To-Do (우선순위순)

1. [ ] **3D 아바타 창과 2D 워크룸의 오디오/감정 상태 양방향 동기화 고도화**:
   - 2D 워크룸에서 에이전트 대화/도구 실행 시 3D 윈도우(Electron)로 표정(expression) 및 모션(vrma) 패킷 실시간 브로드캐스팅.
2. [ ] **멀티에이전트 워크룸 커스텀 배경 추가 기능**:
   - 6종 기본 벡터 배경 외에 사용자가 직접 프롬프트나 이미지 업로드를 통해 룸별 맞춤 배경을 커스텀 설정하는 기능.
3. [ ] **로컬 LM Studio 및 외부 API 모델 전환 시 상태 피드백 UI 다듬기**.

---

## 5. 실행 환경 및 명령어 참고

* **3D 아바타 실행**: `실행하기_3D아바타.bat` (RVC 서버 및 Hermes 게이트웨이 자동 연동)
* **워크스페이스 실행**: `npm run dev` (`http://localhost:3000/chat`) 또는 `실행하기_워크스페이스.bat`
* **빌드 검증**: `npx tsc --noEmit` & `npm run build`
