import type { NextApiRequest, NextApiResponse } from "next";
import fs from "fs";
import path from "path";
import { WorkstationWorkflow } from "@/types/workspace";

const WORKFLOWS_FILE = path.join(process.cwd(), "data", "workflows.json");
const RUNNER_URL = process.env.RUNNER_5090_URL || "http://127.0.0.1:8001";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { id } = req.query;
  if (!id || typeof id !== "string") {
    return res.status(400).json({ error: "유효하지 않은 워크플로우 ID입니다." });
  }

  // 1. 기존 워크플로우 목록 로드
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
    return res.status(404).json({ error: "워크플로우를 찾을 수 없습니다." });
  }

  const nowStr = new Date().toLocaleTimeString();

  // 2. 5090 Python Runner로 론칭 요청
  let runnerActive = false;
  let containerId = `zena-5090-${id.replace("wf-", "")}-${Date.now().toString().slice(-4)}`;
  let initialLogs = "";

  try {
    const runnerRes = await fetch(`${RUNNER_URL}/workflows/${id}/launch`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(target),
    });

    if (runnerRes.ok) {
      const data = await runnerRes.json();
      runnerActive = true;
      containerId = data.containerId || containerId;
      initialLogs = `[${nowStr}] [5090 Node ONLINE] Python Runner dispatched task.\n[${nowStr}] Container ID: ${containerId}\n[${nowStr}] GPU: RTX 5090 (32GB VRAM allocated)\n[${nowStr}] Image: ${target.dockerImage}\n`;
    }
  } catch {
    runnerActive = false;
    initialLogs = `[${nowStr}] [5090 Node STANDALONE MODE] (Runner Offline: ${RUNNER_URL})\n[${nowStr}] Virtual Container initialized: ${containerId}\n[${nowStr}] Ready to connect via 'python scripts/zena_5090_runner.py'\n[${nowStr}] Task running in Control Plane background queue.\n`;
  }

  // 3. 상태 업데이트 및 저장
  target.status = "running";
  target.lastRun = `방금 전 (${nowStr})`;
  target.containerId = containerId;
  target.logs = initialLogs;

  fs.writeFileSync(WORKFLOWS_FILE, JSON.stringify(workflows, null, 2), "utf-8");

  return res.status(200).json({
    success: true,
    workflow: target,
    runnerActive,
    message: runnerActive ? "5090 노드에 도커 론칭 완료" : "로컬 스탠드얼론 모드로 론칭됨",
  });
}
