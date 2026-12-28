/**
 * What stands where in the city, coarsely: a grid of one-metre cells, filled from the very
 * parts the city is built of. The film camera asks it whether a place is free and what is in
 * the way (diva/camera.ts), so its shots are clear in any account's city, whatever that city
 * put on the corner. Pure.
 */
import { type Box3, Matrix4, Vector3 } from "three";

export type V3 = [number, number, number];

/** Half the grid's width, and its height, in metres. */
const HALF = 150;
const TALL = 40;
const SIDE = HALF * 2;

/** Nothing there; something slim, such as a lamp post; something that blocks the view. */
export const FREE = 0;
export const SLIM = 1;
export const SOLID = 2;

export class Sight {
  private readonly cells = new Uint8Array(SIDE * SIDE * TALL);

  /** Marks where one part stands: a shape's box, placed by its matrix. */
  put(box: Box3, matrix: Matrix4) {
    const e = matrix.elements;
    const size = new Vector3();
    box.getSize(size);
    const wide = [0, 1, 2].map(
      (i) => size.getComponent(i) * Math.hypot(e[i * 4] ?? 0, e[i * 4 + 1] ?? 0, e[i * 4 + 2] ?? 0),
    );
    const [, middle = 0, long = 0] = [...wide].sort((a, b) => a - b);
    if (long < 0.5) return;
    const world = box.clone().applyMatrix4(matrix);
    // The ground, kerbs and shadows are walked on, not looked round.
    if (world.max.y < 0.5) return;
    const kind = middle < 0.6 ? SLIM : SOLID;
    const back = new Matrix4().copy(matrix).invert();
    const at = new Vector3();
    // Half a cell of slack each way, so nothing slips between two cells.
    const slack = wide.map((w, i) => (w > 0 ? (0.5 * size.getComponent(i)) / w : 0));
    const from = [world.min.x + HALF, world.min.y, world.min.z + HALF].map((v) =>
      Math.max(0, Math.floor(v)),
    );
    const to = [
      Math.min(SIDE - 1, Math.floor(world.max.x + HALF)),
      Math.min(TALL - 1, Math.floor(world.max.y)),
      Math.min(SIDE - 1, Math.floor(world.max.z + HALF)),
    ];
    const [fx = 0, fy = 0, fz = 0] = from;
    const [tx = 0, ty = 0, tz = 0] = to;
    for (let y = fy; y <= ty; y++)
      for (let z = fz; z <= tz; z++)
        for (let x = fx; x <= tx; x++) {
          const i = (y * SIDE + z) * SIDE + x;
          if ((this.cells[i] ?? 0) >= kind) continue;
          at.set(x + 0.5 - HALF, y + 0.5, z + 0.5 - HALF).applyMatrix4(back);
          const inside = [0, 1, 2].every((k) => {
            const v = at.getComponent(k);
            const s = slack[k] ?? 0;
            return v >= box.min.getComponent(k) - s && v <= box.max.getComponent(k) + s;
          });
          if (inside) this.cells[i] = kind;
        }
  }

  /** What is at a point. Beyond the grid there is nothing to see round. */
  at(x: number, y: number, z: number): number {
    const i = Math.floor(x + HALF);
    const j = Math.floor(y);
    const k = Math.floor(z + HALF);
    if (i < 0 || k < 0 || j < 0 || i >= SIDE || k >= SIDE || j >= TALL) return FREE;
    return this.cells[(j * SIDE + k) * SIDE + i] ?? FREE;
  }

  /** Whether there is room for a camera: nothing in the cells round it. */
  room([x, y, z]: V3): boolean {
    for (const dx of [-0.8, 0, 0.8])
      for (const dy of [-0.5, 0.5])
        for (const dz of [-0.8, 0, 0.8]) if (this.at(x + dx, y + dy, z + dz)) return false;
    return true;
  }

  /**
   * How much of the way from one point to another can be seen through, 0 to 1: nothing past a
   * wall, a little less for every slim thing, and the last few metres do not count, since
   * what is looked at stands there itself.
   */
  clear(from: V3, to: V3, short = 1.5): number {
    const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]] as const;
    const long = Math.hypot(...d);
    let left = 1;
    for (let s = 0.4; s < long - short; s += 0.7) {
      const k = s / long;
      const what = this.at(from[0] + d[0] * k, from[1] + d[1] * k, from[2] + d[2] * k);
      if (what === SOLID) return 0;
      if (what === SLIM) left -= s < 9 ? 0.25 : 0.04;
      if (left <= 0) return 0;
    }
    return left;
  }
}

/**
 * The city on screen. Plaza sets it; it is worked out the first time it is asked for, since
 * most visits never need it.
 */
export const scenery: { sight: () => Sight } = { sight: () => new Sight() };
