import {
  Score,
  ScoreContext,
  type CodebaseIR,
  type Instrument,
  type Phrase,
  type Player,
} from "@orchestration-city/schema";
import { beatIn } from "./beat.ts";
import {
  carries,
  phraseOf,
  themeOf,
  tuneOver,
  voicesOver,
  type Place,
  type TuneNote,
} from "./laws.ts";
import {
  chordsFor,
  HELD,
  keyOf,
  nearest,
  pitchOf,
  RUNG,
  stepUnder,
  STYLES,
  syncopation,
  tone,
  trioOf,
  type Cell,
  type Chord,
  type Key,
} from "./music.ts";
import { lettersOf, plainLetters } from "./names.ts";
import { readingOrder, type Playable } from "./order.ts";
import { factsOf, pieceOf } from "./piece.ts";
import { filesOf, planSections } from "./sections.ts";
import { fnv1a32, mulberry32 } from "./seed.ts";

/**
 * IR + daily context -> score (docs/score-rules.md). Pure: no clock, no I/O, no Math.random.
 */

/** Every tuned number in one place. First guesses, set by listening (rules section 11). */
export const TUNING = {
  periodBars: 4,
  /** The piece's length without its theme: as many periods as fit, within these. */
  seconds: 90,
  periods: { least: 6, most: 16 },
  longPhraseLines: 12, // more lines than this is a 4-bar phrase
  unisonPartners: 2,
  velocity: { theme: 88, entry: 96, resolved: 84, inferred: 70, unreferenced: 70 },
  arc: { 2: [4, 0], 4: [0, 4, 8, 0] } as Record<number, readonly number[]>,
  downbeatAccent: 4,
  trio: -8, // the middle of the piece is softer
  finale: 10, // the theme's return is louder
  answer: -12, // canon, trade partner and echo, relative to the melody
  unison: -8,
  ostinato: -34, // under a loop, relative to the melody
  accompaniment: [0, 44, 50, 54, 60], // by fullness level
  bass: 62,
  harp: 48,
  beat: { hard: 74, soft: 56 },
  fullnessSteps: [1, 5, 15, 40], // commits needed for levels 1, 2, 3, 4
  /** Steps a tune sits higher for each level of nesting: 0, 1, 2, 3 or more. */
  nesting: [0, 2, 3, 5],
} as const;

/** Where each instrument sounds best, as MIDI pitches: its tunes' centre, lowest and highest. */
const VOICE: Record<Instrument, { center: number; low: number; high: number }> = {
  violin: { center: 69, low: 55, high: 93 },
  pizzicato: { center: 69, low: 55, high: 88 },
  viola: { center: 60, low: 48, high: 81 },
  cello: { center: 55, low: 48, high: 76 },
  bass: { center: 38, low: 24, high: 55 },
  harp: { center: 64, low: 48, high: 93 },
};
/** A plucked note dies away, so a held line is plucked again with every part of the bar. */
const PLUCKED: ReadonlySet<Instrument> = new Set(["harp", "pizzicato"]);

type Role = Phrase["role"];
type Device = Phrase["devices"][number];
interface Sound {
  start: number;
  length: number;
  pitch: number;
  velocity: number;
  player: number;
}
/** A phrase with its notes, before the notes are put in order for the whole score. */
type Draft = Phrase & { notes: Sound[] };

/** Where a melody or echo phrase sits: period, first bar in it, bars. */
interface Slot {
  role: "melody" | "echo";
  sym: Playable;
  period: number;
  bar: number;
  bars: number;
}

const BASS = 0;
const HARP = 1;
const FIRST_SECTION = 2;

