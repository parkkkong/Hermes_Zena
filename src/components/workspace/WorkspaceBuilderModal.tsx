import React, { useState } from "react";
import {
  CustomWorkspaceInput,
  CustomAgentInput,
  InteriorTheme,
  WorkspaceConfig,
} from "@/types/workspace";
import {
  WORKSPACE_PRESETS,
  AVAILABLE_MCP_TOOLS,
  AVAILABLE_STATION_TYPES,
} from "@/constants/workspacePresets";
import { transformCustomInputToConfig, saveCustomWorkspaceToStorage } from "@/utils/workspaceStorage";

type Props = {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (newConfig: WorkspaceConfig) => void;
};

// 기본 빈 양식
const EMPTY_CUSTOM_INPUT: CustomWorkspaceInput = {
  title: "",
  subtitle: "",
  icon: "🏢",
  themeColor: "#00ff66",
  interiorTheme: "cyber_lab",
  description: "",
  leader: {
    agent_id: "agent_leader",
    name: "총괄 디렉터",
    role: "수석 오케스트레이터",
    color: "#f59e0b",
    persona: "당신은 팀의 총괄 디렉터로서 전체 업무 목표를 수립하고 4개 분과 에이전트에게 서브태스크를 배분하며 결과를 취합하는 리더입니다.",
    goal: "프로젝트 전 과정 목표 달성 및 최종 결과물 감수",
    workflow_steps: ["1. 목표 분석", "2. 태스크 분배", "3. 중간 점검", "4. 최종 승인"],
    mcp_tools: ["web_search", "markdown_memo"],
  },
  subAgents: [
    {
      agent_id: "agent_sub_1",
      zoneName: "1분과 리서치",
      stationType: "kr_desk",
      name: "수석 연구원",
      role: "자료 조사 및 팩트체크",
      color: "#38bdf8",
      persona: "웹과 내부 지식베이스를 탐색하여 객관적인 데이터와 팩트를 수집하고 검증하는 전문 분석가입니다.",
      goal: "관련 선행자료 및 핵심 데이터셋 확보",
      workflow_steps: ["키워드 분석", "데이터 수집", "요약 리포트 작성"],
      mcp_tools: ["web_search", "vault_search_notes"],
    },
    {
      agent_id: "agent_sub_2",
      zoneName: "2분과 분석실",
      stationType: "crypto_desk",
      name: "데이터 사이언티스트",
      role: "통계 및 모델링",
      color: "#34d399",
      persona: "수집된 데이터를 정제하고 파이썬 수치 연산과 머신러닝 모델을 활용해 인사이트를 도출합니다.",
      goal: "수치 데이터 패턴 분석 및 시각화 차트 생성",
      workflow_steps: ["데이터 정제", "통계 연산", "시각화 그래프 도출"],
      mcp_tools: ["python_eval", "render_chart"],
    },
    {
      agent_id: "agent_sub_3",
      zoneName: "3분과 엔지니어링",
      stationType: "deriv_desk",
      name: "시스템 개발자",
      role: "아키텍처 및 구현",
      color: "#a855f7",
      persona: "요구사항에 맞는 견고한 코드와 시스템 아키텍처를 작성하고 자동화 파이프라인을 구축합니다.",
      goal: "프로덕션급 코드 작성 및 버그 없는 실행 보장",
      workflow_steps: ["설계 명세 작성", "모듈 구현", "테스트 검증"],
      mcp_tools: ["code_analyzer", "run_command"],
    },
    {
      agent_id: "agent_sub_4",
      zoneName: "4분과 문서화",
      stationType: "rag_shelf",
      name: "테크니컬 라이터",
      role: "최종 산출물 정리",
      color: "#f43f5e",
      persona: "전문적인 지식을 누구나 이해하기 쉬운 고품질의 보고서, 마크다운 문서, 슬라이드로 패키징합니다.",
      goal: "최종 배포용 완결 보고서 작성",
      workflow_steps: ["문서 구조화", "본문 작성", "Word/PDF 내보내기"],
      mcp_tools: ["docx_generator", "vault_read_file"],
    },
  ],
};

const THEME_OPTIONS: Array<{ id: InteriorTheme; code: string; name: string; icon: string }> = [
  { id: "office", code: "OFFICE", name: "로펌/마호가니", icon: "💼" },
  { id: "trading", code: "TRADING", name: "퀀트/전광판", icon: "📈" },
  { id: "clinic", code: "CLINIC", name: "한옥/대청마루", icon: "🏛️" },
  { id: "cyber_lab", code: "CYBER_LAB", name: "연산랙/슬레이트", icon: "⚡" },
  { id: "music_studio", code: "AUDIO", name: "음향/체리우드", icon: "🎵" },
  { id: "video_studio", code: "VIDEO", name: "VFX/타임라인", icon: "🎬" },
];

const TOOL_ICONS: Record<string, string> = {
  web_search: "🔍",
  read_url_content: "🔗",
  arxiv_search: "📚",
  bigquery_query: "🗄️",
  data_autocleaning: "🧹",
  sqx_backtest_runner: "📈",
  render_chart: "📊",
  python_eval: "🐍",
  vault_search_notes: "🧠",
  vault_read_file: "📖",
  docx_generator: "📄",
  markdown_memo: "📌",
  run_command: "💻",
  git_workflow: "🐙",
  code_analyzer: "⚙️",
  generate_image: "🎨",
  rvc_tts_voice: "🎙️",
};

export const TOOL_CYBER_META: Record<string, { code: string; spec: string }> = {
  web_search: { code: "SEARCH", spec: "실시간 웹 SERP 엔진 및 뉴스 쿼리" },
  read_url_content: { code: "SCRAP", spec: "URL 마크다운 파서 및 본문 텍스트 추출" },
  arxiv_search: { code: "ARXIV", spec: "글로벌 학술 논문 및 프리프린트 벡터 쿼리" },
  bigquery_query: { code: "BIGQUERY", spec: "페타바이트 DW 대규모 SQL 파이프라인" },
  data_autocleaning: { code: "CLEANER", spec: "결측치/이상치 자동 감지 및 데이터 정제" },
  sqx_backtest_runner: { code: "BACKTEST", spec: "금융 틱 데이터 전략 백테스트 & 샤프비율" },
  render_chart: { code: "CHART", spec: "인터랙티브 캔들스틱/추세선 SVG 시각화" },
  python_eval: { code: "PYTHON", spec: "NumPy/Pandas 수치 연산 및 머신러닝 실행" },
  vault_search_notes: { code: "OBSIDIAN", spec: "PKM 로컬 지식베이스 시맨틱 벡터 RAG" },
  vault_read_file: { code: "VAULT_IO", spec: "로컬 마크다운 문서 및 기술 레퍼런스 열람" },
  docx_generator: { code: "DOCX", spec: "공식 Word/PDF 엔터프라이즈 보고서 생성" },
  markdown_memo: { code: "STASH", spec: "사고 체인(CoT) 세션 브리핑 자동 메모" },
  run_command: { code: "SHELL", spec: "샌드박스 CLI 셸 커맨드 프로세스 제어" },
  git_workflow: { code: "GIT_OPS", spec: "Git 커밋/브랜치 머지/PR 워크플로 자동화" },
  code_analyzer: { code: "LINTER", spec: "AST 정적 분석 & 코드 리팩토링 무결성 검증" },
  generate_image: { code: "IMAGE", spec: "생성형 AI 고해상도 아키텍처 다이어그램" },
  rvc_tts_voice: { code: "VOICE", spec: "RVC 실시간 AI 음성 브리핑 합성" },
};

const TOOL_FILTER_CATEGORIES = [
  { id: "all", label: "ALL" },
  { id: "search", label: "WEB" },
  { id: "data", label: "DATA" },
  { id: "docs", label: "DOCS" },
  { id: "dev", label: "DEV" },
  { id: "media", label: "MEDIA" },
];

