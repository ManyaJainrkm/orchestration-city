import { describe, expect, it } from "vitest";
import { ownerLines } from "../src/blame.ts";

const A = "a".repeat(40);
const B = "b".repeat(40);

function entry(sha: string, orig: number, final: number, mail: string, text: string): string {
  return [
    `${sha} ${orig} ${final} 1`,
    "author Someone",
    `author-mail <${mail}>`,
    "summary x",
    `\t${text}`,
  ].join("\n");
}

describe("ownerLines", () => {
  it("returns the final line numbers blamed on the owner's emails", () => {
    const porcelain = [
      entry(A, 1, 1, "me@example.com", "def f():"),
      entry(B, 7, 2, "them@example.com", "    x = 1"),
      entry(A, 3, 3, "ME@Example.com", "    return x"),
    ].join("\n");
    expect([...ownerLines(porcelain, new Set(["me@example.com"]))]).toEqual([1, 3]);
  });

  it("finds nothing when the owner has no linked emails", () => {
    expect(ownerLines(entry(A, 1, 1, "me@example.com", "x"), new Set()).size).toBe(0);
  });
});
