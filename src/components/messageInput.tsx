import { IconButton } from "./iconButton";
import { AttachmentPreview, useImageAttachments } from "./imageAttachments";
import { IconChat, IconModels, IconSettings, IconTrash, IconWorkflow } from "./workspace/sidebar/SidebarIcons";
import React, { useEffect, useRef, useState, useCallback } from "react";

type Props = {
  userMessage: string;
  attachments: ReturnType<typeof useImageAttachments>;
  isChatProcessing: boolean;
  isTtsEnabled: boolean;
  onToggleTts: () => void;
  onChangeUserMessage: (
    event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => void;
  onClickSendButton: (event: React.MouseEvent<HTMLButtonElement>) => void;
  onClickCancelButton?: () => void;
  selectedModel?: string;
  modelDisplayName?: string;
  tps?: number | null;
  models?: Array<{ id: string; name: string; root?: string; description?: string }>;
  onChangeSelectedModel?: (model: string) => void;
  onUnloadVram?: (target: "3090ti" | "5090") => Promise<void>;
  onRefreshModels?: () => Promise<void>;
};
type ModelItem = { id: string; name: string; root?: string; description?: string };

function classifyModel(m: ModelItem) {
  const raw = (m.name || m.id || "").trim();
  const match = raw.match(/^(\S+)\s+([^\s(]+)(?:\s*\((.+)\))?$/);
  const icon = match ? match[1] : "🤖";
  const alias = match ? match[2] : m.id;
  const subtitle = match?.[3] || m.description || m.root || "";
  const lower = `${m.id} ${subtitle} ${m.root || ""}`.toLowerCase();

  let tier: number;
  let badge: { label: string; color: string; bg: string; border: string };

  if (lower.includes("lm studio") || lower.includes("lmstudio") || lower.includes("strata") || lower.includes("qfn_dq2") || lower.includes("qfn_dq3") || lower.includes("qfn_coder")) {
    tier = 0;
    badge = { label: "LOCAL 3090", color: "#7dd3fc", bg: "rgba(56, 189, 248, 0.16)", border: "rgba(56, 189, 248, 0.38)" };
  } else if (lower.includes("basalt") || lower.includes("qfn_dq8")) {
    tier = 1;
    badge = { label: "LOCAL 5090", color: "#fda4af", bg: "rgba(244, 63, 94, 0.16)", border: "rgba(244, 63, 94, 0.40)" };
  } else if (lower.includes("gemini") || lower.includes("google")) {
    tier = 2;
    badge = { label: "CLOUD GOOGLE", color: "#6ee7b7", bg: "rgba(16, 185, 129, 0.16)", border: "rgba(52, 211, 153, 0.38)" };
  } else if (lower.includes("openrouter") || lower.includes("solar")) {
    tier = 3;
    badge = { label: "CLOUD OPENROUTER", color: "#d8b4fe", bg: "rgba(168, 85, 247, 0.16)", border: "rgba(192, 132, 252, 0.38)" };
  } else {
    tier = 4;
    const label = lower.includes("exaone") ? "CLOUD EXAONE" : "CLOUD";
    badge = { label, color: "#fcd34d", bg: "rgba(245, 158, 11, 0.16)", border: "rgba(251, 191, 36, 0.38)" };
  }
  return { icon, alias, subtitle, tier, badge };
}

function orderModelsForPicker(list: ModelItem[]): ModelItem[] {
  return [...list]
    .map((item, idx) => ({ item, idx, tier: classifyModel(item).tier }))
    .sort((a, b) => (a.tier !== b.tier ? a.tier - b.tier : a.idx - b.idx))
    .map((entry) => entry.item);
}

function parseModelDisplay(m: ModelItem) {
  return classifyModel(m);
}

export const MessageInput = ({
  userMessage,
  attachments,
  isChatProcessing,
  isTtsEnabled,
  onToggleTts,
  onChangeUserMessage,
  onClickSendButton,
  onClickCancelButton,
  selectedModel,
  modelDisplayName,
  tps,
  models,
  onChangeSelectedModel,
  onUnloadVram,
  onRefreshModels,
}: Props) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isModelPickerOpen, setIsModelPickerOpen] = useState(false);
  const [internalModels, setInternalModels] = useState<Array<{ id: string; name: string; root?: string; description?: string }>>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [hoveredModelId, setHoveredModelId] = useState<string | null>(null);
  const [unloadingTarget, setUnloadingTarget] = useState<"3090ti" | "5090" | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const rawModels = models && models.length > 0 ? models : internalModels;
  const activeModels = orderModelsForPicker(rawModels);

  // Fallback: models prop이 전달되지 않았을 경우 팝업 오픈 시 직접 로드
  useEffect(() => {
    if ((!models || models.length === 0) && isModelPickerOpen && internalModels.length === 0) {
      fetch("/api/models")
        .then((res) => res.json())
        .then((data) => {
          if (data.models) setInternalModels(data.models);
        })
        .catch((err) => console.error("내부 모델 목록 로드 실패:", err));
    }
  }, [models, isModelPickerOpen, internalModels.length]);

  const handleRefresh = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsRefreshing(true);
    try {
      if (onRefreshModels) {
        await onRefreshModels();
      } else {
        const res = await fetch("/api/models");
        if (res.ok) {
          const data = await res.json();
          if (data.models) setInternalModels(data.models);
        }
      }
    } catch (err) {
      console.error("모델 목록 새로고침 실패:", err);
    } finally {
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    if (!isModelPickerOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsModelPickerOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsModelPickerOpen(false);
        inputRef.current?.focus();
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isModelPickerOpen]);

  const handleSelectModelItem = (modelId: string) => {
    setIsModelPickerOpen(false);
    if (modelId !== selectedModel) {
      onChangeSelectedModel?.(modelId);
    }
    inputRef.current?.focus();
  };

  const handleUnloadClick = async (e: React.MouseEvent, target: "3090ti" | "5090") => {
    e.stopPropagation();
    setUnloadingTarget(target);
    try {
      if (onUnloadVram) {
        await onUnloadVram(target);
      } else {
        await fetch("/api/models/unload", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ target }),
        });
      }
    } catch (err) {
      console.error(`[${target}] VRAM 언로드 실패:`, err);
    } finally {
      setUnloadingTarget(null);
      setIsModelPickerOpen(false);
      inputRef.current?.focus();
    }
  };

  const isOtherInputFocused = () => {
    const activeEl = document.activeElement;
    return Boolean(
      activeEl &&
        (activeEl.tagName === "TEXTAREA" ||
          activeEl.tagName === "SELECT" ||
          (activeEl.tagName === "INPUT" && activeEl !== inputRef.current) ||
          activeEl.getAttribute("contenteditable") === "true")
    );
  };

  // 대화 처리가 끝나면 disabled 해제 이후 확실히 입력창에 포커스 복원 (다른 입력 필드 조작 중 강탈 방지)
  useEffect(() => {
    if (isChatProcessing) return;

    const focusAfterReply = () => {
      if (isOtherInputFocused()) return;
      inputRef.current?.focus({ preventScroll: true });
    };

    const rafId = requestAnimationFrame(focusAfterReply);
    const timerId = setTimeout(focusAfterReply, 40);
    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(timerId);
    };
  }, [isChatProcessing]);

  // 일렉트론 트레이 활성화 및 창 포커스 시 항상 입력창에 자동 포커스 (단, 설정창 textarea 등 다른 입력 필드 조작 중일 때는 강탈 방지)
  useEffect(() => {
    const focusInput = () => {
      if (isOtherInputFocused()) return;
      requestAnimationFrame(() => {
        if (isOtherInputFocused()) return;
        inputRef.current?.focus({ preventScroll: true });
      });
      setTimeout(() => {
        if (isOtherInputFocused()) return;
        inputRef.current?.focus({ preventScroll: true });
      }, 50);
    };

    // 1. Electron 트레이 / 창 복원 IPC 리스너 등록
    const cleanupIpc = window.electronAPI?.onFocusInput?.(() => {
      focusInput();
    });

    // 2. 브라우저/OS 레벨 윈도우 focus 이벤트 (트레이 클릭, 작업표시줄 클릭, Alt+Tab 복원 등)
    window.addEventListener("focus", focusInput);

    // 마운트 시 즉시 포커스
    focusInput();

    return () => {
      cleanupIpc?.();
      window.removeEventListener("focus", focusInput);
    };
  }, []);


  return (
    <div className="w-full" style={{ WebkitAppRegion: 'no-drag' }}>
      <div
        className="text-white shadow-2xl"
        style={{
          background: "rgba(17, 16, 26, 0.88)",
          backdropFilter: "blur(20px)",
          WebkitBackdropFilter: "blur(20px)",
          borderTop: "1px solid rgba(255, 255, 255, 0.10)",
        }}
      >
        <div className="mx-auto max-w-4xl" style={{ padding: "12px 16px" }} {...attachments.dropHandlers}>
          <div className="mb-[8px] empty:mb-0">
            <AttachmentPreview att={attachments} model={selectedModel} />
          </div>
          <div className="grid grid-flow-col gap-[8px] grid-cols-[min-content_1fr_min-content] items-center">
            <button
              type="button"
              onClick={onToggleTts}
              title={isTtsEnabled ? "음성 출력 (TTS) 켜짐 - 클릭하여 음소거" : "음성 출력 (TTS) 꺼짐 - 클릭하여 켜기"}
              aria-label={isTtsEnabled ? "음성 출력 켜짐" : "음성 출력 꺼짐"}
              style={{
                width: 40,
                height: 40,
                borderRadius: 12,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
                transition: "all 0.15s ease",
                color: isTtsEnabled ? "#ff8da3" : "rgba(255, 255, 255, 0.55)",
                background: isTtsEnabled ? "rgba(255, 97, 127, 0.18)" : "rgba(255, 255, 255, 0.06)",
                border: isTtsEnabled ? "1px solid rgba(255, 97, 127, 0.42)" : "1px solid rgba(255, 255, 255, 0.10)",
              }}
              className="flex-shrink-0 hover:brightness-110 active:scale-95"
            >
              {isTtsEnabled ? (
                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M13.5 4.06c0-1.336-1.616-2.005-2.56-1.06l-4.5 4.5H4.5A2.25 2.25 0 002.25 9.75v4.5A2.25 2.25 0 004.5 16.5h2.44l4.5 4.5c.944.945 2.56.276 2.56-1.06V4.06zM18.54 5.46a.75.75 0 011.06 0 9.75 9.75 0 010 13.08.75.75 0 01-1.06-1.06 8.25 8.25 0 000-10.96.75.75 0 010-1.06zM15.89 8.11a.75.75 0 011.06 0 6 6 0 010 7.78.75.75 0 01-1.06-1.06 4.5 4.5 0 000-5.66.75.75 0 010-1.06z" />
                </svg>
              ) : (
                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M13.5 4.06c0-1.336-1.616-2.005-2.56-1.06l-4.5 4.5H4.5A2.25 2.25 0 002.25 9.75v4.5A2.25 2.25 0 004.5 16.5h2.44l4.5 4.5c.944.945 2.56.276 2.56-1.06V4.06zM17.78 9.22a.75.75 0 10-1.06 1.06L18.44 12l-1.72 1.72a.75.75 0 101.06 1.06l1.72-1.72 1.72 1.72a.75.75 0 101.06-1.06L20.56 12l1.72-1.72a.75.75 0 00-1.06-1.06l-1.72 1.72-1.72-1.72z" />
                </svg>
              )}
            </button>
            <input
              ref={inputRef}
              type="text"
              onPaste={attachments.handlePaste}
              placeholder="궁금한 것을 입력해 보세요"
              onChange={onChangeUserMessage}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                  onClickSendButton(e as any);
                }
              }}
              disabled={isChatProcessing}
              style={{
                height: 40,
                borderRadius: 12,
                padding: "0 14px",
                fontSize: 14,
                fontWeight: 500,
                color: "#f4f4f8",
                background: "rgba(255, 255, 255, 0.07)",
                border: "1px solid rgba(255, 255, 255, 0.12)",
                outline: "none",
              }}
              className="w-full placeholder:text-white/40 focus:border-white/30 transition-colors"
              value={userMessage}
            />
            {isChatProcessing ? (
              <button
                type="button"
                onClick={onClickCancelButton}
                title="답변 생성 중단 (클릭하여 취소)"
                aria-label="답변 생성 중단"
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 12,
                  border: "1px solid rgba(255, 160, 180, 0.3)",
                  background: "linear-gradient(135deg, #fb7185 0%, #e11d48 100%)",
                  color: "#fff",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                }}
                className="group flex-shrink-0 shadow-md select-none hover:brightness-110 active:scale-95 transition-all"
              >
                <div className="group-hover:hidden flex items-center justify-center gap-[4px] w-24 h-24">
                  <span className="w-[5px] h-[5px] bg-white rounded-full animate-dot-1"></span>
                  <span className="w-[5px] h-[5px] bg-white rounded-full animate-dot-2"></span>
                  <span className="w-[5px] h-[5px] bg-white rounded-full animate-dot-3"></span>
                </div>
                <div className="hidden group-hover:flex items-center justify-center w-24 h-24">
                  <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
                    <rect x="4" y="4" width="16" height="16" rx="3" />
                  </svg>
                </div>
              </button>
            ) : (
              <button
                type="button"
                disabled={(!userMessage && !attachments.images.length) || attachments.uploading}
                onClick={onClickSendButton}
                title="전송"
                aria-label="전송"
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 12,
                  border: userMessage ? "1px solid rgba(255, 160, 180, 0.35)" : "1px solid rgba(255, 255, 255, 0.08)",
                  background: userMessage
                    ? "linear-gradient(135deg, #ff5c8a 0%, #e11d48 100%)"
                    : "rgba(255, 255, 255, 0.06)",
                  color: userMessage ? "#ffffff" : "rgba(255, 255, 255, 0.3)",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: userMessage ? "pointer" : "default",
                  transition: "all 0.15s ease",
                }}
                className="flex-shrink-0 active:scale-95"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M3.478 2.405a.75.75 0 00-.926.94l2.432 7.905H13.5a.75.75 0 010 1.5H4.984l-2.432 7.905a.75.75 0 00.926.94 60.519 60.519 0 0018.445-8.986.75.75 0 000-1.218A60.517 60.517 0 003.478 2.405z" />
                </svg>
              </button>
            )}
          </div>
        </div>
        <div
          className="text-white font-Montserrat flex items-center justify-between text-xs select-none min-h-[38px] w-full relative"
          style={{
            padding: "7px 16px",
            background: "rgba(12, 11, 20, 0.92)",
            borderTop: "1px solid rgba(255, 255, 255, 0.06)",
          }}
        >
          {/* 창 맨 좌측: 모델명 뱃지 (좌측 정렬) & 빠른 모델 전환 팝오버 */}
          <div className="flex-1 flex items-center justify-start relative" ref={dropdownRef}>
            {selectedModel && (
              <button
                type="button"
                onClick={() => setIsModelPickerOpen((prev) => !prev)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "4px 10px",
                  borderRadius: 9,
                  fontSize: 11.5,
                  fontWeight: 600,
                  maxWidth: 165,
                  cursor: "pointer",
                  transition: "all 0.15s ease",
                  background: isModelPickerOpen ? "rgba(16, 185, 129, 0.18)" : "rgba(255, 255, 255, 0.06)",
                  border: isModelPickerOpen
                    ? "1px solid rgba(52, 211, 153, 0.5)"
                    : "1px solid rgba(255, 255, 255, 0.12)",
                  color: "#e2e8f0",
                }}
                className="font-sans select-none hover:bg-white/10"
                title={`현재 Hermes 연결 모델: ${modelDisplayName || selectedModel}\n클릭하여 설정창 없이 바로 변경`}
                aria-label="Hermes 모델 변경 메뉴 열기"
                aria-expanded={isModelPickerOpen}
              >
                <span style={{ color: "#6ee7b7", display: "inline-flex", flexShrink: 0 }}>
                  <IconModels size={13} />
                </span>
                <span className="truncate font-medium" style={{ color: "#a7f3d0", fontSize: 11.5 }}>
                  {(modelDisplayName || selectedModel).replace(/^\S+\s+/, "")}
                </span>
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="11"
                  height="11"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className={`text-white/60 transition-transform duration-200 flex-shrink-0 ${
                    isModelPickerOpen ? "rotate-180 text-emerald-300" : ""
                  }`}
                >
                  <polyline points="18 15 12 9 6 15" />
                </svg>
              </button>
            )}

            {/* 빠른 모델 선택 팝오버 메뉴 */}
            {isModelPickerOpen && (
              <div
                className="absolute bottom-[calc(100%+10px)] left-0 z-50 overflow-hidden font-sans text-left"
                style={{
                  width: 316,
                  zIndex: 9999,
                  pointerEvents: "auto",
                  WebkitAppRegion: "no-drag",
                  borderRadius: 16,
                  background: "linear-gradient(180deg, rgba(24, 22, 34, 0.96) 0%, rgba(16, 15, 24, 0.97) 100%)",
                  backdropFilter: "blur(20px)",
                  WebkitBackdropFilter: "blur(20px)",
                  border: "1px solid rgba(255, 255, 255, 0.12)",
                  boxShadow: "0 20px 50px rgba(0, 0, 0, 0.6), inset 0 1px 0 rgba(255, 255, 255, 0.08)",
                } as React.CSSProperties}
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
              >
                {/* 팝오버 헤더 */}
                <div
                  className="flex items-center justify-between"
                  style={{
                    padding: "10px 12px",
                    background: "rgba(255, 255, 255, 0.03)",
                    borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
                  }}
                >
                  <span style={{ fontSize: 13.5, fontWeight: 800, letterSpacing: "0.04em", color: "rgba(255,255,255,0.94)" }}>
                    MODEL CHANGE
                  </span>
                  <div className="flex items-center" style={{ gap: 4 }}>
                    <button
                      type="button"
                      onClick={handleRefresh}
                      disabled={isRefreshing}
                      style={{
                        padding: 5,
                        borderRadius: 8,
                        border: "none",
                        background: "transparent",
                        color: "rgba(255,255,255,0.6)",
                        cursor: "pointer",
                      }}
                      className="hover:text-white hover:bg-white/10 transition-colors disabled:opacity-50"
                      title="모델 목록 새로고침"
                    >
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="13"
                        height="13"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className={isRefreshing ? "animate-spin text-emerald-400" : ""}
                      >
                        <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsModelPickerOpen(false);
                        inputRef.current?.focus();
                      }}
                      style={{
                        padding: 5,
                        borderRadius: 8,
                        border: "none",
                        background: "transparent",
                        color: "rgba(255,255,255,0.6)",
                        cursor: "pointer",
                      }}
                      className="hover:text-white hover:bg-white/10 transition-colors"
                      title="닫기"
                    >
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="13"
                        height="13"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <line x1="18" y1="6" x2="6" y2="18" />
                        <line x1="6" y1="6" x2="18" y2="18" />
                      </svg>
                    </button>
                  </div>
                </div>

                {/* 모델 목록 스크롤 영역 */}
                <div
                  className="max-h-[280px] overflow-y-auto custom-scrollbar"
                  style={{ padding: "8px", display: "flex", flexDirection: "column", gap: 4 }}
                >
                  {activeModels.length > 0 ? (
                    activeModels.map((m) => {
                      const isActive = m.id === selectedModel;
                      const isHovered = hoveredModelId === m.id;
                      const { alias, subtitle, badge } = parseModelDisplay(m);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            handleSelectModelItem(m.id);
                          }}
                          onClick={(e) => e.stopPropagation()}
                          onMouseEnter={() => setHoveredModelId(m.id)}
                          onMouseLeave={() => setHoveredModelId(null)}
                          style={{
                            width: "100%",
                            textAlign: "left",
                            padding: "7px 9px",
                            borderRadius: 10,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 8,
                            cursor: "pointer",
                            transition: "all 0.14s ease",
                            background: isActive
                              ? "linear-gradient(90deg, rgba(16, 185, 129, 0.20) 0%, rgba(16, 185, 129, 0.08) 100%)"
                              : isHovered
                              ? "rgba(255, 255, 255, 0.08)"
                              : "rgba(255, 255, 255, 0.02)",
                            border: isActive
                              ? "1px solid rgba(52, 211, 153, 0.48)"
                              : isHovered
                              ? "1px solid rgba(255, 255, 255, 0.12)"
                              : "1px solid rgba(255, 255, 255, 0.04)",
                          }}
                        >
                          <div className="flex items-center flex-1 min-w-0" style={{ gap: 9 }}>
                            <span
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                justifyContent: "center",
                                width: 26,
                                height: 26,
                                borderRadius: 8,
                                flexShrink: 0,
                                color: badge.color,
                                background: badge.bg,
                                border: `1px solid ${badge.border}`,
                              }}
                            >
                              <IconModels size={14} />
                            </span>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center" style={{ gap: 6 }}>
                                <span
                                  className="truncate"
                                  style={{
                                    fontSize: 12.5,
                                    fontWeight: 600,
                                    color: isActive ? "#a7f3d0" : "rgba(255, 255, 255, 0.92)",
                                  }}
                                >
                                  {alias}
                                </span>
                                <span
                                  style={{
                                    fontSize: 9.5,
                                    fontWeight: 700,
                                    letterSpacing: "0.03em",
                                    padding: "2px 6px",
                                    borderRadius: 6,
                                    flexShrink: 0,
                                    whiteSpace: "nowrap",
                                    color: badge.color,
                                    background: badge.bg,
                                    border: `1px solid ${badge.border}`,
                                  }}
                                >
                                  {badge.label}
                                </span>
                              </div>
                              {subtitle && (
                                <div
                                  className="truncate"
                                  style={{
                                    fontSize: 10.5,
                                    color: isActive ? "rgba(167, 243, 208, 0.72)" : "rgba(255, 255, 255, 0.45)",
                                    marginTop: 1,
                                  }}
                                >
                                  {subtitle}
                                </div>
                              )}
                            </div>
                          </div>
                          {isActive && (
                            <span
                              style={{
                                flexShrink: 0,
                                display: "inline-flex",
                                alignItems: "center",
                                justifyContent: "center",
                                width: 18,
                                height: 18,
                                borderRadius: 999,
                                background: "rgba(16, 185, 129, 0.28)",
                                color: "#6ee7b7",
                                fontSize: 11,
                                fontWeight: 700,
                              }}
                            >
                              ✓
                            </span>
                          )}
                        </button>
                      );
                    })
                  ) : (
                    <div className="py-6 text-center text-xs text-white/50">
                      사용 가능한 모델이 없습니다.
                    </div>
                  )}
                </div>

                {/* VRAM 비우기 액션 푸터: 3090ti / 5090 한 줄 2분할 버튼 */}
                <div
                  style={{
                    padding: "8px",
                    background: "rgba(0, 0, 0, 0.28)",
                    borderTop: "1px solid rgba(255, 255, 255, 0.08)",
                    display: "grid",
                    gridTemplateColumns: "1fr 1fr",
                    gap: 6,
                  }}
                >
                  <button
                    type="button"
                    onClick={(e) => handleUnloadClick(e, "3090ti")}
                    disabled={unloadingTarget !== null}
                    style={{
                      padding: "6px 8px",
                      borderRadius: 9,
                      fontSize: 11.5,
                      fontWeight: 600,
                      color: "rgba(255, 255, 255, 0.88)",
                      background: "rgba(255, 255, 255, 0.06)",
                      border: "1px solid rgba(255, 255, 255, 0.14)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 5,
                      cursor: "pointer",
                      transition: "all 0.14s ease",
                    }}
                    className="hover:brightness-125 disabled:opacity-50"
                    title="RTX 3090 Ti (로컬 LM Studio) VRAM 모델 언로드"
                  >
                    <IconTrash size={12} />
                    <span className="truncate">{unloadingTarget === "3090ti" ? "비우는 중..." : "3090ti 비우기"}</span>
                  </button>

                  <button
                    type="button"
                    onClick={(e) => handleUnloadClick(e, "5090")}
                    disabled={unloadingTarget !== null}
                    style={{
                      padding: "6px 8px",
                      borderRadius: 9,
                      fontSize: 11.5,
                      fontWeight: 600,
                      color: "rgba(255, 255, 255, 0.88)",
                      background: "rgba(255, 255, 255, 0.06)",
                      border: "1px solid rgba(255, 255, 255, 0.14)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 5,
                      cursor: "pointer",
                      transition: "all 0.14s ease",
                    }}
                    className="hover:brightness-125 disabled:opacity-50"
                    title="RTX 5090 (Basalt 원격 서버) VRAM 모델 언로드"
                  >
                    <IconTrash size={12} />
                    <span className="truncate">{unloadingTarget === "5090" ? "비우는 중..." : "5090 비우기"}</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* 중앙 퀵 액션 아이콘: 설정 · 대화 · 워크스페이스 */}
          <div className="flex items-center justify-center flex-shrink-0" style={{ gap: 8 }}>
            <button
              type="button"
              onClick={() => window.dispatchEvent(new Event("zena:open-settings"))}
              style={{
                width: 38,
                height: 34,
                borderRadius: 9,
                border: "none",
                background: "transparent",
                color: "rgba(255, 255, 255, 0.88)",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
                transition: "all 0.15s ease",
              }}
              className="hover:bg-white/10 hover:text-white active:scale-95"
              title="설정"
              aria-label="설정"
            >
              <IconSettings size={21} />
            </button>

            <button
              type="button"
              onClick={() => window.dispatchEvent(new Event("zena:toggle-chatlog"))}
              style={{
                width: 38,
                height: 34,
                borderRadius: 9,
                border: "none",
                background: "transparent",
                color: "rgba(255, 255, 255, 0.88)",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
                transition: "all 0.15s ease",
              }}
              className="hover:bg-white/10 hover:text-white active:scale-95"
              title="대화"
              aria-label="대화"
            >
              <IconChat size={21} />
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (typeof window !== "undefined") {
                  const api = (window as any).electronAPI;
                  if (api && typeof api.openWorkspace === "function") {
                    api.openWorkspace();
                  } else {
                    window.open("/chat", "_blank");
                  }
                }
              }}
              style={{
                width: 38,
                height: 34,
                borderRadius: 9,
                border: "none",
                background: "transparent",
                color: "rgba(255, 255, 255, 0.88)",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
                transition: "all 0.15s ease",
              }}
              className="hover:bg-white/10 hover:text-white active:scale-95"
              title="워크스페이스"
              aria-label="워크스페이스"
            >
              <svg
                width={21}
                height={21}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.75}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect x="3" y="3" width="18" height="18" rx="3" />
                <path d="M9 3v18" />
                <path d="M13 8h4" />
                <path d="M13 12h4" />
              </svg>
            </button>
          </div>

          {/* 창 맨 우측: TPS 뱃지 (우측 끝 출력) */}
          <div className="flex-1 flex items-center justify-end">
            {typeof tps === "number" && tps > 0 && (
              <div
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                  padding: "3px 9px",
                  borderRadius: 999,
                  background: isChatProcessing ? "rgba(245, 158, 11, 0.18)" : "rgba(245, 158, 11, 0.10)",
                  border: isChatProcessing
                    ? "1px solid rgba(251, 191, 36, 0.45)"
                    : "1px solid rgba(251, 191, 36, 0.25)",
                  color: "#fcd34d",
                }}
                className={`text-xs font-sans font-medium transition-all duration-300 ${
                  isChatProcessing ? "animate-pulse" : ""
                }`}
                title={isChatProcessing ? "실시간 토큰 생성 속도" : "마지막 대화 토큰 생성 속도"}
              >
                <IconWorkflow size={11} />
                <span className="font-mono text-[11px] font-semibold">{tps.toFixed(1)}</span>
                <span style={{ fontSize: 9.5, opacity: 0.75 }} className="font-sans tracking-tight">TPS</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
