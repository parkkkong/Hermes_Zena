import { execFile } from "child_process";
import fs from "fs";
import path from "path";
import {
  KpopCharacterSheetSpec,
  KpopMetaPipelineStage,
  KpopMetaPipelineState,
  KpopMusicTrack,
  KpopShotArtifact,
  KpopShotSpec,
  KpopSongSection,
  MetaPipelineEvent,
} from "@/types/workspace";
import { COMFY_5090_URL } from "@/server/workflowComfyBridge";
import { ensure5090Mode, VISION_CRITIC_MODEL } from "@/server/workflowToolRegistry";

const HERMES_GATEWAY_BASE = process.env.HERMES_GATEWAY_URL || "http://localhost:8643";
const DEFAULT_API_KEY = process.env.API_SERVER_KEY || "zena-local-api-key-2026";
const META_RUNS_DIR = path.join(process.cwd(), "data", "meta_runs");
const DEFAULT_HERMES_TIMEOUT_MS = 180000;
const HEAVY_MEDIA_TIMEOUT_MS = 480000;

export type KpopMetaPipelineParams = {
  concept: string;
  workflowId?: string;
  directorModel?: string;
  criticModel?: string;
  shotCount?: number;
  maxReviseAttempts?: number;
  aspectRatio?: "16:9" | "9:16" | "1:1";
  dryRun?: boolean;
  apiKey?: string;
};

type HermesContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };

type HermesChatMessage = {
  role: "system" | "user" | "assistant";
  content: string | HermesContentPart[];
};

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

/**
 * 생성된 MP4 클립에서 중간 키프레임 JPEG 1장을 추출해 data URL로 반환한다.
 * B-Node SSH(ffmpeg) 우선 시도 후 실패 시 로컬 ffmpeg를 확인하고, 모두 불가하면 null 반환.
 */
async function extractKeyframeDataUrl(videoFilename: string): Promise<string | null> {
  const safeName = sanitizeMediaFilename(videoFilename);
  if (!safeName) return null;

  const execB64 = (cmd: string, args: string[], timeoutMs = 25000): Promise<string | null> =>
    new Promise((resolve) => {
      execFile(
        cmd,
        args,
        {
          timeout: timeoutMs,
          maxBuffer: 8 * 1024 * 1024,
          windowsHide: true,
        },
        (error, stdout) => {
          if (error) {
            resolve(null);
            return;
          }
          const b64 = (stdout || "").replace(/\s+/g, "");
          resolve(b64.length > 100 ? `data:image/jpeg;base64,${b64}` : null);
        }
      );
    });

  // 1. B-Node SSH 경로에서 ffmpeg로 중간 프레임(t=2.5s) 추출
  const remoteScript = [
    `F="";`,
    `for P in "/opt/comfyui/output/video/${safeName}" "/opt/comfyui/output/${safeName}"; do`,
    `  if [ -f "$P" ]; then F="$P"; break; fi;`,
    `done;`,
    `if [ -n "$F" ]; then ffmpeg -hide_banner -loglevel error -ss 2.5 -i "$F" -vframes 1 -vf "scale=768:-1" -f image2pipe -vcodec mjpeg - | base64 -w 0; fi`,
  ].join(" ");

  const sshDataUrl = await execB64("ssh", ["-n", "-o", "BatchMode=yes", "zenos-b", remoteScript], 25000);
  if (sshDataUrl) return sshDataUrl;

  // 2. 로컬 Z: 드라이브 또는 UNC 경로에서 로컬 ffmpeg 폴백
  const localCandidates = [
    path.join("Z:\\output\\video", safeName),
    path.join("\\\\192.168.0.26\\comfy\\output\\video", safeName),
  ];
  for (const localPath of localCandidates) {
    if (!fs.existsSync(localPath)) continue;
    const dataUrl = await new Promise<string | null>((resolve) => {
      execFile(
        "ffmpeg",
        [
          "-hide_banner",
          "-loglevel",
          "error",
          "-ss",
          "2.5",
          "-i",
          localPath,
          "-vframes",
          "1",
          "-vf",
          "scale=768:-1",
          "-f",
          "image2pipe",
          "-vcodec",
          "mjpeg",
          "pipe:1",
        ],
        {
          encoding: "buffer",
          timeout: 20000,
          maxBuffer: 8 * 1024 * 1024,
          windowsHide: true,
        } as any,
        (err, stdout: any) => {
          if (err || !stdout) {
            resolve(null);
            return;
          }
          const buf = Buffer.isBuffer(stdout) ? stdout : Buffer.from(stdout);
          resolve(buf.length > 100 ? `data:image/jpeg;base64,${buf.toString("base64")}` : null);
        }
      );
    });
    if (dataUrl) return dataUrl;
  }

  return null;
}

