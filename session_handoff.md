# 📋 Session Handoff Document

- **세션 일시:** 2026-10-18 11:18:00
- **프로젝트:** Hermes_Zena (ZENA AI AGENT OS)
- **작성 에이전트:** 제나 (ZENA - INTP 공대언니)

---

## 1. 완료된 주요 작업 & 핵심 결정 사항

* [x] **Multi-Agent Pixel Workspace 아키텍처 및 기획서 확정 (`docs/pixel_workspace_spec.md`)**:
  - GNB 내비게이션 바 하단에 `ROOM` (픽셀 워크스페이스) 탭 추가.
  - 4대 타깃 룸(한의원, 트레이딩룸, 음악작업실, 영상작업실) 및 중앙 원형 회의실(팀장실) 5개 구역 체계 구축.
* [x] **4대 워크스페이스 & 20인 Hermes Agent 메타데이터 설계 (`src/constants/workspacesData.ts`)**:
  - `clinic` (한의원): 허준 대표원장, 수석 한의사, 장서각 사서, 침구의, 탕전사.
  - `trading` (트레이딩룸): 수석 운영역(CIO), 국내 퀀트, 해외 매크로, 선물 스나이퍼, 크립토 봇.
  - `music_studio` (음악작업실): 총괄 프로듀서, 멜로디 작곡, 보컬 디렉터, 믹싱, 마스터링.
  - `video_studio` (영상작업실): 총괄 크리에이티브 디렉터, 시나리오, 모션 VFX, 컷편집, 컬러리스트.
* [x] **초고밀도 싸이월드 미니홈피 스타일 2D Canvas 엔진 구현 (`src/components/workspace/pixel/PixelCanvasView.tsx`)**:
  - **2단 입체 벽체 시스템 (`Dual-tier Wall System`)**:
    - 상단 2개 방 + 하단 2개 방 전체에 입체 벽체(벽지, 천장 몰딩, 걸레받이, 대형 창문, 전광판, 족자, 네온사인) 배치.
    - 한의원: 한지 격자 덧창(대나무숲/보름달), `東醫寶鑑 藏書閣` 황금 현판, `十四經絡 人體圖` 전신도, 멸균 온장고, 회전 환풍기, 매달린 약재 건조대.
    - 트레이딩룸: 와이드 KOSPI/KOSDAQ 전광판, 4대 글로벌 시계(NYC/LON/TYO/SEOUL), FIX 프로토콜 0.8ms 레이턴시 패널, 비트코인/이더리움 네온사인, 김프/가스비 전광판.
  - **살아있는 도트 바닥재 & 코지 러그**:
    - 꿀색 온돌 대청마루(널빤지 결/나무못), 모던 오피스 크로스 카펫, 체리우드 스튜디오 마루, 슬레이트 플로어.
    - 가구 발치에 꼭 맞게 깔리는 비단 옥빛 보료 자수 러그, 쉐브론 스티치 오피스 러그, 버건디 페르시안 러그.
  - **방 전체를 꽉 채우는 가구 & 클러터 소품군 (`drawRoomAmbienceDecor`)**:
    - 3단 고서 책장, 사다리, 두루마리 함, 소나무 분재, 백자 향로(연기 애니메이션), 다도 테이블, 100칸 황금 손잡이 한약장, 4구 연속 옹기 탕전솥(수증기 솔솔), 택배 박스 탑 3단.
    - 캐논 복합기 프린터(출력 종이 배출 애니메이션), 파쇄기, 휴지통, 탕비실 아일랜드 바(에스프레소 머신, 정수기, 컵, 피자 박스), 2U 서버 랙, 6구 GPU 오픈 채굴 랙(회전 RGB 쿨링팬 & 연산 LED), 에너지 드링크 탑.
  - **중앙 원형 회의실 (Central Council Pod)**:
    - 골드 네온 링 테두리 글래스 파티션, 4방향 게이트웨이, 회의 테이블, 3D 홀로그램 오비탈 코어, 가죽 암체어 4석.
* [x] **에이전트 인스펙터 패널 (`src/components/workspace/pixel/InspectorPanel.tsx`)**:
  - 실시간 로그 터미널 스트림, 4단계 워크플로 트리 시각화, MCP 도구 연동 및 수동 트리거, 1인칭 관찰 모드.
* [x] **Kenney CC0 에셋 로더 싱글톤 구축 (`src/utils/pixelAssetLoader.ts`)**:
  - 픽셀 스프라이트 시트(RPG, Indoor, City)를 비동기 프리로드하여 캔버스에 직접 렌더링 지원.
