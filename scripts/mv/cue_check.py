# 큐시트 자동 검사 (R3): 규칙 위반 목록과 점수
# 사용: python3 cue_check.py packet.json <창 시작> <창 끝> 이름1,이름2 cue1.json ...
import json, sys, re
pk = json.load(open(sys.argv[1])); w0, w1 = float(sys.argv[2]), float(sys.argv[3])
bars = [b for b in pk["bar_starts_s"] if w0 - .01 <= b <= w1 + .01] + [w1]
names = set(sys.argv[4].split(","))
for f in sys.argv[5:]:
    txt = open(f, encoding="utf-8").read()
    try:
        cs = json.loads(re.search(r"\{.*\}", txt, re.S).group(0))
    except Exception as e:
        print(f, "JSON 실패", e); continue
    sh, err = cs["shots"], []
    on = lambda t: any(abs(t - b) < .02 for b in bars)
    if abs(sh[0]["start_s"] - w0) > .02 or abs(sh[-1]["end_s"] - w1) > .02: err.append("범위 불일치")
    for a, b in zip(sh, sh[1:]):
        if abs(a["end_s"] - b["start_s"]) > .02: err.append(f"{a['id']}-{b['id']} 틈/겹침")
    for s in sh:
        d = s["end_s"] - s["start_s"]
        if not (on(s["start_s"]) and on(s["end_s"])): err.append(f"{s['id']} 마디 밖 경계")
        if not 4.9 <= d <= 15.1: err.append(f"{s['id']} 길이 {d:.2f}s")
        bad = set(s["members"]) - names
        if bad: err.append(f"{s['id']} 모르는 이름 {bad}")
        for k in ("start_pose", "end_pose"):
            if re.search(r"dynamic|energetic|powerful", s.get(k, ""), re.I): err.append(f"{s['id']} {k} 모호어")
    seen = set(m for s in sh for m in s["members"])
    if names - seen: err.append(f"미등장 {names - seen}")
    locs = {s["location"] for s in sh}
    if len(locs) > 2: err.append(f"장소 {len(locs)}개")
    hook = [s for s in sh if "NEON ROOFTOP" in s.get("lyric", "").upper()]
    if hook and set(hook[0]["members"]) != names: err.append("훅 샷 전원 아님")
    lens = ", ".join(f"{s['end_s'] - s['start_s']:.1f}" for s in sh)
    print(f"== {f}: 샷 {len(sh)}개 ({lens}s), 장소 {len(locs)}, 위반 {len(err)}")
    for e in err: print("   -", e)
