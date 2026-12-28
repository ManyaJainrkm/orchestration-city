/**
 * Finds a picture of each repo in a visitor's gallery (D57), in this order: the front page of
 * its live site, a web page in the repo, a screenshot or poster its README or its folders
 * show, a chart from a notebook. A picture that cannot be found stays a painted poster.
 *
 * README, pages and images come from GitHub's raw file host, which has no hourly limit. Only
 * a repo's list of files counts against it, so that is asked last, and not at all when few
 * requests are left. Nothing that is fetched is ever run.
 */
import { rawUrl } from "../lib.ts";
import { Github, GithubError, readTree } from "../visit/github.ts";
import { SURE, chartIn, type Entry, imagesOf, liveIn, notebooksOf, pagesOf } from "./find.ts";
import type { Drawn, Get } from "./page.ts";

export interface Wanted {
  owner: string;
  name: string;
  /** The analyzed commit, when the repo has a hall. */
  commit: string | null;
  live: string | null;
}

export interface Found {
  kind: "page" | "image" | "chart";
  /** Where it was: the live site, the README, a file of the repo. */
  from: "live" | "readme" | "repo";
  /** The file's path or the address, as the panel names it, and where that can be seen. */
  what: string;
  link: string;
  /** For an <img>: an address or the picture itself. */
  src: string;
  width: number;
  height: number;
  /** A copy to paint on the wall, or null when its host lets other sites only link to it. */
  copy: CanvasImageSource | null;
  /** The file itself when it is an animation, to play it on the wall. */
  moving: Blob | null;
}

export interface Look {
  found: Found | null;
  /** GitHub's hourly limit kept the list of files from being read. */
  limited: boolean;
}

/** An image once it has been decoded and looked at. */
export interface Seen {
  src: string;
  width: number;
  height: number;
  copy: CanvasImageSource | null;
}

/** The parts that need a browser, so that the order of the search is tested without one. */
export interface Eyes {
  /** Decodes an image; null when it is too small, blank or no image at all. */
  see: (image: Blob) => Promise<Seen | null>;
  /** An image its host does not let be read: only its size can be known. */
  glimpse: (address: string) => Promise<Seen | null>;
  /** Draws a page from its HTML (page.ts). */
  draw: (html: string, address: string, get: Get) => Promise<Drawn | null>;
  /** A drawn page as something an <img> can show. */
  keep: (canvas: HTMLCanvasElement) => Promise<Seen | null>;
}

/** Requests to GitHub left alone, for the city's own pages and the next city. */
export const KEEP_BACK = 12;
/** Images tried for one repo before giving up. */
const TRIES = 5;

/** A file from the web as it is, or null when it cannot be had; never waits for ever. */
export const fetched =
  (get: typeof fetch = (input, init) => globalThis.fetch(input, init)): Get =>
  async (url) => {
    try {
      const res = await get(url, {
        cache: "force-cache",
        credentials: "omit",
        referrerPolicy: "no-referrer",
        // GitHub answers in the end; another host may never.
        signal: AbortSignal.timeout(
          url.startsWith("https://raw.githubusercontent.com/") ? 25_000 : 9000,
        ),
      });
      if (!res.ok || Number(res.headers.get("content-length") ?? 0) > 12_000_000) return null;
      return await res.blob();
    } catch {
      return null;
    }
  };

const READMES = ["README.md", "readme.md", "Readme.md", "docs/README.md"];
const FRONT_PAGES = ["index.html", "docs/index.html", "public/index.html"];
const isReadme = /^(docs\/|\.github\/)?readme\.(md|markdown|mdx)$/i;

