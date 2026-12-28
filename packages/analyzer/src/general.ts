/**
 * The languages read by table: Java, Kotlin, C#, Go, Rust, C, C++, Ruby and PHP
 * (docs/analyzer-rules.md section 10, D49). They share one set of rules. What differs, the
 * names their grammars give things, is in the tables here.
 *
 * Python and the JavaScript family have fuller rules of their own, which also follow imports.
 * Here a call is certain only when its target is in the same type, the same scope, or the
 * same Go package; anything else found by name is marked as inferred.
 */
import type { Node } from "web-tree-sitter";
import type { Family } from "./syntax.ts";
import { isIdentifier } from "./syntax.ts";

export type GeneralFamily = Exclude<Family, "py" | "js">;

type Count = "branch" | "loop";

interface Table {
  functions: readonly string[];
  classes: readonly string[];
  calls: readonly string[];
  branches: readonly string[];
  loops: readonly string[];
}

const TABLES: Record<GeneralFamily, Table> = {
  java: {
    functions: [
      "method_declaration",
      "constructor_declaration",
      "compact_constructor_declaration",
      "lambda_expression",
    ],
    classes: [
      "class_declaration",
      "interface_declaration",
      "enum_declaration",
      "record_declaration",
    ],
    calls: ["method_invocation", "object_creation_expression"],
    branches: ["if_statement", "ternary_expression", "switch_label", "catch_clause"],
    loops: ["for_statement", "enhanced_for_statement", "while_statement", "do_statement"],
  },
  kotlin: {
    functions: [
      "function_declaration",
      "secondary_constructor",
      "anonymous_function",
      "lambda_literal",
    ],
    classes: ["class_declaration", "object_declaration", "companion_object"],
    calls: ["call_expression"],
    branches: ["if_expression", "when_entry", "catch_block"],
    loops: ["for_statement", "while_statement", "do_while_statement"],
  },
  csharp: {
    functions: [
      "method_declaration",
      "constructor_declaration",
      "local_function_statement",
      "lambda_expression",
      "anonymous_method_expression",
    ],
    classes: [
      "class_declaration",
      "struct_declaration",
      "interface_declaration",
      "record_declaration",
    ],
    calls: ["invocation_expression", "object_creation_expression"],
    branches: [
      "if_statement",
      "conditional_expression",
      "switch_section",
      "switch_expression_arm",
      "catch_clause",
    ],
    loops: ["for_statement", "foreach_statement", "while_statement", "do_statement"],
  },
  go: {
    functions: ["function_declaration", "method_declaration", "func_literal"],
    classes: [],
    calls: ["call_expression"],
    branches: ["if_statement", "expression_case", "type_case", "communication_case"],
    loops: ["for_statement"],
  },
  rust: {
    functions: ["function_item", "closure_expression"],
    classes: ["impl_item", "trait_item"],
    calls: ["call_expression"],
    branches: ["if_expression", "match_arm"],
    loops: ["for_expression", "while_expression", "loop_expression"],
  },
  c: {
    functions: ["function_definition", "lambda_expression"],
    classes: ["class_specifier", "struct_specifier"],
    calls: ["call_expression", "new_expression"],
    branches: ["if_statement", "conditional_expression", "case_statement", "catch_clause"],
    loops: ["for_statement", "for_range_loop", "while_statement", "do_statement"],
  },
  ruby: {
    functions: ["method", "singleton_method", "lambda", "block", "do_block"],
    classes: ["class", "module"],
    calls: ["call"],
    branches: [
      "if",
      "elsif",
      "unless",
      "if_modifier",
      "unless_modifier",
      "conditional",
      "when",
      "in_clause",
      "rescue",
    ],
    loops: ["while", "until", "for", "while_modifier", "until_modifier"],
  },
  php: {
    functions: [
      "function_definition",
      "method_declaration",
      "anonymous_function",
      "anonymous_function_creation_expression",
      "arrow_function",
    ],
    classes: [
      "class_declaration",
      "trait_declaration",
      "interface_declaration",
      "enum_declaration",
    ],
    calls: [
      "function_call_expression",
      "member_call_expression",
      "nullsafe_member_call_expression",
      "scoped_call_expression",
      "object_creation_expression",
    ],
    branches: [
      "if_statement",
      "else_if_clause",
      "conditional_expression",
      "case_statement",
      "match_conditional_expression",
      "catch_clause",
    ],
    loops: ["for_statement", "foreach_statement", "while_statement", "do_statement"],
  },
};

