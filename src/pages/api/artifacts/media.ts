import type { NextApiRequest, NextApiResponse } from "next";
import fs from "fs";
import path from "path";
import { Artifact, ArtifactCategory } from "@/types/workspace";

const OUTPUT_DIRS = [
  process.env.COMFY_OUTPUT_DIR || "Z:\\output",
  "\\\\192.168.0.26\\comfy\\output",
];

function getValidRootDir(): string | null {
  for (const dir of OUTPUT_DIRS) {
    try {
      if (fs.existsSync(dir)) {
        return dir;
      }
    } catch {
      // Ignore network path timeout/error
    }
  }
  return null;
}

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

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const rootDir = getValidRootDir();
  if (!rootDir) {
    return res.status(200).json({
      available: false,
      message: "ComfyUI output storage (Z:\\output) is not mounted or offline.",
      artifacts: [],
    });
  }

  try {
    const subfolders = ["video", "image", "audio"];
    const results: Artifact[] = [];

    for (const sub of subfolders) {
      const folderPath = path.join(rootDir, sub);
      if (!fs.existsSync(folderPath)) continue;

      const entries = fs.readdirSync(folderPath, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isFile()) continue;

        const ext = path.extname(entry.name).toLowerCase();
        const mapping = EXT_MAP[ext];
        if (!mapping) continue;

        const fullPath = path.join(folderPath, entry.name);
        try {
          const stat = fs.statSync(fullPath);
          const relPath = `${sub}/${entry.name}`;
          const isH3 = entry.name.toLowerCase().startsWith("h3");
          const modelUsed = isH3
            ? mapping.type === "video"
              ? "MiniMax-H3 FL2VA"
              : "MiniMax-H3 Image"
            : "ComfyUI Render";

          results.push({
            id: `media-${sub}-${entry.name}`,
            title: entry.name,
            type: mapping.type,
            category: mapping.category,
            language: ext.replace(".", ""),
            content: `/api/artifacts/stream?path=${encodeURIComponent(relPath)}`,
            createdAt: stat.mtime.toISOString(),
            metadata: {
              filename: entry.name,
              size: formatBytes(stat.size),
              smbPath: fullPath,
              modelUsed,
              resolution: mapping.type === "video" ? "1080p (25fps)" : mapping.type === "image" ? "2K / 1080p" : undefined,
              mtimeMs: stat.mtimeMs,
            },
          });
        } catch {
          // Skip inaccessible file
        }
      }
    }

    // Sort by mtime descending (most recent first)
    results.sort((a, b) => (b.metadata?.mtimeMs || 0) - (a.metadata?.mtimeMs || 0));

    return res.status(200).json({
      available: true,
      rootDir,
      count: results.length,
      artifacts: results,
    });
  } catch (err: any) {
    console.error("[Artifacts/Media] Error scanning output directory:", err);
    return res.status(500).json({
      available: false,
      error: err.message,
      artifacts: [],
    });
  }
}

