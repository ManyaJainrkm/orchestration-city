/**
 * La Diva's way through the city: between the buildings, never through them, from one place to
 * another, and where her feet fall on it. A search over a grid of the streets, then the path
 * pulled straight wherever nothing stands in the way. Pure and deterministic.
 */
import { type Solid, toLocal } from "../layout.ts";
import { bed, toStage, towards, type XZ } from "./stage.ts";

const { floor, hypot, max, min, round } = Math;

/** The grid's step, in city metres. */
const CELL = 1.6;
/** She keeps this far from a wall when she can only just pass, and likes this much more. */
const CLEAR = 2.7;
const ROOMY = 5;

/** How far a point is from a box on the ground; 0 inside it. */
export function gap(s: Solid, x: number, z: number): number {
  const [lx, lz] = toLocal(s, x, z);
  return hypot(max(0, Math.abs(lx) - s.w / 2), max(0, Math.abs(lz) - s.d / 2));
}

/**
 * The way from one place to another past the buildings (`solids`), rather round trees and
 * lamps (`posts`) than through them. City metres. Straight across if there is no way.
 */
export function route(
  from: XZ,
  to: XZ,
  solids: readonly Solid[],
  posts: readonly Solid[] = [],
): XZ[] {
  const margin = 40;
  const x0 = min(from[0], to[0]) - margin;
  const z0 = min(from[1], to[1]) - margin;
  const nx = round((max(from[0], to[0]) + margin - x0) / CELL) + 1;
  const nz = round((max(from[1], to[1]) + margin - z0) / CELL) + 1;
  const at = (i: number): XZ => [x0 + (i % nx) * CELL, z0 + floor(i / nx) * CELL];
  const index = ([x, z]: XZ) =>
    min(nz - 1, max(0, round((z - z0) / CELL))) * nx + min(nx - 1, max(0, round((x - x0) / CELL)));
  const near = solids.filter(
    (s) => s.x > x0 - 30 && s.x < x0 + nx * CELL + 30 && s.z > z0 - 30 && s.z < z0 + nz * CELL + 30,
  );
  const [start, goal] = [index(from), index(to)];

  /** What a step onto a cell costs over plain ground; Infinity inside a wall. */
  const costs = new Float64Array(nx * nz).fill(-1);
  const cost = (i: number) => {
    let c = costs[i] ?? -1;
    if (c >= 0) return c;
    const [x, z] = at(i);
    const wall = near.reduce((d, s) => min(d, gap(s, x, z)), Infinity);
    // She may start or end nearer to a wall than she would walk.
    const ends = min(hypot(x - to[0], z - to[1]), hypot(x - from[0], z - from[1]));
    c = wall < min(CLEAR, ends) ? Infinity : max(0, ROOMY - wall) * 0.7;
    if (posts.some((p) => p.h > 2 && hypot(p.x - x, p.z - z) < 1.9)) c += 1.6;
    if (bed([x, z]) < 0) c += 0.8;
    costs[i] = c;
    return c;
  };

  const best = new Float64Array(nx * nz).fill(Infinity);
  const came = new Int32Array(nx * nz).fill(-1);
  best[start] = 0;
  const [gx, gz] = at(goal);
  const left = (i: number) => {
    const [x, z] = at(i);
    return hypot(x - gx, z - gz) / CELL;
  };
  const heap = new Heap();
  heap.push(start, left(start));
  for (let i = heap.pop(); i !== null && i !== goal; i = heap.pop()) {
    const cx = i % nx;
    const cz = floor(i / nx);
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        if ((!dx && !dz) || cx + dx < 0 || cx + dx >= nx || cz + dz < 0 || cz + dz >= nz) continue;
        const j = (cz + dz) * nx + cx + dx;
        const g = (best[i] ?? 0) + hypot(dx, dz) * (1 + cost(j));
        if (g >= (best[j] ?? 0)) continue;
        best[j] = g;
        came[j] = i;
        heap.push(j, g + left(j));
      }
  }
  if (came[goal] === -1) return [from, to];
  const cells: XZ[] = [];
  for (let i = goal; i !== -1; i = came[i] ?? -1) cells.unshift(at(i));
  cells[0] = from;
  cells[cells.length - 1] = to;

  // Pulled straight: on to the farthest cell that is no worse to reach directly.
  const open = (a: XZ, b: XZ) => {
    const n = Math.ceil(hypot(b[0] - a[0], b[1] - a[1]) / CELL);
    for (let k = 1; k < n; k++)
      if (cost(index([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n])) > 1.5)
        return false;
    return true;
  };
  const out: XZ[] = [from];
  for (let i = 0; i < cells.length - 1;) {
    let j = cells.length - 1;
    while (j > i + 1 && !open(cells[i] as XZ, cells[j] as XZ)) j--;
    out.push(cells[j] as XZ);
    i = j;
  }
  return out;
}

