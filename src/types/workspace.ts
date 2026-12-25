import { Message } from "@/features/messages/messages";

export type WorkspaceTab = "chat" | "models" | "workflow" | "mcp" | "artifacts" | "workspace" | "projects";

export type WorkspaceCategory = "clinic" | "trading" | "music_studio" | "video_studio" | string;

export type InteriorTheme = "clinic" | "trading" | "music_studio" | "video_studio" | "cyber_lab" | "office";

export type AgentState = "IDLE" | "THINKING" | "TOOL_CALL" | "WORKING" | "DONE" | "ERROR";

export type WorkspaceStation = {
  id: string;
  name: string;
  coords: [number, number]; // [gridX, gridY]
  icon: string;
  description?: string;
};

export type MultiAgentTopology =
  | "hierarchical"      // 1 수석 총괄 리더 + N 분과 전문 워커 (하달 및 종합)
  | "sequential"        // 순차적 릴레이 파이프라인 (A -> B -> C -> 검수)
  | "consensus"         // 동등한 피어 간 라운드 테이블 상호 토론 및 합의
  | "generator_critic"  // 생성자 - 비평가/검수자 순환 피드백 루프 (2~3인)
  | "fan_out_in";       // 1 디스패처 -> N 병렬 도구 수집 -> 1 애그리게이터

export type WorkflowEdge = {
  from: string;
  to: string;
  label?: string;
  flowType?: "dispatch" | "relay" | "feedback" | "aggregate" | "peer";
};

/**
 * 도구팩 = 쓸 수 있는 도구가 고정된 Hermes 프로필.
 * 에이전트마다 프로필을 만들지 않고, 이 중 하나와 LLM을 조합한다.
 */
export type ToolPackId = "pack-none" | "pack-web" | "pack-media" | "pack-quant" | "zena";

/** 게이트웨이 경로 /p/<profile>/ 에 쓰는 프로필 (기존 zena·zena-fast + 도구팩) */
export type GatewayProfileId = HermesProfileId | ToolPackId;

/** 에이전트 조합 필드 (LLM + 도구팩 + 앱 데이터 도구) */
export type AgentLoadout = {
  /** LLM 모델 별칭. 비우면 상단에서 선택한 모델 */
  model?: string;
  /** 비우면 기존 자동 배정 (zena / zena-fast) */
  toolPack?: ToolPackId;
  /** 앱이 LLM 호출 전에 직접 조회해 프롬프트에 넣는 데이터 도구 id */
  dataTools?: string[];
};

export type CustomAgentInput = AgentLoadout & {
  agent_id: string;
  name: string;
  role: string;
  color: string;
  persona: string;
  goal: string;
  workflow_steps: string[];
  mcp_tools: string[];
  stationType?: string;
  zoneName?: string;
  isLeader?: boolean;
  step_order?: number; // Sequential 단계 순서
};

export type CustomWorkspaceInput = {
  id?: string;
  title: string;
  subtitle: string;
  icon: string;
  themeColor: string;
  interiorTheme: InteriorTheme;
  description?: string;
  topology: MultiAgentTopology;
  agentCount: number;
  leader?: CustomAgentInput; // hierarchical 등에서 사용
  agents: CustomAgentInput[]; // 2~8인 동적 에이전트 배열
  subAgents?: CustomAgentInput[]; // 하위 호환용 (optional)
  edges?: WorkflowEdge[];
};

export type WorkspaceZone = {
  id: string;
  name: string;
  shortName: string;
  icon: string;
  bounds: [number, number, number, number]; // [minX, minY, maxX, maxY]
  color: string;
  isLeaderZone?: boolean; // 중앙 팀장실 여부
  description?: string;
};

export type WorkspaceAgent = AgentLoadout & {
  agent_id: string;
  name: string;
  role: string;
  state: AgentState;
  station?: string;
  coords: [number, number]; // [gridX, gridY]
  target_coords?: [number, number];
  status_message?: string;
  log_detail?: string;
  mcp_tools?: string[];
  color?: string;
  avatarIcon?: string;
  isLeader?: boolean;
  zoneId?: string;
  assignedProfile?: GatewayProfileId;
  assignedModel?: string;
};

export type AgentLogEntry = {
  id: string;
  timestamp: number;
  agent_id: string;
  agent_name: string;
  level: "info" | "warn" | "error" | "tool" | "thought";
  message: string;
  detail?: string;
};

export type WorkflowNode = {
  id: string;
  label: string;
  agent_id: string;
  status: "idle" | "running" | "completed" | "error";
  description: string;
};

