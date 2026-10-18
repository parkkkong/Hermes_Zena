import {
  WorkspaceConfig,
  WorkspaceCategory,
  WorkspaceZone,
  WorkspaceStation,
  WorkspaceAgent,
  WorkflowNode,
  CustomWorkspaceInput,
} from "@/types/workspace";
import { WORKSPACES_CONFIG } from "@/constants/workspacesData";

const STORAGE_KEY = "zena_custom_workspaces_v1";

// 4분면 기본 좌표 템플릿
const DEFAULT_QUADRANTS: Array<{
  bounds: [number, number, number, number];
  stationCoords: [number, number];
  defaultName: string;
  defaultColor: string;
}> = [
  { bounds: [0, 0, 9, 6], stationCoords: [4, 3], defaultName: "1분과 (좌상단)", defaultColor: "#38bdf8" },
  { bounds: [10, 0, 19, 6], stationCoords: [15, 3], defaultName: "2분과 (우상단)", defaultColor: "#34d399" },
  { bounds: [0, 7, 9, 13], stationCoords: [4, 10], defaultName: "3분과 (좌하단)", defaultColor: "#a855f7" },
  { bounds: [10, 7, 19, 13], stationCoords: [15, 10], defaultName: "4분과 (우하단)", defaultColor: "#f43f5e" },
];

/**
 * 사용자가 입력한 CustomWorkspaceInput을 2D Canvas 및 인스펙터 풀스펙인 WorkspaceConfig로 변환
 */
export function transformCustomInputToConfig(input: CustomWorkspaceInput): WorkspaceConfig {
  const wsId = input.id || `custom_${Date.now()}`;

  // 1. 중앙 팀장 구역 (Council Pod)
  const zones: WorkspaceZone[] = [
    {
      id: `${wsId}_zone_leader`,
      name: `중앙 통제실 (${input.leader.name} 총괄 회의실)`,
      shortName: "중앙통제실",
      icon: "👑",
      bounds: [8, 5, 12, 9],
      color: input.leader.color || "#f59e0b",
      isLeaderZone: true,
      description: `중앙 원형 브리핑 회의실: ${input.leader.goal}`,
    },
  ];

  // 2. 1인 총괄 감독관 스테이션 & 에이전트
  const stations: WorkspaceStation[] = [
    {
      id: `${wsId}_st_leader`,
      name: `총괄 데스크 (${input.leader.name})`,
      coords: [10, 7],
      icon: "👑",
      description: input.leader.role,
    },
  ];

  const agents: WorkspaceAgent[] = [
    {
      agent_id: input.leader.agent_id || `${wsId}_leader`,
      name: input.leader.name,
      role: input.leader.role,
      state: "IDLE",
      station: `${wsId}_st_leader`,
      coords: [10, 7],
      target_coords: [10, 7],
      status_message: `대기 중: ${input.leader.goal}`,
      log_detail: input.leader.persona,
      mcp_tools: input.leader.mcp_tools || [],
      color: input.leader.color || "#f59e0b",
      isLeader: true,
      zoneId: `${wsId}_zone_leader`,
    },
  ];

  // 3. 4대 분과 존 & 스테이션 & 에이전트 매핑
  input.subAgents.slice(0, 4).forEach((sub, idx) => {
    const q = DEFAULT_QUADRANTS[idx];
    const zoneId = `${wsId}_zone_${idx + 1}`;
    const stationId = sub.stationType || `st_custom_${idx + 1}`;
    const agentId = sub.agent_id || `${wsId}_sub_${idx + 1}`;

    // 분과 Zone
    zones.push({
      id: zoneId,
      name: sub.zoneName || q.defaultName,
      shortName: (sub.zoneName || q.defaultName).slice(0, 5),
      icon: "🏢",
      bounds: q.bounds,
      color: sub.color || q.defaultColor,
      description: `${sub.role}: ${sub.goal}`,
    });

    // 가구 Station
    stations.push({
      id: stationId,
      name: `${sub.zoneName || q.defaultName} 설비`,
      coords: q.stationCoords,
      icon: "⚡",
      description: `${sub.name}의 주 작업대`,
    });

    // 에이전트
    agents.push({
      agent_id: agentId,
      name: sub.name,
      role: sub.role,
      state: "IDLE",
      station: stationId,
      coords: q.stationCoords,
      target_coords: q.stationCoords,
      status_message: `대기 중: ${sub.goal}`,
      log_detail: sub.persona,
      mcp_tools: sub.mcp_tools || [],
      color: sub.color || q.defaultColor,
      isLeader: false,
      zoneId,
    });
  });

  // 4. Hermes 워크플로 노드 자동 생성
  const workflow_nodes: WorkflowNode[] = [
    {
      id: `${wsId}_wf_leader`,
      label: `[총괄 디렉팅] ${input.leader.goal.slice(0, 16)}`,
      agent_id: agents[0].agent_id,
      status: "idle",
      description: input.leader.workflow_steps?.join(" ➔ ") || input.leader.goal,
    },
  ];

  input.subAgents.slice(0, 4).forEach((sub, idx) => {
    workflow_nodes.push({
      id: `${wsId}_wf_sub_${idx + 1}`,
      label: `[${sub.zoneName || `분과 ${idx + 1}`}] ${sub.goal.slice(0, 16)}`,
      agent_id: agents[idx + 1]?.agent_id || `${wsId}_sub_${idx + 1}`,
      status: "idle",
      description: sub.workflow_steps?.join(" ➔ ") || sub.goal,
    });
  });

  return {
    workspace_id: wsId,
    title: input.title,
    subtitle: input.subtitle,
    icon: input.icon || "🏛️",
    themeColor: input.themeColor || "#6366f1",
    interiorTheme: input.interiorTheme || "office",
    description: input.description || `${input.title} - 5인 Hermes 에이전트 협업 워크스페이스`,
    grid_size: [20, 14],
    zones,
    stations,
    agents,
    workflow_nodes,
    isCustom: true,
  };
}

