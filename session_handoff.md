# 📋 Session Handoff Document

- **세션 일시:** 2026-10-15 22:25 (KST)
- **프로젝트:** Hermes_Zena (`d:\GitHub\Hermes_Zena`)
- **작성 에이전트:** 제나 (ZENA / INTP 공대언니)

---

## 1. 이번 세션에서 완료된 주요 작업 & 성과
* [x] **Hermes 게이트웨이(포트 8643) 복구 및 무중단 자동 시작 구축:**
  * 이전 게이트웨이 비정상 종료(ungraceful shutdown)로 인한 포트 8643 불통(`ECONNREFUSED`) 원인 규명
  * 호스트 게이트웨이(`hermes -p default gateway`) 기동 및 Windows 시작프로그램(`Startup/Hermes_Gateway.vbs`) 자동 등록 완료
  * [`실행하기_3D아바타.bat`](실행하기_3D아바타.bat) 및 [`실행하기_워크스페이스.bat`](실행하기_워크스페이스.bat)에 8643 포트 자동 감지 및 백그라운드 론칭 로직 추가 (RVC 서버와 나란히 자동 기동)
* [x] **Hermes 프로필 및 론칭 체계 `zena` 고정:**
  * 사용자가 터미널 등 어디서든 `hermes`를 칠 때 무조건 `-p zena`로 동작하도록 시스템 사용자 환경변수 `HERMES_PROFILE=zena` 영구 등록
  * Hermes CLI sticky profile을 `zena`로 확정 (`hermes profile use zena`)
  * `zena` 전용 래퍼 에일리어스(`zena.bat`) 정상 작동 확인
* [x] **VRAM 로컬 LLM (LM Studio 1234 포트) 연동 검증 및 프록시 확인:**
  * RTX 3090 Ti (24GB VRAM) 상에 상주 중인 LM Studio(`google/gemma-4-26b-a4b`, `qwen/qwen3.8-27b` 등)와 `zena` 프로필 직결
  * Next.js `/hermes/zena/v1/chat/completions` 프록시를 통해 실제 로컬 모델 추론(Response: `[happy]안녕! 반가워!`) 성공
* [x] **설정 모델 목록 별칭(Aliases) 엄격 필터링 및 동기화 구현:**
  * 설정 창 드롭다운에 게이트웨이 내부 라우팅 키(Gemini, Claude, GPT 등)가 무차별 노출되던 문제 해결
  * 루트 `config.yaml`과 `zena` 프로필 `config.yaml`을 계층적으로 병합하고 `model.aliases` 및 최상위 `model_aliases` 모두 완벽 파싱 지원
  * 등록된 4대 별칭(`solar`, `qwen`, `gemma`, `coder`)만 깔끔하게 리스팅되도록 가드레일 확립
  * 앱 부팅(마운트), 창 포커스(`window.focus`), 20초 주기 백그라운드 폴링의 3중 실시간 동기화 파이프라인 검증 완료

---

## 2. 변경/생성된 주요 파일 목록
* `실행하기_워크스페이스.bat`: (수정) Hermes Gateway 8643 포트 미구동 시 자동 백그라운드 기동 추가
* `실행하기_3D아바타.bat`: (수정) Hermes Gateway 8643 포트 미구동 시 자동 백그라운드 기동 추가
* `src/server/lmStudio.ts`: (수정) 루트 및 프로필 양방향 설정 탐색으로 타겟 모델 매핑 정밀화
* `src/pages/api/models/index.ts`: (수정) 별칭 계층형 병합 파서 및 별칭 전용 엄격 화이트리스트 필터링 구현
* `session_handoff.md`: (수정) 현재 세션 인계 문서 갱신

---

## 3. 트러블슈팅 및 Gotchas (해결된 이슈들)
* **Gateway Multi-profile Multiplexing:** Hermes 구조상 `zena` 프로필 단독으로 `gateway start`를 직접 호출하면 `Profile 'zena' does not get a gateway of its own` 에러가 발생함. 반드시 호스트 게이트웨이(`hermes -p default gateway run/start`)로 구동해야 모든 하위 프로필(`/p/zena`, `/p/qwen` 등)이 단일 8643 포트에 자동 멀티플렉싱됨.
* **Ungraceful Exit Lock 잔류:** 게이트웨이가 비정상 종료되면 `gateway_state.json`에 stale 상태가 남아 포트 리슨이 풀림. `hermes -p default gateway start`를 통해 direct spawn으로 복구함.

---

## 4. 🎯 다음 세션에서 바로 이어갈 To-Do (우선순위순)
1. [ ] 백그라운드 전용 `worker` 프로필 세팅 및 Next.js JobManager 연동
2. [ ] Gemma 26B-A4B MoE CPU/GPU 분산 오프로드 튜닝 및 tok/s 측정

---

## 5. 실행 환경 및 명령어 참고
* **워크스페이스:** `d:\GitHub\Hermes_Zena` (상대경로 준수)
* **RVC 서버 헬스체크:** `Invoke-RestMethod -Uri "http://127.0.0.1:8002/health"`
* **TTS API 직접 테스트:** `fetch('http://localhost:3000/api/tts', { method: 'POST', body: JSON.stringify({ message: "테스트" }) })`
* **개발 서버:** `npm run dev` (Next.js 13.2.4, :3000)
* **데스크탑 아바타 실행:** `실행하기_3D아바타.bat` (RVC 서버 미구동 시 자동 백그라운드 기동)
* **Hermes 게이트웨이:** `http://localhost:8643/p/zena/v1` (API 키 `zena-local-api-key-2026`)