/**
 * 팀 실행 엔진.
 * - llm_topology: 범용 LLM 토폴로지 오케스트레이터 (기본값)
 * - trading_desk: 실제 지수·뉴스·TDS 스크리너 데이터를 수집해 분석하는 트레이딩룸
 * - kpop_mv: K-POP MV 메타파이프라인 단계를 에이전트 상태로 중계
 */
export type WorkspaceRunner = "llm_topology" | "trading_desk" | "kpop_mv";

export type WorkspaceConfig = {
  workspace_id: WorkspaceCategory;
  runner?: WorkspaceRunner;
  title: string;
  subtitle: string;
  icon: string;
  themeColor: string;
  description: string;
  grid_size: [number, number]; // [cols, rows]
  interiorTheme?: InteriorTheme;
  isCustom?: boolean;
  topology?: MultiAgentTopology;
  zones?: WorkspaceZone[];
  stations: WorkspaceStation[];
  agents: WorkspaceAgent[];
  workflow_nodes?: WorkflowNode[];
  workflow_edges?: WorkflowEdge[];
};


export type ArtifactCategory = "video" | "image" | "audio" | "code" | "model3d";

export type Artifact = {
  id: string;
  title: string;
  type: "code" | "markdown" | "image" | "html" | "json" | "video" | "audio" | "model3d";
  category?: ArtifactCategory;
  language?: string;
  content: string; // code/markdown은 본문 텍스트, media는 스트리밍 URL(/api/artifacts/stream?...)
  createdAt: string;
  metadata?: {
    filename?: string;
    description?: string;
    size?: string;
    smbPath?: string;      // 예: Z:\output\video\H3_vid_0001.mp4
    comfyViewUrl?: string; // 예: http://zenos-b:8188/view?...
    modelUsed?: string;    // 예: MiniMax-H3, MiniMax-H3-Image, ACE-Step
    prompt?: string;
    seed?: number;
    resolution?: string;
    duration?: string;
    [key: string]: any;
  };
};

/**
 * 볼트 dashboard.md 표 한 행 = 다른 프로젝트 1개의 현황 카드.
 * status는 progress 값에서 서버가 유도한다 (0/미기록=upcoming, 1~99=in_progress, 100=done).
 */
export type ProjectCardStatus = "in_progress" | "upcoming" | "done";

export type ProjectCard = {
  /** dashboard.md 표의 "프로젝트" 열 (= project-folders.json의 키) */
  id: string;
  stage: string;
  /** 0~100, 숫자로 못 읽으면 null ("(미기록)" 등) */
  progress: number | null;
  blocker: string;
  updatedAt: string;
  status: ProjectCardStatus;
  /** project-folders.json에 경로가 등록돼 있으면 true */
  hasFolderPath: boolean;
};

/**
 * zenos-self-ops-mcp의 data/registry.json에 등록된 MCP 노드 한 개.
 * health.status가 정상/비정상 2열 분기 기준이다.
 */
export type ZenosNodeHealthStatus = "healthy" | "unhealthy";

export type ZenosNode = {
  node_id: string;
  url: string;
  model_id: string;
  role: string;
  health: {
    status: ZenosNodeHealthStatus;
    status_code: number | null;
    latency_ms: number | null;
    checked_at: string;
  };
  registered_at: string;
};

export type McpServer = {
  id: string;
  name: string;
  description: string;
  status: "connected" | "disconnected" | "connecting";
  type: "stdio" | "sse";
  endpoint?: string;
  command?: string | null;
  args?: string[];
  url?: string | null;
  timeout?: number | null;
  envKeys?: string[];
  headerKeys?: string[];
  auth?: string | null;
  weight?: "light" | "heavy";
  profiles?: {
    zena: boolean;
    zenaFast: boolean;
  };
  toolsCount: number;
  tools: Array<{
    name: string;
    description: string;
  }>;
};

export type NewMcpServerInput = {
  id: string;
  name?: string;
  description?: string;
  type: "stdio" | "sse";
  command?: string;
  args?: string[];
  url?: string;
  env?: Record<string, string>;
  headers?: Record<string, string>;
  auth?: "oauth";
  timeout?: number;
  enableZena: boolean;
  enableZenaFast: boolean;
};

export type WorkflowNodeTelemetry = {
  gpu_name?: string;
  driver_version?: string;
  vram_used_mb?: number;
  vram_total_mb?: number;
  gpu_temp_c?: number;
  gpu_util_percent?: number;
  is_real_hardware?: boolean;
  status?: "online" | "offline";
};

