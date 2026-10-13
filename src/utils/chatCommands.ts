/**
 * Hermes_Zena 대화 중 즉시 실행되는 직통 제어 커맨드 감지 유틸리티
 * LLM 호출이나 불필요한 토큰 소비 없이 즉시 OS/시스템 액션을 실행하는 Fast-Path 커맨드 그룹
 */

export type FastPathCommandType = "new_chat" | "monitor_off" | null;

/**
 * 텍스트 전처리: 호칭("제나야", "제나", "야", "zena" 등) 및 문장부호 제거
 */
function cleanCommandText(text: string): string {
  if (!text) return "";
  let t = text.trim().toLowerCase();
  t = t.replace(/^(제나야|제나|야|zena)\s*/i, "").replace(/[!?.,~]/g, "").trim();
  return t;
}

/**
 * 사용자 발화가 "새 대화" 명령인지 정밀 감지
 * (미디어 제어 Fast-Path와 동일하게 LLM 호출 없이 즉시 SQLite 세션 저장 및 대화 초기화)
 */
export function isNewChatIntent(text: string): boolean {
  const t = cleanCommandText(text);
  if (!t) return false;

  // 1. "새 대화" / "새로운 대화" 관련 명령 (공백 유무 무관)
  // 예: 새대화, 새 대화, 새로운 대화, 새대화 시작, 새 대화 시작해줘, 새 대화 해줘, 새 대화 하자, 새대화 열어줘 등
  if (/^(새\s*대화|새로운\s*대화)(\s*(시작|시작해줘|해줘|하자|열어|열어줘|열기|부탁해|하기))?$/i.test(t)) {
    return true;
  }

  // 2. "새 세션" / "새로운 세션" 관련 명령
  // 예: 새 세션, 새세션, 새로운 세션, 새 세션 시작, 새 세션 열어줘 등
  if (/^(새\s*세션|새로운\s*세션)(\s*(시작|시작해줘|열기|열어|열어줘|해줘|하자))?$/i.test(t)) {
    return true;
  }

  // 3. "대화 초기화", "대화 리셋", "채팅 초기화", "기록 비우기" 등
  if (/^(대화|채팅|기록)\s*(초기화|리셋|비우기|새로고침|지우기|클리어)(\s*(해줘|하기))?$/i.test(t)) {
    return true;
  }

  // 4. 영문 단독 명령
  if (/^(new\s*chat|reset\s*chat|clear\s*chat)$/i.test(t)) {
    return true;
  }

  return false;
}

/**
 * 사용자 발화가 "모니터 끄기" 명령인지 정밀 감지
 * (시스템 슬립이 아닌 모니터/화면 전원만 즉시 차단)
 * 예: "모니터꺼", "모니터 꺼", "모니터 꺼줘", "화면 꺼", "화면꺼", "디스플레이 꺼", "화면 끄기", "모니터 절전" 등
 */
export function isMonitorOffIntent(text: string): boolean {
  const t = cleanCommandText(text);
  if (!t) return false;

  // 1. 한국어: (모니터|화면|디스플레이) + (꺼|끄기|절전|오프|종료|차단)
  // 예: 모니터꺼, 모니터 꺼, 모니터 꺼줘, 모니터 꺼줄래, 모니터 끄기, 화면꺼, 화면 꺼줘, 디스플레이 꺼, 화면 절전 등
  if (/^(모니터|화면|디스플레이)\s*(꺼|끄기|꺼줘|꺼줄래|꺼라|절전|오프|차단|다운)(\s*(해줘|해|부탁해|하기|모드))?$/i.test(t)) {
    return true;
  }

  // 2. 앞뒤 어순 반대 ("꺼 모니터", "꺼줘 화면" 등 일상 구어 변형)
  if (/^(꺼|꺼줘|끄기)\s*(모니터|화면|디스플레이)$/i.test(t)) {
    return true;
  }

  // 3. 영문 명령: monitor off, screen off, display off, turn off monitor/screen/display
  if (/^(monitor\s*off|screen\s*off|display\s*off|turn\s*off\s*(monitor|screen|display))$/i.test(t)) {
    return true;
  }

  return false;
}

/**
 * 직통 제어 커맨드 그룹 통합 감지기
 * - "new_chat": 새 세션 시작 및 대화 초기화
 * - "monitor_off": 모니터/화면만 끄기
 * - null: 일반 대화 또는 LLM 처리 대상
 */
export function detectFastPathCommand(text: string): FastPathCommandType {
  if (isNewChatIntent(text)) return "new_chat";
  if (isMonitorOffIntent(text)) return "monitor_off";
  return null;
}
