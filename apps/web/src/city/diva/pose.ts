/**
 * How La Diva is posed. A pose says where things should be (her hips, her soles, her
 * wrists, which way a palm faces) and the bones are worked out from that: a knee or an elbow
 * lies where a leg or an arm of its length has to bend. So a planted foot stays planted
 * whatever the rest of her does.
 *
 * Everything is in the stage's frame: metres at her modelled size, y = 0 at the quay's
 * paving, +z the way she faces when she sings. Hands are given from the hips, turned the way
 * the hips are turned but never tilted. Pure, apart from filling the skeleton's matrices.
 */
import { Bone, Euler, Matrix4, Quaternion, Skeleton, Vector3 } from "three";
import type { V3 } from "../figureKit.ts";
import { DIVA_BONES, type DivaBone, REST, type Side } from "./figure.ts";

/** A sole: where the point under the arch is, turned, and tipped (heel up is positive). */
export interface Sole {
  at: V3;
  yaw: number;
  tip: number;
}

/** A wrist, from the hips; which way the fingers and the palm look, and where the elbow goes. */
export interface Hand {
  at: V3;
  fingers: V3;
  palm: V3;
  elbow: V3;
}

/** Turns are [forward, to her left, to her right side], in radians. */
export interface DivaPose {
  hips: V3;
  turn: V3;
  chest: V3;
  neck: V3;
  head: V3;
  bun: V3;
  footL: Sole;
  footR: Sole;
  handL: Hand;
  handR: Hand;
  /** 0 shut to 1 wide open. */
  mouth: number;
  /** 0 shut to 1 as open as she ever bothers. */
  eyes: number;
}

const vec = (p: V3) => new Vector3(...p);
const rest = (b: DivaBone) => vec(REST[b]);
const apart = (a: DivaBone, b: DivaBone) => rest(a).distanceTo(rest(b));
const SPAN = {
  thigh: apart("thighL", "shinL"),
  shin: apart("shinL", "footL"),
  upper: apart("upperL", "foreL"),
  fore: apart("foreL", "handL"),
};
/** Hip to ankle with the knee almost straight. */
export const LEG = (SPAN.thigh + SPAN.shin) * 0.985;
export const ANKLE = REST.footL[1];

/** The turning part of a matrix from two directions: `along`, and `side` made square to it. */
function frame(along: Vector3, side: Vector3): Matrix4 {
  const a = along.clone().normalize();
  const s = side.clone().addScaledVector(a, -side.dot(a));
  // Straight along each other: any square direction will do.
  if (s.lengthSq() < 1e-8)
    s.set(a.y, a.z, a.x).addScaledVector(a, -(a.y * a.x + a.z * a.y + a.x * a.z));
  s.normalize();
  return new Matrix4().makeBasis(a, s, new Vector3().crossVectors(a, s));
}

/** The joint between two lengths that reach from `from` to `to`, bent toward `pole`. */
export function bend(from: Vector3, to: Vector3, a: number, b: number, pole: Vector3) {
  const line = to.clone().sub(from);
  const far = Math.max(Math.abs(a - b) * 1.01, Math.min((a + b) * 0.9995, line.length()));
  line.normalize();
  const along = (a * a - b * b + far * far) / (2 * far);
  const out = pole.clone().addScaledVector(line, -pole.dot(line)).normalize();
  const joint = from
    .clone()
    .addScaledVector(line, along)
    .addScaledVector(out, Math.sqrt(Math.max(0, a * a - along * along)));
  return { joint, end: from.clone().addScaledVector(line, far), pole: out };
}

const turned = ([pitch, yaw, roll]: V3) =>
  new Matrix4().makeRotationFromQuaternion(
    new Quaternion().setFromEuler(new Euler(pitch, yaw, roll, "YXZ")),
  );

/** Ball and heel of the shoe, forward of the point under the arch: what a foot tips over. */
const BALL = 0.1;
const HEEL = -0.078;

export class DivaRig {
  readonly bones = DIVA_BONES.map((name) => {
    const b = new Bone();
    b.name = name;
    b.matrixAutoUpdate = false;
    b.matrixWorldAutoUpdate = false;
    return b;
  });
  // The matrices already go from rest to pose, so nothing has to be undone first.
  readonly skeleton = new Skeleton(
    this.bones,
    this.bones.map(() => new Matrix4()),
  );
  /** Where each joint is, for tests and for what drips off her. */
  readonly joints = {} as Record<DivaBone, Vector3>;

