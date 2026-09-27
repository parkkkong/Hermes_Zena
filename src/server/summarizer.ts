import { Message } from "@/features/messages/messages";

// 인사말이나 단순 호출 등 의미 없는 제목 후보 필터링
const GREETING_PATTERNS = [
  /^(hello|hi|hey|안녕|안녕하세요|하이|하이루|넌 누구|누구야|반가워|ㅎㅇ|test|테스트)[\s!~.?]*$/i,
  /^hello\s+zena[\s!~.?]*$/i,
  /^zena[\s!~.?]*$/i,
  /^제나야?[\s!~.?]*$/i,
];

/**
 * 텍스트에서 감정 태그 및 불필요한 줄바꿈 제거
 */
function cleanText(text: string): string {
  return text
    .replace(/\[(neutral|happy|sad|angry|relaxed|surprised|thinking|[a-zA-Z]+)\]/gi, "")
    .replace(/```[\s\S]*?```/g, "[코드 블록]")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * 규칙 기반 휴리스틱 제목 추출기 (LLM 호출 실패 시 또는 인삿말 건너뛰기용 빠른 추출)
 */
export function extractHeuristicTitle(messages: Message[]): string {
  if (!messages || messages.length === 0) return "새로운 대화";

  // 사용자 메시지 중 인사말이 아닌 첫 번째 의미 있는 질문 찾기
  let candidate = "";
  for (const msg of messages) {
    if (msg.role === "user") {
      const cleaned = cleanText(msg.content);
      const isGreeting = GREETING_PATTERNS.some((pattern) => pattern.test(cleaned));
      if (!isGreeting && cleaned.length > 2) {
        candidate = cleaned;
        break;
      }
    }
  }

  // 인사말 외에 질문이 아직 없다면 첫 메시지 사용
  if (!candidate) {
    const firstUser = messages.find((m) => m.role === "user");
    candidate = firstUser ? cleanText(firstUser.content) : "제나와의 대화";
  }

  // 문장 다듬기: 22자 이내로 자르고 말줄임표 처리
  if (candidate.length > 22) {
    return candidate.slice(0, 20) + "...";
  }
  return candidate;
}

/**
 * Hermes Gateway 또는 LM Studio LLM을 활용한 대화 내용 지능형 요약 제목 생성
 */
export async function generateSessionTitle(messages: Message[]): Promise<string> {
  const fallback = extractHeuristicTitle(messages);
  if (!messages || messages.length === 0) return fallback;

  // 대화의 핵심 컨텍스트 3~4개 메시지 요약 청크 생성
  const contextSnippet = messages
    .slice(0, 6)
    .map((m) => `${m.role === "user" ? "사용자" : "제나"}: ${cleanText(m.content).slice(0, 100)}`)
    .join("\n");

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 1200); // 1.2초 초고속 타임아웃

  try {
    const res = await fetch("http://localhost:8643/p/zena/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer zena-local-api-key-2026",
      },
      body: JSON.stringify({
        model: "qwen",
        messages: [
          {
            role: "system",
            content:
              "당신은 대화 주제 요약 전문가입니다. 사용자와 AI의 대화 내용을 바탕으로, 대화 목록에 들어갈 10~20자 이내의 명확하고 간결한 한국어 제목 하나만 작성하세요. 따옴표나 '제목:' 같은 부가 설명 없이 오직 요약 텍스트만 출력하세요.",
          },
          {
            role: "user",
            content: `다음 대화의 핵심 주제를 15자 내외의 한국어 제목으로 작성해줘:\n\n${contextSnippet}`,
          },
        ],
        max_tokens: 30,
        temperature: 0.3,
      }),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (res.ok) {
      const data = await res.json();
      let generated = data.choices?.[0]?.message?.content?.trim() || "";
      // 따옴표 및 불필요한 서두 정제
      generated = generated
        .replace(/^["'`]|["'`]$/g, "")
        .replace(/^(제목|주제)[:\s]+/i, "")
        .replace(/\n.*$/g, "")
        .trim();

      if (generated && generated.length >= 2 && generated.length <= 30) {
        return generated;
      }
    }
  } catch (e) {
    // 타임아웃 또는 게이트웨이 부재 시 fallback 사용
  } finally {
    clearTimeout(timeoutId);
  }

  return fallback;
}
