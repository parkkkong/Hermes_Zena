import fs from "fs";
import path from "path";
import { ProjectCardStatus } from "@/types/workspace";

// ZenOS 3단 위성 위키 볼트의 프로젝트 대시보드 (session-handoff 스킬이 세션정리마다 갱신)
export const VAULT_DASHBOARD_PATH =
  "D:\\ZenOS\\Vaults\\Vault-Wiki-Private\\50. Projects\\dashboard.md";

export const FOLDERS_CONFIG_PATH = path.join(process.cwd(), "data", "project-folders.json");
export const DEFAULT_GITHUB_ROOT = "D:\\GitHub";

export type FoldersConfig = {
  agyExecutablePath?: string;
  githubRoot?: string;
  projects: Record<string, string>;
  dismissed: string[];
};

export type VaultRow = {
  id: string;
  stage: string;
  progress: number | null;
  blocker: string;
  updatedAt: string;
  status: ProjectCardStatus;
};

export function readFoldersConfig(): FoldersConfig {
  if (!fs.existsSync(FOLDERS_CONFIG_PATH)) {
    return { agyExecutablePath: "", githubRoot: DEFAULT_GITHUB_ROOT, projects: {}, dismissed: [] };
  }
  const raw = JSON.parse(fs.readFileSync(FOLDERS_CONFIG_PATH, "utf-8"));
  return {
    agyExecutablePath: raw.agyExecutablePath || "",
    githubRoot: raw.githubRoot || DEFAULT_GITHUB_ROOT,
    projects: raw.projects || {},
    dismissed: raw.dismissed || [],
  };
}

export function writeFoldersConfig(config: FoldersConfig) {
  fs.writeFileSync(FOLDERS_CONFIG_PATH, JSON.stringify(config, null, 2) + "\n", "utf-8");
}

function parseProgress(cell: string): number | null {
  const match = cell.trim().match(/(\d+)\s*%/);
  if (!match) return null;
  return Number(match[1]);
}

export function deriveStatus(progress: number | null): ProjectCardStatus {
  if (progress === null || progress <= 0) return "upcoming";
  if (progress >= 100) return "done";
  return "in_progress";
}

/** 볼트 dashboard.md의 표 하나를 행 배열로 파싱한다 */
export function parseDashboardTable(markdown: string): VaultRow[] {
  const lines = markdown.split("\n");
  const rows: VaultRow[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("|")) continue;
    if (trimmed.includes("---")) continue;

    const cells = trimmed
      .split("|")
      .slice(1, -1)
      .map((c) => c.trim());

    if (cells.length < 5) continue;
    const [id, stage, progressCell, blocker, updatedAt] = cells;
    if (id === "프로젝트" || !id) continue; // 헤더 행 제외

    const progress = parseProgress(progressCell);
    rows.push({ id, stage, progress, blocker, updatedAt, status: deriveStatus(progress) });
  }

  return rows;
}

/** 볼트 dashboard.md를 읽어 행 배열로 돌려준다. 파일이 없으면 빈 배열. */
export function readVaultRows(): VaultRow[] {
  if (!fs.existsSync(VAULT_DASHBOARD_PATH)) return [];
  return parseDashboardTable(fs.readFileSync(VAULT_DASHBOARD_PATH, "utf-8"));
}

/** githubRoot 바로 아래 폴더들을 스캔해 신규 폴더를 config.projects에 등록한다 (이미 있는 키는 건너뜀) */
export function scanAndRegisterGithubFolders(config: FoldersConfig): {
  changed: boolean;
  discoveredIds: string[];
} {
  const discoveredIds: string[] = [];
  if (!fs.existsSync(config.githubRoot!)) {
    return { changed: false, discoveredIds };
  }

  const entries = fs.readdirSync(config.githubRoot!, { withFileTypes: true });
  let changed = false;

  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
    discoveredIds.push(entry.name);
    if (!config.projects[entry.name]) {
      config.projects[entry.name] = path.join(config.githubRoot!, entry.name);
      changed = true;
    }
  }

  return { changed, discoveredIds };
}
