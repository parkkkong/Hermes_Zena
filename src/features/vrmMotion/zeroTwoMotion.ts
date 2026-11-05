import * as THREE from "three";
import { VRM } from "@pixiv/three-vrm";

const DEG = Math.PI / 180;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function sstep(x: number): number {
  const c = Math.max(0, Math.min(1, x));
  return c * c * (3 - 2 * c);
}

const MOTION_BONE_NAMES = [
  "hips",
  "spine",
  "chest",
  "upperChest",
  "neck",
  "head",
  "leftUpperLeg",
  "rightUpperLeg",
  "leftLowerLeg",
  "rightLowerLeg",
  "leftUpperArm",
  "rightUpperArm",
] as const;

/**
 * deepseek-harness client.js 1:1 완벽 이식 제로투(Zero Two) 댄스 엔진
 * - restQuats 기준 절대 델타 계산으로 프레임 누적 및 자세 꺾임 100% 차단
 * - Math.sin(PI * progress) 벨커브 엔벨로프로 4.2초간 실키하고 부드러운 8비트 스웨이
 * - hips 본 직접 이동이 아닌 vrm.scene.position.x 이동으로 스켈레톤 분리 방지
 * - 댄스 종료 즉시 restQuats 및 씬 오프셋(0) 원복으로 끝난 후 이상한 자세 완전 제거
 */
export class ZeroTwoMotion {
  private _vrm: VRM;
  private _isActive: boolean = false;
  private _oneShotStart: number = 0;
  private _oneShotDuration: number = 4200;
  private _prevActive: number = 0;
  private _legLength: number = 0.65;
  private _restQuats: Record<string, THREE.Quaternion> = {};

  private _euler = new THREE.Euler(0, 0, 0, "YXZ");
  private _qDelta = new THREE.Quaternion();

  constructor(vrm: VRM) {
    this._vrm = vrm;
    this.captureRestQuats();
    this._estimateLegLength();
  }

  public captureRestQuats() {
    for (const bn of MOTION_BONE_NAMES) {
      const node = this._vrm.humanoid?.getNormalizedBoneNode(bn);
      if (node) {
        this._restQuats[bn] = node.quaternion.clone();
      }
    }
  }

  private _estimateLegLength() {
    const hips = this._vrm.humanoid?.getNormalizedBoneNode("hips");
    const foot = this._vrm.humanoid?.getNormalizedBoneNode("leftFoot") ||
                 this._vrm.humanoid?.getNormalizedBoneNode("rightFoot");
    if (hips && foot) {
      const p1 = hips.getWorldPosition(new THREE.Vector3());
      const p2 = foot.getWorldPosition(new THREE.Vector3());
      const dist = p1.distanceTo(p2);
      if (dist > 0.3 && dist < 1.2) {
        this._legLength = dist;
      }
    }
  }

  public setEnabled(enabled: boolean) {
    this._isActive = enabled;
  }

  public isEnabled(): boolean {
    return this._isActive;
  }

  public triggerOneShot(durationMs: number = 4200) {
    this._oneShotStart = performance.now();
    this._oneShotDuration = durationMs;
  }

  public isDancing(): boolean {
    const now = performance.now();
    const isOneShot = this._oneShotStart > 0 && now - this._oneShotStart < this._oneShotDuration;
    return this._isActive || isOneShot;
  }

  private _addBoneRot(boneName: string, rxDeg: number, ryDeg: number, rzDeg: number) {
    const node = this._vrm.humanoid?.getNormalizedBoneNode(boneName as any);
    const rest = this._restQuats[boneName];
    if (!node || !rest) return;
    this._euler.set(rxDeg * DEG, ryDeg * DEG, rzDeg * DEG, "YXZ");
    this._qDelta.setFromEuler(this._euler);
    node.quaternion.copy(rest).multiply(this._qDelta);
  }

  private _blendBonePose(boneName: string, rxDeg: number, ryDeg: number, rzDeg: number, w: number) {
    const node = this._vrm.humanoid?.getNormalizedBoneNode(boneName as any);
    const rest = this._restQuats[boneName];
    if (!node || !rest) return;
    this._euler.set(rxDeg * DEG, ryDeg * DEG, rzDeg * DEG, "YXZ");
    this._qDelta.setFromEuler(this._euler).premultiply(rest);
    node.quaternion.copy(rest).slerp(this._qDelta, w);
  }

