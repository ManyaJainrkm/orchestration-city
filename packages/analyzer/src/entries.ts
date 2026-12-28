/**
 * Entry points (docs/analyzer-rules.md section 6). Each match records the rule that found it.
 */
import type { Node } from "web-tree-sitter";
import { ENTRY_RULES, type EntryPoint } from "@orchestration-city/schema";
import { isTestPath } from "./filter.ts";
import { generalRules } from "./general-entries.ts";
import { lookupName, type Repo } from "./resolve.ts";
import type { SourceFile, Sym } from "./symbols.ts";
import { stringValue, unwrap } from "./syntax.ts";

type Rule = keyof typeof ENTRY_RULES;

/** Text files the entry rules read besides source: package manifests and worker configs. */
export function isEntryConfig(path: string): boolean {
  const name = path.slice(path.lastIndexOf("/") + 1);
  return name === "package.json" || /^wrangler\.(json|jsonc|toml)$/.test(name);
}

export function findEntryPoints(repo: Repo, configs: ReadonlyMap<string, string>): EntryPoint[] {
  const out: EntryPoint[] = [];
  const add = (sym: Sym, rule: Rule) => out.push({ symbol: sym.id, kind: ENTRY_RULES[rule], rule });

  const packageEntries = packageTargets(configs);
  const durableObjects = durableObjectNames(configs);

  for (const file of repo.files.values()) {
    if (file.family !== "py" && file.family !== "js") {
      generalRules(file, add);
      continue;
    }
    const inTests = isTestPath(file.path);
    const target = packageEntries.get(file.path);
    if (target?.bin) add(file.module, "js-package-bin");
    if (target?.main) add(file.module, "js-package-main");

    for (const sym of file.symbols) {
      if (file.family === "py") pyRules(sym, inTests, add);
      else jsRules(repo, file, sym, inTests, durableObjects, add);
    }
  }
  return out;
}

// ---------------------------------------------------------------- Python

const ROUTE_METHODS = new Set([
  "route",
  "get",
  "post",
  "put",
  "patch",
  "delete",
  "websocket",
  "api_route",
]);
const CLI_METHODS = new Set(["command", "group"]);

function pyRules(sym: Sym, inTests: boolean, add: (s: Sym, r: Rule) => void): void {
  const topLevel = sym.parent?.kind === "module";
  if (sym.kind === "module") {
    if (sym.node.namedChildren.some(isMainGuard)) add(sym, "py-main-guard");
    return;
  }
  if (sym.kind === "function" && topLevel && sym.base === "main") add(sym, "py-main-function");
  for (const d of decorators(sym)) {
    const isCall = d.type === "call";
    const callee = isCall ? d.childForFieldName("function") : d;
    const method =
      callee?.type === "attribute" ? callee.childForFieldName("attribute")?.text : undefined;
    if (isCall && method && ROUTE_METHODS.has(method)) add(sym, "py-route-decorator");
    if (method && CLI_METHODS.has(method)) add(sym, "py-cli-decorator");
  }
  const isTest = sym.base?.startsWith("test") ?? false;
  if (isTest && sym.kind === "function" && topLevel && inTests) add(sym, "py-test-function");
  if (isTest && sym.kind === "method" && sym.parent && isTestClass(sym.parent, inTests)) {
    add(sym, "py-test-method");
  }
}

function isMainGuard(node: Node): boolean {
  if (node.type !== "if_statement") return false;
  const cond = node.childForFieldName("condition");
  if (cond?.type !== "comparison_operator") return false;
  const sides = cond.namedChildren.map((c) => (c.type === "string" ? stringValue(c) : c.text));
  return sides.length === 2 && sides.includes("__name__") && sides.includes("__main__");
}

function decorators(sym: Sym): Node[] {
  const holder = sym.node.parent;
  if (holder?.type !== "decorated_definition") return [];
  return holder.namedChildren
    .filter((c) => c.type === "decorator")
    .flatMap((d) => d.namedChildren.filter((c) => c.type !== "comment").slice(0, 1));
}

function isTestClass(cls: Sym, inTests: boolean): boolean {
  if (cls.kind !== "class") return false;
  const bases = cls.node.childForFieldName("superclasses")?.namedChildren ?? [];
  if (bases.some((b) => b.text === "TestCase" || b.text.endsWith(".TestCase"))) return true;
  return inTests && (cls.base?.startsWith("Test") ?? false);
}

// ---------------------------------------------------------------- JavaScript family

const HANDLER_METHODS = new Set(["get", "post", "put", "patch", "delete", "all", "use"]);

