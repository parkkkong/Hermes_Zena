import React, { useMemo, useState } from "react";
import { IconChat, IconPlus, IconTrash } from "./SidebarIcons";
import {
  SidebarEmptyState,
  SidebarPanelHeader,
  SidebarSearchInput,
} from "./SidebarPrimitives";

export type SessionMeta = {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  message_count: number;
};

type Props = {
  sessions: SessionMeta[];
  currentSessionId: string | null;
  onSelectSession: (id: string) => void;
  onPrefetchSession?: (id: string) => void;
  onNewChat: () => void;
  onDeleteSession: (id: string, e: React.MouseEvent) => void;
};

type DateGroupKey = "today" | "yesterday" | "week" | "older";

const GROUP_LABELS: Record<DateGroupKey, string> = {
  today: "오늘",
  yesterday: "어제",
  week: "최근 7일",
  older: "이전 대화",
};

function getDateGroup(dateStr?: string): DateGroupKey {
  if (!dateStr) return "today";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return "older";

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfTarget = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.floor((startOfToday - startOfTarget) / (1000 * 60 * 60 * 24));

  if (diffDays <= 0) return "today";
  if (diffDays === 1) return "yesterday";
  if (diffDays <= 7) return "week";
  return "older";
}

function formatRelativeTime(dateStr?: string): string {
  if (!dateStr) return "방금";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return "방금";

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfTarget = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

  if (startOfTarget >= startOfToday) {
    return d.toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false });
  }
  return d.toLocaleDateString("ko-KR", { month: "numeric", day: "numeric" });
}

export const ChatHistoryPanel = ({
  sessions,
  currentSessionId,
  onSelectSession,
  onPrefetchSession,
  onNewChat,
  onDeleteSession,
}: Props) => {
  const [searchQuery, setSearchQuery] = useState("");

  const uniqueSessions = useMemo(() => {
    const seen = new Set<string>();
    return sessions.filter((s) => {
      if (!s || !s.id || seen.has(s.id)) return false;
      seen.add(s.id);
      return true;
    });
  }, [sessions]);

  const filteredSessions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return uniqueSessions;
    return uniqueSessions.filter((s) =>
      (s.title || "새로운 대화").toLowerCase().includes(q)
    );
  }, [uniqueSessions, searchQuery]);

  const groupedSessions = useMemo(() => {
    const groups: Record<DateGroupKey, SessionMeta[]> = {
      today: [],
      yesterday: [],
      week: [],
      older: [],
    };
    filteredSessions.forEach((s) => {
      const key = getDateGroup(s.updated_at || s.created_at);
      groups[key].push(s);
    });
    return (["today", "yesterday", "week", "older"] as DateGroupKey[])
      .map((key) => ({ key, label: GROUP_LABELS[key], items: groups[key] }))
      .filter((g) => g.items.length > 0);
  }, [filteredSessions]);

  return (
    <div className="flex flex-col h-full bg-transparent">
      <SidebarPanelHeader
        title="대화 기록"
        count={uniqueSessions.length}
        action={
          <button
            type="button"
            onClick={onNewChat}
            className="h-[28px] px-[10px] rounded-[8px] text-[11.5px] font-semibold flex items-center gap-1 transition-all active:scale-95 cursor-pointer hover:brightness-110"
            style={{
              border: "1px solid var(--zena-pink-border, rgba(255,92,138,0.45))",
              backgroundColor: "var(--zena-pink-bg, rgba(255,92,138,0.12))",
              color: "var(--zena-pink, #ff5c8a)",
            }}
          >
            <IconPlus size={13} />
            <span>새 대화</span>
          </button>
        }
      />

      <div className="px-[12px] pt-[10px] pb-[6px] shrink-0">
        <SidebarSearchInput
          value={searchQuery}
          onChange={setSearchQuery}
          placeholder="대화 검색..."
        />
      </div>

      <div
        className="flex-1 overflow-y-auto scroll-hidden px-[10px] py-[6px] flex flex-col gap-3"
        style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
      >
        {uniqueSessions.length === 0 ? (
          <SidebarEmptyState
            icon={<IconChat size={18} />}
            title="저장된 대화가 없습니다"
            description="새 대화를 시작하면 이곳에 대화 기록이 자동으로 쌓입니다."
          />
        ) : groupedSessions.length === 0 ? (
          <SidebarEmptyState
            icon={<IconChat size={18} />}
            title="검색 결과가 없습니다"
            description={`"${searchQuery}"와 일치하는 대화 기록을 찾지 못했습니다.`}
          />
        ) : (
          groupedSessions.map((group) => (
            <div key={group.key} className="flex flex-col gap-[3px]">
              <div className="px-[8px] pb-[2px] text-[10.5px] font-semibold tracking-wider text-[var(--dsh-text-muted)] uppercase">
                {group.label}
              </div>
              {group.items.map((s) => {
                const isCurrent = currentSessionId === s.id;
                const timeStr = formatRelativeTime(s.updated_at || s.created_at);

                return (
                  <div
                    key={s.id}
                    onClick={() => onSelectSession(s.id)}
                    onMouseEnter={() => onPrefetchSession?.(s.id)}
                    className={`group relative px-[12px] py-[9px] rounded-[10px] border cursor-pointer transition-all flex flex-col gap-[3px] ${
                      isCurrent
                        ? "shadow-sm"
                        : "border-transparent hover:bg-[var(--dsh-surface-hover)]"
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
                    {isCurrent && (
                      <span
                        className="absolute left-0 top-[8px] bottom-[8px] w-[3px] rounded-r-full"
                        style={{ backgroundColor: "var(--zena-pink, #ff5c8a)" }}
                      />
                    )}

                    <div className="flex items-center justify-between gap-2 min-w-0">
                      <span
                        className="text-[13px] font-semibold truncate flex-1"
                        style={{
                          color: isCurrent
                            ? "var(--zena-pink, #ff5c8a)"
                            : "var(--dsh-text-primary)",
                        }}
                      >
                        {s.title || "새로운 대화"}
                      </span>

                      <button
                        type="button"
                        onClick={(e) => onDeleteSession(s.id, e)}
                        className="opacity-0 group-hover:opacity-100 w-[22px] h-[22px] rounded-[6px] flex items-center justify-center text-[var(--dsh-text-muted)] hover:text-rose-400 hover:bg-[var(--dsh-surface-hover)] transition-all shrink-0"
                        title="세션 삭제"
                      >
                        <IconTrash size={13} />
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5 text-[11px] text-[var(--dsh-text-muted)]">
                      <span>{s.message_count || 0}개 메시지</span>
                      <span>·</span>
                      <span>{timeStr}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          ))
        )}
      </div>
    </div>
  );
};
