/**
 * Resolving names, imports and callees (docs/analyzer-rules.md section 5).
 */
import type { Node } from "web-tree-sitter";
import type { Names } from "./names.ts";
import type { Binding, SourceFile, Sym } from "./symbols.ts";
import { keyText, unwrap } from "./syntax.ts";

export interface Repo {
  /** Every path in the tree, analyzed or not. */
  paths: ReadonlySet<string>;
  /** Analyzed files by path. */
  files: ReadonlyMap<string, SourceFile>;
  /** In-repo methods by "family:name", for `obj.m()` with no type information. */
  methodsByName: ReadonlyMap<string, Sym[]>;
  /** tsconfig / jsconfig `paths` aliases, nearest config folder first. */
  aliases: readonly Alias[];
  /** Everything the languages of the shared table can call, by name. */
  names: Names;
}

/** One tsconfig's `paths`: patterns like "@/*" and their targets, relative to `base`. */
export interface Alias {
  dir: string;
  base: string;
  paths: [string, string[]][];
}

/** Where a name or expression leads. */
export type Target =
  | { kind: "symbol"; sym: Sym }
  | { kind: "module"; ref: ModuleRef }
  | { kind: "external" } // outside the repo, a built-in or a global
  | { kind: "unresolvable" } // in the repo, or a local, but not a symbol
  | { kind: "local" }; // a parameter or local variable

/** An in-repo module: a Python path without extension, or a JS file path. */
export type ModuleRef = { family: "py"; base: string } | { family: "js"; path: string };

export type Outcome =
  | { kind: "resolved"; sym: Sym }
  | { kind: "inferred"; candidates: Sym[] }
  | { kind: "external" }
  | { kind: "unresolvable" };

const EXTERNAL = { kind: "external" } as const;
const UNRESOLVABLE = { kind: "unresolvable" } as const;

// ---------------------------------------------------------------- paths

function dirname(path: string): string {
  const i = path.lastIndexOf("/");
  return i < 0 ? "" : path.slice(0, i);
}

function join(dir: string, rest: string): string {
  const out: string[] = [];
  for (const part of `${dir}/${rest}`.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") out.pop();
    else out.push(part);
  }
  return out.join("/");
}

// ---------------------------------------------------------------- Python modules

function pyExists(repo: Repo, base: string): boolean {
  if (repo.paths.has(`${base}.py`) || repo.paths.has(`${base}/__init__.py`)) return true;
  const prefix = `${base}/`;
  for (const p of repo.paths) if (p.startsWith(prefix) && p.endsWith(".py")) return true;
  return false;
}

function pyModule(repo: Repo, fromFile: string, level: number, parts: string[]): ModuleRef | null {
  const tail = parts.join("/");
  if (level > 0) {
    let dir = dirname(fromFile);
    for (let i = 1; i < level; i++) dir = dirname(dir);
    const base = tail ? join(dir, tail) : dir;
    return pyExists(repo, base) ? { family: "py", base } : null;
  }
  let dir = dirname(fromFile);
  for (;;) {
    const base = join(dir, tail);
    if (pyExists(repo, base)) return { family: "py", base };
    if (dir === "") return null;
    dir = dirname(dir);
  }
}

// ---------------------------------------------------------------- JS modules

const JS_EXTENSIONS = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"];

export function isTsConfig(path: string): boolean {
  const name = path.slice(path.lastIndexOf("/") + 1);
  return name === "tsconfig.json" || name === "jsconfig.json";
}

/** Reads `compilerOptions.paths` from tsconfig files (JSON with comments). `extends` is not followed. */
export function readAliases(configs: ReadonlyMap<string, string>): Alias[] {
  const out: Alias[] = [];
  for (const [path, text] of configs) {
    if (!isTsConfig(path)) continue;
    let cfg: { compilerOptions?: { baseUrl?: unknown; paths?: unknown } };
    try {
      cfg = JSON.parse(stripJsonComments(text)) as typeof cfg;
    } catch {
      continue;
    }
    const paths = cfg.compilerOptions?.paths;
    if (!paths || typeof paths !== "object") continue;
    const dir = dirname(path);
    const baseUrl = cfg.compilerOptions?.baseUrl;
    const entries = Object.entries(paths).flatMap(([k, v]) =>
      Array.isArray(v)
        ? [[k, v.filter((t): t is string => typeof t === "string")] as [string, string[]]]
        : [],
    );
    out.push({ dir, base: typeof baseUrl === "string" ? join(dir, baseUrl) : dir, paths: entries });
  }
  return out.sort((a, b) => b.dir.length - a.dir.length);
}

