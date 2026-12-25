import type { NextApiRequest, NextApiResponse } from "next";
import { randomUUID } from "crypto";
import fs from "fs";
import path from "path";
import { callSunoTool, deepFind, extractClipIds, isSunoClipId, readStatus } from "@/server/sunoRelay";
import { MEDIA_SOURCES, streamUrl } from "@/server/mediaSources";
import { appendSunoRlEpisode, loadDraft, saveDraft } from "@/server/sunoComposerMiddleware";

const suno = (tool: string, args: Record<string, unknown>) => callSunoTool(tool, args);

async function downloadClipToArtifacts(clipId: string, title: string, subdir = "") {
  const source = MEDIA_SOURCES.find((s) => s.id === "suno")!;
  const root = subdir ? path.join(source.dirs[0], subdir) : source.dirs[0];

  let res = await suno("audio-download", { id: clipId, format: "mp3" });
  if (/requires_credit/i.test(JSON.stringify(res))) {
    res = await suno("audio-download", { id: clipId, format: "mp3", confirm: true });
  }
  const url = deepFind(res, ["url", "download_url", "audio_url"]);
  if (typeof url !== "string" || !/^https:\/\//i.test(url)) {
    if (readStatus(res) === "processing") return null;
    throw new Error(`audio-download 실패: ${JSON.stringify(res).slice(0, 200)}`);
  }

  const dl = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(60000) });
  const data = Buffer.from(await dl.arrayBuffer());
  if (!dl.ok || data.length < 10000) {
    throw new Error(`유효하지 않은 오디오 응답 (HTTP ${dl.status}, ${data.length} bytes)`);
  }

  const safeTitle = title.replace(/[^\p{L}\p{N}_-]+/gu, "_").replace(/^_+|_+$/g, "").slice(0, 40) || "song";
  const filename = `suno_${safeTitle}_${clipId.slice(0, 8)}.mp3`;
  await fs.promises.mkdir(root, { recursive: true });
  await fs.promises.writeFile(path.join(root, filename), data);
  const relPath = subdir ? `${subdir}/${filename}` : filename;
  return { filename, filePath: path.join(root, filename), url: streamUrl(source.id, relPath) };
}

/**
 * POST { draftId, createOnly?: true, subdir?: string }  -> 승인 후 audio-create 실행 (기본 createOnly=true로 다운로드 크레딧 보호!)
 * POST { clipId, title?, download?: boolean, subdir? }  -> 완료 대기(audio-wait) 및 선택적 MP3 다운로드
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed. Use POST." });
  }

  const { draftId, createOnly = true, clipId, title, download = false, subdir = "" } = req.body || {};

  try {
    if (clipId !== undefined) {
      if (!isSunoClipId(clipId)) {
        return res.status(400).json({ ok: false, error: "유효하지 않은 clipId입니다." });
      }
      const waited = await suno("audio-wait", { id: clipId, until: "complete" });
      const status = readStatus(waited);
      if (status === "error" || status === "failed") {
        return res.status(502).json({ ok: false, error: "Suno 곡 생성에 실패했습니다." });
      }
      if (status !== "complete") {
        return res.status(200).json({ ok: true, status: "pending", clipId });
      }
      const resolvedTitle = String(title || deepFind(waited, ["title"]) || "song");
      const songUrl = `https://suno.com/song/${clipId}`;
      if (!download) {
        return res.status(200).json({ ok: true, status: "complete", clipId, title: resolvedTitle, songUrl });
      }
      const saved = await downloadClipToArtifacts(clipId, resolvedTitle, typeof subdir === "string" ? subdir : "");
      if (!saved) return res.status(200).json({ ok: true, status: "pending", clipId });
      return res.status(200).json({ ok: true, status: "done", clipId, title: resolvedTitle, songUrl, ...saved });
    }

    if (!draftId || typeof draftId !== "string") {
      return res.status(400).json({ ok: false, error: "draftId가 필요합니다." });
    }

    const draft = loadDraft(draftId);
    const isInstrumental = Boolean(draft.spec?.instrumental) || !draft.lyrics.trim();
    const createArgs: Record<string, unknown> = {
      title: draft.title,
      style: draft.style_prompt,
      instrumental: isInstrumental,
      idempotency_key: randomUUID(),
    };
    if (draft.exclude_styles) createArgs.negative_style = draft.exclude_styles;
    if (!isInstrumental && draft.lyrics.trim()) createArgs.lyrics = draft.lyrics.trim();

    const created = await suno("audio-create", createArgs);
    const clipIds = extractClipIds(created);
    if (!clipIds.length) {
      throw new Error(`Suno가 clipId를 반환하지 않았습니다: ${JSON.stringify(created).slice(0, 200)}`);
    }

    draft.clip_ids = Array.from(new Set([...(draft.clip_ids || []), ...clipIds]));
    saveDraft(draft);
    const songUrls = clipIds.map((id) => `https://suno.com/song/${id}`);

    appendSunoRlEpisode({
      draft,
      clipIds,
      artifactRefs: songUrls,
      createOnly: Boolean(createOnly),
    });

    return res.status(200).json({
      ok: true,
      draftId: draft.draft_id,
      version: draft.version,
      createOnly: Boolean(createOnly),
      clipIds,
      songUrls,
      message: createOnly
        ? "Suno Studio에 생성 요청 완료 (download_credits 차감 0). Suno 웹에서 들어보거나 clipId + download:true로 선택 다운로드하세요."
        : "Suno 생성 요청 완료. clipId로 audio-wait/download를 진행하세요.",
    });
  } catch (err: any) {
    console.error("[Workflows/Suno/Generate]", err);
    return res.status(502).json({ ok: false, error: err?.message || String(err) });
  }
}
