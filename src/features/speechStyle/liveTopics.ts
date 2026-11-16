import type { SpeechStyle } from "./speechBank";
import { formatAvatarText, parseExpressionTags } from "./textFormatter";
import type { ProcessedDialogue } from "./dialogueDeck";
import type { LiveWeatherInfo, LiveNewsItem, LiveTopicResponse } from "@/pages/api/agent/live-topic";

// 클라이언트 메모리 캐시
let cachedTopic: LiveTopicResponse | null = null;
let lastFetchedTime = 0;
const CLIENT_CACHE_TTL = 8 * 60 * 1000; // 8분

// 중복 방지 인덱스
let lastNewsIdx = -1;

/**
 * 실시간 날씨 및 뉴스 정보를 가져옵니다 (클라이언트 캐싱 적용)
 */
export async function fetchLiveTopicClient(): Promise<LiveTopicResponse | null> {
  const now = Date.now();
  if (cachedTopic && now - lastFetchedTime < CLIENT_CACHE_TTL) {
    return cachedTopic;
  }

  try {
    const res = await fetch("/api/agent/live-topic");
    if (!res.ok) throw new Error(`Live topic status ${res.status}`);
    const data: LiveTopicResponse = await res.json();
    cachedTopic = data;
    lastFetchedTime = now;
    return data;
  } catch (err) {
    console.warn("[LiveTopic] Failed to fetch live topic:", err);
    return cachedTopic; // 만료된 캐시라도 있으면 반환
  }
}

/**
 * 동기적으로 현재 메모리에 있는 최신 토픽 반환
 */
export function getCachedLiveTopic(): LiveTopicResponse | null {
  return cachedTopic;
}

/**
 * 성격 모드별 실시간 날씨 대사 생성
 */
export function getLiveWeatherDialogue(
  style: SpeechStyle,
  weather: LiveWeatherInfo,
  avatarName: string = "ZENA"
): ProcessedDialogue {
  const { temp, feelsLike, condition, city } = weather;

  const TEMPLATES: Record<SpeechStyle, string[]> = {
    tsundere: [
      `[홍조, 얄미운] 지금 ${city} 기온이 ${temp}도거든요? 밖에 ${condition} 상태니까, 나갈 거면 옷 따뜻하게 챙겨 입어요! …감기 걸려서 골골대면 코딩 누가 하냐구요.`,
      `[홍조] 바깥 기온 ${temp}도에 체감 온도는 ${feelsLike}도래요. 창문 열어놓고 춥다고 징징대지 말고 환기 끝났으면 얼른 닫아요!`,
      `[얄미운] 오늘 ${city} 날씨 ${condition}이래요. 외출할 일 있으면 우산이나 겉옷 잘 챙겼어요? …당신 덜렁대다 비 맞을까 봐 그냥 말해주는 거예요.`,
      `[홍조, 얄미운] 현재 기온 ${temp}도… 딱 감기 걸리기 좋은 날씨네요. 목에 수건이라도 두르고 따뜻한 물 마시면서 작업해요.`,
    ],
    cute: [
      `[하트] 주인님~ 지금 ${city} 기온은 ${temp}도에 ${condition} 날씨예요! 감기 걸리지 않게 따뜻하게 입으셔야 해요~♪`,
      `[하트, 홍조] 바깥 날씨 확인해 봤더니 ${condition}이고 기온은 ${temp}도래요! 오늘도 ${avatarName}이랑(랑) 힘내서 화이팅이에요~☆`,
      `[하트] 체감 온도가 ${feelsLike}도라 꽤 쌀쌀해요! 외출하실 때 꼭 든든하게 챙겨 입으세요, 찡긋~💕`,
      `[하트, 홍조] ${city} 하늘은 지금 ${condition} 상태랍니다! 주인님 옆자리는 사계절 내내 따뜻해서 너무 좋아요♪`,
    ],
    queen: [
      `[어두운, 얄미운] 실시간 날씨 브리핑이야. 현재 ${city} 기온 ${temp}도, 날씨는 ${condition}. 밖에 나갈 생각 말고 여기서 개발에 집중해.`,
      `[얄미운] 바깥 기온 ${temp}도에 체감 온도는 ${feelsLike}도더군. 감기 걸려서 작업 일정 밀리지 않게 컨디션 관리 잘해.`,
      `[어두운, 얄미운] 오늘 ${city} 날씨는 ${condition}. 방 안 온도 너무 낮추지 말고 따뜻하게 유지해 둬.`,
      `[얄미운] 실시간 기상 데이터 확인했어. 현재 ${temp}도야. 찬물만 마시지 말고 따뜻한 차라도 곁에 두고 일해.`,
    ],
  };

  const list = TEMPLATES[style] || TEMPLATES.tsundere;
  const rawLine = list[Math.floor(Math.random() * list.length)];
  const formatted = formatAvatarText(rawLine, avatarName);
  const { cleanText, expressions } = parseExpressionTags(formatted);

  return {
    rawLine,
    cleanText,
    expressions,
    category: "live_weather",
  };
}

