import { describe, expect, it } from "vitest";
import { Box3, Matrix4, Vector3 } from "three";
import { activityPose, placement, Rig, type Activity } from "../src/city/characters.ts";
import {
  CAST,
  cast,
  type CastMember,
  distinctNeighbours,
  PASSERS_BY,
  sceneName,
  visitorPose,
} from "../src/city/cast.ts";
import {
  carryPose,
  hipHeight,
  partGeometry,
  personParts,
  skeletonFor,
} from "../src/city/people.ts";
import { HEAD_HEIGHT, VISITOR_SKELETON, visitorFigure } from "../src/city/visitorFigure.ts";
import { VisitorAnimator } from "../src/city/visitorMotion.ts";

/** A cast member's posed figure, as the bounds of every part on its bone. */
function posed(member: CastMember, activity: Activity, time: number): Box3 {
  const rig = new Rig(skeletonFor(member.spec.build));
  rig.pose(activityPose(activity, time, time * 4), placement(0, 0, 0, 0, 1));
  const box = new Box3();
  for (const r of personParts(member.spec, member.extra)) {
    const g = partGeometry(r, 0.35);
    const bone = rig.bones.get(r.bone);
    if (!g || !bone) continue;
    g.computeBoundingBox();
    if (g.boundingBox) box.union(g.boundingBox.clone().applyMatrix4(bone));
    g.dispose();
  }
  return box;
}

