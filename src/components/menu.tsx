import { SpeechStyle } from "@/features/speechStyle";
import { IconButton } from "./iconButton";
import { Message } from "@/features/messages/messages";
import { KoeiroParam } from "@/features/constants/koeiroParam";
import { ChatLog } from "./chatLog";
import React, { useCallback, useContext, useEffect, useRef, useState } from "react";
import { Settings } from "./settings";
import { ViewerContext } from "@/features/vrmViewer/viewerContext";
import { VrmDb } from "@/utils/vrmDb";
import { buildUrl } from "@/utils/buildUrl";

type Props = {
  openAiKey: string;
  systemPrompt: string;
  chatLog: Message[];
  koeiroParam: KoeiroParam;
  assistantMessage: string;
  koeiromapKey: string;
  chatTextColor: string;
  textSpeed: number;
  onChangeSystemPrompt: (systemPrompt: string) => void;
  onChangeAiKey: (key: string) => void;
  onChangeChatLog: (index: number, text: string) => void;
  onChangeKoeiromapParam: (param: KoeiroParam) => void;
  handleClickResetChatLog: () => void;
  handleClickResetSystemPrompt: () => void;
  onChangeKoeiromapKey: (key: string) => void;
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
  onSaveAndNewChat: () => Promise<void>;
  onLoadSession: (messages: Message[], sessionId?: string) => void;
  onSaveCameraState?: () => void;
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
  smalltalkInterval?: "frequent" | "normal" | "rare";
  onChangeSmalltalkInterval?: (interval: "frequent" | "normal" | "rare") => void;
};
export const Menu = ({
  openAiKey,
  systemPrompt,
  chatLog,
  koeiroParam,
  assistantMessage,
  koeiromapKey,
  chatTextColor,
  textSpeed,
  selectedModel,
  onChangeSelectedModel,
  onChangeSystemPrompt,
  onChangeAiKey,
  onChangeChatLog,
  onChangeKoeiromapParam,
  handleClickResetChatLog,
  handleClickResetSystemPrompt,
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
  onSaveAndNewChat,
  onLoadSession,
  onSaveCameraState,
  is2dMode,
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
  const [showSettings, setShowSettings] = useState(false);
  const [showChatLog, setShowChatLog] = useState(false);
  const [showCompositionHelp, setShowCompositionHelp] = useState(false);
  const { viewer } = useContext(ViewerContext);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onOpenSettings = () => setShowSettings(true);
    const onToggleChatLog = () => setShowChatLog((prev) => !prev);
    window.addEventListener("zena:open-settings", onOpenSettings);
    window.addEventListener("zena:toggle-chatlog", onToggleChatLog);
    return () => {
      window.removeEventListener("zena:open-settings", onOpenSettings);
      window.removeEventListener("zena:toggle-chatlog", onToggleChatLog);
    };
  }, []);

  // 구도 설정 모드 진입: 설정창 닫기 → 조작 잠금 해제 → 도움말 표시
  const handleEnterCompositionMode = useCallback(() => {
    setShowSettings(false);
    // 조작이 잠겨있으면 해제
    if (isControlsLocked) {
      onToggleControlsLocked();
    }
    setShowCompositionHelp(true);
  }, [isControlsLocked, onToggleControlsLocked]);

  // 구도 설정 완료: 카메라 상태 저장 → 조작 잠금 → 도움말 닫기
  const handleFinishCompositionMode = useCallback(() => {
    onSaveCameraState?.();
    setShowCompositionHelp(false);
    if (!isControlsLocked) {
      onToggleControlsLocked();
    }
  }, [isControlsLocked, onToggleControlsLocked, onSaveCameraState]);

  const handleChangeSystemPrompt = useCallback(
    (event: React.ChangeEvent<HTMLTextAreaElement>) => {
      onChangeSystemPrompt(event.target.value);
    },
    [onChangeSystemPrompt]
  );

  const handleAiKeyChange = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      onChangeAiKey(event.target.value);
    },
    [onChangeAiKey]
  );

  const handleChangeKoeiromapKey = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      onChangeKoeiromapKey(event.target.value);
    },
    [onChangeKoeiromapKey]
  );

  const handleChangeKoeiroParam = useCallback(
    (x: number, y: number) => {
      onChangeKoeiromapParam({
        speakerX: x,
        speakerY: y,
      });
    },
    [onChangeKoeiromapParam]
  );

  const handleClickOpenVrmFile = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleChangeVrmFile = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const files = event.target.files;
      if (!files) return;

      const file = files[0];
      if (!file) return;

      const file_type = file.name.split(".").pop();

      if (file_type === "vrm") {
        const blob = new Blob([file], { type: "application/octet-stream" });
        
        try {
          await VrmDb.saveVrm(blob);
        } catch (e) {
          console.error("VRM 저장 실패:", e);
        }
        
        const url = window.URL.createObjectURL(blob);
        viewer.loadVrm(url);
      }

      event.target.value = "";
    },
    [viewer]
  );

  const handleResetVrm = useCallback(async () => {
    try {
      await VrmDb.deleteVrm();
      console.log("[Menu] 저장된 VRM 삭제 완료, 커스텀 모델 로드");
      viewer.loadVrm(buildUrl("/custom.vrm"));
    } catch (e) {
      console.error("[Menu] VRM 초기화 실패:", e);
    }
  }, [viewer]);

  const handleSelectVrmModel = useCallback(
    async (modelUrl: string) => {
      try {
        const fullUrl = buildUrl(modelUrl);
        const res = await fetch(fullUrl);
        const blob = await res.blob();
        await VrmDb.saveVrm(blob);
        const url = window.URL.createObjectURL(blob);
        viewer.loadVrm(url);
      } catch (e) {
        console.error("VRM 보관 모델 로드 실패:", e);
      }
    },
    [viewer]
  );

  const handleOpenVrmFolder = useCallback(async () => {
    try {
      await fetch("/api/vrms/open-folder", { method: "POST" });
    } catch (e) {
      console.error("VRM 폴더 열기 실패:", e);
    }
  }, []);

  return (
    <>
      {showChatLog && (
        <ChatLog 
          messages={chatLog} 
          onSaveAndNewChat={onSaveAndNewChat}
          onLoadSession={(msgs, sessionId) => {
            onLoadSession(msgs, sessionId);
            setShowChatLog(false);
          }}
          onClose={() => setShowChatLog(false)}
        />
      )}
      {showSettings && (
        <Settings
          openAiKey={openAiKey}
          systemPrompt={systemPrompt}
          koeiroParam={koeiroParam}
          koeiromapKey={koeiromapKey}
          chatTextColor={chatTextColor}
          textSpeed={textSpeed}
          onClickClose={() => setShowSettings(false)}
          onChangeAiKey={handleAiKeyChange}
          onChangeSystemPrompt={handleChangeSystemPrompt}
          onChangeKoeiroParam={handleChangeKoeiroParam}
          onClickOpenVrmFile={handleClickOpenVrmFile}
          onClickResetVrm={handleResetVrm}
          onClickResetSystemPrompt={handleClickResetSystemPrompt}
          onChangeKoeiromapKey={handleChangeKoeiromapKey}
          onChangeChatTextColor={onChangeChatTextColor}
          onChangeTextSpeed={onChangeTextSpeed}
          avatarZoom={avatarZoom}
          onChangeAvatarZoom={onChangeAvatarZoom}
          isControlsLocked={isControlsLocked}
          onToggleControlsLocked={onToggleControlsLocked}
          onClickResetCamera={onClickResetCamera}
          voicePitch={voicePitch}
          onChangeVoicePitch={onChangeVoicePitch}
          voiceRate={voiceRate}
          onChangeVoiceRate={onChangeVoiceRate}
          avatarOpacity={avatarOpacity}
          onChangeAvatarOpacity={onChangeAvatarOpacity}
          chatBoxOpacity={chatBoxOpacity}
          onChangeChatBoxOpacity={onChangeChatBoxOpacity}
          chatFadeTimeout={chatFadeTimeout}
          onChangeChatFadeTimeout={onChangeChatFadeTimeout}
          selectedModel={selectedModel}
          onChangeSelectedModel={onChangeSelectedModel}
          onClickCompositionMode={handleEnterCompositionMode}
          onSelectVrmModel={handleSelectVrmModel}
          onClickOpenVrmFolder={handleOpenVrmFolder}
          is2dMode={is2dMode}
          onToggle2dMode={onToggle2dMode}
          customPrompt={customPrompt}
          onChangeCustomPrompt={onChangeCustomPrompt}
          onClickResetCustomPrompt={onClickResetCustomPrompt}
          customPromptMode={customPromptMode}
          onChangeCustomPromptMode={onChangeCustomPromptMode}
          speechStyle={speechStyle}
          onChangeSpeechStyle={onChangeSpeechStyle}
          isZeroTwoActive={isZeroTwoActive}
          onToggleZeroTwo={onToggleZeroTwo}
          onTriggerZeroTwo={onTriggerZeroTwo}
          ttsVolume={ttsVolume}
          onChangeTtsVolume={onChangeTtsVolume}
          smalltalkEnabled={smalltalkEnabled}
          onChangeSmalltalkEnabled={onChangeSmalltalkEnabled}
          smalltalkInterval={smalltalkInterval}
          onChangeSmalltalkInterval={onChangeSmalltalkInterval}
        />
      )}
      <input
        type="file"
        className="hidden"
        accept=".vrm"
        ref={fileInputRef}
        onChange={handleChangeVrmFile}
      />

      {/* 구도 설정 도움말 오버레이 */}
      {showCompositionHelp && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center pb-32 pointer-events-none"
          style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
        >
          <div className="pointer-events-auto bg-black/80 backdrop-blur-md border border-white/20 rounded-20 px-28 py-20 max-w-[360px] w-full shadow-2xl flex flex-col gap-12">
            {/* 헤더 */}
            <div className="flex items-center gap-10">
              <span className="text-2xl">🎮</span>
              <span className="text-white font-bold typography-16">구도 설정 모드</span>
            </div>

            {/* 조작 안내 */}
            <div className="flex flex-col gap-8">
              <div className="flex items-center gap-10 text-white/80 typography-13">
                <span className="text-lg">🖱️</span>
                <span><b className="text-white">마우스 휠</b> — 아바타 확대 / 축소</span>
              </div>
              <div className="flex items-center gap-10 text-white/80 typography-13">
                <span className="text-lg">↔️</span>
                <span><b className="text-white">좌클릭 드래그</b> — 카메라 회전</span>
              </div>
              <div className="flex items-center gap-10 text-white/80 typography-13">
                <span className="text-lg">✋</span>
                <span><b className="text-white">우클릭 드래그</b> — 카메라 이동</span>
              </div>
            </div>

            <div className="h-px bg-white/10" />

            {/* 완료 버튼 */}
            <button
              onClick={handleFinishCompositionMode}
              className="w-full py-10 bg-gradient-to-r from-[#FF617F] to-[#FF8C61] text-white font-bold typography-15 rounded-12 hover:opacity-90 active:scale-95 transition-all duration-150 shadow-md"
            >
              ✅ 완료 (구도 고정)
            </button>
          </div>
        </div>
      )}
    </>
  );
};