* [x] **브라우저 검증 완료**:
  - 4개 룸 전체(한의원, 트레이딩룸, 음악작업실, 영상작업실) 브라우저 렌더링 무결점 스크린샷 캡처 및 검증 통과.
  - `npx tsc --noEmit` 기준 에러 0건.

---

## 2. 변경/생성된 주요 파일 목록

* `docs/pixel_workspace_spec.md`: Multi-Agent Pixel Workspace 아키텍처 및 구현 명세서.
* `src/constants/workspacesData.ts`: 4대 워크스페이스 분과/스테이션/에이전트 20인 설정 메타데이터.
* `src/components/workspace/pixel/PixelCanvasView.tsx`: 2D 미니홈피 도트 캔버스 뷰 엔진 (바닥, 벽면, 러그, 가구 14종, 소품 클러스터, 회의실, 아바타 애니메이션).
* `src/components/workspace/pixel/InspectorPanel.tsx`: 우측 실시간 에이전트 인스펙터 모니터링 패널.
* `src/components/workspace/WorkspaceContainer.tsx`: 픽셀 캔버스 + 인스펙터 스플릿 뷰 컨테이너 (룸 4종 탭 바, 드래그 리사이징).
* `src/utils/pixelAssetLoader.ts`: Kenney 스프라이트 시트 타일셋 캐싱 및 렌더링 싱글톤.
* `src/types/workspace.ts`: 워크스페이스, 에이전트, 스테이션, 아바타 관련 TypeScript 타입 정의.
* `src/components/workspace/SidebarRail.tsx`: GNB 좌측 사이드바 'ROOM' 탭 추가.
* `src/pages/chat.tsx`: 워크스페이스 탭 라우팅 및 상태 연동.
* `public/assets/`: Kenney CC0 픽셀 타일셋 이미지 에셋.

---

## 3. 트러블슈팅 및 주의사항 (Gotchas)

* **미니룸 공간 밀도의 법칙**:
  - 10x7 타일(약 440px x 308px)의 넓은 방에서 가구 크기가 작거나 중앙에만 몰려 있으면 방의 80% 이상이 휑한 단색 타일로 남아 미니홈피 느낌이 죽음.
  - 반드시 상단/하단 입체 벽체(벽지, 몰딩, 창문, 전광판)를 2.1타일 높이로 배치하고, 벽면을 따라 책장, 탕비실 바, 복합기, 서랍장, 옹기솥, 채굴랙 등 서브 가구를 폭넓게 전개해야 꽉 찬 인테리어가 완성됨.
* **러그 크기와 바닥재의 조화**:
  - 러그가 방 전체의 60% 이상을 덮으면 바닥 타일의 픽셀 디테일이 죽어버림. 러그는 가구 발치에 아담하게(4.4x2.8타일) 깔고, 바닥 전체는 테마별 리얼 텍스처(대청마루 결, 카펫 직조 패턴)를 살려야 함.
* **TypeScript 컴파일**:
  - Next.js 페이지 라우터(`src/pages/chat.tsx`)에서 `activeWorkspaceCategory`와 `WorkspaceContainer` 연결 무결성 유지 필수.

---

## 4. 🎯 다음 세션에서 바로 이어갈 To-Do (우선순위순)

1. [ ] **Phase 4: Hermes Agent 백엔드 실시간 AI 워크플로 바인딩 (최우선)**:
   - `/api/workspace/activate`: 사용자가 선택한 룸의 전담 Hermes Agent 인스턴스 기동 API 연동.
   - WebSocket `/ws/workspace/events` 또는 SSE: 에이전트의 실제 LLM 사고 과정(`THOUGHT`), MCP 도구 호출(`TOOL_CALL`) 이벤트를 픽셀 말풍선 및 스테이션 이동 애니메이션에 실시간 바인딩.
2. [ ] **Phase 5: 레트로 사운드 및 멀티모달 오디오 피드백**:
   - 에이전트 상태 변경 및 말풍선 발생 시 8비트 레트로 비프음 사운드 효과 및 TTS 음성 브리핑 연동.
3. [ ] **Phase 6: 사용자 인터랙션 확장**:
   - 캔버스 내 가구 클릭 시 해당 가구와 연동된 MCP 도구/데이터 조회 팝업 기능.

---

## 5. 실행 환경 및 명령어 참고

* 개발 서버 실행: `npm run dev` (`http://localhost:3000`)
* 타입 검사: `npx tsc --noEmit`
* 워크스페이스 접속: `http://localhost:3000/chat` 진입 후 좌측 사이드바 `ROOM` (워크스페이스) 클릭
