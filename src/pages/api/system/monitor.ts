import type { NextApiRequest, NextApiResponse } from "next";
import { execFile } from "child_process";
import path from "path";

interface ApiResponse {
  success: boolean;
  action?: string;
  output?: string;
  error?: string;
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  if (req.method !== "POST" && req.method !== "GET") {
    return res.status(405).json({ success: false, error: "Method not allowed" });
  }

  const scriptPath = path.resolve(process.cwd(), "scripts", "monitor_off.ps1");

  return new Promise<void>((resolve) => {
    execFile(
      "powershell.exe",
      ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", scriptPath],
      { windowsHide: true },
      (error, stdout, stderr) => {
        if (error) {
          console.error("[SystemMonitor API] 모니터 끄기 실행 에러:", error, stderr);
          res.status(500).json({
            success: false,
            action: "monitor_off",
            error: error.message || stderr,
          });
          return resolve();
        }

        const out = stdout.trim();
        console.log(`[SystemMonitor API] 모니터 끄기 성공: output=${out}`);
        res.status(200).json({
          success: true,
          action: "monitor_off",
          output: out,
        });
        return resolve();
      }
    );
  });
}
