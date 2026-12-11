# 립싱크 채점: 얼굴별 입 벌림(68점 랜드마크)과 원곡 보컬 대역 음량의 상관을 잰다 (컨테이너에서 실행)
# 사용: python3 lipsync_score.py video.mp4 song_slice.wav [video_audio.wav]
#   - 입 벌림 = 윗입술 안쪽(62)~아랫입술 안쪽(66) 거리 / 얼굴 높이, 얼굴은 화면 왼쪽부터 번호
#   - 음량 = 300~3000Hz 대역 RMS (보컬 대역, 드럼 저역을 줄임), 영상 프레임 간격으로 계산
#   - video_audio.wav 를 주면 결과 영상 소리가 원곡과 같은지도 상관으로 확인
import sys, wave
import cv2, numpy as np
from insightface.app import FaceAnalysis


def load_wav(p):
    w = wave.open(p)
    a = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32)
    a = a.reshape(-1, w.getnchannels()).mean(1)
    return a, w.getframerate()


def band_env(a, sr, fps, n):
    hop = sr / fps
    env = []
    for i in range(n):
        seg = a[int(i * hop):int((i + 1) * hop)]
        if len(seg) < 8:
            env.append(0.0)
            continue
        f = np.fft.rfft(seg * np.hanning(len(seg)))
        fr = np.fft.rfftfreq(len(seg), 1 / sr)
        env.append(float(np.sqrt((np.abs(f[(fr > 300) & (fr < 3000)]) ** 2).mean())))
    return np.array(env)


def best_corr(x, y, maxlag=4):
    # 입이 소리보다 약간 앞서거나 늦을 수 있어 ±4프레임 지연 중 최고값
    best = (-1, 0)
    for lag in range(-maxlag, maxlag + 1):
        a, b = (x[lag:], y[:len(y) - lag]) if lag >= 0 else (x[:lag], y[-lag:])
        m = ~np.isnan(a) & ~np.isnan(b)
        if m.sum() > 10 and a[m].std() > 0 and b[m].std() > 0:
            c = float(np.corrcoef(a[m], b[m])[0, 1])
            best = max(best, (c, lag))
    return best


app = FaceAnalysis(name="buffalo_l", root="/root/ComfyUI/checkpoints/auxiliary", allowed_modules=["detection", "landmark_3d_68"])
app.prepare(ctx_id=0, det_size=(640, 640))
cap = cv2.VideoCapture(sys.argv[1])
fps = cap.get(cv2.CAP_PROP_FPS) or 24
mouths = []
while True:
    ok, fr = cap.read()
    if not ok:
        break
    faces = sorted(app.get(fr), key=lambda f: f.bbox[0])
    row = []
    for f in faces[:4]:
        l = f.landmark_3d_68
        h = np.linalg.norm(l[8, :2] - l[27, :2]) + 1e-6
        row.append(np.linalg.norm(l[62, :2] - l[66, :2]) / h)
    mouths.append(row)
n = len(mouths)
k = max(len(r) for r in mouths)
M = np.full((n, k), np.nan)
for i, r in enumerate(mouths):
    M[i, :len(r)] = r

song, sr = load_wav(sys.argv[2])
env = band_env(song, sr, fps, n)
print(f"프레임 {n}, fps {fps:.0f}, 얼굴 최대 {k}")
for j in range(k):
    c, lag = best_corr(M[:, j], env)
    print(f"  얼굴{j + 1}(왼쪽부터): 입벌림 평균 {np.nanmean(M[:, j]):.3f}, 변화폭 {np.nanstd(M[:, j]):.3f}, 보컬음량 상관 {c:+.2f} (지연 {lag}프레임)")
if len(sys.argv) > 3:
    va, vsr = load_wav(sys.argv[3])
    c, lag = best_corr(band_env(va, vsr, fps, n), env, 2)
    print(f"  영상 소리 vs 원곡: 상관 {c:+.2f} (지연 {lag})")
