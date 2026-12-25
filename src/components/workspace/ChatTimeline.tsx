import { AttachmentPreview, MessageImages, useImageAttachments } from "@/components/imageAttachments";
import { DEFAULT_IMAGE_PROMPT } from "@/features/chat/attachments";
import React, { useEffect, useRef, useState } from "react";
import { Message } from "@/features/messages/messages";
import { Artifact, HermesProfileId } from "@/types/workspace";
import { cleanDisplayMessage } from "@/utils/textSanitizer";
import {
  IconArrowUp,
  IconArtifacts,
  IconCheck,
  IconChevronDown,
  IconCode,
  IconCopy,
  IconCpu,
  IconFileText,
  IconImage,
  IconModels,
  IconPlus,
  IconRefresh,
  IconShield,
  IconStop,
  IconVideo,
  IconVolume,
  IconVolumeMute,
  IconWorkflow,
  IconWorkspace,
} from "./sidebar/SidebarIcons";

/**
 * 감정/행동 태그([neutral], [happy] 등), 지문/의태어(*미소*, (웃음) 등) 및 스트리밍 미완성 태그 실시간 정제
 */
export const cleanEmotionTags = (text: string, isStreaming = false): string => {
  return cleanDisplayMessage(text, isStreaming);
};

function stripLeadingEmoji(text: string): string {
  return text.replace(/^[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\s]+/u, "").trim();
}

