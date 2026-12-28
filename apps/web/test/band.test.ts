import type { Incident, Score } from "@orchestration-city/schema";
import { describe, expect, it } from "vitest";
import { programme, type Programme, waiting } from "../src/city/diva/show.ts";
import { BAR, BEAT, songOf } from "../src/city/diva/song.ts";
import { cityBlocks, type Lot, repoPlots } from "../src/city/layout.ts";
import { valve } from "../src/sound/amp.ts";
import { bandOf, harmonise, lowKey, type Strike } from "../src/sound/band.ts";
import list from "../src/sound/band.json";
import { driveAt, due, handOn, rateFor, reach, singsAt, takeFor } from "../src/sound/metal.ts";
import { tunesAt } from "../src/sound/tape.ts";

const lots: Lot[] = repoPlots(11).map((p, i) => ({
  ...p,
  key: String(i),
  label: `r${String(i)}`,
  href: `#/repo/o/r${String(i)}`,
  storeys: 4,
  weather: "rain",
  classified: false,
  kind: "hall",
  rooms: [],
}));
const solids = cityBlocks(lots);
const SEVERITIES: Incident["severity"][] = ["brief", "serious", "severe"];

/** An evening at each of a near, a middling and a far hall, as bad as can be and not. */
const evenings: Programme[] = [0, 4, 9].flatMap((i) => {
  const lot = lots[i];
  if (!lot) throw new Error("no such lot");
  return SEVERITIES.map((s) => programme(songOf(null, s), { lot, solids }, s));
});
const isDrum = (s: Strike) => s.key === 0;
/** How far a time is from the nearest sixteenth, counted from the breaking of the memorial. */
const offGrid = (p: Programme, at: number) => {
  const ticks = (at - p.breaks) / (BEAT / 4);
  return Math.abs(ticks - Math.round(ticks));
};

