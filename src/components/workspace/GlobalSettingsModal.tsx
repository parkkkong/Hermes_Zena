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

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSettingsSaved?: (settings: GlobalSettings) => void;
}

export const GlobalSettingsModal: React.FC<Props> = ({
  isOpen,
  onClose,
  onSettingsSaved,
}) => {
  const [settings, setSettings] = useState<GlobalSettings>(loadGlobalSettings());
  const [isSavedAlert, setIsSavedAlert] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setSettings(loadGlobalSettings());
      setIsSavedAlert(false);
    }
  }, [isOpen]);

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
        channel.postMessage({ type: "SET_SMALLTALK", enabled, interval: settings.smalltalkInterval ?? "frequent" });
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
        channel.postMessage({ type: "SET_SMALLTALK", enabled: settings.smalltalkEnabled ?? true, interval });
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
        channel.postMessage({ type: "SET_SMALLTALK", enabled: updated.smalltalkEnabled, interval: updated.smalltalkInterval });
        channel.close();
      } catch (_) {}
    }
    setIsSavedAlert(true);
    setTimeout(() => {
      setIsSavedAlert(false);
      onClose();
    }, 600);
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
    });
    applyThemeColor(defColor);
    applyThemeMode(defMode);
    handleVolumeChange(defVol);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-fadeIn select-none"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[540px] bg-[#12121c] border border-white/10 rounded-[20px] shadow-[0_24px_64px_rgba(0,0,0,0.85)] flex flex-col overflow-hidden text-white"
        onClick={(e) => e.stopPropagation()}
        style={{
          boxShadow: `0 0 32px var(--zena-pink-glow, rgba(255,92,138,0.2))`,
        }}
      >
        {/* 1. 모달 헤더 */}
        <div className="h-[58px] px-6 border-b border-white/10 flex items-center justify-between bg-[#161624]">
          <div className="flex items-center gap-3">
            <div
              className="w-8 h-8 rounded-lg flex items-center justify-center text-sm font-bold shadow-md"
              style={{
                background: "var(--zena-pink, #ff5c8a)",
                color: "#fff",
              }}
            >
              ⚙️
            </div>
            <div>
              <h2 className="text-[15px] font-bold text-white tracking-wide">
                ZENA 글로벌 OS 설정
              </h2>
              <span className="text-[11px] text-white/50 font-mono">
                Identity & Theme Customizer
              </span>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-white/5 hover:bg-white/10 text-white/60 hover:text-white flex items-center justify-center text-sm transition-colors"
          >
            ✕
          </button>
        </div>

        {/* 2. 모달 바디 */}
        <div className="p-6 flex flex-col gap-6 max-h-[75vh] overflow-y-auto">
          {/* 섹션 0: DSH 글래스모피즘 테마 프리셋 */}
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <label className="text-[13px] font-bold text-white flex items-center gap-2">
                <span>✨</span> DSH UI 테마 모드
              </label>
              <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded border border-[var(--dsc-blue,#5f7cf5)]/40 bg-[var(--dsc-blue,#5f7cf5)]/10 text-[var(--dsc-blue-soft,#8fa6ff)]">
                {THEME_PRESETS.find(t => t.id === settings.themeMode)?.name || "DSH 다크"}
              </span>
            </div>
            <p className="text-[11px] text-white/50 leading-relaxed">
              DeepSeek Harness 스타일의 파스텔/다크 글래스모피즘 테마를 즉시 전환합니다.
            </p>
            <div className="grid grid-cols-3 gap-2.5 pt-1">
              {THEME_PRESETS.map((t) => {
                const isSelected = settings.themeMode === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => handleThemeModeChange(t.id)}
                    className={`flex flex-col items-start gap-1 p-3 rounded-xl border text-left transition-all ${
                      isSelected
                        ? "bg-white/10 border-[var(--dsc-blue,#5f7cf5)] shadow-[0_0_16px_rgba(95,124,245,0.3)] scale-[1.02]"
                        : "bg-white/[0.03] border-white/10 hover:bg-white/[0.07]"
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <span className="text-lg">{t.icon}</span>
                      {isSelected && <span className="text-[10px] text-[var(--dsc-blue-soft,#8fa6ff)] font-bold">✓ 선택됨</span>}
                    </div>
                    <span className="text-[12px] font-bold text-white mt-1">{t.name}</span>
                    <span className="text-[10px] text-white/50 leading-tight">{t.desc}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="h-[1px] bg-white/10" />

          {/* 섹션 0.5: 3종 성격 및 말투 모드 (HERMES_ZENA_VRM_PORTING_GUIDE) */}
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <label className="text-[13px] font-bold text-white flex items-center gap-2">
                <span>🎭</span> 제나(ZENA) 3종 성격 & 말투 모드
              </label>
              <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded border border-[var(--dsc-pink,#ff8fbd)]/40 bg-[var(--dsc-pink,#ff8fbd)]/10 text-[var(--dsc-pink,#ff8fbd)]">
                {SPEECH_STYLE_PRESETS.find(s => s.id === settings.speechStyle)?.name || "츤데레"}
              </span>
            </div>
            <p className="text-[11px] text-white/50 leading-relaxed">
              3D 아바타 대사 은행, 제스처 모션, 표정 댐퍼 및 상호작용 말투 스타일을 결정합니다.
            </p>
            <div className="grid grid-cols-3 gap-2.5 pt-1">
              {SPEECH_STYLE_PRESETS.map((s) => {
                const isSelected = settings.speechStyle === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => handleSpeechStyleChange(s.id)}
                    className={`flex flex-col items-start gap-1 p-3 rounded-xl border text-left transition-all ${
                      isSelected
                        ? "bg-white/10 border-[var(--dsc-pink,#ff8fbd)] shadow-[0_0_16px_rgba(255,143,189,0.3)] scale-[1.02]"
                        : "bg-white/[0.03] border-white/10 hover:bg-white/[0.07]"
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <span className="text-lg">{s.icon}</span>
                      {isSelected && <span className="text-[10px] text-[var(--dsc-pink,#ff8fbd)] font-bold">✓ 선택됨</span>}
                    </div>
                    <span className="text-[12px] font-bold text-white mt-1">{s.name}</span>
                    <span className="text-[10px] text-white/50 leading-tight">{s.desc}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="h-[1px] bg-white/10" />

          {/* 섹션 0.6: TTS 음성 출력 볼륨 조절 */}
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <label className="text-[13px] font-bold text-white flex items-center gap-2">
                <span>{settings.ttsVolume === 0 ? "🔇" : (settings.ttsVolume ?? 70) <= 50 ? "🔉" : "🔊"}</span>
                TTS 음성 볼륨 조절
              </label>
              <span className="text-[12px] font-mono font-bold px-2.5 py-0.5 rounded border border-[var(--dsc-pink,#ff8fbd)]/40 bg-[var(--dsc-pink,#ff8fbd)]/10 text-[var(--dsc-pink,#ff8fbd)]">
                {settings.ttsVolume ?? 70}%
              </span>
            </div>
            <p className="text-[11px] text-white/50 leading-relaxed">
              제나(ZENA)의 음성 TTS 출력 음량을 조절합니다. 0%로 설정하면 음소거됩니다.
            </p>
            <div className="flex flex-col gap-2 pt-1">
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={settings.ttsVolume ?? 70}
                onChange={(e) => handleVolumeChange(Number(e.target.value))}
                className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-[var(--zena-pink,#ff5c8a)] hover:bg-white/20 transition-all"
              />
              <div className="flex justify-between text-[10px] font-mono text-white/40 px-0.5">
                <span>0% (음소거)</span>
                <span>30% (속삭임)</span>
                <span>50% (편안함)</span>
                <span>70% (권장)</span>
                <span>100% (최대)</span>
              </div>
            </div>
          </div>

          <div className="h-[1px] bg-white/10" />

          {/* 섹션 0.7: 혼잣말(자율 스몰톡) On/Off 및 주기 토글 */}
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <label className="text-[13px] font-bold text-white flex items-center gap-2">
                <span>💭</span> 혼잣말 (자율 스몰톡)
              </label>
              <button
                type="button"
                onClick={() => handleSmalltalkEnabledChange(!(settings.smalltalkEnabled ?? true))}
                className={`text-[12px] font-bold px-3 py-1 rounded-full transition-all cursor-pointer ${
                  (settings.smalltalkEnabled ?? true)
                    ? "bg-[var(--zena-pink,#ff5c8a)] text-white shadow-sm shadow-[var(--zena-pink,#ff5c8a)]/30"
                    : "bg-white/10 text-white/40 hover:bg-white/20"
                }`}
              >
                {(settings.smalltalkEnabled ?? true) ? "혼잣말 ON" : "혼잣말 OFF"}
              </button>
            </div>
            <p className="text-[11px] text-white/50 leading-relaxed">
              사용자 입력이 없을 때 제나가 자율적으로 혼잣말을 하거나 상태를 중얼거립니다.
            </p>

            {/* 주기 토글 (자주 / 드물게) */}
            <div className={`flex items-center justify-between pt-1 transition-opacity ${
              (settings.smalltalkEnabled ?? true) ? "opacity-100" : "opacity-40 pointer-events-none"
            }`}>
              <span className="text-[12px] text-white/80 font-medium">발화 빈도 (주기)</span>
              <div className="flex items-center gap-1.5 p-1 bg-white/5 border border-white/10 rounded-lg">
                <button
                  type="button"
                  onClick={() => handleSmalltalkIntervalChange("frequent")}
                  className={`text-[11px] font-bold px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                    (settings.smalltalkInterval ?? "frequent") === "frequent"
                      ? "bg-[var(--zena-pink,#ff5c8a)] text-white shadow-sm"
                      : "text-white/60 hover:text-white"
                  }`}
                >
                  자주 (20~35초)
                </button>
                <button
                  type="button"
                  onClick={() => handleSmalltalkIntervalChange("rare")}
                  className={`text-[11px] font-bold px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                    settings.smalltalkInterval === "rare"
                      ? "bg-[var(--zena-pink,#ff5c8a)] text-white shadow-sm"
                      : "text-white/60 hover:text-white"
                  }`}
                >
                  드물게 (1~2분)
                </button>
              </div>
            </div>
          </div>

          <div className="h-[1px] bg-white/10" />

          {/* 섹션 1: 프로그램 시그니처 컬러 (핑크 일괄 변경) */}
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <label className="text-[13px] font-bold text-white flex items-center gap-2">
                <span>🎨</span> 프로그램 테마 컬러 (Accent Color)
              </label>
              <span
                className="text-[11px] font-mono font-bold px-2 py-0.5 rounded border"
                style={{
                  color: "var(--zena-pink, #ff5c8a)",
                  borderColor: "var(--zena-pink-border, rgba(255,92,138,0.4))",
                  background: "var(--zena-pink-bg, rgba(255,92,138,0.12))",
                }}
              >
                {settings.themeColor.toUpperCase()}
              </span>
            </div>
            <p className="text-[11px] text-white/50 leading-relaxed">
              프로그램 전체에 사용되는 포인트 색상(배지, 선택선, 아바타 글로우, 버튼 등)을 실시간으로 일괄 변경합니다.
            </p>

            {/* 프리셋 컬러 칩 */}
            <div className="grid grid-cols-5 gap-2 pt-1">
              {COLOR_PRESETS.map((p) => {
                const isSelected = settings.themeColor.toLowerCase() === p.hex.toLowerCase();
                return (
                  <button
                    key={p.hex}
                    type="button"
                    onClick={() => handleColorChange(p.hex)}
                    className={`flex flex-col items-center gap-1.5 p-2 rounded-xl border transition-all ${
                      isSelected
                        ? "bg-white/10 shadow-md scale-105"
                        : "bg-white/[0.03] border-white/5 hover:bg-white/[0.06]"
                    }`}
                    style={{
                      borderColor: isSelected ? p.hex : "rgba(255,255,255,0.1)",
                    }}
                  >
                    <span
                      className="w-6 h-6 rounded-full shadow-sm flex items-center justify-center text-[10px]"
                      style={{
                        backgroundColor: p.hex,
                        boxShadow: isSelected ? `0 0 12px ${p.hex}` : undefined,
                      }}
                    >
                      {isSelected && "✓"}
                    </span>
                    <span className="text-[10px] font-medium text-white/80 truncate w-full text-center">
                      {p.name}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* 커스텀 컬러 피커 & 입력창 */}
            <div className="flex items-center gap-3 p-3 rounded-xl bg-white/[0.02] border border-white/5 mt-1">
              <span className="text-[11px] text-white/70">커스텀 색상 선택:</span>
              <input
                type="color"
                value={settings.themeColor}
                onChange={(e) => handleColorChange(e.target.value)}
                className="w-8 h-8 rounded-lg cursor-pointer bg-transparent border-0"
              />
              <input
                type="text"
                value={settings.themeColor}
                onChange={(e) => handleColorChange(e.target.value)}
                placeholder="#ff5c8a"
                className="flex-1 bg-black/40 border border-white/10 rounded-lg px-3 py-1.5 text-[12px] font-mono text-white focus:outline-none focus:border-white/30"
              />
            </div>
          </div>

          <div className="h-[1px] bg-white/10" />

          {/* 섹션 2: 대표 에이전트 & 사용자 아이덴티티 */}
          <div className="flex flex-col gap-4">
            <label className="text-[13px] font-bold text-white flex items-center gap-2">
              <span>👤</span> 에이전트 & 사용자 아이덴티티
            </label>

            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <span className="text-[11px] font-semibold text-white/60">
                  대표 에이전트 이름
                </span>
                <input
                  type="text"
                  value={settings.agentName}
                  onChange={(e) =>
                    setSettings((prev) => ({ ...prev, agentName: e.target.value }))
                  }
                  placeholder="ZENA"
                  className="bg-black/40 border border-white/10 rounded-xl px-3.5 py-2.5 text-[13px] text-white focus:outline-none focus:border-white/30 font-medium"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="text-[11px] font-semibold text-white/60">
                  사용자 이름
                </span>
                <input
                  type="text"
                  value={settings.userName}
                  onChange={(e) =>
                    setSettings((prev) => ({ ...prev, userName: e.target.value }))
                  }
                  placeholder="ZenAbyss"
                  className="bg-black/40 border border-white/10 rounded-xl px-3.5 py-2.5 text-[13px] text-white focus:outline-none focus:border-white/30 font-medium"
                />
              </div>
            </div>
          </div>

          <div className="h-[1px] bg-white/10" />

          {/* 섹션 3: 5090 하드웨어 가속 설정 */}
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <label className="text-[13px] font-bold text-white flex items-center gap-2">
                <span>⚡</span> RTX 5090 하드웨어 워커 연동
              </label>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                ACTIVE 32GB GDDR7
              </span>
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-[11px] font-semibold text-white/60">
                워커 엔드포인트 URL
              </span>
              <input
                type="text"
                value={settings.gpuEndpoint}
                onChange={(e) =>
                  setSettings((prev) => ({ ...prev, gpuEndpoint: e.target.value }))
                }
                placeholder="http://localhost:8000"
                className="bg-black/40 border border-white/10 rounded-xl px-3.5 py-2.5 text-[12px] font-mono text-white focus:outline-none focus:border-white/30"
              />
            </div>
          </div>
        </div>

        {/* 3. 모달 풋터 */}
        <div className="h-[64px] px-6 border-t border-white/10 flex items-center justify-between bg-[#161624]">
          <button
            type="button"
            onClick={handleResetDefault}
            className="text-[12px] text-white/50 hover:text-white/80 transition-colors underline underline-offset-4"
          >
            기본값 복원
          </button>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-[13px] font-medium text-white/70 hover:text-white bg-white/5 hover:bg-white/10 border border-white/5 transition-colors"
            >
              취소
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="px-5 py-2 rounded-xl text-[13px] font-bold text-white shadow-lg transition-all flex items-center gap-1.5 active:scale-95"
              style={{
                backgroundColor: "var(--zena-pink, #ff5c8a)",
                boxShadow: "0 0 18px var(--zena-pink-glow, rgba(255,92,138,0.4))",
              }}
            >
              <span>{isSavedAlert ? "✓ 저장됨!" : "설정 저장 & 적용"}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
