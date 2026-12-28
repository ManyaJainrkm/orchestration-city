/**
 * The lanes cars drive in. Each is a loop, so no car ever has to appear or vanish: one runs
 * down the canal road and back, the other round the fountain, up the boulevard and back.
 * Everyone keeps to the right, as in Paris. Pure, so it is tested without WebGL.
 */
import { besideCanal, CANAL, canalFrame, onBoulevard, QUAY, SQUARE_RADIUS } from "./layout.ts";

type XZ = readonly [number, number];

export interface Lane {
  /** A point about every metre, all the way round. */
  points: readonly XZ[];
  /** Metres from one point to the next, and all the way round. */
  step: number;
  length: number;
  /** The fastest a car takes each point: slowly through a tight bend, braking before it. */
  limits: readonly number[];
}

/** How hard a car leans into a bend and how hard it brakes before one, in m/s². */
const CORNERING = 5;
const BRAKING = 2.5;
const FASTEST = 30;

const gone = (a: XZ, b: XZ) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const at = <T>(list: readonly T[], i: number) =>
  list[((i % list.length) + list.length) % list.length] as T;

/** Points `step` metres apart along a closed line. */
function evenly(corners: readonly XZ[], step: number): XZ[] {
  const total = corners.reduce((n, c, i) => n + gone(c, at(corners, i + 1)), 0);
  const count = Math.max(8, Math.round(total / step));
  const out: XZ[] = [];
  let [i, before] = [0, 0];
  for (let k = 0; k < count; k++) {
    const s = (k * total) / count;
    let long = gone(at(corners, i), at(corners, i + 1));
    while (before + long < s && i < corners.length) {
      before += long;
      i++;
      long = gone(at(corners, i), at(corners, i + 1));
    }
    const [a, b] = [at(corners, i), at(corners, i + 1)];
    const u = long > 0 ? (s - before) / long : 0;
    out.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]);
  }
  return out;
}

/** A loop through the corners, each rounded off as a car would take it. */
export function laneThrough(corners: readonly XZ[]): Lane {
  let points = evenly(corners, 1);
  for (let pass = 0; pass < 7; pass++)
    points = points.map((p, i) => {
      const [a, b] = [at(points, i - 1), at(points, i + 1)];
      return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4] as const;
    });
  points = evenly(points, 1);
  const length = points.reduce((n, p, i) => n + gone(p, at(points, i + 1)), 0);
  const step = length / points.length;
  const limits = points.map((p, i) => {
    const [a, b] = [at(points, i - 2), at(points, i + 2)];
    const turn = Math.abs(
      Math.atan2(
        (p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0]),
        (p[0] - a[0]) * (b[0] - p[0]) + (p[1] - a[1]) * (b[1] - p[1]),
      ),
    );
    return Math.min(FASTEST, Math.sqrt((CORNERING * 2 * step) / Math.max(turn, 1e-6)));
  });
  // Backwards, twice round, so that every bend is braked for in time.
  for (let i = points.length * 2; i > 0; i--) {
    const k = (i - 1) % points.length;
    const soon = Math.sqrt(at(limits, k + 1) ** 2 + 2 * BRAKING * step);
    limits[k] = Math.min(limits[k] ?? FASTEST, soon);
  }
  return { points, step, length, limits };
}

/** The place `s` metres along: where it is, which way it goes, and the fastest there. */
export function onLane(lane: Lane, s: number) {
  const { points, step, limits } = lane;
  const k = Math.floor(s / step);
  const u = s / step - k;
  const [a, b, c] = [at(points, k), at(points, k + 1), at(points, k + 2)];
  // The heading turns smoothly from one piece to the next.
  const fx = (b[0] - a[0]) * (1 - u) + (c[0] - b[0]) * u;
  const fz = (b[1] - a[1]) * (1 - u) + (c[1] - b[1]) * u;
  const long = Math.hypot(fx, fz) || 1;
  return {
    x: a[0] + (b[0] - a[0]) * u,
    z: a[1] + (b[1] - a[1]) * u,
    fx: fx / long,
    fz: fz / long,
    limit: at(limits, k) * (1 - u) + at(limits, k + 1) * u,
  };
}

/** Metres from one place on a loop to another, the shorter way: negative is behind. */
export function gapBetween(lane: Lane, from: number, to: number): number {
  const d = (((to - from) % lane.length) + lane.length) % lane.length;
  return d > lane.length / 2 ? d - lane.length : d;
}

