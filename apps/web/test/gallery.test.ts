import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { CityConfig, type City } from "@orchestration-city/schema";
import { describe, expect, it } from "vitest";
import { type Loop, picturesOf, type Print } from "../src/gallery/pictures.ts";
import {
  atDoors,
  before,
  corners,
  DOORS,
  ENTRY,
  hang,
  inside,
  mayStand,
  ROOM_FOR,
  SALON,
  SOFAS,
  step,
  WALLS,
  watch,
} from "../src/gallery/plan.ts";
import { poster } from "../src/gallery/poster.ts";
import { hexToRgb, SWATCHES } from "../src/city/palette.ts";
import { PerspectiveCamera, Vector3 } from "three";

const root = new URL("../../../", import.meta.url);
const loopDir = new URL("apps/web/src/gallery/loops/", root);
const loops = JSON.parse(readFileSync(new URL("loops.json", loopDir), "utf8")) as Record<
  string,
  Loop
>;
const config = CityConfig.parse(
  JSON.parse(readFileSync(new URL("config/city.config.json", root), "utf8")),
);

const ci = { state: "no-ci" } as const;
const commits = [{ commit: "a".repeat(40), at: "2026-01-01T00:00:00Z" }];
const note = (name: string, live: string | null = null) => ({
  owner: "me",
  name,
  description: null,
  live,
  languages: ["Java"],
  ci,
  ownerCommits: commits,
  allCommits: 1,
  pushedAt: null,
});
const card = (name: string, live: string | null = null) => ({
  owner: "me",
  name,
  ownership: "own" as const,
  commit: "b".repeat(40),
  stale: false,
  summary: null,
  owned: null,
  capabilities: [],
  live,
  ci,
  activity: { commitsInWindow: 0, windowDays: 30, orMore: false },
  code: {
    analyzedFiles: 1,
    failedFiles: 0,
    skippedFiles: 0,
    unreadFiles: 0,
    lines: 1,
    ownerLines: 1,
    templateLines: 0,
  },
  files: [],
  links: [],
  languages: [],
  evidence: [],
});
const city: City = {
  siteVersion: 1,
  incidents: { record: [], summons: [], failingDays: 3 },
  visitor: null,
  halls: [{ id: "h", title: "H", repos: [card("a"), card("b", "https://b.example/")] }],
  classified: [],
  forgotten: [],
  conservatoire: [note("c", "https://c.example/"), note("d")],
  bandstand: [
    { ...note("e"), upstream: { owner: "them", name: "e" }, branchCommits: [], pulls: [] },
  ],
};
const film = (url: string): Loop => ({ url, filmedOn: "2026-12-21", seconds: 8 });

describe("what hangs in the gallery", () => {
  it("shows every project once, films first in the films' order", () => {
    const all = picturesOf(city, {
      "me/c": film("https://c.example/"),
      "me/b": film("https://b.example/"),
    });
    expect(all.map((p) => p.name)).toEqual(["c", "b", "a", "d", "e"]);
    expect(all.map((p) => p.about.kind)).toEqual(["room", "hall", "hall", "room", "fork"]);
  });

  it("does not show a film of an address the project no longer has", () => {
    const all = picturesOf(city, {
      "me/b": film("https://old.example/"),
      "me/a": film("https://a/"),
    });
    expect(all.every((p) => p.loop === null)).toBe(true);
    expect(all).toHaveLength(5);
  });
});

