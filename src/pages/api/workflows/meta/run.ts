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
  allowNoBgm?: boolean;
  /** 기존 Suno 곡 재사용 (clip id 우선, 없으면 제목으로 라이브러리 검색) */
  sunoClipId?: string;
  reuseSunoTitle?: string;
  /** Stage 3 이미지 노드: hybrid(기본, 턴어라운드 3090 + 체스트샷·키프레임 5090) | 3090 | 5090 */
  imageNode?: "hybrid" | "3090" | "5090";
  /** 3090 턴어라운드 모델: klein4b(기본) | dev | sdxl_klein */
  imageModel?: "klein4b" | "dev" | "sdxl_klein";
  /** true면 Stage 3 캐릭터 시트·식별 단서까지만 실행 */
  stopAfterCharacterSheet?: boolean;
  /** true면 키프레임(Stage 3)까지만 실행 */
  stopAfterKeyframes?: boolean;
  /** true면 같은 곡·샷 수의 이전 Stage 1 결과를 재사용 */
  cacheStage1?: boolean;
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

  // 클라이언트 연결 종료 감지는 res 기준으로 한다.
  // Next.js가 본문을 미리 파싱하므로 req의 "close"는 핸들러 진입 전에 이미 발생해 다시 오지 않는다
  // (→ UI 중단 버튼/브라우저 이탈 시에도 서버 파이프라인이 계속 돌던 문제).
  const onClientClose = () => {
    if (!res.writableEnded && !abortController.signal.aborted) {
      clientClosed = true;
      abortController.abort();
    }
  };
  res.on("close", onClientClose);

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
        allowNoBgm: body.allowNoBgm === true,
        sunoClipId: typeof body.sunoClipId === "string" ? body.sunoClipId : undefined,
        reuseSunoTitle: typeof body.reuseSunoTitle === "string" ? body.reuseSunoTitle : undefined,
        imageNode: body.imageNode === "5090" || body.imageNode === "3090" ? body.imageNode : "hybrid",
        imageModel:
          body.imageModel === "dev"
            ? "dev"
            : body.imageModel === "sdxl_klein"
            ? "sdxl_klein"
            : "klein4b",
        stopAfterCharacterSheet: body.stopAfterCharacterSheet === true,
        stopAfterKeyframes: body.stopAfterKeyframes === true,
        cacheStage1: body.cacheStage1 === true,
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