const SETS = Object.fromEntries(
  Object.entries(TABLES).map(([family, t]) => [
    family,
    {
      functions: new Set(t.functions),
      classes: new Set(t.classes),
      calls: new Set(t.calls),
      counts: new Map<string, Count>([
        ...t.branches.map((b) => [b, "branch"] as const),
        ...t.loops.map((l) => [l, "loop"] as const),
      ]),
    },
  ]),
) as Record<
  GeneralFamily,
  {
    functions: Set<string>;
    classes: Set<string>;
    calls: Set<string>;
    counts: Map<string, Count>;
  }
>;

const named = (node: Node, ...types: string[]) =>
  node.namedChildren.find((c) => types.includes(c.type)) ?? null;

// ---------------------------------------------------------------- definitions

/** Ruby methods may be empty, and lambdas always have a body, under one name or another. */
const NEEDS_NO_BODY = new Set(["method", "singleton_method", "lambda", "block", "do_block"]);

/** "function" or "class" if this node defines a symbol. A signature without a body does not. */
export function definesGeneral(node: Node, family: GeneralFamily): "function" | "class" | null {
  const sets = SETS[family];
  if (sets.functions.has(node.type)) {
    const body =
      NEEDS_NO_BODY.has(node.type) ||
      node.type === "lambda_literal" ||
      node.childForFieldName("body") !== null ||
      named(node, "function_body", "block", "constructor_body") !== null;
    return body ? "function" : null;
  }
  if (!sets.classes.has(node.type)) return null;
  // `struct point p;` only mentions a type. In C a struct never holds functions.
  if (family === "c" && node.childForFieldName("body") === null) return null;
  return "class";
}

/** The last name of a type or path: "Foo" of `Foo<T>`, `a::b::Foo`, `*Foo` or `a.Foo`. */
function lastName(node: Node | null): string | null {
  if (!node) return null;
  if (isIdentifier(node.text)) return node.text;
  const inner =
    node.childForFieldName("name") ??
    node.childForFieldName("type") ??
    [...node.namedChildren].reverse().find((c) => /identifier|^name$|^constant$/.test(c.type)) ??
    null;
  return inner && inner.id !== node.id ? lastName(inner) : null;
}

/** Go: the variable and type before a method's name, `s` and `Server` in `(s *Server)`. */
export function receiverOf(node: Node): { name: string | null; type: string | null } | null {
  const param = node.childForFieldName("receiver")?.namedChildren[0];
  if (!param) return null;
  const type = param.childForFieldName("type");
  const bare = type?.type === "pointer_type" ? (type.namedChildren[0] ?? null) : type;
  return { name: param.childForFieldName("name")?.text ?? null, type: lastName(bare) };
}

/** C and C++: the name inside a declarator such as `*f(int a)` or `A::h(int a)`. */
function declared(node: Node | null): string | null {
  switch (node?.type) {
    case undefined:
      return null;
    case "identifier":
    case "field_identifier":
    case "type_identifier":
      return node?.text ?? null;
    case "destructor_name":
      return "destructor";
    case "qualified_identifier": {
      // Namespaces are dropped: `ns::A::h` is h of A.
      const inner = node?.childForFieldName("name") ?? null;
      if (inner?.type === "qualified_identifier") return declared(inner);
      const [scope, name] = [lastName(node?.childForFieldName("scope") ?? null), declared(inner)];
      return scope && name ? `${scope}.${name}` : name;
    }
    default:
      return declared(node?.childForFieldName("declarator") ?? null);
  }
}

/** The name a definition gives itself, or is given by the variable it is stored in. */
export function generalName(node: Node, family: GeneralFamily): string | null {
  if (family === "c" && node.type === "function_definition")
    return declared(node.childForFieldName("declarator"));
  if (node.type === "impl_item") return lastName(node.childForFieldName("type"));
  if (node.type === "companion_object")
    return lastName(node.childForFieldName("name")) ?? "Companion";
  if (node.type === "secondary_constructor") return "constructor";
  const own = node.childForFieldName("name");
  if (own) {
    // Ruby's save!, empty? and name= keep only the word; operators have no name.
    const text = family === "ruby" ? own.text.replace(/[?!=]$/, "") : own.text;
    const name = isIdentifier(text) ? text : lastName(own);
    const type =
      node.type === "method_declaration" && family === "go" ? receiverOf(node)?.type : null;
    return name && type ? `${type}.${name}` : name;
  }
  return storedIn(node);
}

