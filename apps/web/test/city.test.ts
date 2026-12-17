import type { City, RepoCard, SiteCi } from "@orchestration-city/schema";
import { describe, expect, it } from "vitest";
import {
  BLOCK_SPACING,
  BOULEVARD_HALF_WIDTH,
  CANAL_Z,
  fillerLayout,
  HALL_Z,
  plazaLayout,
  SQUARE_RADIUS,
  storeysFor,
  unstack,
  weatherFor,
} from "../src/city/layout.ts";
import { fit, fovFor } from "../src/city/CityView.tsx";
import { hexToRgb, nearest, PALETTE, PALETTE_RGB } from "../src/city/palette.ts";

function repo(name: string, ci: SiteCi = { state: "no-ci" }, lines = 1000): RepoCard {
  return {
    owner: "ManyaJainrkm",
    name,
    ownership: "own",
    commit: "a".repeat(40),
    stale: false,
    summary: null,
    capabilities: [],
    ci,
    activity: { commitsInWindow: 0, windowDays: 30 },
    code: {
      analyzedFiles: 1,
      failedFiles: 0,
      skippedFiles: 0,
      lines,
      ownerLines: 1,
      templateLines: 0,
    },
    evidence: [],
  };
}

function city(repos: number, classified = 1): City {
  return {
    siteVersion: 1,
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
  };
}

describe("plazaLayout", () => {
  it("gives every repo and every classified plaque one building, in order", () => {
    const lots = plazaLayout(city(5));
    expect(lots.map((l) => l.label)).toEqual(["r0", "r1", "r2", "r3", "r4", "Classified"]);
    expect(lots.map((l) => l.href)).toEqual([
      "#/repo/ManyaJainrkm/r0",
      "#/repo/ManyaJainrkm/r1",
      "#/repo/ManyaJainrkm/r2",
      "#/repo/ManyaJainrkm/r3",
      "#/repo/ManyaJainrkm/r4",
      null,
    ]);
    expect(lots.at(-1)?.classified).toBe(true);
  });

  it("is the same every time for the same data", () => {
    expect(plazaLayout(city(5))).toEqual(plazaLayout(city(5)));
  });

  for (const n of [1, 2, 5, 8]) {
    it(`keeps ${String(n)} buildings off the square, the boulevard, the canal and each other`, () => {
      const lots = plazaLayout(city(n, 0));
      for (const l of lots) {
        expect(Math.hypot(l.x, l.z)).toBeGreaterThan(SQUARE_RADIUS + 4);
        if (l.z < 0) expect(Math.abs(l.x)).toBeGreaterThan(BOULEVARD_HALF_WIDTH + 4);
        expect(l.z).toBeLessThan(CANAL_Z - 6);
      }
      for (const a of lots)
        for (const b of lots)
          if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(9);
    });
  }

  it("turns each building to face the fountain", () => {
    for (const l of plazaLayout(city(5))) {
      // The front (+z before turning) after turning by rotY, against the way to the origin.
      const front = [Math.sin(l.rotY), Math.cos(l.rotY)];
      const toOrigin = [-l.x / Math.hypot(l.x, l.z), -l.z / Math.hypot(l.x, l.z)];
      expect(front[0]).toBeCloseTo(toOrigin[0] ?? 0, 9);
      expect(front[1]).toBeCloseTo(toOrigin[1] ?? 0, 9);
    }
  });
});

describe("fillerLayout", () => {
  for (const n of [1, 5, 8]) {
    it(`keeps background blocks clear of ${String(n)} repo buildings and of each other`, () => {
      const lots = plazaLayout(city(n, 1));
      const fillers = fillerLayout(lots);
      expect(fillers.length).toBeGreaterThan(20);
      for (const f of fillers) {
        expect(Math.hypot(f.x, f.z)).toBeGreaterThan(SQUARE_RADIUS + 10);
        expect(Math.abs(f.x)).toBeGreaterThan(BOULEVARD_HALF_WIDTH + 6);
        expect(f.z).toBeLessThan(CANAL_Z - 8);
        expect(Math.abs(f.x) < 30 && f.z < HALL_Z + 4).toBe(false);
        for (const l of lots)
          expect(Math.hypot(f.x - l.x, f.z - l.z)).toBeGreaterThanOrEqual(BLOCK_SPACING);
        for (const g of fillers)
          if (g !== f)
            expect(Math.hypot(f.x - g.x, f.z - g.z)).toBeGreaterThanOrEqual(BLOCK_SPACING);
      }
    });
  }

  it("is the same every time, with 4 to 6 storeys and fronts turned along an axis", () => {
    const lots = plazaLayout(city(5));
    expect(fillerLayout(lots)).toEqual(fillerLayout(lots));
    for (const f of fillerLayout(lots)) {
      expect([4, 5, 6]).toContain(f.storeys);
      expect(Math.abs(Math.sin(2 * f.rotY))).toBeLessThan(1e-9);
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
  it("leaves palette colours unchanged", () => {
    for (const hex of Object.values(PALETTE)) expect(nearest(hexToRgb(hex))).toEqual(hexToRgb(hex));
  });

  it("snaps any colour to a palette colour", () => {
    expect(PALETTE_RGB).toContainEqual(nearest([0.5, 0.5, 0.5]));
    expect(nearest([1, 1, 1])).toEqual(hexToRgb(PALETTE.glow));
    expect(nearest([0, 0, 0])).toEqual(hexToRgb(PALETTE.night));
  });
});

describe("fit and fovFor", () => {
  it("scales by a whole number and fills the box", () => {
    expect(fit(992, 598)).toEqual({ w: 496, h: 299, scale: 2 });
    expect(fit(300, 200)).toEqual({ w: 300, h: 200, scale: 1 });
    expect(fit(1920, 1080)).toEqual({ w: 480, h: 270, scale: 4 });
  });

  it("keeps the design's view on wide screens and widens it on narrow ones", () => {
    expect(fovFor(16 / 9)).toBe(40);
    const narrow = fovFor(0.7);
    expect(narrow).toBeGreaterThan(40);
    // The horizontal view it gives is exactly the minimum, 34 degrees.
    const h = 2 * Math.atan(Math.tan(((narrow / 2) * Math.PI) / 180) * 0.7);
    expect((h * 180) / Math.PI).toBeCloseTo(34, 6);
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
