# HERMES ZENA 3D VRM 역이식(Backport) 기술 가이드

본 문서는 `deepseek-harness-kr` 플러그인에서 `rachel_lawford.vrm` (아바타 기본명: **ZENA**) 기반으로 구현·검증된 **3D VRM 프로시저럴 모션, 3종 성격/말투 모드, 의상/소품/카메라 제어, 3D 본 투영 터치 판정 및 산책 보행 시스템**을 원본 **HERMES ZENA** 프로젝트의 3D VRM 렌더러에 역으로 이식하기 위한 상세 설계 및 코드 레퍼런스 문서입니다.

---

## 1. 아키텍처 개요 (핵심 포인트)

| 기능 영역 | 구현 핵심 메커니즘 |
| :--- | :--- |
| **아바타 이름 & 한국어 조사 포매터** | 기본값 `ZENA`, 설정에서 동적 변경 가능. 종성(받침) 유무 및 영문/숫자 발음 규칙(`l, m, n, r, 0, 1, 3, 6, 7, 8`)을 판별해 `{name}이(가)`, `{name}은(는)`, `{name}이랑(랑)`, `{name}이에요(예요)` 자동 치환 |
| **3가지 성격·말투 모드 (`speechStyle`) & 한·영 이중 언어** | `cute` (귀요미 / Sweet & Bubbly), `tsundere` (츤데레 / Feisty & Snarky), `queen` (광녀/여왕님 / Sassy Boss) 3종 대사 은행 분리 + **한국어/영어(아메리칸 스타일 로컬라이징)** 이중 언어 자동 감지 + Fisher-Yates 셔플 덱으로 중복 없는 랜덤 대사 출력 + 모드별 전용 자세·표정·동작 풀 연동 |
| **대기(Idle) 모션 & 립싱크** | 기본 `idle_loop.vrma` 위에 절차적(Procedural) 본 회전(`restQuats`, `tPoseQuats`) 합성. 한글 중성 21개 모음 분석(`JUNG`) 기반 실시간 입모양(`Fcl_MTH_A/I/U/E/O`) 립싱크 |
| **손목 꼬임 없는 손 흔들기 (`wave`)** | 외회전(Twist)을 손목(`rightHand`) 단독이 아닌 아래팔(`rightLowerArm: -42°`)과 손목(`rightHand: -26°`)에 분산하고, 위팔(`rightUpperArm`)을 살짝 뒤로 물려 원근 대왕손 현상 및 손목 찌그러짐 해결 |
| **발 고정 제로투 댄스 (`zeroTwo`)** | 팔은 VRMA 기본 자세 유지(어깨 탈골 방지), 골반 수평 이동(`ztHipX`)에 따른 역기구학 각도(`ikLegRollDeg = asin(ztHipX / legLength)`)를 허벅지(`UpperLeg`)에 역보상하여 두 발을 바닥에 고정 |
| **3D 산책 보행 (`walk`)** | 이동 방향(측면 `-78°`, `vrm.scene.rotation.y = -1.36`)으로 몸 전체를 돌리고 허벅지·무릎·발목·양팔 교차 스윙으로 실제 걸어서 퇴장/입장 |
| **VRM 의상·헤어·소품·카메라 제어** | 단일 Merged SkinnedMesh 내 서브 머티리얼(`mat.visible`) 개별 토글(피부 소실 방지), MToon `color` / `shadeColorFactor` 실시간 보간, `head` 본 부착 3D 엔젤 헤일로, 3단계 카메라 구도 Lerp |
| **목·머리 Slerp 댐퍼 & 표정 모프 연속 보간** | 대사 음절 킥(`nodKick`), 시선 전환(`lookAt`), 고주파 제스처에 의한 목/얼굴 프레임 끊김 방지를 위해 목·머리 쿼터니언 Slerp 댐퍼(`dt * 22`) 및 BlendShape 표정 모프 댐퍼(`applySmoothMorphs`, `dt * 28`) 적용 |

---

## 2. 아바타 이름 동적 반영 & 한국어 조사 자동 포매터

