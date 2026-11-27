import type { NextApiRequest, NextApiResponse } from "next";
import { getAllSessions, getSessionById, saveSession } from "@/server/db";
import { generateSessionTitle } from "@/server/summarizer";

const GREETING_STARTS = [
  "hello zena",
  "hello",
  "hi",
  "안녕",
  "하이",
  "하이루",
  "넌 누구",
  "새로운 대화",
  "대화 세션",
  "now talking",
  "zena",
  "새 대화 세션",
];

function isGenericSessionTitle(title?: string | null): boolean {
  if (!title || !title.trim()) return true;
  const lower = title.toLowerCase().trim();
  return GREETING_STARTS.some((g) => lower.startsWith(g));
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  try {
    if (req.method === "GET") {
      const sessions = getAllSessions();
      return res.status(200).json({ sessions });
    }

    if (req.method === "POST") {
      let { id, title, messages } = req.body;
      if (!messages || !Array.isArray(messages)) {
        return res.status(400).json({ error: "messages array is required" });
      }

      if (messages.length === 0) {
        return res.status(200).json({ success: true, skipped: true });
      }

      const sessionId = id || `session_${Date.now()}`;
      const existing = id ? getSessionById(sessionId) : null;

      if (!title && existing?.title) {
        title = existing.title;
      }

      // 단순 인삿말 또는 기본 제목인 경우에만 대화 내용을 파악해 지능형 요약 제목 자동 생성
      if (isGenericSessionTitle(title)) {
        title = await generateSessionTitle(messages);
      } else if (!title) {
        title = "새 대화 세션";
      }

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
