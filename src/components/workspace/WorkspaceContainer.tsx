import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import {
  WorkspaceCategory,
  WorkspaceConfig,
  WorkspaceAgent,
  WorkflowNode,
  AgentLogEntry,
  WorkspaceAgentRunResult,
  WorkspaceRunEvent,
  WorkspaceRunStatus,
  MultiAgentTopology,
  Artifact,
} from "@/types/workspace";
import { WORKSPACES_CONFIG } from "@/constants/workspacesData";
import {
  loadCustomWorkspacesFromStorage,
  deleteCustomWorkspaceFromStorage,
  getAllWorkspacesMap,
} from "@/utils/workspaceStorage";
import { isFastLocalModel } from "@/features/chat/openAiChat";
import { PixelCanvasView } from "./pixel/PixelCanvasView";
import { InspectorPanel } from "./pixel/InspectorPanel";
import { WorkspaceBuilderModal } from "./WorkspaceBuilderModal";
import { OfficeBgSvg, OfficeThemeKey } from "./pixel/OfficeBackgrounds";

/** MV Stage 3 이미지 노드·엔진 선택 */
type MvImageEngine = "hybrid" | "3090-klein" | "3090-dev" | "5090-h3";

type Props = {
  category: WorkspaceCategory;
  onChangeCategory: (category: WorkspaceCategory) => void;
  models?: Array<{ id: string; name: string; description?: string }>;
  selectedModel?: string;
  onOpenArtifact?: (artifact: Artifact | null) => void;
  initialWorkspaces?: WorkspaceConfig[];
};

const EMPTY_FALLBACK_WORKSPACE: WorkspaceConfig = {
  workspace_id: "nss_alpha_desk",
  title: "NSS 알파 트레이딩룸",
  subtitle: "워크룸 동기화 중...",
  description: "실전 등록 워크룸 로드 중",
  themeColor: "#34d399",
  topology: "hierarchical",
  agents: [],
  workflow_nodes: [],
  workflow_edges: [],
};

