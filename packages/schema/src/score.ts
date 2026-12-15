import { z } from "zod";
import { SymbolId } from "./ir.ts";

/**
 * The score: what the hall plays for one repo. Rules: docs/score-rules.md.
 *
 * Integers only: time in ticks, pitch as MIDI note numbers, loudness as MIDI velocity.
 * With no fractions, canonical JSON is byte-identical for the same input.
 * No source text: every string is a stable ID, a repo path or an enum value.
 */

/** One tick is a sixteenth note. A bar of 4/4 is 16 ticks. */
export const TICKS_PER_BAR = 16;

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
  /** The hall's key. Pitches are written for E minor and moved to this tonic. */
  key: z.strictObject({
    tonic: z.enum(["C", "D", "E", "F", "G", "A", "B"]),
    mode: z.literal("minor"),
  }),
  bpm: z.int().min(40).max(200),
  /** Commits on the default branch in the activity window, by anyone. Sets fullness. */
  commitsInWindow: Count,
  /** consecutiveFailures is 0 unless the state is failing. Sets tuning. */
  ci: z.strictObject({ state: CiState, consecutiveFailures: Count }),
});
export type ScoreContext = z.infer<typeof ScoreContext>;

// ---------------------------------------------------------------- players

/** Cents a player is out of tune. Non-zero only while CI is failing (checked below). */
const Detune = z.int().min(-50).max(50);

/** A seat on stage. Notes point at players by index. */
export const Player = z.discriminatedUnion("kind", [
  /** Plays the hall's fixed chord progression on the bass. It does not come from code. */
  z.strictObject({ kind: z.literal("continuo"), detuneCents: Detune }),
  /** One file of the repo. Its symbols' phrases are what it plays. */
  z.strictObject({ kind: z.literal("file"), path: z.string().min(1), detuneCents: Detune }),
  /** Every file past the seat cap, seen as one desk at the back. */
  z.strictObject({ kind: z.literal("back-desk"), detuneCents: Detune }),
]);
export type Player = z.infer<typeof Player>;

// ---------------------------------------------------------------- phrases and notes

/** How the reading order first reached a symbol (docs/score-rules.md section 3). */
export const Reach = z.enum(["entry", "resolved", "inferred", "unreferenced"]);

/** What a phrase is for. */
export const PhraseRole = z.enum([
  "melody", // the owner's code, in reading order
  "echo", // a short melody phrase answered by a second violin, to finish a period
  "accompaniment", // teammates' code, template code, and unreferenced code, played softer
]);

/** Which structure facts changed how the phrase sounds. Sorted, no duplicates. */
export const Device = z.enum([
  "canon", // calls itself: a second voice enters half a bar later
  "trade", // in a cycle of calls with other functions: two voices trade bars
  "unison", // same syntax shape as other functions: their files double the line
  "ostinato", // has loops: the viola repeats a figure under the phrase
]);

export const Phrase = z.strictObject({
  symbol: SymbolId,
  role: PhraseRole,
  reach: Reach,
  start: Tick,
  length: Length,
  devices: z.array(Device),
});
export type Phrase = z.infer<typeof Phrase>;

/** Instrument lines of a chamber string section, top to bottom. */
export const Voice = z.enum(["violin1", "violin2", "viola", "cello", "bass"]);

export const Note = z.strictObject({
  start: Tick,
  length: Length,
  pitch: z.int().min(0).max(127),
  velocity: z.int().min(1).max(127),
  voice: Voice,
  /** Index into players. */
  player: Count,
  /** Index into phrases; null for the continuo. */
  phrase: Count.nullable(),
});
export type Note = z.infer<typeof Note>;

// ---------------------------------------------------------------- the whole score

export const Score = z
  .strictObject({
    scoreVersion: z.literal(1),
    /** Copied from the IR, so a score names exactly the code it came from. */
    repo: z.strictObject({ owner: z.string(), name: z.string(), commit: z.string() }),
    bpm: z.int().min(40).max(200),
    /** Whole bars. */
    lengthTicks: Count,
    /** The two daily layers, kept so the UI can explain them. */
    layers: z.strictObject({ fullness: z.int().min(0).max(4), ci: CiState }),
    players: z.array(Player), // continuo, then files by path, then the back desk if any
    phrases: z.array(Phrase), // by start, then role, then symbol
    notes: z.array(Note), // by start, then voice, then pitch, then player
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

const VOICE_ORDER = Voice.options;
const ROLE_ORDER = PhraseRole.options;

/** Checks the cross-references a field-by-field schema cannot. Empty means consistent. */
function consistencyProblems(score: z.infer<typeof Score>): Problem[] {
  const problems: Problem[] = [];
  const bad = (message: string, ...path: (string | number)[]) => problems.push({ message, path });

  if (score.lengthTicks % TICKS_PER_BAR !== 0) bad("not whole bars", "lengthTicks");

  // Players: exactly one continuo first, files sorted by path, at most one back desk last.
  const kinds = score.players.map((p) => p.kind);
  if (kinds[0] !== "continuo") bad("the first player is not the continuo", "players", 0);
  score.players.forEach((p, i) => {
    if (i > 0 && p.kind === "continuo") bad("a second continuo", "players", i);
    if (p.kind === "back-desk" && i !== score.players.length - 1) {
      bad("the back desk is not last", "players", i);
    }
    // Honesty rule: only failing CI is out of tune. "No CI configured" never is.
    if (p.detuneCents !== 0 && score.layers.ci !== "failing") {
      bad(`detuned while CI is ${score.layers.ci}`, "players", i, "detuneCents");
    }
  });
  const paths = score.players.flatMap((p) => (p.kind === "file" ? [p.path] : []));
  inOrder(paths, (a, b) => compare(a, b), "players", bad);

  // Phrases: sorted, inside the score, devices sorted and unique.
  inOrder(
    score.phrases,
    (a, b) =>
      a.start - b.start ||
      ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) ||
      compare(a.symbol, b.symbol),
    "phrases",
    bad,
  );
  score.phrases.forEach((ph, i) => {
    if (ph.start + ph.length > score.lengthTicks) bad("ends after the score", "phrases", i);
    inOrder(ph.devices, (a, b) => compare(a, b), `phrases[${i}].devices`, bad);
  });

  // Notes: sorted, inside the score and inside their phrase, pointing at real players.
  inOrder(
    score.notes,
    (a, b) =>
      a.start - b.start ||
      VOICE_ORDER.indexOf(a.voice) - VOICE_ORDER.indexOf(b.voice) ||
      a.pitch - b.pitch ||
      a.player - b.player,
    "notes",
    bad,
  );
  score.notes.forEach((n, i) => {
    const end = n.start + n.length;
    if (end > score.lengthTicks) bad("ends after the score", "notes", i);
    const player = score.players[n.player];
    if (player === undefined) bad("unknown player", "notes", i, "player");
    if ((player?.kind === "continuo") !== (n.phrase === null)) {
      bad("only the continuo plays outside a phrase", "notes", i, "phrase");
    }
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