  #set(bone: DivaBone, at: Vector3, turn: Matrix4) {
    const m = this.bones[DIVA_BONES.indexOf(bone)]?.matrixWorld;
    m?.copy(turn)
      .setPosition(at)
      .multiply(new Matrix4().makeTranslation(rest(bone).negate()));
    this.joints[bone] = at;
  }

  /** A bone on the end of another, turned a little further. */
  #hang(bone: DivaBone, parent: DivaBone, turn: Matrix4, by: V3 = [0, 0, 0]): Matrix4 {
    const from = rest(bone).sub(rest(parent)).applyMatrix4(turn);
    const next = turn.clone().multiply(turned(by));
    this.#set(bone, this.joints[parent].clone().add(from), next);
    return next;
  }

  pose(p: DivaPose) {
    const hips = turned(p.turn);
    this.#set("hips", vec(p.hips), hips);
    const chest = this.#hang("chest", "hips", hips, p.chest);
    const neck = this.#hang("neck", "chest", chest, p.neck);
    const head = this.#hang("head", "neck", neck, p.head);
    this.#hang("bun", "head", head, p.bun);
    // Eyes and mouth are not turned but pressed flat or stretched.
    const lid = head.clone().scale(new Vector3(1, 0.04 + 0.96 * p.eyes, 1));
    this.#hang("eyes", "head", head);
    this.#set("eyes", this.joints.eyes, lid);
    const lips = head.clone().scale(new Vector3(1 - 0.22 * p.mouth, 1 + 2.6 * p.mouth, 1));
    this.#hang("mouth", "head", head);
    this.#set("mouth", this.joints.mouth, lips);

    const heading = turned([0, p.turn[1], 0]);
    for (const side of ["L", "R"] as const) {
      this.#leg(side, p[`foot${side}`], hips);
      this.#arm(side, p[`hand${side}`], chest, heading, vec(p.hips));
    }
  }

  #leg(side: Side, sole: Sole, hips: Matrix4) {
    const [thigh, shin, foot] = [`thigh${side}`, `shin${side}`, `foot${side}`] as const;
    this.#hang(thigh, "hips", hips);
    const turn = turned([sole.tip, sole.yaw, 0]);
    // A foot tips over the ball or over the heel, whichever is on the ground.
    const pivot = new Vector3(0, 0, sole.tip > 0 ? BALL : HEEL);
    const out = side === "L" ? 1 : -1;
    const ankle = rest(foot)
      .setX(rest(foot).x - out * Math.abs(REST.footL[0]))
      .sub(pivot)
      .applyMatrix4(turn)
      .add(pivot.applyMatrix4(turned([0, sole.yaw, 0])))
      .add(vec(sole.at));
    // Knees go the way the toes point, and a touch outward.
    const pole = new Vector3(out * 0.1, 0.12, 1).applyMatrix4(turned([0, sole.yaw, 0]));
    const { joint, end, pole: knee } = bend(this.joints[thigh], ankle, SPAN.thigh, SPAN.shin, pole);
    this.#limb(thigh, shin, foot, this.joints[thigh], joint, end, knee, new Vector3(0, 0, 1));
    this.#set(foot, end, turn);
  }

  #arm(side: Side, hand: Hand, chest: Matrix4, heading: Matrix4, hips: Vector3) {
    const [upper, fore, wrist] = [`upper${side}`, `fore${side}`, `hand${side}`] as const;
    this.#hang(upper, "chest", chest);
    const goal = vec(hand.at).applyMatrix4(heading).add(hips);
    const pole = vec(hand.elbow).applyMatrix4(heading);
    const { joint, end, pole: elbow } = bend(this.joints[upper], goal, SPAN.upper, SPAN.fore, pole);
    this.#limb(upper, fore, wrist, this.joints[upper], joint, end, elbow, new Vector3(0, 0, -1));
    const now = frame(
      vec(hand.fingers).applyMatrix4(heading),
      vec(hand.palm).applyMatrix4(heading),
    );
    const was = frame(new Vector3(0, -1, 0), new Vector3(side === "L" ? -1 : 1, 0, 0));
    this.#set(wrist, end, now.multiply(was.transpose()));
  }

  /** Two lengths from one joint to the next, turned with their bend on the outside. */
  #limb(
    first: DivaBone,
    second: DivaBone,
    third: DivaBone,
    from: Vector3,
    joint: Vector3,
    end: Vector3,
    pole: Vector3,
    out: Vector3,
  ) {
    for (const [bone, next, a, b] of [
      [first, second, from, joint],
      [second, third, joint, end],
    ] as const) {
      const now = frame(b.clone().sub(a), pole);
      const was = frame(rest(next).sub(rest(bone)), out);
      this.#set(bone, a, now.multiply(was.transpose()));
    }
  }
}

// --------------------------------------------------------------------------- blending

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const mix3 = (a: V3, b: V3, t: number): V3 => [
  mix(a[0], b[0], t),
  mix(a[1], b[1], t),
  mix(a[2], b[2], t),
];
export const mixHand = (a: Hand, b: Hand, t: number): Hand => ({
  at: mix3(a.at, b.at, t),
  fingers: mix3(a.fingers, b.fingers, t),
  palm: mix3(a.palm, b.palm, t),
  elbow: mix3(a.elbow, b.elbow, t),
});
