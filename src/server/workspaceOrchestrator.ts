import {
  AgentLogEntry,
  HermesProfileId,
  MultiAgentTopology,
  WorkspaceAgent,
  WorkspaceAgentRoute,
  WorkspaceAgentRunResult,
  WorkspaceConfig,
  WorkspaceRunEvent,
} from "@/types/workspace";
import { isFastLocalModel } from "@/features/chat/openAiChat";

const HERMES_GATEWAY_BASE = process.env.HERMES_GATEWAY_URL || "http://localhost:8643";
const DEFAULT_API_KEY = "zena-local-api-key-2026";
const AGENT_TIMEOUT_MS = 90000;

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
  profile: HermesProfileId,
  model: string,
  messages: ChatMessage[],
  apiKey: string,
  signal?: AbortSignal
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AGENT_TIMEOUT_MS);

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
        max_tokens: 900,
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
      throw new Error(`Hermes [${profile}/${model}] 응답 시간 초과 (${AGENT_TIMEOUT_MS / 1000}s)`);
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
}): Promise<{ content: string; usedProfile: HermesProfileId; usedModel: string }> {
  const { agent, route, leaderModel, messages, apiKey, emit, signal } = params;
  throwIfAborted(signal);

  try {
    const content = await fetchCompletionOnce(route.profile, route.model, messages, apiKey, signal);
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

    const fallbackContent = await fetchCompletionOnce("zena", leaderModel, messages, apiKey, signal);
    return { content: fallbackContent, usedProfile: "zena", usedModel: leaderModel };
  }
}

