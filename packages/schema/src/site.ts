import { z } from "zod";
import { EntryKind, SymbolId } from "./ir.ts";

/**
 * Site data, version 1: what the browser reads. Rules: docs/site-data.md.
 *
 * The pipeline builds it from the config, the IR and the daily context, writes it to
 * data/<generationId>/, then writes manifest.json last (PLAN 3, atomic publish).
 * It is published with the site and never committed.
 *
 * No source text. Strings are stable IDs, repo paths, enum values, dates, and the
 * owner's own words from the config (summaries, capability titles, plaque text).
 * Every link is built in the browser from owner, name, commit and path; none is stored.
 */

const Count = z.int().nonnegative();
const GithubName = z.string().regex(/^[A-Za-z0-9_.-]+$/);
const Commit = z.string().regex(/^[0-9a-f]{40}$/);
const Instant = z.iso.datetime(); // UTC, for example "2026-12-02T09:14:00Z"

/** 1-based, inclusive. For permalinks only. */
const LineRange = z
  .strictObject({ start: z.int().positive(), end: z.int().positive() })
  .refine((r) => r.start <= r.end, "start is after end");

// ---------------------------------------------------------------- manifest

/** Written last. The browser reads it first, then data/<generationId>/city.json. */
export const Manifest = z.strictObject({
  siteVersion: z.literal(1),
  /** Folder name under data/: UTC time of the run, then this repo's commit. */
  generationId: z.string().regex(/^\d{8}T\d{6}Z-[0-9a-f]{7}$/),
  /** The only clock time in the site data. The site shows a stale badge after 7 days. */
  generatedAt: Instant,
});
export type Manifest = z.infer<typeof Manifest>;

// ---------------------------------------------------------------- CI

/**
 * CI health as the list view shows it (PLAN 4.6). The run link is built from the run id.
 * "no-ci" is neutral: never red, never detuned.
 */
export const SiteCi = z.discriminatedUnion("state", [
  z.strictObject({
    state: z.literal("passing"),
    lastRunId: z.int().positive(),
    lastCompletedAt: Instant,
  }),
  z.strictObject({
    state: z.literal("failing"),
    lastRunId: z.int().positive(),
    failingSince: Instant,
    consecutiveFailures: z.int().positive(),
  }),
  /** A run was going at snapshot time. lastVerdict is the latest completed one, if any. */
  z.strictObject({
    state: z.literal("in-progress"),
    lastVerdict: z.enum(["passing", "failing"]).nullable(),
  }),
  z.strictObject({ state: z.literal("no-ci") }),
  z.strictObject({
    state: z.literal("stale-unknown"),
    reason: z.enum(["fetch-failed", "no-completed-runs", "too-old"]),
  }),
]);
export type SiteCi = z.infer<typeof SiteCi>;

// ---------------------------------------------------------------- evidence

/**
 * One function, method or class the owner wrote: git blame credits them with most of its
 * lines, and it is not starter-template code (D19). Teammates' code is never listed here.
 */
export const EvidenceSymbol = z.strictObject({
  symbol: SymbolId,
  kind: z.enum(["class", "function", "method"]),
  lines: LineRange,
  /** Owner's share of its non-blank lines, in thousandths (integers keep the JSON exact). */
  ownerPermille: z.int().min(501).max(1000),
  /** How the reading order reaches it (docs/score-rules.md). "unreferenced", never "dead". */
  reach: z.enum(["entry", "resolved", "inferred", "unreferenced"]),
  /** Entry point kinds it matches, sorted. Empty for most symbols. */
  entryKinds: z.array(EntryKind),
  /** Resolved call edges into and out of it, counted once per caller or callee. */
  callers: Count,
  callees: Count,
});
export type EvidenceSymbol = z.infer<typeof EvidenceSymbol>;

/**
 * A capability in the owner's words, with the code that shows it.
 * Every reference is checked against the evidence list when the data is built.
 */
export const Capability = z.strictObject({
  title: z.string().min(1).max(120),
  symbols: z.array(SymbolId).min(1),
});

// ---------------------------------------------------------------- repos

