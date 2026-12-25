import React, { useEffect, useState, useRef, useCallback } from "react";
import Head from "next/head";
import { Message } from "@/features/messages/messages";
import {
  WorkspaceTab,
  Artifact,
  McpServer,
  NewMcpServerInput,
  WorkflowNodeTelemetry,
  WorkstationWorkflow,
  ZenaBusEvent,
  WorkspaceCategory,
  HermesProfileOverride,
  HermesProfilesMap,
  KpopMetaPipelineState,
  MetaPipelineEvent,
} from "@/types/workspace";
import { SidebarRail, SIDEBAR_RAIL_WIDTH } from "@/components/workspace/SidebarRail";
import { ChatTimeline } from "@/components/workspace/ChatTimeline";
import { ArtifactCanvas } from "@/components/workspace/ArtifactCanvas";
import { TopNavbar } from "@/components/workspace/TopNavbar";
import { EmbeddedZenaAvatar, AvatarTaskNotice } from "@/components/workspace/EmbeddedZenaAvatar";
import { WorkspaceContainer } from "@/components/workspace/WorkspaceContainer";
import { GlobalSettingsModal } from "@/components/workspace/GlobalSettingsModal";
import { WorkspaceBuilderModal } from "@/components/workspace/WorkspaceBuilderModal";
import { loadGlobalSettings, applyThemeColor, applyThemeMode, saveGlobalSettings, GlobalSettings, ThemeMode, SpeechStyle } from "@/utils/themeSettings";
import { loadCustomWorkspacesFromStorage } from "@/utils/workspaceStorage";
import { getChatResponseStream, getHermesProfileForModel } from "@/features/chat/openAiChat";
import { buildCurrentTimePromptBlock } from "@/features/constants/systemPromptConstants";
import { triggerMediaControl, detectMediaIntent } from "@/utils/mediaControl";
import { isNewChatIntent, isMonitorOffIntent } from "@/utils/chatCommands";
import { triggerMonitorOff } from "@/utils/systemControl";
import { detectGenerationTrigger, detectDirectMediaType, optimizePrompt } from "@/utils/promptOptimizer";
import { readSunoBatchChat, requestSunoBatch, SunoBatchKind, SunoBatchParams } from "@/features/suno/sunoBatchCommand";
import {
  ImageNode,
  NODE_CHOICE_QUESTION,
  detectExplicitImageNode,
  fetchImageNodeStatus,
  parseNodeChoice,
  pickImageNode, pickIdleImageNode,
} from "@/utils/imageNodeRouting";
import {
  type EngineChoice,
  type LoraInfo,
  buildEngineQuestion,
  buildLoraLetters,
  detectExplicitPreset,
  ENGINE_PRESETS,
  engineLabel,
  fetchLoras,
  parseEngineChoice,
  resolveEngineRequest,
} from "@/utils/imageEnginePresets";




const CURRENT_SESSION_STORAGE_KEY = "zena_current_session_id";

const DEFAULT_HERMES_PROFILES: HermesProfilesMap = {
  zena: {
    id: "zena",
    label: "풀 스펙 (zena)",
    toolsets: ["web", "memory", "terminal"],
    memoryEnabled: true,
    maxTurns: 12,
    reasoningEffort: "low",
    mcpIds: [],
  },
  "zena-fast": {
    id: "zena-fast",
    label: "고속 로컬 (zena-fast)",
    toolsets: ["web"],
    memoryEnabled: false,
    maxTurns: 6,
    reasoningEffort: "none",
    mcpIds: [],
  },
};

