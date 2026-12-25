import type { NextApiRequest, NextApiResponse } from "next";
import fs from "fs";
import path from "path";
import { HermesProfileId, WorkflowNodeTelemetry, WorkstationWorkflow } from "@/types/workspace";
import {
  BASALT_5090_URL,
  COMFY_5090_URL,
  isBasalt5090WorkflowId,
  isComfy5090WorkflowId,
  MONITOR_5090_URL,
  runComfySetupScript,
} from "@/server/workflowComfyBridge";
import { applySunoBatchStatus, stopSunoBatch, sunoBatchKindOf } from "@/server/sunoBatchWorkflow";

const WORKFLOWS_FILE = path.join(process.cwd(), "data", "workflows.json");
const RUNNER_URL =
  process.env.WORKFLOW_RUNNER_URL || process.env.RUNNER_5090_URL || "http://127.0.0.1:8001";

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

async function fetchJsonWithTimeout(url: string, timeoutMs = 1500): Promise<any | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method === "GET") {
    const workflows = readWorkflows();

    // 1. 5090 실물 노드(:9100 모니터, :8188 ComfyUI, :8080 Basalt) 병렬 상태 조회
    const [monitorData, comfyStats, basaltHealth] = await Promise.all([
      fetchJsonWithTimeout(`${MONITOR_5090_URL}/metrics.json`, 1500),
      fetchJsonWithTimeout(`${COMFY_5090_URL}/system_stats`, 1500),
      fetchJsonWithTimeout(`${BASALT_5090_URL}/health`, 1500),
    ]);

    let nodeStatus: "online" | "offline" = "offline";
    let telemetry: WorkflowNodeTelemetry | null = null;
    const comfyAlive = comfyStats !== null;
    const basaltLoaded = Boolean(basaltHealth?.loaded);

    if (monitorData?.gpu) {
      const g = monitorData.gpu;
      nodeStatus = "online";
      telemetry = {
        gpu_name: g.name || "NVIDIA GeForce RTX 5090",
        vram_used_mb:
          typeof g.vram_used_mib === "number"
            ? g.vram_used_mib
            : typeof g.mem_used_mib === "number"
            ? g.mem_used_mib
            : undefined,
        vram_total_mb:
          typeof g.vram_total_mib === "number"
            ? g.vram_total_mib
            : typeof g.mem_total_mib === "number"
            ? g.mem_total_mib
            : 32768,
        gpu_temp_c: typeof g.temp_c === "number" ? g.temp_c : undefined,
        gpu_util_percent:
          typeof g.util_pct === "number"
            ? g.util_pct
            : typeof g.util_gpu_pct === "number"
            ? g.util_gpu_pct
            : undefined,
        is_real_hardware: Boolean(g.ok ?? true),
        status: "online",
      };
    } else if (comfyAlive || basaltHealth) {
      nodeStatus = "online";
      telemetry = {
        gpu_name: "NVIDIA GeForce RTX 5090",
        is_real_hardware: true,
        status: "online",
      };
    } else {
      // 5090 모니터가 꺼져 있으면 범용 Workflow Runner 헬스체크 폴백
      const runnerData = await fetchJsonWithTimeout(`${RUNNER_URL}/health`, 1200);
      if (runnerData) {
        nodeStatus = "online";
        telemetry = runnerData.telemetry
          ? { ...runnerData.telemetry, status: "online" }
          : { status: "online" };
      }
    }

    // 2. 5090-Comfy 및 5090-Basalt 계열 모듈 실상태 동기화
    let dirty = false;
    for (const wf of workflows) {
      if (isComfy5090WorkflowId(wf.id)) {
        const nextStatus: WorkstationWorkflow["status"] = comfyAlive ? "running" : "idle";
        if (wf.status !== nextStatus && wf.status !== "failed") {
          wf.status = nextStatus;
          if (comfyAlive && !wf.containerId) {
            wf.containerId = "5090-comfy-docker";
          }
          dirty = true;
        }
      } else if (isBasalt5090WorkflowId(wf.id)) {
        const nextStatus: WorkstationWorkflow["status"] = basaltLoaded ? "running" : "idle";
        if (wf.status !== nextStatus && wf.status !== "failed") {
          wf.status = nextStatus;
          if (basaltLoaded && !wf.containerId) {
            wf.containerId = "5090-basalt-qfn";
          }
          dirty = true;
        }
      }
    }

    // 3. 범용 Runner 온라인 시 running 상태인 타 워크플로우 동기화
    if (nodeStatus === "online") {
      await Promise.all(
        workflows.map(async (wf) => {
          if (isComfy5090WorkflowId(wf.id) || isBasalt5090WorkflowId(wf.id) || sunoBatchKindOf(wf) || wf.status !== "running") return;
          const stData = await fetchJsonWithTimeout(`${RUNNER_URL}/workflows/${wf.id}/status`, 1200);
          if (stData) {
            if (stData.status && stData.status !== wf.status) {
              wf.status = stData.status;
              dirty = true;
            }
            if (stData.logs && stData.logs !== wf.logs) {
              wf.logs = stData.logs;
              dirty = true;
            }
          }
        })
      );
    }

    if (dirty) {
      saveWorkflows(workflows);
    }

    // 4. SUNO 배치는 자체 상태 파일이 기준이라 응답에만 반영하고 workflows.json에는 쓰지 않는다
    workflows.forEach(applySunoBatchStatus);

    return res.status(200).json({
      workflows,
      nodeStatus,
      runnerUrl: RUNNER_URL,
      telemetry,
      liveServices: {
        comfyAlive,
        basaltLoaded,
        basaltModel: basaltHealth?.model || null,
      },
    });
  }

  if (req.method === "POST") {
    const { name, description, dockerImage, targetGpu, vramUsage, agentModel, agentProfile } =
      req.body || {};
    if (!name || !dockerImage) {
      return res.status(400).json({ error: "name과 dockerImage는 필수 입력값입니다." });
    }

    const workflows = readWorkflows();
    const newWorkflow: WorkstationWorkflow = {
      id: `wf-${Date.now()}`,
      name: String(name).trim(),
      description: description ? String(description).trim() : "사용자 정의 컴퓨트 도커 워크플로우",
      dockerImage: String(dockerImage).trim(),
      targetGpu: targetGpu ? String(targetGpu).trim() : "5090-Comfy",
      vramUsage: vramUsage ? String(vramUsage).trim() : "~16GB",
      status: "idle",
      lastRun: null,
      ...(agentModel ? { agentModel: String(agentModel).trim() } : {}),
      ...(agentProfile === "zena" || agentProfile === "zena-fast"
        ? { agentProfile: agentProfile as HermesProfileId }
        : {}),
    };

    workflows.unshift(newWorkflow);
    saveWorkflows(workflows);

    return res.status(201).json({ success: true, workflow: newWorkflow });
  }

  if (req.method === "PATCH") {
    const { id, status, action } = req.body || {};
    if (!id || typeof id !== "string") {
      return res.status(400).json({ error: "유효한 워크플로우 ID가 필요합니다." });
    }

    const workflows = readWorkflows();
    const target = workflows.find((w) => w.id === id);
    if (!target) {
      return res.status(404).json({ error: "워크플로우를 찾을 수 없습니다." });
    }

    // 5090-Comfy 계열 중지 & Basalt(QFN_DQ8) 복원 실실행 (공유 GPU상 모든 5090-comfy-* 상태 일괄 idle 동기화)
    if (isComfy5090WorkflowId(id) && action === "stop") {
      try {
        const stopRes = await runComfySetupScript("stop", 65000);
        if (!stopRes.success) {
          return res.status(409).json({
            success: false,
            error: stopRes.error || "ComfyUI 중지 및 QFN_DQ8 복원에 실패했습니다.",
            logs: stopRes.logs,
          });
        }
        for (const wf of workflows) {
          if (isComfy5090WorkflowId(wf.id)) {
            wf.status = "idle";
            if (wf.id === id && stopRes.logs) {
              wf.logs = stopRes.logs;
            }
          } else if (isBasalt5090WorkflowId(wf.id)) {
            wf.status = stopRes.basaltLoaded ? "running" : "idle";
          }
        }
        saveWorkflows(workflows);
        return res.status(200).json({
          success: true,
          workflow: target,
          workflows,
          basaltLoaded: stopRes.basaltLoaded,
          message: "5090-Comfy 도커를 종료하고 Basalt(QFN_DQ8)를 복원했습니다.",
        });
      } catch (err: any) {
        return res.status(500).json({
          success: false,
          error: err?.message || "5090-Comfy 복원 스크립트 실행 중 오류가 발생했습니다.",
        });
      }
    }

    // 5090-Basalt-QFN VRAM 언로드 실실행
    if (isBasalt5090WorkflowId(id) && action === "stop") {
      try {
        const unloadRes = await fetch(`${BASALT_5090_URL}/v1/unload`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
          signal: AbortSignal.timeout(10000),
        });
        if (!unloadRes.ok) {
          const errText = await unloadRes.text().catch(() => "");
          return res.status(500).json({
            success: false,
            error: `Basalt(QFN_DQ8) VRAM 언로드 실패 (HTTP ${unloadRes.status}) ${errText}`.trim(),
          });
        }
        target.status = "idle";
        target.logs = `${target.logs || ""}\n[${new Date().toLocaleTimeString()}] [5090-Basalt-QFN] Basalt(QFN_DQ8) VRAM 언로드 완료\n`.trimStart();
        saveWorkflows(workflows);
        return res.status(200).json({
          success: true,
          workflow: target,
          workflows,
          message: "5090 Basalt(QFN_DQ8) VRAM을 언로드했습니다.",
        });
      } catch (err: any) {
        return res.status(500).json({
          success: false,
          error: err?.message || "Basalt(QFN_DQ8) VRAM 언로드 요청 중 오류가 발생했습니다.",
        });
      }
    }

    // SUNO 배치 중단: 새 곡 생성을 멈추고 이미 만든 곡만 평가한 뒤 끝난다
    const sunoBatchKind = sunoBatchKindOf(target);
    if (sunoBatchKind) {
      const stopRes = await stopSunoBatch(sunoBatchKind);
      applySunoBatchStatus(target);
      return stopRes.ok
        ? res.status(200).json({ success: true, workflow: target, message: stopRes.summary })
        : res.status(409).json({ success: false, workflow: target, error: stopRes.error || stopRes.summary });
    }

    const allowedStatuses: Array<WorkstationWorkflow["status"]> = [
      "idle",
      "running",
      "completed",
      "failed",
    ];
    if (!allowedStatuses.includes(status)) {
      return res.status(400).json({ error: "유효하지 않은 status 값입니다." });
    }

    target.status = status;
    if (status === "idle") {
      target.logs = `${target.logs || ""}\n[${new Date().toLocaleTimeString()}] [Control Plane] 상태가 IDLE로 초기화되었습니다.\n`.trimStart();
    }
    saveWorkflows(workflows);

    return res.status(200).json({ success: true, workflow: target });
  }

  if (req.method === "DELETE") {
    const targetId =
      typeof req.query.id === "string"
        ? req.query.id
        : typeof req.body?.id === "string"
        ? req.body.id
        : "";
    if (!targetId) {
      return res.status(400).json({ error: "삭제할 워크플로우 ID가 필요합니다." });
    }

    const workflows = readWorkflows();
    const next = workflows.filter((w) => w.id !== targetId);
    if (next.length === workflows.length) {
      return res.status(404).json({ error: "삭제할 워크플로우를 찾을 수 없습니다." });
    }

    saveWorkflows(next);
    return res.status(200).json({ success: true, deletedId: targetId });
  }

  return res.status(405).json({ error: "Method not allowed" });
}
