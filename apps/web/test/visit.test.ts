import { readFileSync } from "node:fs";
import { loadPinnedParsers, GRAMMAR_FILES } from "@orchestration-city/pipeline";
import { describe, expect, it } from "vitest";
import config from "../../../config/city.config.json" with { type: "json" };
import { parseRoute } from "../src/lib.ts";
import { buildCity, NothingToShow, type Step } from "../src/visit/build.ts";
import { download } from "../src/visit/download.ts";
import { Github, GithubError, type Listed } from "../src/visit/github.ts";
import { readRepo } from "../src/visit/reader.ts";
import {
  chance,
  chooseHalls,
  filesToRead,
  loginFrom,
  MOST_BYTES,
  MOST_FILES,
  MOST_PAGES,
  STALE_AFTER_DAYS,
  USUAL_HALLS,
  WINDOW_DAYS,
} from "../src/visit/rules.ts";
import { built, drawSkyline, SKYLINE } from "../src/visit/skyline.ts";
import { OWN, waysOf, waysTo } from "../src/ways.ts";

const NOW = new Date("2026-12-23T12:00:00Z");
const COMMIT = "a".repeat(40);

interface Run {
  id: number;
  at: string;
  ok: boolean;
  branch?: string;
  by?: string;
}

/** A GitHub account made up for the tests, answering as the real one does. */
interface Account {
  repos: Record<
    string,
    {
      files?: Record<string, string>;
      language?: string | null;
      fork?: boolean;
      stars?: number;
      pushed?: string;
      archived?: boolean;
      by?: string;
      size?: number;
      /** Whose repo it is, when not Ada's, and how many commits of Ada's it has. */
      owner?: string;
      hers?: number;
      /** When it was opened on GitHub. */
      opened?: string;
      runs?: Run[];
    }
  >;
  /** Whether GitHub's search is too busy to answer. */
  busy?: boolean;
  /** Requests GitHub still answers. */
  left?: number;
}

function github({ repos, left = 60, busy = false }: Account) {
  const asked: string[] = [];
  let remaining = left;
  const entries = Object.entries(repos);
  const listing = (own: boolean) =>
    entries
      .filter(([, r]) => (r.owner === undefined) === own)
      .map(([name, r]) => ({
        owner: { login: r.owner ?? "Ada" },
        name,
        fork: r.fork ?? false,
        archived: r.archived ?? false,
        size: r.size ?? 10,
        stargazers_count: r.stars ?? 0,
        description: `About ${name}`,
        language: r.language === undefined ? "Python" : r.language,
        default_branch: "main",
        homepage: "",
        created_at: r.opened ?? "2026-12-01T00:00:00Z",
        pushed_at: r.pushed ?? "2026-12-20T00:00:00Z",
      }));
  const answer = (path: string): [status: number, body: unknown] => {
    if (/^\/users\/ada\/repos/.test(path)) return [200, listing(true)];
    if (path.startsWith("/search/") && busy) return [403, {}];
    if (path.startsWith("/search/commits"))
      return [
        200,
        {
          items: entries.flatMap(([name, r]) =>
            Array.from({ length: r.hers ?? 0 }, () => ({
              repository: { full_name: `${r.owner ?? ""}/${name}`, fork: r.fork ?? false },
              commit: { author: { date: "2026-12-10T00:00:00Z" } },
            })),
          ),
        },
      ];
    if (path.startsWith("/search/repositories"))
      return [
        200,
        { items: listing(false).filter((r) => path.includes(`repo:${r.owner.login}/${r.name}`)) },
      ];
    const [, , , name = "", what = ""] = path.split(/[/?]/);
    const repo = repos[name];
    if (!repo) return [404, {}];
    if (what === "commits")
      return repo.files
        ? [
            200,
            [
              {
                sha: COMMIT,
                commit: { committer: { date: "2026-12-20T00:00:00Z" } },
                author: { login: repo.by ?? "ada", type: "User" },
              },
            ],
          ]
        : [409, {}];
    if (what === "git")
      return [
        200,
        {
          truncated: false,
          tree: Object.entries(repo.files ?? {}).map(([p, text]) => ({
            path: p,
            type: "blob",
            size: text.length,
          })),
        },
      ];
    const ask = new URLSearchParams(path.split("?")[1]);
    const runs = (repo.runs ?? []).filter((r) =>
      ask.has("actor")
        ? !r.ok && (r.by ?? "Ada").toLowerCase() === ask.get("actor")?.toLowerCase()
        : (r.branch ?? "main") === ask.get("branch"),
    );
    return [
      200,
      {
        workflow_runs: runs.map((r) => ({
          id: r.id,
          path: ".github/workflows/test.yml",
          head_branch: r.branch ?? "main",
          head_sha: COMMIT,
          event: "push",
          status: "completed",
          conclusion: r.ok ? "success" : "failure",
          created_at: r.at,
          html_url: "https://example.test",
          actor: { login: r.by ?? "Ada", avatar_url: "https://example.test/face.png" },
          head_repository: { full_name: `${repo.owner ?? "Ada"}/${name}` },
        })),
      },
    ];
  };
  const fetched = ((input: string) => {
    const url = String(input);
    const raw = /^https:\/\/raw\.githubusercontent\.com\/[^/]+\/([^/]+)\/[0-9a-f]{40}\/(.*)$/.exec(
      url,
    );
    if (raw) {
      const text = repos[raw[1] ?? ""]?.files?.[decodeURIComponent(raw[2] ?? "")];
      return Promise.resolve(new Response(text ?? "", { status: text === undefined ? 404 : 200 }));
    }
    const path = url.replace("https://api.github.com", "");
    const search = path.startsWith("/search/");
    if (!search) asked.push(path);
    const headers = {
      "x-ratelimit-limit": search ? "10" : "60",
      "x-ratelimit-remaining": search ? "0" : String(Math.max(0, --remaining)),
      "x-ratelimit-reset": "1798030800",
      "x-ratelimit-resource": search ? "search" : "core",
    };
    if (!search && remaining < 0)
      return Promise.resolve(new Response("{}", { status: 403, headers }));
    const [status, body] = answer(path);
    return Promise.resolve(new Response(JSON.stringify(body), { status, headers }));
  }) as typeof fetch;
  return { fetched, asked };
}

