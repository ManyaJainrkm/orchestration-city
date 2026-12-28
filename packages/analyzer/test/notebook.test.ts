import { describe, expect, it } from "vitest";
import { notebookCode } from "../src/notebook.ts";

const cell = (type: string, source: string[]) => ({
  cell_type: type,
  metadata: {},
  ...(type === "code" ? { outputs: [{ data: { "text/plain": ["not = code"] } }] } : {}),
  source,
});
const file = (cells: unknown[]) => JSON.stringify({ cells, nbformat: 4 }, null, 1);

describe("notebookCode", () => {
  it("keeps each line of code on its own line of the file, and nothing else", () => {
    const json = file([
      cell("markdown", ["# def heading():\n"]),
      cell("code", ["%matplotlib inline\n", "!pip install x\n", "def f(a):\n", '  return "\\n"']),
      cell("code", ["f(1)"]),
    ]);
    const code = notebookCode(json) ?? "";
    expect(code.split("\n")).toHaveLength(json.split("\n").length);
    const lines = code.split("\n").flatMap((text, i) => (text ? [{ text, i }] : []));
    expect(lines.map((l) => l.text)).toEqual(["def f(a):", '  return "\\n"', "f(1)"]);
    expect(json.split("\n")[lines[0]?.i ?? 0]).toContain("def f(a):");
  });

  it("gives up on a notebook written on one line, or with no code", () => {
    expect(notebookCode(JSON.stringify({ cells: [cell("code", ["f(1)"])] }))).toBeNull();
    expect(notebookCode(file([cell("markdown", ["words"])]))).toBeNull();
  });
});
