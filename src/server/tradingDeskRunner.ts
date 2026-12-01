import {
  AgentLogEntry,
  AgentState,
  GatewayProfileId,
  WorkspaceAgent,
  WorkspaceAgentRoute,
  WorkspaceAgentRunResult,
  WorkspaceConfig,
  WorkspaceRunEvent,
} from "@/types/workspace";
import { callHermesAgent, resolveAgentRoute } from "@/server/workspaceOrchestrator";
import {
  fetchMarketQuotes,
  fetchNews,
  formatNewsList,
  formatQuotesTable,
  loadTradingWatchlist,
  NewsItem,
} from "@/server/marketData";
import {
  formatScreenerTable,
  getTdsSimMeta,
  runTdsScreener,
  runTdsSimulation,
  scalarSummary,
  TDS_BASE_URL,
  TdsScreenerResult,
  TdsSimMeta,
} from "@/server/tdsClient";

/**
 * 트레이딩룸 실전 멀티에이전트 실행기.
 *
 *  ┌ 지수 애널리스트: Yahoo 시세 수집 → LLM 해석 ┐
 *  ├ 뉴스 리서처: 관심종목 Google News 수집 → LLM 요약 ┤
 *  ├ 전략 1·2·3: TDS 프리셋 시뮬·스크리너 → LLM 해석 ┼→ CIO 모닝 브리핑 종합
 *  └ (병렬, TDS 호출과 로컬 LLM 호출은 각각 1개씩 순차) ┘
 *
 * 수치·헤드라인은 코드가 가져오고, LLM은 받은 데이터만 해석한다.
 */

export const TRADING_AGENT_IDS = {
  cio: "trading_cio",
  news: "news_researcher",
  index: "index_analyst",
  strategy1: "strategy_1",
  strategy2: "strategy_2",
  strategy3: "strategy_3",
} as const;

/** 전략 에이전트 ↔ TDS 스크리너 프리셋 */
export const STRATEGY_PRESETS: Record<string, string> = {
  [TRADING_AGENT_IDS.strategy1]: "momentum_breakout",
  [TRADING_AGENT_IDS.strategy2]: "investor_twin_buy",
  [TRADING_AGENT_IDS.strategy3]: "mean_reversion_dip",
};

/** 전략 시뮬레이션 조회 기간 (개월) */
const SIM_LOOKBACK_MONTHS = 6;

const NODE_BY_AGENT: Record<string, string> = {
  [TRADING_AGENT_IDS.index]: "wf_t1",
  [TRADING_AGENT_IDS.news]: "wf_t2",
  [TRADING_AGENT_IDS.strategy1]: "wf_t3",
  [TRADING_AGENT_IDS.strategy2]: "wf_t4",
  [TRADING_AGENT_IDS.strategy3]: "wf_t5",
  [TRADING_AGENT_IDS.cio]: "wf_t6",
};

export type TradingDeskParams = {
  workspace: WorkspaceConfig;
  task: string;
  leaderModel?: string;
  workerFastModel?: string;
  apiKey?: string;
};

const DEFAULT_API_KEY = "zena-local-api-key-2026";

/** 한 번에 하나씩만 실행하는 큐 */
function createSerialQueue() {
  let tail: Promise<unknown> = Promise.resolve();
  return <T>(job: () => Promise<T>): Promise<T> => {
    const next = tail.then(job, job);
    tail = next.catch(() => undefined);
    return next;
  };
}

function roundTableCoords(idx: number, total: number): [number, number] {
  const angle = (2 * Math.PI * idx) / Math.max(1, total) - Math.PI / 2;
  return [Number((10 + Math.cos(angle) * 1.4).toFixed(2)), Number((7 + Math.sin(angle) * 1.4).toFixed(2))];
}

function kstNow(): string {
  return new Date().toLocaleString("ko-KR", { timeZone: "Asia/Seoul", hour12: false });
}

