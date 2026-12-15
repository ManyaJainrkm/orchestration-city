import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { ScoreContext } from "@orchestration-city/schema";
import { describe, expect, it } from "vitest";
import { canonicalJson } from "../src/canonical.ts";
import { compile } from "../src/compile.ts";
import { buildIR } from "./build-ir.ts";

const ROOT = fileURLToPath(new URL("../../..", import.meta.url));

/** A repo that uses every device: canon, trade, unison, ostinato, echo, accompaniment. */
const ir = buildIR({
  files: {
    "app.py": [
      { q: "main", lines: 3 },
      { q: "walk", lines: 9, branches: 2, loops: 1 },
      { q: "walk/<anon:1>", lines: 2, owner: 0 },
      { q: "ping", lines: 15, branches: 4, nesting: 2 },
      { q: "pong", lines: 6, loops: 2 },
      { q: "copy", lines: 8, fp: "cd" },
    ],
    "lib.py": [
      { q: "copy", lines: 8, fp: "cd" },
      { q: "theirs", lines: 30, owner: 0, branches: 7 },
      { q: "unused", lines: 5 },
    ],
  },
  calls: [
    ["app.py::main", "app.py::walk"],
    ["app.py::main", "app.py::ping"],
    ["app.py::main", ["app.py::copy", "lib.py::copy"]],
    ["app.py::walk", "app.py::walk"],
    ["app.py::ping", "app.py::pong"],
    ["app.py::pong", "app.py::ping"],
    ["app.py::pong", "lib.py::theirs"],
  ],
  entries: [["app.py::main", "py-main-function"]],
});
const context: ScoreContext = {
  key: { tonic: "E", mode: "minor" },
  bpm: 120,
  commitsInWindow: 20,
  ci: { state: "failing", consecutiveFailures: 2 },
};

describe("determinism", () => {
  it("gives byte-identical scores in two separate processes", () => {
    const dir = mkdtempSync(join(tmpdir(), "score-"));
    writeFileSync(join(dir, "ir.json"), JSON.stringify(ir));
    writeFileSync(join(dir, "context.json"), JSON.stringify(context));
    const run = (out: string) => {
      execFileSync(
        process.execPath,
        [
          "--import",
          "tsx",
          "scripts/compile.ts",
          "--in",
          join(dir, "ir.json"),
          "--context",
          join(dir, "context.json"),
          "--out",
          join(dir, out),
        ],
        { cwd: ROOT },
      );
      return readFileSync(join(dir, out));
    };
    const first = run("a.json");
    const second = run("b.json");
    expect(first.equals(second)).toBe(true);
    expect(first.toString("utf8")).toBe(canonicalJson(compile(ir, context)));
  });

  it("uses every device in its test repo, so the bytes cover all of them", () => {
    const score = compile(ir, context);
    const devices = new Set(score.phrases.flatMap((p) => p.devices));
    expect([...devices].sort()).toEqual(["canon", "ostinato", "trade", "unison"]);
    expect(new Set(score.phrases.map((p) => p.role))).toEqual(
      new Set(["melody", "echo", "accompaniment"]),
    );
  });
});
