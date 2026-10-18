import { Message } from "@/features/messages/messages";

export type WorkspaceTab = "chat" | "models" | "workflow" | "mcp" | "artifacts";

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
