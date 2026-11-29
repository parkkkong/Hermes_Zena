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
    aspectRatio?: "16:9" | "9:16" | "1:1";
    resolution?: "1080p" | "2K" | "4K";
    durationSec?: number;
    rawPrompt?: string;
    seed?: number;
    engine?: string;
  };
  type?: "video" | "image";
  visualPrompt?: string;
  audioPrompt?: string;
  prompt?: string;
  aspectRatio?: "16:9" | "9:16" | "1:1";
  resolution?: "1080p" | "2K" | "4K";
  durationSec?: number;
  seed?: number;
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
    const workflowId =
      body.workflowId ||
      (taskType === "image" ? "5090-comfy-flux" : "5090-comfy-minimax");
    const engine =
      body.engine ||
      body.task?.engine ||
      (taskType === "image" ? "flux" : "minimax_h3");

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
    };

    // 파이썬 및 direct_runner.py 경로 확인
    const pythonPath = "D:\\GitHub\\zenos_b_setting\\.venv\\Scripts\\python.exe";
    const runnerScript = "D:\\GitHub\\zenos_b_setting\\mcp\\direct_runner.py";

    if (!fs.existsSync(pythonPath)) {
      return res.status(500).json({ error: `Python interpreter not found at ${pythonPath}` });
    }
    if (!fs.existsSync(runnerScript)) {
      return res.status(500).json({ error: `Runner script not found at ${runnerScript}` });
    }

    console.log(`[Fast-Path API] 5090 B-Node ${taskType.toUpperCase()} 생성 실행 시작...`);
    console.log(`[Fast-Path API] Prompt: ${visualPrompt.slice(0, 100)}...`);

    const jsonArg = JSON.stringify(runnerParams);

    // direct_runner.py 비동기 실행 (최대 4분 대기)
    const result = await new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
      execFile(
        pythonPath,
        [runnerScript, taskType, jsonArg],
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
