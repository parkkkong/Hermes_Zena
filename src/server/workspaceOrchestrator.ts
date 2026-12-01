import {
  AgentLogEntry,
  GatewayProfileId,
  MultiAgentTopology,
  WorkspaceAgent,
  WorkspaceAgentRoute,
  WorkspaceAgentRunResult,
  WorkspaceConfig,
  WorkspaceRunEvent,
} from "@/types/workspace";
import { isFastLocalModel } from "@/features/chat/openAiChat";
import {
  buildAgentToolBindingPrompt,
  isVisionCriticAgent,
  resolveAgentToolBindings,
  VISION_CRITIC_MODEL,
} from "@/server/workflowToolRegistry";
import { getToolPack, LEGACY_ROUTE_TOOLS } from "@/constants/agentCatalog";
import { runDataTool } from "@/server/dataToolRegistry";

const HERMES_GATEWAY_BASE = process.env.HERMES_GATEWAY_URL || "http://localhost:8643";
const DEFAULT_API_KEY = "zena-local-api-key-2026";
const AGENT_TIMEOUT_MS = 90000;
const HEAVY_MCP_TIMEOUT_MS = 180000;

const HEAVY_MCP_KEYWORDS = [
  "approve",
  "audit",
  "execute",
  "rag",
  "vector",
  "formulate",
  "suno",
  "comfy",
  "render",
  "terminal",
  "sql",
  "deploy",
  "flux",
  "minimax",
  "concat",
  "basalt",
  "5090",
  "vision_critic",
];

export type WorkspaceOrchestrationParams = {
  workspace: WorkspaceConfig;
  task: string;
  topology?: MultiAgentTopology;
  leaderModel?: string;
  workerFastModel?: string;
  apiKey?: string;
};

type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

/**
 * 에이전트 역할 및 MCP 도구 무게를 기준으로 Hermes 프로필(zena vs zena-fast)과 모델을 자동 분배한다.
 */
export function resolveAgentRoute(
  agent: WorkspaceAgent,
  leaderModel: string,
  workerFastModel: string
): WorkspaceAgentRoute {
  const safeLeaderModel = leaderModel.trim() || "solar";
  const safeFastModel = workerFastModel.trim();

  // 빌더에서 고른 조합(도구팩 + LLM)이 있으면 그대로 따른다
  if (agent.toolPack) {
    const pack = getToolPack(agent.toolPack);
    return {
      profile: agent.toolPack,
      model: agent.model?.trim() || safeLeaderModel,
      reason: `지정 조합: ${pack ? `${pack.icon} ${pack.label}` : agent.toolPack}${agent.model ? "" : " · 선택 모델"}`,
    };
  }

  if (isVisionCriticAgent(agent)) {
    return {
      profile: "zena",
      model: VISION_CRITIC_MODEL,
      reason: `멀티모달 비전 검수자 (${VISION_CRITIC_MODEL} 고정)`,
    };
  }

  if (agent.isLeader) {
    return {
      profile: "zena",
      model: safeLeaderModel,
      reason: "총괄 리더 (전략·종합)",
    };
  }

  const hasHeavyMcp = (agent.mcp_tools || []).some((tool) => {
    const lower = tool.toLowerCase();
    return HEAVY_MCP_KEYWORDS.some((kw) => lower.includes(kw));
  });

  if (hasHeavyMcp) {
    return {
      profile: "zena",
      model: safeLeaderModel,
      reason: "복합 MCP·정밀 작업",
    };
  }

  if (safeFastModel && isFastLocalModel(safeFastModel)) {
    return {
      profile: "zena-fast",
      model: safeFastModel,
      reason: "고속 로컬 워커 (분석·초안)",
    };
  }

  return {
    profile: "zena",
    model: safeLeaderModel,
    reason: "기본 프로필 워커 (로컬 고속 모델 미지정)",
  };
}

function makeLog(
  agentId: string,
  agentName: string,
  level: AgentLogEntry["level"],
  message: string,
  detail?: string
): WorkspaceRunEvent {
  return {
    type: "log",
    entry: {
      id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      timestamp: Date.now(),
      agent_id: agentId,
      agent_name: agentName,
      level,
      message,
      detail,
    },
  };
}

function createAbortError(): Error {
  const err = new Error("실행이 사용자 또는 연결 종료로 중단되었습니다.");
  err.name = "AbortError";
  return err;
}

function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === "AbortError";
}

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) {
    throw createAbortError();
  }
}

async function fetchCompletionOnce(
  profile: GatewayProfileId,
  model: string,
  messages: ChatMessage[],
  apiKey: string,
  signal?: AbortSignal,
  options?: { timeoutMs?: number; maxTokens?: number }
): Promise<string> {
  const timeoutMs = options?.timeoutMs ?? AGENT_TIMEOUT_MS;
  const maxTokens = options?.maxTokens ?? 1600;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const onParentAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) {
      clearTimeout(timer);
      throw createAbortError();
    }
    signal.addEventListener("abort", onParentAbort, { once: true });
  }

  try {
    const url = `${HERMES_GATEWAY_BASE}/p/${profile}/v1/chat/completions`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages,
        stream: false,
        temperature: isFastLocalModel(model) ? 0.25 : 0.4,
        max_tokens: maxTokens,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      const statusErr = new Error(
        `Hermes [${profile}/${model}] HTTP ${res.status}${errText ? `: ${errText.slice(0, 180)}` : ""}`
      ) as Error & { status?: number };
      statusErr.status = res.status;
      throw statusErr;
    }

    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== "string" || !content.trim()) {
      throw new Error(`Hermes [${profile}/${model}] 빈 응답이 반환되었습니다.`);
    }
    return content.trim();
  } catch (err: any) {
    if (signal?.aborted) {
      throw createAbortError();
    }
    if (err?.name === "AbortError") {
      throw new Error(`Hermes [${profile}/${model}] 응답 시간 초과 (${Math.round(timeoutMs / 1000)}s)`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onParentAbort);
  }
}

/**
 * Hermes Gateway를 호출하며, zena-fast 네트워크/5xx 장애 시 zena + leaderModel로 1회 안전 폴백한다.
 */
