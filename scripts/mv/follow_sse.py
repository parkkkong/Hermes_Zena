"""Follow a meta-pipeline SSE dump; print one line per stage completion, warning/error, critic verdict. Exit at the end."""
import json, os, re, sys, time

BASE = "http://192.168.0.26:8188/view?filename={f}&subfolder={sub}&type=output"
PAT = re.compile(r"[A-Za-z0-9_-]+(?:\.png|-audio\.mp4|_final\.mp4|\.mp4)")
seen = set()


def links(*texts):
    out = []
    for t in texts:
        for f in PAT.findall(str(t or "")):
            if f in seen:
                continue
            seen.add(f)
            out.append("    - " + f + ": " + BASE.format(f=f, sub="video" if f.endswith(".mp4") else "image"))
    return (chr(10) + chr(10).join(out)) if out else ""


path = sys.argv[1]
pos = int(sys.argv[2]) if len(sys.argv) > 2 else 0
t0 = None
while not os.path.exists(path):
    time.sleep(1)
with open(path, encoding="utf-8", errors="replace") as f0:
    for line0 in f0:
        if line0.startswith("data: "):
            try:
                t0 = json.loads(line0[6:]).get("timestamp")
            except Exception:
                pass
            break
with open(path, encoding="utf-8", errors="replace") as f:
    f.seek(pos)
    buf = ""
    while True:
        chunk = f.read()
        if not chunk:
            time.sleep(1)
            continue
        buf += chunk
        *lines, buf = buf.split("\n")
        for line in lines:
            if not line.startswith("data: "):
                continue
            try:
                ev = json.loads(line[6:])
            except Exception:
                continue
            ts = ev.get("timestamp") or 0
            t0 = t0 or ts
            el = f"+{(ts - t0) / 1000:.0f}s" if ts and t0 else ""
            typ = ev.get("type")
            if typ == "stage_complete":
                print(f"{el} Stage {ev.get('stage')} 완료: {ev.get('summary', '')}" + links(json.dumps(ev.get("data") or {}, ensure_ascii=False)), flush=True)
            elif typ == "log" and ev.get("level") in ("warn", "error"):
                print(f"{el} [{ev.get('stage')} {ev['level']}] {ev.get('message', '')[:220]}" + links(ev.get("message")), flush=True)
            elif typ == "log" and any(k in ev.get("message", "") for k in ("검수 통과", "턴어라운드 완료", "5-View 완료", "시트 완료", "키프레임 완료", "재생성 완료", "MV 완성")):
                print(f"{el} [{ev.get('stage')}] {ev.get('message', '')[:220]}" + links(ev.get("message")), flush=True)
            elif typ == "shot_update":
                a = ev.get("artifact") or {}
                l = links(a.get("keyframeFilename"), a.get("videoFilename"))
                if l:
                    print(f"{el} [{a.get('shotId', '')} {a.get('status', '')}] 생성물" + l, flush=True)
            elif typ == "critic_review":
                r = ev.get("review") or ev
                print(f"{el} Critic {r.get('shotId', '')} [{r.get('verdict', '')}] {str(r.get('feedback', ''))[:180]}" + links(r.get("videoFilename"), (ev.get("artifact") or {}).get("videoFilename")), flush=True)
            elif typ in ("pipeline_complete", "pipeline_error", "pipeline_aborted"):
                st = ev.get("state") or {}
                fin = (st.get('finalVideo') or {}).get('filename', '')
                print(f"{el} 파이프라인 종료 ({typ}): status={st.get('status', '')} final={fin} {ev.get('error', '')}" + links(fin), flush=True)
                sys.exit(0)