/** Drops line and block comments outside strings, and trailing commas. */
function stripJsonComments(text: string): string {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      const end = /"(?:[^"\\]|\\.)*"/y;
      end.lastIndex = i;
      const m = end.exec(text);
      const str = m ? m[0] : text.slice(i);
      out += str;
      i += str.length - 1;
    } else if (ch === "/" && text[i + 1] === "/") {
      while (i < text.length && text[i] !== "\n") i++;
      out += "\n";
    } else if (ch === "/" && text[i + 1] === "*") {
      const close = text.indexOf("*/", i + 2);
      i = close < 0 ? text.length : close + 1;
    } else out += ch;
  }
  return out.replace(/,(\s*[}\]])/g, "$1");
}

/** Candidate paths an alias maps a specifier to, from the nearest tsconfig above the file. */
function aliasTargets(repo: Repo, fromFile: string, source: string): string[] | null {
  const alias = repo.aliases.find((a) => a.dir === "" || fromFile.startsWith(`${a.dir}/`));
  if (!alias) return null;
  for (const [pattern, targets] of alias.paths) {
    const star = pattern.indexOf("*");
    let captured: string | null = null;
    if (star < 0) captured = pattern === source ? "" : null;
    else {
      const [pre, post] = [pattern.slice(0, star), pattern.slice(star + 1)];
      const ok =
        source.startsWith(pre) &&
        source.endsWith(post) &&
        source.length >= pre.length + post.length;
      captured = ok ? source.slice(pre.length, source.length - post.length) : null;
    }
    if (captured !== null) return targets.map((t) => join(alias.base, t.replace("*", captured)));
  }
  return null;
}

/** Tries a path as written, with source extensions, and as a folder index. */
function jsFile(repo: Repo, target: string): string | undefined {
  const tries = [target, ...JS_EXTENSIONS.map((e) => target + e)];
  const js = target.match(/^(.*)\.(m|c)?jsx?$/);
  if (js?.[1]) tries.push(`${js[1]}.ts`, `${js[1]}.tsx`);
  tries.push(...JS_EXTENSIONS.map((e) => `${target}/index${e}`));
  return tries.find((t) => repo.paths.has(t));
}

/** Build-tool import suffixes that load a file as text, a URL or a worker, never as a module. */
const NON_MODULE_QUERY = /^\?(raw|url|inline|worker|sharedworker|init)(&|$)/;

