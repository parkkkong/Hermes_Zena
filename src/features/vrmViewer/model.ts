import * as THREE from "three";
import { VRM, VRMLoaderPlugin, VRMUtils } from "@pixiv/three-vrm";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader";
import { VRMAnimation } from "../../lib/VRMAnimation/VRMAnimation";
import { LipSync } from "../lipSync/lipSync";
import { EmoteController } from "../emoteController/emoteController";
import { Screenplay } from "../messages/messages";
import { VisualLipSync } from "../lipSync/visualLipSync";
import type { SpeechStyle } from "../speechStyle/speechBank";
import { ZeroTwoMotion } from "../vrmMotion/zeroTwoMotion";

/**
 * 3Dキャラクターを管理するクラス
 */
export class Model {
  public vrm?: VRM | null;
  public mixer?: THREE.AnimationMixer;
  public emoteController?: EmoteController;
  public zeroTwoMotion?: ZeroTwoMotion;

  private _lookAtTargetParent: THREE.Object3D;
  private _lipSync?: LipSync;
  private _visualSpeakTimeout?: NodeJS.Timeout;
  private _speakResolve: ((value: unknown) => void) | null = null;

  constructor(lookAtTargetParent: THREE.Object3D) {
    this._lookAtTargetParent = lookAtTargetParent;
    this._lipSync = new LipSync(new AudioContext());
  }

  /**
   * 텍스트 입력을 바탕으로 시각적 립싱크를 수행합니다.
   */
  public async visualSpeak(char: string, duration: number) {
    if (!this.emoteController) return;

    // 이전 타이머가 있다면 취소 (중첩 방지)
    if (this._visualSpeakTimeout) {
      clearTimeout(this._visualSpeakTimeout);
    }

    const weights = VisualLipSync.getVowelWeights(char);
    this.emoteController.lipSync(weights);
    
    // 지정된 시간 이후 립싱크 초기화
    this._visualSpeakTimeout = setTimeout(() => {
      this.emoteController?.lipSync(null);
      this._visualSpeakTimeout = undefined;
    }, duration);
  }

  /**
   * 모든 립싱크 동작을 즉시 중단하고 입을 다뭅니다.
   */
  public stopVisualSpeak() {
    if (this._visualSpeakTimeout) {
      clearTimeout(this._visualSpeakTimeout);
      this._visualSpeakTimeout = undefined;
    }
    this.emoteController?.lipSync(null);
  }

  public async loadVRM(url: string): Promise<void> {
    const loader = new GLTFLoader();
    // VRMLookAtSmootherLoaderPlugin 제거: 안구 회전 오류 및 백안 현상 원천 차단
    loader.register((parser) => new VRMLoaderPlugin(parser));

    const gltf = await loader.loadAsync(url);

    const vrm = (this.vrm = gltf.userData.vrm);
    vrm.scene.name = "VRMRoot";

    // LookAt 자동 업데이트 비활성화 및 안구 본 각도 초기화 (정면 유지)
    if (vrm.lookAt) {
      vrm.lookAt.target = undefined;
      vrm.lookAt.autoUpdate = false;
    }
    const leftEye = vrm.humanoid?.getNormalizedBoneNode("leftEye");
    const rightEye = vrm.humanoid?.getNormalizedBoneNode("rightEye");
    if (leftEye) leftEye.quaternion.identity();
    if (rightEye) rightEye.quaternion.identity();

    VRMUtils.rotateVRM0(vrm);
    this.mixer = new THREE.AnimationMixer(vrm.scene);

    this.emoteController = new EmoteController(vrm, this._lookAtTargetParent);
    this.zeroTwoMotion = new ZeroTwoMotion(vrm);
  }

  public unLoadVrm() {
    this.zeroTwoMotion?.resetToRestPose();
    this.zeroTwoMotion = undefined;
    if (this.vrm) {
      VRMUtils.deepDispose(this.vrm.scene);
      this.vrm = null;
    }
  }

  /**
   * VRMアニメーションを読み込む
   */
  public async loadAnimation(vrmAnimation: VRMAnimation): Promise<void> {
    const { vrm, mixer } = this;
    if (vrm == null || mixer == null) {
      throw new Error("You have to load VRM first");
    }

    const clip = vrmAnimation.createAnimationClip(vrm);
    const action = mixer.clipAction(clip);
    action.play();

    // 첫 프레임 업데이트 후 기준 자세(restQuats) 캡처
    mixer.update(0.016);
    vrm.update(0.016);
    this.zeroTwoMotion?.captureRestQuats();
  }

  /**
   * 音声を再生し、リップシンクを行う
   */
  public async speak(buffer: ArrayBuffer, screenplay: Screenplay) {
    this.emoteController?.playEmotion(screenplay.expression);
    await new Promise((resolve) => {
      this._speakResolve = resolve;
      this._lipSync?.playFromArrayBuffer(buffer, () => {
        if (this._speakResolve === resolve) {
          this._speakResolve = null;
        }
        resolve(true);
      });
    });
  }

  /**
   * 성격 모드 및 표정/윙크 제어 (공식 ExpressionManager 기반 안전 연동)
   */
  public setSpeechStyle(style: SpeechStyle) {
    this.emoteController?.setSpeechStyle(style);
  }

  public flashWink(side: "right" | "left" = "right", durationMs: number = 1400) {
    this.emoteController?.flashWink(side, durationMs);
  }

  public flashExpression(tag: string, durationMs: number = 2200) {
    this.emoteController?.flashExpression(tag, durationMs);
  }

  /**
   * 제로투(Zero Two) 댄스 및 절차적 모션 제어
   */
  public setZeroTwoEnabled(enabled: boolean) {
    this.zeroTwoMotion?.setEnabled(enabled);
    if (!enabled) {
      this.zeroTwoMotion?.resetToRestPose();
    }
  }

  public triggerZeroTwo(durationMs: number = 4200) {
    this.zeroTwoMotion?.triggerOneShot(durationMs);
  }

  public triggerChestWave(durationMs: number = 2600) {
    this.zeroTwoMotion?.triggerChestWave(durationMs);
  }

  public triggerSexySway(durationMs: number = 2500) {
    this.zeroTwoMotion?.triggerSexySway(durationMs);
  }

  public isDancing(): boolean {
    return this.zeroTwoMotion?.isDancing() ?? false;
  }

  public stopSpeak() {
    this._lipSync?.stop();
    if (this._speakResolve) {
      this._speakResolve(true);
      this._speakResolve = null;
    }
    this.stopVisualSpeak();
    this.emoteController?.playEmotion("neutral");
  }

  public update(delta: number): void {
    if (this._lipSync) {
      const { volume } = this._lipSync.update();
      // 임계치를 0.1로 높여 노이즈로 인한 잔여 움직임 차단
      if (volume > 0.1) {
        this.emoteController?.lipSync({ aa: volume });
      }
    }

    this.emoteController?.update(delta);
    this.mixer?.update(delta);
    // 믹서 갱신 직후, VRM 갱신 직전에 모션 절차적 오프셋 적용
    this.zeroTwoMotion?.update(delta);
    this.vrm?.update(delta);
  }
}
