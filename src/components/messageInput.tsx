import { IconButton } from "./iconButton";
import React, { useEffect, useRef, useState, useCallback } from "react";

type Props = {
  userMessage: string;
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
export const MessageInput = ({
  userMessage,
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
  const [unloadingTarget, setUnloadingTarget] = useState<"3090ti" | "5090" | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const activeModels = models && models.length > 0 ? models : internalModels;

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
      <div className="bg-white/20 backdrop-blur-md text-black border-t border-white/10 shadow-lg">
        <div className="mx-auto max-w-4xl p-16">
          <div className="grid grid-flow-col gap-[8px] grid-cols-[min-content_1fr_min-content]">
            <button
              type="button"
              onClick={onToggleTts}
              title={isTtsEnabled ? "음성 출력 (TTS) 켜짐 - 클릭하여 음소거" : "음성 출력 (TTS) 꺼짐 - 클릭하여 켜기"}
              aria-label={isTtsEnabled ? "음성 출력 켜짐" : "음성 출력 꺼짐"}
              className={`w-[40px] h-[40px] min-w-[40px] min-h-[40px] flex-shrink-0 aspect-square rounded-16 text-sm p-8 text-center inline-flex items-center justify-center transition-all duration-200 ${
                isTtsEnabled
                  ? "bg-secondary hover:bg-secondary-hover active:bg-secondary-press text-white"
                  : "bg-surface1 hover:bg-surface1-hover active:bg-surface1 text-text-secondary opacity-70"
              }`}
            >
              {isTtsEnabled ? (
                <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M13.5 4.06c0-1.336-1.616-2.005-2.56-1.06l-4.5 4.5H4.5A2.25 2.25 0 002.25 9.75v4.5A2.25 2.25 0 004.5 16.5h2.44l4.5 4.5c.944.945 2.56.276 2.56-1.06V4.06zM18.54 5.46a.75.75 0 011.06 0 9.75 9.75 0 010 13.08.75.75 0 01-1.06-1.06 8.25 8.25 0 000-10.96.75.75 0 010-1.06zM15.89 8.11a.75.75 0 011.06 0 6 6 0 010 7.78.75.75 0 01-1.06-1.06 4.5 4.5 0 000-5.66.75.75 0 010-1.06z" />
                </svg>
              ) : (
                <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M13.5 4.06c0-1.336-1.616-2.005-2.56-1.06l-4.5 4.5H4.5A2.25 2.25 0 002.25 9.75v4.5A2.25 2.25 0 004.5 16.5h2.44l4.5 4.5c.944.945 2.56.276 2.56-1.06V4.06zM17.78 9.22a.75.75 0 10-1.06 1.06L18.44 12l-1.72 1.72a.75.75 0 101.06 1.06l1.72-1.72 1.72 1.72a.75.75 0 101.06-1.06L20.56 12l1.72-1.72a.75.75 0 00-1.06-1.06l-1.72 1.72-1.72-1.72z" />
                </svg>
              )}
            </button>
            <input
              ref={inputRef}
              type="text"
              placeholder="궁금한 것을 입력해 보세요"
              onChange={onChangeUserMessage}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                  onClickSendButton(e as any);
                }
              }}
              disabled={isChatProcessing}
              className="bg-surface1 hover:bg-surface1-hover focus:bg-surface1 disabled:bg-surface1-disabled disabled:text-primary-disabled rounded-16 w-full px-16 text-text-primary typography-16 font-bold disabled"
              value={userMessage}
            ></input>
            {isChatProcessing ? (
              <button
                type="button"
                onClick={onClickCancelButton}
                title="답변 생성 중단 (클릭하여 취소)"
                aria-label="답변 생성 중단"
                className="group w-[40px] h-[40px] min-w-[40px] min-h-[40px] flex-shrink-0 aspect-square bg-secondary hover:bg-rose-600 active:bg-rose-700 text-white rounded-16 text-sm p-8 text-center inline-flex items-center justify-center transition-all duration-200 cursor-pointer shadow-md select-none"
              >
                {/* 평소에는 순차적으로 통통 튀는 움직이는 점 3개, 마우스 오버 시 정지(■) 아이콘으로 변환 */}
                <div className="group-hover:hidden flex items-center justify-center gap-[4px] w-24 h-24">
                  <span className="w-[5px] h-[5px] bg-white rounded-full animate-dot-1"></span>
                  <span className="w-[5px] h-[5px] bg-white rounded-full animate-dot-2"></span>
                  <span className="w-[5px] h-[5px] bg-white rounded-full animate-dot-3"></span>
                </div>
                <div className="hidden group-hover:flex items-center justify-center w-24 h-24">
                  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                    <rect x="4" y="4" width="16" height="16" rx="3" />
                  </svg>
                </div>
              </button>
            ) : (
              <IconButton
                iconName="24/Send"
                className="w-[40px] h-[40px] min-w-[40px] min-h-[40px] flex-shrink-0 aspect-square bg-secondary hover:bg-secondary-hover active:bg-secondary-press disabled:bg-secondary-disabled text-white !mr-0"
                isProcessing={false}
                disabled={!userMessage}
                onClick={onClickSendButton}
                title="전송"
              />
            )}
          </div>
        </div>
        <div className="py-[8px] px-[16px] bg-[#413D43] text-white font-Montserrat flex items-center justify-between text-xs select-none min-h-[38px] w-full relative">
          {/* 창 맨 좌측: 모델명 뱃지 (좌측 정렬) & 빠른 모델 전환 팝오버 */}
          <div className="flex-1 flex items-center justify-start relative" ref={dropdownRef}>
            {selectedModel && (
              <button
                type="button"
                onClick={() => setIsModelPickerOpen((prev) => !prev)}
                className={`inline-flex items-center gap-[5px] px-[8px] py-[3px] rounded-full text-xs font-sans shadow-sm transition-all duration-200 cursor-pointer select-none max-w-[140px] border ${
                  isModelPickerOpen
                    ? "bg-black/85 border-emerald-400 text-white shadow-emerald-500/20 shadow-md ring-1 ring-emerald-400/50"
                    : "bg-black/45 border-white/15 text-white/90 hover:bg-black/70 hover:border-emerald-400/60 hover:text-white"
                }`}
                title={`현재 Hermes 연결 모델: ${modelDisplayName || selectedModel}\n클릭하여 설정창 없이 바로 변경`}
                aria-label="Hermes 모델 변경 메뉴 열기"
                aria-expanded={isModelPickerOpen}
              >
                <span className="w-[6px] h-[6px] rounded-full bg-emerald-400 animate-pulse flex-shrink-0" />
                <span className="truncate font-medium text-emerald-300 text-[11px]">
                  {modelDisplayName || selectedModel}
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
                className="absolute bottom-[calc(100%+10px)] left-0 z-50 w-[290px] bg-[#1a1822]/95 backdrop-blur-xl border border-white/15 rounded-xl shadow-2xl overflow-hidden font-sans text-left"
                onClick={(e) => e.stopPropagation()}
              >
                {/* 팝오버 헤더 */}
                <div className="flex items-center justify-between px-3 py-2 bg-white/5 border-b border-white/10 text-white/90">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs">🤖</span>
                    <span className="text-xs font-semibold tracking-tight text-white/90">Model Change</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={handleRefresh}
                      disabled={isRefreshing}
                      className="p-1 rounded-md text-white/60 hover:text-white hover:bg-white/10 transition-colors disabled:opacity-50"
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
                      className="p-1 rounded-md text-white/60 hover:text-white hover:bg-white/10 transition-colors"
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

                {/* 모델 목록 스크롤 영역: 각 모델 별칭과 이름만 표시 */}
                <div className="max-h-[260px] overflow-y-auto p-1.5 space-y-1 custom-scrollbar">
                  {activeModels.length > 0 ? (
                    activeModels.map((m) => {
                      const isActive = m.id === selectedModel;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => handleSelectModelItem(m.id)}
                          className={`w-full text-left px-2.5 py-2 rounded-lg flex items-center justify-between gap-2 transition-all duration-150 cursor-pointer ${
                            isActive
                              ? "bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 shadow-sm"
                              : "hover:bg-white/10 text-white/80 hover:text-white border border-transparent"
                          }`}
                        >
                          <div className="flex-1 min-w-0 pr-1">
                            <span className="text-[12px] font-medium truncate block">
                              {m.name}
                            </span>
                          </div>
                          {isActive && (
                            <span className="flex-shrink-0 inline-flex items-center justify-center w-4 h-4 rounded-full bg-emerald-500/30 text-emerald-300 text-[11px] font-bold">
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
                <div className="border-t border-white/10 p-1.5 bg-black/25">
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={(e) => handleUnloadClick(e, "3090ti")}
                      disabled={unloadingTarget !== null}
                      className="px-2 py-1.5 rounded-lg text-xs font-medium text-amber-300 hover:bg-amber-500/20 hover:text-amber-200 transition-all flex items-center justify-center gap-1 border border-amber-500/20 hover:border-amber-500/40 disabled:opacity-50 cursor-pointer"
                      title="RTX 3090 Ti (로컬 LM Studio) VRAM 모델 언로드"
                    >
                      <span>🧹</span>
                      <span className="truncate">{unloadingTarget === "3090ti" ? "비우는 중..." : "3090ti 비우기"}</span>
                    </button>

                    <button
                      type="button"
                      onClick={(e) => handleUnloadClick(e, "5090")}
                      disabled={unloadingTarget !== null}
                      className="px-2 py-1.5 rounded-lg text-xs font-medium text-rose-300 hover:bg-rose-500/20 hover:text-rose-200 transition-all flex items-center justify-center gap-1 border border-rose-500/20 hover:border-rose-500/40 disabled:opacity-50 cursor-pointer"
                      title="RTX 5090 (Basalt 원격 서버) VRAM 모델 언로드"
                    >
                      <span>⚡</span>
                      <span className="truncate">{unloadingTarget === "5090" ? "비우는 중..." : "5090 비우기"}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 중앙 고정 텍스트 */}
          <span className="font-medium tracking-wide text-center flex-shrink-0 px-3 text-white/75 truncate">
            My Name Is ZENA
          </span>

          {/* 창 맨 우측: TPS 뱃지 (우측 끝 출력) */}
          <div className="flex-1 flex items-center justify-end">
            {typeof tps === "number" && tps > 0 && (
              <div
                className={`inline-flex items-center gap-[4px] px-[8px] py-[2px] rounded-full border text-xs font-sans font-medium transition-all duration-300 shadow-sm ${
                  isChatProcessing
                    ? "bg-amber-500/20 border-amber-400/40 text-amber-300 animate-pulse"
                    : "bg-black/40 border-white/10 text-amber-300/90"
                }`}
                title={isChatProcessing ? "실시간 토큰 생성 속도" : "마지막 대화 토큰 생성 속도"}
              >
                <span className="text-[10px] text-amber-400">⚡</span>
                <span className="font-mono text-[11px] font-semibold">{tps.toFixed(1)}</span>
                <span className="text-[9px] text-amber-300/70 font-sans tracking-tight">TPS</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