async function reviewClipWithVisionCritic(params: {
  criticModel: string;
  concept: string;
  characterSheet: KpopCharacterSheetSpec;
  shot: KpopShotSpec;
  videoFilename: string;
  keyframeDataUrl: string | null;
  keyframePreviewUrl?: string;
  attempt: number;
  apiKey: string;
  signal?: AbortSignal;
}): Promise<{ verdict: "APPROVED" | "REVISE"; feedback: string; promptPatch?: string }> {
  const safeCriticModel = resolveSafeCriticModel(params.criticModel);

  const instructionText = [
    `당신은 K-POP MV 비전 품질 검수자(Vision Critic)입니다.`,
    `아래 샷의 생성 클립을 검수하고 첫 줄에 반드시 [APPROVED] 또는 [REVISE] 중 하나만 출력한 뒤, JSON 또는 한국어 피드백을 제시하세요.`,
    ``,
    `- MV 컨셉: ${params.concept}`,
    `- 그룹/캐릭터 일관성 기준: ${params.characterSheet.groupName} / ${params.characterSheet.membersSummary} / ${params.characterSheet.visualStyle}`,
    `- 샷 정보: ${params.shot.shotId} (${params.shot.section}, ${params.shot.startSec}~${params.shot.endSec}s)`,
    `- 의상/배경: ${params.shot.outfit} / ${params.shot.background}`,
    `- 안무/카메라: ${params.shot.choreography} / ${params.shot.cameraMovement}`,
    `- 생성된 영상 파일: ${params.videoFilename} (시도 #${params.attempt})`,
    params.keyframePreviewUrl ? `- 원본 키프레임 URL: ${params.keyframePreviewUrl}` : "",
    ``,
    `판정 기준: 인물 얼굴/체형 붕괴 여부, 의상·배경 일관성, K-POP 무대 조명 및 카메라 역동성.`,
    `응답 형식 (JSON 권장):`,
    `[APPROVED] 또는 [REVISE]`,
    `\`\`\`json`,
    `{"verdict": "APPROVED" | "REVISE", "feedback": "구체적 검수 소견", "promptPatch": "REVISE일 때 visual_prompt 보완 문구"}`,
    `\`\`\``,
  ]
    .filter(Boolean)
    .join("\n");

  const userContent: string | HermesContentPart[] = params.keyframeDataUrl
    ? [
        { type: "text", text: instructionText },
        { type: "image_url", image_url: { url: params.keyframeDataUrl } },
      ]
    : instructionText;

  const raw = await callHermesJsonOrText({
    model: safeCriticModel,
    messages: [
      {
        role: "system",
        content:
          "You are a multimodal K-POP MV Vision Critic. Inspect visual coherence, idol character consistency, motion quality, and stage lighting. Always start with [APPROVED] or [REVISE].",
      },
      { role: "user", content: userContent },
    ],
    apiKey: params.apiKey,
    signal: params.signal,
    timeoutMs: 120000,
    maxTokens: 900,
    temperature: 0.2,
  });

  const parsed = extractJsonObject<{
    verdict?: string;
    feedback?: string;
    promptPatch?: string;
  }>(raw);

  const isRevise =
    (parsed?.verdict && /revise/i.test(parsed.verdict)) ||
    (!/\[APPROVED\]/i.test(raw) && /\[REVISE\]/i.test(raw));

  const verdict: "APPROVED" | "REVISE" = isRevise ? "REVISE" : "APPROVED";
  const feedback = parsed?.feedback?.trim() || raw.replace(/^\[(APPROVED|REVISE)\]\s*/i, "").trim();

  return {
    verdict,
    feedback: feedback || (verdict === "APPROVED" ? "비전 검수 통과" : "모션/인물 디테일 보완 필요"),
    promptPatch: parsed?.promptPatch?.trim(),
  };
}

