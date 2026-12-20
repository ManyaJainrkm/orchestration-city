import { describe, expect, it } from "vitest";
import { Box3, Matrix4, Vector3 } from "three";
import { activityPose, placement, Rig, type Activity, type Model } from "../src/city/characters.ts";
import { CAST, cast, PASSERS_BY, sceneName, visitorPose } from "../src/city/cast.ts";
import { HEAD_HEIGHT, VISITOR_SKELETON, visitorFigure } from "../src/city/visitorFigure.ts";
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
    for (const member of CAST) {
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

  it("gives her a finite pose while running", () => {
    const pose = visitorPose(new VisitorAnimator().update({ dt: 0.1, speed: 3, turning: 0 }));
    for (const r of Object.values(pose.angles))
      for (const v of r) expect(Number.isFinite(v)).toBe(true);
  });
});

describe("the visitor's figure", () => {
  const parts = visitorFigure();
  /** Every vertex of her standing figure, in the world. */
  const standing = () => {
    const rig = new Rig(VISITOR_SKELETON);
    rig.pose(activityPose("stand", 0, 0), placement(0, 0, 0, 0, 1));
    const box = new Box3();
    const byBone = new Map<string, Box3>();
    for (const p of parts) {
      const b = p.geometry.clone().applyMatrix4(rig.bones.get(p.bone) ?? new Matrix4());
      b.computeBoundingBox();
      if (b.boundingBox) {
        box.union(b.boundingBox);
        byBone.set(p.bone, b.boundingBox.clone());
      }
    }
    return { box, byBone };
  };

  it("is a smooth solid on every bone she moves with, with finite vertices", () => {
    const bones = new Set(parts.map((p) => p.bone));
    for (const b of ["head", "tail", "chest", "hips", "armL", "foreR", "thighL", "shinR"])
      expect(bones.has(b as never), b).toBe(true);
    for (const p of parts) {
      const pos = p.geometry.getAttribute("position");
      // Rounded parts are made of many small faces, never a handful of box sides.
      expect(pos.count, p.bone).toBeGreaterThan(300);
      for (let i = 0; i < pos.count; i++) expect(Number.isFinite(pos.getY(i))).toBe(true);
      expect(p.geometry.getAttribute("color").count).toBe(pos.count);
    }
  });

  it("stands on the ground with chibi proportions: about 3.5 heads tall", () => {
    const { box, byBone } = standing();
    expect(box.min.y).toBeGreaterThan(-0.02);
    expect(box.min.y).toBeLessThan(0.02);
    const height = box.max.y - box.min.y;
    expect(height).toBeGreaterThan(1.35);
    expect(height).toBeLessThan(1.65);
    expect(byBone.get("head")).toBeDefined();
    // Heads are counted chin to crown, as the guide counts them.
    expect(height / HEAD_HEIGHT).toBeGreaterThan(3.4);
    expect(height / HEAD_HEIGHT).toBeLessThan(4.1);
  });

  it("carries the guide's bow on her head and the backpack behind her", () => {
    const red = (bone: string) =>
      parts.some((p) => {
        if (p.bone !== bone) return false;
        const c = p.geometry.getAttribute("color");
        for (let i = 0; i < c.count; i++) if (c.getX(i) > 0.35 && c.getY(i) < 0.06) return true;
        return false;
      });
    expect(red("head")).toBe(true);
    const chest = parts.find((p) => p.bone === "chest");
    chest?.geometry.computeBoundingBox();
    expect(chest?.geometry.boundingBox?.min.z ?? 0).toBeLessThan(-0.22);
  });
});

describe("the cast's scenes", () => {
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
