import {
  CodebaseIR,
  edgeKey,
  ENTRY_RULES,
  type CallEdge,
  type CodeSymbol,
} from "@orchestration-city/schema";

/**
 * Builds a schema-valid IR from a short description, for compiler tests.
 * Every function is the owner's unless `owner` says otherwise.
 */

export interface Fn {
  /** Qualname, such as "main", "Cls/run" or "main/<anon:1>". */
  q: string;
  kind?: "function" | "method" | "class";
  lines?: number;
  branches?: number;
  loops?: number;
  nesting?: number;
  /** Owner lines; defaults to all lines. */
  owner?: number;
  template?: boolean;
  fp?: string;
}

/** [from, to] is a resolved call; [from, [candidates]] is an inferred one. Both as "path::q". */
export type Call = [string, string | string[]];

export interface Desc {
  owner?: string;
  repo?: string;
  files: Record<string, Fn[]>;
  calls?: Call[];
  /** ["path::q", rule] */
  entries?: [string, keyof typeof ENTRY_RULES][];
}

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export function buildIR(desc: Desc): CodebaseIR {
  const owner = desc.owner ?? "o";
  const repo = desc.repo ?? "r";
  const id = (ref: string) => `${owner}/${repo}/${ref}`;
  const symbols: CodeSymbol[] = [];
  const files = Object.entries(desc.files).map(([path, fns]) => {
    let line = 1;
    const sym = (q: string, kind: CodeSymbol["kind"], f: Partial<Fn>): CodeSymbol => {
      const lines = f.lines ?? 1;
      const parentQ = q.includes("/") ? q.slice(0, q.lastIndexOf("/")) : "<module>";
      const s: CodeSymbol = {
        id: id(`${path}::${q}`),
        kind,
        parent: kind === "module" ? null : id(`${path}::${parentQ}`),
        lines: { start: line, end: line + Math.max(lines, 1) - 1 },
        metrics: {
          lines,
          branches: f.branches ?? 0,
          loops: f.loops ?? 0,
          maxNesting: f.nesting ?? 0,
        },
        calls: { external: 0, unresolvable: 0 },
        fingerprint: f.fp === undefined ? null : f.fp.padStart(16, "0"),
        authorship: { ownerLines: f.owner ?? lines, template: f.template ?? false },
      };
      line += Math.max(lines, 1);
      return s;
    };
    symbols.push(sym("<module>", "module", { lines: 1 }));
    for (const f of fns)
      symbols.push(
        sym(
          f.q,
          f.kind ??
            (f.q.includes("/") && !f.q.includes("<anon") && isClassChild(fns, f.q)
              ? "method"
              : "function"),
          f,
        ),
      );
    const total = 1 + fns.reduce((n, f) => n + (f.lines ?? 1), 0);
    return { path, status: "analyzed" as const, language: "python" as const, lines: total };
  });
  const calls: CallEdge[] = (desc.calls ?? []).map(([from, to]) =>
    typeof to === "string"
      ? { kind: "resolved", from: id(from), to: id(to), via: "call", count: 1 }
      : {
          kind: "inferred",
          from: id(from),
          candidates: to.map(id).sort(cmp),
          via: "call",
          count: 1,
        },
  );
  const entryPoints = (desc.entries ?? []).map(([ref, rule]) => ({
    symbol: id(ref),
    kind: ENTRY_RULES[rule],
    rule,
  }));
  return CodebaseIR.parse({
    irVersion: 1,
    repo: { owner, name: repo, commit: "c".repeat(40) },
    files: files.sort((a, b) => cmp(a.path, b.path)),
    symbols: symbols.sort((a, b) => cmp(a.id, b.id)),
    calls: [...new Map(calls.map((c) => [edgeKey(c), c])).values()].sort((a, b) =>
      cmp(edgeKey(a), edgeKey(b)),
    ),
    entryPoints: entryPoints.sort((a, b) =>
      cmp(`${a.symbol}\n${a.rule}`, `${b.symbol}\n${b.rule}`),
    ),
  });
}

function isClassChild(fns: Fn[], q: string): boolean {
  const parent = q.slice(0, q.lastIndexOf("/"));
  return fns.some((f) => f.q === parent && f.kind === "class");
}