describe("La Diva's band", () => {
  it("plays from the moment she rises until she has bowed, and never beside the city's music", () => {
    for (const p of evenings) {
      const band = bandOf(p);
      expect(band[0]?.at).toBeCloseTo(p.from.rising);
      for (const s of band) {
        expect(s.at).toBeGreaterThanOrEqual(p.from.rising - 1e-9);
        expect(s.at).toBeLessThan(p.from.homeward);
        const { on } = tunesAt(p, { t: s.at + 1e-6, settled: 0, warp: 0 });
        expect(on).toBe(false);
      }
    }
  });

  it("strikes everything on the beat's own grid, but the drum of the bow and the solo", () => {
    for (const p of evenings)
      for (const s of bandOf(p))
        if (s.at !== p.low && s.part !== "lead") expect(offGrid(p, s.at)).toBeLessThan(1e-6);
  });

  it("puts a drum under every step on her way to the hall", () => {
    for (const p of evenings) {
      const drums = bandOf(p).filter(isDrum);
      const steps = p.steps.filter((s) => s.land > p.from.marching && s.land < p.from.serenade - 1.5); // prettier-ignore
      expect(steps.length).toBeGreaterThan(3);
      for (const { land } of steps)
        expect(drums.some((d) => Math.abs(d.at - land) < 0.02)).toBe(true);
    }
  });

  it("holds its breath while the heel is in the air, and comes down with it", () => {
    for (const p of evenings) {
      const band = bandOf(p);
      const held = band.filter((s) => s.at > p.breaks - BAR + 0.01 && s.at < p.breaks - 0.01);
      expect(held).toEqual([]);
      const together = band.filter((s) => Math.abs(s.at - p.breaks) < 1e-6);
      for (const part of ["power", "bass", "kick", "crash"])
        expect(together.some((s) => s.part === part)).toBe(true);
    }
  });

  it("stays low: nothing the riffs and the bass play reaches the notes she sings", () => {
    for (const p of evenings) {
      const lowest = Math.min(...p.sung.map((n) => n.pitch));
      for (const s of bandOf(p)) if (s.key && s.part !== "lead") expect(s.key).toBeLessThan(lowest);
    }
  });

  it("plays it all once, and not a note of it while she waits at the hall", () => {
    for (const p of evenings) {
      const { again, until } = waiting(p);
      const all = [...bandOf(p), ...p.sung];
      // Her long note is over, and only the last chord is still dying away.
      expect(all.filter((s) => s.at + s.lasts > again + BEAT && s.at < until + BEAT - 0.01)).toEqual([]); // prettier-ignore
      // Each of her lines is heard once, the last two of them at the hall.
      const lines = p.captions.filter((c) => c.at < p.from.staying).map((c) => c.words);
      expect(new Set(lines).size).toBe(lines.length);
      const there = p.sung.filter((n) => n.at >= p.from.serenade - 1e-6 && n.at < p.from.staying);
      expect(there.length).toBe(p.song.hall.flatMap((l) => l.notes).length + 1);
    }
  });

  it("takes the key from the failing repo and not one note of its music (D68)", () => {
    const score = {
      key: { tonic: "G", mode: "minor" },
      phrases: [{ role: "theme", player: 0, start: 0, length: 16 }],
      notes: [55, 58, 62, 67].map((pitch, i) => ({ phrase: 0, player: 0, pitch, start: i * 4, length: 4 })), // prettier-ignore
    } as unknown as Score;
    expect(songOf(score)).toEqual(songOf({ ...score, notes: [], phrases: [] }));
    expect(songOf(score).tonic % 12).toBe(7);
  });

  it("has its solo while she is silent, and then stays under her longest note", () => {
    for (const p of evenings) {
      const lead = bandOf(p).filter((s) => s.part === "lead");
      const solo = lead.filter((s) => s.at < p.from.holding - 0.01);
      expect(solo.length).toBeGreaterThan(100);
      expect(solo[0]?.at).toBeCloseTo(p.from.solo);
      const last = solo.at(-1);
      expect((last?.at ?? 0) + (last?.lasts ?? 0)).toBeCloseTo(p.from.holding);
      for (const s of solo)
        expect(p.sung.some((n) => n.at < s.at + s.lasts - 0.01 && n.at + n.lasts > s.at + 0.01)).toBe(false); // prettier-ignore
      // It stops on the leading note, and she sings the tonic over it.
      expect(p.song.high.pitch - (last?.key ?? 0)).toBe(1);
      for (const s of lead.slice(solo.length))
        expect(s.key).toBeLessThanOrEqual(p.song.high.pitch - 4);
    }
  });

  it("makes room whenever she sings", () => {
    for (const p of evenings) {
      for (const n of p.sung) expect(singsAt(p.sung, n.at + n.lasts / 2)).toBe(true);
      expect(singsAt(p.sung, p.from.solo + BAR)).toBe(false);
      expect(singsAt(p.sung, p.breaks)).toBe(false);
    }
  });

  it("is busier the worse it is", () => {
    const at = (s: Incident["severity"]) => {
      const p = evenings.find((e) => e.severity === s);
      if (!p) throw new Error("no such evening");
      const kicks = bandOf(p).filter((k) => k.part === "kick" && k.at >= p.from.singing && k.at < p.from.staying); // prettier-ignore
      return kicks.length / (p.from.staying - p.from.singing);
    };
    expect(at("serious")).toBeGreaterThan(at("brief"));
    expect(at("severe")).toBeGreaterThan(at("serious"));
  });

  it("asks only for notes there are recordings near", () => {
    for (const p of evenings)
      for (const s of bandOf(p)) {
        const take = takeFor(list, s.part, s.key, 0);
        expect(take).not.toBeNull();
        if (take && s.key) expect(Math.abs(take.key - s.key)).toBeLessThanOrEqual(3);
      }
  });
});