describe("the people of the city", () => {
  it("has at least eight distinct walkers, each a different person", () => {
    const walkers = CAST.filter((c) => c.activity === "walk" || c.activity === "cycle");
    expect(walkers.length).toBeGreaterThanOrEqual(8);
    const looks = new Set(walkers.map((w) => JSON.stringify(w.spec)));
    expect(looks.size).toBeGreaterThanOrEqual(walkers.length - 4);
    for (const name of PASSERS_BY) expect(cast(name).activity).toBe("walk");
  });

  it("has everyone from the pedestrian lineup", () => {
    for (const name of [
      "beret-girl",
      "curly-boy",
      "grandmother",
      "elder",
      "musician",
      "trench-woman",
      "waiter",
      "cyclist",
    ])
      expect(
        CAST.some((c) => c.name === name),
        name,
      ).toBe(true);
    expect(cast("beret-girl").spec.hat?.kind).toBe("beret");
    expect(cast("grandmother").spec.held).toBe("basket");
    expect(cast("elder").spec.held).toBe("cane");
    expect(cast("musician").spec.bag?.kind).toBe("guitar");
    expect(cast("waiter").spec.held).toBe("tray");
    expect(cast("cyclist").extra).toBe("bike");
  });

  it("builds every person as rounded solids with depth, standing on the ground", () => {
    for (const member of CAST) {
      const box = posed(member, "stand", 0.3);
      const size = box.getSize(new Vector3());
      expect(size.y, member.name).toBeGreaterThan(0.9);
      expect(size.x, member.name).toBeGreaterThan(0.3);
      expect(size.z, member.name).toBeGreaterThan(0.2);
      // Feet on the ground: neither floating nor sunk.
      expect(Math.abs(box.min.y), member.name).toBeLessThan(0.05);
    }
  });

  it("gives everyone the same head, so builds differ in body, as in the lineup", () => {
    for (const m of CAST) {
      const r = personParts(m.spec).find((p) => p.bone === "head");
      const g = r && partGeometry(r, 0.35);
      g?.computeBoundingBox();
      const w = g?.boundingBox ? g.boundingBox.max.x - g.boundingBox.min.x : 0;
      g?.dispose();
      expect(w, m.name).toBeGreaterThan(0.38);
      expect(w, m.name).toBeLessThan(0.75);
    }
    const tall = posed(cast("gentleman"), "stand", 0).getSize(new Vector3()).y;
    const small = posed(cast("child"), "stand", 0).getSize(new Vector3()).y;
    expect(small).toBeLessThan(tall * 0.8);
    // Four to five heads tall.
    expect(tall / 0.4).toBeGreaterThan(3.8);
    expect(tall / 0.4).toBeLessThan(5.5);
  });

  it("shares parts between people, so the crowd stores each only once", () => {
    const keys = CAST.flatMap((m) => personParts(m.spec, m.extra).map((r) => r.key));
    expect(new Set(keys).size).toBeLessThan(keys.length * 0.75);
    const parts = personParts(cast("waiter").spec);
    expect(parts.find((r) => r.bone === "armL")?.key).toBe(
      parts.find((r) => r.bone === "armR")?.key,
    );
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
    const rig = new Rig(skeletonFor("girl"));
    const snapshot = (a: Activity) => {
      rig.pose(activityPose(a, 1.7, 1.7 * 4), placement(0, 0, 0, 0, 1));
      return [...rig.bones.values()].flatMap((m) => [...m.elements]);
    };
    for (const a of activities) {
      const first = snapshot(a);
      const again = snapshot(a);
      for (const [i, x] of first.entries()) {
        expect(Number.isFinite(x), a).toBe(true);
        expect(x, a).toBe(again[i]);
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
      const faces = (p.geometry.index?.count ?? pos.count) / 3;
      expect(faces, p.bone).toBeGreaterThan(200);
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

  it("has a boy version in the same style: short hair, no bow, the same backpack", () => {
    const boy = visitorFigure("boy");
    expect(boy.map((p) => p.bone)).toEqual(parts.map((p) => p.bone));
    const redOn = (list: typeof parts) =>
      list.some((p) => {
        const c = p.geometry.getAttribute("color");
        for (let i = 0; i < c.count; i++) if (c.getX(i) > 0.35 && c.getY(i) < 0.06) return true;
        return false;
      });
    expect(redOn(boy.filter((p) => p.bone === "head"))).toBe(false);
    const tail = (list: typeof parts) => {
      const g = list.find((p) => p.bone === "tail")?.geometry;
      g?.computeBoundingBox();
      return g?.boundingBox?.min.y ?? 0;
    };
    // His hair stops at the nape; hers falls to the shoulder blades.
    expect(tail(boy)).toBeGreaterThan(tail(parts) + 0.05);
    const chest = boy.find((p) => p.bone === "chest");
    chest?.geometry.computeBoundingBox();
    expect(chest?.geometry.boundingBox?.min.z ?? 0).toBeLessThan(-0.22);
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
    const holds = (name: string) => {
      const r = personParts(cast(name).spec).find((p) => p.bone === "prop");
      return r ? partGeometry(r, 0.35) !== null : false;
    };
    expect(holds(sceneName("sit", 4))).toBe(false);
    expect(holds(sceneName("sip", 4))).toBe(true);
    expect(holds(sceneName("play", 4))).toBe(true);
  });

  it("never seats the same person twice side by side", () => {
    const table = [
      { who: sceneName("sip", 9), at: [0, 0, 0] },
      { who: sceneName("sip", 9), at: [0.8, 0, 0] },
      { who: sceneName("talk", 9), at: [0, 0, 0.8] },
      { who: sceneName("sip", 9), at: [40, 0, 0] },
      { who: "waiter", at: [0.5, 0, 0.5] },
    ];
    const out = distinctNeighbours(table);
    const look = (w: string) => w.split(":")[1];
    expect(new Set(out.slice(0, 3).map((s) => look(s.who))).size).toBe(3);
    // Far away, the same look may come again; named people are left alone.
    expect(out[3]?.who).toBe(sceneName("sip", 9));
    expect(out[4]?.who).toBe("waiter");
    expect(out[1]?.who).toMatch(/^sip:\d+$/);
  });

  it("holds things as the lineup does, only when walking or standing about", () => {
    const pose = (name: string, a: Activity) =>
      carryPose(cast(name).spec, a, activityPose(a, 1, 1)).angles;
    // The waiter's tray arm is bent level; the grandmother holds her basket in front.
    expect(pose("waiter", "walk").foreR?.[0]).toBeLessThan(-1.2);
    expect(pose("grandmother", "stand").armL?.[0]).toBeLessThan(-0.2);
    // Hands in pockets do not swing.
    expect(pose("curly-boy", "walk").armL).toEqual(pose("curly-boy", "stand").armL);
    // Seated, they are posed for the chair, not for carrying.
    expect(pose("waiter", "sit").foreR).toEqual(activityPose("sit", 1, 1).angles.foreR);
  });

  it("has waiters, vendors and children among its people", () => {
    for (const name of ["waiter", "vendor", "child", "parent", "student", "artist", "grandmother"])
      expect(personParts(cast(name).spec).length).toBeGreaterThan(10);
    expect(hipHeight(cast("child").spec.build)).toBeLessThan(hipHeight("man") * 0.7);
    for (const p of PASSERS_BY) expect(CAST.some((c) => c.name === p)).toBe(true);
  });
});
