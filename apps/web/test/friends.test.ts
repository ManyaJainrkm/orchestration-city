import type { City, RepoCard } from "@orchestration-city/schema";
import { describe, expect, it } from "vitest";
import { ADMIRES, atFountain, atStatue, chat } from "../src/city/friends/colette.ts";
import { COY, fresh, type Gossip, gossipOf, TEASE } from "../src/city/friends/gossip.ts";
import { Company, type Friend, type World } from "../src/city/friends/company.ts";
import { atStop, greeting, onTheWay } from "../src/city/friends/guide.ts";
import { type Around, atBandstand, atGallery, toTheGallery } from "../src/city/friends/margot.ts";
import { claimed, heard, type Memory, recall, STRANGERS, talked, told, whose } from "../src/city/friends/memory.ts"; // prettier-ignore
import { type Owner, ownerOf, youIn } from "../src/city/friends/owner.ts";
import { progress, Streets, type XZ } from "../src/city/friends/paths.ts";
import { called, hubOf, STOPS, storiesOf, walkOf } from "../src/city/friends/stories.ts";
import { faults, type Said, type Talk } from "../src/city/friends/talk.ts";
import { alarm } from "../src/city/friends/scare.ts";
import { MEMORIAL } from "../src/city/diva/stage.ts";
import {
  cityBlocks,
  fromLocal,
  inDoorway,
  type Lot,
  plazaLayout,
  type Solid,
  VENUE,
} from "../src/city/layout.ts";
import { VISITOR_LOOKS, type VisitorLook } from "../src/city/visitorFigure.ts";
import { canStand, groundAt, START } from "../src/city/walk.ts";
import { ARROWS } from "../src/city/wayfinding.ts";

/** A repo with whatever is to be told about it; nothing at all unless it says so. */
function repo(name: string, more: Partial<RepoCard> = {}, lines = 100): RepoCard {
  return {
    owner: "someone",
    name,
    ownership: "own",
    commit: "a".repeat(40),
    stale: false,
    summary: null,
    owned: null,
    live: null,
    capabilities: [],
    ci: { state: "no-ci" },
    activity: { commitsInWindow: 0, windowDays: 30, orMore: false },
    code: { analyzedFiles: 1, failedFiles: 0, skippedFiles: 0, unreadFiles: 0, lines, ownerLines: 0, templateLines: 0 }, // prettier-ignore
    files: [],
    links: [],
    languages: lines > 0 ? [{ language: "python", lines }] : [],
    evidence: [],
    ...more,
  };
}

const cityOf = (repos: RepoCard[], more: Partial<City> = {}): City => ({
  siteVersion: 1,
  visitor: null,
  halls: [{ id: "all", title: "All", repos }],
  classified: [],
  forgotten: [],
  conservatoire: [],
  bandstand: [],
  incidents: { record: [], summons: [], failingDays: 3 },
  ...more,
});

const files = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    path: `src/f${String(i)}.py`,
    functions: 1,
    starts: null,
  }));
const notes = (n: number, live: string | null = null) =>
  Array.from({ length: n }, (_, i) => ({ owner: "someone", name: `note${String(i)}`, live }));
/** The smaller buildings: `n` repos in the Conservatoire and `forks` at the bandstand. */
const withRooms = (c: City, n: number, forks: number): City =>
  ({ ...c, conservatoire: notes(n), bandstand: notes(forks) }) as unknown as City;
const visited = (c: City, login = "someone"): City => ({
  ...c,
  visitor: { login, picked: [], leftOut: 0 },
});

/** One city with something of every kind to tell. */
const RICH = cityOf(
  [
    repo("busy", { activity: { commitsInWindow: 41, windowDays: 30, orMore: false } }, 900),
    repo("broken", { ci: { state: "failing", lastRunId: 2, failingSince: "2026-12-02T04:41:42Z", consecutiveFailures: 2 } }, 800), // prettier-ignore
    repo("leaning", { files: files(20), links: Array.from({ length: 9 }, (_, i) => ({ from: i + 1, to: 0, calls: 2 })) }, 700), // prettier-ignore
    repo("tongues", { languages: [{ language: "python", lines: 5 }, { language: "tsx", lines: 4 }, { language: "typescript", lines: 3 }, { language: "cpp", lines: 2 }] }, 600), // prettier-ignore
    repo("large", {}, 90_000),
    ...Array.from({ length: 6 }, (_, i) => repo(`plain${String(i)}`, {}, 50 + i)),
  ],
  { classified: [{ id: "secret", plaqueText: null }] },
);

const rumours = (owner: Owner, you: "mayor" | "guest" | "unknown", look: VisitorLook) =>
  gossipOf({ owner, you, look, secrets: 1, pictures: 19, bandstand: true });