export async function callHermesAgent(params: {
  agent: WorkspaceAgent;
  route: WorkspaceAgentRoute;
  leaderModel: string;
  messages: ChatMessage[];
  apiKey: string;
  emit: (ev: WorkspaceRunEvent) => void;
  signal?: AbortSignal;
  timeoutMs?: number;
  maxTokens?: number;
}): Promise<{ content: string; usedProfile: GatewayProfileId; usedModel: string }> {
  const { agent, route, leaderModel, messages, apiKey, emit, signal, timeoutMs, maxTokens } = params;
  throwIfAborted(signal);

  try {
    const content = await fetchCompletionOnce(route.profile, route.model, messages, apiKey, signal, {
      timeoutMs,
      maxTokens,
    });
    return { content, usedProfile: route.profile, usedModel: route.model };
  } catch (err: any) {
    if (isAbortError(err) || signal?.aborted) {
      throw err;
    }

    const statusCode = typeof err?.status === "number" ? err.status : 0;
    const isNetworkOr5xx = statusCode === 0 || statusCode >= 500;
    const canFallback = route.profile === "zena-fast" && leaderModel && leaderModel !== route.model && isNetworkOr5xx;

    if (!canFallback) {
      throw err;
    }

    emit(
      makeLog(
        agent.agent_id,
        agent.name,
        "warn",
        `[Fallback] ${route.profile}/${route.model} 응답 실패 → zena/${leaderModel}로 1회 전환합니다.`,
        err?.message
      )
    );

    emit({
      type: "agent_state",
      agent_id: agent.agent_id,
      state: "WORKING",
      status_message: `zena/${leaderModel} 폴백 실행 중...`,
      profile: "zena",
      model: leaderModel,
      timestamp: Date.now(),
    });

    const fallbackContent = await fetchCompletionOnce("zena", leaderModel, messages, apiKey, signal, {
      timeoutMs,
      maxTokens,
    });
    return { content: fallbackContent, usedProfile: "zena", usedModel: leaderModel };
  }
}

/** 이 에이전트가 실제로 쓸 수 있는 Hermes 도구 (도구팩 기준, 미지정이면 경로 프로필 기준) */
export function resolveAllowedTools(agent: WorkspaceAgent, profile?: GatewayProfileId): string[] {
  if (agent.toolPack) return getToolPack(agent.toolPack)?.tools || [];
  if (profile === "zena-fast") return LEGACY_ROUTE_TOOLS["zena-fast"];
  return LEGACY_ROUTE_TOOLS.zena;
}

