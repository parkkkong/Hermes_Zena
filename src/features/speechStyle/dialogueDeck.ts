import type { SpeechStyle } from "./speechBank";
import {
  DIALOGUE_BANKS,
  DEFAULT_SPEECH_STYLE,
} from "./speechBank";
import { formatAvatarText, parseExpressionTags } from "./textFormatter";

/**
 * Fisher-Yates 기반 중복 방지 대사 덱 매니저
 */
export class DialogueDeckManager {
  private _decks: Record<string, number[]> = {};
  private _lastIndices: Record<string, number> = {};

  /**
   * 지정한 스타일과 카테고리에서 직전과 중복되지 않는 대사를 한 장 뽑습니다.
   */
  public draw(style: SpeechStyle, category: string): string | null {
    const bank = DIALOGUE_BANKS[style] || DIALOGUE_BANKS[DEFAULT_SPEECH_STYLE];
    const list = bank[category];
    if (!list || list.length === 0) return null;

    if (list.length === 1) return list[0];

    const deckKey = `${style}:${category}`;
    if (!this._decks[deckKey] || this._decks[deckKey].length === 0) {
      // 덱 재생성 및 Fisher-Yates 셔플
      const order = list.map((_, idx) => idx);
      for (let j = order.length - 1; j > 0; j--) {
        const r = Math.floor(Math.random() * (j + 1));
        [order[j], order[r]] = [order[r], order[j]];
      }
      // 직전 마지막으로 뽑힌 대사와 새 덱의 첫 대사가 같으면 스왑하여 연속 중복 방지
      const lastIdx = this._lastIndices[deckKey];
      if (order.length > 1 && order[order.length - 1] === lastIdx) {
        [order[0], order[order.length - 1]] = [order[order.length - 1], order[0]];
      }
      this._decks[deckKey] = order;
    }

    const chosenIdx = this._decks[deckKey].pop()!;
    this._lastIndices[deckKey] = chosenIdx;
    return list[chosenIdx];
  }

  /**
   * 유휴 대기(Idle) 중 사용할 다양한 스몰톡 대사를 랜덤 카테고리에서 한 줄 추출합니다.
   */
  public drawIdleSmalltalk(style: SpeechStyle): { line: string; category: string } | null {
    // idle_chat 우선, 그 외 대기 관련 대사 카테고리 가중치 추첨 (제로투 댄스 포함)
    const IDLE_CATEGORIES = [
      "idle_chat",
      "idle_chat",
      "idle_look",
      "idle_tilt",
      "idle_stretch",
      "idle_shy",
      "idle_wink",
      "idle_sway",
      "idle_jiggle",
      "idle_zerotwo",
    ];
    const category =
      IDLE_CATEGORIES[Math.floor(Math.random() * IDLE_CATEGORIES.length)];
    const line = this.draw(style, category) || this.draw(style, "idle_chat");
    if (!line) return null;
    return { line, category };
  }
}

// 글로벌 싱글톤 덱 인스턴스
export const globalDialogueDeck = new DialogueDeckManager();

export interface ProcessedDialogue {
  rawLine: string;
  cleanText: string;
  expressions: string[];
  category?: string;
}

/**
 * 모드 전환 대사 추출 및 한국어 조사/태그 정제
 */
export function getModeSwitchDialogue(
  style: SpeechStyle,
  avatarName: string = "ZENA"
): ProcessedDialogue {
  const rawLine =
    globalDialogueDeck.draw(style, "mode_switch") ||
    `[홍조] ${avatarName} 모드로 전환되었습니다!`;
  const formatted = formatAvatarText(rawLine, avatarName);
  const { cleanText, expressions } = parseExpressionTags(formatted);

  return {
    rawLine,
    cleanText,
    expressions,
  };
}

/**
 * 유휴 스몰톡 대사 추출 및 한국어 조사/태그 정제
 */
export function getIdleSmalltalkDialogue(
  style: SpeechStyle,
  avatarName: string = "ZENA",
  preferredCategory?: string
): ProcessedDialogue | null {
  let drawn: { line: string; category: string } | null = null;
  if (preferredCategory) {
    const line = globalDialogueDeck.draw(style, preferredCategory);
    if (line) {
      drawn = { line, category: preferredCategory };
    }
  }
  if (!drawn) {
    drawn = globalDialogueDeck.drawIdleSmalltalk(style);
  }
  if (!drawn) return null;

  const formatted = formatAvatarText(drawn.line, avatarName);
  const { cleanText, expressions } = parseExpressionTags(formatted);

  return {
    rawLine: drawn.line,
    cleanText,
    expressions,
    category: drawn.category,
  };
}

/**
 * 제로투 댄스 전용 대사 추출 및 한국어 조사/태그 정제
 */
export function getZeroTwoDialogue(
  style: SpeechStyle,
  avatarName: string = "ZENA"
): ProcessedDialogue {
  const rawLine =
    globalDialogueDeck.draw(style, "outfit_zerotwo") ||
    globalDialogueDeck.draw(style, "idle_zerotwo") ||
    "[하트] 제로투 댄스 시작할게요~♪";
  const formatted = formatAvatarText(rawLine, avatarName);
  const { cleanText, expressions } = parseExpressionTags(formatted);

  return {
    rawLine,
    cleanText,
    expressions,
  };
}

/**
 * 슬로우 체스트 웨이브 전용 대사 추출 및 한국어 조사/태그 정제
 */
export function getChestWaveDialogue(
  style: SpeechStyle,
  avatarName: string = "ZENA"
): ProcessedDialogue {
  const rawLine =
    globalDialogueDeck.draw(style, "idle_jiggle") ||
    globalDialogueDeck.draw(style, "idle_sway") ||
    "[홍조] 살짝 리듬 타봤는데… 어때요?";
  const formatted = formatAvatarText(rawLine, avatarName);
  const { cleanText, expressions } = parseExpressionTags(formatted);

  return {
    rawLine,
    cleanText,
    expressions,
  };
}
