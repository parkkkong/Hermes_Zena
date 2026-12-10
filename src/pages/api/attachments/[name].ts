import type { NextApiRequest, NextApiResponse } from "next";
import fs from "fs";
import path from "path";
import { ATTACHMENT_DIR } from "@/server/attachments";

export const config = { api: { responseLimit: false } };

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  const name = String(req.query.name || "");
  // 저장할 때 만든 이름 형식만 허용 (경로 조작 차단)
  if (!/^[a-f0-9-]{36}\.jpg$/.test(name)) {
    return res.status(400).json({ error: "잘못된 파일 이름" });
  }
  try {
    const data = await fs.promises.readFile(path.join(ATTACHMENT_DIR, name));
    res.writeHead(200, { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=86400" });
    return res.end(data);
  } catch {
    return res.status(404).json({ error: "File not found" });
  }
}
