import { describe, expect, it } from "vitest";
import {
  evenPace,
  gapBetween,
  type Lane,
  LANES,
  laneThrough,
  onLane,
  seenFrom,
} from "../src/city/lanes.ts";
import {
  BOULEVARD_END,
  boulevardCoords,
  CANAL_HALF_WIDTH,
  distanceToCanal,
  QUAY,
  SQUARE_RADIUS,
} from "../src/city/layout.ts";

/** Half a car's width. */
const HALF = 0.85;
const lane = (i: number): Lane => {
  const found = LANES[i];
  if (!found) throw new Error("no such lane");
  return found.lane;
};
const places = (l: Lane) =>
  Array.from({ length: Math.floor(l.length / 0.5) }, (_, k) => ({ s: k / 2, ...onLane(l, k / 2) }));

describe("the lanes", () => {
  it("are loops without a jump or a sharp corner", () => {
    for (const { lane: l } of LANES) {
      const all = places(l);
      all.forEach((p, i) => {
        const q = all[(i + 1) % all.length] ?? p;
        expect(Math.hypot(q.x - p.x, q.z - p.z)).toBeLessThan(1);
        // Never more than about 12 degrees in half a metre.
        expect(p.fx * q.fx + p.fz * q.fz).toBeGreaterThan(0.97);
      });
    }
  });

  it("keep the whole car on the canal road, on the right", () => {
    const [from, to] = QUAY.road;
    for (const { x, z, fx } of places(lane(0))) {
      const out = distanceToCanal(x, z);
      expect(out).toBeGreaterThan(from + HALF - 0.15);
      expect(out).toBeLessThan(to - HALF + 0.15);
      // Toward the far end on the buildings' side, and back beside the promenade.
      if (Math.abs(fx) > 0.95) expect(out > (from + to) / 2).toBe(fx > 0);
    }
    expect(from).toBeGreaterThan(CANAL_HALF_WIDTH);
  });

  it("keep the whole car on the ring round the fountain, or on the boulevard", () => {
    for (const { x, z, fx, fz } of places(lane(1))) {
      const r = Math.hypot(x, z);
      const [along, across] = boulevardCoords(x, z);
      if (r < SQUARE_RADIUS + 6) expect(r).toBeGreaterThan(SQUARE_RADIUS + 0.6 + HALF);
      else {
        expect(Math.abs(across) + HALF).toBeLessThan(4.6);
        expect(along).toBeLessThan(BOULEVARD_END - 1);
      }
      // On the right going out, and on the right coming back.
      if (along > 26 && along < 46) expect(Math.sign(across)).toBe(Math.sign(fx - fz));
    }
  });

  it("are taken slowly in a tight bend, and the brakes come on before it", () => {
    for (const { lane: l } of LANES) {
      const limits = [...l.limits];
      expect(Math.min(...limits)).toBeGreaterThan(2);
      expect(Math.min(...limits)).toBeLessThan(5);
      limits.forEach((v, i) => {
        const soon = limits[(i + 1) % limits.length] ?? 0;
        // No harder than 2.5 metres a second, every second.
        expect(v ** 2 - soon ** 2).toBeLessThanOrEqual(2 * 2.5 * l.step + 1e-6);
      });
    }
  });
});

describe("what a driver sees", () => {
  const square = laneThrough([
    [0, 0],
    [60, 0],
    [60, 60],
    [0, 60],
  ]);

  it("measures along the lane, round its bends, and to its right", () => {
    const start = seenFrom(square, 0, 30, 0).ahead;
    const at = (x: number, z: number) => seenFrom(square, start, x, z);
    expect(at(40, 0).ahead).toBeCloseTo(10, 1);
    expect(at(20, 0).ahead).toBeCloseTo(-10, 1);
    // Heading along +x, +z is on the right.
    expect(at(35, 1.5).side).toBeCloseTo(1.5, 1);
    expect(at(35, -1.5).side).toBeCloseTo(-1.5, 1);
    // Round the corner: 30 metres on and 10 down, a little less for cutting it.
    expect(at(60, 10).ahead).toBeGreaterThan(36);
    expect(at(60, 10).ahead).toBeLessThan(40);
  });

  it("knows the shorter way round", () => {
    const l = square.length;
    expect(gapBetween(square, 1, 5)).toBeCloseTo(4);
    expect(gapBetween(square, l - 2, 3)).toBeCloseTo(5);
    expect(gapBetween(square, 3, l - 2)).toBeCloseTo(-5);
  });

  it("lets a queue spread out again", () => {
    expect(evenPace(6, 40, 10)).toBeGreaterThan(6);
    expect(evenPace(6, 10, 40)).toBeLessThan(6);
    expect(evenPace(6, 20, 20)).toBe(6);
    expect(evenPace(6, Infinity, Infinity)).toBe(6);
  });
});
