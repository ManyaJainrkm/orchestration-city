import { City, Manifest, type RepoCard, RepoFiles, Score } from "@orchestration-city/schema";

export interface Site {
  manifest: Manifest;
  city: City;
}

async function json(url: string): Promise<unknown> {
  const res = await fetch(url, { cache: "no-cache" });
  if (!res.ok) throw new Error(`${url}: ${String(res.status)}`);
  return res.json();
}

/** The manifest first (it is written last), then the generation it names. */
export async function loadSite(): Promise<Site> {
  const manifest = Manifest.parse(await json("manifest.json"));
  const city = City.parse(await json(`data/${manifest.generationId}/city.json`));
  return { manifest, city };
}

/** The music of a repo, or null when it has none. */
export type ScoreOf = (repo: Pick<RepoCard, "owner" | "name">) => Promise<Score | null>;

/** The site's own scores are one file each, fetched when a hall is entered. */
export const loadScore =
  ({ manifest }: Pick<Site, "manifest">): ScoreOf =>
  async ({ owner, name }) =>
    Score.parse(await json(`data/${manifest.generationId}/scores/${owner}__${name}.json`));

/** Every file of a repo, or null when the data does not list them. */
export type FilesOf = (repo: Pick<RepoCard, "owner" | "name">) => Promise<RepoFiles | null>;

/** Fetched when the programme is opened at its Files page. */
export const loadFiles =
  ({ manifest }: Pick<Site, "manifest">): FilesOf =>
  async ({ owner, name }) => {
    try {
      const path = `data/${manifest.generationId}/files/${owner}__${name}.json`;
      return RepoFiles.parse(await json(path));
    } catch {
      return null; // data from before there were lists: the page shows the files that play
    }
  };
