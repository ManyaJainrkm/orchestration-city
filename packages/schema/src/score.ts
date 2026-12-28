import { z } from "zod";
import { EntryKind, SymbolId } from "./ir.ts";

/**
 * The score: what the hall plays for one repo. Rules: docs/score-rules.md.
 *
 * Integers only: time in ticks, pitch as MIDI note numbers, loudness as MIDI velocity.
 * With no fractions, canonical JSON is byte-identical for the same input.
 * No source text: every string is a stable ID, a repo path, letters of a name or an enum value.
 */

/** One tick is a sixteenth note. */
export const TICKS_PER_BEAT = 4;

const Count = z.int().nonnegative();
const Tick = z.int().nonnegative();
const Length = z.int().positive();

// ---------------------------------------------------------------- compiler input

/** CI health for one repo (PLAN 4.6, D14 to D16). */
export const CiState = z.enum(["passing", "failing", "in-progress", "no-ci", "stale-unknown"]);
export type CiState = z.infer<typeof CiState>;

/**
 * What the compiler needs besides the IR. These facts change every day without a commit,
 * so they stay out of the IR, which describes one commit.
 */
export const ScoreContext = z.strictObject({
  /** Commits on the default branch in the activity window, by anyone. Sets fullness. */
  commitsInWindow: Count,
  /** consecutiveFailures is 0 unless the state is failing. Shown, never played (D58). */
  ci: z.strictObject({ state: CiState, consecutiveFailures: Count }),
});
export type ScoreContext = z.infer<typeof ScoreContext>;

// ---------------------------------------------------------------- the piece

/** The kind of piece, from what starts the code (rules section 2). */
export const Piece = z.enum(["march", "waltz", "barcarolle", "invention", "etude", "nocturne"]);
export type Piece = z.infer<typeof Piece>;

/** The modes, from the brightest to the darkest: each lowers one more note than the last. */
export const Mode = z.enum(["lydian", "major", "mixolydian", "dorian", "minor", "phrygian"]);
export type Mode = z.infer<typeof Mode>;

export const Tonic = z.enum(["A", "B", "C", "D", "E", "F", "G"]);
export type Tonic = z.infer<typeof Tonic>;

/** What was measured in the code to choose the piece, its mode and its speed. */
export const Facts = z.strictObject({
  /** Functions and methods measured: all but tests and starter templates, when there are any. */
  functions: Count,
  /** Decisions (branches) in every hundred functions. */
  decisions: Count,
  /** Half the functions are this long or shorter. */
  typicalLines: Count,
  /** The kind of starting point most of the code has; null when none was found. */
  starts: EntryKind.nullable(),
});
export type Facts = z.infer<typeof Facts>;

// ---------------------------------------------------------------- players

/** Strings and harps only. "pizzicato" is violins plucked with the finger. */
export const Instrument = z.enum(["violin", "pizzicato", "viola", "cello", "bass", "harp"]);
export type Instrument = z.infer<typeof Instrument>;

/**
 * What the light beat strikes, by the numbers General MIDI gives percussion. A note of the
 * beat has one of these as its pitch.
 */
export const BEAT = {
  drum: 36,
  mutedConga: 62,
  highConga: 63,
  lowConga: 64,
  claves: 75,
  triangle: 81,
  shaker: 82,
} as const;

/** Who is on stage. Notes point at players by index. */
export const Player = z.discriminatedUnion("kind", [
  /** The bass and the harp: they play the piece's chords, which do not come from code. */
  z.strictObject({ kind: z.literal("continuo"), instrument: Instrument }),
  /** A folder of the repo (rules section 6). Its functions' phrases are what it plays. */
  z.strictObject({
    kind: z.literal("section"),
    /** null for the section that holds every folder without one of its own. */
    path: z.string().nullable(),
    instrument: Instrument,
  }),
  /** The light beat, only for a repo with recent commits (rules section 7). Not from code. */
  z.strictObject({ kind: z.literal("beat") }),
]);
export type Player = z.infer<typeof Player>;

// ---------------------------------------------------------------- phrases and notes

/** How the reading order first reached a symbol (docs/score-rules.md section 3). */
export const Reach = z.enum(["entry", "resolved", "inferred", "unreferenced"]);

/** What a phrase is for. */
export const PhraseRole = z.enum([
  "theme", // the repo's name, spelled in notes, at the start and the end
  "melody", // the repo's code, whoever wrote it, in reading order
  "echo", // a short melody phrase answered by the next section, to finish a period
  "accompaniment", // template code and code nothing calls, played softer
]);

/** Which structure facts changed how the phrase sounds. Sorted, no duplicates. */
export const Device = z.enum([
  "canon", // calls itself: another section enters half a bar later with the same tune
  "trade", // in a cycle of calls with other functions: two sections trade bars
  "unison", // same syntax shape as other functions: their sections double the line
  "ostinato", // has loops: a figure goes round and round under the phrase
]);

export const Phrase = z.strictObject({
  /** null for the theme, which is the repo's name and not a function. */
  symbol: SymbolId.nullable(),
  role: PhraseRole,
  reach: Reach.nullable(),
  start: Tick,
  length: Length,
  /** The section that leads it. */
  player: Count,
  /** The letters whose notes it plays, in order. */
  letters: z.string().regex(/^[a-z]*$/),
  devices: z.array(Device),
});
export type Phrase = z.infer<typeof Phrase>;

