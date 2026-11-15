# 🎨 [작업 명세서] Hermes_Zena ↔ DeepSeek Harness 스타일 UI 개편 & 멀티미디어 아티팩트 뷰어 (`DSH_HERMES_UPGRADE_SPEC.md`)

- **작성일:** 2026-11-15
- **작성 에이전트:** 제나 (ZENA)
- **대상 워크스페이스:** `D:\GitHub\Hermes_Zena`
- **선행 조건:** [COMFY_MCP_SPEC.md](file:///D:/GitHub/zenos_b_setting/COMFY_MCP_SPEC.md) (`M1 ~ M4`) 완료 및 A컴 `Z:\output\{video,image,audio}` SMB 마운트 정상 동작
- **목표:**
  1. `Hermes_Zena`의 아티팩트 아카이브(`SidebarRail.tsx`)와 미리보기 창(`ArtifactCanvas.tsx`)을 **종류별(🎬 영상 / 🖼️ 그림 / 🎵 음악 / 💻 코드)**로 분류하고, `Z:\output` 실시간 스캔 + 인라인 재생/줌 + 원클릭 탐색기 열기를 탑재한다.
  2. `Hermes_Zena` 전체 UI/UX에 `DeepSeek Harness` (`deepseek-harness-kr`)의 **글래스모피즘 파스텔/다크 듀얼 테마, 라운드 플로팅 패널, 접이식 Tool Call 카드, 3D 아바타 추론 혼잣말(`#dsc-bubble.mutter`)**을 이식한다.
- **권장 실행 모델:** `Gemini 3.8 Flash (High)`

---

## ⚠️ 0. 참조 소스 및 작업 전 주의사항

- **DSH 테마/캐릭터 레퍼런스 원본 경로 (읽기 전용 참조)**:
  - `C:\Users\zenabyss\.dsh\profiles\desktop\node_modules\deepseek-harness-kr\assets\theme.css`
  - `C:\Users\zenabyss\.dsh\profiles\desktop\node_modules\deepseek-harness-kr\assets\character.css`
  - `D:\GitHub\Hermes_Zena\HERMES_ZENA_VRM_PORTING_GUIDE.md`
- **보안 주의**: `D:\GitHub\Hermes_Zena` 루트의 `google-tts-key.json`, `zena-hermes-*.json`, `.env.local`은 절대 Git 커밋/스테이징에 포함하지 않는다.
- **검증 기준**: 모든 코드 수정 완료 후 `D:\GitHub\Hermes_Zena`에서 `npx tsc --noEmit` 및 `npm run build`를 실행하여 에러 0건을 확인한다.

---

## 🏁 Milestone U1: 멀티미디어 아티팩트 스키마 확장 & `Z:\output` 실시간 스캐너 API

### U1.1 `src/types/workspace.ts` 스키마 확장
현재 `Artifact` 타입(`129~142행`)을 아래와 같이 확장한다:
```ts
export type ArtifactCategory = "video" | "image" | "audio" | "code";

export type Artifact = {
  id: string;
  title: string;
  type: "code" | "markdown" | "image" | "html" | "json" | "video" | "audio";
  category?: ArtifactCategory;
  language?: string;
  content: string; // code/markdown은 본문 텍스트, media는 스트리밍 URL(/api/artifacts/stream?...)
  createdAt: string;
  metadata?: {
    filename?: string;
    description?: string;
    size?: string;
    smbPath?: string;      // 예: Z:\output\video\H3_vid_0001.mp4
    comfyViewUrl?: string; // 예: http://192.168.0.26:8188/view?...
    modelUsed?: string;    // 예: MiniMax-H3, MiniMax-H3-Image, ACE-Step
    prompt?: string;
    seed?: number;
    resolution?: string;
    duration?: string;
    [key: string]: any;
  };
};
```

### U1.2 신규 Next.js API 라우트 3종 구현 (`src/pages/api/artifacts/`)
1. **`src/pages/api/artifacts/media.ts` (`GET`)**:
   - `process.env.COMFY_OUTPUT_DIR || "Z:\\output"` (fallback: `"\\\\192.168.0.26\\comfy\\output"`) 경로의 `video/`, `image/`, `audio/` 하위 폴더를 재귀 스캔.
   - 지원 확장자 매핑:
     - `video`: `.mp4`, `.webm`, `.mov`
     - `image`: `.png`, `.jpg`, `.jpeg`, `.webp`
     - `audio`: `.wav`, `.mp3`, `.flac`, `.ogg`
   - B컴이 꺼져 있거나 SMB 미연결 시에도 500 에러 대신 빈 배열(`{ available: false, artifacts: [] }`)을 안전하게 반환.
   - 수정 시각(`mtimeMs`) 내림차순 정렬 후 `Artifact[]` 형태로 반환.
2. **`src/pages/api/artifacts/stream.ts` (`GET ?path=...`)**:
   - 경로 탐색 공격(Path Traversal) 방지를 위해 `path.resolve()`로 `COMFY_OUTPUT_DIR` 하위 파일인지 검증.
   - `<video>` / `<audio>` 탐색(Scrubbing)이 매끄럽게 동작하도록 **`Range` HTTP 헤더(`206 Partial Content`, `Content-Range`, `Accept-Ranges: bytes`)** 를 반드시 구현한다.
   - MIME 타입 매핑(`video/mp4`, `image/png`, `audio/mpeg`, `audio/wav` 등).
3. **`src/pages/api/artifacts/open-folder.ts` (`POST { smbPath }`)**:
   - 검증된 `Z:\output\...` 파일 경로를 받아 Node.js `child_process.spawn("explorer.exe", ["/select," + resolvedPath])` 실행하여 Windows 탐색기에서 해당 파일을 즉시 하이라이트해 준다.

### U1.3 U1 통과 조건 (Verification)
- `GET http://localhost:3000/api/artifacts/media` 호출 시 `Z:\output` 파일 목록이 `Artifact[]` JSON으로 정상 반환될 것.
- `GET /api/artifacts/stream?path=...` 요청 시 `Accept-Ranges: bytes` 및 `206 Partial Content` 응답이 정상 동작할 것.

---

## 🏁 Milestone U2: 종류별 아티팩트 아카이브 (`SidebarRail.tsx`) & 멀티미디어 프리뷰어 (`ArtifactCanvas.tsx`)

### U2.1 `src/components/workspace/SidebarRail.tsx` (아티팩트 탭 `650~709행` 개편)
1. **카테고리 필터 바 추가**:
   - 탭 헤더 하단에 5개 필터 칩 배치:
     `전체` · `🎬 영상` · `🖼️ 그림` · `🎵 음악` · `💻 코드`
   - 각 칩 우측에 해당 카테고리 개수 배지 표시.
2. **미디어 아카이브 목록 병합 & 새로고침**:
   - `artifacts` 탭 진입 시(또는 `[🔄 새로고침]` 버튼 클릭 시) `/api/artifacts/media`를 조회하여 세션 내 코드/문서 아티팩트와 병합 표시.
   - 이미지 카드는 경량 썸네일 미리보기, 영상/음악 카드는 아이콘(`🎬`/`🎵`) + 사용 모델 배지(`MiniMax-H3`) + 파일 크기 + 생성 시각 표시.

### U2.2 `src/components/workspace/ArtifactCanvas.tsx` 멀티미디어 렌더러 탑재
1. **타입별 전용 플레이어 분기**:
   - `artifact.type === "video"`: `<video key={artifact.id} src={artifact.content} controls autoPlay loop playsInline className="max-w-full max-h-[75vh] rounded-xl shadow-2xl border border-white/10" />`
   - `artifact.type === "audio"`: 앨범 아트/오디오 비주얼 카드 + `<audio key={artifact.id} src={artifact.content} controls autoPlay className="w-full max-w-md" />` + 스타일 태그/가사 미리보기 패널.
   - `artifact.type === "image"`: 클릭 시 확대/원본 보기 토글이 가능한 이미지 뷰어.
2. **상단 액션 바 확장**:
   - `artifact.metadata?.smbPath`가 존재할 경우 **`[📂 Z: 폴더 열기]`** 버튼 노출 → 클릭 시 `POST /api/artifacts/open-folder` 호출.
3. **하단 메타데이터 패널**:
   - `modelUsed`, `resolution`, `duration`, `seed`, `smbPath` 및 사용된 프롬프트 요약 표시.

### U2.3 생성 완료 시 자동 팝업 연동 (`src/pages/chat.tsx`)
- 채팅 응답 내 MCP 도구 호출(`generate_video_minimax`, `generate_image_minimax`, `generate_music`, `run_custom_workflow`) 결과에 출력 파일 경로(`Z:\output\...`)가 감지되거나 사용자가 아티팩트 탭에서 새로고침 시, `/api/artifacts/media`를 자동 리페치하고 가장 최신 생성 결과물을 `ARTIFACT_OPEN` 이벤트로 우측 `ArtifactCanvas`에 자동 오픈한다.

---

## 🏁 Milestone U3: DeepSeek Harness (`deepseek-harness-kr`) 글래스모피즘 테마 & 레이아웃 이식

### U3.1 디자인 토큰 추출 및 이식 (`src/styles/globals.css`, `src/utils/themeSettings.ts`)
`deepseek-harness-kr/assets/theme.css`의 핵심 토큰을 `Hermes_Zena` CSS 변수 시스템에 통합한다:
1. **핵심 컬러 & 라운드 토큰**:
   - `--dsc-blue: #5f7cf5`, `--dsc-blue-soft: #8fa6ff`, `--dsc-pink: #ff8fbd`
   - 패널/카드 라운드: `16px` ~ `24px` (`--dsw-radius-lg: 20px`, `--dsw-radius-panel: 30px`)
   - 반투명 글래스 베일(`backdrop-filter: blur(16px)`):
     - **라이트 파스텔 모드**: `linear-gradient(160deg, #f6f8ff 0%, #eaf0ff 55%, #fbefff 100%)`, 레이어 `#ffffffb8` / `#ffffffd9`
     - **다크 글래스 모드 (`data-theme="dsh-dark"`)**: `linear-gradient(160deg, #0d0f13 0%, #12151d 55%, #17131f 100%)`, 레이어 `#232529e0` / `#26282df0`
2. **라이트/다크 테마 토글**:
   - `GlobalSettingsModal.tsx` 및 `TopNavbar.tsx`에 **`DSH 파스텔` / `DSH 다크` / `기존 제나 다크`** 테마 프리셋 스위처 추가 (`themeSettings.ts` 영구 저장).
3. **컴포넌트별 DSH 스타일링 적용**:
   - **입력창 (`messageInputContainer.tsx`)**: DSH `.dsc-composer` 스타일(파랑→분홍 그라데이션 보더 + 부드러운 외곽 글로우) 및 `.dsc-send` 그라데이션 전송 버튼 적용.
   - **내 말풍선 (`ChatTimeline.tsx`)**: 라이트 모드 `#e3eaffeb → #ffe9f3eb` / 다크 모드 `#2b3560eb → #43263aeb` 그라데이션 말풍선 적용.
   - **사이드바 레일 & 카드 (`SidebarRail.tsx`)**: 딱딱한 직각 보더를 걷어내고 `rounded-2xl`, 반투명 글래스 배경, 활성 카드 블루/핑크 액센트 적용.
   - **우측 슬라이딩 아티팩트 드로어**: 평소에는 깔끔한 2단(사이드바 + 채팅)을 유지하고, 아티팩트가 열릴 때만 우측 글래스 패널이 부드럽게 슬라이드인되도록 개선.

---

## 🏁 Milestone U4: DSH 스타일 접이식 Tool Call 카드 & 3D 아바타 추론 혼잣말 (`#dsc-bubble.mutter`)

### U4.1 채팅창 내 DSH 스타일 도구 실행 카드 (`ChatTimeline.tsx`)
- `Hermes Gateway`가 `zenos-comfy` MCP 도구를 호출할 때, 원시 JSON 덤프 대신 DSH 스타일의 **접이식 상태 배지 카드**로 렌더링:
  - 진행 중: `⚡ B컴 RTX 5090 깨우는 중 → MiniMax-H3 영상 렌더링...` (애니메이션 펄스)
  - 완료: `✅ 생성 완료: H3_vid_0042.mp4 (클릭하여 미리보기)`

### U4.2 3D 아바타 창(`desktop-avatar`) 추론 혼잣말 말풍선 이식
- 참조: `deepseek-harness-kr/assets/character.css` (`#dsc-bubble.mutter`) 및 `HERMES_ZENA_VRM_PORTING_GUIDE.md`
- 2D 워크스페이스(`chat.tsx`)에서 MCP 도구가 실행 중일 때 `BroadcastChannel` (`ZenaBusEvent`)로 `TOOL_STATUS` 이벤트를 브로드캐스트한다.
- 3D 아바타 윈도우는 도구 실행 중 점선 테두리 + 이탤릭 스타일의 추론 혼잣말 말풍선(`.mutter`, 예: *"잠깐만, B컴 5090 깨워서 MiniMax-H3 돌리고 있어..."*)을 띄우고, 완료 시 일반 말풍선과 함께 VRM 표정(`happy`)을 전환한다.

---

## ✅ 최종 검증 체크리스트 (`D:\GitHub\Hermes_Zena`)

1. `npx tsc --noEmit` — TypeScript 타입 오류 0건 확인.
2. `npm run build` — Next.js 프로덕션 빌드 성공 확인.
3. 브라우저(`http://localhost:3000/chat`) 실사 테스트:
   - [ ] 아티팩트 탭 `[🎬 영상]`, `[🖼️ 그림]`, `[🎵 음악]`, `[💻 코드]` 필터 정상 동작
   - [ ] `Z:\output\video\*.mp4` 클릭 시 `ArtifactCanvas` 내 스테레오 오디오 포함 비디오 재생 & `[📂 Z: 폴더 열기]` 동작
   - [ ] DSH 파스텔 / 다크 테마 토글 및 `.dsc-composer` 입력창 UI 렌더링 정상
   - [ ] 제나에게 자연어로 영상/그림 요청 → 도구 카드 표시 → 완료 후 자동 아티팩트 팝업 확인

