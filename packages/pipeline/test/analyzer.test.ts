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
  extra: { template?: { paths: string[]; symbols: string[] }; parseTimeoutMs?: number } = {},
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

  it("fails the run when a template entry matches nothing (D19)", () => {
    expect(() =>
      run(
        { "a.py": "def f():\n    return 1\n" },
        { template: { paths: [], symbols: ["a.py::g"] } },
      ),
    ).toThrow("a.py::g");
  });

  it("records a parse that runs past the time limit as failed, not the run", () => {
    const big = Array.from(
      { length: 5000 },
      (_, i) => `def f${i}(x):\n    return x + ${i}\n`,
    ).join("");
    const ir = run({ "big.py": big, "ok.py": "x = 1\n" }, { parseTimeoutMs: 0 });
    expect(ir.files.find((f) => f.path === "big.py")).toEqual({
      path: "big.py",
      status: "failed",
      language: "python",
      reason: "timeout",
    });
  });
});

describe("needsContent", () => {
  it("asks for source files and entry-point configs only", () => {
    expect(needsContent("src/a.ts", 10)).toBe(true);
    expect(needsContent("package.json", 10)).toBe(true);
    expect(needsContent("wrangler.jsonc", 10)).toBe(true);
    expect(needsContent("README.md", 10)).toBe(false);
    expect(needsContent("node_modules/x/index.js", 10)).toBe(false);
  });
});
