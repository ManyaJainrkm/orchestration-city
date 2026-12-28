import type { Incident } from "@orchestration-city/schema";
import { Matrix4, Quaternion, Vector3 } from "three";
import { afterEach, describe, expect, it } from "vitest";
import { advance, begin, drama, endsAt, LOOKING_ON, settle } from "../src/city/diva/drama.ts";
import { divaBody, microphone, SCALE } from "../src/city/diva/figure.ts";
import { lieOf, RISES } from "../src/city/diva/havoc.ts";
import { gap } from "../src/city/diva/march.ts";
import { Fall, memorialPieces, MENDS, type Lie } from "../src/city/diva/memorial.ts";
import { waiting, programme, show, stillsOf } from "../src/city/diva/show.ts";
import { songOf } from "../src/city/diva/song.ts";
import { bridgeSolids, MEMORIAL, RISE, toCity, type XZ } from "../src/city/diva/stage.ts";
import { stormAt } from "../src/city/diva/storm.ts";
import { MOST, tremorAt } from "../src/city/diva/tremor.ts";
import type { Thing } from "../src/city/kit.tsx";
import {
  CANAL_HALF_WIDTH,
  cityBlocks,
  distanceToCanal,
  type Lot,
  repoPlots,
  type Solid,
} from "../src/city/layout.ts";

/** A city of so many halls, with trees and street furniture wherever there is room. */
function cityOf(halls: number) {
  const lots = repoPlots(halls).map(
    (plot, i) => ({ ...plot, key: `a/r${String(i)}`, label: "r", href: "#", storeys: 4, weather: "rain", classified: false, kind: "hall" }) as unknown as Lot, // prettier-ignore
  );
  const solids: Solid[] = [...cityBlocks(lots), ...bridgeSolids()];
  const kinds = ["tree", "lamp", "bench", "kiosk", "tree", "small", "stall", "column"] as const;
  const things: Thing[] = [];
  for (let x = -70; x <= 90; x += 7)
    for (let z = -90; z <= 60; z += 7) {
      const kind = kinds[things.length % kinds.length] ?? "tree";
      const clear = solids.every((s) => gap(s, x, z) > 2) && distanceToCanal(x, z) > CANAL_HALF_WIDTH + 1.5; // prettier-ignore
      if (clear && Math.hypot(x - MEMORIAL.x, z - MEMORIAL.z) > 5)
        things.push({ kind, x, z, r: kind === "tree" ? 0.4 : 0.6, h: kind === "tree" ? 6 : 2.5 });
    }
  return { lots, solids, things };
}

/** Every third hall of a small city and a large one, each failing in its turn. */
const evenings = [3, 11, 30].flatMap((halls) => {
  const { lots, solids, things } = cityOf(halls);
  return lots
    .filter((_, i) => i % 3 === 0)
    .map((lot, i) => {
      const severity = (["brief", "serious", "severe"] as const)[i % 3] ?? "severe";
      const p = programme(songOf(null, severity), { lot, solids, things }, severity);
      return { name: `${lot.key} of ${String(halls)}`, p, solids, things };
    });
});
const one = evenings.at(-1) as (typeof evenings)[number];

/** Points every half metre along a way. */
const along = (way: readonly XZ[]): XZ[] =>
  way.slice(1).flatMap((b, i) => {
    const a = way[i] as XZ;
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 2));
    return Array.from({ length: n + 1 }, (_, k): XZ => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]); // prettier-ignore
  });

describe("her way through the streets", () => {
  it.each(evenings.map((e) => [e.name, e] as const))("never goes through a wall: %s", (_, e) => {
    const { p, solids } = e;
    for (const way of [p.there, p.home]) {
      const ends = [way[0], way.at(-1)] as [XZ, XZ];
      for (const [x, z] of along(way)) {
        const end = Math.min(...ends.map((q) => Math.hypot(q[0] - x, q[1] - z)));
        // She may stand closer to the hall she sings to than she would walk past one.
        if (end > 3) for (const s of solids) expect(gap(s, x, z)).toBeGreaterThan(1.2);
      }
    }
    for (const { to } of p.steps) {
      const [x, z] = toCity(to.at[0], to.at[2]);
      for (const s of solids) expect(gap(s, x, z)).toBeGreaterThan(0);
    }
  });

  it("begins in the canal and ends in it", () => {
    for (const { p } of evenings) {
      expect(distanceToCanal(...RISE)).toBeLessThan(CANAL_HALF_WIDTH);
      expect(distanceToCanal(...(p.home.at(-1) as XZ))).toBeLessThan(CANAL_HALF_WIDTH + 0.4);
    }
  });
});

