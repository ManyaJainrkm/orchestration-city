/**
 * How a repo fits together, for the programme's "Project" page (docs/hall-design.md):
 * its languages, which of its folders call which, and where it starts. Counted from the
 * site data, which the analyzer made by reading the code; nothing here is guessed or named
 * by hand. Pure: no DOM.
 */
import {
  type EntryKind,
  type Language,
  type RepoCard,
  splitSymbolId,
} from "@orchestration-city/schema";
import type { Section } from "./sections.ts";

export const LANGUAGES: Record<Language, string> = {
  python: "Python",
  javascript: "JavaScript",
  jsx: "JavaScript (JSX)",
  typescript: "TypeScript",
  tsx: "TypeScript (TSX)",
  java: "Java",
  kotlin: "Kotlin",
  csharp: "C#",
  go: "Go",
  rust: "Rust",
  c: "C",
  cpp: "C++",
  ruby: "Ruby",
  php: "PHP",
};

/** One section of the orchestra calling into another. */
export interface Call {
  from: number;
  to: number;
  calls: number;
}

export interface Plan {
  /** Places in the list of sections, callers above what they call. */
  order: number[];
  /** Between two sections; `from` and `to` are places in the list of sections. */
  calls: Call[];
}

/**
 * The folders from the top of the program down. A folder that mostly calls others stands
 * above one that is mostly called; those tied keep the order they sit on the stage in.
 */
export function planOf(
  repo: Pick<RepoCard, "files" | "links">,
  sections: readonly Section[],
): Plan {
  const home = new Map(sections.flatMap((s, i) => s.files.map((f) => [f.path, i] as const)));
  const between = new Map<string, Call>();
  const lean = sections.map(() => 0);
  for (const l of repo.links) {
    const from = home.get(repo.files[l.from]?.path ?? "");
    const to = home.get(repo.files[l.to]?.path ?? "");
    if (from === undefined || to === undefined || from === to) continue;
    const key = `${String(from)} ${String(to)}`;
    const call = between.get(key) ?? { from, to, calls: 0 };
    call.calls += l.calls;
    between.set(key, call);
    lean[from] = (lean[from] ?? 0) + l.calls;
    lean[to] = (lean[to] ?? 0) - l.calls;
  }
  return {
    order: sections.map((_, i) => i).sort((a, b) => (lean[b] ?? 0) - (lean[a] ?? 0) || a - b),
    calls: [...between.values()].sort((a, b) => b.calls - a.calls || a.from - b.from),
  };
}

const STARTS: readonly [EntryKind, string][] = [
  ["route", "Web addresses"],
  ["worker-handler", "Worker"],
  ["durable-object", "Durable object"],
  ["ui-component", "Screens and components"],
  ["cli-command", "Commands"],
  ["script", "Programs"],
  ["package-entry", "Package entry"],
  ["test", "Tests"],
];

/**
 * The files something starts in, by what starts there. A program's own start is known only
 * where the owner wrote it: the site data names nobody else's functions.
 */
export function startsOf(
  repo: Pick<RepoCard, "files" | "evidence">,
): { what: string; paths: string[] }[] {
  const kinds = new Map<EntryKind, Set<string>>();
  const add = (kind: EntryKind, path: string) =>
    kinds.set(kind, (kinds.get(kind) ?? new Set<string>()).add(path));
  for (const f of repo.files) if (f.starts) add(f.starts, f.path);
  for (const e of repo.evidence)
    for (const kind of e.entryKinds) add(kind, splitSymbolId(e.symbol).path);
  return STARTS.map(([kind, what]) => ({
    what,
    paths: [...(kinds.get(kind) ?? [])].sort(),
  })).filter((s) => s.paths.length > 0);
}
