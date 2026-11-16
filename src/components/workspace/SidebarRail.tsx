import React, { useState, useMemo } from "react";
import { WorkspaceTab, Artifact, McpServer, WorkstationWorkflow } from "@/types/workspace";

type SessionMeta = {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  message_count: number;
};

type Props = {
  currentTab: WorkspaceTab;
  onChangeTab: (tab: WorkspaceTab) => void;
  sessions: SessionMeta[];
  currentSessionId: string | null;
  onSelectSession: (id: string) => void;
  onPrefetchSession?: (id: string) => void;
  onNewChat: () => void;
  onDeleteSession: (id: string, e: React.MouseEvent) => void;
  models: Array<{ id: string; name: string; description?: string; root?: string }>;
  selectedModel: string;
  onSelectModel: (modelId: string) => void;
  workflows: WorkstationWorkflow[];
  onTriggerWorkflow: (id: string) => void;
  nodeStatus?: "online" | "offline";
  onViewLogs?: (wf: WorkstationWorkflow) => void;
  onCreateWorkflow?: (data: { name: string; description: string; dockerImage: string; vramUsage: string }) => void;
  mcpServers: McpServer[];
  onToggleMcpServer: (id: string) => void;
  artifacts: Artifact[];
  onSelectArtifact: (artifact: Artifact) => void;
  onRefreshArtifacts?: () => void;
  activeArtifactId?: string;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  panelWidth?: number;
  activeWorkspaceCategory?: import("@/types/workspace").WorkspaceCategory;
  onSelectWorkspaceCategory?: (cat: import("@/types/workspace").WorkspaceCategory) => void;
  onOpenBuilderModal?: () => void;
  onOpenSettings?: () => void;
  customWorkspaces?: import("@/types/workspace").WorkspaceConfig[];
};

