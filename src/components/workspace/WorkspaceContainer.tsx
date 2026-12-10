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
};

export const WorkspaceContainer = ({
  category,
  onChangeCategory,
  models = [],
  selectedModel = "solar",
  onOpenArtifact,
}: Props) => {
  // 커스텀 워크스페이스 상태
  const [customWorkspaces, setCustomWorkspaces] = useState<WorkspaceConfig[]>([]);
  const [isBuilderModalOpen, setIsBuilderModalOpen] = useState(false);

  // 로컬스토리지 및 백엔드에서 커스텀 워크스페이스 로드
  useEffect(() => {
    const loaded = loadCustomWorkspacesFromStorage();
    setCustomWorkspaces(loaded);

    // 서버 측과 비동기 동기화
    fetch("/api/workspace/custom")
      .then((res) => res.json())
      .then((data) => {
        if (data?.success && Array.isArray(data.workspaces) && data.workspaces.length > 0) {
          setCustomWorkspaces(data.workspaces);
        }
      })
      .catch((err) => console.warn("Failed to fetch custom workspaces from API:", err));
  }, []);

  const allWorkspacesMap = useMemo(() => getAllWorkspacesMap(customWorkspaces), [customWorkspaces]);
  const currentConfig: WorkspaceConfig = allWorkspacesMap[category] || WORKSPACES_CONFIG.trading;

  // 리더(zena) 및 고속 로컬 워커(zena-fast) 모델 자동 산출
  const leaderModel = useMemo(() => {
    if (selectedModel && !isFastLocalModel(selectedModel)) return selectedModel;
    const external = models.find((m) => !isFastLocalModel(m.id));
    return external?.id || selectedModel || "solar";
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

  // 기본 빌트인 4개 룸
  const builtinCategories: Array<{ id: WorkspaceCategory; title: string; icon: string; shortName: string }> = [
    { id: "clinic", title: "한의원", icon: "🏥", shortName: "Clinic" },
    { id: "trading", title: "트레이딩룸", icon: "📈", shortName: "Trading" },
    { id: "music_studio", title: "음악작업실", icon: "🎵", shortName: "Music" },
    { id: "video_studio", title: "영상작업실", icon: "🎬", shortName: "Video" },
  ];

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
      onChangeCategory("trading");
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
        <div className="flex items-center gap-[8px] overflow-x-auto no-scrollbar py-1">
          {/* 빌트인 4대 룸 */}
          {builtinCategories.map((cat) => {
            const isActive = category === cat.id;
            return (
              <button
                key={cat.id}
                onClick={() => onChangeCategory(cat.id)}
                className={`h-[34px] px-[14px] rounded-[10px] flex items-center gap-[6px] text-[12px] font-bold transition-all shrink-0 border ${
                  isActive
                    ? "bg-white/10 shadow-md"
                    : "bg-[#1a1a26] text-white/60 hover:text-white border-[#2b2b3b]"
                }`}
                style={
                  isActive
                    ? {
                        borderColor: "var(--zena-pink, #ff5c8a)",
                        color: "var(--zena-pink-sub, #ffa3c0)",
                        boxShadow: "0 0 12px var(--zena-pink-glow, rgba(255,92,138,0.25))",
                      }
                    : undefined
                }
              >
                <span className="text-[13px]">{cat.icon}</span>
                <span>{cat.title}</span>
                {isActive && (
                  <span
                    className="w-[5px] h-[5px] rounded-full animate-pulse ml-[2px]"
                    style={{ backgroundColor: "var(--zena-pink, #ff5c8a)" }}
                  />
                )}
              </button>
            );
          })}

          {/* 사용자가 동적으로 생성한 커스텀 룸 목록 */}
          {customWorkspaces.map((cws) => {
            const isActive = category === cws.workspace_id;
            return (
              <div
                key={cws.workspace_id}
                onClick={() => onChangeCategory(cws.workspace_id)}
                className={`h-[34px] pl-[12px] pr-[8px] rounded-[10px] flex items-center gap-[6px] text-[12px] font-bold cursor-pointer transition-all border shrink-0 ${
                  isActive
                    ? "bg-white/10 shadow-md"
                    : "bg-[#1a1a26] text-white/70 hover:text-white border-[#2b2b3b]"
                }`}
                style={
                  isActive
                    ? {
                        borderColor: "var(--zena-pink, #ff5c8a)",
                        color: "var(--zena-pink-sub, #ffa3c0)",
                        boxShadow: "0 0 12px var(--zena-pink-glow, rgba(255,92,138,0.25))",
                      }
                    : undefined
                }
              >
                <span className="text-[13px]">{cws.icon || "🏢"}</span>
                <span className="max-w-[120px] truncate">{cws.title}</span>
                {/* 커스텀 룸 삭제 버튼 */}
                <button
                  type="button"
                  onClick={(e) => handleDeleteCustomWorkspace(e, cws.workspace_id)}
                  title="이 워크스페이스 삭제"
                  className="w-4 h-4 rounded hover:bg-rose-500/30 text-white/40 hover:text-rose-300 flex items-center justify-center transition-colors text-[10px] ml-1"
                >
                  ✕
                </button>
              </div>
            );
          })}

          {/* ★ + 새 작업실 빌더 오픈 버튼 */}
          <button
            onClick={() => setIsBuilderModalOpen(true)}
            className="h-[34px] px-[12px] rounded-[10px] bg-white/[0.04] hover:bg-white/[0.08] text-[12px] font-bold border border-dashed border-[#3a3a52] hover:border-white/30 flex items-center gap-[6px] transition-all shrink-0 active:scale-95"
            style={{
              color: "var(--zena-pink-sub, #ffa3c0)",
            }}
            title="새 멀티에이전트 워크스페이스 생성"
          >
            <span className="text-[13px]">✨</span>
            <span>+ 새 작업실</span>
          </button>
        </div>

        {/* 우측: 시안 2_ZENA 워크룸 제어 도구 (100% 줌, 테마 배경, 인스펙터 ON) */}
        <div className="flex items-center gap-[8px] shrink-0">
          {/* 테마 배경 토글 */}
          <button
            onClick={() => setShowOfficeBg((prev) => !prev)}
            className={`h-[30px] px-[10px] rounded-[8px] text-[11px] font-medium flex items-center gap-[4px] border transition-colors ${
              showOfficeBg
                ? "bg-white/10 text-white border-white/20"
                : "bg-white/5 text-white/40 border-white/5 hover:text-white"
            }`}
            title="에이전트 활동 배경 레이어 On/Off"
          >
            <span>🖼️ 배경 {showOfficeBg ? "ON" : "OFF"}</span>
          </button>

          {/* 줌 배율 표시 */}
          <span className="h-[30px] px-[10px] rounded-[8px] bg-white/5 border border-white/10 text-[11px] font-mono text-white/70 flex items-center justify-center">
            100%
          </span>

          {/* 레이아웃 분할 방향 전환 */}
          <button
            onClick={() => setLayoutMode((m) => (m === "horizontal" ? "vertical" : "horizontal"))}
            className="h-[30px] px-[10px] rounded-[8px] bg-white/5 hover:bg-white/10 text-white/70 hover:text-white text-[11px] font-medium flex items-center gap-[4px] border border-white/10 transition-colors"
            title={layoutMode === "horizontal" ? "상하 분할로 전환" : "좌우 분할로 전환"}
          >
            <span>{layoutMode === "horizontal" ? "▥ 분할" : "▤ 분할"}</span>
          </button>

          {/* 인스펙터 패널 열기/닫기 토글 */}
          <button
            onClick={() => setIsInspectorOpen((open) => !open)}
            className={`h-[30px] px-[12px] rounded-[8px] text-[11px] font-bold flex items-center gap-[4px] border transition-all ${
              isInspectorOpen
                ? "bg-white/10 shadow-sm"
                : "bg-white/5 text-white/50 border-white/10 hover:text-white"
            }`}
            style={
              isInspectorOpen
                ? {
                    borderColor: "var(--zena-pink, #ff5c8a)",
                    color: "var(--zena-pink-sub, #ffa3c0)",
                  }
                : undefined
            }
            title="에이전트 인스펙터 패널 열기/닫기"
          >
            <span>인스펙터 {isInspectorOpen ? "ON" : "OFF"}</span>
          </button>
        </div>
      </div>

      {/* 1.5. 에이전트 팀 실전 오케스트레이션 미션 커맨드 바 */}
      <div className="min-h-[48px] bg-[#11111b] border-b border-white/10 px-[16px] py-[8px] flex items-center justify-between gap-[10px] shrink-0 flex-wrap">
        <div className="flex items-center gap-[8px] flex-1 min-w-[260px]">
          <span className="text-[14px] shrink-0">🎯</span>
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
              {runner === "trading_desk" ? "🌐 실데이터 병렬종합" : "⛓️ 실제 MV 파이프라인"}
            </span>
          )}

          {/* 토폴로지 5종 선택 (범용 LLM 룸) */}
          {!isPipelineRunner && (
          <div className="flex items-center rounded-[8px] bg-[#1a1a28] border border-white/10 p-[2px] shrink-0 overflow-x-auto no-scrollbar">
            {(
              [
                {
                  id: "hierarchical" as MultiAgentTopology,
                  label: "👑 계층형",
                  bg: "rgba(255, 92, 138, 0.22)",
                  color: "#ffa3c0",
                  title: "총괄 리더 지시 하달 → 분과 워커 실행 → 리더 종합",
                },
                {
                  id: "sequential" as MultiAgentTopology,
                  label: "⛓️ 릴레이",
                  bg: "rgba(56, 189, 248, 0.22)",
                  color: "#7dd3fc",
                  title: "1단계부터 순서대로 산출물을 인계하는 릴레이 파이프라인",
                },
                {
                  id: "consensus" as MultiAgentTopology,
                  label: "🏛️ 원탁합의",
                  bg: "rgba(245, 158, 11, 0.22)",
                  color: "#fcd34d",
                  title: "1라운드 발제 → 2라운드 교차 토론 → 의장 최종 합의",
                },
                {
                  id: "generator_critic" as MultiAgentTopology,
                  label: "🎯 생성·비평",
                  bg: "rgba(139, 92, 246, 0.22)",
                  color: "#c4b5fd",
                  title: "생성자 초안 ↔ 비평가 검수·반려 피드백 루프",
                },
                {
                  id: "fan_out_in" as MultiAgentTopology,
                  label: "🌐 병렬종합",
                  bg: "rgba(16, 185, 129, 0.22)",
                  color: "#6ee7b7",
                  title: "디스패처 분배 → 병렬 수집(Map) → 애그리게이터 종합(Reduce)",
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
            className="hidden xl:flex items-center gap-[6px] h-[30px] px-[10px] rounded-[8px] border text-[10px] font-mono"
            style={{
              backgroundColor: "rgba(255, 255, 255, 0.03)",
              borderColor: "rgba(255, 255, 255, 0.1)",
            }}
            title="총괄/복합 MCP는 zena, 일반 워커는 zena-fast 로컬 모델로 자동 분배됩니다"
          >
            {runner === "kpop_mv" ? (
              <span style={{ color: "#fda4af" }}>🎬 LLM: gemini3.8 고정 · 미디어: 5090 ComfyUI</span>
            ) : (
              <>
                <span style={{ color: "#c4b5fd" }}>🚀 zena: {leaderModel}</span>
                <span className="text-white/25">|</span>
                <span style={{ color: "#34d399" }}>⚡ zena-fast: {workerFastModel}</span>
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
              ⚠️ {runError}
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
              <span>🎬 최종 영상</span>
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
              title="최종 팀 종합 리포트를 아티팩트 캔버스로 열기"
            >
              <span>📄 리포트 캔버스</span>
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

      {/* 2. 메인 컨텐츠 영역 (2단 분할 레이아웃) */}
      <div
        ref={containerRef}
        className={`flex-1 flex overflow-hidden relative ${
          layoutMode === "horizontal" ? "flex-row" : "flex-col"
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
            className={`${
              layoutMode === "horizontal"
                ? "w-[6px] h-full cursor-col-resize hover:bg-[var(--zena-pink)] active:bg-[var(--zena-pink)]"
                : "h-[6px] w-full cursor-row-resize hover:bg-[var(--zena-pink)] active:bg-[var(--zena-pink)]"
            } bg-black/40 border-white/10 transition-colors z-20 shrink-0 select-none flex items-center justify-center group`}
            title="드래그하여 분할 비율 조절 (더블클릭 시 70:30 복원)"
          >
            <div
              className={`${
                layoutMode === "horizontal" ? "w-[1px] h-full" : "h-[1px] w-full"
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
