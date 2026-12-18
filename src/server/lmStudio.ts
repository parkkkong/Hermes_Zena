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

export type YamlAnchorTarget = {
  model?: string;
  provider?: string;
};

export const RESERVED_ALIAS_KEYS = new Set([
  "model",
  "provider",
  "base_url",
  "api_key",
  "api_mode",
  "context_length",
  "default",
  "extra",
  "direct_model_requests",
  "key",
]);

const YAML_OBJ_HEADER_RE = /^([a-zA-Z0-9_\-\.]+):\s*(?:&([a-zA-Z0-9_\-]+))?\s*(?:#.*)?$/;
const YAML_SINGLE_ENTRY_RE = /^([a-zA-Z0-9_\-\.]+):\s*(.+)$/;

export function cleanYamlScalar(raw: string): string {
  return raw
    .split(/\s+#/)[0]
    .trim()
    .replace(/^["']|["']$/g, "")
    .trim();
}

export function extractYamlAnchors(yamlText: string): Record<string, YamlAnchorTarget> {
  const lines = yamlText.split(/\r?\n/);
  const anchors: Record<string, YamlAnchorTarget> = {};

  let activeAnchor = "";
  let activeAnchorIndent = -1;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    const currentIndent = line.search(/\S/);

    if (activeAnchor) {
      if (currentIndent <= activeAnchorIndent) {
        activeAnchor = "";
        activeAnchorIndent = -1;
      } else {
        const modelMatch = trimmed.match(/^model:\s*(.+)$/);
        if (modelMatch) {
          const val = cleanYamlScalar(modelMatch[1]);
          if (val && !val.startsWith("&") && !val.startsWith("*")) {
            anchors[activeAnchor] = { ...anchors[activeAnchor], model: val };
          }
        }
        const provMatch = trimmed.match(/^provider:\s*(.+)$/);
        if (provMatch) {
          const val = cleanYamlScalar(provMatch[1]);
          if (val && !val.startsWith("&") && !val.startsWith("*")) {
            anchors[activeAnchor] = { ...anchors[activeAnchor], provider: val };
          }
        }
        continue;
      }
    }

    const blockAnchorMatch = trimmed.match(
      /^([a-zA-Z0-9_\-\.]+):\s*&([a-zA-Z0-9_\-]+)\s*(?:#.*)?$/
    );
    if (blockAnchorMatch) {
      activeAnchor = blockAnchorMatch[2];
      activeAnchorIndent = currentIndent;
      if (!anchors[activeAnchor]) {
        anchors[activeAnchor] = {};
      }
      continue;
    }

    const inlineAnchorMatch = trimmed.match(
      /^[a-zA-Z0-9_\-\.]+:\s*&([a-zA-Z0-9_\-]+)\s+([^#\s].*)$/
    );
    if (inlineAnchorMatch) {
      const val = cleanYamlScalar(inlineAnchorMatch[2]);
      if (val && !val.endsWith(":") && !val.startsWith("&") && !val.startsWith("*")) {
        anchors[inlineAnchorMatch[1]] = { model: val };
      }
    }
  }

  return anchors;
}

export function resolveAliasScalar(
  rawVal: string,
  anchors: Record<string, YamlAnchorTarget>
): string | null {
  const val = cleanYamlScalar(rawVal);
  if (!val || val.endsWith(":")) {
    return null;
  }

  const aliasRefMatch = val.match(/^\*([a-zA-Z0-9_\-]+)$/);
  if (aliasRefMatch) {
    return anchors[aliasRefMatch[1]]?.model || null;
  }

  const inlineAnchorMatch = val.match(/^&([a-zA-Z0-9_\-]+)\s+(.+)$/);
  if (inlineAnchorMatch) {
    const inner = cleanYamlScalar(inlineAnchorMatch[2]);
    return inner && !inner.startsWith("&") && !inner.startsWith("*") ? inner : null;
  }

  if (val.startsWith("&") || val.startsWith("*")) {
    return null;
  }

  return val;
}

function resolveAnchorTarget(
  rawVal: string,
  anchors: Record<string, YamlAnchorTarget>
): YamlAnchorTarget | null {
  const val = cleanYamlScalar(rawVal);
  const aliasRefMatch = val.match(/^\*([a-zA-Z0-9_\-]+)$/);
  if (aliasRefMatch) {
    return anchors[aliasRefMatch[1]] || null;
  }
  return null;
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

    const fileContents = candidateFiles.map((filePath) => fs.readFileSync(filePath, "utf-8"));
    const sharedAnchors: Record<string, YamlAnchorTarget> = {};
    // 루트 -> zena 순서로 앵커 병합
    for (let idx = fileContents.length - 1; idx >= 0; idx--) {
      Object.assign(sharedAnchors, extractYamlAnchors(fileContents[idx]));
    }

    let aliasTarget = "";
    let provider = "";
    const lowerId = modelId.toLowerCase();

    for (const content of fileContents) {
      const lines = content.split(/\r?\n/);

      // 1. aliases 섹션 확인
      let inAliases = false;
      let aliasesIndent = 0;
      let aliasEntryIndent = -1;
      let currentAliasObjKey = "";

      let inModelAliases = false;
      let modelAliasEntryIndent = -1;
      let currentModelAliasKey = "";

      let inModelRoutes = false;
      let modelRoutesIndent = 0;
      let routeEntryIndent = -1;
      let currentRouteKey = "";

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#")) continue;
        const currentIndent = line.search(/\S/);

        // A. model_aliases: (최상위)
        if (/^model_aliases:\s*(?:#.*)?$/.test(trimmed) && currentIndent === 0) {
          inModelAliases = true;
          modelAliasEntryIndent = -1;
          currentModelAliasKey = "";
          inAliases = false;
          inModelRoutes = false;
          continue;
        }

        if (inModelAliases) {
          if (currentIndent === 0) {
            inModelAliases = false;
            currentModelAliasKey = "";
          } else {
            if (modelAliasEntryIndent === -1) {
              modelAliasEntryIndent = currentIndent;
            }
            if (currentModelAliasKey && currentIndent > modelAliasEntryIndent) {
              if (currentModelAliasKey === lowerId) {
                const modelMatch = trimmed.match(/^model:\s*(.+)$/);
                if (modelMatch && !aliasTarget) {
                  const resolved = resolveAliasScalar(modelMatch[1], sharedAnchors);
                  if (resolved) aliasTarget = resolved;
                }
                const provMatch = trimmed.match(/^provider:\s*(.+)$/);
                if (provMatch && !provider) {
                  const cleanProv = cleanYamlScalar(provMatch[1]);
                  if (cleanProv && !cleanProv.startsWith("&") && !cleanProv.startsWith("*")) {
                    provider = cleanProv;
                  }
                }
              }
              continue;
            }
            if (currentIndent !== modelAliasEntryIndent) continue;
            currentModelAliasKey = "";

            const aliasHeaderMatch = trimmed.match(YAML_OBJ_HEADER_RE);
            if (aliasHeaderMatch) {
              const key = aliasHeaderMatch[1].toLowerCase();
              if (!RESERVED_ALIAS_KEYS.has(key)) {
                currentModelAliasKey = key;
              }
              continue;
            }

            const singleMatch = trimmed.match(YAML_SINGLE_ENTRY_RE);
            if (singleMatch && singleMatch[1].toLowerCase() === lowerId) {
              const anchorObj = resolveAnchorTarget(singleMatch[2], sharedAnchors);
              if (anchorObj) {
                if (!aliasTarget && anchorObj.model) aliasTarget = anchorObj.model;
                if (!provider && anchorObj.provider) provider = anchorObj.provider;
              } else {
                const resolved = resolveAliasScalar(singleMatch[2], sharedAnchors);
                if (resolved && !aliasTarget) aliasTarget = resolved;
              }
            }
            continue;
          }
        }

        // B. aliases: (model.aliases 또는 최상위)
        if (/^\s*aliases:\s*(?:#.*)?$/.test(line)) {
          inAliases = true;
          aliasesIndent = currentIndent;
          aliasEntryIndent = -1;
          currentAliasObjKey = "";
          inModelRoutes = false;
          continue;
        }
        if (inAliases) {
          if (currentIndent <= aliasesIndent) {
            inAliases = false;
            currentAliasObjKey = "";
          } else {
            if (aliasEntryIndent === -1) {
              aliasEntryIndent = currentIndent;
            }
            if (currentAliasObjKey && currentIndent > aliasEntryIndent) {
              if (currentAliasObjKey === lowerId) {
                const modelMatch = trimmed.match(/^model:\s*(.+)$/);
                if (modelMatch && !aliasTarget) {
                  const resolved = resolveAliasScalar(modelMatch[1], sharedAnchors);
                  if (resolved) aliasTarget = resolved;
                }
                const provMatch = trimmed.match(/^provider:\s*(.+)$/);
                if (provMatch && !provider) {
                  const cleanProv = cleanYamlScalar(provMatch[1]);
                  if (cleanProv && !cleanProv.startsWith("&") && !cleanProv.startsWith("*")) {
                    provider = cleanProv;
                  }
                }
              }
              continue;
            }
            if (currentIndent !== aliasEntryIndent) continue;
            currentAliasObjKey = "";

            const objHeaderMatch = trimmed.match(YAML_OBJ_HEADER_RE);
            if (objHeaderMatch) {
              const key = objHeaderMatch[1].toLowerCase();
              if (!RESERVED_ALIAS_KEYS.has(key)) {
                currentAliasObjKey = key;
              }
              continue;
            }

            const match = trimmed.match(YAML_SINGLE_ENTRY_RE);
            if (match && match[1].toLowerCase() === lowerId) {
              const anchorObj = resolveAnchorTarget(match[2], sharedAnchors);
              if (anchorObj) {
                if (!aliasTarget && anchorObj.model) aliasTarget = anchorObj.model;
                if (!provider && anchorObj.provider) provider = anchorObj.provider;
              } else if (!aliasTarget) {
                const resolved = resolveAliasScalar(match[2], sharedAnchors);
                if (resolved) aliasTarget = resolved;
              }
            }
            continue;
          }
        }

        // C. model_routes:
        if (/^model_routes:\s*(?:#.*)?$/.test(trimmed)) {
          inModelRoutes = true;
          modelRoutesIndent = currentIndent;
          routeEntryIndent = -1;
          currentRouteKey = "";
          continue;
        }
        if (inModelRoutes) {
          if (currentIndent <= modelRoutesIndent) {
            inModelRoutes = false;
            currentRouteKey = "";
          } else {
            if (routeEntryIndent === -1) {
              routeEntryIndent = currentIndent;
            }
            if (currentRouteKey && currentIndent > routeEntryIndent) {
              if (currentRouteKey === lowerId) {
                const modelMatch = trimmed.match(/^model:\s*(.+)$/);
                if (modelMatch && !aliasTarget) {
                  const resolved = resolveAliasScalar(modelMatch[1], sharedAnchors);
                  if (resolved) aliasTarget = resolved;
                }
                const provMatch = trimmed.match(/^provider:\s*(.+)$/);
                if (provMatch && !provider) {
                  const cleanProv = cleanYamlScalar(provMatch[1]);
                  if (cleanProv && !cleanProv.startsWith("&") && !cleanProv.startsWith("*")) {
                    provider = cleanProv;
                  }
                }
              }
              continue;
            }
            if (currentIndent !== routeEntryIndent) continue;
            currentRouteKey = "";

            const rHeader = trimmed.match(YAML_OBJ_HEADER_RE);
            if (rHeader) {
              const key = rHeader[1].toLowerCase();
              if (!RESERVED_ALIAS_KEYS.has(key)) {
                currentRouteKey = key;
              }
              continue;
            }

            const rSingle = trimmed.match(YAML_SINGLE_ENTRY_RE);
            if (rSingle && rSingle[1].toLowerCase() === lowerId) {
              const anchorObj = resolveAnchorTarget(rSingle[2], sharedAnchors);
              if (anchorObj) {
                if (!aliasTarget && anchorObj.model) aliasTarget = anchorObj.model;
                if (!provider && anchorObj.provider) provider = anchorObj.provider;
              } else if (!aliasTarget) {
                const resolved = resolveAliasScalar(rSingle[2], sharedAnchors);
                if (resolved) aliasTarget = resolved;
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

// 3090 Ti VRAM 배타 제어: LM Studio 모델 로드 전 Strata(:8081)와 ComfyUI(:8190) 언로드
async function evacuate3090ForLmStudio(): Promise<void> {
  let evacuated = false;
  // 1. Strata QFN_DQ3 (:8081)
  try {
    const stRes = await fetch("http://127.0.0.1:8081/v1/status", {
      signal: AbortSignal.timeout(2000),
    });
    if (stRes.ok) {
      const st = await stRes.json();
      if (st?.loaded) {
        console.log("[LM Studio] 3090 Ti VRAM 확보를 위해 Strata(:8081) 언로드 요청...");
        await fetch("http://127.0.0.1:8081/v1/unload", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
          signal: AbortSignal.timeout(25000),
        });
        evacuated = true;
      }
    }
  } catch {
    // Strata 미실행 시 무시
  }

  // 2. ComfyUI 3090 (:8190)
  try {
    const cRes = await fetch("http://127.0.0.1:8190/free", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ unload_models: true, free_memory: true }),
      signal: AbortSignal.timeout(3000),
    });
    if (cRes.ok) {
      console.log("[LM Studio] 3090 Ti VRAM 확보를 위해 ComfyUI(:8190) VRAM 해제 요청 완료.");
      evacuated = true;
    }
  } catch {
    // ComfyUI 미실행 시 무시
  }

  if (evacuated) {
    await new Promise((r) => setTimeout(r, 1500));
  }
}

const lmGlobal = globalThis as typeof globalThis & {
  __zenaLmInFlightLoads?: Map<string, Promise<{ success: boolean; message: string }>>;
};
const inFlightLmLoads = (lmGlobal.__zenaLmInFlightLoads ??= new Map());

async function isModelKeyAlreadyLoaded(modelKey: string): Promise<boolean> {
  const loadedList = await getLoadedLmStudioModels();
  const lowerKey = modelKey.toLowerCase();
  return loadedList.some((lm) => {
    const lmId = lm.id.toLowerCase();
    return lmId === lowerKey || lmId.includes(lowerKey) || lowerKey.includes(lmId);
  });
}

// LM Studio 모델 로드 (single-flight 락 + REST API 우선, 폴백 전 재확인으로 중복 인스턴스 로드 방지)
export async function loadLmStudioModel(modelKey: string): Promise<{ success: boolean; message: string }> {
  const normKey = modelKey.trim().toLowerCase();
  const existing = inFlightLmLoads.get(normKey);
  if (existing) {
    console.log(`[LM Studio] 이미 진행 중인 로드 대기(중복 방지): ${modelKey}`);
    return existing;
  }

  const promise = (async (): Promise<{ success: boolean; message: string }> => {
    if (await isModelKeyAlreadyLoaded(modelKey)) {
      return { success: true, message: `이미 로드됨: ${modelKey}` };
    }

    await evacuate3090ForLmStudio();
    console.log(`[LM Studio] 모델 로드 시도: ${modelKey}`);

    // 1. REST API 우선 (60초 타임아웃)
    let restErrMsg = "";
    try {
      const res = await fetch("http://127.0.0.1:1234/api/v1/models/load", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: modelKey }),
        signal: AbortSignal.timeout(60000),
      });
      if (res.ok) {
        return { success: true, message: `REST API load 성공: ${modelKey}` };
      }
      const errBody = await res.text();
      restErrMsg = `REST API load 실패 (${res.status}): ${errBody}`;
      console.warn(`[LM Studio] ${restErrMsg}`);
    } catch (restErr: any) {
      restErrMsg = restErr.message || String(restErr);
      console.warn(`[LM Studio REST API load 실패]:`, restErrMsg);
    }

    // 폴백 전 이미 로드 완료됐는지 반드시 재확인 (중복 인스턴스 방지)
    if (await isModelKeyAlreadyLoaded(modelKey)) {
      console.log(`[LM Studio] REST 오류 후 재확인 결과 이미 로드 완료: ${modelKey}`);
      return { success: true, message: `이미 로드 완료 확인: ${modelKey}` };
    }

    // 2. CLI lms load 폴백 (60초 타임아웃)
    try {
      const { stdout, stderr } = await execAsync(`lms load "${modelKey}" -y`, {
        timeout: 60000,
      });
      console.log(`[LM Studio CLI load output]:`, stdout || stderr);
      return { success: true, message: `lms load 성공: ${modelKey}` };
    } catch (cliErr: any) {
      if (await isModelKeyAlreadyLoaded(modelKey)) {
        return { success: true, message: `CLI 오류 후 재확인 결과 로드 완료: ${modelKey}` };
      }
      return {
        success: false,
        message: `LM Studio 로드 실패 (REST: ${restErrMsg} / CLI: ${cliErr.message})`,
      };
    }
  })().finally(() => {
    inFlightLmLoads.delete(normKey);
  });

  inFlightLmLoads.set(normKey, promise);
  return promise;
}
