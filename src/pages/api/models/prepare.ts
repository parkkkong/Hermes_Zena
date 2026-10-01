import type { NextApiRequest, NextApiResponse } from "next";
import { exec } from "child_process";
import { promisify } from "util";
import fs from "fs";
import path from "path";

const execAsync = promisify(exec);

type PrepareResponse = {
  isLmStudio: boolean;
  needWait: boolean;
  waitSeconds: number;
  action: "none" | "already_loaded" | "unloaded" | "error";
  unloadedModels?: string[];
  message: string;
};

// config.yaml에서 모델 경로 및 프로바이더 파싱
function getModelTargetFromConfig(modelId: string): { target: string; provider?: string } {
  try {
    const configPath = path.join(
      process.env.LOCALAPPDATA || "C:\\Users\\zenabyss\\AppData\\Local",
      "hermes",
      "config.yaml"
    );
    if (!fs.existsSync(configPath)) {
      return { target: modelId };
    }

    const content = fs.readFileSync(configPath, "utf-8");
    const lines = content.split(/\r?\n/);

    // 1. aliases 섹션 확인
    let inAliases = false;
    let aliasTarget = "";
    for (const line of lines) {
      if (/^\s*aliases:\s*$/.test(line)) {
        inAliases = true;
        continue;
      }
      if (inAliases) {
        if (/^\S/.test(line)) {
          inAliases = false;
        } else {
          const match = line.trim().match(/^([a-zA-Z0-9_\-\.]+):\s*(.+)$/);
          if (match && match[1].toLowerCase() === modelId.toLowerCase()) {
            aliasTarget = match[2].replace(/^["']|["']$/g, "").split(/\s+#/)[0].trim();
            break;
          }
        }
      }
    }

    // 2. model_routes에서 provider 확인
    let inModelRoutes = false;
    let provider = "";
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (/model_routes:\s*$/.test(line)) {
        inModelRoutes = true;
        continue;
      }
      if (inModelRoutes) {
        if (/^\s{0,6}\S/.test(line) && !line.includes("model_routes")) {
          // model_routes 블록 탈출
          inModelRoutes = false;
          continue;
        }
        const routeMatch = line.trim().match(/^([a-zA-Z0-9_\-\.]+):\s*$/);
        if (routeMatch && routeMatch[1].toLowerCase() === modelId.toLowerCase()) {
          // 내부의 provider 확인
          for (let j = i + 1; j < Math.min(i + 10, lines.length); j++) {
            const subLine = lines[j].trim();
            if (subLine.startsWith("provider:")) {
              provider = subLine.split(":")[1].replace(/^["']|["']$/g, "").trim();
              break;
            }
          }
        }
      }
    }

    return { target: aliasTarget || modelId, provider };
  } catch (err) {
    return { target: modelId };
  }
}

// LM Studio 현재 로드된 모델 조회 (1순위: REST API, 2순위: lms CLI)
async function getLoadedLmStudioModels(): Promise<Array<{ id: string; name: string }>> {
  // 1. REST API 시도
  try {
    const res = await fetch("http://127.0.0.1:1234/api/v1/models", {
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(1500),
    });
    if (res.ok) {
      const data = await res.json();
      const loaded: Array<{ id: string; name: string }> = [];
      if (Array.isArray(data.models)) {
        for (const m of data.models) {
          if (Array.isArray(m.loaded_instances) && m.loaded_instances.length > 0) {
            for (const inst of m.loaded_instances) {
              loaded.push({
                id: inst.id || m.key,
                name: m.display_name || m.key,
              });
            }
          }
        }
      }
      return loaded;
    }
  } catch (e) {
    // REST API 연결 실패 시 CLI로 폴백
  }

  // 2. lms ps --json 시도
  try {
    const { stdout } = await execAsync("lms ps --json", { timeout: 2000 });
    const parsed = JSON.parse(stdout.trim());
    if (Array.isArray(parsed)) {
      return parsed.map((item: any) => ({
        id: item.identifier || item.modelKey || item.path,
        name: item.displayName || item.modelKey,
      }));
    }
  } catch (e) {
    // CLI 실패
  }

  return [];
}

// LM Studio 모든 모델 언로드 (1순위: REST API, 2순위: lms CLI)
async function unloadAllLmStudioModels(loadedList: Array<{ id: string; name: string }>): Promise<boolean> {
  let unloaded = false;

  // 1. REST API로 각 인스턴스 언로드
  try {
    for (const item of loadedList) {
      await fetch("http://127.0.0.1:1234/api/v1/models/unload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ instance_id: item.id }),
        signal: AbortSignal.timeout(3000),
      });
    }
    unloaded = true;
  } catch (e) {
    // REST 실패 시 아래 CLI 실행
  }

  // 2. 확실한 메모리 정리를 위해 lms CLI 호출 병행
  try {
    await execAsync("lms unload --all", { timeout: 4000 });
    unloaded = true;
  } catch (e) {
    // CLI 실패 무시
  }

  return unloaded;
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<PrepareResponse>
) {
  if (req.method !== "POST") {
    return res.status(405).json({
      isLmStudio: false,
      needWait: false,
      waitSeconds: 0,
      action: "error",
      message: "Method Not Allowed",
    });
  }

  const { modelId } = req.body;
  if (!modelId) {
    return res.status(400).json({
      isLmStudio: false,
      needWait: false,
      waitSeconds: 0,
      action: "error",
      message: "modelId is required",
    });
  }

  const { target, provider } = getModelTargetFromConfig(modelId);
  const lowerTarget = target.toLowerCase();
  const lowerId = modelId.toLowerCase();

  // LM Studio 모델 여부 판별
  const isLmStudio =
    provider === "lmstudio" ||
    lowerTarget.includes("lmstudio") ||
    lowerTarget.includes("qwen") ||
    lowerTarget.includes("gemma") ||
    lowerId === "qwen" ||
    lowerId === "gemma" ||
    lowerId.includes("coder");

  if (!isLmStudio) {
    // 클라우드/외부 API 모델(Solar, GPT, Claude, Gemini 등)은 VRAM 언로드 불필요
    return res.status(200).json({
      isLmStudio: false,
      needWait: false,
      waitSeconds: 0,
      action: "none",
      message: "외부 API 모델입니다. 대기 없이 즉시 호출합니다.",
    });
  }

  try {
    // 1. 현재 LM Studio에 로드되어 있는 모델 인스턴스 확인
    const loadedModels = await getLoadedLmStudioModels();

    // 케이스 1: 현재 로딩된 모델이 없는 경우
    if (loadedModels.length === 0) {
      return res.status(200).json({
        isLmStudio: true,
        needWait: false,
        waitSeconds: 0,
        action: "none",
        message: "로딩된 기존 모델이 없습니다. 즉시 새 모델을 로드합니다.",
      });
    }

    // 케이스 2: 이미 로드된 모델이 이번에 요청하려는 모델과 동일한 경우
    // 예: 이미 qwen3.8-27b가 떠있고 요청도 qwen인 경우
    const isTargetAlreadyLoaded = loadedModels.some((lm) => {
      const lmId = lm.id.toLowerCase();
      const lmName = lm.name.toLowerCase();
      return (
        lmId === lowerTarget ||
        lmId.includes(lowerId) ||
        lmName.includes(lowerId) ||
        lowerTarget.includes(lmId)
      );
    });

    if (isTargetAlreadyLoaded) {
      return res.status(200).json({
        isLmStudio: true,
        needWait: false,
        waitSeconds: 0,
        action: "already_loaded",
        message: `이미 대상 모델(${loadedModels.map((m) => m.name).join(", ")})이 VRAM에 로드되어 있습니다.`,
      });
    }

    // 케이스 3: 다른 모델이 VRAM에 로드되어 있는 경우 -> 언로드 수행!
    const unloadedNames = loadedModels.map((m) => m.name);
    await unloadAllLmStudioModels(loadedModels);

    return res.status(200).json({
      isLmStudio: true,
      needWait: true,
      waitSeconds: 2,
      action: "unloaded",
      unloadedModels: unloadedNames,
      message: `기존 모델(${unloadedNames.join(", ")})을 VRAM에서 언로드했습니다. 안전한 메모리 정리를 위해 2초 후 호출합니다.`,
    });
  } catch (error: any) {
    console.error("LM Studio prepare error:", error);
    // 에러 발생 시에도 호출이 멈추지 않도록 wait 없이 폴백
    return res.status(200).json({
      isLmStudio: true,
      needWait: false,
      waitSeconds: 0,
      action: "error",
      message: "상태 확인 중 오류가 발생하여 즉시 호출을 시도합니다.",
    });
  }
}
