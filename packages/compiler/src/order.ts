import {
  splitSymbolId,
  type CodebaseIR,
  type CodeSymbol,
  type EntryKind,
} from "@orchestration-city/schema";

/**
 * Which code plays, and in what order (docs/score-rules.md section 3).
 */

export type Reach = "entry" | "resolved" | "inferred" | "unreferenced";

/** A function or method that can get a phrase, with anonymous helpers folded in. */
export interface Playable {
  id: string;
  path: string;
  /** Folded counts: the symbol plus the anonymous functions folded into it. */
  lines: number;
  branches: number;
  loops: number;
  maxNesting: number;
  ownerLines: number;
  template: boolean;
  /** The symbol's own fingerprint (anonymous helpers are not part of it). */
  fingerprint: string | null;
  reach: Reach;
  /** Kinds of the entry points that start a reading here, sorted. Empty unless reach is entry. */
  entryKinds: EntryKind[];
  /** A resolved call from the symbol to itself. */
  callsItself: boolean;
  /** In a cycle of resolved calls with other playable symbols. */
  inCycle: boolean;
  /** How many functions of the repo it calls; a call that could go to several counts once. */
  calls: number;
  /** Blame credits the owner with more than half of its lines. */
  mine: boolean;
  /** The repo's own code, by anyone, reached from somewhere (or all of it, when none is). */
  melody: boolean;
}

/** Entry kinds in the order the reading starts from them. */
const ENTRY_KIND_ORDER = [
  "script",
  "package-entry",
  "worker-handler",
  "durable-object",
  "route",
  "cli-command",
  "ui-component",
  "test",
];

const isFunction = (s: CodeSymbol) => s.kind === "function" || s.kind === "method";
const isAnonymous = (id: string) =>
  /^<anon:/.test(splitSymbolId(id).qualname.split("/").at(-1) ?? "");
const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Every playable symbol, in reading order. */
export function readingOrder(ir: CodebaseIR): Playable[] {
  const symbols = new Map(ir.symbols.map((s) => [s.id, s]));

  // 1. Fold each anonymous function into its nearest named function or method.
  const node = foldedNodes(ir);
  const at = (id: string) => node.get(id) ?? id;

  const playable = new Map<string, Playable>();
  for (const s of ir.symbols) {
    if (!isFunction(s) || at(s.id) !== s.id) continue;
    playable.set(s.id, {
      id: s.id,
      path: splitSymbolId(s.id).path,
      lines: 0,
      branches: 0,
      loops: 0,
      maxNesting: 0,
      ownerLines: 0,
      template: s.authorship.template,
      fingerprint: s.fingerprint,
      reach: "unreferenced",
      entryKinds: [],
      callsItself: false,
      inCycle: false,
      calls: 0,
      mine: false,
      melody: false,
    });
  }
  for (const s of ir.symbols) {
    const p = playable.get(at(s.id));
    if (p === undefined || !isFunction(s)) continue;
    p.lines += s.metrics.lines;
    p.branches += s.metrics.branches;
    p.loops += s.metrics.loops;
    p.maxNesting = Math.max(p.maxNesting, s.metrics.maxNesting);
    p.ownerLines += s.authorship.ownerLines;
  }

  // 2. Edges between folded nodes. Modules and classes stay nodes: their calls are followed.
  const resolved = new Map<string, Set<string>>();
  const inferred = new Map<string, Set<string>>();
  const incoming = new Map<string, Set<string>>();
  const add = (map: Map<string, Set<string>>, from: string, to: string) => {
    const set = map.get(from) ?? new Set<string>();
    set.add(to);
    map.set(from, set);
  };
  for (const e of ir.calls) {
    const from = at(e.from);
    const targets = e.kind === "resolved" ? [e.to] : e.candidates;
    for (const target of targets.map(at)) {
      if (target === from) {
        const p = playable.get(from);
        if (p !== undefined && e.kind === "resolved") p.callsItself = true;
        continue;
      }
      add(e.kind === "resolved" ? resolved : inferred, from, target);
      add(incoming, target, from);
    }
    const p = playable.get(from);
    if (p !== undefined && e.kind === "inferred") p.calls++;
  }
  for (const [from, targets] of resolved) {
    const p = playable.get(from);
    if (p !== undefined) p.calls += [...targets].filter((t) => playable.has(t)).length;
  }

  // 3. Entry points, by kind then ID. An entry class's methods count as entry points:
  //    the runtime calls them. Whatever starts in a file of tests comes last, with the tests.
  const tests = new Set(
    ir.entryPoints.filter((e) => e.kind === "test").map((e) => splitSymbolId(e.symbol).path),
  );
  const rank = new Map<string, number>();
  const kinds = new Map<string, Set<EntryKind>>();
  const mark = (id: string, kind: EntryKind) => {
    const inTests = tests.has(splitSymbolId(id).path);
    const r = ENTRY_KIND_ORDER.indexOf(inTests ? "test" : kind);
    rank.set(id, Math.min(rank.get(id) ?? r, r));
    kinds.set(id, (kinds.get(id) ?? new Set<EntryKind>()).add(kind));
  };
  for (const e of ir.entryPoints) {
    mark(at(e.symbol), e.kind);
    if (symbols.get(e.symbol)?.kind === "class") {
      for (const s of ir.symbols) {
        if (s.parent === e.symbol && s.kind === "method" && playable.has(s.id)) mark(s.id, e.kind);
      }
    }
  }
  const starts = [...rank.keys()].sort(
    (a, b) => (rank.get(a) ?? 0) - (rank.get(b) ?? 0) || byId(a, b),
  );

  // 4. Breadth-first from one start at a time: resolved targets first, then inferred, by ID.
  const order: Playable[] = [];
  const seen = new Set<string>();
  const visit = (id: string, reach: Reach) => {
    seen.add(id);
    const p = playable.get(id);
    if (p === undefined) return;
    p.reach = rank.has(id) ? "entry" : reach;
    p.entryKinds = [...(kinds.get(id) ?? [])].sort(byId);
    order.push(p);
  };
  const walk = (start: string, reach: Reach) => {
    if (seen.has(start)) return;
    visit(start, reach);
    const queue = [start];
    for (let i = 0; i < queue.length; i++) {
      const x = queue[i] as string;
      for (const [map, kind] of [
        [resolved, "resolved"],
        [inferred, "inferred"],
      ] as const) {
        for (const t of [...(map.get(x) ?? [])].sort(byId)) {
          if (seen.has(t)) continue;
          visit(t, kind);
          queue.push(t);
        }
      }
    }
  };
  for (const s of starts) walk(s, "entry");
  // Then from every node nothing calls (unreferenced code, and module-level code), by ID.
  const nodes = [...new Set(node.values())].sort(byId);
  for (const id of nodes) if (!rank.has(id) && !incoming.has(id)) walk(id, "unreferenced");
  // Then whatever is left: code that is called, but only from inside its own unreached cycle.
  for (const id of nodes) {
    const callers = [...(incoming.get(id) ?? [])];
    walk(id, callers.some((c) => resolved.get(c)?.has(id)) ? "resolved" : "inferred");
  }

  // 5. Cycles of resolved calls, and what plays the melody.
  const inCycle = new Set(cycles(playable, resolved).flat());
  for (const p of order) {
    p.inCycle = inCycle.has(p.id);
    p.mine = 2 * p.ownerLines > p.lines;
    p.melody = written(p) && p.reach !== "unreferenced";
  }
  // Nothing is reached from anywhere (a repo of loose helpers): it all plays.
  if (!order.some((p) => p.melody)) for (const p of order) p.melody = written(p);
  return order;
}

