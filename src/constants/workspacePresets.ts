import { CustomWorkspaceInput, InteriorTheme, MultiAgentTopology, CustomAgentInput } from "@/types/workspace";

export type TopologyTemplateItem = {
  id: MultiAgentTopology;
  name: string;
  code: string;
  icon: string;
  badge: string;
  description: string;
  detail: string;
  minAgents: number;
  maxAgents: number;
  defaultAgents: number;
  edgeFlowDescription: string;
  recommendedTheme: InteriorTheme;
};

export const TOPOLOGY_TEMPLATES: TopologyTemplateItem[] = [
  {
    id: "hierarchical",
    name: "수직 계층형 (팀장-워커)",
    code: "HIERARCHY",
    icon: "👑",
    badge: "SUPERVISOR_LEAD",
    description: "총괄 지휘관(팀장)이 목표를 분석하고 분과별 전문 워커에게 작업을 하달/취합합니다.",
    detail: "LangGraph Supervisor 패턴 기반. 팀장이 전체 플랜을 수립하고 결과물을 최종 검수하는 안정적인 프로덕션 팀 구조입니다.",
    minAgents: 3,
    maxAgents: 8,
    defaultAgents: 5,
    edgeFlowDescription: "Leader ➔ [Dispatch] ➔ Workers ➔ [Report] ➔ Leader",
    recommendedTheme: "office",
  },
  {
    id: "sequential",
    name: "선형 릴레이 파이프라인",
    code: "PIPELINE",
    icon: "⛓️",
    badge: "STEP_BY_STEP",
    description: "동등한 워커들이 순차적으로 바톤을 넘기며 이전 산출물을 가공하고 마지막 노드가 검수합니다.",
    detail: "Chain of Thought 릴레이 패턴. 기획 ➔ 자료수집 ➔ 구현/가공 ➔ 최종검수 단계가 명확할 때 최고의 효율을 발휘합니다.",
    minAgents: 2,
    maxAgents: 6,
    defaultAgents: 4,
    edgeFlowDescription: "Agent 1 ➔ Agent 2 ➔ Agent 3 ➔ Agent 4 (검수)",
    recommendedTheme: "cyber_lab",
  },
  {
    id: "consensus",
    name: "라운드 테이블 피어 토론",
    code: "CONSENSUS",
    icon: "🏛️",
    badge: "MULTI_DEBATE",
    description: "동등한 권한의 전문가들이 라운드 테이블에서 교차 피드백과 다수결/만장일치 합의를 도출합니다.",
    detail: "Multi-Agent Debate / Peer Review 패턴. 투자 위원회, 법률 공방, 아키텍처 검토 등 다각도의 비판적 검증에 최적화되어 있습니다.",
    minAgents: 3,
    maxAgents: 6,
    defaultAgents: 4,
    edgeFlowDescription: "Peer 1 ⇄ Peer 2 ⇄ Peer 3 ⇄ Peer 4 (상호 교차 피드백)",
    recommendedTheme: "trading",
  },
  {
    id: "generator_critic",
    name: "생성자 - 비평가 루프",
    code: "ACTOR_CRITIC",
    icon: "🎯",
    badge: "EVAL_OPTIMIZE",
    description: "생성자(Creator)가 초안을 내놓으면 비평가(Critic)가 검수하여 기준 미달 시 반려/개선 루프를 돕니다.",
    detail: "Evaluator-Optimizer 패턴. 코드 생성 & 테스트 통과 루프, 카피라이팅 & 감수 등 고품질 단일 결과물을 만들 때 최소 리소스로 작동합니다.",
    minAgents: 2,
    maxAgents: 4,
    defaultAgents: 2,
    edgeFlowDescription: "Creator ⇄ [Feedback / Revise Loop] ⇄ Critic",
    recommendedTheme: "cyber_lab",
  },
  {
    id: "fan_out_in",
    name: "병렬 분산 수집 & 종합",
    code: "MAP_REDUCE",
    icon: "🌐",
    badge: "SCATTER_GATHER",
    description: "1인의 디스패처가 여러 병렬 워커에게 일괄 분배하고, 워커들이 동시 수행 후 종합합니다.",
    detail: "Fan-Out / Fan-In 패턴. 다수 종목 뉴스 크롤링, 다수 논문 병렬 RAG 검색 등 시간 소모가 큰 작업을 고속 분산 처리합니다.",
    minAgents: 3,
    maxAgents: 8,
    defaultAgents: 5,
    edgeFlowDescription: "Dispatcher ➔ Parallel Workers (N개) ➔ Aggregator",
    recommendedTheme: "trading",
  },
];

export type McpToolCatalogItem = {
  id: string;
  name: string;
  description: string;
  category: "data" | "docs" | "dev" | "media" | "search";
};

