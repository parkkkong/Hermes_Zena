import React, { useState, useEffect } from "react";
import {
  GlobalSettings,
  COLOR_PRESETS,
  THEME_PRESETS,
  SPEECH_STYLE_PRESETS,
  loadGlobalSettings,
  saveGlobalSettings,
  applyThemeColor,
  applyThemeMode,
  ThemeMode,
  SpeechStyle,
} from "@/utils/themeSettings";
import {
  IconAvatar3d,
  IconCheck,
  IconContrast,
  IconCpu,
  IconCrown,
  IconFlame,
  IconHeart,
  IconMessageCircle,
  IconMoon,
  IconPalette,
  IconRotateCcw,
  IconSettings,
  IconSun,
  IconUser,
  IconVolume,
  IconVolumeMute,
  IconX,
} from "./sidebar/SidebarIcons";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSettingsSaved?: (settings: GlobalSettings) => void;
}

type SettingsTab = "appearance" | "avatar" | "profile";

export const GlobalSettingsModal: React.FC<Props> = ({
  isOpen,
  onClose,
  onSettingsSaved,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>("appearance");
  const [settings, setSettings] = useState<GlobalSettings>(loadGlobalSettings());
  const [isSavedAlert, setIsSavedAlert] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setSettings(loadGlobalSettings());
      setIsSavedAlert(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleColorChange = (newColor: string) => {
    setSettings((prev) => ({ ...prev, themeColor: newColor }));
    applyThemeColor(newColor);
  };

  const handleThemeModeChange = (newMode: ThemeMode) => {
    setSettings((prev) => ({ ...prev, themeMode: newMode }));
    applyThemeMode(newMode);
  };

  const handleSpeechStyleChange = (newStyle: SpeechStyle) => {
    setSettings((prev) => ({ ...prev, speechStyle: newStyle }));
  };

  const handleVolumeChange = (newVol: number) => {
    setSettings((prev) => ({ ...prev, ttsVolume: newVol }));
    saveGlobalSettings({ ttsVolume: newVol });
    if (typeof window !== "undefined") {
      try {
        const channel = new BroadcastChannel("zena_agent_bus");
        channel.postMessage({ type: "SET_TTS_VOLUME", volume: newVol });
        channel.close();
      } catch (_) {}
    }
  };

  const handleSmalltalkEnabledChange = (enabled: boolean) => {
    setSettings((prev) => ({ ...prev, smalltalkEnabled: enabled }));
    saveGlobalSettings({ smalltalkEnabled: enabled });
    if (typeof window !== "undefined") {
      try {
        const channel = new BroadcastChannel("zena_agent_bus");
        channel.postMessage({
          type: "SET_SMALLTALK",
          enabled,
          interval: settings.smalltalkInterval ?? "frequent",
        });
        channel.close();
      } catch (_) {}
    }
  };

  const handleSmalltalkIntervalChange = (interval: "frequent" | "rare") => {
    setSettings((prev) => ({ ...prev, smalltalkInterval: interval }));
    saveGlobalSettings({ smalltalkInterval: interval });
    if (typeof window !== "undefined") {
      try {
        const channel = new BroadcastChannel("zena_agent_bus");
        channel.postMessage({
          type: "SET_SMALLTALK",
          enabled: settings.smalltalkEnabled ?? true,
          interval,
        });
        channel.close();
      } catch (_) {}
    }
  };

  const handleSave = () => {
    const updated = saveGlobalSettings(settings);
    onSettingsSaved?.(updated);
    if (typeof window !== "undefined") {
      try {
        const channel = new BroadcastChannel("zena_agent_bus");
        channel.postMessage({ type: "SET_TTS_VOLUME", volume: updated.ttsVolume });
        channel.postMessage({
          type: "SET_SMALLTALK",
          enabled: updated.smalltalkEnabled,
          interval: updated.smalltalkInterval,
        });
        channel.postMessage({
          type: "SPEECH_STYLE_CHANGED",
          speechStyle: updated.speechStyle,
        });
        channel.close();
      } catch (_) {}
    }
    setIsSavedAlert(true);
    setTimeout(() => {
      setIsSavedAlert(false);
      onClose();
    }, 500);
  };

  const handleResetDefault = () => {
    const defColor = "#ff5c8a";
    const defMode: ThemeMode = "dsh-dark";
    const defSpeech: SpeechStyle = "tsundere";
    const defVol = 70;
    setSettings({
      themeColor: defColor,
      themeMode: defMode,
      speechStyle: defSpeech,
      agentName: "ZENA",
      userName: "ZenAbyss",
      gpuEndpoint: "http://localhost:8000",
      ttsVolume: defVol,
      smalltalkEnabled: true,
      smalltalkInterval: "frequent",
    });
    applyThemeColor(defColor);
    applyThemeMode(defMode);
    handleVolumeChange(defVol);
    handleSmalltalkEnabledChange(true);
    handleSmalltalkIntervalChange("frequent");
  };

  const renderThemeIcon = (mode: ThemeMode) => {
    if (mode === "dsh-pastel") return <IconSun size={16} />;
    if (mode === "classic-dark") return <IconContrast size={16} />;
    return <IconMoon size={16} />;
  };

  const renderSpeechIcon = (style: SpeechStyle) => {
    if (style === "cute") return <IconHeart size={16} />;
    if (style === "queen") return <IconCrown size={16} />;
    return <IconFlame size={16} />;
  };

  const smalltalkOn = settings.smalltalkEnabled ?? true;
  const currentVol = settings.ttsVolume ?? 70;

  const tabs: Array<{ id: SettingsTab; label: string; icon: React.ReactNode }> = [
    { id: "appearance", label: "외관 & 테마", icon: <IconPalette size={14} /> },
    { id: "avatar", label: "아바타 & 음성", icon: <IconAvatar3d size={14} /> },
    { id: "profile", label: "프로필 & 시스템", icon: <IconCpu size={14} /> },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-[16px] bg-black/70 backdrop-blur-md select-none"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[580px] bg-[var(--dsh-sidebar-bg)] border border-[var(--dsh-border)] rounded-[20px] shadow-[0_24px_64px_rgba(0,0,0,0.65)] flex flex-col overflow-hidden text-[var(--dsh-text-primary)] backdrop-blur-xl transition-colors duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 1. 모달 헤더 */}
        <div className="px-[22px] py-[16px] border-b border-[var(--dsh-border-subtle)] flex items-center justify-between bg-[var(--dsh-rail-bg)]">
          <div className="flex items-center gap-[12px]">
            <div
              className="w-[34px] h-[34px] rounded-[10px] flex items-center justify-center border"
              style={{
                backgroundColor: "var(--zena-pink-bg, rgba(255,92,138,0.12))",
                borderColor: "var(--zena-pink-border, rgba(255,92,138,0.45))",
                color: "var(--zena-pink, #ff5c8a)",
              }}
            >
              <IconSettings size={17} />
            </div>
            <div className="flex flex-col">
              <h2 className="text-[15px] font-bold text-[var(--dsh-text-primary)] tracking-tight">
                ZENA 환경설정
              </h2>
              <span className="text-[11px] text-[var(--dsh-text-muted)] font-mono">
                Appearance · Voice · Profile
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-[32px] h-[32px] rounded-[9px] bg-[var(--dsh-surface-subtle)] hover:bg-[var(--dsh-surface-hover)] border border-[var(--dsh-border-subtle)] text-[var(--dsh-text-secondary)] hover:text-[var(--dsh-text-primary)] flex items-center justify-center transition-colors cursor-pointer"
            aria-label="설정 창 닫기"
          >
            <IconX size={15} />
          </button>
        </div>

        {/* 2. 서브메뉴 탭 바 */}
        <div className="px-[22px] pt-[12px] pb-[12px] border-b border-[var(--dsh-border-subtle)] bg-[var(--dsh-rail-bg)]">
          <div className="grid grid-cols-3 gap-[6px] p-[4px] rounded-[12px] bg-[var(--dsh-surface-subtle)] border border-[var(--dsh-border-subtle)]">
            {tabs.map((tab) => {
              const isTabActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`h-[34px] px-[10px] rounded-[9px] text-[12px] font-semibold flex items-center justify-center gap-[6px] border transition-all cursor-pointer ${
                    isTabActive
                      ? "bg-[var(--dsh-card-bg)] shadow-sm"
                      : "border-transparent text-[var(--dsh-text-secondary)] hover:text-[var(--dsh-text-primary)] hover:bg-[var(--dsh-surface-hover)]"
                  }`}
                  style={
                    isTabActive
                      ? {
                          borderColor: "var(--zena-pink-border, rgba(255,92,138,0.45))",
                          color: "var(--zena-pink, #ff5c8a)",
                        }
                      : undefined
                  }
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 3. 모달 바디 */}
        <div
          className="p-[22px] flex flex-col gap-[20px] min-h-[370px] max-h-[65vh] overflow-y-auto scroll-hidden"
          style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
        >
          {/* TAB 1: 외관 & 테마 */}
          {activeTab === "appearance" && (
            <>
              {/* 테마 모드 */}
              <div className="flex flex-col gap-[10px]">
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-bold text-[var(--dsh-text-primary)]">
                    UI 테마 모드
                  </span>
                  <span className="text-[11px] font-mono font-semibold px-[8px] py-[2px] rounded-[6px] bg-[var(--dsh-surface-subtle)] border border-[var(--dsh-border-subtle)] text-[var(--dsh-text-secondary)]">
                    {THEME_PRESETS.find((t) => t.id === settings.themeMode)?.name}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-[10px]">
                  {THEME_PRESETS.map((t) => {
                    const isSelected = settings.themeMode === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => handleThemeModeChange(t.id)}
                        className={`flex flex-col items-start gap-[6px] p-[14px] rounded-[12px] border text-left transition-all cursor-pointer ${
                          isSelected
                            ? "shadow-sm"
                            : "bg-[var(--dsh-card-bg)] border-[var(--dsh-border-subtle)] hover:border-[var(--dsh-border)]"
                        }`}
                        style={
                          isSelected
                            ? {
                                backgroundColor: "var(--zena-pink-bg, rgba(255,92,138,0.12))",
                                borderColor: "var(--zena-pink-border, rgba(255,92,138,0.45))",
                              }
                            : undefined
                        }
                      >
                        <div className="flex items-center justify-between w-full">
                          <span
                            style={{
                              color: isSelected
                                ? "var(--zena-pink, #ff5c8a)"
                                : "var(--dsh-text-secondary)",
                            }}
                          >
                            {renderThemeIcon(t.id)}
                          </span>
                          {isSelected && (
                            <span
                              className="w-[18px] h-[18px] rounded-[9999px] flex items-center justify-center text-white"
                              style={{ backgroundColor: "var(--zena-pink, #ff5c8a)" }}
                            >
                              <IconCheck size={11} />
                            </span>
                          )}
                        </div>
                        <span
                          className="text-[12.5px] font-bold mt-[2px]"
                          style={{
                            color: isSelected
                              ? "var(--zena-pink, #ff5c8a)"
                              : "var(--dsh-text-primary)",
                          }}
                        >
                          {t.name}
                        </span>
                        <span className="text-[10.5px] text-[var(--dsh-text-muted)] leading-snug">
                          {t.desc}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="h-[1px] bg-[var(--dsh-border-subtle)]" />

              {/* 포인트 컬러 */}
              <div className="flex flex-col gap-[10px]">
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-bold text-[var(--dsh-text-primary)]">
                    포인트 컬러 (Accent Color)
                  </span>
                  <span
                    className="text-[11px] font-mono font-bold px-[8px] py-[2px] rounded-[6px] border"
                    style={{
                      color: "var(--zena-pink, #ff5c8a)",
                      borderColor: "var(--zena-pink-border, rgba(255,92,138,0.45))",
                      backgroundColor: "var(--zena-pink-bg, rgba(255,92,138,0.12))",
                    }}
                  >
                    {settings.themeColor.toUpperCase()}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-[8px]">
                  {COLOR_PRESETS.map((p) => {
                    const isSelected =
                      settings.themeColor.toLowerCase() === p.hex.toLowerCase();
                    return (
                      <button
                        key={p.hex}
                        type="button"
                        onClick={() => handleColorChange(p.hex)}
                        className={`px-[10px] py-[10px] rounded-[11px] border flex items-center gap-[10px] transition-all cursor-pointer ${
                          isSelected
                            ? "shadow-sm"
                            : "bg-[var(--dsh-card-bg)] border-[var(--dsh-border-subtle)] hover:border-[var(--dsh-border)]"
                        }`}
                        style={
                          isSelected
                            ? {
                                backgroundColor: "var(--zena-pink-bg, rgba(255,92,138,0.12))",
                                borderColor: p.hex,
                              }
                            : undefined
                        }
                      >
                        <span
                          className="w-[22px] h-[22px] rounded-[9999px] shrink-0 flex items-center justify-center text-white"
                          style={{
                            backgroundColor: p.hex,
                            boxShadow: isSelected ? `0 0 10px ${p.hex}` : undefined,
                          }}
                        >
                          {isSelected && <IconCheck size={12} />}
                        </span>
                        <span className="text-[11.5px] font-semibold text-[var(--dsh-text-primary)] truncate">
                          {p.name}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-[10px] p-[10px] rounded-[11px] bg-[var(--dsh-surface-subtle)] border border-[var(--dsh-border-subtle)]">
                  <span className="text-[11.5px] font-medium text-[var(--dsh-text-secondary)] shrink-0">
                    커스텀 HEX
                  </span>
                  <input
                    type="color"
                    value={settings.themeColor}
                    onChange={(e) => handleColorChange(e.target.value)}
                    className="w-[30px] h-[30px] rounded-[8px] cursor-pointer bg-transparent border-0 shrink-0"
                  />
                  <input
                    type="text"
                    value={settings.themeColor}
                    onChange={(e) => handleColorChange(e.target.value)}
                    placeholder="#ff5c8a"
                    className="flex-1 h-[32px] bg-[var(--dsh-input-bg)] border border-[var(--dsh-border-subtle)] focus:border-[var(--zena-pink-border)] rounded-[8px] px-[10px] text-[12px] font-mono text-[var(--dsh-text-primary)] focus:outline-none"
                  />
                </div>
              </div>
            </>
          )}

          {/* TAB 2: 아바타 & 음성 */}
          {activeTab === "avatar" && (
            <>
              {/* 3종 성격 & 말투 */}
              <div className="flex flex-col gap-[10px]">
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-bold text-[var(--dsh-text-primary)]">
                    제나 3종 성격 & 말투 모드
                  </span>
                  <span
                    className="text-[11px] font-mono font-semibold px-[8px] py-[2px] rounded-[6px] border"
                    style={{
                      color: "var(--zena-pink, #ff5c8a)",
                      borderColor: "var(--zena-pink-border, rgba(255,92,138,0.45))",
                      backgroundColor: "var(--zena-pink-bg, rgba(255,92,138,0.12))",
                    }}
                  >
                    {SPEECH_STYLE_PRESETS.find((s) => s.id === settings.speechStyle)?.name}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-[10px]">
                  {SPEECH_STYLE_PRESETS.map((s) => {
                    const isSelected = settings.speechStyle === s.id;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => handleSpeechStyleChange(s.id)}
                        className={`flex flex-col items-start gap-[6px] p-[14px] rounded-[12px] border text-left transition-all cursor-pointer ${
                          isSelected
                            ? "shadow-sm"
                            : "bg-[var(--dsh-card-bg)] border-[var(--dsh-border-subtle)] hover:border-[var(--dsh-border)]"
                        }`}
                        style={
                          isSelected
                            ? {
                                backgroundColor: "var(--zena-pink-bg, rgba(255,92,138,0.12))",
                                borderColor: "var(--zena-pink-border, rgba(255,92,138,0.45))",
                              }
                            : undefined
                        }
                      >
                        <div className="flex items-center justify-between w-full">
                          <span
                            style={{
                              color: isSelected
                                ? "var(--zena-pink, #ff5c8a)"
                                : "var(--dsh-text-secondary)",
                            }}
                          >
                            {renderSpeechIcon(s.id)}
                          </span>
                          {isSelected && (
                            <span
                              className="w-[18px] h-[18px] rounded-[9999px] flex items-center justify-center text-white"
                              style={{ backgroundColor: "var(--zena-pink, #ff5c8a)" }}
                            >
                              <IconCheck size={11} />
                            </span>
                          )}
                        </div>
                        <span
                          className="text-[12.5px] font-bold mt-[2px]"
                          style={{
                            color: isSelected
                              ? "var(--zena-pink, #ff5c8a)"
                              : "var(--dsh-text-primary)",
                          }}
                        >
                          {s.name}
                        </span>
                        <span className="text-[10.5px] text-[var(--dsh-text-muted)] leading-snug">
                          {s.desc}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* TTS 음성 볼륨 */}
              <div className="p-[14px] rounded-[12px] bg-[var(--dsh-surface-subtle)] border border-[var(--dsh-border-subtle)] flex flex-col gap-[10px]">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-[8px]">
                    <span className="text-[var(--dsh-text-secondary)]">
                      {currentVol === 0 ? (
                        <IconVolumeMute size={16} />
                      ) : (
                        <IconVolume size={16} />
                      )}
                    </span>
                    <span className="text-[13px] font-bold text-[var(--dsh-text-primary)]">
                      TTS 음성 볼륨
                    </span>
                  </div>
                  <span
                    className="text-[11.5px] font-mono font-bold px-[8px] py-[2px] rounded-[6px] border"
                    style={{
                      color: "var(--zena-pink, #ff5c8a)",
                      borderColor: "var(--zena-pink-border, rgba(255,92,138,0.45))",
                      backgroundColor: "var(--zena-pink-bg, rgba(255,92,138,0.12))",
                    }}
                  >
                    {currentVol}%
                  </span>
                </div>

                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={currentVol}
                  onChange={(e) => handleVolumeChange(Number(e.target.value))}
                  className="w-full h-[6px] bg-[var(--dsh-surface-hover)] rounded-[9999px] appearance-none cursor-pointer accent-[var(--zena-pink,#ff5c8a)]"
                />

                <div className="flex justify-between text-[10px] font-mono text-[var(--dsh-text-muted)]">
                  <span>0% 음소거</span>
                  <span>30% 속삭임</span>
                  <span>50% 편안함</span>
                  <span>70% 권장</span>
                  <span>100% 최대</span>
                </div>
              </div>

              {/* 자율 혼잣말 (스몰톡) */}
              <div className="p-[14px] rounded-[12px] bg-[var(--dsh-surface-subtle)] border border-[var(--dsh-border-subtle)] flex flex-col gap-[12px]">
                <div className="flex items-center justify-between gap-[12px]">
                  <div className="flex items-center gap-[8px]">
                    <span className="text-[var(--dsh-text-secondary)]">
                      <IconMessageCircle size={16} />
                    </span>
                    <div className="flex flex-col">
                      <span className="text-[13px] font-bold text-[var(--dsh-text-primary)]">
                        자율 혼잣말 (스몰톡)
                      </span>
                      <span className="text-[11px] text-[var(--dsh-text-muted)]">
                        대화가 없을 때 제나가 자율적으로 혼잣말을 건넵니다.
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={smalltalkOn}
                    onClick={() => handleSmalltalkEnabledChange(!smalltalkOn)}
                    className="relative w-[42px] h-[24px] rounded-[9999px] transition-colors shrink-0 cursor-pointer"
                    style={{
                      backgroundColor: smalltalkOn
                        ? "var(--zena-pink, #ff5c8a)"
                        : "var(--dsh-surface-hover)",
                    }}
                  >
                    <span
                      className="block w-[18px] h-[18px] rounded-[9999px] bg-white shadow-sm transition-transform"
                      style={{
                        transform: smalltalkOn ? "translateX(21px)" : "translateX(3px)",
                      }}
                    />
                  </button>
                </div>

                <div
                  className={`flex items-center justify-between pt-[10px] border-t border-[var(--dsh-border-subtle)] transition-opacity ${
                    smalltalkOn ? "opacity-100" : "opacity-40 pointer-events-none"
                  }`}
                >
                  <span className="text-[12px] font-medium text-[var(--dsh-text-secondary)]">
                    발화 빈도
                  </span>
                  <div className="flex items-center gap-[4px] p-[3px] bg-[var(--dsh-input-bg)] border border-[var(--dsh-border-subtle)] rounded-[9px]">
                    <button
                      type="button"
                      onClick={() => handleSmalltalkIntervalChange("frequent")}
                      className={`h-[26px] px-[10px] rounded-[6px] text-[11px] font-semibold transition-all cursor-pointer ${
                        (settings.smalltalkInterval ?? "frequent") === "frequent"
                          ? "text-white shadow-sm"
                          : "text-[var(--dsh-text-secondary)] hover:text-[var(--dsh-text-primary)]"
                      }`}
                      style={
                        (settings.smalltalkInterval ?? "frequent") === "frequent"
                          ? { backgroundColor: "var(--zena-pink, #ff5c8a)" }
                          : undefined
                      }
                    >
                      자주 (20~35초)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSmalltalkIntervalChange("rare")}
                      className={`h-[26px] px-[10px] rounded-[6px] text-[11px] font-semibold transition-all cursor-pointer ${
                        settings.smalltalkInterval === "rare"
                          ? "text-white shadow-sm"
                          : "text-[var(--dsh-text-secondary)] hover:text-[var(--dsh-text-primary)]"
                      }`}
                      style={
                        settings.smalltalkInterval === "rare"
                          ? { backgroundColor: "var(--zena-pink, #ff5c8a)" }
                          : undefined
                      }
                    >
                      드물게 (1~2분)
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* TAB 3: 프로필 & 시스템 */}
          {activeTab === "profile" && (
            <>
              {/* 에이전트 & 사용자 아이덴티티 */}
              <div className="p-[14px] rounded-[12px] bg-[var(--dsh-surface-subtle)] border border-[var(--dsh-border-subtle)] flex flex-col gap-[12px]">
                <div className="flex items-center gap-[8px]">
                  <span className="text-[var(--dsh-text-secondary)]">
                    <IconUser size={16} />
                  </span>
                  <span className="text-[13px] font-bold text-[var(--dsh-text-primary)]">
                    에이전트 & 사용자 아이덴티티
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-[12px]">
                  <div className="flex flex-col gap-[6px]">
                    <label className="text-[11px] font-semibold text-[var(--dsh-text-secondary)]">
                      대표 에이전트 이름
                    </label>
                    <input
                      type="text"
                      value={settings.agentName}
                      onChange={(e) =>
                        setSettings((prev) => ({ ...prev, agentName: e.target.value }))
                      }
                      placeholder="ZENA"
                      className="h-[38px] bg-[var(--dsh-input-bg)] border border-[var(--dsh-border-subtle)] focus:border-[var(--zena-pink-border)] rounded-[10px] px-[12px] text-[13px] text-[var(--dsh-text-primary)] placeholder-[var(--dsh-text-muted)] focus:outline-none font-medium"
                    />
                  </div>

                  <div className="flex flex-col gap-[6px]">
                    <label className="text-[11px] font-semibold text-[var(--dsh-text-secondary)]">
                      사용자 이름
                    </label>
                    <input
                      type="text"
                      value={settings.userName}
                      onChange={(e) =>
                        setSettings((prev) => ({ ...prev, userName: e.target.value }))
                      }
                      placeholder="ZenAbyss"
                      className="h-[38px] bg-[var(--dsh-input-bg)] border border-[var(--dsh-border-subtle)] focus:border-[var(--zena-pink-border)] rounded-[10px] px-[12px] text-[13px] text-[var(--dsh-text-primary)] placeholder-[var(--dsh-text-muted)] focus:outline-none font-medium"
                    />
                  </div>
                </div>
              </div>

              {/* RTX 5090 워커 연동 */}
              <div className="p-[14px] rounded-[12px] bg-[var(--dsh-surface-subtle)] border border-[var(--dsh-border-subtle)] flex flex-col gap-[10px]">
                <div className="flex items-center justify-between gap-[8px]">
                  <div className="flex items-center gap-[8px]">
                    <span className="text-[var(--dsh-text-secondary)]">
                      <IconCpu size={16} />
                    </span>
                    <span className="text-[13px] font-bold text-[var(--dsh-text-primary)]">
                      RTX 5090 워커 엔드포인트
                    </span>
                  </div>
                  <span className="text-[10px] font-mono font-semibold px-[7px] py-[2px] rounded-[5px] bg-[var(--dsh-surface-hover)] border border-[var(--dsh-border-subtle)] text-[var(--dsh-text-muted)]">
                    5090 NODE
                  </span>
                </div>

                <div className="flex flex-col gap-[6px]">
                  <label className="text-[11px] font-semibold text-[var(--dsh-text-secondary)]">
                    엔드포인트 URL
                  </label>
                  <input
                    type="text"
                    value={settings.gpuEndpoint}
                    onChange={(e) =>
                      setSettings((prev) => ({ ...prev, gpuEndpoint: e.target.value }))
                    }
                    placeholder="http://localhost:8000"
                    className="h-[38px] bg-[var(--dsh-input-bg)] border border-[var(--dsh-border-subtle)] focus:border-[var(--zena-pink-border)] rounded-[10px] px-[12px] text-[12px] font-mono text-[var(--dsh-text-primary)] placeholder-[var(--dsh-text-muted)] focus:outline-none"
                  />
                </div>
              </div>
            </>
          )}
        </div>

        {/* 4. 모달 풋터 */}
        <div className="px-[22px] py-[14px] border-t border-[var(--dsh-border-subtle)] flex items-center justify-between bg-[var(--dsh-rail-bg)]">
          <button
            type="button"
            onClick={handleResetDefault}
            className="h-[32px] px-[10px] rounded-[8px] text-[12px] font-medium text-[var(--dsh-text-muted)] hover:text-[var(--dsh-text-primary)] hover:bg-[var(--dsh-surface-hover)] flex items-center gap-[6px] transition-colors cursor-pointer"
          >
            <IconRotateCcw size={13} />
            <span>기본값 복원</span>
          </button>

          <div className="flex items-center gap-[8px]">
            <button
              type="button"
              onClick={onClose}
              className="h-[34px] px-[14px] rounded-[9px] text-[12.5px] font-medium text-[var(--dsh-text-secondary)] hover:text-[var(--dsh-text-primary)] bg-[var(--dsh-surface-subtle)] hover:bg-[var(--dsh-surface-hover)] border border-[var(--dsh-border-subtle)] transition-colors cursor-pointer"
            >
              취소
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="h-[34px] px-[16px] rounded-[9px] text-[12.5px] font-bold text-white shadow-md transition-all flex items-center gap-[6px] active:scale-95 cursor-pointer hover:brightness-110"
              style={{
                backgroundColor: "var(--zena-pink, #ff5c8a)",
                boxShadow: "0 0 16px var(--zena-pink-glow, rgba(255,92,138,0.35))",
              }}
            >
              {isSavedAlert && <IconCheck size={14} />}
              <span>{isSavedAlert ? "저장됨" : "저장 & 적용"}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
