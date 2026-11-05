export const DEFAULT_AVATAR_NAME = "ZENA";

/**
 * 한글 받침(종성) 및 영문/숫자 끝글자 발음 기준 받침 유무 판별
 * @param str 검사할 문자열 (예: 아바타 이름)
 */
export function hasFinalJongseong(str: string): boolean {
  const s = String(str || "").trim();
  if (!s) return false;
  const lastCode = s.charCodeAt(s.length - 1);
  // 한글 완성형 음절 (가 ~ 힣)
  if (lastCode >= 0xac00 && lastCode <= 0xd7a3) {
    return (lastCode - 0xac00) % 28 !== 0;
  }
  // 영문/숫자 끝글자: 발음상 받침(종성)으로 끝나는 경우
  // l, m, n, r / 0(영), 1(일), 3(삼), 6(육), 7(칠), 8(팔)
  const lastChar = s[s.length - 1].toLowerCase();
  return "lmnr013678".includes(lastChar);
}

/**
 * 아바타 텍스트 내 {name} 및 한국어 조사 플레이스홀더 치환
 * @param rawText 원본 텍스트
 * @param avatarName 아바타 이름 (기본값: ZENA)
 */
export function formatAvatarText(
  rawText: string,
  avatarName: string = DEFAULT_AVATAR_NAME
): string {
  if (!rawText) return "";
  const name = String(avatarName || DEFAULT_AVATAR_NAME).trim() || DEFAULT_AVATAR_NAME;
  const batchim = hasFinalJongseong(name);

  return String(rawText)
    .replace(/\{name\}이\(가\)/g, name + (batchim ? "이" : "가"))
    .replace(/\{name\}은\(는\)/g, name + (batchim ? "은" : "는"))
    .replace(/\{name\}이랑\(랑\)/g, name + (batchim ? "이랑" : "랑"))
    .replace(/\{name\}이에요\(예요\)/g, name + (batchim ? "이에요" : "예요"))
    .replace(/\{name\}을\(를\)/g, name + (batchim ? "을" : "를"))
    .replace(/\{name\}과\(와\)/g, name + (batchim ? "과" : "와"))
    .replace(/\{name\}/g, name);
}

/**
 * 표정 태그 매핑 테이블
 */
export const EXPRESSION_TAG_MAP: Record<string, string> = {
  "홍조": "blush",
  "><": "squint",
  "하트": "heart",
  "얄미운": "smug",
  "식은땀": "sweat",
  "어두운": "dark",
  "눈물": "tears",
  blush: "blush",
  squint: "squint",
  heart: "heart",
  smug: "smug",
  sweat: "sweat",
  dark: "dark",
  tears: "tears",
};

/**
 * 대사 앞머리의 [하트, 홍조] 등의 태그를 분리하여 순수 텍스트와 표정 목록으로 분리
 */
export function parseExpressionTags(text: string): {
  cleanText: string;
  expressions: string[];
} {
  if (!text) return { cleanText: "", expressions: [] };
  const trimmed = text.trim();
  const match = trimmed.match(/^\[([^\]]+)\]\s*/);
  if (!match) {
    return { cleanText: trimmed, expressions: [] };
  }

  const rawTags = match[1];
  const cleanText = trimmed.slice(match[0].length).trim();
  const expressions = rawTags
    .split(",")
    .map((t) => t.trim())
    .map((t) => EXPRESSION_TAG_MAP[t] || t)
    .filter(Boolean);

  return { cleanText, expressions };
}
