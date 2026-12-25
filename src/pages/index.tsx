import { useCallback, useContext, useEffect, useRef, useState } from "react";
import VrmViewer from "@/components/vrmViewer";
import { ViewerContext } from "@/features/vrmViewer/viewerContext";
import {
  Message,
  textsToScreenplay,
  Screenplay,
} from "@/features/messages/messages";
import { speakCharacter, fetchAudio } from "@/features/messages/speakCharacter";
import { MessageInputContainer } from "@/components/messageInputContainer";
import { SYSTEM_PROMPT, buildCurrentTimePromptBlock } from "@/features/constants/systemPromptConstants";
import { KoeiroParam, DEFAULT_PARAM } from "@/features/constants/koeiroParam";
import { getChatResponseStream } from "@/features/chat/openAiChat";
import { Introduction } from "@/components/introduction";
import { Menu } from "@/components/menu";
import { GitHubLink } from "@/components/githubLink";
import { Meta } from "@/components/meta";
import { AssistantText } from "@/components/assistantText";
import { VrmDb } from "@/utils/vrmDb";
import { ZenaBusEvent, Artifact, HermesProfileOverride } from "@/types/workspace";
import { triggerMediaControl, detectMediaIntent } from "@/utils/mediaControl";
import { isNewChatIntent, isMonitorOffIntent } from "@/utils/chatCommands";
import { triggerMonitorOff } from "@/utils/systemControl";
import { detectGenerationTrigger, optimizePrompt } from "@/utils/promptOptimizer";
import { readSunoBatchChat, requestSunoBatch, SunoBatchKind } from "@/features/suno/sunoBatchCommand";
import {
  ImageNode,
  NODE_CHOICE_QUESTION,
  detectExplicitImageNode,
  fetchImageNodeStatus,
  parseNodeChoice,
  pickImageNode,
} from "@/utils/imageNodeRouting";
import {
  type EngineChoice,
  type LoraInfo,
  buildEngineQuestion,
  buildLoraLetters,
  detectExplicitPreset,
  engineLabel,
  fetchLoras,
  parseEngineChoice,
  resolveEngineRequest,
} from "@/utils/imageEnginePresets";
import { cleanDisplayMessage, cleanTtsSpeech } from "@/utils/textSanitizer";
import {
  SpeechStyle,
  DEFAULT_SPEECH_STYLE,
  getModeSwitchDialogue,
  getIdleSmalltalkDialogue,
  getZeroTwoDialogue,
  getChestWaveDialogue,
  fetchLiveTopicClient,
  getRandomLiveTopicDialogue,
  getCachedLiveTopic,
} from "@/features/speechStyle";




const CURRENT_SESSION_STORAGE_KEY = "zena_current_session_id";

