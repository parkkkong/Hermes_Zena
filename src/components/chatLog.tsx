import React, { useEffect, useRef, useState, useCallback } from "react";
import { Message } from "@/features/messages/messages";
import { TextButton } from "./textButton";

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
  onLoadSession?: (messages: Message[]) => void;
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

  // 현재 대화 저장하고 새 대화 시작
  const handleSaveAndNew = async () => {
    if (messages.length === 0 || isSaving) return;
    setIsSaving(true);
    try {
      if (onSaveAndNewChat) {
        await onSaveAndNewChat();
      }
      setTab("history");
      await fetchSessions();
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
  const handleLoadSessionToCurrent = (sessionMessages: Message[]) => {
    if (onLoadSession) {
      onLoadSession(sessionMessages);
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
        className="fixed inset-0 z-20 bg-black/20"
        style={{ WebkitAppRegion: "no-drag" }}
      />
      <div 
        className="absolute top-0 right-0 z-30 w-full sm:w-[460px] h-[100svh] bg-black/60 backdrop-blur-md border-l border-white/10 flex flex-col shadow-2xl transition-all duration-300"
        style={{ WebkitAppRegion: "no-drag" }}
      >
        {/* 상단 탭 헤더 및 닫기 버튼 */}
        <div className="pt-24 px-16 pb-12 border-b border-white/10 flex justify-between items-center bg-black/40 gap-8">
          <div className="flex gap-6 flex-wrap">
            <button
              onClick={() => {
                setTab("current");
                setSelectedSessionDetail(null);
              }}
              className={`px-12 py-6 rounded-full typography-13 font-bold transition-all ${
                tab === "current"
                  ? "bg-[#FF617F] text-white shadow-md shadow-[#FF617F]/30"
                  : "text-white/60 hover:text-white hover:bg-white/10"
              }`}
            >
              진행 중인 대화 ({messages.length})
            </button>
            <button
              onClick={() => setTab("history")}
              className={`px-12 py-6 rounded-full typography-13 font-bold transition-all ${
                tab === "history"
                  ? "bg-[#FF617F] text-white shadow-md shadow-[#FF617F]/30"
                  : "text-white/60 hover:text-white hover:bg-white/10"
              }`}
            >
              과거 대화 목록 {sessions.length > 0 && `(${sessions.length})`}
            </button>
          </div>

          {/* 닫기 버튼 */}
          {onClose && (
            <button
              onClick={onClose}
              className="px-12 py-6 rounded-full bg-white/15 hover:bg-white/25 text-white typography-13 font-bold transition-all flex items-center gap-4 border border-white/20 shadow-md shrink-0 cursor-pointer"
              title="닫기 (ESC)"
            >
              ✕ 닫기
            </button>
          )}
        </div>

      {/* 탭 1: 진행 중인 대화 */}
      {tab === "current" && (
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* 상단 컨트롤 바 */}
          <div className="px-20 py-10 bg-black/20 border-b border-white/5 flex justify-between items-center">
            <span className="typography-12 text-white/50">
              ※ Hermes에는 최근 15개 문맥만 전송됩니다
            </span>
            {messages.length > 0 && onSaveAndNewChat && (
              <button
                onClick={handleSaveAndNew}
                disabled={isSaving}
                className="px-12 py-5 rounded-8 bg-emerald-600/80 hover:bg-emerald-500 text-white typography-12 font-bold shadow transition-all flex items-center gap-6 disabled:opacity-50"
              >
                💾 {isSaving ? "저장 중..." : "보관하고 새 대화"}
              </button>
            )}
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
              <div className="px-20 py-12 bg-black/30 border-b border-white/10 flex items-center justify-between">
                <button
                  onClick={() => setSelectedSessionDetail(null)}
                  className="typography-13 text-white/70 hover:text-white flex items-center gap-4"
                >
                  ◀ 목록으로
                </button>
                <button
                  onClick={() => handleLoadSessionToCurrent(selectedSessionDetail.messages)}
                  className="px-12 py-5 rounded-8 bg-[#FF617F] hover:bg-[#FF4A6E] text-white typography-12 font-bold shadow"
                >
                  🔄 이 대화 이어하기
                </button>
              </div>
              <div className="px-20 py-8 bg-white/5 border-b border-white/5">
                <h4 className="typography-14 font-bold text-white truncate">
                  {selectedSessionDetail.title}
                </h4>
                <div className="typography-12 text-white/40">
                  {selectedSessionDetail.created_at} · 총 {selectedSessionDetail.messages.length}개 대화
                </div>
              </div>
              <div className="flex-1 px-16 py-16 overflow-y-auto custom-scrollbar">
                {selectedSessionDetail.messages.map((msg, i) => (
                  <Chat key={i} role={msg.role} message={msg.content} />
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
                    현재 대화 탭에서 &apos;보관하고 새 대화&apos;를 누르거나 대화 기록 초기화 시 자동으로 여기에 저장됩니다.
                  </p>
                </div>
              ) : (
                <div className="flex flex-col gap-10">
                  {sessions.map((session) => (
                    <div
                      key={session.id}
                      onClick={() => handleViewSessionDetail(session.id)}
                      className="p-14 bg-white/10 hover:bg-white/15 rounded-12 border border-white/10 cursor-pointer transition-all duration-200 group"
                    >
                      <div className="flex justify-between items-start gap-8">
                        <h4 className="typography-14 font-bold text-white group-hover:text-[#FF617F] transition-colors truncate flex-1">
                          {session.title}
                        </h4>
                        <button
                          onClick={(e) => handleDeleteSession(session.id, e)}
                          title="삭제"
                          className="opacity-40 group-hover:opacity-100 hover:text-red-400 text-white/70 p-4 transition-all"
                        >
                          🗑️
                        </button>
                      </div>
                      <div className="mt-8 flex justify-between items-center typography-12 text-white/50">
                        <span>{session.created_at}</span>
                        <span className="px-8 py-2 rounded-full bg-white/10 font-bold text-white/70">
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
          background: rgba(255, 255, 255, 0.2);
          border-radius: 10px;
        }
      `}</style>
      </div>
    </>
  );
};

const Chat = ({ role, message }: { role: string; message: string }) => {
  const isAssistant = role === "assistant";
  const roleColor = isAssistant ? "bg-[#FF617F] text-white" : "bg-emerald-600 text-white";
  const offsetX = isAssistant ? "pr-32" : "pl-32";

  // URL 하이퍼링크 변환
  const renderMessageWithLinks = (text: string) => {
    const urlRegex = /(https?:\/\/[^\s]+)/g;
    const cleanText = text.replace(/\[([a-zA-Z]*?)\]/g, "");
    
    return cleanText.split(urlRegex).map((part, i) => {
      if (part.match(urlRegex)) {
        return (
          <a
            key={i}
            href={part}
            target="_blank"
            rel="noopener noreferrer"
            className="text-pink-300 underline hover:text-pink-200 transition-colors"
          >
            {part}
          </a>
        );
      }
      return part;
    });
  };

  return (
    <div className={`my-12 ${offsetX}`}>
      <div className={`px-16 py-6 rounded-t-8 font-bold text-xs tracking-wider ${roleColor}`}>
        {isAssistant ? "CHARACTER (ZENA)" : "YOU"}
      </div>
      <div className="px-16 py-12 bg-white/95 rounded-b-8 shadow-sm text-neutral-800">
        <div style={{ userSelect: "text" }} className="typography-14 font-medium whitespace-pre-wrap">
          {renderMessageWithLinks(message)}
        </div>
      </div>
    </div>
  );
};
