import * as THREE from "three";
import { Model } from "./model";
import { loadVRMAnimation } from "@/lib/VRMAnimation/loadVRMAnimation";
import { buildUrl } from "@/utils/buildUrl";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls";
import type { SpeechStyle } from "../speechStyle/speechBank";

/**
 * three.jsを使った3Dビューワー
 *
 * setup()でcanvasを渡してから使う
 */
export class Viewer {
  public isReady: boolean;
  public model?: Model;
  public zoomFactor: number = 1.0;
  public isControlsLocked: boolean = true;
  public is2dMode: boolean = false;
  public currentSpeechStyle: SpeechStyle = "cute";
  public isZeroTwoActive: boolean = false;
  private _pendingCameraState: { px: number; py: number; pz: number; tx: number; ty: number; tz: number; zoom: number } | null = null;

  private _renderer?: THREE.WebGLRenderer;
  private _clock: THREE.Clock;
  private _scene: THREE.Scene;
  private _camera?: THREE.PerspectiveCamera;
  private _cameraControls?: OrbitControls;

  constructor() {
    this.isReady = false;

    // scene
    const scene = new THREE.Scene();
    this._scene = scene;

    // DSH 원본 1:1 조명 레시피 (Directional 0.68, Ambient 0.52 - 화사하고 맑은 피부톤)
    const directionalLight = new THREE.DirectionalLight(0xffffff, 0.68);
    directionalLight.position.set(1.0, 1.2, 1.5).normalize();
    scene.add(directionalLight);

    const ambientLight = new THREE.AmbientLight(0xffffff, 0.52);
    scene.add(ambientLight);

    // animate
    this._clock = new THREE.Clock();
    this._clock.start();
  }

  public loadVrm(url: string) {
    console.log("[Viewer] loadVrm 호출됨, URL:", url);
    if (this.model?.vrm) {
      this.unloadVRM();
    }

    // gltf and vrm
    this.model = new Model(this._camera || new THREE.Object3D());
    this.model.loadVRM(url).then(async () => {
      if (!this.model?.vrm) {
        console.error("[Viewer] loadVRM 완료되었으나 this.model.vrm이 없음!");
        return;
      }
      console.log("[Viewer] VRM 로드 성공! 씬에 추가 중...");

      // Disable frustum culling
      this.model.vrm.scene.traverse((obj) => {
        obj.frustumCulled = false;
      });

      // ★ T-포즈(십자가 팔벌림) 노출 완전 차단 ★
      // 애니메이션이 로드되고 첫 프레임 계산이 끝날 때까지 씬에서 보이지 않게 숨김
      this.model.vrm.scene.visible = false;
      this._scene.add(this.model.vrm.scene);
      console.log("[Viewer] VRM 씬에 추가 완료 (T-포즈 방지를 위해 대기 중), 씬 자식 수:", this._scene.children.length);

      // VRM 씬 추가 즉시 상반신 황금비율 구도로 카메라 0.01초 즉각 정렬
      this.resetCamera();

      // 안전 타임아웃: 네트워크 지연 시에도 최대 1.5초 후에는 안전하게 모델 표시
      const showTimeout = setTimeout(() => {
        if (this.model?.vrm?.scene) {
          this.model.vrm.scene.visible = true;
          console.log("[Viewer] 타임아웃 안전장치로 모델 표시 활성화");
        }
      }, 1500);

      try {
        const vrma = await loadVRMAnimation(buildUrl("/idle_loop.vrma"));
        if (vrma && this.model) {
          await this.model.loadAnimation(vrma);
          this.model.setSpeechStyle(this.currentSpeechStyle);
          this.model.setZeroTwoEnabled(this.isZeroTwoActive);
          console.log("[Viewer] 애니메이션 로드 완료 및 첫 프레임 업데이트 적용");
        }
      } catch (animErr) {
        console.warn("[Viewer] VRMA 애니메이션 로드 실패 또는 건너뜀:", animErr);
      } finally {
        clearTimeout(showTimeout);
        // 애니메이션 준비 완료 즉시 자연스러운 휴식 자세로 짠 하고 표시!
        if (this.model?.vrm?.scene) {
          this.model.vrm.scene.visible = true;
          console.log("[Viewer] ★ T-포즈 없이 자연스러운 자세로 아바타 렌더링 개시 ★");
        }
      }

      // HACK: アニメーションの原点がずれているので再生後にカメラ位置を調整する
      requestAnimationFrame(() => {
        if (this._pendingCameraState) {
          // 저장된 구도가 있으면 resetCamera 대신 복원
          this.setCameraState(this._pendingCameraState);
          this._pendingCameraState = null;
          console.log("[Viewer] 저장된 구도 복원 완료");
        } else {
          this.resetCamera();
          console.log("[Viewer] 카메라 리셋 완료");
        }
      });
    }).catch((err) => {
      console.error("[Viewer] loadVRM 실패:", err);
    });
  }