export const WorkspaceBuilderModal = ({ isOpen, onClose, onCreated }: Props) => {
  // 폼 상태
  const [formData, setFormData] = useState<CustomWorkspaceInput>(WORKSPACE_PRESETS[0]);
  const [activeTab, setActiveTab] = useState<"general" | "leader" | "subAgents">("general");
  const [activeSubIndex, setActiveSubIndex] = useState<number>(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [collabMode, setCollabMode] = useState<"auto" | "sequential">("auto");
  const [reasoningDepth, setReasoningDepth] = useState<"cot" | "fast">("cot");
  const [reportTiming, setReportTiming] = useState<"realtime" | "batch">("realtime");

  // MCP 도구 필터 및 호버 상태
  const [leaderToolFilter, setLeaderToolFilter] = useState<string>("all");
  const [subToolFilter, setSubToolFilter] = useState<string>("all");
  const [hoveredLeaderTool, setHoveredLeaderTool] = useState<string | null>(null);
  const [hoveredSubTool, setHoveredSubTool] = useState<string | null>(null);

  // 중앙 캔버스 & 우측 텔레메트리 상호작용 선택 상태
  const [selectedInspectAgentId, setSelectedInspectAgentId] = useState<"leader" | "sub_0" | "sub_1" | "sub_2" | "sub_3">("leader");

  const handleSelectInspectAgent = (agentKey: "leader" | number) => {
    if (agentKey === "leader") {
      setSelectedInspectAgentId("leader");
      setActiveTab("leader");
    } else {
      setSelectedInspectAgentId(`sub_${agentKey}` as any);
      setActiveTab("subAgents");
      setActiveSubIndex(agentKey);
    }
  };

  if (!isOpen) return null;

  // 프리셋 로드
  const handleSelectPreset = (preset: CustomWorkspaceInput) => {
    setFormData(JSON.parse(JSON.stringify(preset)));
    setErrorMsg(null);
  };

  // 빈 양식 로드
  const handleResetEmpty = () => {
    setFormData(JSON.parse(JSON.stringify(EMPTY_CUSTOM_INPUT)));
    setErrorMsg(null);
  };

  // MCP 도구 토글 (리더용)
  const toggleLeaderTool = (toolId: string) => {
    setFormData((prev) => {
      const current = prev.leader.mcp_tools || [];
      const updated = current.includes(toolId)
        ? current.filter((t) => t !== toolId)
        : [...current, toolId];
      return {
        ...prev,
        leader: { ...prev.leader, mcp_tools: updated },
      };
    });
  };

  // 리더 도구 전체 선택 / 해제 토글
  const handleToggleAllLeaderTools = () => {
    setFormData((prev) => {
      const current = prev.leader.mcp_tools || [];
      const isAllSelected = current.length === AVAILABLE_MCP_TOOLS.length;
      return {
        ...prev,
        leader: {
          ...prev.leader,
          mcp_tools: isAllSelected ? [] : AVAILABLE_MCP_TOOLS.map((t) => t.id),
        },
      };
    });
  };

  // 리더 추천 셋 자동 선택
  const handleSelectLeaderPresetTools = () => {
    const recommended = [
      "web_search",
      "read_url_content",
      "bigquery_query",
      "python_eval",
      "git_workflow",
      "docx_generator",
    ];
    setFormData((prev) => ({
      ...prev,
      leader: { ...prev.leader, mcp_tools: recommended },
    }));
  };

  // MCP 도구 토글 (서브 에이전트용)
  const toggleSubAgentTool = (subIdx: number, toolId: string) => {
    setFormData((prev) => {
      const updatedSubs = [...prev.subAgents];
      const target = updatedSubs[subIdx];
      const current = target.mcp_tools || [];
      const updatedTools = current.includes(toolId)
        ? current.filter((t) => t !== toolId)
        : [...current, toolId];
      updatedSubs[subIdx] = { ...target, mcp_tools: updatedTools };
      return { ...prev, subAgents: updatedSubs };
    });
  };

  // 서브 도구 전체 선택 / 해제 토글
  const handleToggleAllSubTools = (subIdx: number) => {
    setFormData((prev) => {
      const updatedSubs = [...prev.subAgents];
      const target = updatedSubs[subIdx];
      const current = target.mcp_tools || [];
      const isAllSelected = current.length === AVAILABLE_MCP_TOOLS.length;
      updatedSubs[subIdx] = {
        ...target,
        mcp_tools: isAllSelected ? [] : AVAILABLE_MCP_TOOLS.map((t) => t.id),
      };
      return { ...prev, subAgents: updatedSubs };
    });
  };

  // 서브 추천 셋 자동 선택
  const handleSelectSubPresetTools = (subIdx: number) => {
    const target = formData.subAgents[subIdx];
    const textContext = `${target.role} ${target.persona} ${target.goal}`.toLowerCase();
    let recommended: string[] = [];

    if (textContext.includes("리서치") || textContext.includes("조사") || textContext.includes("논문")) {
      recommended = ["web_search", "arxiv_search", "vault_search_notes", "read_url_content"];
    } else if (textContext.includes("데이터") || textContext.includes("퀀트") || textContext.includes("분석") || textContext.includes("통계")) {
      recommended = ["python_eval", "bigquery_query", "render_chart", "data_autocleaning"];
    } else if (textContext.includes("개발") || textContext.includes("엔지니어") || textContext.includes("코드")) {
      recommended = ["code_analyzer", "git_workflow", "run_command", "web_search"];
    } else if (textContext.includes("문서") || textContext.includes("기획") || textContext.includes("특허") || textContext.includes("법률")) {
      recommended = ["docx_generator", "vault_read_file", "markdown_memo", "read_url_content"];
    } else {
      recommended = ["web_search", "read_url_content", "render_chart", "docx_generator"];
    }

    setFormData((prev) => {
      const updatedSubs = [...prev.subAgents];
      updatedSubs[subIdx] = { ...updatedSubs[subIdx], mcp_tools: recommended };
      return { ...prev, subAgents: updatedSubs };
    });
  };

  // 서브 에이전트 필드 업데이트
  const updateSubAgentField = (
    subIdx: number,
    field: keyof CustomAgentInput,
    value: any
  ) => {
    setFormData((prev) => {
      const updatedSubs = [...prev.subAgents];
      updatedSubs[subIdx] = { ...updatedSubs[subIdx], [field]: value };
      return { ...prev, subAgents: updatedSubs };
    });
  };

  // 리더 워크플로 단계 업데이트
  const updateLeaderWorkflowStep = (stepIdx: number, val: string) => {
    setFormData((prev) => {
      const steps = [...(prev.leader.workflow_steps || [])];
      steps[stepIdx] = val;
      return {
        ...prev,
        leader: { ...prev.leader, workflow_steps: steps },
      };
    });
  };

  // 서브 에이전트 워크플로 단계 업데이트
  const updateSubWorkflowStep = (subIdx: number, stepIdx: number, val: string) => {
    setFormData((prev) => {
      const updatedSubs = [...prev.subAgents];
      const steps = [...(updatedSubs[subIdx].workflow_steps || [])];
      steps[stepIdx] = val;
      updatedSubs[subIdx] = { ...updatedSubs[subIdx], workflow_steps: steps };
      return { ...prev, subAgents: updatedSubs };
    });
  };

  // 생성 및 배포 제출
  const handleSubmit = async () => {
    if (!formData.title.trim()) {
      setErrorMsg("워크스페이스 이름을 입력해주세요.");
      setActiveTab("general");
      return;
    }
    if (!formData.leader.name.trim()) {
      setErrorMsg("총괄 감독관 이름을 입력해주세요.");
      setActiveTab("leader");
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);

    try {
      const finalConfig = transformCustomInputToConfig(formData);
      saveCustomWorkspaceToStorage(finalConfig);
      setTimeout(() => {
        setIsSubmitting(false);
        onCreated(finalConfig);
        onClose();
      }, 400);
    } catch (err: any) {
      setErrorMsg(err.message || "생성 중 오류가 발생했습니다.");
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/95 backdrop-blur-md flex items-center justify-center p-2 sm:p-4 select-none animate-fadeIn font-mono">
      <div className="w-[98vw] max-w-[1780px] h-[96vh] max-h-[980px] bg-[#06070a] border-2 border-zinc-800 rounded-2xl shadow-[0_0_80px_rgba(0,0,0,1)] flex flex-col overflow-hidden text-zinc-200">
        
        {/* ================= 1. 상단 타이틀 바 & 프리셋 퀵 스위처 ================= */}
        <div className="h-14 px-6 bg-black border-b border-zinc-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <span className="w-8 h-8 rounded-lg bg-[#00ff66]/10 text-[#00ff66] flex items-center justify-center text-base border border-[#00ff66]/40 shadow-[0_0_10px_rgba(0,255,102,0.25)]">
              ⚡
            </span>
            <div className="flex items-center gap-2.5">
              <h2 className="text-[15px] font-black tracking-wider text-white uppercase flex items-center gap-2.5">
                HERMES // AGENT_STUDIO_OS
                <span className="text-[10.5px] font-mono px-2.5 py-0.5 rounded border border-[#00ff66]/40 text-[#00ff66] bg-[#00ff66]/10 shadow-[0_0_8px_rgba(0,255,102,0.2)]">
                  v4.2 // 12_GRID_STAGE
                </span>
              </h2>
            </div>
          </div>

          {/* 프리셋 원클릭 퀵 셀렉터 */}
          <div className="flex items-center gap-2.5 text-[12px]">
            <span className="text-zinc-500 font-bold text-[11px] tracking-wider hidden md:inline">
              // PRESETS:
            </span>
            {WORKSPACE_PRESETS.map((preset) => {
              const isMatch = formData.title === preset.title;
              const shortCode =
                preset.id === "ip_lawfirm"
                  ? "IP_PATENT"
                  : preset.id === "biomed_research_lab"
                  ? "BIO_HEALTH"
                  : "AI_STARTUP";
              return (
                <button
                  key={preset.id}
                  onClick={() => handleSelectPreset(preset)}
                  className={`px-3 py-1.5 rounded-lg border text-[11.5px] font-mono tracking-wider transition-all duration-150 flex items-center gap-2 ${
                    isMatch
                      ? "bg-[#00ff66]/15 border-[#00ff66] text-[#00ff66] font-bold shadow-[0_0_12px_rgba(0,255,102,0.35)] scale-[1.02]"
                      : "bg-black/60 border-zinc-800 text-zinc-400 hover:border-[#00ff66] hover:text-[#00ff66] hover:shadow-[0_0_10px_rgba(0,255,102,0.25)] hover:bg-[#00ff66]/5"
                  }`}
                >
                  <span className="text-sm">{preset.icon}</span>
                  <span className="font-bold">{shortCode}</span>
                </button>
              );
            })}

            <button
              onClick={handleResetEmpty}
              className="px-2.5 py-1.5 rounded-lg border border-zinc-800 bg-black/60 text-zinc-500 hover:border-[#ff3366] hover:text-[#ff3366] hover:shadow-[0_0_8px_rgba(255,51,102,0.3)] text-[11px] font-bold transition-all ml-1"
            >
              [RESET]
            </button>

            <button
              onClick={onClose}
              className="w-8 h-8 ml-3 rounded-lg border border-zinc-800 bg-zinc-900/60 hover:border-[#00ff66] hover:text-[#00ff66] hover:shadow-[0_0_12px_rgba(0,255,102,0.4)] flex items-center justify-center text-zinc-400 text-sm font-bold transition-all duration-150"
            >
              ✕
            </button>
          </div>
        </div>

        {/* ================= 2. 12-GRID 3단 대시보드 메인 스테이지 ================= */}
        <div className="flex-1 flex overflow-hidden">
          
          {/* ◀ [좌측 ~28%] 슬림 설정 드로어 (스텝형 아코디언) */}
          <div className="w-[28%] min-w-[360px] border-r border-zinc-800 flex flex-col overflow-hidden bg-[#07080e] shrink-0 font-mono">
            {/* 설정 단계 서브 탭 (선택 시 테두리만 형광 네온 발광, 큼직한 폰트) */}
            <div className="p-3.5 bg-black border-b border-zinc-800 shrink-0">
              <div className="flex p-1 bg-[#0a0b12] rounded-xl border border-zinc-800 gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab("general")}
                  className={`flex-1 py-3 px-2 text-[14px] font-black tracking-wider rounded-lg transition-all duration-150 flex items-center justify-center gap-1.5 uppercase ${
                    activeTab === "general"
                      ? "bg-black border-2 border-[#00ff66] text-[#00ff66] shadow-[0_0_16px_rgba(0,255,102,0.35)]"
                      : "bg-black/40 border border-transparent text-zinc-400 hover:text-[#00ff66] hover:border-[#00ff66]/40"
                  }`}
                >
                  <span className="text-[12px] opacity-75">01</span>
                  <span>// POD_ENV</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("leader")}
                  className={`flex-1 py-3 px-2 text-[14px] font-black tracking-wider rounded-lg transition-all duration-150 flex items-center justify-center gap-1.5 uppercase ${
                    activeTab === "leader"
                      ? "bg-black border-2 border-[#00ff66] text-[#00ff66] shadow-[0_0_16px_rgba(0,255,102,0.35)]"
                      : "bg-black/40 border border-transparent text-zinc-400 hover:text-[#00ff66] hover:border-[#00ff66]/40"
                  }`}
                >
                  <span className="text-[12px] opacity-75">02</span>
                  <span>// LEADER</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("subAgents")}
                  className={`flex-1 py-3 px-2 text-[14px] font-black tracking-wider rounded-lg transition-all duration-150 flex items-center justify-center gap-1.5 uppercase ${
                    activeTab === "subAgents"
                      ? "bg-black border-2 border-[#00ff66] text-[#00ff66] shadow-[0_0_16px_rgba(0,255,102,0.35)]"
                      : "bg-black/40 border border-transparent text-zinc-400 hover:text-[#00ff66] hover:border-[#00ff66]/40"
                  }`}
                >
                  <span className="text-[12px] opacity-75">03</span>
                  <span>// NODES</span>
                </button>
              </div>
            </div>

            {/* 슬림 드로어 폼 스크롤 바디 (시원한 폰트, 넉넉한 높이, 여유로운 행간) */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4 no-scrollbar">
              
              {/* TAB 1: 룸 환경 및 테마 */}
              {activeTab === "general" && (
                <div className="space-y-4 animate-fadeIn">
                  {/* 식별 정보 */}
                  <div className="bg-[#0a0b12] p-4 rounded-xl border border-zinc-800 space-y-4">
                    <div className="text-[14px] font-black text-[#00ff66] uppercase tracking-wider flex items-center justify-between">
                      <span>// 01_POD_IDENTIFIER</span>
                      <span className="text-zinc-500 font-mono text-[11.5px] font-bold">THEME: {formData.interiorTheme.toUpperCase()}</span>
                    </div>

                    <div>
                      <label className="block text-[13px] font-bold text-zinc-300 mb-1.5">POD_NAME *</label>
                      <input
                        type="text"
                        value={formData.title}
                        onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                        placeholder="예: 지식재산권 & 특허 소송팀"
                        className="w-full h-12 px-4 bg-black/90 border border-zinc-800 rounded-lg text-[15px] text-white focus:border-2 focus:border-[#00ff66] focus:text-[#00ff66] focus:shadow-[0_0_14px_rgba(0,255,102,0.3)] focus:outline-none transition-all leading-normal font-semibold"
                      />
                    </div>

                    <div className="grid grid-cols-12 gap-3">
                      <div className="col-span-4">
                        <label className="block text-[13px] font-bold text-zinc-300 mb-1.5">ICON</label>
                        <input
                          type="text"
                          value={formData.icon}
                          onChange={(e) => setFormData({ ...formData, icon: e.target.value })}
                          className="w-full h-12 text-center bg-black/90 border border-zinc-800 rounded-lg text-2xl focus:border-2 focus:border-[#00ff66] focus:outline-none transition-all"
                        />
                      </div>
                      <div className="col-span-8">
                        <label className="block text-[13px] font-bold text-zinc-300 mb-1.5">THEME_HEX</label>
                        <div className="flex items-center gap-3 h-12 px-4 bg-black/90 border border-zinc-800 rounded-lg">
                          <input
                            type="color"
                            value={formData.themeColor}
                            onChange={(e) => setFormData({ ...formData, themeColor: e.target.value })}
                            className="w-8 h-8 rounded border-0 cursor-pointer bg-transparent shrink-0"
                          />
                          <span className="text-[14px] font-mono text-zinc-200 font-bold">{formData.themeColor}</span>
                        </div>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[13px] font-bold text-zinc-300 mb-1.5">MISSION_TAGLINE</label>
                      <input
                        type="text"
                        value={formData.subtitle}
                        onChange={(e) => setFormData({ ...formData, subtitle: e.target.value })}
                        placeholder="선행기술 조사부터 판례 분석, 소송 방어까지"
                        className="w-full h-12 px-4 bg-black/90 border border-zinc-800 rounded-lg text-[14.5px] text-zinc-200 focus:border-2 focus:border-[#00ff66] focus:outline-none transition-all leading-normal"
                      />
                    </div>
                  </div>

                  {/* 6종 테마 환경 선택 (선택 시 테두리만 형광 네온 발광, 큼직한 버튼 카드) */}
                  <div className="bg-[#0a0b12] p-4 rounded-xl border border-zinc-800 space-y-3">
                    <div className="text-[14px] font-black text-[#00ff66] uppercase tracking-wider flex items-center justify-between">
                      <span>// 02_SPATIAL_THEME</span>
                      <span className="text-zinc-500 font-mono text-[12px] font-bold">6_RIGS</span>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      {THEME_OPTIONS.map((theme) => {
                        const isSelected = formData.interiorTheme === theme.id;
                        return (
                          <button
                            key={theme.id}
                            type="button"
                            onClick={() => setFormData({ ...formData, interiorTheme: theme.id })}
                            className={`p-3.5 rounded-xl border-2 text-left transition-all ${
                              isSelected
                                ? "bg-black border-[#00ff66] text-white shadow-[0_0_16px_rgba(0,255,102,0.4)]"
                                : "bg-black/60 border-zinc-800 text-zinc-400 hover:border-[#00ff66]/60 hover:text-white"
                            }`}
                          >
                            <div className="flex items-center justify-between mb-2">
                              <span className="text-2xl">{theme.icon}</span>
                              <span
                                className={`text-[10.5px] font-mono px-2 py-0.5 rounded border font-bold ${
                                  isSelected
                                    ? "border-[#00ff66] text-[#00ff66] bg-[#00ff66]/10"
                                    : "border-zinc-800 text-zinc-600 bg-zinc-900/40"
                                }`}
                              >
                                {isSelected ? "ACTIVE" : "SELECT"}
                              </span>
                            </div>
                            <div className={`text-[14px] font-black tracking-tight ${isSelected ? "text-[#00ff66]" : "text-zinc-200"}`}>
                              [{theme.code}]
                            </div>
                            <div className="text-[12px] text-zinc-400 truncate mt-0.5">{theme.name}</div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* 미션 디렉티브 */}
                  <div className="bg-[#0a0b12] p-4 rounded-xl border border-zinc-800 space-y-2">
                    <div className="text-[14px] font-black text-[#00ff66] uppercase tracking-wider">
                      // 03_MISSION_DIRECTIVES
                    </div>
                    <textarea
                      value={formData.description}
                      onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                      rows={4}
                      placeholder="특허 침해 소송 및 라이선싱 분쟁을 전담하는 5인 AI 법률 전문가 워크스페이스"
                      className="w-full p-4 bg-black/90 border border-zinc-800 rounded-lg text-[14px] text-zinc-200 focus:border-2 focus:border-[#00ff66] focus:outline-none resize-none leading-relaxed transition-all"
                    />
                  </div>

                  {/* 오케스트레이션 규칙 */}
                  <div className="bg-[#0a0b12] p-4 rounded-xl border border-zinc-800 space-y-3">
                    <div className="text-[14px] font-black text-[#00ff66] uppercase tracking-wider">
                      // 04_DISPATCH_RULES
                    </div>
                    <div className="grid grid-cols-3 gap-3">
                      <button
                        type="button"
                        onClick={() => setCollabMode(collabMode === "auto" ? "sequential" : "auto")}
                        className="p-3.5 bg-black border border-zinc-800 rounded-lg text-center hover:border-2 hover:border-[#00ff66] transition-all cursor-pointer"
                      >
                        <div className="text-zinc-500 text-[11px] mb-1 font-bold">COLLAB</div>
                        <div className="text-[#00ff66] font-bold text-[13.5px] uppercase">{collabMode}</div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setReasoningDepth(reasoningDepth === "cot" ? "fast" : "cot")}
                        className="p-3.5 bg-black border border-zinc-800 rounded-lg text-center hover:border-2 hover:border-[#00ff66] transition-all cursor-pointer"
                      >
                        <div className="text-zinc-500 text-[11px] mb-1 font-bold">REASONING</div>
                        <div className="text-[#00ff66] font-bold text-[13.5px] uppercase">{reasoningDepth}</div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setReportTiming(reportTiming === "realtime" ? "batch" : "realtime")}
                        className="p-3.5 bg-black border border-zinc-800 rounded-lg text-center hover:border-2 hover:border-[#00ff66] transition-all cursor-pointer"
                      >
                        <div className="text-zinc-500 text-[11px] mb-1 font-bold">STREAM</div>
                        <div className="text-[#00ff66] font-bold text-[13.5px] uppercase">{reportTiming}</div>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: 총괄 리더 설정 */}
              {activeTab === "leader" && (
                <div className="space-y-4 animate-fadeIn">
                  <div className="p-4 rounded-xl bg-black border-2 border-amber-400/80 shadow-[0_0_18px_rgba(245,158,11,0.25)] flex items-center justify-between text-[14px]">
                    <span className="text-amber-300 font-black flex items-center gap-2">
                      👑 [ROOT_DISPATCHER]
                    </span>
                    <span className="text-[12px] px-3 py-1 rounded border border-amber-400/40 text-amber-300 font-bold bg-amber-500/10">
                      COUNCIL_POD
                    </span>
                  </div>

                  {/* 기본 정보 */}
                  <div className="bg-[#0a0b12] p-4 rounded-xl border border-zinc-800 space-y-4">
                    <div className="grid grid-cols-12 gap-3">
                      <div className="col-span-6">
                        <label className="block text-[13px] font-bold text-zinc-300 mb-1.5">NAME *</label>
                        <input
                          type="text"
                          value={formData.leader.name}
                          onChange={(e) => setFormData({ ...formData, leader: { ...formData.leader, name: e.target.value } })}
                          className="w-full h-12 px-4 bg-black/90 border border-zinc-800 rounded-lg text-[15px] text-white focus:border-2 focus:border-[#00ff66] focus:text-[#00ff66] focus:outline-none transition-all leading-normal font-semibold"
                        />
                      </div>
                      <div className="col-span-6">
                        <label className="block text-[13px] font-bold text-zinc-300 mb-1.5">ROLE</label>
                        <input
                          type="text"
                          value={formData.leader.role}
                          onChange={(e) => setFormData({ ...formData, leader: { ...formData.leader, role: e.target.value } })}
                          className="w-full h-12 px-4 bg-black/90 border border-zinc-800 rounded-lg text-[15px] text-white focus:border-2 focus:border-[#00ff66] focus:outline-none transition-all leading-normal font-semibold"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[13px] font-bold text-zinc-300 mb-1.5">PRIMARY_OBJECTIVE</label>
                      <input
                        type="text"
                        value={formData.leader.goal}
                        onChange={(e) => setFormData({ ...formData, leader: { ...formData.leader, goal: e.target.value } })}
                        className="w-full h-12 px-4 bg-black/90 border border-zinc-800 rounded-lg text-[14.5px] text-white focus:border-2 focus:border-[#00ff66] focus:outline-none transition-all leading-normal"
                      />
                    </div>

                    <div>
                      <label className="block text-[13px] font-bold text-zinc-300 mb-1.5">SYSTEM_PROMPT</label>
                      <textarea
                        value={formData.leader.persona}
                        onChange={(e) => setFormData({ ...formData, leader: { ...formData.leader, persona: e.target.value } })}
                        rows={4}
                        className="w-full p-4 bg-black/90 border border-zinc-800 rounded-lg text-[14px] text-zinc-200 focus:border-2 focus:border-[#00ff66] focus:outline-none resize-none leading-relaxed transition-all"
                      />
                    </div>
                  </div>

                  {/* 4단계 워크플로 */}
                  <div className="bg-[#0a0b12] p-4 rounded-xl border border-zinc-800 space-y-2.5">
                    <div className="text-[13.5px] font-black text-zinc-300 tracking-wider">
                      // DISPATCH_PIPELINE [4-STAGE]
                    </div>
                    <div className="space-y-2">
                      {(formData.leader.workflow_steps || ["목표 분석", "태스크 분배", "중간 점검", "최종 승인"]).map((step, sIdx) => (
                        <div key={sIdx} className="flex items-center gap-3 bg-black/90 border border-zinc-800 rounded-lg px-4 py-2.5">
                          <span className="text-[13px] font-bold text-amber-400 font-mono">0{sIdx + 1}.</span>
                          <input
                            type="text"
                            value={step}
                            onChange={(e) => updateLeaderWorkflowStep(sIdx, e.target.value)}
                            className="w-full bg-transparent text-[14px] text-zinc-200 focus:outline-none"
                          />
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* MCP 도구 권한 (2열 대형 모듈 스위치 버튼) */}
                  <div className="bg-[#0a0b12] p-4 rounded-xl border border-zinc-800 space-y-3">
                    <div className="flex items-center justify-between text-[13.5px]">
                      <span className="font-black text-zinc-300 tracking-wider">// ATTACHED_MCP_TOOLS</span>
                      <span className="text-[#00ff66] font-bold font-mono text-[13px]">
                        {(formData.leader.mcp_tools || []).length} ACTIVE
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 max-h-[380px] overflow-y-auto no-scrollbar pt-1">
                      {AVAILABLE_MCP_TOOLS.map((tool) => {
                        const isChecked = (formData.leader.mcp_tools || []).includes(tool.id);
                        const cyberMeta = TOOL_CYBER_META[tool.id] || { code: tool.name.toUpperCase().slice(0, 7), spec: tool.description };

                        return (
                          <button
                            key={tool.id}
                            type="button"
                            onClick={() => toggleLeaderTool(tool.id)}
                            onMouseEnter={() => setHoveredLeaderTool(tool.id)}
                            onMouseLeave={() => setHoveredLeaderTool(null)}
                            className={`p-3.5 rounded-xl border-2 text-left transition-all flex items-center gap-3 cursor-pointer ${
                              isChecked
                                ? "bg-black border-[#00ff66] text-white shadow-[0_0_16px_rgba(0,255,102,0.4)]"
                                : "bg-black/80 border-zinc-800 text-zinc-400 hover:border-[#00ff66]/60 hover:text-white"
                            }`}
                          >
                            <span className="text-2xl shrink-0">{TOOL_ICONS[tool.id] || "⚙️"}</span>
                            <div className="min-w-0 flex-1">
                              <div className={`text-[14px] font-black font-mono truncate ${isChecked ? "text-[#00ff66]" : "text-zinc-200"}`}>
                                [{cyberMeta.code}]
                              </div>
                              <div className="text-[12px] text-zinc-400 truncate mt-0.5 leading-snug">
                                {cyberMeta.spec}
                              </div>
                            </div>
                            <span
                              className={`text-[10.5px] font-mono px-2 py-0.5 rounded border shrink-0 font-bold ${
                                isChecked ? "border-[#00ff66] text-[#00ff66] bg-[#00ff66]/10" : "border-zinc-800 text-zinc-600 bg-zinc-900/40"
                              }`}
                            >
                              {isChecked ? "ON" : "OFF"}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: 4대 분과 노드 설정 */}
              {activeTab === "subAgents" && (
                <div className="space-y-4 animate-fadeIn">
                  {/* 4분면 탭 선택자 (선택 시 테두리만 형광 네온 발광) */}
                  <div className="grid grid-cols-4 p-1.5 bg-black rounded-xl border border-zinc-800 gap-2 text-[13px]">
                    {formData.subAgents.map((sub, idx) => {
                      const isSelected = activeSubIndex === idx;
                      const quadrantLabels = ["N1:NW", "N2:NE", "N3:SW", "N4:SE"];
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => {
                            setActiveSubIndex(idx);
                            setSelectedInspectAgentId(`sub_${idx}` as any);
                          }}
                          className={`py-3 px-1 rounded-lg font-black flex items-center justify-center gap-2 transition-all cursor-pointer ${
                            isSelected
                              ? "bg-black border-2 border-[#00ff66] text-[#00ff66] shadow-[0_0_16px_rgba(0,255,102,0.4)]"
                              : "bg-black/40 border border-transparent text-zinc-400 hover:text-white hover:border-[#00ff66]/40"
                          }`}
                        >
                          <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: sub.color || "#00ff66" }} />
                          <span>{quadrantLabels[idx]}</span>
                        </button>
                      );
                    })}
                  </div>

                  {formData.subAgents[activeSubIndex] && (
                    <div className="space-y-4">
                      {/* 분과 상세 설정 */}
                      <div className="bg-[#0a0b12] p-4 rounded-xl border border-zinc-800 space-y-4">
                        <div className="grid grid-cols-12 gap-3">
                          <div className="col-span-6">
                            <label className="block text-[13px] font-bold text-zinc-300 mb-1.5">ZONE_NAME</label>
                            <input
                              type="text"
                              value={formData.subAgents[activeSubIndex].zoneName || ""}
                              onChange={(e) => updateSubAgentField(activeSubIndex, "zoneName", e.target.value)}
                              className="w-full h-12 px-4 bg-black/90 border border-zinc-800 rounded-lg text-[15px] text-white focus:border-2 focus:border-[#00ff66] focus:text-[#00ff66] focus:outline-none transition-all leading-normal font-semibold"
                            />
                          </div>
                          <div className="col-span-6">
                            <label className="block text-[13px] font-bold text-zinc-300 mb-1.5">AGENT_NAME *</label>
                            <input
                              type="text"
                              value={formData.subAgents[activeSubIndex].name}
                              onChange={(e) => updateSubAgentField(activeSubIndex, "name", e.target.value)}
                              className="w-full h-12 px-4 bg-black/90 border border-zinc-800 rounded-lg text-[15px] text-white focus:border-2 focus:border-[#00ff66] focus:outline-none transition-all leading-normal font-semibold"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-12 gap-3">
                          <div className="col-span-7">
                            <label className="block text-[13px] font-bold text-zinc-300 mb-1.5">ROLE</label>
                            <input
                              type="text"
                              value={formData.subAgents[activeSubIndex].role}
                              onChange={(e) => updateSubAgentField(activeSubIndex, "role", e.target.value)}
                              className="w-full h-12 px-4 bg-black/90 border border-zinc-800 rounded-lg text-[14.5px] text-white focus:border-2 focus:border-[#00ff66] focus:outline-none transition-all leading-normal font-medium"
                            />
                          </div>
                          <div className="col-span-5">
                            <label className="block text-[13px] font-bold text-zinc-300 mb-1.5">WORKSTATION_RIG</label>
                            <select
                              value={formData.subAgents[activeSubIndex].stationType || "kr_desk"}
                              onChange={(e) => updateSubAgentField(activeSubIndex, "stationType", e.target.value)}
                              className="w-full h-12 px-3 bg-black/90 border border-zinc-800 rounded-lg text-[14px] text-white focus:border-2 focus:border-[#00ff66] focus:outline-none transition-all"
                            >
                              {AVAILABLE_STATION_TYPES.map((st) => (
                                <option key={st.id} value={st.id}>
                                  {st.icon} [{st.id.slice(0, 5).toUpperCase()}]
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div>
                          <label className="block text-[13px] font-bold text-zinc-300 mb-1.5">NODE_OBJECTIVE</label>
                          <input
                            type="text"
                            value={formData.subAgents[activeSubIndex].goal}
                            onChange={(e) => updateSubAgentField(activeSubIndex, "goal", e.target.value)}
                            className="w-full h-12 px-4 bg-black/90 border border-zinc-800 rounded-lg text-[14.5px] text-white focus:border-2 focus:border-[#00ff66] focus:outline-none transition-all leading-normal"
                          />
                        </div>
                      </div>

                      {/* 3단계 파이프라인 */}
                      <div className="bg-[#0a0b12] p-4 rounded-xl border border-zinc-800 space-y-2.5">
                        <div className="text-[13.5px] font-black text-zinc-300 tracking-wider">
                          // EXEC_PIPELINE [3-STAGE]
                        </div>
                        <div className="space-y-2">
                          {(formData.subAgents[activeSubIndex]?.workflow_steps || ["자료 수집", "분석 및 연산", "리포트 작성"]).map((step, sIdx) => (
                            <div key={sIdx} className="flex items-center gap-3 bg-black/90 border border-zinc-800 rounded-lg px-4 py-2.5">
                              <span className="text-[13px] font-bold text-[#00ff66] font-mono">0{sIdx + 1}.</span>
                              <input
                                type="text"
                                value={step}
                                onChange={(e) => updateSubWorkflowStep(activeSubIndex, sIdx, e.target.value)}
                                className="w-full bg-transparent text-[14px] text-zinc-200 focus:outline-none"
                              />
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* MCP 도구 권한 (2열 대형 모듈 스위치 버튼) */}
                      <div className="bg-[#0a0b12] p-4 rounded-xl border border-zinc-800 space-y-3">
                        <div className="flex items-center justify-between text-[13.5px]">
                          <span className="font-black text-zinc-300 tracking-wider">// ATTACHED_MCP_TOOLS</span>
                          <span className="text-[#00ff66] font-bold font-mono text-[13px]">
                            {(formData.subAgents[activeSubIndex]?.mcp_tools || []).length} ACTIVE
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-2.5 max-h-[380px] overflow-y-auto no-scrollbar pt-1">
                          {AVAILABLE_MCP_TOOLS.map((tool) => {
                            const isChecked = (formData.subAgents[activeSubIndex]?.mcp_tools || []).includes(tool.id);
                            const cyberMeta = TOOL_CYBER_META[tool.id] || { code: tool.name.toUpperCase().slice(0, 7), spec: tool.description };

                            return (
                              <button
                                key={tool.id}
                                type="button"
                                onClick={() => toggleSubAgentTool(activeSubIndex, tool.id)}
                                onMouseEnter={() => setHoveredSubTool(tool.id)}
                                onMouseLeave={() => setHoveredSubTool(null)}
                                className={`p-3.5 rounded-xl border-2 text-left transition-all flex items-center gap-3 cursor-pointer ${
                                  isChecked
                                    ? "bg-black border-[#00ff66] text-white shadow-[0_0_16px_rgba(0,255,102,0.4)]"
                                    : "bg-black/80 border-zinc-800 text-zinc-400 hover:border-[#00ff66]/60 hover:text-white"
                                }`}
                              >
                                <span className="text-2xl shrink-0">{TOOL_ICONS[tool.id] || "⚙️"}</span>
                                <div className="min-w-0 flex-1">
                                  <div className={`text-[14px] font-black font-mono truncate ${isChecked ? "text-[#00ff66]" : "text-zinc-200"}`}>
                                    [{cyberMeta.code}]
                                  </div>
                                  <div className="text-[12px] text-zinc-400 truncate mt-0.5 leading-snug">
                                    {cyberMeta.spec}
                                  </div>
                                </div>
                                <span
                                  className={`text-[10.5px] font-mono px-2 py-0.5 rounded border shrink-0 font-bold ${
                                    isChecked ? "border-[#00ff66] text-[#00ff66] bg-[#00ff66]/10" : "border-zinc-800 text-zinc-600 bg-zinc-900/40"
                                  }`}
                                >
                                  {isChecked ? "ON" : "OFF"}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* ★★★ [중앙 ~44%] 대형 2D 픽셀 캔버스 메인 스테이지 (주인공) ★★★ */}
          <div className="flex-1 border-r border-zinc-800 flex flex-col overflow-hidden bg-[#050609] relative">
            
            {/* 캔버스 상단 HUD 바 */}
            <div className="h-12 px-5 bg-black/90 border-b border-zinc-800 flex items-center justify-between shrink-0 text-[12px]">
              <div className="flex items-center gap-2.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#00ff66] animate-pulse" />
                <span className="font-bold text-white tracking-wider">// 2D_SPATIAL_MATRIX</span>
                <span className="text-zinc-600">//</span>
                <span className="text-zinc-400 text-[11px] font-mono">
                  THEME: [{formData.interiorTheme.toUpperCase()}]
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-mono text-[#00ff66] bg-[#00ff66]/10 px-3 py-1 rounded border border-[#00ff66]/40 font-bold">
                  5_AGENTS // 1_COUNCIL_POD
                </span>
              </div>
            </div>

            {/* 대형 2D 픽셀 룸 스테이지 */}
            <div className="flex-1 relative overflow-hidden p-6 flex flex-col bg-black/80">
              
              {/* 테마별 그리드 패턴 배경 */}
              <div className="absolute inset-0 pointer-events-none opacity-20 bg-[linear-gradient(to_right,#80808012_1px,transparent_1px),linear-gradient(to_bottom,#80808012_1px,transparent_1px)] bg-[size:24px_24px]" />
              
              {/* 중앙 데이터 버스 점선 가이드라인 */}
              <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                <div className="w-[88%] border-t border-dashed border-zinc-800/80" />
              </div>
              <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                <div className="h-[88%] border-l border-dashed border-zinc-800/80" />
              </div>

              {/* 4대 분과 + 중앙 관제탑 전용 룸 매트릭스 컨테이너 (정확한 상-중-하 분리) */}
              <div className="flex-1 relative flex flex-col justify-between z-10 min-h-0">
                
                {/* [상단 2개 분과 노드 리그] (NW / NE) */}
                <div className="flex justify-between items-start gap-5">
                  
                  {/* N1: NORTH_WEST */}
                  <div
                    onClick={() => handleSelectInspectAgent(0)}
                    className={`w-[48%] max-w-[390px] p-5 rounded-2xl bg-black/90 border-2 cursor-pointer transition-all duration-200 hover:scale-[1.02] group ${
                      selectedInspectAgentId === "sub_0"
                        ? "border-[#00ff66] shadow-[0_0_24px_rgba(0,255,102,0.45)] bg-[#00ff66]/10"
                        : "border-zinc-800 hover:border-[#00ff66]/60"
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2.5">
                      <span className="text-[13px] font-bold text-zinc-300 font-mono flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: formData.subAgents[0]?.color || "#38bdf8" }} />
                        [N1:NW] {formData.subAgents[0]?.zoneName || "1분과"}
                      </span>
                      <span className="text-[11.5px] px-2.5 py-1 rounded bg-zinc-900 border border-zinc-800 text-zinc-300 font-bold">
                        {AVAILABLE_STATION_TYPES.find((s) => s.id === formData.subAgents[0]?.stationType)?.icon || "📚"} RIG
                      </span>
                    </div>
                    <div className="text-[17px] font-black text-white truncate flex items-center gap-2.5">
                      <span className="text-lg">👤</span>
                      <span>{formData.subAgents[0]?.name || "N1_AGENT"}</span>
                    </div>
                    <div className="text-[13px] text-zinc-300 truncate mt-1 font-medium">{formData.subAgents[0]?.role}</div>
                    
                    {/* 미션 목표 미리보기 바 */}
                    <div className="mt-2.5 px-3 py-1.5 rounded-lg bg-black/60 border border-zinc-800/80 text-[12px] text-zinc-300 truncate">
                      <span className="text-[#00ff66] font-bold mr-1.5">&gt;</span>
                      {formData.subAgents[0]?.goal || "대기 중"}
                    </div>

                    <div className="mt-3 pt-2.5 border-t border-zinc-800/60 flex items-center justify-between text-[11.5px] text-zinc-500">
                      <div className="flex items-center gap-2">
                        <span className="text-[#00ff66] font-mono font-bold">{(formData.subAgents[0]?.mcp_tools || []).length}_MCP_TOOLS</span>
                        <div className="flex items-center gap-1 text-xs">
                          {(formData.subAgents[0]?.mcp_tools || []).slice(0, 3).map((tid) => (
                            <span key={tid}>{TOOL_ICONS[tid]}</span>
                          ))}
                        </div>
                      </div>
                      <span className="text-zinc-400 group-hover:text-[#00ff66] font-bold">CLICK_TO_EDIT &gt;</span>
                    </div>
                  </div>

                  {/* N2: NORTH_EAST */}
                  <div
                    onClick={() => handleSelectInspectAgent(1)}
                    className={`w-[48%] max-w-[390px] p-5 rounded-2xl bg-black/90 border-2 cursor-pointer transition-all duration-200 hover:scale-[1.02] group ${
                      selectedInspectAgentId === "sub_1"
                        ? "border-[#00ff66] shadow-[0_0_24px_rgba(0,255,102,0.45)] bg-[#00ff66]/10"
                        : "border-zinc-800 hover:border-[#00ff66]/60"
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2.5">
                      <span className="text-[13px] font-bold text-zinc-300 font-mono flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: formData.subAgents[1]?.color || "#34d399" }} />
                        [N2:NE] {formData.subAgents[1]?.zoneName || "2분과"}
                      </span>
                      <span className="text-[11.5px] px-2.5 py-1 rounded bg-zinc-900 border border-zinc-800 text-zinc-300 font-bold">
                        {AVAILABLE_STATION_TYPES.find((s) => s.id === formData.subAgents[1]?.stationType)?.icon || "📈"} RIG
                      </span>
                    </div>
                    <div className="text-[17px] font-black text-white truncate flex items-center gap-2.5">
                      <span className="text-lg">👤</span>
                      <span>{formData.subAgents[1]?.name || "N2_AGENT"}</span>
                    </div>
                    <div className="text-[13px] text-zinc-300 truncate mt-1 font-medium">{formData.subAgents[1]?.role}</div>
                    
                    {/* 미션 목표 미리보기 바 */}
                    <div className="mt-2.5 px-3 py-1.5 rounded-lg bg-black/60 border border-zinc-800/80 text-[12px] text-zinc-300 truncate">
                      <span className="text-[#00ff66] font-bold mr-1.5">&gt;</span>
                      {formData.subAgents[1]?.goal || "대기 중"}
                    </div>

                    <div className="mt-3 pt-2.5 border-t border-zinc-800/60 flex items-center justify-between text-[11.5px] text-zinc-500">
                      <div className="flex items-center gap-2">
                        <span className="text-[#00ff66] font-mono font-bold">{(formData.subAgents[1]?.mcp_tools || []).length}_MCP_TOOLS</span>
                        <div className="flex items-center gap-1 text-xs">
                          {(formData.subAgents[1]?.mcp_tools || []).slice(0, 3).map((tid) => (
                            <span key={tid}>{TOOL_ICONS[tid]}</span>
                          ))}
                        </div>
                      </div>
                      <span className="text-zinc-400 group-hover:text-[#00ff66] font-bold">CLICK_TO_EDIT &gt;</span>
                    </div>
                  </div>
                </div>

                {/* [중앙: 원형 총괄 지휘소 (COUNCIL_POD)] - 정중앙 독립 플로팅 */}
                <div
                  className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-52 h-52 rounded-full border-2 bg-black/95 flex flex-col items-center justify-center p-3 text-center cursor-pointer transition-all duration-200 hover:scale-105 z-20 group ring-4 ring-amber-400/20 ${
                    selectedInspectAgentId === "leader"
                      ? "border-amber-400 shadow-[0_0_50px_rgba(245,158,11,0.6)]"
                      : "border-amber-400/80 shadow-[0_0_30px_rgba(245,158,11,0.3)] hover:border-amber-300"
                  }`}
                  onClick={() => handleSelectInspectAgent("leader")}
                >
                  <div className="w-11 h-11 rounded-full bg-amber-400/20 text-amber-300 flex items-center justify-center text-2xl mb-1 group-hover:scale-110 transition-transform">
                    👑
                  </div>
                  <div className="text-base font-black text-amber-200 truncate max-w-[160px]">
                    {formData.leader.name || "ROOT_LEADER"}
                  </div>
                  <div className="text-[12px] text-zinc-400 truncate max-w-[150px] mt-0.5">
                    {formData.leader.role || "DIRECTOR"}
                  </div>
                  <div className="text-[10.5px] text-zinc-500 truncate max-w-[140px] mt-1 font-mono">
                    {formData.leader.goal?.slice(0, 16) || "총괄 지휘 관제"}
                  </div>
                  <span className="mt-2 text-[9.5px] font-mono px-3 py-1 rounded bg-amber-500/20 text-amber-300 border border-amber-400/40 font-bold tracking-wider">
                    COUNCIL_POD
                  </span>
                </div>

                {/* [하단 2개 분과 노드 리그] (SW / SE) */}
                <div className="flex justify-between items-end gap-5">
                  
                  {/* N3: SOUTH_WEST */}
                  <div
                    onClick={() => handleSelectInspectAgent(2)}
                    className={`w-[48%] max-w-[390px] p-5 rounded-2xl bg-black/90 border-2 cursor-pointer transition-all duration-200 hover:scale-[1.02] group ${
                      selectedInspectAgentId === "sub_2"
                        ? "border-[#00ff66] shadow-[0_0_24px_rgba(0,255,102,0.45)] bg-[#00ff66]/10"
                        : "border-zinc-800 hover:border-[#00ff66]/60"
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2.5">
                      <span className="text-[13px] font-bold text-zinc-300 font-mono flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: formData.subAgents[2]?.color || "#a855f7" }} />
                        [N3:SW] {formData.subAgents[2]?.zoneName || "3분과"}
                      </span>
                      <span className="text-[11.5px] px-2.5 py-1 rounded bg-zinc-900 border border-zinc-800 text-zinc-300 font-bold">
                        {AVAILABLE_STATION_TYPES.find((s) => s.id === formData.subAgents[2]?.stationType)?.icon || "💻"} RIG
                      </span>
                    </div>
                    <div className="text-[17px] font-black text-white truncate flex items-center gap-2.5">
                      <span className="text-lg">👤</span>
                      <span>{formData.subAgents[2]?.name || "N3_AGENT"}</span>
                    </div>
                    <div className="text-[13px] text-zinc-300 truncate mt-1 font-medium">{formData.subAgents[2]?.role}</div>
                    
                    {/* 미션 목표 미리보기 바 */}
                    <div className="mt-2.5 px-3 py-1.5 rounded-lg bg-black/60 border border-zinc-800/80 text-[12px] text-zinc-300 truncate">
                      <span className="text-[#00ff66] font-bold mr-1.5">&gt;</span>
                      {formData.subAgents[2]?.goal || "대기 중"}
                    </div>

                    <div className="mt-3 pt-2.5 border-t border-zinc-800/60 flex items-center justify-between text-[11.5px] text-zinc-500">
                      <div className="flex items-center gap-2">
                        <span className="text-[#00ff66] font-mono font-bold">{(formData.subAgents[2]?.mcp_tools || []).length}_MCP_TOOLS</span>
                        <div className="flex items-center gap-1 text-xs">
                          {(formData.subAgents[2]?.mcp_tools || []).slice(0, 3).map((tid) => (
                            <span key={tid}>{TOOL_ICONS[tid]}</span>
                          ))}
                        </div>
                      </div>
                      <span className="text-zinc-400 group-hover:text-[#00ff66] font-bold">CLICK_TO_EDIT &gt;</span>
                    </div>
                  </div>

                  {/* N4: SOUTH_EAST */}
                  <div
                    onClick={() => handleSelectInspectAgent(3)}
                    className={`w-[48%] max-w-[390px] p-5 rounded-2xl bg-black/90 border-2 cursor-pointer transition-all duration-200 hover:scale-[1.02] group ${
                      selectedInspectAgentId === "sub_3"
                        ? "border-[#00ff66] shadow-[0_0_24px_rgba(0,255,102,0.45)] bg-[#00ff66]/10"
                        : "border-zinc-800 hover:border-[#00ff66]/60"
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2.5">
                      <span className="text-[13px] font-bold text-zinc-300 font-mono flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: formData.subAgents[3]?.color || "#f43f5e" }} />
                        [N4:SE] {formData.subAgents[3]?.zoneName || "4분과"}
                      </span>
                      <span className="text-[11.5px] px-2.5 py-1 rounded bg-zinc-900 border border-zinc-800 text-zinc-300 font-bold">
                        {AVAILABLE_STATION_TYPES.find((s) => s.id === formData.subAgents[3]?.stationType)?.icon || "📄"} RIG
                      </span>
                    </div>
                    <div className="text-[17px] font-black text-white truncate flex items-center gap-2.5">
                      <span className="text-lg">👤</span>
                      <span>{formData.subAgents[3]?.name || "N4_AGENT"}</span>
                    </div>
                    <div className="text-[13px] text-zinc-300 truncate mt-1 font-medium">{formData.subAgents[3]?.role}</div>
                    
                    {/* 미션 목표 미리보기 바 */}
                    <div className="mt-2.5 px-3 py-1.5 rounded-lg bg-black/60 border border-zinc-800/80 text-[12px] text-zinc-300 truncate">
                      <span className="text-[#00ff66] font-bold mr-1.5">&gt;</span>
                      {formData.subAgents[3]?.goal || "대기 중"}
                    </div>

                    <div className="mt-3 pt-2.5 border-t border-zinc-800/60 flex items-center justify-between text-[11.5px] text-zinc-500">
                      <div className="flex items-center gap-2">
                        <span className="text-[#00ff66] font-mono font-bold">{(formData.subAgents[3]?.mcp_tools || []).length}_MCP_TOOLS</span>
                        <div className="flex items-center gap-1 text-xs">
                          {(formData.subAgents[3]?.mcp_tools || []).slice(0, 3).map((tid) => (
                            <span key={tid}>{TOOL_ICONS[tid]}</span>
                          ))}
                        </div>
                      </div>
                      <span className="text-zinc-400 group-hover:text-[#00ff66] font-bold">CLICK_TO_EDIT &gt;</span>
                    </div>
                  </div>
                </div>

              </div>

              {/* 캔버스 하단 인터랙션 가이드 (메인 매트릭스 아래 분리 배치) */}
              <div className="h-7 mt-3 px-4 bg-black/90 border border-zinc-800/80 rounded-lg flex items-center justify-between text-[11px] text-zinc-400 z-10 font-mono shrink-0">
                <span className="flex items-center gap-2 text-zinc-300">
                  <span className="text-[#00ff66]">💡</span>
                  <span>CLICK_ANY_NODE_TO_INSPECT: Spatial 2D Rig synced with Telemetry & Config.</span>
                </span>
                <span className="text-[#00ff66] font-bold">HERMES_LIVE_ENGINE</span>
              </div>
            </div>
          </div>

          {/* ▶ [우측 ~28%] 실시간 텔레메트리 & 로스터 매트릭스 (수직 공간 꽉 채움) */}
          <div className="w-[28%] min-w-[360px] shrink-0 flex flex-col justify-between overflow-y-auto no-scrollbar bg-[#06070a] p-5 space-y-4 font-mono">
            
            <div className="space-y-4">
              {/* 상단 헤더 */}
              <div className="flex items-center justify-between border-b border-zinc-800 pb-3 shrink-0">
                <span className="text-[14px] font-black text-zinc-200 tracking-wider flex items-center gap-2">
                  <span className="text-[#00ff66]">#</span> TELEMETRY_MATRIX
                </span>
                <span className="text-[11px] font-mono text-[#00ff66] bg-black px-3 py-1 rounded-md border border-[#00ff66]/50 font-bold shadow-[0_0_10px_rgba(0,255,102,0.2)]">
                  5_NODES_ONLINE
                </span>
              </div>

              {/* 1. 선택된 노드 퀵 인스펙터 패널 (테두리만 형광 네온 발광) */}
              {(() => {
                const isLeader = selectedInspectAgentId === "leader";
                const subIdx = isLeader ? null : parseInt(selectedInspectAgentId.replace("sub_", ""), 10);
                const target = isLeader ? formData.leader : formData.subAgents[subIdx!];
                const titleTag = isLeader ? "COUNCIL_POD // ROOT" : `NODE_0${subIdx! + 1} // SUB`;
                const borderColor = isLeader
                  ? "border-amber-400 shadow-[0_0_16px_rgba(245,158,11,0.3)]"
                  : "border-[#00ff66] shadow-[0_0_16px_rgba(0,255,102,0.3)]";

                return (
                  <div className={`p-5 rounded-xl bg-[#090b14] border-2 ${borderColor} space-y-4 shrink-0 transition-all`}>
                    <div className="flex items-center justify-between">
                      <span className="text-[13px] font-black text-zinc-400">// ACTIVE_INSPECTOR</span>
                      <span
                        className={`text-[11.5px] font-mono font-bold px-2.5 py-1 rounded border ${
                          isLeader
                            ? "bg-black border-amber-400/60 text-amber-300"
                            : "bg-black border-[#00ff66]/60 text-[#00ff66]"
                        }`}
                      >
                        {titleTag}
                      </span>
                    </div>

                    <div className="flex items-center gap-3.5">
                      <span
                        className="w-5 h-5 rounded-full shrink-0 shadow-[0_0_14px_currentColor]"
                        style={{ backgroundColor: target?.color || "#00ff66", color: target?.color || "#00ff66" }}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-xl font-black text-white truncate">{target?.name}</div>
                        <div className="text-[13.5px] text-zinc-400 truncate mt-0.5 font-medium">{target?.role}</div>
                      </div>
                    </div>

                    {/* 목표 미션 (넉넉한 행간) */}
                    <div className="text-[14px] text-zinc-200 bg-black/90 p-4 rounded-xl border border-zinc-800 leading-relaxed">
                      <span className="text-zinc-500 font-bold block mb-1 text-[12px]">// PRIMARY_OBJECTIVE:</span>
                      <span className="line-clamp-3">{target?.goal || "목표 설정 대기 중"}</span>
                    </div>

                    {/* 실시간 추론 속도 및 하드웨어 텔레메트리 4개 지표 */}
                    <div className="grid grid-cols-4 gap-2 pt-1 text-center">
                      <div className="p-2.5 rounded-lg bg-black border border-zinc-800">
                        <div className="text-zinc-500 text-[10.5px] font-bold">TPS</div>
                        <div className="text-[#00ff66] font-bold text-[14px]">18.4</div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-black border border-zinc-800">
                        <div className="text-zinc-500 text-[10.5px] font-bold">LATENCY</div>
                        <div className="text-cyan-400 font-bold text-[14px]">12ms</div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-black border border-zinc-800">
                        <div className="text-zinc-500 text-[10.5px] font-bold">VRAM</div>
                        <div className="text-purple-400 font-bold text-[14px]">4.2G</div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-black border border-zinc-800">
                        <div className="text-zinc-500 text-[10.5px] font-bold">STATE</div>
                        <div className="text-amber-300 font-bold text-[14px]">READY</div>
                      </div>
                    </div>

                    {/* 장착된 MCP 툴 칩셋 프리뷰 */}
                    <div className="pt-1">
                      <div className="text-[12px] text-zinc-400 font-bold mb-2">
                        // ASSIGNED_TOOLS ({(target?.mcp_tools || []).length}):
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {(target?.mcp_tools || []).map((tId) => (
                          <span
                            key={tId}
                            className="text-[12px] px-3 py-1.5 rounded-lg bg-black border border-zinc-800 text-zinc-300 font-mono font-medium"
                          >
                            {TOOL_ICONS[tId] || "⚙️"} {(TOOL_CYBER_META[tId]?.code || tId).slice(0, 7)}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* 2. 5인 에이전트 로스터 리스트 (넉넉한 행간, 선택 시 테두리만 형광 발광) */}
              <div className="space-y-3 bg-[#090b14] p-4.5 rounded-xl border border-zinc-800">
                <div className="text-[12.5px] font-bold text-zinc-400 uppercase tracking-wider flex items-center justify-between pb-2 border-b border-zinc-800/80">
                  <span>// AGENT_ROSTER</span>
                  <span className="text-[#00ff66] font-mono text-[12px]">5_NODES_CONFIGURED</span>
                </div>

                <div className="space-y-2 pt-1">
                  {/* 리더 */}
                  <div
                    onClick={() => handleSelectInspectAgent("leader")}
                    className={`py-3.5 px-4 rounded-xl cursor-pointer transition-all border flex items-center justify-between text-[14px] ${
                      selectedInspectAgentId === "leader"
                        ? "bg-black border-2 border-amber-400 text-white shadow-[0_0_14px_rgba(245,158,11,0.35)]"
                        : "bg-black/70 border-zinc-800 text-zinc-400 hover:border-amber-400/60 hover:text-zinc-200"
                    }`}
                  >
                    <div className="flex items-center gap-3 truncate">
                      <span className="w-2.5 h-2.5 rounded-full bg-amber-400 shadow-[0_0_8px_rgba(245,158,11,0.6)]" />
                      <span className="font-black text-amber-200 truncate">[ROOT] {formData.leader.name}</span>
                    </div>
                    <span className="text-[12px] text-zinc-500 shrink-0 font-mono font-bold">
                      {(formData.leader.mcp_tools || []).length} TOOLS
                    </span>
                  </div>

                  {/* 서브 노드 4인 */}
                  {formData.subAgents.map((sub, idx) => {
                    const isSelected = selectedInspectAgentId === `sub_${idx}`;
                    const nodeLabel = ["N1:NW", "N2:NE", "N3:SW", "N4:SE"][idx];
                    return (
                      <div
                        key={idx}
                        onClick={() => handleSelectInspectAgent(idx)}
                        className={`py-3.5 px-4 rounded-xl cursor-pointer transition-all border flex items-center justify-between text-[14px] ${
                          isSelected
                            ? "bg-black border-2 border-[#00ff66] text-white shadow-[0_0_14px_rgba(0,255,102,0.4)]"
                            : "bg-black/70 border-zinc-800 text-zinc-400 hover:border-[#00ff66]/60 hover:text-zinc-200"
                        }`}
                      >
                        <div className="flex items-center gap-3 truncate">
                          <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: sub.color || "#00ff66" }} />
                          <span className={`font-bold truncate ${isSelected ? "text-[#00ff66]" : "text-zinc-200"}`}>
                            [{nodeLabel}] {sub.name}
                          </span>
                        </div>
                        <span className="text-[12px] text-zinc-500 shrink-0 font-mono font-bold">
                          {(sub.mcp_tools || []).length} TOOLS
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 3. 실시간 터미널 이벤트 버스 스트림 (빈 공간 채우기) */}
              <div className="p-4.5 rounded-xl bg-black border border-zinc-800 space-y-2.5 text-[12px] leading-relaxed">
                <div className="flex items-center justify-between text-[11.5px] text-zinc-500 font-bold">
                  <span className="flex items-center gap-2 text-[#00ff66]">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#00ff66] animate-pulse" />
                    LIVE_EVENT_STREAM
                  </span>
                  <span>SYNC_ONLINE</span>
                </div>
                <div className="space-y-1.5 text-zinc-400 font-mono text-[12px]">
                  <div className="truncate text-zinc-500">&gt; Council Pod heartbeat synced @ 12ms</div>
                  <div className="truncate text-zinc-400">&gt; 4-Zone spatial mesh matrix verified</div>
                  <div className="truncate text-zinc-300">&gt; Node telemetry buffers allocated (4.2GB VRAM)</div>
                  <div className="truncate text-[#00ff66]">&gt; Hermes runtime ready for deploy</div>
                </div>
              </div>
            </div>

            {/* 4. 최하단 원클릭 배포 버튼 (선택 시/기본 테두리만 형광 네온 발광) */}
            <div className="pt-3 shrink-0">
              <button
                type="button"
                onClick={handleSubmit}
                disabled={isSubmitting}
                className="w-full h-16 rounded-xl text-[16px] font-black tracking-widest text-[#00ff66] bg-black border-2 border-[#00ff66] shadow-[0_0_24px_rgba(0,255,102,0.45)] hover:bg-[#00ff66] hover:text-black hover:shadow-[0_0_36px_rgba(0,255,102,0.7)] active:scale-95 transition-all flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-50"
              >
                {isSubmitting ? (
                  <>
                    <span className="w-5 h-5 border-2 border-[#00ff66] border-t-transparent rounded-full animate-spin" />
                    <span>INITIALIZING_RUNTIME...</span>
                  </>
                ) : (
                  <>
                    <span className="text-xl">⚡</span>
                    <span>DEPLOY_RUNTIME // 5_AGENTS</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* ================= 4. 최하단 상태 표시줄 ================= */}
        <div className="h-11 px-6 bg-black border-t border-zinc-800 flex items-center justify-between shrink-0 text-[11.5px]">
          <div className="flex items-center gap-3">
            {errorMsg ? (
              <span className="text-rose-400 font-bold bg-rose-950/40 px-2.5 py-1 rounded border border-rose-800">
                [ERR] {errorMsg}
              </span>
            ) : (
              <span className="text-zinc-500 font-mono">
                * STATUS: 12-GRID STUDIO STAGE READY // AUTO_SYNC_ENABLED
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-zinc-500 hover:text-white transition-colors font-bold"
          >
            [CLOSE_WINDOW]
          </button>
        </div>

      </div>
    </div>
  );
};
