import React, { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { Artifact } from "@/types/workspace";
import { MarkdownViewer } from "./MarkdownViewer";

const Model3DViewer = dynamic(
  () => import("./Model3DViewer").then((m) => m.Model3DViewer),
  { ssr: false }
);

type Props = {
  artifact: Artifact | null;
  onClose: () => void;
  width?: number;
  isFullWidth?: boolean;
};

export const ArtifactCanvas = ({ artifact, onClose, width = 560, isFullWidth = false }: Props) => {
  const [copied, setCopied] = useState(false);
  const [folderOpening, setFolderOpening] = useState(false);
  const [activeView, setActiveView] = useState<"code" | "preview">("code");
  const [loadedText, setLoadedText] = useState<string | null>(null);

  const isStreamUrl = Boolean(artifact?.content?.startsWith("/api/artifacts/stream"));

  // html / markdown 아티팩트는 꾸며진 결과를 바로 보여주는 게 목적이라 미리보기 탭으로 연다
  useEffect(() => {
    if (artifact?.type === "html" || artifact?.type === "markdown") {
      setActiveView("preview");
    } else if (artifact) {
      setActiveView("code");
    }
  }, [artifact?.id, artifact?.type]);

  // 파일 스트리밍으로 불러오는 문서(markdown/html code view)는 텍스트를 fetch해 표시
  useEffect(() => {
    if (!artifact || !isStreamUrl) {
      setLoadedText(null);
      return;
    }
    if (artifact.type !== "markdown" && artifact.type !== "html" && artifact.type !== "code") {
      setLoadedText(null);
      return;
    }
    let cancelled = false;
    setLoadedText("불러오는 중...");
    fetch(artifact.content, { cache: "no-store" })
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((txt) => {
        if (!cancelled) setLoadedText(txt);
      })
      .catch((err) => {
        if (!cancelled) setLoadedText(`파일 로드 실패: ${err.message}`);
      });
    return () => {
      cancelled = true;
    };
  }, [artifact?.id, artifact?.content, artifact?.type, isStreamUrl]);

  if (!artifact) return null;

  const isVideo = artifact.type === "video" || artifact.category === "video";
  const isAudio = artifact.type === "audio" || artifact.category === "audio";
  const isImage = artifact.type === "image" || artifact.category === "image";
  const isModel3D = artifact.type === "model3d" || artifact.category === "model3d";
  const isMedia = isVideo || isAudio || isImage || isModel3D;
  const displayText = isStreamUrl && loadedText !== null ? loadedText : artifact.content;

  const handleCopy = () => {
    navigator.clipboard.writeText(displayText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = () => {
    if (isMedia || isStreamUrl) {
      const a = document.createElement("a");
      a.href = artifact.content;
      a.download = artifact.metadata?.filename || artifact.title;
      a.click();
      return;
    }

    const blob = new Blob([artifact.content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = artifact.metadata?.filename || `${artifact.title}.${artifact.language || "txt"}`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleOpenFolder = async () => {
    if (!artifact.metadata?.smbPath) return;
    setFolderOpening(true);
    try {
      await fetch("/api/artifacts/open-folder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ smbPath: artifact.metadata.smbPath }),
      });
    } catch (e) {
      console.error("폴더 열기 실패:", e);
    } finally {
      setTimeout(() => setFolderOpening(false), 1500);
    }
  };

  const typeIcon = isVideo ? "🎬" : isImage ? "🖼️" : isAudio ? "🎵" : isModel3D ? "🧊" : artifact.type === "code" ? "💻" : "📄";

  return (
    <div 
      style={isFullWidth ? undefined : { width: `${width}px` }}
      className={`h-full bg-[var(--dsh-sidebar-bg)] flex flex-col z-10 shadow-2xl transition-all duration-100 ${
        isFullWidth ? "flex-1 min-w-0 border-l-0" : "shrink-0 border-l border-[var(--dsh-border-subtle)]"
      }`}
    >
      {/* 1. 상단 캔버스 헤더 */}
      <div className="h-[56px] px-[16px] border-b border-[var(--dsh-border-subtle)] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-[8px] min-w-0 pr-[8px]">
          <span className="text-lg">{typeIcon}</span>
          <div className="flex flex-col min-w-0">
            <span className="font-bold text-xs text-[var(--dsh-text-primary)] truncate max-w-[280px]">
              {artifact.title}
            </span>
            <div className="flex items-center gap-[6px] text-[10px] text-[var(--dsh-text-muted)] font-mono">
              <span>{artifact.type.toUpperCase()}</span>
              {artifact.metadata?.modelUsed && (
                <span className="text-[var(--dsh-text-secondary)] font-sans">• {artifact.metadata.modelUsed}</span>
              )}
            </div>
          </div>
        </div>

        {/* 우측 액션 버튼들 */}
        <div className="flex items-center gap-[6px]">
          {/* Windows 탐색기 열기 버튼 */}
          {artifact.metadata?.smbPath && (
            <button
              onClick={handleOpenFolder}
              className="px-[10px] py-[5px] bg-[var(--dsh-surface-subtle)] hover:bg-[var(--dsh-surface-hover)] active:scale-95 text-[var(--dsh-text-primary)] text-xs font-semibold rounded-[6px] flex items-center gap-[4px] transition-all border border-[var(--dsh-border-subtle)]"
              title="Windows 탐색기에서 파일 위치 열기"
            >
              <span>{folderOpening ? "✓" : "📂"}</span>
              <span>{folderOpening ? "열림" : "폴더 열기"}</span>
            </button>
          )}

          {(artifact.type === "html" || artifact.type === "markdown") && (
            <div className="flex bg-[var(--dsh-surface-subtle)] p-[2px] rounded-[6px] border border-[var(--dsh-border-subtle)] mr-[6px]">
              <button
                onClick={() => setActiveView("code")}
                className={`px-[8px] py-[3px] text-[10px] font-bold rounded-[4px] transition-all ${
                  activeView === "code" ? "bg-[var(--zena-pink)] text-[#fff]" : "text-[var(--dsh-text-muted)] hover:text-[var(--dsh-text-primary)]"
                }`}
              >
                Code
              </button>
              <button
                onClick={() => setActiveView("preview")}
                className={`px-[8px] py-[3px] text-[10px] font-bold rounded-[4px] transition-all ${
                  activeView === "preview" ? "bg-[var(--zena-pink)] text-[#fff]" : "text-[var(--dsh-text-muted)] hover:text-[var(--dsh-text-primary)]"
                }`}
              >
                Preview
              </button>
            </div>
          )}

          {!isMedia && (
            <button
              onClick={handleCopy}
              className="px-[10px] py-[5px] bg-[var(--dsh-surface-subtle)] hover:bg-[var(--dsh-surface-hover)] active:scale-95 text-[var(--dsh-text-primary)] text-xs font-semibold rounded-[6px] flex items-center gap-[4px] transition-all"
              title="클립보드에 복사"
            >
              <span>{copied ? "✓" : "📋"}</span>
              <span>{copied ? "복사됨" : "복사"}</span>
            </button>
          )}

          <button
            onClick={handleDownload}
            className="p-[6px] bg-[var(--dsh-surface-subtle)] hover:bg-[var(--dsh-surface-hover)] active:scale-95 text-[var(--dsh-text-primary)] rounded-[6px] transition-all"
            title="파일 다운로드"
          >
            💾
          </button>

          <button
            onClick={onClose}
            className="p-[6px] text-[var(--dsh-text-muted)] hover:text-[var(--dsh-text-primary)] hover:bg-[var(--dsh-surface-hover)] rounded-[6px] transition-colors ml-[4px]"
            title="캔버스 닫기"
          >
            ✕
          </button>
        </div>
      </div>

      {/* 2. 본문 컨텐츠 영역 */}
      <div className="flex-1 overflow-auto p-[16px] flex flex-col justify-center items-center">
        {isVideo ? (
          <div className="w-full h-full flex flex-col items-center justify-center gap-[12px] p-[8px]">
            <video
              key={artifact.id}
              src={artifact.content}
              controls
              autoPlay
              loop
              playsInline
              className="max-w-full max-h-[75vh] rounded-[12px] shadow-2xl border border-[var(--dsh-border-subtle)] bg-[var(--dsh-surface-subtle)]"
            />
            <div className="flex items-center gap-[8px] text-[11px] text-[var(--dsh-text-muted)]">
              <span>🎬 {artifact.title}</span>
              {artifact.metadata?.resolution && <span>• {artifact.metadata.resolution}</span>}
              {artifact.metadata?.size && <span>• {artifact.metadata.size}</span>}
            </div>
          </div>
        ) : isAudio ? (
          <div className="w-full h-full flex flex-col items-center justify-center gap-[16px] p-[24px]">
            <div className="w-[80px] h-[80px] rounded-[20px] bg-gradient-to-br from-purple-600/30 to-pink-600/30 border border-[var(--dsh-border-subtle)] flex items-center justify-center text-4xl shadow-2xl">
              🎵
            </div>
            <div className="text-center">
              <h3 className="font-bold text-sm text-[var(--dsh-text-primary)]">{artifact.title}</h3>
              <p className="text-[11px] text-[var(--dsh-text-muted)] mt-[4px]">{artifact.metadata?.modelUsed || "Audio Track"}</p>
            </div>
            <audio
              key={artifact.id}
              src={artifact.content}
              controls
              autoPlay
              className="w-full max-w-[360px] mt-[8px]"
            />
          </div>
        ) : isModel3D ? (
          <div className="w-full h-full flex flex-col gap-[8px]">
            <Model3DViewer key={artifact.id} url={artifact.content} title={artifact.title} />
          </div>
        ) : isImage ? (
          <div className="w-full h-full flex flex-col items-center justify-center gap-[12px]">
            <img
              src={artifact.content}
              alt={artifact.title}
              className="max-w-full max-h-[78vh] rounded-[8px] shadow-2xl border border-[var(--dsh-border-subtle)] object-contain"
            />
            <div className="flex items-center gap-[8px] text-[11px] text-[var(--dsh-text-muted)]">
              <span>{artifact.title}</span>
              {artifact.metadata?.size && <span>• {artifact.metadata.size}</span>}
            </div>
          </div>
        ) : artifact.type === "html" && activeView === "preview" ? (
          <div className="w-full h-full bg-white rounded-[8px] overflow-hidden shadow-inner">
            <iframe
              key={`${artifact.id}_${artifact.metadata?.mtimeMs || ""}`}
              src={isStreamUrl ? artifact.content : undefined}
              srcDoc={isStreamUrl ? undefined : artifact.content}
              title={artifact.title}
              className="w-full h-full border-none"
              sandbox="allow-scripts allow-same-origin"
            />
          </div>
        ) : artifact.type === "markdown" && activeView === "preview" ? (
          <MarkdownViewer content={displayText} />
        ) : (
          /* 코드 / 마크다운 소스 뷰어 (줄 번호 포함) */
          <div className="w-full h-full flex leading-relaxed select-text font-mono text-xs overflow-auto">
            <div className="select-none text-[var(--dsh-text-muted)] pr-[16px] text-right font-mono border-r border-[var(--dsh-border-subtle)] shrink-0">
              {displayText.split("\n").map((_, i) => (
                <div key={i}>{i + 1}</div>
              ))}
            </div>
            <pre className="pl-[16px] overflow-x-auto text-[var(--dsh-text-primary)] flex-1">
              <code>{displayText}</code>
            </pre>
          </div>
        )}
      </div>

      {/* 3. 하단 상태 바 */}
      <div className="h-[32px] px-[16px] border-t border-[var(--dsh-border-subtle)] flex items-center justify-between text-[10px] text-[var(--dsh-text-muted)] font-mono shrink-0">
        <span>
          {isMedia
            ? `${artifact.metadata?.size || "Unknown size"} • ${artifact.metadata?.modelUsed || "Media"}`
            : `${displayText.length.toLocaleString()} characters`}
        </span>
        <span className="truncate max-w-[300px]">
          {artifact.metadata?.smbPath ? artifact.metadata.smbPath : `UTF-8 • ${artifact.language || "Plain Text"}`}
        </span>
      </div>
    </div>
  );
};
