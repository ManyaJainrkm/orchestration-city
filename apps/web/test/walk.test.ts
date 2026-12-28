import { describe, expect, it } from "vitest";
import {
  BRIDGES,
  canalFrame,
  canalPoint,
  cityBlocks,
  fromLocal,
  inDoorway,
  repoPlots,
  VENUE,
  type Lot,
} from "../src/city/layout.ts";
import { canStand, dry, follow, groundAt, move, PITCH, START, tilt } from "../src/city/walk.ts";

const lots: Lot[] = repoPlots(11).map((p, i) => ({
  ...p,
  key: String(i),
  label: `r${String(i)}`,
  href: `#/repo/o/r${String(i)}`,
  storeys: 3 + (i % 4),
  weather: "none",
  classified: false,
  kind: "hall",
  rooms: [],
}));
const solids = cityBlocks(lots);

/** Every metre square reachable on foot from the start, by steps of one metre. */
function reachable(): Set<string> {
  const key = (x: number, z: number) => `${String(x)},${String(z)}`;
  const start: [number, number] = [Math.round(START.x), Math.round(START.z)];
  const seen = new Set([key(...start)]);
  const queue = [start];
  for (let i = 0; i < queue.length; i++) {
    const [x, z] = queue[i] ?? [0, 0];
    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const n: [number, number] = [x + dx, z + dz];
      if (seen.has(key(...n)) || !canStand(n[0], n[1], solids)) continue;
      seen.add(key(...n));
      queue.push(n);
    }
  }
  return seen;
}

describe("walking the city", () => {
  it("starts on open ground", () => {
    expect(canStand(START.x, START.z, solids)).toBe(true);
  });

  it("knows water from the quays and the bridges", () => {
    for (const { segment, t } of BRIDGES) {
      const [x, z] = canalPoint(segment, t);
      const { along } = canalFrame(segment);
      expect(dry(x, z)).toBe(true);
      expect(dry(x + along[0] * 5, z + along[1] * 5)).toBe(false);
    }
    // Wherever the visitor can stand is dry.
    for (const at of reachable()) {
      const [x = 0, z = 0] = at.split(",").map(Number);
      expect(dry(x, z), at).toBe(true);
    }
  });

  it("reaches the doors of every repo hall on foot, from the start", () => {
    const seen = reachable();
    for (const lot of lots) {
      const [x, z] = fromLocal(lot, 0, VENUE.d / 2 + 1.5);
      const near = [-1, 0, 1].some((dx) =>
        [-1, 0, 1].some((dz) =>
          seen.has(`${String(Math.round(x) + dx)},${String(Math.round(z) + dz)}`),
        ),
      );
      expect(near, `${lot.label} at ${x.toFixed(0)}, ${z.toFixed(0)}`).toBe(true);
    }
  });

  it("never walks into the water or through a hall", () => {
    let w = { ...START, heading: START.heading + Math.PI / 2 };
    for (let i = 0; i < 400; i++) {
      w = move(w, 0.4, i % 37 === 0 ? 0.7 : 0, solids);
      expect(canStand(w.x, w.z, solids)).toBe(true);
    }
  });

  it("enters a hall only through its doorway, which is in front of the doors", () => {
    const lot = lots[0];
    if (!lot) throw new Error("no hall");
    expect(inDoorway(lot, ...fromLocal(lot, 0, VENUE.d / 2 + 0.6))).toBe(true);
    expect(inDoorway(lot, ...fromLocal(lot, 3, VENUE.d / 2 + 0.6))).toBe(false);
    expect(inDoorway(lot, ...fromLocal(lot, 0, VENUE.d / 2 + 3))).toBe(false);
    expect(inDoorway(lot, ...fromLocal(lot, 0, -VENUE.d / 2 - 0.6))).toBe(false);
    // The doorway is reachable: the step that stops at the wall ends inside it.
    expect(canStand(...fromLocal(lot, 0, VENUE.d / 2 + 0.6), solids)).toBe(true);
  });

  it("rises over a bridge and keeps the camera behind and above the walker", () => {
    expect(groundAt(START.x, START.z)).toBe(0);
    const { eye, look } = follow(START, solids);
    expect(eye[1]).toBeGreaterThan(2);
    const back =
      (START.x - eye[0]) * Math.sin(START.heading) + (START.z - eye[2]) * Math.cos(START.heading);
    expect(back).toBeGreaterThan(1);
    expect(Math.hypot(look[0] - START.x, look[2] - START.z)).toBeGreaterThan(5);
  });
});

describe("looking up and down", () => {
  const view = follow(START, []);
  const angle = (v: { eye: number[]; look: number[] }) => {
    const [ex = 0, ey = 0, ez = 0] = v.eye;
    const [lx = 0, ly = 0, lz = 0] = v.look;
    return Math.atan2(ly - ey, Math.hypot(lx - ex, lz - ez));
  };

  it("tilts the view about the eye, keeping its heading and reach", () => {
    const up = tilt(view, 0.5);
    expect(up.eye).toEqual(view.eye);
    expect(angle(up) - angle(view)).toBeCloseTo(0.5, 6);
    const reach = (v: typeof view) =>
      Math.hypot(v.look[0] - v.eye[0], v.look[1] - v.eye[1], v.look[2] - v.eye[2]);
    expect(reach(up)).toBeCloseTo(reach(view), 6);
    const heading = (v: typeof view) => Math.atan2(v.look[0] - v.eye[0], v.look[2] - v.eye[2]);
    expect(heading(up)).toBeCloseTo(heading(view), 6);
    expect(tilt(view, 0)).toBe(view);
  });

  it("reaches high into the sky at full tilt, and down to the street", () => {
    expect(angle(tilt(view, PITCH.up))).toBeGreaterThan(0.75);
    expect(angle(tilt(view, PITCH.up))).toBeLessThan(Math.PI / 2);
    expect(angle(tilt(view, PITCH.down))).toBeLessThan(-0.4);
  });
});
