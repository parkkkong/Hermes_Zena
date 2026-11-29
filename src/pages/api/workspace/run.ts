import type { NextApiRequest, NextApiResponse } from "next";
import { MultiAgentTopology, WorkspaceConfig, WorkspaceRunEvent } from "@/types/workspace";
import { runWorkspaceOrchestration } from "@/server/workspaceOrchestrator";

export const config = {
  api: {
    responseLimit: false,
  },
};

type RunRequestBody = {
  workspace?: WorkspaceConfig;
  task?: string;
  topology?: MultiAgentTopology;
  leaderModel?: string;
  workerFastModel?: string;
  apiKey?: string;
};

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const body = (req.body || {}) as RunRequestBody;
  const workspace = body.workspace;
  const task = typeof body.task === "string" ? body.task.trim() : "";

  if (!workspace || !Array.isArray(workspace.agents) || workspace.agents.length === 0) {
    return res.status(400).json({ error: "유효한 workspace.agents 구성이 필요합니다." });
  }
  if (!task) {
    return res.status(400).json({ error: "실행할 미션(task)을 입력하세요." });
  }

  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();

  const abortController = new AbortController();
  let clientClosed = false;

  req.on("close", () => {
    if (!res.writableEnded) {
      clientClosed = true;
      abortController.abort();
    }
  });

  const emit = (event: WorkspaceRunEvent) => {
    if (clientClosed || res.writableEnded) return;
    try {
      res.write(`data: ${JSON.stringify(event)}\n\n`);
      (res as unknown as { flush?: () => void }).flush?.();
    } catch (_) {
      // 스트림 쓰기 실패 시 무시
    }
  };

  try {
    await runWorkspaceOrchestration(
      {
        workspace,
        task,
        topology: body.topology,
        leaderModel: body.leaderModel,
        workerFastModel: body.workerFastModel,
        apiKey: body.apiKey,
      },
      emit,
      abortController.signal
    );
  } catch (err: any) {
    if (!abortController.signal.aborted && !res.writableEnded) {
      emit({
        type: "run_error",
        runId: `run_err_${Date.now()}`,
        message: err?.message || "오케스트레이션 실행 중 예외가 발생했습니다.",
        timestamp: Date.now(),
      });
    }
  } finally {
    if (!res.writableEnded) {
      res.end();
    }
  }
}
