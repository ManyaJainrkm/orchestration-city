import { z } from "zod";
import { EntryKind, Language, SkipReason, splitSymbolId, SymbolId } from "./ir.ts";

/**
 * Site data, version 1: what the browser reads. Rules: docs/site-data.md.
 *
 * The pipeline builds it from the config, the IR and the daily context, writes it to
 * data/<generationId>/, then writes manifest.json last (PLAN 3, atomic publish).
 * It is published with the site and never committed.
 *
 * No source text. Strings are stable IDs, repo paths, enum values, dates, and the
 * owner's own words from the config (summaries, capability titles, plaque text).
 * Every link is built in the browser from owner, name, commit and path. The one stored link
 * is `live`, the address of the running project, which only the owner's config can set.
 */

const Count = z.int().nonnegative();
const GithubName = z.string().regex(/^[A-Za-z0-9_.-]+$/);
const Commit = z.string().regex(/^[0-9a-f]{40}$/);
const Instant = z.iso.datetime(); // UTC, for example "2026-12-02T09:14:00Z"

/** 1-based, inclusive. For permalinks only. */
const LineRange = z
  .strictObject({ start: z.int().positive(), end: z.int().positive() })
  .refine((r) => r.start <= r.end, "start is after end");

/** Where the public can use the project: an https address from the config, or null. */
const LiveAddress = z
  .url({ protocol: /^https$/ })
  .nullable()
  .default(null);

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
 * "no-ci" is neutral: never red.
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
    /** not-checked: a visitor's city does not ask GitHub about it, to save their requests. */
    reason: z.enum(["fetch-failed", "no-completed-runs", "too-old", "not-checked"]),
  }),
]);
export type SiteCi = z.infer<typeof SiteCi>;

/**
 * One real failure of the default branch, from GitHub's run history (docs/la-diva.md): an
 * unbroken streak of failing runs of one workflow. La Diva, her memorial and the flashbacks
 * read these and nothing else. Links are built from owner, name, commit and run id.
 */
