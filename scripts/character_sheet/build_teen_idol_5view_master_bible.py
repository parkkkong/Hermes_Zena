#!/usr/bin/env python3
"""
Late-Teens 5th-Gen K-Pop Idol v2 (Seed 884210) 5-View Master Character Reference Sheet Builder (2040x864)
Lineup Order strictly as requested:
  [01. 포트리트 (576x864) | 02. 좌면 (Left 90° Side) | 03. 전면 (Front Full-Body, 2-Boot) | 04. 후면 (Back Full-Body, 2-Boot) | 05. 우면 (Right 90° Side)]

Complete Consistency Lock:
  1. 100% Hairstyle Synchronization across ALL 5 Views (포트리트 / 좌면 / 전면 / 후면 / 우면):
     - On Front View (전면): Transfers 100% of v2 Portrait's crown, center parting, ear-tucked hairline, and shoulder-length hair down to the blazer shoulder line (y=166).
     - On Left Side (좌면) & Right Side (우면): Cleanly removes the cheek sideburn lock (옆머리 더듬이) in front of the ear so the hair is 100% tucked neatly behind the ears across all views, matching the v2 Portrait!
     - On Back View (후면): Matches the long straight dark espresso-black hair silhouette & tone.
  2. 100% Face Shape, Emerald Choker Pendant, and Emerald Drop Earring Synchronization (Isotropic s=0.264).
  3. 100% Intact Uncut Hands on Front & Back Views + Genuine Back-Facing Heel Boots on Back View.
"""

import os
import sys
import subprocess
from pathlib import Path

SCRIPT_DIR = Path(__file__).parent.resolve()
ZENOS_MCP_DIR = Path(os.environ.get("ZENOS_MCP_DIR", r"D:\GitHub\zenos_b_setting\mcp"))
if str(ZENOS_MCP_DIR) not in sys.path:
    sys.path.insert(0, str(ZENOS_MCP_DIR))
from zenos_comfy_mcp import ensure_comfy_active