const talks: [string, Talk][] = [];
{
  const lots = plazaLayout(RICH);
  const stories = storiesOf(RICH, lots, "someone");
  const [one, two] = [stories[0] ?? null, stories[1] ?? null];
  const full = withRooms(RICH, 5, 4);
  const [shown] = storiesOf(full, plazaLayout(full), "Manya").filter((s) => s.kind === "gallery");
  if (!shown) throw new Error("no Conservatoire");
  // GitHub's longest username, as the owner of no hall, one or many.
  const long = "a".repeat(39);
  const owners: Owner[] = [
    ownerOf(RICH),
    ...[0, 1, 30].map((halls) => ({ login: long, name: long, site: false, halls })),
  ];
  for (const owner of owners)
    for (const you of ["mayor", "guest", "unknown"] as const) {
      const who = `${owner.name} ${String(owner.halls)} ${you}`;
      const gossip = rumours(owner, you, "girl");
      for (const met of [true, false])
        for (const halls of [one, null])
          for (const gallery of [shown, null])
            talks.push([
              `greeting ${who} ${String(met)} ${String(halls?.kind)} ${String(gallery?.kind)}`,
              greeting({ met, gossip, owner, you, gallery, halls }),
            ]);
      for (const forks of [1, 4, 1200])
        for (const moves of [true, false])
          for (const gallery of [true, false])
            for (const halls of [true, false]) {
              const a: Around = { owner, forks, pictures: 1 + forks, moves, gallery, halls };
              for (const seen of gallery ? [true, false] : [false])
                talks.push([`Margot ${who} ${JSON.stringify(a)}`, atBandstand(a, seen, you)]);
              for (const again of [true, false])
                talks.push([`Margot shows ${JSON.stringify(a)}`, atGallery(shown, a, again)]);
            }
    }
  talks.push(["Margot on the way", toTheGallery()]);
  for (const next of [two, null])
    for (const again of [true, false])
      talks.push([`the Conservatoire ${String(again)}`, atStop(shown, next, true, again)]);
  for (const s of stories)
    for (const next of [two, null])
      for (const inside of [true, false])
        for (const again of [true, false])
          talks.push([
            `${s.id} ${String(next?.id)} ${String(inside)} ${String(again)}`,
            atStop(s, next, inside, again),
          ]);
  for (const owner of owners)
    for (const you of ["mayor", "guest"] as const)
      for (const look of VISITOR_LOOKS) {
        const all = rumours(owner, you, look);
        for (const [k, g] of all.entries()) {
          talks.push([`on the way ${g.id}`, onTheWay(shown, g)]);
          // Each of them first, for whoever knows him.
          const gossip = [...all.slice(k), ...all.slice(0, k)];
          for (const gallery of [shown, null])
            talks.push([`gossip ${g.id}`, greeting({ met: true, gossip, owner, you, gallery, halls: null })]); // prettier-ignore
        }
      }
  for (const look of VISITOR_LOOKS) {
    for (const fallen of [true, false]) {
      talks.push([`fountain ${look}`, atFountain(look, fallen)]);
      talks.push(["the statue", atStatue(fallen, "fear")], ["what she thinks", atStatue(fallen, ADMIRES)]); // prettier-ignore
    }
    for (const girl of [0, 1, 2, 3, 4])
      for (const boy of [0, 1])
        for (const said of [null, "ignored", "sibling", "flirted"] as (Said | null)[])
          for (const asked of [true, false])
            for (const switched of [true, false]) {
              const m: Memory = { ...STRANGERS, seen: { girl, boy }, said: { girl: said, boy: said }, asked: { girl: asked, boy: false } }; // prettier-ignore
              talks.push([JSON.stringify([look, m, switched]), chat(m, look, switched)]);
            }
  }
}

describe("what they say", () => {
  it("every line can be reached, every answer leads somewhere, and all of it fits the box", () => {
    for (const [name, talk] of talks) expect(faults(talk), name).toEqual([]);
  });

  it("is plain text, without a dash or a gap where a fact should be", () => {
    for (const [name, talk] of talks)
      for (const beat of Object.values(talk.beats))
        for (const line of [beat.says, ...beat.answers.map((a) => a.say)])
          expect(line, name).not.toMatch(/[\u2013\u2014]|undefined|null|NaN|\s{2}/);
  });

  it("she has met the boy with the leaf, and here is a girl with the same nose", () => {
    const m = talked(STRANGERS, "boy");
    const nose = chat(m, "girl");
    const asks = nose.beats[nose.start];
    expect(asks?.says).toMatch(/a guy here, with a leaf in his hair\. He had a nose just like yours\. Do you know him\?/); // prettier-ignore
    expect(asks?.answers.map((a) => (a.does?.kind === "tell" ? a.does.said : null))).toEqual(["sibling", "flirted", "ignored"]); // prettier-ignore
    expect(asks?.answers[0]?.say).toBe("Yes, he is my brother.");
    // Walking off without a word is an answer, too.
    expect(asks?.ifLeft).toEqual({ kind: "tell", said: "ignored" });
  });

  it.each(VISITOR_LOOKS)("each answer comes back once to the other one, told by the %s", (look) => {
    const other: VisitorLook = look === "girl" ? "boy" : "girl";
    const lines = new Set<string>();
    for (const said of ["ignored", "sibling", "flirted"] as const) {
      let m = talked(talked(STRANGERS, other), look);
      m = told(m, look, said);
      const news = chat(m, other);
      expect(news.start).toBe("news");
      lines.add(news.beats.news?.says ?? "");
      // Once she has said it, it is said; and she never asks about the nose twice.
      m = talked(m, other);
      for (const l of VISITOR_LOOKS) expect(["again"]).toContain(chat(m, l).start);
    }
    expect(lines.size).toBe(3);
  });

  it("changing into the other one in front of her asks about the nose first", () => {
    const m = talked(STRANGERS, "boy");
    expect(chat(m, "girl", true).beats.nose?.says).toMatch(/^Wait\. There was a guy right here/);
    // Also when she has only seen him, and nobody has said a word yet.
    expect(chat(STRANGERS, "girl", true).start).toBe("nose");
    expect(chat(STRANGERS, "girl").start).toBe("hello");
    expect(chat(told(talked(m, "girl"), "girl", "sibling"), "girl", true).start).toBe("changed");
  });
});

describe("what they remember", () => {
  it("is read back as it was, and nothing else is believed", () => {
    const m = claimed(
      told(heard(talked(STRANGERS, "girl"), "hub:a/b@1234567"), "girl", "flirted"),
      "Someone",
      "mayor",
    );
    expect(recall(JSON.stringify(m))).toEqual(m);
    for (const junk of [
      null,
      "",
      "{",
      "[]",
      "7",
      '{"told":[1,{}],"seen":{"girl":-4},"said":{"boy":"x"},"mayorOf":"me","guestOf":[7]}',
    ])
      expect(recall(junk)).toEqual(STRANGERS);
    // What an earlier version of the page had stored.
    expect(recall('{"met":true,"told":["x"]}')).toEqual({ ...STRANGERS, met: true, told: ["x"] });
  });

  it("is whose city it is, by username, however it is spelled", () => {
    const m = claimed(STRANGERS, "Someone", "mayor");
    expect(whose(m, "someone")).toBe("mayor");
    expect(whose(m, "constructor")).toBeNull();
    expect(whose(claimed(m, "SOMEONE", "guest"), "someone")).toBe("guest");
    expect(claimed(m, "someone", "guest").mayorOf).toEqual([]);
  });
});

