/**
 * Everything written about La Diva in the city: her plaque, the lit case with her last
 * appearance, the posters people put up (docs/la-diva.md). Drawn as plain pixels with the
 * city's painted lettering (lettering.ts). Every date, repo, commit and count comes from the
 * incident record, which comes from GitHub; with nothing on record, they say so. Pure.
 */
import type { Incident } from "@orchestration-city/schema";
import { type Board, boardText, stamp, textWidth } from "../lettering.ts";
import { hexToRgb } from "../palette.ts";

/** A small sheet to letter and draw on, in palette colours. */
class Sheet implements Board {
  readonly data: Uint8Array;
  constructor(
    readonly width: number,
    readonly height: number,
    ground: string,
  ) {
    this.data = new Uint8Array(width * height * 4);
    this.fill(0, 0, width, height, ground);
  }
  dot(x: number, y: number, hex: string) {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    const [r, g, b] = hexToRgb(hex);
    this.data.set([r * 255, g * 255, b * 255, 255].map(Math.round), (Math.floor(y) * this.width + Math.floor(x)) * 4); // prettier-ignore
  }
  fill(x: number, y: number, w: number, h: number, hex: string) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.dot(x + i, y + j, hex);
  }
  frame(inset: number, hex: string) {
    const [w, h] = [this.width - 2 * inset, this.height - 2 * inset];
    this.fill(inset, inset, w, 1, hex);
    this.fill(inset, inset + h - 1, w, 1, hex);
    this.fill(inset, inset, 1, h, hex);
    this.fill(inset + w - 1, inset, 1, h, hex);
  }
  text(text: string, x: number, y: number, hex: string, scale = 1) {
    stamp(text, (dx, dy) => this.fill(x + dx * scale, y + dy * scale, scale, scale, hex));
  }
  /** Lettering in the middle of the sheet, cut short if it is too long for it. */
  centre(text: string, y: number, hex: string, scale = 1) {
    let t = boardText(text);
    while (t.length > 3 && textWidth(t) * scale > this.width - 6) t = `${t.slice(0, -4)}...`;
    this.text(t, Math.round((this.width - textWidth(t) * scale) / 2), y, hex, scale);
  }
}

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"]; // prettier-ignore
const two = (n: number) => String(n).padStart(2, "0");
/** A GitHub timestamp as the city writes it, always in UTC: the day, and the time. */
export function when(iso: string): { day: string; time: string } {
  const d = new Date(iso);
  return {
    day: `${String(d.getUTCDate())} ${MONTHS[d.getUTCMonth()] ?? ""} ${String(d.getUTCFullYear())}`,
    time: `${two(d.getUTCHours())}:${two(d.getUTCMinutes())} UTC`,
  };
}

/** How long a failure lasted, in one round unit: "31 min", "5 hours", "21 days". */
export function lasted(from: string, to: string): string {
  const minutes = Math.max(1, Math.round((Date.parse(to) - Date.parse(from)) / 60_000));
  const say = (n: number, one: string) => `${String(n)} ${one}${n === 1 ? "" : "s"}`;
  if (minutes < 90) return `${String(minutes)} min`;
  if (minutes < 48 * 60) return say(Math.round(minutes / 60), "hour");
  return say(Math.round(minutes / 1440), "day");
}

/** The workflow's file name without its folder; GitHub's own job for a site by its name. */
export const workflowName = ({ workflow }: Pick<Incident, "workflow">) =>
  workflow.startsWith("dynamic/pages/") ? "GitHub Pages" : (workflow.split("/").at(-1) ?? workflow);

/** The bronze plaque on the plinth: her likeness, and her name large enough to read. */
export function plaqueBoard(): Board {
  const s = new Sheet(49, 38, "#6a5124");
  s.frame(1, "#c88843");
  s.fill(14, 4, 21, 20, "#39302d");
  portrait(s, 17, 6, BRONZED);
  s.centre("LA DIVA", 27, "#ffe08a");
  return s;
}

