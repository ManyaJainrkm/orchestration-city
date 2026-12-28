/**
 * The light beat under a repo that had commits in the last 30 days (docs/score-rules.md
 * section 7). Each kind of piece has the beat its dance has: steps for the march, a lilt for
 * the waltz, a rocking boat for the barcarolle, and a bossa nova for the other three. It does
 * not come from the code, and it is the same for every repo with the same kind of piece.
 */
import { BEAT, type Piece } from "@orchestration-city/schema";

/** One thing struck: from which fullness level on, and a letter for every step. */
interface Part {
  strike: number;
  from: 1 | 2 | 3;
  /** "X" is struck a little harder, "x" softly, "." not at all. */
  steps: string;
}

/** Two bars of eighth notes. The claves play the clave that makes a bossa nova one. */
const BOSSA: readonly Part[] = [
  { strike: BEAT.shaker, from: 1, steps: "XxxxXxxxXxxxXxxx" },
  { strike: BEAT.drum, from: 1, steps: "X..xX..xX..xX..x" },
  { strike: BEAT.claves, from: 1, steps: "X..X..X...X..X.." },
  { strike: BEAT.mutedConga, from: 2, steps: "..x.......x....." },
  { strike: BEAT.highConga, from: 2, steps: "......Xx......Xx" },
  { strike: BEAT.lowConga, from: 2, steps: "...........xx..." },
  { strike: BEAT.triangle, from: 3, steps: "............X..." },
];
/** Left, right, left, right: the drum on the feet, a side drum's rhythm, a brush between. */
const STEPS: readonly Part[] = [
  { strike: BEAT.shaker, from: 1, steps: "..x...x...x...xx" },
  { strike: BEAT.drum, from: 1, steps: "X...x...X...x..." },
  { strike: BEAT.mutedConga, from: 2, steps: "x.xxx...x.xxx.x." },
  { strike: BEAT.triangle, from: 3, steps: "X..............." },
];
/** One, two, three: the drum on one, and what turns on two and three. Two bars. */
const IN_THREE: readonly Part[] = [
  { strike: BEAT.shaker, from: 1, steps: "..x.x...x.xx" },
  { strike: BEAT.drum, from: 1, steps: "X.....X....." },
  { strike: BEAT.mutedConga, from: 2, steps: "..x.x...x.x." },
  { strike: BEAT.triangle, from: 3, steps: "X..........." },
];
/** Two beats of three in a bar, each long and short, as an oar goes. Two bars. */
const IN_SIX: readonly Part[] = [
  { strike: BEAT.shaker, from: 1, steps: "X.xx.xX.xx.x" },
  { strike: BEAT.drum, from: 1, steps: "X..x..X..x.." },
  { strike: BEAT.lowConga, from: 2, steps: "...x.x...x.x" },
  { strike: BEAT.triangle, from: 3, steps: "X..........." },
];
const PARTS: Record<Piece, readonly Part[]> = {
  march: STEPS,
  waltz: IN_THREE,
  barcarolle: IN_SIX,
  invention: BOSSA,
  etude: BOSSA,
  nocturne: BOSSA,
};

/** A step is an eighth note. In a slow four it is a sixteenth, or the beat would drag. */
const stepTicks = (piece: Piece) => (piece === "nocturne" ? 1 : 2);

export interface Strike {
  start: number;
  length: number;
  pitch: number;
  hard: boolean;
}

/** The strokes of one bar, counted from the first bar with a beat. `few`: shaker and drum. */
export function beatIn(
  bar: number,
  barTicks: number,
  piece: Piece,
  fullness: number,
  few: boolean,
): Strike[] {
  const step = stepTicks(piece);
  const parts = PARTS[piece].filter((p) => p.from <= (few ? 1 : fullness));
  return (few ? parts.slice(0, 2) : parts).flatMap(({ strike, steps }) =>
    Array.from({ length: barTicks / step }, (_, k) => ({
      how: steps[((bar * barTicks) / step + k) % steps.length],
      start: k * step,
    }))
      .filter(({ how }) => how !== ".")
      .map(({ how, start }) => ({ start, length: step, pitch: strike, hard: how === "X" })),
  );
}
