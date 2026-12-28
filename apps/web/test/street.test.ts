import { describe, expect, it } from "vitest";
import { CANAL } from "../src/city/layout.ts";
import { concertKey, EARSHOT, throughDoors } from "../src/sound/concerts.ts";
import { footfalls, heardFrom, nearestWater } from "../src/sound/street.ts";
import { accordion, guitar, RATE, step, waltzBeats, water } from "../src/sound/textures.ts";

/** The same "random" numbers every time. */
function chance(seed = 7) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
const peak = (a: Float32Array) => a.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
const rms = (a: Float32Array) => Math.sqrt(a.reduce((m, v) => m + v * v, 0) / a.length);
/** The biggest jump between two neighbouring samples, the loop's seam included. */
const jump = (a: Float32Array, from = 0, to = a.length) => {
  let most = 0;
  for (let i = from; i < to; i++)
    most = Math.max(most, Math.abs((a[(i + 1) % a.length] ?? 0) - (a[i % a.length] ?? 0)));
  return most;
};

describe("the city's own sounds", () => {
  const fountain = water({ seconds: 6, low: 500, high: 3800, drops: 260 }, chance());

  it("makes water that never clips and goes round without a click", () => {
    expect(fountain).toHaveLength(6 * RATE);
    expect(peak(fountain)).toBeLessThanOrEqual(0.801);
    expect(rms(fountain)).toBeGreaterThan(0.05);
    const inside = jump(fountain, 1000, 60000);
    expect(jump(fountain, fountain.length - 3, fountain.length + 3)).toBeLessThanOrEqual(inside);
  });

  it("is the same for the same random numbers", () => {
    expect(water({ seconds: 6, low: 500, high: 3800, drops: 260 }, chance())).toEqual(fountain);
  });

  it("makes steps that are a dull thud and roll off, with nothing that clicks or rings", () => {
    for (const seed of [7, 99, 1234]) {
      const one = step(chance(seed));
      // The power at one frequency (Goertzel's algorithm), each worked out once.
      const power = (hertz: number) => {
        const turn = 2 * Math.cos((2 * Math.PI * hertz) / RATE);
        let [a, b] = [0, 0];
        for (const v of one) [a, b] = [v + turn * a - b, a];
        return a * a + b * b - turn * a * b;
      };
      const powers = new Map<number, number>();
      for (let f = 40; f < 6000; f += 20) powers.set(f, power(f));
      const share = (from: number, to: number) =>
        [...powers].reduce((sum, [f, v]) => (f >= from && f < to ? sum + v : sum), 0);
      const all = share(40, 6000);
      expect(share(1000, 6000) / all).toBeLessThan(0.03);
      expect(share(120, 1000) / all).toBeGreaterThan(0.75);
      // The sole comes down after the heel: a tenth of a second on, it is still heard.
      const at = (t: number) => rms(one.slice(t * RATE, (t + 0.02) * RATE));
      expect(at(0.09) / at(0)).toBeGreaterThan(0.08);
      expect(at(0.09)).toBeLessThan(at(0));
    }
  });

  it("makes steps that start and end in silence", () => {
    const one = step(chance());
    expect(one[0]).toBeCloseTo(0, 9);
    expect(Math.abs(one.at(-1) ?? 1)).toBeLessThan(0.01);
    expect(peak(one)).toBeCloseTo(0.8, 2);
    expect(one).not.toEqual(step(chance(99)));
  });

  it("writes a waltz whose tune and chords end together", () => {
    expect(waltzBeats.tune).toBe(waltzBeats.chords);
    for (const tune of [accordion(), guitar(chance())]) {
      expect(peak(tune)).toBeLessThanOrEqual(0.801);
      expect(rms(tune)).toBeGreaterThan(0.03);
      expect(tune.length / RATE).toBeGreaterThan(15);
    }
  });
});

describe("where a sound comes from", () => {
  const at = { x: 0, z: 0, heading: 0 };
  const source = { x: 0, z: 6, loud: 0.4, half: 6 };

  it("is loudest beside it, half at its half distance and gone far away", () => {
    expect(heardFrom({ ...at, z: 6 }, source).gain).toBeCloseTo(0.4);
    expect(heardFrom(at, source).gain).toBeCloseTo(0.2);
    expect(heardFrom({ ...at, z: -60 }, source).gain).toBe(0);
  });

  it("is on the side it lies, as the visitor faces", () => {
    // Facing +z, +x is on the left.
    const left = heardFrom(at, { ...source, x: 8, z: 0 }).pan;
    expect(left).toBeLessThan(-0.5);
    expect(heardFrom({ ...at, heading: Math.PI }, { ...source, x: 8, z: 0 }).pan).toBeCloseTo(
      -left,
    );
    expect(heardFrom(at, source).pan).toBeCloseTo(0);
  });

  it("finds the nearest point of the canal", () => {
    const [a, b] = [CANAL[2], CANAL[3]];
    if (!a || !b) throw new Error("the canal has bends");
    const mid = { x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, heading: 0 };
    const w = nearestWater(mid, CANAL);
    expect(Math.hypot(w.x - mid.x, w.z - mid.z)).toBeLessThan(0.01);
  });

  it("hears two steps in each full turn of the walk, forwards or back", () => {
    const steps = (from: number, to: number) => {
      let n = 0;
      const by = (to - from) / 400;
      for (let i = 0; i < 400; i++) n += footfalls(from + by * i, from + by * (i + 1));
      return n;
    };
    expect(steps(0, Math.PI * 20)).toBe(20);
    expect(steps(0, -Math.PI * 20)).toBe(20);
    expect(footfalls(1, 1)).toBe(0);
  });
});

describe("a hall's music in the street", () => {
  it("grows louder and clearer toward the doors, and is gone out of earshot", () => {
    let last = throughDoors(EARSHOT + 1);
    expect(last.loud).toBe(0);
    for (let m = EARSHOT - 0.5; m >= 0; m -= 0.5) {
      const now = throughDoors(m);
      expect(now.loud).toBeGreaterThan(last.loud);
      expect(now.open).toBeGreaterThanOrEqual(last.open);
      last = now;
    }
    // Even at the gates it is softer and duller than inside.
    expect(last.loud).toBeLessThan(0.7);
    expect(last.open).toBeLessThan(0.6);
  });

  it("knows one hall of one city from another", () => {
    const r = { owner: "O", name: "R" };
    expect(concertKey(null, r)).toBe(":o/r");
    expect(concertKey("o", r)).not.toBe(concertKey(null, r));
  });
});
