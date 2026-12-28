import { describe, expect, it } from "vitest";
import type { Happening, Programme } from "../src/city/diva/show.ts";
import { between } from "../src/sound/evening.ts";
import { heel, shatter, splash, thunder } from "../src/sound/noises.ts";
import { tunesAt } from "../src/sound/tape.ts";

/** The same "random" numbers every time. */
function chance(seed = 7) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

describe("the city's own music while La Diva is there", () => {
  const from = { rising: 2.6, homeward: 60 } as Programme["from"];
  const at = (t: number, more = {}) => tunesAt({ from }, { t, settled: 0, warp: 0.5, ...more });

  it("plays untouched when she is not", () => {
    expect(tunesAt(null, { t: 0, settled: 0, warp: 0 })).toEqual({ on: true, warp: 0 }); // prettier-ignore
  });

  it("goes out of true while the hall glitches, and stops when she rises", () => {
    expect(at(1)).toEqual({ on: true, warp: 0.5 });
    expect(at(2.6).on).toBe(false);
    expect(at(30).on).toBe(false);
  });

  it("comes back once she has bowed", () => {
    expect(at(59.9).on).toBe(false);
    expect(at(60).on).toBe(true);
  });

  it("comes back while she only waits, though she is still there", () => {
    expect(at(30, { settled: 0.1 })).toEqual({ on: true, warp: 0 });
    expect(at(30, { settled: 1000 }).on).toBe(true);
  });
});

describe("what is heard as it happens", () => {
  const all = [1, 2, 2.05, 9].map((at): Happening => ({ kind: "foot", at, x: 0, z: 0, size: 1 }));

  it("sounds each thing once, however the frames fall", () => {
    const heard: number[] = [];
    let before = 0;
    for (let t = 0; t < 10; t += 0.017) {
      heard.push(...between(all, before, t).map((h) => h.at));
      before = t;
    }
    expect(heard).toEqual([1, 2, 2.05, 9]);
  });

  it("sounds nothing when the clock is moved by hand", () => {
    expect(between(all, 0, 5)).toEqual([]);
    expect(between(all, 5, 0)).toEqual([]);
  });
});

describe("heels, stone, water and thunder", () => {
  const made = {
    heel: heel(chance()),
    stone: shatter({ seconds: 2.4, pieces: 150, hard: 1 }, chance()),
    wood: shatter({ seconds: 1.5, pieces: 60, hard: 0.15 }, chance()),
    splash: splash(chance()),
    thunder: thunder(chance()),
  };
  it.each(Object.entries(made))("%s starts and ends in silence and never clips", (_, a) => {
    expect(a.every((v) => Number.isFinite(v) && Math.abs(v) <= 0.91)).toBe(true);
    expect(Math.abs(a[0] ?? 1)).toBeLessThan(0.01);
    expect(Math.abs(a.at(-1) ?? 1)).toBeLessThan(0.01);
    expect(Math.sqrt(a.reduce((m, v) => m + v * v, 0) / a.length)).toBeGreaterThan(0.01);
  });
});
