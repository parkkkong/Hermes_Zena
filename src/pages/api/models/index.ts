import type { NextApiRequest, NextApiResponse } from "next";
import fs from "fs";
import path from "path";
import {
  RESERVED_ALIAS_KEYS,
  YamlAnchorTarget,
  extractYamlAnchors,
  resolveAliasScalar,
} from "../../../server/lmStudio";

export type ModelOption = {
  id: string;
  name: string;
  root: string;
  description?: string;
};

type Data = {
  models: ModelOption[];
  error?: string;
};

// 잘 알려진 별칭 및 모델에 대한 친절한 표시명 생성 헬퍼
function formatAliasName(alias: string, target: string): { name: string; description: string } {
  const lAlias = alias.toLowerCase();
  const lTarget = target.toLowerCase();

  if (lAlias === "solar" || lTarget.includes("solar-mini")) {
    return {
      name: `☀️ ${alias} (Upstage Solar Mini 4)`,
      description: `한국어 특화 Solar Mini 모델 (${target})`,
    };
  }
  if (lAlias === "solar-pro" || lTarget.includes("solar-pro")) {
    return {
      name: `☀️ ${alias} (Upstage Solar Pro)`,
      description: `고지능 플래그십 Solar Pro 모델 (${target})`,
    };
  }
  if (lAlias === "qfn_coder" || lTarget.includes("iq1_m")) {
    return {
      name: `💻 ${alias} (Strata 3090 QFN Coder IQ1_M)`,
      description: `로컬 RTX 3090 Ti Strata 코딩 특화 MoE 모델 (${target})`,
    };
  }
  if (lAlias === "qfn_dq2" || lTarget.includes("iq2_xs")) {
    return {
      name: `⚡ ${alias} (Strata 3090 QFN IQ2_XS)`,
      description: `로컬 RTX 3090 Ti Strata 고속 하이브리드 MoE 모델 (${target})`,
    };
  }
  if (lAlias === "qfn_dq3" || lTarget.includes("strata") || lTarget.includes("iq3_xxs")) {
    return {
      name: `⚡ ${alias} (Strata 3090 QFN IQ3_XXS)`,
      description: `로컬 RTX 3090 Ti Strata 하이브리드 MoE 모델 (${target})`,
    };
  }
  if (lAlias === "qfn_dq8" || lTarget.includes("nvfp4") || lTarget.includes("dq8")) {
    return {
      name: `🚀 ${alias} (Basalt ${target})`,
      description: `Basalt 서버 구동 모델 (${target})`,
    };
  }
  if (lAlias.includes("exaone") || lTarget.includes("exaone")) {
    return {
      name: `🧠 ${alias} (LG K-EXAONE 2.5)`,
      description: `LG AI연구원 K-EXAONE 2.5 모델 (${target})`,
    };
  }
  if (lAlias === "coder" || lTarget.includes("coder")) {
    return {
      name: `💻 ${alias} (LM Studio Qwen Coder 30B)`,
      description: `코딩 및 프로그래밍 특화 모델 (${target})`,
    };
  }
  if (lAlias === "qwen" || lTarget === "lmstudio/qwen/qwen3.8-27b" || lTarget === "qwen/qwen3.8-27b") {
    return {
      name: `🖥️ ${alias} (LM Studio Qwen 3.8 27B)`,
      description: `PC 로컬 GPU로 구동되는 기본 고성능 모델 (${target})`,
    };
  }
  if (lAlias === "gemma" || lTarget.includes("gemma")) {
    return {
      name: `💎 ${alias} (LM Studio Gemma 4 26B)`,
      description: `Google Gemma 4 로컬 모델 (${target})`,
    };
  }
  if (lAlias === "spacebunny" || lTarget.includes("space-bunny")) {
    return {
      name: `🐰 ${alias} (OpenRouter Space Bunny)`,
      description: `스텔스 실험 모델 (${target})`,
    };
  }
  if (lAlias.includes("claude") || lTarget.includes("claude") || lTarget.includes("sonnet")) {
    return {
      name: `🎭 ${alias} (Anthropic Claude)`,
      description: `자연스러운 대화 및 추론 특화 Claude 모델 (${target})`,
    };
  }
  if (lAlias.includes("gpt") || lTarget.includes("gpt")) {
    return {
      name: `🌐 ${alias} (OpenAI GPT)`,
      description: `OpenAI 플래그십 모델 (${target})`,
    };
  }
  if (
    lAlias === "gemini3.8" ||
    lAlias.includes("gemini3.8") ||
    lAlias === "gemi3.8" ||
    lAlias.includes("gemi3.8") ||
    lTarget.includes("gemini-3.8")
  ) {
    return {
      name: `⚡ ${alias} (Google Gemini 3.8 Flash)`,
      description: `Google 차세대 초고속 플래시 모델 (${target})`,
    };
  }
  if (lAlias.includes("gemini") || lTarget.includes("gemini") || lAlias.startsWith("gemi")) {
    return {
      name: `⚡ ${alias} (Google Gemini)`,
      description: `초고속 멀티모달 Gemini 모델 (${target})`,
    };
  }
  if (lAlias.includes("deepseek") || lTarget.includes("deepseek")) {
    return {
      name: `🐋 ${alias} (DeepSeek ${target.split("/").pop() || target})`,
      description: `심층 추론 특화 DeepSeek 모델 (${target})`,
    };
  }

  if (lAlias === "coder" || lTarget.includes("coder")) {
    return {
      name: `💻 ${alias} (Qwen Coder)`,
      description: `코딩 및 프로그래밍 특화 모델 (${target})`,
    };
  }

  // 기본 커스텀 별칭 표시
  return {
    name: `✨ ${alias} (${target.split("/").pop() || target})`,
    description: `사용자 지정 별칭 모델 (${target})`,
  };
}