/** A binary heap of cells, the cheapest first; equal ones in the order they came. */
export class Heap {
  readonly #items: { i: number; f: number; n: number }[] = [];
  #count = 0;
  push(i: number, f: number) {
    const a = this.#items;
    a.push({ i, f, n: this.#count++ });
    for (let k = a.length - 1; k > 0;) {
      const up = (k - 1) >> 1;
      if (!this.#before(k, up)) break;
      this.#swap(k, up);
      k = up;
    }
  }
  pop(): number | null {
    const a = this.#items;
    const top = a[0];
    const last = a.pop();
    if (!top || !last) return null;
    if (a.length > 0) {
      a[0] = last;
      for (let k = 0; ;) {
        let m = k;
        for (const c of [2 * k + 1, 2 * k + 2]) if (c < a.length && this.#before(c, m)) m = c;
        if (m === k) break;
        this.#swap(k, m);
        k = m;
      }
    }
    return top.i;
  }
  #before(p: number, q: number) {
    const [a, b] = [this.#items[p], this.#items[q]];
    return a !== undefined && b !== undefined && (a.f < b.f || (a.f === b.f && a.n < b.n));
  }
  #swap(p: number, q: number) {
    const a = this.#items;
    const t = a[p] as (typeof a)[number];
    a[p] = a[q] as (typeof a)[number];
    a[q] = t;
  }
}

/** The length of a path. */
export const lengthOf = (path: readonly XZ[]) =>
  path.reduce((sum, p, i) => {
    const q = path[i - 1];
    return q ? sum + hypot(p[0] - q[0], p[1] - q[1]) : 0;
  }, 0);

/** The point some way along a path, and the heading there, its corners rounded over `soft`. */
export function alongPath(path: readonly XZ[], far: number, soft = 5): { at: XZ; heading: number } {
  const point = (d: number): XZ => {
    let left = max(0, d);
    for (let i = 0; i + 1 < path.length; i++) {
      const [a, b] = [path[i] as XZ, path[i + 1] as XZ];
      const long = hypot(b[0] - a[0], b[1] - a[1]);
      if (left <= long && long > 0)
        return [a[0] + ((b[0] - a[0]) * left) / long, a[1] + ((b[1] - a[1]) * left) / long];
      left -= long;
    }
    return path.at(-1) as XZ;
  };
  const whole = lengthOf(path);
  const reach = min(soft / 2, far, whole - far);
  const [a, m, b] = [point(far - reach), point(far), point(far + reach)];
  const ahead = max(reach, 0.6);
  return {
    at: [(a[0] + 2 * m[0] + b[0]) / 4, (a[1] + 2 * m[1] + b[1]) / 4],
    heading: towards(point(max(0, far - ahead)), point(min(whole, far + ahead))),
  };
}

/** One footfall: where it lands on the stage, and the way it points. */
export interface Footfall {
  side: "L" | "R";
  at: [number, number, number];
  yaw: number;
}

/** A sole at a place in the city, `half` to its own side of the middle. Stage frame. */
export function soleOn(at: XZ, yaw: number, side: "L" | "R", half: number): Footfall["at"] {
  const out = side === "L" ? half : -half;
  const [x, z] = toStage(...at);
  return [x + Math.cos(yaw) * out, bed(at), z - Math.sin(yaw) * out];
}

/**
 * Footfalls along a path, the feet in turn: the last two side by side at its end, turned to
 * `facing`. Strides are at most `stride` metres and all the same.
 */
export function footfalls(
  path: readonly XZ[],
  stride: number,
  first: "L" | "R",
  half: number,
  facing?: number,
): Footfall[] {
  const whole = lengthOf(path);
  const n = max(1, Math.ceil(whole / stride));
  const other = (s: "L" | "R") => (s === "L" ? "R" : "L");
  const out: Footfall[] = [];
  let side = first;
  for (let i = 1; i <= n; i++) {
    const { at, heading } = alongPath(path, (whole * i) / n);
    const yaw = i === n && facing !== undefined ? facing : heading;
    out.push({ side, at: soleOn(at, yaw, side, half), yaw });
    side = other(side);
  }
  const end = path.at(-1) as XZ;
  const yaw = facing ?? out.at(-1)?.yaw ?? 0;
  out.push({ side, at: soleOn(end, yaw, side, half), yaw });
  return out;
}