  public resetToRestPose() {
    this._vrm.scene.position.x = 0;
    for (const bn of MOTION_BONE_NAMES) {
      const node = this._vrm.humanoid?.getNormalizedBoneNode(bn as any);
      const rest = this._restQuats[bn];
      if (node && rest) {
        node.quaternion.copy(rest);
      }
    }
  }

  public update(delta: number) {
    const now = performance.now();
    let ztGestureEnv = 0;

    if (this._oneShotStart > 0) {
      const elapsed = now - this._oneShotStart;
      if (elapsed < this._oneShotDuration) {
        // DSH 동일: 시작 0 -> 중간 1 -> 끝 0의 완벽한 반주기 사인벨 엔벨로프
        ztGestureEnv = Math.sin(Math.PI * (elapsed / this._oneShotDuration));
      } else {
        this._oneShotStart = 0;
      }
    }

    const ztActive = Math.max(this._isActive ? 1.0 : 0.0, ztGestureEnv);

    // 댄스가 방금 종료된 경우: 즉시 원래 기본 자세(restQuats) 및 씬 위치 복원
    if (ztActive <= 0.005) {
      if (this._prevActive > 0.005) {
        this.resetToRestPose();
      }
      this._prevActive = 0;
      return;
    }

    this._prevActive = ztActive;
    const w = sstep(ztActive);
    const T = now / 1000;

    // 116 BPM 기준 1싸이클(좌-우 왕복) = 약 1.03초 -> 각속도 ~ 6.1 rad/s
    const beat = T * 6.1;
    const sw = Math.sin(beat);        // 좌우 골반 힙스웨이 (-1 ~ +1)
    const p2 = Math.sin(beat * 2);    // 2배수 가슴 탄력 리듬 (-1 ~ +1)

    // 골반 수평 이동 (스켈레톤 찢김 방지를 위해 scene.position.x에 적용)
    const ztHipX = sw * 0.032 * w;
    this._vrm.scene.position.x = ztHipX;

    // 두 발 땅 고정 역기구학 각도
    const ikLegRollDeg = Math.asin(clamp(ztHipX / this._legLength, -0.35, 0.35)) / DEG;
    const hipRoll = sw * 10.5 * w;

    // 1) 골반: Roll(Z축)만 적용하여 걷는 느낌 없이 깔끔한 힙범프
    this._addBoneRot("hips", 0, 0, hipRoll);

    // 2) 척추/상체: S자 역곡선 아이솔레이션 (과격함 없이 자연스러운 바운스)
    this._addBoneRot("spine", 0.8 * p2 * w, 0, -sw * 6.0 * w);
    this._addBoneRot("chest", 1.5 * p2 * w, 0, -sw * 4.5 * w);
    this._addBoneRot("upperChest", 2.0 * p2 * w, 0, -sw * 2.0 * w);

    // 3) 목/머리: 상체 기울기를 역보상하여 시선을 정면에 안정적으로 유지
    this._addBoneRot("neck", -2.1 * p2 * w, 0, sw * 1.0 * w);
    this._addBoneRot("head", -2.2 * p2 * w, 0, sw * 1.0 * w);

    // 4) 팔: 상체 기울기에 맞춰 치마 관통을 막는 미세 보정
    this._addBoneRot("leftUpperArm", 0, 0, sw * 2.0 * w);
    this._addBoneRot("rightUpperArm", 0, 0, sw * 2.0 * w);

    // 5) 두 발 바닥 고정(Foot-Planting IK): 골반 회전 + 수평 이동을 허벅지에서 역보상
    const legCounterRoll = -hipRoll - ikLegRollDeg;
    this._blendBonePose("leftUpperLeg", 0, 0, legCounterRoll, w);
    this._blendBonePose("rightUpperLeg", 0, 0, legCounterRoll, w);
    this._blendBonePose("leftLowerLeg", 0, 0, 0, w);
    this._blendBonePose("rightLowerLeg", 0, 0, 0, w);
  }
}
