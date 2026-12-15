import {
  Score,
  ScoreContext,
  TICKS_PER_BAR,
  type CodebaseIR,
  type Note,
  type Phrase,
  type Player,
} from "@orchestration-city/schema";
import {
  CONTOURS,
  PERIOD_A,
  PERIOD_B,
  RHYTHMS,
  centerFor,
  midiOf,
  nearest,
  realize,
  syncopation,
  type Chord,
  type Motif,
} from "./music.ts";
import { readingOrder, type Playable } from "./order.ts";
import { fnv1a32, mulberry32 } from "./seed.ts";

/**
 * IR + daily context -> score (docs/score-rules.md). Pure: no clock, no I/O, no Math.random.
 */

/** Every tuned number in one place. First guesses, set by listening (rules section 11). */
export const TUNING = {
  periodBars: 4,
  maxPeriods: 8,
  longPhraseLines: 12, // more lines than this is a 4-bar phrase
  seats: 12,
  unisonPartners: 2,
  velocity: { entry: 96, resolved: 84, inferred: 70, unreferenced: 70 },
  arc: { 2: [4, 0], 4: [0, 4, 8, 0] } as Record<number, readonly number[]>,
  downbeatAccent: 4,
  secondViolin: -12, // canon, trade partner and echo, relative to the melody
  unison: -8,
  ostinato: 56,
  accompaniment: [0, 44, 50, 54, 60], // by fullness level
  continuo: 60,
  fullnessSteps: [1, 5, 15, 40], // commits needed for levels 1, 2, 3, 4
  detune: { first: 10, perFailure: 5, max: 30 },
  center: { viola: 32, cello: 28, bass: 23 }, // B3, E3, G2 as scale steps
} as const;

const BAR = TICKS_PER_BAR;
const PERIOD = TUNING.periodBars * BAR;
const TONIC_SEMITONES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 } as const;

type Voice = Note["voice"];
type Role = Phrase["role"];
type Device = Phrase["devices"][number];

/** A phrase while it is being built. Notes name their file; seats are given at the end. */
interface Draft {
  symbol: string;
  role: Role;
  reach: Playable["reach"];
  start: number;
  length: number;
  devices: Device[];
  notes: {
    start: number;
    length: number;
    pitch: number;
    velocity: number;
    voice: Voice;
    path: string;
  }[];
}

/** Where a melody or echo phrase sits: period, first bar in it, bars. */
interface Slot {
  role: "melody" | "echo";
  sym: Playable;
  period: number;
  bar: number;
  bars: number;
}