const parsers = loadPinnedParsers();

async function city(account: Account, picked: string[] = []) {
  const { fetched, asked } = github(account);
  const steps: (readonly Step[])[] = [];
  const get = (urls: readonly string[]) =>
    download(urls, { fetch: fetched, wait: () => Promise.resolve() });
  const result = await buildCity("ada", picked, {
    gh: new Github({ fetch: fetched }),
    read: (ask, onProgress) => readRepo(ask, { parsers: () => parsers, download: get, onProgress }),
    download: get,
    now: () => NOW,
    onSteps: (s) => steps.push(s),
  });
  return { ...result, asked, steps };
}

const SCRIPT = "def play():\n    return tune()\n\ndef tune():\n    return 1\n\nplay()\n";

describe("a username typed by a visitor", () => {
  it("is read from a name, a handle or a profile address", () => {
    for (const typed of [
      "octocat",
      " @octocat ",
      "github.com/octocat",
      "https://github.com/octocat/x",
    ])
      expect(loginFrom(typed)).toBe("octocat");
    for (const typed of ["", "two words", "../../etc", "<script>", "a".repeat(60)])
      expect(loginFrom(typed)).toBeNull();
  });
});

describe("the address of a visitor's city", () => {
  it("leads to every page and back", () => {
    const visit = { login: "ada", picked: ["one", "t.w-o"] };
    const ways = waysTo(visit);
    expect(parseRoute(ways.plaza)).toEqual({ visit, view: "city" });
    expect(parseRoute(ways.list)).toEqual({ visit, view: "list" });
    expect(parseRoute(ways.gallery)).toEqual({ visit, view: "gallery" });
    expect(parseRoute(ways.bandstand)).toEqual({ visit, view: "list", section: "bandstand" });
    expect(parseRoute(ways.choose ?? "")).toEqual({ visit, view: "choose" });
    const repo = { owner: "ada", name: "t.w-o" };
    expect(parseRoute(ways.hall(repo))).toEqual({ visit, view: "hall", ...repo });
    expect(parseRoute(ways.evidence(repo))).toEqual({ visit, view: "evidence", ...repo });
    const team = { owner: "crew", name: "t.w-o" };
    expect(parseRoute(ways.hall(team))).toEqual({ visit, view: "hall", ...team });
    const both = { login: "ada", picked: ["one", "crew/t.w-o"] };
    expect(parseRoute(waysTo(both).plaza)).toEqual({ visit: both, view: "city" });
  });

  it("drops picks that are not repo names", () => {
    expect(parseRoute("#/city/ada?repos=ok,<b>,a/b/c,")).toEqual({
      visit: { login: "ada", picked: ["ok"] },
      view: "city",
    });
  });
});

