# MV 파이프라인 실행·관찰 도구

## 실행 (Next dev 서버 :3000, Hermes 게이트웨이 :8643, B-Node 5090, A-Node 3090)

요청 본문은 UTF-8 파일로 보낸다 (curl 한글 JSON 깨짐 방지).

```bash
# 키프레임까지만 (영상 없이 Stage 1~3, ~3분)
curl -sN -X POST http://localhost:3000/api/workflows/meta/run \
  -H "Content-Type: application/json; charset=utf-8" \
  --data-binary @scripts/mv/req_keyframes.json > run.sse

# 영상까지 전체 (~7분, 2샷 기준)
curl -sN -X POST http://localhost:3000/api/workflows/meta/run \
  -H "Content-Type: application/json; charset=utf-8" \
  --data-binary @scripts/mv/req_full.json > run.sse
```

- `cacheStage1: true`: 같은 곡·같은 샷 수로 끝난 이전 실행의 음원·타이밍·BGM 재사용 (Suno 호출 없음).
- `stopAfterKeyframes: true`: 키프레임까지 하고 끝.
- `reuseSunoTitle: "NEON ROOFTOP"`: 새 곡 생성 없이 기존 곡 재사용 (크레딧 절약).
- 코드 수정 직후에는 Next dev가 라우트를 아직 재컴파일하지 않았을 수 있다 → 실행 전에 `curl http://localhost:3000/api/workflows/meta/run` 한 번(405 응답) 호출.

## 관찰

```bash
PYTHONIOENCODING=utf-8 python -u scripts/mv/follow_sse.py run.sse 0
```
단계 완료·경고·검수 통과·Critic 판정을 한 줄씩, 생성물마다 B-Node 링크와 함께 출력하고 파이프라인이 끝나면 종료한다.

실행 기록: `data/meta_runs/<runId>.json`, 큐시트: `data/meta_runs/<runId>_cuesheet.md`, 최적화 이력: `docs/mv_optimization_log.md`.
