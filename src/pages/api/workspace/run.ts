import type { NextApiRequest, NextApiResponse } from "next";
import { MultiAgentTopology, WorkspaceConfig, WorkspaceRunEvent } from "@/types/workspace";
import { runWorkspaceOrchestration } from "@/server/workspaceOrchestrator";
import { runTradingDesk } from "@/server/tradingDeskRunner";
import { MvStudioOptions, runMvStudio } from "@/server/mvStudioRunner";
import { notifyZenaTelegram } from "@/server/telegramNotify";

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
  /** runner === "kpop_mv"일 때 파이프라인 옵션 */
  mvOptions?: MvStudioOptions;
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
  const runner = workspace.runner || "llm_topology";
  // 트레이딩룸은 미션 없이도 기본 모닝 브리핑으로 실행
  if (!task && runner !== "trading_desk") {
    return res.status(400).json({
      error: runner === "kpop_mv" ? "MV 컨셉을 입력하세요." : "실행할 미션(task)을 입력하세요.",
    });
  }

  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();

  const abortController = new AbortController();
  const notifyLabel = [workspace.title || runner, task].filter(Boolean).join(" - ");
  let clientClosed = false;

  // 연결 종료 감지는 res 기준 (Next.js가 본문을 미리 읽어 req "close"는 핸들러 진입 전에 이미 발생할 수 있음)
  res.on("close", () => {
    if (!res.writableEnded && !abortController.signal.aborted) {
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
    if (runner === "trading_desk") {
      await runTradingDesk(
        {
          workspace,
          task,
          leaderModel: body.leaderModel,
          workerFastModel: body.workerFastModel,
          apiKey: body.apiKey,
        },
        emit,
        abortController.signal
      );
    } else if (runner === "kpop_mv") {
      await runMvStudio({ workspace, task, options: body.mvOptions, apiKey: body.apiKey }, emit, abortController.signal);
    } else {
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
    }
    if (!abortController.signal.aborted) {
      notifyZenaTelegram(notifyLabel, "완료");
    }
  } catch (err: any) {
    if (!abortController.signal.aborted) {
      notifyZenaTelegram(notifyLabel, "오류", err?.message);
    }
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