describe("whose city it is", () => {
  const site = withRooms(RICH, 5, 4);
  const hers = visited(site);

  it("is Manya's on the site, and she is the mayor there", () => {
    const owner = ownerOf(site);
    expect(owner).toEqual({ login: "ManyaJainrkm", name: "Manya", site: true, halls: 0 });
    expect(youIn(owner, STRANGERS)).toBe("guest");
    const talk = greeting({
      met: false,
      gossip: [],
      owner,
      you: "guest",
      gallery: null,
      halls: null,
    });
    expect(talk.start).toBe("hello");
    const shown = storiesOf(site, plazaLayout(site), owner.name);
    const [gallery] = shown.filter((s) => s.kind === "gallery");
    const [halls] = shown.filter((s) => s.kind === "hub");
    const full = greeting({ met: false, gossip: [], owner, you: "guest", gallery: gallery ?? null, halls: halls ?? null }); // prettier-ignore
    expect(full.beats.hello?.says).toMatch(/Manya's city/);
    expect(full.beats.who?.says).toMatch(/^Our mayor! Manya built this whole city/);
    // The forks at the bandstand are hers to play, by her name.
    expect(shown.find((s) => s.kind === "forks")?.says).toMatch(/played by Manya/);
  });

  it("belongs to the account in any other, and only the visitor knows if that is them", () => {
    const owner = ownerOf(hers);
    expect(owner).toEqual({ login: "someone", name: "someone", site: false, halls: 11 });
    expect(youIn(owner, STRANGERS)).toBe("unknown");
    // Halls of repos picked from other people are not to their name.
    const mixed = visited(cityOf([repo("own"), { ...repo("other"), owner: "else" }]));
    expect(ownerOf(mixed).halls).toBe(1);
  });

  it("is never said to be Manya's when it is not", () => {
    const owner = ownerOf(hers);
    const [gallery] = storiesOf(hers, plazaLayout(hers), owner.name).filter((s) => s.kind === "gallery"); // prettier-ignore
    for (const you of ["mayor", "guest", "unknown"] as const)
      for (const met of [true, false]) {
        const said = JSON.stringify([
          greeting({
            met,
            gossip: rumours(owner, you, "girl"),
            owner,
            you,
            gallery: gallery ?? null,
            halls: null,
          }),
          atBandstand({ owner, forks: 4, pictures: 20, moves: false, gallery: true, halls: true }, false, you), // prettier-ignore
        ]);
        expect(said).not.toMatch(/Manya|\bwhat did she\b|\bif I were her\b/i);
      }
  });
});

describe("what he tells in passing", () => {
  const owner = ownerOf(withRooms(RICH, 5, 4));
  const all = rumours(owner, "guest", "girl");

  it("is something else every time, and starts over only when everything is told", () => {
    let heard: string[] = [];
    const told: string[] = [];
    for (let n = 0; n < all.length * 2; n++) {
      const id = fresh(all, heard)[0]?.id ?? "";
      heard = [...heard.filter((h) => h !== id), id];
      told.push(id);
    }
    expect(new Set(told.slice(0, all.length)).size).toBe(all.length);
    expect(told.slice(all.length)).toEqual(told.slice(0, all.length));
    expect(all.length).toBeGreaterThan(18);
  });

  it("speaks only of what this city has", () => {
    const bare = gossipOf({ owner, you: "guest", look: "boy", secrets: 0, pictures: 0, bandstand: false }); // prettier-ignore
    const words = JSON.stringify(bare);
    expect(words).not.toMatch(/frosted|Conservatoire|Margot|bandstand/);
    expect(words).toMatch(/leaf in your hair/);
    // It never says that La Diva was here: that is for the record only.
    for (const g of all) if (/La Diva/.test(g.says)) expect(g.id).toBe("soprano");
    const ids = (g: Gossip[]) => new Set(g.map((x) => x.id)).size;
    expect(ids(all)).toBe(all.length);
  });

  it("knows where he went to school, and who slips into the frosted one for the thrill", () => {
    const by = (id: string) => all.find((g) => g.id === id);
    expect(by("school")?.says).toMatch(/outside the city/);
    expect(by("thrill")?.says).toMatch(/It is CLASSIFIED now\..*Just for the thrill\.$/);
    expect(by("sun")?.then).toMatch(/^Manya, of course/);
  });
});

describe("the classified house", () => {
  const owner = ownerOf(withRooms(RICH, 5, 4));
  const secret = rumours(owner, "guest", "girl").filter((g) => g.hush);
  const story = storiesOf(RICH, plazaLayout(RICH), "someone").find((s) => s.kind === "private");

  /** All he has to say to that: nothing, and never the same twice in a row. */
  const COYLY = [COY, ...TEASE.map((t) => t.says)];

  /** Everything he says after the first line, asked in every way there is. */
  const answers = (talk: Talk, first: string) => {
    const said = new Set<string>();
    let id = talk.beats[talk.start]?.answers.find((a) => a.say === first)?.to;
    for (let n = 0; n < 40; n++) {
      const beat = talk.beats[id ?? ""];
      expect(beat).toBeTruthy();
      said.add(beat?.says ?? "");
      // The first answer always asks on.
      expect(beat?.answers[0]?.say).toMatch(/[?.]$/);
      id = beat?.answers[0]?.to;
    }
    return [...said];
  };

  it("gives nothing away, however he puts it", () => {
    expect(new Set(COYLY).size).toBe(COYLY.length);
    // Not a word about private code, a company or what could be inside.
    for (const says of COYLY) expect(says).not.toMatch(/private|repo|code|project|company|intern/i);
  });

  it("is classified, and after that he only plays hard to get", () => {
    expect(secret.map((g) => g.id)).toEqual(["thrill", "button"]);
    expect(story).toBeTruthy();
    if (!story) return;
    for (const g of secret) {
      expect(g.says).toMatch(/CLASSIFIED/);
      expect(answers(onTheWay(story, g), g.asks)).toEqual(COYLY);
      const talk = greeting({ met: true, gossip: [g], owner, you: "guest", gallery: null, halls: story }); // prettier-ignore
      expect(answers(talk, g.asks)).toEqual(COYLY);
    }
    expect(story.says).toMatch(/CLASSIFIED/);
    expect(answers(atStop(story, story, false), "What is in there?")).toEqual(COYLY);
  });
});

describe("the stories", () => {
  const lots = plazaLayout(RICH);
  const stories = storiesOf(RICH, lots, "someone");
  const by = (kind: string) => stories.filter((s) => s.kind === kind);

  it("are the facts of the repo they are told about", () => {
    expect(by("hub")).toHaveLength(1);
    expect(by("hub")[0]?.says).toMatch(/f0\.py\. Nine other files call it/);
    expect(by("failing")[0]?.says).toMatch(/broken.*2 Dec 2026|broken.*Dec 2, 2026/);
    expect(by("languages")[0]?.says).toMatch(
      /three languages in here: Python, TypeScript and C\+\+/,
    );
    expect(by("busy")[0]?.says).toMatch(/41 commits in 30 days/);
    expect(by("biggest").map((s) => s.place)).toEqual(["large"]);
    expect(by("biggest")[0]?.says).toMatch(/90,000 lines/);
  });

  it("are not told when there is no such fact", () => {
    const quiet = cityOf([repo("only", {}, 12)]);
    expect(storiesOf(quiet, plazaLayout(quiet), "someone").map((s) => s.kind)).toEqual(["small"]);
    const empty = cityOf([]);
    expect(storiesOf(empty, plazaLayout(empty), "someone")).toEqual([]);
  });

  it("speak of La Diva only if there is a record, and leave the date to her plaque", () => {
    const incident = {
      id: "someone/broken#7", owner: "someone", name: "broken", kind: "tests", branch: "main",
      workflow: ".github/workflows/t.yml", commit: "b".repeat(40), runId: 7, reason: "failure",
      failedRuns: 1, ownRuns: 1, startedAt: "2026-11-22T10:00:00Z", detectedAt: "2026-11-22T10:00:00Z",
      resolvedAt: "2026-11-22T11:00:00Z", severity: "brief",
    } as const; // prettier-ignore
    const c = cityOf([repo("broken")], { incidents: { record: [incident], summons: [], failingDays: 3 } }); // prettier-ignore
    const [diva] = storiesOf(c, plazaLayout(c), "someone").filter((s) => s.kind === "diva");
    expect(diva?.says).toMatch(/given her one reason, on record\. The plaque has the last one\./);
    const open = { ...incident, resolvedAt: null, id: "someone/broken#8" };
    c.incidents.record = [open, open];
    expect(storiesOf(c, plazaLayout(c), "someone").find((s) => s.kind === "diva")?.says).toMatch(/two reasons, on record\.$/); // prettier-ignore
    expect(by("diva")).toEqual([]);
  });

  it("count callers once each, and never a file calling itself", () => {
    const links = [{ from: 1, to: 0, calls: 9 }, { from: 0, to: 0, calls: 9 }, { from: 0, to: 2, calls: 1 }, { from: 1, to: 2, calls: 1 }]; // prettier-ignore
    expect(hubOf({ files: files(3), links })).toEqual({ path: "src/f2.py", callers: 2 });
    expect(hubOf({ files: files(3), links: [] })).toBeNull();
    expect(called("a/b/main.py")).toBe("b/main.py");
    expect(called("a/b/router.py")).toBe("router.py");
  });

  it("make a walk of four places, each of another kind, and another walk next time", () => {
    const spot = (s: { lot: string | null }): XZ => {
      const lot = lots.find((l) => l.key === s.lot);
      return lot ? [lot.x, lot.z] : [0, 0];
    };
    const seen = new Set<string>();
    for (let n = 0; n < 2; n++) {
      const walk = walkOf(stories, seen, spot, [0, 60]);
      // This city has seven kinds of story: four for the first walk, three for the next.
      expect(walk).toHaveLength(n === 0 ? STOPS : 3);
      expect(new Set(walk.map((s) => s.kind)).size).toBe(walk.length);
      expect(new Set(walk.map((s) => s.lot)).size).toBe(walk.length);
      for (const s of walk) {
        expect(seen.has(s.id)).toBe(false);
        seen.add(s.id);
      }
    }
    // With a Conservatoire, that is the first stop, or the last if they want the halls first.
    const full = withRooms(RICH, 5, 4);
    const theirs = storiesOf(full, plazaLayout(full), "someone");
    const kinds = (first: "gallery" | "halls", told = new Set<string>()) =>
      walkOf(theirs, told, spot, [0, 60], first).map((s) => s.kind);
    expect(kinds("gallery")).toHaveLength(STOPS);
    expect(kinds("gallery")[0]).toBe("gallery");
    expect(kinds("halls")).toHaveLength(STOPS);
    expect(kinds("halls").at(-1)).toBe("gallery");
    // Once is enough.
    const done = new Set(theirs.filter((s) => s.kind === "gallery").map((s) => s.id));
    expect(kinds("gallery", done)).not.toContain("gallery");
    expect(kinds("gallery", done)).toEqual(kinds("halls", done));

    // A repo with new commits is news again.
    const moved = structuredClone(RICH);
    for (const h of moved.halls) for (const r of h.repos) r.commit = "c".repeat(40);
    const fresh = walkOf(storiesOf(moved, lots, "someone"), seen, spot, [0, 60]);
    expect(fresh).toHaveLength(STOPS);
  });
});

/** How far a place is from the middle of a building's front. */
const atDoor = (l: Lot, x: number, z: number): XZ => {
  const [dx, dz] = fromLocal(l, 0, VENUE.d / 2 + 1);
  return [x - dx, z - dz];
};

/** Trees, lamps and tables wherever there is room but at a door, as the plaza has them. */
function clutter(blocks: readonly Solid[], lots: readonly Lot[]): Solid[] {
  const out: Solid[] = [];
  for (let x = -90; x <= 110; x += 6)
    for (let z = -90; z <= 120; z += 7)
      if (
        groundAt(x, z) === 0 &&
        canStand(x, z, blocks, 1.5) &&
        !lots.some((l) => Math.hypot(...atDoor(l, x, z)) < 4) &&
        Math.abs(x + 12) + Math.abs(z - 56) > 14
      )
        out.push({ x, z, rotY: 0.3, w: 0.9, d: 0.9, h: 3 });
  return out;
}

const worlds = [3, 11, 30].map((n) => {
  const halls = Array.from({ length: n }, (_, i) => repo(`r${String(i)}`, i % 2 ? {} : { activity: { commitsInWindow: 9 + i, windowDays: 30, orMore: false } }, 100 + i)); // prettier-ignore
  // The largest city there can be has fewer than twenty buildings (visit/rules.ts): the one of
  // thirty halls is for finding the way, and needs no smaller houses besides.
  const city = n < 30 ? withRooms(cityOf(halls), 5, 4) : cityOf(halls);
  const lots = plazaLayout(city);
  const blocks = cityBlocks(lots);
  return { n, city, lots, streets: new Streets([...blocks, ...clutter(blocks, lots)]) };
});

describe("their way through the streets", () => {
  it.each(worlds.map((w) => [w.n, w] as const))(
    "goes round everything, over the bridges: %i halls",
    (_, w) => {
      const company = new Company(w.city);
      const from: XZ = [company.theo.home.x, company.theo.home.z];
      const blocked: XZ[] = [];
      for (const lot of w.lots) {
        const to = w.streets.nearest(company.spotOf({ lot: lot.key } as never));
        const way = w.streets.way(from, to);
        expect(way, lot.key).not.toBeNull();
        for (let i = 0; way && i + 1 < way.length; i++) {
          const [a, b] = [way[i] as XZ, way[i + 1] as XZ];
          const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.3);
          for (let k = 0; k <= steps; k++) {
            const x = a[0] + ((b[0] - a[0]) * k) / steps;
            const z = a[1] + ((b[1] - a[1]) * k) / steps;
            if (!canStand(x, z, w.streets.solids, 0.3)) blocked.push([x, z]);
          }
        }
      }
      expect(blocked).toEqual([]);
    },
  );

  it("they stand on free ground, near where the visitor begins or at the bandstand", () => {
    for (const w of worlds) {
      const { friends, margot } = new Company(w.city);
      expect(friends).toHaveLength(w.n < 30 ? 3 : 2);
      for (const f of friends) {
        expect(w.streets.open(f.home.x, f.home.z)).toBe(true);
        const kiosk = w.lots.find((l) => l.kind === "bandstand");
        const near = f === margot && kiosk ? kiosk : START;
        expect(Math.hypot(f.home.x - near.x, f.home.z - near.z)).toBeLessThan(26);
        // Beside the way in, never in it.
        if (kiosk) expect(inDoorway(kiosk, f.home.x, f.home.z)).toBe(false);
      }
    }
    expect(new Company(cityOf([repo("only")])).margot).toBeNull();
  });

  it("knows how far along it somebody is", () => {
    const path: XZ[] = [[0, 0], [10, 0], [10, 10]]; // prettier-ignore
    expect(progress(path, 4, 1)).toEqual({ far: 4, off: 1 });
    expect(progress(path, 11, 5)).toEqual({ far: 15, off: 1 });
  });
});

