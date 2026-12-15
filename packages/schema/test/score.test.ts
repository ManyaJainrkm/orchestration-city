import { describe, expect, it } from "vitest";
import { Score, ScoreContext, type Note, type Phrase, type Player } from "../src/score.ts";

const MAIN = "manyajainrkm/demo/app.py::main";
const HELPER = "manyajainrkm/demo/app.py::helper";

/** One bar: main plays two notes on a violin while the continuo holds E. */
function validScore() {
  const players: Player[] = [
    { kind: "continuo", detuneCents: 0 },
    { kind: "file", path: "app.py", detuneCents: 0 },
  ];
  const phrases: Phrase[] = [
    { symbol: MAIN, role: "melody", reach: "entry", start: 0, length: 16, devices: [] },
  ];
  const notes: Note[] = [
    { start: 0, length: 8, pitch: 64, velocity: 90, voice: "violin1", player: 1, phrase: 0 },
    { start: 0, length: 16, pitch: 40, velocity: 60, voice: "bass", player: 0, phrase: null },
    { start: 8, length: 8, pitch: 71, velocity: 84, voice: "violin1", player: 1, phrase: 0 },
  ];
  return {
    scoreVersion: 1,
    repo: { owner: "manyajainrkm", name: "demo", commit: "a".repeat(40) },
    bpm: 120,
    lengthTicks: 16,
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

  it("detunes players only while CI is failing", () => {
    const s = validScore();
    const detuned = s.players.map((p) => ({ ...p, detuneCents: p.kind === "file" ? 12 : 0 }));
    expect(problems({ ...s, players: detuned })).toContain("detuned while CI is no-ci");
    const failing = { ...s, players: detuned, layers: { fullness: 2, ci: "failing" } };
    expect(problems(failing)).toEqual([]);
  });

  it("puts the continuo first and the back desk last", () => {
    const s = validScore();
    const [continuo, file] = s.players;
    expect(problems({ ...s, players: [file, continuo] })).toContain(
      "the first player is not the continuo",
    );
    const desk = { kind: "back-desk", detuneCents: 0 };
    expect(problems({ ...s, players: [continuo, desk, file] })).toContain(
      "the back desk is not last",
    );
  });

  it("rejects notes out of order or duplicated", () => {
    const s = validScore();
    const [first, bass, second] = s.notes;
    expect(problems({ ...s, notes: [second, first, bass] })).toContain("not sorted");
    expect(problems({ ...s, notes: [first, first, bass, second] })).toContain("duplicate");
  });

  it("keeps notes inside the score and inside their phrase", () => {
    const s = validScore();
    const [first, bass] = s.notes;
    const late = { ...first, start: 8, length: 16 };
    expect(problems({ ...s, notes: [bass, late] })).toContain("ends after the score");
    const shortPhrase = [{ ...s.phrases[0], length: 8 }];
    expect(problems({ ...s, phrases: shortPhrase, notes: [bass, late] })).toContain(
      "outside its phrase",
    );
  });

  it("lets only the continuo play outside a phrase", () => {
    const s = validScore();
    const [first, bass, second] = s.notes;
    expect(problems({ ...s, notes: [{ ...first, phrase: null }, bass, second] })).toContain(
      "only the continuo plays outside a phrase",
    );
    expect(problems({ ...s, notes: [first, { ...bass, phrase: 0 }, second] })).toContain(
      "only the continuo plays outside a phrase",
    );
  });

  it("rejects unknown players and phrases", () => {
    const s = validScore();
    const [first, bass, second] = s.notes;
    expect(problems({ ...s, notes: [{ ...first, player: 7 }, bass, second] })).toContain(
      "unknown player",
    );
    expect(problems({ ...s, notes: [{ ...first, phrase: 3 }, bass, second] })).toContain(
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
  it("accepts the hall's daily facts and rejects a major key", () => {
    const ctx = {
      key: { tonic: "E", mode: "minor" },
      bpm: 120,
      commitsInWindow: 7,
      ci: { state: "failing", consecutiveFailures: 3 },
    };
    expect(ScoreContext.safeParse(ctx).success).toBe(true);
    const major = { ...ctx, key: { tonic: "E", mode: "major" } };
    expect(ScoreContext.safeParse(major).success).toBe(false);
  });
});
