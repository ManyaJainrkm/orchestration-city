/**
 * Finding your way: which way each hall lies from where the visitor stands and faces, in
 * the words a person would use ("to your left", "ahead"), and which halls are nearest.
 * Pure, so the rules are tested without a screen.
 */
import {
  besideCanal,
  BRIDGES,
  CANAL_HALF_WIDTH,
  canalFrame,
  fromLocal,
  type Lot,
  SQUARE_RADIUS,
  VENUE,
} from "./layout.ts";
import { facing, START, type Walker } from "./walk.ts";

export interface Bearing {
  /** Radians from straight ahead, positive to the right, from -PI to PI. */
  angle: number;
  /** Straight-line distance in metres. */
  metres: number;
  /** One of eight arrows, pointing the way on screen: 0 ahead, 2 right, 4 behind, 6 left. */
  arrow: number;
  /** The way in words: "ahead", "to your left", "behind you, on the right"... */
  words: string;
}

/** The eight arrows, clockwise from ahead. */
export const ARROWS = ["↑", "↗", "→", "↘", "↓", "↙", "←", "↖"] as const;

const WORDS = [
  "ahead",
  "ahead, on your right",
  "to your right",
  "behind you, on the right",
  "behind you",
  "behind you, on the left",
  "to your left",
  "ahead, on your left",
] as const;

/** Where a hall's gates are: the point a visitor walks toward. */
export const gatesOf = (lot: Lot): readonly [number, number] => fromLocal(lot, 0, VENUE.d / 2 + 2);

/** Which way a point lies from the visitor, as they face. */
export function bearing(w: Walker, x: number, z: number): Bearing {
  const [fx, fz] = facing(w.heading);
  const dx = x - w.x;
  const dz = z - w.z;
  // The visitor's right on the ground, as the camera behind them sees it.
  const ahead = dx * fx + dz * fz;
  const right = -dx * fz + dz * fx;
  const angle = Math.atan2(right, ahead);
  const arrow = (Math.round(angle / (Math.PI / 4)) + 8) % 8;
  return { angle, metres: Math.hypot(dx, dz), arrow, words: WORDS[arrow] ?? "ahead" };
}

/** A distance as a person would say it: to the nearest 5 metres, or "here" when close. */
export function distanceWords(metres: number): string {
  if (metres < 8) return "here";
  return `${String(Math.max(10, Math.round(metres / 5) * 5))} m`;
}

/** The halls in order of distance from the visitor, nearest first. */
export function byDistance(w: Walker, lots: readonly Lot[]): Lot[] {
  const d = (l: Lot) => {
    const [x, z] = gatesOf(l);
    return Math.hypot(x - w.x, z - w.z);
  };
  return [...lots].sort((a, b) => d(a) - d(b));
}

/** A finger post: where it stands, and a board pointing the way to each of a few halls. */
export interface FingerPost {
  x: number;
  z: number;
  boards: { lot: Lot; dir: readonly [number, number] }[];
}

/** How many boards a finger post carries. */
export const BOARDS_PER_POST = 3;

/**
 * Paris-style finger posts where ways meet: a few steps along from where the walk begins,
 * round the square, and at both ends of each bridge. Each points to the nearest halls not
 * already in front of it, so between them every hall is signposted somewhere.
 */
export function fingerPosts(lots: readonly Lot[]): FingerPost[] {
  const spots: (readonly [number, number])[] = [];
  const [fx, fz] = facing(START.heading);
  spots.push([START.x + fx * 7 - fz * 2.4, START.z + fz * 7 + fx * 2.4]);
  for (const deg of [20, 160, 250]) {
    const a = (deg * Math.PI) / 180;
    const r = SQUARE_RADIUS + 7.4;
    spots.push([r * Math.cos(a), r * Math.sin(a)]);
  }
  for (const br of BRIDGES) {
    const { length } = canalFrame(br.segment);
    const s = br.t * length;
    for (const side of [-1, 1])
      // Far enough from the bridge not to stand in front of La Diva's memorial.
      spots.push(besideCanal(br.segment, s + 9, side * (CANAL_HALF_WIDTH + 2.6)));
  }
  // Each post first names its two nearest halls; a hall no post names yet then gets a board
  // on the post nearest it with room; spare boards go to the next nearest.
  const ways = spots.map(([x, z]) =>
    lots
      .map((lot) => {
        const [gx, gz] = gatesOf(lot);
        return { lot, gx, gz, d: Math.hypot(gx - x, gz - z) };
      })
      .filter((h) => h.d > 14)
      .sort((p, q) => p.d - q.d),
  );
  const chosen = ways.map((w) => w.slice(0, BOARDS_PER_POST - 1));
  const named = () => new Set(chosen.flat().map((h) => h.lot.key));
  for (const lot of lots) {
    if (named().has(lot.key)) continue;
    const best = ways
      .map((w, i) => ({ i, h: w.find((h) => h.lot === lot) }))
      .filter((c) => c.h && (chosen[c.i]?.length ?? 0) < BOARDS_PER_POST)
      .sort((p, q) => (p.h?.d ?? 0) - (q.h?.d ?? 0))[0];
    if (best?.h) chosen[best.i]?.push(best.h);
  }
  chosen.forEach((c, i) => {
    for (const h of ways[i] ?? []) {
      if (c.length >= BOARDS_PER_POST) break;
      if (!c.includes(h)) c.push(h);
    }
  });
  return spots.map(([x, z], i) => ({
    x,
    z,
    boards: (chosen[i] ?? []).map(({ lot, gx, gz, d }) => ({
      lot,
      dir: [(gx - x) / d, (gz - z) / d] as const,
    })),
  }));
}
