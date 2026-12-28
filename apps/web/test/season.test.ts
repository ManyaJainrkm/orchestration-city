import { MeshLambertMaterial } from "three";
import { describe, expect, it } from "vitest";
import { animate } from "../src/city/motion.ts";
import { chosen, lying, seasonAt } from "../src/city/season.ts";
import { wintry } from "../src/city/snow.ts";

const at = (month: number, day: number, hour = 12) => new Date(2026, month - 1, day, hour);
/** Every five minutes of the days from one date on. */
const watch = (from: Date, days: number) =>
  Array.from({ length: days * 288 }, (_, i) => seasonAt(new Date(from.getTime() + i * 300_000)));

describe("the calendar", () => {
  it("snow gathers as winter comes, lies, and is gone in March", () => {
    expect(lying(at(10, 31))).toBe(0);
    expect(lying(at(12, 1))).toBeGreaterThan(0);
    expect(lying(at(12, 28))).toBeGreaterThan(0.75);
    expect(lying(at(1, 20))).toBe(1);
    expect(lying(at(3, 2))).toBeLessThan(0.45);
    expect(lying(at(3, 14))).toBe(0);
    expect(lying(at(7, 1))).toBe(0);
  });

  it("never jumps from one day to the next, not even at New Year or in a leap year", () => {
    for (const year of [2026, 2027, 2028])
      for (let d = 0; d < 366; d++) {
        const today = lying(new Date(year, 0, 1 + d));
        const tomorrow = lying(new Date(year, 0, 2 + d));
        expect(Math.abs(today - tomorrow)).toBeLessThan(0.05);
        // Only less of it from the middle of February on.
        if (d >= 41 && d < 300) expect(tomorrow).toBeLessThanOrEqual(today);
      }
  });

  it("showers pass now and then, in spring only", () => {
    const spring = watch(at(4, 1, 0), 30);
    const wet = spring.filter((s) => s.shower > 0).length / spring.length;
    expect(wet).toBeGreaterThan(0.06);
    expect(wet).toBeLessThan(0.18);
    for (const from of [at(1, 1, 0), at(6, 1, 0), at(9, 1, 0), at(12, 1, 0)])
      expect(watch(from, 28).every((s) => s.shower === 0)).toBe(true);
    expect(spring.every((s) => s.snow === 0 && s.flakes === 0)).toBe(true);
  });

  it("it snows now and then while snow lies, and not while it thaws in March", () => {
    const january = watch(at(1, 5, 0), 25);
    const snowing = january.filter((s) => s.flakes > 0).length / january.length;
    expect(snowing).toBeGreaterThan(0.15);
    expect(snowing).toBeLessThan(0.4);
    expect(watch(at(3, 1, 0), 30).every((s) => s.flakes === 0)).toBe(true);
    expect(watch(at(7, 1, 0), 10).every((s) => s.flakes === 0)).toBe(true);
  });

  it("whatever falls comes and goes gently, and is the same for everybody", () => {
    let last = seasonAt(at(4, 1, 0));
    for (let i = 1; i < 2880; i++) {
      const now = new Date(at(4, 1, 0).getTime() + i * 5000);
      const s = seasonAt(now);
      expect(Math.abs(s.shower - last.shower)).toBeLessThan(0.1);
      last = s;
    }
    expect(seasonAt(at(4, 1))).toEqual(seasonAt(at(4, 1)));
  });

  it("another season can be asked for", () => {
    expect(chosen("?season=spring")?.shower).toBe(1);
    expect(chosen("?perf&season=winter")?.snow).toBe(1);
    expect(chosen("?season=toString")).toBeNull();
    expect(chosen("")).toBeNull();
  });
});

describe("snow on a material", () => {
  const compile = (m: MeshLambertMaterial) => {
    const shader = {
      uniforms: {} as Record<string, unknown>,
      vertexShader: "#include <begin_vertex>\n#include <project_vertex>",
      fragmentShader: "#include <color_fragment>\n#include <alphamap_fragment>",
    };
    m.onBeforeCompile(shader as never, null as never);
    return shader;
  };

  it("lies over what the material already draws, once", () => {
    const m = animate(new MeshLambertMaterial(), "tiles");
    const plain = compile(m).fragmentShader;
    wintry(m, 0.5, true);
    wintry(m, 0.5, true);
    const { fragmentShader, vertexShader, uniforms } = compile(m);
    expect(fragmentShader).toContain(plain.slice(0, plain.indexOf("#include <alphamap_fragment>")));
    expect(fragmentShader.split("uSnow * 0.50")).toHaveLength(2);
    expect(vertexShader).toContain("vSnow = ");
    expect(Object.keys(uniforms).sort()).toEqual(["uShower", "uSnow", "uTime"]);
  });

  it("materials that differ do not share a program", () => {
    const [a, b, c] = [
      new MeshLambertMaterial(),
      animate(new MeshLambertMaterial(), "tiles"),
      animate(new MeshLambertMaterial(), "tiles"),
    ];
    wintry(a);
    wintry(b);
    wintry(c, 0.5);
    expect(new Set([a, b, c].map((m) => m.customProgramCacheKey())).size).toBe(3);
  });
});
