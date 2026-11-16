import type { NextApiRequest, NextApiResponse } from "next";
import dns from "dns";

// Node.js 18+ undici 연결 시 IPv6 타임아웃 방지
try {
  dns.setDefaultResultOrder("ipv4first");
} catch {}

export interface LiveWeatherInfo {
  temp: number; // 섭씨 온도
  feelsLike: number; // 체감 온도
  humidity: number; // 습도 %
  condition: string; // 한글 날씨 (맑음, 흐림, 비 등)
  rawCondition: string; // 영문 원본
  city: string; // 도시 (서울)
  updatedAt: string;
}

export interface LiveNewsItem {
  title: string;
  link: string;
  category: "tech" | "general";
  pubDate?: string;
}

export interface LiveTopicResponse {
  success: boolean;
  weather: LiveWeatherInfo;
  news: LiveNewsItem[];
  cachedAt: number;
}

// 10분 인메모리 캐시
let memoryCache: {
  data: LiveTopicResponse;
  timestamp: number;
} | null = null;

const CACHE_TTL_MS = 10 * 60 * 1000; // 10분

function mapWeatherDescToKorean(desc: string): string {
  const lower = (desc || "").toLowerCase();
  if (lower.includes("clear") || lower.includes("sunny")) return "맑음";
  if (lower.includes("partly cloudy") || lower.includes("few clouds")) return "구름 조금";
  if (lower.includes("cloudy") || lower.includes("overcast")) return "흐림";
  if (lower.includes("mist") || lower.includes("fog") || lower.includes("haze")) return "안개";
  if (lower.includes("thunder")) return "천둥번개";
  if (lower.includes("snow") || lower.includes("blizzard") || lower.includes("sleet")) return "눈";
  if (lower.includes("drizzle")) return "이슬비";
  if (lower.includes("heavy rain")) return "폭우";
  if (lower.includes("rain") || lower.includes("shower")) return "비";
  return "구름 조금";
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&#x27;/g, "'")
    .replace(/&nbsp;/g, " ")
    .trim();
}

function cleanHeadline(rawTitle: string): string {
  let title = decodeHtmlEntities(rawTitle);
  // 언론사 접미사 제거 (예: " - 한겨레", " - 조선일보", " - KBC광주방송")
  title = title.replace(/\s*-\s*[^-]+$/, "").trim();
  // 양끝 따옴표 정리
  title = title.replace(/^["'“‘](.*)["'”’]$/, "$1").trim();
  return title;
}

async function fetchWeather(): Promise<LiveWeatherInfo> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 4000);

  try {
    const res = await fetch("https://wttr.in/Seoul?format=j1", {
      signal: controller.signal,
      headers: {
        "User-Agent": "curl/7.68.0",
      },
    });
    clearTimeout(timeoutId);

    if (!res.ok) {
      throw new Error(`wttr.in error status: ${res.status}`);
    }

    const data = await res.json();
    const curr = data?.current_condition?.[0] || {};
    const temp = parseInt(curr.temp_C || "15", 10);
    const feelsLike = parseInt(curr.FeelsLikeC || String(temp), 10);
    const humidity = parseInt(curr.humidity || "50", 10);
    const rawDesc = curr.weatherDesc?.[0]?.value || "Clear";
    const condition = mapWeatherDescToKorean(rawDesc);

    return {
      temp,
      feelsLike,
      humidity,
      condition,
      rawCondition: rawDesc,
      city: "서울",
      updatedAt: new Date().toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" }),
    };
  } catch (err) {
    clearTimeout(timeoutId);
    console.warn("[live-topic] Weather fetch failed, using fallback:", err);
    return {
      temp: 14,
      feelsLike: 13,
      humidity: 55,
      condition: "맑음",
      rawCondition: "Clear",
      city: "서울",
      updatedAt: "최근",
    };
  }
}

async function fetchNewsRSS(url: string, category: "tech" | "general"): Promise<LiveNewsItem[]> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 4000);

  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
      },
    });
    clearTimeout(timeoutId);

    if (!res.ok) {
      throw new Error(`RSS status ${res.status}`);
    }

    const xml = await res.text();
    const itemRegex = /<item>[\s\S]*?<title>(?:<!\[CDATA\[)?(.*?)(?:\]\]>)?<\/title>[\s\S]*?(?:<link>(?:<!\[CDATA\[)?(.*?)(?:\]\]>)?<\/link>)?[\s\S]*?<\/item>/g;
    const items: LiveNewsItem[] = [];

    let match: RegExpExecArray | null;
    while ((match = itemRegex.exec(xml)) !== null && items.length < 8) {
      const rawTitle = match[1] || "";
      const rawLink = match[2] || "";
      const cleaned = cleanHeadline(rawTitle);

      if (cleaned && cleaned.length >= 8 && !cleaned.includes("Google 뉴스") && !cleaned.includes("날씨")) {
        items.push({
          title: cleaned,
          link: rawLink,
          category,
        });
      }
    }

    return items;
  } catch (err) {
    clearTimeout(timeoutId);
    console.warn(`[live-topic] News fetch failed for ${category}:`, err);
    return [];
  }
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<LiveTopicResponse>
) {
  const now = Date.now();

  // 캐시가 유효하면 즉시 캐시 반환 (초고속 응답)
  if (memoryCache && now - memoryCache.timestamp < CACHE_TTL_MS) {
    return res.status(200).json(memoryCache.data);
  }

  try {
    const [weather, techNews, generalNews] = await Promise.all([
      fetchWeather(),
      fetchNewsRSS(
        "https://news.google.com/rss/headlines/section/topic/SCITECH?hl=ko&gl=KR&ceid=KR:ko",
        "tech"
      ),
      fetchNewsRSS("https://news.google.com/rss?hl=ko&gl=KR&ceid=KR:ko", "general"),
    ]);

    // 중복 제거 및 선별
    const seen = new Set<string>();
    const news: LiveNewsItem[] = [];

    for (const item of [...techNews, ...generalNews]) {
      if (!seen.has(item.title)) {
        seen.add(item.title);
        news.push(item);
      }
    }

    // 최소 폴백 뉴스 확보
    if (news.length === 0) {
      news.push(
        {
          title: "차세대 AI 에이전트 아키텍처 및 GPU 연산 최적화 동향",
          link: "https://news.google.com",
          category: "tech",
        },
        {
          title: "실시간 초고속 데이터 스트리밍과 웹 프론트엔드 최신 생태계",
          link: "https://news.google.com",
          category: "tech",
        }
      );
    }

    const responseData: LiveTopicResponse = {
      success: true,
      weather,
      news,
      cachedAt: now,
    };

    memoryCache = {
      data: responseData,
      timestamp: now,
    };

    return res.status(200).json(responseData);
  } catch (error) {
    console.error("[live-topic] Error handler:", error);
    // 기존 캐시가 있다면 만료되었더라도 폴백으로 사용
    if (memoryCache) {
      return res.status(200).json(memoryCache.data);
    }

    return res.status(200).json({
      success: false,
      weather: {
        temp: 14,
        feelsLike: 13,
        humidity: 50,
        condition: "맑음",
        rawCondition: "Clear",
        city: "서울",
        updatedAt: "최근",
      },
      news: [
        {
          title: "최신 AI 하드웨어 가속기 및 온디바이스 모델 동향",
          link: "",
          category: "tech",
        },
      ],
      cachedAt: now,
    });
  }
}