/** `val f = { ... }`, `f := func() {}`, `$f = fn() => 1`: the variable's name. */
function storedIn(node: Node): string | null {
  let p = node.parent;
  if (p?.type === "expression_list" && p.namedChildCount === 1) p = p.parent;
  if (!p) return null;
  if (p.type === "property_declaration")
    return lastName(p.namedChildren.find((c) => c.type === "variable_declaration") ?? null);
  if (
    ![
      "variable_declarator",
      "short_var_declaration",
      "var_spec",
      "let_declaration",
      "init_declarator",
      "assignment_expression",
      "assignment",
    ].includes(p.type)
  )
    return null;
  const target =
    p.childForFieldName("name") ??
    p.childForFieldName("left") ??
    p.childForFieldName("pattern") ??
    p.childForFieldName("declarator");
  if (!target || target.id === node.id) return null;
  const one = target.type === "expression_list" ? target.namedChildren[0] : target;
  const text = (one?.text ?? "").replace(/^[$@]+/, "");
  return isIdentifier(text) ? text : null;
}

// ---------------------------------------------------------------- metrics

/** Ruby loops by calling these with a block. */
const RUBY_LOOPS = new Set(["each", "each_with_index", "times", "upto", "downto", "loop"]);

/** Whether a node is a branch or a loop, and whether what is inside it is nested deeper. */
export function generalConstruct(
  node: Node,
  family: GeneralFamily,
): { counts: Count; nests: boolean } | null {
  if (family === "ruby" && node.type === "call") {
    const loops =
      node.childForFieldName("block") !== null &&
      RUBY_LOOPS.has(node.childForFieldName("method")?.text ?? "");
    return loops ? { counts: "loop", nests: true } : null;
  }
  const counts = SETS[family].counts.get(node.type);
  if (!counts) return null;
  if (counts === "loop") return { counts, nests: true };
  if (isCatchAll(node)) return null;
  const parent = node.parent;
  const elseIf =
    node.type === "elsif" ||
    node.type === "else_if_clause" ||
    (/^if_(statement|expression)$/.test(node.type) &&
      (parent?.type === "else_clause" ||
        (parent?.type === node.type && parent.childForFieldName("condition")?.id !== node.id)));
  return { counts, nests: !elseIf };
}

/** `default:`, `_ =>` and Kotlin's `else ->` are not decisions. */
function isCatchAll(node: Node): boolean {
  switch (node.type) {
    case "switch_label":
    case "case_statement":
    case "switch_section":
      return node.child(0)?.type === "default";
    case "when_entry":
      return node.childForFieldName("condition") === null && node.child(0)?.type === "else";
    case "match_arm":
      return node.childForFieldName("pattern")?.text === "_";
    case "switch_expression_arm":
      return node.child(0)?.type === "discard";
    default:
      return false;
  }
}

// ---------------------------------------------------------------- calls

/** What is before the dot of a call: nothing, the object itself, its parent type, a name, or more. */
export type Before = "nothing" | "self" | "parent" | { name: string } | "other";

export interface Callee {
  name: string;
  before: Before;
  /** `new C(...)`: the name is a type. */
  makes: boolean;
}

export const isGeneralCall = (node: Node, family: GeneralFamily) =>
  SETS[family].calls.has(node.type);

const SELF = new Set([
  "this",
  "self",
  "Self",
  "$this",
  "static",
  "relative_scope",
  "this_expression",
]);

const PARENT = new Set(["super", "base", "parent"]);

function before(node: Node | null): Before {
  if (!node) return "nothing";
  if (PARENT.has(node.text)) return "parent";
  if (SELF.has(node.type) || SELF.has(node.text)) return "self";
  const text = node.text.replace(/^\$/, "");
  if (isIdentifier(text)) return { name: text };
  // `ns::Foo::make()` and `pkg.Foo.make()`: the nearest name is the type.
  if (
    /scoped_identifier|qualified_identifier|scoped_type_identifier|generic_type/.test(node.type)
  ) {
    const name = lastName(node);
    return name ? { name } : "other";
  }
  return "other";
}

