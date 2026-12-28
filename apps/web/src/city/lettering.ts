/**
 * Painted lettering for the halls' name boards (D38): a small hand-drawn pixel font, five
 * pixels wide and seven tall, in capitals like a theatre's sign. Each board is drawn as
 * plain RGBA bytes, gold letters on a dark ground inside a thin gold frame, so it is tested
 * without a browser and stays crisp on the pixel grid.
 */
import { PALETTE, type PaletteName } from "./palette.ts";

/** Pixels per letter, the gap between letters, and the board's margin round the text. */
const GLYPH_W = 5;
const GLYPH_H = 7;
const GAP = 1;
const MARGIN = 3;
/** One pixel on the board, in metres. */
export const BOARD_PIXEL = 0.05;

// prettier-ignore
const FONT: Record<string, string> = {
  A: ".###.#...##...#######...##...##...#",
  B: "####.#...##...#####.#...##...#####.",
  C: ".###.#...##....#....#....#...#.###.",
  D: "####.#...##...##...##...##...#####.",
  E: "######....#....####.#....#....#####",
  F: "######....#....####.#....#....#....",
  G: ".###.#...##....#.####...##...#.####",
  H: "#...##...##...#######...##...##...#",
  I: ".###...#....#....#....#....#...###.",
  J: "..###...#....#....#....##..#..##...",
  K: "#...##..#.#.#..##...#.#..#..#.#...#",
  L: "#....#....#....#....#....#....#####",
  M: "#...###.###.#.##.#.##...##...##...#",
  N: "#...##...###..##.#.##..###...##...#",
  O: ".###.#...##...##...##...##...#.###.",
  P: "####.#...##...#####.#....#....#....",
  Q: ".###.#...##...##...##.#.##..#..##.#",
  R: "####.#...##...#####.#.#..#..#.#...#",
  S: ".#####....#.....###.....#....#####.",
  T: "#####..#....#....#....#....#....#..",
  U: "#...##...##...##...##...##...#.###.",
  V: "#...##...##...##...##...#.#.#...#..",
  W: "#...##...##...##.#.##.#.##.#.#.#.#.",
  X: "#...##...#.#.#...#...#.#.#...##...#",
  Y: "#...##...#.#.#...#....#....#....#..",
  Z: "#####....#...#...#...#...#....#####",
  "0": ".###.#...##..###.#.###..##...#.###.",
  "1": "..#...##....#....#....#....#...###.",
  "2": ".###.#...#....#...#...#...#...#####",
  "3": "####.....#....#.###.....#....#####.",
  "4": "...#...##..#.#.#..#.#####...#....#.",
  "5": "######....####.....#....##...#.###.",
  "6": ".###.#....#....####.#...##...#.###.",
  "7": "#####....#...#...#...#....#....#...",
  "8": ".###.#...##...#.###.#...##...#.###.",
  "9": ".###.#...##...#.####....#....#.###.",
  "-": "................###................",
  _: "..............................#####",
  ".": "..........................##...##..",
  ":": ".......##...##........##...##......",
  ",": "....................##...##...#....",
  "'": "..#....#....#......................",
  "!": "..#....#....#....#....#.........#..",
  "/": "....#...#....#...#...#....#...#....",
  "#": ".#.#..#.#.#####.#.#.#####.#.#..#.#.",
  " ": "...................................",
};

/** The letters a board can show: capitals, digits, and - _ . : , ' ! / # and space. */
export const boardText = (name: string) =>
  name
    .toUpperCase()
    .split("")
    .map((c) => (c in FONT ? c : " "))
    .join("");

export interface Board {
  width: number;
  height: number;
  /** RGBA, top row first. */
  data: Uint8Array;
}