export default function ChatWorkspacePage() {
  const [currentTab, setCurrentTab] = useState<WorkspaceTab>("chat");
  const [activeWorkspaceCategory, setActiveWorkspaceCategory] = useState<WorkspaceCategory>("nss_alpha_desk");
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

  // VS Code 스타일 패널 너비 및 열림/닫힘 상태 (아티팩트 탭은 320px 고정)
  const ARTIFACTS_PANEL_WIDTH = 320;
  const [sidebarWidth, setSidebarWidth] = useState(320);
  const isArtifactsTab = currentTab === "artifacts";
  const effectiveSidebarWidth = isArtifactsTab ? ARTIFACTS_PANEL_WIDTH : sidebarWidth;
  const [canvasWidth, setCanvasWidth] = useState(560);
  const [isCanvasOpen, setIsCanvasOpen] = useState(false);
  const [isCanvasOnly, setIsCanvasOnly] = useState(false);
  const [isArtifactSplitMode, setIsArtifactSplitMode] = useState(false);
  const [isDraggingLeft, setIsDraggingLeft] = useState(false);
  const [isDraggingRight, setIsDraggingRight] = useState(false);

  // 대화 및 세션 상태
  const [messages, setMessages] = useState<Message[]>([]);
  const messagesRef = useRef<Message[]>([]);
  const sessionCacheRef = useRef<Map<string, Message[]>>(new Map());
  const [isLoadingSession, setIsLoadingSession] = useState(false);
  const [sessions, setSessions] = useState<any[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const currentSessionIdRef = useRef<string | null>(null);
  const sessionsRef = useRef<any[]>([]);
  const [streamingText, setStreamingText] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [isBodySynced, setIsBodySynced] = useState(false);
  const [currentTps, setCurrentTps] = useState<number | null>(null);
  const [metaRunState, setMetaRunState] = useState<KpopMetaPipelineState | null>(null);
  const metaAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    messagesRef.current = messages;
    if (currentSessionIdRef.current && messages.length > 0) {
      sessionCacheRef.current.set(currentSessionIdRef.current, messages);
    }
  }, [messages]);

  // 3D 제나 아바타 표시 토글 상태 및 태스크 진행 알림
  const [isAvatarVisible, setIsAvatarVisible] = useState(true);
  const [avatarTaskNotice, setAvatarTaskNotice] = useState<AvatarTaskNotice | null>(null);

  const pushAvatarTaskNotice = useCallback(
    (status: "running" | "done" | "error", text: string) => {
      setAvatarTaskNotice({ id: Date.now() + Math.random(), status, text });
    },
    []
  );

  useEffect(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("zena_avatar_visible");
      if (saved !== null) {
        setIsAvatarVisible(saved === "true");
      }
    }
  }, []);

  const handleToggleAvatar = () => {
    setIsAvatarVisible((prev) => {
      const next = !prev;
      if (typeof window !== "undefined") {
        localStorage.setItem("zena_avatar_visible", String(next));
      }
      return next;
    });
  };

  useEffect(() => {
    currentSessionIdRef.current = currentSessionId;
  }, [currentSessionId]);

  const syncCurrentSessionId = useCallback((id: string | null) => {
    const normalized = id && id.trim() ? id : null;
    setCurrentSessionId(normalized);
    currentSessionIdRef.current = normalized;
    if (typeof window !== "undefined") {
      try {
        if (normalized) {
          localStorage.setItem(CURRENT_SESSION_STORAGE_KEY, normalized);
        } else {
          localStorage.removeItem(CURRENT_SESSION_STORAGE_KEY);
        }
      } catch (_) {}
    }
  }, []);

  const ensureSessionId = useCallback((): string => {
    const existing = currentSessionIdRef.current;
    if (existing) return existing;
    const newId = `session_${Date.now()}`;
    syncCurrentSessionId(newId);
    return newId;
  }, [syncCurrentSessionId]);

  useEffect(() => {
    sessionsRef.current = sessions;
  }, [sessions]);

  // 모델 상태 (aliases 동적 로드)
  const [models, setModels] = useState<Array<{ id: string; name: string; description?: string }>>([
    { id: "solar", name: "☀️ solar (Upstage Solar Mini 4)", description: "한국어 특화 Upstage Solar Mini 4 모델" },
    { id: "qwen", name: "🖥️ qwen (LM Studio Qwen 3.8 27B)", description: "PC 로컬 GPU로 구동되는 기본 고성능 모델" },
    { id: "gemma", name: "💎 gemma (LM Studio Gemma 4 26B)", description: "Google Gemma 4 로컬 모델" },
    { id: "spacebunny", name: "🐰 spacebunny (OpenRouter Space Bunny)", description: "OpenRouter 스텔스 모델" },
  ]);
  const [selectedModel, setSelectedModel] = useState("solar");
  const [isTtsEnabled, setIsTtsEnabled] = useState(true);
  const [userName, setUserName] = useState("ZenAbyss");
  const [agentName, setAgentName] = useState("ZENA");
  const [themeMode, setThemeMode] = useState<ThemeMode>("dsh-dark");
  const [speechStyle, setSpeechStyle] = useState<SpeechStyle>("tsundere");
  const [isGlobalSettingsOpen, setIsGlobalSettingsOpen] = useState(false);
  const [isBuilderModalOpen, setIsBuilderModalOpen] = useState(false);
  const [customWorkspaces, setCustomWorkspaces] = useState<any[]>([]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const gSettings = loadGlobalSettings();
      setUserName(gSettings.userName);
      setAgentName(gSettings.agentName);
      setThemeMode(gSettings.themeMode || "dsh-dark");
      setSpeechStyle(gSettings.speechStyle || "tsundere");
      applyThemeColor(gSettings.themeColor);
      applyThemeMode(gSettings.themeMode || "dsh-dark");

      const loadedWorkspaces = loadCustomWorkspacesFromStorage();
      setCustomWorkspaces(loadedWorkspaces);
      if (loadedWorkspaces.length > 0) {
        const hasNss = loadedWorkspaces.some((w: any) => w.workspace_id === "nss_alpha_desk");
        setActiveWorkspaceCategory(hasNss ? "nss_alpha_desk" : loadedWorkspaces[0].workspace_id);
      }

      fetch("/api/workspace/custom", { cache: "no-store" })
        .then((res) => res.json())
        .then((data) => {
          if (data?.success && Array.isArray(data.workspaces)) {
            setCustomWorkspaces(data.workspaces);
            try {
              localStorage.setItem("hermes_zena_custom_workspaces", JSON.stringify(data.workspaces));
            } catch {}
            if (data.workspaces.length > 0) {
              setActiveWorkspaceCategory((prev) =>
                prev === "nss_alpha_desk" || data.workspaces.some((w: any) => w.workspace_id === prev)
                  ? prev
                  : data.workspaces.some((w: any) => w.workspace_id === "nss_alpha_desk")
                    ? "nss_alpha_desk"
                    : data.workspaces[0].workspace_id
              );
            }
          }
        })
        .catch(() => {});
    }

    // Hermes Gateway 모델 목록 동적 로드
    fetch("/api/models")
      .then((res) => res.json())
      .then((data) => {
        if (data.models && data.models.length > 0) {
          setModels(data.models);
          let target: string | null = null;
          const savedParams = localStorage.getItem("chatVRMParams");
          if (savedParams) {
            try {
              const parsed = JSON.parse(savedParams);
              if (parsed.selectedModel) {
                target = parsed.selectedModel;
              }
            } catch (_) {}
          }
          if (target) {
            const validModel = data.models.some((m: any) => m.id === target)
              ? target
              : data.models[0].id;

            setSelectedModel(validModel);
          } else {
            // 저장된 모델이 없으면 목록의 첫 번째 모델을 선택
            setSelectedModel(data.models[0].id);
          }
        }
      })
      .catch((err) => console.error("게이트웨이 모델 목록 로드 실패:", err));
  }, []);

  const handleUpdateUserName = (newName: string) => {
    setUserName(newName);
    if (typeof window !== "undefined") {
      localStorage.setItem("zena_user_name", newName);
    }
  };

  const handleChangeThemeMode = (newMode: ThemeMode) => {
    setThemeMode(newMode);
    saveGlobalSettings({ themeMode: newMode });
  };

  const handleChangeSpeechStyle = (newStyle: SpeechStyle) => {
    setSpeechStyle(newStyle);
    saveGlobalSettings({ speechStyle: newStyle });
    busRef.current?.postMessage({
      type: "SPEECH_STYLE_CHANGED",
      speechStyle: newStyle,
    } as any);
  };

  const handleSelectModel = (model: string) => {
    if (!model || model === selectedModel) return;
    setSelectedModel(model);
    if (profileOverride !== "auto") {
      handleChangeProfileOverride("auto");
    }
    fetch("/api/models/preload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelId: model }),
    })
      .then((res) => res.json())
      .then((resData) => {
        if (resData.isLmStudio) {
          fetch("/api/models/warmup", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ modelId: model }),
          }).catch(() => {});
        }
      })
      .catch(() => {});

    busRef.current?.postMessage({
      type: "MODEL_CHANGED",
      model,
    } as ZenaBusEvent);
  };

  const handleToggleTts = () => {
    setIsTtsEnabled((prev) => {
      const next = !prev;
      busRef.current?.postMessage({ type: "SET_TTS", enabled: next } as ZenaBusEvent);
      return next;
    });
  };

  // 컴퓨트 노드 워크플로우 실데이터 상태 (/api/workflows 연동)
  const [workflows, setWorkflows] = useState<WorkstationWorkflow[]>([]);
  const [nodeStatus, setNodeStatus] = useState<"online" | "offline">("offline");
  const [nodeTelemetry, setNodeTelemetry] = useState<WorkflowNodeTelemetry | null>(null);
  const [workflowRunnerUrl, setWorkflowRunnerUrl] = useState<string | undefined>(undefined);

  // Hermes MCP 서버 허브 상태 (실제 Hermes config.yaml 연동)
  const [mcpServers, setMcpServers] = useState<McpServer[]>([]);
  const [hermesProfiles, setHermesProfiles] = useState<HermesProfilesMap>(DEFAULT_HERMES_PROFILES);
  const [profileOverride, setProfileOverride] = useState<HermesProfileOverride>("auto");
  const [mcpLoading, setMcpLoading] = useState(false);
  const [mcpNeedsReload, setMcpNeedsReload] = useState(false);
  const [mcpReloading, setMcpReloading] = useState(false);
  const [mcpBusyServerId, setMcpBusyServerId] = useState<string | null>(null);

  const handleChangeProfileOverride = useCallback((next: HermesProfileOverride) => {
    setProfileOverride(next);
    busRef.current?.postMessage({
      type: "PROFILE_OVERRIDE_CHANGED",
      override: next,
    } as ZenaBusEvent);
  }, []);

  // 아티팩트 상태
  const [artifacts, setArtifacts] = useState<Artifact[]>([]);
  const [activeArtifact, setActiveArtifact] = useState<Artifact | null>(null);

  // 아티팩트 선택 시 캔버스 자동 오픈
  const handleSelectArtifact = (art: Artifact | null) => {
    setActiveArtifact(art);
    if (art) setIsCanvasOpen(true);
  };

  // 마우스 드래그 리사이징 핸들러
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (isDraggingLeft && !isArtifactsTab) {
        // 슬림 아이콘 레일(SIDEBAR_RAIL_WIDTH)을 제외한 서브패널 너비 계산 (240px ~ 480px)
        const newWidth = Math.max(240, Math.min(480, e.clientX - SIDEBAR_RAIL_WIDTH));
        setSidebarWidth(newWidth);
      }
      if (isDraggingRight) {
        // 우측 캔버스 너비 = window.innerWidth - clientX (340px ~ 960px)
        const newWidth = Math.max(340, Math.min(960, window.innerWidth - e.clientX));
        setCanvasWidth(newWidth);
      }
    };

    const handleMouseUp = () => {
      setIsDraggingLeft(false);
      setIsDraggingRight(false);
    };

    if (isDraggingLeft || isDraggingRight) {
      window.addEventListener("mousemove", handleMouseMove);
      window.addEventListener("mouseup", handleMouseUp);
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
    }

    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
  }, [isDraggingLeft, isDraggingRight, isArtifactsTab]);

  // 기본 3단 분할 레이아웃 리셋
  const handleResetLayout = () => {
    setSidebarWidth(320);
    setCanvasWidth(560);
    setIsSidebarCollapsed(false);
    setIsCanvasOnly(false);
    setIsArtifactSplitMode(false);
    if (artifacts.length > 0 && !activeArtifact) {
      setActiveArtifact(artifacts[0]);
    }
    setIsCanvasOpen(true);
  };

  // 좌우 2단 아티팩트 보기 모드 (가운데 채팅창 숨기고 좌측 목록 + 우측 결과 캔버스만 표시)
  const handleToggleArtifactSplitMode = () => {
    setIsArtifactSplitMode((prev) => {
      const next = !prev;
      if (next) {
        setIsCanvasOnly(false);
        setIsSidebarCollapsed(false);
        setCurrentTab("artifacts");
        if (!activeArtifact && artifacts.length > 0) {
          setActiveArtifact(artifacts[0]);
        }
        setIsCanvasOpen(true);
      }
      return next;
    });
  };

  // 아티팩트 전용 모드 (좌측 메뉴 & 채팅창 숨기고 결과 캔버스만 전체화면)
  const handleToggleCanvasOnly = () => {
    setIsCanvasOnly((prev) => {
      const next = !prev;
      if (next) {
        setIsArtifactSplitMode(false);
        if (!activeArtifact && artifacts.length > 0) {
          setActiveArtifact(artifacts[0]);
        }
        setIsCanvasOpen(true);
      }
      return next;
    });
  };

  // BroadcastChannel 및 싱크 레퍼런스
  const busRef = useRef<BroadcastChannel | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  // 이미지 노드 선택 대기 중인 요청 (5090·3090 둘 다 켜져 있을 때)
  // /이미지! 보류 질문: node = "3090/5090 어디서?", engine = "3090 엔진·LoRA 뭘로?"
  const pendingImageRef = useRef<
    | { stage: "node"; cleanPrompt: string; auto?: boolean }
    | { stage: "engine"; cleanPrompt: string; letters: Record<string, LoraInfo>; installed: LoraInfo[] | null }
    | null
  >(null);
  // SUNO 작곡 초안 확인/수정 대기 상태 (디폴트 2단계 확인 루프)
  const pendingSunoDraftRef = useRef<{ draftId: string; order: string } | null>(null);
  // SUNO 배치 곡수를 묻고 답을 기다리는 워크플로
  const pendingSunoBatchRef = useRef<SunoBatchKind | null>(null);
  const [hasPendingSunoDraft, setHasPendingSunoDraft] = useState(false);
  const setPendingSunoDraft = (val: { draftId: string; order: string } | null) => {
    pendingSunoDraftRef.current = val;
    setHasPendingSunoDraft(Boolean(val));
  };
  const activeReaderRef = useRef<ReadableStreamDefaultReader<any> | null>(null);
  const cancelGuardUntilRef = useRef<number>(0);

  // 세션 백그라운드 프리패치 (마우스 호버 또는 초기 로딩 시 0ms 즉각 캐싱 & Next.js 컴파일 프리워밍)
  const prefetchSession = useCallback(async (id: string) => {
    if (!id || sessionCacheRef.current.has(id)) return;
    try {
      const res = await fetch(`/api/sessions/${id}`);
      if (res.ok) {
        const data = await res.json();
        const parsed: Message[] = Array.isArray(data.messages)
          ? data.messages
          : JSON.parse(data.messages || "[]");
        sessionCacheRef.current.set(id, parsed);
      }
    } catch {
      // 백그라운드 프리패치는 실패해도 조용히 무시
    }
  }, []);

  // 세션 목록 로드 (로드 완료 즉시 최신 3개 세션을 백그라운드 프리패치하여 0초 반응 보장)
  const fetchSessions = useCallback(async () => {
    try {
      const res = await fetch("/api/sessions");
      if (res.ok) {
        const data = await res.json();
        const list = data.sessions || [];
        setSessions(list);

        // 상위 3개 세션을 백그라운드에서 미리 찔러서 Next.js 동적 라우트를 즉시 프리워밍(Pre-warm)하고 캐싱!
        list.slice(0, 3).forEach((s: any) => {
          if (s && s.id) {
            prefetchSession(s.id);
          }
        });
      }
    } catch (e) {
      console.error("세션 목록 로드 실패:", e);
    }
  }, [prefetchSession]);

  // 세션 로드 (인메모리 캐시 0ms 즉시 표시 + 백그라운드 동기화)
  const loadSession = useCallback(async (id: string) => {
    if (currentSessionIdRef.current === id) return;
    syncCurrentSessionId(id);
    setStreamingText("");

    // 1. 캐시에 이미 존재하면 네트워크 대기 0ms 만에 즉시 렌더링!
    if (sessionCacheRef.current.has(id)) {
      const cached = sessionCacheRef.current.get(id)!;
      setMessages(cached);
      setIsLoadingSession(false);
      busRef.current?.postMessage({
        type: "SYNC_CHAT_LOG",
        messages: cached,
        sessionId: id,
      } as ZenaBusEvent);
    } else {
      setIsLoadingSession(true);
    }

    // 2. 백그라운드 최신 데이터 패치
    try {
      const res = await fetch(`/api/sessions/${id}`);
      if (res.ok) {
        const data = await res.json();
        const parsed: Message[] = Array.isArray(data.messages)
          ? data.messages
          : JSON.parse(data.messages || "[]");

        sessionCacheRef.current.set(id, parsed);
        setMessages(parsed);
        busRef.current?.postMessage({
          type: "SYNC_CHAT_LOG",
          messages: parsed,
          sessionId: id,
        } as ZenaBusEvent);
      }
    } catch (e) {
      console.error("세션 상세 로드 실패:", e);
    } finally {
      setIsLoadingSession(false);
    }
  }, [syncCurrentSessionId]);

  // 세션 삭제
  const handleDeleteSession = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm("이 세션을 삭제하시겠습니까?")) return;
    try {
      const res = await fetch(`/api/sessions/${id}`, { method: "DELETE" });
      if (res.ok) {
        sessionCacheRef.current.delete(id);
        if (currentSessionIdRef.current === id || currentSessionId === id) {
          setMessages([]);
          syncCurrentSessionId(null);
          busRef.current?.postMessage({
            type: "SYNC_CHAT_LOG",
            messages: [],
            sessionId: null,
          } as ZenaBusEvent);
        }
        await fetchSessions();
      }
    } catch (e) {
      console.error("세션 삭제 실패:", e);
    }
  };

  // 워크플로우 목록 로드
  const fetchWorkflows = useCallback(async () => {
    try {
      const res = await fetch("/api/workflows");
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.workflows)) setWorkflows(data.workflows);
        if (data.nodeStatus) setNodeStatus(data.nodeStatus);
        setNodeTelemetry(data.telemetry || null);
        if (data.runnerUrl) setWorkflowRunnerUrl(data.runnerUrl);
      }
    } catch (e) {
      console.error("워크플로우 목록 로드 실패:", e);
    }
  }, []);

  // 새 대화 (0ms 즉시 화면 초기화 & 백그라운드 무손실 자동 저장)
  const handleNewChat = useCallback(() => {
    const currentMsgs = messagesRef.current;
    const prevSessionId = currentSessionIdRef.current;

    // 1. 화면 즉시 0ms 초기화 (사용자 체감 지연 0)
    setMessages([]);
    syncCurrentSessionId(null);
    setStreamingText("");
    setActiveArtifact(null);
    handleChangeProfileOverride("auto");

    busRef.current?.postMessage({
      type: "SYNC_CHAT_LOG",
      messages: [],
      sessionId: null,
    } as ZenaBusEvent);

    // 2. 이전 대화가 있고 변경 사항이 있다면 백그라운드에서 비동기 저장
    if (currentMsgs.length > 0) {
      const existingSession = sessionsRef.current.find((s) => s.id === prevSessionId);
      const title = existingSession?.title;
      const targetId = prevSessionId || `session_${Date.now()}`;

      fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: targetId,
          title: title,
          messages: currentMsgs,
        }),
      })
        .then(() => fetchSessions())
        .catch((e) => console.error("새 대화 백그라운드 세션 보관 실패:", e));
    }
  }, [fetchSessions, syncCurrentSessionId, handleChangeProfileOverride]);

  // K-POP MV 메타워크플로우 실시간 마크다운 보고서 생성
  const buildMetaPipelineMarkdown = (state: KpopMetaPipelineState): string => {
    const stageLabels: Record<number, string> = {
      1: "Suno 음원·가사·BPM 생성",
      2: "디렉터 스토리보드 & 5초 샷 리스트",
      3: "5090-Comfy-Flux 캐릭터·키프레임 생성",
      4: "5090-Comfy-MiniMax I2V & gemini3.8 비전 검수",
      5: "FFmpeg 최종 BGM 합성 MV 완성",
    };
    const lines: string[] = [
      `# 🎬 K-POP MV Meta-Pipeline (${state.dryRun ? "Dry-Run" : "Live"})`,
      `- **Run ID:** \`${state.runId}\``,
      `- **상태:** \`${state.status.toUpperCase()}\` (Stage ${state.currentStage}/5: ${stageLabels[state.currentStage] || ""})`,
      `- **컨셉:** ${state.concept}`,
      "",
      `## 1. 음원 & 캐릭터 시트`,
      state.musicTrack
        ? `- **음원:** ${state.musicTrack.title} (${state.musicTrack.bpm} BPM, ${state.musicTrack.provider}${
            state.musicTrack.audioFilename ? `, \`${state.musicTrack.audioFilename}\`` : ""
          })`
        : "- **음원:** 대기 중...",
      state.characterSheet
        ? `- **그룹/시트:** ${state.characterSheet.groupName}${
            state.characterSheet.imageFilename ? ` (\`${state.characterSheet.imageFilename}\`)` : ""
          }`
        : "- **그룹/시트:** 대기 중...",
    ];

    if (state.artifacts.length > 0) {
      lines.push("", "## 2. 샷별 생성 및 비전 Critic 검수 현황");
      for (const art of state.artifacts) {
        const verdictBadge = art.criticVerdict ? ` · **${art.criticVerdict}**` : "";
        const kfText = art.keyframeFilename ? `KF:\`${art.keyframeFilename}\`` : "KF:대기";
        const vidText = art.videoFilename ? `Video:\`${art.videoFilename}\`` : "Video:대기";
        lines.push(
          `- **${art.shotId}** (${art.section}) — \`${art.status}\` (시도 ${art.attempts})${verdictBadge} | ${kfText} | ${vidText}`
        );
        if (art.criticFeedback) {
          lines.push(`  - Critic: ${art.criticFeedback}`);
        }
      }
    }

    if (state.finalVideo) {
      lines.push(
        "",
        "## 3. 최종 완성 MV",
        `- **파일명:** \`${state.finalVideo.filename}\``,
        state.finalVideo.previewUrl ? `- **미리보기 URL:** ${state.finalVideo.previewUrl}` : "",
        state.finalVideo.localWindowsPath ? `- **로컬 경로:** \`${state.finalVideo.localWindowsPath}\`` : ""
      );
    }

    if (state.error) {
      lines.push("", `> ❌ **오류:** ${state.error}`);
    }

    if (state.logs.length > 0) {
      lines.push("", "## 4. 최근 실행 로그", "```text");
      for (const entry of state.logs.slice(-15)) {
        lines.push(
          `[${new Date(entry.timestamp).toLocaleTimeString()}] [S${entry.stage}] [${entry.level.toUpperCase()}] ${entry.message}`
        );
      }
      lines.push("```");
    }

    return lines.filter((line) => line !== undefined).join("\n");
  };

  // K-POP MV 메타워크플로우 중단
  const handleAbortMetaPipeline = () => {
    metaAbortRef.current?.abort();
    metaAbortRef.current = null;
    pushAvatarTaskNotice("error", "K-POP MV 메타워크플로우 실행을 중단했어.");
  };

  // K-POP MV 메타워크플로우 SSE 실행
  const handleRunMetaPipeline = async (params: {
    workflowId: string;
    concept: string;
    shotCount: number;
    maxReviseAttempts: number;
    aspectRatio: "16:9" | "9:16" | "1:1";
    dryRun: boolean;
  }) => {
    metaAbortRef.current?.abort();
    const controller = new AbortController();
    metaAbortRef.current = controller;

    const initialState: KpopMetaPipelineState = {
      runId: `mv_pending_${Date.now()}`,
      workflowId: params.workflowId,
      concept: params.concept,
      status: "running",
      currentStage: 1,
      dryRun: params.dryRun,
      shots: [],
      artifacts: [],
      logs: [],
      startedAt: Date.now(),
      updatedAt: Date.now(),
    };
    setMetaRunState(initialState);
    setWorkflows((prev) =>
      prev.map((w) => (w.id === params.workflowId ? { ...w, status: "running" } : w))
    );
    pushAvatarTaskNotice(
      "running",
      `K-POP MV 5단계 파이프라인 시작 (${params.dryRun ? "Dry-Run" : "5090+Suno"})…`
    );

    const syncMetaArtifact = (nextState: KpopMetaPipelineState) => {
      const art: Artifact = {
        id: `art-meta-${params.workflowId}`,
        title: `[Meta-Pipeline] K-POP MV (${nextState.status.toUpperCase()})`,
        type: "markdown",
        content: buildMetaPipelineMarkdown(nextState),
        createdAt: new Date(nextState.updatedAt).toISOString(),
      };
      setArtifacts((prev) => [art, ...prev.filter((a) => a.id !== art.id)]);
      setActiveArtifact(art);
      setIsCanvasOpen(true);
    };
    syncMetaArtifact(initialState);

    let liveState = initialState;

    try {
      const res = await fetch("/api/workflows/meta/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workflowId: params.workflowId,
          concept: params.concept,
          shotCount: params.shotCount,
          maxReviseAttempts: params.maxReviseAttempts,
          aspectRatio: params.aspectRatio,
          dryRun: params.dryRun,
        }),
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson?.error || `HTTP ${res.status} 메타워크플로우 시작 실패`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let buffer = "";

      const applyEvent = (ev: MetaPipelineEvent) => {
        if (ev.type === "pipeline_start") {
          liveState = { ...liveState, runId: ev.runId, updatedAt: ev.timestamp };
        } else if (ev.type === "stage_start") {
          liveState = { ...liveState, currentStage: ev.stage, updatedAt: ev.timestamp };
        } else if (ev.type === "stage_complete") {
          const nextMusic = (ev.data?.musicTrack as KpopMetaPipelineState["musicTrack"]) || liveState.musicTrack;
          const nextSheet =
            (ev.data?.characterSheet as KpopMetaPipelineState["characterSheet"]) || liveState.characterSheet;
          liveState = {
            ...liveState,
            musicTrack: nextMusic,
            characterSheet: nextSheet,
            updatedAt: ev.timestamp,
          };
        } else if (ev.type === "shot_update") {
          const exists = liveState.artifacts.some((a) => a.shotId === ev.artifact.shotId);
          const nextArtifacts = exists
            ? liveState.artifacts.map((a) => (a.shotId === ev.artifact.shotId ? ev.artifact : a))
            : [...liveState.artifacts, ev.artifact];
          liveState = { ...liveState, artifacts: nextArtifacts, updatedAt: ev.timestamp };
        } else if (ev.type === "log") {
          liveState = {
            ...liveState,
            logs: [...liveState.logs, { timestamp: ev.timestamp, stage: ev.stage, level: ev.level, message: ev.message }],
            updatedAt: ev.timestamp,
          };
        } else if (ev.type === "pipeline_complete") {
          liveState = ev.state;
        } else if (ev.type === "pipeline_error") {
          liveState = ev.state;
        }

        setMetaRunState(liveState);
        syncMetaArtifact(liveState);

        if (ev.type === "pipeline_complete") {
          const doneMsg: Message = {
            role: "assistant",
            content: [
              `🎬 **K-POP MV 메타워크플로우가 완료됐어!**${ev.state.dryRun ? " (Dry-Run)" : ""}`,
              ev.state.musicTrack
                ? `- **음원:** ${ev.state.musicTrack.title} (${ev.state.musicTrack.bpm} BPM)`
                : "",
              ev.state.finalVideo
                ? `- **최종 영상:** \`${ev.state.finalVideo.filename}\`${
                    ev.state.finalVideo.previewUrl ? ` ([미리보기](${ev.state.finalVideo.previewUrl}))` : ""
                  }`
                : "",
              `- **처리 샷 수:** ${ev.state.artifacts.length}개`,
            ]
              .filter(Boolean)
              .join("\n"),
          };
          const nextMessages = [...messagesRef.current, doneMsg];
          setMessages(nextMessages);
          busRef.current?.postMessage({
            type: "SYNC_CHAT_LOG",
            messages: nextMessages,
            sessionId: currentSessionIdRef.current,
          } as ZenaBusEvent);
          pushAvatarTaskNotice("done", `K-POP MV 완성: ${ev.state.finalVideo?.filename || "완료"}`);
          fetchWorkflows();
        } else if (ev.type === "pipeline_error") {
          const errMsg: Message = {
            role: "assistant",
            content: `❌ **K-POP MV 메타워크플로우 실패 (Stage ${ev.stage}):** ${ev.message}`,
          };
          const nextMessages = [...messagesRef.current, errMsg];
          setMessages(nextMessages);
          busRef.current?.postMessage({
            type: "SYNC_CHAT_LOG",
            messages: nextMessages,
            sessionId: currentSessionIdRef.current,
          } as ZenaBusEvent);
          pushAvatarTaskNotice("error", ev.message);
          fetchWorkflows();
        }
      };

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() || "";

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith("data:")) continue;
          const jsonStr = line.slice(5).trim();
          if (!jsonStr) continue;
          try {
            applyEvent(JSON.parse(jsonStr) as MetaPipelineEvent);
          } catch {
            // 불완전 청크 무시
          }
        }
      }
    } catch (err: any) {
      if (err?.name === "AbortError") {
        setMetaRunState((prev) => (prev ? { ...prev, status: "aborted", updatedAt: Date.now() } : prev));
        fetchWorkflows();
        return;
      }
      const message = err?.message || "메타워크플로우 실행 중 오류가 발생했습니다.";
      setMetaRunState((prev) => (prev ? { ...prev, status: "failed", error: message, updatedAt: Date.now() } : prev));
      pushAvatarTaskNotice("error", message);
      fetchWorkflows();
    } finally {
      if (metaAbortRef.current === controller) {
        metaAbortRef.current = null;
      }
    }
  };

  // 워크플로우 론칭 (5090-Comfy / 5090-Basalt-QFN 실전 세팅 & 도커 로그 캔버스·채팅 알림 연동)
  const handleTriggerWorkflow = async (id: string, params?: SunoBatchParams) => {
    const targetWf = workflows.find((w) => w.id === id);
    const is5090Comfy = id === "5090-comfy" || id.startsWith("5090-comfy-");
    const is5090Basalt = id === "5090-basalt-qfn" || id.startsWith("5090-basalt-");
    const wfLabel = targetWf?.name || (is5090Basalt ? "5090-Basalt-QFN" : "5090-Comfy");

    setWorkflows((prev) =>
      prev.map((w) => (w.id === id ? { ...w, status: "running" } : w))
    );
    pushAvatarTaskNotice(
      "running",
      is5090Comfy
        ? `${wfLabel} 세팅 중… (QFN 언로드 & ComfyUI 기동)`
        : is5090Basalt
        ? `${wfLabel} 세팅 중… (ComfyUI 종료 & QFN_DQ8 VRAM 적재)`
        : `${wfLabel} 실행 중…`
    );

    try {
      const res = await fetch(`/api/workflows/${id}/launch`, {
        method: "POST",
        ...(params ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) } : {}),
      });
      const data = await res.json().catch(() => ({}));

      if (res.ok && data.workflow) {
        const updatedWf: WorkstationWorkflow = data.workflow;
        if (Array.isArray(data.workflows)) {
          setWorkflows(data.workflows);
        } else {
          setWorkflows((prev) =>
            prev.map((w) => (w.id === id ? updatedWf : w))
          );
        }

        // 1. 워크플로우에 지정된 LLM 에이전트 모델·프로필 자동 세팅 (5090 VRAM 충돌 방지)
        if (data.recommendedModel && (selectedModel === "QFN_DQ8" || is5090Comfy || is5090Basalt)) {
          handleSelectModel(data.recommendedModel);
        }
        if (data.recommendedProfile) {
          handleChangeProfileOverride(data.recommendedProfile);
        }

        // 2. 도커/세팅 콘솔을 우측 아티팩트 캔버스에 라이브 렌더링
        const logArt: Artifact = {
          id: `art-log-${id}`,
          title: `[Workflow Console] ${updatedWf.name}`,
          type: "code",
          language: "bash",
          content: updatedWf.logs || "[Compute Node] Task running in background...",
          createdAt: new Date().toISOString(),
        };
        setArtifacts((prev) => [logArt, ...prev.filter((a) => a.id !== logArt.id)]);
        setActiveArtifact(logArt);
        setIsCanvasOpen(true);

        // 3. 채팅창에 준비 완료 안내 메시지 자동 띄우기 + 아바타 창 동기화
        if (data.readyMessage) {
          const readyMsg: Message = {
            role: "assistant",
            content: data.readyMessage,
          };
          const nextMessages = [...messagesRef.current, readyMsg];
          setMessages(nextMessages);
          busRef.current?.postMessage({
            type: "SYNC_CHAT_LOG",
            messages: nextMessages,
            sessionId: currentSessionIdRef.current,
          } as ZenaBusEvent);
          pushAvatarTaskNotice("done", `${updatedWf.name} 준비 완료! 이제 채팅창에서 바로 작업해 봐.`);
        } else {
          pushAvatarTaskNotice("done", "작업 로그를 캔버스에 열어뒀어!");
        }
      } else {
        if (data.workflow) {
          setWorkflows((prev) =>
            prev.map((w) => (w.id === id ? data.workflow : w))
          );
        } else {
          setWorkflows((prev) =>
            prev.map((w) => (w.id === id ? { ...w, status: "failed" } : w))
          );
        }
        const errMsg = data?.error || "워크플로우 실행에 실패했어…";
        if (is5090Comfy || is5090Basalt || targetWf?.moduleType === "suno_batch") {
          const failChatMsg: Message = {
            role: "assistant",
            content: `❌ **${wfLabel} ${targetWf?.moduleType === "suno_batch" ? "시작" : "세팅"} 실패:** ${errMsg}`,
          };
          const nextMessages = [...messagesRef.current, failChatMsg];
          setMessages(nextMessages);
          busRef.current?.postMessage({
            type: "SYNC_CHAT_LOG",
            messages: nextMessages,
            sessionId: currentSessionIdRef.current,
          } as ZenaBusEvent);
        }
        pushAvatarTaskNotice("error", errMsg);
      }
    } catch (e: any) {
      console.error("워크플로우 론칭 실패:", e);
      setWorkflows((prev) =>
        prev.map((w) => (w.id === id ? { ...w, status: "failed" } : w))
      );
      pushAvatarTaskNotice("error", "워크플로우 실행에 실패했어…");
    }
  };

  // 워크플로우 로그 뷰어 열기
  const handleViewLogs = (wf: WorkstationWorkflow) => {
    const logArt: Artifact = {
      id: `art-log-${wf.id}`,
      title: `[Workflow Console] ${wf.name}`,
      type: "code",
      language: "bash",
      content: wf.logs || `[${new Date().toLocaleTimeString()}] No active logs for ${wf.name}\nDocker Image: ${wf.dockerImage}\nTarget GPU/Node: ${wf.targetGpu}`,
      createdAt: new Date().toISOString(),
    };
    setArtifacts((prev) => [logArt, ...prev.filter((a) => a.id !== logArt.id)]);
    setActiveArtifact(logArt);
    setIsCanvasOpen(true);
  };

  // 새 워크플로우 등록
  const handleCreateWorkflow = async (data: {
    name: string;
    description: string;
    dockerImage: string;
    targetGpu: string;
    vramUsage: string;
  }) => {
    try {
      const res = await fetch("/api/workflows", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (res.ok) {
        await fetchWorkflows();
      }
    } catch (e) {
      console.error("워크플로우 등록 실패:", e);
    }
  };

  // 워크플로우 삭제
  const handleDeleteWorkflow = async (id: string) => {
    try {
      const res = await fetch(`/api/workflows?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setWorkflows((prev) => prev.filter((w) => w.id !== id));
      }
    } catch (e) {
      console.error("워크플로우 삭제 실패:", e);
    }
  };

  // 워크플로우 상태 초기화 (5090-Comfy 계열은 Basalt 복원, 5090-Basalt-QFN은 VRAM 언로드)
  const handleResetWorkflowStatus = async (id: string) => {
    const is5090Comfy = id === "5090-comfy" || id.startsWith("5090-comfy-");
    const is5090Basalt = id === "5090-basalt-qfn" || id.startsWith("5090-basalt-");
    if (is5090Comfy) {
      pushAvatarTaskNotice("running", "5090-Comfy 종료 및 QFN_DQ8 복원 중…");
    } else if (is5090Basalt) {
      pushAvatarTaskNotice("running", "5090 Basalt(QFN_DQ8) VRAM 언로드 중…");
    }
    try {
      const res = await fetch("/api/workflows", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          is5090Comfy || is5090Basalt ? { id, status: "idle", action: "stop" } : { id, status: "idle" }
        ),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        if (Array.isArray(data.workflows)) {
          setWorkflows(data.workflows);
        } else if (data.workflow) {
          setWorkflows((prev) => prev.map((w) => (w.id === id ? data.workflow : w)));
        }
        if (is5090Comfy) {
          const restoreMsg: Message = {
            role: "assistant",
            content:
              "🔄 **5090-Comfy 도커를 종료하고 5090 Basalt(`QFN_DQ8`) 엔진을 다시 복원했어!**",
          };
          const nextMessages = [...messagesRef.current, restoreMsg];
          setMessages(nextMessages);
          busRef.current?.postMessage({
            type: "SYNC_CHAT_LOG",
            messages: nextMessages,
            sessionId: currentSessionIdRef.current,
          } as ZenaBusEvent);
          pushAvatarTaskNotice("done", "5090 Basalt(QFN_DQ8) 복원 완료!");
        } else if (is5090Basalt) {
          const unloadMsg: Message = {
            role: "assistant",
            content:
              "🧹 **5090 Basalt(`QFN_DQ8`) VRAM 언로드를 완료했어!**",
          };
          const nextMessages = [...messagesRef.current, unloadMsg];
          setMessages(nextMessages);
          busRef.current?.postMessage({
            type: "SYNC_CHAT_LOG",
            messages: nextMessages,
            sessionId: currentSessionIdRef.current,
          } as ZenaBusEvent);
          pushAvatarTaskNotice("done", "5090 Basalt(QFN_DQ8) VRAM 언로드 완료!");
        }
      } else if (is5090Comfy) {
        pushAvatarTaskNotice("error", data?.error || "QFN_DQ8 복원에 실패했어…");
      } else if (is5090Basalt) {
        pushAvatarTaskNotice("error", data?.error || "QFN_DQ8 VRAM 언로드에 실패했어…");
      }
    } catch (e) {
      console.error("워크플로우 상태 초기화 실패:", e);
      if (is5090Comfy) {
        pushAvatarTaskNotice("error", "QFN_DQ8 복원 요청 중 오류가 발생했어…");
      } else if (is5090Basalt) {
        pushAvatarTaskNotice("error", "QFN_DQ8 VRAM 언로드 요청 중 오류가 발생했어…");
      }
    }
  };

  // Hermes MCP 서버 목록 로드
  const fetchMcpServers = useCallback(async () => {
    setMcpLoading(true);
    try {
      const res = await fetch("/api/mcp");
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.servers)) {
          setMcpServers(data.servers);
        }
        if (data.profiles) {
          setHermesProfiles(data.profiles);
        }
      }
    } catch (e) {
      console.error("MCP 목록 로드 실패:", e);
    } finally {
      setMcpLoading(false);
    }
  }, []);

  // MCP 프로필별 연결 토글 (로컬 zena-fast / 외부 zena)
  const handleToggleMcpProfile = async (
    id: string,
    profile: "zena" | "zena-fast",
    enabled: boolean
  ) => {
    setMcpBusyServerId(id);
    try {
      const res = await fetch("/api/mcp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "toggle", id, profile, enabled }),
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.servers)) {
        setMcpServers(data.servers);
        if (data.profiles) setHermesProfiles(data.profiles);
        if (data.needsReload) setMcpNeedsReload(true);
      } else {
        console.error("MCP 프로필 토글 실패:", data?.error);
      }
    } catch (e) {
      console.error("MCP 프로필 토글 실패:", e);
    } finally {
      setMcpBusyServerId(null);
    }
  };

  // 새 MCP 서버 등록 (Suno 등)
  const handleAddMcpServer = async (input: NewMcpServerInput) => {
    const res = await fetch("/api/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "add", ...input }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error || "MCP 서버 등록에 실패했습니다.");
    }
    if (Array.isArray(data.servers)) {
      setMcpServers(data.servers);
    }
    if (data.profiles) {
      setHermesProfiles(data.profiles);
    }
    if (data.needsReload) setMcpNeedsReload(true);
  };

  // MCP 서버 삭제
  const handleDeleteMcpServer = async (id: string) => {
    setMcpBusyServerId(id);
    try {
      const res = await fetch("/api/mcp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete", id }),
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.servers)) {
        setMcpServers(data.servers);
        if (data.profiles) setHermesProfiles(data.profiles);
        if (data.needsReload) setMcpNeedsReload(true);
      }
    } catch (e) {
      console.error("MCP 서버 삭제 실패:", e);
    } finally {
      setMcpBusyServerId(null);
    }
  };

  // Hermes 게이트웨이 리로드 (MCP 변경사항 즉시 반영)
  const handleReloadMcpGateway = async () => {
    setMcpReloading(true);
    pushAvatarTaskNotice("running", "Hermes MCP 게이트웨이 반영 중…");
    try {
      const res = await fetch("/api/mcp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reload" }),
      });
      const data = await res.json();
      if (res.ok) {
        if (Array.isArray(data.servers)) setMcpServers(data.servers);
        if (data.profiles) setHermesProfiles(data.profiles);
        setMcpNeedsReload(false);
        pushAvatarTaskNotice("done", "MCP 변경사항이 게이트웨이에 반영됐어!");
      } else {
        pushAvatarTaskNotice("error", data?.error || "게이트웨이 반영 실패");
      }
    } catch (e) {
      console.error("Hermes 게이트웨이 리로드 실패:", e);
      pushAvatarTaskNotice("error", "게이트웨이 리로드 요청 실패");
    } finally {
      setMcpReloading(false);
    }
  };

  // [Fast-Path] 직통 미디어 생성 핸들러 (LLM 추론 바이패스)
  // /영상 -> 5090 고정, /이미지 -> 노드 지정 or 접속 상태로 선택 (둘 다 켜져 있으면 질문)
  const handleDirectGeneration = async (
    rawText: string,
    cleanPrompt: string,
    taskType: "video" | "image",
    forcedNode?: ImageNode,
    forcedEngine?: { choice: EngineChoice; installed: LoraInfo[] | null },
    auto = false // 미디어 직통 생성 모드: 한가한 노드를 고르고 3090 엔진은 묻지 않는다
  ) => {
    // 1. 사용자 메시지 등록
    const userMsg: Message = { role: "user", content: rawText };
    const updatedMessages = [...messages, userMsg];
    setMessages(updatedMessages);

    const activeSessionId = ensureSessionId();
    const isVideo = taskType === "video";

    // 1-1. 렌더 노드 결정
    let imageNode: ImageNode = "3090";
    let promptText = cleanPrompt;
    if (isVideo) {
      const st = await fetchImageNodeStatus();
      if (auto && st?.["5090"].available && !st["5090"].idle) {
        setMessages([
          ...updatedMessages,
          { role: "assistant", content: "⏳ 영상은 5090에서만 만들 수 있는데 지금 다른 작업 중이라 보내지 않았어. 끝난 뒤 다시 요청해줘." },
        ]);
        setIsStreaming(false);
        return;
      }
      if (st && !st["5090"].available) {
        setMessages([
          ...updatedMessages,
          { role: "assistant", content: "⚠️ 영상은 5090 렌더팜에서만 만들 수 있는데 지금 B컴(5090)이 꺼져 있거나 응답이 없어. B컴을 켠 뒤 다시 요청해줘." },
        ]);
        setIsStreaming(false);
        return;
      }
    } else if (forcedNode) {
      imageNode = forcedNode;
    } else {
      const explicit = detectExplicitImageNode(cleanPrompt);
      promptText = explicit.cleanPrompt || cleanPrompt;
      if (explicit.node) {
        imageNode = explicit.node;
      } else {
        const status = await fetchImageNodeStatus();
        const picked = auto ? pickIdleImageNode(status) : pickImageNode(status);
        if (!picked) {
          // 둘 다 켜져 있음 → 사용자에게 선택을 묻고 다음 답을 기다린다
          pendingImageRef.current = { stage: "node", cleanPrompt: promptText, auto };
          setMessages([...updatedMessages, { role: "assistant", content: NODE_CHOICE_QUESTION }]);
          setIsStreaming(false);
          return;
        }
        imageNode = picked;
      }
    }

    if (!isVideo && !promptText.trim()) {
      setMessages([
        ...updatedMessages,
        { role: "assistant", content: "💡 어떤 이미지를 만들지 프롬프트를 함께 적어줘! (예: `/이미지! 사이버펑크 도시의 네온 야경`)" },
      ]);
      setIsStreaming(false);
      return;
    }

    // 1-2. 3090이면 엔진 프리셋 + 추가 LoRA 결정 (프롬프트에 엔진이 적혀 있으면 묻지 않음)
    let engineSel = forcedEngine;
    if (!isVideo && imageNode === "3090" && !engineSel) {
      const explicitPreset = detectExplicitPreset(promptText);
      const installed = await fetchLoras();
      if (explicitPreset || auto) {
        engineSel = { choice: { preset: explicitPreset || ENGINE_PRESETS[0], extra: [] }, installed };
      } else {
        const letters = buildLoraLetters(installed || []);
        pendingImageRef.current = { stage: "engine", cleanPrompt: promptText, letters, installed };
        setMessages([...updatedMessages, { role: "assistant", content: buildEngineQuestion(letters) }]);
        setIsStreaming(false);
        return;
      }
    }

    // 2. 미들웨어: 추상 워크플로우 모듈 배당 & 노드 구조 최적화 프롬프트 생성
    const optimized = optimizePrompt(promptText, taskType);
    const is5090Image = !isVideo && imageNode === "5090";
    const resolved =
      !isVideo && !is5090Image && engineSel
        ? resolveEngineRequest(engineSel.choice, optimized.visualPrompt, promptText, optimized.aspectRatio, engineSel.installed)
        : null;
    const engineName3090 = resolved ? engineLabel(resolved.engine) : "FLUX.2 klein 4B";
    const assignedWorkflowId = isVideo ? "5090-comfy-minimax" : is5090Image ? "5090-h3-image" : "3090-comfy-klein";
    const assignedWorkflowName = isVideo ? "5090-Comfy-MiniMax" : is5090Image ? "5090-H3-Image" : `3090-${engineName3090}`;
    const assignedEngine = isVideo ? "minimax_h3" : is5090Image ? "minimax" : resolved?.engine || "klein4b";
    const sendTask = resolved ? { ...optimized, visualPrompt: resolved.prompt, aspectRatio: resolved.aspectRatio } : optimized;

    // 3. 접수 알림 메시지 즉각 출력
    const statusMsgContent = isVideo
      ? `🎬 **[${assignedWorkflowName} 직통 모듈 가동]**\n자연어 프롬프트를 MiniMax H3 비디오/오디오 노드 구조에 최적화해서 \`${assignedWorkflowName}\`로 전송했어.\n\n` +
        `* **비주얼 프롬프트**: \`${optimized.visualPrompt}\`\n` +
        `* **오디오 프롬프트**: \`${optimized.audioPrompt}\`\n` +
        `* **규격**: \`${optimized.resolution} (${optimized.aspectRatio}), 약 ${optimized.durationSec}초\`\n\n` +
        `⏳ *5090 텐서코어 렌더링 진행 중... (예상 소요시간: 약 85~95초)*`
      : is5090Image
      ? `🖼️ **[${assignedWorkflowName} 직통 모듈 가동]**\n프롬프트를 MiniMax-H3 Image에 맞춰 5090 미디어 렌더팜으로 보냈어!\n\n` +
        `* **프롬프트**: \`${optimized.visualPrompt}\`\n` +
        `* **규격**: \`${optimized.resolution} (${optimized.aspectRatio})\`\n\n` +
        `⏳ *5090 렌더링 중... (약 10~20초)*`
      : `🖼️ **[${assignedWorkflowName} 직통 모듈 가동]**\n프롬프트를 ${engineName3090}에 맞춰 3090 이미지 스튜디오로 보냈어!\n\n` +
        (resolved ? `* **엔진·LoRA**: \`${resolved.summary}\`\n` : "") +
        `* **프롬프트**: \`${sendTask.visualPrompt}\`\n` +
        `* **비율**: \`${sendTask.aspectRatio}\`\n\n` +
        `⏳ *3090 Ti 렌더링 중... (klein 약 5초 · SDXL 약 15~25초, 엔진이 바뀌면 +15초, 컨테이너가 꺼져 있으면 +10초)*`;

    const statusMsg: Message = { role: "assistant", content: statusMsgContent };
    setMessages([...updatedMessages, statusMsg]);
    setIsStreaming(false);
    pushAvatarTaskNotice(
      "running",
      isVideo ? `${assignedWorkflowName}로 영상을 렌더링 중이야…` : `${assignedWorkflowName}로 이미지를 그리는 중이야…`
    );

    try {
      const resp = await fetch("/api/generate/direct", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workflowId: assignedWorkflowId,
          engine: assignedEngine,
          node: isVideo ? "5090" : imageNode,
          task: sendTask,
          ...(resolved ? { loras: resolved.loras, negativePrompt: resolved.negativePrompt } : {}),
        }),
      });

      const resData = await resp.json();

      if (!resp.ok || !resData.success || resData.data?.error) {
        throw new Error(resData.error || resData.data?.error || "렌더팜 처리 중 알 수 없는 오류 발생");
      }

      // 렌더링 완료! 아티팩트 목록 즉시 동기화
      await fetchMediaArtifacts();

      const innerData = resData.data || {};
      const mediaList = Array.isArray(innerData.media) ? innerData.media : [];
      const firstMedia = mediaList[0];
      const rawElapsed = innerData.elapsed_seconds ?? innerData.execution_time_seconds;
      const elapsed = typeof rawElapsed === "number" ? `${rawElapsed.toFixed(1)}초` : "완료";
      const promptId = innerData.prompt_id || "N/A";
      const latestFile = firstMedia?.filename || "";
      const is3090 = resData.node === "3090";
      // 3090 결과는 로컬 디스크(D:\Artifact\3090)를 스트리밍해서, 컨테이너를 꺼도 링크가 살아 있게 한다
      const previewUrl =
        is3090 && latestFile
          ? `/api/artifacts/stream?path=${encodeURIComponent(
              `${firstMedia?.subfolder || "image"}/${latestFile}`
            )}&src=3090`
          : firstMedia?.preview_url || "";

      // Z:\ SMB 마운트 여부와 무관하게 ComfyUI HTTP view URL로 즉시 아티팩트 생성·오픈
      if (previewUrl) {
        const directArtifact: Artifact = {
          // 3090은 /api/artifacts/media 목록과 같은 id를 써서 중복 카드가 생기지 않게 한다
          id: is3090
            ? `media-3090-${firstMedia?.subfolder || "image"}-${latestFile}`
            : `media-direct-${promptId}-${latestFile || Date.now()}`,
          title: latestFile || `${assignedWorkflowName} Output`,
          type: isVideo ? "video" : "image",
          category: isVideo ? "video" : "image",
          content: previewUrl,
          createdAt: new Date().toISOString(),
          metadata: {
            filename: latestFile,
            comfyViewUrl: previewUrl,
            smbPath: firstMedia?.local_windows_path,
            modelUsed: isVideo ? "MiniMax-H3" : is3090 ? `${resolved?.summary || engineName3090} (3090 Ti)` : "MiniMax-H3 Image",
            renderNode: is3090 ? "RTX 3090 Ti" : "RTX 5090",
            workflowModule: assignedWorkflowName,
            prompt: sendTask.visualPrompt,
          },
        };
        setArtifacts((prev) => [directArtifact, ...prev.filter((a) => a.id !== directArtifact.id)]);
        setActiveArtifact(directArtifact);
        setIsCanvasOpen(true);
      }

      const completedMsgContent = isVideo
        ? `✨ **[${assignedWorkflowName} 영상 생성 완료!]**\n기다리느라 수고했어. 최적화된 비주얼과 오디오가 합성된 비디오가 완성됐어!\n\n` +
          `* **파일명**: \`${latestFile || "H3_video.mp4"}\`\n` +
          `* **소요 시간**: \`${elapsed}\`\n` +
          `* **Prompt ID**: \`${promptId}\`\n\n` +
          (previewUrl ? `👉 [🎬 영상 바로 보기](${previewUrl}) · 우측 아티팩트 캔버스에서도 재생할 수 있어.` : `👉 *우측 아티팩트 캔버스에서 재생할 수 있어.*`)
        : `✨ **[${assignedWorkflowName} 이미지 생성 완료!]**\n요청한 이미지 렌더링이 완료됐어. 우측 아티팩트 캔버스를 확인해 봐!\n\n` +
          (previewUrl ? `![${latestFile || "생성 이미지"}](${previewUrl})\n\n` : "") +
          `* **파일명**: \`${latestFile || "FLUX_image.png"}\`\n` +
          `* **소요 시간**: \`${elapsed}\`\n` +
          `* **Prompt ID**: \`${promptId}\``;

      const finalAssistantMsg: Message = { role: "assistant", content: completedMsgContent };
      const allMessages = [...updatedMessages, finalAssistantMsg];
      setMessages(allMessages);
      pushAvatarTaskNotice(
        "done",
        isVideo ? "영상 완성! 우측 캔버스에서 확인해 봐." : "이미지 완성! 우측 캔버스에 띄워뒀어."
      );

      // 세션 DB 저장
      const sessId = ensureSessionId();
      await fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: sessId,
          messages: allMessages,
        }),
      });
      fetchSessions();

      // 우측 아티팩트 캔버스 자동 오픈 (previewUrl 직접 아티팩트가 없을 때만 Z:\ 미디어 첫 항목으로 폴백)
      setIsCanvasOpen(true);
      if (!previewUrl) {
        setTimeout(async () => {
          try {
            const mResp = await fetch("/api/artifacts/media");
            if (mResp.ok) {
              const mData = await mResp.json();
              if (mData.artifacts && mData.artifacts.length > 0) {
                setActiveArtifact(mData.artifacts[0]);
              }
            }
          } catch (_) {}
        }, 500);
      }
    } catch (err: any) {
      console.error("[Fast-Path] 직접 생성 실패:", err);
      pushAvatarTaskNotice(
        "error",
        isVideo ? "영상 렌더링 중에 오류가 났어…" : "이미지 생성 중에 오류가 났어…"
      );
      const errorMsg: Message = {
        role: "assistant",
        content: `❌ **[렌더링 실패]** ${isVideo || imageNode === "5090" ? "5090 렌더팜" : "3090 이미지 스튜디오"} 처리 중 문제가 발생했어: ${err.message}\n(ComfyUI 상태나 네트워크 연결을 확인해 봐)`,
      };
      setMessages([...updatedMessages, errorMsg]);
    }
  };

  // [Fast-Path] SUNO 작곡 미들웨어 (디폴트 2단계 확인 + 다곡/자동 모드 즉시 생성)
  const handleMusicGeneration = async (rawText: string) => {
    const userMsg: Message = { role: "user", content: rawText };
    const sessionId = ensureSessionId();
    currentSessionIdRef.current = sessionId;
    const baseMessages = [...messagesRef.current, userMsg];
    messagesRef.current = baseMessages;
    setMessages(baseMessages);

    const instrumental = /(연주곡|가사\s*없|보컬\s*없|instrumental|bgm|배경\s*음악)/i.test(rawText);
    const cleanOrder = rawText.replace(/^\/(?:작곡|수노|suno|음악)\s*/i, "").trim();
    const countMatch = cleanOrder.match(/(\d+)\s*곡/);
    const batchCount = countMatch ? Math.min(10, Math.max(1, Number(countMatch[1]))) : 1;
    const isAutoSkipConfirm =
      batchCount > 1 || /(?:자동으로|확인\s*없이|바로\s*(?:생성|뽑)|--auto)/i.test(cleanOrder);

    setIsStreaming(true);
    setStreamingText(
      isAutoSkipConfirm
        ? `🎵 **[SUNO 자동 생성]** ${batchCount}곡 프리셋 컴파일 및 Suno MCP 요청 준비 중...`
        : `🎵 **[SUNO 초안 설계 중]** 최적 장르 프리셋 매칭 → 영문 Style & v2.0 감성 가사 작성 중... (약 15~30초 소요)`
    );
    pushAvatarTaskNotice("running", isAutoSkipConfirm ? "Suno 자동 생성 중…" : "SUNO 초안 작성 중…");

    const post = async (content: string) => {
      const all: Message[] = [...messagesRef.current, { role: "assistant", content }];
      messagesRef.current = all;
      setMessages(all);
      await fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: sessionId, messages: all }),
      }).catch(() => {});
      fetchSessions();
    };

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
        `\n> 이대로 Suno 생성하려면 **\`생성\`** (또는 \`진행\`/\`ok\`), 수정하려면 수정 지시(예: \`제목은 ...\`, \`프리코러스 1마디 정적 추가\`, \`안티드롭으로 바꿔줘\`), 아예 새로 뽑으려면 **\`다시\`**, 취소하려면 **\`취소\`**라고 말해줘!`,
      ]
        .filter(Boolean)
        .join("\n");
    };

    const callMusicApi = async (body: object) => {
      const resp = await fetch("/api/generate/music", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await resp.json();
      if (!resp.ok || data.error) throw new Error(data.error || `HTTP ${resp.status}`);
      return data;
    };

    try {
      if (isAutoSkipConfirm) {
        setPendingSunoDraft(null);
        const results: string[] = [];
        for (let i = 1; i <= batchCount; i++) {
          setStreamingText(`🎵 **[SUNO 자동 생성 ${i}/${batchCount}]** 프리셋 컴파일 → 공식 Suno MCP 요청 중...`);
          pushAvatarTaskNotice("running", `Suno 자동 생성 ${i}/${batchCount} 요청 중…`);
          const data = await callMusicApi({
            description: cleanOrder,
            instrumental: instrumental ? true : undefined,
            download: false,
          });
          const links = Array.isArray(data.songUrls) ? data.songUrls.join(" / ") : "";
          results.push(`**${i}. ${data.title || "Untitled"}** (\`${data.presetId || "auto"}\`) — ${links}`);
        }
        await post(
          [
            `🎵 **SUNO 자동 생성 완료 (${batchCount}곡 요청 · 확인 단계 생략 · 다운로드 크레딧 0 차감)**`,
            "",
            ...results,
            `\n> 1~2분 뒤 Suno에서 바로 들어보고, 마음에 드는 곡 ID를 알려주면 로컬(\`D:\\Artifact\\suno\`)로 받아줄게!`,
          ].join("\n")
        );
        pushAvatarTaskNotice("done", `${batchCount}곡 Suno 생성 요청 완료!`);
      } else {
        // 디폴트: 초안(제목·영문 Style·가사) 먼저 출력 후 승인/수정/재생성 대기
        const drRes = await fetch("/api/workflows/suno/draft", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            description: cleanOrder,
            instrumental: instrumental ? true : undefined,
          }),
        });
        const drData = await drRes.json();
        if (!drRes.ok || !drData.ok) throw new Error(drData.error || `HTTP ${drRes.status}`);
        setPendingSunoDraft({ draftId: drData.draft.draft_id, order: cleanOrder });
        await post(
          formatSunoDraftCard(drData.draft, drData.lint, "🎵 **SUNO 작곡 초안 준비 완료! (Suno 전송 전 검토 단계)**")
        );
        pushAvatarTaskNotice("done", "초안 준비 완료! 확인하고 '생성' 또는 수정 지시를 말해줘.");
      }
    } catch (err: any) {
      console.error("[Fast-Path] 음악 생성 실패:", err);
      pushAvatarTaskNotice("error", "음악 생성 중에 오류가 났어…");
      await post(
        `❌ **[음악 생성 실패]** ${err.message}\n(곡이 이미 만들어졌을 수 있으니, 다시 요청하기 전에 Suno 라이브러리를 확인해 줘)`
      );
    } finally {
      setIsStreaming(false);
      setStreamingText("");
    }
  };

  // 보류 중인 SUNO 초안(pendingSunoDraftRef)에 대한 승인 / 재생성 / 수정 / 취소 처리
  const handlePendingSunoReply = async (text: string) => {
    const pending = pendingSunoDraftRef.current;
    if (!pending) return;

    const sessionId = ensureSessionId();
    currentSessionIdRef.current = sessionId;
    const userMsg: Message = { role: "user", content: text };
    const withUser: Message[] = [...messagesRef.current, userMsg];
    messagesRef.current = withUser;
    setMessages(withUser);

    const post = async (content: string) => {
      const all: Message[] = [...messagesRef.current, { role: "assistant", content }];
      messagesRef.current = all;
      setMessages(all);
      await fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: sessionId, messages: all }),
      }).catch(() => {});
      fetchSessions();
    };

    const t = text.trim();
    const isApprove = /^(?:생성|진행|좋아|오케이|ok|okay|go|확정|승인|뽑아|만들어|이대로|ㄱㄱ|고)(?:해줘|해|하자|요|!|\.)*$/i.test(t);
    const isRegen = /^(?:다시|재생성|새로|다시\s*만들어|다시\s*짜|리롤)(?:줘|해줘|해|요|!|\.)*$/i.test(t);
    const isCancel = /^(?:취소|그만|패스|안할래|cancel|stop)(?:해줘|해|요|!|\.)*$/i.test(t);

    if (isCancel) {
      setPendingSunoDraft(null);
      await post("🎵 SUNO 작곡 초안 대기를 취소했어. 새로 만들고 싶을 때 `/작곡`으로 불러줘!");
      return;
    }

    const formatCard = (draft: any, lint: any, heading: string, diffText?: string) => {
      const techniques = Array.isArray(draft?.applied_techniques)
        ? draft.applied_techniques.map((x: string) => `- ${x}`).join("\n")
        : "";
      return [
        heading,
        `- **제목:** ${draft?.title || "Untitled"}`,
        `- **적용 프리셋:** \`${draft?.preset_id || "auto"}\` · **대비 점수:** \`${lint?.contrast_score ?? 100}/100\` · **버전:** \`v${draft?.version ?? 1}\` (\`${draft?.draft_id || "-"}\`)`,
        techniques ? `\n**적용 기법**\n${techniques}` : "",
        diffText ? `\n**수정 내역 (Diff)**\n\`\`\`diff\n${diffText}\n\`\`\`` : "",
        draft?.style_prompt ? `\n**영문 Style (${draft.style_prompt.length}/1000자)**\n\`\`\`text\n${draft.style_prompt}\n\`\`\`` : "",
        draft?.lyrics ? `\n**가사**\n\`\`\`text\n${draft.lyrics}\n\`\`\`` : "\n*(연주곡 Instrumental 모드 — 가사 없음)*",
        `\n> 이대로 Suno 생성하려면 **\`생성\`**, 수정하려면 수정 지시, 아예 새로 뽑으려면 **\`다시\`**, 취소하려면 **\`취소\`**라고 말해줘!`,
      ]
        .filter(Boolean)
        .join("\n");
    };

    setIsStreaming(true);
    setStreamingText(
      isApprove
        ? "🎵 **[Suno MCP 생성 요청 중]** 공식 Suno 서버에 곡 생성을 보내는 중..."
        : isRegen
        ? "🎵 **[초안 재생성 중]** 새로운 제목·스타일·가사를 다시 짜는 중..."
        : "🎵 **[초안 정밀 수정 중]** 요청한 수정 사항을 반영하고 피드백 정리 중... (약 10~20초 소요)"
    );

    try {
      if (isApprove) {
        pushAvatarTaskNotice("running", "공식 Suno MCP로 음원 생성 요청 중…");
        const genRes = await fetch("/api/workflows/suno/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ draftId: pending.draftId, createOnly: true }),
        });
        const genData = await genRes.json();
        if (!genRes.ok || !genData.ok) throw new Error(genData.error || `HTTP ${genRes.status}`);
        setPendingSunoDraft(null);
        const links = Array.isArray(genData.songUrls)
          ? genData.songUrls.map((u: string, i: number) => `${i + 1}. ${u}`).join("\n")
          : "";
        await post(
          [
            `🎵 **Suno 공식 MCP 생성 요청 완료!** (\`${genData.draftId}\` v${genData.version})`,
            links ? `\n**Suno 바로 듣기 (다운로드 크레딧 0 차감)**\n${links}` : "",
            `\n> 1~2분 뒤 Suno에서 바로 들어보고, 마음에 드는 곡 ID를 알려주면 로컬(\`D:\\Artifact\\suno\`)로 받아줄게!`,
          ]
            .filter(Boolean)
            .join("\n")
        );
        pushAvatarTaskNotice("done", "Suno 생성 요청 완료!");
      } else if (isRegen) {
        pushAvatarTaskNotice("running", "같은 주문으로 초안 다시 생성 중…");
        const drRes = await fetch("/api/workflows/suno/draft", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ description: pending.order }),
        });
        const drData = await drRes.json();
        if (!drRes.ok || !drData.ok) throw new Error(drData.error || `HTTP ${drRes.status}`);
        setPendingSunoDraft({ draftId: drData.draft.draft_id, order: pending.order });
        await post(formatCard(drData.draft, drData.lint, "🎵 **SUNO 작곡 초안 다시 생성 완료! (검토 후 생성)**"));
        pushAvatarTaskNotice("done", "새 초안 준비 완료!");
      } else {
        pushAvatarTaskNotice("running", "초안 정밀 수정 중…");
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
        await post(
          formatCard(
            revData.draft,
            revData.lint,
            `✅ **수정 완료! (v${revData.draft?.version ?? ""})**\n> 💬 **반영 내용:** ${feedbackText}`,
            lastRev?.diff_summary && lastRev.diff_summary !== "(no diff)" ? lastRev.diff_summary : undefined
          )
        );
        pushAvatarTaskNotice("done", "수정 반영 완료! 더 고칠 거 있으면 계속 말해줘.");
      }
    } catch (err: any) {
      pushAvatarTaskNotice("error", "SUNO 초안 처리 오류");
      await post(`❌ **[SUNO 초안 처리 오류]** ${err?.message || String(err)}`);
    } finally {
      setIsStreaming(false);
      setStreamingText("");
    }
  };

  // 메시지 전송 로직 (3D 위젯 리더와 연동 or 독립 처리)
  const handleSendMessage = async (text: string, options?: { mediaDirect?: boolean; images?: string[] }) => {
    const images = options?.images;
    // [Fast-Path] 미디어 제어 명령은 답변/스트리밍 없이 오직 액션만 조용히 즉각 실행!
    // 이미지를 첨부한 메시지는 명령 단축 경로를 건너뛰고 모델에게 보낸다
    const directAction = images ? null : detectMediaIntent(text);
    if (directAction) {
      console.log(`[MediaControl/Chat] 조용한 직통 제어 실행: ${directAction}`);
      await triggerMediaControl(directAction);
      return;
    }

    // [Fast-Path] 새 대화 명령은 세션 보관 후 즉각 초기화!
    if (!images && isNewChatIntent(text)) {
      console.log(`[ChatCommand/Chat] 새 대화 명령 감지 -> 새 대화 실행`);
      await handleNewChat();
      return;
    }

    // [Fast-Path] 모니터 끄기 명령은 디스플레이 절전 스크립트를 조용히 즉각 실행!
    if (!images && isMonitorOffIntent(text)) {
      console.log(`[SystemControl/Chat] 모니터 끄기 명령 감지 -> 디스플레이 화면 끄기 실행`);
      await triggerMonitorOff();
      return;
    }

    // [Fast-Path] K-POP MV 메타워크플로우 트리거 (/뮤비, /kpop, /mv)
    const mvTriggerMatch = text.trim().match(/^\/(뮤비|kpop|mv)(?:\s+([\s\S]+))?$/i);
    if (!images && mvTriggerMatch) {
      const rawArgs = (mvTriggerMatch[2] || "").trim();
      const isDryRun = /(--dry|드라이런)/i.test(rawArgs);
      const cleanedConcept = rawArgs.replace(/(--dry|드라이런)/gi, "").trim();
      const metaWf = workflows.find((w) => w.moduleType === "meta_pipeline");
      const finalConcept =
        cleanedConcept ||
        metaWf?.defaultConcept ||
        "20대 4인조 K-POP 걸그룹 네온 사이버팝 댄스 MV — 서울 네온 스카이라인 옥상과 홀로그램 무대";
      const userMsg: Message = { role: "user", content: text };
      setMessages((prev) => [...prev, userMsg]);
      await handleRunMetaPipeline({
        workflowId: metaWf?.id || "kpop-mv-meta-pipeline",
        concept: finalConcept,
        shotCount: 4,
        maxReviseAttempts: 2,
        aspectRatio: "16:9",
        dryRun: isDryRun,
      });
      return;
    }

    // [Fast-Path] /이미지! 보류 질문에 대한 답: 노드 선택("어디서?") 또는 3090 엔진·LoRA 선택
    if (!images && pendingImageRef.current) {
      const pending = pendingImageRef.current;
      pendingImageRef.current = null;
      if (pending.stage === "node") {
        const choice = parseNodeChoice(text);
        if (choice) {
          await handleDirectGeneration(text, pending.cleanPrompt, "image", choice, undefined, pending.auto);
          return;
        }
      } else {
        const engineChoice = parseEngineChoice(text, pending.letters);
        if (engineChoice) {
          await handleDirectGeneration(text, pending.cleanPrompt, "image", "3090", {
            choice: engineChoice,
            installed: pending.installed,
          });
          return;
        }
      }
      // 선택 답이 아니면 보류 요청은 버리고 평소대로 처리
    }

    // [Fast-Path] SUNO 배치 (/곡공장, /한의원bgm): 곡수가 없으면 먼저 묻고, 답을 받은 뒤에만 실행
    if (!images) {
      const batch = readSunoBatchChat(text, pendingSunoBatchRef.current);
      pendingSunoBatchRef.current = batch.type === "ask" ? batch.kind : null;
      if (batch.type !== "none") {
        const sessionId = ensureSessionId();
        currentSessionIdRef.current = sessionId;
        messagesRef.current = [...messagesRef.current, { role: "user", content: text }];
        setMessages(messagesRef.current);
        let reply = "";
        if (batch.type === "launch") {
          setIsStreaming(true);
          setStreamingText("🎵 크레딧과 QFN 상태를 확인하고 시작하는 중...");
          reply = (await requestSunoBatch(batch.kind, { count: batch.count })).message;
          setIsStreaming(false);
          setStreamingText("");
          fetchWorkflows();
        } else {
          reply = batch.message;
        }
        const all: Message[] = [...messagesRef.current, { role: "assistant", content: reply }];
        messagesRef.current = all;
        setMessages(all);
        fetch("/api/sessions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: sessionId, messages: all }),
        }).catch(() => {});
        return;
      }
    }

    // [Fast-Path] SUNO 작곡 초안 검토 대기 중일 때 승인/재생성/수정/취소 처리
    const sunoSlashMatch = !images ? text.trim().match(/^\/(?:작곡|수노|suno|음악)(?:\s+([\s\S]*))?$/i) : null;
    if (!images && pendingSunoDraftRef.current && !sunoSlashMatch && !text.trim().startsWith("/")) {
      await handlePendingSunoReply(text);
      return;
    }

    // [Fast-Path] SUNO 작곡 슬래시 명령 (/작곡, /수노, /suno, /음악)
    if (!images && sunoSlashMatch) {
      const sunoOrder = (sunoSlashMatch[1] || "").trim();
      if (!sunoOrder) {
        const sessionId = ensureSessionId();
        const helpMsg =
          "🎵 어떤 음악을 만들지 장르·주제·분위기를 적어줘!\n- 1곡 검토 후 생성(기본): `/작곡 비 오는 새벽 드라이브 시티팝`\n- 확인 없이 자동 다곡 생성: `/작곡 한의원 대금 명상곡 3곡 자동으로 뽑아줘`";
        const all: Message[] = [...messagesRef.current, { role: "user", content: text }, { role: "assistant", content: helpMsg }];
        messagesRef.current = all;
        setMessages(all);
        fetch("/api/sessions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: sessionId, messages: all }),
        }).catch(() => {});
        return;
      }
      await handleMusicGeneration(sunoOrder);
      return;
    }

    // [Fast-Path] 미디어 생성 트리거: /영상 -> 5090 고정, /이미지 -> 노드 지정/접속 상태로 선택
    const genTrigger = detectGenerationTrigger(text);
    if (!images && genTrigger.isTrigger && genTrigger.type) {
      console.log(`[Fast-Path/Chat] 미디어 생성 직통 트리거 감지 (${genTrigger.type}): ${genTrigger.cleanPrompt}`);
      await handleDirectGeneration(text, genTrigger.cleanPrompt, genTrigger.type);
      return;
    }

    // [Fast-Path] 미디어 직통 생성 모드: 슬래시 명령 없이 바로 생성 (음악은 Suno)
    const directType = options?.mediaDirect && !images ? detectDirectMediaType(text) : null;
    if (directType === "music") {
      await handleMusicGeneration(text);
      return;
    }
    if (directType) {
      await handleDirectGeneration(text, text.trim(), directType, undefined, undefined, true);
      return;
    }

    cancelGuardUntilRef.current = 0;
    const userMsg: Message = { role: "user", content: text, ...(images ? { images } : {}) };
    const updatedMessages = [...messages, userMsg];
    setMessages(updatedMessages);
    setIsStreaming(true);
    setStreamingText("");
    setCurrentTps(null);

    // [핵심] 첫 메시지 전송 시점에 세션 ID를 즉시 확정하여 이후 모든 턴에서 100% 동일 세션으로 누적 유지!
    const activeSessionId = ensureSessionId();

    // 1. 만약 3D 위젯이 연결되어 있다면 BroadcastChannel로 리더에게 위임
    if (isBodySynced && busRef.current) {
      busRef.current.postMessage({
        type: "USER_SEND_MESSAGE",
        text: text,
        model: selectedModel,
        profileOverride,
        messages: updatedMessages,
        sessionId: activeSessionId,
      } as ZenaBusEvent);
      return;
    }

    // 2. 단독 실행 모드: 직접 Hermes API 호출
    const controller = new AbortController();
    abortControllerRef.current = controller;
    let fullText = "";

    try {
      const timeBlock = buildCurrentTimePromptBlock();
      const messagesWithTime: Message[] =
        updatedMessages[0]?.role === "system"
          ? [
              {
                ...updatedMessages[0],
                content: `${updatedMessages[0].content}${timeBlock}`,
              },
              ...updatedMessages.slice(1),
            ]
          : [
              { role: "system", content: timeBlock.trim() },
              ...updatedMessages,
            ];

      const stream = await getChatResponseStream(
        messagesWithTime,
        "zena-local-api-key-2026",
        selectedModel,
        controller.signal,
        undefined,
        (tps) => {
          setCurrentTps(tps);
        },
        profileOverride
      );

      const reader = stream.getReader();
      activeReaderRef.current = reader;

      while (true) {
        if (controller.signal.aborted) break;
        const { done, value } = await reader.read();
        if (done || controller.signal.aborted) break;
        if (value) {
          fullText += value;
          setStreamingText(fullText);
        }
      }

      // 미디어 액션 태그 감지 및 실행
      let mediaActionTriggered = false;
      const mediaActionMatches = fullText.match(/\[action:(media_[a-zA-Z0-9_]+)\]/g);
      if (mediaActionMatches) {
        mediaActionMatches.forEach((match) => {
          const action = match.replace(/\[action:media_/, "").replace("]", "");
          triggerMediaControl(action);
          mediaActionTriggered = true;
        });
      }

      // 만약 LLM이 태그를 빠뜨렸다면 사용자 발화 기반 의도(Intent) 백업 감지
      if (!mediaActionTriggered) {
        const fallbackAction = detectMediaIntent(text);
        if (fallbackAction) {
          console.log(`[MediaControl/Chat] LLM 태그 누락 감지 -> 사용자 발화 기반 자동 트리거: ${fallbackAction}`);
          triggerMediaControl(fallbackAction);
          mediaActionTriggered = true;
        }
      }

      // [사용자 규칙] 미디어 제어 명령은 답변도 하지 말고 대화 기록에도 남기지 않음
      if (mediaActionTriggered) {
        console.log(`[MediaControl/Chat] 미디어 제어 실행 완료 -> 대화 기록 미저장`);
        setMessages(messages); // userMsg 추가 이전 상태로 원복!
        setIsStreaming(false);
        setStreamingText("");
        return;
      }

      // 화면 및 기록용 클린 텍스트 (태그 제거)
      const cleanContent = fullText.replace(/\[action:[a-zA-Z0-9_]+\]/g, "").replace(/\[[a-zA-Z0-9_]+\]/g, "").trim();
      const assistantMsg: Message = { role: "assistant", content: cleanContent || fullText };
      const finalMessages = [...updatedMessages, assistantMsg];
      setMessages(finalMessages);



      // 세션 DB 저장
      const sessId = ensureSessionId();
      const existingSession = sessionsRef.current.find((s) => s.id === sessId);
      const title = existingSession?.title;

      await fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: sessId,
          title: title,
          messages: finalMessages,
        }),
      });
      fetchSessions();

      // 코드 블록 감지 시 아티팩트 자동 등록
      const match = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/.exec(fullText);
      if (match) {
        const newArt: Artifact = {
          id: `art-${Date.now()}`,
          title: `${match[1].toUpperCase() || "CODE"} 아티팩트`,
          type: match[1] === "html" ? "html" : "code",
          language: match[1],
          content: match[2],
          createdAt: new Date().toISOString(),
        };
        setArtifacts((prev) => [newArt, ...prev]);
        setActiveArtifact(newArt);
        pushAvatarTaskNotice(
          "done",
          `${match[1] ? match[1].toUpperCase() + " " : ""}아티팩트 준비 완료!`
        );
      }
    } catch (err: any) {
      if (err.name === "AbortError") {
        if (fullText.trim()) {
          const assistantMsg: Message = { role: "assistant", content: fullText.trim() };
          const finalMessages = [...updatedMessages, assistantMsg];
          setMessages(finalMessages);

          const sessId = ensureSessionId();
          const existingSession = sessionsRef.current.find((s) => s.id === sessId);
          const title = existingSession?.title;

          fetch("/api/sessions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              id: sessId,
              title: title,
              messages: finalMessages,
            }),
          })
            .then(() => fetchSessions())
            .catch((e) => console.error("중단 세션 DB 저장 실패:", e));
        }
      } else {
        console.error("채팅 에러:", err);
        setMessages((prev) => [
          ...prev,
          { role: "assistant", content: `오류가 발생했습니다: ${err.message}` },
        ]);
      }
    } finally {
      activeReaderRef.current = null;
      setIsStreaming(false);
      setStreamingText("");
      abortControllerRef.current = null;
    }
  };

  // 스트리밍 및 TTS 즉시 중단 (추론/토큰 소비 중단)
  const handleStopStreaming = () => {
    cancelGuardUntilRef.current = Date.now() + 2500;
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    if (activeReaderRef.current) {
      activeReaderRef.current.cancel().catch(() => {});
      activeReaderRef.current = null;
    }
    // 3D 아바타 창으로도 중단 이벤트 전달하여 음성 및 애니메이션 즉시 정지
    busRef.current?.postMessage({ type: "CANCEL_STREAM" } as ZenaBusEvent);
    setIsStreaming(false);
    setStreamingText("");
    setAvatarTaskNotice(null);
  };


  // Z:\output 실시간 스토리지에서 미디어 아티팩트 동기화
  const fetchMediaArtifacts = useCallback(async (forceRefresh = false) => {
    try {
      const url = forceRefresh ? `/api/artifacts/media?refresh=1&t=${Date.now()}` : "/api/artifacts/media";
      const resp = await fetch(url, { cache: "no-store" });
      if (!resp.ok) return;
      const data = await resp.json();
      if (data.artifacts && Array.isArray(data.artifacts)) {
        setArtifacts((prev) => {
          const mediaIds = new Set(data.artifacts.map((a: Artifact) => a.id));
          const nonMedia = prev.filter((a) => !mediaIds.has(a.id) && !a.id.startsWith("media-"));
          return [...data.artifacts, ...nonMedia];
        });
        // 캔버스가 열려있거나 열릴 때 activeArtifact가 없으면 최신 미디어 자동 선택,
        // 이미 열려 있는 아티팩트가 갱신됐으면 최신 메타데이터/URL로 즉시 교체
        setActiveArtifact((cur) => {
          if (!cur && data.artifacts.length > 0) {
            return data.artifacts[0];
          }
          if (cur) {
            const updated = data.artifacts.find((a: Artifact) => a.id === cur.id);
            if (
              updated &&
              (updated.content !== cur.content ||
                updated.title !== cur.title ||
                updated.metadata?.mtimeMs !== cur.metadata?.mtimeMs)
            ) {
              return updated;
            }
          }
          return cur;
        });
      }
    } catch (e) {
      console.warn("[MediaSync] 아티팩트 동기화 실패:", e);
    }
  }, []);

  // localStorage를 통한 아티팩트 자동 오픈 동기화 (창 생성/전환 시 지연 완벽 보정)
  const checkAutoOpenArtifact = useCallback(() => {
    if (typeof window === "undefined") return;
    try {
      const saved = localStorage.getItem("zena_auto_open_artifact");
      const force = localStorage.getItem("zena_force_canvas_open");
      if (saved || force === "true") {
        if (saved) {
          const parsed: Artifact = JSON.parse(saved);
          if (parsed && parsed.id) {
            setActiveArtifact(parsed);
            setArtifacts((prev) => [parsed, ...prev.filter((a) => a.id !== parsed.id)]);
          }
        }
        setIsCanvasOpen(true);
        setIsCanvasOnly(false);
        localStorage.removeItem("zena_auto_open_artifact");
        localStorage.removeItem("zena_force_canvas_open");
      }
    } catch (e) {
      console.warn("[AutoOpenArtifact] 확인 실패:", e);
    }
  }, []);

  // BroadcastChannel 초기화 및 5090 워크플로우 동기화
  useEffect(() => {
    fetchSessions();
    fetchWorkflows();
    fetchMcpServers();
    fetchMediaArtifacts();
    checkAutoOpenArtifact();

    // 창이 포커스를 받거나 localStorage 이벤트 발생 시 즉시 감지하여 캔버스 오픈
    const handleFocus = () => {
      checkAutoOpenArtifact();
      fetchMediaArtifacts();
    };
    window.addEventListener("focus", handleFocus);
    window.addEventListener("storage", checkAutoOpenArtifact);

    // 주기적으로 5090 워크플로우 상태 및 미디어 아티팩트 갱신 (10초 주기)
    const pollTimer = setInterval(() => {
      fetchWorkflows();
      fetchMediaArtifacts();
    }, 10000);

      if (typeof window !== "undefined" && "BroadcastChannel" in window) {
        const channel = new BroadcastChannel("zena_agent_bus");
        busRef.current = channel;

        channel.onmessage = (event: MessageEvent<ZenaBusEvent>) => {
          const data = event.data;
          if (!data) return;

          switch (data.type) {
            case "RES_SNAPSHOT":
              setIsBodySynced(true);
              if (data.payload.messages?.length) {
                setMessages(data.payload.messages);
              }
              if (data.payload.sessionId !== undefined) {
                syncCurrentSessionId(data.payload.sessionId ?? null);
              }
              if (data.payload.selectedModel) {
                setSelectedModel(data.payload.selectedModel);
              }
              if (data.payload.profileOverride) {
                setProfileOverride(data.payload.profileOverride);
              }
              if (data.payload.currentArtifact) {
                const art = data.payload.currentArtifact;
                setActiveArtifact(art);
                setArtifacts((prev) => [art, ...prev.filter((a) => a.id !== art.id)]);
                setIsCanvasOpen(true);
                setIsCanvasOnly(false);
              }
              if (typeof data.payload.isTtsEnabled === "boolean") {
                setIsTtsEnabled(data.payload.isTtsEnabled);
              }
              if (typeof data.payload.tps !== "undefined") {
                setCurrentTps(data.payload.tps);
              }
              break;

            case "SET_TTS":
              setIsTtsEnabled(data.enabled);
              break;

            case "MSG_CREATED":
              setMessages((prev) => {
                const last = prev[prev.length - 1];
                if (last && last.role === data.message.role && last.content === data.message.content) {
                  return prev;
                }
                return [...prev, data.message];
              });
              break;

            case "SYNC_CHAT_LOG":
              setMessages(data.messages);
              if (data.sessionId !== undefined) {
                syncCurrentSessionId(data.sessionId ?? null);
              }
              break;

            case "STREAM_START":
              if (Date.now() < cancelGuardUntilRef.current) break;
              setIsStreaming(true);
              setStreamingText("");
              setCurrentTps(null);
              break;

            case "STREAM_DELTA":
              if (Date.now() < cancelGuardUntilRef.current) break;
              setIsStreaming(true);
              setStreamingText((prev) => prev + data.delta);
              break;

            case "STREAM_END":
              setIsStreaming(false);
              setStreamingText("");
              if (Date.now() < cancelGuardUntilRef.current) break;
              if (data.sessionId) {
                syncCurrentSessionId(data.sessionId);
              }
              if (data.fullText) {
                const finalFullText = data.fullText;
                setMessages((prev) => {
                  const last = prev[prev.length - 1];
                  if (last && last.role === "assistant" && last.content === finalFullText) {
                    return prev;
                  }
                  return [...prev, { role: "assistant", content: finalFullText }];
                });
              }
              break;

            case "SESSION_SAVED":
              fetchSessions();
              break;

            case "ARTIFACT_OPEN":
              setActiveArtifact(data.payload);
              setArtifacts((prev) => [data.payload, ...prev.filter((a) => a.id !== data.payload.id)]);
              setIsCanvasOpen(true);
              setIsCanvasOnly(false);
              fetchMediaArtifacts();
              pushAvatarTaskNotice("done", "새 아티팩트를 캔버스에 띄웠어!");
              break;

            case "ARTIFACT_CLOSE":
              setActiveArtifact(null);
              break;

            case "MODEL_CHANGED":
              setSelectedModel(data.model);
              break;

            case "PROFILE_OVERRIDE_CHANGED":
              setProfileOverride(data.override);
              break;

            case "TPS_UPDATE":
              setCurrentTps(data.tps);
              break;
          }
        };

        // 오픈 즉시 3D 리더에게 스냅샷 요청
        channel.postMessage({ type: "REQ_SNAPSHOT" });

        return () => {
          clearInterval(pollTimer);
          window.removeEventListener("focus", handleFocus);
          window.removeEventListener("storage", checkAutoOpenArtifact);
          channel.close();
        };
      }
      return () => {
        clearInterval(pollTimer);
        window.removeEventListener("focus", handleFocus);
        window.removeEventListener("storage", checkAutoOpenArtifact);
      };
    }, [fetchSessions, fetchWorkflows, fetchMcpServers, fetchMediaArtifacts, checkAutoOpenArtifact, pushAvatarTaskNotice, syncCurrentSessionId]);

    const defaultProfile = getHermesProfileForModel(selectedModel);
    const effectiveProfile = getHermesProfileForModel(selectedModel, profileOverride);
    const isProfileOverridden =
      profileOverride !== "auto" && profileOverride !== defaultProfile;

    return (
      <>
        <Head>
          <title>ZENA Workspace | AI Agent Control Center</title>
          <meta name="description" content="제나(ZENA) 고성능 에이전트 워크스페이스 & Claude 스타일 아티팩트 제어 센터" />
          <link rel="icon" href="/favicon.ico" />
        </Head>

        <div className="flex flex-col h-screen w-screen overflow-hidden dsh-page-surface text-[var(--dsh-text-primary,#fff)] font-sans antialiased transition-colors duration-200">
          {/* VS Code 스타일 상단 헤더 & 레이아웃 제어 버튼들 */}
          <TopNavbar
            isSidebarOpen={!isSidebarCollapsed}
            onToggleSidebar={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
            isCanvasOpen={isCanvasOpen && Boolean(activeArtifact)}
            onToggleCanvas={() => {
              if (isCanvasOpen) {
                setIsCanvasOpen(false);
                setIsArtifactSplitMode(false);
                setIsCanvasOnly(false);
              } else {
                if (!activeArtifact && artifacts.length > 0) {
                  setActiveArtifact(artifacts[0]);
                }
                setIsCanvasOpen(true);
              }
            }}
            onResetLayout={handleResetLayout}
            isCanvasOnly={isCanvasOnly}
            onToggleCanvasOnly={handleToggleCanvasOnly}
            isArtifactSplitMode={isArtifactSplitMode}
            onToggleArtifactSplitMode={handleToggleArtifactSplitMode}
            sessionTitle={
              currentTab === "workspace"
                ? customWorkspaces.find((w) => w.workspace_id === activeWorkspaceCategory)?.title || "NSS 알파 트레이딩룸"
                : sessions.find((s) => s.id === currentSessionId)?.title || ""
            }
            selectedModelName={models.find((m) => m.id === selectedModel)?.name || selectedModel}
            selectedModel={selectedModel}
            mcpServers={mcpServers}
            hermesProfiles={hermesProfiles}
            profileOverride={profileOverride}
            onChangeProfileOverride={handleChangeProfileOverride}
            onOpenMcpTab={() => {
              setCurrentTab("mcp");
              setIsSidebarCollapsed(false);
            }}
            onOpenModelsTab={() => {
              setCurrentTab("models");
              setIsSidebarCollapsed(false);
            }}
            isBodySynced={isBodySynced}
            sidebarWidth={effectiveSidebarWidth}
            canvasWidth={canvasWidth}
            agentName={agentName}
            onOpenSettings={() => setIsGlobalSettingsOpen(true)}
            themeMode={themeMode}
            onChangeThemeMode={handleChangeThemeMode}
            speechStyle={speechStyle}
            onChangeSpeechStyle={handleChangeSpeechStyle}
            isAvatarVisible={isAvatarVisible}
            onToggleAvatar={handleToggleAvatar}
          />

          {/* 3단 분할 레이아웃 컨테이너 */}
          <div className="flex flex-1 w-full overflow-hidden relative">
            {/* 아티팩트 전용 모드가 아닐 때만 좌측 메뉴와 대화창/워크스페이스 렌더링 */}
            {!isCanvasOnly && (
              <>
                {/* 1. 좌측 사이드바 레일 & 6대 탭 (대화기록, LLM모델, 워크플로우, MCP서버, 아티팩트, 워크스페이스) */}
                <SidebarRail
                  currentTab={currentTab}
                  onChangeTab={(tab) => {
                    if (tab === "workspace") {
                      setIsArtifactSplitMode(false);
                      setActiveWorkspaceCategory("nss_alpha_desk");
                    }
                    setCurrentTab(tab);
                  }}
                  sessions={sessions}
                  currentSessionId={currentSessionId}
                  onSelectSession={(id) => {
                    setIsArtifactSplitMode(false);
                    loadSession(id);
                  }}
                  onPrefetchSession={prefetchSession}
                  onNewChat={() => {
                    setIsArtifactSplitMode(false);
                    handleNewChat();
                  }}
                  onDeleteSession={handleDeleteSession}
                  models={models}
                  selectedModel={selectedModel}
                  onSelectModel={handleSelectModel}
                  hermesProfiles={hermesProfiles}
                  profileOverride={profileOverride}
                  onChangeProfileOverride={handleChangeProfileOverride}
                  workflows={workflows}
                  onTriggerWorkflow={handleTriggerWorkflow}
                  nodeStatus={nodeStatus}
                  nodeTelemetry={nodeTelemetry}
                  runnerUrl={workflowRunnerUrl}
                  onRefreshWorkflows={fetchWorkflows}
                  onViewLogs={handleViewLogs}
                  onCreateWorkflow={handleCreateWorkflow}
                  onDeleteWorkflow={handleDeleteWorkflow}
                  onResetWorkflowStatus={handleResetWorkflowStatus}
                  metaRunState={metaRunState}
                  onRunMetaPipeline={handleRunMetaPipeline}
                  onAbortMetaPipeline={handleAbortMetaPipeline}
                  mcpServers={mcpServers}
                  mcpLoading={mcpLoading}
                  mcpNeedsReload={mcpNeedsReload}
                  mcpReloading={mcpReloading}
                  mcpBusyServerId={mcpBusyServerId}
                  onToggleMcpProfile={handleToggleMcpProfile}
                  onAddMcpServer={handleAddMcpServer}
                  onDeleteMcpServer={handleDeleteMcpServer}
                  onRefreshMcpServers={fetchMcpServers}
                  onReloadMcpGateway={handleReloadMcpGateway}
                  artifacts={artifacts}
                  onSelectArtifact={handleSelectArtifact}
                  onRefreshArtifacts={() => fetchMediaArtifacts(true)}
                  activeArtifactId={activeArtifact?.id}
                  isCollapsed={isSidebarCollapsed}
                  onToggleCollapse={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
                  panelWidth={effectiveSidebarWidth}
                  activeWorkspaceCategory={activeWorkspaceCategory}
                  onSelectWorkspaceCategory={(cat) => {
                    setIsArtifactSplitMode(false);
                    setActiveWorkspaceCategory(cat);
                    setCurrentTab("workspace");
                  }}
                  customWorkspaces={customWorkspaces}
                  onOpenBuilderModal={() => setIsBuilderModalOpen(true)}
                  onOpenSettings={() => setIsGlobalSettingsOpen(true)}
                />

                {/* 좌측 리사이저 바 (아티팩트 탭은 320px 고정이므로 숨김) */}
                {!isSidebarCollapsed && !isArtifactsTab && (
                  <div
                    onMouseDown={() => setIsDraggingLeft(true)}
                    onDoubleClick={() => setSidebarWidth(320)}
                    className="w-[5px] h-full cursor-col-resize hover:bg-[var(--zena-pink)] active:bg-[var(--zena-pink)] bg-transparent border-r border-[var(--dsh-border-subtle)] transition-colors z-20 shrink-0 select-none group"
                    title="드래그하여 사이드바 너비 조절 (더블클릭 시 320px 복원)"
                  >
                    <div className="w-[1px] h-full mx-auto bg-[var(--dsh-border-subtle)] group-hover:bg-[var(--zena-pink)]" />
                  </div>
                )}

                {/* 2. 중앙 컨텐츠: 픽셀 워크스페이스 또는 Claude 스타일 대화 타임라인 (좌우 2단 아티팩트 모드에서는 숨김) */}
                {!isArtifactSplitMode && (
                  <>
                    {currentTab === "workspace" ? (
                      <WorkspaceContainer
                        category={activeWorkspaceCategory}
                        onChangeCategory={setActiveWorkspaceCategory}
                        models={models}
                        selectedModel={selectedModel}
                        onOpenArtifact={handleSelectArtifact}
                        initialWorkspaces={customWorkspaces}
                      />
                    ) : (
                      <ChatTimeline
                        hasPendingSunoDraft={hasPendingSunoDraft}
                        messages={messages}
                        streamingText={streamingText}
                        isStreaming={isStreaming}
                        onSendMessage={handleSendMessage}
                        onStopStreaming={handleStopStreaming}
                        onOpenArtifact={handleSelectArtifact}
                        models={models}
                        selectedModel={selectedModel}
                        onSelectModel={handleSelectModel}
                        selectedModelName={models.find((m) => m.id === selectedModel)?.name || selectedModel}
                        activeProfile={effectiveProfile}
                        isProfileOverridden={isProfileOverridden}
                        isBodySynced={isBodySynced}
                        isTtsEnabled={isTtsEnabled}
                        onToggleTts={handleToggleTts}
                        userName={userName}
                        onUpdateUserName={handleUpdateUserName}
                        tps={currentTps}
                        isLoadingSession={isLoadingSession}
                      />
                    )}

                    {/* 우측 리사이저 바 (드래그하여 캔버스 너비 조절) */}
                    {isCanvasOpen && (activeArtifact || artifacts.length > 0) && (
                      <div
                        onMouseDown={() => setIsDraggingRight(true)}
                        onDoubleClick={() => setCanvasWidth(560)}
                        className="w-[5px] h-full cursor-col-resize hover:bg-[var(--zena-pink)] active:bg-[var(--zena-pink)] bg-transparent border-l border-[var(--dsh-border-subtle)] transition-colors z-20 shrink-0 select-none group"
                        title="드래그하여 캔버스 너비 조절 (더블클릭 시 560px 복원)"
                      >
                        <div className="w-[1px] h-full mx-auto bg-[var(--dsh-border-subtle)] group-hover:bg-[var(--zena-pink)]" />
                      </div>
                    )}
                  </>
                )}
              </>
            )}

            {/* 3. 우측 Claude 스타일 아티팩트 분할 캔버스 패널 (일반 분할 or 목록+아티팩트 2단 or 결과 전용 전체화면) */}
            {(isCanvasOnly || isArtifactSplitMode || (isCanvasOpen && (activeArtifact || artifacts.length > 0))) && (
              <ArtifactCanvas
                artifact={activeArtifact || (artifacts.length > 0 ? artifacts[0] : null)}
                onClose={() => {
                  setIsCanvasOpen(false);
                  setIsCanvasOnly(false);
                  setIsArtifactSplitMode(false);
                }}
                width={canvasWidth}
                isFullWidth={isCanvasOnly || isArtifactSplitMode}
              />
            )}
          </div>

          {/* 3.5 DSH 스타일 대화창 우측 하단 상주 3D 제나 아바타 플러그인 (워크룸·아티팩트 전용 모드에서만 숨김, 언마운트 방지) */}
          <EmbeddedZenaAvatar
            speechStyle={speechStyle}
            isCanvasOpen={isCanvasOpen && (Boolean(activeArtifact) || artifacts.length > 0)}
            canvasWidth={canvasWidth}
            streamingText={streamingText}
            isStreaming={isStreaming}
            isVisible={isAvatarVisible && !isCanvasOnly && !isArtifactSplitMode && currentTab !== "workspace"}
            taskNotice={avatarTaskNotice}
          />
        </div>

        {/* 4. 글로벌 환경설정 모달 (아이덴티티 & 테마 컬러) */}
        <GlobalSettingsModal
          isOpen={isGlobalSettingsOpen}
          onClose={() => setIsGlobalSettingsOpen(false)}
          onSettingsSaved={(newSettings) => {
            setAgentName(newSettings.agentName);
            setUserName(newSettings.userName);
            setThemeMode(newSettings.themeMode);
            setSpeechStyle(newSettings.speechStyle);
          }}
        />

        {/* 5. 스마트 워크플로 빌더 모달 */}
        <WorkspaceBuilderModal
          isOpen={isBuilderModalOpen}
          onClose={() => setIsBuilderModalOpen(false)}
          onCreated={(newConfig) => {
            setCustomWorkspaces((prev) => {
              const exists = prev.findIndex((w) => w.workspace_id === newConfig.workspace_id);
              if (exists >= 0) {
                const copy = [...prev];
                copy[exists] = newConfig;
                return copy;
              }
              return [...prev, newConfig];
            });
            setActiveWorkspaceCategory(newConfig.workspace_id);
            setCurrentTab("workspace");
          }}
        />
      </>
    );
  }