사용자가 아바타 이름을 `ZENA`, `제나`, `레이첼` 등 무엇으로 바꾸더라도 모든 대사가 어색함 없이 출력되도록 `{name}` 플레이스홀더와 조사 치환기를 `say()` 함수 초입에 배치합니다.

```javascript
const DEFAULT_AVATAR_NAME = 'ZENA';

const getAvatarName = () => {
  const raw = window.__zenaConfig?.avatarName;
  return (typeof raw === "string" && raw.trim()) ? raw.trim() : DEFAULT_AVATAR_NAME;
};

// 한글 받침(종성) 및 영문/숫자 끝글자 발음 기준 받침 유무 판별
const hasFinalJongseong = (str) => {
  const s = String(str || "").trim();
  if (!s) return false;
  const last = s.charCodeAt(s.length - 1);
  if (last >= 0xac00 && last <= 0xd7a3) return (last - 0xac00) % 28 !== 0;
  const ch = s[s.length - 1].toLowerCase();
  return "lmnr013678".includes(ch); // ZENA -> 'a' (받침 없음 -> '예요', '가', '는', '랑')
};

const formatAvatarText = (rawText) => {
  if (!rawText) return "";
  const nm = getAvatarName();
  const batchim = hasFinalJongseong(nm);
  return String(rawText)
    .replace(/\{name\}이\(가\)/g, nm + (batchim ? "이" : "가"))
    .replace(/\{name\}은\(는\)/g, nm + (batchim ? "은" : "는"))
    .replace(/\{name\}이랑\(랑\)/g, nm + (batchim ? "이랑" : "랑"))
    .replace(/\{name\}이에요\(예요\)/g, nm + (batchim ? "이에요" : "예요"))
    .replace(/\{name\}/g, nm);
};
```

---

## 3. 3가지 성격·말투 모드 (`cute` / `tsundere` / `queen`) 시스템

### 3.1 모드 정의 및 설정 스키마
```javascript
const DEFAULT_SPEECH_STYLE = 'cute';
const SPEECH_STYLES = [
  ['cute', '귀요미 모드 (애교 가득 · 심쿵 큐트)', '포즈에 어울리는 애교 섞인 사랑스럽고 심쿵한 말투'],
  ['tsundere', '츤데레 모드 (툴툴대면서도 은근히 챙겨주는 매력)', '겉으론 툴툴거리지만 주인님한테 관심 많고 세심하게 챙겨주는 말투'],
  ['queen', '광녀 모드 (쿨·시크 · 무뚝뚝한 반말)', '웃음기 없이 차분하고 무뚝뚝한 반말로 시크하게 툭툭 내뱉는 말투'],
];

const getSpeechStyle = () => {
  const s = window.__zenaConfig?.speechStyle;
  return (s === "tsundere" || s === "queen") ? s : "cute";
};
```

### 3.2 광녀 모드(`queen`) 전용 시크 자세·내리깔아 보는 시선·표정 억제
광녀 모드는 단순히 대사만 반말로 바뀌는 것이 아니라, **VRM의 고개 각도·시선(LookAt)·BlendShape·유휴 모션 풀**이 함께 바뀝니다.

1. **턱 치켜들기 & 상체 뒤로 젖히기 (`pose` 목표값 변경)**
   ```javascript
   const isQueenMode = getSpeechStyle() === "queen";
   const goal = {
     lean: isQueenMode ? 2.5 : 0,    // 상체를 살짝 뒤로 젖힘
     headZ: isQueenMode ? -2.5 : 0,  // 고개를 시크하게 살짝 듦
     headY: isQueenMode ? 5.5 : 0,   // 턱을 위로 치켜듦 (위에서 아래로 내려다보는 각도)
     bodyY: 0,
   };
   ```
2. **눈동자 내리깔기 (`LookAt` 하향 보정)**
   ```javascript
   const queenEyeDown = isQueenMode && mood === "idle" ? -0.11 : 0;
   const eyeY = clamp(((ey.x - hy.x) * 0.9 + hy.x * 0.2) * 0.6 + lookOffsetY + queenEyeDown, -0.32, 0.32);
   lookAtTarget.position.set(eyeX * 2.2, eyeY * 1.8, 0);
   ```
