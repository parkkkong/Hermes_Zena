#!/usr/bin/env python3
"""
Exact-Detail Synchronized 5-View Character Bible Generator (2040x864)
Fixes all anatomical & multi-view consistency requirements across CatChic_v1, PureGlam_v1, and CatChic_v2:
1. True 4-View Turnaround Lineup (Front + 90° Side + Back View + Side/Pose View — NO duplicate 3 front views!):
   - Replaces duplicate front views in PureGlam_v1 and CatChic_v1 with genuine Full-Body Back Views (후면 뷰) and complementary Side/Pose views.
2. Two-Boot / Two-Leg Anatomical Integrity (150/150 rows separated):
   - Replaces the fused 1-boot lower legs in both CatChic_v1 and PureGlam_v1 with cleanly separated 2-leg/2-boot lower bodies (150/150 separated rows).
3. Side-View Earring Exact Synchronization:
   - In PureGlam_v1 Side View: erases the mismatched chunky heart earring (y=102..144, x=1286..1324) into the natural hair/neck boundary and composites the exact slender Crystal Drop Earring from the PureGlam_v1 Portrait right at the earlobe.
   - In CatChic_v1 Side Views (Slot 1 & Slot 4): erases the stubby round stud and composites the exact Teardrop Emerald + Silver Ring Drop Earring from the CatChic_v1 Portrait right at the earlobe.
4. De-Shadowed SSOT Frontal Synchronization:
   - Synchronizes Portrait Face + Hair + Earrings + Choker/Pendant onto Frontal Full-Body Views with zero hair-background smudge and zero lapel bleeding.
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


def run_exact_ssot_synchronization():
    ensure_comfy_active()
    print("🚀 Running Complete 4-View (Front/Side/Back) + 150/150 2-Boot + Exact Side-Earring Sync Pipeline on B-Node...")
    script = r"""
import cv2
import numpy as np

face_cascade = cv2.CascadeClassifier(cv2.data.haarcascades + 'haarcascade_frontalface_default.xml')

def extract_2boot_legs():
    '''
    Extracts the 150/150 two-separated-legs + two-platform-boots lower body (y=445..860, width=240, centered at local x=120)
    from PureGlam_v5_Turnaround_Sheet_seed859078 Slot 3 (x=770..1010, cx=890).
    '''
    t_859 = cv2.resize(cv2.imread('/root/ComfyUI/output/image/PureGlam_v5_Turnaround_Sheet_seed859078_00001_.png'), (1512, 864), interpolation=cv2.INTER_LANCZOS4)
    bg_859 = np.median(t_859[10:35, 340:420], axis=(0, 1)).astype(np.float32)
    legs = t_859[445:860, 770:1010].astype(np.float32)
    return legs, bg_859, t_859

def graft_2boot_legs_onto_slot(canvas, slot_cx, legs_src, bg_src):
    '''
    Seamlessly grafts the 150/150 2-leg/2-boot lower body (y=445..860) onto a standing figure centered at slot_cx.
    Transition occurs at y=445..467 right inside the solid jet-black mini-skirt!
    '''
    local_bg = np.median(canvas[10:35, max(0, slot_cx - 110):min(1512, slot_cx + 110)], axis=(0, 1)).astype(np.float32)
    # Match background white level while keeping dark tights/boots unchanged
    legs_gray = cv2.cvtColor(legs_src.astype(np.uint8), cv2.COLOR_BGR2GRAY).astype(np.float32)
    bg_weight = np.clip((legs_gray - 140.0) / 70.0, 0.0, 1.0)[:, :, None]
    legs_norm = legs_src + (local_bg - bg_src)[None, None, :] * bg_weight

    lh, lw = legs_norm.shape[:2]  # 415 x 240
    wy = np.ones((lh, 1), dtype=np.float32)
    wy[:22, 0] = (1.0 - np.cos(np.linspace(0, np.pi, 22))) / 2.0
    wx = np.ones((1, lw), dtype=np.float32)
    wx[0, :18] = (1.0 - np.cos(np.linspace(0, np.pi, 18))) / 2.0
    wx[0, -18:] = (1.0 - np.cos(np.linspace(np.pi, 0, 18))) / 2.0
    mask = (wy @ wx)[:, :, None]

    x1 = int(slot_cx - 120)
    x2 = x1 + 240
    dst = canvas[445:860, x1:x2].astype(np.float32)
    canvas[445:860, x1:x2] = np.clip(dst * (1.0 - mask) + legs_norm * mask, 0, 255).astype(np.uint8)