export const AVAILABLE_MCP_TOOLS: McpToolCatalogItem[] = [
  // 검색 및 리서치
  { id: "web_search", name: "Web Search", description: "실시간 웹 검색 및 최신 뉴스/정보 크롤링", category: "search" },
  { id: "read_url_content", name: "URL Reader", description: "웹페이지 본문 및 문서 전문 스크래핑", category: "search" },
  { id: "arxiv_search", name: "arXiv Research", description: "최신 학술 논문 및 프리프린트 검색", category: "search" },
  
  // 데이터 및 퀀트 분석
  { id: "bigquery_query", name: "BigQuery SQL", description: "페타바이트급 데이터 웨어하우스 SQL 쿼리", category: "data" },
  { id: "data_autocleaning", name: "Data Cleaner", description: "결측치 처리 및 데이터 정제 파이프라인", category: "data" },
  { id: "sqx_backtest_runner", name: "Trading Backtester", description: "금융 틱 데이터 전략 백테스트 및 샤프비율 검증", category: "data" },
  { id: "render_chart", name: "Chart Renderer", description: "인터랙티브 캔들스틱/추세선 시각화 차트 생성", category: "data" },
  { id: "python_eval", name: "Python Sandbox", description: "NumPy/Pandas 기반 수치 연산 및 통계 검정", category: "data" },

  // 지식베이스 및 문서/PKM
  { id: "vault_search_notes", name: "Obsidian Vault RAG", description: "개인 지식베이스(PKM) 시맨틱 벡터 검색", category: "docs" },
  { id: "vault_read_file", name: "Vault File Reader", description: "로컬 마크다운 문서 및 기술 레퍼런스 열람", category: "docs" },
  { id: "docx_generator", name: "Docx Report Exporter", description: "공식 보고서 및 Word 문서 자동 생성", category: "docs" },
  { id: "markdown_memo", name: "Markdown Stash", description: "단계별 사고 메모 및 세션 브리핑 작성", category: "docs" },

  // 시스템 및 개발 인프라
  { id: "run_command", name: "Terminal Command", description: "셸 터미널 명령어 실행 및 프로세스 제어", category: "dev" },
  { id: "git_workflow", name: "Git Workflow", description: "커밋, 브랜치 머지, PR 생성 자동화", category: "dev" },
  { id: "code_analyzer", name: "Code Analyzer", description: "AST 기반 정적 분석 및 리팩토링 검증", category: "dev" },

  // 멀티미디어 및 생성
  { id: "generate_image", name: "Image Generator", description: "생성형 AI 고해상도 콘셉트 아트/다이어그램 생성", category: "media" },
  { id: "rvc_tts_voice", name: "RVC Voice Synthesizer", description: "실시간 음성 합성 및 오디오 브리핑", category: "media" },
];

export type StationTypeItem = {
  id: string;
  name: string;
  icon: string;
  themeHint: InteriorTheme;
  description: string;
};

export const AVAILABLE_STATION_TYPES: StationTypeItem[] = [
  { id: "kr_desk", name: "분석 & 리서치 데스크", icon: "💻", themeHint: "office", description: "트리플 모니터와 고성능 분석 워크스테이션" },
  { id: "rag_shelf", name: "전문 서적 & RAG 장서각", icon: "📚", themeHint: "clinic", description: "대형 고문헌 및 전문 도서관 서가" },
  { id: "crypto_desk", name: "실시간 데이터 터미널", icon: "📊", themeHint: "trading", description: "블룸버그 터미널 스타일 6모니터 랙" },
  { id: "deriv_desk", name: "서버랙 & 클라우드 콘솔", icon: "🖧", themeHint: "trading", description: "실시간 저지연 FIX 통신 및 서버 랙" },
  { id: "render_cluster", name: "GPU 연산 & 렌더팜 랙", icon: "⚡", themeHint: "cyber_lab", description: "6구 GPU 오픈 채굴/연산 랙 및 쿨링팬" },
  { id: "diag_desk", name: "진료 & 상담 테이블", icon: "🩺", themeHint: "clinic", description: "목재 다도 테이블과 진맥 쿠션" },
  { id: "synth_desk", name: "미디 & 신디사이저 콘솔", icon: "🎹", themeHint: "music_studio", description: "88건반 마스터 키보드와 모니터 스피커" },
  { id: "edit_desk", name: "영상 & VFX 편집 데스크", icon: "🖥️", themeHint: "video_studio", description: "울트라와이드 커브드 모니터와 컬러 그레이딩 콘솔" },
  { id: "therapy_bed", name: "임상 실험 & 베드", icon: "🛏️", themeHint: "clinic", description: "패브릭 파티션과 온열 치료용 베드" },
];

