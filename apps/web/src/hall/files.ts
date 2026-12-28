/**
 * Every file of a repo as the programme's Files page shows it (D56): in its folders, with
 * whether the orchestra plays it and, if not, what it is instead. Pure: no DOM.
 */
import type { FileFate, RepoFiles } from "@orchestration-city/schema";

export type Kind =
  | "plays"
  | "quiet"
  | "template"
  | "library"
  | "built"
  | "types"
  | "unread"
  | "page"
  | "style"
  | "picture"
  | "sound"
  | "film"
  | "font"
  | "words"
  | "data"
  | "settings"
  | "other";

/** One file of the kind, and many: the words beside a file, and in the count at the top. */
export const KINDS: Record<Kind, readonly [one: string, many: string]> = {
  plays: ["plays", "played"],
  quiet: ["no functions", "code without functions"],
  template: ["starter template", "starter template"],
  library: ["library", "libraries"],
  built: ["made by a tool", "made by tools"],
  types: ["types only", "types only"],
  unread: ["not read", "not read"],
  page: ["page", "pages"],
  style: ["style sheet", "style sheets"],
  picture: ["picture", "pictures"],
  sound: ["sound", "sounds"],
  film: ["film", "films"],
  font: ["font", "fonts"],
  words: ["document", "documents"],
  data: ["data", "data"],
  settings: ["settings", "settings"],
  other: ["other", "other"],
};

const ENDINGS: readonly [Kind, string][] = [
  ["page", "html htm xhtml vue svelte astro ejs hbs jinja jinja2 pug erb"],
  ["style", "css scss sass less styl"],
  ["picture", "png jpg jpeg gif webp svg ico avif bmp tif tiff heic psd fig"],
  ["sound", "mp3 wav ogg m4a flac aac mid midi"],
  ["film", "mp4 webm mov avi mkv m4v"],
  ["font", "ttf otf woff woff2 eot"],
  ["words", "md mdx markdown txt rst adoc pdf doc docx ppt pptx tex bib"],
  ["data", "json jsonl ndjson csv tsv xml parquet feather pkl npy npz h5 sqlite db sql xls xlsx"],
  ["settings", "yml yaml toml ini cfg conf env lock properties gradle dockerfile"],
];
const KIND_OF = new Map(ENDINGS.flatMap(([kind, all]) => all.split(" ").map((e) => [e, kind])));
const SETTINGS =
  /^(\..+|dockerfile.*|makefile|package(-lock)?\.json|tsconfig.*\.json|procfile|go\.(mod|sum)|requirements.*\.txt|cmakelists\.txt)$/i;
const WORDS = /^(license|licence|readme|changelog|authors|notice|contributing|copying)(\..+)?$/i;

export function kindOf(path: string, fate: FileFate): Kind {
  switch (fate) {
    case "plays":
      return "plays";
    case "template":
      return "template";
    case "no-functions":
      return "quiet";
    case "vendored":
    case "minified":
      return "library";
    case "generated":
      return "built";
    case "declarations":
      return "types";
    case "not-read":
    case "failed":
    case "too-large":
      return "unread";
    case "unsupported-language": {
      const name = path.slice(path.lastIndexOf("/") + 1);
      if (SETTINGS.test(name)) return "settings";
      if (WORDS.test(name)) return "words";
      return KIND_OF.get(name.slice(name.lastIndexOf(".") + 1).toLowerCase()) ?? "other";
    }
  }
}

export interface Leaf {
  name: string;
  path: string;
  kind: Kind;
}
export interface Folder {
  /** Its own name, or several joined when each holds nothing but the next. */
  name: string;
  path: string;
  folders: Folder[];
  files: Leaf[];
  /** Files in it and below it, and how many of those play. */
  count: number;
  plays: number;
}

/** The files in their folders. Folders come before files, as on GitHub. */
export function treeOf(files: RepoFiles["files"]): Folder {
  const top: Folder = { name: "", path: "", folders: [], files: [], count: 0, plays: 0 };
  const known = new Map([["", top]]);
  const folder = (path: string): Folder => {
    const have = known.get(path);
    if (have) return have;
    const cut = path.lastIndexOf("/");
    const made: Folder = {
      name: path.slice(cut + 1),
      path,
      folders: [],
      files: [],
      count: 0,
      plays: 0,
    };
    known.set(path, made);
    folder(cut < 0 ? "" : path.slice(0, cut)).folders.push(made);
    return made;
  };
  for (const [path, fate] of files) {
    const cut = path.lastIndexOf("/");
    const kind = kindOf(path, fate);
    folder(cut < 0 ? "" : path.slice(0, cut)).files.push({ name: path.slice(cut + 1), path, kind });
  }
  const settle = (f: Folder): Folder => {
    f.folders = f.folders.map(settle);
    f.count = f.files.length + f.folders.reduce((n, d) => n + d.count, 0);
    f.plays =
      f.files.filter((l) => l.kind === "plays").length + f.folders.reduce((n, d) => n + d.plays, 0);
    const [only] = f.folders;
    if (f.path !== "" && f.files.length === 0 && f.folders.length === 1 && only)
      return { ...only, name: `${f.name}/${only.name}` };
    return f;
  };
  return settle(top);
}

/** How many files there are of each kind: those that play, then the most common first. */
export function tallyOf(files: RepoFiles["files"]): [Kind, number][] {
  const n = new Map<Kind, number>();
  for (const [path, fate] of files) {
    const kind = kindOf(path, fate);
    n.set(kind, (n.get(kind) ?? 0) + 1);
  }
  return [...n].sort((a, b) => Number(b[0] === "plays") - Number(a[0] === "plays") || b[1] - a[1]);
}
