import { describe, expect, it } from "vitest";
import { Matrix4, Vector3 } from "three";
import { activityPose, placement, Rig, type Activity, type Model } from "../src/city/characters.ts";
import { CAST, cast, PASSERS_BY, sceneName, VISITOR_MODEL, visitorPose } from "../src/city/cast.ts";
import { VisitorAnimator } from "../src/city/visitorMotion.ts";

/** Every piece's centre in the world, for a model in a pose. */
function centres(model: Model, activity: Activity, time: number): Vector3[] {
  const rig = new Rig();
  rig.pose(activityPose(activity, time, time * 4), placement(0, 0, 0, 0, model.scale));
  const m = new Matrix4();
  return model.pieces.map((p) => new Vector3().setFromMatrixPosition(rig.matrix(p, m)));
}

/** The model's extent along each axis, in metres. */
function extent(points: Vector3[]): [number, number, number] {
  const lo = new Vector3(Infinity, Infinity, Infinity);
  const hi = new Vector3(-Infinity, -Infinity, -Infinity);
  for (const p of points) {
    lo.min(p);
    hi.max(p);
  }
  return [hi.x - lo.x, hi.y - lo.y, hi.z - lo.z];
}

describe("the people of the city", () => {
  it("has at least eight distinct walkers, each a different model", () => {
    const walkers = CAST.filter((c) => c.activity === "walk" || c.activity === "cycle");
    expect(walkers.length).toBeGreaterThanOrEqual(8);
    const shapes = new Set(walkers.map((w) => JSON.stringify(w.model.pieces.map((p) => p.colour))));
    expect(shapes.size).toBe(walkers.length);
    for (const name of PASSERS_BY) expect(cast(name).activity).toBe("walk");
  });

  it("builds every figure as solid 3D pieces with depth, never a flat card", () => {
    for (const member of [
      ...CAST,
      { name: "visitor", model: VISITOR_MODEL, activity: "stand" as const },
    ]) {
      for (const p of member.model.pieces) {
        if (p.shape === "shadow") continue;
        // Every solid piece has thickness on all three axes.
        expect(Math.min(...p.size), `${member.name} ${p.bone}`).toBeGreaterThan(0);
      }
      const [w, h, d] = extent(centres(member.model, member.activity, 0.3));
      expect(h, member.name).toBeGreaterThan(0.8);
      expect(w, member.name).toBeGreaterThan(0.15);
      expect(d, member.name).toBeGreaterThan(0.05);
    }
  });

  it("poses every activity to finite, repeatable matrices", () => {
    const activities: Activity[] = [
      "walk",
      "stand",
      "talk",
      "nod",
      "sit",
      "sip",
      "read",
      "play",
      "wave",
      "wait",
      "cycle",
      "browse",
    ];
    for (const a of activities) {
      const first = centres(cast("beret-girl").model, a, 1.7);
      const again = centres(cast("beret-girl").model, a, 1.7);
      for (const [i, p] of first.entries()) {
        expect(Number.isFinite(p.x + p.y + p.z), a).toBe(true);
        expect(p.distanceTo(again[i] ?? new Vector3()), a).toBe(0);
      }
    }
  });

  it("swings the legs in turn when walking", () => {
    const at = (t: number) => activityPose("walk", 0, t).angles;
    const a = at(0.5);
    expect(Math.sign(a.thighL?.[0] ?? 0)).toBe(-Math.sign(a.thighR?.[0] ?? 0));
  });

  it("seats sitters lower than standers", () => {
    expect(activityPose("sit", 0, 0).lift).toBeLessThan(activityPose("stand", 0, 0).lift);
  });
});

describe("the visitor's motion", () => {
  it("gaits up with speed, and the stride cycle matches the distance run", () => {
    const anim = new VisitorAnimator();
    let st = anim.update({ dt: 1 / 60, speed: 0, turning: 0 });
    for (let i = 0; i < 120; i++) st = anim.update({ dt: 1 / 60, speed: 5.2, turning: 0 });
    expect(st.gait).toBeGreaterThan(0.95);
    // One second at 5.2 m/s: the phase advances one cycle per stride (2 + 0.12 * speed metres).
    const before = st.phase;
    for (let i = 0; i < 60; i++) st = anim.update({ dt: 1 / 60, speed: 5.2, turning: 0 });
    const cycles = (st.phase - before) / (2 * Math.PI);
    expect(cycles).toBeCloseTo(5.2 / (2 + 0.12 * 5.2), 1);
  });

  it("settles to a stand and plays an idle variation after a few seconds", () => {
    const anim = new VisitorAnimator();
    let st = anim.update({ dt: 1 / 60, speed: 5.2, turning: 0 });
    for (let i = 0; i < 600; i++) st = anim.update({ dt: 1 / 60, speed: 0, turning: 0 });
    expect(st.gait).toBeLessThan(0.01);
    let moved = false;
    for (let i = 0; i < 60 * 8; i++) {
      st = anim.update({ dt: 1 / 60, speed: 0, turning: 0 });
      if (st.gesture !== "none" || Math.abs(st.headYaw) > 0.1) moved = true;
    }
    expect(moved).toBe(true);
  });

  it("gives her the sheet's ponytail, red bow and backpack, and a finite pose", () => {
    const pieces = VISITOR_MODEL.pieces;
    expect(pieces.some((p) => p.bone === "tail2")).toBe(true);
    expect(pieces.some((p) => p.bone === "tail" && p.colour === "#ae3b41")).toBe(true);
    expect(pieces.filter((p) => p.bone === "chest" && p.at[2] < -0.15).length).toBeGreaterThan(3);
    const pose = visitorPose(new VisitorAnimator().update({ dt: 0.1, speed: 3, turning: 0 }));
    for (const r of Object.values(pose.angles))
      for (const v of r) expect(Number.isFinite(v)).toBe(true);
  });

  it("casts anyone for a scene by activity and seed, the same person every time", () => {
    const activities: Activity[] = [
      "sit",
      "sip",
      "read",
      "talk",
      "nod",
      "wave",
      "browse",
      "wait",
      "play",
      "stand",
    ];
    const seen = new Set<string>();
    for (const activity of activities)
      for (let seed = 0; seed < 40; seed++) {
        const name = sceneName(activity, seed);
        const m = cast(name);
        expect(m.activity).toBe(activity);
        expect(cast(name)).toBe(m);
        seen.add(name);
      }
    // Many different people, not one look repeated.
    expect(seen.size).toBeGreaterThan(100);
    expect(sceneName("sip", -3)).toMatch(/^sip:\d+$/);
    // What they hold suits what they do.
    const empty = cast(sceneName("sit", 4)).model.pieces.length;
    expect(cast(sceneName("sip", 4)).model.pieces.length).toBeGreaterThan(empty);
    expect(cast(sceneName("play", 4)).model.pieces.length).toBeGreaterThan(empty);
  });

  it("has waiters, vendors and children among its people", () => {
    for (const name of ["waiter", "vendor", "child", "parent", "student", "artist", "grandmother"])
      expect(cast(name).model.pieces.length).toBeGreaterThan(10);
    expect(cast("child").model.scale).toBeLessThan(0.7);
    for (const p of PASSERS_BY) expect(CAST.some((c) => c.name === p)).toBe(true);
  });
});
