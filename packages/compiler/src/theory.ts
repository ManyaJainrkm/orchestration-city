/**
 * The rules of tonal music as checks on a finished score (docs/score-rules.md section 9).
 *
 * This file knows nothing of how the compiler works: it reads the notes, as a teacher would
 * read a student's page, and says what is wrong and in which bar. The tests, the site build
 * and `pnpm check:music` all run it. An empty list means that every rule holds.
 */
import type { Instrument, Mode, Note, Score } from "@orchestration-city/schema";

export interface Fault {
  rule: Rule;
  /** Counted from 1, as musicians do. */
  bar: number;
  what: string;
}

export const RULES = {
  range: "every note can be played on its instrument",
  speed: "no note is too short to speak",
  key: "every note is in the key, or is the leading note under a cadence",
  chord: "every bar has a major or minor chord, or a diminished one standing on its third",
  progression: "the dominant goes home, never back",
  cadence: "every part of the piece ends with the dominant, then the key's own chord",
  parallel: "no two voices of the harmony move together in fifths or octaves",
  low: "no close intervals low down, where they turn to mud",
  strong: "a tune's long notes are in the chord, and its strong beats are or lean on it",
  step: "a note outside the chord moves on by a step, or came by one and goes on by a third",
  leap: "no tune leaps an awkward interval",
  leading: "the leading note goes up to the key note",
  clash: "no two notes a semitone apart are held together",
  ending: "a tune's last note is in the last chord",
  beat: "the drum is on the first beat, and nothing louder is struck between the strong beats",
} as const;
export type Rule = keyof typeof RULES;

