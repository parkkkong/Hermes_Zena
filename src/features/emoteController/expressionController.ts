import * as THREE from "three";
import {
  VRM,
  VRMExpressionManager,
  VRMExpressionPresetName,
} from "@pixiv/three-vrm";
import { AutoLookAt } from "./autoLookAt";
import { AutoBlink } from "./autoBlink";

import { VisualLipSync, LipSyncWeights } from "../lipSync/visualLipSync";

/**
 * Expression을 관리するクラス
 */
export class ExpressionController {
  private _autoLookAt: AutoLookAt;
  private _autoBlink?: AutoBlink;
  private _expressionManager?: VRMExpressionManager;
  private _currentEmotion: VRMExpressionPresetName;
  private _currentLipSync: LipSyncWeights | null;

  constructor(vrm: VRM, camera: THREE.Object3D) {
    this._autoLookAt = new AutoLookAt(vrm, camera);
    this._currentEmotion = "neutral";
    this._currentLipSync = null;
    if (vrm.expressionManager) {
      this._expressionManager = vrm.expressionManager;
      this._autoBlink = new AutoBlink(vrm.expressionManager);
    }
  }

  public playEmotion(preset: VRMExpressionPresetName) {
    if (this._currentEmotion != "neutral") {
      this._expressionManager?.setValue(this._currentEmotion, 0);
    }

    if (preset == "neutral") {
      this._autoBlink?.setEnable(true);
      this._currentEmotion = preset;
      return;
    }

    const t = this._autoBlink?.setEnable(false) || 0;
    this._currentEmotion = preset;
    setTimeout(() => {
      this._expressionManager?.setValue(preset, 1);
    }, t * 1000);
  }

  public lipSync(weights: LipSyncWeights | null) {
    // 기존 가중치 초기화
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

      // 모든 가중치가 0인 경우 상태 초기화 (리소스 절약)
      const hasValue = Object.values(this._currentLipSync).some(v => v > 0);
      if (!hasValue) {
        this._currentLipSync = null;
      }
    }
  }
}

