import { describe, expect, it } from "vitest";
import { CodebaseIR, SymbolId, splitSymbolId, type CodeSymbol } from "../src/ir.ts";

const P = "manyajainrkm/demo/app.py::";

function symbol(qualname: string, over: Partial<CodeSymbol> = {}): CodeSymbol {
  return {
    id: P + qualname,
    kind: "function",
    parent: P + "<module>",
    lines: { start: 1, end: 2 },
    metrics: { lines: 2, branches: 0, loops: 0, maxNesting: 0 },
    calls: { external: 0, unresolvable: 0 },
    fingerprint: null,
    authorship: { ownerLines: 2, template: false },
    ...over,
  };
}

/** app.py: 6 non-blank lines. Module (2 lines) with main (2) calling helper (2). */
function validIR() {
  const helper = symbol("helper", { fingerprint: "0123456789abcdef" });
  const main = symbol("main", { calls: { external: 1, unresolvable: 0 } });
  const mainToHelper = {
    kind: "resolved",
    from: P + "main",
    to: P + "helper",
    via: "call",
    count: 2,
  };
  const entry = { symbol: P + "<module>", kind: "script", rule: "py-main-guard" };
  const ir = {
    irVersion: 1,
    repo: { owner: "manyajainrkm", name: "demo", commit: "a".repeat(40) },
    files: [
      { path: "README.md", status: "skipped", reason: "unsupported-language" },
      { path: "app.py", status: "analyzed", language: "python", lines: 6 },
      { path: "broken.py", status: "failed", language: "python", reason: "syntax-error" },
    ],
    symbols: [
      symbol("<module>", { kind: "module", parent: null, lines: { start: 1, end: 9 } }),
      helper,
      main,
    ],
    calls: [
      { kind: "resolved", from: P + "<module>", to: P + "main", via: "call", count: 1 },
      mainToHelper,
    ],
    entryPoints: [entry],
  };
  return { ir, helper, main, mainToHelper, entry };
}

function problems(ir: unknown): string[] {
  const r = CodebaseIR.safeParse(ir);
  return r.success ? [] : r.error.issues.map((i) => i.message);
}

describe("CodebaseIR", () => {
  it("accepts a consistent IR", () => {
    expect(problems(validIR().ir)).toEqual([]);
  });

  it("rejects any field it does not define, so no source text can ride along", () => {
    const a = validIR();
    Object.assign(a.helper, { source: "def helper(): ..." });
    expect(problems(a.ir)).not.toEqual([]);
    const b = validIR();
    Object.assign(b.ir.repo, { readme: "print(1)" });
    expect(problems(b.ir)).not.toEqual([]);
  });

  it("requires every array sorted and free of duplicates", () => {
    const a = validIR();
    a.ir.symbols.reverse();
    expect(problems(a.ir)).toContain("not sorted");
    const b = validIR();
    b.ir.entryPoints.push(b.entry);
    expect(problems(b.ir)).toContain("duplicate");
  });

  it("rejects edges and entry points that name unknown symbols", () => {
    const { ir, mainToHelper } = validIR();
    mainToHelper.to = P + "nope";
    expect(problems(ir)).toContain(`unknown symbol ${P}nope`);
  });

  it("requires inferred candidates sorted and unique", () => {
    const { ir } = validIR();
    ir.calls.push({
      kind: "inferred",
      from: P + "main",
      candidates: [P + "main", P + "helper"],
      via: "call",
      count: 1,
    } as never);
    expect(problems(ir)).toContain("not sorted");
  });

  it("requires symbol lines to add up to the file's non-blank lines", () => {
    const { ir } = validIR();
    ir.files[1] = { path: "app.py", status: "analyzed", language: "python", lines: 7 };
    expect(problems(ir)).toContain("symbol lines in app.py do not add up to the file's lines");
  });

  it("requires a module symbol for every analyzed file and none for failed ones", () => {
    const a = validIR();
    a.ir.symbols.splice(0, 1);
    expect(problems(a.ir)).toContain("app.py has no module symbol");
    const b = validIR();
    b.ir.symbols.push(symbol("x", { id: "manyajainrkm/demo/broken.py::x" }));
    expect(problems(b.ir)).toContain("broken.py is not an analyzed file");
  });

  it("checks parents, kinds, owner lines and rule kinds", () => {
    const { ir, helper, main, entry } = validIR();
    helper.parent = P + "Ghost";
    main.authorship.ownerLines = 3;
    entry.kind = "test";
    expect(problems(ir)).toEqual(
      expect.arrayContaining([
        "unknown parent",
        "ownerLines exceeds lines",
        "kind does not match its rule",
      ]),
    );
  });
});

describe("SymbolId", () => {
  const ok = (id: string) => SymbolId.safeParse(id).success;

  it("accepts the D18 shapes", () => {
    expect(ok("f1-t/agentic-ai/agents/router.py::Router/pick_persona")).toBe(true);
    expect(ok("o/r/src/app.tsx::App/<anon:2>")).toBe(true);
    expect(ok("o/r/a.py::outer/inner#2")).toBe(true);
    expect(ok("o/r/src/server.ts::ChatAgent/onChatMessage/result.tools.getWeather.execute")).toBe(
      true,
    );
    expect(ok("o/r/src/a.ts::Store/#flush")).toBe(true);
    expect(ok("o/r/My Folder/a.ts::<module>")).toBe(true);
  });

  it("rejects upper-case owners, line numbers, spaces and code in the qualname", () => {
    expect(ok("ManyaJainrkm/demo/a.py::f")).toBe(false);
    expect(ok("o/r/a.py::f:12")).toBe(false);
    expect(ok("o/r/a.py::f@L12")).toBe(false);
    expect(ok("o/r/a.py::print(1)")).toBe(false);
    expect(ok("o/r/a.py::f g")).toBe(false);
    expect(ok("o/r/a.py::f#1")).toBe(false);
    expect(ok("o/r/a.py::f::g")).toBe(false);
  });

  it("splits into owner, repo, path and qualname", () => {
    expect(splitSymbolId("o/r/src/a b/c.ts::A/b")).toEqual({
      owner: "o",
      repo: "r",
      path: "src/a b/c.ts",
      qualname: "A/b",
    });
  });
});
