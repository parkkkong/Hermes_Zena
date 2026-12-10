import React, { useMemo, useState } from "react";
import { Artifact, McpServer, NewMcpServerInput } from "@/types/workspace";
import {
  IconCheck,
  IconChevronDown,
  IconCpu,
  IconInfo,
  IconPlug,
  IconPlus,
  IconRefresh,
  IconRotateCcw,
  IconTrash,
  IconX,
} from "./SidebarIcons";
import {
  SidebarEmptyState,
  SidebarPanelHeader,
  SidebarSearchInput,
} from "./SidebarPrimitives";

type Props = {
  mcpServers: McpServer[];
  isLoading?: boolean;
  needsReload?: boolean;
  isReloading?: boolean;
  busyServerId?: string | null;
  onToggleMcpProfile: (
    id: string,
    profile: "zena" | "zena-fast",
    enabled: boolean
  ) => Promise<void> | void;
  onAddMcpServer: (input: NewMcpServerInput) => Promise<void>;
  onDeleteMcpServer: (id: string) => Promise<void> | void;
  onRefreshMcpServers: () => Promise<void> | void;
  onReloadGateway: () => Promise<void> | void;
  /** zenos-self-ops-mcp 노드 헬스 카드를 아티팩트 캔버스(가운데 영역)에 띄운다 */
  onOpenHealthView?: (artifact: Artifact) => void;
};

type AddPresetKey = "suno-stdio" | "suno-sse" | "custom";

function parseKeyValueLines(
  raw: string,
  separator: "=" | ":"
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const idx = trimmed.indexOf(separator);
    if (idx <= 0) continue;
    const key = trimmed.slice(0, idx).trim();
    const val = trimmed.slice(idx + 1).trim();
    if (key) {
      result[key] = val;
    }
  }
  return result;
}

