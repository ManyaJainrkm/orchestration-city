import { compile } from "@orchestration-city/compiler";
import { CodebaseIR, type Note, type Score } from "@orchestration-city/schema";
import { describe, expect, it } from "vitest";
import { control, excerpt } from "../src/clips.ts";
import { pick, plan, type Orchestra } from "../src/plan.ts";
import { parseSfz } from "../src/sfz.ts";

const SFZ = String.raw`<control>
default_path=Strings\Viola Section\spic\
<global>
ampeg_release=3
<group> //Begin Group 1
seq_length=2
seq_position=1
<region>
sample=a_rr1.wav
lokey=57
hikey=60
pitch_keycenter=59
lovel=0
hivel=62
volume=20
<region>
sample=b_rr1.wav
lokey=57
hikey=60
pitch_keycenter=59
lovel=63
hivel=127
volume=6
<group> //Begin Group 2
seq_length=2
seq_position=2
<region>
sample=b_rr2.wav
lokey=57
hikey=60
pitch_keycenter=59
lovel=63
hivel=127
volume=6
`;

describe("sfz", () => {
  it("reads folder, release, round robins and regions", () => {
    const inst = parseSfz(SFZ);
    expect(inst).toMatchObject({ folder: "Strings/Viola Section/spic", release: 3, seqLength: 2 });
    expect(inst.regions.map((r) => [r.sample, r.seq, r.lovel, r.volumeDb])).toEqual([
      ["a_rr1.wav", 1, 0, 20],
      ["b_rr1.wav", 1, 63, 6],
      ["b_rr2.wav", 2, 63, 6],
    ]);
  });

  it("picks by key, velocity layer and round robin, else the nearest root", () => {
    const inst = parseSfz(SFZ);
    expect(pick(inst, 58, 40, 1).sample).toBe("a_rr1.wav");
    expect(pick(inst, 58, 90, 1).sample).toBe("b_rr1.wav");
    expect(pick(inst, 58, 90, 2).sample).toBe("b_rr2.wav");
    expect(pick(inst, 72, 90, 1).sample).toBe("b_rr1.wav"); // out of range: nearest root key
  });
});

/** A one-repo score from a tiny IR: main calls a looping helper. */
function score(): Score {
  const P = "o/r/m.py::";
  const sym = (q: string, lines: number, loops = 0) => ({
    id: P + q,
    kind: q === "<module>" ? "module" : "function",
    parent: q === "<module>" ? null : P + "<module>",
    lines: { start: 1, end: 1 },
    metrics: { lines, branches: 1, loops, maxNesting: 0 },
    calls: { external: 0, unresolvable: 0 },
    fingerprint: null,
    authorship: { ownerLines: lines, template: false },
  });
  const ir = CodebaseIR.parse({
    irVersion: 1,
    repo: { owner: "o", name: "r", commit: "c".repeat(40) },
    files: [{ path: "m.py", status: "analyzed", language: "python", lines: 35 }],
    symbols: [sym("<module>", 1), sym("helper", 20, 2), sym("main", 14)],
    calls: [{ kind: "resolved", from: P + "main", to: P + "helper", via: "call", count: 1 }],
    entryPoints: [{ symbol: P + "main", kind: "script", rule: "py-main-function" }],
  });
  return compile(ir, {
    key: { tonic: "E", mode: "minor" },
    bpm: 120,
    commitsInWindow: 20,
    ci: { state: "failing", consecutiveFailures: 1 },
  });
}

const one = (folder: string, keycenter: number) => ({
  folder,
  release: 0.8,
  seqLength: 1,
  regions: [
    { sample: "s.wav", lokey: 0, hikey: 127, keycenter, lovel: 0, hivel: 127, volumeDb: 0, seq: 0 },
  ],
});
const ORCHESTRA: Orchestra = {
  violin: one("vln", 64),
  viola: one("vla", 60),
  violaShort: one("vla-spic", 60),
  cello: one("vc", 48),
  bass: one("cb", 40),
};

describe("plan", () => {
  it("turns ticks into seconds, pitch and detune into a playback rate, velocity into gain", () => {
    const s = score();
    const triggers = plan(s, ORCHESTRA);
    expect(triggers).toHaveLength(s.notes.length);
    s.notes.forEach((n, i) => {
      const t = triggers[i];
      expect(t?.time).toBeCloseTo(n.start * 0.125);
      expect(t?.hold).toBeCloseTo(n.length * 0.125);
      expect(t?.gain).toBeCloseTo((n.velocity / 127) ** 2);
    });
    const melody = s.notes.findIndex((n) => n.voice === "violin1");
    const n = s.notes[melody] as Note;
    const cents = s.players[n.player]?.detuneCents ?? 0;
    expect(cents).not.toBe(0); // CI is failing
    expect(triggers[melody]?.rate).toBeCloseTo(2 ** ((n.pitch + cents / 100 - 64) / 12));
    expect(triggers[melody]?.sample).toBe("vln/s.wav");
  });

  it("plays the short viola ostinato spiccato and the continuo on the bass", () => {
    const s = score();
    const triggers = plan(s, ORCHESTRA);
    const folders = new Set(s.notes.map((n, i) => `${n.voice} ${triggers[i]?.sample ?? ""}`));
    expect(folders).toContain("viola vla-spic/s.wav");
    expect(folders).toContain("bass cb/s.wav");
  });
});

describe("clips", () => {
  it("cuts an excerpt to whole bars and keeps it a valid score", () => {
    const s = score();
    const cut = excerpt(s, 3);
    expect(cut.lengthTicks).toBe(48);
    expect(cut.notes.every((n) => n.start + n.length <= 48)).toBe(true);
    expect(cut.phrases.length).toBeLessThan(s.phrases.length);
  });

  it("makes a control clip that differs only in pitch order, voice by voice", () => {
    const s = score();
    const c = control(s, 7);
    const shape = (x: Score) =>
      x.notes
        .map(
          (n) =>
            `${n.voice} ${String(n.start)} ${String(n.length)} ${String(n.velocity)} ${String(n.player)}`,
        )
        .sort();
    expect(shape(c)).toEqual(shape(s));
    for (const voice of ["violin1", "violin2", "viola", "cello"] as const) {
      const pitches = (x: Score) =>
        x.notes
          .filter((n) => n.voice === voice)
          .map((n) => n.pitch)
          .sort();
      expect(pitches(c)).toEqual(pitches(s));
    }
    const bass = (x: Score) => x.notes.filter((n) => n.phrase === null);
    expect(bass(c)).toEqual(bass(s));
    const melody = (x: Score) => x.notes.filter((n) => n.voice === "violin1").map((n) => n.pitch);
    expect(melody(c)).not.toEqual(melody(s));
    expect(control(s, 7)).toEqual(c);
  });
});
