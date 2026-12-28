import type { City, RepoCard, SiteCi } from "@orchestration-city/schema";
import { describe, expect, it } from "vitest";
import { PerspectiveCamera, Vector3 } from "three";
import {
  acrossCanal,
  CAMERA,
  BLOCK_SPACING,
  BOULEVARD_DIR,
  BOULEVARD_END,
  BOULEVARD_HALF_WIDTH,
  boulevardCoords,
  CANAL_HALF_WIDTH,
  distanceToBridgeStreet,
  distanceToCanal,
  fillerLayout,
  hidden,
  inCanalStrip,
  inForecourt,
  cityBlocks,
  fromLocal,
  MARQUEE,
  VENUE,
  keepInside,
  onBoulevard,
  onHall,
  plazaLayout,
  QUAY,
  quayRow,
  VENUE_SPACING,
  SQUARE_RADIUS,
  storeysFor,
  unstack,
  weatherFor,
} from "../src/city/layout.ts";
import { fit, fovFor } from "../src/city/frame.tsx";
import { follow, START } from "../src/city/walk.ts";
import { bearing, gatesOf } from "../src/city/wayfinding.ts";
import { hexToRgb, nearest, PALETTE, PALETTE_RGB, SWATCHES } from "../src/city/palette.ts";

function repo(name: string, ci: SiteCi = { state: "no-ci" }, lines = 1000): RepoCard {
  return {
    owner: "ManyaJainrkm",
    name,
    ownership: "own",
    commit: "a".repeat(40),
    stale: false,
    summary: null,
    owned: null,
    live: null,
    capabilities: [],
    ci,
    activity: { commitsInWindow: 0, windowDays: 30, orMore: false },
    code: {
      analyzedFiles: 1,
      failedFiles: 0,
      skippedFiles: 0,
      unreadFiles: 0,
      lines,
      ownerLines: 1,
      templateLines: 0,
    },
    files: [],
    links: [],
    languages: [],
    evidence: [],
  };
}

function city(repos: number, classified = 1): City {
  return {
    siteVersion: 1,
    incidents: { record: [], summons: [], failingDays: 3 },
    visitor: null,
    halls: [
      {
        id: "ai",
        title: "AI and Agents",
        repos: Array.from({ length: repos }, (_, i) => repo(`r${String(i)}`)),
      },
    ],
    classified: Array.from({ length: classified }, (_, i) => ({
      id: `c${String(i)}`,
      plaqueText: null,
    })),
    conservatoire: [],
    bandstand: [],
    forgotten: [],
  };
}

describe("plazaLayout", () => {
  it("gives every repo and every classified plaque one building, in order", () => {
    const lots = plazaLayout(city(5));
    expect(lots.map((l) => l.label)).toEqual(["r0", "r1", "r2", "r3", "r4", "Classified"]);
    expect(lots.map((l) => l.href)).toEqual([
      "#/hall/ManyaJainrkm/r0",
      "#/hall/ManyaJainrkm/r1",
      "#/hall/ManyaJainrkm/r2",
      "#/hall/ManyaJainrkm/r3",
      "#/hall/ManyaJainrkm/r4",
      null,
    ]);
    expect(lots.at(-1)?.classified).toBe(true);
  });

  it("is the same every time for the same data", () => {
    expect(plazaLayout(city(5))).toEqual(plazaLayout(city(5)));
  });

  for (const n of [1, 2, 5, 10, 14, 30]) {
    it(`keeps ${String(n)} repo halls off the square, the boulevard, the great hall, the canal, the quay, the bridge streets and each other`, () => {
      const lots = plazaLayout(city(n, 0));
      expect(lots).toHaveLength(n);
      for (const l of lots) {
        expect(Math.hypot(l.x, l.z)).toBeGreaterThan(SQUARE_RADIUS + 4);
        const [along, across] = boulevardCoords(l.x, l.z);
        if (along > 0 && along < BOULEVARD_END)
          expect(Math.abs(across)).toBeGreaterThan(BOULEVARD_HALF_WIDTH + 4);
        expect(onHall(l.x, l.z)).toBe(false);
        expect(distanceToCanal(l.x, l.z)).toBeGreaterThan(CANAL_HALF_WIDTH + 15);
        expect(inCanalStrip(l.x, l.z)).toBe(false);
        expect(distanceToBridgeStreet(l.x, l.z)).toBeGreaterThan(10);
        for (const q of quayRow()) expect(Math.hypot(l.x - q.x, l.z - q.z)).toBeGreaterThan(15);
      }
      for (const a of lots)
        for (const b of lots)
          if (a !== b)
            expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual(VENUE_SPACING);
    });
  }

  it("spreads the halls over both banks, not round the square", () => {
    const lots = plazaLayout(city(10));
    expect(lots.filter((l) => acrossCanal(l.x, l.z)).length).toBeGreaterThanOrEqual(4);
    expect(lots.filter((l) => !acrossCanal(l.x, l.z)).length).toBeGreaterThanOrEqual(5);
    const far = lots.filter((l) => Math.hypot(l.x, l.z) > 60);
    expect(far.length).toBeGreaterThanOrEqual(4);
  });

  it("turns each hall toward the fountain along the grid, or across the water toward its street", () => {
    for (const l of plazaLayout(city(14))) {
      // The front (+z before turning) after turning by rotY.
      const front = [Math.sin(l.rotY), Math.cos(l.rotY)] as const;
      if (acrossCanal(l.x, l.z)) {
        // The street runs right past its steps.
        expect(distanceToBridgeStreet(l.x + front[0] * 13.5, l.z + front[1] * 13.5)).toBeLessThan(
          1,
        );
      } else {
        const d = Math.hypot(l.x, l.z);
        expect(front[0] * (-l.x / d) + front[1] * (-l.z / d)).toBeGreaterThan(0.6);
        const grid = Math.atan2(BOULEVARD_DIR[0], BOULEVARD_DIR[1]);
        expect(Math.abs(Math.sin(2 * (l.rotY - grid)))).toBeLessThan(1e-9);
      }
    }
  });
});