const YAML_OBJ_HEADER_RE = /^([a-zA-Z0-9_\-\.]+):\s*(?:&([a-zA-Z0-9_\-]+))?\s*(?:#.*)?$/;
const YAML_SINGLE_ENTRY_RE = /^([a-zA-Z0-9_\-\.]+):\s*(.+)$/;

type AliasBlockState = {
  entryIndent: number;
  currentObjKey: string;
};

function processAliasBlockLine(
  trimmed: string,
  currentIndent: number,
  state: AliasBlockState,
  anchors: Record<string, YamlAnchorTarget>,
  aliases: Record<string, string>,
  preserveExisting: boolean
): void {
  if (state.entryIndent === -1) {
    state.entryIndent = currentIndent;
  }

  // 중첩 객체(예: deepseek: / gemini3.8: &id001) 내부의 model: 필드 파싱
  if (state.currentObjKey && currentIndent > state.entryIndent) {
    const modelTargetMatch = trimmed.match(/^model:\s*(.+)$/);
    if (modelTargetMatch) {
      const val = resolveAliasScalar(modelTargetMatch[1], anchors);
      if (val && (!preserveExisting || !aliases[state.currentObjKey])) {
        aliases[state.currentObjKey] = val;
      }
    }
    return;
  }

  // 형제 엔트리 기준 들여쓰기가 아니면(예상치 못한 하위 블록 등) 무시
  if (currentIndent !== state.entryIndent) {
    return;
  }
  state.currentObjKey = "";

  // 객체 헤더를 단일 라인 엔트리보다 먼저 검사 (&id001 앵커 허용)
  const objHeader = trimmed.match(YAML_OBJ_HEADER_RE);
  if (objHeader) {
    const key = objHeader[1];
    if (!RESERVED_ALIAS_KEYS.has(key.toLowerCase())) {
      state.currentObjKey = key;
    }
    return;
  }

  const singleEntry = trimmed.match(YAML_SINGLE_ENTRY_RE);
  if (singleEntry) {
    const key = singleEntry[1];
    if (RESERVED_ALIAS_KEYS.has(key.toLowerCase())) {
      return;
    }
    const val = resolveAliasScalar(singleEntry[2], anchors);
    if (val && (!preserveExisting || !aliases[key])) {
      aliases[key] = val;
    }
  }
}

// config.yaml에서 model.aliases 블록 및 최상위 model_aliases 블록 파싱 (주석 및 YAML 앵커/별칭 포함)
function parseModelAliasesFromConfig(
  yamlText: string,
  sharedAnchors?: Record<string, YamlAnchorTarget>
): Record<string, string> {
  const lines = yamlText.split(/\r?\n/);
  const aliases: Record<string, string> = {};
  const anchors = { ...(sharedAnchors || {}), ...extractYamlAnchors(yamlText) };

  // 1. model: 아래의 aliases: 섹션 탐색 상태
  let inModel = false;
  let modelIndent = 0;
  let inModelSubAliases = false;
  let modelSubAliasesIndent = 0;
  const subAliasState: AliasBlockState = { entryIndent: -1, currentObjKey: "" };

  // 2. 최상위 aliases: 섹션 탐색 상태
  let inRootAliases = false;
  let rootAliasesIndent = 0;
  const rootAliasState: AliasBlockState = { entryIndent: -1, currentObjKey: "" };

  // 3. 최상위 model_aliases: 섹션 탐색 상태
  let inModelAliases = false;
  const modelAliasState: AliasBlockState = { entryIndent: -1, currentObjKey: "" };

  // 4. platforms.api_server.extra.model_routes 섹션 탐색 상태
  let inModelRoutes = false;
  let modelRoutesIndent = 0;
  const routeState: AliasBlockState = { entryIndent: -1, currentObjKey: "" };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    // 주석 또는 빈 줄 건너뛰기
    if (!trimmed || trimmed.startsWith("#")) continue;

    const currentIndent = line.search(/\S/);

    // [D] model_routes: 섹션 감지
    if (/^model_routes:\s*(?:#.*)?$/.test(trimmed)) {
      inModelRoutes = true;
      modelRoutesIndent = currentIndent;
      routeState.entryIndent = -1;
      routeState.currentObjKey = "";
      inModelAliases = false;
      inRootAliases = false;
      inModel = false;
      inModelSubAliases = false;
      continue;
    }

    if (inModelRoutes) {
      if (currentIndent <= modelRoutesIndent) {
        inModelRoutes = false;
        routeState.currentObjKey = "";
      } else {
        processAliasBlockLine(trimmed, currentIndent, routeState, anchors, aliases, true);
        continue;
      }
    }

    // [A] 최상위 model_aliases: 섹션 감지 (들여쓰기 0)
    if (/^model_aliases:\s*(?:#.*)?$/.test(trimmed) && currentIndent === 0) {
      inModelAliases = true;
      modelAliasState.entryIndent = -1;
      modelAliasState.currentObjKey = "";
      inModel = false;
      inModelSubAliases = false;
      inRootAliases = false;
      continue;
    }

    if (inModelAliases) {
      if (currentIndent === 0) {
        inModelAliases = false;
        modelAliasState.currentObjKey = "";
      } else {
        processAliasBlockLine(trimmed, currentIndent, modelAliasState, anchors, aliases, false);
        continue;
      }
    }

    // [B] 최상위 aliases: 섹션 감지 (들여쓰기 0)
    if (/^aliases:\s*(?:#.*)?$/.test(trimmed) && currentIndent === 0) {
      inRootAliases = true;
      rootAliasesIndent = currentIndent;
      rootAliasState.entryIndent = -1;
      rootAliasState.currentObjKey = "";
      inModel = false;
      inModelSubAliases = false;
      continue;
    }

    if (inRootAliases) {
      if (currentIndent <= rootAliasesIndent) {
        inRootAliases = false;
        rootAliasState.currentObjKey = "";
      } else {
        processAliasBlockLine(trimmed, currentIndent, rootAliasState, anchors, aliases, false);
        continue;
      }
    }

    // [C] model: 블록 내부의 aliases: 파싱
    if (!inModel) {
      const modelMatch = line.match(/^(\s*)model:\s*(?:#.*)?$/);
      if (modelMatch) {
        inModel = true;
        modelIndent = modelMatch[1].length;
      }
      continue;
    }

    // model 블록 범위를 벗어났는지 확인
    if (currentIndent <= modelIndent) {
      inModel = false;
      inModelSubAliases = false;
      subAliasState.currentObjKey = "";
      const modelMatch = line.match(/^(\s*)model:\s*(?:#.*)?$/);
      if (modelMatch) {
        inModel = true;
        modelIndent = modelMatch[1].length;
      }
      continue;
    }

    // model 블록 내부에서 aliases: 섹션 탐색
    if (!inModelSubAliases) {
      const aliasMatch = line.match(/^(\s+)aliases:\s*(?:#.*)?$/);
      if (aliasMatch) {
        inModelSubAliases = true;
        modelSubAliasesIndent = aliasMatch[1].length;
        subAliasState.entryIndent = -1;
        subAliasState.currentObjKey = "";
      }
      continue;
    }

    // model.aliases 범위를 벗어났는지 확인
    if (currentIndent <= modelSubAliasesIndent) {
      inModelSubAliases = false;
      subAliasState.currentObjKey = "";
      continue;
    }

    processAliasBlockLine(trimmed, currentIndent, subAliasState, anchors, aliases, false);
  }

  return aliases;
}

// 기본 권장 별칭 화이트리스트 (설정이나 게이트웨이 어디서도 별칭을 못 찾았을 때의 안전 폴백)
const DEFAULT_KNOWN_ALIASES = ["solar", "qwen", "gemma", "coder", "qfn_dq2", "qfn_dq3", "qfn_coder", "qfn_dq8", "exaone2.5", "gemini3.8"];

function reorderAliasKeys(keys: string[]): string[] {
  const result = [...keys];
  const deepseekIdx = result.findIndex((k) => k.toLowerCase() === "deepseek");
  const basaltIdx = result.findIndex((k) => k.toLowerCase() === "qfn_dq8");
  if (deepseekIdx !== -1 && basaltIdx !== -1 && deepseekIdx < basaltIdx) {
    [result[deepseekIdx], result[basaltIdx]] = [result[basaltIdx], result[deepseekIdx]];
  }
  return result;
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<Data>
) {
  try {
    const localAppData = process.env.LOCALAPPDATA || "C:\\Users\\zenabyss\\AppData\\Local";
    const zenaConfigPath = path.join(localAppData, "hermes", "profiles", "zena", "config.yaml");
    const rootConfigPath = path.join(localAppData, "hermes", "config.yaml");

    let parsedAliases: Record<string, string> = {};
    const sharedAnchors: Record<string, YamlAnchorTarget> = {};

    const rootContent = fs.existsSync(rootConfigPath)
      ? fs.readFileSync(rootConfigPath, "utf-8")
      : "";
    const zenaContent = fs.existsSync(zenaConfigPath)
      ? fs.readFileSync(zenaConfigPath, "utf-8")
      : "";

    if (rootContent) {
      Object.assign(sharedAnchors, extractYamlAnchors(rootContent));
    }
    if (zenaContent) {
      Object.assign(sharedAnchors, extractYamlAnchors(zenaContent));
    }

    // 1. 루트 config.yaml의 별칭을 베이스로 로드
    if (rootContent) {
      parsedAliases = {
        ...parsedAliases,
        ...parseModelAliasesFromConfig(rootContent, sharedAnchors),
      };
    }

    // 2. zena 프로필의 config.yaml에 등록된 별칭이 있다면 병합/오버라이드
    if (zenaContent) {
      parsedAliases = {
        ...parsedAliases,
        ...parseModelAliasesFromConfig(zenaContent, sharedAnchors),
      };
    }

    // 사용자가 config.yaml에 등록한 별칭(aliases)이 있다면 별칭 모델만 리스팅!
    const aliasKeys = reorderAliasKeys(Object.keys(parsedAliases));
    if (aliasKeys.length > 0) {
      const models: ModelOption[] = aliasKeys.map((alias) => {
        const target = parsedAliases[alias];
        const formatted = formatAliasName(alias, target);
        return {
          id: alias,
          name: formatted.name,
          root: target,
          description: formatted.description,
        };
      });

      return res.status(200).json({ models });
    }

    // 3. 파일 파싱에서 별칭을 못 찾은 경우 게이트웨이 호출하되,
    // 무차별 노출이 아니라 DEFAULT_KNOWN_ALIASES 화이트리스트에 부합하는 별칭만 선별 리스팅!
    const response = await fetch("http://localhost:8643/p/zena/v1/models", {
      headers: {
        Authorization: "Bearer zena-local-api-key-2026",
      },
    });

    if (!response.ok) {
      throw new Error(`Hermes models API failed with status ${response.status}`);
    }

    const json = await response.json();
    const rawList: Array<{ id: string; root: string }> = json.data || [];
    
    // 별칭 화이트리스트 필터링: 임의의 직결 라우트(gemini, claude, gpt 등)는 제외하고 별칭만 노출
    const filtered = rawList.filter((m) => DEFAULT_KNOWN_ALIASES.includes(m.id.toLowerCase()));

    const models: ModelOption[] = (filtered.length > 0 ? filtered : rawList.slice(0, 4)).map((m) => {
      const formatted = formatAliasName(m.id, m.root || m.id);
      return {
        id: m.id,
        name: formatted.name,
        root: m.root,
        description: formatted.description,
      };
    });

    res.status(200).json({ models });
  } catch (error) {
    console.error("Failed to load model aliases / gateway models:", error);
    // 긴급 폴백: 등록된 기본 5대 별칭만 리턴
    res.status(200).json({
      models: [
        { id: "solar", name: "☀️ solar (Upstage Solar Mini 4)", root: "openrouter/upstage/solar-mini4" },
        { id: "qwen", name: "🖥️ qwen (LM Studio Qwen 3.8 27B)", root: "lmstudio/qwen/qwen3.8-27b" },
        { id: "gemma", name: "💎 gemma (LM Studio Gemma 4 26B)", root: "lmstudio/google/gemma-4-26b-a4b" },
        { id: "coder", name: "💻 coder (LM Studio Qwen Coder 30B)", root: "lmstudio/qwen/qwen3-coder-30b" },
        { id: "QFN_DQ8", name: "🚀 QFN_DQ8 (Basalt Qwen3.8-FN-NVFP4-DQ8)", root: "Basalt/Qwen3.8-FN-NVFP4-DQ8" },
      ],
    });
  }
}
