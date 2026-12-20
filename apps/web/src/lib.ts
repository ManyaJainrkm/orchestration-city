/**
 * Pure helpers for the list view and Evidence Mode. Every link is built here from config
 * facts (owner, name, commit, path, lines), never taken from repo content (PLAN 4.9).
 */
import {
  splitSymbolId,
  type EvidenceSymbol,
  type RepoCard,
  type SiteCi,
} from "@orchestration-city/schema";

const enc = (path: string) => path.split("/").map(encodeURIComponent).join("/");

export const repoUrl = (r: Pick<RepoCard, "owner" | "name">) =>
  `https://github.com/${encodeURIComponent(r.owner)}/${encodeURIComponent(r.name)}`;

export function permalink(
  r: Pick<RepoCard, "owner" | "name" | "commit">,
  e: EvidenceSymbol,
): string {
  const { path } = splitSymbolId(e.symbol);
  return `${repoUrl(r)}/blob/${r.commit}/${enc(path)}#L${String(e.lines.start)}-L${String(e.lines.end)}`;
}

/** A commit on GitHub, from its hash; the Conservatoire and the bandstand link to these. */
export const commitUrl = (r: Pick<RepoCard, "owner" | "name">, hash: string) =>
  `${repoUrl(r)}/commit/${hash}`;

export const runUrl = (r: Pick<RepoCard, "owner" | "name">, runId: number) =>
  `${repoUrl(r)}/actions/runs/${String(runId)}`;

/** "src/app.py" and "Store/save" from a stable ID. */
export function place(e: EvidenceSymbol): { path: string; name: string } {
  const { path, qualname } = splitSymbolId(e.symbol);
  return { path, name: qualname };
}

const date = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

/** The words for a CI state. "No CI configured" is neutral, never a warning. */
export function ciText(ci: SiteCi): {
  label: string;
  detail: string;
  tone: "good" | "bad" | "neutral";
} {
  switch (ci.state) {
    case "passing":
      return {
        label: "CI passing",
        detail: `Last run passed (${date(ci.lastCompletedAt)}).`,
        tone: "good",
      };
    case "failing": {
      const runs =
        ci.consecutiveFailures === 1 ? "1 run" : `${String(ci.consecutiveFailures)} runs in a row`;
      return {
        label: "CI failing",
        detail: `Failing since ${date(ci.failingSince)}, ${runs}.`,
        tone: "bad",
      };
    }
    case "in-progress":
      return {
        label: "CI running",
        detail:
          ci.lastVerdict === null
            ? "A run was in progress at the last update."
            : `A run was in progress at the last update. The run before it ${ci.lastVerdict === "passing" ? "passed" : "failed"}.`,
        tone: "neutral",
      };
    case "no-ci":
      return {
        label: "No CI configured",
        detail: "This repo has no test workflow.",
        tone: "neutral",
      };
    case "stale-unknown":
      return {
        label: "CI unknown",
        detail: {
          "fetch-failed": "GitHub could not be reached at the last update.",
          "no-completed-runs": "The test workflow has no finished runs yet.",
          "too-old": "The last finished run is too old to say anything about today.",
        }[ci.reason],
        tone: "neutral",
      };
  }
}

export const REACH_TEXT: Record<EvidenceSymbol["reach"], string> = {
  entry: "Entry point",
  resolved: "Called",
  inferred: "Called, matched by name",
  unreferenced: "Unreferenced",
};

/** "1.9%" from parts of a whole; one decimal under 10%. */
export function percent(part: number, whole: number): string {
  if (whole === 0) return "0%";
  const p = (100 * part) / whole;
  return `${p < 10 ? p.toFixed(1) : String(Math.round(p))}%`;
}

export const plural = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/** Days between two instants, rounded down. */
export const daysBetween = (from: string, to: Date) =>
  Math.floor((to.getTime() - new Date(from).getTime()) / 86_400_000);

/**
 * Route from the location hash: the list (scrolled to the Conservatoire or the bandstand
 * when the visitor walked into one), one repo's Evidence Mode, or the plaza.
 */
export type Route =
  | { view: "list"; section?: "conservatoire" | "bandstand" }
  | { view: "evidence"; owner: string; name: string }
  | { view: "city" };

export function parseRoute(hash: string): Route {
  if (hash === "#/city") return { view: "city" };
  if (hash === "#/conservatoire" || hash === "#/bandstand")
    return { view: "list", section: hash === "#/bandstand" ? "bandstand" : "conservatoire" };
  const m = /^#\/repo\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/.exec(hash);
  return m?.[1] && m[2] ? { view: "evidence", owner: m[1], name: m[2] } : { view: "list" };
}

export const evidenceHref = (r: Pick<RepoCard, "owner" | "name">) => `#/repo/${r.owner}/${r.name}`;
