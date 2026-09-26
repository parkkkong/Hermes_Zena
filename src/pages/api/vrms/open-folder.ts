import type { NextApiRequest, NextApiResponse } from "next";
import path from "path";
import { exec } from "child_process";
import fs from "fs";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== "POST") {
    res.setHeader("Allow", ["POST"]);
    return res.status(405).end(`Method ${req.method} Not Allowed`);
  }

  try {
    const modelsDir = path.join(process.cwd(), "public", "models");
    if (!fs.existsSync(modelsDir)) {
      fs.mkdirSync(modelsDir, { recursive: true });
    }

    // Windows Explorer로 폴더 열기
    exec(`explorer.exe "${modelsDir}"`, (error) => {
      if (error) {
        console.error("탐색기 실행 실패:", error);
      }
    });

    return res.status(200).json({ success: true, path: modelsDir });
  } catch (error: any) {
    console.error("[API vrms/open-folder] error:", error);
    return res.status(500).json({ error: error.message || "Internal Server Error" });
  }
}