3. **웃음기/홍조 완전 제거 & 반눈(Half-lid) + 차가운 눈매 유지**
   ```javascript
   if (isQueenMode) {
     smile *= 0.08;        // 모션 중 자동 추가되는 웃음 억제
     eyeSmileAdd = 0;      // 눈웃음 제거
     extraBlush = 0;       // 자동 홍조 제거
     eyeClose *= 0.15;
     surprisedAdd *= 0.25;
   }
   const baseSmile = (mood === "sad" ? 0 : mood === "wait" ? 0.15 : isQueenMode ? 0.02 : 0.38) * (1 - sk);
   const eSmile = clamp((mood === "sad" ? 0 : isQueenMode ? 0 : 0.14) + smile * 0.35 + eyeSmileAdd, 0, 1);

   // 눈꺼풀을 반쯤 내리깐 시크한 반눈(見下し)과 찌푸린 눈매
   const queenHalfLid = isQueenMode && mood === "idle" ? 0.22 * (1 - joyEye) * (1 - surprisedAdd) : 0;
   addM("Fcl_EYE_Close", clamp(blinkClose * (1 - joyEye) + queenHalfLid, 0, 1));
   if (isQueenMode && mood === "idle") {
     addM("Fcl_EYE_Angry", 0.38 * (1 - joyEye));
     addM("Fcl_BRW_Angry", 0.32 * (1 - joyEye));
     addM("Fcl_MTH_Small", 0.35 * (1 - openNow));
   }
   ```
4. **방방 뛰는 애교 동작 제외 → 시크한 동작 위주 편성**
   ```javascript
   // 광녀 모드일 때는 애교 윙크(winkPose), 볼 감싸기(shyCheek), 제로투(zeroTwo)를 빼고 도도한 동작만 선택
   const pick = isQueenMode
     ? (r < 0.28 ? "tilt" : r < 0.56 ? "sexySway" : r < 0.80 ? "jiggle" : r < 0.92 ? "lookAround" : "stretch")
     : (r < 0.16 ? "lookAround" : r < 0.32 ? "winkPose" : r < 0.48 ? "shyCheek" : r < 0.62 ? "stretch" : r < 0.72 ? "tilt" : r < 0.82 ? "jiggle" : r < 0.92 ? "sexySway" : "zeroTwo");
   ```

---

## 4. 중복 없는 셔플 대사 엔진 & 3종 모드 전체 대사 은행

### 4.1 Fisher-Yates 셔플 덱 (`speak`) + 표정 태그 파서
대사 앞머리에 `[하트, 홍조]`, `[어두운, 얄미운]` 같은 태그를 적으면 해당 VRM 표정(`heart`, `blush`, `dark`, `smug`, `squint`, `sweat`, `tears`)을 자동으로 발동시키며, 같은 동작이 연속으로 나와도 직전 대사와 절대 겹치지 않게 순환합니다.

```javascript
const EXP_NAME = {
  "홍조": "blush", "><": "squint", "하트": "heart",
  "얄미운": "smug", "식은땀": "sweat", "어두운": "dark", "눈물": "tears"
};
const lineDeck = {};

const speak = (key, ms = 3500) => {
  const style = getSpeechStyle();
  const bank = style === "queen" ? LINES_QUEEN : style === "tsundere" ? LINES_TSUNDERE : LINES_CUTE;
  const list = bank[key] || LINES_CUTE[key];
  if (!list || !list.length) return;
  const deckKey = style + ":" + key;
  if (!lineDeck[deckKey] || lineDeck[deckKey].length === 0) {
    const order = list.map((_, idx) => idx);
    for (let j = order.length - 1; j > 0; j--) {
      const r = Math.floor(Math.random() * (j + 1));
      [order[j], order[r]] = [order[r], order[j]];
    }
    if (order.length > 1 && order[order.length - 1] === lineDeck[deckKey + "_last"]) {
      [order[0], order[order.length - 1]] = [order[order.length - 1], order[0]];
    }
    lineDeck[deckKey] = order;
  }
  const i = lineDeck[deckKey].pop();
  lineDeck[deckKey + "_last"] = i;
  let text = list[i];
  const m = text.match(/^\[([^\]]+)\]\s*/);
  if (m) {
    text = text.slice(m[0].length);
    for (const n of m[1].split(",")) {
      const e = EXP_NAME[n.trim()];
      if (e) flashExp(e, ms);
    }
  }
  say(text, ms);
};
```