/** null: outside the repo. "missing": an in-repo path (relative or aliased) that does not exist. */
function jsModule(repo: Repo, fromFile: string, specifier: string): ModuleRef | "missing" | null {
  const relative = specifier.startsWith("./") || specifier.startsWith("../");
  // A browser loads "./rain.mjs?v=2" as the file rain.mjs; the query only busts caches.
  const cut = relative ? specifier.search(/[?#]/) : -1;
  if (cut >= 0 && NON_MODULE_QUERY.test(specifier.slice(cut))) return null;
  const source = cut >= 0 ? specifier.slice(0, cut) : specifier;
  const targets = relative
    ? [join(dirname(fromFile), source)]
    : aliasTargets(repo, fromFile, source);
  if (!targets) return null;
  for (const t of targets) {
    const path = jsFile(repo, t);
    if (path) return { family: "js", path };
  }
  return "missing";
}

// ---------------------------------------------------------------- bindings

function moduleFile(repo: Repo, ref: ModuleRef): SourceFile | undefined {
  if (ref.family === "js") return repo.files.get(ref.path);
  return repo.files.get(`${ref.base}.py`) ?? repo.files.get(`${ref.base}/__init__.py`);
}

export function resolveBinding(
  repo: Repo,
  file: SourceFile,
  b: Binding,
  seen = new Set<string>(),
): Target {
  let ref: ModuleRef | "missing" | null;
  if (b.kind === "py") {
    ref = pyModule(repo, file.path, b.level, b.parts);
    if (!ref && b.level > 0) ref = "missing";
  } else {
    ref = jsModule(repo, file.path, b.source);
  }
  if (ref === "missing") return UNRESOLVABLE; // an in-repo import of a file that is not there
  if (!ref) return EXTERNAL;
  if (b.name === null) return { kind: "module", ref };
  return memberOf(repo, ref, b.name, seen);
}

/** A top-level name of an in-repo module: a symbol, a re-export, or a submodule. */
export function memberOf(
  repo: Repo,
  ref: ModuleRef,
  name: string,
  seen = new Set<string>(),
): Target {
  const key = `${ref.family === "py" ? ref.base : ref.path}::${name}`;
  if (seen.has(key)) return UNRESOLVABLE;
  seen.add(key);
  const file = moduleFile(repo, ref);
  if (file) {
    const local = name === "default" && file.defaultExport ? file.defaultExport : name;
    const sym = lastChild(file.module, local);
    if (sym) return { kind: "symbol", sym };
    const imported = file.module.imports.get(local);
    if (imported) return resolveBinding(repo, file, imported, seen);
    for (const r of file.reexports) {
      if (r.as !== null && r.as !== name) continue;
      const target = jsModule(repo, file.path, r.source);
      if (!target || target === "missing") continue;
      const found = memberOf(repo, target, r.name ?? name, seen);
      if (found.kind === "symbol" || r.as !== null) return found;
    }
  }
  if (ref.family === "py") {
    const sub = `${ref.base}/${name}`;
    if (pyExists(repo, sub)) return { kind: "module", ref: { family: "py", base: sub } };
  }
  return UNRESOLVABLE;
}

function lastChild(scope: Sym, name: string): Sym | undefined {
  let found: Sym | undefined;
  for (const c of scope.children) if (c.base === name) found = c;
  return found;
}

// ---------------------------------------------------------------- names

/** Rule 2 to 6 for a plain name, seen from inside `from`. */
export function lookupName(repo: Repo, from: Sym, name: string): Target {
  for (let s: Sym | null = from; s; s = s.parent) {
    if (s.kind === "class" && s !== from) continue; // a class body is not a scope for its methods
    const sym = lastChild(s, name);
    if (sym) return { kind: "symbol", sym };
    const b = s.imports.get(name);
    if (b) return resolveBinding(repo, from.file, b);
    if (s.locals.has(name)) return { kind: "local" };
  }
  return EXTERNAL;
}

/** The class whose `self` / `this` code in `from` refers to. */
function enclosingClass(from: Sym): Sym | null {
  for (let s: Sym | null = from; s; s = s.parent) if (s.kind === "class") return s;
  return null;
}

const SELF = new Set(["self", "cls"]);

/** What the object of `obj.m` is: an in-repo class or module, outside code, or unknown. */
function resolveObject(
  repo: Repo,
  from: Sym,
  obj: Node,
): Target | { kind: "self"; cls: Sym } | null {
  const o = unwrap(obj);
  if (
    o.type === "this" ||
    (o.type === "identifier" && from.file.family === "py" && SELF.has(o.text))
  ) {
    const cls = enclosingClass(from);
    return cls ? { kind: "self", cls } : null;
  }
  if (o.type === "identifier") return lookupName(repo, from, o.text);
  if (o.type === "attribute" || o.type === "member_expression") {
    const inner = resolveObject(repo, from, o.childForFieldName("object") as Node);
    const prop = keyText(o.childForFieldName(o.type === "attribute" ? "attribute" : "property"));
    if (!inner || prop === null) return null;
    if (inner.kind === "external") return inner;
    if (inner.kind === "module") return memberOf(repo, inner.ref, prop);
    return null;
  }
  return null;
}

const DYNAMIC = new Set(["eval", "exec", "__import__"]);

/** Resolves the callee of one call site. */
export function resolveCallee(repo: Repo, from: Sym, callee: Node): Outcome {
  const c = unwrap(callee);
  switch (c.type) {
    case "identifier":
      if (DYNAMIC.has(c.text)) return UNRESOLVABLE;
      return outcomeOf(lookupName(repo, from, c.text));
    case "attribute":
    case "member_expression": {
      const prop = keyText(c.childForFieldName(c.type === "attribute" ? "attribute" : "property"));
      if (prop === null) return UNRESOLVABLE;
      const obj = resolveObject(repo, from, c.childForFieldName("object") as Node);
      if (obj?.kind === "self" || (obj?.kind === "symbol" && obj.sym.kind === "class")) {
        const cls = obj.kind === "self" ? obj.cls : obj.sym;
        const method = lastChild(cls, prop);
        if (method) return { kind: "resolved", sym: method };
      } else if (obj?.kind === "module") {
        return outcomeOf(memberOf(repo, obj.ref, prop));
      } else if (obj?.kind === "external") {
        return EXTERNAL;
      }
      const candidates = repo.methodsByName.get(`${from.file.family}:${prop}`) ?? [];
      return candidates.length > 0 ? { kind: "inferred", candidates } : EXTERNAL;
    }
    case "super":
      return EXTERNAL;
    default: {
      const sym = from.file.byNode.get(c.id);
      if (sym) return { kind: "resolved", sym }; // an immediately invoked function
      return UNRESOLVABLE; // subscript, call result, dynamic import, ...
    }
  }
}

function outcomeOf(t: Target): Outcome {
  switch (t.kind) {
    case "symbol":
      return { kind: "resolved", sym: t.sym };
    case "external":
      return EXTERNAL;
    default:
      return UNRESOLVABLE;
  }
}

/** The in-repo symbol a value passed as an argument names, if any (callbacks). */
export function resolveValue(repo: Repo, from: Sym, value: Node): Sym | null {
  const v = unwrap(value);
  if (v.type === "identifier" || v.type === "shorthand_property_identifier") {
    const t = lookupName(repo, from, v.text);
    return t.kind === "symbol" ? t.sym : null;
  }
  if (v.type === "attribute" || v.type === "member_expression") {
    const obj = resolveObject(repo, from, v.childForFieldName("object") as Node);
    const prop = keyText(v.childForFieldName(v.type === "attribute" ? "attribute" : "property"));
    if (obj?.kind === "self" && prop !== null) return lastChild(obj.cls, prop) ?? null;
  }
  return null;
}
