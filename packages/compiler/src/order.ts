import { splitSymbolId, type CodebaseIR, type CodeSymbol } from "@orchestration-city/schema";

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
  /** A resolved call from the symbol to itself. */
  callsItself: boolean;
  /** In a cycle of resolved calls with other playable symbols. */
  inCycle: boolean;
  /** The owner's code, reached from somewhere: it plays the melody. */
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
  //    One with no such ancestor (a top-level callback, such as a test block) plays itself.
  const node = new Map<string, string>();
  for (const s of ir.symbols) node.set(s.id, isFunction(s) ? namedAncestor(s, symbols) : s.id);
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
      callsItself: false,
      inCycle: false,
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
  }

  // 3. Entry points, by kind then ID. An entry class's methods count as entry points:
  //    the runtime calls them.
  const rank = new Map<string, number>();
  for (const e of ir.entryPoints) {
    const r = ENTRY_KIND_ORDER.indexOf(e.kind);
    const id = at(e.symbol);
    rank.set(id, Math.min(rank.get(id) ?? r, r));
    if (symbols.get(e.symbol)?.kind === "class") {
      for (const s of ir.symbols) {
        if (s.parent === e.symbol && s.kind === "method" && playable.has(s.id)) {
          rank.set(s.id, Math.min(rank.get(s.id) ?? r, r));
        }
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

  // 5. Cycles of resolved calls, and who plays the melody.
  const inCycle = new Set(cycles(playable, resolved).flat());
  for (const p of order) {
    p.inCycle = inCycle.has(p.id);
    p.melody = 2 * p.ownerLines > p.lines && !p.template && p.reach !== "unreferenced";
  }
  return order;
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
