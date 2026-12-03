import { execFile } from "child_process";
import fs from "fs";
import path from "path";
import {
  KpopCharacterSheetSpec,
  KpopMemberSpec,
  KpopMetaPipelineStage,
  KpopMetaPipelineState,
  KpopMusicTrack,
  KpopShotArtifact,
  KpopShotSpec,
  KpopSongSection,
  MetaPipelineEvent,
} from "@/types/workspace";
import { COMFY_5090_URL, COMFY_PYTHON_PATH } from "@/server/workflowComfyBridge";
import { ensure5090Mode, VISION_CRITIC_MODEL } from "@/server/workflowToolRegistry";
import {
  callSunoTool,
  chooseSongStartSec,
  computeShotTimings,
  deepFind,
  extractClipIds,
  isSunoClipId,
  formatShotTimingTable,
  parseAlignedWords,
  parseAnalysis,
  readStatus,
  SunoRelayError,
} from "@/server/sunoRelay";

const HERMES_GATEWAY_BASE = process.env.HERMES_GATEWAY_URL || "http://localhost:8643";
const DEFAULT_API_KEY = process.env.API_SERVER_KEY || "zena-local-api-key-2026";
const META_RUNS_DIR = path.join(process.cwd(), "data", "meta_runs");
const DIRECT_RUNNER_SCRIPT =
  process.env.ZENOS_DIRECT_RUNNER_SCRIPT || "D:\\GitHub\\zenos_b_setting\\mcp\\direct_runner.py";
const DEFAULT_HERMES_TIMEOUT_MS = 180000;
// Stage 2 디렉터는 샷 수에 비례해 4천 토큰+ 를 생성한다 (solar ~30 tok/s → 130초+, 8차 Live에서 180초 초과)
const STAGE2_DIRECTOR_TIMEOUT_MS = 360000;
const HEAVY_MEDIA_TIMEOUT_MS = 480000;
// MiniMax I2V는 zenos_comfy_mcp 내부 큐 타임아웃(600s)보다 길게 대기
const VIDEO_MEDIA_TIMEOUT_MS = 660000;
// Suno 중계 1회 (audio-wait/audio-download는 도구 자체가 최대 ~50초 대기 + LLM 왕복)
const SUNO_RELAY_TIMEOUT_MS = 240000;
// audio-wait 최대 호출 수 (회당 ~50초 → 약 8분)
const SUNO_WAIT_MAX_CALLS = 10;

export type KpopMetaPipelineParams = {
  concept: string;
  workflowId?: string;
  directorModel?: string;
  criticModel?: string;
  shotCount?: number;
  maxReviseAttempts?: number;
  aspectRatio?: "16:9" | "9:16" | "1:1";
  dryRun?: boolean;
  /**
   * 실제 음원(Suno)을 확보하지 못해도 BGM 없이 계속 진행할지 여부. 기본 false.
   * false면 음원이 없을 때 Stage 1에서 중단한다 — 곡이 없는 MV는 가사·샷 타이밍이 실제 곡과 무관하고
   * 최종 사운드가 MiniMax 클립 오디오로 대체되므로, 조용히 진행하면 실패를 가리게 된다.
   */
  allowNoBgm?: boolean;
  /**
   * 이미 만들어 둔 Suno 곡 재사용(크레딧 절약). 지정하면 작사·audio-create를 건너뛰고
   * 곡의 실제 제목·가사·스타일로 musicTrack을 구성한 뒤 wait/download부터 기존 흐름을 탄다.
   * sunoClipId가 우선, 없으면 reuseSunoTitle로 library-search 해서 clip id를 찾는다.
   */
  sunoClipId?: string;
  reuseSunoTitle?: string;
  apiKey?: string;
  /**
   * Stage 3 이미지(멤버 턴어라운드·체스트샷·시트·샷 키프레임)를 그릴 노드. 기본 "hybrid".
   * "hybrid": 턴어라운드만 3090 klein(빠름, FLUX dev와 비슷한 품질), 체스트샷·키프레임은 5090 H3.
   *   2026-12-03 비교: klein 체스트샷은 구도·얼굴이 흔들리고, klein 4인 키프레임은 3/3 인원·정체성 붕괴.
   * "3090": 전부 3090 (klein 턴어라운드 + klein 참조 편집). 5090은 Stage 4 I2V만.
   * "5090": 전부 5090 (FLUX.1 dev 턴어라운드 + MiniMax-H3 Image).
   */
  imageNode?: "hybrid" | "3090" | "5090";
  /** 3090 턴어라운드 엔진: FLUX.2 klein 4B(기본) | FLUX.1 dev. 체스트샷·키프레임은 klein 다중 참조 편집 */
  imageModel?: "klein4b" | "dev";
  /**
   * true면 Stage 3(캐릭터 시트·샷 키프레임)까지만 돌리고 영상 렌더(Stage 4·5) 없이 끝낸다.
   * 영상 1클립이 ~100초라, 시트·키프레임 단계를 반복 최적화할 때 쓴다.
   */
  stopAfterKeyframes?: boolean;
};

/** A-Node(RTX 3090 Ti) ComfyUI 출력 폴더 — zenos_comfy3090_mcp 와 동일 */
const A_NODE_OUTPUT_DIR = path.join(process.env.COMFY3090_DATA || "D:\\comfy3090", "output");

type HermesContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };

type HermesChatMessage = {
  role: "system" | "user" | "assistant";
  content: string | HermesContentPart[];
};

/**
 * MV 메타파이프라인의 모든 LLM 호출(작사·Suno 중계·디렉터·Critic)에 쓰는 고정 모델 — 사용자 지시(2026-12-01).
 * 요청의 directorModel/criticModel은 무시한다. (solar는 디렉터 출력이 느려 180초 초과, 불필요한 도구 호출)
 */
export const MV_PIPELINE_MODEL = "gemini3.8";

const TEXT_ONLY_MODEL_RE = /(deepseek|dsh|qwen.*coder|solar|llama|mistral)/i;

function resolveSafeCriticModel(requested?: string): string {
  const trimmed = (requested || "").trim();
  if (!trimmed || TEXT_ONLY_MODEL_RE.test(trimmed)) {
    return VISION_CRITIC_MODEL;
  }
  return trimmed;
}

function createAbortError(): Error {
  const err = new Error("메타워크플로우 실행이 중단되었습니다.");
  err.name = "AbortError";
  return err;
}

function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === "AbortError";
}

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) {
    throw createAbortError();
  }
}

export function savePipelineState(state: KpopMetaPipelineState): void {
  try {
    if (!fs.existsSync(META_RUNS_DIR)) {
      fs.mkdirSync(META_RUNS_DIR, { recursive: true });
    }
    state.updatedAt = Date.now();
    const targetPath = path.join(META_RUNS_DIR, `${state.runId}.json`);
    fs.writeFileSync(targetPath, JSON.stringify(state, null, 2), "utf-8");
  } catch (err) {
    console.error("[metaWorkflowRunner] 상태 저장 실패:", err);
  }
}

export function loadPipelineState(runId: string): KpopMetaPipelineState | null {
  const safeId = path.basename(runId).replace(/[^a-zA-Z0-9_-]/g, "");
  if (!safeId) return null;
  const targetPath = path.join(META_RUNS_DIR, `${safeId}.json`);
  if (!fs.existsSync(targetPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(targetPath, "utf-8")) as KpopMetaPipelineState;
  } catch {
    return null;
  }
}

function extractJsonObject<T>(rawText: string): T | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidates = [fenceMatch ? fenceMatch[1].trim() : "", trimmed].filter(Boolean);

  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate) as T;
    } catch {
      const firstBrace = candidate.indexOf("{");
      const lastBrace = candidate.lastIndexOf("}");
      if (firstBrace !== -1 && lastBrace > firstBrace) {
        try {
          return JSON.parse(candidate.slice(firstBrace, lastBrace + 1)) as T;
        } catch {
          // 다음 후보 탐색
        }
      }
    }
  }
  return null;
}

