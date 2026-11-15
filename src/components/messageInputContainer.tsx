import { MessageInput } from "@/components/messageInput";
import { useState, useEffect, useCallback } from "react";

type Props = {
  isChatProcessing: boolean;
  isTtsEnabled: boolean;
  onToggleTts: () => void;
  onChatProcessStart: (text: string) => void;
  onChatCancel?: () => void;
  selectedModel?: string;
  modelDisplayName?: string;
  tps?: number | null;
  models?: Array<{ id: string; name: string; root?: string; description?: string }>;
  onChangeSelectedModel?: (model: string) => void;
  onUnloadVram?: (target: "3090ti" | "5090") => Promise<void>;
  onRefreshModels?: () => Promise<void>;
};

/**
 * テキスト入力と音声入力を提供する
 *
 * 音声認識の完了時は自動で送信し、返答文の生成中は入力を無効化する
 *
 */
export const MessageInputContainer = ({
  isChatProcessing,
  isTtsEnabled,
  onToggleTts,
  onChatProcessStart,
  onChatCancel,
  selectedModel,
  modelDisplayName,
  tps,
  models,
  onChangeSelectedModel,
  onUnloadVram,
  onRefreshModels,
}: Props) => {
  const [userMessage, setUserMessage] = useState("");
  const [speechRecognition, setSpeechRecognition] =
    useState<SpeechRecognition>();
  const [isMicRecording, setIsMicRecording] = useState(false);

  // 音声認識の結果を処理する
  const handleRecognitionResult = useCallback(
    (event: SpeechRecognitionEvent) => {
      const text = event.results[0][0].transcript;
      setUserMessage(text);

      // 発言の終了時
      if (event.results[0].isFinal) {
        setUserMessage(text);
        // 返答文の生成を開始
        onChatProcessStart(text);
      }
    },
    [onChatProcessStart]
  );

  // 無音が続いた場合も終了する
  const handleRecognitionEnd = useCallback(() => {
    setIsMicRecording(false);
  }, []);

  const handleClickMicButton = useCallback(() => {
    if (isMicRecording) {
      speechRecognition?.abort();
      setIsMicRecording(false);

      return;
    }

    speechRecognition?.start();
    setIsMicRecording(true);
  }, [isMicRecording, speechRecognition]);

  const handleClickSendButton = useCallback(() => {
    const textToSend = userMessage.trim();
    if (!textToSend) return;
    setUserMessage("");
    onChatProcessStart(textToSend);
  }, [onChatProcessStart, userMessage]);


  useEffect(() => {
    const SpeechRecognition =
      window.webkitSpeechRecognition || window.SpeechRecognition;

    // FirefoxなどSpeechRecognition非対応環境対策
    if (!SpeechRecognition) {
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.lang = "ja-JP";
    recognition.interimResults = true; // 認識の途中結果を返す
    recognition.continuous = false; // 発言の終了時に認識を終了する

    recognition.addEventListener("result", handleRecognitionResult);
    recognition.addEventListener("end", handleRecognitionEnd);

    setSpeechRecognition(recognition);
  }, [handleRecognitionResult, handleRecognitionEnd]);

  useEffect(() => {
    if (!isChatProcessing) {
      setUserMessage("");
    }
  }, [isChatProcessing]);

  return (
    <MessageInput
      userMessage={userMessage}
      isChatProcessing={isChatProcessing}
      isTtsEnabled={isTtsEnabled}
      onToggleTts={onToggleTts}
      onChangeUserMessage={(e) => setUserMessage(e.target.value)}
      onClickSendButton={handleClickSendButton}
      onClickCancelButton={onChatCancel}
      selectedModel={selectedModel}
      modelDisplayName={modelDisplayName}
      tps={tps}
      models={models}
      onChangeSelectedModel={onChangeSelectedModel}
      onUnloadVram={onUnloadVram}
      onRefreshModels={onRefreshModels}
    />
  );
};
