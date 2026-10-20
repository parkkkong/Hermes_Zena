import React, { useState, useEffect, useRef, useCallback } from "react";
import { WorkspaceCategory, WorkspaceConfig, WorkspaceAgent } from "@/types/workspace";
import { WORKSPACES_CONFIG } from "@/constants/workspacesData";
import {
  loadCustomWorkspacesFromStorage,
  deleteCustomWorkspaceFromStorage,
  getAllWorkspacesMap,
} from "@/utils/workspaceStorage";
import { PixelCanvasView } from "./pixel/PixelCanvasView";
import { InspectorPanel } from "./pixel/InspectorPanel";
import { WorkspaceBuilderModal } from "./WorkspaceBuilderModal";
import { OfficeBgSvg, OfficeThemeKey } from "./pixel/OfficeBackgrounds";

type Props = {
  category: WorkspaceCategory;
  onChangeCategory: (category: WorkspaceCategory) => void;
};

export const WorkspaceContainer = ({ category, onChangeCategory }: Props) => {
  // 커스텀 워크스페이스 상태
  const [customWorkspaces, setCustomWorkspaces] = useState<WorkspaceConfig[]>([]);
  const [isBuilderModalOpen, setIsBuilderModalOpen] = useState(false);

  // 로컬스토리지 및 백엔드에서 커스텀 워크스페이스 로드
  useEffect(() => {
    const loaded = loadCustomWorkspacesFromStorage();
    setCustomWorkspaces(loaded);

    // 서버 측과 비동기 동기화
    fetch("/api/workspace/custom")
      .then((res) => res.json())
      .then((data) => {
        if (data?.success && Array.isArray(data.workspaces) && data.workspaces.length > 0) {
          setCustomWorkspaces(data.workspaces);
        }
      })
      .catch((err) => console.warn("Failed to fetch custom workspaces from API:", err));
  }, []);

  const allWorkspacesMap = getAllWorkspacesMap(customWorkspaces);
  const currentConfig: WorkspaceConfig = allWorkspacesMap[category] || WORKSPACES_CONFIG.trading;

  // 선택된 에이전트 상태
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);

  // 워크스페이스 변경 시 첫 번째 에이전트 자동 선택
  useEffect(() => {
    if (currentConfig.agents && currentConfig.agents.length > 0) {
      setSelectedAgentId(currentConfig.agents[0].agent_id);
    }
  }, [category, currentConfig]);

  const selectedAgent = currentConfig.agents.find((a) => a.agent_id === selectedAgentId) || null;

  // 레이아웃 방향 및 분할 비율 상태
  const [layoutMode, setLayoutMode] = useState<"horizontal" | "vertical">("horizontal");
  const [isInspectorOpen, setIsInspectorOpen] = useState(true);
  const [splitPercent, setSplitPercent] = useState(70); // 캔버스 영역 기본 70%
  const [isDragging, setIsDragging] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // 시뮬레이션 상태
  const [isSimulating, setIsSimulating] = useState(true);

  // 드래그 리사이징 핸들러
  const handleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isDragging || !containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();

      if (layoutMode === "horizontal") {
        const relativeX = e.clientX - rect.left;
        const newPercent = Math.min(85, Math.max(35, (relativeX / rect.width) * 100));
        setSplitPercent(newPercent);
      } else {
        const relativeY = e.clientY - rect.top;
        const newPercent = Math.min(85, Math.max(35, (relativeY / rect.height) * 100));
        setSplitPercent(newPercent);
      }
    };

    const handleMouseUp = () => {
      setIsDragging(false);
    };

    if (isDragging) {
      window.addEventListener("mousemove", handleMouseMove);
      window.addEventListener("mouseup", handleMouseUp);
    }

    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, [isDragging, layoutMode]);

  // 기본 빌트인 4개 룸
  const builtinCategories: Array<{ id: WorkspaceCategory; title: string; icon: string; shortName: string }> = [
    { id: "clinic", title: "한의원", icon: "🏥", shortName: "Clinic" },
    { id: "trading", title: "트레이딩룸", icon: "📈", shortName: "Trading" },
    { id: "music_studio", title: "음악작업실", icon: "🎵", shortName: "Music" },
    { id: "video_studio", title: "영상작업실", icon: "🎬", shortName: "Video" },
  ];

  // 새 워크스페이스 생성 완료 핸들러
  const handleWorkspaceCreated = (newConfig: WorkspaceConfig) => {
    setCustomWorkspaces((prev) => {
      const exists = prev.findIndex((w) => w.workspace_id === newConfig.workspace_id);
      if (exists >= 0) {
        const copy = [...prev];
        copy[exists] = newConfig;
        return copy;
      }
      return [...prev, newConfig];
    });
    // 생성된 새 룸으로 즉시 이동
    onChangeCategory(newConfig.workspace_id);
  };

  // 커스텀 워크스페이스 삭제 핸들러
  const handleDeleteCustomWorkspace = (e: React.MouseEvent, wsId: string) => {
    e.stopPropagation();
    if (!window.confirm("정말로 이 커스텀 워크스페이스를 삭제하시겠습니까?")) return;
    const updated = deleteCustomWorkspaceFromStorage(wsId);
    setCustomWorkspaces(updated);
    if (category === wsId) {
      onChangeCategory("trading");
    }
  };

  // 테마 배경 표시 여부
  const [showOfficeBg, setShowOfficeBg] = useState(true);

  // 현재 활성 룸의 활동 배경 키 결정
  const getOfficeThemeKey = (): OfficeThemeKey => {
    if (category === "clinic") return "hanok";
    if (category === "trading") return "trading";
    if (category === "music_studio") return "music";
    if (category === "video_studio") return "video";
    const theme = currentConfig.interiorTheme;
    if (theme === "clinic") return "hanok";
    if (theme === "trading") return "trading";
    if (theme === "music_studio") return "music";
    if (theme === "video_studio") return "video";
    if (theme === "office") return "law";
    if (theme === "cyber_lab") return "server";
    return "trading";
  };

  const activeThemeKey = getOfficeThemeKey();

  return (
    <div className="flex flex-col h-full w-full bg-[#0e0e16] overflow-hidden select-none">
      {/* 1. 상단 서브 네비게이션: 워크스페이스 카테고리 탭 바 (시안 2_ZENA 워크룸 1:1) */}
      <div className="h-[52px] bg-[#141420] border-b border-white/10 px-[16px] flex items-center justify-between shrink-0 z-10 gap-3">
        {/* 좌측: 워크스페이스 룸 칩들 (기본 4종 + 커스텀) & +새작업실 버튼 */}
        <div className="flex items-center gap-[8px] overflow-x-auto no-scrollbar py-1">
          {/* 빌트인 4대 룸 */}
          {builtinCategories.map((cat) => {
            const isActive = category === cat.id;
            return (
              <button
                key={cat.id}
                onClick={() => onChangeCategory(cat.id)}
                className={`h-[34px] px-[14px] rounded-[10px] flex items-center gap-[6px] text-[12px] font-bold transition-all shrink-0 border ${
                  isActive
                    ? "bg-white/10 shadow-md"
                    : "bg-[#1a1a26] text-white/60 hover:text-white border-[#2b2b3b]"
                }`}
                style={
                  isActive
                    ? {
                        borderColor: "var(--zena-pink, #ff5c8a)",
                        color: "var(--zena-pink-sub, #ffa3c0)",
                        boxShadow: "0 0 12px var(--zena-pink-glow, rgba(255,92,138,0.25))",
                      }
                    : undefined
                }
              >
                <span className="text-[13px]">{cat.icon}</span>
                <span>{cat.title}</span>
                {isActive && (
                  <span
                    className="w-[5px] h-[5px] rounded-full animate-pulse ml-[2px]"
                    style={{ backgroundColor: "var(--zena-pink, #ff5c8a)" }}
                  />
                )}
              </button>
            );
          })}

          {/* 사용자가 동적으로 생성한 커스텀 룸 목록 */}
          {customWorkspaces.map((cws) => {
            const isActive = category === cws.workspace_id;
            return (
              <div
                key={cws.workspace_id}
                onClick={() => onChangeCategory(cws.workspace_id)}
                className={`h-[34px] pl-[12px] pr-[8px] rounded-[10px] flex items-center gap-[6px] text-[12px] font-bold cursor-pointer transition-all border shrink-0 ${
                  isActive
                    ? "bg-white/10 shadow-md"
                    : "bg-[#1a1a26] text-white/70 hover:text-white border-[#2b2b3b]"
                }`}
                style={
                  isActive
                    ? {
                        borderColor: "var(--zena-pink, #ff5c8a)",
                        color: "var(--zena-pink-sub, #ffa3c0)",
                        boxShadow: "0 0 12px var(--zena-pink-glow, rgba(255,92,138,0.25))",
                      }
                    : undefined
                }
              >
                <span className="text-[13px]">{cws.icon || "🏢"}</span>
                <span className="max-w-[120px] truncate">{cws.title}</span>
                {/* 커스텀 룸 삭제 버튼 */}
                <button
                  type="button"
                  onClick={(e) => handleDeleteCustomWorkspace(e, cws.workspace_id)}
                  title="이 워크스페이스 삭제"
                  className="w-4 h-4 rounded hover:bg-rose-500/30 text-white/40 hover:text-rose-300 flex items-center justify-center transition-colors text-[10px] ml-1"
                >
                  ✕
                </button>
              </div>
            );
          })}

          {/* ★ + 새 작업실 빌더 오픈 버튼 */}
          <button
            onClick={() => setIsBuilderModalOpen(true)}
            className="h-[34px] px-[12px] rounded-[10px] bg-white/[0.04] hover:bg-white/[0.08] text-[12px] font-bold border border-dashed border-[#3a3a52] hover:border-white/30 flex items-center gap-[6px] transition-all shrink-0 active:scale-95"
            style={{
              color: "var(--zena-pink-sub, #ffa3c0)",
            }}
            title="새 멀티에이전트 워크스페이스 생성"
          >
            <span className="text-[13px]">✨</span>
            <span>+ 새 작업실</span>
          </button>
        </div>

        {/* 우측: 시안 2_ZENA 워크룸 제어 도구 (100% 줌, 테마 배경, 인스펙터 ON) */}
        <div className="flex items-center gap-[8px] shrink-0">
          {/* 테마 배경 토글 */}
          <button
            onClick={() => setShowOfficeBg((prev) => !prev)}
            className={`h-[30px] px-[10px] rounded-[8px] text-[11px] font-medium flex items-center gap-[4px] border transition-colors ${
              showOfficeBg
                ? "bg-white/10 text-white border-white/20"
                : "bg-white/5 text-white/40 border-white/5 hover:text-white"
            }`}
            title="에이전트 활동 배경 레이어 On/Off"
          >
            <span>🖼️ 배경 {showOfficeBg ? "ON" : "OFF"}</span>
          </button>

          {/* 줌 배율 표시 */}
          <span className="h-[30px] px-[10px] rounded-[8px] bg-white/5 border border-white/10 text-[11px] font-mono text-white/70 flex items-center justify-center">
            100%
          </span>

          {/* 레이아웃 분할 방향 전환 */}
          <button
            onClick={() => setLayoutMode((m) => (m === "horizontal" ? "vertical" : "horizontal"))}
            className="h-[30px] px-[10px] rounded-[8px] bg-white/5 hover:bg-white/10 text-white/70 hover:text-white text-[11px] font-medium flex items-center gap-[4px] border border-white/10 transition-colors"
            title={layoutMode === "horizontal" ? "상하 분할로 전환" : "좌우 분할로 전환"}
          >
            <span>{layoutMode === "horizontal" ? "▥ 분할" : "▤ 분할"}</span>
          </button>

          {/* 인스펙터 패널 열기/닫기 토글 */}
          <button
            onClick={() => setIsInspectorOpen((open) => !open)}
            className={`h-[30px] px-[12px] rounded-[8px] text-[11px] font-bold flex items-center gap-[4px] border transition-all ${
              isInspectorOpen
                ? "bg-white/10 shadow-sm"
                : "bg-white/5 text-white/50 border-white/10 hover:text-white"
            }`}
            style={
              isInspectorOpen
                ? {
                    borderColor: "var(--zena-pink, #ff5c8a)",
                    color: "var(--zena-pink-sub, #ffa3c0)",
                  }
                : undefined
            }
            title="에이전트 인스펙터 패널 열기/닫기"
          >
            <span>인스펙터 {isInspectorOpen ? "ON" : "OFF"}</span>
          </button>
        </div>
      </div>

      {/* 2. 메인 컨텐츠 영역 (2단 분할 레이아웃) */}
      <div
        ref={containerRef}
        className={`flex-1 flex overflow-hidden relative ${
          layoutMode === "horizontal" ? "flex-row" : "flex-col"
        }`}
      >
        {/* 상단 또는 좌측 (70%): PixelCanvasView + 6대 활동 배경 레이어 */}
        <div
          style={
            isInspectorOpen
              ? layoutMode === "horizontal"
                ? { width: `${splitPercent}%` }
                : { height: `${splitPercent}%` }
              : { width: "100%", height: "100%" }
          }
          className="relative overflow-hidden shrink-0 transition-[width,height] duration-75"
        >
          {/* 테마별 에이전트 활동 배경 레이어 */}
          {showOfficeBg && (
            <div className="absolute inset-0 pointer-events-none overflow-hidden z-0 flex items-center justify-center opacity-25">
              <OfficeBgSvg theme={activeThemeKey} width="100%" height="100%" />
            </div>
          )}

          <div className="relative z-10 w-full h-full">
            <PixelCanvasView
              config={currentConfig}
              selectedAgentId={selectedAgentId}
              onSelectAgent={setSelectedAgentId}
              isSimulating={isSimulating}
              onToggleSimulate={() => setIsSimulating((s) => !s)}
            />
          </div>
        </div>

        {/* 2단 분할 리사이저 바 (드래그하여 크기 조절) */}
        {isInspectorOpen && (
          <div
            onMouseDown={handleMouseDown}
            onDoubleClick={() => setSplitPercent(70)}
            className={`${
              layoutMode === "horizontal"
                ? "w-[6px] h-full cursor-col-resize hover:bg-[#FF617F] active:bg-[#FF617F]"
                : "h-[6px] w-full cursor-row-resize hover:bg-[#FF617F] active:bg-[#FF617F]"
            } bg-black/40 border-white/10 transition-colors z-20 shrink-0 select-none flex items-center justify-center group`}
            title="드래그하여 분할 비율 조절 (더블클릭 시 70:30 복원)"
          >
            <div
              className={`${
                layoutMode === "horizontal" ? "w-[1px] h-full" : "h-[1px] w-full"
              } bg-white/10 group-hover:bg-[#FF617F]`}
            />
          </div>
        )}

        {/* 하단 또는 우측 (30%): InspectorPanel */}
        {isInspectorOpen && (
          <div
            style={
              layoutMode === "horizontal"
                ? { width: `${100 - splitPercent}%` }
                : { height: `${100 - splitPercent}%` }
            }
            className="flex-1 overflow-hidden"
          >
            <InspectorPanel
              config={currentConfig}
              selectedAgent={selectedAgent}
              onSelectAgent={setSelectedAgentId}
              layoutOrientation={layoutMode}
            />
          </div>
        )}
      </div>

      {/* 3. 새 5인 Hermes 워크스페이스 빌더 모달 */}
      <WorkspaceBuilderModal
        isOpen={isBuilderModalOpen}
        onClose={() => setIsBuilderModalOpen(false)}
        onCreated={handleWorkspaceCreated}
      />
    </div>
  );
};