  public unloadVRM(): void {
    if (this.model?.vrm) {
      this._scene.remove(this.model.vrm.scene);
      this.model?.unLoadVrm();
    }
  }

  public setSpeechStyle(style: SpeechStyle) {
    this.currentSpeechStyle = style;
    this.model?.setSpeechStyle(style);
  }

  public setZeroTwoEnabled(enabled: boolean) {
    this.isZeroTwoActive = enabled;
    this.model?.setZeroTwoEnabled(enabled);
  }

  public triggerZeroTwo(durationMs: number = 4200) {
    this.model?.triggerZeroTwo(durationMs);
  }

  public triggerChestWave(durationMs: number = 2600) {
    this.model?.triggerChestWave(durationMs);
  }

  public triggerSexySway(durationMs: number = 2500) {
    this.model?.triggerSexySway(durationMs);
  }

  public isDancing(): boolean {
    return this.model?.isDancing() ?? false;
  }

  public stopSpeak(): void {
    this.model?.stopSpeak();
  }

  /**
   * Reactで管理しているCanvasを後から設定する
   */
  public setup(canvas: HTMLCanvasElement) {
    const parentElement = canvas.parentElement;
    const width = parentElement?.clientWidth || canvas.width;
    const height = parentElement?.clientHeight || canvas.height;
    // renderer
    this._renderer = new THREE.WebGLRenderer({
      canvas: canvas,
      alpha: true,
      antialias: true,
    });
    this._renderer.setClearColor(0x000000, 0);
    this._scene.background = null;
    this._renderer.outputEncoding = THREE.sRGBEncoding;
    this._renderer.setSize(width, height);
    this._renderer.setPixelRatio(window.devicePixelRatio);

    // camera (DSH 1:1 아이레벨 상반신 초기 뷰포트)
    console.log(`[Viewer] 캔버스 초기 크기: ${width}x${height}, aspect: ${width / height}`);
    this._camera = new THREE.PerspectiveCamera(20.0, width / height, 0.1, 20.0);
    this._camera.position.set(0, 1.25, 1.84);

    // camera controls (초기 타깃을 바닥 0,0,0이 아니라 상반신 1.18로 지정하여 다리만 보이는 현상 방지)
    this._cameraControls = new OrbitControls(
      this._camera,
      this._renderer.domElement
    );
    this._cameraControls.target.set(0, 1.18, 0);
    this._cameraControls.screenSpacePanning = true;
    this._cameraControls.enabled = !this.isControlsLocked;
    this._cameraControls.update();

    this._camera.zoom = this.zoomFactor;
    this._camera.updateProjectionMatrix();

    window.addEventListener("resize", () => {
      this.resize();
    });
    this.isReady = true;
    this.update();
  }

  /**
   * canvasの親要素を参照してサイズを変更する
   */
  public resize() {
    if (!this._renderer) return;

    const parentElement = this._renderer.domElement.parentElement;
    if (!parentElement) return;

    this._renderer.setPixelRatio(window.devicePixelRatio);
    this._renderer.setSize(
      parentElement.clientWidth,
      parentElement.clientHeight
    );

    if (!this._camera) return;
    this._camera.aspect =
      parentElement.clientWidth / parentElement.clientHeight;
    this._camera.updateProjectionMatrix();
    console.log(`[Viewer] 리사이즈: ${parentElement.clientWidth}x${parentElement.clientHeight}`);
  }

