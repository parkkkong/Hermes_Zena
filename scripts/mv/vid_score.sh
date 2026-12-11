#!/usr/bin/env bash
# 샷 영상 얼굴 채점 (B-Node 호스트에서 실행): 0.5초 간격 프레임을 뽑아 kf_score.py로 잰다
# 사용: bash vid_score.sh <영상.mp4> <초> <멤버1,멤버2,...>   (cu_<name>_00001_.png 가 컨테이너 /tmp/fs 에 있어야 함)
set -e
V=$1; SEC=$2; WHO=$3; TAG=$(basename "$V" .mp4)
D=/tmp/cast/frames_$TAG; rm -rf "$D"; mkdir -p "$D"
ffmpeg -loglevel error -i "$V" -t "$SEC" -vf fps=2 "$D/f_%03d.png"
sudo -n docker exec zenos-comfyui mkdir -p /tmp/fs/$TAG
for f in "$D"/*.png; do sudo -n docker cp "$f" zenos-comfyui:/tmp/fs/$TAG/ >/dev/null; done
ARGS=""; for f in "$D"/*.png; do b=$(basename "$f" .png); ARGS="$ARGS --kf $b=$TAG/$b.png:$WHO"; done
REFS=""; for n in Sora Mina Yuna Rei; do REFS="$REFS --ref $n=cu_${n,,}_00001_.png"; done
sudo -n docker exec -w /tmp/fs zenos-comfyui python3 kf_score.py $REFS $ARGS --json $TAG.json 2>&1 | grep '^=='
