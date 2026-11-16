import React, { useRef, useEffect, useState } from "react";
import { Message } from "@/features/messages/messages";
import { Artifact } from "@/types/workspace";

import { cleanDisplayMessage } from "@/utils/textSanitizer";

/**
 * 감정/행동 태그([neutral], [happy] 등), 지문/의태어(*미소*, (웃음) 등) 및 스트리밍 미완성 태그 실시간 정제
 */
export const cleanEmotionTags = (text: string, isStreaming = false): string => {
  return cleanDisplayMessage(text, isStreaming);
};

// DSH 스타일 접이식 도구 실행 카드 컴포넌트
const DshToolCard = ({
  title,
  content,
  status = "done",
  onOpenArtifact,
}: {
  title: string;
  content: string;
  status?: "running" | "done" | "error";
  onOpenArtifact?: () => void;
}) => {
  const [isOpen, setIsOpen] = useState(false);

  const isRunning = status === "running" || title.includes("생성 중") || title.includes("가동 중");
  const isVideo = title.includes("영상") || title.includes("비디오");
  const isImage = title.includes("이미지") || title.includes("그림");

  return (
    <div className="my-2.5 rounded-xl border border-[var(--dsh-border,rgba(143,166,255,0.22))] bg-[var(--dsh-card-bg,rgba(30,32,42,0.85))] overflow-hidden shadow-lg backdrop-blur-md transition-all">
      {/* 카드 헤더 (클릭 시 접힘/펼침 토글) */}
      <div
        onClick={() => setIsOpen(!isOpen)}
        className="px-3.5 py-2.5 flex items-center justify-between cursor-pointer hover:bg-white/5 transition-colors select-none"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="text-base">{isVideo ? "🎬" : isImage ? "🎨" : "⚡"}</span>
          <span className="text-[13px] font-semibold text-[var(--dsh-text-primary,#e8ebf5)] truncate">
            {title}
          </span>
          {isRunning ? (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-blue-500/20 text-blue-400 border border-blue-500/30 flex items-center gap-1 animate-pulse">
              <span className="w-1.5 h-1.5 rounded-full bg-blue-400" />
              연산 가동 중
            </span>
          ) : (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center gap-1">
              <span>✅</span>
              완료
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {onOpenArtifact && !isRunning && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenArtifact();
              }}
              className="px-2.5 py-1 text-[11px] font-medium rounded-lg bg-[var(--dsc-blue,#5f7cf5)]/30 hover:bg-[var(--dsc-blue,#5f7cf5)] text-white border border-[var(--dsc-blue,#5f7cf5)]/50 transition-all flex items-center gap-1"
            >
              <span>📦</span>
              <span>캔버스 열기</span>
            </button>
          )}
          <span className={`text-[12px] text-[var(--dsh-text-secondary,#9aa2c2)] transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`}>
            ▼
          </span>
        </div>
      </div>

      {/* 카드 접이식 상세 내용 */}
      {isOpen && (
        <div className="px-4 py-3 border-t border-[var(--dsh-border,rgba(143,166,255,0.15))] bg-black/20 text-[12px] font-mono text-[var(--dsh-text-secondary,#c4c4d6)] whitespace-pre-wrap leading-relaxed select-text">
          {content}
        </div>
      )}
    </div>
  );
};

type Props = {
  messages: Message[];
  streamingText: string;
  isStreaming: boolean;
  onSendMessage: (text: string) => void;
  onStopStreaming: () => void;
  onOpenArtifact: (artifact: Artifact) => void;
  selectedModelName: string;
  isBodySynced: boolean;
  isTtsEnabled?: boolean;
  onToggleTts?: () => void;
  userName?: string;
  onUpdateUserName?: (name: string) => void;
  tps?: number | null;
  isLoadingSession?: boolean;
};

