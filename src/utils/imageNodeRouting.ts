/**
 * /이미지 렌더 노드 선택.
 * - 영상은 항상 5090.
 * - 이미지는 사용자가 노드를 지정하면 그쪽, 아니면 접속 상태로 결정:
 *   3090만 가능 → 바로 3090 / 5090만 가능 → 바로 5090 / 둘 다 가능 → 사용자에게 묻기.
 */

export type ImageNode = "3090" | "5090";

export type ImageNodeStatus = {
  "3090": { available: boolean; ready: boolean; idle: boolean };
  "5090": { available: boolean; comfy: boolean; basalt: boolean; idle: boolean };
};

const NODE_5090_WORDS = /(5090|b컴|비컴|미니맥스|minimax|\bh3\b)/i;
const NODE_3090_WORDS = /(3090(\s*ti)?|로컬|클라인|klein)/i;

/** 프롬프트에 노드 지정이 있으면 꺼내고, 맨 앞 지정어("5090 ...", "3090: ...")는 프롬프트에서 뗀다. */
export function detectExplicitImageNode(prompt: string): { node?: ImageNode; cleanPrompt: string } {
  const trimmed = prompt.trim();
  const lead = trimmed.match(/^(3090\s*ti|3090|5090|로컬|b컴|비컴)\s*[:,\-]?\s*/i);
  if (lead) {
    const word = lead[1].toLowerCase();
    const node: ImageNode = /3090|로컬/.test(word) ? "3090" : "5090";
    return { node, cleanPrompt: trimmed.slice(lead[0].length).trim() };
  }
  if (NODE_5090_WORDS.test(trimmed)) return { node: "5090", cleanPrompt: trimmed };
  if (NODE_3090_WORDS.test(trimmed)) return { node: "3090", cleanPrompt: trimmed };
  return { cleanPrompt: trimmed };
}

/** "둘 다 켜져 있어, 어디로?" 질문에 대한 짧은 답을 해석한다. 해당 없으면 null. */
export function parseNodeChoice(text: string): ImageNode | null {
  const t = text.trim().toLowerCase();
  if (t.length > 20) return null;
  // "1", "1번", "3090", "3090으로 해줘", "로컬로!" 등. "2시간 뒤" 같은 문장은 걸리지 않게 뒤에는 공백/끝만 허용.
  if (/^(1번?|3090(\s*ti)?|로컬|클라인|klein)(으로|로)?([\s!.~].*)?$/.test(t)) return "3090";
  if (/^(2번?|5090|b컴|비컴|미니맥스|minimax|h3)(으로|로)?([\s!.~].*)?$/.test(t)) return "5090";
  return null;
}

export async function fetchImageNodeStatus(): Promise<ImageNodeStatus | null> {
  try {
    const resp = await fetch("/api/generate/nodes");
    if (!resp.ok) return null;
    return (await resp.json()) as ImageNodeStatus;
  } catch {
    return null;
  }
}

/** 지정 노드가 없을 때 접속 상태로 고른다. null이면 둘 다 가능 → 사용자에게 물어야 함. */
export function pickImageNode(status: ImageNodeStatus | null): ImageNode | null {
  if (!status) return "3090"; // 상태 확인 실패 시 같은 PC인 3090으로
  const a = status["3090"].available;
  const b = status["5090"].available;
  if (a && b) return null;
  if (b && !a) return "5090";
  return "3090";
}

/** 미디어 직통 생성용: 한가한 노드를 고른다. null이면 둘 다 한가함 → 묻기. 둘 다 바쁘면 3090 대기열. */
export function pickIdleImageNode(status: ImageNodeStatus | null): ImageNode | null {
  if (!status) return "3090";
  const a = status["3090"].idle;
  const b = status["5090"].idle;
  if (a && b) return null;
  return b && !a ? "5090" : "3090";
}

export const NODE_CHOICE_QUESTION =
  "🖼️ 이미지 노드가 둘 다 켜져 있어. 어디서 그릴까?\n\n" +
  "1. **3090 이미지 스튜디오**: FLUX.2 klein, 약 5~15초, 빠른 시안·캐릭터 편집\n" +
  "2. **5090 미디어 렌더팜**: MiniMax-H3 Image, 2K/4K 고화질\n\n" +
  "`1` / `2` (또는 `3090` / `5090`)로 답해줘.";