export const McpPanel = ({
  mcpServers,
  isLoading = false,
  needsReload = false,
  isReloading = false,
  busyServerId = null,
  onToggleMcpProfile,
  onAddMcpServer,
  onDeleteMcpServer,
  onRefreshMcpServers,
  onReloadGateway,
  onOpenHealthView,
}: Props) => {
  const [searchQuery, setSearchQuery] = useState("");
  const [isHealthLoading, setIsHealthLoading] = useState(false);

  const handleOpenHealthView = async () => {
    if (!onOpenHealthView) return;
    setIsHealthLoading(true);
    try {
      const res = await fetch("/api/zenos/health-brief");
      const data = await res.json();
      onOpenHealthView({
        id: "zenos-health-view",
        title: data.title,
        type: "html",
        content: data.html,
        createdAt: new Date().toISOString(),
        metadata: { description: "zenos-self-ops-mcp 노드 헬스 현황" },
      });
    } catch (error) {
      console.error("[McpPanel] 노드 헬스 뷰 조회 실패:", error);
    } finally {
      setIsHealthLoading(false);
    }
  };

  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const toggleExpand = (id: string) =>
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [preset, setPreset] = useState<AddPresetKey>("suno-stdio");
  const [serverId, setServerId] = useState("suno");
  const [displayName, setDisplayName] = useState("Suno Music MCP");
  const [description, setDescription] = useState("Suno AI 음악 생성 및 트랙 관리 MCP");
  const [transportType, setTransportType] = useState<"stdio" | "sse">("stdio");
  const [command, setCommand] = useState("npx");
  const [argsText, setArgsText] = useState("-y\nsuno-mcp");
  const [envText, setEnvText] = useState("SUNO_COOKIE=");
  const [url, setUrl] = useState("https://api.suno.com/mcp");
  const [headersText, setHeadersText] = useState("");
  const [useOAuth, setUseOAuth] = useState(false);
  const [timeoutSec, setTimeoutSec] = useState("180");
  const [enableZena, setEnableZena] = useState(true);
  const [enableZenaFast, setEnableZenaFast] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const connectedCount = mcpServers.filter((m) => m.status === "connected").length;

  const filteredServers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return mcpServers;
    return mcpServers.filter(
      (s) =>
        s.id.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        s.tools.some((t) => t.name.toLowerCase().includes(q))
    );
  }, [mcpServers, searchQuery]);

  const applyPreset = (key: AddPresetKey) => {
    setPreset(key);
    setFormError(null);
    if (key === "suno-stdio") {
      setServerId("suno");
      setDisplayName("Suno Music MCP");
      setDescription("Suno AI 음악 생성 및 트랙 관리 MCP");
      setTransportType("stdio");
      setCommand("npx");
      setArgsText("-y\nsuno-mcp");
      setEnvText("SUNO_COOKIE=");
      setUseOAuth(false);
      setTimeoutSec("180");
      setEnableZena(true);
      setEnableZenaFast(true);
    } else if (key === "suno-sse") {
      setServerId("suno");
      setDisplayName("Suno Music MCP");
      setDescription("Suno AI 공식 음악 생성 및 트랙 관리 MCP (OAuth)");
      setTransportType("sse");
      setUrl("https://api.suno.com/mcp");
      setHeadersText("");
      setUseOAuth(true);
      setTimeoutSec("180");
      setEnableZena(true);
      setEnableZenaFast(true);
    } else {
      setServerId("");
      setDisplayName("");
      setDescription("");
      setTransportType("stdio");
      setCommand("uvx");
      setArgsText("");
      setEnvText("");
      setUrl("");
      setHeadersText("");
      setUseOAuth(false);
      setTimeoutSec("120");
      setEnableZena(true);
      setEnableZenaFast(false);
    }
  };

  const openAddModal = () => {
    applyPreset("suno-sse");
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanId = serverId.trim();
    if (!/^[a-zA-Z0-9_-]{2,48}$/.test(cleanId)) {
      setFormError("서버 ID는 영문/숫자/하이픈(-)/언더스코어(_) 2~48자여야 합니다.");
      return;
    }

    if (transportType === "stdio" && !command.trim()) {
      setFormError("STDIO 방식에서는 실행 명령(command)을 입력해야 합니다.");
      return;
    }
    if (
      transportType === "sse" &&
      (!url.trim() || (!url.trim().startsWith("http://") && !url.trim().startsWith("https://")))
    ) {
      setFormError("SSE/HTTP 방식에서는 http:// 또는 https:// URL을 입력해야 합니다.");
      return;
    }

    const parsedArgs = argsText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    const parsedEnv = parseKeyValueLines(envText, "=");
    const parsedHeaders = parseKeyValueLines(headersText, ":");
    const parsedTimeout = Number(timeoutSec);

    setIsSubmitting(true);
    try {
      await onAddMcpServer({
        id: cleanId,
        name: displayName.trim() || undefined,
        description: description.trim() || undefined,
        type: transportType,
        command: transportType === "stdio" ? command.trim() : undefined,
        args: transportType === "stdio" ? parsedArgs : undefined,
        env: transportType === "stdio" && Object.keys(parsedEnv).length > 0 ? parsedEnv : undefined,
        url: transportType === "sse" ? url.trim() : undefined,
        headers:
          transportType === "sse" && Object.keys(parsedHeaders).length > 0
            ? parsedHeaders
            : undefined,
        auth: transportType === "sse" && useOAuth ? "oauth" : undefined,
        timeout: Number.isFinite(parsedTimeout) && parsedTimeout > 0 ? parsedTimeout : undefined,
        enableZena,
        enableZenaFast,
      });
      setIsModalOpen(false);
    } catch (err: any) {
      setFormError(err?.message || "MCP 서버 등록에 실패했습니다.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col h-full bg-transparent relative">
      <SidebarPanelHeader
        title="MCP 허브"
        count={`${connectedCount}/${mcpServers.length}`}
        subtitle="Hermes 프로토콜 · 모델 티어별 연동"
        action={
          <div className="flex items-center gap-[6px]">
            <button
              type="button"
              onClick={() => onRefreshMcpServers()}
              disabled={isLoading}
              className="w-[26px] h-[26px] rounded-[7px] bg-[var(--dsh-surface-subtle)] border border-[var(--dsh-border-subtle)] text-[var(--dsh-text-secondary)] hover:text-[var(--dsh-text-primary)] hover:bg-[var(--dsh-surface-hover)] flex items-center justify-center transition-all cursor-pointer disabled:opacity-50"
              title="Hermes MCP 목록 새로고침"
            >
              <IconRefresh size={13} className={isLoading ? "animate-spin" : ""} />
            </button>
            {onOpenHealthView && (
              <button
                type="button"
                onClick={handleOpenHealthView}
                disabled={isHealthLoading}
                className="h-[26px] px-[8px] rounded-[7px] text-[11px] font-medium bg-[var(--dsh-surface-subtle)] border border-[var(--dsh-border-subtle)] text-[var(--dsh-text-secondary)] hover:text-[var(--dsh-text-primary)] hover:bg-[var(--dsh-surface-hover)] flex items-center gap-1 transition-all active:scale-95 cursor-pointer disabled:opacity-50"
                title="zenos 노드 헬스 현황을 가운데 캔버스에 띄웁니다"
              >
                <IconCpu size={12} />
                <span>노드 상태</span>
              </button>
            )}
            <button
              type="button"
              onClick={openAddModal}
              className="h-[26px] px-[8px] rounded-[7px] text-[11px] font-semibold flex items-center gap-1 transition-all active:scale-95 cursor-pointer hover:brightness-110"
              style={{
                border: "1px solid var(--zena-pink-border, rgba(255,92,138,0.45))",
                backgroundColor: "var(--zena-pink-bg, rgba(255,92,138,0.12))",
                color: "var(--zena-pink, #ff5c8a)",
              }}
            >
              <IconPlus size={12} />
              <span>추가</span>
            </button>
          </div>
        }
      />

      {needsReload && (
        <div
          className="mx-[10px] mt-[8px] px-[10px] py-[8px] rounded-[10px] flex items-center justify-between gap-[8px]"
          style={{
            backgroundColor: "var(--zena-pink-bg, rgba(255,92,138,0.12))",
            border: "1px solid var(--zena-pink-border, rgba(255,92,138,0.35))",
          }}
        >
          <span className="text-[11px] text-[var(--dsh-text-primary)] leading-snug">
            설정이 변경됨 · 게이트웨이 반영 필요
          </span>
          <button
            type="button"
            onClick={() => onReloadGateway()}
            disabled={isReloading}
            className="h-[24px] px-[8px] rounded-[6px] text-[10.5px] font-semibold text-white shrink-0 flex items-center gap-1 transition-all cursor-pointer disabled:opacity-60"
            style={{ backgroundColor: "var(--zena-pink, #ff5c8a)" }}
          >
            <IconRotateCcw size={11} className={isReloading ? "animate-spin" : ""} />
            <span>{isReloading ? "재기동 중…" : "지금 반영"}</span>
          </button>
        </div>
      )}

      {mcpServers.length > 3 && (
        <div className="px-[10px] pt-[8px] shrink-0">
          <SidebarSearchInput
            value={searchQuery}
            onChange={setSearchQuery}
            placeholder="MCP 서버·도구 검색..."
          />
        </div>
      )}

      <div
        className="flex-1 overflow-y-auto scroll-hidden p-[10px] flex flex-col gap-[8px]"
        style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
      >
        {filteredServers.length === 0 ? (
          <SidebarEmptyState
            icon={<IconPlug size={18} />}
            title={
              isLoading
                ? "Hermes MCP 목록 불러오는 중..."
                : mcpServers.length === 0
                ? "등록된 MCP 서버가 없습니다"
                : "검색 결과가 없습니다"
            }
            description={
              mcpServers.length === 0
                ? "우측 상단 '+ 추가' 버튼으로 Suno 등 새 MCP 서버를 등록할 수 있습니다."
                : "다른 키워드로 다시 검색해 보세요."
            }
          />
        ) : (
          filteredServers.map((server) => {
            const isZenaOn = Boolean(server.profiles?.zena);
            const isFastOn = Boolean(server.profiles?.zenaFast);
            const isConnected = isZenaOn || isFastOn;
            const isHeavy = server.weight === "heavy";
            const isBusy = busyServerId === server.id;
            const isExpanded = Boolean(expandedIds[server.id]);

            const commandLine =
              server.type === "sse"
                ? server.url || server.endpoint || ""
                : [server.command, ...(server.args || [])].filter(Boolean).join(" ");

            return (
              <div
                key={server.id}
                className={`rounded-[12px] bg-[var(--dsh-card-bg)] border border-[var(--dsh-border-subtle)] hover:border-[var(--dsh-border)] transition-all flex flex-col ${
                  isExpanded ? "p-[12px] gap-[8px]" : "px-[11px] py-[9px]"
                }`}
              >
                {/* 요약 행: 상태 · 이름 · 연결 프로필 · 툴 수 · 펼치기 */}
                <div
                  className="flex items-center justify-between gap-[6px] cursor-pointer"
                  onClick={() => toggleExpand(server.id)}
                >
                  <div className="flex items-center gap-[7px] min-w-0">
                    <span
                      className="w-[7px] h-[7px] rounded-[9999px] shrink-0"
                      style={{
                        backgroundColor: isConnected ? "#34d399" : "var(--dsh-text-muted)",
                        boxShadow: isConnected ? "0 0 8px rgba(52, 211, 153, 0.75)" : undefined,
                      }}
                    />
                    <span
                      className={`font-semibold text-[12.5px] leading-snug text-[var(--dsh-text-primary)] min-w-0 ${
                        isExpanded ? "break-words" : "truncate"
                      }`}
                      title={server.id}
                    >
                      {server.name}
                    </span>
                  </div>

                  <div className="flex items-center gap-[4px] shrink-0">
                    {!isExpanded && (
                      <>
                        {isFastOn && (
                          <span
                            className="font-mono text-[9.5px] font-semibold px-[5px] py-[1px] rounded-[5px] border"
                            style={{
                              backgroundColor: "rgba(16, 185, 129, 0.14)",
                              borderColor: "rgba(52, 211, 153, 0.42)",
                              color: "#34d399",
                            }}
                            title="로컬 (zena-fast) 연결됨"
                          >
                            fast
                          </span>
                        )}
                        {isZenaOn && (
                          <span
                            className="font-mono text-[9.5px] font-semibold px-[5px] py-[1px] rounded-[5px] border"
                            style={{
                              backgroundColor: "var(--zena-pink-bg, rgba(255,92,138,0.12))",
                              borderColor: "var(--zena-pink-border, rgba(255,92,138,0.45))",
                              color: "var(--zena-pink, #ff5c8a)",
                            }}
                            title="외부 (zena) 연결됨"
                          >
                            zena
                          </span>
                        )}
                        {server.tools.length > 0 && (
                          <span className="font-mono text-[9.5px] px-[5px] py-[1px] rounded-[5px] bg-[var(--dsh-surface-subtle)] border border-[var(--dsh-border-subtle)] text-[var(--dsh-text-muted)]">
                            툴 {server.tools.length}
                          </span>
                        )}
                      </>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleExpand(server.id);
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
                    <div className="flex items-start justify-between gap-[6px]">
                      <p className="text-[11px] text-[var(--dsh-text-secondary)] leading-relaxed">
                        {server.description}
                      </p>
                      <div className="flex items-center gap-[4px] shrink-0">
                        {isHeavy && (
                          <span
                            className="text-[9.5px] font-mono px-[5px] py-[1px] rounded-[5px] border"
                            style={{
                              backgroundColor: "rgba(245, 158, 11, 0.14)",
                              borderColor: "rgba(251, 191, 36, 0.38)",
                              color: "#fbbf24",
                            }}
                            title="툴 개수가 많아 외부 모델(zena) 전용 권장"
                          >
                            대용량
                          </span>
                        )}
                        <span className="text-[9.5px] font-mono px-[6px] py-[1px] rounded-[5px] bg-[var(--dsh-surface-subtle)] border border-[var(--dsh-border-subtle)] text-[var(--dsh-text-muted)] uppercase">
                          {server.type}
                        </span>
                      </div>
                    </div>

                    {server.tools.length > 0 && (
                      <div className="flex flex-col gap-[3px]">
                        {server.tools.map((tool) => (
                          <div key={tool.name} className="flex items-baseline justify-between gap-[6px] min-w-0">
                            <span className="font-mono text-[10px] text-[var(--dsh-text-secondary)] truncate min-w-0">
                              {tool.name}
                            </span>
                            {tool.description && (
                              <span className="text-[10px] text-[var(--dsh-text-muted)] truncate shrink-0 max-w-[50%]">
                                {tool.description}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {commandLine && (
                      <div className="px-[8px] py-[6px] rounded-[8px] bg-[var(--dsh-surface-subtle)] border border-[var(--dsh-border-subtle)] text-[10px] font-mono text-[var(--dsh-text-secondary)] flex flex-col gap-[2px]">
                        <div className="truncate" title={commandLine}>
                          {server.type === "sse" ? "URL: " : "CMD: "}
                          {commandLine}
                        </div>
                        {((server.envKeys && server.envKeys.length > 0) ||
                          (server.headerKeys && server.headerKeys.length > 0)) && (
                          <div className="truncate text-[var(--dsh-text-muted)]">
                            {server.envKeys && server.envKeys.length > 0
                              ? `ENV: ${server.envKeys.join(", ")}`
                              : `HDR: ${server.headerKeys?.join(", ")}`}
                          </div>
                        )}
                      </div>
                    )}

                    {isHeavy && isFastOn && (
                      <div
                        className="flex items-start gap-[5px] px-[8px] py-[5px] rounded-[7px] border text-[10.5px] leading-snug"
                        style={{
                          backgroundColor: "rgba(245, 158, 11, 0.12)",
                          borderColor: "rgba(251, 191, 36, 0.35)",
                          color: "#fcd34d",
                        }}
                      >
                        <IconInfo size={12} className="shrink-0 mt-[1.5px]" />
                        <span>툴이 많아 20~30B 로컬 모델은 느려지거나 루프가 돌 수 있습니다.</span>
                      </div>
                    )}

                    <div className="flex items-center gap-[6px] pt-[6px] border-t border-[var(--dsh-border-subtle)]">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onToggleMcpProfile(server.id, "zena-fast", !isFastOn)}
                        className={`flex-1 h-[26px] px-[8px] rounded-[7px] text-[10.5px] font-semibold border transition-all cursor-pointer active:scale-95 flex items-center justify-center gap-[4px] disabled:opacity-50 ${
                          isFastOn
                            ? ""
                            : "bg-[var(--dsh-surface-subtle)] text-[var(--dsh-text-muted)] border-[var(--dsh-border-subtle)] hover:text-[var(--dsh-text-primary)] hover:bg-[var(--dsh-surface-hover)]"
                        }`}
                        style={
                          isFastOn
                            ? {
                                backgroundColor: "rgba(16, 185, 129, 0.14)",
                                borderColor: "rgba(52, 211, 153, 0.5)",
                                color: "#34d399",
                              }
                            : undefined
                        }
                        title="로컬 20~30B 모델(zena-fast)에 연결 토글"
                      >
                        {isFastOn && <IconCheck size={11} />}
                        <span>로컬 (fast)</span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onToggleMcpProfile(server.id, "zena", !isZenaOn)}
                        className={`flex-1 h-[26px] px-[8px] rounded-[7px] text-[10.5px] font-semibold border transition-all cursor-pointer active:scale-95 flex items-center justify-center gap-[4px] disabled:opacity-50 ${
                          isZenaOn
                            ? ""
                            : "bg-[var(--dsh-surface-subtle)] text-[var(--dsh-text-muted)] border-[var(--dsh-border-subtle)] hover:text-[var(--dsh-text-primary)] hover:bg-[var(--dsh-surface-hover)]"
                        }`}
                        style={
                          isZenaOn
                            ? {
                                backgroundColor: "var(--zena-pink-bg, rgba(255,92,138,0.12))",
                                borderColor: "var(--zena-pink-border, rgba(255,92,138,0.45))",
                                color: "var(--zena-pink, #ff5c8a)",
                              }
                            : undefined
                        }
                        title="외부/워크플로 모델(zena)에 연결 토글"
                      >
                        {isZenaOn && <IconCheck size={11} />}
                        <span>외부 (zena)</span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          if (
                            window.confirm(
                              `'${server.name}' (${server.id}) MCP 서버를 Hermes 설정에서 삭제할까요?`
                            )
                          ) {
                            onDeleteMcpServer(server.id);
                          }
                        }}
                        className="w-[26px] h-[26px] rounded-[7px] flex items-center justify-center border border-[var(--dsh-border-subtle)] bg-[var(--dsh-surface-subtle)] text-[var(--dsh-text-muted)] hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer disabled:opacity-40 shrink-0"
                        title="MCP 서버 삭제"
                      >
                        <IconTrash size={12} />
                      </button>
                    </div>
                  </>
                )}
              </div>
            );
          })
        )}
      </div>

      {isModalOpen && (
        <div className="absolute inset-0 bg-black/60 backdrop-blur-sm z-30 p-[12px] flex flex-col justify-center">
          <form
            onSubmit={handleSubmit}
            className="bg-[var(--dsh-sidebar-bg)] border border-[var(--dsh-border)] rounded-[14px] p-[14px] flex flex-col gap-[9px] shadow-2xl max-h-full overflow-y-auto scroll-hidden"
            style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
          >
            <div className="flex items-center justify-between border-b border-[var(--dsh-border-subtle)] pb-[8px]">
              <span className="font-bold text-[13px] text-[var(--dsh-text-primary)]">
                새 Hermes MCP 서버 등록
              </span>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="w-[24px] h-[24px] rounded-[6px] flex items-center justify-center text-[var(--dsh-text-muted)] hover:text-[var(--dsh-text-primary)] hover:bg-[var(--dsh-surface-hover)]"
              >
                <IconX size={13} />
              </button>
            </div>

            <div className="flex flex-wrap gap-[5px]">
              {(
                [
                  { id: "suno-stdio", label: "Suno (STDIO)" },
                  { id: "suno-sse", label: "Suno (SSE)" },
                  { id: "custom", label: "직접 입력" },
                ] as const
              ).map((item) => {
                const active = preset === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => applyPreset(item.id)}
                    className={`h-[24px] px-[8px] rounded-[6px] text-[10.5px] font-semibold border transition-all cursor-pointer ${
                      active
                        ? ""
                        : "bg-[var(--dsh-surface-subtle)] border-[var(--dsh-border-subtle)] text-[var(--dsh-text-secondary)] hover:text-[var(--dsh-text-primary)]"
                    }`}
                    style={
                      active
                        ? {
                            backgroundColor: "var(--zena-pink-bg, rgba(255,92,138,0.12))",
                            borderColor: "var(--zena-pink-border, rgba(255,92,138,0.45))",
                            color: "var(--zena-pink, #ff5c8a)",
                          }
                        : undefined
                    }
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-[6px]">
              <div className="flex flex-col gap-[3px]">
                <label className="text-[10px] font-medium text-[var(--dsh-text-secondary)]">
                  서버 ID *
                </label>
                <input
                  type="text"
                  placeholder="suno"
                  value={serverId}
                  onChange={(e) => setServerId(e.target.value)}
                  className="px-[9px] py-[6px] bg-[var(--dsh-input-bg)] border border-[var(--dsh-border-subtle)] rounded-[8px] text-[11.5px] font-mono text-[var(--dsh-text-primary)] placeholder-[var(--dsh-text-muted)] focus:outline-none focus:border-[var(--zena-pink-border)]"
                />
              </div>
              <div className="flex flex-col gap-[3px]">
                <label className="text-[10px] font-medium text-[var(--dsh-text-secondary)]">
                  표시 이름
                </label>
                <input
                  type="text"
                  placeholder="Suno Music MCP"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="px-[9px] py-[6px] bg-[var(--dsh-input-bg)] border border-[var(--dsh-border-subtle)] rounded-[8px] text-[11.5px] text-[var(--dsh-text-primary)] placeholder-[var(--dsh-text-muted)] focus:outline-none focus:border-[var(--zena-pink-border)]"
                />
              </div>
            </div>

            <div className="flex flex-col gap-[3px]">
              <label className="text-[10px] font-medium text-[var(--dsh-text-secondary)]">
                설명
              </label>
              <input
                type="text"
                placeholder="MCP 서버 용도 설명"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="px-[9px] py-[6px] bg-[var(--dsh-input-bg)] border border-[var(--dsh-border-subtle)] rounded-[8px] text-[11.5px] text-[var(--dsh-text-primary)] placeholder-[var(--dsh-text-muted)] focus:outline-none focus:border-[var(--zena-pink-border)]"
              />
            </div>

            <div className="grid grid-cols-2 gap-[6px]">
              <div className="flex flex-col gap-[3px]">
                <label className="text-[10px] font-medium text-[var(--dsh-text-secondary)]">
                  전송 방식
                </label>
                <div className="flex gap-[4px]">
                  {(["stdio", "sse"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTransportType(t)}
                      className={`flex-1 h-[28px] rounded-[7px] text-[11px] font-mono uppercase border transition-all cursor-pointer ${
                        transportType === t
                          ? "bg-[var(--dsh-surface-hover)] text-[var(--dsh-text-primary)] border-[var(--dsh-border)] font-semibold"
                          : "bg-[var(--dsh-surface-subtle)] text-[var(--dsh-text-muted)] border-[var(--dsh-border-subtle)]"
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex flex-col gap-[3px]">
                <label className="text-[10px] font-medium text-[var(--dsh-text-secondary)]">
                  타임아웃 (초)
                </label>
                <input
                  type="number"
                  min={10}
                  value={timeoutSec}
                  onChange={(e) => setTimeoutSec(e.target.value)}
                  className="px-[9px] py-[5px] bg-[var(--dsh-input-bg)] border border-[var(--dsh-border-subtle)] rounded-[8px] text-[11.5px] font-mono text-[var(--dsh-text-primary)] focus:outline-none focus:border-[var(--zena-pink-border)]"
                />
              </div>
            </div>

            {transportType === "stdio" ? (
              <>
                <div className="flex flex-col gap-[3px]">
                  <label className="text-[10px] font-medium text-[var(--dsh-text-secondary)]">
                    실행 명령 (command) *
                  </label>
                  <input
                    type="text"
                    placeholder="npx / uvx / python.exe"
                    value={command}
                    onChange={(e) => setCommand(e.target.value)}
                    className="px-[9px] py-[6px] bg-[var(--dsh-input-bg)] border border-[var(--dsh-border-subtle)] rounded-[8px] text-[11.5px] font-mono text-[var(--dsh-text-primary)] placeholder-[var(--dsh-text-muted)] focus:outline-none focus:border-[var(--zena-pink-border)]"
                  />
                </div>
                <div className="flex flex-col gap-[3px]">
                  <label className="text-[10px] font-medium text-[var(--dsh-text-secondary)]">
                    인자 (args, 줄바꿈 구분)
                  </label>
                  <textarea
                    rows={2}
                    placeholder="-y&#10;suno-mcp"
                    value={argsText}
                    onChange={(e) => setArgsText(e.target.value)}
                    className="px-[9px] py-[6px] bg-[var(--dsh-input-bg)] border border-[var(--dsh-border-subtle)] rounded-[8px] text-[11px] font-mono text-[var(--dsh-text-primary)] placeholder-[var(--dsh-text-muted)] focus:outline-none focus:border-[var(--zena-pink-border)] resize-none"
                  />
                </div>
                <div className="flex flex-col gap-[3px]">
                  <label className="text-[10px] font-medium text-[var(--dsh-text-secondary)]">
                    환경변수 (KEY=VALUE, 줄바꿈 구분)
                  </label>
                  <textarea
                    rows={2}
                    placeholder="SUNO_COOKIE=..."
                    value={envText}
                    onChange={(e) => setEnvText(e.target.value)}
                    className="px-[9px] py-[6px] bg-[var(--dsh-input-bg)] border border-[var(--dsh-border-subtle)] rounded-[8px] text-[11px] font-mono text-[var(--dsh-text-primary)] placeholder-[var(--dsh-text-muted)] focus:outline-none focus:border-[var(--zena-pink-border)] resize-none"
                  />
                </div>
              </>
            ) : (
              <>
                <div className="flex flex-col gap-[3px]">
                  <label className="text-[10px] font-medium text-[var(--dsh-text-secondary)]">
                    SSE/HTTP URL *
                  </label>
                  <input
                    type="text"
                    placeholder="http://127.0.0.1:3001/sse"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    className="px-[9px] py-[6px] bg-[var(--dsh-input-bg)] border border-[var(--dsh-border-subtle)] rounded-[8px] text-[11.5px] font-mono text-[var(--dsh-text-primary)] placeholder-[var(--dsh-text-muted)] focus:outline-none focus:border-[var(--zena-pink-border)]"
                  />
                </div>
                <div className="flex flex-col gap-[3px]">
                  <label className="text-[10px] font-medium text-[var(--dsh-text-secondary)]">
                    헤더 (Key: Value, 줄바꿈 구분)
                  </label>
                  <textarea
                    rows={2}
                    placeholder="Authorization: Bearer ..."
                    value={headersText}
                    onChange={(e) => setHeadersText(e.target.value)}
                    className="px-[9px] py-[6px] bg-[var(--dsh-input-bg)] border border-[var(--dsh-border-subtle)] rounded-[8px] text-[11px] font-mono text-[var(--dsh-text-primary)] placeholder-[var(--dsh-text-muted)] focus:outline-none focus:border-[var(--zena-pink-border)] resize-none"
                  />
                </div>
              </>
            )}

            <div className="flex flex-col gap-[4px] pt-[2px]">
              <span className="text-[10px] font-medium text-[var(--dsh-text-secondary)]">
                활성화할 Hermes 프로필
              </span>
              <div className="grid grid-cols-2 gap-[6px]">
                <button
                  type="button"
                  onClick={() => setEnableZenaFast((v) => !v)}
                  className={`h-[28px] px-[8px] rounded-[7px] text-[10.5px] font-semibold border transition-all cursor-pointer flex items-center justify-center gap-1 ${
                    enableZenaFast
                      ? "bg-emerald-500/12 text-emerald-400 border-emerald-500/30"
                      : "bg-[var(--dsh-surface-subtle)] text-[var(--dsh-text-muted)] border-[var(--dsh-border-subtle)]"
                  }`}
                >
                  {enableZenaFast && <IconCheck size={11} />}
                  <span>로컬 (zena-fast)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEnableZena((v) => !v)}
                  className={`h-[28px] px-[8px] rounded-[7px] text-[10.5px] font-semibold border transition-all cursor-pointer flex items-center justify-center gap-1 ${
                    enableZena
                      ? ""
                      : "bg-[var(--dsh-surface-subtle)] text-[var(--dsh-text-muted)] border-[var(--dsh-border-subtle)]"
                  }`}
                  style={
                    enableZena
                      ? {
                          backgroundColor: "var(--zena-pink-bg, rgba(255,92,138,0.12))",
                          borderColor: "var(--zena-pink-border, rgba(255,92,138,0.45))",
                          color: "var(--zena-pink, #ff5c8a)",
                        }
                      : undefined
                  }
                >
                  {enableZena && <IconCheck size={11} />}
                  <span>외부 (zena)</span>
                </button>
              </div>
              {enableZenaFast && (
                <span className="text-[10px] text-[var(--dsh-text-muted)]">
                  ※ 로컬 프로필 연결 시 1단계 직통 호출(`tool_search: off`)이 자동 유지됩니다.
                </span>
              )}
            </div>

            {formError && (
              <div className="px-[8px] py-[6px] rounded-[7px] bg-rose-500/10 border border-rose-500/30 text-[11px] text-rose-400">
                {formError}
              </div>
            )}

            <div className="flex items-center justify-end gap-[6px] pt-[4px]">
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="h-[30px] px-[12px] rounded-[8px] bg-[var(--dsh-surface-subtle)] hover:bg-[var(--dsh-surface-hover)] text-[var(--dsh-text-secondary)] text-[11.5px] font-medium cursor-pointer"
              >
                취소
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="h-[30px] px-[14px] rounded-[8px] font-semibold text-[11.5px] text-white cursor-pointer disabled:opacity-60"
                style={{ backgroundColor: "var(--zena-pink, #ff5c8a)" }}
              >
                {isSubmitting ? "저장 중…" : "등록 완료"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
