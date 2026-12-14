import { describe, expect, it } from "vitest";
import {
  blameShare,
  detectTestFrameworks,
  extractInlineScripts,
  jsStats,
  parseNextLink,
  summarizeTree,
} from "../src/audit.ts";

describe("summarizeTree", () => {
  it("counts analyzable files by language, skips by reason, tests and workflows", () => {
    const s = summarizeTree([
      { path: "app/main.py", size: 100, type: "blob" },
      { path: "app/tests/test_main.py", size: 100, type: "blob" },
      { path: "web/src/App.tsx", size: 100, type: "blob" },
      { path: "web/src/App.test.tsx", size: 100, type: "blob" },
      { path: "web/node_modules/x/index.js", size: 100, type: "blob" },
      { path: "web/dist/bundle.js", size: 100, type: "blob" },
      { path: "README.md", size: 100, type: "blob" },
      { path: "web/src", size: 0, type: "tree" },
      { path: ".github/workflows/tests.yml", size: 100, type: "blob" },
      { path: ".github/workflows/deploy.yaml", size: 100, type: "blob" },
      { path: ".github/dependabot.yml", size: 100, type: "blob" },
    ]);
    expect(s.totalFiles).toBe(10);
    expect(s.analyzable).toEqual({ python: 2, tsx: 2 });
    expect(s.analyzableTotal).toBe(4);
    expect(s.skipped).toEqual({ vendored: 1, generated: 1, "unsupported-language": 4 });
    expect(s.testFiles).toBe(2);
    expect(s.workflows).toEqual([".github/workflows/deploy.yaml", ".github/workflows/tests.yml"]);
  });
});

describe("detectTestFrameworks", () => {
  it("reads package.json dependencies and scripts", () => {
    const pkg = JSON.stringify({
      devDependencies: { vitest: "1", "@playwright/test": "1" },
      scripts: { test: "node --test" },
    });
    expect(detectTestFrameworks([{ path: "package.json", text: pkg }])).toEqual([
      "node:test",
      "playwright",
      "vitest",
    ]);
  });

  it("finds pytest in Python manifests and conftest files", () => {
    expect(
      detectTestFrameworks([{ path: "requirements-dev.txt", text: "requests==2\npytest>=8\n" }]),
    ).toEqual(["pytest"]);
    expect(detectTestFrameworks([{ path: "tests/conftest.py", text: "" }])).toEqual(["pytest"]);
  });

  it("ignores unreadable package.json and unrelated text", () => {
    expect(detectTestFrameworks([{ path: "package.json", text: "{not json" }])).toEqual([]);
    expect(
      detectTestFrameworks([{ path: "pyproject.toml", text: 'name = "pytest-free"\n' }]),
    ).toEqual([]);
  });
});

describe("parseNextLink", () => {
  it("returns the next page URL", () => {
    const h =
      '<https://api.github.com/x?page=2>; rel="next", <https://api.github.com/x?page=5>; rel="last"';
    expect(parseNextLink(h)).toBe("https://api.github.com/x?page=2");
  });
  it("returns null when there is no next page", () => {
    expect(parseNextLink('<https://api.github.com/x?page=1>; rel="prev"')).toBeNull();
    expect(parseNextLink(null)).toBeNull();
  });
});

describe("blameShare", () => {
  const porcelain = [
    "abc123 1 1 2",
    "author Someone",
    "author-mail <someone@example.test>",
    "filename a.py",
    "\tx = 1",
    "abc123 2 2",
    "author Someone",
    "author-mail <someone@example.test>",
    "filename a.py",
    "\t",
    "def456 3 3 1",
    "author Me",
    "author-mail <ME@example.test>",
    "filename a.py",
    "\ty = 2",
  ].join("\n");

  it("counts non-blank lines, matching emails case-insensitively", () => {
    expect(blameShare(porcelain, new Set(["me@example.test"]))).toEqual({ mine: 1, total: 2 });
  });
});

describe("setu JavaScript checks", () => {
  it("extracts inline scripts but not external ones", () => {
    const html =
      '<script src="lib.js"></script><script>\nfunction a() {}\n</script><SCRIPT type="module">const b = () => 1;</SCRIPT>';
    expect(extractInlineScripts(html)).toEqual(["\nfunction a() {}\n", "const b = () => 1;"]);
  });

  it("counts non-blank lines and approximate functions", () => {
    const js =
      "function a() {}\n\nconst b = () => 1;\nconst c = function () {};\nclass D { m() {} }\n";
    expect(jsStats(js)).toEqual({ lines: 4, functionsApprox: 3 });
  });
});
