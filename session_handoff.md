# 📋 Session Handoff Document

- **세션 일시:** 2026-10-20 17:56:00
- **프로젝트:** Hermes_Zena (AI Agent Studio & Multi-Agent Spatial Workspace)
- **작성 에이전트:** 제나 (ZENA)

---

## 1. 완료된 주요 작업 & 핵심 결정 사항

* [x] **LangChain 스타일 멀티에이전트 토폴로지 템플릿 엔진 신설 (`WorkspaceBuilderModal.tsx`)**:
  - `Fan-out / Fan-in` (중앙 분배-합의형), `Sequential Pipeline` (동등 순차 파이프라인), `Hierarchical Tree` (계층형 팀장-팀원 트리) 3대 토폴로지 선택 아키텍처 구축.
  - SVG 베지에 곡선(`M x1 y1 C ... x2 y2`) 기반 동적 데이터 흐름/화살표 인터랙티브 캔버스 렌더링.
  - 2~8인 유동 에이전트 인원 조절 슬라이더 및 아바타/오피스 자동 최적화 생성 로직 탑재.
* [x] **`Hermes 워크플로 빌더 리디자인.html` 시안 1:1 완벽 이식**:
  - **1_ZENA 메인 (`ChatTimeline.tsx`)**: 56px 모델/상태 헤더, 720px 중앙 집중형 대화 버블, 퀵 액션 추천 칩, 56px 둥근 캡슐 입력 바.
  - **2_ZENA 워크룸 (`WorkspaceContainer.tsx`, `SidebarRail.tsx`)**: 2D 오피스 캔버스, 상단 칩 바(`100%`, `🖼️ 배경 ON/OFF`, `인스펙터 ON/OFF`), 280px 실시간 인스펙터 패널.
  - **3_에이전트 활동 배경 6종 (`OfficeBackgrounds.tsx`)**: `hanok`(한옥), `trading`(트레이딩룸), `music`(음악작업실), `video`(영상작업실), `law`(법률서가), `server`(데이터센터) SVG 벡터 그래픽 구현 및 캔버스 배경 레이어 연동.
* [x] **전역 테마 시스템 & 글로벌 설정 모달 신설 (`themeSettings.ts`, `GlobalSettingsModal.tsx`)**:
  - CSS 변수 `--zena-pink` 기반 5종 프리셋(네온 핑크, 사이버 시안, 에메랄드 그린, 앰버 오렌지, 바이올렛 퍼플) 및 커스텀 HEX 컬러 피커.
  - 대표 에이전트명(기본: ZENA), 사용자명(기본: zenabyss), RTX 5090 워커 URL 실시간 변경 및 localStorage 영구 보존.
* [x] **대화 기록 카드화 & 스크롤바 완전 숨김 & 아바타 얼굴 이미지 교체 (`SidebarRail.tsx`, `globals.css`, `ChatTimeline.tsx`)**:
  - **대화 기록 리스트 ➔ 워크룸 카드 1:1 패밀리룩**: 14px 둥근 모서리 카드(`rounded-[14px]`), 캡슐 상태 배지(`선택됨`/`대기 중`), 3색 멀티 도트 인디케이터, 호버 `🗑️` 삭제 버튼.
  - **`+ 새 대화` 둥근 캡슐 버튼**: 완전한 타원형 알약 캡슐(`borderRadius: 9999px`)과 핑크 아웃라인/글로우 적용.
  - **스크롤바 완전 박멸**: `globals.css` 및 사이드바 전 탭 컨테이너에 `::-webkit-scrollbar { display: none !important; }`, `scrollbar-width: none !important;` 적용 (마우스 휠 스크롤은 완벽 유지).
  - **아바타 얼굴 이미지 적용**: 좌측 최상단 및 채팅창 말풍선 옆 'Z' 글자 박스를 모두 실제 VRM 아바타 얼굴 이미지(`/zena-avatar.png`)로 전면 교체.
  - **시스템 테마 컬러 바인딩**: 좌측 레일 탭 버튼 및 LLM 모델/아티팩트 활성 카드/뱃지 선택 테두리를 `--zena-pink` 시스템 컬러로 일괄 연동.
* [x] **텔레그램 알림 봇 연동 (`scripts/send_telegram_notify.py`)**:
  - `/goal` 목표 달성 알림 텔레그램 발송 완료 (Message ID: 19).
