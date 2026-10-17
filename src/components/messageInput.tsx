import { IconButton } from "./iconButton";
import React, { useEffect, useRef } from "react";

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
}: Props) => {
  const inputRef = useRef<HTMLInputElement>(null);

  // 대화 처리가 끝나면 자동으로 입력창에 포커스
  useEffect(() => {
    if (!isChatProcessing) {
      inputRef.current?.focus();
    }
  }, [isChatProcessing]);

  // 일렉트론 트레이 활성화 및 창 포커스 시 항상 입력창에 자동 포커스 (단, 설정창 textarea 등 다른 입력 필드 조작 중일 때는 강탈 방지)
  useEffect(() => {
    const isOtherInputFocused = () => {
      const activeEl = document.activeElement;
      return (
        activeEl &&
        (activeEl.tagName === "TEXTAREA" ||
          (activeEl.tagName === "INPUT" && activeEl !== inputRef.current) ||
          activeEl.getAttribute("contenteditable") === "true")
      );
    };

    const focusInput = () => {
      if (isOtherInputFocused()) return;
      requestAnimationFrame(() => {
        if (isOtherInputFocused()) return;
        inputRef.current?.focus();
      });
      setTimeout(() => {
        if (isOtherInputFocused()) return;
        inputRef.current?.focus();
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
        <div className="py-[8px] px-[16px] bg-[#413D43] text-white font-Montserrat flex items-center justify-between text-xs select-none min-h-[38px] w-full">
          {/* 창 맨 좌측: 모델명 뱃지 (좌측 정렬) */}
          <div className="flex-1 flex items-center justify-start">
            {selectedModel && (
              <div
                className="inline-flex items-center gap-[6px] px-[8px] py-[2px] rounded-full bg-black/40 border border-white/10 text-white/90 text-xs font-sans shadow-sm transition-all duration-300 hover:bg-black/60 max-w-[130px]"
                title={`현재 Hermes 연결 모델: ${modelDisplayName || selectedModel}`}
              >
                <span className="w-[6px] h-[6px] rounded-full bg-emerald-400 animate-pulse flex-shrink-0" />
                <span className="truncate font-medium text-emerald-300 text-[11px]">
                  {modelDisplayName || selectedModel}
                </span>
              </div>
            )}
          </div>

          {/* 중앙 고정 텍스트 */}
          <span className="font-medium tracking-wide text-center flex-shrink-0 px-8 text-white/75 truncate">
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
