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

    // DSH 1:1 LookAt 정면 응시 타깃 바인딩 (사시 및 안구 본 과회전 완전 방지)
    const lookAtTarget = new THREE.Object3D();
    // Three.js 카메라 로컬 좌표계에서 전방은 -Z 방향 (렌즈 앞 2.5m 전방 정면 응시)
    lookAtTarget.position.set(0, 0, -2.5);
    this._lookAtTargetParent.add(lookAtTarget);

    if (vrm.lookAt) {
      vrm.lookAt.target = lookAtTarget;
      vrm.lookAt.autoUpdate = true;
      // 안구 본 수평/수직 회전 한계를 4도로 안정화하여 외사시/눈동자 바깥 쏠림 원천 차단
      if (vrm.lookAt.rangeMapHorizontalInner) {
        vrm.lookAt.rangeMapHorizontalInner.outputScale = 4.0;
      }
      if (vrm.lookAt.rangeMapHorizontalOuter) {
        vrm.lookAt.rangeMapHorizontalOuter.outputScale = 4.0;
      }
      if (vrm.lookAt.rangeMapVerticalUp) {
        vrm.lookAt.rangeMapVerticalUp.outputScale = 3.5;
      }
      if (vrm.lookAt.rangeMapVerticalDown) {
        vrm.lookAt.rangeMapVerticalDown.outputScale = 3.5;
      }
    }

    // VRoid 얼굴 메쉬 내 투명 머티리얼(눈동자, 하이라이트, 눈썹, 아이라인) 렌더링 안정화
    // 알파 블렌딩 오류로 눈동자나 눈썹이 흰자위 뒤로 숨어 백안이 되는 현상 원천 차단
    vrm.scene.traverse((obj: THREE.Object3D) => {
      if ((obj as THREE.Mesh).isMesh && (obj as THREE.Mesh).material) {
        const mesh = obj as THREE.Mesh;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of mats) {
          const name = mat.name || "";
          if (
            name.includes("EyeIris") ||
            name.includes("EyeHighlight") ||
            name.includes("FaceBrow") ||
            name.includes("FaceEyeline") ||
            name.includes("FaceEyelash")
          ) {
            mat.depthWrite = false;
            mat.depthTest = true;
          }
        }
      }
    });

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

  public setTtsVolume(volumePercent: number) {
    this._lipSync?.setVolume(volumePercent);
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
    this.mixer?.update(delta);
    // 믹서 갱신 직후, VRM 갱신 직전에 모션 절차적 오프셋 적용
    this.zeroTwoMotion?.update(delta);
    this.vrm?.update(delta);

    // VRM 본/씬 갱신 후, Three.js 렌더 직전에 음성 립싱크 및 DSH 얼굴 모프를 최종 적용
    if (this._lipSync) {
      const { volume } = this._lipSync.update();
      if (volume > 0.05) {
        // 볼륨 신호에 비례하여 자연스럽게 입 벌림(aa) 가중치 적용 (최대 1.0)
        this.emoteController?.lipSync({ aa: Math.min(1.0, volume * 1.5) });
      } else {
        // 무음 구간에서는 립싱크를 해제하여 자연스럽게 입을 닫음
        this.emoteController?.lipSync(null);
      }
    }

    this.emoteController?.update(delta);
  }
}
