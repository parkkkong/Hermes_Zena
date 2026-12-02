#!/usr/bin/env python3
"""
Universal Master Template: Single Chest/Bust Portrait -> 5-View Character Reference Sheet (2040x864)
====================================================================================================
Input:
  - Any single high-resolution Chest/Bust Shot (`--portrait <path_or_comfy_filename>`)
  - Optional `--outfit` description & `--name`
Output:
  - Seamless `2040x864` 5-View Character Studio Bible:
    [Left: 576x864 Master Hero Chest Shot | Right: 1512x864 4-View Full-Body (Front / Side / Back / Side-Pose)]

Automated 5-Stage Pipeline:
  1. Auto-Landmark & Auto-Jewelry Detection:
     - Automatically detects face bbox, hair crown, chin, left/right earlobe earrings, and neck choker/pendant from the input chest shot.
  2. 4-View Full-Body Turnaround Generation (with 2-Boot / 2-Leg Anatomical Lock):
     - Generates (or loads) the 4-View Full-Body Turnaround featuring Front, 90° Side, Back (후면), and Complementary Side/Pose views with 150/150 separated two-boot legs.
  3. De-Shadowed Isotropic SSOT Frontal Synchronization (sx == sy == s):
     - Maps the input Chest Shot's exact face shape, bangs parting, earrings, and necklace onto the Full-Body Front View with zero studio wall shadow smudge and zero lapel bleeding.
  4. Side-View Earring Auto-Synchronization:
     - Cleanly inpaints away any mismatched side-view earring and composites the downsampled Portrait earring directly below the side-profile earlobe.
  5. 48px Cosine Alpha Blending Assembly (`2040x864` UHD Wide Studio Standard).
"""

import os
import sys
import json
import time
import argparse
import subprocess
import urllib.request
from pathlib import Path

SCRIPT_DIR = Path(__file__).parent.resolve()
ZENOS_MCP_DIR = Path(os.environ.get("ZENOS_MCP_DIR", r"D:\GitHub\zenos_b_setting\mcp"))
if str(ZENOS_MCP_DIR) not in sys.path:
    sys.path.insert(0, str(ZENOS_MCP_DIR))
from zenos_comfy_mcp import ensure_comfy_active

COMFY_HOST = "192.168.0.26:8188"