export const Incident = z.strictObject({
  /** "owner/name#run" of the first failing run, lower case: the same failure is one record. */
  id: z.string().regex(/^[a-z0-9_.-]+\/[a-z0-9_.-]+#\d+$/),
  owner: GithubName,
  name: GithubName,
  /**
   * What failed: the tests of the default branch; another job on it, such as publishing the
   * site; or a run the city's owner started on another branch. Only failing tests of the
   * default branch bring La Diva by herself. All three can be looked back on.
   */
  kind: z.enum(["tests", "job", "branch"]).default("tests"),
  branch: z.string().min(1).default("main"),
  /** The workflow file that failed, such as ".github/workflows/tests.yml". */
  workflow: z.string().min(1),
  /** The commit and the run it started with. The run failed; a commit cannot. */
  commit: Commit,
  runId: z.int().positive(),
  reason: z.enum(["failure", "timed_out", "startup_failure"]),
  /** Failing runs in the streak, that one included. */
  failedRuns: z.int().positive(),
  /** How many of those the city's owner started: the rest are teammates'. */
  ownRuns: Count.default(0),
  startedAt: Instant,
  /** The snapshot that first saw it. */
  detectedAt: Instant,
  /** The first passing run after it. null while it is still failing. */
  resolvedAt: Instant.nullable(),
  /**
   * By how long the default branch stayed broken: under the configured days, over them, five
   * times as long. Another branch is always "brief": nothing anybody uses was broken.
   */
  severity: z.enum(["brief", "serious", "severe"]),
});
export type Incident = z.infer<typeof Incident>;

/** What the city knows about its own disasters. */
export const Incidents = z.strictObject({
  /** Newest first, each once. */
  record: z.array(Incident),
  /**
   * Ids La Diva comes for: still failing, for at least the configured days, in a repo the
   * config does not excuse. At most one comes at a time, the oldest first.
   */
  summons: z.array(z.string()),
  /** Days the default branch must fail before she comes. */
  failingDays: z.int().positive(),
});
export type Incidents = z.infer<typeof Incidents>;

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
 * One source file and the number of functions in it, whoever wrote them, not counting
 * starter-template code. It gives the size of the whole project; it names nobody's functions.
 */
export const SourceFile = z.strictObject({
  path: z.string().regex(/^(?!\/)(?!.*::)[^\n]+$/),
  functions: z.int().positive(),
  /** What starts in it, when that picks its section's instruments (score rules section 6). */
  starts: EntryKind.nullable(),
});
export type SourceFile = z.infer<typeof SourceFile>;

/**
 * What the orchestra does with a file: it plays the functions in it, or it stays silent
 * because the file is starter-template code, has no functions, could not be read, or was never
 * parsed (SkipReason).
 */
export const FileFate = z.enum([
  "plays",
  "template",
  "no-functions",
  "failed",
  ...SkipReason.options,
]);
export type FileFate = z.infer<typeof FileFate>;

/**
 * Every file of a repo at the analyzed commit, for the programme's Files page (D56). It is a
 * file of its own beside city.json, fetched when that page is opened.
 */
export const RepoFiles = z.strictObject({
  siteVersion: z.literal(1),
  /** Sorted by path. */
  files: z.array(z.tuple([z.string().min(1), FileFate])),
  /** Files left out of the list because there are so many; none of them plays. */
  more: Count,
});
export type RepoFiles = z.infer<typeof RepoFiles>;

/**
 * One file calling into another: places in `files`, and how many call sites are known to
 * reach it (resolved edges only, never guesses). It names files, not functions.
 */
export const FileLink = z.strictObject({ from: Count, to: Count, calls: z.int().positive() });
export type FileLink = z.infer<typeof FileLink>;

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
  /** What the owner owned in a team repo, in one line of the owner's. null until written. */
  owned: z.string().min(1).max(160).nullable().default(null),
  capabilities: z.array(Capability),
  live: LiveAddress,
  ci: SiteCi,
  /**
   * Commits on the default branch in the window, by anyone. orMore: the count stopped at the
   * first page of GitHub's list, so there may be more (visitors' cities only).
   */
  activity: z.strictObject({
    commitsInWindow: Count,
    windowDays: z.int().positive(),
    orMore: z.boolean().default(false),
  }),
  /**
   * Non-blank lines over analyzed files. ownerLines: credited to the owner by git blame,
   * not counting template code. templateLines: starter-template code (D19), whoever wrote it.
   */
  code: z.strictObject({
    analyzedFiles: Count,
    failedFiles: Count,
    skippedFiles: Count,
    /** Source files left unread to keep a visitor's download small. Not in skippedFiles. */
    unreadFiles: Count.default(0),
    lines: Count,
    ownerLines: Count,
    templateLines: Count,
  }),
  /** Every file with functions, by anyone, sorted by path. Empty in data from before D46. */
  files: z.array(SourceFile).default([]),
  /** Which of those files call which, by from, then to. Empty in older data. */
  links: z.array(FileLink).default([]),
  /** Non-blank lines read in each language, largest first. Empty in older data. */
  languages: z.array(z.strictObject({ language: Language, lines: z.int().positive() })).default([]),
  /** Sorted by symbol ID. */
  evidence: z.array(EvidenceSymbol),
});
export type RepoCard = z.infer<typeof RepoCard>;

/**
 * A repo shown from its GitHub facts alone, not analyzed: a room in the Conservatoire,
 * or a fork on the bandstand. Only what GitHub states, nothing inferred, plus the running
 * project's address when the owner's config has one.
 */
export const RepoNote = z.strictObject({
  owner: GithubName,
  name: GithubName,
  /** GitHub's description, as the owner wrote it there. null when there is none. */
  description: z.string().min(1).max(350).nullable(),
  live: LiveAddress,
  /** GitHub's language list, largest first. Empty when GitHub finds none. */
  languages: z.array(z.string().min(1)),
  ci: SiteCi,
  /** The owner's commits on the default branch, newest first: hash and date only. */
  ownerCommits: z.array(z.strictObject({ commit: Commit, at: Instant })),
  /**
   * Every commit on the default branch, by anyone, so "4 of 7" can be shown. null in a
   * visitor's city, where commits of repos without a hall are not asked for.
   */
  allCommits: Count.nullable(),
  /** When anything was last pushed to it. Only in a visitor's city. */
  pushedAt: Instant.nullable().default(null),
});
export type RepoNote = z.infer<typeof RepoNote>;

/** A fork on the bandstand: the owner "contributed to" the repo it was forked from. */
export const ForkNote = RepoNote.extend({
  /** null in a visitor's city: GitHub's list of repos does not name it. */
  upstream: z.strictObject({ owner: GithubName, name: GithubName }).nullable(),
  /**
   * The owner's commits on the fork's other branches, newest first: branches the upstream does
   * not have, or that the owner's own pull requests were merged into (D50).
   */
  branchCommits: z.array(z.strictObject({ commit: Commit, at: Instant })).default([]),
  /** The owner's pull requests merged inside this fork, newest first. Not merged upstream. */
  pulls: z
    .array(
      z.strictObject({
        number: z.int().positive(),
        /** As the owner titled it on GitHub. */
        title: z.string().min(1).max(300),
        mergedAt: Instant,
      }),
    )
    .default([]),
});
export type ForkNote = z.infer<typeof ForkNote>;

