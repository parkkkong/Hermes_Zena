import React, { useEffect, useRef, useState, useCallback } from "react";
import { Message } from "@/features/messages/messages";
import { MessageImages } from "./imageAttachments";
import { TextButton } from "./textButton";
import { IconButton } from "./iconButton";
import { IconTrash, IconX } from "./workspace/sidebar/SidebarIcons";
import { cleanDisplayMessage } from "@/utils/textSanitizer";

type SessionMeta = {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  message_count: number;
};

type Props = {
  messages: Message[];
  onSaveAndNewChat?: () => Promise<void>;
  onLoadSession?: (messages: Message[], sessionId?: string) => void;
  onClose?: () => void;
};

export const ChatLog = ({ messages, onSaveAndNewChat, onLoadSession, onClose }: Props) => {
  const [tab, setTab] = useState<"current" | "history">("current");
  const [sessions, setSessions] = useState<SessionMeta[]>([]);
  const [selectedSessionDetail, setSelectedSessionDetail] = useState<{
    id: string;
    title: string;
    messages: Message[];
    created_at: string;
  } | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const chatScrollRef = useRef<HTMLDivElement>(null);

  // ESC 키로 창 닫기
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose?.();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  // 세션 목록 불러오기
  const fetchSessions = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch("/api/sessions");
      if (res.ok) {
        const data = await res.json();
        setSessions(data.sessions || []);
      }
    } catch (e) {
      console.error("세션 목록 로드 실패:", e);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (tab === "history") {
      fetchSessions();
    }
  }, [tab, fetchSessions]);

  useEffect(() => {
    if (tab === "current") {
      chatScrollRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }
  }, [messages, tab]);

  // 현재 대화 저장하고 새 대화 시작 -> 즉시 대화창으로 넘어가도록 개선
  const handleSaveAndNew = async () => {
    if (isSaving) return;
    setIsSaving(true);

    // 즉시 기록 창을 닫아 지체 없이 메인 대화창으로 전환
    if (onClose) {
      onClose();
    }

    // 대화 입력창으로 즉시 포커스 이동
    setTimeout(() => {
      const inputEl = document.querySelector('input[type="text"], textarea') as HTMLInputElement | HTMLTextAreaElement | null;
      inputEl?.focus();
    }, 60);

    try {
      if (onSaveAndNewChat) {
        await onSaveAndNewChat();
      }
    } catch (e) {
      console.error("새 대화 시작 실패:", e);
    } finally {
      setIsSaving(false);
    }
  };

  // 과거 세션 상세 조회
  const handleViewSessionDetail = async (id: string) => {
    setIsLoading(true);
    try {
      const res = await fetch(`/api/sessions/${id}`);
      if (res.ok) {
        const data = await res.json();
        setSelectedSessionDetail(data);
      }
    } catch (e) {
      console.error("세션 상세 로드 실패:", e);
    } finally {
      setIsLoading(false);
    }
  };

  // 과거 세션 불러오기 (현재 대화로 이어하기)
  const handleLoadSessionToCurrent = (sessionMessages: Message[], sessionId?: string) => {
    if (onLoadSession) {
      onLoadSession(sessionMessages, sessionId);
      setSelectedSessionDetail(null);
      setTab("current");
    }
  };

  // 세션 삭제
  const handleDeleteSession = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm("이 대화 기록을 SQLite 데이터베이스에서 완전히 삭제할까요?")) return;

    try {
      const res = await fetch(`/api/sessions/${id}`, { method: "DELETE" });
      if (res.ok) {
        if (selectedSessionDetail?.id === id) {
          setSelectedSessionDetail(null);
        }
        await fetchSessions();
      }
    } catch (e) {
      console.error("세션 삭제 실패:", e);
    }
  };

  return (
    <>
      {/* 백드롭 오버레이 (바깥 클릭 시 닫기) */}
      <div 
        onClick={onClose} 
        className="fixed inset-0 z-20 bg-black/40 backdrop-blur-sm"
        style={{ WebkitAppRegion: "no-drag" }}
      />
      <div 
        className="absolute top-0 right-0 z-30 w-full sm:w-[460px] h-[100svh] flex flex-col shadow-2xl transition-all duration-300 select-none"
        style={{
          WebkitAppRegion: "no-drag",
          background: "rgba(17, 16, 26, 0.96)",
          backdropFilter: "blur(24px)",
          WebkitBackdropFilter: "blur(24px)",
          borderLeft: "1px solid rgba(255, 255, 255, 0.10)",
        }}
      >
        {/* 상단 탭 헤더: 3등분 탭 (과거 대화 | 현재 대화 | 새 대화) + 맨 우측 정사각형 닫기 버튼 */}
        <div
          className="pt-20 px-16 pb-14 flex items-center gap-10"
          style={{
            background: "rgba(255, 255, 255, 0.02)",
            borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
          }}
        >
          {/* 3등분 세그먼트 탭 */}
          <div
            className="flex-1 flex items-center select-none"
            style={{
              padding: 4,
              gap: 4,
              borderRadius: 12,
              background: "rgba(255, 255, 255, 0.04)",
              border: "1px solid rgba(255, 255, 255, 0.08)",
            }}
          >
            {/* 1. 과거 대화 */}
            <button
              type="button"
              onClick={() => setTab("history")}
              style={{
                border: "none",
                borderRadius: 9,
                padding: "7px 8px",
                gap: 6,
                background: tab === "history" ? "linear-gradient(135deg, #ff5c8a 0%, #e11d48 100%)" : "transparent",
                color: tab === "history" ? "#ffffff" : "rgba(255, 255, 255, 0.65)",
              }}
              className="flex-1 text-sm font-bold transition-all cursor-pointer flex items-center justify-center whitespace-nowrap hover:text-white"
              title="과거 저장된 대화 목록 보기"
            >
              <span>과거 대화</span>
              {sessions.length > 0 && (
                <span
                  style={{
                    padding: "1px 7px",
                    borderRadius: 999,
                    fontSize: 11,
                    background: tab === "history" ? "rgba(0, 0, 0, 0.25)" : "rgba(255, 255, 255, 0.10)",
                    color: tab === "history" ? "#ffffff" : "rgba(255, 255, 255, 0.72)",
                  }}
                  className="font-mono"
                >
                  {sessions.length}
                </span>
              )}
            </button>

            {/* 2. 현재 대화 */}
            <button
              type="button"
              onClick={() => {
                setTab("current");
                setSelectedSessionDetail(null);
              }}
              style={{
                border: "none",
                borderRadius: 9,
                padding: "7px 8px",
                gap: 6,
                background: tab === "current" ? "linear-gradient(135deg, #ff5c8a 0%, #e11d48 100%)" : "transparent",
                color: tab === "current" ? "#ffffff" : "rgba(255, 255, 255, 0.65)",
              }}
              className="flex-1 text-sm font-bold transition-all cursor-pointer flex items-center justify-center whitespace-nowrap hover:text-white"
              title="현재 진행 중인 대화 보기"
            >
              <span>현재 대화</span>
              <span
                style={{
                  padding: "1px 7px",
                  borderRadius: 999,
                  fontSize: 11,
                  background: tab === "current" ? "rgba(0, 0, 0, 0.25)" : "rgba(255, 255, 255, 0.10)",
                  color: tab === "current" ? "#ffffff" : "rgba(255, 255, 255, 0.72)",
                }}
                className="font-mono"
              >
                {messages.length}
              </span>
            </button>

            {/* 3. 새 대화 */}
            <button
              type="button"
              onClick={handleSaveAndNew}
              disabled={isSaving}
              style={{
                border: "none",
                borderRadius: 9,
                padding: "7px 8px",
                background: "transparent",
                color: "rgba(255, 255, 255, 0.72)",
              }}
              className="flex-1 text-sm font-bold hover:text-white hover:bg-white/10 active:scale-95 transition-all cursor-pointer flex items-center justify-center whitespace-nowrap disabled:opacity-50"
              title="현재 대화를 저장하고 새 대화 시작"
            >
              <span>{isSaving ? "저장 중..." : "새 대화"}</span>
            </button>
          </div>

          {/* 맨 우측: 닫기 버튼 */}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              style={{
                width: 36,
                height: 36,
                borderRadius: 10,
                background: "rgba(255, 255, 255, 0.06)",
                border: "1px solid rgba(255, 255, 255, 0.12)",
                color: "rgba(255, 255, 255, 0.8)",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
                flexShrink: 0,
              }}
              className="hover:bg-white/15 hover:text-white active:scale-95 transition-all"
              title="닫기 (ESC)"
            >
              <IconX size={15} />
            </button>
          )}
        </div>

      {/* 탭 1: 진행 중인 대화 */}
      {tab === "current" && (
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* 상단 보조 정보 바 */}
          <div className="px-16 py-8 bg-black/20 border-b border-white/5 flex justify-between items-center text-[11px] text-white/40 font-mono">
            <span>대화 기록</span>
            <span>Hermes 최근 15문맥 전송</span>
          </div>

          {/* 대화 목록 */}
          <div className="flex-1 px-16 py-16 overflow-y-auto custom-scrollbar">
            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-white/40 typography-14">
                <p>아직 진행 중인 대화가 없습니다.</p>
                <p className="typography-12 mt-4 text-white/30">캐릭터에게 말을 걸어보세요!</p>
              </div>
            ) : (
              messages.map((msg, i) => (
                <div key={i} ref={messages.length - 1 === i ? chatScrollRef : null}>
                  <MessageImages images={msg.images} />
                  <Chat role={msg.role} message={msg.content} />
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* 탭 2: 과거 대화 목록 (SQLite DB 세션) */}
      {tab === "history" && (
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* 과거 세션 상세 열람 모드 */}
          {selectedSessionDetail ? (
            <div className="flex-1 flex flex-col overflow-hidden">
              <div
                className="flex items-center justify-between"
                style={{
                  padding: "10px 16px",
                  background: "rgba(0, 0, 0, 0.25)",
                  borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
                }}
              >
                <button
                  type="button"
                  onClick={() => setSelectedSessionDetail(null)}
                  style={{
                    border: "1px solid rgba(255, 255, 255, 0.12)",
                    borderRadius: 9,
                    padding: "5px 10px",
                    background: "rgba(255, 255, 255, 0.05)",
                    color: "rgba(255, 255, 255, 0.8)",
                    fontSize: 12.5,
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                  className="hover:text-white hover:bg-white/10 transition-all"
                >
                  ← 목록으로
                </button>
                <button
                  type="button"
                  onClick={() => handleLoadSessionToCurrent(selectedSessionDetail.messages, selectedSessionDetail.id)}
                  style={{
                    border: "1px solid rgba(255, 160, 180, 0.4)",
                    borderRadius: 9,
                    padding: "6px 12px",
                    background: "linear-gradient(135deg, #ff5c8a 0%, #e11d48 100%)",
                    color: "#ffffff",
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: "pointer",
                    boxShadow: "0 4px 12px rgba(244, 63, 94, 0.25)",
                  }}
                  className="hover:brightness-110 active:scale-95 transition-all"
                >
                  이 대화 이어하기
                </button>
              </div>
              <div
                style={{
                  padding: "10px 16px",
                  background: "rgba(255, 255, 255, 0.03)",
                  borderBottom: "1px solid rgba(255, 255, 255, 0.06)",
                }}
              >
                <h4 className="text-[13.5px] font-bold text-white truncate">
                  {selectedSessionDetail.title}
                </h4>
                <div className="text-[11px] text-white/45 mt-1">
                  {selectedSessionDetail.created_at} · 총 {selectedSessionDetail.messages.length}개 대화
                </div>
              </div>
              <div className="flex-1 px-16 py-16 overflow-y-auto custom-scrollbar">
                {selectedSessionDetail.messages.map((msg, i) => (
                  <React.Fragment key={i}>
                    <MessageImages images={msg.images} />
                    <Chat role={msg.role} message={msg.content} />
                  </React.Fragment>
                ))}
              </div>
            </div>
          ) : (
            /* 세션 목록 뷰 */
            <div className="flex-1 px-16 py-16 overflow-y-auto custom-scrollbar">
              {isLoading ? (
                <div className="h-full flex items-center justify-center text-white/50 typography-14">
                  세션 목록을 불러오는 중...
                </div>
              ) : sessions.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-white/40 typography-14 text-center px-20">
                  <p>저장된 과거 대화 세션이 없습니다.</p>
                  <p className="typography-12 mt-6 text-white/30">
                    현재 대화 탭에서 &apos;새 대화&apos;를 누르면 자동으로 여기에 저장됩니다.
                  </p>
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {sessions.map((session) => (
                    <div
                      key={session.id}
                      onClick={() => handleViewSessionDetail(session.id)}
                      style={{
                        padding: "12px 14px",
                        borderRadius: 14,
                        background: "rgba(255, 255, 255, 0.04)",
                        border: "1px solid rgba(255, 255, 255, 0.09)",
                        boxShadow: "0 4px 16px rgba(0, 0, 0, 0.18)",
                        cursor: "pointer",
                      }}
                      className="hover:bg-white/[0.08] hover:border-[#FF617F]/45 transition-all duration-150 group"
                    >
                      <div className="flex justify-between items-center" style={{ gap: 8 }}>
                        <h4 className="text-[13.5px] font-semibold text-white/90 group-hover:text-[#ff8da3] transition-colors truncate flex-1">
                          {session.title}
                        </h4>
                        <button
                          type="button"
                          onClick={(e) => handleDeleteSession(session.id, e)}
                          title="삭제"
                          style={{
                            width: 26,
                            height: 26,
                            borderRadius: 7,
                            border: "none",
                            background: "transparent",
                            color: "rgba(255, 255, 255, 0.42)",
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            cursor: "pointer",
                            flexShrink: 0,
                          }}
                          className="hover:text-rose-400 hover:bg-rose-500/15 transition-all"
                        >
                          <IconTrash size={13} />
                        </button>
                      </div>
                      <div className="flex justify-between items-center" style={{ marginTop: 8 }}>
                        <span className="font-mono text-[11px] text-white/45">{session.created_at}</span>
                        <span
                          style={{
                            padding: "2px 8px",
                            borderRadius: 999,
                            background: "rgba(255, 255, 255, 0.08)",
                            border: "1px solid rgba(255, 255, 255, 0.10)",
                            color: "rgba(255, 255, 255, 0.72)",
                            fontSize: 11,
                          }}
                          className="font-mono font-semibold"
                        >
                          {session.message_count}개
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <style jsx>{`
        .custom-scrollbar::-webkit-scrollbar {
          width: 6px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: rgba(255, 255, 255, 0.05);
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: rgba(255, 255, 255, 0.18);
          border-radius: 10px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover {
          background: rgba(255, 255, 255, 0.3);
        }
      `}</style>
      </div>
    </>
  );
};

const Chat = ({ role, message }: { role: string; message: string }) => {
  const isAssistant = role === "assistant";

  // URL 하이퍼링크 및 표정/의태어 태그 정제
  const renderMessageWithLinks = (text: string) => {
    const urlRegex = /(https?:\/\/[^\s]+)/g;
    const cleanText = cleanDisplayMessage(text);

    return cleanText.split(urlRegex).map((part, i) => {
      if (part.match(urlRegex)) {
        return (
          <a
            key={i}
            href={part}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#FF617F] underline hover:text-[#FF8DA3] transition-colors break-all"
          >
            {part}
          </a>
        );
      }
      return part;
    });
  };

  return (
    <div
      style={{
        marginBottom: 16,
        display: "flex",
        gap: 10,
        flexDirection: isAssistant ? "row" : "row-reverse",
        alignItems: "flex-start",
      }}
    >
      {/* 아바타 / 사용자 아이콘 */}
      {isAssistant ? (
        <div
          style={{
            width: 34,
            height: 34,
            borderRadius: 999,
            overflow: "hidden",
            flexShrink: 0,
            marginTop: 2,
            border: "1.5px solid rgba(255, 97, 127, 0.55)",
            background: "#1c1a24",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            boxShadow: "0 4px 12px rgba(0, 0, 0, 0.3)",
          }}
        >
          <img src="/zena-avatar.png" alt="ZENA" className="w-full h-full object-cover scale-110" />
        </div>
      ) : (
        <div
          style={{
            width: 34,
            height: 34,
            borderRadius: 999,
            overflow: "hidden",
            flexShrink: 0,
            marginTop: 2,
            border: "1px solid rgba(255, 255, 255, 0.16)",
            background: "linear-gradient(135deg, rgba(255, 92, 138, 0.32), rgba(168, 85, 247, 0.32))",
            color: "#ffffff",
            fontSize: 11,
            fontWeight: 700,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            boxShadow: "0 4px 12px rgba(0, 0, 0, 0.25)",
          }}
        >
          나
        </div>
      )}

      {/* 말풍선 컨테이너 */}
      <div
        style={{
          maxWidth: "80%",
          display: "flex",
          flexDirection: "column",
          alignItems: isAssistant ? "flex-start" : "flex-end",
        }}
      >
        <div
          style={{
            fontSize: 10.5,
            color: "rgba(255, 255, 255, 0.45)",
            marginBottom: 5,
            padding: "0 4px",
            fontWeight: 500,
          }}
        >
          {isAssistant ? "제나 (ZENA)" : "나"}
        </div>
        <div
          style={{
            userSelect: "text",
            padding: "10px 14px",
            fontSize: 13.5,
            lineHeight: 1.58,
            wordBreak: "break-word",
            boxShadow: "0 6px 20px rgba(0, 0, 0, 0.22)",
            borderRadius: isAssistant ? "4px 16px 16px 16px" : "16px 4px 16px 16px",
            background: isAssistant
              ? "rgba(255, 255, 255, 0.06)"
              : "linear-gradient(135deg, rgba(255, 92, 138, 0.26) 0%, rgba(225, 29, 72, 0.20) 100%)",
            border: isAssistant
              ? "1px solid rgba(255, 255, 255, 0.11)"
              : "1px solid rgba(255, 120, 155, 0.36)",
            color: isAssistant ? "rgba(243, 244, 246, 0.94)" : "#fff5f7",
          }}
          className="select-text"
        >
          <div className="whitespace-pre-wrap">{renderMessageWithLinks(message)}</div>
        </div>
      </div>
    </div>
  );
};
