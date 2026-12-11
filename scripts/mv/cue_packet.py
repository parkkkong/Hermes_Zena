# 큐시트 입력 묶음: 구간 + 마디 격자 + 시각 붙은 가사 줄
# 사용: python3 cue_packet.py <suno_truth.json> <packet.json>
import json, sys
d = json.load(open(sys.argv[1])); a = d["analysis"]
lines, cur = [], None
for w in d["alignment"]["words"]:
    t = w["word"]
    if "\n" in t or cur is None:
        if cur: lines.append(cur)
        cur = {"start_s": w["start_s"], "text": ""}
        t = t.replace("\n", "")
    cur["text"] += t; cur["end_s"] = w["end_s"]
lines.append(cur)
bars = [round(b["time_s"], 2) for b in a["beats"] if b["bar_position"] == 1]
for l in lines: l["start_s"], l["end_s"], l["text"] = round(l["start_s"], 2), round(l["end_s"], 2), l["text"].strip()
out = {"bpm": a["bpm"], "key": a["key"], "duration_s": a["duration_s"], "sections": a["sections"], "bar_starts_s": bars, "lyric_lines": lines}
json.dump(out, open(sys.argv[2], "w"), ensure_ascii=False, indent=1)
for s in a["sections"]:
    print(f'[{s["label"]}] {s["start_s"]}–{s["end_s"]}', " / ".join(l["text"] for l in lines if s["start_s"] <= l["start_s"] < s["end_s"]))
print(len(bars), "bars, bar len", round(bars[5]-bars[4], 3))
