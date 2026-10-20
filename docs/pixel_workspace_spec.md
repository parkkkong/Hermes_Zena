# Project Specification: Multi-Agent Pixel Workspace UI Integration (ZENA AI AGENT OS)

## 1. 개요 (Overview)
기존 ZENA AI AGENT OS 애플리케이션의 좌측 내비게이션 바(GNB) 하단에 `Workspace` 메뉴를 추가하고, 선택 시 미니홈피 스타일의 2D 도트(Pixel Art) 공간에서 여러 `Hermes Agent` 미니미들이 돌아다니며 워크플로 진행 상태, 도구 호출, 상호작용을 실시간으로 시각화하는 탭 뷰를 구현한다.

## 2. 주요 작업 환경 (Target Workspaces)
각 워크스페이스는 고유한 배경 타일맵/이미지와 전담 에이전트 구성을 가진다.
- `clinic` (한의원): 진료/문진 에이전트, 처방/탕전 에이전트, 의서 검색(RAG) 에이전트
- `trading` (트레이딩룸): 시세/틱 데이터 수집 에이전트, 전략 백테스팅 에이전트, 주문 집행 에이전트
- `music_studio` (음악작업실): 작곡/프롬프트 에이전트, 스템 분리/믹싱 에이전트, 마스터링 에이전트
- `video_studio` (영상작업실): 스토리보드 에이전트, 비주얼/모션 생성 에이전트, 오디오 싱크/렌더링 에이전트

---

## 3. 단계별 구현 작업 목록 (Implementation Task List)

### Phase 1: UI 레이아웃 및 라우팅 확장 (Frontend Layout)
- [x] 좌측 GNB 사이드바(`대화`, `LLM`, `5090`, `MCP`, `아티팩트` 하단 영역)에 `Workspace` 아이콘 및 메뉴 버튼 추가
- [x] `Workspace` 클릭 시 워크스페이스 카테고리를 선택할 수 있는 서브 네비게이션(상단 탭 또는 드로어 메뉴) 구현
- [x] 메인 컨텐츠 영역 뷰 전환 로직 구현 (`activeTab === 'workspace'` 일 때 기존 채팅 뷰를 숨기고 `WorkspaceContainer` 렌더링)
- [x] `WorkspaceContainer` 내부를 2단 분할 레이아웃으로 구성:
  - 상단(또는 좌측 70%): 2D 도트 미니미가 움직이는 `PixelCanvasView`
  - 하단(또는 우측 30%): 선택된 에이전트의 실시간 추론 로그, Hermes 워크플로 상태 트리, 터미널 출력을 보여주는 `InspectorPanel`

### Phase 2: 워크스페이스 설정 스키마 및 정적 에셋 구조화 (Config & Assets)
- [x] 워크스페이스별 메타데이터를 정의하는 `workspacesData.ts` 작성
  - 포함 필드: `workspace_id`, `title`, `theme_color`, `grid_size`, `zones` (4분면 분과), `center_pod` (원형 회의실), `stations` (작업 가구 좌표), `agents` 배열
- [x] 에이전트 미니미 정의 스키마 작성
  - 포함 필드: `agent_id`, `name`, `role`, `is_leader`, `color`, `hair_color`, `station_id`, `status`, `thought`, `mcp_tools`, `workflow_steps`
- [x] Kenney CC0 픽셀 타일셋 3종(`roguelikeIndoor`, `roguelikeCity`, `roguelikeSheet`) 다운로드 및 `pixelAssetLoader.ts` 싱글톤 로더 구현

### Phase 3: 2D 픽셀 캔버스 렌더러 구현 (Pixel Canvas Engine)
- [x] `HTML5 Canvas` 기반의 고성능 2D 픽셀 렌더러 컴포넌트(`PixelCanvasView.tsx`) 작성
- [x] 비활성 탭 전환 시 생명주기 관리 및 렌더링 루프(`requestAnimationFrame`) 최적화
- [x] 4등분 사분면 그리드 바닥 타일셋 블렌딩 및 정중앙 원형 회의실(Round Pod) 골드 네온 링 & 홀로그램 렌더링
- [x] 타일 그리드 기반 미니미 자율 이동 로직 구현:
  - 분과 스테이션 <-> 원형 회의실 브리핑 동선 시뮬레이션 및 픽셀 걷기 바운스 애니메이션
- [x] 미니미 머리 위 상태 오버레이 UI 렌더링:
  - 실시간 상태 뱃지, 동적 말풍선 오버레이, 타일셋 결합 가구 오브젝트
- [x] 에이전트 간 협업 및 데이터 전달 시각화:
  - 원형 회의실에서 각 분과장들이 라운드 테이블에 모여 팀장에게 보고하는 유기적 시나리오
- [x] 캔버스 내 미니미 클릭 이벤트 핸들러 구현 (클릭 시 `InspectorPanel`에 실시간 로그/상태/MCP 도구 동기화)

