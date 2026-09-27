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
  if (lAlias === "qwen" || lTarget.includes("qwen")) {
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
  if (lAlias.includes("gemini") || lTarget.includes("gemini")) {
    return {
      name: `⚡ ${alias} (Google Gemini)`,
      description: `초고속 멀티모달 Gemini 모델 (${target})`,
    };
  }
  if (lAlias.includes("deepseek") || lTarget.includes("deepseek")) {
    return {
      name: `🐋 ${alias} (DeepSeek)`,
      description: `심층 추론 특화 DeepSeek 모델 (${target})`,
    };
  }

  // 기본 커스텀 별칭 표시
  return {
    name: `✨ ${alias} (${target.split("/").pop() || target})`,
    description: `사용자 지정 별칭 모델 (${target})`,
  };
}

// config.yaml에서 aliases: 및 model_aliases: 블록 파싱
function parseAliasesFromConfig(yamlText: string): Record<string, string> {
  const lines = yamlText.split(/\r?\n/);
  const aliases: Record<string, string> = {};
  let inAliases = false;
  let indent = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    const match = line.match(/^(\s*)(aliases|model_aliases):\s*$/);
    if (match) {
      inAliases = true;
      indent = match[1].length;
      continue;
    }

    if (inAliases) {
      const lineIndent = line.search(/\S/);
      if (lineIndent <= indent) {
        inAliases = false;
        const nextMatch = line.match(/^(\s*)(aliases|model_aliases):\s*$/);
        if (nextMatch) {
          inAliases = true;
          indent = nextMatch[1].length;
        }
        continue;
      }
      const entry = trimmed.match(/^([a-zA-Z0-9_\-\.]+):\s*(.+)$/);
      if (entry) {
        const key = entry[1];
        let val = entry[2].replace(/^["']|["']$/g, "").trim();
        val = val.split(/\s+#/)[0].trim();
        aliases[key] = val;
      }
    }
  }
  return aliases;
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<Data>
) {
  try {
    const configPath = path.join(
      process.env.LOCALAPPDATA || "C:\\Users\\zenabyss\\AppData\\Local",
      "hermes",
      "config.yaml"
    );

    let parsedAliases: Record<string, string> = {};

    if (fs.existsSync(configPath)) {
      const content = fs.readFileSync(configPath, "utf-8");
      parsedAliases = parseAliasesFromConfig(content);
    }

    // 만약 사용자가 config.yaml에 등록한 별칭(aliases)이 있다면 별칭 모델만 리스팅!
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

    // 별칭이 아직 등록되어 있지 않은 경우에만 Gateway 원본 모델 목록 폴백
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
    const filtered = rawList.filter((m) => m.id !== "zena");

    const models: ModelOption[] = filtered.map((m) => {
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
    // 긴급 폴백
    res.status(200).json({
      models: [
        { id: "solar", name: "☀️ solar (Upstage Solar Mini 4)", root: "openrouter/upstage/solar-mini4" },
        { id: "qwen", name: "🖥️ qwen (LM Studio Qwen 3.8 27B)", root: "lmstudio/qwen/qwen3.8-27b" },
        { id: "gemma", name: "💎 gemma (LM Studio Gemma 4 26B)", root: "lmstudio/google/gemma-4-26b-a4b" },
        { id: "spacebunny", name: "🐰 spacebunny (OpenRouter Space Bunny)", root: "openrouter/stealth/space-bunny-alpha" },
      ],
    });
  }
}
