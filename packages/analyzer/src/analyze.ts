/**
 * The analyzer entry point: one repo's files in, one codebase IR out (docs/analyzer-rules.md).
 * Pure: the caller supplies file bytes, parsers and blame. No Node APIs.
 */
import type { Tree } from "web-tree-sitter";
import {
  edgeKey,
  type CallEdge,
  type CodebaseIR,
  type CodeSymbol,
  type FileEntry,
} from "@orchestration-city/schema";
import { findEntryPoints, isEntryConfig } from "./entries.ts";
import { classifyContent, classifyPath, type FilterOptions } from "./filter.ts";
import { fingerprintOf } from "./fingerprint.ts";
import { namesOf } from "./names.ts";
import { isNotebook, notebookCode } from "./notebook.ts";
import { isPage, pageCode } from "./page.ts";
import type { Parsers } from "./parsers.ts";
import { isTsConfig, readAliases, type Repo } from "./resolve.ts";
import { collectBindings } from "./scopes.ts";
import { collectSymbols, type SourceFile, type Sym } from "./symbols.ts";
import { familyOf } from "./syntax.ts";
import { walkSymbol, type Via } from "./walk.ts";

export interface RepoFile {
  path: string;
  size: number;
  /** Present for every file `needsContent` asks for. */
  bytes?: Uint8Array;
  /** The caller chose not to read this file, or could not (D48). */
  notRead?: boolean;
}

export interface AnalyzeInput {
  repo: { owner: string; name: string; commit: string };
  files: readonly RepoFile[];
  parsers: Parsers;
  /** True if git blame credits this 1-based line of this file to the owner. */
  isOwnerLine: (path: string, line: number) => boolean;
  /** Starter-template code from the repo config (D19). */
  template?: { paths: readonly string[]; symbols: readonly string[] };
  /** Build-named folders that hold hand-written source in this repo (D37). */
  sourceFolders?: readonly string[];
  maxFileBytes?: number;
  parseTimeoutMs?: number;
}

const DEFAULT_PARSE_TIMEOUT_MS = 5000;

/** Whether the analyzer needs this file's bytes. Everything else is listed by path and size. */
export function needsContent(path: string, size: number, options: FilterOptions = {}): boolean {
  return classifyPath(path, size, options).analyze || isEntryConfig(path) || isTsConfig(path);
}

function filterOptions(input: AnalyzeInput): FilterOptions {
  return {
    ...(input.maxFileBytes === undefined ? {} : { maxFileBytes: input.maxFileBytes }),
    ...(input.sourceFolders ? { sourceFolders: input.sourceFolders } : {}),
  };
}