function buildComfyImagePreviewUrl(filename: string, subfolder = "image"): string {
  return `${COMFY_5090_URL}/view?filename=${encodeURIComponent(filename)}&subfolder=${encodeURIComponent(
    subfolder
  )}&type=output`;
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
 * Stage 3: 5090-Comfy-Flux 순차 큐 캐릭터 시트 & 키프레임 생성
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
  const directorModel = (params.directorModel || "solar").trim() || "solar";
  const criticModel = resolveSafeCriticModel(params.criticModel);
  const shotCount = Math.min(8, Math.max(2, Math.floor(params.shotCount ?? 4)));
  const maxReviseAttempts = Math.min(3, Math.max(1, Math.floor(params.maxReviseAttempts ?? 2)));
  const aspectRatio = params.aspectRatio || "16:9";
  const dryRun = Boolean(params.dryRun);
  const apiKey = params.apiKey || DEFAULT_API_KEY;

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
    3: "5090-Comfy-Flux 캐릭터 시트 & 키프레임 순차 생성",
    4: "5090-Comfy-MiniMax I2V & 비전 Critic 검수 루프",
    5: "최종 BGM 합성 MV 완성 (concat_videos)",
  };

  const startStage = (stage: KpopMetaPipelineStage) => {
    state.currentStage = stage;
    emit({ type: "stage_start", runId, stage, title: stageTitleMap[stage], timestamp: Date.now() });
    pushLog(stage, "info", `[Stage ${stage}/5] ${stageTitleMap[stage]} 시작`);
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
      const stage1Prompt = [
        `다음 컨셉에 맞는 20대 K-POP 걸그룹 타이틀곡(비트감 있는 댄스 팝)을 **실제 Suno MCP 도구**로 생성하고 결과를 JSON으로 반환하세요.`,
        `만약 Suno MCP 호출이 실패하거나 사용할 수 없으면 폴백 도구 \`mcp__zenos-comfy__generate_music\`를 사용하세요.`,
        ``,
        `- MV 컨셉: ${concept}`,
        `- 목표 길이: 최소 ${shotCount * 5}초 (추천 60초 내외)`,
        `- 필수 출력 JSON 형식:`,
        `\`\`\`json`,
        `{`,
        `  "title": "곡 제목",`,
        `  "styleTags": "장르, 악기, 템포(예: 124bpm)",`,
        `  "bpm": 124,`,
        `  "durationSec": 60,`,
        `  "lyrics": "[Intro]...\\n[Verse]...\\n[Chorus]...\\n[Bridge]...",`,
        `  "audioFilename": "생성된 오디오 파일명 (예: audio_00001.mp3 또는 suno 트랙 파일명)",`,
        `  "audioUrl": "트랙 URL (있을 경우)",`,
        `  "provider": "suno" | "acestep"`,
        `}`,
        `\`\`\``,
      ].join("\n");

      const stage1Raw = await callHermesJsonOrText({
        model: directorModel,
        messages: [
          {
            role: "system",
            content:
              "You are a K-POP executive music producer with Suno MCP and zenos-comfy music tools. Execute the tool to generate the track and return strict JSON.",
          },
          { role: "user", content: stage1Prompt },
        ],
        apiKey,
        signal,
        timeoutMs: HEAVY_MEDIA_TIMEOUT_MS,
        maxTokens: 1800,
      });

      const parsedTrack = extractJsonObject<Partial<KpopMusicTrack>>(stage1Raw);
      if (!parsedTrack || !parsedTrack.lyrics) {
        throw new Error("Stage 1 음악/가사 JSON 파싱에 실패했습니다.");
      }
      musicTrack = {
        title: parsedTrack.title?.trim() || "K-POP Neon Track",
        styleTags: parsedTrack.styleTags?.trim() || "K-Pop Girl Group Dance Pop, 124 BPM",
        bpm: Number(parsedTrack.bpm) || 124,
        durationSec: Number(parsedTrack.durationSec) || shotCount * 5,
        lyrics: parsedTrack.lyrics.trim(),
        audioFilename: parsedTrack.audioFilename?.trim(),
        audioUrl: parsedTrack.audioUrl?.trim(),
        provider: parsedTrack.provider === "acestep" ? "acestep" : "suno",
      };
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
        keyframePrompt: `${characterSheet.membersSummary}, ${section} performance pose on ${
          idx % 2 === 0 ? "Seoul neon rooftop at night" : "hologram LED prism stage"
        }, dramatic magenta and cyan rim light, 35mm cinematic still`,
        visualPrompt: `The 4 Korean female idols performing synchronized ${section} choreography, ${
          idx % 2 === 0 ? "dynamic low-angle push-in" : "smooth orbital camera movement"
        }, neon particles, hair motion, crisp facial consistency`,
        audioPrompt: `Upbeat K-pop synth-pop beat at ${musicTrack.bpm} BPM, punchy bassline, stage reverb, energetic dance footsteps`,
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
        `- 권장 구간 흐름: ${sectionsHint}`,
        `- 화면 비율: ${aspectRatio}`,
        ``,
        `규칙:`,
        `1. 모든 prompt(masterPrompt, keyframePrompt, visualPrompt, audioPrompt)는 FLUX.1-dev 및 MiniMax-H3가 바로 이해할 수 있는 상세한 영문 시네마틱 프롬프트로 작성하세요.`,
        `2. 인물 외형(머리색, 체형, 의상 컨셉)을 모든 샷의 keyframePrompt와 visualPrompt에 일관되게 유지하세요.`,
        `3. 각 샷은 정확히 5초 단위(0~5, 5~10 ...)입니다.`,
        `4. 아래 JSON 스키마만 출력하세요:`,
        `\`\`\`json`,
        `{`,
        `  "characterSheet": {`,
        `    "groupName": "그룹명",`,
        `    "concept": "${concept}",`,
        `    "membersSummary": "멤버 외형/헤어/분위기 영문 요약",`,
        `    "visualStyle": "카메라/조명/질감 영문 스타일",`,
        `    "masterPrompt": "FLUX 캐릭터 마스터 시트 영문 프롬프트",`,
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
        `      "keyframePrompt": "FLUX 키프레임 생성용 영문 프롬프트",`,
        `      "visualPrompt": "MiniMax I2V 모션/카메라 영문 프롬프트",`,
        `      "audioPrompt": "MiniMax 환경음/스테레오 비트 영문 프롬프트"`,
        `    }`,
        `  ]`,
        `}`,
        `\`\`\``,
      ].join("\n");

      type Stage2Payload = {
        characterSheet?: Partial<KpopCharacterSheetSpec>;
        shots?: Array<Partial<KpopShotSpec>>;
      };

      let parsedStage2: Stage2Payload | null = null;
      for (let parseAttempt = 1; parseAttempt <= 2; parseAttempt++) {
        const raw = await callHermesJsonOrText({
          model: directorModel,
          messages: [
            {
              role: "system",
              content:
                "You are a world-class K-POP MV Creative Director. Output ONLY valid JSON matching the exact schema with detailed English visual/audio prompts.",
            },
            {
              role: "user",
              content:
                parseAttempt === 1
                  ? stage2Prompt
                  : `${stage2Prompt}\n\n[주의] 이전 응답의 JSON 파싱이 실패했습니다. 마크다운 설명 없이 유효한 JSON 객체만 반환하세요.`,
            },
          ],
          apiKey,
          signal,
          timeoutMs: DEFAULT_HERMES_TIMEOUT_MS,
          maxTokens: 3200,
        });
        const candidate = extractJsonObject<Stage2Payload>(raw);
        if (candidate?.characterSheet?.masterPrompt && Array.isArray(candidate.shots) && candidate.shots.length > 0) {
          parsedStage2 = candidate;
          break;
        }
        pushLog(2, "warn", `스토리보드 JSON 파싱 재시도 (${parseAttempt}/2)`);
      }

      if (!parsedStage2 || !parsedStage2.characterSheet || !parsedStage2.shots?.length) {
        throw new Error("Stage 2 디렉터 스토리보드 JSON 설계에 실패했습니다.");
      }

      characterSheet = {
        groupName: parsedStage2.characterSheet.groupName?.trim() || "NOVA-4",
        concept,
        membersSummary: parsedStage2.characterSheet.membersSummary?.trim() || "20s Korean female K-pop idols",
        visualStyle: parsedStage2.characterSheet.visualStyle?.trim() || "35mm cinematic K-pop MV lighting",
        masterPrompt: parsedStage2.characterSheet.masterPrompt!.trim(),
        aspectRatio,
      };

      const defaultSections = normalizeSections(shotCount);
      shots = parsedStage2.shots.slice(0, shotCount).map((s, idx) => ({
        shotId: s.shotId?.trim() || `shot_${String(idx + 1).padStart(2, "0")}`,
        order: idx + 1,
        section: (s.section as KpopSongSection) || defaultSections[idx],
        startSec: typeof s.startSec === "number" ? s.startSec : idx * 5,
        endSec: typeof s.endSec === "number" ? s.endSec : (idx + 1) * 5,
        durationSec: 5,
        lyricExcerpt: s.lyricExcerpt?.trim() || "",
        outfit: s.outfit?.trim() || "Cyberpop stage outfit",
        background: s.background?.trim() || "Neon Seoul rooftop stage",
        choreography: s.choreography?.trim() || "Synchronized K-pop dance move",
        cameraMovement: s.cameraMovement?.trim() || "Dynamic tracking shot",
        keyframePrompt: s.keyframePrompt?.trim() || characterSheet.masterPrompt,
        visualPrompt: s.visualPrompt?.trim() || "Dynamic K-pop idol dance motion with neon stage lights",
        audioPrompt: s.audioPrompt?.trim() || `Upbeat K-pop beat at ${musicTrack.bpm} BPM`,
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
    // Stage 3: 5090-Comfy-Flux 순차 큐 (마스터 캐릭터 시트 + 샷별 키프레임)
    // =========================================================================
    startStage(3);

    if (!dryRun) {
      pushLog(3, "info", "5090 B-Node를 ComfyUI 모드로 전환 확인 중...");
      await ensure5090Mode("comfy", 90000);
      pushLog(3, "info", "5090 ComfyUI 활성 상태 확인 완료 — 순차 Flux 큐 시작");
    }

    if (dryRun) {
      characterSheet.imageFilename = "dryrun_character_sheet.png";
      characterSheet.previewUrl = buildComfyImagePreviewUrl("dryrun_character_sheet.png");
    } else {
      const sheetRaw = await callHermesJsonOrText({
        model: directorModel,
        messages: [
          {
            role: "system",
            content:
              "Call mcp__zenos-comfy__generate_image_flux once for the idol character master sheet. NEVER call read_image/read_file on images. Return ONLY JSON with filename and preview_url.",
          },
          {
            role: "user",
            content: [
              `\`mcp__zenos-comfy__generate_image_flux\` 도구를 호출해 마스터 캐릭터 시트를 생성하세요.`,
              `- prompt: ${characterSheet.masterPrompt}`,
              `- aspect_ratio: ${aspectRatio}`,
              `- steps: 20`,
              `응답 JSON: {"filename": "...", "preview_url": "..."}`,
            ].join("\n"),
          },
        ],
        apiKey,
        signal,
        timeoutMs: HEAVY_MEDIA_TIMEOUT_MS,
        maxTokens: 700,
      });
      const sheetJson = extractJsonObject<{ filename?: string; preview_url?: string }>(sheetRaw);
      if (!sheetJson?.filename) {
        throw new Error("Stage 3 마스터 캐릭터 시트 이미지 filename을 받지 못했습니다.");
      }
      characterSheet.imageFilename = sheetJson.filename.trim();
      characterSheet.previewUrl =
        sheetJson.preview_url?.trim() || buildComfyImagePreviewUrl(characterSheet.imageFilename);
    }
    pushLog(3, "info", `마스터 캐릭터 시트 완료: ${characterSheet.imageFilename}`);

    for (let i = 0; i < shots.length; i++) {
      throwIfAborted(signal);
      const shot = shots[i];
      const artifact = state.artifacts[i];

      if (dryRun) {
        artifact.keyframeFilename = `dryrun_${shot.shotId}_kf.png`;
        artifact.keyframePreviewUrl = buildComfyImagePreviewUrl(artifact.keyframeFilename);
      } else {
        const kfRaw = await callHermesJsonOrText({
          model: directorModel,
          messages: [
            {
              role: "system",
              content:
                "Call mcp__zenos-comfy__generate_image_flux sequentially for this single shot keyframe. NEVER call read_image/read_file. Return ONLY JSON with filename and preview_url.",
            },
            {
              role: "user",
              content: [
                `샷 ${shot.shotId} (${shot.section}) 키프레임을 \`mcp__zenos-comfy__generate_image_flux\`로 생성하세요.`,
                `- 캐릭터 기준: ${characterSheet.membersSummary}`,
                `- prompt: ${shot.keyframePrompt}`,
                `- aspect_ratio: ${aspectRatio}`,
                `- steps: 20`,
                `응답 JSON: {"filename": "...", "preview_url": "..."}`,
              ].join("\n"),
            },
          ],
          apiKey,
          signal,
          timeoutMs: HEAVY_MEDIA_TIMEOUT_MS,
          maxTokens: 700,
        });
        const kfJson = extractJsonObject<{ filename?: string; preview_url?: string }>(kfRaw);
        if (!kfJson?.filename) {
          throw new Error(`Stage 3 [${shot.shotId}] 키프레임 filename을 받지 못했습니다.`);
        }
        artifact.keyframeFilename = kfJson.filename.trim();
        artifact.keyframePreviewUrl =
          kfJson.preview_url?.trim() || buildComfyImagePreviewUrl(artifact.keyframeFilename);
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

    // =========================================================================
    // Stage 4: 5090-Comfy-MiniMax I2V + gemini3.8 비전 Critic 검수 루프
    // =========================================================================
    startStage(4);

    for (let i = 0; i < shots.length; i++) {
      throwIfAborted(signal);
      const shot = shots[i];
      const artifact = state.artifacts[i];
      let currentVisualPrompt = shot.visualPrompt;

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
          const vidRaw = await callHermesJsonOrText({
            model: directorModel,
            messages: [
              {
                role: "system",
                content:
                  "Call mcp__zenos-comfy__generate_video_minimax sequentially for this single 5s I2V clip. NEVER call read_image/read_file on media files. Return ONLY JSON with filename and preview_url.",
              },
              {
                role: "user",
                content: [
                  `\`mcp__zenos-comfy__generate_video_minimax\` 도구로 ${shot.shotId} 5초 클립을 생성하세요.`,
                  `- input_image: ${artifact.keyframeFilename || ""}`,
                  `- visual_prompt: ${currentVisualPrompt}`,
                  `- audio_prompt: ${shot.audioPrompt}`,
                  `- duration_sec: 5`,
                  `- aspect_ratio: ${aspectRatio}`,
                  `- turbo_mode: true`,
                  `응답 JSON: {"filename": "...", "preview_url": "..."}`,
                ].join("\n"),
              },
            ],
            apiKey,
            signal,
            timeoutMs: HEAVY_MEDIA_TIMEOUT_MS,
            maxTokens: 700,
          });
          const vidJson = extractJsonObject<{ filename?: string; preview_url?: string }>(vidRaw);
          if (!vidJson?.filename) {
            throw new Error(`Stage 4 [${shot.shotId}] MiniMax I2V video filename을 받지 못했습니다.`);
          }
          artifact.videoFilename = vidJson.filename.trim();
          artifact.videoPreviewUrl =
            vidJson.preview_url?.trim() ||
            `${COMFY_5090_URL}/view?filename=${encodeURIComponent(artifact.videoFilename)}&subfolder=video&type=output`;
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
          currentVisualPrompt = `${shot.visualPrompt}, crisp spotlight rim highlights, sharp synchronized arm choreography`;
        } else {
          const frameDataUrl = artifact.videoFilename
            ? await extractKeyframeDataUrl(artifact.videoFilename)
            : null;

          const review = await reviewClipWithVisionCritic({
            criticModel,
            concept,
            characterSheet,
            shot,
            videoFilename: artifact.videoFilename || "",
            keyframeDataUrl: frameDataUrl,
            keyframePreviewUrl: artifact.keyframePreviewUrl,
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
            currentVisualPrompt = `${shot.visualPrompt}, ${review.promptPatch}`;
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
      const concatRaw = await callHermesJsonOrText({
        model: directorModel,
        messages: [
          {
            role: "system",
            content:
              "Call mcp__zenos-comfy__concat_videos to assemble the final MV with BGM. NEVER call read_image/read_file on media files. Return ONLY JSON.",
          },
          {
            role: "user",
            content: [
              `\`mcp__zenos-comfy__concat_videos\` 도구를 호출해 최종 K-POP MV를 합성하세요.`,
              `- clips: ${JSON.stringify(clipFilenames)}`,
              `- output_filename: "${targetOutputFilename}"`,
              `- clip_duration_sec: 5.0`,
              musicTrack.audioFilename ? `- music_filename: "${musicTrack.audioFilename}"` : "",
              `- keep_clip_audio: true`,
              `- loudnorm: true`,
              `응답 JSON: {"filename": "...", "preview_url": "...", "local_windows_path": "..."}`,
            ]
              .filter(Boolean)
              .join("\n"),
          },
        ],
        apiKey,
        signal,
        timeoutMs: HEAVY_MEDIA_TIMEOUT_MS,
        maxTokens: 900,
      });

      const concatJson = extractJsonObject<{
        filename?: string;
        preview_url?: string;
        local_windows_path?: string;
      }>(concatRaw);

      if (!concatJson?.filename) {
        throw new Error("Stage 5 concat_videos 최종 영상 filename을 받지 못했습니다.");
      }

      state.finalVideo = {
        filename: concatJson.filename.trim(),
        previewUrl:
          concatJson.preview_url?.trim() ||
          `${COMFY_5090_URL}/view?filename=${encodeURIComponent(concatJson.filename.trim())}&subfolder=video&type=output`,
        localWindowsPath: concatJson.local_windows_path?.trim(),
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
