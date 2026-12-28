/**
 * How the ground shakes under La Diva (docs/la-diva.md): the picture nods and tilts a little
 * with every heel that comes down, less the further away it is, and once a lot. Worked out
 * from what happens in the evening, so it falls on the beat and stops by itself. Never with
 * reduced motion. Pure.
 */
import type { Happening } from "./show.ts";

const { sin, exp, hypot, PI, max, min } = Math;

/** Radians the picture nods right beside it. A third of a degree is about two pixels. */
const HARD = { foot: 0.017, stomp: 0.036, crash: 0.01, splash: 0, plant: 0, tap: 0 } as const;
/** Metres at which half of it is left. */
const HALF = 18;
/** Seconds until it has died away, and how often it goes up and down in one. */
const LASTS = 0.8;
const SWINGS = 8;
/** However much falls at once, never more than this. */
export const MOST = 0.036;

export interface Tremor {
  /** Up and down, and over to the side, in radians. */
  nod: number;
  roll: number;
}

/** The tremor at a moment for somebody at a place in the city. */
export function tremorAt(all: readonly Happening[], t: number, x: number, z: number): Tremor {
  let nod = 0;
  let roll = 0;
  for (const h of all) {
    const since = t - h.at;
    if (since < 0) break; // they are in order
    if (since > LASTS || !HARD[h.kind]) continue;
    const near = 1 / (1 + (hypot(h.x - x, h.z - z) / HALF) ** 2);
    const left = HARD[h.kind] * near * exp(-since * 6) * (1 - since / LASTS);
    nod += left * sin(since * SWINGS * 2 * PI);
    // One heel tips it one way, the next the other.
    roll += left * 0.4 * sin(since * SWINGS * 1.3 * PI) * (sin(h.at * 5.2) > 0 ? 1 : -1);
  }
  return { nod: max(-MOST, min(MOST, nod)), roll: max(-MOST, min(MOST, roll)) };
}
