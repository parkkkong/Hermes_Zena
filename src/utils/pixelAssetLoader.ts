// Kenney CC0 픽셀 아트 타일셋 에셋 로더 유틸리티

export type TilesheetKey = "indoor" | "city" | "rpg";

const SHEET_SOURCES: Record<TilesheetKey, string> = {
  indoor: "/assets/pixel/roguelikeIndoor_transparent.png",
  city: "/assets/pixel/roguelikeCity_transparent.png",
  rpg: "/assets/pixel/roguelikeSheet_transparent.png",
};

class PixelAssetManager {
  private sheets: Partial<Record<TilesheetKey, HTMLImageElement>> = {};
  private loaded: Partial<Record<TilesheetKey, boolean>> = {};
  private isClient = typeof window !== "undefined";

  constructor() {
    if (this.isClient) {
      this.preload();
    }
  }

  public preload() {
    if (!this.isClient) return;

    (Object.keys(SHEET_SOURCES) as TilesheetKey[]).forEach((key) => {
      if (!this.sheets[key]) {
        const img = new Image();
        img.src = SHEET_SOURCES[key];
        img.onload = () => {
          this.loaded[key] = true;
        };
        this.sheets[key] = img;
      }
    });
  }

  public isReady(key: TilesheetKey): boolean {
    return Boolean(this.loaded[key] && this.sheets[key]);
  }

  public getImage(key: TilesheetKey): HTMLImageElement | null {
    return this.loaded[key] ? this.sheets[key] || null : null;
  }

  /**
   * 16x16 타일 (1px 마진) 스프라이트 렌더링
   * @param ctx 캔버스 2D 컨텍스트
   * @param sheet 타일셋 종류 ("indoor" | "city" | "rpg")
   * @param col 타일셋 내 컬럼 인덱스 (0-indexed)
   * @param row 타일셋 내 행 인덱스 (0-indexed)
   * @param dx 캔버스 출력 X
   * @param dy 캔버스 출력 Y
   * @param dw 캔버스 출력 너비
   * @param dh 캔버스 출력 높이
   */
  public drawTile(
    ctx: CanvasRenderingContext2D,
    sheet: TilesheetKey,
    col: number,
    row: number,
    dx: number,
    dy: number,
    dw: number,
    dh: number
  ): boolean {
    const img = this.getImage(sheet);
    if (!img) return false;

    const tileSize = 16;
    const margin = 1;
    const sx = col * (tileSize + margin);
    const sy = row * (tileSize + margin);

    ctx.drawImage(img, sx, sy, tileSize, tileSize, dx, dy, dw, dh);
    return true;
  }
}

export const pixelAssetManager = new PixelAssetManager();
