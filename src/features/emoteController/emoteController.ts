import * as THREE from "three";
import { VRM, VRMExpressionPresetName } from "@pixiv/three-vrm";
import { ExpressionController } from "./expressionController";
import { LipSyncWeights } from "../lipSync/visualLipSync";
import type { SpeechStyle } from "../speechStyle/speechBank";

/**
 * 감정 표현 및 표정(Expression), 립싱크를 총괄 제어하는 컨트롤러
 */
export class EmoteController {
  private _expressionController: ExpressionController;

  constructor(vrm: VRM, camera: THREE.Object3D) {
    this._expressionController = new ExpressionController(vrm, camera);
  }

  public playEmotion(preset: VRMExpressionPresetName) {
    this._expressionController.playEmotion(preset);
  }

  public lipSync(weights: LipSyncWeights | null) {
    this._expressionController.lipSync(weights);
  }

  public setSpeechStyle(style: SpeechStyle) {
    this._expressionController.setSpeechStyle(style);
  }

  public flashWink(side: "right" | "left" = "right", durationMs: number = 1400) {
    this._expressionController.flashWink(side, durationMs);
  }

  public flashExpression(tag: string, durationMs: number = 2200) {
    this._expressionController.flashExpression(tag, durationMs);
  }

  public update(delta: number) {
    this._expressionController.update(delta);
  }
}