export const RepoCard = z.strictObject({
  /** As GitHub spells them, for display and links. Symbol IDs use the lower-case form. */
  owner: GithubName,
  name: GithubName,
  ownership: z.enum(["own", "team"]),
  /** The analyzed commit. Permalinks point here, so they never drift. */
  commit: Commit,
  /** true when this repo failed to update and its last good data was carried forward. */
  stale: z.boolean(),
  /** One paragraph by the owner. null until written. */
  summary: z.string().min(1).max(600).nullable(),
  capabilities: z.array(Capability),
  ci: SiteCi,
  /** Commits on the default branch in the window, by anyone. */
  activity: z.strictObject({ commitsInWindow: Count, windowDays: z.int().positive() }),
  /**
   * Non-blank lines over analyzed files. ownerLines: credited to the owner by git blame,
   * not counting template code. templateLines: starter-template code (D19), whoever wrote it.
   */
  code: z.strictObject({
    analyzedFiles: Count,
    failedFiles: Count,
    skippedFiles: Count,
    lines: Count,
    ownerLines: Count,
    templateLines: Count,
  }),
  /** Sorted by symbol ID. */
  evidence: z.array(EvidenceSymbol),
});
export type RepoCard = z.infer<typeof RepoCard>;

/**
 * A repo shown from its GitHub facts alone, not analyzed: a room in the Conservatoire,
 * or a fork on the bandstand. Only what GitHub states, nothing inferred.
 */
export const RepoNote = z.strictObject({
  owner: GithubName,
  name: GithubName,
  /** GitHub's description, as the owner wrote it there. null when there is none. */
  description: z.string().min(1).max(350).nullable(),
  /** GitHub's language list, largest first. Empty when GitHub finds none. */
  languages: z.array(z.string().min(1)),
  ci: SiteCi,
  /** The owner's commits on the default branch, newest first: hash and date only. */
  ownerCommits: z.array(z.strictObject({ commit: Commit, at: Instant })).min(1),
  /** Every commit on the default branch, by anyone, so "4 of 7" can be shown. */
  allCommits: Count,
});
export type RepoNote = z.infer<typeof RepoNote>;

/** A fork on the bandstand: the owner "contributed to" the repo it was forked from. */
export const ForkNote = RepoNote.extend({
  upstream: z.strictObject({ owner: GithubName, name: GithubName }),
});
export type ForkNote = z.infer<typeof ForkNote>;

export const City = z
  .strictObject({
    siteVersion: z.literal(1),
    halls: z.array(
      z.strictObject({
        id: z.string().regex(/^[a-z0-9-]+$/),
        title: z.string().min(1),
        /** In config order. */
        repos: z.array(RepoCard),
      }),
    ),
    /** Buildings with frosted windows: work that cannot be shown. plaqueText null until supplied. */
    classified: z.array(
      z.strictObject({
        id: z.string().regex(/^[a-z0-9-]+$/),
        plaqueText: z.string().min(1).nullable(),
      }),
    ),
    /** The owner's other public repos: one room each. */
    conservatoire: z.array(RepoNote),
    /** Forks where the owner has commits: "contributed to" the repo it was forked from. */
    bandstand: z.array(ForkNote),
  })
  .superRefine((city, ctx) => {
    const bad = (message: string, path: (string | number)[]) =>
      ctx.addIssue({ code: "custom", message, path });
    city.halls.forEach((hall, h) =>
      hall.repos.forEach((repo, r) => {
        const at = ["halls", h, "repos", r];
        const prefix = `${repo.owner}/${repo.name}/`.toLowerCase();
        const ids = repo.evidence.map((e) => e.symbol);
        for (let i = 1; i < ids.length; i++) {
          if (!((ids[i - 1] ?? "") < (ids[i] ?? "")))
            bad("evidence is not sorted by symbol", [...at, "evidence", i]);
        }
        repo.evidence.forEach((e, i) => {
          if (!e.symbol.startsWith(prefix))
            bad(`symbol is not in ${prefix}`, [...at, "evidence", i]);
          if ((e.reach === "entry") !== e.entryKinds.length > 0) {
            bad("reach is entry exactly when entryKinds is not empty", [...at, "evidence", i]);
          }
        });
        const known = new Set(ids);
        repo.capabilities.forEach((c, i) =>
          c.symbols.forEach((s) => {
            if (!known.has(s))
              bad(`capability links to code not in evidence: ${s}`, [...at, "capabilities", i]);
          }),
        );
        const { lines, ownerLines, templateLines } = repo.code;
        if (ownerLines + templateLines > lines) bad("line totals do not add up", [...at, "code"]);
      }),
    );
  });
export type City = z.infer<typeof City>;
