/**
 * Where everything stands on the plaza (PLAN 4.10, docs/plaza-design.md). Pure: the same
 * city data always gives the same layout, so it can be tested without WebGL.
 *
 * Units are metres, and the fountain is at the origin. The camera looks from one corner,
 * as in the references: the boulevard runs diagonally away to the concert hall (upper right
 * on screen), the canal sweeps past the square toward the camera (lower right), and the repo
 * buildings ring the far side of the square and line the boulevard.
 */
import type { City, SiteCi } from "@orchestration-city/schema";
import { evidenceHref } from "../lib.ts";

/**
 * The plaza camera in metres: a three-quarter view from the front left, as in the
 * references (docs/plaza-design.md). The lamp reflections on the canal point toward it.
 */
export const CAMERA = { position: [8, 58, 99], target: [18, 11, -16], fov: 40 } as const;

export const SQUARE_RADIUS = 13;
export const RING_RADIUS = 25;
export const BOULEVARD_HALF_WIDTH = 5;
/** Centre-to-centre distance that keeps two 10 by 9 m blocks apart, with a lane between. */
export const BLOCK_SPACING = 12;

type XZ = readonly [number, number];

/** The boulevard's direction away from the square (toward +x and -z), and its normal. */
export const BOULEVARD_DIR: XZ = [Math.SQRT1_2, -Math.SQRT1_2];
const BOULEVARD_NORMAL: XZ = [Math.SQRT1_2, Math.SQRT1_2];
/** Distance from the fountain to the middle of the concert hall, along the boulevard. */
export const HALL_DISTANCE = 80;
/** The boulevard ends at the foot of the hall's steps. */
export const BOULEVARD_END = 62;

/** A point given by its distance along the boulevard and its offset across it. */
export function onBoulevard(along: number, across: number): XZ {
  return [
    along * BOULEVARD_DIR[0] + across * BOULEVARD_NORMAL[0],
    along * BOULEVARD_DIR[1] + across * BOULEVARD_NORMAL[1],
  ];
}

/** The same point read back: [along, across]. */
export function boulevardCoords(x: number, z: number): XZ {
  return [
    x * BOULEVARD_DIR[0] + z * BOULEVARD_DIR[1],
    x * BOULEVARD_NORMAL[0] + z * BOULEVARD_NORMAL[1],
  ];
}

/**
 * The canal's centre line, from beyond the bottom of the frame to beyond its right edge.
 * It passes the square on the camera's side and never meets the boulevard.
 */
export const CANAL: readonly XZ[] = [
  [-32, 72],
  [-13, 47],
  [8, 35],
  [32, 28],
  [58, 23],
  [90, 19],
  [150, 13],
];
export const CANAL_HALF_WIDTH = 4.5;
/** Where the two bridges cross: the index of the canal segment and how far along it. */
export const BRIDGES: readonly { segment: number; t: number }[] = [
  { segment: 1, t: 0.45 },
  { segment: 3, t: 0.55 },
];

/** Shortest distance from a point to the canal's centre line. */
export function distanceToCanal(x: number, z: number): number {
  let best = Infinity;
  for (let i = 0; i + 1 < CANAL.length; i++) {
    const [ax, az] = CANAL[i] as XZ;
    const [bx, bz] = CANAL[i + 1] as XZ;
    const dx = bx - ax;
    const dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(x - ax - t * dx, z - az - t * dz));
  }
  return best;
}

/** Whether a point is across the canal from the square: the camera's side of the water. */
export function acrossCanal(x: number, z: number): boolean {
  let best = Infinity;
  let across = false;
  for (let i = 0; i + 1 < CANAL.length; i++) {
    const [ax, az] = CANAL[i] as XZ;
    const [bx, bz] = CANAL[i + 1] as XZ;
    const dx = bx - ax;
    const dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    const d = Math.hypot(x - ax - t * dx, z - az - t * dz);
    if (d < best) {
      best = d;
      // Which side of the segment a point is on, by the sign of a cross product.
      const side = (px: number, pz: number) => Math.sign(dx * (pz - az) - dz * (px - ax));
      across = side(x, z) !== side(0, 0);
    }
  }
  return across;
}