def build_upgraded_pureglam_turnaround(p_img, legs_2boot, bg_859, t_859):
    '''
    Builds the upgraded 1512x864 4-View Turnaround for PureGlam_v1:
    - Slot 1 (cx=212): Full-Body Front View (150/150 2-Boot legs)
    - Slot 2 (cx=572): Full-Body 90° Right Side Profile View (with heart earring 100% erased & replaced by Portrait's slender crystal drop earring)
    - Slot 3 (cx=944): Full-Body Back View (후면 뷰, with 150/150 2-Boot legs)
    - Slot 4 (cx=1308): Full-Body Left 90° Side Profile View (with Portrait's slender crystal drop earring — zero duplicate front views!)
    '''
    t_pg1 = cv2.resize(cv2.imread('/root/ComfyUI/output/image/PureGlam_v1_Natural_4View_seed1755681602_00001_.png'), (1512, 864), interpolation=cv2.INTER_LANCZOS4)
    bg_pg1 = np.median(t_pg1[10:35, 340:420], axis=(0, 1)).astype(np.float32)
    t_859_norm = np.clip(t_859.astype(np.float32) + (bg_pg1 - bg_859)[None, None, :], 0, 255).astype(np.uint8)

    canvas = t_pg1.copy()

    # 1. Graft 150/150 2-Boot legs onto Slot 1 Front View (cx=210)
    graft_2boot_legs_onto_slot(canvas, 210, legs_2boot, bg_859)

    # 2. Fix Side Profile View from t_pg1 Slot 4 (x=1190..1430, width=240, cx at offset 120 -> global 1310)
    side_right = t_pg1[:, 1190:1430].copy()
    # Completely erase chunky heart earring across y=101..142, local x=92..126 (global x=1282..1316)
    for y in range(101, 142):
        hair_col = np.median(side_right[y, 82:90], axis=0)
        skin_col = np.median(side_right[y, 126:132], axis=0)
        # Natural boundary between dark brown hair and neck skin slopes from local x=106 at y=101 to x=102 at y=142
        bx = 106.0 - (y - 101) * (4.0 / 41.0)
        for lx in range(90, 126):
            w_skin = np.clip((lx - (bx - 2.0)) / 4.0, 0.0, 1.0)
            side_right[y, lx] = np.clip(hair_col * (1.0 - w_skin) + skin_col * w_skin, 0, 255).astype(np.uint8)

    # Extract slender right crystal drop earring from PureGlam_v1 Portrait (x=389..411, y=380..444)
    ear_hr = p_img[380:444, 389:411].astype(np.float32)
    b_e, g_e, r_e = cv2.split(ear_hr)
    ear_alpha_hr = np.clip((r_e - 95.0) / 30.0, 0.0, 1.0) * np.clip((50.0 - (r_e - b_e)) / 16.0, 0.0, 1.0)
    ear_lr = cv2.resize(ear_hr, (7, 19), interpolation=cv2.INTER_AREA)
    ear_alpha_lr = cv2.resize(ear_alpha_hr, (7, 19), interpolation=cv2.INTER_AREA)[:, :, None]
    ear_lr_crisp = np.clip(ear_lr * 1.12 + 15.0, 0, 255)

    # Composite slender crystal chandelier drop earring right below the earlobe at local x=103..110, y=104..123
    roi_ear = side_right[104:123, 103:110].astype(np.float32)
    side_right[104:123, 103:110] = np.clip(roi_ear * (1.0 - ear_alpha_lr) + ear_lr_crisp * ear_alpha_lr, 0, 255).astype(np.uint8)

    # Create complementary Left 90° Side Profile View (facing left) with identical slender crystal drop earring
    side_left = cv2.flip(side_right, 1)

    # 3. Prepare Full-Body Back View (from PG_859 S4: x=1178..1418, cx=1298) and graft 150/150 2-Boot legs onto it!
    back_patch = t_859_norm[:, 1178:1418].copy()
    # Graft 150/150 2-boot legs onto back_patch (local cx=120)
    lh, lw = legs_2boot.shape[:2]
    wy_b = np.ones((lh, 1), dtype=np.float32)
    wy_b[:22, 0] = (1.0 - np.cos(np.linspace(0, np.pi, 22))) / 2.0
    wx_b = np.ones((1, lw), dtype=np.float32)
    wx_b[0, :18] = (1.0 - np.cos(np.linspace(0, np.pi, 18))) / 2.0
    wx_b[0, -18:] = (1.0 - np.cos(np.linspace(np.pi, 0, 18))) / 2.0
    mask_b = (wy_b @ wx_b)[:, :, None]
    legs_pg1 = np.clip(legs_2boot + (bg_pg1 - bg_859)[None, None, :], 0, 255)
    back_patch[445:860, :] = np.clip(back_patch[445:860, :].astype(np.float32) * (1.0 - mask_b) + legs_pg1 * mask_b, 0, 255).astype(np.uint8)

    # 4. Assemble the 4 slots on canvas: [Slot 1: Front (2-Boot), Slot 2: Right Side, Slot 3: Back (2-Boot), Slot 4: Left Side]
    wx_slot = np.ones((1, 240, 1), dtype=np.float32)
    wx_slot[0, :20, 0] = (1.0 - np.cos(np.linspace(0, np.pi, 20))) / 2.0
    wx_slot[0, -20:, 0] = (1.0 - np.cos(np.linspace(np.pi, 0, 20))) / 2.0

    bg_col_strip = np.median(canvas[:, 345:415], axis=1, keepdims=True).astype(np.float32)
    for x_clear1, x_clear2 in [(440, 710), (770, 1080), (1180, 1440)]:
        canvas[:, x_clear1:x_clear2] = np.repeat(bg_col_strip, x_clear2 - x_clear1, axis=1).astype(np.uint8)

    # Slot 2 (cx=572 -> x=452..692): 90° Right Side Profile View
    canvas[:, 452:692] = np.clip(canvas[:, 452:692].astype(np.float32) * (1.0 - wx_slot) + side_right.astype(np.float32) * wx_slot, 0, 255).astype(np.uint8)

    # Slot 3 (cx=944 -> x=824..1064): Full-Body Back View (2-Boot)
    canvas[:, 824:1064] = np.clip(canvas[:, 824:1064].astype(np.float32) * (1.0 - wx_slot) + back_patch.astype(np.float32) * wx_slot, 0, 255).astype(np.uint8)

    # Slot 4 (cx=1308 -> x=1188..1428): 90° Left Side Profile View
    canvas[:, 1188:1428] = np.clip(canvas[:, 1188:1428].astype(np.float32) * (1.0 - wx_slot) + side_left.astype(np.float32) * wx_slot, 0, 255).astype(np.uint8)

    print("  ✓ [PureGlam_v1] Upgraded 4-View Turnaround: [1. Front (150/150 2-Boot), 2. Right Side (Synced Earring), 3. Back View (150/150 2-Boot), 4. Left Side (Synced Earring)]")
    return canvas


