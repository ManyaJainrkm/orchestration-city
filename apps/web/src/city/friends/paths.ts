/**
 * How somebody on foot finds their way through the city: along the pavements and over the
 * bridges, round every wall, tree, table and lamp. The same rules as the visitor's own walk
 * (walk.ts), laid out once as a grid, then the shortest way over it, pulled straight. Pure.
 */
import { Heap } from "../diva/march.ts";
import { CANAL_HALF_WIDTH, distanceToCanal, type Solid } from "../layout.ts";
import { canStand } from "../walk.ts";

export type XZ = readonly [number, number];

const { floor, hypot, max, min, round, ceil } = Math;

/** The grid's step, and how far it reaches from the fountain, in metres. */
const CELL = 0.8;
const REACH = 150;
const N = (2 * REACH) / CELL + 1;
/** They keep this much room to either side, and like to have as much again. */
const ROOM = 0.45;

/** How much dearer a step beside a wall is than one in the open. */
const TIGHT = 0.9;

/** Eight ways to look from a place. */
const AROUND = Array.from({ length: 8 }, (_, k): XZ => {
  const a = (k / 8) * Math.PI * 2;
  return [Math.sin(a), Math.cos(a)];
});

const FREE = 1;
const BESIDE = 2;
const SHUT = 3;

/** The ground people can walk on, in a city with these things standing in it. */
export class Streets {
  readonly #cells = new Uint8Array(N * N);
  /** Things near each cell's block of the city, so that a cell looks at few of them. */
  readonly #near = new Map<number, Solid[]>();

  constructor(readonly solids: readonly Solid[]) {
    for (const s of solids) {
      const r = hypot(s.w, s.d) / 2 + 2 * ROOM + CELL;
      for (let u = floor((s.x - r) / 16); u <= floor((s.x + r) / 16); u++)
        for (let v = floor((s.z - r) / 16); v <= floor((s.z + r) / 16); v++) {
          const k = u * 1000 + v;
          const list = this.#near.get(k);
          if (list) list.push(s);
          else this.#near.set(k, [s]);
        }
    }
  }

  /** Whether somebody can stand here with room to either side: from walls, and from the edge. */
  open(x: number, z: number, room = ROOM): boolean {
    if (!canStand(x, z, this.#near.get(floor(x / 16) * 1000 + floor(z / 16)) ?? [], room))
      return false;
    if (distanceToCanal(x, z) > CANAL_HALF_WIDTH + 12) return true;
    // By the water, and between a bridge's parapets, which are thinner than a step.
    return AROUND.every(([u, v]) => canStand(x + u * room, z + v * room, []));
  }

  #at(i: number): XZ {
    return [(i % N) * CELL - REACH, floor(i / N) * CELL - REACH];
  }

  #index([x, z]: XZ): number {
    const k = (v: number) => min(N - 1, max(0, round((v + REACH) / CELL)));
    return k(z) * N + k(x);
  }

  #cell(i: number): number {
    const known = this.#cells[i];
    if (known) return known;
    const [x, z] = this.#at(i);
    const now = !this.open(x, z) ? SHUT : this.open(x, z, 2 * ROOM) ? FREE : BESIDE;
    this.#cells[i] = now;
    return now;
  }

  /** The nearest place to a point where somebody can stand; the point itself if it is one. */
  nearest([x, z]: XZ, reach = 12): XZ {
    if (this.open(x, z)) return [x, z];
    for (let r = CELL; r <= reach; r += CELL)
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2;
        const at: XZ = [x + Math.sin(a) * r, z + Math.cos(a) * r];
        if (this.open(...at)) return at;
      }
    return [x, z];
  }

  /** The way from one place to another; null when there is none. */
  way(from: XZ, to: XZ): XZ[] | null {
    const [a, b] = [this.nearest(from), this.nearest(to)];
    const [start, goal] = [this.#index(a), this.#index(b)];
    const [gx, gz] = this.#at(goal);
    const left = (i: number) => {
      const [x, z] = this.#at(i);
      return hypot(x - gx, z - gz) / CELL;
    };
    const best = new Float32Array(N * N).fill(Infinity);
    const came = new Int32Array(N * N).fill(-1);
    best[start] = 0;
    const heap = new Heap();
    heap.push(start, left(start));
    for (let i = heap.pop(); i !== null && i !== goal; i = heap.pop()) {
      const cx = i % N;
      const cz = floor(i / N);
      for (let dz = -1; dz <= 1; dz++)
        for (let dx = -1; dx <= 1; dx++) {
          if ((!dx && !dz) || cx + dx < 0 || cx + dx >= N || cz + dz < 0 || cz + dz >= N) continue;
          const j = i + dz * N + dx;
          const kind = j === goal ? FREE : this.#cell(j);
          if (kind === SHUT) continue;
          const g = (best[i] ?? 0) + hypot(dx, dz) * (kind === BESIDE ? 1 + TIGHT : 1);
          if (g >= (best[j] ?? 0) - 1e-4) continue;
          best[j] = g;
          came[j] = i;
          heap.push(j, g + left(j));
        }
    }
    if (goal !== start && came[goal] === -1) return null;
    const cells: XZ[] = [];
    for (let i = goal; i !== -1; i = came[i] ?? -1) cells.unshift(this.#at(i));
    cells[0] = a;
    if (cells.length > 1) cells.pop();
    cells.push(b);

    // Pulled straight: on to the farthest cell that can be walked to directly.
    const out: XZ[] = [a];
    for (let i = 0; i < cells.length - 1;) {
      let j = min(cells.length - 1, i + 60);
      while (j > i + 1 && !this.straight(cells[i] as XZ, cells[j] as XZ)) j--;
      out.push(cells[j] as XZ);
      i = j;
    }
    return out;
  }

  /** Whether one can walk straight from one place to another, with so much room to either side. */
  straight(a: XZ, b: XZ, room = ROOM): boolean {
    const n = ceil(hypot(b[0] - a[0], b[1] - a[1]) / 0.4);
    for (let k = 1; k < n; k++)
      if (!this.open(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n, room))
        return false;
    return true;
  }
}

/** How far along a path the point nearest to somebody is, and how far they are from it. */
export function progress(path: readonly XZ[], x: number, z: number): { far: number; off: number } {
  let far = 0;
  let best = { far: 0, off: Infinity };
  for (let i = 0; i + 1 < path.length; i++) {
    const [a, b] = [path[i] as XZ, path[i + 1] as XZ];
    const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
    const long = hypot(dx, dz);
    const t = long > 0 ? min(1, max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (long * long))) : 0;
    const off = hypot(a[0] + dx * t - x, a[1] + dz * t - z);
    // Of two places as near, the later one: they have got that far.
    if (off <= best.off + 0.2) best = { far: far + long * t, off };
    far += long;
  }
  return best;
}
