/**
 * What each scope binds: parameters, local variables and imports (docs/analyzer-rules.md 5).
 * Symbols are bindings too, but those are already the scope's children.
 */
import type { Node } from "web-tree-sitter";
import type { SourceFile, Sym } from "./symbols.ts";
import { isDefaultExport, keyText, stringValue } from "./syntax.ts";

/** Calls `visit` on every node of the symbol's own syntax (nested symbols left out). */
export function eachOwnNode(sym: Sym, visit: (node: Node) => void): void {
  const walk = (node: Node) => {
    if (node.id !== sym.node.id && sym.file.byNode.has(node.id)) return;
    visit(node);
    for (const child of node.namedChildren) walk(child);
  };
  walk(sym.node);
}

export function collectBindings(file: SourceFile): void {
  if (file.family !== "py" && file.family !== "js") return; // names.ts needs none
  for (const sym of file.symbols) {
    eachOwnNode(sym, (node) => (file.family === "py" ? bindPy(sym, node) : bindJs(sym, node)));
  }
}

// ---------------------------------------------------------------- Python

function bindPy(sym: Sym, node: Node): void {
  const add = (names: string[]) => names.forEach((n) => sym.locals.add(n));
  switch (node.type) {
    case "parameters":
    case "lambda_parameters":
      for (const p of node.namedChildren) add(pyParamNames(p));
      return;
    case "assignment":
    case "augmented_assignment":
    case "for_statement":
    case "for_in_clause":
      add(patternNames(node.childForFieldName("left")));
      return;
    case "named_expression":
      add(patternNames(node.childForFieldName("name")));
      return;
    case "as_pattern":
      add(patternNames(node.childForFieldName("alias")));
      return;
    case "import_statement":
      for (const n of node.childrenForFieldName("name")) {
        if (n.type === "aliased_import") {
          const parts = dotted(n.childForFieldName("name"));
          const alias = n.childForFieldName("alias")?.text;
          if (alias) sym.imports.set(alias, { kind: "py", level: 0, parts, name: null });
        } else {
          const parts = dotted(n);
          if (parts[0])
            sym.imports.set(parts[0], { kind: "py", level: 0, parts: [parts[0]], name: null });
        }
      }
      return;
    case "import_from_statement": {
      const from = node.childForFieldName("module_name");
      const relative = from?.type === "relative_import";
      const level = relative
        ? (from.namedChildren.find((c) => c.type === "import_prefix")?.text.length ?? 0)
        : 0;
      const parts = relative
        ? dotted(from.namedChildren.find((c) => c.type === "dotted_name") ?? null)
        : dotted(from);
      for (const n of node.childrenForFieldName("name")) {
        const imported = n.type === "aliased_import" ? n.childForFieldName("name") : n;
        const local = n.type === "aliased_import" ? n.childForFieldName("alias") : n;
        const name = imported?.text;
        if (name && local) sym.imports.set(local.text, { kind: "py", level, parts, name });
      }
      return;
    }
  }
}

function dotted(node: Node | null): string[] {
  return node ? node.text.split(".").map((s) => s.trim()) : [];
}

function pyParamNames(p: Node): string[] {
  switch (p.type) {
    case "identifier":
      return [p.text];
    case "default_parameter":
    case "typed_default_parameter":
      return patternNames(p.childForFieldName("name"));
    case "typed_parameter":
    case "list_splat_pattern":
    case "dictionary_splat_pattern": {
      const id = p.namedChildren.find((c) => c.type === "identifier");
      return id ? [id.text] : [];
    }
    default:
      return [];
  }
}

// ---------------------------------------------------------------- JavaScript family

function bindJs(sym: Sym, node: Node): void {
  const add = (names: string[]) => names.forEach((n) => sym.locals.add(n));
  switch (node.type) {
    case "formal_parameters":
      for (const p of node.namedChildren) {
        add(patternNames(p.childForFieldName("pattern") ?? p));
      }
      return;
    case "arrow_function":
      add(patternNames(node.childForFieldName("parameter")));
      return;
    case "variable_declarator":
      add(patternNames(node.childForFieldName("name")));
      return;
    case "catch_clause":
      add(patternNames(node.childForFieldName("parameter")));
      return;
    case "for_in_statement":
      add(patternNames(node.childForFieldName("left")));
      return;
    case "import_statement": {
      const source = stringValue(node.childForFieldName("source"));
      const clause = node.namedChildren.find((c) => c.type === "import_clause");
      if (source === null || !clause) return;
      for (const part of clause.namedChildren) {
        if (part.type === "identifier") {
          sym.imports.set(part.text, { kind: "js", source, name: "default" });
        } else if (part.type === "namespace_import") {
          const id = part.namedChildren.find((c) => c.type === "identifier");
          if (id) sym.imports.set(id.text, { kind: "js", source, name: null });
        } else if (part.type === "named_imports") {
          for (const spec of part.namedChildren) {
            if (spec.type !== "import_specifier") continue;
            const name =
              keyText(spec.childForFieldName("name")) ??
              stringValue(spec.childForFieldName("name"));
            const local = spec.childForFieldName("alias") ?? spec.childForFieldName("name");
            if (name && local) sym.imports.set(local.text, { kind: "js", source, name });
          }
        }
      }
      return;
    }
    case "export_statement": {
      const source = stringValue(node.childForFieldName("source"));
      const file = sym.file;
      if (source !== null) {
        const clause = node.namedChildren.find((c) => c.type === "export_clause");
        if (!clause) {
          if (!node.namedChildren.some((c) => c.type === "namespace_export")) {
            file.reexports.push({ source, name: null, as: null });
          }
          return;
        }
        for (const spec of clause.namedChildren) {
          const name = spec.childForFieldName("name")?.text ?? null;
          const alias = spec.childForFieldName("alias")?.text ?? name;
          if (name) file.reexports.push({ source, name, as: alias });
        }
      } else if (isDefaultExport(node)) {
        const value = node.childForFieldName("value");
        if (value?.type === "identifier") file.defaultExport = value.text;
      }
      return;
    }
  }
}

// ---------------------------------------------------------------- patterns

/** Names a binding pattern introduces. Default values, keys and types are not bindings. */
function patternNames(node: Node | null): string[] {
  if (!node) return [];
  switch (node.type) {
    case "identifier":
    case "shorthand_property_identifier_pattern":
      return [node.text];
    case "attribute":
    case "subscript":
    case "member_expression":
    case "subscript_expression":
    case "type_annotation":
      return [];
    case "assignment_pattern":
    case "object_assignment_pattern":
      return patternNames(node.childForFieldName("left"));
    case "pair_pattern":
      return patternNames(node.childForFieldName("value"));
    default:
      return node.namedChildren.flatMap((c) => patternNames(c));
  }
}
