import { describe, expect, it } from "vitest";
import { forkWork, type GitHub } from "../src/github.ts";

const sha = (c: string) => c.repeat(40);
const commit = (c: string, date: string, parents = 1) => ({
  sha: sha(c),
  commit: { author: { date } },
  parents: Array.from({ length: parents }, () => ({})),
});
const pull = (number: number, login: string, merged_at: string | null, ref: string) => ({
  number,
  title: `Fix ${String(number)}`,
  merged_at,
  user: { login },
  base: { ref },
});

/** GitHub's answers by path; anything not listed fails the test. */
function answers(by: Record<string, unknown>): GitHub & { asked: string[] } {
  const asked: string[] = [];
  return {
    asked,
    get: (url) => {
      const path = url.replace("https://api.github.com/repos/", "");
      asked.push(path);
      if (!(path in by)) throw new Error(`not expected: ${path}`);
      return Promise.resolve({ data: by[path], next: null });
    },
  };
}

describe("forkWork", () => {
  const fork = { owner: "me", name: "big" };
  const upstream = { owner: "org", name: "big" };
  const commits = (branch: string) => `me/big/commits?sha=${branch}&author=me&per_page=100`;

  it("finds the owner's commits on added branches and where their pull requests were merged", async () => {
    const gh = answers({
      "me/big/pulls?state=closed&per_page=100": [
        pull(1, "Me", "2026-12-22T21:09:49Z", "v3"),
        pull(2, "me", "2026-12-22T21:09:54Z", "v3"),
        pull(3, "me", null, "v3"), // closed, not merged
        pull(4, "someone", "2026-12-22T21:10:00Z", "v2"),
      ],
      "org/big/branches?per_page=100": [{ name: "main" }, { name: "v2" }, { name: "v3" }],
      "me/big/branches?per_page=100": [{ name: "main" }, { name: "v3" }, { name: "fix/a" }],
      [commits("v3")]: [
        commit("m", "2026-12-22T21:09:55Z", 2), // the merge itself
        commit("a", "2026-12-22T19:05:29Z"),
        commit("b", "2026-12-22T18:22:50Z"),
      ],
      [commits("fix%2Fa")]: [commit("a", "2026-12-22T19:05:29Z")],
    });
    expect(await forkWork(gh, fork, upstream, "me", "main")).toEqual({
      branchCommits: [
        { commit: sha("a"), at: "2026-12-22T19:05:29Z" },
        { commit: sha("b"), at: "2026-12-22T18:22:50Z" },
      ],
      pulls: [
        { number: 2, title: "Fix 2", mergedAt: "2026-12-22T21:09:54Z" },
        { number: 1, title: "Fix 1", mergedAt: "2026-12-22T21:09:49Z" },
      ],
    });
  });

  it("asks nothing more of a fork with no branches or pull requests of its own", async () => {
    const gh = answers({
      "me/big/pulls?state=closed&per_page=100": [],
      "org/big/branches?per_page=100": [{ name: "main" }],
      "me/big/branches?per_page=100": [{ name: "main" }],
    });
    expect(await forkWork(gh, fork, upstream, "me", "main")).toEqual({
      branchCommits: [],
      pulls: [],
    });
    expect(gh.asked).toHaveLength(3);
  });
});
