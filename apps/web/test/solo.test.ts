import { describe, expect, it } from "vitest";
import { BAR, BEAT, songOf } from "../src/city/diva/song.ts";
import { type LeadNote, SOLO_BARS, soloTo, under, UNDER_SOLO } from "../src/sound/solo.ts";

/** Every note she may hold at the end of it (song.ts). */
const HIGHS = Array.from({ length: 12 }, (_, i) => 75 + i);
const LOW = 0;
/** The solo as steps above its low tonic. */
const steps = soloTo(24 + LOW).map((n) => ({ ...n, up: n.pitch - LOW, beat: n.at / BEAT }));
const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;
const within = (up: number) => ((up % 12) + 12) % 12;

/** Each half bar's chord, with the seventh where it is a dominant or she passes through it. */
const CHORD: Record<number, readonly number[]> = {
  0: [0, 3, 7, 10],
  10: [10, 2, 5],
  8: [8, 0, 3],
  7: [7, 11, 2, 5, 8],
  5: [5, 8, 0],
  1: [1, 5, 8],
};
const chordAt = (beat: number) => CHORD[UNDER_SOLO[Math.floor(beat / 2 + 1e-6)] ?? 0] ?? [];
const fits = (n: { up: number; beat: number }, beat = n.beat) => chordAt(beat).includes(within(n.up)); // prettier-ignore

describe("the guitar solo", () => {
  it("fills its eight bars, one note at a time and without a hole", () => {
    let end = 0;
    for (const n of steps) {
      expect(n.at).toBeCloseTo(end);
      end = n.at + n.lasts;
    }
    expect(end).toBeCloseTo(SOLO_BARS * BAR);
  });

  it("has a note of the chord on every beat, or one that leans on it a step away", () => {
    for (const [i, n] of steps.entries()) {
      if (!near(n.beat, Math.round(n.beat)) || fits(n)) continue;
      const next = steps[i + 1];
      expect(next && fits(next)).toBe(true);
      expect(Math.abs((next?.up ?? 99) - n.up)).toBeLessThanOrEqual(2);
    }
  });

  it("holds nothing that is not in the chord", () => {
    for (const n of steps) if (n.lasts > BEAT / 2 + 1e-6) expect(fits(n)).toBe(true);
  });

  it("stays in the key: the leading note only on the fifth, the flat second only on its own chord", () => {
    for (const n of steps) {
      const root = UNDER_SOLO[Math.floor(n.beat / 2 + 1e-6)];
      const step = within(n.up);
      const minor = [0, 2, 3, 5, 7, 8, 10];
      expect([...minor, 11, 1]).toContain(step);
      if (step === 11) expect(root).toBe(7);
      if (step === 1) expect(root).toBe(1);
      // Never the flat seventh and the leading note over the same chord.
      if (root === 7) expect(step).not.toBe(10);
    }
  });

  it("resolves the leading note, and leaves the last one to her", () => {
    steps.forEach((n, i) => {
      if (within(n.up) !== 11) return;
      const next = steps[i + 1];
      // Up into the tonic, or on down the line it is part of.
      if (next) expect([1, -3, -4]).toContain(next.up - n.up);
    });
    for (const high of HIGHS) expect(soloTo(high).at(-1)?.pitch).toBe(high - 1);
  });

  it("answers every wide leap by turning back, or by going on through the chord", () => {
    steps.forEach((n, i) => {
      const [next, after] = [steps[i + 1], steps[i + 2]];
      if (!next || !after) return;
      const leap = next.up - n.up;
      expect(Math.abs(leap)).toBeLessThanOrEqual(12);
      if (Math.abs(leap) > 7 && Math.sign(after.up - next.up) === Math.sign(leap))
        expect(fits(next) && fits(after)).toBe(true);
    });
  });

  it("is made of her own tune: the end of it, four times over, in the same rhythm", () => {
    const { hall, tonic } = songOf(null);
    const sung = hall.flatMap((l) => l.notes.map((n) => n.pitch - tonic));
    const at = sung.lastIndexOf(12);
    expect(sung.slice(at, at + 4)).toEqual([12, 10, 8, 7]);
    const figure = (bar: number) => steps.filter((n) => n.beat >= bar * 4 - 1e-6 && n.beat < bar * 4 + 3 - 1e-6); // prettier-ignore
    expect(figure(0).map((n) => n.up)).toEqual([12, 10, 8, 7]);
    for (const bar of [0, 1, 2, 6]) {
      const notes = figure(bar);
      expect(notes.map((n) => Math.round((n.beat - bar * 4) * 100) / 100)).toEqual([
        0, 1.5, 1.75, 2,
      ]);
      const falls = notes.slice(1).map((n, i) => (notes[i]?.up ?? 0) - n.up);
      expect(falls[0]).toBeLessThanOrEqual(2);
      expect(falls[1]).toBeLessThanOrEqual(2);
      expect(falls.every((f) => f > 0)).toBe(true);
    }
  });

  it("climbs: its highest long note is near its end, and its fastest bar is its last", () => {
    const long = steps.filter((n) => n.lasts > BEAT);
    expect(long.at(-1)?.up).toBe(Math.max(...long.map((n) => n.up)));
    const inBar = (b: number) => steps.filter((n) => Math.floor(n.beat / 4 + 1e-6) === b).length;
    const counts = Array.from({ length: SOLO_BARS }, (_, b) => inBar(b));
    expect(Math.max(...counts)).toBe(counts.at(-1));
  });
});

