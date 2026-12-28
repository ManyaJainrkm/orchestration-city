/**
 * The real calendar in the city (docs/seasons.md). In December a light snow gathers, it lies
 * through January, thins out in February and is gone in the first half of March. From then
 * until the end of May a shower passes now and then. The months are those of Paris, and the
 * day is the visitor's own.
 *
 * None of this says anything about a repo. The weather over ONE hall is its tests
 * (layout.ts, weatherFor); the season is over the whole city, and the sun keeps shining.
 * Pure: the same moment always gives the same sky, for everybody.
 */
export interface Season {
  /** How much snow lies on the city: 0 none, 1 as much as it ever gets, which is still light. */
  snow: number;
  /** How thickly it is snowing now, 0 to 1. */
  flakes: number;
  /** How hard a spring shower rains now, 0 to 1. */
  shower: number;
}

const DAY = 86_400_000;
const MINUTE = 60_000;

/** Lying snow, from day to day. Counted from January 1; the days before it are last winter's. */
const LIES: readonly (readonly [day: number, snow: number])[] = [
  [-42, 0], // November 20
  [-22, 0.3], // December 10
  [-8, 0.75], // December 24
  [4, 1], // January 5
  [40, 1], // February 10
  [59, 0.45], // March 1
  [71, 0], // March 13
];

/** Days since January 1, and in the last two months of a year days until the next one. */
function dayOf(date: Date): number {
  const year = date.getFullYear();
  const next = new Date(year + 1, 0, 1).getTime();
  const until = (date.getTime() - next) / DAY;
  return until > -62 ? until : (date.getTime() - new Date(year, 0, 1).getTime()) / DAY;
}

export function lying(date: Date): number {
  const day = dayOf(date);
  for (let i = 1; i < LIES.length; i++) {
    const [from, to] = [LIES[i - 1], LIES[i]];
    if (from && to && day >= from[0] && day < to[0])
      return from[1] + ((to[1] - from[1]) * (day - from[0])) / (to[0] - from[0]);
  }
  return 0;
}

/** What may fall: how often time is cut into turns, how many of them have some, and how long. */
interface Falls {
  turn: number;
  share: number;
  lasts: number;
  salt: number;
}
const SHOWER: Falls = { turn: 20 * MINUTE, share: 1 / 3, lasts: 7 * MINUTE, salt: 1 };
const FLURRY: Falls = { turn: 15 * MINUTE, share: 1 / 2, lasts: 8 * MINUTE, salt: 2 };
/** It comes and goes over a minute, never at once. */
const SWELLS = MINUTE;

function chance(n: number, salt: number): number {
  let h = Math.imul(n ^ (salt * 0x9e3779b1), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
}

function falling(t: number, { turn, share, lasts, salt }: Falls): number {
  const n = Math.floor(t / turn);
  if (chance(n, salt) >= share) return 0;
  const since = t - n * turn - chance(n, salt + 100) * (turn - lasts);
  return Math.max(0, Math.min(1, since / SWELLS, (lasts - since) / SWELLS));
}

/** March 13 to the end of May. */
const isSpring = (date: Date) => {
  const day = dayOf(date);
  return day >= 71 && date.getMonth() < 5;
};

export function seasonAt(date: Date): Season {
  const snow = lying(date);
  const t = date.getTime();
  return {
    snow,
    // It does not snow while it thaws.
    flakes: date.getMonth() === 2 ? 0 : falling(t, FLURRY) * Math.min(1, snow * 1.5),
    shower: isSpring(date) ? falling(t, SHOWER) : 0,
  };
}

/** For a look at another season: `?season=winter`, `thaw`, `spring` or `summer`. */
const LOOKS: Record<string, Season> = {
  winter: { snow: 1, flakes: 1, shower: 0 },
  thaw: { snow: 0.4, flakes: 0, shower: 0 },
  spring: { snow: 0, flakes: 0, shower: 1 },
  summer: { snow: 0, flakes: 0, shower: 0 },
};
export const chosen = (search: string): Season | null =>
  new Map(Object.entries(LOOKS)).get(new URLSearchParams(search).get("season") ?? "") ?? null;

/** The season now, as the shaders read it. All zero indoors: only the plaza has weather. */
export const season = { snow: { value: 0 }, flakes: { value: 0 }, shower: { value: 0 } };
