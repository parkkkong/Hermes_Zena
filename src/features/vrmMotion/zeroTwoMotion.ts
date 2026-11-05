import * as THREE from "three";
import { VRM } from "@pixiv/three-vrm";

const DEG = Math.PI / 180;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function smoothstep(min: number, max: number, value: number): number {
  const x = Math.max(0, Math.min(1, (value - min) / (max - min)));
  return x * x * (3 - 2 * x);
}

/**
 * 두 발 고정(Foot-Planting IK) 기반 무결점 제로투(Zero Two) 절차적 댄스 컨트롤러
 * - 팔/어깨는 VRMA 기본 아이들 자세를 유지하여 어깨 탈골/꺾임 원천 차단
 * - 안구 본 및 표정은 절대 건드리지 않아 백안/사시/얼굴 깨짐 발생 불가능
 * - 골반 수평 이동(ztHipX)과 허벅지 역회전(ikLegRollDeg)으로 두 발이 바닥에 완벽 고정
 */
export class ZeroTwoMotion {
  private _vrm: VRM;
  private _isActive: boolean = false;
  private _oneShotUntil: number = 0;
  private _weight: number = 0;
  private _time: number = 0;
  private _legLength: number = 0.65;

  private _euler = new THREE.Euler(0, 0, 0, "YXZ");
  private _qDelta = new THREE.Quaternion();

  constructor(vrm: VRM) {
    this._vrm = vrm;
    this._estimateLegLength();
  }

  private _estimateLegLength() {
    const hips = this._vrm.humanoid?.getNormalizedBoneNode("hips");
    const foot = this._vrm.humanoid?.getNormalizedBoneNode("leftFoot");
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
    this._oneShotUntil = performance.now() + durationMs;
  }

  public isDancing(): boolean {
    return this._isActive || performance.now() < this._oneShotUntil || this._weight > 0.01;
  }

  private _addBoneRot(boneName: any, rxDeg: number, ryDeg: number, rzDeg: number) {
    const node = this._vrm.humanoid?.getNormalizedBoneNode(boneName);
    if (!node) return;
    this._euler.set(rxDeg * DEG, ryDeg * DEG, rzDeg * DEG, "YXZ");
    this._qDelta.setFromEuler(this._euler);
    node.quaternion.multiply(this._qDelta);
  }

  public update(delta: number) {
    const now = performance.now();
    const isOneShotActive = now < this._oneShotUntil;
    const targetWeight = this._isActive || isOneShotActive ? 1.0 : 0.0;

    // 부드러운 가중치 보간 (Fade In / Fade Out, 약 0.35초 소요)
    if (this._weight < targetWeight) {
      this._weight = Math.min(targetWeight, this._weight + delta * 2.8);
    } else if (this._weight > targetWeight) {
      this._weight = Math.max(targetWeight, this._weight - delta * 2.8);
    }

    if (this._weight <= 0.001) {
      this._time = 0;
      return;
    }

    this._time += delta;
    const w = smoothstep(0, 1, this._weight);

    // 116 BPM 제로투 리듬: 1주기(좌우 왕복) 약 1.03초 -> 각속도 ~ 6.1 rad/s
    const beat = this._time * 6.1;
    const sw = Math.sin(beat);        // 좌우 골반 힙스웨이 (-1 ~ +1)
    const p2 = Math.sin(beat * 2);    // 2배수 가슴 탄력 바운스 (-1 ~ +1)

    // 골반 수평 이동 (발이 뜨지 않도록 상하는 0)
    const ztHipX = sw * 0.032 * w;
    const hipsNode = this._vrm.humanoid?.getNormalizedBoneNode("hips");
    if (hipsNode) {
      hipsNode.position.x += ztHipX;
    }

    // 발바닥 고정 역기구학(Foot-Planting IK) 각도
    const ikLegRollDeg = Math.asin(clamp(ztHipX / this._legLength, -0.35, 0.35)) / DEG;
    const hipRoll = sw * 10.5 * w;

    // 1) 골반(hips): Roll Z축 튕기기
    this._addBoneRot("hips", 0, 0, hipRoll);

    // 2) 척추/상체: S자 역곡선 아이솔레이션 (골반 반대 방향 롤 + 2배수 바운스)
    this._addBoneRot("spine", 0.8 * p2 * w, 0, -sw * 6.0 * w);
    this._addBoneRot("chest", 1.5 * p2 * w, 0, -sw * 4.5 * w);
    this._addBoneRot("upperChest", 2.0 * p2 * w, 0, -sw * 2.0 * w);

    // 3) 목/머리: 시선 수평 유지 (기울기 보정)
    this._addBoneRot("neck", -2.1 * p2 * w, 0, sw * 1.0 * w);
    this._addBoneRot("head", -2.2 * p2 * w, 0, sw * 1.0 * w);

    // 4) 다리(UpperLeg): 발바닥 바닥 고정 역회전
    const legCounterRoll = -hipRoll - ikLegRollDeg;
    this._addBoneRot("leftUpperLeg", 0, 0, legCounterRoll);
    this._addBoneRot("rightUpperLeg", 0, 0, legCounterRoll);
  }
}