function jsRules(
  repo: Repo,
  file: SourceFile,
  sym: Sym,
  inTests: boolean,
  durableObjects: ReadonlySet<string>,
  add: (s: Sym, r: Rule) => void,
): void {
  if (sym.kind === "module") {
    let fileRoute = false;
    walk(file.root, (n) => {
      if (n.type !== "call_expression") return;
      const fn = n.childForFieldName("function");
      if (fn?.type === "identifier" && fn.text === "createFileRoute") fileRoute = true;
      registeredHandlers(repo, file, n).forEach((h) => add(h, "js-handler-registration"));
    });
    if (fileRoute) add(sym, "js-file-route");
    return;
  }
  const topLevel = sym.parent?.kind === "module";
  if (topLevel && sym.kind === "function" && sym.base === "default.fetch")
    add(sym, "js-worker-fetch");
  if (
    topLevel &&
    sym.kind === "class" &&
    sym.base &&
    durableObjects.has(sym.base) &&
    isExported(sym)
  ) {
    add(sym, "js-durable-object");
  }
  if (
    topLevel &&
    sym.kind === "function" &&
    (file.language === "tsx" || file.language === "jsx") &&
    /^[A-Z]/.test(sym.base ?? "") &&
    isExported(sym) &&
    hasOwnJsx(sym)
  ) {
    add(sym, "js-exported-component");
  }
  if (inTests && sym.base === null && isTestCallback(sym.node)) add(sym, "js-test-block");
}

function walk(node: Node, visit: (n: Node) => void): void {
  visit(node);
  for (const c of node.namedChildren) walk(c, visit);
}

/** Functions passed to `app.get("/path", ...)` and the like. */
function registeredHandlers(repo: Repo, file: SourceFile, call: Node): Sym[] {
  const fn = call.childForFieldName("function");
  if (fn?.type !== "member_expression") return [];
  if (!HANDLER_METHODS.has(fn.childForFieldName("property")?.text ?? "")) return [];
  const args = call.childForFieldName("arguments")?.namedChildren ?? [];
  if (!(stringValue(args[0] ?? null) ?? "").startsWith("/")) return [];
  const out: Sym[] = [];
  for (const arg of args.slice(1)) {
    const a = unwrap(arg);
    const inline = file.byNode.get(a.id);
    if (inline) out.push(inline);
    else if (a.type === "identifier") {
      const scope = enclosingSym(file, call);
      const t = lookupName(repo, scope, a.text);
      if (t.kind === "symbol" && t.sym.kind !== "class") out.push(t.sym);
    }
  }
  return out;
}

function enclosingSym(file: SourceFile, node: Node): Sym {
  for (let n: Node | null = node; n; n = n.parent) {
    const s = file.byNode.get(n.id);
    if (s) return s;
  }
  return file.module;
}

/** `export function f`, `export class C`, `export const f = ...`, `export default function`. */
function isExported(sym: Sym): boolean {
  let n: Node | null = sym.node.parent;
  if (n?.type === "variable_declarator") n = n.parent?.parent ?? null; // lexical_declaration -> export
  return n?.type === "export_statement";
}

function hasOwnJsx(sym: Sym): boolean {
  let found = false;
  const visit = (n: Node) => {
    if (found || (n.id !== sym.node.id && sym.file.byNode.has(n.id))) return;
    if (
      n.type === "jsx_element" ||
      n.type === "jsx_self_closing_element" ||
      n.type === "jsx_fragment"
    ) {
      found = true;
      return;
    }
    n.namedChildren.forEach(visit);
  };
  visit(sym.node);
  return found;
}

/** The function passed to `it(...)` / `test(...)` / `it.only(...)` / `test.skip(...)`. */
function isTestCallback(node: Node): boolean {
  const args = node.parent;
  const call = args?.parent;
  if (args?.type !== "arguments" || call?.type !== "call_expression") return false;
  let fn = call.childForFieldName("function");
  if (fn?.type === "member_expression") fn = fn.childForFieldName("object");
  return fn?.type === "identifier" && (fn.text === "it" || fn.text === "test");
}

// ---------------------------------------------------------------- config files

function packageTargets(
  configs: ReadonlyMap<string, string>,
): Map<string, { bin: boolean; main: boolean }> {
  const out = new Map<string, { bin: boolean; main: boolean }>();
  const mark = (dir: string, target: unknown, key: "bin" | "main") => {
    if (typeof target !== "string") return;
    const parts: string[] = [];
    for (const p of `${dir}/${target}`.split("/")) {
      if (p === "" || p === ".") continue;
      if (p === "..") parts.pop();
      else parts.push(p);
    }
    const path = parts.join("/");
    const entry = out.get(path) ?? { bin: false, main: false };
    entry[key] = true;
    out.set(path, entry);
  };
  for (const [path, text] of configs) {
    if (!path.endsWith("package.json")) continue;
    let pkg: { bin?: unknown; main?: unknown };
    try {
      pkg = JSON.parse(text) as typeof pkg;
    } catch {
      continue;
    }
    const dir = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
    if (typeof pkg.bin === "string") mark(dir, pkg.bin, "bin");
    else if (pkg.bin && typeof pkg.bin === "object") {
      for (const v of Object.values(pkg.bin)) mark(dir, v, "bin");
    }
    mark(dir, pkg.main, "main");
  }
  return out;
}

function durableObjectNames(configs: ReadonlyMap<string, string>): Set<string> {
  const out = new Set<string>();
  for (const [path, text] of configs) {
    if (path.endsWith("package.json")) continue;
    for (const m of text.matchAll(/class_name"?\s*[:=]\s*"([A-Za-z_$][\w$]*)"/g)) {
      if (m[1]) out.add(m[1]);
    }
  }
  return out;
}
