import type { NextApiRequest, NextApiResponse } from "next";
import fs from "fs";
import path from "path";
import { WorkstationWorkflow } from "@/types/workspace";
import {
  BASALT_5090_URL,
  COMFY_5090_URL,
  isBasalt5090WorkflowId,
  isComfy5090WorkflowId,
  runComfySetupScript,
} from "@/server/workflowComfyBridge";
import { MV_PIPELINE_MODEL } from "@/server/metaWorkflowRunner";
import { notifyZenaTelegram } from "@/server/telegramNotify";
import { listAllGenres } from "@/server/sunoComposerMiddleware";
import { applySunoBatchStatus, launchSunoBatch, sunoBatchKindOf } from "@/server/sunoBatchWorkflow";
import { askSunoBatchCount, parseSunoBatchCount } from "@/features/suno/sunoBatchCommand";

const WORKFLOWS_FILE = path.join(process.cwd(), "data", "workflows.json");
const RUNNER_URL =
  process.env.WORKFLOW_RUNNER_URL || process.env.RUNNER_5090_URL || "http://127.0.0.1:8001";

function saveWorkflows(list: WorkstationWorkflow[]) {
  fs.writeFileSync(WORKFLOWS_FILE, JSON.stringify(list, null, 2), "utf-8");
}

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

  // 2-A. 5090-Comfy 계열 추상 모듈 실전 세팅 (Basalt QFN_DQ8 언로드 -> ComfyUI 도커 기동)
  if (isComfy5090WorkflowId(id)) {
    try {
      const setupRes = await runComfySetupScript("start", 90000);
      if (!setupRes.success) {
        target.status = "failed";
        target.logs = setupRes.logs || `[${nowStr}] [${target.name}] 세팅 실패: ${setupRes.error}`;
        saveWorkflows(workflows);
        notifyZenaTelegram(`${target.name} 워크플로`, "오류", setupRes.error);
        return res.status(500).json({
          success: false,
          workflow: target,
          error: setupRes.error || `${target.name} 세팅에 실패했습니다.`,
        });
      }

      const recommendedModel = target.agentModel || "solar";
      const recommendedProfile = target.agentProfile || "zena";
      const comfyUrl = setupRes.comfyUrl || COMFY_5090_URL;
      const engineLabel = target.engine || (id.includes("minimax") ? "minimax_h3" : "flux");
      const cmdListText =
        target.triggerCommands && target.triggerCommands.length > 0
          ? target.triggerCommands.map((c) => `\`${c}\``).join(", ")
          : id.includes("minimax")
          ? "`/동영상`, `/영상`"
          : "`/이미지`, `/사진`";

      for (const wf of workflows) {
        if (isComfy5090WorkflowId(wf.id)) {
          wf.status = "running";
          wf.containerId = "5090-comfy-docker";
          if (wf.id === target.id) {
            wf.lastRun = `방금 전 (${nowStr})`;
            wf.logs = [
              setupRes.logs || `[${nowStr}] [${target.name}] ComfyUI 기동 완료 (${comfyUrl})`,
              `[${nowStr}] [Module] engine=${engineLabel}, mcp=${target.mcpTool || "5090-comfy"}`,
              `[${nowStr}] [Agent Setup] 대화 에이전트: ${recommendedModel} (${recommendedProfile}) 준비 완료`,
            ].join("\n");
          }
        } else if (isBasalt5090WorkflowId(wf.id)) {
          wf.status = "idle";
        }
      }
      saveWorkflows(workflows);

      const readyMessage = [
        `✨ **${target.name} 작업 환경 세팅이 완료됐어!**`,
        `- **도커 / 엔진:** \`${target.name}\` (\`${engineLabel}\`) 활성화 완료 (${comfyUrl})`,
        target.mcpTool ? `- **연결 MCP 도구:** \`${target.mcpTool}\`` : "",
        setupRes.basaltUnloaded
          ? `- **VRAM 정리:** 기존 5090 Basalt(\`QFN_DQ8\`) 모델 언로드 완료`
          : `- **VRAM 상태:** ComfyUI 즉시 실행 가능 상태${
              typeof setupRes.vramUsedMib === "number"
                ? ` (${Math.round(setupRes.vramUsedMib)} MiB 사용 중)`
                : ""
            }`,
        `- **LLM 에이전트 세팅:** \`${recommendedModel}\` (\`${recommendedProfile}\` 프로필)로 자동 전환됨`,
        target.promptGuide ? `- **프롬프트 가이드:** ${target.promptGuide}` : "",
        ``,
        `이제 채팅창에서 ${cmdListText} 명령으로 바로 작업 지시하면 돼!`,
      ]
        .filter(Boolean)
        .join("\n");

      notifyZenaTelegram(`${target.name} 워크플로`, "완료");
      return res.status(200).json({
        success: true,
        workflow: target,
        workflows,
        runnerActive: true,
        recommendedModel,
        recommendedProfile,
        comfyUrl,
        readyMessage,
        message: `${target.name} 도커 및 에이전트 세팅 완료`,
      });
    } catch (err: any) {
      target.status = "failed";
      target.logs = `[${nowStr}] [${target.name}] 실행 오류: ${err?.message || "알 수 없는 오류"}`;
      saveWorkflows(workflows);
      return res.status(500).json({
        success: false,
        workflow: target,
        error: err?.message || `${target.name} 세팅 스크립트 호출 실패`,
      });
    }
  }

  // 2-B. 5090-Basalt-QFN 로컬 코딩·추론 LLM 실전 세팅 (ComfyUI 도커 종료 -> Basalt QFN_DQ8 VRAM 적재)
  if (isBasalt5090WorkflowId(id)) {
    try {
      const setupRes = await runComfySetupScript("stop", 90000);
      if (!setupRes.success) {
        target.status = "failed";
        target.logs = setupRes.logs || `[${nowStr}] [${target.name}] 세팅 실패: ${setupRes.error}`;
        saveWorkflows(workflows);
        const errText = setupRes.error || `${target.name} 세팅에 실패했습니다.`;
        const isBusy = /busy|작업\s*중|렌더/i.test(errText);
        return res.status(isBusy ? 409 : 500).json({
          success: false,
          workflow: target,
          error: errText,
        });
      }

      const recommendedModel = target.agentModel || "QFN_DQ8";
      const recommendedProfile = target.agentProfile || "zena-fast";
      const endpointUrl = target.endpoint || `${BASALT_5090_URL}/v1`;

      for (const wf of workflows) {
        if (isComfy5090WorkflowId(wf.id)) {
          wf.status = "idle";
        }
      }

      target.status = "running";
      target.containerId = "5090-basalt-qfn";
      target.lastRun = `방금 전 (${nowStr})`;
      target.logs = [
        setupRes.logs || `[${nowStr}] [${target.name}] Basalt(QFN_DQ8) VRAM 적재 완료 (${BASALT_5090_URL})`,
        `[${nowStr}] [Module] endpoint=${endpointUrl}, model=Qwen3.8-FN-NVFP4-DQ8 (${recommendedModel})`,
        `[${nowStr}] [Agent Setup] 대화 에이전트: ${recommendedModel} (${recommendedProfile}) 준비 완료`,
      ].join("\n");
      saveWorkflows(workflows);

      const readyMessage = [
        `✨ **${target.name} 로컬 LLM 세팅이 완료됐어!**`,
        `- **API 엔드포인트:** \`${endpointUrl}\` (OpenAI / Anthropic 호환)`,
        `- **모델 ID:** \`Qwen3.8-FN-NVFP4-DQ8\` (Hermes 별칭: \`${recommendedModel}\`)`,
        target.mcpTool ? `- **연결 MCP 도구:** \`${target.mcpTool}\`` : "",
        `- **LLM 에이전트 세팅:** \`${recommendedModel}\` (\`${recommendedProfile}\` 프로필)로 자동 전환됨`,
        target.promptGuide ? `- **용도 가이드:** ${target.promptGuide}` : "",
        ``,
        `이제 코딩 에이전트나 채팅창에서 바로 \`QFN_DQ8\` 로컬 모델로 호출할 수 있어!`,
      ]
        .filter(Boolean)
        .join("\n");

      notifyZenaTelegram(`${target.name} 워크플로`, "완료");
      return res.status(200).json({
        success: true,
        workflow: target,
        workflows,
        runnerActive: true,
        recommendedModel,
        recommendedProfile,
        basaltUrl: BASALT_5090_URL,
        endpoint: endpointUrl,
        readyMessage,
        message: `${target.name} 로컬 LLM 세팅 완료`,
      });
    } catch (err: any) {
      target.status = "failed";
      target.logs = `[${nowStr}] [${target.name}] 실행 오류: ${err?.message || "알 수 없는 오류"}`;
      saveWorkflows(workflows);
      return res.status(500).json({
        success: false,
        workflow: target,
        error: err?.message || `${target.name} 세팅 스크립트 호출 실패`,
      });
    }
  }

  // 2-C. 메타워크플로우(meta_pipeline) 안내 및 SSE 엔드포인트 반환
  if (target.moduleType === "meta_pipeline") {
    // MV 메타파이프라인은 러너에서 모든 LLM(디렉터·Critic 포함)을 MV_PIPELINE_MODEL로 고정한다
    const recommendedModel = MV_PIPELINE_MODEL;
    const recommendedProfile = target.agentProfile || "zena";
    const stepsSummary = (target.pipelineSteps || [])
      .map((s) => `${s.stage}. ${s.name}`)
      .join(" → ");

    const readyMessage = [
      `🎬 **${target.name} 메타워크플로우 준비 완료!**`,
      stepsSummary ? `- **5단계 파이프라인:** ${stepsSummary}` : "",
      `- **총괄 디렉터:** \`${recommendedModel}\` (\`${recommendedProfile}\`) · **비전 Critic:** \`${
        MV_PIPELINE_MODEL
      }\``,
      `- **실행 엔드포인트:** \`/api/workflows/meta/run\` (SSE 스트리밍)`,
      ``,
      `사이드바 **론칭** 버튼으로 컨셉·샷 수를 입력해 바로 시작하거나, 채팅창에서 \`/뮤비 <컨셉>\` (테스트는 \`/뮤비 --dry <컨셉>\`) 명령으로 실행해 봐!`,
    ]
      .filter(Boolean)
      .join("\n");

    return res.status(200).json({
      success: true,
      metaPipeline: true,
      metaEndpoint: "/api/workflows/meta/run",
      workflow: target,
      recommendedModel,
      recommendedProfile,
      readyMessage,
      message: `${target.name} 메타워크플로우 실행 준비 완료`,
    });
  }

  // 2-C2. SUNO 작곡 미들웨어 워크플로우 (18개 장르 프리셋 + Suno MCP 자동 인터셉트)
  if (target.moduleType === "suno_composer" || id === "suno-composer-workflow") {
    let presetSummary = "보컬 10종 + 한의원 BGM 8종";
    try {
      const genres = listAllGenres();
      presetSummary = `보컬 ${genres.vocal.length}종 + 한의원 BGM ${genres.clinic.length}종`;
    } catch {
      // ignore read failure and keep default summary
    }

    target.status = "running";
    target.lastRun = `방금 전 (${nowStr})`;
    target.logs = [
      `[${nowStr}] [SUNO Composer Middleware] 활성화 완료 (${presetSummary})`,
      `[${nowStr}] [Pipeline] 주문 프롬프트 → 최적 장르 프리셋 자동 매칭 → 영문 Style(1,000자) & v2.0 감성 가사 컴파일 → Linter 검수 → Suno MCP audio-create`,
      `[${nowStr}] [API] /api/generate/music (자동 미들웨어 경유) · /api/workflows/suno/{draft,revise,generate}`,
    ].join("\n");
    saveWorkflows(workflows);

    const readyMessage = [
      `🎵 **${target.name} 활성화 완료!**`,
      `- **로드된 프리셋:** ${presetSummary} (장르·주제·분위기 자동 추론)`,
      `- **작동 방식:** 음악을 주문하면 중간에 미들웨어가 개입해 **최적화된 영문 Style + 구조화 가사**를 자동 컴파일하고 Linter 검수 후 **Suno MCP**로 전달해!`,
      `- **트리거 명령:** \`/작곡\`, \`/수노\`, \`/suno\`, \`/음악\` (또는 미디어 직통 생성의 **음악** 탭)`,
      `- **크레딧 보호:** 기본값은 생성만(\`download_credits\` 0 차감) → Suno에서 들어보고 원하는 곡만 선택 다운로드`,
    ].join("\n");

    return res.status(200).json({
      success: true,
      workflow: target,
      workflows,
      runnerActive: true,
      recommendedModel: target.agentModel || MV_PIPELINE_MODEL,
      recommendedProfile: target.agentProfile || "zena",
      readyMessage,
      message: `${target.name} 미들웨어 활성화 완료`,
    });
  }

  // 2-C3. SUNO 배치 워크플로우 (곡수 입력 → 생성·평가·랭킹·보고서 자동 실행, 다운로드 없음)
  const sunoBatchKind = sunoBatchKindOf(target);
  if (sunoBatchKind) {
    const count = parseSunoBatchCount(req.body?.count);
    if (!count) {
      // 곡수를 임의로 정하지 않는다. LLM·UI 모두 사용자에게 물어본 값을 넘겨야 한다.
      return res.status(400).json({ success: false, needsCount: true, error: askSunoBatchCount(sunoBatchKind) });
    }
    const dryRun = req.body?.dryRun === true;
    const result = await launchSunoBatch(sunoBatchKind, count, dryRun);
    if (!result.ok) {
      return res.status(409).json({ success: false, error: result.error || "SUNO 배치 실행을 시작하지 못했습니다." });
    }
    applySunoBatchStatus(target);
    return res.status(200).json({
      success: true,
      workflow: target,
      runnerActive: true,
      runId: result.run_id,
      message: result.summary,
      readyMessage: [
        `🎵 **${result.summary}**`,
        dryRun ? "- Suno를 부르지 않아 크레딧은 쓰지 않아." : `- **사용할 생성 크레딧:** ${result.credits_to_spend} (현재 ${result.credits_before})`,
        `- **순서:** 가사·스타일 작성 → Suno 생성 → Gemma 4 26B 평가 → 랭킹 → 보고서·인포그래픽`,
        dryRun ? "" : `- 음원은 다운로드하지 않고, 끝나면 보고서가 아티팩트 패널에 올라와.`,
      ]
        .filter(Boolean)
        .join("\n"),
    });
  }

  // 2-D. 범용 워크플로우 Runner 론칭
  const targetGpuLabel = target.targetGpu || "5090-Comfy-Flux";
  let runnerActive = false;
  let containerId = `zena-wf-${id.replace("wf-", "")}-${Date.now().toString().slice(-4)}`;
  let initialLogs = "";

  try {
    const runnerRes = await fetch(`${RUNNER_URL}/workflows/${id}/launch`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(target),
      signal: AbortSignal.timeout(3000),
    });

    if (runnerRes.ok) {
      const data = await runnerRes.json();
      runnerActive = true;
      containerId = data.containerId || containerId;
      initialLogs = `[${nowStr}] [Compute Node (${targetGpuLabel}) ONLINE] Python Runner dispatched task.\n[${nowStr}] Container ID: ${containerId}\n[${nowStr}] Target GPU/Node: ${targetGpuLabel}${target.vramUsage ? ` (${target.vramUsage})` : ""}\n[${nowStr}] Image: ${target.dockerImage}\n`;
    } else {
      initialLogs = `[${nowStr}] [Compute Node (${targetGpuLabel}) STANDALONE MODE] (Runner HTTP ${runnerRes.status})\n[${nowStr}] Virtual Container initialized: ${containerId}\n[${nowStr}] Image: ${target.dockerImage}\n[${nowStr}] Task queued in Control Plane.\n`;
    }
  } catch {
    runnerActive = false;
    initialLogs = `[${nowStr}] [Compute Node (${targetGpuLabel}) STANDALONE MODE] (Runner Offline: ${RUNNER_URL})\n[${nowStr}] Virtual Container initialized: ${containerId}\n[${nowStr}] Target GPU/Node: ${targetGpuLabel}\n[${nowStr}] Image: ${target.dockerImage}\n[${nowStr}] Task running in Control Plane background queue.\n`;
  }

  target.status = "running";
  target.lastRun = `방금 전 (${nowStr})`;
  target.containerId = containerId;
  target.logs = initialLogs;

  saveWorkflows(workflows);

  return res.status(200).json({
    success: true,
    workflow: target,
    runnerActive,
    message: runnerActive ? "컴퓨트 노드에 도커 론칭 완료" : "로컬 스탠드얼론 모드로 론칭됨",
  });
}
