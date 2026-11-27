import React, { useMemo, useState } from "react";
import { IconCheck, IconModels } from "./SidebarIcons";
import {
  SidebarEmptyState,
  SidebarPanelHeader,
  SidebarSearchInput,
} from "./SidebarPrimitives";

export type ModelItem = {
  id: string;
  name: string;
  description?: string;
  root?: string;
};

type Props = {
  models: ModelItem[];
  selectedModel: string;
  onSelectModel: (modelId: string) => void;
};

function stripLeadingEmoji(text: string): string {
  return text.replace(/^[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\s]+/u, "").trim();
}

function inferProviderBadge(m: ModelItem): { label: string; toneClass: string } {
  const haystack = `${m.root || ""} ${m.id}`.toLowerCase();
  if (haystack.includes("lmstudio")) {
    return {
      label: "LOCAL",
      toneClass: "bg-emerald-500/10 text-emerald-400 border-emerald-500/25",
    };
  }
  if (haystack.includes("openrouter")) {
    return {
      label: "OPENROUTER",
      toneClass: "bg-sky-500/10 text-sky-400 border-sky-500/25",
    };
  }
  if (haystack.includes("gemini") || haystack.includes("google")) {
    return {
      label: "GOOGLE",
      toneClass: "bg-amber-500/10 text-amber-400 border-amber-500/25",
    };
  }
  if (haystack.includes("basalt") || haystack.includes("qfn") || haystack.includes("nvfp4")) {
    return {
      label: "B-NODE",
      toneClass: "bg-violet-500/10 text-violet-400 border-violet-500/25",
    };
  }
  return {
    label: "GATEWAY",
    toneClass: "bg-[var(--dsh-surface-subtle)] text-[var(--dsh-text-secondary)] border-[var(--dsh-border-subtle)]",
  };
}

export const ModelsPanel = ({
  models,
  selectedModel,
  onSelectModel,
}: Props) => {
  const [searchQuery, setSearchQuery] = useState("");

  const filteredModels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return models;
    return models.filter((m) => {
      const name = (m.name || "").toLowerCase();
      const id = (m.id || "").toLowerCase();
      const root = (m.root || "").toLowerCase();
      const desc = (m.description || "").toLowerCase();
      return name.includes(q) || id.includes(q) || root.includes(q) || desc.includes(q);
    });
  }, [models, searchQuery]);

  return (
    <div className="flex flex-col h-full bg-transparent">
      <SidebarPanelHeader
        title="LLM 모델"
        count={models.length}
        subtitle="Hermes Gateway · 로컬 및 클라우드 별칭"
      />

      <div className="px-[12px] pt-[10px] pb-[6px] shrink-0">
        <SidebarSearchInput
          value={searchQuery}
          onChange={setSearchQuery}
          placeholder="모델·별칭 검색..."
        />
      </div>

      <div
        className="flex-1 overflow-y-auto scroll-hidden p-[10px] flex flex-col gap-[8px]"
        style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
      >
        {filteredModels.length === 0 ? (
          <SidebarEmptyState
            icon={<IconModels size={18} />}
            title="일치하는 모델이 없습니다"
            description="다른 별칭이나 프로바이더 이름으로 검색해 보세요."
          />
        ) : (
          filteredModels.map((m) => {
            const isSelected = selectedModel === m.id;
            const cleanName = stripLeadingEmoji(m.name || m.id);
            const provider = inferProviderBadge(m);

            return (
              <div
                key={m.id}
                onClick={() => onSelectModel(m.id)}
                className={`p-[12px] rounded-[12px] border cursor-pointer transition-all flex flex-col gap-[6px] ${
                  isSelected
                    ? "shadow-sm"
                    : "bg-[var(--dsh-card-bg)] border-[var(--dsh-border-subtle)] hover:border-[var(--dsh-border)]"
                }`}
                style={
                  isSelected
                    ? {
                        backgroundColor: "var(--zena-pink-bg, rgba(255,92,138,0.12))",
                        borderColor: "var(--zena-pink-border, rgba(255,92,138,0.45))",
                      }
                    : undefined
                }
              >
                <div className="flex items-start justify-between gap-2">
                  <span
                    className="font-semibold text-[13px] leading-snug break-words"
                    style={{
                      color: isSelected
                        ? "var(--zena-pink, #ff5c8a)"
                        : "var(--dsh-text-primary)",
                    }}
                  >
                    {cleanName}
                  </span>

                  {isSelected && (
                    <span
                      className="px-[7px] py-[2px] text-[10px] font-bold rounded-full flex items-center gap-1 shrink-0"
                      style={{
                        backgroundColor: "var(--zena-pink, #ff5c8a)",
                        color: "#ffffff",
                      }}
                    >
                      <IconCheck size={10} />
                      <span>활성</span>
                    </span>
                  )}
                </div>

                <p className="text-[11px] text-[var(--dsh-text-secondary)] leading-relaxed line-clamp-2">
                  {m.description || "Hermes 라우팅 모델 별칭"}
                </p>

                <div className="pt-[6px] border-t border-[var(--dsh-border-subtle)] flex items-center justify-between gap-2">
                  <span className="text-[10.5px] font-mono text-[var(--dsh-text-muted)] truncate">
                    {m.id}
                  </span>
                  <span
                    className={`font-mono text-[9.5px] font-semibold px-[6px] py-[1px] rounded-[5px] border shrink-0 ${provider.toneClass}`}
                  >
                    {provider.label}
                  </span>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
