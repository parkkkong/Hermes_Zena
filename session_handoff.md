# 📋 Session Handoff Document

- **세션 일시:** 2026-11-15 12:43:00
- **프로젝트:** Hermes_Zena (AI Agent Studio & Multi-Agent Spatial Workspace)
- **작성 에이전트:** 제나 (ZENA)
- **작업 브랜치:** `main` (최신 커밋: `51d9e7c` - `origin/main`과 동기화 완료)

---

## 1. 완료된 주요 작업 & 핵심 결정 사항

* [x] **Google Cloud TTS (Chirp 3: HD) 가이드 보컬 + GPU RVC(아이유) 하이브리드 파이프라인 구축**:
  - 기존 Edge-TTS 단독의 기계음과 부자연스러운 끊어 읽기 문제를 해결하기 위해 Google 최신 `Chirp 3: HD` 모델(`ko-KR-Chirp3-HD-Aoede`)을 1차 가이드 보컬로 도입.
  - MP3 인코딩/디코딩 오버헤드 없이 `LINEAR16` (24kHz WAV) 무압축 스트림으로 직접 수신하여 RVC 입력으로 즉시 전달하도록 최적화.
* [x] **GCP 서비스 계정 키 보안 강화 및 파일 표준화**:
  - 워크스페이스 내 GCP 서비스 계정 비공개 키가 Git에 노출되지 않도록 `.gitignore`에 `*-hermes-*.json`, `google-tts-key.json`, `*credentials*.json` 패턴 등록.
  - 다운로드된 JSON 키를 `google-tts-key.json`으로 정규화하고 `.env.local`에 환경 변수(`GOOGLE_APPLICATION_CREDENTIALS`, `GCP_TTS_VOICE`) 세팅.
* [x] **Next.js API (`src/pages/api/tts.ts`) 2단계 Fallback 및 2회 재시도 로직 구현**:
  - `@google-cloud/text-to-speech` 공식 SDK 기반 싱글톤 클라이언트 초기화 로직 구현.
  - RVC 변환 실패 시 700ms 간격으로 최대 2회 빠른 재시도 수행.
  - 2회 실패 시 순정 Google Chirp 3 HD 음성으로 즉각 폴백, GCP 장애 시 기존 `MsEdgeTTS`로 자동 전환되어 서비스 중단 방지.
* [x] **Desktop Avatar (`desktop-avatar/index.js`) RVC 서버 자동 감시 및 생명주기 관리**:
  - 아바타 앱 기동 시 포트 `8002` 헬스체크를 수행하여 꺼져 있으면 가상환경의 `scripts/rvc_server.py` 자동 기동.
  - 모델 VRAM 로딩 완료(`waitForPort` 200 OK) 확인 후 창을 띄우도록 부팅 순서 동기화하여 초기 부팅 시 16연타 `fetch failed` 오류 원천 차단.
* [x] **음성 합성 발음 및 대화창 텍스트 정제 필터 고도화 (`src/utils/textSanitizer.ts`)**:
  - 물결표(`~`, `～`), 자음/모음 의성어(`ㅋㅋㅋ`, `ㅎㅎㅎ`, `ㅠㅠ` 등), 느낌표(`!`) 배제.
  - 영문 `ZENA` -> 한글 `제나`, `HERMES` -> `헤르메스` 발음 치환.
  - LLM이 출력하는 인라인 CSS/HTML 태그(`<span style="...">` 등) 및 시스템 구분자(`|`, `UTC`), 12시간제 시간 표기(`6:53 PM` -> `오후 6시 53분`) 자연어 치환.
  - `src/features/constants/systemPromptConstants.ts`에 한국어 구어체 시간/날짜 답변 지침 명시.
* [x] **Git 워크트리 정리 및 `main` 브랜치 Fast-forward 병합 & 원격 푸시**:
  - 프로덕션 빌드 검증(`npm run build`) 통과 확인 후 커밋(`51d9e7c`).
  - 사용하지 않는 서브 워크트리(`D:\GitHub\Hermes_Zena_main`) 완전 삭제.
  - `feat/3mode-smalltalk`의 모든 성과를 `main` 브랜치에 Fast-forward 머지하고 `origin/main`으로 푸시 완료.

---

## 2. 변경/생성된 주요 파일 목록

* `src/pages/api/tts.ts`: Google Cloud Chirp 3 HD + RVC 2회 재시도 + 2중 폴백 파이프라인.
* `scripts/rvc_server.py`: RIFF(WAV) 및 MP3 입력 포맷 동적 감지 로직.
* `desktop-avatar/index.js`: RVC 서버 자동 기동/헬스체크 대기 및 앱 종료 시 정리 로직.
* `src/utils/textSanitizer.ts`: 물결표, 의성어, HTML 태그, UTC/시간 표기, ZENA 발음 치환 필터.
* `src/features/constants/systemPromptConstants.ts`: 한국어 구어체 시간 답변 지침 추가.
* `.gitignore`: GCP 서비스 계정 비공개 키 파일 Git 차단 규칙.
* `package.json` & `package-lock.json`: `@google-cloud/text-to-speech` 의존성 추가.
* `.env.local`: 로컬 TTS 및 RVC 환경 변수 세팅.

---

## 3. 트러블슈팅 및 주의사항 (Gotchas)

1. **GCP 인증 키 Git 유출 방지**:
   - `google-tts-key.json` 및 `zena-hermes-*.json`은 결제 계정이 연결된 민감한 서비스 계정 키이므로 절대 Git에 커밋/푸시되지 않도록 주의해야 한다.
2. **Git 단일 워크스페이스 체제**:
   - 이제 별도의 워크트리 없이 `D:\GitHub\Hermes_Zena` 폴더 하나에서 `main` 브랜치 또는 일반 피처 브랜치로 깔끔하게 단일 관리된다.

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
* **워크스페이스 실행**: `npm run dev` (`http://localhost:3000/chat`) 또는 `실행하기_워크스페이스.bat`
* **빌드 검증**: `npx tsc --noEmit` & `npm run build`
