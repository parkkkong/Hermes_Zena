import { WorkspaceAgent } from "@/types/workspace";
import { ComfySetupScriptResult, runComfySetupScript } from "@/server/workflowComfyBridge";

export type WorkflowToolBinding = {
  id: string;
  label: string;
  aliases: string[];
  mcpTool: string;
  fallbackMcpTool?: string;
  requires5090Mode: "comfy" | "basalt" | "none";
  sequentialQueue: boolean;
  fixedModel?: string;
  endpoint?: string;
  modelAlias?: string;
  argsHint: string;
  usageNote: string;
};

export const VISION_CRITIC_MODEL = "gemini3.8";

export const WORKFLOW_TOOL_BINDINGS: WorkflowToolBinding[] = [
  {
    id: "5090-comfy-flux",
    label: "5090-Comfy-Flux",
    aliases: [
      "5090-comfy-flux",
      "comfy_flux",
      "flux",
      "mcp__5090-comfy__generate_image_flux",
      "generate_image_flux",
    ],
    mcpTool: "mcp__5090-comfy__generate_image_flux",
    requires5090Mode: "comfy",
    sequentialQueue: true,
    argsHint: "prompt, aspect_ratio, pose_reference_image?, steps?, seed?",
    usageNote:
      "5090 VRAM 상호배타 제약으로 반드시 1건씩 순차 실행하고, DeepSeek 등 텍스트 전용 모델은 read_image를 호출하지 말고 반환된 filename과 preview_url만 전달하세요.",
  },
  {
    id: "5090-comfy-minimax",
    label: "5090-Comfy-MiniMax",
    aliases: [
      "5090-comfy-minimax",
      "comfy_minimax",
      "minimax",
      "mcp__5090-comfy__generate_video_minimax",
      "generate_video_minimax",
    ],
    mcpTool: "mcp__5090-comfy__generate_video_minimax",
    requires5090Mode: "comfy",
    sequentialQueue: true,
    argsHint: "visual_prompt, audio_prompt, input_image, duration_sec, aspect_ratio, turbo_mode, seed?",
    usageNote:
      "5090 ComfyUI 도커가 기동된 상태에서 1건씩 순차 렌더합니다. input_image에는 Flux로 생성된 이미지 filename을 전달하고 반환된 filename/preview_url을 기록하세요.",
  },
  {
    id: "5090-basalt-qfn",
    label: "5090-Basalt-QFN",
    aliases: [
      "5090-basalt-qfn",
      "basalt_llm",
      "basalt",
      "qfn_dq8",
      "mcp__5090-comfy__manage_b_node_mode",
      "manage_b_node_mode",
    ],
    mcpTool: "mcp__5090-comfy__manage_b_node_mode",
    requires5090Mode: "basalt",
    sequentialQueue: false,
    endpoint: "http://zenos-b:8080/v1",
    modelAlias: "QFN_DQ8",
    argsHint: "target_mode='basalt' | 'comfy' | 'status'",
    usageNote:
      "ComfyUI와 VRAM 상호배타입니다. ComfyUI 렌더가 진행 중이거나 예정되어 있으면 Basalt 모드로 전환하기 전에 순서를 조율하세요.",
  },
  {
    id: "suno",
    label: "Suno Music MCP (Middleware-Enhanced)",
    aliases: ["suno", "suno_mcp", "music_suno", "suno-composer", "suno_composer"],
    mcpTool: "suno",
    fallbackMcpTool: "mcp__5090-comfy__generate_music",
    requires5090Mode: "none",
    sequentialQueue: false,
    argsHint:
      "Middleware-first: POST /api/workflows/suno/draft (or /api/generate/music) -> 18 genre presets (10 vocal + 8 clinic BGM) -> compiled English style + negative_tags + structured lyrics -> Suno MCP audio-create (createOnly default)",
    usageNote:
      "사용자가 음악을 주문하면 날것의 description을 Suno에 바로 넘기지 말고, 반드시 sunoComposerMiddleware(18개 장르 마스터 프리셋 + SAZA PD/미친감성/KZ 긴장-해소·사운드의 법칙 컴파일러 + Linter)를 중간에 거쳐 최적화된 영문 Style과 구조화 가사(영어 기본, 한국어 요청 시 한글)를 생성한 뒤 Suno MCP audio-create로 전달하세요. 기본값은 createOnly(다운로드 크레딧 보호)입니다.",
  },
  {
    id: "suno-batch",
    label: "SUNO 배치 (다장르 보컬곡 / 한의원 BGM)",
    aliases: ["suno-batch", "suno_run_workflow", "mcp__suno-templates__suno_run_workflow"],
    mcpTool: "mcp__suno-templates__suno_run_workflow",
    requires5090Mode: "none",
    sequentialQueue: true,
    argsHint: "workflow='songs' | 'clinic', count (사용자가 답한 곡수), dry_run=false",
    usageNote:
      "여러 곡을 한 번에 만들어 평가·랭킹·보고서까지 받을 때 씁니다. 곡수를 임의로 정하지 말고 반드시 사용자에게 먼저 물어본 뒤 count로 넘기세요(1곡=생성 크레딧 10). 진행 상황은 suno_workflow_status로 확인합니다.",
  },
  {
    id: "concat-videos",
    label: "Concat-Videos (FFmpeg)",
    aliases: [
      "concat-videos",
      "concat_videos",
      "mcp__5090-comfy__concat_videos",
    ],
    mcpTool: "mcp__5090-comfy__concat_videos",
    requires5090Mode: "none",
    sequentialQueue: true,
    argsHint: "clips, output_filename?, clip_duration_sec?, music_filename?, keep_clip_audio?, fade_ms?, loudnorm?",
    usageNote:
      "검수 통과된 클립 filename 목록과 BGM 음원 filename(music_filename)을 B-Node FFmpeg로 최종 합성합니다.",
  },
  {
    id: "vision-critic",
    label: "Vision-Critic",
    aliases: ["vision-critic", "vision_critic", "critic"],
    mcpTool: "vision_critic",
    requires5090Mode: "none",
    sequentialQueue: false,
    fixedModel: VISION_CRITIC_MODEL,
    argsHint: "visual keyframe / prompt coherence check -> [APPROVED] or [REVISE]",
    usageNote:
      "반드시 비전 지원 모델(gemini3.8)로만 실행하며, 생성된 키프레임/프레임의 인물 일관성·모션·구도를 판정해 [APPROVED] 또는 [REVISE]와 수정 지시를 반환합니다.",
  },
];

