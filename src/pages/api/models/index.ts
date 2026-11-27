import type { NextApiRequest, NextApiResponse } from "next";
import fs from "fs";
import path from "path";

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
  if (lAlias === "gemi3.8" || lTarget.includes("gemini-3.8") || lAlias.includes("gemi3.8")) {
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
  if (lAlias.includes("erine") || lAlias.includes("ernie") || lTarget.includes("ernie")) {
    return {
      name: `🐼 ${alias} (Baidu ERNIE-5.5-Flash-Preview Free)`,
      description: `1M 컨텍스트 무료 Baidu ERNIE 5.5 Flash 모델 (${target})`,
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

// config.yaml에서 model.aliases 블록 및 최상위 model_aliases 블록 파싱 (주석 제외)
function parseModelAliasesFromConfig(yamlText: string): Record<string, string> {
  const lines = yamlText.split(/\r?\n/);
  const aliases: Record<string, string> = {};

    // 1. model: 아래의 aliases: 섹션 탐색 상태
  let inModel = false;
  let modelIndent = 0;
  let inModelSubAliases = false;
  let modelSubAliasesIndent = 0;
  let currentSubAliasObjKey = "";
  let subAliasObjIndent = 0;

  // 2. 최상위 aliases: 섹션 탐색 상태
  let inRootAliases = false;
  let rootAliasesIndent = 0;
  let currentRootAliasObjKey = "";
  let rootAliasObjIndent = 0;

  // 3. 최상위 model_aliases: 섹션 탐색 상태 (하위 구조: alias -> model: target)
  let inModelAliases = false;
  let currentModelAliasKey = "";
  let modelAliasesEntryIndent = 0;

  // 4. platforms.api_server.extra.model_routes 섹션 탐색 상태
  let inModelRoutes = false;
  let modelRoutesIndent = 0;
  let currentRouteKey = "";
  let routeEntryIndent = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    // 주석 또는 빈 줄 건너뛰기
    if (!trimmed || trimmed.startsWith("#")) continue;

    const currentIndent = line.search(/\S/);

    // [D] model_routes: 섹션 감지
    if (/^model_routes:\s*$/.test(trimmed)) {
      inModelRoutes = true;
      modelRoutesIndent = currentIndent;
      currentRouteKey = "";
      inModelAliases = false;
      inRootAliases = false;
      inModel = false;
      inModelSubAliases = false;
      continue;
    }

    if (inModelRoutes) {
      if (currentIndent <= modelRoutesIndent) {
        inModelRoutes = false;
        currentRouteKey = "";
      } else {
        const headerMatch = trimmed.match(/^([a-zA-Z0-9_\-\.]+):\s*$/);
        if (headerMatch && (!currentRouteKey || currentIndent <= routeEntryIndent)) {
          currentRouteKey = headerMatch[1];
          routeEntryIndent = currentIndent;
          continue;
        }
        if (currentRouteKey && currentIndent > routeEntryIndent) {
          const modelTargetMatch = trimmed.match(/^model:\s*(.+)$/);
          if (modelTargetMatch) {
            const val = modelTargetMatch[1].replace(/^["']|["']$/g, "").split(/\s+#/)[0].trim();
            if (val && !aliases[currentRouteKey]) {
              aliases[currentRouteKey] = val;
            }
          }
        }
        continue;
      }
    }

    // [A] 최상위 model_aliases: 섹션 감지 (들여쓰기 0)
    if (/^model_aliases:\s*$/.test(trimmed) && currentIndent === 0) {
      inModelAliases = true;
      inModel = false;
      inModelSubAliases = false;
      inRootAliases = false;
      currentModelAliasKey = "";
      continue;
    }

    if (inModelAliases) {
      if (currentIndent === 0) {
        inModelAliases = false;
        currentModelAliasKey = "";
      } else {
        const singleLineMatch = trimmed.match(/^([a-zA-Z0-9_\-\.]+):\s*(.+)$/);
        if (singleLineMatch && (!currentModelAliasKey || currentIndent <= modelAliasesEntryIndent)) {
          const key = singleLineMatch[1];
          const val = singleLineMatch[2].replace(/^["']|["']$/g, "").split(/\s+#/)[0].trim();
          if (val && !val.endsWith(":")) {
            aliases[key] = val;
            currentModelAliasKey = "";
            modelAliasesEntryIndent = currentIndent;
            continue;
          }
        }

        const aliasHeaderMatch = trimmed.match(/^([a-zA-Z0-9_\-\.]+):\s*$/);
        if (aliasHeaderMatch && (!currentModelAliasKey || currentIndent <= modelAliasesEntryIndent)) {
          currentModelAliasKey = aliasHeaderMatch[1];
          modelAliasesEntryIndent = currentIndent;
          continue;
        }

        if (currentModelAliasKey && currentIndent > modelAliasesEntryIndent) {
          const modelTargetMatch = trimmed.match(/^model:\s*(.+)$/);
          if (modelTargetMatch) {
            const val = modelTargetMatch[1].replace(/^["']|["']$/g, "").split(/\s+#/)[0].trim();
            if (val) {
              aliases[currentModelAliasKey] = val;
            }
          }
        }
        continue;
      }
    }

    // [B] 최상위 aliases: 섹션 감지 (들여쓰기 0)
    if (/^aliases:\s*$/.test(trimmed) && currentIndent === 0) {
      inRootAliases = true;
      rootAliasesIndent = currentIndent;
      currentRootAliasObjKey = "";
      inModel = false;
      inModelSubAliases = false;
      continue;
    }

    if (inRootAliases) {
      if (currentIndent <= rootAliasesIndent) {
        inRootAliases = false;
        currentRootAliasObjKey = "";
      } else {
        if (currentRootAliasObjKey && currentIndent > rootAliasObjIndent) {
          const modelTargetMatch = trimmed.match(/^model:\s*(.+)$/);
          if (modelTargetMatch) {
            const val = modelTargetMatch[1].replace(/^["']|["']$/g, "").split(/\s+#/)[0].trim();
            if (val) {
              aliases[currentRootAliasObjKey] = val;
            }
          }
          continue;
        }
        currentRootAliasObjKey = "";

        const objHeader = trimmed.match(/^([a-zA-Z0-9_\-\.]+):\s*$/);
        if (objHeader) {
          currentRootAliasObjKey = objHeader[1];
          rootAliasObjIndent = currentIndent;
          continue;
        }

        const entry = trimmed.match(/^([a-zA-Z0-9_\-\.]+):\s*(.+)$/);
        if (entry) {
          const key = entry[1];
          const val = entry[2].replace(/^["']|["']$/g, "").split(/\s+#/)[0].trim();
          if (val && !val.endsWith(":")) {
            aliases[key] = val;
          }
        }
        continue;
      }
    }

    // [C] model: 블록 내부의 aliases: 파싱
    if (!inModel) {
      const modelMatch = line.match(/^(\s*)model:\s*$/);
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
      currentSubAliasObjKey = "";
      const modelMatch = line.match(/^(\s*)model:\s*$/);
      if (modelMatch) {
        inModel = true;
        modelIndent = modelMatch[1].length;
      }
      continue;
    }

    // model 블록 내부에서 aliases: 섹션 탐색
    if (!inModelSubAliases) {
      const aliasMatch = line.match(/^(\s+)aliases:\s*$/);
      if (aliasMatch) {
        inModelSubAliases = true;
        modelSubAliasesIndent = aliasMatch[1].length;
        currentSubAliasObjKey = "";
      }
      continue;
    }

    // model.aliases 범위를 벗어났는지 확인
    if (currentIndent <= modelSubAliasesIndent) {
      inModelSubAliases = false;
      currentSubAliasObjKey = "";
      continue;
    }

    // model.aliases 하위에서 중첩 객체(예: deepseek: \n model: ...) 내부를 읽고 있는 경우
    if (currentSubAliasObjKey && currentIndent > subAliasObjIndent) {
      const modelTargetMatch = trimmed.match(/^model:\s*(.+)$/);
      if (modelTargetMatch) {
        const val = modelTargetMatch[1].replace(/^["']|["']$/g, "").split(/\s+#/)[0].trim();
        if (val) {
          aliases[currentSubAliasObjKey] = val;
        }
      }
      continue;
    }
    currentSubAliasObjKey = "";

    // model.aliases 하위에서 중첩 객체 헤더(예: deepseek:) 감지
    const subObjHeader = trimmed.match(/^([a-zA-Z0-9_\-\.]+):\s*$/);
    if (subObjHeader) {
      currentSubAliasObjKey = subObjHeader[1];
      subAliasObjIndent = currentIndent;
      continue;
    }

    // model.aliases 단일 라인 엔트리 파싱 (예: solar: openrouter/upstage/solar-mini4)
    const subEntry = trimmed.match(/^([a-zA-Z0-9_\-\.]+):\s*(.+)$/);
    if (subEntry) {
      const key = subEntry[1];
      const val = subEntry[2].replace(/^["']|["']$/g, "").split(/\s+#/)[0].trim();
      if (val && !val.endsWith(":")) {
        aliases[key] = val;
      }
    }
  }

  return aliases;
}

// 기본 권장 별칭 화이트리스트 (설정이나 게이트웨이 어디서도 별칭을 못 찾았을 때의 안전 폴백)
const DEFAULT_KNOWN_ALIASES = ["solar", "erine5.5", "qwen", "gemma", "coder", "deepseek", "exaone2.5", "qfn_dq8"];

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<Data>
) {
  try {
    const localAppData = process.env.LOCALAPPDATA || "C:\\Users\\zenabyss\\AppData\\Local";
    const zenaConfigPath = path.join(localAppData, "hermes", "profiles", "zena", "config.yaml");
    const rootConfigPath = path.join(localAppData, "hermes", "config.yaml");

    let parsedAliases: Record<string, string> = {};

    // 1. 루트 config.yaml의 별칭을 베이스로 로드
    if (fs.existsSync(rootConfigPath)) {
      const rootContent = fs.readFileSync(rootConfigPath, "utf-8");
      parsedAliases = { ...parsedAliases, ...parseModelAliasesFromConfig(rootContent) };
    }

    // 2. zena 프로필의 config.yaml에 등록된 별칭이 있다면 병합/오버라이드
    if (fs.existsSync(zenaConfigPath)) {
      const zenaContent = fs.readFileSync(zenaConfigPath, "utf-8");
      parsedAliases = { ...parsedAliases, ...parseModelAliasesFromConfig(zenaContent) };
    }

    // 사용자가 config.yaml에 등록한 별칭(aliases)이 있다면 별칭 모델만 리스팅!
    const aliasKeys = Object.keys(parsedAliases);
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
        { id: "deepseek", name: "🐋 deepseek (DeepSeek DeepSeek-V4-Flash)", root: "DeepSeek-V4-Flash" },
      ],
    });
  }
}
