import type { NextApiRequest, NextApiResponse } from "next";
import { randomUUID } from "crypto";
import fs from "fs";
import path from "path";
import { MV_PIPELINE_MODEL, callHermesJsonOrText, extractJsonObject } from "@/server/metaWorkflowRunner";
import { callSunoTool, deepFind, extractClipIds, isSunoClipId, readStatus } from "@/server/sunoRelay";
import { MEDIA_SOURCES, streamUrl } from "@/server/mediaSources";

// 미디어 직통 생성 모드의 음악 → Suno MCP.
// POST {description, instrumental} : 곡 생성 요청 (크레딧 소모) → {clipIds}
// POST {clipId}                    : 완성 확인, 완성됐으면 mp3를 저장 → {status: "pending"} | {status: "done", ...}

const API_KEY = process.env.API_SERVER_KEY || "zena-local-api-key-2026";
const RELAY_TIMEOUT_MS = 240000;

const suno = (tool: string, args: Record<string, unknown>) =>
  callSunoTool(
    (messages, maxTokens) =>
      callHermesJsonOrText({
        model: MV_PIPELINE_MODEL,
        messages,
        apiKey: API_KEY,
        timeoutMs: RELAY_TIMEOUT_MS,
        maxTokens,
        temperature: 0,
      }),
    (raw) => extractJsonObject<Record<string, any>>(raw),
    tool,
    args
  );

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

  const { description, instrumental, clipId } = req.body || {};
  try {
    if (clipId !== undefined) {
      if (!isSunoClipId(clipId)) return res.status(400).json({ error: "잘못된 clipId" });
      const waited = await suno("audio-wait", { id: clipId, until: "complete" });
      const status = readStatus(waited);
      if (status === "error" || status === "failed") {
        return res.status(502).json({ error: "Suno가 곡 생성에 실패했다고 알려왔습니다." });
      }
      if (status !== "complete") return res.status(200).json({ status: "pending" });

      const title = String(deepFind(waited, ["title"]) || "song");
      const saved = await saveTrack(clipId, title);
      if (!saved) return res.status(200).json({ status: "pending" });
      const duration = Number(deepFind(waited, ["duration", "duration_s"])) || undefined;
      return res.status(200).json({ status: "done", title, durationSec: duration, ...saved });
    }

    if (typeof description !== "string" || !description.trim()) {
      return res.status(400).json({ error: "음악 설명이 비어 있습니다." });
    }
    // 재시도하지 않는다: 결과가 불명확할 때 다시 만들면 크레딧이 두 번 나간다.
    const created = await suno("audio-create", {
      description: description.trim().slice(0, 3000),
      instrumental: instrumental === true,
      idempotency_key: randomUUID(),
    });
    const clipIds = extractClipIds(created);
    if (!clipIds.length) {
      throw new Error(`Suno가 곡 ID를 돌려주지 않았습니다: ${JSON.stringify(created).slice(0, 200)}`);
    }
    return res.status(200).json({ clipIds });
  } catch (err: any) {
    console.error("[Generate/Music]", err);
    return res.status(502).json({ error: err?.message || String(err) });
  }
}
