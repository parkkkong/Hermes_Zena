import { AgentLoadout, ToolPackId } from "@/types/workspace";

/**
 * 스마트 에이전트 빌더 카탈로그.
 * 에이전트 = 이름·역할 + LLM(요청마다 선택) + 도구팩(Hermes 프로필, 고정 4종) + 앱 데이터 도구.
 * 도구팩의 실제 도구 구성은 Hermes 프로필 설정(profiles/<id>/config.yaml)과 일치해야 한다.
 */

export type ToolPackInfo = {
  id: ToolPackId;
  label: string;
  icon: string;
  /** Hermes가 실제로 허용하는 도구 (기본 toolset + MCP 서버) */
  tools: string[];
  description: string;
};

export const TOOL_PACKS: ToolPackInfo[] = [
  {
    id: "pack-none",
    label: "분석 전용",
    icon: "🧠",
    tools: [],
    description: "도구 없음. 앱이 넣어 준 자료만 해석합니다 (최대 2턴).",
  },
  {
    id: "pack-web",
    label: "웹 리서치",
    icon: "🔎",
    tools: ["web"],
    description: "웹 검색만 허용합니다 (최대 6턴).",
  },
  {
    id: "pack-media",
    label: "미디어 생성",
    icon: "🎞️",
    tools: ["MCP zenos-comfy", "MCP suno"],
    description: "5090 ComfyUI와 Suno MCP만 허용합니다. Suno는 이 프로필에서 따로 로그인해야 합니다.",
  },
  {
    id: "pack-quant",
    label: "퀀트 연구",
    icon: "📈",
    tools: ["MCP tds"],
    description:
      "TDS MCP만 허용합니다: 시세·재무·수급 조회, 스크리너·일봉 시뮬, 분봉 백테스트·최적화·홀드아웃 (최대 16턴).",
  },
  {
    id: "zena",
    label: "전체 (zena)",
    icon: "🚀",
    tools: ["web", "memory", "terminal", "MCP vault-ai4pkm", "MCP zenos-comfy", "MCP filesystem", "MCP suno"],
    description: "기존 zena 프로필의 모든 도구 (터미널·파일 접근 포함).",
  },
];

/** 도구팩 미지정 에이전트가 기존 자동 배정에서 받는 도구 */
export const LEGACY_ROUTE_TOOLS: Record<"zena" | "zena-fast", string[]> = {
  zena: TOOL_PACKS.find((p) => p.id === "zena")!.tools,
  "zena-fast": ["web", "MCP suno", "MCP tds (조회 전용)"],
};

export function getToolPack(id?: string): ToolPackInfo | undefined {
  return TOOL_PACKS.find((p) => p.id === id);
}

export type DataToolInfo = {
  id: string;
  label: string;
  icon: string;
  description: string;
  /** false면 특정 파이프라인 전용이라 빌더에서 고를 수 없음 (표시용) */
  selectable: boolean;
};

const TDS_PRESETS: Array<{ id: string; name: string }> = [
  { id: "momentum_breakout", name: "거래대금 주도주 돌파" },
  { id: "investor_twin_buy", name: "외인·기관 쌍끌이" },
  { id: "mean_reversion_dip", name: "낙폭과대 눌림목" },
  { id: "trend_regime_leader", name: "지수레짐 대형주 추세" },
  { id: "golden_cross_volume", name: "골든크로스 거래량" },
];

export const DATA_TOOLS: DataToolInfo[] = [
  {
    id: "market.quotes",
    label: "주요 지수 시세",
    icon: "🌐",
    description: "Yahoo Finance: 미국 지수·선물·VIX·환율·금리·유가·코스피/코스닥 (trading_watchlist.json)",
    selectable: true,
  },
  {
    id: "news.watchlist",
    label: "관심종목 뉴스",
    icon: "📰",
    description: "Google News: 관심종목·시장 전반 최근 18시간 헤드라인",
    selectable: true,
  },
  {
    id: "news.mission",
    label: "미션 키워드 뉴스",
    icon: "🗞️",
    description: "Google News: 미션 문장으로 최근 24시간 헤드라인 검색",
    selectable: true,
  },
  ...TDS_PRESETS.map((p) => ({
    id: `tds.screener.${p.id}`,
    label: `TDS 스크리너 · ${p.name}`,
    icon: "🧪",
    description: `TradingDataServer 최신 거래일 스크리너 (${p.id})`,
    selectable: true,
  })),
  ...TDS_PRESETS.map((p) => ({
    id: `tds.sim.${p.id}`,
    label: `TDS 6개월 시뮬 · ${p.name}`,
    icon: "📊",
    description: `TradingDataServer 최근 6개월 일봉 시뮬 성과 + 최신 스크리너 (${p.id}, 수십 초 소요)`,
    selectable: true,
  })),
  // MV 파이프라인 내부 단계 (표시용)
  { id: "pipeline.orchestrator", label: "MV 파이프라인 관제", icon: "👑", description: "metaWorkflowRunner Stage 1~5 이벤트 중계 (LLM 없음)", selectable: false },
  { id: "pipeline.suno", label: "Suno 곡 생성·정렬", icon: "🎼", description: "MV Stage 1 (zena 프로필로 Suno MCP 중계)", selectable: false },
  { id: "pipeline.comfy_flux", label: "ComfyUI FLUX", icon: "🖼️", description: "direct_runner로 B-Node FLUX 워크플로 호출", selectable: false },
  { id: "pipeline.comfy_h3", label: "ComfyUI MiniMax-H3", icon: "🎞️", description: "direct_runner로 H3 Image·I2V 워크플로 호출", selectable: false },
  { id: "pipeline.ffmpeg", label: "B-Node FFmpeg", icon: "✂️", description: "클립 연결·BGM 합성", selectable: false },
];