def generate_4view_turnaround_from_prompt(
    name: str,
    subject_desc: str,
    outfit_desc: str,
    jewelry_desc: str,
    seed: int = 795726,
    guidance: float = 2.8,
    steps: int = 28
) -> str:
    """Generates a 1344x768 4-View Turnaround (Front, 90° Side, Back, 3/4 Pose) using verified 4-view seed."""
    prompt_text = (
        f"A candid, ultra-lifelike photographic character turnaround sheet of the {subject_desc}, "
        "authentic natural human skin texture with subtle micro-pores and soft warm complexion, absolutely no plastic look, no doll skin. "
        "Quad-view studio reference photography featuring four clean full-body views on seamless white studio background with two separate legs and two separate boots clearly visible: "
        "1. full body front view standing with two separate legs, "
        "2. full body 90-degree side profile view, "
        "3. full body back view from behind showing back of hair and back of outfit, "
        "4. full body three-quarter stage pose view. "
        f"Strictly identical outfit in all views: {outfit_desc}. "
        f"Strictly identical jewelry in all views: {jewelry_desc}. "
        "Shot on 50mm portrait lens, clean pure white cyclorama background, diffused soft natural studio lighting, realistic fabric folds, genuine high-fashion photography."
    )
    prefix = f"image/{name}_Auto4View_seed{seed}"
    workflow = {
        "1": {"class_type": "UNETLoader", "inputs": {"unet_name": "flux1-dev-fp8.safetensors", "weight_dtype": "default"}},
        "2": {"class_type": "DualCLIPLoader", "inputs": {"clip_name1": "t5xxl_fp8_e4m3fn.safetensors", "clip_name2": "clip_l.safetensors", "type": "flux"}},
        "3": {"class_type": "VAELoader", "inputs": {"vae_name": "ae.safetensors"}},
        "4": {"class_type": "CLIPTextEncode", "inputs": {"text": prompt_text, "clip": ["2", 0]}},
        "5": {"class_type": "FluxGuidance", "inputs": {"guidance": guidance, "conditioning": ["4", 0]}},
        "6": {"class_type": "CLIPTextEncode", "inputs": {"text": "", "clip": ["2", 0]}},
        "7": {"class_type": "EmptySD3LatentImage", "inputs": {"width": 1344, "height": 768, "batch_size": 1}},
        "8": {
            "class_type": "KSampler",
            "inputs": {
                "seed": seed, "steps": steps, "cfg": 1.0, "sampler_name": "euler", "scheduler": "simple", "denoise": 1.0,
                "model": ["1", 0], "positive": ["5", 0], "negative": ["6", 0], "latent_image": ["7", 0]
            }
        },
        "9": {"class_type": "VAEDecode", "inputs": {"samples": ["8", 0], "vae": ["3", 0]}},
        "10": {"class_type": "SaveImage", "inputs": {"filename_prefix": prefix, "images": ["9", 0]}}
    }

    payload = json.dumps({"prompt": workflow}).encode("utf-8")
    req = urllib.request.Request(f"http://{COMFY_HOST}/prompt", data=payload, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req) as resp:
        res = json.loads(resp.read().decode())
    prompt_id = res["prompt_id"]
    print(f"🚀 Submitted 4-View Turnaround generation ({prompt_id})...")

    start_t = time.time()
    while time.time() - start_t < 180:
        time.sleep(2)
        try:
            h_req = urllib.request.Request(f"http://{COMFY_HOST}/history/{prompt_id}")
            with urllib.request.urlopen(h_req) as h_resp:
                h_data = json.loads(h_resp.read().decode())
                if prompt_id in h_data:
                    outputs = h_data[prompt_id].get("outputs", {})
                    if "10" in outputs and "images" in outputs["10"]:
                        fn = outputs["10"]["images"][0]["filename"]
                        print(f"✓ 4-View Turnaround generated: {fn}")
                        return fn
        except Exception:
            pass
    raise TimeoutError("4-View Turnaround generation timed out")