export const ChatTimeline = ({
  messages,
  streamingText,
  isStreaming,
  onSendMessage,
  onStopStreaming,
  onOpenArtifact,
  selectedModelName,
  isBodySynced,
  isTtsEnabled = true,
  onToggleTts,
  userName = "ZenAbyss",
  onUpdateUserName,
  tps,
  isLoadingSession = false,
}: Props) => {
  const [inputText, setInputText] = useState("");
  const [isNameModalOpen, setIsNameModalOpen] = useState(false);
  const [tempName, setTempName] = useState(userName);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setTempName(userName);
  }, [userName]);

  const handleSaveName = () => {
    const trimmed = tempName.trim();
    if (trimmed && onUpdateUserName) {
      onUpdateUserName(trimmed);
    }
    setIsNameModalOpen(false);
  };

  // 메시지나 스트리밍 텍스트가 바뀔 때 스크롤 맨 아래로 이동
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, streamingText]);

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!inputText.trim() || isStreaming) return;
    onSendMessage(inputText.trim());
    setInputText("");
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  // 텍스트에서 코드 블록(```language ... ```) 감지 및 DSH 카드 분리 렌더러
  const renderMessageContent = (rawContent: string, msgIndex: number) => {
    const content = cleanEmotionTags(rawContent, msgIndex === 9999);

    // 5090 렌더팜 또는 Tool Call 블록 감지
    if (content.includes("RTX 5090") && (content.includes("생성 중") || content.includes("생성 완료") || content.includes("렌더팜"))) {
      const isVideo = content.includes("영상") || content.includes("비디오");
      const title = content.includes("완료")
        ? `✨ [RTX 5090] MiniMax-H3 ${isVideo ? "영상+오디오" : "초고화질 이미지"} 렌더링 완료`
        : `⚡ [RTX 5090] MiniMax-H3 ${isVideo ? "영상" : "이미지"} 생성 중 (B-Node 연산 슬레이브)`;

      return (
        <div className="flex flex-col gap-1 w-full">
          <DshToolCard
            title={title}
            content={content}
            status={content.includes("완료") ? "done" : "running"}
            onOpenArtifact={() => {
              // 최신 미디어 아티팩트 열기 이벤트 트리거
              if (typeof window !== "undefined") {
                const bus = new BroadcastChannel("zena_agent_bus");
                bus.postMessage({ type: "REQ_SNAPSHOT" });
                bus.close();
              }
            }}
          />
        </div>
      );
    }

    const codeBlockRegex = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
    const parts: React.ReactNode[] = [];
    let lastIndex = 0;
    let match;
    let blockIndex = 0;

    while ((match = codeBlockRegex.exec(content)) !== null) {
      // 코드 블록 이전의 일반 텍스트
      if (match.index > lastIndex) {
        parts.push(
          <div key={`text-${lastIndex}`} className="whitespace-pre-wrap leading-relaxed">
            {content.substring(lastIndex, match.index)}
          </div>
        );
      }

      const lang = match[1] || "code";
      const code = match[2];
      const artifactObj: Artifact = {
        id: `art-${msgIndex}-${blockIndex}`,
        title: `${lang.toUpperCase()} 스크립트`,
        type: lang === "html" ? "html" : "code",
        language: lang,
        content: code,
        createdAt: new Date().toISOString(),
      };

      // 코드 블록 및 아티팩트 열기 배너
      parts.push(
        <div key={`code-${blockIndex}`} className="my-3 rounded-xl overflow-hidden border border-[var(--dsh-border,rgba(255,255,255,0.1))] bg-black/40 shadow-lg backdrop-blur-md">
          <div className="px-3.5 py-2 bg-white/5 border-b border-white/5 flex items-center justify-between text-xs font-mono text-[var(--dsh-text-secondary,#c4c4d6)]">
            <span className="flex items-center gap-1.5 font-bold text-[var(--dsh-text-primary,#fff)]">
              <span>💻</span>
              <span>{lang}</span>
            </span>
            <button
              onClick={() => onOpenArtifact(artifactObj)}
              className="px-2.5 py-1 bg-[var(--dsc-blue,#5f7cf5)]/30 hover:bg-[var(--dsc-blue,#5f7cf5)] text-white text-[11px] font-bold rounded-lg transition-all flex items-center gap-1.5 shadow-sm active:scale-95"
            >
              <span>📦</span> 아티팩트 캔버스에서 열기
            </button>
          </div>
          <pre className="p-3 text-xs font-mono text-[var(--dsh-text-primary,#e8ebf5)] overflow-x-auto leading-relaxed select-text">
            <code>{code}</code>
          </pre>
        </div>
      );

      lastIndex = match.index + match[0].length;
      blockIndex++;
    }

    if (lastIndex < content.length) {
      parts.push(
        <div key={`text-${lastIndex}`} className="whitespace-pre-wrap leading-relaxed">
          {content.substring(lastIndex)}
        </div>
      );
    }

    return parts;
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-[var(--dsh-page-bg,#12121a)] text-[var(--dsh-text-primary,#ececf4)] overflow-hidden relative select-none font-sans transition-colors duration-200">
      {/* 1. 상단 52px 서브 헤더 바 (DSH 글래스모피즘) */}
      <div className="h-[52px] flex-none border-b border-[var(--dsh-border,rgba(255,255,255,0.1))] flex items-center justify-between px-6 bg-[var(--dsh-panel-bg,#161622)] backdrop-blur-xl">
        {/* 좌측: 활성 모델 칩 */}
        <span className="inline-flex items-center h-[30px] px-3.5 rounded-full border border-[var(--dsh-border,rgba(255,255,255,0.15))] bg-black/20 text-xs text-[var(--dsh-text-secondary,#c4c4d6)] backdrop-blur-md">
          <span
            className="w-2 h-2 rounded-full mr-2 shadow-[0_0_8px_var(--dsc-blue,#5f7cf5)]"
            style={{ backgroundColor: "var(--dsc-blue, #5f7cf5)" }}
          />
          {selectedModelName ? selectedModelName.split(" ")[0].replace(/[^a-zA-Z0-9_-]/g, "") || "qwen" : "qwen"}
        </span>

        {/* 중앙: 세션 슬로건 */}
        <span className="text-[13px] font-semibold text-[var(--dsh-text-primary,#fff)] tracking-wide flex items-center gap-1.5 opacity-90">
          <span>✨</span>
          <span>ZENA AI AGENT OS</span>
        </span>

        {/* 우측: 5090 상태 칩 & TPS */}
        <div className="flex items-center gap-2">
          {typeof tps === "number" && tps > 0 && (
            <span className="inline-flex items-center gap-1 h-[30px] px-3 rounded-full border border-[var(--dsh-border,rgba(255,255,255,0.15))] bg-black/20 text-[11px] font-mono text-amber-300 backdrop-blur-md">
              <span>⚡</span>
              <span>{tps.toFixed(1)} TPS</span>
            </span>
          )}
          <span className="inline-flex items-center h-[30px] px-3.5 rounded-full border border-[var(--dsh-border,rgba(255,255,255,0.15))] bg-black/20 text-xs text-[var(--dsh-text-secondary,#9a9ab0)] backdrop-blur-md">
            RTX 5090 대기 중
          </span>
        </div>
      </div>

      {/* 2. 대화 메시지 스크롤 영역 (740px 센터링 컨테이너 + 하단 아바타 비간섭 패딩 pb-36) */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-6 py-6 pb-36">
        <div className="w-full max-w-[740px] mx-auto flex flex-col gap-5">
          {isLoadingSession ? (
            <div className="py-24 flex flex-col items-center justify-center gap-3 animate-fadeIn">
              <span 
                className="w-7 h-7 border-2 border-t-transparent rounded-full animate-spin"
                style={{ borderColor: "var(--zena-pink, #ff5c8a)", borderTopColor: "transparent" }}
              />
              <span className="text-xs text-[var(--dsh-text-secondary,#9aa2c2)] font-mono tracking-wider">
                대화 세션 기록을 불러오는 중...
              </span>
            </div>
          ) : messages.length === 0 && !streamingText ? (
            <div className="py-20 flex flex-col items-center justify-center text-center">
              <div
                className="w-16 h-16 rounded-[22px] shadow-2xl mb-4 overflow-hidden border border-[var(--dsc-blue-soft,#8fa6ff)]/50 p-1 bg-white/5 backdrop-blur-xl flex items-center justify-center"
                style={{
                  boxShadow: "0 0 28px rgba(95,124,245,0.3)",
                }}
              >
                <img
                  src="/zena-avatar.png"
                  alt="ZENA"
                  className="w-full h-full object-cover object-top rounded-[18px]"
                />
              </div>
              <div className="text-[18px] font-bold text-[var(--dsh-text-primary,#fff)] mb-2 tracking-wide">
                ZENA AI AGENT OS
              </div>
              <div className="text-[13px] text-[var(--dsh-text-secondary,#9aa2c2)] max-w-sm leading-relaxed">
                제나에게 질문하거나 코드를 요청하세요. 멀티에이전트 워크룸과 RTX 5090 렌더팜이 실시간으로 협업합니다.
              </div>
            </div>
          ) : (
            messages.map((msg, idx) => {
              const isUser = msg.role === "user";
              return isUser ? (
                // 유저 메시지 버블 (DSH 그라데이션 말풍선)
                <div
                  key={idx}
                  className="self-end max-w-[500px] px-4 py-3 rounded-[18px_18px_4px_18px] text-[14px] leading-relaxed dsc-user-bubble shadow-md select-text"
                >
                  {renderMessageContent(msg.content, idx)}
                </div>
              ) : (
                // 어시스턴트(ZENA) 메시지 버블 (좌측 정렬, 아바타 얼굴 + DSH 글래스 카드)
                <div key={idx} className="flex gap-3 max-w-[640px] items-start">
                  <div
                    className="w-[34px] h-[34px] rounded-[12px] overflow-hidden shrink-0 select-none shadow-md mt-0.5 border border-[var(--dsc-pink,#ff8fbd)]/50 p-0.5 bg-white/5"
                    style={{
                      boxShadow: "0 0 12px rgba(255,143,189,0.25)",
                    }}
                  >
                    <img
                      src="/zena-avatar.png"
                      alt="ZENA"
                      className="w-full h-full object-cover object-top rounded-[10px]"
                    />
                  </div>
                  <div className="flex flex-col gap-2 min-w-0 flex-1">
                    <div className="px-4 py-3 rounded-[4px_18px_18px_18px] dsh-glass-card text-[14px] leading-relaxed text-[var(--dsh-text-primary,#ececf4)] shadow-sm select-text">
                      {renderMessageContent(msg.content, idx)}
                    </div>
                  </div>
                </div>
              );
            })
          )}

          {/* 실시간 스트리밍 답변 블록 */}
          {isStreaming && (
            <div className="flex gap-3 max-w-[640px] items-start animate-fadeIn">
              <div
                className="w-[34px] h-[34px] rounded-[12px] overflow-hidden shrink-0 select-none shadow-md animate-pulse mt-0.5 border border-[var(--dsc-pink,#ff8fbd)]/50 p-0.5 bg-white/5"
                style={{
                  boxShadow: "0 0 16px rgba(255,143,189,0.35)",
                }}
              >
                <img
                  src="/zena-avatar.png"
                  alt="ZENA"
                  className="w-full h-full object-cover object-top rounded-[10px]"
                />
              </div>
              <div className="flex flex-col gap-2 min-w-0 flex-1">
                <div className="px-4 py-3 rounded-[4px_18px_18px_18px] dsh-glass-card text-[14px] leading-relaxed text-[var(--dsh-text-primary,#ececf4)] shadow-md select-text">
                  {cleanEmotionTags(streamingText) ? (
                    renderMessageContent(streamingText, 9999)
                  ) : (
                    <div className="flex items-center gap-2 text-xs py-1 text-[var(--dsc-pink,#ff8fbd)]">
                      <span className="w-2 h-2 rounded-full animate-ping bg-[var(--dsc-pink,#ff8fbd)]" />
                      <span className="font-medium">생각하고 답변 작성 중...</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 3. 하단 추천 칩 & DSH 캡슐형 입력 패널 (.dsc-composer) */}
      <div className="flex-none flex flex-col items-center gap-3 px-6 pb-6 pt-2 bg-[var(--dsh-panel-bg,#12121a)]/80 backdrop-blur-xl">
        {/* 추천 액션 칩 */}
        <div className="w-full max-w-[740px] flex gap-2 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => onSendMessage("/영상 신카이 마코토 감성의 푸른 하늘과 언덕")}
            className="h-[32px] px-3.5 rounded-full border border-[var(--dsh-border,rgba(255,255,255,0.15))] bg-white/5 text-[12px] text-[var(--dsh-text-secondary,#c4c4d6)] hover:text-white hover:border-[var(--dsc-blue,#5f7cf5)] transition-all cursor-pointer shrink-0 backdrop-blur-md active:scale-95"
          >
            🎬 5090 영상 생성
          </button>
          <button
            type="button"
            onClick={() => onSendMessage("/이미지 사이버펑크 도시의 네온 야경")}
            className="h-[32px] px-3.5 rounded-full border border-[var(--dsh-border,rgba(255,255,255,0.15))] bg-white/5 text-[12px] text-[var(--dsh-text-secondary,#c4c4d6)] hover:text-white hover:border-[var(--dsc-pink,#ff8fbd)] transition-all cursor-pointer shrink-0 backdrop-blur-md active:scale-95"
          >
            🎨 5090 이미지 생성
          </button>
          <button
            type="button"
            onClick={() => onSendMessage("워크룸 열어서 에이전트 협업 상태 보여줘")}
            className="h-[32px] px-3.5 rounded-full border border-[var(--dsh-border,rgba(255,255,255,0.15))] bg-white/5 text-[12px] text-[var(--dsh-text-secondary,#c4c4d6)] hover:text-white hover:border-white/30 transition-all cursor-pointer shrink-0 backdrop-blur-md active:scale-95"
          >
            👾 워크룸 열기
          </button>
          <button
            type="button"
            onClick={() => onSendMessage("오늘 진행된 작업 내용 요약해줘")}
            className="h-[32px] px-3.5 rounded-full border border-[var(--dsh-border,rgba(255,255,255,0.15))] bg-white/5 text-[12px] text-[var(--dsh-text-secondary,#c4c4d6)] hover:text-white hover:border-white/30 transition-all cursor-pointer shrink-0 backdrop-blur-md active:scale-95"
          >
            📋 오늘 요약
          </button>
        </div>

        {/* DSH 스타일 캡슐 입력창 (.dsc-composer, 740px, 56px, 28px border-radius) */}
        <form
          onSubmit={handleSubmit}
          className="dsc-composer w-full max-w-[740px] h-[56px] box-border rounded-[28px] flex items-center gap-3 px-3 transition-all"
        >
          {/* 좌측 음성/TTS 아이콘 원형 버튼 */}
          <div
            onClick={onToggleTts}
            title={isTtsEnabled ? "TTS 음성 출력 켜짐 (클릭 시 끄기)" : "TTS 음성 출력 꺼짐 (클릭 시 켜기)"}
            className={`w-9 h-9 rounded-full border border-[var(--dsh-border,rgba(255,255,255,0.15))] flex items-center justify-center shrink-0 cursor-pointer transition-all ${
              isTtsEnabled ? "text-[var(--dsc-pink,#ff8fbd)] bg-white/10 shadow-sm" : "text-[var(--dsh-text-secondary,#a5a5bb)] hover:text-white"
            }`}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 18 18"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              aria-hidden="true"
            >
              <rect x="6" y="2" width="6" height="9" rx="3" />
              <path d="M3 9a6 6 0 0 0 12 0M9 15v2" />
            </svg>
          </div>

          {/* 중앙 프롬프트 입력창 */}
          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSubmit();
              }
            }}
            placeholder="제나에게 질문하거나 미디어 생성을 요청하세요 (/영상, /이미지 지원)"
            className="flex-1 text-[14px] text-[var(--dsh-text-primary,#fff)] placeholder-[var(--dsh-text-secondary,#8a8aa0)] bg-transparent border-none outline-none"
            disabled={isStreaming}
          />

          {/* 우측 DSH 그라데이션 전송 버튼 (.dsc-send) */}
          <button
            type="submit"
            aria-label="보내기"
            disabled={!inputText.trim() || isStreaming}
            className="dsc-send w-10 h-10 rounded-full border-0 flex items-center justify-center shrink-0 cursor-pointer active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 18 18"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              aria-hidden="true"
            >
              <path d="M3 9h12M10 4l5 5-5 5" />
            </svg>
          </button>
        </form>
      </div>
    </div>
  );
};
