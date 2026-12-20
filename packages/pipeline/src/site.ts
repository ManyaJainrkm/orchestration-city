/**
 * Builds the site data (docs/site-data.md) from the config, the IR and the daily facts.
 * Pure: no clock, no network, no disk. The caller passes everything in.
 */
import { foldedNodes, readingOrder } from "@orchestration-city/compiler";
import {
  ForkNote,
  RepoCard,
  RepoNote,
  type CodebaseIR,
  type EvidenceSymbol,
  type RepoConfig,
  type SiteCi,
} from "@orchestration-city/schema";
import type { CiResult } from "./ci-state.ts";
import type { NoteFacts } from "./github.ts";

/** What changes daily without a commit: fetched by the pipeline, passed in here. */
export interface DailyFacts {
  commitsInWindow: number;
  windowDays: number;
  ci: CiResult;
}

/** Owner text from the config. Kept apart from RepoConfig until the config schema adds it. */
export interface OwnerText {
  summary: string | null;
  capabilities: { title: string; symbols: string[] }[];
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
    capabilities: text.capabilities,
    ci: siteCi(facts.ci),
    activity: { commitsInWindow: facts.commitsInWindow, windowDays: facts.windowDays },
    code: codeTotals(ir),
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

/** A share over one half, in thousandths: 501 to 999, or 1000 only when it is all. */
export function permille(part: number, whole: number): number {
  if (part === whole) return 1000;
  return Math.min(999, Math.max(501, Math.round((1000 * part) / whole)));
}

export function codeTotals(ir: CodebaseIR): RepoCard["code"] {
  const count = (status: string) => ir.files.filter((f) => f.status === status).length;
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
    skippedFiles: count("skipped"),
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

/**
 * A Conservatoire room from GitHub's facts, or null when the owner has no commits on its
 * default branch: then it is not her work to show (checklist 3.3).
 */
export function repoNote(repo: { owner: string; name: string }, facts: NoteFacts): RepoNote | null {
  if (facts.ownerCommits.length === 0) return null;
  return RepoNote.parse({
    owner: repo.owner,
    name: repo.name,
    description: facts.description,
    languages: facts.languages,
    ci: siteCi(facts.ci),
    ownerCommits: [...facts.ownerCommits].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)),
    allCommits: facts.allCommits,
  });
}

/** A fork on the bandstand, or null when it has no commits of the owner's or no upstream. */
export function forkNote(repo: { owner: string; name: string }, facts: NoteFacts): ForkNote | null {
  const note = repoNote(repo, facts);
  if (!note || !facts.upstream) return null;
  return ForkNote.parse({ ...note, upstream: facts.upstream });
}

/** Rooms and forks in the order they are shown: most of the owner's commits first. */
export function byOwnerCommits<T extends RepoNote>(notes: readonly T[]): T[] {
  return [...notes].sort(
    (a, b) =>
      b.ownerCommits.length - a.ownerCommits.length ||
      (a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1),
  );
}
