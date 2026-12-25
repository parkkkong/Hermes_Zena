import React, { useState } from "react";
import {
  KpopMetaPipelineState,
  WorkflowNodeTelemetry,
  WorkstationWorkflow,
} from "@/types/workspace";
import {
  IconChevronDown,
  IconCpu,
  IconPlay,
  IconPlus,
  IconRefresh,
  IconRotateCcw,
  IconTerminal,
  IconTrash,
  IconX,
} from "./SidebarIcons";
import {
  parseSunoBatchCount,
  SUNO_BATCH_MAX_COUNT,
  SUNO_CREDITS_PER_SONG,
  SunoBatchParams,
} from "@/features/suno/sunoBatchCommand";
import { PreviewBanner, SidebarEmptyState, SidebarPanelHeader } from "./SidebarPrimitives";

const TARGET_GPU_PRESETS = [
  "5090-Comfy-Flux",
  "5090-Comfy-MiniMax",
  "5090-Basalt-QFN",
  "3090ti-Comfy",
  "M5U-VectorDB",
];

type Props = {
  workflows: WorkstationWorkflow[];
  nodeStatus?: "online" | "offline";
  nodeTelemetry?: WorkflowNodeTelemetry | null;
  runnerUrl?: string;
  onRefreshWorkflows?: () => void;
  onTriggerWorkflow: (id: string, params?: SunoBatchParams) => void;
  onViewLogs?: (wf: WorkstationWorkflow) => void;
  onCreateWorkflow?: (data: {
    name: string;
    description: string;
    dockerImage: string;
    targetGpu: string;
    vramUsage: string;
  }) => void;
  onDeleteWorkflow?: (id: string) => void;
  onResetWorkflowStatus?: (id: string) => void;
  metaRunState?: KpopMetaPipelineState | null;
  onRunMetaPipeline?: (params: {
    workflowId: string;
    concept: string;
    shotCount: number;
    maxReviseAttempts: number;
    aspectRatio: "16:9" | "9:16" | "1:1";
    dryRun: boolean;
  }) => void;
  onAbortMetaPipeline?: () => void;
};

