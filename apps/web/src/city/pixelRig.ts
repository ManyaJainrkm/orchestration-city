/**
 * The small 2D toolkit the visitor's preview sheet is drawn with (visitorArt.ts); the city
 * itself builds everyone in 3D (characters.ts). Parts are sets of pixels drawn together, laid
 * onto a frame with a dark seam where they overlap what is already there; the frame then
 * gets one dark outline round the whole figure. Using one toolkit keeps outline weight,
 * shading and palette the same for everyone, so the visitor and the passers-by look as if
 * they belong to the same game.
 *
 * Pure: frames are plain RGBA bytes, so they are tested without a browser.
 */
import { SWATCHES } from "./palette.ts";

export type RGB = readonly [number, number, number];

/** A palette colour. The type only accepts swatches, so nothing off palette can be drawn. */
export function swatch(hex: (typeof SWATCHES)[number]): RGB {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** The outline colour, as in the city's references. */
export const INK = swatch("#17132a");

export interface Pt {
  x: number;
  y: number;
}

/** A set of pixels drawn together, then laid onto the frame in one go. */
export class Part {
  readonly px = new Map<number, RGB>();

  constructor(
    readonly w = 32,
    readonly h = 48,
  ) {}

  set(x: number, y: number, c: RGB): void {
    const xi = Math.round(x);
    const yi = Math.round(y);
    if (xi < 0 || xi >= this.w || yi < 0 || yi >= this.h) return;
    this.px.set(yi * this.w + xi, c);
  }

  has(x: number, y: number): boolean {
    return x >= 0 && x < this.w && y >= 0 && y < this.h && this.px.has(y * this.w + x);
  }

  get(x: number, y: number): RGB | undefined {
    if (x < 0 || x >= this.w || y < 0 || y >= this.h) return undefined;
    return this.px.get(y * this.w + x);
  }

  delete(x: number, y: number): void {
    this.px.delete(y * this.w + x);
  }

  row(y: number, x0: number, x1: number, c: RGB): void {
    for (let x = Math.round(x0); x <= Math.round(x1); x++) this.set(x, y, c);
  }

  rect(x: number, y: number, w: number, h: number, c: RGB): void {
    for (let j = 0; j < h; j++) this.row(y + j, x, x + w - 1, c);
  }

  /** A filled ellipse round a centre, radii in pixels. */
  ellipse(cx: number, cy: number, rx: number, ry: number, c: RGB): void {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const dx = (x + 0.5 - cx) / rx;
        const dy = (y + 0.5 - cy) / ry;
        if (dx * dx + dy * dy <= 1) this.set(x, y, c);
      }
  }

  /** A line with a square brush, `w` pixels wide. */
  line(x0: number, y0: number, x1: number, y1: number, c: RGB, w = 1): void {
    let x = Math.round(x0);
    let y = Math.round(y0);
    const xe = Math.round(x1);
    const ye = Math.round(y1);
    const dx = Math.abs(xe - x);
    const dy = -Math.abs(ye - y);
    const sx = x < xe ? 1 : -1;
    const sy = y < ye ? 1 : -1;
    let err = dx + dy;
    const from = -Math.floor((w - 1) / 2);
    for (;;) {
      this.rect(x + from, y + from, w, w, c);
      if (x === xe && y === ye) return;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y += sy;
      }
    }
  }

  /** Recolours the pixels on the part's edges: the simplest shading, light from the left. */
  edges(shade: { left?: RGB; right?: RGB; top?: RGB; bottom?: RGB }): void {
    const out = new Map<number, RGB>();
    for (const k of this.px.keys()) {
      const x = k % this.w;
      const y = (k - x) / this.w;
      let c: RGB | undefined;
      if (shade.bottom && !this.has(x, y + 1)) c = shade.bottom;
      if (shade.right && !this.has(x + 1, y)) c = shade.right;
      if (shade.top && !this.has(x, y - 1)) c = shade.top;
      if (shade.left && !this.has(x - 1, y)) c = shade.left;
      if (c) out.set(k, c);
    }
    for (const [k, c] of out) this.px.set(k, c);
  }

  /** The leftmost and rightmost pixel of a row, if it has any. */
  span(y: number): [number, number] | null {
    let a = this.w;
    let b = -1;
    for (let x = 0; x < this.w; x++)
      if (this.has(x, y)) {
        a = Math.min(a, x);
        b = Math.max(b, x);
      }
    return b < 0 ? null : [a, b];
  }
}

export type Seam = RGB | ((under: RGB) => RGB);
const N4 = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

/** One frame being drawn. */
export class Canvas {
  readonly px: (RGB | null)[];

  constructor(
    readonly w = 32,
    readonly h = 48,
  ) {
    this.px = new Array<RGB | null>(w * h).fill(null);
  }

  get(x: number, y: number): RGB | null {
    if (x < 0 || x >= this.w || y < 0 || y >= this.h) return null;
    return this.px[y * this.w + x] ?? null;
  }

