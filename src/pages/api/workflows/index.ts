import type { NextApiRequest, NextApiResponse } from "next";
import fs from "fs";
import path from "path";
import { WorkstationWorkflow } from "@/types/workspace";

const WORKFLOWS_FILE = path.join(process.cwd(), "data", "workflows.json");
const RUNNER_URL = process.env.RUNNER_5090_URL || "http://127.0.0.1:8001";

function readWorkflows(): WorkstationWorkflow[] {
  try {
    if (!fs.existsSync(WORKFLOWS_FILE)) {
      return [];
    }
    const data = fs.readFileSync(WORKFLOWS_FILE, "utf-8");
    return JSON.parse(data);
  } catch (err) {
    console.error("workflows.json 읽기 실패:", err);
    return [];
  }
}

function saveWorkflows(list: WorkstationWorkflow[]) {
  const dir = path.dirname(WORKFLOWS_FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(WORKFLOWS_FILE, JSON.stringify(list, null, 2), "utf-8");
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method === "GET") {
    const workflows = readWorkflows();

    // 5090 Python Runner 헬스체크 핑
    let nodeStatus: "online" | "offline" = "offline";
    let telemetry: any = null;

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 1200);
      const runnerRes = await fetch(`${RUNNER_URL}/health`, { signal: controller.signal });
      clearTimeout(timeoutId);

      if (runnerRes.ok) {
        const json = await runnerRes.json();
        nodeStatus = "online";
        telemetry = json.telemetry;
      }
    } catch {
      nodeStatus = "offline";
    }

    return res.status(200).json({
      workflows,
      nodeStatus,
      runnerUrl: RUNNER_URL,
      telemetry: telemetry || {
        gpu_name: "NVIDIA GeForce RTX 5090 32GB",
        vram_used_mb: 0,
        vram_total_mb: 32768,
        status: nodeStatus
      }
    });
  }

  if (req.method === "POST") {
    const { name, description, dockerImage, targetGpu, vramUsage } = req.body;
    if (!name || !dockerImage) {
      return res.status(400).json({ error: "name과 dockerImage는 필수 입력값입니다." });
    }

    const workflows = readWorkflows();
    const newWorkflow: WorkstationWorkflow = {
      id: `wf-${Date.now()}`,
      name,
      description: description || "사용자 정의 5090 도커 워크플로우",
      dockerImage,
      targetGpu: targetGpu || "RTX 5090 (Device 0)",
      vramUsage: vramUsage || "~16GB",
      status: "idle",
      lastRun: null,
    };

    workflows.unshift(newWorkflow);
    saveWorkflows(workflows);

    return res.status(201).json({ success: true, workflow: newWorkflow });
  }

  return res.status(405).json({ error: "Method not allowed" });
}
