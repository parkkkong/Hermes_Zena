import * as THREE from "three";
import { VRM } from "@pixiv/three-vrm";
/**
 * 目線を制御するクラス
 *
 * 카메라/위치 추적 없이 lookAt 비활성화.
 * 눈 동작은 VRM 애니메이션(idle_loop.vrma)이 자연스럽게 제어.
 */
export class AutoLookAt {
  constructor(vrm: VRM, _camera: THREE.Object3D) {
    // lookAt 추적을 끄면 애니메이션이 눈을 자연스럽게 제어
    if (vrm.lookAt) {
      vrm.lookAt.target = undefined;
    }
  }
}