export default function Home() {
  const { viewer } = useContext(ViewerContext);

  const [systemPrompt, setSystemPrompt] = useState(SYSTEM_PROMPT);
  const [customPrompt, setCustomPrompt] = useState("");
  const [customPromptMode, setCustomPromptMode] = useState<"append" | "replace">("append");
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
  const [chatFadeTimeout, setChatFadeTimeout] = useState(5);
  const [currentTps, setCurrentTps] = useState<number | null>(null);
  const currentTpsRef = useRef<number | null>(null);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [selectedModel, setSelectedModel] = useState("solar");
  const selectedModelRef = useRef<string>(selectedModel);
  selectedModelRef.current = selectedModel;
  const [models, setModels] = useState<Array<{ id: string; name: string; root: string; description?: string }>>([]);
  const [isTtsEnabled, setIsTtsEnabled] = useState(true);
  const isTtsEnabledRef = useRef(isTtsEnabled);
  const [ttsVolume, setTtsVolume] = useState<number>(70);
  const [isSmalltalk, setIsSmalltalk] = useState<boolean>(false);
  const [smalltalkEnabled, setSmalltalkEnabled] = useState<boolean>(true);
  const smalltalkEnabledRef = useRef<boolean>(true);
  smalltalkEnabledRef.current = smalltalkEnabled;
  const [smalltalkInterval, setSmalltalkInterval] = useState<"frequent" | "normal" | "rare">("frequent");
  const smalltalkIntervalRef = useRef<"frequent" | "normal" | "rare">("frequent");
  smalltalkIntervalRef.current = smalltalkInterval;

  const handleSmalltalkEnabledChange = useCallback((enabled: boolean) => {
    setSmalltalkEnabled(enabled);
    smalltalkEnabledRef.current = enabled;
    if (typeof window !== "undefined") {
      localStorage.setItem("zena_smalltalk_enabled", String(enabled));
    }
    busRef.current?.postMessage({
      type: "SET_SMALLTALK",
      enabled,
      interval: smalltalkIntervalRef.current,
    } as ZenaBusEvent);
  }, []);

  const handleSmalltalkIntervalChange = useCallback((interval: "frequent" | "normal" | "rare") => {
    setSmalltalkInterval(interval);
    smalltalkIntervalRef.current = interval;
    if (typeof window !== "undefined") {
      localStorage.setItem("zena_smalltalk_interval", interval);
    }
    busRef.current?.postMessage({
      type: "SET_SMALLTALK",
      enabled: smalltalkEnabledRef.current,
      interval,
    } as ZenaBusEvent);
  }, []);

  const handleTtsVolumeChange = useCallback((volume: number) => {
    setTtsVolume(volume);
    viewer.model?.setTtsVolume(volume);
    if (typeof window !== "undefined") {
      localStorage.setItem("zena_tts_volume", String(volume));
    }
    busRef.current?.postMessage({
      type: "SET_TTS_VOLUME",
      volume,
    } as ZenaBusEvent);
  }, [viewer]);
  const [savedCameraState, setSavedCameraState] = useState<{px:number;py:number;pz:number;tx:number;ty:number;tz:number;zoom:number} | null>(null);
  const [is2dMode, setIs2dMode] = useState<boolean>(false);
  const [staticImageUrl, setStaticImageUrl] = useState<string | null>(null);
  const [speechStyle, setSpeechStyle] = useState<SpeechStyle>(DEFAULT_SPEECH_STYLE);

  const [isZeroTwoActive, setIsZeroTwoActive] = useState<boolean>(false);

  const handleToggleZeroTwo = useCallback((enabled: boolean) => {
    setIsZeroTwoActive(enabled);
    viewer.setZeroTwoEnabled(enabled);
    if (enabled) {
      const dialogue = getZeroTwoDialogue(speechStyleRef.current, "ZENA");
      if (dialogue) {
        setAssistantMessage(dialogue.cleanText);
        if (dialogue.expressions.length > 0) {
          dialogue.expressions.forEach((tag) => viewer.model?.flashExpression(tag));
        }
      }
    }
  }, [viewer]);



  const handleTriggerSexySway = useCallback((durationMs: number = 2500) => {
    viewer.triggerSexySway(durationMs);
    const dialogue = getChestWaveDialogue(speechStyleRef.current, "ZENA");
    if (dialogue) {
      setAssistantMessage(dialogue.cleanText);
      if (dialogue.expressions.length > 0) {
        dialogue.expressions.forEach((tag) => viewer.model?.flashExpression(tag));
      }
      if (isTtsEnabledRef.current && viewer?.model) {
        fetchAudio(
          {
            message: dialogue.cleanText,
            speakerX: 0,
            speakerY: 0,
            style: "talk",
          },
          "",
          voicePitch,
          voiceRate
        ).then((audioBuffer) => {
          if (audioBuffer && viewer?.model) {
            setIsSpeaking(true);
            viewer.model.speak(audioBuffer, {
              expression: "neutral",
              talk: {
                style: "talk",
                speakerX: 0,
                speakerY: 0,
                message: dialogue.cleanText,
              },
            }).finally(() => {
              setIsSpeaking(false);
            });
          }
        }).catch((err) => {
          console.error("[ZENA] 좌우 스웨이 TTS 재생 실패:", err);
        });
      }
    }
  }, [viewer, voicePitch, voiceRate]);

  const handleTriggerChestWave = useCallback((durationMs: number = 2600) => {
    viewer.triggerChestWave(durationMs);
    const dialogue = getChestWaveDialogue(speechStyleRef.current, "ZENA");
    if (dialogue) {
      setAssistantMessage(dialogue.cleanText);
      if (dialogue.expressions.length > 0) {
        dialogue.expressions.forEach((tag) => viewer.model?.flashExpression(tag));
      }
      if (isTtsEnabledRef.current && viewer?.model) {
        fetchAudio(
          {
            message: dialogue.cleanText,
            speakerX: 0,
            speakerY: 0,
            style: "talk",
          },
          "",
          voicePitch,
          voiceRate
        ).then((audioBuffer) => {
          if (audioBuffer && viewer?.model) {
            setIsSpeaking(true);
            viewer.model.speak(audioBuffer, {
              expression: "neutral",
              talk: {
                style: "talk",
                speakerX: 0,
                speakerY: 0,
                message: dialogue.cleanText,
              },
            }).finally(() => {
              setIsSpeaking(false);
            });
          }
        }).catch((err) => {
          console.error("[ZENA] 체스트 웨이브 TTS 재생 실패:", err);
        });
      }
    }
  }, [viewer, voicePitch, voiceRate]);

  const handleTriggerZeroTwo = useCallback((durationMs: number = 4200) => {
    viewer.triggerZeroTwo(durationMs);
    const dialogue = getZeroTwoDialogue(speechStyleRef.current, "ZENA");
    if (dialogue) {
      setAssistantMessage(dialogue.cleanText);
      if (dialogue.expressions.length > 0) {
        dialogue.expressions.forEach((tag) => viewer.model?.flashExpression(tag));
      }
      if (isTtsEnabledRef.current && viewer?.model) {
        fetchAudio(
          {
            message: dialogue.cleanText,
            speakerX: 0,
            speakerY: 0,
            style: "talk",
          },
          "",
          voicePitch,
          voiceRate
        ).then((audioBuffer) => {
          if (audioBuffer && viewer?.model) {
            setIsSpeaking(true);
            viewer.model.speak(audioBuffer, {
              expression: "neutral",
              talk: {
                style: "talk",
                speakerX: 0,
                speakerY: 0,
                message: dialogue.cleanText,
              },
            }).finally(() => {
              setIsSpeaking(false);
            });
          }
        }).catch((err) => {
          console.error("[ZENA] 제로투 댄스 TTS 재생 실패:", err);
        });
      }
    }
  }, [viewer, voicePitch, voiceRate]);

  const speechStyleRef = useRef<SpeechStyle>(DEFAULT_SPEECH_STYLE);
  const nextIdleSmalltalkTimeRef = useRef<number>(Date.now() + 30000);

  // 성격 모드 로컬 스토리지 복원
  useEffect(() => {
    if (typeof window !== "undefined") {
      const savedStyle = window.localStorage.getItem("zena_speech_style") as SpeechStyle;
      if (savedStyle === "cute" || savedStyle === "tsundere" || savedStyle === "queen") {
        setSpeechStyle(savedStyle);
        speechStyleRef.current = savedStyle;
        viewer.setSpeechStyle(savedStyle);
      }
    }
  }, []);

  // 성격 모드 변경 핸들러 (모드 전환 알림 대사 즉시 출력)
  const handleChangeSpeechStyle = useCallback((newStyle: SpeechStyle) => {
    setSpeechStyle(newStyle);
    speechStyleRef.current = newStyle;
    if (typeof window !== "undefined") {
      window.localStorage.setItem("zena_speech_style", newStyle);
    }

    // 뷰어 및 얼굴 모프 컨트롤러에 즉시 모드(눈매·입매·홍조) 통지
    viewer.setSpeechStyle(newStyle);

    const switchDialogue = getModeSwitchDialogue(newStyle, "ZENA");
    if (switchDialogue) {
      setAssistantMessage(switchDialogue.cleanText);

      // 대사 표정 태그 및 윙크 발동
      if (switchDialogue.expressions.length > 0) {
        switchDialogue.expressions.forEach((tag) => {
          viewer.model?.flashExpression(tag);
        });
      }
      if (switchDialogue.cleanText.includes("윙크") || switchDialogue.cleanText.includes("찡긋")) {
        viewer.model?.flashWink("right");
      }

      if (isTtsEnabledRef.current && viewer?.model) {
        fetchAudio(
          {
            message: switchDialogue.cleanText,
            speakerX: 0,
            speakerY: 0,
            style: "talk",
          },
          "",
          voicePitch,
          voiceRate
        ).then((audioBuffer) => {
          if (audioBuffer && viewer?.model) {
            setIsSpeaking(true);
            viewer.model.speak(audioBuffer, {
              expression: "neutral",
              talk: {
                style: "talk",
                speakerX: 0,
                speakerY: 0,
                message: switchDialogue.cleanText,
              },
            }).finally(() => {
              setIsSpeaking(false);
            });
          }
        }).catch((err) => {
          console.error("[ZENA] 모드 전환 TTS 재생 실패:", err);
        });
      }
    }
  }, [viewer, voicePitch, voiceRate]);

  // 실시간 날씨 및 뉴스 백그라운드 주기적 페치 (초기 1회 및 10분마다)
  useEffect(() => {
    fetchLiveTopicClient();
    const liveTopicTimer = setInterval(() => {
      fetchLiveTopicClient();
    }, 10 * 60 * 1000);
    return () => clearInterval(liveTopicTimer);
  }, []);

  // 자율 유휴 스몰톡 (Idle Smalltalk) 스케줄러 - 설정된 빈도(자주: 20~35초 / 드물게: 70~130초)로 자연 출력
  useEffect(() => {
    const idleCheckInterval = setInterval(() => {
      const now = Date.now();
      if (!smalltalkEnabledRef.current) {
        return;
      }

      const baseDelay =
        smalltalkIntervalRef.current === "rare"
          ? 1200000
          : smalltalkIntervalRef.current === "normal"
          ? 300000
          : 120000;
      const jitter =
        smalltalkIntervalRef.current === "rare"
          ? 60000
          : smalltalkIntervalRef.current === "normal"
          ? 30000
          : 20000;

      if (chatProcessing || isSpeaking) {
        nextIdleSmalltalkTimeRef.current = now + baseDelay + Math.random() * jitter;
        return;
      }

      if (now >= nextIdleSmalltalkTimeRef.current) {
        nextIdleSmalltalkTimeRef.current = now + baseDelay + Math.random() * jitter;

        // 지루하지 않게 다채로운 동작 & 댄스 & 혼잣말 가중치 분기
        // roll (0 ~ 100):
        // 0~9 (10%): [사일런트 모션] 대사/TTS 없이 부드러운 스웨이·웨이브만 사뿐하게 추고 윙크
        // 10~24 (15%): [제로투 댄스] 4.2초 제로투 댄스 + 전용 리듬 대사 발화
        // 25~39 (15%): [좌우 찰랑 스웨이] 2.8초 골반·상체 스웨이 + 스몰톡 발화
        // 40~54 (15%): [체스트 웨이브] 2.6초 상체 스트레칭 웨이브 + 기분 전환 대사 발화
        // 55~69 (15%): [윙크 & 아이컨택] 반달 윙크 + 잔소리/아이컨택 대사 발화
        // 70~100 (30%): [자율 실시간 브리핑 & 일상 혼잣말] 실시간 날씨/뉴스 팩트 기반 또는 일상 대사 발화
        const roll = Math.random() * 100;

        if (roll < 10) {
          // [사일런트 모션] 작업에 방해되지 않게 혼자서 사뿐사뿐 귀여운 모션만 수행
          const silentAction = Math.random();
          if (silentAction < 0.4) {
            viewer.triggerSexySway(2600);
          } else if (silentAction < 0.7) {
            viewer.triggerChestWave(2500);
          } else {
            viewer.triggerZeroTwo(3500);
          }
          viewer.model?.flashWink(speechStyleRef.current === "tsundere" ? "left" : "right", 1800);
          return;
        }

        let targetCategory: string | undefined = undefined;
        let motionToTrigger: (() => void) | null = null;
        let isLiveTopic = false;

        if (roll < 25) {
          // 제로투 댄스 (15%)
          targetCategory = "idle_zerotwo";
          motionToTrigger = () => {
            viewer.triggerZeroTwo(4200);
            viewer.model?.flashWink(speechStyleRef.current === "tsundere" ? "left" : "right", 2000);
          };
        } else if (roll < 40) {
          // 좌우 찰랑 스웨이 (15%)
          targetCategory = "idle_sway";
          motionToTrigger = () => viewer.triggerSexySway(2800);
        } else if (roll < 55) {
          // 체스트 웨이브 / 스트레칭 (15%)
          targetCategory = Math.random() < 0.5 ? "idle_stretch" : "idle_jiggle";
          motionToTrigger = () => viewer.triggerChestWave(2600);
        } else if (roll < 70) {
          // 윙크 & 아이컨택 (15%)
          targetCategory = Math.random() < 0.5 ? "idle_wink" : "idle_look";
          motionToTrigger = () => viewer.model?.flashWink(speechStyleRef.current === "tsundere" ? "left" : "right", 1800);
        } else {
          // 자율 실시간 브리핑 & 일상 혼잣말 (30%): 50% 확률로 실시간 날씨/뉴스 선택
          if (Math.random() < 0.55) {
            isLiveTopic = true;
          }
        }

        let dialogue = isLiveTopic ? getRandomLiveTopicDialogue(speechStyleRef.current, "ZENA") : null;
        if (!dialogue) {
          dialogue = getIdleSmalltalkDialogue(speechStyleRef.current, "ZENA", targetCategory);
        }

        if (dialogue && dialogue.cleanText) {
          const smalltalkText = dialogue.cleanText;
          console.log("[ZENA] 자율 스몰톡 & 모션: [" + speechStyleRef.current + "][" + (dialogue.category || "chat") + "]", smalltalkText);
          setIsSmalltalk(true);
          setAssistantMessage(smalltalkText);

          // 모션 발동
          if (motionToTrigger) {
            motionToTrigger();
          } else if (dialogue.category === "live_weather" || dialogue.category === "live_news") {
            // 실시간 날씨/뉴스 브리핑 시 자연스러운 제스처와 윙크
            viewer.triggerSexySway(2400);
            viewer.model?.flashWink(speechStyleRef.current === "tsundere" ? "left" : "right", 1600);
          } else {
            // 카테고리 기반 모션 연동
            if (dialogue.category === "idle_zerotwo") {
              viewer.triggerZeroTwo(4200);
            } else if (dialogue.category === "idle_sway") {
              viewer.triggerSexySway(2600);
            } else if (dialogue.category === "idle_stretch" || dialogue.category === "idle_jiggle") {
              viewer.triggerChestWave(2600);
            }
          }

          // 대사 표정 태그 및 윙크 발동
          if (dialogue.expressions.length > 0) {
            dialogue.expressions.forEach((tag) => {
              viewer.model?.flashExpression(tag);
            });
          }
          if (dialogue.cleanText.includes("윙크") || dialogue.category === "idle_wink") {
            viewer.model?.flashWink(speechStyleRef.current === "tsundere" ? "left" : "right");
          }

          if (isTtsEnabledRef.current && viewer?.model) {
            fetchAudio(
              {
                message: dialogue.cleanText,
                speakerX: 0,
                speakerY: 0,
                style: "talk",
              },
              "",
              voicePitch,
              voiceRate
            ).then((audioBuffer) => {
              if (audioBuffer && viewer?.model) {
                setIsSpeaking(true);
                viewer.model.speak(audioBuffer, {
                  expression: "neutral",
                  talk: {
                    style: "talk",
                    speakerX: 0,
                    speakerY: 0,
                    message: smalltalkText,
                  },
                }).finally(() => {
                  setIsSpeaking(false);
                });
              }
            }).catch((err) => {
              console.error("[ZENA] 스몰톡 TTS 재생 실패:", err);
            });
          }
        }
      }
    }, 2000);

    return () => clearInterval(idleCheckInterval);
  }, [chatProcessing, isSpeaking, viewer, voicePitch, voiceRate]);

  // 사용자 지정 프롬프트를 기존 기본 시스템 프롬프트에 더하거나(append) 대체(replace)하는 헬퍼
  const getEffectiveSystemPrompt = useCallback(() => {
    let currentCustom = customPrompt;
    if (!currentCustom && typeof window !== "undefined") {
      currentCustom = window.localStorage.getItem("zena_custom_prompt") || "";
    }
    const trimmed = currentCustom.trim();

    let currentMode = customPromptMode;
    if (typeof window !== "undefined") {
      const savedMode = window.localStorage.getItem("zena_custom_prompt_mode");
      if (savedMode === "append" || savedMode === "replace") {
        currentMode = savedMode as "append" | "replace";
      }
    }

    let finalPrompt = systemPrompt;
    if (currentMode === "replace") {
      // 대체하기 모드: 기본 시스템 프롬프트를 무시하고 사용자 프롬프트만 단독 전송 (비어있을 시만 기본값 유지)
      if (trimmed) {
        console.log(`[ZENA] 🔄 [대체하기] 기본 시스템 프롬프트 무시하고 사용자 프롬프트 단독 전송:\n${trimmed.slice(0, 60)}...`);
        finalPrompt = trimmed;
      }
    } else if (trimmed) {
      // 더하기 모드 (기본): 기존 시스템 프롬프트 앞단에 우선 합성
      console.log(`[ZENA] ✨ [더하기] 사용자 지정 프롬프트가 기존 시스템 프롬프트 최상단에 합성됨:\n${trimmed.slice(0, 60)}...`);
      finalPrompt = `${trimmed}\n\n${systemPrompt}`;
    }

    // 현재 한국 시각(KST) 자동 주입 (시간/날짜 질문 시 불필요한 툴콜 방지)
    finalPrompt = `${finalPrompt}${buildCurrentTimePromptBlock()}`;

    // 실시간 날씨 및 IT 뉴스 컨텍스트 자동 주입 (자율 에이전트 질문 대응)
    const liveTopic = getCachedLiveTopic();
    if (liveTopic && liveTopic.success) {
      const { weather, news } = liveTopic;
      const newsLines = (news || []).slice(0, 4).map((n) => `  * ${n.title}`).join("\n");
      const liveInfo = `\n\n[실시간 환경 정보 (자율 브리핑용)]\n- 현재 서울 날씨: ${weather.temp}℃ (체감: ${weather.feelsLike}℃, 상태: ${weather.condition}, 습도: ${weather.humidity}%)\n- 최신 IT/헤드라인 소식:\n${newsLines}\n※ 사용자가 오늘 날씨나 최신 뉴스, 테크 소식을 물어보면 위 실시간 팩트를 바탕으로 현재 성격 모드에 맞춰 자연스럽게 답변하세요.`;
      finalPrompt = `${finalPrompt}${liveInfo}`;
    }

    return finalPrompt;
  }, [customPrompt, systemPrompt, customPromptMode]);

  const handleChangeCustomPrompt = useCallback((prompt: string) => {
    setCustomPrompt(prompt);
    if (typeof window !== "undefined") {
      window.localStorage.setItem("zena_custom_prompt", prompt);
    }
  }, []);

  const handleChangeCustomPromptMode = useCallback((mode: "append" | "replace") => {
    setCustomPromptMode(mode);
    if (typeof window !== "undefined") {
      window.localStorage.setItem("zena_custom_prompt_mode", mode);
    }
  }, []);

  const handleResetCustomPrompt = useCallback(() => {
    setCustomPrompt("");
    if (typeof window !== "undefined") {
      window.localStorage.removeItem("zena_custom_prompt");
    }
  }, []);

  // 2D 정적 이미지 모드 초기 상태 복원 및 뷰어 연동
  useEffect(() => {
    if (typeof window !== "undefined") {
      const saved2d = localStorage.getItem("zena_2d_mode") === "true";
      const savedSnapshot = localStorage.getItem("zena_2d_snapshot");
      setIs2dMode(saved2d);
      if (savedSnapshot) {
        setStaticImageUrl(savedSnapshot);
      }
      if (viewer) {
        viewer.set2dMode(saved2d);
      }
    }
  }, [viewer]);

  const handleToggle2dMode = useCallback(() => {
    setIs2dMode((prev) => {
      const next = !prev;
      if (typeof window !== "undefined") {
        localStorage.setItem("zena_2d_mode", String(next));
      }
      if (viewer) {
        if (next) {
          // 2D 모드 켤 때 현재 화면을 고화질 정적 이미지로 즉시 캡처 (눈/입/몸 일체 고정)
          const snapshot = viewer.captureImage();
          if (snapshot) {
            setStaticImageUrl(snapshot);
            try {
              localStorage.setItem("zena_2d_snapshot", snapshot);
            } catch (_) {}
          }
        }
        viewer.set2dMode(next);
      }
      return next;
    });
  }, [viewer]);

  // Hermes Gateway / config.yaml 모델 목록 로드 및 동기화
  const fetchModels = useCallback(async () => {
    try {
      const res = await fetch("/api/models");
      if (res.ok) {
        const data = await res.json();
        if (data.models && data.models.length > 0) {
          setModels(data.models);
        }
      }
    } catch (e) {
      console.error("모델 목록 로드 실패:", e);
    }
  }, []);

  useEffect(() => {
    fetchModels();
    // 창 포커스 시 및 주기적(20초) 모델 동기화 (외부 config.yaml 수정 또는 모델 변경 즉시 반영)
    window.addEventListener("focus", fetchModels);
    const interval = setInterval(fetchModels, 20000);
    return () => {
      window.removeEventListener("focus", fetchModels);
      clearInterval(interval);
    };
  }, [fetchModels]);

  const abortControllerRef = useRef<AbortController | null>(null);
  const ttsAbortControllerRef = useRef<AbortController | null>(null);
  const ttsSessionIdRef = useRef<number>(0);
  const activeReaderRef = useRef<ReadableStreamDefaultReader<any> | null>(null);
  const busRef = useRef<BroadcastChannel | null>(null);
  const chatLogRef = useRef<Message[]>([]);

  const stopActiveTts = useCallback(() => {
    ttsSessionIdRef.current += 1;
    if (ttsAbortControllerRef.current) {
      ttsAbortControllerRef.current.abort();
      ttsAbortControllerRef.current = null;
    }
    setIsSpeaking(false);
    if (viewer.model) {
      viewer.model.stopSpeak();
    }
  }, [viewer]);
  // 이미지 노드 선택 대기 중인 요청 (5090·3090 둘 다 켜져 있을 때)
  // /이미지! 보류 질문: node = "3090/5090 어디서?", engine = "3090 엔진·LoRA 뭘로?"
  const pendingImageRef = useRef<
    | { stage: "node"; cleanPrompt: string }
    | { stage: "engine"; cleanPrompt: string; letters: Record<string, LoraInfo>; installed: LoraInfo[] | null }
    | null
  >(null);
  // SUNO 작곡 초안 확인/수정 대기 상태 (디폴트 2단계 확인 루프)
  const pendingSunoDraftRef = useRef<{ draftId: string; order: string } | null>(null);
  // SUNO 배치 곡수를 묻고 답을 기다리는 워크플로
  const pendingSunoBatchRef = useRef<SunoBatchKind | null>(null);
  const currentSessionIdRef = useRef<string | undefined>(undefined);
  const currentArtifactRef = useRef<Artifact | null>(null);
  const profileOverrideRef = useRef<HermesProfileOverride>("auto");

  const setActiveSessionId = useCallback((id: string | null | undefined) => {
    const normalized = id && id.trim() ? id : undefined;
    currentSessionIdRef.current = normalized;
    if (typeof window !== "undefined") {
      try {
        if (normalized) {
          window.localStorage.setItem(CURRENT_SESSION_STORAGE_KEY, normalized);
        } else {
          window.localStorage.removeItem(CURRENT_SESSION_STORAGE_KEY);
        }
      } catch (_) {}
    }
  }, []);

  const ensureActiveSessionId = useCallback((): string => {
    if (currentSessionIdRef.current) {
      return currentSessionIdRef.current;
    }
    const newId = `session_${Date.now()}`;
    setActiveSessionId(newId);
    return newId;
  }, [setActiveSessionId]);

  useEffect(() => {
    chatLogRef.current = chatLog;
  }, [chatLog]);
  const handleSendChatRef = useRef<((text: string, overrideMessages?: Message[], overrideProfile?: HermesProfileOverride, images?: string[]) => Promise<void>) | null>(null);
  const hasPreloadedInitialModelRef = useRef<boolean>(false);

  // LM Studio 모델 사전 로드 및 '시작' 트리거 시스템 프롬프트 캐시 적재 (워밍업)
  const preloadAndWarmupModel = useCallback(async (modelId: string, options?: { silent?: boolean }) => {
    const silent = Boolean(options?.silent);
    try {
      console.log(`[ZENA] 모델(${modelId}) 백그라운드 사전 로드 및 워밍업 요청...`);
      if (!silent) {
        setAssistantMessage(`[${modelId}] 변경 중...`);
      }

      // 1. VRAM 사전 로드 (필요시 기존 모델 언로드 후 대상 모델 적재)
      const preloadRes = await fetch("/api/models/preload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ modelId }),
      });

      if (!preloadRes.ok) {
        if (!silent) {
          setAssistantMessage(`[${modelId}] 변경 실패`);
        }
        return;
      }

      const preloadData = await preloadRes.json();
      if (preloadData.status === "error") {
        if (!silent) {
          setAssistantMessage(`[${modelId}] 변경 실패`);
        }
        return;
      }
      if (!preloadData.isLmStudio) {
        // Strata(이미 CUDA graph 워밍업 완료) 및 외부 API 모델은 별도 워밍업 생략
        if (!silent) {
          setAssistantMessage(`[${modelId}] 변경 완료`);
        }
        return;
      }

      // 2. '시작' 트리거로 시스템 프롬프트 KV 캐시 워밍업 (대화기록 저장 X, TTS 재생 X)
      const promptToUse = getEffectiveSystemPrompt();
      const warmupRes = await fetch("/api/models/warmup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ modelId, systemPrompt: promptToUse }),
      });

      if (!silent) {
        if (warmupRes.ok) {
          // 트리거 응답 본문은 버리고, '모델 변경 완료' 알림만 대화창에 상시 표시 대기
          setAssistantMessage(`[${modelId}] 변경 완료`);
        } else {
          setAssistantMessage(`[${modelId}] 변경 완료`);
        }
      }
    } catch (e) {
      console.warn(`[ZENA] 모델(${modelId}) 사전 로드/워밍업 실패:`, e);
      if (!silent) {
        setAssistantMessage(`[${modelId}] 변경 실패`);
      }
    }
  }, [getEffectiveSystemPrompt]);

  const handleChangeSelectedModel = useCallback((model: string) => {
    if (!model || model === selectedModelRef.current) return;
    selectedModelRef.current = model;
    setSelectedModel(model);
    preloadAndWarmupModel(model);
    busRef.current?.postMessage({
      type: "MODEL_CHANGED",
      model,
    } as ZenaBusEvent);
  }, [preloadAndWarmupModel]);

  const handleUnloadVram = useCallback(async (target: "3090ti" | "5090" = "3090ti") => {
    const gpuLabel = target === "5090" ? "RTX 5090" : "RTX 3090 Ti";
    try {
      setAssistantMessage(`⚙️ [${gpuLabel}] VRAM 비우는 중...`);
      const res = await fetch("/api/models/unload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target }),
      });
      const data = await res.json();
      if (res.ok) {
        setAssistantMessage(`🧹 [${gpuLabel}] VRAM 언로드 완료 (메모리 확보됨)`);
      } else {
        setAssistantMessage(`⚠️ [${gpuLabel}] ${data.message || "언로드 실패"}`);
      }
    } catch (e) {
      setAssistantMessage(`⚠️ [${gpuLabel}] 언로드 요청 중 오류 발생`);
    }
  }, []);

  useEffect(() => {
    isTtsEnabledRef.current = isTtsEnabled;
  }, [isTtsEnabled]);

  const handleToggleTts = useCallback(() => {
    setIsTtsEnabled((prev) => {
      const next = !prev;
      isTtsEnabledRef.current = next;
      busRef.current?.postMessage({ type: "SET_TTS", enabled: next } as ZenaBusEvent);
      return next;
    });
  }, []);

  useEffect(() => {
    chatLogRef.current = chatLog;
  }, [chatLog]);

  const handleCancelChat = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    if (activeReaderRef.current) {
      activeReaderRef.current.cancel().catch(() => {});
      activeReaderRef.current = null;
    }
    setChatProcessing(false);
    stopActiveTts();
    busRef.current?.postMessage({ type: "STREAM_END", fullText: "" } as ZenaBusEvent);
  }, [stopActiveTts]);


  useEffect(() => {
    let initialModel: string | null = null;

    if (window.localStorage.getItem("chatVRMParams")) {
      const params = JSON.parse(
        window.localStorage.getItem("chatVRMParams") as string
      );
      if (typeof params.isTtsEnabled === "boolean") {
        setIsTtsEnabled(params.isTtsEnabled);
      }
      if (typeof window !== "undefined") {
        const savedVol = window.localStorage.getItem("zena_tts_volume");
        if (savedVol !== null) {
          const parsedVol = Number(savedVol);
          setTtsVolume(parsedVol);
          viewer.model?.setTtsVolume(parsedVol);
        }
        const savedSmalltalkEnabled = window.localStorage.getItem("zena_smalltalk_enabled");
        if (savedSmalltalkEnabled !== null) {
          const isEnabled = savedSmalltalkEnabled === "true";
          setSmalltalkEnabled(isEnabled);
          smalltalkEnabledRef.current = isEnabled;
        }
        const savedSmalltalkInterval = window.localStorage.getItem("zena_smalltalk_interval") as "frequent" | "normal" | "rare";
        if (savedSmalltalkInterval === "frequent" || savedSmalltalkInterval === "normal" || savedSmalltalkInterval === "rare") {
          setSmalltalkInterval(savedSmalltalkInterval);
          smalltalkIntervalRef.current = savedSmalltalkInterval;
        }
      }
      // 기존 캐시된 시스템 프롬프트에 미디어 제어 지침이 없으면 최신 프롬프트로 자동 갱신
      const cachedPrompt = params.systemPrompt;
      if (!cachedPrompt || !cachedPrompt.includes("action:media_")) {
        setSystemPrompt(SYSTEM_PROMPT);
      } else {
        setSystemPrompt(cachedPrompt);
      }

      if (typeof params.customPrompt === "string") {
        setCustomPrompt(params.customPrompt);
      } else if (typeof window !== "undefined") {
        const savedCustom = window.localStorage.getItem("zena_custom_prompt");
        if (savedCustom) {
          setCustomPrompt(savedCustom);
        }
      }

      if (params.customPromptMode === "append" || params.customPromptMode === "replace") {
        setCustomPromptMode(params.customPromptMode);
      } else if (typeof window !== "undefined") {
        const savedMode = window.localStorage.getItem("zena_custom_prompt_mode");
        if (savedMode === "append" || savedMode === "replace") {
          setCustomPromptMode(savedMode as "append" | "replace");
        }
      }
      setKoeiroParam(params.koeiroParam ?? DEFAULT_PARAM);

      const restoredChatLog = params.chatLog ?? [];
      setChatLog(restoredChatLog);
      chatLogRef.current = restoredChatLog;
      if (restoredChatLog.length > 0) {
        const storedSessionId =
          (typeof params.sessionId === "string" && params.sessionId.trim()) ||
          window.localStorage.getItem(CURRENT_SESSION_STORAGE_KEY) ||
          "";
        if (storedSessionId) {
          setActiveSessionId(storedSessionId);
        } else {
          ensureActiveSessionId();
        }
      } else {
        setActiveSessionId(null);
      }
      setChatTextColor(params.chatTextColor ?? "#000000");
      setTextSpeed(params.textSpeed ?? 80);
      if (params.selectedModel) {
        if (params.selectedModel === "zena" || params.selectedModel === "qwen-27b") {
          initialModel = "qwen";
        } else if (params.selectedModel === "zena-google") {
          initialModel = "gemini-2.5-flash";
        } else {
          initialModel = params.selectedModel;
        }
        if (initialModel) {
          selectedModelRef.current = initialModel;
          setSelectedModel(initialModel);
        }
      }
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
      if (typeof params.chatFadeTimeout === "number") {
        setChatFadeTimeout(params.chatFadeTimeout);
      }
      if (params.cameraState) {
        setSavedCameraState(params.cameraState);
        // VRM 로드 완료 후 자동 적용되도록 예약
        viewer.setPendingCameraState(params.cameraState);
      }
    }

    // 앱 시작 직후 저장된 모델이 명시적으로 존재할 때만 조용히 백그라운드 사전 로딩(Warm-up) 호출
    // 저장된 기록이 없으면 강제로 qwen을 올리지 않고 그대로 내버려 둠
    if (!hasPreloadedInitialModelRef.current) {
      hasPreloadedInitialModelRef.current = true;
      if (initialModel) {
        preloadAndWarmupModel(initialModel, { silent: true });
      }
    }
  }, [viewer, preloadAndWarmupModel]);

  useEffect(() => {
    process.nextTick(() =>
      window.localStorage.setItem(
        "chatVRMParams",
        JSON.stringify({
          systemPrompt,
          customPrompt,
          customPromptMode,
          koeiroParam,
          chatLog,
          sessionId: currentSessionIdRef.current || null,
          chatTextColor,
          textSpeed,
          avatarZoom,
          voicePitch,
          voiceRate,
          avatarOpacity,
          chatBoxOpacity,
          chatFadeTimeout,
          selectedModel,
          isTtsEnabled,
          cameraState: savedCameraState,
        })
      )
    );
  }, [
    systemPrompt,
    customPrompt,
    customPromptMode,
    koeiroParam,
    chatLog,
    chatTextColor,
    textSpeed,
    avatarZoom,
    voicePitch,
    voiceRate,
    avatarOpacity,
    chatBoxOpacity,
    chatFadeTimeout,
    selectedModel,
    isTtsEnabled,
    savedCameraState,
  ]);

  const handleChangeChatLog = useCallback(
    (targetIndex: number, text: string) => {
      const newChatLog = chatLog.map((v: Message, i) => {
        return i === targetIndex ? { ...v, content: text } : v;
      });

      setChatLog(newChatLog);
    },
    [chatLog]
  );

  const handleFadeOut = useCallback(() => {
    if (viewer.model?.emoteController) {
      viewer.model.emoteController.playEmotion("neutral");
    }
    setIsSmalltalk(false);
    setAssistantMessage("");
  }, [viewer]);

  /**
   * 현재 대화를 SQLite에 저장하고 새 대화를 시작합니다 (0ms 즉시 초기화 & 백그라운드 안전 저장).
   */
  const handleSaveAndNewChat = useCallback(async () => {
    handleCancelChat();
    const prevSessId = currentSessionIdRef.current;
    setActiveSessionId(null);
    const currentLog = chatLogRef.current.length > 0 ? chatLogRef.current : chatLog;

    // 안내 문구 표시 (대화창 자막에 표시 후 자동 페이드아웃)
    const showNewSessionNotice = () => {
      setAssistantMessage("새 대화를 시작합니다.");
      setTimeout(() => {
        setAssistantMessage((prev) =>
          prev.includes("새 대화를 시작합니다.") ? "" : prev
        );
      }, 3000);
    };

    // 1. 화면 즉시 초기화 (0ms)
    setChatLog([]);
    chatLogRef.current = [];
    showNewSessionNotice();
    busRef.current?.postMessage({
      type: "SYNC_CHAT_LOG",
      messages: [],
      sessionId: null,
    } as ZenaBusEvent);

    // 2. 대화 기록이 있으면 백그라운드 비동기 저장
    if (currentLog.length > 0) {
      const targetId = prevSessId || `session_${Date.now()}`;
      fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: targetId,
          messages: currentLog,
        }),
      })
        .then(() => {
          busRef.current?.postMessage({
            type: "SESSION_SAVED",
            sessionId: targetId,
          } as ZenaBusEvent);
        })
        .catch((e) => console.error("3D 아바타 세션 저장 실패:", e));
    }
  }, [chatLog, handleCancelChat, setActiveSessionId]);

  /**
   * 과거 세션의 대화 내용을 불러와서 현재 대화로 이어합니다.
   */
  const handleLoadSession = useCallback((sessionMessages: Message[], sessionId?: string) => {
    setActiveSessionId(sessionId || null);
    setChatLog(sessionMessages);
    chatLogRef.current = sessionMessages;
    setAssistantMessage("");
    busRef.current?.postMessage({
      type: "SYNC_CHAT_LOG",
      messages: sessionMessages,
      sessionId: sessionId || null,
    } as ZenaBusEvent);
  }, [setActiveSessionId]);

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
    async (text: string, overrideMessages?: Message[], overrideProfile?: HermesProfileOverride, images?: string[]) => {
      const validKey = openAiKey || "zena-local-api-key-2026";
      const cleanText = text ? text.trim() : "";
      setIsSmalltalk(false);
      nextIdleSmalltalkTimeRef.current = Date.now() + 30000 + Math.random() * 20000;
      if (!cleanText) return;

      // [Fast-Path] 미디어 제어 명령은 답변/TTS/말풍선 없이 오직 OS 액션만 조용히 즉각 실행!
      // 이미지를 첨부한 메시지는 명령 단축 경로를 건너뛰고 모델에게 보낸다
      const directAction = images ? null : detectMediaIntent(cleanText);
      if (directAction) {
        console.log(`[MediaControl] 조용한 직통 제어 실행 (답변/TTS 생략): ${directAction}`);
        triggerMediaControl(directAction).catch((err) =>
          console.error("미디어 제어 에러:", err)
        );
        setChatProcessing(false);
        setAssistantMessage("");
        return;
      }

      // [Fast-Path] 새 대화 명령은 설정창의 '새 대화'와 동일하게 세션 보관 후 즉시 초기화!
      if (!images && isNewChatIntent(cleanText)) {
        console.log(`[ChatCommand] 새 대화 명령 감지 -> 자동 세션 보관 및 새 대화 시작`);
        await handleSaveAndNewChat();
        setChatProcessing(false);
        return;
      }




      // [Fast-Path] 좌우 찰랑 스웨이/크게 흔들기 명령 즉각 실행
      if (!images && /스웨이|좌우\s*흔들|찰랑|크게\s*흔들/i.test(cleanText)) {
        console.log("[MotionIntent] 좌우 스웨이 명령 감지 -> 좌우 찰랑 스웨이 발동");
        handleTriggerSexySway(2500);
        setChatProcessing(false);
        return;
      }

      // [Fast-Path] 체스트 웨이브/가슴 흔들기 명령 즉각 실행
      if (!images && /웨이브|가슴\s*흔들|체스트|바운스/i.test(cleanText)) {
        console.log("[MotionIntent] 체스트 웨이브 명령 감지 -> 체스트 웨이브 발동");
        handleTriggerChestWave(2600);
        setChatProcessing(false);
        return;
      }

      // [Fast-Path] 제로투 댄스/춤 명령은 즉시 댄스 모션 및 모드별 전용 대사 발동!
      if (!images && /제로투|춤춰|춤\s*춰|댄스/i.test(cleanText)) {
        console.log("[DanceIntent] 제로투 댄스 명령 감지 -> 제로투 댄스 발동");
        handleTriggerZeroTwo(6000);
        setChatProcessing(false);
        return;
      }

      // [Fast-Path] 모니터 끄기 명령은 디스플레이 절전 스크립트를 조용히 즉각 실행!
      if (!images && isMonitorOffIntent(cleanText)) {
        console.log(`[SystemControl] 모니터 끄기 명령 감지 -> 디스플레이 화면 끄기 실행`);
        triggerMonitorOff().catch((err) =>
          console.error("모니터 끄기 에러:", err)
        );
        setChatProcessing(false);
        setAssistantMessage("");
        return;
      }

      // [Fast-Path] SUNO 배치 (/곡공장, /한의원bgm): 곡수가 없으면 먼저 묻고, 답을 받은 뒤에만 실행
      if (!images) {
        const batch = readSunoBatchChat(cleanText, pendingSunoBatchRef.current);
        pendingSunoBatchRef.current = batch.type === "ask" ? batch.kind : null;
        if (batch.type !== "none") {
          const userLog: Message[] = [
            ...(chatLogRef.current.length > 0 ? chatLogRef.current : chatLog),
            { role: "user", content: cleanText },
          ];
          setChatLog(userLog);
          chatLogRef.current = userLog;
          let reply = "";
          if (batch.type === "launch") {
            setAssistantMessage("🎵 크레딧과 QFN 상태를 확인하고 시작하는 중...");
            reply = (await requestSunoBatch(batch.kind, { count: batch.count })).message;
          } else {
            reply = batch.message;
          }
          const doneLog: Message[] = [...userLog, { role: "assistant", content: reply }];
          setChatLog(doneLog);
          chatLogRef.current = doneLog;
          setAssistantMessage(reply);
          setChatProcessing(false);
          busRef.current?.postMessage({ type: "STREAM_END" } as ZenaBusEvent);
          return;
        }
      }

      // [Fast-Path] SUNO 작곡 미들웨어
      // 1) 진행 중인 초안(pendingSunoDraftRef)에 대한 승인 / 재생성 / 수정 / 취소 처리
      // 2) 신규 주문: 디폴트는 초안(제목·Style·가사) 먼저 출력 후 확인, 다곡/자동 요청은 확인 없이 즉시 생성
      const formatSunoDraftCard = (draft: any, lint: any, heading: string, diffText?: string) => {
        const techniques = Array.isArray(draft?.applied_techniques)
          ? draft.applied_techniques.map((t: string) => `- ${t}`).join("\n")
          : "";
        return [
          heading,
          `- **제목:** ${draft?.title || "Untitled"}`,
          `- **적용 프리셋:** \`${draft?.preset_id || "auto"}\` · **대비 점수:** \`${lint?.contrast_score ?? 100}/100\` · **버전:** \`v${draft?.version ?? 1}\` (\`${draft?.draft_id || "-"}\`)`,
          techniques ? `\n**적용 기법**\n${techniques}` : "",
          diffText ? `\n**수정 내역 (Diff)**\n\`\`\`diff\n${diffText}\n\`\`\`` : "",
          draft?.style_prompt ? `\n**영문 Style (${draft.style_prompt.length}/1000자)**\n\`\`\`text\n${draft.style_prompt}\n\`\`\`` : "",
          draft?.lyrics ? `\n**가사**\n\`\`\`text\n${draft.lyrics}\n\`\`\`` : "\n*(연주곡 Instrumental 모드 — 가사 없음)*",
          `\n> 이대로 Suno 생성하려면 **\`생성\`** (또는 \`진행\`/\`ok\`), 수정하려면 원하는 수정 사항(예: \`제목은 ...\`, \`프리코러스 1마디 정적 추가\`, \`안티드롭으로 바꿔줘\`), 아예 새로 뽑으려면 **\`다시\`**, 취소하려면 **\`취소\`**라고 말해줘!`,
        ]
          .filter(Boolean)
          .join("\n");
      };

      const sunoSlashMatch = !images ? cleanText.match(/^\/(?:작곡|수노|suno|음악)(?:\s+([\s\S]*))?$/i) : null;
      const sunoNaturalIntent =
        !images &&
        !sunoSlashMatch &&
        /(?:음악|노래|곡|배경음악|bgm)\s*(?:을|를|좀|하나|\d+\s*곡)?\s*(?:자동으로\s*)?(?:만들어|생성해|뽑아|작곡해)/i.test(cleanText) &&
        !cleanText.startsWith("/");

      if (!images && pendingSunoDraftRef.current && !sunoSlashMatch && !cleanText.startsWith("/")) {
        const pending = pendingSunoDraftRef.current;
        const t = cleanText.trim();
        const isApprove = /^(?:생성|진행|좋아|오케이|ok|okay|go|확정|승인|뽑아|만들어|이대로|ㄱㄱ|고)(?:해줘|해|하자|요|!|\.)*$/i.test(t);
        const isRegen = /^(?:다시|재생성|새로|다시\s*만들어|다시\s*짜|리롤)(?:줘|해줘|해|요|!|\.)*$/i.test(t);
        const isCancel = /^(?:취소|그만|패스|안할래|cancel|stop)(?:해줘|해|요|!|\.)*$/i.test(t);

        const baseLog: Message[] = [
          ...(chatLogRef.current.length > 0 ? chatLogRef.current : chatLog),
          { role: "user", content: cleanText },
        ];
        setChatLog(baseLog);
        chatLogRef.current = baseLog;

        if (isCancel) {
          pendingSunoDraftRef.current = null;
          const msg = "🎵 SUNO 작곡 초안 대기를 취소했어. 새로 만들고 싶을 때 `/작곡`으로 불러줘!";
          const nextLog: Message[] = [...baseLog, { role: "assistant", content: msg }];
          setChatLog(nextLog);
          chatLogRef.current = nextLog;
          setAssistantMessage(msg);
          setChatProcessing(false);
          busRef.current?.postMessage({ type: "STREAM_END" } as ZenaBusEvent);
          return;
        }

        try {
          if (isApprove) {
            setAssistantMessage("🎵 [SUNO 승인 완료] 공식 Suno MCP로 음원 생성 요청 중...");
            const genRes = await fetch("/api/workflows/suno/generate", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ draftId: pending.draftId, createOnly: true }),
            });
            const genData = await genRes.json();
            if (!genRes.ok || !genData.ok) throw new Error(genData.error || `HTTP ${genRes.status}`);
            pendingSunoDraftRef.current = null;
            const links = Array.isArray(genData.songUrls)
              ? genData.songUrls.map((u: string, i: number) => `${i + 1}. ${u}`).join("\n")
              : "";
            const msg = [
              `🎵 **Suno 공식 MCP 생성 요청 완료!** (\`${genData.draftId}\` v${genData.version})`,
              links ? `\n**Suno 바로 듣기 (다운로드 크레딧 0 차감)**\n${links}` : "",
              `\n> 1~2분 뒤 Suno에서 바로 들어보고, 마음에 드는 곡 ID를 알려주면 로컬(\`D:\\Artifact\\suno\`)로 받아줄게!`,
            ]
              .filter(Boolean)
              .join("\n");
            const nextLog: Message[] = [...baseLog, { role: "assistant", content: msg }];
            setChatLog(nextLog);
            chatLogRef.current = nextLog;
            setAssistantMessage(msg);
          } else if (isRegen) {
            setAssistantMessage("🎵 [SUNO 초안 재생성] 같은 주문으로 새로운 제목·스타일·가사를 다시 짜는 중...");
            const drRes = await fetch("/api/workflows/suno/draft", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ description: pending.order }),
            });
            const drData = await drRes.json();
            if (!drRes.ok || !drData.ok) throw new Error(drData.error || `HTTP ${drRes.status}`);
            pendingSunoDraftRef.current = { draftId: drData.draft.draft_id, order: pending.order };
            const msg = formatSunoDraftCard(drData.draft, drData.lint, "🎵 **SUNO 작곡 초안 다시 생성 완료! (검토 후 생성)**");
            const nextLog: Message[] = [...baseLog, { role: "assistant", content: msg }];
            setChatLog(nextLog);
            chatLogRef.current = nextLog;
            setAssistantMessage(msg);
          } else {
            setAssistantMessage("🎵 [SUNO 초안 수정] 요청한 부분만 정밀 패치 중...");
            const titleMatch = t.match(/제목[은는을]?\s*["'「『]?([^"'」』\n]+?)["'」』]?(?:으?로|로\s*바꿔|로\s*해)/i);
            const revRes = await fetch("/api/workflows/suno/revise", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                draftId: pending.draftId,
                instruction: t,
                titleOverride: titleMatch ? titleMatch[1].trim() : undefined,
              }),
            });
            const revData = await revRes.json();
            if (!revRes.ok || !revData.ok) throw new Error(revData.error || `HTTP ${revRes.status}`);
            const lastRev = revData.draft?.revision_history?.[revData.draft.revision_history.length - 1];
            const feedbackText = revData.feedback || lastRev?.reason || "요청한 수정 사항을 반영했어.";
            const msg = formatSunoDraftCard(
              revData.draft,
              revData.lint,
              `✅ **수정 완료! (v${revData.draft?.version ?? ""})**\n> 💬 **반영 내용:** ${feedbackText}`,
              lastRev?.diff_summary && lastRev.diff_summary !== "(no diff)" ? lastRev.diff_summary : undefined
            );
            const nextLog: Message[] = [...baseLog, { role: "assistant", content: msg }];
            setChatLog(nextLog);
            chatLogRef.current = nextLog;
            setAssistantMessage(msg);
          }
        } catch (err: any) {
          const errMsg = `⚠️ SUNO 초안 처리 중 오류: ${err?.message || String(err)}`;
          const nextLog: Message[] = [...baseLog, { role: "assistant", content: errMsg }];
          setChatLog(nextLog);
          chatLogRef.current = nextLog;
          setAssistantMessage(errMsg);
        } finally {
          setChatProcessing(false);
          busRef.current?.postMessage({ type: "STREAM_END" } as ZenaBusEvent);
        }
        return;
      }

      if (sunoSlashMatch || sunoNaturalIntent) {
        const sunoOrder = (sunoSlashMatch ? (sunoSlashMatch[1] || "") : cleanText).trim();
        const pushSunoReply = (reply: string) => {
          const log: Message[] = [
            ...(chatLogRef.current.length > 0 ? chatLogRef.current : chatLog),
            { role: "user", content: cleanText },
            { role: "assistant", content: reply },
          ];
          setChatLog(log);
          chatLogRef.current = log;
          setAssistantMessage(reply);
          setChatProcessing(false);
          busRef.current?.postMessage({ type: "STREAM_END" } as ZenaBusEvent);
        };

        if (!sunoOrder) {
          pushSunoReply(
            "🎵 어떤 음악을 만들지 장르·주제·분위기를 적어줘!\n- 1곡 확인 후 생성(기본): `/작곡 비 오는 새벽 혼자 드라이브하는 아련한 시티팝`\n- 확인 없이 자동 다곡 생성: `/작곡 한의원 대금 명상곡 3곡 자동으로 뽑아줘`"
          );
          return;
        }

        const pendingLog: Message[] = [
          ...(chatLogRef.current.length > 0 ? chatLogRef.current : chatLog),
          { role: "user", content: cleanText },
        ];
        setChatLog(pendingLog);
        chatLogRef.current = pendingLog;

        // 다곡 요청("3곡", "5곡") 또는 "자동으로 / 확인 없이 / 바로 생성 / --auto" → 확인 단계 생략 후 즉시 생성
        const countMatch = sunoOrder.match(/(\d+)\s*곡/);
        const batchCount = countMatch ? Math.min(10, Math.max(1, Number(countMatch[1]))) : 1;
        const isAutoSkipConfirm =
          batchCount > 1 || /(?:자동으로|확인\s*없이|바로\s*(?:생성|뽑)|--auto)/i.test(sunoOrder);

        try {
          if (isAutoSkipConfirm) {
            pendingSunoDraftRef.current = null;
            const results: string[] = [];
            for (let i = 1; i <= batchCount; i++) {
              setAssistantMessage(
                `🎵 [SUNO 자동 생성 ${i}/${batchCount}] 최적 프리셋 컴파일 → 공식 Suno MCP 요청 중...`
              );
              const sunoRes = await fetch("/api/generate/music", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ description: sunoOrder, download: false }),
              });
              const data = await sunoRes.json();
              if (!sunoRes.ok || data.error) throw new Error(data.error || `HTTP ${sunoRes.status}`);
              const links = Array.isArray(data.songUrls) ? data.songUrls.join(" / ") : "";
              results.push(`**${i}. ${data.title || "Untitled"}** (\`${data.presetId}\`) — ${links}`);
            }
            const replyLines = [
              `🎵 **SUNO 자동 생성 완료 (${batchCount}곡 요청 · 확인 단계 생략 · 다운로드 크레딧 0 차감)**`,
              "",
              ...results,
              `\n> 1~2분 뒤 Suno에서 바로 들어보고, 마음에 드는 곡 ID를 알려주면 로컬(\`D:\\Artifact\\suno\`)로 받아줄게!`,
            ].join("\n");
            const doneLog: Message[] = [...pendingLog, { role: "assistant", content: replyLines }];
            setChatLog(doneLog);
            chatLogRef.current = doneLog;
            setAssistantMessage(replyLines);
          } else {
            // 디폴트: 초안(제목·Style·가사) 먼저 출력 후 사용자 확인/수정/재생성 대기
            setAssistantMessage(
              "🎵 [SUNO 초안 설계] 최적 장르 프리셋 매칭 → 영문 Style & v2.0 감성 가사 작성 → Linter 검수 중..."
            );
            const drRes = await fetch("/api/workflows/suno/draft", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ description: sunoOrder }),
            });
            const drData = await drRes.json();
            if (!drRes.ok || !drData.ok) throw new Error(drData.error || `HTTP ${drRes.status}`);
            pendingSunoDraftRef.current = { draftId: drData.draft.draft_id, order: sunoOrder };
            const replyLines = formatSunoDraftCard(
              drData.draft,
              drData.lint,
              "🎵 **SUNO 작곡 초안 준비 완료! (Suno 전송 전 검토 단계)**"
            );
            const doneLog: Message[] = [...pendingLog, { role: "assistant", content: replyLines }];
            setChatLog(doneLog);
            chatLogRef.current = doneLog;
            setAssistantMessage(replyLines);
          }
        } catch (err: any) {
          const errMsg = `⚠️ SUNO 작곡 미들웨어 오류: ${err?.message || String(err)}`;
          const errLog: Message[] = [...pendingLog, { role: "assistant", content: errMsg }];
          setChatLog(errLog);
          chatLogRef.current = errLog;
          setAssistantMessage(errMsg);
        } finally {
          setChatProcessing(false);
          busRef.current?.postMessage({ type: "STREAM_END" } as ZenaBusEvent);
        }
        return;
      }

      // [Fast-Path] "둘 다 켜져 있어, 어디서 그릴까?"에 대한 답이면 보류된 이미지 요청을 그 노드로 실행
      let genTrigger = detectGenerationTrigger(cleanText);
      let forcedNode: ImageNode | undefined;
      let forcedEngine: { choice: EngineChoice; installed: LoraInfo[] | null } | undefined;
      if (!images && pendingImageRef.current) {
        const pending = pendingImageRef.current;
        pendingImageRef.current = null;
        if (pending.stage === "node") {
          const choice = parseNodeChoice(cleanText);
          if (choice) {
            genTrigger = { isTrigger: true, type: "image", cleanPrompt: pending.cleanPrompt };
            forcedNode = choice;
          }
        } else {
          const engineChoice = parseEngineChoice(cleanText, pending.letters);
          if (engineChoice) {
            genTrigger = { isTrigger: true, type: "image", cleanPrompt: pending.cleanPrompt };
            forcedNode = "3090";
            forcedEngine = { choice: engineChoice, installed: pending.installed };
          }
        }
      }

      // [Fast-Path] 미디어 직통 생성 트리거: /영상 -> 5090 고정, /이미지 -> 노드 지정/접속 상태로 선택
      if (!images && genTrigger.isTrigger && genTrigger.type) {
        console.log(`[Fast-Path/Index] 미디어 직통 생성 트리거 감지 (${genTrigger.type}): ${genTrigger.cleanPrompt}`);
        const isVideo = genTrigger.type === "video";

        // 프롬프트 본문이 비어있는 경우 친절하게 안내
        if (!genTrigger.cleanPrompt) {
          const emptyGuide = isVideo
            ? "어떤 영상을 만들지 프롬프트를 함께 적어줘! (예: /영상 신카이 마코토 감성의 푸른 하늘과 언덕)"
            : "어떤 이미지를 만들지 프롬프트를 함께 적어줘! (예: /이미지! 사이버펑크 도시의 네온 야경)";
          setAssistantMessage(`💡 ${emptyGuide}`);
          return;
        }

        // 렌더 노드 결정
        let imageNode: ImageNode = "3090";
        let promptText = genTrigger.cleanPrompt;
        const pushQuickReply = (reply: string) => {
          const log: Message[] = [
            ...(chatLogRef.current.length > 0 ? chatLogRef.current : chatLog),
            { role: "user", content: cleanText },
            { role: "assistant", content: reply },
          ];
          setChatLog(log);
          chatLogRef.current = log;
          setAssistantMessage(reply);
        };
        if (isVideo) {
          const st = await fetchImageNodeStatus();
          if (st && !st["5090"].available) {
            pushQuickReply("⚠️ 영상은 5090 렌더팜에서만 만들 수 있는데 지금 B컴이 꺼져 있어. B컴을 켠 뒤 다시 요청해줘.");
            return;
          }
        } else if (forcedNode) {
          imageNode = forcedNode;
        } else {
          const explicit = detectExplicitImageNode(promptText);
          promptText = explicit.cleanPrompt || promptText;
          if (explicit.node) {
            imageNode = explicit.node;
          } else {
            const picked = pickImageNode(await fetchImageNodeStatus());
            if (!picked) {
              pendingImageRef.current = { stage: "node", cleanPrompt: promptText };
              pushQuickReply(NODE_CHOICE_QUESTION);
              return;
            }
            imageNode = picked;
          }
        }
        const is5090Image = !isVideo && imageNode === "5090";

        // 3090이면 엔진 프리셋 + 추가 LoRA 결정 (프롬프트에 엔진이 적혀 있으면 묻지 않음)
        let engineSel = forcedEngine;
        if (!isVideo && !is5090Image && !engineSel) {
          const explicitPreset = detectExplicitPreset(promptText);
          const installed = await fetchLoras();
          if (explicitPreset) {
            engineSel = { choice: { preset: explicitPreset, extra: [] }, installed };
          } else {
            const letters = buildLoraLetters(installed || []);
            pendingImageRef.current = { stage: "engine", cleanPrompt: promptText, letters, installed };
            pushQuickReply(buildEngineQuestion(letters));
            return;
          }
        }

        const baseOptimized = optimizePrompt(promptText, genTrigger.type);
        const resolved =
          !isVideo && !is5090Image && engineSel
            ? resolveEngineRequest(engineSel.choice, baseOptimized.visualPrompt, promptText, baseOptimized.aspectRatio, engineSel.installed)
            : null;
        const optimized = resolved
          ? { ...baseOptimized, visualPrompt: resolved.prompt, aspectRatio: resolved.aspectRatio as typeof baseOptimized.aspectRatio }
          : baseOptimized;
        const engineName3090 = resolved ? engineLabel(resolved.engine) : "FLUX.2 klein 4B";
        const activeSessId = ensureActiveSessionId();

        // 1. 대화창 처리 중 상태 활성화 (페이드아웃 차단 & 아바타 상태 표시)
        stopActiveTts();
        setChatProcessing(true);

        // 사용자 메시지 추가
        const newLog: Message[] = [
          ...(chatLogRef.current.length > 0 ? chatLogRef.current : chatLog),
          { role: "user", content: cleanText },
        ];
        setChatLog(newLog);
        chatLogRef.current = newLog;

        const noticeVoice = isVideo
          ? "B컴 5090 렌더팜으로 비디오 생성을 시작했어. 80초 정도 걸리니까 조금만 기다려."
          : is5090Image
          ? "5090 렌더팜에 H3 이미지로 요청했어. 금방 완성되니까 기다려봐."
          : "3090 이미지 스튜디오로 요청했어. 금방 완성되니까 기다려봐.";

        const displayNotice = isVideo
          ? `🎬 [RTX 5090 렌더팜] MiniMax-H3 비디오+오디오 생성 중...\n(B컴 32GB 연산 슬레이브 가동 중, 약 80초 소요)`
          : is5090Image
          ? `🎨 [RTX 5090 렌더팜] MiniMax-H3 초고화질 이미지 생성 중...\n(약 10~20초 소요)`
          : `🎨 [3090 이미지 스튜디오] ${resolved?.summary || engineName3090} 이미지 생성 중...\n(로컬 RTX 3090 Ti, 약 5~25초 소요)`;

        setAssistantMessage(displayNotice);

        if (isTtsEnabledRef.current && viewer?.model) {
          fetchAudio(
            {
              message: noticeVoice,
              speakerX: 0,
              speakerY: 0,
              style: "talk",
            },
            "",
            voicePitch,
            voiceRate
          ).then((audioBuffer) => {
            if (audioBuffer && viewer?.model) {
              setIsSpeaking(true);
              viewer.model.speak(audioBuffer, {
                expression: "relaxed",
                talk: {
                  style: "talk",
                  speakerX: 0,
                  speakerY: 0,
                  message: noticeVoice,
                },
              }).finally(() => {
                setIsSpeaking(false);
              });
            }
          }).catch(() => {});
        }

        // 비동기 렌더링 호출
        fetch("/api/generate/direct", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            task: optimized,
            node: isVideo ? "5090" : imageNode,
            ...(resolved ? { engine: resolved.engine, loras: resolved.loras, negativePrompt: resolved.negativePrompt } : {}),
          }),
        })
          .then((res) => res.json())
          .then(async (data) => {
            if (data.success) {
              const finVoice = isVideo
                ? "영상 렌더링 끝났어! 워크스페이스를 열어서 확인해 봐."
                : "이미지 완성됐어! 워크스페이스를 열어서 확인해 봐.";

              const nodeLabel = data.node === "3090" ? "RTX 3090 Ti" : "RTX 5090";
              const finDisplay = isVideo
                ? `✨ [${nodeLabel} 생성 완료] 비디오 생성이 완료되었습니다!\n워크스페이스를 열어 아티팩트를 확인합니다.`
                : `✨ [${nodeLabel} 생성 완료] 이미지 생성이 완료되었습니다!\n워크스페이스를 열어 아티팩트를 확인합니다.`;

              setAssistantMessage(finDisplay);

              if (isTtsEnabledRef.current && viewer?.model) {
                fetchAudio(
                  {
                    message: finVoice,
                    speakerX: 0,
                    speakerY: 0,
                    style: "talk",
                  },
                  "",
                  voicePitch,
                  voiceRate
                ).then((audioBuffer) => {
                  if (audioBuffer && viewer?.model) {
                    setIsSpeaking(true);
                    viewer.model.speak(audioBuffer, {
                      expression: "happy",
                      talk: {
                        style: "talk",
                        speakerX: 0,
                        speakerY: 0,
                        message: finVoice,
                      },
                    }).finally(() => {
                      setIsSpeaking(false);
                    });
                  }
                }).catch(() => {});
              }

              // 세션에 어시스턴트 메시지 추가
              const doneLog: Message[] = [
                ...newLog,
                { role: "assistant", content: `✨ **[${nodeLabel} 생성 완료]** ${isVideo ? "영상" : "이미지"} 렌더링이 완료되었습니다. 워크스페이스 아티팩트에서 확인하세요.` },
              ];
              setChatLog(doneLog);
              chatLogRef.current = doneLog;
              busRef.current?.postMessage({
                type: "SYNC_CHAT_LOG",
                messages: doneLog,
                sessionId: activeSessId,
              } as ZenaBusEvent);
              fetch("/api/sessions", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  id: activeSessId,
                  messages: doneLog,
                }),
              })
                .then(() => {
                  busRef.current?.postMessage({
                    type: "SESSION_SAVED",
                    sessionId: activeSessId,
                  } as ZenaBusEvent);
                })
                .catch((err) => console.error("세션 DB 자동 저장 실패:", err));

              // 2. 최신 미디어 아티팩트 목록에서 생성된 파일 조회
              let targetArtifact: Artifact | null = null;
              const is3090 = data.node === "3090";
              const genFile: string | undefined = data?.data?.media?.[0]?.filename;
              try {
                const mResp = await fetch("/api/artifacts/media");
                if (mResp.ok) {
                  const mData = await mResp.json();
                  if (mData.artifacts && mData.artifacts.length > 0) {
                    // 방금 만든 파일을 우선 매칭 (5090·3090 목록이 합쳐져 있으므로)
                    targetArtifact =
                      (genFile && mData.artifacts.find((a: Artifact) => a.metadata?.filename === genFile)) ||
                      mData.artifacts[0];
                  }
                }
              } catch (e) {
                console.warn("[Fast-Path] 미디어 아티팩트 목록 로드 실패:", e);
              }

              // 2-1. 목록 갱신 지연 시 반환된 결과로부터 즉시 Fallback 아티팩트 합성
              if (!targetArtifact) {
                const fn = genFile || (isVideo ? "H3_video.mp4" : is3090 ? "klein4b.png" : "H3_image.png");
                const sub = isVideo ? "video" : "image";
                const ext = fn.split(".").pop() || (isVideo ? "mp4" : "png");
                const streamPath = `/api/artifacts/stream?path=${encodeURIComponent(`${sub}/${fn}`)}`;
                targetArtifact = {
                  id: is3090 ? `media-3090-${sub}-${fn}` : `media-${sub}-${fn}`,
                  title: fn,
                  type: isVideo ? "video" : "image",
                  category: isVideo ? "video" : "image",
                  language: ext,
                  content: is3090 ? `${streamPath}&src=3090` : streamPath,
                  createdAt: new Date().toISOString(),
                  metadata: {
                    filename: fn,
                    modelUsed: isVideo ? "MiniMax-H3 FL2VA" : is3090 ? "FLUX.2 klein 4B (3090 Ti)" : "MiniMax-H3 Image",
                    renderNode: is3090 ? "RTX 3090 Ti" : "RTX 5090",
                    resolution: is3090 ? "~1 MP" : optimized.resolution || (isVideo ? "1080p (25fps)" : "2K"),
                  },
                };
              }

              currentArtifactRef.current = targetArtifact;

              // 3. localStorage에 영속화하여 워크스페이스 창 로드/포커스 시 100% 자동 오픈 보장
              if (typeof window !== "undefined" && targetArtifact) {
                try {
                  localStorage.setItem("zena_auto_open_artifact", JSON.stringify(targetArtifact));
                  localStorage.setItem("zena_force_canvas_open", "true");
                } catch (e) {
                  console.warn("[Fast-Path] localStorage 저장 실패:", e);
                }
              }

              // 4. 워크스페이스 창 열기 & 아티팩트 캔버스 다중 버스트 브로드캐스팅 (경쟁 상태 완벽 방지)
              if (typeof window !== "undefined") {
                const api = (window as any).electronAPI;
                if (api && typeof api.openWorkspace === "function") {
                  console.log("[Fast-Path] Electron 워크스페이스 창 오픈");
                  api.openWorkspace();
                } else {
                  console.log("[Fast-Path] 브라우저 새 탭으로 워크스페이스 오픈");
                  window.open("/chat", "_blank");
                }
              }

              if (targetArtifact) {
                const sendArtifactOpen = () => {
                  busRef.current?.postMessage({
                    type: "ARTIFACT_OPEN",
                    payload: targetArtifact,
                  } as ZenaBusEvent);
                };
                sendArtifactOpen();
                setTimeout(sendArtifactOpen, 400);
                setTimeout(sendArtifactOpen, 1000);
                setTimeout(sendArtifactOpen, 2000);
              }
            } else {
              setAssistantMessage(`❌ [RTX 5090 실패] ${data.error || "렌더링에 실패했습니다."}`);
            }
          })
          .catch((err) => {
            setAssistantMessage(`❌ [B컴 5090 연결 실패] ${err.message}`);
          })
          .finally(() => {
            setChatProcessing(false);
          });

        return;
      }


      stopActiveTts();
      setChatProcessing(true);
      setCurrentTps(null);
      currentTpsRef.current = null;
      busRef.current?.postMessage({
        type: "TPS_UPDATE",
        tps: null,
      } as ZenaBusEvent);
      setAssistantMessage("");


      const userMsg: Message = { role: "user", content: cleanText, ...(images ? { images } : {}) };
      let messageLog: Message[];
      if (overrideMessages && overrideMessages.length > 0) {
        messageLog = overrideMessages;
      } else {
        const currentLog = chatLogRef.current.length > 0 ? chatLogRef.current : chatLog;
        messageLog = [...currentLog, userMsg];
      }
      setChatLog(messageLog);
      chatLogRef.current = messageLog;

      const activeSessId = ensureActiveSessionId();

      // 와이드 워크스페이스로 user 메시지 동기화 및 스트리밍 시작 알림
      busRef.current?.postMessage({
        type: "MSG_CREATED",
        message: userMsg,
      } as ZenaBusEvent);
      busRef.current?.postMessage({
        type: "SYNC_CHAT_LOG",
        messages: messageLog,
        sessionId: activeSessId,
      } as ZenaBusEvent);
      busRef.current?.postMessage({ type: "STREAM_START" } as ZenaBusEvent);

      // Hermes(LLM) 전송용: 최근 대화 슬라이싱 (Jinja 템플릿 'No user query' 에러 방지를 위해 반드시 user로 시작 보장)
      let recentMessages = messageLog.slice(-14);
      while (recentMessages.length > 0 && recentMessages[0].role !== "user") {
        recentMessages.shift();
      }
      if (recentMessages.length === 0) {
        recentMessages = [userMsg];
      }

      const messages: Message[] = [
        {
          role: "system",
          content: getEffectiveSystemPrompt(),
        },
        ...recentMessages,
      ];

      const abortController = new AbortController();
      abortControllerRef.current = abortController;

      const ttsAbortController = new AbortController();
      ttsAbortControllerRef.current = ttsAbortController;
      const myTtsSessionId = ++ttsSessionIdRef.current;

      // LM Studio 모델 안전 호출: 기존 모델 언로드 및 VRAM 안정화 대기 (5초)
      try {
        const prepRes = await fetch("/api/models/prepare", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ modelId: selectedModel }),
          signal: abortController.signal,
        });
        if (prepRes.ok) {
          const prepData = await prepRes.json();
          if (prepData.needWait) {
            const waitTime = prepData.waitSeconds || 2;
            const unloaded = prepData.unloadedModels?.join(", ") || "기존 모델";
            for (let i = waitTime; i > 0; i--) {
              if (abortController.signal.aborted) break;
              setAssistantMessage(`⏳ [VRAM 보호] ${unloaded} 언로드 완료. VRAM 정리 중... (${i}초 후 새 모델 호출)`);
              await new Promise((r) => setTimeout(r, 1000));
            }
            if (!abortController.signal.aborted) {
              setAssistantMessage("");
            }
          }
        }
      } catch (err) {
        console.warn("모델 언로드/준비 사전 체크 실패:", err);
      }

      if (abortController.signal.aborted) {
        setChatProcessing(false);
        abortControllerRef.current = null;
        if (ttsAbortControllerRef.current === ttsAbortController) {
          ttsAbortController.abort();
          ttsAbortControllerRef.current = null;
        }
        busRef.current?.postMessage({ type: "STREAM_END" } as ZenaBusEvent);
        return;
      }

      const stream = await getChatResponseStream(
        messages,
        validKey,
        selectedModel,
        abortController.signal,
        undefined,
        (tps) => {
          setCurrentTps(tps);
          currentTpsRef.current = tps;
          busRef.current?.postMessage({
            type: "TPS_UPDATE",
            tps: tps,
          } as ZenaBusEvent);
        },
        overrideProfile ?? profileOverrideRef.current
      ).catch(
        (e) => {
          if (e?.name !== "AbortError") console.error(e);
          return null;
        }
      );
      if (stream == null || abortController.signal.aborted) {
        setChatProcessing(false);
        abortControllerRef.current = null;
        if (ttsAbortControllerRef.current === ttsAbortController) {
          ttsAbortController.abort();
          ttsAbortControllerRef.current = null;
        }
        busRef.current?.postMessage({ type: "STREAM_END" } as ZenaBusEvent);
        return;
      }

      const reader = stream.getReader();
      activeReaderRef.current = reader;
      let receivedMessage = "";
      let displayedMessage = "";
      let emotionApplied = false;
      let currentEmotion = "neutral";
      const executedActions = new Set<string>();

      // 선행 TTS 프리페치 파이프라인 변수: 첫 문장 완결 즉시 백그라운드 선행 합성
      let earlyAudioPromise: Promise<ArrayBuffer | null> | null = null;
      let earlyPrefetchSent = false;
      let prefetchedSentence = "";
      
      // 아바타 말풍선 타이핑 효과 비동기 큐 러너 (네트워크 스트림 수신 블로킹 완전 방지)
      let targetText = "";
      let isTypingRunning = false;

      const runTypingQueue = async () => {
        if (isTypingRunning) return;
        isTypingRunning = true;

        while (displayedMessage.length < targetText.length) {
          if (abortController.signal.aborted || ttsAbortController.signal.aborted) break;

          // 사용자가 설정한 텍스트 출력 속도(textSpeed ms)를 그대로 존중
          const currentSpeed = textSpeed;

          const char = targetText[displayedMessage.length];
          displayedMessage += char;
          setAssistantMessage(displayedMessage);

          if (currentSpeed > 0) {
            let charDelay = currentSpeed;
            // 문장 부호(마침표, 쉼표 등)에서는 자연스러운 쉼 호흡 부여
            if (/[.。！？\?\!，,、\n]/.test(char)) {
              charDelay = Math.min(currentSpeed * 1.5, 300);
            }

            if (viewer.model) {
              if (char.trim()) {
                viewer.model.visualSpeak(char, charDelay * 0.7);
              } else {
                viewer.model.stopVisualSpeak();
              }
            }

            await new Promise((resolve) => setTimeout(resolve, charDelay));
          }
        }

        isTypingRunning = false;
      };

      try {
        while (true) {
          if (abortController.signal.aborted) break;
          const { done, value } = await reader.read();
          if (done || abortController.signal.aborted) break;

          receivedMessage += value;
          
          // 와이드 워크스페이스 창으로 0ms 지연 없이 즉각 실시간 델타 브로드캐스트 (네이티브 TPS 보장 - 무조건 한번에 출력)
          busRef.current?.postMessage({
            type: "STREAM_DELTA",
            delta: value,
          } as ZenaBusEvent);

          // 1. 모든 완성된 태그 처리 (미디어 액션, 감정 표정)
          const tagMatches = receivedMessage.match(/\[(.*?)\]/g);
          if (tagMatches) {
            tagMatches.forEach((tag) => {
              const rawTag = tag.replace(/[\[\]]/g, "").trim();

              // 미디어 액션 태그 처리 (예: action:media_next)
              if (rawTag.startsWith("action:media_") || rawTag.startsWith("action:")) {
                const actionName = rawTag.replace(/^action:/, "");
                if (!executedActions.has(actionName)) {
                  executedActions.add(actionName);
                  triggerMediaControl(actionName);
                }
              } else if (!emotionApplied) {
                // 감정 태그 처리
                handleEmotionChange(rawTag);
                currentEmotion = rawTag;
                emotionApplied = true;
              }
            });
          }

          // 2. 대화창 표시용 텍스트 정제
          const cleanText = cleanDisplayMessage(receivedMessage, true);
          targetText = cleanText;

          // 2.5. 선행 TTS 프리페치 파이프라인: LLM이 첫 문장 종결(마침표/물음표/느낌표/줄바꿈)을 출력한 즉시 백그라운드 선행 합성 개시
          if (
            !earlyPrefetchSent &&
            isTtsEnabledRef.current &&
            viewer?.model &&
            !abortController.signal.aborted &&
            !ttsAbortController.signal.aborted
          ) {
            const rawTtsText = cleanTtsSpeech(cleanDisplayMessage(receivedMessage, false));
            // 문장 종결 부호([.!?] 또는 줄바꿈)를 만났는지 검사
            const sentenceMatch = rawTtsText.match(/^([^.!?\n]+[.!?]|\S[^\n]*\n)/);
            if (sentenceMatch) {
              const candidate = sentenceMatch[1].trim();
              if (candidate.length >= 3) {
                earlyPrefetchSent = true;
                prefetchedSentence = candidate;
                console.log(`[TTS Early Prefetch] 첫 문장 조기 합성 파이프라인 가동: "${candidate}"`);
                earlyAudioPromise = fetchAudio(
                  {
                    message: candidate,
                    speakerX: 0,
                    speakerY: 0,
                    style: "talk",
                  },
                  "",
                  voicePitch,
                  voiceRate,
                  ttsAbortController.signal
                ).catch((err) => {
                  if (err?.name !== "AbortError") {
                    console.warn("[TTS Early Prefetch] 조기 합성 실패 (fallback 예정):", err);
                  }
                  return null;
                });
              }
            }
          }

          // 3. 아바타 말풍선 타이핑 효과
          if (textSpeed === 0) {
            displayedMessage = cleanText;
            setAssistantMessage(displayedMessage);
            viewer.model?.stopVisualSpeak();
          } else {
            runTypingQueue();
          }
        }

        if (!abortController.signal.aborted) {
          // 스트림 수신 종료 즉시 워크스페이스로 먼저 STREAM_END 브로드캐스트 (단 1회)
          // -> 워크스페이스는 아바타 텍스트 출력 속도에 영향받지 않고 즉시 100% 한 번에 출력 완료!
          const finalCleanForWorkspace = cleanDisplayMessage(receivedMessage, false);
          const isMediaControlOnly =
            executedActions.size > 0 || Boolean(detectMediaIntent(cleanText));

          if (!isMediaControlOnly) {
            const finalCleanForSave = cleanDisplayMessage(receivedMessage);
            const finalLogForSave: Message[] = [
              ...messageLog,
              { role: "assistant", content: finalCleanForSave },
            ];
            busRef.current?.postMessage({
              type: "STREAM_END",
              fullText: finalCleanForWorkspace,
              sessionId: activeSessId,
            } as ZenaBusEvent);
            fetch("/api/sessions", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                id: activeSessId,
                messages: finalLogForSave,
              }),
            })
              .then(() => {
                busRef.current?.postMessage({
                  type: "SESSION_SAVED",
                  sessionId: activeSessId,
                } as ZenaBusEvent);
              })
              .catch((err) => console.error("세션 DB 자동 저장 실패:", err));
          }

          targetText = finalCleanForWorkspace;

          if (textSpeed === 0) {
            displayedMessage = targetText;
            setAssistantMessage(displayedMessage);
            viewer.model?.stopVisualSpeak();
          } else {
            // textSpeed > 0: TTS와 겹쳐 실행되도록 잔여 타이핑은 백그라운드 비동기로 진행
            void (async () => {
              while (
                displayedMessage.length < targetText.length &&
                !abortController.signal.aborted &&
                !ttsAbortController.signal.aborted
              ) {
                await runTypingQueue();
                await new Promise((resolve) => setTimeout(resolve, 20));
              }
              if (!abortController.signal.aborted && !ttsAbortController.signal.aborted) {
                displayedMessage = targetText;
                setAssistantMessage(displayedMessage);
              }
              viewer.model?.stopVisualSpeak();
            })();
          }
        }
      } catch (e: any) {
        setChatProcessing(false);
        if (e?.name !== "AbortError") {
          console.error(e);
        }
      } finally {
        activeReaderRef.current = null;
        try {
          reader.releaseLock();
        } catch (_) {}
        if (textSpeed === 0 || abortController.signal.aborted) {
          viewer.model?.stopVisualSpeak();
        }
      }

      if (abortController.signal.aborted) {
        setChatProcessing(false);
        abortControllerRef.current = null;
        if (ttsAbortControllerRef.current === ttsAbortController) {
          ttsAbortController.abort();
          ttsAbortControllerRef.current = null;
        }

        // 중지된 시점까지 타이핑/수신된 텍스트 추출 (미완성 감정 태그 및 지문 제거)
        const interruptedMessage = cleanDisplayMessage(
          displayedMessage || receivedMessage
        );

        if (interruptedMessage) {
          setAssistantMessage(interruptedMessage);
          const messageLogAssistant: Message[] = [
            ...messageLog,
            { role: "assistant", content: interruptedMessage },
          ];
          setChatLog(messageLogAssistant);
          chatLogRef.current = messageLogAssistant;

          const curSessId = ensureActiveSessionId();

          // 워크스페이스로도 중지된 시점까지의 텍스트 전달
          busRef.current?.postMessage({
            type: "STREAM_END",
            fullText: interruptedMessage,
            sessionId: curSessId,
          } as ZenaBusEvent);
          busRef.current?.postMessage({
            type: "SYNC_CHAT_LOG",
            messages: messageLogAssistant,
            sessionId: curSessId,
          } as ZenaBusEvent);

          // 세션 DB 자동 저장
          fetch("/api/sessions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              id: curSessId,
              messages: messageLogAssistant,
            }),
          })
            .then(() => {
              busRef.current?.postMessage({
                type: "SESSION_SAVED",
                sessionId: curSessId,
              } as ZenaBusEvent);
            })
            .catch((err) => console.error("세션 DB 저장 실패:", err));
        } else {
          busRef.current?.postMessage({ type: "STREAM_END" } as ZenaBusEvent);
        }
        return;
      }

      // 미디어 액션 태그가 LLM 답변에서 누락되었을 경우 사용자 입력 기반 안전망 (Intent Fallback)
      if (executedActions.size === 0) {
        const fallbackAction = detectMediaIntent(cleanText);
        if (fallbackAction) {
          console.log(`[MediaControl] LLM 태그 누락 감지 -> 사용자 발화 기반 자동 트리거: ${fallbackAction}`);
          executedActions.add(fallbackAction);
          triggerMediaControl(fallbackAction);
        }
      }

      // [사용자 규칙] 미디어 제어 명령은 답변도 하지 말고 대화 기록에도 일절 남기지 않음
      if (executedActions.size > 0) {
        console.log("[MediaControl] 미디어 제어 실행 완료 -> 대화 기록 미저장 & 무음 처리");
        setChatProcessing(false);
        abortControllerRef.current = null;
        if (ttsAbortControllerRef.current === ttsAbortController) {
          ttsAbortController.abort();
          ttsAbortControllerRef.current = null;
        }
        setAssistantMessage("");
        viewer.model?.stopVisualSpeak();
        // 이번 턴에 들어갔던 user 메시지를 대화 기록에서 깨끗하게 제거하여 이전 상태 복원
        const revertedLog = messageLog.slice(0, -1);
        setChatLog(revertedLog);
        chatLogRef.current = revertedLog;
        busRef.current?.postMessage({
          type: "SYNC_CHAT_LOG",
          messages: revertedLog,
          sessionId: currentSessionIdRef.current,
        } as ZenaBusEvent);
        busRef.current?.postMessage({ type: "STREAM_END" } as ZenaBusEvent);
        return;
      }

      // 최종 대화 로그 저장 (태그 및 의태어/표정 지문 제거)
      const finalCleanMessage = cleanDisplayMessage(receivedMessage);

      const messageLogAssistant: Message[] = [
        ...messageLog,
        { role: "assistant", content: finalCleanMessage },
      ];

      setChatLog(messageLogAssistant);
      chatLogRef.current = messageLogAssistant;


      // 워크스페이스로 전체 대화 동기화 전송 (STREAM_END는 스트림 종료 시 단 1회만 전송됨)
      busRef.current?.postMessage({
        type: "SYNC_CHAT_LOG",
        messages: messageLogAssistant,
        sessionId: activeSessId,
      } as ZenaBusEvent);

      // 코드 블록 발견 시 아티팩트 자동 추출 및 브로드캐스트
      const codeMatch = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/.exec(finalCleanMessage);
      if (codeMatch) {
        const lang = codeMatch[1].toLowerCase() || "code";
        const artifact: Artifact = {
          id: `art-${Date.now()}`,
          title: `${lang.toUpperCase()} 스크립트 아티팩트`,
          type: lang === "html" ? "html" : "code",
          language: lang,
          content: codeMatch[2],
          createdAt: new Date().toISOString(),
        };
        busRef.current?.postMessage({
          type: "ARTIFACT_OPEN",
          payload: artifact,
        } as ZenaBusEvent);
      }

      // 3D 아바타 음성 발화: 지문, 의태어, 코드, 마크다운 기호, 이모지 등을 배제하고 순수 대사만 최대 3문장까지 브리핑
      const cleanSummary = cleanTtsSpeech(finalCleanMessage);
      let summaryTts = cleanSummary;
      const sentences = cleanSummary
        .split(/(?<=[.?!])\s+|\n+/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0);

      if (sentences.length > 0) {
        summaryTts = sentences.slice(0, 3).join(" ");
        if (summaryTts.length > 300) {
          summaryTts = summaryTts.slice(0, 300) + "...";
        }
      }

      const shouldSpeak = Boolean(
        summaryTts &&
          viewer.model &&
          isTtsEnabledRef.current &&
          !ttsAbortController.signal.aborted &&
          ttsSessionIdRef.current === myTtsSessionId
      );

      // 말풍선(AssistantText)이 조기 페이드아웃되지 않도록 같은 동기 배치에서 isSpeaking을 먼저 켠 뒤
      // chatProcessing을 해제하여 입력창 활성화 및 자동 포커싱을 즉시 복원한다.
      if (shouldSpeak) {
        setIsSpeaking(true);
      }
      abortControllerRef.current = null;
      setChatProcessing(false);

      // TTS 음성 합성 및 립싱크 발화 (텍스트 출력 완료 후 비동기 백그라운드 진행)
      if (shouldSpeak) {
        void (async () => {
          try {
            // 1. 선행 프리페치된 첫 문장 오디오 활용
            if (earlyAudioPromise && prefetchedSentence) {
              if (summaryTts === prefetchedSentence || sentences.length <= 1) {
                console.log("[TTS Early Prefetch] 선행 합성된 1문장 오디오 즉시 재생 (0.1초 딜레이 해소)");
                const audioBuffer = await earlyAudioPromise;
                if (
                  audioBuffer &&
                  !ttsAbortController.signal.aborted &&
                  ttsSessionIdRef.current === myTtsSessionId &&
                  viewer.model
                ) {
                  await viewer.model.speak(audioBuffer, {
                    expression: (currentEmotion as any) || "neutral",
                    talk: {
                      message: summaryTts,
                      speakerX: 0,
                      speakerY: 0,
                      style: "talk",
                    },
                  });
                }
              } else if (sentences[0] === prefetchedSentence) {
                // 복수 문장인 경우: 선행 합성된 첫 문장을 즉시 재생하면서, 잔여 문장(2~3문장)은 첫 문장 재생 중 백그라운드 합성
                console.log("[TTS Early Prefetch] 첫 문장 즉시 재생 & 잔여 문장 백그라운드 파이프라인 가동");
                const remainingText = sentences.slice(1, 3).join(" ");
                const remainingPromise = remainingText
                  ? fetchAudio(
                      {
                        message: remainingText,
                        speakerX: 0,
                        speakerY: 0,
                        style: "talk",
                      },
                      "",
                      voicePitch,
                      voiceRate,
                      ttsAbortController.signal
                    ).catch(() => null)
                  : null;

                const firstAudioBuffer = await earlyAudioPromise;
                if (
                  firstAudioBuffer &&
                  !ttsAbortController.signal.aborted &&
                  ttsSessionIdRef.current === myTtsSessionId &&
                  viewer.model
                ) {
                  await viewer.model.speak(firstAudioBuffer, {
                    expression: (currentEmotion as any) || "neutral",
                    talk: {
                      message: prefetchedSentence,
                      speakerX: 0,
                      speakerY: 0,
                      style: "talk",
                    },
                  });

                  if (
                    remainingPromise &&
                    !ttsAbortController.signal.aborted &&
                    ttsSessionIdRef.current === myTtsSessionId &&
                    viewer.model
                  ) {
                    const remainingAudioBuffer = await remainingPromise;
                    if (
                      remainingAudioBuffer &&
                      !ttsAbortController.signal.aborted &&
                      ttsSessionIdRef.current === myTtsSessionId &&
                      viewer.model
                    ) {
                      await viewer.model.speak(remainingAudioBuffer, {
                        expression: (currentEmotion as any) || "neutral",
                        talk: {
                          message: remainingText,
                          speakerX: 0,
                          speakerY: 0,
                          style: "talk",
                        },
                      });
                    }
                  }
                }
              } else {
                // 첫 문장이 달라진 경우 일반 합성
                const audioBuffer = await fetchAudio(
                  {
                    message: summaryTts,
                    speakerX: 0,
                    speakerY: 0,
                    style: "talk",
                  },
                  "",
                  voicePitch,
                  voiceRate,
                  ttsAbortController.signal
                );
                if (
                  audioBuffer &&
                  !ttsAbortController.signal.aborted &&
                  ttsSessionIdRef.current === myTtsSessionId &&
                  viewer.model
                ) {
                  await viewer.model.speak(audioBuffer, {
                    expression: (currentEmotion as any) || "neutral",
                    talk: {
                      message: summaryTts,
                      speakerX: 0,
                      speakerY: 0,
                      style: "talk",
                    },
                  });
                }
              }
            } else {
              // 선행 프리페치가 없었던 경우 일반 합성
              const audioBuffer = await fetchAudio(
                {
                  message: summaryTts,
                  speakerX: 0,
                  speakerY: 0,
                  style: "talk",
                },
                "",
                voicePitch,
                voiceRate,
                ttsAbortController.signal
              );
              if (
                audioBuffer &&
                !ttsAbortController.signal.aborted &&
                ttsSessionIdRef.current === myTtsSessionId &&
                viewer.model
              ) {
                await viewer.model.speak(audioBuffer, {
                  expression: (currentEmotion as any) || "neutral",
                  talk: {
                    message: summaryTts,
                    speakerX: 0,
                    speakerY: 0,
                    style: "talk",
                  },
                });
              }
            }
          } catch (ttsErr: any) {
            if (ttsErr?.name !== "AbortError") {
              console.error("TTS Playback Error:", ttsErr);
            }
          } finally {
            if (ttsSessionIdRef.current === myTtsSessionId) {
              setIsSpeaking(false);
            }
            if (ttsAbortControllerRef.current === ttsAbortController) {
              ttsAbortControllerRef.current = null;
            }
          }
        })();
      } else {
        if (ttsAbortControllerRef.current === ttsAbortController) {
          ttsAbortControllerRef.current = null;
        }
      }

    },
    [getEffectiveSystemPrompt, chatLog, openAiKey, selectedModel, handleEmotionChange, viewer, textSpeed, voicePitch, voiceRate, ensureActiveSessionId, handleSaveAndNewChat, handleTriggerChestWave, handleTriggerSexySway, handleTriggerZeroTwo, stopActiveTts]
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
    // 구도 재설정 시 저장된 상태도 초기화
    setSavedCameraState(null);
  }, [viewer]);

  /** 구도 설정 완료 시 현재 카메라 상태를 localStorage에 저장 */
  const handleSaveCameraState = useCallback(() => {
    const state = viewer.getCameraState();
    if (state) {
      setSavedCameraState(state);
    }
  }, [viewer]);

  useEffect(() => {
    handleSendChatRef.current = handleSendChat;
  }, [handleSendChat]);

  // BroadcastChannel (Zena Agent Bus) - 3D Body Leader 동기화
  useEffect(() => {
    if (typeof window === "undefined" || !("BroadcastChannel" in window)) return;
    const channel = new BroadcastChannel("zena_agent_bus");
    busRef.current = channel;

    channel.onmessage = (event: MessageEvent<ZenaBusEvent>) => {
      const data = event.data;
      if (!data) return;

      switch (data.type) {
        case "REQ_SNAPSHOT":
          channel.postMessage({
            type: "RES_SNAPSHOT",
            payload: {
              sessionId: currentSessionIdRef.current || null,
              messages: chatLogRef.current.length > 0 ? chatLogRef.current : chatLog,
              selectedModel,
              profileOverride: profileOverrideRef.current,
              currentArtifact: currentArtifactRef.current || undefined,
              isTtsEnabled,
              tps: currentTpsRef.current,
            },
          } as ZenaBusEvent);
          break;

        case "USER_SEND_MESSAGE":
          if (data.model && data.model !== selectedModelRef.current) {
            selectedModelRef.current = data.model;
            setSelectedModel(data.model);
          }
          if (data.profileOverride !== undefined) {
            profileOverrideRef.current = data.profileOverride;
          }
          if (data.sessionId !== undefined) {
            setActiveSessionId(data.sessionId ?? null);
          }
          if (data.messages && data.messages.length > 0) {
            setChatLog(data.messages);
            chatLogRef.current = data.messages;
          }
          if (handleSendChatRef.current) {
            handleSendChatRef.current(data.text, data.messages, data.profileOverride, data.messages?.[data.messages.length - 1]?.images);
          }
          break;

        case "MODEL_CHANGED":
          if (!data.model || data.model === selectedModelRef.current) break;
          selectedModelRef.current = data.model;
          setSelectedModel(data.model);
          profileOverrideRef.current = "auto";
          preloadAndWarmupModel(data.model);
          break;

        case "PROFILE_OVERRIDE_CHANGED":
          profileOverrideRef.current = data.override;
          break;

        case "SYNC_CHAT_LOG":
          setChatLog(data.messages || []);
          chatLogRef.current = data.messages || [];
          if (data.sessionId !== undefined) {
            setActiveSessionId(data.sessionId ?? null);
          }
          setAssistantMessage("");
          if (!data.messages || data.messages.length === 0) {
            handleFadeOut();
          }
          break;

        case "TOGGLE_TTS":
          handleToggleTts();
          break;

        case "SET_TTS":
          setIsTtsEnabled(data.enabled);
          isTtsEnabledRef.current = data.enabled;
          break;

        case "SET_TTS_VOLUME":
          if (typeof data.volume === "number") {
            setTtsVolume(data.volume);
            viewer.model?.setTtsVolume(data.volume);
            localStorage.setItem("zena_tts_volume", String(data.volume));
          }
          break;

        case "SET_SMALLTALK":
          if (typeof data.enabled === "boolean") {
            setSmalltalkEnabled(data.enabled);
            smalltalkEnabledRef.current = data.enabled;
            localStorage.setItem("zena_smalltalk_enabled", String(data.enabled));
          }
          if (data.interval === "frequent" || data.interval === "normal" || data.interval === "rare") {
            setSmalltalkInterval(data.interval);
            smalltalkIntervalRef.current = data.interval;
            localStorage.setItem("zena_smalltalk_interval", data.interval);
          }
          break;

        case "CANCEL_STREAM":
          handleCancelChat();
          break;

        case "SPEECH_STYLE_CHANGED":
          if ((data as any).speechStyle) {
            handleChangeSpeechStyle((data as any).speechStyle);
          }
          break;
      }
    };

    return () => {
      channel.close();
      busRef.current = null;
    };
  }, [selectedModel, handleCancelChat]);

  const currentModelObj = models.find((m) => m.id === selectedModel);
  const modelDisplayName = currentModelObj
    ? (currentModelObj.name.match(/^([^\(]+)/)?.[1]?.trim() || currentModelObj.name)
    : selectedModel;

  return (
    <div id="zena-app-container" className={"font-M_PLUS_2 relative w-screen h-screen overflow-hidden"} style={{ WebkitAppRegion: 'drag', userSelect: 'none' }}>
      <Meta />
      <VrmViewer 
        isControlsLocked={isControlsLocked} 
        avatarOpacity={avatarOpacity}
        is2dMode={is2dMode}
        staticImageUrl={staticImageUrl}
      />



      <div style={{ WebkitAppRegion: 'no-drag' }}>
        <div className="absolute bottom-0 z-10 w-full">
          <AssistantText 
            message={assistantMessage} 
            textColor={chatTextColor} 
            isChatProcessing={chatProcessing} 
            isSpeaking={isSpeaking}
            textSpeed={textSpeed}
            chatBoxOpacity={chatBoxOpacity}
            chatFadeTimeout={chatFadeTimeout}
            onFadeOut={handleFadeOut}
            isSmalltalk={isSmalltalk}
          />
          <div className="relative z-20" style={{ WebkitAppRegion: "no-drag" }}>
            <MessageInputContainer
              isChatProcessing={chatProcessing}
              isTtsEnabled={isTtsEnabled}
              onToggleTts={handleToggleTts}
              onChatProcessStart={handleSendChat}
              onChatCancel={handleCancelChat}
              selectedModel={selectedModel}
              modelDisplayName={modelDisplayName}
              tps={currentTps}
              models={models}
              onChangeSelectedModel={handleChangeSelectedModel}
              onUnloadVram={handleUnloadVram}
              onRefreshModels={fetchModels}
            />
          </div>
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
          onSaveCameraState={handleSaveCameraState}
          voicePitch={voicePitch}
          onChangeVoicePitch={setVoicePitch}
          voiceRate={voiceRate}
          onChangeVoiceRate={setVoiceRate}
          avatarOpacity={avatarOpacity}
          onChangeAvatarOpacity={setAvatarOpacity}
          chatBoxOpacity={chatBoxOpacity}
          onChangeChatBoxOpacity={setChatBoxOpacity}
          chatFadeTimeout={chatFadeTimeout}
          onChangeChatFadeTimeout={setChatFadeTimeout}
          selectedModel={selectedModel}
          onChangeSelectedModel={handleChangeSelectedModel}
          onSaveAndNewChat={handleSaveAndNewChat}
          onLoadSession={handleLoadSession}
          is2dMode={is2dMode}
          onToggle2dMode={handleToggle2dMode}
          customPrompt={customPrompt}
          onChangeCustomPrompt={handleChangeCustomPrompt}
          onClickResetCustomPrompt={handleResetCustomPrompt}
          customPromptMode={customPromptMode}
          onChangeCustomPromptMode={handleChangeCustomPromptMode}
          speechStyle={speechStyle}
          onChangeSpeechStyle={handleChangeSpeechStyle}
          isZeroTwoActive={isZeroTwoActive}
          onToggleZeroTwo={handleToggleZeroTwo}
          onTriggerZeroTwo={handleTriggerZeroTwo}
          onTriggerChestWave={handleTriggerChestWave}
          onTriggerSexySway={handleTriggerSexySway}
          ttsVolume={ttsVolume}
          onChangeTtsVolume={handleTtsVolumeChange}
          smalltalkEnabled={smalltalkEnabled}
          onChangeSmalltalkEnabled={handleSmalltalkEnabledChange}
          smalltalkInterval={smalltalkInterval}
          onChangeSmalltalkInterval={handleSmalltalkIntervalChange}
        />
      </div>
    </div>
  );
}
