# 📋 Session Handoff Document

- **세션 일시:** 2026-10-18 13:18:00
- **프로젝트:** Hermes_Zena (AI Agent Studio & Multi-Agent Spatial Workspace)
- **작성 에이전트:** 제나 (ZENA)

---

## 1. 완료된 주요 작업 & 핵심 결정 사항

* [x] **Phase 4-1: 5인 에이전트 스튜디오 OS 빌더 UI 완성 (`WorkspaceBuilderModal.tsx`)**:
  - 총괄 감독관 1인(COUNCIL_POD) + 4대 분과 전문 에이전트(N1:NW, N2:NE, N3:SW, N4:SE) 구조의 5인 에이전트 스튜디오 생성 인터페이스 구현.
  - 옵션 B 방식의 에이전트별 세부 설정 워크플로 지원:
    - 에이전트 이름, 역할, 목표, 시스템 프롬프트(페르소나).
    - 6종 워크스테이션 RIG 타입 매핑 및 3~4단계 실행 파이프라인 커스텀 입력.
    - 6종 공간 인테리어 테마 (오피스, 서버룸, 사이버 매트릭스, 바이오 랩, IP 스튜디오, 다크 스튜디오).
    - 3대 특화 프리셋 원클릭 로더 (IP 특허법률팀, 바이오 헬스케어팀, AI 스타트업팀).
* [x] **사이버펑크 네오 브루탈리즘 다크 UI 리팩토링 및 고해상도 최적화**:
  - 사용자 고해상도 뷰포트(`2020x1654`)에 맞춰 전체 폰트 크기 1.5~2배 확대.
  - 인풋 필드 글자 잘림 및 겹침 문제 완전 박멸 (인풋 높이 `h-12` 48px, 폰트 `15px font-semibold`).
  - **MCP 도구 전면 개편**: 좁쌀 같은 태그를 버리고 `grid grid-cols-2` 기반의 대형 모듈 스위치 버튼(`[SEARCH]`, `[SCRAP]`, `[ARXIV]`, `[BIGQUERY]`, `[PYTHON]` 등 17종)으로 확대 (24px 아이콘 + 14px 볼드 툴코드 + 기능 설명 + ON/OFF 네온 스위치 배지).
  - **중앙 2D 캔버스 빈 공간 박멸**:
    - N1~N4 카드 대형화(`max-w-[390px]`, `p-5`, 17px 볼드 에이전트명, 목표 미리보기 바, 장착 툴 대표 아이콘 3개 프리뷰).
    - 중앙 원형 COUNCIL_POD 지휘소 초대형화(`w-52 h-52`, 24px 왕관, 16px 볼드 리더명, 펄스 링 애니메이션).
  - **우측 텔레메트리 매트릭스 밀착 배치**:
    - 20px 볼드 에이전트 인스펙터, 넉넉한 5인 로스터 리스트, 실시간 터미널 이벤트 버스 스트림, 64px 초대형 배포 버튼(`⚡ DEPLOY_RUNTIME // 5_AGENTS`).
* [x] **백엔드 영속성 및 데이터 파이프라인 구축**:
  - `src/utils/workspaceStorage.ts`: 커스텀 입력값을 `WorkspaceConfig`로 자동 변환하고 로컬/API에 동기화.
  - `src/pages/api/workspace/create.ts`, `list.ts`: JSON 파일 기반 커스텀 워크스페이스 저장 및 로드 API.
  - `data/custom_workspaces.json`: 영속 스토리지 파일 구성.
* [x] **코드 무결성 검증**:
  - `npx tsc --noEmit` 타입 체크 0건 통과 완료.
  - Headless Browser Subagent를 통한 실제 렌더링 및 모달 인터랙션 스크린샷 검증 완료.

---

## 2. 변경/생성된 주요 파일 목록

