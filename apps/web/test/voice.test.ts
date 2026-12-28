import { describe, expect, it } from "vitest";
import { songOf, type Sung } from "../src/city/diva/song.ts";
import list from "../src/sound/voice.json";
import { loudAt, phrasesOf, pieceFor, type Piece, pitchAt, recordingOf, sing, STEP } from "../src/sound/voice.ts"; // prettier-ignore

const RATE = 16000;
const n = (at: number, lasts: number, pitch: number, cents = 0): Sung => ({ at, lasts, pitch, cents, vowel: "a" }); // prettier-ignore
const cents = (a: number, b: number) => 1200 * Math.log2(a / b);
const hertz = (note: number) => 440 * 2 ** ((note - 69) / 12);

/** How high a sound is between two moments, by counting where it goes up through nothing. */
const heard = (x: Float32Array, from: number, to: number) => {
  const ups: number[] = [];
  for (let i = Math.round(from * RATE); i < to * RATE; i++) {
    const [a, b] = [x[i] ?? 0, x[i + 1] ?? 0];
    if (a < 0 && b >= 0) ups.push(i + a / (a - b));
  }
  return (RATE * (ups.length - 1)) / ((ups.at(-1) ?? 0) - (ups[0] ?? 0));
};

/** Somebody who can hum two notes, one after the other. */
const pieces: Piece[] = [66, 72].map((note, i) => ({
  from: 0.1 + i,
  to: 0.9 + i,
  pitch: Array.from({ length: 0.8 / STEP + 1 }, () => hertz(note)),
}));
const raw = Float32Array.from({ length: 2 * RATE }, (_, i) => {
  const f = hertz(i < RATE ? 66 : 72);
  const a = (2 * Math.PI * f * i) / RATE;
  return 0.3 * Math.cos(a) + 0.03 * Math.cos(2 * a);
});

describe("her phrases", () => {
  it("join what has no breath between it, and lose nothing", () => {
    const phrases = phrasesOf([n(1, 0.5, 60), n(1.52, 0.5, 62), n(2.6, 0.3, 64)]);
    expect(phrases.map((p) => [p.at, p.notes.length])).toEqual([[1, 2], [2.6, 1]]); // prettier-ignore
    expect(phrases[0]?.notes[1]?.at).toBeCloseTo(0.52);
    const { verse } = songOf(null);
    for (const line of verse)
      expect(phrasesOf(line.notes).flatMap((p) => p.notes).length).toBe(line.notes.length);
  });

  it("are one breath a line, short enough for a pair of lungs", () => {
    for (const line of songOf(null).verse) {
      const breaths = phrasesOf(line.notes);
      expect(breaths.length).toBe(1);
      expect(breaths[0]?.lasts).toBeLessThan(5);
    }
  });
});

describe("how she sings them", () => {
  const phrase = phrasesOf([n(0, 0.6, 67), n(0.6, 1.4, 72, 10), n(2, 0.5, 72)])[0];
  if (!phrase) throw new Error("no phrase");

  it("scoops up into the first note and slides to the next", () => {
    expect(pitchAt(phrase, 0)).toBeLessThan(66);
    expect(pitchAt(phrase, 0.3)).toBeCloseTo(67);
    const between = pitchAt(phrase, 0.62);
    expect(between).toBeGreaterThan(67);
    expect(between).toBeLessThan(72.1);
    expect(pitchAt(phrase, 0.75)).toBeCloseTo(72.1);
  });

  it("holds before the vibrato, which never leaves the note", () => {
    for (let t = 0.75; t < 1.98; t += 0.01)
      expect(Math.abs(pitchAt(phrase, t) - 72.1)).toBeLessThan(0.5);
  });

  it("begins and ends in silence, and is never silent on a note", () => {
    expect(loudAt(phrase, 0)).toBe(0);
    expect(loudAt(phrase, phrase.lasts)).toBeCloseTo(0);
    for (let t = 0.08; t < 2.4; t += 0.01) expect(loudAt(phrase, t)).toBeGreaterThan(0.1);
    // The same note twice is heard as two.
    expect(loudAt(phrase, 1.98)).toBeLessThan(0.5 * loudAt(phrase, 1.6));
  });

  it("sounds the notes asked for, out of a recording of others", () => {
    const voice = recordingOf(raw, RATE, pieces);
    expect(voice.pieces.map((p) => Math.round(p.note))).toEqual([66, 72]);
    const out = sing(phrase, voice);
    expect(Math.abs(cents(heard(out, 0.2, 0.5), hertz(67)))).toBeLessThan(8);
    expect(Math.abs(cents(heard(out, 0.75, 0.88), hertz(72.1)))).toBeLessThan(12);
    expect(out.every(Number.isFinite)).toBe(true);
    expect(Math.max(...out.map(Math.abs))).toBeLessThan(1);
  });
});

describe("the owner's recording", () => {
  it("is cut into stretches that are each one held note", () => {
    expect(list.length).toBeGreaterThan(12);
    for (const p of list) {
      expect(p.to - p.from).toBeGreaterThan(0.43);
      expect(Math.abs((p.pitch.length - 1) * STEP - (p.to - p.from))).toBeLessThan(0.03);
      expect(Math.abs(cents(Math.max(...p.pitch), Math.min(...p.pitch)))).toBeLessThanOrEqual(151);
    }
  });

  it("has a stretch near every note of her song, in every key", () => {
    const own = list.map((p) => {
      const middle = [...p.pitch].sort((a, b) => a - b)[p.pitch.length >> 1] ?? 440;
      return { from: p.from, to: p.to, note: 69 + 12 * Math.log2(middle / 440), glides: 0 };
    });
    for (let tonic = 58; tonic < 70; tonic++)
      for (const up of [0, 2, 3, 5, 7, 8, 10, 12]) {
        const piece = pieceFor(own, { pitch: tonic + up, lasts: 0.6 });
        expect(Math.abs((piece?.note ?? 0) - tonic - up)).toBeLessThan(6.5);
      }
  });
});
