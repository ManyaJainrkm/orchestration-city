import { describe, expect, it } from "vitest";
import { SWATCHES } from "../src/city/palette.ts";
import {
  VISITOR_ANIMATIONS,
  VISITOR_H,
  VISITOR_W,
  drawVisitor,
  visitorSheet,
} from "../src/city/visitorArt.ts";

const ALL = VISITOR_ANIMATIONS.flatMap((a) =>
  a.frames.map((fr, i) => ({ name: `${a.name} ${String(i + 1)}`, ...fr })),
);

/** The opaque pixels of one frame as a string, one character per pixel. */
const mask = (px: Uint8Array) =>
  Array.from({ length: VISITOR_W * VISITOR_H }, (_, i) => (px[i * 4 + 3] ? "#" : ".")).join("");

/** The lowest row with any opaque pixel. */
function lowest(px: Uint8Array): number {
  for (let y = VISITOR_H - 1; y >= 0; y--)
    for (let x = 0; x < VISITOR_W; x++) if (px[(y * VISITOR_W + x) * 4 + 3]) return y;
  return -1;
}

describe("the visitor sheet", () => {
  const sheet = visitorSheet();

  it("has at least fifteen frames, one animation per row", () => {
    expect(ALL.length).toBeGreaterThanOrEqual(15);
    expect(sheet.frames).toHaveLength(ALL.length);
    expect(sheet.rows).toBe(VISITOR_ANIMATIONS.length);
    expect(sheet.width).toBe(sheet.columns * VISITOR_W);
    expect(sheet.height).toBe(sheet.rows * VISITOR_H);
  });

  it("draws her in every frame", () => {
    for (const fr of ALL) expect(mask(drawVisitor(fr.pose)).includes("#"), fr.name).toBe(true);
  });

  it("keeps her feet on the floor, or at most two pixels off it mid stride", () => {
    for (const fr of ALL) {
      const px = drawVisitor(fr.pose);
      const inAir = fr.pose.legs.every((l) => l.lift > 0);
      if (inAir) expect(lowest(px), fr.name).toBeGreaterThanOrEqual(VISITOR_H - 3);
      else expect(lowest(px), fr.name).toBe(VISITOR_H - 1);
    }
  });

  it("moves in every run frame: no two frames of a run cycle are the same", () => {
    for (const anim of VISITOR_ANIMATIONS.filter((a) => a.name.startsWith("run"))) {
      const masks = anim.frames.map((fr) => mask(drawVisitor(fr.pose)));
      expect(new Set(masks).size, anim.name).toBe(masks.length);
    }
  });

  it("has the poses the spec asks for", () => {
    const names = VISITOR_ANIMATIONS.map((a) => a.name);
    for (const n of ["idle", "run", "run-back-left", "run-back-right", "run-side", "stop", "turn"])
      expect(names).toContain(n);
    expect(VISITOR_ANIMATIONS.find((a) => a.name === "idle")?.frames).toHaveLength(2);
    const run = VISITOR_ANIMATIONS.find((a) => a.name === "run")?.frames.length ?? 0;
    expect(run).toBeGreaterThanOrEqual(6);
    expect(run).toBeLessThanOrEqual(8);
  });

  it("uses only the city palette", () => {
    const allowed = new Set(SWATCHES.map((h) => h.slice(1)));
    for (let i = 0; i < sheet.data.length; i += 4) {
      if (!sheet.data[i + 3]) continue;
      const hex = [sheet.data[i], sheet.data[i + 1], sheet.data[i + 2]]
        .map((v) => (v ?? 0).toString(16).padStart(2, "0"))
        .join("");
      expect(allowed.has(hex), hex).toBe(true);
    }
  });

  it("mirrors the back-right run for the back-left run", () => {
    const right = VISITOR_ANIMATIONS.find((a) => a.name === "run-back-right")?.frames[0];
    const left = VISITOR_ANIMATIONS.find((a) => a.name === "run-back-left")?.frames[0];
    if (!right || !left) throw new Error("missing run");
    const r = drawVisitor(right.pose);
    const l = drawVisitor(left.pose);
    for (let y = 0; y < VISITOR_H; y++)
      for (let x = 0; x < VISITOR_W; x++)
        expect(l[(y * VISITOR_W + x) * 4 + 3]).toBe(r[(y * VISITOR_W + VISITOR_W - 1 - x) * 4 + 3]);
  });

  it("draws the same sheet every time", () => {
    expect(visitorSheet().data).toEqual(sheet.data);
  });
});
