import React from "react";
import { IconButton } from "./iconButton";
import { TextButton } from "./textButton";
import {
  KoeiroParam,
  PRESET_A,
  PRESET_B,
  PRESET_C,
  PRESET_D,
} from "@/features/constants/koeiroParam";
import { Link } from "./link";
import { SpeechStyle, SPEECH_STYLE_OPTIONS } from "@/features/speechStyle";

type Props = {
  openAiKey: string;
  systemPrompt: string;
  koeiroParam: KoeiroParam;
  koeiromapKey: string;
  chatTextColor: string;
  textSpeed: number;
  onClickClose: () => void;
  onChangeAiKey: (event: React.ChangeEvent<HTMLInputElement>) => void;
  onChangeSystemPrompt: (event: React.ChangeEvent<HTMLTextAreaElement>) => void;
  onChangeKoeiroParam: (x: number, y: number) => void;
  onClickOpenVrmFile: () => void;
  onClickResetVrm?: () => void;
  onClickResetSystemPrompt: () => void;
  onChangeKoeiromapKey: (event: React.ChangeEvent<HTMLInputElement>) => void;
  onChangeChatTextColor: (color: string) => void;
  onChangeTextSpeed: (speed: number) => void;
  avatarZoom: number;
  onChangeAvatarZoom: (zoom: number) => void;
  isControlsLocked: boolean;
  onToggleControlsLocked: () => void;
  onClickResetCamera: () => void;
  voicePitch: number;
  onChangeVoicePitch: (pitch: number) => void;
  voiceRate: number;
  onChangeVoiceRate: (rate: number) => void;
  avatarOpacity: number;
  onChangeAvatarOpacity: (opacity: number) => void;
  chatBoxOpacity: number;
  onChangeChatBoxOpacity: (opacity: number) => void;
  chatFadeTimeout?: number;
  onChangeChatFadeTimeout?: (timeout: number) => void;
  selectedModel: string;
  onChangeSelectedModel: (model: string) => void;
  onSelectVrmModel?: (url: string) => Promise<void>;
  onClickOpenVrmFolder?: () => Promise<void>;
  onClickCompositionMode?: () => void;
  is2dMode?: boolean;
  onToggle2dMode?: () => void;
  customPrompt?: string;
  onChangeCustomPrompt?: (prompt: string) => void;
  onClickResetCustomPrompt?: () => void;
  customPromptMode?: "append" | "replace";
  onChangeCustomPromptMode?: (mode: "append" | "replace") => void;
  speechStyle?: SpeechStyle;
  onChangeSpeechStyle?: (style: SpeechStyle) => void;
  isZeroTwoActive?: boolean;
  onToggleZeroTwo?: (enabled: boolean) => void;
  onTriggerZeroTwo?: (durationMs?: number) => void;
  onTriggerChestWave?: (durationMs?: number) => void;
  onTriggerSexySway?: (durationMs?: number) => void;
  ttsVolume?: number;
  onChangeTtsVolume?: (vol: number) => void;
  smalltalkEnabled?: boolean;
  onChangeSmalltalkEnabled?: (enabled: boolean) => void;
  smalltalkInterval?: "frequent" | "rare";
  onChangeSmalltalkInterval?: (interval: "frequent" | "rare") => void;
};
export const Settings = ({
  openAiKey,
  systemPrompt,
  koeiroParam,
  koeiromapKey,
  chatTextColor,
  textSpeed,
  onClickClose,
  onChangeSystemPrompt,
  onChangeAiKey,
  onChangeKoeiroParam,
  onClickOpenVrmFile,
  onClickResetVrm,
  onClickResetSystemPrompt,
  onChangeKoeiromapKey,
  onChangeChatTextColor,
  onChangeTextSpeed,
  avatarZoom,
  onChangeAvatarZoom,
  isControlsLocked,
  onToggleControlsLocked,
  onClickResetCamera,
  voicePitch,
  onChangeVoicePitch,
  voiceRate,
  onChangeVoiceRate,
  avatarOpacity,
  onChangeAvatarOpacity,
  chatBoxOpacity,
  onChangeChatBoxOpacity,
  chatFadeTimeout = 5,
  onChangeChatFadeTimeout,
  selectedModel = "zena",
  onChangeSelectedModel,
  onSelectVrmModel,
  onClickOpenVrmFolder,
  onClickCompositionMode,
  is2dMode = false,
  onToggle2dMode,
  customPrompt = "",
  onChangeCustomPrompt,
  onClickResetCustomPrompt,
  customPromptMode = "append",
  onChangeCustomPromptMode,
  speechStyle = "cute",
  onChangeSpeechStyle,
  isZeroTwoActive = false,
  onToggleZeroTwo,
  onTriggerZeroTwo,
  onTriggerChestWave,
  onTriggerSexySway,
  ttsVolume = 70,
  onChangeTtsVolume,
  smalltalkEnabled = true,
  onChangeSmalltalkEnabled,
  smalltalkInterval = "frequent",
  onChangeSmalltalkInterval,
}: Props) => {
  const [vrmList, setVrmList] = React.useState<Array<{ name: string; url: string; size: number; thumbnailUrl?: string }>>([]);
  const [isLoadingVrms, setIsLoadingVrms] = React.useState(false);
  const [modelList, setModelList] = React.useState<Array<{ id: string; name: string; root: string; description?: string }>>([]);
  const [isLoadingModels, setIsLoadingModels] = React.useState(false);
  const [hoveredVrm, setHoveredVrm] = React.useState<{ name: string; url: string; size: number; thumbnailUrl?: string } | null>(null);
  const [hoverPos, setHoverPos] = React.useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isUnloading, setIsUnloading] = React.useState(false);
  const [unloadStatus, setUnloadStatus] = React.useState<string | null>(null);

  // 초기 커스텀 프롬프트 로드 (비제어 컴포넌트로 브라우저 네이티브 타이핑 100% 보장)
  const initialCustomPrompt = React.useMemo(() => {
    if (customPrompt) return customPrompt;
    if (typeof window !== "undefined") {
      return localStorage.getItem("zena_custom_prompt") || "";
    }
    return "";
  }, []);

  // 더하기/대체하기 모드 상태 (외부 prop 리셋 간섭 차단, localStorage 직접 연동)
  const [localPromptMode, setLocalPromptMode] = React.useState<"append" | "replace">(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("zena_custom_prompt_mode");
      if (saved === "append" || saved === "replace") return saved;
    }
    return customPromptMode || "append";
  });

  const handleToggleMode = React.useCallback((mode: "append" | "replace") => {
    setLocalPromptMode(mode);
    if (typeof window !== "undefined") {
      localStorage.setItem("zena_custom_prompt_mode", mode);
    }
    onChangeCustomPromptMode?.(mode);
  }, [onChangeCustomPromptMode]);

  // 설정창이 열려 있는 동안은 Electron 창 전체의 WebkitAppRegion을 no-drag로 해제하여 텍스트박스 포커스 및 타이핑 100% 보장
  React.useEffect(() => {
    const appContainer = document.getElementById("zena-app-container") || (document.querySelector(".font-M_PLUS_2") as HTMLElement | null);
    if (appContainer) {
      const prevRegion = (appContainer.style as any).WebkitAppRegion;
      const prevUserSelect = appContainer.style.userSelect;
      (appContainer.style as any).WebkitAppRegion = "no-drag";
      appContainer.style.userSelect = "auto";

      return () => {
        (appContainer.style as any).WebkitAppRegion = prevRegion || "drag";
        appContainer.style.userSelect = prevUserSelect || "none";
      };
    }
  }, []);

  const handleUnloadAll = async () => {
    setIsUnloading(true);
    setUnloadStatus("VRAM 비우는 중...");
    try {
      const res = await fetch("/api/models/unload", { method: "POST" });
      const data = await res.json();
      if (res.ok) {
        setUnloadStatus("🧹 VRAM 언로드 완료 (메모리 확보됨)");
      } else {
        setUnloadStatus(`⚠️ ${data.message || "언로드 실패"}`);
      }
    } catch (err: any) {
      setUnloadStatus("⚠️ 언로드 요청 중 오류 발생");
    } finally {
      setIsUnloading(false);
      setTimeout(() => setUnloadStatus(null), 4000);
    }
  };

  const handleMouseEnterVrm = (e: React.MouseEvent, model: { name: string; url: string; size: number; thumbnailUrl?: string }) => {
    setHoveredVrm(model);
    setHoverPos({ x: e.clientX, y: e.clientY });
  };

  const handleMouseMoveVrm = (e: React.MouseEvent) => {
    setHoverPos({ x: e.clientX, y: e.clientY });
  };

  const handleMouseLeaveVrm = () => {
    setHoveredVrm(null);
  };

  const fetchModelList = React.useCallback(async () => {
    setIsLoadingModels(true);
    try {
      const res = await fetch("/api/models");
      if (res.ok) {
        const data = await res.json();
        const list = data.models || [];
        setModelList(list);
        if (list.length > 0 && !selectedModel) {
          onChangeSelectedModel(list[0].id);
        }
      }
    } catch (e) {
      console.error("모델 목록 로드 실패:", e);
    } finally {
      setIsLoadingModels(false);
    }
  }, []);

  const fetchVrmList = React.useCallback(async () => {
    setIsLoadingVrms(true);
    try {
      const res = await fetch("/api/vrms");
      if (res.ok) {
        const data = await res.json();
        setVrmList(data.models || []);
      }
    } catch (e) {
      console.error("VRM 목록 로드 실패:", e);
    } finally {
      setIsLoadingVrms(false);
    }
  }, []);

  React.useEffect(() => {
    fetchVrmList();
    fetchModelList();
  }, [fetchVrmList, fetchModelList]);

  return (
    <div className="fixed inset-0 z-50 w-full h-full bg-white/95 backdrop-blur select-text" style={{ WebkitAppRegion: 'no-drag', userSelect: 'text' }}>
      {/* 마우스 호버 시 화면 어디서든 잘림 없이 선명하게 뜨는 2D 고화질 미리보기 팝오버 */}
      {hoveredVrm && (
        <div 
          className={`fixed pointer-events-none z-[100] transform -translate-x-1/2 ${
            hoverPos.y < 240 ? "translate-y-4" : "-translate-y-[calc(100%+16px)]"
          } bg-[#1E1E24]/95 backdrop-blur-md p-12 rounded-16 shadow-2xl border border-white/20 flex flex-col items-center min-w-[170px] select-none`}
          style={{ 
            left: typeof window !== "undefined" ? Math.max(100, Math.min(window.innerWidth - 100, hoverPos.x)) : hoverPos.x, 
            top: hoverPos.y 
          }}
        >
          <div className="w-[150px] h-[150px] rounded-12 overflow-hidden bg-black/50 flex items-center justify-center border border-white/10 shadow-inner">
            <img
              src={hoveredVrm.thumbnailUrl || `/api/vrms/thumbnail?name=${encodeURIComponent(hoveredVrm.name)}`}
              alt="VRM Thumbnail"
              className="w-full h-full object-contain"
            />
          </div>
          <div className="mt-8 text-white/80 typography-12 font-medium text-center">
            {(hoveredVrm.size / (1024 * 1024)).toFixed(1)} MB
          </div>
          {/* 말풍선 꼬리 */}
          {hoverPos.y >= 240 ? (
            <div className="absolute top-full left-1/2 -translate-x-1/2 -mt-[1px] border-solid border-t-[#1E1E24]/95 border-t-8 border-x-transparent border-x-8 border-b-0 w-0 h-0" />
          ) : (
            <div className="absolute bottom-full left-1/2 -translate-x-1/2 -mb-[1px] border-solid border-b-[#1E1E24]/95 border-b-8 border-x-transparent border-x-8 border-t-0 w-0 h-0" />
          )}
        </div>
      )}

      <div className="absolute m-24">
        <IconButton
          iconName="24/Close"
          isProcessing={false}
          onClick={onClickClose}
        ></IconButton>
      </div>
      <div className="max-h-full overflow-auto select-text" style={{ WebkitAppRegion: 'no-drag', userSelect: 'text' }}>
        <div className="text-text1 max-w-3xl mx-auto px-24 py-64 ">
          <div className="my-24 typography-32 font-bold">설정</div>

          {/* 모델 변경 */}
          <div className="my-40">
            <div className="my-16 typography-20 font-bold">
              모델 변경
            </div>

            <select
              value={selectedModel}
              onChange={async (e) => {
                const val = e.target.value;
                if (val === "__UNLOAD_VRAM__") {
                  await handleUnloadAll();
                  return;
                }
                onChangeSelectedModel(val);
                onClickClose();
              }}
              className="w-full px-16 py-10 bg-surface1 hover:bg-surface1-hover border border-primary/30 rounded-8 font-bold typography-16 text-text1 cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary"
            >
              {modelList.length > 0 ? (
                modelList.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))
              ) : (
                <option value={selectedModel}>로딩 중...</option>
              )}
              <option disabled>──────────</option>
              <option value="__UNLOAD_VRAM__">
                🧹 VRAM 비우기 (모델 언로드)
              </option>
            </select>

            {unloadStatus && (
              <div className="mt-8 text-13 font-bold text-primary animate-fade-in">
                {unloadStatus}
              </div>
            )}
          </div>

          {/* 2D / 3D 전환 토글 */}
          <div className="my-40 flex items-center justify-between">
            <span className="typography-20 font-bold text-text1">모드</span>
            <div 
              className="w-[190px] h-[44px] flex items-center p-4 bg-surface1 rounded-12 border border-black/10 select-none shadow-inner"
              style={{ gap: '4px' }}
            >
              <button
                type="button"
                onClick={() => {
                  if (!is2dMode) onToggle2dMode?.();
                }}
                className={`flex-1 h-full flex items-center justify-center font-bold typography-15 rounded-8 transition-all cursor-pointer ${
                  is2dMode 
                    ? "bg-[#FF617F] text-white shadow-md" 
                    : "text-text2 hover:text-text1 hover:bg-black/5"
                }`}
              >
                2D
              </button>
              <button
                type="button"
                onClick={() => {
                  if (is2dMode) onToggle2dMode?.();
                }}
                className={`flex-1 h-full flex items-center justify-center font-bold typography-15 rounded-8 transition-all cursor-pointer ${
                  !is2dMode 
                    ? "bg-[#FF617F] text-white shadow-md" 
                    : "text-text2 hover:text-text1 hover:bg-black/5"
                }`}
              >
                3D
              </button>
            </div>
          </div>

          {/* 캐릭터 성격 및 말투 (Speech Style) */}
          <div className="my-40">
            <div className="my-16 typography-20 font-bold text-text1">
              성격 및 말투 모드
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-12 select-none">
              {SPEECH_STYLE_OPTIONS.map((opt) => {
                const isSelected = (speechStyle || "cute") === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => onChangeSpeechStyle?.(opt.key)}
                    className={`p-16 rounded-12 border text-left transition-all cursor-pointer flex flex-col justify-between ${
                      isSelected
                        ? "bg-[#FF617F]/10 border-[#FF617F] shadow-sm ring-2 ring-[#FF617F]/30"
                        : "bg-surface1 hover:bg-surface1-hover border-black/10 hover:border-black/20"
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between mb-8">
                        <span className={`font-bold typography-16 ${isSelected ? "text-[#FF617F]" : "text-text1"}`}>
                          {opt.label}
                        </span>
                        <span className={`text-11 px-6 py-2 rounded-full font-bold ${
                          isSelected ? "bg-[#FF617F] text-white" : "bg-black/10 text-text2"
                        }`}>
                          {opt.badge}
                        </span>
                      </div>
                      <p className="text-13 text-text2 leading-snug">
                        {opt.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 사용자 지정 프롬프트 (대화창 글자 색상 위쪽) */}
          <div className="my-40">
            <div className="flex items-center justify-between mb-8">
              <div className="my-16 typography-20 font-bold text-text1">
                사용자 지정 프롬프트
              </div>
              {/* 모드 토글: 더하기 (기존 앞단 합성) vs 대체하기 (기본 프롬프트 무시하고 사용자 지정만 사용) */}
              <div 
                className="w-[190px] h-[44px] flex items-center p-4 bg-surface1 rounded-12 border border-black/10 select-none shadow-inner"
                style={{ gap: '4px', WebkitAppRegion: 'no-drag' }}
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    handleToggleMode("append");
                  }}
                  className={`flex-1 h-full flex items-center justify-center font-bold typography-15 rounded-8 transition-all cursor-pointer ${
                    localPromptMode === "append"
                      ? "bg-[#FF617F] text-white shadow-md"
                      : "text-text2 hover:text-text1 hover:bg-black/5"
                  }`}
                  title="기존 시스템 프롬프트 앞쪽에 우선 합성하여 전송"
                >
                  더하기
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    handleToggleMode("replace");
                  }}
                  className={`flex-1 h-full flex items-center justify-center font-bold typography-15 rounded-8 transition-all cursor-pointer ${
                    localPromptMode === "replace"
                      ? "bg-[#FF617F] text-white shadow-md"
                      : "text-text2 hover:text-text1 hover:bg-black/5"
                  }`}
                  title="기본 시스템 프롬프트를 무시하고 사용자 프롬프트만 단독 전송"
                >
                  대체하기
                </button>
              </div>
            </div>
            <textarea
              id="custom-prompt-textarea"
              defaultValue={initialCustomPrompt}
              onChange={(e) => {
                const val = e.target.value;
                if (typeof window !== "undefined") {
                  localStorage.setItem("zena_custom_prompt", val);
                }
                onChangeCustomPrompt?.(val);
              }}
              onBlur={(e) => {
                const val = e.target.value;
                if (typeof window !== "undefined") {
                  localStorage.setItem("zena_custom_prompt", val);
                }
                onChangeCustomPrompt?.(val);
              }}
              placeholder={
                localPromptMode === "replace"
                  ? "기본 시스템 프롬프트를 무시하고 단독으로 적용할 지침을 입력하세요."
                  : "기존 프롬프트보다 앞쪽에 우선 적용할 지침을 입력하세요."
              }
              className="px-16 py-12 bg-white hover:bg-white focus:bg-white h-110 rounded-8 w-full border border-black/15 focus:border-primary focus:outline-none transition-all text-[#111111] typography-13 resize-y select-text cursor-text shadow-sm"
              style={{ WebkitAppRegion: 'no-drag', userSelect: 'text', pointerEvents: 'auto' }}
            ></textarea>
          </div>

          <div className="my-40">
            <div className="my-16 typography-20 font-bold">
              대화창 글자 색상
            </div>
            <div className="flex items-center gap-16">
              <input
                type="color"
                value={chatTextColor}
                onChange={(e) => onChangeChatTextColor(e.target.value)}
                className="w-48 h-48 cursor-pointer rounded-8 border-none bg-transparent"
              />
              <span className="typography-16 font-bold">{chatTextColor}</span>
              <TextButton onClick={() => onChangeChatTextColor("#000000")}>
                초기화
              </TextButton>
            </div>
          </div>
          <div className="my-40">
            <div className="my-16 typography-20 font-bold">
              텍스트 출력 속도
            </div>
            <div className="flex flex-col gap-8">
              <div className="flex justify-between items-center">
                <span className="typography-16">
                  {textSpeed === 0 ? "최대 속도 (스트리밍)" : `${textSpeed}ms`}
                </span>
                <TextButton onClick={() => onChangeTextSpeed(80)}>
                  초기화
                </TextButton>
              </div>
              <input
                type="range"
                min={0}
                max={200}
                step={1}
                value={textSpeed}
                className="input-range"
                onChange={(e) => onChangeTextSpeed(Number(e.target.value))}
              />
              <div className="typography-14 text-text2">
                0으로 설정하면 타이핑 효과 없이 즉시 출력됩니다.
              </div>
            </div>
          </div>
          <div className="my-40">
            <div className="my-16 typography-20 font-bold">
              대화창 투명도
            </div>
            {(() => {
              const chatTransparency = Math.round((1 - chatBoxOpacity) * 100);
              return (
                <div className="flex flex-col gap-8">
                  <div className="flex justify-between items-center mb-4">
                    <span className="typography-16 font-medium">
                      {chatTransparency === 0
                        ? "투명도: 0% (불투명)"
                        : chatTransparency === 100
                        ? "투명도: 100% (완전 투명)"
                        : `투명도: ${chatTransparency}%`}
                    </span>
                    <TextButton onClick={() => onChangeChatBoxOpacity(1.0)}>
                      0%로 초기화
                    </TextButton>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={chatTransparency}
                    className="input-range my-4"
                    onChange={(e) => {
                      const trans = Number(e.target.value);
                      const newOpacity = Number(((100 - trans) / 100).toFixed(2));
                      onChangeChatBoxOpacity(newOpacity);
                    }}
                  />
                  <div className="typography-14 text-text2">
                    대화창(자막 말풍선)의 투명도를 0%(불투명) ~ 100%(완전 투명)까지 조절할 수 있습니다.
                  </div>
                </div>
              );
            })()}
          </div>
          <div className="my-40">
            <div className="my-16 typography-20 font-bold">
              대화창 꺼짐
            </div>
            <div className="flex flex-col gap-8">
              <div className="flex justify-between items-center">
                <span className="typography-16">
                  {chatFadeTimeout === 0 ? "꺼지지 않음 (상시 유지)" : `${chatFadeTimeout}초`}
                </span>
                <TextButton onClick={() => onChangeChatFadeTimeout?.(5)}>
                  5초로 초기화
                </TextButton>
              </div>
              <input
                type="range"
                min={0}
                max={30}
                step={1}
                value={chatFadeTimeout}
                className="input-range"
                onChange={(e) => onChangeChatFadeTimeout?.(Number(e.target.value))}
              />
              <div className="typography-14 text-text2">
                대화 종료 후 대화창이 꺼지는 시간을 0 ~ 30초까지 조절할 수 있습니다. 0으로 설정하면 꺼지지 않고 유지됩니다.
              </div>
            </div>
          </div>

          {/* 혼잣말 (자율 스몰톡) 모드 및 주기 토글 */}
          <div className="my-40">
            <div className="my-16 typography-20 font-bold">
              혼잣말 (자율 스몰톡)
            </div>
            <div className="p-16 rounded-12 border border-black/10 bg-surface1 flex flex-col gap-16">
              {/* 혼잣말 온/오프 토글 */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-12">
                <div>
                  <div className="font-bold typography-16 text-text1 mb-4 flex items-center gap-8">
                    <span>혼잣말 자율 발화</span>
                    <span className={`text-xs px-8 py-2 rounded-full font-bold ${
                      smalltalkEnabled ? "bg-[#FF617F]/15 text-[#FF617F]" : "bg-black/10 text-text2"
                    }`}>
                      {smalltalkEnabled ? "ON" : "OFF"}
                    </span>
                  </div>
                  <div className="typography-14 text-text2">
                    대화가 없을 때 제나가 혼잣말이나 상태를 자율적으로 중얼거립니다 (5초 노출 후 자동 숨김).
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onChangeSmalltalkEnabled?.(!smalltalkEnabled)}
                  className={`px-16 py-8 rounded-8 font-bold typography-14 transition-all cursor-pointer shrink-0 ${
                    smalltalkEnabled
                      ? "bg-[#FF617F] text-white shadow-md shadow-[#FF617F]/30"
                      : "bg-black/5 hover:bg-black/10 text-text1 border border-black/10"
                  }`}
                >
                  {smalltalkEnabled ? "혼잣말 켜짐 (ON)" : "혼잣말 꺼짐 (OFF)"}
                </button>
              </div>

              {/* 혼잣말 주기 (빈도: 자주 / 드물게) 토글 */}
              <div className={`flex flex-col md:flex-row md:items-center justify-between gap-12 pt-12 border-t border-black/5 transition-opacity ${
                smalltalkEnabled ? "opacity-100" : "opacity-40 pointer-events-none"
              }`}>
                <div>
                  <div className="font-bold typography-15 text-text1 mb-4">
                    발화 빈도 (주기)
                  </div>
                  <div className="typography-13 text-text2">
                    {smalltalkInterval === "frequent"
                      ? "자주 (약 20초 ~ 35초 주기 발화)"
                      : "드물게 (약 1분 ~ 2분 주기 발화)"}
                  </div>
                </div>
                <div className="flex items-center gap-8 shrink-0">
                  <button
                    type="button"
                    onClick={() => onChangeSmalltalkInterval?.("frequent")}
                    className={`px-14 py-8 rounded-8 font-bold typography-13 transition-all cursor-pointer ${
                      smalltalkInterval === "frequent"
                        ? "bg-[#FF617F] text-white shadow-sm shadow-[#FF617F]/30"
                        : "bg-black/5 hover:bg-black/10 text-text2 border border-black/10"
                    }`}
                  >
                    자주 (20~35초)
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeSmalltalkInterval?.("rare")}
                    className={`px-14 py-8 rounded-8 font-bold typography-13 transition-all cursor-pointer ${
                      smalltalkInterval === "rare"
                        ? "bg-[#FF617F] text-white shadow-sm shadow-[#FF617F]/30"
                        : "bg-black/5 hover:bg-black/10 text-text2 border border-black/10"
                    }`}
                  >
                    드물게 (1~2분)
                  </button>
                </div>
              </div>
            </div>
          </div>
          <div className="my-40">
            <div className="my-16 typography-20 font-bold">
              캐릭터 모델
            </div>

            {/* 보관함 VRM 목록 카드 그리드 */}
            <div className="mt-16 flex flex-col gap-8">
              {isLoadingVrms ? (
                <div className="typography-14 text-text2 py-8">목록을 불러오는 중...</div>
              ) : vrmList.length === 0 ? (
                <div className="typography-14 text-text2 py-8">보관 폴더에 .vrm 파일이 없습니다. &apos;VRM 보관 폴더 열기&apos;를 눌러 파일을 넣어보세요.</div>
              ) : (
                <div className="flex flex-wrap gap-12">
                  {vrmList.map((model) => (
                    <div 
                      key={model.name} 
                      className="p-8 bg-surface1 hover:bg-surface1-hover rounded-12 border border-black/5 flex items-center gap-[56px] transition-all hover:shadow-sm"
                    >
                      <div 
                        className="cursor-pointer select-none"
                        onMouseEnter={(e) => handleMouseEnterVrm(e, model)}
                        onMouseMove={handleMouseMoveVrm}
                        onMouseLeave={handleMouseLeaveVrm}
                      >
                        {/* 2D 미니 썸네일 */}
                        <div className="w-[52px] h-[52px] min-w-[52px] rounded-10 overflow-hidden bg-black/10 border border-black/10 flex items-center justify-center shrink-0 shadow-inner">
                          <img
                            src={model.thumbnailUrl || `/api/vrms/thumbnail?name=${encodeURIComponent(model.name)}`}
                            alt="VRM Thumbnail"
                            className="w-full h-full object-cover"
                            onError={(e) => {
                              (e.target as HTMLElement).style.display = "none";
                            }}
                          />
                        </div>
                      </div>

                      {onSelectVrmModel && (
                        <TextButton 
                          onClick={() => onSelectVrmModel(model.url)}
                          className="shrink-0 bg-[#FF617F] text-white hover:bg-[#FF4A6E] h-[52px] py-0 px-20 rounded-10 font-bold typography-15 flex items-center justify-center"
                        >
                          교체
                        </TextButton>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
          <div className="my-40">
            <div className="my-16 typography-20 font-bold">
              아바타
            </div>
            
            {/* 크기(줌) 조절 슬라이더 */}
            <div className="flex flex-col gap-8 my-16">
              <div className="flex justify-between items-center">
                <span className="typography-16">
                  크기: {Math.round(avatarZoom * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.5}
                max={2.5}
                step={0.05}
                value={avatarZoom}
                className="input-range"
                onChange={(e) => onChangeAvatarZoom(Number(e.target.value))}
              />
              <div className="typography-14 text-text2">
                슬라이더로 아바타의 크기를 50% ~ 250%까지 조절할 수 있습니다.
              </div>
            </div>

            {/* 캐릭터 투명도 조절 슬라이더 */}
            <div className="flex flex-col gap-8 my-16">
              <div className="flex justify-between items-center">
                <span className="typography-16">
                  캐릭터 불투명도: {Math.round(avatarOpacity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.1}
                max={1.0}
                step={0.05}
                value={avatarOpacity}
                className="input-range"
                onChange={(e) => onChangeAvatarOpacity(Number(e.target.value))}
              />
              <div className="typography-14 text-text2">
                3D 캐릭터의 투명도를 10% ~ 100%까지 조절할 수 있습니다.
              </div>
            </div>
          </div>

          {/* 구도 */}
          <div className="my-40">
            <div className="my-8">
              <div className="my-16 typography-20 font-bold">
                구도
              </div>
              <div className="flex gap-8">
                <TextButton onClick={() => onClickCompositionMode?.()}>
                  구도 설정하기
                </TextButton>
                {onClickResetCamera && (
                  <TextButton onClick={onClickResetCamera}>
                    구도 초기화
                  </TextButton>
                )}
              </div>
            </div>
            <div className="typography-14 text-text2">
              클릭하면 설정창이닫히고 메인 화면에서 아바타를 직접 마우스로 조작(이동, 회전, 줌)할 수 있습니다.
            </div>
          </div>
          <div className="my-40">
            <div className="my-16 typography-20 font-bold">목소리</div>

            {/* 톤 (Pitch) 슬라이더 */}
            <div className="my-24">
              <div className="flex justify-between font-bold typography-14 mb-8">
                <span>목소리 톤 (Pitch - 높낮이)</span>
                <span className="text-[#FF617F] font-mono">
                  {voicePitch > 0 ? `+${voicePitch}%` : `${voicePitch}%`}
                </span>
              </div>
              <input
                type="range"
                min={-50}
                max={50}
                step={2}
                value={voicePitch}
                className="mt-8 mb-8 input-range w-full"
                onChange={(e) => onChangeVoicePitch(Number(e.target.value))}
              />
              <div className="flex justify-between text-xs text-text2">
                <span>낮은 목소리 (-50%)</span>
                <span>기본 (0%)</span>
                <span>높은 목소리 (+50%)</span>
              </div>
            </div>

            {/* 속도 (Rate) 슬라이더 */}
            <div className="my-24">
              <div className="flex justify-between font-bold typography-14 mb-8">
                <span>말하기 속도 (Rate - 빠르기)</span>
                <span className="text-[#FF617F] font-mono">
                  {voiceRate > 0 ? `+${voiceRate}%` : `${voiceRate}%`}
                </span>
              </div>
              <input
                type="range"
                min={-50}
                max={50}
                step={2}
                value={voiceRate}
                className="mt-8 mb-8 input-range w-full"
                onChange={(e) => onChangeVoiceRate(Number(e.target.value))}
              />
              <div className="flex justify-between text-xs text-text2">
                <span>느리게 (-50%)</span>
                <span>보통 (0%)</span>
                <span>빠르게 (+50%)</span>
              </div>
            </div>

            {/* 음성 출력 볼륨 (Volume) 슬라이더 */}
            <div className="my-24">
              <div className="flex justify-between font-bold typography-14 mb-8">
                <span>음성 볼륨 (TTS Volume - 크기)</span>
                <span className="text-[#FF617F] font-mono">
                  {ttsVolume}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={ttsVolume}
                className="mt-8 mb-8 input-range w-full"
                onChange={(e) => onChangeTtsVolume?.(Number(e.target.value))}
              />
              <div className="flex justify-between text-xs text-text2">
                <span>음소거 (0%)</span>
                <span>속삭임 (30%)</span>
                <span>편안함 (50%)</span>
                <span>권장 (70%)</span>
                <span>최대 (100%)</span>
              </div>
            </div>
          </div>

          {/* 기본 시스템 프롬프트 (수정 불가, 맨 아래 배치) */}
          <div className="my-40">
            <div className="my-16 typography-20 font-bold text-text1">
              기본 시스템 프롬프트
            </div>
            <textarea
              id="system-prompt-textarea"
              value={systemPrompt}
              readOnly
              className="px-16 py-8 bg-surface1/60 h-100 rounded-8 w-full border border-black/10 text-text2 typography-12 resize-y select-text focus:outline-none cursor-default"
              style={{ WebkitAppRegion: 'no-drag', userSelect: 'text' }}
            ></textarea>
          </div>
        </div>
      </div>
    </div>
  );
};