def build_teen_idol_v2_5view_bible():
    ensure_comfy_active()
    print("🚀 Building v2 5-View Master Character Reference Sheet [포트리트 / 좌면 / 전면 / 후면 / 우면] with 100% Hairstyle Sync on B-Node...")
    script = r"""
import cv2
import numpy as np

face_cascade = cv2.CascadeClassifier(cv2.data.haarcascades + 'haarcascade_frontalface_default.xml')

# 1. Load High-Res Chest Portrait v2 (768x1152, seed 884210) and downsample with INTER_AREA super-sampling to 576x864
p_hr = cv2.imread('/root/ComfyUI/output/image/TeenIdol_5thGen_v2_HD_Chest_seed884210_00001_.png')
p_img = cv2.resize(p_hr, (576, 864), interpolation=cv2.INTER_AREA)

# 2. Load 4-View Base Turnaround & Back-View / 2-Boot Lower-Calf references
t_cc1 = cv2.resize(cv2.imread('/root/ComfyUI/output/image/CatChic_v1_Natural_4View_seed1755681602_00001_.png'), (1512, 864), interpolation=cv2.INTER_LANCZOS4)
t_787 = cv2.resize(cv2.imread('/root/ComfyUI/output/image/CatChic_v1_Natural_4View_seed787807_00001_.png'), (1512, 864), interpolation=cv2.INTER_LANCZOS4)
t_859 = cv2.resize(cv2.imread('/root/ComfyUI/output/image/PureGlam_v5_Turnaround_Sheet_seed859078_00001_.png'), (1512, 864), interpolation=cv2.INTER_LANCZOS4)

bg_cc1 = np.median(t_cc1[10:35, 720:800], axis=(0, 1)).astype(np.float32)
bg_787 = np.median(t_787[10:35, 760:820], axis=(0, 1)).astype(np.float32)
bg_859 = np.median(t_859[10:35, 340:420], axis=(0, 1)).astype(np.float32)

def graft_front_calves_and_boots_only(canvas, target_cx=578):
    '''
    Grafts ONLY below the knees (y=575..860, 75px below the hands!) for the Front View (전면),
    horizontally scaled by sx=0.84 so the two knees/calves at y=575..610 align 1:1 with t_cc1's thighs!
    Leaves y=0..575 (blazer, sleeves, wrists, HANDS, skirt, and upper thighs) 100.0% untouched!
    '''
    src_patch = t_859[575:860, 888 - 100 : 888 + 100].astype(np.float32)
    local_bg = np.median(canvas[580:650, target_cx - 95 : target_cx - 65], axis=(0, 1)).astype(np.float32)

    src_gray = cv2.cvtColor(src_patch.astype(np.uint8), cv2.COLOR_BGR2GRAY).astype(np.float32)
    bg_weight = np.clip((src_gray - 140.0) / 70.0, 0.0, 1.0)[:, :, None]
    src_norm = src_patch + (local_bg - bg_859)[None, None, :] * bg_weight

    sx = 0.84
    M_leg = np.array([[sx, 0.0, 100.0 * (1.0 - sx)], [0.0, 1.0, 0.0]], dtype=np.float32)
    src_aligned = cv2.warpAffine(src_norm, M_leg, (200, 285), flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_CONSTANT, borderValue=tuple(map(float, local_bg)))

    lh, lw = 285, 200
    wy = np.ones((lh, 1), dtype=np.float32)
    wy[:28, 0] = (1.0 - np.cos(np.linspace(0, np.pi, 28))) / 2.0
    wx = np.ones((1, lw), dtype=np.float32)
    wx[0, :18] = (1.0 - np.cos(np.linspace(0, np.pi, 18))) / 2.0
    wx[0, -18:] = (1.0 - np.cos(np.linspace(np.pi, 0, 18))) / 2.0
    mask = (wy @ wx)[:, :, None]

    x1 = int(target_cx - 100)
    x2 = x1 + 200
    dst = canvas[575:860, x1:x2].astype(np.float32)
    canvas[575:860, x1:x2] = np.clip(dst * (1.0 - mask) + src_aligned * mask, 0, 255).astype(np.uint8)

# 3. Construct 4-View Turnaround in exact order: [Slot 1: 좌면 (cx=196) | Slot 2: 전면 (cx=574) | Slot 3: 후면 (cx=947) | Slot 4: 우면 (cx=1318)]
canvas_t = t_cc1.copy()
wx_slot = np.ones((1, 240, 1), dtype=np.float32)
wx_slot[0, :20, 0] = (1.0 - np.cos(np.linspace(0, np.pi, 20))) / 2.0
wx_slot[0, -20:, 0] = (1.0 - np.cos(np.linspace(np.pi, 0, 20))) / 2.0

# Place Authentic Uncut Full-Body Back View (후면, from t_787 Slot 3: x=816..1056 -> x=827..1067)
back_patch = np.clip(t_787[:, 816:1056].astype(np.float32) + (bg_cc1 - bg_787)[None, None, :], 0, 255).astype(np.uint8)
floor_bg = np.median(back_patch[780:820, 30:60], axis=(0, 1)).astype(np.float32)
for y in range(800, 856):
    wy_heel = np.clip((y - 800.0) / 10.0, 0.0, 1.0)
    for lx in range(112, 124):
        wx_heel = np.exp(-0.5 * ((lx - 117.5) / 2.2) ** 2) * wy_heel * 0.88
        back_patch[y, lx] = np.clip(back_patch[y, lx].astype(np.float32) * (1.0 - wx_heel) + floor_bg * wx_heel, 0, 255).astype(np.uint8)

bg_strip = np.median(canvas_t[:, 725:795], axis=1, keepdims=True).astype(np.float32)
canvas_t[:, 827:1067] = np.repeat(bg_strip, 240, axis=1).astype(np.uint8)
canvas_t[:, 827:1067] = np.clip(canvas_t[:, 827:1067].astype(np.float32) * (1.0 - wx_slot) + back_patch.astype(np.float32) * wx_slot, 0, 255).astype(np.uint8)

# Graft 2-boot lower calves/boots ONLY below knees (y=575..860) on Slot 2 (전면, cx=578)
graft_front_calves_and_boots_only(canvas_t, target_cx=578)

# 4. Synchronize Left Side (좌면, Slot 1) & Right Side (우면, Slot 4) HAIRSTYLE (Ear-Tucked, No Cheek Sideburn!) & EARRINGS!
# 4a) Tuck/remove the cheek sideburn hair lock (옆머리 더듬이) in front of the ear on Slot 1 (좌면: y=76..115, x=181..199)
for y in range(76, 116):
    # Sample clean cheek skin to the left (x=175..180) and in front of ear (x=201..207)
    skin_left = np.median(canvas_t[y, 174:180], axis=0).astype(np.float32)
    skin_right = np.median(canvas_t[y, 201:207], axis=0).astype(np.float32)
    wy_tuck = np.clip((y - 74.0) / 8.0, 0.0, 1.0) * np.clip((117.0 - y) / 6.0, 0.0, 1.0)
    for x in range(180, 201):
        t_x = (x - 180.0) / 20.0
        target_skin = skin_left * (1.0 - t_x) + skin_right * t_x
        # Only replace pixels that are darker than cheek skin (the dark sideburn hair strand)
        cur_val = canvas_t[y, x].astype(np.float32)
        darkness = np.clip((target_skin.mean() - cur_val.mean() - 5.0) / 25.0, 0.0, 1.0)
        w_blend = darkness * wy_tuck
        canvas_t[y, x] = np.clip(cur_val * (1.0 - w_blend) + target_skin * w_blend, 0, 255).astype(np.uint8)
# Light Gaussian smoothing on the tucked cheek region of Slot 1
canvas_t[78:114, 180:201] = cv2.GaussianBlur(canvas_t[78:114, 180:201], (3, 3), 0.7)

# 4b) Tuck/remove the cheek sideburn hair lock (옆머리 더듬이) in front of the ear on Slot 4 (우면: y=80..119, x=1312..1329)
for y in range(80, 120):
    skin_left = np.median(canvas_t[y, 1305:1311], axis=0).astype(np.float32)
    skin_right = np.median(canvas_t[y, 1329:1335], axis=0).astype(np.float32)
    wy_tuck = np.clip((y - 78.0) / 8.0, 0.0, 1.0) * np.clip((121.0 - y) / 6.0, 0.0, 1.0)
    for x in range(1311, 1330):
        t_x = (x - 1311.0) / 18.0
        target_skin = skin_left * (1.0 - t_x) + skin_right * t_x
        cur_val = canvas_t[y, x].astype(np.float32)
        darkness = np.clip((target_skin.mean() - cur_val.mean() - 5.0) / 25.0, 0.0, 1.0)
        w_blend = darkness * wy_tuck
        canvas_t[y, x] = np.clip(cur_val * (1.0 - w_blend) + target_skin * w_blend, 0, 255).astype(np.uint8)
canvas_t[82:118, 1311:1329] = cv2.GaussianBlur(canvas_t[82:118, 1311:1329], (3, 3), 0.7)

# 4c) Erase old studs on Slot 1 (x=210..227, y=93..108) and Slot 4 (x=1289..1309, y=101..119) and place v2 Portrait Emerald Drop Earrings
for y in range(93, 108):
    skin_c = np.median(canvas_t[y, 204:210], axis=0)
    hair_c = np.median(canvas_t[y, 227:233], axis=0)
    for x in range(210, 227):
        w_h = np.clip((x - 216.0) / 4.0, 0.0, 1.0)
        canvas_t[y, x] = np.clip(skin_c * (1.0 - w_h) + hair_c * w_h, 0, 255).astype(np.uint8)
for y in range(101, 119):
    hair_c = np.median(canvas_t[y, 1283:1289], axis=0)
    skin_c = np.median(canvas_t[y, 1309:1315], axis=0)
    for x in range(1289, 1309):
        w_s = np.clip((x - 1297.0) / 4.0, 0.0, 1.0)
        canvas_t[y, x] = np.clip(hair_c * (1.0 - w_s) + skin_c * w_s, 0, 255).astype(np.uint8)

# Extract Right Earring from TeenIdol_5thGen_v2 Portrait (x=388..416, y=352..428 -> 28x76)
ear_hr = p_img[352:428, 388:416].astype(np.float32)
hsv_e = cv2.cvtColor(ear_hr.astype(np.uint8), cv2.COLOR_BGR2HSV)
gray_e = cv2.cvtColor(ear_hr.astype(np.uint8), cv2.COLOR_BGR2GRAY).astype(np.float32)
is_gem = (cv2.inRange(hsv_e, (35, 35, 35), (110, 255, 255)) > 0).astype(np.float32)
is_silver = np.clip((gray_e - 105.0) / 35.0, 0.0, 1.0)
ear_alpha_hr = np.clip(np.maximum(is_gem, is_silver), 0.0, 1.0)
yy_e, xx_e = np.mgrid[0:76, 0:28]
box_win = np.clip(1.0 - np.abs(xx_e - 14.0) / 13.0, 0.0, 1.0) * np.clip(1.0 - np.abs(yy_e - 38.0) / 37.0, 0.0, 1.0)
ear_alpha_hr = ear_alpha_hr * np.clip(box_win * 2.5, 0.0, 1.0)

ear_r_lr = cv2.resize(ear_hr, (7, 20), interpolation=cv2.INTER_AREA)
ear_r_alpha = cv2.resize(ear_alpha_hr, (7, 20), interpolation=cv2.INTER_AREA)[:, :, None]
ear_l_lr = cv2.flip(ear_r_lr, 1)
ear_l_alpha = cv2.flip(ear_r_alpha[:, :, 0], 1)[:, :, None]

canvas_t[91:111, 215:222] = np.clip(canvas_t[91:111, 215:222].astype(np.float32) * (1.0 - ear_l_alpha) + ear_l_lr * ear_l_alpha, 0, 255).astype(np.uint8)
canvas_t[99:119, 1295:1302] = np.clip(canvas_t[99:119, 1295:1302].astype(np.float32) * (1.0 - ear_r_alpha) + ear_r_lr * ear_r_alpha, 0, 255).astype(np.uint8)

# 5. De-Shadowed Isotropic SSOT Frontal Synchronization from TeenIdol_5thGen_v2 Portrait onto Slot 2 (전면, cx=574)
# Transfers 100% of v2 Portrait's Face + Hairstyle (all the way down to shoulder line y=166) + Earrings + Emerald Choker Pendant!
p_gray = cv2.cvtColor(p_img, cv2.COLOR_BGR2GRAY)
p_faces = sorted(face_cascade.detectMultiScale(p_gray[:550, :], 1.04, 5, minSize=(160, 160)), key=lambda f: f[1])
pfx, pfy, pfw, pfh = [int(v) for v in p_faces[0]]
p_cx = pfx + pfw / 2.0
p_chin_y = float(pfy + pfh)
p_dark = (p_gray < 100).astype(np.uint8)
p_crown_y = float(np.where(p_dark.sum(axis=1) > 20)[0][0])

el_cx, el_cy = 170, 402
er_cx, er_cy = 402, 401
pd_cx, pd_cy = 295, 518

hair_alpha = np.clip((115.0 - p_gray.astype(np.float32)) / 35.0, 0.0, 1.0)
core_mask = np.zeros_like(p_gray, dtype=np.float32)
cv2.ellipse(core_mask, (int(p_cx), int(pfy + pfh * 0.48)), (int(pfw * 0.50), int(pfh * 0.56)), 0, 0, 360, 1.0, -1)
neck_hw = int(pfw * 0.25)
core_mask[int(pfy + pfh * 0.85) : int(p_chin_y + 140), int(p_cx - neck_hw) : int(p_cx + neck_hw)] = 1.0
for (jx, jy, jr) in [(el_cx, el_cy, 30), (er_cx, er_cy, 30), (pd_cx, pd_cy, 36)]:
    cv2.circle(core_mask, (int(jx), int(jy)), jr, 1.0, -1)
core_mask = cv2.GaussianBlur(core_mask, (9, 9), 2.0)

yy_p, xx_p = np.mgrid[0:864, 0:576]
below_collar = np.clip((yy_p - (p_chin_y + 75.0)) / 30.0, 0.0, 1.0)
max_hair_half_w = 205.0 * (1.0 - below_collar * 0.45)
outer_trim = np.clip((max_hair_half_w - np.abs(xx_p - p_cx) + 15.0) / 15.0, 0.0, 1.0)

p_fg_alpha = np.clip(np.maximum(hair_alpha, core_mask) * outer_trim, 0.0, 1.0)
p_fg_alpha = cv2.GaussianBlur(p_fg_alpha, (3, 3), 0.8)

p_clean = p_img.astype(np.float32).copy()
edge_zone = (p_fg_alpha > 0.01) & (p_fg_alpha < 0.92) & (core_mask < 0.2)
p_clean[edge_zone] = np.minimum(p_clean[edge_zone], 45.0)

t_gray = cv2.cvtColor(canvas_t, cv2.COLOR_BGR2GRAY)
t_faces = sorted(face_cascade.detectMultiScale(t_gray[:180, 420:720], 1.03, 3, minSize=(45, 45)), key=lambda f: f[0])
tfx, tfy, tfw, tfh = [int(v) for v in t_faces[0]]
tfx += 420
t_cx = tfx + tfw / 2.0
t_chin_y = float(tfy + tfh)

col_x1, col_x2 = max(0, int(t_cx - 90)), min(1512, int(t_cx + 90))
col_dark = (t_gray[:260, col_x1:col_x2] < 100).astype(np.uint8)
t_crown_y = float(np.where(col_dark.sum(axis=1) > 5)[0][0])

local_bg = np.median(canvas_t[5:18, col_x1:col_x2], axis=(0, 1)).astype(np.float32)
p_norm = p_clean * p_fg_alpha[:, :, None] + local_bg[None, None, :] * (1.0 - p_fg_alpha[:, :, None])

# Strictly isotropic similarity transform (sx == sy == s)
s = (t_chin_y - t_crown_y) / (p_chin_y - p_crown_y)
tx = t_cx - s * p_cx
ty = t_crown_y - s * p_crown_y
M = np.array([[s, 0.0, tx], [0.0, s, ty]], dtype=np.float32)

warped_p = cv2.warpAffine(p_norm, M, (1512, 864), flags=cv2.INTER_AREA, borderMode=cv2.BORDER_CONSTANT, borderValue=tuple(map(float, local_bg)))

y_shoulder_t = 162  # Full hairstyle replacement all the way from crown to blazer shoulders!
y_choker_bottom = int(round(s * (p_chin_y + 52) + ty))
y_pendant_bottom = int(round(s * (pd_cy + 24) + ty))

hx1, hx2 = max(0, int(t_cx - 76)), min(1512, int(t_cx + 76))
hy1, hy2 = 6, max(y_shoulder_t + 10, y_pendant_bottom + 14)

yy, xx = np.mgrid[hy1:hy2, hx1:hx2]
wx = np.ones_like(xx, dtype=np.float32)
tap_x = 12
wx[:, :tap_x] = (1.0 - np.cos(np.linspace(0, np.pi, tap_x)))[None, :] / 2.0
wx[:, -tap_x:] = (1.0 - np.cos(np.linspace(np.pi, 0, tap_x)))[None, :] / 2.0

w_head_y = 0.5 - 0.5 * np.cos(np.pi * np.clip((float(y_shoulder_t + 4) - yy) / 8.0, 0.0, 1.0))
w_choker = (0.5 - 0.5 * np.cos(np.pi * np.clip((float(y_choker_bottom + 6) - yy) / 8.0, 0.0, 1.0))) * (0.5 - 0.5 * np.cos(np.pi * np.clip((22.0 - np.abs(xx - t_cx)) / 5.0, 0.0, 1.0)))
w_pend = (0.5 - 0.5 * np.cos(np.pi * np.clip((float(y_pendant_bottom + 6) - yy) / 8.0, 0.0, 1.0))) * (0.5 - 0.5 * np.cos(np.pi * np.clip((13.0 - np.abs(xx - t_cx)) / 4.0, 0.0, 1.0)))

comp_mask = (np.maximum(np.maximum(w_head_y, w_choker), w_pend) * wx)[:, :, None]
orig_patch = canvas_t[hy1:hy2, hx1:hx2].astype(np.float32)
canvas_t[hy1:hy2, hx1:hx2] = np.clip(orig_patch * (1.0 - comp_mask) + warped_p[hy1:hy2, hx1:hx2] * comp_mask, 0, 255).astype(np.uint8)

# 6. Harmonize Portrait Studio Background White with Turnaround Left Margin
turnaround_left_bg = np.median(canvas_t[10:40, 10:50], axis=(0, 1)).astype(np.float32)
portrait_corner_bg = np.median(p_img[10:40, -50:-10], axis=(0, 1)).astype(np.float32)
p_bg_weight = np.clip((p_gray.astype(np.float32) - 165.0) / 45.0, 0.0, 1.0)[:, :, None] * (1.0 - core_mask[:, :, None])
p_harmonized = np.clip(p_img.astype(np.float32) + (turnaround_left_bg - portrait_corner_bg)[None, None, :] * p_bg_weight, 0, 255)

# 7. Assemble 2040x864 Master 5-View Bible [포트리트 / 좌면 / 전면 / 후면 / 우면]
blend_w = 48
master = np.zeros((864, 2040, 3), dtype=np.float32)
master[:, :576] = p_harmonized
alpha = ((1.0 - np.cos(np.linspace(0, np.pi, blend_w))) / 2.0).reshape(1, blend_w, 1)
master[:, 576 - blend_w:576] = master[:, 576 - blend_w:576] * (1.0 - alpha) + canvas_t[:, :blend_w].astype(np.float32) * alpha
master[:, 576:] = canvas_t[:, blend_w:].astype(np.float32)

res = np.clip(master, 0, 255).astype(np.uint8)
for out_fn in ["TeenIdol_5thGen_v2_Master_5View_Official_Bible.png", "TeenIdol_5thGen_Master_5View_Official_Bible.png"]:
    out_p = '/root/ComfyUI/output/image/' + out_fn
    cv2.imwrite(out_p, res)
    print(f"🎉 Saved v2 5-View Master Character Bible: {out_p} ({res.shape[1]}x{res.shape[0]})")

# 8. Quantitative Verification
p_roi = p_img[50:565, 95:480]
p_sc = cv2.resize(p_roi, (int(round(p_roi.shape[1]*s)), int(round(p_roi.shape[0]*s))), interpolation=cv2.INTER_AREA)
ncc = float(cv2.matchTemplate(canvas_t[:220, 420:720], p_sc, cv2.TM_CCOEFF_NORMED).max())
print(f"📊 [Verification] TeenIdol_5thGen_v2 Portrait<->Front Bust+Hair NCC = {ncc:.4f} (Isotropic Scale s={s:.3f})")
"""
    subprocess.run(["ssh", "zenos-b", "docker exec -i zenos-comfyui python3 -"], input=script, text=True, check=True)


if __name__ == "__main__":
    build_teen_idol_v2_5view_bible()