/** A visitor who can be walked about, and a clock. */
function visit(world = worlds[1] as (typeof worlds)[number], memory: Memory = STRANGERS) {
  const company = new Company(world.city, memory);
  const saved: Memory[] = [];
  const went: unknown[] = [];
  company.attach({
    goTo: (to) => went.push(to),
    enter: (lot) => went.push(lot.key),
    remember: (m) => saved.push(m),
  });
  const you: World = { t: 0, x: START.x, z: START.z, heading: START.heading, speed: 0, riding: false, look: "girl", still: false, busy: false, streets: world.streets, cars: [], fallen: false, scare: () => null }; // prettier-ignore
  const wait = (seconds: number, each?: () => void) => {
    for (let k = 0; k < seconds * 30; k++) {
      each?.();
      you.t += 1 / 30;
      company.step(1 / 30, you);
    }
  };
  /** Runs towards somebody until within so many metres. */
  const after =
    (f: Friend, near = 3, pace = 5.2) =>
    () => {
      const [dx, dz] = [f.x - you.x, f.z - you.z];
      const d = Math.hypot(dx, dz);
      you.speed = d > near ? pace : 0;
      if (d > near)
        [you.x, you.z] = [you.x + (dx / d) * (pace / 30), you.z + (dz / d) * (pace / 30)];
    };
  /**
   * Walks with somebody the way the arrow points and knows no more than that, but steps round
   * whatever is right in front, as anybody would.
   */
  const along = (f: Friend, pace = 5.2, seen?: (apart: number) => void) => {
    let round = { side: 0, steps: 0 };
    const free = (x: number, z: number) => canStand(x, z, world.streets.solids, 0.35);
    return () => {
      const arrow = ARROWS.findIndex((a) => company.shown().hint?.text.startsWith(a));
      const angle = Math.atan2(Math.sin((arrow * Math.PI) / 4), Math.cos((arrow * Math.PI) / 4));
      you.speed = 0;
      if (arrow < 0) return;
      // To the right is the way the heading falls.
      you.heading -= Math.sign(angle) * Math.min(Math.abs(angle), 2.2 / 30);
      if (Math.abs(angle) > 1.2) return;
      const step = pace / 30;
      const to = (turn: number): XZ => [
        you.x + Math.sin(you.heading + turn) * step,
        you.z + Math.cos(you.heading + turn) * step,
      ];
      if (round.steps <= 0 && !free(...to(0)))
        round = { side: free(...to(1.4)) ? 1.4 : -1.4, steps: Math.ceil(1 / step) };
      const next = to(round.steps-- > 0 ? round.side : 0);
      if (!free(...next)) return;
      [you.x, you.z] = next;
      you.speed = pace;
      seen?.(Math.hypot(f.x + f.nudge[0] - you.x, f.z + f.nudge[1] - you.z));
    };
  };
  const say = (words: RegExp) => {
    const answers = company.shown().talk?.beat.answers ?? [];
    const k = answers.findIndex((a) => words.test(a.say));
    expect(k, `${String(words)} in ${answers.map((a) => a.say).join(" / ")}`).toBeGreaterThan(-1);
    company.answer(k);
  };
  return { company, you, wait, after, along, say, saved, went };
}

