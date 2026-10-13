# 📋 Session Handoff Document

- **세션 일시:** 2026-10-14 01:40 (KST)
- **프로젝트:** Hermes_Zena (`d:\GitHub\Hermes_Zena`)
- **작성 에이전트:** 제나 (ZENA / INTP 공대언니)
- **최신 Git 커밋:** `dbcd910` (`main` 브랜치 푸시 완료)

> 📖 **상세 분석·결정 근거·전체 백로그는 [`docs/upgrade_plan_tts_agent.md`](docs/upgrade_plan_tts_agent.md) 참조.**

---

## 1. 이번 세션에서 완료된 주요 작업 & 성과
* [x] **아이유 RVC v2 모델 (`IUs_KLM.pth` + `IUs_KLM.index`) 환경 격리 구축:**
  * 기존 시스템 Python(3.14) 및 글로벌 uv 캐시와의 충돌을 원천 차단하기 위해 `cpython-3.11` 64-bit 독립 바이너리 기반 워크스페이스 전용 [`.venv`](.venv) 생성
  * PyTorch CUDA 12.4 (`torch==2.6.0+cu124`), C ABI 호환용 `numpy<2` (`1.26.4`), `setuptools<70` (`69.5.1`) 고정
  * 고속 RVC 추론 라이브러리(`infer_rvc_python` + `RMVPE+` 보컬 피치 추정 엔진) 설치 완료
* [x] **초경량 RVC 로컬 변환 마이크로서비스 ([`scripts/rvc_server.py`](scripts/rvc_server.py)):**
  * FastAPI 기반 포트 `8002` 상주 (모델 가중치 및 피치 엔진 VRAM 상주로 호출 시 로드 딜레이 0초)
  * `/health` 헬스체크 및 `/convert` 오디오 변환 엔드포인트 제공 (WAV 바이너리 반환)
  * 실측 결과: 1~2초대 변환 완료 (VRAM < 1GB 점유)
* [x] **Next.js TTS 파이프라인 통합 ([`src/pages/api/tts.ts`](src/pages/api/tts.ts)):**
  * `Edge-TTS (ko-KR-SunHi)` ➡️ `로컬 RVC 서버 (IU 변환)` ➡️ `data:audio/wav;base64,...` 반환
  * **무중단 Fallback 탑재:** RVC 서버 미구동/에러/타임아웃 시 즉시 원본 Edge-TTS(MP3)로 자동 폴백
  * 종단간(E2E) 테스트 완료: Next.js API 호출 시 정상적으로 변환된 WAV Base64 반환 및 Three.js 립싱크 호환 확인
* [x] **원클릭 실행 스크립트 정비:**
  * [`실행하기_RVC서버.bat`](실행하기_RVC서버.bat): RVC 서버 단독 기동
  * [`실행하기_3D아바타.bat`](실행하기_3D아바타.bat) & [`실행하기_워크스페이스.bat`](실행하기_워크스페이스.bat): 아바타 실행 시 RVC 서버(8002) 미구동 감지 시 백그라운드로 자동 기동
* [x] **GitHub 원격 저장소 동기화 (`main` 브랜치 푸시 완료):**
  * 100MB 초과 대용량 가중치(`rmvpe.pt`) 및 `.venv/`는 [`.gitignore`](.gitignore)에 등록
  * RVC 서버 코드, 통합 TTS API, 런처 배치 파일, 모델 가중치(`IUs_KLM.pth`, `IUs_KLM.index`), 계획 문서 커밋 및 푸시 완료

---

## 2. 변경/생성된 주요 파일 목록
* `scripts/rvc_server.py`: (신규) FastAPI 기반 RVC 음성 변환 서버
* `실행하기_RVC서버.bat`: (신규) RVC 서버 단독 실행 배치 스크립트
* `src/pages/api/tts.ts`: (수정) Edge-TTS + RVC 변환 연동 및 폴백 로직 추가
* `실행하기_3D아바타.bat`: (수정) RVC 서버 자동 기동 검사 연동
* `실행하기_워크스페이스.bat`: (수정) RVC 서버 자동 기동 검사 연동
* `.gitignore`: (수정) `rmvpe.pt`, `.venv/`, `__pycache__/` 제외 룰 추가
* `docs/upgrade_plan_tts_agent.md`: 전체 업그레이드 기획 및 백로그 문서
* `session_handoff.md`: 현재 세션 인계 문서

---

## 3. 트러블슈팅 및 Gotchas (해결된 이슈들)
* **Python 3.14 / 3.12 빌드 이슈:** `pyworld` C++ 컴파일 실패 및 `faiss-cpu` 호환성 문제 ➡️ `cpython-3.11` 64-bit로 확정하여 사전 컴파일된 바이너리 휠로 해결.
* **numpy 2.x ABI 불일치:** `pyworld`에서 `ValueError: numpy.dtype size changed` 발생 ➡️ `numpy<2` (`numpy==1.26.4`) 고정으로 해결.
* **pkg_resources 누락:** setuptools 84에서 제거된 이슈 ➡️ `setuptools<70` (`69.5.1`)로 해결.
* **PyTorch CUDA 덮어쓰기:** pip 의존성 해결 시 CPU용 torch로 교체되는 현상 ➡️ `--extra-index-url https://download.pytorch.org/whl/cu124`로 `torch==2.6.0+cu124` 강제 고정.
* **GitHub 100MB 단일 파일 제한:** `rmvpe.pt`(173MB) 자동 다운로드 파일이 푸시를 막는 문제 ➡️ `.gitignore`에 등록하여 배제.

---

## 4. 🎯 다음 세션에서 바로 이어갈 To-Do (우선순위순)
1. [ ] **BG-1~3 (백그라운드 에이전트 기반 마련):**
   * Hermes 게이트웨이 `/v1/runs` 요청/응답 바디 스키마 실측 확인
   * 백그라운드 전용 `worker` 프로필 생성 (`%LOCALAPPDATA%\hermes\profiles\worker\config.yaml`)
   * `zena` 프로필에 `delegation` 툴셋 추가하여 백그라운드 작업 위임 가능하게 설정
2. [ ] **BG-4~9 (Next.js JobManager & 알림 UI):**
   * Next.js에 비동기 작업 관리자(JobManager) 구현 및 잡 상태 폴링/저장
   * 작업 완료 시 제나가 음성 및 아바타 제스처로 결과를 보고하는 인터랙션 연결
3. [ ] **VRAM-1 (LLM 구동 최적화):**
   * Gemma 26B-A4B MoE 전문가 CPU 오프로드 실측 및 tok/s 측정

---

## 5. 실행 환경 및 명령어 참고
* **워크스페이스:** `d:\GitHub\Hermes_Zena` (상대경로 준수)
* **RVC 서버 헬스체크:** `Invoke-RestMethod -Uri "http://127.0.0.1:8002/health"`
* **TTS API 직접 테스트:** `fetch('http://localhost:3000/api/tts', { method: 'POST', body: JSON.stringify({ message: "테스트" }) })`
* **개발 서버:** `npm run dev` (Next.js 13.2.4, :3000)
* **데스크탑 아바타 실행:** `실행하기_3D아바타.bat` (RVC 서버 미구동 시 자동 백그라운드 기동)
* **Hermes 게이트웨이:** `http://localhost:8643/p/zena/v1` (API 키 `zena-local-api-key-2026`)