describe("which repos become halls", () => {
  const listed = (name: string, change: Partial<Listed> = {}): Listed => ({
    owner: "ada",
    name,
    fork: false,
    archived: false,
    size: 10,
    stars: 0,
    description: null,
    language: "Python",
    branch: "main",
    homepage: null,
    pages: false,
    createdAt: "2026-01-05T10:00:00Z",
    pushedAt: "2026-12-20T00:00:00Z",
    ...change,
  });

  it("puts the best known first, then the latest, and leaves out forks and empty repos", () => {
    const repos = [
      listed("new"),
      listed("fork", { fork: true }),
      listed("empty", { size: 0 }),
      listed("page", { language: "HTML" }),
      listed("known", { stars: 90 }),
      listed("old", { archived: true }),
    ];
    expect(chooseHalls(repos, []).map((r) => r.name)).toEqual(["known", "new", "old", "page"]);
    expect(chooseHalls(repos, ["FORK"]).map((r) => r.name)).toEqual(["fork"]);
    const many = Array.from({ length: 30 }, (_, i) => listed(`r${String(i)}`));
    expect(chooseHalls(many, [])).toHaveLength(USUAL_HALLS);
  });

  it("takes in the team projects, after the best known and before the latest", () => {
    const team = listed("game", { owner: "crew" });
    const repos = [listed("new"), listed("known", { stars: 90 }), listed("game")];
    const names = (picked: string[]) =>
      chooseHalls(repos, picked, [team]).map((r) => `${r.owner}/${r.name}`);
    expect(names([])).toEqual(["ada/known", "crew/game", "ada/new", "ada/game"]);
    expect(names(["Crew/game"])).toEqual(["crew/game"]);
    expect(names(["game"])).toEqual(["ada/game"]);
  });

  it("does not say a fork is empty of code because GitHub lists no language", () => {
    expect(chance(listed("a", { fork: true, language: null }))).toBe(1);
    expect(chance(listed("a", { language: null }))).toBe(0);
  });
});

describe("which files are read", () => {
  it("keeps to the limits and hears every part of a large repo", () => {
    const files = Array.from({ length: 900 }, (_, i) => ({
      path: `${i < 880 ? "big" : "small"}/f${String(i)}.py`,
      size: 9_000,
    }));
    const read = filesToRead(files);
    expect(read.length).toBeLessThanOrEqual(MOST_FILES);
    expect(read.length * 9_000).toBeLessThanOrEqual(MOST_BYTES);
    expect(read.filter((p) => p.startsWith("small/"))).toHaveLength(20);
  });

  it("reads web pages after the source files, and only some of a printed manual", () => {
    const manual = Array.from({ length: 90 }, (_, i) => `docs/${String(i)}.html`);
    const files = ["index.html", "app.js", "test/app.test.js", ...manual];
    const read = filesToRead(files.map((path) => ({ path, size: 100 })));
    expect(read[0]).toBe("app.js");
    expect(read[read.length - 1]).toBe("test/app.test.js");
    expect(read).toContain("index.html");
    expect(read).toHaveLength(2 + MOST_PAGES);
  });
});

