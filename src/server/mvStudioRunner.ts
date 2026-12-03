import {
  AgentLogEntry,
  AgentState,
  Artifact,
  KpopMetaPipelineStage,
  KpopMetaPipelineState,
  MetaPipelineEvent,
  WorkspaceAgent,
  WorkspaceAgentRunResult,
  WorkspaceConfig,
  WorkspaceRunEvent,
} from "@/types/workspace";
import { MV_PIPELINE_MODEL, runKpopMvMetaPipeline } from "@/server/metaWorkflowRunner";

/**
 * MV 작업실: K-POP MV 메타파이프라인을 실행하면서 각 단계의 실제 작업 주체
 * (Suno, 디렉터 LLM, Comfy-Flux, Comfy-MiniMax H3, Vision Critic, FFmpeg)를
 * 워크룸 에이전트로 보여 준다. 에이전트 상태·말풍선은 파이프라인 이벤트에서만 만든다.
 */

export const MV_AGENT_IDS = {
  producer: "mv_producer",
  suno: "mv_suno",
  director: "mv_director",
  flux: "mv_flux",
  minimax: "mv_minimax",
  critic: "mv_critic",
  editor: "mv_editor",
} as const;

type MvAgentKey = keyof typeof MV_AGENT_IDS;

const NODE_BY_AGENT: Partial<Record<MvAgentKey, string>> = {
  suno: "wf_v1",
  director: "wf_v2",
  flux: "wf_v3",
  minimax: "wf_v4",
  critic: "wf_v5",
  editor: "wf_v6",
};

export type MvStudioOptions = {
  shotCount?: number;
  maxReviseAttempts?: number;
  aspectRatio?: "16:9" | "9:16" | "1:1";
  /** 비우면 새 곡 생성 (Suno 크레딧 사용) */
  reuseSunoTitle?: string;
  dryRun?: boolean;
  /** Stage 3 이미지 노드 (기본 hybrid) · 3090 턴어라운드 엔진 (기본 klein4b). 영상은 항상 5090 */
  imageNode?: "hybrid" | "3090" | "5090";
  imageModel?: "klein4b" | "dev";
};

export type MvStudioParams = {
  workspace: WorkspaceConfig;
  task: string;
  options?: MvStudioOptions;
  apiKey?: string;
};

const HEARTBEAT_MS = 10000;
const BUBBLE_MAX = 44;

