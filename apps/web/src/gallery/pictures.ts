/**
 * What hangs in the gallery: every project of the owner's, one picture each. A project with
 * a public site shows its front page, filmed; one with a poster of its own shows that; for a
 * visitor's repos a picture is looked for (search.ts); the others get a painted poster with
 * their name. The films come first, in the order of the config's live addresses, then the
 * projects' own posters, then what was found, front pages first.
 */
import type { City, ForkNote, RepoCard, RepoNote } from "@orchestration-city/schema";
import type { Found } from "./search.ts";

/** One entry of loops.json, which scripts/record-sites.ts writes. */
export interface Loop {
  url: string;
  /** The day it was filmed, for example "2026-12-21". */
  filmedOn: string;
  seconds: number;
}

/** One entry of prints.json: a poster the project's authors made, and its size in pixels. */
export interface Print {
  width: number;
  height: number;
}

export interface Picture {
  /** "owner/name". */
  key: string;
  owner: string;
  name: string;
  live: string | null;
  /** The film of its front page, when there is one of the address it has now. */
  loop: Loop | null;
  /** The project's own poster, when it has one and no film. */
  print: Print | null;
  /** What the search found of a visitor's repo, and whether GitHub's limit cut it short. */
  found: Found | null;
  limited: boolean;
  /** A concert hall, a smaller repo of the owner's, or a fork they contributed to. */
  about:
    | { kind: "hall"; repo: RepoCard }
    | { kind: "room"; repo: RepoNote }
    | { kind: "fork"; repo: ForkNote };
}

export function picturesOf(
  city: City,
  loops: Readonly<Record<string, Loop>>,
  prints: Readonly<Record<string, Print>> = {},
): Picture[] {
  const all = [
    ...city.halls.flatMap((h) => h.repos.map((repo) => ({ kind: "hall" as const, repo }))),
    ...city.conservatoire.map((repo) => ({ kind: "room" as const, repo })),
    ...city.bandstand.map((repo) => ({ kind: "fork" as const, repo })),
  ].map((about): Picture => {
    const { owner, name, live } = about.repo;
    const key = `${owner}/${name}`;
    // A film of an address the project has left would show the wrong thing.
    const film = loops[key];
    const loop = film && film.url === live ? film : null;
    const print = loop ? null : (prints[key] ?? null);
    return { key, owner, name, live, loop, print, found: null, limited: false, about };
  });
  const order = Object.keys(loops);
  const films = all
    .filter((p) => p.loop)
    .sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  const still = all.filter((p) => !p.loop);
  return [...films, ...still.filter((p) => p.print), ...still.filter((p) => !p.print)];
}

/** Films, then prints, then front pages, images and charts that were found, then posters. */
const rank = (p: Picture) =>
  p.loop
    ? 0
    : p.print
      ? 1
      : !p.found || !p.found.copy
        ? 5
        : { page: 2, image: 3, chart: 4 }[p.found.kind];

/** The pictures in the order they hang, once the search has found what it can. */
export const inOrder = (pictures: readonly Picture[]): Picture[] =>
  pictures
    .map((p, i) => ({ p, i }))
    .sort((a, b) => rank(a.p) - rank(b.p) || a.i - b.i)
    .map(({ p }) => p);

/** The shape of a filmed page, and of a tall picture seen part by part. */
export const PAGE = 1.6;
const TALL = 0.75;

/**
 * How a found picture fits its frame: its width over its height there, and how much of its
 * height shows at once. Less than all of it, and it glides slowly up and down.
 */
export function framed({ kind, width, height }: Found): { shape: number; part: number } {
  const own = width / height;
  const shape = kind === "page" ? PAGE : own < 0.5 ? TALL : own;
  return { shape, part: Math.min(1, own / shape) };
}

/** Hosts whose sites may be shown inside another page, as far as anyone can know. */
const FRAMES =
  /\.(github\.io|vercel\.app|netlify\.app|pages\.dev|workers\.dev|onrender\.com|web\.app|firebaseapp\.com|surge\.sh|fly\.dev)$/i;
export function mayFrame(address: string): boolean {
  try {
    const url = new URL(address);
    return url.protocol === "https:" && FRAMES.test(url.hostname);
  } catch {
    return false;
  }
}
