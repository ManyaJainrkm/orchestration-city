import { describe, expect, it } from "vitest";
import { cornerView, edgePip, MAP_SIZE, METRES_PER_PIXEL, onMap } from "../src/city/cornerMap.ts";
import { cityBlocks, type Lot, repoPlots } from "../src/city/layout.ts";
import { canStand, START } from "../src/city/walk.ts";
import {
  bearing,
  byDistance,
  distanceWords,
  fingerPosts,
  gatesOf,
} from "../src/city/wayfinding.ts";

const lot = (key: string, x: number, z: number, rotY: number): Lot => ({
  key,
  label: key,
  href: `#/repo/o/${key}`,
  x,
  z,
  rotY,
  storeys: 4,
  weather: "sun",
  classified: false,
  kind: "hall",
  rooms: [],
});

// Facing +z: the visitor's right is -x, as the camera behind them sees it.
const here = { x: 0, z: 0, heading: 0 };

describe("which way a hall lies", () => {
  it("names the eight ways round the visitor", () => {
    expect(bearing(here, 0, 10).words).toBe("ahead");
    expect(bearing(here, -10, 0).words).toBe("to your right");
    expect(bearing(here, 10, 0).words).toBe("to your left");
    expect(bearing(here, 0, -10).words).toBe("behind you");
    expect(bearing(here, -10, 10).words).toBe("ahead, on your right");
    expect(bearing(here, 10, -10).words).toBe("behind you, on the left");
  });

  it("turns with the visitor: what was on the left is ahead after a quarter turn left", () => {
    expect(bearing(here, 10, 0).arrow).toBe(6);
    expect(bearing({ ...here, heading: Math.PI / 2 }, 10, 0).arrow).toBe(0);
  });

  it("gives distances as a person would say them", () => {
    expect(bearing(here, 3, 4).metres).toBeCloseTo(5);
    expect(distanceWords(5)).toBe("here");
    expect(distanceWords(9)).toBe("10 m");
    expect(distanceWords(43)).toBe("45 m");
  });

  it("puts the hall you stand at first, and every hall in the list once", () => {
    const lots = [
      lot("a", 40, 0, 1),
      lot("b", -30, 30, 2),
      lot("c", 0, -42, 0),
      lot("d", 41, 69, 3),
    ];
    for (const l of lots) {
      const [x, z] = gatesOf(l);
      const order = byDistance({ x, z, heading: 0 }, lots);
      expect(order[0]).toBe(l);
      expect(new Set(order).size).toBe(lots.length);
    }
  });
});

describe("the corner map", () => {
  it("puts the visitor in the middle, what is ahead above, and their right to the right", () => {
    for (const heading of [0, 0.7, 2, -2.5]) {
      const w = { x: 12, z: -7, heading };
      const [mx, my] = onMap(cornerView(w), w.x, w.z);
      expect(mx).toBeCloseTo(MAP_SIZE / 2);
      expect(my).toBeCloseTo(MAP_SIZE / 2);
      for (const [x, z] of [
        [40, 3],
        [-20, 18],
        [5, -30],
      ] as const) {
        const b = bearing(w, x, z);
        const [u, v] = onMap(cornerView(w), x, z);
        const angle = Math.atan2(u - MAP_SIZE / 2, MAP_SIZE / 2 - v);
        expect(angle).toBeCloseTo(b.angle);
        expect(Math.hypot(u - MAP_SIZE / 2, v - MAP_SIZE / 2)).toBeCloseTo(
          b.metres / METRES_PER_PIXEL,
        );
      }
    }
  });

  it("marks a hall beyond the edge on the border, the way it lies", () => {
    const w = { x: 0, z: 0, heading: 0 };
    expect(edgePip(cornerView(w), 10, 10)).toBeNull();
    // Far to the visitor's left: on the left border, level with them.
    const [u, v] = edgePip(cornerView(w), 500, 0) ?? [NaN, NaN];
    expect(u).toBeCloseTo(4);
    expect(v).toBeCloseTo(MAP_SIZE / 2);
    // Far ahead: on the top border.
    expect(edgePip(cornerView(w), 0, 500)?.[1]).toBeCloseTo(4);
  });
});

describe("finger posts", () => {
  const lots: Lot[] = repoPlots(11).map((p, i) => ({
    ...p,
    key: String(i),
    label: `r${String(i)}`,
    href: `#/repo/o/r${String(i)}`,
    storeys: 4,
    weather: "none",
    classified: i === 10,
    kind: "hall",
    rooms: [],
  }));
  const posts = fingerPosts(lots);
  const solids = cityBlocks(lots);

  it("stand on open ground, clear of buildings and the water", () => {
    for (const p of posts)
      expect(canStand(p.x, p.z, solids), `${String(p.x)}, ${String(p.z)}`).toBe(true);
  });

  it("point each board straight at its hall's gates", () => {
    for (const p of posts)
      for (const b of p.boards) {
        const [gx, gz] = gatesOf(b.lot);
        const d = Math.hypot(gx - p.x, gz - p.z);
        expect(b.dir[0]).toBeCloseTo((gx - p.x) / d);
        expect(b.dir[1]).toBeCloseTo((gz - p.z) / d);
      }
  });

  it("signpost every hall somewhere, and one stands in view of where the walk begins", () => {
    const named = new Set(posts.flatMap((p) => p.boards.map((b) => b.lot.key)));
    expect(named.size).toBe(lots.length);
    const first = posts[0] ?? { x: Infinity, z: Infinity };
    expect(Math.hypot(first.x - START.x, first.z - START.z)).toBeLessThan(10);
  });
});
