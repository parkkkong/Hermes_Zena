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

export function getHermesConfigPath(): string {
  const localAppData = process.env.LOCALAPPDATA || "C:\\Users\\zenabyss\\AppData\\Local";
  const zenaConfig = path.join(localAppData, "hermes", "profiles", "zena", "config.yaml");
  if (fs.existsSync(zenaConfig)) {
    return zenaConfig;
  }
  return path.join(localAppData, "hermes", "config.yaml");
}

// config.yaml에서 모델 경로 및 프로바이더 파싱 (루트 및 zena 프로필 모두 탐색)
export function getModelTargetFromConfig(modelId: string): { target: string; provider?: string } {
  try {
    const localAppData = process.env.LOCALAPPDATA || "C:\\Users\\zenabyss\\AppData\\Local";
    const zenaConfig = path.join(localAppData, "hermes", "profiles", "zena", "config.yaml");
    const rootConfig = path.join(localAppData, "hermes", "config.yaml");

    const candidateFiles = [zenaConfig, rootConfig].filter((p) => fs.existsSync(p));
    if (candidateFiles.length === 0) {
      return { target: modelId };
    }

    let aliasTarget = "";
    let provider = "";
    const lowerId = modelId.toLowerCase();

    for (const filePath of candidateFiles) {
      const content = fs.readFileSync(filePath, "utf-8");
      const lines = content.split(/\r?\n/);

      // 1. aliases 섹션 확인
      let inAliases = false;
      let aliasesIndent = 0;
      let currentAliasObjKey = "";
      let aliasObjIndent = 0;
      let inModelAliases = false;
      let currentModelAliasKey = "";

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#")) continue;
        const currentIndent = line.search(/\S/);

        // A. model_aliases: (최상위)
        if (/^model_aliases:\s*$/.test(trimmed) && currentIndent === 0) {
          inModelAliases = true;
          inAliases = false;
          currentAliasObjKey = "";
          continue;
        }

        if (inModelAliases) {
          if (currentIndent === 0) {
            inModelAliases = false;
            currentModelAliasKey = "";
          } else {
            const aliasHeaderMatch = trimmed.match(/^([a-zA-Z0-9_\-\.]+):\s*$/);
            if (aliasHeaderMatch) {
              currentModelAliasKey = aliasHeaderMatch[1].toLowerCase();
              continue;
            }
            if (currentModelAliasKey === lowerId) {
              const modelMatch = trimmed.match(/^model:\s*(.+)$/);
              if (modelMatch && !aliasTarget) {
                aliasTarget = modelMatch[1].replace(/^["']|["']$/g, "").split(/\s+#/)[0].trim();
              }
              const provMatch = trimmed.match(/^provider:\s*(.+)$/);
              if (provMatch && !provider) {
                provider = provMatch[1].replace(/^["']|["']$/g, "").split(/\s+#/)[0].trim();
              }
            }
            continue;
          }
        }

        // B. aliases: (model.aliases 또는 최상위)
        if (/^\s*aliases:\s*$/.test(line)) {
          inAliases = true;
          aliasesIndent = currentIndent;
          currentAliasObjKey = "";
          continue;
        }
        if (inAliases) {
          if (currentIndent <= aliasesIndent) {
            inAliases = false;
            currentAliasObjKey = "";
          } else {
            if (currentAliasObjKey && currentIndent > aliasObjIndent) {
              if (currentAliasObjKey === lowerId) {
                const modelMatch = trimmed.match(/^model:\s*(.+)$/);
                if (modelMatch && !aliasTarget) {
                  aliasTarget = modelMatch[1].replace(/^["']|["']$/g, "").split(/\s+#/)[0].trim();
                }
                const provMatch = trimmed.match(/^provider:\s*(.+)$/);
                if (provMatch && !provider) {
                  provider = provMatch[1].replace(/^["']|["']$/g, "").split(/\s+#/)[0].trim();
                }
              }
              continue;
            }
            currentAliasObjKey = "";

            const objHeaderMatch = trimmed.match(/^([a-zA-Z0-9_\-\.]+):\s*$/);
            if (objHeaderMatch) {
              currentAliasObjKey = objHeaderMatch[1].toLowerCase();
              aliasObjIndent = currentIndent;
              continue;
            }

            const match = trimmed.match(/^([a-zA-Z0-9_\-\.]+):\s*(.+)$/);
            if (match && match[1].toLowerCase() === lowerId && !aliasTarget) {
              const val = match[2].replace(/^["']|["']$/g, "").split(/\s+#/)[0].trim();
              if (val && !val.endsWith(":")) {
                aliasTarget = val;
              }
            }
          }
        }

        // C. model_routes:
        if (/model_routes:\s*$/.test(line)) {
          for (let j = i + 1; j < Math.min(i + 50, lines.length); j++) {
            const routeLine = lines[j];
            const routeTrim = routeLine.trim();
            if (/^\s{0,4}\S/.test(routeLine) && !routeTrim.startsWith("#") && !routeLine.includes("model_routes")) {
              break;
            }
            const rMatch = routeTrim.match(/^([a-zA-Z0-9_\-\.]+):\s*$/);
            if (rMatch && rMatch[1].toLowerCase() === lowerId) {
              for (let k = j + 1; k < Math.min(j + 8, lines.length); k++) {
                const sub = lines[k].trim();
                if (sub.startsWith("provider:") && !provider) {
                  provider = sub.slice("provider:".length).trim().replace(/^["']|["']$/g, "").trim();
                  break;
                }
              }
            }
          }
        }
      }

      if (aliasTarget && provider) break;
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

// LM Studio 대상 모델인지 확인 (로컬 127.0.0.1:1234 LM Studio만 해당, Basalt/custom/openrouter 등은 제외)
export function isLmStudioModel(modelId: string, target?: string, provider?: string): boolean {
  const lowerId = modelId.toLowerCase();
  const lowerTarget = (target || "").toLowerCase();
  const lowerProvider = (provider || "").toLowerCase();

  // provider가 명시되어 있고 lmstudio가 아니면(예: Basalt, custom, openrouter 등) LM Studio 로컬 로드 대상이 아님
  if (lowerProvider && lowerProvider !== "lmstudio") {
    return false;
  }
  if (lowerTarget.startsWith("openrouter/") || lowerTarget.startsWith("custom/")) {
    return false;
  }

  return (
    lowerProvider === "lmstudio" ||
    lowerTarget.startsWith("lmstudio/") ||
    lowerId === "qwen" ||
    lowerId === "gemma" ||
    lowerId === "coder"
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