export function compile(ir: CodebaseIR, context: ScoreContext): Score {
  const ctx = ScoreContext.parse(context);
  const order = readingOrder(ir);
  const facts = factsOf(ir, order);
  const { piece, barTicks, bpm, key } = pieceOf(ir.repo.name, facts);
  const { metre, theme, bass, harp } = STYLES[piece];
  const home = keyOf(key.tonic, key.mode);
  const fullness = TUNING.fullnessSteps.filter((n) => ctx.commitsInWindow >= n).length;
  const PERIOD = TUNING.periodBars * barTicks;

  // Who plays: a section for each folder, and which section each file sits in.
  const plan = planSections(filesOf(ir, order));
  const seatOf = new Map(plan.flatMap((s, i) => s.files.map((f) => [f.path, i] as const)));
  const sections = Math.max(1, plan.length);
  const seat = (p: Playable) => FIRST_SECTION + (seatOf.get(p.path) ?? 0);
  /** The section some places after this one, round the stage. */
  const neighbour = (player: number, by: number) =>
    FIRST_SECTION + ((player - FIRST_SECTION + by) % sections);
  const instrumentOf = (player: number): Instrument =>
    plan[player - FIRST_SECTION]?.instrument ?? "violin";
  const centerOf = (player: number, k: Key) => stepUnder(VOICE[instrumentOf(player)].center, k);
  /**
   * How many octaves up or down puts these pitches where a player's instrument sounds best,
   * or as far over that as deep nesting raises them; and the next best, for a section that
   * already has a line and divides.
   */
  const octavesFor = (player: number, pitches: readonly number[], raise = 0) => {
    const { center, low, high } = VOICE[instrumentOf(player)];
    const [least, most] = [Math.min(...pitches), Math.max(...pitches)];
    const out = (k: number) =>
      Math.max(0, low - least - 12 * k) + Math.max(0, most + 12 * k - high);
    const off = (k: number) =>
      Math.abs((least + most) / 2 + 12 * k - center - raise) + 100 * out(k);
    const [best = 0, next = 0] = [0, 1, -1, 2, -2, 3, -3].sort((a, b) => off(a) - off(b));
    return { best, next, nextFits: out(next) === 0 };
  };

  // 1. Melody slots, in reading order, until the time is used (rules section 3).
  const groupOf = duplicates(order);
  const { least, most } = TUNING.periods;
  const fit = Math.floor((TUNING.seconds * bpm * 4) / (60 * PERIOD));
  const code = order.filter((p) => p.melody);
  const all = arrange(code, groupOf, new Set(), Math.min(most, Math.max(least, fit))).periods;
  if (all === 0) return finish([], [], 0);

  // A piece of six periods or more has a middle, in another key. When others wrote most of
  // the code, the middle is kept for the owner's, also for what nothing calls.
  const written = order.filter((p) => !p.template);
  const mine = written.filter((p) => p.mine);
  const owners = mine.length > 0 && 2 * mine.length < written.length;
  const half = all < 6 ? all : Math.floor(all / 2);
  const room = all < 6 ? 0 : Math.floor((3 * all) / 4) - half;
  const played = new Set<string>();
  const lay = (from: readonly Playable[], limit: number) => arrange(from, groupOf, played, limit);
  const kept = owners ? lay(mine, room) : null;
  const first = lay(code, half);
  const middle = kept ?? lay(code, room);
  const last = lay(code, all - first.periods - middle.periods);
  const back = first.periods + middle.periods;
  const periods = back + last.periods;
  const slots = [
    ...first.slots,
    ...middle.slots.map((s) => ({ ...s, period: s.period + first.periods })),
    ...last.slots.map((s) => ({ ...s, period: s.period + back })),
  ];

  // The theme comes before the first period and after the last, so period k starts at k + 1.
  const total = periods + 2;
  const startOf = (k: number) => (k + 1) * PERIOD;
  /** The middle goes to the key a fourth up. */
  const inTrio = (k: number) => k >= first.periods && k < back;
  const keyAt = (k: number) => (inTrio(k) ? trioOf(home) : home);
  /** Each part of the piece ends at home, and inside it questions and answers take turns. */
  const endsAt = (k: number) => [first.periods, back, periods].find((end) => k < end) ?? periods;
  const beginsAt = (k: number) => (k >= back ? back : k >= first.periods ? first.periods : 0);
  /** A period's chords, by how much the function that opens it calls. */
  const chordsAt = Array.from({ length: periods }, (_, k) => {
    const opens = slots.find((s) => s.period === k);
    const closed = (k - beginsAt(k)) % 2 === 1 || k === endsAt(k) - 1;
    return chordsFor(keyAt(k), opens?.sym.calls ?? 0, closed);
  });

  // 2. The theme: the repo's name, alone at the start, with everyone at the end (section 4).
  const drafts: Draft[] = [];
  const letters = plainLetters(ir.repo.name) || "a";
  const center = centerOf(FIRST_SECTION, home);
  const { chords: themeChords, notes: themeNotes } = themeOf(
    ...([letters, theme, metre, center, home, bassLine] as const),
  );
  // One chord to a bar, from the first to the last, with the bass and the harp's voices.
  const harmony: Chord[] = [...themeChords, ...chordsAt.flat(), ...themeChords];
  const bassAt = bassLine(harmony);
  const voices = voicesOver(
    harmony.map((chord, bar) => ({
      chord,
      first: bassAt[bar * barTicks] ?? 0,
      last: bassAt[(bar + 1) * barTicks - 1] ?? 0,
    })),
  );

  function bassNote(chord: Chord, i: number): number {
    const own = nearest(stepUnder(VOICE.bass.center, chord.key), chord.bass);
    return pitchOf(tone(chord, own, i), chord.key, chord.leads);
  }
  /** The pitch in the bass at every tick. */
  function bassLine(chords: readonly Chord[]): number[] {
    return chords.flatMap((chord) =>
      Array.from({ length: barTicks }, (_, t) =>
        bassNote(chord, bass.findLast(([on]) => on <= t)?.[2][0] ?? 0),
      ),
    );
  }
  /** The letters that some bars of a rhythm spell: a short name starts over. */
  const sung = (name: string, cell: Cell, bars: number): string => {
    const count = bars * cell.filter((n) => carries(n, metre)).length;
    return name.repeat(Math.ceil(count / name.length)).slice(0, count);
  };
  const pitchIn = (n: Pick<TuneNote, "step" | "chord">) =>
    pitchOf(n.step, n.chord.key, n.chord.leads);

  const themePitches = themeNotes.map(pitchIn);
  const sayTheme = (start: number, players: readonly number[], louder: number) =>
    drafts.push({
      symbol: null,
      role: "theme",
      reach: null,
      start,
      length: PERIOD,
      player: FIRST_SECTION,
      letters: sung(letters, theme, 3),
      devices: [],
      notes: players.flatMap((player, i) => {
        // Two sections carry the tune, in octaves; the others hold the harmony under it.
        if (i > 1) return held(player, start, i % 3, TUNING.velocity.theme + 2 * TUNING.unison);
        const up = 12 * octavesFor(player, themePitches).best;
        return themeNotes.map((n) => ({
          ...{ start: start + n.start, length: n.length, pitch: pitchIn(n) + up, player },
          velocity: TUNING.velocity.theme + louder + i * TUNING.unison,
        }));
      }),
    });
  /** One of the harp's voices held for four bars in a section's own range; plucked, repeated. */
  function held(player: number, start: number, voice: number, velocity: number): Sound[] {
    const line = voices
      .slice(start / barTicks, start / barTicks + TUNING.periodBars)
      .map((v) => v[voice] ?? 0);
    const up = 12 * octavesFor(player, line).best;
    const length = PLUCKED.has(instrumentOf(player)) ? metre.part : barTicks;
    return line.flatMap((pitch, bar) =>
      Array.from({ length: barTicks / length }, (_, i) => ({
        ...{ start: start + bar * barTicks + i * length, length, pitch: pitch + up },
        ...{ velocity, player },
      })),
    );
  }
  sayTheme(0, [FIRST_SECTION], 0);
  sayTheme(
    startOf(periods),
    plan.map((_, i) => FIRST_SECTION + i),
    TUNING.finale,
  );

  // 3. Melody and echo phrases, with the devices their structure calls for (section 5).
  for (const slot of slots) {
    const { sym, role } = slot;
    const k = keyAt(slot.period);
    const lead = role === "echo" ? neighbour(seat(sym), 1) : seat(sym);
    const start = startOf(slot.period) + slot.bar * barTicks;
    const bars = harmony.slice(start / barTicks, start / barTicks + slot.bars);
    const name = lettersOf(sym.id);
    const rhythm = rhythmFor(groupOf(sym)[0]?.id ?? sym.id, metre.cells[syncopation(sym.branches)]);
    const raised = TUNING.nesting[Math.min(sym.maxNesting, 3)] ?? 0;
    const height = centerOf(lead, k) + raised;
    const trade = role === "melody" && sym.inCycle && !sym.callsItself;
    const tune = phraseOf(name, rhythm, metre, bars, height, start, bassAt, trade);
    const pitches = tune.map(pitchIn);
    const arc = TUNING.arc[slot.bars] ?? [];
    const loud = (n: TuneNote) =>
      TUNING.velocity[sym.reach] +
      (arc[Math.floor((n.start - start) / barTicks)] ?? 0) +
      (n.start % barTicks === 0 ? TUNING.downbeatAccent : 0) +
      (inTrio(slot.period) ? TUNING.trio : 0) +
      (role === "echo" ? TUNING.answer : 0);
    const raise = (raised * 12) / 7;
    const notes: Sound[] = [];
    /** The tune in a section's own range: whole octaves away. */
    const say = (
      tune: readonly TuneNote[],
      player: number,
      softer: number,
      octaves = octavesFor(player, pitches, raise).best,
    ) => {
      for (const n of tune)
        notes.push({
          ...{ start: n.start, length: n.length, player },
          ...{ pitch: pitchIn(n) + 12 * octaves, velocity: loud(n) + softer },
        });
    };

    const canon = role === "melody" && sym.callsItself;
    const partners = role === "melody" ? unisonPartners(sym, groupOf(sym)) : [];
    // Whoever answers is the next section that does not have the tune already, if there is one.
    const busy = [lead, ...partners.map(seat)];
    const next = plan.map((_, i) => neighbour(lead, i + 1));
    const other = next.find((p) => !busy.includes(p)) ?? neighbour(lead, 1);
    const theirs = (n: TuneNote) => trade && Math.floor((n.start - start) / barTicks) % 2 === 1;
    const own = tune.filter((n) => !theirs(n));
    say(own, lead, 0);
    if (trade) say(tune.filter(theirs), other, TUNING.answer / 2); // prettier-ignore
    for (const p of partners) say(tune, seat(p), TUNING.unison);
    if (canon) {
      const { best, next } = octavesFor(other, pitches, raise);
      const divided = busy.includes(other);
      const answer = follow(tune, start + slot.bars * barTicks, other, best, divided ? next : best);
      say(answer, other, TUNING.answer, divided ? next : best);
    }
    const loops = role === "melody" && sym.loops > 0;
    if (loops) {
      // The chord's three notes, going round in the range of the section two places on.
      const under = neighbour(lead, 2);
      const all = bars.flatMap((_, bar) => voices[start / barTicks + bar] ?? []);
      const { best, next, nextFits } = octavesFor(under, all);
      const up = 12 * (nextFits && [...busy, other].includes(under) ? next : best);
      for (let t = 0; t < slot.bars * barTicks; t += 2)
        notes.push({
          start: start + t,
          length: 2,
          pitch: up + (voices[Math.floor((start + t) / barTicks)]?.[metre.round[(t / 2) % metre.round.length] ?? 0] ?? 0), // prettier-ignore
          velocity: TUNING.velocity[sym.reach] + TUNING.ostinato,
          player: under,
        });
    }
    const devices: [Device, boolean][] = [
      ["canon", canon],
      ["ostinato", loops],
      ["trade", trade],
      ["unison", partners.length > 0],
    ];
    drafts.push({
      symbol: sym.id,
      role,
      reach: sym.reach,
      start,
      length: slot.bars * barTicks,
      player: lead,
      letters: sung(name, rhythm, 1),
      devices: devices.flatMap(([d, on]) => (on ? [d] : [])),
      notes,
    });
  }

  /**
   * A canon's second voice: the same tune a moment later, bent where the chord has moved on
   * or where it would grate on the first voice. When one section plays both, an octave apart,
   * they do not cross, so that the ear can follow each.
   */
  function follow(
    tune: readonly TuneNote[],
    end: number,
    player: number,
    first: number,
    own: number,
  ): TuneNote[] {
    // prettier-ignore
    const places = tune.flatMap((n): Place[] => {
      const start = n.start + metre.part;
      const bar = Math.floor(start / barTicks);
      const chord = harmony[bar];
      if (start >= end || !chord) return [];
      const length = Math.min(n.length, (bar + 1) * barTicks - start);
      return [{ start, length, chord, wish: n.step, how: "step" }];
    });
    const middle = tune.map((n) => n.step).sort((a, b) => a - b)[Math.floor(tune.length / 2)] ?? 0;
    const { low, high } = VOICE[instrumentOf(player)];
    const may = (p: Place, pitch: number) => {
      const heard = pitch + 12 * own;
      if (heard < low || heard > high) return false;
      return tune.every((n) => {
        const both = Math.min(n.start + n.length, p.start + p.length) - Math.max(n.start, p.start);
        const apart = heard - pitchIn(n) - 12 * first;
        const grates = both >= metre.beat && [1, 11].includes(((apart % 12) + 12) % 12);
        return both <= 0 || (!grates && (own === first || apart * (own - first) > 0));
      });
    };
    return tuneOver(places, middle - 1, metre, bassAt, may).notes;
  }

  // 4. Accompaniment: held notes from the rest of the code, by fullness (section 7).
  const rest = order.filter((p) => !p.melody && !played.has(p.id)).values();
  const lines = [0, 1, 1, 2, 2][fullness] ?? 0;
  for (let period = 0; period < periods; period++) {
    const start = startOf(period);
    for (let line = 0; line < lines; line++) {
      const sym = rest.next().value;
      if (sym === undefined) break;
      const player = seat(sym);
      drafts.push({
        symbol: sym.id,
        role: "accompaniment",
        reach: sym.reach,
        start,
        length: PERIOD,
        player,
        letters: "",
        devices: [],
        // The first line holds the harp's highest voice and the second its lowest.
        notes: held(player, start, line === 0 ? 2 : 0, TUNING.accompaniment[fullness] ?? 0),
      });
    }
  }

  // 5. The bass and the harp play the piece's own figure on each chord: not from code. The
  // harp lets a chord ring under the opening theme, and both hold the last one.
  const continuo: Sound[] = [];
  harmony.forEach((chord, bar) => {
    const [opening, ending] = [bar < TUNING.periodBars, bar === harmony.length - 1];
    const soft = inTrio(Math.floor(bar / TUNING.periodBars) - 1) ? -6 : 0;
    const start = bar * barTicks;
    const voice = voices[bar] ?? [];
    for (const [on, length, notes] of ending ? HELD(barTicks) : bass)
      for (const i of notes)
        continuo.push({
          ...{ start: start + on, length, pitch: bassNote(chord, i) },
          ...{ velocity: TUNING.bass, player: BASS },
        });
    for (const [on, length, notes] of opening || ending ? RUNG(barTicks) : harp)
      for (const i of notes) {
        const pitch = (voice[i % 3] ?? 0) + 12 * Math.floor(i / 3);
        // Under a quiet repo the chords are thin: without the note the bass has already.
        const doubled = notes.length > 1 && (pitch - bassNote(chord, 0)) % 12 === 0;
        if (fullness < 2 && doubled && !ending) continue;
        continuo.push({
          ...{ start: start + on, length, pitch },
          ...{ velocity: TUNING.harp + soft, player: HARP },
        });
      }
  });

  // 6. The beat, for a repo with recent commits: it joins with the code, thins out in the
  // middle of the piece, and leaves the last chord with one stroke. Not from code either.
  const BEAT_PLAYER = FIRST_SECTION + plan.length;
  const bars = fullness === 0 ? 0 : (periods + 1) * TUNING.periodBars;
  for (let bar = 0; bar < bars; bar++) {
    const few = inTrio(Math.floor(bar / TUNING.periodBars));
    for (const { hard, ...stroke } of beatIn(bar, barTicks, piece, fullness, few)) {
      if (bar === bars - 1 && stroke.start > 0) continue;
      const velocity = hard ? TUNING.beat.hard : TUNING.beat.soft;
      const start = startOf(0) + bar * barTicks + stroke.start;
      continuo.push({ ...stroke, start, velocity, player: BEAT_PLAYER });
    }
  }
  return finish(drafts, continuo, total * PERIOD, {
    start: startOf(first.periods),
    length: middle.periods * PERIOD,
    owners,
  });

  /** Canonical order; then the schema checks the result. */
  function finish(done: Draft[], bed: Sound[], lengthTicks: number, trio?: Score["middle"]): Score {
    const players: Player[] = [
      { kind: "continuo", instrument: "bass" },
      { kind: "continuo", instrument: "harp" },
      ...plan.map((s) => ({ kind: "section" as const, path: s.path, instrument: s.instrument })),
      ...(fullness > 0 ? [{ kind: "beat" as const }] : []),
    ];
    const roles: Role[] = ["theme", "melody", "echo", "accompaniment"];
    done.sort(
      (a, b) =>
        a.start - b.start ||
        roles.indexOf(a.role) - roles.indexOf(b.role) ||
        ((a.symbol ?? "") < (b.symbol ?? "") ? -1 : 1),
    );
    const holds = (n: { phrase: number | null }) =>
      n.phrase !== null && done[n.phrase]?.role === "accompaniment" ? 1 : 0;
    const notes = [
      ...bed.map((n) => ({ ...n, phrase: null })),
      ...done.flatMap((d, phrase) => d.notes.map((n) => ({ ...n, phrase }))),
    ].sort(
      (a, b) =>
        a.start - b.start ||
        a.player - b.player ||
        a.pitch - b.pitch ||
        holds(a) - holds(b) ||
        b.velocity - a.velocity,
    );
    return Score.parse({
      scoreVersion: 3,
      repo: ir.repo,
      piece,
      key,
      bpm,
      barTicks,
      facts,
      lengthTicks,
      middle: trio && trio.length > 0 ? trio : null,
      layers: { fullness, ci: ctx.ci.state },
      players,
      phrases: done.map(({ notes: _, ...phrase }) => phrase),
      // Two phrases can put the same note in the same section at once: it plays it once, and
      // the note belongs to the tune rather than to the harmony held under it.
      notes: notes.filter((n, i) => {
        const before = notes[i - 1];
        return !(
          before?.start === n.start &&
          before.player === n.player &&
          before.pitch === n.pitch
        );
      }),
    });
  }
}

