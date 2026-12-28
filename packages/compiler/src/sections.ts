/**
 * The orchestra's sections (docs/score-rules.md section 6). A section is a folder that holds
 * functions; what starts in the folder, or else its language, says what kind of code it is,
 * and the kind picks its instrument. The hall seats its players by the same function, so
 * what a visitor sees playing is what they hear.
 */
import {
  type CodebaseIR,
  type EntryKind,
  type Instrument,
  splitSymbolId,
} from "@orchestration-city/schema";
import { readingOrder, type Playable } from "./order.ts";

/** One file with functions in it, by anyone, not counting starter-template code. */
export interface FileSize {
  path: string;
  functions: number;
  /** How many of them the owner wrote. */
  mine: number;
  /** What starts in it: the first kind in ROLES that the file has. */
  starts: EntryKind | null;
}

/** What a folder is for, as far as its starting points or its language say. */
export type Work = "web" | "services" | "scripts" | "tests";

export interface SectionPlan {
  /** The folder, or the file when all code is in one folder; "" is the top; null is the rest. */
  path: string | null;
  files: FileSize[];
  functions: number;
  mine: number;
  work: Work;
  instrument: Instrument;
}

export const MAX_SECTIONS = 5;

/**
 * The instruments each kind of code asks for, the one it likes best first. Web code is what
 * people look at: violins, the voice at the front. Services are what the rest stands on:
 * cellos. Scripts run through data as a hand runs over a harp. Tests are plucked: short,
 * exact taps, one after another. A section takes the first that no larger one has, and there
 * are as many instruments as sections, so every folder has a sound of its own. Bowed and
 * plucked take turns, so few pieces are without a bow.
 */
export const LIKES: Record<Work, readonly Instrument[]> = {
  web: ["violin", "viola", "harp", "cello", "pizzicato"],
  services: ["cello", "violin", "harp", "viola", "pizzicato"],
  scripts: ["harp", "violin", "cello", "pizzicato", "viola"],
  tests: ["pizzicato", "viola", "harp", "violin", "cello"],
};

/** What starts in a file says what it is for. */
const WORK_OF: Partial<Record<EntryKind, Work>> = {
  test: "tests",
  "ui-component": "web",
  route: "services",
  "worker-handler": "services",
  "durable-object": "services",
};
const ROLES: readonly EntryKind[] = [
  "test",
  "ui-component",
  "route",
  "worker-handler",
  "durable-object",
];

/** Without a starting point its language does: the web's, those for data, then the rest. */
const WEB = /\.([cm]?[jt]sx?)$/i;
const DATA = /\.(py|ipynb|rb|rake)$/i;
const workOfPath = (path: string): Work =>
  WEB.test(path) ? "web" : DATA.test(path) ? "scripts" : "services";

/** Every file that holds functions, sorted by path. */
export function filesOf(ir: CodebaseIR, order: readonly Playable[] = readingOrder(ir)): FileSize[] {
  const kinds = new Map<string, Set<EntryKind>>();
  for (const e of ir.entryPoints) {
    const { path } = splitSymbolId(e.symbol);
    kinds.set(path, (kinds.get(path) ?? new Set<EntryKind>()).add(e.kind));
  }
  const files = new Map<string, FileSize>();
  for (const p of order) {
    if (p.template || p.lines === 0) continue;
    const starts = ROLES.find((k) => kinds.get(p.path)?.has(k)) ?? null;
    const f = files.get(p.path) ?? { path: p.path, functions: 0, mine: 0, starts };
    f.functions++;
    if (2 * p.ownerLines > p.lines) f.mine++;
    files.set(p.path, f);
  }
  return [...files.values()].sort((a, b) => (a.path < b.path ? -1 : 1));
}

const folderOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf("/")));
const sum = (files: readonly FileSize[], key: "functions" | "mine") =>
  files.reduce((n, f) => n + f[key], 0);

/**
 * At most five sections: folders the owner wrote in are named first, then the largest, and
 * the rest share one. When everything is in one folder, its files are the sections instead.
 * The largest comes first, after it the others, then the tests; ties go by name, so the
 * seating never changes between visits.
 */
export function planSections(files: readonly FileSize[]): SectionPlan[] {
  const folders = new Set(files.map((f) => folderOf(f.path)));
  const groups = new Map<string, FileSize[]>();
  for (const f of files) {
    const key = folders.size > 1 ? folderOf(f.path) : f.path;
    groups.set(key, [...(groups.get(key) ?? []), f]);
  }
  const all = [...groups].map(([path, list]) => ({
    path: path as string | null,
    files: list.sort((a, b) => b.mine - a.mine || b.functions - a.functions || byPath(a, b)),
    functions: sum(list, "functions"),
    mine: sum(list, "mine"),
  }));
  const bySize = (a: (typeof all)[number], b: (typeof all)[number]) =>
    b.functions - a.functions || byPath(a, b);
  all.sort((a, b) => b.mine - a.mine || bySize(a, b));
  const kept = all.length > MAX_SECTIONS ? MAX_SECTIONS - 1 : all.length;
  const named = all.slice(0, kept).sort(bySize);
  const rest = all.slice(kept).flatMap((g) => g.files);
  if (rest.length > 0)
    named.push({
      path: null,
      files: rest,
      functions: sum(rest, "functions"),
      mine: sum(rest, "mine"),
    });

  // The first section opens the piece with the repo's name: the code, not its tests.
  const seated = named.map((g) => ({ ...g, work: workOf(g.files) }));
  const last = (g: { work: Work }) => (g.work === "tests" ? 1 : 0);
  seated.sort((a, b) => last(a) - last(b));

  const taken = new Set<Instrument>();
  return seated.map(({ work, ...g }) => {
    const instrument = LIKES[work].find((i) => !taken.has(i)) ?? LIKES[work][0] ?? "violin";
    taken.add(instrument);
    return { ...g, work, instrument };
  });
}

const byPath = (a: { path: string | null }, b: { path: string | null }) =>
  (a.path ?? "") < (b.path ?? "") ? -1 : 1;

/** The kind of work with the most functions behind it: first among files where something starts. */
function workOf(files: readonly FileSize[]): Work {
  const starting = files.filter((f) => f.starts && WORK_OF[f.starts]);
  const votes = new Map<Work, number>();
  for (const f of starting.length > 0 ? starting : files) {
    const work = (f.starts && WORK_OF[f.starts]) ?? workOfPath(f.path);
    votes.set(work, (votes.get(work) ?? 0) + f.functions);
  }
  const order = Object.keys(LIKES) as Work[];
  return order.sort((a, b) => (votes.get(b) ?? 0) - (votes.get(a) ?? 0))[0] ?? "web";
}
