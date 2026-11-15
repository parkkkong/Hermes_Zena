# 📋 Session Handoff Document

- **세션 일시:** 2026-11-15 12:12:00
- **프로젝트:** Hermes_Zena (AI Agent Studio & Multi-Agent Spatial Workspace)
- **작성 에이전트:** 제나 (ZENA)
- **작업 브랜치:** `feat/3mode-smalltalk`

---

## 1. 완료된 주요 작업 & 핵심 결정 사항

* [x] **Google Cloud TTS (Chirp 3: HD) 가이드 보컬 파이프라인 전면 도입**:
  - 기존의 부자연스럽고 기계음이 심했던 `Edge-TTS` 단독 파이프라인을 교체하고, Google 최신 `Chirp 3: HD` 모델(`ko-KR-Chirp3-HD-Aoede`)을 1차 가이드 보컬로 연동.
  - MP3 인코딩/디코딩 오버헤드 없이 `LINEAR16` (24kHz WAV) 무압축 스트림으로 직접 수신하여 RVC 입력으로 즉시 전달하도록 최적화.
* [x] **GCP 서비스 계정 키 보안 강화 및 파일 표준화**:
  - 워크스페이스 내 GCP 서비스 계정 비공개 키가 Git에 노출되지 않도록 `.gitignore`에 `*-hermes-*.json`, `google-tts-key.json`, `*credentials*.json` 패턴 등록.
  - 다운로드된 JSON 키를 `google-tts-key.json`으로 정규화하고 `.env.local`에 환경 변수(`GOOGLE_APPLICATION_CREDENTIALS`, `GCP_TTS_VOICE`) 세팅.
* [x] **Next.js API (`src/pages/api/tts.ts`) 리팩토링 및 2단계 Fallback 안전망 구축**:
  - `@google-cloud/text-to-speech` 공식 SDK 기반 싱글톤 클라이언트 초기화 로직 구현.
  - 1차 폴백: RVC 서버 미가동 또는 타임아웃 시 순정 Google Chirp 3 HD 음성 직접 반환.
  - 2차 비상 폴백: GCP 서비스 장애 시 기존 `MsEdgeTTS`로 자동 전환되어 음성 생성이 절대 중단되지 않도록 방어.
* [x] **RVC 음색 변환 서버 (`scripts/rvc_server.py`) 입력 호환성 개선**:
  - 기존에 입력 오디오를 무조건 `.mp3`로 저장하던 로직을 바이너리 헤더 검사(`audio_bytes.startswith(b"RIFF")`)로 개선하여 WAV 형식(`LINEAR16`)을 원형 그대로 디코딩 없이 추론(`RMVPE+`)에 입력하도록 수정.
* [x] **엔드투엔드 파이프라인 실제 구동 및 음성 생성 검증**:
  - `POST http://localhost:3000/api/tts` 호출 시 Google Cloud Chirp 3 HD(WAV) -> RVC 서버(아이유 음색 변환) -> 클라이언트 반환 전체 과정 200 OK 정상 작동 검증.
  - `npx tsc --noEmit` 타입 검사 오류 0건 통과.

---

## 2. 변경/생성된 주요 파일 목록

* `src/pages/api/tts.ts`: Google Cloud TTS (Chirp 3 HD) + RVC + Edge-TTS 2중 폴백 하이브리드 파이프라인 구현.
* `scripts/rvc_server.py`: RIFF(WAV) 및 MP3 입력 포맷 동적 감지 로직 추가.
* `.gitignore`: Google 서비스 계정 비공개 키 파일 Git 추적 차단 규칙 추가.
* `package.json` & `package-lock.json`: `@google-cloud/text-to-speech` 의존성 추가.
* `.env.local`: GCP TTS 및 RVC 관련 로컬 환경변수 등록.

---

## 3. 트러블슈팅 및 주의사항 (Gotchas)

1. **GCP 인증 키 Git 유출 방지**:
   - `google-tts-key.json` 및 `zena-hermes-*.json`은 결제 계정이 연결된 민감한 서비스 계정 키이므로 절대 Git 커밋/푸시되지 않도록 주의해야 한다.
2. **RVC 서버 기동 상태 의존성**:
   - RVC 서버(`scripts/rvc_server.py`)가 8002 포트에서 실행 중이지 않아도 서비스가 멈추지 않고 순정 Google Chirp 3 HD 고음질 음성이 출력되도록 설계되었지만, 아이유 음색을 적용하려면 `실행하기_RVC서버.bat`이나 `실행하기_3D아바타.bat`을 통해 RVC 서버를 기동해야 한다.

---

## 4. 🎯 다음 세션에서 바로 이어갈 To-Do (우선순위순)

1. [ ] **3D 아바타 창과 2D 워크룸의 오디오/감정 상태 양방향 동기화 고도화**:
   - 2D 워크룸에서 에이전트 대화/도구 실행 시 3D 윈도우(Electron)로 표정(expression) 및 모션(vrma) 패킷 실시간 브로드캐스팅.
2. [ ] **멀티에이전트 워크룸 커스텀 배경 추가 기능**:
   - 6종 기본 벡터 배경 외에 사용자가 직접 프롬프트나 이미지 업로드를 통해 룸별 맞춤 배경을 커스텀 설정하는 기능.
3. [ ] **로컬 LM Studio 및 외부 API 모델(Solar, DeepSeek, Erine 등) 전환 시 상태 피드백 UI 다듬기**.

---

## 5. 실행 환경 및 명령어 참고

* **3D 아바타 실행**: `실행하기_3D아바타.bat` (RVC 서버 및 Hermes 게이트웨이 자동 연동)
* **RVC 단독 실행**: `실행하기_RVC서버.bat` (포트 8002)
* **워크스페이스 실행**: `npm run dev` (`http://localhost:3000/chat`)
