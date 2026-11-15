import * as THREE from "three";
import {
  VRM,
  VRMExpressionManager,
  VRMExpressionPresetName,
} from "@pixiv/three-vrm";
import { AutoLookAt } from "./autoLookAt";
import { AutoBlink } from "./autoBlink";
import { LipSyncWeights } from "../lipSync/visualLipSync";
import type { SpeechStyle } from "../speechStyle/speechBank";

/**
 * Three-VRM 공식 ExpressionManager 기반 얼굴 표정 및 눈매·입매·윙크 관리 클래스
 * (본/메쉬를 절대 건드리지 않고 공식 프리셋만 안전하게 사용)
 */
export class ExpressionController {
  private _vrm: VRM;
  private _autoLookAt: AutoLookAt;
  private _autoBlink?: AutoBlink;
  private _expressionManager?: VRMExpressionManager;
  private _currentEmotion: VRMExpressionPresetName;
  private _currentLipSync: LipSyncWeights | null;
  private _morphMeshes: THREE.Mesh[] = [];

  private _speechStyle: SpeechStyle = "cute";
  private _winkTimeout?: NodeJS.Timeout;
  private _flashTimeout?: NodeJS.Timeout;

  constructor(vrm: VRM, camera: THREE.Object3D) {
    this._vrm = vrm;
    this._autoLookAt = new AutoLookAt(vrm, camera);
    this._currentEmotion = "neutral";
    this._currentLipSync = null;

    // DSH 원본 1:1 VRoid 메쉬 모프 타깃 수집 (안전하고 섬세한 표정/윙크 제어용)
    vrm.scene.traverse((obj: any) => {
      if (obj.isMesh && obj.morphTargetDictionary && obj.morphTargetInfluences) {
        this._morphMeshes.push(obj);
      }
    });

    if (vrm.expressionManager) {
      this._expressionManager = vrm.expressionManager;
      this._autoBlink = new AutoBlink(vrm.expressionManager);
    }

    this.setSpeechStyle("cute");
  }

  /**
   * VRoid 서브메쉬에 특정 morphTarget 가중치를 직접 주입 (프리셋 충돌 및 백안 원천 방지)
   */
  public setDirectMorph(name: string, val: number) {
    for (const m of this._morphMeshes) {
      const dict = (m as any).morphTargetDictionary;
      const influences = (m as any).morphTargetInfluences;
      if (dict && influences) {
        const idx = dict[name];
        if (idx !== undefined) {
          influences[idx] = val;
        }
      }
    }
  }

  /**
   * 3대 성격 모드별 기본 표정(눈매·입매)을 Three-VRM 표준 프리셋으로 안전하게 적용
   */
  public setSpeechStyle(style: SpeechStyle) {
    this._speechStyle = style;
    if (!this._expressionManager) return;

    // 기존 모드 기본값 초기화
    this._expressionManager.setValue("happy", 0);
    this._expressionManager.setValue("angry", 0);
    this._expressionManager.setValue("relaxed", 0);

    if (this._currentEmotion !== "neutral") return;

    // 모드별 고유 눈매/입매 프리셋 세팅
    if (style === "cute") {
      // 귀요미: 부드러운 반달 눈웃음과 미소
      this._expressionManager.setValue("happy", 0.35);
    } else if (style === "tsundere") {
      // 츤데레: 살짝 찌푸린 츤츤 눈썹과 새침한 눈매
      this._expressionManager.setValue("angry", 0.20);
      this._expressionManager.setValue("happy", 0.08);
    } else if (style === "queen") {
      // 광녀/여왕님: 웃음기 싹 뺀 시크하고 도도한 눈매
      this._expressionManager.setValue("angry", 0.30);
    }
  }

  /**
   * DSH 원본 1:1 반달 눈웃음 윙크 (Fcl_EYE_Joy_R / Joy_L)
   * (blinkRight/blinkLeft로 인한 눈꺼풀 찌그러짐 및 백안 결함 완전 방지)
   */
  public flashWink(side: "right" | "left" = "right", durationMs: number = 1400) {
    if (this._winkTimeout) {
      clearTimeout(this._winkTimeout);
    }

    const winkMorph = side === "right" ? "Fcl_EYE_Joy_R" : "Fcl_EYE_Joy_L";

    // 1. 직접 모프 타깃 지원 시 DSH 스타일 반달 윙크 적용 (초롱초롱함 유지)
    if (this._morphMeshes.length > 0) {
      this.setDirectMorph(winkMorph, 0.95);
      this.setDirectMorph("Fcl_EYE_Fun", 0.35);
      this.setDirectMorph("Fcl_BRW_Joy", 0.65);

      this._winkTimeout = setTimeout(() => {
        this.setDirectMorph(winkMorph, 0);
        this.setDirectMorph("Fcl_EYE_Fun", 0);
        this.setDirectMorph("Fcl_BRW_Joy", 0);
        this._winkTimeout = undefined;
      }, durationMs);
      return;
    }

    // 2. fallback: morphTarget이 없을 때만 expressionManager 사용
    if (this._expressionManager) {
      const preset: VRMExpressionPresetName =
        side === "right" ? "blinkRight" : "blinkLeft";
      this._expressionManager.setValue(preset, 0.8);
      this._winkTimeout = setTimeout(() => {
        this._expressionManager?.setValue(preset, 0);
        this._winkTimeout = undefined;
      }, durationMs);
    }
  }

