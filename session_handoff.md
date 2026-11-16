# 📋 Session Handoff Document

- **세션 일시:** 2026-11-16 21:44:00 (KST)
- **프로젝트:** Hermes_Zena (데스크톱 버추얼 AI 비서 ZENA)
- **작성 에이전트:** 제나 (ZENA)
- **브랜치 상태:** `diglog-card-update` ➡️ `main` 머지 완료

---

## 1. 완료된 주요 작업 & 핵심 결정 사항

### 1) 혼잣말(스몰톡) 대화창 및 표시 로직 개선
* [x] **5초 후 이전 메시지 되살아남 버그 해결:** `assistantText.tsx`에 `prevMessageRef` 방어 가드 추가 및 `index.tsx`의 `handleFadeOut`에서 `setAssistantMessage("")` 명시적 리셋 처리.
* [x] **말풍선 스타일 정돈:** 헤더 없이 오리지널 글래스 테두리와 다크 핑크/퍼플 테마로 심플하고 깔끔하게 UI 개편.

### 2) 립싱크(LipSync) 미동작 결함 원천 해결
* [x] Three-VRM `vrm.expressionManager.update()`의 `clearAppliedWeight()`가 매 프레임 모프를 0.0으로 덮어쓰던 간섭 차단 (`expressionController.ts`).
* [x] `model.ts` 업데이트 파이프라인에서 `vrm.update()` 이후 렌더 직전에 `emoteController.update()` 적용 및 볼륨 임계치(0.05) 보정, 무음 시 립싱크 정상 리셋.
* [x] `lipSync.ts`의 Web AudioContext `resume()` 보강 및 buffer detach 방지 처리.

### 3) 혼잣말 온/오프 및 주기(자주/드물게) 토글 설정 추가
* [x] `settings.tsx`, `menu.tsx`, `GlobalSettingsModal.tsx`, `themeSettings.ts`, `workspace.ts`, `DshAvatarRuntime.ts`, `index.tsx` 전반에 걸쳐 `smalltalkEnabled`(boolean) 및 `smalltalkInterval`("frequent" | "rare") 지원.
* [x] `localStorage` 및 데스크톱 런타임 간 브로드캐스트 동기화 완비.

### 4) 오글거리는 의태어 및 웃음 의성어 전수 박멸
* [x] `speechBank.ts`에서 '갸우뚱', '갸웃', '두리번', '빼꼼', '힐끔', '살랑', '쿵짝', '으랏차' 등 17개 의태어 전수 삭제.
* [x] '후후', '헤헤', '에헤헤', '히히' 등 작위적인 웃음소리 묘사 전수 조사 및 완전 제거.

### 5) 다채로운 댄스/모션 연동 & 수동 제로투 카드 삭제
* [x] 유휴 스몰톡 타이머에 사일런트 모션(10%), 제로투 댄스(15%), 찰랑 스웨이(15%), 체스트 웨이브(15%), 윙크(15%), 자율 브리핑/혼잣말(30%) 가중치 랜덤 분기 연동.
* [x] `settings.tsx`에서 기존 수동 제로투 댄스 카드 UI 삭제 완료.

### 6) 진짜 자율 에이전트: 실시간 날씨 & 최신 IT 뉴스 라이브 파이프라인 구축
* [x] **백엔드 API (`src/pages/api/agent/live-topic.ts`):**
  - wttr.in 서울 실시간 날씨(기온, 체감온도, 습도, 날씨상태 매핑) 실시간 수집.
  - 구글 뉴스 한국 IT/과학 및 주요 헤드라인 RSS 실시간 XML 파싱.
  - 10분 In-memory 캐싱 레이어로 외부 부하 방지 및 1ms 응답 보장.
* [x] **자율 브리핑 대사 엔진 (`src/features/speechStyle/liveTopics.ts`):**
  - 츤데레(ZENA), 귀요미, 퀸 모드별 실시간 팩트 주입 발화 템플릿 및 Fisher-Yates 중복 방지 추출.
* [x] **스케줄러 & 대화창 LLM 연동 (`src/pages/index.tsx`):**
  - 혼잣말 주기에 55% 확률로 실시간 날씨/뉴스 라이브 브리핑을 스웨이/윙크 제스처와 함께 발화.
  - 사용자가 채팅창에 날씨나 뉴스를 물어볼 때도 시스템 프롬프트에 실시간 정보가 주입되어 LLM이 정확하게 답변.

---

## 2. 변경/생성된 주요 파일 목록

* `src/pages/api/agent/live-topic.ts`: 실시간 날씨 및 구글 뉴스 RSS 수집/캐싱 백엔드 API 신설
* `src/features/speechStyle/liveTopics.ts`: 성격 모드별 실시간 브리핑 대사 합성 서비스 신설
* `src/features/speechStyle/speechBank.ts`: 의태어 및 웃음 의성어 제거, 3대 성격 대사 추가
* `src/features/speechStyle/dialogueDeck.ts`: Fisher-Yates 덱 매니저 개선
* `src/features/speechStyle/index.ts`: liveTopics 모듈 re-export
* `src/pages/index.tsx`: 실시간 데이터 주기적 페치, 스케줄러 라이브 브리핑 및 LLM 시스템 프롬프트 주입
* `src/components/assistantText.tsx`: 혼잣말 대화창 5초 후 페이드아웃 및 잔존 방지 가드
* `src/components/settings.tsx`: 수동 제로투 박스 삭제, 혼잣말 토글 UI 추가
* `src/components/menu.tsx`, `GlobalSettingsModal.tsx`: 혼잣말 설정 옵션 추가
* `src/features/emoteController/expressionController.ts`, `model.ts`, `lipSync.ts`: 립싱크 모프 충돌 해결
* `src/utils/themeSettings.ts`, `src/types/workspace.ts`: 혼잣말 설정 타입 및 기본값 정의

---

## 3. 트러블슈팅 및 주의사항 (Gotchas)

* **Node.js 18+ undici IPv6 타임아웃:** 외부 API fetch 시 `dns.setDefaultResultOrder('ipv4first')`를 호출해야 타임아웃 없이 IPv4로 즉시 통신됨.
* **Three-VRM ExpressionManager 충돌:** Three-VRM 내부의 `clearAppliedWeight`가 모프를 매 프레임 0으로 덮어쓰므로 립싱크 모프 계산은 `vrm.update()` 직후 또는 ExpressionManager 간섭을 차단한 상태에서 주입해야 함.
* **CORS 방지:** 브라우저에서 외부 RSS 직접 호출 시 CORS 차단이 발생하므로 반드시 Next.js API(`api/agent/live-topic`)를 경유해야 함.

---

## 4. 🎯 다음 세션에서 바로 이어갈 To-Do (우선순위순)

1. [ ] **자율 에이전트 확장:** 날씨 외에 미세먼지(AQI) 수치 또는 코인/주요 지수 실시간 브리핑 옵션 추가 검토.
2. [ ] **모션 다채로움 강화:** 혼잣말 시 사용할 수 있는 VRM 추가 제스처(기지개, 고개 갸웃 등) 모션 블렌딩 확장.
3. [ ] **UI/UX 폴리싱:** 메인 대화창 및 혼잣말 모드 전환 시 미세한 트랜지션 애니메이션 고도화.

---

## 5. 실행 환경 및 명령어 참고

* 패키지 매니저: `npm` (Node v18+)
* 개발 서버: `npm run dev` (기본 포트: 3000)
* 타입 검사: `npx tsc --noEmit`
