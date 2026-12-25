import type { NextApiRequest, NextApiResponse } from "next";
import { reviseSunoDraft } from "@/server/sunoComposerMiddleware";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed. Use POST." });
  }

  const { draftId, instruction, styleOverride, lyricsOverride, titleOverride } = req.body || {};
  if (!draftId || typeof draftId !== "string") {
    return res.status(400).json({ error: "draftId가 필요합니다." });
  }

  try {
    const result = await reviseSunoDraft({
      draftId,
      instruction: typeof instruction === "string" ? instruction : undefined,
      styleOverride: typeof styleOverride === "string" ? styleOverride : undefined,
      lyricsOverride: typeof lyricsOverride === "string" ? lyricsOverride : undefined,
      titleOverride: typeof titleOverride === "string" ? titleOverride : undefined,
    });
    return res.status(200).json({ ok: true, ...result });
  } catch (err: any) {
    console.error("[Workflows/Suno/Revise]", err);
    return res.status(500).json({ ok: false, error: err?.message || String(err) });
  }
}
