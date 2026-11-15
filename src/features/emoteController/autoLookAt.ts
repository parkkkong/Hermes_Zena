import * as THREE from "three";
import { VRM } from "@pixiv/three-vrm";

/**
 * 눈동자 및 시선을 제어하는 클래스
 * VRM 1.0 안구 본 회전 충돌 및 백안 현상 방지를 위해
 * lookAt 자동 추적을 끄고 정면 시선을 유지합니다.
 */
export class AutoLookAt {
  constructor(vrm: VRM, camera: THREE.Object3D) {
    if (vrm.lookAt && !vrm.lookAt.target) {
      const target = new THREE.Object3D();
      camera.add(target);
      vrm.lookAt.target = target;
      vrm.lookAt.autoUpdate = true;
    }
  }
}