### 4.2 상태 반응 대사 (`TEXT_BY_STYLE`)
```javascript
const TEXT_BY_STYLE = {
  cute: {
    hello: "안녕하세요~ 주인님만의 귀요미 {name}이에요(예요)! 오늘도 심쿵할 준비 되셨죠~? 💕",
    start: "네네! 주인님 말씀이라면 {name}이(가) 신나게 시작해 볼게요~☆",
    approval: "주인님~! 여기 확인이 필요해요! {name}이랑(랑) 같이 봐 주세요~",
    question: "헤헤, 주인님한테 여쭤보고 싶은 게 있어요! 알려주실 거죠~?",
    done: "짜잔~! {name}이(가) 완벽하게 다 해냈어요! 쓰담쓰담 해주세요♪",
    error: "히잉… 문제가 생겼어요… {name}이(가) 다시 호다닥 살펴볼게요…!",
  },
  tsundere: {
    hello: "흥, 이제야 온 거예요? …기, 기다린 건 아니지만 오늘도 {name}이(가) 옆에 있어 줄게요!",
    start: "하아… 어쩔 수 없네요. 주인님 혼자 두면 못 미더우니까 {name}이(가) 처리해 줄게요!",
    approval: "저기요, 멍하니 있지 말고 이것 좀 확인해요! 주인님 허락 없인 못 넘어간단 말이에요.",
    question: "잠깐! 혼자 멋대로 정하기 싫어서 물어보는 거니까… 빨리 대답이나 해줘요.",
    done: "흥, 이 정도쯤이야 {name}한테는 식은 죽 먹기죠! …고, 고맙다는 말 정도는 해도 된다구요.",
    error: "치, 칫… 잠깐 꼬인 것뿐이에요! 금방 고칠 수 있으니까 걱정 마요…!",
  },
  queen: {
    hello: "…왔어? 난 {name}. 볼일 있으면 괜히 뜸 들이지 말고 바로 말해.",
    start: "알겠어. 내가 처리할 테니까 잠깐 기다려.",
    approval: "어이, 여기 확인 필요해. 보고 빨리 결정해 줘.",
    question: "잠깐, 확인해 둘 게 있어. 어떻게 할지 정해.",
    done: "끝났어. 결과나 한번 확인해 봐.",
    error: "쯧… 오류가 났네. 다시 살펴볼 테니까 잠깐만 기다려.",
  },
};
```

