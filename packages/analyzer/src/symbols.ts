/**
 * Finding symbols and naming them (docs/analyzer-rules.md sections 2 and 3, D18, D21).
 */
import type { Node } from "web-tree-sitter";
import type { Language } from "@orchestration-city/schema";
import { generalName } from "./general.ts";
import {
  definesSymbol,
  isDefaultExport,
  isNamePath,
  keyText,
  up,
  within,
  type Family,
} from "./syntax.ts";

export type Binding =
  | { kind: "py"; level: number; parts: string[]; name: string | null }
  | { kind: "js"; source: string; name: string | null }; // name null: the module itself

export interface Sym {
  file: SourceFile;
  /** The definition node; the root node for a module. */
  node: Node;
  kind: "module" | "class" | "function" | "method";
  parent: Sym | null;
  children: Sym[];
  /** The name this symbol is looked up by; null when anonymous. */
  base: string | null;
  qualname: string;
  id: string;
  /** Where the symbol starts, decorators included: decides line ownership. */
  start: { row: number; column: number };
  startLine: number;
  endLine: number;
  /** Names bound in this scope that are not symbols: parameters and local variables. */
  locals: Set<string>;
  /** Names bound by import statements in this scope. */
  imports: Map<string, Binding>;
  // Filled in later.
  lines: number;
  ownerLines: number;
  branches: number;
  loops: number;
  maxNesting: number;
  external: number;
  unresolvable: number;
  fingerprint: string | null;
  template: boolean;
}

export interface SourceFile {
  path: string;
  language: Language;
  family: Family;
  root: Node;
  lineCount: number;
  module: Sym;
  /** Every symbol of the file in source order, module first. */
  symbols: Sym[];
  byNode: Map<number, Sym>;
  /** JS only: `export { a as b } from "./x"` and `export * from "./y"`. */
  reexports: { source: string; name: string | null; as: string | null }[];
  /** JS only: the name in `export default name`. */
  defaultExport: string | null;
}

function newSym(
  file: SourceFile,
  node: Node,
  kind: Sym["kind"],
  parent: Sym | null,
  start: { row: number; column: number },
  endLine: number,
): Sym {
  return {
    file,
    node,
    kind,
    parent,
    children: [],
    base: null,
    qualname: "",
    id: "",
    start,
    startLine: start.row + 1,
    endLine,
    locals: new Set(),
    imports: new Map(),
    lines: 0,
    ownerLines: 0,
    branches: 0,
    loops: 0,
    maxNesting: 0,
    external: 0,
    unresolvable: 0,
    fingerprint: null,
    template: false,
  };
}

/** Builds the file's symbol tree with names and IDs. */
export function collectSymbols(
  path: string,
  language: Language,
  family: Family,
  root: Node,
  lineCount: number,
  idPrefix: string,
): SourceFile {
  const file = {
    path,
    language,
    family,
    root,
    lineCount,
    symbols: [],
    byNode: new Map(),
    reexports: [],
    defaultExport: null,
  } as unknown as SourceFile;
  const module = newSym(file, root, "module", null, { row: 0, column: 0 }, Math.max(1, lineCount));
  module.qualname = "<module>";
  module.id = `${idPrefix}${path}::<module>`;
  file.module = module;
  file.symbols.push(module);

  const visit = (node: Node, parent: Sym) => {
    for (const child of node.namedChildren) {
      const defines = definesSymbol(child, family);
      if (!defines) {
        visit(child, parent);
        continue;
      }
      const kind = defines === "class" ? "class" : parent.kind === "class" ? "method" : "function";
      const sym = newSym(
        file,
        child,
        kind,
        parent,
        rangeStart(child, family),
        child.endPosition.row + 1,
      );
      parent.children.push(sym);
      file.symbols.push(sym);
      file.byNode.set(child.id, sym);
      visit(child, sym);
    }
  };
  visit(root, module);

  for (const sym of file.symbols) nameChildren(sym, family, idPrefix);
  return file;
}

/** A symbol's range starts at its first decorator. */
function rangeStart(node: Node, family: Family): { row: number; column: number } {
  let first = node;
  if (family === "py") {
    if (node.parent?.type === "decorated_definition") first = node.parent;
  } else if (node.type === "method_definition") {
    let prev = node.previousNamedSibling;
    while (prev?.type === "decorator") {
      first = prev;
      prev = prev.previousNamedSibling;
    }
  }
  return { row: first.startPosition.row, column: first.startPosition.column };
}

