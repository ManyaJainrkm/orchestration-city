/**
 * Finding what a call means in the languages read by the shared table (general.ts, D49):
 * by the scope it is in, the type it belongs to, or, in Go, its package. A target found only
 * by its name is inferred, and one name with too many owners says nothing.
 */
import type { Node } from "web-tree-sitter";
import { calleeOf, receiverOf, type GeneralFamily } from "./general.ts";
import type { Outcome } from "./resolve.ts";
import type { SourceFile, Sym } from "./symbols.ts";

/** More methods than this with one name, and the name is no evidence of anything. */
const MOST_CANDIDATES = 12;

export interface Names {
  /** "family:name" */
  methods: Map<string, Sym[]>;
  functions: Map<string, Sym[]>;
  types: Map<string, Sym[]>;
  /** "family:Type.name" */
  ofType: Map<string, Sym[]>;
  /** "folder:name": a Go package is a folder. */
  inFolder: Map<string, Sym[]>;
  /** Folders by their last part: Go code names a package by it. */
  folders: Map<string, Set<string>>;
}

const folderOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf("/")));
const lastPart = (path: string) => path.slice(path.lastIndexOf("/") + 1);
const bare = (base: string) => base.slice(base.lastIndexOf(".") + 1);

/** The type a symbol belongs to: the class around it, or the one its own name states. */
export function typeOf(from: Sym): string | null {
  for (let s: Sym | null = from; s; s = s.parent) {
    if (s.kind === "class") return s.base;
    if (s.base?.includes(".")) return s.base.slice(0, s.base.lastIndexOf("."));
  }
  return null;
}

export function namesOf(files: Iterable<SourceFile>): Names {
  const names: Names = {
    methods: new Map(),
    functions: new Map(),
    types: new Map(),
    ofType: new Map(),
    inFolder: new Map(),
    folders: new Map(),
  };
  const add = (map: Map<string, Sym[]>, key: string, sym: Sym) => {
    const list = map.get(key);
    if (list) list.push(sym);
    else map.set(key, [sym]);
  };
  for (const file of files) {
    if (file.family === "py" || file.family === "js") continue;
    const folder = folderOf(file.path);
    if (file.family === "go") {
      const name = lastPart(folder);
      names.folders.set(name, (names.folders.get(name) ?? new Set()).add(folder));
    }
    for (const s of file.symbols) {
      if (s.base === null) continue;
      const name = bare(s.base);
      if (s.kind === "class") add(names.types, `${file.family}:${name}`, s);
      else if (s.kind === "method") {
        add(names.methods, `${file.family}:${name}`, s);
        const type = typeOf(s);
        if (type) add(names.ofType, `${file.family}:${bare(type)}.${name}`, s);
      } else if (s.parent?.kind === "module") {
        add(names.functions, `${file.family}:${name}`, s);
        if (file.family === "go") add(names.inFolder, `${folder}:${name}`, s);
      }
    }
  }
  return names;
}

const EXTERNAL: Outcome = { kind: "external" };
const UNRESOLVABLE: Outcome = { kind: "unresolvable" };

/** One target is certain, a few are candidates, too many say nothing. */
function among(found: readonly Sym[], certain: boolean): Outcome | null {
  const [only] = found;
  if (!only) return null;
  if (certain && found.length === 1) return { kind: "resolved", sym: only };
  if (found.length > MOST_CANDIDATES) return UNRESOLVABLE;
  return { kind: "inferred", candidates: [...found] };
}

export function resolveGeneral(names: Names, from: Sym, call: Node): Outcome {
  const family = from.file.family as GeneralFamily;
  const direct = call.childForFieldName("function");
  const inline = direct ? from.file.byNode.get(direct.id) : undefined;
  if (inline) return { kind: "resolved", sym: inline }; // a function called where it is written
  const callee = calleeOf(call, family);
  if (!callee) return UNRESOLVABLE;
  const { name, before, makes } = callee;
  const find = (map: Map<string, Sym[]>, key = name) => map.get(`${family}:${key}`) ?? [];
  const folder = folderOf(from.file.path);
  /** Two packages can each have a Server: the caller's own folder is asked first. */
  const near = (found: readonly Sym[]) => {
    const here = found.filter((s) => folderOf(s.file.path) === folder);
    return here.length > 0 ? here : found;
  };
  const method = (type: string | null) =>
    type === null ? [] : near(find(names.ofType, `${bare(type)}.${name}`));

  if (makes) return among(near(find(names.types)), true) ?? EXTERNAL;

  if (before === "nothing") {
    for (let s: Sym | null = from; s; s = s.parent) {
      const scope = s.kind === "class" ? method(s.base) : s.children.filter((c) => c.base === name);
      const found = among(scope, true);
      if (found) return found;
    }
    return (
      among(method(typeOf(from)), true) ??
      among(family === "go" ? (names.inFolder.get(`${folder}:${name}`) ?? []) : [], true) ??
      // Kotlin makes an object by calling its type.
      (family === "kotlin" ? among(near(find(names.types)), true) : null) ??
      among(find(names.functions), false) ??
      // Written inside a type, a plain call may reach a method it inherits.
      (typeOf(from) && family !== "go" && family !== "rust"
        ? among(find(names.methods), false)
        : null) ??
      EXTERNAL
    );
  }

  // The type above is usually a library's, and naming which one it is takes real type checking.
  if (before === "parent") return EXTERNAL;
  if (before === "self") {
    return among(method(typeOf(from)), true) ?? among(find(names.methods), false) ?? EXTERNAL;
  }
  if (before !== "other") {
    const object = before.name;
    if (family === "go" && goSelf(from) === object) {
      const own = among(method(typeOf(from)), true);
      if (own) return own;
    }
    if (find(names.types, object).length > 0) return among(method(object), true) ?? EXTERNAL;
    if (family === "go") {
      const folders = [...(names.folders.get(object) ?? [])];
      const found = among(
        folders.flatMap((f) => names.inFolder.get(`${f}:${name}`) ?? []),
        true,
      );
      if (found) return found;
    }
    if (family === "rust") {
      const found = find(names.functions).filter((s) =>
        new RegExp(`(^|/)${object}(\\.rs|/mod\\.rs)$`).test(s.file.path),
      );
      if (found.length > 0) return among(found, true) ?? EXTERNAL;
    }
  }
  return among(find(names.methods), false) ?? EXTERNAL;
}

/** The name a Go method gives its own value: `s` in `func (s *Server) Start()`. */
function goSelf(from: Sym): string | null {
  for (let s: Sym | null = from; s; s = s.parent)
    if (s.node.type === "method_declaration") return receiverOf(s.node)?.name ?? null;
  return null;
}