export async function lookFor(
  repo: Wanted,
  tools: { gh: Pick<Github, "get" | "budget">; get: Get; eyes: Eyes },
): Promise<Look> {
  const { gh, get, eyes } = tools;
  const at = repo.commit ?? "HEAD";
  const raw = (path: string) => rawUrl(repo, at, path);
  const blob = (path: string) =>
    `https://github.com/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.name)}/blob/${at}/${path.split("/").map(encodeURIComponent).join("/")}`;
  const read = async (path: string) => (await get(raw(path)))?.text() ?? null;

  let files: Entry[] | null = null;
  let limited = false;
  const list = async () => {
    try {
      files = (await readTree(gh, repo, at)).files;
    } catch (err) {
      if (!(err instanceof GithubError)) throw err;
      limited = err.problem.kind === "limit";
    }
  };
  // A hall's list is still here from building the city, and asking for it again is free.
  if (repo.commit) await list();

  let readme: { path: string; text: string } | null = null;
  const names = files
    ? (files as Entry[]).map((f) => f.path).filter((p) => isReadme.test(p))
    : READMES;
  for (const path of names.sort((a, b) => a.length - b.length)) {
    const text = await read(path);
    if (text === null) continue;
    readme = { path, text };
    break;
  }

  const show = (seen: Seen, rest: Pick<Found, "kind" | "from" | "what" | "link">): Found => ({
    ...seen,
    ...rest,
    moving: null,
  });
  /** A page that could be drawn but lost its styles, kept in case nothing better turns up. */
  let plain: Found | null = null;
  const page = async (
    html: string,
    address: string,
    rest: Pick<Found, "from" | "what" | "link">,
  ) => {
    // In a repo, "/style.css" means the folder the site is served from: the page's own.
    const root = address.slice(0, address.lastIndexOf("/") + 1);
    const inRepo = rest.from === "repo";
    const within: Get = (url) => {
      const host = new URL(address).origin;
      const outside = inRepo && url.startsWith(host) && !url.startsWith(raw(""));
      return get(outside ? root + url.slice(host.length + 1) : url);
    };
    const drawn = await eyes.draw(html, address, within).catch(() => null);
    const seen = drawn && (await eyes.keep(drawn.canvas));
    if (!seen) return null;
    const found = show(seen, { kind: "page", ...rest });
    if (drawn.styled) return found;
    plain ??= found;
    return null;
  };

  // 1. The front page of the live site.
  const live = repo.live ?? liveIn(readme?.text ?? "");
  let card: string | null = null;
  if (live) {
    const html = await (await get(live))?.text();
    if (html) {
      const found = await page(html, live, { from: "live", what: live, link: live });
      if (found) return { found, limited };
      card = socialCard(html, live);
    }
  }

  // 2. A web page in the repo.
  const tried = new Set<string>();
  const pages = async (paths: readonly string[]) => {
    for (const path of paths) {
      if (tried.has(path)) continue;
      tried.add(path);
      const html = await read(path);
      if (html === null) continue;
      const found = await page(html, raw(path), { from: "repo", what: path, link: blob(path) });
      if (found) return found;
    }
    return null;
  };
  // 3. What the README shows, and images that say what they are.
  /** The first that can only be linked to, not read. */
  let glimpsed: Found | null = null;
  const images = async () => {
    // Without the list of files there may be a better one: only a sure one is taken yet.
    const all = imagesOf({ ...repo, readme, files }).filter(
      (c) => !tried.has(c.at) && (files !== null || limited || c.score >= SURE),
    );
    for (const { at: place, from } of all.slice(0, TRIES)) {
      tried.add(place);
      const away = /^https:/i.test(place);
      const rest = { kind: "image", from, what: place, link: away ? place : blob(place) } as const;
      const file = await get(away ? place : raw(place));
      const seen = file && (await eyes.see(file));
      if (seen) {
        const moving = file.type === "image/gif" || /\.gif$/i.test(place) ? file : null;
        return { ...show(seen, rest), moving };
      }
      if (!file && away && !glimpsed) {
        const some = await eyes.glimpse(place);
        if (some) glimpsed = show(some, rest);
      }
    }
    return null;
  };
  const search = async () =>
    (await pages(files ? pagesOf(files) : FRONT_PAGES)) ?? (await images());

  let found = await search();
  if (!found && !files && !limited) {
    if (gh.budget && gh.budget.left <= KEEP_BACK) limited = true;
    else await list();
    found = await search();
  }
  if (found) return { found, limited };

  // 4. The largest chart in a notebook, then what is left.
  for (const path of notebooksOf(files ?? [])) {
    const png = chartIn((await read(path)) ?? "");
    const seen = png && (await eyes.see(pngOf(png)));
    if (seen)
      return {
        found: show(seen, { kind: "chart", from: "repo", what: path, link: blob(path) }),
        limited,
      };
  }
  if (card && live) {
    const file = await get(card);
    const seen = file && (await eyes.see(file));
    if (seen)
      return {
        found: show(seen, { kind: "image", from: "live", what: live, link: live }),
        limited,
      };
  }
  return { found: plain ?? glimpsed, limited };
}

/** The picture a page gives to sites that link to it. */
export function socialCard(html: string, address: string): string | null {
  for (const [tag] of html.slice(0, 100_000).matchAll(/<meta\s[^>]{1,2000}>/gi)) {
    if (!/(property|name)\s*=\s*["']?(og:image|twitter:image)["'\s]/i.test(tag)) continue;
    const link = /content\s*=\s*(?:"([^"]+)"|'([^']+)')/i.exec(tag);
    try {
      const url = new URL(link?.[1] ?? link?.[2] ?? "", address);
      if (url.protocol === "https:") return url.href;
    } catch {
      // Not an address: the next one may be.
    }
  }
  return null;
}

function pngOf(base64: string): Blob {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  return new Blob([bytes], { type: "image/png" });
}

/** Looks for several repos at once, a few at a time, and says when each is done. */
export async function lookForAll(
  repos: readonly Wanted[],
  look: (repo: Wanted) => Promise<Look>,
  onLook: (repo: Wanted, look: Look) => void,
  { atOnce = 4, stopped }: { atOnce?: number; stopped?: () => boolean } = {},
): Promise<void> {
  let next = 0;
  const one = async () => {
    for (let repo = repos[next++]; repo && !stopped?.(); repo = repos[next++]) {
      let answer: Look = { found: null, limited: false };
      try {
        answer = await look(repo);
      } catch (err) {
        // One odd repo never keeps the others off the wall.
        console.warn(`No picture for ${repo.name}:`, err);
      }
      onLook(repo, answer);
    }
  };
  await Promise.all(Array.from({ length: atOnce }, one));
}
