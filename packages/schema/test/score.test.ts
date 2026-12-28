import { describe, expect, it } from "vitest";
import { BEAT, Score, ScoreContext, type Note, type Phrase, type Player } from "../src/score.ts";

const MAIN = "manyajainrkm/demo/app.py::main";
const HELPER = "manyajainrkm/demo/app.py::helper";

/** One bar: main plays two notes on a violin while the bass holds E. */
function validScore() {
  const players: Player[] = [
    { kind: "continuo", instrument: "bass" },
    { kind: "continuo", instrument: "harp" },
    { kind: "section", path: "src", instrument: "violin" },
  ];
  const phrases: Phrase[] = [
    {
      symbol: MAIN,
      role: "melody",
      reach: "entry",
      start: 0,
      length: 16,
      player: 2,
      letters: "main",
      devices: [],
    },
  ];
  const notes: Note[] = [
    { start: 0, length: 16, pitch: 40, velocity: 60, player: 0, phrase: null },
    { start: 0, length: 8, pitch: 64, velocity: 90, player: 2, phrase: 0 },
    { start: 8, length: 8, pitch: 71, velocity: 84, player: 2, phrase: 0 },
  ];
  return {
    scoreVersion: 3,
    repo: { owner: "manyajainrkm", name: "demo", commit: "a".repeat(40) },
    piece: "march" as const,
    key: { tonic: "D" as const, mode: "minor" as const },
    bpm: 120,
    barTicks: 16,
    facts: { functions: 2, decisions: 150, typicalLines: 9, starts: "script" as const },
    lengthTicks: 16,
    middle: null,
    layers: { fullness: 2, ci: "no-ci" as const },
    players,
    phrases,
    notes,
  };
}

function problems(value: unknown): string[] {
  const result = Score.safeParse(value);
  return result.success ? [] : result.error.issues.map((i) => i.message);
}

describe("Score", () => {
  it("accepts a consistent score", () => {
    expect(problems(validScore())).toEqual([]);
  });

  it("rejects fractions and unknown fields", () => {
    const s = validScore();
    expect(problems({ ...s, bpm: 120.5 })).not.toEqual([]);
    expect(problems({ ...s, notes: [{ ...s.notes[0], velocity: 59.5 }] })).not.toEqual([]);
    expect(problems({ ...s, generatedAt: "2026-12-15" })).not.toEqual([]);
  });

  it("requires whole bars", () => {
    expect(problems({ ...validScore(), lengthTicks: 20 })).toContain("not whole bars");
  });

  it("puts the bass and the harp first, and gives each folder one section", () => {
    const s = validScore();
    const [bass, harp, section] = s.players;
    expect(problems({ ...s, players: [section, bass, harp] })).toContain(
      "the continuo is not the first two",
    );
    expect(problems({ ...s, players: [bass, harp, section, section] })).toContain(
      "a folder with two sections",
    );
  });

  it("allows a beat only last, only with recent commits, and only on what it can strike", () => {
    const s = validScore();
    const players = [...s.players, { kind: "beat" as const }];
    const stroke = {
      start: 0,
      length: 2,
      pitch: BEAT.shaker,
      velocity: 40,
      player: 3,
      phrase: null,
    };
    const [bass, first, second] = s.notes;
    const played = { ...s, players, notes: [bass, first, stroke, second] };
    expect(problems(played)).toEqual([]);
    expect(problems({ ...played, layers: { ...s.layers, fullness: 0 } })).toContain(
      "a beat without commits",
    );
    const cowbell = { ...stroke, pitch: 56 };
    expect(problems({ ...played, notes: [bass, first, cowbell, second] })).toContain(
      "nothing to strike",
    );
    const [b, h, section] = s.players;
    expect(problems({ ...s, players: [b, h, { kind: "beat" }, section] })).toContain(
      "the beat is not last",
    );
  });

  it("lets only the theme play without a function, and only sections lead", () => {
    const s = validScore();
    const [main] = s.phrases;
    expect(problems({ ...s, phrases: [{ ...main, symbol: null }] })).toContain(
      "only the theme has no symbol",
    );
    expect(problems({ ...s, phrases: [{ ...main, player: 0 }] })).toContain("not led by a section");
  });

  it("rejects notes out of order or duplicated", () => {
    const s = validScore();
    const [bass, first, second] = s.notes;
    expect(problems({ ...s, notes: [second, bass, first] })).toContain("not sorted");
    expect(problems({ ...s, notes: [bass, first, first, second] })).toContain("duplicate");
  });

  it("keeps notes inside the score and inside their phrase", () => {
    const s = validScore();
    const [bass, first] = s.notes;
    const late = { ...first, start: 8, length: 16 };
    expect(problems({ ...s, notes: [bass, late] })).toContain("ends after the score");
    const shortPhrase = [{ ...s.phrases[0], length: 8 }];
    expect(problems({ ...s, phrases: shortPhrase, notes: [bass, late] })).toContain(
      "outside its phrase",
    );
  });

  it("lets only the continuo play outside a phrase", () => {
    const s = validScore();
    const [bass, first, second] = s.notes;
    expect(problems({ ...s, notes: [bass, { ...first, phrase: null }, second] })).toContain(
      "only sections play phrases",
    );
    expect(problems({ ...s, notes: [{ ...bass, phrase: 0 }, first, second] })).toContain(
      "only sections play phrases",
    );
  });

  it("rejects unknown players and phrases", () => {
    const s = validScore();
    const [bass, first, second] = s.notes;
    expect(problems({ ...s, notes: [bass, { ...first, player: 7 }, second] })).toContain(
      "unknown player",
    );
    expect(problems({ ...s, notes: [bass, { ...first, phrase: 3 }, second] })).toContain(
      "unknown phrase",
    );
  });

  it("sorts phrases by start, role, then symbol, and their devices", () => {
    const s = validScore();
    const a = { ...s.phrases[0], length: 8 };
    const b = { ...a, symbol: HELPER, role: "accompaniment" as const };
    expect(problems({ ...s, phrases: [b, a], notes: [] })).toContain("not sorted");
    expect(problems({ ...s, phrases: [a, b], notes: [] })).toEqual([]);
    const devices = [{ ...a, devices: ["unison", "canon"] }];
    expect(problems({ ...s, phrases: devices, notes: [] })).toContain("not sorted");
  });
});

describe("ScoreContext", () => {
  it("holds only what changes without a commit: the piece and its key come from the code", () => {
    const ctx = { commitsInWindow: 7, ci: { state: "failing", consecutiveFailures: 3 } };
    expect(ScoreContext.safeParse(ctx).success).toBe(true);
    expect(ScoreContext.safeParse({ ...ctx, bpm: 120 }).success).toBe(false);
  });
});
