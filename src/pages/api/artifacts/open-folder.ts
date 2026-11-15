import type { NextApiRequest, NextApiResponse } from "next";
import { spawn } from "child_process";
import fs from "fs";
import path from "path";

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      // ignore
    }
  }

  const smbPath = body?.smbPath;
  if (!smbPath || typeof smbPath !== "string") {
    return res.status(400).json({ error: "Missing required string parameter: smbPath" });
  }

  try {
    const target = path.normalize(smbPath);
    if (!fs.existsSync(target)) {
      return res.status(404).json({ error: `Path does not exist: ${target}` });
    }

    // Windows Explorer with /select highlights the file in folder
    const explorer = spawn("explorer.exe", [`/select,${target}`], {
      detached: true,
      stdio: "ignore",
    });
    explorer.unref();

    return res.status(200).json({ success: true, opened: target });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
}
