"""캐릭터 얼굴 채점: 멤버 간 구분도와 시트 내 동일성 유지를 ArcFace 코사인 유사도로 잰다.

사용 (5090 ComfyUI 컨테이너 안에서 실행 — insightface + buffalo_l 필요):
  python3 face_score.py --portrait Sora=a.png --portrait Mina=b.png ... \
                        [--sheet Sora=sheet_a.png ...] [--json out.json]

출력:
  - inter: 초상끼리의 유사도 행렬과 평균. 낮을수록 멤버 얼굴이 서로 다르다.
  - keep: 시트에서 찾은 얼굴 각각이 자기 초상과 얼마나 닮았는지. 높을수록 동일 인물 유지.
    swap: 그 얼굴이 다른 멤버 초상과 더 닮은 경우(멤버가 뒤바뀌어 보임).
ArcFace(w600k_r50) 기준 대략: 같은 사람 > 0.45, 다른 사람 < 0.25.
"""
import argparse
import json
import sys

import cv2
import numpy as np
from insightface.app import FaceAnalysis

MODEL_ROOT = "/root/ComfyUI/checkpoints/auxiliary"


def parse_pairs(items):
    out = {}
    for item in items or []:
        name, _, path = item.partition("=")
        if not path:
            sys.exit(f"형식 오류: {item} (이름=경로)")
        out[name] = path
    return out


def faces_in(app, path):
    img = cv2.imread(path)
    if img is None:
        sys.exit(f"이미지를 읽지 못함: {path}")
    faces = app.get(img)
    # 왼쪽부터 순서대로 (턴어라운드 시점 순서와 맞춤)
    faces.sort(key=lambda f: f.bbox[0])
    return [(f.normed_embedding, float(f.det_score), [int(v) for v in f.bbox]) for f in faces]


def biggest_face(app, path):
    found = faces_in(app, path)
    if not found:
        return None
    return max(found, key=lambda f: (f[2][2] - f[2][0]) * (f[2][3] - f[2][1]))[0]


