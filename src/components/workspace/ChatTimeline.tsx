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
  models?: Array<{ id: string; name: string; root?: string; description?: string }>;
  selectedModel?: string;
  onSelectModel?: (modelId: string) => void;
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
  models = [],
  selectedModel = "solar",
  onSelectModel,
}: Props) => {
  const [inputText, setInputText] = useState("");
  const [isNameModalOpen, setIsNameModalOpen] = useState(false);
  const [tempName, setTempName] = useState(userName);
  const [isModelPickerOpen, setIsModelPickerOpen] = useState(false);
  const [isModePickerOpen, setIsModePickerOpen] = useState(false);
  const [isPlusMenuOpen, setIsPlusMenuOpen] = useState(false);
  const [activeMode, setActiveMode] = useState<"workspace" | "chat" | "fast5090">("workspace");
  const [internalModels, setInternalModels] = useState<Array<{ id: string; name: string; root?: string; description?: string }>>([]);
  const [isRefreshingModels, setIsRefreshingModels] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const modelPickerRef = useRef<HTMLDivElement>(null);
  const modePickerRef = useRef<HTMLDivElement>(null);
  const plusMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setTempName(userName);
  }, [userName]);

  // 바깥 클릭 시 열린 팝오버들 닫기
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (modelPickerRef.current && !modelPickerRef.current.contains(target)) {
        setIsModelPickerOpen(false);
      }
      if (modePickerRef.current && !modePickerRef.current.contains(target)) {
        setIsModePickerOpen(false);
      }
      if (plusMenuRef.current && !plusMenuRef.current.contains(target)) {
        setIsPlusMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // models prop이 비어있을 경우 자체 로드
  useEffect(() => {
    if (models.length === 0 && internalModels.length === 0) {
      fetch("/api/models")
        .then((res) => res.json())
        .then((data) => {
          if (data.models) setInternalModels(data.models);
        })
        .catch(() => {});
    }
  }, [models.length, internalModels.length]);

  const activeModels = models.length > 0 ? models : internalModels;

  const handleRefreshModels = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsRefreshingModels(true);
    try {
      const res = await fetch("/api/models");
      if (res.ok) {
        const data = await res.json();
        if (data.models) setInternalModels(data.models);
      }
    } catch (err) {
      console.error("모델 목록 새로고침 실패:", err);
    } finally {
      setIsRefreshingModels(false);
    }
  };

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
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
  };

  const handleTextChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInputText(e.target.value);
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 180)}px`;
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !(e.nativeEvent as any).isComposing) {
      e.preventDefault();
      handleSubmit();
    }
  };

  // 모델명 표시용 간결한 텍스트 포맷터
  const currentModelObj = activeModels.find((m) => m.id === selectedModel);
  const displayModelTitle = (() => {
    if (currentModelObj) {
      const match = currentModelObj.name.match(/\(([^)]+)\)/);
      if (match && match[1]) {
        return match[1];
      }
      return currentModelObj.name.replace(/^[☀️🖥️💎💻🚀🧠🐰✨⚡\s]+/, "");
    }
    if (selectedModelName) {
      const match = selectedModelName.match(/\(([^)]+)\)/);
      if (match && match[1]) {
        return match[1];
      }
      return selectedModelName.replace(/^[☀️🖥️💎💻🚀🧠🐰✨⚡\s]+/, "");
    }
    return selectedModel || "모델 선택";
  })();

  const modeOptions: Record<
    "workspace" | "chat" | "fast5090",
    { label: string; desc: string }
  > = {
    workspace: {
      label: "작업 공간 안에서 수정",
      desc: "코드, 아티팩트 및 워크스페이스 맥락 반영",
    },
    chat: {
      label: "일반 대화 모드",
      desc: "단순 질의응답 및 빠른 어시스턴트 대화",
    },
    fast5090: {
      label: "5090 미디어 직통 생성",
      desc: "RTX 5090 텐서코어 고속 렌더링 호출",
    },
  };

  const plusMenuItems = [
    {
      icon: "🎬",
      label: "5090 영상 생성",
      desc: "MiniMax-H3 비디오 생성 프롬프트 템플릿 입력",
      action: () => {
        setInputText("/영상 신카이 마코토 감성의 푸른 하늘과 언덕");
        setIsPlusMenuOpen(false);
        if (textareaRef.current) {
          textareaRef.current.focus();
          textareaRef.current.style.height = "auto";
          setTimeout(() => {
            if (textareaRef.current) {
              textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 180)}px`;
            }
          }, 0);
        }
      },
    },
    {
      icon: "🎨",
      label: "5090 이미지 생성",
      desc: "MiniMax-H3 2K/4K 이미지 생성 프롬프트 템플릿 입력",
      action: () => {
        setInputText("/이미지 사이버펑크 도시의 네온 야경");
        setIsPlusMenuOpen(false);
        if (textareaRef.current) {
          textareaRef.current.focus();
          textareaRef.current.style.height = "auto";
          setTimeout(() => {
            if (textareaRef.current) {
              textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 180)}px`;
            }
          }, 0);
        }
      },
    },
    {
      icon: "👾",
      label: "워크룸 열기",
      desc: "멀티에이전트 2D 워크룸 상태 즉시 조회",
      action: () => {
        onSendMessage("워크룸 열어서 에이전트 협업 상태 보여줘");
        setIsPlusMenuOpen(false);
      },
    },
    {
      icon: "📋",
      label: "오늘 작업 요약",
      desc: "오늘 세션 진행된 대화 및 작업 브리핑",
      action: () => {
        onSendMessage("오늘 진행된 작업 내용 요약해줘");
        setIsPlusMenuOpen(false);
      },
    },
  ];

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

      {/* 3. 하단 DSH 모던 컴포저 카드 패널 */}
      <div className="flex-none flex flex-col items-center px-6 pb-6 pt-2 bg-[var(--dsh-panel-bg,#12121a)]/80 backdrop-blur-xl">
        {/* DSH 스타일 모던 컴포저 카드 (.dsc-composer) */}
        <div className="dsc-composer w-full max-w-[760px] rounded-[20px] p-3.5 box-border flex flex-col gap-2 relative">
          {/* 상단: 멀티라인 프롬프트 입력창 */}
          <textarea
            ref={textareaRef}
            value={inputText}
            onChange={handleTextChange}
            onKeyDown={handleKeyDown}
            placeholder="메시지를 보내거나 작업을 만드세요. /로 명령, @로 파일이나 대화"
            rows={1}
            disabled={isStreaming}
            className="w-full min-h-[46px] max-h-[160px] text-[14px] leading-relaxed text-[var(--dsh-text-primary,#fff)] placeholder-[var(--dsh-text-secondary,#8a8aa0)] bg-transparent border-none outline-none resize-none font-sans px-1"
          />

          {/* 하단: 컨트롤 툴바 */}
          <div className="flex items-center justify-between pt-1 relative">
            {/* 좌측: [+] 퀵 액션 버튼 & 모드 셀렉터 */}
            <div className="flex items-center gap-1.5">
              {/* [+] 퀵 도구 팝오버 */}
              <div className="relative" ref={plusMenuRef}>
                <button
                  type="button"
                  onClick={() => setIsPlusMenuOpen(!isPlusMenuOpen)}
                  title="추천 퀵 액션 및 프롬프트 도구"
                  className={`w-7 h-7 rounded-full flex items-center justify-center transition-all cursor-pointer ${
                    isPlusMenuOpen ? "bg-white/25 text-white shadow-sm" : "bg-white/10 hover:bg-white/20 text-white/70 hover:text-white"
                  }`}
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                    <line x1="12" y1="5" x2="12" y2="19" />
                    <line x1="5" y1="12" x2="19" y2="12" />
                  </svg>
                </button>

                {/* [+] 퀵 메뉴 팝오버 */}
                {isPlusMenuOpen && (
                  <div className="absolute bottom-[calc(100%+10px)] left-0 z-50 w-[270px] bg-[#161822]/98 backdrop-blur-2xl border border-[var(--dsh-border,rgba(143,166,255,0.25))] rounded-2xl shadow-2xl p-2 flex flex-col gap-1 text-left select-none animate-in fade-in zoom-in-95">
                    <div className="px-2.5 py-1.5 text-[11px] font-semibold text-[var(--dsh-text-secondary,#8a8aa0)] border-b border-white/5 flex items-center justify-between">
                      <span>⚡ 5090 퀵 액션 & 도구</span>
                      <span className="text-[10px] text-white/40">클릭 시 실행/입력</span>
                    </div>
                    {plusMenuItems.map((item, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={item.action}
                        className="w-full px-2.5 py-2.5 rounded-xl text-left hover:bg-white/10 active:scale-[0.98] transition-all flex items-center gap-3 cursor-pointer text-[12px] text-white/90 group"
                      >
                        <span className="w-8 h-8 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center text-base group-hover:scale-105 group-hover:border-[var(--dsc-blue,#5f7cf5)] transition-all shrink-0">
                          {item.icon}
                        </span>
                        <div className="flex flex-col min-w-0">
                          <span className="font-semibold text-white group-hover:text-[var(--dsc-pink,#ff8fbd)] transition-colors">
                            {item.label}
                          </span>
                          <span className="text-[10px] text-white/50 truncate">{item.desc}</span>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* 모드 선택기 */}
              <div className="relative" ref={modePickerRef}>
                <button
                  type="button"
                  onClick={() => setIsModePickerOpen(!isModePickerOpen)}
                  className={`h-7 px-2.5 rounded-lg text-[12px] flex items-center gap-1.5 transition-colors cursor-pointer select-none ${
                    isModePickerOpen ? "bg-white/15 text-white" : "text-[var(--dsh-text-secondary,#c4c4d6)] hover:text-white hover:bg-white/5"
                  }`}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-white/80">
                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                  </svg>
                  <span className="font-medium">{modeOptions[activeMode]?.label || "작업 공간 안에서 수정"}</span>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={`text-white/50 transition-transform ${isModePickerOpen ? "rotate-180" : ""}`}>
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </button>

                {/* 모드 팝오버 */}
                {isModePickerOpen && (
                  <div className="absolute bottom-[calc(100%+10px)] left-0 z-50 w-[260px] bg-[#161822]/98 backdrop-blur-2xl border border-[var(--dsh-border,rgba(143,166,255,0.25))] rounded-xl shadow-2xl p-1.5 flex flex-col gap-1 text-left select-none animate-in fade-in zoom-in-95">
                    <div className="px-2.5 py-1.5 text-[11px] font-semibold text-[var(--dsh-text-secondary,#8a8aa0)] border-b border-white/5">
                      🛡️ 실행 모드 선택
                    </div>
                    {(Object.keys(modeOptions) as Array<keyof typeof modeOptions>).map((key) => {
                      const opt = modeOptions[key];
                      const isSelected = activeMode === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => {
                            setActiveMode(key);
                            setIsModePickerOpen(false);
                          }}
                          className={`w-full px-2.5 py-2 rounded-lg text-left transition-colors flex items-center justify-between cursor-pointer text-[12px] ${
                            isSelected ? "bg-blue-500/20 text-blue-300 font-semibold" : "hover:bg-white/10 text-white/90"
                          }`}
                        >
                          <div className="flex flex-col">
                            <span className="font-medium">{opt.label}</span>
                            <span className="text-[10px] text-white/50">{opt.desc}</span>
                          </div>
                          {isSelected && <span>✓</span>}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* 우측: 모델 선택기 & TTS & 전송 버튼 */}
            <div className="flex items-center gap-2">
              {/* 모델 선택 드롭다운 버튼 & 팝오버 */}
              <div className="relative" ref={modelPickerRef}>
                <button
                  type="button"
                  onClick={() => setIsModelPickerOpen(!isModelPickerOpen)}
                  className={`h-7 px-2.5 rounded-lg text-[12px] flex items-center gap-1.5 transition-colors cursor-pointer select-none max-w-[260px] ${
                    isModelPickerOpen ? "bg-white/15 text-white" : "text-[var(--dsh-text-secondary,#c4c4d6)] hover:text-white hover:bg-white/5"
                  }`}
                  title={`현재 선택된 모델: ${selectedModelName || selectedModel}\n클릭하여 실시간 모델 전환`}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse flex-shrink-0" />
                  <span className="truncate font-medium">{displayModelTitle}</span>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={`text-white/50 transition-transform ${isModelPickerOpen ? "rotate-180" : ""}`}>
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </button>

                {/* 모델 선택 팝오버 */}
                {isModelPickerOpen && (
                  <div className="absolute bottom-[calc(100%+10px)] right-0 z-50 w-[300px] max-h-[380px] bg-[#161822]/98 backdrop-blur-2xl border border-[var(--dsh-border,rgba(143,166,255,0.25))] rounded-2xl shadow-2xl p-2 flex flex-col text-left select-none animate-in fade-in zoom-in-95">
                    {/* 헤더 & 새로고침 */}
                    <div className="flex items-center justify-between px-2.5 py-1.5 border-b border-white/10 mb-1">
                      <span className="text-[11px] font-semibold text-white/80">🤖 LLM 게이트웨이 모델</span>
                      <button
                        type="button"
                        onClick={handleRefreshModels}
                        disabled={isRefreshingModels}
                        className="text-[11px] text-[var(--dsc-blue,#5f7cf5)] hover:underline cursor-pointer disabled:opacity-50"
                      >
                        {isRefreshingModels ? "새로고침 중..." : "새로고침 ↻"}
                      </button>
                    </div>

                    {/* 모델 목록 */}
                    <div className="overflow-y-auto max-h-[300px] flex flex-col gap-1 pr-1 custom-scrollbar">
                      {activeModels.length === 0 ? (
                        <div className="py-4 text-center text-xs text-white/40">
                          연결 가능한 모델을 불러오는 중...
                        </div>
                      ) : (
                        activeModels.map((m) => {
                          const isSelected = m.id === selectedModel;
                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => {
                                onSelectModel?.(m.id);
                                setIsModelPickerOpen(false);
                              }}
                              className={`w-full px-2.5 py-2 rounded-xl text-left transition-all flex items-center justify-between cursor-pointer ${
                                isSelected
                                  ? "bg-gradient-to-r from-blue-500/20 to-pink-500/20 border border-[var(--dsc-pink,#ff8fbd)]/40 text-white"
                                  : "hover:bg-white/10 text-white/80"
                              }`}
                            >
                              <div className="flex flex-col min-w-0 pr-2">
                                <span className="text-[12px] font-medium truncate text-white">{m.name}</span>
                                {m.description && (
                                  <span className="text-[10px] text-white/40 truncate">{m.description}</span>
                                )}
                              </div>
                              {isSelected && (
                                <span className="text-xs text-[var(--dsc-pink,#ff8fbd)] font-bold shrink-0">✓</span>
                              )}
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* TTS 음성 토글 버튼 */}
              {onToggleTts && (
                <button
                  type="button"
                  onClick={onToggleTts}
                  title={isTtsEnabled ? "TTS 음성 출력 켜짐 (클릭 시 끄기)" : "TTS 음성 출력 꺼짐 (클릭 시 켜기)"}
                  className={`w-7 h-7 rounded-full flex items-center justify-center transition-all cursor-pointer ${
                    isTtsEnabled ? "text-[var(--dsc-pink,#ff8fbd)] bg-white/10" : "text-white/40 hover:text-white/70"
                  }`}
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <rect x="9" y="2" width="6" height="12" rx="3" />
                    <path d="M5 10a7 7 0 0 0 14 0M12 19v3" />
                  </svg>
                </button>
              )}

              {/* 전송 또는 정지 버튼 */}
              {isStreaming ? (
                <button
                  type="button"
                  onClick={onStopStreaming}
                  title="답변 생성 중단"
                  className="w-8 h-8 rounded-full bg-rose-500 hover:bg-rose-600 text-white flex items-center justify-center shrink-0 cursor-pointer active:scale-95 shadow-md transition-all animate-pulse"
                >
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                    <rect x="5" y="5" width="14" height="14" rx="2" />
                  </svg>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSubmit}
                  disabled={!inputText.trim()}
                  aria-label="보내기"
                  title="전송 (Enter)"
                  className="dsc-send w-8 h-8 rounded-full border-0 flex items-center justify-center shrink-0 cursor-pointer active:scale-95 disabled:opacity-35 disabled:cursor-not-allowed shadow-md transition-all"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 19V5M5 12l7-7 7 7" />
                  </svg>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
