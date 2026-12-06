import * as THREE from "three";
import { VRM, VRMLoaderPlugin, VRMUtils } from "@pixiv/three-vrm";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader";
import { loadVRMAnimation } from "@/lib/VRMAnimation/loadVRMAnimation";
import { buildUrl } from "@/utils/buildUrl";
import {
  SpeechStyle,
  LINES_CUTE,
  LINES_TSUNDERE,
  LINES_QUEEN,
} from "../speechStyle/speechBank";
import { formatAvatarText } from "../speechStyle/textFormatter";

const DEG = Math.PI / 180;
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const sstep = (x: number) => {
  x = Math.max(0, Math.min(1, x));
  return x * x * x * (x * (x * 6 - 15) + 10);
};
const holdCurve = (p: number, a = 0.35, b = 0.7) =>
  p < a ? sstep(p / a) : p > b ? sstep((1 - p) / (1 - b)) : 1;

// 노이즈 함수
const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const vnoise = (t: number) => {
  const i = Math.floor(t), f = t - i, u = f * f * (3 - 2 * f);
  return (hash(i) * (1 - u) + hash(i + 1) * u) * 2 - 1;
};
const noise = (t: number, seed: number) =>
  vnoise(t + seed * 17.31) * 0.72 + vnoise(t * 2.3 + seed * 5.17) * 0.28;

// 스프링 구조
interface SpringState { x: number; v: number; }
const createSpring = (): SpringState => ({ x: 0, v: 0 });
const spring = (s: SpringState, target: number, dt: number, k: number, d: number) => {
  const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n;
  for (let i = 0; i < n; i++) {
    s.v += ((target - s.x) * k - s.v * d) * h;
    s.x += s.v * h;
  }
  return s.x;
};

// 한글 모음 립싱크 맵
const JUNG = "AEAEOEOEOAEEOUOEIUUII";
const VOW = ["A", "I", "U", "E", "O"] as const;

export class DshAvatarRuntime {
  private _container: HTMLElement;
  private _canvas: HTMLCanvasElement;
  private _bubble: HTMLElement;
  private _renderer: THREE.WebGLRenderer;
  private _scene: THREE.Scene;
  private _camera: THREE.PerspectiveCamera;
  private _lookAtTarget: THREE.Object3D;
  private _vrm: VRM | null = null;
  private _mixer: THREE.AnimationMixer | null = null;
  private _disposed: boolean = false;
  private _rafId: number = 0;

  // 폭, 높이
  private W = 320;
  private H = 320;

  // 본 노드 및 기본 회전값
  private _getBone: (name: string) => THREE.Object3D | null = () => null;
  private _restQuats: Record<string, THREE.Quaternion> = {};
  private _morphMeshes: THREE.Mesh[] = [];
  private _currentMorphs: Record<string, number> = {};

  // 홍조 스프라이트
  private _blushMat: THREE.SpriteMaterial | null = null;

  // 시선 및 고개 물리
  private _mx = 0;
  private _my = 0;
  private _lastMove = 0;
  private _hx = createSpring();
  private _hy = createSpring();
  private _ex = createSpring();
  private _ey = createSpring();
  private _energy = 0.6;
  private _attn = { x: 0, y: 0.05, next: 0 };
  private _pose = { lean: 0, headZ: 0, headY: 0, bodyY: 0 };
  private _pose1 = { lean: 0, headZ: 0, headY: 0, bodyY: 0 };

  // 제스처
  private _gest = { name: null as string | null, start: 0, dur: 0, dir: 1 };
  private _nextIdleGesture = performance.now() + 5000;
  private _touchLeanUntil = 0;
  private _touchLean = 0;
  private _shiverStarted = -1e9;

  // 삐짐 시스템 (머리 연속 터치 시 발동)
  private _sulkStart = -1e9;
  private _sulkUntil = 0;
  private _sulkDir = 1;
  private _sulkYaw = 0;
  private _sulkRoll = 0;
  private _headClicks: number[] = [];

  // 가슴 터치 시스템
  private _shy = { count: 0, last: -1e9, cooldownUntil: 0 };

  // 깜빡임
  private _blink = { next: performance.now() + 2000, start: -1e9, double: false };
  private _lastT = performance.now();

  // 유휴 미세 표정 (BlendShape)
  private _IDLE_MICRO_TYPES = ["lovely", "winkR", "curious", "catSmile", "winkL", "pout"] as const;
  private _idleMicro = { type: "lovely", start: performance.now() + 3000, dur: 3800, next: performance.now() + 3000, idx: 0 };

  // 립싱크 & 말풍선
  private _talk: { syl: { v: string | null; d: number; amp: number; stress: boolean }[]; t0: number; total: number; quiet?: boolean } | null = null;
  private _vowel: Record<string, number> = { A: 0, I: 0, U: 0, E: 0, O: 0 };
  private _mouthOpen = 0;
  private _browKick = 0;
  private _nodKick = 0;
  private _bubbleTimer?: NodeJS.Timeout;
  private _lastSayAt = 0;

  // 감정 플래시
  private _weight: Record<string, number> = {};
  private _hold: Record<string, boolean> = {};
  private _until: Record<string, number> = {};

  // 성격 모드 및 대사 덱
  private _speechStyle: SpeechStyle = "cute";
  private _lineDeck: Record<string, number[]> = {};

  // 자율 유휴 스몰톡 (Idle Smalltalk) 스케줄러 (설정된 혼잣말 모드 및 주기에 맞춰 동작)
  private _nextIdleSpeech = performance.now() + 10000;
  private _isAvatarVisible = true;
  private _smalltalkEnabled: boolean =
    typeof window !== "undefined" ? localStorage.getItem("zena_smalltalk_enabled") !== "false" : true;
  private _smalltalkInterval: "frequent" | "normal" | "rare" =
    typeof window !== "undefined" &&
    (localStorage.getItem("zena_smalltalk_interval") === "rare" ||
      localStorage.getItem("zena_smalltalk_interval") === "normal")
      ? (localStorage.getItem("zena_smalltalk_interval") as "normal" | "rare")
      : "frequent";

  // 오일러/쿼터니언 임시 객체
  private _euler = new THREE.Euler(0, 0, 0, "YXZ");
  private _qDelta = new THREE.Quaternion();
  private _targetNeckQ = new THREE.Quaternion();
  private _curNeckQ = new THREE.Quaternion();
  private _targetHeadQ = new THREE.Quaternion();
  private _curHeadQ = new THREE.Quaternion();
  private _neckEuler = new THREE.Euler(0, 0, 0, "YXZ");
  private _headEuler = new THREE.Euler(0, 0, 0, "YXZ");
  private _projV = new THREE.Vector3();

