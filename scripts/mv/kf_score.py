# 키프레임 얼굴 채점 (컨테이너 안에서 실행)
# 사용: python3 kf_score.py --ref Sora=cu_sora.png ... --kf S1a=img.png:Sora,Mina ... [--json out.json]
# 얼굴마다 화면에 나와야 할 멤버와 최적 짝을 지어 keep(자기 클로즈업 유사도)을 재고,
# 그 얼굴이 4명 전체 중 자기 멤버를 가장 닮았는지(구분)를 확인한다.
import argparse, itertools, json
import cv2, numpy as np
from insightface.app import FaceAnalysis

ap = argparse.ArgumentParser()
ap.add_argument("--ref", action="append", default=[])
ap.add_argument("--kf", action="append", default=[])
ap.add_argument("--json")
a = ap.parse_args()
app = FaceAnalysis(name="buffalo_l", root="/root/ComfyUI/checkpoints/auxiliary", allowed_modules=["detection", "recognition"], providers=["CPUExecutionProvider"])
app.prepare(ctx_id=-1, det_size=(640, 640))

def faces(path):
    img = cv2.imread(path)
    fs = [f for f in app.get(img) if f.det_score > 0.5]
    return sorted(fs, key=lambda f: f.bbox[0])

ref = {}
for r in a.ref:
    n, p = r.split("="); ref[n] = max(faces(p), key=lambda f: (f.bbox[2] - f.bbox[0])).normed_embedding
names = list(ref)
out, tot = {}, {"keep": [], "ok": 0, "n": 0, "count_ok": 0}
for k in a.kf:
    kid, rest = k.split("="); path, who = rest.rsplit(":", 1); who = who.split(",")
    fs = faces(path)
    sims = np.array([[float(np.dot(f.normed_embedding, ref[n])) for n in names] for f in fs]) if fs else np.zeros((0, len(names)))
    cols = [names.index(w) for w in who]
    best, assign = -9, None
    for perm in itertools.permutations(range(len(fs)), min(len(fs), len(who))):
        s = sum(sims[fi, cols[j]] for j, fi in enumerate(perm))
        if s > best: best, assign = s, perm
    rows = []
    for j, fi in enumerate(assign or []):
        keep = sims[fi, cols[j]]; top = names[int(np.argmax(sims[fi]))]
        size = int(fs[fi].bbox[2] - fs[fi].bbox[0])
        rows.append({"member": who[j], "keep": round(keep, 3), "best_match": top, "ok": top == who[j], "face_px": size})
        tot["keep"].append(keep); tot["ok"] += top == who[j]; tot["n"] += 1
    # 얼굴 x 좌표 순서대로 본 멤버 배치 (키프레임 a·b, 영상 처음·끝의 대형 일치 확인용)
    order = [who[j] for j, fi in sorted(enumerate(assign or []), key=lambda t: t[1])]
    missing = [w for w in who if w not in [r["member"] for r in rows]]
    tot["count_ok"] += len(fs) == len(who)
    out[kid] = {"faces": len(fs), "expected": len(who), "rows": rows, "missing": missing, "order": order}
    desc = ", ".join(f'{r["member"]} {r["keep"]:.2f}{"" if r["ok"] else "→" + r["best_match"]} ({r["face_px"]}px)' for r in rows)
    print(f"== {kid}: 얼굴 {len(fs)}/{len(who)}  {desc}{'  누락 ' + str(missing) if missing else ''}  [좌→우 {'-'.join(order)}]")
km = float(np.mean(tot["keep"])) if tot["keep"] else 0
print(f"== 요약: keep 평균 {km:.3f} 최소 {min(tot['keep'], default=0):.3f} / 구분 성공 {tot['ok']}/{tot['n']} / 인원수 일치 {tot['count_ok']}/{len(a.kf)}")
if a.json: json.dump({"frames": out, "keep_mean": km, "ok": tot["ok"], "n": tot["n"]}, open(a.json, "w"), indent=1, ensure_ascii=False)