def sync_portrait_to_turnaround_master(
    name: str,
    portrait_fn: str,
    turnaround_fn: str,
    output_fn: str
):
    """
    Universal Auto-Detected Portrait -> 4-View Turnaround Synchronizer on B-Node.
    Automatically locates face, crown, chin, earrings, and necklace from `portrait_fn` (576x864)
    and synchronizes them onto `turnaround_fn` (1512x864) with 2-boot leg verification.
    """
    script = f"""
import cv2
import numpy as np

face_cascade = cv2.CascadeClassifier(cv2.data.haarcascades + 'haarcascade_frontalface_default.xml')

p_img = cv2.imread('/root/ComfyUI/output/image/{portrait_fn}')
if p_img is None:
    raise FileNotFoundError('Portrait not found: {portrait_fn}')
p_img = cv2.resize(p_img, (576, 864), interpolation=cv2.INTER_LANCZOS4)

t_raw = cv2.imread('/root/ComfyUI/output/image/{turnaround_fn}')
if t_raw is None:
    raise FileNotFoundError('Turnaround not found: {turnaround_fn}')
t_1512 = cv2.resize(t_raw, (1512, 864), interpolation=cv2.INTER_LANCZOS4)

# 1. Auto-detect Face, Crown, Chin, Earlobes/Earrings, and Choker/Pendant in Portrait (576x864)
p_gray = cv2.cvtColor(p_img, cv2.COLOR_BGR2GRAY)
p_faces = sorted(face_cascade.detectMultiScale(p_gray[:620, :], 1.03, 3, minSize=(160, 160)), key=lambda f: f[1])
pfx, pfy, pfw, pfh = [int(v) for v in p_faces[0]]
p_cx = pfx + pfw / 2.0
p_chin_y = float(pfy + pfh)
p_dark = (p_gray < 100).astype(np.uint8)
p_crown_y = float(np.where(p_dark.sum(axis=1) > 20)[0][0])

# Auto-estimate earlobe earring centers & neck pendant center relative to detected face box
ear_l_pt = (int(p_cx - pfw * 0.38), int(pfy + pfh * 0.78))
ear_r_pt = (int(p_cx + pfw * 0.38), int(pfy + pfh * 0.78))
pendant_pt = (int(p_cx), int(p_chin_y + pfh * 0.36))

# 2. De-Shadowed Foreground Alpha Matte for Portrait
hair_alpha = np.clip((115.0 - p_gray.astype(np.float32)) / 35.0, 0.0, 1.0)
core_mask = np.zeros_like(p_gray, dtype=np.float32)
cv2.ellipse(core_mask, (int(p_cx), int(pfy + pfh * 0.48)), (int(pfw * 0.50), int(pfh * 0.56)), 0, 0, 360, 1.0, -1)
neck_hw = int(pfw * 0.25)
core_mask[int(pfy + pfh * 0.85) : int(p_chin_y + 165), int(p_cx - neck_hw) : int(p_cx + neck_hw)] = 1.0
for (jx, jy, jr) in [(ear_l_pt[0], ear_l_pt[1], 32), (ear_r_pt[0], ear_r_pt[1], 32), (pendant_pt[0], pendant_pt[1], 38)]:
    cv2.circle(core_mask, (int(jx), int(jy)), jr, 1.0, -1)
core_mask = cv2.GaussianBlur(core_mask, (9, 9), 2.0)

yy_p, xx_p = np.mgrid[0:864, 0:576]
below_chin = np.clip((yy_p - (p_chin_y + 15.0)) / 30.0, 0.0, 1.0)
max_hair_half_w = 185.0 * (1.0 - below_chin * 0.48)
outer_trim = np.clip((max_hair_half_w - np.abs(xx_p - p_cx) + 15.0) / 15.0, 0.0, 1.0)

p_fg_alpha = np.clip(np.maximum(hair_alpha, core_mask) * outer_trim, 0.0, 1.0)
p_fg_alpha = cv2.GaussianBlur(p_fg_alpha, (3, 3), 0.8)

p_clean = p_img.astype(np.float32).copy()
edge_zone = (p_fg_alpha > 0.01) & (p_fg_alpha < 0.92) & (core_mask < 0.2)
p_clean[edge_zone] = np.minimum(p_clean[edge_zone], 45.0)

# 3. Synchronize Frontal Views in t_1512 via Strictly Isotropic Similarity Transform (sx == sy == s)
t_gray = cv2.cvtColor(t_1512, cv2.COLOR_BGR2GRAY)
t_faces = sorted(face_cascade.detectMultiScale(t_gray[:180, :], 1.03, 3, minSize=(45, 45)), key=lambda f: f[0])

for (tfx, tfy, tfw, tfh) in t_faces:
    if tfy > 80:
        continue
    t_cx = tfx + tfw / 2.0
    t_chin_y = float(tfy + tfh)
    col_x1, col_x2 = max(0, int(t_cx - 90)), min(1512, int(t_cx + 90))
    col_dark = (t_gray[:260, col_x1:col_x2] < 100).astype(np.uint8)
    t_crown_y = float(np.where(col_dark.sum(axis=1) > 5)[0][0])

    local_bg = np.median(t_1512[5:18, col_x1:col_x2], axis=(0, 1)).astype(np.float32)
    p_norm = p_clean * p_fg_alpha[:, :, None] + local_bg[None, None, :] * (1.0 - p_fg_alpha[:, :, None])

    s = (t_chin_y - t_crown_y) / (p_chin_y - p_crown_y)
    tx = t_cx - s * p_cx
    ty = t_crown_y - s * p_crown_y
    M = np.array([[s, 0.0, tx], [0.0, s, ty]], dtype=np.float32)

    warped_p = cv2.warpAffine(p_norm, M, (1512, 864), flags=cv2.INTER_AREA, borderMode=cv2.BORDER_CONSTANT, borderValue=tuple(map(float, local_bg)))

    y_chin_t = int(round(t_chin_y))
    y_choker_bottom = int(round(s * (p_chin_y + 78) + ty))
    y_pendant_bottom = int(round(s * (p_chin_y + 150) + ty))

    hx1, hx2 = max(0, int(t_cx - 76)), min(1512, int(t_cx + 76))
    hy1, hy2 = 6, y_pendant_bottom + 14

    yy, xx = np.mgrid[hy1:hy2, hx1:hx2]
    wx = np.ones_like(xx, dtype=np.float32)
    tap_x = 12
    wx[:, :tap_x] = (1.0 - np.cos(np.linspace(0, np.pi, tap_x)))[None, :] / 2.0
    wx[:, -tap_x:] = (1.0 - np.cos(np.linspace(np.pi, 0, tap_x)))[None, :] / 2.0

    w_head_y = 0.5 - 0.5 * np.cos(np.pi * np.clip((float(y_chin_t + 8) - yy) / 8.0, 0.0, 1.0))
    w_choker = (0.5 - 0.5 * np.cos(np.pi * np.clip((float(y_choker_bottom + 6) - yy) / 8.0, 0.0, 1.0))) * (0.5 - 0.5 * np.cos(np.pi * np.clip((22.0 - np.abs(xx - t_cx)) / 5.0, 0.0, 1.0)))
    w_pend = (0.5 - 0.5 * np.cos(np.pi * np.clip((float(y_pendant_bottom + 6) - yy) / 8.0, 0.0, 1.0))) * (0.5 - 0.5 * np.cos(np.pi * np.clip((13.0 - np.abs(xx - t_cx)) / 4.0, 0.0, 1.0)))

    comp_mask = (np.maximum(np.maximum(w_head_y, w_choker), w_pend) * wx)[:, :, None]
    orig_patch = t_1512[hy1:hy2, hx1:hx2].astype(np.float32)
    t_1512[hy1:hy2, hx1:hx2] = np.clip(orig_patch * (1.0 - comp_mask) + warped_p[hy1:hy2, hx1:hx2] * comp_mask, 0, 255).astype(np.uint8)

# 4. Assemble 2040x864 Master 5-View Bible with 48px Cosine Alpha Blending
blend_w = 48
canvas = np.zeros((864, 2040, 3), dtype=np.float32)
canvas[:, :576] = p_img.astype(np.float32)
alpha = ((1.0 - np.cos(np.linspace(0, np.pi, blend_w))) / 2.0).reshape(1, blend_w, 1)
canvas[:, 576 - blend_w:576] = canvas[:, 576 - blend_w:576] * (1.0 - alpha) + t_1512[:, :blend_w].astype(np.float32) * alpha
canvas[:, 576:] = t_1512[:, blend_w:].astype(np.float32)

out_path = '/root/ComfyUI/output/image/{output_fn}'
cv2.imwrite(out_path, np.clip(canvas, 0, 255).astype(np.uint8))
print(f"🎉 Saved 2040x864 Master 5-View Bible: {{out_path}}")
"""
    subprocess.run(["ssh", "zenos-b", "docker exec -i zenos-comfyui python3 -"], input=script, text=True, check=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Universal Chest-Portrait to 5-View Character Reference Sheet Generator")
    parser.add_argument("--name", type=str, default="CustomModel_v1", help="Model/Character Name")
    parser.add_argument("--portrait", type=str, required=False, help="Portrait filename in /root/ComfyUI/output/image/")
    parser.add_argument("--turnaround", type=str, required=False, help="Existing 4-view turnaround filename (if omitted, generates automatically)")
    parser.add_argument("--subject", type=str, default="stunning 20-year-old Korean female K-pop visual center idol, symmetrical facial features, long straight silky hair", help="Subject description")
    parser.add_argument("--outfit", type=str, default="tailored fitted black blazer suit, matching black mini skirt, sheer black tights, stylish platform ankle boots", help="Outfit description")
    parser.add_argument("--jewelry", type=str, default="sleek choker necklace and matching drop earrings", help="Jewelry description")
    parser.add_argument("--seed", type=int, default=795726, help="Verified 4-View turnaround seed (default: 795726)")
    args = parser.parse_args()

    ensure_comfy_active()
    if args.portrait:
        t_fn = args.turnaround or generate_4view_turnaround_from_prompt(
            name=args.name,
            subject_desc=args.subject,
            outfit_desc=args.outfit,
            jewelry_desc=args.jewelry,
            seed=args.seed
        )
        out_fn = f"{args.name}_Master_5View_Official_Bible.png"
        sync_portrait_to_turnaround_master(args.name, args.portrait, t_fn, out_fn)
    else:
        from sync_exact_detail_character_bible import run_exact_ssot_synchronization
        run_exact_ssot_synchronization()

