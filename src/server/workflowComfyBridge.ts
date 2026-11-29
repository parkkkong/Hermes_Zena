import { execFile } from "child_process";
import fs from "fs";
import path from "path";

export const COMFY_PYTHON_PATH =
  process.env.ZENOS_B_PYTHON_PATH || "D:\\GitHub\\zenos_b_setting\\.venv\\Scripts\\python.exe";
export const COMFY_SETUP_SCRIPT = path.join(process.cwd(), "scripts", "setup_5090_comfy.py");

export const COMFY_5090_URL = process.env.COMFY_5090_URL || "http://192.168.0.26:8188";
export const BASALT_5090_URL = process.env.BASALT_5090_URL || "http://192.168.0.26:8080";
export const MONITOR_5090_URL = process.env.MONITOR_5090_URL || "http://192.168.0.26:9100";

export function isComfy5090WorkflowId(id: string): boolean {
  return id === "5090-comfy" || id.startsWith("5090-comfy-");
}

export function isBasalt5090WorkflowId(id: string): boolean {
  return id === "5090-basalt-qfn" || id.startsWith("5090-basalt-");
}

export type ComfySetupScriptResult = {
  success: boolean;
  action: "status" | "start" | "stop";
  comfyStatus?: string;
  comfyUrl?: string;
  comfyAlive?: boolean;
  basaltLoaded?: boolean;
  basaltUnloaded?: boolean;
  vramUsedMib?: number | null;
  logs?: string;
  message?: string;
  error?: string;
};

/**
 * 5090-Comfy 세팅/복원 파이썬 브리지(scripts/setup_5090_comfy.py)를 실행하고 JSON 결과를 파싱한다.
 */
export async function runComfySetupScript(
  action: "status" | "start" | "stop",
  timeoutMs = 90000
): Promise<ComfySetupScriptResult> {
  if (!fs.existsSync(COMFY_PYTHON_PATH)) {
    throw new Error(`Python 인터프리터를 찾을 수 없습니다: ${COMFY_PYTHON_PATH}`);
  }
  if (!fs.existsSync(COMFY_SETUP_SCRIPT)) {
    throw new Error(`세팅 스크립트를 찾을 수 없습니다: ${COMFY_SETUP_SCRIPT}`);
  }

  const { stdout, stderr } = await new Promise<{ stdout: string; stderr: string }>(
    (resolve, reject) => {
      execFile(
        COMFY_PYTHON_PATH,
        [COMFY_SETUP_SCRIPT, action],
        {
          timeout: timeoutMs,
          maxBuffer: 4 * 1024 * 1024,
          windowsHide: true,
          env: {
            ...process.env,
            PYTHONIOENCODING: "utf-8",
            PYTHONUTF8: "1",
          },
        },
        (error, out, err) => {
          const trimmedOut = (out || "").trim();
          if (trimmedOut) {
            // 스크립트가 JSON 에러를 stdout에 출력한 경우 파싱을 위해 resolve 허용
            resolve({ stdout: trimmedOut, stderr: err || "" });
            return;
          }
          if (error) {
            reject(new Error(err || error.message));
            return;
          }
          resolve({ stdout: trimmedOut, stderr: err || "" });
        }
      );
    }
  );

  const lines = stdout
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  for (let i = lines.length - 1; i >= 0; i--) {
    try {
      return JSON.parse(lines[i]) as ComfySetupScriptResult;
    } catch {
      // 마지막 JSON 라인 탐색
    }
  }

  throw new Error(
    `setup_5090_comfy.py 출력 JSON 파싱 실패: ${stdout.slice(0, 200)} ${stderr.slice(0, 200)}`
  );
}
