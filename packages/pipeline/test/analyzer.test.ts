/** Analyzer behaviour the fixtures do not cover. */
import { beforeAll, describe, expect, it } from "vitest";
import { analyzeRepo, needsContent, type Parsers } from "@orchestration-city/analyzer";
import { loadPinnedParsers } from "../src/grammars.ts";

let parsers: Parsers;
beforeAll(async () => {
  parsers = await loadPinnedParsers();
});

function run(
  files: Record<string, string>,
  extra: {
    template?: { paths: string[]; symbols: string[] };
    sourceFolders?: string[];
    parseTimeoutMs?: number;
  } = {},
) {
  return analyzeRepo({
    repo: { owner: "Some-Owner", name: "Some.Repo", commit: "f".repeat(40) },
    files: Object.entries(files).map(([path, text]) => {
      const bytes = new TextEncoder().encode(text);
      return { path, size: bytes.length, bytes };
    }),
    parsers,
    isOwnerLine: () => true,
    ...extra,
  });
}

describe("analyzeRepo", () => {
  it("lower-cases owner and repo in every ID", () => {
    const ir = run({ "A.py": "def f():\n    return 1\n" });
    expect(ir.repo).toMatchObject({ owner: "some-owner", name: "some.repo" });
    expect(ir.symbols.map((s) => s.id)).toEqual([
      "some-owner/some.repo/A.py::<module>",
      "some-owner/some.repo/A.py::f",
    ]);
  });

  it("names nested object-literal functions by their key path (D21)", () => {
    const ir = run({
      "server.ts": [
        "export class ChatAgent {",
        "  async onChatMessage() {",
        "    const result = streamText({",
        "      tools: { getWeather: tool({ execute: async () => 1 }) },",
        "    });",
        "    return result;",
        "  }",
        "}",
        "",
      ].join("\n"),
    });
    expect(ir.symbols.map((s) => s.id.split("::")[1])).toContain(
      "ChatAgent/onChatMessage/result.tools.getWeather.execute",
    );
  });

  it("marks every file under a template folder, and only those (D19)", () => {
    const ir = run(
      {
        "ui/button.py": "def button():\n    return 1\n",
        "ui/deep/card.py": "def card():\n    return 2\n",
        "uix.py": "def mine():\n    return 3\n",
      },
      { template: { paths: ["ui/"], symbols: [] } },
    );
    const flagged = ir.symbols
      .filter((s) => s.authorship.template)
      .map((s) => s.id.split("/").slice(2).join("/"));
    expect(flagged).toEqual([
      "ui/button.py::<module>",
      "ui/button.py::button",
      "ui/deep/card.py::<module>",
      "ui/deep/card.py::card",
    ]);
    expect(() => run({ "a.py": "x = 1\n" }, { template: { paths: ["ui/"], symbols: [] } })).toThrow(
      "ui/",
    );
  });

  it("fails the run when a template entry matches nothing (D19)", () => {
    expect(() =>
      run(
        { "a.py": "def f():\n    return 1\n" },
        { template: { paths: [], symbols: ["a.py::g"] } },
      ),
    ).toThrow("a.py::g");
  });

  it("records a parse that runs past the time limit as failed, not the run", () => {
    const big = Array.from({ length: 5000 }, (_, i) => `def f${i}(x):\n    return x + ${i}\n`).join(
      "",
    );
    const ir = run({ "big.py": big, "ok.py": "x = 1\n" }, { parseTimeoutMs: 0 });
    expect(ir.files.find((f) => f.path === "big.py")).toEqual({
      path: "big.py",
      status: "failed",
      language: "python",
      reason: "timeout",
    });
  });
});

describe("imports with a query or hash", () => {
  const rain = "export function startRain() {\n  return 1;\n}\n";

  function edgesTo(ir: ReturnType<typeof run>, target: string) {
    return ir.calls.filter((e) => e.kind === "resolved" && e.to.endsWith(target));
  }

  it("resolves a cache-busting query to the file it names", () => {
    const ir = run({
      "app.mjs": [
        "import { startRain } from './rain.mjs?v=weather';",
        "import { other } from './other.mjs#frag';",
        "export function setRain() {",
        "  return startRain() + other();",
        "}",
        "",
      ].join("\n"),
      "rain.mjs": rain,
      "other.mjs": "export function other() {\n  return 2;\n}\n",
    });
    expect(edgesTo(ir, "rain.mjs::startRain")).toHaveLength(1);
    expect(edgesTo(ir, "other.mjs::other")).toHaveLength(1);
  });

  it("does not treat a build tool's text or URL import as code", () => {
    const ir = run({
      "app.mjs": [
        "import startRain from './rain.mjs?raw';",
        "export function show() {",
        "  return startRain();",
        "}",
        "",
      ].join("\n"),
      "rain.mjs": rain,
    });
    expect(edgesTo(ir, "rain.mjs::startRain")).toHaveLength(0);
  });
});

describe("source folders (D37)", () => {
  const files = {
    "dist/rain.mjs": "export function startRain() {\n  return 1;\n}\n",
    "server.py": "def serve():\n    return 1\n",
  };

  it("analyzes a named build folder as hand-written source", () => {
    const plain = run(files);
    expect(plain.files.find((f) => f.path === "dist/rain.mjs")).toMatchObject({
      status: "skipped",
      reason: "generated",
    });
    const ir = run(files, { sourceFolders: ["dist/"] });
    expect(ir.files.find((f) => f.path === "dist/rain.mjs")).toMatchObject({ status: "analyzed" });
    expect(ir.symbols.map((s) => s.id)).toContain("some-owner/some.repo/dist/rain.mjs::startRain");
  });

  it("fails the run when a named folder matches nothing", () => {
    expect(() => run(files, { sourceFolders: ["public/"] })).toThrow(
      "source folders match nothing in the analyzed repo: public/",
    );
  });
});

describe("needsContent", () => {
  it("asks for source files and entry-point configs only", () => {
    expect(needsContent("src/a.ts", 10)).toBe(true);
    expect(needsContent("package.json", 10)).toBe(true);
    expect(needsContent("wrangler.jsonc", 10)).toBe(true);
    expect(needsContent("README.md", 10)).toBe(false);
    expect(needsContent("node_modules/x/index.js", 10)).toBe(false);
    expect(needsContent("dist/app.mjs", 10)).toBe(false);
    expect(needsContent("dist/app.mjs", 10, { sourceFolders: ["dist/"] })).toBe(true);
  });
});