/** The lit case: the last recorded appearance, exactly as GitHub has it, or that there is none. */
export function caseBoard(last: Incident | null): Board {
  const s = new Sheet(105, 65, "#1a1733");
  s.fill(0, 0, 105, 12, "#866324");
  s.centre("LAST APPEARANCE", 3, "#ffe08a");
  if (!last) {
    s.centre("NO RECORDED", 24, "#fce3ba");
    s.centre("APPEARANCES YET.", 35, "#fce3ba");
    return s;
  }
  const { day, time } = when(last.startedAt);
  s.centre(day, 15, "#fcedc7");
  s.centre(time, 24, "#c9bfe4");
  s.centre(last.name, 34, "#ffe08a");
  s.centre(`${workflowName(last).replace(/\.ya?ml$/, "")} FAILED`, 43, "#ee628e");
  s.centre(`#${last.commit.slice(0, 7)}`, 54, "#96a4cf");
  return s;
}

/** Her head and shoulders in a few pixels: the hair, the gloves, the microphone. */
const PAINTED: Record<string, string> = { L: "#c9bfe4", l: "#907aca", S: "#fcc8a3", N: "#1e234a", P: "#fffffe", R: "#ae3b41", C: "#96a4cf", c: "#fffffe", D: "#2f3271", B: "#7aa0c8" }; // prettier-ignore
const BRONZED: Record<string, string> = { L: "#c88843", l: "#866324", S: "#f5b669", N: "#39302d", P: "#ffe08a", R: "#6a5124", C: "#c88843", c: "#ffe08a", D: "#866324", B: "#c88843" }; // prettier-ignore
function portrait(s: Sheet, x: number, y: number, ink = PAINTED) {
  const art = [
    "......LLLL......",
    ".....LLlLLL.....",
    ".....LLLLlL.....",
    "....LLLLLLLL....",
    "...LLlLLLLLLL...",
    "..LLLLLLLLlLLL..",
    "..LLSSSSSSSSLL..",
    "..LLSNNSSNNSLL..",
    "..LLSSSSSSSSLL..",
    "...PSSSRRSSSP...",
    "....SSSSSSSS....",
    "......SSSS...cC.",
    "...DDDDDDDDD.Cc.",
    "..DDBDDDBDDDDNN.",
    ".NNDDDBDDDDBDNN.",
    ".NNDBDDDBDDD.C..",
    ".NN.DDBDDDD..C..",
  ];
  art.forEach((row, j) =>
    [...row].forEach((c, i) => {
      const hex = ink[c];
      if (hex) s.dot(x + i, y + j, hex);
    }),
  );
}

/** Pasted up near a hall she has been to. */
export function wasHereBoard(i: Incident): Board {
  const s = new Sheet(56, 66, "#fce3ba");
  s.frame(1, "#ae3b41");
  s.centre("LA DIVA", 5, "#ae3b41");
  s.centre("WAS HERE.", 14, "#39302d");
  s.fill(18, 24, 20, 20, "#f2a6c4");
  portrait(s, 20, 26);
  s.centre(when(i.startedAt).day.replace(/ \d{4}$/, ""), 47, "#39302d");
  s.centre(when(i.startedAt).day.slice(-4), 56, "#39302d");
  return s;
}

/** On the theatre column: her past season, and how it was received. */
export function seasonBoard(record: readonly Incident[]): Board {
  const s = new Sheet(74, 98, "#4d3d9c");
  s.frame(1, "#ffe08a");
  s.centre("LA DIVA", 6, "#ffe08a");
  s.fill(26, 16, 22, 20, "#ee628e");
  portrait(s, 29, 18);
  record.slice(0, 3).forEach((i, k) => {
    s.centre(when(i.startedAt).day, 40 + k * 9, "#fcedc7");
  });
  if (record.length === 0) s.centre("NO DATES YET", 48, "#fcedc7");
  s.centre("NOT WELL", 71, "#f2a6c4");
  s.centre("RECEIVED.", 80, "#f2a6c4");
  return s;
}

