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
  const [activeView, setActiveView] = useState<"code" | "preview">("code");

  if (!artifact) return null;

  const handleCopy = () => {
    navigator.clipboard.writeText(artifact.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = () => {
    const blob = new Blob([artifact.content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = artifact.metadata?.filename || `${artifact.title}.${artifact.language || "txt"}`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div 
      style={isFullWidth ? undefined : { width: `${width}px` }}
      className={`h-full bg-[#181822] flex flex-col z-10 shadow-2xl transition-all duration-100 ${
        isFullWidth ? "w-full flex-1 border-l-0" : "shrink-0 border-l border-white/10"
      }`}
    >
      {/* 1. 상단 캔버스 헤더 */}
      <div className="h-[56px] px-16 bg-[#1F1F2C] border-b border-white/10 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-8 min-w-0 pr-8">
          <span className="text-lg">
            {artifact.type === "code" ? "💻" : artifact.type === "image" ? "🖼️" : "📄"}
          </span>
          <div className="flex flex-col min-w-0">
            <span className="font-bold text-xs text-white truncate max-w-[280px]">
              {artifact.title}
            </span>
            <span className="text-[10px] text-white/40 font-mono">
              Artifact • {artifact.language || artifact.type}
            </span>
          </div>
        </div>

        {/* 우측 뷰 토글 및 액션 버튼들 */}
        <div className="flex items-center gap-6">
          {artifact.type === "html" && (
            <div className="flex bg-black/40 p-2 rounded-6 border border-white/5 mr-6">
              <button
                onClick={() => setActiveView("code")}
                className={`px-8 py-3 text-[10px] font-bold rounded-4 transition-all ${
                  activeView === "code" ? "bg-[#856292] text-white" : "text-white/40 hover:text-white"
                }`}
              >
                Code
              </button>
              <button
                onClick={() => setActiveView("preview")}
                className={`px-8 py-3 text-[10px] font-bold rounded-4 transition-all ${
                  activeView === "preview" ? "bg-[#856292] text-white" : "text-white/40 hover:text-white"
                }`}
              >
                Preview
              </button>
            </div>
          )}

          <button
            onClick={handleCopy}
            className="px-10 py-5 bg-white/10 hover:bg-white/20 active:scale-95 text-white text-xs font-semibold rounded-6 flex items-center gap-4 transition-all"
            title="클립보드에 복사"
          >
            <span>{copied ? "✓" : "📋"}</span>
            <span>{copied ? "복사됨" : "복사"}</span>
          </button>

          <button
            onClick={handleDownload}
            className="p-6 bg-white/10 hover:bg-white/20 active:scale-95 text-white rounded-6 transition-all"
            title="파일로 다운로드"
          >
            💾
          </button>

          <button
            onClick={onClose}
            className="p-6 text-white/40 hover:text-white hover:bg-white/10 rounded-6 transition-colors ml-4"
            title="캔버스 닫기"
          >
            ✕
          </button>
        </div>
      </div>

      {/* 2. 본문 컨텐츠 영역 */}
      <div className="flex-1 overflow-auto bg-[#14141B] p-16 font-mono text-xs">
        {artifact.type === "image" ? (
          <div className="w-full h-full flex flex-col items-center justify-center gap-16">
            <img
              src={artifact.content}
              alt={artifact.title}
              className="max-w-full max-h-[80%] rounded-8 shadow-2xl border border-white/10 object-contain"
            />
            <span className="text-[11px] text-white/50">{artifact.title}</span>
          </div>
        ) : artifact.type === "html" && activeView === "preview" ? (
          <div className="w-full h-full bg-white rounded-8 overflow-hidden shadow-inner">
            <iframe
              srcDoc={artifact.content}
              title={artifact.title}
              className="w-full h-full border-none"
              sandbox="allow-scripts"
            />
          </div>
        ) : (
          /* 코드 / 마크다운 소스 뷰어 (줄 번호 포함) */
          <div className="flex leading-relaxed select-text">
            {/* 줄 번호 레일 */}
            <div className="select-none text-white/20 pr-16 text-right font-mono border-r border-white/5 shrink-0">
              {artifact.content.split("\n").map((_, i) => (
                <div key={i}>{i + 1}</div>
              ))}
            </div>

            {/* 실제 코드 내용 */}
            <pre className="pl-16 overflow-x-auto text-[#E6E6EF] flex-1">
              <code>{artifact.content}</code>
            </pre>
          </div>
        )}
      </div>

      {/* 3. 하단 상태 바 */}
      <div className="h-[32px] px-16 bg-[#161620] border-t border-white/5 flex items-center justify-between text-[10px] text-white/40 font-mono shrink-0">
        <span>{artifact.content.length.toLocaleString()} characters</span>
        <span>UTF-8 • {artifact.language || "Plain Text"}</span>
      </div>
    </div>
  );
};
