/**
 * One pass over each symbol's own syntax: metrics and call sites
 * (docs/analyzer-rules.md sections 4 and 5).
 */
import type { Node } from "web-tree-sitter";
import { generalConstruct, isGeneralCall } from "./general.ts";
import { resolveGeneral } from "./names.ts";
import type { Outcome, Repo } from "./resolve.ts";
import { resolveCallee, resolveValue } from "./resolve.ts";
import type { Sym } from "./symbols.ts";

export type Via = "call" | "callback" | "decorator";

export interface EdgeSink {
  resolved(from: Sym, to: Sym, via: Via): void;
  inferred(from: Sym, candidates: Sym[], via: Via): void;
}

type Construct = { counts: "branch" | "loop"; nests: boolean } | null;

const PY: Record<string, Construct> = {
  if_statement: { counts: "branch", nests: true },
  elif_clause: { counts: "branch", nests: false },
  conditional_expression: { counts: "branch", nests: true },
  except_clause: { counts: "branch", nests: true },
  case_clause: { counts: "branch", nests: true },
  if_clause: { counts: "branch", nests: true },
  for_statement: { counts: "loop", nests: true },
  while_statement: { counts: "loop", nests: true },
  for_in_clause: { counts: "loop", nests: true },
};

const JS: Record<string, Construct> = {
  if_statement: { counts: "branch", nests: true },
  ternary_expression: { counts: "branch", nests: true },
  switch_case: { counts: "branch", nests: true },
  catch_clause: { counts: "branch", nests: true },
  for_statement: { counts: "loop", nests: true },
  for_in_statement: { counts: "loop", nests: true },
  while_statement: { counts: "loop", nests: true },
  do_statement: { counts: "loop", nests: true },
};

function construct(node: Node, family: "py" | "js"): Construct {
  const c = (family === "py" ? PY : JS)[node.type] ?? null;
  if (!c) return null;
  // The catch-all `case _:` is Python's `default`, which is not a branch.
  if (node.type === "case_clause" && node.namedChildren[0]?.text === "_") return null;
  // `else if` sits at the depth of its `if`.
  if (family === "js" && node.type === "if_statement" && node.parent?.type === "else_clause") {
    return { counts: "branch", nests: false };
  }
  return c;
}

const CALLS: Record<"py" | "js", ReadonlySet<string>> = {
  py: new Set(["call"]),
  js: new Set(["call_expression", "new_expression"]),
};

const JSX_TAGS = new Set(["jsx_opening_element", "jsx_self_closing_element"]);

function record(sym: Sym, out: Outcome, via: Via, edges: EdgeSink): void {
  if (out.kind === "resolved") edges.resolved(sym, out.sym, via);
  else if (out.kind === "inferred") edges.inferred(sym, out.candidates, via);
  else if (out.kind === "external") sym.external += 1;
  else sym.unresolvable += 1;
}

/** The same pass for the languages read by the shared table. */
function walkGeneral(repo: Repo, sym: Sym, edges: EdgeSink): void {
  const { family, byNode } = sym.file;
  if (family === "py" || family === "js") return;
  const visit = (node: Node, level: number): void => {
    if (node.id !== sym.node.id && byNode.has(node.id)) return;
    let own = level;
    const c = generalConstruct(node, family);
    if (c) {
      if (c.counts === "branch") sym.branches += 1;
      else sym.loops += 1;
      own = c.nests ? level + 1 : level;
      sym.maxNesting = Math.max(sym.maxNesting, own);
    }
    if (isGeneralCall(node, family))
      record(sym, resolveGeneral(repo.names, sym, node), "call", edges);
    for (const child of node.namedChildren) visit(child, own);
  };
  visit(sym.node, 0);
}

export function walkSymbol(repo: Repo, sym: Sym, edges: EdgeSink): void {
  const family = sym.file.family;
  if (family !== "py" && family !== "js") {
    walkGeneral(repo, sym, edges);
    return;
  }
  const byNode = sym.file.byNode;

  const site = (callee: Node, via: Via) => {
    record(sym, resolveCallee(repo, sym, callee), via, edges);
  };

  const callback = (value: Node | null) => {
    if (!value || byNode.has(value.id)) return; // a function written inline is a symbol, not a name
    const target = resolveValue(repo, sym, value);
    if (target) edges.resolved(sym, target, "callback");
  };

  /** Values passed in an argument list: names, keyword values, and values of a literal object. */
  const callbacksIn = (args: Node | null) => {
    for (const arg of args?.namedChildren ?? []) {
      if (arg.type === "keyword_argument") callback(arg.childForFieldName("value"));
      else if (arg.type === "object" || arg.type === "dictionary") {
        for (const entry of arg.namedChildren) {
          if (entry.type === "pair") callback(entry.childForFieldName("value"));
          else if (entry.type === "shorthand_property_identifier") callback(entry);
        }
      } else callback(arg);
    }
  };

  const visit = (node: Node, level: number): void => {
    if (node.id !== sym.node.id && byNode.has(node.id)) return; // nested symbol: its own walk

    if (node.type === "decorator") {
      const expr = node.namedChildren.find((c) => c.type !== "comment");
      if (!expr) return;
      const isCall = CALLS[family].has(expr.type);
      site(isCall ? (expr.childForFieldName("function") as Node) : expr, "decorator");
      if (isCall) {
        const args = expr.childForFieldName("arguments");
        callbacksIn(args);
        if (args) visit(args, level);
      }
      return;
    }

    let own = level;
    const c = construct(node, family);
    if (c) {
      if (c.counts === "branch") sym.branches += 1;
      else sym.loops += 1;
      own = c.nests ? level + 1 : level;
      sym.maxNesting = Math.max(sym.maxNesting, own);
    }

    if (CALLS[family].has(node.type)) {
      const callee = node.childForFieldName(
        node.type === "new_expression" ? "constructor" : "function",
      );
      if (callee) site(callee, "call");
      callbacksIn(node.childForFieldName("arguments"));
    } else if (JSX_TAGS.has(node.type)) {
      const tag = node.childForFieldName("name");
      if (tag && (tag.type === "member_expression" || /^[A-Z]/.test(tag.text))) site(tag, "call");
      for (const attr of node.namedChildren) {
        if (attr.type !== "jsx_attribute") continue;
        const value = attr.namedChildren.find((v) => v.type === "jsx_expression");
        callback(value?.namedChildren[0] ?? null);
      }
    }

    for (const child of node.namedChildren) visit(child, own);
  };

  visit(sym.node, 0);
}