def select_candidates(app, cands):
    """멤버별 후보 중, 멤버 간 최대 유사도가 가장 낮은 조합을 고른다 (동률이면 평균이 낮은 쪽).

    같은 프롬프트라도 얼굴은 시드가 정한다(반복 2-e 실험). 그래서 얼굴 문구를 다듬는 대신
    시드 후보를 여러 장 만들고 여기서 고른다.
    """
    import itertools

    pool = {}
    for name, paths in cands.items():
        pool[name] = []
        for p in paths.split(","):
            e = biggest_face(app, p)
            if e is None:
                print(f"후보 제외(얼굴 없음): {name} {p}")
                continue
            pool[name].append((p, e))
        if not pool[name]:
            sys.exit(f"{name}: 쓸 수 있는 후보가 없음")
    names = list(pool)
    best = None
    for combo in itertools.product(*(pool[n] for n in names)):
        sims = [float(np.dot(a[1], b[1])) for a, b in itertools.combinations(combo, 2)]
        key = (max(sims), float(np.mean(sims)))
        if best is None or key < best[0]:
            best = (key, combo)
    total = int(np.prod([len(pool[n]) for n in names]))
    print(f"== 후보 선택: {total}개 조합 중 최대 {best[0][0]:.3f} 평균 {best[0][1]:.3f}")
    for n, (p, _) in zip(names, best[1]):
        print(f"   {n}: {p}")
    return {n: p for n, (p, _) in zip(names, best[1])}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--portrait", action="append")
    ap.add_argument("--cand", action="append",
                    help="이름=a.png,b.png,... 멤버별 초상 후보. 서로 가장 덜 닮은 조합을 고른다")
    ap.add_argument("--sheet", action="append")
    ap.add_argument("--json")
    args = ap.parse_args()

    app = FaceAnalysis(name="buffalo_l", root=MODEL_ROOT,
                       allowed_modules=["detection", "recognition"],
                       providers=["CPUExecutionProvider"])
    app.prepare(ctx_id=-1, det_size=(640, 640))

    portraits = parse_pairs(args.portrait)
    if args.cand:
        portraits = select_candidates(app, parse_pairs(args.cand))
    if not portraits:
        sys.exit("--portrait 또는 --cand 가 필요함")
    sheets = parse_pairs(args.sheet)
    names = list(portraits)

    emb = {}
    for name, path in portraits.items():
        found = faces_in(app, path)
        if not found:
            sys.exit(f"초상에서 얼굴을 못 찾음: {name}")
        # 초상은 가장 큰 얼굴 하나
        emb[name] = max(found, key=lambda f: (f[2][2] - f[2][0]) * (f[2][3] - f[2][1]))[0]

    n = len(names)
    mat = np.array([[float(np.dot(emb[a], emb[b])) for b in names] for a in names])
    off = [mat[i, j] for i in range(n) for j in range(n) if i < j]
    result = {
        "names": names,
        "inter_matrix": [[round(v, 3) for v in row] for row in mat.tolist()],
        "inter_mean": round(float(np.mean(off)), 3) if off else None,
        "inter_max": round(float(np.max(off)), 3) if off else None,
        "sheets": {},
    }

    print("== 멤버 간 유사도 (낮을수록 구분됨)")
    print("        " + " ".join(f"{x[:6]:>7}" for x in names))
    for i, a in enumerate(names):
        print(f"{a[:7]:>7} " + " ".join(f"{mat[i, j]:7.3f}" for j in range(n)))
    print(f"inter 평균 {result['inter_mean']}  최대 {result['inter_max']}")

    sheet_emb = {}
    for name, path in sheets.items():
        rows = []
        found = faces_in(app, path)
        if found:
            # 시트 대표 얼굴 = 시트에서 찾은 얼굴 임베딩 평균 (영상 단계가 실제로 참조하는 얼굴)
            m = np.mean([f[0] for f in found], axis=0)
            sheet_emb[name] = m / np.linalg.norm(m)
        for e, det, box in found:
            sims = {m: float(np.dot(e, emb[m])) for m in names}
            best = max(sims, key=sims.get)
            rows.append({"bbox": box, "det": round(det, 3),
                         "own": round(sims[name], 3),
                         "best_other": round(max(v for m, v in sims.items() if m != name), 3) if n > 1 else None,
                         "swap": best != name})
        own = [r["own"] for r in rows]
        result["sheets"][name] = {
            "faces": len(rows),
            "keep_mean": round(float(np.mean(own)), 3) if own else None,
            "keep_min": round(float(np.min(own)), 3) if own else None,
            "swaps": sum(r["swap"] for r in rows),
            "rows": rows,
        }
        s = result["sheets"][name]
        print(f"== 시트 {name}: 얼굴 {s['faces']}개, keep 평균 {s['keep_mean']} 최소 {s['keep_min']}, 뒤바뀜 {s['swaps']}")

    # 시트끼리의 구분도: 영상에 실제로 쓰이는 얼굴이 멤버마다 다른가
    sn = [x for x in names if x in sheet_emb]
    if len(sn) > 1:
        smat = [[float(np.dot(sheet_emb[a], sheet_emb[b])) for b in sn] for a in sn]
        soff = [smat[i][j] for i in range(len(sn)) for j in range(len(sn)) if i < j]
        result["sheet_inter_matrix"] = [[round(v, 3) for v in row] for row in smat]
        result["sheet_inter_mean"] = round(float(np.mean(soff)), 3)
        result["sheet_inter_max"] = round(float(np.max(soff)), 3)
        print(f"== 시트 간 유사도: 평균 {result['sheet_inter_mean']}  최대 {result['sheet_inter_max']}")
    keeps = [s["keep_mean"] for s in result["sheets"].values() if s["keep_mean"] is not None]
    if keeps:
        result["keep_mean"] = round(float(np.mean(keeps)), 3)
        result["swaps"] = sum(s["swaps"] for s in result["sheets"].values())
        print(f"== 요약: inter {result['inter_mean']} / sheet_inter {result.get('sheet_inter_mean')} / keep {result['keep_mean']} / 뒤바뀜 {result['swaps']}")

    if args.json:
        with open(args.json, "w", encoding="utf-8") as f:
            json.dump(result, f, ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