describe("the canal and the boulevard", () => {
  it("reads a boulevard point back to where it was given", () => {
    const [x, z] = onBoulevard(30, -7);
    const [along, across] = boulevardCoords(x, z);
    expect(along).toBeCloseTo(30, 9);
    expect(across).toBeCloseTo(-7, 9);
  });

  it("keeps the canal clear of the square, the boulevard and the hall", () => {
    for (let along = 0; along <= BOULEVARD_END; along += 2)
      for (const across of [-BOULEVARD_HALF_WIDTH, 0, BOULEVARD_HALF_WIDTH]) {
        const [x, z] = onBoulevard(along, across);
        expect(distanceToCanal(x, z)).toBeGreaterThan(CANAL_HALF_WIDTH + 10);
      }
    expect(distanceToCanal(0, 0)).toBeGreaterThan(SQUARE_RADIUS + CANAL_HALF_WIDTH + 10);
    const [hx, hz] = onBoulevard(80, 0);
    expect(onHall(hx, hz)).toBe(true);
    expect(distanceToCanal(hx, hz)).toBeGreaterThan(60);
  });

  it("puts the square on one side of the water and the camera on the other", () => {
    expect(acrossCanal(0, 0)).toBe(false);
    expect(acrossCanal(...onBoulevard(60, 0))).toBe(false);
    expect(acrossCanal(0, 100)).toBe(true);
    expect(acrossCanal(60, 60)).toBe(true);
  });
});

describe("fillerLayout", () => {
  for (const n of [1, 5, 10, 14]) {
    it(`keeps background blocks clear of ${String(n)} repo buildings and of each other`, () => {
      const lots = plazaLayout(city(n, 1));
      const fillers = fillerLayout(lots);
      expect(fillers.length).toBeGreaterThan(20);
      for (const f of fillers) {
        expect(Math.hypot(f.x, f.z)).toBeGreaterThan(SQUARE_RADIUS + 10);
        const [along, across] = boulevardCoords(f.x, f.z);
        if (along > 0 && along < BOULEVARD_END)
          expect(Math.abs(across)).toBeGreaterThan(BOULEVARD_HALF_WIDTH + 6);
        expect(onHall(f.x, f.z)).toBe(false);
        expect(distanceToCanal(f.x, f.z)).toBeGreaterThan(CANAL_HALF_WIDTH + 6);
        expect(inCanalStrip(f.x, f.z)).toBe(false);
        // Each hall keeps a small square of its own.
        for (const l of lots) {
          expect(Math.hypot(f.x - l.x, f.z - l.z)).toBeGreaterThanOrEqual(21);
          // Nothing stands in a hall's approach, so its whole front is seen from it.
          expect(inForecourt(l, f.x, f.z)).toBe(false);
        }
        expect(distanceToBridgeStreet(f.x, f.z)).toBeGreaterThan(10);
        for (const g of fillers)
          if (g !== f)
            expect(Math.hypot(f.x - g.x, f.z - g.z)).toBeGreaterThanOrEqual(BLOCK_SPACING);
      }
    });
  }

  it("builds up every direction from the square, out to the edge of the walkable city", () => {
    const fillers = fillerLayout(plazaLayout(city(14)));
    // Eight sectors round the square: each has blocks far out, so no view ends in open ground.
    for (let k = 0; k < 8; k++) {
      const far = fillers.filter((f) => {
        const a = (Math.atan2(f.z, f.x) * 4) / Math.PI;
        const sector = ((Math.round(a) % 8) + 8) % 8;
        return sector === k && Math.hypot(f.x, f.z) > 85;
      });
      expect(far.length, `sector ${String(k)}`).toBeGreaterThan(0);
    }
    for (const f of fillers) expect(Math.hypot(f.x, f.z)).toBeLessThan(130);
  });

  it("is the same every time, with 4 to 6 storeys and fronts turned along the street grid", () => {
    const lots = plazaLayout(city(5));
    expect(fillerLayout(lots)).toEqual(fillerLayout(lots));
    const grid = Math.atan2(BOULEVARD_DIR[0], BOULEVARD_DIR[1]);
    for (const f of fillerLayout(lots)) {
      expect([4, 5, 6]).toContain(f.storeys);
      expect(Math.abs(Math.sin(2 * (f.rotY - grid)))).toBeLessThan(1e-9);
    }
  });
});

