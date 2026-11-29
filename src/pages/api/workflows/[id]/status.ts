import type { NextApiRequest, NextApiResponse } from "next";
import fs from "fs";
import path from "path";
import { WorkstationWorkflow } from "@/types/workspace";

const WORKFLOWS_FILE = path.join(process.cwd(), "data", "workflows.json");
const RUNNER_URL =
  process.env.WORKFLOW_RUNNER_URL || process.env.RUNNER_5090_URL || "http://127.0.0.1:8001";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const { id } = req.query;
  if (!id || typeof id !== "string") {
    return res.status(400).json({ error: "Invalid workflow id" });
  }

  let workflows: WorkstationWorkflow[] = [];
  try {
    if (fs.existsSync(WORKFLOWS_FILE)) {
      workflows = JSON.parse(fs.readFileSync(WORKFLOWS_FILE, "utf-8"));
    }
  } catch (err) {
    console.error(err);
  }

  const target = workflows.find((w) => w.id === id);
  if (!target) {
    return res.status(404).json({ error: "Workflow not found" });
  }

  // 컴퓨트 러너에 상태 조회 요청 후 변경분 저장
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 1500);
    const runnerRes = await fetch(`${RUNNER_URL}/workflows/${id}/status`, {
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    if (runnerRes.ok) {
      const runnerData = await runnerRes.json();
      let dirty = false;
      if (runnerData.status && runnerData.status !== target.status) {
        target.status = runnerData.status;
        dirty = true;
      }
      if (runnerData.logs && runnerData.logs !== target.logs) {
        target.logs = runnerData.logs;
        dirty = true;
      }
      if (dirty) {
        fs.writeFileSync(WORKFLOWS_FILE, JSON.stringify(workflows, null, 2), "utf-8");
      }
    }
  } catch {
    // 러너가 꺼져있을 땐 저장된 상태 유지
  }

  return res.status(200).json({ workflow: target });
}