describe("building a city from a username", () => {
  it("makes halls, rooms and forks from what GitHub answers, with no sign-in", async () => {
    const {
      city: c,
      scores,
      missed,
      asked,
    } = await city({
      repos: {
        songs: { files: { "main.py": SCRIPT } },
        shared: { files: { "main.py": SCRIPT }, by: "grace" },
        notes: { files: { "readme.md": "hi" }, language: null },
        borrowed: { fork: true },
        nothing: { size: 0 },
      },
    });
    const halls = c.halls.flatMap((h) => h.repos);
    expect(halls.map((r) => [r.name, r.ownership])).toEqual([
      ["songs", "own"],
      ["shared", "team"],
    ]);
    expect(halls[0]?.evidence).toHaveLength(2);
    expect(Object.keys(scores).sort()).toEqual(["Ada/shared", "Ada/songs"]);
    expect(c.conservatoire.map((r) => r.name)).toEqual(["notes"]);
    expect(c.bandstand.map((r) => r.name)).toEqual(["borrowed"]);
    expect(c.visitor).toEqual({ login: "Ada", picked: [], leftOut: 1 });
    expect(missed).toEqual([]);
    // One request for the list, and two for each hall: no CI is set up, so none for runs.
    expect(asked).toHaveLength(5);
    expect(waysOf(c).hall({ owner: "Ada", name: "songs" })).toBe("#/city/Ada/hall/songs");
  });

  const ci = "on: push\njobs:\n  test:\n    runs-on: x\n    steps:\n      - run: pytest\n";
  const tested = { "main.py": SCRIPT, ".github/workflows/test.yml": ci };

  it("takes in a team's repo with enough commits, beside one of the same name", async () => {
    const files = { "main.py": SCRIPT };
    const { city: c, scores } = await city({
      repos: {
        songs: { files },
        game: { files, owner: "crew", hers: 9, by: "grace" },
        visited: { files, owner: "crew", hers: 1 },
        // Her own commits, uploaded again by somebody else a week after she made them.
        copied: { files, owner: "magpie", hers: 30, opened: "2026-12-17T00:00:00Z" },
      },
    });
    const halls = c.halls.flatMap((h) => h.repos);
    expect(halls.map((r) => [r.owner, r.name, r.ownership])).toEqual([
      ["crew", "game", "team"],
      ["Ada", "songs", "own"],
    ]);
    expect(Object.keys(scores).sort()).toEqual(["Ada/songs", "crew/game"]);
    expect(c.visitor?.login).toBe("Ada");
    const [game] = halls;
    expect(game && waysOf(c).hall(game)).toBe("#/city/Ada/hall/crew/game");
  });

  it("does without the teams when GitHub's search is busy", async () => {
    const { city: c, missed } = await city({
      repos: {
        songs: { files: { "main.py": SCRIPT } },
        game: { files: { "main.py": SCRIPT }, owner: "crew", hers: 9 },
      },
      busy: true,
    });
    expect(c.halls.flatMap((h) => h.repos).map((r) => r.name)).toEqual(["songs"]);
    expect(missed).toEqual([]);
  });

  it("remembers a teammate's failure and says how many runs were the owner's", async () => {
    const { city: c, asked } = await city({
      repos: {
        game: {
          files: tested,
          owner: "crew",
          hers: 9,
          runs: [
            { id: 1, at: "2026-12-01T00:00:00Z", ok: false, by: "grace" },
            { id: 2, at: "2026-12-02T00:00:00Z", ok: false },
          ],
        },
      },
    });
    expect(c.incidents.record).toMatchObject([
      { id: "crew/game#1", kind: "tests", failedRuns: 2, ownRuns: 1, resolvedAt: null },
    ]);
    expect(c.incidents.summons).toEqual(["crew/game#1"]);
    // It found one on the default branch, so no other branch is asked about.
    expect(asked.filter((p) => p.includes("/actions/runs"))).toHaveLength(1);
  });

  it("looks at the owner's own branches when the default one never failed", async () => {
    const runs: Run[] = [
      { id: 1, at: "2026-12-01T00:00:00Z", ok: true },
      { id: 2, at: "2026-12-02T00:00:00Z", ok: false, branch: "wip" },
      { id: 3, at: "2026-12-02T01:00:00Z", ok: true, branch: "wip" },
    ];
    const { city: c, asked } = await city({ repos: { songs: { files: tested, runs } } });
    expect(c.incidents.record).toMatchObject([
      { runId: 2, kind: "branch", branch: "wip", resolvedAt: "2026-12-02T01:00:00Z" },
    ]);
    expect(c.incidents.summons).toEqual([]);
    expect(asked.filter((p) => p.includes("/actions/runs"))).toHaveLength(3);
    // With the hour nearly used up, the city matters more than its past.
    const short = await city({ repos: { songs: { files: tested, runs } }, left: 12 });
    expect(short.city.incidents.record).toEqual([]);
    expect(short.missed).toEqual([]);
  });

  it("asks for workflow runs only when there are workflows", async () => {
    const { asked, city: c } = await city({
      repos: { songs: { files: tested }, plain: { files: { "main.py": SCRIPT } } },
    });
    const about = asked.filter((p) => p.includes("/actions/runs"));
    expect(about.every((p) => p.startsWith("/repos/Ada/songs/"))).toBe(true);
    expect(about).toHaveLength(2);
    expect(c.halls[0]?.repos[0]?.ci.state).toBe("stale-unknown");
  });

  it("turns a repo with no functions, or no commits, into a room", async () => {
    const { city: c, steps } = await city({
      repos: {
        songs: { files: { "main.py": SCRIPT } },
        flat: { files: { "data.py": "X = 1\n" } },
        bare: {},
      },
    });
    expect(c.halls.flatMap((h) => h.repos).map((r) => r.name)).toEqual(["songs"]);
    expect(c.conservatoire.map((r) => r.name)).toEqual(["flat", "bare"]);
    expect(steps.at(-1)?.map((s) => s.state)).toEqual(["hall", "room", "room"]);
  });

  it("shows what it has when the hour's requests run out, and says what is missing", async () => {
    const repos = Object.fromEntries(
      Array.from({ length: 7 }, (_, i) => [`r${String(i)}`, { files: { "main.py": SCRIPT } }]),
    );
    const { city: c, missed } = await city({ repos, left: 10 });
    const halls = c.halls.flatMap((h) => h.repos).length;
    expect(halls).toBeGreaterThan(0);
    expect(halls + missed.length).toBe(7);
    expect(new Set(missed.map((m) => m.why))).toEqual(new Set(["limit"]));
    // They are not lost: each still has its picture in the Conservatoire.
    expect(c.conservatoire).toHaveLength(missed.length);
  });

  it("says so plainly when there is nothing to build with", async () => {
    await expect(city({ repos: {} })).rejects.toBeInstanceOf(NothingToShow);
    await expect(city({ repos: { a: { files: {} } }, left: 0 })).rejects.toMatchObject({
      problem: { kind: "limit" },
    });
  });
});

