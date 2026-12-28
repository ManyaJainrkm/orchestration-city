/**
 * The rules of a visitor's city (D48): what counts as a username, which repos become halls,
 * and which files of a repo are read. Pure, so the same account gives the same city.
 */
import { classifyPath, isPage, isTestPath, languageOf } from "@orchestration-city/analyzer";
import type { Listed } from "./github.ts";

/** Halls when the visitor picks nothing, and the most they can pick. */
export const USUAL_HALLS = 8;
/** Of those, at most this many are chosen for their stars, if they have at least so many. */
const STARRED = 4;
const STARS = 5;
export const MOST_HALLS = 12;
/** Pictures in the gallery besides the halls', so the room stays a room. */
export const MOST_ROOMS = 24;
export const MOST_FORKS = 12;
/** Per repo: how much code is read. The rest is counted and said to be unread. */
export const MOST_FILES = 160;
export const MOST_BYTES = 2_500_000;
/** Of those, web pages, for the scripts inside them. Generated manuals can have thousands. */
export const MOST_PAGES = 24;
/** In a repo over those limits, larger files wait, so more of the project is heard. */
const LARGE = 24_000;
/** The same windows as the site's own city (config/city.config.json). A test compares them. */
export const WINDOW_DAYS = 30;
export const STALE_AFTER_DAYS = 30;

/** GitHub's names for the languages the analyzer reads. */
const READ = new Set([
  "Python",
  "Jupyter Notebook",
  "JavaScript",
  "TypeScript",
  "Java",
  "Kotlin",
  "C#",
  "Go",
  "Rust",
  "C",
  "C++",
  "Ruby",
  "PHP",
  "Vue",
  "Svelte",
]);
/** Languages whose repos often hold readable code beside them, tried when there is room. */
const MAYBE = new Set(["HTML", "CSS", "SCSS", "Astro", "Shell", "Makefile"]);

/** "octocat" from "@octocat", "github.com/octocat/hello" or "https://github.com/octocat". */
export function loginFrom(typed: string): string | null {
  const text = typed.trim().replace(/^@/, "");
  const link = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([^/?#]+)/i.exec(text);
  const login = link?.[1] ?? text;
  return /^[A-Za-z0-9](?:[A-Za-z0-9_-]{0,38})$/.test(login) ? login : null;
}

/** How likely the city can read a repo's code: 2 in a language it reads, 1 perhaps, 0 not. */
export function chance(repo: Listed): 0 | 1 | 2 {
  if (repo.size === 0) return 0;
  // GitHub often leaves a fork's language out, so nothing listed does not mean nothing there.
  if (repo.language === null) return repo.fork ? 1 : 0;
  return READ.has(repo.language) ? 2 : MAYBE.has(repo.language) ? 1 : 0;
}

/**
 * The repos to read. First the account's best known, up to four with the most stars, then the
 * team projects it works in (`teams`), then its most recently pushed; repos in a language the city reads come before web pages and scripts
 * that may hold some. Archived repos only fill places left over, and a fork is read only
 * when the visitor picks it: it is mostly someone else's work.
 */
export function chooseHalls(
  repos: readonly Listed[],
  picked: readonly string[],
  teams: readonly Listed[] = [],
): Listed[] {
  if (picked.length > 0) {
    const wanted = new Set(picked.map((n) => n.toLowerCase()));
    const named = (r: Listed) => wanted.has(r.name.toLowerCase());
    const theirs = (r: Listed) => wanted.has(`${r.owner}/${r.name}`.toLowerCase());
    return [...teams.filter(theirs), ...repos.filter(named)]
      .filter((r) => r.size > 0)
      .slice(0, MOST_HALLS);
  }
  const own = repos.filter((r) => !r.fork);
  const readable = own.filter((r) => chance(r) === 2 && !r.archived);
  const known = readable
    .filter((r) => r.stars >= STARS)
    .sort((a, b) => b.stars - a.stars || (a.name < b.name ? -1 : 1))
    .slice(0, STARRED);
  const recent = readable.filter((r) => !known.includes(r));
  const archived = own.filter((r) => chance(r) === 2 && r.archived);
  const perhaps = own.filter((r) => chance(r) === 1);
  const shared = teams.filter((r) => chance(r) > 0);
  return [...known, ...shared, ...recent, ...archived, ...perhaps].slice(0, USUAL_HALLS);
}

/** An address a page may link to: https only, and no name or password in it. */
export function safeAddress(url: string | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(/^[a-z]+:/i.test(url) ? url : `https://${url}`);
    const known = u.protocol === "https:" && u.username === "" && u.password === "";
    return known && u.hostname.includes(".") ? u.href : null;
  } catch {
    return null;
  }
}

const topFolder = (path: string) => (path.includes("/") ? path.slice(0, path.indexOf("/")) : "");

/**
 * Which source files to read when a repo has more than the limits allow. The top folders
 * take turns, each giving its largest file next, so every part of the project is heard; very
 * large files wait until the others have had their turn; web pages come after the source
 * files, and tests last. Returned in the order chosen.
 */
export function filesToRead(files: readonly { path: string; size: number }[]): string[] {
  const source = files.filter((f) => classifyPath(f.path, f.size).analyze);
  const chosen: string[] = [];
  let bytes = 0;
  const turnOf = (path: string) => (isTestPath(path) ? 2 : isPage(path) ? 1 : 0);
  for (const turnNow of [0, 1, 2]) {
    const most = turnNow === 1 ? Math.min(MOST_FILES, chosen.length + MOST_PAGES) : MOST_FILES;
    const folders = new Map<string, { path: string; size: number }[]>();
    for (const f of source) {
      if (turnOf(f.path) !== turnNow) continue;
      const key = topFolder(f.path);
      folders.set(key, [...(folders.get(key) ?? []), f]);
    }
    const turns = [...folders]
      .sort((a, b) => (a[0] < b[0] ? -1 : 1))
      .map(([, list]) =>
        list.sort(
          (a, b) =>
            Number(a.size > LARGE) - Number(b.size > LARGE) ||
            b.size - a.size ||
            (a.path < b.path ? -1 : 1),
        ),
      );
    for (let round = 0; turns.some((t) => round < t.length); round++)
      for (const turn of turns) {
        const f = turn[round];
        if (!f || chosen.length >= most || bytes + f.size > MOST_BYTES) continue;
        chosen.push(f.path);
        bytes += f.size;
      }
  }
  return chosen;
}

/** Workflow files in a tree. */
export const workflowsIn = (files: readonly { path: string }[]) =>
  files.map((f) => f.path).filter((p) => /^\.github\/workflows\/[^/]+\.ya?ml$/.test(p));

export { languageOf };