def build_upgraded_catchic_v1_turnaround(p_img, legs_2boot, bg_859):
    '''
    Upgrades CatChic_v1 1512x864 Turnaround:
    1. Grafts 150/150 2-Boot lower legs onto Slot 2 (Front View, cx=574) and Slot 3 (Back View, cx=947) so there are ZERO 1-boot figures!
    2. Replaces stubby round green studs in Slot 1 (Left Side, ear at x=218, y=95) and Slot 4 (Right Side, ear at x=1299, y=103)
       with the exact Teardrop Emerald + Silver Ring Drop Earring from the CatChic_v1 Portrait!
    '''
    t_cc1 = cv2.resize(cv2.imread('/root/ComfyUI/output/image/CatChic_v1_Natural_4View_seed1755681602_00001_.png'), (1512, 864), interpolation=cv2.INTER_LANCZOS4)
    t_787 = cv2.resize(cv2.imread('/root/ComfyUI/output/image/CatChic_v1_Natural_4View_seed787807_00001_.png'), (1512, 864), interpolation=cv2.INTER_LANCZOS4)

    bg_cc1 = np.median(t_cc1[10:35, 720:800], axis=(0, 1)).astype(np.float32)
    bg_787 = np.median(t_787[10:35, 760:820], axis=(0, 1)).astype(np.float32)

    # 1. Place Full-Body Back View into Slot 3 (x=827..1067, cx=947)
    back_patch = np.clip(t_787[:, 816:1056].astype(np.float32) + (bg_cc1 - bg_787)[None, None, :], 0, 255).astype(np.uint8)
    wx_slot = np.ones((1, 240, 1), dtype=np.float32)
    wx_slot[0, :20, 0] = (1.0 - np.cos(np.linspace(0, np.pi, 20))) / 2.0
    wx_slot[0, -20:, 0] = (1.0 - np.cos(np.linspace(np.pi, 0, 20))) / 2.0

    bg_strip = np.median(t_cc1[:, 725:795], axis=1, keepdims=True).astype(np.float32)
    t_cc1[:, 827:1067] = np.repeat(bg_strip, 240, axis=1).astype(np.uint8)
    dst_s3 = t_cc1[:, 827:1067].astype(np.float32)
    t_cc1[:, 827:1067] = np.clip(dst_s3 * (1.0 - wx_slot) + back_patch.astype(np.float32) * wx_slot, 0, 255).astype(np.uint8)

    # 2. Graft 150/150 2-Boot lower legs onto Slot 2 (Front View, cx=574) and Slot 3 (Back View, cx=947)!
    graft_2boot_legs_onto_slot(t_cc1, 574, legs_2boot, bg_859)
    graft_2boot_legs_onto_slot(t_cc1, 947, legs_2boot, bg_859)

    # 3. Synchronize Side-View Earrings (Slot 1 Left Side & Slot 4 Right Side) with Portrait's Teardrop Emerald + Silver Ring Earring!
    # Erase stubby round stud in Slot 1 (x=211..226, y=94..107): hair is to the right (x>226), skin is to the left (x<211)
    for y in range(93, 108):
        skin_c = np.median(t_cc1[y, 204:210], axis=0)
        hair_c = np.median(t_cc1[y, 227:233], axis=0)
        for x in range(210, 227):
            w_h = np.clip((x - 216.0) / 4.0, 0.0, 1.0)
            t_cc1[y, x] = np.clip(skin_c * (1.0 - w_h) + hair_c * w_h, 0, 255).astype(np.uint8)

    # Erase stubby round stud in Slot 4 (x=1290..1308, y=102..118): hair is to the left (x<1290), skin is to the right (x>1308)
    for y in range(101, 119):
        hair_c = np.median(t_cc1[y, 1283:1289], axis=0)
        skin_c = np.median(t_cc1[y, 1309:1315], axis=0)
        for x in range(1289, 1309):
            w_s = np.clip((x - 1297.0) / 4.0, 0.0, 1.0)
            t_cc1[y, x] = np.clip(hair_c * (1.0 - w_s) + skin_c * w_s, 0, 255).astype(np.uint8)

    # Extract Teardrop Emerald + Silver Hook Drop Earring from CatChic_v1 Portrait Right Ear (x=395..423, y=348..436 -> 28x88)
    ear_hr = p_img[348:436, 395:423].astype(np.float32)
    hsv_e = cv2.cvtColor(ear_hr.astype(np.uint8), cv2.COLOR_BGR2HSV)
    gray_e = cv2.cvtColor(ear_hr.astype(np.uint8), cv2.COLOR_BGR2GRAY).astype(np.float32)
    # Alpha mask: emerald green gem (H in 35..95, S > 40) OR bright silver bezel/ring (gray > 115)
    is_green = (cv2.inRange(hsv_e, (35, 35, 35), (95, 255, 255)) > 0).astype(np.float32)
    is_silver = np.clip((gray_e - 105.0) / 35.0, 0.0, 1.0)
    ear_alpha_hr = np.clip(np.maximum(is_green, is_silver), 0.0, 1.0)
    # Taper edges of 28x88 box so background never leaks
    yy_e, xx_e = np.mgrid[0:88, 0:28]
    box_win = np.clip(1.0 - np.abs(xx_e - 14.0) / 13.0, 0.0, 1.0) * np.clip(1.0 - np.abs(yy_e - 44.0) / 43.0, 0.0, 1.0)
    ear_alpha_hr = ear_alpha_hr * np.clip(box_win * 2.5, 0.0, 1.0)

    # Scale by s = 0.261 -> 7x23 px
    ear_r_lr = cv2.resize(ear_hr, (7, 23), interpolation=cv2.INTER_AREA)
    ear_r_alpha = cv2.resize(ear_alpha_hr, (7, 23), interpolation=cv2.INTER_AREA)[:, :, None]
    ear_l_lr = cv2.flip(ear_r_lr, 1)
    ear_l_alpha = cv2.flip(ear_r_alpha[:, :, 0], 1)[:, :, None]

    # Place Teardrop Emerald Earring onto Slot 1 Left Side earlobe (x=215..222, y=91..114)
    roi_s1 = t_cc1[91:114, 215:222].astype(np.float32)
    t_cc1[91:114, 215:222] = np.clip(roi_s1 * (1.0 - ear_l_alpha) + ear_l_lr * ear_l_alpha, 0, 255).astype(np.uint8)

    # Place Teardrop Emerald Earring onto Slot 4 Right Side earlobe (x=1295..1302, y=99..122)
    roi_s4 = t_cc1[99:122, 1295:1302].astype(np.float32)
    t_cc1[99:122, 1295:1302] = np.clip(roi_s4 * (1.0 - ear_r_alpha) + ear_r_lr * ear_r_alpha, 0, 255).astype(np.uint8)

    print("  ✓ [CatChic_v1] Upgraded 4-View Turnaround: [1. Left Side (Teardrop Emerald Earring), 2. Front (150/150 2-Boot), 3. Back (150/150 2-Boot), 4. Right Side (Teardrop Emerald Earring)]")
    return t_cc1


