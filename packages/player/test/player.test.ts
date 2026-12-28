import { compile } from "@orchestration-city/compiler";
import { BEAT, CodebaseIR, type Score } from "@orchestration-city/schema";
import { describe, expect, it } from "vitest";
import { control, excerpt } from "../src/clips.ts";
import { loudness } from "../src/loudness.ts";
import { type Orchestra, pick, plan, secondsPerTick } from "../src/plan.ts";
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

/** A score from a tiny IR: a Python folder whose main calls a looping helper in a web folder. */
function score(): Score {
  const sym = (path: string, q: string, lines: number, loops = 0) => ({
    id: `o/r/${path}::${q}`,
    kind: q === "<module>" ? "module" : "function",
    parent: q === "<module>" ? null : `o/r/${path}::<module>`,
    lines: { start: 1, end: 1 },
    metrics: { lines, branches: 1, loops, maxNesting: 0 },
    calls: { external: 0, unresolvable: 0 },
    fingerprint: null,
    authorship: { ownerLines: lines, template: false },
  });
  const [main, helper] = ["o/r/a/m.py::main", "o/r/b/n.ts::helper"];
  const ir = CodebaseIR.parse({
    irVersion: 1,
    repo: { owner: "o", name: "r", commit: "c".repeat(40) },
    files: [
      { path: "a/m.py", status: "analyzed", language: "python", lines: 15 },
      { path: "b/n.ts", status: "analyzed", language: "typescript", lines: 21 },
    ],
    symbols: [
      sym("a/m.py", "<module>", 1),
      sym("a/m.py", "main", 14),
      sym("b/n.ts", "<module>", 1),
      sym("b/n.ts", "helper", 20, 2),
    ],
    calls: [{ kind: "resolved", from: main, to: helper, via: "call", count: 1 }],
    entryPoints: [{ symbol: main, kind: "script", rule: "py-main-function" }],
  });
  return compile(ir, { commitsInWindow: 20, ci: { state: "failing", consecutiveFailures: 1 } });
}

const one = (sample: string, keycenter: number) => ({
  folder: "",
  release: 0.8,
  seqLength: 1,
  regions: [{ sample, lokey: 0, hikey: 127, keycenter, lovel: 0, hivel: 127, volumeDb: 0, seq: 0 }],
});
const strike = (sample: string, key: number, seq: number) => ({
  ...{ sample, lokey: key, hikey: key, keycenter: key, lovel: 0, hivel: 127, volumeDb: 0, seq },
});
const ORCHESTRA: Orchestra = {
  violin: one("vln", 64),
  pizzicato: one("pizz", 64),
  viola: one("vla", 60),
  violaShort: one("vla-spic", 60),
  cello: one("vc", 48),
  bass: one("cb", 40),
  harp: one("harp", 57),
  beat: {
    ...{ folder: "", release: 1, seqLength: 2 },
    regions: Object.values(BEAT).flatMap((key) => [
      strike(`${String(key)} a`, key, 1),
      strike(`${String(key)} b`, key, 2),
    ]),
  },
};
const instrumentOf = (p: Score["players"][number] | undefined) =>
  p === undefined || p.kind === "beat" ? "beat" : p.instrument;

describe("plan", () => {
  it("turns ticks into seconds, pitch into a playback rate, velocity into gain", () => {
    const s = score();
    const triggers = plan(s, ORCHESTRA);
    const tick = secondsPerTick(s);
    expect(tick).toBeCloseTo(15 / s.bpm);
    expect(triggers).toHaveLength(s.notes.length);
    s.notes.forEach((n, i) => {
      const t = triggers[i];
      expect(t?.time).toBeCloseTo(n.start * tick);
      expect(t?.hold).toBeCloseTo(n.length * tick);
      expect(t?.gain).toBeCloseTo((n.velocity / 127) ** 2);
    });
    const violins = s.players.findIndex((p) => instrumentOf(p) === "violin");
    const i = s.notes.findIndex((n) => n.player === violins);
    expect(triggers[i]?.rate).toBeCloseTo(2 ** (((s.notes[i]?.pitch ?? 0) - 64) / 12));
    expect(triggers[i]?.sample).toBe("vln");
  });

  it("gives every section its own instrument, from where it sits", () => {
    const s = score();
    const triggers = plan(s, ORCHESTRA);
    const heard = new Map(triggers.map((t) => [t.player, [t.sample, t.pan]]));
    expect(heard.get(0)?.[1]).toBeGreaterThan(0); // the bass, on the right
    expect(heard.get(1)).toEqual(["harp", -0.45]);
    expect(s.players.slice(2).map(instrumentOf)).toEqual(["harp", "violin", "beat"]);
    expect(heard.get(2)?.[1]).toBeLessThan(0);
    expect(heard.get(2)?.[0]).toBe("harp");
    expect(heard.get(3)?.[1]).toBeGreaterThan(0);
  });
});

describe("the beat", () => {
  it("plays every strike at its own pitch, its takes taking turns", () => {
    const s = score();
    const triggers = plan(s, ORCHESTRA).filter((t) => s.players[t.player]?.kind === "beat");
    expect(triggers.length).toBeGreaterThan(50);
    expect(triggers.every((t) => t.rate === 1)).toBe(true);
    const shakes = triggers.filter((t) => t.sample.startsWith(String(BEAT.shaker)));
    expect(shakes.slice(0, 4).map((t) => t.sample.at(-1))).toEqual(["a", "b", "a", "b"]);
  });
});

describe("loudness", () => {
  const tone = (hz: number, high: number) =>
    Float32Array.from({ length: 44100 }, (_, i) => high * Math.sin((2 * Math.PI * hz * i) / 44100));

  it("counts in decibels, and hears the middle better than the deep", () => {
    const [soft, loud] = [loudness([tone(1000, 0.1)], 44100), loudness([tone(1000, 0.2)], 44100)];
    expect(loud - soft).toBeCloseTo(6.02, 1);
    expect(loudness([tone(50, 0.2)], 44100)).toBeLessThan(loud - 4);
    expect(loudness([tone(1000, 0.2), tone(1000, 0.2)], 44100)).toBeCloseTo(loud);
  });
});

describe("clips", () => {
  it("cuts an excerpt to whole bars and keeps it a valid score", () => {
    const s = score();
    const cut = excerpt(s, 6);
    const end = 6 * s.barTicks;
    expect(cut.lengthTicks).toBe(end);
    expect(cut.notes.every((n) => n.start + n.length <= end)).toBe(true);
    expect(cut.phrases.length).toBeLessThan(s.phrases.length);
  });

  it("makes a control clip that differs only in pitch order, section by section", () => {
    const s = score();
    const c = control(s, 7);
    const shape = (x: Score) =>
      x.notes.map((n) => [n.start, n.length, n.velocity, n.player].join(" ")).sort();
    expect(shape(c)).toEqual(shape(s));
    const continuo = (x: Score) => x.notes.filter((n) => n.phrase === null);
    expect(continuo(c)).toEqual(continuo(s));
    s.players.forEach((p, player) => {
      if (p.kind !== "section") return;
      const pitches = (x: Score) => x.notes.filter((n) => n.player === player).map((n) => n.pitch);
      const classes = (x: Score) =>
        pitches(x)
          .map((n) => n % 12)
          .sort((a, b) => a - b);
      expect(classes(c)).toEqual(classes(s));
      expect(pitches(c)).not.toEqual(pitches(s));
    });
    expect(control(s, 7)).toEqual(c);
  });
});
