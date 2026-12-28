/**
 * What the visitor can read in their seat: the repo's README and its source files, exactly as
 * they were at the analyzed commit. They come from GitHub's file host when asked for, need no
 * sign-in and do not count toward its hourly limit; each is kept while the page is open.
 */
import type { RepoCard } from "@orchestration-city/schema";
import { fileUrl, rawUrl } from "../lib.ts";
import type { Resolve } from "./markdown.ts";

type At = Pick<RepoCard, "owner" | "name" | "commit">;

/** Longer files are read on GitHub: this many characters is about ten thousand lines. */
const LONGEST = 400_000;

export type Page =
  | { kind: "text"; path: string; text: string }
  | { kind: "missing" }
  | { kind: "long" }
  /** Not text: a font, a sound, a database. */
  | { kind: "binary" }
  | { kind: "failed" };

const kept = new Map<string, Promise<Page>>();

async function read(url: string, path: string): Promise<Page> {
  try {
    const res = await fetch(url, { cache: "force-cache" });
    if (res.status === 404) return { kind: "missing" };
    if (!res.ok) return { kind: "failed" };
    const text = await res.text();
    if (text.slice(0, 4000).includes("\0")) return { kind: "binary" };
    return text.length > LONGEST ? { kind: "long" } : { kind: "text", path, text };
  } catch {
    return { kind: "failed" };
  }
}

export function source(r: At, path: string): Promise<Page> {
  const url = rawUrl(r, r.commit, path);
  const have = kept.get(url);
  if (have) return have;
  const page = read(url, path);
  kept.set(url, page);
  // Not reaching GitHub is asked again the next time.
  void page.then((p) => p.kind === "failed" && kept.delete(url));
  return page;
}

/** Where projects keep it, most common first. GitHub shows the first one found too. */
const READMES = ["README.md", "readme.md", "Readme.md", "README.rst", "README.txt", "README"];

export async function readme(r: At): Promise<Page> {
  for (const path of READMES) {
    const page = await source(r, path);
    if (page.kind !== "missing") return page;
  }
  return { kind: "missing" };
}

/** A README's links: to the web as they are, and to the repo's own files on GitHub. */
export const linksFrom =
  (r: At): Resolve =>
  (href) => {
    if (/^https?:\/\//i.test(href)) return href;
    // Within the page, or a scheme that is not a web page (mail, scripts).
    if (href === "" || href.startsWith("#") || /^[a-z][a-z0-9+.-]*:/i.test(href)) return null;
    if (href.startsWith("//")) return null;
    const path = href.replace(/^(\.\/|\/)+/, "").replace(/[?#].*$/, "");
    return path === "" || path.split("/").includes("..") ? null : fileUrl(r, path);
  };
