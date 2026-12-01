import React, { useState, useMemo, useEffect } from "react";
import {
  AgentPreset,
  BUILTIN_AGENT_PRESETS,
  DATA_TOOLS,
  DEFAULT_AGENT_MODELS,
  TOOL_PACKS,
  getDataTool,
  getToolPack,
} from "@/constants/agentCatalog";
import { ToolPackId } from "@/types/workspace";

const PRESET_STORAGE_KEY = "zena_agent_presets_v1";

function loadSavedPresets(): AgentPreset[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = JSON.parse(window.localStorage.getItem(PRESET_STORAGE_KEY) || "[]");
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

/** 표시·호환용 도구 라벨 (mcp_tools) */
function loadoutLabels(toolPack?: ToolPackId, dataTools?: string[]): string[] {
  const pack = getToolPack(toolPack);
  return [
    ...(pack ? [`${pack.icon} ${pack.label}`] : []),
    ...(dataTools || []).map((id) => getDataTool(id)?.label || id),
  ];
}
import {
  CustomWorkspaceInput,
  CustomAgentInput,
  InteriorTheme,
  WorkspaceConfig,
  MultiAgentTopology,
  WorkflowEdge,
} from "@/types/workspace";
import {
  TOPOLOGY_TEMPLATES,
  generateDefaultAgentsForTopology,
} from "@/constants/workspacePresets";
import { transformCustomInputToConfig, saveCustomWorkspaceToStorage } from "@/utils/workspaceStorage";

type Props = {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (newConfig: WorkspaceConfig) => void;
};

// 6종 공간 테마 매핑
const THEME_OPTIONS: Array<{ id: InteriorTheme; name: string }> = [
  { id: "office", name: "로펌" },
  { id: "trading", name: "퀀트" },
  { id: "clinic", name: "한옥" },
  { id: "cyber_lab", name: "연산랩" },
  { id: "music_studio", name: "음향" },
  { id: "video_studio", name: "VFX" },
];

export const WorkspaceBuilderModal = ({ isOpen, onClose, onCreated }: Props) => {
  // 메인 폼 상태
  const [formData, setFormData] = useState<CustomWorkspaceInput>(() => {
    const defaultTopology: MultiAgentTopology = "fan_out_in";
    const defaultAgents = generateDefaultAgentsForTopology(defaultTopology, 5);
    return {
      title: "사이버네틱 멀티에이전트 룸",
      subtitle: "5대 오케스트레이션 토폴로지 기반 자율 협업 파이프라인",
      icon: "⚡",
      themeColor: "#3ddc97",
      interiorTheme: "trading",
      description: "LangGraph / Hermes 표준 토폴로지 기반 동적 멀티에이전트 관제 스튜디오",
      topology: defaultTopology,
      agentCount: 5,
      agents: defaultAgents,
    };
  });

  // UI 상태
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3>(1);
  const [selectedAgentIndex, setSelectedAgentIndex] = useState<number>(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const currentTopologyInfo =
    TOPOLOGY_TEMPLATES.find((t) => t.id === formData.topology) || TOPOLOGY_TEMPLATES[0];

  const currentAgent = formData.agents[selectedAgentIndex] || formData.agents[0];

  // 스마트 에이전트 빌더: 모델 목록과 저장된 프리셋
  const [modelOptions, setModelOptions] = useState<string[]>(DEFAULT_AGENT_MODELS);
  const [savedPresets, setSavedPresets] = useState<AgentPreset[]>([]);
  const [presetNotice, setPresetNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setSavedPresets(loadSavedPresets());
    fetch("/api/models")
      .then((r) => r.json())
      .then((d) => {
        const ids: string[] = Array.isArray(d?.models) ? d.models.map((m: { id: string }) => m.id).filter(Boolean) : [];
        if (ids.length) setModelOptions(Array.from(new Set([...ids, ...DEFAULT_AGENT_MODELS])));
      })
      .catch(() => undefined);
  }, [isOpen]);

  const allPresets = useMemo(() => [...BUILTIN_AGENT_PRESETS, ...savedPresets], [savedPresets]);

  /** 조합 필드 변경 + 표시용 mcp_tools 동기화 */
  const updateLoadout = (index: number, patch: { model?: string; toolPack?: ToolPackId; dataTools?: string[] }) => {
    setFormData((prev) => {
      const updated = [...prev.agents];
      const next = { ...updated[index], ...patch };
      next.mcp_tools = loadoutLabels(next.toolPack, next.dataTools);
      updated[index] = next;
      return { ...prev, agents: updated };
    });
  };

  const applyPreset = (index: number, presetId: string) => {
    const p = allPresets.find((x) => x.preset_id === presetId);
    if (!p) return;
    setFormData((prev) => {
      const updated = [...prev.agents];
      updated[index] = {
        ...updated[index],
        name: p.name,
        role: p.role,
        goal: p.goal,
        persona: p.persona,
        color: p.color || updated[index].color,
        model: p.model,
        toolPack: p.toolPack,
        dataTools: [...(p.dataTools || [])],
        mcp_tools: loadoutLabels(p.toolPack, p.dataTools),
      };
      return { ...prev, agents: updated };
    });
    setPresetNotice(`프리셋 "${p.name}" 적용`);
  };

  const saveCurrentAsPreset = () => {
    if (!currentAgent) return;
    const preset: AgentPreset = {
      preset_id: `user_${Date.now()}`,
      name: currentAgent.name,
      role: currentAgent.role,
      goal: currentAgent.goal,
      persona: currentAgent.persona,
      color: currentAgent.color,
      model: currentAgent.model,
      toolPack: currentAgent.toolPack,
      dataTools: currentAgent.dataTools || [],
    };
    const next = [...savedPresets.filter((p) => p.name !== preset.name), preset];
    setSavedPresets(next);
    try {
      window.localStorage.setItem(PRESET_STORAGE_KEY, JSON.stringify(next));
      setPresetNotice(`"${preset.name}" 프리셋 저장`);
    } catch {
      setPresetNotice("프리셋 저장 실패 (브라우저 저장소)");
    }
  };

  // 1. 토폴로지 변경 핸들러
  const handleSelectTopology = (topoId: MultiAgentTopology) => {
    const topoMeta = TOPOLOGY_TEMPLATES.find((t) => t.id === topoId);
    if (!topoMeta) return;

    const newCount = topoMeta.defaultAgents;
    const newAgents = generateDefaultAgentsForTopology(topoId, newCount);

    setFormData((prev) => ({
      ...prev,
      topology: topoId,
      agentCount: newCount,
      agents: newAgents,
      interiorTheme: topoMeta.recommendedTheme || prev.interiorTheme,
    }));
    setSelectedAgentIndex(0);
    setErrorMsg(null);
  };

  // 2. 에이전트 인원수 증감 (2~8인)
  const handleAgentCountChange = (delta: number) => {
    const nextCount = Math.max(
      currentTopologyInfo.minAgents,
      Math.min(currentTopologyInfo.maxAgents, formData.agentCount + delta)
    );
    if (nextCount === formData.agentCount) return;

    let updatedAgents = [...formData.agents];
    if (nextCount > formData.agentCount) {
      updatedAgents = generateDefaultAgentsForTopology(formData.topology, nextCount);
    } else {
      updatedAgents = updatedAgents.slice(0, nextCount);
    }

    setFormData((prev) => ({
      ...prev,
      agentCount: nextCount,
      agents: updatedAgents,
    }));

    if (selectedAgentIndex >= nextCount) {
      setSelectedAgentIndex(nextCount - 1);
    }
  };

  // 3. 에이전트 필드 업데이트
  const updateAgentField = (index: number, field: keyof CustomAgentInput, value: any) => {
    setFormData((prev) => {
      const updated = [...prev.agents];
      updated[index] = { ...updated[index], [field]: value };
      return { ...prev, agents: updated };
    });
  };

  // 4. 파이프라인 단계 업데이트
  const updateWorkflowStep = (agentIdx: number, stepIdx: number, text: string) => {
    setFormData((prev) => {
      const updated = [...prev.agents];
      const steps = [...(updated[agentIdx]?.workflow_steps || ["실행"])];
      steps[stepIdx] = text;
      updated[agentIdx] = { ...updated[agentIdx], workflow_steps: steps };
      return { ...prev, agents: updated };
    });
  };


  // 6. 런타임 배포
  const handleDeployRuntime = async () => {
    if (!formData.title.trim()) {
      setErrorMsg("워크스페이스 POD 이름을 입력해주세요.");
      setCurrentStep(1);
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);

    try {
      const fullConfig = transformCustomInputToConfig(formData);
      saveCustomWorkspaceToStorage(fullConfig);

      try {
        await fetch("/api/workspace/create", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(formData),
        });
      } catch (apiErr) {
        console.warn("API create sync warning (proceeding with local):", apiErr);
      }

      onCreated(fullConfig);
      onClose();
    } catch (err: any) {
      setErrorMsg(err.message || "런타임 배포 중 오류가 발생했습니다.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // 전체 도구 연결 수 계산
  const totalToolsCount = useMemo(() => {
    let sum = 0;
    formData.agents.forEach((ag) => {
      sum += (ag.mcp_tools || []).length;
    });
    return sum;
  }, [formData.agents]);

  // 실시간 엣지 목록 계산
  const previewEdges: WorkflowEdge[] = useMemo(() => {
    const agents = formData.agents;
    const count = agents.length;
    const edges: WorkflowEdge[] = [];

    if (formData.topology === "sequential") {
      agents.forEach((ag, idx) => {
        if (idx < count - 1) {
          edges.push({
            from: ag.name,
            to: agents[idx + 1].name,
            label: `Step 0${idx + 1} ➔ 0${idx + 2} 인계`,
            flowType: "relay",
          });
        }
      });
    } else if (formData.topology === "consensus") {
      agents.forEach((ag, idx) => {
        const next = agents[(idx + 1) % count];
        edges.push({
          from: ag.name,
          to: next.name,
          label: "교차 비평 및 피드백",
          flowType: "peer",
        });
      });
    } else if (formData.topology === "generator_critic") {
      if (agents.length >= 2) {
        edges.push({
          from: agents[0].name,
          to: agents[1].name,
          label: "초안 제출 및 검수 의뢰",
          flowType: "relay",
        });
        edges.push({
          from: agents[1].name,
          to: agents[0].name,
          label: "결함 지적 & 수정 반려 루프",
          flowType: "feedback",
        });
      }
      if (agents.length >= 3) {
        edges.push({
          from: agents[1].name,
          to: agents[2].name,
          label: "승인본 최종 튜닝 이관",
          flowType: "aggregate",
        });
      }
    } else if (formData.topology === "fan_out_in") {
      const disp = agents[0];
      const agg = agents[count - 1];
      const workers = agents.slice(1, count - 1);
      workers.forEach((w, wIdx) => {
        edges.push({
          from: disp.name,
          to: w.name,
          label: `샤드 0${wIdx + 1} 분배`,
          flowType: "dispatch",
        });
        edges.push({
          from: w.name,
          to: agg.name,
          label: `수집 결과 반환`,
          flowType: "aggregate",
        });
      });
    } else {
      const leader = agents[0];
      agents.slice(1).forEach((w) => {
        edges.push({
          from: leader.name,
          to: w.name,
          label: `임무 하달`,
          flowType: "dispatch",
        });
        edges.push({
          from: w.name,
          to: leader.name,
          label: `완료 보고`,
          flowType: "aggregate",
        });
      });
    }
    return edges;
  }, [formData.topology, formData.agents]);

  if (!isOpen) return null;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 100,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "rgba(0, 0, 0, 0.85)",
        backdropFilter: "blur(8px)",
        padding: "16px",
      }}
    >
      <style>{`
        .wb-mono { font-family: 'JetBrains Mono', monospace, Consolas, sans-serif; letter-spacing: 0.04em; }
        .wb-lbl { font-family: 'JetBrains Mono', monospace, Consolas, sans-serif; font-size: 11px; letter-spacing: 0.08em; color: #8b95a5; margin: 0 0 10px; text-transform: uppercase; }
        .wb-pc { display: flex; gap: 12px; align-items: center; height: 64px; box-sizing: border-box; padding: 0 12px; border-radius: 12px; background: #141922; border: 1px solid #232b37; cursor: pointer; transition: all 0.15s ease; user-select: none; }
        .wb-pc:hover { border-color: rgba(61,220,151,0.4); }
        .wb-pc.sel { background: #112a22; border-color: #3ddc97; }
        .wb-ic { width: 36px; height: 36px; border-radius: 10px; background: #1c2330; display: flex; align-items: center; justify-content: center; flex: none; }
        .wb-pc.sel .wb-ic { background: #173a2e; }
        .wb-pc b { display: block; font-size: 13px; font-weight: 700; color: #e8ecf2; }
        .wb-pc.sel b { color: #6ff0b6; }
        .wb-pc span { display: block; font-size: 12px; color: #8b95a5; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 210px; }
        .wb-chip { display: inline-flex; align-items: center; justify-content: center; height: 30px; padding: 0 12px; border-radius: 15px; border: 1px solid #2a3340; color: #a3adbc; font-size: 12px; cursor: pointer; transition: all 0.15s ease; background: transparent; user-select: none; }
        .wb-chip:hover { border-color: #52525b; color: #e8ecf2; }
        .wb-chip.on { background: #112a22; border-color: #3ddc97; color: #6ff0b6; }
        .wb-node { width: 216px; height: 100px; box-sizing: border-box; padding: 14px; border-radius: 14px; background: #161c26; border: 1px solid #27303d; display: flex; flex-direction: column; justify-content: space-between; cursor: pointer; transition: all 0.15s ease; user-select: none; }
        .wb-node:hover { border-color: #52525b; }
        .wb-node.sel { border-color: #3ddc97; box-shadow: 0 0 0 3px rgba(61,220,151,0.18); }
        .wb-fld { height: 40px; box-sizing: border-box; border-radius: 10px; background: #0f141b; border: 1px solid #27303d; padding: 0 12px; display: flex; align-items: center; font-size: 13px; color: #e8ecf2; width: 100%; outline: none; transition: border-color 0.15s; }
        .wb-fld:focus { border-color: #3ddc97; }
        .wb-textarea { width: 100%; box-sizing: border-box; border-radius: 10px; background: #0f141b; border: 1px solid #27303d; padding: 10px 12px; font-size: 12.5px; line-height: 1.5; color: #c6ceda; outline: none; resize: none; font-family: 'JetBrains Mono', monospace, Consolas, sans-serif; transition: border-color 0.15s; }
        .wb-textarea:focus { border-color: #3ddc97; }
        .wb-scroll::-webkit-scrollbar { width: 4px; height: 4px; }
        .wb-scroll::-webkit-scrollbar-thumb { background: #232b37; border-radius: 2px; }
      `}</style>

      {/* 메인 모달 윈도우 프레임 */}
      <div
        style={{
          width: "95vw",
          maxWidth: "1680px",
          height: "92vh",
          maxHeight: "1100px",
          backgroundColor: "#0e1218",
          color: "#e8ecf2",
          fontFamily: "'Noto Sans KR', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
          display: "flex",
          flexDirection: "column",
          borderRadius: "16px",
          border: "1px solid #1d2430",
          boxShadow: "0 25px 60px -15px rgba(0, 0, 0, 0.9)",
          overflow: "hidden",
        }}
      >
        {/* ================================================================= */}
        {/* [TOP HEADER BAR] 56px */}
        {/* ================================================================= */}
        <div
          style={{
            height: "56px",
            flex: "none",
            borderBottom: "1px solid #1d2430",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "0 24px",
            backgroundColor: "#0e1218",
          }}
        >
          {/* 좌측: 로고 & 타이틀 */}
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <div
              style={{
                width: "26px",
                height: "26px",
                borderRadius: "8px",
                backgroundColor: "#3ddc97",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                boxShadow: "0 0 10px rgba(61, 220, 151, 0.4)",
              }}
            >
              <span style={{ fontSize: "12px", color: "#000", fontWeight: 900, lineHeight: 1 }}>⚡</span>
            </div>
            <span style={{ fontWeight: 700, fontSize: "16px", color: "#fff", letterSpacing: "-0.01em" }}>Hermes</span>
            <span className="wb-mono" style={{ fontSize: "11px", color: "#8b95a5", marginLeft: "4px" }}>
              워크플로 빌더
            </span>
          </div>

          {/* 중앙: 3단계 스텝바 */}
          <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
            <button
              type="button"
              onClick={() => setCurrentStep(1)}
              className={`wb-chip ${currentStep === 1 ? "on" : ""}`}
              style={{ height: "34px", padding: "0 14px", borderRadius: "17px", gap: "8px", fontSize: "13px" }}
            >
              <span className="wb-mono" style={{ fontSize: "11px", fontWeight: 700 }}>1</span>
              <span>토폴로지 &amp; 룸</span>
            </button>

            <div style={{ width: "24px", height: "1px", backgroundColor: "#2a3340" }} />

            <button
              type="button"
              onClick={() => setCurrentStep(2)}
              className={`wb-chip ${currentStep === 2 ? "on" : ""}`}
              style={{ height: "34px", padding: "0 14px", borderRadius: "17px", gap: "8px", fontSize: "13px" }}
            >
              <span className="wb-mono" style={{ fontSize: "11px", fontWeight: 700 }}>2</span>
              <span>소울 &amp; 도구</span>
            </button>

            <div style={{ width: "24px", height: "1px", backgroundColor: "#2a3340" }} />

            <button
              type="button"
              onClick={() => setCurrentStep(3)}
              className={`wb-chip ${currentStep === 3 ? "on" : ""}`}
              style={{ height: "34px", padding: "0 14px", borderRadius: "17px", gap: "8px", fontSize: "13px" }}
            >
              <span className="wb-mono" style={{ fontSize: "11px", fontWeight: 700 }}>3</span>
              <span>배포</span>
            </button>
          </div>

          {/* 우측: 닫기 버튼 */}
          <button
            type="button"
            onClick={onClose}
            className="wb-mono"
            style={{
              fontSize: "11px",
              color: "#8b95a5",
              background: "transparent",
              border: "1px solid transparent",
              padding: "6px 12px",
              borderRadius: "8px",
              cursor: "pointer",
            }}
          >
            ESC 닫기
          </button>
        </div>

        {/* ================================================================= */}
        {/* [MAIN 3-COLUMN BODY] 좌:설정 (340px) / 중:캔버스 / 우:인스펙터 (360px) */}
        {/* ================================================================= */}
        <div style={{ flex: 1, display: "flex", minHeight: 0 }}>
          
          {/* --------------------------------------------------------------- */}
          {/* [좌측 패널 340px] 워크플로 패턴 & 에이전트 규모 & 룸 테마 */}
          {/* --------------------------------------------------------------- */}
          <div
            className="wb-scroll"
            style={{
              width: "340px",
              flex: "none",
              boxSizing: "border-box",
              padding: "20px",
              borderRight: "1px solid #1d2430",
              display: "flex",
              flexDirection: "column",
              gap: "20px",
              overflowY: "auto",
            }}
          >
            {/* 1) 워크플로 패턴 5종 */}
            <div>
              <p className="wb-lbl">워크플로 패턴</p>
              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                {TOPOLOGY_TEMPLATES.map((topo) => {
                  const isSelected = formData.topology === topo.id;
                  return (
                    <div
                      key={topo.id}
                      onClick={() => handleSelectTopology(topo.id)}
                      className={`wb-pc ${isSelected ? "sel" : ""}`}
                    >
                      <div className="wb-ic">
                        {topo.id === "hierarchical" && (
                          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke={isSelected ? "#6ff0b6" : "#a3adbc"} strokeWidth="1.6">
                            <circle cx="10" cy="4" r="2" />
                            <circle cx="4" cy="16" r="2" />
                            <circle cx="16" cy="16" r="2" />
                            <path d="M10 6v4M10 10H4v4M10 10h6v4" />
                          </svg>
                        )}
                        {topo.id === "sequential" && (
                          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke={isSelected ? "#6ff0b6" : "#a3adbc"} strokeWidth="1.6">
                            <circle cx="3" cy="10" r="2" />
                            <circle cx="10" cy="10" r="2" />
                            <circle cx="17" cy="10" r="2" />
                            <path d="M5 10h3M12 10h3" />
                          </svg>
                        )}
                        {topo.id === "consensus" && (
                          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke={isSelected ? "#6ff0b6" : "#a3adbc"} strokeWidth="1.6">
                            <circle cx="10" cy="10" r="6" />
                            <circle cx="10" cy="4" r="1.5" />
                            <circle cx="16" cy="10" r="1.5" />
                            <circle cx="10" cy="16" r="1.5" />
                            <circle cx="4" cy="10" r="1.5" />
                          </svg>
                        )}
                        {topo.id === "generator_critic" && (
                          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke={isSelected ? "#6ff0b6" : "#a3adbc"} strokeWidth="1.6">
                            <path d="M4 8a6 6 0 0 1 11-2M16 12a6 6 0 0 1-11 2" />
                            <path d="M15 3v3h-3M5 17v-3h3" />
                          </svg>
                        )}
                        {topo.id === "fan_out_in" && (
                          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke={isSelected ? "#6ff0b6" : "#a3adbc"} strokeWidth="1.6">
                            <circle cx="10" cy="3.5" r="1.8" />
                            <circle cx="3.5" cy="10" r="1.8" />
                            <circle cx="10" cy="10" r="1.8" />
                            <circle cx="16.5" cy="10" r="1.8" />
                            <circle cx="10" cy="16.5" r="1.8" />
                            <path d="M10 5.3v3M9 4.5L4.5 8.5M11 4.5l4.5 4M4.5 11.5L9 15.5M10 11.8v3M15.5 11.5L11 15.5" />
                          </svg>
                        )}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <b>{topo.name}</b>
                        <span>{topo.description}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 2) 에이전트 규모 컨트롤러 */}
            <div>
              <p className="wb-lbl">에이전트 규모</p>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  height: "60px",
                  boxSizing: "border-box",
                  padding: "0 14px",
                  borderRadius: "12px",
                  backgroundColor: "#141922",
                  border: "1px solid #232b37",
                }}
              >
                <div>
                  <div style={{ fontSize: "13px", fontWeight: 700, color: "#e8ecf2" }}>동적 규모</div>
                  <div style={{ fontSize: "12px", color: "#8b95a5", marginTop: "2px" }}>
                    허용 {currentTopologyInfo.minAgents} ~ {currentTopologyInfo.maxAgents}명
                  </div>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                  <button
                    type="button"
                    onClick={() => handleAgentCountChange(-1)}
                    disabled={formData.agentCount <= currentTopologyInfo.minAgents}
                    style={{
                      width: "32px",
                      height: "32px",
                      borderRadius: "8px",
                      border: "1px solid #2a3340",
                      backgroundColor: "#1c2330",
                      color: "#a3adbc",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: "16px",
                      fontWeight: 700,
                      cursor: formData.agentCount <= currentTopologyInfo.minAgents ? "not-allowed" : "pointer",
                      opacity: formData.agentCount <= currentTopologyInfo.minAgents ? 0.3 : 1,
                    }}
                  >
                    −
                  </button>
                  <span
                    className="wb-mono"
                    style={{ fontSize: "20px", fontWeight: 700, color: "#6ff0b6", minWidth: "36px", textAlign: "center" }}
                  >
                    {formData.agentCount}명
                  </span>
                  <button
                    type="button"
                    onClick={() => handleAgentCountChange(1)}
                    disabled={formData.agentCount >= currentTopologyInfo.maxAgents}
                    style={{
                      width: "32px",
                      height: "32px",
                      borderRadius: "8px",
                      border: "1px solid #2a3340",
                      backgroundColor: "#1c2330",
                      color: "#a3adbc",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: "16px",
                      fontWeight: 700,
                      cursor: formData.agentCount >= currentTopologyInfo.maxAgents ? "not-allowed" : "pointer",
                      opacity: formData.agentCount >= currentTopologyInfo.maxAgents ? 0.3 : 1,
                    }}
                  >
                    +
                  </button>
                </div>
              </div>
            </div>

            {/* 3) 룸 & 공간 테마 */}
            <div>
              <p className="wb-lbl">룸 &amp; 공간 테마</p>
              <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                <input
                  type="text"
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  placeholder="사이버네틱 멀티에이전트 룸"
                  className="wb-fld"
                />

                <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                  {THEME_OPTIONS.map((theme) => {
                    const isSel = formData.interiorTheme === theme.id;
                    return (
                      <button
                        key={theme.id}
                        type="button"
                        onClick={() => setFormData({ ...formData, interiorTheme: theme.id })}
                        className={`wb-chip ${isSel ? "on" : ""}`}
                      >
                        {theme.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* --------------------------------------------------------------- */}
          {/* [중앙 패널] 도트 그리드 2D 캔버스 & 인터랙션 그래프 엣지 */}
          {/* --------------------------------------------------------------- */}
          <div style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0, backgroundColor: "#0e1218" }}>
            
            {/* 캔버스 상단 툴바 (56px) */}
            <div
              style={{
                height: "56px",
                flex: "none",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "0 20px",
                borderBottom: "1px solid #1d2430",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <span style={{ fontSize: "14px", fontWeight: 700, color: "#e8ecf2" }}>
                  {currentTopologyInfo.name}
                </span>
                <span className="wb-mono" style={{ fontSize: "11px", color: "#8b95a5" }}>
                  {formData.agents.length} 노드 · {previewEdges.length} 엣지
                </span>
              </div>
              <div style={{ display: "flex", gap: "8px" }}>
                <span className="wb-chip">자동 정렬</span>
                <span className="wb-chip">100%</span>
              </div>
            </div>

            {/* 캔버스 도트 그리드 스테이지 본체 */}
            <div
              className="wb-scroll"
              style={{
                flex: 1,
                position: "relative",
                backgroundImage: "radial-gradient(#232b37 1px, transparent 1px)",
                backgroundSize: "22px 22px",
                backgroundColor: "#0c1015",
                overflow: "auto",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                padding: "24px",
              }}
            >
              {/* 800 x 620 정밀 캔버스 스테이지 */}
              <div
                style={{
                  width: "820px",
                  height: "620px",
                  position: "relative",
                  flex: "none",
                }}
              >
                {/* =========================================================== */}
                {/* 1. FAN_OUT_IN (병렬 분산 수집 & 종합) */}
                {/* =========================================================== */}
                {formData.topology === "fan_out_in" && (() => {
                  const workers = formData.agents.slice(1, formData.agents.length - 1);
                  const numWorkers = workers.length;
                  const centerX = 410;
                  
                  return (
                    <>
                      {/* SVG Bezier 곡선 엣지 레이어 */}
                      <svg
                        width="820"
                        height="620"
                        viewBox="0 0 820 620"
                        fill="none"
                        style={{ position: "absolute", left: 0, top: 0, pointerEvents: "none" }}
                      >
                        {workers.map((_, idx) => {
                          const workerCX =
                            numWorkers === 1
                              ? centerX
                              : 120 + (idx * (820 - 240)) / (numWorkers - 1);
                          return (
                            <g key={`edge-${idx}`}>
                              {/* 상단 Leader -> 워커 분기선 (민트색) */}
                              <path
                                d={`M ${centerX} 140 C ${centerX} 190, ${workerCX} 190, ${workerCX} 240`}
                                stroke="#3ddc97"
                                strokeWidth="1.6"
                              />
                              {/* 워커 -> 하단 Aggregator 합류선 (다크 그레이) */}
                              <path
                                d={`M ${workerCX} 340 C ${workerCX} 385, ${centerX} 385, ${centerX} 430`}
                                stroke="#3a4656"
                                strokeWidth="1.6"
                              />
                            </g>
                          );
                        })}
                      </svg>

                      {/* Leader 노드 (상단) */}
                      <div
                        onClick={() => setSelectedAgentIndex(0)}
                        className={`wb-node ${selectedAgentIndex === 0 ? "sel" : ""}`}
                        style={{ position: "absolute", left: `${centerX - 108}px`, top: "40px", zIndex: 10 }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <span className="wb-mono" style={{ fontSize: "11px", color: "#8b95a5" }}>LEADER</span>
                          <span style={{ width: "8px", height: "8px", borderRadius: "4px", backgroundColor: "#f5a524" }} />
                        </div>
                        <div style={{ fontSize: "15px", fontWeight: 700, color: "#e8ecf2", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                          {formData.agents[0]?.name}
                        </div>
                        <div style={{ fontSize: "12px", color: "#8b95a5", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                          {formData.agents[0]?.role}
                        </div>
                      </div>

                      {/* 중앙 워커 노드들 (동적 균등 배치) */}
                      {workers.map((w, wIdx) => {
                        const actualIdx = wIdx + 1;
                        const isSel = selectedAgentIndex === actualIdx;
                        const workerCX =
                          numWorkers === 1
                            ? centerX
                            : 120 + (wIdx * (820 - 240)) / (numWorkers - 1);
                        return (
                          <div
                            key={actualIdx}
                            onClick={() => setSelectedAgentIndex(actualIdx)}
                            className={`wb-node ${isSel ? "sel" : ""}`}
                            style={{ position: "absolute", left: `${workerCX - 108}px`, top: "240px", zIndex: 10 }}
                          >
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                              <span className="wb-mono" style={{ fontSize: "11px", color: "#8b95a5" }}>NODE 0{actualIdx + 1}</span>
                              <span style={{ fontSize: "11px", color: "#8b95a5" }}>도구 {(w.mcp_tools || []).length}</span>
                            </div>
                            <div style={{ fontSize: "15px", fontWeight: 700, color: "#e8ecf2", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                              {w.name}
                            </div>
                            <div style={{ fontSize: "12px", color: "#8b95a5", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                              {w.role}
                            </div>
                          </div>
                        );
                      })}

                      {/* Aggregator 노드 (하단) */}
                      <div
                        onClick={() => setSelectedAgentIndex(formData.agents.length - 1)}
                        className={`wb-node ${selectedAgentIndex === formData.agents.length - 1 ? "sel" : ""}`}
                        style={{ position: "absolute", left: `${centerX - 108}px`, top: "430px", zIndex: 10 }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <span className="wb-mono" style={{ fontSize: "11px", color: "#8b95a5" }}>NODE 0{formData.agents.length}</span>
                          <span style={{ fontSize: "11px", color: "#8b95a5" }}>
                            도구 {(formData.agents[formData.agents.length - 1]?.mcp_tools || []).length}
                          </span>
                        </div>
                        <div style={{ fontSize: "15px", fontWeight: 700, color: "#e8ecf2", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                          {formData.agents[formData.agents.length - 1]?.name}
                        </div>
                        <div style={{ fontSize: "12px", color: "#8b95a5", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                          {formData.agents[formData.agents.length - 1]?.role}
                        </div>
                      </div>

                      {/* 하단 워커 추가 점선 버튼 */}
                      <button
                        type="button"
                        onClick={() => handleAgentCountChange(1)}
                        disabled={formData.agentCount >= currentTopologyInfo.maxAgents}
                        style={{
                          position: "absolute",
                          left: `${centerX - 108}px`,
                          top: "555px",
                          width: "216px",
                          height: "40px",
                          borderRadius: "12px",
                          border: "1px dashed #3a4656",
                          backgroundColor: "transparent",
                          color: "#a3adbc",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontSize: "12px",
                          cursor: formData.agentCount >= currentTopologyInfo.maxAgents ? "not-allowed" : "pointer",
                          opacity: formData.agentCount >= currentTopologyInfo.maxAgents ? 0.3 : 1,
                          zIndex: 10,
                          transition: "all 0.15s ease",
                        }}
                      >
                        + 워커 추가 (최대 {currentTopologyInfo.maxAgents}명)
                      </button>
                    </>
                  );
                })()}

                {/* =========================================================== */}
                {/* 2. HIERARCHICAL (수직 계층 트리) */}
                {/* =========================================================== */}
                {formData.topology === "hierarchical" && (() => {
                  const workers = formData.agents.slice(1);
                  const numWorkers = workers.length;
                  const centerX = 410;

                  return (
                    <>
                      {/* SVG Bezier 곡선 엣지 레이어 */}
                      <svg
                        width="820"
                        height="620"
                        viewBox="0 0 820 620"
                        fill="none"
                        style={{ position: "absolute", left: 0, top: 0, pointerEvents: "none" }}
                      >
                        {workers.map((_, idx) => {
                          const workerCX =
                            numWorkers === 1
                              ? centerX
                              : 120 + (idx * (820 - 240)) / (numWorkers - 1);
                          return (
                            <path
                              key={`hier-${idx}`}
                              d={`M ${centerX} 150 C ${centerX} 220, ${workerCX} 220, ${workerCX} 290`}
                              stroke="#3ddc97"
                              strokeWidth="1.6"
                            />
                          );
                        })}
                      </svg>

                      {/* Leader 노드 (상단) */}
                      <div
                        onClick={() => setSelectedAgentIndex(0)}
                        className={`wb-node ${selectedAgentIndex === 0 ? "sel" : ""}`}
                        style={{ position: "absolute", left: `${centerX - 108}px`, top: "50px", zIndex: 10 }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <span className="wb-mono" style={{ fontSize: "11px", color: "#8b95a5" }}>LEADER (SUPERVISOR)</span>
                          <span style={{ width: "8px", height: "8px", borderRadius: "4px", backgroundColor: "#f5a524" }} />
                        </div>
                        <div style={{ fontSize: "15px", fontWeight: 700, color: "#e8ecf2", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                          {formData.agents[0]?.name}
                        </div>
                        <div style={{ fontSize: "12px", color: "#8b95a5", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                          {formData.agents[0]?.role}
                        </div>
                      </div>

                      {/* 하단 워커 노드들 */}
                      {workers.map((w, wIdx) => {
                        const actualIdx = wIdx + 1;
                        const isSel = selectedAgentIndex === actualIdx;
                        const workerCX =
                          numWorkers === 1
                            ? centerX
                            : 120 + (wIdx * (820 - 240)) / (numWorkers - 1);
                        return (
                          <div
                            key={actualIdx}
                            onClick={() => setSelectedAgentIndex(actualIdx)}
                            className={`wb-node ${isSel ? "sel" : ""}`}
                            style={{ position: "absolute", left: `${workerCX - 108}px`, top: "290px", zIndex: 10 }}
                          >
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                              <span className="wb-mono" style={{ fontSize: "11px", color: "#8b95a5" }}>NODE 0{actualIdx + 1}</span>
                              <span style={{ fontSize: "11px", color: "#8b95a5" }}>도구 {(w.mcp_tools || []).length}</span>
                            </div>
                            <div style={{ fontSize: "15px", fontWeight: 700, color: "#e8ecf2", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                              {w.name}
                            </div>
                            <div style={{ fontSize: "12px", color: "#8b95a5", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                              {w.role}
                            </div>
                          </div>
                        );
                      })}

                      {/* 하단 워커 추가 점선 버튼 */}
                      <button
                        type="button"
                        onClick={() => handleAgentCountChange(1)}
                        disabled={formData.agentCount >= currentTopologyInfo.maxAgents}
                        style={{
                          position: "absolute",
                          left: `${centerX - 108}px`,
                          top: "450px",
                          width: "216px",
                          height: "40px",
                          borderRadius: "12px",
                          border: "1px dashed #3a4656",
                          backgroundColor: "transparent",
                          color: "#a3adbc",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontSize: "12px",
                          cursor: formData.agentCount >= currentTopologyInfo.maxAgents ? "not-allowed" : "pointer",
                          opacity: formData.agentCount >= currentTopologyInfo.maxAgents ? 0.3 : 1,
                          zIndex: 10,
                          transition: "all 0.15s ease",
                        }}
                      >
                        + 워커 추가 (최대 {currentTopologyInfo.maxAgents}명)
                      </button>
                    </>
                  );
                })()}

                {/* =========================================================== */}
                {/* 3. SEQUENTIAL (선형 파이프라인) */}
                {/* =========================================================== */}
                {formData.topology === "sequential" && (
                  <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "16px", overflowX: "auto", maxWidth: "100%", padding: "20px" }}>
                      {formData.agents.map((ag, idx) => {
                        const isSel = selectedAgentIndex === idx;
                        return (
                          <React.Fragment key={idx}>
                            <div
                              onClick={() => setSelectedAgentIndex(idx)}
                              className={`wb-node ${isSel ? "sel" : ""}`}
                              style={{ flex: "none" }}
                            >
                              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                <span className="wb-mono" style={{ fontSize: "11px", color: "#8b95a5" }}>STEP 0{idx + 1}</span>
                                <span style={{ width: "8px", height: "8px", borderRadius: "4px", backgroundColor: ag.color || "#3ddc97" }} />
                              </div>
                              <div style={{ fontSize: "15px", fontWeight: 700, color: "#e8ecf2", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                                {ag.name}
                              </div>
                              <div style={{ fontSize: "12px", color: "#8b95a5", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                                {ag.role}
                              </div>
                            </div>
                            {idx < formData.agents.length - 1 && (
                              <div className="wb-mono" style={{ color: "#3ddc97", fontSize: "22px", fontWeight: 700, flex: "none" }}>
                                ➔
                              </div>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* =========================================================== */}
                {/* 4. GENERATOR_CRITIC (생성자-비평가 루프) */}
                {/* =========================================================== */}
                {formData.topology === "generator_critic" && (
                  <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "28px" }}>
                      {/* Creator Node */}
                      <div
                        onClick={() => setSelectedAgentIndex(0)}
                        className={`wb-node ${selectedAgentIndex === 0 ? "sel" : ""}`}
                        style={{ width: "220px", height: "110px" }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <span className="wb-mono" style={{ fontSize: "11px", color: "#38bdf8" }}>01_CREATOR</span>
                          <span style={{ width: "8px", height: "8px", borderRadius: "4px", backgroundColor: "#38bdf8" }} />
                        </div>
                        <div style={{ fontSize: "15px", fontWeight: 700, color: "#e8ecf2", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                          {formData.agents[0]?.name}
                        </div>
                        <div style={{ fontSize: "12px", color: "#8b95a5", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                          {formData.agents[0]?.role}
                        </div>
                      </div>

                      {/* 양방향 루프 화살표 */}
                      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "8px" }}>
                        <span className="wb-mono" style={{ fontSize: "11px", color: "#3ddc97", backgroundColor: "#112a22", border: "1px solid #3ddc97", padding: "2px 10px", borderRadius: "12px" }}>
                          초안 제출 ➔
                        </span>
                        <span style={{ fontSize: "22px", color: "#3a4656", fontWeight: 700 }}>⇄</span>
                        <span className="wb-mono" style={{ fontSize: "11px", color: "#f87171", backgroundColor: "rgba(127, 29, 29, 0.4)", border: "1px solid rgba(185, 28, 28, 0.6)", padding: "2px 10px", borderRadius: "12px" }}>
                          ◀ 반려 루프
                        </span>
                      </div>

                      {/* Critic Node */}
                      <div
                        onClick={() => setSelectedAgentIndex(1)}
                        className={`wb-node ${selectedAgentIndex === 1 ? "sel" : ""}`}
                        style={{ width: "220px", height: "110px" }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <span className="wb-mono" style={{ fontSize: "11px", color: "#f87171" }}>02_CRITIC</span>
                          <span style={{ width: "8px", height: "8px", borderRadius: "4px", backgroundColor: "#f87171" }} />
                        </div>
                        <div style={{ fontSize: "15px", fontWeight: 700, color: "#e8ecf2", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                          {formData.agents[1]?.name}
                        </div>
                        <div style={{ fontSize: "12px", color: "#8b95a5", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                          {formData.agents[1]?.role}
                        </div>
                      </div>

                      {/* 만약 3명 이상일 경우 Finalizer 연결 */}
                      {formData.agents.length >= 3 && (
                        <>
                          <div className="wb-mono" style={{ color: "#3ddc97", fontSize: "20px", fontWeight: 700 }}>➔</div>
                          <div
                            onClick={() => setSelectedAgentIndex(2)}
                            className={`wb-node ${selectedAgentIndex === 2 ? "sel" : ""}`}
                            style={{ width: "220px", height: "110px" }}
                          >
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                              <span className="wb-mono" style={{ fontSize: "11px", color: "#a3adbc" }}>03_FINALIZER</span>
                              <span style={{ width: "8px", height: "8px", borderRadius: "4px", backgroundColor: "#f5a524" }} />
                            </div>
                            <div style={{ fontSize: "15px", fontWeight: 700, color: "#e8ecf2", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                              {formData.agents[2]?.name}
                            </div>
                            <div style={{ fontSize: "12px", color: "#8b95a5", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                              {formData.agents[2]?.role}
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                )}

                {/* =========================================================== */}
                {/* 5. CONSENSUS (합의 토론 원탁) */}
                {/* =========================================================== */}
                {formData.topology === "consensus" && (
                  <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "18px", maxWidth: "760px", width: "100%" }}>
                      {formData.agents.map((ag, idx) => {
                        const isSel = selectedAgentIndex === idx;
                        return (
                          <div
                            key={idx}
                            onClick={() => setSelectedAgentIndex(idx)}
                            className={`wb-node ${isSel ? "sel" : ""}`}
                            style={{ width: "100%" }}
                          >
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                              <span className="wb-mono" style={{ fontSize: "11px", color: "#8b95a5" }}>
                                {`NODE 0${idx + 1} (PEER)`}
                              </span>
                              <span style={{ width: "8px", height: "8px", borderRadius: "4px", backgroundColor: ag.color || "#3ddc97" }} />
                            </div>
                            <div style={{ fontSize: "15px", fontWeight: 700, color: "#e8ecf2", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                              {ag.name}
                            </div>
                            <div style={{ fontSize: "12px", color: "#8b95a5", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                              {ag.role}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* --------------------------------------------------------------- */}
          {/* [우측 패널 360px] 소울 & 도구 노드 인스펙터 */}
          {/* --------------------------------------------------------------- */}
          <div
            className="wb-scroll"
            style={{
              width: "360px",
              flex: "none",
              boxSizing: "border-box",
              padding: "20px",
              borderLeft: "1px solid #1d2430",
              display: "flex",
              flexDirection: "column",
              gap: "16px",
              overflowY: "auto",
              backgroundColor: "#0e1218",
            }}
          >
            {/* 노드 프로필 헤더 */}
            {currentAgent && (
              <>
                <div style={{ display: "flex", alignItems: "center", gap: "12px", paddingBottom: "12px", borderBottom: "1px solid #1d2430" }}>
                  <div
                    style={{
                      width: "44px",
                      height: "44px",
                      borderRadius: "12px",
                      backgroundColor: currentAgent.color || "#f59e0b",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: "20px",
                      flex: "none",
                    }}
                  >
                    👤
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: "16px", fontWeight: 700, color: "#e8ecf2", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {currentAgent.name}
                    </div>
                    <div className="wb-mono" style={{ fontSize: "11px", color: "#f5a524", marginTop: "3px" }}>
                      {currentAgent.isLeader ? "SUPERVISOR" : `NODE 0${selectedAgentIndex + 1}`}
                    </div>
                  </div>
                </div>

                {/* 프리셋 */}
                <div>
                  <p className="wb-lbl">에이전트 프리셋</p>
                  <div style={{ display: "flex", gap: "6px" }}>
                    <select
                      value=""
                      onChange={(e) => e.target.value && applyPreset(selectedAgentIndex, e.target.value)}
                      className="wb-fld"
                      style={{ flex: 1 }}
                    >
                      <option value="">프리셋 불러오기…</option>
                      {allPresets.map((p) => (
                        <option key={p.preset_id} value={p.preset_id}>
                          {p.builtin ? "★ " : ""}
                          {p.name} — {p.model || "선택 모델"} · {getToolPack(p.toolPack)?.label || "자동"}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={saveCurrentAsPreset}
                      className="wb-chip"
                      style={{ height: "36px", padding: "0 10px", fontSize: "11.5px", flex: "none" }}
                      title="현재 이름·역할·LLM·도구팩·데이터 도구를 프리셋으로 저장"
                    >
                      저장
                    </button>
                  </div>
                  {presetNotice && (
                    <p className="wb-mono" style={{ fontSize: "11px", color: "#6ff0b6", marginTop: "4px" }}>
                      {presetNotice}
                    </p>
                  )}
                </div>

                {/* 이름 */}
                <div>
                  <p className="wb-lbl">이름</p>
                  <input
                    type="text"
                    value={currentAgent.name}
                    onChange={(e) => updateAgentField(selectedAgentIndex, "name", e.target.value)}
                    className="wb-fld"
                  />
                </div>

                {/* 역할 */}
                <div>
                  <p className="wb-lbl">역할</p>
                  <input
                    type="text"
                    value={currentAgent.role}
                    onChange={(e) => updateAgentField(selectedAgentIndex, "role", e.target.value)}
                    className="wb-fld"
                  />
                </div>

                {/* 핵심 목표 */}
                <div>
                  <p className="wb-lbl">핵심 목표</p>
                  <input
                    type="text"
                    value={currentAgent.goal}
                    onChange={(e) => updateAgentField(selectedAgentIndex, "goal", e.target.value)}
                    className="wb-fld"
                  />
                </div>

                {/* 소울 (SOUL.md) */}
                <div>
                  <p className="wb-lbl">소울 (SOUL.md)</p>
                  <textarea
                    value={currentAgent.persona}
                    onChange={(e) => updateAgentField(selectedAgentIndex, "persona", e.target.value)}
                    rows={4}
                    className="wb-textarea"
                  />
                </div>

                {/* 실행 단계 */}
                <div>
                  <p className="wb-lbl">실행 단계</p>
                  <div style={{ display: "flex", flexDirection: "column", gap: "8px", fontSize: "13px" }}>
                    {(currentAgent.workflow_steps || ["전체 목표 분해", "워커별 파라미터 매핑", "병렬 실행 트리거"]).map(
                      (step, sIdx) => (
                        <div key={sIdx} style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                          <span className="wb-mono" style={{ color: "#6ff0b6", fontSize: "11px" }}>0{sIdx + 1}</span>
                          <input
                            type="text"
                            value={step}
                            onChange={(e) => updateWorkflowStep(selectedAgentIndex, sIdx, e.target.value)}
                            style={{
                              flex: 1,
                              height: "32px",
                              backgroundColor: "transparent",
                              border: "none",
                              borderBottom: "1px solid #27303d",
                              padding: "0 4px",
                              fontSize: "13px",
                              color: "#e8ecf2",
                              outline: "none",
                            }}
                          />
                        </div>
                      )
                    )}
                  </div>
                </div>

                {/* LLM */}
                <div>
                  <p className="wb-lbl">LLM</p>
                  <select
                    value={currentAgent.model || ""}
                    onChange={(e) => updateLoadout(selectedAgentIndex, { model: e.target.value || undefined })}
                    className="wb-fld"
                  >
                    <option value="">상단에서 선택한 모델 따름</option>
                    {modelOptions.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>

                {/* 도구팩 */}
                <div>
                  <p className="wb-lbl">도구팩 (Hermes가 실제로 허용하는 도구)</p>
                  <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                    {[undefined, ...TOOL_PACKS.map((p) => p.id)].map((packId) => {
                      const pack = getToolPack(packId);
                      const on = (currentAgent.toolPack || undefined) === packId;
                      return (
                        <button
                          key={packId || "auto"}
                          type="button"
                          onClick={() => updateLoadout(selectedAgentIndex, { toolPack: packId })}
                          className={`wb-chip ${on ? "on" : ""}`}
                          style={{ height: "auto", padding: "6px 10px", fontSize: "11.5px", textAlign: "left", display: "block" }}
                          title={pack?.description || "기존 자동 배정: zena(전체 도구) 또는 zena-fast"}
                        >
                          <div style={{ fontWeight: 700 }}>
                            {pack ? `${pack.icon} ${pack.label}` : "↺ 자동 배정 (기존)"}
                          </div>
                          <div style={{ fontSize: "10.5px", opacity: 0.7 }}>
                            {pack ? (pack.tools.length ? pack.tools.join(", ") : "도구 없음") : "zena 전체 도구가 열릴 수 있음"}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 데이터 도구 */}
                <div>
                  <p className="wb-lbl">
                    데이터 도구 · {(currentAgent.dataTools || []).length}개 (앱이 직접 조회해 프롬프트에 넣음)
                  </p>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                    {DATA_TOOLS.filter((t) => t.selectable).map((tool) => {
                      const selected = currentAgent.dataTools || [];
                      const isChecked = selected.includes(tool.id);
                      return (
                        <button
                          key={tool.id}
                          type="button"
                          onClick={() =>
                            updateLoadout(selectedAgentIndex, {
                              dataTools: isChecked ? selected.filter((d) => d !== tool.id) : [...selected, tool.id],
                            })
                          }
                          className={`wb-chip ${isChecked ? "on" : ""}`}
                          style={{ height: "28px", padding: "0 10px", fontSize: "11.5px" }}
                          title={tool.description}
                        >
                          {tool.icon} {tool.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        {/* ================================================================= */}
        {/* [BOTTOM FOOTER BAR] 64px */}
        {/* ================================================================= */}
        <div
          style={{
            height: "64px",
            flex: "none",
            borderTop: "1px solid #1d2430",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "0 24px",
            backgroundColor: "#0e1218",
          }}
        >
          {/* 좌측: 요약 상태 문구 */}
          <span style={{ fontSize: "13px", color: "#a3adbc" }}>
            에이전트 {formData.agents.length}명 · {currentTopologyInfo.name} · 도구 연결 {totalToolsCount}개
          </span>

          {/* 에러 메시지 알림 */}
          {errorMsg && (
            <span className="wb-mono" style={{ color: "#f87171", fontSize: "12px" }}>
              [ERR] {errorMsg}
            </span>
          )}

          {/* 우측: 초안 저장 & 배포 버튼 */}
          <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
            <button
              type="button"
              onClick={onClose}
              style={{
                height: "40px",
                padding: "0 18px",
                borderRadius: "10px",
                border: "1px solid #2a3340",
                backgroundColor: "transparent",
                color: "#e8ecf2",
                fontSize: "13px",
                cursor: "pointer",
                transition: "all 0.15s ease",
              }}
            >
              초안 저장
            </button>
            <button
              type="button"
              onClick={handleDeployRuntime}
              disabled={isSubmitting}
              style={{
                height: "40px",
                padding: "0 22px",
                borderRadius: "10px",
                border: "none",
                backgroundColor: "#3ddc97",
                color: "#06231a",
                fontWeight: 700,
                fontSize: "14px",
                cursor: isSubmitting ? "not-allowed" : "pointer",
                boxShadow: "0 0 15px rgba(61, 220, 151, 0.4)",
                opacity: isSubmitting ? 0.5 : 1,
                transition: "all 0.15s ease",
              }}
            >
              {isSubmitting ? "배포 중..." : `런타임 배포 · ${formData.agents.length} 에이전트`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