  /**
   * Lays a part on top. With a seam colour, a one pixel line is first drawn where the part
   * meets what is already there, so an arm reads against the coat it overlaps.
   */
  stamp(part: Part, seam?: Seam): void {
    const { w, h } = this;
    if (seam) {
      const ring = new Map<number, RGB>();
      for (const k of part.px.keys()) {
        const x = k % part.w;
        const y = (k - x) / part.w;
        for (const [dx, dy] of N4) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
          const nk = ny * w + nx;
          const under = this.px[nk];
          if (part.has(nx, ny) || !under) continue;
          ring.set(nk, typeof seam === "function" ? seam(under) : seam);
        }
      }
      for (const [k, c] of ring) this.px[k] = c;
    }
    for (const [k, c] of part.px) {
      const x = k % part.w;
      const y = (k - x) / part.w;
      if (x < w && y < h) this.px[y * w + x] = c;
    }
  }

  /** The dark line round the whole figure, as in the city's references. */
  outline(): void {
    const { w, h } = this;
    const edge: number[] = [];
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        if (this.px[y * w + x]) continue;
        for (const [dx, dy] of N4) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx >= 0 && nx < w && ny >= 0 && ny < h && this.px[ny * w + nx]) {
            edge.push(y * w + x);
            break;
          }
        }
      }
    for (const k of edge) this.px[k] = INK;
  }

  mirror(): void {
    const { w, h } = this;
    for (let y = 0; y < h; y++) {
      const row = this.px.slice(y * w, y * w + w).reverse();
      for (let x = 0; x < w; x++) this.px[y * w + x] = row[x] ?? null;
    }
  }

  rgba(): Uint8Array {
    const data = new Uint8Array(this.w * this.h * 4);
    this.px.forEach((c, i) => {
      if (!c) return;
      data.set([c[0], c[1], c[2], 255], i * 4);
    });
    return data;
  }
}

/** Four tones of one material, darkest to brightest. */
export interface Tones {
  dark: RGB;
  base: RGB;
  light: RGB;
  glint: RGB;
}

/**
 * A tail of hair from a root to a tip: thick, then splitting into three chunky locks, the
 * side ones shorter. `spread` fans the locks; the curve lags behind the tip.
 */
export function drawTail(
  cv: Canvas,
  root: Pt,
  tip: Pt,
  spread: number,
  tones: Tones,
  seam: Seam,
  widths: readonly [number, number, number, number] = [3, 4, 5, 4],
): void {
  const part = new Part(cv.w, cv.h);
  const len = Math.max(4, tip.y - root.y);
  const centre = (t: number) => root.x + (tip.x - root.x) * t ** 1.6;
  const locks = [
    { side: -1, end: 0.8, curl: -1 },
    { side: 0, end: 1, curl: 0 },
    { side: 1, end: 0.92, curl: 1 },
  ];
  for (let j = 0; j <= len; j++) {
    const t = j / len;
    const y = root.y + j;
    const cx = centre(t);
    if (t <= 0.6) {
      const w = t < 0.08 ? widths[0] : t < 0.2 ? widths[1] : t < 0.45 ? widths[2] : widths[3];
      const x0 = Math.round(cx - w / 2);
      part.row(y, x0, x0 + w - 1, tones.light);
    } else {
      const u = (t - 0.6) / 0.4;
      for (const lock of locks) {
        if (u > lock.end) continue;
        const w = u > 0.75 ? 1 : 2;
        const off = lock.side * (1.5 + 1.5 * u + spread * u);
        const curl = u > lock.end - 0.2 ? lock.curl : 0;
        const x0 = Math.round(cx + off - w / 2) + curl;
        part.row(y, x0, x0 + w - 1, tones.light);
      }
    }
  }
  part.edges({ left: tones.glint, right: tones.base, bottom: tones.base });
  // A dark parting down the tail, and a glint where the sunset catches it.
  for (let j = 0; j <= len; j++) {
    const t = j / len;
    const cx = Math.round(centre(t));
    if (t > 0.12 && t < 0.58 && part.has(cx + 1, root.y + j))
      part.set(cx + 1, root.y + j, tones.base);
    if (t > 0.2 && t < 0.4 && part.has(cx - 1, root.y + j))
      part.set(cx - 1, root.y + j, tones.glint);
  }
  cv.stamp(part, seam);
}

/** Copies a cell's RGBA bytes into a sheet at a cell position. */
export function blit(
  sheet: Uint8Array,
  sheetW: number,
  cell: Uint8Array,
  cellW: number,
  cellH: number,
  col: number,
  row: number,
): void {
  for (let y = 0; y < cellH; y++)
    sheet.set(
      cell.subarray(y * cellW * 4, (y + 1) * cellW * 4),
      ((row * cellH + y) * sheetW + col * cellW) * 4,
    );
}
