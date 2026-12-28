/**
 * Builds the site data (docs/site-data.md) from the config, the IR and the daily facts.
 * Pure: no clock, no network, no disk. The caller passes everything in.
 */
import { filesOf, foldedNodes, readingOrder } from "@orchestration-city/compiler";
import {
  ForkNote,
  RepoCard,
  RepoNote,
  type CodebaseIR,
  type EvidenceSymbol,
  type FileFate,
  type FileLink,
  type Language,
  type RepoConfig,
  type RepoFiles,
  type SiteCi,
  type SourceFile,
  splitSymbolId,
} from "@orchestration-city/schema";
import type { CiResult } from "./ci-state.ts";
import type { NoteFacts } from "./github.ts";

/** What changes daily without a commit: fetched by the pipeline, passed in here. */
export interface DailyFacts {
  commitsInWindow: number;
  /** The count stopped at one page of GitHub's list. */
  orMore?: boolean;
  windowDays: number;
  ci: CiResult;
}

/** Owner text from the config. Kept apart from RepoConfig until the config schema adds it. */
export interface OwnerText {
  summary: string | null;
  capabilities: { title: string; symbols: string[] }[];
  /** What the owner owned in a team repo, in one line. */
  owned?: string | undefined;
  /** The running project's address, if it has one. */
  live?: string | undefined;
}

export function repoCard(
  repo: RepoConfig,
  ir: CodebaseIR,
  facts: DailyFacts,
  text: OwnerText,
  stale = false,
): RepoCard {
  return RepoCard.parse({
    owner: repo.owner,
    name: repo.name,
    ownership: repo.ownership,
    commit: ir.repo.commit,
    stale,
    summary: text.summary,
    owned: text.owned ?? null,
    capabilities: text.capabilities,
    live: text.live ?? null,
    ci: siteCi(facts.ci),
    activity: {
      commitsInWindow: facts.commitsInWindow,
      windowDays: facts.windowDays,
      orMore: facts.orMore ?? false,
    },
    code: codeTotals(ir),
    files: sourceFiles(ir),
    links: fileLinks(ir),
    languages: languagesOf(ir),
    evidence: evidence(ir),
  });
}

/**
 * The owner's functions and methods, as the reading order sees them: anonymous helpers
 * folded into their named function (docs/score-rules.md section 3).
 */
export function evidence(ir: CodebaseIR): EvidenceSymbol[] {
  const symbols = new Map(ir.symbols.map((s) => [s.id, s]));
  const node = foldedNodes(ir);
  const at = (id: string) => node.get(id) ?? id;

  const callers = new Map<string, Set<string>>();
  const callees = new Map<string, Set<string>>();
  const add = (map: Map<string, Set<string>>, key: string, other: string) =>
    map.set(key, (map.get(key) ?? new Set<string>()).add(other));
  for (const e of ir.calls) {
    if (e.kind !== "resolved") continue;
    const from = at(e.from);
    const to = at(e.to);
    if (from === to) continue;
    add(callees, from, to);
    add(callers, to, from);
  }

  const out: EvidenceSymbol[] = [];
  for (const p of readingOrder(ir)) {
    const s = symbols.get(p.id);
    if (s === undefined || p.template || p.lines === 0 || 2 * p.ownerLines <= p.lines) continue;
    out.push({
      symbol: p.id,
      kind: s.kind === "method" ? "method" : "function",
      lines: s.lines,
      ownerPermille: permille(p.ownerLines, p.lines),
      reach: p.reach,
      entryKinds: p.entryKinds,
      callers: callers.get(p.id)?.size ?? 0,
      callees: callees.get(p.id)?.size ?? 0,
    });
  }
  return out.sort((a, b) => (a.symbol < b.symbol ? -1 : a.symbol > b.symbol ? 1 : 0));
}

/**
 * Every file that holds functions, and how many, whoever wrote them: the size of the whole
 * project. Counted as evidence is (anonymous helpers folded in, no template code), so a
 * file's evidence is always a part of its count. No function names: those would be
 * teammates' (D32).
 */
export const sourceFiles = (ir: CodebaseIR): SourceFile[] =>
  filesOf(ir).map(({ path, functions, starts }) => ({ path, functions, starts }));

/** The most files a list holds: past that it is no longer read, only downloaded. */
const MOST_LISTED = 6000;

/** Every file of the repo, and why it plays or stays silent. */
export function repoFiles(ir: CodebaseIR, most = MOST_LISTED): RepoFiles {
  const plays = new Set(filesOf(ir).map((f) => f.path));
  const template = new Set<string>();
  for (const s of ir.symbols) if (s.authorship.template) template.add(splitSymbolId(s.id).path);
  const fate = (f: CodebaseIR["files"][number]): FileFate => {
    if (f.status === "failed") return "failed";
    if (f.status === "skipped") return f.reason;
    return plays.has(f.path) ? "plays" : template.has(f.path) ? "template" : "no-functions";
  };
  const all = ir.files.map((f): [string, FileFate] => [f.path, fate(f)]);
  // Files that play are always listed; of the silent ones, those nearest the top first.
  const depth = (path: string) => path.split("/").length;
  const chosen =
    all.length <= most
      ? all
      : [...all]
          .sort(
            (a, b) =>
              Number(b[1] === "plays") - Number(a[1] === "plays") || depth(a[0]) - depth(b[0]),
          )
          .slice(0, Math.max(most, plays.size));
  return {
    siteVersion: 1,
    files: chosen.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)),
    more: all.length - chosen.length,
  };
}

