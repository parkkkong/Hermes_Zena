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
  private _autoLookAt: AutoLookAt;
  private _autoBlink?: AutoBlink;
  private _expressionManager?: VRMExpressionManager;
  private _currentEmotion: VRMExpressionPresetName;
  private _currentLipSync: LipSyncWeights | null;

  private _speechStyle: SpeechStyle = "cute";
  private _winkTimeout?: NodeJS.Timeout;
  private _flashTimeout?: NodeJS.Timeout;

  constructor(vrm: VRM, camera: THREE.Object3D) {
    this._autoLookAt = new AutoLookAt(vrm, camera);
    this._currentEmotion = "neutral";
    this._currentLipSync = null;

    if (vrm.expressionManager) {
      this._expressionManager = vrm.expressionManager;
      this._autoBlink = new AutoBlink(vrm.expressionManager);
    }

    this.setSpeechStyle("cute");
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
   * 상큼한 윙크 동작 (오른쪽 / 왼쪽)
   */
  public flashWink(side: "right" | "left" = "right", durationMs: number = 1400) {
    if (!this._expressionManager) return;

    if (this._winkTimeout) {
      clearTimeout(this._winkTimeout);
    }

    const preset: VRMExpressionPresetName =
      side === "right" ? "blinkRight" : "blinkLeft";

    this._expressionManager.setValue(preset, 1.0);
    this._winkTimeout = setTimeout(() => {
      this._expressionManager?.setValue(preset, 0);
      this._winkTimeout = undefined;
    }, durationMs);
  }

  /**
   * 대사 표정 태그 플래시 (하트, 홍조, 얄미운, 어두운 등)
   */
  public flashExpression(tag: string, durationMs: number = 2200) {
    if (!this._expressionManager) return;

    if (this._flashTimeout) {
      clearTimeout(this._flashTimeout);
    }

    let preset: VRMExpressionPresetName = "happy";
    let weight = 0.6;

    if (tag === "heart" || tag === "blush") {
      preset = "happy";
      weight = 0.65;
    } else if (tag === "smug" || tag === "dark") {
      preset = "angry";
      weight = 0.45;
    } else if (tag === "surprised") {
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