function buildAgentSystemPrompt(workspace: WorkspaceConfig, agent: WorkspaceAgent, profile?: GatewayProfileId): string {
  const soulHint = agent.log_detail ? `\n참고 컨텍스트/지침:\n${agent.log_detail.slice(0, 600)}` : "";

  // 조합이 지정된 에이전트: 실제 허용 도구만 알려 준다
  if (agent.toolPack) {
    const tools = resolveAllowedTools(agent);
    return [
      `당신은 멀티에이전트 워크스페이스 "${workspace.title}" 소속 에이전트 "${agent.name}"입니다.`,
      `- 역할: ${agent.role}`,
      `- 사용 가능한 도구: ${tools.length ? tools.join(", ") : "없음 (도구를 호출할 수 없습니다)"}`,
      soulHint,
      `규칙:`,
      `1. 한국어로 간결하고 실무적인 마크다운으로 작성하세요.`,
      `2. "수집 데이터" 절에 있는 값과 도구로 직접 확인한 내용만 근거로 씁니다. 없는 수치·사실·시각을 만들지 마세요.`,
      `3. 확인할 수 없는 것은 "확인 불가"라고 쓰세요.`,
    ]
      .filter(Boolean)
      .join("\n");
  }

  const toolsText = agent.mcp_tools?.length ? agent.mcp_tools.join(", ") : "없음";
  const bindingPrompt = buildAgentToolBindingPrompt(agent);
  const hasRealBindings = Boolean(bindingPrompt);

  return [
    `당신은 멀티에이전트 워크스페이스 "${workspace.title}" 소속 에이전트 "${agent.name}"입니다.`,
    `- 역할: ${agent.role}`,
    `- 보유 MCP 도구 목록: ${toolsText}`,
    profile ? `- 실행 프로필: ${profile}` : "",
    soulHint,
    `규칙:`,
    `1. 한국어로 간결하고 실무적인 마크다운으로 작성하세요.`,
    `2. 과장된 수식어 없이 핵심 분석, 실행 항목, 리스크/근거를 구조화해 보고하세요.`,
    hasRealBindings
      ? `3. 아래 바인딩된 실제 MCP 도구를 사용할 수 있는 경우 우선 호출해 실측 산출물을 반환하고, 호출하지 않은 결과를 지어내지 마세요.`
      : `3. 실제 호출하지 않은 외부 API 실행 결과를 지어내지 말고, 제시된 역할과 데이터 범위 안에서 명확히 제안·분석하세요.`,
    bindingPrompt,
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * 에이전트의 데이터 도구를 실제로 조회해 프롬프트에 붙일 블록을 만든다.
 * 실패한 도구도 실패 사실을 블록에 남겨 LLM이 빈칸을 지어내지 않게 한다.
 */
async function collectAgentData(
  agent: WorkspaceAgent,
  task: string,
  emit: (ev: WorkspaceRunEvent) => void,
  signal?: AbortSignal
): Promise<string> {
  const ids = agent.dataTools || [];
  if (!ids.length) return "";
  const blocks: string[] = [];
  for (let i = 0; i < ids.length; i++) {
    throwIfAborted(signal);
    emit({
      type: "agent_state",
      agent_id: agent.agent_id,
      state: "TOOL_CALL",
      status_message: `데이터 조회 ${i + 1}/${ids.length}: ${ids[i]}`,
      timestamp: Date.now(),
    });
    const r = await runDataTool(ids[i], { task, signal });
    emit(makeLog(agent.agent_id, agent.name, r.ok ? "tool" : "warn", `[데이터] ${r.label}: ${r.summary}`));
    blocks.push(`### ${r.label}\n${r.markdown}`);
  }
  return `## 수집 데이터 (앱이 실제로 조회한 값)\n${blocks.join("\n\n")}`;
}

function updateWorkflowNodesForAgent(
  workspace: WorkspaceConfig,
  agentId: string,
  status: "idle" | "running" | "completed" | "error",
  description: string | undefined,
  emit: (ev: WorkspaceRunEvent) => void
) {
  const matched = (workspace.workflow_nodes || []).filter((n) => n.agent_id === agentId);
  for (const node of matched) {
    emit({
      type: "workflow_node",
      node_id: node.id,
      agent_id: agentId,
      status,
      description,
      timestamp: Date.now(),
    });
  }
}

function getRoundTableCoords(idx: number, total: number): [number, number] {
  const angle = (2 * Math.PI * idx) / Math.max(1, total);
  return [
    Number((10 + Math.cos(angle) * 1.4).toFixed(2)),
    Number((7 + Math.sin(angle) * 1.4).toFixed(2)),
  ];
}

type AgentTaskSpec = {
  agent: WorkspaceAgent;
  route: WorkspaceAgentRoute;
  thinkingMessage: string;
  workingMessage: string;
  doneMessagePrefix?: string;
  doneCoords?: [number, number];
  nodeRunningDesc?: string;
  nodeDoneDesc?: string;
  userPrompt: string;
  thoughtDetail?: string;
};

/**
 * 단일 에이전트 호출 및 상태/MCP/워크플로우 노드/로그/결과 이벤트를 일관되게 발행한다.
 */
async function executeAgentTask(params: {
  workspace: WorkspaceConfig;
  /** 전체 미션 (데이터 도구 news.mission 검색어 등) */
  task?: string;
  spec: AgentTaskSpec;
  leaderModel: string;
  apiKey: string;
  emit: (ev: WorkspaceRunEvent) => void;
  signal?: AbortSignal;
  throwOnError?: boolean;
}): Promise<WorkspaceAgentRunResult> {
  const { workspace, task, spec, leaderModel, apiKey, emit, signal, throwOnError = false } = params;
  const { agent, route } = spec;
  throwIfAborted(signal);

  const taskStart = Date.now();
  emit({
    type: "agent_state",
    agent_id: agent.agent_id,
    state: "THINKING",
    status_message: spec.thinkingMessage,
    profile: route.profile,
    model: route.model,
    target_coords: agent.coords,
    timestamp: Date.now(),
  });
  updateWorkflowNodesForAgent(
    workspace,
    agent.agent_id,
    "running",
    spec.nodeRunningDesc || `${agent.name} 작업 수행 중`,
    emit
  );

  emit(
    makeLog(
      agent.agent_id,
      agent.name,
      "thought",
      `배정: [${route.profile}] ${route.model} — ${route.reason}`,
      spec.thoughtDetail
    )
  );

  const resolvedBindings = resolveAgentToolBindings(agent.mcp_tools);
  // 도구를 쓰는 도구팩(웹 검색·미디어·전체)은 도구 왕복 시간이 길다
  const hasHeavyBinding =
    (agent.toolPack !== undefined && agent.toolPack !== "pack-none") ||
    resolvedBindings.length > 0 ||
    (agent.mcp_tools || []).some((tool) => {
      const lower = tool.toLowerCase();
      return HEAVY_MCP_KEYWORDS.some((kw) => lower.includes(kw));
    });

  if (agent.toolPack) {
    const allowed = resolveAllowedTools(agent);
    emit(
      makeLog(
        agent.agent_id,
        agent.name,
        "tool",
        `도구팩 ${agent.toolPack}: ${allowed.length ? allowed.join(", ") : "도구 없음"}${
          agent.dataTools?.length ? ` · 데이터 도구 ${agent.dataTools.join(", ")}` : ""
        }`
      )
    );
  } else if (agent.mcp_tools && agent.mcp_tools.length > 0) {
    const primaryToolLabel =
      resolvedBindings.length > 0
        ? resolvedBindings.map((b) => b.mcpTool).join(", ")
        : agent.mcp_tools.join(", ");
    emit({
      type: "agent_state",
      agent_id: agent.agent_id,
      state: "TOOL_CALL",
      status_message: `도구 준비: ${resolvedBindings[0]?.mcpTool || agent.mcp_tools[0]}`,
      profile: route.profile,
      model: route.model,
      timestamp: Date.now(),
    });
    emit(
      makeLog(
        agent.agent_id,
        agent.name,
        "tool",
        resolvedBindings.length > 0
          ? `워크플로우 MCP 바인딩: [${primaryToolLabel}]`
          : `MCP 도구 연계: [${primaryToolLabel}]`
      )
    );
  }

  try {
    // 데이터 도구는 LLM 호출 전에 앱이 직접 조회한다
    const dataBlock = await collectAgentData(agent, task || "", emit, signal);

    emit({
      type: "agent_state",
      agent_id: agent.agent_id,
      state: "WORKING",
      status_message: spec.workingMessage,
      profile: route.profile,
      model: route.model,
      timestamp: Date.now(),
    });

    const { content, usedProfile, usedModel } = await callHermesAgent({
      agent,
      route,
      leaderModel,
      messages: [
        { role: "system", content: buildAgentSystemPrompt(workspace, agent, route.profile) },
        { role: "user", content: dataBlock ? `${spec.userPrompt}\n\n${dataBlock}` : spec.userPrompt },
      ],
      apiKey,
      emit,
      signal,
      timeoutMs: hasHeavyBinding ? HEAVY_MCP_TIMEOUT_MS : AGENT_TIMEOUT_MS,
    });

    const durationMs = Date.now() - taskStart;
    const result: WorkspaceAgentRunResult = {
      agent_id: agent.agent_id,
      agent_name: agent.name,
      role: agent.role,
      profile: usedProfile,
      model: usedModel,
      output: content,
      durationMs,
      status: "done",
    };

    emit({
      type: "agent_state",
      agent_id: agent.agent_id,
      state: "DONE",
      status_message: `${spec.doneMessagePrefix || "완료"} (${(durationMs / 1000).toFixed(1)}s)`,
      profile: usedProfile,
      model: usedModel,
      ...(spec.doneCoords ? { target_coords: spec.doneCoords } : {}),
      timestamp: Date.now(),
    });
    updateWorkflowNodesForAgent(
      workspace,
      agent.agent_id,
      "completed",
      spec.nodeDoneDesc || "작업 완료",
      emit
    );
    emit({ type: "agent_output", result, timestamp: Date.now() });
    emit(
      makeLog(
        agent.agent_id,
        agent.name,
        "info",
        `${spec.doneMessagePrefix || "완료"} (${(durationMs / 1000).toFixed(1)}s, ${usedProfile}/${usedModel})`
      )
    );
    return result;
  } catch (err: any) {
    if (isAbortError(err) || signal?.aborted) throw err;

    const failResult: WorkspaceAgentRunResult = {
      agent_id: agent.agent_id,
      agent_name: agent.name,
      role: agent.role,
      profile: route.profile,
      model: route.model,
      output: "",
      durationMs: Date.now() - taskStart,
      status: "error",
      error: err?.message || "작업 실패",
    };

    emit({
      type: "agent_state",
      agent_id: agent.agent_id,
      state: "ERROR",
      status_message: `오류: ${(err?.message || "실패").slice(0, 26)}`,
      profile: route.profile,
      model: route.model,
      timestamp: Date.now(),
    });
    updateWorkflowNodesForAgent(workspace, agent.agent_id, "error", err?.message, emit);
    emit({ type: "agent_output", result: failResult, timestamp: Date.now() });
    emit(makeLog(agent.agent_id, agent.name, "error", `작업 실패: ${err?.message}`));

    if (throwOnError) {
      throw err;
    }
    return failResult;
  }
}

/**
 * zena-fast 로컬 모델은 순차 큐(단일 GPU 경합 방지), 외부 zena 모델은 병렬로 배치 실행한다.
 */
async function executeWithProfileQueue<T extends { agent: WorkspaceAgent; route: WorkspaceAgentRoute }>(
  items: T[],
  runner: (item: T, originalIndex: number) => Promise<WorkspaceAgentRunResult>,
  signal?: AbortSignal
): Promise<WorkspaceAgentRunResult[]> {
  const indexed = items.map((item, idx) => ({ item, idx }));
  const fastItems = indexed.filter((entry) => entry.item.route.profile === "zena-fast");
  const fullItems = indexed.filter((entry) => entry.item.route.profile !== "zena-fast");

  const resultsByIndex = new Array<WorkspaceAgentRunResult>(items.length);

  const runFastQueue = async () => {
    for (const entry of fastItems) {
      throwIfAborted(signal);
      resultsByIndex[entry.idx] = await runner(entry.item, entry.idx);
    }
  };

  const runFullParallel = async () => {
    await Promise.all(
      fullItems.map(async (entry) => {
        resultsByIndex[entry.idx] = await runner(entry.item, entry.idx);
      })
    );
  };

  await Promise.all([runFastQueue(), runFullParallel()]);
  return resultsByIndex;
}

function formatResultsForPrompt(items: WorkspaceAgentRunResult[], emptyFallback: string): string {
  if (items.length === 0) return emptyFallback;
  return items
    .map((r) =>
      r.status === "done"
        ? `### ${r.agent_name} (${r.role}) [${r.profile}/${r.model}]\n${r.output}`
        : `### ${r.agent_name} (${r.role}) [ERROR]\n실패 사유: ${r.error}`
    )
    .join("\n\n---\n\n");
}

/**
 * 워크스페이스 에이전트 팀 오케스트레이션 실행기 (Phase 3-B: 5종 토폴로지 전체 지원)
 */
export async function runWorkspaceOrchestration(
  params: WorkspaceOrchestrationParams,
  emit: (ev: WorkspaceRunEvent) => void,
  signal?: AbortSignal
): Promise<void> {
  const startedAt = Date.now();
  const runId = `run_${startedAt}_${Math.random().toString(36).slice(2, 7)}`;
  const { workspace, task } = params;
  const effectiveTopology: MultiAgentTopology = params.topology || workspace.topology || "hierarchical";

  const leaderModel = (params.leaderModel || "solar").trim() || "solar";
  const workerFastModel = (params.workerFastModel || "").trim();
  const apiKey = params.apiKey || DEFAULT_API_KEY;
  const agents = workspace.agents || [];

  emit({
    type: "run_start",
    runId,
    workspaceId: workspace.workspace_id,
    topology: effectiveTopology,
    effectiveTopology,
    task,
    timestamp: startedAt,
  });

  try {
    throwIfAborted(signal);
    const results: WorkspaceAgentRunResult[] = [];

    // =========================================================================
    // 1. [SEQUENTIAL] 순차 릴레이 파이프라인 (A -> B -> C -> 검수)
    // =========================================================================
    if (effectiveTopology === "sequential") {
      emit(
        makeLog(
          "orchestrator",
          "릴레이 관제",
          "info",
          `순차 릴레이 파이프라인 시작 (${agents.length}단계) — 미션: "${task}"`
        )
      );

      let prevOutput = "";
      for (let i = 0; i < agents.length; i++) {
        throwIfAborted(signal);
        const agent = agents[i];
        const route = resolveAgentRoute(agent, leaderModel, workerFastModel);

        const userPrompt = [
          `## 전체 팀 미션\n${task}`,
          prevOutput
            ? `## 직전 단계(${agents[i - 1].name}) 인계 산출물\n${prevOutput}`
            : `## 현재 단계\n첫 번째 파이프라인 단계입니다. 초기 분석과 산출물을 작성하세요.`,
          i === agents.length - 1
            ? `## 최종 단계 요청\n앞선 단계들의 결과를 모두 통합해 최종 사용자 보고서(마크다운)를 완성하세요.`
            : `## 다음 단계 인계 요청\n다음 담당자(${agents[i + 1].name} — ${agents[i + 1].role})가 이어받을 수 있도록 핵심 산출물을 정리하세요.`,
        ].join("\n\n");

        try {
          const stepResult = await executeAgentTask({
            workspace,
            task,
            spec: {
              agent,
              route,
              thinkingMessage: `[Step ${i + 1}/${agents.length}] 입력 검토 중...`,
              workingMessage: `[Step ${i + 1}] 작업 수행 중 (${route.profile})`,
              doneMessagePrefix: `Step ${i + 1} 완료`,
              nodeRunningDesc: `Step ${i + 1} 실행 중`,
              nodeDoneDesc: `Step ${i + 1} 완료`,
              thoughtDetail: `Step ${i + 1}/${agents.length}`,
              userPrompt,
            },
            leaderModel,
            apiKey,
            emit,
            signal,
            throwOnError: true,
          });
          prevOutput = stepResult.output;
          results.push(stepResult);
        } catch (err: any) {
          if (isAbortError(err) || signal?.aborted) throw err;
          throw new Error(`릴레이 ${i + 1}단계(${agent.name}) 실패: ${err?.message}`);
        }
      }

      const finalReport = prevOutput || "릴레이 파이프라인에서 생성된 최종 보고서가 없습니다.";
      emit({
        type: "run_complete",
        runId,
        finalReport,
        results,
        totalDurationMs: Date.now() - startedAt,
        timestamp: Date.now(),
      });
      return;
    }

    // =========================================================================
    // 2. [CONSENSUS] 라운드 테이블 피어 토론 및 합의
    // =========================================================================
    if (effectiveTopology === "consensus") {
      const chair = agents.find((a) => a.isLeader) || agents[0];
      const chairRoute = resolveAgentRoute({ ...chair, isLeader: true }, leaderModel, workerFastModel);
      const agentRoutes = agents.map((a) => ({
        agent: a,
        route: resolveAgentRoute(a, leaderModel, workerFastModel),
      }));

      emit(
        makeLog(
          "orchestrator",
          "원탁 합의 관제",
          "info",
          `원탁 토론·합의 시작 (${agents.length}인 참여, 의장: ${chair.name}) — 미션: "${task}"`
        )
      );

      // Round 1: 각 피어의 독립 초기 입장 제시 + 원형실 집결
      const round1Results = await executeWithProfileQueue(
        agentRoutes,
        ({ agent, route }, idx) =>
          executeAgentTask({
            workspace,
            task,
            spec: {
              agent,
              route,
              thinkingMessage: `[1라운드] 초기 입장 정리 중...`,
              workingMessage: `[1라운드] 전문 의견 발제 중 (${route.profile})`,
              doneMessagePrefix: `1라운드 발제 완료`,
              doneCoords: getRoundTableCoords(idx, agents.length),
              nodeRunningDesc: `원탁 1라운드 발제 중`,
              nodeDoneDesc: `1라운드 입장 제출 완료`,
              thoughtDetail: `Round 1/2`,
              userPrompt: [
                `## 원탁 토론 미션\n${task}`,
                `## 요청 (1라운드: 초기 입장 발제)\n"${agent.name} (${agent.role})"의 전문 시각에서 핵심 주장, 근거, 우려 리스크 및 제안안을 명확히 제시하세요.`,
              ].join("\n\n"),
            },
            leaderModel,
            apiKey,
            emit,
            signal,
          }),
        signal
      );
      results.push(...round1Results);
      throwIfAborted(signal);

      // Round 2: 2인 이상일 때 타 피어 요약을 읽고 교차 피드백
      let round2Results: WorkspaceAgentRunResult[] = [];
      if (agents.length >= 2) {
        emit(
          makeLog(
            "orchestrator",
            "원탁 합의 관제",
            "info",
            `[2라운드: 교차 토론] 1라운드 입장 ${round1Results.length}건 기반 상호 피드백 시작`
          )
        );

        round2Results = await executeWithProfileQueue(
          agentRoutes,
          ({ agent, route }, idx) => {
            const peerBriefs = round1Results
              .filter((r) => r.agent_id !== agent.agent_id)
              .map((r) =>
                r.status === "done"
                  ? `- **${r.agent_name} (${r.role})**: ${r.output.slice(0, 600)}`
                  : `- **${r.agent_name}**: (오류: ${r.error})`
              )
              .join("\n\n");

            const ownPrev = round1Results.find((r) => r.agent_id === agent.agent_id)?.output || "";

            return executeAgentTask({
              workspace,
              task,
              spec: {
                agent,
                route,
                thinkingMessage: `[2라운드] 타 피어 입장 검토 중...`,
                workingMessage: `[2라운드] 교차 피드백·보완안 작성 중`,
                doneMessagePrefix: `2라운드 교차 토론 완료`,
                doneCoords: getRoundTableCoords(idx, agents.length),
                nodeRunningDesc: `원탁 2라운드 교차 피드백 중`,
                nodeDoneDesc: `2라운드 교차 피드백 완료`,
                thoughtDetail: `Round 2/2`,
                userPrompt: [
                  `## 원탁 토론 미션\n${task}`,
                  `## 나의 1라운드 발제 요약\n${ownPrev.slice(0, 600)}`,
                  `## 다른 참여자들의 1라운드 의견\n${peerBriefs}`,
                  `## 요청 (2라운드: 교차 피드백 및 합의 조율)\n다른 참여자들의 의견 중 동의하는 부분, 반론 또는 보완해야 할 리스크, 그리고 최종 합의를 위한 절충안을 제시하세요.`,
                ].join("\n\n"),
              },
              leaderModel,
              apiKey,
              emit,
              signal,
            });
          },
          signal
        );
        results.push(...round2Results);
        throwIfAborted(signal);
      }

      // 의장 최종 합의문 작성
      const synthResult = await executeAgentTask({
        workspace,
        task,
        spec: {
          agent: chair,
          route: chairRoute,
          thinkingMessage: `원탁 토론 전체 합의안 도출 중...`,
          workingMessage: `최종 합의문 및 권고안 작성 중`,
          doneMessagePrefix: `최종 합의 도출 완료`,
          nodeRunningDesc: `의장 최종 합의문 종합 중`,
          nodeDoneDesc: `최종 합의문 확정`,
          thoughtDetail: `Chair Synthesis`,
          userPrompt: [
            `## 원래 미션\n${task}`,
            `## 1라운드 초기 발제\n${formatResultsForPrompt(round1Results, "없음")}`,
            round2Results.length > 0
              ? `## 2라운드 교차 피드백\n${formatResultsForPrompt(round2Results, "없음")}`
              : "",
            `## 요청 (의장 최종 합의문)\n위 원탁 토론을 종합하여 다음 구조의 마크다운 최종 보고서를 작성하세요:\n1. **합의 사항** (참여자 간 공통 결론)\n2. **주요 쟁점 및 소수 의견** (트레이드오프와 보완 논점)\n3. **최종 실행 권고안** (우선순위 액션 플랜)`,
          ]
            .filter(Boolean)
            .join("\n\n"),
        },
        leaderModel,
        apiKey,
        emit,
        signal,
        throwOnError: true,
      });

      results.unshift(synthResult);

      emit({
        type: "run_complete",
        runId,
        finalReport: synthResult.output,
        results,
        totalDurationMs: Date.now() - startedAt,
        timestamp: Date.now(),
      });
      return;
    }

    // =========================================================================
    // 3. [GENERATOR_CRITIC] 생성자 - 비평가 순환 피드백 루프 (최대 2라운드)
    // =========================================================================
    if (effectiveTopology === "generator_critic") {
      emit(
        makeLog(
          "orchestrator",
          "생성·비평 관제",
          "info",
          `생성자-비평가 피드백 루프 시작 (${agents.length}인) — 미션: "${task}"`
        )
      );

      if (agents.length === 1) {
        const solo = agents[0];
        const soloRoute = resolveAgentRoute({ ...solo, isLeader: true }, leaderModel, workerFastModel);
        const soloRes = await executeAgentTask({
          workspace,
          task,
          spec: {
            agent: solo,
            route: soloRoute,
            thinkingMessage: `단독 생성·자가 검증 중...`,
            workingMessage: `결과물 작성 중`,
            doneMessagePrefix: `단독 생성 완료`,
            userPrompt: `## 미션\n${task}\n\n## 요청\n요구사항을 충족하는 완성도 높은 마크다운 결과물을 작성하세요.`,
          },
          leaderModel,
          apiKey,
          emit,
          signal,
          throwOnError: true,
        });
        results.push(soloRes);
        emit({
          type: "run_complete",
          runId,
          finalReport: soloRes.output,
          results,
          totalDurationMs: Date.now() - startedAt,
          timestamp: Date.now(),
        });
        return;
      }

      const criticRegex = /비평|검수|감사|리뷰|critic|review|audit/i;
      const critic =
        agents.find((a) => criticRegex.test(`${a.name} ${a.role}`)) ||
        agents.find((a) => a.isLeader) ||
        agents[agents.length - 1];
      const generator = agents.find((a) => a.agent_id !== critic.agent_id) || agents[0];
      const supporters = agents.filter(
        (a) => a.agent_id !== critic.agent_id && a.agent_id !== generator.agent_id
      );

      const generatorRoute = resolveAgentRoute(generator, leaderModel, workerFastModel);
      const criticRoute = resolveAgentRoute({ ...critic, isLeader: true }, leaderModel, workerFastModel);

      // 보조 워커가 있으면 먼저 참고 자료/사전 분석 1회 수집
      let supportNotes = "";
      if (supporters.length > 0) {
        emit(
          makeLog(
            "orchestrator",
            "생성·비평 관제",
            "info",
            `보조 워커 ${supporters.length}인 사전 자료 수집 진행`
          )
        );
        const supporterResults = await executeWithProfileQueue(
          supporters.map((s) => ({
            agent: s,
            route: resolveAgentRoute(s, leaderModel, workerFastModel),
          })),
          ({ agent, route }, idx) =>
            executeAgentTask({
              workspace,
              task,
              spec: {
                agent,
                route,
                thinkingMessage: `생성자 지원 자료 수집 중...`,
                workingMessage: `사전 분석 및 근거 자료 정리 중`,
                doneMessagePrefix: `지원 자료 수집 완료`,
                doneCoords: getRoundTableCoords(idx, supporters.length),
                userPrompt: `## 미션\n${task}\n\n## 요청\n생성자(${generator.name})가 초안을 작성할 때 참고할 핵심 사실, 제약사항, 체크포인트를 간결히 정리하세요.`,
              },
              leaderModel,
              apiKey,
              emit,
              signal,
            }),
          signal
        );
        results.push(...supporterResults);
        supportNotes = formatResultsForPrompt(supporterResults, "");
        throwIfAborted(signal);
      }

      let latestDraft = "";
      let latestCritique = "";
      const MAX_ROUNDS = 2;

      for (let round = 1; round <= MAX_ROUNDS; round++) {
        throwIfAborted(signal);
        const genPrompt =
          round === 1
            ? [
                `## 미션\n${task}`,
                supportNotes ? `## 팀 사전 참고 자료\n${supportNotes}` : "",
                `## 요청 (Round 1 초안 생성)\n비평가(${critic.name})의 검수를 통과할 수 있도록 구체적이고 완성도 높은 초안을 마크다운으로 작성하세요.`,
              ]
                .filter(Boolean)
                .join("\n\n")
            : [
                `## 미션\n${task}`,
                `## 이전 초안\n${latestDraft}`,
                `## 비평가(${critic.name})의 반려 피드백\n${latestCritique}`,
                `## 요청 (Round ${round} 수정본 생성)\n비평가의 지적 사항을 모두 반영하여 개선된 최종본을 작성하세요.`,
              ].join("\n\n");

        const genRes = await executeAgentTask({
          workspace,
          task,
          spec: {
            agent: generator,
            route: generatorRoute,
            thinkingMessage: `[Round ${round}/${MAX_ROUNDS}] ${round === 1 ? "초안 설계" : "피드백 반영 수정"} 중...`,
            workingMessage: `[Round ${round}/${MAX_ROUNDS}] 결과물 생성 중`,
            doneMessagePrefix: `Round ${round} 생성 완료`,
            nodeRunningDesc: `Round ${round} 생성 중`,
            nodeDoneDesc: `Round ${round} 생성 완료`,
            thoughtDetail: `Generator Round ${round}`,
            userPrompt: genPrompt,
          },
          leaderModel,
          apiKey,
          emit,
          signal,
          throwOnError: true,
        });
        latestDraft = genRes.output;
        results.push(genRes);

        throwIfAborted(signal);

        const criticPrompt = [
          `## 원래 미션\n${task}`,
          `## 생성자(${generator.name})의 Round ${round} 산출물\n${latestDraft}`,
          `## 검수 지침 (필수 형식)\n응답의 **첫 번째 줄**에 반드시 \`[APPROVED]\` 또는 \`[REVISE]\` 태그 중 하나를 단독으로 표기한 뒤, 그 아래에 검수 근거·강점·보완 요구사항을 구체적으로 작성하세요.`,
          round === MAX_ROUNDS
            ? `참고: 이번이 최종 ${MAX_ROUNDS}라운드 검수입니다. 치명적 결함이 없다면 승인 여부와 최종 보완 포인트를 명확히 정리하세요.`
            : `완성도가 충분하면 \`[APPROVED]\`, 수정이 필요하면 \`[REVISE]\`를 선택하세요.`,
        ].join("\n\n");

        const criticRes = await executeAgentTask({
          workspace,
          task,
          spec: {
            agent: critic,
            route: criticRoute,
            thinkingMessage: `[Round ${round}/${MAX_ROUNDS}] 산출물 비평·검수 중...`,
            workingMessage: `[Round ${round}/${MAX_ROUNDS}] 품질 기준 대조 및 피드백 작성 중`,
            doneMessagePrefix: `Round ${round} 검수 완료`,
            doneCoords: getRoundTableCoords(0, 2),
            nodeRunningDesc: `Round ${round} 검수 중`,
            nodeDoneDesc: `Round ${round} 검수 완료`,
            thoughtDetail: `Critic Round ${round}`,
            userPrompt: criticPrompt,
          },
          leaderModel,
          apiKey,
          emit,
          signal,
          throwOnError: true,
        });
        latestCritique = criticRes.output;
        results.push(criticRes);

        const isApproved = /\[APPROVED\]/i.test(latestCritique);
        emit(
          makeLog(
            critic.agent_id,
            critic.name,
            isApproved ? "info" : "warn",
            isApproved
              ? `[Round ${round}] [APPROVED] 검수 승인 — 루프를 종료합니다.`
              : `[Round ${round}] [REVISE] 수정 요청 — ${round < MAX_ROUNDS ? "재생성 라운드로 전환합니다." : "최종 라운드 완료"}`
          )
        );

        if (isApproved) break;
      }

      const finalReport = [
        `# 🎯 생성·비평 최종 결과서`,
        `## 최종 생성 산출물 (${generator.name})`,
        latestDraft,
        `---`,
        `## 최종 검수 의견 (${critic.name})`,
        latestCritique,
      ].join("\n\n");

      emit({
        type: "run_complete",
        runId,
        finalReport,
        results,
        totalDurationMs: Date.now() - startedAt,
        timestamp: Date.now(),
      });
      return;
    }

    // =========================================================================
    // 4. [FAN_OUT_IN] 1 디스패처 -> N 병렬 수집 -> 1 애그리게이터 종합 (Map-Reduce)
    // =========================================================================
    if (effectiveTopology === "fan_out_in") {
      const aggregator = agents.find((a) => a.isLeader) || agents[agents.length - 1];
      const dispatcherRegex = /디스패처|배분|분배|dispatch|planner|기획/i;
      const separateDispatcher =
        agents.length >= 3
          ? agents.find(
              (a) => a.agent_id !== aggregator.agent_id && dispatcherRegex.test(`${a.name} ${a.role}`)
            )
          : undefined;
      const dispatcher = separateDispatcher || aggregator;
      const collectors = agents.filter(
        (a) => a.agent_id !== aggregator.agent_id && a.agent_id !== dispatcher.agent_id
      );

      const dispatcherRoute = resolveAgentRoute({ ...dispatcher, isLeader: true }, leaderModel, workerFastModel);
      const aggregatorRoute = resolveAgentRoute({ ...aggregator, isLeader: true }, leaderModel, workerFastModel);

      emit(
        makeLog(
          "orchestrator",
          "병렬 수집·종합 관제",
          "info",
          `Fan-Out/Fan-In 시작 — 디스패처: ${dispatcher.name}, 수집기: ${collectors.length}인, 애그리게이터: ${aggregator.name}`
        )
      );

      if (collectors.length === 0) {
        const soloRes = await executeAgentTask({
          workspace,
          task,
          spec: {
            agent: aggregator,
            route: aggregatorRoute,
            thinkingMessage: `단독 수집 및 종합 중...`,
            workingMessage: `최종 리포트 생성 중`,
            doneMessagePrefix: `종합 완료`,
            userPrompt: `## 미션\n${task}\n\n## 요청\n단독 모드입니다. 다각도 자료를 정리하여 최종 마크다운 리포트를 작성하세요.`,
          },
          leaderModel,
          apiKey,
          emit,
          signal,
          throwOnError: true,
        });
        results.push(soloRes);
        emit({
          type: "run_complete",
          runId,
          finalReport: soloRes.output,
          results,
          totalDurationMs: Date.now() - startedAt,
          timestamp: Date.now(),
        });
        return;
      }

      // Phase 1: Fan-Out 작업 분해
      const collectorRoster = collectors
        .map((c, idx) => `${idx + 1}. ${c.name} (${c.role}) — 도구: ${(c.mcp_tools || []).join(", ") || "기본"}`)
        .join("\n");

      const dispatchRes = await executeAgentTask({
        workspace,
        task,
        spec: {
          agent: dispatcher,
          route: dispatcherRoute,
          thinkingMessage: `[Fan-Out] 병렬 수집 과제 분해 중...`,
          workingMessage: `[Fan-Out] ${collectors.length}개 수집기 작업 배분 중`,
          doneMessagePrefix: `Fan-Out 배분 완료`,
          nodeRunningDesc: `Fan-Out 작업 분배 중`,
          nodeDoneDesc: `Fan-Out 배분 완료`,
          thoughtDetail: `Phase 1: Fan-Out`,
          userPrompt: [
            `## 전체 미션\n${task}`,
            `## 병렬 수집 워커 목록\n${collectorRoster}`,
            `## 요청 (Fan-Out)\n각 수집 워커가 중복 없이 독립적으로 조사·수집해야 할 세부 과제와 출력 형식을 항목별로 명확히 분배하세요.`,
          ].join("\n\n"),
        },
        leaderModel,
        apiKey,
        emit,
        signal,
        throwOnError: true,
      });
      if (dispatcher.agent_id !== aggregator.agent_id) {
        results.push(dispatchRes);
      }

      throwIfAborted(signal);

      // Phase 2: Parallel Map 수집 실행
      const collectorRoutes = collectors.map((c) => ({
        agent: c,
        route: resolveAgentRoute(c, leaderModel, workerFastModel),
      }));

      const mapResults = await executeWithProfileQueue(
        collectorRoutes,
        ({ agent, route }, idx) =>
          executeAgentTask({
            workspace,
            task,
            spec: {
              agent,
              route,
              thinkingMessage: `[Map] 배정 과제 확인 중...`,
              workingMessage: `[Map] 병렬 수집·분석 수행 중 (${route.profile})`,
              doneMessagePrefix: `수집 보고 완료`,
              doneCoords: getRoundTableCoords(idx, collectors.length),
              nodeRunningDesc: `병렬 수집 실행 중`,
              nodeDoneDesc: `수집 데이터 제출 완료`,
              thoughtDetail: `Phase 2: Map (${idx + 1}/${collectors.length})`,
              userPrompt: [
                `## 전체 미션\n${task}`,
                `## 디스패처(${dispatcher.name}) 배분 지침\n${dispatchRes.output}`,
                `## 요청 (Map 수집)\n"${agent.name} (${agent.role})"에게 배정된 범위의 핵심 데이터, 근거, 인사이트를 빠짐없이 구조화해 제출하세요.`,
              ].join("\n\n"),
            },
            leaderModel,
            apiKey,
            emit,
            signal,
          }),
        signal
      );
      results.push(...mapResults);
      throwIfAborted(signal);

      // Phase 3: Fan-In Reduce 종합
      const reduceRes = await executeAgentTask({
        workspace,
        task,
        spec: {
          agent: aggregator,
          route: aggregatorRoute,
          thinkingMessage: `[Fan-In] 수집 결과 ${mapResults.length}건 병합·검증 중...`,
          workingMessage: `[Fan-In] 최종 마스터 리포트 종합 중`,
          doneMessagePrefix: `Fan-In 최종 종합 완료`,
          nodeRunningDesc: `Fan-In 종합 중`,
          nodeDoneDesc: `Fan-In 종합 완료`,
          thoughtDetail: `Phase 3: Fan-In Reduce`,
          userPrompt: [
            `## 원래 미션\n${task}`,
            `## 초기 배분 계획\n${dispatchRes.output}`,
            `## 병렬 수집 결과 (${mapResults.length}건)\n${formatResultsForPrompt(mapResults, "수집 결과 없음")}`,
            `## 요청 (Fan-In Reduce)\n모든 수집 결과를 중복 제거·교차 검증하고 일관된 구조의 최종 종합 리포트(마크다운)를 완성하세요.`,
          ].join("\n\n"),
        },
        leaderModel,
        apiKey,
        emit,
        signal,
        throwOnError: true,
      });

      results.unshift(reduceRes);

      emit({
        type: "run_complete",
        runId,
        finalReport: reduceRes.output,
        results,
        totalDurationMs: Date.now() - startedAt,
        timestamp: Date.now(),
      });
      return;
    }

    // =========================================================================
    // 5. [HIERARCHICAL] 1단계 리더 지시 하달 -> 2단계 워커 병렬/큐 실행 -> 3단계 리더 종합
    // =========================================================================
    const leader = agents.find((a) => a.isLeader) || agents[0];
    const workers = agents.filter((a) => a.agent_id !== leader.agent_id);
    const leaderRoute = resolveAgentRoute({ ...leader, isLeader: true }, leaderModel, workerFastModel);

    emit(
      makeLog(
        leader.agent_id,
        leader.name,
        "info",
        `계층형 오케스트레이션 시작 — 리더 [${leaderRoute.profile}/${leaderRoute.model}], 워커 ${workers.length}인`
      )
    );

    const workerRoutes = workers.map((w) => ({
      agent: w,
      route: resolveAgentRoute(w, leaderModel, workerFastModel),
    }));
    for (const { agent: w, route: r } of workerRoutes) {
      emit({
        type: "agent_state",
        agent_id: w.agent_id,
        state: "IDLE",
        status_message: "리더 지시 대기 중...",
        profile: r.profile,
        model: r.model,
        target_coords: w.coords,
        timestamp: Date.now(),
      });
    }

    // [1단계] 리더 미션 분석 & 지시 하달
    let dispatchBrief = task;
    if (workers.length > 0) {
      const dispatchStart = Date.now();
      emit({
        type: "agent_state",
        agent_id: leader.agent_id,
        state: "THINKING",
        status_message: "미션 분석 및 분과별 지시서 작성 중...",
        profile: leaderRoute.profile,
        model: leaderRoute.model,
        target_coords: leader.coords,
        timestamp: Date.now(),
      });
      updateWorkflowNodesForAgent(workspace, leader.agent_id, "running", "미션 분해 및 지시 하달 중", emit);

      emit(
        makeLog(
          leader.agent_id,
          leader.name,
          "thought",
          `[1단계: 지시 하달] 미션 분석 중 (${leaderRoute.profile}/${leaderRoute.model})`
        )
      );

      emit({
        type: "agent_state",
        agent_id: leader.agent_id,
        state: "WORKING",
        status_message: "각 분과 워커에게 임무 하달 중...",
        profile: leaderRoute.profile,
        model: leaderRoute.model,
        timestamp: Date.now(),
      });

      const workerRoster = workerRoutes
        .map(
          ({ agent: w, route: r }, idx) =>
            `${idx + 1}. ${w.name} (${w.role}) — 프로필: ${r.profile}, 도구: ${(w.mcp_tools || []).join(", ") || "기본"}`
        )
        .join("\n");

      const dispatchRes = await callHermesAgent({
        agent: leader,
        route: leaderRoute,
        leaderModel,
        messages: [
          { role: "system", content: buildAgentSystemPrompt(workspace, leader) },
          {
            role: "user",
            content: [
              `## 사용자 미션\n${task}`,
              `## 소속 분과 워커\n${workerRoster}`,
              `## 요청\n각 워커가 담당해야 할 핵심 조사·작업 지시사항과 최종 통합 기준을 간결하게 항목별로 하달하세요.`,
            ].join("\n\n"),
          },
        ],
        apiKey,
        emit,
        signal,
      });

      dispatchBrief = dispatchRes.content;
      emit(
        makeLog(
          leader.agent_id,
          leader.name,
          "info",
          `지시서 하달 완료 (${((Date.now() - dispatchStart) / 1000).toFixed(1)}s)`,
          dispatchBrief.slice(0, 220)
        )
      );
    }

    // [2단계] 분과 워커 실행 (로컬 zena-fast는 순차 큐, 외부 zena는 병렬 실행)
    const workerResults = await executeWithProfileQueue(
      workerRoutes,
      ({ agent: worker, route }, idx) =>
        executeAgentTask({
          workspace,
          task,
          spec: {
            agent: worker,
            route,
            thinkingMessage: `지시 수신 (${route.profile})`,
            workingMessage: `분과 보고서 작성 중 (${route.model})`,
            doneMessagePrefix: `원형실 보고 완료`,
            doneCoords: getRoundTableCoords(idx, workers.length),
            nodeRunningDesc: `${worker.name} 작업 수행 중`,
            nodeDoneDesc: `분과 보고 제출 완료`,
            userPrompt: [
              `## 전체 미션\n${task}`,
              `## 총괄 리더(${leader.name}) 지시사항\n${dispatchBrief}`,
              `## 요청\n"${worker.name} (${worker.role})" 관점에서 전문 분석 및 실행 결과를 리더에게 보고할 분량으로 작성하세요.`,
            ].join("\n\n"),
          },
          leaderModel,
          apiKey,
          emit,
          signal,
        }),
      signal
    );

    results.push(...workerResults);
    throwIfAborted(signal);

    // [3단계] 리더 최종 종합 리포트 생성
    const reportsSection = formatResultsForPrompt(workerResults, "단독 리더 모드입니다.");
    const leaderResult = await executeAgentTask({
      workspace,
      task,
      spec: {
        agent: leader,
        route: leaderRoute,
        thinkingMessage: "분과 보고 취합 및 최종 검증 중...",
        workingMessage: "최종 팀 종합 리포트 작성 중...",
        doneMessagePrefix: "최종 종합 완료",
        nodeRunningDesc: "최종 종합 및 검증 중",
        nodeDoneDesc: "최종 종합 승인 완료",
        thoughtDetail: `[3단계: 최종 종합] 분과 보고 ${workerResults.length}건 취합`,
        userPrompt: [
          `## 원래 미션\n${task}`,
          `## 초기 지시사항\n${dispatchBrief}`,
          `## 각 분과 워커 보고서\n${reportsSection}`,
          `## 요청\n위 분과 보고서들을 종합하여 핵심 결론, 실행 계획, 주의사항이 담긴 최종 팀 리포트(마크다운)를 작성하세요.`,
        ].join("\n\n"),
      },
      leaderModel,
      apiKey,
      emit,
      signal,
      throwOnError: true,
    });
    results.unshift(leaderResult);

    emit({
      type: "run_complete",
      runId,
      finalReport: leaderResult.output,
      results,
      totalDurationMs: Date.now() - startedAt,
      timestamp: Date.now(),
    });
  } catch (err: any) {
    if (isAbortError(err) || signal?.aborted) {
      emit(makeLog("orchestrator", "팀 오케스트레이터", "warn", "실행이 중단되었습니다."));
      return;
    }
    const message = err?.message || "워크스페이스 오케스트레이션 중 오류가 발생했습니다.";
    emit(makeLog("orchestrator", "팀 오케스트레이터", "error", message));
    emit({
      type: "run_error",
      runId,
      message,
      timestamp: Date.now(),
    });
  }
}
