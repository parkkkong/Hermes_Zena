import fs from "fs";
import path from "path";

/**
 * 트레이딩룸 실데이터 수집기.
 * - 지수·선물·환율·금리: Yahoo Finance chart API (키 불필요)
 * - 뉴스: Google News RSS 검색 (키 불필요)
 * LLM은 여기서 받은 수치·헤드라인만 분석하고, 값 자체를 만들지 않는다.
 */

const FETCH_TIMEOUT_MS = 12000;
const USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) HermesZena-TradingDesk/1.0";
const WATCHLIST_FILE = path.join(process.cwd(), "data", "trading_watchlist.json");

export type WatchlistEntry = {
  /** 국내 종목코드(6자리) 또는 해외 티커 */
  code: string;
  name: string;
  market: "KR" | "US";
  /** 뉴스 검색어 (없으면 name) */
  newsQuery?: string;
};

export type MarketSymbol = {
  symbol: string;
  name: string;
  group: "미국 지수" | "선물" | "변동성" | "환율·금리·원자재" | "국내 지수";
};

export type TradingWatchlist = {
  watchlist: WatchlistEntry[];
  marketSymbols: MarketSymbol[];
  /** 시장 전반 뉴스 검색어 */
  marketNewsQueries: Array<{ query: string; lang: "ko" | "en" }>;
};

export const DEFAULT_WATCHLIST: TradingWatchlist = {
  watchlist: [
    { code: "005930", name: "삼성전자", market: "KR" },
    { code: "000660", name: "SK하이닉스", market: "KR" },
    { code: "373220", name: "LG에너지솔루션", market: "KR" },
    { code: "005380", name: "현대차", market: "KR" },
    { code: "NVDA", name: "NVIDIA", market: "US", newsQuery: "Nvidia stock" },
  ],
  marketSymbols: [
    { symbol: "^GSPC", name: "S&P 500", group: "미국 지수" },
    { symbol: "^IXIC", name: "나스닥 종합", group: "미국 지수" },
    { symbol: "^DJI", name: "다우존스", group: "미국 지수" },
    { symbol: "^SOX", name: "필라델피아 반도체", group: "미국 지수" },
    { symbol: "EWY", name: "MSCI 한국 ETF(EWY)", group: "미국 지수" },
    { symbol: "NQ=F", name: "나스닥100 선물", group: "선물" },
    { symbol: "ES=F", name: "S&P500 선물", group: "선물" },
    { symbol: "^VIX", name: "VIX", group: "변동성" },
    { symbol: "KRW=X", name: "원/달러", group: "환율·금리·원자재" },
    { symbol: "^TNX", name: "미 10년물 금리", group: "환율·금리·원자재" },
    { symbol: "CL=F", name: "WTI 원유", group: "환율·금리·원자재" },
    { symbol: "^KS11", name: "코스피", group: "국내 지수" },
    { symbol: "^KQ11", name: "코스닥", group: "국내 지수" },
  ],
  marketNewsQueries: [
    { query: "뉴욕증시 마감", lang: "ko" },
    { query: "stock market today", lang: "en" },
  ],
};

export function loadTradingWatchlist(): TradingWatchlist {
  try {
    if (!fs.existsSync(WATCHLIST_FILE)) return DEFAULT_WATCHLIST;
    const raw = JSON.parse(fs.readFileSync(WATCHLIST_FILE, "utf-8")) as Partial<TradingWatchlist>;
    return {
      watchlist: Array.isArray(raw.watchlist) && raw.watchlist.length ? raw.watchlist : DEFAULT_WATCHLIST.watchlist,
      marketSymbols:
        Array.isArray(raw.marketSymbols) && raw.marketSymbols.length ? raw.marketSymbols : DEFAULT_WATCHLIST.marketSymbols,
      marketNewsQueries:
        Array.isArray(raw.marketNewsQueries) && raw.marketNewsQueries.length
          ? raw.marketNewsQueries
          : DEFAULT_WATCHLIST.marketNewsQueries,
    };
  } catch (err) {
    console.warn("[marketData] trading_watchlist.json 읽기 실패, 기본값 사용:", err);
    return DEFAULT_WATCHLIST;
  }
}

