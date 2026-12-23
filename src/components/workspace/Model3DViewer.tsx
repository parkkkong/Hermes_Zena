import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls";
import { PointerLockControls } from "three/examples/jsm/controls/PointerLockControls";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment";

type Props = {
  url: string;
  title: string;
};

type NavMode = "orbit" | "fps";
type FpsStyle = "fly" | "walk";
type AnimMode = "launch" | "idle" | "off";

type SceneMetrics = {
  center: THREE.Vector3;
  size: THREE.Vector3;
  radius: number;
  minY: number;
  isLargeScene: boolean;
  boundsMin: THREE.Vector3;
  boundsMax: THREE.Vector3;
};

export const Model3DViewer = ({ url, title }: Props) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasHostRef = useRef<HTMLDivElement | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [navMode, setNavMode] = useState<NavMode>("orbit");
  const [fpsStyle, setFpsStyle] = useState<FpsStyle>("fly");
  const [isLocked, setIsLocked] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [meshStats, setMeshStats] = useState<string>("");
  const [hasMechaRig, setHasMechaRig] = useState(false);
  const [animMode, setAnimMode] = useState<AnimMode>("launch");
  const [launchPhaseLabel, setLaunchPhaseLabel] = useState<string>("");

  const navModeRef = useRef<NavMode>("orbit");
  const fpsStyleRef = useRef<FpsStyle>("fly");
  const animModeRef = useRef<AnimMode>("launch");
  const resetAnimRef = useRef<(() => void) | null>(null);
  const presetFnRef = useRef<((idx: number) => void) | null>(null);
  const lockFnRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    navModeRef.current = navMode;
  }, [navMode]);

  useEffect(() => {
    fpsStyleRef.current = fpsStyle;
  }, [fpsStyle]);

  useEffect(() => {
    animModeRef.current = animMode;
  }, [animMode]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    setLoading(true);
    setError(null);
    setIsLocked(false);

    const width = Math.max(host.clientWidth, 320);
    const height = Math.max(host.clientHeight, 320);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b1017);

    const camera = new THREE.PerspectiveCamera(52, width / height, 0.05, 500);
    camera.position.set(0, 2.5, 14);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    // Realistic PBR IBL environment so gold, chrome, gunmetal, and painted armor gleam!
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;

    host.innerHTML = "";
    host.appendChild(renderer.domElement);

    // Hangar / Studio real-time lighting rig
    const hemi = new THREE.HemisphereLight(0xdbeaff, 0x202833, 0.85);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xf0f7ff, 1.65);
    keyLight.position.set(6, 22, 12);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 60;
    keyLight.shadow.camera.left = -14;
    keyLight.shadow.camera.right = 14;
    keyLight.shadow.camera.top = 24;
    keyLight.shadow.camera.bottom = -4;
    keyLight.shadow.bias = -0.0004;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xa4c6ee, 0.75);
    fillLight.position.set(-10, 10, 14);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xffcf94, 0.55);
    rimLight.position.set(0, 14, -10);
    scene.add(rimLight);

    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.enableDamping = true;
    orbit.dampingFactor = 0.08;
    orbit.maxDistance = 120;

    const pointerLock = new PointerLockControls(camera, renderer.domElement);
    const onLock = () => {
      setIsLocked(true);
      setNavMode("fps");
      navModeRef.current = "fps";
      orbit.enabled = false;
    };
    const onUnlock = () => {
      setIsLocked(false);
    };
    pointerLock.addEventListener("lock", onLock);
    pointerLock.addEventListener("unlock", onUnlock);

    lockFnRef.current = () => {
      orbit.enabled = false;
      setNavMode("fps");
      navModeRef.current = "fps";
      pointerLock.lock();
    };

    const metrics: SceneMetrics = {
      center: new THREE.Vector3(0, 2, 0),
      size: new THREE.Vector3(4, 4, 4),
      radius: 4,
      minY: 0,
      isLargeScene: false,
      boundsMin: new THREE.Vector3(-50, -50, -50),
      boundsMax: new THREE.Vector3(50, 50, 50),
    };

    const clampCameraInside = () => {
      if (!metrics.isLargeScene) return;
      camera.position.x = THREE.MathUtils.clamp(camera.position.x, metrics.boundsMin.x, metrics.boundsMax.x);
      camera.position.y = THREE.MathUtils.clamp(camera.position.y, metrics.boundsMin.y, metrics.boundsMax.y);
      camera.position.z = THREE.MathUtils.clamp(camera.position.z, metrics.boundsMin.z, metrics.boundsMax.z);
    };

    const applyPreset = (idx: number) => {
      const { center, size, radius, minY, isLargeScene } = metrics;
      if (isLargeScene) {
        // Large architectural / mecha hangar scene (18m Gundam inside 22x26x24m hangar)
        if (idx === 1) {
          // Ground technician full-body low-angle hero shot (feet to V-fin + liftoff headroom!)
          camera.position.set(0, minY + 1.65, 20.8);
          orbit.target.set(0, minY + 9.6, 0);
        } else if (idx === 2) {
          // 2nd-tier catwalk overlook inside walls
          camera.position.set(7.4, minY + 9.5, 6.5);
          orbit.target.set(0, minY + 10.5, 0);
        } else if (idx === 3) {
          // Head / chest close-up
          camera.position.set(2.2, minY + 15.8, 5.4);
          orbit.target.set(0, minY + 15.6, 0);
        } else {
          // Full heroic front view safely inside hangar
          camera.position.set(0, minY + 2.6, 12.2);
          orbit.target.set(0, minY + 9.6, 0);
        }
      } else {
        const dist = Math.max(radius * 2.4, 1.5);
        if (idx === 1) {
          camera.position.set(0, center.y, center.z + dist);
        } else if (idx === 2) {
          camera.position.set(dist * 0.75, center.y + dist * 0.45, center.z + dist * 0.75);
        } else if (idx === 3) {
          camera.position.set(0, center.y + dist * 0.2, center.z + dist * 0.55);
        } else {
          camera.position.set(dist * 0.65, center.y + dist * 0.35, center.z + dist * 0.85);
        }
        orbit.target.copy(center);
      }
      clampCameraInside();
      camera.lookAt(orbit.target);
      orbit.update();
    };
    presetFnRef.current = applyPreset;

    // Optional articulated mecha rig (auto-detected by object naming)
    type DustParticle = {
      footX: number;
      angle: number;
      speed: number;
      rise: number;
      jitter: number;
      phase: number;
    };

    type GripperPair = {
      frontClaw: THREE.Group;
      backClaw: THREE.Group;
      sideSign: number; // -1 for left arm, +1 for right arm
    };

    type MechaRig = {
      mechaRoot: THREE.Group;
      torsoPivot: THREE.Group;
      headPivot: THREE.Group;
      armLPivot: THREE.Group;
      armRPivot: THREE.Group;
      clampLeft: THREE.Group;
      clampRight: THREE.Group;
      clampSlideLeft: THREE.Group;
      clampSlideRight: THREE.Group;
      grippers: GripperPair[];
      torsoBaseY: number;
      sensorMats: THREE.MeshStandardMaterial[];
      thrusterJets: THREE.Group[];
      thrusterLight: THREE.PointLight;
      thrusterCoreMats: THREE.MeshBasicMaterial[];
      thrusterOuterMats: THREE.MeshBasicMaterial[];
      dustPoints: THREE.Points;
      dustMat: THREE.PointsMaterial;
      dustPosAttr: THREE.BufferAttribute;
      dustParticles: DustParticle[];
      dustTex: THREE.CanvasTexture;
      eyeFlareSprite: THREE.Sprite;
      eyeFlareMat: THREE.SpriteMaterial;
      eyeLight: THREE.PointLight;
      eyeFlareTex: THREE.CanvasTexture;
    };
    let mechaRig: MechaRig | null = null;
    setHasMechaRig(false);

    // Load GLB
    const loader = new GLTFLoader();
    let disposed = false;
    loader.load(
      url,
      (gltf) => {
        if (disposed) return;
        const root = gltf.scene;
        let meshCount = 0;
        let triCount = 0;

        // Hide any volumetric fog bounding box meshes that might exist in old GLBs
        const toHide: THREE.Object3D[] = [];
        root.traverse((obj) => {
          if (obj.name.startsWith("VOL_")) {
            toHide.push(obj);
            return;
          }
          const mesh = obj as THREE.Mesh;
          if (mesh.isMesh) {
            meshCount += 1;
            const geom = mesh.geometry;
            if (geom.index) triCount += geom.index.count / 3;
            else if (geom.attributes.position) triCount += geom.attributes.position.count / 3;
            mesh.castShadow = true;
            mesh.receiveShadow = true;

            // Boost environment reflections slightly on metallic PBR materials
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            for (const m of mats) {
              if (m instanceof THREE.MeshStandardMaterial) {
                m.envMapIntensity = m.metalness > 0.5 ? 1.35 : 0.75;
                m.needsUpdate = true;
              }
            }
          }
        });
        for (const h of toHide) h.visible = false;

        scene.add(root);

        const box = new THREE.Box3().setFromObject(root);
        box.getCenter(metrics.center);
        box.getSize(metrics.size);
        const sphere = new THREE.Sphere();
        box.getBoundingSphere(sphere);
        metrics.radius = Math.max(sphere.radius, 0.5);
        metrics.minY = box.min.y;
        metrics.isLargeScene = metrics.size.y > 10.0;

        if (metrics.isLargeScene) {
          // Keep left/right/back/floor/ceiling inside hangar, while allowing wide zoom-out on the open front (+Z)!
          metrics.boundsMin.set(box.min.x + 1.4, box.min.y + 0.75, box.min.z + 1.6);
          metrics.boundsMax.set(box.max.x - 1.4, box.max.y - 1.6, box.max.z + 18.0);
          orbit.maxDistance = 36.0;
          orbit.minDistance = 1.2;
          orbit.zoomSpeed = 1.35;

          scene.fog = new THREE.FogExp2(0x0d1520, 0.0085);

          // Interior hangar spotlights & practical lights
          const pTopL = new THREE.PointLight(0xd8eeff, 2.4, 42, 1.15);
          pTopL.position.set(-4.8, metrics.minY + 19.5, 3.0);
          scene.add(pTopL);
          const pTopR = new THREE.PointLight(0xd8eeff, 2.4, 42, 1.15);
          pTopR.position.set(4.8, metrics.minY + 19.5, 3.0);
          scene.add(pTopR);
          const pFront = new THREE.PointLight(0xeef5ff, 1.4, 34, 1.2);
          pFront.position.set(0, metrics.minY + 11.5, 9.5);
          scene.add(pFront);
          const pWarmL = new THREE.PointLight(0xffcb88, 1.1, 24, 1.4);
          pWarmL.position.set(-6.5, metrics.minY + 4.0, 2.0);
          scene.add(pWarmL);
          const pWarmR = new THREE.PointLight(0xffcb88, 1.1, 24, 1.4);
          pWarmR.position.set(6.5, metrics.minY + 4.0, 2.0);
          scene.add(pWarmR);
        }

        setMeshStats(`${meshCount.toLocaleString()} meshes • ${Math.round(triCount).toLocaleString()} tris`);

        // Build hierarchical mechanical rig if this GLB contains Gundam mecha parts
        root.updateMatrixWorld(true);
        const allObjects: THREE.Object3D[] = [];
        root.traverse((o) => {
          if (o !== root && o.name) allObjects.push(o);
        });
        const hasHead = allObjects.some((o) => o.name.startsWith("Head_"));
        const hasChest = allObjects.some((o) => o.name.startsWith("Chest_"));
        if (hasHead && hasChest) {
          const mechaRoot = new THREE.Group();
          mechaRoot.name = "RIG_MechaRoot";
          root.add(mechaRoot);

          const torsoPivot = new THREE.Group();
          torsoPivot.name = "RIG_Torso";
          torsoPivot.position.set(0, 11.8, 0);
          mechaRoot.add(torsoPivot);

          const headPivot = new THREE.Group();
          headPivot.name = "RIG_Head";
          headPivot.position.set(0, 15.65 - 11.8, 0.15);
          torsoPivot.add(headPivot);

          const armLPivot = new THREE.Group();
          armLPivot.name = "RIG_ArmL";
          armLPivot.position.set(-2.7, 14.55 - 11.8, 0.05);
          torsoPivot.add(armLPivot);

          const armRPivot = new THREE.Group();
          armRPivot.name = "RIG_ArmR";
          armRPivot.position.set(2.7, 14.55 - 11.8, 0.05);
          torsoPivot.add(armRPivot);

          const clampLeft = new THREE.Group();
          clampLeft.name = "RIG_ClampLeft";
          // Wall-mounted 90-degree rotary hinge at X=-8.5
          clampLeft.position.set(-8.5, 9.8, -0.2);
          root.add(clampLeft);

          const clampSlideLeft = new THREE.Group();
          clampSlideLeft.name = "RIG_ClampSlideLeft";
          clampLeft.add(clampSlideLeft);

          const clampRight = new THREE.Group();
          clampRight.name = "RIG_ClampRight";
          clampRight.position.set(8.5, 9.8, -0.2);
          root.add(clampRight);

          const clampSlideRight = new THREE.Group();
          clampSlideRight.name = "RIG_ClampSlideRight";
          clampRight.add(clampSlideRight);

          root.updateMatrixWorld(true);

          const isHeadPart = (n: string) =>
            n.startsWith("Head_") || n.startsWith("VFin_") || n.startsWith("Neck_") || n.startsWith("Hose_Neck");
          const isArmBase = (n: string) =>
            n.startsWith("Shoulder_") ||
            n.startsWith("Arm_") ||
            n.startsWith("Elbow_") ||
            n.startsWith("Forearm_") ||
            n.startsWith("Wrist_") ||
            n.startsWith("Hand_") ||
            n.startsWith("Hose_Elbow") ||
            n.startsWith("Vernier_Shoulder") ||
            n.startsWith("Rivets_Shoulder") ||
            n.startsWith("Rivets_Forearm");
          const isTorsoPart = (n: string) =>
            n.startsWith("Chest_") ||
            n.startsWith("Core_") ||
            n.startsWith("Backpack_") ||
            n.startsWith("BeamSaber_") ||
            n.startsWith("Vernier_Backpack") ||
            n.startsWith("Rivets_Chest");
          const isLowerMechaPart = (n: string) =>
            n.startsWith("Foot_") ||
            n.startsWith("Ankle_") ||
            n.startsWith("Shin_") ||
            n.startsWith("Calf_") ||
            n.startsWith("Knee_") ||
            n.startsWith("Thigh_") ||
            n.startsWith("Hip_") ||
            n.startsWith("Pelvis_") ||
            n.startsWith("Skirt_") ||
            n.startsWith("Spine_") ||
            n.startsWith("Waist_") ||
            n.startsWith("Hose_Waist") ||
            n.startsWith("Hose_Knee") ||
            n.startsWith("Hose_Ankle") ||
            n.startsWith("Vernier_Calf") ||
            n.startsWith("Rivets_Skirt") ||
            n.startsWith("Rivets_Shin") ||
            n.startsWith("Rivets_Knee") ||
            n.startsWith("Rivets_Ankle");
          const isRetractableClamp = (n: string) =>
            n.startsWith("Clamp_Boom_") ||
            n.startsWith("Clamp_Piston_") ||
            n.startsWith("Clamp_JointB_") ||
            n.startsWith("Clamp_Jaw_") ||
            n.startsWith("Clamp_Cable_") ||
            n.startsWith("Hangar_Umbilical_");

          const sensorMats: THREE.MeshStandardMaterial[] = [];
          const seenMats = new Set<THREE.Material>();

          for (const o of allObjects) {
            if (o.parent !== root) continue;
            const n = o.name;
            if (isHeadPart(n)) {
              headPivot.attach(o);
            } else if (isArmBase(n)) {
              if (n.endsWith("_L") || n.includes("_L_")) armLPivot.attach(o);
              else if (n.endsWith("_R") || n.includes("_R_")) armRPivot.attach(o);
              else torsoPivot.attach(o);
            } else if (isTorsoPart(n)) {
              torsoPivot.attach(o);
            } else if (isLowerMechaPart(n)) {
              mechaRoot.attach(o);
            } else if (isRetractableClamp(n)) {
              // Exclude vertical ceiling cables from rotating 90 deg; keep booms, pistons, joints, jaws, umbilicals on the rotary gantry arm
              if (n.startsWith("Clamp_Cable_")) continue;
              if (n.endsWith("_-1") || n.endsWith("_L")) clampSlideLeft.attach(o);
              else if (n.endsWith("_1") || n.endsWith("_R")) clampSlideRight.attach(o);
            }

            if (n.includes("EyeGlow") || n.includes("ForeheadCamGlow") || n.includes("SensorGlow")) {
              const mesh = o as THREE.Mesh;
              const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
              for (const m of mats) {
                if (m instanceof THREE.MeshStandardMaterial && !seenMats.has(m)) {
                  seenMats.add(m);
                  sensorMats.push(m);
                }
              }
            }
          }

          // Build 4 articulated 2-finger mechanical gripper claws at the tips of all 4 gantry arms!
          // Offset outward slightly so arms sit cleanly OUTSIDE the Gundam's shoulder/arm (zero clipping!)
          const grippers: GripperPair[] = [];
          const clawMetalMat = new THREE.MeshStandardMaterial({
            color: 0x2b323b,
            metalness: 0.85,
            roughness: 0.36,
          });
          const clawYellowMat = new THREE.MeshStandardMaterial({
            color: 0xeeb41c,
            metalness: 0.18,
            roughness: 0.40,
          });

          const buildGripperAt = (parent: THREE.Group, sideSign: number, localX: number, localY: number) => {
            // sideSign: -1 (left gantry pointing +X toward Gundam), +1 (right gantry pointing -X toward Gundam)
            const dir = -sideSign; // +1 for left, -1 for right
            const mount = new THREE.Group();
            mount.position.set(localX, localY, 0);
            parent.add(mount);

            // Rotary wrist collar at arm tip
            const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.55, 20), clawMetalMat);
            collar.rotation.z = Math.PI / 2;
            mount.add(collar);

            const makeClaw = (zSign: number) => {
              const pivot = new THREE.Group();
              pivot.position.set(dir * 0.22, 0, zSign * 0.56);
              mount.add(pivot);

              // Upper finger segment cradling front/back of limb without penetrating armor
              const seg1 = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.28, 0.16), clawMetalMat);
              seg1.position.set(dir * 0.32, 0, zSign * 0.12);
              seg1.rotation.y = -dir * zSign * 0.20;
              pivot.add(seg1);

              // Angled gripping pad with safety-yellow cushion
              const tip = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.30, 0.14), clawYellowMat);
              tip.position.set(dir * 0.72, 0, zSign * 0.04);
              tip.rotation.y = dir * zSign * 0.18;
              pivot.add(tip);

              return pivot;
            };

            const frontClaw = makeClaw(1);
            const backClaw = makeClaw(-1);
            grippers.push({ frontClaw, backClaw, sideSign });
          };

          // Upper arm outer edge ~X=±4.65 -> mount at localX=±4.05 (world ±5.60, pads reach ±4.85 = zero clip!)
          // Lower knee outer edge ~X=±2.95 -> extension beam to localX=±5.75 (world ±3.90, pads reach ±3.15 = zero clip!)
          const addLowerExtension = (parent: THREE.Group, sideSign: number) => {
            const dir = -sideSign;
            const extY = 6.2 - 9.8;
            const extBoom = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.42, 0.44), clawMetalMat);
            extBoom.position.set(dir * 5.05, extY, 0);
            parent.add(extBoom);
            const extPiston = new THREE.Mesh(
              new THREE.CylinderGeometry(0.095, 0.095, 1.48, 16),
              new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.95, roughness: 0.12 })
            );
            extPiston.rotation.z = Math.PI / 2;
            extPiston.position.set(dir * 5.05, extY + 0.30, 0);
            parent.add(extPiston);
          };

          addLowerExtension(clampSlideLeft, -1);
          addLowerExtension(clampSlideRight, 1);

          buildGripperAt(clampSlideLeft, -1, 4.05, 13.4 - 9.8);
          buildGripperAt(clampSlideLeft, -1, 5.75, 6.2 - 9.8);
          buildGripperAt(clampSlideRight, 1, -4.05, 13.4 - 9.8);
          buildGripperAt(clampSlideRight, 1, -5.75, 6.2 - 9.8);

          // Create volumetric additive plasma thruster jets attached to backpack verniers!
          const thrusterJets: THREE.Group[] = [];
          const thrusterCoreMats: THREE.MeshBasicMaterial[] = [];
          const thrusterOuterMats: THREE.MeshBasicMaterial[] = [];

          const jetSpecs = [
            // Main twin backpack verniers (positioned cleanly behind backpack at Z=-2.38, shooting STRAIGHT vertically down!)
            { pos: [-0.95, 12.20 - 11.8, -2.38], radius: 0.42, length: 5.0 },
            { pos: [0.95, 12.20 - 11.8, -2.38], radius: 0.42, length: 5.0 },
            // Inner secondary backpack verniers
            { pos: [-0.42, 12.48 - 11.8, -2.42], radius: 0.28, length: 3.6 },
            { pos: [0.42, 12.48 - 11.8, -2.42], radius: 0.28, length: 3.6 },
          ];

          for (const spec of jetSpecs) {
            const jetGroup = new THREE.Group();
            jetGroup.position.set(spec.pos[0], spec.pos[1], spec.pos[2]);
            // Pure vertical downward exhaust (-Y) completely clear of torso & legs!
            jetGroup.rotation.x = 0;

            // Rotate FIRST so base is at +L/2 and tip at -L/2, THEN translate down so base sits at y=0 and plume shoots DOWN to y=-L!
            const outerGeo = new THREE.ConeGeometry(spec.radius, spec.length, 24, 1, true);
            outerGeo.rotateX(Math.PI);
            outerGeo.translate(0, -spec.length * 0.5, 0);
            const outerMat = new THREE.MeshBasicMaterial({
              color: 0xff4414,
              transparent: true,
              opacity: 0.0,
              blending: THREE.AdditiveBlending,
              depthWrite: false,
              side: THREE.DoubleSide,
            });
            const outerMesh = new THREE.Mesh(outerGeo, outerMat);
            jetGroup.add(outerMesh);
            thrusterOuterMats.push(outerMat);

            const midGeo = new THREE.ConeGeometry(spec.radius * 0.72, spec.length * 0.86, 20, 1, true);
            midGeo.rotateX(Math.PI);
            midGeo.translate(0, -spec.length * 0.43, 0);
            const midMat = new THREE.MeshBasicMaterial({
              color: 0xff9224,
              transparent: true,
              opacity: 0.0,
              blending: THREE.AdditiveBlending,
              depthWrite: false,
              side: THREE.DoubleSide,
            });
            const midMesh = new THREE.Mesh(midGeo, midMat);
            jetGroup.add(midMesh);
            thrusterOuterMats.push(midMat);

            const coreGeo = new THREE.ConeGeometry(spec.radius * 0.42, spec.length * 0.64, 20, 1, true);
            coreGeo.rotateX(Math.PI);
            coreGeo.translate(0, -spec.length * 0.32, 0);
            const coreMat = new THREE.MeshBasicMaterial({
              color: 0xfff3d4,
              transparent: true,
              opacity: 0.0,
              blending: THREE.AdditiveBlending,
              depthWrite: false,
              side: THREE.DoubleSide,
            });
            const coreMesh = new THREE.Mesh(coreGeo, coreMat);
            jetGroup.add(coreMesh);
            thrusterCoreMats.push(coreMat);

            jetGroup.scale.set(0.001, 0.001, 0.001);
            torsoPivot.add(jetGroup);
            thrusterJets.push(jetGroup);
          }

          // Dynamic fiery orange-red thruster glow light illuminating the hangar floor & back wall
          const thrusterLight = new THREE.PointLight(0xff6824, 0.0, 40, 1.25);
          thrusterLight.position.set(0, 11.2 - 11.8, -2.6);
          torsoPivot.add(thrusterLight);

          // Soft procedural radial dust puff texture for touchdown & thruster floor wash
          const dustCanvas = document.createElement("canvas");
          dustCanvas.width = 64;
          dustCanvas.height = 64;
          const dctx = dustCanvas.getContext("2d");
          if (dctx) {
            const grad = dctx.createRadialGradient(32, 32, 2, 32, 32, 32);
            grad.addColorStop(0.0, "rgba(215, 220, 228, 0.85)");
            grad.addColorStop(0.45, "rgba(175, 182, 192, 0.42)");
            grad.addColorStop(1.0, "rgba(140, 148, 160, 0.0)");
            dctx.fillStyle = grad;
            dctx.fillRect(0, 0, 64, 64);
          }
          const dustTex = new THREE.CanvasTexture(dustCanvas);

          const dustCount = 120;
          const dustArr = new Float32Array(dustCount * 3);
          const dustParticles: DustParticle[] = [];
          for (let i = 0; i < dustCount; i++) {
            const footX = i % 2 === 0 ? -2.48 : 2.48;
            const angle = (i / dustCount) * Math.PI * 2 * 5.0 + (i % 7) * 0.31;
            const speed = 2.6 + ((i * 37) % 100) / 28.0;
            const rise = 0.75 + ((i * 53) % 100) / 62.0;
            const jitter = ((i * 19) % 100) / 100.0;
            dustParticles.push({ footX, angle, speed, rise, jitter, phase: (i % 13) / 13.0 });
            dustArr[i * 3] = footX;
            dustArr[i * 3 + 1] = -5.0;
            dustArr[i * 3 + 2] = 0;
          }
          const dustGeo = new THREE.BufferGeometry();
          const dustPosAttr = new THREE.BufferAttribute(dustArr, 3);
          dustGeo.setAttribute("position", dustPosAttr);
          const dustMat = new THREE.PointsMaterial({
            map: dustTex,
            size: 2.4,
            transparent: true,
            opacity: 0.0,
            depthWrite: false,
            sizeAttenuation: true,
            color: 0xc9cfd8,
          });
          const dustPoints = new THREE.Points(dustGeo, dustMat);
          dustPoints.name = "FX_LandingDust";
          dustPoints.frustumCulled = false;
          root.add(dustPoints);

          // Iconic Gundam startup emerald anamorphic eye-flash lens flare + visor PointLight!
          const flareCanvas = document.createElement("canvas");
          flareCanvas.width = 256;
          flareCanvas.height = 64;
          const fctx = flareCanvas.getContext("2d");
          if (fctx) {
            // Horizontal anamorphic streak
            const hGrad = fctx.createLinearGradient(0, 32, 256, 32);
            hGrad.addColorStop(0.0, "rgba(34, 255, 136, 0.0)");
            hGrad.addColorStop(0.25, "rgba(34, 255, 136, 0.35)");
            hGrad.addColorStop(0.5, "rgba(235, 255, 245, 1.0)");
            hGrad.addColorStop(0.75, "rgba(34, 255, 136, 0.35)");
            hGrad.addColorStop(1.0, "rgba(34, 255, 136, 0.0)");
            fctx.fillStyle = hGrad;
            fctx.fillRect(0, 26, 256, 12);

            // Bright central starburst glow
            const rGrad = fctx.createRadialGradient(128, 32, 1, 128, 32, 30);
            rGrad.addColorStop(0.0, "rgba(255, 255, 255, 1.0)");
            rGrad.addColorStop(0.35, "rgba(64, 255, 160, 0.85)");
            rGrad.addColorStop(1.0, "rgba(34, 255, 136, 0.0)");
            fctx.fillStyle = rGrad;
            fctx.fillRect(96, 2, 64, 60);
          }
          const eyeFlareTex = new THREE.CanvasTexture(flareCanvas);
          const eyeFlareMat = new THREE.SpriteMaterial({
            map: eyeFlareTex,
            color: 0x44ffaa,
            transparent: true,
            opacity: 0.0,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            depthTest: false,
          });
          const eyeFlareSprite = new THREE.Sprite(eyeFlareMat);
          eyeFlareSprite.name = "FX_EyeFlash";
          // Head pivot is at (0, 15.65, 0.15); dual eyes sit at (0, 16.66, 0.98) -> local (0, 1.01, 0.88)
          eyeFlareSprite.position.set(0, 1.01, 0.90);
          eyeFlareSprite.scale.set(0.01, 0.01, 1);
          headPivot.add(eyeFlareSprite);

          const eyeLight = new THREE.PointLight(0x22ff88, 0.0, 7.5, 1.6);
          eyeLight.position.set(0, 1.01, 1.15);
          headPivot.add(eyeLight);

          mechaRig = {
            mechaRoot,
            torsoPivot,
            headPivot,
            armLPivot,
            armRPivot,
            clampLeft,
            clampRight,
            clampSlideLeft,
            clampSlideRight,
            grippers,
            torsoBaseY: torsoPivot.position.y,
            sensorMats,
            thrusterJets,
            thrusterLight,
            thrusterCoreMats,
            thrusterOuterMats,
            dustPoints,
            dustMat,
            dustPosAttr,
            dustParticles,
            dustTex,
            eyeFlareSprite,
            eyeFlareMat,
            eyeLight,
            eyeFlareTex,
          };
          setHasMechaRig(true);
        }

        applyPreset(4);
        setLoading(false);
      },
      undefined,
      (err) => {
        if (disposed) return;
        setError(`3D 모델 로드 실패: ${err instanceof Error ? err.message : String(err)}`);
        setLoading(false);
      }
    );

    // Keyboard state
    const keys = new Set<string>();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      keys.add(e.code);
      if (e.code === "Digit1") applyPreset(1);
      else if (e.code === "Digit2") applyPreset(2);
      else if (e.code === "Digit3") applyPreset(3);
      else if (e.code === "Digit4" || e.code === "KeyR") applyPreset(4);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keys.delete(e.code);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);

    // Resize observer
    const ro = new ResizeObserver(() => {
      if (!host) return;
      const w = Math.max(host.clientWidth, 100);
      const h = Math.max(host.clientHeight, 100);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(host);

    // Animation loop
    let rafId = 0;
    const clock = new THREE.Clock();
    const forward = new THREE.Vector3();
    const right = new THREE.Vector3();
    let mechTime = 0;
    let lastPhase = "";

    resetAnimRef.current = () => {
      mechTime = 0;
    };

    const servoWave = (t: number) => {
      const s = Math.sin(t);
      return Math.sign(s) * Math.pow(Math.abs(s), 0.78);
    };

    const smoothstep = (e0: number, e1: number, x: number) => {
      const t = Math.max(0, Math.min(1, (x - e0) / Math.max(e1 - e0, 1e-5)));
      return t * t * (3 - 2 * t);
    };

    const setThrusterPower = (rig: MechaRig, power: number, t: number) => {
      const flicker = power > 0.02 ? 0.86 + 0.14 * Math.sin(t * 48.0) + 0.08 * Math.sin(t * 83.0) : 0;
      const p = Math.max(0, power * flicker);
      for (const jet of rig.thrusterJets) {
        if (p <= 0.01) {
          jet.scale.set(0.001, 0.001, 0.001);
        } else {
          const w = 0.65 + 0.45 * p;
          const h = 0.35 + 1.15 * p;
          jet.scale.set(w, h, w);
        }
      }
      for (const m of rig.thrusterOuterMats) m.opacity = Math.min(0.72, p * 0.68);
      for (const m of rig.thrusterCoreMats) m.opacity = Math.min(0.95, p * 0.92);
      rig.thrusterLight.intensity = p * 7.5;
    };

    const updateFloorDust = (rig: MechaRig, ct: number) => {
      // Touchdown burst (16.4s ~ 19.0s) + subtle ignition floor wash (6.8s ~ 9.2s)
      let age = -1;
      let intensity = 0;
      if (ct >= 16.4 && ct <= 19.0) {
        age = (ct - 16.4) / 2.6; // 0 -> 1 over 2.6s landing dust wave
        intensity = Math.sin(Math.min(age, 1.0) * Math.PI) * (1.0 - age * 0.35) * 0.58;
      } else if (ct >= 6.8 && ct <= 9.2) {
        age = (ct - 6.8) / 2.4;
        intensity = Math.sin(Math.min(age, 1.0) * Math.PI) * 0.30;
      }

      if (age < 0 || intensity <= 0.005) {
        rig.dustMat.opacity = 0;
        return;
      }

      // Ease-out radial expansion with gentle upward billow
      const spread = 1.0 - Math.pow(1.0 - age, 2.2);
      const lift = Math.pow(age, 0.72);
      const arr = rig.dustPosAttr.array as Float32Array;
      for (let i = 0; i < rig.dustParticles.length; i++) {
        const p = rig.dustParticles[i];
        const r = 0.75 + spread * p.speed * (0.8 + 0.4 * p.jitter);
        arr[i * 3] = p.footX + Math.cos(p.angle) * r;
        arr[i * 3 + 1] = 0.22 + lift * p.rise * (0.65 + 0.5 * p.phase);
        arr[i * 3 + 2] = Math.sin(p.angle) * r;
      }
      rig.dustPosAttr.needsUpdate = true;
      rig.dustMat.size = 1.8 + spread * 2.2;
      rig.dustMat.opacity = intensity;
    };

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.1);

      if (mechaRig && animModeRef.current !== "off") {
        mechTime += dt;
        const mode = animModeRef.current;

        if (mode === "launch") {
          // 21-second cinematic launch loop with realistic 2-finger gripper + 90° rotary gantry arms:
          // 0.0-1.5s: Claws firmly closed & gripping outer shoulder/knee (ZERO arm clipping!)
          // 1.5-2.7s: Gripper claws visibly OPEN WIDE (±41°) to release Gundam
          // 2.4-3.7s: Telescopic arms pull back linearly (1.05m clearance)
          // 3.3-5.8s: Entire gantry arms dynamically SWING 90° (±π/2) flush against hangar side walls!
          // 4.5-7.8s: Gundam raises arms heroically
          // 6.8-9.0s: 3-layer fiery orange-red backpack thrusters ignite downward
          // 8.6-14.2s: Slow majestic vertical liftoff (+5.6m)
          // 14.4-17.2s: Controlled touchdown + floor dust shockwave!
          // 17.0-19.2s: Gantry arms dynamically SWING 90° back out from side walls (claws open)
          // 18.6-19.8s: Arms slide smoothly in to docking position
          // 19.6-20.8s: Gripper claws slowly CLOSE & LOCK onto the Gundam!
          const cycle = 21.0;
          const ct = mechTime % cycle;

          const clawOpen = smoothstep(1.5, 2.7, ct) * (1.0 - smoothstep(19.6, 20.8, ct));
          const armPullback = smoothstep(2.4, 3.7, ct) * (1.0 - smoothstep(18.6, 19.8, ct));
          const swing90 = smoothstep(3.3, 5.8, ct) * (1.0 - smoothstep(17.0, 19.2, ct));

          const armRaise = smoothstep(4.5, 7.8, ct) * (1.0 - smoothstep(15.0, 17.2, ct));
          const thrustRamp = smoothstep(6.8, 9.0, ct) * (1.0 - smoothstep(15.0, 16.8, ct));
          const liftoff = smoothstep(8.6, 14.2, ct) * (1.0 - smoothstep(14.4, 17.2, ct));

          // 1) Pull back 1.65m linearly BEFORE swinging 90 deg so the long lower arm NEVER sweeps through the legs!
          const baseClearance = -1.15;
          const slideDist = baseClearance - armPullback * 1.65;
          mechaRig.clampSlideLeft.position.x = slideDist;
          mechaRig.clampSlideRight.position.x = -slideDist;

          // Dynamic 90-degree (±Math.PI / 2) wall-hinge swing back flush against hangar walls!
          mechaRig.clampLeft.position.set(-8.5, 9.8, -0.2);
          mechaRig.clampRight.position.set(8.5, 9.8, -0.2);
          mechaRig.clampLeft.rotation.y = swing90 * (Math.PI * 0.5);
          mechaRig.clampRight.rotation.y = -swing90 * (Math.PI * 0.5);

          // Articulated gripper claws open (±0.72 rad = ±41°) on release, close tightly on lock!
          const openRad = clawOpen * 0.72;
          for (const g of mechaRig.grippers) {
            const dir = -g.sideSign;
            g.frontClaw.rotation.y = -dir * openRad;
            g.backClaw.rotation.y = dir * openRad;
          }

          // 2) Heavy mechanical arms raise forward & flare outward (only after clamps clear!)
          mechaRig.armLPivot.rotation.x = -armRaise * 0.92;
          mechaRig.armRPivot.rotation.x = -armRaise * 0.92;
          mechaRig.armLPivot.rotation.z = -armRaise * 0.24;
          mechaRig.armRPivot.rotation.z = armRaise * 0.24;

          // 3) Head tilts up toward ceiling launch bay during liftoff
          mechaRig.headPivot.rotation.x = -armRaise * 0.16 - liftoff * 0.08;
          mechaRig.headPivot.rotation.y = Math.sin(ct * 0.45) * 0.08 * (1.0 - liftoff);

          // 4) Backpack thruster plasma jets & dynamic light + subtle engine rumble
          setThrusterPower(mechaRig, thrustRamp, mechTime);
          const rumbleX = thrustRamp * Math.sin(mechTime * 42.0) * 0.022;
          const rumbleZ = thrustRamp * Math.cos(mechTime * 37.0) * 0.022;

          // 5) Entire 18m mecha slowly lifts off vertically!
          mechaRig.mechaRoot.position.set(rumbleX, liftoff * 5.6, rumbleZ);
          mechaRig.mechaRoot.rotation.x = -liftoff * 0.055;
          mechaRig.torsoPivot.position.y = mechaRig.torsoBaseY + Math.sin(mechTime * 1.2) * 0.04;
          mechaRig.torsoPivot.rotation.x = 0;

          // 6) Iconic Gundam startup eye-flash ("PI-KAAA!") at 0.45s~1.65s + steady operational visor glow
          const bootOn = smoothstep(0.45, 0.72, ct) * (1.0 - smoothstep(20.0, 20.85, ct));
          // Sharp flash peak right at startup (0.50s -> peak 0.78s -> decay 1.70s)
          let flashBurst = 0;
          if (ct >= 0.45 && ct <= 1.85) {
            const ft = (ct - 0.45) / 1.40;
            flashBurst = ft < 0.22 ? ft / 0.22 : Math.pow(1.0 - (ft - 0.22) / 0.78, 1.8);
          }

          const glow = 0.08 + bootOn * (1.9 + thrustRamp * 1.4 + 0.35 * Math.sin(mechTime * 4.5)) + flashBurst * 4.2;
          for (const m of mechaRig.sensorMats) m.emissiveIntensity = glow;

          // Anamorphic horizontal emerald streak during eye boot-up + subtle halo while active
          const flareOp = Math.min(1.0, flashBurst * 0.95 + bootOn * 0.22);
          mechaRig.eyeFlareMat.opacity = flareOp;
          const flareW = 0.9 + flashBurst * 3.2 + bootOn * 0.45;
          const flareH = 0.28 + flashBurst * 0.78 + bootOn * 0.14;
          mechaRig.eyeFlareSprite.scale.set(flareW, flareH, 1);
          mechaRig.eyeLight.intensity = bootOn * 1.4 + flashBurst * 4.5;

          updateFloorDust(mechaRig, ct - 0.4);

          const phase =
            ct < 0.45 ? "1/6 기체 대기 (전원 OFF)"
              : ct < 1.6 ? "1/6 메인 카메라 기동 ⚡"
                : ct < 3.4 ? "2/6 집게 개방 · 기체 해제"
                : ct < 5.8 ? "3/6 로봇암 90° 회전 후퇴"
                  : ct < 8.6 ? "4/6 팔 상승 · 엔진 점화!"
                    : ct < 14.4 ? "5/6 수직 이륙 중 🚀"
                      : ct < 17.2 ? "6/6 착지 · 바닥 먼지 충격파"
                        : ct < 19.6 ? "로봇암 90° 복귀 전개"
                          : "집게 파지 · 기체 고정 완료";
          if (phase !== lastPhase) {
            lastPhase = phase;
            setLaunchPhaseLabel(phase);
          }
        } else {
          // Idle standby mode (clamps stay firmly gripped outside arms with zero clipping)
          if (lastPhase !== "") {
            lastPhase = "";
            setLaunchPhaseLabel("");
          }
          mechaRig.mechaRoot.position.set(0, 0, 0);
          mechaRig.mechaRoot.rotation.set(0, 0, 0);
          mechaRig.clampLeft.position.set(-8.5, 9.8, -0.2);
          mechaRig.clampRight.position.set(8.5, 9.8, -0.2);
          mechaRig.clampLeft.rotation.y = 0;
          mechaRig.clampRight.rotation.y = 0;
          mechaRig.clampSlideLeft.position.x = -1.15;
          mechaRig.clampSlideRight.position.x = 1.15;
          for (const g of mechaRig.grippers) {
            g.frontClaw.rotation.y = 0;
            g.backClaw.rotation.y = 0;
          }
          setThrusterPower(mechaRig, 0, mechTime);
          mechaRig.dustMat.opacity = 0;

          const breath = Math.sin(mechTime * 0.82);
          mechaRig.torsoPivot.position.y = mechaRig.torsoBaseY + breath * 0.065;
          mechaRig.torsoPivot.rotation.x = breath * 0.014;
          mechaRig.headPivot.rotation.y = servoWave(mechTime * 0.34) * 0.26;
          mechaRig.headPivot.rotation.x = Math.sin(mechTime * 0.52 + 0.8) * 0.045;
          const armSwing = servoWave(mechTime * 0.41) * 0.055;
          const armFlare = (breath * 0.5 + 0.5) * 0.032;
          mechaRig.armLPivot.rotation.x = armSwing;
          mechaRig.armLPivot.rotation.z = -armFlare;
          mechaRig.armRPivot.rotation.x = -armSwing * 0.85;
          mechaRig.armRPivot.rotation.z = armFlare;

          const glow = 1.6 + 0.9 * (0.5 + 0.5 * Math.sin(mechTime * 2.1));
          for (const m of mechaRig.sensorMats) m.emissiveIntensity = glow;
          mechaRig.eyeFlareMat.opacity = 0.24 + 0.12 * Math.sin(mechTime * 2.1);
          mechaRig.eyeFlareSprite.scale.set(1.45, 0.42, 1);
          mechaRig.eyeLight.intensity = 1.3;
        }
      }

      if (navModeRef.current === "fps") {
        orbit.enabled = false;
        const baseSpeed = metrics.isLargeScene ? 6.5 : Math.max(metrics.radius * 1.4, 2.0);
        const speed = (keys.has("ShiftLeft") || keys.has("ShiftRight") ? baseSpeed * 2.4 : baseSpeed) * dt;

        camera.getWorldDirection(forward);
        if (fpsStyleRef.current === "walk") {
          forward.y = 0;
          if (forward.lengthSq() > 1e-6) forward.normalize();
        }
        right.crossVectors(forward, camera.up).normalize();

        if (keys.has("KeyW") || keys.has("ArrowUp")) camera.position.addScaledVector(forward, speed);
        if (keys.has("KeyS") || keys.has("ArrowDown")) camera.position.addScaledVector(forward, -speed);
        if (keys.has("KeyD") || keys.has("ArrowRight")) camera.position.addScaledVector(right, speed);
        if (keys.has("KeyA") || keys.has("ArrowLeft")) camera.position.addScaledVector(right, -speed);

        if (fpsStyleRef.current === "fly") {
          if (keys.has("Space") || keys.has("KeyE")) camera.position.y += speed;
          if (keys.has("KeyC") || keys.has("KeyQ") || keys.has("ControlLeft")) camera.position.y -= speed;
        } else {
          camera.position.y = metrics.minY + (metrics.isLargeScene ? 1.85 : metrics.size.y * 0.45);
        }
        clampCameraInside();
      } else {
        orbit.enabled = true;
        orbit.update();
        clampCameraInside();
      }

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      pointerLock.removeEventListener("lock", onLock);
      pointerLock.removeEventListener("unlock", onUnlock);
      pointerLock.dispose();
      orbit.dispose();
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
      host.innerHTML = "";
    };
  }, [url]);

  const handleToggleFullscreen = () => {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => { });
    } else {
      el.requestFullscreen().catch(() => { });
    }
  };

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full min-h-[420px] rounded-[10px] overflow-hidden bg-[#0b1017] border border-[var(--dsh-border-subtle)] select-none"
    >
      <div ref={canvasHostRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {/* Top HUD Bar */}
      <div className="absolute top-[10px] left-[10px] right-[10px] flex items-center justify-between gap-[8px] pointer-events-none">
        <div className="flex items-center gap-[6px] pointer-events-auto flex-wrap">
          <button
            type="button"
            onClick={() => {
              if (document.pointerLockElement) document.exitPointerLock?.();
              setNavMode("orbit");
              navModeRef.current = "orbit";
            }}
            className={`px-[9px] py-[5px] rounded-[7px] text-[11px] font-semibold border backdrop-blur-md transition-all cursor-pointer ${navMode === "orbit"
              ? "bg-[#ff5c8a]/25 border-[#ff5c8a]/60 text-white"
              : "bg-black/55 border-white/15 text-slate-300 hover:bg-black/75"
              }`}
          >
            🔄 Orbit 회전
          </button>

          <button
            type="button"
            onClick={() => lockFnRef.current?.()}
            className={`px-[10px] py-[5px] rounded-[7px] text-[11px] font-semibold border backdrop-blur-md transition-all cursor-pointer ${navMode === "fps"
              ? "bg-emerald-500/30 border-emerald-400/70 text-emerald-100"
              : "bg-black/55 border-white/15 text-slate-200 hover:bg-emerald-500/20 hover:border-emerald-400/50"
              }`}
          >
            🎮 FPS 탐험 시작
          </button>

          {navMode === "fps" && (
            <button
              type="button"
              onClick={() => setFpsStyle((prev) => (prev === "fly" ? "walk" : "fly"))}
              className="px-[8px] py-[5px] rounded-[7px] text-[11px] font-medium bg-black/60 border border-white/15 text-amber-200 hover:bg-black/80 backdrop-blur-md cursor-pointer"
              title="자유 비행 vs 지상 보행(1.85m 고정)"
            >
              {fpsStyle === "fly" ? "🚀 자유 비행" : "🚶 지상 보행"}
            </button>
          )}

          {hasMechaRig && (
            <>
              <button
                type="button"
                onClick={() => {
                  resetAnimRef.current?.();
                  setAnimMode("launch");
                }}
                className={`px-[9px] py-[5px] rounded-[7px] text-[11px] font-semibold border backdrop-blur-md transition-all cursor-pointer ${animMode === "launch"
                  ? "bg-sky-500/30 border-sky-400/75 text-sky-100"
                  : "bg-black/55 border-white/15 text-slate-300 hover:bg-sky-500/20"
                  }`}
                title="정비 암 후퇴 → 팔 상승 → 백팩 엔진 분사 → 수직 이륙 시퀀스 재생"
              >
                🚀 출격 이륙
              </button>
              <button
                type="button"
                onClick={() => setAnimMode((prev) => (prev === "idle" ? "off" : "idle"))}
                className={`px-[8px] py-[5px] rounded-[7px] text-[11px] font-semibold border backdrop-blur-md transition-all cursor-pointer ${animMode === "idle"
                  ? "bg-cyan-500/25 border-cyan-400/65 text-cyan-100"
                  : "bg-black/55 border-white/15 text-slate-300 hover:bg-black/75"
                  }`}
                title="대기 모션 / 정지 전환"
              >
                {animMode === "idle" ? "🤖 대기 중" : animMode === "off" ? "⏸️ 정지됨" : "🤖 대기"}
              </button>
              {animMode === "launch" && launchPhaseLabel && (
                <span className="px-[8px] py-[4px] rounded-[6px] text-[10px] font-mono bg-sky-950/75 border border-sky-400/40 text-sky-200 backdrop-blur-md">
                  {launchPhaseLabel}
                </span>
              )}
            </>
          )}
        </div>

        <div className="flex items-center gap-[5px] pointer-events-auto">
          {[
            { id: 1, label: "1 정비사" },
            { id: 2, label: "2 캣워크" },
            { id: 3, label: "3 클로즈업" },
            { id: 4, label: "4 리셋" },
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => presetFnRef.current?.(p.id)}
              className="px-[7px] py-[4px] rounded-[6px] text-[10px] font-medium bg-black/55 hover:bg-black/80 border border-white/15 text-slate-200 backdrop-blur-md cursor-pointer"
            >
              {p.label}
            </button>
          ))}
          <button
            type="button"
            onClick={handleToggleFullscreen}
            className="px-[8px] py-[4px] rounded-[6px] text-[10px] font-semibold bg-black/60 hover:bg-black/85 border border-white/20 text-white backdrop-blur-md cursor-pointer"
            title="전체화면 전환"
          >
            {isFullscreen ? "축소" : "⛶ 전체화면"}
          </button>
        </div>
      </div>

      {isLocked && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="w-[8px] h-[8px] rounded-full border border-emerald-400/80 bg-emerald-400/20 shadow-[0_0_8px_rgba(34,255,136,0.7)]" />
        </div>
      )}

      <div className="absolute bottom-[10px] left-[10px] right-[10px] flex items-center justify-between text-[10px] font-mono text-slate-300/90 pointer-events-none">
        <span className="px-[8px] py-[4px] rounded-[6px] bg-black/55 border border-white/10 backdrop-blur-md">
          {navMode === "fps"
            ? "WASD 이동 · 마우스 시점 · Space/C 상하비행 · Shift 가속 · ESC 커서해제 · 1~4 시점"
            : "좌드래그 회전 · 휠 줌 · 우드래그 이동 · 1~4 시점 · [🎮 FPS 탐험 시작]으로 진입"}
        </span>
        {meshStats && (
          <span className="px-[8px] py-[4px] rounded-[6px] bg-black/55 border border-white/10 backdrop-blur-md">
            {title} • {meshStats}
          </span>
        )}
      </div>

      {loading && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0b1017]/85 text-slate-200 gap-[8px]">
          <div className="w-[28px] h-[28px] border-2 border-emerald-400 border-t-transparent rounded-full animate-spin" />
          <span className="text-xs font-medium">3D 씬 불러오는 중...</span>
        </div>
      )}
      {error && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#0b1017]/90 p-[20px]">
          <div className="text-xs text-rose-300 bg-rose-950/60 border border-rose-500/40 rounded-[8px] px-[14px] py-[10px]">
            {error}
          </div>
        </div>
      )}
    </div>
  );
};
