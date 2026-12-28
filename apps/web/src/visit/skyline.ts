/**
 * The picture shown while a visitor's city is built: a Paris street at sunset where every
 * repo is a hall going up. A hall is scaffolding while its repo waits, rises as its files are
 * read, and lights its windows when it is ready. Drawn pixel by pixel in palette colours as
 * plain bytes, like the gallery's posters, so it is tested without a browser.
 */
import type { SWATCHES } from "../city/palette.ts";
import { hexToRgb } from "../city/palette.ts";
import type { Step } from "./build.ts";

type Swatch = (typeof SWATCHES)[number];

export const SKYLINE = { width: 320, height: 132 } as const;

const SKY: readonly Swatch[] = [
  "#4d3d9c",
  "#7445a8",
  "#ab5fe0",
  "#c4729a",
  "#ee828a",
  "#f79a7a",
  "#fcc8a3",
  "#fce3ba",
];
const STREET = 110;
const WALLS: readonly (readonly [wall: Swatch, shade: Swatch])[] = [
  ["#fce3ba", "#e3a775"],
  ["#fcc8a3", "#d7a096"],
  ["#f2b6bd", "#c4729a"],
  ["#fce7b2", "#e3a775"],
];
const noise = (k: number) => Math.abs(Math.sin(k * 12.9898) * 43758.5453) % 1;

/** How much of a hall stands: from 0 to 1. */
export function built(step: Step): number {
  switch (step.state) {
    case "waiting":
      return 0;
    case "asking":
      return 0.12;
    case "reading":
      return 0.2 + 0.7 * (step.of > 0 ? step.done / step.of : 0);
    case "hall":
      return 1;
    case "room":
    case "missed":
      return 0;
  }
}

/** `shown` is how far each hall has risen so far, so growth can be eased between frames. */
export function drawSkyline(steps: readonly Step[], shown: readonly number[]): Uint8ClampedArray {
  const { width, height } = SKYLINE;
  const data = new Uint8ClampedArray(width * height * 4);
  const dot = (x: number, y: number, c: Swatch) => {
    const [px, py] = [Math.floor(x), Math.floor(y)];
    if (px < 0 || py < 0 || px >= width || py >= height) return;
    const [r, g, b] = hexToRgb(c);
    data.set([r * 255, g * 255, b * 255, 255], (py * width + px) * 4);
  };
  const box = (x: number, y: number, w: number, h: number, c: Swatch) => {
    for (let j = Math.floor(y); j < Math.floor(y + h); j++)
      for (let i = Math.floor(x); i < Math.floor(x + w); i++) dot(i, j, c);
  };

  // The sky in bands, their edges broken up, and the sun low behind the roofs.
  for (let y = 0; y < STREET; y++)
    for (let x = 0; x < width; x++) {
      const t = (y / STREET) * SKY.length;
      const near = t % 1 > 0.66 && (x + y) % 2 === 0 ? 1 : 0;
      dot(x, y, SKY[Math.min(SKY.length - 1, Math.floor(t) + near)] ?? "#fce3ba");
    }
  const sun = { x: width * 0.5, y: STREET - 34 };
  for (const [r, c] of [
    [19, "#fcddaa"],
    [15, "#fff1b8"],
    [11, "#fffffe"],
  ] as const)
    for (let y = -r; y <= r; y++)
      for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r) dot(sun.x + x, sun.y + y, c);
  for (const [x, y, w] of [
    [24, 22, 40],
    [92, 12, 28],
    [206, 18, 46],
    [270, 34, 30],
  ] as const) {
    box(x, y, w, 2, "#f8a3d8");
    box(x + 6, y - 2, w * 0.6, 2, "#fabbd1");
  }

  // Far roofs along the whole street, already standing: the city the halls join.
  for (let x = -6, k = 1; x < width; k++) {
    const w = 12 + Math.floor(noise(k) * 12);
    const h = 16 + Math.floor(noise(k + 30) * 15);
    box(x, STREET - h, w, h, "#876e91");
    for (let r = 0; r < 5; r++) box(x + r / 2, STREET - h - r, w - r, 1, "#665a76");
    box(x + 3, STREET - h - 8, 2, 4, "#665a76");
    for (let y = STREET - h + 4; y < STREET - 4; y += 7)
      for (let i = x + 2; i < x + w - 2; i += 4)
        if (noise(i * 3.1 + y * 7.7) > 0.6) box(i, y, 1, 2, "#fcc8a3");
    x += w;
  }

  // The halls, one to a repo, sharing the street.
  const n = Math.max(steps.length, 1);
  const lot = Math.min(42, Math.floor((width - 12) / n));
  const left = Math.floor((width - lot * n) / 2);
  steps.forEach((step, i) => {
    const up = Math.max(0, Math.min(1, shown[i] ?? 0));
    const [wall, shade] = WALLS[i % WALLS.length] ?? ["#fce3ba", "#e3a775"];
    const w = lot - 5;
    const x = left + i * lot + 2;
    const full = 44 + Math.floor(noise(i + 7) * 14);
    const missing = step.state === "room" || step.state === "missed";
    const h = Math.round(full * up);
    const top = STREET - h;
    box(x, top, w, h, wall);
    box(x + w - 3, top, 3, h, shade);
    for (let y = STREET - 12; y > top + 3; y -= 9)
      for (let k = x + 3; k < x + w - 5; k += 6) {
        const lit = step.state === "hall" && noise(k * 1.7 + y * 3.3) > 0.25;
        box(k, y, 3, 5, lit ? "#ffe08a" : "#665a76");
        box(k, y + 5, 3, 1, shade);
      }
    if (up >= 1) {
      // A mansard roof, a dome and the doors: the hall is open.
      for (let r = 0; r < 7; r++) box(x + r * 0.6, top - r, w - r * 1.2, 1, "#505487");
      const mid = x + w / 2;
      for (let y = 0; y < 8; y++) {
        const half = Math.sqrt(1 - (y / 8) ** 2) * Math.min(8, w * 0.28);
        box(mid - half, top - 7 - y, half * 2, 1, "#7aa0c8");
      }
      box(mid, top - 19, 1, 5, "#e69b41");
      box(mid - 3, STREET - 9, 6, 9, "#ae3b41");
      box(mid - 2, STREET - 8, 4, 8, "#ffe08a");
    } else if (!missing) {
      // Scaffolding up to the full height, and a crane line over the working floor.
      for (let k = x; k <= x + w; k += Math.max(6, Math.floor(w / 4)))
        box(k, STREET - full, 1, full - h, "#934e30");
      for (let y = STREET - full; y < top; y += 9) box(x, y, w + 1, 1, "#ca6f2f");
      if (step.state === "reading") box(x, top - 1, w, 1, "#ffe08a");
    } else {
      // A small house instead: the repo is a room in the Conservatoire.
      box(x + 3, STREET - 14, w - 6, 14, "#c4729a");
      for (let r = 0; r < 4; r++) box(x + 3 + r, STREET - 15 - r, w - 6 - r * 2, 1, "#4d3d9c");
      box(x + w / 2 - 2, STREET - 8, 4, 8, "#43234a");
    }
  });

  // The street, a kerb, and the last light on it.
  box(0, STREET, width, height - STREET, "#5e5379");
  box(0, STREET, width, 2, "#d2b0d4");
  for (let y = STREET + 5; y < height; y += 4)
    for (let x = (y * 7) % 16; x < width; x += 16)
      box(x, y, 7, 1, Math.abs(x - sun.x) < 46 - (y - STREET) ? "#e1798d" : "#665a76");
  return data;
}
