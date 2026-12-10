import type { NextApiRequest, NextApiResponse } from "next";
import fs from "fs";
import os from "os";
import path from "path";
import { exec } from "child_process";
import { readFoldersConfig } from "@/server/projectDashboard";

function buildLaunchScript(agyExePath: string, folderPath: string): string {
  // agy(Antigravity)를 프로젝트 폴더로 열기만 한다.
  // "세션시작" 자동 입력(SendKeys)은 포커스된 창에 잘못 입력될 위험이 있어 제외했다 —
  // 세션 요약·브리핑은 session-handoff 스킬이 사용자의 첫 메시지를 보고 직접 처리한다.
  return `
$folder = "${folderPath}"
$agyExe = "${agyExePath}"
Start-Process -FilePath $agyExe -ArgumentList "\`"$folder\`""
`.trim();
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", ["POST"]);
    return res.status(405).end(`Method ${req.method} Not Allowed`);
  }

  const { projectId } = req.body ?? {};
  if (!projectId || typeof projectId !== "string") {
    return res.status(400).json({ error: "projectId가 필요합니다." });
  }

  try {
    const config = readFoldersConfig();
    const agyExePath = config.agyExecutablePath || "";
    const folderPath = config.projects[projectId] || "";

    if (!agyExePath) {
      return res.status(400).json({
        error: "agyExecutablePath가 설정 안 됐습니다. data/project-folders.json에 agy.exe 경로를 적어주세요.",
      });
    }
    if (!folderPath) {
      return res.status(400).json({
        error: `"${projectId}"의 폴더 경로가 설정 안 됐습니다. data/project-folders.json을 채워주세요.`,
      });
    }

    const scriptPath = path.join(os.tmpdir(), `hermes-launch-agy-${Date.now()}.ps1`);
    fs.writeFileSync(scriptPath, buildLaunchScript(agyExePath, folderPath), "utf-8");

    exec(
      `powershell.exe -NoProfile -ExecutionPolicy Bypass -File "${scriptPath}"`,
      (error) => {
        fs.unlink(scriptPath, () => {});
        if (error) {
          console.error("[API projects/launch-agy] PowerShell 실행 실패:", error);
        }
      }
    );

    return res.status(200).json({ success: true, projectId, folderPath });
  } catch (error: any) {
    console.error("[API projects/launch-agy] error:", error);
    return res.status(500).json({ error: error.message || "Internal Server Error" });
  }
}