export function compile(ir: CodebaseIR, context: ScoreContext): Score {
  const ctx = ScoreContext.parse(context);
  const order = readingOrder(ir);
  const fullness = TUNING.fullnessSteps.filter((n) => ctx.commitsInWindow >= n).length;

  // Duplicate groups: playable symbols that share a fingerprint, smallest ID first.
  const groups = new Map<string, Playable[]>();
  for (const p of [...order].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    if (p.fingerprint !== null)
      groups.set(p.fingerprint, [...(groups.get(p.fingerprint) ?? []), p]);
  }
  const groupOf = (p: Playable) =>
    p.fingerprint === null ? [p] : (groups.get(p.fingerprint) ?? [p]);
  const played = new Set<string>();

  // 1. Melody slots, in reading order, until the budget is used (rules section 4).
  const slots: Slot[] = [];
  let period = 0;
  let open: Playable | null = null; // a short phrase waiting for its second half
  const closeWithEcho = () => {
    if (open === null) return;
    slots.push({ role: "echo", sym: open, period, bar: 2, bars: 2 });
    open = null;
    period++;
  };
  for (const p of order) {
    if (!p.melody || played.has(p.id)) continue;
    const long = p.lines > TUNING.longPhraseLines;
    if (long) closeWithEcho();
    if (period >= TUNING.maxPeriods) break;
    for (const member of groupOf(p)) played.add(member.id);
    if (long) {
      slots.push({ role: "melody", sym: p, period: period++, bar: 0, bars: 4 });
    } else if (open === null) {
      slots.push({ role: "melody", sym: p, period, bar: 0, bars: 2 });
      open = p;
    } else {
      slots.push({ role: "melody", sym: p, period: period++, bar: 2, bars: 2 });
      open = null;
    }
  }
  closeWithEcho();
  const periods = period;
  const chordsOf = (k: number): readonly Chord[] =>
    k === periods - 1 || k % 2 === 1 ? PERIOD_B : PERIOD_A;

  // 2. Melody and echo phrases, with the devices their structure calls for (section 5).
  const drafts: Draft[] = [];
  for (const slot of slots) {
    const { sym, role } = slot;
    const start = slot.period * PERIOD + slot.bar * BAR;
    const chords = chordsOf(slot.period).slice(slot.bar, slot.bar + slot.bars);
    const motif = motifFor(groupOf(sym)[0]?.id ?? sym.id, sym.branches);
    const center = centerFor(sym.maxNesting);
    const steps = realize(motif, chords, center);
    const arc = TUNING.arc[slot.bars] ?? [];
    const loud = (n: { start: number; bar: number }) =>
      TUNING.velocity[sym.reach] +
      (arc[n.bar] ?? 0) +
      (n.start % BAR === 0 ? TUNING.downbeatAccent : 0);
    const draft: Draft = {
      symbol: sym.id,
      role,
      reach: sym.reach,
      start,
      length: slot.bars * BAR,
      devices: [],
      notes: [],
    };
    drafts.push(draft);

    if (role === "echo") {
      for (const n of steps) {
        draft.notes.push(
          note(
            start + n.start,
            n.length,
            midiOf(n.step),
            loud(n) + TUNING.secondViolin,
            "violin2",
            sym.path,
          ),
        );
      }
      continue;
    }
    const trade = sym.inCycle && !sym.callsItself;
    const partners = unisonPartners(sym, groupOf(sym));
    for (const n of steps) {
      const voice: Voice = trade && n.bar % 2 === 1 ? "violin2" : "violin1";
      const pitch = midiOf(n.step);
      draft.notes.push(note(start + n.start, n.length, pitch, loud(n), voice, sym.path));
      for (const partner of partners) {
        draft.notes.push(
          note(start + n.start, n.length, pitch, loud(n) + TUNING.unison, voice, partner.path),
        );
      }
      const canonStart = n.start + BAR / 2;
      if (sym.callsItself && canonStart < draft.length) {
        const length = Math.min(n.length, draft.length - canonStart);
        draft.notes.push(
          note(
            start + canonStart,
            length,
            midiOf(n.step - 7),
            loud(n) + TUNING.secondViolin,
            "violin2",
            sym.path,
          ),
        );
      }
    }
    if (sym.loops > 0) {
      chords.forEach((chord, bar) => {
        const root = nearest(TUNING.center.viola, chord);
        for (let t = 0; t < BAR; t += 2) {
          const step = t % 4 === 0 ? root : root + 4;
          draft.notes.push(
            note(start + bar * BAR + t, 2, midiOf(step), TUNING.ostinato, "viola", sym.path),
          );
        }
      });
    }
    if (sym.callsItself) draft.devices.push("canon");
    if (sym.loops > 0) draft.devices.push("ostinato");
    if (trade) draft.devices.push("trade");
    if (partners.length > 0) draft.devices.push("unison");
  }

  // 3. Accompaniment: one or two lines per period, by fullness (section 8).
  const accompaniment = order.filter((p) => !p.melody);
  let next = 0;
  const takeAccompaniment = (): Playable | undefined => {
    while (next < accompaniment.length) {
      const p = accompaniment[next++];
      if (p !== undefined && !played.has(p.id)) return p;
    }
    return undefined;
  };
  for (let k = 0; k < periods; k++) {
    const ostinato = slots.some((s) => s.period === k && s.role === "melody" && s.sym.loops > 0);
    const lines = fullness >= 3 ? 2 : fullness >= 1 ? 1 : 0;
    const voices: ("viola" | "cello")[] =
      lines === 0 ? [] : ostinato ? ["cello"] : lines === 1 ? ["viola"] : ["viola", "cello"];
    for (const voice of voices) {
      const sym = takeAccompaniment();
      if (sym === undefined) break;
      played.add(sym.id);
      const rng = mulberry32(fnv1a32(sym.id));
      const cell = RHYTHMS[0]?.[rng() % 4] ?? [];
      const draft: Draft = {
        symbol: sym.id,
        role: "accompaniment",
        reach: sym.reach,
        start: k * PERIOD,
        length: PERIOD,
        devices: [],
        notes: [],
      };
      chordsOf(k).forEach((chord, bar) => {
        const root = nearest(TUNING.center[voice], chord);
        cell.forEach(([on, len], i) => {
          const step = root + ([0, 4, 2, 4][i % 4] ?? 0);
          draft.notes.push(
            note(
              k * PERIOD + bar * BAR + on,
              len,
              midiOf(step),
              TUNING.accompaniment[fullness] ?? 0,
              voice,
              sym.path,
            ),
          );
        });
      });
      drafts.push(draft);
    }
  }

  // 4. The continuo: the root of each bar's chord, not from code (D29).
  const continuo: Omit<Note, "player" | "phrase">[] = [];
  for (let k = 0; k < periods; k++) {
    chordsOf(k).forEach((chord, bar) => {
      const pitch = midiOf(nearest(TUNING.center.bass, chord));
      const start = k * PERIOD + bar * BAR;
      const halves = fullness >= 2 ? [0, BAR / 2] : [0];
      for (const h of halves) {
        continuo.push({
          start: start + h,
          length: BAR / halves.length,
          pitch,
          velocity: TUNING.continuo,
          voice: "bass",
        });
      }
    });
  }

  return assemble(ir, ctx, fullness, periods * PERIOD, drafts, continuo);
}