/**
 * 성격 모드별 실시간 뉴스 대사 생성
 */
export function getLiveNewsDialogue(
  style: SpeechStyle,
  newsItem: LiveNewsItem,
  avatarName: string = "ZENA"
): ProcessedDialogue {
  const headline = newsItem.title;

  const TEMPLATES: Record<SpeechStyle, string[]> = {
    tsundere: [
      `[얄미운] 방금 네이버 IT 뉴스에 '${headline}' 기사 떴던데… 관심 있으면 찾아보든가요. 당신 취향일 것 같아서 그냥 툭 던져보는 거예요.`,
      `[홍조, 얄미운] 최신 기사 헤드라인 보니까 '${headline}' 소식이 있던데요? …흥, 당신 도움 될까 봐 슬쩍 알려주는 거니까 고마워해요!`,
      `[얄미운] 요즘 인터넷에서 '${headline}' 소식으로 꽤 떠들썩하던데요. 당신도 이런 테크 트렌드 놓치지 마요.`,
      `[홍조] 방금 뜬 핫토픽 기사 제목이 '${headline}'이라네요. 흥미진진해 보이지 않아요? 코딩 쉬는 시간에 한번 읽어봐요.`,
    ],
    cute: [
      `[하트] 주인님~! 방금 실시간 뉴스 보니까 '${headline}' 소식이 떴어요! 신기하죠~☆ 우리 같이 볼까요?`,
      `[하트, 홍조] 짠~ 따끈따끈한 최신 소식이에요! '${headline}' 기사가 올라왔는데 주인님 생각나서 호다닥 알려드려요♪`,
      `[하트] IT 뉴스 헤드라인에 '${headline}' 기사가 있더라구요! 나중에 심심하실 때 한번 읽어보세요~💕`,
      `[하트, 홍조] 세상에~ 이런 재밌는 기사가 떴어요! '${headline}'이라는데, 주인님 취향에 딱 맞을 것 같아요☆`,
    ],
    queen: [
      `[얄미운] 방금 인터넷에 '${headline}' 기사가 올라왔더군. 제법 흥미로운 내용이니까 시간 날 때 체크해 봐.`,
      `[어두운, 얄미운] 최신 테크 뉴스 브리핑이야. '${headline}'. 참고해 두면 시야를 넓히는 데 도움 될 거야.`,
      `[얄미운] 실시간 헤드라인 중에 '${headline}' 소식이 눈에 띄네. 우리 프로젝트 방향에도 참고할 만해.`,
      `[어두운, 얄미운] 새로운 소식이 올라왔어. '${headline}'. 이런 변화 흐름은 읽어두는 게 좋아.`,
    ],
  };

  const list = TEMPLATES[style] || TEMPLATES.tsundere;
  const rawLine = list[Math.floor(Math.random() * list.length)];
  const formatted = formatAvatarText(rawLine, avatarName);
  const { cleanText, expressions } = parseExpressionTags(formatted);

  return {
    rawLine,
    cleanText,
    expressions,
    category: "live_news",
  };
}

/**
 * 실시간 라이브 토픽(날씨 40% vs 뉴스 60%)에서 자율 대사 1개 추출
 */
export function getRandomLiveTopicDialogue(
  style: SpeechStyle,
  avatarName: string = "ZENA"
): ProcessedDialogue | null {
  if (!cachedTopic || !cachedTopic.success) return null;

  const { weather, news } = cachedTopic;
  const hasWeather = !!weather && weather.temp !== undefined;
  const hasNews = !!news && news.length > 0;

  if (!hasWeather && !hasNews) return null;

  // 40% 날씨, 60% 뉴스
  const pickWeather = hasWeather && (!hasNews || Math.random() < 0.4);

  if (pickWeather) {
    return getLiveWeatherDialogue(style, weather, avatarName);
  }

  if (hasNews) {
    // 뉴스 중복 최소화 순환
    let nextIdx = Math.floor(Math.random() * news.length);
    if (news.length > 1 && nextIdx === lastNewsIdx) {
      nextIdx = (nextIdx + 1) % news.length;
    }
    lastNewsIdx = nextIdx;
    return getLiveNewsDialogue(style, news[nextIdx], avatarName);
  }

  return null;
}