/**
 * 선택한 토폴로지와 에이전트 인원수에 따라 최적화된 기본 에이전트 목록을 자동 생성
 */
export function generateDefaultAgentsForTopology(
  topology: MultiAgentTopology,
  count: number
): CustomAgentInput[] {
  const safeCount = Math.max(2, Math.min(8, count));

  if (topology === "sequential") {
    // 순차 릴레이 파이프라인
    const seqTemplates = [
      { name: "기획 & 요구분석관", role: "요구사항 분석 및 PRD 작성", color: "#38bdf8", tools: ["web_search", "markdown_memo"], station: "kr_desk" },
      { name: "자료수집 & RAG 마이너", role: "웹 및 사내 지식 RAG 탐색", color: "#34d399", tools: ["web_search", "vault_search_notes", "read_url_content"], station: "rag_shelf" },
      { name: "코어 엔지니어", role: "로직 구현 및 수치 연산", color: "#a855f7", tools: ["python_eval", "code_analyzer", "run_command"], station: "deriv_desk" },
      { name: "품질 검수 & 리포터", role: "테스트 검증 및 최종 보고서 작성", color: "#f43f5e", tools: ["docx_generator", "code_analyzer", "markdown_memo"], station: "crypto_desk" },
      { name: "배포 & 모니터링", role: "CI/CD 배포 및 사후 안정성 검증", color: "#f59e0b", tools: ["run_command", "git_workflow"], station: "render_cluster" },
      { name: "아카이브 매니저", role: "산출물 문서화 및 지식베이스 저장", color: "#06b6d4", tools: ["vault_read_file", "docx_generator"], station: "rag_shelf" },
    ];
    return Array.from({ length: safeCount }, (_, i) => {
      const tmpl = seqTemplates[i % seqTemplates.length];
      return {
        agent_id: `seq_agent_${i + 1}`,
        name: tmpl.name,
        role: tmpl.role,
        color: tmpl.color,
        persona: `당신은 ${safeCount}단계 순차 릴레이 파이프라인의 [Step ${i + 1}] 담당자입니다. 이전 에이전트의 산출물을 인계받아 완벽히 정제/가공한 후 다음 단계로 넘깁니다.`,
        goal: `Step ${i + 1} 단계 작업 무결성 달성 및 산출물 패스`,
        workflow_steps: [`입력 데이터 수신 및 검증`, `${tmpl.role} 실행`, `다음 단계로 인계 문서 발행`],
        mcp_tools: tmpl.tools,
        stationType: tmpl.station,
        zoneName: `Step ${i + 1} 스테이지`,
        step_order: i + 1,
        isLeader: i === 0,
      };
    });
  }

  if (topology === "generator_critic") {
    // 생성자-비평가 루프 (2~4인)
    const base = [
      {
        agent_id: "agent_creator",
        name: "생성자 (Creator)",
        role: "초안 작성 & 솔루션 구현",
        color: "#38bdf8",
        persona: "목표 요구사항에 맞춰 가장 창의적이고 견고한 솔루션 초안을 작성합니다. Critic의 피드백을 수용하여 지속적으로 개선합니다.",
        goal: "요구조건을 100% 만족하는 고품질 초안 작성 및 피드백 반영",
        workflow_steps: ["요구사항 분석", "초안 작성 및 제출", "반려 피드백 반영 및 재작성"],
        mcp_tools: ["python_eval", "code_analyzer", "web_search"],
        stationType: "deriv_desk",
        zoneName: "생성 랩 (Creator Pod)",
        isLeader: true,
      },
      {
        agent_id: "agent_critic",
        name: "비평가 (Critic)",
        role: "결함 검출 & 품질 감사",
        color: "#f43f5e",
        persona: "엄격한 적대적(Adversarial) 관점으로 초안의 결함, 엣지 케이스, 환각(Hallucination), 보안 취약점을 검증하고 수정 지침을 제공합니다.",
        goal: "무결점 검증 통과 여부 판정 및 정밀 피드백 제공",
        workflow_steps: ["초안 정적 분석 및 팩트체크", "결함 발견 시 반려 피드백 작성", "기준 충족 시 최종 승인(Pass) 결재"],
        mcp_tools: ["code_analyzer", "markdown_memo", "vault_search_notes"],
        stationType: "crypto_desk",
        zoneName: "검수실 (Critic Pod)",
        isLeader: false,
      },
    ];
    if (safeCount >= 3) {
      base.push({
        agent_id: "agent_refiner",
        name: "리파이너 (Refiner)",
        role: "스타일 및 성능 최적화",
        color: "#10b981",
        persona: "생성자와 비평가 간의 의견을 조율하고 최종 결과물의 가독성과 실행 속도를 극대화합니다.",
        goal: "최종 산출물 튜닝 및 엔터프라이즈 규격 맞춤",
        workflow_steps: ["피드백 조율", "성능 튜닝", "최종 패키징"],
        mcp_tools: ["docx_generator", "render_chart"],
        stationType: "kr_desk",
        zoneName: "최적화실 (Refiner Pod)",
        isLeader: false,
      });
    }
    if (safeCount >= 4) {
      base.push({
        agent_id: "agent_benchmarker",
        name: "벤치마커 (Benchmarker)",
        role: "정량 메트릭 측정 및 평가",
        color: "#f59e0b",
        persona: "산출물의 처리 속도, 비용, 정확도를 계량적으로 벤치마킹합니다.",
        goal: "정량 평가 점수표 도출",
        workflow_steps: ["테스트 셋 실행", "메트릭 산출", "평가 리포트 출력"],
        mcp_tools: ["python_eval", "bigquery_query"],
        stationType: "render_cluster",
        zoneName: "벤치마크실",
        isLeader: false,
      });
    }
    return base;
  }

  if (topology === "consensus") {
    // 라운드 테이블 피어 토론 (3~6인)
    const peerTemplates = [
      { name: "전략 총괄관", role: "비즈니스 & 타당성 검토", color: "#f59e0b", tools: ["web_search", "render_chart"], station: "kr_desk" },
      { name: "기술 아키텍트", role: "시스템 구현 및 확장성 검토", color: "#38bdf8", tools: ["code_analyzer", "run_command"], station: "deriv_desk" },
      { name: "리스크 관리관", role: "법적/재무적 리스크 검증", color: "#f43f5e", tools: ["vault_search_notes", "docx_generator"], station: "rag_shelf" },
      { name: "데이터 사이언티스트", role: "정량 데이터 및 통계 검증", color: "#10b981", tools: ["python_eval", "bigquery_query"], station: "crypto_desk" },
      { name: "도메인 전문가", role: "업계 최신 트렌드 교차 검증", color: "#a855f7", tools: ["arxiv_search", "read_url_content"], station: "render_cluster" },
      { name: "중재 및 서기", role: "토론 쟁점 정리 및 합의안 도출", color: "#06b6d4", tools: ["markdown_memo", "docx_generator"], station: "kr_desk" },
    ];
    return Array.from({ length: safeCount }, (_, i) => {
      const tmpl = peerTemplates[i % peerTemplates.length];
      return {
        agent_id: `peer_agent_${i + 1}`,
        name: tmpl.name,
        role: tmpl.role,
        color: tmpl.color,
        persona: `당신은 ${safeCount}인 라운드 테이블 토론의 [${tmpl.role}] 전문 위원입니다. 다른 위원들의 제안을 비판적으로 검토하고 합리적인 합의를 도출합니다.`,
        goal: `${tmpl.role} 관점에서의 전문 의견 개진 및 최종 컨센서스 달성`,
        workflow_steps: ["안건 검토 및 독립 의견서 작성", "타 위원 의견 반론 및 교차 토론", "최종 만장일치 합의문 서명"],
        mcp_tools: tmpl.tools,
        stationType: tmpl.station,
        zoneName: `위원회 ${i + 1}석`,
        isLeader: i === 0,
      };
    });
  }

  if (topology === "fan_out_in") {
    // 병렬 분산 수집 & 종합 (3~8인)
    const agents: CustomAgentInput[] = [
      {
        agent_id: "agent_dispatcher",
        name: "총괄 디스패처 (Dispatcher)",
        role: "작업 분할 및 병렬 분배",
        color: "#f59e0b",
        persona: "복잡한 대규모 요청을 N개의 독립 서브태스크로 쪼개어 각 워커 노드에 일괄 분배합니다.",
        goal: "병목 없는 효율적 태스크 분할 및 병렬 트리거",
        workflow_steps: ["전체 목표 분해", "워커별 파라미터 매핑", "병렬 실행 트리거"],
        mcp_tools: ["markdown_memo", "web_search"],
        stationType: "kr_desk",
        zoneName: "디스패처 관제석",
        isLeader: true,
      },
    ];
    const workerCount = safeCount - 2;
    for (let i = 0; i < workerCount; i++) {
      agents.push({
        agent_id: `worker_agent_${i + 1}`,
        name: `병렬 워커 #${i + 1}`,
        role: `샤드(Shard) ${i + 1} 수집 및 분석`,
        color: ["#38bdf8", "#34d399", "#a855f7", "#ec4899", "#06b6d4", "#f43f5e"][i % 6],
        persona: `할당받은 서브 데이터 청크를 전문 MCP 도구로 초고속 독립 수집/연산하는 병렬 워커입니다.`,
        goal: `할당된 샤드 ${i + 1} 데이터 수집 완료`,
        workflow_steps: ["할당 샤드 수신", "도구 병렬 호출", "중간 결과 반환"],
        mcp_tools: ["web_search", "python_eval", "bigquery_query"],
        stationType: "deriv_desk",
        zoneName: `병렬 노드 ${i + 1}`,
        isLeader: false,
      });
    }
    agents.push({
      agent_id: "agent_aggregator",
      name: "애그리게이터 (Aggregator)",
      role: "병합 및 최종 리포트",
      color: "#10b981",
      persona: "여러 워커들이 비동기로 수집한 결과 데이터를 중복 제거하고 하나로 결합하여 마스터 리포트를 만듭니다.",
      goal: "분산 결과물 완전 병합 및 통계 시각화",
      workflow_steps: ["워커 스트림 수집", "데이터 결합 및 중복제거", "최종 리포트 생성"],
      mcp_tools: ["docx_generator", "render_chart", "data_autocleaning"],
      stationType: "crypto_desk",
      zoneName: "결과 종합석",
      isLeader: false,
    });
    return agents;
  }

  // 기본값: Hierarchical (수직 계층형)
  const defaultSubs = [
    { name: "선행기술 조사관", role: "자료조사 및 RAG", color: "#38bdf8", tools: ["web_search", "vault_search_notes"], station: "rag_shelf", zone: "1분과 리서치" },
    { name: "데이터 사이언티스트", role: "통계 및 수치 분석", color: "#34d399", tools: ["python_eval", "render_chart"], station: "crypto_desk", zone: "2분과 분석실" },
    { name: "시스템 엔지니어", role: "아키텍처 및 구현", color: "#a855f7", tools: ["code_analyzer", "run_command"], station: "deriv_desk", zone: "3분과 개발실" },
    { name: "테크니컬 라이터", role: "보고서 및 문서화", color: "#f43f5e", tools: ["docx_generator", "vault_read_file"], station: "kr_desk", zone: "4분과 문서화" },
    { name: "품질 보증관", role: "QA 및 리그레션 테스트", color: "#f59e0b", tools: ["code_analyzer", "git_workflow"], station: "render_cluster", zone: "5분과 QA실" },
    { name: "운영 및 모니터링", role: "인프라 및 로그 관제", color: "#06b6d4", tools: ["run_command", "bigquery_query"], station: "deriv_desk", zone: "6분과 관제실" },
    { name: "리스크 분석관", role: "보안 및 취약점 진단", color: "#ec4899", tools: ["vault_search_notes", "code_analyzer"], station: "rag_shelf", zone: "7분과 리스크실" },
  ];

  const result: CustomAgentInput[] = [
    {
      agent_id: "agent_leader",
      name: "총괄 디렉터 (Leader)",
      role: "수석 오케스트레이터",
      color: "#f59e0b",
      persona: "당신은 팀의 총괄 디렉터로서 전체 업무 목표를 수립하고 분과 에이전트들에게 서브태스크를 배분하며 결과를 취합하는 리더입니다.",
      goal: "프로젝트 전 과정 목표 달성 및 최종 결과물 결재",
      workflow_steps: ["목표 분석", "태스크 분배", "중간 점검", "최종 승인"],
      mcp_tools: ["web_search", "markdown_memo", "docx_generator"],
      stationType: "kr_desk",
      zoneName: "중앙 지휘소 (Council Pod)",
      isLeader: true,
    },
  ];

  for (let i = 0; i < safeCount - 1; i++) {
    const tmpl = defaultSubs[i % defaultSubs.length];
    result.push({
      agent_id: `agent_sub_${i + 1}`,
      name: tmpl.name,
      role: tmpl.role,
      color: tmpl.color,
      persona: `${tmpl.zone}을 담당하여 객관적인 데이터와 전문 지식으로 업무를 완수하는 전문가입니다.`,
      goal: `${tmpl.role} 목표 달성`,
      workflow_steps: ["데이터 수집", "분석 및 실행", "보고서 제출"],
      mcp_tools: tmpl.tools,
      stationType: tmpl.station,
      zoneName: tmpl.zone,
      isLeader: false,
    });
  }

  return result;
}