### 4.3 포즈·터치·의상별 3종 대사 은행 (`LINES_CUTE` / `LINES_TSUNDERE` / `LINES_QUEEN`)
- 실제 코드의 [`LINES_CUTE`](file:///C:/Users/zenabyss/.dsh/profiles/desktop/node_modules/deepseek-harness-kr/lib/client.js#L1391-L1593), [`LINES_TSUNDERE`](file:///C:/Users/zenabyss/.dsh/profiles/desktop/node_modules/deepseek-harness-kr/lib/client.js#L1595-L1799), [`LINES_QUEEN`](file:///C:/Users/zenabyss/.dsh/profiles/desktop/node_modules/deepseek-harness-kr/lib/client.js#L1801-L1999) 객체를 그대로 복사해 HERMES ZENA의 대사 모듈에 넣으면 아래 모든 키가 즉시 작동합니다:
  - **모드 전환**: `mode_switch`
  - **의상·소품·체형**: `outfit_halo`, `outfit_coat`, `outfit_ribbon`, `outfit_zerotwo`, `outfit_hair`, `body_default`, `body_type1`, `body_full`, `body_type2`
  - **산책**: `walk_out`, `walk_back`
  - **터치 반응**: `head`, `head_sulk`, `head_after`, `body`, `arm`, `leg`, `chest1~3`, `chest_calm`, `lower1~3`, `lower_after`, `spam`, `makeup`, `working`
  - **대기 중 스몰톡(8종 모션 연동)**: `idle_look`, `idle_wink`, `idle_shy`, `idle_stretch`, `idle_tilt`, `idle_jiggle`, `idle_sway`, `idle_zerotwo`, `idle_chat`

---

## 5. 3D VRM 절차적(Procedural) 모션 & 본 리깅 레시피

### 5.1 T-포즈 및 VRMA 기본 쿼터니언 백업
VRMA 애니메이션이 재생 중일 때 팔/다리를 원하는 각도로 부드럽게 제어하려면 로드 직후 T-포즈(`tPoseQuats`)와 첫 프레임 포즈(`restQuats`)를 저장해 두고 `slerp` 또는 `multiply`로 합성해야 합니다.

```javascript
const blendPoseBone = (name, rx, ry, rz, weightVal) => {
  const node = getBone(name);
  if (!node || !restQuats[name]) return;
  _euler.set(rx * DEG, ry * DEG, rz * DEG, "YXZ");
  _qDelta.setFromEuler(_euler).premultiply(restQuats[name]);
  node.quaternion.slerp(_qDelta, weightVal);
};
```

### 5.2 시작 인사 손 흔들기 (`wave`) — 손목 꼬임 & 원근 대왕손 해결
- **주의**: 시작할 때 딱 한 번만 수행하고 유휴 랜덤 목록에서는 제외합니다.
- **핵심**: 손바닥을 사선 정면으로 돌리기 위한 외회전(`-68°`)을 `rightLowerArm`(`-42°`)과 `rightHand`(`-26°`)에 나누어 걸고, `rightUpperArm`을 `rx: 22, ry: -24`로 두어 손이 카메라 가까이 튀어나오지 않게 합니다.

```javascript
if (gest.name === "wave") {
  const wp = Math.min(1, (now - gest.start) / gest.dur);
  const wEnv = holdCurve(wp, 0.18, 0.82);
  const osc = Math.sin(wp * Math.PI * 9);
  blendPoseBone("rightShoulder", 0, 0, -6, wEnv);
  blendPoseBone("rightUpperArm", 22, -24, -52 + osc * 3, wEnv);
  blendPoseBone("rightLowerArm", -42, -32, -114 + osc * 13, wEnv);
  blendPoseBone("rightHand", -26, osc * 10, -6 + osc * 8, wEnv);
}
```

### 5.3 애교 윙크(`winkPose`), 볼 감싸기(`shyCheek`), 기지개(`stretch`) 팔 본 각도
```javascript
if (gest.name === "winkPose") {
  const wp = Math.min(1, (now - gest.start) / gest.dur);
  const wEnv = holdCurve(wp, 0.22, 0.78);
  const bob = Math.sin(wp * Math.PI * 4) * 3;
  blendPoseBone("rightShoulder", 0, 0, -5, wEnv);
  blendPoseBone("rightUpperArm", 36, -30, -48 + bob * 0.4, wEnv);
  blendPoseBone("rightLowerArm", -30, -50, -124 + bob, wEnv);
  blendPoseBone("rightHand", -10, 14, -14 + bob, wEnv);
} else if (gest.name === "shyCheek") {
  const wp = Math.min(1, (now - gest.start) / gest.dur);
  const wEnv = holdCurve(wp, 0.20, 0.80);
  const sw = Math.sin(wp * Math.PI * 5) * 3;
  blendPoseBone("leftShoulder", 0, 0, 5, wEnv);
  blendPoseBone("rightShoulder", 0, 0, -5, wEnv);
  blendPoseBone("leftUpperArm", 36, 28, 44 + sw * 0.4, wEnv);
  blendPoseBone("rightUpperArm", 36, -28, -44 + sw * 0.4, wEnv);
  blendPoseBone("leftLowerArm", -32, 50, 124 + sw, wEnv);
  blendPoseBone("rightLowerArm", -32, -50, -124 + sw, wEnv);
  blendPoseBone("leftHand", -10, -14, 15, wEnv);
  blendPoseBone("rightHand", -10, 14, -15, wEnv);
} else if (gest.name === "stretch") {
  const wp = Math.min(1, (now - gest.start) / gest.dur);
  const wEnv = holdCurve(wp, 0.25, 0.72);
  blendPoseBone("leftShoulder", 0, 0, 10, wEnv);
  blendPoseBone("rightShoulder", 0, 0, -10, wEnv);
  blendPoseBone("leftUpperArm", 24, 24, 48, wEnv);
  blendPoseBone("rightUpperArm", 24, -24, -48, wEnv);
  blendPoseBone("leftLowerArm", -18, 30, 106, wEnv);
  blendPoseBone("rightLowerArm", -18, -30, -106, wEnv);
  blendPoseBone("leftHand", 8, 0, 10, wEnv);
  blendPoseBone("rightHand", 8, 0, -10, wEnv);
}
```

### 5.4 자연스럽고 관능적인 슬로우 체스트 웨이브 (`jiggle` & `sexySway`)
경박하게 위아래로 빠르게 튀는 바운스 대신, 주파수를 `3.5π`로 낮추고 상체 기울임(`lean: -5.5`)과 호흡 파동(`wave`, `subWave`)을 결합합니다.

```javascript
case "jiggle": {
  const h = holdCurve(p, 0.25, 0.72);
  const wave = Math.sin(p * Math.PI * 3.5);
  const subWave = Math.cos(p * Math.PI * 3.5);
  smile += 0.85 * h; eyeSmileAdd += 0.65 * h;
  extraBlush = Math.max(extraBlush, 0.55 * h);
  lean -= 5.5 * h;
  bodyY += wave * 1.6 * env;
  bodyZ += subWave * 2.2 * env * d;
  jigglePitch += (wave * 2.8 - 1.2 * h) * env;
  jiggleRoll += subWave * 2.4 * env * d;
  jiggleYaw += wave * 3.2 * env * d;
  roll += subWave * 2.5 * env * d;
  mouthAdd += 0.08 * h;
  break;
}
```

### 5.5 두 발 고정(Analytic Foot-Planting IK) 제로투 댄스 (`zeroTwo`)
```javascript
const beat = T * 6.1; // 약 116 BPM
const sw = Math.sin(beat);
const p2 = Math.sin(beat * 2);

ztHipX = sw * 0.032 * w;
const ikLegRollDeg = Math.asin(clamp(ztHipX / legLength, -0.35, 0.35)) / DEG;
const hipRoll = sw * 10.5 * w;

addBoneRot("hips", 0, 0, hipRoll);
addBoneRot("spine", 0.8 * p2 * w, 0, -sw * 6.0 * w);
addBoneRot("chest", 1.5 * p2 * w, 0, -sw * 4.5 * w);
addBoneRot("upperChest", 2.0 * p2 * w, 0, -sw * 2.0 * w);
addBoneRot("neck", -2.1 * p2 * w, 0, sw * 1.0 * w);
addBoneRot("head", -2.2 * p2 * w, 0, sw * 1.0 * w);

// 두 발이 땅에서 떨어지지 않도록 골반 회전과 수평 이동을 허벅지에서 역보상
const legCounterRoll = -hipRoll - ikLegRollDeg;
blendBonePose("leftUpperLeg", 0, 0, legCounterRoll);
blendBonePose("rightUpperLeg", 0, 0, legCounterRoll);
```

### 5.6 측면 회전 & 실제 다리 교차 산책 보행 (`walk`)
```javascript
if (walk.face > 0.01) {
  const wf = sstep(walk.face);
  const wPhase = T * Math.PI * 2 * 1.05;
  const sinP = Math.sin(wPhase), cosP = Math.cos(wPhase);

  const lThigh = sinP * 12.5, rThigh = -sinP * 12.5;
  const lKnee = -(Math.max(0, -sinP) * 18 + Math.max(0, cosP) * 6 + 2);
  const rKnee = -(Math.max(0, sinP) * 18 + Math.max(0, -cosP) * 6 + 2);
  const lAnkle = sinP * 6 - lKnee * 0.2, rAnkle = -sinP * 6 - rKnee * 0.2;

  blendPoseBone("leftUpperLeg", lThigh, 0, 0, wf);
  blendPoseBone("rightUpperLeg", rThigh, 0, 0, wf);
  blendPoseBone("leftLowerLeg", lKnee, 0, 0, wf);
  blendPoseBone("rightLowerLeg", rKnee, 0, 0, wf);
  blendPoseBone("leftFoot", lAnkle, 0, 0, wf);
  blendPoseBone("rightFoot", rAnkle, 0, 0, wf);

  addBoneRot("leftUpperArm", -sinP * 8 * wf, 0, 0);
  addBoneRot("rightUpperArm", sinP * 8 * wf, 0, 0);
  walkBodyBob = Math.abs(cosP) * 0.008 * wf;
}
// 이동 방향(왼쪽 측면 -78도)으로 몸 전체 회전
vrm.scene.rotation.y = -sstep(walk.face) * 1.36;
```

---

## 6. 3D VRM 의상 탈착 · 컬러 체인지 · 3D 소품 · 카메라 구도

`rachel_lawford.vrm`처럼 `Body (merged)` 단일 `SkinnedMesh`에 여러 머티리얼이 배열로 묶인 모델에서 `mesh.visible = false`를 호출하면 몸통 피부까지 사라집니다. 따라서 **반드시 개별 머티리얼의 `mat.visible`을 토글**해야 합니다.

| 옵션 키 | 기능 설명 | 대상 머티리얼 / 구현 방식 |
| :--- | :--- | :--- |
| `monocle` | **엔젤 헤일로 (머리 위 광륜)** | `head` 본의 `accessoryRoot`에 `THREE.TorusGeometry` 2중 링 + `OctahedronGeometry` 날개 포인트 4개 부착 후 매 프레임 회전(`haloGroup.rotation.y = T * 0.9`) |
| `chestClothes` | **미드나잇 퍼플 고딕 드레스 & 소매 탈착** | `Tops_01_CLOTH_04`, `_05`의 `mat.visible = false`로 소매 커프스 제거 + `Tops_01_CLOTH_01`, `_03`, `Shoes_01_CLOTH`의 `color` 및 `shadeColorFactor`를 `(0.38, 0.35, 1.15)` 퍼플 톤으로 보간 |
| `skirt` | **블랙 장미 레이스 케이프 & 목 리본 탈착 (오프숄더 튜브탑)** | `Onepiece_00_CLOTH_01`, `Onepiece_00_CLOTH_02`, `N00_007_01_Tops_01_CLOTH` 서브 머티리얼의 `mat.visible = false` 처리로 쇄골과 어깨 노출 |
| `tailHide` | **미스틱 로즈 헤어 컬러 체인지** | 이름에 `_HAIR`가 포함된 모든 머티리얼의 `color`를 `(0.98, 0.72, 0.86)`, `shadeColorFactor`를 `(0.75, 0.42, 0.58)`로 부드럽게 보간 |
| `shoesOff` | **상시 제로투(Zero Two) 댄스 토글** | `outfitW.shoesOff` 가중치를 `ztActive`에 전달하여 대기 중 상시 제로투 댄스 유지 |
| `bodyType` | **3단계 카메라 구도 (`default` / `type1` / `full`)** | `default`(기본 상반신), `type1`(클로즈업 버스트샷, `zoom: 1.30`), `full`(머리~발끝 전신샷, `fullCamY`, `fullCamZ`) 사이를 매 프레임 `camLerp`로 부드럽게 이동 |

---

## 8. 목·머리 Slerp 댐퍼 & 표정 모프 연속 보간 (프레임 끊김/팝핑 방지)

3D VRM 렌더러에서 대사 음절 강조(`nodKick`), 시선 집중(`pickAttention`), 빠른 손 흔들기(`wave`) 등의 제스처가 동시에 발생할 때 목이나 얼굴 표정이 뚝뚝 끊기는 느낌(Hitching)이 발생하지 않도록 2단계 댐퍼 필터를 적용합니다:

### 1) 목과 머리 본의 쿼터니언 Slerp 댐퍼
목(`neck`)과 머리(`head`) 본에 절차적 회전을 직접 곱하지 않고, 프레임 델타 타임에 비례한 임계 감쇠 Slerp를 적용하여 급격한 회전 스파이크를 흡수합니다:

```javascript
// 프레임 루프 내부
_neckEuler.set(
  (-pitch * 0.35 - jigglePitch * 0.72 - breath * 0.8) * DEG,
  (yaw * 0.35 - jiggleYaw * 0.75) * DEG,
  (-roll * 0.35 + jiggleRoll * 0.65) * DEG,
  "YXZ"
);
_targetNeckQ.setFromEuler(_neckEuler);
_curNeckQ.slerp(_targetNeckQ, Math.min(1, dt * 22));
const neckNode = getBone("neck");
if (neckNode) neckNode.quaternion.multiply(_curNeckQ);

_headEuler.set(
  (-pitch * 0.65 - jigglePitch * 0.72 - breath * 0.8) * DEG,
  (yaw * 0.65 - jiggleYaw * 0.80) * DEG,
  (-roll * 0.65 + jiggleRoll * 0.65) * DEG,
  "YXZ"
);
_targetHeadQ.setFromEuler(_headEuler);
_curHeadQ.slerp(_targetHeadQ, Math.min(1, dt * 22));
const headNode = getBone("head");
if (headNode) headNode.quaternion.multiply(_curHeadQ);
```

### 2) 얼굴 표정 및 립싱크 모프 타깃(BlendShape) 연속 보간
매 프레임 `morphTargetInfluences.fill(0)`으로 초기화하던 기존 방식을 폐기하고, 활성화된 모프 가중치를 프레임 간 지수 보간(`dt * 28`)하여 입술, 눈매, 미소 전환 시 버텍스 찢어짐이나 깜빡임 없이 60fps로 매끄럽게 흐르도록 만듭니다:

```javascript
const currentMorphs = {};
const applySmoothMorphs = (targetMap, dt) => {
  const factor = Math.min(1, dt * 28);
  for (const k in currentMorphs) {
    const targetVal = targetMap[k] || 0;
    currentMorphs[k] += (targetVal - currentMorphs[k]) * factor;
    if (currentMorphs[k] < 0.001 && targetVal === 0) {
      delete currentMorphs[k];
      setMorph(k, 0);
    } else {
      setMorph(k, currentMorphs[k]);
    }
  }
  for (const k in targetMap) {
    if (currentMorphs[k] === undefined) {
      const v = targetMap[k] * factor;
      currentMorphs[k] = v;
      setMorph(k, v);
    }
  }
};
```


1. **대사 및 상태 모듈 이식**: [client.js](file:///C:/Users/zenabyss/.dsh/profiles/desktop/node_modules/deepseek-harness-kr/lib/client.js)의 `formatAvatarText`, `TEXT_BY_STYLE`, `TOOLS_BY_STYLE`, `LINES_CUTE`, `LINES_TSUNDERE`, `LINES_QUEEN`, `speak()` 함수를 HERMES ZENA의 대화/말풍선 매니저에 추가합니다.
2. **VRM 렌더러 루프 이식**: `updateVrmFrame` 내부의 절차적 제스처 스위치(`wave`, `winkPose`, `shyCheek`, `stretch`, `jiggle`, `sexySway`, `zeroTwo`), 산책 보행(`walk`), 광녀 모드 시선/표정 제어(`isQueenMode`) 블록을 VRM 업데이트(`vrm.update(dt)`) 직전에 배치합니다.
3. **의상 및 카메라 컨트롤러 연결**: VRM 로드 직후 머티리얼 분류(`coatMeshes`, `dressColorTargets`, `ribbonMeshes`, `hairColorTargets`)와 `haloGroup` 생성 코드를 실행하고, 설정 UI와 `window.__zenaConfig`(또는 기존 스토어)를 연결합니다.
