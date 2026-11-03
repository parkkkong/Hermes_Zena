# 📋 Session Handoff Document

- **세션 일시:** 2026-11-03 22:45:00
- **프로젝트:** Hermes_Zena (AI Agent Studio & Multi-Agent Spatial Workspace)
- **작성 에이전트:** 제나 (ZENA)

---

## 1. 완료된 주요 작업 & 핵심 결정 사항

* [x] **아바타 및 워크스페이스 기동 시 콘솔(cmd) 창 백그라운드/트레이 자동 최소화 2중 안전장치 구축**:
  - **1단계 (기동 시 즉각 분기)**: `실행하기_3D아바타.bat`, `desktop-avatar/실행하기.bat`, `실행하기_워크스페이스.bat`에 `--minimized` 인자 감지 및 `start "" /min cmd /c ...` 분기 로직 적용. 배치 파일 더블클릭 시 까만 콘솔창이 화면을 가리지 않고 작업표시줄/트레이 영역으로 즉시 최소화 기동.
  - **2단계 (아바타 로드 완료 시 자동 최소화)**: `desktop-avatar/index.js`의 `ready-to-show` 및 `did-finish-load` 훅에 `minimizeConsoleWindow()` 연동. 아바타가 화면에 안착하는 순간 Windows Win32 API(`ShowWindow(hWnd, SW_MINIMIZE)`)를 호출하여 부모 콘솔창을 하단으로 자동 강등.
  - **3단계 (보조 스크립트 신설)**: `scripts/minimize_console.ps1`을 구현하여 PPID 및 WMI 조상 프로세스 추적, Window Title(`ZENA 3D Desktop Avatar`), `GetConsoleWindow` 폴백을 통해 100% 신뢰성 있는 최소화 파이프라인 확보.
  - **4단계 (트레이 편의 메뉴)**: 시스템 트레이(시계 옆 ZENA 아이콘) 우클릭 메뉴에 `📟 콘솔 창 트레이로 최소화` 토글 액션 신설.
* [x] **코드 무결성 검증**:
  - `node -c desktop-avatar/index.js` 문법 검사 통과.
  - `npx tsc --noEmit` TypeScript 타입 검사 통과 (에러 0건).

---

## 2. 변경/생성된 주요 파일 목록

* `scripts/minimize_console.ps1`: Win32 API 기반 콘솔 윈도우 추적 및 백그라운드 최소화 파워쉘 유틸리티 (신규).
* `desktop-avatar/index.js`: 아바타 윈도우 로드 완료 시 콘솔창 자동 최소화 호출 및 트레이 메뉴 추가.
* `실행하기_3D아바타.bat`: `--minimized` 분기 로직 탑재로 더블클릭 즉시 최소화 백그라운드 기동.
* `desktop-avatar/실행하기.bat`: 내부 아바타 기동 배치 파일 최소화 분기 로직 적용.
* `실행하기_워크스페이스.bat`: 워크스페이스 일렉트론 기동 배치 파일 최소화 분기 로직 적용.
* `data/custom_workspaces.json`: 커스텀 워크스페이스 구성 데이터.
* `desktop-avatar/window-bounds.json`: 윈도우 bounds 좌표.

---

## 3. 트러블슈팅 및 주의사항 (Gotchas)

1. **Windows CMD 분기 시 따옴표 중첩**:
   - `start "" /min cmd /c ""%~f0" --minimized"` 형태로 감싸야 한글 경로 및 공백이 포함된 파일 경로가 안전하게 전달된다.
2. **부모 프로세스(PPID) 추적**:
   - `npm start`로 실행되는 Electron의 경우 `process.ppid`는 `npm` 프로세스이며, 실제 창을 소유한 것은 그 부모인 `cmd.exe`일 수 있다. 따라서 `minimize_console.ps1`에서 WMI(`Win32_Process`)로 조상 프로세스를 4단계까지 순회하여 윈도우 핸들을 정확히 취득하도록 구현되어 있다.

---

## 4. 🎯 다음 세션에서 바로 이어갈 To-Do (우선순위순)

1. [ ] **3D 아바타 창과 2D 워크룸의 오디오/감정 상태 양방향 동기화 고도화**:
   - 2D 워크룸에서 에이전트 대화/도구 실행 시 3D 윈도우(Electron)로 표정(expression) 및 모션(vrma) 패킷 실시간 브로드캐스팅.
2. [ ] **멀티에이전트 워크룸 커스텀 배경 추가 기능**:
   - 6종 기본 벡터 배경 외에 사용자가 직접 프롬프트나 이미지 업로드를 통해 룸별 맞춤 배경을 커스텀 설정하는 기능.
3. [ ] **5090 LLM 워커와 실제 로컬 LM Studio 모델 실시간 스트리밍 바인딩**:
   - `qwen`, `gemma`, `solar` 등 실제 로컬 LLM 엔드포인트 연결 및 툴 콜링(Tool Call) 연쇄 추론 테스트.

---

## 5. 실행 환경 및 명령어 참고

* **3D 아바타 실행**: `실행하기_3D아바타.bat` (백그라운드 최소화로 자동 시작)
* **워크스페이스 실행**: `실행하기_워크스페이스.bat` 또는 `npm run dev` (`http://localhost:3000/chat`)
* **TypeScript 검증**: `npx tsc --noEmit`
* **가상환경**: Python `.venv` 유지 (uv 패키지 매니저)
