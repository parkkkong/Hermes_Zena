/**
 * SUNO 배치 워크플로의 곡수 규칙과 채팅 명령 해석.
 * 채팅 창(chat.tsx)과 아바타 창(index.tsx), 서버(API)가 함께 쓴다.
 */
export type SunoBatchKind = "songs" | "clinic";

export const SUNO_BATCH_MAX_COUNT = 100;
export const SUNO_CREDITS_PER_SONG = 10;

export const SUNO_BATCH_KINDS: Record<SunoBatchKind, { workflowId: string; label: string; command: string }> = {
  songs: { workflowId: "suno-song-batch", label: "SUNO 다장르 보컬곡", command: "/곡공장" },
  clinic: { workflowId: "suno-clinic-bgm-batch", label: "SUNO 한의원 BGM", command: "/한의원bgm" },
};

export type SunoBatchParams = { count: number; dryRun?: boolean };

/** 1~100 사이 정수만 인정한다. 그 밖에는 null */
export function parseSunoBatchCount(value: unknown): number | null {
  const n = typeof value === "string" && value.trim() ? Number(value) : value;
  return typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= SUNO_BATCH_MAX_COUNT ? n : null;
}

export function askSunoBatchCount(kind: SunoBatchKind): string {
  const { label } = SUNO_BATCH_KINDS[kind];
  return `🎵 **${label}** 몇 곡 만들까? 숫자로 알려줘. (1~${SUNO_BATCH_MAX_COUNT}곡, 1곡에 ${SUNO_CREDITS_PER_SONG}크레딧 · 2클립)\n그만두려면 \`취소\`라고 해줘.`;
}

export type SunoBatchChatAction =
  | { type: "none" }
  | { type: "ask"; kind: SunoBatchKind; message: string }
  | { type: "cancel"; message: string }
  | { type: "launch"; kind: SunoBatchKind; count: number };

/**
 * `/곡공장 5`, `/한의원bgm 8곡` 또는 곡수를 묻고 기다리는 중의 답("5곡")을 해석한다.
 * 곡수가 없거나 범위를 벗어나면 임의로 정하지 않고 다시 묻는다.
 */
export function readSunoBatchChat(text: string, pending: SunoBatchKind | null): SunoBatchChatAction {
  const t = text.trim();
  const command = t.match(/^\/(곡공장|한의원\s*bgm)(?:\s+([\s\S]*))?$/i);
  const kind: SunoBatchKind | null = command ? (command[1] === "곡공장" ? "songs" : "clinic") : pending;
  if (!kind) return { type: "none" };

  const answer = (command ? command[2] || "" : t).trim();
  if (!command && /^(?:취소|그만|안\s*할래)(?:해줘|해|할게|요|!|\.)*$/.test(answer)) {
    return { type: "cancel", message: "🎵 SUNO 배치 실행을 취소했어." };
  }
  const digits = answer.match(/^(\d+)\s*(?:곡|개)?(?:\s*(?:만들어|생성해?|뽑아|돌려|으로|만))?(?:\s*(?:줘|해줘|해))?[.!]?$/);
  if (!digits) {
    // 묻는 중에 다른 이야기를 하면 평소 대화로 넘긴다
    return command ? { type: "ask", kind, message: askSunoBatchCount(kind) } : { type: "none" };
  }
  const count = parseSunoBatchCount(digits[1]);
  return count ? { type: "launch", kind, count } : { type: "ask", kind, message: askSunoBatchCount(kind) };
}

/** 실행 API를 부르고 채팅에 보여줄 문장을 돌려준다. */
export async function requestSunoBatch(
  kind: SunoBatchKind,
  params: SunoBatchParams
): Promise<{ ok: boolean; message: string }> {
  const { workflowId, label } = SUNO_BATCH_KINDS[kind];
  try {
    const res = await fetch(`/api/workflows/${workflowId}/launch`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.success) return { ok: true, message: data.readyMessage };
    return { ok: false, message: `⚠️ **${label} 시작 실패:** ${data.error || `HTTP ${res.status}`}` };
  } catch (err: any) {
    return { ok: false, message: `⚠️ **${label} 시작 실패:** ${err?.message || String(err)}` };
  }
}