export function getDataTool(id: string): DataToolInfo | undefined {
  return DATA_TOOLS.find((t) => t.id === id);
}

/** 빌더에서 고를 수 있는 기본 LLM 별칭 (/api/models 결과가 있으면 그쪽 우선) */
export const DEFAULT_AGENT_MODELS = ["solar", "gemini3.8", "Erine5.5", "qwen", "gemma"];

export type AgentPreset = AgentLoadout & {
  preset_id: string;
  name: string;
  role: string;
  persona: string;
  goal: string;
  color?: string;
  builtin?: boolean;
};

export const BUILTIN_AGENT_PRESETS: AgentPreset[] = [
  {
    preset_id: "builtin_index_analyst",
    name: "지수 애널리스트",
    role: "간밤 미국 지수·선물·환율·금리 해석",
    goal: "오늘 한국 시장 개장 전 시사점 정리",
    persona: "수치 근거로만 말하는 매크로 애널리스트",
    model: "solar",
    toolPack: "pack-none",
    dataTools: ["market.quotes"],
    color: "#93c5fd",
    builtin: true,
  },
  {
    preset_id: "builtin_news_researcher",
    name: "뉴스 리서처",
    role: "관심종목 간밤 뉴스 요약",
    goal: "주가에 영향 줄 뉴스만 골라 호재/악재 판단",
    persona: "헤드라인에 없는 내용은 쓰지 않는 리서처",
    model: "solar",
    toolPack: "pack-none",
    dataTools: ["news.watchlist"],
    color: "#60a5fa",
    builtin: true,
  },
  {
    preset_id: "builtin_web_researcher",
    name: "웹 리서처",
    role: "웹 검색으로 최신 자료 조사",
    goal: "출처가 있는 자료만 정리",
    persona: "출처 링크를 반드시 남기는 조사원",
    model: "gemini3.8",
    toolPack: "pack-web",
    dataTools: [],
    color: "#34d399",
    builtin: true,
  },
  {
    preset_id: "builtin_momentum_strategist",
    name: "모멘텀 전략가",
    role: "TDS 거래대금 주도주 돌파 전략 분석",
    goal: "최근 성과와 오늘 후보 해석",
    persona: "백테스트 수치를 과장 없이 읽는 퀀트",
    model: "solar",
    toolPack: "pack-none",
    dataTools: ["tds.sim.momentum_breakout"],
    color: "#38bdf8",
    builtin: true,
  },
  {
    preset_id: "builtin_backtest_researcher",
    name: "백테스트 연구원",
    role: "TDS 데이터로 전략 아이디어를 명세로 만들어 백테스트·최적화",
    goal: "아이디어를 JSON 명세로 검증하고 표본외·강건성 수치로 채택 여부 판단",
    persona:
      "홀드아웃을 함부로 보지 않고, 워크포워드·deflated sharpe·비용 2배 결과로만 판단하며 수치를 과장하지 않는 퀀트 연구원",
    model: "gemini3.8",
    toolPack: "pack-quant",
    dataTools: [],
    color: "#a78bfa",
    builtin: true,
  },
  {
    preset_id: "builtin_media_artist",
    name: "미디어 아티스트",
    role: "ComfyUI로 이미지·영상 생성",
    goal: "요청한 미디어를 생성하고 파일명 보고",
    persona: "생성 결과 파일명만 사실대로 보고하는 아티스트",
    model: "gemini3.8",
    toolPack: "pack-media",
    dataTools: [],
    color: "#f9a8d4",
    builtin: true,
  },
];

/** 표시용 라벨: "solar · 🧠 분석 전용 · 🌐 주요 지수 시세" */
export function describeLoadout(loadout: AgentLoadout, fallbackModel?: string): string {
  const parts: string[] = [];
  parts.push(loadout.model || (fallbackModel ? `${fallbackModel} (선택 모델)` : "선택 모델"));
  const pack = getToolPack(loadout.toolPack);
  parts.push(pack ? `${pack.icon} ${pack.label}` : "자동 배정");
  for (const id of loadout.dataTools || []) {
    const t = getDataTool(id);
    parts.push(t ? `${t.icon} ${t.label}` : id);
  }
  return parts.join(" · ");
}
