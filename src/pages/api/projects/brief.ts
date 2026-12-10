import type { NextApiRequest, NextApiResponse } from "next";
import fs from "fs";
import path from "path";
import { ProjectCardStatus } from "@/types/workspace";
import { readFoldersConfig, readVaultRows } from "@/server/projectDashboard";

// session-handoff 스킬의 session.md 템플릿 헤딩과 반드시 일치해야 한다
// (templates/session.md 참조). 이 문구가 바뀌면 여기도 같이 바꿔야 한다.
const SECTION_HEADINGS = {
  goal: "## 1. 현재 목표 & 스프린트 범위",
  decisions: "## 2. 확정된 결정 사항",
  owner: "## 3. 담당 툴 & 다음 권장 툴",
  blockers: "## 4. 블로커 / 주의사항",
};

// 툴별 session.md 파일 + 그 안에서 "앞으로 할 일"에 해당하는 헤딩 (Step 2b와 동일 매핑)
const TOOL_NEXT_ACTION_HEADING: Record<string, { file: string; heading: string }> = {
  "claude-win": { file: "claude-win.session.md", heading: "## 다음 액션" },
  "claude-wsl": { file: "claude-wsl.session.md", heading: "## 후속 실행 단계" },
  agy: { file: "agy.session.md", heading: "## 핸드오프 포인트" },
};

/** headingLine부터 다음 "## " 헤딩(또는 파일 끝) 전까지의 본문을 추출한다 */
function extractSection(markdown: string, headingLine: string): string | null {
  const lines = markdown.split("\n");
  const startIdx = lines.findIndex((l) => l.trim().startsWith(headingLine));
  if (startIdx === -1) return null;

  const body: string[] = [];
  for (let i = startIdx + 1; i < lines.length; i++) {
    if (lines[i].trim().startsWith("## ")) break;
    body.push(lines[i]);
  }
  return body.join("\n").trim();
}

