import React from "react";

type Props = {
  content: string;
};

/** 인라인 마크다운(볼드, 이탤릭, 코드, 링크)을 React 노드로 변환 */
function renderInline(text: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  // 순서: 코드 -> 링크 -> 볼드 -> 이탤릭
  const tokenRe = /(`[^`]+`|\[[^\]]+\]\([^)]+\)|\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > last) {
      nodes.push(text.slice(last, match.index));
    }
    const tok = match[0];
    if (tok.startsWith("`")) {
      nodes.push(
        <code
          key={key++}
          className="px-[5px] py-[1px] mx-[1px] rounded-[4px] bg-[var(--dsh-surface-subtle)] border border-[var(--dsh-border-subtle)] font-mono text-[11.5px] text-sky-400"
        >
          {tok.slice(1, -1)}
        </code>
      );
    } else if (tok.startsWith("[")) {
      const m = tok.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (m) {
        nodes.push(
          <a
            key={key++}
            href={m[2]}
            target="_blank"
            rel="noreferrer"
            className="text-sky-400 underline underline-offset-2 hover:text-sky-300"
          >
            {m[1]}
          </a>
        );
      } else {
        nodes.push(tok);
      }
    } else if (tok.startsWith("**")) {
      nodes.push(
        <strong key={key++} className="font-bold text-[var(--dsh-text-primary)]">
          {tok.slice(2, -2)}
        </strong>
      );
    } else if (tok.startsWith("*")) {
      nodes.push(
        <em key={key++} className="italic text-[var(--dsh-text-secondary)]">
          {tok.slice(1, -1)}
        </em>
      );
    }
    last = match.index + tok.length;
  }

  if (last < text.length) {
    nodes.push(text.slice(last));
  }
  return nodes;
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((c) => c.trim());
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes("|") || !trimmed.includes("-")) return false;
  return /^[\s|:-]+$/.test(trimmed);
}