/** Gives each child its segment: name, key path, <anon:k>, plus #n for redefinitions. */
function nameChildren(parent: Sym, family: Family, idPrefix: string): void {
  let anon = 0;
  const seen = new Map<string, number>();
  for (const child of parent.children) {
    const named =
      family === "py" || family === "js"
        ? baseName(child.node, family)
        : generalName(child.node, family);
    // A name the stable IDs cannot hold (such as one with combining marks) counts as none.
    const base = named !== null && isNamePath(named) ? named : null;
    let segment: string;
    if (base === null) {
      anon += 1;
      segment = `<anon:${anon}>`;
    } else {
      const n = (seen.get(base) ?? 0) + 1;
      seen.set(base, n);
      segment = n === 1 ? base : `${base}#${n}`;
    }
    child.base = base;
    // "Server.Start": a method written outside its type, as Go and C++ do.
    if (family !== "py" && family !== "js" && child.kind === "function" && base?.includes("."))
      child.kind = "method";
    child.qualname = parent.kind === "module" ? segment : `${parent.qualname}/${segment}`;
    child.id = `${idPrefix}${child.file.path}::${child.qualname}`;
  }
}

/** Rules 1 to 3 of the naming rules; null means anonymous (rule 4). */
function baseName(node: Node, family: Family): string | null {
  const own = node.childForFieldName("name");
  switch (node.type) {
    case "function_definition":
    case "class_definition":
    case "function_declaration":
    case "generator_function_declaration":
    case "class_declaration":
    case "abstract_class_declaration":
      return own ? keyText(own) : assignedName(node, family);
    case "function_expression":
    case "function":
    case "generator_function":
    case "class":
      return own ? keyText(own) : assignedName(node, family);
    case "method_definition": {
      const key = keyText(own);
      if (key === null) return null;
      if (node.parent?.type !== "object") return key;
      const prefix = pathOf(node.parent);
      return prefix === null ? null : [...prefix, key].join(".");
    }
    default: // arrow_function, lambda
      return assignedName(node, family);
  }
}

/** Rule 2 and 3: the name a nameless function is assigned to. */
function assignedName(fn: Node, family: Family): string | null {
  const p = up(fn);
  if (!p) return null;
  switch (p.type) {
    case "variable_declarator":
      return within(fn, p.childForFieldName("value")) ? keyText(p.childForFieldName("name")) : null;
    case "assignment":
    case "assignment_expression":
      return within(fn, p.childForFieldName("right"))
        ? targetName(p.childForFieldName("left"))
        : null;
    case "public_field_definition":
    case "field_definition":
      return keyText(p.childForFieldName("name") ?? p.childForFieldName("property"));
    case "pair":
    case "keyword_argument": {
      if (!within(fn, p.childForFieldName("value"))) return null;
      const key = keyText(p.childForFieldName(p.type === "pair" ? "key" : "name"));
      const prefix =
        key === null ? null : pathOf(p.type === "pair" ? p.parent : (p.parent?.parent ?? null));
      return key === null || prefix === null ? null : [...prefix, key].join(".");
    }
    case "export_statement":
      return family === "js" && isDefaultExport(p) ? "default" : null;
    default:
      return null;
  }
}

/** Name of an assignment target: `x`, or the last name of `a.b.x`. */
function targetName(left: Node | null): string | null {
  if (!left) return null;
  if (left.type === "identifier") return left.text;
  if (left.type === "member_expression") return keyText(left.childForFieldName("property"));
  if (left.type === "attribute") return keyText(left.childForFieldName("attribute"));
  return null;
}

/**
 * The key path leading to a value (an object, dict or call), walking outward through
 * enclosing objects and the calls they are passed to. null: a key is not an identifier.
 */
function pathOf(value: Node | null): string[] | null {
  if (!value) return [];
  const p = up(value);
  if (!p) return [];
  switch (p.type) {
    case "pair":
    case "keyword_argument": {
      if (!within(value, p.childForFieldName("value"))) return [];
      const key = keyText(p.childForFieldName(p.type === "pair" ? "key" : "name"));
      if (key === null) return null;
      const prefix = pathOf(p.type === "pair" ? p.parent : (p.parent?.parent ?? null));
      return prefix === null ? null : [...prefix, key];
    }
    case "arguments":
    case "argument_list":
      return pathOf(p.parent);
    case "variable_declarator": {
      const name = keyText(p.childForFieldName("name"));
      return name === null ? [] : [name];
    }
    case "assignment":
    case "assignment_expression": {
      const name = targetName(p.childForFieldName("left"));
      return name === null ? [] : [name];
    }
    case "export_statement":
      return isDefaultExport(p) ? ["default"] : [];
    default:
      return [];
  }
}
