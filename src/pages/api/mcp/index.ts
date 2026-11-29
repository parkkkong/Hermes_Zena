import type { NextApiRequest, NextApiResponse } from "next";
import { spawn } from "child_process";
import fs from "fs";
import path from "path";

const HERMES_HOME =
  process.env.HERMES_HOME || "C:\\Users\\zenabyss\\AppData\\Local\\hermes";
const HERMES_VENV_PYTHON = path.join(
  HERMES_HOME,
  "hermes-agent",
  "venv",
  "Scripts",
  "python.exe"
);
const MANAGER_SCRIPT = path.join(
  process.cwd(),
  "scripts",
  "hermes_mcp_manager.py"
);

function getPythonExecutable(): string {
  return fs.existsSync(HERMES_VENV_PYTHON) ? HERMES_VENV_PYTHON : "python";
}

async function runMcpManager(payload: Record<string, unknown>): Promise<any> {
  const pythonExe = getPythonExecutable();
  const inputJson = JSON.stringify(payload);

  return new Promise((resolve, reject) => {
    const child = spawn(pythonExe, [MANAGER_SCRIPT], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        HERMES_HOME,
        PYTHONIOENCODING: "utf-8",
      },
      windowsHide: true,
    });

    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch (_) {}
      reject(new Error("MCP 매니저 실행 시간이 초과되었습니다."));
    }, 10000);

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString("utf-8");
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString("utf-8");
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      try {
        const parsed = JSON.parse(stdout.trim() || "{}");
        if (code !== 0 || parsed.ok === false) {
          reject(new Error(parsed.error || stderr || `Exit code ${code}`));
          return;
        }
        resolve(parsed);
      } catch (parseErr: any) {
        reject(
          new Error(
            `MCP 매니저 출력 파싱 실패 (${parseErr?.message}): ${stdout || stderr}`
          )
        );
      }
    });

    child.stdin.write(inputJson, "utf-8");
    child.stdin.end();
  });
}

async function waitForGatewayReady(timeoutMs = 12000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  const apiKey = process.env.API_SERVER_KEY || "zena-local-api-key-2026";
  const urls = [
    "http://127.0.0.1:8643/p/zena/v1/models",
    "http://127.0.0.1:8643/p/zena-fast/v1/models",
  ];

  while (Date.now() < deadline) {
    try {
      const checks = await Promise.all(
        urls.map((url) =>
          fetch(url, {
            headers: { Authorization: `Bearer ${apiKey}` },
            signal: AbortSignal.timeout(1500),
          })
        )
      );
      if (checks.every((r) => r.ok)) {
        return true;
      }
    } catch (_) {
      // 게이트웨이 재기동 중
    }
    await new Promise((r) => setTimeout(r, 700));
  }
  return false;
}

async function reloadHermesGateway(): Promise<boolean> {
  const pythonExe = getPythonExecutable();
  const child = spawn(
    pythonExe,
    ["-m", "hermes_cli.main", "gateway", "run", "--replace"],
    {
      cwd: HERMES_HOME,
      env: {
        ...process.env,
        HERMES_HOME,
        PYTHONIOENCODING: "utf-8",
      },
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    }
  );
  child.unref();
  await new Promise((r) => setTimeout(r, 1500));
  return waitForGatewayReady(12000);
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method === "GET") {
    try {
      const data = await runMcpManager({ action: "list" });
      return res.status(200).json({
        servers: data.servers || [],
        profiles: data.profiles || null,
      });
    } catch (error: any) {
      console.error("[/api/mcp GET] error:", error);
      return res.status(500).json({ error: error?.message || "MCP 목록 조회 실패" });
    }
  }

  if (req.method === "POST") {
    const body = req.body || {};
    const action = String(body.action || "").trim();

    if (action === "reload") {
      try {
        const reloaded = await reloadHermesGateway();
        if (!reloaded) {
          return res.status(504).json({
            ok: false,
            error: "Hermes 게이트웨이 재기동 응답 대기 시간이 초과되었습니다.",
          });
        }
        const data = await runMcpManager({ action: "list" });
        return res.status(200).json({
          ok: true,
          reloaded: true,
          servers: data.servers || [],
          profiles: data.profiles || null,
        });
      } catch (error: any) {
        console.error("[/api/mcp reload] error:", error);
        return res.status(500).json({ error: error?.message || "게이트웨이 재기동 실패" });
      }
    }

    if (action === "toggle" || action === "add" || action === "delete") {
      try {
        const data = await runMcpManager(body);
        return res.status(200).json(data);
      } catch (error: any) {
        console.error(`[/api/mcp ${action}] error:`, error);
        return res.status(400).json({ error: error?.message || "MCP 설정 변경 실패" });
      }
    }

    return res.status(400).json({ error: `지원하지 않는 action입니다: ${action}` });
  }

  res.setHeader("Allow", ["GET", "POST"]);
  return res.status(405).json({ error: "Method Not Allowed" });
}