export type WorkstationWorkflow = {
  id: string;
  name: string;
  description: string;
  dockerImage: string;
  targetGpu: string;
  status: "idle" | "running" | "completed" | "failed";
  progress?: number;
  lastRun?: string | null;
  vramUsage?: string;
  containerId?: string;
  port?: string;
  logs?: string;
  agentModel?: string;
  agentProfile?: HermesProfileId;
  moduleType?:
    | "comfy_flux"
    | "comfy_minimax"
    | "basalt_llm"
    | "meta_pipeline"
    | "suno_composer"
    | "suno_batch"
    | "docker_generic"
    | "vectordb";
  triggerCommands?: string[];
  engine?: string;
  mcpTool?: string;
  promptGuide?: string;
  endpoint?: string;
  criticModel?: string;
  pipelineSteps?: Array<{
    stage: number;
    id: string;
    name: string;
    moduleRef: string;
    description: string;
  }>;
  defaultConcept?: string;
  /** moduleType이 suno_batch일 때 최근 실행 요약 (서버가 상태 파일에서 채움) */
  sunoBatch?: {
    message: string;
    count: number;
    created: number;
    evaluated: number;
    reportUrl?: string;
    infographicUrl?: string;
  };
};

export type HermesProfileId = "zena" | "zena-fast";
export type HermesProfileOverride = "auto" | HermesProfileId;

export type HermesProfileSummary = {
  id: HermesProfileId;
  label: string;
  toolsets: string[];
  memoryEnabled: boolean;
  maxTurns: number;
  reasoningEffort: string;
  mcpIds: string[];
};

export type HermesProfilesMap = Record<HermesProfileId, HermesProfileSummary>;

export type ZenaBusEvent =
  | { type: "REQ_SNAPSHOT" }
  | { 
      type: "RES_SNAPSHOT"; 
      payload: { 
        sessionId?: string | null; 
        messages: Message[]; 
        selectedModel: string;
        profileOverride?: HermesProfileOverride;
        currentArtifact?: Artifact;
        isTtsEnabled?: boolean;
        tps?: number | null;
      } 
    }
  | { 
      type: "USER_SEND_MESSAGE"; 
      text: string; 
      model?: string; 
      profileOverride?: HermesProfileOverride;
      messages?: Message[];
      sessionId?: string | null;
    }
  | { type: "MSG_CREATED"; message: Message }
  | { type: "STREAM_START"; messageId?: string }
  | { type: "STREAM_DELTA"; messageId?: string; delta: string }
  | { type: "STREAM_END"; messageId?: string; summaryTts?: string; fullText?: string; sessionId?: string | null }
  | { type: "SYNC_CHAT_LOG"; messages: Message[]; sessionId?: string | null }
  | { type: "SESSION_SAVED"; sessionId: string }
  | { type: "CANCEL_STREAM" }
  | { type: "TOGGLE_TTS" }
  | { type: "SET_TTS"; enabled: boolean }
  | { type: "SET_TTS_VOLUME"; volume: number }
  | { type: "SET_SMALLTALK"; enabled?: boolean; interval?: "frequent" | "normal" | "rare" }
  | { type: "ARTIFACT_OPEN"; payload: Artifact }
  | { type: "ARTIFACT_CLOSE" }
  | { type: "MODEL_CHANGED"; model: string }
  | { type: "PROFILE_OVERRIDE_CHANGED"; override: HermesProfileOverride }
  | { type: "TPS_UPDATE"; tps: number | null }
  | { type: "SPEECH_STYLE_CHANGED"; speechStyle: "tsundere" | "cute" | "queen" }
  | { type: "THEME_MODE_CHANGED"; themeMode: string }
  | { type: "VRM_UPDATED"; updatedAt: number };

export type WorkspaceRunStatus = "idle" | "running" | "completed" | "error" | "aborted";

export type WorkspaceAgentRoute = {
  profile: GatewayProfileId;
  model: string;
  reason: string;
};

export type WorkspaceAgentRunResult = {
  agent_id: string;
  agent_name: string;
  role: string;
  profile: GatewayProfileId;
  model: string;
  output: string;
  durationMs: number;
  status: "done" | "error";
  error?: string;
};

