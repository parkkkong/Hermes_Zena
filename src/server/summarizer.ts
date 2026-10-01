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
 * 대화 내용 지능형 요약 제목 생성
 * (주의: 세션 저장 시 LM Studio 모델을 멋대로 변경하지 않도록 LLM 강제 호출 대신 빠른 규칙 기반 추출 사용)
 */
export async function generateSessionTitle(messages: Message[]): Promise<string> {
  // 규칙 기반 휴리스틱 추출기를 사용하여 VRAM 모델 변경 없이 즉시 안전하게 제목 생성
  return extractHeuristicTitle(messages);
}
