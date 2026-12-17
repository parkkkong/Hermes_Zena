import React, { useState, useEffect, useRef } from "react";
import {
  WorkspaceConfig,
  WorkspaceAgent,
  AgentState,
  AgentLogEntry,
  WorkspaceAgentRunResult,
  WorkspaceRunStatus,
} from "@/types/workspace";
import { getDataTool, getToolPack, LEGACY_ROUTE_TOOLS } from "@/constants/agentCatalog";

/** 에이전트의 LLM·도구팩 표시값 (실행 중 배정값 우선) */
function resolveLoadoutView(agent: WorkspaceAgent, defaultModel?: string) {
  // MV 렌더·편집처럼 LLM 없이 파이프라인 단계만 맡는 에이전트
  const pipelineOnly =
    !agent.model && !agent.toolPack && (agent.dataTools || []).some((d) => d.startsWith("pipeline."));
  if (pipelineOnly) {
    return { pack: undefined, profile: undefined, model: agent.assignedModel, allowedTools: [] as string[], packLabel: "파이프라인 직결" };
  }
  const pack = getToolPack(agent.toolPack);
  const profile = agent.assignedProfile || agent.toolPack;
  const model = agent.assignedModel || agent.model || (defaultModel ? `${defaultModel}` : undefined);
  const allowedTools = pack
    ? pack.tools
    : profile === "zena-fast"
    ? LEGACY_ROUTE_TOOLS["zena-fast"]
    : profile
    ? getToolPack(profile)?.tools || LEGACY_ROUTE_TOOLS.zena
    : LEGACY_ROUTE_TOOLS.zena;
  const packLabel = pack ? pack.label : profile ? profile : "자동 배정";
  return { pack, profile, model, allowedTools, packLabel };
}

type Props = {
  config: WorkspaceConfig;
  selectedAgent: WorkspaceAgent | null;
  onSelectAgent: (agentId: string) => void;
  width?: number;
  height?: number;
  layoutOrientation?: "horizontal" | "vertical";
  liveLogs?: AgentLogEntry[];
  agentOutputs?: Record<string, WorkspaceAgentRunResult>;
  runStatus?: WorkspaceRunStatus;
  finalReport?: string | null;
  onOpenReport?: () => void;
  /** 에이전트에 모델이 지정되지 않았을 때 쓰이는 상단 선택 모델 */
  defaultModel?: string;
  controlledTab?: InspectorTab;
  onTabChange?: (tab: InspectorTab) => void;
  hideTopHeader?: boolean;
};

type InspectorTab = "logs" | "workflow" | "tools";