/** Which of those files call which: resolved call sites only, whoever wrote them. */
export function fileLinks(ir: CodebaseIR): FileLink[] {
  const place = new Map(filesOf(ir).map((f, i) => [f.path, i] as const));
  const links = new Map<string, FileLink>();
  for (const e of ir.calls) {
    if (e.kind !== "resolved") continue;
    const from = place.get(splitSymbolId(e.from).path);
    const to = place.get(splitSymbolId(e.to).path);
    if (from === undefined || to === undefined || from === to) continue;
    const key = `${String(from)} ${String(to)}`;
    const link = links.get(key) ?? { from, to, calls: 0 };
    link.calls += e.count;
    links.set(key, link);
  }
  return [...links.values()].sort((a, b) => a.from - b.from || a.to - b.to);
}

/** Lines read in each language, largest first. */
export function languagesOf(ir: CodebaseIR): RepoCard["languages"] {
  const lines = new Map<Language, number>();
  for (const f of ir.files)
    if (f.status === "analyzed" && f.lines > 0)
      lines.set(f.language, (lines.get(f.language) ?? 0) + f.lines);
  return [...lines]
    .map(([language, n]) => ({ language, lines: n }))
    .sort((a, b) => b.lines - a.lines || (a.language < b.language ? -1 : 1));
}

/** A share over one half, in thousandths: 501 to 999, or 1000 only when it is all. */
export function permille(part: number, whole: number): number {
  if (part === whole) return 1000;
  return Math.min(999, Math.max(501, Math.round((1000 * part) / whole)));
}

export function codeTotals(ir: CodebaseIR): RepoCard["code"] {
  const count = (status: string) => ir.files.filter((f) => f.status === status).length;
  const unread = ir.files.filter((f) => f.status === "skipped" && f.reason === "not-read").length;
  let lines = 0;
  for (const f of ir.files) if (f.status === "analyzed") lines += f.lines;
  let ownerLines = 0;
  let templateLines = 0;
  for (const s of ir.symbols) {
    if (s.authorship.template) templateLines += s.metrics.lines;
    else ownerLines += s.authorship.ownerLines;
  }
  return {
    analyzedFiles: count("analyzed"),
    failedFiles: count("failed"),
    skippedFiles: count("skipped") - unread,
    unreadFiles: unread,
    lines,
    ownerLines,
    templateLines,
  };
}

export function siteCi(ci: CiResult): SiteCi {
  const need = <T>(value: T | undefined, field: string): T => {
    if (value === undefined) throw new Error(`CI state ${ci.state} is missing ${field}`);
    return value;
  };
  switch (ci.state) {
    case "passing":
      return {
        state: "passing",
        lastRunId: need(ci.lastRunId, "lastRunId"),
        lastCompletedAt: need(ci.lastCompletedAt, "lastCompletedAt"),
      };
    case "failing":
      return {
        state: "failing",
        lastRunId: need(ci.lastRunId, "lastRunId"),
        failingSince: need(ci.failingSince, "failingSince"),
        consecutiveFailures: need(ci.consecutiveFailures, "consecutiveFailures"),
      };
    case "in-progress":
      return { state: "in-progress", lastVerdict: ci.lastVerdict ?? null };
    case "no-ci":
      return { state: "no-ci" };
    case "stale-unknown":
      return { state: "stale-unknown", reason: need(ci.reason, "reason") };
  }
}

const newestFirst = (list: readonly { commit: string; at: string }[]) =>
  [...list].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));

const noteFrom = (repo: { owner: string; name: string }, facts: NoteFacts, live?: string) => ({
  owner: repo.owner,
  name: repo.name,
  description: facts.description,
  live: live ?? null,
  languages: facts.languages,
  ci: siteCi(facts.ci),
  ownerCommits: newestFirst(facts.ownerCommits),
  allCommits: facts.allCommits,
  pushedAt: null,
});

/**
 * A Conservatoire room from GitHub's facts, or null when the owner has no commits on its
 * default branch: then it is not her work to show (checklist 3.3).
 */
export function repoNote(
  repo: { owner: string; name: string },
  facts: NoteFacts,
  live?: string,
): RepoNote | null {
  if (facts.ownerCommits.length === 0) return null;
  return RepoNote.parse(noteFrom(repo, facts, live));
}

/**
 * A fork on the bandstand, or null when it has no upstream or none of the owner's commits,
 * on its default branch or on another (D50).
 */
export function forkNote(
  repo: { owner: string; name: string },
  facts: NoteFacts,
  live?: string,
): ForkNote | null {
  const known = new Set(facts.ownerCommits.map((c) => c.commit));
  const branchCommits = newestFirst(facts.branchCommits.filter((c) => !known.has(c.commit)));
  if (!facts.upstream || known.size + branchCommits.length === 0) return null;
  return ForkNote.parse({
    ...noteFrom(repo, facts, live),
    upstream: facts.upstream,
    branchCommits,
    pulls: facts.pulls,
  });
}

/** The owner's commits a note shows, wherever they are. */
const commitsIn = (note: RepoNote | ForkNote) =>
  note.ownerCommits.length + ("branchCommits" in note ? note.branchCommits.length : 0);

/** Rooms and forks in the order they are shown: most of the owner's commits first. */
export function byOwnerCommits<T extends RepoNote>(notes: readonly T[]): T[] {
  return [...notes].sort(
    (a, b) => commitsIn(b) - commitsIn(a) || (a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1),
  );
}