export const SidebarRail = ({
  currentTab,
  onChangeTab,
  sessions,
  currentSessionId,
  onSelectSession,
  onPrefetchSession,
  onNewChat,
  onDeleteSession,
  models,
  selectedModel,
  onSelectModel,
  workflows,
  onTriggerWorkflow,
  nodeStatus = "offline",
  onViewLogs,
  onCreateWorkflow,
  mcpServers,
  onToggleMcpServer,
  artifacts,
  onSelectArtifact,
  onRefreshArtifacts,
  activeArtifactId,
  isCollapsed,
  onToggleCollapse,
  panelWidth = 320,
  activeWorkspaceCategory = "trading",
  onSelectWorkspaceCategory,
  onOpenBuilderModal,
  onOpenSettings,
  customWorkspaces = [],
}: Props) => {
  const [searchQuery, setSearchQuery] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [newWfName, setNewWfName] = useState("");
  const [newWfDesc, setNewWfDesc] = useState("");
  const [newWfImage, setNewWfImage] = useState("");
  const [newWfVram, setNewWfVram] = useState("~16GB");
  const [artifactCategory, setArtifactCategory] = useState<"all" | "video" | "image" | "audio" | "code">("all");

  // 세션 ID 기준 중복 방어
  const uniqueSessions = useMemo(() => {
    const seen = new Set<string>();
    return sessions.filter((s) => {
      if (!s || !s.id || seen.has(s.id)) return false;
      seen.add(s.id);
      return true;
    });
  }, [sessions]);

  const tabItems: Array<{ id: WorkspaceTab; label: string; icon: string; badge?: number | string }> = [
    { id: "chat", label: "대화 기록", icon: "💬", badge: uniqueSessions.length },
    { id: "models", label: "LLM 모델", icon: "🧠", badge: models.length },
    { id: "workflow", label: "5090 워크플로우", icon: "⚡", badge: workflows.filter(w => w.status === "running").length ? "RUN" : undefined },
    { id: "mcp", label: "MCP 서버", icon: "🔌", badge: `${mcpServers.filter(m => m.status === "connected").length}/${mcpServers.length}` },
    { id: "artifacts", label: "아티팩트 아카이브", icon: "📦", badge: artifacts.length },
    { id: "workspace", label: "워크스페이스", icon: "👾", badge: "ROOM" },
  ];

  return (
    <div className="flex h-full bg-[var(--dsh-panel-bg,#121218)] border-r border-[var(--dsh-border,rgba(255,255,255,0.1))] select-none backdrop-blur-xl transition-colors duration-200">
      {/* 1. 최좌측 네비게이션 레일 (아이콘 탭) */}
      <div className="w-[72px] flex flex-col items-center py-[20px] bg-[var(--dsh-panel-bg,#0E0E14)]/90 border-r border-[var(--dsh-border,rgba(255,255,255,0.1))] shrink-0 z-20 justify-between backdrop-blur-xl">
        <div className="flex flex-col items-center gap-[12px] w-full">
          {/* ZENA 아바타 얼굴 이미지 */}
          <div 
            onClick={onToggleCollapse}
            className="w-[48px] h-[48px] rounded-[14px] overflow-hidden flex items-center justify-center cursor-pointer hover:scale-105 transition-all mb-[16px] border shadow-lg"
            style={{
              borderColor: "var(--zena-pink, #ff5c8a)",
              backgroundColor: "var(--zena-pink-bg, rgba(255, 92, 138, 0.15))",
              boxShadow: "0 0 14px var(--zena-pink-glow, rgba(255,92,138,0.3))",
            }}
            title="제나(ZENA) 아바타"
          >
            <img 
              src="/zena-avatar.png" 
              alt="ZENA" 
              className="w-full h-full object-cover object-top"
            />
          </div>

          {/* 수직 탭 버튼 목록 */}
          {tabItems.map((tab) => {
            const isActive = currentTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => {
                  onChangeTab(tab.id);
                  if (isCollapsed) onToggleCollapse();
                }}
                className={`relative w-[54px] h-[54px] rounded-[14px] flex flex-col items-center justify-center transition-all ${
                  isActive
                    ? "text-white shadow-md"
                    : "text-white/60 hover:text-white hover:bg-white/10"
                }`}
                style={
                  isActive
                    ? {
                        backgroundColor: "var(--zena-pink-bg, rgba(255,92,138,0.15))",
                        borderColor: "var(--zena-pink, #ff5c8a)",
                        borderWidth: "1.5px",
                        borderStyle: "solid",
                        boxShadow: "0 0 14px var(--zena-pink-glow, rgba(255,92,138,0.3))",
                      }
                    : undefined
                }
                title={tab.label}
              >
                <span className="text-[20px] leading-none">{tab.icon}</span>
                <span className="text-[10px] mt-[4px] font-bold tracking-tight truncate max-w-[50px]">
                  {tab.label.split(" ")[0]}
                </span>

                {/* 뱃지 */}
                {tab.badge !== undefined && (
                  <span
                    className={`absolute -top-[2px] -right-[2px] px-[6px] py-[1px] text-[9px] font-bold rounded-full border border-[#0E0E14] ${
                      tab.badge === "RUN" 
                        ? "bg-emerald-500 text-black animate-pulse" 
                        : "text-white"
                    }`}
                    style={
                      tab.badge === "RUN"
                        ? undefined
                        : { backgroundColor: "var(--zena-pink, #ff5c8a)" }
                    }
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* 하단 유틸리티 (글로벌 설정 & 사이드바 토글) */}
        <div className="flex flex-col items-center gap-2 w-full">
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="w-[44px] h-[44px] rounded-[12px] flex items-center justify-center text-white/50 hover:text-white hover:bg-white/10 transition-all border border-white/5 shadow-sm"
              title="글로벌 OS 설정 (테마 컬러, 에이전트/사용자 명칭)"
            >
              <span className="text-[18px]">⚙️</span>
            </button>
          )}

          {/* 패널 접기/펼치기 토글 */}
          <button
            onClick={onToggleCollapse}
            className="w-[44px] h-[44px] rounded-[10px] flex items-center justify-center text-white/50 hover:text-white hover:bg-white/10 transition-colors"
            title={isCollapsed ? "사이드바 펼치기" : "사이드바 접기"}
          >
            {isCollapsed ? "➡️" : "⬅️"}
          </button>
        </div>
      </div>

      {/* 2. 서브 패널 컨텐츠 (선택된 탭 상세 내용) */}
      {!isCollapsed && (
        <div 
          style={{ width: `${panelWidth}px` }}
          className="flex flex-col h-full bg-[var(--dsh-panel-bg,#16161F)]/95 text-[var(--dsh-text-primary,#fff)] shrink-0 overflow-hidden border-r border-[var(--dsh-border,rgba(255,255,255,0.05))] transition-[width] duration-75 backdrop-blur-xl"
        >
          {/* TAB 1: 대화 기록 (시안 1_ZENA 메인 1:1) */}
          {currentTab === "chat" && (
            <div className="flex flex-col h-full bg-transparent">
              {/* 상단 툴바 & + 새 대화 버튼 */}
              <div className="p-4 border-b border-[var(--dsh-border,rgba(255,255,255,0.1))] flex flex-col bg-black/10">
                <div className="flex items-center justify-between">
                  <div className="text-[16px] font-bold text-white flex items-center gap-2">
                    <span>대화 기록</span>
                    <span 
                      className="font-mono text-[11px] px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-[#9a9ab0]"
                      style={{ borderRadius: "9999px" }}
                    >
                      {uniqueSessions.length}
                    </span>
                  </div>
                  <button
                    onClick={onNewChat}
                    className="h-[32px] px-3.5 rounded-full text-[12px] font-bold flex items-center gap-1.5 transition-all shadow-sm active:scale-95 cursor-pointer hover:brightness-110"
                    style={{
                      borderRadius: "9999px",
                      border: "1px solid var(--zena-pink, #ff5c8a)",
                      backgroundColor: "var(--zena-pink-bg, rgba(255,92,138,0.12))",
                      color: "var(--zena-pink-sub, #ffa3c0)",
                      boxShadow: "0 0 12px var(--zena-pink-glow, rgba(255,92,138,0.25))",
                    }}
                  >
                    <span className="text-[14px] leading-none">+</span>
                    <span>새 대화</span>
                  </button>
                </div>

                {/* 대화 검색창 */}
                <div className="mt-3.5 h-[38px] box-border rounded-xl bg-[#1a1a26] border border-[#2b2b3b] flex items-center px-3 gap-2.5">
                  <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="#8a8aa0" strokeWidth="1.6">
                    <circle cx="7" cy="7" r="5" />
                    <line x1="11" y1="11" x2="15" y2="15" />
                  </svg>
                  <input
                    type="text"
                    placeholder="대화 검색"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="flex-1 text-[13px] text-white placeholder-[#8a8aa0] bg-transparent border-none outline-none"
                  />
                </div>
              </div>

              {/* 일자별 대화 목록 컨테이너 (스크롤바 제거 및 워크룸 카드 형태) */}
              <div 
                className="flex-1 overflow-y-auto scroll-hidden p-[14px] flex flex-col gap-[10px]"
                style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
              >
                {uniqueSessions.length === 0 ? (
                  <div className="text-center text-[#9a9ab0] text-xs py-10">
                    저장된 대화 세션이 없습니다.
                  </div>
                ) : (
                  <>
                    <div className="text-[11px] text-[#9a9ab0] px-1 mb-[-2px] tracking-wider font-mono">
                      최근 대화
                    </div>
                    {uniqueSessions
                      .filter((s) => s.title.toLowerCase().includes(searchQuery.toLowerCase()))
                      .map((s) => {
                        const isCurrent = currentSessionId === s.id;
                        const formattedDate = s.updated_at 
                          ? new Date(s.updated_at).toLocaleDateString("ko-KR", { month: "numeric", day: "numeric" })
                          : "방금";
                        return (
                          <div
                            key={s.id}
                            onClick={() => onSelectSession(s.id)}
                            onMouseEnter={() => onPrefetchSession?.(s.id)}
                            className={`group p-[14px] rounded-[14px] border cursor-pointer transition-all active:scale-[0.99] flex flex-col gap-[6px] ${
                              isCurrent
                                ? "bg-white/[0.06] shadow-lg"
                                : "bg-[#181824] border-[#2b2b3b] hover:border-white/20 text-white/80"
                            }`}
                            style={{
                              borderColor: isCurrent ? "var(--zena-pink, #ff5c8a)" : undefined,
                              boxShadow: isCurrent ? "0 0 16px var(--zena-pink-glow, rgba(255,92,138,0.25))" : undefined,
                            }}
                          >
                            {/* 1행: 대화 제목 + 상태 배지 */}
                            <div className="flex items-center justify-between gap-2">
                              <b
                                className="text-[14px] font-bold truncate flex-1"
                                style={{ color: isCurrent ? "var(--zena-pink-sub, #ffa3c0)" : "#ececf4" }}
                              >
                                {s.title || "새로운 대화"}
                              </b>
                              <span
                                className={`text-[10px] font-mono px-2 py-0.5 rounded-full border shrink-0 ${
                                  isCurrent
                                    ? "bg-white/10 font-bold"
                                    : "text-white/40 border-white/10"
                                }`}
                                style={{
                                  borderRadius: "9999px",
                                  borderColor: isCurrent ? "var(--zena-pink, #ff5c8a)" : undefined,
                                  color: isCurrent ? "var(--zena-pink-sub, #ffa3c0)" : undefined,
                                }}
                              >
                                {isCurrent ? "선택됨" : "대기 중"}
                              </span>
                            </div>

                            {/* 2행: 메시지 통계 및 날짜 */}
                            <div className="flex items-center justify-between text-[11px] text-[#9a9ab0]">
                              <span>{s.message_count || 0}개 메시지 · {formattedDate}</span>
                            </div>

                            {/* 3행: 컬러 도트 인디케이터 & 호버 삭제 버튼 */}
                            <div className="flex items-center justify-between mt-[2px] pt-[2px]">
                              <div className="flex items-center gap-[5px]">
                                <i
                                  className="w-[8px] h-[8px] rounded-full inline-block shadow-sm"
                                  style={{ backgroundColor: "var(--zena-pink, #ff5c8a)" }}
                                />
                                <i className="w-[8px] h-[8px] rounded-full inline-block shadow-sm bg-[#7cc4ff]" />
                                <i className="w-[8px] h-[8px] rounded-full inline-block shadow-sm bg-[#ffd479]" />
                              </div>
                              <button
                                onClick={(e) => onDeleteSession(s.id, e)}
                                className="opacity-0 group-hover:opacity-100 p-1 hover:text-[#ff5c8a] rounded text-xs transition-opacity"
                                title="세션 삭제"
                              >
                                🗑️
                              </button>
                            </div>
                          </div>
                        );
                      })}
                  </>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: LLM 모델 */}
          {currentTab === "models" && (
            <div className="flex flex-col h-full">
              <div className="p-[16px] border-b border-white/10 bg-[#1B1B26]">
                <div className="font-bold text-[14px] text-white flex items-center gap-[6px]">
                  <span>🧠</span> 연결된 LLM 모델 ({models.length})
                </div>
                <div className="text-[11px] text-white/50 mt-[4px]">
                  Hermes / LM Studio에서 활성화된 모델을 원클릭으로 선택하세요.
                </div>
              </div>

              <div 
                className="flex-1 overflow-y-auto scroll-hidden p-[12px] flex flex-col gap-[10px]"
                style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
              >
                {models.map((m) => {
                  const isSelected = selectedModel === m.id;
                  return (
                    <div
                      key={m.id}
                      onClick={() => onSelectModel(m.id)}
                      className={`p-[14px] rounded-[14px] border cursor-pointer transition-all ${
                        isSelected
                          ? "shadow-md"
                          : "bg-[#181824] border-[#2b2b3b] hover:border-white/20 text-white/80"
                      }`}
                      style={
                        isSelected
                          ? {
                              backgroundColor: "var(--zena-pink-bg, rgba(255,92,138,0.12))",
                              borderColor: "var(--zena-pink, #ff5c8a)",
                              boxShadow: "0 0 16px var(--zena-pink-glow, rgba(255,92,138,0.25))",
                            }
                          : undefined
                      }
                    >
                      <div className="flex items-center justify-between">
                        <span 
                          className="font-bold text-[13px]"
                          style={{ color: isSelected ? "var(--zena-pink-sub, #ffa3c0)" : "#ffffff" }}
                        >
                          {m.name}
                        </span>
                        {isSelected ? (
                          <span 
                            className="px-[8px] py-[2px] text-[10px] font-bold rounded-full border shadow-sm"
                            style={{
                              backgroundColor: "var(--zena-pink, #ff5c8a)",
                              borderColor: "var(--zena-pink, #ff5c8a)",
                              color: "#1a0a12",
                            }}
                          >
                            활성
                          </span>
                        ) : (
                          <button className="px-[8px] py-[3px] bg-white/10 hover:bg-white/20 text-white/80 text-[11px] font-semibold rounded-[6px] transition-colors">
                            선택
                          </button>
                        )}
                      </div>
                      <div className="text-[11px] text-white/60 mt-[6px] leading-relaxed">
                        {m.description || "로컬 추론 최적화 모델"}
                      </div>
                      <div className="mt-[8px] pt-[6px] border-t border-white/5 flex items-center justify-between text-[10px] text-white/40 font-mono">
                        <span>ID: {m.id}</span>
                        <span>ONLINE 🟢</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 3: 5090 워크스테이션 도커 워크플로우 */}
          {currentTab === "workflow" && (
            <div className="flex flex-col h-full relative">
              <div className="p-[16px] border-b border-white/10 bg-[#1B1B26]">
                <div className="flex items-center justify-between">
                  <div className="font-bold text-[14px] text-white flex items-center gap-[6px]">
                    <span>⚡</span> 5090 워크스테이션
                  </div>
                  <div className="flex items-center gap-[6px]">
                    <span className={`px-[6px] py-[2px] border text-[9px] font-mono rounded flex items-center gap-[3px] ${
                      nodeStatus === "online"
                        ? "bg-emerald-500/20 text-emerald-400 border-emerald-500/30"
                        : "bg-amber-500/20 text-amber-400 border-amber-500/30"
                    }`}>
                      <span className={`w-[6px] h-[6px] rounded-full ${nodeStatus === "online" ? "bg-emerald-400 animate-ping" : "bg-amber-400"}`} />
                      {nodeStatus === "online" ? "5090 ONLINE" : "STANDALONE"}
                    </span>
                    <button
                      onClick={() => setIsModalOpen(true)}
                      className="px-[8px] py-[3px] bg-gradient-to-r from-emerald-600 to-teal-600 hover:opacity-90 text-white text-[10px] font-bold rounded-[6px] shadow-sm transition-all"
                    >
                      + 등록
                    </button>
                  </div>
                </div>
                <div className="text-[11px] text-white/50 mt-[4px]">
                  RTX 5090 32GB • Python Runner(B방식) 도커 작업 제어
                </div>
              </div>

              <div 
                className="flex-1 overflow-y-auto scroll-hidden p-[12px] flex flex-col gap-[12px]"
                style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
              >
                {workflows.map((wf) => (
                  <div
                    key={wf.id}
                    className="p-[14px] rounded-[12px] bg-white/[0.03] border border-white/10 hover:border-white/20 transition-all flex flex-col gap-[8px]"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[13px] text-white">{wf.name}</span>
                      <span className={`text-[10px] px-[8px] py-[2px] rounded-full font-bold ${
                        wf.status === "running"
                          ? "bg-amber-500/20 text-amber-400 animate-pulse border border-amber-500/30"
                          : wf.status === "completed"
                          ? "bg-emerald-500/20 text-emerald-400"
                          : "bg-white/10 text-white/50"
                      }`}>
                        {wf.status.toUpperCase()}
                      </span>
                    </div>
                    <div className="text-[11px] text-white/70 leading-relaxed">
                      {wf.description}
                    </div>

                    <div className="p-[8px] rounded-[8px] bg-black/40 text-[10px] font-mono text-white/60 flex flex-col gap-[2px]">
                      <div>🐳 Image: {wf.dockerImage}</div>
                      <div>🎯 GPU: {wf.targetGpu} {wf.vramUsage ? `(${wf.vramUsage})` : ""}</div>
                      {wf.containerId && <div>🏷️ CID: {wf.containerId}</div>}
                    </div>

                    <div className="flex items-center justify-between pt-[4px] border-t border-white/5">
                      <button
                        onClick={() => onViewLogs?.(wf)}
                        className="text-[10px] text-teal-400 hover:underline flex items-center gap-[3px]"
                        title="우측 캔버스에서 실시간 도커 실행 터미널 로그 보기"
                      >
                        <span>💻</span> 로그 뷰어
                      </button>
                      <button
                        onClick={() => onTriggerWorkflow(wf.id)}
                        disabled={wf.status === "running"}
                        className={`px-[12px] py-[6px] text-[11px] font-bold rounded-[8px] transition-all shadow-sm ${
                          wf.status === "running"
                            ? "bg-amber-600/50 text-white/50 cursor-not-allowed"
                            : "bg-gradient-to-r from-emerald-600 to-teal-600 hover:opacity-90 text-white active:scale-95"
                        }`}
                      >
                        {wf.status === "running" ? "실행 중..." : "🚀 컨테이너 론칭"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* 새 워크플로우 등록 모달 */}
              {isModalOpen && (
                <div className="absolute inset-0 bg-black/80 backdrop-blur-sm z-30 p-[16px] flex flex-col justify-center animate-fadeIn">
                  <div className="bg-[#1A1A24] border border-white/20 rounded-[14px] p-[16px] flex flex-col gap-[12px] shadow-2xl">
                    <div className="flex items-center justify-between border-b border-white/10 pb-[8px]">
                      <span className="font-bold text-[13px] text-white">⚡ 새 5090 도커 작업 등록</span>
                      <button onClick={() => setIsModalOpen(false)} className="text-white/40 hover:text-white text-[12px]">✕</button>
                    </div>

                    <div className="flex flex-col gap-[6px]">
                      <label className="text-[10px] text-white/60">작업 이름</label>
                      <input
                        type="text"
                        placeholder="예: XGBoost 고속 특징 추출기"
                        value={newWfName}
                        onChange={(e) => setNewWfName(e.target.value)}
                        className="px-[10px] py-[6px] bg-black/40 border border-white/10 rounded-[6px] text-[11px] text-white focus:outline-none focus:border-emerald-500"
                      />
                    </div>

                    <div className="flex flex-col gap-[6px]">
                      <label className="text-[10px] text-white/60">설명</label>
                      <input
                        type="text"
                        placeholder="예: 틱데이터 호가창 불균형 피처 생성"
                        value={newWfDesc}
                        onChange={(e) => setNewWfDesc(e.target.value)}
                        className="px-[10px] py-[6px] bg-black/40 border border-white/10 rounded-[6px] text-[11px] text-white focus:outline-none focus:border-emerald-500"
                      />
                    </div>

                    <div className="flex flex-col gap-[6px]">
                      <label className="text-[10px] text-white/60">Docker 이미지</label>
                      <input
                        type="text"
                        placeholder="예: custom/xgboost-cuda:latest"
                        value={newWfImage}
                        onChange={(e) => setNewWfImage(e.target.value)}
                        className="px-[10px] py-[6px] bg-black/40 border border-white/10 rounded-[6px] text-[11px] text-white focus:outline-none focus:border-emerald-500"
                      />
                    </div>

                    <div className="flex flex-col gap-[6px]">
                      <label className="text-[10px] text-white/60">예상 VRAM 점유량</label>
                      <input
                        type="text"
                        placeholder="~16GB"
                        value={newWfVram}
                        onChange={(e) => setNewWfVram(e.target.value)}
                        className="px-[10px] py-[6px] bg-black/40 border border-white/10 rounded-[6px] text-[11px] text-white focus:outline-none focus:border-emerald-500"
                      />
                    </div>

                    <div className="flex items-center justify-end gap-[8px] pt-[8px]">
                      <button
                        onClick={() => setIsModalOpen(false)}
                        className="px-[12px] py-[6px] bg-white/10 text-white/70 hover:bg-white/20 text-[11px] rounded-[6px]"
                      >
                        취소
                      </button>
                      <button
                        onClick={() => {
                          if (!newWfName || !newWfImage) return alert("이름과 이미지는 필수입니다.");
                          onCreateWorkflow?.({
                            name: newWfName,
                            description: newWfDesc,
                            dockerImage: newWfImage,
                            vramUsage: newWfVram,
                          });
                          setIsModalOpen(false);
                          setNewWfName("");
                          setNewWfDesc("");
                          setNewWfImage("");
                        }}
                        className="px-[14px] py-[6px] bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] rounded-[6px]"
                      >
                        등록 완료
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: MCP 서버 */}
          {currentTab === "mcp" && (
            <div className="flex flex-col h-full">
              <div className="p-[16px] border-b border-white/10 bg-[#1B1B26]">
                <div className="font-bold text-[14px] text-white flex items-center gap-[6px]">
                  <span>🔌</span> MCP 서버 허브
                </div>
                <div className="text-[11px] text-white/50 mt-[4px]">
                  Hermes 백엔드에 등록된 Model Context Protocol 도구들
                </div>
              </div>

              <div 
                className="flex-1 overflow-y-auto scroll-hidden p-[12px] flex flex-col gap-[12px]"
                style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
              >
                {mcpServers.map((server) => {
                  const isConnected = server.status === "connected";
                  return (
                    <div
                      key={server.id}
                      className="p-[14px] rounded-[12px] bg-white/[0.03] border border-white/10 hover:border-white/20 transition-all flex flex-col gap-[8px]"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-[6px]">
                          <span className={`w-[8px] h-[8px] rounded-full ${isConnected ? "bg-emerald-400 shadow-[0_0_8px_#34d399]" : "bg-white/20"}`} />
                          <span className="font-bold text-[13px] text-white">{server.name}</span>
                        </div>
                        <span className="text-[10px] font-mono text-white/40 uppercase">
                          {server.type}
                        </span>
                      </div>

                      <div className="text-[11px] text-white/70">
                        {server.description}
                      </div>

                      {/* 도구 뱃지 목록 */}
                      <div className="flex flex-wrap gap-[4px]">
                        {server.tools.map((tool) => (
                          <span
                            key={tool.name}
                            className="px-[6px] py-[2px] bg-white/5 border border-white/5 rounded-[4px] text-[10px] font-mono text-white/80"
                            title={tool.description}
                          >
                            🛠️ {tool.name}
                          </span>
                        ))}
                      </div>

                      <div className="flex items-center justify-between pt-[6px] border-t border-white/5">
                        <span className="text-[10px] text-white/40">
                          {server.toolsCount}개 도구 사용 가능
                        </span>
                        <button
                          onClick={() => onToggleMcpServer(server.id)}
                          className={`px-[12px] py-[6px] text-[11px] font-bold rounded-[8px] transition-all ${
                            isConnected
                              ? "bg-red-500/20 text-red-400 hover:bg-red-500/30 border border-red-500/30"
                              : "bg-emerald-600 hover:bg-emerald-500 text-white"
                          }`}
                        >
                          {isConnected ? "연결 해제" : "연결 (Connect)"}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 5: Artifact 아카이브 */}
          {currentTab === "artifacts" && (() => {
            const counts = {
              all: artifacts.length,
              video: artifacts.filter(a => a.type === "video" || a.category === "video").length,
              image: artifacts.filter(a => a.type === "image" || a.category === "image").length,
              audio: artifacts.filter(a => a.type === "audio" || a.category === "audio").length,
              code: artifacts.filter(a => a.type === "code" || a.type === "markdown" || a.type === "html" || a.type === "json").length,
            };

            const filteredArtifacts = artifacts.filter(art => {
              if (artifactCategory === "all") return true;
              if (artifactCategory === "code") return art.type === "code" || art.type === "markdown" || art.type === "html" || art.type === "json";
              return art.type === artifactCategory || art.category === artifactCategory;
            });

            return (
              <div className="flex flex-col h-full">
                {/* 헤더 & 새로고침 버튼 */}
                <div className="p-[14px] border-b border-white/10 bg-[#1B1B26]">
                  <div className="flex items-center justify-between">
                    <div className="font-bold text-[14px] text-white flex items-center gap-[6px]">
                      <span>📦</span> 아티팩트 아카이브 ({artifacts.length})
                    </div>
                    {onRefreshArtifacts && (
                      <button
                        onClick={onRefreshArtifacts}
                        className="px-[8px] py-[3px] text-[11px] bg-white/5 hover:bg-white/15 active:scale-95 text-white/80 hover:text-white rounded-[6px] border border-white/10 flex items-center gap-[4px] transition-all"
                        title="Z:\output 스토리지 새로고침"
                      >
                        <span>🔄</span>
                        <span>새로고침</span>
                      </button>
                    )}
                  </div>
                  <div className="text-[11px] text-white/50 mt-[3px]">
                    Z: 렌더팜 미디어(영상·그림·음악) 및 생성 코드 아카이브
                  </div>

                  {/* 카테고리 필터 칩 바 */}
                  <div className="flex items-center gap-[4px] mt-[10px] overflow-x-auto scroll-hidden">
                    {(
                      [
                        { id: "all", label: "전체", count: counts.all },
                        { id: "video", label: "🎬 영상", count: counts.video },
                        { id: "image", label: "🖼️ 그림", count: counts.image },
                        { id: "audio", label: "🎵 음악", count: counts.audio },
                        { id: "code", label: "💻 코드", count: counts.code },
                      ] as const
                    ).map(cat => {
                      const isCatActive = artifactCategory === cat.id;
                      return (
                        <button
                          key={cat.id}
                          onClick={() => setArtifactCategory(cat.id)}
                          className={`px-[8px] py-[3px] rounded-[6px] text-[10px] font-medium shrink-0 flex items-center gap-[4px] transition-all ${
                            isCatActive
                              ? "bg-[var(--zena-pink,#ff5c8a)] text-white shadow-sm"
                              : "bg-white/5 text-white/60 hover:bg-white/10 hover:text-white"
                          }`}
                        >
                          <span>{cat.label}</span>
                          <span className={`text-[9px] px-[4px] py-[0.5px] rounded-full ${
                            isCatActive ? "bg-black/30 text-white" : "bg-white/10 text-white/50"
                          }`}>
                            {cat.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 아티팩트 목록 */}
                <div 
                  className="flex-1 overflow-y-auto scroll-hidden p-[12px] flex flex-col gap-[8px]"
                  style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
                >
                  {filteredArtifacts.length === 0 ? (
                    <div className="text-center text-white/30 text-[12px] py-[32px]">
                      해당 카테고리에 생성된 아티팩트가 없습니다.
                    </div>
                  ) : (
                    filteredArtifacts.map((art) => {
                      const isActive = activeArtifactId === art.id;
                      const isVideo = art.type === "video" || art.category === "video";
                      const isImage = art.type === "image" || art.category === "image";
                      const isAudio = art.type === "audio" || art.category === "audio";
                      const isCode = !isVideo && !isImage && !isAudio;

                      const typeIcon = isVideo ? "🎬" : isImage ? "🖼️" : isAudio ? "🎵" : "💻";

                      return (
                        <div
                          key={art.id}
                          onClick={() => onSelectArtifact(art)}
                          className={`p-[10px] rounded-[10px] border cursor-pointer transition-all flex items-start gap-[10px] ${
                            isActive
                              ? "shadow-sm text-white"
                              : "bg-white/[0.02] border-white/5 hover:bg-white/[0.06] text-white/80"
                          }`}
                          style={
                            isActive
                              ? {
                                  backgroundColor: "var(--zena-pink-bg, rgba(255,92,138,0.12))",
                                  borderColor: "var(--zena-pink, #ff5c8a)",
                                  boxShadow: "0 0 14px var(--zena-pink-glow, rgba(255,92,138,0.25))",
                                }
                              : undefined
                          }
                        >
                          {/* 썸네일 or 아이콘 */}
                          {isImage && art.content.startsWith("/api/") ? (
                            <div className="w-[38px] h-[38px] rounded-[6px] overflow-hidden bg-black/40 border border-white/10 shrink-0">
                              <img src={art.content} alt={art.title} className="w-full h-full object-cover" />
                            </div>
                          ) : (
                            <span className="text-[18px] p-[6px] bg-black/30 rounded-[8px] shrink-0">{typeIcon}</span>
                          )}

                          <div className="flex flex-col min-w-0 flex-1">
                            <span className="font-bold text-[12px] truncate">{art.title}</span>
                            <div className="flex items-center gap-[4px] mt-[2px] flex-wrap">
                              <span className="text-[10px] text-white/50 font-mono">
                                {art.type.toUpperCase()}
                              </span>
                              {art.metadata?.modelUsed && (
                                <span className="text-[9px] px-[5px] py-[0.5px] rounded bg-purple-500/20 text-purple-300 border border-purple-500/30 font-medium">
                                  {art.metadata.modelUsed}
                                </span>
                              )}
                              {art.metadata?.size && (
                                <span className="text-[9px] text-white/40 font-mono">
                                  • {art.metadata.size}
                                </span>
                              )}
                            </div>
                            <span className="text-[9px] text-white/30 mt-[2px]">
                              {new Date(art.createdAt).toLocaleTimeString()}
                            </span>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })()}

          {/* TAB 6: 2D 픽셀 워크스페이스 (멀티 에이전트 룸) */}
          {currentTab === "workspace" && (
            <div className="flex flex-col h-full bg-[#12121a]">
              <div className="p-[16px] border-b border-white/10 bg-[#161622]">
                <div className="flex items-center justify-between">
                  <b className="font-bold text-[16px] text-white">워크룸</b>
                  <span className="text-[10px] font-mono px-[6px] py-[1px] bg-white/10 text-white/70 rounded border border-white/10">
                    HERMES 2D
                  </span>
                </div>
                <div className="text-[12px] text-[#9a9ab0] mt-[4px]">
                  에이전트들이 협업하는 가상 룸을 고르세요
                </div>
              </div>

              <div 
                className="flex-1 overflow-y-auto scroll-hidden p-[14px] flex flex-col gap-[10px]"
                style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
              >
                {[
                  {
                    id: "clinic" as const,
                    title: "한의원",
                    subtitle: "진료실 · 장서각 · 처방실",
                    dots: ["#7cc4ff", "#ffd479", "#9be39b"],
                  },
                  {
                    id: "trading" as const,
                    title: "트레이딩룸",
                    subtitle: "CIO + 국내 · 해외 · 파생 · 크립토",
                    dots: ["#ff5c8a", "#7cc4ff", "#ffd479", "#9be39b", "#c59cff"],
                  },
                  {
                    id: "music_studio" as const,
                    title: "음악작업실",
                    subtitle: "프로듀싱 · 작곡 · 믹싱",
                    dots: ["#c59cff", "#7cc4ff", "#ffd479"],
                  },
                  {
                    id: "video_studio" as const,
                    title: "영상작업실",
                    subtitle: "총감독 · 시나리오 · 컷편집",
                    dots: ["#ffd479", "#9be39b", "#7cc4ff"],
                  },
                ].map((room) => {
                  const isCurrent = activeWorkspaceCategory === room.id;
                  return (
                    <div
                      key={room.id}
                      onClick={() => onSelectWorkspaceCategory?.(room.id)}
                      className={`p-[14px] rounded-[14px] border cursor-pointer transition-all flex flex-col gap-[6px] ${
                        isCurrent
                          ? "bg-white/[0.06] shadow-lg"
                          : "bg-[#181824] border-[#2b2b3b] hover:border-white/20 text-white/80"
                      }`}
                      style={{
                        borderColor: isCurrent ? "var(--zena-pink, #ff5c8a)" : undefined,
                        boxShadow: isCurrent ? "0 0 16px var(--zena-pink-glow, rgba(255,92,138,0.25))" : undefined,
                      }}
                    >
                      <div className="flex items-center justify-between">
                        <b
                          className="text-[14px] font-bold"
                          style={{ color: isCurrent ? "var(--zena-pink-sub, #ffa3c0)" : "#ececf4" }}
                        >
                          {room.title}
                        </b>
                        <span
                          className={`text-[10px] font-mono px-2 py-0.5 rounded-full border ${
                            isCurrent
                              ? "bg-white/10 font-bold"
                              : "text-white/40 border-white/10"
                          }`}
                          style={
                            isCurrent
                              ? {
                                  borderColor: "var(--zena-pink, #ff5c8a)",
                                  color: "var(--zena-pink-sub, #ffa3c0)",
                                }
                              : undefined
                          }
                        >
                          {isCurrent ? "선택됨" : "대기 중"}
                        </span>
                      </div>

                      <span className="text-[11px] text-[#9a9ab0]">{room.subtitle}</span>

                      {/* 에이전트 도트 인디케이터 */}
                      <div className="flex items-center gap-[5px] mt-[4px]">
                        {room.dots.map((d, i) => (
                          <i
                            key={i}
                            className="w-[8px] h-[8px] rounded-full inline-block shadow-sm"
                            style={{ backgroundColor: d === "#ff5c8a" ? "var(--zena-pink, #ff5c8a)" : d }}
                          />
                        ))}
                      </div>
                    </div>
                  );
                })}

                {/* 사용자가 동적으로 생성한 커스텀 룸 목록 */}
                {customWorkspaces.map((cws) => {
                  const isCurrent = activeWorkspaceCategory === cws.workspace_id;
                  const dots = cws.agents?.map((a) => a.color || "#3ddc97") || ["#3ddc97"];
                  return (
                    <div
                      key={cws.workspace_id}
                      onClick={() => onSelectWorkspaceCategory?.(cws.workspace_id)}
                      className={`p-[14px] rounded-[14px] border cursor-pointer transition-all flex flex-col gap-[6px] ${
                        isCurrent
                          ? "bg-white/[0.06] shadow-lg"
                          : "bg-[#181824] border-[#2b2b3b] hover:border-white/20 text-white/80"
                      }`}
                      style={{
                        borderColor: isCurrent ? "var(--zena-pink, #ff5c8a)" : undefined,
                        boxShadow: isCurrent ? "0 0 16px var(--zena-pink-glow, rgba(255,92,138,0.25))" : undefined,
                      }}
                    >
                      <div className="flex items-center justify-between">
                        <b
                          className="text-[14px] font-bold"
                          style={{ color: isCurrent ? "var(--zena-pink-sub, #ffa3c0)" : "#ececf4" }}
                        >
                          {cws.title}
                        </b>
                        <span
                          className={`text-[10px] font-mono px-2 py-0.5 rounded-full border ${
                            isCurrent
                              ? "bg-white/10 font-bold"
                              : "text-white/40 border-white/10"
                          }`}
                          style={
                            isCurrent
                              ? {
                                  borderColor: "var(--zena-pink, #ff5c8a)",
                                  color: "var(--zena-pink-sub, #ffa3c0)",
                                }
                              : undefined
                          }
                        >
                          {isCurrent ? "선택됨" : "커스텀"}
                        </span>
                      </div>

                      <span className="text-[11px] text-[#9a9ab0] truncate">
                        {cws.description || `${cws.agents?.length || 4}인 멀티에이전트 워크플로`}
                      </span>

                      {/* 에이전트 도트 인디케이터 */}
                      <div className="flex items-center gap-[5px] mt-[4px]">
                        {dots.slice(0, 6).map((d, i) => (
                          <i
                            key={i}
                            className="w-[8px] h-[8px] rounded-full inline-block shadow-sm"
                            style={{ backgroundColor: d }}
                          />
                        ))}
                      </div>
                    </div>
                  );
                })}

                {/* ★ 시안 2_ZENA 워크룸의 + 새 작업실 (스마트 빌더) 버튼 */}
                <div
                  onClick={() => onOpenBuilderModal?.()}
                  className="h-[54px] rounded-[14px] border border-dashed border-[#3a3a52] hover:border-[#ff5c8a] flex items-center justify-center text-[13px] font-bold cursor-pointer transition-all group mt-2 bg-white/[0.01] hover:bg-white/[0.04]"
                  style={{
                    color: "var(--zena-pink-sub, #ffa3c0)",
                  }}
                >
                  <span className="group-hover:scale-105 transition-transform flex items-center gap-1.5">
                    <span>✨</span> + 새 작업실 (스마트 빌더)
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