  /**
   * VRMのheadノードを参照してカメラ位置を調整する
   */
  public resetCamera() {
    if (!this.model?.vrm) return;
    const vrm = this.model.vrm;
    vrm.scene.updateMatrixWorld(true);

    const headNode = vrm.humanoid?.getNormalizedBoneNode("head");
    const hipsNode = vrm.humanoid?.getNormalizedBoneNode("hips");

    if (headNode) {
      const headWPos = headNode.getWorldPosition(new THREE.Vector3());
      const hipsWPos = hipsNode ? hipsNode.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(headWPos.x, headWPos.y - 0.49, headWPos.z);
      
      // DSH 원본 상반신(머리~허리) 황금비율 카메라 구도 계산
      // 머리 위 여백 0.34m, 허리 아래 0.01m 기준 카메라 Z 거리 및 아이레벨 Y 계산 (앞머리가 눈을 가리지 않는 최적 각도)
      const topY = headWPos.y + 0.34;
      const botY = hipsWPos.y + 0.01;
      const midY = (topY + botY) * 0.5;
      const baseCamZ = ((topY - botY) * 0.5) / Math.tan(10 * Math.PI / 180);
      const baseCamY = midY + 0.02;

      this._camera?.position.set(
        headWPos.x,
        baseCamY,
        headWPos.z + baseCamZ
      );
      this._cameraControls?.target.set(headWPos.x, midY, headWPos.z);
      this._cameraControls?.update();
      if (this._camera) {
        this._camera.zoom = this.zoomFactor;
        this._camera.updateProjectionMatrix();
      }
      console.log(`[Viewer] DSH 아이레벨 카메라 위치: (${this._camera?.position.x.toFixed(2)}, ${this._camera?.position.y.toFixed(2)}, ${this._camera?.position.z.toFixed(2)}), Target Y: ${midY.toFixed(2)}, Zoom: ${this.zoomFactor}`);
    } else {
      console.warn("[Viewer] headNode 없음!");
    }
  }

  public setZoom(zoom: number) {
    this.zoomFactor = zoom;
    if (this._camera) {
      this._camera.zoom = zoom;
      this._camera.updateProjectionMatrix();
    }
  }

  public setControlsLocked(locked: boolean) {
    this.isControlsLocked = locked;
    if (this._cameraControls) {
      this._cameraControls.enabled = !locked;
    }
  }

  /** 다음 VRM 로드 시 적용할 카메라 상태를 예약 (이미 로드되어 있다면 즉시 적용) */
  public setPendingCameraState(state: { px: number; py: number; pz: number; tx: number; ty: number; tz: number; zoom: number } | null) {
    this._pendingCameraState = state;
    if (state && this.model?.vrm) {
      this.setCameraState(state);
    }
  }

  /** 현재 카메라 상태를 객체로 반환 */
  public getCameraState(): { px: number; py: number; pz: number; tx: number; ty: number; tz: number; zoom: number } | null {
    if (!this._camera || !this._cameraControls) return null;
    const p = this._camera.position;
    const t = this._cameraControls.target;
    return {
      px: p.x, py: p.y, pz: p.z,
      tx: t.x, ty: t.y, tz: t.z,
      zoom: this._camera.zoom,
    };
  }

  /** 저장된 카메라 상태를 복원 */
  public setCameraState(state: { px: number; py: number; pz: number; tx: number; ty: number; tz: number; zoom: number }) {
    if (!this._camera || !this._cameraControls) return;
    this._camera.position.set(state.px, state.py, state.pz);
    this._cameraControls.target.set(state.tx, state.ty, state.tz);
    this._camera.zoom = state.zoom;
    this._camera.updateProjectionMatrix();
    this._cameraControls.update();
  }

  public set2dMode(enabled: boolean) {
    const was2d = this.is2dMode;
    this.is2dMode = enabled;
    if (was2d && !enabled) {
      // 3D 모드로 복귀 시 시계 재시작 및 WebGL 렌더 루프 재개
      this._clock.start();
      this.update();
    }
    console.log(`[Viewer] 2D 정적 이미지 모드: ${enabled ? "ON (WebGL 루프 정지, GPU 0%)" : "OFF (3D 렌더러 재개)"}`);
  }

  /** 현재 Three.js 캔버스 화면을 고화질 PNG Data URL로 캡처 */
  public captureImage(): string | null {
    if (!this._renderer || !this._camera) return null;
    this._renderer.render(this._scene, this._camera);
    try {
      return this._renderer.domElement.toDataURL("image/png");
    } catch (e) {
      console.error("[Viewer] 아바타 이미지 캡처 실패:", e);
      return null;
    }
  }

  private _renderCount: number = 0;

  public update = () => {
    // 2D 정적 이미지 모드일 때는 Three.js 렌더 루프를 완전히 멈춰서 GPU 부하 0% 달성
    if (this.is2dMode) {
      return;
    }

    requestAnimationFrame(this.update);
    const delta = this._clock.getDelta();
    // update vrm components
    if (this.model) {
      this.model.update(delta);
    }

    if (this._renderer && this._camera) {
      this._renderer.render(this._scene, this._camera);
      if (this._renderCount++ < 5) {
        console.log(`[Viewer] 프레임 렌더링 중 #${this._renderCount}, 모델 존재: ${!!this.model?.vrm}`);
      }
    }
  };
}
