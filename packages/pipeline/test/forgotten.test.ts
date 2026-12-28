import { describe, expect, it } from "vitest";
import {
  fetchForgotten,
  forgottenIn,
  type GitHub,
  lastTouched,
  MOST_FORGOTTEN,
  type OldRepo,
  QUIET_DAYS,
} from "../src/index.ts";

const NOW = new Date("2026-12-28T12:00:00Z");
const old = (name: string, change: Partial<OldRepo> = {}): OldRepo => ({
  owner: "ada",
  name,
  private: false,
  fork: false,
  archived: false,
  size: 12,
  description: null,
  language: "Java",
  createdAt: "2025-01-17T09:00:00Z",
  pushedAt: "2025-01-17T10:00:00Z",
  ...change,
});
const names = (repos: readonly OldRepo[], playing: string[] = []) =>
  forgottenIn(repos, playing, NOW).map((r) => r.name);

describe("which repos are forgotten", () => {
  it("keeps what has been quiet, the oldest first", () => {
    expect(
      names([
        old("second", { createdAt: "2025-03-01T00:00:00Z", pushedAt: "2025-03-02T00:00:00Z" }),
        old("first"),
        old("alive", { pushedAt: "2026-12-20T00:00:00Z" }),
      ]),
    ).toEqual(["first", "second"]);
  });

  it("does not call an old repo forgotten while somebody still works on it", () => {
    expect(names([old("kept-up", { createdAt: "2019-01-01T00:00:00Z", pushedAt: "2026-11-01T00:00:00Z" })])).toEqual([]); // prettier-ignore
  });

  it("goes by the day, on either side of the limit", () => {
    const ago = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString();
    expect(names([old("a", { pushedAt: ago(QUIET_DAYS + 1) })])).toEqual(["a"]);
    expect(names([old("a", { pushedAt: ago(QUIET_DAYS - 1) })])).toEqual([]);
  });

  it("takes a new copy for new, however old the original's last push is", () => {
    const copy = old("copy", {
      fork: true,
      createdAt: "2026-12-01T00:00:00Z",
      pushedAt: "2021-01-01T00:00:00Z",
    });
    expect(new Date(lastTouched(copy)).toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(names([copy])).toEqual([]);
  });

  it("keeps an archived repo even when it was archived yesterday", () => {
    expect(names([old("shelved", { archived: true, pushedAt: "2026-12-27T00:00:00Z" })])).toEqual([
      "shelved",
    ]);
  });

  it("never holds a private repo, an empty one, or one that has a concert hall", () => {
    const repos = [old("secret", { private: true }), old("empty", { size: 0 }), old("Hall")];
    expect(names(repos, ["ADA/hall"])).toEqual([]);
  });

  it("holds as many as there is room for, and cuts a description that is too long", () => {
    const many = Array.from({ length: 60 }, (_, i) => old(`r${String(i).padStart(2, "0")}`));
    expect(names(many)).toHaveLength(MOST_FORGOTTEN);
    const [one] = forgottenIn([old("a", { description: "x".repeat(900) })], [], NOW);
    expect(one?.description).toHaveLength(350);
    expect(forgottenIn([old("a", { description: "  " })], [], NOW)[0]?.description).toBeNull();
  });
});

describe("the owner's list", () => {
  it("is asked for once, and a repo that is not said to be public is left out", async () => {
    const asked: string[] = [];
    const row = (name: string, more: object) => ({
      name,
      fork: false,
      archived: false,
      size: 5,
      language: "Java",
      description: "An exercise",
      created_at: "2025-01-17T09:00:00Z",
      pushed_at: "2025-01-17T10:00:00Z",
      ...more,
    });
    const gh: GitHub = {
      get(url) {
        asked.push(url);
        const data = [row("open", { private: false }), row("unsaid", {})];
        return Promise.resolve({ data, next: null });
      },
    };
    const kept = await fetchForgotten(gh, "ada", [], NOW);
    expect(kept.map((r) => r.name)).toEqual(["open"]);
    expect(asked).toHaveLength(1);
  });
});
