import { exec } from "child_process";
import { promisify } from "util";
import fs from "fs";
import path from "path";

const execAsync = promisify(exec);

export type LoadedLmModel = {
  id: string;
  name: string;
};

// 잘 알려진 기본 LM Studio 모델 매핑 사전
const KNOWN_LM_MODELS: Record<string, string> = {
  qwen: "qwen/qwen3.8-27b",
  "qwen-27b": "qwen/qwen3.8-27b",
  "qwen3.8-27b": "qwen/qwen3.8-27b",
  gemma: "google/gemma-4-26b-a4b",
  "gemma-26b": "google/gemma-4-26b-a4b",
  coder: "qwen/qwen3-coder-30b",
  "qwen-coder": "qwen/qwen3-coder-30b",
};

// config.yaml에서 모델 경로 및 프로바이더 파싱
export function getModelTargetFromConfig(modelId: string): { target: string; provider?: string } {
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
          inModelRoutes = false;
          continue;
        }
        const routeMatch = line.trim().match(/^([a-zA-Z0-9_\-\.]+):\s*$/);
        if (routeMatch && routeMatch[1].toLowerCase() === modelId.toLowerCase()) {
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

// LM Studio용 실제 modelKey 추출 (접두사 lmstudio/ 제거 및 기본 매핑 적용)
export function resolveLmStudioModelKey(modelId: string, target?: string): string {
  const cleanTarget = (target || "").replace(/^lmstudio\//i, "").trim();
  const lowerId = modelId.toLowerCase();

  if (KNOWN_LM_MODELS[lowerId]) {
    return KNOWN_LM_MODELS[lowerId];
  }

  if (cleanTarget && cleanTarget.includes("/")) {
    return cleanTarget;
  }

  // 매핑 사전에 없는 경우 target 또는 modelId 반환
  return cleanTarget || modelId;
}

// LM Studio 대상 모델인지 확인
export function isLmStudioModel(modelId: string, target?: string, provider?: string): boolean {
  const lowerId = modelId.toLowerCase();
  const lowerTarget = (target || "").toLowerCase();

  return (
    provider === "lmstudio" ||
    lowerTarget.includes("lmstudio") ||
    lowerTarget.includes("qwen") ||
    lowerTarget.includes("gemma") ||
    lowerId === "qwen" ||
    lowerId === "gemma" ||
    lowerId.includes("qwen") ||
    lowerId.includes("gemma") ||
    lowerId.includes("coder")
  );
}

// LM Studio 현재 로드된 모델 조회 (1순위: REST API, 2순위: lms CLI)
export async function getLoadedLmStudioModels(): Promise<LoadedLmModel[]> {
  // 1. REST API 시도
  try {
    const res = await fetch("http://127.0.0.1:1234/api/v1/models", {
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(1500),
    });
    if (res.ok) {
      const data = await res.json();
      const loaded: LoadedLmModel[] = [];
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
    // REST API 실패 시 CLI로 폴백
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

// LM Studio 모든 모델 언로드
export async function unloadAllLmStudioModels(loadedList: LoadedLmModel[]): Promise<boolean> {
  let unloaded = false;

  // 1. REST API로 언로드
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

// LM Studio 모델 로드 (CLI 우선, REST API 폴백)
export async function loadLmStudioModel(modelKey: string): Promise<{ success: boolean; message: string }> {
  console.log(`[LM Studio] 모델 로드 시도: ${modelKey}`);

  // 1. CLI lms load 시도
  try {
    const { stdout, stderr } = await execAsync(`lms load "${modelKey}" -y`, {
      timeout: 30000, // 모델 로드는 수 초 걸릴 수 있음
    });
    console.log(`[LM Studio CLI load output]:`, stdout || stderr);
    return { success: true, message: `lms load 성공: ${modelKey}` };
  } catch (cliErr: any) {
    console.warn(`[LM Studio CLI load 실패, REST API 시도]:`, cliErr.message);
  }

  // 2. REST API 폴백
  try {
    const res = await fetch("http://127.0.0.1:1234/api/v1/models/load", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: modelKey }),
      signal: AbortSignal.timeout(30000),
    });
    if (res.ok) {
      return { success: true, message: `REST API load 성공: ${modelKey}` };
    }
    const errBody = await res.text();
    return { success: false, message: `REST API load 실패 (${res.status}): ${errBody}` };
  } catch (restErr: any) {
    return { success: false, message: `LM Studio 로드 실패: ${restErr.message}` };
  }
}
