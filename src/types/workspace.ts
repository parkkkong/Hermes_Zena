import { Message } from "@/features/messages/messages";

export type WorkspaceTab = "chat" | "models" | "workflow" | "mcp" | "artifacts" | "workspace";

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

export type CustomAgentInput = {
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
};

export type CustomWorkspaceInput = {
  id?: string;
  title: string;
  subtitle: string;
  icon: string;
  themeColor: string;
  interiorTheme: InteriorTheme;
  description?: string;
  leader: CustomAgentInput;
  subAgents: CustomAgentInput[];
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

export type WorkspaceAgent = {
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

export type WorkspaceConfig = {
  workspace_id: WorkspaceCategory;
  title: string;
  subtitle: string;
  icon: string;
  themeColor: string;
  description: string;
  grid_size: [number, number]; // [cols, rows]
  interiorTheme?: InteriorTheme;
  isCustom?: boolean;
  zones?: WorkspaceZone[];
  stations: WorkspaceStation[];
  agents: WorkspaceAgent[];
  workflow_nodes?: WorkflowNode[];
};


export type Artifact = {
  id: string;
  title: string;
  type: "code" | "markdown" | "image" | "html" | "json";
  language?: string;
  content: string;
  createdAt: string;
  metadata?: {
    filename?: string;
    description?: string;
    size?: string;
    [key: string]: any;
  };
};

export type McpServer = {
  id: string;
  name: string;
  description: string;
  status: "connected" | "disconnected" | "connecting";
  type: "stdio" | "sse";
  endpoint?: string;
  toolsCount: number;
  tools: Array<{
    name: string;
    description: string;
  }>;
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
};

export type ZenaBusEvent =
  | { type: "REQ_SNAPSHOT" }
  | { 
      type: "RES_SNAPSHOT"; 
      payload: { 
        sessionId?: string; 
        messages: Message[]; 
        selectedModel: string;
        currentArtifact?: Artifact;
        isTtsEnabled?: boolean;
        tps?: number | null;
      } 
    }
  | { 
      type: "USER_SEND_MESSAGE"; 
      text: string; 
      model?: string; 
      messages?: Message[];
      sessionId?: string;
    }
  | { type: "MSG_CREATED"; message: Message }
  | { type: "STREAM_START"; messageId?: string }
  | { type: "STREAM_DELTA"; messageId?: string; delta: string }
  | { type: "STREAM_END"; messageId?: string; summaryTts?: string; fullText?: string }
  | { type: "SYNC_CHAT_LOG"; messages: Message[]; sessionId?: string }
  | { type: "CANCEL_STREAM" }
  | { type: "TOGGLE_TTS" }
  | { type: "SET_TTS"; enabled: boolean }
  | { type: "ARTIFACT_OPEN"; payload: Artifact }
  | { type: "ARTIFACT_CLOSE" }
  | { type: "MODEL_CHANGED"; model: string }
  | { type: "TPS_UPDATE"; tps: number | null };
