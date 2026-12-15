/**
 * The syntax facts the analyzer relies on, per language family, in one place.
 * Node type names come from the pinned tree-sitter grammars (D4).
 */
import type { Node } from "web-tree-sitter";
import type { Language } from "@orchestration-city/schema";

/** Python, or the JavaScript family (JS, JSX, TS, TSX share these node types). */
export type Family = "py" | "js";

export function familyOf(language: Language): Family {
  return language === "python" ? "py" : "js";
}

const FUNCTIONS: Record<Family, ReadonlySet<string>> = {
  py: new Set(["function_definition", "lambda"]),
  js: new Set([
    "function_declaration",
    "generator_function_declaration",
    "function_expression",
    "function",
    "generator_function",
    "arrow_function",
    "method_definition",
  ]),
};

const CLASSES: Record<Family, ReadonlySet<string>> = {
  py: new Set(["class_definition"]),
  js: new Set(["class_declaration", "abstract_class_declaration", "class"]),
};

/** "function" or "class" if this node defines a symbol, else null. */
export function definesSymbol(node: Node, family: Family): "function" | "class" | null {
  if (FUNCTIONS[family].has(node.type)) return "function";
  if (CLASSES[family].has(node.type)) return "class";
  return null;
}

/** Expression wrappers that do not change what a value is. */
const WRAPPERS = new Set([
  "parenthesized_expression",
  "await_expression",
  "as_expression",
  "satisfies_expression",
  "non_null_expression",
  "type_assertion",
]);

/** The nearest ancestor that is not a wrapper. */
export function up(node: Node): Node | null {
  let p = node.parent;
  while (p && WRAPPERS.has(p.type)) p = p.parent;
  return p;
}

/** The node itself with wrappers peeled off. */
export function unwrap(node: Node): Node {
  let n = node;
  while (WRAPPERS.has(n.type)) {
    const inner = n.namedChildren.find((c) => c.type !== "comment");
    if (!inner) break;
    n = inner;
  }
  return n;
}

/** True if `inner` lies inside `outer` (or is it). */
export function within(inner: Node, outer: Node | null): boolean {
  return outer !== null && outer.startIndex <= inner.startIndex && inner.endIndex <= outer.endIndex;
}

const IDENTIFIER = /^[\p{L}_$][\p{L}\p{N}_$]*$/u;

export function isIdentifier(text: string): boolean {
  return IDENTIFIER.test(text);
}

/** The text of a key or name node if it is a plain identifier, else null. */
export function keyText(node: Node | null): string | null {
  if (!node) return null;
  switch (node.type) {
    case "identifier":
    case "property_identifier":
    case "type_identifier":
    case "shorthand_property_identifier":
      return node.text;
    case "private_property_identifier":
      return isIdentifier(node.text.slice(1)) ? node.text : null;
    case "string": {
      const parts = node.namedChildren.filter(
        (c) => c.type !== "string_start" && c.type !== "string_end",
      );
      const only = parts.length === 1 ? parts[0] : undefined;
      if (!only || (only.type !== "string_fragment" && only.type !== "string_content")) return null;
      return isIdentifier(only.text) ? only.text : null;
    }
    default:
      return null;
  }
}

/** `export default ...` */
export function isDefaultExport(node: Node): boolean {
  return node.type === "export_statement" && node.children.some((c) => c.type === "default");
}

/** Text of a string literal with no interpolation, else null. */
export function stringValue(node: Node | null): string | null {
  if (!node || node.type !== "string") return null;
  const parts = node.namedChildren.filter(
    (c) => c.type !== "string_start" && c.type !== "string_end",
  );
  if (parts.length === 0) return "";
  const only = parts.length === 1 ? parts[0] : undefined;
  if (!only || (only.type !== "string_fragment" && only.type !== "string_content")) return null;
  return only.text;
}
