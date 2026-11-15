# 📋 Session Handoff Document

- **세션 일시:** 2026-11-15 23:38:00
- **프로젝트:** Hermes_Zena (AI Agent Studio & Multi-Agent Spatial Workspace)
- **작성 에이전트:** 제나 (ZENA)
- **작업 브랜치:** `main` (`workspace_upgrade` Fast-forward 병합 완료)

---

## 1. 완료된 주요 작업 & 핵심 결정 사항

* [x] **DSH 3D 아바타 엔진 1:1 완전 이식 (`DshAvatarRuntime.ts`, `EmbeddedZenaAvatar.tsx`)**:
  - 기존 레거시 아키텍처 파편화로 발생하던 안구 소실(백안), 십자가(T-포즈) 깜빡임, 표정 전환 시 버텍스 찢어짐 결함을 해결하기 위해 수백 시간 검증된 DSH(DeepSeek Harness) 3D 렌더러 파이프라인(Spring 물리 시선 추적, 모프 보간 댐퍼, 21개 한글 중성 립싱크)을 순수 모듈로 통째로 이식.
  - 기본 풀스크린 아바타 모드(`src/pages/index.tsx`)는 단 1줄의 영향도 없이 100% 안전 보존.
* [x] **우측 모서리 밀착 배치 및 채팅 겹침 완전 해소**:
  - 카메라 X-오프셋(`camOffsetX = 0.23m`) 및 320x320 캔버스 확장으로 아바타를 화면 맨 우측 벽면(여백 20px 이내)에 바짝 밀착시켜 중앙 740px 채팅 컨테이너의 사용자 말풍선과 1px도 겹치지 않도록 분리.
  - `ChatTimeline.tsx`에 `pb-36` 스크롤 패딩을 적용하여 긴 대화 스크롤 시 마지막 메시지가 아바타 뒤에 파묻히지 않도록 조치.
* [x] **상단 네비게이션 바(`TopNavbar`) 3D 아바타 토글 스위처 일원화**:
  - 마우스 롤오버 시 거슬리던 `✕` 최소화 버튼을 완전히 제거하고, 상단 네비게이션 바 `[⚙️ 설정]` 버튼 바로 옆에 `[💎 3D 아바타]` / `[💤 3D 아바타]` 토글 스위처로 통합.
  - Three.js WebGL 컨텍스트 소멸을 방지하는 무손실 가시성 토글(`scale(0.85) opacity-0 visibility-hidden`) 구조를 적용하여 재오픈 시 0초 즉각 복구.
  - 상태는 `localStorage`(`zena_avatar_visible`)에 영구 동기화.
* [x] **자율 유휴 혼잣말 (Idle Smalltalk) 스케줄러 & 제스처 동기화 탑재**:
  - 20~40초 주기로 대화가 없을 때 성격(츤데레/귀요미/여왕님)에 맞춘 말풍선 및 립싱크 출력.
  - 대사 카테고리(`idle_sway`, `idle_tilt`, `idle_stretch`, `idle_jiggle`, `idle_wink`)에 맞춰 제스처 및 표정 자동 연동.
  - 텍스트 포맷터(`textFormatter.ts`)를 통한 `{name}이(가)` -> `제나가` 한국어 조사 자동 교정.
  - AI 스트리밍 중에는 혼잣말 타이머 30초 자동 연기 및 아바타 숨김 시 자동 정지.
* [x] **첫 시작 환영 인사(`wave`) 모션 머리 옆 살랑살랑 튜닝 & 원본 동기화**:
  - 팔 각도 상향(`rightUpperArm` -46°, `rightLowerArm` -104°)으로 손을 턱/쇄골이 아닌 정확히 머리·귀 옆 높이에 안착.
  - 손목 복합 오실레이션(`osc * 16.0°`, `oscSub * 11.0°`)으로 앙증맞게 살랑살랑 흔들리는 리듬감 구현 및 고개 갸우뚱(Roll 4.5°) + 눈웃음(0.90) 싱크.
  - 로컬 DSH 플러그인(`deepseek-harness-kr/lib/client.js`)과 원격 GitHub 저장소(`https://github.com/parkkkong/deepseek-harness-kr-3d.git`, 커밋 `d9bfc91`)까지 동일하게 완벽 동기화 완료.
* [x] **Git 브랜치 정리 및 `main` Fast-forward 병합**:
  - `workspace_upgrade` 피처 브랜치의 모든 성과를 `main` 브랜치에 충돌 없이 완벽 머지.

---

## 2. 변경/생성된 주요 파일 목록

* `src/features/dshAvatar/DshAvatarRuntime.ts`: DSH 1:1 Three.js+VRM 런타임, 스프링 시선 추적, 모프 댐퍼, 터치 레이캐스팅, 유휴 스몰톡 타이머, 살랑살랑 손인사.
* `src/components/workspace/EmbeddedZenaAvatar.tsx`: 워크스페이스 상주 DSH 아바타 컨테이너, 반응형 가시성 및 스트리밍 연동.
* `src/components/workspace/TopNavbar.tsx`: `[💎 3D 아바타]` 헤더 바 토글 스위처.
* `src/components/workspace/ChatTimeline.tsx`: 하단 스크롤 `pb-36` 여백 확보.
* `src/pages/chat.tsx`: 아바타 가시성 `localStorage` 동기화.
* `desktop-avatar/window-bounds.json`: 윈도우 바운드 캐시.
* `C:\Users\zenabyss\.dsh\profiles\desktop\node_modules\deepseek-harness-kr\lib\client.js`: DSH 원본 손인사 모션 동기화 (GitHub `deepseek-harness-kr-3d` 푸시 완료).

---

## 3. 트러블슈팅 및 주의사항 (Gotchas)

1. **아바타 렌더링 컨텍스트 보존**:
   - 아바타를 숨길 때 React 컴포넌트를 언마운트(`v-if` / `{isVisible && <Avatar />}`)하면 WebGL 컨텍스트와 VRM 인스턴스가 파괴되어 재오픈 시 화면이 먹통이 된다. 반드시 CSS 가시성(`visibility: hidden`, `opacity: 0`, `pointer-events: none`)으로 제어해야 한다.
2. **시선 추적 및 카메라 오프셋**:
   - 아바타를 화면 우측으로 밀착시키기 위해 캔버스를 이동하는 것보다 Three.js 카메라의 X 오프셋(`camOffsetX = 0.23m`)을 조절하는 것이 마우스 좌표와 시선 추적의 왜곡을 원천 차단한다.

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