/**
 * An old public repo that nobody has touched for a long time (pipeline/src/forgotten.ts):
 * something to find in the Classified house. Only what GitHub's list of repos says.
 */
export const ForgottenRepo = z.strictObject({
  owner: GithubName,
  name: GithubName,
  description: z.string().min(1).max(350).nullable(),
  /** GitHub's main language, by bytes. */
  language: z.string().min(1).nullable(),
  /** A copy of somebody else's project. */
  fork: z.boolean(),
  /** Made read only by its owner. */
  archived: z.boolean(),
  /** When this account opened it: for a copy, when it was copied. */
  createdAt: Instant,
  /** The last push. For a copy older than its own creation, that push was the original's. */
  pushedAt: Instant,
});
export type ForgottenRepo = z.infer<typeof ForgottenRepo>;

/**
 * Whose city this is, when a visitor's browser built it from a GitHub username (D11, D48).
 * Nothing in such a city says who wrote what: that needs a GitHub sign-in.
 */
export const VisitorCity = z.strictObject({
  /** As GitHub spells it. */
  login: GithubName,
  /** Repos the visitor picked, in the link: a name, or "owner/name" for somebody else's. */
  picked: z.array(z.string().regex(/^(?:[A-Za-z0-9_.-]+\/)?[A-Za-z0-9_.-]+$/)),
  /** Public repos GitHub listed that have no place in the city: empty ones. */
  leftOut: Count,
});
export type VisitorCity = z.infer<typeof VisitorCity>;

export const City = z
  .strictObject({
    siteVersion: z.literal(1),
    /** null for the site owner's own city, which the daily pipeline builds. */
    visitor: VisitorCity.nullable().default(null),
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
    /** What the Classified house keeps, the oldest first. Public repos only. */
    forgotten: z.array(ForgottenRepo).default([]),
    /** Empty in data from before December 23, 2026. */
    incidents: Incidents.default({ record: [], summons: [], failingDays: 3 }),
  })
  .superRefine((city, ctx) => {
    const bad = (message: string, path: (string | number)[]) =>
      ctx.addIssue({ code: "custom", message, path });
    const { record, summons } = city.incidents;
    const recorded = new Map(record.map((i) => [i.id, i]));
    if (recorded.size < record.length) bad("the same incident twice", ["incidents", "record"]);
    for (const id of summons) {
      const i = recorded.get(id);
      if (i?.resolvedAt !== null || i.kind !== "tests")
        bad(`she only comes for tests that still fail: ${id}`, ["incidents", "summons"]);
    }
    if (city.visitor === null) {
      city.conservatoire.forEach((note, i) => {
        if (note.ownerCommits.length === 0 || note.allCommits === null)
          bad("a room needs the owner's commits", ["conservatoire", i]);
      });
      city.bandstand.forEach((fork, i) => {
        if (fork.ownerCommits.length + fork.branchCommits.length === 0 || fork.allCommits === null)
          bad("a fork needs the owner's commits", ["bandstand", i]);
        if (fork.upstream === null) bad("a fork needs its upstream", ["bandstand", i]);
      });
    }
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
        repo.files.forEach((f, i) => {
          const before = repo.files[i - 1];
          if (before && !(before.path < f.path))
            bad("files are not sorted by path", [...at, "files", i]);
        });
        repo.links.forEach((l, i) => {
          const before = repo.links[i - 1];
          const where = [...at, "links", i];
          if (l.from === l.to || Math.max(l.from, l.to) >= repo.files.length)
            bad("a link joins two files of the list", where);
          if (before && !(before.from < l.from || (before.from === l.from && before.to < l.to)))
            bad("links are not sorted", where);
        });
        if (repo.files.length > 0) {
          const mine = new Map<string, number>();
          for (const id of ids) {
            const { path } = splitSymbolId(id);
            mine.set(path, (mine.get(path) ?? 0) + 1);
          }
          const all = new Map(repo.files.map((f) => [f.path, f.functions]));
          for (const [path, n] of mine)
            if (n > (all.get(path) ?? 0))
              bad(`more evidence than functions in ${path}`, [...at, "files"]);
        }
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