/** The city's notice about the last incident: what, where, and whether it is over. */
export function noticeBoard(last: Incident | null, now: string): Board {
  const s = new Sheet(92, 62, "#fcedc7");
  s.fill(0, 0, 92, 12, "#ae3b41");
  s.centre("CITY NOTICE", 3, "#fcedc7");
  if (!last) {
    s.centre("NOTHING TO", 22, "#39302d");
    s.centre("REPORT.", 32, "#39302d");
    return s;
  }
  s.centre(last.name, 16, "#39302d");
  s.centre("BUILD FAILED ON", 26, "#6a5124");
  s.centre(when(last.startedAt).day, 35, "#39302d");
  const open = last.kind === "branch" ? "NEVER PASSED" : `OPEN: ${lasted(last.startedAt, now)}`;
  s.centre(
    last.resolvedAt ? `FIXED: ${lasted(last.startedAt, last.resolvedAt)}` : open,
    49,
    last.resolvedAt ? "#34502e" : "#ae3b41",
  );
  return s;
}

/** The small sign beside the fountain. */
export function warningBoard(): Board {
  const s = new Sheet(62, 40, "#ffe08a");
  s.frame(1, "#39302d");
  s.centre("CAUTION", 5, "#39302d");
  s.centre("SHE MAY", 17, "#39302d");
  s.centre("RETURN.", 26, "#39302d");
  return s;
}

/**
 * The print of one shoe on the paving: a broken sole and heel, cracks running out from them,
 * and a bright light underneath. Clear where nothing is broken.
 */
export function footprint(): Board {
  const [w, h] = [52, 70];
  const s = new Sheet(w, h, "#17132a");
  s.data.fill(0);
  const dot = (x: number, y: number, hex: string, shine: number) => {
    s.dot(x, y, hex);
    const i = (Math.floor(y) * w + Math.floor(x)) * 4 + 3;
    if (x >= 0 && y >= 0 && x < w && y < h) s.data[i] = Math.round(shine * 255);
  };
  const chance = (k: number) => {
    const v = Math.sin(k * 78.233 + 4.1) * 43758.5453;
    return v - Math.floor(v);
  };
  // Cracks: each wanders outwards and forks once.
  const crack = (x0: number, y0: number, a0: number, long: number, k: number, wide: number) => {
    let [x, y, a] = [x0, y0, a0];
    for (let i = 0; i < long; i++) {
      a += (chance(k * 31 + i) - 0.5) * 0.9;
      x += Math.cos(a);
      y += Math.sin(a);
      const deep = i < long * 0.6;
      for (let d = 0; d < (deep ? wide : 1); d++) dot(x + d, y, "#17132a", 0.03);
      if (deep && i % 3 !== 2) dot(x, y, i < long * 0.3 ? "#f6ff9e" : "#c4d92e", 0.35);
      if (i === Math.floor(long * 0.4) && wide > 1) crack(x, y, a + (chance(k) > 0.5 ? 0.8 : -0.8), long * 0.5, k + 50, 1); // prettier-ignore
    }
  };
  for (let k = 0; k < 13; k++) {
    const a = (k / 13) * Math.PI * 2 + chance(k) * 0.4;
    crack(w / 2 + Math.cos(a) * 7, h / 2 + Math.sin(a) * 16, a, 13 + chance(k + 9) * 12, k, 2);
  }
  // The sole and the heel, sunk into the ground.
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const u = x - w / 2 + 0.5;
      const sole = Math.hypot(u / 8, (y - 28) / 13.5);
      const heel = Math.hypot(u / 5, (y - 52) / 5.5);
      const d = Math.min(sole, heel);
      if (d < 1) dot(x, y, d > 0.86 ? "#e2f04a" : d > 0.7 ? "#39302d" : "#17132a", d > 0.86 ? 0.3 : 0.03); // prettier-ignore
    }
  return s;
}
