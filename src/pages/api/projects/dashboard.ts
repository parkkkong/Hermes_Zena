import type { NextApiRequest, NextApiResponse } from "next";
import fs from "fs";
import { ProjectCard } from "@/types/workspace";
import {
  readFoldersConfig,
  readVaultRows,
  scanAndRegisterGithubFolders,
  writeFoldersConfig,
  VAULT_DASHBOARD_PATH,
} from "@/server/projectDashboard";

const AUTO_STAGE_LABEL = "(자동 스캔 — 볼트에 아직 안 올라옴)";

function folderMtime(folderPath: string): string {
  try {
    return fs.statSync(folderPath).mtime.toISOString().slice(0, 10);
  } catch {
    return "-";
  }
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    res.setHeader("Allow", ["GET"]);
    return res.status(405).end(`Method ${req.method} Not Allowed`);
  }

  try {
    const config = readFoldersConfig();
    const { changed, discoveredIds } = scanAndRegisterGithubFolders(config);
    if (changed) {
      writeFoldersConfig(config);
    }

    const vaultWarning = fs.existsSync(VAULT_DASHBOARD_PATH)
      ? undefined
      : "볼트 dashboard.md를 찾을 수 없습니다. 자동 스캔한 폴더만 표시합니다.";
    const vaultRows = readVaultRows();
    const trackedMap = new Map(vaultRows.map((r) => [r.id, r]));

    const dismissedSet = new Set(config.dismissed);
    const cards: ProjectCard[] = [];
    const seen = new Set<string>();

    // 1) D:\GitHub에서 자동 스캔된 폴더들 (볼트 추적 정보가 있으면 덧씌운다)
    for (const id of discoveredIds) {
      if (dismissedSet.has(id) && !trackedMap.has(id)) continue; // 해제됐고 아직 볼트에 재추적 안 됨 → 숨김
      const tracked = trackedMap.get(id);
      cards.push(
        tracked
          ? { ...tracked, hasFolderPath: true }
          : {
              id,
              stage: AUTO_STAGE_LABEL,
              progress: null,
              blocker: "",
              updatedAt: folderMtime(config.projects[id]),
              status: "upcoming",
              hasFolderPath: true,
            }
      );
      seen.add(id);
    }

    // 2) D:\GitHub 밖인데 볼트에만 추적되는 프로젝트 (추적되는 한 해제 여부와 무관하게 항상 노출)
    for (const row of vaultRows) {
      if (seen.has(row.id)) continue;
      cards.push({ ...row, hasFolderPath: Boolean(config.projects[row.id]) });
      seen.add(row.id);
    }

    return res.status(200).json({ projects: cards, warning: vaultWarning });
  } catch (error: any) {
    console.error("[API projects/dashboard] error:", error);
    return res.status(500).json({ error: error.message || "Internal Server Error" });
  }
}