describe("weatherFor", () => {
  it("maps each CI state to its weather, and no CI to clear sky", () => {
    expect(
      weatherFor({ state: "passing", lastRunId: 1, lastCompletedAt: "2026-12-01T00:00:00Z" }),
    ).toBe("sun");
    expect(
      weatherFor({
        state: "failing",
        lastRunId: 1,
        failingSince: "2026-12-01T00:00:00Z",
        consecutiveFailures: 2,
      }),
    ).toBe("rain");
    expect(weatherFor({ state: "in-progress", lastVerdict: null })).toBe("cloud");
    expect(weatherFor({ state: "stale-unknown", reason: "too-old" })).toBe("fog");
    expect(weatherFor({ state: "no-ci" })).toBe("none");
  });
});

describe("storeysFor", () => {
  it("grows about one storey per tenfold, from 3 to 6", () => {
    expect([0, 500, 1184, 5266, 49427, 10_000_000].map(storeysFor)).toEqual([3, 3, 4, 4, 5, 6]);
  });
});

describe("palette", () => {
  it("has 98 different swatches", () => {
    expect(SWATCHES).toHaveLength(98);
    expect(new Set(SWATCHES).size).toBe(98);
  });

  it("names only swatches, so every material lands on the palette", () => {
    for (const hex of Object.values(PALETTE)) expect(SWATCHES).toContain(hex);
  });

  it("leaves swatches unchanged", () => {
    for (const hex of SWATCHES) expect(nearest(hexToRgb(hex))).toEqual(hexToRgb(hex));
  });

  it("snaps any colour to a swatch", () => {
    expect(PALETTE_RGB).toContainEqual(nearest([0.5, 0.5, 0.5]));
    expect(nearest([1, 1, 1])).toEqual(hexToRgb(PALETTE.white));
    expect(nearest([0, 0, 0])).toEqual(hexToRgb(PALETTE.night));
  });
});

describe("keepInside", () => {
  const box = (left: number, right: number) => ({ left, right, top: 0, bottom: 10 });

  it("leaves a sign that fits alone", () => {
    expect(keepInside(box(50, 150), 0, 400)).toBe(0);
  });

  it("slides a sign in from either edge", () => {
    expect(keepInside(box(-30, 70), 0, 400)).toBe(34);
    expect(keepInside(box(350, 450), 0, 400)).toBe(-54);
  });

  it("keeps the start of a sign wider than the frame in view", () => {
    expect(keepInside(box(0, 500), 0, 400)).toBe(4);
    expect(keepInside(box(-100, 400), 0, 300)).toBe(104);
  });
});

