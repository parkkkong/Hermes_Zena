import {
  fetchMarketQuotes,
  fetchNews,
  formatNewsList,
  formatQuotesTable,
  loadTradingWatchlist,
} from "@/server/marketData";
import {
  formatScreenerTable,
  getTdsSimMeta,
  runTdsScreener,
  runTdsSimulation,
  scalarSummary,
  TdsSimMeta,
} from "@/server/tdsClient";
import { getDataTool } from "@/constants/agentCatalog";

/**
 * 앱 데이터 도구 실행기: LLM이 아니라 서버 코드가 실제로 조회하고,
 * 결과 마크다운을 에이전트 프롬프트에 넣는다.
 */

export type DataToolResult = {
  toolId: string;
  label: string;
  ok: boolean;
  /** 로그·말풍선용 한 줄 요약 */
  summary: string;
  /** 프롬프트에 넣을 본문 */
  markdown: string;
};

export type DataToolContext = {
  task: string;
  signal?: AbortSignal;
};

/** TDS는 무거운 연산이라 한 번에 하나씩 */
let tdsTail: Promise<unknown> = Promise.resolve();
function tdsSerial<T>(job: () => Promise<T>): Promise<T> {
  const next = tdsTail.then(job, job);
  tdsTail = next.catch(() => undefined);
  return next;
}

let metaCache: { at: number; meta: TdsSimMeta } | null = null;
async function cachedMeta(signal?: AbortSignal): Promise<TdsSimMeta> {
  if (metaCache && Date.now() - metaCache.at < 10 * 60 * 1000) return metaCache.meta;
  const meta = await tdsSerial(() => getTdsSimMeta(signal));
  metaCache = { at: Date.now(), meta };
  return meta;
}

function kstNow(): string {
  return new Date().toLocaleString("ko-KR", { timeZone: "Asia/Seoul", hour12: false });
}

async function runOne(toolId: string, ctx: DataToolContext): Promise<Omit<DataToolResult, "toolId" | "label" | "ok">> {
  const { signal } = ctx;

  if (toolId === "market.quotes") {
    const watch = loadTradingWatchlist();
    const { quotes, failures } = await fetchMarketQuotes(watch.marketSymbols, signal);
    if (!quotes.length) throw new Error(`시세를 받지 못했습니다 (${failures[0]?.error || "원인 불명"})`);
    return {
      summary: `Yahoo 시세 ${quotes.length}/${watch.marketSymbols.length}개`,
      markdown: `Yahoo Finance, ${kstNow()} KST 기준\n\n${formatQuotesTable(quotes)}`,
    };
  }

  if (toolId === "news.watchlist" || toolId === "news.mission") {
    const targets =
      toolId === "news.mission"
        ? [{ label: `미션: ${ctx.task.slice(0, 40)}`, query: ctx.task.slice(0, 80), lang: "ko" as const }]
        : [
            ...loadTradingWatchlist().watchlist.map((w) => ({
              label: `${w.name} (${w.code})`,
              query: w.newsQuery || w.name,
              lang: (w.market === "KR" ? "ko" : "en") as "ko" | "en",
            })),
            ...loadTradingWatchlist().marketNewsQueries.map((q) => ({ label: `시장 전반: ${q.query}`, query: q.query, lang: q.lang })),
          ];
    const sections: string[] = [];
    let total = 0;
    for (const t of targets) {
      const items = await fetchNews(t.query, t.lang, {
        sinceHours: toolId === "news.mission" ? 24 : 18,
        maxItems: toolId === "news.mission" ? 10 : 6,
        signal,
      }).catch((err) => {
        if (signal?.aborted) throw err;
        return [];
      });
      total += items.length;
      sections.push(`#### ${t.label}\n${formatNewsList(items)}`);
    }
    return { summary: `뉴스 ${total}건 (${targets.length}개 검색어)`, markdown: sections.join("\n\n") };
  }

  const tds = toolId.match(/^tds\.(screener|sim)\.([a-z_]+)$/);
  if (tds) {
    const [, kind, presetId] = tds;
    const meta = await cachedMeta(signal);
    const preset = meta.presets.find((p) => p.id === presetId);
    if (!preset) throw new Error(`TDS에 프리셋 ${presetId}가 없습니다.`);
    const latest = meta.universe.daily_end;

    if (kind === "screener") {
      const sc = await tdsSerial(() => runTdsScreener(preset, latest, signal));
      return {
        summary: `${preset.name}: ${sc.date} 후보 ${sc.matched_count}종목`,
        markdown: `${preset.name} (${preset.id}): ${preset.desc}\n\n${sc.date} 장 마감 기준 ${sc.matched_count}/${sc.universe_size}종목 통과 (상위 12)\n\n${formatScreenerTable(sc.items, 12)}`,
      };
    }

    const sim = await tdsSerial(() => runTdsSimulation(preset, latest, 6, signal));
    const sc = sim.screener_snapshot ?? (await tdsSerial(() => runTdsScreener(preset, latest, signal)));
    return {
      summary: `${preset.name}: 시뮬 ${sim.meta.trading_days}거래일·거래 ${sim.tradeCount}건, ${sc.date} 후보 ${sc.matched_count}종목`,
      markdown: [
        `${preset.name} (${preset.id}): ${preset.desc}`,
        `**최근 6개월 시뮬** ${sim.meta.start_date} ~ ${sim.meta.end_date} (${sim.meta.trading_days}거래일, 거래 ${sim.tradeCount}건)`,
        "```json\n" + JSON.stringify(scalarSummary(sim.summary), null, 1) + "\n```",
        `**${sc.date} 스크리너** ${sc.matched_count}/${sc.universe_size}종목 통과 (상위 12)`,
        formatScreenerTable(sc.items, 12),
      ].join("\n\n"),
    };
  }

  throw new Error(`알 수 없는 데이터 도구: ${toolId}`);
}

export async function runDataTool(toolId: string, ctx: DataToolContext): Promise<DataToolResult> {
  const info = getDataTool(toolId);
  const label = info?.label || toolId;
  if (info && !info.selectable) {
    return { toolId, label, ok: false, summary: "파이프라인 전용 도구", markdown: `_${label}: 이 룸에서는 실행되지 않는 파이프라인 전용 도구입니다._` };
  }
  try {
    const r = await runOne(toolId, ctx);
    return { toolId, label, ok: true, ...r };
  } catch (err: any) {
    if (ctx.signal?.aborted) throw err;
    const message = err?.message || String(err);
    return { toolId, label, ok: false, summary: `실패: ${message}`, markdown: `_${label} 조회 실패: ${message}_` };
  }
}