/** For each function, those with the same syntax shape and itself, smallest ID first. */
function duplicates(order: readonly Playable[]) {
  const groups = new Map<string, Playable[]>();
  for (const p of [...order].sort((a, b) => (a.id < b.id ? -1 : 1)))
    if (p.fingerprint !== null)
      groups.set(p.fingerprint, [...(groups.get(p.fingerprint) ?? []), p]);
  return (p: Playable): readonly Playable[] =>
    (p.fingerprint === null ? undefined : groups.get(p.fingerprint)) ?? [p];
}

/**
 * Lays the melody out in periods of 4 bars: a long function takes one, two short ones share
 * one, and a short one left alone is answered by an echo.
 */
function arrange(
  code: readonly Playable[],
  groupOf: (p: Playable) => readonly Playable[],
  played: Set<string>,
  most: number,
): { slots: Slot[]; periods: number } {
  const slots: Slot[] = [];
  let period = 0;
  let open: Playable | null = null;
  const closeWithEcho = () => {
    if (open === null) return;
    slots.push({ role: "echo", sym: open, period: period++, bar: 2, bars: 2 });
    open = null;
  };
  for (const p of code) {
    if (played.has(p.id)) continue;
    const long = p.lines > TUNING.longPhraseLines;
    if (long) closeWithEcho();
    if (period >= most) break;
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
  return { slots, periods: period };
}

/** One of a level's rhythms, drawn by the stable ID: the same function always gets the same. */
function rhythmFor(id: string, cells: readonly Cell[] = []): Cell {
  return cells[mulberry32(fnv1a32(id))() % cells.length] ?? [[0, 4]];
}

/** Up to 2 other functions of the same shape, in ID order, each from another file. */
function unisonPartners(sym: Playable, group: readonly Playable[]): Playable[] {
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