export const InspectorPanel = ({
  config,
  selectedAgent,
  onSelectAgent,
  liveLogs = [],
  agentOutputs = {},
  runStatus = "idle",
  finalReport = null,
  onOpenReport,
  defaultModel,
  controlledTab,
  onTabChange,
  hideTopHeader = false,
}: Props) => {
  const [internalTab, setInternalTab] = useState<InspectorTab>("workflow");
  const activeTab = controlledTab ?? internalTab;
  const setActiveTab = (tab: InspectorTab) => {
    setInternalTab(tab);
    onTabChange?.(tab);
  };
  const [logFilter, setLogFilter] = useState<"all" | "agent">("all");
  const [expandOutput, setExpandOutput] = useState(false);
  const logsEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (activeTab === "logs" && liveLogs.length > 0) {
      logsEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [liveLogs.length, activeTab]);

  useEffect(() => {
    setExpandOutput(false);
  }, [selectedAgent?.agent_id]);

  // 모의 실시간 로그 데이터 생성 (선택된 에이전트 기준)
  const getLogsForAgent = (agent: WorkspaceAgent) => {
    const now = new Date();
    const timeStr = now.toLocaleTimeString();

    return [
      {
        time: timeStr,
        level: "THOUGHT",
        color: "text-cyan-400",
        text: `[Prompt Reasoner] 현재 컨텍스트 분석: "${agent.status_message || "대기 상태"}"`,
      },
      {
        time: timeStr,
        level: "TOOL",
        color: "text-amber-400",
        text: `[MCP Dispatcher] 바인딩된 도구 활성화: [${agent.mcp_tools?.join(", ") || "none"}]`,
      },
      {
        time: timeStr,
        level: "INFO",
        color: "text-emerald-400",
        text: `[Hermes Core] ${agent.log_detail || "파이프라인 이벤트 수신 중..."}`,
      },
      {
        time: timeStr,
        level: "STATUS",
        color: "text-purple-400",
        text: `[Station Link] 위치 동기화: 스테이션 "${agent.station || "자율 배회"}" @ [${agent.coords.join(", ")}]`,
      },
    ];
  };

  const stateBadgeMap: Record<AgentState, { label: string; color: string; bg: string; border: string; pulse?: boolean }> = {
    IDLE: { label: "대기", color: "#cbd5e1", bg: "rgba(30, 41, 59, 0.8)", border: "rgba(148, 163, 184, 0.25)" },
    THINKING: { label: "추론 중", color: "#38bdf8", bg: "rgba(8, 47, 73, 0.85)", border: "rgba(56, 189, 248, 0.45)", pulse: true },
    TOOL_CALL: { label: "도구 호출", color: "#fbbf24", bg: "rgba(69, 26, 3, 0.85)", border: "rgba(251, 191, 36, 0.45)", pulse: true },
    WORKING: { label: "작업 수행", color: "#34d399", bg: "rgba(6, 78, 59, 0.85)", border: "rgba(52, 211, 153, 0.45)", pulse: true },
    DONE: { label: "완료", color: "#a78bfa", bg: "rgba(46, 16, 101, 0.85)", border: "rgba(167, 139, 250, 0.45)" },
    ERROR: { label: "오류", color: "#f87171", bg: "rgba(69, 10, 10, 0.85)", border: "rgba(248, 113, 113, 0.45)" },
  };

  const logLevelStyleMap: Record<AgentLogEntry["level"], { label: string; color: string }> = {
    thought: { label: "THOUGHT", color: "#38bdf8" },
    tool: { label: "TOOL", color: "#fbbf24" },
    info: { label: "INFO", color: "#34d399" },
    warn: { label: "WARN", color: "#fb923c" },
    error: { label: "ERROR", color: "#f87171" },
  };

  const filteredLiveLogs =
    logFilter === "agent" && selectedAgent
      ? liveLogs.filter((l) => l.agent_id === selectedAgent.agent_id || l.agent_id === "orchestrator")
      : liveLogs;

  const selectedAgentOutput = selectedAgent ? agentOutputs[selectedAgent.agent_id] : undefined;

  return (
    <div className="flex flex-col h-full bg-slate-950/75 backdrop-blur-xl border-l border-white/[0.08] text-white/90 select-none overflow-hidden">
      {/* 1. 상단 인스펙터 헤더 (상단 바 통합 시 생략) */}
      {!hideTopHeader && (
      <div className="p-[14px] bg-white/[0.02] border-b border-white/[0.08] flex flex-col gap-[10px] shrink-0">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-[8px]">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-sky-400">
              <circle cx="12" cy="12" r="3" />
              <path d="M12 2v3m0 14v3M2 12h3m14 0h3" />
            </svg>
            <span className="font-semibold text-[12px] tracking-wider text-slate-200">AGENT INSPECTOR</span>
          </div>

          <span className="text-[10px] font-mono px-[7px] py-[2px] rounded-md bg-white/[0.04] text-slate-400 border border-white/[0.08]">
            {config.workspace_id.toUpperCase()}
          </span>
        </div>

        {/* 에이전트 선택 여부에 따른 프로필 카드 */}
        {selectedAgent ? (
          <div className="flex items-center justify-between p-[10px] rounded-[12px] bg-white/[0.03] border border-white/[0.08] backdrop-blur-md">
            <div className="flex items-center gap-[10px] min-w-0">
              <div
                className={`w-[34px] h-[34px] rounded-[10px] flex items-center justify-center border shrink-0 ${
                  selectedAgent.isLeader
                    ? "border-sky-400/50 bg-sky-500/15"
                    : "border-white/15 bg-white/[0.04]"
                }`}
                style={{ color: selectedAgent.color || "#38bdf8" }}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="4" y="4" width="16" height="16" rx="3" />
                  <rect x="9" y="9" width="6" height="6" />
                </svg>
              </div>

              <div className="flex flex-col min-w-0">
                <div className="flex items-center gap-[6px]">
                  <span className="font-bold text-[13px] text-white truncate">
                    {selectedAgent.name}
                  </span>
                  {selectedAgent.isLeader && (
                    <span className="text-[9px] font-bold px-[5px] py-[1px] rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 font-mono">
                      LEADER
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-[6px] text-[11px] text-white/50 truncate">
                  <span>{selectedAgent.role}</span>
                  {(() => {
                    const zone = config.zones?.find((z) => z.id === selectedAgent.zoneId);
                    return zone ? (
                      <span className="text-[10px] text-white/40 font-mono">
                        • {zone.shortName}
                      </span>
                    ) : null;
                  })()}
                </div>
                {(() => {
                  const lv = resolveLoadoutView(selectedAgent, defaultModel);
                  return (
                    <div className="flex items-center gap-[6px] mt-[4px] flex-wrap">
                      <span
                        className="text-[9px] font-bold px-[6px] py-[1px] rounded-[6px] border font-mono"
                        style={{
                          color: "#c4b5fd",
                          backgroundColor: "rgba(139, 92, 246, 0.16)",
                          borderColor: "rgba(167, 139, 250, 0.35)",
                        }}
                        title={`허용 도구: ${lv.allowedTools.length ? lv.allowedTools.join(", ") : "없음"}`}
                      >
                        {lv.packLabel}
                      </span>
                      <span className="text-[10px] font-mono text-slate-300 truncate max-w-[165px]" title="모델">
                        {lv.model || "엔진 직결"}
                      </span>
                    </div>
                  );
                })()}
              </div>
            </div>

            <div className="flex flex-col items-end gap-[4px] shrink-0">
              {(() => {
                const b = stateBadgeMap[selectedAgent.state] || stateBadgeMap.IDLE;
                return (
                  <span
                    className="text-[10px] font-bold px-[8px] py-[2px] rounded-[9999px] flex items-center gap-[5px] border"
                    style={{
                      color: b.color,
                      backgroundColor: b.bg,
                      borderColor: b.border,
                    }}
                  >
                    <span
                      className={`w-[5px] h-[5px] rounded-full ${b.pulse ? "animate-pulse" : ""}`}
                      style={{ backgroundColor: b.color }}
                    />
                    {b.label}
                  </span>
                );
              })()}
              <span className="text-[9.5px] font-mono text-slate-400">
                {selectedAgent.station || "IDLE"}
              </span>
            </div>
          </div>
        ) : (
          <div className="p-[10px] rounded-[10px] bg-white/[0.02] border border-dashed border-white/15 text-center text-[11px] text-white/40">
            미니미를 클릭하거나 아래 목록에서 에이전트를 선택하세요.
          </div>
        )}

        {/* 에이전트 빠른 전환 칩 목록 */}
        <div className="flex items-center gap-[6px] overflow-x-auto pb-[2px] scrollbar-none">
          {config.agents.map((ag) => {
            const isSelected = selectedAgent?.agent_id === ag.agent_id;
            return (
              <button
                key={ag.agent_id}
                onClick={() => onSelectAgent(ag.agent_id)}
                className={`px-[8px] py-[3px] rounded-[6px] text-[10px] font-medium flex items-center gap-[4px] shrink-0 transition-all ${
                  isSelected
                    ? "bg-[#FF617F]/20 text-[#FF8DA1] border border-[#FF617F]/50 shadow-sm"
                    : ag.isLeader
                    ? "bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 border border-amber-500/30"
                    : "bg-white/5 text-white/60 hover:text-white hover:bg-white/10 border border-white/5"
                }`}
              >
                <span className="w-[5px] h-[5px] rounded-full shrink-0" style={{ backgroundColor: ag.color || "#38bdf8" }} />
                <span>{ag.name.split(" ")[0]}</span>
              </button>
            );
          })}
        </div>
      </div>
      )}

      {/* 2. 탭 네비게이션 (상단 바 통합 시 생략) */}
      {!hideTopHeader && (
      <div className="flex items-center border-b border-white/[0.08] bg-white/[0.02] px-[12px] shrink-0">
        <button
          onClick={() => setActiveTab("logs")}
          className={`py-[8px] px-[12px] text-[11px] font-semibold border-b-2 transition-all flex items-center gap-[5px] ${
            activeTab === "logs"
              ? "border-sky-400 text-white"
              : "border-transparent text-slate-400 hover:text-slate-200"
          }`}
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="4 17 10 11 4 5" /><line x1="12" y1="19" x2="20" y2="19" />
          </svg>
          로그
        </button>
        <button
          onClick={() => setActiveTab("workflow")}
          className={`py-[8px] px-[12px] text-[11px] font-semibold border-b-2 transition-all flex items-center gap-[5px] ${
            activeTab === "workflow"
              ? "border-sky-400 text-white"
              : "border-transparent text-slate-400 hover:text-slate-200"
          }`}
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="6" cy="6" r="2.5" /><circle cx="18" cy="12" r="2.5" /><circle cx="6" cy="18" r="2.5" />
            <path d="M8.5 7l7 4M8.5 17l7-4" />
          </svg>
          워크플로
        </button>
        <button
          onClick={() => setActiveTab("tools")}
          className={`py-[8px] px-[12px] text-[11px] font-semibold border-b-2 transition-all flex items-center gap-[5px] ${
            activeTab === "tools"
              ? "border-sky-400 text-white"
              : "border-transparent text-slate-400 hover:text-slate-200"
          }`}
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="4" y="4" width="16" height="16" rx="2" /><path d="M9 9h6v6H9z" />
          </svg>
          모델·도구
        </button>
      </div>
      )}

      {/* 2.5. 인스펙터 최상단 통합 탭 버튼 (워크플로 · 모델·도구 · 로그) */}
      {hideTopHeader && (
        <div className="flex items-center gap-[6px] px-[12px] py-[10px] border-b border-white/[0.08] bg-white/[0.02] shrink-0">
          {(
            [
              { id: "workflow" as const, label: "워크플로" },
              { id: "tools" as const, label: "모델·도구" },
              { id: "logs" as const, label: "로그" },
            ]
          ).map((t) => {
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className="flex-1 h-[30px] rounded-[8px] text-[11.5px] font-semibold border transition-all"
                style={
                  active
                    ? {
                        backgroundColor: "var(--zena-pink-bg, rgba(16, 185, 129, 0.14))",
                        borderColor: "var(--zena-pink-border, rgba(52, 211, 153, 0.5))",
                        color: "var(--zena-pink-sub, #a7f3d0)",
                        boxShadow: "0 0 10px var(--zena-pink-glow, rgba(16, 185, 129, 0.18))",
                      }
                    : {
                        backgroundColor: "rgba(255, 255, 255, 0.03)",
                        borderColor: "rgba(255, 255, 255, 0.08)",
                        color: "#94a3b8",
                      }
                }
              >
                {t.label}
              </button>
            );
          })}
        </div>
      )}

      {/* 3. 탭별 컨텐츠 뷰 */}
      <div className="flex-1 overflow-y-auto p-[14px]">
        {/* TAB 1: 실시간 추론 로그 */}
        {activeTab === "logs" && (
          <div className="flex flex-col gap-[10px]">
            <div className="text-[11px] text-white/50 flex items-center justify-between gap-[6px] pb-[4px] flex-wrap">
              <div className="flex items-center gap-[6px]">
                <span>실시간 실행 스트림</span>
                {liveLogs.length > 0 && (
                  <div className="flex items-center rounded-[6px] bg-white/5 border border-white/10 p-[2px]">
                    <button
                      type="button"
                      onClick={() => setLogFilter("all")}
                      className="px-[6px] py-[2px] rounded-[4px] text-[10px] font-bold transition-colors"
                      style={
                        logFilter === "all"
                          ? { backgroundColor: "rgba(255, 97, 127, 0.25)", color: "#fda4af" }
                          : { color: "rgba(255,255,255,0.55)" }
                      }
                    >
                      전체 팀 ({liveLogs.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setLogFilter("agent")}
                      className="px-[6px] py-[2px] rounded-[4px] text-[10px] font-bold transition-colors"
                      style={
                        logFilter === "agent"
                          ? { backgroundColor: "rgba(255, 97, 127, 0.25)", color: "#fda4af" }
                          : { color: "rgba(255,255,255,0.55)" }
                      }
                    >
                      선택 에이전트
                    </button>
                  </div>
                )}
              </div>

              <span
                className="font-mono text-[10px]"
                style={{
                  color:
                    runStatus === "running"
                      ? "#34d399"
                      : runStatus === "error"
                      ? "#f87171"
                      : runStatus === "completed"
                      ? "#a78bfa"
                      : "#94a3b8",
                }}
              >
                ●{" "}
                {runStatus === "running"
                  ? "SSE LIVE"
                  : runStatus === "completed"
                  ? "COMPLETED"
                  : runStatus === "error"
                  ? "ERROR"
                  : runStatus === "aborted"
                  ? "ABORTED"
                  : "STANDBY"}
              </span>
            </div>

            {finalReport && onOpenReport && (
              <button
                type="button"
                onClick={onOpenReport}
                className="w-full py-[8px] px-[12px] rounded-[8px] border text-[11px] font-bold flex items-center justify-between transition-all hover:opacity-90"
                style={{
                  backgroundColor: "rgba(139, 92, 246, 0.16)",
                  borderColor: "rgba(167, 139, 250, 0.45)",
                  color: "#ddd6fe",
                }}
              >
                <span>최종 리포트 준비 완료</span>
                <span className="font-mono text-[10px]">캔버스로 열기 →</span>
              </button>
            )}

            <div className="bg-[#0b0b12] rounded-[10px] p-[12px] border border-white/10 font-mono text-[11px] flex flex-col gap-[8px] shadow-inner max-h-[300px] overflow-y-auto">
              {filteredLiveLogs.length > 0 ? (
                <>
                  {filteredLiveLogs.map((entry, idx) => {
                    const lv = logLevelStyleMap[entry.level] || logLevelStyleMap.info;
                    const t = new Date(entry.timestamp).toLocaleTimeString();
                    const isLatest = idx === filteredLiveLogs.length - 1;
                    return (
                      <div
                        key={entry.id}
                        className={`flex flex-col gap-[2px] leading-relaxed ${
                          isLatest
                            ? "p-[8px] rounded-[8px] border"
                            : "border-b border-white/5 pb-[6px] last:border-b-0"
                        }`}
                        style={
                          isLatest
                            ? {
                                backgroundColor: "var(--zena-pink-bg, rgba(16, 185, 129, 0.12))",
                                borderColor: "var(--zena-pink-border, rgba(52, 211, 153, 0.5))",
                                boxShadow: "0 0 10px var(--zena-pink-glow, rgba(16, 185, 129, 0.16))",
                              }
                            : undefined
                        }
                      >
                        <div className="flex items-center justify-between gap-[6px] text-[10px] text-white/40">
                          <div className="flex items-center gap-[6px] min-w-0">
                            <span>[{t}]</span>
                            <span className="font-bold" style={{ color: lv.color }}>
                              {lv.label}
                            </span>
                            <span className="text-white/75 truncate">{entry.agent_name}</span>
                          </div>
                        </div>
                        <div className="text-white/85 break-words pl-[8px] border-l-2 border-white/15">
                          {entry.message}
                        </div>
                        {entry.detail && (
                          <div className="text-[10px] text-white/45 break-words pl-[8px] border-l-2 border-white/10">
                            {entry.detail}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  <div ref={logsEndRef} />
                </>
              ) : selectedAgent ? (
                getLogsForAgent(selectedAgent).map((log, idx, arr) => {
                  const isLatest = idx === arr.length - 1;
                  return (
                    <div
                      key={idx}
                      className={`flex flex-col gap-[2px] leading-relaxed ${
                        isLatest
                          ? "p-[8px] rounded-[8px] border"
                          : "border-b border-white/5 pb-[6px] last:border-b-0"
                      }`}
                      style={
                        isLatest
                          ? {
                              backgroundColor: "var(--zena-pink-bg, rgba(16, 185, 129, 0.12))",
                              borderColor: "var(--zena-pink-border, rgba(52, 211, 153, 0.5))",
                              boxShadow: "0 0 10px var(--zena-pink-glow, rgba(16, 185, 129, 0.16))",
                            }
                          : undefined
                      }
                    >
                      <div className="flex items-center gap-[6px] text-[10px] text-white/40">
                        <span>[{log.time}]</span>
                        <span className={`font-bold ${log.color}`}>{log.level}</span>
                      </div>
                      <div className="text-white/85 break-all pl-[8px] border-l-2 border-white/15">
                        {log.text}
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="text-white/40 py-[20px] text-center">
                  상단 미션 입력창에서 팀을 실행하거나 에이전트를 선택하세요.
                </div>
              )}
            </div>

            {selectedAgent && selectedAgentOutput && (
              <div
                className="p-[10px] rounded-[8px] border flex flex-col gap-[6px]"
                style={{
                  backgroundColor: "rgba(16, 185, 129, 0.08)",
                  borderColor: "rgba(52, 211, 153, 0.3)",
                }}
              >
                <div className="flex items-center justify-between gap-[6px]">
                  <span className="text-[11px] font-bold" style={{ color: "#6ee7b7" }}>
                    {selectedAgentOutput.agent_name} 산출물 ({(selectedAgentOutput.durationMs / 1000).toFixed(1)}s)
                  </span>
                  <button
                    type="button"
                    onClick={() => setExpandOutput((v) => !v)}
                    className="text-[10px] font-mono px-[6px] py-[2px] rounded-[4px] bg-white/10 text-white/80 hover:text-white"
                  >
                    {expandOutput ? "접기" : "전체 보기"}
                  </button>
                </div>
                <div
                  className={`text-[11px] text-white/85 whitespace-pre-wrap break-words leading-relaxed font-sans ${
                    expandOutput ? "max-h-[320px] overflow-y-auto" : "max-h-[110px] overflow-hidden"
                  }`}
                >
                  {selectedAgentOutput.status === "error"
                    ? `오류: ${selectedAgentOutput.error}`
                    : selectedAgentOutput.output}
                </div>
              </div>
            )}

            {selectedAgent && (
              <div className="p-[10px] bg-white/[0.02] rounded-[8px] border border-white/5 flex flex-col gap-[4px]">
                <span className="text-[10px] font-bold text-white/60">현재 말풍선 상태</span>
                <span className="text-[12px] text-slate-200 font-medium">
                  {selectedAgent.status_message}
                </span>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: 워크플로 트리 */}
        {activeTab === "workflow" && (
          <div className="flex flex-col gap-[12px]">
            <div className="flex flex-col relative pl-[16px] border-l-2 border-[#856292]/40 gap-[14px]">
              {config.workflow_nodes?.map((node, i) => {
                const assignedAgent = config.agents.find((a) => a.agent_id === node.agent_id);
                const isCurrentAgent = selectedAgent?.agent_id === node.agent_id;

                const nodeDotColor =
                  node.status === "completed"
                    ? "#34d399"
                    : node.status === "running"
                    ? "#38bdf8"
                    : node.status === "error"
                    ? "#f87171"
                    : "#64748b";

                const nodeBadgeStyle =
                  node.status === "completed"
                    ? { backgroundColor: "rgba(16, 185, 129, 0.2)", color: "#6ee7b7" }
                    : node.status === "running"
                    ? { backgroundColor: "rgba(56, 189, 248, 0.2)", color: "#7dd3fc" }
                    : node.status === "error"
                    ? { backgroundColor: "rgba(239, 68, 68, 0.2)", color: "#fca5a5" }
                    : { backgroundColor: "rgba(255, 255, 255, 0.06)", color: "rgba(255, 255, 255, 0.45)" };

                return (
                  <div
                    key={node.id}
                    onClick={() => onSelectAgent(node.agent_id)}
                    className={`relative p-[10px] rounded-[10px] border cursor-pointer transition-all flex flex-col gap-[4px] ${
                      isCurrentAgent ? "shadow-sm" : "bg-white/[0.02] border-white/10 hover:bg-white/[0.06]"
                    }`}
                    style={
                      isCurrentAgent
                        ? {
                            backgroundColor: "var(--zena-pink-bg, rgba(16, 185, 129, 0.1))",
                            borderColor: "var(--zena-pink-border, rgba(52, 211, 153, 0.5))",
                            boxShadow: "0 0 12px var(--zena-pink-glow, rgba(16, 185, 129, 0.15))",
                          }
                        : undefined
                    }
                  >
                    {/* 파이프라인 노드 불릿 */}
                    <span
                      className="absolute -left-[23px] top-[14px] w-[12px] h-[12px] rounded-full bg-[#0b1120] border-2 flex items-center justify-center"
                      style={{ borderColor: isCurrentAgent ? "var(--zena-pink, #34d399)" : "rgba(148,163,184,0.35)" }}
                    />

                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-[6px]">
                        <span className="w-[7px] h-[7px] rounded-full shrink-0" style={{ backgroundColor: nodeDotColor }} />
                        <span className="font-semibold text-[12px] text-slate-100">
                          {i + 1}. {node.label}
                        </span>
                      </div>
                      <span
                        className={`text-[9px] font-mono px-[5px] py-[1px] rounded-[4px] ${
                          node.status === "running" ? "animate-pulse" : ""
                        }`}
                        style={nodeBadgeStyle}
                      >
                        {node.status.toUpperCase()}
                      </span>
                    </div>

                    <div className="text-[11px] text-white/60">
                      {node.description}
                    </div>

                    <div className="text-[10px] text-white/40 font-mono mt-[2px] flex items-center gap-[4px] flex-wrap">
                      <span>담당:</span>
                      <span className="text-white/80 font-bold">{assignedAgent?.name.split(" (")[0]}</span>
                      {assignedAgent &&
                        (() => {
                          const lv = resolveLoadoutView(assignedAgent, defaultModel);
                          return (
                            <span className="text-slate-400">
                              · {lv.model || "엔진 직결"} · {lv.packLabel}
                            </span>
                          );
                        })()}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 3: 모델 · 도구 */}
        {activeTab === "tools" && (
          <div className="flex flex-col gap-[12px]">
            {/* 워크룸 전체 에이전트 LLM 모델 매핑 */}
            <div className="p-[10px] rounded-[10px] bg-white/[0.03] border border-white/[0.08] flex flex-col gap-[6px]">
              <div className="text-[10px] font-mono text-slate-400">WORKROOM LLM MODELS</div>
              <div className="flex flex-col gap-[5px]">
                {config.agents.map((ag) => {
                  const agLv = resolveLoadoutView(ag, defaultModel);
                  const isSel = selectedAgent?.agent_id === ag.agent_id;
                  return (
                    <button
                      key={ag.agent_id}
                      type="button"
                      onClick={() => onSelectAgent(ag.agent_id)}
                      className={`flex items-center justify-between gap-2 px-[8px] py-[6px] rounded-[8px] text-left border transition-all ${
                        isSel ? "" : "bg-white/[0.02] border-white/[0.06] hover:bg-white/[0.05]"
                      }`}
                      style={
                        isSel
                          ? {
                              backgroundColor: "var(--zena-pink-bg, rgba(16, 185, 129, 0.14))",
                              borderColor: "var(--zena-pink-border, rgba(52, 211, 153, 0.5))",
                              boxShadow: "0 0 10px var(--zena-pink-glow, rgba(16, 185, 129, 0.16))",
                            }
                          : undefined
                      }
                    >
                      <span className="flex items-center gap-[6px] min-w-0">
                        <span className="w-[6px] h-[6px] rounded-full shrink-0" style={{ backgroundColor: ag.color || "#38bdf8" }} />
                        <span
                          className="text-[11px] font-semibold truncate"
                          style={{ color: isSel ? "var(--zena-pink-sub, #a7f3d0)" : "#f1f5f9" }}
                        >
                          {ag.name}
                        </span>
                      </span>
                      <span
                        className="text-[10.5px] font-mono truncate max-w-[175px]"
                        style={{ color: isSel ? "var(--zena-pink-sub, #a7f3d0)" : "#7dd3fc" }}
                      >
                        {agLv.model || "엔진 직결"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {!selectedAgent ? (
              <div className="text-[11px] text-white/50">에이전트를 선택하면 허용 도구가 표시됩니다.</div>
            ) : (
              (() => {
                const lv = resolveLoadoutView(selectedAgent, defaultModel);
                const dataTools = selectedAgent.dataTools || [];
                const card = "p-[10px] rounded-[10px] bg-white/[0.03] border border-white/[0.08] flex flex-col gap-[6px]";
                return (
                  <>
                    <div className={card}>
                      <div className="text-[10px] font-mono text-slate-400">SELECTED MODEL · {selectedAgent.name}</div>
                      <div className="text-[12px] font-mono font-semibold text-sky-300">{lv.model || "엔진 직결"}</div>
                    </div>

                    <div className={card}>
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-mono text-white/40">도구팩 (Hermes가 허용하는 도구)</span>
                        <span className="text-[10px] font-mono text-white/70">{lv.packLabel}</span>
                      </div>
                      {lv.allowedTools.length ? (
                        <div className="flex flex-wrap gap-[4px]">
                          {lv.allowedTools.map((t) => (
                            <span key={t} className="text-[10px] font-mono px-[6px] py-[1px] rounded bg-amber-500/10 text-amber-300 border border-amber-500/30">
                              {t}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <div className="text-[10px] text-white/50">허용된 Hermes 도구 없음</div>
                      )}
                      {!selectedAgent.toolPack && lv.packLabel === "자동 배정" && (
                        <div className="text-[10px] text-amber-300/80">
                          도구팩 미지정: 실행 시 zena/zena-fast로 자동 배정되어 위 도구가 모두 열립니다.
                        </div>
                      )}
                    </div>

                    <div className={card}>
                      <div className="text-[10px] font-mono text-white/40">데이터 도구 (앱이 직접 조회해 프롬프트에 넣음)</div>
                      {dataTools.length ? (
                        dataTools.map((id) => {
                          const t = getDataTool(id);
                          return (
                            <div key={id} className="flex flex-col">
                              <span className="text-[11px] font-semibold text-sky-300">
                                {t?.label || id}
                              </span>
                              <span className="text-[10px] text-white/40">{t?.description || id}</span>
                            </div>
                          );
                        })
                      ) : (
                        <div className="text-[10px] text-white/50">없음</div>
                      )}
                    </div>
                  </>
                );
              })()
            )}
          </div>
        )}
      </div>

      {/* 4. 하단 상태 바 */}
      <div className="p-[10px] bg-[#0e0e16] border-t border-white/10 flex items-center justify-between text-[10px] font-mono text-white/50 shrink-0">
        <span>HERMES TEAM ORCHESTRATOR</span>
        <span
          style={{
            color:
              runStatus === "running"
                ? "#34d399"
                : runStatus === "completed"
                ? "#a78bfa"
                : runStatus === "error"
                ? "#f87171"
                : "#94a3b8",
          }}
        >
          ●{" "}
          {runStatus === "running"
            ? "RUNNING (SSE LIVE)"
            : runStatus === "completed"
            ? "COMPLETED"
            : runStatus === "error"
            ? "ERROR"
            : runStatus === "aborted"
            ? "ABORTED"
            : "READY"}
        </span>
      </div>
    </div>
  );
};