/** A point on the canal: segment index and fraction along it. */
export function canalPoint(segment: number, t: number): XZ {
  const [ax, az] = CANAL[segment] as XZ;
  const [bx, bz] = CANAL[segment + 1] as XZ;
  return [ax + (bx - ax) * t, az + (bz - az) * t];
}

/**
 * The open ground between the square and the canal, kept free of buildings so the camera
 * sees the fountain, the quay and the water: the arc on the camera's side, out to the canal.
 */
export function inCanalStrip(x: number, z: number): boolean {
  const angle = (Math.atan2(z, x) * 180) / Math.PI;
  return angle > 25 && angle < 128 && Math.hypot(x, z) < 42;
}

export type Weather = "sun" | "rain" | "cloud" | "fog" | "none";

export interface Lot {
  key: string;
  label: string;
  /** Evidence Mode for a repo; null for the classified building. */
  href: string | null;
  x: number;
  z: number;
  /** Turns the building's front (+z before turning) toward the square or the boulevard. */
  rotY: number;
  storeys: number;
  weather: Weather;
  classified: boolean;
}

/** CI as weather above the roof. No CI is clear sky, never a warning. */
export function weatherFor(ci: SiteCi): Weather {
  switch (ci.state) {
    case "passing":
      return "sun";
    case "failing":
      return "rain";
    case "in-progress":
      return "cloud";
    case "stale-unknown":
      return "fog";
    case "no-ci":
      return "none";
  }
}

/** 3 to 6 storeys, from the size of the code read: about one more per tenfold. */
export function storeysFor(lines: number): number {
  const tens = Math.floor(Math.log10(Math.max(lines, 1)));
  return Math.min(6, Math.max(3, tens + 1));
}

/** The turn that points a building's front (+z before turning) along a direction. */
const facing = (dx: number, dz: number) => Math.atan2(dx, dz);

interface Plot {
  x: number;
  z: number;
  rotY: number;
}

/**
 * Building plots for repos, best seen first. The first ten alternate between the ring round
 * the square (facing the fountain), from far left to the right of the boulevard, and two
 * pairs on the boulevard (facing it). A street runs between every two, so buildings and
 * their signs spread across the view. Past ten, an outer ring takes the rest.
 */
export function repoPlots(count: number): Plot[] {
  const ring = (radius: number, deg: number): Plot => {
    const a = (deg * Math.PI) / 180;
    const x = radius * Math.cos(a);
    const z = radius * Math.sin(a);
    return { x, z, rotY: facing(-x, -z) };
  };
  const street = (along: number, side: -1 | 1): Plot => {
    const [x, z] = onBoulevard(along, side * 12);
    return { x, z, rotY: facing(-side * BOULEVARD_NORMAL[0], -side * BOULEVARD_NORMAL[1]) };
  };
  const plots = [
    ring(RING_RADIUS, -115),
    street(40, 1),
    ring(RING_RADIUS, -15),
    ring(RING_RADIUS, 170),
    street(40, -1),
    ring(RING_RADIUS, -150),
    street(56, 1),
    ring(RING_RADIUS, -80),
    street(56, -1),
    ring(RING_RADIUS, 135),
  ];
  for (let radius = 42; plots.length < count; radius += 15) {
    const step = (BLOCK_SPACING * 1.3 * 180) / (Math.PI * radius);
    for (let deg = -105; deg > -230 && plots.length < count; deg -= step)
      plots.push(ring(radius, deg));
  }
  return plots.slice(0, count);
}

/** One building per repo, then one per classified plaque, in that order. */
export function plazaLayout(city: City): Lot[] {
  const items = [
    ...city.halls.flatMap((h) =>
      h.repos.map((r) => ({
        key: `${r.owner}/${r.name}`,
        label: r.name,
        href: evidenceHref(r),
        storeys: storeysFor(r.code.lines),
        weather: weatherFor(r.ci),
        classified: false,
      })),
    ),
    ...city.classified.map((c) => ({
      key: `classified/${c.id}`,
      label: "Classified",
      href: null,
      storeys: 4,
      weather: "none" as const,
      classified: true,
    })),
  ];
  const plots = repoPlots(items.length);
  return items.map((item, i) => ({ ...item, ...(plots[i] as Plot) }));
}

