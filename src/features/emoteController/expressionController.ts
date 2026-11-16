import * as THREE from "three";
import { VRM } from "@pixiv/three-vrm";
import { AutoLookAt } from "./autoLookAt";
import { LipSyncWeights } from "../lipSync/visualLipSync";
import type { SpeechStyle } from "../speechStyle/speechBank";

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * DSH(deepseek-harness-kr) 원본 1:1 보간 댐퍼 기반 얼굴 표정 및 윙크·눈매 관리 컨트롤러
 * - applySmoothMorphs 댐퍼로 불연속 버텍스 찢어짐 및 모프 팝핑 완전 방지
 * - 윙크 중 Fcl_EYE_Close 중복 충돌을 원천 차단하여 눈 깨짐 0% 실현
 */
export class ExpressionController {
  private _vrm: VRM;
  private _autoLookAt: AutoLookAt;
  private _currentLipSync: LipSyncWeights | null = null;
  private _morphMeshes: THREE.Mesh[] = [];

  private _speechStyle: SpeechStyle = "cute";
  private _currentMorphs: Record<string, number> = {};

  // 윙크 상태
  private _winkingSide: "right" | "left" | null = null;
  private _winkUntil: number = 0;

  // 감정 태그 플래시 상태
  private _activeTag: string | null = null;
  private _tagUntil: number = 0;

  // 자체 눈 깜빡임 타이머 (DSH blink curve 1:1)
  private _blinkTimer: number = 0;
  private _nextBlink: number = performance.now() + 3000;
  private _blinkClose: number = 0;

  constructor(vrm: VRM, camera: THREE.Object3D) {
    this._vrm = vrm;
    this._autoLookAt = new AutoLookAt(vrm, camera);

    // 1. VRoid 얼굴 모프 타깃 수집
    vrm.scene.traverse((obj: any) => {
      if (obj.isMesh && obj.morphTargetDictionary && obj.morphTargetInfluences) {
        this._morphMeshes.push(obj);
      }
    });

    // Three-VRM 기본 expressionManager가 프레임마다 모프 타깃을 0.0으로 리셋(clearAppliedWeight)하는 간섭을 원천 차단
    if (vrm.expressionManager) {
      try {
        vrm.expressionManager.update = () => {};
      } catch (_) {}
    }

    this.setSpeechStyle("cute");
  }

  private static readonly MORPH_ALIASES: Record<string, string[]> = {
    Fcl_MTH_A: ["Fcl_MTH_A", "A", "aa", "MTH_A"],
    Fcl_MTH_I: ["Fcl_MTH_I", "I", "ih", "MTH_I"],
    Fcl_MTH_U: ["Fcl_MTH_U", "U", "ou", "MTH_U"],
    Fcl_MTH_E: ["Fcl_MTH_E", "E", "ee", "MTH_E"],
    Fcl_MTH_O: ["Fcl_MTH_O", "O", "oh", "MTH_O"],
    Fcl_EYE_Close: ["Fcl_EYE_Close", "Blink", "blink", "EYE_Close"],
  };

  private _setMorph(name: string, val: number) {
    // 백안 유발 및 홍채 숨김 위험 모프 원천 차단
    if (name === "Fcl_EYE_Iris_Hide" || name === "Fcl_EYE_Highlight_Hide") {
      val = 0;
    }
    const candidates = ExpressionController.MORPH_ALIASES[name] || [name];
    for (const m of this._morphMeshes) {
      const dict = (m as any).morphTargetDictionary;
      const influences = (m as any).morphTargetInfluences;
      if (dict && influences) {
        for (const c of candidates) {
          const idx = dict[c];
          if (idx !== undefined) {
            influences[idx] = val;
            break;
          }
        }
      }
    }
  }