function buildAgentSystemPrompt(workspace: WorkspaceConfig, agent: WorkspaceAgent): string {
  const toolsText = agent.mcp_tools?.length ? agent.mcp_tools.join(", ") : "없음";
  const soulHint = agent.log_detail ? `\n참고 컨텍스트/지침:\n${agent.log_detail.slice(0, 600)}` : "";
  return [
    `당신은 멀티에이전트 워크스페이스 "${workspace.title}" 소속 에이전트 "${agent.name}"입니다.`,
    `- 역할: ${agent.role}`,
    `- 보유 MCP 도구 목록(참고용): ${toolsText}`,
    soulHint,
    `규칙:`,
    `1. 한국어로 간결하고 실무적인 마크다운으로 작성하세요.`,
    `2. 과장된 수식어 없이 핵심 분석, 실행 항목, 리스크/근거를 구조화해 보고하세요.`,
    `3. 실제 호출하지 않은 외부 API 실행 결과를 지어내지 말고, 제시된 역할과 데이터 범위 안에서 명확히 제안·분석하세요.`,
  ]
    .filter(Boolean)
    .join("\n");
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

/**
 * 워크스페이스 에이전트 팀 오케스트레이션 실행기 (Phase 3-A: hierarchical & sequential)
 */
export async function runWorkspaceOrchestration(
  params: WorkspaceOrchestrationParams,
  emit: (ev: WorkspaceRunEvent) => void,
  signal?: AbortSignal
): Promise<void> {
  const startedAt = Date.now();
  const runId = `run_${startedAt}_${Math.random().toString(36).slice(2, 7)}`;
  const { workspace, task } = params;
  const requestedTopology: MultiAgentTopology = params.topology || workspace.topology || "hierarchical";
  const effectiveTopology: "hierarchical" | "sequential" =
    requestedTopology === "sequential" ? "sequential" : "hierarchical";

  const leaderModel = (params.leaderModel || "solar").trim() || "solar";
  const workerFastModel = (params.workerFastModel || "").trim();
  const apiKey = params.apiKey || DEFAULT_API_KEY;
  const agents = workspace.agents || [];

  emit({
    type: "run_start",
    runId,
    workspaceId: workspace.workspace_id,
    topology: requestedTopology,
    effectiveTopology,
    task,
    timestamp: startedAt,
  });

  if (requestedTopology !== effectiveTopology) {
    emit(
      makeLog(
        "orchestrator",
        "팀 오케스트레이터",
        "warn",
        `토폴로지 "${requestedTopology}"는 Phase 3-B 확장 예정입니다. Phase 3-A에서는 "hierarchical" 모드로 실행합니다.`
      )
    );
  }

  try {
    throwIfAborted(signal);
    const results: WorkspaceAgentRunResult[] = [];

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
        const stepStart = Date.now();

        emit({
          type: "agent_state",
          agent_id: agent.agent_id,
          state: "THINKING",
          status_message: `[Step ${i + 1}/${agents.length}] 입력 검토 중...`,
          profile: route.profile,
          model: route.model,
          target_coords: agent.coords,
          timestamp: Date.now(),
        });
        updateWorkflowNodesForAgent(workspace, agent.agent_id, "running", `Step ${i + 1} 실행 중`, emit);

        emit(
          makeLog(
            agent.agent_id,
            agent.name,
            "thought",
            `배정: [${route.profile}] ${route.model} (${route.reason})`,
            `Step ${i + 1}/${agents.length}`
          )
        );

        if (agent.mcp_tools && agent.mcp_tools.length > 0) {
          emit({
            type: "agent_state",
            agent_id: agent.agent_id,
            state: "TOOL_CALL",
            status_message: `도구 준비: ${agent.mcp_tools[0]}`,
            profile: route.profile,
            model: route.model,
            timestamp: Date.now(),
          });
          emit(
            makeLog(
              agent.agent_id,
              agent.name,
              "tool",
              `MCP 컨텍스트 바인딩: [${agent.mcp_tools.join(", ")}]`
            )
          );
        }

        emit({
          type: "agent_state",
          agent_id: agent.agent_id,
          state: "WORKING",
          status_message: `[Step ${i + 1}] 작업 수행 중 (${route.profile})`,
          profile: route.profile,
          model: route.model,
          timestamp: Date.now(),
        });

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
          const { content, usedProfile, usedModel } = await callHermesAgent({
            agent,
            route,
            leaderModel,
            messages: [
              { role: "system", content: buildAgentSystemPrompt(workspace, agent) },
              { role: "user", content: userPrompt },
            ],
            apiKey,
            emit,
            signal,
          });

          prevOutput = content;
          const result: WorkspaceAgentRunResult = {
            agent_id: agent.agent_id,
            agent_name: agent.name,
            role: agent.role,
            profile: usedProfile,
            model: usedModel,
            output: content,
            durationMs: Date.now() - stepStart,
            status: "done",
          };
          results.push(result);

          emit({
            type: "agent_state",
            agent_id: agent.agent_id,
            state: "DONE",
            status_message: `Step ${i + 1} 완료 (${(result.durationMs / 1000).toFixed(1)}s)`,
            profile: usedProfile,
            model: usedModel,
            timestamp: Date.now(),
          });
          updateWorkflowNodesForAgent(workspace, agent.agent_id, "completed", `Step ${i + 1} 완료`, emit);
          emit({ type: "agent_output", result, timestamp: Date.now() });
          emit(
            makeLog(
              agent.agent_id,
              agent.name,
              "info",
              `Step ${i + 1} 완료 (${(result.durationMs / 1000).toFixed(1)}s, ${usedProfile}/${usedModel})`
            )
          );
        } catch (err: any) {
          if (isAbortError(err) || signal?.aborted) throw err;
          const failResult: WorkspaceAgentRunResult = {
            agent_id: agent.agent_id,
            agent_name: agent.name,
            role: agent.role,
            profile: route.profile,
            model: route.model,
            output: "",
            durationMs: Date.now() - stepStart,
            status: "error",
            error: err?.message || "실행 실패",
          };
          results.push(failResult);
          emit({
            type: "agent_state",
            agent_id: agent.agent_id,
            state: "ERROR",
            status_message: `오류: ${(err?.message || "실패").slice(0, 28)}`,
            profile: route.profile,
            model: route.model,
            timestamp: Date.now(),
          });
          updateWorkflowNodesForAgent(workspace, agent.agent_id, "error", err?.message, emit);
          emit({ type: "agent_output", result: failResult, timestamp: Date.now() });
          emit(makeLog(agent.agent_id, agent.name, "error", `Step ${i + 1} 실패: ${err?.message}`));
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
    // [HIERARCHICAL] 1단계 리더 지시 하달 -> 2단계 워커 병렬/큐 실행 -> 3단계 리더 종합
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

    // 워커 초기 라우팅 로그 & 상태 미리 표기
    const workerRoutes = new Map<string, WorkspaceAgentRoute>();
    for (const w of workers) {
      const r = resolveAgentRoute(w, leaderModel, workerFastModel);
      workerRoutes.set(w.agent_id, r);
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

      const workerRoster = workers
        .map((w, idx) => {
          const r = workerRoutes.get(w.agent_id)!;
          return `${idx + 1}. ${w.name} (${w.role}) — 프로필: ${r.profile}, 도구: ${(w.mcp_tools || []).join(", ") || "기본"}`;
        })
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
    const runSingleWorker = async (worker: WorkspaceAgent, idx: number): Promise<WorkspaceAgentRunResult> => {
      throwIfAborted(signal);
      const route = workerRoutes.get(worker.agent_id) || resolveAgentRoute(worker, leaderModel, workerFastModel);
      const wStart = Date.now();

      emit({
        type: "agent_state",
        agent_id: worker.agent_id,
        state: "THINKING",
        status_message: `지시 수신 (${route.profile})`,
        profile: route.profile,
        model: route.model,
        target_coords: worker.coords,
        timestamp: Date.now(),
      });
      updateWorkflowNodesForAgent(workspace, worker.agent_id, "running", `${worker.name} 작업 수행 중`, emit);

      emit(
        makeLog(
          worker.agent_id,
          worker.name,
          "thought",
          `배정: [${route.profile}] ${route.model} — ${route.reason}`
        )
      );

      if (worker.mcp_tools && worker.mcp_tools.length > 0) {
        emit({
          type: "agent_state",
          agent_id: worker.agent_id,
          state: "TOOL_CALL",
          status_message: `${worker.mcp_tools[0]} 호출 준비`,
          profile: route.profile,
          model: route.model,
          timestamp: Date.now(),
        });
        emit(
          makeLog(
            worker.agent_id,
            worker.name,
            "tool",
            `MCP 도구 연계: [${worker.mcp_tools.join(", ")}]`
          )
        );
      }

      emit({
        type: "agent_state",
        agent_id: worker.agent_id,
        state: "WORKING",
        status_message: `분과 보고서 작성 중 (${route.model})`,
        profile: route.profile,
        model: route.model,
        timestamp: Date.now(),
      });

      try {
        const { content, usedProfile, usedModel } = await callHermesAgent({
          agent: worker,
          route,
          leaderModel,
          messages: [
            { role: "system", content: buildAgentSystemPrompt(workspace, worker) },
            {
              role: "user",
              content: [
                `## 전체 미션\n${task}`,
                `## 총괄 리더(${leader.name}) 지시사항\n${dispatchBrief}`,
                `## 요청\n"${worker.name} (${worker.role})" 관점에서 전문 분석 및 실행 결과를 리더에게 보고할 분량으로 작성하세요.`,
              ].join("\n\n"),
            },
          ],
          apiKey,
          emit,
          signal,
        });

        const angle = (2 * Math.PI * idx) / Math.max(1, workers.length);
        const reportCoords: [number, number] = [
          Number((10 + Math.cos(angle) * 1.4).toFixed(2)),
          Number((7 + Math.sin(angle) * 1.4).toFixed(2)),
        ];

        const result: WorkspaceAgentRunResult = {
          agent_id: worker.agent_id,
          agent_name: worker.name,
          role: worker.role,
          profile: usedProfile,
          model: usedModel,
          output: content,
          durationMs: Date.now() - wStart,
          status: "done",
        };

        emit({
          type: "agent_state",
          agent_id: worker.agent_id,
          state: "DONE",
          status_message: `원형실 보고 완료 (${(result.durationMs / 1000).toFixed(1)}s)`,
          profile: usedProfile,
          model: usedModel,
          target_coords: reportCoords,
          timestamp: Date.now(),
        });
        updateWorkflowNodesForAgent(workspace, worker.agent_id, "completed", "분과 보고 제출 완료", emit);
        emit({ type: "agent_output", result, timestamp: Date.now() });
        emit(
          makeLog(
            worker.agent_id,
            worker.name,
            "info",
            `보고 완료 (${(result.durationMs / 1000).toFixed(1)}s, ${usedProfile}/${usedModel})`
          )
        );
        return result;
      } catch (err: any) {
        if (isAbortError(err) || signal?.aborted) throw err;
        const failResult: WorkspaceAgentRunResult = {
          agent_id: worker.agent_id,
          agent_name: worker.name,
          role: worker.role,
          profile: route.profile,
          model: route.model,
          output: "",
          durationMs: Date.now() - wStart,
          status: "error",
          error: err?.message || "작업 실패",
        };
        emit({
          type: "agent_state",
          agent_id: worker.agent_id,
          state: "ERROR",
          status_message: `오류: ${(err?.message || "실패").slice(0, 26)}`,
          profile: route.profile,
          model: route.model,
          timestamp: Date.now(),
        });
        updateWorkflowNodesForAgent(workspace, worker.agent_id, "error", err?.message, emit);
        emit({ type: "agent_output", result: failResult, timestamp: Date.now() });
        emit(makeLog(worker.agent_id, worker.name, "error", `작업 실패: ${err?.message}`));
        return failResult;
      }
    };

    const fastWorkers: Array<{ worker: WorkspaceAgent; idx: number }> = [];
    const fullWorkers: Array<{ worker: WorkspaceAgent; idx: number }> = [];
    workers.forEach((w, idx) => {
      const r = workerRoutes.get(w.agent_id)!;
      if (r.profile === "zena-fast") {
        fastWorkers.push({ worker: w, idx });
      } else {
        fullWorkers.push({ worker: w, idx });
      }
    });

    const runFastQueue = async (): Promise<WorkspaceAgentRunResult[]> => {
      const fastResults: WorkspaceAgentRunResult[] = [];
      for (const item of fastWorkers) {
        throwIfAborted(signal);
        fastResults.push(await runSingleWorker(item.worker, item.idx));
      }
      return fastResults;
    };

    const [fastQueueResults, fullParallelResults] = await Promise.all([
      runFastQueue(),
      Promise.all(fullWorkers.map((item) => runSingleWorker(item.worker, item.idx))),
    ]);

    const workerResults = [...fastQueueResults, ...fullParallelResults];
    results.push(...workerResults);

    throwIfAborted(signal);

    // [3단계] 리더 최종 종합 리포트 생성
    const synthStart = Date.now();
    emit({
      type: "agent_state",
      agent_id: leader.agent_id,
      state: "THINKING",
      status_message: "분과 보고 취합 및 최종 검증 중...",
      profile: leaderRoute.profile,
      model: leaderRoute.model,
      target_coords: leader.coords,
      timestamp: Date.now(),
    });
    emit(
      makeLog(
        leader.agent_id,
        leader.name,
        "thought",
        `[3단계: 최종 종합] 분과 보고 ${workerResults.length}건 취합 중`
      )
    );
    emit({
      type: "agent_state",
      agent_id: leader.agent_id,
      state: "WORKING",
      status_message: "최종 팀 종합 리포트 작성 중...",
      profile: leaderRoute.profile,
      model: leaderRoute.model,
      timestamp: Date.now(),
    });

    const reportsSection =
      workerResults.length > 0
        ? workerResults
            .map((r) =>
              r.status === "done"
                ? `### ${r.agent_name} (${r.role}) [${r.profile}/${r.model}]\n${r.output}`
                : `### ${r.agent_name} (${r.role}) [ERROR]\n실패 사유: ${r.error}`
            )
            .join("\n\n---\n\n")
        : "단독 리더 모드입니다.";

    const finalRes = await callHermesAgent({
      agent: leader,
      route: leaderRoute,
      leaderModel,
      messages: [
        { role: "system", content: buildAgentSystemPrompt(workspace, leader) },
        {
          role: "user",
          content: [
            `## 원래 미션\n${task}`,
            `## 초기 지시사항\n${dispatchBrief}`,
            `## 각 분과 워커 보고서\n${reportsSection}`,
            `## 요청\n위 분과 보고서들을 종합하여 핵심 결론, 실행 계획, 주의사항이 담긴 최종 팀 리포트(마크다운)를 작성하세요.`,
          ].join("\n\n"),
        },
      ],
      apiKey,
      emit,
      signal,
    });

    const leaderResult: WorkspaceAgentRunResult = {
      agent_id: leader.agent_id,
      agent_name: leader.name,
      role: leader.role,
      profile: finalRes.usedProfile,
      model: finalRes.usedModel,
      output: finalRes.content,
      durationMs: Date.now() - synthStart,
      status: "done",
    };
    results.unshift(leaderResult);

    emit({
      type: "agent_state",
      agent_id: leader.agent_id,
      state: "DONE",
      status_message: `최종 종합 완료 (${(leaderResult.durationMs / 1000).toFixed(1)}s)`,
      profile: finalRes.usedProfile,
      model: finalRes.usedModel,
      timestamp: Date.now(),
    });
    updateWorkflowNodesForAgent(workspace, leader.agent_id, "completed", "최종 종합 승인 완료", emit);
    emit({ type: "agent_output", result: leaderResult, timestamp: Date.now() });
    emit(
      makeLog(
        leader.agent_id,
        leader.name,
        "info",
        `최종 팀 리포트 생성 완료 (총 ${((Date.now() - startedAt) / 1000).toFixed(1)}s)`
      )
    );

    emit({
      type: "run_complete",
      runId,
      finalReport: finalRes.content,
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
