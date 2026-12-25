import React, { useMemo } from "react";
import {
  Artifact,
  HermesProfileOverride,
  HermesProfilesMap,
  KpopMetaPipelineState,
  McpServer,
  NewMcpServerInput,
  WorkflowNodeTelemetry,
  WorkspaceCategory,
  WorkspaceConfig,
  WorkspaceTab,
  WorkstationWorkflow,
} from "@/types/workspace";
import {
  IconArtifacts,
  IconChat,
  IconMcp,
  IconModels,
  IconPanelLeftClose,
  IconPanelLeftOpen,
  IconProjects,
  IconSettings,
  IconWorkflow,
  IconWorkspace,
} from "./sidebar/SidebarIcons";
import { ChatHistoryPanel, SessionMeta } from "./sidebar/ChatHistoryPanel";
import { ArtifactsPanel } from "./sidebar/ArtifactsPanel";
import { WorkspaceRoomsPanel } from "./sidebar/WorkspaceRoomsPanel";
import { ModelItem, ModelsPanel } from "./sidebar/ModelsPanel";
import { WorkflowsPanel } from "./sidebar/WorkflowsPanel";
import { SunoBatchParams } from "@/features/suno/sunoBatchCommand";
import { McpPanel } from "./sidebar/McpPanel";
import { ProjectsPanel } from "./sidebar/ProjectsPanel";
import { ZenosHealthPanel } from "./sidebar/ZenosHealthPanel";

export const SIDEBAR_RAIL_WIDTH = 60;

type Props = {
  currentTab: WorkspaceTab;
  onChangeTab: (tab: WorkspaceTab) => void;
  sessions: SessionMeta[];
  currentSessionId: string | null;
  onSelectSession: (id: string) => void;
  onPrefetchSession?: (id: string) => void;
  onNewChat: () => void;
  onDeleteSession: (id: string, e: React.MouseEvent) => void;
  models: ModelItem[];
  selectedModel: string;
  onSelectModel: (modelId: string) => void;
  hermesProfiles?: HermesProfilesMap;
  profileOverride?: HermesProfileOverride;
  onChangeProfileOverride?: (override: HermesProfileOverride) => void;
  workflows: WorkstationWorkflow[];
  onTriggerWorkflow: (id: string, params?: SunoBatchParams) => void;
  nodeStatus?: "online" | "offline";
  nodeTelemetry?: WorkflowNodeTelemetry | null;
  runnerUrl?: string;
  onRefreshWorkflows?: () => void;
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
  mcpServers: McpServer[];
  mcpLoading?: boolean;
  mcpNeedsReload?: boolean;
  mcpReloading?: boolean;
  mcpBusyServerId?: string | null;
  onToggleMcpProfile: (id: string, profile: "zena" | "zena-fast", enabled: boolean) => Promise<void> | void;
  onAddMcpServer: (input: NewMcpServerInput) => Promise<void>;
  onDeleteMcpServer: (id: string) => Promise<void> | void;
  onRefreshMcpServers: () => Promise<void> | void;
  onReloadMcpGateway: () => Promise<void> | void;
  artifacts: Artifact[];
  onSelectArtifact: (artifact: Artifact) => void;
  onRefreshArtifacts?: () => void;
  activeArtifactId?: string;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  panelWidth?: number;
  activeWorkspaceCategory?: WorkspaceCategory;
  onSelectWorkspaceCategory?: (cat: WorkspaceCategory) => void;
  onOpenBuilderModal?: () => void;
  onOpenSettings?: () => void;
  customWorkspaces?: WorkspaceConfig[];
};