describe("the projects' own posters", () => {
  const dir = new URL("apps/web/src/gallery/prints/", root);
  const prints = JSON.parse(readFileSync(new URL("prints.json", dir), "utf8")) as Record<
    string,
    Print
  >;

  it("hang after the films and before the painted ones, unless there is a film", () => {
    const print = { width: 2, height: 3 };
    const all = picturesOf(
      city,
      { "me/c": film("https://c.example/") },
      { "me/d": print, "me/c": print },
    );
    expect(all.map((p) => p.name)).toEqual(["c", "d", "a", "b", "e"]);
    expect(all.map((p) => p.print)).toEqual([null, print, null, null, null]);
  });

  it("each have a picture of the size the list says, and no file is left over", () => {
    const wanted = Object.keys(prints).map((k) => `${k.replace("/", "__")}.png`);
    expect(readdirSync(dir).filter((f) => f.endsWith(".png"))).toEqual(wanted);
    for (const [key, { width, height }] of Object.entries(prints)) {
      const png = readFileSync(new URL(`${key.replace("/", "__")}.png`, dir));
      expect([png.readUInt32BE(16), png.readUInt32BE(20)], key).toEqual([width, height]);
      expect(png.length).toBeLessThan(2_000_000);
    }
  });
});

describe("the films", () => {
  it("are of the config's live addresses, in its order", () => {
    const live = config.live ?? {};
    expect(Object.keys(loops)).toEqual(Object.keys(live).filter((k) => k in loops));
    for (const [repo, loop] of Object.entries(loops)) expect(loop.url).toBe(live[repo]);
  });

  it("each have a video and a still, small enough for a phone, and no file is left over", () => {
    const wanted = Object.keys(loops).flatMap((k) =>
      ["mp4", "jpg"].map((e) => `${k.replace("/", "__")}.${e}`),
    );
    for (const f of wanted) {
      expect(existsSync(new URL(f, loopDir)), f).toBe(true);
      expect(statSync(new URL(f, loopDir)).size, f).toBeLessThan(2_000_000);
    }
    expect(
      readdirSync(loopDir)
        .filter((f) => /\.(mp4|jpg)$/.test(f))
        .sort(),
    ).toEqual(wanted.sort());
  });
});

describe("the hanging", () => {
  it("finds every picture a place on its wall, clear of its neighbours and the doors", () => {
    // -1: only pages and painted posters. Otherwise one project's own tall poster among them.
    const layouts = [-1, 3, 5, 6, 7, 12, ROOM_FOR - 1].flatMap((tall) =>
      Array.from({ length: ROOM_FOR + 4 }, (_, n) => ({ n, tall })),
    );
    for (const { n, tall } of layouts) {
      const spots = hang(n, (k) => (k === tall ? 2 / 3 : undefined));
      const poster = spots[tall];
      if (poster) expect(poster.w / poster.h).toBeCloseTo(2 / 3, 9);
      expect(spots).toHaveLength(Math.min(n, ROOM_FOR));
      spots.forEach((s, i) => {
        expect(Math.abs(s.x) + s.w / 2 + 0.2).toBeLessThan(WALLS[s.wall].w / 2);
        expect(s.at[1] - s.h / 2).toBeGreaterThan(1.3);
        expect(s.at[1] + s.h / 2 + 0.3).toBeLessThan(SALON.wall - 0.6);
        if (s.wall === "front") expect(Math.abs(s.x) - s.w / 2).toBeGreaterThan(DOORS);
        for (const o of spots.slice(0, i)) {
          if (o.wall !== s.wall) continue;
          const apart =
            Math.abs(o.x - s.x) >= (o.w + s.w) / 2 + 0.3 ||
            Math.abs(o.at[1] - s.at[1]) >= (o.h + s.h) / 2 + 0.3;
          expect(apart, `${String(n)} pictures, ${s.wall}`).toBe(true);
        }
      });
    }
  });

  it("hangs the first picture in the middle, opposite the doors", () => {
    expect(hang(1)[0]).toMatchObject({ wall: "back", x: 0, large: true });
  });
});

