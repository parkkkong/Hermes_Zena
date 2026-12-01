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
    return { pack: undefined, profile: undefined, model: agent.assignedModel, allowedTools: [] as string[], packLabel: "⚙️ 파이프라인 직접 호출" };
  }
  const pack = getToolPack(agent.toolPack);
  const profile = agent.assignedProfile || agent.toolPack;
  const model = agent.assignedModel || agent.model || (defaultModel ? `${defaultModel} (선택 모델)` : undefined);
  const allowedTools = pack
    ? pack.tools
    : profile === "zena-fast"
    ? LEGACY_ROUTE_TOOLS["zena-fast"]
    : profile
    ? getToolPack(profile)?.tools || LEGACY_ROUTE_TOOLS.zena
    : LEGACY_ROUTE_TOOLS.zena;
  const packLabel = pack ? `${pack.icon} ${pack.label}` : profile ? `🚀 ${profile}` : "자동 배정";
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
}: Props) => {
  const [activeTab, setActiveTab] = useState<InspectorTab>("logs");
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
    <div className="flex flex-col h-full bg-[#12121c] border-l border-white/10 text-white/90 select-none overflow-hidden">
      {/* 1. 상단 인스펙터 헤더 */}
      <div className="p-[14px] bg-[#171724] border-b border-white/10 flex flex-col gap-[10px] shrink-0">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-[8px]">
            <span className="text-[14px]">🔍</span>
            <span className="font-bold text-[13px] tracking-wide text-white">AGENT INSPECTOR</span>
          </div>

          <span className="text-[10px] font-mono px-[6px] py-[2px] rounded bg-white/5 text-white/50 border border-white/10">
            {config.workspace_id.toUpperCase()}
          </span>
        </div>

        {/* 에이전트 선택 여부에 따른 프로필 카드 */}
        {selectedAgent ? (
          <div className="flex items-center justify-between p-[10px] rounded-[10px] bg-[#1d1d2e] border border-white/10">
            <div className="flex items-center gap-[10px] min-w-0">
              <div
                className={`w-[36px] h-[36px] rounded-[10px] flex items-center justify-center text-[20px] shadow-md border shrink-0 ${
                  selectedAgent.isLeader
                    ? "border-amber-400 bg-amber-500/20 shadow-[0_0_10px_rgba(245,158,11,0.3)]"
                    : "border-white/20"
                }`}
                style={{ backgroundColor: `${selectedAgent.color}25` }}
              >
                {selectedAgent.avatarIcon || "🤖"}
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
                      <span className="text-[9px] font-mono text-white/55 truncate max-w-[140px]" title="LLM">
                        🤖 {lv.model || "LLM 없음"}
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
              <span className="text-[9px] font-mono text-white/40">
                📍 {selectedAgent.station || "자율 순찰"}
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
                <span>{ag.avatarIcon}</span>
                <span>{ag.name.split(" ")[0]}</span>
                {ag.isLeader && <span className="text-[9px] text-amber-400">★</span>}
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. 탭 네비게이션 */}
      <div className="flex items-center border-b border-white/10 bg-[#141420] px-[12px] shrink-0">
        <button
          onClick={() => setActiveTab("logs")}
          className={`py-[8px] px-[12px] text-[11px] font-bold border-b-2 transition-all flex items-center gap-[5px] ${
            activeTab === "logs"
              ? "border-[#FF617F] text-white"
              : "border-transparent text-white/50 hover:text-white/80"
          }`}
        >
          <span>📜</span> 실시간 로그
        </button>
        <button
          onClick={() => setActiveTab("workflow")}
          className={`py-[8px] px-[12px] text-[11px] font-bold border-b-2 transition-all flex items-center gap-[5px] ${
            activeTab === "workflow"
              ? "border-[#FF617F] text-white"
              : "border-transparent text-white/50 hover:text-white/80"
          }`}
        >
          <span>🌳</span> 워크플로 트리
        </button>
        <button
          onClick={() => setActiveTab("tools")}
          className={`py-[8px] px-[12px] text-[11px] font-bold border-b-2 transition-all flex items-center gap-[5px] ${
            activeTab === "tools"
              ? "border-[#FF617F] text-white"
              : "border-transparent text-white/50 hover:text-white/80"
          }`}
        >
          <span>🛠️</span> MCP 도구
        </button>
      </div>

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
                <span>📄 최종 팀 종합 리포트 준비 완료</span>
                <span className="font-mono text-[10px]">캔버스로 열기 →</span>
              </button>
            )}

            <div className="bg-[#0b0b12] rounded-[10px] p-[12px] border border-white/10 font-mono text-[11px] flex flex-col gap-[8px] shadow-inner max-h-[300px] overflow-y-auto">
              {filteredLiveLogs.length > 0 ? (
                <>
                  {filteredLiveLogs.map((entry) => {
                    const lv = logLevelStyleMap[entry.level] || logLevelStyleMap.info;
                    const t = new Date(entry.timestamp).toLocaleTimeString();
                    return (
                      <div
                        key={entry.id}
                        className="flex flex-col gap-[2px] leading-relaxed border-b border-white/5 pb-[6px] last:border-b-0"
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
                getLogsForAgent(selectedAgent).map((log, idx) => (
                  <div key={idx} className="flex flex-col gap-[2px] leading-relaxed border-b border-white/5 pb-[6px] last:border-b-0">
                    <div className="flex items-center gap-[6px] text-[10px] text-white/40">
                      <span>[{log.time}]</span>
                      <span className={`font-bold ${log.color}`}>{log.level}</span>
                    </div>
                    <div className="text-white/85 break-all pl-[8px] border-l-2 border-white/15">
                      {log.text}
                    </div>
                  </div>
                ))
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
                    📝 {selectedAgentOutput.agent_name} 산출물 ({(selectedAgentOutput.durationMs / 1000).toFixed(1)}s)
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
                <span className="text-[12px] text-white font-medium">
                  💬 &ldquo;{selectedAgent.status_message}&rdquo;
                </span>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: Hermes 워크플로 트리 */}
        {activeTab === "workflow" && (
          <div className="flex flex-col gap-[14px]">
            <div className="text-[11px] text-white/50">
              현재 <span className="text-white font-bold">{config.title}</span>에서 실행 중인 Hermes 에이전트 파이프라인
            </div>

            <div className="flex flex-col relative pl-[16px] border-l-2 border-[#856292]/40 gap-[16px]">
              {config.workflow_nodes?.map((node, i) => {
                const assignedAgent = config.agents.find((a) => a.agent_id === node.agent_id);
                const isCurrentAgent = selectedAgent?.agent_id === node.agent_id;

                const nodeIcon =
                  node.status === "completed"
                    ? "✅"
                    : node.status === "running"
                    ? "🔄"
                    : node.status === "error"
                    ? "❌"
                    : "⏳";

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
                      isCurrentAgent
                        ? "bg-[#856292]/20 border-[#FF617F] shadow-sm"
                        : "bg-white/[0.02] border-white/10 hover:bg-white/[0.06]"
                    }`}
                  >
                    {/* 파이프라인 노드 불릿 */}
                    <span className="absolute -left-[23px] top-[14px] w-[12px] h-[12px] rounded-full bg-[#12121c] border-2 border-[#FF617F] flex items-center justify-center" />

                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-[6px]">
                        <span className="text-[12px]">{nodeIcon}</span>
                        <span className="font-bold text-[12px] text-white">
                          STEP {i + 1}: {node.label}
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
                            <span className="text-white/50">
                              · 🤖 {lv.model || "LLM 없음"} · {lv.packLabel}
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

        {/* TAB 3: MCP 도구 및 터미널 */}
        {activeTab === "tools" && (
          <div className="flex flex-col gap-[12px]">
            {!selectedAgent ? (
              <div className="text-[11px] text-white/50">에이전트를 선택하면 LLM과 허용 도구가 표시됩니다.</div>
            ) : (
              (() => {
                const lv = resolveLoadoutView(selectedAgent, defaultModel);
                const dataTools = selectedAgent.dataTools || [];
                const card = "p-[10px] rounded-[8px] bg-white/[0.03] border border-white/10 flex flex-col gap-[6px]";
                return (
                  <>
                    <div className={card}>
                      <div className="text-[10px] font-mono text-white/40">LLM</div>
                      <div className="text-[12px] font-mono font-bold text-violet-300">🤖 {lv.model || "사용 안 함"}</div>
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
                              <span className="text-[11px] font-bold text-sky-300">
                                {t?.icon || "📦"} {t?.label || id}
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