  /**
   * DSH 원본 프레임 보간 댐퍼 (버텍스 찢어짐 및 팝핑 완전 방지)
   */
  public applySmoothMorphs(targetMap: Record<string, number>, dt: number) {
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

  public setSpeechStyle(style: SpeechStyle) {
    this._speechStyle = style;
  }

  /**
   * DSH 원본 1:1 반달 눈웃음 윙크 (Fcl_EYE_Joy_R / Joy_L)
   * 윙크 중에는 눈 깜빡임(Close)을 0으로 강제하여 버텍스 찢어짐을 원천 차단
   */
  public flashWink(side: "right" | "left" = "right", durationMs: number = 1400) {
    const now = performance.now();
    this._winkingSide = side;
    this._winkUntil = now + durationMs;
  }

  /**
   * 대사 감정 태그 플래시 (하트, 홍조, 얄미운, 어두운, 식은땀, ><)
   */
  public flashExpression(tag: string, durationMs: number = 2200) {
    const now = performance.now();
    this._activeTag = tag;
    this._tagUntil = now + durationMs;
  }

  public playEmotion(_preset: any) {
    // 호환용 더미 (DSH 방식 모프 댐퍼가 실시간 처리)
  }

  public lipSync(weights: LipSyncWeights | null) {
    this._currentLipSync = weights;
  }

  public update(delta: number) {
    const now = performance.now();
    const dt = Math.max(0.001, Math.min(0.1, delta));

    // 1. 눈 깜빡임 주기 계산 (DSH 원본 1:1 블링크 커브: 3~6초 주기, 0.22초 닫힘)
    if (now > this._nextBlink) {
      this._blinkTimer = now;
      this._nextBlink = now + 3200 + Math.random() * 2800;
    }
    const bt = (now - this._blinkTimer) / 1000;
    this._blinkClose = bt < 0.07 ? bt / 0.07 : bt < 0.1 ? 1 : bt < 0.22 ? 1 - (bt - 0.1) / 0.12 : 0;

    // 2. 윙크 상태 확인
    const isWinking = this._winkingSide !== null && now < this._winkUntil;
    if (!isWinking) {
      this._winkingSide = null;
    }

    // 3. 감정 태그 확인
    const isTagActive = this._activeTag !== null && now < this._tagUntil;
    if (!isTagActive) {
      this._activeTag = null;
    }

    // 4. 모프 타깃 맵 조합
    const m: Record<string, number> = {};
    const addM = (k: string, v: number) => {
      if (v > 0.005) {
        m[k] = clamp((m[k] || 0) + v, 0, 1);
      }
    };

    // A. 윙크 vs 깜빡임 분기 (★버텍스 찢어짐 및 외사시 방지 핵심★)
    if (isWinking) {
      // 윙크 중에는 Fcl_EYE_Close를 절대 넣지 않음!
      // 또한 Fcl_EYE_Fun을 최소화(0.08)하여 떠 있는 반대쪽 눈동자가 바깥쪽으로 밀리지 않고 정면을 똑바로 바라보게 함
      const winkR = this._winkingSide === "right" ? 0.95 : 0;
      const winkL = this._winkingSide === "left" ? 0.95 : 0;
      if (winkR > 0) {
        addM("Fcl_EYE_Joy_R", winkR);
        addM("Fcl_EYE_Fun", 0.08);
      }
      if (winkL > 0) {
        addM("Fcl_EYE_Joy_L", winkL);
        addM("Fcl_EYE_Fun", 0.08);
      }
      addM("Fcl_BRW_Joy", 0.50);
    } else {
      // 윙크가 아닐 때만 부드럽게 깜빡임 적용 (Joy와 Close의 합이 1을 넘지 않도록 clamp)
      let joyEye = 0;
      if (this._speechStyle === "cute") {
        joyEye = 0.15;
      }
      if (isTagActive && (this._activeTag === "heart" || this._activeTag === "blush")) {
        joyEye = Math.max(joyEye, 0.40);
      } else if (isTagActive && this._activeTag === "><") {
        joyEye = Math.max(joyEye, 0.70);
      }

      addM("Fcl_EYE_Joy", joyEye);
      const closeVal = clamp(this._blinkClose * (1 - joyEye), 0, 1);
      addM("Fcl_EYE_Close", closeVal);
    }

    // B. 성격 모드별 고유 눈매 / 입매 (안구 왜곡 없는 최적 가중치)
    if (this._speechStyle === "tsundere") {
      addM("Fcl_BRW_Angry", 0.16);
      addM("Fcl_EYE_Angry", 0.10);
      addM("Fcl_MTH_Small", 0.14);
    } else if (this._speechStyle === "queen") {
      addM("Fcl_BRW_Angry", 0.22);
      addM("Fcl_EYE_Angry", 0.16);
      addM("Fcl_MTH_Small", 0.18);
    } else {
      // cute
      addM("Fcl_MTH_Fun", 0.22);
    }

    // C. 감정 태그 추가 모프
    if (isTagActive) {
      const tag = this._activeTag!;
      if (tag === "heart" || tag === "blush") {
        addM("Fcl_BRW_Joy", 0.40);
        addM("Fcl_MTH_Joy", 0.30);
      } else if (tag === "smug" || tag === "dark" || tag === "얄미운") {
        addM("Fcl_BRW_Angry", 0.24);
        addM("Fcl_EYE_Angry", 0.16);
        addM("Fcl_MTH_Small", 0.28);
      } else if (tag === "surprised" || tag === "식은땀") {
        addM("Fcl_EYE_Surprised", 0.45);
        addM("Fcl_BRW_Surprised", 0.45);
        addM("Fcl_MTH_Surprised", 0.30);
      } else if (tag === "><") {
        addM("Fcl_EYE_Joy", 0.80);
        addM("Fcl_MTH_Fun", 0.35);
      }
    }

    // D. 립싱크 (모음 모프)
    if (this._currentLipSync) {
      if (this._currentLipSync.aa) addM("Fcl_MTH_A", this._currentLipSync.aa * 0.75);
      if (this._currentLipSync.ih) addM("Fcl_MTH_I", this._currentLipSync.ih * 0.75);
      if (this._currentLipSync.ou) addM("Fcl_MTH_U", this._currentLipSync.ou * 0.75);
      if (this._currentLipSync.ee) addM("Fcl_MTH_E", this._currentLipSync.ee * 0.75);
      if (this._currentLipSync.oh) addM("Fcl_MTH_O", this._currentLipSync.oh * 0.75);
    }

    // E. DSH 스무딩 댐퍼로 모든 모프를 부드럽게 일괄 적용
    this.applySmoothMorphs(m, dt);
  }
}
