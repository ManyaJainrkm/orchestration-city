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
import { OWN, type Visit } from "./ways.ts";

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

/** A whole file at the analyzed commit. */
export const fileUrl = (r: Pick<RepoCard, "owner" | "name" | "commit">, path: string) =>
  `${repoUrl(r)}/blob/${r.commit}/${enc(path)}`;

/**
 * A file's text at a commit, from GitHub's raw file host, which does not count against the
 * hourly limit. A commit never changes, so the browser may use its own copy.
 */
export const rawUrl = (r: Pick<RepoCard, "owner" | "name">, commit: string, path: string) =>
  `https://raw.githubusercontent.com/${encodeURIComponent(r.owner)}/${encodeURIComponent(r.name)}/${commit}/${enc(path)}`;

/** A pull request on GitHub, from its number. */
export const pullUrl = (r: Pick<RepoCard, "owner" | "name">, number: number) =>
  `${repoUrl(r)}/pull/${String(number)}`;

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

export const date = (iso: string) =>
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
          "not-checked": "Not looked up for repos without a concert hall.",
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
 * Route from the location hash: the list (scrolled to the bandstand when the visitor walked
 * into it), one repo's Evidence Mode, its concert hall, the gallery in the Conservatoire, or
 * the plaza. With `visit`, the same places in the city of a GitHub username, and the page
 * where its repos are picked (ways.ts).
 */
export type Route = { visit?: Visit } & (
  | { view: "list"; section?: "bandstand" }
  | { view: "evidence"; owner: string; name: string }
  | { view: "hall"; owner: string; name: string }
  | { view: "gallery" }
  | { view: "city" }
  | { view: "choose" }
);

const NAME = String.raw`[A-Za-z0-9_.-]+`;

export function parseRoute(hash: string): Route {
  const [path = "", query = ""] = hash.split("?");
  const visited = new RegExp(`^#/city/(${NAME})(?:/(.*))?$`).exec(path);
  if (visited?.[1]) {
    const picked = (new URLSearchParams(query).get("repos") ?? "")
      .split(",")
      .filter((n) => new RegExp(`^(?:${NAME}/)?${NAME}$`).test(n));
    const visit = { login: visited[1], picked };
    const rest = visited[2] ?? "";
    const at = new RegExp(`^(repo|hall)/(?:(${NAME})/)?(${NAME})$`).exec(rest);
    if (at?.[3])
      return {
        visit,
        view: at[1] === "hall" ? "hall" : "evidence",
        owner: at[2] ?? visit.login,
        name: at[3],
      };
    if (rest === "projects") return { visit, view: "list" };
    if (rest === "bandstand") return { visit, view: "list", section: "bandstand" };
    if (rest === "conservatoire") return { visit, view: "gallery" };
    if (rest === "choose") return { visit, view: "choose" };
    return { visit, view: "city" };
  }
  if (path === OWN.plaza) return { view: "city" };
  if (path === OWN.gallery) return { view: "gallery" };
  if (path === OWN.bandstand) return { view: "list", section: "bandstand" };
  const m = new RegExp(`^#/(repo|hall)/(${NAME})/(${NAME})$`).exec(path);
  if (!m?.[2] || !m[3]) return { view: "list" };
  return { view: m[1] === "hall" ? "hall" : "evidence", owner: m[2], name: m[3] };
}

/** "2026-12-21" as "21 December 2026". */
export const longDate = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { dateStyle: "long", timeZone: "UTC" });