function extractOwnerToolId(section3: string | null): string | null {
  if (!section3) return null;
  const match = section3.match(/현재\/이전 담당 툴:\s*`?([a-z-]+)`?/);
  return match ? match[1] : null;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** "- 항목" 줄은 <li>로, 그 외 줄은 <p>로 바꾼 간단한 섹션 본문 렌더러 */
function renderSectionBody(text: string): string {
  if (!text || text.trim() === "기록 없음") {
    return `<p class="muted">기록 없음</p>`;
  }

  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const html: string[] = [];
  let listOpen = false;

  for (const line of lines) {
    const bulletMatch = line.match(/^[-*]\s+(.*)$/);
    if (bulletMatch) {
      if (!listOpen) {
        html.push("<ul>");
        listOpen = true;
      }
      html.push(`<li>${escapeHtml(bulletMatch[1])}</li>`);
    } else {
      if (listOpen) {
        html.push("</ul>");
        listOpen = false;
      }
      html.push(`<p>${escapeHtml(line)}</p>`);
    }
  }
  if (listOpen) html.push("</ul>");

  return html.join("\n");
}

const STATUS_META: Record<ProjectCardStatus, { label: string; color: string; bg: string }> = {
  in_progress: { label: "진행중", color: "#fbbf24", bg: "rgba(251,191,36,0.12)" },
  upcoming: { label: "예정", color: "#38bdf8", bg: "rgba(56,189,248,0.12)" },
  done: { label: "완료", color: "#34d399", bg: "rgba(52,211,153,0.12)" },
};

// 인라인 SVG — 외부 아이콘 라이브러리 없이 워크스페이스 사이드바와 같은 선 아이콘 스타일을 쓴다
const ICONS = {
  target: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/></svg>`,
  check: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>`,
  arrow: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="m13 5 7 7-7 7"/></svg>`,
  warn: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>`,
  clock: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>`,
};

function buildBriefHtml(opts: {
  projectId: string;
  status?: ProjectCardStatus;
  stage: string;
  progress: number | null;
  blockerSummary: string;
  updatedAt: string;
  goal: string;
  decisions: string;
  nextAction: string;
  blockers: string;
  note?: string;
}): string {
  const statusMeta = opts.status ? STATUS_META[opts.status] : null;

  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8" />
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 20px;
    background: #13131c;
    color: #e6e6ef;
    font-family: -apple-system, "Segoe UI", "Noto Sans KR", Pretendard, sans-serif;
  }
  .header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 14px;
  }
  .title { font-size: 19px; font-weight: 700; color: #ffffff; letter-spacing: -0.01em; }
  .subtitle { font-size: 11.5px; color: rgba(255,255,255,0.45); margin-top: 3px; display: flex; align-items: center; gap: 5px; }
  .pill {
    display: inline-flex; align-items: center; gap: 5px;
    padding: 4px 10px; border-radius: 999px;
    font-size: 11px; font-weight: 600; white-space: nowrap;
    border: 1px solid transparent;
  }
  .progress-track {
    height: 6px; border-radius: 999px; background: rgba(255,255,255,0.08);
    overflow: hidden; margin: 12px 0 18px;
  }
  .progress-fill {
    height: 100%; border-radius: 999px;
    background: linear-gradient(90deg, #ff5c8a, #856292);
  }
  .card {
    background: rgba(255,255,255,0.035);
    border: 1px solid rgba(255,255,255,0.08);
    border-radius: 14px;
    padding: 14px 16px;
    margin-bottom: 12px;
  }
  .card-head {
    display: flex; align-items: center; gap: 8px;
    font-size: 12.5px; font-weight: 700; margin-bottom: 8px;
  }
  .card-head.goal { color: #ff8fab; }
  .card-head.done { color: #34d399; }
  .card-head.next { color: #38bdf8; }
  .card-head.warn { color: #fbbf24; }
  p { font-size: 12.5px; line-height: 1.6; color: rgba(255,255,255,0.78); margin: 4px 0; }
  .muted { color: rgba(255,255,255,0.4); }
  ul { margin: 2px 0 2px 2px; padding-left: 18px; }
  li { font-size: 12.5px; line-height: 1.7; color: rgba(255,255,255,0.78); margin-bottom: 2px; }
  .note {
    font-size: 11.5px; color: rgba(255,255,255,0.45);
    border: 1px dashed rgba(255,255,255,0.15); border-radius: 10px;
    padding: 8px 10px; margin-top: 4px;
  }
</style>
</head>
<body>
  <div class="header">
    <div>
      <div class="title">${escapeHtml(opts.projectId)}</div>
      <div class="subtitle">${ICONS.clock}<span>최종 갱신 ${escapeHtml(opts.updatedAt)} · ${escapeHtml(opts.stage)}</span></div>
    </div>
    ${
      statusMeta
        ? `<span class="pill" style="color:${statusMeta.color};background:${statusMeta.bg};border-color:${statusMeta.color}33;">${statusMeta.label}</span>`
        : `<span class="pill" style="color:rgba(255,255,255,0.5);background:rgba(255,255,255,0.06);">볼트 미추적</span>`
    }
  </div>

  ${
    opts.progress !== null
      ? `<div class="progress-track"><div class="progress-fill" style="width:${opts.progress}%"></div></div>`
      : ""
  }

  <div class="card">
    <div class="card-head goal">${ICONS.target}목표 &amp; 범위</div>
    ${renderSectionBody(opts.goal)}
  </div>

  <div class="card">
    <div class="card-head done">${ICONS.check}지금까지 확정/완료된 것</div>
    ${renderSectionBody(opts.decisions)}
  </div>

  <div class="card">
    <div class="card-head next">${ICONS.arrow}앞으로 할 일</div>
    ${renderSectionBody(opts.nextAction)}
  </div>

  <div class="card">
    <div class="card-head warn">${ICONS.warn}블로커 / 주의사항</div>
    ${renderSectionBody(opts.blockers)}
  </div>

  ${opts.note ? `<div class="note">${escapeHtml(opts.note)}</div>` : ""}
</body>
</html>`;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    res.setHeader("Allow", ["GET"]);
    return res.status(405).end(`Method ${req.method} Not Allowed`);
  }

  const projectId = typeof req.query.projectId === "string" ? req.query.projectId : "";
  if (!projectId) {
    return res.status(400).json({ error: "projectId가 필요합니다." });
  }

  try {
    const config = readFoldersConfig();
    const folderPath = config.projects[projectId] || "";
    const vaultRow = readVaultRows().find((r) => r.id === projectId);

    const base = {
      projectId,
      status: vaultRow?.status,
      stage: vaultRow?.stage || "볼트 dashboard.md에 아직 추적되지 않음",
      progress: vaultRow?.progress ?? null,
      blockerSummary: vaultRow?.blocker || "",
      updatedAt: vaultRow?.updatedAt || "-",
    };

    if (!folderPath || !fs.existsSync(folderPath)) {
      const html = buildBriefHtml({
        ...base,
        goal: "기록 없음",
        decisions: "기록 없음",
        nextAction: "기록 없음",
        blockers: "기록 없음",
        note: "폴더 경로가 없거나 찾을 수 없어 session.md를 읽지 못했습니다.",
      });
      return res.status(200).json({ title: `${projectId} 브리핑`, html, type: "html" });
    }

    const sessionMdPath = path.join(folderPath, "session.md");
    if (!fs.existsSync(sessionMdPath)) {
      const html = buildBriefHtml({
        ...base,
        goal: "기록 없음",
        decisions: "기록 없음",
        nextAction: "기록 없음",
        blockers: "기록 없음",
        note: "이 프로젝트는 아직 session-handoff 스킬을 쓰지 않아 session.md가 없습니다.",
      });
      return res.status(200).json({ title: `${projectId} 브리핑`, html, type: "html" });
    }

    const sessionMd = fs.readFileSync(sessionMdPath, "utf-8");
    const goal = extractSection(sessionMd, SECTION_HEADINGS.goal) || "기록 없음";
    const decisions = extractSection(sessionMd, SECTION_HEADINGS.decisions) || "기록 없음";
    const blockers = extractSection(sessionMd, SECTION_HEADINGS.blockers) || "기록 없음";
    const ownerSection = extractSection(sessionMd, SECTION_HEADINGS.owner);
    const ownerToolId = extractOwnerToolId(ownerSection);

    let nextAction = "기록 없음";
    const toolDef = ownerToolId ? TOOL_NEXT_ACTION_HEADING[ownerToolId] : undefined;
    if (toolDef) {
      const toolFilePath = path.join(folderPath, toolDef.file);
      if (fs.existsSync(toolFilePath)) {
        const toolMd = fs.readFileSync(toolFilePath, "utf-8");
        nextAction = extractSection(toolMd, toolDef.heading) || "기록 없음";
      }
    }

    const html = buildBriefHtml({ ...base, goal, decisions, nextAction, blockers });
    return res.status(200).json({ title: `${projectId} 브리핑`, html, type: "html" });
  } catch (error: any) {
    console.error("[API projects/brief] error:", error);
    return res.status(500).json({ error: error.message || "Internal Server Error" });
  }
}
