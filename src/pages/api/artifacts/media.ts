import type { NextApiRequest, NextApiResponse } from "next";
import fs from "fs";
import path from "path";
import { Artifact, ArtifactCategory } from "@/types/workspace";
import { MEDIA_SOURCES, MediaSource, guessModelUsed, resolveSourceRoot, streamUrl } from "@/server/mediaSources";

const EXT_MAP: Record<string, { type: "video" | "image" | "audio" | "html" | "markdown" | "model3d"; category: ArtifactCategory }> = {
  ".mp4": { type: "video", category: "video" },
  ".webm": { type: "video", category: "video" },
  ".mov": { type: "video", category: "video" },
  ".png": { type: "image", category: "image" },
  ".jpg": { type: "image", category: "image" },
  ".jpeg": { type: "image", category: "image" },
  ".webp": { type: "image", category: "image" },
  ".svg": { type: "image", category: "image" },
  ".wav": { type: "audio", category: "audio" },
  ".mp3": { type: "audio", category: "audio" },
  ".flac": { type: "audio", category: "audio" },
  ".ogg": { type: "audio", category: "audio" },
  ".html": { type: "html", category: "code" },
  ".htm": { type: "html", category: "code" },
  ".md": { type: "markdown", category: "code" },
  ".glb": { type: "model3d", category: "model3d" },
  ".gltf": { type: "model3d", category: "model3d" },
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

type FileInfo = { size: number; mtime: Date; mtimeMs: number; checkedAt: number };

// SMB에서는 파일마다 stat이 약 10ms라, 확인한 정보는 기억해 둔다.
// 갓 만든 파일은 아직 쓰는 중일 수 있어 매번 확인하고, 같은 이름 덮어쓰기에 대비해 일정 시간 뒤 다시 확인한다.
const SETTLED_AFTER_MS = 5 * 60 * 1000;
const RECHECK_AFTER_MS = 10 * 60 * 1000;
const infoCache = new Map<string, FileInfo>();

async function getFileInfo(fullPath: string, forceRefresh = false): Promise<FileInfo> {
  const now = Date.now();
  const ext = path.extname(fullPath).toLowerCase();
  const isMutableDoc = ext === ".html" || ext === ".htm" || ext === ".md";
  const cached = infoCache.get(fullPath);
  if (!isMutableDoc && !forceRefresh && cached && now - cached.checkedAt < RECHECK_AFTER_MS) {
    return cached;
  }

  const { size, mtime, mtimeMs } = await fs.promises.stat(fullPath);
  const info = { size, mtime, mtimeMs, checkedAt: now };
  if (!isMutableDoc && now - mtimeMs > SETTLED_AFTER_MS) infoCache.set(fullPath, info);
  else infoCache.delete(fullPath);
  return info;
}

// 비동기로 읽어야 한다. SMB(Z:) 파일이 많으면 수 초가 걸리는데, 동기 호출은 그동안 채팅 프록시까지 멈춘다.
async function scanSource(source: MediaSource, rootDir: string, forceRefresh = false): Promise<Artifact[]> {
  const results: Artifact[] = [];
  for (const sub of source.subdirs ?? ["video", "image", "audio"]) {
    const folderPath = path.join(rootDir, sub);
    let entries: fs.Dirent[];
    try {
      entries = await fs.promises.readdir(folderPath, { withFileTypes: true });
    } catch (err: any) {
      if (err?.code === "ENOENT") continue;
      throw err;
    }

    // 한 번에 하나씩 확인한다: Node 파일 I/O 스레드(기본 4개)를 SMB 대기로 다 쓰지 않는다.
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const ext = path.extname(entry.name).toLowerCase();
      const mapping = EXT_MAP[ext];
      if (!mapping) continue;

      const fullPath = path.join(folderPath, entry.name);
      try {
        const stat = await getFileInfo(fullPath, forceRefresh);
        const relPath = sub ? `${sub}/${entry.name}` : entry.name;
        const is5090 = source.id === "5090";
        results.push({
          // 5090은 기존 id 형식 유지 (Fast-Path 폴백 아티팩트와 id가 맞아야 중복이 안 생김)
          id: is5090 ? `media-${sub}-${entry.name}` : `media-${source.id}-${sub}-${entry.name}`,
          title: entry.name.includes("QFN_LiveSidecar_DualBook")
            ? (mapping.type === "html" ? "NSS 장마감 보고서" : "NSS 장마감 보고서 (MD)")
            : entry.name.includes("QFN5090_Overnight_Alpha_Top3")
              ? (mapping.type === "html" ? "NSS 아침 보고서" : "NSS 아침 보고서 (MD)")
              : entry.name.includes("SQX_KP200_Futures_PreMarket")
                ? (mapping.type === "html" ? "NSS 선물 장전 보고서" : "NSS 선물 장전 보고서 (MD)")
                : entry.name.includes("SQX_KP200_Futures_EOD")
                  ? (mapping.type === "html" ? "NSS 선물 장마감 보고서" : "NSS 선물 장마감 보고서 (MD)")
                  : entry.name,
          type: mapping.type,
          category: mapping.category,
          language: ext.replace(".", ""),
          content:
            mapping.type === "html" || mapping.type === "markdown" || mapping.type === "model3d"
              ? `${streamUrl(source.id, relPath)}&v=${Math.floor(stat.mtimeMs)}`
              : streamUrl(source.id, relPath),
          createdAt: stat.mtime.toISOString(),
          metadata: {
            filename: entry.name,
            size: formatBytes(stat.size),
            smbPath: fullPath,
            modelUsed: guessModelUsed(source.id, entry.name, mapping.type, sub),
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

type OnlineSource = { source: MediaSource; root: string };

// 진행 중인 스캔. 겹친 요청은 결과를 함께 쓴다. 끝나면 버리므로 새 파일은 다음 요청에 바로 보인다.
let pendingScan: Promise<Artifact[]> | null = null;

async function scanAll(online: OnlineSource[], forceRefresh = false): Promise<Artifact[]> {
  const results: Artifact[] = [];
  for (const { source, root } of online) {
    try {
      results.push(...(await scanSource(source, root, forceRefresh)));
    } catch (err) {
      console.warn(`[Artifacts/Media] ${source.label} scan failed:`, err);
    }
  }
  // Sort by mtime descending (most recent first), across all render nodes
  return results.sort((a, b) => (b.metadata?.mtimeMs || 0) - (a.metadata?.mtimeMs || 0));
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  res.setHeader("Cache-Control", "no-store, max-age=0");
  const forceRefresh = req.query.refresh === "1" || req.query.refresh === "true";

  const roots = await Promise.all(MEDIA_SOURCES.map(async (s) => ({ source: s, root: await resolveSourceRoot(s) })));
  const online = roots.filter((r): r is { source: MediaSource; root: string } => r.root !== null);

  if (online.length === 0) {
    return res.status(200).json({
      available: false,
      message: "ComfyUI output storage (Z:\\output, D:\\Artifact\\3090) is not mounted or offline.",
      artifacts: [],
    });
  }

  try {
    if (forceRefresh) {
      pendingScan = null;
    }
    pendingScan ??= scanAll(online, false).finally(() => {
      pendingScan = null;
    });
    const results = await pendingScan;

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
