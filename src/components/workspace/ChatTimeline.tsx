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

  // 텍스트에서 코드 블록(```language ... ```) 감지 및 분리 렌더러
  const renderMessageContent = (rawContent: string, msgIndex: number) => {
    const content = cleanEmotionTags(rawContent, msgIndex === 9999);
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
        <div key={`code-${blockIndex}`} className="my-10 rounded-10 overflow-hidden border border-white/10 bg-[#111116] shadow-md">
          <div className="px-12 py-6 bg-[#1A1A22] border-b border-white/5 flex items-center justify-between text-xs font-mono text-white/60">
            <span>💻 {lang}</span>
            <button
              onClick={() => onOpenArtifact(artifactObj)}
              className="px-8 py-3 bg-[#856292]/40 hover:bg-[#856292] text-white text-[11px] font-bold rounded-4 transition-all flex items-center gap-4 shadow-sm"
            >
              <span>📦</span> 아티팩트 캔버스에서 열기
            </button>
          </div>
          <pre className="p-12 text-xs font-mono text-white/90 overflow-x-auto leading-relaxed select-text">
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

  const displayModelName = selectedModelName
    ? (selectedModelName.match(/^([^\(]+)/)?.[1]?.trim() || selectedModelName)
    : selectedModelName;

  return (
    <div className="flex-1 flex flex-col h-full bg-[#12121a] text-[#ececf4] overflow-hidden relative select-none font-sans">
      {/* 1. 상단 56px 헤더 바 (시안 1_ZENA 메인 1:1) */}
      <div className="h-[56px] flex-none border-b border-[#23233a] flex items-center justify-between px-6 bg-[#161622]">
        {/* 좌측: 모델명 칩 (핑크 도트) */}
        <span className="inline-flex items-center h-[30px] px-3.5 rounded-full border border-[#33334a] bg-[#1a1a26] text-xs text-[#c4c4d6]">
          <span
            className="w-2 h-2 rounded-full mr-2"
            style={{ backgroundColor: "var(--zena-pink, #ff5c8a)" }}
          />
          {selectedModelName ? selectedModelName.split(" ")[0].replace(/[^a-zA-Z0-9_-]/g, "") || "qwen" : "qwen"}
        </span>

        {/* 중앙: 세션 타이틀 */}
        <span className="text-[14px] font-medium text-white/90 tracking-wide">
          My Name Is ZENA
        </span>

        {/* 우측: 5090 상태 칩 & TPS */}
        <div className="flex items-center gap-2">
          {typeof tps === "number" && tps > 0 && (
            <span className="inline-flex items-center gap-1 h-[30px] px-2.5 rounded-full border border-[#33334a] bg-[#1a1a26] text-[11px] font-mono text-amber-300">
              <span>⚡</span>
              <span>{tps.toFixed(1)} TPS</span>
            </span>
          )}
          <span className="inline-flex items-center h-[30px] px-3.5 rounded-full border border-[#33334a] bg-[#1a1a26] text-xs text-[#9a9ab0]">
            5090 대기 중
          </span>
        </div>
      </div>

      {/* 2. 대화 메시지 스크롤 영역 (720px 센터링 컨테이너) */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-6 py-6 scroll-smooth">
        <div className="w-full max-w-[720px] mx-auto flex flex-col gap-5">
          {messages.length === 0 && !streamingText ? (
            <div className="py-20 flex flex-col items-center justify-center text-center">
              <div
                className="w-16 h-16 rounded-[20px] shadow-lg mb-4 overflow-hidden border flex items-center justify-center"
                style={{
                  borderColor: "var(--zena-pink, #ff5c8a)",
                  boxShadow: "0 0 24px var(--zena-pink-glow, rgba(255,92,138,0.35))",
                  backgroundColor: "var(--zena-pink-bg, rgba(255,92,138,0.15))",
                }}
              >
                <img
                  src="/zena-avatar.png"
                  alt="ZENA"
                  className="w-full h-full object-cover object-top"
                />
              </div>
              <div className="text-[17px] font-bold text-white mb-2">
                ZENA AI AGENT OS
              </div>
              <div className="text-[13px] text-[#9a9ab0] max-w-sm leading-relaxed">
                제나에게 질문하거나 코드를 요청하세요. 멀티에이전트 워크룸과 5090 워커가 실시간으로 협업합니다.
              </div>
            </div>
          ) : (
            messages.map((msg, idx) => {
              const isUser = msg.role === "user";
              return isUser ? (
                // 유저 메시지 버블 (우측 정렬, 핑크 테두리 & 딥 와인 배경)
                <div
                  key={idx}
                  className="self-end max-w-[480px] px-4 py-3 rounded-[16px_16px_4px_16px] text-[14px] leading-relaxed text-[#ececf4] shadow-md"
                  style={{
                    backgroundColor: "#2a1522",
                    border: "1px solid var(--zena-pink, #ff5c8a)",
                    boxShadow: "0 0 12px var(--zena-pink-glow, rgba(255,92,138,0.15))",
                  }}
                >
                  {renderMessageContent(msg.content, idx)}
                </div>
              ) : (
                // 어시스턴트(ZENA) 메시지 버블 (좌측 정렬, 아바타 얼굴 + 다크 그레이 버블)
                <div key={idx} className="flex gap-3 max-w-[620px] items-start">
                  <div
                    className="w-[32px] h-[32px] rounded-[10px] overflow-hidden shrink-0 select-none shadow-sm mt-0.5 border"
                    style={{
                      borderColor: "var(--zena-pink, #ff5c8a)",
                      boxShadow: "0 0 10px var(--zena-pink-glow, rgba(255,92,138,0.25))",
                      backgroundColor: "var(--zena-pink-bg, rgba(255,92,138,0.12))",
                    }}
                  >
                    <img
                      src="/zena-avatar.png"
                      alt="ZENA"
                      className="w-full h-full object-cover object-top"
                    />
                  </div>
                  <div className="flex flex-col gap-2 min-w-0">
                    <div className="px-4 py-3 rounded-[4px_16px_16px_16px] bg-[#1a1a26] border border-[#2b2b3b] text-[14px] leading-relaxed text-[#ececf4] shadow-sm select-text">
                      {renderMessageContent(msg.content, idx)}
                    </div>
                  </div>
                </div>
              );
            })
          )}

          {/* 실시간 스트리밍 답변 블록 */}
          {isStreaming && (
            <div className="flex gap-3 max-w-[620px] items-start animate-fadeIn">
              <div
                className="w-[32px] h-[32px] rounded-[10px] overflow-hidden shrink-0 select-none shadow-sm animate-pulse mt-0.5 border"
                style={{
                  borderColor: "var(--zena-pink, #ff5c8a)",
                  boxShadow: "0 0 12px var(--zena-pink-glow, rgba(255,92,138,0.35))",
                  backgroundColor: "var(--zena-pink-bg, rgba(255,92,138,0.12))",
                }}
              >
                <img
                  src="/zena-avatar.png"
                  alt="ZENA"
                  className="w-full h-full object-cover object-top"
                />
              </div>
              <div className="flex flex-col gap-2 min-w-0">
                <div
                  className="px-4 py-3 rounded-[4px_16px_16px_16px] bg-[#1a1a26] border text-[14px] leading-relaxed text-[#ececf4] shadow-md select-text"
                  style={{ borderColor: "var(--zena-pink, #ff5c8a)" }}
                >
                  {cleanEmotionTags(streamingText) ? (
                    renderMessageContent(streamingText, 9999)
                  ) : (
                    <div className="flex items-center gap-2 text-xs py-1" style={{ color: "var(--zena-pink-sub, #ffa3c0)" }}>
                      <span className="w-2 h-2 rounded-full animate-ping" style={{ backgroundColor: "var(--zena-pink, #ff5c8a)" }} />
                      <span>생각하고 답변 작성 중...</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 3. 하단 추천 칩 & 둥근 캡슐형 입력 패널 (시안 1_ZENA 메인 1:1) */}
      <div className="flex-none flex flex-col items-center gap-3 px-6 pb-6 pt-2 bg-[#12121a]">
        {/* 추천 액션 칩 */}
        <div className="w-full max-w-[720px] flex gap-2 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => onSendMessage("5090 켜서 리서치 워커 돌려줘")}
            className="h-[32px] px-3.5 rounded-full border border-[#33334a] bg-[#1a1a26] text-[13px] text-[#c4c4d6] hover:text-white hover:border-white/30 transition-all cursor-pointer shrink-0"
          >
            5090 켜기
          </button>
          <button
            type="button"
            onClick={() => onSendMessage("워크룸 열어서 에이전트 협업 상태 보여줘")}
            className="h-[32px] px-3.5 rounded-full border border-[#33334a] bg-[#1a1a26] text-[13px] text-[#c4c4d6] hover:text-white hover:border-white/30 transition-all cursor-pointer shrink-0"
          >
            워크룸 열기
          </button>
          <button
            type="button"
            onClick={() => onSendMessage("오늘 진행된 작업 내용 요약해줘")}
            className="h-[32px] px-3.5 rounded-full border border-[#33334a] bg-[#1a1a26] text-[13px] text-[#c4c4d6] hover:text-white hover:border-white/30 transition-all cursor-pointer shrink-0"
          >
            오늘 요약
          </button>
        </div>

        {/* 둥근 캡슐 입력창 (720px, 56px, 28px border-radius) */}
        <form
          onSubmit={handleSubmit}
          className="w-full max-w-[720px] h-[56px] box-border rounded-[28px] bg-[#1a1a26] flex items-center gap-3 px-2.5 transition-all"
          style={{
            border: "1px solid var(--zena-pink, #ff5c8a)",
            boxShadow: "0 0 16px var(--zena-pink-glow, rgba(255,92,138,0.22))",
          }}
        >
          {/* 좌측 음성/TTS 아이콘 원형 버튼 */}
          <div
            onClick={onToggleTts}
            title={isTtsEnabled ? "TTS 음성 출력 켜짐 (클릭 시 끄기)" : "TTS 음성 출력 꺼짐 (클릭 시 켜기)"}
            className={`w-9 h-9 rounded-full border border-[#33334a] flex items-center justify-center shrink-0 cursor-pointer transition-all ${
              isTtsEnabled ? "text-[#ffa3c0] bg-white/5" : "text-[#a5a5bb] hover:text-white"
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
            placeholder="제나에게 질문하거나 코드를 요청하세요"
            className="flex-1 text-[14px] text-white placeholder-[#8a8aa0] bg-transparent border-none outline-none"
            disabled={isStreaming}
          />

          {/* 우측 전송 원형 버튼 */}
          <button
            type="submit"
            aria-label="보내기"
            disabled={!inputText.trim() || isStreaming}
            className="w-10 h-10 rounded-full border-0 flex items-center justify-center shrink-0 cursor-pointer transition-all active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed"
            style={{
              backgroundColor: "var(--zena-pink, #ff5c8a)",
              color: "#1a0a12",
              boxShadow: "0 0 10px var(--zena-pink-glow, rgba(255,92,138,0.3))",
            }}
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