/** Someone wrote it for this repo: it did not come with a starter template. */
const written = (p: Playable) => p.lines > 0 && !p.template;

/**
 * Every symbol's node in the reading: an anonymous function maps to its nearest named
 * function or method; everything else, and an anonymous function with no such ancestor
 * (a top-level callback, such as a test block), maps to itself.
 */
export function foldedNodes(ir: CodebaseIR): Map<string, string> {
  const symbols = new Map(ir.symbols.map((s) => [s.id, s]));
  const node = new Map<string, string>();
  for (const s of ir.symbols) node.set(s.id, isFunction(s) ? namedAncestor(s, symbols) : s.id);
  return node;
}

function namedAncestor(s: CodeSymbol, symbols: Map<string, CodeSymbol>): string {
  if (!isAnonymous(s.id)) return s.id;
  for (let p = s.parent; p !== null; p = symbols.get(p)?.parent ?? null) {
    const parent = symbols.get(p);
    if (parent === undefined || !isFunction(parent)) break;
    if (!isAnonymous(p)) return p;
  }
  return s.id;
}

/** Strongly connected components with more than one member (Tarjan, without recursion). */
function cycles(playable: Map<string, Playable>, edges: Map<string, Set<string>>): string[][] {
  const out = (id: string) => [...(edges.get(id) ?? [])].filter((t) => playable.has(t)).sort(byId);
  const index = new Map<string, number>();
  const low = new Map<string, number>();
  const num = (map: Map<string, number>, id: string) => map.get(id) ?? 0;
  const stack: string[] = [];
  const onStack = new Set<string>();
  const found: string[][] = [];
  for (const root of [...playable.keys()].sort(byId)) {
    if (index.has(root)) continue;
    const frames: { id: string; targets: string[]; i: number }[] = [];
    const open = (id: string) => {
      index.set(id, index.size);
      low.set(id, index.size - 1);
      stack.push(id);
      onStack.add(id);
      frames.push({ id, targets: out(id), i: 0 });
    };
    open(root);
    for (let f = frames.at(-1); f !== undefined; f = frames.at(-1)) {
      const t = f.targets[f.i++];
      if (t !== undefined) {
        if (!index.has(t)) open(t);
        else if (onStack.has(t)) low.set(f.id, Math.min(num(low, f.id), num(index, t)));
        continue;
      }
      frames.pop();
      const parent = frames.at(-1);
      if (parent !== undefined) low.set(parent.id, Math.min(num(low, parent.id), num(low, f.id)));
      if (num(low, f.id) !== num(index, f.id)) continue;
      const scc: string[] = [];
      for (let x = stack.pop(); x !== undefined; x = stack.pop()) {
        onStack.delete(x);
        scc.push(x);
        if (x === f.id) break;
      }
      if (scc.length > 1) found.push(scc);
    }
  }
  return found;
}
