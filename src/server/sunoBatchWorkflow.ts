import { execFile } from "child_process";
import fs from "fs";
import path from "path";
import { WorkstationWorkflow } from "@/types/workspace";
import { streamUrl } from "@/server/mediaSources";
import { SUNO_BATCH_KINDS, SunoBatchKind } from "@/features/suno/sunoBatchCommand";

/**
 * SUNO 배치 워크플로(다장르 보컬곡 / 한의원 BGM) 연결부.
 * 생성·평가·보고서는 suno-workflow/scripts/suno_batch_workflow.py 가 전부 맡고,
 * 여기서는 시작·중단 요청과 상태 파일 읽기만 한다. MCP(suno-templates)도 같은 스크립트를 부른다.
 */
const SUNO_ROOT = process.env.SUNO_WORKFLOW_ROOT || "D:\\GitHub\\suno-workflow";
const PYTHON = process.env.SUNO_WORKFLOW_PYTHON || path.join(SUNO_ROOT, ".venv", "Scripts", "python.exe");
const SCRIPT = path.join(SUNO_ROOT, "scripts", "suno_batch_workflow.py");
const RUN_DIR = path.join(SUNO_ROOT, "work", "suno_batch");

type SunoBatchStatus = {
  run_id?: string;
  pid?: number;
  running: boolean;
  phase: string;
  message?: string;
  error?: string;
  dry_run?: boolean;
  count?: number;
  created?: number;
  evaluated?: number;
  grades?: Record<string, number>;
  credits_remaining?: number | null;
  updated_at?: string;
  top?: Array<{ rank: number; title: string; genre: string; score: number; grade: string; url: string }>;
  report_md?: string;
  infographic_html?: string;
  log_file?: string;
};

export type SunoBatchLaunchResult = {
  ok: boolean;
  summary?: string;
  error?: string;
  run_id?: string;
  credits_to_spend?: number;
  credits_before?: number | null;
};

export function sunoBatchKindOf(workflow: Pick<WorkstationWorkflow, "id" | "moduleType">): SunoBatchKind | null {
  if (workflow.moduleType !== "suno_batch") return null;
  const hit = Object.entries(SUNO_BATCH_KINDS).find(([, v]) => v.workflowId === workflow.id);
  return hit ? (hit[0] as SunoBatchKind) : null;
}

function runScript(args: string[], timeoutMs: number): Promise<SunoBatchLaunchResult> {
  return new Promise((resolve) => {
    execFile(
      PYTHON,
      [SCRIPT, ...args],
      {
        cwd: SUNO_ROOT,
        timeout: timeoutMs,
        windowsHide: true,
        env: { ...process.env, PYTHONUTF8: "1", PYTHONIOENCODING: "utf-8" },
      },
      (err, stdout, stderr) => {
        const lastLine = String(stdout || "").trim().split(/\r?\n/).pop() || "";
        try {
          resolve(JSON.parse(lastLine));
        } catch {
          const detail = err?.killed ? "시간 초과" : String(stderr || err?.message || lastLine).trim().slice(-300);
          resolve({ ok: false, error: `SUNO 배치 스크립트 실행 실패: ${detail}` });
        }
      }
    );
  });
}

export function launchSunoBatch(kind: SunoBatchKind, count: number, dryRun: boolean) {
  const args = ["--workflow", kind, "--count", String(count), "--launch"];
  if (dryRun) args.push("--dry-run");
  return runScript(args, 230000);
}

export function stopSunoBatch(kind: SunoBatchKind) {
  return runScript(["--workflow", kind, "--stop"], 20000);
}

function isPidAlive(pid?: number): boolean {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err: any) {
    return err?.code === "EPERM";
  }
}

function readStatus(kind: SunoBatchKind): SunoBatchStatus | null {
  try {
    return JSON.parse(fs.readFileSync(path.join(RUN_DIR, `${kind}_status.json`), "utf-8"));
  } catch {
    return null;
  }
}

function tailLog(file: string | undefined, lines = 30): string {
  if (!file) return "";
  try {
    return fs.readFileSync(file, "utf-8").trim().split(/\r?\n/).slice(-lines).join("\n");
  } catch {
    return "";
  }
}

/** 모의 실행 보고서는 아티팩트 폴더 밖에 저장되므로 링크를 만들지 않는다. */
function artifactUrl(file: string | undefined, dryRun?: boolean): string | undefined {
  if (!file || dryRun || !fs.existsSync(file)) return undefined;
  return streamUrl("suno", path.basename(file));
}

/** 상태 파일을 읽어 워크플로 카드에 반영한다. 한 번도 실행하지 않았으면 그대로 둔다. */
export function applySunoBatchStatus(workflow: WorkstationWorkflow): void {
  const kind = sunoBatchKindOf(workflow);
  const st = kind && readStatus(kind);
  if (!st) return;

  const died = st.running && !isPidAlive(st.pid);
  const running = st.running && !died;
  workflow.status = running
    ? "running"
    : died || st.phase === "failed"
    ? "failed"
    : st.phase === "completed"
    ? "completed"
    : "idle";
  workflow.lastRun = st.updated_at || workflow.lastRun;

  const g = st.grades || {};
  workflow.logs = [
    `[${st.updated_at}] ${st.message || st.phase}${st.dry_run ? " (모의 실행)" : ""}`,
    `생성 ${st.created ?? 0}/${st.count ?? 0} · 평가 ${st.evaluated ?? 0} · S ${g.S ?? 0} / A ${g.A ?? 0} / B ${g.B ?? 0} / C ${g.C ?? 0}`,
    typeof st.credits_remaining === "number" ? `남은 생성 크레딧 ${st.credits_remaining}` : "",
    died ? "[오류] 실행 프로세스가 완료 전에 종료되었습니다." : st.error ? `[오류] ${st.error}` : "",
    ...(st.top || []).map((s) => `${s.rank}. [${s.grade} ${s.score}] ${s.title} (${s.genre}) ${s.url}`),
    st.report_md ? `보고서: ${st.report_md}` : "",
    st.infographic_html ? `인포그래픽: ${st.infographic_html}` : "",
    "",
    tailLog(st.log_file),
  ]
    .filter((line, i) => line || i === 0)
    .join("\n");

  workflow.sunoBatch = {
    message: died ? "실행이 비정상 종료됨" : st.error || st.message || "",
    count: st.count ?? 0,
    created: st.created ?? 0,
    evaluated: st.evaluated ?? 0,
    reportUrl: artifactUrl(st.report_md, st.dry_run),
    infographicUrl: artifactUrl(st.infographic_html, st.dry_run),
  };
}
