import { IconButton } from "./iconButton";
import { Message } from "@/features/messages/messages";
import { KoeiroParam } from "@/features/constants/koeiroParam";
import { ChatLog } from "./chatLog";
import React, { useCallback, useContext, useRef, useState } from "react";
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
  selectedModel: string;
  onChangeSelectedModel: (model: string) => void;
  onSaveAndNewChat: () => Promise<void>;
  onLoadSession: (messages: Message[]) => void;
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
  onSaveAndNewChat,
  onLoadSession,
}: Props) => {
  const [showSettings, setShowSettings] = useState(false);
  const [showChatLog, setShowChatLog] = useState(false);
  const { viewer } = useContext(ViewerContext);
  const fileInputRef = useRef<HTMLInputElement>(null);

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
      <div className="absolute z-10 top-0 left-0 right-0 m-24 flex justify-center items-center gap-8" style={{ WebkitAppRegion: 'no-drag' }}>
        <IconButton
          iconName="24/Menu"
          label="설정"
          isProcessing={false}
          onClick={() => setShowSettings(true)}
          className="bg-black/10 backdrop-blur-sm opacity-20 hover:opacity-100 transition-all duration-300 border border-white/10 mr-0"
        />

        <IconButton
          iconName="24/ViewGrid2Columns"
          label="워크스페이스"
          isProcessing={false}
          onClick={(e) => {
            e.stopPropagation();
            if (typeof window !== "undefined") {
              const api = (window as any).electronAPI;
              if (api && typeof api.openWorkspace === "function") {
                api.openWorkspace();
              } else {
                window.open('/chat', '_blank');
              }
            }
          }}
          className="bg-black/10 backdrop-blur-sm opacity-20 hover:opacity-100 transition-all duration-300 border border-white/10 mr-0"
          title="고성능 에이전트 워크스페이스 열기"
        />

        {showChatLog ? (
          <IconButton
            iconName="24/CommentOutline"
            label="기록"
            isProcessing={false}
            onClick={() => setShowChatLog(false)}
            className="bg-black/10 backdrop-blur-sm opacity-20 hover:opacity-100 transition-all duration-300 border border-white/10 mr-0"
          />
        ) : (
          <IconButton
            iconName="24/CommentFill"
            label="기록"
            isProcessing={false}
            onClick={() => setShowChatLog(true)}
            className="bg-black/10 backdrop-blur-sm opacity-20 hover:opacity-100 transition-all duration-300 border border-white/10 mr-0"
          />
        )}
      </div>

      {showChatLog && (
        <ChatLog 
          messages={chatLog} 
          onSaveAndNewChat={onSaveAndNewChat}
          onLoadSession={(msgs) => {
            onLoadSession(msgs);
            setShowChatLog(false);
          }}
          onClose={() => setShowChatLog(false)}
        />
      )}
      {showSettings && (
        <Settings
          openAiKey={openAiKey}
          chatLog={chatLog}
          systemPrompt={systemPrompt}
          koeiroParam={koeiroParam}
          koeiromapKey={koeiromapKey}
          chatTextColor={chatTextColor}
          textSpeed={textSpeed}
          onClickClose={() => setShowSettings(false)}
          onChangeAiKey={handleAiKeyChange}
          onChangeSystemPrompt={handleChangeSystemPrompt}
          onChangeChatLog={onChangeChatLog}
          onChangeKoeiroParam={handleChangeKoeiroParam}
          onClickOpenVrmFile={handleClickOpenVrmFile}
          onClickResetVrm={handleResetVrm}
          onClickResetChatLog={handleClickResetChatLog}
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
          selectedModel={selectedModel}
          onChangeSelectedModel={onChangeSelectedModel}
          onSelectVrmModel={handleSelectVrmModel}
          onClickOpenVrmFolder={handleOpenVrmFolder}
        />
      )}
      <input
        type="file"
        className="hidden"
        accept=".vrm"
        ref={fileInputRef}
        onChange={handleChangeVrmFile}
      />
    </>
  );
};
