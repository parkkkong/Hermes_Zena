import * as THREE from "three";
import { VRM, VRMLoaderPlugin, VRMUtils } from "@pixiv/three-vrm";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader";
import { VRMAnimation } from "../../lib/VRMAnimation/VRMAnimation";
import { VRMLookAtSmootherLoaderPlugin } from "@/lib/VRMLookAtSmootherLoaderPlugin/VRMLookAtSmootherLoaderPlugin";
import { LipSync } from "../lipSync/lipSync";
import { EmoteController } from "../emoteController/emoteController";
import { Screenplay } from "../messages/messages";

import { VisualLipSync } from "../lipSync/visualLipSync";

/**
 * 3Dキャラクターを管理するクラス
 */
export class Model {
  public vrm?: VRM | null;
  public mixer?: THREE.AnimationMixer;
  public emoteController?: EmoteController;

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
    loader.register(
      (parser) =>
        new VRMLoaderPlugin(parser, {
          lookAtPlugin: new VRMLookAtSmootherLoaderPlugin(parser),
        })
    );

    const gltf = await loader.loadAsync(url);

    const vrm = (this.vrm = gltf.userData.vrm);
    vrm.scene.name = "VRMRoot";

    VRMUtils.rotateVRM0(vrm);
    this.mixer = new THREE.AnimationMixer(vrm.scene);

    this.emoteController = new EmoteController(vrm, this._lookAtTargetParent);
  }

  public unLoadVrm() {
    if (this.vrm) {
      VRMUtils.deepDispose(this.vrm.scene);
      this.vrm = null;
    }
  }

  /**
   * VRMアニメーションを読み込む
   *
   * https://github.com/vrm-c/vrm-specification/blob/master/specification/VRMC_vrm_animation-1.0/README.ja.md
   */
  public async loadAnimation(vrmAnimation: VRMAnimation): Promise<void> {
    const { vrm, mixer } = this;
    if (vrm == null || mixer == null) {
      throw new Error("You have to load VRM first");
    }

    const clip = vrmAnimation.createAnimationClip(vrm);
    const action = mixer.clipAction(clip);
    action.play();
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
   * TTS 음성 재생 및 립싱크/시각적 발화를 즉시 정지합니다.
   */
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
    this.vrm?.update(delta);
  }
}
