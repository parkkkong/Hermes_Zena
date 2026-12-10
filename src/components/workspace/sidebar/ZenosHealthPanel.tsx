import React, { useCallback, useEffect, useState } from "react";
import { ZenosNode, ZenosNodeHealthStatus } from "@/types/workspace";
import { IconCpu, IconRefresh } from "./SidebarIcons";
import { SidebarEmptyState, SidebarPanelHeader } from "./SidebarPrimitives";

const COLUMN_DEFS: Array<{ status: ZenosNodeHealthStatus; label: string; dotClass: string }> = [
  { status: "healthy", label: "정상", dotClass: "bg-emerald-400" },
  { status: "unhealthy", label: "비정상", dotClass: "bg-rose-400" },
];

type ToastState = { message: string } | null;

/** ISO 타임스탬프를 "MM-DD HH:mm"으로 줄여 보여준다. 못 읽으면 원문 그대로. */
function formatCheckedAt(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value || "-";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export const ZenosHealthPanel = () => {
  const [nodes, setNodes] = useState<ZenosNode[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [toast, setToast] = useState<ToastState>(null);

  const fetchNodes = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch("/api/zenos/health");
      const data = await res.json();
      setNodes(data.nodes || []);
      if (data.warning) {
        setToast({ message: data.warning });
      }
    } catch (error) {
      console.error("[ZenosHealthPanel] 노드 상태 조회 실패:", error);
      setToast({ message: "MCP 노드 상태를 불러오지 못했습니다." });
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchNodes();
  }, [fetchNodes]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  return (
    <div className="flex flex-col h-full bg-transparent">
      <SidebarPanelHeader
        title="MCP 노드 상태"
        count={nodes.length}
        subtitle="zenos-self-ops-mcp registry.json 기준"
        action={
          <button
            type="button"
            onClick={fetchNodes}
            className="h-[28px] px-[9px] rounded-[8px] text-[11px] font-medium bg-[var(--dsh-surface-subtle)] hover:bg-[var(--dsh-surface-hover)] border border-[var(--dsh-border-subtle)] text-[var(--dsh-text-secondary)] hover:text-[var(--dsh-text-primary)] flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer"
            title="registry.json 다시 읽기"
          >
            <IconRefresh size={12} className={isLoading ? "animate-spin" : ""} />
            <span>새로고침</span>
          </button>
        }
      />

      {toast && (
        <div className="mx-[12px] mt-[10px] px-[10px] py-[8px] rounded-[10px] bg-[var(--dsh-surface-subtle)] border border-[var(--dsh-border-subtle)] text-[11px] text-[var(--dsh-text-secondary)] leading-snug">
          {toast.message}
        </div>
      )}

      <div
        className="flex-1 overflow-y-auto scroll-hidden p-[10px] flex flex-col gap-[14px]"
        style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
      >
        {nodes.length === 0 ? (
          <SidebarEmptyState
            icon={<IconCpu size={18} />}
            title="등록된 노드가 없습니다"
            description="zenos-self-ops-mcp에 노드가 등록되면 여기 표시됩니다."
          />
        ) : (
          COLUMN_DEFS.map((col) => {
            const items = nodes.filter((n) => n.health?.status === col.status);
            return (
              <div key={col.status} className="flex flex-col gap-[6px]">
                <div className="flex items-center gap-[6px] px-[2px]">
                  <span className={`w-[6px] h-[6px] rounded-full ${col.dotClass}`} />
                  <span className="text-[11px] font-semibold text-[var(--dsh-text-secondary)]">
                    {col.label}
                  </span>
                  <span className="font-mono text-[9.5px] text-[var(--dsh-text-muted)]">
                    {items.length}
                  </span>
                </div>

                {items.length === 0 ? (
                  <div className="text-[11px] text-[var(--dsh-text-muted)] px-[2px] pb-[2px]">
                    등록된 노드가 없습니다
                  </div>
                ) : (
                  items.map((node) => (
                    <div
                      key={node.node_id}
                      className="p-[10px] rounded-[11px] border bg-[var(--dsh-card-bg)] border-[var(--dsh-border-subtle)] hover:border-[var(--dsh-border)] transition-all flex flex-col gap-[6px]"
                      title={node.url}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[12.5px] text-[var(--dsh-text-primary)] truncate">
                          {node.node_id}
                        </span>
                        <span className="font-mono text-[9px] px-[5px] py-[0.5px] rounded-[4px] bg-[var(--dsh-surface-subtle)] border border-[var(--dsh-border-subtle)] text-[var(--dsh-text-muted)] shrink-0">
                          {node.health?.status_code ?? "-"}
                        </span>
                      </div>

                      <p className="text-[11px] text-[var(--dsh-text-secondary)] leading-snug line-clamp-2">
                        {node.model_id} · {node.role}
                      </p>

                      <div className="flex items-center gap-[5px] flex-wrap text-[10px] text-[var(--dsh-text-muted)]">
                        <span className="font-mono shrink-0">
                          {node.health?.latency_ms ?? "-"}ms
                        </span>
                        <span>·</span>
                        <span className="font-mono shrink-0">
                          {formatCheckedAt(node.health?.checked_at)}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
