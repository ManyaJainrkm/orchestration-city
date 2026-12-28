import { describe, expect, it } from "vitest";
import { visitorPose, type VisitorState } from "../src/city/cast.ts";
import { VisitorAnimator } from "../src/city/visitorMotion.ts";
import { type Block, blocks, type Inline } from "../src/hall/markdown.ts";
import { linksFrom } from "../src/hall/pages.ts";
import {
  chanceOf,
  clearWay,
  ENTRY,
  freeSeats,
  fromSeat,
  isTaken,
  mayStand,
  nearestSeat,
  ROOM,
  seatPlan,
  STAGE,
} from "../src/hall/room.ts";

describe("taking a seat", () => {
  it("offers only free seats, each reached from a place one can stand", () => {
    const free = freeSeats();
    expect(free.length).toBeGreaterThan(12);
    for (const s of free) {
      expect(isTaken(s)).toBe(false);
      expect(mayStand(s.out.x, s.out.z)).toBe(true);
      // One step from the seat, or two: never across a neighbour.
      expect(Math.hypot(s.out.x - s.x, s.out.z - s.z)).toBeLessThan(1.1);
    }
  });

  it("still fills the house: most seats are taken", () => {
    const taken = seatPlan().filter(isTaken).length;
    expect(taken / seatPlan().length).toBeGreaterThan(0.4);
    for (const s of seatPlan()) expect(chanceOf(s)).toBeLessThan(1);
  });

  it("finds one within a few steps of the doors, and a straight way to it", () => {
    const near = nearestSeat(ENTRY);
    expect(near).toBeDefined();
    if (!near) return;
    expect(Math.hypot(near.out.x - ENTRY.x, near.out.z - ENTRY.z)).toBeLessThan(3);
    expect(clearWay(ENTRY, near.out)).toBe(true);
    // From the stage there is an edge in between.
    expect(clearWay({ x: 0, z: 0.6 }, near.out)).toBe(false);
  });

  it("sees the stage from every seat, from inside the room", () => {
    for (const s of freeSeats())
      for (const turn of [-0.7, 0, 0.7]) {
        const { eye, look } = fromSeat(s, turn);
        expect(Math.abs(eye[0])).toBeLessThan(ROOM.half);
        expect(eye[2]).toBeLessThan(ROOM.back);
        if (turn === 0) expect(look[2]).toBeLessThan(STAGE.front + 3.5);
      }
  });

  it("sits down and stands up smoothly", () => {
    const animator = new VisitorAnimator();
    const frame = (seated: boolean) =>
      animator.update({ dt: 1 / 60, speed: 0, turning: 0, seated, looking: 0.3 });
    const knee = (st: VisitorState) => visitorPose(st).angles.thighL?.[0] ?? 0;
    let last = knee(frame(false));
    const run = (seated: boolean) => {
      for (let i = 0; i < 90; i++) {
        const now = knee(frame(seated));
        expect(Math.abs(now - last)).toBeLessThan(0.12);
        last = now;
      }
      return last;
    };
    expect(run(true)).toBeCloseTo(-1.42, 1);
    expect(frame(true).sit).toBe(1);
    expect(run(false)).toBeCloseTo(0, 1);
  });
});

describe("the README, read safely", () => {
  const repo = { owner: "o", name: "r", commit: "c".repeat(40) };
  const read = (text: string) => blocks(text, linksFrom(repo));
  const words = (parts: readonly Inline[]): string =>
    parts
      .map((p) => ("text" in p ? p.text : p.kind === "picture" ? `<${p.alt}>` : words(p.children)))
      .join("");
  const links = (list: readonly Block[]): string[] => {
    const inside = (parts: readonly Inline[]): string[] =>
      parts.flatMap((p) =>
        p.kind === "link" ? [p.href] : "children" in p ? inside(p.children) : [],
      );
    return list.flatMap((b) => ("children" in b ? inside(b.children) : []));
  };

  it("draws headings, paragraphs, lists, code, quotes and tables", () => {
    const list = read(
      [
        "# Title",
        "Some **bold** and *soft* text with `code`",
        "on two lines.",
        "",
        "- one",
        "  - two",
        "1. first",
        "",
        "```ts",
        "const a = 1; // # not a heading",
        "```",
        "> said",
        "",
        "| a | b |",
        "|---|:-:|",
        "| 1 | `2` |",
        "",
        "---",
        "Second",
        "------",
      ].join("\n"),
    );
    expect(list.map((b) => b.kind)).toEqual([
      "heading",
      "para",
      "list",
      "code",
      "quote",
      "table",
      "rule",
      "heading",
    ]);
    const para = list[1];
    expect(para?.kind === "para" && words(para.children)).toBe(
      "Some bold and soft text with code on two lines.",
    );
    const code = list[3];
    expect(code?.kind === "code" && code.text).toBe("const a = 1; // # not a heading");
  });

  it("never lets a script, a tag or a strange address through", () => {
    const list = read(
      [
        "<script>alert(1)</script>",
        '<img src=x onerror="alert(1)" alt="a cat"> hello <b>there</b>',
        "",
        "[a](javascript:alert(1)) [b](data:text/html,x) [c](//evil.example) [d](../../etc)",
        "[e](https://example.com/x) [f](docs/Setup%20it.md) [g](#part) <https://two.example/>",
      ].join("\n"),
    );
    expect(JSON.stringify(list)).not.toMatch(/alert\(1\)<|<b>|onerror/);
    expect(links(list)).toEqual([
      "https://example.com/x",
      `https://github.com/o/r/blob/${repo.commit}/docs/Setup%2520it.md`,
      "https://two.example/",
    ]);
  });

  it("names pictures instead of loading them, and drops rows of badges", () => {
    const list = read(
      "[![CI](https://x.example/b.svg)](https://x.example) ![ok](b.svg)\n\nSee ![the city](a.png) here",
    );
    expect(list).toHaveLength(1);
    expect(list[0]?.kind === "para" && words(list[0].children)).toBe("See <the city> here");
  });

  it("finds addresses in running text and links by reference", () => {
    const list = read("Go to https://a.example/b_c_d. Or [here][x].\n\n[x]: https://b.example");
    expect(links(list)).toEqual(["https://a.example/b_c_d", "https://b.example"]);
    const p = list[0];
    expect(p?.kind === "para" && words(p.children)).toBe("Go to https://a.example/b_c_d. Or here.");
  });

  it("reads odd text without hanging or losing it", () => {
    const odd = "snake_case_name 2 * 3 * 4 [open ( `tick ** x\n".repeat(400);
    const started = performance.now();
    const list = read(odd);
    expect(performance.now() - started).toBeLessThan(1500);
    const text = list.map((b) => ("children" in b ? words(b.children) : "")).join(" ");
    expect(text.split("snake_case_name 2 * 3 * 4 [open (")).toHaveLength(401);
  });
});
