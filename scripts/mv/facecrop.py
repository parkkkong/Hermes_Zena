# 초상에서 가장 큰 얼굴을 여유 있게 잘라 정사각 얼굴 클로즈업을 만든다 (컨테이너 안에서 실행)
# 사용 (컨테이너): python3 facecrop.py /root/ComfyUI/input/a.png=/root/ComfyUI/input/face_a.png ...
import sys, cv2
from insightface.app import FaceAnalysis
app = FaceAnalysis(name="buffalo_l", root="/root/ComfyUI/checkpoints/auxiliary", allowed_modules=["detection"], providers=["CPUExecutionProvider"])
app.prepare(ctx_id=-1, det_size=(640, 640))
for arg in sys.argv[1:]:
    src, dst = arg.split("=")
    img = cv2.imread(src); h, w = img.shape[:2]
    f = max(app.get(img), key=lambda f: (f.bbox[2]-f.bbox[0])*(f.bbox[3]-f.bbox[1]))
    x1, y1, x2, y2 = f.bbox; cx, cy = (x1+x2)/2, (y1+y2)/2; s = max(x2-x1, y2-y1)*1.8
    x1, y1 = int(max(0, cx-s/2)), int(max(0, cy-s/2)); x2, y2 = int(min(w, cx+s/2)), int(min(h, cy+s/2))
    cv2.imwrite(dst, cv2.resize(img[y1:y2, x1:x2], (1024, 1024), interpolation=cv2.INTER_LANCZOS4)); print(dst, x2-x1)
