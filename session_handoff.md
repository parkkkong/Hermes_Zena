# 📋 Session Handoff Document

- **세션 일시:** 2026-10-18 09:32:00
- **프로젝트:** Hermes_Zena (3D Desktop Avatar Assistant)
- **작성 에이전트:** 제나 (ZENA)

---

## 1. 완료된 주요 작업 & 핵심 결정 사항

* [x] **와이드 워크스페이스 상단 헤더 3분할 레이아웃 적용 (`ChatTimeline.tsx`, `chat.tsx`)**
  - 기존의 밋밋한 텍스트(`제나(ZENA)와 함께하는 공간`)를 메인 3D 아바타 창의 채팅 하단 바와 동일한 스타일/레이아웃으로 전면 개편.
  - **좌측:** 현재 연결된 모델명 뱃지 (에메랄드 펄스 점 + 축약 모델명 표시).
  - **중앙:** `My Name Is ZENA` 텍스트 (`Montserrat` 폰트, 정중앙 고정).
  - **우측:** 생성 속도 TPS 뱃지 (`⚡ XX.X TPS`, 스트리밍 생성 중 앰버 펄스 애니메이션).

* [x] **메인 아바타 창 ↔ 워크스페이스 실시간 TPS 브로드캐스트 동기화 (`index.tsx`, `chat.tsx`, `workspace.ts`)**
  - `ZenaBusEvent`에 `TPS_UPDATE` 타입 추가 및 `RES_SNAPSHOT` payload에 `tps` 필드 추가.
  - 3D 아바타 창(`index.tsx`)에서 토큰이 스트리밍될 때마다 `BroadcastChannel`(`zena_agent_bus`)을 통해 워크스페이스(`chat.tsx`)로 0ms 지연 실시간 TPS 전송.
  - 워크스페이스 단독 모드에서도 `getChatResponseStream`의 `onTpsUpdate`를 통해 동일하게 TPS 산출 및 뱃지 출력.

* [x] **백엔드 생성 속도 정밀화 및 버스트(Burst) 전송 TPS 미출력 버그 해결 (`openAiChat.ts`)**
  - **원인 분석:** Solar 등 추론 모델이 `reasoning_content`를 생성한 뒤 네트워크 버퍼에 묶여있던 150~180개 토큰이 0.04초(46ms) 만에 일괄 도착하면서, `181 / 0.04s = 4,000 TPS`로 비정상 폭증하여 `< 500` 방어 필터에 걸려 TPS가 통째로 증발하던 현상 규명.
  - **스마트 보정 적용:** 토큰 도착 간격이 0.2초 미만인 버스트 전송 시, 찰나의 네트워크 전송 시간 대신 백엔드가 실제로 요청을 처리한 시간(`requestStartTime` 기준)을 분모로 자동 보정.
  - **실제 로컬 패킷 검증:**
    - Solar 모델: 65.4 TPS 정상 산출.
    - LM Studio Qwen 모델: 32.4 TPS 정상 산출.
  - LM Studio / llama.cpp / vLLM의 하드웨어 공인 메트릭(`stats`, `timings`, `generation_time`) 0순위 인식 파이프라인 구축.

---

## 2. 변경/생성된 주요 파일 목록

* `src/components/workspace/ChatTimeline.tsx`: 상단 헤더 좌측(모델명), 중앙(My Name Is ZENA), 우측(TPS) 3분할 레이아웃 배치.
* `src/pages/chat.tsx`: 워크스페이스 내 `currentTps` 상태 관리 및 버스 이벤트/단독 모드 연동.
* `src/pages/index.tsx`: 메인 창에서 워크스페이스로 `TPS_UPDATE` 브로드캐스트 및 `RES_SNAPSHOT` 연동.
* `src/types/workspace.ts`: `ZenaBusEvent`에 `TPS_UPDATE` 및 `tps` 필드 추가.
* `src/features/chat/openAiChat.ts`: 버스트 전송 보정 및 하드웨어 메타데이터 기반 정밀 TPS 계산 알고리즘 적용.
* `session_handoff.md`: 세션 핸드오프 인계 문서 갱신.

---

## 3. 트러블슈팅 및 주의사항 (Gotchas)

1. **버스트 스트리밍 환경의 TPS 측정:**
   - 로컬 프록시(`http://localhost:8643`)를 경유하거나 업스트림이 추론 모델일 때, 토큰들이 실시간으로 1개씩 오지 않고 수십~수백 개씩 버퍼링되어 40ms 이내에 한꺼번에 도착할 수 있음.
   - 이때 단순 `T_last - T_first`로 계산하면 분모가 0에 수렴해 수천 TPS가 나오므로, 반드시 버스트 감지(`durationSec < 0.2 && totalTokens > 10`) 시 `requestStartTime` 기준 보정을 거쳐야 함.
2. **Hermes Gateway의 usage 필드 특성:**
   - Hermes Gateway는 스트리밍 마지막 청크에 `choices: [{ delta: {}, finish_reason: "stop" }]`와 함께 `usage: { completion_tokens }`를 전송함. 이때 `delta.content`가 없으므로 `hasDelta` 판정과는 무관하게 `data.usage`를 즉시 캡처해야 함.

---

## 4. 🎯 다음 세션에서 바로 이어갈 To-Do (우선순위순)

1. [ ] **다양한 모델(Gemma, Spacebunny 등) 장시간 대화 안정성 확인:** 워크스페이스 및 메인 창에서의 TPS 및 상태 유지 테스트.
2. [ ] **워크스페이스 편의 기능 추가:** 아티팩트 창 제어 및 추가 UI 커스텀 요청 대응.

---

## 5. 실행 환경 및 명령어 참고

* **Next.js 개발 서버:** `npm run dev` (포트 3000)
* **타입스크립트 검증:** `npx tsc --noEmit`
* **3D 아바타 실행:** `실행하기_3D아바타.bat`
* **와이드 워크스페이스 실행:** `실행하기_워크스페이스.bat` (또는 `http://localhost:3000/chat`)
* **Hermes 백엔드 프록시:** `http://localhost:8643/p/zena/v1`
