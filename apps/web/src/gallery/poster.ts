/**
 * Painted posters for the projects without a public site, in the manner of a Paris theatre
 * poster: a small scene over a title panel. The scene is decoration and says nothing about
 * the project; the words are its real name and what it is. Drawn pixel by pixel in palette
 * colours as plain bytes, so it is the same everywhere and tested without a browser.
 */
import { plateLines, stamp, textWidth } from "../city/lettering.ts";
import type { Board } from "../city/lettering.ts";
import { hexToRgb, type SWATCHES } from "../city/palette.ts";

type Swatch = (typeof SWATCHES)[number];

/** What a scene is painted with: `w` by `h` pixels, 0, 0 at the top left. */
interface Brush {
  w: number;
  h: number;
  dot: (x: number, y: number, c: Swatch) => void;
  box: (x: number, y: number, w: number, h: number, c: Swatch) => void;
  disc: (x: number, y: number, r: number, c: Swatch) => void;
  /** Bands from the top down, their edges broken up by a checkerboard. */
  fade: (y0: number, y1: number, colours: readonly Swatch[]) => void;
}

const noise = (k: number) => Math.abs(Math.sin(k * 12.9898) * 43758.5453) % 1;

const SUNSET: readonly Swatch[] = [
  "#4d3d9c",
  "#7445a8",
  "#c4729a",
  "#ee828a",
  "#f79a7a",
  "#fcc8a3",
  "#fce3ba",
];

/** Mansard roofs along a line, with chimneys and lit windows. */
function roofs(b: Brush, base: number, wall: Swatch, roof: Swatch, lights: Swatch, seed: number) {
  for (let x = -4, k = seed; x < b.w; k++) {
    const w = 13 + Math.floor(noise(k) * 9);
    const h = 12 + Math.floor(noise(k + 40) * 14);
    b.box(x, base - h, w, h, wall);
    for (let r = 0; r < 6; r++) b.box(x + Math.floor(r / 2), base - h - r, w - r, 1, roof);
    b.box(x + 3, base - h - 9, 2, 5, roof);
    for (let wy = base - h + 3; wy < base - 4; wy += 6)
      for (let wx = x + 2; wx < x + w - 2; wx += 4)
        if (noise(wx * 3.1 + wy * 7.7 + k) > 0.45) b.box(wx, wy, 2, 3, lights);
    x += w;
  }
}

type Scene = (b: Brush) => void;

/** The sun going down behind the rooftops. */
const rooftops: Scene = (b) => {
  b.fade(0, b.h, SUNSET);
  const y = b.h * 0.56;
  b.disc(b.w * 0.62, y, 15, "#fce5a6");
  b.disc(b.w * 0.62, y, 12, "#fffffe");
  for (const [x, cy, w] of [
    [0.12, 0.2, 26],
    [0.55, 0.13, 34],
    [0.3, 0.34, 20],
  ] as const) {
    b.box(b.w * x, b.h * cy, w, 2, "#f8a3d8");
    b.box(b.w * x + 4, b.h * cy - 2, w * 0.6, 2, "#fabbd1");
  }
  roofs(b, b.h - 12, "#876e91", "#665a76", "#fce3ba", 3);
  roofs(b, b.h, "#43234a", "#2d3c75", "#f5b669", 17);
};

