# 📋 Session Handoff Document

- **세션 일시:** 2026-11-09 22:36:30
- **프로젝트:** Hermes_Zena (AI Agent Studio & Multi-Agent Spatial Workspace)
- **작성 에이전트:** 제나 (ZENA)

---

## 1. 완료된 주요 작업 & 핵심 결정 사항

* [x] **`config.yaml` 중첩 모델 별칭(`model.aliases`) 파싱 버그 수정**:
  - `config.yaml`의 `model.aliases` 내부에 `deepseek:`처럼 하위 속성(`model`, `provider`, `base_url`, `api_key`)을 가진 중첩 블록이 있을 때, 기존 파서가 하위 속성들을 개별 별칭(`model`, `provider`, `base_url`, `api_key`)으로 오인해 드롭다운에 노출하던 문제를 해결.
  - `src/pages/api/models/index.ts`의 `parseModelAliasesFromConfig`에서 들여쓰기(indent) 깊이를 추적하여 중첩 객체는 하위 `model:` 값만 상위 별칭 키(`deepseek`)에 매핑하도록 개선.
  - `platforms.api_server.extra.model_routes` 섹션 파싱 지원 및 `🐋 deepseek (DeepSeek DeepSeek-V4-Flash)` 표시명 포맷팅 보강.
* [x] **LM Studio 유틸리티(`src/server/lmStudio.ts`) 설정 파서 동기화**:
  - `getModelTargetFromConfig`에서도 `model.aliases` 내부의 중첩 객체(`model`, `provider`)를 정확히 인식하도록 수정하고, `model_routes` 파싱 시 `provider` 값 앞쪽 따옴표(`"`)가 남던 버그 수정.
* [x] **DeepSeek (`DeepSeek-V4-Flash`) 엔드포인트 및 Hermes 로컬 게이트웨이 연동 검증**:
  - AMD TokenLab 엔드포인트(`https://api.tokenlab.amd.com/v1`) 직접 호출 및 Hermes 게이트웨이(`http://localhost:8643/p/zena/v1/chat/completions`) 경유 `model: "deepseek"` 호출 모두 `200 OK` 정상 응답 확인.
* [x] **제나(ZENA) 실행 시 Hermes 게이트웨이 자동 재실행 파이프라인 구축**:
  - `desktop-avatar/index.js`의 `killStaleProcesses()`에서 기존 포트 `8643` 점유 프로세스도 함께 종료하도록 추가하여, 앱 재실행 시 항상 최신 `config.yaml`이 반영되도록 개선.
  - `startHermes()`에서 `active_profile`(`zena`)이나 `HERMES_PROFILE` 환경변수에 의해 게이트웨이 기동이 거부(`Profile 'zena' does not get a gateway of its own`)되지 않도록, 루트 `HERMES_HOME`과 `HERMES_SUPERVISED_CHILD=1`, `--replace` 플래그를 사용해 호스트 멀티플렉서 게이트웨이를 클린 기동하도록 수정.
  - `실행하기_3D아바타.bat` 및 `실행하기_워크스페이스.bat`의 게이트웨이 기동 로직 정리.

---

## 2. 변경/생성된 주요 파일 목록

* `src/pages/api/models/index.ts`: `config.yaml` 중첩 `model.aliases` 및 `model_routes` 파서 개선, `deepseek` 기본 별칭 화이트리스트/폴백 추가.
* `src/server/lmStudio.ts`: `getModelTargetFromConfig` 중첩 별칭 파싱 및 `provider` 따옴표 제거 버그 수정.
* `desktop-avatar/index.js`: 앱 시작 시 포트 `8643` 기존 게이트웨이 프로세스 정리 및 루트 멀티플렉서 게이트웨이 자동 재기동 구현.
* `실행하기_3D아바타.bat`: Electron 부트스트랩과 중복되는 게이트웨이 실행 구문 정리.
* `실행하기_워크스페이스.bat`: 단독 실행 시 기존 `8643` 포트 게이트웨이 종료 후 `Hermes_Gateway.cmd`로 재시작하도록 개선.
* `desktop-avatar/window-bounds.json`: 창 위치/크기 상태 갱신.

---

## 3. 트러블슈팅 및 주의사항 (Gotchas)

1. **Hermes 멀티플렉서 게이트웨이 프로필 제약**:
   - Hermes는 호스트당 단 하나의 멀티플렉서 게이트웨이만 허용하며, `active_profile`이 `zena`이거나 `HERMES_PROFILE=zena`인 상태에서 일반 `hermes gateway run`을 실행하면 `Profile 'zena' does not get a gateway of its own` 에러(종료 코드 78)로 실행이 거부된다.
   - 따라서 게이트웨이를 기동할 때는 반드시 `HERMES_HOME`을 루트(`%LOCALAPPDATA%\hermes`)로 지정하고 `HERMES_PROFILE`을 제거한 뒤 `HERMES_SUPERVISED_CHILD=1` 환경변수와 함께 실행해야 `default` 호스트 멀티플렉서로서 `/p/zena/v1` 라우트를 정상 서빙한다.
2. **YAML 별칭 작성 형식 호환성**:
   - `model.aliases` 아래에는 단일 문자열(`solar: openrouter/upstage/solar-mini4`)과 중첩 객체(`deepseek:\n model: ...`) 형식이 혼재할 수 있으므로 파서에서 항상 두 형식을 모두 지원해야 한다.

---

## 4. 🎯 다음 세션에서 바로 이어갈 To-Do (우선순위순)

1. [ ] **3D 아바타 창과 2D 워크룸의 오디오/감정 상태 양방향 동기화 고도화**:
   - 2D 워크룸에서 에이전트 대화/도구 실행 시 3D 윈도우(Electron)로 표정(expression) 및 모션(vrma) 패킷 실시간 브로드캐스팅.
2. [ ] **멀티에이전트 워크룸 커스텀 배경 추가 기능**:
   - 6종 기본 벡터 배경 외에 사용자가 직접 프롬프트나 이미지 업로드를 통해 룸별 맞춤 배경을 커스텀 설정하는 기능.
3. [ ] **로컬 LM Studio 및 외부 API 모델(Solar, DeepSeek 등) 전환 시 상태 피드백 UI 다듬기**:
   - 모델 전환 시 외부 API 모델과 로컬 VRAM 모델 간의 로딩/워밍업 안내 메시지 차별화 점검.

---

## 5. 실행 환경 및 명령어 참고

* **3D 아바타 실행**: `실행하기_3D아바타.bat` (기존 게이트웨이 자동 재시작 + 백그라운드 최소화 기동)
* **워크스페이스 실행**: `실행하기_워크스페이스.bat` 또는 `npm run dev` (`http://localhost:3000/chat`)
* **TypeScript 검증**: `npx tsc --noEmit`
* **가상환경**: Python `.venv` 유지 (uv 패키지 매니저)