const TONIC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 } as const;
const MODES: Record<Mode, readonly number[]> = {
  lydian: [0, 2, 4, 6, 7, 9, 11],
  major: [0, 2, 4, 5, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  minor: [0, 2, 3, 5, 7, 8, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
};
/** What an orchestra's players are asked for, lowest to highest, in the books on scoring. */
const RANGE: Record<Instrument, readonly [low: number, high: number]> = {
  violin: [55, 96],
  pizzicato: [55, 90],
  viola: [48, 84],
  cello: [36, 79],
  bass: [24, 60],
  harp: [24, 100],
};
/** Under this, in seconds, a bow or a string has no time to sound. */
const SHORTEST = 0.075;

const pc = (n: number) => ((n % 12) + 12) % 12;
const has = (set: readonly number[], pitch: number) => set.includes(pc(pitch));

/** A chord as heard: its root and its kind, from the notes sounding in the bar. */
export interface Heard {
  root: number;
  kind: "major" | "minor" | "diminished";
  bass: number;
  notes: readonly number[];
}
const KINDS = [
  ["major", [0, 4, 7]],
  ["minor", [0, 3, 7]],
  ["diminished", [0, 3, 6]],
] as const;

/** The chord that the bass and the harp play in a bar; null when it is no chord at all. */
export function chordOf(notes: readonly Note[]): Heard | null {
  const heard = [...new Set(notes.map((n) => pc(n.pitch)))];
  const first = [...notes].sort((a, b) => a.start - b.start || a.pitch - b.pitch)[0];
  if (!first) return null;
  for (const [kind, shape] of KINDS)
    for (const root of heard) {
      const tones = shape.map((s) => pc(root + s));
      if (heard.length === 3 && heard.every((h) => tones.includes(h)))
        return { root, kind, bass: pc(first.pitch), notes: tones };
    }
  return null;
}

export function faultsIn(score: Score): Fault[] {
  const faults: Fault[] = [];
  if (score.notes.length === 0) return faults;
  const { barTicks, players, phrases, piece } = score;
  const bad = (rule: Rule, tick: number, what: string) =>
    faults.push({ rule, bar: Math.floor(tick / barTicks) + 1, what });
  const strong = piece === "waltz" ? [0] : [0, barTicks / 2];
  const beatLength = barTicks === 16 || piece === "waltz" ? 4 : 6;
  const pitched = score.notes.filter((n) => players[n.player]?.kind !== "beat");
  const bars = score.lengthTicks / barTicks;
  const barOf = (tick: number) => Math.floor(tick / barTicks);

  // ------------------------------------------------ each note on its own
  const second = (ticks: number) => (ticks * 15) / score.bpm;
  for (const n of pitched) {
    const player = players[n.player];
    if (!player || player.kind === "beat") continue;
    const [low, high] = RANGE[player.instrument];
    if (n.pitch < low || n.pitch > high) bad("range", n.start, `${player.instrument} ${n.pitch}`);
    if (second(n.length) < SHORTEST) bad("speed", n.start, `${second(n.length).toFixed(3)} s`);
  }

  // ------------------------------------------------ the harmony, bar by bar
  const { middle } = score;
  const home = TONIC[score.key.tonic];
  const tonicAt = (bar: number) =>
    middle && bar * barTicks >= middle.start && bar * barTicks < middle.start + middle.length
      ? pc(home + 5)
      : home;
  const scale = MODES[score.key.mode];
  const bed = pitched.filter((n) => n.phrase === null);
  const chords = Array.from({ length: bars }, (_, bar) =>
    chordOf(bed.filter((n) => barOf(n.start) === bar)),
  );
  const isDominant = (bar: number) => {
    const c = chords[bar];
    return !!c && c.root === pc(tonicAt(bar) + 7) && c.kind === "major";
  };
  const isHome = (bar: number) => chords[bar]?.root === tonicAt(bar);
  /** The first bar of each part of the piece: the theme, the parts, the theme again. */
  const parts = new Set([0, 4, bars - 4]);
  if (middle) for (const t of [middle.start, middle.start + middle.length]) parts.add(barOf(t));

  chords.forEach((c, bar) => {
    const at = bar * barTicks;
    if (!c) return void bad("chord", at, "no plain chord");
    if (c.kind === "diminished" && c.bass === c.root) bad("chord", at, "diminished on its root");
    if (isDominant(bar) && bar + 1 < bars && !parts.has(bar + 1)) {
      const next = chords[bar + 1];
      const goes = next ? pc(next.root - tonicAt(bar)) : -1;
      // Home, on itself, or to the sixth or third chord, which stand in for home.
      if (![0, 7, 8, 9, 3, 4].includes(goes)) bad("progression", at, `dominant to ${goes}`);
    }
    if (parts.has(bar + 1) || bar === bars - 1) {
      if (!isHome(bar)) bad("cadence", at, "does not end at home");
      else if (!isDominant(bar - 1)) bad("cadence", at, "no dominant before the end");
    }
  });

  // Every note against its bar's chord and scale.
  const allowed = (bar: number) => {
    const tonic = tonicAt(bar);
    const c = chords[bar];
    const inKey = scale.map((s) => pc(s + tonic));
    // Under the dominant the seventh note is raised to lead home, and the second with it.
    return isDominant(bar) || (c && c.root === pc(tonic + 7)) ? [...inKey, pc(tonic + 11), pc(tonic + 2)] : inKey; // prettier-ignore
  };
  for (const n of pitched)
    if (!has(allowed(barOf(n.start)), n.pitch)) bad("key", n.start, `pitch ${n.pitch}`);

  // The voices of the harmony from bar to bar: the bass, and what the harp plays above it.
  const harmonyIn = (bar: number) => {
    const inBar = bed.filter((n) => barOf(n.start) === bar);
    const first = (player: number) => inBar.filter((n) => n.player === player).sort((a, b) => a.start - b.start || a.pitch - b.pitch); // prettier-ignore
    const harp = [...new Set(first(1).map((n) => n.pitch))].sort((a, b) => a - b);
    return { bass: first(0)[0]?.pitch, harp: harp.slice(0, 3) };
  };
  for (let bar = 1; bar < bars; bar++) {
    const [a, b] = [harmonyIn(bar - 1), harmonyIn(bar)];
    if (a.bass === undefined || b.bass === undefined || a.harp.length < 3 || b.harp.length < 3)
      continue;
    const [from, to] = [
      [a.bass, ...a.harp],
      [b.bass, ...b.harp],
    ];
    for (let i = 0; i < 4; i++)
      for (let j = i + 1; j < 4; j++) {
        const [p, q, r, s] = [from[i] ?? 0, from[j] ?? 0, to[i] ?? 0, to[j] ?? 0];
        const together = r !== p && s !== q && Math.sign(r - p) === Math.sign(s - q);
        if (together && pc(q - p) === pc(s - r) && [0, 7].includes(pc(s - r)))
          bad(
            "parallel",
            bar * barTicks,
            `${pc(s - r) === 0 ? "octaves" : "fifths"} ${i} and ${j}`,
          );
      }
  }

  // Close intervals low down, among what starts together.
  for (const together of grouped(pitched, (n) => n.start).values()) {
    const low = [...new Set(together.map((n) => n.pitch))].sort((a, b) => a - b);
    for (let i = 1; i < low.length; i++) {
      const [under = 0, over = 0] = [low[i - 1], low[i]];
      if (under < 45 && over - under < 5)
        bad("low", together[0]?.start ?? 0, `${under} and ${over}`);
    }
  }

  // ------------------------------------------------ the tunes, line by line
  const low = pitched.filter((n) => n.player === 0);
  const bassAt = (tick: number) => low.findLast((n) => n.start <= tick)?.pitch;
  const lines = grouped(
    pitched.filter((n) => n.phrase !== null),
    (n) => `${String(n.phrase)} ${String(n.player)}`,
  );
  /** Whether a tune and the bass move the same way from one fifth or octave to the next. */
  const withBass = (was: Note, n: Note) => {
    const [low, under] = [bassAt(n.start), bassAt(n.start - 1)];
    if (low === undefined || under === undefined || was.start + was.length !== n.start)
      return false;
    const together = Math.sign(n.pitch - was.pitch) * Math.sign(low - under) > 0;
    const apart = pc(n.pitch - low);
    return together && apart === pc(was.pitch - under) && [0, 7].includes(apart);
  };
  /** Whether a note can follow another in one line: the ear takes notes for a line when it can. */
  const smooth = (was: Note, n: Note) => {
    const size = Math.abs(n.pitch - was.pitch);
    const c = chords[barOf(was.start)];
    const leaves = !c || has(c.notes, was.pitch) || size <= 4;
    return size <= 12 && ![6, 10, 11].includes(size) && leaves && !withBass(was, n);
  };
  for (const [phrase, line] of [...lines.values()].flatMap((all) =>
    voicesIn(all, smooth).map((voice) => [phrases[all[0]?.phrase ?? -1], voice] as const),
  )) {
    if (!phrase || line.length < 2) continue;
    line.forEach((n, i) => {
      const was = line[i - 1];
      if (was && withBass(was, n)) bad("parallel", n.start, "tune and bass");
    });
    line.forEach((n, i) => {
      const bar = barOf(n.start);
      const c = chords[bar];
      const next = line[i + 1];
      const inside = !c || has(c.notes, n.pitch);
      const on = n.start % barTicks;
      const holds = strong.some((s) => on <= s && on + n.length > s);
      // On a strong beat a tune may lean on the note above one of the chord's, and fall to it.
      const leans = !!next && next.pitch < n.pitch && n.pitch - next.pitch <= 2 && n.length <= beatLength; // prettier-ignore
      if (!inside && (n.length > beatLength || (holds && !leans)))
        bad("strong", n.start, `${n.pitch}`);
      const came = line[i - 1];
      const byStep = !!came && Math.abs(came.pitch - n.pitch) <= 2 && came.pitch !== n.pitch;
      const goes = next ? Math.abs(next.pitch - n.pitch) : 0;
      // Passing and neighbour notes; and after a step, the escape note and the cambiata.
      const lands = !!next && has(chords[barOf(next.start)]?.notes ?? [], next.pitch);
      if (!inside && next && !(goes === 1 || goes === 2 || (byStep && goes <= 4 && goes > 0 && lands))) bad("step", n.start, `${n.pitch} to ${next.pitch}`); // prettier-ignore
      if (!next) {
        if (!inside) bad("ending", n.start, `${n.pitch}`);
        return;
      }
      if (next.start - n.start - n.length > barTicks / 2) return; // they rest between
      const size = Math.abs(next.pitch - n.pitch);
      if ([6, 10, 11].includes(size) || size > 12) bad("leap", next.start, `${n.pitch} to ${next.pitch}`); // prettier-ignore
      const lead = pc(tonicAt(bar) + 11);
      const raised = !scale.includes(11) && pc(n.pitch) === lead;
      if (
        raised &&
        !(
          next.pitch === n.pitch + 1 ||
          (barOf(next.start) === bar && c && has(c.notes, next.pitch))
        )
      )
        // prettier-ignore
        bad("leading", n.start, `${n.pitch} to ${next.pitch}`);
    });
  }

  // ------------------------------------------------ everyone together, on the beats
  const held = [...pitched].sort((a, b) => a.start - b.start);
  let from = 0;
  for (let tick = 0; tick < score.lengthTicks; tick += beatLength) {
    while (from < held.length && (held[from]?.start ?? 0) + 2 * barTicks < tick) from++;
    const now: Note[] = [];
    for (let i = from; i < held.length; i++) {
      const n = held[i];
      if (!n || n.start > tick) break;
      if (n.start + n.length > tick) now.push(n);
    }
    for (const a of now)
      for (const b of now) {
        const size = b.pitch - a.pitch;
        const both = Math.min(a.start + a.length, b.start + b.length) - tick;
        if ((size === 1 || size === 13) && both >= beatLength) bad("clash", tick, `${a.pitch} and ${b.pitch}`); // prettier-ignore
      }
  }

  // ------------------------------------------------ the beat
  const struck = score.notes.filter((n) => players[n.player]?.kind === "beat");
  const hardest = Math.max(0, ...struck.map((n) => n.velocity));
  // A bossa nova is made of accents off the beat; the dances and the march are not.
  const danced = ["march", "waltz", "barcarolle"].includes(piece);
  for (const [bar, strokes] of grouped(struck, (n) => barOf(n.start))) {
    if (!strokes.some((n) => n.pitch === 36 && n.start % barTicks === 0))
      bad("beat", bar * barTicks, "no drum on one");
    if (
      danced &&
      strokes.some((n) => n.velocity === hardest && !strong.includes(n.start % barTicks))
    )
      bad("beat", bar * barTicks, "an accent between the beats");
  }
  return faults;
}

/** A line, from its latest note back to its first. */
interface Line {
  last: Note;
  before: Line | null;
}
/** How many ways of hearing a phrase are kept open, until later notes show which is right. */
const READINGS = 8;

/**
 * The lines a section plays at once, such as a tune and its answer. Every note joins a line
 * that is free, if it can follow it, by how near it is in loudness and pitch; of all the ways
 * to hear the phrase, the one that makes the smoothest lines counts. A figure of equal short
 * notes that goes round and round is harmony, not a line, and is left out.
 */
function voicesIn(notes: readonly Note[], smooth: (was: Note, n: Note) => boolean): Note[][] {
  const far = (last: Note, n: Note) => {
    const apart = Math.abs(last.velocity - n.velocity);
    if (last.start + last.length > n.start || apart > 20) return Infinity; // too unlike to be one
    return apart + Math.abs(last.pitch - n.pitch) + (smooth(last, n) ? 0 : 100);
  };
  type Reading = { cost: number; lines: Line[] };
  const heard = ([n, ...others]: readonly Note[], { cost, lines }: Reading): Reading[] => {
    if (!n) return [{ cost, lines }];
    const joined = lines.map((before, i) => ({
      cost: cost + far(before.last, n),
      lines: lines.map((l, j) => (i === j ? { last: n, before } : l)),
    }));
    const fresh = { cost: cost + 1000, lines: [...lines, { last: n, before: null }] };
    return [...joined, fresh].filter((r) => r.cost < Infinity).flatMap((r) => heard(others, r));
  };
  let readings: Reading[] = [{ cost: 0, lines: [] }];
  const inOrder = [...notes].sort((a, b) => a.start - b.start || b.velocity - a.velocity);
  for (const now of grouped(inOrder, (n) => n.start).values())
    readings = readings
      .flatMap((r) => heard(now, r))
      .sort((a, b) => a.cost - b.cost)
      .slice(0, READINGS);
  const voices = (readings[0]?.lines ?? []).map((line) => {
    const voice: Note[] = [];
    for (let l: Line | null = line; l; l = l.before) voice.unshift(l.last);
    return voice;
  });
  const round = (v: Note[]) => v.every((n) => n.length === 2 && n.velocity === v[0]?.velocity);
  return voices.filter((v) => v.length < 8 || !round(v));
}

function grouped<T, K>(items: readonly T[], key: (item: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>();
  for (const item of items) {
    const k = key(item);
    const group = groups.get(k);
    if (group) group.push(item);
    else groups.set(k, [item]);
  }
  return groups;
}
