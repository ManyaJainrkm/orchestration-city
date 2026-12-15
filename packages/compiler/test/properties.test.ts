import type { Score, ScoreContext } from "@orchestration-city/schema";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { canonicalJson } from "../src/canonical.ts";
import { compile } from "../src/compile.ts";
import { buildIR, type Call, type Fn } from "./build-ir.ts";

/** Random repos: up to 4 files of up to 6 functions, some with anonymous helpers. */
const fnArb = fc
  .record({
    lines: fc.integer({ min: 1, max: 40 }),
    branches: fc.integer({ min: 0, max: 9 }),
    loops: fc.integer({ min: 0, max: 3 }),
    nesting: fc.integer({ min: 0, max: 5 }),
    ownerShare: fc.integer({ min: 0, max: 4 }),
    template: fc.boolean(),
    fp: fc.constantFrom(undefined, "aa", "bb"),
    anon: fc.boolean(),
  })
  .map((f) => ({ ...f, owner: Math.floor((f.lines * f.ownerShare) / 4) }));

const descArb = fc
  .array(fc.array(fnArb, { minLength: 1, maxLength: 6 }), { minLength: 1, maxLength: 4 })
  .chain((files) => {
    const refs: string[] = [];
    const desc: Record<string, Fn[]> = {};
    files.forEach((fns, i) => {
      const path = `f${String(i)}.py`;
      desc[path] = fns.flatMap((f, j) => {
        const q = `g${String(j)}`;
        refs.push(`${path}::${q}`);
        const { anon, fp, ...rest } = f;
        const fn: Fn = { q, ...rest, ...(fp === undefined ? {} : { fp }) };
        return anon ? [fn, { q: `${q}/<anon:1>`, lines: 3, loops: 1 }] : [fn];
      });
    });
    const ref = fc.constantFrom(...refs);
    // An inferred call needs two different candidates, so only when there are two functions.
    const call: fc.Arbitrary<Call> =
      refs.length < 2
        ? fc.tuple(ref, ref)
        : fc.oneof(
            fc.tuple(ref, ref),
            fc.tuple(ref, fc.uniqueArray(ref, { minLength: 2, maxLength: 3 })),
          );
    return fc.record({
      files: fc.constant(desc),
      calls: fc.uniqueArray(call, { maxLength: 30, selector: (c) => JSON.stringify(c) }),
      entries: fc
        .uniqueArray(ref, { maxLength: 4 })
        .map((rs) => rs.map((r) => [r, "py-main-function"] as [string, "py-main-function"])),
    });
  });

const ctxArb: fc.Arbitrary<ScoreContext> = fc.record({
  key: fc.record({
    tonic: fc.constantFrom("C", "D", "E", "F", "G", "A", "B"),
    mode: fc.constant("minor"),
  }),
  bpm: fc.constant(120),
  commitsInWindow: fc.integer({ min: 0, max: 60 }),
  ci: fc.record({
    state: fc.constantFrom("passing", "failing", "in-progress", "no-ci", "stale-unknown"),
    consecutiveFailures: fc.integer({ min: 0, max: 10 }),
  }),
});

const TONIC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 } as const;
const MINOR = new Set([0, 2, 3, 5, 7, 8, 10]);

function maxSounding(score: Score): number {
  const events = score.notes.flatMap((n) => [
    [n.start, 1],
    [n.start + n.length, -1],
  ]);
  events.sort((a, b) => (a[0] ?? 0) - (b[0] ?? 0) || (a[1] ?? 0) - (b[1] ?? 0));
  let now = 0;
  let most = 0;
  for (const [, d] of events) most = Math.max(most, (now += d ?? 0));
  return most;
}

function overlapsWithinAPlayer(score: Score): boolean {
  const end = new Map<string, number>();
  const desk = score.players.findIndex((p) => p.kind === "back-desk");
  for (const n of score.notes) {
    if (n.player === desk) continue; // several files share the back desk
    const key = `${n.voice} ${String(n.player)}`;
    if ((end.get(key) ?? 0) > n.start) return true;
    end.set(key, n.start + n.length);
  }
  return false;
}

describe("compiler properties", () => {
  it("keeps every note in the key, on the grid, inside the voice cap, and in tune unless failing", () => {
    fc.assert(
      fc.property(descArb, ctxArb, (desc, ctx) => {
        const score = compile(buildIR(desc), ctx); // the schema checks order and references
        for (const n of score.notes) {
          expect(MINOR.has((((n.pitch - TONIC[ctx.key.tonic]) % 12) + 12) % 12)).toBe(true);
          expect(Number.isInteger(n.start) && Number.isInteger(n.length)).toBe(true);
        }
        expect(maxSounding(score)).toBeLessThanOrEqual(8);
        expect(overlapsWithinAPlayer(score)).toBe(false);
        if (ctx.ci.state !== "failing")
          expect(score.players.every((p) => p.detuneCents === 0)).toBe(true);
      }),
      { numRuns: 300 },
    );
  });

  it("gives the same bytes for the same input", () => {
    fc.assert(
      fc.property(descArb, ctxArb, (desc, ctx) => {
        expect(canonicalJson(compile(buildIR(desc), ctx))).toBe(
          canonicalJson(compile(buildIR(desc), ctx)),
        );
      }),
      { numRuns: 100 },
    );
  });
});