describe("the chords under her", () => {
  const note = (at: number, up: number, lasts = BAR / 2) => ({ at, lasts, pitch: 57 + up });

  it("are the ones her notes belong to", () => {
    // Four half bars of the tonic, the fourth's own notes, the fifth's leading note, home.
    const sung = [note(0, 0), note(1.2, 5), note(2.4, 11), note(3.6, 0)];
    const [first, second, third, last] = harmonise(sung, 0, 4, 57);
    expect(first).toBe(0);
    expect([5, 10, 1, 8]).toContain(second);
    expect(third).toBe(7);
    expect(last).toBe(0);
  });

  it("begin at home, leave her question open on the fifth, and end at home", () => {
    const { verse, hall, tonic } = songOf(null);
    let from = 0;
    const sung = [...verse, ...hall].flatMap((l) => {
      const notes = l.notes.map((n) => ({ ...n, at: n.at + from }));
      from += l.lasts;
      return notes;
    });
    const chords = harmonise(sung, 0, 32, tonic);
    expect(chords[0]).toBe(0);
    expect(chords[15]).toBe(7);
    expect(chords.slice(-2)).toEqual([0, 0]);
  });

  it("almost never leave her a semitone off a root", () => {
    for (const p of evenings) {
      const { singing } = p.from;
      const halves = 2 * Math.floor((p.from.serenade - singing) / BAR);
      const said = p.sung.filter((n) => n.at < p.from.serenade);
      const chords = harmonise(said, singing, halves, p.song.tonic);
      let [clash, all] = [0, 0];
      chords.forEach((up, h) => {
        for (const n of said) {
          const from = Math.max(n.at, singing + (h * BAR) / 2);
          const until = Math.min(n.at + n.lasts, singing + ((h + 1) * BAR) / 2);
          if (until <= from) continue;
          all += until - from;
          const above = (((n.pitch - p.song.tonic - up) % 12) + 12) % 12;
          if (above === 1 || above === 6) clash += until - from;
        }
      });
      expect(clash / all).toBeLessThan(0.12);
    }
  });

  it("lie on the lowest string, or just over it", () => {
    for (let tonic = 55; tonic < 67; tonic++)
      for (let up = 0; up < 12; up++) {
        const key = lowKey(tonic, up);
        expect(key).toBeGreaterThanOrEqual(40);
        expect(key).toBeLessThan(52);
        expect(Math.abs((key - tonic - up) % 12)).toBe(0);
      }
  });
});

describe("playing it", () => {
  const strikes = [0, 1, 2, 3, 4, 5].map((at): Strike => ({ at, part: "kick", key: 0, lasts: 0, loud: 1 })); // prettier-ignore

  it("plays everything once, however the frames fall", () => {
    const heard: number[] = [];
    let done = 0;
    for (let t = 0; t < 8; t += 0.037) {
      heard.push(...due(strikes, done, t + 0.28).map((s) => s.at));
      done = t + 0.28;
    }
    expect(heard).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it("never plays the same recording twice running", () => {
    const file = (turn: number) => takeFor(list, "chug", 40, turn)?.file;
    for (let turn = 0; turn < 9; turn++) expect(file(turn)).not.toBe(file(turn + 1));
  });

  it("puts a sharp recording right", () => {
    const take = { part: "power", file: "x", key: 40, cents: 50, db: 0 };
    expect(rateFor(take, 40)).toBeCloseTo(2 ** (-0.5 / 12));
    expect(rateFor({ ...take, cents: 0 }, 52)).toBeCloseTo(2);
    expect(rateFor({ ...take, key: 0 }, 0)).toBe(1);
  });

  it("bends a note up to its pitch and holds it there, and shakes it only upwards", () => {
    const bent = handOn({ by: "pick", bend: 2 }, 0.9);
    expect(bent[0]).toBeCloseTo(-2);
    expect(bent.slice(40).every((v) => Math.abs(v) < 1e-6)).toBe(true);
    const shaken = handOn({ by: "pick", shake: true }, 1.2);
    expect(Math.min(...shaken)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...shaken)).toBeGreaterThan(0.3);
    expect(Math.max(...shaken)).toBeLessThan(0.5);
    expect(handOn({ by: "tap" }, 0.1).every((v) => Math.abs(v) < 1e-6)).toBe(true);
  });

  it("drives the amplifiers harder as she comes nearer, and lets go once it is fixed", () => {
    for (const p of evenings) {
      const { singing, holding, mending, bowing } = p.from;
      expect(driveAt(p, holding)).toBeGreaterThan(driveAt(p, singing));
      expect(driveAt(p, bowing)).toBeLessThan(driveAt(p, mending));
      expect(driveAt(p, bowing)).toBeCloseTo(2.2);
    }
  });

  it("fills the whole city, and more of it the nearer she is", () => {
    expect(reach(150).gain).toBeGreaterThan(0.5);
    for (let m = 5; m < 200; m += 5) {
      expect(reach(m).gain).toBeLessThanOrEqual(reach(m - 5).gain);
      expect(reach(m).bright).toBeGreaterThan(0);
    }
  });
});

describe("the amplifier's valve", () => {
  it("leaves silence silent and never lets a wave out over full scale", () => {
    const curve = valve(3, 0.2);
    expect(curve[(curve.length - 1) / 2]).toBeCloseTo(0);
    for (const v of curve) expect(Math.abs(v)).toBeLessThanOrEqual(1.3);
    for (let i = 1; i < curve.length; i++)
      expect(curve[i] ?? 0).toBeGreaterThanOrEqual(curve[i - 1] ?? 0);
  });
});