export const WorkflowsPanel = ({
  workflows,
  nodeStatus = "offline",
  nodeTelemetry = null,
  runnerUrl,
  onRefreshWorkflows,
  onTriggerWorkflow,
  onViewLogs,
  onCreateWorkflow,
  onDeleteWorkflow,
  onResetWorkflowStatus,
  metaRunState = null,
  onRunMetaPipeline,
  onAbortMetaPipeline,
}: Props) => {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [newWfName, setNewWfName] = useState("");
  const [newWfDesc, setNewWfDesc] = useState("");
  const [newWfImage, setNewWfImage] = useState("");
  const [newWfTargetGpu, setNewWfTargetGpu] = useState("5090-Comfy-Flux");
  const [newWfVram, setNewWfVram] = useState("~16GB");
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [metaModalWf, setMetaModalWf] = useState<WorkstationWorkflow | null>(null);
  const [metaConcept, setMetaConcept] = useState("");
  const [metaShotCount, setMetaShotCount] = useState(4);
  const [metaMaxRevise, setMetaMaxRevise] = useState(2);
  const [metaAspectRatio, setMetaAspectRatio] = useState<"16:9" | "9:16" | "1:1">("16:9");
  const [metaDryRun, setMetaDryRun] = useState(false);
  const [sunoModalWf, setSunoModalWf] = useState<WorkstationWorkflow | null>(null);
  const [sunoCountText, setSunoCountText] = useState("");
  const [sunoDryRun, setSunoDryRun] = useState(false);
  const sunoCount = parseSunoBatchCount(sunoCountText);

  const openSunoLaunchModal = (wf: WorkstationWorkflow) => {
    setSunoModalWf(wf);
    setSunoCountText("");
    setSunoDryRun(false);
  };

  const submitSunoLaunch = () => {
    if (!sunoModalWf || !sunoCount) return;
    const id = sunoModalWf.id;
    setSunoModalWf(null);
    setExpandedIds((prev) => ({ ...prev, [id]: true }));
    onTriggerWorkflow(id, { count: sunoCount, dryRun: sunoDryRun });
  };

  const openMetaLaunchModal = (wf: WorkstationWorkflow) => {
    setMetaModalWf(wf);
    setMetaConcept(
      wf.defaultConcept ||
        "20대 4인조 K-POP 걸그룹 네온 사이버팝 댄스 MV — 서울 네온 스카이라인 옥상과 홀로그램 무대"
    );
  };

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const isOnline = nodeStatus === "online";
  const subtitleText =
    isOnline && nodeTelemetry?.gpu_name
      ? `${nodeTelemetry.gpu_name} · Docker 작업 제어`
      : "멀티 GPU · 노드 Docker 작업 제어";

  const vramUsedGb =
    typeof nodeTelemetry?.vram_used_mb === "number"
      ? (nodeTelemetry.vram_used_mb / 1024).toFixed(1)
      : null;
  const vramTotalGb =
    typeof nodeTelemetry?.vram_total_mb === "number" && nodeTelemetry.vram_total_mb > 0
      ? (nodeTelemetry.vram_total_mb / 1024).toFixed(0)
      : null;

  return (
    <div className="flex flex-col h-full bg-transparent relative">
      <SidebarPanelHeader
        title="컴퓨트 워크플로우"
        subtitle={subtitleText}
        action={
          <div className="flex items-center gap-[6px]">
            <span
              className="px-[7px] py-[2px] border text-[9.5px] font-mono font-semibold rounded-[6px] flex items-center gap-[4px]"
              style={
                isOnline
                  ? {
                      backgroundColor: "rgba(16, 185, 129, 0.12)",
                      borderColor: "rgba(52, 211, 153, 0.35)",
                      color: "#34d399",
                    }
                  : {
                      backgroundColor: "var(--dsh-surface-subtle)",
                      borderColor: "var(--dsh-border-subtle)",
                      color: "var(--dsh-text-muted)",
                    }
              }
              title={runnerUrl ? `Runner: ${runnerUrl}` : undefined}
            >
              <span
                className={`w-[5px] h-[5px] rounded-[9999px] ${isOnline ? "animate-pulse" : ""}`}
                style={{
                  backgroundColor: isOnline ? "#34d399" : "var(--dsh-text-muted)",
                }}
              />
              {isOnline ? "ONLINE" : "STANDALONE"}
            </span>
            {onRefreshWorkflows && (
              <button
                type="button"
                onClick={onRefreshWorkflows}
                className="w-[26px] h-[26px] rounded-[7px] flex items-center justify-center border border-[var(--dsh-border-subtle)] bg-[var(--dsh-surface-subtle)] text-[var(--dsh-text-secondary)] hover:text-[var(--dsh-text-primary)] hover:bg-[var(--dsh-surface-hover)] transition-colors cursor-pointer"
                title="워크플로우 및 노드 상태 새로고침"
              >
                <IconRefresh size={12} />
              </button>
            )}
            {onCreateWorkflow && (
              <button
                type="button"
                onClick={() => setIsModalOpen(true)}
                className="h-[26px] px-[8px] rounded-[7px] text-[11px] font-semibold flex items-center gap-[4px] transition-all active:scale-95 cursor-pointer hover:brightness-110"
                style={{
                  border: "1px solid var(--zena-pink-border, rgba(255,92,138,0.45))",
                  backgroundColor: "var(--zena-pink-bg, rgba(255,92,138,0.12))",
                  color: "var(--zena-pink, #ff5c8a)",
                }}
              >
                <IconPlus size={12} />
                <span>등록</span>
              </button>
            )}
          </div>
        }
      />

      {isOnline && nodeTelemetry ? (
        <div className="mx-[10px] mt-[8px] px-[10px] py-[7px] rounded-[9px] bg-[var(--dsh-surface-subtle)] border border-[var(--dsh-border-subtle)] text-[10.5px] font-mono text-[var(--dsh-text-secondary)] flex items-center justify-between gap-[8px]">
          <span className="truncate font-semibold" style={{ color: "#34d399" }}>
            {nodeTelemetry.gpu_name || "Compute Node Online"}
          </span>
          <span className="shrink-0 text-[var(--dsh-text-muted)]">
            {vramUsedGb && vramTotalGb ? `${vramUsedGb}/${vramTotalGb}GB` : ""}
            {typeof nodeTelemetry.gpu_temp_c === "number" ? ` · ${nodeTelemetry.gpu_temp_c}°C` : ""}
            {typeof nodeTelemetry.gpu_util_percent === "number"
              ? ` · ${nodeTelemetry.gpu_util_percent}%`
              : ""}
          </span>
        </div>
      ) : (
        <PreviewBanner text="워크플로우 Runner 미연결 · 스탠드얼론 모드로 표시됩니다." />
      )}

      <div
        className="flex-1 overflow-y-auto scroll-hidden p-[10px] flex flex-col gap-[8px]"
        style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
      >
        {workflows.length === 0 ? (
          <SidebarEmptyState
            icon={<IconCpu size={18} />}
            title="등록된 워크플로우가 없습니다"
            description="우측 상단 등록 버튼으로 새 GPU/노드 도커 작업을 추가할 수 있습니다."
          />
        ) : (
          workflows.map((wf) => {
            const isRunning = wf.status === "running";
            const isCompleted = wf.status === "completed";
            const isFailed = wf.status === "failed";

            const badgeStyle = isRunning
              ? {
                  backgroundColor: "rgba(245, 158, 11, 0.12)",
                  borderColor: "rgba(251, 191, 36, 0.35)",
                  color: "#fbbf24",
                }
              : isCompleted
              ? {
                  backgroundColor: "rgba(16, 185, 129, 0.12)",
                  borderColor: "rgba(52, 211, 153, 0.3)",
                  color: "#34d399",
                }
              : isFailed
              ? {
                  backgroundColor: "rgba(239, 68, 68, 0.12)",
                  borderColor: "rgba(248, 113, 113, 0.35)",
                  color: "#f87171",
                }
              : {
                  backgroundColor: "var(--dsh-surface-subtle)",
                  borderColor: "var(--dsh-border-subtle)",
                  color: "var(--dsh-text-muted)",
                };

            const isExpanded = Boolean(expandedIds[wf.id]);
            const isMetaPipeline = wf.moduleType === "meta_pipeline";
            const isSunoBatch = wf.moduleType === "suno_batch";
            const activeMetaForThisWf =
              isMetaPipeline && metaRunState && metaRunState.workflowId === wf.id
                ? metaRunState
                : null;
            const isMetaRunning = activeMetaForThisWf?.status === "running";
            const effectiveIsRunning = isRunning || isMetaRunning;

            return (
              <div
                key={wf.id}
                className={`rounded-[12px] bg-[var(--dsh-card-bg)] border border-[var(--dsh-border-subtle)] hover:border-[var(--dsh-border)] transition-all flex flex-col ${
                  isExpanded ? "p-[12px] gap-[8px]" : "px-[11px] py-[9px]"
                }`}
              >
                <div
                  onClick={() => toggleExpand(wf.id)}
                  className="cursor-pointer flex items-center justify-between gap-[8px]"
                >
                  <span
                    className={`font-semibold text-[12.5px] text-[var(--dsh-text-primary)] leading-snug min-w-0 ${
                      isExpanded ? "break-words" : "truncate"
                    }`}
                  >
                    {wf.name}
                  </span>
                  <div className="flex items-center gap-[5px] shrink-0">
                    <span
                      className={`font-mono text-[9.5px] px-[7px] py-[2px] rounded-[9999px] font-semibold border shrink-0 ${
                        isRunning ? "animate-pulse" : ""
                      }`}
                      style={badgeStyle}
                    >
                      {wf.status.toUpperCase()}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleExpand(wf.id);
                      }}
                      className="w-[22px] h-[22px] rounded-[6px] flex items-center justify-center border border-[var(--dsh-border-subtle)] bg-[var(--dsh-surface-subtle)] text-[var(--dsh-text-muted)] hover:text-[var(--dsh-text-primary)] hover:bg-[var(--dsh-surface-hover)] transition-colors cursor-pointer shrink-0"
                      title={isExpanded ? "상세 정보 접기" : "상세 정보 펼치기"}
                      aria-expanded={isExpanded}
                    >
                      <span
                        className="flex items-center justify-center"
                        style={{
                          transform: isExpanded ? "rotate(180deg)" : "rotate(0deg)",
                          transition: "transform 150ms ease",
                        }}
                      >
                        <IconChevronDown size={12} />
                      </span>
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <>
                    <p className="text-[11px] text-[var(--dsh-text-secondary)] leading-relaxed">
                      {wf.description}
                    </p>

                    {wf.triggerCommands && wf.triggerCommands.length > 0 && (
                      <div className="flex flex-wrap items-center gap-[4px]">
                        {wf.triggerCommands.map((cmd) => (
                          <span
                            key={cmd}
                            className="px-[6px] py-[2px] rounded-[5px] text-[10px] font-mono font-semibold border"
                            style={{
                              backgroundColor: "var(--zena-pink-bg, rgba(255,92,138,0.1))",
                              borderColor: "var(--zena-pink-border, rgba(255,92,138,0.35))",
                              color: "var(--zena-pink, #ff5c8a)",
                            }}
                          >
                            {cmd}
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="p-[8px] rounded-[8px] bg-[var(--dsh-surface-subtle)] border border-[var(--dsh-border-subtle)] text-[10.5px] font-mono text-[var(--dsh-text-secondary)] flex flex-col gap-[3px]">
                      <div className="truncate">Image: {wf.dockerImage}</div>
                      <div className="flex items-center gap-[6px] truncate">
                        <IconCpu size={11} className="shrink-0 text-[var(--dsh-text-muted)]" />
                        <span className="truncate">
                          {wf.targetGpu} {wf.vramUsage ? `(${wf.vramUsage})` : ""}
                        </span>
                      </div>
                      {wf.endpoint && (
                        <div className="truncate text-[var(--dsh-text-muted)]">
                          API: {wf.endpoint}
                        </div>
                      )}
                      {wf.mcpTool && (
                        <div className="truncate text-[var(--dsh-text-muted)]">
                          MCP: {wf.mcpTool}
                        </div>
                      )}
                      {wf.agentModel && (
                        <div className="truncate text-[var(--dsh-text-muted)]">
                          Agent: {wf.agentModel} ({wf.agentProfile || "zena"})
                        </div>
                      )}
                      {wf.containerId && (
                        <div className="truncate text-[var(--dsh-text-muted)]">
                          CID: {wf.containerId}
                        </div>
                      )}
                      {wf.lastRun && (
                        <div className="truncate text-[var(--dsh-text-muted)]">
                          Last: {wf.lastRun}
                        </div>
                      )}
                    </div>

                    {isSunoBatch && wf.sunoBatch && (
                      <div className="p-[8px] rounded-[8px] bg-[var(--dsh-surface-subtle)] border border-[var(--dsh-border-subtle)] text-[11px] text-[var(--dsh-text-secondary)] flex flex-col gap-[5px]">
                        <span className="break-words">{wf.sunoBatch.message}</span>
                        <span className="text-[10.5px] text-[var(--dsh-text-muted)]">
                          생성 {wf.sunoBatch.created}/{wf.sunoBatch.count} · 평가 {wf.sunoBatch.evaluated}/{wf.sunoBatch.count}
                        </span>
                        {(wf.sunoBatch.infographicUrl || wf.sunoBatch.reportUrl) && (
                          <div className="flex gap-[10px] font-semibold" style={{ color: "var(--zena-pink, #ff5c8a)" }}>
                            {wf.sunoBatch.infographicUrl && (
                              <a href={wf.sunoBatch.infographicUrl} target="_blank" rel="noopener noreferrer">
                                인포그래픽 열기
                              </a>
                            )}
                            {wf.sunoBatch.reportUrl && (
                              <a href={wf.sunoBatch.reportUrl} target="_blank" rel="noopener noreferrer">
                                보고서 열기
                              </a>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {isMetaPipeline && wf.pipelineSteps && wf.pipelineSteps.length > 0 && (
                      <div className="p-[8px] rounded-[8px] bg-[var(--dsh-surface-subtle)] border border-[var(--dsh-border-subtle)] flex flex-col gap-[5px]">
                        <div className="flex items-center justify-between text-[10px] font-mono text-[var(--dsh-text-muted)]">
                          <span>5-STAGE META PIPELINE</span>
                          {activeMetaForThisWf && (
                            <span
                              style={{
                                color:
                                  activeMetaForThisWf.status === "completed"
                                    ? "#34d399"
                                    : activeMetaForThisWf.status === "failed"
                                    ? "#f87171"
                                    : "#fbbf24",
                              }}
                            >
                              {activeMetaForThisWf.status.toUpperCase()}
                              {activeMetaForThisWf.dryRun ? " · DRY" : ""}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-col gap-[3px]">
                          {wf.pipelineSteps.map((st) => {
                            const isStageDone =
                              activeMetaForThisWf &&
                              (activeMetaForThisWf.status === "completed" ||
                                activeMetaForThisWf.currentStage > st.stage);
                            const isStageActive =
                              activeMetaForThisWf &&
                              activeMetaForThisWf.status === "running" &&
                              activeMetaForThisWf.currentStage === st.stage;
                            const stepColor = isStageDone
                              ? "#34d399"
                              : isStageActive
                              ? "#fbbf24"
                              : "var(--dsh-text-muted)";

                            return (
                              <div
                                key={st.id}
                                className="flex items-center justify-between gap-[6px] text-[10.5px]"
                              >
                                <span className="truncate" style={{ color: stepColor }}>
                                  {isStageDone ? "✓" : isStageActive ? "▶" : "○"} {st.stage}. {st.name}
                                </span>
                                <span className="text-[9.5px] font-mono text-[var(--dsh-text-muted)] shrink-0">
                                  {st.moduleRef}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                        {activeMetaForThisWf && activeMetaForThisWf.artifacts.length > 0 && (
                          <div className="flex flex-wrap gap-[4px] pt-[4px] border-t border-[var(--dsh-border-subtle)]">
                            {activeMetaForThisWf.artifacts.map((art) => {
                              const badgeLabel = art.criticVerdict || art.status.toUpperCase();
                              const artColor =
                                art.status === "approved"
                                  ? "#34d399"
                                  : art.status === "failed"
                                  ? "#f87171"
                                  : art.status === "revise"
                                  ? "#fb923c"
                                  : "#fbbf24";
                              return (
                                <span
                                  key={art.shotId}
                                  className="px-[5px] py-[2px] rounded-[5px] text-[9.5px] font-mono border"
                                  style={{
                                    borderColor: "var(--dsh-border-subtle)",
                                    backgroundColor: "var(--dsh-card-bg)",
                                    color: artColor,
                                  }}
                                  title={art.criticFeedback || art.status}
                                >
                                  {art.shotId}: {badgeLabel}
                                </span>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-[6px] border-t border-[var(--dsh-border-subtle)] gap-[6px]">
                      <div className="flex items-center gap-[4px]">
                        <button
                          type="button"
                          onClick={() => onViewLogs?.(wf)}
                          className="h-[28px] px-[8px] rounded-[7px] text-[11px] font-medium text-[var(--dsh-text-secondary)] hover:text-[var(--dsh-text-primary)] hover:bg-[var(--dsh-surface-hover)] flex items-center gap-[5px] transition-colors cursor-pointer"
                          title="우측 캔버스에서 도커 실행 로그 보기"
                        >
                          <IconTerminal size={12} />
                          <span>로그</span>
                        </button>

                        {isMetaRunning && onAbortMetaPipeline && (
                          <button
                            type="button"
                            onClick={onAbortMetaPipeline}
                            className="h-[28px] px-[7px] rounded-[7px] text-[11px] font-medium text-rose-400 hover:bg-rose-500/10 flex items-center gap-[4px] transition-colors cursor-pointer"
                            title="실행 중인 메타파이프라인 중단"
                          >
                            <IconX size={11} />
                            <span>중단</span>
                          </button>
                        )}

                        {isRunning && !isMetaRunning && onResetWorkflowStatus && (
                          <button
                            type="button"
                            onClick={() => onResetWorkflowStatus(wf.id)}
                            className="h-[28px] px-[7px] rounded-[7px] text-[11px] font-medium text-[var(--dsh-text-secondary)] hover:text-[var(--dsh-text-primary)] hover:bg-[var(--dsh-surface-hover)] flex items-center gap-[4px] transition-colors cursor-pointer"
                            title={
                              wf.id.startsWith("5090-comfy")
                                ? "ComfyUI 도커 종료 및 Basalt(QFN_DQ8) 복원"
                                : wf.id.startsWith("5090-basalt")
                                ? "Basalt(QFN_DQ8) VRAM 언로드"
                                : isSunoBatch
                                ? "새 곡 생성을 멈추고 이미 만든 곡만 평가"
                                : "상태를 IDLE로 초기화"
                            }
                          >
                            <IconRotateCcw size={11} />
                            <span>
                              {wf.id.startsWith("5090-comfy")
                                ? "QFN 복원"
                                : wf.id.startsWith("5090-basalt")
                                ? "VRAM 언로드"
                                : isSunoBatch
                                ? "중단"
                                : "리셋"}
                            </span>
                          </button>
                        )}

                        {onDeleteWorkflow && (
                          <button
                            type="button"
                            onClick={() => {
                              if (window.confirm(`"${wf.name}" 워크플로우를 삭제하시겠습니까?`)) {
                                onDeleteWorkflow(wf.id);
                              }
                            }}
                            className="h-[28px] w-[28px] rounded-[7px] text-[var(--dsh-text-muted)] hover:text-rose-400 hover:bg-rose-500/10 flex items-center justify-center transition-colors cursor-pointer"
                            title="워크플로우 삭제"
                          >
                            <IconTrash size={12} />
                          </button>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          isMetaPipeline && onRunMetaPipeline
                            ? openMetaLaunchModal(wf)
                            : isSunoBatch
                            ? openSunoLaunchModal(wf)
                            : onTriggerWorkflow(wf.id)
                        }
                        disabled={effectiveIsRunning}
                        className={`h-[28px] px-[10px] rounded-[7px] text-[11px] font-semibold flex items-center gap-[5px] transition-all shrink-0 ${
                          effectiveIsRunning
                            ? "bg-[var(--dsh-surface-subtle)] text-[var(--dsh-text-muted)] border border-[var(--dsh-border-subtle)] cursor-not-allowed"
                            : "cursor-pointer active:scale-95 hover:brightness-110"
                        }`}
                        style={
                          !effectiveIsRunning
                            ? {
                                backgroundColor: "var(--zena-pink-bg, rgba(255,92,138,0.12))",
                                border: "1px solid var(--zena-pink-border, rgba(255,92,138,0.45))",
                                color: "var(--zena-pink, #ff5c8a)",
                              }
                            : undefined
                        }
                      >
                        <IconPlay size={11} />
                        <span>{effectiveIsRunning ? "실행 중..." : isMetaPipeline ? "실행 설정" : isSunoBatch ? "곡수 입력" : "론칭"}</span>
                      </button>
                    </div>
                  </>
                )}
              </div>
            );
          })
        )}
      </div>

      {sunoModalWf && (
        <div className="absolute inset-0 bg-black/60 backdrop-blur-sm z-30 p-[14px] flex flex-col justify-center">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitSunoLaunch();
            }}
            className="bg-[var(--dsh-sidebar-bg)] border border-[var(--dsh-border)] rounded-[14px] p-[16px] flex flex-col gap-[10px] shadow-2xl max-h-full overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-[var(--dsh-border-subtle)] pb-[8px]">
              <span className="font-bold text-[13px] text-[var(--dsh-text-primary)]">🎵 {sunoModalWf.name}</span>
              <button
                type="button"
                onClick={() => setSunoModalWf(null)}
                aria-label="닫기"
                className="w-[24px] h-[24px] shrink-0 rounded-[6px] flex items-center justify-center text-[var(--dsh-text-muted)] hover:text-[var(--dsh-text-primary)] hover:bg-[var(--dsh-surface-hover)]"
              >
                <IconX size={13} />
              </button>
            </div>

            <label className="flex flex-col gap-[4px] text-[10.5px] font-medium text-[var(--dsh-text-secondary)]">
              만들 곡수
              <input
                type="number"
                autoFocus
                min={1}
                max={SUNO_BATCH_MAX_COUNT}
                step={1}
                value={sunoCountText}
                onChange={(e) => setSunoCountText(e.target.value)}
                placeholder={`1~${SUNO_BATCH_MAX_COUNT}`}
                className="px-[10px] py-[8px] bg-[var(--dsh-input-bg)] border border-[var(--dsh-border-subtle)] rounded-[8px] text-[14px] text-[var(--dsh-text-primary)] placeholder-[var(--dsh-text-muted)] focus:outline-none focus:border-[var(--zena-pink-border)]"
              />
            </label>
            <p className="text-[10.5px] leading-relaxed text-[var(--dsh-text-muted)]">
              {sunoCount
                ? sunoDryRun
                  ? "크레딧을 쓰지 않습니다."
                  : `생성 크레딧 ${sunoCount * SUNO_CREDITS_PER_SONG} 사용 · ${sunoCount * 2}클립 생성.`
                : `1곡에 생성 크레딧 ${SUNO_CREDITS_PER_SONG}, 2클립이 만들어집니다.`}{" "}
              음원은 다운로드하지 않습니다.
            </p>

            <label className="flex items-center gap-[8px] text-[11px] text-[var(--dsh-text-secondary)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={sunoDryRun}
                onChange={(e) => setSunoDryRun(e.target.checked)}
                className="accent-[var(--zena-pink,#ff5c8a)]"
              />
              모의 실행 (Suno 생성 없이 작성·평가만)
            </label>

            <div className="flex items-center justify-end gap-[6px] pt-[6px]">
              <button
                type="button"
                onClick={() => setSunoModalWf(null)}
                className="h-[30px] px-[12px] rounded-[8px] bg-[var(--dsh-surface-subtle)] hover:bg-[var(--dsh-surface-hover)] text-[var(--dsh-text-secondary)] text-[11.5px] font-medium"
              >
                취소
              </button>
              <button
                type="submit"
                disabled={!sunoCount}
                className="h-[30px] px-[14px] rounded-[8px] font-semibold text-[11.5px] text-white disabled:opacity-40 disabled:cursor-not-allowed"
                style={{ backgroundColor: "var(--zena-pink, #ff5c8a)" }}
              >
                {sunoCount ? `${sunoCount}곡 시작` : "시작"}
              </button>
            </div>
          </form>
        </div>
      )}

      {metaModalWf && (
        <div className="absolute inset-0 bg-black/60 backdrop-blur-sm z-30 p-[14px] flex flex-col justify-center">
          <div className="bg-[var(--dsh-sidebar-bg)] border border-[var(--dsh-border)] rounded-[14px] p-[16px] flex flex-col gap-[10px] shadow-2xl max-h-full overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[var(--dsh-border-subtle)] pb-[8px]">
              <span className="font-bold text-[13px] text-[var(--dsh-text-primary)]">
                🎬 {metaModalWf.name} 실행
              </span>
              <button
                type="button"
                onClick={() => setMetaModalWf(null)}
                className="w-[24px] h-[24px] rounded-[6px] flex items-center justify-center text-[var(--dsh-text-muted)] hover:text-[var(--dsh-text-primary)] hover:bg-[var(--dsh-surface-hover)]"
              >
                <IconX size={13} />
              </button>
            </div>

            <div className="flex flex-col gap-[4px]">
              <label className="text-[10.5px] font-medium text-[var(--dsh-text-secondary)]">
                MV 컨셉 / 연출 프롬프트
              </label>
              <textarea
                rows={3}
                value={metaConcept}
                onChange={(e) => setMetaConcept(e.target.value)}
                placeholder="예: 20대 4인조 K-POP 걸그룹 네온 사이버팝 댄스 MV..."
                className="px-[10px] py-[7px] bg-[var(--dsh-input-bg)] border border-[var(--dsh-border-subtle)] rounded-[8px] text-[12px] text-[var(--dsh-text-primary)] placeholder-[var(--dsh-text-muted)] focus:outline-none focus:border-[var(--zena-pink-border)] resize-none"
              />
            </div>

            <div className="grid grid-cols-3 gap-[8px]">
              <div className="flex flex-col gap-[4px]">
                <label className="text-[10px] font-medium text-[var(--dsh-text-secondary)]">
                  샷 수 (각 5초)
                </label>
                <input
                  type="number"
                  min={2}
                  max={8}
                  value={metaShotCount}
                  onChange={(e) =>
                    setMetaShotCount(Math.min(8, Math.max(2, Number(e.target.value) || 4)))
                  }
                  className="px-[8px] py-[6px] bg-[var(--dsh-input-bg)] border border-[var(--dsh-border-subtle)] rounded-[8px] text-[12px] text-[var(--dsh-text-primary)]"
                />
              </div>

              <div className="flex flex-col gap-[4px]">
                <label className="text-[10px] font-medium text-[var(--dsh-text-secondary)]">
                  Critic 재시도
                </label>
                <input
                  type="number"
                  min={1}
                  max={3}
                  value={metaMaxRevise}
                  onChange={(e) =>
                    setMetaMaxRevise(Math.min(3, Math.max(1, Number(e.target.value) || 2)))
                  }
                  className="px-[8px] py-[6px] bg-[var(--dsh-input-bg)] border border-[var(--dsh-border-subtle)] rounded-[8px] text-[12px] text-[var(--dsh-text-primary)]"
                />
              </div>

              <div className="flex flex-col gap-[4px]">
                <label className="text-[10px] font-medium text-[var(--dsh-text-secondary)]">
                  화면 비율
                </label>
                <select
                  value={metaAspectRatio}
                  onChange={(e) =>
                    setMetaAspectRatio(e.target.value as "16:9" | "9:16" | "1:1")
                  }
                  className="px-[8px] py-[6px] bg-[var(--dsh-input-bg)] border border-[var(--dsh-border-subtle)] rounded-[8px] text-[12px] text-[var(--dsh-text-primary)]"
                >
                  <option value="16:9">16:9</option>
                  <option value="9:16">9:16</option>
                  <option value="1:1">1:1</option>
                </select>
              </div>
            </div>

            <label className="flex items-center gap-[8px] px-[9px] py-[7px] rounded-[8px] bg-[var(--dsh-surface-subtle)] border border-[var(--dsh-border-subtle)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={metaDryRun}
                onChange={(e) => setMetaDryRun(e.target.checked)}
                className="accent-[var(--zena-pink,#ff5c8a)]"
              />
              <div className="flex flex-col">
                <span className="text-[11px] font-medium text-[var(--dsh-text-primary)]">
                  Dry-Run 모드 (모의 아티팩트 검증)
                </span>
                <span className="text-[9.5px] text-[var(--dsh-text-muted)]">
                  5090 GPU·Suno 호출 없이 5단계 파이프라인과 Critic 루프만 검증합니다.
                </span>
              </div>
            </label>

            <div className="flex items-center justify-end gap-[6px] pt-[6px]">
              <button
                type="button"
                onClick={() => setMetaModalWf(null)}
                className="h-[30px] px-[12px] rounded-[8px] bg-[var(--dsh-surface-subtle)] hover:bg-[var(--dsh-surface-hover)] text-[var(--dsh-text-secondary)] text-[11.5px] font-medium"
              >
                취소
              </button>
              <button
                type="button"
                onClick={() => {
                  const trimmedConcept = metaConcept.trim();
                  if (!trimmedConcept) {
                    alert("MV 컨셉을 입력하세요.");
                    return;
                  }
                  const targetId = metaModalWf.id;
                  setMetaModalWf(null);
                  setExpandedIds((prev) => ({ ...prev, [targetId]: true }));
                  onRunMetaPipeline?.({
                    workflowId: targetId,
                    concept: trimmedConcept,
                    shotCount: metaShotCount,
                    maxReviseAttempts: metaMaxRevise,
                    aspectRatio: metaAspectRatio,
                    dryRun: metaDryRun,
                  });
                }}
                className="h-[30px] px-[14px] rounded-[8px] font-semibold text-[11.5px] text-white cursor-pointer"
                style={{ backgroundColor: "var(--zena-pink, #ff5c8a)" }}
              >
                5단계 파이프라인 시작
              </button>
            </div>
          </div>
        </div>
      )}

      {isModalOpen && (
        <div className="absolute inset-0 bg-black/60 backdrop-blur-sm z-30 p-[14px] flex flex-col justify-center">
          <div className="bg-[var(--dsh-sidebar-bg)] border border-[var(--dsh-border)] rounded-[14px] p-[16px] flex flex-col gap-[10px] shadow-2xl max-h-full overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[var(--dsh-border-subtle)] pb-[8px]">
              <span className="font-bold text-[13px] text-[var(--dsh-text-primary)]">
                새 워크플로우 작업 등록
              </span>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="w-[24px] h-[24px] rounded-[6px] flex items-center justify-center text-[var(--dsh-text-muted)] hover:text-[var(--dsh-text-primary)] hover:bg-[var(--dsh-surface-hover)]"
              >
                <IconX size={13} />
              </button>
            </div>

            <div className="flex flex-col gap-[4px]">
              <label className="text-[10.5px] font-medium text-[var(--dsh-text-secondary)]">
                작업 이름
              </label>
              <input
                type="text"
                placeholder="예: XGBoost 고속 특징 추출기"
                value={newWfName}
                onChange={(e) => setNewWfName(e.target.value)}
                className="px-[10px] py-[7px] bg-[var(--dsh-input-bg)] border border-[var(--dsh-border-subtle)] rounded-[8px] text-[12px] text-[var(--dsh-text-primary)] placeholder-[var(--dsh-text-muted)] focus:outline-none focus:border-[var(--zena-pink-border)]"
              />
            </div>

            <div className="flex flex-col gap-[4px]">
              <label className="text-[10.5px] font-medium text-[var(--dsh-text-secondary)]">
                설명
              </label>
              <input
                type="text"
                placeholder="예: 틱데이터 호가창 불균형 피처 생성"
                value={newWfDesc}
                onChange={(e) => setNewWfDesc(e.target.value)}
                className="px-[10px] py-[7px] bg-[var(--dsh-input-bg)] border border-[var(--dsh-border-subtle)] rounded-[8px] text-[12px] text-[var(--dsh-text-primary)] placeholder-[var(--dsh-text-muted)] focus:outline-none focus:border-[var(--zena-pink-border)]"
              />
            </div>

            <div className="flex flex-col gap-[4px]">
              <label className="text-[10.5px] font-medium text-[var(--dsh-text-secondary)]">
                Docker 이미지
              </label>
              <input
                type="text"
                placeholder="예: custom/xgboost-cuda:latest"
                value={newWfImage}
                onChange={(e) => setNewWfImage(e.target.value)}
                className="px-[10px] py-[7px] bg-[var(--dsh-input-bg)] border border-[var(--dsh-border-subtle)] rounded-[8px] text-[12px] text-[var(--dsh-text-primary)] placeholder-[var(--dsh-text-muted)] focus:outline-none focus:border-[var(--zena-pink-border)]"
              />
            </div>

            <div className="flex flex-col gap-[4px]">
              <label className="text-[10.5px] font-medium text-[var(--dsh-text-secondary)]">
                대상 노드 / GPU
              </label>
              <input
                type="text"
                placeholder="예: 5090-Comfy, 3090ti-Comfy, M5U-VectorDB"
                value={newWfTargetGpu}
                onChange={(e) => setNewWfTargetGpu(e.target.value)}
                className="px-[10px] py-[7px] bg-[var(--dsh-input-bg)] border border-[var(--dsh-border-subtle)] rounded-[8px] text-[12px] text-[var(--dsh-text-primary)] placeholder-[var(--dsh-text-muted)] focus:outline-none focus:border-[var(--zena-pink-border)]"
              />
              <div className="flex flex-wrap gap-[4px] pt-[2px]">
                {TARGET_GPU_PRESETS.map((preset) => {
                  const isSelected = newWfTargetGpu === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setNewWfTargetGpu(preset)}
                      className="px-[7px] py-[3px] rounded-[6px] text-[10px] font-mono border transition-colors cursor-pointer"
                      style={
                        isSelected
                          ? {
                              backgroundColor: "var(--zena-pink-bg, rgba(255,92,138,0.14))",
                              borderColor: "var(--zena-pink-border, rgba(255,92,138,0.45))",
                              color: "var(--zena-pink, #ff5c8a)",
                            }
                          : {
                              backgroundColor: "var(--dsh-surface-subtle)",
                              borderColor: "var(--dsh-border-subtle)",
                              color: "var(--dsh-text-secondary)",
                            }
                      }
                    >
                      {preset}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col gap-[4px]">
              <label className="text-[10.5px] font-medium text-[var(--dsh-text-secondary)]">
                예상 메모리/VRAM 점유량
              </label>
              <input
                type="text"
                placeholder="~16GB"
                value={newWfVram}
                onChange={(e) => setNewWfVram(e.target.value)}
                className="px-[10px] py-[7px] bg-[var(--dsh-input-bg)] border border-[var(--dsh-border-subtle)] rounded-[8px] text-[12px] text-[var(--dsh-text-primary)] placeholder-[var(--dsh-text-muted)] focus:outline-none focus:border-[var(--zena-pink-border)]"
              />
            </div>

            <div className="flex items-center justify-end gap-[6px] pt-[6px]">
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="h-[30px] px-[12px] rounded-[8px] bg-[var(--dsh-surface-subtle)] hover:bg-[var(--dsh-surface-hover)] text-[var(--dsh-text-secondary)] text-[11.5px] font-medium"
              >
                취소
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!newWfName.trim() || !newWfImage.trim()) {
                    alert("작업 이름과 Docker 이미지는 필수입니다.");
                    return;
                  }
                  onCreateWorkflow?.({
                    name: newWfName.trim(),
                    description: newWfDesc.trim(),
                    dockerImage: newWfImage.trim(),
                    targetGpu: newWfTargetGpu.trim() || "5090-Comfy",
                    vramUsage: newWfVram.trim(),
                  });
                  setIsModalOpen(false);
                  setNewWfName("");
                  setNewWfDesc("");
                  setNewWfImage("");
                }}
                className="h-[30px] px-[14px] rounded-[8px] font-semibold text-[11.5px] text-white"
                style={{ backgroundColor: "var(--zena-pink, #ff5c8a)" }}
              >
                등록 완료
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
