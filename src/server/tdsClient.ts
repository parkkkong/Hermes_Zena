/**
 * TradingDataServer(TDS) FastAPI 클라이언트 (/api/stock-sim/*).
 * TDS_BASE_URL 환경변수가 있으면 그 주소만 쓰고, 없으면 수집 서버(8000) → 분석 전용 서버(18080,
 * run_analysis_dashboard.bat, CYBOS 불필요) 순서로 살아 있는 곳을 찾는다.
 */

const TDS_CANDIDATES = process.env.TDS_BASE_URL
  ? [process.env.TDS_BASE_URL]
  : ["http://localhost:8000", "http://localhost:18080"];

/** 표시용: 마지막으로 연결에 성공한(또는 첫 후보) 주소 */
export let TDS_BASE_URL = TDS_CANDIDATES[0].replace(/\/+$/, "");

let resolvedBase: string | null = null;

async function resolveTdsBase(signal?: AbortSignal): Promise<string> {
  if (resolvedBase) return resolvedBase;
  for (const candidate of TDS_CANDIDATES) {
    if (signal?.aborted) break;
    const base = candidate.replace(/\/+$/, "");
    try {
      const res = await fetch(`${base}/api/ping`, { signal: AbortSignal.timeout(2500) });
      if (res.ok) {
        resolvedBase = base;
        TDS_BASE_URL = base;
        return base;
      }
    } catch {
      // 다음 후보
    }
  }
  throw new Error(
    `TDS 서버(${TDS_CANDIDATES.join(", ")})에 연결할 수 없습니다 — TDS 웹 서버나 run_analysis_dashboard.bat을 켜 주세요.`
  );
}

export type TdsPresetDefinition = {
  id: string;
  mode: string;
  name: string;
  desc: string;
  defaults: Record<string, unknown>;
};

export type TdsSimMeta = {
  universe: {
    total_stocks: number;
    daily_start: string;
    daily_end: string;
    investor_end?: string;
  };
  presets: TdsPresetDefinition[];
};

export type TdsScreenerItem = {
  code: string;
  name: string;
  market: string;
  close: number;
  change_pct: number;
  value_eok: number;
  value_rank: number;
  vol_spike: number;
  foreign_net: number;
  inst_net: number;
  dart_events?: string;
  per: number | null;
  roe: number | null;
  score: number;
  [key: string]: unknown;
};

export type TdsScreenerResult = {
  date: string;
  matched_count: number;
  universe_size: number;
  items: TdsScreenerItem[];
};

export type TdsSimResult = {
  meta: { start_date: string; end_date: string; trading_days: number; benchmark_name?: string };
  summary: Record<string, unknown>;
  screener_snapshot: TdsScreenerResult;
  tradeCount: number;
};

async function tdsFetch<T>(
  pathAndQuery: string,
  init: { method?: "GET" | "POST"; body?: unknown; timeoutMs?: number; signal?: AbortSignal } = {}
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), init.timeoutMs ?? 20000);
  const onAbort = () => controller.abort();
  init.signal?.addEventListener("abort", onAbort, { once: true });
  try {
    const base = await resolveTdsBase(init.signal);
    const res = await fetch(`${base}${pathAndQuery}`, {
      method: init.method || "GET",
      headers: init.body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal: controller.signal,
    });
    const text = await res.text();
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {
      // JSON 아님
    }
    if (!res.ok || json?.status === "error") {
      throw new Error(`TDS ${pathAndQuery.split("?")[0]} HTTP ${res.status}: ${(json?.message || text).slice(0, 200)}`);
    }
    return json as T;
  } catch (err: any) {
    if (err?.name === "AbortError") {
      if (init.signal?.aborted) throw err;
      throw new Error(`TDS ${pathAndQuery.split("?")[0]} 응답 시간 초과 (${Math.round((init.timeoutMs ?? 20000) / 1000)}s)`);
    }
    if (err?.cause?.code === "ECONNREFUSED" || /fetch failed/i.test(err?.message || "")) {
      resolvedBase = null; // 서버가 내려갔으면 다음 호출에서 다시 찾는다
      throw new Error(`TDS 서버(${TDS_BASE_URL})에 연결할 수 없습니다 — TDS 웹 서버가 켜져 있는지 확인하세요.`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
    init.signal?.removeEventListener("abort", onAbort);
  }
}

export async function getTdsSimMeta(signal?: AbortSignal): Promise<TdsSimMeta> {
  return tdsFetch<TdsSimMeta>("/api/stock-sim/meta", { timeoutMs: 60000, signal });
}

function shiftMonths(ymd: string, months: number): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}

function buildRequest(preset: TdsPresetDefinition, startDate: string, endDate: string): Record<string, unknown> {
  return {
    ...preset.defaults,
    mode: preset.mode || "daily_portfolio",
    preset: preset.id,
    start_date: startDate,
    end_date: endDate,
  };
}

/**
 * 프리셋으로 최신 거래일 스크리닝을 실행한다.
 */
export async function runTdsScreener(
  preset: TdsPresetDefinition,
  latestDate: string,
  signal?: AbortSignal
): Promise<TdsScreenerResult> {
  const body = buildRequest(preset, shiftMonths(latestDate, -6), latestDate);
  return tdsFetch<TdsScreenerResult>(`/api/stock-sim/screen?target_date=${encodeURIComponent(latestDate)}`, {
    method: "POST",
    body,
    timeoutMs: 90000,
    signal,
  });
}

/**
 * 프리셋으로 최근 lookbackMonths 개월 일봉 포트폴리오 시뮬레이션을 실행한다.
 * 결과에는 기간 성과 요약과 마지막 날 스크리너 스냅샷이 함께 들어 있다.
 */
export async function runTdsSimulation(
  preset: TdsPresetDefinition,
  latestDate: string,
  lookbackMonths: number,
  signal?: AbortSignal
): Promise<TdsSimResult> {
  const body = buildRequest(preset, shiftMonths(latestDate, -lookbackMonths), latestDate);
  const raw = await tdsFetch<any>("/api/stock-sim/run", { method: "POST", body, timeoutMs: 240000, signal });
  return {
    meta: raw.meta,
    summary: raw.summary || {},
    screener_snapshot: raw.screener_snapshot,
    tradeCount: Array.isArray(raw.trades) ? raw.trades.length : 0,
  };
}

/** 요약에서 숫자·문자 스칼라 값만 남긴다 (시계열 배열 제외) */
export function scalarSummary(summary: Record<string, unknown>): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(summary || {})) {
    if (typeof v === "number" || typeof v === "string" || typeof v === "boolean") out[k] = v;
  }
  return out;
}

export function formatScreenerTable(items: TdsScreenerItem[], limit = 12): string {
  if (!items.length) return "_조건 충족 종목 없음_";
  const rows = items.slice(0, limit).map(
    (it) =>
      `| ${it.name} (${it.code}) | ${it.market} | ${it.close.toLocaleString("ko-KR")} | ${it.change_pct}% | ${it.value_eok}억 (#${it.value_rank}) | ${it.vol_spike}x | ${it.foreign_net.toLocaleString("ko-KR")} / ${it.inst_net.toLocaleString("ko-KR")} | ${it.score} |`
  );
  return [
    "| 종목 | 시장 | 종가 | 등락 | 거래대금(순위) | 거래량배수 | 외인/기관 순매수 | 점수 |",
    "|---|---|---|---|---|---|---|---|",
    ...rows,
  ].join("\n");
}
