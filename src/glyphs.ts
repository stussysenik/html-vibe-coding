// glyphs.ts — pre-rendered glyph atlas + blit. Characters are texels.
// The atlas is 95 printable chars x 16 colors, rebuilt only when cell size changes.

export const GLYPH_ROWS = 95; // chars 32..126
export const NUM_COLORS = 16;

// 16-color cyberpunk palette (index 0..15).
export const PALETTE: string[] = [
  '#001018', // 0 near-black
  '#003b4a', // 1 deep teal
  '#006b74', // 2 teal
  '#00a3a3', // 3 cyan
  '#25f5e0', // 4 bright cyan
  '#004d2e', // 5 deep green
  '#00b84a', // 6 green
  '#d8ff3a', // 7 chartreuse
  '#7a2a00', // 8 deep amber
  '#ff7a1a', // 9 orange
  '#ff2a6d', // 10 magenta/pink
  '#ff5ab0', // 11 pink
  '#7a2bff', // 12 violet
  '#c08bff', // 13 lavender
  '#e8e8e8', // 14 white
  '#080808', // 15 black (outline)
];

// Dim a palette index toward its darker neighbor for side faces / fog.
export function dimColor(idx: number): number {
  if (idx >= 4 && idx <= 4) return 3;
  if (idx === 3) return 2;
  if (idx === 2) return 1;
  if (idx === 6) return 5;
  if (idx === 9) return 8;
  if (idx === 10) return 12;
  if (idx === 11) return 10;
  if (idx === 13) return 12;
  if (idx === 14) return 3;
  return idx;
}

export interface Atlas {
  canvas: HTMLCanvasElement;
  cellW: number;
  cellH: number;
  glyphW: number;
  glyphH: number;
  // images[charIndex * NUM_COLORS + colorIndex] = pre-rendered tile (or null for space)
  images: (HTMLCanvasElement | null)[];
}

function makeTile(ch: string, fg: string, cellW: number, cellH: number, font: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = cellW;
  c.height = cellH;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = fg;
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(ch, cellW / 2, cellH / 2 + 1);
  return c;
}

export function buildAtlas(cellW: number, cellH: number): Atlas {
  const font = `${Math.floor(cellH * 0.82)}px monospace`;
  const images: (HTMLCanvasElement | null)[] = [];
  for (let row = 0; row < GLYPH_ROWS; row++) {
    const code = row + 32;
    for (let col = 0; col < NUM_COLORS; col++) {
      if (code <= 32) {
        images.push(null); // space never blitted
      } else {
        images.push(makeTile(String.fromCharCode(code), PALETTE[col], cellW, cellH, font));
      }
    }
  }
  const canvas = document.createElement('canvas');
  canvas.width = cellW;
  canvas.height = cellH;
  return { canvas, cellW, cellH, glyphW: cellW, glyphH: cellH, images };
}

// Blit the framebuffer (chars[], colors[]) using drawImage from the atlas.
export function blit(
  atlas: Atlas,
  ctx: CanvasRenderingContext2D,
  chars: Uint16Array,
  colors: Uint8Array,
  cols: number,
  rows: number
): void {
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  for (let y = 0; y < rows; y++) {
    const off = y * cols;
    for (let x = 0; x < cols; x++) {
      const code = chars[off + x];
      if (code <= 32) continue; // skip space
      const ci = colors[off + x] % NUM_COLORS;
      const row = code - 32;
      if (row < 0 || row >= GLYPH_ROWS) continue;
      const tile = atlas.images[row * NUM_COLORS + ci];
      if (tile) {
        ctx.drawImage(tile, x * atlas.cellW, y * atlas.cellH);
      }
    }
  }
}