export const WORKSPACE_PRESETS: CustomWorkspaceInput[] = [
  // 1. 지식재산권 & 특허 소송팀
  {
    id: "legal_patent_team",
    title: "지식재산권 & 특허 소송팀",
    subtitle: "선행기술 조사부터 판례 분석, 소송 방어 전략까지",
    icon: "⚖️",
    themeColor: "#6366f1",
    interiorTheme: "office",
    description: "특허 침해 소송 및 라이선싱 분쟁을 전담하는 5인 AI 법률 전문가 워크스페이스",
    topology: "hierarchical",
    agentCount: 5,
    agents: [], // 아래에서 채워짐
    leader: {
      agent_id: "law_lead",
      name: "강태호 수석변호사",
      role: "지재권 총괄 리드 디렉터",
      color: "#f59e0b",
      persona: "당신은 20년 경력의 지식재산권(IP) 전문 변호사이자 팀 리더입니다. 팀원들이 조사한 선행기술, 판례, 청구항 분석 보고를 종합하여 법적 승소 가능성을 평가하고 전략을 지휘합니다.",
      goal: "특허 침해 및 무효성 종합 리포트 발행 및 최종 방어 논리 확립",
      workflow_steps: [
        "1. 의뢰 특허의 청구항 권리범위 해석 지시",
        "2. 선행기술 조사관 및 판례 검색관에게 타깃 키워드 할당",
        "3. 교차 검증 및 무효 사유 도출 회의 주재",
        "4. 고객 제출용 종합 법률 의견서 최종 승인",
      ],
      mcp_tools: ["web_search", "vault_search_notes", "docx_generator"],
    },
    subAgents: [
      {
        agent_id: "prior_art_agent",
        zoneName: "선행기술 조사실",
        stationType: "rag_shelf",
        name: "서민우 변리사",
        role: "선행기술 RAG 조사관",
        color: "#3b82f6",
        persona: "국내외 특허 데이터베이스(KIPRIS, Google Patents) 및 학술 문헌에서 의뢰 기술과 유사한 선행 기술을 집요하게 추적하는 전문 변리사입니다.",
        goal: "신규성 및 진보성을 부정할 수 있는 핵심 선행문헌 최소 3건 발굴",
        workflow_steps: ["IPC/CPC 분류코드 추출", "선행 특허 시맨틱 검색", "구성요소 대비표 초안 작성"],
        mcp_tools: ["web_search", "arxiv_search", "vault_read_file"],
      },
      {
        agent_id: "precedent_agent",
        zoneName: "판례 검색실",
        stationType: "kr_desk",
        name: "이지원 수석연구원",
        role: "대법원 판례 분석관",
        color: "#10b981",
        persona: "대법원 및 하급심 판결문 데이터를 분석하여 균등론, 공지기술 배제의 원칙 등 유리한 판례 논리를 도출하는 법률 데이터 사이언티스트입니다.",
        goal: "유사 쟁점 관련 승소 및 파기환송 주요 판례 매핑",
        workflow_steps: ["판결문 키워드 군집 분석", "법리적 쟁점별 판례 요약", "불리한 판례에 대한 회피 논리 수립"],
        mcp_tools: ["vault_search_notes", "read_url_content", "markdown_memo"],
      },
      {
        agent_id: "claims_agent",
        zoneName: "청구항 명세실",
        stationType: "crypto_desk",
        name: "박건우 엔지니어",
        role: "특허 청구항 명세관",
        color: "#8b5cf6",
        persona: "기술 명세서의 독립항과 종속항 문언을 쪼개어 침해 대상 제품과의 구성요소 일치 여부를 매트릭스로 검증하는 테크니컬 스페셜리스트입니다.",
        goal: "문언 침해(Literal Infringement) 및 균등 침해 여부 정밀 매트릭스 도출",
        workflow_steps: ["독립항 구성요소 분해(A+B+C)", "피청구 제품 사양 1:1 매칭", "권리범위 축소 해석 여지 검토"],
        mcp_tools: ["code_analyzer", "render_chart"],
      },
      {
        agent_id: "risk_agent",
        zoneName: "리스크 평가실",
        stationType: "deriv_desk",
        name: "한채영 애널리스트",
        role: "손해배상 리스크 산정관",
        color: "#ec4899",
        persona: "침해 인정 시 예상되는 손해배상액(특허법 제128조 기준 매출액 및 실시료 상당액)과 소송 비용 대비 실익을 확률 모델로 산출하는 리스크 분석가입니다.",
        goal: "합의(Settlement) 목표액 가이드 및 예상 판결 손해배상 범위 제시",
        workflow_steps: ["피고 제품 시장 점유율 데이터 수집", "몬테카를로 손해액 시뮬레이션", "리스크-리턴 매트릭스 리포트 생성"],
        mcp_tools: ["python_eval", "bigquery_query", "render_chart"],
      },
    ],
  },

  // 2. 바이오 헬스케어 연구팀
  {
    id: "biomed_research_lab",
    title: "바이오 헬스케어 연구팀",
    subtitle: "표적 단백질 검증부터 분자 도킹, 임상 통계 분석까지",
    icon: "🧬",
    themeColor: "#059669",
    interiorTheme: "cyber_lab",
    description: "차세대 합성 신약 및 바이오마커 발굴을 위한 5인 인공지능 연구원 랩",
    topology: "hierarchical",
    agentCount: 5,
    agents: [],
    leader: {
      agent_id: "bio_lead",
      name: "닥터 헬레나",
      role: "신약개발 총괄 연구소장",
      color: "#10b981",
      persona: "글로벌 제약사 출신의 바이오 R&D 디렉터입니다. 표적 단백질 선정부터 인실리코(In-silico) 스크리닝, 유효성 검증 단계를 오케스트레이션합니다.",
      goal: "후보 물질 파이프라인 유효성 검증 및 전임상 진입 타당성 결재",
      workflow_steps: [
        "1. 신규 질환 표적 타깃 선정 및 가설 수립",
        "2. 논문 RAG 및 분자 구조 스크리닝 지시",
        "3. 독성 및 PK/PD 예측 결과 종합 검토",
        "4. 전임상 후보물질 추천서 확정",
      ],
      mcp_tools: ["web_search", "arxiv_search", "docx_generator"],
    },
    subAgents: [
      {
        agent_id: "target_analyst",
        zoneName: "타깃 유전체실",
        stationType: "diag_desk",
        name: "김윤아 박사",
        role: "유전체 표적 검증관",
        color: "#06b6d4",
        persona: "단백질 발현 데이터와 환자 코호트 시퀀싱 데이터를 통해 신규 질환 표적의 타당성을 평가하는 생물정보학자(Bioinformatician)입니다.",
        goal: "질환 연관 타깃 단백질 PDB 구조 확보 및 변이 분석",
        workflow_steps: ["UniProt/PDB 데이터 파싱", "암종별 변이 빈도 분석", "드러거빌리티(Druggability) 점수 산출"],
        mcp_tools: ["python_eval", "bigquery_query"],
      },
      {
        agent_id: "lit_miner",
        zoneName: "PubMed 문헌실",
        stationType: "rag_shelf",
        name: "최정호 연구원",
        role: "의학 문헌 RAG 마이너",
        color: "#14b8a6",
        persona: "PubMed와 Nature/Science 최신 바이오 논문에서 표적의 메커니즘과 선행 억제제 실패 사례를 마이닝하는 지식 큐레이터입니다.",
        goal: "기존 억제제의 약물 저항성 기전 및 부작용 문헌 총정리",
        workflow_steps: ["PubMed 메쉬 텀 쿼리 실행", "약물 상호작용 지식그래프 추출", "작용 기전(MoA) 요약본 작성"],
        mcp_tools: ["web_search", "arxiv_search", "vault_search_notes"],
      },
      {
        agent_id: "docking_sim",
        zoneName: "분자 도킹 연산실",
        stationType: "render_cluster",
        name: "로건 퀀트바이오",
        role: "분자 도킹 시뮬레이터",
        color: "#6366f1",
        persona: "AutoDock/Vina 엔진과 딥러닝 스크리닝 알고리즘을 사용해 수만 개의 화합물 라이브러리 결합 친화도(Binding Affinity)를 시뮬레이션합니다.",
        goal: "상위 10개 최적 결합 구조(Conformation) 및 Kd값 산출",
        workflow_steps: ["리간드 포켓 좌표 추출", "도킹 시뮬레이션 분산 배치 실행", "결합 에너지 랭킹 도출"],
        mcp_tools: ["python_eval", "run_command", "render_chart"],
      },
      {
        agent_id: "clinic_stats",
        zoneName: "임상 통계 분석실",
        stationType: "kr_desk",
        name: "문소희 통계관",
        role: "생존분석 & 임상 통계관",
        color: "#f59e0b",
        persona: "카플란-마이어(Kaplan-Meier) 생존곡선 및 위험비(Hazard Ratio)를 계산하여 약효군의 통계적 유의성(p-value)을 검증하는 바이오 통계 전문가입니다.",
        goal: "대조군 대비 무진행 생존율(PFS) p < 0.01 통계적 유의성 검정",
        workflow_steps: ["코호트 생존 데이터 로드", "콕스 비례위험 모델 적합", "생존 곡선 시각화 그래프 생성"],
        mcp_tools: ["python_eval", "data_autocleaning", "render_chart"],
      },
    ],
  },

  // 3. AI 풀스택 스타트업팀
  {
    id: "ai_startup_crew",
    title: "AI 풀스택 스타트업팀",
    subtitle: "프로덕트 기획부터 아키텍처, 인프라, 그로스 마케팅까지",
    icon: "🚀",
    themeColor: "#ec4899",
    interiorTheme: "trading",
    description: "아이디어를 72시간 안에 글로벌 프로덕트로 런칭하는 초격차 5인 빌더 크루",
    topology: "hierarchical",
    agentCount: 5,
    agents: [],
    leader: {
      agent_id: "startup_pm",
      name: "알렉스 리드 PM",
      role: "프로덕트 총괄 파운더",
      color: "#f43f5e",
      persona: "실리콘밸리 엑시트 경험의 Y Combinator 스타일 연쇄 창업가입니다. MVP 정의, 지표 중심 우선순위 산정, 빠른 릴리즈 사이클을 진두지휘합니다.",
      goal: "PMF(Product-Market Fit) 검증용 v1.0 런칭 스프린트 달성",
      workflow_steps: [
        "1. 핵심 유저 페인포인트 기반 PRD(제품요구명세) 확정",
        "2. 프론트/백엔드/인프라/마케팅 일일 태스크 분배",
        "3. 블로커(Blocker) 해결 및 통합 빌드 점검",
        "4. 프로덕트 헌트 런칭 및 전환 퍼널 점검",
      ],
      mcp_tools: ["web_search", "markdown_memo", "docx_generator"],
    },
    subAgents: [
      {
        agent_id: "fullstack_arch",
        zoneName: "코어 엔지니어링실",
        stationType: "kr_desk",
        name: "도진우 시니어 개발자",
        role: "풀스택 시스템 아키텍트",
        color: "#3b82f6",
        persona: "Next.js App Router, TypeScript, Tailwind, tRPC 및 서버리스 엣지 아키텍처에 능통한 10년 차 풀스택 엔지니어입니다.",
        goal: "초고속 로딩과 무결점 반응형 인터페이스를 갖춘 프로덕션 웹앱 빌드",
        workflow_steps: ["데이터베이스 스키마 모델링", "반응형 컴포넌트 라이브러리 조립", "API 라우트 보안 및 캐싱 최적화"],
        mcp_tools: ["code_analyzer", "git_workflow", "run_command"],
      },
      {
        agent_id: "devops_infra",
        zoneName: "클라우드 인프사실",
        stationType: "deriv_desk",
        name: "케빈 인프라 리드",
        role: "DevOps & SRE 엔지니어",
        color: "#10b981",
        persona: "Docker 컨테이너라이징, GitHub Actions CI/CD 파이프라인, 제로 다운타임 배포와 모니터링을 책임지는 인프라 마스터입니다.",
        goal: "원클릭 빌드-테스트-배포 자동화 및 99.99% 가용성 보장",
        workflow_steps: ["Dockerfile 멀티스테이지 최적화", "CI 테스트 자동화 워크플로 작성", "트래픽 급증 대비 오토스케일링 세팅"],
        mcp_tools: ["run_command", "git_workflow"],
      },
      {
        agent_id: "ai_optimizer",
        zoneName: "AI 모델 옵티마이저실",
        stationType: "render_cluster",
        name: "세라 ML옵스",
        role: "LLM 파인튜너 & 옵티마이저",
        color: "#a855f7",
        persona: "vLLM, Ollama, TensorRT-LLM 엔진을 활용해 오픈소스 LLM(Qwen, Llama) 추론 지연시간(TTFT)을 극도로 줄이고 프롬프트 캐싱을 설계합니다.",
        goal: "서빙 비용 80% 절감 및 실시간 스트리밍 레이턴시 300ms 이내 단축",
        workflow_steps: ["양자화(AWQ/GGUF) 모델 벤치마킹", "Hermes 에이전트 툴 콜링 벤치마크 수행", "시스템 프롬프트 Jinja2 템플릿 최적화"],
        mcp_tools: ["python_eval", "run_command"],
      },
      {
        agent_id: "growth_marketer",
        zoneName: "그로스 & 퍼널실",
        stationType: "crypto_desk",
        name: "클로이 그로스 리드",
        role: "퍼널 최적화 & 그로스 해커",
        color: "#f59e0b",
        persona: "데이터 기반 A/B 테스트, 바이럴 카피라이팅, 랜딩 페이지 전환율(CVR) 극대화를 이끌어내는 그로스 마케팅 스페셜리스트입니다.",
        goal: "첫 주 1,000명 액티브 유저 유치 및 가입 전환율 15% 달성",
        workflow_steps: ["바이럴 카피라이팅 3종 생성", "트래픽 유입 채널 분석 대시보드 구축", "온보딩 이탈 구간 A/B 테스트 설계"],
        mcp_tools: ["web_search", "generate_image", "render_chart"],
      },
    ],
  },
];

// 프리셋 호환성 보정: agents 배열에 leader 및 subAgents 자동 적재
WORKSPACE_PRESETS.forEach((preset) => {
  if ((!preset.agents || preset.agents.length === 0) && preset.leader && preset.subAgents) {
    preset.agents = [
      { ...preset.leader, isLeader: true },
      ...preset.subAgents.map((s, idx) => ({ ...s, isLeader: false, step_order: idx + 2 })),
    ];
  }
});
