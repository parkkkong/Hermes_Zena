import React, { useMemo, useState } from "react";
import { IconCheck, IconChevronDown, IconCpu, IconMcp, IconModels, IconWorkflow } from "./SidebarIcons";
import {
  SidebarEmptyState,
  SidebarPanelHeader,
  SidebarSearchInput,
} from "./SidebarPrimitives";
import {
  HermesProfileId,
  HermesProfileOverride,
  HermesProfilesMap,
  McpServer,
} from "@/types/workspace";
import { getHermesProfileForModel, isFastLocalModel } from "@/features/chat/openAiChat";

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
  mcpServers?: McpServer[];
  hermesProfiles?: HermesProfilesMap;
  profileOverride?: HermesProfileOverride;
  onChangeProfileOverride?: (override: HermesProfileOverride) => void;
  onOpenMcpTab?: () => void;
};

function stripLeadingEmoji(text: string): string {
  return text.replace(/^[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\s]+/u, "").trim();
}

function inferProviderBadge(m: ModelItem): { label: string; toneClass: string } {
  const haystack = `${m.root || ""} ${m.id}`.toLowerCase();
  if (haystack.includes("lmstudio") || haystack.includes("strata") || haystack.includes("qfn_dq2") || haystack.includes("qfn_dq3") || haystack.includes("qfn_coder")) {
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
  mcpServers = [],
  hermesProfiles,
  profileOverride = "auto",
  onChangeProfileOverride,
  onOpenMcpTab,
}: Props) => {
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const getCapabilitiesForProfile = (profileId: HermesProfileId) => {
    const profileMeta = hermesProfiles?.[profileId];
    const toolsets =
      profileMeta?.toolsets ||
      (profileId === "zena" ? ["web", "memory", "terminal"] : ["web"]);
    const mcpIds =
      mcpServers.length > 0
        ? mcpServers
            .filter((s) =>
              profileId === "zena" ? s.profiles?.zena : s.profiles?.zenaFast
            )
            .map((s) => s.id)
        : profileMeta?.mcpIds || [];
    return { toolsets, mcpIds };
  };

  const selectedDefaultProfile = getHermesProfileForModel(selectedModel);
  const selectedEffectiveProfile = getHermesProfileForModel(
    selectedModel,
    profileOverride
  );
  const isSelectedLocal = isFastLocalModel(selectedModel);
  const isSelectedOverridden =
    profileOverride !== "auto" && profileOverride !== selectedDefaultProfile;
  const selectedCaps = getCapabilitiesForProfile(selectedEffectiveProfile);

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

      <div className="px-[12px] pt-[10px] pb-[10px] border-b border-[var(--dsh-border-subtle)] shrink-0 flex flex-col gap-[8px]">
        <SidebarSearchInput
          value={searchQuery}
          onChange={setSearchQuery}
          placeholder="모델·별칭 검색..."
        />

        {/* 현재 라우팅 & 수동 오버라이드 카드 (모델 카드와 구분되는 점선 외곽선 + 프로필 틴트) */}
        <div
          className="p-[10px] rounded-[11px] flex flex-col gap-[8px]"
          style={
            isSelectedOverridden
              ? {
                  border: "1.5px dashed rgba(251, 191, 36, 0.58)",
                  backgroundColor: "rgba(245, 158, 11, 0.06)",
                  boxShadow: "0 0 0 1px rgba(251, 191, 36, 0.10)",
                }
              : selectedEffectiveProfile === "zena-fast"
              ? {
                  border: "1.5px dashed rgba(52, 211, 153, 0.52)",
                  backgroundColor: "rgba(16, 185, 129, 0.05)",
                  boxShadow: "0 0 0 1px rgba(52, 211, 153, 0.10)",
                }
              : {
                  border: "1.5px dashed rgba(167, 139, 250, 0.55)",
                  backgroundColor: "rgba(139, 92, 246, 0.06)",
                  boxShadow: "0 0 0 1px rgba(167, 139, 250, 0.10)",
                }
          }
        >
          <div
            className="flex items-center gap-[4px] text-[9.5px] font-mono font-semibold uppercase tracking-wide"
            style={{
              color: isSelectedOverridden
                ? "#fbbf24"
                : selectedEffectiveProfile === "zena-fast"
                ? "#34d399"
                : "#a78bfa",
            }}
          >
            <IconMcp size={10} />
            <span>연결된 프로필 · MCP</span>
          </div>

          <div className="flex items-center justify-between gap-[6px]">
            <span
              className="px-[7px] py-[2px] rounded-[6px] border text-[10px] font-mono font-bold"
              style={
                isSelectedOverridden
                  ? {
                      backgroundColor: "rgba(245, 158, 11, 0.16)",
                      borderColor: "rgba(251, 191, 36, 0.45)",
                      color: "#fbbf24",
                    }
                  : selectedEffectiveProfile === "zena-fast"
                  ? {
                      backgroundColor: "rgba(16, 185, 129, 0.14)",
                      borderColor: "rgba(52, 211, 153, 0.42)",
                      color: "#34d399",
                    }
                  : {
                      backgroundColor: "rgba(139, 92, 246, 0.14)",
                      borderColor: "rgba(167, 139, 250, 0.42)",
                      color: "#a78bfa",
                    }
              }
            >
              {selectedEffectiveProfile === "zena-fast" ? "⚡ zena-fast" : "🚀 zena"}
              {isSelectedOverridden ? " · 수동" : " · 자동"}
            </span>
            <span className="text-[10.5px] font-mono text-[var(--dsh-text-muted)]">
              툴 {selectedCaps.toolsets.length} · MCP {selectedCaps.mcpIds.length}
            </span>
          </div>

          {onChangeProfileOverride && isSelectedLocal && (
            <div className="flex items-center justify-between gap-[6px]">
              {selectedEffectiveProfile === "zena" ? (
                <>
                  <span
                    className="text-[10.5px] font-medium truncate"
                    style={{ color: "#fbbf24" }}
                  >
                    🚀 zena 풀 툴셋 임시 적용 중
                  </span>
                  <button
                    type="button"
                    onClick={() => onChangeProfileOverride("auto")}
                    className="h-[24px] px-[8px] rounded-[6px] border text-[10.5px] font-semibold shrink-0 transition-all hover:brightness-110 cursor-pointer"
                    style={{
                      backgroundColor: "rgba(245, 158, 11, 0.16)",
                      borderColor: "rgba(251, 191, 36, 0.45)",
                      color: "#fbbf24",
                    }}
                  >
                    자동 복원
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => onChangeProfileOverride("zena")}
                  className="w-full h-[28px] px-[8px] rounded-[7px] bg-[var(--dsh-surface-subtle)] hover:bg-[var(--dsh-surface-hover)] border border-[var(--dsh-border-subtle)] text-[11px] font-semibold text-[var(--dsh-text-primary)] flex items-center justify-center gap-[5px] transition-colors cursor-pointer"
                >
                  <IconWorkflow size={12} />
                  <span>이 대화만 🚀 zena 풀 툴셋 임시 전환</span>
                </button>
              )}
            </div>
          )}

          {onChangeProfileOverride && !isSelectedLocal && isSelectedOverridden && (
            <div className="flex items-center justify-between gap-[6px]">
              <span
                className="text-[10.5px] font-medium truncate"
                style={{ color: "#fbbf24" }}
              >
                수동 오버라이드 적용 중
              </span>
              <button
                type="button"
                onClick={() => onChangeProfileOverride("auto")}
                className="h-[24px] px-[8px] rounded-[6px] border text-[10.5px] font-semibold shrink-0 transition-all hover:brightness-110 cursor-pointer"
                style={{
                  backgroundColor: "rgba(245, 158, 11, 0.16)",
                  borderColor: "rgba(251, 191, 36, 0.45)",
                  color: "#fbbf24",
                }}
              >
                자동 복원
              </button>
            </div>
          )}

          {onOpenMcpTab && (
            <button
              type="button"
              onClick={onOpenMcpTab}
              className="text-[10.5px] text-[var(--dsh-text-muted)] hover:text-[var(--dsh-text-primary)] flex items-center justify-end gap-[4px] transition-colors cursor-pointer"
            >
              <IconMcp size={11} />
              <span>MCP 허브에서 툴 구성 변경 ↗</span>
            </button>
          )}
        </div>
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
            const defaultModelProfile = getHermesProfileForModel(m.id);
            const modelProfile = isSelected
              ? getHermesProfileForModel(m.id, profileOverride)
              : defaultModelProfile;
            const isModelOverridden =
              isSelected &&
              profileOverride !== "auto" &&
              profileOverride !== defaultModelProfile;
            const caps = getCapabilitiesForProfile(modelProfile);
            const allCapChips = [...caps.toolsets, ...caps.mcpIds];
            const visibleChips = allCapChips.slice(0, 4);
            const extraChipCount = Math.max(0, allCapChips.length - 4);
            const isExpanded = Boolean(expandedIds[m.id]);

            return (
              <div
                key={m.id}
                onClick={() => onSelectModel(m.id)}
                className={`rounded-[12px] border cursor-pointer transition-all flex flex-col ${
                  isExpanded ? "p-[12px] gap-[6px]" : "px-[11px] py-[9px]"
                } ${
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
                <div className="flex items-center justify-between gap-[6px]">
                  <span
                    className={`font-semibold text-[12.5px] leading-snug min-w-0 ${
                      isExpanded ? "break-words" : "truncate"
                    }`}
                    style={{
                      color: isSelected
                        ? "var(--zena-pink, #ff5c8a)"
                        : "var(--dsh-text-primary)",
                    }}
                  >
                    {cleanName}
                  </span>

                  <div className="flex items-center gap-[5px] shrink-0">
                    {isSelected ? (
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
                    ) : (
                      !isExpanded && (
                        <span
                          className={`font-mono text-[9.5px] font-semibold px-[6px] py-[1px] rounded-[5px] border shrink-0 ${provider.toneClass}`}
                        >
                          {provider.label}
                        </span>
                      )
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleExpand(m.id);
                      }}
                      className="w-[22px] h-[22px] rounded-[6px] flex items-center justify-center border border-[var(--dsh-border-subtle)] bg-[var(--dsh-surface-subtle)] text-[var(--dsh-text-muted)] hover:text-[var(--dsh-text-primary)] hover:bg-[var(--dsh-surface-hover)] transition-colors cursor-pointer shrink-0"
                      title={isExpanded ? "상세 정보 접기" : "상세 정보 펼치기"}
                      aria-expanded={isExpanded}
                    >
                      <span
                        className="flex items-center justify-center"
                        style={{
                          transform: isExpanded ? "rotate(180deg)" : "rotate(0deg)",
                          transition: "transform 150ms ease",
                        }}
                      >
                        <IconChevronDown size={12} />
                      </span>
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <>
                    <p className="text-[11px] text-[var(--dsh-text-secondary)] leading-relaxed">
                      {m.description || "Hermes 라우팅 모델 별칭"}
                    </p>

                    <div className="pt-[6px] border-t border-[var(--dsh-border-subtle)] flex items-center justify-between gap-[6px]">
                      <span className="text-[10.5px] font-mono text-[var(--dsh-text-muted)] truncate">
                        {m.id}
                      </span>
                      <div className="flex items-center gap-[4px] shrink-0">
                        <span
                          className="font-mono text-[9.5px] font-semibold px-[6px] py-[1px] rounded-[5px] border"
                          style={
                            isModelOverridden
                              ? {
                                  backgroundColor: "rgba(245, 158, 11, 0.16)",
                                  borderColor: "rgba(251, 191, 36, 0.45)",
                                  color: "#fbbf24",
                                }
                              : modelProfile === "zena-fast"
                              ? {
                                  backgroundColor: "rgba(16, 185, 129, 0.14)",
                                  borderColor: "rgba(52, 211, 153, 0.42)",
                                  color: "#34d399",
                                }
                              : {
                                  backgroundColor: "rgba(139, 92, 246, 0.14)",
                                  borderColor: "rgba(167, 139, 250, 0.42)",
                                  color: "#a78bfa",
                                }
                          }
                        >
                          {modelProfile === "zena-fast" ? "⚡ zena-fast" : "🚀 zena"}
                          {isModelOverridden ? " · 수동" : ""}
                        </span>
                        <span
                          className={`font-mono text-[9.5px] font-semibold px-[6px] py-[1px] rounded-[5px] border shrink-0 ${provider.toneClass}`}
                        >
                          {provider.label}
                        </span>
                      </div>
                    </div>

                    {/* 활성 툴셋 + MCP 미니 칩 행 */}
                    <div
                      className="flex flex-wrap items-center gap-[4px]"
                      title={`툴셋: ${caps.toolsets.join(", ") || "없음"} | MCP: ${caps.mcpIds.join(", ") || "없음"}`}
                    >
                      <IconCpu size={11} className="text-[var(--dsh-text-muted)] shrink-0" />
                      {visibleChips.map((chip) => {
                        const isMcp = caps.mcpIds.includes(chip);
                        return (
                          <span
                            key={chip}
                            className={`px-[5px] py-[1px] rounded-[4px] text-[9.5px] font-mono border ${
                              isMcp
                                ? ""
                                : "bg-[var(--dsh-surface-subtle)] text-[var(--dsh-text-secondary)] border-[var(--dsh-border-subtle)]"
                            }`}
                            style={
                              isMcp
                                ? {
                                    backgroundColor: "rgba(16, 185, 129, 0.14)",
                                    borderColor: "rgba(52, 211, 153, 0.4)",
                                    color: "#34d399",
                                  }
                                : undefined
                            }
                          >
                            {chip}
                          </span>
                        );
                      })}
                      {extraChipCount > 0 && (
                        <span className="px-[5px] py-[1px] rounded-[4px] text-[9.5px] font-mono bg-[var(--dsh-surface-subtle)] text-[var(--dsh-text-muted)] border border-[var(--dsh-border-subtle)]">
                          +{extraChipCount}
                        </span>
                      )}
                    </div>
                  </>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
