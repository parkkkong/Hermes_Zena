import type { NextApiRequest, NextApiResponse } from "next";
import { randomUUID } from "crypto";
import fs from "fs";
import path from "path";
import { ATTACHMENT_DIR } from "@/server/attachments";

// 채팅 첨부 이미지 저장. 대화 기록에는 여기서 돌려주는 URL만 남는다.
export const config = { api: { bodyParser: { sizeLimit: "10mb" } } };

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed. Use POST." });
  }
  const match = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(req.body?.dataUrl || ""));
  if (!match) {
    return res.status(400).json({ error: "JPEG 이미지가 아닙니다." });
  }
  try {
    const name = `${randomUUID()}.jpg`;
    await fs.promises.mkdir(ATTACHMENT_DIR, { recursive: true });
    await fs.promises.writeFile(path.join(ATTACHMENT_DIR, name), Buffer.from(match[1], "base64"));
    return res.status(200).json({ url: `/api/attachments/${name}` });
  } catch (err: any) {
    console.error("[Attachments] 저장 실패:", err);
    return res.status(500).json({ error: `이미지 저장 실패: ${err.message}` });
  }
}
