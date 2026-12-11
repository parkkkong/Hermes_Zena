# 추가 검사: 가사 줄 중간 컷 수, 얼굴 가림 표현
import json, sys, re
pk = json.load(open(sys.argv[1]))
for f in sys.argv[2:]:
    cs = json.loads(re.search(r"\{.*\}", open(f, encoding="utf-8").read(), re.S).group(0)); sh = cs["shots"]
    cuts = [s["end_s"] for s in sh[:-1]]
    mid = [c for c in cuts if any(l["start_s"] + .5 < c < l["end_s"] - .5 for l in pk["lyric_lines"])]
    hide = [f'{s["id"]}:{m.group(0)}' for s in sh for k in ("start_pose", "end_pose") for m in re.finditer(r"silhouette|back to (the )?camera|backs? to (the )?camera|facing away|toward the sky|cover(ing)? (her )?face|back view", s[k], re.I)]
    print(f"   {f}: 가사 중간 컷 {len(mid)}/{len(cuts)} {mid}  얼굴 가림 {hide}")
# 대형 검사 (v3 규칙 12): 2명 이상 샷은 시작·끝 자세에 좌→우 순서가 있어야 하고, 순서가 같아야 한다
for f in sys.argv[2:]:
    cs = json.loads(re.search(r"\{.*\}", open(f, encoding="utf-8").read(), re.S).group(0))
    bad = []
    for s in cs["shots"]:
        if len(s["members"]) < 2: continue
        seq = []
        for k in ("start_pose", "end_pose"):
            m = re.search(r"left to right:?\s*([^.;]+)", s[k], re.I)
            seq.append([n.strip() for n in m.group(1).split(",")] if m else None)
        if None in seq: bad.append(f"{s['id']} 순서 없음")
        elif seq[0] != seq[1] and not re.search(r"swap|switch|trade places|change places", s["action"], re.I): bad.append(f"{s['id']} 시작·끝 순서 다름 {seq}")
    print(f"   {f}: 대형 문제 {bad}")
