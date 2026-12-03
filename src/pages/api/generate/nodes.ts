import type { NextApiRequest, NextApiResponse } from "next";

/**
 * 이미지 렌더 노드 접속 상태.
 * - 3090: 같은 PC. MCP/direct_runner가 컨테이너를 필요할 때 띄우므로 항상 available.
 *         ready는 ComfyUI가 지금 떠 있는지(첫 생성 +10초 여부).
 * - 5090: B-Node(192.168.0.26)의 ComfyUI·Basalt·모니터 중 하나라도 응답하면 available.
 *         (Basalt 모드여도 생성 요청 시 ComfyUI로 자동 전환된다)
 */
const COMFY3090_URL = process.env.COMFY3090_URL || "http://127.0.0.1:8190";
const B_NODE = process.env.B_NODE_IP || "192.168.0.26";

async function probe(url: string, timeoutMs = 1500): Promise<boolean> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { signal: ctrl.signal });
    return r.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const [ready3090, comfy5090, basalt5090, monitor5090] = await Promise.all([
    probe(`${COMFY3090_URL}/system_stats`),
    probe(`http://${B_NODE}:8188/system_stats`),
    probe(`http://${B_NODE}:8080/v1/status`),
    probe(`http://${B_NODE}:9100/metrics.json`),
  ]);

  res.setHeader("Cache-Control", "no-store");
  return res.status(200).json({
    "3090": { available: true, ready: ready3090 },
    "5090": { available: comfy5090 || basalt5090 || monitor5090, comfy: comfy5090, basalt: basalt5090 },
  });
}
