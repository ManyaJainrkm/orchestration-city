import { z } from "zod";

/**
 * The codebase IR: what the analyzer knows about one repo at one commit.
 * The score compiler reads only this.
 *
 * No source text, by construction: every string is a repo path, a stable ID, an enum
 * value or a hash. Objects are strict, so no extra field can carry code in. Arrays are
 * sorted and checked, so one commit always gives byte-identical JSON.
 */

// ---------------------------------------------------------------- shared pieces

export const Language = z.enum([
  "python",
  "javascript",
  "jsx",
  "typescript",
  "tsx",
  // Read by one shared table of rules (D49).
  "java",
  "kotlin",
  "csharp",
  "go",
  "rust",
  "c",
  "cpp",
  "ruby",
  "php",
]);
export type Language = z.infer<typeof Language>;

const Count = z.int().nonnegative();

/** A path relative to the repo root, "/"-separated. Never contains "::" (it splits IDs). */
const RepoPath = z.string().regex(/^(?!\/)(?!.*::)[^\n]+$/);

/**
 * One qualname segment: a name, an object key path ("tools.getWeather.execute"),
 * or "<anon:k>" for the k-th anonymous function in its scope; "#n" marks the n-th
 * definition of the same name in the same scope.
 */
const NAME = String.raw`#?[\p{L}_$][\p{L}\p{N}_$]*`;
const SEGMENT = String.raw`(?:${NAME}(?:\.${NAME})*|<anon:[1-9]\d*>)(?:#(?:[2-9]|[1-9]\d+))?`;
const QUALNAME = String.raw`(?:<module>|${SEGMENT}(?:/${SEGMENT})*)`;

/**
 * Stable symbol ID (D18): "owner/repo/path::qualname", for example
 * "f1-t/agentic-ai/agents/router.py::Router/pick_persona".
 * owner and repo are lower-cased; the path keeps its case; no line numbers.
 */
export const SymbolId = z
  .string()
  .regex(new RegExp(String.raw`^[a-z0-9_-]+/[a-z0-9_.-]+/(?!.*::.*::)[^\n]+::${QUALNAME}$`, "u"));
export type SymbolId = z.infer<typeof SymbolId>;

/** 1-based, inclusive. Used for permalinks only; never part of an ID. */
const LineRange = z
  .strictObject({ start: z.int().positive(), end: z.int().positive() })
  .refine((r) => r.start <= r.end, "start is after end");

// ---------------------------------------------------------------- files

/** Why a file was not parsed. Decided from its path or first lines, before parsing. */
export const SkipReason = z.enum([
  "vendored",
  "generated",
  "minified",
  "too-large",
  "declarations",
  "unsupported-language",
  "not-read", // left out of a visitor's download, or the download failed (D48)
]);
export type SkipReason = z.infer<typeof SkipReason>;

/** Why a file the analyzer tried to parse gave no symbols. It never fails the run. */
export const FailReason = z.enum([
  "syntax-error", // the parse tree holds an ERROR or MISSING node
  "timeout", // parsing took longer than the per-file limit
  "not-utf8", // the bytes are not UTF-8 text
  "too-deep", // nested so deeply that reading it runs out of stack, as machine-made data can be
]);
export type FailReason = z.infer<typeof FailReason>;

export const FileEntry = z.discriminatedUnion("status", [
  /** lines: non-blank lines in the file. */
  z.strictObject({
    path: RepoPath,
    status: z.literal("analyzed"),
    language: Language,
    lines: Count,
  }),
  z.strictObject({
    path: RepoPath,
    status: z.literal("failed"),
    language: Language,
    reason: FailReason,
  }),
  z.strictObject({ path: RepoPath, status: z.literal("skipped"), reason: SkipReason }),
]);
export type FileEntry = z.infer<typeof FileEntry>;

// ---------------------------------------------------------------- symbols

/** "module" is a file's top-level code; "method" is a function defined directly in a class. */
export const SymbolKind = z.enum(["module", "class", "function", "method"]);

/**
 * Raw structure counts. The compiler turns these into music; nothing here is a score.
 * Every non-blank line of a file belongs to exactly one symbol: the innermost one around it.
 */
const Metrics = z.strictObject({
  /** Non-blank lines of this symbol, not counting symbols nested inside it. */
  lines: Count,
  /** Decision points: if, elif / else if, case arms, ternaries, catch / except. */
  branches: Count,
  /** for, while, do...while, and each "for" of a comprehension. */
  loops: Count,
  /** Deepest nesting of branches and loops. 0 means straight-line code. */
  maxNesting: Count,
});

/** Calls that are not edges, counted so the IR records what it could not follow. */
const OtherCalls = z.strictObject({
  /** Into code outside the repo: libraries, built-ins, the runtime. */
  external: Count,
  /** Targets no static reading can see: getattr(...)(), obj[key](), eval, computed imports. */
  unresolvable: Count,
});

