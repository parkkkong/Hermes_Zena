import type { NextApiRequest, NextApiResponse } from "next";
import { getSessionById, deleteSession } from "@/server/db";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  const { id } = req.query;

  if (typeof id !== "string") {
    return res.status(400).json({ error: "Invalid session id" });
  }

  try {
    if (req.method === "GET") {
      const session = getSessionById(id);
      if (!session) {
        return res.status(404).json({ error: "Session not found" });
      }

      let parsedMessages = [];
      try {
        parsedMessages = JSON.parse(session.messages);
      } catch {
        parsedMessages = [];
      }

      return res.status(200).json({
        id: session.id,
        title: session.title,
        messages: parsedMessages,
        created_at: session.created_at,
        updated_at: session.updated_at,
      });
    }

    if (req.method === "DELETE") {
      deleteSession(id);
      return res.status(200).json({ success: true });
    }

    res.setHeader("Allow", ["GET", "DELETE"]);
    return res.status(405).end(`Method ${req.method} Not Allowed`);
  } catch (error: any) {
    console.error(`[API sessions/${id}] error:`, error);
    return res.status(500).json({ error: error.message || "Internal Server Error" });
  }
}