/** A stone bridge over the river, the sun's path on the water. */
const bridge: Scene = (b) => {
  const water = Math.floor(b.h * 0.62);
  b.fade(0, water, ["#345198", "#6b69c8", "#ab5fe0", "#ee85df", "#f8a3d8", "#fcddaa"]);
  b.disc(b.w * 0.5, water - 3, 13, "#ffe08a");
  roofs(b, water, "#876e91", "#505487", "#fce3ba", 29);
  b.fade(water, b.h, ["#fcc8a3", "#c4729a", "#6b69c8", "#345198", "#1e234a"]);
  for (let y = water + 2; y < b.h; y += 3) {
    const w = 18 - (y - water) * 0.25 + noise(y) * 8;
    b.box(b.w * 0.5 - w / 2 + (noise(y + 5) - 0.5) * 6, y, w, 1, "#fff1b8");
  }
  const deck = water - 6;
  b.box(0, deck, b.w, 5, "#d7a096");
  b.box(0, deck - 3, b.w, 2, "#fce3ba");
  const span = b.w / 3;
  for (let x = 0; x < b.w; x++) {
    const u = ((x % span) / span) * 2 - 1;
    const under = Math.floor(20 * (1 - Math.sqrt(Math.max(0, 1 - (u * 1.12) ** 2))));
    b.box(x, deck + 5, 1, under, "#b9767f");
  }
  for (let k = 0; k <= 3; k++) {
    const x = Math.round(k * span) - 1;
    b.box(x, deck - 13, 2, 11, "#39302d");
    b.disc(x + 1, deck - 14, 2.4, "#fff1b8");
  }
};

/** A stage with its curtains drawn back and a violin in the light. */
const stage: Scene = (b) => {
  b.box(0, 0, b.w, b.h, "#1e234a");
  const floor = Math.floor(b.h * 0.8);
  // The beam, then its pool on the boards.
  for (let y = 0; y < floor + 5; y++) {
    const w = 8 + (y / floor) * b.w * 0.42;
    b.box(b.w / 2 - w / 2, y, w, 1, y % 2 ? "#2f3271" : "#5e5379");
  }
  b.box(0, floor, b.w, b.h - floor, "#6e3c2f");
  for (let k = 0; k < 6; k++) b.box(0, floor + k * 5, b.w, 1, "#572626");
  for (let y = -5; y <= 5; y++) {
    const w = Math.sqrt(1 - (y / 6) ** 2) * b.w * 0.5;
    b.box(b.w / 2 - w / 2, floor + 9 + y, w, 1, "#e3a775");
  }
  const x = Math.round(b.w / 2);
  const y = floor - 13;
  b.box(x - 1, y - 40, 3, 34, "#331b27");
  b.box(x - 3, y - 43, 7, 4, "#6e3c2f");
  for (const [dy, r, c] of [
    [-6, 8, "#934e30"],
    [7, 11, "#934e30"],
    [-6, 6, "#ca6f2f"],
    [7, 9, "#ca6f2f"],
  ] as const)
    b.disc(x, y + dy, r, c);
  b.disc(x - 10, y, 3.4, "#5e5379");
  b.disc(x + 10, y, 3.4, "#5e5379");
  b.box(x - 1, y - 6, 3, 21, "#331b27");
  b.box(x - 5, y + 2, 1, 6, "#331b27");
  b.box(x + 5, y + 2, 1, 6, "#331b27");
  b.box(x, y - 40, 1, 54, "#fce3ba");
  for (let k = 0; k < b.w * 0.27; k++) {
    // Each side of the curtain narrows to where it is tied, then falls straight.
    for (let v = 0; v < floor + 4; v++) {
      const u = v / floor;
      const reach = b.w * (0.27 - 0.17 * Math.min(1, u * 1.5) ** 2);
      if (k > reach) continue;
      const fold = Math.sin((k / Math.max(reach, 1)) * 15);
      const c: Swatch = fold > 0.35 ? "#c84a6e" : fold < -0.5 ? "#84233b" : "#ae3b41";
      b.dot(k, v, c);
      b.dot(b.w - 1 - k, v, c);
    }
  }
  for (let k = 0; k < b.w; k++) {
    const d = 9 + 5 * Math.abs(Math.sin((k / b.w) * Math.PI * 4));
    b.box(k, 0, 1, d, k % 5 < 2 ? "#84233b" : "#ae3b41");
    b.box(k, d, 1, 2, "#e69b41");
  }
};

