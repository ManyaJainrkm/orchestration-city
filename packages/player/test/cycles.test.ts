import { describe, expect, it } from "vitest";
import { cycleAt, laid, loudnessAlong, marksIn } from "../src/index.ts";

const RATE = 24000;
/** A plain voice: a strong first partial and two weak ones, with a slow slide in it. */
const voice = (hertz: (t: number) => number, seconds = 1) => {
  let turn = 0;
  return Float32Array.from({ length: seconds * RATE }, (_, i) => {
    turn += hertz(i / RATE) / RATE;
    const a = 2 * Math.PI * turn;
    return 0.5 * Math.cos(a) + 0.08 * Math.cos(2 * a) + 0.01 * Math.cos(3 * a);
  });
};
/** How high a sound is, by counting where it goes up through nothing. */
const heard = (x: Float32Array, from = 0.2, to = 0.8) => {
  const ups: number[] = [];
  for (let i = Math.round(from * RATE); i < to * RATE; i++) {
    const [a, b] = [x[i] ?? 0, x[i + 1] ?? 0];
    if (a < 0 && b >= 0) ups.push(i + a / (a - b));
  }
  return (RATE * (ups.length - 1)) / ((ups.at(-1) ?? 0) - (ups[0] ?? 0));
};
const cents = (a: number, b: number) => 1200 * Math.log2(a / b);

describe("finding the cycles of a voice", () => {
  it("finds each one once, on a held note and on a slide", () => {
    for (const hertz of [() => 440, (t: number) => 330 + 200 * t]) {
      const x = voice(hertz);
      const marks = marksIn(x, RATE, 0.05, 0.95, (t) => hertz(t) * 1.04);
      marks.forEach((m, i) => {
        if (i > 1 && i < marks.length - 2)
          expect(Math.abs(cents(1 / cycleAt(marks, i), hertz(m)))).toBeLessThan(12);
      });
    }
  });
});

describe("another pitch", () => {
  const x = voice(() => 440);
  const cycles = { samples: x, rate: RATE, marks: marksIn(x, RATE, 0.02, 0.98, () => 440) };

  it("is the one asked for, from a fourth lower to an octave higher", () => {
    for (const steps of [-5, -1, 0, 3, 7, 12]) {
      const want = 440 * 2 ** (steps / 12);
      for (const colour of [0, 0.5]) {
        const out = laid(cycles, 1, () => want, (t) => 0.1 + 0.8 * t, colour); // prettier-ignore
        expect(Math.abs(cents(heard(out), want))).toBeLessThan(4);
      }
    }
  });

  it("leaves a sound alone when its own pitch is asked for", () => {
    // Laid out from its eleventh cycle on, it is the recording from there on.
    const from = cycles.marks[10] ?? 0;
    const out = laid(cycles, 0.8, () => 440, (t) => from + t); // prettier-ignore
    const at = Math.round(from * RATE);
    for (let i = 480; i < 0.7 * RATE; i += 97)
      expect(Math.abs((out[i] ?? 0) - (x[at + i] ?? 0))).toBeLessThan(0.06);
  });

  it("can last longer than the recording", () => {
    const out = laid(cycles, 3, () => 500, (t) => 0.1 + 0.25 * t); // prettier-ignore
    const loud = loudnessAlong(out, RATE, 0.05);
    for (let i = RATE / 2; i < 2.5 * RATE; i += 500) expect(loud[i]).toBeGreaterThan(0.2);
  });

  it("is silent when there is nothing to lay out", () => {
    const out = laid({ samples: x, rate: RATE, marks: [] }, 0.1, () => 440, (t) => t); // prettier-ignore
    expect(out.every((v) => v === 0)).toBe(true);
  });
});