/** The name a call uses, or null when no static reading can tell. */
export function calleeOf(node: Node, family: GeneralFamily): Callee | null {
  const call = (name: string | null | undefined, b: Before = "nothing", makes = false) => {
    const word = family === "ruby" ? name?.replace(/[?!=]$/, "") : name;
    return word && isIdentifier(word) ? { name: word, before: b, makes } : null;
  };
  switch (node.type) {
    case "method_invocation":
      return call(node.childForFieldName("name")?.text, before(node.childForFieldName("object")));
    case "object_creation_expression":
    case "new_expression":
      return call(
        lastName(node.childForFieldName("type") ?? named(node, "name", "qualified_name")),
        "nothing",
        true,
      );
    case "call": // Ruby
      return call(
        node.childForFieldName("method")?.text,
        before(node.childForFieldName("receiver")),
      );
    case "member_call_expression":
    case "nullsafe_member_call_expression":
      return call(node.childForFieldName("name")?.text, before(node.childForFieldName("object")));
    case "scoped_call_expression":
      return call(node.childForFieldName("name")?.text, before(node.childForFieldName("scope")));
  }
  const fn =
    node.childForFieldName("function") ?? (family === "kotlin" ? node.namedChildren[0] : null);
  return fn ? calledBy(fn, call) : null;
}

function calledBy(
  fn: Node,
  call: (name: string | null | undefined, b?: Before) => Callee | null,
): Callee | null {
  switch (fn.type) {
    case "identifier":
    case "name":
      return call(fn.text);
    case "qualified_name":
      return call(lastName(fn));
    case "generic_name":
      return call(fn.namedChildren[0]?.text);
    case "template_function":
      return call(lastName(fn.childForFieldName("name")));
    case "generic_function": {
      const inner = fn.childForFieldName("function");
      return inner ? calledBy(inner, call) : null;
    }
    case "selector_expression":
      return call(fn.childForFieldName("field")?.text, before(fn.childForFieldName("operand")));
    case "field_expression":
      return call(
        lastName(fn.childForFieldName("field")),
        before(fn.childForFieldName("value") ?? fn.childForFieldName("argument")),
      );
    case "scoped_identifier":
      return call(fn.childForFieldName("name")?.text, before(fn.childForFieldName("path")));
    case "qualified_identifier": {
      const inner = fn.childForFieldName("name");
      if (inner?.type === "qualified_identifier") return calledBy(inner, call);
      return call(lastName(inner), before(fn.childForFieldName("scope")));
    }
    case "member_access_expression":
      return call(
        lastName(fn.childForFieldName("name")),
        before(fn.childForFieldName("expression")),
      );
    case "conditional_access_expression":
      return call(
        lastName(named(fn, "member_binding_expression")),
        before(fn.childForFieldName("condition")),
      );
    case "navigation_expression": {
      const parts = fn.namedChildren;
      return call(parts.at(-1)?.text, before(parts[0] ?? null));
    }
    default:
      return null;
  }
}

// ---------------------------------------------------------------- annotations

/** The names of a definition's annotations, attributes or macros: "GetMapping", "Test". */
export function annotationsOf(node: Node): string[] {
  const out: string[] = [];
  const read = (n: Node) => {
    if (/^(marker_annotation|annotation|attribute)$/.test(n.type)) {
      const name =
        n.childForFieldName("name") ??
        named(n, "identifier", "scoped_identifier", "user_type", "constructor_invocation") ??
        n;
      const text = (name.type === "constructor_invocation" ? named(name, "user_type") : name)?.text;
      if (text) out.push(text.split(/::|\./).at(-1) ?? text);
      return;
    }
    for (const c of n.namedChildren) read(c);
  };
  for (const c of node.namedChildren)
    if (c.type === "modifiers" || c.type === "attribute_list") read(c);
  // Rust writes them as siblings before the function.
  for (let p = node.previousNamedSibling; p?.type === "attribute_item"; p = p.previousNamedSibling)
    read(p);
  return out;
}