export const Note = z.strictObject({
  start: Tick,
  length: Length,
  pitch: z.int().min(0).max(127),
  velocity: z.int().min(1).max(127),
  /** Index into players. */
  player: Count,
  /** Index into phrases; null for the continuo and the beat. */
  phrase: Count.nullable(),
});
export type Note = z.infer<typeof Note>;

// ---------------------------------------------------------------- the whole score

export const Score = z
  .strictObject({
    scoreVersion: z.literal(3),
    /** Copied from the IR, so a score names exactly the code it came from. */
    repo: z.strictObject({ owner: z.string(), name: z.string(), commit: z.string() }),
    piece: Piece,
    key: z.strictObject({ tonic: Tonic, mode: Mode }),
    /** Quarter notes a minute, in every metre. */
    bpm: z.int().min(40).max(240),
    /** 16 for four beats in a bar, 12 for three beats (waltz) or two swaying ones (barcarolle). */
    barTicks: z.union([z.literal(16), z.literal(12)]),
    facts: Facts,
    /** Whole bars. */
    lengthTicks: Count,
    /**
     * The middle of a longer piece, in the key a fourth up. `owners`: others wrote most of the
     * code, so the owner's plays here (rules section 3).
     */
    middle: z.strictObject({ start: Tick, length: Length, owners: z.boolean() }).nullable(),
    /** The two daily layers, kept so the UI can explain them. */
    layers: z.strictObject({ fullness: z.int().min(0).max(4), ci: CiState }),
    players: z.array(Player), // the continuo's bass and harp, the sections, the beat
    phrases: z.array(Phrase), // by start, then role, then symbol
    notes: z.array(Note), // by start, then player, then pitch
  })
  .superRefine((score, ctx) => {
    for (const problem of consistencyProblems(score)) ctx.addIssue({ code: "custom", ...problem });
  });
export type Score = z.infer<typeof Score>;

// ---------------------------------------------------------------- consistency

interface Problem {
  message: string;
  path: (string | number)[];
}

const ROLE_ORDER = PhraseRole.options;
const STRUCK = new Set<number>(Object.values(BEAT));

/** Checks the cross-references a field-by-field schema cannot. Empty means consistent. */
function consistencyProblems(score: z.infer<typeof Score>): Problem[] {
  const problems: Problem[] = [];
  const bad = (message: string, ...path: (string | number)[]) => problems.push({ message, path });

  if (score.lengthTicks % score.barTicks !== 0) bad("not whole bars", "lengthTicks");
  if (score.middle && score.middle.start + score.middle.length > score.lengthTicks)
    bad("ends after the score", "middle");

  // Players: the continuo first, then the sections, each folder once, then the beat.
  const paths = new Set<string | null>();
  score.players.forEach((p, i) => {
    if ((p.kind === "continuo") !== i < 2) bad("the continuo is not the first two", "players", i);
    // Honesty rule: the beat says there were commits lately.
    if (p.kind === "beat" && score.layers.fullness === 0)
      bad("a beat without commits", "players", i);
    if (p.kind === "beat" && i !== score.players.length - 1)
      bad("the beat is not last", "players", i);
    if (p.kind !== "section") return;
    if (paths.has(p.path)) bad("a folder with two sections", "players", i, "path");
    paths.add(p.path);
  });

  // Phrases: sorted, inside the score, led by a section, devices sorted and unique.
  inOrder(
    score.phrases,
    (a, b) =>
      a.start - b.start ||
      ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) ||
      compare(a.symbol ?? "", b.symbol ?? ""),
    "phrases",
    bad,
  );
  score.phrases.forEach((ph, i) => {
    if (ph.start + ph.length > score.lengthTicks) bad("ends after the score", "phrases", i);
    if (score.players[ph.player]?.kind !== "section") bad("not led by a section", "phrases", i);
    if ((ph.role === "theme") !== (ph.symbol === null))
      bad("only the theme has no symbol", "phrases", i);
    inOrder(ph.devices, compare, `phrases[${i}].devices`, bad);
  });

  // Notes: sorted, inside the score and inside their phrase, pointing at real players.
  inOrder(
    score.notes,
    (a, b) => a.start - b.start || a.player - b.player || a.pitch - b.pitch,
    "notes",
    bad,
  );
  score.notes.forEach((n, i) => {
    const end = n.start + n.length;
    if (end > score.lengthTicks) bad("ends after the score", "notes", i);
    const player = score.players[n.player];
    if (player === undefined) bad("unknown player", "notes", i, "player");
    if ((player?.kind !== "section") !== (n.phrase === null)) {
      bad("only sections play phrases", "notes", i, "phrase");
    }
    if (player?.kind === "beat" && !STRUCK.has(n.pitch))
      bad("nothing to strike", "notes", i, "pitch");
    if (n.phrase !== null) {
      const ph = score.phrases[n.phrase];
      if (ph === undefined) bad("unknown phrase", "notes", i, "phrase");
      else if (n.start < ph.start || end > ph.start + ph.length) {
        bad("outside its phrase", "notes", i);
      }
    }
  });

  return problems;
}

/** Plain string order (JS "<"), the same order the IR uses. */
function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Reports the first place each pair of neighbours is out of order or equal. */
function inOrder<T>(
  items: readonly T[],
  cmp: (a: T, b: T) => number,
  name: string,
  bad: (message: string, ...path: (string | number)[]) => void,
): void {
  for (let i = 1; i < items.length; i++) {
    const c = cmp(items[i - 1] as T, items[i] as T);
    if (c >= 0) bad(c === 0 ? "duplicate" : "not sorted", name, i);
  }
}