describe("the second voice under her long note", () => {
  it("is a third to a sixth under her, and moves by step or by a third", () => {
    const line = under(24);
    line.forEach((n, i) => {
      expect([4, 5, 7, 9]).toContain(24 - n.pitch);
      const next = line[i + 1];
      if (next) expect(Math.abs(next.pitch - n.pitch)).toBeLessThanOrEqual(3);
    });
    expect(line.reduce((sum, n) => sum + n.lasts, 0)).toBeCloseTo(3 * BAR + 3 * BEAT);
  });
});

// ---------------------------------------------------------------- can it be played?

const STRINGS = [40, 45, 50, 55, 59, 64];
const FRETS = 24;
interface Hold {
  string: number;
  /** The fret under the first finger. */
  hand: number;
  cost: number;
}
/**
 * Whether two hands could do it: a string and a fret for every note, with the left hand
 * spanning five frets, moving no faster than a hand does, and the pick crossing no more than
 * one string at speed. The cheapest way through the whole solo, or null if there is none.
 */
function fingering(notes: readonly LeadNote[]): number | null {
  let ways: Hold[] = [{ string: 2, hand: 7, cost: 0 }];
  let since = 9;
  for (const n of notes) {
    const next: Hold[] = [];
    STRINGS.forEach((open, string) => {
      const fret = n.pitch - open;
      if (fret < 1 || fret > FRETS) return;
      const spans = fret >= 12 ? 5 : 4;
      // A tapped note is the right hand's: the left stays where it is, at most an octave under.
      const hands = n.by === "tap"
        ? Array.from({ length: 12 }, (_, i) => fret - 1 - i)
        : Array.from({ length: spans + 1 }, (_, i) => fret - i); // prettier-ignore
      for (const hand of hands) {
        if (hand < 1) continue;
        let best = Infinity;
        for (const w of ways) {
          const moves = Math.abs(hand - w.hand);
          const crosses = Math.abs(string - w.string);
          if (moves > 1 + since * 30 || (since < 0.09 && crosses > 1) || crosses > 1 + since * 12) continue; // prettier-ignore
          best = Math.min(best, w.cost + moves + 0.3 * crosses);
        }
        if (best < Infinity) next.push({ string, hand, cost: best });
      }
    });
    if (!next.length) return null;
    ways = next;
    since = n.lasts;
  }
  return Math.min(...ways.map((w) => w.cost));
}

describe("playing the solo", () => {
  it("is possible for two hands on a guitar with 24 frets, in every key", () => {
    for (const high of HIGHS) {
      const notes = soloTo(high);
      expect(Math.min(...notes.map((n) => n.pitch))).toBeGreaterThanOrEqual(40);
      expect(Math.max(...notes.map((n) => n.pitch))).toBeLessThanOrEqual(64 + FRETS);
      expect(fingering(notes)).not.toBeNull();
    }
  });

  it("would be called impossible if it were", () => {
    const wild = [40, 76, 45, 81, 41, 79].map((pitch, i): LeadNote => ({ at: i * 0.075, lasts: 0.075, pitch, by: "pick" })); // prettier-ignore
    expect(fingering(wild)).toBeNull();
  });

  it("is hard: over thirteen notes a second at its fastest, and ten for bars on end", () => {
    const fastest = Math.max(...steps.map((n) => 1 / n.lasts));
    expect(fastest).toBeGreaterThan(13);
    // Faster than about sixteen nobody picks clean.
    expect(fastest).toBeLessThan(16);
    const middle = steps.filter((n) => n.beat >= 16 - 1e-6 && n.beat < 24 - 1e-6);
    expect(middle.length / (2 * BAR)).toBeGreaterThanOrEqual(10 - 1e-6);
  });

  it("begins and ends on notes long enough to be sung along to", () => {
    expect(steps.filter((n) => n.lasts >= BEAT - 1e-6).length).toBeGreaterThanOrEqual(9);
  });
});
