import { VRMExpressionPresetName } from "@pixiv/three-vrm";

export type LipSyncWeights = Partial<Record<VRMExpressionPresetName, number>>;

/**
 * 한국어 모음을 추출하여 복합적인 VRM 입 모양 가중치로 변환하는 유틸리티
 */
export class VisualLipSync {
  /**
   * 한글 음절에서 중성(모음)을 추출하여 대응하는 가중치 맵 반환
   */
  public static getVowelWeights(char: string): LipSyncWeights {
    const code = char.charCodeAt(0) - 0xac00;

    if (code < 0 || code > 11172) {
      return { aa: 0.5 }; // 기본 뻐끔거림
    }

    const middleIndex = Math.floor((code % 588) / 28);

    switch (middleIndex) {
      case 0: // ㅏ
      case 2: // ㅑ
      case 1: // ㅐ
      case 3: // ㅒ
        return { aa: 1.0 };
      case 4: // ㅓ
      case 6: // ㅕ
      case 5: // ㅔ
      case 7: // ㅖ
      case 15: // ㅞ (추가)
        return { aa: 0.5, ee: 0.5 };
      case 20: // ㅣ
      case 19: // ㅢ
        return { ih: 1.0 };
      case 13: // ㅜ
      case 17: // ㅠ
      case 18: // ㅡ
      case 14: // ㅝ
      case 16: // ㅟ
        return { ou: 1.0 };
      case 8: // ㅗ
      case 12: // ㅛ
      case 9: // ㅘ
      case 11: // ㅚ
      case 10: // ㅙ (추가)
        return { oh: 1.0, ou: 0.3 };
      default:
        return { aa: 1.0 };
    }
  }
}