export const WorkspaceContainer = ({
  category,
  onChangeCategory,
  models = [],
  selectedModel = "Qwen3.8-FN-NVFP4-DQ8",
  onOpenArtifact,
  initialWorkspaces = [],
}: Props) => {
  // 커스텀 워크스페이스 상태 (기존 목업 룸 제거 — 실전 등록 워크룸만 사용)
  const [customWorkspaces, setCustomWorkspaces] = useState<WorkspaceConfig[]>(initialWorkspaces);
  const [isBuilderModalOpen, setIsBuilderModalOpen] = useState(false);

  // 백엔드(/api/workspace/custom) 실전 워크룸 동기화
  useEffect(() => {
    if (initialWorkspaces.length > 0) {
      setCustomWorkspaces(initialWorkspaces);
    }

    fetch("/api/workspace/custom", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (data?.success && Array.isArray(data.workspaces)) {
          setCustomWorkspaces(data.workspaces);
          try {
            localStorage.setItem("hermes_zena_custom_workspaces", JSON.stringify(data.workspaces));
          } catch {}
          if (data.workspaces.length > 0 && !data.workspaces.some((w: WorkspaceConfig) => w.workspace_id === category)) {
            const hasNss = data.workspaces.some((w: WorkspaceConfig) => w.workspace_id === "nss_alpha_desk");
            onChangeCategory(hasNss ? "nss_alpha_desk" : data.workspaces[0].workspace_id);
          }
        }
      })
      .catch((err) => console.warn("Failed to fetch custom workspaces from API:", err));
  }, []);

  const currentConfig: WorkspaceConfig = useMemo(() => {
    return (
      customWorkspaces.find((w) => w.workspace_id === category) ||
      customWorkspaces.find((w) => w.workspace_id === "nss_alpha_desk") ||
      customWorkspaces[0] ||
      EMPTY_FALLBACK_WORKSPACE
    );
  }, [customWorkspaces, category]);

  // 리더(zena) 및 고속 로컬 워커(zena-fast) 모델 자동 산출
  const leaderModel = useMemo(() => {
    if (selectedModel && !isFastLocalModel(selectedModel)) return selectedModel;
    const external = models.find((m) => !isFastLocalModel(m.id));
    return external?.id || selectedModel || "Qwen3.8-FN-NVFP4-DQ8";
  }, [models, selectedModel]);

  const workerFastModel = useMemo(() => {
    if (selectedModel && isFastLocalModel(selectedModel)) return selectedModel;
    const localFast = models.find((m) => isFastLocalModel(m.id));
    return localFast?.id || leaderModel;
  }, [models, selectedModel, leaderModel]);

  // 에이전트 팀 실전 오케스트레이션 런타임 상태
  const [taskInput, setTaskInput] = useState("");
  const [topologyOverride, setTopologyOverride] = useState<MultiAgentTopology>(
    currentConfig.topology || "hierarchical"
  );
  const [runStatus, setRunStatus] = useState<WorkspaceRunStatus>("idle");
  const [agentOverrides, setAgentOverrides] = useState<Record<string, Partial<WorkspaceAgent>>>({});
  const [workflowNodeOverrides, setWorkflowNodeOverrides] = useState<Record<string, Partial<WorkflowNode>>>({});
  const [liveLogs, setLiveLogs] = useState<AgentLogEntry[]>([]);
  const [agentOutputs, setAgentOutputs] = useState<Record<string, WorkspaceAgentRunResult>>({});
  const [finalReport, setFinalReport] = useState<string | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [runDurationMs, setRunDurationMs] = useState<number | null>(null);
  const [runArtifacts, setRunArtifacts] = useState<Artifact[]>([]);
  const abortControllerRef = useRef<AbortController | null>(null);

  // 실행 엔진: 범용 LLM 토폴로지 / 트레이딩 데스크 / MV 파이프라인
  const runner = currentConfig.runner || "llm_topology";
  const isPipelineRunner = runner !== "llm_topology";

  // MV 작업실 옵션 (Suno 크레딧 절약을 위해 기본은 기존 곡 재사용)
  const [mvShotCount, setMvShotCount] = useState(2);
  const [mvReuseTitle, setMvReuseTitle] = useState("NEON ROOFTOP");
  const [mvDryRun, setMvDryRun] = useState(false);
  // Stage 3 이미지 노드·엔진 (영상은 항상 5090). 기본 hybrid: 턴어라운드는 3090 klein, 체스트샷·키프레임은 5090 H3
  // (2026-12-03 비교: klein 체스트샷·4인 키프레임은 품질이 크게 떨어짐)
  const [mvImageEngine, setMvImageEngine] = useState<MvImageEngine>("hybrid");

  // 선택된 에이전트 상태
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);
  const [inspectorTab, setInspectorTab] = useState<"workflow" | "tools" | "logs">("workflow");
  const [showBriefing, setShowBriefing] = useState<boolean>(true);
  const [inlineReportTab, setInlineReportTab] = useState<"none" | "equity" | "futures">("none");
  const [timelineOffset, setTimelineOffset] = useState<number>(0);
  const [dualBookLive, setDualBookLive] = useState<any>(null);

  useEffect(() => {
    if (category !== "nss_alpha_desk") {
      setDualBookLive(null);
      return;
    }
    let alive = true;
    const poll = async () => {
      try {
        const res = await fetch("/api/workspace/dualbook", { cache: "no-store" });
        if (!res.ok) return;
        const d = await res.json();
        if (alive) setDualBookLive(d);
      } catch {
        // ignore
      }
    };
    poll();
    const timer = setInterval(poll, 10000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [category]);

  // 워크스페이스 카테고리 변경 시 실행 중단·초기화 및 첫 에이전트 선택
  useEffect(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setRunStatus("idle");
    setAgentOverrides({});
    setWorkflowNodeOverrides({});
    setLiveLogs([]);
    setAgentOutputs({});
    setFinalReport(null);
    setRunError(null);
    setRunDurationMs(null);
    setRunArtifacts([]);
    setTopologyOverride(currentConfig.topology || "hierarchical");
    if (currentConfig.agents && currentConfig.agents.length > 0) {
      setSelectedAgentId(currentConfig.agents[0].agent_id);
    }
  }, [category, currentConfig.workspace_id, currentConfig.topology, currentConfig.agents]);

  // 언마운트 시 진행 중인 오케스트레이션 요청 정리
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  // 런타임 오버레이가 반영된 유효 워크스페이스 설정
  const effectiveConfig: WorkspaceConfig = useMemo(() => {
    return {
      ...currentConfig,
      agents: currentConfig.agents.map((ag) => {
        const ov = agentOverrides[ag.agent_id];
        return ov ? { ...ag, ...ov } : ag;
      }),
      workflow_nodes: currentConfig.workflow_nodes?.map((node) => {
        const ov = workflowNodeOverrides[node.id];
        return ov ? { ...node, ...ov } : node;
      }),
    };
  }, [currentConfig, agentOverrides, workflowNodeOverrides]);

  const selectedAgent = effectiveConfig.agents.find((a) => a.agent_id === selectedAgentId) || null;

  // 레이아웃 방향 및 분할 비율 상태
  const [layoutMode, setLayoutMode] = useState<"horizontal" | "vertical">("horizontal");
  const [isInspectorOpen, setIsInspectorOpen] = useState(true);
  const [splitPercent, setSplitPercent] = useState(70); // 캔버스 영역 기본 70%
  const [isDragging, setIsDragging] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // 시뮬레이션 상태
  const [isSimulating, setIsSimulating] = useState(true);

  // 드래그 리사이징 핸들러
  const handleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isDragging || !containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();

      if (layoutMode === "horizontal") {
        const relativeX = e.clientX - rect.left;
        const newPercent = Math.min(85, Math.max(35, (relativeX / rect.width) * 100));
        setSplitPercent(newPercent);
      } else {
        const relativeY = e.clientY - rect.top;
        const newPercent = Math.min(85, Math.max(35, (relativeY / rect.height) * 100));
        setSplitPercent(newPercent);
      }
    };

    const handleMouseUp = () => {
      setIsDragging(false);
    };

    if (isDragging) {
      window.addEventListener("mousemove", handleMouseMove);
      window.addEventListener("mouseup", handleMouseUp);
    }

    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, [isDragging, layoutMode]);

  // 기본 목업 룸 제거 — 실전 등록 워크룸(customWorkspaces)만 표시
  const builtinCategories: Array<{ id: WorkspaceCategory; title: string; icon: string; shortName: string }> = [];

  // 새 워크스페이스 생성 완료 핸들러
  const handleWorkspaceCreated = (newConfig: WorkspaceConfig) => {
    setCustomWorkspaces((prev) => {
      const exists = prev.findIndex((w) => w.workspace_id === newConfig.workspace_id);
      if (exists >= 0) {
        const copy = [...prev];
        copy[exists] = newConfig;
        return copy;
      }
      return [...prev, newConfig];
    });
    // 생성된 새 룸으로 즉시 이동
    onChangeCategory(newConfig.workspace_id);
  };

  // 커스텀 워크스페이스 삭제 핸들러
  const handleDeleteCustomWorkspace = (e: React.MouseEvent, wsId: string) => {
    e.stopPropagation();
    if (!window.confirm("정말로 이 커스텀 워크스페이스를 삭제하시겠습니까?")) return;
    const updated = deleteCustomWorkspaceFromStorage(wsId);
    setCustomWorkspaces(updated);
    if (category === wsId) {
      onChangeCategory(updated[0]?.workspace_id || "nss_alpha_desk");
    }
  };

  // 테마 배경 표시 여부
  const [showOfficeBg, setShowOfficeBg] = useState(true);

  // 현재 활성 룸의 활동 배경 키 결정
  const getOfficeThemeKey = (): OfficeThemeKey => {
    if (category === "clinic") return "hanok";
    if (category === "trading") return "trading";
    if (category === "music_studio") return "music";
    if (category === "video_studio") return "video";
    const theme = currentConfig.interiorTheme;
    if (theme === "clinic") return "hanok";
    if (theme === "trading") return "trading";
    if (theme === "music_studio") return "music";
    if (theme === "video_studio") return "video";
    if (theme === "office") return "law";
    if (theme === "cyber_lab") return "server";
    return "trading";
  };

  const activeThemeKey = getOfficeThemeKey();

  // 최종 리포트를 우측 아티팩트 캔버스로 열기
  const handleOpenFinalReport = useCallback(() => {
    if (!finalReport || !onOpenArtifact) return;
    onOpenArtifact({
      id: `ws_report_${currentConfig.workspace_id}_${Date.now()}`,
      title: `${currentConfig.icon} ${currentConfig.title} 팀 리포트`,
      type: "markdown",
      category: "code",
      content: finalReport,
      createdAt: new Date().toISOString(),
      metadata: {
        description: taskInput || currentConfig.subtitle,
        modelUsed: leaderModel,
      },
    });
  }, [finalReport, onOpenArtifact, currentConfig, taskInput, leaderModel]);

  // 진행 중인 오케스트레이션 중지
  const handleStopRun = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setRunStatus("aborted");
  }, []);

  // 에이전트 팀 실전 오케스트레이션 실행 (SSE)
  const handleRunTeam = useCallback(async () => {
    const trimmed = taskInput.trim();
    if (runStatus === "running") return;
    if (!trimmed && runner !== "trading_desk") return;

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setRunStatus("running");
    setAgentOverrides({});
    setWorkflowNodeOverrides({});
    setLiveLogs([]);
    setAgentOutputs({});
    setFinalReport(null);
    setRunError(null);
    setRunDurationMs(null);
    setRunArtifacts([]);
    setIsInspectorOpen(true);

    try {
      const res = await fetch("/api/workspace/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspace: currentConfig,
          task: trimmed,
          topology: topologyOverride,
          leaderModel,
          workerFastModel,
          ...(runner === "kpop_mv"
            ? {
              mvOptions: {
                shotCount: mvShotCount,
                maxReviseAttempts: 2,
                aspectRatio: "16:9",
                reuseSunoTitle: mvReuseTitle.trim() || undefined,
                dryRun: mvDryRun,
                imageNode: mvImageEngine === "5090-h3" ? "5090" : mvImageEngine === "hybrid" ? "hybrid" : "3090",
                imageModel: mvImageEngine === "3090-dev" ? "dev" : "klein4b",
              },
            }
            : {}),
        }),
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson?.error || `오케스트레이션 요청 실패 (HTTP ${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let lineBuffer = "";
      let finishedByEvent = false;

      const handleEvent = (ev: WorkspaceRunEvent) => {
        if (ev.type === "agent_state") {
          setAgentOverrides((prev) => ({
            ...prev,
            [ev.agent_id]: {
              ...(prev[ev.agent_id] || {}),
              state: ev.state,
              ...(ev.status_message !== undefined ? { status_message: ev.status_message } : {}),
              ...(ev.profile ? { assignedProfile: ev.profile } : {}),
              ...(ev.model ? { assignedModel: ev.model } : {}),
              ...(ev.target_coords ? { target_coords: ev.target_coords } : {}),
            },
          }));
        } else if (ev.type === "workflow_node") {
          setWorkflowNodeOverrides((prev) => ({
            ...prev,
            [ev.node_id]: {
              ...(prev[ev.node_id] || {}),
              status: ev.status,
              ...(ev.description ? { description: ev.description } : {}),
            },
          }));
        } else if (ev.type === "log") {
          setLiveLogs((prev) => [...prev, ev.entry]);
        } else if (ev.type === "agent_output") {
          setAgentOutputs((prev) => ({
            ...prev,
            [ev.result.agent_id]: ev.result,
          }));
        } else if (ev.type === "run_complete") {
          finishedByEvent = true;
          setFinalReport(ev.finalReport);
          setRunDurationMs(ev.totalDurationMs);
          setRunArtifacts(ev.artifacts || []);
          setRunStatus("completed");
        } else if (ev.type === "run_error") {
          finishedByEvent = true;
          setRunError(ev.message);
          setRunStatus("error");
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        lineBuffer += decoder.decode(value, { stream: true });
        const lines = lineBuffer.split("\n");
        lineBuffer = lines.pop() || "";

        for (const line of lines) {
          const trimmedLine = line.trim();
          if (!trimmedLine.startsWith("data: ")) continue;
          try {
            const parsed = JSON.parse(trimmedLine.slice(6)) as WorkspaceRunEvent;
            handleEvent(parsed);
          } catch (_) {
            // 불완전한 JSON 라인 무시
          }
        }
      }

      if (!finishedByEvent && !controller.signal.aborted) {
        setRunStatus((prev) => (prev === "running" ? "completed" : prev));
      }
    } catch (err: any) {
      if (err?.name === "AbortError" || controller.signal.aborted) {
        setRunStatus("aborted");
      } else {
        setRunError(err?.message || "팀 오케스트레이션 중 오류가 발생했습니다.");
        setRunStatus("error");
      }
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  }, [
    taskInput,
    runStatus,
    runner,
    currentConfig,
    topologyOverride,
    leaderModel,
    workerFastModel,
    mvShotCount,
    mvReuseTitle,
    mvDryRun,
    mvImageEngine,
  ]);

  const commandPlaceholder =
    runner === "trading_desk"
      ? "추가 지시 (비우면 기본 모닝 브리핑: 간밤 지수·관심종목 뉴스·TDS 전략 1·2·3) — Enter 실행"
      : runner === "kpop_mv"
        ? "MV 컨셉을 입력하세요 (예: 네온 옥상 4인조 걸그룹 퍼포먼스) — Enter 실행"
        : `${currentConfig.title} 팀에게 지시할 미션을 입력하세요... (Enter 실행)`;
  const canRun = runner === "trading_desk" || Boolean(taskInput.trim());

  return (
    <div className="flex flex-col h-full w-full bg-[#0e0e16] overflow-hidden select-none">
      {/* 1. 상단 서브 네비게이션: 워크스페이스 카테고리 탭 바 (시안 2_ZENA 워크룸 1:1) */}
      <div className="h-[52px] bg-[#141420] border-b border-white/10 px-[16px] flex items-center justify-between shrink-0 z-10 gap-3">
        {/* 좌측: 워크스페이스 룸 칩들 (기본 4종 + 커스텀) & +새작업실 버튼 */}
        {/* 좌측: 워크룸 타이틀 배지 + 에이전트 빠른 전환 칩 */}
        <div className="flex items-center gap-[10px] overflow-x-auto no-scrollbar py-1 min-w-0 flex-1">
          <div
            className="flex items-center gap-[8px] h-[30px] px-[12px] rounded-[9px] border shrink-0"
            style={{
              backgroundColor: "var(--zena-pink-bg, rgba(16, 185, 129, 0.12))",
              borderColor: "var(--zena-pink-border, rgba(52, 211, 153, 0.45))",
              boxShadow: "0 0 12px var(--zena-pink-glow, rgba(16, 185, 129, 0.18))",
            }}
          >
            <span
              className="w-[7px] h-[7px] rounded-full shrink-0"
              style={{ backgroundColor: "var(--zena-pink, #34d399)" }}
            />
            <span
              className="text-[12.5px] font-bold tracking-tight whitespace-nowrap"
              style={{ color: "var(--zena-pink-sub, #a7f3d0)" }}
            >
              {effectiveConfig.title.split(" (")[0]}
            </span>
          </div>

          <div className="flex items-center gap-[5px] shrink-0">
            {effectiveConfig.agents.map((ag) => {
              const isSel = selectedAgent?.agent_id === ag.agent_id;
              return (
                <button
                  key={ag.agent_id}
                  type="button"
                  onClick={() => setSelectedAgentId(ag.agent_id)}
                  className={`h-[26px] px-[8px] rounded-[7px] text-[11px] font-medium flex items-center gap-[5px] border transition-all ${isSel
                    ? "bg-sky-500/15 text-sky-200 border-sky-400/40"
                    : "bg-white/[0.02] text-slate-400 border-white/[0.06] hover:text-slate-200 hover:bg-white/[0.06]"
                    }`}
                >
                  <span className="w-[5px] h-[5px] rounded-full" style={{ backgroundColor: ag.color || "#38bdf8" }} />
                  <span>{ag.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 우측: 상세브리핑 · 오늘 리포트 · 인스펙터 */}
        <div className="flex items-center gap-[6px] shrink-0">
          <button
            type="button"
            onClick={() => setShowBriefing((b) => !b)}
            className="h-[30px] px-[10px] rounded-[8px] text-[11px] font-semibold border transition-all"
            style={
              showBriefing
                ? {
                  backgroundColor: "var(--zena-pink-bg, rgba(16, 185, 129, 0.14))",
                  borderColor: "var(--zena-pink-border, rgba(52, 211, 153, 0.45))",
                  color: "var(--zena-pink-sub, #a7f3d0)",
                }
                : {
                  backgroundColor: "rgba(255, 255, 255, 0.03)",
                  borderColor: "rgba(255, 255, 255, 0.08)",
                  color: "#94a3b8",
                }
            }
          >
            상세브리핑
          </button>

          {dualBookLive?.report?.url && (
            <button
              type="button"
              onClick={() => setInlineReportTab((v) => (v === "equity" ? "none" : "equity"))}
              className="h-[30px] px-[10px] rounded-[8px] text-[11px] font-semibold border transition-all"
              style={
                inlineReportTab === "equity"
                  ? {
                    backgroundColor: "var(--zena-pink-bg, rgba(16, 185, 129, 0.14))",
                    borderColor: "var(--zena-pink-border, rgba(52, 211, 153, 0.45))",
                    color: "var(--zena-pink-sub, #a7f3d0)",
                  }
                  : {
                    backgroundColor: "rgba(255, 255, 255, 0.03)",
                    borderColor: "rgba(255, 255, 255, 0.08)",
                    color: "#94a3b8",
                  }
              }
              title={dualBookLive.report.title}
            >
              {dualBookLive.report.mode === "eod" ? "결산 리포트" : "아침 리포트"}
            </button>
          )}

          {dualBookLive?.futures?.report?.url && (
            <button
              type="button"
              onClick={() => setInlineReportTab((v) => (v === "futures" ? "none" : "futures"))}
              className="h-[30px] px-[10px] rounded-[8px] text-[11px] font-semibold border transition-all"
              style={
                inlineReportTab === "futures"
                  ? {
                    backgroundColor: "rgba(167, 139, 250, 0.18)",
                    borderColor: "rgba(167, 139, 250, 0.5)",
                    color: "#ddd6fe",
                  }
                  : {
                    backgroundColor: "rgba(255, 255, 255, 0.03)",
                    borderColor: "rgba(255, 255, 255, 0.08)",
                    color: "#94a3b8",
                  }
              }
              title={dualBookLive.futures.report.title}
            >
              {dualBookLive.futures.report.mode === "eod" ? "선물 결산" : "선물 장전"}
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsInspectorOpen((o) => !o)}
            className="h-[30px] px-[10px] rounded-[8px] text-[11px] font-semibold border transition-all"
            style={
              isInspectorOpen
                ? {
                  backgroundColor: "var(--zena-pink-bg, rgba(16, 185, 129, 0.14))",
                  borderColor: "var(--zena-pink-border, rgba(52, 211, 153, 0.45))",
                  color: "var(--zena-pink-sub, #a7f3d0)",
                }
                : {
                  backgroundColor: "rgba(255, 255, 255, 0.03)",
                  borderColor: "rgba(255, 255, 255, 0.08)",
                  color: "#94a3b8",
                }
            }
          >
            인스펙터
          </button>
        </div>
      </div>

      {/* 1.5. 에이전트 팀 실전 오케스트레이션 미션 커맨드 바 */}
      <div className="min-h-[48px] bg-[#11111b] border-b border-white/10 px-[16px] py-[8px] flex items-center justify-between gap-[10px] shrink-0 flex-wrap">
        <div className="flex items-center gap-[8px] flex-1 min-w-[260px]">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-sky-400 shrink-0">
            <circle cx="12" cy="12" r="9" />
            <circle cx="12" cy="12" r="3" />
          </svg>
          <input
            type="text"
            value={taskInput}
            onChange={(e) => setTaskInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                e.preventDefault();
                handleRunTeam();
              }
            }}
            placeholder={commandPlaceholder}
            disabled={runStatus === "running"}
            className="flex-1 h-[32px] px-[12px] rounded-[8px] bg-[#1a1a28] border border-white/10 text-[12px] text-white placeholder:text-white/35 focus:outline-none focus:border-[#ff5c8a] disabled:opacity-60"
          />

          {/* MV 작업실 실행 옵션 */}
          {runner === "kpop_mv" && (
            <div className="flex items-center gap-[6px] shrink-0 text-[11px] text-white/70">
              <label className="flex items-center gap-[4px]" title="5초 샷 개수">
                <span>샷</span>
                <select
                  value={mvShotCount}
                  disabled={runStatus === "running"}
                  onChange={(e) => setMvShotCount(Number(e.target.value))}
                  className="h-[28px] px-[4px] rounded-[6px] bg-[#1a1a28] border border-white/10 text-white disabled:opacity-60"
                >
                  {[2, 3, 4, 6, 8].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-[4px]" title="Stage 3 캐릭터·키프레임 이미지를 그릴 노드와 엔진. 영상(I2V)은 항상 5090">
                <span>이미지</span>
                <select
                  value={mvImageEngine}
                  disabled={runStatus === "running"}
                  onChange={(e) => setMvImageEngine(e.target.value as MvImageEngine)}
                  className="h-[28px] px-[4px] rounded-[6px] bg-[#1a1a28] border border-white/10 text-white disabled:opacity-60"
                >
                  <option value="hybrid">하이브리드 · 3090 턴어라운드 + 5090 H3</option>
                  <option value="3090-klein">3090 · klein</option>
                  <option value="3090-dev">3090 · FLUX.1 dev</option>
                  <option value="5090-h3">5090 · H3</option>
                </select>
              </label>
              <input
                type="text"
                value={mvReuseTitle}
                disabled={runStatus === "running"}
                onChange={(e) => setMvReuseTitle(e.target.value)}
                placeholder="새 곡 생성 (크레딧 사용)"
                title="재사용할 Suno 곡 제목. 비우면 새 곡을 만듭니다 (Suno 크레딧 사용)"
                className="w-[150px] h-[28px] px-[8px] rounded-[6px] bg-[#1a1a28] border border-white/10 text-white placeholder:text-white/35 disabled:opacity-60"
              />
              <label className="flex items-center gap-[4px] cursor-pointer" title="GPU·Suno 호출 없이 흐름만 시험">
                <input
                  type="checkbox"
                  checked={mvDryRun}
                  disabled={runStatus === "running"}
                  onChange={(e) => setMvDryRun(e.target.checked)}
                />
                <span>Dry-Run</span>
              </label>
            </div>
          )}

          {/* 실제 파이프라인 룸은 실행 흐름이 고정 */}
          {isPipelineRunner && (
            <span
              className="h-[28px] px-[10px] rounded-[8px] border text-[11px] font-bold flex items-center shrink-0 whitespace-nowrap"
              style={{ backgroundColor: "rgba(16, 185, 129, 0.15)", borderColor: "rgba(52, 211, 153, 0.4)", color: "#6ee7b7" }}
              title={
                runner === "trading_desk"
                  ? "지수·뉴스·TDS 전략 1·2·3 병렬 수집 → CIO 종합 (실데이터)"
                  : "Suno → 디렉터 → Flux → MiniMax-H3 ↔ Critic → FFmpeg (실제 파이프라인)"
              }
            >
              {runner === "trading_desk" ? "실데이터 병렬" : "MV 파이프라인"}
            </span>
          )}

          {/* 토폴로지 5종 선택 (범용 LLM 룸) */}
          {!isPipelineRunner && (
            <div className="flex items-center rounded-[8px] bg-[#1a1a28] border border-white/10 p-[2px] shrink-0 overflow-x-auto no-scrollbar">
              {(
                [
                  {
                    id: "hierarchical" as MultiAgentTopology,
                    label: "계층",
                    bg: "rgba(255, 92, 138, 0.22)",
                    color: "#ffa3c0",
                    title: "총괄 리더 지시 → 분과 실행 → 리더 종합",
                  },
                  {
                    id: "sequential" as MultiAgentTopology,
                    label: "릴레이",
                    bg: "rgba(56, 189, 248, 0.22)",
                    color: "#7dd3fc",
                    title: "순차 인계 파이프라인",
                  },
                  {
                    id: "consensus" as MultiAgentTopology,
                    label: "합의",
                    bg: "rgba(245, 158, 11, 0.22)",
                    color: "#fcd34d",
                    title: "발제 → 교차 토론 → 최종 합의",
                  },
                  {
                    id: "generator_critic" as MultiAgentTopology,
                    label: "생성·비평",
                    bg: "rgba(139, 92, 246, 0.22)",
                    color: "#c4b5fd",
                    title: "초안 ↔ 비평 검수 루프",
                  },
                  {
                    id: "fan_out_in" as MultiAgentTopology,
                    label: "병렬",
                    bg: "rgba(16, 185, 129, 0.22)",
                    color: "#6ee7b7",
                    title: "병렬 수집 → 종합",
                  },
                ]
              ).map((item) => {
                const active = topologyOverride === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={runStatus === "running"}
                    onClick={() => setTopologyOverride(item.id)}
                    className="h-[26px] px-[8px] rounded-[6px] text-[11px] font-bold transition-colors disabled:opacity-50 whitespace-nowrap"
                    style={
                      active
                        ? { backgroundColor: item.bg, color: item.color }
                        : { color: "rgba(255, 255, 255, 0.55)" }
                    }
                    title={item.title}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* 우측: 자동 모델·프로필 라우팅 배지 & 실행/중지/리포트 버튼 */}
        <div className="flex items-center gap-[8px] shrink-0 flex-wrap">
          <div
            className="hidden xl:flex items-center gap-[8px] h-[30px] px-[10px] rounded-[8px] border text-[10.5px] font-mono backdrop-blur-md"
            style={{
              backgroundColor: "rgba(15, 23, 42, 0.55)",
              borderColor: "rgba(255, 255, 255, 0.1)",
            }}
            title="총괄/복합 MCP와 로컬 워커 모델 라우팅"
          >
            {runner === "kpop_mv" ? (
              <span className="text-rose-300">LLM: gemini3.8 · Media: 5090 ComfyUI</span>
            ) : (
              <>
                <span className="inline-flex items-center gap-[5px] text-sky-300">
                  <span className="w-[6px] h-[6px] rounded-full bg-sky-400" />
                  5090: {leaderModel}
                </span>
                <span className="text-white/20">|</span>
                <span className="inline-flex items-center gap-[5px] text-emerald-300">
                  <span className="w-[6px] h-[6px] rounded-full bg-emerald-400" />
                  worker: {workerFastModel}
                </span>
              </>
            )}
          </div>

          {runError && (
            <span
              className="text-[11px] font-medium px-[8px] py-[4px] rounded-[6px] border max-w-[220px] truncate"
              style={{
                backgroundColor: "rgba(239, 68, 68, 0.15)",
                borderColor: "rgba(248, 113, 113, 0.4)",
                color: "#fca5a5",
              }}
              title={runError}
            >
              {runError}
            </span>
          )}

          {runStatus === "completed" && onOpenArtifact && runArtifacts.length > 0 && (
            <button
              type="button"
              onClick={() => onOpenArtifact(runArtifacts[0])}
              className="h-[32px] px-[12px] rounded-[8px] border text-[11px] font-bold flex items-center gap-[5px] transition-all hover:opacity-90"
              style={{
                backgroundColor: "rgba(244, 63, 94, 0.2)",
                borderColor: "rgba(251, 113, 133, 0.5)",
                color: "#fecdd3",
              }}
              title={runArtifacts[0].title}
            >
              <span>최종 영상</span>
            </button>
          )}

          {runStatus === "completed" && finalReport && onOpenArtifact && (
            <button
              type="button"
              onClick={handleOpenFinalReport}
              className="h-[32px] px-[12px] rounded-[8px] border text-[11px] font-bold flex items-center gap-[5px] transition-all hover:opacity-90"
              style={{
                backgroundColor: "rgba(139, 92, 246, 0.22)",
                borderColor: "rgba(167, 139, 250, 0.5)",
                color: "#ddd6fe",
              }}
              title="최종 리포트 열기"
            >
              <span>리포트</span>
              {runDurationMs !== null && (
                <span className="font-mono text-[10px] opacity-80">
                  ({(runDurationMs / 1000).toFixed(1)}s)
                </span>
              )}
            </button>
          )}

          {runStatus === "running" ? (
            <button
              type="button"
              onClick={handleStopRun}
              className="h-[32px] px-[14px] rounded-[8px] border text-[12px] font-bold flex items-center gap-[6px] transition-all active:scale-95"
              style={{
                backgroundColor: "rgba(239, 68, 68, 0.22)",
                borderColor: "rgba(248, 113, 113, 0.5)",
                color: "#fecaca",
              }}
            >
              <span className="w-[7px] h-[7px] rounded-full animate-ping" style={{ backgroundColor: "#f87171" }} />
              <span>■ 중지</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleRunTeam}
              disabled={!canRun}
              className="h-[32px] px-[14px] rounded-[8px] border text-[12px] font-bold flex items-center gap-[6px] transition-all active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed"
              style={{
                backgroundColor: "rgba(16, 185, 129, 0.22)",
                borderColor: "rgba(52, 211, 153, 0.5)",
                color: "#a7f3d0",
              }}
            >
              <span>▶ 팀 실행</span>
            </button>
          )}
        </div>
      </div>

      {/* 1.2. 전체 프레임 인라인 리포트 뷰 (다시 버튼 누르면 워크룸으로 복귀) */}
      {inlineReportTab !== "none" && (() => {
        const activeRep = inlineReportTab === "futures" ? dualBookLive?.futures?.report : dualBookLive?.report;
        if (!activeRep?.url) return null;
        return (
          <div className="flex-1 w-full min-h-0 bg-[#080b14] overflow-hidden">
            <iframe
              src={activeRep.url}
              title={activeRep.title}
              className="w-full h-full border-0"
            />
          </div>
        );
      })()}

      {/* 1.5. 상단 대표 에이전트 상세 브리핑 패널 (실시간 보유·체결 내역 통합) */}
      {inlineReportTab === "none" && showBriefing && (() => {
        const leader =
          effectiveConfig.agents.find((a) => a.isLeader) || effectiveConfig.agents[0];
        const activeAgents = effectiveConfig.agents.filter(
          (a) => a.state === "WORKING" || a.state === "THINKING" || a.state === "TOOL_CALL"
        );
        const idleAgents = effectiveConfig.agents.filter((a) => a.state === "IDLE");
        const errorAgents = effectiveConfig.agents.filter((a) => a.state === "ERROR");
        const customLines: string[] = Array.isArray((effectiveConfig as any).briefingLines)
          ? (effectiveConfig as any).briefingLines
          : [];
        const reportLines = finalReport
          ? finalReport
            .split("\n")
            .map((l) => l.replace(/^#+\s*/, "").trim())
            .filter(Boolean)
            .slice(0, 4)
          : [];
        const lines: string[] =
          customLines.length > 0
            ? customLines.slice(0, 8)
            : [
              `[현상태] 활성 ${activeAgents.length}명 (${activeAgents.map((a) => a.name).join(", ") || "없음"}) · 대기 ${idleAgents.length}명`,
              ...(reportLines.length > 0
                ? reportLines.map((l) => `[결과] ${l}`)
                : [
                  `[역할] ${effectiveConfig.subtitle || effectiveConfig.description || "멀티 에이전트 워크룸"}`,
                  `[대표] ${leader?.name || "Leader"} — ${leader?.status_message || "대기 중"}`,
                ]),
              ...(runError
                ? [`[이슈] 실행 오류: ${runError}`]
                : errorAgents.length > 0
                  ? [`[이슈] 오류 에이전트 감지: ${errorAgents.map((a) => a.name).join(", ")}`]
                  : [`[이슈] 특이 장애 없음 · 정상 대기/가동 중`]),
            ];

        return (
          <div
            className="shrink-0 mx-[12px] mt-[10px] mb-[6px] rounded-[14px] border bg-slate-950/65 backdrop-blur-xl px-[16px] py-[11px]"
            style={{
              borderColor: "var(--zena-pink-border, rgba(52, 211, 153, 0.45))",
              boxShadow: "0 0 18px var(--zena-pink-glow, rgba(16, 185, 129, 0.16)), 0 8px 28px rgba(0, 0, 0, 0.32)",
            }}
          >
            <div className="flex items-center justify-between gap-2 pb-[7px] mb-[7px] border-b border-white/[0.07]">
              <div className="flex items-center gap-[8px] min-w-0">
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="text-sky-400 shrink-0"
                >
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <polyline points="14 2 14 8 20 8" />
                  <line x1="16" y1="13" x2="8" y2="13" />
                  <line x1="16" y1="17" x2="8" y2="17" />
                </svg>
                <span className="text-[12px] font-semibold text-slate-100 tracking-tight truncate">
                  {(leader?.name || "CIO").replace(/^총괄/, "")} 브리핑
                </span>
              </div>
              <div className="flex items-center gap-[8px] shrink-0 text-[10.5px] font-mono">
                <span className="inline-flex items-center gap-[5px] px-[7px] py-[1px] rounded-md bg-emerald-500/10 border border-emerald-400/25 text-emerald-300">
                  <span className="w-[5px] h-[5px] rounded-full bg-emerald-400" />
                  활성 {activeAgents.length}
                </span>
                <span className="inline-flex items-center gap-[5px] px-[7px] py-[1px] rounded-md bg-slate-500/10 border border-white/[0.08] text-slate-400">
                  수면 {idleAgents.length}
                </span>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-[3px] text-[11.5px] leading-[1.45] text-slate-300 font-normal">
              {lines.slice(0, dualBookLive ? 5 : 7).map((line, idx) => {
                const tagMatch = line.match(/^(\[[^\]]+\])\s*(.*)$/);
                const isIssue = line.includes("[이슈]") || line.includes("[개장 체크");
                return (
                  <div key={idx} className="flex items-start gap-[7px]">
                    {tagMatch ? (
                      <>
                        <span
                          className={`font-mono text-[10.5px] font-semibold shrink-0 ${isIssue ? "text-amber-300" : "text-sky-300/90"
                            }`}
                        >
                          {tagMatch[1]}
                        </span>
                        <span className="text-slate-200/90 break-words">{tagMatch[2]}</span>
                      </>
                    ) : (
                      <span className="text-slate-200/90 break-words">{line}</span>
                    )}
                  </div>
                );
              })}

              {/* NSS 실시간 보유종목 & 장중 체결 내역 상세 */}
              {dualBookLive && (() => {
                const krPnlColor = (v: number) =>
                  v > 0 ? "text-red-400" : v < 0 ? "text-sky-400" : "text-slate-300";
                const krPnlStyle = (v: number): React.CSSProperties => ({
                  color: v > 0 ? "#f87171" : v < 0 ? "#38bdf8" : "#cbd5e1",
                });
                const fmtSigned = (v: number, dec = 0) =>
                  `${v > 0 ? "+" : ""}${dec > 0 ? v.toFixed(dec) : Math.round(v).toLocaleString()}`;
                const renderPosRow = (positions: any[], showOrigin = false) =>
                  positions?.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-x-[10px] gap-y-[3px]">
                      {positions.map((p: any, idx: number) => {
                        const r = typeof p.ret_pct === "number" ? p.ret_pct : 0;
                        const pnl =
                          typeof p.unreal_pnl === "number"
                            ? p.unreal_pnl
                            : Math.round((Number(p.last_px || p.entry_px || 0) - Number(p.entry_px || 0)) * Number(p.qty || 0));
                        const entryPx = Number(p.entry_px || 0);
                        const lastPx = Number(p.last_px || entryPx);
                        const orig = showOrigin && p.origin === "보유" ? "보유" : "";
                        return (
                          <span key={p.code || idx} className="inline-flex flex-wrap items-center gap-[4px]">
                            <span className="text-slate-100 font-semibold">{p.name}</span>
                            {orig && (
                              <span className="px-[5px] py-[0.5px] rounded-full text-[9.5px] font-bold border bg-amber-500/15 border-amber-400/35 text-amber-200">
                                {orig}
                              </span>
                            )}
                            <span className="text-slate-400">
                              진입 {entryPx.toLocaleString()}
                              {lastPx > 0 ? `→${lastPx.toLocaleString()}` : ""}
                            </span>
                            <b className={krPnlColor(pnl !== 0 ? pnl : r)} style={krPnlStyle(pnl !== 0 ? pnl : r)}>
                              {fmtSigned(pnl)}원 ({fmtSigned(r, 2)}%)
                            </b>
                            <span className="text-slate-500">
                              · {Number(p.qty || 0).toLocaleString()}주 · SL {Number(p.active_stop || 0).toLocaleString()}
                            </span>
                          </span>
                        );
                      })}
                    </div>
                  ) : (
                    <span className="text-slate-400">현금 대기</span>
                  );

                const timelineEvents = (
                  Array.isArray(dualBookLive.events)
                    ? [...dualBookLive.events]
                    : [...(dualBookLive.trades || [])].map((t: any) => ({
                      ...t,
                      event_type: "EXIT",
                      exec_time: t.exit_time || "",
                      exec_px: t.exit_px,
                    }))
                ).sort((a: any, b: any) => {
                  const tc = String(b.exec_time || "").localeCompare(String(a.exec_time || ""));
                  if (tc !== 0) return tc;
                  return (b.event_type === "EXIT" ? 1 : 0) - (a.event_type === "EXIT" ? 1 : 0);
                });
                const entryCount = timelineEvents.filter((e: any) => e.event_type === "ENTRY").length;
                const exitCount = timelineEvents.filter((e: any) => e.event_type !== "ENTRY").length;

                const calcEquityOpenRetPct = (positions: any[]): number => {
                  if (!Array.isArray(positions) || positions.length === 0) return 0;
                  let cost = 0;
                  let unreal = 0;
                  let retSum = 0;
                  for (const p of positions) {
                    const ep = Number(p.entry_px || 0);
                    const lp = Number(p.last_px || ep);
                    const q = Number(p.qty || 0);
                    const u = typeof p.unreal_pnl === "number" ? p.unreal_pnl : (lp - ep) * q;
                    cost += ep * q;
                    unreal += u;
                    retSum += Number(p.ret_pct || 0);
                  }
                  return cost > 0 ? (unreal / cost) * 100 : retSum / positions.length;
                };
                const calcFuturesOpenRetPct = (fut: any): number => {
                  const list: any[] = Array.isArray(fut?.positions)
                    ? fut.positions
                    : fut?.position
                      ? [fut.position]
                      : [];
                  if (list.length === 0) return 0;
                  return list.reduce((acc, p) => acc + Number(p.ret_pct || 0), 0) / list.length;
                };
                const dayOpenRet = calcEquityOpenRetPct(dualBookLive.day?.positions || []);
                const swingOpenRet = calcEquityOpenRetPct(dualBookLive.swing?.positions || []);
                const futOpenRet = calcFuturesOpenRetPct(dualBookLive.futures);

                return (
                  <div className="mt-[6px] pt-[6px] border-t border-white/[0.07] grid grid-cols-1 lg:grid-cols-2 gap-[8px] text-[11px] font-mono">
                    <div className="flex flex-col gap-[4px] bg-white/[0.02] rounded-[8px] px-[10px] py-[6px] border border-white/[0.06]">
                      <div className="flex items-center justify-between text-[10px] text-slate-400">
                        <span>실시간 보유종목 ({dualBookLive.mtmTime})</span>
                        <span>
                          DAY{" "}
                          <b className={krPnlColor(dayOpenRet)} style={krPnlStyle(dayOpenRet)}>
                            {fmtSigned(dayOpenRet, 2)}%
                          </b>{" "}
                          · SWING{" "}
                          <b className={krPnlColor(swingOpenRet)} style={krPnlStyle(swingOpenRet)}>
                            {fmtSigned(swingOpenRet, 2)}%
                          </b>
                          {dualBookLive.futures && (
                            <>
                              {" "}· 선물{" "}
                              <b className={krPnlColor(futOpenRet)} style={krPnlStyle(futOpenRet)}>
                                {fmtSigned(futOpenRet, 2)}%
                              </b>
                            </>
                          )}
                        </span>
                      </div>
                      <div className="flex items-start gap-[5px] text-slate-200">
                        <span className="text-sky-300 shrink-0">[DAY]</span>
                        {renderPosRow(dualBookLive.day.positions, false)}
                      </div>
                      <div className="flex items-start gap-[5px] text-slate-200">
                        <span className="text-emerald-300 shrink-0">[SWING]</span>
                        {renderPosRow(dualBookLive.swing.positions, true)}
                      </div>
                      {dualBookLive.futures && (() => {
                        const singlePos: any[] = Array.isArray(dualBookLive.futures.single?.positions)
                          ? dualBookLive.futures.single.positions
                          : Array.isArray(dualBookLive.futures.positions)
                            ? dualBookLive.futures.positions
                            : dualBookLive.futures.position
                              ? [dualBookLive.futures.position]
                              : [];
                        const singleWait: string[] = Array.isArray(dualBookLive.futures.single?.waiting)
                          ? dualBookLive.futures.single.waiting
                          : Array.isArray(dualBookLive.futures.waitingTfs)
                            ? dualBookLive.futures.waitingTfs
                            : [];
                        const pairPos: any[] = Array.isArray(dualBookLive.futures.pair?.positions)
                          ? dualBookLive.futures.pair.positions
                          : [];
                        const pairWait: string[] = Array.isArray(dualBookLive.futures.pair?.waiting)
                          ? dualBookLive.futures.pair.waiting
                          : [];

                        const renderFutRow = (positions: any[], waiting: string[], emptyLabel: string) =>
                          positions.length > 0 ? (
                            <div className="flex flex-wrap items-center gap-x-[10px] gap-y-[3px]">
                              {positions.map((fp: any, idx: number) => {
                                const fPnl = Number(fp.unreal_pnl || 0);
                                const fRet = Number(fp.ret_pct || 0);
                                const sideKr = fp.side_label || (fp.side === 1 ? "매수" : "매도");
                                const label = fp.short_label || fp.name || fp.timeframe || "선물";
                                return (
                                  <span key={fp.code || idx} className="inline-flex flex-wrap items-center gap-[4px]">
                                    <span className="text-slate-100 font-semibold">{label}</span>
                                    <span className={`px-[5px] py-[0.5px] rounded-full text-[9.5px] font-bold border ${fp.side === 1 ? "bg-red-500/15 border-red-400/35 text-red-200" : "bg-sky-500/15 border-sky-400/35 text-sky-200"}`}>
                                      {sideKr} {fp.qty || 1}
                                    </span>
                                    <span className="text-slate-400">
                                      진입 {Number(fp.entry_price || 0).toFixed(2)}→{Number(fp.last_px || fp.entry_price || 0).toFixed(2)}
                                    </span>
                                    <b className={krPnlColor(fPnl !== 0 ? fPnl : fRet)} style={krPnlStyle(fPnl !== 0 ? fPnl : fRet)}>
                                      {fmtSigned(fPnl)}원 ({fmtSigned(fRet, 2)}%)
                                    </b>
                                    <span className="text-slate-500">
                                      · SL {Number(fp.eff_sl || fp.sl_price || 0).toFixed(2)}
                                    </span>
                                  </span>
                                );
                              })}
                              {waiting.length > 0 && (
                                <span className="text-slate-400">
                                  · {waiting.join(" · ")} 진입대기
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-400">
                              {waiting.length > 0 ? `${waiting.join(" · ")} 진입대기` : emptyLabel}
                            </span>
                          );

                        return (
                          <>
                            <div className="flex items-start gap-[5px] text-slate-200">
                              <span className="text-violet-300 shrink-0">[단일]</span>
                              {renderFutRow(singlePos, singleWait, "진입대기")}
                            </div>
                            <div className="flex items-start gap-[5px] text-slate-200">
                              <span className="text-fuchsia-300 shrink-0">[포트]</span>
                              {renderFutRow(pairPos, pairWait, "편입대기")}
                            </div>
                          </>
                        );
                      })()}
                    </div>

                    {(() => {
                      const VISIBLE_ROWS = 4;
                      const maxOffset = Math.max(0, timelineEvents.length - VISIBLE_ROWS);
                      const safeOffset = Math.min(timelineOffset, maxOffset);
                      const visibleEvents = timelineEvents.slice(safeOffset, safeOffset + VISIBLE_ROWS);
                      const stepOffset = (delta: number) =>
                        setTimelineOffset((prev) => Math.max(0, Math.min(maxOffset, prev + delta)));
                      return (
                    <div
                      className="flex flex-col gap-[3px] bg-white/[0.02] rounded-[8px] px-[10px] py-[6px] border border-white/[0.06]"
                      onWheel={(e) => {
                        if (maxOffset <= 0) return;
                        e.preventDefault();
                        stepOffset(e.deltaY > 0 ? 1 : -1);
                      }}
                    >
                      <div className="flex items-center justify-between text-[10px] text-slate-400">
                        <span>장중 진입·청산 내역 (최신순)</span>
                        <span className="inline-flex items-center gap-[6px]">
                          <span>진입 {entryCount} · 청산 {exitCount}건</span>
                          {maxOffset > 0 && (
                            <span className="inline-flex items-center gap-[2px]">
                              <span className="text-[9.5px] text-slate-500 mr-[2px]">
                                {safeOffset + 1}-{Math.min(timelineEvents.length, safeOffset + VISIBLE_ROWS)}/{timelineEvents.length}
                              </span>
                              <button
                                type="button"
                                disabled={safeOffset <= 0}
                                onClick={() => stepOffset(-1)}
                                className="w-[16px] h-[16px] rounded bg-white/[0.06] hover:bg-white/[0.15] disabled:opacity-30 disabled:cursor-not-allowed text-slate-200 flex items-center justify-center text-[9px] leading-none cursor-pointer"
                                title="위로 한 칸"
                              >
                                ▲
                              </button>
                              <button
                                type="button"
                                disabled={safeOffset >= maxOffset}
                                onClick={() => stepOffset(1)}
                                className="w-[16px] h-[16px] rounded bg-white/[0.06] hover:bg-white/[0.15] disabled:opacity-30 disabled:cursor-not-allowed text-slate-200 flex items-center justify-center text-[9px] leading-none cursor-pointer"
                                title="아래로 한 칸"
                              >
                                ▼
                              </button>
                            </span>
                          )}
                        </span>
                      </div>
                      {visibleEvents.length > 0 ? (
                        <div className="flex flex-col gap-[3px] overflow-hidden">
                          {visibleEvents.map((ev: any, i: number) => {
                            const isEntry = ev.event_type === "ENTRY";
                            const isCarried = ev.book === "SWING" && ev.origin === "보유";
                            const execTime = String(ev.exec_time || (isEntry ? ev.entry_time : ev.exit_time) || "");
                            const execPx = Number(ev.exec_px ?? (isEntry ? ev.entry_px : ev.exit_px) ?? 0);
                            const qty = Number(ev.qty || 0);
                            const unit = ev.book === "선물" ? "계약" : "주";

                            if (isEntry) {
                              const entryAmt = Number(ev.amount || Math.round(execPx * qty));
                              return (
                                <div key={i} className="flex items-center justify-between gap-2 text-slate-200 shrink-0">
                                  <span className="truncate inline-flex items-center gap-[4px]">
                                    <span className="text-slate-400">{execTime}</span>
                                    <span className={ev.book === "DAY" ? "text-sky-300" : ev.book === "SWING" ? "text-emerald-300" : "text-violet-300"}>
                                      [{ev.book}]
                                    </span>
                                    <span className="font-semibold text-slate-100">{ev.name}</span>
                                    <span className="px-[5px] py-[0.5px] rounded-full text-[9.5px] font-bold border shrink-0 bg-cyan-500/15 border-cyan-400/35 text-cyan-200">
                                      진입
                                    </span>
                                    <span className="text-slate-300">
                                      @{ev.book === "선물" ? execPx.toFixed(2) : execPx.toLocaleString()} · {qty.toLocaleString()}{unit}
                                    </span>
                                  </span>
                                  <span className="text-cyan-300 font-semibold shrink-0">
                                    {entryAmt > 0 ? `${entryAmt.toLocaleString()}원` : "진입 체결"}
                                  </span>
                                </div>
                              );
                            }

                            const dispPnl = isCarried && typeof ev.day_pnl === "number" ? ev.day_pnl : Number(ev.net_pnl || 0);
                            const dispRet = isCarried && typeof ev.day_ret_pct === "number" ? ev.day_ret_pct : Number(ev.ret_pct || 0);
                            const rawReason = String(ev.reason || "");
                            let reasonTxt = rawReason;
                            let reasonTone = "bg-slate-500/15 border-slate-400/35 text-slate-200";
                            if (rawReason.includes("T1")) {
                              reasonTxt = "T1 절반익절";
                              reasonTone = "bg-rose-500/15 border-rose-400/35 text-rose-200";
                            } else if (rawReason.includes("T2")) {
                              reasonTxt = "T2 목표익절";
                              reasonTone = "bg-rose-500/20 border-rose-400/45 text-rose-200";
                            } else if (rawReason.includes("STOP")) {
                              if (dispPnl > 0) {
                                reasonTxt = "트레일링 스탑";
                                reasonTone = "bg-emerald-500/15 border-emerald-400/35 text-emerald-200";
                              } else {
                                reasonTxt = "스탑로스";
                                reasonTone = "bg-sky-500/15 border-sky-400/35 text-sky-200";
                              }
                            } else if (rawReason.includes("PROFIT_TARGET")) {
                              reasonTxt = "목표익절";
                              reasonTone = "bg-rose-500/20 border-rose-400/45 text-rose-200";
                            } else if (rawReason.includes("TIME_EXIT")) {
                              reasonTxt = "시간청산";
                            } else if (rawReason.includes("EOD")) {
                              reasonTxt = "장마감청산";
                            } else if (rawReason.includes("EXPIRY")) {
                              reasonTxt = "5일만기청산";
                            }

                            return (
                              <div key={i} className="flex items-center justify-between gap-2 text-slate-200 shrink-0">
                                <span className="truncate inline-flex items-center gap-[4px]">
                                  <span className="text-slate-400">{execTime}</span>
                                  <span className={ev.book === "DAY" ? "text-sky-300" : ev.book === "SWING" ? "text-emerald-300" : "text-violet-300"}>
                                    [{ev.book}]
                                  </span>
                                  <span className="font-semibold text-slate-100">{ev.name}</span>
                                  {isCarried && (
                                    <span className="px-[5px] py-[0.5px] rounded-full text-[9.5px] font-bold border shrink-0 bg-amber-500/15 border-amber-400/35 text-amber-200">
                                      보유
                                    </span>
                                  )}
                                  <span className={`px-[5px] py-[0.5px] rounded-full text-[9.5px] font-bold border shrink-0 ${reasonTone}`}>
                                    {reasonTxt}
                                  </span>
                                  <span className="text-slate-300">
                                    @{ev.book === "선물" ? execPx.toFixed(2) : execPx.toLocaleString()} · {qty.toLocaleString()}{unit}
                                  </span>
                                </span>
                                <span className={`${krPnlColor(dispPnl !== 0 ? dispPnl : dispRet)} font-bold shrink-0`} style={krPnlStyle(dispPnl !== 0 ? dispPnl : dispRet)}>
                                  {fmtSigned(dispPnl)}원 ({fmtSigned(dispRet, 2)}%)
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="text-slate-400">진입·청산 체결 대기</div>
                      )}
                    </div>
                      );
                    })()}
                  </div>
                );
              })()}
            </div>
          </div>
        );
      })()}

      {/* 2. 하단 워크룸 메인 컨텐츠 영역 (2단 분할 레이아웃) */}
      <div
        ref={containerRef}
        className={`${inlineReportTab !== "none" ? "hidden" : "flex-1 flex"
          } overflow-hidden relative ${layoutMode === "horizontal" ? "flex-row" : "flex-col"
          }`}
      >
        {/* 상단 또는 좌측 (70%): PixelCanvasView + 6대 활동 배경 레이어 */}
        <div
          style={
            isInspectorOpen
              ? layoutMode === "horizontal"
                ? { width: `${splitPercent}%` }
                : { height: `${splitPercent}%` }
              : { width: "100%", height: "100%" }
          }
          className="relative overflow-hidden shrink-0 transition-[width,height] duration-75"
        >
          {/* 테마별 에이전트 활동 배경 레이어 */}
          {showOfficeBg && (
            <div className="absolute inset-0 pointer-events-none overflow-hidden z-0 flex items-center justify-center opacity-25">
              <OfficeBgSvg theme={activeThemeKey} width="100%" height="100%" />
            </div>
          )}

          <div className="relative z-10 w-full h-full">
            <PixelCanvasView
              config={effectiveConfig}
              selectedAgentId={selectedAgentId}
              onSelectAgent={setSelectedAgentId}
              isSimulating={runStatus === "running" ? false : isSimulating}
              onToggleSimulate={() => setIsSimulating((s) => !s)}
            />
          </div>
        </div>

        {/* 2단 분할 리사이저 바 (드래그하여 크기 조절) */}
        {isInspectorOpen && (
          <div
            onMouseDown={handleMouseDown}
            onDoubleClick={() => setSplitPercent(70)}
            className={`${layoutMode === "horizontal"
              ? "w-[6px] h-full cursor-col-resize hover:bg-[var(--zena-pink)] active:bg-[var(--zena-pink)]"
              : "h-[6px] w-full cursor-row-resize hover:bg-[var(--zena-pink)] active:bg-[var(--zena-pink)]"
              } bg-black/40 border-white/10 transition-colors z-20 shrink-0 select-none flex items-center justify-center group`}
            title="드래그하여 분할 비율 조절 (더블클릭 시 70:30 복원)"
          >
            <div
              className={`${layoutMode === "horizontal" ? "w-[1px] h-full" : "h-[1px] w-full"
                } bg-white/10 group-hover:bg-[var(--zena-pink)]`}
            />
          </div>
        )}

        {/* 하단 또는 우측 (30%): InspectorPanel */}
        {isInspectorOpen && (
          <div
            style={
              layoutMode === "horizontal"
                ? { width: `${100 - splitPercent}%` }
                : { height: `${100 - splitPercent}%` }
            }
            className="flex-1 overflow-hidden"
          >
            <InspectorPanel
              config={effectiveConfig}
              selectedAgent={selectedAgent}
              onSelectAgent={setSelectedAgentId}
              layoutOrientation={layoutMode}
              liveLogs={liveLogs}
              agentOutputs={agentOutputs}
              runStatus={runStatus}
              finalReport={finalReport}
              onOpenReport={finalReport && onOpenArtifact ? handleOpenFinalReport : undefined}
              defaultModel={leaderModel}
              controlledTab={inspectorTab}
              onTabChange={setInspectorTab}
              hideTopHeader={true}
            />
          </div>
        )}
      </div>

      {/* 3. 새 5인 Hermes 워크스페이스 빌더 모달 */}
      <WorkspaceBuilderModal
        isOpen={isBuilderModalOpen}
        onClose={() => setIsBuilderModalOpen(false)}
        onCreated={handleWorkspaceCreated}
      />
    </div>
  );
};
