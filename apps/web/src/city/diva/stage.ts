/**
 * Where La Diva's evening takes place (docs/la-diva.md): her memorial on the open ground
 * between the square and the canal, the water she rises from beside it, and the spot by the
 * failing repo's hall she walks to. Pure.
 *
 * The stage's frame is hers: metres at the size she is modelled (the city's divided by SCALE),
 * the memorial at its origin, y = 0 at the paving, axes and headings as in the city.
 */
import {
  BRIDGES,
  canalFrame,
  canalPoint,
  CANAL_HALF_WIDTH,
  distanceToCanal,
  fromLocal,
  type Lot,
  type Solid,
  VENUE,
} from "../layout.ts";
import type { Walker } from "../walk.ts";
import { SCALE } from "./figure.ts";

export type XZ = readonly [number, number];

/** The memorial: seen from where visitors arrive, its face turned to them. */
export const MEMORIAL = { x: -4.2, z: 27.3, heading: -0.26 } as const;
/** How far from its middle nobody walks. */
export const MEMORIAL_RADIUS = 3.1;

export const toCity = (x: number, z: number): XZ => [MEMORIAL.x + x * SCALE, MEMORIAL.z + z * SCALE]; // prettier-ignore
export const toStage = (x: number, z: number): XZ => [(x - MEMORIAL.x) / SCALE, (z - MEMORIAL.z) / SCALE]; // prettier-ignore

/** The heading from one point to another. */
export const towards = (from: XZ, to: XZ) => Math.atan2(to[0] - from[0], to[1] - from[1]);

/** Where she comes up out of the canal, just below the first bridge. City metres. */
export const RISE: XZ = canalPoint(1, 0.82);
/**
 * Where she stands to look at her memorial: beyond it, so that visitors coming from the
 * canal see her face while she does.
 */
export const BEFORE_IT: XZ = [-0.7, 23.3];
/** On her way there she walks past it first. */
export const PAST_IT: readonly XZ[] = [RISE, [5, 30.8], [3.6, 25.2], [1.4, 20.6]];

/** How deep her soles are in the canal, in the stage's units. */
export const WADING = -0.34;
/** How high the paving is under a point: 0, or the canal's bed. */
export const bed = ([x, z]: XZ) => (distanceToCanal(x, z) < CANAL_HALF_WIDTH + 0.4 ? WADING : 0);

/** By the hall's forecourt, to one side of the doors so its name stays in view. */
export function standBy(lot: Pick<Lot, "x" | "z" | "rotY">): { at: XZ; heading: number } {
  const [ax, az] = fromLocal(lot, -7.6, VENUE.d / 2 + 9.5);
  const [dx, dz] = fromLocal(lot, 1.5, VENUE.d / 2 - 1);
  return { at: [ax, az], heading: towards([ax, az], [dx, dz]) };
}

/** Where she goes home: the nearest open water to a point, away from the bridges. */
export function waterNear([x, z]: XZ): XZ {
  let best: XZ = RISE;
  let bestD = Infinity;
  for (let i = 1; i < 5; i++)
    for (let t = 0; t <= 1; t += 0.05) {
      const p = canalPoint(i, t);
      const { length } = canalFrame(i);
      if (BRIDGES.some((b) => b.segment === i && Math.abs(b.t - t) * length < 7)) continue;
      const d = Math.hypot(p[0] - x, p[1] - z);
      if (d < bestD) [best, bestD] = [p, d];
    }
  return best;
}

/** The bridges, as things to walk round: a railing is no obstacle to her, but a deck is. */
export const bridgeSolids = (): Solid[] =>
  BRIDGES.map((b) => {
    const [x, z] = canalPoint(b.segment, b.t);
    const { along } = canalFrame(b.segment);
    return { x, z, rotY: Math.atan2(-along[1], along[0]), w: 6, d: 13, h: 3 };
  });

/** The best place to watch from: the plaza's side of the canal, both of them in view. */
export const BALCONY: Walker = (() => {
  const [x, z]: XZ = [-15.5, 37.6];
  return { x, z, heading: towards([x, z], [-1.5, 28]) };
})();