describe("walking with them", () => {
  it("he waves, is greeted, leads the way and tells what he knows when both are there", () => {
    const v = visit();
    const { theo } = v.company;
    v.wait(1);
    expect(theo.waves).toBeGreaterThan(0.9);
    expect(v.company.act()).toBe(false);
    v.wait(4, v.after(theo));
    expect(v.company.shown().hint?.text).toMatch(/^The boy in the flat cap: "Hey!/);
    expect(v.company.act()).toBe(true);
    v.say(/halls with a story/);
    v.say(/Lead/);
    const stop = v.company.stop;
    expect(stop).not.toBeNull();
    expect(v.company.shown().hint?.text).toMatch(/^[↑↗→↘↓↙←↖] To r\d+, with Théo$/);
    v.wait(60, v.along(theo));
    expect(theo.doing).toBe("there");
    expect(v.company.shown().talk?.beat.says).toBe(stop?.says);
    expect(v.saved.at(-1)?.told).toContain(stop?.id);
    expect(v.saved.at(-1)?.met).toBe(true);
    // Back from inside the hall, or from a walk round it: he does not say it all again.
    expect(v.company.leave()).toBe(true);
    v.wait(0.5);
    expect(v.company.shown().talk).toBeNull();
    v.company.act();
    expect(v.company.shown().talk?.beat.says).not.toBe(stop?.says);
    v.say(/next/);
    v.say(/Lead/);
    expect(v.company.stop).not.toBe(stop);
  });

  it.each([
    [5.2, "on foot"],
    [8.4, "on foot"],
    [2, "on foot"],
    [8, "by bicycle"],
  ] as const)("they go just in front of the visitor, as fast as them: %f m/s %s", (pace, how) => {
    const rides = how === "by bicycle";
    const v = visit();
    const { theo } = v.company;
    v.wait(4, v.after(theo));
    v.company.act();
    v.say(/best part/);
    v.say(/Lead/);
    const apart: number[] = [];
    const speeds: number[] = [];
    let before = 0;
    let jumps = 0;
    let was: XZ = [theo.x, theo.z];
    v.you.riding = rides;
    const walk = v.along(theo, pace, (d) => {
      if (theo.doing !== "going" || theo.far !== null) return;
      apart.push(d);
      speeds.push(theo.speed);
      const [dx, dz] = [theo.x - v.you.x, theo.z - v.you.z];
      if (dx * Math.sin(v.you.heading) + dz * Math.cos(v.you.heading) > 0.5) before++;
      if (Math.hypot(theo.x - was[0], theo.z - was[1]) > 0.6) jumps++;
    });
    v.wait(400 / pace, () => {
      walk();
      was = [theo.x, theo.z];
    });
    expect(theo.doing).toBe("there");
    const middle = (all: number[]) => [...all].sort((a, b) => a - b)[Math.floor(all.length / 2)];
    expect(apart.length).toBeGreaterThan(100);
    // Two metres away nearly all the way (more by bicycle), in front of them, to be
    // followed; never through them.
    const [least, most] = rides ? [2.6, 4] : [1.7, 2.4];
    expect(middle(apart)).toBeGreaterThan(least);
    expect(middle(apart)).toBeLessThan(most);
    expect(apart.filter((d) => d < most + 0.8).length / apart.length).toBeGreaterThan(0.9);
    expect(before / apart.length).toBeGreaterThan(0.8);
    // Measured between the visitor's step and his.
    expect(Math.min(...apart)).toBeGreaterThan(0.9 - pace / 30);
    const close = apart.filter((d) => d < 1.4).length / apart.length;
    if (rides) expect(close).toBeLessThan(0.05);
    expect(Math.abs((middle(speeds) ?? 0) - pace)).toBeLessThan(pace * 0.1);
    expect(Math.max(...speeds)).toBeLessThan(pace * 1.4 + 2.1);
    // Never put somewhere else in front of the visitor's eyes.
    expect(jumps).toBe(0);
  });

  it("he stays when the visitor stops, points the way, and comes after one who has gone far", () => {
    const v = visit();
    const { theo } = v.company;
    v.wait(4, v.after(theo));
    v.company.act();
    v.say(/halls with a story/);
    v.say(/Lead/);
    v.you.speed = 0;
    v.wait(12);
    expect(theo.speed).toBe(0);
    expect(theo.points).toBeGreaterThan(0.9);
    expect(Math.hypot(theo.x - v.you.x, theo.z - v.you.z)).toBeLessThan(5);
    const goal = v.company.stop;
    Object.assign(v.you, { x: -60, z: -20 });
    [v.you.x, v.you.z] = v.you.streets.nearest([v.you.x, v.you.z]);
    v.wait(0.2);
    expect(Math.hypot(theo.x - v.you.x, theo.z - v.you.z)).toBeLessThan(16);
    expect(v.company.stop).toBe(goal);
  });

  it("takes the visitor straight there if they would rather not walk", () => {
    const v = visit();
    v.wait(4, v.after(v.company.theo));
    v.company.act();
    v.say(/best part/);
    v.say(/straight/);
    expect(v.went).toHaveLength(1);
    expect(v.company.theo.doing).toBe("there");
    // The page has not taken them there yet, or they have gone somewhere else since.
    v.wait(0.1);
    expect(v.company.shown().hint?.text).toMatch(/^[↑↗→↘↓↙←↖] Théo is at /);
  });

  it("nobody walks when less motion was asked for: he is simply there", () => {
    const v = visit();
    v.you.still = true;
    v.wait(4, v.after(v.company.theo));
    v.company.act();
    v.say(/halls with a story/);
    v.say(/Lead/);
    v.wait(0.1);
    expect(v.company.theo.doing).toBe("there");
  });

  it("walking off ends a talk, and tells her something", () => {
    const v = visit(undefined, talked(STRANGERS, "boy"));
    const { colette } = v.company;
    v.wait(8, v.after(colette, 2));
    v.company.act();
    expect(v.company.shown().talk?.beat.says).toMatch(/nose just like yours/);
    Object.assign(v.you, { x: v.you.x - 12, speed: 5 });
    v.wait(0.1);
    expect(v.company.shown().talk?.beat.says).toMatch(/nose just like yours/);
    v.wait(9);
    expect(v.company.shown().talk).toBeNull();
    expect(v.saved.at(-1)?.said.girl).toBe("ignored");
  });

  it("he calls to somebody new, who can answer from where they stand", () => {
    const v = visit();
    v.wait(1);
    expect(v.company.shown().hint).toBeNull();
    v.wait(1);
    expect(v.company.shown().hint).toEqual({ text: `The boy in the flat cap: "Hey! First time in Manya's city?"`, key: true }); // prettier-ignore
    // They may take their time.
    v.wait(30);
    expect(v.company.shown().hint?.key).toBe(true);
    expect(v.company.act()).toBe(true);
    expect(v.company.shown().talk?.beat.answers.map((a) => a.say)).toEqual(["The best part first.", "The halls with a story.", "Who is Manya?"]); // prettier-ignore
  });

  it("says something else each time they talk, and tells things on the way", () => {
    const v = visit();
    const { theo } = v.company;
    v.wait(4, v.after(theo));
    const said = new Set<string>();
    for (let n = 0; n < 12; n++) {
      v.company.act();
      said.add(v.company.shown().talk?.beat.says ?? "");
      v.company.leave();
    }
    expect(said.size).toBe(12);
    v.company.act();
    v.say(/another|see next|\?/);
    v.say(/see next/);
    v.say(/best part/);
    v.say(/Lead/);
    // He tells something as they go, with the way still shown.
    v.wait(6, v.along(theo, 2));
    const { aside, hint } = v.company.shown();
    expect(said.has(aside?.says ?? "")).toBe(false);
    expect(hint?.text).toMatch(/^[↑↗→↘↓↙←↖] To the Conservatoire, with Théo$/);
    // It stays until they have read it and close it. Then he is quiet for a while.
    v.wait(60);
    expect(v.company.shown().aside).toBe(aside);
    expect(v.company.leave()).toBe(true);
    expect(v.company.shown().aside).toBeNull();
    expect(v.company.leave()).toBe(false);
    v.wait(5);
    expect(v.company.shown().aside).toBeNull();
    v.wait(6);
    const second = v.company.shown().aside;
    expect(second?.says).toBeTruthy();
    expect(second?.says).not.toBe(aside?.says);
    // Or they ask on, and he answers that.
    v.company.act();
    const [answer] = rumours(ownerOf(worlds[1]?.city ?? RICH), "guest", "girl").filter((g) => g.says === second?.says); // prettier-ignore
    expect(v.company.shown().talk?.beat.says).toBe(answer?.then);
    expect(v.company.shown().aside).toBeNull();
    v.say(/Lead on/);
    v.wait(1);
    expect(theo.doing).toBe("going");
  });

  it("leaves a line open for as long as it takes to read, even if they run past", () => {
    const v = visit();
    const { theo } = v.company;
    v.wait(4, v.after(theo));
    v.company.act();
    const says = v.company.shown().talk?.beat.says ?? "";
    expect(says).toBeTruthy();
    v.you.x += 9;
    v.wait(1.5);
    expect(v.company.shown().talk?.beat.says).toBe(says);
    v.wait(2.5 + says.length / 17);
    expect(v.company.shown().talk).toBeNull();
    // Standing by, it stays until it is closed.
    v.you.x -= 9;
    v.wait(1);
    v.company.act();
    v.wait(120);
    expect(v.company.shown().talk).not.toBeNull();
    expect(v.company.leave()).toBe(true);
    expect(v.company.shown().talk).toBeNull();
  });

  it("finds another way for whoever ends up in a corner beside it", () => {
    // Beside the bridge, below its railing: the way is a few steps off, through a wall.
    for (const corner of [
      [-4.2, 48.1],
      [-9, 49],
      [2.5, 46.5],
      [-14, 47],
    ] as const) {
      const v = visit();
      const { theo } = v.company;
      v.wait(4, v.after(theo));
      v.company.act();
      v.say(/best part/);
      v.say(/Lead/);
      [v.you.x, v.you.z] = v.you.streets.nearest([...corner]);
      v.wait(80, v.along(theo));
      expect(theo.doing, corner.join()).toBe("there");
    }
  });

  it("the best part is the Conservatoire, and he leads there first", () => {
    const v = visit();
    const { theo } = v.company;
    v.wait(4, v.after(theo));
    v.company.act();
    v.say(/best part/);
    v.say(/Lead/);
    expect(v.company.stop?.kind).toBe("gallery");
    v.wait(80, v.along(theo));
    expect(theo.doing).toBe("there");
    v.say(/Let me see/);
    expect(v.went).toEqual(["conservatoire"]);
  });

  it("asks once whose city it is, and its mayor is greeted as one from then on", () => {
    const [w] = worlds;
    if (!w) throw new Error("no city");
    const hers = { ...w, city: visited(w.city, "Someone") };
    const v = visit(hers);
    v.wait(2);
    expect(v.company.shown().hint?.text).toMatch(/Is that the mayor\?/);
    v.company.act();
    expect(v.company.shown().talk?.beat.says).toMatch(/It says Someone all over this city/);
    v.say(/That is me/);
    expect(v.company.shown().talk?.beat.says).toMatch(/you are the MAYOR! Three concert halls to your name/); // prettier-ignore
    const m = v.saved.at(-1) ?? STRANGERS;
    expect(m.mayorOf).toEqual(["someone"]);
    const later = visit(hers, m);
    later.wait(4, later.after(later.company.theo));
    later.company.act();
    expect(later.company.shown().talk?.beat.says).toMatch(/^Mayor! /);
    // In somebody else's city they are asked again.
    const other = visit({ ...w, city: visited(w.city, "else") }, { ...m, met: true });
    other.wait(2);
    other.company.act();
    expect(other.company.shown().talk?.beat.says).toMatch(/It says else all over/);
    other.say(/only visiting/);
    expect(other.company.shown().talk?.beat.says).toMatch(/The mayor here is else/);
  });

  it("whoever walks in at the bandstand meets Margot, who walks them to the Conservatoire", () => {
    const v = visit();
    const { margot } = v.company;
    const kiosk = v.company.lots.find((l) => l.kind === "bandstand");
    if (!margot || !kiosk) throw new Error("no bandstand");
    const at = (out: number) => {
      const d = VENUE.d / 2 + out;
      [v.you.x, v.you.z] = fromLocal(kiosk, 0, d);
    };
    at(13);
    v.wait(2);
    expect(v.company.shown().hint?.text).toMatch(/That is not all of it!/);
    at(0.5);
    v.wait(0.1);
    // Again and again as they walk on: she says it once, and nobody is thrown out of the city.
    for (let k = 0; k < 5; k++) expect(v.company.receive()).toBe(true);
    expect(v.company.shown().talk?.beat.says).toMatch(/^"That is it\?"/);
    v.company.leave();
    expect(v.company.receive()).toBe(true);
    expect(v.company.shown().talk).toBeNull();
    v.company.act();
    v.say(/good part/);
    v.say(/Walk me/);
    expect(v.company.stop?.kind).toBe("gallery");
    // She is away now, so the bandstand opens as a page.
    v.wait(2.5, v.along(margot));
    expect(v.company.receive()).toBe(false);
    v.wait(80, v.along(margot));
    expect(margot.doing).toBe("there");
    expect(v.saved.at(-1)?.told.some((t) => t.startsWith("gallery:"))).toBe(true);
    // And on to him, for the rest of the city.
    v.say(/rest of the city/);
    v.say(/Théo/);
    expect(v.went).toHaveLength(1);
    Object.assign(v.you, v.went[0]);
    v.wait(0.2);
    expect(v.company.shown().talk?.beat.says).toMatch(/I am Théo/);
    expect(v.company.shown().talk?.beat.answers.map((a) => a.say)).not.toContain("The best part first."); // prettier-ignore
  });

  it("somebody who has found the Conservatoire alone is not sent there again", () => {
    const v = visit();
    const lot = v.company.lots.find((l) => l.kind === "conservatoire");
    if (!lot || !v.company.margot) throw new Error("no Conservatoire");
    v.company.entered(lot);
    expect(v.saved.at(-1)?.told).toHaveLength(1);
    v.company.entered(lot);
    expect(v.saved).toHaveLength(1);
    expect(v.company.calls(v.company.margot)).toBe(false);
  });

  it("she walks to the fountain with them, slowly, and has something to say there", () => {
    const v = visit(undefined, talked(told(talked(talked(STRANGERS, "boy"), "girl"), "girl", "sibling"), "boy")); // prettier-ignore
    const { colette } = v.company;
    v.wait(8, v.after(colette, 2));
    v.company.act();
    v.say(/Walk with me/);
    v.say(/Slowly/);
    expect(v.company.shown().hint?.text).toMatch(/To the fountain, with Colette$/);
    let fastest = 0;
    const walk = v.along(colette, 3);
    v.wait(60, () => {
      walk();
      if (v.company.shown().aside) v.company.leave();
      if (colette.doing === "going") fastest = Math.max(fastest, colette.speed);
    });
    expect(colette.doing).toBe("there");
    // She keeps to their pace. She does not run.
    expect(fastest).toBeLessThan(3 * 1.3 + 0.8);
    v.company.act();
    expect(v.company.shown().talk?.beat.says).toMatch(/A fountain, a sunset/);
  });

  it("on the way she makes them afraid of La Diva, and then says what she thinks of her", () => {
    const strolls = (fallen = false) => {
      const v = visit(undefined, talked(told(talked(talked(STRANGERS, "boy"), "girl"), "girl", "sibling"), "boy")); // prettier-ignore
      v.you.fallen = fallen;
      v.wait(8, v.after(v.company.colette, 2));
      v.company.act();
      v.say(/Walk with me/);
      v.say(/Slowly/);
      const walk = v.along(v.company.colette, 4);
      v.wait(40, () => {
        if (!v.company.shown().aside) walk();
      });
      return v;
    };
    const v = strolls();
    expect(v.company.shown().aside).toMatchObject({ who: "colette", asks: "And then?" });
    expect(v.company.shown().aside?.says).toMatch(/That is La Diva.*she COMES/);
    expect(Math.hypot(v.you.x - MEMORIAL.x, v.you.z - MEMORIAL.z)).toBeLessThan(14);
    v.company.leave();
    v.wait(2);
    expect(v.company.shown().aside?.says).toMatch(/unpopular opinion\? I ADMIRE her/);
    v.company.leave();
    v.wait(60, v.along(v.company.colette, 4));
    expect(v.company.colette.doing).toBe("there");
    expect(v.company.shown().aside).toBeNull();

    // Whoever asks hears it in the talk, and not a second time after it.
    const curious = strolls();
    curious.company.act();
    curious.say(/scared/);
    expect(curious.company.shown().talk?.beat.says).toMatch(/I ADMIRE her/);
    curious.say(/strange/);
    curious.say(/Keep walking/);
    curious.wait(4);
    expect(curious.company.shown().aside).toBeNull();

    // While La Diva is in the city there is no statue to be afraid of.
    expect(strolls(true).company.shown().aside?.says).toMatch(/Mind the pieces/);
  });

  it("they run from La Diva and are back when she has passed, with something to say", () => {
    const v = visit();
    const { theo } = v.company;
    v.wait(4, v.after(theo));
    v.company.act();
    let scared = false;
    v.you.scare = ([x], seed) => {
      if (scared || seed !== 3 || Math.abs(x - theo.x) > 0.01) return null;
      scared = true;
      return { at: v.you.t, way: [1, 0], far: 14, back: v.you.t + 5 };
    };
    const was = theo.x;
    v.wait(2);
    expect(v.company.shown().talk).toBeNull();
    expect(theo.x - was).toBeGreaterThan(8);
    expect(v.company.shown().hint?.text).toMatch(/Run!/);
    v.wait(9);
    expect(theo.x).toBeCloseTo(was);
    v.company.act();
    expect(v.company.shown().talk?.beat.says).toMatch(/The SHOE/);
  });

  it("they are alarmed once as she comes by, not again and again, and never by what is over", () => {
    const step = (land: number, x: number) =>
      ({ lift: land - 0.8, land, to: [x, 0] as XZ }) as never;
    const p = { treads: [step(10, 40), step(12, 20), step(14, 5), step(16, 20)], breaks: 2 };
    const here: XZ = [0, 0];
    expect(alarm(p, here, 1.9)).toBeNull();
    expect(alarm(p, here, 11)).toBeNull();
    // The one that lands five metres away: seen coming, and they stay away until it is past.
    expect(alarm(p, here, 13)).toBeCloseTo(17);
    expect(alarm(p, here, 14)).toBeNull();
    // Her stomp in the plaza is heard only once it has happened.
    const plaza: XZ = [MEMORIAL.x + 10, MEMORIAL.z];
    expect(alarm({ treads: [], breaks: 13.8 }, plaza, 13.7)).toBeNull();
    expect(alarm({ treads: [], breaks: 13.8 }, plaza, 14)).toBeCloseTo(18.15);
  });

  it("tells the page only when something it shows has changed", () => {
    const v = visit();
    let told = 0;
    v.company.subscribe(() => told++);
    v.wait(5);
    expect(told).toBeLessThan(2);
  });
});
