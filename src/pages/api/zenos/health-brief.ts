import type { NextApiRequest, NextApiResponse } from "next";
import { ZenosNode } from "@/types/workspace";
import { readZenosNodes } from "@/server/zenosRegistry";

function escapeHtml(text: unknown): string {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** ISO 타임스탬프를 "MM-DD HH:mm"으로 줄여 보여준다. 못 읽으면 원문 그대로. */
function formatCheckedAt(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value || "-";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(
    date.getMinutes()
  )}`;
}

function renderCard(node: ZenosNode): string {
  const health = node.health || ({} as ZenosNode["health"]);
  const isHealthy = health.status === "healthy";
  return `
    <div class="node">
      <div class="node-head">
        <span class="node-id">${escapeHtml(node.node_id)}</span>
        <span class="code ${isHealthy ? "ok" : "bad"}">${escapeHtml(
    health.status_code ?? "-"
  )}</span>
      </div>
      <div class="node-sub">${escapeHtml(node.model_id)} · ${escapeHtml(node.role)}</div>
      <div class="node-meta">
        <span>${escapeHtml(health.latency_ms ?? "-")}ms</span>
        <span>·</span>
        <span>${escapeHtml(formatCheckedAt(health.checked_at))}</span>
      </div>
      <div class="node-url">${escapeHtml(node.url)}</div>
    </div>`;
}

function renderColumn(label: string, tone: "ok" | "bad", nodes: ZenosNode[]): string {
  return `
    <div class="col">
      <div class="col-head">
        <span class="dot ${tone}"></span>
        <span class="col-label">${label}</span>
        <span class="col-count">${nodes.length}</span>
      </div>
      ${
        nodes.length === 0
          ? `<div class="empty">등록된 노드가 없습니다</div>`
          : nodes.map(renderCard).join("")
      }
    </div>`;
}

function renderHtml(nodes: ZenosNode[], warning?: string): string {
  const healthy = nodes.filter((n) => n.health?.status === "healthy");
  const unhealthy = nodes.filter((n) => n.health?.status !== "healthy");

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
  .header { margin-bottom: 16px; }
  .title { font-size: 19px; font-weight: 700; color: #ffffff; letter-spacing: -0.01em; }
  .subtitle { font-size: 11.5px; color: rgba(255,255,255,0.45); margin-top: 3px; }
  .warn {
    font-size: 11.5px; color: rgba(255,255,255,0.55);
    border: 1px dashed rgba(255,255,255,0.18); border-radius: 10px;
    padding: 9px 11px; margin-bottom: 16px; line-height: 1.6;
  }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
  @media (max-width: 620px) { .grid { grid-template-columns: 1fr; } }
  .col-head { display: flex; align-items: center; gap: 7px; margin-bottom: 9px; }
  .dot { width: 7px; height: 7px; border-radius: 999px; }
  .dot.ok { background: #34d399; }
  .dot.bad { background: #fb7185; }
  .col-label { font-size: 12.5px; font-weight: 700; color: rgba(255,255,255,0.82); }
  .col-count {
    font-family: ui-monospace, Menlo, Consolas, monospace;
    font-size: 10.5px; color: rgba(255,255,255,0.4);
  }
  .node {
    background: rgba(255,255,255,0.035);
    border: 1px solid rgba(255,255,255,0.08);
    border-radius: 14px;
    padding: 12px 14px;
    margin-bottom: 10px;
  }
  .node-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .node-id { font-size: 13.5px; font-weight: 700; color: #ffffff; }
  .code {
    font-family: ui-monospace, Menlo, Consolas, monospace;
    font-size: 10.5px; font-weight: 600;
    padding: 2px 7px; border-radius: 999px;
    background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.1);
  }
  .code.ok { color: #34d399; border-color: rgba(52,211,153,0.3); }
  .code.bad { color: #fb7185; border-color: rgba(251,113,133,0.3); }
  .node-sub { font-size: 12px; color: rgba(255,255,255,0.72); margin-top: 6px; }
  .node-meta {
    display: flex; align-items: center; gap: 5px; flex-wrap: wrap;
    font-family: ui-monospace, Menlo, Consolas, monospace;
    font-size: 10.5px; color: rgba(255,255,255,0.42); margin-top: 6px;
  }
  .node-url {
    font-family: ui-monospace, Menlo, Consolas, monospace;
    font-size: 10px; color: rgba(255,255,255,0.32);
    margin-top: 6px; word-break: break-all;
  }
  .empty {
    font-size: 11.5px; color: rgba(255,255,255,0.38);
    border: 1px dashed rgba(255,255,255,0.12); border-radius: 12px;
    padding: 14px; text-align: center;
  }
</style>
</head>
<body>
  <div class="header">
    <div class="title">MCP 노드 상태</div>
    <div class="subtitle">zenos-self-ops-mcp registry.json 기준 · 전체 ${nodes.length}개</div>
  </div>

  ${warning ? `<div class="warn">${escapeHtml(warning)}</div>` : ""}

  <div class="grid">
    ${renderColumn("정상", "ok", healthy)}
    ${renderColumn("비정상", "bad", unhealthy)}
  </div>
</body>
</html>`;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    res.setHeader("Allow", ["GET"]);
    return res.status(405).end(`Method ${req.method} Not Allowed`);
  }

  const { nodes, warning } = readZenosNodes();
  return res.status(200).json({
    title: "MCP 노드 상태",
    html: renderHtml(nodes, warning),
    type: "html",
  });
}