export type WorkspaceRunEvent =
  | {
      type: "run_start";
      runId: string;
      workspaceId: string;
      topology: MultiAgentTopology;
      effectiveTopology: MultiAgentTopology;
      task: string;
      timestamp: number;
    }
  | {
      type: "agent_state";
      agent_id: string;
      state: AgentState;
      status_message?: string;
      profile?: GatewayProfileId;
      model?: string;
      target_coords?: [number, number];
      timestamp: number;
    }
  | {
      type: "workflow_node";
      node_id: string;
      agent_id: string;
      status: WorkflowNode["status"];
      description?: string;
      timestamp: number;
    }
  | {
      type: "log";
      entry: AgentLogEntry;
    }
  | {
      type: "agent_output";
      result: WorkspaceAgentRunResult;
      timestamp: number;
    }
  | {
      type: "run_complete";
      runId: string;
      finalReport: string;
      results: WorkspaceAgentRunResult[];
      totalDurationMs: number;
      /** 실행이 만든 미디어 산출물 (예: MV 최종 영상) */
      artifacts?: Artifact[];
      timestamp: number;
    }
  | {
      type: "run_error";
      runId: string;
      message: string;
      timestamp: number;
    };

export type KpopSongSection = "Intro" | "Verse" | "Pre-Chorus" | "Chorus" | "Bridge" | "Outro";

export type KpopMusicTrack = {
  title: string;
  styleTags: string;
  bpm: number;
  durationSec: number;
  lyrics: string;
  audioFilename?: string;
  audioUrl?: string;
  /** llm_lyrics_only: 실제 음원 없이 LLM이 가사·곡 스펙만 작성한 경우 (Suno 미호출/음원 확보 실패) */
  provider: "suno" | "acestep" | "dry_run" | "llm_lyrics_only";
  /** Suno clip id (audio-create 결과) */
  sunoClipId?: string;
  /** Suno 원곡 전체 파일 (B-Node audio 폴더) */
  fullAudioFilename?: string;
  /** MV가 곡의 몇 초 지점부터 시작하는지 (audioFilename은 이 지점부터 잘라낸 BGM) */
  songStartSec?: number;
  timeSignature?: string;
  musicalKey?: string;
  /** 샷별 실제 곡 타이밍 (Suno 가사 정렬·비트 분석 기반) */
  shotTimings?: Array<{
    shotIndex: number;
    songStartSec: number;
    songEndSec: number;
    lyricExcerpt: string;
    downbeatsSec: number[];
    beatCount: number;
    sectionLabel?: string;
  }>;
  /** 가사 정렬/비트 분석을 받지 못한 경우의 사유 */
  timingWarning?: string;
};

export type KpopMemberSpec = {
  name: string;
  /** 고정 외형·헤어·의상 영문 묘사 */
  appearance: string;
  /** SDXL + K-POP LoRA로 뽑은 멤버 히어로 전신 단컷 (3090 sdxl_klein 모드) */
  heroFilename?: string;
  /** 멤버 4-View 턴어라운드 참조 이미지 (B-Node output/image) */
  imageFilename?: string;
  /** 턴어라운드에서 생성한 흰 배경 체스트샷 (1~2인 샷의 얼굴 참조) */
  chestFilename?: string;
  /** 체스트샷 + 턴어라운드를 가로로 배치한 5-View (Critic·검수용) */
  fiveViewFilename?: string;
  /** 완성된 참조에 실제로 그려진 머리·겉옷을 비전 모델이 요약한 짧은 식별 단서 (키프레임 참조 문장에 붙인다) */
  signature?: string;
};

export type KpopCharacterSheetSpec = {
  members?: KpopMemberSpec[];
  groupName: string;
  concept: string;
  membersSummary: string;
  visualStyle: string;
  masterPrompt: string;
  aspectRatio: "16:9" | "9:16" | "1:1";
  imageFilename?: string;
  previewUrl?: string;
};

export type KpopShotSpec = {
  shotId: string;
  order: number;
  section: KpopSongSection;
  startSec: number;
  endSec: number;
  durationSec: number;
  lyricExcerpt: string;
  outfit: string;
  background: string;
  choreography: string;
  cameraMovement: string;
  keyframePrompt: string;
  /** MiniMax H3 integrated_multimodal_description 본문 (영문, 동작·카메라 서술) */
  visualPrompt: string;
  /** H3 overall_soundscape (환경음·동작음) */
  audioPrompt: string;
  /** H3 non_diegetic_music (악기·템포·리듬) */
  musicPrompt?: string;
  shotSize?: "wide" | "medium" | "close-up";
  /** 이 샷 화면에 보이는 멤버 이름 (키프레임 참조 이미지 선택) */
  memberNames?: string[];
  visibleMembers?: number;
  /** 큐시트: mvBible.locations 의 id (같은 장소면 모든 샷에 같은 장소 묘사를 쓴다) */
  locationId?: string;
  /** 큐시트: 화면 속 멤버의 왼쪽→오른쪽 순서 (memberNames와 같은 집합) */
  positions?: string[];
  /** 큐시트: 0초(첫 프레임) 자세·시선 영문 묘사 */
  startPose?: string;
  /** 큐시트: 샷 안 시각(초)별 동작·카메라. 첫 큐는 0초 */
  cues?: KpopCue[];
};