/** How far along the lane a car looks for someone. */
const LOOKS = 45;

/**
 * Where a point is as a driver `s` metres along the lane sees it: metres ahead along the
 * bends of the lane, and metres to the right of it.
 */
export function seenFrom(lane: Lane, s: number, x: number, z: number) {
  const { points, step } = lane;
  const here = Math.round(s / step);
  const reach = Math.min(Math.ceil(LOOKS / step), Math.floor(points.length / 2));
  let [best, k] = [Infinity, here];
  for (let i = here - reach; i <= here + reach; i++) {
    const p = at(points, i);
    const d = (p[0] - x) ** 2 + (p[1] - z) ** 2;
    if (d < best) [best, k] = [d, i];
  }
  const [a, p, b] = [at(points, k - 1), at(points, k), at(points, k + 1)];
  const long = gone(a, b) || 1;
  const [fx, fz] = [(b[0] - a[0]) / long, (b[1] - a[1]) / long];
  const [dx, dz] = [x - p[0], z - p[1]];
  return { ahead: k * step - s + dx * fx + dz * fz, side: dz * fx - dx * fz, fx, fz };
}

/** Cars in one lane share it out: whoever has more room ahead than behind goes a little faster. */
export function evenPace(usual: number, ahead: number, behind: number): number {
  if (ahead === Infinity || behind === Infinity) return usual;
  const lead = (ahead - behind) / Math.max(ahead + behind, 1);
  return usual * (1 + Math.max(-0.15, Math.min(0.15, lead * 0.3)));
}

// ---------------------------------------------------------------- the city's two loops

/**
 * Half a turn round (x, z), from facing along `f` to facing back, to the left. Rounding the
 * lane off (laneThrough) takes about half a metre off the radius.
 */
function turnBack([x, z]: XZ, [fx, fz]: XZ, radius: number): XZ[] {
  return Array.from({ length: 7 }, (_, k) => {
    const a = (k / 6) * Math.PI;
    const [right, on] = [Math.cos(a) * radius, Math.sin(a) * radius];
    return [x - fz * right + fx * on, z + fx * right + fz * on] as const;
  });
}

/** Down the canal road on the buildings' side, and back on the water's side. */
function canalLoop(): Lane {
  const [rf, rt] = QUAY.road;
  const [mid, out] = [(rf + rt) / 2, 1.7];
  const segments = CANAL.slice(1).map((_, i) => ({ i, ...canalFrame(i) }));
  const [first, last] = [segments[0], segments[segments.length - 1]];
  if (!first || !last) throw new Error("The canal has no segments.");
  // Of each bend only the middle is given: the ends of its two straights would overlap.
  const side = (off: number) =>
    segments.flatMap(({ i, length }) =>
      [0.25, 0.5, 0.75].map((t) => besideCanal(i, t * length, off)),
    );
  const back = (v: XZ): XZ => [-v[0], -v[1]];
  return laneThrough([
    ...side(mid + out),
    ...turnBack(besideCanal(last.i, last.length - 3, mid), last.along, 2.9),
    ...side(mid - out).reverse(),
    ...turnBack(besideCanal(first.i, 1, mid), back(first.along), 2.9),
  ]);
}

/** Round the fountain against the clock, up the boulevard, and back in front of the hall. */
function boulevardLoop(): Lane {
  const ring = SQUARE_RADIUS + 3.3;
  const [from, to] = [-59, -391];
  const round = Array.from({ length: 40 }, (_, k): XZ => {
    const a = ((from + ((to - from) * k) / 39) * Math.PI) / 180;
    return [ring * Math.cos(a), ring * Math.sin(a)];
  });
  const [x0, z0] = onBoulevard(0, 0);
  const [x1, z1] = onBoulevard(1, 0);
  return laneThrough([
    ...round,
    onBoulevard(23, 2.1),
    onBoulevard(48, 2),
    ...turnBack(onBoulevard(54.5, 0), [x1 - x0, z1 - z0], 3.7),
    onBoulevard(48, -2),
    onBoulevard(23, -2.1),
  ]);
}

export const LANES: readonly { lane: Lane; cars: number }[] = [
  { lane: canalLoop(), cars: 11 },
  { lane: boulevardLoop(), cars: 5 },
];
