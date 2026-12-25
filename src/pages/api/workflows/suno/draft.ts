import type { NextApiRequest, NextApiResponse } from "next";
import { CreateDraftRequest, createSunoDraft, inferSpecFromPrompt, listAllGenres, loadDraft } from "@/server/sunoComposerMiddleware";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  try {
    if (req.method === "GET") {
      const draftId = typeof req.query.draftId === "string" ? req.query.draftId : "";
      if (draftId) {
        return res.status(200).json({ ok: true, draft: loadDraft(draftId) });
      }
      return res.status(200).json({ ok: true, genres: listAllGenres() });
    }

    if (req.method !== "POST") {
      return res.status(405).json({ error: "Method not allowed. Use GET or POST." });
    }

    const { description, genre, topic, mood, lang, instrumental, vocal, bpm, release, phrasing, title, autoWriteLyrics } =
      req.body || {};

    let specInput: CreateDraftRequest;
    if (typeof description === "string" && description.trim()) {
      specInput = inferSpecFromPrompt(description.trim(), {
        instrumental: instrumental === true ? true : undefined,
        genre: typeof genre === "string" ? genre : undefined,
        lang: lang === "ko" ? "ko" : lang === "en" ? "en" : undefined,
      });
      if (typeof vocal === "string" && vocal.trim()) specInput.vocal = vocal.trim();
      if (typeof bpm === "number") specInput.bpm = bpm;
      if (release) specInput.release = release;
      if (phrasing) specInput.phrasing = phrasing;
      if (typeof title === "string" && title.trim()) specInput.title = title.trim();
      if (autoWriteLyrics === false) specInput.autoWriteLyrics = false;
    } else {
      if (!genre || typeof genre !== "string") {
        return res.status(400).json({ error: "description 또는 genre가 필요합니다." });
      }
      specInput = {
        genre,
        topic: typeof topic === "string" && topic.trim() ? topic.trim() : "Calm emotional story",
        mood: typeof mood === "string" && mood.trim() ? mood.trim() : "감성적인",
        lang: lang === "ko" ? "ko" : "en",
        instrumental: instrumental === true,
        vocal: typeof vocal === "string" ? vocal : undefined,
        bpm: typeof bpm === "number" ? bpm : undefined,
        release,
        phrasing,
        title: typeof title === "string" ? title : undefined,
        autoWriteLyrics: autoWriteLyrics !== false,
      };
    }

    const result = await createSunoDraft(specInput);
    return res.status(200).json({ ok: true, ...result });
  } catch (err: any) {
    console.error("[Workflows/Suno/Draft]", err);
    return res.status(500).json({ ok: false, error: err?.message || String(err) });
  }
}