/** A background building: scenery only, with no repo, sign or weather. */
export interface Filler {
  x: number;
  z: number;
  rotY: number;
  storeys: number;
}

/** Whether a point is on the hall's footprint, its steps included. */
export function onHall(x: number, z: number): boolean {
  const [along, across] = boulevardCoords(x, z);
  return Math.abs(along - HALL_DISTANCE) < 22 && Math.abs(across) < 34;
}

/**
 * Unlabelled blocks that make the plaza read as a city, on a street grid lined up with the
 * boulevard. A candidate is dropped if it would stand on the square's ring, the boulevard,
 * the hall, the canal, the open ground by the canal, the camera's side of the canal (except
 * far right, where it frames the view), or another block.
 */
export function fillerLayout(lots: readonly Lot[]): Filler[] {
  const out: Filler[] = [];
  const near = (c: { x: number; z: number }, o: { x: number; z: number }) =>
    Math.hypot(c.x - o.x, c.z - o.z) < BLOCK_SPACING;
  for (let along = -70; along <= 130; along += 14)
    for (let across = -98; across <= 98; across += 14) {
      const [x, z] = onBoulevard(along, across);
      const clear =
        Math.hypot(x, z) > RING_RADIUS + 9 &&
        !(along > 0 && along < BOULEVARD_END + 4 && Math.abs(across) < 19) &&
        !onHall(x, z) &&
        distanceToCanal(x, z) > CANAL_HALF_WIDTH + 8 &&
        !inCanalStrip(x, z) &&
        !(acrossCanal(x, z) && x < 60) &&
        Math.hypot(x, z) < 130 &&
        !lots.some((l) => near({ x, z }, l)) &&
        !out.some((o) => near({ x, z }, o));
      if (!clear) continue;
      // Fronts turn along the grid, toward whichever axis points most nearly at the square.
      const turns = [0, 1, 2, 3].map((k) => facing(...turn(k)));
      const best = turns.reduce((a, r) =>
        Math.sin(r) * -x + Math.cos(r) * -z > Math.sin(a) * -x + Math.cos(a) * -z ? r : a,
      );
      out.push({ x, z, rotY: best, storeys: 4 + ((out.length * 7) % 3) });
    }
  return out;
}

/** The four grid directions: along the boulevard, across it, and their opposites. */
function turn(k: number): [number, number] {
  const [ux, uz] = BOULEVARD_DIR;
  const [nx, nz] = BOULEVARD_NORMAL;
  return (
    (
      [
        [ux, uz],
        [nx, nz],
        [-ux, -uz],
        [-nx, -nz],
      ] as [number, number][]
    )[k] ?? [ux, uz]
  );
}

export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/**
 * How far to move each sign down so no two overlap. Signs are taken top first; a sign that
 * would cover one already placed goes just below it. Pure, so it is tested without a DOM.
 */
export function unstack(boxes: readonly Box[], gap = 2): number[] {
  const order = boxes.map((_, i) => i).sort((a, b) => (boxes[a]?.top ?? 0) - (boxes[b]?.top ?? 0));
  const placed: Box[] = [];
  const shift = boxes.map(() => 0);
  for (const i of order) {
    const b = boxes[i];
    if (!b) continue;
    let top = b.top;
    const height = b.bottom - b.top;
    for (let moved = true; moved;) {
      moved = false;
      for (const p of placed) {
        const across = b.left < p.right && p.left < b.right;
        if (across && top < p.bottom + gap && p.top < top + height + gap) {
          top = p.bottom + gap;
          moved = true;
        }
      }
    }
    shift[i] = top - b.top;
    // Fields by name: a DOMRect keeps them as getters, which a spread would drop.
    placed.push({ left: b.left, right: b.right, top, bottom: top + height });
  }
  return shift;
}

/**
 * How far to move a sign across so it stays whole inside the frame, `margin` pixels from
 * each edge. A sign near the edge of a narrow screen slides in instead of being cut off.
 */
export function keepInside(box: Box, left: number, right: number, margin = 4): number {
  if (box.left < left + margin) return left + margin - box.left;
  if (box.right > right - margin)
    return Math.max(right - margin - box.right, left + margin - box.left);
  return 0;
}
