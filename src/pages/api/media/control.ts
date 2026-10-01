import type { NextApiRequest, NextApiResponse } from "next";
import { execFile } from "child_process";
import path from "path";

type MediaAction =
  | "play"
  | "pause"
  | "play_pause"
  | "toggle"
  | "next"
  | "prev"
  | "previous"
  | "stop"
  | "vol_up"
  | "vol_down"
  | "volume_up"
  | "volume_down"
  | "mute";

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

  let rawAction: string = "play_pause";
  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
    const queryAction = Array.isArray(req.query?.action) ? req.query.action[0] : req.query?.action;
    rawAction = String(body.action || queryAction || "play_pause");
  } catch {
    const queryAction = Array.isArray(req.query?.action) ? req.query.action[0] : req.query?.action;
    rawAction = String(queryAction || "play_pause");
  }
  const action = rawAction.toLowerCase().trim();



  const scriptPath = path.resolve(process.cwd(), "scripts", "media_control.ps1");

  return new Promise<void>((resolve) => {
    execFile(
      "powershell.exe",
      ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", scriptPath, "-Action", action],
      { windowsHide: true },
      (error, stdout, stderr) => {
        if (error) {
          console.error("[MediaControl API] 실행 에러:", error, stderr);
          res.status(500).json({
            success: false,
            action,
            error: error.message || stderr,
          });
          return resolve();
        }

        const out = stdout.trim();
        console.log(`[MediaControl API] 실행 성공: action=${action}, output=${out}`);
        res.status(200).json({
          success: true,
          action,
          output: out,
        });
        return resolve();
      }
    );
  });
}