* [x] **TypeScript 무결성 검증**:
  - `npx tsc --noEmit` 실행 결과 에러 0건 통과.

---

## 2. 변경/생성된 주요 파일 목록

* `src/components/workspace/SidebarRail.tsx`: 대화 기록 카드화, 아바타 얼굴 이미지 적용, 탭 버튼/카드 시스템 테마 컬러 바인딩, 스크롤바 숨김.
* `src/components/workspace/ChatTimeline.tsx`: 720px 집중형 대화 버블, 56px 캡슐 입력 바, 말풍선 옆 아바타 얼굴 이미지 렌더링.
* `src/components/workspace/WorkspaceContainer.tsx`: 상단 칩 바(`🖼️ 배경 ON/OFF`), 6종 SVG 배경 캔버스 레이어 연동.
* `src/components/workspace/WorkspaceBuilderModal.tsx`: LangChain 멀티에이전트 토폴로지 3종 선택 엔진 및 SVG 베지에 곡선 인터랙션.
* `src/components/workspace/GlobalSettingsModal.tsx`: 전역 테마 5종 프리셋 + 커스텀 컬러 피커, 대표 에이전트/사용자명 변경 모달.
* `src/components/workspace/pixel/OfficeBackgrounds.tsx`: 6종 오피스 테마 SVG 벡터 그래픽 컴포넌트 신규 구현.
* `src/utils/themeSettings.ts`: 전역 `--zena-pink` 및 동적 RGB/Glow/Border 계산 및 주입 유틸리티.
* `src/styles/globals.css`: 전역 스크롤바 숨김 규칙 및 `:root` 테마 변수군 등록.
* `scripts/send_telegram_notify.py`: 텔레그램 봇 알림 스크립트.
* `docs/pixel_workspace_spec.md`: 리디자인 및 토폴로지 스펙 문서 업데이트.

---

## 3. 트러블슈팅 및 주의사항 (Gotchas)

1. **전역 CSS 변수 바인딩 규칙**:
   - `:root`에 `--zena-pink`가 설정되면, Tailwind 인라인 스타일에서 `var(--zena-pink)`, `var(--zena-pink-bg)`, `var(--zena-pink-glow)`를 직접 참조하여 렌더링된다.
   - 새 컴포넌트 추가 시 하드코딩 색상(`#ff5c8a` 등) 대신 `var(--zena-pink, #ff5c8a)` 폴백 형태로 작성할 것.
2. **스크롤바 숨김 처리**:
   - 크롬/사파리 Webkit 계열과 파이어폭스, IE/Edge를 모두 커버하기 위해 `globals.css`의 전역 선언과 함께 스크롤 영역마다 `className="scroll-hidden"` 및 인라인 `style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}`을 병행 유지해야 한다.
3. **아바타 얼굴 이미지 경로**:
   - 웹 애플리케이션에서는 `/zena-avatar.png` (Next.js `public/` 디렉토리)를 직접 로드하여 32px~48px 정사각 라운드 형태로 표시한다.

---

## 4. 🎯 다음 세션에서 바로 이어갈 To-Do (우선순위순)

1. [ ] **3D 아바타 창과 2D 워크룸의 오디오/감정 상태 양방향 동기화 고도화**:
   - 2D 워크룸에서 에이전트 대화/도구 실행 시 3D 윈도우(Electron)로 표정(expression) 및 모션(vrma) 패킷 실시간 브로드캐스팅.
2. [ ] **멀티에이전트 워크룸 커스텀 배경 추가 기능**:
   - 6종 기본 벡터 배경 외에 사용자가 직접 프롬프트나 이미지 업로드를 통해 룸별 맞춤 배경을 커스텀 설정하는 기능.
3. [ ] **5090 LLM 워커와 실제 로컬 LM Studio 모델 실시간 스트리밍 바인딩**:
   - `qwen`, `gemma`, `solar` 등 실제 로컬 LLM 엔드포인트 연결 및 툴 콜링(Tool Call) 연쇄 추론 테스트.

---

## 5. 실행 환경 및 명령어 참고

* **개발 서버 실행**: `npm run dev` (포트 3000, `http://localhost:3000/chat`)
* **TypeScript 무결성 검증**: `npx tsc --noEmit`
* **가상환경**: Python `.venv` 유지 (uv 패키지 매니저)
