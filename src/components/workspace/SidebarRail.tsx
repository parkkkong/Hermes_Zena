import React, { useState } from "react";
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
  activeArtifactId?: string;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  panelWidth?: number;
  activeWorkspaceCategory?: import("@/types/workspace").WorkspaceCategory;
  onSelectWorkspaceCategory?: (cat: import("@/types/workspace").WorkspaceCategory) => void;
};

export const SidebarRail = ({
  currentTab,
  onChangeTab,
  sessions,
  currentSessionId,
  onSelectSession,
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
  activeArtifactId,
  isCollapsed,
  onToggleCollapse,
  panelWidth = 320,
  activeWorkspaceCategory = "trading",
  onSelectWorkspaceCategory,
}: Props) => {
  const [searchQuery, setSearchQuery] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [newWfName, setNewWfName] = useState("");
  const [newWfDesc, setNewWfDesc] = useState("");
  const [newWfImage, setNewWfImage] = useState("");
  const [newWfVram, setNewWfVram] = useState("~16GB");

  const tabItems: Array<{ id: WorkspaceTab; label: string; icon: string; badge?: number | string }> = [
    { id: "chat", label: "대화 기록", icon: "💬", badge: sessions.length },
    { id: "models", label: "LLM 모델", icon: "🧠", badge: models.length },
    { id: "workflow", label: "5090 워크플로우", icon: "⚡", badge: workflows.filter(w => w.status === "running").length ? "RUN" : undefined },
    { id: "mcp", label: "MCP 서버", icon: "🔌", badge: `${mcpServers.filter(m => m.status === "connected").length}/${mcpServers.length}` },
    { id: "artifacts", label: "아티팩트 아카이브", icon: "📦", badge: artifacts.length },
    { id: "workspace", label: "워크스페이스", icon: "👾", badge: "ROOM" },
  ];

  return (
    <div className="flex h-full bg-[#121218] border-r border-white/10 select-none">
      {/* 1. 최좌측 네비게이션 레일 (아이콘 탭) */}
      <div className="w-[72px] flex flex-col items-center py-[20px] bg-[#0E0E14] border-r border-white/10 shrink-0 z-20 justify-between">
        <div className="flex flex-col items-center gap-[12px] w-full">
          {/* ZENA 로고 / 브랜드 */}
          <div 
            onClick={onToggleCollapse}
            className="w-[48px] h-[48px] rounded-[14px] bg-gradient-to-tr from-[#856292] to-[#FF617F] flex items-center justify-center text-white font-black text-xl shadow-lg cursor-pointer hover:scale-105 transition-all mb-[16px]"
            title="제나(ZENA) 워크스페이스 제어센터"
          >
            Z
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
                    ? "bg-[#856292]/40 text-white shadow-md border border-[#FF617F]/60"
                    : "text-white/60 hover:text-white hover:bg-white/10"
                }`}
                title={tab.label}
              >
                <span className="text-[20px] leading-none">{tab.icon}</span>
                <span className="text-[10px] mt-[4px] font-bold tracking-tight truncate max-w-[50px]">
                  {tab.label.split(" ")[0]}
                </span>

                {/* 뱃지 */}
                {tab.badge !== undefined && (
                  <span className={`absolute -top-[2px] -right-[2px] px-[6px] py-[1px] text-[9px] font-bold rounded-full border border-[#0E0E14] ${
                    tab.badge === "RUN" 
                      ? "bg-emerald-500 text-black animate-pulse" 
                      : "bg-[#FF617F] text-white"
                  }`}>
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* 하단 패널 접기/펼치기 토글 */}
        <button
          onClick={onToggleCollapse}
          className="w-[44px] h-[44px] rounded-[10px] flex items-center justify-center text-white/50 hover:text-white hover:bg-white/10 transition-colors"
          title={isCollapsed ? "사이드바 펼치기" : "사이드바 접기"}
        >
          {isCollapsed ? "➡️" : "⬅️"}
        </button>
      </div>

      {/* 2. 서브 패널 컨텐츠 (선택된 탭 상세 내용) */}
      {!isCollapsed && (
        <div 
          style={{ width: `${panelWidth}px` }}
          className="flex flex-col h-full bg-[#16161F] text-white/90 shrink-0 overflow-hidden border-r border-white/5 transition-[width] duration-75"
        >
          {/* TAB 1: 대화 기록 */}
          {currentTab === "chat" && (
            <div className="flex flex-col h-full">
              <div className="p-[16px] border-b border-white/10 flex flex-col gap-[12px] bg-[#1B1B26]">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[14px] text-white flex items-center gap-[6px]">
                    <span>💬</span> 대화 기록 ({sessions.length})
                  </span>
                  <button
                    onClick={onNewChat}
                    className="px-[12px] py-[6px] bg-gradient-to-r from-[#856292] to-[#FF617F] hover:opacity-90 text-white text-[12px] font-bold rounded-[8px] flex items-center gap-[4px] shadow-sm active:scale-95 transition-all"
                  >
                    <span>+</span> 새 대화
                  </button>
                </div>
                {/* 검색창 */}
                <input
                  type="text"
                  placeholder="대화 검색..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full px-[12px] py-[8px] bg-black/40 border border-white/10 rounded-[8px] text-[12px] text-white placeholder-white/30 focus:outline-none focus:border-[#856292]"
                />
              </div>

              <div className="flex-1 overflow-y-auto p-[10px] flex flex-col gap-[6px]">
                {sessions.length === 0 ? (
                  <div className="text-center text-white/30 text-[12px] py-[32px]">
                    저장된 대화 세션이 없습니다.
                  </div>
                ) : (
                  sessions
                    .filter((s) => s.title.toLowerCase().includes(searchQuery.toLowerCase()))
                    .map((s) => {
                      const isCurrent = currentSessionId === s.id;
                      return (
                        <div
                          key={s.id}
                          onClick={() => onSelectSession(s.id)}
                          className={`group p-[12px] rounded-[10px] cursor-pointer transition-all flex items-center justify-between border ${
                            isCurrent
                              ? "bg-[#856292]/25 border-[#856292] text-white font-medium shadow-sm"
                              : "bg-white/[0.02] border-transparent hover:bg-white/[0.06] text-white/80"
                          }`}
                        >
                          <div className="flex flex-col min-w-0 pr-[8px] flex-1">
                            <span className="text-[13px] font-medium truncate">{s.title || "새로운 대화"}</span>
                            <span className="text-[11px] text-white/40 mt-[3px]">
                              {new Date(s.updated_at).toLocaleDateString()} • {s.message_count}개 메시지
                            </span>
                          </div>
                          <button
                            onClick={(e) => onDeleteSession(s.id, e)}
                            className="opacity-0 group-hover:opacity-100 p-[4px] hover:text-[#FF617F] rounded text-[12px] transition-opacity"
                            title="삭제"
                          >
                            🗑️
                          </button>
                        </div>
                      );
                    })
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

              <div className="flex-1 overflow-y-auto p-[12px] flex flex-col gap-[10px]">
                {models.map((m) => {
                  const isSelected = selectedModel === m.id;
                  return (
                    <div
                      key={m.id}
                      onClick={() => onSelectModel(m.id)}
                      className={`p-[14px] rounded-[12px] border cursor-pointer transition-all ${
                        isSelected
                          ? "bg-gradient-to-br from-[#856292]/30 to-[#FF617F]/20 border-[#FF617F] shadow-md"
                          : "bg-white/[0.03] border-white/10 hover:border-white/20 hover:bg-white/[0.06]"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-[13px] text-white">{m.name}</span>
                        {isSelected ? (
                          <span className="px-[8px] py-[2px] bg-[#FF617F] text-white text-[10px] font-bold rounded-full">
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

              <div className="flex-1 overflow-y-auto p-[12px] flex flex-col gap-[12px]">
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

              <div className="flex-1 overflow-y-auto p-[12px] flex flex-col gap-[12px]">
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
          {currentTab === "artifacts" && (
            <div className="flex flex-col h-full">
              <div className="p-[16px] border-b border-white/10 bg-[#1B1B26]">
                <div className="font-bold text-[14px] text-white flex items-center gap-[6px]">
                  <span>📦</span> 아티팩트 아카이브 ({artifacts.length})
                </div>
                <div className="text-[11px] text-white/50 mt-[4px]">
                  대화 도중 생성된 코드, 마크다운 문서, 이미지 아카이브
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-[12px] flex flex-col gap-[8px]">
                {artifacts.length === 0 ? (
                  <div className="text-center text-white/30 text-[12px] py-[32px]">
                    아직 생성된 아티팩트가 없습니다.
                  </div>
                ) : (
                  artifacts.map((art) => {
                    const isActive = activeArtifactId === art.id;
                    const typeIcon = art.type === "code" ? "💻" : art.type === "image" ? "🖼️" : "📄";
                    return (
                      <div
                        key={art.id}
                        onClick={() => onSelectArtifact(art)}
                        className={`p-[12px] rounded-[10px] border cursor-pointer transition-all flex items-start gap-[10px] ${
                          isActive
                            ? "bg-[#856292]/30 border-[#FF617F] shadow-sm text-white"
                            : "bg-white/[0.02] border-white/5 hover:bg-white/[0.06] text-white/80"
                        }`}
                      >
                        <span className="text-[18px] p-[6px] bg-black/30 rounded-[8px] shrink-0">{typeIcon}</span>
                        <div className="flex flex-col min-w-0 flex-1">
                          <span className="font-bold text-[12px] truncate">{art.title}</span>
                          <span className="text-[10px] text-white/40 mt-[2px] font-mono">
                            {art.type.toUpperCase()} • {art.language || "text"}
                          </span>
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
          )}

          {/* TAB 6: 2D 픽셀 워크스페이스 (멀티 에이전트 룸) */}
          {currentTab === "workspace" && (
            <div className="flex flex-col h-full">
              <div className="p-[16px] border-b border-white/10 bg-[#1B1B26]">
                <div className="flex items-center justify-between">
                  <div className="font-bold text-[14px] text-white flex items-center gap-[6px]">
                    <span>👾</span> 픽셀 워크스페이스
                  </div>
                  <span className="text-[10px] font-mono px-[6px] py-[1px] bg-emerald-500/20 text-emerald-400 rounded-full border border-emerald-500/30">
                    HERMES 2D
                  </span>
                </div>
                <div className="text-[11px] text-white/50 mt-[4px]">
                  2D 도트 미니미 에이전트들이 협업하는 가상 룸을 선택하세요.
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-[12px] flex flex-col gap-[10px]">
                {[
                  {
                    id: "clinic" as const,
                    title: "한의원 (Clinic)",
                    icon: "🏥",
                    desc: "중앙 원장실 + 진료실, 장서각, 치료실, 처방실",
                    agents: ["허준 원장", "수석 한의사", "장서각 사서", "침구의", "탕전사"],
                    color: "#10b981",
                  },
                  {
                    id: "trading" as const,
                    title: "트레이딩룸 (Trading)",
                    icon: "📈",
                    desc: "중앙 CIO실 + 국내주식, 해외주식, 선물옵션, 코인",
                    agents: ["수석 CIO", "국내 퀀트", "해외 매크로", "선물 스나이퍼", "크립토 봇"],
                    color: "#3b82f6",
                  },
                  {
                    id: "music_studio" as const,
                    title: "음악작업실 (Music Studio)",
                    icon: "🎵",
                    desc: "중앙 프로듀서실 + 작곡실, 보컬부스, 믹싱룸, 마스터링실",
                    agents: ["총괄 프로듀서", "멜로디 작곡", "보컬 디렉터", "믹싱", "마스터링"],
                    color: "#a855f7",
                  },
                  {
                    id: "video_studio" as const,
                    title: "영상작업실 (Video Studio)",
                    icon: "🎬",
                    desc: "중앙 총감독실 + 스토리보드, 5090렌더팜, 컷편집, 색보정",
                    agents: ["총괄 총감독", "시나리오", "모션 VFX", "컷편집", "컬러리스트"],
                    color: "#f43f5e",
                  },
                ].map((room) => {
                  const isCurrent = activeWorkspaceCategory === room.id;
                  return (
                    <div
                      key={room.id}
                      onClick={() => onSelectWorkspaceCategory?.(room.id)}
                      className={`p-[12px] rounded-[10px] border cursor-pointer transition-all flex flex-col gap-[8px] ${
                        isCurrent
                          ? "bg-[#856292]/30 border-[#FF617F] shadow-md text-white"
                          : "bg-white/[0.02] border-white/5 hover:bg-white/[0.06] text-white/80"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-[8px]">
                          <span className="text-[18px] p-[6px] bg-black/40 rounded-[8px] border border-white/10">
                            {room.icon}
                          </span>
                          <div className="flex flex-col">
                            <span className="font-bold text-[13px] text-white">
                              {room.title}
                            </span>
                            <span className="text-[10px] font-mono text-white/40">
                              3 AGENTS ACTIVE
                            </span>
                          </div>
                        </div>

                        {isCurrent ? (
                          <span className="text-[9px] font-bold px-[6px] py-[2px] rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center gap-[3px]">
                            <span className="w-[4px] h-[4px] rounded-full bg-emerald-400 animate-pulse" />
                            선택됨
                          </span>
                        ) : (
                          <span className="text-[10px] text-white/30 font-mono">
                            대기 중
                          </span>
                        )}
                      </div>

                      <div className="text-[11px] text-white/60 leading-snug">
                        {room.desc}
                      </div>

                      {/* 에이전트 뱃지 미리보기 */}
                      <div className="flex flex-wrap gap-[4px] pt-[4px] border-t border-white/5">
                        {room.agents.map((ag) => (
                          <span
                            key={ag}
                            className="px-[6px] py-[1px] bg-white/5 rounded text-[10px] text-white/70 font-mono"
                          >
                            🤖 {ag}
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