/** A lamp and a cherry tree in flower, petals falling. */
const cherry: Scene = (b) => {
  b.fade(0, b.h, ["#2f3271", "#4d3d9c", "#7445a8", "#c863de", "#ee85df", "#fabbd1"]);
  roofs(b, b.h - 9, "#4d3d9c", "#345198", "#ffe08a", 51);
  b.box(0, b.h - 9, b.w, 9, "#43234a");
  const x = Math.round(b.w * 0.66);
  for (let y = 0; y < b.h * 0.6; y++)
    b.box(x + Math.sin(y * 0.09) * 3, b.h - 9 - y, 4 - y * 0.03, 1, "#331b27");
  for (let k = 0; k < 40; k++) {
    const a = noise(k) * 6.28;
    const r = Math.sqrt(noise(k + 9)) * b.h * 0.29;
    const c = (["#973b7f", "#e1798d", "#f2a6c4", "#fabbd1"] as const)[Math.floor(k / 10)];
    if (c) b.disc(x + Math.cos(a) * r * 1.25, b.h * 0.33 + Math.sin(a) * r * 0.8, 6.5 - k * 0.1, c);
  }
  for (let k = 0; k < 26; k++) b.box(noise(k + 70) * b.w, noise(k + 90) * b.h, 2, 1, "#fabbd1");
  const lx = Math.round(b.w * 0.2);
  b.disc(lx + 1, b.h * 0.42, 9, "#c4729a");
  b.disc(lx + 1, b.h * 0.42, 6, "#f5b669");
  b.box(lx, b.h * 0.42, 2, b.h * 0.58 - 9, "#17132a");
  b.box(lx - 3, b.h * 0.42 - 5, 8, 9, "#fff1b8");
  b.box(lx - 4, b.h * 0.42 - 7, 10, 2, "#17132a");
  b.box(lx - 4, b.h * 0.42 + 4, 10, 2, "#17132a");
};

/** The moon over the city at night. */
const moon: Scene = (b) => {
  b.fade(0, b.h, ["#17132a", "#1e234a", "#18275d", "#2d3c75", "#505487", "#876e91"]);
  for (let k = 0; k < 46; k++)
    b.dot(noise(k) * b.w, noise(k + 50) * b.h * 0.6, k % 4 ? "#96a4cf" : "#fffffe");
  const [x, y] = [b.w * 0.32, b.h * 0.3];
  b.disc(x, y, 18, "#2d3c75");
  b.disc(x, y, 14, "#fff1b8");
  b.disc(x - 4, y - 3, 3, "#fce3ba");
  b.disc(x + 5, y + 4, 2.4, "#fce3ba");
  b.disc(x + 3, y - 7, 1.7, "#fce3ba");
  roofs(b, b.h - 10, "#345198", "#2f3271", "#ffe08a", 71);
  roofs(b, b.h, "#1e234a", "#17132a", "#f5b669", 88);
};

/** A striped balloon over the hills. */
const balloon: Scene = (b) => {
  b.fade(0, b.h, ["#7aa0c8", "#96a4cf", "#b3a8d3", "#d2b0d4", "#f2b6bd", "#fcc8a3", "#fce7b2"]);
  for (const [cx, cy, r] of [
    [0.16, 0.24, 7],
    [0.27, 0.22, 9],
    [0.84, 0.44, 8],
    [0.94, 0.42, 10],
  ] as const) {
    b.disc(b.w * cx, b.h * cy, r, "#f5e9ec");
    b.disc(b.w * cx + 6, b.h * cy + 2, r - 2, "#f5e9ec");
  }
  for (let x = 0; x < b.w; x++) {
    const far = 20 + 7 * Math.sin(x * 0.07);
    const near = 11 + 6 * Math.sin(x * 0.05 + 2);
    b.box(x, b.h - far, 1, far, "#876e91");
    b.box(x, b.h - near, 1, near, "#5a7a3a");
    b.box(x, b.h - near, 1, 2, "#8aa84a");
  }
  const [x, y, r] = [Math.round(b.w * 0.55), Math.round(b.h * 0.36), Math.min(b.w, b.h) * 0.24];
  for (let v = -r; v < r * 1.45; v++) {
    const half = v < 0 ? Math.sqrt(r * r - v * v) : r * (1 - (v / (r * 1.45)) ** 1.7 * 0.8);
    for (let u = -half; u <= half; u++) {
      const s = Math.floor((Math.asin(Math.max(-1, Math.min(1, u / half))) / Math.PI + 0.5) * 6);
      b.dot(x + u, y + v, s % 2 ? "#ae3b41" : u > half * 0.5 ? "#f5b669" : "#fce3ba");
    }
  }
  b.box(x - 4, y + r * 1.45, 1, 7, "#39302d");
  b.box(x + 4, y + r * 1.45, 1, 7, "#39302d");
  b.box(x - 4, y + r * 1.45 + 6, 9, 6, "#934e30");
};

