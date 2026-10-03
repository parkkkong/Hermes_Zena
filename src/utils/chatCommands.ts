/**
 * Hermes_Zena 대화 중 즉시 실행되는 직통 제어 커맨드 감지 유틸리티
 */

/**
 * 사용자 발화가 "새 대화" 명령인지 정밀 감지
 * (미디어 제어 Fast-Path와 동일하게 LLM 호출 없이 즉시 SQLite 세션 저장 및 대화 초기화)
 */
export function isNewChatIntent(text: string): boolean {
  if (!text) return false;
  let t = text.trim().toLowerCase();

  // 1. 호칭("제나야", "제나", "야", "zena" 등) 및 문장부호 제거
  t = t.replace(/^(제나야|제나|야|zena)\s*/i, "").replace(/[!?.,~]/g, "").trim();
  if (!t) return false;

  // 2. "새 대화" / "새로운 대화" 관련 명령 (공백 유무 무관)
  // 예: 새대화, 새 대화, 새로운 대화, 새대화 시작, 새 대화 시작해줘, 새 대화 해줘, 새 대화 하자, 새대화 열어줘 등
  if (/^(새\s*대화|새로운\s*대화)(\s*(시작|시작해줘|해줘|하자|열어|열어줘|열기|부탁해|하기))?$/i.test(t)) {
    return true;
  }

  // 3. "새 세션" / "새로운 세션" 관련 명령
  // 예: 새 세션, 새세션, 새로운 세션, 새 세션 시작, 새 세션 열어줘 등
  if (/^(새\s*세션|새로운\s*세션)(\s*(시작|시작해줘|열기|열어|열어줘|해줘|하자))?$/i.test(t)) {
    return true;
  }

  // 4. "대화 초기화", "대화 리셋", "채팅 초기화", "기록 비우기" 등
  if (/^(대화|채팅|기록)\s*(초기화|리셋|비우기|새로고침|지우기|클리어)(\s*(해줘|하기))?$/i.test(t)) {
    return true;
  }

  // 5. 영문 단독 명령
  if (/^(new\s*chat|reset\s*chat|clear\s*chat)$/i.test(t)) {
    return true;
  }

  return false;
}