/**
 * 로컬스토리지에서 커스텀 워크스페이스 목록 로드
 */
export function loadCustomWorkspacesFromStorage(): WorkspaceConfig[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed;
    }
    return [];
  } catch (err) {
    console.error("Failed to load custom workspaces from storage:", err);
    return [];
  }
}

/**
 * 로컬스토리지에 커스텀 워크스페이스 저장 및 백엔드 비동기 동기화
 */
export function saveCustomWorkspaceToStorage(workspace: WorkspaceConfig): WorkspaceConfig[] {
  if (typeof window === "undefined") return [];
  try {
    const current = loadCustomWorkspacesFromStorage();
    const existingIndex = current.findIndex((w) => w.workspace_id === workspace.workspace_id);
    let updated: WorkspaceConfig[];
    if (existingIndex >= 0) {
      updated = [...current];
      updated[existingIndex] = workspace;
    } else {
      updated = [...current, workspace];
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));

    // 백엔드 API 비동기 저장 시도 (백그라운드)
    fetch("/api/workspace/custom", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(workspace),
    }).catch((e) => console.warn("Failed to sync custom workspace to backend:", e));

    return updated;
  } catch (err) {
    console.error("Failed to save custom workspace:", err);
    return [];
  }
}

/**
 * 커스텀 워크스페이스 삭제
 */
export function deleteCustomWorkspaceFromStorage(workspaceId: string): WorkspaceConfig[] {
  if (typeof window === "undefined") return [];
  try {
    const current = loadCustomWorkspacesFromStorage();
    const filtered = current.filter((w) => w.workspace_id !== workspaceId);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(filtered));

    // 백엔드 삭제 시도
    fetch(`/api/workspace/custom?id=${encodeURIComponent(workspaceId)}`, {
      method: "DELETE",
    }).catch((e) => console.warn("Failed to delete custom workspace from backend:", e));

    return filtered;
  } catch (err) {
    console.error("Failed to delete custom workspace:", err);
    return [];
  }
}

/**
 * 기본 빌트인 4개 룸 + 커스텀 룸들을 하나의 사전(Record)으로 병합
 */
export function getAllWorkspacesMap(customWorkspaces: WorkspaceConfig[] = []): Record<string, WorkspaceConfig> {
  const merged: Record<string, WorkspaceConfig> = { ...WORKSPACES_CONFIG };
  customWorkspaces.forEach((cw) => {
    merged[cw.workspace_id] = cw;
  });
  return merged;
}
