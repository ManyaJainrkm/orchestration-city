import type { Score, ScoreContext } from "@orchestration-city/schema";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { canonicalJson } from "../src/canonical.ts";
import { compile } from "../src/compile.ts";
import { faultsIn } from "../src/theory.ts";
import { buildIR, type Call, type Fn } from "./build-ir.ts";

/** Random repos: up to 4 files of up to 6 functions, some with anonymous helpers. */
const fnArb = fc
  .record({
    name: fc.stringMatching(/^[a-z]{1,9}$/),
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

const repoArb = fc.constantFrom("api", "blog", "cart", "dash", "engine", "forum", "game", "42");
const entryArb = fc.constantFrom(
  ...(["py-main-function", "route-handler", "test-function", "app-screen"] as const),
);

const descArb = fc
  .array(fc.array(fnArb, { minLength: 1, maxLength: 6 }), { minLength: 1, maxLength: 4 })
  .chain((files) => {
    const refs: string[] = [];
    const desc: Record<string, Fn[]> = {};
    files.forEach((fns, i) => {
      const path = `f${String(i)}.py`;
      desc[path] = fns.flatMap((f, j) => {
        const { anon, fp, name, ...rest } = f;
        const q = `${name}_${String(j)}`;
        refs.push(`${path}::${q}`);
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
      repo: repoArb,
      entries: fc
        .tuple(fc.uniqueArray(ref, { maxLength: 4 }), entryArb)
        .map(([rs, rule]) => rs.map((r) => [r, rule] as [string, typeof rule])),
    });
  });

const ctxArb: fc.Arbitrary<ScoreContext> = fc.record({
  commitsInWindow: fc.integer({ min: 0, max: 60 }),
  ci: fc.record({
    state: fc.constantFrom("passing", "failing", "in-progress", "no-ci", "stale-unknown"),
    consecutiveFailures: fc.integer({ min: 0, max: 10 }),
  }),
});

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

// Hundreds of whole pieces are composed here: seconds on a quiet computer, more on a busy one.
describe("compiler properties", { timeout: 60_000 }, () => {
  it("breaks no rule of music, whatever the code", () => {
    fc.assert(
      fc.property(descArb, ctxArb, (desc, ctx) => {
        const score = compile(buildIR(desc), ctx); // the schema checks order and references
        expect(faultsIn(score)).toEqual([]);
        expect(maxSounding(score)).toBeLessThanOrEqual(18);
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
