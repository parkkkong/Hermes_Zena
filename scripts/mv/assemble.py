# 샷 클립을 샷 길이로 정확히 자르고 이어 붙인 뒤 원곡 구간을 입힌다 (B-Node 호스트, ffmpeg)
# 사용: python3 assemble.py cue.json song.mp3 out.mp4 S1=a.mp4 S2=b.mp4 ...
# 생성 오디오는 버린다. 해상도는 1280x720으로 맞춘다.
import json, subprocess, sys

cue = json.load(open(sys.argv[1])); song, out = sys.argv[2], sys.argv[3]
clips = dict(a.split("=", 1) for a in sys.argv[4:])
shots = cue["shots"]; w0 = shots[0]["start_s"]; w1 = shots[-1]["end_s"]
ins, fc = [], ""
for i, s in enumerate(shots):
    d = s["end_s"] - s["start_s"]
    ins += ["-i", clips[s["id"]]]
    fc += f"[{i}:v]trim=duration={d:.3f},setpts=PTS-STARTPTS,scale=1280:720,setsar=1,fps=24[v{i}];"
fc += "".join(f"[v{i}]" for i in range(len(shots))) + f"concat=n={len(shots)}:v=1:a=0[v]"
n = len(shots)
cmd = ["ffmpeg", "-y", "-loglevel", "error"] + ins + ["-ss", str(w0), "-t", f"{w1 - w0:.3f}", "-i", song,
       "-filter_complex", fc, "-map", "[v]", "-map", f"{n}:a", "-c:v", "libx264", "-crf", "18", "-pix_fmt", "yuv420p",
       "-c:a", "aac", "-b:a", "192k", "-shortest", out]
subprocess.run(cmd, check=True)
dur = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", out], capture_output=True, text=True).stdout.strip()
print(out, dur, "s (expected", round(w1 - w0, 2), ")")