export async function runTradingDesk(
  params: TradingDeskParams,
  emit: (ev: WorkspaceRunEvent) => void,
  signal?: AbortSignal
): Promise<void> {
  const startedAt = Date.now();
  const runId = `trade_${startedAt}_${Math.random().toString(36).slice(2, 7)}`;
  const { workspace } = params;
  const task = params.task.trim() || "간밤 시장 점검과 오늘 전략 브리핑";
  const leaderModel = (params.leaderModel || "solar").trim() || "solar";
  const workerFastModel = (params.workerFastModel || "").trim();
  const apiKey = params.apiKey || DEFAULT_API_KEY;

  const agentById = new Map(workspace.agents.map((a) => [a.agent_id, a]));
  const requireAgent = (id: string): WorkspaceAgent => {
    const a = agentById.get(id);
    if (!a) throw new Error(`트레이딩룸 구성에 에이전트 ${id}가 없습니다.`);
    return a;
  };

  const cio = requireAgent(TRADING_AGENT_IDS.cio);
  const indexAgent = requireAgent(TRADING_AGENT_IDS.index);
  const newsAgent = requireAgent(TRADING_AGENT_IDS.news);
  const strategyAgents = [TRADING_AGENT_IDS.strategy1, TRADING_AGENT_IDS.strategy2, TRADING_AGENT_IDS.strategy3].map(
    requireAgent
  );
  const workers = [indexAgent, newsAgent, ...strategyAgents];

  const tdsQueue = createSerialQueue();
  const localLlmQueue = createSerialQueue();
  const results: WorkspaceAgentRunResult[] = [];

  // -------------------------------------------------------------------------
  // 이벤트 헬퍼
  // -------------------------------------------------------------------------
  const throwIfAborted = () => {
    if (signal?.aborted) {
      const err = new Error("실행이 중단되었습니다.");
      err.name = "AbortError";
      throw err;
    }
  };

  const log = (agent: { agent_id: string; name: string }, level: AgentLogEntry["level"], message: string, detail?: string) =>
    emit({
      type: "log",
      entry: {
        id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        timestamp: Date.now(),
        agent_id: agent.agent_id,
        agent_name: agent.name,
        level,
        message,
        detail,
      },
    });

  const setState = (
    agent: WorkspaceAgent,
    state: AgentState,
    statusMessage: string,
    extra: { route?: WorkspaceAgentRoute; coords?: [number, number] } = {}
  ) =>
    emit({
      type: "agent_state",
      agent_id: agent.agent_id,
      state,
      status_message: statusMessage,
      ...(extra.route ? { profile: extra.route.profile, model: extra.route.model } : {}),
      ...(extra.coords ? { target_coords: extra.coords } : {}),
      timestamp: Date.now(),
    });

  const setNode = (agent: WorkspaceAgent, status: "idle" | "running" | "completed" | "error", description?: string) => {
    const nodeId = NODE_BY_AGENT[agent.agent_id];
    if (!nodeId) return;
    emit({ type: "workflow_node", node_id: nodeId, agent_id: agent.agent_id, status, description, timestamp: Date.now() });
  };

  const systemPrompt = (agent: WorkspaceAgent) =>
    [
      `당신은 트레이딩룸 멀티에이전트 팀의 "${agent.name}"입니다. 역할: ${agent.role}.`,
      `규칙:`,
      `1. 한국어 마크다운으로 간결하게 작성합니다.`,
      `2. 이 메시지에 제공된 데이터만 근거로 씁니다. 제공되지 않은 수치·뉴스·종목을 만들어 내지 않습니다. 데이터가 없으면 없다고 씁니다.`,
      `3. 매수·매도 지시가 아니라 판단 근거와 체크포인트로 씁니다.`,
      `4. 외부 도구를 호출하지 말고 바로 답합니다.`,
    ].join("\n");

  /** LLM 호출 (zena-fast 로컬 모델은 GPU 경합을 피해 순차) */
  const askLlm = async (
    agent: WorkspaceAgent,
    route: WorkspaceAgentRoute,
    userPrompt: string,
    maxTokens = 1400
  ): Promise<{ content: string; usedProfile: GatewayProfileId; usedModel: string }> => {
    const call = () =>
      callHermesAgent({
        agent,
        route,
        leaderModel,
        messages: [
          { role: "system", content: systemPrompt(agent) },
          { role: "user", content: userPrompt },
        ],
        apiKey,
        emit,
        signal,
        timeoutMs: 240000,
        maxTokens,
      });
    return route.profile === "zena-fast" ? localLlmQueue(call) : call();
  };

  /**
   * 워커 1명의 실행 골격: 데이터 수집 → LLM 해석 → 원형 테이블 보고.
   * collect가 throw하면 에이전트는 ERROR로 끝나고 CIO는 나머지 보고로 진행한다.
   */
  const runWorker = async (
    agent: WorkspaceAgent,
    seat: number,
    collect: () => Promise<{ prompt: string; appendix: string; summaryForLog: string }>
  ): Promise<{ result: WorkspaceAgentRunResult; appendix: string }> => {
    const route = resolveAgentRoute(agent, leaderModel, workerFastModel);
    const t0 = Date.now();
    setNode(agent, "running", "데이터 수집 중");
    try {
      throwIfAborted();
      const collected = await collect();
      throwIfAborted();
      log(agent, "tool", collected.summaryForLog);

      setState(agent, "THINKING", route.profile === "zena-fast" ? "LLM 대기열 → 해석 준비" : "수집 데이터 해석 중...", { route });
      setNode(agent, "running", "LLM 해석 중");
      log(agent, "thought", `배정: [${route.profile}] ${route.model} — ${route.reason}`);
      const { content, usedProfile, usedModel } = await askLlm(agent, route, collected.prompt);
      const durationMs = Date.now() - t0;

      const result: WorkspaceAgentRunResult = {
        agent_id: agent.agent_id,
        agent_name: agent.name,
        role: agent.role,
        profile: usedProfile,
        model: usedModel,
        output: content,
        durationMs,
        status: "done",
      };
      setState(agent, "DONE", `CIO에게 보고 완료 (${(durationMs / 1000).toFixed(0)}s)`, {
        route: { ...route, profile: usedProfile, model: usedModel },
        coords: roundTableCoords(seat, workers.length),
      });
      setNode(agent, "completed", "보고 제출");
      emit({ type: "agent_output", result, timestamp: Date.now() });
      log(agent, "info", `보고 완료 (${(durationMs / 1000).toFixed(1)}s, ${usedProfile}/${usedModel})`);
      return { result, appendix: collected.appendix };
    } catch (err: any) {
      if (err?.name === "AbortError" || signal?.aborted) throw err;
      const message = err?.message || "실패";
      const result: WorkspaceAgentRunResult = {
        agent_id: agent.agent_id,
        agent_name: agent.name,
        role: agent.role,
        profile: route.profile,
        model: route.model,
        output: "",
        durationMs: Date.now() - t0,
        status: "error",
        error: message,
      };
      setState(agent, "ERROR", `실패: ${message.slice(0, 40)}`, { route });
      setNode(agent, "error", message.slice(0, 80));
      emit({ type: "agent_output", result, timestamp: Date.now() });
      log(agent, "error", `작업 실패: ${message}`);
      return { result, appendix: `> ⚠️ ${agent.name}: ${message}` };
    }
  };

  emit({
    type: "run_start",
    runId,
    workspaceId: workspace.workspace_id,
    topology: "fan_out_in",
    effectiveTopology: "fan_out_in",
    task,
    timestamp: startedAt,
  });

  try {
    // -----------------------------------------------------------------------
    // 0. CIO: 브리핑 범위 확정 (데이터 설정만, LLM 호출 없음)
    // -----------------------------------------------------------------------
    const watch = loadTradingWatchlist();
    const cioRoute = resolveAgentRoute({ ...cio, isLeader: true }, leaderModel, workerFastModel);
    setState(cio, "WORKING", `관심종목 ${watch.watchlist.length}개 · 지표 ${watch.marketSymbols.length}개 배정`, {
      route: cioRoute,
      coords: cio.coords,
    });
    setNode(cio, "running", "분과 배정 완료, 보고 대기");
    log(
      cio,
      "info",
      `모닝 브리핑 시작 — 관심종목: ${watch.watchlist.map((w) => w.name).join(", ")}`,
      `미션: ${task}`
    );
    for (const w of workers) setState(w, "IDLE", "CIO 배정 수신, 곧 시작", { coords: w.coords });

    // -----------------------------------------------------------------------
    // 1. 지수 애널리스트
    // -----------------------------------------------------------------------
    const indexJob = runWorker(indexAgent, 0, async () => {
      setState(indexAgent, "TOOL_CALL", `Yahoo 시세 ${watch.marketSymbols.length}개 조회 중`);
      const { quotes, failures } = await fetchMarketQuotes(watch.marketSymbols, signal);
      if (!quotes.length) throw new Error(`시세를 하나도 받지 못했습니다 (${failures[0]?.error || "원인 불명"})`);
      const nasdaq = quotes.find((q) => q.symbol === "^IXIC");
      setState(
        indexAgent,
        "WORKING",
        nasdaq ? `나스닥 ${nasdaq.changePct > 0 ? "+" : ""}${nasdaq.changePct}% 외 ${quotes.length - 1}개 확보` : `시세 ${quotes.length}개 확보`
      );
      const table = formatQuotesTable(quotes);
      return {
        summaryForLog: `Yahoo 시세 ${quotes.length}/${watch.marketSymbols.length}개 수집${
          failures.length ? ` (실패: ${failures.map((f) => f.symbol).join(", ")})` : ""
        }`,
        appendix: `### 간밤 지수·매크로 (Yahoo Finance, 수집 ${kstNow()} KST)\n\n${table}${
          failures.length ? `\n\n수집 실패: ${failures.map((f) => `${f.symbol}(${f.error})`).join(", ")}` : ""
        }`,
        prompt: [
          `## 팀 미션\n${task}`,
          `## 수집 데이터 (Yahoo Finance, ${kstNow()} KST 기준)\n${table}`,
          `## 요청\n간밤 미국 시장과 선물·변동성·환율·금리 흐름을 해석해 오늘 한국 시장 개장 전 시사점을 정리하세요.\n1. 간밤 시장 한 줄 요약\n2. 섹터·리스크 신호 (반도체, 금리, 환율, VIX 중심)\n3. 오늘 코스피·코스닥에 줄 영향과 확인할 점 3개`,
        ].join("\n\n"),
      };
    });

    // -----------------------------------------------------------------------
    // 2. 뉴스 리서처
    // -----------------------------------------------------------------------
    const newsJob = runWorker(newsAgent, 1, async () => {
      const sections: string[] = [];
      let total = 0;
      const failures: string[] = [];

      const targets: Array<{ label: string; query: string; lang: "ko" | "en" }> = [
        ...watch.watchlist.map((w) => ({
          label: `${w.name} (${w.code})`,
          query: w.newsQuery || w.name,
          lang: (w.market === "KR" ? "ko" : "en") as "ko" | "en",
        })),
        ...watch.marketNewsQueries.map((q) => ({ label: `시장 전반: ${q.query}`, query: q.query, lang: q.lang })),
      ];

      for (let i = 0; i < targets.length; i++) {
        throwIfAborted();
        const t = targets[i];
        setState(newsAgent, "TOOL_CALL", `뉴스 검색 ${i + 1}/${targets.length}: ${t.query}`);
        let items: NewsItem[] = [];
        try {
          items = await fetchNews(t.query, t.lang, { sinceHours: 18, maxItems: 6, signal });
        } catch (err: any) {
          if (signal?.aborted) throw err;
          failures.push(`${t.query}: ${err?.message || err}`);
        }
        total += items.length;
        sections.push(`#### ${t.label}\n${formatNewsList(items)}`);
      }
      if (total === 0 && failures.length === targets.length) {
        throw new Error(`뉴스를 하나도 받지 못했습니다 (${failures[0]})`);
      }
      setState(newsAgent, "WORKING", `기사 ${total}건 확보, 요약 준비`);
      const body = sections.join("\n\n");
      return {
        summaryForLog: `Google News 최근 18시간 기사 ${total}건 수집 (${targets.length}개 검색어${
          failures.length ? `, 실패 ${failures.length}` : ""
        })`,
        appendix: `### 관심종목 간밤 뉴스 (Google News, 최근 18시간)\n\n${body}`,
        prompt: [
          `## 팀 미션\n${task}`,
          `## 수집한 뉴스 헤드라인 (최근 18시간, 본문 없음)\n${body}`,
          `## 요청\n종목별로 주가에 영향을 줄 만한 뉴스만 골라 요약하세요. 형식:\n- **종목명**: 핵심 이슈 1~2줄 · 영향 방향(호재/악재/중립) · 근거 헤드라인\n기사가 없거나 의미 있는 뉴스가 없으면 "특이 뉴스 없음"이라고 쓰세요. 마지막에 시장 전반 뉴스 3줄 요약을 붙이세요.`,
        ].join("\n\n"),
      };
    });

    // -----------------------------------------------------------------------
    // 3. 전략 1·2·3 (TDS)
    // -----------------------------------------------------------------------
    let metaPromise: Promise<TdsSimMeta> | null = null;
    const getMeta = () => {
      if (!metaPromise) {
        metaPromise = tdsQueue(() => getTdsSimMeta(signal)).then((meta) => {
          const ageDays = (Date.now() - Date.parse(`${meta.universe.daily_end}T15:30:00+09:00`)) / 86400000;
          if (ageDays > 4) {
            log(
              strategyAgents[0],
              "warn",
              `TDS 일봉 최신일이 ${meta.universe.daily_end}입니다 (${Math.floor(ageDays)}일 전) — 증분 동기화가 밀려 있을 수 있습니다.`
            );
          }
          return meta;
        });
      }
      return metaPromise;
    };

    const watchCodes = new Set(watch.watchlist.filter((w) => w.market === "KR").map((w) => w.code));

    const strategyJobs = strategyAgents.map((agent, idx) =>
      runWorker(agent, 2 + idx, async () => {
        const presetId = STRATEGY_PRESETS[agent.agent_id];
        setState(agent, "TOOL_CALL", "TDS 서버 연결 확인 중");
        const meta = await getMeta();
        const preset = meta.presets.find((p) => p.id === presetId);
        if (!preset) throw new Error(`TDS에 프리셋 ${presetId}가 없습니다.`);
        const latest = meta.universe.daily_end;

        let screener: TdsScreenerResult;
        let perfBlock = "";
        let perfNote = "";
        setState(agent, "TOOL_CALL", `TDS 대기열: ${preset.name}`);
        try {
          const sim = await tdsQueue(() => {
            setState(agent, "WORKING", `TDS ${SIM_LOOKBACK_MONTHS}개월 시뮬: ${preset.name}`);
            return runTdsSimulation(preset, latest, SIM_LOOKBACK_MONTHS, signal);
          });
          screener =
            sim.screener_snapshot ??
            (await tdsQueue(() => runTdsScreener(preset, latest, signal)));
          const summary = scalarSummary(sim.summary);
          perfBlock = `기간 ${sim.meta.start_date} ~ ${sim.meta.end_date} (${sim.meta.trading_days}거래일, 거래 ${sim.tradeCount}건)\n\`\`\`json\n${JSON.stringify(summary, null, 1)}\n\`\`\``;
          perfNote = `시뮬 ${sim.meta.trading_days}거래일·거래 ${sim.tradeCount}건`;
        } catch (err: any) {
          if (signal?.aborted) throw err;
          if (/연결할 수 없습니다/.test(err?.message || "")) throw err;
          log(agent, "warn", `시뮬레이션 실패 → 스크리너만 실행: ${err?.message}`);
          screener = await tdsQueue(() => {
            setState(agent, "WORKING", `TDS 스크리너: ${preset.name}`);
            return runTdsScreener(preset, latest, signal);
          });
          perfBlock = `_성과 시뮬레이션 실패: ${err?.message}_`;
          perfNote = "시뮬 실패";
        }

        const items = screener?.items || [];
        const watchHits = items.filter((it) => watchCodes.has(it.code)).map((it) => it.name);
        setState(agent, "WORKING", `${screener.date} 후보 ${screener.matched_count}종목${watchHits.length ? ` · 관심 ${watchHits.length}` : ""}`);
        const table = formatScreenerTable(items, 12);

        return {
          summaryForLog: `TDS ${preset.id}: ${screener.date} 기준 ${screener.matched_count}/${screener.universe_size}종목 통과, ${perfNote}`,
          appendix: `### ${agent.name} — ${preset.name} (\`${preset.id}\`)\n\n${preset.desc}\n\n**최근 성과**\n${perfBlock}\n\n**${screener.date} 스크리너 상위 (전체 ${screener.matched_count}종목)**\n\n${table}`,
          prompt: [
            `## 팀 미션\n${task}`,
            `## 담당 전략\n${preset.name} (${preset.id}): ${preset.desc}`,
            `## TDS 최근 ${SIM_LOOKBACK_MONTHS}개월 시뮬레이션 성과\n${perfBlock}`,
            `## TDS 스크리너 결과 (${screener.date} 장 마감 기준, ${screener.matched_count}종목 통과, 상위 12개)\n${table}`,
            `## 관심종목 중 통과 종목\n${watchHits.length ? watchHits.join(", ") : "없음"}`,
            `## 요청\n1. 이 전략의 최근 성과 해석 (수익·낙폭·승률 등 제공된 값만)\n2. 오늘 주목할 후보 3개와 이유 (표에 있는 종목만)\n3. 지금 시장에서 이 전략을 쓸 때의 주의점`,
          ].join("\n\n"),
        };
      })
    );

    const workerOutcomes = await Promise.all([indexJob, newsJob, ...strategyJobs]);
    throwIfAborted();
    results.push(...workerOutcomes.map((o) => o.result));

    // -----------------------------------------------------------------------
    // 4. CIO 종합
    // -----------------------------------------------------------------------
    const doneReports = workerOutcomes.filter((o) => o.result.status === "done");
    const failedReports = workerOutcomes.filter((o) => o.result.status === "error");
    if (doneReports.length === 0) {
      throw new Error(`모든 분과가 실패했습니다: ${failedReports.map((o) => `${o.result.agent_name}(${o.result.error})`).join("; ")}`);
    }

    setState(cio, "THINKING", `분과 보고 ${doneReports.length}건 취합 중...`, { route: cioRoute, coords: cio.coords });
    setNode(cio, "running", "모닝 브리핑 작성 중");
    log(cio, "thought", `배정: [${cioRoute.profile}] ${cioRoute.model} — ${cioRoute.reason}`);

    const reportsText = workerOutcomes
      .map((o) =>
        o.result.status === "done"
          ? `### ${o.result.agent_name}\n${o.result.output}`
          : `### ${o.result.agent_name}\n(보고 없음 — 실패: ${o.result.error})`
      )
      .join("\n\n---\n\n");

    const t0 = Date.now();
    let cioOutput = "";
    let cioProfile: GatewayProfileId = cioRoute.profile;
    let cioModel = cioRoute.model;
    try {
      setState(cio, "WORKING", "오늘의 모닝 브리핑 작성 중", { route: cioRoute });
      const res = await askLlm(
        cio,
        cioRoute,
        [
          `## 팀 미션\n${task}`,
          `## 관심종목\n${watch.watchlist.map((w) => `${w.name}(${w.code})`).join(", ")}`,
          `## 분과 보고\n${reportsText}`,
          `## 요청 (CIO 모닝 브리핑)\n다음 구조로 작성하세요.\n1. **오늘의 시장 판단** (3줄)\n2. **관심종목 체크리스트** — 종목별 뉴스·전략 신호를 합친 한 줄 판단\n3. **전략별 오늘 활용도** — 전략 1·2·3 중 오늘 시장에 맞는 것과 이유\n4. **리스크와 장중 확인 포인트**\n실패한 분과가 있으면 그 공백을 명시하세요.`,
        ].join("\n\n"),
        2000
      );
      cioOutput = res.content;
      cioProfile = res.usedProfile;
      cioModel = res.usedModel;
    } catch (err: any) {
      if (err?.name === "AbortError" || signal?.aborted) throw err;
      setState(cio, "ERROR", `종합 실패: ${(err?.message || "").slice(0, 40)}`, { route: cioRoute });
      setNode(cio, "error", err?.message);
      throw new Error(`CIO 종합 실패: ${err?.message}`);
    }

    const cioDuration = Date.now() - t0;
    const cioResult: WorkspaceAgentRunResult = {
      agent_id: cio.agent_id,
      agent_name: cio.name,
      role: cio.role,
      profile: cioProfile,
      model: cioModel,
      output: cioOutput,
      durationMs: cioDuration,
      status: "done",
    };
    results.unshift(cioResult);
    setState(cio, "DONE", `모닝 브리핑 완료 (${(cioDuration / 1000).toFixed(0)}s)`, {
      route: { ...cioRoute, profile: cioProfile, model: cioModel },
    });
    setNode(cio, "completed", "브리핑 확정");
    emit({ type: "agent_output", result: cioResult, timestamp: Date.now() });

    const finalReport = [
      `# 📈 트레이딩룸 모닝 브리핑 — ${kstNow()} KST`,
      `> 미션: ${task}`,
      failedReports.length
        ? `> ⚠️ 보고 누락: ${failedReports.map((o) => `${o.result.agent_name} (${o.result.error})`).join(" / ")}`
        : "",
      `## CIO 종합 (${cioProfile}/${cioModel})`,
      cioOutput,
      `---`,
      `## 분과 보고`,
      ...doneReports.map((o) => `### ${o.result.agent_name} (${o.result.model})\n${o.result.output}`),
      `---`,
      `## 원자료`,
      ...workerOutcomes.map((o) => o.appendix),
      `---`,
      `_출처: Yahoo Finance 시세, Google News RSS 헤드라인, TradingDataServer 스크리너·시뮬레이터(${TDS_BASE_URL}). 분석은 LLM이 위 자료만 보고 작성했으며 투자 권유가 아닙니다._`,
    ]
      .filter(Boolean)
      .join("\n\n");

    emit({
      type: "run_complete",
      runId,
      finalReport,
      results,
      totalDurationMs: Date.now() - startedAt,
      timestamp: Date.now(),
    });
  } catch (err: any) {
    if (err?.name === "AbortError" || signal?.aborted) {
      log({ agent_id: "orchestrator", name: "트레이딩룸" }, "warn", "실행이 중단되었습니다.");
      return;
    }
    const message = err?.message || "트레이딩룸 실행 중 오류가 발생했습니다.";
    log({ agent_id: "orchestrator", name: "트레이딩룸" }, "error", message);
    emit({ type: "run_error", runId, message, timestamp: Date.now() });
  }
}
