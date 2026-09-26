import { useCallback, useContext, useEffect, useState } from "react";
import VrmViewer from "@/components/vrmViewer";
import { ViewerContext } from "@/features/vrmViewer/viewerContext";
import {
  Message,
  textsToScreenplay,
  Screenplay,
} from "@/features/messages/messages";
import { speakCharacter, fetchAudio } from "@/features/messages/speakCharacter";
import { MessageInputContainer } from "@/components/messageInputContainer";
import { SYSTEM_PROMPT } from "@/features/constants/systemPromptConstants";
import { KoeiroParam, DEFAULT_PARAM } from "@/features/constants/koeiroParam";
import { getChatResponseStream } from "@/features/chat/openAiChat";
import { Introduction } from "@/components/introduction";
import { Menu } from "@/components/menu";
import { GitHubLink } from "@/components/githubLink";
import { Meta } from "@/components/meta";
import { AssistantText } from "@/components/assistantText";
import { VrmDb } from "@/utils/vrmDb";

export default function Home() {
  const { viewer } = useContext(ViewerContext);

  const [systemPrompt, setSystemPrompt] = useState(SYSTEM_PROMPT);
  const [openAiKey, setOpenAiKey] = useState("zena-local-api-key-2026");
  const [koeiromapKey, setKoeiromapKey] = useState("");
  const [koeiroParam, setKoeiroParam] = useState<KoeiroParam>(DEFAULT_PARAM);
  const [chatProcessing, setChatProcessing] = useState(false);
  const [chatLog, setChatLog] = useState<Message[]>([]);
  const [assistantMessage, setAssistantMessage] = useState("");
  const [chatTextColor, setChatTextColor] = useState("#000000");
  const [textSpeed, setTextSpeed] = useState(80);
  const [showIntroduction, setShowIntroduction] = useState(false);
  const [avatarZoom, setAvatarZoom] = useState(1.0);
  const [isControlsLocked, setIsControlsLocked] = useState(true);
  const [voicePitch, setVoicePitch] = useState(0);
  const [voiceRate, setVoiceRate] = useState(0);
  const [avatarOpacity, setAvatarOpacity] = useState(1.0);
  const [chatBoxOpacity, setChatBoxOpacity] = useState(1.0);
  const [isSpeaking, setIsSpeaking] = useState(false);

  useEffect(() => {
    if (window.localStorage.getItem("chatVRMParams")) {
      const params = JSON.parse(
        window.localStorage.getItem("chatVRMParams") as string
      );
      setSystemPrompt(params.systemPrompt ?? SYSTEM_PROMPT);
      setKoeiroParam(params.koeiroParam ?? DEFAULT_PARAM);
      setChatLog(params.chatLog ?? []);
      setChatTextColor(params.chatTextColor ?? "#000000");
      setTextSpeed(params.textSpeed ?? 80);
      if (params.avatarZoom) {
        setAvatarZoom(params.avatarZoom);
        viewer.setZoom(params.avatarZoom);
      }
      if (typeof params.voicePitch === "number") {
        setVoicePitch(params.voicePitch);
      }
      if (typeof params.voiceRate === "number") {
        setVoiceRate(params.voiceRate);
      }
      if (typeof params.avatarOpacity === "number") {
        setAvatarOpacity(params.avatarOpacity);
      }
      if (typeof params.chatBoxOpacity === "number") {
        setChatBoxOpacity(params.chatBoxOpacity);
      }
    }
  }, [viewer]);

  useEffect(() => {
    process.nextTick(() =>
      window.localStorage.setItem(
        "chatVRMParams",
        JSON.stringify({
          systemPrompt,
          koeiroParam,
          chatLog,
          chatTextColor,
          textSpeed,
          avatarZoom,
          voicePitch,
          voiceRate,
          avatarOpacity,
          chatBoxOpacity,
        })
      )
    );
  }, [
    systemPrompt,
    koeiroParam,
    chatLog,
    chatTextColor,
    textSpeed,
    avatarZoom,
    voicePitch,
    voiceRate,
    avatarOpacity,
    chatBoxOpacity,
  ]);

  const handleChangeChatLog = useCallback(
    (targetIndex: number, text: string) => {
      const newChatLog = chatLog.map((v: Message, i) => {
        return i === targetIndex ? { role: v.role, content: text } : v;
      });

      setChatLog(newChatLog);
    },
    [chatLog]
  );

  const handleFadeOut = useCallback(() => {
    if (viewer.model?.emoteController) {
      viewer.model.emoteController.playEmotion("neutral");
    }
  }, [viewer]);

  /**
   * 현재 대화를 SQLite에 저장하고 새 대화를 시작합니다.
   */
  const handleSaveAndNewChat = useCallback(async () => {
    if (chatLog.length === 0) {
      setChatLog([]);
      return;
    }

    // 제목 생성: 첫 번째 user 메시지 앞 25자 또는 날짜
    const firstUserMsg = chatLog.find((m) => m.role === "user");
    let title = firstUserMsg ? firstUserMsg.content.trim().replace(/\n/g, " ").slice(0, 25) : "대화 세션";
    if (firstUserMsg && firstUserMsg.content.length > 25) title += "...";

    try {
      await fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          messages: chatLog,
        }),
      });
      setChatLog([]);
      setAssistantMessage("");
    } catch (e) {
      console.error("세션 저장 실패:", e);
      setChatLog([]);
    }
  }, [chatLog]);

  /**
   * 과거 세션의 대화 내용을 불러와서 현재 대화로 이어합니다.
   */
  const handleLoadSession = useCallback((sessionMessages: Message[]) => {
    setChatLog(sessionMessages);
    setAssistantMessage("");
  }, []);

  /**
   * 감정 태그를 분석하여 아바타의 표정을 변경합니다.
   */
  const handleEmotionChange = useCallback((emotion: string) => {
    if (viewer.model?.emoteController) {
      const tag = emotion.toLowerCase();
      if (tag === "happy") viewer.model.emoteController.playEmotion("happy");
      else if (tag === "sad") viewer.model.emoteController.playEmotion("sad");
      else if (tag === "angry") viewer.model.emoteController.playEmotion("angry");
      else if (tag === "relaxed") viewer.model.emoteController.playEmotion("relaxed");
      else viewer.model.emoteController.playEmotion("neutral");
    }
  }, [viewer]);

  /**
   * アシスタントとの会話を行う
   */
  const handleSendChat = useCallback(
    async (text: string) => {
      const validKey = openAiKey || "zena-local-api-key-2026";
      const cleanText = text ? text.trim() : "";
      if (!cleanText) return;

      setChatProcessing(true);
      setAssistantMessage("");

      const messageLog: Message[] = [
        ...chatLog,
        { role: "user", content: cleanText },
      ];
      setChatLog(messageLog);

      // Hermes(LLM) 전송용: 최근 대화 슬라이싱 (Jinja 템플릿 'No user query' 에러 방지를 위해 반드시 user로 시작 보장)
      let recentMessages = messageLog.slice(-14);
      while (recentMessages.length > 0 && recentMessages[0].role !== "user") {
        recentMessages.shift();
      }
      if (recentMessages.length === 0) {
        recentMessages = [{ role: "user", content: cleanText }];
      }

      const messages: Message[] = [
        {
          role: "system",
          content: systemPrompt,
        },
        ...recentMessages,
      ];

      const stream = await getChatResponseStream(messages, validKey).catch(
        (e) => {
          console.error(e);
          return null;
        }
      );
      if (stream == null) {
        setChatProcessing(false);
        return;
      }

      const reader = stream.getReader();
      let receivedMessage = "";
      let displayedMessage = "";
      let emotionApplied = false;
      let currentEmotion = "neutral";
      
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          receivedMessage += value;
          
          // 1. 미완성 태그([...)가 문자열 끝에 있는지 확인하여 타이핑 유예
          const lastOpenBracket = receivedMessage.lastIndexOf("[");
          const lastCloseBracket = receivedMessage.lastIndexOf("]");
          if (lastOpenBracket > lastCloseBracket) {
            // 태그가 열렸지만 닫히지 않았으므로, 닫힐 때까지 이 덩어리는 처리하지 않음
            continue;
          }

          // 2. 모든 완성된 태그 처리 및 제거
          let cleanText = receivedMessage;
          const tagMatches = cleanText.match(/\[(.*?)\]/g);
          
          if (tagMatches) {
            tagMatches.forEach(tag => {
              if (!emotionApplied) {
                const emotion = tag.replace(/[\[\]]/g, "");
                handleEmotionChange(emotion);
                currentEmotion = emotion;
                emotionApplied = true;
              }
              cleanText = cleanText.replace(tag, "");
            });
          }
          cleanText = cleanText.trim();

          // 3. 새로 들어온 순수 텍스트만 타이핑 효과 적용
          const newChars = cleanText.slice(displayedMessage.length);
          
          if (textSpeed === 0) {
            displayedMessage = cleanText;
            setAssistantMessage(displayedMessage);
            viewer.model?.stopVisualSpeak();
          } else {
            for (const char of newChars) {
              displayedMessage += char;
              setAssistantMessage(displayedMessage);
              
              let delay = textSpeed;
              if (/[.。！？\?\!，,、\n]/.test(char)) {
                delay = textSpeed * 6.25;
              }

              if (viewer.model) {
                if (char.trim()) {
                  viewer.model.visualSpeak(char, delay * 0.7);
                } else {
                  viewer.model.stopVisualSpeak();
                }
              }
              
              await new Promise(resolve => setTimeout(resolve, delay));
            }
          }
        }
      } catch (e) {
        setChatProcessing(false);
        console.error(e);
      } finally {
        reader.releaseLock();
        viewer.model?.stopVisualSpeak();
      }

      // 최종 대화 로그 저장 (태그 제거)
      const finalCleanMessage = receivedMessage.replace(/\[(.*?)\]/g, "").trim();
      const messageLogAssistant: Message[] = [
        ...messageLog,
        { role: "assistant", content: finalCleanMessage },
      ];

      setChatLog(messageLogAssistant);

      // Edge-TTS 실제 음성 합성 및 립싱크 발화 (발화가 끝날 때까지 대화창 유지)
      if (finalCleanMessage && viewer.model) {
        setIsSpeaking(true);
        try {
          const audioBuffer = await fetchAudio(
            {
              message: finalCleanMessage,
              speakerX: 0,
              speakerY: 0,
              style: "talk",
            },
            "",
            voicePitch,
            voiceRate
          );
          if (audioBuffer) {
            await viewer.model.speak(audioBuffer, {
              expression: (currentEmotion as any) || "neutral",
              talk: {
                message: finalCleanMessage,
                speakerX: 0,
                speakerY: 0,
                style: "talk",
              },
            });
          }
        } catch (ttsErr) {
          console.error("TTS Playback Error:", ttsErr);
        } finally {
          setIsSpeaking(false);
          setChatProcessing(false);
        }
      } else {
        setChatProcessing(false);
      }
    },
    [systemPrompt, chatLog, openAiKey, handleEmotionChange, viewer, textSpeed, voicePitch, voiceRate]
  );

  const handleChangeAvatarZoom = useCallback((zoom: number) => {
    setAvatarZoom(zoom);
    viewer.setZoom(zoom);
  }, [viewer]);

  const handleToggleControlsLocked = useCallback(() => {
    setIsControlsLocked((prev) => {
      const next = !prev;
      viewer.setControlsLocked(next);
      return next;
    });
  }, [viewer]);

  const handleClickResetCamera = useCallback(() => {
    viewer.resetCamera();
  }, [viewer]);

  return (
    <div className={"font-M_PLUS_2 relative w-screen h-screen overflow-hidden"} style={{ WebkitAppRegion: 'drag', userSelect: 'none' }}>
      <Meta />
      <VrmViewer 
        isControlsLocked={isControlsLocked} 
        avatarOpacity={avatarOpacity}
      />

      {!isControlsLocked && (
        <div 
          className="absolute top-20 left-1/2 -translate-x-1/2 z-30 bg-black/75 backdrop-blur-md px-16 py-6 rounded-full border border-pink-400 text-white typography-12 font-bold animate-pulse pointer-events-none select-none"
        >
          🎮 조작 모드: 휠(줌) / 드래그(이동·회전)
        </div>
      )}
      
      <div style={{ WebkitAppRegion: 'no-drag' }}>
        <div className="absolute bottom-0 z-10 w-full">
          <AssistantText 
            message={assistantMessage} 
            textColor={chatTextColor} 
            isChatProcessing={chatProcessing} 
            isSpeaking={isSpeaking}
            textSpeed={textSpeed}
            chatBoxOpacity={chatBoxOpacity}
            onFadeOut={handleFadeOut}
          />
          <MessageInputContainer
            isChatProcessing={chatProcessing}
            onChatProcessStart={handleSendChat}
          />
        </div>
        <Menu
          openAiKey={openAiKey}
          systemPrompt={systemPrompt}
          chatLog={chatLog}
          koeiroParam={koeiroParam}
          assistantMessage={assistantMessage}
          koeiromapKey={koeiromapKey}
          chatTextColor={chatTextColor}
          textSpeed={textSpeed}
          onChangeAiKey={setOpenAiKey}
          onChangeSystemPrompt={setSystemPrompt}
          onChangeChatLog={handleChangeChatLog}
          onChangeKoeiromapParam={setKoeiroParam}
          handleClickResetChatLog={handleSaveAndNewChat}
          handleClickResetSystemPrompt={() => setSystemPrompt(SYSTEM_PROMPT)}
          onChangeKoeiromapKey={setKoeiromapKey}
          onChangeChatTextColor={setChatTextColor}
          onChangeTextSpeed={setTextSpeed}
          avatarZoom={avatarZoom}
          onChangeAvatarZoom={handleChangeAvatarZoom}
          isControlsLocked={isControlsLocked}
          onToggleControlsLocked={handleToggleControlsLocked}
          onClickResetCamera={handleClickResetCamera}
          voicePitch={voicePitch}
          onChangeVoicePitch={setVoicePitch}
          voiceRate={voiceRate}
          onChangeVoiceRate={setVoiceRate}
          avatarOpacity={avatarOpacity}
          onChangeAvatarOpacity={setAvatarOpacity}
          chatBoxOpacity={chatBoxOpacity}
          onChangeChatBoxOpacity={setChatBoxOpacity}
          onSaveAndNewChat={handleSaveAndNewChat}
          onLoadSession={handleLoadSession}
        />
      </div>
    </div>
  );
}
