# 📋 Session Handoff Document

- **세션 일시:** 2026-10-18 01:45:00
- **프로젝트:** Hermes_Zena (3D Desktop Avatar Assistant)
- **작성 에이전트:** 제나 (ZENA)

---

## 1. 완료된 주요 작업 & 핵심 결정 사항

* [x] **대화창 꺼짐 시간 설정 추가 및 상시 유지 기능 구현 (`settings.tsx`, `assistantText.tsx`, `index.tsx`)**
  - 설정창의 `대화창 투명도` 바로 아래에 `대화창 꺼짐` 슬라이더 (0~30초) 추가.
  - **`0초` 선택 시 대화창이 꺼지지 않고 상시 유지** (`chatFadeTimeout === 0`일 때 자동 페이드아웃 타이머 생략).
  - 1초 이상일 때는 N초 후 페이드아웃, `5초로 초기화` 버튼 제공 및 `localStorage`("chatVRMParams") 영속화.
* [x] **대화창 투명도 UI 직관성 개선 (`settings.tsx`)**
  - 기존 '불투명도(Opacity)' 기준에서 사용자가 직관적으로 이해할 수 있는 '투명도(Transparency)' 기준으로 로직 및 UI 반전:
    - `0%` = 불투명 (기본값)
    - `100%` = 완전 투명
    - `0%로 초기화` 버튼 및 슬라이더 상하 여백(`my-4`) 확보.
* [x] **실시간 및 완료 토큰 생성 속도(TPS) 측정 및 하단 바 출력 (`openAiChat.ts`, `messageInput.tsx`, `index.tsx`)**
  - 스트리밍 응답 디코딩 시간을 정밀 측정하여 대화 출력 중 실시간 TPS(`⚡ XX.X TPS`) 애니메이션 펄스 뱃지 표시.
  - 대화 완료 후 마지막 대화의 공식 토큰 수(`usage.completion_tokens`) 기반 최종 정밀 TPS 유지.
* [x] **추론 모델(Reasoning Token) 190,000 TPS 계산 버그 수정 (`openAiChat.ts`)**
  - Solar 등 추론 모델이 `reasoning_content`를 생성한 뒤 마지막 1.7ms 찰나에 첫 `content`가 전달되면서 발생한 `329 / 0.0017s = 193,529 TPS` 분모 0에 가까운 버그 원인 규명.
  - `openAiChat.ts` 네트워크 레벨에서 reasoning 토큰을 포함한 첫 SSE 패킷 도착 시점부터 시간을 정밀 측정하고 이상값 방어 필터 적용하여 정상 20~40 TPS 산출.
* [x] **하단 바 양쪽 끝 레이아웃 재배치 (`messageInput.tsx`)**
  - 모델명 뱃지는 **맨 좌측 끝**에 좌측 정렬.
  - 중앙 고정 텍스트: `My Name Is ZENA`.
  - TPS 뱃지는 **맨 우측 끝**에 우측 정렬하여 텍스트 겹침 현상 원천 해결.
* [x] **대화 기록창 UI 개선 및 텍스트 속도 복구 (`chatLog.tsx`, `index.tsx`)**
  - 상단 탭을 `[과거 대화] [현재 대화] [새 대화]` 3등분 탭 및 정사각 닫기 버튼으로 통일.
  - 아바타 텍스트 출력 속도 슬라이더 정상 복구 및 와이드 워크스페이스 창 무지연 동시 출력 보장.
  - 모델 변경 중/완료 안내문 출력 시 대화창 상시 유지.

---

## 2. 변경/생성된 주요 파일 목록

* `src/components/settings.tsx`: `대화창 꺼짐` 슬라이더 UI 추가, `대화창 투명도` 직관적 0~100% 체계 반전.
* `src/components/assistantText.tsx`: `chatFadeTimeout` props 추가 및 0초 상시 유지 로직 적용.
* `src/components/messageInput.tsx`: 맨 좌측 모델명 뱃지, 맨 우측 TPS 뱃지 레이아웃 재배치.
* `src/components/messageInputContainer.tsx`: `tps` prop 전달 파이프라인 연결.
* `src/components/menu.tsx`: `chatFadeTimeout` 및 `onChangeChatFadeTimeout` 전달.
* `src/features/chat/openAiChat.ts`: 첫 SSE 패킷 기준 실시간 정밀 TPS 측정 및 `onTpsUpdate` 콜백 추가.
* `src/pages/index.tsx`: `chatFadeTimeout` 및 `currentTps` 상태 관리, localStorage 연동.
* `src/components/chatLog.tsx`: 상단 3분할 탭 디자인 및 닫기 버튼 정리.

---

## 3. 트러블슈팅 및 주의사항 (Gotchas)

1. **TPS 측정 기준점:**
   - OpenAI/LM Studio 스트리밍 시 추론 모델은 `delta.reasoning_content`를 먼저 생성한 뒤 `delta.content`를 보냄. 반드시 첫 번째 청크(reasoning이든 content든)가 도착한 순간(`firstChunkTime`)을 기준으로 측정해야 분모가 찰나로 축소되는 왜곡(190,000 TPS)을 방지할 수 있음.
2. **투명도(Transparency) vs 불투명도(Opacity):**
   - CSS `opacity`는 1이 불투명, 0이 투명.
   - UI 상에서는 `chatTransparency = Math.round((1 - chatBoxOpacity) * 100)`으로 변환하여 0%가 불투명, 100%가 완전 투명으로 일관되게 제공해야 함.
3. **대화창 꺼짐 시간 0초:**
   - `chatFadeTimeout === 0`일 때는 타이머를 아예 실행하지 않고 `setIsVisible(true)` 상태를 유지하도록 `assistantText.tsx`에서 분기 처리됨.

---

## 4. 🎯 다음 세션에서 바로 이어갈 To-Do (우선순위순)

1. [ ] **TPS 표시 및 대화창 꺼짐 실사용 테스트:** 실제 장시간 대화 및 모델 변경 시 UI 상태 유지 확인.
2. [ ] **와이드 워크스페이스(chat.tsx) UI 고도화:** 메인 아바타 창에서 개선된 TPS 및 모델 뱃지 스타일을 워크스페이스 하단에도 반영 고려.
3. [ ] **추가 기능 요구사항 대응:** 사용자의 추가 편의성 설정 및 커스텀 요청 반영.

---

## 5. 실행 환경 및 명령어 참고

* **Next.js 개발 서버:** `npm run dev` (포트 3000)
* **타입스크립트 검증:** `npx tsc --noEmit`
* **일렉트론 실행:** `npm run electron` (또는 `실행하기_Hermes.bat`)
* **Hermes 백엔드 프록시:** `http://localhost:8643/p/zena/v1`