export function analyzeRepo(input: AnalyzeInput): CodebaseIR {
  const owner = input.repo.owner.toLowerCase();
  const name = input.repo.name.toLowerCase();
  const idPrefix = `${owner}/${name}/`;
  const files = [...input.files].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const unmatched = (input.sourceFolders ?? []).filter(
    (folder) => !files.some((f) => f.path.startsWith(folder)),
  );
  if (unmatched.length > 0) {
    throw new Error(`source folders match nothing in the analyzed repo: ${unmatched.join(", ")}`);
  }

  const entries: FileEntry[] = [];
  const sources = new Map<string, SourceFile>();
  const texts = new Map<string, string[]>();
  const configs = new Map<string, string>();
  const trees: Tree[] = [];

  try {
    // 1. Files: skip, fail or parse each one (section 1).
    for (const f of files) {
      if ((isEntryConfig(f.path) || isTsConfig(f.path)) && f.bytes) {
        try {
          configs.set(f.path, decoder.decode(f.bytes));
        } catch {
          // An undecodable config simply matches no entry rule.
        }
      }
      const verdict = classifyPath(f.path, f.size, filterOptions(input));
      if (!verdict.analyze) {
        entries.push({ path: f.path, status: "skipped", reason: verdict.reason });
        continue;
      }
      if (f.notRead) {
        entries.push({ path: f.path, status: "skipped", reason: "not-read" });
        continue;
      }
      const { language } = verdict;
      if (!f.bytes) throw new Error(`no content supplied for ${f.path}`);
      let text: string;
      try {
        text = decoder.decode(f.bytes);
      } catch {
        entries.push({ path: f.path, status: "failed", language, reason: "not-utf8" });
        continue;
      }
      const notebook = isNotebook(f.path);
      if (notebook) {
        const code = notebookCode(text);
        if (code === null) {
          entries.push({ path: f.path, status: "failed", language, reason: "syntax-error" });
          continue;
        }
        text = code;
      }
      const page = isPage(f.path);
      if (page) {
        const code = pageCode(text);
        if (code === null) {
          // Only markup: there is no function in it to find.
          entries.push({ path: f.path, status: "skipped", reason: "unsupported-language" });
          continue;
        }
        text = code;
      }
      const contentReason = classifyContent(text);
      if (contentReason) {
        entries.push({ path: f.path, status: "skipped", reason: contentReason });
        continue;
      }
      const tree = parseWithTimeout(input.parsers, language, text, input.parseTimeoutMs);
      if (!tree) {
        entries.push({ path: f.path, status: "failed", language, reason: "timeout" });
        continue;
      }
      trees.push(tree);
      // C and C++ macros are not code until a preprocessor runs, a notebook's cells need not all
      // be finished, and a page may hold a template's own marks, so what the grammar cannot
      // place there is passed over (D49, D56).
      const loose = notebook || page || familyOf(language) === "c";
      if (tree.rootNode.hasError && !loose) {
        entries.push({ path: f.path, status: "failed", language, reason: "syntax-error" });
        continue;
      }
      const lines = splitLines(text);
      let file: SourceFile;
      try {
        file = collectSymbols(
          f.path,
          language,
          familyOf(language),
          tree.rootNode,
          lines.length,
          idPrefix,
        );
        collectBindings(file);
      } catch (err) {
        if (!(err instanceof RangeError)) throw err;
        entries.push({ path: f.path, status: "failed", language, reason: "too-deep" });
        continue;
      }
      const nonBlank = lines.filter((l) => /\S/.test(l)).length;
      entries.push({ path: f.path, status: "analyzed", language, lines: nonBlank });
      texts.set(f.path, lines);
      sources.set(f.path, file);
    }

    // 2. Lines, owners and template flags (sections 2 and 8).
    for (const file of sources.values())
      assignLines(file, texts.get(file.path) ?? [], input.isOwnerLine);
    applyTemplate(sources, input.template);

    // 3. Calls (section 5) and metrics (section 4).
    const methodsByName = new Map<string, Sym[]>();
    for (const file of sources.values()) {
      for (const s of file.symbols) {
        if (s.kind !== "method" || s.base === null) continue;
        const key = `${file.family}:${s.base}`; // Python code never calls a TS method
        methodsByName.set(key, [...(methodsByName.get(key) ?? []), s]);
      }
    }
    const repo: Repo = {
      paths: new Set(files.map((f) => f.path)),
      files: sources,
      methodsByName,
      aliases: readAliases(configs),
      names: namesOf(sources.values()),
    };
    const calls = new Map<string, CallEdge>();
    const addEdge = (edge: CallEdge) => {
      const key = edgeKey(edge);
      const prev = calls.get(key);
      if (prev) prev.count += 1;
      else calls.set(key, edge);
    };
    const sink = {
      resolved: (from: Sym, to: Sym, via: Via) =>
        addEdge({ kind: "resolved", from: from.id, to: to.id, via, count: 1 }),
      inferred: (from: Sym, candidates: Sym[], via: Via) =>
        addEdge({
          kind: "inferred",
          from: from.id,
          candidates: [...new Set(candidates.map((c) => c.id))].sort(),
          via,
          count: 1,
        }),
    };
    for (const file of sources.values()) {
      for (const sym of file.symbols) {
        walkSymbol(repo, sym, sink);
        sym.fingerprint = fingerprintOf(sym);
      }
    }

    // 4. Entry points (section 6), then the IR in canonical order.
    const entryPoints = findEntryPoints(repo, configs).sort((a, b) =>
      compare(`${a.symbol}\n${a.rule}`, `${b.symbol}\n${b.rule}`),
    );
    const symbols = [...sources.values()]
      .flatMap((f) => f.symbols)
      .map(toCodeSymbol)
      .sort((a, b) => compare(a.id, b.id));
    return {
      irVersion: 1,
      repo: { owner, name, commit: input.repo.commit },
      files: entries,
      symbols,
      calls: [...calls.values()].sort((a, b) => compare(edgeKey(a), edgeKey(b))),
      entryPoints,
    };
  } finally {
    for (const t of trees) t.delete();
  }
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function parseWithTimeout(
  parsers: Parsers,
  language: Parameters<Parsers["parserFor"]>[0],
  text: string,
  timeoutMs = DEFAULT_PARSE_TIMEOUT_MS,
): Tree | null {
  const parser = parsers.parserFor(language);
  const started = performance.now();
  const tree = parser.parse(text, null, {
    // Returning true cancels the parse (the typings say void; the runtime reads the result).
    progressCallback: (() => performance.now() - started > timeoutMs) as () => void,
  });
  if (!tree) parser.reset();
  return tree;
}

/** Lines as tree-sitter counts rows: split on "\n"; a final newline starts no new line. */
function splitLines(text: string): string[] {
  const lines = text.split("\n").map((l) => (l.endsWith("\r") ? l.slice(0, -1) : l));
  if (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
  return lines;
}

/** Each non-blank line goes to the latest-starting symbol whose range holds it. */
function assignLines(
  file: SourceFile,
  lines: readonly string[],
  isOwnerLine: (path: string, line: number) => boolean,
): void {
  const owner: (Sym | undefined)[] = [];
  const byStart = [...file.symbols].sort(
    (a, b) => a.start.row - b.start.row || a.start.column - b.start.column,
  );
  for (const sym of byStart) {
    for (let line = sym.startLine; line <= sym.endLine; line++) owner[line] = sym;
  }
  lines.forEach((text, i) => {
    const line = i + 1;
    const sym = owner[line];
    if (!sym || !/\S/.test(text)) return;
    sym.lines += 1;
    if (isOwnerLine(file.path, line)) sym.ownerLines += 1;
  });
}

function applyTemplate(
  sources: ReadonlyMap<string, SourceFile>,
  template: AnalyzeInput["template"],
): void {
  if (!template) return;
  const missing: string[] = [];
  for (const path of template.paths) {
    // A path ending in "/" is a folder: every analyzed file under it.
    const files = path.endsWith("/")
      ? [...sources].filter(([p]) => p.startsWith(path)).map(([, f]) => f)
      : [sources.get(path)].filter((f) => f !== undefined);
    if (files.length === 0) missing.push(path);
    for (const file of files) file.symbols.forEach((s) => (s.template = true));
  }
  for (const ref of template.symbols) {
    const [path = "", qualname = ""] = ref.split("::");
    const sym = sources.get(path)?.symbols.find((s) => s.qualname === qualname);
    if (!sym) missing.push(ref);
    else markTemplate(sym);
  }
  if (missing.length > 0) {
    throw new Error(`template entries match nothing in the analyzed repo: ${missing.join(", ")}`);
  }
}

/** A listed symbol and its anonymous descendants, down to the next named symbol (D19). */
function markTemplate(sym: Sym): void {
  sym.template = true;
  for (const child of sym.children) if (child.base === null) markTemplate(child);
}

function toCodeSymbol(s: Sym): CodeSymbol {
  return {
    id: s.id,
    kind: s.kind,
    parent: s.parent?.id ?? null,
    lines: { start: s.startLine, end: s.endLine },
    metrics: { lines: s.lines, branches: s.branches, loops: s.loops, maxNesting: s.maxNesting },
    calls: { external: s.external, unresolvable: s.unresolvable },
    fingerprint: s.fingerprint,
    authorship: { ownerLines: s.ownerLines, template: s.template },
  };
}
