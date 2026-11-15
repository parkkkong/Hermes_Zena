import React, { useState } from "react";
import { Artifact } from "@/types/workspace";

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

  if (!artifact) return null;

  const isVideo = artifact.type === "video" || artifact.category === "video";
  const isAudio = artifact.type === "audio" || artifact.category === "audio";
  const isImage = artifact.type === "image" || artifact.category === "image";
  const isMedia = isVideo || isAudio || isImage;

  const handleCopy = () => {
    navigator.clipboard.writeText(artifact.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = () => {
    if (isMedia) {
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

  const typeIcon = isVideo ? "🎬" : isImage ? "🖼️" : isAudio ? "🎵" : artifact.type === "code" ? "💻" : "📄";

  return (
    <div 
      style={isFullWidth ? undefined : { width: `${width}px` }}
      className={`h-full bg-[#181822] flex flex-col z-10 shadow-2xl transition-all duration-100 ${
        isFullWidth ? "w-full flex-1 border-l-0" : "shrink-0 border-l border-white/10"
      }`}
    >
      {/* 1. 상단 캔버스 헤더 */}
      <div className="h-[56px] px-[16px] bg-[#1F1F2C] border-b border-white/10 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-[8px] min-w-0 pr-[8px]">
          <span className="text-lg">{typeIcon}</span>
          <div className="flex flex-col min-w-0">
            <span className="font-bold text-xs text-white truncate max-w-[280px]">
              {artifact.title}
            </span>
            <div className="flex items-center gap-[6px] text-[10px] text-white/40 font-mono">
              <span>{artifact.type.toUpperCase()}</span>
              {artifact.metadata?.modelUsed && (
                <span className="text-purple-300 font-sans">• {artifact.metadata.modelUsed}</span>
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
              className="px-[10px] py-[5px] bg-white/10 hover:bg-white/20 active:scale-95 text-white text-xs font-semibold rounded-[6px] flex items-center gap-[4px] transition-all border border-white/5"
              title="Windows 탐색기에서 Z: 파일 위치 열기"
            >
              <span>{folderOpening ? "✓" : "📂"}</span>
              <span>{folderOpening ? "열림" : "Z: 열기"}</span>
            </button>
          )}

          {artifact.type === "html" && (
            <div className="flex bg-black/40 p-[2px] rounded-[6px] border border-white/5 mr-[6px]">
              <button
                onClick={() => setActiveView("code")}
                className={`px-[8px] py-[3px] text-[10px] font-bold rounded-[4px] transition-all ${
                  activeView === "code" ? "bg-[#856292] text-white" : "text-white/40 hover:text-white"
                }`}
              >
                Code
              </button>
              <button
                onClick={() => setActiveView("preview")}
                className={`px-[8px] py-[3px] text-[10px] font-bold rounded-[4px] transition-all ${
                  activeView === "preview" ? "bg-[#856292] text-white" : "text-white/40 hover:text-white"
                }`}
              >
                Preview
              </button>
            </div>
          )}

          {!isMedia && (
            <button
              onClick={handleCopy}
              className="px-[10px] py-[5px] bg-white/10 hover:bg-white/20 active:scale-95 text-white text-xs font-semibold rounded-[6px] flex items-center gap-[4px] transition-all"
              title="클립보드에 복사"
            >
              <span>{copied ? "✓" : "📋"}</span>
              <span>{copied ? "복사됨" : "복사"}</span>
            </button>
          )}

          <button
            onClick={handleDownload}
            className="p-[6px] bg-white/10 hover:bg-white/20 active:scale-95 text-white rounded-[6px] transition-all"
            title="파일 다운로드"
          >
            💾
          </button>

          <button
            onClick={onClose}
            className="p-[6px] text-white/40 hover:text-white hover:bg-white/10 rounded-[6px] transition-colors ml-[4px]"
            title="캔버스 닫기"
          >
            ✕
          </button>
        </div>
      </div>

      {/* 2. 본문 컨텐츠 영역 */}
      <div className="flex-1 overflow-auto bg-[#14141B] p-[16px] flex flex-col justify-center items-center">
        {isVideo ? (
          <div className="w-full h-full flex flex-col items-center justify-center gap-[12px] p-[8px]">
            <video
              key={artifact.id}
              src={artifact.content}
              controls
              autoPlay
              loop
              playsInline
              className="max-w-full max-h-[75vh] rounded-[12px] shadow-2xl border border-white/10 bg-black/50"
            />
            <div className="flex items-center gap-[8px] text-[11px] text-white/60">
              <span>🎬 {artifact.title}</span>
              {artifact.metadata?.resolution && <span>• {artifact.metadata.resolution}</span>}
              {artifact.metadata?.size && <span>• {artifact.metadata.size}</span>}
            </div>
          </div>
        ) : isAudio ? (
          <div className="w-full h-full flex flex-col items-center justify-center gap-[16px] p-[24px]">
            <div className="w-[80px] h-[80px] rounded-[20px] bg-gradient-to-br from-purple-600/30 to-pink-600/30 border border-white/15 flex items-center justify-center text-4xl shadow-2xl">
              🎵
            </div>
            <div className="text-center">
              <h3 className="font-bold text-sm text-white">{artifact.title}</h3>
              <p className="text-[11px] text-white/50 mt-[4px]">{artifact.metadata?.modelUsed || "Audio Track"}</p>
            </div>
            <audio
              key={artifact.id}
              src={artifact.content}
              controls
              autoPlay
              className="w-full max-w-[360px] mt-[8px]"
            />
          </div>
        ) : isImage ? (
          <div className="w-full h-full flex flex-col items-center justify-center gap-[12px]">
            <img
              src={artifact.content}
              alt={artifact.title}
              className="max-w-full max-h-[78vh] rounded-[8px] shadow-2xl border border-white/10 object-contain"
            />
            <div className="flex items-center gap-[8px] text-[11px] text-white/50">
              <span>{artifact.title}</span>
              {artifact.metadata?.size && <span>• {artifact.metadata.size}</span>}
            </div>
          </div>
        ) : artifact.type === "html" && activeView === "preview" ? (
          <div className="w-full h-full bg-white rounded-[8px] overflow-hidden shadow-inner">
            <iframe
              srcDoc={artifact.content}
              title={artifact.title}
              className="w-full h-full border-none"
              sandbox="allow-scripts"
            />
          </div>
        ) : (
          /* 코드 / 마크다운 소스 뷰어 (줄 번호 포함) */
          <div className="w-full h-full flex leading-relaxed select-text font-mono text-xs overflow-auto">
            <div className="select-none text-white/20 pr-[16px] text-right font-mono border-r border-white/5 shrink-0">
              {artifact.content.split("\n").map((_, i) => (
                <div key={i}>{i + 1}</div>
              ))}
            </div>
            <pre className="pl-[16px] overflow-x-auto text-[#E6E6EF] flex-1">
              <code>{artifact.content}</code>
            </pre>
          </div>
        )}
      </div>

      {/* 3. 하단 상태 바 */}
      <div className="h-[32px] px-[16px] bg-[#161620] border-t border-white/5 flex items-center justify-between text-[10px] text-white/40 font-mono shrink-0">
        <span>
          {isMedia
            ? `${artifact.metadata?.size || "Unknown size"} • ${artifact.metadata?.modelUsed || "Media"}`
            : `${artifact.content.length.toLocaleString()} characters`}
        </span>
        <span className="truncate max-w-[300px]">
          {artifact.metadata?.smbPath ? artifact.metadata.smbPath : `UTF-8 • ${artifact.language || "Plain Text"}`}
        </span>
      </div>
    </div>
  );
};
