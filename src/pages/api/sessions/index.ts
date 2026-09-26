import type { NextApiRequest, NextApiResponse } from "next";
import { getAllSessions, saveSession } from "@/server/db";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  try {
    if (req.method === "GET") {
      const sessions = getAllSessions();
      // 목록 조회 시에는 전체 메시지 본문 대신 메타데이터만 전송
      const sessionList = sessions.map(s => ({
        id: s.id,
        title: s.title,
        created_at: s.created_at,
        updated_at: s.updated_at,
        message_count: s.message_count
      }));
      return res.status(200).json({ sessions: sessionList });
    }

    if (req.method === "POST") {
      const { id, title, messages } = req.body;
      if (!title || !messages || !Array.isArray(messages)) {
        return res.status(400).json({ error: "title and messages array are required" });
      }

      const sessionId = id || `session_${Date.now()}`;
      saveSession(sessionId, title, messages);
      return res.status(200).json({ success: true, id: sessionId });
    }

    res.setHeader("Allow", ["GET", "POST"]);
    return res.status(405).end(`Method ${req.method} Not Allowed`);
  } catch (error: any) {
    console.error("[API sessions] error:", error);
    return res.status(500).json({ error: error.message || "Internal Server Error" });
  }
}