function note(
  start: number,
  length: number,
  pitch: number,
  velocity: number,
  voice: Voice,
  path: string,
) {
  return { start, length, pitch, velocity, voice, path };
}

/** Seeded from the full stable ID; draws the rhythm cell, the contour, then the chord tone. */
export function motifFor(seedId: string, branches: number): Motif {
  const rng = mulberry32(fnv1a32(seedId));
  const cells = RHYTHMS[syncopation(branches)] ?? [];
  return {
    cell: cells[rng() % cells.length] ?? [],
    contour: CONTOURS[rng() % CONTOURS.length] ?? [],
    tone: rng() % 3,
  };
}

/** Up to 2 other members of the duplicate group, in ID order, each from a file not yet playing. */
function unisonPartners(sym: Playable, group: Playable[]): Playable[] {
  const files = new Set([sym.path]);
  const partners: Playable[] = [];
  for (const p of group) {
    if (partners.length === TUNING.unisonPartners) break;
    if (p.id === sym.id || files.has(p.path)) continue;
    files.add(p.path);
    partners.push(p);
  }
  return partners;
}

/** Seats, tuning, transposition and canonical order; then the schema checks the result. */
function assemble(
  ir: CodebaseIR,
  ctx: ScoreContext,
  fullness: number,
  lengthTicks: number,
  drafts: Draft[],
  continuo: Omit<Note, "player" | "phrase">[],
): Score {
  // Seats: the first files to play, by first note, then path. The rest share the back desk.
  const firstNote = new Map<string, number>();
  for (const d of drafts) {
    for (const n of d.notes)
      firstNote.set(n.path, Math.min(firstNote.get(n.path) ?? n.start, n.start));
  }
  const byFirst = [...firstNote.keys()].sort(
    (a, b) => (firstNote.get(a) ?? 0) - (firstNote.get(b) ?? 0) || (a < b ? -1 : 1),
  );
  const seated = byFirst.slice(0, TUNING.seats).sort();
  const hasDesk = byFirst.length > TUNING.seats;

  const failing = ctx.ci.state === "failing";
  const cents = Math.min(
    TUNING.detune.max,
    TUNING.detune.first + TUNING.detune.perFailure * Math.max(0, ctx.ci.consecutiveFailures - 1),
  );
  const detune = (seat: number) => (failing ? (seat % 2 === 0 ? cents : -cents) : 0);
  const players: Player[] = [
    { kind: "continuo", detuneCents: 0 },
    ...seated.map((path, i) => ({ kind: "file" as const, path, detuneCents: detune(i) })),
    ...(hasDesk ? [{ kind: "back-desk" as const, detuneCents: detune(seated.length) }] : []),
  ];
  const playerOf = (path: string) => {
    const i = seated.indexOf(path);
    return i >= 0 ? i + 1 : players.length - 1;
  };

  const roles: Role[] = ["melody", "echo", "accompaniment"];
  drafts.sort(
    (a, b) =>
      a.start - b.start ||
      roles.indexOf(a.role) - roles.indexOf(b.role) ||
      (a.symbol < b.symbol ? -1 : 1),
  );
  const shift = ((TONIC_SEMITONES[ctx.key.tonic] - 4 + 18) % 12) - 6;

  const phrases: Phrase[] = drafts.map((d) => ({
    symbol: d.symbol,
    role: d.role,
    reach: d.reach,
    start: d.start,
    length: d.length,
    devices: [...d.devices].sort(),
  }));
  const notes: Note[] = [
    ...continuo.map((n) => ({ ...n, pitch: n.pitch + shift, player: 0, phrase: null })),
    ...drafts.flatMap((d, phrase) =>
      d.notes.map(({ path, ...n }) => ({
        ...n,
        pitch: n.pitch + shift,
        player: playerOf(path),
        phrase,
      })),
    ),
  ];
  const voices: Voice[] = ["violin1", "violin2", "viola", "cello", "bass"];
  notes.sort(
    (a, b) =>
      a.start - b.start ||
      voices.indexOf(a.voice) - voices.indexOf(b.voice) ||
      a.pitch - b.pitch ||
      a.player - b.player,
  );

  // Files sharing the back desk can play the same note at once: the desk plays it once.
  const same = (a: Note, b: Note) =>
    a.start === b.start && a.voice === b.voice && a.pitch === b.pitch && a.player === b.player;
  const unique = notes.filter((n, i) => i === 0 || !same(notes[i - 1] as Note, n));

  return Score.parse({
    scoreVersion: 1,
    repo: ir.repo,
    bpm: ctx.bpm,
    lengthTicks,
    layers: { fullness, ci: ctx.ci.state },
    players,
    phrases,
    notes: unique,
  });
}