async function callHermesJsonOrText(params: {
  model: string;
  messages: HermesChatMessage[];
  apiKey: string;
  signal?: AbortSignal;
  timeoutMs?: number;
  maxTokens?: number;
  temperature?: number;
}): Promise<string> {
  const {
    model,
    messages,
    apiKey,
    signal,
    timeoutMs = DEFAULT_HERMES_TIMEOUT_MS,
    maxTokens = 2200,
    temperature = 0.35,
  } = params;

  throwIfAborted(signal);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const onParentAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) {
      clearTimeout(timer);
      throw createAbortError();
    }
    signal.addEventListener("abort", onParentAbort, { once: true });
  }

  try {
    const url = `${HERMES_GATEWAY_BASE}/p/zena/v1/chat/completions`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages,
        stream: false,
        temperature,
        max_tokens: maxTokens,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Hermes [zena/${model}] HTTP ${res.status}${errText ? `: ${errText.slice(0, 220)}` : ""}`);
    }

    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== "string" || !content.trim()) {
      throw new Error(`Hermes [zena/${model}] 빈 응답이 반환되었습니다.`);
    }
    return content.trim();
  } catch (err: any) {
    if (signal?.aborted) {
      throw createAbortError();
    }
    if (err?.name === "AbortError") {
      throw new Error(`Hermes [zena/${model}] 응답 시간 초과 (${Math.round(timeoutMs / 1000)}s)`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onParentAbort);
  }
}

function sanitizeMediaFilename(filename: string): string | null {
  const base = path.basename(filename.trim());
  if (!base || !/^[a-zA-Z0-9._-]+$/.test(base)) {
    return null;
  }
  return base;
}

/** Critic이 보는 클립 내 시점(초). 클립은 124프레임 ≈ 5.17초 */
const CRITIC_FRAME_TIMES_SEC = [0, 1.25, 2.5, 3.75, 4.9];

/**
 * B-Node 출력 폴더의 이미지/영상에서 JPEG 1장을 data URL로 추출한다 (영상은 seekSec 시점).
 * B-Node SSH(ffmpeg) 우선, 실패 시 Z: 드라이브/UNC + 로컬 ffmpeg, 모두 불가하면 null.
 */
async function extractJpegDataUrl(
  filename: string,
  subfolder: "video" | "image",
  width: number,
  seekSec?: number
): Promise<string | null> {
  const safeName = sanitizeMediaFilename(filename);
  if (!safeName) return null;

  const run = (cmd: string, args: string[]): Promise<Buffer | null> =>
    new Promise((resolve) => {
      execFile(
        cmd,
        args,
        { encoding: "buffer", timeout: 25000, maxBuffer: 8 * 1024 * 1024, windowsHide: true } as any,
        (err, stdout: any) => resolve(err || !stdout ? null : Buffer.from(stdout))
      );
    });

  const localFfmpeg = async (localPath: string): Promise<string | null> => {
    const buf = await run("ffmpeg", [
      "-hide_banner",
      "-loglevel",
      "error",
      ...(seekSec === undefined ? [] : ["-ss", String(seekSec)]),
      "-i",
      localPath,
      "-vframes",
      "1",
      "-vf",
      `scale=${width}:-1`,
      "-f",
      "image2pipe",
      "-vcodec",
      "mjpeg",
      "pipe:1",
    ]);
    return buf && buf.length > 100 ? `data:image/jpeg;base64,${buf.toString("base64")}` : null;
  };

  // A-Node(3090) 로컬 출력이 먼저: 디스크라 빠르고, B-Node가 꺼져 있어도 SSH 대기가 없다
  for (const localPath of [path.join(A_NODE_OUTPUT_DIR, subfolder, safeName), path.join(A_NODE_OUTPUT_DIR, safeName)]) {
    if (!fs.existsSync(localPath)) continue;
    const url = await localFfmpeg(localPath);
    if (url) return url;
  }

  const seek = seekSec === undefined ? "" : `-ss ${seekSec}`;
  const remoteScript = [
    `F="";`,
    `for D in /mnt/archive/comfyui/output /opt/comfyui/output; do`,
    `  for P in "$D/${subfolder}/${safeName}" "$D/${safeName}"; do`,
    `    if [ -z "$F" ] && [ -f "$P" ]; then F="$P"; fi;`,
    `  done;`,
    `done;`,
    `if [ -n "$F" ]; then ffmpeg -hide_banner -loglevel error ${seek} -i "$F" -vframes 1 -vf "scale=${width}:-1" -f image2pipe -vcodec mjpeg - | base64 -w 0; fi`,
  ].join(" ");

  const remote = await run("ssh", ["-n", "-o", "BatchMode=yes", "zenos-b", remoteScript]);
  const b64 = remote?.toString("utf-8").replace(/\s+/g, "") || "";
  if (b64.length > 100) return `data:image/jpeg;base64,${b64}`;

  const localCandidates = [
    path.join("Z:\\output", subfolder, safeName),
    path.join("\\\\192.168.0.26\\comfy\\output", subfolder, safeName),
  ];
  for (const localPath of localCandidates) {
    if (!fs.existsSync(localPath)) continue;
    const url = await localFfmpeg(localPath);
    if (url) return url;
  }

  return null;
}

/** 멤버 5-View 한 장의 크기: 체스트샷(9:16, 높이 768 → 432) + 턴어라운드 1344x768 */
const CHEST_VIEW_W = 432;
const TURNAROUND_W = 1344;
const VIEW_H = 768;

/** 시트 격자의 칸 크기 = 멤버 5-View 크기 (체스트샷이 없는 멤버는 흰 여백으로 채움) */
const SHEET_CELL_W = CHEST_VIEW_W + TURNAROUND_W;
const SHEET_CELL_H = VIEW_H;

/**
 * 멤버 5-View: [체스트샷 | 정면 · 측면 · 후면 · 3/4 턴어라운드] 를 가로로 배치한다 (B-Node ffmpeg).
 * 잘라 붙이는 합성은 하지 않는다 — 체스트샷 자체가 턴어라운드를 참조해 생성된 것이다.
 */
/**
 * A-Node(3090) 출력 폴더의 이미지들을 로컬 ffmpeg 필터로 합성해 output/image/<outName> 에 저장한다.
 * B-Node 합성(SSH ffmpeg)과 같은 필터를 쓰므로 결과 레이아웃이 동일하다.
 */
async function composeImagesOnANode(inputs: string[], filter: string, outName: string): Promise<string | undefined> {
  const imageDir = path.join(A_NODE_OUTPUT_DIR, "image");
  const resolved = inputs.map((f) =>
    [path.join(imageDir, f), path.join(A_NODE_OUTPUT_DIR, f)].find((p) => fs.existsSync(p))
  );
  if (resolved.some((p) => !p)) return undefined;
  const outPath = path.join(imageDir, outName);
  const args = [
    "-y",
    "-hide_banner",
    "-loglevel",
    "error",
    ...resolved.flatMap((p) => ["-i", p as string]),
    "-filter_complex",
    filter,
    "-frames:v",
    "1",
    outPath,
  ];
  const ok = await new Promise<boolean>((resolve) => {
    execFile("ffmpeg", args, { timeout: 60000, windowsHide: true }, (err) => resolve(!err));
  });
  return ok && fs.existsSync(outPath) && fs.statSync(outPath).size > 0 ? outName : undefined;
}

async function buildMemberFiveViewOnBNode(
  chestFilename: string,
  turnaroundFilename: string,
  outName: string,
  node: "3090" | "5090" = "5090"
): Promise<string | undefined> {
  const chest = sanitizeMediaFilename(chestFilename);
  const turn = sanitizeMediaFilename(turnaroundFilename);
  const safeOut = sanitizeMediaFilename(outName);
  if (!chest || !turn || !safeOut) return undefined;
  const filter = [
    `[0:v]scale=${CHEST_VIEW_W}:${VIEW_H}:force_original_aspect_ratio=increase,crop=${CHEST_VIEW_W}:${VIEW_H}[c]`,
    `[1:v]scale=${TURNAROUND_W}:${VIEW_H}:force_original_aspect_ratio=decrease,pad=${TURNAROUND_W}:${VIEW_H}:(ow-iw)/2:(oh-ih)/2:white[t]`,
    `[c][t]hstack=inputs=2`,
  ].join(";");
  if (node === "3090") return composeImagesOnANode([chest, turn], filter, safeOut);
  const remoteCmd = [
    `D=/mnt/archive/comfyui/output/image; [ -f "$D/${turn}" ] || D=/opt/comfyui/output/image;`,
    `ffmpeg -y -hide_banner -loglevel error -i "$D/${chest}" -i "$D/${turn}" -filter_complex "${filter}" -frames:v 1 "$D/${safeOut}"`,
    `&& [ -s "$D/${safeOut}" ] && echo "${safeOut}"`,
  ].join(" ");
  const res = await execSshText(remoteCmd, 60000);
  return res.ok && res.stdout.includes(safeOut) ? safeOut : undefined;
}

/** 시트 격자 열 수: 2명까지는 한 줄, 그 이상은 2열 (멤버가 많아도 Critic 해상도에서 읽히게) */
function sheetColumns(count: number): number {
  return count <= 2 ? count : 2;
}

/**
 * 멤버 5-View(없으면 턴어라운드)를 같은 칸 크기로 맞춰 격자(왼쪽 위부터 행 순서)로 이어 붙여 캐릭터 시트 1장을 만든다 (B-Node ffmpeg).
 * 4명이면 2x2 = 3552x1536.
 */
async function composeCharacterSheetOnBNode(
  filenames: string[],
  outName: string,
  node: "3090" | "5090" = "5090"
): Promise<string | undefined> {
  const inputs = filenames.map((f) => sanitizeMediaFilename(f));
  const safeOut = sanitizeMediaFilename(outName);
  if (!safeOut || !inputs.length || inputs.some((f) => !f)) return undefined;
  if (inputs.length === 1) return inputs[0] as string;
  const cols = sheetColumns(inputs.length);
  const args = inputs.map((f) => `-i "$D/${f}"`).join(" ");
  const scaled = inputs
    .map(
      (_, i) =>
        `[${i}:v]scale=${SHEET_CELL_W}:${SHEET_CELL_H}:force_original_aspect_ratio=decrease,pad=${SHEET_CELL_W}:${SHEET_CELL_H}:(ow-iw)/2:(oh-ih)/2:white[v${i}]`
    )
    .join(";");
  const layout = inputs.map((_, i) => `${(i % cols) * SHEET_CELL_W}_${Math.floor(i / cols) * SHEET_CELL_H}`).join("|");
  const stack = `${inputs.map((_, i) => `[v${i}]`).join("")}xstack=inputs=${inputs.length}:layout=${layout}:fill=white`;
  if (node === "3090") return composeImagesOnANode(inputs as string[], `${scaled};${stack}`, safeOut);
  const remoteCmd = [
    `D=/mnt/archive/comfyui/output/image; [ -f "$D/${inputs[0]}" ] || D=/opt/comfyui/output/image;`,
    `ffmpeg -y -hide_banner -loglevel error ${args} -filter_complex "${scaled};${stack}" -frames:v 1 "$D/${safeOut}"`,
    `&& [ -s "$D/${safeOut}" ] && echo "${safeOut}"`,
  ].join(" ");
  const res = await execSshText(remoteCmd, 60000);
  return res.ok && res.stdout.includes(safeOut) ? safeOut : undefined;
}

async function extractClipFrames(videoFilename: string): Promise<Array<{ timeSec: number; dataUrl: string }>> {
  const frames: Array<{ timeSec: number; dataUrl: string }> = [];
  for (const timeSec of CRITIC_FRAME_TIMES_SEC) {
    const dataUrl = await extractJpegDataUrl(videoFilename, "video", 640, timeSec);
    if (dataUrl) frames.push({ timeSec, dataUrl });
  }
  return frames;
}

function parseLastJsonObject<T>(rawText: string): T | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  try {
    return JSON.parse(trimmed) as T;
  } catch {
    // 로그가 섞인 경우 마지막 JSON 블록 탐색
  }

  const lines = trimmed.split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i].trim();
    if (!line.startsWith("{")) continue;
    try {
      return JSON.parse(lines.slice(i).join("\n")) as T;
    } catch {
      // 계속 탐색
    }
  }

  return extractJsonObject<T>(trimmed);
}

async function runDirectComfyTask<T = Record<string, any>>(
  taskType: "flux" | "keyframe_ref" | "video" | "concat" | "image3090" | "edit3090",
  params: Record<string, unknown>,
  options?: { signal?: AbortSignal; timeoutMs?: number }
): Promise<T> {
  const signal = options?.signal;
  const timeoutMs = options?.timeoutMs ?? HEAVY_MEDIA_TIMEOUT_MS;
  throwIfAborted(signal);

  if (!fs.existsSync(COMFY_PYTHON_PATH)) {
    throw new Error(`Python 인터프리터를 찾을 수 없습니다: ${COMFY_PYTHON_PATH}`);
  }
  if (!fs.existsSync(DIRECT_RUNNER_SCRIPT)) {
    throw new Error(`direct_runner.py를 찾을 수 없습니다: ${DIRECT_RUNNER_SCRIPT}`);
  }

  const jsonArg = JSON.stringify(params);

  const stdout = await new Promise<string>((resolve, reject) => {
    let settled = false;
    const child = execFile(
      COMFY_PYTHON_PATH,
      [DIRECT_RUNNER_SCRIPT, taskType, jsonArg],
      {
        timeout: timeoutMs,
        maxBuffer: 20 * 1024 * 1024,
        windowsHide: true,
        env: {
          ...process.env,
          PYTHONIOENCODING: "utf-8",
          PYTHONUTF8: "1",
        },
      },
      (error, out, err) => {
        if (settled) return;
        settled = true;
        signal?.removeEventListener("abort", onAbort);
        const trimmedOut = (out || "").trim();
        if (signal?.aborted) {
          reject(createAbortError());
          return;
        }
        if (trimmedOut) {
          resolve(trimmedOut);
          return;
        }
        if (error) {
          reject(new Error(`direct_runner(${taskType}) 실행 실패: ${(err || error.message).slice(0, 300)}`));
          return;
        }
        resolve("");
      }
    );

    const onAbort = () => {
      if (settled) return;
      settled = true;
      try {
        child.kill();
      } catch {
        // 무시
      }
      reject(createAbortError());
    };

    if (signal) {
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener("abort", onAbort, { once: true });
    }
  });

  const parsed = parseLastJsonObject<Record<string, any>>(stdout);
  if (!parsed) {
    throw new Error(`direct_runner(${taskType}) JSON 파싱 실패: ${stdout.slice(0, 200)}`);
  }
  if (parsed.error) {
    const nodeLabel = taskType.endsWith("3090") ? "3090 A-Node" : "5090 B-Node";
    throw new Error(`${nodeLabel} (${taskType}) 오류: ${String(parsed.error)}`);
  }
  return parsed as T;
}

function extractFirstMediaFromDirectResult(parsed: Record<string, any>): {
  filename: string;
  previewUrl?: string;
  localWindowsPath?: string;
} {
  const mediaList = Array.isArray(parsed.media) ? parsed.media : [];
  const first = mediaList[0] as Record<string, any> | undefined;
  const filename = String(first?.filename ?? parsed.filename ?? "").trim();
  const previewUrl = String(first?.preview_url ?? parsed.preview_url ?? "").trim() || undefined;
  const localWindowsPath =
    String(first?.local_windows_path ?? parsed.local_windows_path ?? "").trim() || undefined;
  return { filename, previewUrl, localWindowsPath };
}

/** Stage 2 프롬프트의 JSON 스키마 설명 문구 — 모델이 그대로 베껴 반환하면 거부 대상 */
const STAGE2_SCHEMA_PLACEHOLDERS = new Set(
  [
    "그룹명",
    "멤버 영문 이름",
    "멤버의 고정 얼굴·헤어·상의·하의·신발 영문 묘사",
    "카메라/조명/질감 영문 스타일",
    "해당 구간 가사",
    "의상",
    "배경",
    "안무 동작",
    "카메라 무빙",
    "키프레임 장면·구도·자세·조명 영문 묘사",
    "첫 프레임부터 전개되는 동작·카메라 영문 서술",
    "환경음·동작음 영문 1~3문장",
    "배경음악 악기·템포·리듬 영문 1~2문장",
  ].map((s) => s.replace(/\s+/g, ""))
);

function isStage2SchemaPlaceholder(value: unknown): boolean {
  const v = coerceText(value).replace(/\s+/g, "");
  return !v || STAGE2_SCHEMA_PLACEHOLDERS.has(v);
}

/** 이미지/영상 모델에 그대로 들어갈 프롬프트가 실제 내용인지 (예시 문구·너무 짧은 값 거부) */
function isUsablePrompt(value: unknown, minLength = 40): boolean {
  const v = coerceText(value);
  return v.length >= minLength && !isStage2SchemaPlaceholder(v);
}

type Stage2Payload = {
  characterSheet?: Partial<KpopCharacterSheetSpec>;
  shots?: Array<Partial<KpopShotSpec>>;
};

/** 디렉터 응답의 members를 정규화 (이름·외형이 실제 내용인 항목만) */
function parseMembers(value: unknown): KpopMemberSpec[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((m: any) => ({ name: coerceText(m?.name), appearance: coerceText(m?.appearance) }))
    .filter((m) => !isStage2SchemaPlaceholder(m.name) && isUsablePrompt(m.appearance, 20));
}

/** 샷의 memberNames를 members에 있는 이름(대소문자 무시)으로 맞춘다. 중복·미등록 이름은 제외 */
function matchMemberNames(value: unknown, members: KpopMemberSpec[]): string[] {
  if (!Array.isArray(value)) return [];
  const wanted = new Set(value.map((v) => coerceText(v).toLowerCase()));
  return members.filter((m) => wanted.has(m.name.toLowerCase())).map((m) => m.name);
}

/** Stage 2 디렉터 응답 검증. 문제가 없으면 null, 있으면 재요청 시 모델에 알려줄 사유를 반환 */
function validateStage2Payload(
  candidate: Stage2Payload | null,
  shotCount: number,
  expectedMembers?: number
): string | null {
  if (!candidate) return "유효한 JSON 객체를 찾지 못했습니다";
  const sheet = candidate.characterSheet;
  if (!sheet) return "characterSheet가 없습니다";
  const members = parseMembers(sheet.members);
  if (members.length < 1 || members.length > 9 || members.length !== (sheet.members as unknown[] | undefined)?.length) {
    return "characterSheet.members는 name과 appearance(영문 상세)를 모두 채운 1~9명이어야 합니다";
  }
  if (new Set(members.map((m) => m.name.toLowerCase())).size !== members.length) return "멤버 이름이 중복됩니다";
  if (expectedMembers && members.length !== expectedMembers) {
    return `members가 ${members.length}명입니다 (컨셉 기준 ${expectedMembers}명 필요)`;
  }
  if (!Array.isArray(candidate.shots) || candidate.shots.length === 0) return "shots 배열이 비어 있습니다";
  if (candidate.shots.length < shotCount) {
    return `샷이 ${candidate.shots.length}개뿐입니다 (정확히 ${shotCount}개 필요)`;
  }
  const used = candidate.shots.slice(0, shotCount);
  for (let i = 0; i < shotCount; i++) {
    const s = used[i];
    if (!isUsablePrompt(s?.keyframePrompt)) return `shots[${i}].keyframePrompt가 예시 문구이거나 비어 있습니다`;
    if (!isUsablePrompt(s?.visualPrompt)) return `shots[${i}].visualPrompt가 예시 문구이거나 비어 있습니다`;
    if (!normalizeShotSize(s?.shotSize)) return `shots[${i}].shotSize는 wide, medium, close-up 중 하나여야 합니다`;
    const names = matchMemberNames(s?.memberNames, members);
    if (!names.length || names.length !== (s?.memberNames as unknown[] | undefined)?.length) {
      return `shots[${i}].memberNames는 members의 name 중에서 그 샷에 보이는 멤버만 중복 없이 적어야 합니다`;
    }
  }
  if (new Set(used.map((s) => normalizeShotSize(s.shotSize))).size < 2) {
    return "모든 샷의 shotSize가 같습니다 (최소 2종류 필요)";
  }
  if (!used.some((s) => normalizeShotSize(s.shotSize) !== "wide" && (s.memberNames as unknown[]).length <= 2)) {
    return "멤버 1~2명만 보이는 medium 또는 close-up 샷이 최소 1개 필요합니다";
  }
  return null;
}

/** 인원 증식·사복/속옷 혼입 방지 (Critic [REVISE] 주요 사유) */
// 주의: FLUX(T5)는 부정문을 이해하지 못하고 "underwear", "fifth person" 같은 단어를 오히려 생성 신호로 받아들인다.
// (5차 Live 실행에서 "no swimwear or underwear" 문구 주입 후 키프레임이 속옷형 의상 + 5명으로 생성됨)
// → 금지 대상 단어를 쓰지 않고 원하는 상태만 긍정형으로 기술한다 (멤버 턴어라운드 프롬프트에 적용).

const KOREAN_NUMERALS: Record<string, number> = { 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9 };
const ENGLISH_NUMERALS: Record<string, number> = {
  two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
};

/** 컨셉/멤버 요약에서 그룹 인원 수 추론 ("4인조", "4-member", "four-member", "네 명"). 못 찾으면 undefined */
function inferMemberCount(...texts: Array<string | undefined>): number | undefined {
  for (const raw of texts) {
    const t = (raw || "").toLowerCase();
    if (!t) continue;
    const m =
      t.match(/(\d{1,2})\s*인조/) ||
      t.match(/(\d{1,2})\s*-?\s*(?:member|piece|girl|person)/) ||
      t.match(/(\d{1,2})\s*명/);
    if (m) {
      const n = Number(m[1]);
      if (n >= 1 && n <= 12) return n;
    }
    const en = t.match(/\b(two|three|four|five|six|seven|eight|nine)\s*-?\s*(?:member|piece|girl|person)/);
    if (en) return ENGLISH_NUMERALS[en[1]];
    const ko = t.match(/(두|세|네|다섯|여섯|일곱|여덟|아홉)\s*명/);
    if (ko) return KOREAN_NUMERALS[ko[1]];
  }
  return undefined;
}

function normalizeShotSize(value: unknown): KpopShotSpec["shotSize"] {
  const v = coerceText(value).toLowerCase();
  if (/close/.test(v)) return "close-up";
  if (/medium|mid/.test(v)) return "medium";
  if (/wide|full|long/.test(v)) return "wide";
  return undefined;
}

/** 샷에 보이는 인원 수. 디렉터 값이 그룹 인원을 넘으면 그룹 인원으로 제한 */
function resolveVisibleMembers(shot: KpopShotSpec, memberCount?: number): number | undefined {
  const v = shot.visibleMembers;
  if (!v) return memberCount;
  return memberCount ? Math.min(v, memberCount) : v;
}

/**
 * 멤버 1명의 4-View 턴어라운드 참조(FLUX T2I, 1344x768) 프롬프트.
 * scripts/character_sheet/portrait_to_5view_master_template.py 의 턴어라운드 구조를 따른다
 * (같은 인물의 정면 / 90° 측면 / 후면 / 3/4 포즈). 체스트샷 얼굴 합성 단계는 쓰지 않는다:
 * 2026-12-02 시험에서 어두운 머리가 아닌 멤버(백금발 등)는 머리 분리가 실패해 합성이 깨졌다.
 * 뒷모습·옆모습이 참조에 들어가 회전·등 돌린 컷에서 H3가 의상 뒷면을 지어내지 않게 한다.
 */
function buildMemberReferencePrompt(member: KpopMemberSpec): string {
  return [
    `A candid, ultra-lifelike photographic character turnaround sheet of one Korean female K-pop idol in her early 20s named ${member.name}: ${member.appearance.replace(/[.\s]+$/, "")}.`,
    "Authentic natural human skin texture with subtle micro-pores and soft warm complexion.",
    "Quad-view studio reference photography of this same single woman, four clean full-body views side by side on a seamless white studio background, two separate legs and two separate boots clearly visible in every view:",
    "1. full body front view standing with two separate legs,",
    "2. full body 90-degree side profile view,",
    "3. full body back view from behind showing the back of the hair and the back of the outfit,",
    "4. full body three-quarter stage pose view.",
    "Strictly identical face, hairstyle, hair color, outfit and shoes in all four views, fully dressed in her stage outfit, natural anatomy, well-formed hands.",
    // 겉옷 + 민소매 이너 조합은 한 컷에서 겉옷을 벗긴 모습으로 그려지고, H3가 이를 다른 사람으로 읽어 멤버를 복제한다.
    // 2026-12-03 14차 Sua(블레이저 + 민소매 이너), klein 5시드: 이 문장 없이 0/5 → 있으면 4/5 일관.
    "She keeps her complete outfit on in every one of the four views, including her outer jacket worn over her top with both sleeves on; the same clothing layers are visible in all four views.",
    "Shot on 50mm portrait lens, clean pure white cyclorama background, diffused soft natural studio lighting, realistic fabric folds, genuine high-fashion photography.",
  ].join(" ");
}

/** 턴어라운드 레이아웃이 안정적으로 4칸으로 나오는 검증 시드 (character_sheet 템플릿 기본값) */
const MEMBER_TURNAROUND_SEED = 795726;

/**
 * 턴어라운드 1장을 참조로 그 멤버의 흰 배경 체스트샷을 만드는 H3 Image 프롬프트.
 * 외형 설명은 넣지 않는다: 넣으면 텍스트가 턴어라운드보다 우선해 이너웨어 등이 바뀐다 (2026-12-02 비교 B).
 */
const MEMBER_CHEST_PROMPT = [
  "<Picture 1> is a character turnaround sheet of one woman; the first figure on the left is her front view.",
  "Create a single chest-up studio portrait photograph of exactly this woman, alone in the frame, facing the camera, head and shoulders centered.",
  "Copy her face from the front view in <Picture 1> exactly: the same face shape, eyes, nose, lips, skin tone and apparent age,",
  "the same hairstyle and hair length, and the same clothing visible from the chest up as in the front view.",
  "Clean pure white seamless studio background, diffused soft even light, 85mm portrait lens, sharp natural skin detail.",
].join(" ");

/**
 * 체스트샷까지 키프레임 참조에 넣는 최대 인원.
 * 4인 와이드에 8장(체스트+턴어라운드)을 넣어도 멤버 복제가 줄지 않고 생성 시간만 늘었다 (2026-12-02 비교).
 */
const CHEST_REF_MAX_MEMBERS = 2;

/** 장면 문장에 이름이 처음 나오는 순서로 멤버를 정렬한다 (이름이 없으면 원래 순서 유지) */
function orderMembersByScene(members: KpopMemberSpec[], scene: string): KpopMemberSpec[] {
  const text = scene || "";
  const pos = (m: KpopMemberSpec) => {
    const escaped = m.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const i = text.search(new RegExp(`\\b${escaped}\\b`));
    return i < 0 ? Number.MAX_SAFE_INTEGER : i;
  };
  return members
    .map((m, idx) => ({ m, idx, p: pos(m) }))
    .sort((a, b) => a.p - b.p || a.idx - b.idx)
    .map((x) => x.m);
}

/** 샷 키프레임의 참조 이미지 목록과 체스트샷 사용 여부 */
function selectKeyframeReferences(members: KpopMemberSpec[]): { refs: string[]; withChest: boolean } {
  const withChest = members.length <= CHEST_REF_MAX_MEMBERS && members.every((m) => m.chestFilename);
  const refs = withChest
    ? members.flatMap((m) => [m.chestFilename as string, m.imageFilename as string])
    : members.map((m) => m.imageFilename as string);
  return { refs, withChest };
}

/**
 * 멤버 참조 이미지를 입력하는 MiniMax-H3-Image 키프레임 프롬프트.
 * <Picture N>은 selectKeyframeReferences 의 refs 순서를 가리킨다.
 * withChest: 멤버마다 [체스트샷, 턴어라운드] 2장. 아니면 턴어라운드 1장.
 */
function buildReferenceKeyframePrompt(
  shot: KpopShotSpec,
  members: KpopMemberSpec[],
  extraPrompt?: string,
  withChest = false
): string {
  const count = members.length;
  const scene = `${shot.shotSize ? `${shot.shotSize} shot. ` : ""}${shot.keyframePrompt.trim()}`;
  const identityNote =
    "The pictures are identity references: take the pose, camera angle, framing and background from the scene description.";

  if (withChest) {
    const pictures = members
      .map(
        (m, i) =>
          `<Picture ${2 * i + 1}> is a close-up portrait of ${m.name} and <Picture ${2 * i + 2}> is ${m.name}'s full-body turnaround sheet.`
      )
      .join(" ");
    const subject =
      count === 1
        ? `exactly one woman, ${members[0].name}, alone in the frame`
        : `exactly ${count} women: ${members.map((m) => m.name).join(" and ")}, each appearing exactly once and being the only people in the frame`;
    return [
      pictures,
      `Create one new K-pop music video photograph of ${subject}.`,
      count === 1
        ? "Keep her face exactly as in her close-up portrait, and her hair color, hairstyle and stage outfit the same as in both pictures."
        : "Keep each woman's face as in her close-up portrait, and her hair color, hairstyle and stage outfit as in her pictures.",
      identityNote,
      scene,
      extraPrompt?.trim() || "",
    ]
      .filter(Boolean)
      .join(" ");
  }

  const pictures = members.map((m, i) => `<Picture ${i + 1}> shows ${m.name}.`).join(" ");
  const subject =
    count === 1
      ? `exactly one woman, ${members[0].name} from <Picture 1>, alone in the frame`
      : `exactly ${count} women, one from each picture, each appearing once and being the only people in the frame`;
  return [
    pictures,
    `Create one new K-pop music video photograph of ${subject}.`,
    "Keep each face, hair color, hairstyle and stage outfit the same as in her picture.",
    identityNote,
    scene,
    extraPrompt?.trim() || "",
  ]
    .filter(Boolean)
    .join(" ");
}

