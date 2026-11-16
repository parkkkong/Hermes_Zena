import type { NextApiRequest, NextApiResponse } from "next";
import { getAllSessions, getSessionById, saveSession, getDb } from "@/server/db";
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
  "이제 밤이네",
  "zena",
];

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  try {
    const sessions = getAllSessions();
    let updatedCount = 0;
    const results: Array<{ id: string; oldTitle: string; newTitle: string }> = [];

    for (const session of sessions) {
      const lowerTitle = (session.title || "").toLowerCase().trim();
      const needsSummarize =
        !session.title ||
        GREETING_STARTS.some((g) => lowerTitle.startsWith(g)) ||
        session.title.length < 5;

      if (needsSummarize) {
        let messages: any[] = [];
        try {
          const detail = getSessionById(session.id);
          messages = JSON.parse(detail?.messages || "[]");
        } catch {
          messages = [];
        }

        if (Array.isArray(messages) && messages.length > 0) {
          const newTitle = await generateSessionTitle(messages);
          if (newTitle && newTitle !== session.title) {
            saveSession(session.id, newTitle, messages);
            results.push({
              id: session.id,
              oldTitle: session.title,
              newTitle,
            });
            updatedCount++;
          }
        }
      }
    }

    return res.status(200).json({
      success: true,
      updatedCount,
      results,
    });
  } catch (error: any) {
    console.error("[API sessions/summarize] error:", error);
    return res.status(500).json({ error: error.message || "Internal Server Error" });
  }
}