const SCENES: readonly Scene[] = [rooftops, stage, moon, bridge, cherry, balloon];

/** The title panel's ground and letters: neighbours never match. */
const PANELS: readonly (readonly [ground: Swatch, ink: Swatch, small: Swatch])[] = [
  ["#fce3ba", "#84233b", "#6e3c2f"],
  ["#2f3271", "#fff1b8", "#f5b669"],
  ["#ae3b41", "#fff1b8", "#fcc8a3"],
  ["#34502e", "#fff1b8", "#f5b669"],
  ["#fce3ba", "#345198", "#5e5379"],
];

/** The `k`th poster, `width` by `height` pixels: a project's name and one small line. */
export function poster(
  k: number,
  name: string,
  line: string,
  width: number,
  height: number,
): Board {
  const data = new Uint8Array(width * height * 4);
  const put = (x: number, y: number, c: Swatch) => {
    const [px, py] = [Math.floor(x), Math.floor(y)];
    if (px < 0 || py < 0 || px >= width || py >= height) return;
    const [r, g, b] = hexToRgb(c);
    data.set(
      [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255), 255],
      (py * width + px) * 4,
    );
  };
  const [ground, ink, small] = PANELS[k % PANELS.length] ?? ["#fce3ba", "#84233b", "#6e3c2f"];
  const rim = 4;
  const lines = plateLines(name, Math.floor((width - rim * 2 - 4) / 6));
  const title = lines.length * 9 + 17;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) put(x, y, ground);

  const [w, h] = [width - rim * 2, height - rim * 2 - title];
  const dot: Brush["dot"] = (x, y, c) => {
    const [px, py] = [Math.floor(x), Math.floor(y)];
    if (px >= 0 && py >= 0 && px < w && py < h) put(rim + px, rim + py, c);
  };
  SCENES[k % SCENES.length]?.({
    w,
    h,
    dot,
    box: (x, y, bw, bh, c) => {
      for (let j = Math.floor(y); j < Math.floor(y + bh); j++)
        for (let i = Math.floor(x); i < Math.floor(x + bw); i++) dot(i, j, c);
    },
    disc: (x, y, r, c) => {
      for (let j = Math.floor(y - r); j <= y + r; j++)
        for (let i = Math.floor(x - r); i <= x + r; i++)
          if ((i + 0.5 - x) ** 2 + (j + 0.5 - y) ** 2 <= r * r) dot(i, j, c);
    },
    fade: (y0, y1, colours) => {
      for (let y = Math.floor(y0); y < y1; y++)
        for (let x = 0; x < w; x++) {
          const t = ((y - y0) / (y1 - y0)) * colours.length;
          const near = t % 1 > 0.66 && (x + y) % 2 === 0 ? 1 : 0;
          const c = colours[Math.min(colours.length - 1, Math.floor(t) + near)];
          if (c) dot(x, y, c);
        }
    },
  });
  // A thin line round the scene, and the words under it.
  for (let x = rim - 1; x <= width - rim; x++)
    for (const y of [rim - 1, height - rim - title]) put(x, y, ink);
  for (let y = rim - 1; y <= height - rim - title; y++)
    for (const x of [rim - 1, width - rim]) put(x, y, ink);
  let y = height - rim - title + 5;
  const centred = (text: string, c: Swatch) => {
    const left = Math.round((width - textWidth(text)) / 2);
    stamp(text, (gx, gy) => put(left + gx, y + gy, c));
  };
  for (const l of lines) {
    centred(l, ink);
    y += 9;
  }
  y += 1;
  centred(line, small);
  return { width, height, data };
}
