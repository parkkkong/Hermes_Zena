import fs from "fs";
import { ZenosNode } from "@/types/workspace";

// zenos-self-ops-mcp의 노드 레지스트리 (MCP 서버가 헬스체크마다 갱신)
export const ZENOS_REGISTRY_PATH = "D:\\GitHub\\zenos-self-ops-mcp\\data\\registry.json";

export type ZenosRegistryRead = {
  nodes: ZenosNode[];
  warning?: string;
};

/** registry.json을 읽어 노드 배열을 돌려준다. 파일이 없거나 깨졌으면 빈 배열 + 경고 문구. */
export function readZenosNodes(): ZenosRegistryRead {
  if (!fs.existsSync(ZENOS_REGISTRY_PATH)) {
    return {
      nodes: [],
      warning: "zenos-self-ops-mcp의 registry.json을 찾을 수 없습니다. 노드가 등록되면 여기 표시됩니다.",
    };
  }

  try {
    const raw = JSON.parse(fs.readFileSync(ZENOS_REGISTRY_PATH, "utf-8"));
    return { nodes: Array.isArray(raw?.nodes) ? raw.nodes : [] };
  } catch (error) {
    console.error("[zenosRegistry] registry.json 파싱 실패:", error);
    return {
      nodes: [],
      warning: "registry.json을 읽을 수 없습니다 (JSON 형식 오류). 파일을 확인해주세요.",
    };
  }
}
