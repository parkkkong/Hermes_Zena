import type { NextApiRequest, NextApiResponse } from "next";
import fs from "fs";
import path from "path";
import { MetaPipelineEvent, WorkstationWorkflow } from "@/types/workspace";
import { runKpopMvMetaPipeline } from "@/server/metaWorkflowRunner";

export const config = {
  api: {
    responseLimit: false,
  },
};

const WORKFLOWS_FILE = path.join(process.cwd(), "data", "workflows.json");

function updateWorkflowCatalogStatus(
  workflowId: string,
  status: WorkstationWorkflow["status"],
  options?: { lastRun?: string; logs?: string }
) {
  try {
    if (!fs.existsSync(WORKFLOWS_FILE)) return;
    const list = JSON.parse(fs.readFileSync(WORKFLOWS_FILE, "utf-8")) as WorkstationWorkflow[];
    const target = list.find((w) => w.id === workflowId);
    if (!target) return;

    target.status = status;
    if (options?.lastRun) {
      target.lastRun = options.lastRun;
    }
    if (options?.logs) {
      target.logs = options.logs;
    }
    fs.writeFileSync(WORKFLOWS_FILE, JSON.stringify(list, null, 2), "utf-8");
  } catch (err) {
    console.error("[/api/workflows/meta/run] workflows.json 갱신 실패:", err);
  }
}

type MetaRunRequestBody = {
  workflowId?: string;
  concept?: string;
  directorModel?: string;
  criticModel?: string;
  shotCount?: number;
  maxReviseAttempts?: number;
  aspectRatio?: "16:9" | "9:16" | "1:1";
  dryRun?: boolean;
  apiKey?: string;
};

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const body = (req.body || {}) as MetaRunRequestBody;
  const concept = typeof body.concept === "string" ? body.concept.trim() : "";
  const workflowId =
    typeof body.workflowId === "string" && body.workflowId.trim()
      ? body.workflowId.trim()
      : "kpop-mv-meta-pipeline";

  if (!concept) {
    return res.status(400).json({ error: "K-POP MV 컨셉(concept)을 입력하세요." });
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

  const emit = (event: MetaPipelineEvent) => {
    if (clientClosed || res.writableEnded) return;
    try {
      res.write(`data: ${JSON.stringify(event)}\n\n`);
      (res as unknown as { flush?: () => void }).flush?.();
    } catch {
      // 스트림 쓰기 실패 시 무시
    }
  };

  const nowStr = new Date().toLocaleTimeString();
  updateWorkflowCatalogStatus(workflowId, "running", {
    lastRun: `방금 전 (${nowStr})`,
  });

  try {
    const finalState = await runKpopMvMetaPipeline(
      {
        workflowId,
        concept,
        directorModel: body.directorModel,
        criticModel: body.criticModel,
        shotCount: body.shotCount,
        maxReviseAttempts: body.maxReviseAttempts,
        aspectRatio: body.aspectRatio,
        dryRun: body.dryRun,
        apiKey: body.apiKey,
      },
      emit,
      abortController.signal
    );

    const logSummary = finalState.logs
      .slice(-25)
      .map((l) => `[${new Date(l.timestamp).toLocaleTimeString()}] [S${l.stage}] [${l.level.toUpperCase()}] ${l.message}`)
      .join("\n");

    const nextWfStatus: WorkstationWorkflow["status"] =
      finalState.status === "completed"
        ? "completed"
        : finalState.status === "aborted"
        ? "idle"
        : "failed";

    updateWorkflowCatalogStatus(workflowId, nextWfStatus, {
      lastRun: `방금 전 (${new Date().toLocaleTimeString()})`,
      logs: logSummary || undefined,
    });
  } catch (err: any) {
    const message = err?.message || "K-POP MV 메타워크플로우 실행 중 예외가 발생했습니다.";
    updateWorkflowCatalogStatus(workflowId, "failed", {
      logs: `[${new Date().toLocaleTimeString()}] [ERROR] ${message}`,
    });
  } finally {
    if (!res.writableEnded) {
      res.end();
    }
  }
}
