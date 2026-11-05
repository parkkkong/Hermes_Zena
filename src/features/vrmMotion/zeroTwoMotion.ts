import * as THREE from "three";
import { VRM } from "@pixiv/three-vrm";

const DEG = Math.PI / 180;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

// DSH smootherstep: 천천히 가속해서 머물렀다가 천천히 감속
function smootherstep(x: number): number {
  const c = Math.max(0, Math.min(1, x));
  return c * c * c * (c * (c * 6 - 15) + 10);
}

// DSH holdCurve: 0~a 구간 진입, a~b 구간 유지, b~1 구간 완만한 복귀
function holdCurve(p: number, a: number = 0.25, b: number = 0.72): number {
  if (p < a) return smootherstep(p / a);
  if (p > b) return smootherstep((1 - p) / (1 - b));
  return 1;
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
 * VRM 절차적(Procedural) 모션 제어 엔진
 * 1) 제로투(Zero Two) 116 BPM 힙스웨이 댄스
 * 2) 슬로우 체스트 웨이브(Chest Wave) & 우아한 여운 바운스 (DSH jiggle 1:1 완벽 이식)
 * 3) 좌우 찰랑 스웨이(Sexy Sway) (DSH sexySway 1:1 완벽 이식 - 상체/가슴을 좌우로 크게 흔드는 매혹적 리듬)
 * - restQuats 기준 절대 회전 보장 (프레임 누적 및 굳음 방지)
 * - Three-VRM SpringBone 물리 엔진과 공명하여 가슴·머리칼·리본이 자연스럽게 찰랑임
 */
export class ZeroTwoMotion {
  private _vrm: VRM;
  private _isActive: boolean = false; // 상시 제로투 토글
  private _oneShotStart: number = 0;   // 단발성 제로투 시작 시각
  private _oneShotDuration: number = 4200;

  // 체스트 웨이브(Chest Wave) 상태
  private _waveStart: number = 0;
  private _waveDuration: number = 2600;
  private _waveDir: number = 1;

  // 좌우 찰랑 스웨이(Sexy Sway) 상태
  private _swayStart: number = 0;
  private _swayDuration: number = 2500;
  private _swayDir: number = 1;

  private _prevActive: boolean = false;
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

  /**
   * 부드러운 가슴 흔들림 & 슬로우 체스트 웨이브 모션 1회 발동 (앞뒤 호흡 중심)
   */
  public triggerChestWave(durationMs: number = 2600) {
    this._waveStart = performance.now();
    this._waveDuration = durationMs;
    this._waveDir = Math.random() < 0.5 ? -1 : 1;
  }

  /**
   * 상체와 어깨를 좌우로 크게 리듬감 있게 흔들며 가슴과 머리칼을 찰랑이는 스웨이 모션 (DSH sexySway 1:1)
   */
  public triggerSexySway(durationMs: number = 2500) {
    this._swayStart = performance.now();
    this._swayDuration = durationMs;
    this._swayDir = Math.random() < 0.5 ? -1 : 1;
  }

  public isDancing(): boolean {
    const now = performance.now();
    const isZeroTwoOneShot = this._oneShotStart > 0 && now - this._oneShotStart < this._oneShotDuration;
    const isWaveActive = this._waveStart > 0 && now - this._waveStart < this._waveDuration;
    const isSwayActive = this._swayStart > 0 && now - this._swayStart < this._swayDuration;
    return this._isActive || isZeroTwoOneShot || isWaveActive || isSwayActive;
  }

