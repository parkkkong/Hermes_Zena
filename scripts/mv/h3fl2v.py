# 샷 영상: H3 i2v 그래프에 시작·끝 키프레임을 고정해 제출하고 결과 mp4 경로를 출력 (B-Node에서 실행)
# 사용: python3 h3fl2v.py jobs.json
#   jobs = [{"first":"a.png","last":"b.png","prompt":"...","seconds":5.54,"seed":1,"prefix":"video/x","width":1344,"height":768,
#            "audio":"s1.wav"}]   # audio(선택): ComfyUI input 폴더의 원곡 구간 → 립싱크 고정
import copy, json, math, sys, time, urllib.request

BASE = json.load(open("/opt/comfyui/workflows/minimax_h3_i2v_api.json"))
API = "http://localhost:8188"


def frames(sec):
    # 모델 격자 17k+5 로 올림 (124 = 약 5초)
    n = math.ceil(sec * 24)
    return 5 + 17 * math.ceil((n - 5) / 17)


def build(job):
    g = copy.deepcopy(BASE)
    g["6"]["inputs"]["image"] = job["first"]
    g["14"] = {"class_type": "LoadImage", "inputs": {"image": job["last"]}}
    g["7"]["inputs"].update({"prompt": job["prompt"], "width": job.get("width", 1344), "height": job.get("height", 768),
                             "length": frames(job["seconds"]), "last_frame": ["14", 0]})
    if job.get("audio"):
        # 원곡 구간을 0프레임에 고정 → 모델이 소리를 새로 만들지 않고 주어진 소리(가사)에 맞춰 입모양을 그림
        g["15"] = {"class_type": "LoadAudio", "inputs": {"audio": job["audio"]}}
        g["16"] = {"class_type": "MiniMaxH3AddGuide", "inputs": {"positive": ["7", 0], "latent": ["7", 1],
                   "audio_vae": ["11", 0], "audio": ["15", 0], "frame_idx": 0}}
        g["9"]["inputs"]["positive"] = ["16", 0]
    g["9"]["inputs"]["seed"] = job.get("seed", 42)
    g["13"]["inputs"]["filename_prefix"] = job["prefix"]
    return g


def post(obj):
    req = urllib.request.Request(API + "/prompt", data=json.dumps({"prompt": obj}).encode(), headers={"Content-Type": "application/json"})
    return json.loads(urllib.request.urlopen(req).read())["prompt_id"]


for job in json.load(open(sys.argv[1])):
    pid, t0 = post(build(job)), time.time()
    while True:
        h = json.loads(urllib.request.urlopen(f"{API}/history/{pid}").read())
        if pid in h:
            st = h[pid].get("status", {})
            outs = [o for n in h[pid]["outputs"].values() for o in n.get("gifs", []) + n.get("videos", [])]
            if outs or st.get("completed") or st.get("status_str") == "error":
                break
        time.sleep(3)
    for o in outs:
        print(f'{o["subfolder"]}/{o["filename"]}', frames(job["seconds"]), f"{time.time() - t0:.0f}s")
    if not outs:
        print("ERROR", job["prefix"], json.dumps(st)[:400])
