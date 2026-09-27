import type { NextApiRequest, NextApiResponse } from "next";
import fs from "fs";
import path from "path";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== "GET") {
    res.setHeader("Allow", ["GET"]);
    return res.status(405).end(`Method ${req.method} Not Allowed`);
  }

  try {
    const modelsDir = path.join(process.cwd(), "public", "models");
    if (!fs.existsSync(modelsDir)) {
      fs.mkdirSync(modelsDir, { recursive: true });
    }

    const files = fs.readdirSync(modelsDir);
    const vrmFiles = files
      .filter((file) => file.toLowerCase().endsWith(".vrm"))
      .map((file) => {
        const stats = fs.statSync(path.join(modelsDir, file));
        return {
          name: file,
          url: `/models/${encodeURIComponent(file)}`,
          thumbnailUrl: `/api/vrms/thumbnail?name=${encodeURIComponent(file)}`,
          size: stats.size,
          updated_at: stats.mtime.toISOString(),
        };
      });

    return res.status(200).json({ models: vrmFiles });
  } catch (error: any) {
    console.error("[API vrms] error:", error);
    return res.status(500).json({ error: error.message || "Internal Server Error" });
  }
}
