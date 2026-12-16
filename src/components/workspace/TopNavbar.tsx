import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ThemeMode,
  SpeechStyle,
  THEME_PRESETS,
  SPEECH_STYLE_PRESETS,
} from "@/utils/themeSettings";
import {
  HermesProfileId,
  HermesProfileOverride,
  HermesProfilesMap,
  McpServer,
} from "@/types/workspace";
import { getHermesProfileForModel, isFastLocalModel } from "@/features/chat/openAiChat";
import {
  IconAvatar3d,
  IconCheck,
  IconChevronDown,
  IconContrast,
  IconCpu,
  IconCrown,
  IconFlame,
  IconHeart,
  IconLayoutArtifactSplit,
  IconLayoutReset,
  IconLayoutSidebarLeft,
  IconLayoutSidebarRight,
  IconMaximizeCanvas,
  IconMcp,
  IconModels,
  IconMoon,
  IconSettings,
  IconSun,
  IconWorkflow,
} from "./sidebar/SidebarIcons";

type Props = {
  isSidebarOpen: boolean;
  onToggleSidebar: () => void;
  isCanvasOpen: boolean;
  onToggleCanvas: () => void;
  onResetLayout: () => void;
  isCanvasOnly?: boolean;
  onToggleCanvasOnly?: () => void;
  isArtifactSplitMode?: boolean;
  onToggleArtifactSplitMode?: () => void;
  sessionTitle: string;
  selectedModelName: string;
  selectedModel?: string;
  mcpServers?: McpServer[];
  hermesProfiles?: HermesProfilesMap;
  profileOverride?: HermesProfileOverride;
  onChangeProfileOverride?: (override: HermesProfileOverride) => void;
  onOpenMcpTab?: () => void;
  onOpenModelsTab?: () => void;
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
  isArtifactSplitMode = false,
  onToggleArtifactSplitMode,
  selectedModelName,
  selectedModel = "",
  mcpServers = [],
  hermesProfiles,
  profileOverride = "auto",
  onChangeProfileOverride,
  onOpenMcpTab,
  onOpenModelsTab,
  agentName = "ZENA",
  onOpenSettings,
  themeMode = "dsh-dark",
  onChangeThemeMode,
  speechStyle = "tsundere",
  onChangeSpeechStyle,
  isAvatarVisible = true,
  onToggleAvatar,
}: Props) => {
  const [isInspectorOpen, setIsInspectorOpen] = useState(false);
  const inspectorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isInspectorOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (inspectorRef.current && !inspectorRef.current.contains(e.target as Node)) {
        setIsInspectorOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsInspectorOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleEsc);
    };
  }, [isInspectorOpen]);

  const modelKey = selectedModel || selectedModelName;
  const isLocalModel = isFastLocalModel(modelKey);
  const defaultProfile: HermesProfileId = getHermesProfileForModel(modelKey);
  const effectiveProfile: HermesProfileId = getHermesProfileForModel(
    modelKey,
    profileOverride
  );
  const isOverridden =
    profileOverride !== "auto" && profileOverride !== defaultProfile;

  const activeProfileSummary = useMemo(() => {
    const fromMap = hermesProfiles?.[effectiveProfile];
    if (fromMap) return fromMap;
    return effectiveProfile === "zena"
      ? {
          id: "zena" as HermesProfileId,
          label: "풀 스펙 (zena)",
          toolsets: ["web", "memory", "terminal"],
          memoryEnabled: true,
          maxTurns: 12,
          reasoningEffort: "low",
          mcpIds: [],
        }
      : {
          id: "zena-fast" as HermesProfileId,
          label: "고속 로컬 (zena-fast)",
          toolsets: ["web"],
          memoryEnabled: false,
          maxTurns: 6,
          reasoningEffort: "none",
          mcpIds: [],
        };
  }, [effectiveProfile, hermesProfiles]);

  const activeMcpItems = useMemo(() => {
    if (mcpServers.length > 0) {
      return mcpServers
        .filter((s) =>
          effectiveProfile === "zena" ? s.profiles?.zena : s.profiles?.zenaFast
        )
        .map((s) => ({ id: s.id, name: s.name || s.id }));
    }
    return (activeProfileSummary.mcpIds || []).map((id) => ({ id, name: id }));
  }, [effectiveProfile, mcpServers, activeProfileSummary.mcpIds]);

  const previewTags = useMemo(() => {
    const combined = [
      ...activeProfileSummary.toolsets,
      ...activeMcpItems.map((m) => m.id),
    ];
    return {
      visible: combined.slice(0, 3),
      extra: Math.max(0, combined.length - 3),
    };
  }, [activeProfileSummary.toolsets, activeMcpItems]);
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

      {/* 2. 중앙: 현재 활성 모델 + Hermes 프로필/MCP 인스펙터 */}
      <div
        ref={inspectorRef}
        style={{ WebkitAppRegion: "no-drag" }}
        className="hidden md:flex items-center gap-[6px] relative"
      >
        {/* 1) 활성 모델 칩 */}
        <button
          type="button"
          onClick={() => onOpenModelsTab?.()}
          className="flex items-center gap-[6px] h-[30px] px-[11px] bg-[var(--dsh-surface-subtle)] hover:bg-[var(--dsh-surface-hover)] border border-[var(--dsh-border-subtle)] rounded-[9999px] text-[11.5px] font-mono text-[var(--dsh-text-secondary)] max-w-[220px] transition-colors cursor-pointer"
          title="LLM 모델 탭 열기"
        >
          <IconModels size={13} className="shrink-0 text-[var(--dsh-text-muted)]" />
          <span className="font-semibold truncate text-[var(--dsh-text-primary)]">
            {cleanModelName}
          </span>
        </button>

        {/* 2) Hermes 프로필 + 활성 툴/MCP 요약 칩 */}
        <button
          type="button"
          onClick={() => setIsInspectorOpen((prev) => !prev)}
          className="flex items-center gap-[6px] h-[30px] px-[10px] rounded-[9999px] border text-[11px] font-mono transition-all cursor-pointer hover:brightness-110"
          style={
            isOverridden
              ? {
                  backgroundColor: "rgba(245, 158, 11, 0.16)",
                  borderColor: "rgba(251, 191, 36, 0.45)",
                  color: "#fbbf24",
                }
              : effectiveProfile === "zena-fast"
              ? {
                  backgroundColor: "rgba(16, 185, 129, 0.14)",
                  borderColor: "rgba(52, 211, 153, 0.42)",
                  color: "#34d399",
                }
              : {
                  backgroundColor: "rgba(139, 92, 246, 0.14)",
                  borderColor: "rgba(167, 139, 250, 0.42)",
                  color: "#a78bfa",
                }
          }
          title="Hermes 라우팅 프로필 및 활성 툴/MCP 인스펙터 열기"
        >
          <span className="font-bold whitespace-nowrap">
            {effectiveProfile === "zena-fast" ? "⚡ zena-fast" : "🚀 zena"}
          </span>

          {isOverridden && (
            <span
              className="px-[5px] py-[1px] rounded-[5px] border text-[9.5px] font-bold"
              style={{
                backgroundColor: "rgba(245, 158, 11, 0.22)",
                borderColor: "rgba(251, 191, 36, 0.5)",
                color: "#fcd34d",
              }}
            >
              수동
            </span>
          )}

          {/* 넓은 화면: 툴셋 + MCP 미니 태그 */}
          <div className="hidden xl:flex items-center gap-[4px] pl-[4px] border-l border-current/20">
            {previewTags.visible.map((tag) => (
              <span
                key={tag}
                className="px-[6px] py-[1px] rounded-[5px] bg-[var(--dsh-surface-subtle)] border border-[var(--dsh-border-subtle)] text-[10px] text-[var(--dsh-text-secondary)]"
              >
                {tag}
              </span>
            ))}
            {previewTags.extra > 0 && (
              <span className="text-[10px] text-[var(--dsh-text-muted)]">
                +{previewTags.extra}
              </span>
            )}
          </div>

          {/* 좁은 화면: 개수 요약 */}
          <span className="flex xl:hidden items-center gap-[4px] pl-[4px] border-l border-current/20 text-[10px] text-[var(--dsh-text-secondary)]">
            툴 {activeProfileSummary.toolsets.length} · MCP {activeMcpItems.length}
          </span>

          <IconChevronDown
            size={12}
            className={`opacity-75 transition-transform ${
              isInspectorOpen ? "rotate-180" : ""
            }`}
          />
        </button>

        {/* 3) 프로필 & 활성 툴 인스펙터 팝오버 */}
        {isInspectorOpen && (
          <div className="absolute top-[42px] left-1/2 -translate-x-1/2 z-50 w-[340px] bg-[var(--dsh-popover-bg)] border border-[var(--dsh-border)] rounded-[14px] shadow-2xl p-[12px] flex flex-col gap-[10px] backdrop-blur-2xl text-left">
            <div className="flex items-center justify-between gap-[8px] pb-[8px] border-b border-[var(--dsh-border-subtle)]">
              <div className="flex flex-col min-w-0">
                <span className="text-[12px] font-bold text-[var(--dsh-text-primary)] truncate">
                  {cleanModelName}
                </span>
                <span className="text-[10.5px] font-mono text-[var(--dsh-text-muted)]">
                  기본 라우팅: {isLocalModel ? "로컬 경량 → zena-fast" : "외부 풀스펙 → zena"}
                </span>
              </div>
              <span
                className="px-[7px] py-[2px] rounded-[6px] border text-[10px] font-mono font-bold shrink-0"
                style={
                  isOverridden
                    ? {
                        backgroundColor: "rgba(245, 158, 11, 0.16)",
                        borderColor: "rgba(251, 191, 36, 0.45)",
                        color: "#fbbf24",
                      }
                    : effectiveProfile === "zena-fast"
                    ? {
                        backgroundColor: "rgba(16, 185, 129, 0.14)",
                        borderColor: "rgba(52, 211, 153, 0.42)",
                        color: "#34d399",
                      }
                    : {
                        backgroundColor: "rgba(139, 92, 246, 0.14)",
                        borderColor: "rgba(167, 139, 250, 0.42)",
                        color: "#a78bfa",
                      }
                }
              >
                {effectiveProfile}
              </span>
            </div>

            {/* 수동 프로필 오버라이드 3단 스위치 */}
            {onChangeProfileOverride && (
              <div className="flex flex-col gap-[6px]">
                <span className="text-[11px] font-semibold text-[var(--dsh-text-secondary)]">
                  Hermes 프로필 라우팅
                </span>
                <div className="grid grid-cols-3 gap-[4px] p-[3px] rounded-[10px] bg-[var(--dsh-surface-subtle)] border border-[var(--dsh-border-subtle)]">
                  {(
                    [
                      { id: "auto", label: "자동 (권장)" },
                      { id: "zena-fast", label: "⚡ zena-fast" },
                      { id: "zena", label: "🚀 zena" },
                    ] as Array<{ id: HermesProfileOverride; label: string }>
                  ).map((opt) => {
                    const isActive = profileOverride === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onChangeProfileOverride(opt.id)}
                        className={`h-[28px] px-[6px] rounded-[7px] text-[10.5px] font-semibold flex items-center justify-center gap-[4px] border transition-all cursor-pointer ${
                          isActive
                            ? "bg-[var(--dsh-card-bg)] shadow-sm"
                            : "border-transparent text-[var(--dsh-text-secondary)] hover:text-[var(--dsh-text-primary)] hover:bg-[var(--dsh-surface-hover)]"
                        }`}
                        style={
                          isActive
                            ? {
                                borderColor: "var(--zena-pink-border, rgba(255,92,138,0.45))",
                                color: "var(--zena-pink, #ff5c8a)",
                              }
                            : undefined
                        }
                      >
                        {isActive && <IconCheck size={10} />}
                        <span className="truncate">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {isLocalModel && effectiveProfile === "zena" && (
              <div
                className="p-[9px] rounded-[10px] border text-[11px] leading-relaxed"
                style={{
                  backgroundColor: "rgba(245, 158, 11, 0.14)",
                  borderColor: "rgba(251, 191, 36, 0.38)",
                  color: "#fcd34d",
                }}
              >
                이 대화에서 로컬 모델로 풀 툴셋(<code>zena</code>)을 임시 사용합니다. 새 대화 시작 또는 모델 변경 시 자동으로 복원됩니다.
              </div>
            )}

            {/* 활성 코어 툴셋 & 스펙 */}
            <div className="flex flex-col gap-[6px]">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-[var(--dsh-text-secondary)] flex items-center gap-[5px]">
                  <IconCpu size={12} />
                  <span>코어 툴셋</span>
                </span>
                <span className="font-mono text-[10px] text-[var(--dsh-text-muted)]">
                  maxTurns {activeProfileSummary.maxTurns} · reasoning {activeProfileSummary.reasoningEffort}
                </span>
              </div>
              <div className="flex flex-wrap gap-[5px]">
                {activeProfileSummary.toolsets.length === 0 ? (
                  <span className="text-[11px] text-[var(--dsh-text-muted)]">없음</span>
                ) : (
                  activeProfileSummary.toolsets.map((t) => (
                    <span
                      key={t}
                      className="px-[7px] py-[2px] rounded-[6px] bg-[var(--dsh-surface-subtle)] border border-[var(--dsh-border-subtle)] text-[10.5px] font-mono text-[var(--dsh-text-primary)]"
                    >
                      {t}
                    </span>
                  ))
                )}
                {activeProfileSummary.memoryEnabled && (
                  <span
                    className="px-[7px] py-[2px] rounded-[6px] border text-[10.5px] font-mono"
                    style={{
                      backgroundColor: "rgba(14, 165, 233, 0.14)",
                      borderColor: "rgba(56, 189, 248, 0.4)",
                      color: "#38bdf8",
                    }}
                  >
                    장기기억 ON
                  </span>
                )}
              </div>
            </div>

            {/* 활성 MCP 서버 */}
            <div className="flex flex-col gap-[6px]">
              <span className="font-semibold text-[11px] text-[var(--dsh-text-secondary)] flex items-center gap-[5px]">
                <IconMcp size={12} />
                <span>활성 MCP 서버 ({activeMcpItems.length})</span>
              </span>
              {activeMcpItems.length === 0 ? (
                <div className="px-[8px] py-[6px] rounded-[8px] bg-[var(--dsh-surface-subtle)] border border-[var(--dsh-border-subtle)] text-[11px] text-[var(--dsh-text-muted)]">
                  활성화된 MCP 없음
                </div>
              ) : (
                <div className="flex flex-wrap gap-[5px]">
                  {activeMcpItems.map((m) => (
                    <span
                      key={m.id}
                      className="px-[7px] py-[2px] rounded-[6px] border text-[10.5px] font-mono"
                      style={{
                        backgroundColor: "rgba(16, 185, 129, 0.14)",
                        borderColor: "rgba(52, 211, 153, 0.4)",
                        color: "#34d399",
                      }}
                      title={m.name}
                    >
                      {m.id}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {onOpenMcpTab && (
              <button
                type="button"
                onClick={() => {
                  onOpenMcpTab();
                  setIsInspectorOpen(false);
                }}
                className="h-[30px] px-[10px] rounded-[9px] bg-[var(--dsh-surface-subtle)] hover:bg-[var(--dsh-surface-hover)] border border-[var(--dsh-border-subtle)] text-[11.5px] font-semibold text-[var(--dsh-text-primary)] flex items-center justify-center gap-[6px] transition-colors cursor-pointer"
              >
                <IconWorkflow size={13} />
                <span>MCP 허브에서 관리</span>
              </button>
            )}
          </div>
        )}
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
            isCanvasOpen && !isCanvasOnly && !isArtifactSplitMode
              ? ""
              : "text-[var(--dsh-text-muted)] hover:text-[var(--dsh-text-primary)] hover:bg-[var(--dsh-surface-hover)]"
          }`}
          style={
            isCanvasOpen && !isCanvasOnly && !isArtifactSplitMode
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

        {onToggleArtifactSplitMode && (
          <button
            type="button"
            onClick={onToggleArtifactSplitMode}
            className={`relative group w-[34px] h-[34px] rounded-[9px] flex items-center justify-center transition-all cursor-pointer ${
              isArtifactSplitMode
                ? ""
                : "text-[var(--dsh-text-muted)] hover:text-[var(--dsh-text-primary)] hover:bg-[var(--dsh-surface-hover)]"
            }`}
            style={
              isArtifactSplitMode
                ? {
                    backgroundColor: "var(--zena-pink-bg, rgba(255,92,138,0.12))",
                    color: "var(--zena-pink, #ff5c8a)",
                  }
                : undefined
            }
            aria-label="목록+아티팩트 2단 보기"
          >
            <IconLayoutArtifactSplit size={16} />
            <span className={tooltipClass}>
              {isArtifactSplitMode ? "채팅창 복원" : "목록+아티팩트만 보기"}
            </span>
          </button>
        )}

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
