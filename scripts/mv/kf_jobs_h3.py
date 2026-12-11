# 사용 (B-Node): python3 kf_jobs_h3.py  → /tmp/cast/jobs_kf_h3.json 을 만들고 h3ref.py로 렌더
# 큐시트 → 키프레임 작업 (H3 jobs + klein 프롬프트)
import json, re, shutil
cue = json.load(open("/tmp/cast/cue_v2.json"))
turn = {j["prefix"].split("_")[-1]: j for j in json.load(open("/tmp/cast/jobs_turn_hyb2_all.json"))}
look = {}
for n, j in turn.items():
    hair = re.search(r"Her hair: (.*?), identical", j["prompt"]).group(1).replace("solid ", "")
    jk = re.search(r"identical in all four views: (.*?);", j["prompt"]).group(1).split(",")[0].replace("fully zipped ", "")
    look[n.capitalize()] = f"{hair}, {jk}"
for n in turn: shutil.copy(f"/mnt/archive/comfyui/output/image/cu_{n}_00001_.png", f"/mnt/archive/comfyui/input/cu_{n}.png")
plate = {"L1": "plate_L1.png", "L2": "plate_L2.png"}
h3, kl = [], []
for s in cue["shots"]:
    for tag, pose in (("a", s["start_pose"]), ("b", s["end_pose"])):
        fid = s["id"] + tag; ms = s["members"]
        # H3: 멤버마다 [클로즈업, 턴어라운드] + 배경판
        refs, idents = [], []
        for m in ms:
            refs += [f"cu_{m.lower()}.png", f"f2_turn_{m.lower()}.png"]
            idents.append(f"{m} has exactly the face of <Picture {len(refs)-1}> and the hair and outfit of <Picture {len(refs)}> ({look[m]})")
        refs.append(plate[s["location"]])
        base = (f"A cinematic K-pop music video still, {s['framing']} shot, night, rain, neon light. "
                f"The location is exactly the place in <Picture {len(refs)}>. Exactly {len(ms)} young women: {'; '.join(idents)}. "
                f"Frame: {pose}. Every face is clearly visible and keeps exactly the face from its close-up. No other people.")
        h3.append({"refs": refs, "seed": 4242, "prefix": f"image/kf_h3_{fid}", "prompt": base})
        # klein: 최대 4장. 2인 이하는 [클로즈업..., 배경판], 3인 이상은 클로즈업만
        krefs = [f"cu_{m.lower()}" for m in ms] + ([plate[s["location"]][:-4]] if len(ms) <= 3 else [])
        kid = [f"{m} is the woman in image {i+1} ({look[m]})" for i, m in enumerate(ms)]
        kp = (f"A cinematic K-pop music video still, {s['framing']} shot, night, rain, neon light. "
              + (f"The location is the place in image {len(krefs)}. " if len(ms) <= 3 else "The location: " + [l["plate"] for l in cue["locations"] if l["id"] == s["location"]][0] + ". ")
              + f"Exactly {len(ms)} young women: {'; '.join(kid)}. Frame: {pose}. Every face clearly visible, same faces as the references. No other people.")
        kl.append({"id": fid, "refs": krefs, "members": ms, "prompt": kp})
json.dump(h3, open("/tmp/cast/jobs_kf_h3.json", "w"), indent=1)
json.dump(kl, open("/tmp/cast/kf_klein.json", "w"), indent=1, ensure_ascii=False)
print(len(h3), max(len(j["refs"]) for j in h3)); print(h3[2]["prompt"][:900])