const Authorship = z.strictObject({
  /** Of metrics.lines, how many git blame credits to the owner. Share = ownerLines / lines. */
  ownerLines: Count,
  /** Listed as starter-template code in the repo config (D19): accompaniment, never evidence. */
  template: z.boolean(),
});

export const CodeSymbol = z.strictObject({
  id: SymbolId,
  kind: SymbolKind,
  /** The symbol this one is nested in. null only for a module. */
  parent: SymbolId.nullable(),
  lines: LineRange,
  metrics: Metrics,
  calls: OtherCalls,
  /**
   * Hash of the function's syntax shape with names and literals removed; equal hashes mean
   * duplicated code. null for modules, classes and functions too small to mean anything.
   */
  fingerprint: z
    .string()
    .regex(/^[0-9a-f]{16}$/)
    .nullable(),
  authorship: Authorship,
});
export type CodeSymbol = z.infer<typeof CodeSymbol>;

// ---------------------------------------------------------------- call edges

/** How the caller reaches the target. */
const Via = z.enum([
  "call", // f(), obj.m(), new C()
  "callback", // f passed as a value: arr.map(f), app.get("/", f), setTimeout(f)
  "decorator", // @f on a definition: called once, when the definition runs
]);

/** count: call sites in `from` that reach this same target the same way. */
export const CallEdge = z.discriminatedUnion("kind", [
  /** Target known: lexical scope, same module, self / this in its own class, in-repo import. */
  z.strictObject({
    kind: z.literal("resolved"),
    from: SymbolId,
    to: SymbolId,
    via: Via,
    count: z.int().positive(),
  }),
  /** Target guessed by name, for example obj.save() matched to every in-repo method "save". */
  z.strictObject({
    kind: z.literal("inferred"),
    from: SymbolId,
    candidates: z.array(SymbolId).min(1),
    via: Via,
    count: z.int().positive(),
  }),
]);
export type CallEdge = z.infer<typeof CallEdge>;

// ---------------------------------------------------------------- entry points

/** Every rule the analyzer knows, with the kind of entry point it finds. */
export const ENTRY_RULES = {
  "py-main-guard": "script", // module with `if __name__ == "__main__":`
  "py-main-function": "script", // top-level function named main
  "py-route-decorator": "route", // @app.get / @app.route / @router.post ... (Flask, FastAPI)
  "py-cli-decorator": "cli-command", // @click.command, @app.command (Typer)
  "py-test-function": "test", // test_* function in a test file (pytest)
  "py-test-method": "test", // test* method of a TestCase subclass (unittest)
  "js-package-bin": "package-entry", // module named in package.json "bin"
  "js-package-main": "package-entry", // module named in package.json "main"
  "js-file-route": "route", // createFileRoute(...) in a routes file
  "js-handler-registration": "route", // app.get("/path", handler) and similar
  "js-exported-component": "ui-component", // exported PascalCase function that returns JSX
  "js-worker-fetch": "worker-handler", // export default { fetch }
  "js-durable-object": "durable-object", // exported class bound in the wrangler config
  "js-test-block": "test", // callback of it(...) / test(...)
  // For the languages read by the shared table (D49).
  "main-function": "script", // main in Java, Kotlin, C#, Go, Rust, C and C++; Arduino's setup, loop
  "index-script": "script", // PHP's index.php, and Ruby files in bin/ or exe/
  "game-message": "script", // Start, Update and the like of a Unity MonoBehaviour
  "route-annotation": "route", // @GetMapping, [HttpGet], #[get("/")]
  "route-handler": "route", // HandleFunc("/path", f) in Go, get "/path" do ... in Ruby
  "controller-action": "route", // methods of Rails and Laravel controllers
  "app-screen": "ui-component", // onCreate and the like of an Android screen, @Composable
  "test-annotation": "test", // @Test, [Fact], #[test]
  "test-function": "test", // TestX in Go; test* in PHP and Ruby test files, it "..." do
} as const;

export const EntryRule = z.enum(Object.keys(ENTRY_RULES) as [keyof typeof ENTRY_RULES]);
export const EntryKind = z.enum([
  "script",
  "route",
  "cli-command",
  "test",
  "package-entry",
  "ui-component",
  "worker-handler",
  "durable-object",
]);
export type EntryKind = z.infer<typeof EntryKind>;

/** One symbol can match several rules; each match is its own entry. */
export const EntryPoint = z
  .strictObject({ symbol: SymbolId, kind: EntryKind, rule: EntryRule })
  .refine((e) => ENTRY_RULES[e.rule] === e.kind, "kind does not match its rule");
export type EntryPoint = z.infer<typeof EntryPoint>;

// ---------------------------------------------------------------- the whole IR