type RailTabDef = {
  id: WorkspaceTab;
  label: string;
  count?: number | string;
  icon: React.ReactNode;
  livePulse?: boolean;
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
  hermesProfiles,
  profileOverride,
  onChangeProfileOverride,
  workflows,
  onTriggerWorkflow,
  nodeStatus = "offline",
  nodeTelemetry = null,
  runnerUrl,
  onRefreshWorkflows,
  onViewLogs,
  onCreateWorkflow,
  onDeleteWorkflow,
  onResetWorkflowStatus,
  metaRunState,
  onRunMetaPipeline,
  onAbortMetaPipeline,
  mcpServers,
  mcpLoading,
  mcpNeedsReload,
  mcpReloading,
  mcpBusyServerId,
  onToggleMcpProfile,
  onAddMcpServer,
  onDeleteMcpServer,
  onRefreshMcpServers,
  onReloadMcpGateway,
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
  const uniqueSessionCount = useMemo(() => {
    const seen = new Set<string>();
    return sessions.filter((s) => {
      if (!s || !s.id || seen.has(s.id)) return false;
      seen.add(s.id);
      return true;
    }).length;
  }, [sessions]);

  const hasLiveRunningWorkflow =
    nodeStatus === "online" && workflows.some((w) => w.status === "running");

  const primaryTabs: RailTabDef[] = [
    { id: "chat", label: "대화 기록", count: uniqueSessionCount, icon: <IconChat size={18} /> },
    { id: "artifacts", label: "아티팩트", count: artifacts.length, icon: <IconArtifacts size={18} /> },
    { id: "workspace", label: "워크룸", count: customWorkspaces.length, icon: <IconWorkspace size={18} /> },
  ];

  const systemTabs: RailTabDef[] = [
    { id: "models", label: "LLM 모델", count: models.length, icon: <IconModels size={18} /> },
    {
      id: "workflow",
      label: "워크플로우",
      count: workflows.length,
      icon: <IconWorkflow size={18} />,
      livePulse: hasLiveRunningWorkflow,
    },
    {
      id: "mcp",
      label: "MCP 서버",
      count: `${mcpServers.filter((m) => m.status === "connected").length}/${mcpServers.length}`,
      icon: <IconMcp size={18} />,
    },
    { id: "projects", label: "프로젝트 현황", icon: <IconProjects size={18} /> },
  ];

  const handleTabClick = (tabId: WorkspaceTab) => {
    if (currentTab === tabId) {
      onToggleCollapse();
      return;
    }
    onChangeTab(tabId);
    if (isCollapsed) {
      onToggleCollapse();
    }
  };

  const renderRailButton = (tab: RailTabDef) => {
    const isActive = currentTab === tab.id && !isCollapsed;

    return (
      <button
        key={tab.id}
        type="button"
        onClick={() => handleTabClick(tab.id)}
        className={`relative group w-[42px] h-[42px] rounded-[11px] flex items-center justify-center transition-all cursor-pointer ${
          isActive
            ? "shadow-sm"
            : "text-[var(--dsh-text-muted)] hover:text-[var(--dsh-text-primary)] hover:bg-[var(--dsh-surface-hover)]"
        }`}
        style={
          isActive
            ? {
                backgroundColor: "var(--zena-pink-bg, rgba(255,92,138,0.12))",
                color: "var(--zena-pink, #ff5c8a)",
              }
            : undefined
        }
        aria-label={tab.label}
      >
        {isActive && (
          <span
            className="absolute -left-[9px] top-[10px] bottom-[10px] w-[3px] rounded-r-full"
            style={{ backgroundColor: "var(--zena-pink, #ff5c8a)" }}
          />
        )}

        {tab.icon}

        {tab.livePulse && (
          <span className="absolute top-[7px] right-[7px] w-[7px] h-[7px] rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399] animate-pulse" />
        )}

        <div className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150 absolute left-[52px] z-50 px-[9px] py-[5px] rounded-[8px] bg-[var(--dsh-sidebar-bg)] border border-[var(--dsh-border)] shadow-xl whitespace-nowrap flex items-center gap-1.5">
          <span className="text-[11.5px] font-semibold text-[var(--dsh-text-primary)]">
            {tab.label}
          </span>
          {tab.count !== undefined && (
            <span className="font-mono text-[10px] text-[var(--dsh-text-muted)]">
              {tab.count}
            </span>
          )}
        </div>
      </button>
    );
  };

  return (
    <div className="flex h-full select-none transition-colors duration-200">
      {/* 1. 최좌측 슬림 네비게이션 레일 (60px) */}
      <nav
        style={{ width: `${SIDEBAR_RAIL_WIDTH}px` }}
        className="h-full flex flex-col items-center py-[14px] bg-[var(--dsh-rail-bg)] border-r border-[var(--dsh-border-subtle)] shrink-0 z-20 justify-between backdrop-blur-xl transition-colors duration-200"
      >
        <div className="flex flex-col items-center gap-[8px] w-full">
          {/* ZENA 아바타 뱃지 */}
          <button
            type="button"
            onClick={onToggleCollapse}
            className="w-[36px] h-[36px] rounded-[11px] overflow-hidden flex items-center justify-center cursor-pointer hover:scale-105 active:scale-95 transition-all mb-[8px] border shadow-sm"
            style={{
              borderColor: "var(--zena-pink-border, rgba(255,92,138,0.45))",
              backgroundColor: "var(--zena-pink-bg, rgba(255,92,138,0.12))",
            }}
            title={isCollapsed ? "사이드바 펼치기" : "사이드바 접기"}
          >
            <img
              src="/zena-avatar.png"
              alt="ZENA"
              className="w-full h-full object-cover object-top"
            />
          </button>

          {/* 그룹 1: 핵심 워크스페이스 탭 (대화 · 아티팩트 · 워크룸) */}
          <div className="flex flex-col items-center gap-[6px]">
            {primaryTabs.map(renderRailButton)}
          </div>

          {/* 그룹 구분선 */}
          <div className="w-[22px] h-[1px] bg-[var(--dsh-border-subtle)] my-[4px]" />

          {/* 그룹 2: 시스템 제어 탭 (모델 · 워크플로우 · MCP) */}
          <div className="flex flex-col items-center gap-[6px]">
            {systemTabs.map(renderRailButton)}
          </div>
        </div>

        {/* 하단 유틸리티 (설정 & 패널 접기/펼치기) */}
        <div className="flex flex-col items-center gap-[6px] w-full">
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="w-[36px] h-[36px] rounded-[10px] flex items-center justify-center text-[var(--dsh-text-muted)] hover:text-[var(--dsh-text-primary)] hover:bg-[var(--dsh-surface-hover)] transition-colors cursor-pointer"
              title="글로벌 OS 설정"
            >
              <IconSettings size={17} />
            </button>
          )}

          <button
            type="button"
            onClick={onToggleCollapse}
            className="w-[36px] h-[36px] rounded-[10px] flex items-center justify-center text-[var(--dsh-text-muted)] hover:text-[var(--dsh-text-primary)] hover:bg-[var(--dsh-surface-hover)] transition-colors cursor-pointer"
            title={isCollapsed ? "사이드바 펼치기" : "사이드바 접기"}
          >
            {isCollapsed ? <IconPanelLeftOpen size={17} /> : <IconPanelLeftClose size={17} />}
          </button>
        </div>
      </nav>

      {/* 2. 서브 패널 컨텐츠 */}
      {!isCollapsed && (
        <aside
          style={{ width: `${panelWidth}px` }}
          className="flex flex-col h-full bg-[var(--dsh-sidebar-bg)] text-[var(--dsh-text-primary)] shrink-0 overflow-hidden border-r border-[var(--dsh-border-subtle)] transition-[width,background-color] duration-150 backdrop-blur-xl"
        >
          {currentTab === "chat" && (
            <ChatHistoryPanel
              sessions={sessions}
              currentSessionId={currentSessionId}
              onSelectSession={onSelectSession}
              onPrefetchSession={onPrefetchSession}
              onNewChat={onNewChat}
              onDeleteSession={onDeleteSession}
            />
          )}

          {currentTab === "artifacts" && (
            <ArtifactsPanel
              artifacts={artifacts}
              activeArtifactId={activeArtifactId}
              onSelectArtifact={onSelectArtifact}
              onRefreshArtifacts={onRefreshArtifacts}
            />
          )}

          {currentTab === "workspace" && (
            <WorkspaceRoomsPanel
              activeWorkspaceCategory={activeWorkspaceCategory}
              onSelectWorkspaceCategory={onSelectWorkspaceCategory}
              customWorkspaces={customWorkspaces}
              onOpenBuilderModal={onOpenBuilderModal}
            />
          )}

          {currentTab === "models" && (
            <ModelsPanel
              models={models}
              selectedModel={selectedModel}
              onSelectModel={onSelectModel}
              mcpServers={mcpServers}
              hermesProfiles={hermesProfiles}
              profileOverride={profileOverride}
              onChangeProfileOverride={onChangeProfileOverride}
              onOpenMcpTab={() => onChangeTab("mcp")}
            />
          )}

          {currentTab === "workflow" && (
            <WorkflowsPanel
              workflows={workflows}
              nodeStatus={nodeStatus}
              nodeTelemetry={nodeTelemetry}
              runnerUrl={runnerUrl}
              onRefreshWorkflows={onRefreshWorkflows}
              onTriggerWorkflow={onTriggerWorkflow}
              onViewLogs={onViewLogs}
              onCreateWorkflow={onCreateWorkflow}
              onDeleteWorkflow={onDeleteWorkflow}
              onResetWorkflowStatus={onResetWorkflowStatus}
              metaRunState={metaRunState}
              onRunMetaPipeline={onRunMetaPipeline}
              onAbortMetaPipeline={onAbortMetaPipeline}
            />
          )}

          {currentTab === "mcp" && (
            <McpPanel
              mcpServers={mcpServers}
              isLoading={mcpLoading}
              needsReload={mcpNeedsReload}
              isReloading={mcpReloading}
              busyServerId={mcpBusyServerId}
              onToggleMcpProfile={onToggleMcpProfile}
              onAddMcpServer={onAddMcpServer}
              onDeleteMcpServer={onDeleteMcpServer}
              onRefreshMcpServers={onRefreshMcpServers}
              onReloadGateway={onReloadMcpGateway}
              onOpenHealthView={onSelectArtifact}
            />
          )}

          {currentTab === "projects" && (
            <div className="flex flex-col h-full min-h-0">
              <div className="flex-1 min-h-0">
                <ProjectsPanel onOpenBrief={onSelectArtifact} />
              </div>
              <div className="flex-1 min-h-0 border-t border-[var(--dsh-border-subtle)]">
                <ZenosHealthPanel />
              </div>
            </div>
          )}
        </aside>
      )}
    </div>
  );
};
