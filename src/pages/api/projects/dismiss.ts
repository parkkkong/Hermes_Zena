import type { NextApiRequest, NextApiResponse } from "next";
import { readFoldersConfig, writeFoldersConfig } from "@/server/projectDashboard";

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
    if (!config.dismissed.includes(projectId)) {
      config.dismissed.push(projectId);
    }
    writeFoldersConfig(config);

    return res.status(200).json({ success: true, projectId });
  } catch (error: any) {
    console.error("[API projects/dismiss] error:", error);
    return res.status(500).json({ error: error.message || "Internal Server Error" });
  }
}