describe("stepping up to a picture", () => {
  const spots = hang(ROOM_FOR, (k) => (k === 6 || k === 8 ? 2 / 3 : undefined));
  const views = [
    { aspect: 1.25, free: { x0: 0.02, x1: 0.6, y0: 0.08, y1: 0.93 } },
    { aspect: 1.8, free: { x0: 0.02, x1: 0.72, y0: 0.08, y1: 0.93 } },
    { aspect: 0.7, free: { x0: 0.02, x1: 0.98, y0: 0.02, y1: 0.43 } },
  ];

  it("shows it straight on, whole, in the free part of the frame", () => {
    for (const { aspect, free } of views)
      for (const s of spots) {
        const v = before(s, 60, aspect, free);
        const camera = new PerspectiveCamera(60, aspect, 0.1, 100);
        camera.position.set(...v.eye);
        camera.lookAt(new Vector3(...v.look));
        camera.updateMatrixWorld();
        const [a, b] = corners(s).map((c) => new Vector3(...c).project(camera));
        const at = (p: Vector3 | undefined) =>
          [((p?.x ?? 9) + 1) / 2, (1 - (p?.y ?? 9)) / 2] as const;
        const [x0, y0] = at(a);
        const [x1, y1] = at(b);
        expect(x0).toBeGreaterThan(free.x0);
        expect(x1).toBeLessThan(free.x1);
        expect(y0).toBeGreaterThan(free.y0);
        expect(y1).toBeLessThan(free.y1);
        // A true rectangle: both corners are as far from the camera.
        expect(a?.z).toBeCloseTo(b?.z ?? 0, 5);
        expect(((x1 - x0) * aspect) / (y1 - y0)).toBeCloseTo(s.w / s.h, 3);
      }
  });

  it("keeps the camera in the room", () => {
    for (const { aspect, free } of views)
      for (const s of spots) {
        const { eye } = before(s, 60, aspect, free);
        expect(inside(eye[0], eye[2], 0.2), `${s.wall} ${String(aspect)}`).toBe(true);
        expect(eye[1]).toBeGreaterThan(0.2);
      }
  });
});

describe("walking in the gallery", () => {
  it("starts inside on the carpet and reaches the doors", () => {
    expect(mayStand(ENTRY.x, ENTRY.z)).toBe(true);
    let w = { ...ENTRY, heading: 0 };
    for (let k = 0; k < 200 && !atDoors(w); k++) w = step(w, 0.06, 0);
    expect(atDoors(w)).toBe(true);
  });

  it("stays behind the ropes, clear of the sofas and the people", () => {
    for (const s of SOFAS) expect(mayStand(s.x, s.z)).toBe(false);
    expect(mayStand(0, SALON.back + 0.8)).toBe(false);
    expect(mayStand(SALON.half - 0.6, 0)).toBe(false);
    expect(mayStand(0, -2)).toBe(true);
    expect(mayStand(0, -2, [{ x: 0.2, z: -2 }])).toBe(false);
  });

  it("keeps the camera inside the walls from everywhere, facing anywhere", () => {
    for (let x = -10; x <= 10; x += 1)
      for (let z = -7; z <= 7; z += 1) {
        if (!mayStand(x, z)) continue;
        for (let a = 0; a < 6.28; a += 0.5) {
          const { eye } = watch({ x, z, heading: a });
          expect(inside(eye[0], eye[2], 0.3)).toBe(true);
        }
      }
  });
});

describe("posters", () => {
  const colours = new Set(
    SWATCHES.map((c) =>
      hexToRgb(c)
        .map((v) => Math.round(v * 255))
        .join(),
    ),
  );

  it("are painted only in the palette, and the same every time", () => {
    for (let k = 0; k < 7; k++) {
      const a = poster(k, "LogisticRegression-Fairness", "Java", 90, 120);
      expect(a.data).toEqual(poster(k, "LogisticRegression-Fairness", "Java", 90, 120).data);
      for (let i = 0; i < a.data.length; i += 4)
        if (!colours.has([a.data[i], a.data[i + 1], a.data[i + 2]].join()) || a.data[i + 3] !== 255)
          throw new Error(`poster ${String(k)}: pixel ${String(i / 4)} is not a palette colour`);
    }
  });

  it("has the name on it: another name is another poster", () => {
    expect(poster(0, "setu", "Java", 90, 120).data).not.toEqual(
      poster(0, "venn", "Java", 90, 120).data,
    );
  });
});