* `src/components/workspace/WorkspaceBuilderModal.tsx`: 5인 에이전트 스튜디오 OS 빌더 모달 컴포넌트 신규 구현 및 브루탈리즘 UI/UX 최적화.
* `src/constants/workspacePresets.ts`: IP 법률, 바이오 헬스케어, AI 스타트업 3대 기본 프리셋 데이터 정의.
* `src/utils/workspaceStorage.ts`: 워크스페이스 폼 데이터 ↔ 내부 `WorkspaceConfig` 트랜스포머 및 로컬 스토리지 저장 로직.
* `src/pages/api/workspace/create.ts`: 신규 워크스페이스 JSON 저장 엔드포인트.
* `src/pages/api/workspace/list.ts`: 등록된 워크스페이스 목록 조회 엔드포인트.
* `data/custom_workspaces.json`: 커스텀 워크스페이스 저장소.
* `src/components/workspace/WorkspaceContainer.tsx`: `+ 새 작업실` 버튼 클릭 시 `WorkspaceBuilderModal` 오픈 및 생성 완료 핸들러 연동.
* `src/types/workspace.ts`: 커스텀 워크스페이스 관련 타입 인터페이스 확장.
* `docs/pixel_workspace_spec.md`: Phase 4-1 스펙 및 워크플로 문서 갱신.

---

## 3. 트러블슈팅 및 주의사항 (Gotchas)

* **고해상도 뷰포트 스케일링**:
  - 사용자 화면이 `2020x1654`로 매우 넓기 때문에, 일반 웹 앱 수준의 11~12px 폰트나 좁은 패딩을 사용하면 휑한 빈 공간이 발생함.
  - 패널 너비를 좌/우 각각 `w-[28%] min-w-[360px]`로 유지하고, 인풋은 `h-12`(48px), 주요 버튼은 `h-14~16`(56~64px)을 유지해야 시각적 균형과 정보 밀도가 유지됨.
* **선택 상태 시각 효과 (네오 브루탈리즘)**:
  - 사용자 요구사항에 따라 버튼이나 카드가 선택될 때 배경 전체를 채우는 대신 **테두리만 선명한 형광 라임 네온(`#00ff66`) 또는 골드 앰버(`#f59e0b`)**로 발광하도록 `border-2 border-[#00ff66] shadow-[0_0_..._rgba(0,255,102,0.4)]` 규칙을 유지함.

---

## 4. 🎯 다음 세션에서 바로 이어갈 To-Do (우선순위순)

1. [ ] **Phase 4-2: Hermes 백엔드 다중 에이전트 런타임 실체화 (최우선 과제)**:
   - 빌더 모달에서 `⚡ DEPLOY_RUNTIME // 5_AGENTS` 버튼 클릭 시, Hermes 백엔드와 연동하여 실제 5개의 독립된 에이전트 인스턴스(페르소나, 시스템 프롬프트, 도구 권한, 파이프라인) 프로세스 기동.
   - 오케스트레이션 큐(Council Pod -> 4개 분과 노드) 메시지 디스패치 루프 연결.
2. [ ] **Phase 4-3: 2D 도트 아바타 & 픽셀 캔버스 실시간 동기화**:
   - 캔버스 상의 5개 워크스테이션 노드에 2D 픽셀 아바타 배치 및 에이전트의 현재 추론 상태(Working, Idle, Thinking, Reporting)에 따른 애니메이션 상태 머신 연결.
3. [ ] **Phase 4-4: MCP 도구 실제 실행 샌드박스 연동**:
   - 에이전트별로 할당된 MCP 도구(`search`, `scrap`, `python`, `bigquery` 등)의 실제 호출 및 결과 텔레메트리 스트림 시각화.

---

## 5. 실행 환경 및 명령어 참고

* 프론트엔드 개발 서버: Next.js (`npm run dev` @ `http://localhost:3000`)
* 타입 검사: `npx tsc --noEmit`
* 주요 테스트 URL: `http://localhost:3000/chat` (상단 `+ 새 작업실` 버튼)
