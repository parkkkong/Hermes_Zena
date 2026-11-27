import React from "react";
import { McpServer } from "@/types/workspace";
import { IconPlug } from "./SidebarIcons";
import { PreviewBanner, SidebarEmptyState, SidebarPanelHeader } from "./SidebarPrimitives";

type Props = {
  mcpServers: McpServer[];
  onToggleMcpServer: (id: string) => void;
};

export const McpPanel = ({ mcpServers, onToggleMcpServer }: Props) => {
  const connectedCount = mcpServers.filter((m) => m.status === "connected").length;

  return (
    <div className="flex flex-col h-full bg-transparent">
      <SidebarPanelHeader
        title="MCP 서버"
        count={`${connectedCount}/${mcpServers.length}`}
        badge="PREVIEW"
        subtitle="Hermes Model Context Protocol 도구 허브"
      />

      <PreviewBanner text="UI 프리뷰 상태 · 실제 Hermes MCP 서버 목록·제어 연동 예정" />

      <div
        className="flex-1 overflow-y-auto scroll-hidden p-[10px] flex flex-col gap-[8px]"
        style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
      >
        {mcpServers.length === 0 ? (
          <SidebarEmptyState
            icon={<IconPlug size={18} />}
            title="등록된 MCP 서버가 없습니다"
            description="Hermes 설정에서 MCP 서버를 등록하면 이곳에 표시됩니다."
          />
        ) : (
          mcpServers.map((server) => {
            const isConnected = server.status === "connected";
            const visibleTools = server.tools.slice(0, 4);
            const hiddenCount = Math.max(0, server.tools.length - visibleTools.length);

            return (
              <div
                key={server.id}
                className="p-[12px] rounded-[12px] bg-[var(--dsh-card-bg)] border border-[var(--dsh-border-subtle)] hover:border-[var(--dsh-border)] transition-all flex flex-col gap-[8px]"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-[7px] min-w-0">
                    <span
                      className={`w-[7px] h-[7px] rounded-full shrink-0 ${
                        isConnected
                          ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.7)]"
                          : "bg-[var(--dsh-text-muted)]"
                      }`}
                    />
                    <span className="font-semibold text-[13px] text-[var(--dsh-text-primary)] truncate">
                      {server.name}
                    </span>
                  </div>
                  <span className="text-[10px] font-mono px-[6px] py-[1px] rounded-[5px] bg-[var(--dsh-surface-subtle)] border border-[var(--dsh-border-subtle)] text-[var(--dsh-text-muted)] uppercase shrink-0">
                    {server.type}
                  </span>
                </div>

                <p className="text-[11px] text-[var(--dsh-text-secondary)] leading-relaxed">
                  {server.description}
                </p>

                <div className="flex flex-wrap gap-[4px]">
                  {visibleTools.map((tool) => (
                    <span
                      key={tool.name}
                      className="px-[6px] py-[2px] bg-[var(--dsh-surface-subtle)] border border-[var(--dsh-border-subtle)] rounded-[5px] text-[10px] font-mono text-[var(--dsh-text-secondary)]"
                      title={tool.description}
                    >
                      {tool.name}
                    </span>
                  ))}
                  {hiddenCount > 0 && (
                    <span className="px-[6px] py-[2px] rounded-[5px] text-[10px] font-mono text-[var(--dsh-text-muted)]">
                      +{hiddenCount}
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between pt-[6px] border-t border-[var(--dsh-border-subtle)]">
                  <span className="text-[10.5px] font-mono text-[var(--dsh-text-muted)]">
                    {server.toolsCount} tools
                  </span>
                  <button
                    type="button"
                    onClick={() => onToggleMcpServer(server.id)}
                    className={`h-[26px] px-[10px] rounded-[7px] text-[11px] font-semibold border transition-all cursor-pointer active:scale-95 ${
                      isConnected
                        ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/25 hover:bg-rose-500/10 hover:text-rose-400 hover:border-rose-500/25"
                        : "bg-[var(--dsh-surface-subtle)] text-[var(--dsh-text-secondary)] border-[var(--dsh-border-subtle)] hover:bg-[var(--dsh-surface-hover)] hover:text-[var(--dsh-text-primary)]"
                    }`}
                  >
                    {isConnected ? "연결됨" : "꺼짐"}
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
