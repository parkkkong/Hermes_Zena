import React, { useMemo, useState } from "react";
import { Artifact } from "@/types/workspace";
import {
  IconArtifacts,
  IconAudio,
  IconCode,
  IconImage,
  IconRefresh,
  IconTrendingUp,
  IconVideo,
} from "./SidebarIcons";
import {
  SidebarEmptyState,
  SidebarPanelHeader,
  SidebarSearchInput,
} from "./SidebarPrimitives";

type Props = {
  artifacts: Artifact[];
  activeArtifactId?: string;
  onSelectArtifact: (artifact: Artifact) => void;
  onRefreshArtifacts?: () => void;
};

type CategoryFilter = "all" | "video" | "image" | "audio" | "model3d" | "code" | "investment";

type NodeId = "3090" | "5090" | "investment";
type NodeFilter = "all" | "3090" | "5090";

const NODE_BADGE: Record<NodeId, { label: string; className: string }> = {
  "3090": { label: "3090 Ti", className: "bg-amber-500/10 text-amber-400 border-amber-500/20" },
  "5090": { label: "5090", className: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20" },
  investment: { label: "투자", className: "bg-cyan-500/10 text-cyan-400 border-cyan-500/20" },
};

// 대화 중 만든 코드 같은 항목은 렌더 노드가 없다 (null → "전체"에서만 보인다)
function nodeOf(art: Artifact): NodeId | null {
  const node = art.metadata?.renderNode || "";
  if (node.includes("3090")) return "3090";
  if (node.includes("5090")) return "5090";
  if (node.includes("투자")) return "investment";
  return null;
}

// 예: 12/10 14:30
function formatDateTime(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function isInvestmentArtifact(art: Artifact): boolean {
  return (art.metadata?.renderNode || "").includes("투자");
}

function isCodeArtifact(art: Artifact): boolean {
  if (isInvestmentArtifact(art)) return false;
  return (
    art.type === "code" ||
    art.type === "markdown" ||
    art.type === "html" ||
    art.type === "json"
  );
}

export const ArtifactsPanel = ({
  artifacts,
  activeArtifactId,
  onSelectArtifact,
  onRefreshArtifacts,
}: Props) => {
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [isSpinning, setIsSpinning] = useState(false);

  const [node, setNode] = useState<NodeFilter>("all");

  const nodeCounts = useMemo(
    () => ({
      all: artifacts.length,
      "3090": artifacts.filter((a) => nodeOf(a) === "3090").length,
      "5090": artifacts.filter((a) => nodeOf(a) === "5090").length,
    }),
    [artifacts]
  );

  const nodeArtifacts = useMemo(
    () => (node === "all" ? artifacts : artifacts.filter((a) => nodeOf(a) === node)),
    [artifacts, node]
  );

  // 종류별 개수는 선택한 노드 기준
  const counts = useMemo(
    () => ({
      video: nodeArtifacts.filter((a) => a.type === "video" || a.category === "video").length,
      image: nodeArtifacts.filter((a) => a.type === "image" || a.category === "image").length,
      audio: nodeArtifacts.filter((a) => a.type === "audio" || a.category === "audio").length,
      model3d: nodeArtifacts.filter((a) => a.type === "model3d" || a.category === "model3d").length,
      code: nodeArtifacts.filter((a) => isCodeArtifact(a)).length,
      investment: nodeArtifacts.filter((a) => isInvestmentArtifact(a)).length,
    }),
    [nodeArtifacts]
  );

  const filteredArtifacts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return nodeArtifacts.filter((art) => {
      if (category === "investment" && !isInvestmentArtifact(art)) return false;
      if (category === "code" && !isCodeArtifact(art)) return false;
      if (
        category !== "all" &&
        category !== "code" &&
        category !== "investment" &&
        art.type !== category &&
        art.category !== category
      ) {
        return false;
      }
      if (!q) return true;
      const titleMatch = (art.title || "").toLowerCase().includes(q);
      const modelMatch = (art.metadata?.modelUsed || "").toLowerCase().includes(q);
      return titleMatch || modelMatch;
    });
  }, [nodeArtifacts, category, searchQuery]);

  const handleRefresh = () => {
    if (!onRefreshArtifacts) return;
    setIsSpinning(true);
    onRefreshArtifacts();
    setTimeout(() => setIsSpinning(false), 600);
  };

  const filterTabs: Array<{
    id: Exclude<CategoryFilter, "all">;
    label: string;
    count: number;
    icon: React.ReactNode;
  }> = [
    { id: "video", label: "영상", count: counts.video, icon: <IconVideo size={12} /> },
    { id: "image", label: "그림", count: counts.image, icon: <IconImage size={12} /> },
    { id: "audio", label: "음악", count: counts.audio, icon: <IconAudio size={12} /> },
    { id: "model3d", label: "3D", count: counts.model3d, icon: <IconArtifacts size={12} /> },
    { id: "code", label: "코드", count: counts.code, icon: <IconCode size={12} /> },
    { id: "investment", label: "투자", count: counts.investment, icon: <IconTrendingUp size={12} /> },
  ];

  return (
    <div className="flex flex-col h-full bg-transparent">
      <SidebarPanelHeader
        title="아티팩트"
        count={artifacts.length}
        subtitle="5090·3090 렌더 · 투자 리포트 & 세션 생성물"
        action={
          onRefreshArtifacts && (
            <button
              type="button"
              onClick={handleRefresh}
              className="h-[28px] px-[9px] rounded-[8px] text-[11px] font-medium bg-[var(--dsh-surface-subtle)] hover:bg-[var(--dsh-surface-hover)] border border-[var(--dsh-border-subtle)] text-[var(--dsh-text-secondary)] hover:text-[var(--dsh-text-primary)] flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer"
              title="렌더 노드(5090 Z:\comfyui\output · 3090 D:\Artifact\3090 · Blender D:\Artifact\blender · Suno D:\Artifact\suno) 및 투자(Z:\Investment) 새로고침"
            >
              <IconRefresh size={12} className={isSpinning ? "animate-spin" : ""} />
              <span>새로고침</span>
            </button>
          )
        }
      />

      <div className="px-[12px] pt-[10px] pb-[10px] border-b border-[var(--dsh-border-subtle)] flex flex-col gap-[8px] shrink-0">
        <SidebarSearchInput
          value={searchQuery}
          onChange={setSearchQuery}
          placeholder="파일명·모델 검색..."
        />

        {/* 노드 필터 */}
        <div className="flex flex-col gap-[5px]">
          <span className="text-[10px] font-semibold tracking-wide text-[var(--dsh-text-muted)] px-[2px] leading-none">
            노드
          </span>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(76px,1fr))] gap-[5px]">
            {(["all", "3090", "5090"] as const).map((id) => {
              const isNodeActive = node === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    if (id === "all" && node === "all" && category !== "all") {
                      setCategory("all");
                    }
                    setNode(id);
                  }}
                  aria-pressed={isNodeActive}
                  className={`h-[26px] px-[8px] rounded-[7px] text-[11px] leading-none whitespace-nowrap min-w-0 inline-flex items-center justify-center gap-[4px] border transition-all cursor-pointer ${
                    isNodeActive
                      ? "font-semibold"
                      : "font-medium bg-[var(--dsh-surface-subtle)] border-[var(--dsh-border-subtle)] text-[var(--dsh-text-secondary)] hover:bg-[var(--dsh-surface-hover)] hover:text-[var(--dsh-text-primary)]"
                  }`}
                  style={
                    isNodeActive
                      ? {
                          backgroundColor: "var(--zena-pink-bg, rgba(255,92,138,0.12))",
                          borderColor: "var(--zena-pink-border, rgba(255,92,138,0.45))",
                          color: "var(--zena-pink, #ff5c8a)",
                        }
                      : undefined
                  }
                >
                  <span>{id === "all" ? "전체" : NODE_BADGE[id].label}</span>
                  <span className="font-mono text-[10px] tabular-nums opacity-70">
                    {nodeCounts[id]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 유형 필터 (기본 2줄 그리드, 재클릭으로 해제) */}
        <div className="flex flex-col gap-[5px] pt-[7px] border-t border-[var(--dsh-border-subtle)]/60">
          <div className="flex items-center justify-between px-[2px]">
            <span className="text-[10px] font-semibold tracking-wide text-[var(--dsh-text-muted)] leading-none">
              유형
            </span>
            {category !== "all" && (
              <button
                type="button"
                onClick={() => setCategory("all")}
                className="text-[10px] leading-none text-[var(--dsh-text-muted)] hover:text-[var(--dsh-text-primary)] transition-colors cursor-pointer"
              >
                해제
              </button>
            )}
          </div>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(86px,1fr))] gap-[5px]">
            {filterTabs.map((tab) => {
              const isCatActive = category === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    if (isCatActive) {
                      setCategory("all");
                      return;
                    }
                    if (tab.id === "investment" && node !== "all") {
                      setNode("all");
                    }
                    setCategory(tab.id);
                  }}
                  aria-pressed={isCatActive}
                  title={isCatActive ? "다시 클릭하면 유형 필터 해제" : `${tab.label}만 보기`}
                  className={`h-[26px] px-[7px] rounded-[7px] text-[11px] leading-none whitespace-nowrap min-w-0 inline-flex items-center justify-center gap-[4px] border transition-all cursor-pointer ${
                    isCatActive
                      ? "font-semibold"
                      : "font-medium bg-[var(--dsh-surface-subtle)] border-[var(--dsh-border-subtle)] text-[var(--dsh-text-secondary)] hover:bg-[var(--dsh-surface-hover)] hover:text-[var(--dsh-text-primary)]"
                  }`}
                  style={
                    isCatActive
                      ? {
                          backgroundColor: "var(--zena-pink-bg, rgba(255,92,138,0.12))",
                          borderColor: "var(--zena-pink-border, rgba(255,92,138,0.45))",
                          color: "var(--zena-pink, #ff5c8a)",
                        }
                      : undefined
                  }
                >
                  <span className="shrink-0 inline-flex items-center">{tab.icon}</span>
                  <span>{tab.label}</span>
                  <span className="font-mono text-[10px] tabular-nums opacity-70">
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div
        className="flex-1 overflow-y-auto scroll-hidden p-[10px] flex flex-col gap-[6px]"
        style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
      >
        {filteredArtifacts.length === 0 ? (
          <SidebarEmptyState
            icon={<IconArtifacts size={18} />}
            title="아티팩트가 없습니다"
            description={
              artifacts.length === 0
                ? "대화 중 생성된 코드나 5090·3090 렌더 노드 미디어가 여기에 표시됩니다."
                : "선택한 필터 또는 검색어에 해당하는 항목이 없습니다."
            }
          />
        ) : (
          filteredArtifacts.map((art) => {
            const isActive = activeArtifactId === art.id;
            const isVideo = art.type === "video" || art.category === "video";
            const isImage = art.type === "image" || art.category === "image";
            const isAudio = art.type === "audio" || art.category === "audio";
            const isModel3D = art.type === "model3d" || art.category === "model3d";
            const isInvestment = isInvestmentArtifact(art);
            const artNode = nodeOf(art);

            const typeBadgeClass = isVideo
              ? "bg-rose-500/10 text-rose-400 border-rose-500/20"
              : isImage
              ? "bg-sky-500/10 text-sky-400 border-sky-500/20"
              : isAudio
              ? "bg-violet-500/10 text-violet-400 border-violet-500/20"
              : isModel3D
              ? "bg-amber-500/10 text-amber-300 border-amber-500/20"
              : isInvestment
              ? "bg-cyan-500/10 text-cyan-400 border-cyan-500/20"
              : "bg-emerald-500/10 text-emerald-400 border-emerald-500/20";

            const TypeIconComp = isVideo
              ? IconVideo
              : isImage
              ? IconImage
              : isAudio
              ? IconAudio
              : isModel3D
              ? IconArtifacts
              : isInvestment
              ? IconTrendingUp
              : IconCode;

            return (
              <div
                key={art.id}
                onClick={() => onSelectArtifact(art)}
                className={`p-[10px] rounded-[11px] border cursor-pointer transition-all flex items-center gap-[10px] ${
                  isActive
                    ? "shadow-sm"
                    : "bg-[var(--dsh-card-bg)] border-[var(--dsh-border-subtle)] hover:border-[var(--dsh-border)]"
                }`}
                style={
                  isActive
                    ? {
                        backgroundColor: "var(--zena-pink-bg, rgba(255,92,138,0.12))",
                        borderColor: "var(--zena-pink-border, rgba(255,92,138,0.45))",
                      }
                    : undefined
                }
              >
                {isImage && art.content.startsWith("/api/") ? (
                  <div className="w-[40px] h-[40px] rounded-[8px] overflow-hidden bg-black/20 border border-[var(--dsh-border-subtle)] shrink-0">
                    <img
                      src={art.content}
                      alt={art.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                ) : (
                  <div
                    className={`w-[40px] h-[40px] rounded-[8px] border flex items-center justify-center shrink-0 ${typeBadgeClass}`}
                  >
                    <TypeIconComp size={16} />
                  </div>
                )}

                <div className="flex flex-col min-w-0 flex-1 gap-[3px]">
                  <span
                    className="font-semibold text-[12.5px] truncate"
                    style={{
                      color: isActive
                        ? "var(--zena-pink, #ff5c8a)"
                        : "var(--dsh-text-primary)",
                    }}
                  >
                    {art.title}
                  </span>

                  <div className="flex items-center gap-[5px] flex-wrap text-[10px] text-[var(--dsh-text-muted)]">
                    {artNode && (
                      <span
                        className={`px-[5px] py-[0.5px] rounded-[4px] border font-semibold ${NODE_BADGE[artNode].className}`}
                      >
                        {NODE_BADGE[artNode].label}
                      </span>
                    )}
                    {art.metadata?.modelUsed && (
                      <span className="px-[5px] py-[0.5px] rounded-[4px] bg-[var(--dsh-surface-subtle)] border border-[var(--dsh-border-subtle)] text-[var(--dsh-text-secondary)] font-medium truncate max-w-[110px]">
                        {/* GPU는 왼쪽 태그가 보여주므로 이름 뒤의 "(3090 Ti)" 같은 표기는 뺀다 */}
                        {art.metadata.modelUsed.replace(/\s*\((?:RTX )?(?:3090|5090)[^)]*\)/, "")}
                      </span>
                    )}
                    {art.metadata?.size && (
                      <span className="font-mono">{art.metadata.size}</span>
                    )}
                    <span>·</span>
                    <span>
                      {formatDateTime(art.createdAt)}
                    </span>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