async function fetchWithTimeout(url: string, signal?: AbortSignal, timeoutMs = FETCH_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  signal?.addEventListener("abort", onAbort, { once: true });
  try {
    return await fetch(url, { headers: { "User-Agent": USER_AGENT }, signal: controller.signal });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}

// ---------------------------------------------------------------------------
// 지수·시세 (Yahoo Finance chart API)
// ---------------------------------------------------------------------------

export type MarketQuote = {
  symbol: string;
  name: string;
  group: MarketSymbol["group"];
  last: number;
  prevClose: number;
  changePct: number;
  /** 5거래일 전 종가 대비 */
  change5dPct?: number;
  /** 마지막 시세 시각 (ISO) */
  asOf: string;
  currency?: string;
};

function round(value: number, digits = 2): number {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}

export async function fetchQuote(sym: MarketSymbol, signal?: AbortSignal): Promise<MarketQuote> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym.symbol)}?range=10d&interval=1d`;
  const res = await fetchWithTimeout(url, signal);
  if (!res.ok) throw new Error(`${sym.symbol} HTTP ${res.status}`);
  const data = await res.json();
  const result = data?.chart?.result?.[0];
  if (!result) throw new Error(`${sym.symbol} 응답에 시세가 없습니다`);

  const meta = result.meta || {};
  const closes: number[] = (result.indicators?.quote?.[0]?.close || []).filter(
    (v: unknown): v is number => typeof v === "number" && Number.isFinite(v)
  );
  const last = typeof meta.regularMarketPrice === "number" ? meta.regularMarketPrice : closes[closes.length - 1];
  if (typeof last !== "number") throw new Error(`${sym.symbol} 현재가 없음`);

  // 마지막 봉이 진행 중이거나 확정 종가인 경우 모두, 직전 봉 종가를 전일 종가로 사용
  const lastBarClose = closes[closes.length - 1];
  const prevClose =
    closes.length >= 2
      ? Math.abs(lastBarClose - last) / Math.max(1e-9, Math.abs(last)) < 0.0005
        ? closes[closes.length - 2]
        : lastBarClose
      : typeof meta.chartPreviousClose === "number"
      ? meta.chartPreviousClose
      : last;
  const base5d = closes.length >= 6 ? closes[closes.length - 6] : undefined;

  return {
    symbol: sym.symbol,
    name: sym.name,
    group: sym.group,
    last: round(last, 2),
    prevClose: round(prevClose, 2),
    changePct: round(((last - prevClose) / prevClose) * 100, 2),
    change5dPct: base5d ? round(((last - base5d) / base5d) * 100, 2) : undefined,
    asOf: meta.regularMarketTime ? new Date(meta.regularMarketTime * 1000).toISOString() : new Date().toISOString(),
    currency: meta.currency,
  };
}

export async function fetchMarketQuotes(
  symbols: MarketSymbol[],
  signal?: AbortSignal
): Promise<{ quotes: MarketQuote[]; failures: Array<{ symbol: string; error: string }> }> {
  const settled = await Promise.allSettled(symbols.map((s) => fetchQuote(s, signal)));
  const quotes: MarketQuote[] = [];
  const failures: Array<{ symbol: string; error: string }> = [];
  settled.forEach((r, i) => {
    if (r.status === "fulfilled") quotes.push(r.value);
    else failures.push({ symbol: symbols[i].symbol, error: String(r.reason?.message || r.reason) });
  });
  return { quotes, failures };
}

export function formatQuotesTable(quotes: MarketQuote[]): string {
  if (!quotes.length) return "_시세 없음_";
  const rows = quotes.map((q) => {
    const sign = q.changePct > 0 ? "+" : "";
    const sign5 = q.change5dPct !== undefined && q.change5dPct > 0 ? "+" : "";
    const asOf = new Date(q.asOf).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", hour12: false });
    return `| ${q.group} | ${q.name} (${q.symbol}) | ${q.last.toLocaleString("en-US")} | ${sign}${q.changePct}% | ${
      q.change5dPct !== undefined ? `${sign5}${q.change5dPct}%` : "-"
    } | ${asOf} |`;
  });
  return ["| 구분 | 종목 | 현재/종가 | 전일비 | 5일 | 기준시각(KST) |", "|---|---|---|---|---|---|", ...rows].join("\n");
}

// ---------------------------------------------------------------------------
// 뉴스 (Google News RSS)
// ---------------------------------------------------------------------------

export type NewsItem = {
  title: string;
  source?: string;
  link: string;
  publishedAt: string;
};

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, "&")
    .trim();
}

function pickTag(block: string, tag: string): string {
  const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`));
  return m ? decodeXmlEntities(m[1]) : "";
}

/**
 * Google News RSS 검색. sinceHours 이내 기사만, 최신순 maxItems개.
 */
export async function fetchNews(
  query: string,
  lang: "ko" | "en",
  options: { sinceHours?: number; maxItems?: number; signal?: AbortSignal } = {}
): Promise<NewsItem[]> {
  const sinceHours = options.sinceHours ?? 18;
  const maxItems = options.maxItems ?? 6;
  const locale = lang === "ko" ? "hl=ko&gl=KR&ceid=KR:ko" : "hl=en-US&gl=US&ceid=US:en";
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(`${query} when:1d`)}&${locale}`;
  const res = await fetchWithTimeout(url, options.signal);
  if (!res.ok) throw new Error(`뉴스 "${query}" HTTP ${res.status}`);
  const xml = await res.text();

  const cutoff = Date.now() - sinceHours * 3600 * 1000;
  const items: NewsItem[] = [];
  for (const m of Array.from(xml.matchAll(/<item>([\s\S]*?)<\/item>/g))) {
    const block = m[1];
    const pub = Date.parse(pickTag(block, "pubDate"));
    if (!Number.isFinite(pub) || pub < cutoff) continue;
    const source = pickTag(block, "source");
    let title = pickTag(block, "title");
    // Google News 제목 끝의 " - 언론사" 제거
    if (source && title.endsWith(` - ${source}`)) title = title.slice(0, -(source.length + 3));
    items.push({ title, source: source || undefined, link: pickTag(block, "link"), publishedAt: new Date(pub).toISOString() });
  }
  items.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));

  // 같은 제목 중복 제거
  const seen = new Set<string>();
  return items
    .filter((it) => {
      const key = it.title.replace(/\s+/g, "").slice(0, 40);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, maxItems);
}

export function formatNewsList(items: NewsItem[]): string {
  if (!items.length) return "- (최근 18시간 기사 없음)";
  return items
    .map((it) => {
      const t = new Date(it.publishedAt).toLocaleString("ko-KR", {
        timeZone: "Asia/Seoul",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      });
      return `- [${t}] ${it.title}${it.source ? ` — ${it.source}` : ""}`;
    })
    .join("\n");
}
