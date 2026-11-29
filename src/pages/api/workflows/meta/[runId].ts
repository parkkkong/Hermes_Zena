import type { NextApiRequest, NextApiResponse } from "next";
import { loadPipelineState } from "@/server/metaWorkflowRunner";

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { runId } = req.query;
  if (!runId || typeof runId !== "string") {
    return res.status(400).json({ error: "유효한 runId가 필요합니다." });
  }

  const state = loadPipelineState(runId);
  if (!state) {
    return res.status(404).json({ error: `실행 이력을 찾을 수 없습니다: ${runId}` });
  }

  return res.status(200).json({ state });
}
