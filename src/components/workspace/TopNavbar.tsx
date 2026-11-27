import React from "react";
import {
  ThemeMode,
  SpeechStyle,
  THEME_PRESETS,
  SPEECH_STYLE_PRESETS,
} from "@/utils/themeSettings";
import {
  IconAvatar3d,
  IconContrast,
  IconCrown,
  IconFlame,
  IconHeart,
  IconLayoutReset,
  IconLayoutSidebarLeft,
  IconLayoutSidebarRight,
  IconMaximizeCanvas,
  IconModels,
  IconMoon,
  IconSettings,
  IconSun,
} from "./sidebar/SidebarIcons";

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

function stripLeadingEmoji(text: string): string {
  return text.replace(/^[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\s]+/u, "").trim();
}

export const TopNavbar = ({
  isSidebarOpen,
  onToggleSidebar,
  isCanvasOpen,
  onToggleCanvas,
  onResetLayout,
  isCanvasOnly = false,
  onToggleCanvasOnly,
  selectedModelName,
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

  const curThemeInfo =
    THEME_PRESETS.find((t) => t.id === themeMode) || THEME_PRESETS[0];
  const curSpeechInfo =
    SPEECH_STYLE_PRESETS.find((s) => s.id === speechStyle) ||
    SPEECH_STYLE_PRESETS[0];

  const cleanModelName = stripLeadingEmoji(selectedModelName || "Model");

  const renderThemeIcon = () => {
    if (themeMode === "dsh-pastel") return <IconSun size={17} />;
    if (themeMode === "classic-dark") return <IconContrast size={17} />;
    return <IconMoon size={17} />;
  };

  const renderSpeechIcon = () => {
    if (speechStyle === "cute") return <IconHeart size={17} />;
    if (speechStyle === "queen") return <IconCrown size={17} />;
    return <IconFlame size={17} />;
  };

  const tooltipClass =
    "pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150 absolute top-[44px] left-1/2 -translate-x-1/2 z-50 px-[9px] py-[5px] rounded-[8px] bg-[var(--dsh-sidebar-bg)] border border-[var(--dsh-border)] shadow-xl whitespace-nowrap text-[11px] font-semibold text-[var(--dsh-text-primary)]";

  return (
    <header
      style={{ WebkitAppRegion: "drag" }}
      className="h-[50px] bg-[var(--dsh-rail-bg)] border-b border-[var(--dsh-border-subtle)] px-[12px] flex items-center justify-between select-none shrink-0 z-30 backdrop-blur-xl transition-colors duration-200"
    >
      {/* 1. 좌측: 미니멀 브랜드 & 아이콘 컨트롤 */}
      <div
        style={{ WebkitAppRegion: "no-drag" }}
        className="flex items-center gap-[6px] min-w-0"
      >
        <div className="flex items-center gap-[7px] px-[4px]">
          <span
            className="w-[8px] h-[8px] rounded-full shrink-0"
            style={{
              backgroundColor: "var(--zena-pink, #ff5c8a)",
              boxShadow: "0 0 8px var(--zena-pink-glow, rgba(255,92,138,0.45))",
            }}
          />
          <span className="text-[13px] font-black tracking-wider text-[var(--dsh-text-primary)]">
            {agentName}
          </span>
        </div>

        <div className="w-[1px] h-[18px] bg-[var(--dsh-border-subtle)] mx-[4px]" />

        {/* 테마 모드 전환 */}
        {onChangeThemeMode && (
          <button
            type="button"
            onClick={cycleThemeMode}
            className="relative group w-[36px] h-[36px] rounded-[10px] flex items-center justify-center text-[var(--dsh-text-secondary)] hover:text-[var(--dsh-text-primary)] hover:bg-[var(--dsh-surface-hover)] transition-all active:scale-95 cursor-pointer"
            aria-label={`테마: ${curThemeInfo.name}`}
          >
            {renderThemeIcon()}
            <span className={tooltipClass}>테마 · {curThemeInfo.name}</span>
          </button>
        )}

        {/* 성격/말투 모드 전환 */}
        {onChangeSpeechStyle && (
          <button
            type="button"
            onClick={cycleSpeechStyle}
            className="relative group w-[36px] h-[36px] rounded-[10px] flex items-center justify-center text-[var(--dsh-text-secondary)] hover:text-[var(--dsh-text-primary)] hover:bg-[var(--dsh-surface-hover)] transition-all active:scale-95 cursor-pointer"
            aria-label={`말투: ${curSpeechInfo.name}`}
          >
            {renderSpeechIcon()}
            <span className={tooltipClass}>말투 · {curSpeechInfo.name}</span>
          </button>
        )}

        {/* 3D 아바타 표시 토글 */}
        {onToggleAvatar && (
          <button
            type="button"
            onClick={onToggleAvatar}
            className={`relative group w-[36px] h-[36px] rounded-[10px] flex items-center justify-center transition-all active:scale-95 cursor-pointer ${
              isAvatarVisible
                ? "shadow-sm"
                : "text-[var(--dsh-text-muted)] hover:text-[var(--dsh-text-primary)] hover:bg-[var(--dsh-surface-hover)]"
            }`}
            style={
              isAvatarVisible
                ? {
                    backgroundColor: "var(--zena-pink-bg, rgba(255,92,138,0.12))",
                    color: "var(--zena-pink, #ff5c8a)",
                  }
                : undefined
            }
            aria-label={`3D 아바타: ${isAvatarVisible ? "켜짐" : "숨김"}`}
          >
            <IconAvatar3d size={17} />
            <span className={tooltipClass}>
              3D 아바타 · {isAvatarVisible ? "켜짐" : "숨김"}
            </span>
          </button>
        )}

        {/* 글로벌 OS 설정 */}
        {onOpenSettings && (
          <button
            type="button"
            onClick={onOpenSettings}
            className="relative group w-[36px] h-[36px] rounded-[10px] flex items-center justify-center text-[var(--dsh-text-secondary)] hover:text-[var(--dsh-text-primary)] hover:bg-[var(--dsh-surface-hover)] transition-all active:scale-95 cursor-pointer"
            aria-label="글로벌 설정"
          >
            <IconSettings size={17} />
            <span className={tooltipClass}>글로벌 설정</span>
          </button>
        )}
      </div>

      {/* 2. 중앙: 현재 활성 모델 칩 */}
      <div
        style={{ WebkitAppRegion: "no-drag" }}
        className="hidden md:flex items-center gap-[6px] h-[30px] px-[12px] bg-[var(--dsh-surface-subtle)] border border-[var(--dsh-border-subtle)] rounded-full text-[11.5px] font-mono text-[var(--dsh-text-secondary)] max-w-[320px]"
      >
        <IconModels size={13} className="shrink-0 text-[var(--dsh-text-muted)]" />
        <span className="font-semibold truncate text-[var(--dsh-text-primary)]">
          {cleanModelName}
        </span>
      </div>

      {/* 3. 우측: 레이아웃 아이콘 컨트롤 & 창 제어 */}
      <div
        style={{ WebkitAppRegion: "no-drag" }}
        className="flex items-center gap-[4px]"
      >
        <button
          type="button"
          onClick={onToggleSidebar}
          className={`relative group w-[34px] h-[34px] rounded-[9px] flex items-center justify-center transition-all cursor-pointer ${
            isSidebarOpen
              ? ""
              : "text-[var(--dsh-text-muted)] hover:text-[var(--dsh-text-primary)] hover:bg-[var(--dsh-surface-hover)]"
          }`}
          style={
            isSidebarOpen
              ? {
                  backgroundColor: "var(--zena-pink-bg, rgba(255,92,138,0.12))",
                  color: "var(--zena-pink, #ff5c8a)",
                }
              : undefined
          }
          aria-label="좌측 사이드바 토글"
        >
          <IconLayoutSidebarLeft size={16} />
          <span className={tooltipClass}>
            {isSidebarOpen ? "사이드바 닫기" : "사이드바 열기"}
          </span>
        </button>

        <button
          type="button"
          onClick={onResetLayout}
          className="relative group w-[34px] h-[34px] rounded-[9px] flex items-center justify-center text-[var(--dsh-text-muted)] hover:text-[var(--dsh-text-primary)] hover:bg-[var(--dsh-surface-hover)] transition-all cursor-pointer"
          aria-label="레이아웃 리셋"
        >
          <IconLayoutReset size={16} />
          <span className={tooltipClass}>레이아웃 리셋</span>
        </button>

        <button
          type="button"
          onClick={onToggleCanvas}
          className={`relative group w-[34px] h-[34px] rounded-[9px] flex items-center justify-center transition-all cursor-pointer ${
            isCanvasOpen && !isCanvasOnly
              ? ""
              : "text-[var(--dsh-text-muted)] hover:text-[var(--dsh-text-primary)] hover:bg-[var(--dsh-surface-hover)]"
          }`}
          style={
            isCanvasOpen && !isCanvasOnly
              ? {
                  backgroundColor: "var(--zena-pink-bg, rgba(255,92,138,0.12))",
                  color: "var(--zena-pink, #ff5c8a)",
                }
              : undefined
          }
          aria-label="아티팩트 캔버스 토글"
        >
          <IconLayoutSidebarRight size={16} />
          <span className={tooltipClass}>
            {isCanvasOpen ? "캔버스 닫기" : "캔버스 열기"}
          </span>
        </button>

        {onToggleCanvasOnly && (
          <button
            type="button"
            onClick={onToggleCanvasOnly}
            className={`relative group w-[34px] h-[34px] rounded-[9px] flex items-center justify-center transition-all cursor-pointer ${
              isCanvasOnly
                ? ""
                : "text-[var(--dsh-text-muted)] hover:text-[var(--dsh-text-primary)] hover:bg-[var(--dsh-surface-hover)]"
            }`}
            style={
              isCanvasOnly
                ? {
                    backgroundColor: "var(--zena-pink-bg, rgba(255,92,138,0.12))",
                    color: "var(--zena-pink, #ff5c8a)",
                  }
                : undefined
            }
            aria-label="결과만 전체화면 보기"
          >
            <IconMaximizeCanvas size={16} />
            <span className={tooltipClass}>
              {isCanvasOnly ? "3단 분할 복원" : "아티팩트 전체화면"}
            </span>
          </button>
        )}

        <div className="w-[1px] h-[18px] bg-[var(--dsh-border-subtle)] mx-[4px]" />

        {/* 창 제어 버튼 (최소화 / 최대화 / 닫기) */}
        <button
          type="button"
          onClick={handleWindowMinimize}
          className="w-[32px] h-[32px] rounded-[8px] flex items-center justify-center text-[var(--dsh-text-muted)] hover:text-[var(--dsh-text-primary)] hover:bg-[var(--dsh-surface-hover)] transition-colors cursor-pointer"
          title="최소화"
        >
          <svg width="11" height="11" viewBox="0 0 12 12" fill="currentColor">
            <rect y="5.25" width="12" height="1.5" rx="0.75" />
          </svg>
        </button>

        <button
          type="button"
          onClick={handleWindowMaximize}
          className="w-[32px] h-[32px] rounded-[8px] flex items-center justify-center text-[var(--dsh-text-muted)] hover:text-[var(--dsh-text-primary)] hover:bg-[var(--dsh-surface-hover)] transition-colors cursor-pointer"
          title="최대화 / 이전 크기로 복원"
        >
          <svg
            width="11"
            height="11"
            viewBox="0 0 12 12"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
          >
            <rect x="1.5" y="1.5" width="9" height="9" rx="1.5" />
          </svg>
        </button>

        <button
          type="button"
          onClick={handleWindowClose}
          className="w-[32px] h-[32px] rounded-[8px] flex items-center justify-center text-[var(--dsh-text-muted)] hover:text-white hover:bg-rose-500/80 transition-colors cursor-pointer"
          title="닫기"
        >
          <svg
            width="11"
            height="11"
            viewBox="0 0 12 12"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          >
            <line x1="2" y1="2" x2="10" y2="10" />
            <line x1="10" y1="2" x2="2" y2="10" />
          </svg>
        </button>
      </div>
    </header>
  );
};