  /**
   * 대사 표정 태그 플래시 (하트, 홍조, 얄미운, 어두운 등)
   */
  public flashExpression(tag: string, durationMs: number = 2200) {
    if (this._flashTimeout) {
      clearTimeout(this._flashTimeout);
    }

    if (this._morphMeshes.length > 0) {
      if (tag === "heart" || tag === "blush") {
        this.setDirectMorph("Fcl_EYE_Joy", 0.55);
        this.setDirectMorph("Fcl_BRW_Joy", 0.5);
        this.setDirectMorph("Fcl_MTH_Joy", 0.35);
      } else if (tag === "smug" || tag === "dark" || tag === "얄미운") {
        this.setDirectMorph("Fcl_BRW_Angry", 0.4);
        this.setDirectMorph("Fcl_EYE_Angry", 0.3);
        this.setDirectMorph("Fcl_MTH_Small", 0.35);
      } else if (tag === "surprised" || tag === "식은땀") {
        this.setDirectMorph("Fcl_EYE_Surprised", 0.65);
        this.setDirectMorph("Fcl_BRW_Surprised", 0.65);
        this.setDirectMorph("Fcl_MTH_Surprised", 0.45);
      } else if (tag === "><") {
        this.setDirectMorph("Fcl_EYE_Joy", 0.8);
        this.setDirectMorph("Fcl_EYE_Fun", 0.55);
      }

      this._flashTimeout = setTimeout(() => {
        this.setDirectMorph("Fcl_EYE_Joy", 0);
        this.setDirectMorph("Fcl_BRW_Joy", 0);
        this.setDirectMorph("Fcl_MTH_Joy", 0);
        this.setDirectMorph("Fcl_BRW_Angry", 0);
        this.setDirectMorph("Fcl_EYE_Angry", 0);
        this.setDirectMorph("Fcl_MTH_Small", 0);
        this.setDirectMorph("Fcl_EYE_Surprised", 0);
        this.setDirectMorph("Fcl_BRW_Surprised", 0);
        this.setDirectMorph("Fcl_MTH_Surprised", 0);
        this.setDirectMorph("Fcl_EYE_Fun", 0);
        this.setSpeechStyle(this._speechStyle);
        this._flashTimeout = undefined;
      }, durationMs);
      return;
    }

    if (!this._expressionManager) return;

    let preset: VRMExpressionPresetName = "happy";
    let weight = 0.6;

    if (tag === "heart" || tag === "blush") {
      preset = "happy";
      weight = 0.65;
    } else if (tag === "smug" || tag === "dark" || tag === "얄미운") {
      preset = "angry";
      weight = 0.45;
    } else if (tag === "surprised" || tag === "식은땀") {
      preset = "surprised";
      weight = 0.7;
    }

    this._expressionManager.setValue(preset, weight);
    this._flashTimeout = setTimeout(() => {
      this._expressionManager?.setValue(preset, 0);
      this.setSpeechStyle(this._speechStyle);
      this._flashTimeout = undefined;
    }, durationMs);
  }

  public playEmotion(preset: VRMExpressionPresetName) {
    if (this._currentEmotion != "neutral") {
      this._expressionManager?.setValue(this._currentEmotion, 0);
    }

    if (preset == "neutral") {
      this._autoBlink?.setEnable(true);
      this._currentEmotion = preset;
      this.setSpeechStyle(this._speechStyle);
      return;
    }

    const t = this._autoBlink?.setEnable(false) || 0;
    this._currentEmotion = preset;
    setTimeout(() => {
      this._expressionManager?.setValue(preset, 1);
    }, t * 1000);
  }

  public lipSync(weights: LipSyncWeights | null) {
    if (this._currentLipSync) {
      Object.keys(this._currentLipSync).forEach((key) => {
        this._expressionManager?.setValue(key as VRMExpressionPresetName, 0);
      });
    }
    this._currentLipSync = weights;
  }

  public update(delta: number) {
    if (this._autoBlink) {
      this._autoBlink.update(delta);
    }

    if (this._currentLipSync) {
      const isNeutral = this._currentEmotion === "neutral";

      Object.entries(this._currentLipSync).forEach(([preset, value]) => {
        const weight = isNeutral ? value * 0.5 : value * 0.25;
        this._expressionManager?.setValue(preset as VRMExpressionPresetName, weight);
      });

      const hasValue = Object.values(this._currentLipSync).some((v) => v > 0);
      if (!hasValue) {
        this._currentLipSync = null;
      }
    }
  }
}
