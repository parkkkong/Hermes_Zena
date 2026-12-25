import type { NextApiRequest, NextApiResponse } from "next";
import { randomUUID } from "crypto";
import fs from "fs";
import path from "path";
import { callSunoTool, deepFind, extractClipIds, isSunoClipId, readStatus } from "@/server/sunoRelay";
import { MEDIA_SOURCES, streamUrl } from "@/server/mediaSources";
import { appendSunoRlEpisode, compileOrderForSuno, saveDraft } from "@/server/sunoComposerMiddleware";

// 미디어 직통 생성 모드의 음악 → SUNO 작곡 미들웨어(18개 장르 프리셋 + 스타일/가사 컴파일) → 공식 Suno MCP.
// POST {description, instrumental?, genre?, lang?, rawMode?} : 최적 템플릿으로 Style/Lyrics 컴파일 후 곡 생성 → {clipIds, songUrls, draftId, ...}
// POST {clipId, download?}                                   : 완성 확인 (download !== false면 D:\Artifact\suno 저장, false면 Suno 링크만 반환)

const suno = (tool: string, args: Record<string, unknown>) => callSunoTool(tool, args);

/** 완성된 곡을 D:\Artifact\suno 에 저장한다 (아티팩트 목록의 "suno" 소스). */
async function saveTrack(clipId: string, title: string) {
  const source = MEDIA_SOURCES.find((s) => s.id === "suno")!;
  const root = source.dirs[0];

  let res = await suno("audio-download", { id: clipId, format: "mp3" });
  // 다운로드에 크레딧이 필요하면 승인 (MV 파이프라인과 같은 규칙)
  if (/requires_credit/i.test(JSON.stringify(res))) {
    res = await suno("audio-download", { id: clipId, format: "mp3", confirm: true });
  }
  const url = deepFind(res, ["url", "download_url"]);
  if (typeof url !== "string" || !/^https:\/\//i.test(url)) {
    if (readStatus(res) === "processing") return null;
    throw new Error(`audio-download 실패: ${JSON.stringify(res).slice(0, 200)}`);
  }

  const download = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(60000) });
  const data = Buffer.from(await download.arrayBuffer());
  // 만료 링크는 HTML/JSON 오류 본문을 돌려준다
  if (!download.ok || data.length < 10000 || /^\s*[<{]/.test(data.subarray(0, 32).toString("utf8"))) {
    throw new Error(`다운로드한 파일이 오디오가 아닙니다 (HTTP ${download.status}, ${data.length} bytes).`);
  }

  const safeTitle = title.replace(/[^\p{L}\p{N}_-]+/gu, "_").replace(/^_+|_+$/g, "").slice(0, 40) || "song";
  const filename = `suno_${safeTitle}_${clipId.slice(0, 8)}.mp3`;
  await fs.promises.mkdir(root, { recursive: true });
  await fs.promises.writeFile(path.join(root, filename), data);
  return { filename, url: streamUrl(source.id, filename) };
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed. Use POST." });
  }

  const { description, instrumental, genre, lang, title, rawMode, clipId, download } = req.body || {};
  try {
    if (clipId !== undefined) {
      if (!isSunoClipId(clipId)) return res.status(400).json({ error: "잘못된 clipId" });
      const waited = await suno("audio-wait", { id: clipId, until: "complete" });
      const status = readStatus(waited);
      if (status === "error" || status === "failed") {
        return res.status(502).json({ error: "Suno가 곡 생성에 실패했다고 알려왔습니다." });
      }
      if (status !== "complete") return res.status(200).json({ status: "pending" });

      const resolvedTitle = String(deepFind(waited, ["title"]) || "song");
      const songUrl = `https://suno.com/song/${clipId}`;
      const duration = Number(deepFind(waited, ["duration", "duration_s"])) || undefined;

      // download: false 명시 시 download_credits 차감 없이 Suno Studio 링크만 반환
      if (download === false) {
        return res.status(200).json({ status: "complete", title: resolvedTitle, durationSec: duration, clipId, songUrl });
      }

      const saved = await saveTrack(clipId, resolvedTitle);
      if (!saved) return res.status(200).json({ status: "pending" });
      return res.status(200).json({ status: "done", title: resolvedTitle, durationSec: duration, songUrl, ...saved });
    }

    if (typeof description !== "string" || !description.trim()) {
      return res.status(400).json({ error: "음악 설명이 비어 있습니다." });
    }

    // 기본 경로: SUNO 작곡 미들웨어가 중간에 개입하여 최적 장르 프리셋 + 영문 Style + 감성 Lyrics 컴파일 후 Suno MCP로 전달
    if (rawMode !== true) {
      const { draft, lint, sunoArgs } = await compileOrderForSuno(description.trim(), {
        instrumental: instrumental === true ? true : undefined,
        genre: typeof genre === "string" ? genre : undefined,
        lang: lang === "ko" ? "ko" : lang === "en" ? "en" : undefined,
        title: typeof title === "string" ? title : undefined,
      });

      const created = await suno("audio-create", sunoArgs);
      const clipIds = extractClipIds(created);
      if (!clipIds.length) {
        throw new Error(`Suno가 곡 ID를 돌려주지 않았습니다: ${JSON.stringify(created).slice(0, 200)}`);
      }
      draft.clip_ids = clipIds;
      saveDraft(draft);
      const songUrls = clipIds.map((id) => `https://suno.com/song/${id}`);
      appendSunoRlEpisode({ draft, clipIds, artifactRefs: songUrls, createOnly: download === false });

      return res.status(200).json({
        clipIds,
        songUrls,
        draftId: draft.draft_id,
        presetId: draft.preset_id,
        title: draft.title,
        style: draft.style_prompt,
        excludeStyles: draft.exclude_styles,
        lyrics: draft.lyrics,
        instrumental: Boolean(draft.spec?.instrumental),
        contrastScore: lint.contrast_score,
        appliedTechniques: draft.applied_techniques,
      });
    }

    // rawMode === true 일 때만 기존 단순 description 직통 호출
    const created = await suno("audio-create", {
      description: description.trim().slice(0, 3000),
      instrumental: instrumental === true,
      idempotency_key: randomUUID(),
    });
    const clipIds = extractClipIds(created);
    if (!clipIds.length) {
      throw new Error(`Suno가 곡 ID를 돌려주지 않았습니다: ${JSON.stringify(created).slice(0, 200)}`);
    }
    return res.status(200).json({ clipIds, songUrls: clipIds.map((id) => `https://suno.com/song/${id}`) });
  } catch (err: any) {
    console.error("[Generate/Music]", err);
    return res.status(502).json({ error: err?.message || String(err) });
  }
}
