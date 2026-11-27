# 📋 Session Handoff Document

- **세션 일시:** 2026-11-27 09:50:41
- **프로젝트:** Hermes_Zena
- **작성 에이전트:** 제나 (ZENA)

---

## 1. 완료된 주요 작업 & 핵심 결정 사항
* [x] **TTS 속도 매핑 및 선행 프리페치 파이프라인 구축**: Google Cloud TTS(`Chirp 3 HD`)에서 `pitch` 파라미터 미지원 에러 회피를 위해 `speakingRate`만 전달하고 음정(Pitch) 변환은 RVC가 전담하도록 분리. LLM 스트리밍 중 첫 문장 감지 시 TTS 오디오 선행 프리페치 적용.
* [x] **Hermes 모델 별칭 정리 및 VRM 404 라우팅 복구**: `gemeni3.8`, `gemi3.8` 오타/중복 별칭을 제거하고 단일 `gemini3.8` (`gemini-3.8-flash`)만 노출. `api_server.extra.model_routes.gemini3.8` 매핑 누락으로 인한 VRM 404 에러 수정 및 게이트웨이(포트 8643) 정상 가동.
* [x] **Gemini 3.8 Flash 토큰 다이어트 및 실측 검증**:
  - `auxiliary.title_generation.enabled: false`, `creation_nudge_interval: 0`, `memory.nudge_interval: 0` 설정으로 백그라운드 45k+ 토큰 폭탄 차단.
  - `platform_toolsets`(`cli`, `api_server`)를 `['web', 'memory']`로 축소하여 기본 입력 토큰을 약 10.6k에서 **5k~6k토큰**으로 절반 이하 압축.
  - 실제 호출 로그(`agent.log`) 실측 결과 **1턴당 약 0.48원 ~ 1.00원** 달성 확인.
* [x] **터미널 CLI(`hermes`)와 VRM 아바타 페르소나/감정 태그 분리**:
  - `active_profile`이 `zena`로 기본 연결됨을 확인.
  - `MEMORY.md` 및 `USER.md`에 저장되어 있던 `[neutral|happy|angry|sad|relaxed]` 감정 태그 강제 지침 제거 및 중복 메모리(`date` 명령어 확인 등) 압축.
  - 터미널(`hermes`)은 감정 태그 없는 깔끔한 반말 비서 톤으로, VRM 아바타는 프론트엔드 `systemPromptConstants.ts` 기반 감정 태그 유지로 정상 분리 완료.

## 2. 변경/생성된 주요 파일 목록
* `src/pages/api/tts.ts`: `generateGoogleTTS`에 `speakingRate` 파라미터 매핑 (`pitch` 제거)
* `src/pages/index.tsx`: 스트리밍 첫 문장 조기 TTS 프리페치 및 즉시 발화 파이프라인 적용
* `src/pages/api/models/index.ts`: 모델 목록/별칭 노출 정리
* `desktop-avatar/window-bounds.json`: 데스크톱 윈도우 좌표 상태 업데이트
* *(외부 프로필 설정)* `C:\Users\zenabyss\AppData\Local\hermes\profiles\zena\config.yaml`: 별칭 정리, `model_routes` 바인딩, 툴셋/백그라운드 넛지 다이어트
* *(외부 프로필 메모리)* `C:\Users\zenabyss\AppData\Local\hermes\profiles\zena\memories\MEMORY.md`, `USER.md`: 감정 태그 지침 제거 및 중복 압축

## 3. 트러블슈팅 및 주의사항 (Gotchas)
* **Google Cloud TTS Chirp 3 HD 제약**: `audioConfig.pitch` 전달 시 `INVALID_ARGUMENT` 에러 발생하므로 TTS API에는 `speakingRate`만 전달할 것.
* **Hermes Gateway 모델 라우팅**: `api_server.extra.model_routes`에 별칭이 누락되면 Google API로 별칭 문자열이 그대로 전달되어 `404 Not Found`가 발생함.
* **Google AI Studio 지출 집계 딜레이**: AI Studio의 '월별 지출' 위젯은 실시간이 아닌 수 분~10분 단위 배치 합산으로 갱신되므로 턴당 비용은 `agent.log`의 토큰 수로 정확히 확인해야 함. (Chirp 3 HD TTS는 월 100만 자 무료 티어 범위 내 0원)
* **VRM vs CLI 시스템 프롬프트 구조**: VRM 프론트엔드는 `getEffectiveSystemPrompt()`(`systemPromptConstants.ts` + 커스텀 프롬프트 + 실시간 날씨/뉴스)를 `messages[0]`으로 덮어써서 전송하며, 최근 대화 14개(`slice(-14)`)로 슬라이싱함.

## 4. 🎯 다음 세션에서 바로 이어갈 To-Do (우선순위순)
1. [ ] **VRM 아바타 / 터미널 실사용 안정성 모니터링**: 장시간 대화 시 컨텍스트 캐시 히트율 및 `slice(-14)` 기억 유지 길이 적정성 점검 (필요시 `slice(-8)` 등으로 추가 다이어트).
2. [ ] **기타 모델(Erine5.5, Solar, 로컬 LLM 등) 필요 시 별도 테스트 및 튜닝**.

## 5. 실행 환경 및 명령어 참고
* **Hermes Gateway**: `C:\Users\zenabyss\AppData\Local\hermes\gateway-service\Hermes_Gateway.cmd` (포트 `8643`)
* **Hermes CLI**: 터미널에서 `hermes` 실행 시 `zena` 프로필 자동 연결
* **웹/VRM 개발 서버**: `npm run dev` (포트 `3000`)
* **가상환경**: 기존 `.venv` (`uv`) 사용 (새 가상환경 생성 금지)