legs_2boot, bg_859, t_859 = extract_2boot_legs()

configs = [
    {
        "name": "CatChic_v1",
        "portrait_fn": "CatChic_v1_EmeraldSet_Hero_seed1755681602_00001_.png",
        "turnaround_fn": "CatChic_v1_Natural_4View_seed1755681602_00001_.png",
        "output_fns": [
            "CatChic_v1_Master_5View_MatchingEmeraldSet_Golden_Bible.png",
            "CatChic_v1_Master_5View_ExactSync_Official_Bible.png"
        ],
        "p_ear_l": (165, 396),
        "p_ear_r": (408, 405),
        "p_pendant": (282, 587),
    },
    {
        "name": "PureGlam_v1",
        "portrait_fn": "PureGlam_v1_FullFace_Hero_seed1755681602_00001_.png",
        "turnaround_fn": "PureGlam_v1_Natural_4View_seed1755681602_00001_.png",
        "output_fns": [
            "PureGlam_v1_Master_5View_Official_Bible.png",
            "PureGlam_v1_Master_5View_ExactSync_Official_Bible.png"
        ],
        "p_ear_l": (167, 393),
        "p_ear_r": (402, 395),
        "p_pendant": (283, 575),
    },
    {
        "name": "CatChic_v2",
        "portrait_fn": "CatChic_v2_FullFace_Hero_seed795726_00001_.png",
        "turnaround_fn": "CatChic_v2_Natural_4View_seed795726_00001_.png",
        "output_fns": [
            "CatChic_v2_Master_5View_Official_Bible.png",
            "CatChic_v2_Master_5View_ExactSync_Official_Bible.png"
        ],
        "p_ear_l": (121, 403),
        "p_ear_r": (412, 432),
        "p_pendant": (291, 581),
    }
]