function shorten(text: string, max = BUBBLE_MAX): string {
  const clean = text.replace(/^\[Stage \d\/5\]\s*/, "").replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function formatElapsed(ms: number): string {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function roundTableCoords(idx: number, total: number): [number, number] {
  const angle = (2 * Math.PI * idx) / Math.max(1, total) - Math.PI / 2;
  return [Number((10 + Math.cos(angle) * 1.4).toFixed(2)), Number((7 + Math.sin(angle) * 1.4).toFixed(2))];
}

const STAGE_OWNER: Record<KpopMetaPipelineStage, MvAgentKey> = { 1: "suno", 2: "director", 3: "flux", 4: "minimax", 5: "editor" };

/** 로그 한 줄이 어느 에이전트의 일인지 판단 */
function routeLog(stage: KpopMetaPipelineStage, message: string): MvAgentKey {
  // 단계 시작 로그는 그 단계 담당, 파이프라인 설정 로그는 PD
  if (/^\[Stage \d\/5\]/.test(message)) return STAGE_OWNER[stage];
  if (/LLM 모델 고정/.test(message)) return "producer";
  if (stage === 1) return "suno";
  if (stage === 2) return "director";
  if (stage === 3) {
    return /키프레임|H3 Image|샷 구성/i.test(message) ? "minimax" : "flux";
  }
  if (stage === 4) {
    if (/키프레임/.test(message)) return "minimax";
    if (/Critic|검수|판정|REVISE|APPROVED|프레임/i.test(message)) return "critic";
    return "minimax";
  }
  return "editor";
}

export async function runMvStudio(
  params: MvStudioParams,
  emit: (ev: WorkspaceRunEvent) => void,
  signal?: AbortSignal
): Promise<void> {
  const startedAt = Date.now();
  const { workspace } = params;
  const concept = params.task.trim();
  const opts = params.options || {};
  const runIdForEvents = `mvroom_${startedAt}`;

  const agents = {} as Record<MvAgentKey, WorkspaceAgent>;
  for (const key of Object.keys(MV_AGENT_IDS) as MvAgentKey[]) {
    const found = workspace.agents.find((a) => a.agent_id === MV_AGENT_IDS[key]);
    if (!found) {
      emit({ type: "run_error", runId: runIdForEvents, message: `MV 작업실 구성에 ${MV_AGENT_IDS[key]} 에이전트가 없습니다.`, timestamp: Date.now() });
      return;
    }
    agents[key] = found;
  }

  // 에이전트별 작업 기록 (인스펙터 출력용)
  const agentLogs: Record<MvAgentKey, string[]> = {
    producer: [],
    suno: [],
    director: [],
    flux: [],
    minimax: [],
    critic: [],
    editor: [],
  };
  const agentStartedAt: Partial<Record<MvAgentKey, number>> = {};
  const finished = new Set<MvAgentKey>();
  const results: WorkspaceAgentRunResult[] = [];

  // 현재 진행 중인 작업 (하트비트로 경과 시간 표시)
  const active = new Map<MvAgentKey, { message: string; since: number; state: AgentState }>();

  const modelLabel = (key: MvAgentKey): string => {
    switch (key) {
      case "suno":
        return `Suno + ${MV_PIPELINE_MODEL}`;
      case "director":
      case "critic":
        return MV_PIPELINE_MODEL;
      case "flux":
        return "ComfyUI FLUX.1";
      case "minimax":
        return "ComfyUI MiniMax-H3";
      case "editor":
        return "B-Node FFmpeg";
      default:
        return "pipeline";
    }
  };

  const log = (key: MvAgentKey | "orchestrator", level: AgentLogEntry["level"], message: string, detail?: string) => {
    const agent = key === "orchestrator" ? { agent_id: "orchestrator", name: "MV 파이프라인" } : agents[key];
    if (key !== "orchestrator") {
      agentLogs[key].push(`- [${new Date().toLocaleTimeString("ko-KR", { hour12: false })}] ${message}`);
    }
    emit({
      type: "log",
      entry: {
        id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        timestamp: Date.now(),
        agent_id: agent.agent_id,
        agent_name: agent.name,
        level,
        message,
        detail,
      },
    });
  };

  const setNode = (key: MvAgentKey, status: "idle" | "running" | "completed" | "error", description?: string) => {
    const nodeId = NODE_BY_AGENT[key];
    if (!nodeId) return;
    emit({ type: "workflow_node", node_id: nodeId, agent_id: agents[key].agent_id, status, description, timestamp: Date.now() });
  };

  const setState = (key: MvAgentKey, state: AgentState, message: string, coords?: [number, number]) => {
    emit({
      type: "agent_state",
      agent_id: agents[key].agent_id,
      state,
      status_message: shorten(message),
      model: modelLabel(key),
      ...(coords ? { target_coords: coords } : {}),
      timestamp: Date.now(),
    });
  };

  /** 에이전트가 일하는 중: 자기 자리로 돌아가 말풍선 갱신 */
  const work = (key: MvAgentKey, message: string, state: AgentState = "WORKING") => {
    if (!agentStartedAt[key]) agentStartedAt[key] = Date.now();
    const wasActive = active.has(key);
    active.set(key, { message, since: Date.now(), state });
    setState(key, state, message, wasActive ? undefined : agents[key].coords);
    setNode(key, "running", shorten(message, 60));
  };

  /** 에이전트 작업 종료: 원형 테이블에 보고 */
  const finish = (key: MvAgentKey, summary: string, ok = true) => {
    if (finished.has(key)) return;
    finished.add(key);
    active.delete(key);
    const seatOrder: MvAgentKey[] = ["suno", "director", "flux", "minimax", "critic", "editor"];
    const seat = Math.max(0, seatOrder.indexOf(key));
    setState(key, ok ? "DONE" : "ERROR", summary, ok ? roundTableCoords(seat, seatOrder.length) : undefined);
    setNode(key, ok ? "completed" : "error", shorten(summary, 60));
    const result: WorkspaceAgentRunResult = {
      agent_id: agents[key].agent_id,
      agent_name: agents[key].name,
      role: agents[key].role,
      profile: "zena",
      model: modelLabel(key),
      output: [`**${summary}**`, "", ...agentLogs[key]].join("\n"),
      durationMs: Date.now() - (agentStartedAt[key] || startedAt),
      status: ok ? "done" : "error",
      ...(ok ? {} : { error: summary }),
    };
    results.push(result);
    emit({ type: "agent_output", result, timestamp: Date.now() });
  };

  const heartbeat = setInterval(() => {
    for (const [key, info] of Array.from(active.entries())) {
      const elapsed = formatElapsed(Date.now() - info.since);
      setState(key, info.state, `${shorten(info.message, BUBBLE_MAX - 8)} · ${elapsed}`);
    }
  }, HEARTBEAT_MS);

  const handle = (ev: MetaPipelineEvent) => {
    switch (ev.type) {
      case "pipeline_start": {
        work("producer", ev.dryRun ? "Dry-Run 파이프라인 관제 시작" : "MV 파이프라인 관제 시작");
        log("producer", "info", `컨셉: ${ev.concept}${ev.dryRun ? " (Dry-Run)" : ""}`);
        break;
      }
      case "stage_start": {
        const owner = STAGE_OWNER;
        work("producer", `Stage ${ev.stage}/5 → ${agents[owner[ev.stage]].name.split(" (")[0]}에게 인계`);
        const starts: Record<KpopMetaPipelineStage, string> = {
          1: opts.reuseSunoTitle ? `Suno 곡 "${opts.reuseSunoTitle}" 불러오는 중` : "작사·Suno 곡 생성 준비",
          2: "스토리보드·샷 리스트 설계 중",
          3: "B-Node ComfyUI 모드 확인 중",
          4: "샷별 I2V 렌더 준비",
          5: "클립 연결·BGM 합성 준비",
        };
        work(owner[ev.stage], starts[ev.stage]);
        if (ev.stage === 4) work("critic", "렌더 대기 (5프레임 검수 예정)", "IDLE");
        break;
      }
      case "log": {
        const key = routeLog(ev.stage, ev.message);
        const level: AgentLogEntry["level"] = ev.level === "error" ? "error" : ev.level === "warn" ? "warn" : "info";
        log(key, level, ev.message);
        if (/^\[Stage \d\/5\]/.test(ev.message)) break; // 단계 시작 로그는 stage_start에서 처리

        // Stage 3: 캐릭터 시트가 끝나면 Flux 종료, 키프레임은 MiniMax-H3 몫
        if (ev.stage === 3 && /마스터 캐릭터 시트 완료/.test(ev.message)) {
          finish("flux", "멤버 참조·캐릭터 시트 완료");
          work("minimax", "샷 키프레임 생성 중 (H3 Image)");
          break;
        }
        if (!finished.has(key)) work(key, ev.message, level === "warn" ? "THINKING" : "WORKING");
        break;
      }
      case "shot_update": {
        const a = ev.artifact;
        if (a.status === "keyframe_done") {
          work("minimax", `${a.shotId} 키프레임 완료`);
        } else if (a.status === "rendering") {
          work("minimax", `${a.shotId} I2V 렌더 중 (시도 ${a.attempts})`);
          work("critic", `${a.shotId} 렌더 대기`, "IDLE");
        } else if (a.status === "reviewing") {
          work("minimax", `${a.shotId} 클립 완성 → Critic 전달`, "IDLE");
          work("critic", `${a.shotId} 5프레임 검수 중`, "THINKING");
        } else if (a.status === "failed") {
          work("minimax", `${a.shotId} 실패: ${a.error || ""}`, "ERROR");
        }
        break;
      }
      case "critic_review": {
        const verdictMsg =
          ev.verdict === "APPROVED"
            ? `${ev.shotId} [APPROVED]`
            : `${ev.shotId} [REVISE] ${ev.feedback}`;
        work("critic", verdictMsg, ev.verdict === "APPROVED" ? "WORKING" : "THINKING");
        log("critic", ev.verdict === "APPROVED" ? "info" : "warn", `${ev.shotId} 시도 ${ev.attempt}: [${ev.verdict}] ${ev.feedback}`);
        break;
      }
      case "stage_complete": {
        log("producer", "info", `Stage ${ev.stage} 완료: ${ev.summary}`);
        if (ev.stage === 1) finish("suno", ev.summary);
        if (ev.stage === 2) finish("director", ev.summary);
        if (ev.stage === 3) {
          finish("flux", "멤버 참조·캐릭터 시트 완료");
          work("minimax", "키프레임 완료, I2V 대기", "IDLE");
        }
        if (ev.stage === 4) {
          finish("minimax", ev.summary);
          finish("critic", ev.summary);
        }
        if (ev.stage === 5) finish("editor", ev.summary);
        break;
      }
      case "pipeline_error": {
        const key = STAGE_OWNER[ev.stage] === "flux" && finished.has("flux") ? "minimax" : STAGE_OWNER[ev.stage];
        finish(key, `실패: ${ev.message}`, false);
        break;
      }
      default:
        break;
    }
  };

  emit({
    type: "run_start",
    runId: runIdForEvents,
    workspaceId: workspace.workspace_id,
    topology: "sequential",
    effectiveTopology: "sequential",
    task: concept,
    timestamp: startedAt,
  });

  let finalState: KpopMetaPipelineState | null = null;
  try {
    finalState = await runKpopMvMetaPipeline(
      {
        concept,
        shotCount: opts.shotCount ?? 2,
        maxReviseAttempts: opts.maxReviseAttempts ?? 2,
        aspectRatio: opts.aspectRatio || "16:9",
        dryRun: Boolean(opts.dryRun),
        reuseSunoTitle: opts.reuseSunoTitle?.trim() || undefined,
        imageNode: opts.imageNode === "5090" || opts.imageNode === "3090" ? opts.imageNode : "hybrid",
        imageModel: opts.imageModel === "dev" ? "dev" : "klein4b",
        apiKey: params.apiKey,
      },
      (ev) => {
        try {
          handle(ev);
        } catch (err) {
          console.error("[mvStudioRunner] 이벤트 변환 실패:", err);
        }
      },
      signal
    );
  } catch (err: any) {
    clearInterval(heartbeat);
    if (signal?.aborted) return;
    emit({ type: "run_error", runId: runIdForEvents, message: err?.message || "MV 파이프라인 예외", timestamp: Date.now() });
    return;
  }
  clearInterval(heartbeat);

  if (signal?.aborted || finalState.status === "aborted") {
    log("orchestrator", "warn", "MV 파이프라인이 중단되었습니다.");
    return;
  }

  if (finalState.status !== "completed") {
    finish("producer", `중단: ${finalState.error || "원인 불명"}`, false);
    emit({
      type: "run_error",
      runId: finalState.runId,
      message: `Stage ${finalState.currentStage} 실패: ${finalState.error || "원인 불명"}`,
      timestamp: Date.now(),
    });
    return;
  }

  finish("producer", "최종 MV 완성 — 리포트 제출");

  const artifacts: Artifact[] = [];
  if (finalState.finalVideo?.previewUrl) {
    artifacts.push({
      id: `mv_final_${finalState.runId}`,
      title: `🎬 ${finalState.musicTrack?.title || "K-POP MV"} — 최종 MV`,
      type: "video",
      category: "video",
      content: finalState.finalVideo.previewUrl,
      createdAt: new Date().toISOString(),
      metadata: {
        filename: finalState.finalVideo.filename,
        smbPath: finalState.finalVideo.localWindowsPath,
        comfyViewUrl: finalState.finalVideo.previewUrl,
        modelUsed: "MiniMax-H3 + Suno",
        prompt: concept,
        duration: finalState.finalVideo.durationSec ? `${finalState.finalVideo.durationSec}s` : undefined,
      },
    });
  }

  emit({
    type: "run_complete",
    runId: finalState.runId,
    finalReport: buildMvReport(finalState),
    results: [...results].reverse(),
    totalDurationMs: Date.now() - startedAt,
    artifacts,
    timestamp: Date.now(),
  });
}

function buildMvReport(state: KpopMetaPipelineState): string {
  const track = state.musicTrack;
  const sheet = state.characterSheet;
  const shotRows = state.artifacts.map((a) => {
    const spec = state.shots.find((s) => s.shotId === a.shotId);
    const kf = a.keyframePreviewUrl ? `[키프레임](${a.keyframePreviewUrl})` : "-";
    const vid = a.videoPreviewUrl ? `[클립](${a.videoPreviewUrl})` : "-";
    return `| ${a.shotId} | ${spec?.section || a.section} | ${spec?.shotSize || "-"} | ${(spec?.memberNames || []).join(", ") || "-"} | ${a.criticVerdict || a.status} | ${a.attempts} | ${kf} · ${vid} |`;
  });

  return [
    `# 🎬 MV 작업실 결과 — ${track?.title || "K-POP MV"}`,
    `> 컨셉: ${state.concept}${state.dryRun ? " (Dry-Run)" : ""}`,
    `- 실행 ID: \`${state.runId}\` · 소요 ${formatElapsed(state.updatedAt - state.startedAt)}`,
    state.finalVideo
      ? `- **최종 영상**: ${state.finalVideo.previewUrl ? `[${state.finalVideo.filename}](${state.finalVideo.previewUrl})` : state.finalVideo.filename}${
          state.finalVideo.localWindowsPath ? ` (\`${state.finalVideo.localWindowsPath}\`)` : ""
        }`
      : "",
    `## 음원 (Suno)`,
    track
      ? `- ${track.title} · ${track.bpm} BPM${track.musicalKey ? ` · ${track.musicalKey}` : ""} · ${track.provider}${
          track.songStartSec !== undefined ? ` · MV 구간 ${track.songStartSec}초부터` : ""
        }${track.timingWarning ? `\n- ⚠️ ${track.timingWarning}` : ""}`
      : "- 없음",
    `## 캐릭터 시트`,
    sheet
      ? [
          `- 그룹: ${sheet.groupName} · 멤버 ${sheet.members?.length || "?"}명`,
          ...(sheet.members || []).map((m) => `  - **${m.name}**: ${m.appearance}`),
          sheet.previewUrl ? `\n![캐릭터 시트](${sheet.previewUrl})` : "",
        ].join("\n")
      : "- 없음",
    `## 샷 결과`,
    `| 샷 | 섹션 | 크기 | 멤버 | 판정 | 시도 | 산출물 |`,
    `|---|---|---|---|---|---|---|`,
    ...shotRows,
    `## Critic 피드백`,
    ...state.artifacts.map((a) => `- **${a.shotId}** [${a.criticVerdict || a.status}]: ${a.criticFeedback || "-"}`),
  ]
    .filter(Boolean)
    .join("\n\n");
}
