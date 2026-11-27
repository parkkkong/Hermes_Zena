import React, { useEffect, useRef, useState, useCallback } from "react";
import { Message } from "@/features/messages/messages";
import { TextButton } from "./textButton";
import { IconButton } from "./iconButton";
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
        className="absolute top-0 right-0 z-30 w-full sm:w-[460px] h-[100svh] bg-[#14131d]/95 backdrop-blur-xl border-l border-white/10 flex flex-col shadow-2xl transition-all duration-300 select-none"
        style={{ WebkitAppRegion: "no-drag" }}
      >
        {/* 상단 탭 헤더: 3등분 탭 (과거 대화 | 현재 대화 | 새 대화) + 맨 우측 정사각형 닫기 버튼 */}
        <div className="pt-20 px-16 pb-14 border-b border-white/10 flex items-center gap-10 bg-black/30">
          {/* 3등분 세그먼트 탭 */}
          <div className="flex-1 flex items-center p-3 bg-black/40 rounded-12 border border-white/10 select-none gap-4">
            {/* 1. 과거 대화 */}
            <button
              type="button"
              onClick={() => setTab("history")}
              className={`flex-1 py-8 px-4 rounded-8 text-sm font-bold transition-all cursor-pointer flex items-center justify-center gap-5 whitespace-nowrap ${
                tab === "history"
                  ? "bg-[#FF617F] text-white shadow-sm"
                  : "text-white/60 hover:text-white hover:bg-white/5"
              }`}
              title="과거 저장된 대화 목록 보기"
            >
              <span>과거 대화</span>
              {sessions.length > 0 && (
                <span className={`px-5 py-0.5 rounded-full text-[11px] font-mono ${
                  tab === "history" ? "bg-black/25 text-white" : "bg-white/10 text-white/70"
                }`}>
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
              className={`flex-1 py-8 px-4 rounded-8 text-sm font-bold transition-all cursor-pointer flex items-center justify-center gap-5 whitespace-nowrap ${
                tab === "current"
                  ? "bg-[#FF617F] text-white shadow-sm"
                  : "text-white/60 hover:text-white hover:bg-white/5"
              }`}
              title="현재 진행 중인 대화 보기"
            >
              <span>현재 대화</span>
              <span className={`px-5 py-0.5 rounded-full text-[11px] font-mono ${
                tab === "current" ? "bg-black/25 text-white" : "bg-white/10 text-white/70"
              }`}>
                {messages.length}
              </span>
            </button>

            {/* 3. 새 대화 */}
            <button
              type="button"
              onClick={handleSaveAndNew}
              disabled={isSaving}
              className="flex-1 py-8 px-4 rounded-8 text-sm font-bold text-white/70 hover:text-white hover:bg-white/10 active:scale-95 transition-all cursor-pointer flex items-center justify-center whitespace-nowrap disabled:opacity-50"
              title="현재 대화를 저장하고 새 대화 시작"
            >
              <span>{isSaving ? "저장 중..." : "새 대화"}</span>
            </button>
          </div>

          {/* 맨 우측: 정사각형 닫기 버튼 (설정창 참조) */}
          {onClose && (
            <IconButton
              iconName="24/Close"
              isProcessing={false}
              onClick={onClose}
              className="!w-[38px] !h-[38px] !min-w-[38px] !p-0 !rounded-12 !bg-white/10 hover:!bg-white/20 !text-white/80 hover:!text-white border border-white/15 flex items-center justify-center shrink-0 cursor-pointer shadow-sm active:scale-95 mr-0"
              title="닫기 (ESC)"
            />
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
                  onClick={() => handleLoadSessionToCurrent(selectedSessionDetail.messages, selectedSessionDetail.id)}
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
                      className="p-14 bg-white/[0.04] hover:bg-white/[0.08] rounded-14 border border-white/10 hover:border-[#FF617F]/40 cursor-pointer transition-all duration-200 group shadow-sm"
                    >
                      <div className="flex justify-between items-start gap-8">
                        <h4 className="typography-14 font-bold text-white group-hover:text-[#FF617F] transition-colors truncate flex-1">
                          {session.title}
                        </h4>
                        <button
                          onClick={(e) => handleDeleteSession(session.id, e)}
                          title="삭제"
                          className="w-24 h-24 rounded-6 flex items-center justify-center text-white/40 hover:text-red-400 hover:bg-red-500/10 transition-all text-xs cursor-pointer"
                        >
                          ✕
                        </button>
                      </div>
                      <div className="mt-8 flex justify-between items-center typography-12 text-white/50">
                        <span className="font-mono text-[11px]">{session.created_at}</span>
                        <span className="px-8 py-2 rounded-full bg-white/10 font-bold text-white/70 text-[11px] font-mono">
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
    <div className={`my-12 flex gap-10 ${isAssistant ? "flex-row justify-start" : "flex-row-reverse justify-start"}`}>
      {/* 아바타 / 사용자 아이콘 */}
      {isAssistant ? (
        <div className="w-[34px] h-[34px] rounded-full border border-[#FF617F]/50 bg-[#1c1a24] shadow-sm overflow-hidden shrink-0 flex items-center justify-center mt-1">
          <img src="/zena-avatar.png" alt="ZENA" className="w-full h-full object-cover scale-110" />
        </div>
      ) : (
        <div className="w-[34px] h-[34px] rounded-full border border-[#FF617F]/30 bg-gradient-to-tr from-[#3b2742] to-[#5d3b66] text-white font-bold text-[11px] flex items-center justify-center shrink-0 mt-1 shadow-sm">
          나
        </div>
      )}

      {/* 말풍선 컨테이너 */}
      <div className={`max-w-[82%] flex flex-col ${isAssistant ? "items-start" : "items-end"}`}>
        <div className="text-[10px] text-white/40 mb-3 px-4 font-mono font-medium">
          {isAssistant ? "제나 (ZENA)" : "나"}
        </div>
        <div
          style={{ userSelect: "text" }}
          className={`px-14 py-10 rounded-2xl text-[13px] leading-relaxed shadow-sm select-text break-words ${
            isAssistant
              ? "bg-[#1f1e2c] text-[#f2f1f6] border border-white/10 rounded-tl-sm"
              : "bg-[#2b2238] text-[#fbfaff] border border-[#a87db8]/30 rounded-tr-sm"
          }`}
        >
          <div className="whitespace-pre-wrap">{renderMessageWithLinks(message)}</div>
        </div>
      </div>
    </div>
  );
};
