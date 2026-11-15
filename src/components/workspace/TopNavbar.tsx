import React from "react";
import { ThemeMode, SpeechStyle, THEME_PRESETS, SPEECH_STYLE_PRESETS } from "@/utils/themeSettings";

type Props = {
  isSidebarOpen: boolean;
  onToggleSidebar: () => void;
  isCanvasOpen: boolean;
  onToggleCanvas: () => void;
  onResetLayout: () => void;
  isCanvasOnly?: boolean;
  onToggleCanvasOnly?: () => void;
  sessionTitle: string;
  selectedModelName: string;
  isBodySynced: boolean;
  sidebarWidth: number;
  canvasWidth: number;
  agentName?: string;
  onOpenSettings?: () => void;
  themeMode?: ThemeMode;
  onChangeThemeMode?: (mode: ThemeMode) => void;
  speechStyle?: SpeechStyle;
  onChangeSpeechStyle?: (style: SpeechStyle) => void;
  isAvatarVisible?: boolean;
  onToggleAvatar?: () => void;
};

export const TopNavbar = ({
  isSidebarOpen,
  onToggleSidebar,
  isCanvasOpen,
  onToggleCanvas,
  onResetLayout,
  isCanvasOnly = false,
  onToggleCanvasOnly,
  sessionTitle,
  selectedModelName,
  isBodySynced,
  sidebarWidth,
  canvasWidth,
  agentName = "ZENA",
  onOpenSettings,
  themeMode = "dsh-dark",
  onChangeThemeMode,
  speechStyle = "tsundere",
  onChangeSpeechStyle,
  isAvatarVisible = true,
  onToggleAvatar,
}: Props) => {
  const handleWindowMinimize = () => {
    if (typeof window !== "undefined" && (window as any).electronAPI?.minimize) {
      (window as any).electronAPI.minimize();
    }
  };

  const handleWindowMaximize = () => {
    if (typeof window !== "undefined" && (window as any).electronAPI?.maximize) {
      (window as any).electronAPI.maximize();
    } else if (document.fullscreenElement) {
      document.exitFullscreen();
    } else {
      document.documentElement.requestFullscreen();
    }
  };

  const handleWindowClose = () => {
    if (typeof window !== "undefined" && (window as any).electronAPI?.close) {
      (window as any).electronAPI.close();
    } else {
      window.close();
    }
  };

  const cycleThemeMode = () => {
    if (!onChangeThemeMode) return;
    const modes: ThemeMode[] = ["dsh-dark", "dsh-pastel", "classic-dark"];
    const curIdx = modes.indexOf(themeMode);
    const nextMode = modes[(curIdx + 1) % modes.length];
    onChangeThemeMode(nextMode);
  };

  const cycleSpeechStyle = () => {
    if (!onChangeSpeechStyle) return;
    const styles: SpeechStyle[] = ["tsundere", "cute", "queen"];
    const curIdx = styles.indexOf(speechStyle);
    const nextStyle = styles[(curIdx + 1) % styles.length];
    onChangeSpeechStyle(nextStyle);
  };

  const curThemeInfo = THEME_PRESETS.find(t => t.id === themeMode) || THEME_PRESETS[0];
  const curSpeechInfo = SPEECH_STYLE_PRESETS.find(s => s.id === speechStyle) || SPEECH_STYLE_PRESETS[0];

  return (
    <header 
      style={{ WebkitAppRegion: 'drag' }}
      className="h-[48px] bg-[var(--dsh-panel-bg,#0E0E15)] border-b border-[var(--dsh-border,rgba(255,255,255,0.1))] px-[16px] flex items-center justify-between select-none shrink-0 z-30 backdrop-blur-xl transition-colors duration-200"
    >
      {/* 1. 좌측: 브랜드 및 세션 상태 */}
      <div 
        style={{ WebkitAppRegion: 'no-drag' }}
        className="flex items-center gap-[10px] min-w-0"
      >
        <div className="flex items-center gap-[8px]">
          <span
            className="w-[10px] h-[10px] rounded-full shadow-[0_0_8px_var(--zena-pink,#ff5c8a)]"
            style={{ backgroundColor: "var(--zena-pink, #ff5c8a)" }}
          />
          <span className="text-[14px] font-black tracking-wider text-[var(--dsh-text-primary,#fff)]">{agentName}</span>
          <span className="text-[9px] font-mono px-[6px] py-[1px] bg-white/10 rounded text-[var(--dsh-text-secondary,#fff)] border border-white/10 font-bold">
            DSH OS
          </span>
        </div>

        <div className="h-[14px] w-[1px] bg-white/10" />

        {/* 현재 세션 제목 */}
        <div className="flex items-center gap-[6px] truncate max-w-[260px] text-[12px] text-[var(--dsh-text-primary,#fff)]">
          <span className="text-[var(--dsh-text-secondary,#fff)] opacity-60">세션 ·</span>
          <span className="font-medium truncate">{sessionTitle || "새로운 워크스페이스 세션"}</span>
        </div>

        {/* 3D 위젯 싱크 인디케이터 */}
        <span
          className={`text-[9px] font-mono px-[8px] py-[2px] rounded-full flex items-center gap-[4px] border transition-all ${
            isBodySynced
              ? "bg-emerald-500/20 text-emerald-400 border-emerald-500/30"
              : "bg-white/5 text-[var(--dsh-text-secondary,#fff)] border-white/10"
          }`}
          title={isBodySynced ? "3D 아바타 창과 양방향 메모리 버스 실시간 연동 중" : "와이드 창 단독 모드 실행 중"}
        >
          <span className={`w-[5px] h-[5px] rounded-full ${isBodySynced ? "bg-emerald-400 animate-pulse" : "bg-white/30"}`} />
          {isBodySynced ? "3D 바디 동기화" : "STANDALONE"}
        </span>

        {/* DSH 테마 모드 스위처 (다크 글래스 / 라이트 파스텔 / 클래식) */}
        {onChangeThemeMode && (
          <button
            type="button"
            onClick={cycleThemeMode}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-[11px] text-[var(--dsh-text-primary,#fff)] transition-all shadow-sm active:scale-95 cursor-pointer"
            title={`테마 전환: ${curThemeInfo.desc} (클릭하여 전환)`}
          >
            <span>{curThemeInfo.icon}</span>
            <span className="font-medium hidden sm:inline">{curThemeInfo.name}</span>
          </button>
        )}

        {/* DSH 성격/말투 모드 스위처 (츤데레 / 귀요미 / 광녀) */}
        {onChangeSpeechStyle && (
          <button
            type="button"
            onClick={cycleSpeechStyle}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-[11px] text-[var(--dsh-text-primary,#fff)] transition-all shadow-sm active:scale-95 cursor-pointer"
            title={`성격/말투 전환: ${curSpeechInfo.desc} (클릭하여 전환)`}
          >
            <span>{curSpeechInfo.icon}</span>
            <span className="font-medium hidden sm:inline">{curSpeechInfo.name}</span>
          </button>
        )}

        {/* 글로벌 설정 버튼 */}
        {onOpenSettings && (
          <button
            type="button"
            onClick={onOpenSettings}
            className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] text-[var(--dsh-text-secondary,#fff)] hover:text-[var(--dsh-text-primary,#fff)] transition-all shadow-sm"
            title="글로벌 환경설정 (아이덴티티 & 테마 컬러)"
          >
            <span>⚙️</span>
            <span>설정</span>
          </button>
        )}

        {/* DSH 3D 제나 아바타 표시 토글 버튼 */}
        {onToggleAvatar && (
          <button
            type="button"
            onClick={onToggleAvatar}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] transition-all shadow-sm active:scale-95 cursor-pointer ${
              isAvatarVisible
                ? "bg-[var(--dsc-pink,#ff8fbd)]/20 hover:bg-[var(--dsc-pink,#ff8fbd)]/30 border-[var(--dsc-pink,#ff8fbd)]/50 text-[var(--dsc-pink,#ff8fbd)] shadow-[0_0_12px_rgba(255,143,189,0.25)]"
                : "bg-white/5 hover:bg-white/10 border-white/10 text-white/40 hover:text-white/70"
            }`}
            title={`3D 제나 아바타: ${isAvatarVisible ? "켜짐 (클릭하여 숨기기)" : "숨김 (클릭하여 켜기)"}`}
          >
            <span>{isAvatarVisible ? "💎" : "💤"}</span>
            <span className="font-semibold hidden sm:inline">3D 아바타</span>
          </button>
        )}
      </div>

      {/* 2. 중앙: 현재 활성 모델 뱃지 */}
      <div 
        style={{ WebkitAppRegion: 'no-drag' }}
        className="hidden md:flex items-center gap-[6px] px-[12px] py-[3px] bg-black/30 border border-[var(--dsh-border,rgba(255,255,255,0.1))] rounded-full text-[11px] font-mono text-[var(--dsh-text-primary,#fff)] backdrop-blur-md"
      >
        <span>🧠</span>
        <span className="font-semibold">{selectedModelName}</span>
      </div>

      {/* 3. 우측: VS Code 스타일 3단 패널 레이아웃 컨트롤러 & 창 제어 버튼 */}
      <div 
        style={{ WebkitAppRegion: 'no-drag' }}
        className="flex items-center gap-[8px]"
      >
        <div className="text-[10px] font-mono text-[var(--dsh-text-secondary,#fff)] opacity-50 hidden lg:block mr-[4px]">
          {isSidebarOpen ? `${sidebarWidth}px` : "닫힘"} | {isCanvasOpen ? `${canvasWidth}px` : "닫힘"}
        </div>

        <div className="flex items-center bg-black/40 p-[3px] rounded-[10px] border border-[var(--dsh-border,rgba(255,255,255,0.1))] gap-[2px] backdrop-blur-md">
          {/* 1) 좌측 패널 토글 (Primary Side Bar: [|  ]) */}
          <button
            onClick={onToggleSidebar}
            className={`w-[30px] h-[26px] rounded-[6px] flex items-center justify-center transition-all ${
              isSidebarOpen
                ? "bg-[var(--dsc-blue,#5f7cf5)]/30 text-white border border-[var(--dsc-blue,#5f7cf5)]/60 shadow-sm"
                : "text-[var(--dsh-text-secondary,#fff)] hover:text-white hover:bg-white/10"
            }`}
            title={isSidebarOpen ? "좌측 사이드바 접기 (Ctrl+B)" : "좌측 사이드바 펼치기 (Ctrl+B)"}
          >
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
              <rect x="2" y="2" width="12" height="12" rx="2" />
              <line x1="6" y1="2" x2="6" y2="14" strokeWidth="1.5" />
            </svg>
          </button>

          {/* 2) 레이아웃 리셋 / 중앙 정렬 ([ ◫ ]) */}
          <button
            onClick={onResetLayout}
            className="w-[30px] h-[26px] rounded-[6px] flex items-center justify-center text-[var(--dsh-text-secondary,#fff)] hover:text-white hover:bg-white/10 transition-all"
            title="기본 3단 분할 너비로 리셋 (320px : Auto : 560px)"
          >
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
              <rect x="2" y="2" width="12" height="12" rx="2" strokeDasharray="2 2" />
              <path d="M5 8h6M8 5v6" strokeWidth="1.5" />
            </svg>
          </button>

          {/* 3) 우측 아티팩트 캔버스 토글 (Secondary Side Bar: [  |]) */}
          <button
            onClick={onToggleCanvas}
            className={`w-[30px] h-[26px] rounded-[6px] flex items-center justify-center transition-all ${
              isCanvasOpen && !isCanvasOnly
                ? "bg-[var(--dsc-pink,#ff8fbd)]/30 text-white border border-[var(--dsc-pink,#ff8fbd)]/60 shadow-sm"
                : "text-[var(--dsh-text-secondary,#fff)] hover:text-white hover:bg-white/10"
            }`}
            title={isCanvasOpen ? "우측 아티팩트 캔버스 닫기" : "우측 아티팩트 캔버스 열기"}
          >
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
              <rect x="2" y="2" width="12" height="12" rx="2" />
              <line x1="10" y1="2" x2="10" y2="14" strokeWidth="1.5" />
            </svg>
          </button>

          {/* 구분선 */}
          <div className="w-[1px] h-[14px] bg-white/10 mx-[2px]" />

          {/* 4) 아티팩트 전용 모드 (결과만 보기: [ ⛶ ]) */}
          <button
            onClick={onToggleCanvasOnly}
            className={`px-[8px] h-[26px] rounded-[6px] flex items-center gap-[4px] text-[10px] font-bold transition-all ${
              isCanvasOnly
                ? "bg-gradient-to-r from-[var(--dsc-blue,#5f7cf5)] to-[var(--dsc-pink,#ff8fbd)] text-white shadow-md border border-white/20"
                : "text-[var(--dsh-text-secondary,#fff)] hover:text-white hover:bg-white/10"
            }`}
            title={isCanvasOnly ? "3단 분할 대화창 복원" : "결과 아티팩트만 전체 화면으로 보기 (사이드바/채팅 숨김)"}
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" />
            </svg>
            <span className="hidden sm:inline">결과만 보기</span>
          </button>
        </div>

        {/* 4. 데스크톱 윈도우 창 제어 버튼들 (최소화, 최대화, 닫기) */}
        <div className="flex items-center ml-[4px] pl-[6px] border-l border-white/10 gap-[2px]">
          <button
            onClick={handleWindowMinimize}
            className="w-[28px] h-[26px] rounded-[4px] flex items-center justify-center text-[var(--dsh-text-secondary,#fff)] hover:text-white hover:bg-white/10 transition-colors"
            title="최소화"
          >
            <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor">
              <rect y="5" width="12" height="1.5" />
            </svg>
          </button>
          <button
            onClick={handleWindowMaximize}
            className="w-[28px] h-[26px] rounded-[4px] flex items-center justify-center text-[var(--dsh-text-secondary,#fff)] hover:text-white hover:bg-white/10 transition-colors"
            title="최대화 / 이전 크기로 복원"
          >
            <svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5">
              <rect x="1.5" y="1.5" width="9" height="9" rx="1" />
            </svg>
          </button>
          <button
            onClick={handleWindowClose}
            className="w-[28px] h-[26px] rounded-[4px] flex items-center justify-center text-[var(--dsh-text-secondary,#fff)] hover:text-white hover:bg-red-500/80 transition-colors"
            title="닫기"
          >
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5">
              <line x1="2" y1="2" x2="10" y2="10" />
              <line x1="10" y1="2" x2="2" y2="10" />
            </svg>
          </button>
        </div>
      </div>
    </header>
  );
};
