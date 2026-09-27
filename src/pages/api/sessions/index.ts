import type { NextApiRequest, NextApiResponse } from "next";
import { getAllSessions, saveSession } from "@/server/db";
import { generateSessionTitle } from "@/server/summarizer";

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
      let { id, title, messages } = req.body;
      if (!messages || !Array.isArray(messages)) {
        return res.status(400).json({ error: "messages array is required" });
      }

      // 단순 인삿말 또는 기본 제목인 경우 대화 내용을 파악해 지능형 요약 제목 자동 생성
      const GREETING_STARTS = ["hello zena", "hello", "hi", "안녕", "하이", "하이루", "넌 누구", "새로운 대화", "대화 세션", "now talking", "zena"];
      const isGreetingOrGeneric = !title || GREETING_STARTS.some((g) => title.toLowerCase().trim().startsWith(g));

      if (isGreetingOrGeneric && messages.length > 0) {
        title = await generateSessionTitle(messages);
      } else if (!title) {
        title = "새 대화 세션";
      }

      const sessionId = id || `session_${Date.now()}`;
      saveSession(sessionId, title, messages);
      return res.status(200).json({ success: true, id: sessionId, title });
    }

    res.setHeader("Allow", ["GET", "POST"]);
    return res.status(405).end(`Method ${req.method} Not Allowed`);
  } catch (error: any) {
    console.error("[API sessions] error:", error);
    return res.status(500).json({ error: error.message || "Internal Server Error" });
  }
}