export const MarkdownViewer: React.FC<Props> = ({ content }) => {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let key = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // 1. Fenced code block
    if (trimmed.startsWith("```")) {
      const lang = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push(
        <div key={key++} className="my-[12px] rounded-[10px] overflow-hidden border border-[var(--dsh-border-subtle)] bg-[#0b1325]">
          {lang && (
            <div className="px-[12px] py-[4px] text-[10px] font-mono uppercase text-[var(--dsh-text-muted)] border-b border-[var(--dsh-border-subtle)] bg-[#111c33]">
              {lang}
            </div>
          )}
          <pre className="p-[12px] overflow-x-auto text-[12px] font-mono text-slate-200 leading-relaxed">
            <code>{codeLines.join("\n")}</code>
          </pre>
        </div>
      );
      continue;
    }

    // 2. Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push(<hr key={key++} className="my-[16px] border-[var(--dsh-border-subtle)]" />);
      i++;
      continue;
    }

    // 3. Headings
    const hMatch = trimmed.match(/^(#{1,4})\s+(.*)$/);
    if (hMatch) {
      const level = hMatch[1].length;
      const text = hMatch[2];
      const cls =
        level === 1
          ? "text-[20px] font-extrabold text-[var(--dsh-text-primary)] pb-[8px] mb-[12px] border-b border-[var(--dsh-border-subtle)]"
          : level === 2
          ? "text-[16px] font-bold text-[var(--dsh-text-primary)] mt-[20px] mb-[10px] flex items-center gap-[6px]"
          : level === 3
          ? "text-[14px] font-bold text-sky-300 mt-[14px] mb-[8px]"
          : "text-[13px] font-semibold text-[var(--dsh-text-secondary)] mt-[10px] mb-[6px]";
      blocks.push(
        <div key={key++} className={cls}>
          {renderInline(text)}
        </div>
      );
      i++;
      continue;
    }

    // 4. Image line ![alt](src)
    const imgMatch = trimmed.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
    if (imgMatch) {
      const alt = imgMatch[1];
      const src = imgMatch[2];
      // 웹 URL 또는 /api/artifacts/stream 경로면 직접 렌더링, 로컬 파일 경로면 안내 배지
      if (src.startsWith("http") || src.startsWith("/")) {
        blocks.push(
          <figure key={key++} className="my-[14px]">
            <img
              src={src}
              alt={alt}
              className="w-full rounded-[10px] border border-[var(--dsh-border-subtle)] shadow-lg"
            />
            {alt && <figcaption className="text-[11px] text-[var(--dsh-text-muted)] mt-[4px] text-center">{alt}</figcaption>}
          </figure>
        );
      } else {
        blocks.push(
          <div
            key={key++}
            className="my-[10px] px-[12px] py-[8px] rounded-[8px] bg-[var(--dsh-surface-subtle)] border border-[var(--dsh-border-subtle)] text-[11.5px] text-[var(--dsh-text-muted)]"
          >
            📊 첨부 차트: <span className="text-[var(--dsh-text-secondary)] font-medium">{alt || src}</span> (인터랙티브 인포그래픽 HTML에서 전체 차트를 볼 수 있습니다)
          </div>
        );
      }
      i++;
      continue;
    }

    // 5. GFM Table
    if (trimmed.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableRow(line);
      const sepCells = splitTableRow(lines[i + 1]);
      const aligns = sepCells.map((c) => {
        if (c.startsWith(":") && c.endsWith(":")) return "text-center";
        if (c.endsWith(":")) return "text-right";
        return "text-left";
      });
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes("|") && !lines[i].trim().startsWith("#")) {
        rows.push(splitTableRow(lines[i]));
        i++;
      }
      blocks.push(
        <div key={key++} className="my-[12px] overflow-x-auto rounded-[10px] border border-[var(--dsh-border-subtle)]">
          <table className="w-full border-collapse text-[12px]">
            <thead>
              <tr className="bg-[var(--dsh-surface-subtle)] border-b border-[var(--dsh-border-subtle)]">
                {headers.map((h, ci) => (
                  <th
                    key={ci}
                    className={`px-[10px] py-[7px] font-bold text-[var(--dsh-text-secondary)] whitespace-nowrap ${aligns[ci] || "text-left"}`}
                  >
                    {renderInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, ri) => (
                <tr key={ri} className="border-b border-[var(--dsh-border-subtle)] last:border-b-0 hover:bg-[var(--dsh-surface-hover)]">
                  {headers.map((_, ci) => (
                    <td
                      key={ci}
                      className={`px-[10px] py-[6px] text-[var(--dsh-text-primary)] whitespace-nowrap ${aligns[ci] || "text-left"}`}
                    >
                      {renderInline(row[ci] ?? "")}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // 6. Blockquote / GitHub Alert
    if (trimmed.startsWith(">")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i++;
      }
      const first = quoteLines[0] || "";
      const alertMatch = first.match(/^\[!(WARNING|IMPORTANT|TIP|NOTE|CAUTION)\]/i);
      const alertType = alertMatch ? alertMatch[1].toUpperCase() : null;
      const bodyLines = alertMatch ? quoteLines.slice(1) : quoteLines;
      const styleMap: Record<string, string> = {
        WARNING: "border-l-amber-400 bg-amber-500/10 text-amber-100",
        CAUTION: "border-l-rose-400 bg-rose-500/10 text-rose-100",
        IMPORTANT: "border-l-violet-400 bg-violet-500/10 text-violet-100",
        TIP: "border-l-emerald-400 bg-emerald-500/10 text-emerald-100",
        NOTE: "border-l-sky-400 bg-sky-500/10 text-sky-100",
      };
      const cls = alertType
        ? styleMap[alertType]
        : "border-l-sky-400/60 bg-[var(--dsh-surface-subtle)] text-[var(--dsh-text-secondary)]";
      blocks.push(
        <blockquote key={key++} className={`my-[12px] pl-[12px] pr-[12px] py-[10px] border-l-[3px] rounded-r-[8px] text-[12.5px] leading-relaxed ${cls}`}>
          {alertType && <div className="text-[11px] font-extrabold tracking-wider uppercase mb-[4px] opacity-90">{alertType}</div>}
          {bodyLines.map((bl, bi) => (
            <p key={bi} className={bi > 0 ? "mt-[4px]" : ""}>
              {renderInline(bl)}
            </p>
          ))}
        </blockquote>
      );
      continue;
    }

    // 7. Unordered / Ordered list
    if (/^([-*+]|\d+\.)\s+/.test(trimmed)) {
      const isOrdered = /^\d+\.\s+/.test(trimmed);
      const items: string[] = [];
      while (i < lines.length && /^([-*+]|\d+\.)\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^([-*+]|\d+\.)\s+/, ""));
        i++;
      }
      const ListTag = isOrdered ? "ol" : "ul";
      blocks.push(
        <ListTag
          key={key++}
          className={`my-[8px] pl-[20px] space-y-[5px] text-[13px] text-[var(--dsh-text-primary)] ${
            isOrdered ? "list-decimal" : "list-disc"
          }`}
        >
          {items.map((it, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInline(it)}
            </li>
          ))}
        </ListTag>
      );
      continue;
    }

    // 8. Paragraph
    const pLines: string[] = [trimmed];
    i++;
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,4}\s|```|>|[-*+]\s|\d+\.\s|!\[|---|\*\*\*)/.test(lines[i].trim()) &&
      !(lines[i].trim().includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
    ) {
      pLines.push(lines[i].trim());
      i++;
    }
    blocks.push(
      <p key={key++} className="my-[8px] text-[13px] leading-relaxed text-[var(--dsh-text-primary)]">
        {renderInline(pLines.join(" "))}
      </p>
    );
  }

  return (
    <div className="w-full h-full overflow-y-auto px-[20px] py-[16px] select-text">
      <div className="max-w-[860px] mx-auto">{blocks}</div>
    </div>
  );
};
