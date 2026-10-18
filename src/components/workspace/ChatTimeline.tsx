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
    <div className="flex-1 flex flex-col h-full bg-[#1A1A24] text-white overflow-hidden relative">
      {/* 1. 상단 타임라인 헤더 (채팅창 하단 바 스타일과 통일: 좌측 모델명, 중앙 문구, 우측 TPS) */}
      <div className="h-[44px] px-16 bg-[#161620]/90 backdrop-blur-sm border-b border-white/5 flex items-center justify-between shrink-0 z-10 select-none w-full font-Montserrat">
        {/* 창 맨 좌측: 모델명 뱃지 (좌측 정렬) */}
        <div className="flex-1 flex items-center justify-start min-w-0">
          {selectedModelName && (
            <div
              className="inline-flex items-center gap-[6px] px-[8px] py-[2px] rounded-full bg-black/40 border border-white/10 text-white/90 text-xs font-sans shadow-sm transition-all duration-300 hover:bg-black/60 max-w-[220px]"
              title={`현재 Hermes 연결 모델: ${selectedModelName}`}
            >
              <span className="w-[6px] h-[6px] rounded-full bg-emerald-400 animate-pulse flex-shrink-0" />
              <span className="truncate font-medium text-emerald-300 text-[11px]">
                {displayModelName}
              </span>
            </div>
          )}
        </div>

        {/* 중앙 고정 텍스트 */}
        <div className="flex items-center justify-center flex-shrink-0 px-8">
          <span className="font-medium tracking-wide text-center text-xs text-white/75 truncate font-Montserrat">
            My Name Is ZENA
          </span>
        </div>

        {/* 창 맨 우측: TPS 뱃지 (우측 끝 출력) */}
        <div className="flex-1 flex items-center justify-end min-w-0">
          {typeof tps === "number" && tps > 0 && (
            <div
              className={`inline-flex items-center gap-[4px] px-[8px] py-[2px] rounded-full border text-xs font-sans font-medium transition-all duration-300 shadow-sm ${
                isStreaming
                  ? "bg-amber-500/20 border-amber-400/40 text-amber-300 animate-pulse"
                  : "bg-black/40 border-white/10 text-amber-300/90"
              }`}
              title={isStreaming ? "실시간 토큰 생성 속도" : "마지막 대화 토큰 생성 속도"}
            >
              <span className="text-[10px] text-amber-400">⚡</span>
              <span className="font-mono text-[11px] font-semibold">{tps.toFixed(1)}</span>
              <span className="text-[9px] text-amber-300/70 font-sans tracking-tight">TPS</span>
            </div>
          )}
        </div>
      </div>

      {/* 2. 대화 메시지 스크롤 영역 */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-20 space-y-24 scroll-smooth">
        {messages.length === 0 && !streamingText ? (
          <div className="h-full flex flex-col items-center justify-center text-center p-32">
            <div className="w-64 h-64 rounded-full border-2 border-[#FF617F] bg-[#1c1a24] shadow-2xl mb-16 overflow-hidden flex items-center justify-center">
              <img src="/zena-avatar.png" alt="ZENA" className="w-full h-full object-cover scale-110" />
            </div>
            <div className="text-lg font-bold text-white mb-8">
              제나(ZENA) 고성능 에이전트 워크스페이스
            </div>
            <div className="text-xs text-white/50 max-w-md leading-relaxed">
              긴 텍스트, 코드 아티팩트 생성, 5090 도커 워크플로우 론칭 및 MCP 도구 조작을 이 와이드 화면에서 수행하세요.
            </div>
          </div>
        ) : (
          messages.map((msg, idx) => {
            const isUser = msg.role === "user";
            return (
              <div
                key={idx}
                className={`flex gap-12 max-w-4xl mx-auto ${
                  isUser ? "flex-row-reverse" : "flex-row"
                }`}
              >
                {/* 원형 아바타: 사용자 이니셜 vs 제나 3D VRM 얼굴 아이콘 */}
                {isUser ? (
                  <div 
                    onClick={() => {
                      setTempName(userName);
                      setIsNameModalOpen(true);
                    }}
                    title={`${userName} (클릭하여 닉네임 변경)`}
                    className="w-[38px] h-[38px] rounded-full border-2 border-[#a87db8]/50 bg-gradient-to-tr from-[#44335c] to-[#6a4c85] flex items-center justify-center font-bold text-xs text-white shadow-md shadow-purple-950/40 select-none shrink-0 overflow-hidden cursor-pointer hover:scale-105 transition-transform"
                  >
                    {userName.slice(0, 2).toUpperCase()}
                  </div>
                ) : (
                  <div 
                    title="ZENA (제나)"
                    className="w-[38px] h-[38px] rounded-full border-2 border-[#FF617F] bg-[#1c1a24] shadow-md shadow-pink-500/25 overflow-hidden shrink-0 flex items-center justify-center"
                  >
                    <img 
                      src="/zena-avatar.png" 
                      alt="ZENA" 
                      className="w-full h-full object-cover scale-110"
                    />
                  </div>
                )}

                {/* 말풍선 본문: 세련된 딥 바이올렛 글래스모피즘 */}
                <div className={`flex flex-col min-w-0 max-w-[85%] ${isUser ? "items-end" : "items-start"}`}>
                  <div className={`px-16 py-12 rounded-16 text-sm shadow-md select-text ${
                    isUser
                      ? "bg-gradient-to-br from-[#332646] to-[#261c36] text-[#f5f3f8] border border-[#856292]/35 shadow-black/25 rounded-tr-4"
                      : "bg-[#21212E] text-white/95 border border-white/10 rounded-tl-4"
                  }`}>
                    {renderMessageContent(msg.content, idx)}
                  </div>
                </div>
              </div>
            );
          })
        )}

        {/* 실시간 스트리밍 답변 블록 */}
        {isStreaming && (
          <div className="flex gap-12 max-w-4xl mx-auto flex-row animate-fadeIn">
            <div 
              title="ZENA (제나)"
              className="w-[38px] h-[38px] rounded-full border-2 border-[#FF617F] bg-[#1c1a24] shadow-md shadow-pink-500/30 overflow-hidden shrink-0 flex items-center justify-center animate-pulse"
            >
              <img 
                src="/zena-avatar.png" 
                alt="ZENA" 
                className="w-full h-full object-cover scale-110"
              />
            </div>
            <div className="flex flex-col min-w-0 max-w-[85%] items-start">
              <div className="px-16 py-12 rounded-16 text-sm bg-[#21212E] text-white/95 border border-[#FF617F]/40 shadow-lg rounded-tl-4 select-text">
                {cleanEmotionTags(streamingText) ? (
                  renderMessageContent(streamingText, 9999)
                ) : (
                  <div className="flex items-center gap-6 text-white/50 text-xs py-4">
                    <span className="w-6 h-6 rounded-full bg-[#FF617F] animate-ping" />
                    <span>생각하고 답변 작성 중...</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 사용자 이름 설정 모달 */}
      {isNameModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-20 animate-fadeIn">
          <div className="bg-[#1C1C28] border border-white/10 rounded-20 p-24 w-full max-w-sm shadow-2xl flex flex-col gap-16">
            <div className="flex items-center justify-between border-b border-white/10 pb-12">
              <div className="flex items-center gap-8 text-sm font-bold text-white">
                <span>👤</span>
                <span>사용자 닉네임 설정</span>
              </div>
              <button
                type="button"
                onClick={() => setIsNameModalOpen(false)}
                className="text-white/40 hover:text-white text-lg leading-none cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="flex flex-col gap-6">
              <label className="text-xs text-white/60">대화창에 표시될 내 이름을 입력하세요</label>
              <input
                type="text"
                value={tempName}
                onChange={(e) => setTempName(e.target.value)}
                placeholder="예: ZenAbyss, 젠아비스"
                className="w-full px-14 py-10 rounded-12 bg-white/5 border border-white/15 focus:border-blue-500 focus:outline-none text-white text-sm"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    handleSaveName();
                  }
                }}
              />
            </div>
            <div className="flex justify-end gap-8 pt-8">
              <button
                type="button"
                onClick={() => setIsNameModalOpen(false)}
                className="px-14 py-8 rounded-10 text-xs text-white/60 hover:text-white hover:bg-white/5 transition-all cursor-pointer"
              >
                취소
              </button>
              <button
                type="button"
                onClick={handleSaveName}
                className="px-16 py-8 rounded-10 text-xs font-bold text-white bg-[#FF617F] hover:bg-[#ff4d70] shadow-md transition-all active:scale-95 cursor-pointer"
              >
                저장
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3. 하단 메시지 입력 패널 (핑크 테마 & 아바타 싱크 컨트롤) */}
      <div className="p-16 bg-[#14131b] border-t border-white/10 shrink-0">
        <div className="max-w-4xl mx-auto">
          <form
            onSubmit={handleSubmit}
            style={{ borderRadius: "28px" }}
            className="flex items-center gap-10 p-6 rounded-[28px] bg-[#1c1a24] border-2 border-[#FF617F] shadow-lg shadow-[#FF617F]/20 focus-within:ring-2 focus-within:ring-[#FF617F]/40 transition-all"
          >
            {/* 좌측: TTS 스피커 토글 버튼 (아바타 동일 규격 핑크 테마) */}
            <button
              type="button"
              onClick={onToggleTts}
              title={isTtsEnabled ? "음성 출력 (TTS) 켜짐 - 클릭하여 음소거" : "음성 출력 (TTS) 꺼짐 - 클릭하여 켜기"}
              aria-label={isTtsEnabled ? "음성 출력 켜짐" : "음성 출력 꺼짐"}
              style={{ borderRadius: "20px" }}
              className={`w-[44px] h-[44px] min-w-[44px] min-h-[44px] flex-shrink-0 rounded-[20px] flex items-center justify-center transition-all duration-200 cursor-pointer ${
                isTtsEnabled
                  ? "bg-[#FF617F] hover:bg-[#ff4d70] active:scale-95 text-white shadow-lg shadow-[#FF617F]/30"
                  : "bg-white/5 hover:bg-white/10 text-white/40 hover:text-white border border-white/10 active:scale-95"
              }`}
            >
              {isTtsEnabled ? (
                <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M13.5 4.06c0-1.336-1.616-2.005-2.56-1.06l-4.5 4.5H4.5A2.25 2.25 0 002.25 9.75v4.5A2.25 2.25 0 004.5 16.5h2.44l4.5 4.5c.944.945 2.56.276 2.56-1.06V4.06zM18.54 5.46a.75.75 0 011.06 0 9.75 9.75 0 010 13.08.75.75 0 01-1.06-1.06 8.25 8.25 0 000-10.96.75.75 0 010-1.06zM15.89 8.11a.75.75 0 011.06 0 6 6 0 010 7.78.75.75 0 01-1.06-1.06 4.5 4.5 0 000-5.66.75.75 0 010-1.06z" />
                </svg>
              ) : (
                <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M13.5 4.06c0-1.336-1.616-2.005-2.56-1.06l-4.5 4.5H4.5A2.25 2.25 0 002.25 9.75v4.5A2.25 2.25 0 004.5 16.5h2.44l4.5 4.5c.944.945 2.56.276 2.56-1.06V4.06zM17.78 9.22a.75.75 0 10-1.06 1.06L18.44 12l-1.72 1.72a.75.75 0 101.06 1.06l1.72-1.72 1.72 1.72a.75.75 0 101.06-1.06L20.56 12l1.72-1.72a.75.75 0 00-1.06-1.06l-1.72 1.72-1.72-1.72z" />
                </svg>
              )}
            </button>

            {/* 중앙: 버튼 높이에 맞춘 텍스트 입력창 (수평 중앙 정렬 & 일체형 높이) */}
            <textarea
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="제나에게 질문하거나 코드를 요청하세요..."
              rows={1}
              className="flex-1 py-10 px-8 bg-transparent text-sm text-white placeholder-white/40 focus:outline-none resize-none leading-normal h-[44px] min-h-[44px] max-h-[140px]"
            />

            {/* 우측: 진행점 애니메이션 / 스탑 / 핑크 전송 버튼 */}
            {isStreaming ? (
              <button
                type="button"
                onClick={onStopStreaming}
                title="답변 생성 중단 (클릭하여 취소)"
                aria-label="답변 생성 중단"
                style={{ borderRadius: "20px" }}
                className="group w-[44px] h-[44px] min-w-[44px] min-h-[44px] flex-shrink-0 rounded-[20px] bg-[#FF617F] hover:bg-rose-600 active:bg-rose-700 text-white flex items-center justify-center transition-all duration-200 cursor-pointer shadow-lg shadow-[#FF617F]/30 select-none"
              >
                {/* 평소에는 핑크 배경 위 통통 튀는 움직이는 점 3개, 마우스 호버 시 정지(■) 아이콘으로 변환 */}
                <div className="group-hover:hidden flex items-center justify-center gap-[4px] w-24 h-24">
                  <span className="w-[5px] h-[5px] bg-white rounded-full animate-dot-1" />
                  <span className="w-[5px] h-[5px] bg-white rounded-full animate-dot-2" />
                  <span className="w-[5px] h-[5px] bg-white rounded-full animate-dot-3" />
                </div>
                <div className="hidden group-hover:flex items-center justify-center w-24 h-24">
                  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                    <rect x="4" y="4" width="16" height="16" rx="3" />
                  </svg>
                </div>
              </button>
            ) : (
              <button
                type="submit"
                disabled={!inputText.trim()}
                title="전송 (Enter)"
                style={{ borderRadius: "20px" }}
                className={`w-[44px] h-[44px] min-w-[44px] min-h-[44px] flex-shrink-0 rounded-[20px] flex items-center justify-center text-white transition-all select-none ${
                  inputText.trim()
                    ? "bg-[#FF617F] hover:bg-[#ff4d70] active:scale-95 cursor-pointer shadow-lg shadow-[#FF617F]/30"
                    : "bg-white/5 text-white/20 cursor-not-allowed border border-white/5"
                }`}
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M3.478 2.405a.75.75 0 00-.926.94l2.432 7.905H13.5a.75.75 0 010 1.5H4.984l-2.432 7.905a.75.75 0 00.926.94 60.519 60.519 0 0018.445-8.986.75.75 0 000-1.218A60.517 60.517 0 003.478 2.405z" />
                </svg>
              </button>
            )}
          </form>
        </div>
      </div>
    </div>
  );
};
