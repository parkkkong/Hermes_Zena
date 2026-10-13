# 📋 Session Handoff Document

- **세션 일시:** 2026-10-14 01:25 (KST)
- **프로젝트:** Hermes_Zena (`d:\GitHub\Hermes_Zena`)
- **작성 에이전트:** 제나 (ZENA / INTP 공대언니)

> 📖 **상세 분석·결정 근거·전체 백로그는 [`docs/upgrade_plan_tts_agent.md`](docs/upgrade_plan_tts_agent.md) 참조.**

---

## 1. 완료된 주요 작업 & 핵심 성과
* [x] **아이유 RVC v2 모델 (`IUs_KLM.pth` + `IUs_KLM.index`) 환경 격리 구축:**
  * 기존 Python/uv 환경과 충돌 방지를 위해 `cpython-3.11` 64-bit 기반 워크스페이스 로컬 `.venv` 생성
  * PyTorch CUDA 12.4 (`torch==2.6.0+cu124`), C ABI 호환을 위한 `numpy<2` 및 `setuptools<70` 고정
  * 고속 RVC 추론 라이브러리(`infer_rvc_python` + `RMVPE+` 피치 엔진) 연동 완료
* [x] **초경량 RVC 로컬 변환 서비스 (`scripts/rvc_server.py`):**
  * FastAPI 기반 포트 8002에 상주 (GPU 메모리 상주로 추론 딜레이 최소화)
  * `/health` 헬스체크 및 `/convert` 오디오 변환 엔드포인트 제공
  * 단독 인퍼런스 실측: 1~2초대 변환 완료 (VRAM < 1GB 점유)
* [x] **Next.js TTS 파이프라인 병합 (`src/pages/api/tts.ts`):**
  * `Edge-TTS (ko-KR-SunHi)` ➡️ `로컬 RVC 서버 (IU 변환)` ➡️ `data:audio/wav;base64,...` 반환
  * **무중단 Fallback 탑재:** RVC 서버 미구동/에러/타임아웃 시 즉시 원본 Edge-TTS(MP3)로 자동 폴백
  * 종단간(E2E) 테스트 완료: `/api/tts` 호출 시 정상적으로 변환된 WAV Base64 반환 및 Three.js 립싱크 호환 확인
* [x] **원클릭 실행 스크립트 정비:**
  * `실행하기_RVC서버.bat`: RVC 변환 서버 단독 기동
  * `실행하기_3D아바타.bat` & `실행하기_워크스페이스.bat`: RVC 서버(8002) 미구동 감지 시 백그라운드 자동 기동 연동

## 2. 변경/생성된 주요 파일 목록
* `scripts/rvc_server.py`: (신규) FastAPI 기반 RVC 음성 변환 서버
* `실행하기_RVC서버.bat`: (신규) RVC 서버 원클릭 실행 배치
* `src/pages/api/tts.ts`: (수정) Edge-TTS + RVC 변환 연동 및 폴백 로직 추가
* `실행하기_3D아바타.bat`: (수정) RVC 서버 자동 기동 검사 연동
* `실행하기_워크스페이스.bat`: (수정) RVC 서버 자동 기동 검사 연동
* `session_handoff.md`: (수정) 현재 문서

## 3. 트러블슈팅 및 Gotchas (해결된 이슈들)
* **Python 3.14 / 3.12 빌드 이슈:** `pyworld` C++ 컴파일 실패 및 `faiss-cpu` 호환성 문제 ➡️ `cpython-3.11` 64-bit로 확정하여 사전 컴파일된 휠로 즉시 해결.
* **numpy 2.x ABI 불일치:** `pyworld`에서 `ValueError: numpy.dtype size changed` 발생 ➡️ `numpy<2` (`numpy==1.26.4`)로 해결.
* **pkg_resources 누락:** setuptools 84에서 제거된 이슈 ➡️ `setuptools<70` (`69.5.1`)로 해결.
* **PyTorch CUDA 덮어쓰기:** pip 의존성 해결 시 CPU용 torch로 교체되는 현상 ➡️ `--extra-index-url https://download.pytorch.org/whl/cu124`로 `torch==2.6.0+cu124` 강제 고정.

## 4. 🎯 다음 To-Do
1. [ ] **BG-1~3:** Hermes `/v1/runs` 스키마 확인, `worker` 프로필 생성, zena에 delegation 추가
2. [ ] **BG-4~9:** Next.js JobManager 연동 및 백그라운드 작업 완료 알림 UI/음성 보고 구현
3. [ ] **VRAM-1:** Gemma 26B-A4B MoE CPU 오프로드 실측 및 최적화

## 5. 실행 환경 및 명령어 참고
* RVC 서버 상태 확인: `Invoke-RestMethod -Uri "http://127.0.0.1:8002/health"`
* TTS API 테스트: `fetch('http://localhost:3000/api/tts', { method: 'POST', ... })`
* 개발 서버: `npm run dev` (:3000)
* 아바타 실행: `실행하기_3D아바타.bat` (RVC 서버 자동 연동)
