import React, { useEffect, useState } from "react";
import { WORKSPACES_CONFIG } from "@/constants/workspacesData";
import { WorkspaceCategory, WorkspaceConfig } from "@/types/workspace";
import { IconSparkles } from "./SidebarIcons";
import { SidebarPanelHeader } from "./SidebarPrimitives";

type Props = {
  activeWorkspaceCategory: WorkspaceCategory;
  onSelectWorkspaceCategory?: (cat: WorkspaceCategory) => void;
  customWorkspaces: WorkspaceConfig[];
  onOpenBuilderModal?: () => void;
};

const BUILTIN_ROOM_KEYS: WorkspaceCategory[] = [];

export const WorkspaceRoomsPanel = ({
  activeWorkspaceCategory,
  onSelectWorkspaceCategory,
  customWorkspaces,
  onOpenBuilderModal,
}: Props) => {
  const [fetchedRooms, setFetchedRooms] = useState<WorkspaceConfig[]>([]);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const res = await fetch("/api/workspace/custom", { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        const list = Array.isArray(data) ? data : Array.isArray(data?.workspaces) ? data.workspaces : [];
        if (alive && list.length > 0) setFetchedRooms(list);
      } catch {
        // ignore
      }
    };
    load();
    const timer = setInterval(load, 15000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);

  const mergedCustomRooms = customWorkspaces.length > 0 ? customWorkspaces : fetchedRooms;
  const builtinRooms = BUILTIN_ROOM_KEYS.map((key) => WORKSPACES_CONFIG[key]).filter(Boolean);

  const renderRoomCard = (room: WorkspaceConfig, isCustom = false) => {
    const isCurrent = activeWorkspaceCategory === room.workspace_id;
    const displayTitle = room.title.split(" (")[0];
    const agents = room.agents || [];
    const workingCount = agents.filter(
      (a) => a.state === "WORKING" || a.state === "THINKING" || a.state === "TOOL_CALL"
    ).length;

    return (
      <div
        key={room.workspace_id}
        onClick={() => onSelectWorkspaceCategory?.(room.workspace_id)}
        className={`relative p-[12px] rounded-[12px] border cursor-pointer transition-all flex flex-col gap-[6px] ${
          isCurrent
            ? "shadow-sm"
            : "bg-[var(--dsh-card-bg)] border-[var(--dsh-border-subtle)] hover:border-[var(--dsh-border)]"
        }`}
        style={
          isCurrent
            ? {
                backgroundColor: "var(--zena-pink-bg, rgba(255,92,138,0.12))",
                borderColor: "var(--zena-pink-border, rgba(255,92,138,0.45))",
              }
            : undefined
        }
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="w-[8px] h-[8px] rounded-full shrink-0"
              style={{ backgroundColor: room.themeColor || "var(--zena-pink, #ff5c8a)" }}
            />
            <span
              className="text-[13px] font-bold truncate"
              style={{
                color: isCurrent
                  ? "var(--zena-pink, #ff5c8a)"
                  : "var(--dsh-text-primary)",
              }}
            >
              {displayTitle}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="font-mono text-[10px] px-[6px] py-[1px] rounded-[5px] bg-[var(--dsh-surface-subtle)] border border-[var(--dsh-border-subtle)] text-[var(--dsh-text-secondary)]">
              {agents.length}명
            </span>
            {isCurrent && (
              <span
                className="w-[6px] h-[6px] rounded-full animate-pulse"
                style={{ backgroundColor: "var(--zena-pink, #ff5c8a)" }}
                title="현재 선택된 룸"
              />
            )}
          </div>
        </div>

        <p className="text-[11px] text-[var(--dsh-text-secondary)] truncate">
          {room.subtitle || room.description}
        </p>

        <div className="flex items-center justify-between pt-[4px] border-t border-[var(--dsh-border-subtle)]">
          <div className="flex items-center gap-[4px]">
            {agents.slice(0, 5).map((agent) => (
              <span
                key={agent.agent_id}
                className="w-[7px] h-[7px] rounded-full"
                style={{ backgroundColor: agent.color || room.themeColor || "#8fa6ff" }}
                title={agent.name}
              />
            ))}
          </div>
          <span className="text-[10.5px] font-mono text-[var(--dsh-text-muted)]">
            {isCustom ? "커스텀 · " : ""}
            {workingCount > 0 ? `${workingCount}명 작업 중` : "대기 중"}
          </span>
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-col h-full bg-transparent">
      <SidebarPanelHeader
        title="워크룸"
        count={builtinRooms.length + mergedCustomRooms.length}
      />

      <div
        className="flex-1 overflow-y-auto scroll-hidden p-[12px] flex flex-col gap-3"
        style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
      >
        {mergedCustomRooms.length > 0 && (
          <div className="flex flex-col gap-[8px]">
            {mergedCustomRooms.map((cws) => renderRoomCard(cws, true))}
          </div>
        )}

        <button
          type="button"
          onClick={() => onOpenBuilderModal?.()}
          className="h-[44px] rounded-[11px] border border-dashed border-[var(--dsh-border)] hover:border-[var(--zena-pink-border)] bg-[var(--dsh-surface-subtle)] hover:bg-[var(--dsh-surface-hover)] flex items-center justify-center gap-1.5 text-[12.5px] font-semibold transition-all cursor-pointer active:scale-[0.99] shrink-0"
          style={{ color: "var(--zena-pink, #ff5c8a)" }}
        >
          <IconSparkles size={14} />
          <span>새 작업실 만들기</span>
        </button>
      </div>
    </div>
  );
};