const rgb = (name: PaletteName): [number, number, number] => {
  const n = parseInt(PALETTE[name].slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** A name board: gold capitals on a dark ground, framed by a one pixel gold line. */
export function nameBoard(
  name: string,
  ink: PaletteName = "gold",
  ground: PaletteName = "dark",
): Board {
  const text = boardText(name);
  const width = text.length * (GLYPH_W + GAP) - GAP + MARGIN * 2;
  const height = GLYPH_H + MARGIN * 2;
  const data = new Uint8Array(width * height * 4);
  const put = (x: number, y: number, c: [number, number, number]) => {
    const i = (y * width + x) * 4;
    data.set([...c, 255], i);
  };
  const gold = rgb(ink);
  const dark = rgb(ground);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const frame = x === 1 || y === 1 || x === width - 2 || y === height - 2;
      put(x, y, frame ? gold : dark);
    }
  stamp(text, (x, y) => put(MARGIN + x, MARGIN + y, gold));
  return { width, height, data };
}

/** How many pixels across some text is. */
export const textWidth = (text: string) => boardText(text).length * (GLYPH_W + GAP) - GAP;

/** Draws text one pixel at a time, its top left corner at 0, 0. */
export function stamp(text: string, put: (x: number, y: number) => void) {
  [...boardText(text)].forEach((c, k) => {
    const glyph = FONT[c] ?? "";
    for (let gy = 0; gy < GLYPH_H; gy++)
      for (let gx = 0; gx < GLYPH_W; gx++)
        if (glyph[gy * GLYPH_W + gx] === "#") put(k * (GLYPH_W + GAP) + gx, gy);
  });
}

/** The board's size in metres: its pixels at BOARD_PIXEL each. */
export const boardSize = (name: string): [number, number] => {
  const { width, height } = nameBoardSize(name);
  return [width * BOARD_PIXEL, height * BOARD_PIXEL];
};

function nameBoardSize(name: string) {
  const n = boardText(name).length;
  return { width: n * (GLYPH_W + GAP) - GAP + MARGIN * 2, height: GLYPH_H + MARGIN * 2 };
}

/**
 * A long name broken into lines of at most `max` letters, after its - _ and . where it
 * can; a piece still too long breaks where a capital starts a word (LogisticRegression),
 * and only then mid-word. No letters are lost.
 */
export function plateLines(name: string, max: number): string[] {
  const lines: string[] = [];
  let line = "";
  const add = (word: string) => {
    if (line.length + word.length > max && line !== "") {
      lines.push(line);
      line = "";
    }
    line += word;
    while (line.length > max) {
      lines.push(line.slice(0, max));
      line = line.slice(max);
    }
  };
  for (const piece of name.match(/[^-_.]+[-_.]?|[-_.]/g) ?? []) {
    const text = boardText(piece);
    if (line.length + text.length <= max || text.length <= max) add(text);
    else for (const word of piece.match(/[A-Z]*[^A-Z]*/g) ?? []) if (word) add(boardText(word));
  }
  if (line !== "") lines.push(line);
  return lines;
}

/**
 * A directory board, like the brass room plates inside a Paris door: a title plate, then
 * one plate per name (wrapped by plateLines), stacked on a backing of `backing`.
 */
export function directoryBoard(
  title: string,
  names: readonly string[],
  max: number,
  backing: PaletteName = "leafDark",
): Board {
  const plates = [
    nameBoard(title, "dark", "gold"),
    ...names.flatMap((n) => plateLines(n, max).map((l) => nameBoard(l))),
  ];
  const GAP_Y = 2;
  const width = Math.max(...plates.map((p) => p.width)) + 4;
  const height = plates.reduce((h, p) => h + p.height + GAP_Y, GAP_Y);
  const data = new Uint8Array(width * height * 4);
  const [r, g, b] = rgb(backing);
  for (let i = 0; i < width * height; i++) data.set([r, g, b, 255], i * 4);
  let top = GAP_Y;
  for (const p of plates) {
    const left = Math.floor((width - p.width) / 2);
    for (let y = 0; y < p.height; y++)
      data.set(
        p.data.subarray(y * p.width * 4, (y + 1) * p.width * 4),
        ((top + y) * width + left) * 4,
      );
    top += p.height + GAP_Y;
  }
  return { width, height, data };
}