/**
 * MiniMax H3 공식 I2VA 프롬프트 구조 (MiniMaxAI/MiniMax-H3 VIDEO_PROMPT_WRITING_GUIDE_base).
 * 첫 프레임 참조 지시문 + integrated_multimodal_description / overall_soundscape / non_diegetic_music
 */
function buildH3I2VPrompt(shot: KpopShotSpec, memberCount?: number, patch?: string): string {
  const visible = resolveVisibleMembers(shot, memberCount);
  const subject = !visible ? "Everyone" : visible === 1 ? "The woman" : `The ${visible} women`;
  const verb = visible === 1 || !visible ? "keeps" : "keep";
  const sentence = (t: string) => (/[.!?]["']?$/.test(t) ? t : `${t}.`);
  const oneLine = (t?: string) => (t || "").replace(/\s*\n+\s*/g, " ").trim();
  const body = oneLine(shot.visualPrompt)
    .replace(/^\[Shot 1\]\s*/i, "")
    .replace(/[,;]$/, "");
  const extra = oneLine(patch);
  const description = [
    `[Shot 1] ${sentence(body)}`,
    extra ? sentence(extra) : "",
    `${subject} shown in <Picture 1> ${verb} the same face, hairstyle, outfit and colors throughout the video.`,
  ]
    .filter(Boolean)
    .join(" ");
  return [
    "For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.",
    `integrated_multimodal_description: ${description}`,
    `overall_soundscape: ${oneLine(shot.audioPrompt) || "N/A"}`,
    `non_diegetic_music: ${oneLine(shot.musicPrompt) || "N/A"}`,
  ].join("\n\n");
}

/**
 * LLM이 문자열 필드를 배열/객체/숫자로 돌려주는 경우(예: lyrics를 섹션 배열·객체로 반환)를 문자열로 정규화.
 */
function coerceText(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) {
    return value.map((v) => coerceText(v)).filter(Boolean).join("\n").trim();
  }
  if (typeof value === "object") {
    const obj = value as Record<string, unknown>;
    // { section: "Verse", lines: [...] } / { "[Verse]": "..." } 형태 모두 수용
    const sectionLabel = coerceText(obj.section ?? obj.tag ?? obj.name);
    const body = coerceText(obj.lines ?? obj.text ?? obj.lyrics ?? obj.content);
    if (sectionLabel || body) {
      const label = sectionLabel && !/^\[.*\]$/.test(sectionLabel) ? `[${sectionLabel}]` : sectionLabel;
      return [label, body].filter(Boolean).join("\n").trim();
    }
    return Object.entries(obj)
      .map(([k, v]) => {
        const text = coerceText(v);
        if (!text) return "";
        const label = /^\[.*\]$/.test(k) ? k : `[${k}]`;
        return `${label}\n${text}`;
      })
      .filter(Boolean)
      .join("\n")
      .trim();
  }
  return "";
}

function isPlaceholderText(value?: unknown): boolean {
  const v = coerceText(value);
  if (!v) return true;
  if (!v) return true;
  if (
    /^(생성된\s*오디오\s*파일명|트랙\s*URL|placeholder|example|none|null|n\/a|tbd)$/i.test(v) ||
    /생성된\s*오디오\s*파일명|트랙\s*URL|^곡\s*제목$|^장르,\s*악기|^\.{3}$/i.test(v) ||
    /^\[Intro\]\.{3}(\s*\[Verse\]\.{3})?/i.test(v)
  ) {
    return true;
  }
  return false;
}

async function execSshText(remoteCmd: string, timeoutMs = 45000): Promise<{ ok: boolean; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile(
      "ssh",
      ["-n", "-o", "BatchMode=yes", "zenos-b", remoteCmd],
      {
        timeout: timeoutMs,
        maxBuffer: 4 * 1024 * 1024,
        windowsHide: true,
      },
      (err, stdout, stderr) => {
        resolve({
          ok: !err,
          stdout: (stdout || "").trim(),
          stderr: (stderr || "").trim(),
        });
      }
    );
  });
}

/**
 * hybrid 모드: A-Node(3090)에서 만든 이미지를 B-Node output/image 로 복사한다.
 * 이후 체스트샷·5-View·시트·키프레임·검수가 모두 B-Node 파일로 그대로 동작한다.
 */
async function copyANodeImageToBNode(filename: string): Promise<boolean> {
  const safe = sanitizeMediaFilename(filename);
  if (!safe) return false;
  const src = [path.join(A_NODE_OUTPUT_DIR, "image", safe), path.join(A_NODE_OUTPUT_DIR, safe)].find((p) => fs.existsSync(p));
  if (!src) return false;
  return new Promise((resolve) => {
    execFile(
      "scp",
      ["-q", "-o", "BatchMode=yes", "-o", "ConnectTimeout=5", src, `zenos-b:/mnt/archive/comfyui/output/image/${safe}`],
      { timeout: 60000, windowsHide: true },
      (err) => resolve(!err)
    );
  });
}

/**
 * Stage 1에서 생성된 음원을 B-Node(/mnt/archive/comfyui/output/audio)에 실재하는 파일명으로 스테이징한다.
 */
async function stageMusicAudioOnBNode(
  runId: string,
  downloadUrl?: string,
  existingFilename?: string
): Promise<string | undefined> {
  const safeExisting = existingFilename ? sanitizeMediaFilename(existingFilename) : null;
  if (safeExisting && /\.(mp3|wav|m4a|ogg|flac)$/i.test(safeExisting)) {
    const checkScript = `for D in /mnt/archive/comfyui/output/audio /opt/comfyui/output/audio; do if [ -s "$D/${safeExisting}" ]; then echo "${safeExisting}"; exit 0; fi; done`;
    const check = await execSshText(checkScript, 15000);
    if (check.ok && check.stdout.includes(safeExisting)) {
      return safeExisting;
    }
  }

  const cleanUrl = (downloadUrl || "").trim();
  if (!/^https?:\/\//i.test(cleanUrl)) {
    return undefined;
  }

  const safeRunId = runId.replace(/[^a-zA-Z0-9_-]/g, "");
  const targetFilename = `${safeRunId}_bgm.mp3`;
  const pyCode = [
    "import json, urllib.request",
    "from pathlib import Path",
    `url = ${JSON.stringify(cleanUrl)}`,
    "out_dir = Path('/mnt/archive/comfyui/output/audio') if Path('/mnt/archive/comfyui').exists() else Path('/opt/comfyui/output/audio')",
    "out_dir.mkdir(parents=True, exist_ok=True)",
    `dest = out_dir / ${JSON.stringify(targetFilename)}`,
    "req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})",
    "with urllib.request.urlopen(req, timeout=60) as resp:",
    "    data = resp.read()",
    "head = data[:64].lstrip().lower()",
    "if len(data) < 10000 or head.startswith(b'<!doc') or head.startswith(b'<html') or head.startswith(b'{'):",
    "    print(json.dumps({'ok': False, 'reason': 'invalid_audio_payload', 'size': len(data)}))",
    "else:",
    "    dest.write_bytes(data)",
    "    print(json.dumps({'ok': True, 'filename': dest.name, 'size': len(data)}))",
  ].join("\n");
  const b64 = Buffer.from(pyCode, "utf-8").toString("base64");
  const remoteCmd = `python3 -c "import base64; exec(base64.b64decode('${b64}').decode('utf-8'))"`;

  const dl = await execSshText(remoteCmd, 70000);
  if (!dl.ok || !dl.stdout) return undefined;
  const parsed = parseLastJsonObject<{ ok?: boolean; filename?: string }>(dl.stdout);
  if (parsed?.ok && parsed.filename) {
    return parsed.filename;
  }
  return undefined;
}

/**
 * B-Node의 원곡에서 MV 구간(곡 startSec부터 durationSec)만 잘라 별도 파일로 저장한다.
 * concat_videos는 BGM을 항상 0초부터 섞으므로, 첫 보컬 지점에 맞추려면 미리 잘라야 한다.
 */
async function cutBgmOnBNode(filename: string, startSec: number, durationSec: number): Promise<string | undefined> {
  const safeIn = sanitizeMediaFilename(filename);
  if (!safeIn) return undefined;
  const outName = safeIn.replace(/\.[a-z0-9]+$/i, "") + `_cut${Math.round(startSec * 100)}.mp3`;
  const start = Math.max(0, startSec).toFixed(2);
  const dur = Math.max(1, durationSec).toFixed(2);
  const remoteCmd = [
    `D=/mnt/archive/comfyui/output/audio; [ -f "$D/${safeIn}" ] || D=/opt/comfyui/output/audio;`,
    `ffmpeg -y -hide_banner -loglevel error -ss ${start} -t ${dur} -i "$D/${safeIn}" -c:a libmp3lame -q:a 2 "$D/${outName}"`,
    `&& [ -s "$D/${outName}" ] && echo "${outName}"`,
  ].join(" ");
  const res = await execSshText(remoteCmd, 60000);
  return res.ok && res.stdout.includes(outName) ? outName : undefined;
}