function normalizeToken(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, "_");
}

/**
 * 에이전트의 mcp_tools 목록(추상 워크플로우 모듈명 또는 실제 MCP 도구명)을 실제 도구 바인딩으로 매핑한다.
 */
export function resolveAgentToolBindings(mcpTools?: string[]): WorkflowToolBinding[] {
  if (!Array.isArray(mcpTools) || mcpTools.length === 0) return [];

  const seen = new Set<string>();
  const resolved: WorkflowToolBinding[] = [];

  for (const rawTool of mcpTools) {
    const token = normalizeToken(rawTool);
    if (!token) continue;

    // 정확히 일치하는 도구를 먼저 찾는다 (예: "suno-batch"가 부분 일치로 "suno"에 묶이지 않게)
    const exact = WORKFLOW_TOOL_BINDINGS.find(
      (b) => b.id === token || normalizeToken(b.mcpTool) === token || b.aliases.some((a) => normalizeToken(a) === token)
    );
    const matched = exact || WORKFLOW_TOOL_BINDINGS.find((binding) => {
      return binding.aliases.some((alias) => {
        const normAlias = normalizeToken(alias);
        return token === normAlias || token.includes(normAlias) || normAlias.includes(token);
      });
    });

    if (matched && !seen.has(matched.id)) {
      seen.add(matched.id);
      resolved.push(matched);
    }
  }

  return resolved;
}

/**
 * 에이전트가 비전 검수(Critic) 전담인지 판별한다.
 * 텍스트 전용 모델 라우팅으로 인한 404 에러를 막기 위해 gemini3.8 고정 라우팅에 사용한다.
 */
export function isVisionCriticAgent(agent: WorkspaceAgent): boolean {
  const bindings = resolveAgentToolBindings(agent.mcp_tools);
  if (bindings.some((b) => b.id === "vision-critic")) {
    return true;
  }
  const haystack = `${agent.agent_id} ${agent.name} ${agent.role} ${(agent.mcp_tools || []).join(" ")}`.toLowerCase();
  return /\b(vision_critic|critic)\b|비전\s*검수|품질\s*검수자/.test(haystack);
}

/**
 * 에이전트 시스템 프롬프트에 주입할 실제 MCP 도구 호출 지침을 생성한다.
 */
export function buildAgentToolBindingPrompt(agent: WorkspaceAgent): string {
  const bindings = resolveAgentToolBindings(agent.mcp_tools);
  if (bindings.length === 0) {
    return "";
  }

  const lines = [
    ``,
    `## 연동된 워크플로우 & 실제 MCP 도구 규약`,
    `아래 워크플로우 모듈이 현재 세션에 실제 바인딩되어 있습니다. 작업 수행 시 가능한 경우 해당 MCP 도구를 직접 호출하고, 호출한 결과(filename, preview_url 등)를 사실대로 보고하세요.`,
  ];

  for (const b of bindings) {
    const fallbackNote = b.fallbackMcpTool ? ` (폴백: \`${b.fallbackMcpTool}\`)` : "";
    const modelNote = b.fixedModel ? ` [고정 모델: ${b.fixedModel}]` : "";
    const queueNote = b.sequentialQueue ? " [5090 순차 큐]" : "";
    lines.push(
      `- **${b.label}** → MCP: \`${b.mcpTool}\`${fallbackNote}${modelNote}${queueNote}`,
      `  - 주요 인자: \`${b.argsHint}\``,
      `  - 지침: ${b.usageNote}`
    );
  }

  lines.push(
    `- 미연결 가상 도구 결과를 임의로 지어내지 말고, MCP 도구를 호출할 수 없는 환경이라면 필요한 정확한 파라미터 JSON과 실행 불가 사유를 명확히 명시하세요.`
  );

  return lines.join("\n");
}

/**
 * 5090 B-Node 하드웨어 모드(ComfyUI ↔ Basalt 상호배타)를 안전하게 전환한다.
 */
export async function ensure5090Mode(
  mode: "comfy" | "basalt",
  timeoutMs = 90000
): Promise<ComfySetupScriptResult> {
  const action = mode === "comfy" ? "start" : "stop";
  const result = await runComfySetupScript(action, timeoutMs);
  if (!result.success) {
    throw new Error(result.error || `5090 ${mode} 모드 전환 실패`);
  }
  return result;
}