describe("fit and fovFor", () => {
  it("scales by a whole number and fills the box", () => {
    expect(fit(992, 598)).toEqual({ w: 496, h: 299, scale: 2 });
    expect(fit(300, 200)).toEqual({ w: 300, h: 200, scale: 1 });
    expect(fit(1920, 1080)).toEqual({ w: 480, h: 270, scale: 4 });
  });

  it("keeps the design's view on wide screens and widens it on narrow ones", () => {
    expect(fovFor(16 / 9)).toBe(CAMERA.fov);
    const narrow = fovFor(0.7);
    expect(narrow).toBeGreaterThan(CAMERA.fov);
    // The horizontal view it gives is exactly the minimum, 48 degrees.
    const h = 2 * Math.atan(Math.tan(((narrow / 2) * Math.PI) / 180) * 0.7);
    expect((h * 180) / Math.PI).toBeCloseTo(48, 6);
  });

  it("shows every hall's painted name board from its approach, on a wide screen and a phone", () => {
    const lots = plazaLayout(city(10));
    const solids = cityBlocks(lots);
    for (const aspect of [0.46, 16 / 9])
      for (const lot of lots) {
        const [x, z] = fromLocal(lot, 0, VENUE.d / 2 + 10);
        const { eye, look } = follow({ x, z, heading: lot.rotY + Math.PI }, solids);
        const camera = new PerspectiveCamera(fovFor(aspect), aspect, 1, 400);
        camera.position.set(...eye);
        camera.lookAt(...look);
        camera.updateMatrixWorld();
        const [bx, bz] = fromLocal(lot, 0, VENUE.d / 2 + MARQUEE.out);
        const p = new Vector3(bx, MARQUEE.y, bz).project(camera);
        expect(Math.abs(p.x), lot.label).toBeLessThan(1);
        expect(Math.abs(p.y), lot.label).toBeLessThan(1);
        const others = solids.filter((b) => b.key !== lot.key);
        expect(hidden(eye, [bx, MARQUEE.y, bz], others), lot.label).toBe(false);
      }
  });

  it("says a hall is on the left or right where it really appears on screen", () => {
    const lots = plazaLayout(city(10));
    const solids = cityBlocks(lots);
    const camera = new PerspectiveCamera(fovFor(16 / 9), 16 / 9, 1, 400);
    let checked = 0;
    for (const heading of [0, 1, 2, 3, 4, 5, 6]) {
      const w = { ...START, heading };
      const { eye, look } = follow(w, solids);
      camera.position.set(...eye);
      camera.lookAt(...look);
      camera.updateMatrixWorld();
      for (const lot of lots) {
        const [x, z] = gatesOf(lot);
        const b = bearing(w, x, z);
        if (Math.abs(b.angle) < 0.2 || Math.abs(b.angle) > 0.9) continue;
        const p = new Vector3(x, 1, z).project(camera);
        expect(Math.sign(p.x), lot.label).toBe(Math.sign(b.angle));
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(5);
  });

  it("sees a point unless a building stands between", () => {
    const wall = { x: 0, z: 0, rotY: 0.4, w: 10, d: 9, h: 20 };
    expect(hidden([0, 1.7, 30], [0, 5, -30], [wall])).toBe(true);
    expect(hidden([0, 1.7, 30], [0, 60, -30], [wall])).toBe(false);
    expect(hidden([30, 1.7, 30], [30, 5, -30], [wall])).toBe(false);
    // The point itself may sit on a face: only what lies strictly between counts.
    expect(hidden([0, 1.7, 30], [0, 5, 4.6], [{ ...wall, rotY: 0 }])).toBe(false);
  });

  it("lines the near quay with buildings facing the water, clear of it and of each other", () => {
    const row = quayRow();
    expect(row.length).toBeGreaterThan(8);
    for (const q of row) {
      expect(distanceToCanal(q.x, q.z)).toBeGreaterThan(QUAY.front + 3.9);
      expect(acrossCanal(q.x, q.z)).toBe(true);
      for (const o of row)
        if (o !== q)
          expect(Math.hypot(o.x - q.x, o.z - q.z)).toBeGreaterThanOrEqual(BLOCK_SPACING - 1);
    }
    const lots = plazaLayout(city(10));
    for (const f of fillerLayout(lots))
      for (const q of row)
        expect(Math.hypot(f.x - q.x, f.z - q.z)).toBeGreaterThanOrEqual(BLOCK_SPACING);
  });
});

describe("unstack", () => {
  const box = (left: number, top: number, width = 100, height = 20) => ({
    left,
    right: left + width,
    top,
    bottom: top + height,
  });

  it("leaves signs that do not touch where they are", () => {
    expect(unstack([box(0, 0), box(200, 0), box(0, 40)])).toEqual([0, 0, 0]);
  });

  it("moves the lower of two overlapping signs just below the other", () => {
    expect(unstack([box(50, 5), box(0, 0)])).toEqual([17, 0]);
  });

  it("reads boxes whose fields are getters, as a DOMRect's are", () => {
    class Rect {
      constructor(
        private readonly x: number,
        private readonly y: number,
      ) {}
      get left() {
        return this.x;
      }
      get right() {
        return this.x + 100;
      }
      get top() {
        return this.y;
      }
      get bottom() {
        return this.y + 20;
      }
    }
    expect(unstack([new Rect(0, 0), new Rect(50, 5), new Rect(60, 10)])).toEqual([0, 17, 34]);
  });

  it("keeps moving a sign until it is clear of every sign above it", () => {
    expect(unstack([box(0, 0), box(40, 10), box(80, 12)])).toEqual([0, 12, 32]);
  });
});