/** 큐시트 한 칸: 샷 기준 atSec 부터 다음 큐까지 */
export type KpopCue = {
  atSec: number;
  /** 멤버 이름으로 쓴 영문 동작 */
  action: string;
  /** 카메라 동작 + 폭 + 속도 (영문). 비우면 이전 큐의 카메라를 이어 간다 */
  camera?: string;
};

/** MV 전체에 고정하는 시각 규칙 (캐릭터 시트와 함께 통일성의 기준) */
export type KpopMvBible = {
  /** 색 팔레트 (영문, 모든 키프레임에 같은 문장) */
  palette: string;
  /** 조명 방식 (영문, 모든 키프레임에 같은 문장) */
  lighting: string;
  /** 곡 섹션별 장소. 같은 id 를 쓰는 샷은 장소 묘사가 글자 그대로 같다 */
  locations: Array<{ id: string; sections: string[]; description: string }>;
};

export type KpopShotArtifact = {
  shotId: string;
  order: number;
  section: KpopSongSection;
  status: "pending" | "keyframe_done" | "rendering" | "reviewing" | "approved" | "revise" | "failed";
  keyframeFilename?: string;
  keyframePreviewUrl?: string;
  videoFilename?: string;
  videoPreviewUrl?: string;
  criticVerdict?: "APPROVED" | "REVISE";
  criticFeedback?: string;
  attempts: number;
  error?: string;
};

export type KpopMetaPipelineStage = 1 | 2 | 3 | 4 | 5;

export type KpopMetaPipelineState = {
  runId: string;
  workflowId: string;
  concept: string;
  status: "idle" | "running" | "completed" | "failed" | "aborted";
  currentStage: KpopMetaPipelineStage;
  dryRun: boolean;
  musicTrack?: KpopMusicTrack;
  characterSheet?: KpopCharacterSheetSpec;
  /** MV 바이블 (팔레트·조명·섹션별 장소) */
  mvBible?: KpopMvBible;
  /** 사람이 검토하는 큐시트 문서 경로 (data/meta_runs/<runId>_cuesheet.md) */
  cueSheetPath?: string;
  shots: KpopShotSpec[];
  artifacts: KpopShotArtifact[];
  finalVideo?: {
    filename: string;
    previewUrl?: string;
    localWindowsPath?: string;
    durationSec?: number;
  };
  logs: Array<{
    timestamp: number;
    stage: KpopMetaPipelineStage;
    level: "info" | "warn" | "error";
    message: string;
  }>;
  startedAt: number;
  updatedAt: number;
  error?: string;
};

export type MetaPipelineEvent =
  | {
      type: "pipeline_start";
      runId: string;
      concept: string;
      dryRun: boolean;
      totalStages: 5;
      timestamp: number;
    }
  | {
      type: "stage_start";
      runId: string;
      stage: KpopMetaPipelineStage;
      title: string;
      timestamp: number;
    }
  | {
      type: "stage_complete";
      runId: string;
      stage: KpopMetaPipelineStage;
      summary: string;
      data?: Record<string, unknown>;
      timestamp: number;
    }
  | {
      type: "shot_update";
      runId: string;
      artifact: KpopShotArtifact;
      timestamp: number;
    }
  | {
      type: "critic_review";
      runId: string;
      shotId: string;
      attempt: number;
      verdict: "APPROVED" | "REVISE";
      feedback: string;
      criticModel: string;
      timestamp: number;
    }
  | {
      type: "log";
      runId: string;
      stage: KpopMetaPipelineStage;
      level: "info" | "warn" | "error";
      message: string;
      timestamp: number;
    }
  | {
      type: "pipeline_complete";
      runId: string;
      state: KpopMetaPipelineState;
      timestamp: number;
    }
  | {
      type: "pipeline_error";
      runId: string;
      stage: KpopMetaPipelineStage;
      message: string;
      state: KpopMetaPipelineState;
      timestamp: number;
    };
