import React, { useMemo, useState } from "react";
import { Artifact } from "@/types/workspace";
import {
  IconArtifacts,
  IconAudio,
  IconCode,
  IconImage,
  IconRefresh,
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

type CategoryFilter = "all" | "video" | "image" | "audio" | "code";

function isCodeArtifact(art: Artifact): boolean {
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

  const counts = useMemo(
    () => ({
      all: artifacts.length,
      video: artifacts.filter((a) => a.type === "video" || a.category === "video").length,
      image: artifacts.filter((a) => a.type === "image" || a.category === "image").length,
      audio: artifacts.filter((a) => a.type === "audio" || a.category === "audio").length,
      code: artifacts.filter((a) => isCodeArtifact(a)).length,
    }),
    [artifacts]
  );

  const filteredArtifacts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return artifacts.filter((art) => {
      if (category === "code" && !isCodeArtifact(art)) return false;
      if (
        category !== "all" &&
        category !== "code" &&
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
  }, [artifacts, category, searchQuery]);

  const handleRefresh = () => {
    if (!onRefreshArtifacts) return;
    setIsSpinning(true);
    onRefreshArtifacts();
    setTimeout(() => setIsSpinning(false), 600);
  };

  const filterTabs: Array<{
    id: CategoryFilter;
    label: string;
    count: number;
    icon?: React.ReactNode;
  }> = [
    { id: "all", label: "전체", count: counts.all },
    { id: "video", label: "영상", count: counts.video, icon: <IconVideo size={12} /> },
    { id: "image", label: "그림", count: counts.image, icon: <IconImage size={12} /> },
    { id: "audio", label: "음악", count: counts.audio, icon: <IconAudio size={12} /> },
    { id: "code", label: "코드", count: counts.code, icon: <IconCode size={12} /> },
  ];

  return (
    <div className="flex flex-col h-full bg-transparent">
      <SidebarPanelHeader
        title="아티팩트"
        count={artifacts.length}
        subtitle="5090·3090 렌더 노드 & 세션 생성물"
        action={
          onRefreshArtifacts && (
            <button
              type="button"
              onClick={handleRefresh}
              className="h-[28px] px-[9px] rounded-[8px] text-[11px] font-medium bg-[var(--dsh-surface-subtle)] hover:bg-[var(--dsh-surface-hover)] border border-[var(--dsh-border-subtle)] text-[var(--dsh-text-secondary)] hover:text-[var(--dsh-text-primary)] flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer"
              title="렌더 노드 출력(5090 Z:\output · 3090 D:\comfy3090\output) 새로고침"
            >
              <IconRefresh size={12} className={isSpinning ? "animate-spin" : ""} />
              <span>새로고침</span>
            </button>
          )
        }
      />

      <div className="px-[12px] pt-[10px] pb-[8px] border-b border-[var(--dsh-border-subtle)] flex flex-col gap-2 shrink-0">
        <SidebarSearchInput
          value={searchQuery}
          onChange={setSearchQuery}
          placeholder="파일명·모델 검색..."
        />

        <div className="flex items-center gap-[4px] overflow-x-auto scroll-hidden">
          {filterTabs.map((tab) => {
            const isCatActive = category === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategory(tab.id)}
                className={`h-[26px] px-[8px] rounded-[7px] text-[11px] font-medium shrink-0 flex items-center gap-[4px] border transition-all cursor-pointer ${
                  isCatActive
                    ? "font-semibold"
                    : "bg-[var(--dsh-surface-subtle)] border-transparent text-[var(--dsh-text-secondary)] hover:bg-[var(--dsh-surface-hover)] hover:text-[var(--dsh-text-primary)]"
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
                {tab.icon}
                <span>{tab.label}</span>
                <span className="font-mono text-[9.5px] opacity-70">{tab.count}</span>
              </button>
            );
          })}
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

            const typeBadgeClass = isVideo
              ? "bg-rose-500/10 text-rose-400 border-rose-500/20"
              : isImage
              ? "bg-sky-500/10 text-sky-400 border-sky-500/20"
              : isAudio
              ? "bg-violet-500/10 text-violet-400 border-violet-500/20"
              : "bg-emerald-500/10 text-emerald-400 border-emerald-500/20";

            const TypeIconComp = isVideo
              ? IconVideo
              : isImage
              ? IconImage
              : isAudio
              ? IconAudio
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
                    <span className="font-mono uppercase text-[var(--dsh-text-secondary)]">
                      {art.type}
                    </span>
                    {art.metadata?.modelUsed && (
                      <span className="px-[5px] py-[0.5px] rounded-[4px] bg-[var(--dsh-surface-subtle)] border border-[var(--dsh-border-subtle)] text-[var(--dsh-text-secondary)] font-medium truncate max-w-[110px]">
                        {art.metadata.modelUsed}
                      </span>
                    )}
                    {art.metadata?.size && (
                      <span className="font-mono">{art.metadata.size}</span>
                    )}
                    <span>·</span>
                    <span>
                      {new Date(art.createdAt).toLocaleTimeString("ko-KR", {
                        hour: "2-digit",
                        minute: "2-digit",
                        hour12: false,
                      })}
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
