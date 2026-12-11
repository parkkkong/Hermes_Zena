"""MV v2 1단계: 곡 구조 분석 (5090 ComfyUI 컨테이너의 librosa 사용).

사용: python3 analyze_song.py <오디오 경로> [구간 수]
출력(JSON, stdout): 길이, BPM, 비트·마디 시각, 마디별 에너지, 구간 경계.
"""
import json
import sys

import librosa
import numpy as np


def analyze(path, n_sections=None):
    y, sr = librosa.load(path, sr=22050, mono=True)
    duration = len(y) / sr
    hop = 512

    # 비트 추적
    onset_env = librosa.onset.onset_strength(y=y, sr=sr, hop_length=hop)
    tempo, beat_frames = librosa.beat.beat_track(onset_envelope=onset_env, sr=sr, hop_length=hop)
    bpm = float(np.atleast_1d(tempo)[0])
    beats = librosa.frames_to_time(beat_frames, sr=sr, hop_length=hop)

    # 4/4 가정: 저음 온셋이 가장 강한 위상을 마디 첫 박으로 고른다
    y_low = librosa.effects.preemphasis(y, coef=-0.95)
    low_env = librosa.onset.onset_strength(y=y_low, sr=sr, hop_length=hop)
    beat_strength = low_env[np.clip(beat_frames, 0, len(low_env) - 1)]
    phase = int(np.argmax([beat_strength[p::4].mean() for p in range(4)]))
    downbeats = beats[phase::4]

    # 마디별 RMS 에너지 (0~1 정규화)
    rms = librosa.feature.rms(y=y, hop_length=hop)[0]
    rms_t = librosa.frames_to_time(np.arange(len(rms)), sr=sr, hop_length=hop)
    bar_edges = list(downbeats) + [duration]
    bar_energy = []
    for a, b in zip(bar_edges[:-1], bar_edges[1:]):
        m = (rms_t >= a) & (rms_t < b)
        bar_energy.append(float(rms[m].mean()) if m.any() else 0.0)
    e = np.array(bar_energy)
    if e.max() > 0:
        e = (e - e.min()) / (e.max() - e.min() + 1e-9)

    # 구간 경계: 마디 단위로 묶은 크로마+MFCC 특징의 군집 분할
    chroma = librosa.feature.chroma_cqt(y=y, sr=sr, hop_length=hop)
    mfcc = librosa.feature.mfcc(y=y, sr=sr, hop_length=hop, n_mfcc=13)
    feat = np.vstack([librosa.util.normalize(chroma, axis=1), librosa.util.normalize(mfcc, axis=1)])
    bar_frames = librosa.time_to_frames(downbeats, sr=sr, hop_length=hop)
    bar_feat = librosa.util.sync(feat, bar_frames, aggregate=np.median)
    k = n_sections or max(2, min(10, int(round(duration / 20))))
    # sync 결과 0번 열은 첫 다운비트 이전 구간이므로 버리고 마디 단위로 맞춘다
    bar_feat = bar_feat[:, 1:len(downbeats) + 1]
    n_bars = bar_feat.shape[1]

    # 경계 점수 = 앞뒤 2마디 음색 차이 + 앞뒤 2마디 에너지 차이 + 직전 마디 에너지 급락
    def novelty(i):
        if i < 2 or i > n_bars - 2:
            return 0.0
        a, b = bar_feat[:, i - 2:i].mean(1), bar_feat[:, i:i + 2].mean(1)
        timbre = float(np.linalg.norm(a - b) / (np.linalg.norm(a) + np.linalg.norm(b) + 1e-9))
        energy = abs(float(e[i:i + 2].mean() - e[i - 2:i].mean()))
        dip = max(0.0, float(e[max(0, i - 2):i + 1].mean() - e[i - 1])) if i >= 1 else 0.0
        return timbre + energy + dip

    # 프레이즈(4마디) 시작 위상: 후보 점수 합이 가장 큰 위상을 고른다
    scores = np.array([novelty(i) for i in range(n_bars)])
    phase4 = int(np.argmax([scores[p::4].sum() for p in range(4)]))
    cands = [i for i in range(phase4, n_bars, 4) if i > 0]
    # 점수 높은 순으로 최소 8마디 간격을 지키며 k-1개 선택
    chosen = []
    for i in sorted(cands, key=lambda c: -scores[c]):
        if all(abs(i - c) >= 8 for c in chosen) and n_bars - i >= 2:
            chosen.append(i)
        if len(chosen) >= k - 1:
            break
    bound_bars = [0] + sorted(chosen)
    sections = []
    for i, bar_i in enumerate(bound_bars):
        end_bar = bound_bars[i + 1] if i + 1 < len(bound_bars) else len(downbeats)
        start = 0.0 if bar_i == 0 else float(downbeats[bar_i])
        end = float(downbeats[end_bar]) if end_bar < len(downbeats) else duration
        sections.append({
            "index": i,
            "startBar": bar_i,
            "endBar": end_bar,
            "start": round(start, 3),
            "end": round(end, 3),
            "energy": round(float(e[bar_i:end_bar].mean()) if end_bar > bar_i else 0.0, 3),
        })

    return {
        "duration": round(duration, 3),
        "bpm": round(bpm, 2),
        "barSeconds": round(240.0 / bpm, 3),
        "beats": [round(float(t), 3) for t in beats],
        "downbeats": [round(float(t), 3) for t in downbeats],
        "barEnergy": [round(float(v), 3) for v in e],
        "sections": sections,
    }


if __name__ == "__main__":
    out = analyze(sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else None)
    print(json.dumps(out, ensure_ascii=False))
