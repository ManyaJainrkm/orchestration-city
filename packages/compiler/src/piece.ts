/**
 * What kind of piece a repo is, its key and its speed, from facts of its code
 * (docs/score-rules.md section 2). Three tables and the counting they need.
 */
import type { CodebaseIR, EntryKind, Facts, Mode, Piece, Tonic } from "@orchestration-city/schema";
import { splitSymbolId } from "@orchestration-city/schema";
import { noteOf, plainLetters } from "./names.ts";
import type { Playable } from "./order.ts";

/** The kind of starting point that most of the code has picks the kind of piece. */
const PIECE_FOR: Record<EntryKind, Piece> = {
  "ui-component": "waltz", // screens: a person and a page take turns, like dancers
  route: "barcarolle", // a service: requests come in like waves under a boat
  "worker-handler": "barcarolle",
  "durable-object": "barcarolle",
  script: "march", // a program: it sets off and goes to the end
  "cli-command": "march",
  "package-entry": "invention", // a library: small ideas for others to build with
  test: "etude", // only tests start anything: a study
};
/** No starting point at all: a piece for a quiet night. */
const NO_START: Piece = "nocturne";
const TIE_ORDER: readonly Piece[] = ["waltz", "barcarolle", "march", "invention"];

/** Bars, and the slowest and fastest each piece goes, in quarter notes a minute. */
export const FORMS: Record<Piece, { barTicks: 16 | 12; slow: number; fast: number }> = {
  march: { barTicks: 16, slow: 96, fast: 126 },
  waltz: { barTicks: 12, slow: 132, fast: 184 },
  barcarolle: { barTicks: 12, slow: 78, fast: 112 },
  invention: { barTicks: 16, slow: 84, fast: 112 },
  etude: { barTicks: 16, slow: 104, fast: 138 },
  nocturne: { barTicks: 16, slow: 60, fast: 82 },
};
/** Functions of this many lines play at the piece's fastest and slowest. */
const QUICK_LINES = 3;
const BROAD_LINES = 14;

/** Decisions in every hundred functions, up to which each mode holds: simple is bright. */
const MODES: readonly (readonly [below: number, mode: Mode])[] = [
  [25, "lydian"],
  [50, "major"],
  [90, "mixolydian"],
  [150, "dorian"],
  [250, "minor"],
  [Infinity, "phrygian"],
];
const TONICS: readonly Tonic[] = ["A", "B", "C", "D", "E", "F", "G"];

/** Files with a test in them: what starts there starts a test. */
export function testFiles(ir: CodebaseIR): Set<string> {
  return new Set(
    ir.entryPoints.filter((e) => e.kind === "test").map((e) => splitSymbolId(e.symbol).path),
  );
}

export function factsOf(ir: CodebaseIR, order: readonly Playable[]): Facts {
  const tests = testFiles(ir);
  const written = order.filter((p) => !p.template);
  const program = written.filter((p) => !tests.has(p.path));
  const measured = program.length > 0 ? program : written;
  const lines = measured.map((p) => p.lines).sort((a, b) => a - b);
  const branches = measured.reduce((n, p) => n + p.branches, 0);

  // Starting points outside the tests, counted by the piece they stand for.
  const count = new Map<Piece, EntryKind[]>();
  for (const e of ir.entryPoints) {
    if (tests.has(splitSymbolId(e.symbol).path)) continue;
    const piece = PIECE_FOR[e.kind];
    count.set(piece, [...(count.get(piece) ?? []), e.kind]);
  }
  const most = [...TIE_ORDER].sort(
    (a, b) => (count.get(b)?.length ?? 0) - (count.get(a)?.length ?? 0),
  )[0];
  const starts =
    (most && [...(count.get(most) ?? [])].sort()[0]) ?? (tests.size > 0 ? "test" : null);
  return {
    functions: measured.length,
    decisions: measured.length > 0 ? Math.floor((100 * branches) / measured.length) : 0,
    typicalLines: lines[Math.floor((lines.length - 1) / 2)] ?? 0,
    starts,
  };
}

export function pieceOf(name: string, facts: Facts) {
  const piece = facts.starts ? PIECE_FOR[facts.starts] : NO_START;
  const { barTicks, slow, fast } = FORMS[piece];
  const span = BROAD_LINES - QUICK_LINES;
  const quick = Math.min(span, Math.max(0, BROAD_LINES - facts.typicalLines));
  return {
    piece,
    barTicks,
    bpm: slow + Math.floor(((fast - slow) * quick) / span),
    key: {
      /** The first letter of the repo's name. */
      tonic: TONICS[noteOf(plainLetters(name)[0] ?? "a")] ?? "A",
      mode: MODES.find(([below]) => facts.decisions < below)?.[1] ?? "phrygian",
    },
  };
}
