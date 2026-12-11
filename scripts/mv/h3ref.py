# MCP generate_image_minimax_ref 우회: ComfyUI API에 직접 제출하고 결과 파일명을 출력
# 사용 (B-Node): python3 h3ref.py jobs.json   jobs = [{"refs":["a.png"], "prompt":"...", "seed":1, "prefix":"image/x"}]
import copy, json, sys, time, urllib.request

BASE = json.load(open("/opt/comfyui/workflows/minimax_h3_image_ref_api.json"))
API = "http://localhost:8188"


def post(path, obj):
    req = urllib.request.Request(API + path, data=json.dumps(obj).encode(),
                                 headers={"Content-Type": "application/json"})
    return json.loads(urllib.request.urlopen(req).read())


def build(job):
    g = copy.deepcopy(BASE)
    g["5"]["inputs"].update({"prompt": job["prompt"],
                             "width": job.get("width", 2688), "height": job.get("height", 1536)})
    g["7"]["inputs"]["seed"] = job.get("seed", 42)
    g["9"]["inputs"]["filename_prefix"] = job.get("prefix", "image/H3_ref")
    for i, ref in enumerate(job["refs"], start=1):
        g[f"ref_{i}"] = {"class_type": "LoadImage", "inputs": {"image": ref}}
        g["5"]["inputs"][f"images.image_{i}"] = [f"ref_{i}", 0]
    return g


ids = []
for job in json.load(open(sys.argv[1])):
    try:
        ids.append(post("/prompt", {"prompt": build(job)})["prompt_id"])
    except urllib.error.HTTPError as e:
        sys.exit("ERR " + e.read().decode()[:1500])

for pid in ids:
    for _ in range(400):
        h = json.loads(urllib.request.urlopen(f"{API}/history/{pid}").read())
        if pid in h and h[pid].get("outputs"):
            for out in h[pid]["outputs"].values():
                for im in out.get("images", []):
                    print(im["subfolder"] + "/" + im["filename"])
            break
        time.sleep(2)
    else:
        print("TIMEOUT", pid)
