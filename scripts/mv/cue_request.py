# 큐시트 요청 만들기: python3 cue_request.py packet.json <창 시작> <창 끝> concept.json director_v2.txt req.json [snap]
# snap을 주면 창 끝을 가장 가까운 마디 시작으로 맞춘다 (I-9)
import json, sys
p = json.load(open(sys.argv[1])); w0, w1 = float(sys.argv[2]), float(sys.argv[3])
w1=min((b for b in p["bar_starts_s"]), key=lambda b: abs(b-w1)) if len(sys.argv)>7 else w1
c = json.load(open(sys.argv[4]))
pk = {"window": [w0, w1], "bpm": p["bpm"], "key": p["key"],
      "bar_starts_s": [b for b in p["bar_starts_s"] if w0 - 0.01 <= b <= w1 + 0.01],
      "lyric_lines": [l for l in p["lyric_lines"] if w0 - 0.5 <= l["start_s"] < w1],
      "group": c["concept"], "motifs": c["motifs"],
      "members": [{"name": m["name"], "look": m.get("appearance", m.get("look", ""))} for m in c["members"]]}
sysmsg = open(sys.argv[5]).read()
json.dump({"model": "gemini3.8", "temperature": 0.7, "messages": [{"role": "system", "content": sysmsg}, {"role": "user", "content": json.dumps(pk, ensure_ascii=False)}]}, open(sys.argv[6], "w"), ensure_ascii=False)
print(pk["bar_starts_s"]); print([m["name"] for m in pk["members"]])
