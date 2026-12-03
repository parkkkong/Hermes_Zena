import type { NextApiRequest, NextApiResponse } from "next";
import fs from "fs";
import path from "path";
import { Artifact, ArtifactCategory } from "@/types/workspace";
import { MEDIA_SOURCES, MediaSource, guessModelUsed, resolveSourceRoot, streamUrl } from "@/server/mediaSources";

const EXT_MAP: Record<string, { type: "video" | "image" | "audio"; category: ArtifactCategory }> = {
  ".mp4": { type: "video", category: "video" },
  ".webm": { type: "video", category: "video" },
  ".mov": { type: "video", category: "video" },
  ".png": { type: "image", category: "image" },
  ".jpg": { type: "image", category: "image" },
  ".jpeg": { type: "image", category: "image" },
  ".webp": { type: "image", category: "image" },
  ".wav": { type: "audio", category: "audio" },
  ".mp3": { type: "audio", category: "audio" },
  ".flac": { type: "audio", category: "audio" },
  ".ogg": { type: "audio", category: "audio" },
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function scanSource(source: MediaSource, rootDir: string): Artifact[] {
  const results: Artifact[] = [];
  for (const sub of ["video", "image", "audio"]) {
    const folderPath = path.join(rootDir, sub);
    if (!fs.existsSync(folderPath)) continue;

    for (const entry of fs.readdirSync(folderPath, { withFileTypes: true })) {
      if (!entry.isFile()) continue;
      const ext = path.extname(entry.name).toLowerCase();
      const mapping = EXT_MAP[ext];
      if (!mapping) continue;

      const fullPath = path.join(folderPath, entry.name);
      try {
        const stat = fs.statSync(fullPath);
        const relPath = `${sub}/${entry.name}`;
        const is5090 = source.id === "5090";
        results.push({
          // 5090은 기존 id 형식 유지 (Fast-Path 폴백 아티팩트와 id가 맞아야 중복이 안 생김)
          id: is5090 ? `media-${sub}-${entry.name}` : `media-${source.id}-${sub}-${entry.name}`,
          title: entry.name,
          type: mapping.type,
          category: mapping.category,
          language: ext.replace(".", ""),
          content: streamUrl(source.id, relPath),
          createdAt: stat.mtime.toISOString(),
          metadata: {
            filename: entry.name,
            size: formatBytes(stat.size),
            smbPath: fullPath,
            modelUsed: guessModelUsed(source.id, entry.name, mapping.type),
            renderNode: source.label,
            resolution: is5090
              ? mapping.type === "video" ? "1080p (25fps)" : mapping.type === "image" ? "2K / 1080p" : undefined
              : mapping.type === "image" ? "~1 MP" : undefined,
            mtimeMs: stat.mtimeMs,
          },
        });
      } catch {
        // Skip inaccessible file
      }
    }
  }
  return results;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const roots = await Promise.all(MEDIA_SOURCES.map(async (s) => ({ source: s, root: await resolveSourceRoot(s) })));
  const online = roots.filter((r): r is { source: MediaSource; root: string } => r.root !== null);

  if (online.length === 0) {
    return res.status(200).json({
      available: false,
      message: "ComfyUI output storage (Z:\\output, D:\\comfy3090\\output) is not mounted or offline.",
      artifacts: [],
    });
  }

  try {
    const results: Artifact[] = [];
    for (const { source, root } of online) {
      try {
        results.push(...scanSource(source, root));
      } catch (err) {
        console.warn(`[Artifacts/Media] ${source.label} scan failed:`, err);
      }
    }

    // Sort by mtime descending (most recent first), across all render nodes
    results.sort((a, b) => (b.metadata?.mtimeMs || 0) - (a.metadata?.mtimeMs || 0));

    return res.status(200).json({
      available: true,
      rootDir: online[0].root,
      sources: roots.map((r) => ({ id: r.source.id, label: r.source.label, rootDir: r.root, online: r.root !== null })),
      count: results.length,
      artifacts: results,
    });
  } catch (err: any) {
    console.error("[Artifacts/Media] Error scanning output directories:", err);
    return res.status(500).json({
      available: false,
      error: err.message,
      artifacts: [],
    });
  }
}
