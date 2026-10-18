import React, { useState } from "react";
import { WorkspaceConfig, WorkspaceAgent, AgentState, WorkflowNode } from "@/types/workspace";

type Props = {
  config: WorkspaceConfig;
  selectedAgent: WorkspaceAgent | null;
  onSelectAgent: (agentId: string) => void;
  width?: number;
  height?: number;
  layoutOrientation?: "horizontal" | "vertical";
};

type InspectorTab = "logs" | "workflow" | "tools";

export const InspectorPanel = ({
  config,
  selectedAgent,
  onSelectAgent,
  layoutOrientation = "horizontal",
}: Props) => {
  const [activeTab, setActiveTab] = useState<InspectorTab>("logs");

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

  const stateBadgeMap: Record<AgentState, { label: string; bg: string; text: string; dot: string }> = {
    IDLE: { label: "대기 (IDLE)", bg: "bg-slate-800/80", text: "text-slate-300", dot: "bg-slate-400" },
    THINKING: { label: "추론 중 (THINKING)", bg: "bg-cyan-950/80 border border-cyan-500/40", text: "text-cyan-300", dot: "bg-cyan-400 animate-pulse" },
    TOOL_CALL: { label: "도구 호출 (TOOL_CALL)", bg: "bg-amber-950/80 border border-amber-500/40", text: "text-amber-300", dot: "bg-amber-400 animate-ping" },
    WORKING: { label: "작업 수행 (WORKING)", bg: "bg-emerald-950/80 border border-emerald-500/40", text: "text-emerald-300", dot: "bg-emerald-400 animate-pulse" },
    DONE: { label: "완료 (DONE)", bg: "bg-purple-950/80 border border-purple-500/40", text: "text-purple-300", dot: "bg-purple-400" },
    ERROR: { label: "오류 (ERROR)", bg: "bg-red-950/80 border border-red-500/40", text: "text-red-300", dot: "bg-red-400" },
  };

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
              </div>
            </div>

            <div className="flex flex-col items-end gap-[4px] shrink-0">
              {(() => {
                const b = stateBadgeMap[selectedAgent.state] || stateBadgeMap.IDLE;
                return (
                  <span className={`text-[10px] font-bold px-[8px] py-[2px] rounded-full flex items-center gap-[5px] ${b.bg} ${b.text}`}>
                    <span className={`w-[5px] h-[5px] rounded-full ${b.dot}`} />
                    {b.label.split(" ")[0]}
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
            <div className="text-[11px] text-white/40 flex items-center justify-between pb-[4px]">
              <span>실시간 터미널 스트림</span>
              <span className="font-mono text-[10px] text-emerald-400">● LIVE BUFFER</span>
            </div>

            <div className="bg-[#0b0b12] rounded-[10px] p-[12px] border border-white/10 font-mono text-[11px] flex flex-col gap-[8px] shadow-inner">
              {selectedAgent ? (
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
                  에이전트를 선택하면 실시간 로그가 출력됩니다.
                </div>
              )}
            </div>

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
                    : "⏳";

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
                      <span className={`text-[9px] font-mono px-[5px] py-[1px] rounded ${
                        node.status === "completed"
                          ? "bg-emerald-500/20 text-emerald-300"
                          : node.status === "running"
                          ? "bg-cyan-500/20 text-cyan-300 animate-pulse"
                          : "bg-white/5 text-white/40"
                      }`}>
                        {node.status.toUpperCase()}
                      </span>
                    </div>

                    <div className="text-[11px] text-white/60">
                      {node.description}
                    </div>

                    <div className="text-[10px] text-white/40 font-mono mt-[2px] flex items-center gap-[4px]">
                      <span>담당:</span>
                      <span className="text-white/80 font-bold">{assignedAgent?.name.split(" ")[0]}</span>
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
            <div className="text-[11px] text-white/50">
              {selectedAgent ? (
                <>
                  <span className="text-white font-bold">{selectedAgent.name}</span>에 바인딩된 MCP 도구 목록
                </>
              ) : (
                "에이전트를 선택하면 바인딩된 MCP 도구가 표시됩니다."
              )}
            </div>

            {selectedAgent?.mcp_tools && selectedAgent.mcp_tools.length > 0 ? (
              <div className="flex flex-col gap-[8px]">
                {selectedAgent.mcp_tools.map((toolName) => (
                  <div
                    key={toolName}
                    className="p-[10px] rounded-[8px] bg-white/[0.03] border border-white/10 flex flex-col gap-[4px] hover:border-white/20 transition-all"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[11px] font-bold text-amber-400 flex items-center gap-[5px]">
                        <span>🛠️</span> {toolName}
                      </span>
                      <span className="text-[9px] font-mono px-[5px] py-[1px] rounded bg-white/5 text-white/50">
                        CALLABLE
                      </span>
                    </div>
                    <div className="text-[10px] font-mono text-white/40">
                      Hermes Agent 권한: Execution & Streaming
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center text-white/30 text-[11px] py-[24px]">
                등록된 도구가 없습니다.
              </div>
            )}
          </div>
        )}
      </div>

      {/* 4. 하단 상태 바 */}
      <div className="p-[10px] bg-[#0e0e16] border-t border-white/10 flex items-center justify-between text-[10px] font-mono text-white/50 shrink-0">
        <span>HERMES AGENT RUNTIME: ACTIVE</span>
        <span className="text-emerald-400">● POLLING 0ms</span>
      </div>
    </div>
  );
};