export const CodebaseIR = z
  .strictObject({
    irVersion: z.literal(1),
    repo: z.strictObject({
      owner: z.string().regex(/^[a-z0-9_-]+$/),
      name: z.string().regex(/^[a-z0-9_.-]+$/),
      /** The exact commit that was analyzed and blamed. */
      commit: z.string().regex(/^[0-9a-f]{40}$/),
    }),
    // Each array is sorted by plain string order (JS "<") and has no duplicates.
    files: z.array(FileEntry), // by path
    symbols: z.array(CodeSymbol), // by id
    calls: z.array(CallEdge), // by edgeKey
    entryPoints: z.array(EntryPoint), // by symbol, then rule
  })
  .superRefine((ir, ctx) => {
    for (const problem of consistencyProblems(ir)) ctx.addIssue({ code: "custom", ...problem });
  });
export type CodebaseIR = z.infer<typeof CodebaseIR>;

// ---------------------------------------------------------------- consistency

/** Splits a stable ID into its path and qualname. */
export function splitSymbolId(id: string): {
  owner: string;
  repo: string;
  path: string;
  qualname: string;
} {
  const [owner = "", repo = "", ...rest] = id.split("/");
  const [path = "", qualname = ""] = rest.join("/").split("::");
  return { owner, repo, path, qualname };
}

/** The key edges are sorted and deduplicated by. */
export function edgeKey(e: CallEdge): string {
  const target = e.kind === "resolved" ? e.to : e.candidates.join("\n");
  return [e.from, e.kind, target, e.via].join("\n");
}

interface Problem {
  message: string;
  path: (string | number)[];
}

/** Checks the cross-references a field-by-field schema cannot. Empty means consistent. */
function consistencyProblems(ir: z.infer<typeof CodebaseIR>): Problem[] {
  const problems: Problem[] = [];
  const bad = (message: string, ...path: (string | number)[]) => problems.push({ message, path });

  sortedUnique(ir.files, (f) => f.path, "files", bad);
  sortedUnique(ir.symbols, (s) => s.id, "symbols", bad);
  sortedUnique(ir.calls, edgeKey, "calls", bad);
  sortedUnique(ir.entryPoints, (e) => `${e.symbol}\n${e.rule}`, "entryPoints", bad);

  const analyzed = new Map<string, { lines: number }>();
  for (const f of ir.files) if (f.status === "analyzed") analyzed.set(f.path, f);
  const ids = new Set(ir.symbols.map((s) => s.id));
  const prefix = `${ir.repo.owner}/${ir.repo.name}/`;
  const linesPerFile = new Map<string, number>();

  ir.symbols.forEach((s, i) => {
    const { path, qualname } = splitSymbolId(s.id);
    if (!s.id.startsWith(prefix)) bad(`id is not in ${prefix}`, "symbols", i, "id");
    if (!analyzed.has(path)) bad(`${path} is not an analyzed file`, "symbols", i, "id");
    if ((s.kind === "module") !== (qualname === "<module>")) {
      bad("only a module has the qualname <module>", "symbols", i, "kind");
    }
    if ((s.kind === "module") !== (s.parent === null)) {
      bad("only a module has no parent", "symbols", i, "parent");
    }
    if (s.parent !== null && !ids.has(s.parent)) bad("unknown parent", "symbols", i, "parent");
    if (s.authorship.ownerLines > s.metrics.lines) {
      bad("ownerLines exceeds lines", "symbols", i, "authorship");
    }
    linesPerFile.set(path, (linesPerFile.get(path) ?? 0) + s.metrics.lines);
  });

  for (const [path, file] of analyzed) {
    if (!ids.has(`${prefix}${path}::<module>`)) bad(`${path} has no module symbol`, "files");
    if ((linesPerFile.get(path) ?? 0) !== file.lines) {
      bad(`symbol lines in ${path} do not add up to the file's lines`, "files");
    }
  }

  ir.calls.forEach((e, i) => {
    const targets = e.kind === "resolved" ? [e.to] : e.candidates;
    for (const id of [e.from, ...targets]) {
      if (!ids.has(id)) bad(`unknown symbol ${id}`, "calls", i);
    }
    if (e.kind === "inferred") {
      sortedUnique(e.candidates, (c) => c, `calls[${i}].candidates`, bad);
    }
  });

  ir.entryPoints.forEach((e, i) => {
    if (!ids.has(e.symbol)) bad(`unknown symbol ${e.symbol}`, "entryPoints", i);
  });

  return problems;
}

function sortedUnique<T>(
  items: readonly T[],
  key: (item: T) => string,
  name: string,
  bad: (message: string, ...path: (string | number)[]) => void,
): void {
  for (let i = 1; i < items.length; i++) {
    const prev = key(items[i - 1] as T);
    const cur = key(items[i] as T);
    if (prev >= cur) bad(prev === cur ? "duplicate" : "not sorted", name, i);
  }
}
