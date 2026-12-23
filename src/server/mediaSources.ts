import fs from "fs";
import path from "path";

/**
 * ComfyUI 렌더 노드별 출력 저장소.
 * - 5090: B-Node 렌더팜 (Z:\output SMB)
 * - 3090: A-Node 로컬 RTX 3090 Ti (zenos_b_setting/anode_comfy, D:\Artifact\3090)
 * - suno: Suno 곡 (D:\Artifact\suno, 하위 폴더 없이 저장)
 * 첫 번째(5090)가 기본값이라 src 파라미터 없는 기존 /api/artifacts/stream URL도 그대로 동작한다.
 */
export type MediaSource = {
  id: "5090" | "3090" | "suno" | "investment" | "blender";
  label: string;
  dirs: string[];
  /** 목록에서 훑을 하위 폴더. ""는 루트 자체. 생략하면 video/image/audio */
  subdirs?: string[];
};

export const MEDIA_SOURCES: MediaSource[] = [
  {
    id: "5090",
    label: "RTX 5090",
    dirs: [
      process.env.COMFY_OUTPUT_DIR || "Z:\\comfyui\\output",
      "Z:\\output",
      "\\\\zenos-b\\comfy\\output",
    ],
  },
  {
    id: "3090",
    label: "RTX 3090 Ti",
    dirs: [process.env.COMFY3090_OUTPUT_DIR || "D:\\Artifact\\3090"],
  },
  {
    id: "blender",
    label: "RTX 5090 · Blender",
    dirs: [process.env.BLENDER_OUTPUT_DIR || "D:\\Artifact\\blender"],
    subdirs: ["renders", "exports", ""],
  },
  {
    id: "suno",
    label: "Suno",
    dirs: [process.env.SUNO_OUTPUT_DIR || "D:\\Artifact\\suno"],
    subdirs: ["", "clinic_bgm"],
  },
  {
    id: "investment",
    label: "투자",
    dirs: [
      process.env.INVESTMENT_ARCHIVE_DIR || "Z:\\Investment",
      "\\\\zenos-b\\archive\\Investment",
      "D:\\GitHub\\TradingDataServer\\reports",
    ],
    subdirs: ["sqx", "economy", "equity", "futures", ""],
  },
];

export function getMediaSource(id?: string | string[]): MediaSource | null {
  const key = Array.isArray(id) ? id[0] : id;
  if (!key) return MEDIA_SOURCES[0];
  return MEDIA_SOURCES.find((s) => s.id === key) || null;
}

const CHECK_INTERVAL_MS = 20000; // 20초 동안 확인 결과 캐시 재사용
const rootCache = new Map<string, { dir: string | null; at: number }>();

function checkDirAccessible(dirPath: string, timeoutMs = 300): Promise<boolean> {
  return new Promise((resolve) => {
    let finished = false;
    const done = (ok: boolean) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      resolve(ok);
    };
    const timer = setTimeout(() => done(false), timeoutMs);
    fs.promises.access(dirPath, fs.constants.R_OK).then(() => done(true)).catch(() => done(false));
  });
}

/** 접근 가능한 첫 출력 디렉터리 (SMB 오프라인 시 0ms 블로킹을 피하려고 결과를 20초 캐시). */
export async function resolveSourceRoot(source: MediaSource): Promise<string | null> {
  const cached = rootCache.get(source.id);
  if (cached && Date.now() - cached.at < CHECK_INTERVAL_MS) return cached.dir;

  let found: string | null = null;
  for (const dir of source.dirs) {
    if (await checkDirAccessible(dir, 300)) {
      found = dir;
      break;
    }
  }
  rootCache.set(source.id, { dir: found, at: Date.now() });
  return found;
}

/** 파일명 접두사로 생성 모델 라벨 추정. */
export function guessModelUsed(sourceId: MediaSource["id"], filename: string, type: string, subdir?: string): string {
  const n = filename.toLowerCase();
  if (sourceId === "suno") return "Suno";
  if (sourceId === "blender") return "Blender 4.5.9 (5090 OptiX)";
  if (sourceId === "investment") {
    if (n.includes("qfn_livesidecar_dualbook")) {
      const m = filename.match(/^(\d{4})(\d{2})(\d{2})_/);
      return m ? `NSS 장마감 · ${m[1]}-${m[2]}-${m[3]}` : "NSS 장마감 보고서";
    }
    if (n.includes("qfn5090_overnight_alpha_top3")) {
      const m = filename.match(/^(\d{4})(\d{2})(\d{2})_/);
      return m ? `NSS 아침 · ${m[1]}-${m[2]}-${m[3]}` : "NSS 아침 보고서";
    }
    if (n.includes("sqx_kp200_futures_premarket")) {
      const m = filename.match(/^(\d{4})(\d{2})(\d{2})_/);
      return m ? `NSS 선물 장전 · ${m[1]}-${m[2]}-${m[3]}` : "NSS 선물 장전 보고서";
    }
    if (n.includes("sqx_kp200_futures_eod")) {
      const m = filename.match(/^(\d{4})(\d{2})(\d{2})_/);
      return m ? `NSS 선물 장마감 · ${m[1]}-${m[2]}-${m[3]}` : "NSS 선물 장마감 보고서";
    }
    if (subdir === "futures") return "투자 · 코스피200 선물";
    if (subdir === "sqx") return "투자 · SQX 퀀트";
    if (subdir === "economy") return "투자 · 경제/매크로";
    if (subdir === "equity") return "투자 · 상장사 리포트";
    return "투자 리포트";
  }
  if (sourceId === "3090") {
    if (n.startsWith("klein4b_edit")) return "FLUX.2 klein 4B Edit (3090 Ti)";
    if (n.startsWith("klein4b")) return "FLUX.2 klein 4B (3090 Ti)";
    if (n.startsWith("flux1dev")) return "FLUX.1 dev fp8 (3090 Ti)";
    if (n.startsWith("sdxl")) return "SDXL 1.0 (3090 Ti)";
    return "ComfyUI Render (3090 Ti)";
  }
  if (n.startsWith("h3")) return type === "video" ? "MiniMax-H3 FL2VA" : "MiniMax-H3 Image";
  return "ComfyUI Render";
}

export function streamUrl(sourceId: MediaSource["id"], relPath: string): string {
  const base = `/api/artifacts/stream?path=${encodeURIComponent(relPath)}`;
  return sourceId === MEDIA_SOURCES[0].id ? base : `${base}&src=${sourceId}`;
}

export function safeJoin(root: string, relPath: string): string | null {
  const target = path.resolve(root, relPath);
  const normalizedRoot = path.resolve(root);
  return target === normalizedRoot || target.startsWith(normalizedRoot + path.sep) ? target : null;
}
