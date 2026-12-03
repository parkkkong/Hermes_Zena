import type { NextApiRequest, NextApiResponse } from "next";
import { execFile } from "child_process";
import path from "path";
import fs from "fs";

export const config = {
  api: {
    responseLimit: false,
    bodyParser: {
      sizeLimit: "10mb",
    },
  },
};

type DirectGenerateRequest = {
  workflowId?: string;
  engine?: string;
  task?: {
    type: "video" | "image";
    visualPrompt: string;
    audioPrompt?: string;
    aspectRatio?: string;
    resolution?: "1080p" | "2K" | "4K";
    durationSec?: number;
    rawPrompt?: string;
    seed?: number;
    engine?: string;
  };
  // 3090 /이미지! 엔진·LoRA 선택 결과 (engine: klein4b | dev | sdxl | illustrious)
  loras?: string;
  negativePrompt?: string;
  type?: "video" | "image";
  visualPrompt?: string;
  audioPrompt?: string;
  prompt?: string;
  aspectRatio?: string;
  resolution?: "1080p" | "2K" | "4K";
  durationSec?: number;
  seed?: number;
  node?: "3090" | "5090";
};

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed. Use POST." });
  }

  // 연결 타임아웃 5분(300초)으로 확장
  if (req.socket) {
    req.socket.setTimeout(300000);
  }

  try {
    const body: DirectGenerateRequest = req.body;
    const taskType = (body.task?.type || body.type || "video").toLowerCase();
    // /영상 -> 항상 B-Node RTX 5090.
    // /이미지 -> body.node(클라이언트가 접속 상태로 고른 노드)를 따르고, 없으면 엔진으로 추론(기본 3090).
    const FIVE090_IMAGE_ENGINES = ["minimax", "h3", "minimax_h3", "flux", "flux5090"];
    let engine = (body.engine || body.task?.engine || "").toLowerCase();
    let node: "3090" | "5090" = "5090";
    if (taskType === "image") {
      node = body.node === "5090" || body.node === "3090"
        ? body.node
        : FIVE090_IMAGE_ENGINES.includes(engine) ? "5090" : "3090";
      if (node === "5090" && !FIVE090_IMAGE_ENGINES.includes(engine)) engine = "minimax"; // 5090 이미지는 H3
      if (node === "3090" && FIVE090_IMAGE_ENGINES.includes(engine)) engine = "klein4b";
      if (!engine) engine = "klein4b";
    } else if (!engine) {
      engine = "minimax_h3";
    }
    const isImage3090 = taskType === "image" && node === "3090";
    const runnerTask = isImage3090 ? "image3090" : taskType;
    const workflowId =
      body.workflowId ||
      (isImage3090 ? "3090-comfy-klein" : taskType === "image" ? "5090-h3-image" : "5090-comfy-minimax");

    // 파라미터 매핑
    const visualPrompt = body.task?.visualPrompt || body.visualPrompt || body.prompt || "";
    const audioPrompt = body.task?.audioPrompt || body.audioPrompt || "";
    const aspectRatio = body.task?.aspectRatio || body.aspectRatio || "16:9";
    const resolution = body.task?.resolution || body.resolution || "2K";
    const durationSec = body.task?.durationSec || body.durationSec || 5;
    const seed = body.task?.seed ?? body.seed ?? -1;

    if (!visualPrompt) {
      return res.status(400).json({ error: "visualPrompt 또는 prompt가 비어있습니다." });
    }

    const runnerParams: Record<string, any> = {
      visual_prompt: visualPrompt,
      prompt: visualPrompt,
      audio_prompt: audioPrompt,
      aspect_ratio: aspectRatio,
      resolution: resolution,
      duration_sec: durationSec,
      turbo_mode: true,
      seed: seed,
      engine: engine,
      // 3090 러너용 모델 선택 (klein4b 기본, "dev"면 FLUX.1 dev; sdxl/illustrious는 engine으로 분기)
      model: engine === "dev" || engine === "flux1dev" ? "dev" : "klein4b",
    };
    if (isImage3090) {
      if (body.loras) runnerParams.loras = String(body.loras);
      if (body.negativePrompt) runnerParams.negative_prompt = String(body.negativePrompt);
    }

    // 파이썬 및 direct_runner.py 경로 확인
    const pythonPath = "D:\\GitHub\\zenos_b_setting\\.venv\\Scripts\\python.exe";
    const runnerScript = "D:\\GitHub\\zenos_b_setting\\mcp\\direct_runner.py";

    if (!fs.existsSync(pythonPath)) {
      return res.status(500).json({ error: `Python interpreter not found at ${pythonPath}` });
    }
    if (!fs.existsSync(runnerScript)) {
      return res.status(500).json({ error: `Runner script not found at ${runnerScript}` });
    }

    console.log(`[Fast-Path API] ${node} ${taskType.toUpperCase()} 생성 실행 시작 (runner=${runnerTask}, engine=${engine})...`);
    console.log(`[Fast-Path API] Prompt: ${visualPrompt.slice(0, 100)}...`);

    const jsonArg = JSON.stringify(runnerParams);

    // direct_runner.py 비동기 실행 (최대 4분 대기)
    const result = await new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
      execFile(
        pythonPath,
        [runnerScript, runnerTask, jsonArg],
        {
          maxBuffer: 20 * 1024 * 1024,
          timeout: 240000,
          windowsHide: true,
          env: {
            ...process.env,
            PYTHONIOENCODING: "utf-8",
            PYTHONUTF8: "1",
          },
        },
        (error, stdout, stderr) => {
          if (error) {
            console.error(`[Fast-Path API] direct_runner execution error:`, error);
            return reject(error);
          }
          resolve({ stdout, stderr });
        }
      );
    });

    console.log(`[Fast-Path API] direct_runner stdout:`, result.stdout.slice(0, 200));

    // JSON 파싱
    let parsed: any;
    try {
      parsed = JSON.parse(result.stdout.trim());
    } catch (parseErr) {
      // stdout에 로그가 섞여있을 경우 마지막 줄 추출
      const lines = result.stdout.trim().split("\n");
      for (let i = lines.length - 1; i >= 0; i--) {
        try {
          parsed = JSON.parse(lines[i].trim());
          break;
        } catch (_) {}
      }
      if (!parsed) {
        return res.status(500).json({
          error: "Failed to parse runner output as JSON",
          rawOutput: result.stdout,
          rawError: result.stderr,
        });
      }
    }

    if (parsed?.error) {
      console.error(`[Fast-Path API] direct_runner returned error:`, parsed.error);
      return res.status(500).json({
        success: false,
        error: String(parsed.error),
        taskType,
        data: parsed,
      });
    }

    return res.status(200).json({
      success: true,
      taskType,
      workflowId,
      engine,
      node,
      data: parsed,
    });
  } catch (error: any) {
    console.error(`[Fast-Path API] Unhandled exception:`, error);
    return res.status(500).json({
      error: error.message || "Internal server error during direct generation",
      stack: error.stack,
    });
  }
}