describe("every moment of the evening", () => {
  const numbers = (v: unknown): number[] =>
    typeof v === "number" ? [v] : v && typeof v === "object" ? Object.values(v).flatMap(numbers) : []; // prettier-ignore

  it("has a pose, a storm and nothing that is not a number", () => {
    for (const { p } of evenings)
      for (let t = 0; t <= p.lasts; t += 0.37) {
        expect(numbers(show(p, t)).every(Number.isFinite)).toBe(true);
        expect(numbers(stormAt(p, t)).every(Number.isFinite)).toBe(true);
      }
  });

  it("follows from the one before: no foot jumps", () => {
    const { p } = one;
    // Looked at so closely that a jump of a hand's breadth would seem faster than any step.
    const dt = 0.002;
    let was = show(p, 0).pose;
    for (let t = dt; t <= p.lasts; t += dt) {
      const now = show(p, t).pose;
      for (const foot of ["footL", "footR"] as const) {
        const [a, b] = [was[foot].at, now[foot].at];
        const metres = SCALE * Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
        const stomps = Math.abs(t - p.breaks) < 0.2;
        if (metres / dt > (stomps ? 150 : 50)) throw new Error(`${foot} jumps at ${t.toFixed(2)}`);
      }
      was = now;
    }
  });

  it("has everything that happens in order, within the evening", () => {
    for (const { p } of evenings) {
      const at = p.happenings.map((h) => h.at);
      expect(at).toEqual([...at].sort((a, b) => a - b));
      expect(at[0]).toBeGreaterThan(0);
      expect(at.at(-1)).toBeLessThan(p.lasts);
    }
  });
});

describe("what she breaks", () => {
  it("knocks something over on the way", () => {
    const down = evenings.filter((e) => e.p.hits.some((h) => h.how === "topple" || h.how === "crush")); // prettier-ignore
    expect(down.length).toBeGreaterThan(evenings.length * 0.8);
  });

  it("all stands again before the evening is over", () => {
    const where = new Matrix4();
    for (const { p, things } of evenings)
      for (const h of p.hits) {
        expect(h.back).toBeGreaterThan(h.at);
        expect(h.back + RISES).toBeLessThan(p.lasts);
        expect(lieOf(h, things[h.i] as Thing, p.lasts, where)).toBe(false);
      }
  });

  it("puts every piece of the memorial back exactly where it was", () => {
    const pieces = memorialPieces();
    const fall = new Fall(pieces);
    const lie: Lie = { at: new Vector3(), turn: new Quaternion() };
    let moved = 0;
    pieces.forEach((piece, i) => {
      const home = new Vector3(...piece.at);
      if (fall.broken(i, 60, lie).at.distanceTo(home) > 0.3) moved++;
      expect(lie.at.y).toBeGreaterThanOrEqual(0);
      fall.mended(i, MENDS, lie);
      expect(lie.at.distanceTo(home)).toBeLessThan(1e-6);
      expect(Math.abs(lie.turn.w)).toBeCloseTo(1, 6);
    });
    expect(moved).toBeGreaterThan(pieces.length / 2);
  });
});

describe("the storm", () => {
  it("is not there before her, and has gone after her", () => {
    for (const { p } of evenings)
      for (const t of [0, p.lasts]) {
        const { shadow, ...rest } = stormAt(p, t);
        expect(shadow.dark).toBeCloseTo(0, 6);
        for (const v of [rest.storm, rest.glitch, rest.hall, rest.vortex, rest.falling, rest.flicker, rest.flash, rest.shock.force, rest.warp]) expect(v).toBeCloseTo(0, 6); // prettier-ignore
      }
  });

  it("never flashes more than three times in a second", () => {
    for (const { p } of evenings) {
      const peaks: number[] = [];
      let [a, b] = [0, 0];
      for (let t = 0; t <= p.lasts; t += 1 / 120) {
        const s = stormAt(p, t);
        const light = s.flash + s.flicker;
        if (b > 0.1 && b > a && b >= light) peaks.push(t);
        [a, b] = [b, light];
      }
      expect(peaks.length).toBeGreaterThan(0);
      for (const at of peaks) expect(peaks.filter((q) => q >= at && q < at + 1).length).toBeLessThanOrEqual(3); // prettier-ignore
    }
  });
});

describe("the ground under her", () => {
  const { p } = one;
  const [stomp, step] = [p.breaks, p.steps.find((s) => s.land > p.from.marching + 3)?.land ?? 0];
  const most = (from: number, x: number, z: number) =>
    Math.max(...Array.from({ length: 80 }, (_, i) => Math.abs(tremorAt(p.happenings, from + i * 0.01, x, z).nod))); // prettier-ignore

  it("is still until she comes, and between her steps", () => {
    expect(tremorAt(p.happenings, 0, 0, 30)).toEqual({ nod: 0, roll: 0 });
    expect(tremorAt(p.happenings, p.lasts, 0, 30)).toEqual({ nod: 0, roll: 0 });
  });

  it("shakes most when she stomps, and less the further away", () => {
    const near = most(stomp, MEMORIAL.x, MEMORIAL.z);
    expect(near).toBeGreaterThan(0.012);
    expect(near).toBeGreaterThan(2 * most(stomp, MEMORIAL.x + 45, MEMORIAL.z));
    const h = p.happenings.find((e) => e.at === step) ?? { x: 0, z: 0 };
    expect(most(step, h.x, h.z)).toBeLessThan(near);
  });

  it("never throws the picture about, wherever one stands", () => {
    for (const e of evenings)
      for (let t = 0; t < e.p.lasts; t += 0.03) {
        const { nod, roll } = tremorAt(e.p.happenings, t, ...e.p.hall.at);
        expect(Math.abs(nod)).toBeLessThanOrEqual(MOST);
        expect(Math.abs(roll)).toBeLessThanOrEqual(MOST);
      }
  });
});

