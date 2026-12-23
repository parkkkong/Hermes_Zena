import type { NextApiRequest, NextApiResponse } from "next";
import fs from "fs";
import path from "path";
import { getMediaSource, resolveSourceRoot, safeJoin } from "@/server/mediaSources";

const MIME_MAP: Record<string, string> = {
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".wav": "audio/wav",
  ".mp3": "audio/mpeg",
  ".flac": "audio/flac",
  ".ogg": "audio/ogg",
  ".svg": "image/svg+xml",
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".glb": "model/gltf-binary",
  ".gltf": "model/gltf+json",
};

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const relPath = req.query.path as string;
  if (!relPath) {
    return res.status(400).json({ error: "Missing required query parameter: path" });
  }

  // src 없으면 5090 (기존 URL 호환), src=3090이면 A-Node 로컬 출력
  const source = getMediaSource(req.query.src);
  if (!source) {
    return res.status(400).json({ error: `Unknown media source: ${req.query.src}` });
  }

  const rootDir = await resolveSourceRoot(source);
  if (!rootDir) {
    return res.status(503).json({ error: `ComfyUI storage for ${source.label} is not available` });
  }

  // Prevent path traversal
  const resolvedTarget = safeJoin(rootDir, relPath);
  if (!resolvedTarget) {
    return res.status(403).json({ error: "Access denied: Invalid path" });
  }

  if (!fs.existsSync(resolvedTarget)) {
    return res.status(404).json({ error: "File not found" });
  }

  let stat: fs.Stats;
  try {
    stat = fs.statSync(resolvedTarget);
  } catch (err: any) {
    return res.status(500).json({ error: `Cannot read file: ${err.message}` });
  }

  const fileSize = stat.size;
  const ext = path.extname(resolvedTarget).toLowerCase();
  const contentType = MIME_MAP[ext] || "application/octet-stream";

  const range = req.headers.range;

  if (range) {
    // 206 Partial Content (Video/Audio streaming & seeking)
    const parts = range.replace(/bytes=/, "").split("-");
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;

    if (start >= fileSize || end >= fileSize || start > end) {
      res.setHeader("Content-Range", `bytes */${fileSize}`);
      return res.status(416).end();
    }

    const chunksize = end - start + 1;
    const fileStream = fs.createReadStream(resolvedTarget, { start, end });

    res.writeHead(206, {
      "Content-Range": `bytes ${start}-${end}/${fileSize}`,
      "Accept-Ranges": "bytes",
      "Content-Length": chunksize,
      "Content-Type": contentType,
      "Cache-Control": "public, max-age=3600",
    });

    fileStream.pipe(res);
  } else {
    // 200 OK (Full content)
    const cacheCtrl = ext === ".html" || ext === ".htm" || ext === ".md"
      ? "no-store, max-age=0"
      : "public, max-age=3600";
    res.writeHead(200, {
      "Content-Length": fileSize,
      "Content-Type": contentType,
      "Accept-Ranges": "bytes",
      "Cache-Control": cacheCtrl,
    });

    const fileStream = fs.createReadStream(resolvedTarget);
    fileStream.pipe(res);
  }
}