function sleepWithSignal(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(createAbortError());
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(createAbortError());
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

async function reviewClipWithVisionCritic(params: {
  criticModel: string;
  concept: string;
  characterSheet: KpopCharacterSheetSpec;
  shot: KpopShotSpec;
  visibleMembers?: number;
  videoFilename: string;
  frames: Array<{ timeSec: number; dataUrl: string }>;
  sheetDataUrl: string | null;
  attempt: number;
  apiKey: string;
  signal?: AbortSignal;
}): Promise<{
  verdict: "APPROVED" | "REVISE";
  feedback: string;
  promptPatch?: string;
  keyframeIssue: boolean;
  keyframePatch?: string;
}> {
  const safeCriticModel = resolveSafeCriticModel(params.criticModel);

  const instructionText = [
    `당신은 K-POP MV 비전 품질 검수자(Vision Critic)입니다.`,
    `아래 샷의 생성 클립을 검수하고 첫 줄에 반드시 [APPROVED] 또는 [REVISE] 중 하나만 출력한 뒤, JSON 피드백을 제시하세요.`,
    ``,
    `- MV 컨셉: ${params.concept}`,
    `- 그룹/캐릭터 일관성 기준: ${params.characterSheet.groupName} / ${params.characterSheet.membersSummary} / ${params.characterSheet.visualStyle}`,
    `- 이 샷에 나오는 멤버: ${params.shot.memberNames?.join(", ") || "미지정"} (시트는 멤버별 5-View [체스트샷 | 정면·측면·후면·3/4 전신]를 왼쪽 위부터 행 순서로 ${params.characterSheet.members?.map((m) => m.name).join(", ") || "미지정"} 배치)`,
    `- 샷 정보: ${params.shot.shotId} (${params.shot.section}, ${params.shot.startSec}~${params.shot.endSec}s)`,
    `- 샷 크기 / 화면에 보여야 하는 인원: ${params.shot.shotSize || "미지정"} / ${params.visibleMembers ?? "미지정"}명`,
    `- 의상/배경: ${params.shot.outfit} / ${params.shot.background}`,
    `- 안무/카메라: ${params.shot.choreography} / ${params.shot.cameraMovement}`,
    `- 생성된 영상 파일: ${params.videoFilename} (시도 #${params.attempt})`,
    ``,
    `첨부 이미지: ${params.sheetDataUrl ? "마스터 캐릭터 시트 1장, 이어서 " : ""}이 클립에서 시간 순으로 추출한 프레임 ${params.frames.length}장.`,
    ``,
    `판정 기준:`,
    `1. 얼굴/체형 붕괴 여부 (모든 프레임).`,
    `2. 헤어·의상이 캐릭터 시트 및 위 기준과 일치하고 프레임 사이에 유지되는지. 일부 멤버만 보이는 샷은 보이는 멤버만 비교하세요 (나머지 멤버가 없는 것은 정상).`,
    `3. 배경·무대 조명.`,
    `4. 안무와 카메라 동선: 프레임 사이의 자세·구도 변화로 판단하세요. 음원은 제공되지 않으므로 음악·비트 싱크는 평가하지 마세요.`,
    ``,
    `응답 형식:`,
    `[APPROVED] 또는 [REVISE]`,
    "```json",
    `{"verdict": "APPROVED" | "REVISE", "feedback": "구체적 검수 소견(한국어, 프레임 시점 인용)", "promptPatch": "REVISE일 때 영상 동작·카메라를 보완하는 영문 문장", "keyframeIssue": true | false, "keyframePatch": "keyframeIssue가 true일 때 시작 정지 이미지를 보완하는 영문 묘사"}`,
    "```",
    `keyframeIssue는 첫 프레임(t=0) 자체에 인원 수, 샷 크기, 헤어·의상, 얼굴 문제가 있어 시작 이미지를 다시 만들어야 할 때만 true입니다.`,
  ].join("\n");

  const content: HermesContentPart[] = [{ type: "text", text: instructionText }];
  if (params.sheetDataUrl) {
    content.push({ type: "text", text: "[마스터 캐릭터 시트]" });
    content.push({ type: "image_url", image_url: { url: params.sheetDataUrl } });
  }
  for (const frame of params.frames) {
    content.push({ type: "text", text: `[클립 프레임 t=${frame.timeSec}s]` });
    content.push({ type: "image_url", image_url: { url: frame.dataUrl } });
  }

  const raw = await callHermesJsonOrText({
    model: safeCriticModel,
    messages: [
      {
        role: "system",
        content:
          "You are a multimodal K-POP MV Vision Critic. Do NOT call any tools. Inspect the attached images only: visual coherence, idol character consistency, motion progression across frames, and stage lighting. Always start with [APPROVED] or [REVISE].",
      },
      { role: "user", content },
    ],
    apiKey: params.apiKey,
    signal: params.signal,
    timeoutMs: 180000,
    maxTokens: 1500,
    temperature: 0.2,
  });

  const parsed = extractJsonObject<{
    verdict?: string;
    feedback?: string;
    promptPatch?: string;
    keyframeIssue?: boolean | string;
    keyframePatch?: string;
  }>(raw);

  const isRevise =
    (parsed?.verdict && /revise/i.test(parsed.verdict)) ||
    (!/\[APPROVED\]/i.test(raw) && /\[REVISE\]/i.test(raw));

  const verdict: "APPROVED" | "REVISE" = isRevise ? "REVISE" : "APPROVED";
  const feedback = coerceText(parsed?.feedback) || raw.replace(/^\[(APPROVED|REVISE)\]\s*/i, "").trim();

  return {
    verdict,
    feedback: feedback || (verdict === "APPROVED" ? "비전 검수 통과" : "모션/인물 디테일 보완 필요"),
    promptPatch: coerceText(parsed?.promptPatch) || undefined,
    keyframeIssue: String(parsed?.keyframeIssue).toLowerCase() === "true",
    keyframePatch: coerceText(parsed?.keyframePatch) || undefined,
  };
}

/** 키프레임 검수 게이트 최대 생성 횟수. 키프레임 1장(~35초)이 불량 영상 렌더(~100초)보다 싸다 — 12차 Live에서 4인 와이드가 4번째에 통과 */
const KEYFRAME_QC_MAX_TRIES = 5;

/**
 * 키프레임 검수 게이트: I2V(약 100초) 전에 정지 이미지의 인원 수와 멤버별 1회 등장만 확인한다.
 * 4인 와이드는 H3 Image가 멤버를 복제·누락하는 경우가 잦다 (2026-12-02 비교에서 4건 중 4건).
 * 검수 호출 자체가 실패하면 통과로 처리해 파이프라인을 막지 않는다.
 */
async function checkKeyframeWithVision(params: {
  criticModel: string;
  keyframeFilename: string;
  members: KpopMemberSpec[];
  apiKey: string;
  signal?: AbortSignal;
}): Promise<{ ok: boolean; peopleCount?: number; issues: string; checked: boolean }> {
  const keyframeUrl = await extractJpegDataUrl(params.keyframeFilename, "image", 1536);
  if (!keyframeUrl) return { ok: true, issues: "키프레임 이미지를 읽지 못해 검수 생략", checked: false };

  const content: HermesContentPart[] = [
    {
      type: "text",
      text: [
        `K-POP MV 키프레임 1장을 검수합니다. 이 장면에는 아래 멤버가 정확히 한 번씩, 총 ${params.members.length}명만 나와야 합니다.`,
        `멤버: ${params.members.map((m) => m.name).join(", ")}`,
        `각 멤버의 참조 이미지(왼쪽 체스트샷 + 정면·측면·후면·3/4 전신)를 먼저 첨부하고, 마지막에 검수할 키프레임을 첨부합니다.`,
        ``,
        `확인할 것만 판단하세요: (1) 키프레임 속 사람 수, (2) 각 멤버가 정확히 한 번씩 나오는지 (같은 헤어·의상의 사람이 둘이면 복제), (3) 참조에 없는 사람이 있는지.`,
        `포즈·배경·조명·화질은 평가하지 마세요.`,
        ``,
        "응답은 JSON 하나만:",
        `{"peopleCount": 숫자, "duplicated": ["복제된 멤버 이름"], "missing": ["없는 멤버 이름"], "extraPeople": 숫자, "ok": true | false, "issues": "한국어 한 문장"}`,
      ].join("\n"),
    },
  ];
  for (const m of params.members) {
    const refFile = m.fiveViewFilename || m.imageFilename;
    const refUrl = refFile ? await extractJpegDataUrl(refFile, "image", 1024) : null;
    if (!refUrl) continue;
    content.push({ type: "text", text: `[참조: ${m.name}]` });
    content.push({ type: "image_url", image_url: { url: refUrl } });
  }
  content.push({ type: "text", text: "[검수할 키프레임]" });
  content.push({ type: "image_url", image_url: { url: keyframeUrl } });

  let raw: string;
  try {
    raw = await callHermesJsonOrText({
      model: resolveSafeCriticModel(params.criticModel),
      messages: [
        {
          role: "system",
          content:
            "You count people in an image and match them to reference identities. Do NOT call any tools. Answer with one JSON object only.",
        },
        { role: "user", content },
      ],
      apiKey: params.apiKey,
      signal: params.signal,
      timeoutMs: 120000,
      maxTokens: 600,
      temperature: 0.1,
    });
  } catch (err) {
    if (params.signal?.aborted) throw err;
    return { ok: true, issues: `검수 호출 실패로 통과 처리: ${(err as Error).message}`.slice(0, 200), checked: false };
  }

  const parsed = extractJsonObject<{
    peopleCount?: number | string;
    duplicated?: unknown;
    missing?: unknown;
    extraPeople?: number | string;
    ok?: boolean | string;
    issues?: string;
  }>(raw);
  if (!parsed) return { ok: true, issues: "검수 응답을 해석하지 못해 통과 처리", checked: false };

  const asList = (v: unknown) => (Array.isArray(v) ? v.map((x) => coerceText(x)).filter(Boolean) : []);
  const peopleCount = Number(parsed.peopleCount);
  const duplicated = asList(parsed.duplicated);
  const missing = asList(parsed.missing);
  const extraPeople = Number(parsed.extraPeople) || 0;
  // 모델의 ok 값보다 구조화된 수치를 우선한다
  const ok =
    (!Number.isFinite(peopleCount) || peopleCount === params.members.length) &&
    !duplicated.length &&
    !missing.length &&
    extraPeople === 0 &&
    String(parsed.ok).toLowerCase() !== "false";
  const issues =
    coerceText(parsed.issues) ||
    [
      Number.isFinite(peopleCount) ? `${peopleCount}명` : "",
      duplicated.length ? `복제: ${duplicated.join(", ")}` : "",
      missing.length ? `누락: ${missing.join(", ")}` : "",
    ]
      .filter(Boolean)
      .join(" / ");
  return { ok, peopleCount: Number.isFinite(peopleCount) ? peopleCount : undefined, issues, checked: true };
}

function buildComfyImagePreviewUrl(filename: string, subfolder = "image", node: "3090" | "5090" = "5090"): string {
  if (node === "3090") {
    // 3090 결과는 Hermes가 로컬 디스크를 스트리밍 (컨테이너를 꺼도 링크 유지)
    return `/api/artifacts/stream?path=${encodeURIComponent(`${subfolder}/${filename}`)}&src=3090`;
  }
  return `${COMFY_5090_URL}/view?filename=${encodeURIComponent(filename)}&subfolder=${encodeURIComponent(
    subfolder
  )}&type=output`;
}

/** H3 참조 프롬프트의 <Picture N> 표기를 FLUX.2 klein 편집 표기(image N)로 바꾼다 */
function toKleinReferencePrompt(h3Prompt: string): string {
  return h3Prompt.replace(/<Picture (\d+)>/g, "image $1");
}

function normalizeSections(count: number): KpopSongSection[] {
  const base: KpopSongSection[] = ["Intro", "Verse", "Pre-Chorus", "Chorus", "Bridge", "Chorus", "Outro"];
  if (count <= base.length) {
    return base.slice(0, count);
  }
  const out: KpopSongSection[] = [];
  for (let i = 0; i < count; i++) {
    out.push(base[i % base.length]);
  }
  return out;
}

/**
 * 5단계 K-POP MV 메타워크플로우를 실행한다.
 * Stage 1: Suno 음원/가사/BPM 생성
 * Stage 2: 총괄 디렉터 LLM 5초 샷 리스트 JSON 설계
 * Stage 3: 멤버 4-View 턴어라운드(FLUX) → 캐릭터 시트 합성 → 참조 키프레임(MiniMax-H3-Image)
 * Stage 4: 5090-Comfy-MiniMax I2V + gemini3.8 비전 Critic 검수 루프
 * Stage 5: zenos_comfy concat_videos 최종 BGM 합성 MV 완성
 */
export async function runKpopMvMetaPipeline(
  params: KpopMetaPipelineParams,
  emit: (ev: MetaPipelineEvent) => void,
  signal?: AbortSignal
): Promise<KpopMetaPipelineState> {
  const startedAt = Date.now();
  const runId = `mv_${startedAt}_${Math.random().toString(36).slice(2, 7)}`;
  const concept = params.concept.trim();
  const workflowId = (params.workflowId || "kpop-mv-meta-pipeline").trim();
  const directorModel = MV_PIPELINE_MODEL;
  const criticModel = MV_PIPELINE_MODEL;
  const ignoredModels = [params.directorModel, params.criticModel]
    .map((m) => (m || "").trim())
    .filter((m) => m && m !== MV_PIPELINE_MODEL);
  const shotCount = Math.min(8, Math.max(2, Math.floor(params.shotCount ?? 4)));
  const maxReviseAttempts = Math.min(3, Math.max(1, Math.floor(params.maxReviseAttempts ?? 2)));
  const aspectRatio = params.aspectRatio || "16:9";
  const dryRun = Boolean(params.dryRun);
  const allowNoBgm = Boolean(params.allowNoBgm);
  const apiKey = params.apiKey || DEFAULT_API_KEY;
  // Stage 3 이미지 노드 (기본 hybrid: 턴어라운드는 3090, 체스트샷·키프레임은 5090 H3)
  const imageNode: "hybrid" | "3090" | "5090" =
    params.imageNode === "5090" ? "5090" : params.imageNode === "3090" ? "3090" : "hybrid";
  const imageModel: "klein4b" | "dev" = params.imageModel === "dev" ? "dev" : "klein4b";
  /** 턴어라운드를 3090에서 그리는가 (hybrid·3090) */
  const turnaroundOn3090 = imageNode !== "5090";
  /** 체스트샷·5-View·시트·키프레임까지 3090에서 처리하는가 (3090 전용 모드) */
  const on3090 = imageNode === "3090";
  /** 체스트샷 이후 산출물이 있는 노드 */
  const sheetNode: "3090" | "5090" = on3090 ? "3090" : "5090";
  const imagePreviewUrl = (filename: string) => buildComfyImagePreviewUrl(filename, "image", sheetNode);

  const state: KpopMetaPipelineState = {
    runId,
    workflowId,
    concept,
    status: "running",
    currentStage: 1,
    dryRun,
    shots: [],
    artifacts: [],
    logs: [],
    startedAt,
    updatedAt: startedAt,
  };

  const pushLog = (stage: KpopMetaPipelineStage, level: "info" | "warn" | "error", message: string) => {
    const entry = { timestamp: Date.now(), stage, level, message };
    state.logs.push(entry);
    emit({ type: "log", runId, ...entry });
    savePipelineState(state);
  };

  const stageTitleMap: Record<KpopMetaPipelineStage, string> = {
    1: "Suno 음원·가사·BPM 생성",
    2: "디렉터 스토리보드 & 5초 샷 리스트 설계",
    3:
      imageNode === "3090"
        ? `3090 멤버 4-View 턴어라운드(${imageModel === "dev" ? "FLUX.1 dev" : "FLUX.2 klein"}) & 참조 키프레임(klein 편집) 생성`
        : imageNode === "hybrid"
          ? `3090 턴어라운드(${imageModel === "dev" ? "FLUX.1 dev" : "FLUX.2 klein"}) + 5090 체스트샷·참조 키프레임(H3 Image) 생성`
          : "5090-Comfy 멤버 4-View 턴어라운드(Flux) & 참조 키프레임(H3 Image) 순차 생성",
    4: "5090-Comfy-MiniMax I2V & 비전 Critic 검수 루프",
    5: "최종 BGM 합성 MV 완성 (concat_videos)",
  };

  /**
   * 5090 미디어 생성: direct_runner.py로 MCP 함수를 결정적으로 직접 호출하고,
   * 실패 시에만 LLM 경유 MCP 호출로 폴백한다.
   * (LLM 경유 단독 실행 시 모델이 도구를 호출하지 않고 텍스트만 반환해 filename 누락으로 실패하는 문제 방지)
   */
  const generateMedia = async (opts: {
    stage: KpopMetaPipelineStage;
    label: string;
    taskType: "flux" | "keyframe_ref" | "video" | "concat" | "image3090" | "edit3090";
    directParams: Record<string, unknown>;
    llmSystem: string;
    llmUser: string;
    timeoutMs?: number;
    maxTokens?: number;
  }): Promise<{ filename: string; previewUrl?: string; localWindowsPath?: string }> => {
    const timeoutMs = opts.timeoutMs ?? HEAVY_MEDIA_TIMEOUT_MS;
    let directError = "";
    try {
      const parsed = await runDirectComfyTask(opts.taskType, opts.directParams, { signal, timeoutMs });
      const media = extractFirstMediaFromDirectResult(parsed);
      if (media.filename && sanitizeMediaFilename(media.filename)) {
        return media;
      }
      directError = `결과에 filename 없음: ${JSON.stringify(parsed).slice(0, 200)}`;
    } catch (err: any) {
      if (isAbortError(err) || signal?.aborted) throw createAbortError();
      directError = err?.message || String(err);
    }

    pushLog(opts.stage, "warn", `${opts.label} direct_runner 실패 → LLM 경유 MCP 폴백: ${directError.slice(0, 240)}`);

    const raw = await callHermesJsonOrText({
      model: directorModel,
      messages: [
        { role: "system", content: opts.llmSystem },
        { role: "user", content: opts.llmUser },
      ],
      apiKey,
      signal,
      timeoutMs,
      maxTokens: opts.maxTokens ?? 700,
    });
    const json = extractJsonObject<Record<string, any>>(raw);
    const media = json ? extractFirstMediaFromDirectResult(json) : { filename: "" };
    if (!media.filename || !sanitizeMediaFilename(media.filename)) {
      throw new Error(
        `${opts.label} filename을 받지 못했습니다. (direct: ${directError.slice(0, 160)} / LLM 응답: ${raw.slice(0, 160)})`
      );
    }
    return media;
  };

  // ---------------------------------------------------------------------------
  // Suno 공식 MCP 연동: LLM은 도구 1개 중계만, 순서·폴링·검증은 여기서 결정적으로 수행
  // ---------------------------------------------------------------------------
  const suno = (tool: string, args: Record<string, unknown>, maxTokens?: number) =>
    callSunoTool(
      (messages, tokens) =>
        callHermesJsonOrText({
          model: directorModel,
          messages,
          apiKey,
          signal,
          timeoutMs: SUNO_RELAY_TIMEOUT_MS,
          maxTokens: tokens,
          temperature: 0,
        }),
      (raw) => extractJsonObject<Record<string, any>>(raw),
      tool,
      args,
      maxTokens
    );

  /** status가 processing을 벗어날 때까지 폴링. unavailable/중계 실패는 null (타이밍 정보는 필수가 아님) */
  const pollSunoUntilSettled = async (
    tool: "audio-lyrics-alignment" | "audio-analysis",
    clipId: string,
    maxCalls: number,
    intervalMs: number
  ): Promise<Record<string, any> | null> => {
    for (let i = 1; i <= maxCalls; i++) {
      throwIfAborted(signal);
      let res: Record<string, any>;
      try {
        res = await suno(tool, { id: clipId }, 8000);
      } catch (err: any) {
        if (isAbortError(err) || signal?.aborted) throw createAbortError();
        pushLog(1, "warn", `Suno ${tool} 조회 실패: ${(err?.message || String(err)).slice(0, 200)}`);
        return null;
      }
      const status = readStatus(res);
      if (status === "unavailable") return null;
      if (status !== "processing") return res;
      if (i < maxCalls) await sleepWithSignal(intervalMs, signal);
    }
    pushLog(1, "warn", `Suno ${tool}가 제한 시간 내에 준비되지 않았습니다.`);
    return null;
  };

  /**
   * 생성 결과가 불명확할 때(세션 만료 등) 라이브러리에서 같은 제목의 최근 곡을 찾는다.
   * library-search는 "완성된" 곡만 나오므로 생성 중일 수 있는 시간을 고려해 몇 차례 재조회한다.
   */
  const findRecentSunoClipsByTitle = async (title: string): Promise<string[]> => {
    const wanted = title.trim().toLowerCase();
    for (let i = 1; i <= 4; i++) {
      throwIfAborted(signal);
      try {
        const res = await suno("library-search", { query: title, limit: 5 }, 3000);
        const items = deepFind(res, ["items", "clips", "data", "results"]);
        if (Array.isArray(items)) {
          const ids = items
            .filter((it: any) => String(it?.title ?? "").trim().toLowerCase() === wanted)
            .map((it: any) => it?.id)
            .filter(isSunoClipId);
          if (ids.length) return ids;
        }
      } catch (err: any) {
        if (isAbortError(err) || signal?.aborted) throw createAbortError();
        pushLog(1, "warn", `Suno 라이브러리 검색 실패: ${(err?.message || String(err)).slice(0, 160)}`);
      }
      if (i < 4) await sleepWithSignal(30000, signal);
    }
    return [];
  };

  /**
   * 작사된 musicTrack으로 Suno 곡을 만들고, 원곡 다운로드 → 가사 정렬·비트 분석 → MV 구간 BGM 컷까지 수행.
   * 실패 시 throw (호출부가 allowNoBgm에 따라 중단/폴백 결정).
   */
  const produceSunoTrack = async (track: KpopMusicTrack, existingClipId?: string): Promise<void> => {
    // 1) 곡 생성 (커스텀 모드: 가사·스타일·제목 지정) — 기존 곡 재사용 시 생략
    let clipIds: string[] = existingClipId ? [existingClipId] : [];
    if (!existingClipId) try {
      const created = await suno("audio-create", { lyrics: track.lyrics, style: track.styleTags, title: track.title });
      clipIds = extractClipIds(created);
      if (!clipIds.length) {
        throw new Error(`audio-create가 clip id를 반환하지 않았습니다: ${JSON.stringify(created).slice(0, 200)}`);
      }
    } catch (err: any) {
      if (isAbortError(err) || signal?.aborted) throw createAbortError();
      const message = err?.message || String(err);
      // 곡이 이미 만들어졌을 수 있는 실패(세션 만료로 결과 불명, 중계 응답이 JSON이 아님 등)는
      // 재생성(크레딧 이중 소모) 대신 라이브러리에서 같은 제목의 곡을 찾아 이어받는다.
      // 호출 자체가 나가지 않은 게 확실한 경우(도구 이름 오류·서버 미연결·인증 필요)만 바로 실패 처리.
      // (7차 Live: audio_create는 성공했지만 중계 LLM이 후속 호출을 하다 401로 끊겨 JSON 대신 안내문을 반환)
      if (/not a known tool name|not connected|no suno mcp|unauthori[sz]ed|oauth/i.test(message) && !/may or may not|unknown/i.test(message)) {
        throw err;
      }
      pushLog(1, "warn", `audio-create 결과 불명 — 중복 생성을 피하려고 Suno 라이브러리에서 "${track.title}" 검색`);
      clipIds = await findRecentSunoClipsByTitle(track.title);
      if (!clipIds.length) throw err;
      pushLog(1, "info", `라이브러리에서 이미 생성된 곡을 찾았습니다: ${clipIds[0]}`);
    }
    const clipId = clipIds[0];
    track.sunoClipId = clipId;
    pushLog(
      1,
      "info",
      existingClipId
        ? `기존 Suno 곡 재사용: clip ${clipId} (audio-create 생략)`
        : `Suno 곡 생성 요청 완료: clip ${clipId}${clipIds.length > 1 ? ` (후보 ${clipIds.length}곡 중 첫 곡 사용)` : ""}`
    );

    // 2) 완성까지 대기
    let waited: Record<string, any> | null = null;
    for (let i = 1; i <= SUNO_WAIT_MAX_CALLS; i++) {
      throwIfAborted(signal);
      const res = await suno("audio-wait", { id: clipId, until: "complete" });
      const status = readStatus(res);
      if (status === "complete") {
        waited = res;
        break;
      }
      if (status === "error" || status === "failed") {
        throw new Error(`Suno 곡 생성 오류: ${JSON.stringify(deepFind(res, ["error", "reason"]) ?? res).slice(0, 200)}`);
      }
      pushLog(1, "info", `Suno 곡 완성 대기 중 (${status || "pending"}, ${i}/${SUNO_WAIT_MAX_CALLS})`);
    }
    if (!waited) throw new Error("Suno 곡 생성이 제한 시간 내에 완료되지 않았습니다.");
    const songDurationSec = Number(deepFind(waited, ["duration", "duration_s"])) || undefined;
    const songUrl = deepFind(waited, ["song_url"]);
    track.audioUrl = typeof songUrl === "string" ? songUrl : undefined;
    if (songDurationSec) track.durationSec = Math.round(songDurationSec);

    // 3) 실제 오디오 파일 다운로드 URL (크레딧 필요 시 자동 승인 — 사용자 지시)
    let downloadUrl: string | undefined;
    let confirm = false;
    for (let i = 1; i <= 5 && !downloadUrl; i++) {
      throwIfAborted(signal);
      const res = await suno("audio-download", confirm ? { id: clipId, format: "mp3", confirm: true } : { id: clipId, format: "mp3" });
      const text = JSON.stringify(res);
      if (/requires_credit/i.test(text) && !confirm) {
        confirm = true;
        pushLog(1, "info", "Suno 다운로드 크레딧 필요 → 자동 승인(confirm: true)");
        continue;
      }
      const url = deepFind(res, ["url", "download_url"]);
      if (typeof url === "string" && /^https?:\/\//i.test(url)) {
        downloadUrl = url;
        break;
      }
      if (readStatus(res) === "processing") continue;
      throw new Error(`audio-download 실패: ${text.slice(0, 250)}`);
    }
    if (!downloadUrl) throw new Error("Suno 다운로드 URL을 받지 못했습니다.");

    const staged = await stageMusicAudioOnBNode(runId, downloadUrl);
    if (!staged) {
      throw new Error("Suno 다운로드 URL에서 유효한 오디오 파일을 받지 못했습니다 (B-Node 저장 실패/오디오가 아닌 응답).");
    }
    track.fullAudioFilename = staged;
    pushLog(1, "info", `Suno 원곡 B-Node 저장 완료: ${staged}`);

    // 4) 단어별 가사 정렬 + 비트/섹션 분석 (병렬)
    pushLog(1, "info", "Suno 가사 정렬·비트 분석 조회 중 (새 곡은 정렬에 수 분 걸릴 수 있음)");
    const [alignRes, analysisRes] = await Promise.all([
      pollSunoUntilSettled("audio-lyrics-alignment", clipId, 24, 30000),
      pollSunoUntilSettled("audio-analysis", clipId, 10, 15000),
    ]);
    const words = alignRes ? parseAlignedWords(alignRes) : [];
    const analysis = analysisRes ? parseAnalysis(analysisRes) : undefined;
    if (analysis?.bpm) track.bpm = Math.round(analysis.bpm);
    track.timeSignature = analysis?.timeSignature;
    track.musicalKey = analysis?.key;
    const missing = [
      words.length ? "" : "가사 정렬(단어별 타이밍)",
      analysis?.beats.length ? "" : "비트 분석",
    ].filter(Boolean);
    track.timingWarning = missing.length ? `${missing.join(", ")}을(를) 받지 못함` : undefined;
    if (track.timingWarning) {
      pushLog(1, "warn", `Suno 타이밍 일부 누락: ${track.timingWarning} — 해당 정보 없이 진행`);
    }

    // 5) MV 시작 지점(첫 보컬 직전 다운비트) 선택 → 샷별 실제 가사/다운비트 계산 → BGM 구간 컷
    const totalShotSec = shotCount * 5;
    const songStartSec = chooseSongStartSec({ words, analysis, totalShotSec, songDurationSec });
    track.songStartSec = songStartSec;
    track.shotTimings = computeShotTimings({
      shotCount,
      shotDurationSec: 5,
      songStartSec,
      words,
      analysis,
      lyrics: track.lyrics,
    });

    const cut = await cutBgmOnBNode(staged, songStartSec, totalShotSec + 1);
    if (!cut) throw new Error("MV 구간 BGM 잘라내기(B-Node ffmpeg)에 실패했습니다.");
    track.audioFilename = cut;
    pushLog(
      1,
      "info",
      `MV 구간 확정: 곡 ${songStartSec}초부터 ${totalShotSec}초 (BPM ${track.bpm}${
        track.timeSignature ? `, ${track.timeSignature}` : ""
      }${track.musicalKey ? `, ${track.musicalKey}` : ""}) → ${cut}`
    );
  };

  const startStage = (stage: KpopMetaPipelineStage) => {
    state.currentStage = stage;
    emit({ type: "stage_start", runId, stage, title: stageTitleMap[stage], timestamp: Date.now() });
    pushLog(stage, "info", `[Stage ${stage}/5] ${stageTitleMap[stage]} 시작`);
    if (stage === 1) {
      pushLog(
        1,
        ignoredModels.length ? "warn" : "info",
        `LLM 모델 고정: ${MV_PIPELINE_MODEL}${ignoredModels.length ? ` (요청 모델 ${ignoredModels.join(", ")} 무시)` : ""}`
      );
    }
  };

  emit({
    type: "pipeline_start",
    runId,
    concept,
    dryRun,
    totalStages: 5,
    timestamp: startedAt,
  });
  savePipelineState(state);

  try {
    throwIfAborted(signal);

    // =========================================================================
    // Stage 1: Suno MCP 음악 · 가사 · BPM 생성
    // =========================================================================
    startStage(1);
    let musicTrack: KpopMusicTrack;

    if (dryRun) {
      musicTrack = {
        title: "NEON PULSE (Dry-Run)",
        styleTags: "K-Pop Girl Group, Synth-Pop, Upbeat Electro Dance, 126 BPM, Punchy 808 Bass",
        bpm: 126,
        durationSec: shotCount * 5,
        lyrics:
          "[Intro]\nLights up in Seoul tonight\n[Verse]\nNeon skyline under our heels, heartbeat syncs to the beat\n[Chorus]\nFeel the neon pulse, we own the midnight stage!\n[Bridge]\nHologram skies, zero gravity rise",
        audioFilename: "dryrun_kpop_neon_pulse.mp3",
        provider: "dry_run",
      };
    } else {
      // 1-0. Suno 연결 사전 점검 (크레딧 소모 없는 account-usage).
      // Suno OAuth 토큰이 만료되면 Hermes는 백그라운드에서 갱신하지 못하고 서버를 parked 상태로 둔다
      // (OAuthNonInteractiveError). 작사·곡 생성 전에 확인해 즉시 해결 방법을 안내한다.
      // 단, 토큰(15분)이 만료되기 직전에 Suno가 먼저 401을 주면 Hermes가 refresh 없이 parked로 빠졌다가
      // 300초 self-probe에서 refresh로 스스로 복구한다 (8차 Live 14:50→14:58). 그래서 인증/미등록 오류는
      // 최대 SUNO_PRECHECK_MAX_TRIES회(60초 간격) 기다린 뒤 판정한다.
      let sunoReady = false;
      const SUNO_PRECHECK_MAX_TRIES = 7;
      const recoverable = /not a known tool|not connected|unauthori[sz]ed|oauth|401|parked/i;
      for (let attempt = 1; attempt <= SUNO_PRECHECK_MAX_TRIES && !sunoReady; attempt++) try {
        await suno("account-usage", {}, 2500);
        sunoReady = true;
      } catch (err: any) {
        if (isAbortError(err) || signal?.aborted) throw createAbortError();
        const reason = err?.message || String(err);
        // 사전 점검은 "도구가 호출되어 응답이 왔는가"만 본다. 중계 LLM이 결과를 JSON 대신 문장으로
        // 요약해도(8차 Live: "Suno account usage: - Plan: …") 연결은 정상이다.
        if (err instanceof SunoRelayError && /JSON으로 받지 못했습니다/.test(reason) && !recoverable.test(reason)) {
          sunoReady = true;
          break;
        }
        if (recoverable.test(reason) && attempt < SUNO_PRECHECK_MAX_TRIES) {
          pushLog(
            1,
            "warn",
            `Suno MCP 일시 불가 (${attempt}/${SUNO_PRECHECK_MAX_TRIES}) — Hermes 자동 토큰 갱신 대기 후 재확인: ${reason.slice(0, 120)}`
          );
          await sleepWithSignal(60000, signal);
          continue;
        }
        const authHint = /not a known tool|not connected|no suno|unauthori[sz]ed|oauth|401|parked/i.test(reason)
          ? " Suno OAuth 인증이 만료됐을 가능성이 큽니다. 터미널에서 `hermes mcp login suno`로 브라우저 재인증 후 앱의 MCP 반영(게이트웨이 재시작)을 실행하세요."
          : "";
        if (!allowNoBgm) {
          throw new Error(`Stage 1 중단: Suno MCP에 연결할 수 없습니다 — ${reason.slice(0, 200)}.${authHint}`);
        }
        pushLog(1, "warn", `Suno MCP 연결 불가(${reason.slice(0, 160)}) — allowNoBgm: BGM 없이 진행.${authHint}`);
        break;
      }
      if (sunoReady) pushLog(1, "info", "Suno MCP 연결 확인 완료");

      const reuseClipParam = (params.sunoClipId || "").trim();
      const reuseTitle = (params.reuseSunoTitle || "").trim();
      if (reuseClipParam || reuseTitle) {
        // 1-r. 기존 Suno 곡 재사용 (크레딧 절약): 작사·audio-create 생략, 곡의 실제 메타로 트랙 구성.
        // 재사용 곡이 없으면 가사·타이밍의 근거가 없으므로 allowNoBgm과 무관하게 중단한다.
        if (!sunoReady) throw new Error("Stage 1 중단: 기존 Suno 곡 재사용을 요청했지만 Suno MCP에 연결할 수 없습니다.");
        let clipId = "";
        if (reuseClipParam) {
          if (!isSunoClipId(reuseClipParam)) throw new Error(`Stage 1 중단: sunoClipId 형식이 올바르지 않습니다: ${reuseClipParam}`);
          clipId = reuseClipParam;
        } else {
          pushLog(1, "info", `Suno 라이브러리에서 "${reuseTitle}" 검색 (재사용)`);
          const found = await findRecentSunoClipsByTitle(reuseTitle);
          if (!found.length) throw new Error(`Stage 1 중단: Suno 라이브러리에서 "${reuseTitle}" 곡을 찾지 못했습니다.`);
          clipId = found[0];
          if (found.length > 1) pushLog(1, "info", `"${reuseTitle}" 후보 ${found.length}곡 중 최신 곡 사용: ${clipId}`);
        }
        const meta = await suno("audio-retrieve", { id: clipId }, 3000);
        const metaTitle = coerceText(deepFind(meta, ["title"])).trim();
        const metaLyrics = coerceText(deepFind(meta, ["lyrics", "prompt"])).trim();
        const metaStyle = coerceText(deepFind(meta, ["tags", "style"])).trim();
        musicTrack = {
          title: (metaTitle || reuseTitle || "Suno Track").slice(0, 80),
          styleTags: metaStyle.slice(0, 200) || "K-pop dance pop",
          bpm: 124,
          durationSec: shotCount * 5,
          lyrics: metaLyrics,
          provider: "suno",
        };
        if (!metaLyrics) pushLog(1, "warn", "audio-retrieve 응답에서 가사를 찾지 못함 — 샷별 가사는 가사 정렬 결과만 사용");
        pushLog(1, "info", `기존 곡 메타 확보: "${musicTrack.title}" (${musicTrack.styleTags.slice(0, 80)})`);
        try {
          await produceSunoTrack(musicTrack, clipId);
        } catch (err: any) {
          if (isAbortError(err) || signal?.aborted) throw createAbortError();
          throw new Error(`Stage 1 중단: 기존 Suno 곡 처리 실패 — ${err?.message || String(err)}`);
        }
      } else {
        // 1-a. 작사 (도구 호출 없음): 실제 가사·Suno 스타일·제목
        const songSpecRaw = await callHermesJsonOrText({
          model: directorModel,
          messages: [
            {
              role: "system",
              content:
                "You are a K-POP songwriter. Do NOT call any tools. Write a complete original song and return ONLY valid JSON.",
            },
            {
              role: "user",
              content: [
                `MV 컨셉: ${concept}`,
                `이 컨셉의 20대 K-POP 걸그룹 타이틀곡(비트감 있는 댄스 팝) 가사 전문과 Suno 생성용 스타일을 작성하세요.`,
                `- lyrics: [Intro]/[Verse]/[Pre-Chorus]/[Chorus]/[Bridge] 섹션 태그 포함, 섹션당 2~4줄, 한국어 중심(영어 훅 허용)`,
                `- style: Suno용 영문 스타일 태그 한 줄 (장르, 악기, 보컬, 템포 bpm 포함, 200자 이내)`,
                `- title: 곡 제목`,
                `- bpm: 숫자`,
                `JSON 키: title, style, bpm, lyrics`,
              ].join("\n"),
            },
          ],
          apiKey,
          signal,
          timeoutMs: DEFAULT_HERMES_TIMEOUT_MS,
          maxTokens: 2000,
        });
        const songSpec = extractJsonObject<Record<string, unknown>>(songSpecRaw);
        const specLyrics = coerceText(songSpec?.lyrics);
        if (!songSpec || isPlaceholderText(specLyrics) || specLyrics.length < 40) {
          throw new Error("Stage 1 작사 실패: 실제 가사를 받지 못했습니다.");
        }
        const specStyle = songSpec.style ?? songSpec.styleTags;
        musicTrack = {
          title: isPlaceholderText(songSpec.title) ? "K-POP Neon Track" : coerceText(songSpec.title).slice(0, 80),
          styleTags: isPlaceholderText(specStyle)
            ? "K-pop girl group dance pop, punchy synth bass, bright female vocals, 124 bpm"
            : coerceText(specStyle).slice(0, 200),
          bpm: Number(songSpec.bpm) || 124,
          durationSec: shotCount * 5,
          lyrics: specLyrics,
          provider: "suno",
        };
        pushLog(1, "info", `작사 완료: "${musicTrack.title}" — Suno 곡 생성 요청`);

        // 1-b. Suno 곡 생성 → 원곡 다운로드 → 가사 정렬·비트 분석 → MV 구간 BGM
        try {
          if (!sunoReady) throw new Error("Suno MCP 연결 불가 (사전 점검 실패)");
          await produceSunoTrack(musicTrack);
        } catch (err: any) {
          if (isAbortError(err) || signal?.aborted) throw createAbortError();
          const reason = err?.message || String(err);
          if (!allowNoBgm) {
            throw new Error(
              `Stage 1 중단: Suno 음원을 확보하지 못했습니다 — ${reason}. BGM 없이 진행하려면 allowNoBgm 옵션을 켜세요.`
            );
          }
          musicTrack.audioFilename = undefined;
          musicTrack.shotTimings = undefined;
          // 실제 곡과 연결되지 않은 LLM 가사이므로 suno로 표기하지 않는다
          musicTrack.provider = "llm_lyrics_only";
          pushLog(
            1,
            "warn",
            `allowNoBgm: Suno 음원 확보 실패(${reason.slice(0, 200)}) — 가사는 실제 곡과 동기화되지 않았고, 최종 영상 사운드는 MiniMax 클립 오디오입니다.`
          );
        }
      }
    }

    state.musicTrack = musicTrack;
    emit({
      type: "stage_complete",
      runId,
      stage: 1,
      summary: `음원 "${musicTrack.title}" (${musicTrack.bpm} BPM, ${musicTrack.provider}) 준비 완료`,
      data: { musicTrack },
      timestamp: Date.now(),
    });
    pushLog(1, "info", `음원 생성 완료: ${musicTrack.title} (${musicTrack.bpm} BPM)`);

    throwIfAborted(signal);

    // =========================================================================
    // Stage 2: 총괄 디렉터 LLM 스토리보드 & 5초 샷 리스트 JSON 설계
    // =========================================================================
    startStage(2);

    let characterSheet: KpopCharacterSheetSpec;
    let shots: KpopShotSpec[];

    if (dryRun) {
      const sections = normalizeSections(shotCount);
      characterSheet = {
        groupName: "NOVA-4",
        concept,
        membersSummary:
          "4 young Korean female K-pop idols in their early 20s with distinct hairstyles (silver bob, long jet-black hair, rose-pink waves, sleek high ponytail) wearing coordinated iridescent cyber-futuristic stage outfits",
        members: ["silver bob", "long jet-black hair", "rose-pink waves", "sleek high ponytail"].map((hair, i) => ({
          name: ["Ari", "Bomi", "Chae", "Dana"][i],
          appearance: `Korean female K-pop idol in her early 20s, ${hair}, iridescent cyber-futuristic stage jacket and cargo pants`,
        })),
        visualStyle: "35mm anamorphic cinema, glossy neon cyberpop lighting, razor-sharp facial detail, 8k editorial photography",
        masterPrompt:
          "Full-body character turnaround sheet of 4 stylish 20s Korean female K-pop idols named NOVA-4, silver bob cut, long jet-black hair, rose-pink wavy hair, sleek high ponytail, wearing coordinated holographic metallic crop jackets and cargo skirts, studio neutral cyber lighting, ultra detailed faces, 35mm photography",
        aspectRatio,
      };
      shots = sections.map((section, idx) => ({
        shotId: `shot_${String(idx + 1).padStart(2, "0")}`,
        order: idx + 1,
        section,
        startSec: idx * 5,
        endSec: (idx + 1) * 5,
        durationSec: 5,
        lyricExcerpt: `${section} segment`,
        outfit: "Iridescent holographic stage jacket & metallic boots",
        background: idx % 2 === 0 ? "Rain-slicked Seoul neon rooftop helipad at night" : "Floating LED hologram prism stage",
        choreography: "Synchronized sharp arm waves and center formation step",
        cameraMovement: idx % 2 === 0 ? "Dynamic low-angle push-in tracking shot" : "Fast 180-degree orbital steadicam arc",
        keyframePrompt: `${characterSheet.membersSummary}, ${section} performance pose on ${idx % 2 === 0 ? "Seoul neon rooftop at night" : "hologram LED prism stage"
          }, dramatic magenta and cyan rim light, 35mm cinematic still`,
        visualPrompt: `The 4 Korean female idols performing synchronized ${section} choreography, ${idx % 2 === 0 ? "dynamic low-angle push-in" : "smooth orbital camera movement"
          }, neon particles, hair motion, crisp facial consistency`,
        audioPrompt: "Stage reverb and energetic dance footsteps",
        musicPrompt: `Synth-pop beat at ${musicTrack.bpm} BPM with a punchy bassline`,
        shotSize: idx % 2 === 0 ? ("wide" as const) : ("close-up" as const),
        memberNames: idx % 2 === 0 ? ["Ari", "Bomi", "Chae", "Dana"] : ["Chae"],
        visibleMembers: idx % 2 === 0 ? 4 : 1,
      }));
    } else {
      const sectionsHint = normalizeSections(shotCount).join(" -> ");
      const stage2Prompt = [
        `당신은 최상위 K-POP MV 총괄 디렉터입니다.`,
        `아래 Stage 1 음원·가사·BPM을 분석하여 마스터 캐릭터 시트 1건과 **정확히 ${shotCount}개의 5초 샷 리스트**를 JSON으로 설계하세요.`,
        ``,
        `- MV 컨셉: ${concept}`,
        `- 곡 제목: ${musicTrack.title} (${musicTrack.bpm} BPM, ${musicTrack.styleTags})`,
        `- 가사:\n${musicTrack.lyrics}`,
        musicTrack.shotTimings?.length
          ? [
              `- 실제 곡 타이밍 (Suno 가사 정렬·비트 분석 결과, MV는 곡 ${musicTrack.songStartSec ?? 0}초 지점부터 시작):`,
              formatShotTimingTable(musicTrack.shotTimings),
            ].join("\n")
          : `- 권장 구간 흐름: ${sectionsHint}`,
        `- 화면 비율: ${aspectRatio}`,
        ``,
        `규칙:`,
        `1. 모든 name, appearance, keyframePrompt, visualPrompt, audioPrompt, musicPrompt, visualStyle은 영문으로 작성하세요.`,
        `2. characterSheet.members에 멤버별 고정 외형을 정하세요. appearance에는 얼굴 인상, 헤어 색·스타일, 상의, 하의, 신발을 구체적으로 쓰고, 의상은 어깨부터 허리까지 덮는 무대 상의나 재킷과 긴 바지 또는 하이웨이스트 하의로 구성하세요. 멤버끼리 헤어 색이 서로 뚜렷이 달라야 합니다.`,
        `2-a. 샷 크기를 섞으세요. shotSize는 "wide" | "medium" | "close-up", memberNames는 화면에 보이는 멤버의 name 목록입니다. 인접 샷은 shotSize를 바꾸고, 최소 1개 샷은 1~2명만 보이는 medium 또는 close-up이어야 합니다. keyframePrompt는 멤버를 name으로만 부르고(헤어·의상은 멤버 참조 이미지가 결정하므로 다시 쓰지 않음), 구도를 shotSize와 일치시키며, 자세·시선·카메라 앵글은 그 샷 안무의 0초 상태를 그대로 그리세요. 0초 자세에서는 보이는 모든 멤버의 얼굴이 정면 또는 측면으로 드러나야 합니다(영상은 첫 프레임에 보이는 얼굴만 유지합니다). 등을 돌리는 동작은 0초 이후에 배치하세요.`,
        // 2026-12-03 13차: "Minji in front with Sua, Hana, Yuna in a diamond behind her"가 5자리로 읽혀 10/10 멤버 복제.
        // 15-1차 비교(같은 참조·시드 4개): 4자리 다이아몬드도 1/4, 끝에 인원 목록 추가 0/4, 한 줄로 나란히 3/4.
        // → 3명 이상은 시작 프레임을 앞뒤 깊이 없는 한 줄로 두고, 대형 변화는 visualPrompt의 동작으로 넘긴다.
        `2-a-2. 2명 이상 나오는 샷의 keyframePrompt는 멤버마다 자리를 정확히 하나씩 이름으로 지정하세요. 3명 이상이면 시작 프레임은 앞뒤 깊이 없이 한 줄로 나란히 세우고 "standing side by side in one straight row. From left to right: A, B, C, D" 형식으로 왼쪽부터 순서를 쓰세요. 다이아몬드·V·앞뒤로 겹친 대형은 시작 프레임에 쓰지 말고, 필요하면 visualPrompt에서 멤버들이 움직여 만드는 동작으로 쓰세요 — 깊이가 있는 시작 대형은 멤버가 복제되거나 사람이 늘어납니다. 2명이면 "A on the left, B on the right"처럼 쓰세요.`,
        `2-b. keyframePrompt는 정지 이미지 1장입니다. 곡의 섹션·가사·BPM·무드에 맞춰 배경 장소와 소품, 색 팔레트, 조명 방향, 렌즈·화각을 구체적으로 쓰세요. 원하는 상태만 긍정형으로 기술하세요.`,
        // 2026-12-03 14차 shot_02: medium 키프레임에서 줌아웃해 전신이 드러나자 화면 밖이던 하의를 I2V가 지어내 두 멤버의 바지가 뒤바뀜.
        `2-c-2. 카메라 이동은 keyframePrompt(첫 프레임)에 이미 보이는 신체·의상 범위 안에서만 쓰세요. 첫 프레임에 없는 부위(예: medium·close-up 샷의 다리·하의·신발)가 새로 드러나는 줌아웃, 뒤로 물러나기, 크레인 업, 틸트 다운은 쓰지 말고 푸시인, 좌우 아크, 패닝처럼 프레이밍이 같거나 좁아지는 이동을 쓰세요. 전신이 보여야 하는 동작이면 shotSize를 wide로 하고 keyframePrompt부터 머리부터 신발까지 전신을 담으세요.`,
        `2-c. visualPrompt는 MiniMax H3 I2V 서술입니다. 시작 화면에 이미 보이는 외형은 다시 길게 묘사하지 말고 "첫 프레임 상태 → 동작 시작 → 연속 전개 → 마무리" 순서의 자연스러운 영문 문장으로 쓰세요. 안무는 신체 부위와 방향이 보이는 구체적 동작으로 쓰세요. 의상·장신구·소품은 members의 appearance와 keyframePrompt에 이미 있는 것만 언급하세요(예: appearance에 장갑이 없으면 손은 bare fingers로 표현).`,
        `2-d. 카메라는 문장 속에 "동작 + 폭 + 속도"로 쓰세요. 동작: pushes in, pulls out, zooms in/out, pans left/right, trucks left/right, tilts up/down, pedestals up/down, arc shot, tracking shot, static shot, shakes, rolls. 폭: "with small amplitude" | "with large amplitude". 속도: "at slow speed" | "at fast speed". 예: "The camera pushes in with large amplitude at fast speed toward her face." 대괄호 카메라 명령은 쓰지 마세요.`,
        `2-e. 컷 전환은 필요할 때만 샷당 최대 1회, "[Shot 2] At 00:02.500, the camera cuts to ..." 형식(MM:SS.mmm, 5초 이내)으로 쓰세요. "[Shot 1]" 표기와 H3 필드 이름은 쓰지 마세요 (시스템이 조립합니다).`,
        musicTrack.shotTimings?.length
          ? `3. 각 샷은 정확히 5초이며 위 "실제 곡 타이밍"의 구간과 1:1로 대응합니다. 각 샷의 lyricExcerpt는 해당 구간 가사를 그대로 쓰고, 안무 포인트와 카메라 컷·무빙 전환을 표시된 다운비트(샷 기준 초)에 맞추세요. 섹션이 바뀌는 지점에서 장면을 전환하세요.`
          : `3. 각 샷은 정확히 5초 단위(0~5, 5~10 ...)입니다.`,
        `4. 아래 JSON 스키마만 출력하세요:`,
        `\`\`\`json`,
        `{`,
        `  "characterSheet": {`,
        `    "groupName": "그룹명",`,
        `    "concept": "${concept}",`,
        `    "members": [{ "name": "멤버 영문 이름", "appearance": "멤버의 고정 얼굴·헤어·상의·하의·신발 영문 묘사" }],`,
        `    "visualStyle": "카메라/조명/질감 영문 스타일",`,
        `    "aspectRatio": "${aspectRatio}"`,
        `  },`,
        `  "shots": [`,
        `    {`,
        `      "shotId": "shot_01",`,
        `      "order": 1,`,
        `      "section": "Intro",`,
        `      "startSec": 0,`,
        `      "endSec": 5,`,
        `      "durationSec": 5,`,
        `      "lyricExcerpt": "해당 구간 가사",`,
        `      "outfit": "의상",`,
        `      "background": "배경",`,
        `      "choreography": "안무 동작",`,
        `      "cameraMovement": "카메라 무빙",`,
        `      "keyframePrompt": "키프레임 장면·구도·자세·조명 영문 묘사",`,
        `      "shotSize": "wide | medium | close-up",`,
        `      "memberNames": ["멤버 영문 이름"],`,
        `      "visualPrompt": "첫 프레임부터 전개되는 동작·카메라 영문 서술",`,
        `      "audioPrompt": "환경음·동작음 영문 1~3문장",`,
        `      "musicPrompt": "배경음악 악기·템포·리듬 영문 1~2문장"`,
        `    }`,
        `  ]`,
        `}`,
        `\`\`\``,
      ].join("\n");

      const MAX_STAGE2_ATTEMPTS = 3;
      let parsedStage2: Stage2Payload | null = null;
      let lastProblem = "";
      for (let parseAttempt = 1; parseAttempt <= MAX_STAGE2_ATTEMPTS; parseAttempt++) {
        let raw: string;
        try {
          raw = await callHermesJsonOrText({
            model: directorModel,
            messages: [
              {
                role: "system",
                content:
                  "You are a world-class K-POP MV Creative Director. Do NOT call any tools (no terminal, file, search or MCP tools) — answer directly. Output ONLY valid JSON matching the exact schema with detailed English visual/audio prompts. The schema values are descriptions — replace EVERY one with real content; never copy them.",
              },
              {
                role: "user",
                content:
                  parseAttempt === 1
                    ? stage2Prompt
                    : `${stage2Prompt}\n\n[주의] 이전 응답이 거부되었습니다: ${lastProblem}\n스키마 설명 문구를 그대로 쓰지 말고, 정확히 ${shotCount}개의 샷 전체를 실제 영문 프롬프트로 채운 유효한 JSON 객체만 반환하세요.`,
              },
            ],
            apiKey,
            signal,
            timeoutMs: STAGE2_DIRECTOR_TIMEOUT_MS,
            maxTokens: 3200 + shotCount * 600,
          });
        } catch (err: any) {
          if (isAbortError(err) || signal?.aborted) throw createAbortError();
          const message = err?.message || String(err);
          // 시간 초과·일시적 HTTP 오류는 재시도 1회로 소비 (그 외 오류는 그대로 실패)
          if (!/시간 초과|HTTP 5\d\d|빈 응답/.test(message)) throw err;
          lastProblem = message;
          pushLog(2, "warn", `디렉터 호출 실패 (${parseAttempt}/${MAX_STAGE2_ATTEMPTS}): ${message.slice(0, 160)}`);
          continue;
        }
        const candidate = extractJsonObject<Stage2Payload>(raw);
        const problem = validateStage2Payload(candidate, shotCount, inferMemberCount(concept));
        if (!problem) {
          parsedStage2 = candidate;
          break;
        }
        lastProblem = problem;
        pushLog(2, "warn", `스토리보드 응답 거부 (${parseAttempt}/${MAX_STAGE2_ATTEMPTS}): ${problem}`);
      }

      if (!parsedStage2 || !parsedStage2.characterSheet || !parsedStage2.shots?.length) {
        throw new Error(`Stage 2 디렉터 스토리보드 JSON 설계에 실패했습니다. (${lastProblem})`);
      }

      const members = parseMembers(parsedStage2.characterSheet.members);
      characterSheet = {
        groupName: isStage2SchemaPlaceholder(parsedStage2.characterSheet.groupName)
          ? "NOVA-4"
          : coerceText(parsedStage2.characterSheet.groupName),
        concept,
        members,
        membersSummary: members.map((m) => `${m.name}: ${m.appearance}`).join(" / "),
        visualStyle: coerceText(parsedStage2.characterSheet.visualStyle) || "35mm cinematic K-pop MV lighting",
        masterPrompt: members.map(buildMemberReferencePrompt).join("\n"),
        aspectRatio,
      };

      const defaultSections = normalizeSections(shotCount);
      shots = parsedStage2.shots.slice(0, shotCount).map((s, idx) => ({
        shotId: coerceText(s.shotId) || `shot_${String(idx + 1).padStart(2, "0")}`,
        order: idx + 1,
        section: (s.section as KpopSongSection) || defaultSections[idx],
        startSec: typeof s.startSec === "number" ? s.startSec : idx * 5,
        endSec: typeof s.endSec === "number" ? s.endSec : (idx + 1) * 5,
        durationSec: 5,
        // 실제 곡 타이밍이 있으면 디렉터 응답 대신 Suno 정렬 결과(해당 구간에 실제로 불리는 가사)를 쓴다
        lyricExcerpt: musicTrack.shotTimings?.[idx]
          ? musicTrack.shotTimings[idx].lyricExcerpt
          : coerceText(s.lyricExcerpt) || "",
        outfit: coerceText(s.outfit) || "Cyberpop stage outfit",
        background: coerceText(s.background) || "Neon Seoul rooftop stage",
        choreography: coerceText(s.choreography) || "Synchronized K-pop dance move",
        cameraMovement: coerceText(s.cameraMovement) || "Dynamic tracking shot",
        keyframePrompt: coerceText(s.keyframePrompt),
        visualPrompt: coerceText(s.visualPrompt) || "Dynamic K-pop idol dance motion with neon stage lights",
        audioPrompt: coerceText(s.audioPrompt) || "Stage ambience and dance footsteps",
        musicPrompt: coerceText(s.musicPrompt) || `Upbeat K-pop beat at ${musicTrack.bpm} BPM`,
        shotSize: normalizeShotSize(s.shotSize),
        memberNames: matchMemberNames(s.memberNames, members),
        visibleMembers: matchMemberNames(s.memberNames, members).length,
      }));
    }

    state.characterSheet = characterSheet;
    state.shots = shots;
    state.artifacts = shots.map((s) => ({
      shotId: s.shotId,
      order: s.order,
      section: s.section,
      status: "pending",
      attempts: 0,
    }));

    emit({
      type: "stage_complete",
      runId,
      stage: 2,
      summary: `캐릭터 시트("${characterSheet.groupName}") 및 5초 샷 ${shots.length}개 설계 완료`,
      data: { characterSheet, shotCount: shots.length },
      timestamp: Date.now(),
    });
    pushLog(2, "info", `스토리보드 확정: ${characterSheet.groupName}, 총 ${shots.length}개 샷`);

    throwIfAborted(signal);

    // =========================================================================
    // Stage 3: 멤버 4-View 턴어라운드 → 캐릭터 시트 격자 합성 → 샷별 참조 키프레임
    //   imageNode=hybrid(기본): 3090 klein 턴어라운드 → B-Node 복사 → 5090 H3 체스트샷·참조 키프레임
    //   imageNode=3090      : FLUX.2 klein/FLUX.1 dev 턴어라운드 + klein 다중 참조 편집 (A-Node, 로컬 합성)
    //                          → 5090은 그동안 ComfyUI 전환을 병렬로 끝내고 Stage 4 I2V만 맡는다
    //   imageNode=5090      : FLUX.1 dev 턴어라운드 + MiniMax-H3 Image 참조 키프레임 (기존 경로)
    // =========================================================================
    startStage(3);

    // 턴어라운드가 3090이면 5090 ComfyUI 전환을 백그라운드로 시작해 둔다.
    // hybrid는 첫 체스트샷(5090 H3) 직전에, 3090 모드는 Stage 4 직전에 기다린다.
    let comfyReady: Promise<Error | null> = Promise.resolve(null);
    let comfyChecked = false;
    const waitFor5090Comfy = async (stage: 3 | 4) => {
      if (dryRun || comfyChecked) return;
      const switchErr = await comfyReady;
      if (switchErr) {
        pushLog(stage, "warn", `5090 ComfyUI 병렬 전환 실패 — 다시 시도: ${switchErr.message.slice(0, 160)}`);
        await ensure5090Mode("comfy", 90000);
      }
      comfyChecked = true;
      pushLog(stage, "info", "5090 ComfyUI 준비 완료");
    };
    if (!dryRun) {
      if (turnaroundOn3090) {
        pushLog(
          3,
          "info",
          on3090
            ? `이미지는 3090 이미지 스튜디오(${imageModel === "dev" ? "FLUX.1 dev" : "FLUX.2 klein 4B"} + klein 참조 편집)에서 생성 — 5090 ComfyUI 전환은 병렬 진행`
            : `턴어라운드는 3090(${imageModel === "dev" ? "FLUX.1 dev" : "FLUX.2 klein 4B"}), 체스트샷·키프레임은 5090 H3 — 5090 ComfyUI 전환은 병렬 진행`
        );
        comfyReady = ensure5090Mode("comfy", 90000).then(
          () => null,
          (err) => (err instanceof Error ? err : new Error(String(err)))
        );
      } else {
        pushLog(3, "info", "5090 B-Node를 ComfyUI 모드로 전환 확인 중...");
        await ensure5090Mode("comfy", 90000);
        pushLog(3, "info", "5090 ComfyUI 활성 상태 확인 완료 — 순차 이미지 큐 시작");
      }
    }

    const members = characterSheet.members || [];
    if (dryRun) {
      characterSheet.imageFilename = "dryrun_character_sheet.png";
      characterSheet.previewUrl = imagePreviewUrl("dryrun_character_sheet.png");
    } else {
      for (const member of members) {
        throwIfAborted(signal);
        const prompt = buildMemberReferencePrompt(member);
        const turnaroundSteps = turnaroundOn3090 && imageModel === "klein4b" ? 4 : 28;
        const ref = await generateMedia({
          stage: 3,
          label: `Stage 3 멤버 턴어라운드 [${member.name}]`,
          taskType: turnaroundOn3090 ? "image3090" : "flux",
          directParams: turnaroundOn3090
            ? { prompt, model: imageModel, aspect_ratio: "16:9", steps: turnaroundSteps, seed: MEMBER_TURNAROUND_SEED }
            : { prompt, aspect_ratio: "16:9", steps: 28, seed: MEMBER_TURNAROUND_SEED },
          llmSystem: turnaroundOn3090
            ? "Call mcp__zenos-comfy-3090__generate_image_flux once for this member turnaround reference sheet. NEVER call read_image/read_file on images. Return ONLY JSON with filename and preview_url."
            : "Call mcp__zenos-comfy__generate_image_flux once for this member turnaround reference sheet. NEVER call read_image/read_file on images. Return ONLY JSON with filename and preview_url.",
          llmUser: [
            turnaroundOn3090
              ? `\`mcp__zenos-comfy-3090__generate_image_flux\` 도구를 호출해 멤버 4-View 턴어라운드 참조 이미지를 생성하세요.`
              : `\`mcp__zenos-comfy__generate_image_flux\` 도구를 호출해 멤버 4-View 턴어라운드 참조 이미지를 생성하세요.`,
            `- prompt: ${prompt}`,
            ...(turnaroundOn3090 ? [`- model: ${imageModel}`] : []),
            `- aspect_ratio: 16:9`,
            `- steps: ${turnaroundSteps}`,
            `- seed: ${MEMBER_TURNAROUND_SEED}`,
            `응답 JSON: {"filename": "...", "preview_url": "..."}`,
          ].join("\n"),
        });
        member.imageFilename = ref.filename;
        pushLog(3, "info", `멤버 턴어라운드 완료: ${member.name} → ${ref.filename}`);

        if (imageNode === "hybrid") {
          // 이후 단계(5090 H3·B-Node 합성·검수)가 B-Node 파일을 쓰므로 3090 턴어라운드를 B-Node로 복사한다
          if (!(await copyANodeImageToBNode(ref.filename))) {
            throw new Error(`3090 턴어라운드를 B-Node로 복사하지 못했습니다: ${ref.filename}`);
          }
          await waitFor5090Comfy(3);
        }

        // 체스트샷은 턴어라운드를 참조해 생성한다 (잘라 붙이는 합성 없음). 실패해도 턴어라운드만으로 진행한다.
        try {
          const chestParsed = on3090
            ? await runDirectComfyTask(
                "edit3090",
                {
                  prompt: toKleinReferencePrompt(MEMBER_CHEST_PROMPT),
                  reference_images: [ref.filename],
                  aspect_ratio: "9:16",
                  seed: -1,
                },
                { signal }
              )
            : await runDirectComfyTask(
                "keyframe_ref",
                { prompt: MEMBER_CHEST_PROMPT, reference_images: [ref.filename], aspect_ratio: "9:16", seed: -1 },
                { signal }
              );
          const chest = extractFirstMediaFromDirectResult(chestParsed);
          if (!chest.filename || !sanitizeMediaFilename(chest.filename)) throw new Error("체스트샷 결과에 filename이 없습니다");
          member.chestFilename = chest.filename;
          const fiveView = await buildMemberFiveViewOnBNode(
            chest.filename,
            ref.filename,
            `${runId}_${member.name.replace(/[^a-zA-Z0-9_-]/g, "") || "member"}_5view.png`,
            sheetNode
          );
          member.fiveViewFilename = fiveView;
          pushLog(3, "info", `멤버 체스트샷·5-View 완료: ${member.name} → ${chest.filename}${fiveView ? ` / ${fiveView}` : " (5-View 배치 실패)"}`);
        } catch (err) {
          if (signal?.aborted) throw err;
          pushLog(3, "warn", `${member.name} 체스트샷 생성 실패 — 턴어라운드만 참조로 씁니다: ${(err as Error).message.slice(0, 200)}`);
        }
      }

      const refFiles = members.map((m) => m.fiveViewFilename || m.imageFilename || "");
      const composed = await composeCharacterSheetOnBNode(refFiles, `${runId}_sheet.png`, sheetNode);
      if (!composed) {
        pushLog(3, "warn", "캐릭터 시트 합성에 실패해 첫 멤버 참조를 대표 이미지로 씁니다.");
      }
      characterSheet.imageFilename = composed || refFiles[0];
      characterSheet.previewUrl = imagePreviewUrl(characterSheet.imageFilename);
    }
    pushLog(3, "info", `마스터 캐릭터 시트 완료: ${characterSheet.imageFilename}`);

    const memberCount = members.length || undefined;
    pushLog(
      3,
      "info",
      `샷 구성 (그룹 ${memberCount ?? "?"}명): ${shots
        .map((s) => `${s.shotId} ${s.shotSize ?? "?"} [${s.memberNames?.join(", ") ?? "?"}]`)
        .join(", ")}`
    );

    /**
     * 샷 키프레임 생성 (Stage 3 최초 생성 + Stage 4 시작 프레임 문제 REVISE 시 새 시드로 재생성에 공용).
     * 샷에 나오는 멤버의 참조 이미지만 입력한다. 참조 없는 T2I 폴백은 일관성을 조용히 잃으므로 두지 않는다.
     * 1~2인 샷은 멤버별 [체스트샷, 턴어라운드], 3인 이상은 턴어라운드만 넣는다.
     * 생성할 때마다 검수 게이트(인원 수·멤버별 1회)를 거치고, 실패하면 새 시드로 최대 KEYFRAME_QC_MAX_TRIES 번 만든다.
     */
    const generateKeyframe = async (shot: KpopShotSpec, extraPrompt?: string, logStage: 3 | 4 = 3) => {
      // 참조(<Picture N>) 순서를 장면 속 왼쪽→오른쪽 순서(keyframePrompt에 이름이 처음 나오는 순서)에 맞춘다.
      // 2026-12-03 15-2차 shot_02 비교(시드 4개): 멤버 목록 순서 2/4(같은 멤버 복제 2건) → 좌우 순서 3/4(복제 0건).
      const visible = orderMembersByScene(
        members.filter((m) => shot.memberNames?.includes(m.name)),
        shot.keyframePrompt
      );
      if (!visible.length || visible.some((m) => !m.imageFilename)) {
        throw new Error(`${shot.shotId} 키프레임: 참조할 멤버 이미지가 없습니다.`);
      }
      let { refs, withChest } = selectKeyframeReferences(visible);
      // klein 편집은 참조 최대 4장 (3090 VRAM). 넘치면 체스트샷을 빼고 턴어라운드만 쓴다.
      if (on3090 && refs.length > 4) {
        refs = visible.map((m) => m.imageFilename as string).slice(0, 4);
        withChest = false;
        if (visible.length > 4) {
          pushLog(logStage, "warn", `[${shot.shotId}] 멤버 ${visible.length}명 중 앞 4명만 참조로 넣습니다 (klein 참조 4장 제한).`);
        }
      }
      const h3Prompt = buildReferenceKeyframePrompt(shot, visible, extraPrompt, withChest);
      const prompt = on3090 ? toKleinReferencePrompt(h3Prompt) : h3Prompt;

      let last: ReturnType<typeof extractFirstMediaFromDirectResult> | undefined;
      for (let attempt = 1; attempt <= KEYFRAME_QC_MAX_TRIES; attempt++) {
        throwIfAborted(signal);
        const parsed = await runDirectComfyTask(
          on3090 ? "edit3090" : "keyframe_ref",
          { prompt, reference_images: refs, aspect_ratio: aspectRatio, seed: -1 },
          { signal }
        );
        const media = extractFirstMediaFromDirectResult(parsed);
        if (!media.filename || !sanitizeMediaFilename(media.filename)) {
          throw new Error(`${shot.shotId} 키프레임 결과에 filename이 없습니다.`);
        }
        // 3090 결과는 ComfyUI view URL(127.0.0.1:8190) 대신 Hermes 로컬 스트림을 미리보기로 쓴다
        if (on3090) media.previewUrl = imagePreviewUrl(media.filename);
        last = media;

        const qc = await checkKeyframeWithVision({
          criticModel,
          keyframeFilename: media.filename,
          members: visible,
          apiKey,
          signal,
        });
        const refNote = withChest ? "체스트+턴어라운드" : "턴어라운드";
        if (qc.ok) {
          pushLog(
            logStage,
            "info",
            `[${shot.shotId}] 키프레임 검수 ${qc.checked ? "통과" : "생략"} (시도 ${attempt}, 참조 ${refNote} ${refs.length}장): ${media.filename}${qc.checked ? "" : ` — ${qc.issues}`}`
          );
          return media;
        }
        pushLog(
          logStage,
          "warn",
          `[${shot.shotId}] 키프레임 검수 실패 (시도 ${attempt}/${KEYFRAME_QC_MAX_TRIES}, 기대 ${visible.length}명): ${media.filename} — ${qc.issues}`
        );
      }
      pushLog(logStage, "warn", `[${shot.shotId}] 키프레임 검수를 ${KEYFRAME_QC_MAX_TRIES}번 모두 통과하지 못해 마지막 결과로 진행합니다.`);
      return last as ReturnType<typeof extractFirstMediaFromDirectResult>;
    };

    for (let i = 0; i < shots.length; i++) {
      throwIfAborted(signal);
      const shot = shots[i];
      const artifact = state.artifacts[i];

      if (dryRun) {
        artifact.keyframeFilename = `dryrun_${shot.shotId}_kf.png`;
        artifact.keyframePreviewUrl = imagePreviewUrl(artifact.keyframeFilename);
      } else {
        const kf = await generateKeyframe(shot);
        artifact.keyframeFilename = kf.filename;
        artifact.keyframePreviewUrl = kf.previewUrl || imagePreviewUrl(kf.filename);
      }

      artifact.status = "keyframe_done";
      emit({ type: "shot_update", runId, artifact: { ...artifact }, timestamp: Date.now() });
      savePipelineState(state);
      pushLog(3, "info", `[${i + 1}/${shots.length}] ${shot.shotId} 키프레임 완료: ${artifact.keyframeFilename}`);
    }

    emit({
      type: "stage_complete",
      runId,
      stage: 3,
      summary: `캐릭터 시트 1건 + 샷 키프레임 ${shots.length}건 순차 생성 완료`,
      timestamp: Date.now(),
    });

    throwIfAborted(signal);

    if (params.stopAfterKeyframes) {
      state.status = "completed";
      pushLog(3, "info", "stopAfterKeyframes: 키프레임까지 완료 — 영상 렌더(Stage 4·5)는 건너뜁니다.");
      savePipelineState(state);
      emit({ type: "pipeline_complete", runId, state, timestamp: Date.now() });
      return state;
    }

    // =========================================================================
    // Stage 4: 5090-Comfy-MiniMax I2V + gemini3.8 비전 Critic 검수 루프
    // =========================================================================
    startStage(4);

    // 3090 경로: Stage 3 동안 병렬로 돌린 5090 ComfyUI 전환 결과를 확인 (실패했으면 한 번 더 시도)
    if (turnaroundOn3090) {
      await waitFor5090Comfy(4);
    }

    const sheetDataUrl =
      !dryRun && characterSheet.imageFilename
        ? await extractJpegDataUrl(characterSheet.imageFilename, "image", 2048)
        : null;
    if (!dryRun && !sheetDataUrl) {
      pushLog(4, "warn", "캐릭터 시트 이미지를 읽지 못해 Critic에 시트 없이 검수를 요청합니다.");
    }

    for (let i = 0; i < shots.length; i++) {
      throwIfAborted(signal);
      const shot = shots[i];
      const artifact = state.artifacts[i];
      let videoPatch: string | undefined;

      for (let attempt = 1; attempt <= maxReviseAttempts; attempt++) {
        throwIfAborted(signal);
        artifact.attempts = attempt;
        artifact.status = "rendering";
        emit({ type: "shot_update", runId, artifact: { ...artifact }, timestamp: Date.now() });
        pushLog(4, "info", `[${shot.shotId}] MiniMax I2V 렌더 시작 (시도 ${attempt}/${maxReviseAttempts})`);

        if (dryRun) {
          artifact.videoFilename = `dryrun_${shot.shotId}_v${attempt}.mp4`;
          artifact.videoPreviewUrl = `${COMFY_5090_URL}/view?filename=${encodeURIComponent(
            artifact.videoFilename
          )}&subfolder=video&type=output`;
        } else {
          const h3Prompt = buildH3I2VPrompt(shot, memberCount, videoPatch);
          const vid = await generateMedia({
            stage: 4,
            label: `Stage 4 [${shot.shotId}] MiniMax I2V`,
            taskType: "video",
            timeoutMs: VIDEO_MEDIA_TIMEOUT_MS,
            directParams: {
              input_image: artifact.keyframeFilename || "",
              visual_prompt: h3Prompt,
              audio_prompt: "",
              duration_sec: 5,
              aspect_ratio: aspectRatio,
              turbo_mode: true,
            },
            llmSystem:
              "Call mcp__zenos-comfy__generate_video_minimax sequentially for this single 5s I2V clip. NEVER call read_image/read_file on media files. Return ONLY JSON with filename and preview_url.",
            llmUser: [
              `\`mcp__zenos-comfy__generate_video_minimax\` 도구로 ${shot.shotId} 5초 클립을 생성하세요.`,
              `- input_image: ${artifact.keyframeFilename || ""}`,
              `- visual_prompt: ${h3Prompt}`,
              `- duration_sec: 5`,
              `- aspect_ratio: ${aspectRatio}`,
              `- turbo_mode: true`,
              `응답 JSON: {"filename": "...", "preview_url": "..."}`,
            ].join("\n"),
          });
          artifact.videoFilename = vid.filename;
          artifact.videoPreviewUrl =
            vid.previewUrl ||
            `${COMFY_5090_URL}/view?filename=${encodeURIComponent(vid.filename)}&subfolder=video&type=output`;
        }

        artifact.status = "reviewing";
        emit({ type: "shot_update", runId, artifact: { ...artifact }, timestamp: Date.now() });

        if (dryRun) {
          const simulatedVerdict: "APPROVED" | "REVISE" = attempt === 1 && i === 0 && maxReviseAttempts > 1 ? "REVISE" : "APPROVED";
          const simulatedFeedback =
            simulatedVerdict === "REVISE"
              ? "[Dry-Run 테스트] 첫 컷 조명 대비 및 안무 팔 동작 선명도 보강 후 재렌더"
              : "[Dry-Run 테스트] 캐릭터 일관성·카메라 무빙·무대 조명 모두 양호";
          artifact.criticVerdict = simulatedVerdict;
          artifact.criticFeedback = simulatedFeedback;
          emit({
            type: "critic_review",
            runId,
            shotId: shot.shotId,
            attempt,
            verdict: simulatedVerdict,
            feedback: simulatedFeedback,
            criticModel,
            timestamp: Date.now(),
          });
          if (simulatedVerdict === "APPROVED" || attempt === maxReviseAttempts) {
            artifact.status = "approved";
            break;
          }
          artifact.status = "revise";
          videoPatch = "Crisp spotlight rim highlights accent sharp synchronized arm choreography";
        } else {
          const frames = artifact.videoFilename ? await extractClipFrames(artifact.videoFilename) : [];
          if (frames.length < CRITIC_FRAME_TIMES_SEC.length) {
            pushLog(4, "warn", `[${shot.shotId}] 검수 프레임 ${frames.length}/${CRITIC_FRAME_TIMES_SEC.length}장만 추출됐습니다.`);
          }

          const review = await reviewClipWithVisionCritic({
            criticModel,
            concept,
            characterSheet,
            shot,
            visibleMembers: resolveVisibleMembers(shot, memberCount),
            videoFilename: artifact.videoFilename || "",
            frames,
            sheetDataUrl,
            attempt,
            apiKey,
            signal,
          });

          artifact.criticVerdict = review.verdict;
          artifact.criticFeedback = review.feedback;
          emit({
            type: "critic_review",
            runId,
            shotId: shot.shotId,
            attempt,
            verdict: review.verdict,
            feedback: review.feedback,
            criticModel,
            timestamp: Date.now(),
          });

          if (review.verdict === "APPROVED" || attempt === maxReviseAttempts) {
            artifact.status = review.verdict === "APPROVED" ? "approved" : "revise";
            pushLog(
              4,
              review.verdict === "APPROVED" ? "info" : "warn",
              `[${shot.shotId}] Critic(${criticModel}) 판정: [${review.verdict}] — ${review.feedback}`
            );
            break;
          }

          artifact.status = "revise";
          pushLog(
            4,
            "warn",
            `[${shot.shotId}] [REVISE] 피드백 반영 재렌더 준비: ${review.feedback}`
          );
          if (review.promptPatch) {
            videoPatch = review.promptPatch;
          }

          // 인원 수·헤어·의상 같은 시작 프레임 문제는 시작 프레임(키프레임)에 박혀 있어 I2V 재렌더만으로는 안 고쳐진다
          // → 키프레임을 새 시드로 다시 생성한 뒤 재렌더
          if (review.keyframeIssue) {
            pushLog(4, "warn", `[${shot.shotId}] 시작 프레임 문제 판정 → 키프레임을 새 시드로 재생성합니다.`);
            const kf = await generateKeyframe(shot, review.keyframePatch, 4);
            artifact.keyframeFilename = kf.filename;
            artifact.keyframePreviewUrl = kf.previewUrl || imagePreviewUrl(kf.filename);
            pushLog(4, "info", `[${shot.shotId}] 키프레임 재생성 완료: ${kf.filename}`);
          }
        }

        emit({ type: "shot_update", runId, artifact: { ...artifact }, timestamp: Date.now() });
        savePipelineState(state);
      }

      emit({ type: "shot_update", runId, artifact: { ...artifact }, timestamp: Date.now() });
      savePipelineState(state);
    }

    emit({
      type: "stage_complete",
      runId,
      stage: 4,
      summary: `MiniMax I2V + ${criticModel} 비전 검수 루프 ${shots.length}개 클립 완료`,
      timestamp: Date.now(),
    });

    throwIfAborted(signal);

    // =========================================================================
    // Stage 5: zenos_comfy concat_videos 최종 BGM 합성 MV 완성
    // =========================================================================
    startStage(5);

    const clipFilenames = state.artifacts
      .map((a) => a.videoFilename)
      .filter((name): name is string => Boolean(name));

    if (clipFilenames.length === 0) {
      throw new Error("Stage 5에서 병합할 비디오 클립이 0건입니다.");
    }

    if (dryRun) {
      state.finalVideo = {
        filename: `Kpop_MV_${runId}_final.mp4`,
        previewUrl: `${COMFY_5090_URL}/view?filename=${encodeURIComponent(
          `Kpop_MV_${runId}_final.mp4`
        )}&subfolder=video&type=output`,
        durationSec: clipFilenames.length * 5,
      };
    } else {
      const targetOutputFilename = `Kpop_MV_${runId}_final.mp4`;
      // Suno BGM이 있으면 MiniMax 클립 자체 오디오(샷마다 따로 생성된 음악·보컬)는 곡 위에 섞이지 않게 끈다
      const keepClipAudio = !musicTrack.audioFilename;
      const concatParams: Record<string, unknown> = {
        clips: clipFilenames,
        output_filename: targetOutputFilename,
        clip_duration_sec: 5.0,
        keep_clip_audio: keepClipAudio,
        loudnorm: true,
      };
      if (musicTrack.audioFilename) concatParams.music_filename = musicTrack.audioFilename;

      const finalMedia = await generateMedia({
        stage: 5,
        label: "Stage 5 concat_videos 최종 영상",
        taskType: "concat",
        directParams: concatParams,
        maxTokens: 900,
        llmSystem:
          "Call mcp__zenos-comfy__concat_videos to assemble the final MV with BGM. NEVER call read_image/read_file on media files. Return ONLY JSON.",
        llmUser: [
          `\`mcp__zenos-comfy__concat_videos\` 도구를 호출해 최종 K-POP MV를 합성하세요.`,
          `- clips: ${JSON.stringify(clipFilenames)}`,
          `- output_filename: "${targetOutputFilename}"`,
          `- clip_duration_sec: 5.0`,
          musicTrack.audioFilename ? `- music_filename: "${musicTrack.audioFilename}"` : "",
          `- keep_clip_audio: ${keepClipAudio}`,
          `- loudnorm: true`,
          `응답 JSON: {"filename": "...", "preview_url": "...", "local_windows_path": "..."}`,
        ]
          .filter(Boolean)
          .join("\n"),
      });

      state.finalVideo = {
        filename: finalMedia.filename,
        previewUrl:
          finalMedia.previewUrl ||
          `${COMFY_5090_URL}/view?filename=${encodeURIComponent(finalMedia.filename)}&subfolder=video&type=output`,
        localWindowsPath: finalMedia.localWindowsPath,
        durationSec: clipFilenames.length * 5,
      };
    }

    state.status = "completed";
    emit({
      type: "stage_complete",
      runId,
      stage: 5,
      summary: `최종 K-POP MV 완성: ${state.finalVideo.filename}`,
      data: { finalVideo: state.finalVideo },
      timestamp: Date.now(),
    });
    pushLog(5, "info", `최종 마스터 MV 완성: ${state.finalVideo.filename}`);
    savePipelineState(state);

    emit({
      type: "pipeline_complete",
      runId,
      state,
      timestamp: Date.now(),
    });
    return state;
  } catch (err: any) {
    if (isAbortError(err) || signal?.aborted) {
      state.status = "aborted";
      state.error = "사용자에 의해 실행이 중단되었습니다.";
      savePipelineState(state);
      pushLog(state.currentStage, "warn", state.error);
      return state;
    }

    const message = err?.message || "K-POP MV 메타워크플로우 실행 중 오류가 발생했습니다.";
    state.status = "failed";
    state.error = message;
    savePipelineState(state);
    pushLog(state.currentStage, "error", message);

    emit({
      type: "pipeline_error",
      runId,
      stage: state.currentStage,
      message,
      state,
      timestamp: Date.now(),
    });
    return state;
  }
}