  private _setBoneRot(boneName: string, rxDeg: number, ryDeg: number, rzDeg: number) {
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

    // 1. 제로투 댄스 엔벨로프 계산
    let ztGestureEnv = 0;
    if (this._oneShotStart > 0) {
      const elapsed = now - this._oneShotStart;
      if (elapsed < this._oneShotDuration) {
        ztGestureEnv = Math.sin(Math.PI * (elapsed / this._oneShotDuration));
      } else {
        this._oneShotStart = 0;
      }
    }
    const ztActive = Math.max(this._isActive ? 1.0 : 0.0, ztGestureEnv);

    // 2. 체스트 웨이브(Chest Wave) 엔벨로프 계산
    let waveEnv = 0;
    let waveP = 0;
    if (this._waveStart > 0) {
      const elapsedWave = now - this._waveStart;
      if (elapsedWave < this._waveDuration) {
        waveP = elapsedWave / this._waveDuration;
        waveEnv = Math.sin(Math.PI * waveP);
      } else {
        this._waveStart = 0;
      }
    }

    // 3. 좌우 찰랑 스웨이(Sexy Sway) 엔벨로프 계산
    let swayEnv = 0;
    let swayP = 0;
    if (this._swayStart > 0) {
      const elapsedSway = now - this._swayStart;
      if (elapsedSway < this._swayDuration) {
        swayP = elapsedSway / this._swayDuration;
        swayEnv = Math.sin(Math.PI * swayP);
      } else {
        this._swayStart = 0;
      }
    }

    const isAnyMotionActive = ztActive > 0.005 || waveEnv > 0.005 || swayEnv > 0.005;

    // 모든 모션 종료 시 즉시 기본 자세 복원
    if (!isAnyMotionActive) {
      if (this._prevActive) {
        this.resetToRestPose();
      }
      this._prevActive = false;
      return;
    }

    this._prevActive = true;

    // A. 제로투 댄스 우선 처리 (상시 또는 원샷 진행 중)
    if (ztActive > 0.005) {
      const w = smootherstep(ztActive);
      const T = now / 1000;
      const beat = T * 6.1;
      const sw = Math.sin(beat);
      const p2 = Math.sin(beat * 2);

      const ztHipX = sw * 0.032 * w;
      this._vrm.scene.position.x = ztHipX;

      const ikLegRollDeg = Math.asin(clamp(ztHipX / this._legLength, -0.35, 0.35)) / DEG;
      const hipRoll = sw * 10.5 * w;

      this._setBoneRot("hips", 0, 0, hipRoll);
      this._setBoneRot("spine", 0.8 * p2 * w, 0, -sw * 6.0 * w);
      this._setBoneRot("chest", 1.5 * p2 * w, 0, -sw * 4.5 * w);
      this._setBoneRot("upperChest", 2.0 * p2 * w, 0, -sw * 2.0 * w);
      this._setBoneRot("neck", -2.1 * p2 * w, 0, sw * 1.0 * w);
      this._setBoneRot("head", -2.2 * p2 * w, 0, sw * 1.0 * w);
      this._setBoneRot("leftUpperArm", 0, 0, sw * 2.0 * w);
      this._setBoneRot("rightUpperArm", 0, 0, sw * 2.0 * w);

      const legCounterRoll = -hipRoll - ikLegRollDeg;
      this._blendBonePose("leftUpperLeg", 0, 0, legCounterRoll, w);
      this._blendBonePose("rightUpperLeg", 0, 0, legCounterRoll, w);
      this._blendBonePose("leftLowerLeg", 0, 0, 0, w);
      this._blendBonePose("rightLowerLeg", 0, 0, 0, w);
      return;
    }

    // B. 좌우 찰랑 스웨이 (상체와 어깨를 좌우로 크게 흔들며 가슴과 머리칼을 좌우로 풍성하게 찰랑임)
    if (swayEnv > 0.005) {
      const cycle = swayP * Math.PI * 5; // 2.5주기 좌우 찰랑 리듬
      const swX = Math.sin(cycle);
      const cwX = Math.cos(cycle);
      const d = this._swayDir;

      // 씬 위치를 좌우로 2.2cm 슬라이드하여 한층 더 다이나믹하고 풍성한 좌우 스텝감
      const ztHipX = swX * 0.022 * swayEnv * d;
      this._vrm.scene.position.x = ztHipX;

      const lean = -5.0 * swayEnv;
      const jiggleYaw = swX * 9.5 * swayEnv * d;      // 상체 좌우 9.5도 시원한 트위스트!
      const jiggleRoll = cwX * 4.2 * swayEnv * d;     // 좌우 4.2도 롤링
      const jigglePitch = swX * 1.8 * swayEnv;
      const hipTwist = -swX * 5.0 * swayEnv * d;      // 골반 반대 방향 5.0도 트위스트

      // 1) 골반: 상체와 반대 위상으로 트위스트하여 S자 라인 형성
      this._setBoneRot("hips", 0, hipTwist, -cwX * 1.5 * swayEnv * d);

      // 2) 척추/허리: 중심을 탄탄하게 잡아주는 S자 비틀림
      const spinePitch = -lean * 0.35 + jigglePitch * 0.30;
      const spineYaw = jiggleYaw * 0.35;
      const spineRoll = -jiggleRoll * 0.35;
      this._setBoneRot("spine", spinePitch, spineYaw, spineRoll);

      // 3) 가슴(Chest): 좌우로 시원하게 9.5도 회전하며 SpringBone 좌우 스윙 유도
      const chestPitch = -lean * 0.45 + jigglePitch * 0.50;
      const chestYaw = jiggleYaw * 0.55;
      const chestRoll = -jiggleRoll * 0.55;
      this._setBoneRot("chest", chestPitch, chestYaw, chestRoll);

      // 4) 상부 흉곽(UpperChest): 쇄골과 어깨 라인의 풍성한 좌우 흔들림
      const upPitch = jigglePitch * 0.65;
      const upYaw = jiggleYaw * 0.65;
      const upRoll = -jiggleRoll * 0.45;
      this._setBoneRot("upperChest", upPitch, upYaw, upRoll);

      // 5) 목과 머리: 상체 좌우 트위스트를 역보상하여 시선을 정면에 편안하게 고정
      const neckPitch = -chestPitch * 0.35;
      const neckYaw = -jiggleYaw * 0.45;
      const neckRoll = jiggleRoll * 0.35;
      this._setBoneRot("neck", neckPitch, neckYaw, neckRoll);

      const headPitch = -upPitch * 0.45;
      const headYaw = -jiggleYaw * 0.50;
      const headRoll = jiggleRoll * 0.45;
      this._setBoneRot("head", headPitch, headYaw, headRoll);

      // 6) 팔: 상체 회전에 맞춰 치마를 뚫지 않도록 좌우 미세 수평 보정
      this._setBoneRot("leftUpperArm", 0, swX * 2.0 * swayEnv * d, 0);
      this._setBoneRot("rightUpperArm", 0, swX * 2.0 * swayEnv * d, 0);

      // 7) 다리는 바닥에 단정하게 고정
      this._blendBonePose("leftUpperLeg", 0, 0, 0, 1);
      this._blendBonePose("rightUpperLeg", 0, 0, 0, 1);
      return;
    }

    // C. 슬로우 체스트 웨이브 (우아하고 부드러운 가슴 S자 호흡 & 앞뒤 여운 바운스)
    if (waveEnv > 0.005) {
      this._vrm.scene.position.x = 0;
      const h = holdCurve(waveP, 0.25, 0.72);
      const wave = Math.sin(waveP * Math.PI * 3.5);
      const subWave = Math.cos(waveP * Math.PI * 3.5);
      const d = this._waveDir;

      // 과격하지 않고 아주 부드럽고 자연스러운 각도 설정
      const lean = -4.0 * h;                                // 미세한 앞기울임 (단정함 유지)
      const jigglePitch = (wave * 2.2 - 0.8 * h) * waveEnv; // 가슴 S자 호흡 피치
      const jiggleRoll = subWave * 1.8 * waveEnv * d;       // 좌우 살랑거리는 롤
      const jiggleYaw = wave * 2.2 * waveEnv * d;           // 자연스러운 상체 트위스트
      const roll = subWave * 1.5 * waveEnv * d;

      // 1) 척추/허리: 중심을 받쳐주는 완만한 지지
      const spinePitch = -lean * 0.35 + jigglePitch * 0.30;
      const spineYaw = jiggleYaw * 0.35;
      const spineRoll = -jiggleRoll * 0.35;
      this._setBoneRot("spine", spinePitch, spineYaw, spineRoll);

      // 2) 가슴(Chest): 부드러운 볼륨감과 스프링본 탄력 유도
      const chestPitch = -lean * 0.45 + jigglePitch * 0.50;
      const chestYaw = jiggleYaw * 0.55;
      const chestRoll = -jiggleRoll * 0.55;
      this._setBoneRot("chest", chestPitch, chestYaw, chestRoll);

      // 3) 상부 흉곽(UpperChest): 쇄골 라인의 우아한 호흡 곡선
      const upPitch = jigglePitch * 0.65;
      const upYaw = jiggleYaw * 0.65;
      const upRoll = -jiggleRoll * 0.45;
      this._setBoneRot("upperChest", upPitch, upYaw, upRoll);

      // 4) 목과 머리: 상체 웨이브를 부드럽게 역보상하여 시선을 정면에 편안하게 고정
      const neckPitch = -chestPitch * 0.45;
      const neckYaw = -chestYaw * 0.45;
      const neckRoll = (-roll * 0.35 + jiggleRoll * 0.5) * 0.5;
      this._setBoneRot("neck", neckPitch, neckYaw, neckRoll);

      const headPitch = -upPitch * 0.55;
      const headYaw = -upYaw * 0.55;
      const headRoll = (-roll * 0.5 + jiggleRoll * 0.6) * 0.5;
      this._setBoneRot("head", headPitch, headYaw, headRoll);

      // 5) 골반과 다리는 바닥에 단정하게 고정
      this._setBoneRot("hips", 0, 0, 0);
      this._blendBonePose("leftUpperLeg", 0, 0, 0, 1);
      this._blendBonePose("rightUpperLeg", 0, 0, 0, 1);
    }
  }
}