describe("who is shown what", () => {
  const incident = { resolvedAt: null } as Incident;
  const { p } = one;
  afterEach(() => begin(null, null));
  const start = (mode: "arrival" | "stay" | "recovery" | "flashback", idle: number) => {
    begin({ incident, mode, synthetic: false }, p, [], idle);
    return drama.watching;
  };

  it("never takes the eyes of somebody who is walking about", () => {
    expect(start("arrival", 0)).toBe(false);
    expect(start("arrival", LOOKING_ON - 1)).toBe(false);
    expect(start("stay", 1e9)).toBe(false);
    expect(start("recovery", 1e9)).toBe(false);
  });

  it("shows her coming to whoever is only looking on, and what was asked for to anyone", () => {
    expect(start("arrival", LOOKING_ON)).toBe(true);
    expect(start("flashback", 0)).toBe(true);
  });

  it("gives the view back once she has sung it and waited a round, and lets her stay", () => {
    start("arrival", LOOKING_ON);
    expect(settle()).toBeNull();
    drama.t = waiting(p).again - 0.05;
    for (let k = 0; k < 40; k++) advance(0.1);
    expect(settle()).toBeNull();
    for (let k = 0; k < 40; k++) advance(0.1);
    expect(settle()?.mode).toBe("stay");
    expect(drama.watching).toBe(false);
    expect(settle()).toBeNull();
  });

  it("sings once and never again, however long she stays", () => {
    for (const mode of ["arrival", "stay"] as const) {
      start(mode, 0);
      let notes = 0;
      let before = drama.t - 1e-6;
      for (let k = 0; k < 6000; k++) {
        advance(0.1);
        notes += p.sung.filter((n) => n.at > before && n.at <= drama.t).length;
        before = drama.t;
      }
      const all = p.sung.filter((n) => n.at < p.from.staying).length;
      expect(notes).toBe(mode === "arrival" ? all : 0);
    }
  });

  it("stands still while she is paused, and goes on from there", () => {
    start("arrival", 0);
    for (let k = 0; k < 200; k++) advance(0.1);
    const { t } = drama;
    drama.paused = true;
    for (let k = 0; k < 200; k++) advance(0.1);
    expect(drama.t).toBe(t);
    expect(drama.settled).toBe(0);
    drama.paused = false;
    advance(0.1);
    expect(drama.t).toBeCloseTo(t + 0.1);
  });

  it("waits in a round whose end is its beginning", () => {
    const { again, until } = waiting(p);
    const [a, b] = [show(p, again).pose, show(p, until).pose];
    for (const part of ["hips", "turn", "chest", "head"] as const)
      a[part].forEach((v, i) => expect(Math.abs(v - (b[part][i] ?? 9))).toBeLessThan(0.02));
    for (const foot of ["footL", "footR"] as const) {
      a[foot].at.forEach((v, i) => expect(v).toBeCloseTo(b[foot].at[i] ?? 9, 5));
      expect(a[foot].tip).toBeCloseTo(b[foot].tip, 5);
    }
    expect(p.taps.every((at) => at > again && at < until)).toBe(true);
  });

  it("has its still pictures in order, each inside the evening it is of", () => {
    const fixed = { ...incident, resolvedAt: "2026-12-05T00:00:00Z" };
    for (const { p } of evenings) {
      const open = stillsOf(p, endsAt({ incident, mode: "flashback", synthetic: false }, p));
      const whole = stillsOf(p, endsAt({ incident: fixed, mode: "flashback", synthetic: false }, p)); // prettier-ignore
      for (const list of [open, whole]) expect(list).toEqual([...list].sort((a, b) => a - b));
      // Nothing is shown mended that is not.
      expect(open.every((t) => t < p.from.mending)).toBe(true);
      expect(open.length).toBe(7);
      expect(whole.length).toBe(9);
    }
  });
});

describe("what she costs", () => {
  it("is drawn with no more triangles than she was given", () => {
    const count = (g: ReturnType<typeof microphone>) => (g.index?.count ?? g.getAttribute("position").count) / 3; // prettier-ignore
    expect(count(divaBody()) + count(microphone())).toBeLessThan(13_000);
  });
});