### Phase 4: Hermes Agent 백엔드 연동 및 워크플로 트리거 (Backend & Dynamic Persona)
- [x] **Task 4-1: 노코드 멀티에이전트 스튜디오 & 워크스페이스 빌더 (`WorkspaceBuilderModal.tsx`)**:
  - 1인 총괄 감독관(원형 회의실) + 최대 4대 전문 분과 에이전트(4사분면 스테이션) 총 5인 에이전트 룸 빌더 UI 구현
  - 각 에이전트별 이름, 역할, 컬러, 가구/설비, Hermes 페르소나(시스템 프롬프트), 핵심 목표, MCP 도구 카탈로그 선택 기능
  - 원클릭 완성형 프리셋 3종 내장 (지식재산권 특허팀, 바이오 연구팀, AI 스타트업팀)
  - 로컬스토리지 및 백엔드 CRUD API (`/api/workspace/custom`, `data/custom_workspaces.json`) 영속화 연동
  - 생성 즉시 상단 ROOMS 탭 바에 실시간 마운트 및 2D Canvas / Inspector Panel 5인 에이전트 렌더링 무결점 검증
- [x] **Task 4-2: LangGraph / Hermes 스타일 동적 멀티에이전트 오케스트레이션 토폴로지 빌더 완성**:
  - **5대 핵심 워크플로 토폴로지 패턴 지원**:
    1. `HIERARCHICAL`: 수직 계층형 (총괄 팀장 1인 + 분과 워커 N인 하달/취합)
    2. `SEQUENTIAL`: 선형 릴레이 파이프라인 (기획 ➔ 수집 ➔ 구현 ➔ 검수 순차 바톤 터치)
    3. `CONSENSUS`: 라운드 테이블 피어 토론 (동등한 전문가 다자간 교차 비평 및 합의)
    4. `GENERATOR_CRITIC`: 생성자-비평가 루프 (Creator ⇄ Critic 결함 반려/개선 순환 루프)
    5. `FAN_OUT_IN`: 병렬 분산 수집 & 종합 (Dispatcher ➔ N 병렬 샤드 ➔ Aggregator 취합)
  - **동적 에이전트 스케일링**: 2인부터 8인까지 슬라이더/카운터로 유연한 팀 규모 조절 및 추천 슬롯 자동 매핑
  - **SOUL.md 표준 명세서 자동 생성 유틸 (`generateAgentSoulMarkdown`)**: 에이전트별 시스템 프롬프트, 목표, 파이프라인, MCP 툴셋 마크다운 직렬화
  - **토폴로지별 2D 캔버스 공간 자동 최적화**: 릴레이 화살표, 라운드 테이블, 대칭 배틀 데스크 등 토폴로지에 맞춘 레이아웃 렌더링
  - **우측 텔레메트리 매트릭스 & DAG 인터랙션 그래프 엣지(Graph Edges)** 실시간 시각화
  - `npx tsc --noEmit` 무결점 통과 및 Headless Browser Subagent를 통한 토폴로지 전환/스케일링/도구 토글 실측 검증 완료
- [ ] 워크스페이스 활성화 API 엔드포인트 구현 (`POST /api/workspace/activate`)
  - 요청 바디: `{ "workspace_id": string }`
  - 동작: `Hermes Agent` 런타임에서 해당 워크스페이스 소속 에이전트 인스턴스들을 깨우고(Wake-up) 지정된 워크플로 파이프라인에 바인딩
- [ ] 실시간 상태 동기화를 위한 `WebSocket` (또는 `SSE`) 스트리밍 채널 구축 (`/ws/workspace/events`)
- [ ] `Hermes Agent` 이벤트 훅(Hook)을 프론트엔드 시각화 페이로드로 변환하는 어댑터 구현:
  ```json
  {
    "timestamp": 1792284000,
    "workspace_id": "trading",
    "agent_id": "quant_agent",
    "state": "WORKING",
    "station": "backtest_server",
    "target_coords": [8, 4],
    "status_message": "전략 백테스트 시뮬레이션 실행 중...",
    "log_detail": "Executing MCP tool: run_strategy_backtest(timeframe='1m')"
  }
  ```
- [ ] 하단 입력창(또는 워크스페이스 전용 명령 입력바)에서 프롬프트 입력 시 현재 활성화된 워크스페이스의 마스터 에이전트에게 태스크를 할당하는 디스패처 연결

### Phase 5: 테스트 및 예외 처리 (Verification & Polish)
- [ ] 워크스페이스 빠른 전환 시 기존 WebSocket 구독 해제 및 캔버스 메모리 누수(Memory Leak) 방지 검증
- [ ] 에이전트 작업 에러 발생 시 미니미 머리 위에 경고 아이콘 표시 및 클릭 시 에러 스택 트레이스 확인 기능 검증
- [ ] 다크 모드 및 기존 ZENA UI 테마(보라색 포인트 컬러 및 다크 그레이 패널 스타일)와 Workspace 뷰의 디자인 일관성 마감