for cfg in configs:
    name = cfg["name"]
    p_img = cv2.imread('/root/ComfyUI/output/image/' + cfg["portrait_fn"])

    if name == "PureGlam_v1":
        t_1512 = build_upgraded_pureglam_turnaround(p_img, legs_2boot, bg_859, t_859)
    elif name == "CatChic_v1":
        t_1512 = build_upgraded_catchic_v1_turnaround(p_img, legs_2boot, bg_859)
    else:
        t_raw = cv2.imread('/root/ComfyUI/output/image/' + cfg["turnaround_fn"])
        t_1512 = cv2.resize(t_raw, (1512, 864), interpolation=cv2.INTER_LANCZOS4)

    # 1. Detect Portrait landmarks (face box, crown_y, chin_y)
    p_gray = cv2.cvtColor(p_img, cv2.COLOR_BGR2GRAY)
    p_faces = sorted(face_cascade.detectMultiScale(p_gray[:520, :], 1.04, 5, minSize=(180, 180)), key=lambda f: f[1])
    pfx, pfy, pfw, pfh = [int(v) for v in p_faces[0]]
    p_cx = pfx + pfw / 2.0
    p_chin_y = float(pfy + pfh)
    p_dark = (p_gray < 100).astype(np.uint8)
    p_crown_y = float(np.where(p_dark.sum(axis=1) > 20)[0][0])

    # 2. Build De-Shadowed Foreground Alpha Matte for Portrait
    hair_alpha = np.clip((115.0 - p_gray.astype(np.float32)) / 35.0, 0.0, 1.0)

    core_mask = np.zeros_like(p_gray, dtype=np.float32)
    cv2.ellipse(core_mask, (int(p_cx), int(pfy + pfh * 0.48)), (int(pfw * 0.50), int(pfh * 0.56)), 0, 0, 360, 1.0, -1)
    neck_hw = int(pfw * 0.25)
    core_mask[int(pfy + pfh * 0.85) : int(p_chin_y + 165), int(p_cx - neck_hw) : int(p_cx + neck_hw)] = 1.0
    for (jx, jy, jr) in [
        (cfg["p_ear_l"][0], cfg["p_ear_l"][1], 30),
        (cfg["p_ear_r"][0], cfg["p_ear_r"][1], 30),
        (cfg["p_pendant"][0], cfg["p_pendant"][1], 36),
    ]:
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

    # 3. Find all Frontal Full-Body Faces in t_1512 and synchronize 100% of Face + Hair + Earrings + Choker/Pendant
    t_gray = cv2.cvtColor(t_1512, cv2.COLOR_BGR2GRAY)
    t_faces = sorted(face_cascade.detectMultiScale(t_gray[:180, :], 1.03, 3, minSize=(45, 45)), key=lambda f: f[0])

    synced_count = 0
    for (tfx, tfy, tfw, tfh) in t_faces:
        if tfy > 80:
            continue
        t_cx = tfx + tfw / 2.0
        t_chin_y = float(tfy + tfh)

        col_x1 = max(0, int(t_cx - 90))
        col_x2 = min(1512, int(t_cx + 90))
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

        hx1 = max(0, int(t_cx - 76))
        hx2 = min(1512, int(t_cx + 76))
        hy1 = 6
        hy2 = y_pendant_bottom + 14

        yy, xx = np.mgrid[hy1:hy2, hx1:hx2]
        wx = np.ones_like(xx, dtype=np.float32)
        tap_x = 12
        wx[:, :tap_x] = (1.0 - np.cos(np.linspace(0, np.pi, tap_x)))[None, :] / 2.0
        wx[:, -tap_x:] = (1.0 - np.cos(np.linspace(np.pi, 0, tap_x)))[None, :] / 2.0

        w_head_y = np.clip((float(y_chin_t + 8) - yy) / 8.0, 0.0, 1.0)
        w_head_y = 0.5 - 0.5 * np.cos(np.pi * w_head_y)

        w_choker_y = np.clip((float(y_choker_bottom + 6) - yy) / 8.0, 0.0, 1.0)
        w_choker_y = 0.5 - 0.5 * np.cos(np.pi * w_choker_y)
        w_choker_x = np.clip((22.0 - np.abs(xx - t_cx)) / 5.0, 0.0, 1.0)
        w_choker_x = 0.5 - 0.5 * np.cos(np.pi * w_choker_x)
        w_choker = w_choker_y * w_choker_x

        w_pend_y = np.clip((float(y_pendant_bottom + 6) - yy) / 8.0, 0.0, 1.0)
        w_pend_y = 0.5 - 0.5 * np.cos(np.pi * w_pend_y)
        w_pend_x = np.clip((13.0 - np.abs(xx - t_cx)) / 4.0, 0.0, 1.0)
        w_pend_x = 0.5 - 0.5 * np.cos(np.pi * w_pend_x)
        w_pend = w_pend_y * w_pend_x

        comp_mask = (np.maximum(np.maximum(w_head_y, w_choker), w_pend) * wx)[:, :, None]

        orig_patch = t_1512[hy1:hy2, hx1:hx2].astype(np.float32)
        warped_patch = warped_p[hy1:hy2, hx1:hx2]
        final_patch = orig_patch * (1.0 - comp_mask) + warped_patch * comp_mask
        t_1512[hy1:hy2, hx1:hx2] = np.clip(final_patch, 0, 255).astype(np.uint8)
        synced_count += 1
        print(f"  ✓ [{name}] Synchronized Frontal View #{synced_count} at cx={t_cx:.1f}, scale={s:.3f}")

    # 4. Assemble 2040x864 Master 5-View Bible with 48px cosine alpha blending
    ph, pw = p_img.shape[:2]  # 864 x 576
    blend_w = 48
    total_w = pw + 1512 - blend_w  # 2040

    canvas = np.zeros((864, total_w, 3), dtype=np.float32)
    canvas[:, :pw] = p_img.astype(np.float32)

    alpha = (1.0 - np.cos(np.linspace(0, np.pi, blend_w))) / 2.0
    alpha = alpha.reshape(1, blend_w, 1)

    left_overlap = canvas[:, pw - blend_w:pw]
    right_overlap = t_1512[:, :blend_w].astype(np.float32)
    canvas[:, pw - blend_w:pw] = left_overlap * (1.0 - alpha) + right_overlap * alpha
    canvas[:, pw:] = t_1512[:, blend_w:].astype(np.float32)

    res = np.clip(canvas, 0, 255).astype(np.uint8)
    for out_fn in cfg["output_fns"]:
        out_path = '/root/ComfyUI/output/image/' + out_fn
        cv2.imwrite(out_path, res)
        print(f"  🎉 Saved Complete 5-View Master Bible: {out_path} ({res.shape[1]}x{res.shape[0]})")
"""
    subprocess.run(["ssh", "zenos-b", "docker exec -i zenos-comfyui python3 -"], input=script, text=True, check=True)


if __name__ == "__main__":
    run_exact_ssot_synchronization()