function extractAudioUrls(text: string): string[] {
  const urls = new Set<string>();
  const urlRegex = /https?:\/\/[^\s<>()\[\]"']+/g;
  let match: RegExpExecArray | null;
  while ((match = urlRegex.exec(text)) !== null) {
    const cleanUrl = match[0].replace(/[.,!?;:]+$/, "");
    if (
      /\.(mp3|wav|ogg|m4a|flac|aac)(?:[?#&]|$)/i.test(cleanUrl) ||
      /audiopipe\.suno\.ai/i.test(cleanUrl)
    ) {
      urls.add(cleanUrl);
    }
  }
  return Array.from(urls);
}

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const tokenRegex = /(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<>()\[\]"']+)/g;
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("`") && token.endsWith("`")) {
      parts.push(
        <code
          key={`ic-${keyIdx++}`}
          className="px-[5px] py-[1px] mx-[1px] rounded-[5px] bg-[var(--dsh-code-bg)] border border-[var(--dsh-border-subtle)] font-mono text-[12.5px] text-[var(--dsh-text-primary)]"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("**") && token.endsWith("**")) {
      parts.push(
        <strong key={`bd-${keyIdx++}`} className="font-bold text-[var(--dsh-text-primary)]">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("[")) {
      const mdLinkMatch = token.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
      if (mdLinkMatch) {
        parts.push(
          <a
            key={`lk-${keyIdx++}`}
            href={mdLinkMatch[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2 font-medium break-all hover:brightness-110 transition-all"
            style={{ color: "var(--zena-pink, #ff5c8a)" }}
          >
            {mdLinkMatch[1]}
          </a>
        );
      } else {
        parts.push(token);
      }
    } else if (/^https?:\/\//i.test(token)) {
      const cleanHref = token.replace(/[.,!?;:]+$/, "");
      const trailingPunct = token.slice(cleanHref.length);
      parts.push(
        <a
          key={`ul-${keyIdx++}`}
          href={cleanHref}
          target="_blank"
          rel="noopener noreferrer"
          className="underline underline-offset-2 font-medium break-all hover:brightness-110 transition-all"
          style={{ color: "var(--zena-pink, #ff5c8a)" }}
        >
          {cleanHref}
        </a>
      );
      if (trailingPunct) {
        parts.push(trailingPunct);
      }
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts.length > 0 ? parts : [text];
}

function RichTextBlock({ text }: { text: string }) {
  const lines = text.split("\n");
  const audioUrls = extractAudioUrls(text);

  return (
    <div className="flex flex-col gap-[4px]">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) {
          return <div key={i} className="h-[6px]" />;
        }

        const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
        if (headingMatch) {
          return (
            <div
              key={i}
              className="font-bold text-[15px] text-[var(--dsh-text-primary)] mt-[6px] mb-[2px]"
            >
              {renderInlineMarkdown(headingMatch[2])}
            </div>
          );
        }

        const bulletMatch = trimmed.match(/^[-*•]\s+(.+)$/);
        if (bulletMatch) {
          return (
            <div key={i} className="flex items-start gap-[8px] pl-[4px]">
              <span
                className="w-[5px] h-[5px] rounded-[9999px] shrink-0 mt-[9px]"
                style={{ backgroundColor: "var(--zena-pink, #ff5c8a)" }}
              />
              <span className="flex-1 min-w-0 leading-[1.65]">
                {renderInlineMarkdown(bulletMatch[1])}
              </span>
            </div>
          );
        }

        return (
          <div key={i} className="leading-[1.68] break-words">
            {renderInlineMarkdown(line)}
          </div>
        );
      })}

      {audioUrls.length > 0 && (
        <div className="mt-[8px] flex flex-col gap-[6px]">
          {audioUrls.map((audioUrl, idx) => (
            <div
              key={`${audioUrl}-${idx}`}
              className="p-[8px] rounded-[10px] bg-[var(--dsh-surface-subtle)] border border-[var(--dsh-border-subtle)] flex flex-col gap-[6px]"
            >
              <div className="flex items-center justify-between gap-[8px] px-[2px]">
                <span className="text-[11px] font-semibold text-[var(--dsh-text-secondary)]">
                  오디오 트랙 #{idx + 1}
                </span>
                <a
                  href={audioUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] font-mono underline underline-offset-2 hover:brightness-110"
                  style={{ color: "var(--zena-pink, #ff5c8a)" }}
                >
                  새 탭 / 다운로드 ↗
                </a>
              </div>
              <audio controls preload="none" src={audioUrl} className="w-full h-[34px]" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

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

  const isRunning =
    status === "running" || title.includes("생성 중") || title.includes("가동 중");
  const isVideo = title.includes("영상") || title.includes("비디오");
  const isImage = title.includes("이미지") || title.includes("그림");

  return (
    <div className="my-[6px] rounded-[12px] border border-[var(--dsh-border-subtle)] bg-[var(--dsh-card-bg)] overflow-hidden shadow-sm backdrop-blur-md transition-all">
      <div
        onClick={() => setIsOpen(!isOpen)}
        className="px-[14px] py-[10px] flex items-center justify-between gap-[10px] cursor-pointer hover:bg-[var(--dsh-surface-hover)] transition-colors select-none"
      >
        <div className="flex items-center gap-[8px] min-w-0">
          <span
            className="w-[26px] h-[26px] rounded-[8px] flex items-center justify-center shrink-0"
            style={{
              backgroundColor: "var(--zena-pink-bg, rgba(255,92,138,0.12))",
              color: "var(--zena-pink, #ff5c8a)",
            }}
          >
            {isVideo ? (
              <IconVideo size={14} />
            ) : isImage ? (
              <IconImage size={14} />
            ) : (
              <IconWorkflow size={14} />
            )}
          </span>
          <span className="text-[12.5px] font-semibold text-[var(--dsh-text-primary)] truncate">
            {stripLeadingEmoji(title)}
          </span>
          {isRunning ? (
            <span className="px-[8px] py-[2px] rounded-[9999px] text-[10px] font-mono bg-sky-500/10 text-sky-400 border border-sky-500/25 flex items-center gap-[5px] animate-pulse shrink-0">
              <span className="w-[5px] h-[5px] rounded-[9999px] bg-sky-400" />
              연산 중
            </span>
          ) : (
            <span className="px-[8px] py-[2px] rounded-[9999px] text-[10px] font-mono bg-emerald-500/10 text-emerald-400 border border-emerald-500/25 flex items-center gap-[4px] shrink-0">
              <IconCheck size={10} />
              완료
            </span>
          )}
        </div>
        <div className="flex items-center gap-[8px] shrink-0">
          {onOpenArtifact && !isRunning && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenArtifact();
              }}
              className="h-[26px] px-[9px] text-[11px] font-semibold rounded-[7px] bg-[var(--dsh-surface-subtle)] hover:bg-[var(--dsh-surface-hover)] text-[var(--dsh-text-primary)] border border-[var(--dsh-border-subtle)] transition-all flex items-center gap-[5px] cursor-pointer"
            >
              <IconArtifacts size={12} />
              <span>캔버스 열기</span>
            </button>
          )}
          <IconChevronDown
            size={13}
            className={`text-[var(--dsh-text-muted)] transition-transform duration-200 ${
              isOpen ? "rotate-180" : ""
            }`}
          />
        </div>
      </div>

      {isOpen && (
        <div className="px-[14px] py-[10px] border-t border-[var(--dsh-border-subtle)] bg-[var(--dsh-code-bg)] text-[12px] font-mono text-[var(--dsh-text-secondary)] whitespace-pre-wrap leading-relaxed select-text">
          {content}
        </div>
      )}
    </div>
  );
};

const CodeBlockCard = ({
  lang,
  code,
  onOpenArtifact,
}: {
  lang: string;
  code: string;
  onOpenArtifact: () => void;
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(code).catch(() => {});
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }
  };

  return (
    <div className="my-[10px] rounded-[12px] overflow-hidden border border-[var(--dsh-border-subtle)] bg-[var(--dsh-code-bg)] shadow-sm">
      <div className="px-[12px] py-[8px] bg-[var(--dsh-surface-subtle)] border-b border-[var(--dsh-border-subtle)] flex items-center justify-between gap-[8px]">
        <span className="flex items-center gap-[6px] text-[11.5px] font-mono font-semibold text-[var(--dsh-text-secondary)]">
          <IconCode size={13} />
          <span>{lang}</span>
        </span>
        <div className="flex items-center gap-[6px]">
          <button
            type="button"
            onClick={handleCopy}
            className="h-[24px] px-[8px] rounded-[6px] bg-[var(--dsh-card-bg)] hover:bg-[var(--dsh-surface-hover)] border border-[var(--dsh-border-subtle)] text-[10.5px] font-medium text-[var(--dsh-text-secondary)] hover:text-[var(--dsh-text-primary)] flex items-center gap-[4px] transition-colors cursor-pointer"
          >
            {copied ? <IconCheck size={11} /> : <IconCopy size={11} />}
            <span>{copied ? "복사됨" : "복사"}</span>
          </button>
          <button
            type="button"
            onClick={onOpenArtifact}
            className="h-[24px] px-[8px] rounded-[6px] text-[10.5px] font-semibold flex items-center gap-[4px] transition-all cursor-pointer hover:brightness-110"
            style={{
              backgroundColor: "var(--zena-pink-bg, rgba(255,92,138,0.12))",
              border: "1px solid var(--zena-pink-border, rgba(255,92,138,0.45))",
              color: "var(--zena-pink, #ff5c8a)",
            }}
          >
            <IconArtifacts size={11} />
            <span>캔버스 열기</span>
          </button>
        </div>
      </div>
      <pre
        className={`p-[14px] text-[12.5px] font-mono text-[var(--dsh-text-primary)] leading-[1.6] select-text ${
          /^(?:text|txt|prompt|lyrics|markdown|md|)$/i.test(lang.trim())
            ? "whitespace-pre-wrap break-words"
            : "overflow-x-auto"
        }`}
      >
        <code>{code}</code>
      </pre>
    </div>
  );
};

type Props = {
  messages: Message[];
  streamingText: string;
  isStreaming: boolean;
  onSendMessage: (text: string, options?: { mediaDirect?: boolean; images?: string[] }) => void;
  hasPendingSunoDraft?: boolean;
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
  activeProfile?: HermesProfileId;
  isProfileOverridden?: boolean;
};

export const ChatTimeline = ({
  messages,
  streamingText,
  isStreaming,
  onSendMessage,
  hasPendingSunoDraft = false,
  onStopStreaming,
  onOpenArtifact,
  selectedModelName,
  isTtsEnabled = true,
  onToggleTts,
  tps,
  isLoadingSession = false,
  models = [],
  selectedModel = "solar",
  onSelectModel,
  activeProfile,
  isProfileOverridden = false,
}: Props) => {
  const [inputText, setInputText] = useState("");
  const att = useImageAttachments();
  const [isModelPickerOpen, setIsModelPickerOpen] = useState(false);
  const [isModePickerOpen, setIsModePickerOpen] = useState(false);
  const [isPlusMenuOpen, setIsPlusMenuOpen] = useState(false);
  const [activeMode, setActiveMode] = useState<"workspace" | "chat" | "fast5090">(
    "workspace"
  );
  const [internalModels, setInternalModels] = useState<
    Array<{ id: string; name: string; root?: string; description?: string }>
  >([]);
  const [isRefreshingModels, setIsRefreshingModels] = useState(false);
  const [copiedMsgIdx, setCopiedMsgIdx] = useState<number | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const prevIsStreamingRef = useRef<boolean | null>(null);
  const modelPickerRef = useRef<HTMLDivElement>(null);
  const modePickerRef = useRef<HTMLDivElement>(null);
  const plusMenuRef = useRef<HTMLDivElement>(null);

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

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, streamingText]);

  // 마운트 시 및 답변 스트리밍 종료 직후 입력창에 자동 포커스 (다른 입력 필드 조작 중 강탈 방지)
  useEffect(() => {
    const wasStreaming = prevIsStreamingRef.current;
    prevIsStreamingRef.current = isStreaming;

    const shouldFocus =
      !isStreaming && (wasStreaming === null || wasStreaming === true);
    if (!shouldFocus) return;

    const isOtherInputFocused = () => {
      const activeEl = document.activeElement;
      if (!activeEl || activeEl === textareaRef.current) return false;
      return (
        activeEl.tagName === "INPUT" ||
        activeEl.tagName === "TEXTAREA" ||
        activeEl.tagName === "SELECT" ||
        activeEl.getAttribute("contenteditable") === "true"
      );
    };

    const focusTextarea = () => {
      if (isOtherInputFocused()) return;
      textareaRef.current?.focus({ preventScroll: true });
    };

    const rafId = requestAnimationFrame(focusTextarea);
    const timerId = setTimeout(focusTextarea, 40);
    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(timerId);
    };
  }, [isStreaming]);

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (att.uploading || isStreaming) return;
    if (!inputText.trim() && !att.images.length) {
      if (hasPendingSunoDraft) {
        onSendMessage("생성");
      }
      return;
    }
    const images = att.take();
    onSendMessage(inputText.trim() || DEFAULT_IMAGE_PROMPT, {
      mediaDirect: activeMode === "fast5090",
      ...(images.length ? { images } : {}),
    });
    setInputText("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
  };

  const handleTextChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInputText(e.target.value);
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height = `${Math.min(
        textareaRef.current.scrollHeight,
        180
      )}px`;
    }
  };

  useEffect(() => {
    if (!isStreaming) return;
    const handleEscStop = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onStopStreaming();
      }
    };
    window.addEventListener("keydown", handleEscStop);
    return () => window.removeEventListener("keydown", handleEscStop);
  }, [isStreaming, onStopStreaming]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !(e.nativeEvent as any).isComposing) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const fillComposerTemplate = (template: string) => {
    setInputText(template);
    setIsPlusMenuOpen(false);
    if (textareaRef.current) {
      textareaRef.current.focus();
      textareaRef.current.style.height = "auto";
      setTimeout(() => {
        if (textareaRef.current) {
          textareaRef.current.style.height = `${Math.min(
            textareaRef.current.scrollHeight,
            180
          )}px`;
        }
      }, 0);
    }
  };

  const handleCopyMessage = (idx: number, rawText: string) => {
    const clean = cleanEmotionTags(rawText);
    if (typeof navigator !== "undefined" && navigator.clipboard && clean) {
      navigator.clipboard.writeText(clean).catch(() => {});
      setCopiedMsgIdx(idx);
      setTimeout(() => setCopiedMsgIdx(null), 1500);
    }
  };

  const currentModelObj = activeModels.find((m) => m.id === selectedModel);
  const displayModelTitle = (() => {
    if (currentModelObj) {
      const match = currentModelObj.name.match(/\(([^)]+)\)/);
      if (match && match[1]) return match[1];
      return stripLeadingEmoji(currentModelObj.name);
    }
    if (selectedModelName) {
      const match = selectedModelName.match(/\(([^)]+)\)/);
      if (match && match[1]) return match[1];
      return stripLeadingEmoji(selectedModelName);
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
      label: "미디어 직통 생성",
      desc: "명령어 없이 바로 그림·영상 생성 (한가한 GPU)",
    },
  };

  const plusMenuItems = [
    {
      icon: <IconVideo size={15} />,
      label: "영상 생성",
      desc: "MiniMax-H3 비디오 프롬프트 입력",
      action: () =>
        fillComposerTemplate("/영상 신카이 마코토 감성의 푸른 하늘과 언덕"),
    },
    {
      icon: <IconImage size={15} />,
      label: "이미지 생성",
      desc: "MiniMax-H3 2K/4K 이미지 프롬프트 입력",
      action: () => fillComposerTemplate("/이미지 사이버펑크 도시의 네온 야경"),
    },
    {
      icon: (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 18V5l12-2v13" />
          <circle cx="6" cy="18" r="3" />
          <circle cx="18" cy="16" r="3" />
        </svg>
      ),
      label: "음악 생성",
      desc: "SUNO 22종 장르 프리셋 → Suno MCP 작곡",
      action: () => fillComposerTemplate("/작곡 "),
    },
    {
      icon: <IconWorkspace size={15} />,
      label: "워크룸 상태 확인",
      desc: "멀티에이전트 2D 워크룸 상태 조회",
      action: () => {
        onSendMessage("워크룸 열어서 에이전트 협업 상태 보여줘");
        setIsPlusMenuOpen(false);
      },
    },
    {
      icon: <IconFileText size={15} />,
      label: "오늘 작업 요약",
      desc: "현재 세션 대화 및 작업 브리핑",
      action: () => {
        onSendMessage("오늘 진행된 작업 내용 요약해줘");
        setIsPlusMenuOpen(false);
      },
    },
  ];

  const welcomePrompts = [
    {
      icon: <IconImage size={15} />,
      title: "이미지 생성",
      desc: "네온 사이버펑크 일러스트 만들기",
      action: () => fillComposerTemplate("/이미지 "),
    },
    {
      icon: <IconVideo size={15} />,
      title: "영상 생성",
      desc: "사운드 포함 시네마틱 숏클립 렌더링",
      action: () => fillComposerTemplate("/영상 "),
    },
    {
      icon: (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 18V5l12-2v13" />
          <circle cx="6" cy="18" r="3" />
          <circle cx="18" cy="16" r="3" />
        </svg>
      ),
      title: "음악 생성",
      desc: "장르 프리셋 + 감성 가사로 Suno 작곡",
      action: () => fillComposerTemplate("/작곡 "),
    },
    {
      icon: <IconCode size={15} />,
      title: "코드 분석 & 작성",
      desc: "아티팩트 캔버스에 바로 코드 띄우기",
      action: () =>
        fillComposerTemplate("TypeScript로 깔끔한 비동기 큐 구현해줘"),
    },
    {
      icon: <IconFileText size={15} />,
      title: "오늘 작업 브리핑",
      desc: "진행 중인 세션과 핵심 내용 요약",
      action: () => onSendMessage("오늘 진행된 작업 내용 요약해줘"),
    },
  ];

  const renderMessageContent = (rawContent: string, msgIndex: number) => {
    const content = cleanEmotionTags(rawContent, msgIndex === 9999);

    if (
      content.includes("RTX 5090") &&
      (content.includes("생성 중") ||
        content.includes("생성 완료") ||
        content.includes("렌더팜"))
    ) {
      const isVideo = content.includes("영상") || content.includes("비디오");
      const title = content.includes("완료")
        ? `[RTX 5090] MiniMax-H3 ${isVideo ? "영상+오디오" : "고화질 이미지"} 렌더링 완료`
        : `[RTX 5090] MiniMax-H3 ${isVideo ? "영상" : "이미지"} 생성 중`;

      return (
        <DshToolCard
          title={title}
          content={content}
          status={content.includes("완료") ? "done" : "running"}
          onOpenArtifact={() => {
            if (typeof window !== "undefined") {
              const bus = new BroadcastChannel("zena_agent_bus");
              bus.postMessage({ type: "REQ_SNAPSHOT" });
              bus.close();
            }
          }}
        />
      );
    }

    const codeBlockRegex = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
    const parts: React.ReactNode[] = [];
    let lastIndex = 0;
    let match: RegExpExecArray | null;
    let blockIndex = 0;

    while ((match = codeBlockRegex.exec(content)) !== null) {
      if (match.index > lastIndex) {
        parts.push(
          <RichTextBlock
            key={`text-${lastIndex}`}
            text={content.substring(lastIndex, match.index)}
          />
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

      parts.push(
        <CodeBlockCard
          key={`code-${blockIndex}`}
          lang={lang}
          code={code}
          onOpenArtifact={() => onOpenArtifact(artifactObj)}
        />
      );

      lastIndex = match.index + match[0].length;
      blockIndex++;
    }

    if (lastIndex < content.length) {
      parts.push(
        <RichTextBlock
          key={`text-${lastIndex}`}
          text={content.substring(lastIndex)}
        />
      );
    }

    return parts;
  };

  // 빈 어시스턴트 고스트 메시지 필터링
  const visibleMessages = messages.filter((msg) => {
    if (msg.role === "user") return Boolean(msg.content?.trim());
    return Boolean(cleanEmotionTags(msg.content || "").trim());
  });

  return (
    <div className="flex-1 flex flex-col h-full dsh-page-surface text-[var(--dsh-text-primary)] overflow-hidden relative select-none font-sans transition-colors duration-200">
      {/* 1. 상단 슬림 컨텍스트 바 */}
      <div
        className="h-[44px] flex-none border-b border-[var(--dsh-border-subtle)] flex items-center justify-between px-[20px] bg-[var(--dsh-panel-bg)] transition-colors duration-200"
        style={{
          backdropFilter: "blur(var(--dsh-panel-blur, 16px))",
          WebkitBackdropFilter: "blur(var(--dsh-panel-blur, 16px))",
        }}
      >
        <span className="inline-flex items-center gap-[7px] h-[26px] px-[10px] rounded-[9999px] border border-[var(--dsh-border-subtle)] bg-[var(--dsh-surface-subtle)] text-[11.5px] font-medium text-[var(--dsh-text-secondary)] max-w-[260px]">
          <span className="w-[6px] h-[6px] rounded-[9999px] bg-emerald-400 shrink-0" />
          <span className="truncate">{displayModelTitle}</span>
        </span>

        <div className="flex items-center gap-[8px]">
          {typeof tps === "number" && tps > 0 && (
            <span className="inline-flex items-center gap-[5px] h-[26px] px-[10px] rounded-[9999px] border border-[var(--dsh-border-subtle)] bg-[var(--dsh-surface-subtle)] text-[11px] font-mono text-amber-400">
              <IconWorkflow size={12} />
              <span>{tps.toFixed(1)} tok/s</span>
            </span>
          )}
          <span
            className="inline-flex items-center gap-[5px] h-[26px] px-[10px] rounded-[9999px] border text-[11px] font-mono"
            style={
              isProfileOverridden
                ? {
                    backgroundColor: "rgba(245, 158, 11, 0.16)",
                    borderColor: "rgba(251, 191, 36, 0.45)",
                    color: "#fbbf24",
                  }
                : activeProfile === "zena-fast"
                ? {
                    backgroundColor: "rgba(16, 185, 129, 0.14)",
                    borderColor: "rgba(52, 211, 153, 0.42)",
                    color: "#34d399",
                  }
                : activeProfile === "zena"
                ? {
                    backgroundColor: "rgba(139, 92, 246, 0.14)",
                    borderColor: "rgba(167, 139, 250, 0.42)",
                    color: "#a78bfa",
                  }
                : {
                    backgroundColor: "var(--dsh-surface-subtle)",
                    borderColor: "var(--dsh-border-subtle)",
                    color: "var(--dsh-text-muted)",
                  }
            }
          >
            <IconCpu size={12} />
            <span>
              {activeProfile === "zena-fast"
                ? `⚡ zena-fast${isProfileOverridden ? " · 수동" : ""}`
                : activeProfile === "zena"
                ? `🚀 zena${isProfileOverridden ? " · 수동" : ""}`
                : "Hermes Engine"}
            </span>
          </span>
        </div>
      </div>

      {/* 2. 대화 메시지 스크롤 영역 */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto px-[24px] pt-[24px] pb-[148px]"
      >
        <div className="w-full max-w-[780px] mx-auto flex flex-col gap-[20px]">
          {isLoadingSession ? (
            <div className="py-[80px] flex flex-col items-center justify-center gap-[12px]">
              <span
                className="w-[28px] h-[28px] border-2 border-t-transparent rounded-[9999px] animate-spin"
                style={{
                  borderColor: "var(--zena-pink, #ff5c8a)",
                  borderTopColor: "transparent",
                }}
              />
              <span className="text-[12px] text-[var(--dsh-text-muted)] font-mono">
                대화 기록 불러오는 중...
              </span>
            </div>
          ) : visibleMessages.length === 0 && !streamingText ? (
            <div className="py-[56px] flex flex-col items-center justify-center text-center">
              <div
                className="w-[56px] h-[56px] rounded-[18px] mb-[16px] overflow-hidden border p-[2px] bg-[var(--dsh-card-bg)] shadow-lg"
                style={{
                  borderColor: "var(--zena-pink-border, rgba(255,92,138,0.45))",
                  boxShadow: "0 0 24px var(--zena-pink-glow, rgba(255,92,138,0.25))",
                }}
              >
                <img
                  src="/zena-avatar.png"
                  alt="ZENA"
                  className="w-full h-full object-cover object-top rounded-[15px]"
                />
              </div>

              <h1 className="text-[22px] font-bold text-[var(--dsh-text-primary)] tracking-tight mb-[8px]">
                Imagine Everything with{" "}
                <span style={{ color: "var(--zena-pink, #ff5c8a)" }}>ZENA</span>
              </h1>
              <p className="text-[13.5px] font-medium tracking-[0.02em] text-[var(--dsh-text-secondary)] max-w-[440px] leading-relaxed">
                Think it. Prompt it.{" "}
                <span
                  className="font-semibold"
                  style={{ color: "var(--dsh-accent-secondary, #8fa6ff)" }}
                >
                  Manifest
                </span>{" "}
                it.
              </p>

              <div className="grid grid-cols-2 gap-[10px] w-full max-w-[560px] mt-[24px] text-left">
                {welcomePrompts.map((item, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={item.action}
                    className="p-[14px] rounded-[14px] dsh-glass-card hover:border-[var(--zena-pink-border)] hover:bg-[var(--dsh-surface-hover)] transition-all flex items-start gap-[10px] cursor-pointer active:scale-[0.99] group"
                  >
                    <span
                      className="w-[30px] h-[30px] rounded-[9px] flex items-center justify-center shrink-0 mt-[1px]"
                      style={{
                        backgroundColor: "var(--zena-pink-bg, rgba(255,92,138,0.12))",
                        color: "var(--zena-pink, #ff5c8a)",
                      }}
                    >
                      {item.icon}
                    </span>
                    <div className="flex flex-col gap-[2px] min-w-0">
                      <span className="text-[12.5px] font-semibold text-[var(--dsh-text-primary)]">
                        {item.title}
                      </span>
                      <span className="text-[11px] text-[var(--dsh-text-muted)] leading-snug">
                        {item.desc}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            visibleMessages.map((msg, idx) => {
              const isUser = msg.role === "user";
              if (isUser) {
                return (
                  <div
                    key={idx}
                    className="self-end max-w-[74%] px-[16px] py-[11px] rounded-[18px] rounded-br-[4px] text-[14.5px] leading-[1.6] dsc-user-bubble shadow-sm select-text break-words"
                  >
                    <MessageImages images={msg.images} />
                    {renderMessageContent(msg.content, idx)}
                  </div>
                );
              }

              const isCopied = copiedMsgIdx === idx;
              return (
                <div
                  key={idx}
                  className="group flex items-start gap-[12px] max-w-[88%]"
                >
                  <div
                    className="w-[32px] h-[32px] rounded-[10px] overflow-hidden shrink-0 select-none shadow-sm mt-[2px] border bg-[var(--dsh-card-bg)]"
                    style={{
                      borderColor: "var(--zena-pink-border, rgba(255,92,138,0.45))",
                    }}
                  >
                    <img
                      src="/zena-avatar.png"
                      alt="ZENA"
                      className="w-full h-full object-cover object-top"
                    />
                  </div>

                  <div className="flex flex-col gap-[5px] min-w-0 flex-1 items-start">
                    <div className="flex items-center gap-[8px] px-[2px]">
                      <span className="text-[11.5px] font-bold text-[var(--dsh-text-secondary)] tracking-wide">
                        ZENA
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopyMessage(idx, msg.content)}
                        className="opacity-0 group-hover:opacity-100 h-[20px] px-[6px] rounded-[5px] text-[10.5px] text-[var(--dsh-text-muted)] hover:text-[var(--dsh-text-primary)] hover:bg-[var(--dsh-surface-hover)] flex items-center gap-[4px] transition-all cursor-pointer"
                        title="답변 복사"
                      >
                        {isCopied ? <IconCheck size={11} /> : <IconCopy size={11} />}
                        <span>{isCopied ? "복사됨" : "복사"}</span>
                      </button>
                    </div>

                    <div className="w-fit max-w-full px-[16px] py-[12px] rounded-[16px] rounded-tl-[4px] dsh-glass-card text-[14.5px] leading-[1.68] text-[var(--dsh-text-primary)] shadow-sm select-text break-words">
                      {renderMessageContent(msg.content, idx)}
                    </div>
                  </div>
                </div>
              );
            })
          )}

          {/* 실시간 스트리밍 답변 블록 */}
          {isStreaming && (
            <div className="flex items-start gap-[12px] max-w-[88%]">
              <div
                className="w-[32px] h-[32px] rounded-[10px] overflow-hidden shrink-0 select-none shadow-sm animate-pulse mt-[2px] border bg-[var(--dsh-card-bg)]"
                style={{
                  borderColor: "var(--zena-pink-border, rgba(255,92,138,0.45))",
                }}
              >
                <img
                  src="/zena-avatar.png"
                  alt="ZENA"
                  className="w-full h-full object-cover object-top"
                />
              </div>
              <div className="flex flex-col gap-[5px] min-w-0 flex-1 items-start">
                <span className="text-[11.5px] font-bold text-[var(--dsh-text-secondary)] px-[2px] tracking-wide">
                  ZENA
                </span>
                <div className="w-fit max-w-full px-[16px] py-[12px] rounded-[16px] rounded-tl-[4px] dsh-glass-card text-[14.5px] leading-[1.68] text-[var(--dsh-text-primary)] shadow-sm select-text break-words">
                  {cleanEmotionTags(streamingText, true) ? (
                    renderMessageContent(streamingText, 9999)
                  ) : (
                    <div className="flex items-center gap-[8px] py-[2px] text-[12.5px] text-[var(--dsh-text-secondary)]">
                      <div className="flex items-center gap-[4px]">
                        <span
                          className="w-[6px] h-[6px] rounded-[9999px] animate-dot-1"
                          style={{ backgroundColor: "var(--zena-pink, #ff5c8a)" }}
                        />
                        <span
                          className="w-[6px] h-[6px] rounded-[9999px] animate-dot-2"
                          style={{ backgroundColor: "var(--zena-pink, #ff5c8a)" }}
                        />
                        <span
                          className="w-[6px] h-[6px] rounded-[9999px] animate-dot-3"
                          style={{ backgroundColor: "var(--zena-pink, #ff5c8a)" }}
                        />
                      </div>
                      <span>답변을 작성하고 있어요...</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 3. 하단 플로팅 컴포저 카드 */}
      <div className="flex-none flex flex-col items-center px-[20px] pb-[16px] pt-[8px] bg-transparent">
        <div className="dsc-composer w-full max-w-[780px] mx-auto rounded-[20px] px-[16px] pt-[14px] pb-[10px] box-border flex flex-col gap-[10px] relative" {...att.dropHandlers}>
          <AttachmentPreview att={att} model={selectedModel} />
          <textarea
            ref={textareaRef}
            onPaste={att.handlePaste}
            value={inputText}
            onChange={handleTextChange}
            onKeyDown={handleKeyDown}
            placeholder={
              isStreaming
                ? "답변 생성 중… 중단하려면 빨간 정지 버튼 또는 Esc"
                : hasPendingSunoDraft
                ? "초안 대기 중 — Enter만 누르면 바로 Suno 생성 (수정 지시 입력 시 정밀 수정)"
                : "메시지를 보내거나 작업을 요청하세요. (/영상, /이미지, /작곡)"
            }
            rows={1}
            disabled={isStreaming}
            className="w-full min-h-[44px] max-h-[180px] text-[14.5px] leading-[1.6] text-[var(--dsh-text-primary)] placeholder-[var(--dsh-text-muted)] bg-transparent border-none outline-none resize-none font-sans px-[2px]"
          />

          <div className="flex items-center justify-between pt-[8px] border-t border-[var(--dsh-border-subtle)] relative">
            {/* 좌측: [+] 퀵 액션 & 실행 모드 선택 */}
            <div className="flex items-center gap-[6px] min-w-0">
              <div className="relative shrink-0" ref={plusMenuRef}>
                <button
                  type="button"
                  onClick={() => setIsPlusMenuOpen(!isPlusMenuOpen)}
                  title="빠른 실행 도구"
                  className={`w-[32px] h-[32px] rounded-[9999px] flex items-center justify-center transition-all cursor-pointer ${
                    isPlusMenuOpen
                      ? "bg-[var(--dsh-surface-hover)] text-[var(--dsh-text-primary)]"
                      : "bg-[var(--dsh-surface-subtle)] hover:bg-[var(--dsh-surface-hover)] text-[var(--dsh-text-secondary)] hover:text-[var(--dsh-text-primary)]"
                  }`}
                >
                  <IconPlus size={15} />
                </button>

                {isPlusMenuOpen && (
                  <div className="absolute bottom-[44px] left-0 z-50 w-[268px] bg-[var(--dsh-popover-bg)] backdrop-blur-2xl border border-[var(--dsh-border)] rounded-[14px] shadow-2xl p-[8px] flex flex-col gap-[4px] text-left select-none">
                    <div className="px-[10px] py-[6px] text-[11px] font-semibold text-[var(--dsh-text-muted)] border-b border-[var(--dsh-border-subtle)] flex items-center justify-between">
                      <span>빠른 실행 도구</span>
                      <span className="text-[10px]">클릭 시 입력</span>
                    </div>
                    {plusMenuItems.map((item, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={item.action}
                        className="w-full px-[10px] py-[8px] rounded-[10px] text-left hover:bg-[var(--dsh-surface-hover)] transition-all flex items-center gap-[10px] cursor-pointer"
                      >
                        <span
                          className="w-[30px] h-[30px] rounded-[8px] flex items-center justify-center shrink-0"
                          style={{
                            backgroundColor: "var(--zena-pink-bg, rgba(255,92,138,0.12))",
                            color: "var(--zena-pink, #ff5c8a)",
                          }}
                        >
                          {item.icon}
                        </span>
                        <div className="flex flex-col min-w-0">
                          <span className="text-[12px] font-semibold text-[var(--dsh-text-primary)]">
                            {item.label}
                          </span>
                          <span className="text-[10.5px] text-[var(--dsh-text-muted)] truncate">
                            {item.desc}
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="relative min-w-0" ref={modePickerRef}>
                <button
                  type="button"
                  onClick={() => setIsModePickerOpen(!isModePickerOpen)}
                  className={`h-[32px] px-[10px] rounded-[9px] text-[12px] flex items-center gap-[6px] transition-colors cursor-pointer select-none max-w-full ${
                    isModePickerOpen
                      ? "bg-[var(--dsh-surface-hover)] text-[var(--dsh-text-primary)]"
                      : "text-[var(--dsh-text-secondary)] hover:text-[var(--dsh-text-primary)] hover:bg-[var(--dsh-surface-hover)]"
                  }`}
                >
                  <IconShield size={14} className="shrink-0" />
                  <span className="font-medium truncate">
                    {modeOptions[activeMode]?.label || "작업 공간 안에서 수정"}
                  </span>
                  <IconChevronDown
                    size={13}
                    className={`opacity-60 transition-transform shrink-0 ${
                      isModePickerOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>

                {isModePickerOpen && (
                  <div className="absolute bottom-[44px] left-0 z-50 w-[264px] bg-[var(--dsh-popover-bg)] backdrop-blur-2xl border border-[var(--dsh-border)] rounded-[14px] shadow-2xl p-[8px] flex flex-col gap-[4px] text-left select-none">
                    <div className="px-[10px] py-[6px] text-[11px] font-semibold text-[var(--dsh-text-muted)] border-b border-[var(--dsh-border-subtle)]">
                      실행 모드 선택
                    </div>
                    {(
                      Object.keys(modeOptions) as Array<keyof typeof modeOptions>
                    ).map((key) => {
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
                          className={`w-full px-[10px] py-[8px] rounded-[10px] text-left transition-colors flex items-center justify-between gap-[8px] cursor-pointer ${
                            isSelected
                              ? "bg-[var(--zena-pink-bg)] text-[var(--zena-pink)] font-semibold"
                              : "hover:bg-[var(--dsh-surface-hover)] text-[var(--dsh-text-primary)]"
                          }`}
                        >
                          <div className="flex flex-col min-w-0">
                            <span className="text-[12px] font-medium">{opt.label}</span>
                            <span className="text-[10.5px] text-[var(--dsh-text-muted)]">
                              {opt.desc}
                            </span>
                          </div>
                          {isSelected && <IconCheck size={13} className="shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* 우측: 모델 선택기 & TTS & 전송 버튼 */}
            <div className="flex items-center gap-[6px] min-w-0">
              <div className="relative min-w-0" ref={modelPickerRef}>
                <button
                  type="button"
                  onClick={() => setIsModelPickerOpen(!isModelPickerOpen)}
                  className={`h-[32px] px-[10px] rounded-[9px] text-[12px] flex items-center gap-[6px] transition-colors cursor-pointer select-none max-w-[min(240px,100%)] ${
                    isModelPickerOpen
                      ? "bg-[var(--dsh-surface-hover)] text-[var(--dsh-text-primary)]"
                      : "text-[var(--dsh-text-secondary)] hover:text-[var(--dsh-text-primary)] hover:bg-[var(--dsh-surface-hover)]"
                  }`}
                  title={`현재 모델: ${selectedModelName || selectedModel}`}
                >
                  <span className="w-[6px] h-[6px] rounded-[9999px] bg-emerald-400 shrink-0" />
                  <span className="truncate font-medium">{displayModelTitle}</span>
                  <IconChevronDown
                    size={13}
                    className={`opacity-60 transition-transform shrink-0 ${
                      isModelPickerOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>

                {isModelPickerOpen && (
                  <div className="absolute bottom-[44px] right-0 z-50 w-[300px] max-h-[380px] bg-[var(--dsh-popover-bg)] backdrop-blur-2xl border border-[var(--dsh-border)] rounded-[14px] shadow-2xl p-[8px] flex flex-col text-left select-none">
                    <div className="flex items-center justify-between px-[10px] py-[6px] border-b border-[var(--dsh-border-subtle)] mb-[4px]">
                      <span className="text-[11px] font-semibold text-[var(--dsh-text-secondary)] flex items-center gap-[6px]">
                        <IconModels size={13} />
                        <span>LLM 게이트웨이 모델</span>
                      </span>
                      <button
                        type="button"
                        onClick={handleRefreshModels}
                        disabled={isRefreshingModels}
                        className="text-[11px] text-[var(--dsh-text-secondary)] hover:text-[var(--dsh-text-primary)] flex items-center gap-[4px] cursor-pointer disabled:opacity-50"
                      >
                        <IconRefresh
                          size={11}
                          className={isRefreshingModels ? "animate-spin" : ""}
                        />
                        <span>새로고침</span>
                      </button>
                    </div>

                    <div className="overflow-y-auto max-h-[300px] flex flex-col gap-[4px]">
                      {activeModels.length === 0 ? (
                        <div className="py-[16px] text-center text-[12px] text-[var(--dsh-text-muted)]">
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
                              className={`w-full px-[10px] py-[8px] rounded-[10px] text-left transition-all flex items-center justify-between gap-[8px] cursor-pointer ${
                                isSelected
                                  ? "bg-[var(--zena-pink-bg)] border border-[var(--zena-pink-border)] text-[var(--zena-pink)]"
                                  : "border border-transparent hover:bg-[var(--dsh-surface-hover)] text-[var(--dsh-text-primary)]"
                              }`}
                            >
                              <div className="flex flex-col min-w-0">
                                <span className="text-[12px] font-semibold truncate">
                                  {stripLeadingEmoji(m.name)}
                                </span>
                                {m.description && (
                                  <span className="text-[10.5px] text-[var(--dsh-text-muted)] truncate">
                                    {m.description}
                                  </span>
                                )}
                              </div>
                              {isSelected && <IconCheck size={13} className="shrink-0" />}
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>

              {onToggleTts && (
                <button
                  type="button"
                  onClick={onToggleTts}
                  title={isTtsEnabled ? "음성 출력 켜짐 (클릭 시 끄기)" : "음성 출력 꺼짐 (클릭 시 켜기)"}
                  className={`w-[32px] h-[32px] rounded-[9999px] flex items-center justify-center shrink-0 transition-all cursor-pointer ${
                    isTtsEnabled
                      ? "bg-[var(--zena-pink-bg)] text-[var(--zena-pink)]"
                      : "text-[var(--zena-pink)] border border-[var(--zena-pink-border)] hover:bg-[var(--zena-pink-bg)]"
                  }`}
                >
                  {isTtsEnabled ? (
                    <IconVolume size={15} />
                  ) : (
                    <IconVolumeMute size={15} />
                  )}
                </button>
              )}

              {isStreaming ? (
                <button
                  type="button"
                  onClick={onStopStreaming}
                  aria-label="답변 중단"
                  title="답변/추론 즉시 중단 (Esc)"
                  className="w-[34px] h-[34px] rounded-[9999px] text-white flex items-center justify-center shrink-0 cursor-pointer active:scale-95 hover:brightness-110 transition-all"
                  style={{
                    backgroundColor: "#ef4444",
                    boxShadow: "0 0 14px rgba(239, 68, 68, 0.45)",
                  }}
                >
                  <IconStop size={12} />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSubmit}
                  disabled={(!inputText.trim() && !att.images.length) || att.uploading}
                  aria-label="보내기"
                  title="전송 (Enter)"
                  className="dsc-send w-[34px] h-[34px] rounded-[9999px] border-0 flex items-center justify-center shrink-0 cursor-pointer active:scale-95 disabled:opacity-35 disabled:cursor-not-allowed shadow-md transition-all"
                >
                  <IconArrowUp size={16} />
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="text-[10.5px] text-[var(--dsh-text-muted)] text-center mt-[6px]">
          Enter 전송 · Shift+Enter 줄바꿈
        </div>
      </div>
    </div>
  );
};