describe("asking GitHub", () => {
  const reply = (status: number, headers: Record<string, string> = {}) =>
    new Github({ fetch: () => Promise.resolve(new Response("{}", { status, headers })) });
  const problem = async (gh: Github) => {
    try {
      await gh.get("/x", (d) => d);
    } catch (err) {
      return err instanceof GithubError ? err.problem.kind : "other";
    }
    return "none";
  };

  it("tells its problems apart", async () => {
    expect(await problem(reply(404))).toBe("not-found");
    expect(await problem(reply(409))).toBe("empty");
    expect(await problem(reply(429))).toBe("limit");
    expect(await problem(reply(403, { "retry-after": "60" }))).toBe("limit");
    expect(await problem(reply(403))).toBe("refused");
    expect(await problem(reply(500))).toBe("refused");
    const offline = new Github({ fetch: () => Promise.reject(new TypeError("offline")) });
    expect(await problem(offline)).toBe("unreachable");
  });

  it("does not ask twice within the hour", async () => {
    let calls = 0;
    let now = 0;
    const kept = new Map<string, string>();
    const gh = new Github({
      fetch: () => Promise.resolve(new Response(String(++calls))),
      shelf: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v) },
      now: () => now,
    });
    expect(await gh.get("/x", (d) => d)).toBe(1);
    expect(await gh.get("/x", (d) => d)).toBe(1);
    now = 61 * 60 * 1000;
    expect(await gh.get("/x", (d) => d)).toBe(2);
  });
});

describe("a visitor's city and the site's own", () => {
  it("measure activity and CI over the same days", () => {
    expect(WINDOW_DAYS).toBe(config.activityWindowDays);
    expect(STALE_AFTER_DAYS).toBe(config.ciStaleAfterDays);
  });

  it("read code with the same pinned grammars", () => {
    const source = readFileSync(new URL("../src/visit/grammars.ts", import.meta.url), "utf8");
    const used = [...source.matchAll(/from "([^"]+\.wasm)\?url"/g)].map((m) => m[1]);
    for (const file of Object.values(GRAMMAR_FILES)) expect(used).toContain(file);
  });

  it("have links of their own", () => {
    expect(OWN.hall({ owner: "ada", name: "x" })).toBe("#/hall/ada/x");
    expect(OWN.choose).toBeNull();
  });
});

describe("the picture shown while a city is built", () => {
  const step = (state: Step["state"], done = 0, of = 0): Step => ({ name: "a", state, done, of });

  it("raises a hall as its repo is read, and only finishes it at the end", () => {
    const order = [step("waiting"), step("asking"), step("reading", 1, 10), step("reading", 9, 10)];
    const heights = [...order, step("hall")].map(built);
    expect(heights).toEqual([...heights].sort((a, b) => a - b));
    expect(heights.at(-1)).toBe(1);
    expect(heights.at(-2)).toBeLessThan(1);
  });

  it("fills every pixel, for any number of repos", () => {
    for (const n of [0, 1, 12]) {
      const steps = Array.from({ length: n }, () => step("hall"));
      const data = drawSkyline(steps, steps.map(built));
      expect(data).toHaveLength(SKYLINE.width * SKYLINE.height * 4);
      expect(data.every((v, i) => i % 4 !== 3 || v === 255)).toBe(true);
    }
  });
});