  constructor(container: HTMLElement, speechStyle: SpeechStyle = "cute") {
    this._container = container;
    this._speechStyle = speechStyle;

    // 1. 캔버스 생성 (320x320 고화질 뷰포트)
    this._canvas = document.createElement("canvas");
    this._canvas.id = "dsc-stage";
    this._canvas.style.cssText = "position:absolute;bottom:0;right:0;width:320px;height:320px;pointer-events:auto;z-index:30;cursor:pointer;";
    this._container.appendChild(this._canvas);

    // 2. DSH 원본 말풍선 생성
    this._bubble = document.createElement("div");
    this._bubble.id = "dsc-bubble";
    this._bubble.style.cssText = `
      position: absolute; right: 8px; bottom: 285px; z-index: 31; pointer-events: none;
      max-width: 220px; padding: 10px 15px; border-radius: 16px;
      background: rgba(22, 24, 35, 0.94); color: #f0f3fa; border: 2px solid #ff8fbd;
      font: 600 13px/1.45 'Pretendard', 'Malgun Gothic', sans-serif; word-break: keep-all; text-align: center;
      box-shadow: 0 6px 20px rgba(0, 0, 0, 0.45), 0 0 15px rgba(255, 143, 189, 0.25);
      opacity: 0; transform: translateY(6px) scale(0.96); transition: opacity 0.2s, transform 0.2s;
    `;
    this._container.appendChild(this._bubble);

    // 3. WebGLRenderer & Scene
    this._renderer = new THREE.WebGLRenderer({
      canvas: this._canvas,
      alpha: true,
      antialias: true,
      powerPreference: "high-performance",
    });
    this._renderer.setClearColor(0x000000, 0);
    this._renderer.outputEncoding = THREE.sRGBEncoding;
    this._renderer.setSize(this.W, this.H);
    this._renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));

    this._scene = new THREE.Scene();

    // DSH 조명 레시피
    const dirLight = new THREE.DirectionalLight(0xffffff, 0.68);
    dirLight.position.set(1.0, 1.2, 1.5).normalize();
    this._scene.add(dirLight);
    const ambLight = new THREE.AmbientLight(0xffffff, 0.52);
    this._scene.add(ambLight);

    // 카메라 및 LookAt 타깃
    this._camera = new THREE.PerspectiveCamera(20.0, this.W / this.H, 0.1, 20.0);
    this._lookAtTarget = new THREE.Object3D();
    this._lookAtTarget.position.set(0, 0, -1.0); // 카메라 앞 1m 기준 시선 정렬
    this._camera.add(this._lookAtTarget);
    this._scene.add(this._camera);

    // 4. 마우스 이동 감지
    window.addEventListener("mousemove", this._onMouseMove, { passive: true });
    this._canvas.addEventListener("pointerdown", this._onPointerDown);

    // 5. 렌더 루프 즉시 시작 (빈 프레임 대기 없이 렌더러 가동)
    this._startLoop();
  }

  private _onMouseMove = (e: MouseEvent) => {
    this._mx = e.clientX;
    this._my = e.clientY;
    this._lastMove = performance.now();
  };

  public setSpeechStyle(style: SpeechStyle) {
    this._speechStyle = style;
  }

  /**
   * VRM 모델 및 애니메이션 로드 (병렬 다운로드 + 백안 방지 머티리얼 안정화)
   */
  public async loadVrm(url: string, vrmaUrl: string = buildUrl("/idle_loop.vrma")) {
    if (this._disposed) return;
    const gltfLoader = new GLTFLoader();
    gltfLoader.register((parser) => new VRMLoaderPlugin(parser));

    // ★ 성능 최적화: 24MB 대용량 VRM과 애니메이션 VRMA를 병렬로 즉시 요청 (대기 시간 대폭 단축)
    const [gltf, vrma] = await Promise.all([
      gltfLoader.loadAsync(url),
      loadVRMAnimation(vrmaUrl).catch((err) => {
        console.warn("[DshAvatar] VRMA 비동기 로드 경고 (기본 모션 대체):", err);
        return null;
      }),
    ]);
    if (this._disposed) return;

    if (this._mixer) {
      this._mixer.stopAllAction();
      this._mixer = null;
    }
    if (this._vrm) {
      this._scene.remove(this._vrm.scene);
      try {
        VRMUtils.deepDispose(this._vrm.scene);
      } catch (_) {}
      this._vrm = null;
    }
    this._blushMat = null;

    const vrm = (this._vrm = gltf.userData.vrm);
    if (!vrm) return;

    VRMUtils.rotateVRM0(vrm);

    // ★ 백안(흰 눈) 및 알파 블렌딩 오류 원천 차단:
    // EyeIris / EyeHighlight 에 polygonOffset 적용하여 EyeWhite(흰자위) 위에 항상 정확히 렌더링 보장
    vrm.scene.traverse((obj: any) => {
      obj.frustumCulled = false;
      if (obj.isMesh && obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) {
          const n = mat.name || "";
          if (n.includes("EyeIris") || n.includes("EyeHighlight")) {
            mat.depthWrite = false;
            mat.depthTest = true;
            mat.polygonOffset = true;
            mat.polygonOffsetFactor = -1.0;
            mat.polygonOffsetUnits = -4.0;
          } else if (n.includes("FaceBrow") || n.includes("FaceEyeline") || n.includes("FaceEyelash")) {
            mat.depthWrite = false;
            mat.depthTest = true;
            mat.polygonOffset = true;
            mat.polygonOffsetFactor = -1.5;
            mat.polygonOffsetUnits = -4.0;
          } else if (n.includes("EyeWhite")) {
            mat.depthWrite = true;
            mat.depthTest = true;
          }
        }
      }
    });

    // Three-VRM 기본 expressionManager 간섭 차단
    if (vrm.expressionManager) {
      try {
        const presets = ["happy", "angry", "sad", "relaxed", "surprised", "blink", "blinkLeft", "blinkRight", "neutral"];
        for (const p of presets) {
          vrm.expressionManager.setValue(p as any, 0);
        }
      } catch (_) {}
    }

    // T-포즈 숨김
    vrm.scene.visible = false;
    this._scene.add(vrm.scene);

    // 안구 LookAt 각도 제한 (치켜뜸 및 흰자위 롤링 방지)
    if (vrm.lookAt) {
      vrm.lookAt.target = this._lookAtTarget;
      vrm.lookAt.autoUpdate = true;
      if (vrm.lookAt.rangeMapHorizontalInner) vrm.lookAt.rangeMapHorizontalInner.outputScale = 4.0;
      if (vrm.lookAt.rangeMapHorizontalOuter) vrm.lookAt.rangeMapHorizontalOuter.outputScale = 4.0;
      if (vrm.lookAt.rangeMapVerticalUp) vrm.lookAt.rangeMapVerticalUp.outputScale = 3.5;
      if (vrm.lookAt.rangeMapVerticalDown) vrm.lookAt.rangeMapVerticalDown.outputScale = 3.5;
    }

    this._getBone = (name: string) => vrm.humanoid?.getNormalizedBoneNode(name as any) || null;

    // 모프 타깃 수집
    this._morphMeshes = [];
    vrm.scene.traverse((obj: any) => {
      if (obj.isMesh && obj.morphTargetDictionary && obj.morphTargetInfluences) {
        this._morphMeshes.push(obj);
      }
    });

    // 홍채 숨김 모프 강제 0 초기화
    this._setMorph("Fcl_EYE_Iris_Hide", 0);
    this._setMorph("Fcl_EYE_Highlight_Hide", 0);

    // 3D 볼터치 홍조 스프라이트 생성
    const headRaw = this._getBone("head");
    if (headRaw) {
      const blushTex = (() => {
        const c = document.createElement("canvas"); c.width = c.height = 64;
        const g = c.getContext("2d")!;
        const grd = g.createRadialGradient(32, 32, 2, 32, 32, 30);
        grd.addColorStop(0, "rgba(255, 95, 135, 0.85)");
        grd.addColorStop(0.5, "rgba(255, 110, 145, 0.35)");
        grd.addColorStop(1, "rgba(255, 110, 145, 0)");
        g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
        return new THREE.CanvasTexture(c);
      })();
      this._blushMat = new THREE.SpriteMaterial({ map: blushTex, transparent: true, opacity: 0, depthWrite: false });
      for (const sx of [-0.046, 0.046]) {
        const sp = new THREE.Sprite(this._blushMat);
        sp.scale.set(0.052, 0.030, 1);
        sp.position.set(sx, -0.018, 0.068);
        headRaw.add(sp);
      }
    }

    // 카메라 구도 계산 (우측 벽면 밀착 오프셋 + 손인사 및 제스처 여유 마진 확보)
    vrm.scene.updateMatrixWorld(true);
    const hipsRaw = this._getBone("hips");
    const headWPos = headRaw ? headRaw.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(0, 1.33, 0);
    const hipsWPos = hipsRaw ? hipsRaw.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(0, 0.84, 0);
    const topY = headWPos.y + 0.38, botY = hipsWPos.y - 0.04;
    const midY = (topY + botY) * 0.5;
    const baseCamZ = ((topY - botY) * 0.5) / Math.tan(10 * Math.PI / 180);
    const baseCamY = midY + 0.01;

    // ★ 핵심 보정: 카메라를 왼쪽(-X)으로 0.23m 오프셋하여 아바타를 화면 맨 오른쪽 벽면에 완벽하게 착 달라붙게 밀착!
    // 1) 아바타 우측에 남던 휑한 빈 공간 완전 소멸
    // 2) 채팅 대화 말풍선과 1픽셀도 겹치지 않고 완전 분리
    // 3) 손인사 영역이 왼쪽으로 160px 이상 확보되어 손끝이 화면 안에서 온전히 다 보임
    const camOffsetX = 0.23;
    this._camera.position.set(headWPos.x - camOffsetX, baseCamY, headWPos.z + baseCamZ);
    this._camera.lookAt(headWPos.x - camOffsetX, midY, headWPos.z);

    // 애니메이션 첫 프레임 계산
    this._mixer = new THREE.AnimationMixer(vrm.scene);
    if (vrma && !this._disposed) {
      try {
        const clip = vrma.createAnimationClip(vrm);
        this._mixer.clipAction(clip).play();
        this._mixer.update(0.016);
        vrm.update(0.016);
      } catch (e) {
        console.warn("[DshAvatar] Clip binding warning:", e);
      }
    }

    // 휴식 자세 restQuats 캡처
    const BONE_NAMES = [
      "hips", "spine", "chest", "upperChest", "neck", "head", "leftEye", "rightEye",
      "leftShoulder", "rightShoulder", "leftUpperArm", "rightUpperArm", "leftLowerArm", "rightLowerArm", "leftHand", "rightHand",
      "leftUpperLeg", "rightUpperLeg", "leftLowerLeg", "rightLowerLeg", "leftFoot", "rightFoot"
    ];
    for (const bn of BONE_NAMES) {
      const node = this._getBone(bn);
      if (node) this._restQuats[bn] = node.quaternion.clone();
    }

    // 준비 완료 즉시 표시 (T-포즈 0초 보장)
    vrm.scene.visible = true;

    // 환영 인사 말풍선 및 첫 손인사
    setTimeout(() => {
      this.speak("hello", 4000);
      this.play("wave", 3600);
    }, 400);
  }

  private _setMorph(name: string, val: number) {
    if (name === "Fcl_EYE_Iris_Hide" || name === "Fcl_EYE_Highlight_Hide") {
      val = 0;
    }
    for (const m of this._morphMeshes) {
      const dict = (m as any).morphTargetDictionary;
      const influences = (m as any).morphTargetInfluences;
      if (dict && influences) {
        const idx = dict[name];
        if (idx !== undefined) influences[idx] = val;
      }
    }
  }

  private _applySmoothMorphs(targetMap: Record<string, number>, dt: number) {
    const factor = Math.min(1, dt * 28);
    for (const k in this._currentMorphs) {
      const targetVal = targetMap[k] || 0;
      this._currentMorphs[k] += (targetVal - this._currentMorphs[k]) * factor;
      if (this._currentMorphs[k] < 0.001 && targetVal === 0) {
        delete this._currentMorphs[k];
        this._setMorph(k, 0);
      } else {
        this._setMorph(k, this._currentMorphs[k]);
      }
    }
    for (const k in targetMap) {
      if (this._currentMorphs[k] === undefined) {
        const v = targetMap[k] * factor;
        this._currentMorphs[k] = v;
        this._setMorph(k, v);
      }
    }
  }

  private _addBoneRot(name: string, rx: number, ry: number, rz: number) {
    const node = this._getBone(name);
    if (!node) return;
    this._euler.set(rx * DEG, ry * DEG, rz * DEG, "YXZ");
    this._qDelta.setFromEuler(this._euler);
    node.quaternion.multiply(this._qDelta);
  }

  private _blendPoseBone(name: string, rx: number, ry: number, rz: number, weightVal: number) {
    const node = this._getBone(name);
    const rest = this._restQuats[name];
    if (!node || !rest) return;
    this._euler.set(rx * DEG, ry * DEG, rz * DEG, "YXZ");
    this._qDelta.setFromEuler(this._euler).premultiply(rest);
    node.quaternion.slerp(this._qDelta, weightVal);
  }

  public play(name: string, dur: number) {
    this._gest.name = name;
    this._gest.start = performance.now();
    this._gest.dur = dur;
    this._gest.dir = Math.random() < 0.5 ? -1 : 1;
  }

  public flashExp(name: string, ms: number) {
    this._until[name] = performance.now() + ms;
  }

  // 대사 출력 및 립싱크
  public say(rawText: string, ms: number = 3500) {
    const text = String(rawText || "")
      .replace(/\{name\}이\(가\)/g, "제나가")
      .replace(/\{name\}은\(는\)/g, "제나는")
      .replace(/\{name\}이랑\(랑\)/g, "제나랑")
      .replace(/\{name\}이에요\(예요\)/g, "제나예요")
      .replace(/\{name\}/g, "제나");

    this._bubble.style.borderStyle = "solid";
    this._bubble.style.borderColor = "var(--zena-pink, #ff8fbd)";
    this._bubble.style.fontStyle = "normal";
    this._bubble.textContent = text;
    this._bubble.style.opacity = "1";
    this._bubble.style.transform = "none";
    this._lastSayAt = performance.now();

    this._startTalk(text, ms);
    if (this._bubbleTimer) clearTimeout(this._bubbleTimer);
    this._bubbleTimer = setTimeout(() => {
      this._bubble.style.opacity = "0";
      this._bubble.style.transform = "translateY(6px) scale(0.96)";
    }, ms);
  }

  // Fisher-Yates 대사 덱
  public speak(key: string, ms: number = 3500) {
    const bank =
      this._speechStyle === "queen"
        ? LINES_QUEEN
        : this._speechStyle === "tsundere"
        ? LINES_TSUNDERE
        : LINES_CUTE;

    const list = (bank as any)[key] || (LINES_CUTE as any)[key];
    if (!list || !list.length) return;

    const deckKey = this._speechStyle + ":" + key;
    if (!this._lineDeck[deckKey] || this._lineDeck[deckKey].length === 0) {
      const order = list.map((_: any, idx: number) => idx);
      for (let j = order.length - 1; j > 0; j--) {
        const r = Math.floor(Math.random() * (j + 1));
        [order[j], order[r]] = [order[r], order[j]];
      }
      this._lineDeck[deckKey] = order;
    }

    const i = this._lineDeck[deckKey].pop()!;
    let text = list[i];
    const m = text.match(/^\[([^\]]+)\]\s*/);
    if (m) {
      text = text.slice(m[0].length);
      for (const n of m[1].split(",")) {
        const s = n.trim();
        if (s === "홍조") this.flashExp("blush", ms);
        else if (s === "하트") this.flashExp("heart", ms);
        else if (s === "><") this.flashExp("squint", ms);
        else if (s === "얄미운" || s === "어두운") this.flashExp("smug", ms);
        else if (s === "식은땀") this.flashExp("sweat", ms);
      }
    }
    text = formatAvatarText(text, "제나");
    this.say(text, ms);
  }

  public setVisible(visible: boolean) {
    this._isAvatarVisible = visible;
    if (!visible) {
      this._nextIdleSpeech = performance.now() + 30000;
    }
  }

  public delayIdleSpeech(ms: number = 30000) {
    this._nextIdleSpeech = performance.now() + ms;
  }

  // 혼잣말 On/Off 및 빈도 실시간 반영
  public configureSmalltalk(
    enabled?: boolean,
    interval?: "frequent" | "normal" | "rare",
    triggerSoon: boolean = false
  ) {
    const prevEnabled = this._smalltalkEnabled;
    const prevInterval = this._smalltalkInterval;
    if (typeof enabled === "boolean") this._smalltalkEnabled = enabled;
    if (interval === "frequent" || interval === "normal" || interval === "rare") {
      this._smalltalkInterval = interval;
    }

    const now = performance.now();
    if (!this._smalltalkEnabled) {
      this._nextIdleSpeech = now + 60000;
      return;
    }

    // OFF -> ON 전환 또는 즉시 트리거 요청 시 ~2초 뒤 첫 혼잣말 발화
    if ((!prevEnabled && this._smalltalkEnabled) || triggerSoon) {
      this._lastSayAt = 0;
      this._nextIdleSpeech = now + 2000;
      return;
    }

    // 드물게 -> 자주 변경 시 긴 대기 타이머 단축
    if (prevInterval === "rare" && this._smalltalkInterval === "frequent") {
      this._nextIdleSpeech = Math.min(this._nextIdleSpeech, now + 12000);
    }
  }

  // 태스크 / 아티팩트 생성 진행 상태 말풍선 (일반 채팅과 분리)
  public showTaskNotice(
    rawText: string,
    mode: "running" | "done" | "error" = "running",
    autoHideMs?: number
  ) {
    const text = String(rawText || "").trim();
    if (!text) return;

    this._bubble.textContent = text;
    this._bubble.style.opacity = "1";
    this._bubble.style.transform = "none";
    this._bubble.style.fontStyle = "normal";
    this._lastSayAt = performance.now();

    if (this._bubbleTimer) clearTimeout(this._bubbleTimer);

    if (mode === "running") {
      this._bubble.style.borderStyle = "dashed";
      this._bubble.style.borderColor = "var(--dsh-accent-secondary, #8fa6ff)";
      this.delayIdleSpeech(90000);
      if (typeof autoHideMs === "number") {
        this._bubbleTimer = setTimeout(() => {
          this.clearTaskNotice();
        }, autoHideMs);
      }
      return;
    }

    this._bubble.style.borderStyle = "solid";
    if (mode === "error") {
      this._bubble.style.borderColor = "#f43f5e";
      this.flashExp("sweat", 2800);
    } else {
      this._bubble.style.borderColor = "var(--zena-pink, #ff8fbd)";
      this.flashExp("blush", 2200);
      this._startTalk(text, 1800);
    }

    const hideMs = autoHideMs ?? (mode === "error" ? 4500 : 4000);
    this._bubbleTimer = setTimeout(() => {
      this.clearTaskNotice();
    }, hideMs);
  }

  public clearTaskNotice() {
    if (this._bubbleTimer) clearTimeout(this._bubbleTimer);
    this._bubble.style.opacity = "0";
    this._bubble.style.transform = "translateY(6px) scale(0.96)";
    this._bubble.style.borderStyle = "solid";
    this._bubble.style.borderColor = "var(--zena-pink, #ff8fbd)";
  }

  // 한글 중성 21개 립싱크 파서
  private _startTalk(text: string, ms: number) {
    const syl: { v: string | null; d: number; amp: number; stress: boolean }[] = [];
    const words = String(text).split(/(\s+)/);
    for (const w of words) {
      if (/^\s+$/.test(w)) { syl.push({ v: null, d: 0.07, amp: 0, stress: false }); continue; }
      let first = true, prevVowel = false;
      for (const ch of w) {
        const c = ch.charCodeAt(0);
        if (c >= 0xac00 && c <= 0xd7a3) {
          syl.push({ v: JUNG[Math.floor(((c - 0xac00) % 588) / 28)], d: 0.12 + Math.random() * 0.04, amp: 0.65 + Math.random() * 0.35, stress: first });
          first = false;
        } else if (/[aeiouy]/i.test(ch)) {
          if (!prevVowel) {
            const l = ch.toLowerCase();
            syl.push({ v: l === "a" ? "A" : l === "e" ? "E" : l === "o" ? "O" : l === "u" ? "U" : "I", d: 0.1 + Math.random() * 0.04, amp: 0.55 + Math.random() * 0.35, stress: first });
            first = false;
          }
          prevVowel = true; continue;
        } else if (/[.,!?…~]/.test(ch)) {
          syl.push({ v: null, d: 0.18, amp: 0, stress: false });
        }
        prevVowel = false;
      }
    }
    let total = syl.reduce((s, x) => s + x.d, 0);
    const limit = (ms / 1000) * 0.92;
    if (total > limit && total > 0) {
      const k = limit / total;
      for (const x of syl) x.d *= k;
      total = limit;
    }
    this._talk = { syl, t0: performance.now(), total };
  }

  // 2D 뼈대 투영 판정 (DSH pickDrawable 1:1)
  private _bone2D(name: string, dy = 0) {
    const node = this._getBone(name);
    if (!node) return null;
    node.getWorldPosition(this._projV);
    this._projV.y += dy;
    this._projV.project(this._camera);
    return { x: (this._projV.x * 0.5 + 0.5) * this.W, y: (-this._projV.y * 0.5 + 0.5) * this.H };
  }

  private _distSeg2(px: number, py: number, a: { x: number; y: number } | null, b: { x: number; y: number } | null) {
    if (!a || !b) return Infinity;
    const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
    const t = l2 > 1e-4 ? clamp(((px - a.x) * dx + (py - a.y) * dy) / l2, 0, 1) : 0;
    const qx = a.x + t * dx - px, qy = a.y + t * dy - py;
    return qx * qx + qy * qy;
  }

  private _pickDrawable(x: number, y: number): number {
    const pHead = this._bone2D("head", 0.06);
    const pNeck = this._bone2D("neck");
    const pChest = this._bone2D("upperChest", -0.02) || this._bone2D("chest");
    const pSpine = this._bone2D("spine");
    const pHips = this._bone2D("hips", -0.04);
    if (!pHead || !pChest || !pHips) return -1;

    // 1) 머리 타원 판정
    if (Math.pow((x - pHead.x) / 50, 2) + Math.pow((y - pHead.y) / 62, 2) <= 1) return 1; // head
    // 2) 가슴 타원 판정
    if (Math.pow((x - pChest.x) / 38, 2) + Math.pow((y - (pChest.y + 6)) / 24, 2) <= 1) return 2; // chest
    // 3) 팔 판정
    const pLUA = this._bone2D("leftUpperArm"), pLLA = this._bone2D("leftLowerArm"), pLH = this._bone2D("leftHand");
    const pRUA = this._bone2D("rightUpperArm"), pRLA = this._bone2D("rightLowerArm"), pRH = this._bone2D("rightHand");
    if (Math.min(
      this._distSeg2(x, y, pLUA, pLLA), this._distSeg2(x, y, pLLA, pLH),
      this._distSeg2(x, y, pRUA, pRLA), this._distSeg2(x, y, pRLA, pRH)
    ) <= 22 * 22) return 3; // arm
    // 4) 치마 / 하체
    if (pSpine && y > pSpine.y + 12 && this._distSeg2(x, y, pSpine, pHips) <= 52 * 52) return 4; // lower
    // 5) 몸통
    if (this._distSeg2(x, y, pNeck || pHead, pHips) <= 48 * 48) return 5; // body
    return -1;
  }

  // 클릭 이벤트 핸들러 (신체 부위별 상호작용 및 연속 클릭 시 삐짐)
  private _onPointerDown = (e: PointerEvent) => {
    const r = this._canvas.getBoundingClientRect();
    const x = (e.clientX - r.left) * (this.W / r.width);
    const y = (e.clientY - r.top) * (this.H / r.height);
    const regionId = this._pickDrawable(x, y);
    if (regionId < 0) return;

    const now = performance.now();
    const REGION_KEY: Record<number, string> = { 1: "head", 2: "chest", 3: "arm", 4: "lower", 5: "body" };
    const region = REGION_KEY[regionId] || "body";

    // 1) 머리: 연속 클릭 시 sulk(삐짐)
    if (region === "head") {
      this._headClicks = this._headClicks.filter((t) => now - t < 3000);
      this._headClicks.push(now);
      if (this._headClicks.length >= 4) {
        this._headClicks = [];
        this._sulkStart = now;
        this._sulkUntil = now + 5000;
        this._sulkDir = Math.random() < 0.5 ? -1 : 1;
        this.speak("head_sulk", 4000);
        this.flashExp("blush", 4000);
        return;
      }
      this.play("tilt", 2200);
      this.speak("head", 3500);
      return;
    }

    // 2) 가슴: onChest (부끄러워함, sexySway, jiggle)
    if (region === "chest") {
      this._shy.count++;
      if (this._shy.count <= 3) {
        this.play(this._shy.count % 2 === 1 ? "sexySway" : "jiggle", 2400);
        this.speak("chest1", 3800);
        this.flashExp("blush", 3500);
      } else {
        this._shy.count = 0;
        this._shiverStarted = now;
        this.play("jiggle", 2800);
        this.speak("chest2", 4000);
        this.flashExp("squint", 4000);
      }
      return;
    }

    // 3) 팔, 치마, 몸통
    if (region === "lower") {
      this.play("tilt", 2000);
      this.speak("lower1", 3600);
    } else if (region === "arm") {
      this.play("tilt", 1800);
      this.speak("arm", 3200);
    } else {
      // body
      const r_rand = Math.random();
      if (r_rand < 0.3) this.play("zeroTwo", 4200);
      else if (r_rand < 0.6) this.play("sexySway", 2500);
      else this.play("winkPose", 2800);
      this.speak("body", 3600);
    }
  };

  // 렌더 및 프레임 업데이트 루프
  private _startLoop = () => {
    const loop = () => {
      if (this._disposed) return;
      this._rafId = requestAnimationFrame(loop);
      this._updateFrame();
    };
    loop();
  };

  private _updateFrame() {
    const now = performance.now();
    const dt = Math.min(0.05, (now - this._lastT) / 1000);
    this._lastT = now;
    const T = now / 1000;

    // 모델 로딩 완료 전에는 빈 씬을 정상 렌더링하고 대기
    if (!this._vrm) {
      this._renderer.render(this._scene, this._camera);
      return;
    }

    const talking = this._bubble.style.opacity === "1";

    // 1. 에너지 및 시선 목표 계산
    const laughing = this._gest.name === "laugh";
    const eTarget = (talking ? 0.85 : 0.6) + (laughing ? 0.4 : 0);
    this._energy += (eTarget - this._energy) * Math.min(1, dt * 1.5);

    let tx: number, ty: number;
    if (now - this._lastMove < 2500 && !talking) {
      const r = this._canvas.getBoundingClientRect();
      tx = clamp((this._mx - (r.left + r.width / 2)) / 600, -1, 1);
      ty = clamp(((r.top + r.height * 0.25) - this._my) / 500, -1, 1);
    } else {
      if (now > this._attn.next) {
        const p = Math.random() < 0.6 ? [0, 0.05] : [(Math.random() - 0.5) * 0.8, (Math.random() - 0.4) * 0.5];
        this._attn.x = p[0];
        this._attn.y = p[1];
        this._attn.next = now + (talking ? 2500 : 3500) + Math.random() * 2500;
      }
      tx = this._attn.x;
      ty = this._attn.y;
    }

    spring(this._ex, tx, dt, 900, 55);
    spring(this._ey, ty, dt, 900, 55);
    spring(this._hx, tx * 0.85, dt, 38, 9.5);
    spring(this._hy, ty * 0.8, dt, 38, 9.5);

    // 2. 립싱크 모음 계산
    let open = 0;
    for (const k of VOW) this._vowel[k] *= Math.max(0, 1 - dt * 14);
    if (this._talk) {
      let t = (now - this._talk.t0) / 1000;
      if (t >= this._talk.total) {
        this._talk = null;
      } else {
        let i = 0;
        while (i < this._talk.syl.length && t > this._talk.syl[i].d) {
          t -= this._talk.syl[i].d;
          i++;
        }
        const s = this._talk.syl[i];
        if (s && s.v) {
          const p = t / s.d;
          const env = Math.pow(Math.sin(Math.PI * Math.min(1, p)), 0.7);
          open = env * s.amp;
          this._vowel[s.v] = Math.max(this._vowel[s.v], open);
        }
      }
    }
    this._mouthOpen += (open - this._mouthOpen) * Math.min(1, dt * 20);

    // 3. 고개 및 몸통 자세 계산
    const isQueen = this._speechStyle === "queen";
    const goal = { lean: isQueen ? 2.5 : 0, headZ: isQueen ? -2.5 : 0, headY: isQueen ? 5.5 : 0, bodyY: 0 };
    const pk = Math.min(1, dt * 2.2);
    for (const key in goal) {
      (this._pose1 as any)[key] += ((goal as any)[key] - (this._pose1 as any)[key]) * pk;
      (this._pose as any)[key] += ((this._pose1 as any)[key] - (this._pose as any)[key]) * pk;
    }

    let yaw = this._hx.x * 22 + noise(T * 0.33, 1) * 6 * this._energy;
    let pitch = this._hy.x * 13 + noise(T * 0.41, 2) * 4.5 * this._energy + this._pose.headY - this._mouthOpen * 1.5;
    let roll = noise(T * 0.27, 3) * 7.5 * this._energy - this._hx.x * this._hy.x * 7 + this._pose.headZ;
    let bodyX = this._hx.x * 8 + noise(T * 0.17, 4) * 5 * this._energy;
    let bodyZ = roll * 0.5 + noise(T * 0.21, 5) * 3 * this._energy;
    let bodyY = this._pose.bodyY + Math.sin(T * 2 * Math.PI / 3.6) * 1.2;
    let lean = this._pose.lean;
    let smile = 0, eyeSmileAdd = 0, eyeClose = 0, mouthAdd = 0;
    let jigglePitch = 0, jiggleYaw = 0, jiggleRoll = 0, hipTwist = 0;
    let winkRAdd = 0, winkLAdd = 0, surprisedAdd = 0, poutAdd = 0, catMouthAdd = 0, extraBlush = 0;

    // 제스처 재생
    if (this._gest.name) {
      const p = (now - this._gest.start) / this._gest.dur;
      if (p >= 1) {
        this._gest.name = null;
      } else {
        const env = Math.sin(Math.PI * p), d = this._gest.dir;
        switch (this._gest.name) {
          case "tilt": roll += 15 * env * d; bodyZ += 6 * env * d; smile += env; break;
          case "sway": bodyZ += Math.sin(p * Math.PI * 6) * 9 * env; roll += Math.sin(p * Math.PI * 6) * 6 * env; smile += env; break;
          case "sexySway":
            smile += env * 0.85; eyeSmileAdd += env * 0.55;
            lean -= 6 * env;
            bodyX += Math.sin(p * Math.PI * 5) * 6.0 * env * d;
            bodyY += Math.abs(Math.sin(p * Math.PI * 5)) * 1.4 * env;
            jiggleYaw += Math.sin(p * Math.PI * 5) * 9.5 * env * d;
            jiggleRoll += Math.cos(p * Math.PI * 5) * 4.2 * env * d;
            jigglePitch += Math.sin(p * Math.PI * 5) * 1.8 * env;
            hipTwist = -Math.sin(p * Math.PI * 5) * 5.5 * env * d;
            break;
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
            break;
          }
          case "winkPose": {
            const h = holdCurve(p, 0.22, 0.78);
            roll += 12.5 * h * d;
            pitch -= 3.5 * h;
            lean -= 6.5 * h;
            bodyZ += 4.5 * h * d;
            smile += 0.9 * h;
            winkRAdd = Math.max(winkRAdd, 0.96 * h);
            catMouthAdd = Math.max(catMouthAdd, 0.45 * h);
            extraBlush = Math.max(extraBlush, 0.65 * h);
            break;
          }
          case "shyCheek": {
            const h = holdCurve(p, 0.20, 0.80);
            const sw = Math.sin(p * Math.PI * 5);
            lean -= 5.0 * h; pitch += 4.5 * h;
            roll += sw * 5.5 * env; bodyZ += sw * 6.0 * env;
            smile += 0.85 * h; eyeSmileAdd += 0.75 * h;
            extraBlush = Math.max(extraBlush, 0.72 * h);
            break;
          }
          case "stretch": {
            const h = holdCurve(p, 0.25, 0.72);
            lean -= 9.5 * h; pitch += 7.0 * h; bodyY += 4.5 * h;
            if (p < 0.72) eyeClose += 0.88 * h; else eyeSmileAdd += 0.85;
            break;
          }
          case "wave": {
            smile += env * 0.95;
            eyeSmileAdd += env * 0.90;
            bodyZ += Math.sin(p * Math.PI * 4) * 2.2 * env;
            roll += Math.sin(p * Math.PI * 2) * 4.5 * env;
            pitch += 2.0 * env;
            break;
          }
        }
      }
    }

    // 대기 제스처 자동 스케줄러 (과도한 팔 꺾임 방지: 차분하고 자연스러운 호흡·스웨이 위주로 12~18초 주기 재생)
    if (!this._gest.name && now > this._nextIdleGesture && now >= this._sulkUntil) {
      const picks = isQueen
        ? ["tilt", "sexySway", "jiggle", "stretch"]
        : ["sexySway", "jiggle", "tilt", "stretch", "shyCheek"];
      const pick = picks[Math.floor(Math.random() * picks.length)];
      const dur = pick === "stretch" ? 3200 : 2500;
      this.play(pick, dur);
      this._nextIdleGesture = now + 10000 + Math.random() * 8000;
    }

    // 자율 유휴 스몰톡 (Idle Smalltalk) 스케줄러 (설정된 혼잣말 모드 및 주기에 맞춰 동작)
    const isSmalltalkEnabled = this._smalltalkEnabled;
    const baseIdleTime =
      this._smalltalkInterval === "rare"
        ? 1200000
        : this._smalltalkInterval === "normal"
        ? 300000
        : 120000;
    const jitterIdleTime =
      this._smalltalkInterval === "rare"
        ? 60000
        : this._smalltalkInterval === "normal"
        ? 30000
        : 20000;

    if (
      isSmalltalkEnabled &&
      this._isAvatarVisible &&
      now > this._nextIdleSpeech &&
      now >= this._sulkUntil &&
      this._bubble.style.opacity !== "1" &&
      now - this._lastSayAt > 12000
    ) {
      this._nextIdleSpeech = now + baseIdleTime + Math.random() * jitterIdleTime;

      // 10% 확률로 대사 없이 귀엽게 모션만 사뿐하게 수행
      if (Math.random() < 0.1) {
        const silentMot = ["sexySway", "jiggle", "tilt", "stretch"][Math.floor(Math.random() * 4)];
        this.play(silentMot, 2500);
        this.flashExp(this._speechStyle === "tsundere" ? "winkL" : "winkR", 1800);
      } else {
        // 현재 진행 중인 제스처가 있다면 해당 제스처의 대사를 우선 선택
        let cat = "idle_chat";
        if (this._gest.name === "tilt") cat = "idle_tilt";
        else if (this._gest.name === "sexySway") cat = "idle_sway";
        else if (this._gest.name === "jiggle") cat = "idle_jiggle";
        else if (this._gest.name === "stretch") cat = "idle_stretch";
        else if (this._gest.name === "shyCheek") cat = "idle_shy";
        else {
          const pool = ["idle_chat", "idle_look", "idle_wink", "idle_sway", "idle_tilt", "idle_stretch", "idle_jiggle", "idle_zerotwo"];
          cat = pool[Math.floor(Math.random() * pool.length)];
        }

        // 대사 카테고리에 맞는 제스처가 아직 없으면 자연스럽게 함께 연동
        if (!this._gest.name) {
          if (cat === "idle_sway" || cat === "idle_zerotwo") this.play("sexySway", 2800);
          else if (cat === "idle_jiggle") this.play("jiggle", 2400);
          else if (cat === "idle_tilt") this.play("tilt", 2500);
          else if (cat === "idle_stretch") this.play("stretch", 3200);
          else if (cat === "idle_wink") {
            this.flashExp(this._speechStyle === "tsundere" ? "winkL" : "winkR", 2000);
          }
        }

        this.speak(cat, 5000);
      }
    }

    // 삐짐(sulk) 각도 보간
    const sk = now < this._sulkUntil ? Math.min(sstep((now - this._sulkStart) / 350), sstep((this._sulkUntil - now) / 1200)) : 0;
    if (sk > 0) {
      const k = Math.min(1, dt * 14);
      this._sulkYaw += (-24 * this._sulkDir - this._sulkYaw) * k;
      this._sulkRoll += (-8 * this._sulkDir - this._sulkRoll) * k;
      yaw = yaw * (1 - sk) + this._sulkYaw * sk;
      roll = roll * (1 - sk) + this._sulkRoll * sk;
      pitch = pitch * (1 - sk) + 10 * sk;
      smile *= 1 - sk;
    }

    yaw = clamp(yaw, -30, 30);
    pitch = clamp(pitch, -30, 30);
    roll = clamp(roll, -30, 30);

    // 본 복원 후 애니메이션 업데이트 (restQuats가 자연스러운 휴식 자세이므로 십자가 깜빡임 완전 소멸)
    for (const bn in this._restQuats) {
      const node = this._getBone(bn);
      if (node && this._restQuats[bn]) node.quaternion.copy(this._restQuats[bn]);
    }
    if (this._mixer) this._mixer.update(dt);

    // 제로투 댄스 절차적 골반
    const ztActive = this._gest.name === "zeroTwo" ? Math.sin(Math.PI * Math.min(1, (now - this._gest.start) / this._gest.dur)) : 0;
    let ztHipX = 0;
    if (ztActive > 0.005) {
      const w = sstep(ztActive);
      const beat = T * 6.1;
      const sw = Math.sin(beat);
      const p2 = Math.sin(beat * 2);
      ztHipX = sw * 0.032 * w;
      this._addBoneRot("hips", 0, 0, sw * 10.5 * w);
      this._addBoneRot("spine", 0.8 * p2 * w, 0, -sw * 6.0 * w);
      this._addBoneRot("chest", 1.5 * p2 * w, 0, -sw * 4.5 * w);
      this._addBoneRot("neck", -2.1 * p2 * w, 0, sw * 1.0 * w);
      this._addBoneRot("head", -2.2 * p2 * w, 0, sw * 1.0 * w);
      smile = Math.max(smile, 0.85 * w);
      eyeSmileAdd = Math.max(eyeSmileAdd, 0.65 * w);
    }

    // 손인사/윙크 팔 제스처 블렌딩 (머리 옆에서 귀엽고 앙증맞게 살랑살랑 흔드는 손인사)
    if (this._gest.name === "wave") {
      const wp = Math.min(1, (now - this._gest.start) / this._gest.dur);
      const wEnv = holdCurve(wp, 0.16, 0.84);
      // 부드럽고 앙증맞은 손목 흔들림 주기
      const osc = Math.sin(wp * Math.PI * 9.0);
      const oscSub = Math.cos(wp * Math.PI * 9.0);
      this._blendPoseBone("rightShoulder", 0, 0, -3, wEnv);
      // 팔을 앞쪽 및 위쪽으로 들어올려 팔꿈치를 안정감 있게 위치
      this._blendPoseBone("rightUpperArm", 35, -20, -46 + osc * 2.0, wEnv);
      // 팔꿈치를 104도 접어올려 손이 가슴/턱이 아닌 정확히 머리·귀 옆에 위치하도록 정렬
      this._blendPoseBone("rightLowerArm", -16, -26, -104 + osc * 4.0, wEnv);
      // 손바닥이 정면을 바라보며 머리 옆에서 앙증맞게 살랑살랑 까딱까딱 흔들림
      this._blendPoseBone("rightHand", -6, -8 + osc * 16.0, oscSub * 11.0, wEnv);
    } else if (this._gest.name === "winkPose") {
      const wp = Math.min(1, (now - this._gest.start) / this._gest.dur);
      const wEnv = holdCurve(wp, 0.22, 0.78);
      // 경례처럼 이마/관자놀이로 올라가지 않고 볼/턱 아래에 손을 살포시 얹는 귀여운 꽃받침 각도
      this._blendPoseBone("rightShoulder", 0, 0, -3, wEnv);
      this._blendPoseBone("rightUpperArm", 22, -18, -32, wEnv);
      this._blendPoseBone("rightLowerArm", -22, -32, -92, wEnv);
      this._blendPoseBone("rightHand", -8, 8, -8, wEnv);
    }

    // 미세 호흡 및 척추/목/머리 적용
    const breath = Math.sin(T * 2 * Math.PI / 3.4);
    this._addBoneRot("hips", 0, Math.cos(T * 0.85) * 1.2, 0);
    if (hipTwist) this._addBoneRot("hips", 0, hipTwist, 0);
    this._addBoneRot("spine", -lean * 0.35 + jigglePitch * 0.30 + breath * 0.6, bodyX * 0.2 + jiggleYaw * 0.35, -bodyZ * 0.35 - jiggleRoll * 0.35);
    this._addBoneRot("chest", -lean * 0.45 + jigglePitch * 0.50 + breath * 1.2, bodyX * 0.25 + jiggleYaw * 0.55, -bodyZ * 0.45 - jiggleRoll * 0.55);

    // 목과 머리 Slerp 부드러운 보간
    this._neckEuler.set((-pitch * 0.35 - jigglePitch * 0.72 - breath * 0.8) * DEG, (yaw * 0.35 - jiggleYaw * 0.75) * DEG, (-roll * 0.35) * DEG, "YXZ");
    this._targetNeckQ.setFromEuler(this._neckEuler);
    this._curNeckQ.slerp(this._targetNeckQ, Math.min(1, dt * 22));
    const neckNode = this._getBone("neck");
    if (neckNode) neckNode.quaternion.multiply(this._curNeckQ);

    this._headEuler.set((-pitch * 0.65 - jigglePitch * 0.72 - breath * 0.8) * DEG, (yaw * 0.65 - jiggleYaw * 0.80) * DEG, (-roll * 0.65) * DEG, "YXZ");
    this._targetHeadQ.setFromEuler(this._headEuler);
    this._curHeadQ.slerp(this._targetHeadQ, Math.min(1, dt * 22));
    const headNode = this._getBone("head");
    if (headNode) headNode.quaternion.multiply(this._curHeadQ);

    if (this._vrm?.scene) {
      this._vrm.scene.position.x = bodyX * 0.0022 + ztHipX;
      this._vrm.scene.position.y = bodyY * 0.0024;
    }

    // 4. 눈동자 LookAt (DSH 원본 1:1 보정)
    const eyeX = clamp(((this._ex.x - this._hx.x) * 0.9 + this._hx.x * 0.2) * 0.6, -0.48, 0.48);
    const eyeY = clamp(((this._ey.x - this._hy.x) * 0.9 + this._hy.x * 0.2) * 0.6, -0.32, 0.32);
    const targetEyeLookX = eyeX * 2.2;
    const targetEyeLookY = eyeY * 1.8;
    this._lookAtTarget.position.x += (targetEyeLookX - this._lookAtTarget.position.x) * Math.min(1, dt * 20);
    this._lookAtTarget.position.y += (targetEyeLookY - this._lookAtTarget.position.y) * Math.min(1, dt * 20);

    // 5. 모프 타깃 합성
    if (now >= this._blink.next && winkRAdd < 0.2 && winkLAdd < 0.2) {
      this._blink.start = now;
      this._blink.next = now + 3000 + Math.random() * 3500;
    }
    const bt = (now - this._blink.start) / 1000;
    const blinkClose = bt < 0.07 ? bt / 0.07 : bt < 0.1 ? 1 : bt < 0.22 ? 1 - (bt - 0.1) / 0.12 : 0;

    for (const name of Object.keys(this._until)) {
      const target = (this._until[name] || 0) > now ? 1 : 0;
      this._weight[name] = (this._weight[name] || 0) + (target - (this._weight[name] || 0)) * Math.min(1, dt * 12);
    }
    const wHeart = this._weight.heart || 0, wBlush = this._weight.blush || 0, wSquint = this._weight.squint || 0, wSmug = this._weight.smug || 0;

    const m: Record<string, number> = {};
    const addM = (k: string, v: number) => { if (v > 0.005) m[k] = Math.min(1, (m[k] || 0) + v); };

    // 립싱크 모음
    const openNow = clamp(this._mouthOpen + mouthAdd, 0, 1);
    if (openNow > 0.01) {
      addM("Fcl_MTH_A", Math.max(this._vowel.A, openNow * 0.35));
      addM("Fcl_MTH_I", this._vowel.I * 0.9);
      addM("Fcl_MTH_U", this._vowel.U * 0.9);
      addM("Fcl_MTH_E", this._vowel.E * 0.9);
      addM("Fcl_MTH_O", this._vowel.O * 0.9);
    }

    // 기본 미소
    const baseSmile = (isQueen ? 0.02 : 0.35) * (1 - sk);
    const smileMth = clamp(baseSmile + smile * 0.5 + wHeart * 0.5 + wBlush * 0.3 + wSmug * 0.6, 0, 0.9) * (1 - openNow * 0.55);
    addM("Fcl_MTH_Fun", smileMth);

    // 윙크 vs 눈깜빡임 (버텍스 찢어짐 및 백안 원천 차단)
    const isWinking = winkRAdd > 0.05 || winkLAdd > 0.05;
    if (isWinking) {
      if (winkRAdd > 0.05) {
        addM("Fcl_EYE_Joy_R", winkRAdd);
        addM("Fcl_EYE_Fun", 0.08); // 반대쪽 눈동자 바깥 쏠림 차단
      }
      if (winkLAdd > 0.05) {
        addM("Fcl_EYE_Joy_L", winkLAdd);
        addM("Fcl_EYE_Fun", 0.08);
      }
      addM("Fcl_BRW_Joy", Math.max(winkRAdd, winkLAdd) * 0.5);
    } else {
      const joyEye = clamp(eyeClose + wSquint + wHeart * 0.65, 0, 0.85);
      addM("Fcl_EYE_Joy", joyEye);
      addM("Fcl_EYE_Close", clamp(blinkClose * (1 - joyEye), 0, 1));
      if (isQueen) {
        addM("Fcl_EYE_Angry", 0.16 * (1 - joyEye));
        addM("Fcl_BRW_Angry", 0.22 * (1 - joyEye));
      } else if (this._speechStyle === "tsundere") {
        addM("Fcl_EYE_Angry", 0.10 * (1 - joyEye));
        addM("Fcl_BRW_Angry", 0.16 * (1 - joyEye));
      }
      addM("Fcl_EYE_Fun", clamp((smile * 0.35 + eyeSmileAdd + wBlush * 0.35) * (1 - joyEye) * (1 - blinkClose), 0, 0.75));
    }

    this._applySmoothMorphs(m, dt);

    if (this._blushMat) {
      this._blushMat.opacity = clamp(Math.max(wBlush * 0.65, extraBlush * 0.6) + (sk > 0 ? sk * 0.45 : 0), 0, 0.78);
    }

    if (this._vrm) this._vrm.update(dt);
    this._renderer.render(this._scene, this._camera);
  }

  public dispose() {
    this._disposed = true;
    cancelAnimationFrame(this._rafId);
    window.removeEventListener("mousemove", this._onMouseMove);
    this._canvas.removeEventListener("pointerdown", this._onPointerDown);
    if (this._bubbleTimer) clearTimeout(this._bubbleTimer);
    try {
      this._renderer.dispose();
      if (this._vrm) VRMUtils.deepDispose(this._vrm.scene);
    } catch (_) {}
    this._canvas.remove();
    this._bubble.remove();
  }
}

